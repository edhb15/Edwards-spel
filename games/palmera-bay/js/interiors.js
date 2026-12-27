// Inside the buildings: furniture for homes, shops, apartment lobbies and hotel and office lobbies,
// the people who work and live there, and every front door in town (they really open).
// The furniture of a building is made when you come close and thrown away when you leave again,
// so only a handful of rooms exist at any time.
import * as THREE from '../lib/three.min.js';
import { GB, col, place, lifted } from './geo.js';
import { rng, clamp, lerp } from './util.js';
import { glowify, PART_T, inUnit } from './houses.js';
import { gunInto, gunExtent } from './guns.js';

// ------------------------------------------------------------------ what people say inside
const LINES = {
  cafe: ['What can I get you?', 'Our iced coffee is famous!', 'Try the guava pastry!', 'Grab a seat anywhere.', 'One café con leche coming up!'],
  grocery: ['Fresh mangoes today!', 'Need a basket?', 'The snacks are in the middle aisle.', 'Have a nice day!', 'Coconuts are two for one!'],
  boutique: ['Ooh, that would look great on you!', 'The fitting room is free.', 'New summer collection just in!', 'Let me know if you need another size.'],
  bakery: ['Fresh out of the oven!', 'The cinnamon rolls are still warm.', 'Bread, bread, glorious bread!', 'Want to try a sample?'],
  pizza: ['One slice or a whole pie?', 'Extra cheese? Always.', 'Pineapple on pizza is allowed here!', 'The oven is nice and hot.'],
  diner: ['Table for one?', 'Today\'s special: pancakes!', 'Milkshake? We have twelve flavours.', 'Coffee refill?'],
  gelato: ['Which flavour? Mango is the best.', 'Cone or cup?', 'Try the coconut, it\'s amazing!', 'Sprinkles are free today!'],
  juice: ['Fresh juice, no sugar added!', 'The green one tastes better than it looks.', 'Mango-passion is my favourite.'],
  books: ['Shh... just kidding, you can talk.', 'Looking for anything special?', 'The comics are in the back.', 'I have read every book here. Twice.'],
  flowers: ['Flowers for someone special?', 'These orchids just came in.', 'Sunflowers make everyone happy!'],
  arcade: ['Beat the high score and win a prize!', 'Tokens are at the counter.', 'The claw machine is NOT rigged. Probably.', 'Game on!'],
  surf: ['Surf\'s up today!', 'Need board wax?', 'That longboard is perfect for beginners.', 'See you on the waves, dude!'],
  toys: ['Our teddy bears give the best hugs.', 'The toy train is for testing!', 'Kids love the bouncy balls.'],
  pharmacy: ['Don\'t forget your sunscreen!', 'Stay hydrated out there!', 'Need some band-aids?'],
  electronics: ['That TV is 100 inches!', 'Have you tried turning it off and on again?', 'New phones just arrived!'],
  salon: ['Haircut or just a trim?', 'You have great hair, by the way.', 'Take a seat, I\'ll be right with you.'],
  guns: ['Looking for something with a little more bang?', 'Cash only, friend.', 'That minigun? Go on, you can look.', 'Body armor is half the fun.', 'Everything in here is legal. Mostly.', 'No touching the rocket launcher!'],
  cars: ['She does 200. Kilometres an hour, that is.', 'Any colour you like. Stripes are extra.', 'Go on, sit in it. No? Suit yourself.', 'Zero to a speeding ticket in four seconds!', 'You look like somebody who drives fast.'],
  jewels: ['Every ruby is cut by hand.', 'A ruby is forever. So is the price.', 'Please don\'t breathe on the glass.', 'Shopping for somebody special?', 'Only the richest shop here.'],
  hotel: ['Welcome to the hotel!', 'Checking in?', 'The pool is open until ten.', 'Enjoy your stay in Palmera Bay!', 'Room service? Of course!'],
  office: ['Do you have an appointment?', 'Please sign in at the desk.', 'The elevators are on the left.', 'Welcome! How can I help?'],
  lobby: ['Oh hi, are you new in the building?', 'The elevator is slow, take the stairs!', 'Did you get your mail?'],
  home: ['Oh! Hello? Did I leave the door open?', 'Make yourself at home, I guess!', 'Want some lemonade?', 'Shh, my show is on!', 'Please wipe your feet!', 'Are you the pizza delivery?'],
  patron: ['This place is my favourite.', 'Mmm, so good!', 'I come here every day.', 'Best spot in town.'],
};

// ------------------------------------------------------------------ a kit: furniture in a unit's frame
// pieces are drawn in their own coordinates: x to the side, z backwards (the front is at -z), y up
const FRONT = { f: [0, -1], b: [0, 1], l: [-1, 0], r: [1, 0] };
class Kit {
  constructor(F, y, r) {
    this.F = F;
    this.y = y;
    this.r = r;
    this.f = new GB(true); // furniture
    this.s = new GB(true); // shiny things
    this.e = new GB(true); // lamps and screens
    this.g = new GB(false); // glass
    this.solid = [];
    this.seats = [];
    this.staff = [];
    this.pu = 0;
    this.pv = 0;
    this.face = 'f';
  }
  at(u, v, face = 'f') {
    this.pu = u;
    this.pv = v;
    this.face = face;
    return this;
  }
  tr(x, z) {
    const { pu, pv } = this;
    switch (this.face) {
      case 'f': return [pu + x, pv + z];
      case 'b': return [pu - x, pv - z];
      case 'l': return [pu + z, pv - x];
      default: return [pu - z, pv + x];
    }
  }
  // draw a sub piece at (x, z) of this one, its front turned to rel ('f' = the same way)
  with(x, z, rel, fn) {
    const s = [this.pu, this.pv, this.face];
    const [u, v] = this.tr(x, z);
    const [a0, b0] = this.tr(0, 0), [a1, b1] = this.tr(...FRONT[rel]);
    const du = Math.round(a1 - a0), dv = Math.round(b1 - b0);
    const face = Object.keys(FRONT).find((k) => FRONT[k][0] === du && FRONT[k][1] === dv);
    this.at(u, v, face);
    fn();
    [this.pu, this.pv, this.face] = s;
  }
  wr(x0, z0, x1, z1) {
    const a = this.tr(x0, z0), b = this.tr(x1, z1);
    return this.F.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
  }
  wp(x, z) {
    const [u, v] = this.tr(x, z);
    return this.F.p(u, v);
  }
  box(x0, y0, z0, x1, y1, z1, c, gb = this.f) {
    const R = this.wr(x0, z0, x1, z1);
    gb.box(R.x0, this.y + y0, R.z0, R.x1, this.y + y1, R.z1, c);
  }
  cyl(x, y0, z, r0, r1, h, c, seg = 10, gb = this.f) {
    const [wx, wz] = this.wp(x, z);
    gb.cyl(wx, this.y + y0, wz, r0, r1, h, c, seg);
  }
  swapped() {
    const [a0, b0] = this.tr(0, 0), [a1, b1] = this.tr(1, 0);
    return Math.abs(this.F.dir(a1 - a0, b1 - b0)[0]) < 0.5;
  }
  ball(x, y, z, sx, sy, sz, c, seg = 6, gb = this.f) {
    const [wx, wz] = this.wp(x, z);
    const sw = this.swapped();
    gb.ball(wx, this.y + y, wz, sw ? sz : sx, sy, sw ? sx : sz, c, seg);
  }
  // a flat picture facing the front of the piece at depth z
  front(x0, y0, x1, y1, z, c, gb = this.f) {
    const a = this.wp(x0, z), b = this.wp(x1, z);
    const [u0, v0] = this.tr(0, 0), [u1, v1] = this.tr(0, -1);
    const d = this.F.dir(u1 - u0, v1 - v0);
    gb.face([a[0], this.y + y0, a[1]], [b[0], this.y + y0, b[1]], [b[0], this.y + y1, b[1]], [a[0], this.y + y1, a[1]], [d[0], 0, d[1]], c);
  }
  yaw(dx, dz) {
    const [a0, b0] = this.tr(0, 0), [a1, b1] = this.tr(dx, dz);
    return this.F.yaw(a1 - a0, b1 - b0);
  }
  solidR(x0, z0, x1, z1, h) {
    this.solid.push([this.wr(x0, z0, x1, z1), this.y + h]);
  }
  seat(x, z, h, o = {}) {
    const [wx, wz] = this.wp(x, z);
    const s = { x: wx, z: wz, y: this.y, rot: this.yaw(0, -1), h, indoor: true, ...o };
    this.seats.push(s);
    return s;
  }
  spot(x, z, lines) {
    const [wx, wz] = this.wp(x, z);
    const s = { x: wx, z: wz, y: this.y, rot: this.yaw(0, -1), lines };
    this.staff.push(s);
    return s;
  }
}

// ------------------------------------------------------------------ furniture
const C = (h, j = 0, r) => col(h, j, r);
const WOOD = ['#8a5a3a', '#a8764a', '#c8955a', '#5a3a28', '#d9b07a'];
const FABRIC = ['#3f6b8f', '#c8553d', '#5d8f7a', '#e9c46a', '#7a5c8f', '#2a9d8f', '#d4a5a5', '#8a8a8a', '#e76f51', '#264653', '#f4a261', '#b5c99a'];
const ART = ['#ff6f61', '#2ec4b6', '#ffbf46', '#3a86ff', '#8338ec', '#ff006e', '#06d6a0', '#f4a261'];

const Pc = {
  sofa(k, w, c, o = {}) {
    const d = 0.9, cc = C(c), dk = cc.clone().multiplyScalar(0.8);
    k.box(-w / 2, 0.08, -d / 2, w / 2, 0.4, d / 2, dk);
    k.box(-w / 2 + 0.16, 0.4, -d / 2 + 0.02, w / 2 - 0.16, 0.5, d / 2 - 0.2, cc);
    k.box(-w / 2, 0.4, d / 2 - 0.22, w / 2, 0.85, d / 2, cc);
    k.box(-w / 2, 0.4, -d / 2, -w / 2 + 0.16, 0.65, d / 2, dk);
    k.box(w / 2 - 0.16, 0.4, -d / 2, w / 2, 0.65, d / 2, dk);
    for (const [x, z] of [[-w / 2 + 0.06, -d / 2 + 0.06], [w / 2 - 0.06, -d / 2 + 0.06], [-w / 2 + 0.06, d / 2 - 0.06], [w / 2 - 0.06, d / 2 - 0.06]]) k.box(x - 0.03, 0, z - 0.03, x + 0.03, 0.08, z + 0.03, C('#3a2a1a'));
    // cushions
    k.box(-w / 2 + 0.25, 0.5, d / 2 - 0.3, -w / 2 + 0.65, 0.85, d / 2 - 0.2, C(o.cushion || '#f4efe6'));
    k.solidR(-w / 2, -d / 2, w / 2, d / 2, 0.55);
    const n = Math.max(1, Math.floor((w - 0.32) / 0.62));
    for (let i = 0; i < n; i++) k.seat(n > 1 ? lerp(-w / 2 + 0.5, w / 2 - 0.5, i / (n - 1)) : 0, -0.08, 0.48, o.seat || {});
  },
  armchair(k, c, o = {}) {
    const cc = C(c), dk = cc.clone().multiplyScalar(0.8);
    k.box(-0.42, 0.08, -0.4, 0.42, 0.4, 0.4, dk);
    k.box(-0.28, 0.4, -0.38, 0.28, 0.5, 0.2, cc);
    k.box(-0.42, 0.4, 0.2, 0.42, 0.88, 0.4, cc);
    k.box(-0.42, 0.4, -0.4, -0.28, 0.65, 0.4, dk);
    k.box(0.28, 0.4, -0.4, 0.42, 0.65, 0.4, dk);
    k.solidR(-0.42, -0.4, 0.42, 0.4, 0.55);
    k.seat(0, -0.06, 0.48, o);
  },
  chair(k, c, h = 0.46, back = true, o = {}) {
    const cc = C(c), leg = cc.clone().multiplyScalar(0.7);
    for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) k.box(x - 0.02, 0, z - 0.02, x + 0.02, h - 0.04, z + 0.02, leg);
    k.box(-0.21, h - 0.05, -0.21, 0.21, h, 0.21, cc);
    if (back) k.box(-0.21, h, 0.17, 0.21, h + 0.42, 0.21, cc);
    k.seat(0, 0, h, o);
  },
  stool(k, c, h = 0.75, o = {}) {
    k.cyl(0, 0, 0, 0.18, 0.18, 0.03, C('#3a3a3a'), 10, k.s);
    k.cyl(0, 0.03, 0, 0.03, 0.03, h - 0.1, C('#9aa0a4'), 6, k.s);
    k.cyl(0, h - 0.07, 0, 0.19, 0.19, 0.07, C(c), 12);
    k.seat(0, 0, h, { stool: true, ...o });
  },
  table(k, w, d, c, h = 0.75) {
    const cc = C(c), leg = cc.clone().multiplyScalar(0.75);
    k.box(-w / 2, h - 0.05, -d / 2, w / 2, h, d / 2, cc);
    for (const [x, z] of [[-w / 2 + 0.06, -d / 2 + 0.06], [w / 2 - 0.06, -d / 2 + 0.06], [-w / 2 + 0.06, d / 2 - 0.06], [w / 2 - 0.06, d / 2 - 0.06]]) k.box(x - 0.03, 0, z - 0.03, x + 0.03, h - 0.05, z + 0.03, leg);
    k.solidR(-w / 2, -d / 2, w / 2, d / 2, h);
  },
  roundTable(k, rad, c, h = 0.74) {
    k.cyl(0, 0, 0, 0.24, 0.2, 0.03, C('#2f2f2f'), 12, k.s);
    k.cyl(0, 0.03, 0, 0.035, 0.035, h - 0.06, C('#2f2f2f'), 6, k.s);
    k.cyl(0, h - 0.03, 0, rad, rad, 0.03, C(c), 16);
    k.solidR(-rad * 0.8, -rad * 0.8, rad * 0.8, rad * 0.8, h);
  },
  cafeSet(k, c, tc, o = {}) {
    Pc.roundTable(k, 0.38, tc);
    k.with(0, -0.72, 'b', () => Pc.chair(k, c, 0.46, true, { cafe: true, ...o }));
    k.with(0, 0.72, 'f', () => Pc.chair(k, c, 0.46, true, { cafe: true, ...o }));
    // cups
    k.cyl(-0.12, 0.74, -0.08, 0.04, 0.045, 0.09, C('#ffffff'));
    if (k.r() < 0.6) k.cyl(0.14, 0.74, 0.1, 0.04, 0.045, 0.09, C('#ffffff'));
  },
  rug(k, w, d, c, c2) {
    k.box(-w / 2, 0.004, -d / 2, w / 2, 0.016, d / 2, C(c));
    if (c2) k.box(-w / 2 + 0.15, 0.016, -d / 2 + 0.15, w / 2 - 0.15, 0.019, d / 2 - 0.15, C(c2));
  },
  plant(k, big = false) {
    const r = k.r;
    const pc = C(r.pick(['#e8e2d6', '#c8643c', '#3a3a3a', '#ffffff', '#5a7a8a']));
    const h = big ? 0.5 : 0.32;
    k.cyl(0, 0, 0, big ? 0.22 : 0.15, big ? 0.28 : 0.19, h, pc, 10);
    const g = C(r.pick(['#3c7a3a', '#4f8f3f', '#2f6a3a']), 0.1, r);
    if (big && r() < 0.6) {
      // a small indoor tree: a thin trunk and a leafy crown
      k.cyl(0, h, 0, 0.035, 0.025, 0.9, C('#7a5a3a'), 6);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + r() * 0.5, d = i ? 0.2 : 0;
        const s = r.range(0.22, 0.3);
        k.ball(Math.cos(a) * d, h + 1.05 + (i ? r.range(-0.12, 0.15) : 0.2), Math.sin(a) * d, s, s * 0.9, s, i % 2 ? g : g.clone().multiplyScalar(1.15), 6);
      }
    } else {
      const s = big ? 0.42 : 0.28;
      k.ball(0, h + s * 0.8, 0, s, s, s, g, 6);
      k.ball(0.1, h + s * 1.4, -0.05, s * 0.7, s * 0.7, s * 0.7, g.clone().multiplyScalar(1.1), 6);
    }
    k.solidR(-0.2, -0.2, 0.2, 0.2, 0.6);
  },
  lampFloor(k) {
    k.cyl(0, 0, 0, 0.14, 0.14, 0.03, C('#2f2f2f'), 10, k.s);
    k.cyl(0, 0.03, 0, 0.015, 0.015, 1.4, C('#2f2f2f'), 6, k.s);
    k.cyl(0, 1.38, 0, 0.22, 0.14, 0.26, C('#fff1cf'), 12, k.e);
  },
  ceilingLamp(k, h, c = '#fff6dc') {
    k.cyl(0, h - 0.06, 0, 0.26, 0.26, 0.06, C(c), 16, k.e);
  },
  pendant(k, h, c = '#2f4a3a', drop = 1.0) {
    k.box(-0.005, h - drop, -0.005, 0.005, h, 0.005, C('#222'));
    k.cyl(0, h - drop - 0.22, 0, 0.22, 0.06, 0.22, C(c), 12);
    k.cyl(0, h - drop - 0.24, 0, 0.18, 0.18, 0.02, C('#fff3c8'), 12, k.e);
  },
  picture(k, w, h, y, r) {
    k.box(-w / 2, y, -0.03, w / 2, y + h, 0, C(r.pick(['#2a2a2a', '#c8a050', '#ffffff', '#7a5a3a'])));
    k.box(-w / 2 + 0.05, y + 0.05, -0.035, w / 2 - 0.05, y + h - 0.05, -0.03, C(r.pick(['#f4efe6', '#e8f4f8', '#fdf0e0'])));
    for (let i = 0; i < 3; i++) {
      const a = r.range(-w / 2 + 0.1, w / 2 - 0.3), b = r.range(y + 0.1, y + h - 0.3);
      k.box(a, b, -0.04, a + r.range(0.1, 0.3), b + r.range(0.1, 0.25), -0.035, C(r.pick(ART)));
    }
  },
  tv(k, w = 1.2, y = 0.9, on = true) {
    k.box(-w / 2, y, -0.03, w / 2, y + w * 0.58, 0.02, C('#111111'), k.s);
    k.box(-w / 2 + 0.03, y + 0.03, -0.035, w / 2 - 0.03, y + w * 0.58 - 0.03, -0.03, C(on ? k.r.pick(['#3a8ad0', '#4ab070', '#d0703a', '#7a4ad0']) : '#1a1f24'), on ? k.e : k.s);
  },
  tvStand(k, w, c) {
    k.box(-w / 2, 0, -0.22, w / 2, 0.48, 0.22, C(c));
    k.box(-w / 2 + 0.05, 0.08, -0.225, -0.02, 0.42, -0.22, C(c).multiplyScalar(0.85));
    k.box(0.02, 0.08, -0.225, w / 2 - 0.05, 0.42, -0.22, C(c).multiplyScalar(0.85));
    k.solidR(-w / 2, -0.22, w / 2, 0.22, 0.5);
    k.with(0, 0.05, 'f', () => Pc.tv(k, Math.min(1.3, w - 0.2), 0.5));
  },
  coffeeTable(k, w, d, c) {
    k.box(-w / 2, 0.36, -d / 2, w / 2, 0.42, d / 2, C(c));
    k.box(-w / 2 + 0.05, 0, -d / 2 + 0.05, -w / 2 + 0.1, 0.36, d / 2 - 0.05, C(c).multiplyScalar(0.7));
    k.box(w / 2 - 0.1, 0, -d / 2 + 0.05, w / 2 - 0.05, 0.36, d / 2 - 0.05, C(c).multiplyScalar(0.7));
    k.box(-0.15, 0.42, -0.1, 0.1, 0.45, 0.1, C(k.r.pick(ART)));
    k.solidR(-w / 2, -d / 2, w / 2, d / 2, 0.42);
  },
  // books: one quad per spine, a shelf board under each row
  books(k, x0, x1, y, z, r, maxH = 0.3) {
    let x = x0;
    while (x < x1 - 0.03) {
      const w = r.range(0.025, 0.06), h = r.range(maxH * 0.6, maxH);
      if (r() < 0.06) {
        x += r.range(0.05, 0.15);
        continue;
      }
      k.front(x, y, Math.min(x + w, x1), y + h, z, C(r.pick(['#8a2a2a', '#2a4a8a', '#2a6a3a', '#c8a050', '#4a2a6a', '#d06a2a', '#f4efe6', '#1a1a1a', '#3a8a9a', '#c84a6a'])));
      x += w;
    }
  },
  // an open shelf: back panel, sides and boards, with books (on both faces if it stands free)
  bookshelf(k, w, h, c, r, both = false) {
    const cc = C(c), dk = cc.clone().multiplyScalar(0.85), d = both ? 0.5 : 0.34;
    if (both) k.box(-w / 2, 0, -0.015, w / 2, h, 0.015, cc);
    else k.box(-w / 2, 0, d / 2 - 0.02, w / 2, h, d / 2, cc);
    k.box(-w / 2, 0, -d / 2, -w / 2 + 0.03, h, d / 2, cc);
    k.box(w / 2 - 0.03, 0, -d / 2, w / 2, h, d / 2, cc);
    const n = Math.max(2, Math.floor(h / 0.38));
    const bh = Math.min(0.3, (h - 0.15) / n - 0.06);
    for (let i = 0; i < n; i++) {
      const y = 0.1 + i * ((h - 0.15) / n);
      k.box(-w / 2, y - 0.02, -d / 2, w / 2, y, d / 2, dk);
      // the books: coloured spines in front of a dark block (cheaper than a box per book)
      const bz = both ? -0.2 : -d / 2 + 0.05;
      k.box(-w / 2 + 0.04, y, bz + 0.004, w / 2 - 0.04, y + bh * 0.55, both ? 0.196 : d / 2 - 0.02, C('#3a2a22'));
      Pc.books(k, -w / 2 + 0.04, w / 2 - 0.04, y, bz, r, bh);
      if (both) k.with(0, 0, 'b', () => Pc.books(k, -w / 2 + 0.04, w / 2 - 0.04, y, -0.2, r, bh));
    }
    k.box(-w / 2, h - 0.02, -d / 2, w / 2, h, d / 2, dk);
    k.solidR(-w / 2, -d / 2, w / 2, d / 2, h);
  },
  // packs of goods on a shelf: boxes of different widths and colours
  // rows of the same product (a box, a bottle or a jar) side by side; kept to a few boxes each
  goods(k, x0, x1, y, z0, z1, r, pal, hMax = 0.28) {
    let x = x0;
    while (x < x1 - 0.06) {
      const kind = r() < 0.5 ? 'box' : r() < 0.6 ? 'bottle' : 'jar';
      const w = kind === 'box' ? r.range(0.1, 0.22) : kind === 'bottle' ? r.range(0.07, 0.1) : r.range(0.09, 0.13);
      const h = kind === 'bottle' ? r.range(hMax * 0.75, hMax) : r.range(hMax * 0.45, hMax * 0.9);
      const c = C(r.pick(pal), 0.08, r), lab = C(r.pick(['#ffffff', '#ffe066', '#1a1a1a', '#f4efe6']));
      const n = 2 + Math.floor(r() * 4);
      for (let i = 0; i < n && x + w <= x1; i++) {
        if (kind === 'box') {
          k.box(x + 0.006, y, z0, x + w - 0.006, y + h, z1, c);
          k.front(x + 0.015, y + h * 0.55, x + w - 0.015, y + h * 0.8, z0 - 0.002, lab);
        } else if (kind === 'bottle') {
          k.box(x + 0.01, y, z0, x + w - 0.01, y + h * 0.68, z1, c);
          k.box(x + w * 0.35, y + h * 0.68, z0 + 0.02, x + w * 0.65, y + h, z0 + 0.06, c);
        } else {
          k.box(x + 0.008, y, z0, x + w - 0.008, y + h, z1, c);
          k.box(x + 0.006, y + h, z0, x + w - 0.006, y + h + 0.025, z1, lab);
        }
        x += w;
      }
      x += 0.02;
    }
  },
  gondola(k, L, r, pal) {
    const fc = C('#ececea');
    k.box(-L / 2, 0, -0.32, L / 2, 0.12, 0.32, fc);
    k.box(-L / 2, 0.12, -0.03, L / 2, 1.55, 0.03, fc);
    k.box(-L / 2 - 0.03, 0, -0.33, -L / 2, 1.6, 0.33, fc);
    k.box(L / 2, 0, -0.33, L / 2 + 0.03, 1.6, 0.33, fc);
    for (const y of [0.12, 0.5, 0.88, 1.26]) {
      if (y > 0.2) k.box(-L / 2, y - 0.02, -0.32, L / 2, y, 0.32, fc);
      Pc.goods(k, -L / 2 + 0.02, L / 2 - 0.02, y, -0.3, -0.06, r, pal, 0.3);
      Pc.goods(k, -L / 2 + 0.02, L / 2 - 0.02, y, 0.06, 0.3, r, pal, 0.3);
    }
    k.solidR(-L / 2 - 0.03, -0.33, L / 2 + 0.03, 0.33, 1.6);
  },
  wallShelf(k, L, h, r, pal, o = {}) {
    const fc = C(o.frame || '#ececea'), d = 0.4;
    k.box(-L / 2, 0, -d / 2, L / 2, 0.12, d / 2, fc);
    k.box(-L / 2, 0.12, d / 2 - 0.03, L / 2, h, d / 2, fc);
    const n = Math.floor((h - 0.2) / 0.4);
    for (let i = 0; i <= n; i++) {
      const y = 0.12 + i * 0.4;
      if (i) k.box(-L / 2, y - 0.02, -d / 2, L / 2, y, d / 2, fc);
      if (i < n || h - y > 0.3) {
        if (o.fill) o.fill(k, -L / 2 + 0.03, L / 2 - 0.03, y, -d / 2 + 0.02, d / 2 - 0.05);
        else Pc.goods(k, -L / 2 + 0.03, L / 2 - 0.03, y, -d / 2 + 0.03, d / 2 - 0.06, r, pal, 0.3);
      }
    }
    k.solidR(-L / 2, -d / 2, L / 2, d / 2, h);
  },
  counter(k, L, c, top, h = 1.0) {
    const cc = C(c);
    k.box(-L / 2, 0.1, -0.32, L / 2, h - 0.05, 0.35, cc);
    k.box(-L / 2, 0, -0.29, L / 2, 0.1, 0.35, cc.clone().multiplyScalar(0.5));
    k.box(-L / 2 - 0.04, h - 0.05, -0.4, L / 2 + 0.04, h, 0.38, C(top));
    k.solidR(-L / 2 - 0.04, -0.4, L / 2 + 0.04, 0.38, h);
  },
  register(k, x, z, h = 1.0) {
    k.box(x - 0.2, h, z - 0.15, x + 0.2, h + 0.08, z + 0.15, C('#2a2a2a'), k.s);
    k.box(x - 0.16, h + 0.08, z + 0.02, x + 0.16, h + 0.3, z + 0.05, C('#8fd0ff'), k.e);
  },
  displayCase(k, L, h, items) {
    Pc.counter(k, L, '#f4f1ea', '#d8d4cc', h);
    k.box(-L / 2 + 0.05, h, -0.3, L / 2 - 0.05, h + 0.4, 0.3, null, k.g);
    k.box(-L / 2 + 0.05, h + 0.4, -0.3, L / 2 - 0.05, h + 0.42, 0.3, C('#c8ccd0'), k.s);
    k.box(-L / 2 + 0.06, h + 0.38, -0.2, L / 2 - 0.06, h + 0.4, 0.2, C('#fff6dc'), k.e);
    if (items) items(k, -L / 2 + 0.1, L / 2 - 0.1, h);
  },
  fridgeWall(k, L, r, pal) {
    const h = 2.1, n = Math.max(1, Math.round(L / 0.9));
    k.box(-L / 2, 0, -0.35, L / 2, h, 0.35, C('#dfe3e6'), k.s);
    k.box(-L / 2 + 0.04, 0.15, -0.36, L / 2 - 0.04, h - 0.25, -0.3, C('#eaf6ff'), k.e);
    for (let i = 0; i < 4; i++) {
      const y = 0.2 + i * 0.42;
      let x = -L / 2 + 0.08;
      while (x < L / 2 - 0.1) {
        const w = r.range(0.07, 0.12);
        k.box(x, y, -0.37, x + w - 0.02, y + r.range(0.22, 0.32), -0.36, C(r.pick(pal)));
        x += w;
      }
    }
    for (let i = 0; i <= n; i++) {
      const x = -L / 2 + (L * i) / n;
      k.box(x - 0.025, 0.12, -0.39, x + 0.025, h - 0.22, -0.36, C('#9aa3a8'), k.s);
    }
    k.front(-L / 2, 0.12, L / 2, h - 0.22, -0.395, null, k.g);
    k.box(-L / 2, h - 0.25, -0.4, L / 2, h, -0.35, C(k.r.pick(['#1f6f8a', '#2e7d32', '#c8361d'])));
    k.solidR(-L / 2, -0.4, L / 2, 0.35, h);
  },
  kitchen(k, L, r, uppers = true) {
    const cab = C(r.pick(['#ffffff', '#2f4a5a', '#7a9a8a', '#e8dcc8', '#3a3a3a', '#b0c4d8', '#f2e2c2']));
    const top = C(r.pick(['#3a3a3a', '#e8e4dc', '#8a6a4a', '#d6d0c4']));
    const fx = L / 2 - 0.8;
    k.box(-L / 2, 0.08, -0.3, fx, 0.86, 0.3, cab);
    k.box(-L / 2, 0, -0.27, fx, 0.08, 0.3, C('#2a2a2a'));
    k.box(-L / 2 - 0.02, 0.86, -0.33, fx, 0.91, 0.3, top);
    for (let x = -L / 2 + 0.6; x < fx - 0.1; x += 0.6) k.box(x - 0.006, 0.12, -0.305, x + 0.006, 0.82, -0.3, cab.clone().multiplyScalar(0.75));
    // sink and tap
    k.box(-L / 2 + 0.45, 0.89, -0.22, -L / 2 + 1.05, 0.915, 0.14, C('#9aa3a8'), k.s);
    k.box(-L / 2 + 0.73, 0.91, 0.14, -L / 2 + 0.77, 1.18, 0.18, C('#c0c6ca'), k.s);
    k.box(-L / 2 + 0.73, 1.14, 0.02, -L / 2 + 0.77, 1.18, 0.18, C('#c0c6ca'), k.s);
    // hob and oven
    const sx = Math.min(-L / 2 + 1.8, fx - 0.4);
    k.box(sx - 0.3, 0.91, -0.26, sx + 0.3, 0.925, 0.24, C('#151515'), k.s);
    for (const [dx, dz] of [[-0.14, -0.12], [0.14, -0.12], [-0.14, 0.12], [0.14, 0.12]]) k.cyl(sx + dx, 0.925, dz, 0.08, 0.08, 0.005, C('#444'), 10, k.s);
    k.box(sx - 0.28, 0.15, -0.31, sx + 0.28, 0.72, -0.3, C('#202426'), k.s);
    k.box(sx - 0.22, 0.66, -0.33, sx + 0.22, 0.68, -0.31, C('#c0c6ca'), k.s);
    // hood and upper cabinets
    k.box(sx - 0.35, 1.5, -0.05, sx + 0.35, 1.6, 0.3, C('#b8bec2'), k.s);
    k.box(sx - 0.1, 1.6, 0.1, sx + 0.1, 2.3, 0.3, C('#b8bec2'), k.s);
    if (uppers) {
      if (sx - 0.4 > -L / 2 + 0.2) k.box(-L / 2, 1.5, -0.03, sx - 0.4, 2.2, 0.3, cab);
      if (fx > sx + 0.5) k.box(sx + 0.4, 1.5, -0.03, fx, 2.2, 0.3, cab);
    }
    // fridge
    k.box(fx + 0.02, 0, -0.32, L / 2, 1.85, 0.3, C(r.pick(['#e8eaec', '#c8ccd0', '#7fc8c0', '#f2d4d4', '#ffe8a0'])), k.s);
    k.box(fx + 0.07, 0.95, -0.34, fx + 0.1, 1.5, -0.32, C('#666'), k.s);
    k.box(fx + 0.02, 1.1, -0.325, L / 2, 1.115, -0.32, C('#999'), k.s);
    // fruit bowl and kettle
    k.cyl(-L / 2 + 1.5, 0.91, 0.0, 0.12, 0.08, 0.06, C('#ffffff'));
    for (let i = 0; i < 3; i++) k.ball(-L / 2 + 1.45 + i * 0.05, 1.0, (i - 1) * 0.04, 0.045, 0.045, 0.045, C(r.pick(['#ffb000', '#ff5a3a', '#7ac943'])), 5);
    k.solidR(-L / 2, -0.33, L / 2, 0.3, 0.95);
  },
  bed(k, w, c, r, o = {}) {
    const L = 2.05, wood = C(o.wood || r.pick(WOOD));
    k.box(-w / 2, 0.1, -L / 2, w / 2, 0.38, L / 2, wood);
    k.box(-w / 2 + 0.04, 0.38, -L / 2 + 0.04, w / 2 - 0.04, 0.55, L / 2 - 0.04, C('#f6f4ef'));
    k.box(-w / 2 - 0.02, 0.4, -L / 2 + 0.02, w / 2 + 0.02, 0.58, L * 0.18, C(c));
    k.box(-w / 2 - 0.03, 0.58, -L / 2 + 0.02, w / 2 + 0.03, 0.6, -L / 2 + 0.35, C(c).multiplyScalar(0.85));
    const np = w > 1.2 ? 2 : 1;
    for (let i = 0; i < np; i++) {
      const x = np === 2 ? (i ? 0.38 : -0.38) * (w / 1.6) : 0;
      k.box(x - 0.3, 0.55, L / 2 - 0.5, x + 0.3, 0.7, L / 2 - 0.12, C(o.pillow || '#ffffff'));
    }
    k.box(-w / 2 - 0.04, 0, L / 2 - 0.06, w / 2 + 0.04, 0.8, L / 2, wood);
    k.solidR(-w / 2, -L / 2, w / 2, L / 2, 0.6);
    k.seat(np === 2 ? -0.35 : 0, L / 2 - 0.95, 0.57, { lie: true });
  },
  nightstand(k, c, lamp = true) {
    k.box(-0.24, 0, -0.2, 0.24, 0.52, 0.2, C(c));
    k.box(-0.2, 0.3, -0.205, 0.2, 0.32, -0.2, C(c).multiplyScalar(0.75));
    if (lamp) {
      k.cyl(0.02, 0.52, 0.02, 0.06, 0.08, 0.2, C('#e8e2d6'), 10);
      k.cyl(0.02, 0.72, 0.02, 0.16, 0.11, 0.18, C('#fff1cf'), 12, k.e);
    }
    k.solidR(-0.24, -0.2, 0.24, 0.2, 0.52);
  },
  wardrobe(k, w, c) {
    const cc = C(c);
    k.box(-w / 2, 0, -0.3, w / 2, 2.05, 0.3, cc);
    k.box(-0.006, 0.05, -0.305, 0.006, 2.0, -0.3, cc.clone().multiplyScalar(0.7));
    for (const s of [-1, 1]) k.box(s * 0.06 - 0.015, 0.9, -0.33, s * 0.06 + 0.015, 1.2, -0.305, C('#c8c0b0'), k.s);
    k.solidR(-w / 2, -0.3, w / 2, 0.3, 2.05);
  },
  desk(k, w, c, r) {
    Pc.table(k, w, 0.6, c, 0.74);
    k.box(-0.3, 0.74, -0.15, 0.3, 0.76, 0.2, C('#2a2a2a'), k.s);
    k.box(-0.3, 0.76, 0.18, 0.3, 1.1, 0.2, C('#2a2a2a'), k.s);
    k.box(-0.28, 0.78, 0.175, 0.28, 1.08, 0.18, C(r.pick(['#3a8ad0', '#4ab070', '#e9c46a'])), k.e);
    k.with(0, -0.6, 'b', () => Pc.chair(k, r.pick(FABRIC), 0.46, true));
  },
  bathtub(k) {
    k.box(-0.8, 0, -0.38, 0.8, 0.55, 0.38, C('#fbfbf9'));
    k.box(-0.72, 0.4, -0.3, 0.72, 0.56, 0.3, C('#bfe3ee'), k.s);
    k.box(0.6, 0.55, 0.3, 0.66, 0.85, 0.36, C('#c0c6ca'), k.s);
    k.solidR(-0.8, -0.38, 0.8, 0.38, 0.56);
  },
  toilet(k) {
    k.box(-0.18, 0, -0.1, 0.18, 0.4, 0.3, C('#ffffff'));
    k.box(-0.2, 0.4, -0.22, 0.2, 0.44, 0.3, C('#f4f4f2'));
    k.box(-0.2, 0.44, 0.2, 0.2, 0.8, 0.36, C('#ffffff'));
    k.solidR(-0.2, -0.22, 0.2, 0.36, 0.45);
  },
  sink(k, mirror = true) {
    k.box(-0.3, 0, -0.1, 0.3, 0.82, 0.25, C('#ffffff'));
    k.box(-0.32, 0.82, -0.25, 0.32, 0.88, 0.25, C('#f4f4f2'));
    k.box(-0.2, 0.86, -0.18, 0.2, 0.885, 0.12, C('#bfe3ee'), k.s);
    k.box(-0.02, 0.88, 0.15, 0.02, 1.05, 0.19, C('#c0c6ca'), k.s);
    if (mirror) k.box(-0.35, 1.15, 0.22, 0.35, 1.85, 0.25, C('#cfe0e8'), k.s);
    k.solidR(-0.32, -0.25, 0.32, 0.25, 0.88);
  },
  rack(k, L, r, pal) {
    const m = C('#9aa0a4');
    for (const x of [-L / 2, L / 2]) {
      k.box(x - 0.02, 0, -0.25, x + 0.02, 0.04, 0.25, m, k.s);
      k.box(x - 0.015, 0, -0.015, x + 0.015, 1.5, 0.015, m, k.s);
    }
    k.box(-L / 2, 1.48, -0.015, L / 2, 1.51, 0.015, m, k.s);
    for (let x = -L / 2 + 0.1; x < L / 2 - 0.08; x += r.range(0.07, 0.12)) {
      const c = C(r.pick(pal), 0.1, r), len = r.range(0.6, 1.0);
      k.box(x, 1.45 - len, -0.22, x + 0.035, 1.45, 0.22, c);
    }
    k.solidR(-L / 2, -0.25, L / 2, 0.25, 1.5);
  },
  mannequin(k, c) {
    k.cyl(0, 0, 0, 0.18, 0.18, 0.03, C('#2a2a2a'), 12, k.s);
    k.cyl(0, 0.03, 0, 0.02, 0.02, 0.8, C('#9aa0a4'), 6, k.s);
    k.ball(0, 1.15, 0, 0.2, 0.32, 0.13, C(c), 8);
    k.ball(0, 1.62, 0, 0.1, 0.12, 0.1, C('#f1e6d6'), 8);
    k.ball(0, 0.95, 0, 0.18, 0.15, 0.12, C(c).multiplyScalar(0.8), 8);
    k.solidR(-0.2, -0.2, 0.2, 0.2, 1.7);
  },
  mirror(k, w, h, y = 0.3) {
    k.box(-w / 2 - 0.05, y - 0.05, -0.02, w / 2 + 0.05, y + h + 0.05, 0.02, C('#c8a050'));
    k.box(-w / 2, y, -0.025, w / 2, y + h, -0.02, C('#d6e6ee'), k.s);
  },
  crate(k, c, r) {
    k.box(-0.3, 0, -0.22, 0.3, 0.5, 0.22, C('#a07a50'));
    for (let i = 0; i < 6; i++) k.ball(-0.2 + (i % 3) * 0.2, 0.52 + Math.floor(i / 3) * 0.05, -0.08 + Math.floor(i / 3) * 0.16, 0.08, 0.08, 0.08, C(c, 0.15, r), 5);
    k.solidR(-0.3, -0.22, 0.3, 0.22, 0.6);
  },
  menuBoard(k, w, y = 1.9) {
    k.box(-w / 2, y, -0.03, w / 2, y + 0.75, 0, C('#1d1f21'));
    const r = k.r;
    for (let i = 0; i < 5; i++) {
      const yy = y + 0.12 + i * 0.12;
      k.box(-w / 2 + 0.1, yy, -0.035, -w / 2 + 0.1 + r.range(0.3, w * 0.5), yy + 0.05, -0.03, C('#f4efe6'), k.e);
      k.box(w / 2 - 0.3, yy, -0.035, w / 2 - 0.12, yy + 0.05, -0.03, C('#ffd27a'), k.e);
    }
  },
  booth(k, w, c, tc) {
    // two benches with high backs facing each other across a table
    const cc = C(c);
    for (const s of [-1, 1]) {
      const z = s * 0.75;
      k.box(-w / 2, 0, z - 0.25, w / 2, 0.45, z + 0.25, cc);
      k.box(-w / 2, 0.45, s > 0 ? z + 0.12 : z - 0.25, w / 2, 1.2, s > 0 ? z + 0.25 : z - 0.12, cc);
      k.solidR(-w / 2, z - 0.25, w / 2, z + 0.25, 0.5);
    }
    Pc.table(k, w - 0.1, 0.7, tc, 0.74);
    k.with(0, 0.72, 'f', () => k.seat(-w / 4, 0, 0.45, { cafe: true }));
    k.with(0, -0.72, 'b', () => k.seat(-w / 4, 0, 0.45, { cafe: true }));
  },
  oven(k) {
    k.box(-0.8, 0, -0.6, 0.8, 0.9, 0.6, C('#9a4a3a'));
    k.ball(0, 0.9, 0, 0.75, 0.7, 0.55, C('#b0583f'), 10);
    k.box(-0.3, 0.92, -0.58, 0.3, 1.25, -0.5, C('#ff8a3a'), k.e);
    k.cyl(0, 1.5, 0.1, 0.12, 0.12, 1.2, C('#6a6a6a'), 8, k.s);
    k.solidR(-0.8, -0.6, 0.8, 0.6, 1.6);
  },
  cabinet(k, c, r) {
    // an arcade game
    const cc = C(c);
    k.box(-0.35, 0, -0.3, 0.35, 1.75, 0.35, cc);
    k.box(-0.36, 0.95, -0.45, 0.36, 1.05, -0.3, C('#2a2a2a'));
    k.box(-0.28, 1.1, -0.31, 0.28, 1.55, -0.29, C(r.pick(['#3df2ff', '#ff4dc4', '#ffe14d', '#4dff88'])), k.e);
    k.box(-0.33, 1.62, -0.31, 0.33, 1.75, -0.29, C(r.pick(['#ff3d9a', '#3df2ff', '#b65cff'])), k.e);
    k.ball(-0.15, 1.08, -0.4, 0.035, 0.035, 0.035, C('#ff2a2a'), 5);
    k.ball(0.05, 1.08, -0.4, 0.025, 0.025, 0.025, C('#2a8aff'), 5);
    k.ball(0.15, 1.08, -0.4, 0.025, 0.025, 0.025, C('#ffd23f'), 5);
    k.solidR(-0.36, -0.45, 0.36, 0.35, 1.75);
  },
  claw(k, r) {
    k.box(-0.45, 0, -0.45, 0.45, 0.9, 0.45, C('#ff4dc4'));
    k.box(-0.43, 0.9, -0.43, 0.43, 1.75, 0.43, null, k.g);
    k.box(-0.45, 1.75, -0.45, 0.45, 1.95, 0.45, C('#ffe14d'), k.e);
    for (let i = 0; i < 9; i++) k.ball(-0.3 + (i % 3) * 0.3, 0.98 + (i % 2) * 0.05, -0.3 + Math.floor(i / 3) * 0.3, 0.1, 0.1, 0.1, C(r.pick(ART)), 6);
    k.solidR(-0.45, -0.45, 0.45, 0.45, 1.95);
  },
  surfboard(k, c) {
    k.ball(0, 1.05, 0, 0.26, 1.0, 0.04, C(c), 10);
    k.ball(0, 1.05, -0.01, 0.03, 0.95, 0.04, C('#ffffff'), 4);
  },
  flowers(k, r) {
    k.cyl(0, 0, 0, 0.16, 0.2, 0.4, C('#9aa3a8'), 10, k.s);
    const c = r.pick(['#ff6fa0', '#ffd23f', '#ff8c42', '#ffffff', '#c86aff', '#ff3a3a']);
    for (let i = 0; i < 7; i++) k.ball(r.range(-0.13, 0.13), r.range(0.55, 0.8), r.range(-0.13, 0.13), 0.07, 0.06, 0.07, C(c, 0.15, r), 5);
    k.ball(0, 0.48, 0, 0.17, 0.12, 0.17, C('#3c7a3a'), 5);
  },
  salonChair(k, r) {
    k.cyl(0, 0, 0, 0.26, 0.26, 0.05, C('#c0c6ca'), 12, k.s);
    k.cyl(0, 0.05, 0, 0.06, 0.06, 0.35, C('#c0c6ca'), 8, k.s);
    k.box(-0.28, 0.4, -0.25, 0.28, 0.52, 0.25, C('#2a2a2a'));
    k.box(-0.28, 0.52, 0.18, 0.28, 1.15, 0.28, C('#2a2a2a'));
    k.box(-0.3, 0.52, -0.25, -0.24, 0.7, 0.2, C('#2a2a2a'));
    k.box(0.24, 0.52, -0.25, 0.3, 0.7, 0.2, C('#2a2a2a'));
    k.seat(0, -0.02, 0.52, {});
    void r;
  },
  teddy(k, c, s = 1) {
    const cc = C(c);
    k.ball(0, 0.22 * s, 0, 0.2 * s, 0.22 * s, 0.17 * s, cc, 8);
    k.ball(0, 0.52 * s, 0, 0.14 * s, 0.13 * s, 0.13 * s, cc, 8);
    for (const x of [-0.1, 0.1]) k.ball(x * s, 0.64 * s, 0, 0.05 * s, 0.05 * s, 0.04 * s, cc, 5);
    k.ball(0, 0.5 * s, -0.12 * s, 0.05 * s, 0.04 * s, 0.03 * s, C('#f1e0c8'), 5);
    for (const x of [-0.15, 0.15]) k.ball(x * s, 0.08 * s, -0.12 * s, 0.07 * s, 0.07 * s, 0.1 * s, cc, 5);
  },
  stairs(k, w, run, rise, c, rail = -1) {
    // a flight of stairs going up along +x with a railing on the open side (z = rail * w / 2)
    // (you do not walk up them step by step: E at the bottom takes you upstairs)
    const n = Math.round(rise / 0.18), sd = run / n, cc = C(c), rc = C('#4a4a4a');
    for (let i = 0; i < n; i++) k.box(-run / 2 + i * sd, 0, -w / 2, -run / 2 + (i + 1) * sd, (i + 1) * (rise / n), w / 2, i % 2 ? cc : cc.clone().multiplyScalar(0.92));
    const z = rail * (w / 2 - 0.04);
    for (let i = 0; i <= n; i += 2) {
      const x = -run / 2 + i * sd + sd / 2, y = Math.min(n, i + 1) * (rise / n);
      k.box(x - 0.015, y, z - 0.015, x + 0.015, y + 0.9, z + 0.015, rc, k.s);
    }
    for (let i = 0; i < n; i++) {
      const x0 = -run / 2 + i * sd, y = (i + 1) * (rise / n) + 0.88;
      k.box(x0, y, z - 0.025, x0 + sd, y + 0.05, z + 0.025, rc, k.s);
    }
    k.solidR(-run / 2, -w / 2 - 0.05, run / 2, w / 2 + 0.05, rise + 2);
  },
  elevator(k, h = 2.2) {
    k.box(-0.7, 0, -0.06, 0.7, h + 0.15, 0, C('#8a8d90'), k.s);
    k.box(-0.58, 0, -0.08, -0.01, h, -0.06, C('#c0c6ca'), k.s);
    k.box(0.01, 0, -0.08, 0.58, h, -0.06, C('#c0c6ca'), k.s);
    k.box(0.8, 1.1, -0.04, 0.92, 1.3, 0, C('#2a2a2a'), k.s);
    k.ball(0.86, 1.2, -0.05, 0.03, 0.03, 0.02, C('#ffb84a'), 5, k.e);
    k.box(-0.25, h + 0.2, -0.04, 0.25, h + 0.35, 0, C('#ff6a3a'), k.e);
  },
  mailboxes(k, cols, rows) {
    const w = cols * 0.32, h = rows * 0.26;
    k.box(-w / 2 - 0.03, 1.0, -0.12, w / 2 + 0.03, 1.0 + h + 0.03, 0, C('#8a8d90'), k.s);
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const x = -w / 2 + i * 0.32 + 0.02, y = 1.02 + j * 0.26;
        k.box(x, y, -0.13, x + 0.28, y + 0.22, -0.12, C('#b8bec2'), k.s);
        k.box(x + 0.1, y + 0.15, -0.14, x + 0.18, y + 0.17, -0.13, C('#2a2a2a'));
      }
  },
};

// ------------------------------------------------------------------ helpers for layouts
// a spot in the world (where you stand to use the lift or the stairs), facing away from the piece
function here(k, x, z) {
  const [wx, wz] = k.wp(x, z);
  return { x: wx, z: wz, y: k.y, dir: k.yaw(x, z) };
}
const PAL = {
  grocery: ['#e63946', '#ffb703', '#2a9d8f', '#f4a261', '#8ecae6', '#ffffff', '#6a994e', '#d62828', '#3a86ff', '#ffd166'],
  pharmacy: ['#ffffff', '#8ecae6', '#2a9d8f', '#e9f5db', '#ffd6e0', '#cdb4db'],
  toys: ['#ff006e', '#3a86ff', '#ffbe0b', '#8338ec', '#06d6a0', '#fb5607'],
  clothes: ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51', '#ffffff', '#1d3557', '#a8dadc', '#ffafcc', '#111111'],
  drinks: ['#e63946', '#ffb703', '#2a9d8f', '#8ecae6', '#06d6a0', '#ffffff', '#fb8500'],
  bread: ['#c8955a', '#a8703a', '#e0b07a', '#8a5a2a', '#f1d6a8'],
  sweets: ['#ff9ec7', '#ffe066', '#8fe3cf', '#c5a3ff', '#ffffff', '#7a4a2a', '#ff6f61'],
};
// places along a range, skipping the zones in "avoid"
function slots(a, b, size, gap, avoid = []) {
  const out = [];
  for (let x = a; x + size <= b + 1e-6; x += size + gap) {
    const c = x + size / 2;
    if (avoid.some(([p, q]) => c + size / 2 > p && c - size / 2 < q)) continue;
    out.push(c);
  }
  return out;
}

// ------------------------------------------------------------------ layouts
function lamps(k, U) {
  const W = U.u1 - U.u0, D = U.v1 - U.v0;
  const nu = Math.max(1, Math.round(W / 3.2)), nv = Math.max(1, Math.round(D / 3.2));
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) k.at(U.u0 + (W * (i + 0.5)) / nu, U.v0 + (D * (j + 0.5)) / nv, 'f') && Pc.ceilingLamp(k, U.h);
}
function doorZone(U) {
  const d = U.door || { dc: U.dc, dw: 1 };
  return [d.dc - d.dw / 2 - 0.7, d.dc + d.dw / 2 + 0.7];
}

const LAYOUT = {};

LAYOUT.home = (k, U, r) => {
  const R0 = U.rooms[0];
  const h = U.h;
  const kitchenLeft = U.flip;
  const um = (R0.u0 + R0.u1) / 2;
  const [ku0, ku1] = kitchenLeft ? [R0.u0, um] : [um, R0.u1];
  const [lu0, lu1] = kitchenLeft ? [um, R0.u1] : [R0.u0, um];
  const ways = U.ways.map((w) => [w.c0 - 0.4, w.c1 + 0.4]);
  // kitchen along the side wall
  const kd = R0.v1 - R0.v0;
  const kl = clamp(kd - 1.4, 2.4, 4.2);
  if (kitchenLeft) k.at(R0.u0 + 0.33, R0.v1 - 0.2 - kl / 2, 'r');
  else k.at(R0.u1 - 0.33, R0.v1 - 0.2 - kl / 2, 'l');
  Pc.kitchen(k, kl, r, false);
  // dining table with four chairs
  const tcol = r.pick(WOOD), ccol = r.pick(['#ffffff', '#2a2a2a', ...WOOD]);
  const tu = (ku0 + ku1) / 2 + (kitchenLeft ? 0.4 : -0.4), tv = (R0.v0 + R0.v1) / 2 + 0.2;
  if (ku1 - ku0 > 2.8) {
    k.at(tu, tv, 'f');
    Pc.table(k, 1.3, 0.85, tcol);
    k.with(-0.35, -0.62, 'b', () => Pc.chair(k, ccol));
    k.with(0.35, -0.62, 'b', () => Pc.chair(k, ccol));
    k.with(-0.35, 0.62, 'f', () => Pc.chair(k, ccol));
    k.with(0.35, 0.62, 'f', () => Pc.chair(k, ccol));
    k.box(-0.1, 0.75, -0.1, 0.1, 0.77, 0.1, C('#ffffff'));
    k.cyl(0, 0.75, 0, 0.05, 0.06, 0.2, C('#5aa0c8'), 8);
    k.ball(0, 1.0, 0, 0.1, 0.08, 0.1, C(r.pick(['#ff6fa0', '#ffd23f', '#ff8c42'])), 5);
    k.at(tu, tv, 'f');
    Pc.pendant(k, h, r.pick(['#2a2a2a', '#ffffff', '#c8a050']), 0.9);
  }
  // living room: TV on the back wall, the sofa facing it
  let tvu = (lu0 + lu1) / 2;
  for (const [a, b] of ways) if (tvu + 0.9 > a && tvu - 0.9 < b) tvu = tvu < (a + b) / 2 ? a - 0.9 : b + 0.9;
  tvu = clamp(tvu, lu0 + 0.9, lu1 - 0.9);
  k.at(tvu, R0.v1 - 0.25, 'f');
  Pc.tvStand(k, 1.6, r.pick(['#2a2a2a', '#ffffff', ...WOOD]));
  const sv = Math.max(R0.v0 + 0.9, R0.v1 - 3.3);
  const scol = r.pick(FABRIC);
  k.at(tvu, sv, 'b');
  Pc.sofa(k, Math.min(2.2, lu1 - lu0 - 0.8), scol, { seat: { home: true } });
  k.at(tvu, (sv + R0.v1 - 0.25) / 2, 'b');
  Pc.rug(k, 2.4, 1.8, r.pick(['#d9cbb4', '#7a9a8a', '#c8a0a0', '#9ab0c8', '#e8d8b0']), r.pick(['#efe6d4', '#5a7a6a', null]));
  Pc.coffeeTable(k, 1.0, 0.55, r.pick(WOOD));
  const outer = kitchenLeft ? lu1 - 0.45 : lu0 + 0.45;
  if (Math.abs(outer - tvu) > 1.6) {
    k.at(outer, (sv + R0.v1) / 2, kitchenLeft ? 'l' : 'r');
    Pc.armchair(k, r.pick(FABRIC));
  }
  k.at(kitchenLeft ? lu1 - 0.35 : lu0 + 0.35, R0.v0 + 0.4, 'f');
  Pc.plant(k, true);
  k.at(tvu + (kitchenLeft ? -1.3 : 1.3), sv + 0.1, 'f');
  if (Math.abs(tvu + (kitchenLeft ? -1.3 : 1.3) - (lu0 + lu1) / 2) < (lu1 - lu0) / 2 - 0.3) Pc.lampFloor(k);
  if (lu1 - lu0 > 3.5 && (kitchenLeft ? tvu + 0.8 < lu1 - 0.45 : tvu - 0.8 > lu0 + 0.45)) {
    k.at(kitchenLeft ? lu1 - 0.2 : lu0 + 0.2, R0.v1 - 0.6, kitchenLeft ? 'l' : 'r');
    Pc.bookshelf(k, 0.9, 1.9, r.pick(WOOD), r);
  }
  k.at(tvu, R0.v1, 'f');
  Pc.picture(k, 1.0, 0.6, 1.75, r);
  k.at((lu0 + lu1) / 2, (R0.v0 + R0.v1) / 2, 'f');
  Pc.ceilingLamp(k, h);
  k.at((ku0 + ku1) / 2, R0.v0 + 0.8, 'f');
  Pc.ceilingLamp(k, h);
  // back rooms
  for (const R of U.rooms.slice(1)) {
    const w = R.u1 - R.u0, cu = (R.u0 + R.u1) / 2;
    const way = U.ways.find((x) => x.c0 >= R.u0 - 0.01 && x.c1 <= R.u1 + 0.01);
    const wayC = way ? (way.c0 + way.c1) / 2 : cu;
    k.at(cu, (R.v0 + R.v1) / 2, 'f');
    Pc.ceilingLamp(k, h);
    if (R.name === 'bathroom') {
      k.at(cu, R.v1 - 0.4, 'f');
      if (w > 1.8) Pc.bathtub(k);
      const side = wayC < cu ? 1 : -1;
      k.at(cu + side * (w / 2 - 0.38), R.v0 + 0.55, side > 0 ? 'l' : 'r');
      Pc.toilet(k);
      k.at(cu - side * (w / 2 - 0.3), (R.v0 + R.v1) / 2, side > 0 ? 'r' : 'l');
      Pc.sink(k);
      k.at(cu, R.v0 + 0.02, 'b');
      Pc.rug(k, 0.8, 0.5, r.pick(['#8ecae6', '#ffafcc', '#ffffff']));
      continue;
    }
    const kid = R.name === 'kidsroom';
    const bw = kid ? 1.0 : 1.6;
    // bed with its head against the back wall, away from the door
    const bu = clamp(wayC < cu ? R.u1 - bw / 2 - 0.65 : R.u0 + bw / 2 + 0.65, R.u0 + bw / 2 + 0.1, R.u1 - bw / 2 - 0.1);
    k.at(bu, R.v1 - 1.05, 'f');
    Pc.bed(k, bw, kid ? r.pick(['#ff6fa0', '#3a86ff', '#ffbe0b', '#06d6a0']) : r.pick(FABRIC), r, { pillow: kid ? '#ffe0f0' : '#ffffff' });
    for (const s of [-1, 1]) {
      const nu = bu + s * (bw / 2 + 0.3);
      if (nu > R.u0 + 0.25 && nu < R.u1 - 0.25 && (!kid || s > 0)) {
        k.at(nu, R.v1 - 0.25, 'f');
        Pc.nightstand(k, r.pick(WOOD));
      }
    }
    k.at(bu, R.v1 - 1.2, 'f');
    Pc.rug(k, bw + 1.0, 1.4, r.pick(['#e8d8b0', '#c8a0a0', '#9ab0c8', '#b5c99a']));
    // a wardrobe (or a desk in the kids' room) against the side wall away from the door
    const far = wayC < cu ? 1 : -1;
    const roomy = R.v1 - R.v0 > 3.6 && w > 2.4;
    if (roomy && !kid) {
      k.at(far > 0 ? R.u1 - 0.32 : R.u0 + 0.32, R.v0 + 0.75, far > 0 ? 'l' : 'r');
      Pc.wardrobe(k, 1.0, r.pick(['#ffffff', ...WOOD]));
    }
    if (kid) {
      if (roomy && w > 2.8) {
        k.at(far > 0 ? R.u1 - 0.45 : R.u0 + 0.45, R.v0 + 0.85, far > 0 ? 'l' : 'r');
        Pc.desk(k, 1.1, '#ffffff', r);
      }
      k.at(cu + (wayC < cu ? 0.4 : -0.4), (R.v0 + R.v1) / 2, 'f');
      Pc.teddy(k, r.pick(['#a8703a', '#f4d9b0', '#ffafcc', '#8ecae6']), 1.2);
    } else if (!(R.v1 >= U.v1 - 0.01 && U.open.some((o) => o.n === 'b' && o.c1 > bu - 0.6 && o.c0 < bu + 0.6))) {
      // a picture over the bed (unless there is a window)
      k.at(bu, R.v1, 'f');
      Pc.picture(k, 0.9, 0.6, 1.4, r);
    }
  }
  // someone might be home
  if (r() < 0.4) {
    const s = k.seats.find((x) => x.home);
    if (s) {
      s.resident = true;
      s.lines = LINES.home;
    }
  }
};

function shopBase(k, U, r, { counterLen = 2.4, counterSide = 'back', top = '#d8d4cc', body = '#f4f1ea', reg = true } = {}) {
  const W = U.u1 - U.u0, D = U.v1 - U.v0;
  lamps(k, U);
  const L = Math.min(counterLen, W - 1.6);
  let cu, cv, face;
  if (counterSide === 'back') {
    cu = U.u0 + 0.9 + L / 2 + (r() < 0.5 ? 0 : W - 1.8 - L);
    cv = U.v1 - 1.45;
    face = 'f';
  } else {
    const left = U.door.dc > (U.u0 + U.u1) / 2;
    cu = left ? U.u0 + 1.25 : U.u1 - 1.25;
    cv = U.v0 + 1.4 + Math.min(L, D - 3) / 2;
    face = left ? 'r' : 'l';
  }
  k.at(cu, cv, face);
  Pc.counter(k, L, body, top);
  if (reg) Pc.register(k, L / 2 - 0.4, 0.05);
  const spot = k.spot(0, 0.72, LINES[U.sub] || LINES.cafe);
  return { cu, cv, face, L, W, D, spot };
}

function tablesIn(k, U, r, u0, v0, u1, v1, make, du = 2.2, dv = 2.2) {
  const dz = doorZone(U);
  for (let u = u0 + du / 2; u <= u1 - du / 2 + 0.01; u += du)
    for (let v = v0 + dv / 2; v <= v1 - dv / 2 + 0.01; v += dv) {
      if (u + du / 2 > dz[0] && u - du / 2 < dz[1] && v < U.v0 + 2.6) continue;
      k.at(u, v, 'f');
      make(u, v);
    }
}

LAYOUT.cafe = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 3.2, top: r.pick(['#3a2a1a', '#e8e4dc', '#2a2a2a']), body: r.pick(['#7a4a2a', '#2f4a3a', '#ffffff', '#c8553d']) });
  // espresso machine and cakes on the counter
  k.box(-b.L / 2 + 0.2, 1.0, 0.0, -b.L / 2 + 0.85, 1.45, 0.3, C('#c0c6ca'), k.s);
  k.box(-b.L / 2 + 0.3, 1.2, -0.05, -b.L / 2 + 0.75, 1.3, 0.0, C('#2a2a2a'), k.s);
  k.box(-0.25, 1.0, -0.3, 0.45, 1.35, 0.2, null, k.g);
  for (let i = 0; i < 3; i++) k.cyl(-0.12 + i * 0.2, 1.0, -0.05, 0.07, 0.07, 0.08, C(r.pick(PAL.sweets)), 10);
  // shelves and menu on the wall behind
  k.with(0, 1.43, 'f', () => {
    Pc.menuBoard(k, Math.min(2.4, b.L));
    k.box(-b.L / 2, 1.2, -0.25, b.L / 2, 1.23, 0, C('#7a5a3a'));
    for (let x = -b.L / 2 + 0.1; x < b.L / 2 - 0.1; x += 0.14) k.cyl(x, 1.23, -0.12, 0.04, 0.045, 0.1, C(r.pick(['#ffffff', '#f4efe6', '#2a2a2a'])), 8);
  });
  const chair = r.pick(['#2a2a2a', '#ffffff', '#c8553d', '#2a9d8f', ...WOOD]), tc = r.pick(['#ffffff', '#e8e4dc', '#3a3a3a', ...WOOD]);
  tablesIn(k, U, r, U.u0 + 0.3, U.v0 + 1.3, U.u1 - 0.3, b.cv - 1.0, () => {
    Pc.cafeSet(k, chair, tc, { patron: true });
    Pc.pendant(k, U.h, r.pick(['#2f4a3a', '#c8553d', '#ffffff', '#c8a050']), 1.4);
  }, 2.3, 2.4);
  k.at(U.u0 + 0.35, U.v0 + 0.35, 'f');
  Pc.plant(k, true);
  k.at(U.u1 - 0.35, U.v1 - 0.35, 'f');
  Pc.plant(k, false);
};
LAYOUT.diner = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 3.6, top: '#e8e4dc', body: r.pick(['#c8361d', '#00838f', '#ffffff']) });
  k.with(0, 1.43, 'f', () => Pc.menuBoard(k, Math.min(2.6, b.L)));
  for (let x = -b.L / 2 + 0.4; x < b.L / 2 - 0.2; x += 0.75) k.with(x, -0.75, 'b', () => Pc.stool(k, '#c8361d', 0.78, { patron: true }));
  const side = U.door.dc > (U.u0 + U.u1) / 2 ? 'l' : 'r';
  const bu = side === 'l' ? U.u0 + 1.05 : U.u1 - 1.05;
  for (let v = U.v0 + 1.3; v < b.cv - 1.8; v += 2.1) {
    k.at(bu, v + 0.9, side === 'l' ? 'r' : 'l');
    Pc.booth(k, 1.2, r.pick(['#c8361d', '#2a9d8f', '#e9c46a']), '#f4f1ea');
  }
};
LAYOUT.pizza = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 3.0, top: '#e8e4dc', body: r.pick(['#b5281e', '#1f6f3a', '#f4f1ea']) });
  // big pizzas on the counter and the oven behind
  for (let i = 0; i < 2; i++) {
    k.cyl(-0.5 + i * 0.7, 1.0, -0.1, 0.25, 0.25, 0.03, C('#e8b04a'), 14);
    for (let j = 0; j < 5; j++) k.cyl(-0.5 + i * 0.7 + Math.cos(j * 1.3) * 0.13, 1.03, -0.1 + Math.sin(j * 1.3) * 0.13, 0.03, 0.03, 0.01, C('#b5281e'), 8);
  }
  // the wood fired oven in the free back corner
  if (b.W > b.L + 2.8) {
    const leftCounter = b.cu - U.u0 < U.u1 - b.cu;
    k.at(leftCounter ? U.u1 - 1.0 : U.u0 + 1.0, U.v1 - 0.75, 'f');
    Pc.oven(k);
  }
  tablesIn(k, U, r, U.u0 + 0.3, U.v0 + 1.3, U.u1 - 0.3, b.cv - 1.0, () => Pc.cafeSet(k, r.pick(['#b5281e', '#2a2a2a', '#1f6f3a']), '#f4f1ea', { patron: true }), 2.3, 2.4);
};
LAYOUT.bakery = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 3.4, reg: false });
  k.at(b.cu, b.cv, b.face);
  Pc.displayCase(k, Math.min(3.4, b.W - 1.6), 0.95, (kk, x0, x1, h) => {
    for (let x = x0; x < x1; x += 0.22) kk.ball(x, h + 0.1, 0, 0.1, 0.06, 0.07, C(r.pick(PAL.bread), 0.1, r), 6);
  });
  Pc.register(k, b.L / 2 + 0.2, 0.05, 0.95);
  k.with(0, 1.25, 'f', () => Pc.wallShelf(k, Math.min(3.4, b.W - 1.2), 1.8, r, PAL.bread, { frame: '#8a5a3a', fill: (kk, x0, x1, y, z0, z1) => {
    for (let x = x0 + 0.1; x < x1 - 0.1; x += 0.2) kk.ball(x, y + 0.1, (z0 + z1) / 2, 0.09, 0.08, 0.14, C(r.pick(PAL.bread), 0.1, r), 6);
  } }));
  tablesIn(k, U, r, U.u0 + 0.3, U.v0 + 1.3, U.u1 - 0.3, b.cv - 1.2, () => Pc.cafeSet(k, '#ffffff', '#e8d8c0', { patron: true }), 2.4, 2.2);
};
LAYOUT.gelato = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 3.2, reg: false, body: r.pick(['#ffafcc', '#a9e5d0', '#ffffff']) });
  k.at(b.cu, b.cv, b.face);
  Pc.displayCase(k, Math.min(3.2, b.W - 1.6), 1.0, (kk, x0, x1, h) => {
    for (let x = x0; x < x1 - 0.2; x += 0.3)
      for (const z of [-0.15, 0.1]) kk.box(x, h - 0.04, z - 0.1, x + 0.26, h + 0.08, z + 0.1, C(r.pick(PAL.sweets)));
  });
  Pc.register(k, b.L / 2 + 0.2, 0.05);
  // window bar with stools
  const dz = doorZone(U);
  for (const u of slots(U.u0 + 0.4, U.u1 - 0.4, 0.6, 0.2, [dz])) {
    k.at(u, U.v0 + 0.3, 'f');
    k.box(-0.4, 1.0, -0.15, 0.4, 1.04, 0.2, C('#ffffff'));
    k.solidR(-0.4, -0.15, 0.4, 0.2, 1.04);
    k.with(0, 0.6, 'f', () => Pc.stool(k, r.pick(['#ffafcc', '#8fe3cf', '#ffe066']), 0.75, { patron: true }));
  }
  tablesIn(k, U, r, U.u0 + 0.3, U.v0 + 2.0, U.u1 - 0.3, b.cv - 1.0, () => Pc.cafeSet(k, '#ffffff', '#ffafcc', { patron: true }), 2.4, 2.2);
};
LAYOUT.juice = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 3.0, body: '#6abf4b', top: '#f4f1ea' });
  for (let i = 0; i < 3; i++) k.cyl(-0.6 + i * 0.35, 1.0, 0.1, 0.07, 0.07, 0.28, C(['#ffb000', '#7ac943', '#ff5a3a'][i]), 10, k.g);
  k.with(0, 1.43, 'f', () => Pc.menuBoard(k, 2.0));
  for (let i = 0; i < 2; i++) k.at(b.cu + (i ? 1 : -1) * (b.L / 2 + 0.5), b.cv, b.face) && Pc.crate(k, ['#ffb000', '#ff5a3a'][i], r);
  for (let x = -b.L / 2 + 0.4; x < b.L / 2 - 0.2; x += 0.75) {
    k.at(b.cu, b.cv, b.face);
    k.with(x, -0.75, 'b', () => Pc.stool(k, '#4caf50', 0.78, { patron: true }));
  }
  tablesIn(k, U, r, U.u0 + 0.3, U.v0 + 1.3, U.u1 - 0.3, b.cv - 1.8, () => Pc.cafeSet(k, '#ffffff', '#e6f7d6', { patron: true }), 2.4, 2.2);
};
LAYOUT.grocery = (k, U, r) => {
  const b = shopBase(k, U, r, { counterSide: 'side', counterLen: 1.8 });
  const W = b.W, D = b.D;
  k.at((U.u0 + U.u1) / 2, U.v1 - 0.4, 'f');
  Pc.fridgeWall(k, Math.min(W - 0.8, 6), r, PAL.drinks);
  const dz = doorZone(U);
  const left = b.face === 'r';
  const ga = left ? U.u0 + 2.8 : U.u0 + 1.2, gb = left ? U.u1 - 1.2 : U.u1 - 2.8;
  const glen = Math.max(1.2, D - 4.2);
  for (const u of slots(ga, gb, 0.7, 1.3, [])) {
    k.at(u, U.v0 + 2.0 + glen / 2, 'r');
    Pc.gondola(k, glen, r, PAL.grocery);
  }
  const fr = ['#ffb000', '#ff5a3a', '#7ac943', '#ffe14d', '#c8361d'];
  for (const u of slots(U.u0 + 0.5, U.u1 - 0.5, 0.65, 0.15, [dz]).slice(0, 4)) {
    k.at(u, U.v0 + 0.45, 'b');
    Pc.crate(k, r.pick(fr), r);
  }
};
LAYOUT.pharmacy = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 2.6, body: '#ffffff', top: '#e8f5ee' });
  k.with(0, 1.25, 'f', () => {
    Pc.wallShelf(k, Math.min(3, b.W - 1.4), 2.0, r, PAL.pharmacy);
    k.box(-0.25, 2.2, -0.05, 0.25, 2.3, 0, C('#1fbf5c'), k.e);
    k.box(-0.05, 2.0, -0.05, 0.05, 2.5, 0, C('#1fbf5c'), k.e);
  });
  const glen = Math.max(1.2, b.D - 4.4);
  for (const u of slots(U.u0 + 1.3, U.u1 - 1.3, 0.7, 1.4, [doorZone(U)])) {
    k.at(u, U.v0 + 1.6 + glen / 2, 'r');
    Pc.gondola(k, glen, r, PAL.pharmacy);
  }
};
LAYOUT.boutique = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 1.8, counterSide: 'side', body: r.pick(['#1f1f1f', '#ffffff', '#d96aa0']), top: '#f4efe6' });
  const W = b.W, D = b.D;
  const left = b.face === 'r';
  // wall of folded clothes and a mirror
  k.at((U.u0 + U.u1) / 2, U.v1 - 0.25, 'f');
  Pc.wallShelf(k, Math.min(W - 2.6, 4), 2.0, r, PAL.clothes, { frame: '#f4efe6', fill: (kk, x0, x1, y) => {
    for (let x = x0; x < x1 - 0.3; x += 0.36) for (let s = 0; s < 3; s++) kk.box(x, y + s * 0.07, -0.1, x + 0.3, y + s * 0.07 + 0.06, 0.12, C(r.pick(PAL.clothes)));
  } });
  k.at(left ? U.u1 - 0.05 : U.u0 + 0.05, U.v1 - 1.6, left ? 'l' : 'r');
  Pc.mirror(k, 0.8, 1.8);
  // racks in the middle
  const ru = slots(U.u0 + 2.0, U.u1 - 2.0, 1.4, 0.9, []);
  for (const u of ru) {
    k.at(u, U.v0 + 2.4 + (D - 4.4) / 2, 'r');
    Pc.rack(k, Math.max(1.0, Math.min(2.2, D - 4.4)), r, PAL.clothes);
  }
  // mannequins in the window
  const dz = doorZone(U);
  for (const u of slots(U.u0 + 0.6, U.u1 - 0.6, 0.6, 1.2, [dz]).slice(0, 3)) {
    k.at(u, U.v0 + 0.55, 'f');
    Pc.mannequin(k, r.pick(PAL.clothes));
  }
  // fitting room curtain in a back corner
  const fu = left ? U.u0 + 0.6 : U.u1 - 0.6;
  k.at(fu, U.v1 - 0.6, 'f');
  k.box(-0.55, 0, -0.55, 0.55, 2.2, -0.5, C(r.pick(['#7a2f55', '#1d3557', '#c8a050'])));
  k.solidR(-0.55, -0.55, 0.55, 0.55, 2.2);
};
LAYOUT.books = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 1.6, counterSide: 'side', body: '#5b3a29', top: '#3a2a1a' });
  const left = b.face === 'r';
  const W = b.W, D = b.D;
  const wood = r.pick(WOOD);
  for (const u of slots(U.u0 + 0.2, U.u1 - 0.2, 1.0, 0.02, [])) k.at(u, U.v1 - 0.2, 'f') && Pc.bookshelf(k, 1.0, 2.3, wood, r);
  for (const v of slots(U.v0 + 2.6, U.v1 - 0.7, 1.0, 0.02, [])) k.at(left ? U.u1 - 0.2 : U.u0 + 0.2, v, left ? 'l' : 'r') && Pc.bookshelf(k, 1.0, 2.3, wood, r);
  // free standing shelves in rows and a reading corner
  const fs = U.v0 + 3.4, fe = U.v1 - 1.4;
  if (fe - fs > 1.2)
    for (const u of slots(U.u0 + 2.2, U.u1 - 2.2, 0.4, 1.6, [])) {
      k.at(u, (fs + fe) / 2, 'r');
      Pc.bookshelf(k, Math.min(2.4, fe - fs), 1.5, wood, r, true);
    }
  // a reading corner by the window (if it is not in front of the door)
  const au = left ? U.u1 - 0.8 : U.u0 + 0.8, dz = doorZone(U);
  if (au + 0.45 < dz[0] || au - 0.45 > dz[1]) {
    k.at(au, U.v0 + 0.9, left ? 'l' : 'r');
    Pc.armchair(k, r.pick(['#7a2f2f', '#2f4a3a', '#3f5a7a']), { patron: true });
    k.at(au, U.v0 + 1.8, 'f');
    Pc.lampFloor(k);
  }
  void W;
};
LAYOUT.flowers = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 1.8, body: '#f3d8e6', top: '#ffffff' });
  const dz = doorZone(U);
  for (const u of slots(U.u0 + 0.4, U.u1 - 0.4, 0.5, 0.1, [dz])) k.at(u, U.v0 + 0.5, 'f') && Pc.flowers(k, r);
  for (const v of slots(U.v0 + 1.4, b.cv - 0.6, 0.5, 0.1, [])) {
    k.at(U.u0 + 0.4, v, 'r');
    Pc.flowers(k, r);
    k.at(U.u1 - 0.4, v, 'l');
    Pc.flowers(k, r);
  }
  for (let i = 0; i < 3; i++) {
    k.at(lerp(U.u0 + 1.6, U.u1 - 1.6, (i + 0.5) / 3), (U.v0 + b.cv) / 2 + 0.3, 'f');
    Pc.plant(k, true);
  }
};
LAYOUT.arcade = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 2.2, body: '#1b1035', top: '#3df2ff' });
  const cols = ['#ff3d9a', '#3df2ff', '#b65cff', '#ffe14d', '#4dff88', '#ff7a3d'];
  for (const v of slots(U.v0 + 1.3, b.cv - 0.4, 0.8, 0.15, [])) {
    k.at(U.u0 + 0.5, v, 'r');
    Pc.cabinet(k, r.pick(cols), r);
    k.at(U.u1 - 0.5, v, 'l');
    Pc.cabinet(k, r.pick(cols), r);
  }
  k.at((U.u0 + U.u1) / 2, (U.v0 + b.cv) / 2 + 0.4, 'f');
  if (b.W > 3.6) Pc.claw(k, r);
  if (b.W > 7.6) {
    // air hockey table
    k.with(1.6, 0, 'r', () => {
      k.box(-1.0, 0, -0.55, 1.0, 0.8, 0.55, C('#1d3557'));
      k.box(-0.95, 0.8, -0.5, 0.95, 0.82, 0.5, C('#e8f4ff'), k.e);
      k.box(-0.02, 0.82, -0.5, 0.02, 0.825, 0.5, C('#ff3d9a'), k.e);
      k.solidR(-1.0, -0.55, 1.0, 0.55, 0.85);
    });
  }
  // neon strips along the walls
  k.at((U.u0 + U.u1) / 2, U.v1 - 0.03, 'f');
  k.box(-(b.W / 2) + 0.2, U.h - 0.35, -0.02, b.W / 2 - 0.2, U.h - 0.3, 0, C('#ff3d9a'), k.e);
  k.at(U.u0 + 0.03, (U.v0 + U.v1) / 2, 'r');
  k.box(-(b.D / 2) + 0.3, U.h - 0.35, -0.02, b.D / 2 - 0.3, U.h - 0.3, 0, C('#3df2ff'), k.e);
  k.at(U.u1 - 0.03, (U.v0 + U.v1) / 2, 'l');
  k.box(-(b.D / 2) + 0.3, U.h - 0.35, -0.02, b.D / 2 - 0.3, U.h - 0.3, 0, C('#3df2ff'), k.e);
};
LAYOUT.surf = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 2.0, counterSide: 'side', body: '#d9b07a', top: '#1d6f8a' });
  const left = b.face === 'r';
  const cols = ['#ff6f61', '#2ec4b6', '#ffbf46', '#3a86ff', '#ffffff', '#ff006e', '#06d6a0'];
  for (const u of slots(U.u0 + 0.4, U.u1 - 0.4, 0.55, 0.05, [])) k.at(u, U.v1 - 0.2, 'f') && Pc.surfboard(k, r.pick(cols));
  for (const v of slots(U.v0 + 1.6, U.v1 - 1.0, 0.55, 0.05, [])) k.at(left ? U.u1 - 0.2 : U.u0 + 0.2, v, left ? 'l' : 'r') && Pc.surfboard(k, r.pick(cols));
  k.at((U.u0 + U.u1) / 2, U.v1 - 0.2, 'f');
  k.solidR(-b.W / 2 + 0.1, -0.12, b.W / 2 - 0.1, 0.12, 2.1);
  k.at(left ? U.u1 - 0.2 : U.u0 + 0.2, (U.v0 + 1.6 + U.v1 - 1.0) / 2, 'f');
  k.solidR(-0.12, -(U.v1 - U.v0 - 2.6) / 2, 0.12, (U.v1 - U.v0 - 2.6) / 2, 2.1);
  for (const u of slots(U.u0 + 1.6, U.u1 - 1.6, 1.3, 1.0, [])) {
    k.at(u, (U.v0 + U.v1) / 2 + 0.3, 'r');
    Pc.rack(k, 1.4, r, ['#111111', '#1d3557', '#2a9d8f', '#e76f51']);
  }
};
LAYOUT.toys = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 1.8, body: '#ffbe0b', top: '#ffffff' });
  for (const v of slots(U.v0 + 1.2, b.cv - 0.6, 1.2, 0.1, [])) {
    k.at(U.u0 + 0.25, v, 'r');
    Pc.wallShelf(k, 1.2, 1.9, r, PAL.toys);
    k.at(U.u1 - 0.25, v, 'l');
    Pc.wallShelf(k, 1.2, 1.9, r, PAL.toys);
  }
  const cu = (U.u0 + U.u1) / 2;
  k.at(cu, (U.v0 + b.cv) / 2 + 0.2, 'f');
  if (b.W > 4.5) {
    Pc.table(k, 1.6, 1.0, '#3a86ff', 0.6);
    for (let i = 0; i < 4; i++) k.box(-0.6 + i * 0.32, 0.6, -0.08, -0.34 + i * 0.32, 0.78, 0.08, C(PAL.toys[i]));
    k.with(1.3, 0, 'f', () => Pc.teddy(k, '#a8703a', 2.2));
    k.with(-1.3, 0.2, 'f', () => {
      k.box(-0.35, 0, -0.3, 0.35, 0.45, 0.3, C('#ff006e'));
      for (let i = 0; i < 8; i++) k.ball(r.range(-0.25, 0.25), 0.5, r.range(-0.2, 0.2), 0.1, 0.1, 0.1, C(r.pick(PAL.toys)), 6);
      k.solidR(-0.35, -0.3, 0.35, 0.3, 0.5);
    });
  }
};
LAYOUT.electronics = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 2.0, counterSide: 'side', body: '#1565c0', top: '#ffffff' });
  k.at((U.u0 + U.u1) / 2, U.v1 - 0.05, 'f');
  const n = Math.max(1, Math.floor((b.W - 1) / 1.5));
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 2; j++) k.with(-((n - 1) * 1.5) / 2 + i * 1.5, 0, 'f', () => Pc.tv(k, 1.3, 0.8 + j * 0.95, true));
  for (const u of slots(U.u0 + 2.0, U.u1 - 2.0, 1.4, 1.0, [doorZone(U)])) {
    k.at(u, (U.v0 + U.v1) / 2 + 0.6, 'f');
    Pc.table(k, 1.4, 0.8, '#f4f4f2', 0.9);
    for (let i = 0; i < 3; i++) {
      k.box(-0.55 + i * 0.4, 0.9, -0.15, -0.25 + i * 0.4, 0.92, 0.1, C('#2a2a2a'), k.s);
      k.box(-0.55 + i * 0.4, 0.92, 0.08, -0.25 + i * 0.4, 1.12, 0.1, C(r.pick(['#3a8ad0', '#4ab070', '#d0703a'])), k.e);
    }
  }
};
LAYOUT.salon = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 1.6, counterSide: 'side', body: '#ffffff', top: '#d8c8e0' });
  const left = b.face === 'r';
  const wallU = left ? U.u1 - 0.05 : U.u0 + 0.05;
  for (const v of slots(U.v0 + 1.6, U.v1 - 0.8, 0.9, 0.5, [])) {
    k.at(wallU, v, left ? 'l' : 'r');
    Pc.mirror(k, 0.7, 1.0, 1.0);
    k.box(-0.4, 0.85, -0.25, 0.4, 0.9, 0, C('#f4f4f2'));
    k.at(left ? U.u1 - 1.1 : U.u0 + 1.1, v, left ? 'r' : 'l');
    Pc.salonChair(k, r);
  }
  // waiting bench by the window
  const dz = doorZone(U);
  const us = slots(U.u0 + 0.5, U.u1 - 0.5, 1.6, 0.3, [dz]);
  if (us.length) {
    k.at(us[0], U.v0 + 0.6, 'b');
    Pc.sofa(k, 1.6, '#2a2a2a', { seat: { patron: true } });
  }
};
// the car dealer: sports cars by the window (real ones, see dealer.js), the desk at the back
LAYOUT.cars = (k, U, r) => {
  const b = shopBase(k, U, r, { counterLen: 2.6, body: '#1c1f26', top: '#e8e8ea' });
  k.cars = [];
  const lit = C('#fff6dc'), dark = C('#23262d');
  for (const u of slots(U.u0 + 0.3, U.u1 - 0.3, 3.75, 0.25, [doorZone(U)])) {
    k.at(u, U.v0 + 3.05, 'f');
    k.box(-1.85, 0, -2.55, 1.85, 0.03, 2.55, dark, k.s);
    k.box(-1.85, 0, -2.55, -1.8, 0.04, 2.55, lit, k.e);
    k.box(1.8, 0, -2.55, 1.85, 0.04, 2.55, lit, k.e);
    const [x, z] = k.wp(0, 0);
    k.cars.push({ x, z, y: U.y + 0.03, rot: k.yaw(0, -1) + 0.32 });
    // a long lamp over each of them
    k.box(-0.08, U.h - 0.12, -2, 0.08, U.h - 0.04, 2, lit, k.e);
  }
  // pictures and tyres along the back wall
  k.at((U.u0 + U.u1) / 2, U.v1 - 0.02, 'f');
  const W = b.W;
  k.box(-W / 2 + 0.3, 1.0, -0.05, W / 2 - 0.3, 1.12, 0, C('#e0402a'));
  for (let x = -W / 2 + 0.9; x < W / 2 - 1.6; x += 2.4) {
    k.box(x, 1.45, -0.05, x + 1.7, 2.45, 0, C('#15171b'));
    k.front(x + 0.08, 1.53, x + 1.62, 2.37, -0.055, C(r.pick(['#e0402a', '#1f6f8a', '#e9b22e', '#4b3a8a', '#2a9d6f'])), k.e);
    k.box(x + 0.3, 1.75, -0.07, x + 1.4, 1.95, -0.055, C('#f4f4f2'));
    k.box(x + 0.55, 1.95, -0.07, x + 1.1, 2.1, -0.055, C('#f4f4f2'));
  }
  for (const s of [-1, 1]) {
    k.at(s < 0 ? U.u0 + 0.45 : U.u1 - 0.45, U.v1 - 0.5, 'f');
    if (Math.abs(k.pu - b.cu) < b.L / 2 + 0.6) continue;
    for (let i = 0; i < 4; i++) k.cyl(0, i * 0.23, 0, 0.33, 0.33, 0.21, C('#17181a'), 16);
    k.solidR(-0.33, -0.33, 0.33, 0.33, 0.92);
  }
};
// a gun on a wall, in a case or on a stand: at (x, y, z) of the kit, its muzzle along `along`,
// lying on its side (lie) or standing on its butt (stand)
const _gm = new THREE.Matrix4(), _gq = new THREE.Quaternion(), _ge = new THREE.Euler(), _gp = new THREE.Vector3(), _gs = new THREE.Vector3();
function gunAt(k, kind, x, y, z, { along = [1, 0], lie = false, stand = false, s = 1 } = {}) {
  const [wx, wz] = k.wp(x, z);
  _ge.set(stand ? -Math.PI / 2 : 0, k.yaw(along[0], along[1]), lie ? Math.PI / 2 : 0, 'YXZ');
  _gm.compose(_gp.set(wx, k.y + y, wz), _gq.setFromEuler(_ge), _gs.set(s, s, s));
  gunInto(k.s, kind, _gm);
}
PAL.ammo = ['#4c5530', '#7a1f1f', '#c8a040', '#2a2a2a', '#d06a1f', '#3a4a6a', '#e8e0c8'];
LAYOUT.guns = (k, U, r) => {
  // the counter is a glass case full of handguns, the clerk behind it, guns all over the wall behind
  const b = shopBase(k, U, r, { counterLen: 3.4, reg: false });
  k.at(b.cu, b.cv, b.face);
  Pc.displayCase(k, b.L, 1.0, (kk, x0, x1, h) => {
    const list = ['pistol', 'revolver', 'pistol', 'revolver', 'smg', 'pistol'];
    let i = 0;
    for (let x = x0 + 0.15; x < x1 - 0.4; x += 0.45) gunAt(kk, list[i++ % list.length], x, h + 0.035, (i % 2 ? -0.08 : 0.08), { along: [1, 0], lie: true, s: 1.1 });
  });
  Pc.register(k, b.L / 2 - 0.35, 0.05, 1.42);
  // the back wall: a dark pegboard with three rows of guns
  const W = b.W, top = Math.min(U.h - 0.25, 3.3);
  k.at((U.u0 + U.u1) / 2, U.v1 - 0.02, 'f');
  k.box(-W / 2 + 0.25, 1.15, -0.04, W / 2 - 0.25, top, 0, C('#3a3f3a'));
  k.box(-W / 2 + 0.25, top, -0.06, W / 2 - 0.25, top + 0.08, 0, C('#7b4a26'));
  const rows = [[top - 0.35, ['rifle', 'shotgun', 'sniper', 'launcher', 'rifle', 'shotgun', 'sniper', 'smg']], [top - 0.95, ['shotgun', 'smg', 'rifle', 'smg', 'shotgun', 'rifle', 'launcher']], [1.55, ['pistol', 'revolver', 'smg', 'pistol', 'revolver', 'pistol', 'smg', 'revolver', 'pistol']]];
  rows.forEach(([y, list], ri) => {
    const step = ri === 2 ? 0.5 : 1.25;
    const n = Math.max(1, Math.floor((W - 0.8) / step));
    for (let i = 0; i < n; i++) {
      const kind = list[(i + ri) % list.length], e = gunExtent(kind);
      const x = -((n - 1) * step) / 2 + i * step - (e.z0 + e.z1) / 2;
      gunAt(k, kind, x, y, -0.09, { along: [1, 0] });
      k.box(x - 0.02, y - 0.12, -0.06, x + 0.02, y - 0.06, -0.04, C('#9aa1a8'), k.s); // the peg
    }
  });
  // a rocket launcher over the top of it all
  if (W > 4) gunAt(k, 'rpg', 0, top + 0.28, -0.12, { along: [1, 0], s: 1.1 });
  // side walls: shelves of ammo boxes on one side, a rack of long guns on their butts on the other
  const leftCase = b.cu < (U.u0 + U.u1) / 2;
  const sv0 = U.v0 + 1.7, sv1 = b.cv - 0.75;
  if (sv1 - sv0 > 1.2) {
    const len = sv1 - sv0, mid = (sv0 + sv1) / 2;
    k.at(leftCase ? U.u1 - 0.22 : U.u0 + 0.22, mid, leftCase ? 'l' : 'r');
    Pc.wallShelf(k, len, 1.9, r, PAL.ammo, { frame: '#5a3a28' });
    k.at(leftCase ? U.u0 + 0.2 : U.u1 - 0.2, mid, leftCase ? 'r' : 'l');
    const wood = C('#7b4a26');
    k.box(-len / 2, 0, -0.16, len / 2, 0.42, 0.14, wood);
    k.box(-len / 2, 1.18, 0.02, len / 2, 1.24, 0.14, wood);
    k.box(-len / 2, 0.42, 0.1, -len / 2 + 0.05, 1.24, 0.14, wood);
    k.box(len / 2 - 0.05, 0.42, 0.1, len / 2, 1.24, 0.14, wood);
    const tall = ['rifle', 'shotgun', 'sniper', 'rifle', 'launcher', 'shotgun', 'smg'];
    let i = 0;
    for (let x = -len / 2 + 0.25; x < len / 2 - 0.15; x += 0.32) {
      const kind = tall[i++ % tall.length];
      gunAt(k, kind, x, 0.43 - gunExtent(kind).z0, 0.02, { along: [1, 0], stand: true });
    }
    k.solidR(-len / 2, -0.16, len / 2, 0.14, 1.6);
  }
  // in the middle: a table with the big stuff (the minigun!) and body armor on a stand
  const tv = (U.v0 + b.cv) / 2 + 0.2, dz = doorZone(U);
  if (b.W > 5.5 && b.cv - U.v0 > 5.2) {
    k.at((U.u0 + U.u1) / 2, tv, 'f');
    Pc.table(k, 1.7, 0.8, '#2a2a2a', 0.82);
    gunAt(k, 'minigun', -0.45, 0.82 + 0.08, 0.05, { along: [1, 0], lie: true });
    k.box(0.35, 0.82, -0.2, 0.75, 0.97, 0.2, C('#4c5530'));
    k.box(0.37, 0.97, -0.18, 0.73, 0.99, 0.18, C('#c8a040'));
  }
  const mu = leftCase ? U.u1 - 0.7 : U.u0 + 0.7;
  if (mu + 0.3 < dz[0] || mu - 0.3 > dz[1]) {
    k.at(mu, U.v0 + 0.7, 'f');
    Pc.mannequin(k, '#2c5aa8');
  }
};
// one cut stone (the rubies are the big red ones)
const GEMS = ['#e0143c', '#e0143c', '#3df2ff', '#ffffff', '#2fbf71', '#6d5bff'];
function gem(k, x, y, z, s, c) {
  k.cyl(x, y, z, s * 0.2, s, s * 0.8, C(c), 8, k.s);
  k.cyl(x, y + s * 0.8, z, s, s * 0.6, s * 0.35, C(c), 8, k.s);
}
LAYOUT.jewels = (k, U, r) => {
  // the clerk stands behind a glass case of rubies, more cases along the walls, and one big ruby in the middle
  const b = shopBase(k, U, r, { counterLen: 3.2, reg: false }), wood = '#3a1420', gold = C('#d9a441');
  const cushions = (kk, x0, x1, h) => {
    for (let x = x0 + 0.2, i = 0; x < x1 - 0.1; x += 0.36, i++) {
      kk.box(x - 0.12, h, -0.14, x + 0.12, h + 0.05, 0.12, C('#f7f1e6'));
      gem(kk, x, h + 0.05, -0.01, 0.055, GEMS[i % GEMS.length]);
    }
  };
  k.at(b.cu, b.cv, b.face);
  Pc.displayCase(k, b.L, 1.0, cushions);
  Pc.register(k, b.L / 2 - 0.35, 0.05, 1.42);
  // behind the counter: lit shelves in a dark, gilded frame
  k.at((U.u0 + U.u1) / 2, U.v1 - 0.02, 'f');
  const w = Math.min(b.W - 0.6, 7) / 2, top = Math.min(U.h - 0.3, 2.9);
  k.box(-w, 0.9, -0.1, w, top, 0, C(wood));
  k.box(-w, top, -0.14, w, top + 0.07, 0, gold, k.s);
  for (let y = 1.3; y < top - 0.35; y += 0.5) {
    k.box(-w + 0.1, y, -0.32, w - 0.1, y + 0.03, -0.1, gold, k.s);
    k.box(-w + 0.1, y + 0.4, -0.13, w - 0.1, y + 0.43, -0.1, C('#fff0d0'), k.e);
    for (let x = -w + 0.35, i = 0; x < w - 0.2; x += 0.5, i++) gem(k, x, y + 0.03, -0.21, 0.07, GEMS[(i + Math.round(y * 2)) % GEMS.length]);
  }
  // glass cases along both side walls
  const v0 = U.v0 + 1.6, v1 = b.cv - 1.5, dz = doorZone(U);
  if (v1 - v0 > 1.4)
    for (const [u, face, at] of [[U.u0 + 0.45, 'r', U.u0 + 0.9], [U.u1 - 0.45, 'l', U.u1 - 0.9]]) {
      if (at > dz[0] && at < dz[1] && v0 < U.v0 + 1.2) continue;
      k.at(u, (v0 + v1) / 2, face);
      Pc.displayCase(k, Math.min(3.4, v1 - v0), 1.0, cushions);
    }
  // the pride of the house, on a pillar under glass
  if (b.W > 6 && b.cv - U.v0 > 5) {
    k.at((U.u0 + U.u1) / 2, (U.v0 + b.cv) / 2, 'f');
    k.box(-0.3, 0, -0.3, 0.3, 1.0, 0.3, C(wood));
    k.box(-0.33, 1.0, -0.33, 0.33, 1.05, 0.33, gold, k.s);
    gem(k, 0, 1.1, 0, 0.16, '#e0143c');
    k.box(-0.28, 1.05, -0.28, 0.28, 1.6, 0.28, null, k.g);
    k.solidR(-0.33, -0.33, 0.33, 0.33, 1.6);
  }
};
// the other shop names fall back to these
LAYOUT.shop = LAYOUT.cafe;

LAYOUT.lobby = (k, U, r) => {
  const W = U.u1 - U.u0, D = U.v1 - U.v0;
  lamps(k, U);
  const dz = doorZone(U);
  const leftDoor = (dz[0] + dz[1]) / 2 < (U.u0 + U.u1) / 2;
  // stairs up along one side wall, mailboxes on the other
  const run = Math.min(D - 2.6, 4.5);
  const sw = Math.min(1.1, W * 0.35);
  k.at(leftDoor ? U.u1 - sw / 2 : U.u0 + sw / 2, U.v1 - run / 2, 'r');
  Pc.stairs(k, sw, run, U.h - 0.5, r.pick(['#d8d0c0', '#8a6a4a', '#c8c8c4']), leftDoor ? 1 : -1);
  if (U.bld) U.up = here(k, -run / 2 - 0.55, 0);
  k.at(leftDoor ? U.u0 + 0.02 : U.u1 - 0.02, U.v0 + 1.6, leftDoor ? 'r' : 'l');
  Pc.mailboxes(k, 3, 3);
  k.at(leftDoor ? U.u0 + 0.6 : U.u1 - 0.6, U.v1 - 0.5, 'f');
  if (W - sw > 1.8) Pc.plant(k, true);
  k.at((U.u0 + U.u1) / 2 + (leftDoor ? -sw / 2 : sw / 2), U.v1 - 0.02, 'f');
  if (W - sw > 1.6) {
    Pc.elevator(k, 2.2);
    if (U.bld) U.lift = here(k, 0, -0.85);
  }
  k.at((dz[0] + dz[1]) / 2, U.v0 + 0.5, 'b');
  Pc.rug(k, 1.2, 0.7, '#5a4a3a');
  const lines = LINES.lobby;
  if (W - sw > 1.6 && D > 5) {
    k.at(leftDoor ? U.u0 + 0.35 : U.u1 - 0.35, U.v0 + 3.4, leftDoor ? 'r' : 'l');
    k.box(-0.55, 0, -0.2, 0.55, 0.45, 0.2, C('#7a5a3a'));
    k.solidR(-0.55, -0.2, 0.55, 0.2, 0.45);
    k.seat(-0.25, -0.05, 0.45, { patron: true, lines });
    k.seat(0.25, -0.05, 0.45, {});
  }
};

// a floor upstairs in an apartment building: the corridor with the lift at one end and the
// stairs (a door down, a flight up) at the other
LAYOUT.corridor = (k, U, r) => {
  const vm = (U.v0 + U.v1) / 2;
  for (let u = U.u0 + 1.8; u < U.u1 - 1.2; u += 3.6) {
    k.at(u, vm, 'f');
    Pc.ceilingLamp(k, U.h);
  }
  // the lift on the end wall, with the floor number lit above it
  k.at(U.u1 - 0.02, vm, 'l');
  Pc.elevator(k, 2.2);
  U.lift = here(k, 0, -0.85);
  // the stairs: a door to the flight down, and the flight up along the side wall
  const sw = 0.95, run = 3.3;
  k.at(U.u0 + 0.02, U.v0 + 0.62, 'r');
  k.box(-0.47, 0, -0.07, 0.47, 2.12, 0, C('#e8e4dc'));
  k.box(-0.41, 0, -0.09, 0.41, 2.05, -0.06, C(U.doorCol || '#5b6f86'));
  k.box(0.22, 0.98, -0.12, 0.34, 1.02, -0.08, C('#d8d8d8'), k.s);
  k.box(-0.2, 2.2, -0.1, 0.2, 2.36, -0.09, C('#2e9d4f'), k.e);
  U.down = here(k, 0, -0.8);
  if (!U.top) {
    k.at(U.u0 + 0.3 + run / 2, U.v1 - sw / 2 - 0.02, 'b');
    Pc.stairs(k, sw, run, U.h - 0.15, r.pick(['#d8d0c0', '#c8c8c4', '#8a6a4a']), 1);
    U.up = here(k, -run / 2 - 0.5, 0);
  }
  // a doormat at every flat
  for (const d of U.mats || []) {
    k.at(d[0], d[1], 'f');
    Pc.rug(k, 0.8, 0.5, r.pick(['#7a5a3a', '#3a4a5a', '#8a3a3a', '#4a6a3a']));
  }
};

LAYOUT.hotel = (k, U, r) => {
  const W = U.u1 - U.u0, D = U.v1 - U.v0;
  const deco = r.pick(['#3aa8a0', '#e88aa8', '#c8a050', '#5a8ad0']);
  // reception desk across the back with a key board behind it
  const L = Math.min(W * 0.45, 6);
  const cu = U.u0 + W * 0.62;
  k.at(cu, U.v1 - 1.45, 'f');
  Pc.counter(k, L, deco, '#f4efe6', 1.05);
  k.box(-L / 2, 0.15, -0.41, L / 2, 0.25, -0.4, C('#c8a050'), k.s);
  k.ball(L / 2 - 0.4, 1.09, -0.1, 0.06, 0.04, 0.06, C('#d8b050'), 8, k.s);
  Pc.register(k, -L / 2 + 0.6, 0.05, 1.05);
  k.spot(-L / 4, 0.75, LINES.hotel);
  if (L > 3.5) k.spot(L / 4, 0.75, LINES.hotel);
  k.with(0, 1.43, 'f', () => {
    k.box(-1.2, 1.3, -0.05, 1.2, 2.3, 0, C('#5a3a28'));
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) k.box(-1.1 + i * 0.37, 1.4 + j * 0.3, -0.07, -0.85 + i * 0.37, 1.62 + j * 0.3, -0.05, C('#3a2418'));
    k.box(-1.6, 2.45, -0.06, 1.6, 2.75, 0, C(deco), k.e);
  });
  // deco stripes on the side walls
  for (const [u, f] of [[U.u0 + 0.02, 'r'], [U.u1 - 0.02, 'l']]) {
    k.at(u, (U.v0 + U.v1) / 2, f);
    for (const y of [0.9, 1.0]) k.box(-D / 2 + 0.4, y, -0.02, D / 2 - 0.4, y + 0.05, 0, C(deco));
  }
  // sitting area: two sofas and armchairs around a coffee table on a big rug
  const su = U.u0 + Math.min(W * 0.28, 4), sv = U.v0 + D * 0.48;
  k.at(su, sv, 'f');
  Pc.rug(k, 3.6, 3.0, deco, '#f4efe6');
  Pc.coffeeTable(k, 1.2, 0.7, '#2a2a2a');
  k.with(0, 1.25, 'f', () => Pc.sofa(k, 2.0, r.pick(['#2a9d8f', '#e9c46a', '#f4efe6', '#c8553d']), { seat: { patron: true, cafe: true } }));
  k.with(0, -1.25, 'b', () => Pc.sofa(k, 2.0, r.pick(['#2a9d8f', '#e9c46a', '#f4efe6', '#c8553d']), { seat: { patron: true, cafe: true } }));
  // chandelier over it
  k.cyl(0, U.h - 1.0, 0, 0.02, 0.02, 1.0, C('#c8a050'), 4, k.s);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.ball(Math.cos(a) * 0.5, U.h - 1.05, Math.sin(a) * 0.5, 0.07, 0.1, 0.07, C('#fff1cf'), 6, k.e);
  }
  k.cyl(0, U.h - 1.1, 0, 0.55, 0.55, 0.04, C('#c8a050'), 16, k.s);
  // palms in pots and a luggage cart
  for (const [u, v] of [[U.u0 + 0.6, U.v0 + 0.6], [U.u1 - 0.6, U.v0 + 0.6], [U.u0 + 0.6, U.v1 - 0.6]]) {
    k.at(u, v, 'f');
    Pc.plant(k, true);
  }
  k.at(U.u1 - 1.2, U.v0 + 2.6, 'l');
  k.box(-0.5, 0.12, -0.3, 0.5, 0.18, 0.3, C('#c8a050'), k.s);
  for (const x of [-0.45, 0.45]) k.box(x - 0.025, 0.18, -0.03, x + 0.025, 1.7, 0.03, C('#c8a050'), k.s);
  k.box(-0.47, 1.65, -0.03, 0.47, 1.7, 0.03, C('#c8a050'), k.s);
  k.box(-0.35, 0.18, -0.22, 0.1, 0.75, 0.2, C('#7a2f2f'));
  k.box(0.12, 0.18, -0.2, 0.4, 0.55, 0.15, C('#1d3557'));
  k.solidR(-0.5, -0.3, 0.5, 0.3, 1.7);
  // elevators on the side wall
  k.at(U.u1 - 0.02, U.v1 - 2.6, 'l');
  if (D > 7) Pc.elevator(k, 2.5);
  for (let i = 0; i < 4; i++) {
    k.at(U.u0 + (W * (i + 0.5)) / 4, U.v0 + D * 0.3, 'f');
    Pc.ceilingLamp(k, U.h, '#fff1cf');
  }
};

LAYOUT.office = (k, U, r) => {
  const W = U.u1 - U.u0, D = U.v1 - U.v0;
  lamps(k, U);
  const cu = (U.u0 + U.u1) / 2;
  // security desk, turnstiles and a bank of lifts
  k.at(cu - Math.min(4, W * 0.25), U.v0 + D * 0.45, 'f');
  Pc.counter(k, 2.6, '#2a2f35', '#e8e4dc', 1.05);
  Pc.register(k, 0.6, 0.05, 1.05);
  k.spot(0, 0.85, LINES.office);
  for (let i = 0; i < 4; i++) {
    k.at(cu + 0.5 + i * 0.95, U.v0 + D * 0.55, 'f');
    k.box(-0.12, 0, -0.5, 0.12, 1.0, 0.5, C('#c0c6ca'), k.s);
    k.box(0.12, 0.85, -0.02, 0.55, 0.88, 0.02, null, k.g);
    k.solidR(-0.12, -0.5, 0.12, 0.5, 1.0);
  }
  for (const u of slots(U.u0 + 1.5, U.u1 - 1.5, 1.4, 0.8, [])) {
    if (Math.abs(u - cu) < 1) continue;
    k.at(u, U.v1 - 0.02, 'f');
    Pc.elevator(k, 2.6);
  }
  // logo wall, benches and plant boxes
  k.at(cu, U.v1 - 0.02, 'f');
  k.box(-1.5, 3.0, -0.08, 1.5, 3.6, 0, C(r.pick(['#3df2ff', '#ffd27a', '#ffffff'])), k.e);
  for (const u of slots(U.u0 + 1.0, U.u1 - 1.0, 2.0, 2.5, [doorZone(U)])) {
    k.at(u, U.v0 + 1.4, 'b');
    k.box(-0.9, 0, -0.25, 0.9, 0.45, 0.25, C('#8a6a4a'));
    k.solidR(-0.9, -0.25, 0.9, 0.25, 0.45);
    k.seat(-0.4, 0, 0.45, { patron: true });
    k.seat(0.4, 0, 0.45, {});
    k.with(0, 0.85, 'f', () => {
      k.box(-0.6, 0, -0.3, 0.6, 0.55, 0.3, C('#d8d4cc'));
      for (let i = 0; i < 3; i++) k.ball(-0.35 + i * 0.35, 0.8, 0, 0.3, 0.35, 0.25, C('#3c7a3a', 0.1, r), 6);
      k.solidR(-0.6, -0.3, 0.6, 0.3, 0.9);
    });
  }
};

// ------------------------------------------------------------------ doors
function leafGeometry(kind) {
  const g = new GB(true);
  const w = 1, h = 1, t = 0.05;
  if (kind === 'wood') {
    const c = col('#ffffff'), p = col('#e8e8e8');
    g.box(0, 0, -t / 2, w, h, t / 2, c, 0.5, { bottom: true });
    for (const z of [-t / 2 - 0.012, t / 2]) {
      g.box(0.15, 0.55, z, 0.85, 0.92, z + 0.012, p);
      g.box(0.15, 0.08, z, 0.85, 0.48, z + 0.012, p);
    }
    g.box(0.84, 0.47, -t / 2 - 0.06, 0.9, 0.5, t / 2 + 0.06, col('#c8b060'));
  } else {
    // aluminium frame and handle bar (the glass is a separate mesh)
    const c = col('#ffffff');
    g.box(0, 0, -t / 2, 0.07, h, t / 2, c, 0.5, { bottom: true });
    g.box(w - 0.07, 0, -t / 2, w, h, t / 2, c, 0.5, { bottom: true });
    g.box(0.07, 0, -t / 2, w - 0.07, 0.1, t / 2, c);
    g.box(0.07, h - 0.05, -t / 2, w - 0.07, h, t / 2, c);
    g.box(w - 0.2, 0.35, -t / 2 - 0.08, w - 0.17, 0.62, t / 2 + 0.08, col('#d8dcdf'));
  }
  return g.geometry();
}
function paneGeometry() {
  const g = new GB(false);
  g.quad([0.07, 0.1, 0.004], [0.93, 0.1, 0.004], [0.93, 0.95, 0.004], [0.07, 0.95, 0.004], [0, 0, 1], [0, 0], [1, 0], [1, 1], [0, 1]);
  g.quad([0.93, 0.1, -0.004], [0.07, 0.1, -0.004], [0.07, 0.95, -0.004], [0.93, 0.95, -0.004], [0, 0, -1], [0, 0], [1, 0], [1, 1], [0, 1]);
  return g.geometry();
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

export class Interiors {
  constructor(scene, city, q) {
    this.scene = scene;
    this.city = city;
    this.q = q;
    this.mats = {
      f: glowify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })),
      s: glowify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.35 })),
      e: new THREE.MeshBasicMaterial({ vertexColors: true }),
      g: new THREE.MeshStandardMaterial({ color: 0xdff0f6, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2, depthWrite: false }),
    };
    this.built = new Set();
    this.extra = []; // doors that come and go (the flats upstairs, made by floors.js)
    this.queue = [];
    this.todo = []; // rooms that are furnished a bit at a time: what is left to do
    this.nearDoors = [];
    this.doorR = q.low ? 200 : q.bloom ? 450 : 320; // doors further off than this are not drawn
    this.checkT = 0;
    this.inside = null;
    this.rIn = q.low ? 22 : 30;
    this.rOut = q.low ? 32 : 42;
  }

  // the doors: one instanced mesh per kind of leaf. There are thousands in town, so only the ones around
  // you are in the meshes: where they all stand is kept in this.all (see showDoors)
  init() {
    const doors = this.city.doors;
    this.leaves = { wood: [], glass: [] };
    for (const d of doors) {
      const n = d.double ? 2 : 1;
      d.leaves = [];
      for (let i = 0; i < n; i++) {
        const list = this.leaves[d.type];
        d.leaves.push({ kind: d.type, i: list.length, at: i });
        list.push(d);
      }
    }
    this.meshes = {};
    const doorMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    this.doorMat = doorMat;
    const frameMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.6 });
    const paneMat = new THREE.MeshStandardMaterial({ color: 0x9fc4d4, transparent: true, opacity: 0.3, roughness: 0.03, metalness: 0.3, depthWrite: false });
    this.paneMat = paneMat;
    const mk = (geo, mat, count) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = mat !== paneMat;
      m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };
    this.meshes.wood = mk(leafGeometry('wood'), doorMat, this.leaves.wood.length);
    this.meshes.glass = mk(leafGeometry('glass'), frameMat, this.leaves.glass.length);
    this.meshes.pane = mk(paneGeometry(), paneMat, this.leaves.glass.length);
    this.all = {};
    for (const k of ['wood', 'glass']) this.all[k] = { mat: new Float32Array(this.leaves[k].length * 16), color: new Float32Array(this.leaves[k].length * 3), slot: new Int32Array(this.leaves[k].length).fill(-1) };
    const c = new THREE.Color();
    for (const d of doors) {
      for (const L of d.leaves) c.set(d.color).toArray(this.all[L.kind].color, L.i * 3);
      this.placeDoor(d);
    }
    for (const m of [this.meshes.wood, this.meshes.glass]) m.setColorAt(0, c);
    this.showDoors(0, 0);
    // tiny meshes so that the shaders get compiled while loading
    const warm = new THREE.Group();
    const geo = new THREE.BoxGeometry(0.01, 0.01, 0.01);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(geo.attributes.position.count * 3).fill(1), 3));
    for (const m of Object.values(this.mats)) warm.add(new THREE.Mesh(geo, m));
    warm.position.set(0, -30, 0);
    this.scene.add(warm);
  }

  // put the doors around (x, z) in the meshes
  showDoors(x, z) {
    this.shownAt = [x, z];
    for (const kind of ['wood', 'glass']) {
      const A = this.all[kind], list = this.leaves[kind], ms = kind === 'wood' ? [this.meshes.wood] : [this.meshes.glass, this.meshes.pane];
      let n = 0;
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        if (Math.abs(d.x - x) > this.doorR || Math.abs(d.z - z) > this.doorR) {
          A.slot[i] = -1;
          continue;
        }
        A.slot[i] = n;
        for (let k = 0; k < 16; k++) ms[0].instanceMatrix.array[n * 16 + k] = A.mat[i * 16 + k];
        for (let k = 0; k < 3; k++) ms[0].instanceColor.array[n * 3 + k] = A.color[i * 3 + k];
        n++;
      }
      if (ms[1]) ms[1].instanceMatrix.array.set(ms[0].instanceMatrix.array.subarray(0, n * 16));
      ms[0].instanceColor.addUpdateRange(0, n * 3);
      ms[0].instanceColor.needsUpdate = true;
      for (const m of ms) {
        m.count = n;
        this.sendDoors(m);
      }
    }
  }
  sendDoors(m) {
    m.instanceMatrix.clearUpdateRanges();
    m.instanceMatrix.addUpdateRange(0, m.count * 16);
    m.instanceMatrix.needsUpdate = true;
  }

  placeDoor(d) {
    const [ax, az] = d.a, [bx, bz] = d.b;
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const ex = (bx - ax) / len, ez = (bz - az) / len;
    const n = d.leaves.length;
    const lw = len / n;
    for (const L of d.leaves) {
      // hinge at a (pointing to b) or at b (pointing to a)
      const hx = L.at ? bx : ax, hz = L.at ? bz : az;
      const dx = L.at ? -ex : ex, dz = L.at ? -ez : ez;
      const th0 = Math.atan2(-dz, dx);
      // swing inwards
      const tx = -Math.sin(th0), tz = -Math.cos(th0);
      const sgn = tx * d.inDir[0] + tz * d.inDir[1] > 0 ? 1 : -1;
      const th = th0 + sgn * d.open * 1.5;
      _q.setFromAxisAngle(_up, th);
      _p.set(hx, d.y, hz);
      if (d.gone) _s.set(0, 0, 0); // the building fell down (destroy.js)
      else _s.set(lw, d.h, 1);
      _m.compose(_p, _q, _s);
      if (L.mesh) {
        L.mesh.matrix.copy(_m);
        L.mesh.matrixWorldNeedsUpdate = true;
      } else {
        const A = this.all[L.kind], at = A.slot[L.i];
        _m.toArray(A.mat, L.i * 16);
        if (at < 0) continue;
        if (L.kind === 'wood') this.meshes.wood.setMatrixAt(at, _m);
        else {
          this.meshes.glass.setMatrixAt(at, _m);
          this.meshes.pane.setMatrixAt(at, _m);
        }
      }
    }
  }

  // a door of its own (upstairs): one mesh, in the colour of the door
  addDoor(d) {
    if (!this.leafGeo) this.leafGeo = leafGeometry('wood');
    const mat = glowify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, color: d.color }));
    const m = new THREE.Mesh(this.leafGeo, mat);
    m.matrixAutoUpdate = false;
    m.castShadow = false;
    m.receiveShadow = true;
    this.scene.add(m);
    d.leaves = [{ kind: 'wood', mesh: m, at: 0 }];
    this.extra.push(d);
    this.placeDoor(d);
  }
  dropDoor(d) {
    const i = this.extra.indexOf(d);
    if (i >= 0) this.extra.splice(i, 1);
    for (const L of d.leaves || []) {
      if (!L.mesh) continue;
      this.scene.remove(L.mesh);
      L.mesh.material.dispose();
    }
  }

  // ------------------------------------------------------------------ building and clearing rooms
  // (slow: the walls and furniture turn up over the next few pictures, one mesh at a time)
  build(U, slow = false) {
    const r = rng(U.seed);
    // (U.y is a height in the world already: the place only turns and moves the rooms)
    const was = place(U.X && U.X.rot ? { ...U.X, y: 0 } : null);
    // (the last room must be done: the builders are used over and over, making them grow every time is slow)
    while (this.todo.length) this.todo.shift().run();
    const k = new Kit(U.FL || U.F, U.y, r);
    if (!this.kit) this.kit = { f: k.f, s: k.s, e: k.e, g: k.g };
    else {
      Object.assign(k, this.kit);
      for (const n in this.kit) this.kit[n].empty();
    }
    const f = LAYOUT[U.kind === 'shop' ? U.sub : U.kind] || LAYOUT.shop;
    try {
      f(k, U, r);
    } catch (e) {
      console.warn('Could not furnish', U.kind, U.sub, e);
    }
    const group = new THREE.Group();
    // no shadow casting: the rooms are under a roof anyway, and it saves drawing them twice
    const add = (gb, mat) => {
      if (!gb.count) return;
      const m = new THREE.Mesh(gb.geometry(), mat);
      m.castShadow = false;
      m.receiveShadow = true;
      m.updateMatrixWorld(true);
      group.add(m);
    };
    for (const [gb, mat] of [[k.f, this.mats.f], [k.s, this.mats.s], [k.e, this.mats.e], [k.g, this.mats.g]]) {
      if (slow) this.todo.push({ U, group, run: () => add(gb, mat) });
      else add(gb, mat);
    }
    group.updateMatrixWorld = () => {}; // (nothing in here ever moves)
    this.scene.add(group);
    const boxes = k.solid.map(([R, h]) => {
      const b = this.city.addBox(R.x0, R.z0, R.x1, R.z1, h, U.y - 0.5);
      b.noCam = true; // furniture should not pull the camera in
      return b;
    });
    for (const s of k.seats) {
      s.unit = U;
      if (s.patron && !s.lines) s.lines = LINES.patron;
      this.city.benches.push(s);
    }
    for (const s of k.staff) {
      s.unit = U;
      const [x, z, , rot] = lifted(s.x, s.z);
      Object.assign(s, { x, z, rot: s.rot + rot });
    }
    const cars = (k.cars || []).map((s) => {
      const [x, z, , rot] = lifted(s.x, s.z);
      return { x, z, y: s.y, rot: s.rot + rot };
    });
    place(was);
    U.built = { group, boxes, seats: k.seats, staff: k.staff, cars };
    this.built.add(U);
    if (this.people) this.people.fillUnit(U, U.built);
    if (cars.length && this.onShowroom) this.onShowroom(U, cars);
  }
  clear(U) {
    const b = U.built;
    if (!b) return;
    if (this.people) this.people.vacate(U);
    if (this.todo.length) this.todo = this.todo.filter((t) => t.group !== b.group);
    this.scene.remove(b.group);
    b.group.traverse((o) => o.geometry && o.geometry.dispose());
    for (const box of b.boxes) this.city.removeBox(box);
    const set = new Set(b.seats);
    const list = this.city.benches;
    for (let i = list.length - 1; i >= 0; i--) if (set.has(list[i])) list.splice(i, 1);
    if (b.cars.length && this.onShowroom) this.onShowroom(U, null);
    U.built = null;
    this.built.delete(U);
  }

  // furnish the rooms around you while the game loads
  warm(player) {
    for (const U of this.city.units) if (!U.built && this.dist(U, player.x, player.z) < this.rIn) this.build(U);
  }

  dist(U, x, z) {
    const R = U.rect;
    const dx = Math.max(R.x0 - x, 0, x - R.x1), dz = Math.max(R.z0 - z, 0, z - R.z1);
    return Math.hypot(dx, dz);
  }

  // ------------------------------------------------------------------ every frame
  // (fast: driving so fast that you could not see into the shops anyway)
  update(dt, player, inCar, fast = false) {
    const px = player.x, pz = player.z;
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = 0.3;
      this.queue.length = 0;
      for (const U of this.city.units) {
        const d = this.dist(U, px, pz);
        if (!U.built && d < this.rIn && !U.gone) this.queue.push([d, U]);
        else if (U.built && (d > this.rOut || U.gone)) this.clear(U);
      }
      this.queue.sort((a, b) => a[0] - b[0]);
      // only the doors near you, or moving, need any work
      this.nearDoors.length = 0;
      for (const d of this.city.doors)
        if ((Math.abs(d.x - px) < 60 && Math.abs(d.z - pz) < 60) || d.open || d.target || d.holdT > 0 || !!d.gone !== !!d.wasGone) this.nearDoors.push(d);
    }
    // a little of the work at a time, so that no picture has to wait for it
    if (this.todo.length) this.todo.shift().run();
    else if (this.queue.length && !fast) {
      const [, U] = this.queue.shift();
      if (!U.built && !U.gone) this.build(U, true);
    }
    if (Math.abs(px - this.shownAt[0]) + Math.abs(pz - this.shownAt[1]) > 25) this.showDoors(px, pz);
    // where are you?
    let inside = null;
    if (!inCar)
      for (const U of this.built) {
        if (inUnit(U, px, pz) && Math.abs(player.y - U.y) < 1.3) inside = U;
      }
    this.inside = inside;
    player.unit = inside;
    // doors
    const anyChange = this.changed || (this.changed = { wood: false, glass: false });
    anyChange.wood = anyChange.glass = false;
    for (const d of this.nearDoors) this.stepDoor(d, dt, player, inCar, anyChange);
    for (const d of this.extra) this.stepDoor(d, dt, player, inCar, null);
    if (anyChange.wood) this.sendDoors(this.meshes.wood);
    if (anyChange.glass) {
      this.sendDoors(this.meshes.glass);
      this.sendDoors(this.meshes.pane);
    }
  }

  stepDoor(d, dt, player, inCar, changed) {
    if (!!d.gone !== !!d.wasGone) {
      d.wasGone = !!d.gone;
      this.placeDoor(d);
      if (changed) changed[d.type] = true;
    }
    if (d.gone) return;
    const dx = d.x - player.x, dz = d.z - player.z;
    const dd = dx * dx + dz * dz;
    if (dd > 900 && d.open === 0 && d.target === 0) return;
    if (d.holdT > 0) d.holdT -= dt; // somebody else (the police) is coming through
    if (d.auto) d.target = (!inCar && dd < 2.8 * 2.8 && Math.abs(player.y - d.y) < 1.5) || d.holdT > 0 ? 1 : 0;
    else if (dd > 15 * 15 && !(d.holdT > 0)) d.target = 0;
    if (d.open === d.target) return;
    const sp = d.auto ? 2.6 : 2.0;
    const was = d.open;
    d.open = d.target > d.open ? Math.min(d.target, d.open + dt * sp) : Math.max(d.target, d.open - dt * sp);
    d.box.off = d.open > 0.3;
    this.placeDoor(d);
    if (changed) changed[d.type] = true;
    // the sound as it starts to move (opening) or shuts (closing)
    if (this.onDoor && !d.auto && ((was === 0 && d.open > 0) || d.open === 0)) this.onDoor(d, d.open > 0);
  }

  // the door you could open or close with E
  doorNear(p) {
    let best = null, bd = 1.7;
    for (const list of [this.city.doors, this.extra])
      for (const d of list) {
        if (d.auto || d.gone) continue;
        const dx = d.x - p.x, dz = d.z - p.z;
        if (Math.abs(dx) > 2 || Math.abs(dz) > 2) continue;
        const dist = Math.hypot(dx, dz);
        if (dist < bd && Math.abs(p.y - d.y) < 1.2) {
          bd = dist;
          best = d;
        }
      }
    return best;
  }
  toggle(d) {
    d.target = d.target > 0.5 ? 0 : 1;
    // the furniture must be there before you look in
    if (d.target && d.unit && !d.unit.built) this.build(d.unit);
    while (d.target && this.todo.some((t) => t.U === d.unit)) this.todo.shift().run();
  }
}
