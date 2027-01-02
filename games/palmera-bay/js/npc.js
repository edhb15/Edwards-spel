// The people of Palmera Bay: they walk the sidewalks keeping to the right, wait for the green man,
// chat with friends, check their phones, sit on benches and at cafés, sunbathe, swim, jog, dance at
// the beach bar at night, sell tacos – and react to you: they look at you, talk back, get annoyed
// when you bump into them and jump out of the way of your car. Gunshots make everybody run or duck;
// somebody who is hit falls over and is knocked out (no blood, it's a cartoon city). Police
// officers run after you when you are wanted (police.js tells them where to go and when to shoot).
import * as THREE from '../lib/three.min.js';
import { createHuman, randomLook } from './human.js';
import { Animator } from './anim.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, rng, SpatialHash, nextFrame } from './util.js';
import { groundHeight, isRoad, WATER_Y, WATERLINE, PIER, BEACH_X, NX, NZ, BEACH_Z } from './city.js';
const BZ0 = BEACH_Z.z0, BZ1 = BEACH_Z.z1; // the beach

const L = {
  hello: ['Hey there!', 'Nice day, huh?', 'Hi! Love your shoes.', 'Morning! ...or is it afternoon?', 'Welcome to Palmera Bay!', 'Oh, hi!', 'Do I know you?', 'Hey! You look like someone famous.'],
  chat: [
    'Have you tried the tacos at Sunset Plaza?', 'The sunset from the pier is unreal.', 'I am SO late. Bye!', 'My cat learned to open the fridge.',
    'Watch out for the seagulls. They steal fries.', 'I could live on mango smoothies.', 'Downtown traffic is crazy today.', 'Have you seen the neon on Neon Mile at night?',
    'I lost my sunglasses. Again.', 'The ocean is so warm today!', 'I am thinking about learning to surf.', 'This city never sleeps!', 'Have a great day!',
    'Every car here is pink or teal. I love it.', 'I am training for a marathon. Well... thinking about it.', 'There is a party at the Sandbar tonight!',
  ],
  night: ['The neon is so pretty at night.', 'Party at the Sandbar!', 'Shouldn\'t you be in bed?', 'Look at all the stars!', 'The city looks amazing tonight.', 'I love the night breeze.'],
  morning: ['Ugh, I need coffee.', 'Early bird, huh?', 'Best time for a run!', 'Good morning!'],
  business: ['Can\'t talk, big meeting.', 'Sell! Sell! ...no wait. Buy!', 'Do you have an appointment?', 'I\'m on a call, sorry.', 'Time is money, friend.'],
  beach: ['Don\'t forget sunscreen!', 'The water is perfect today.', 'Did you see the dolphins earlier?', 'I could stay here forever.', 'Sand gets EVERYWHERE.'],
  lying: ['Mmm... you\'re blocking my sun.', 'Shh. Tanning.', 'Five more minutes...', 'Zzz... huh? Oh, hi.'],
  swim: ['Come on in, the water\'s great!', 'I think a fish touched my foot!', 'Race you to the buoy!'],
  vendor: ['Fresh tacos! Best in Palmera Bay!', 'Coconut water! Ice cold!', 'Churros! Get your churros!', 'Mango on a stick! Two dollars!', 'Hungry? I got you.'],
  bar: ['One more lemonade, please!', 'This song is my favourite!', 'Wanna dance?', 'Best beach bar in town.'],
  dance: ['Woo! This song!', 'Show me your moves!', 'Dance with us!', 'I can\'t stop!'],
  jog: ['Can\'t stop! Personal best!', 'On your left!', 'Huff... puff... hi!'],
  kid: ['Are you a superhero?', 'I can run super fast!', 'My mom said I can get ice cream!', 'Wanna race?'],
  bump: ['Hey! Watch where you\'re going!', 'Excuse YOU!', 'Ow! Rude!', 'Hey! My coffee!', 'Seriously?!', 'Watch it, buddy!'],
  excuse: ['Excuse me.', 'Oops, sorry.', 'Pardon me.', 'Can I get by?'],
  car: ['Whoa! Slow down!', 'Are you crazy?!', 'This is a sidewalk!', 'Learn to drive!', 'Watch out!!', 'Hey! I was walking here!'],
  down: ['Ouch! My dignity!', 'I\'m okay! I\'m okay!', 'Was that really necessary?!'],
  honk: ['Alright, alright!', 'Jeez!', 'I\'m moving!', 'Honk all you want!'],
  annoyed: ['Stop following me!', 'Can I help you?', 'You again?!', 'Personal space, please.'],
  cop: ['Stop! Police!', 'Freeze! ...please?', 'Hold it right there!', 'You\'re not getting away!', 'Come back here!', 'Halt!', 'In the name of the law, STOP!'],
  copTalk: ['Move along, citizen.', 'Keep it nice and legal.', 'Have a good one!', 'Stay safe out there.'],
  copGun: ['Drop it!', 'Police! Hands up!', 'Put it down, now!', 'Take cover!', 'Stop right there!'],
  carjacked: ['Hey! That\'s my car!', 'My car! Come back!', 'I just washed it!', 'Somebody call the police!', 'Not again!', 'My groceries are in there!'],
  scream: ['Aaah!', 'Run!!', 'Get down!', 'Somebody call the police!', 'Help!', 'Not in my city!', 'Eeek!', 'Run for it!'],
  ouch: ['Ow!', 'Ouch!', 'Hey!!', 'Yikes!'],
  bail: ['It\'s on fire!', 'Everybody out!', 'My car is on fire!'],
};
const CHATS = [
  ['...and then a seagull took my sandwich!', 'No way!', 'Right out of my hand!', 'Classic Palmera Bay.'],
  ['Are you going to the beach later?', 'Only if it\'s not too hot.', 'It\'s always too hot.', 'Then... yes!'],
  ['I want to open a smoothie shop.', 'There are already twelve on this street.', 'Mine will have glitter.', 'Okay, I\'d buy that.'],
  ['Did you see that pink convertible?', 'Which one? They\'re all pink here!', 'Ha! True.'],
  ['How was your vacation?', 'Amazing. I slept for a week.', 'Jealous!'],
  ['Did you finish the puzzle?', 'Only 998 pieces left.', 'So close!'],
  ['Lunch at the plaza?', 'Tacos again?', 'Tacos forever.', 'Deal.'],
  ['My phone is at 2 percent.', 'Mine died an hour ago.', 'We are doomed.'],
  ['I saw a manatee by the pier!', 'For real?', 'Okay, it was a big rock. But still.'],
];
export const TALK_R = 2.8;
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const tmpA = [], tmpB = [];
const tmpLeap = { x: 0, z: 0 };

// people who are not around right now don't need their bones worked out
function restWhenHidden(root) {
  const work = root.updateMatrixWorld;
  root.updateMatrixWorld = function (force) {
    if (this.visible) work.call(this, force);
  };
}

export class People {
  constructor(scene, city, q) {
    this.scene = scene;
    this.city = city;
    this.q = q;
    this.all = [];
    this.active = [];
    this.hash = new SpatialHash(4);
    this.taken = new Set();
    this.spawnT = 0;
    this.time = 0;
  }

  async build(progress) {
    const low = this.q.low;
    const counts = low ? { city: 18, business: 4, beach: 11, jog: 3, police: 6 } : { city: 34, business: 8, beach: 22, jog: 6, police: 10 };
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const r = rng(777);
    let k = 0;
    for (const [kind, n] of Object.entries(counts))
      for (let i = 0; i < n; i++) {
        const spec = randomLook(r, kind);
        spec.seed = r();
        const h = createHuman(spec);
        h.mesh.frustumCulled = true;
        h.mesh.castShadow = false;
        h.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h.dims.H * 0.5, 0), h.dims.H * 0.75);
        h.root.visible = false;
        restWhenHidden(h.root);
        this.scene.add(h.root);
        const npc = {
          id: k, h, kind, spec, anim: new Animator(h), active: false, x: 0, y: 0, z: 0, dir: 0, vx: 0, vz: 0, speed: 0, turn: 0,
          state: 'off', t: 0, st: { speed: 0, turn: 0, mode: null, arms: null, look: null, seatH: 0.46, beat: undefined },
          look: { yaw: 0, pitch: 0 }, bubble: null, bubbleT: 0, mood: 0, curious: Math.random() < 0.5, animAcc: 0, cool: 0,
          kid: spec.age === 'kid', old: spec.age === 'old',
        };
        npc.walkSpeed = npc.kid ? 1.45 : npc.old ? 0.95 + Math.random() * 0.2 : 1.2 + Math.random() * 0.35;
        this.all.push(npc);
        k++;
        if (k % 6 === 0) {
          progress('Inviting the locals', 0.62 + 0.26 * (k / total));
          await nextFrame();
        }
      }
  }

  // somebody from the story (story.js): their own look, never one of the extras, and only out when the
  // story puts them somewhere
  addStory(spec) {
    const h = createHuman(spec);
    h.mesh.frustumCulled = true;
    h.mesh.castShadow = false;
    h.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h.dims.H * 0.5, 0), h.dims.H * 0.75);
    h.root.visible = false;
    restWhenHidden(h.root);
    this.scene.add(h.root);
    const npc = {
      id: this.all.length, h, kind: 'story', spec, anim: new Animator(h), active: false, x: 0, y: 0, z: 0, dir: 0, vx: 0, vz: 0, speed: 0, turn: 0,
      state: 'off', t: 0, st: { speed: 0, turn: 0, mode: null, arms: null, look: null, seatH: 0.46, beat: undefined },
      look: { yaw: 0, pitch: 0 }, bubble: null, bubbleT: 0, mood: 0, curious: true, animAcc: 0, cool: 0, kid: false, old: false, walkSpeed: 1.3,
    };
    this.all.push(npc);
    return npc;
  }

  // ------------------------------------------------------------------ spawning
  rolesFor(n, hour) {
    const day = hour > 8 && hour < 18.5, eve = hour >= 19 || hour < 2.5, late = hour >= 1 && hour < 5.5;
    const out = [];
    if (n.kind === 'jog') {
      out.push(['jogger', hour > 5 && hour < 22 ? 1 : 0.1]);
      return out;
    }
    if (n.kind === 'beach') {
      out.push(['sunbather', day ? 5 : 0], ['swimmer', day ? 2.5 : 0], ['beachwalk', day ? 3 : 0.7], ['walker', 1.5], ['stool', eve ? 2 : 0.6], ['dancer', eve ? 5 : 0], ['pier', 1]);
    } else {
      out.push(['walker', late ? 3 : 10], ['sitter', 3], ['vendor', hour > 8 && hour < 23 ? 6 : 0], ['pier', 1.2], ['stool', eve ? 1.5 : 0.3], ['dancer', eve ? 2 : 0], ['beachwalk', day ? 0.6 : 0.3]);
    }
    return out.filter((o) => o[1] > 0);
  }

  trySpawn(n, ctx, initial) {
    const roles = this.rolesFor(n, ctx.hour);
    for (let attempt = 0; attempt < 3; attempt++) {
      let tot = roles.reduce((a, b) => a + b[1], 0);
      let x = Math.random() * tot, role = roles[0][0];
      for (const [rr, w] of roles) {
        x -= w;
        if (x <= 0) {
          role = rr;
          break;
        }
      }
      if (this['spawn_' + role](n, ctx, initial)) {
        n.role = role;
        n.active = true;
        n.h.root.visible = true;
        n.bubble = null;
        n.hp = 100;
        n.scared = n.calmAfter = n.wasVendor = false;
        n.mood = 0;
        n.cool = 0;
        n.annoy = 0;
        n.vx = n.vz = 0;
        n.level = null;
        if (n.state !== 'swim') n.y = groundHeight(n.x, n.z);
        // start in the right pose straight away
        const w = n.anim.w;
        for (const key in w) w[key] = 0;
        this.think(n, 0, ctx);
        if (n.st.mode) w[n.st.mode] = 1;
        if (n.st.arms) w[n.st.arms] = 1;
        n.animAcc = 1;
        return true;
      }
    }
    return false;
  }

  okSpot(x, z, ctx, initial, minD = 48) {
    const d = Math.hypot(x - ctx.focus.x, z - ctx.focus.z);
    if (initial) return d < 100 && d > 4;
    if (d < minD || d > 108) return false;
    return d > 82 || !ctx.inView(x, z);
  }

  spawn_walker(n, ctx, initial) {
    const nodes = this.city.nodes;
    for (let i = 0; i < 14; i++) {
      const a = nodes[Math.floor(Math.random() * nodes.length)];
      if (Math.abs(a.x - ctx.focus.x) > 110 || Math.abs(a.z - ctx.focus.z) > 110) continue;
      if (n.kind === 'beach' && a.x < 150) continue;
      const links = a.links.filter((l) => !l.cross);
      if (!links.length) continue;
      const l = links[Math.floor(Math.random() * links.length)];
      const t = Math.random();
      const x = lerp(a.x, l.to.x, t), z = lerp(a.z, l.to.z, t);
      if (!this.okSpot(x, z, ctx, initial)) continue;
      this.startWalk(n, a, l.to, x, z);
      return true;
    }
    return false;
  }
  spawn_jogger(n, ctx, initial) {
    if (!this.spawn_walker(n, ctx, initial)) return false;
    n.jog = true;
    return true;
  }
  seatSpawn(n, ctx, initial, filter, state) {
    const list = this.city.benches;
    for (let i = 0; i < 20; i++) {
      const s = list[Math.floor(Math.random() * list.length)];
      if (s.indoor || !filter(s) || this.taken.has(s)) continue;
      if (!this.okSpot(s.x, s.z, ctx, initial, 40)) continue;
      this.sitOn(n, s, state);
      return true;
    }
    return false;
  }
  spawn_sitter(n, ctx, initial) {
    return this.seatSpawn(n, ctx, initial, (s) => !s.lie && !s.stool, 'sit');
  }
  spawn_stool(n, ctx, initial) {
    return this.seatSpawn(n, ctx, initial, (s) => s.stool, 'sit');
  }
  spawn_sunbather(n, ctx, initial) {
    if (Math.random() < 0.4) return this.seatSpawn(n, ctx, initial, (s) => s.lie, 'lie');
    const list = this.city.towels;
    for (let i = 0; i < 20; i++) {
      const s = list[Math.floor(Math.random() * list.length)];
      if (this.taken.has(s) || (s.park && n.kind === 'beach' && Math.random() < 0.5)) continue;
      if (!this.okSpot(s.x, s.z, ctx, initial, 40)) continue;
      this.sitOn(n, s, Math.random() < 0.25 ? 'ground' : 'lie');
      return true;
    }
    return false;
  }
  spawn_swimmer(n, ctx, initial) {
    for (let i = 0; i < 8; i++) {
      const x = WATERLINE + 5 + Math.random() * 35, z = clamp(ctx.focus.z + (Math.random() - 0.5) * 200, BZ0, BZ1);
      if (Math.abs(z) < 14 && x < PIER.x1 + 4) continue;
      if (!this.okSpot(x, z, ctx, initial, 30)) continue;
      Object.assign(n, { x, z, dir: Math.random() * 6.28, state: 'swim', t: 3 + Math.random() * 10, tx: x, tz: z });
      return true;
    }
    return false;
  }
  beachPoint(cz, spread = 60) {
    return [BEACH_X + 6 + Math.random() * (WATERLINE - BEACH_X - 5), clamp(cz + (Math.random() - 0.5) * spread * 2, BZ0 - 5, BZ1 + 5)];
  }
  spawn_beachwalk(n, ctx, initial) {
    for (let i = 0; i < 8; i++) {
      const [x, z] = this.beachPoint(ctx.focus.z, 100);
      if (Math.abs(z) < 6 && x < 300) continue;
      if (!this.okSpot(x, z, ctx, initial, 40)) continue;
      Object.assign(n, { x, z, dir: Math.random() * 6.28 });
      this.startWander(n, 'beach', 4 + Math.floor(Math.random() * 5));
      return true;
    }
    return false;
  }
  spawn_pier(n, ctx, initial) {
    for (let i = 0; i < 6; i++) {
      const x = PIER.ramp + 4 + Math.random() * (PIER.x1 - PIER.ramp - 8), z = (Math.random() - 0.5) * 5;
      if (!this.okSpot(x, z, ctx, initial, 35)) continue;
      Object.assign(n, { x, z, dir: Math.random() * 6.28 });
      this.startWander(n, 'pier', 2 + Math.floor(Math.random() * 3));
      return true;
    }
    return false;
  }
  spawn_dancer(n, ctx, initial) {
    const b = this.city.bar;
    if (!b) return false;
    const a = Math.random() * Math.PI * 2, rr = 4 + Math.random() * 6;
    const x = b.x + Math.cos(a) * rr, z = b.z + Math.sin(a) * rr;
    if (!this.okSpot(x, z, ctx, initial, 30)) return false;
    Object.assign(n, { x, z, dir: Math.atan2(b.x - x, b.z - z) + (Math.random() - 0.5) * 1.5, state: 'dance', t: 30 + Math.random() * 60 });
    n.beatOff = Math.random() < 0.7 ? 0 : 0.5;
    return true;
  }
  spawn_vendor(n, ctx, initial) {
    const list = this.city.vendors || [];
    for (const v of list) {
      if (this.taken.has(v)) continue;
      if (!this.okSpot(v.x, v.z, ctx, initial, 30)) continue;
      this.taken.add(v);
      Object.assign(n, { x: v.x, z: v.z, dir: v.rot, state: 'vendor', seat: v, t: 5 });
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ people inside buildings
  // somebody who is not needed outside right now: a free person, or one far away that nobody sees
  grab(pref) {
    const ok = (n) => n.kind === 'city' || n.kind === 'business';
    let best = null;
    for (const n of this.all) if (!n.active && ok(n) && (!best || (n.kind === pref && best.kind !== pref))) best = n;
    if (best) return best;
    const ctx = this.ctx;
    if (!ctx) return null;
    let bd = 35;
    for (const n of this.all) {
      if (!n.active || n.unit || !ok(n) || n.state === 'talk') continue;
      const d = Math.hypot(n.x - ctx.focus.x, n.z - ctx.focus.z);
      if (d > bd && !ctx.inView(n.x, n.z)) {
        bd = d;
        best = n;
      }
    }
    if (best) this.despawn(best);
    return best;
  }
  placeInside(n, spot, state, U) {
    Object.assign(n, { active: true, unit: U, level: U.upper ? U.y : null, role: 'inside', bubble: null, mood: 0, cool: 2, annoy: 0, vx: 0, vz: 0, jog: false, partner: null, wander: null, hp: 100, scared: false, calmAfter: false, wasVendor: false });
    n.h.root.visible = true;
    if (state === 'vendor') {
      this.taken.add(spot);
      Object.assign(n, { x: spot.x, z: spot.z, dir: spot.rot, state: 'vendor', seat: spot, t: 2 + Math.random() * 6 });
    } else this.sitOn(n, spot, 'sit');
    n.y = spot.y;
    const w = n.anim.w;
    for (const key in w) w[key] = 0;
    if (this.ctx) this.think(n, 0, this.ctx);
    if (n.st.mode) w[n.st.mode] = 1;
    if (n.st.arms) w[n.st.arms] = 1;
    n.animAcc = 1;
    if (!this.active.includes(n)) this.active.push(n);
  }
  // fill a building that was just furnished: staff behind the counters, a few guests, maybe somebody at home
  fillUnit(U, b) {
    if (!this.ctx) return;
    const cap = this.q.low ? 6 : 12;
    let inside = 0;
    for (const n of this.all) if (n.unit) inside++;
    const people = [];
    const put = (spot, state, pref, always = false) => {
      if ((inside >= cap && !always) || this.taken.has(spot)) return false;
      const n = this.grab(pref);
      if (!n) return false;
      this.placeInside(n, spot, state, U);
      people.push(n);
      inside++;
      return true;
    };
    const biz = U.kind === 'office' || U.kind === 'hotel';
    // (a gun shop, a car dealer and a jeweller always have somebody behind the counter: you have to be able to buy – or rob)
    for (const s of b.staff) put(s, 'vendor', biz ? 'business' : 'city', U.sub === 'guns' || U.sub === 'cars' || U.sub === 'jewels');
    const res = !U.vacant && b.seats.find((s) => s.resident); // (nobody lives in a house that is for sale, or yours)
    if (res) put(res, 'sit', 'city');
    const guests = b.seats.filter((s) => s.patron && !s.lie);
    let want = Math.min(guests.length, (this.q.low ? 1 : 2) + (Math.random() < 0.5 ? 1 : 0));
    if (U.kind === 'lobby') want = Math.random() < 0.4 ? 1 : 0;
    for (let i = 0; i < want && guests.length; i++) put(guests.splice(Math.floor(Math.random() * guests.length), 1)[0], 'sit', biz ? 'business' : 'city');
    U.people = people;
  }
  vacate(U) {
    for (const n of U.people || []) if (n.unit === U) this.despawn(n);
    U.people = null;
  }

  // put somebody down outside: a driver who lost their car, or a police officer getting out
  placeOut(n, x, z, dir, state) {
    Object.assign(n, { active: true, unit: null, level: null, searchU: null, role: 'out', bubble: null, mood: 0, cool: 1, annoy: 0, vx: 0, vz: 0, jog: false, partner: null, wander: null, seat: null, from: null, to: null, cross: null, hp: 100, scared: false, calmAfter: false, wasVendor: false, gunOut: false, aimAt: null, goal: null });
    n.x = x;
    n.z = z;
    n.dir = dir;
    n.y = groundHeight(x, z);
    n.state = state;
    n.t = 3;
    n.h.root.visible = true;
    const w = n.anim.w;
    for (const key in w) w[key] = 0;
    n.animAcc = 1;
    if (!this.active.includes(n)) this.active.push(n);
    return n;
  }
  // the driver of a car you take jumps out and shouts after you
  carjacked(car) {
    const n = this.grab('city');
    if (!n) return null;
    const lx = Math.cos(car.h), lz = -Math.sin(car.h), side = car.m.W / 2 + 0.9;
    this.placeOut(n, car.x + lx * side, car.z + lz * side, car.h + Math.PI / 2, 'angry');
    this.city.collide(n, 0.3, n.y);
    n.t = 3.2;
    n.annoy = 3;
    this.say(n, pick(L.carjacked), 3.2);
    return n;
  }
  // the driver gets out of a car that is on fire and runs
  bail(car) {
    const n = this.carjacked(car);
    if (!n) return null;
    this.say(n, pick(L.bail), 2.6);
    n.state = 'flee';
    n.t = 4;
    n.fx = car.x;
    n.fz = car.z;
    n.scared = true;
    return n;
  }
  // a police officer for police.js
  officer(x, z, dir) {
    for (const n of this.all) if (n.kind === 'police' && !n.active) return this.placeOut(n, x, z, dir, 'chase');
    return null;
  }
  shout(n, kind, t = 2.6) {
    this.say(n, pick(L[kind]), t);
  }

  despawn(n) {
    if (n.seat) this.taken.delete(n.seat);
    if (n.partner) n.partner.partner = null;
    Object.assign(n, { active: false, state: 'off', seat: null, partner: null, jog: false, wander: null, bubble: null, unit: null, level: null, gunOut: false, aimAt: null, searchU: null, thru: null });
    n.h.root.visible = false;
    n.h.mesh.castShadow = false;
  }

  // ------------------------------------------------------------------ behaviours
  startWalk(n, from, to, x, z) {
    n.from = from;
    n.to = to;
    n.x = x ?? from.x;
    n.z = z ?? from.z;
    n.dir = Math.atan2(to.x - n.x, to.z - n.z);
    n.state = 'walk';
    n.keep = 0.45 + Math.random() * 0.5;
    this.chooseArms(n);
  }
  chooseArms(n) {
    const r = Math.random();
    n.walkArms = n.jog ? null : n.kind === 'business' ? (r < 0.3 ? 'call' : r < 0.45 ? 'phone' : null) : r < 0.12 ? 'phone' : r < 0.16 ? 'call' : r < 0.19 ? 'drink' : null;
  }
  sitOn(n, s, state) {
    this.taken.add(s);
    n.seat = s;
    n.state = state;
    n.t = 25 + Math.random() * 90;
    n.dir = s.rot;
    n.lieFront = state === 'lie' && !s.lie && Math.random() < 0.4;
    n.sitArms = state === 'sit' ? (s.cafe || s.stool ? (Math.random() < 0.6 ? 'drink' : 'talk') : Math.random() < 0.35 ? 'phone' : Math.random() < 0.25 ? 'read' : null) : null;
    n.x = s.x;
    n.z = s.z;
  }
  startWander(n, area, count) {
    n.state = 'wander';
    n.wander = { area, count };
    this.nextWander(n);
  }
  nextWander(n) {
    const w = n.wander;
    if (w.area === 'beach') {
      const [x, z] = this.beachPoint(n.z, 25);
      n.tx = x;
      n.tz = z;
      if (Math.random() < 0.25) n.tx = WATERLINE - 1 + Math.random() * 2.5; // to the water's edge
    } else {
      const rail = Math.random() < 0.6;
      n.tx = clamp(n.x + (Math.random() - 0.5) * 50, PIER.ramp + 4, PIER.x1 - 3);
      const hw = n.tx > PIER.endX ? PIER.endHW : PIER.hw;
      n.tz = rail ? (Math.random() < 0.5 ? -1 : 1) * (hw - 0.75) : (Math.random() - 0.5) * (hw - 1);
      n.railLook = rail;
    }
    n.state = 'wander';
  }

  // the next node on the sidewalk network
  pickNext(n) {
    const at = n.to, prev = n.from;
    let opts = at.links.filter((l) => l.to !== prev);
    if (!opts.length) opts = at.links;
    if (n.kind === 'beach') {
      const near = opts.filter((l) => l.to.x > 150);
      if (near.length) opts = near;
    }
    if (n.jog && Math.random() < 0.7) {
      const p = opts.filter((l) => l.to.kind === 'prom');
      if (p.length) opts = p;
    }
    // prefer going straight on
    const dx = at.x - prev.x, dz = at.z - prev.z;
    let best = opts[Math.floor(Math.random() * opts.length)];
    if (Math.random() < 0.45)
      for (const l of opts) {
        const ex = l.to.x - at.x, ez = l.to.z - at.z;
        if (dx * ex + dz * ez > 0 && Math.abs(dx * ez - dz * ex) < 0.1 * Math.hypot(dx, dz) * Math.hypot(ex, ez)) best = l;
      }
    return best;
  }

  arrive(n, ctx) {
    const node = n.to;
    // little things people do at corners
    if (!n.jog) {
      const r = Math.random();
      if (r < 0.06) {
        this.idle(n, 'phone', 3 + Math.random() * 5);
        return;
      }
      if (r < 0.14) {
        // go and sit on a free bench nearby
        const s = this.freeSeat(n.x, n.z, 22);
        if (s) {
          this.taken.add(s);
          n.seat = s;
          n.state = 'toSeat';
          return;
        }
      }
      if (node === this.city.pierNode && n.kind !== 'business' && r < 0.4) {
        this.startWander(n, 'pier', 2 + Math.floor(Math.random() * 3));
        n.wander.back = node;
        return;
      }
      if (node.kind === 'prom' && n.kind === 'beach' && r < 0.5) {
        this.startWander(n, 'beach', 3 + Math.floor(Math.random() * 4));
        return;
      }
    }
    const l = this.pickNext(n);
    n.from = node;
    n.to = l.to;
    n.cross = l.cross;
    if (Math.random() < 0.3) this.chooseArms(n);
    if (l.cross) {
      n.state = 'waitCross';
      n.t = 0;
      n.waitArms = Math.random() < 0.35 ? 'phone' : null;
    }
  }

  freeSeat(x, z, r) {
    let best = null, bd = r;
    for (const s of this.city.benches) {
      if (s.lie || s.stool || s.indoor || this.taken.has(s)) continue;
      const d = Math.abs(s.x - x) + Math.abs(s.z - z);
      if (d < bd && Math.random() < 0.5 && !isRoad((s.x + x) / 2, (s.z + z) / 2) && !isRoad(lerp(x, s.x, 0.25), lerp(z, s.z, 0.25)) && !isRoad(lerp(x, s.x, 0.75), lerp(z, s.z, 0.75))) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  idle(n, arms, t, lookBuilding = false) {
    n.resume = n.state;
    n.state = 'idle';
    n.idleArms = arms;
    n.t = t;
    n.idleDir = null;
    if (lookBuilding) {
      // turn towards the shop windows (away from the road)
      const px = Math.cos(n.dir), pz = -Math.sin(n.dir);
      n.idleDir = isRoad(n.x + px * 5, n.z + pz * 5) ? n.dir - Math.PI / 2 : n.dir + Math.PI / 2;
    }
  }

  crossOk(n, ctx) {
    const c = n.cross;
    const corner = (c.ix === 0 || c.ix === NX) && (c.iz === 0 || c.iz === NZ);
    if (corner) {
      // no lights here: look for a gap in the traffic
      const mx = (n.from.x + n.to.x) / 2, mz = (n.from.z + n.to.z) / 2;
      return !ctx.cars.cars.some((car) => car.state !== 'parked' && Math.hypot(car.x - mx, car.z - mz) < 24 && Math.abs(car.v) > 1);
    }
    return this.city.phase(c.ix, c.iz)[c.axis] === 'G' && this.city.greenLeft(c.ix, c.iz, c.axis) > (n.old ? 9 : 6);
  }

  // walk towards (tx, tz), sidestepping other people and the player; returns the distance left
  steer(n, tx, tz, speed, dt, ctx, avoid = true, shun = true) {
    let dx = tx - n.x, dz = tz - n.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-4) {
      dx /= d;
      dz /= d;
    }
    let ax = 0, az = 0, slow = 1;
    if (avoid) {
      const nb = this.hash.query(n.x, n.z, 2.4, tmpA);
      for (const o of nb) {
        if (o === n) continue;
        const ox = n.x - o.x, oz = n.z - o.z;
        const dd = Math.hypot(ox, oz);
        if (dd > 2.2 || dd < 1e-3) continue;
        const w = Math.pow((2.2 - dd) / 2.2, 2);
        ax += (ox / dd) * w;
        az += (oz / dd) * w;
        // someone right ahead: step to the right, slow down if they go the same way
        const ahead = -(ox * dx + oz * dz) / dd;
        if (ahead > 0.75 && dd < 1.6) {
          ax += -dz * 0.5 * w;
          az += dx * 0.5 * w;
          if (o.speed < speed * 0.8 && (o.vx * dx + o.vz * dz) > 0) slow = Math.min(slow, clamp((dd - 0.7) / 0.9, 0.2, 1));
        }
      }
      const p = ctx.player;
      if (p && !ctx.playerCar && shun) {
        const ox = n.x - p.x, oz = n.z - p.z;
        const dd = Math.hypot(ox, oz);
        if (dd < 2.6 && dd > 1e-3) {
          const w = Math.pow((2.6 - dd) / 2.6, 2) * 1.6;
          ax += (ox / dd) * w;
          az += (oz / dd) * w;
          const ahead = -(ox * dx + oz * dz) / dd;
          if (ahead > 0.6) {
            ax += -dz * 0.7 * w;
            az += dx * 0.7 * w;
          }
        }
      }
    }
    let ux = dx + ax * 1.3, uz = dz + az * 1.3;
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul;
    uz /= ul;
    const v = speed * slow * clamp(d / 0.6, 0, 1);
    n.vx = damp(n.vx, ux * v, 7, dt);
    n.vz = damp(n.vz, uz * v, 7, dt);
    n.x += n.vx * dt;
    n.z += n.vz * dt;
    this.city.collide(n, 0.28, n.y);
    n.speed = Math.hypot(n.vx, n.vz);
    if (n.speed > 0.15) this.face(n, Math.atan2(n.vx, n.vz), dt, 7);
    return d;
  }
  face(n, a, dt, rate = 5) {
    const prev = n.dir;
    n.dir = dampAngle(n.dir, a, rate, dt);
    n.turn = wrapAngle(n.dir - prev) / Math.max(dt, 1e-3);
  }

  say(n, text, t = 3.2) {
    n.bubble = text;
    n.bubbleT = t;
  }

  contextLine(n, ctx) {
    const h = ctx.hour;
    if (n.lines) return pick(n.lines); // (the people of the story have their own)
    if (n.kind === 'police') return pick(n.state === 'chase' ? L.cop : L.copTalk);
    if (n.seat && n.seat.lines && Math.random() < 0.85) return pick(n.seat.lines);
    if (n.kid && Math.random() < 0.6) return pick(L.kid);
    if (n.state === 'lie' || n.state === 'ground') return pick(L.lying);
    if (n.state === 'swim') return pick(L.swim);
    if (n.state === 'vendor') return pick(L.vendor);
    if (n.state === 'dance') return pick(L.dance);
    if (n.jog) return pick(L.jog);
    if (n.seat && n.seat.stool) return pick(L.bar);
    if (n.kind === 'business' && Math.random() < 0.6) return pick(L.business);
    if (n.annoy > 2) return pick(L.annoyed);
    if ((h > 20 || h < 5) && Math.random() < 0.5) return pick(L.night);
    if (h > 5 && h < 9 && Math.random() < 0.4) return pick(L.morning);
    if (n.kind === 'beach' && Math.random() < 0.5) return pick(L.beach);
    return Math.random() < 0.35 ? pick(L.hello) : pick(L.chat);
  }

  // the player presses "talk"
  talk(px, pz, dir, ctx) {
    let best = null, bd = 9;
    const here = (ctx.player && ctx.player.unit) || null;
    for (const n of this.active) {
      if ((n.unit || null) !== here || (ctx.player && Math.abs(n.y - ctx.player.y) > 1.5)) continue;
      const dx = n.x - px, dz = n.z - pz;
      const d = Math.hypot(dx, dz);
      const facing = (dx * Math.sin(dir) + dz * Math.cos(dir)) / (d || 1);
      const score = d - facing * 1.2;
      if (d < TALK_R && score < bd) {
        bd = score;
        best = n;
      }
    }
    if (!best) return null;
    const n = best;
    n.annoy = (n.annoy || 0) + 0.6;
    this.say(n, this.contextLine(n, ctx), 3.6);
    if (n.state === 'walk' || n.state === 'idle' || n.state === 'waitCross' || n.state === 'wander' || n.state === 'chat') {
      if (n.state !== 'talk') n.resume = n.state === 'idle' ? n.resume : n.state;
      n.state = 'talk';
      n.t = 4;
      if (n.partner) {
        n.partner.partner = null;
        n.partner = null;
      }
    }
    return n;
  }

  // the player honks
  honk(car) {
    for (const n of this.active) {
      const d = Math.hypot(n.x - car.x, n.z - car.z);
      if (d > 16) continue;
      n.lookT = 2.5;
      n.lookAt = car;
      if (d < 9 && Math.random() < 0.5 && n.cool <= 0) {
        this.say(n, pick(L.honk), 2.2);
        n.cool = 5;
      }
      if (isRoad(n.x, n.z) && n.state !== 'stumble' && n.state !== 'down') this.flee(n, car.x, car.z, 1.2);
    }
  }

  // ------------------------------------------------------------------ action
  // (the blood is main.js and fx.js: onKO when somebody goes down for good, onPool once they lie still)
  // hit by a bullet: flinch and run (officers keep going), or get knocked out when it was too much
  hurt(n, dmg, dx, dz) {
    if (!n.active || n.state === 'ko' || n.state === 'off' || n.state === 'swim') return null;
    n.hp = (n.hp ?? 100) - dmg;
    if (n.hp <= 0) {
      this.knockOut(n, dx, dz);
      return 'ko';
    }
    this.unsit(n, !n.unit && n.state !== 'vendor');
    n.state = 'stumble';
    n.t = 0.45;
    n.vx = dx * 1.6;
    n.vz = dz * 1.6;
    n.fx = n.x - dx * 5;
    n.fz = n.z - dz * 5;
    n.scared = n.kind !== 'police';
    if (n.cool <= 0 || Math.random() < 0.4) {
      this.say(n, pick(L.ouch), 1.5);
      n.cool = 2;
    }
    return 'hit';
  }
  // a punch: knocked over (and out, after a few)
  punched(n, dx, dz, dmg) {
    n.hp = (n.hp ?? 100) - dmg;
    if (n.hp <= 0) {
      this.knockOut(n, dx, dz);
      return 'ko';
    }
    this.knockDown(n, dx, dz);
    n.annoy += 2;
    return 'down';
  }
  knockDown(n, dx, dz) {
    if (!n.active || n.state === 'ko' || n.state === 'down' || n.state === 'swim') return;
    this.unsit(n, true);
    n.state = 'down';
    n.t = 3;
    n.vx = dx * 3;
    n.vz = dz * 3;
    n.fx = n.x - dx * 4;
    n.fz = n.z - dz * 4;
    n.scared = n.kind !== 'police';
  }
  knockOut(n, dx, dz) {
    this.unsit(n, true);
    if (n.partner) {
      n.partner.partner = null;
      n.partner = null;
    }
    n.state = 'ko';
    n.t = 18 + Math.random() * 10;
    n.vx = dx * 2.5;
    n.vz = dz * 2.5;
    n.dir = Math.atan2(-dx, -dz); // falls on the back, away from the shot
    n.bubble = null;
    n.gunOut = false;
    n.aimAt = null;
    n.goal = null;
    n.koT = 0;
    n.pooled = false;
    if (this.onKO) this.onKO(n, dx, dz);
  }
  // off the bench, the towel or out of the conversation (people inside keep their chair to go back to)
  unsit(n, release) {
    if (n.partner) {
      n.partner.partner = null;
      n.partner = null;
    }
    if (n.state === 'vendor' || n.state === 'handsup') n.wasVendor = true;
    if (n.seat && release) {
      this.taken.delete(n.seat);
      n.seat = null;
      n.wasVendor = false;
    }
  }
  // gunshots or a blast: everybody close by runs away, or ducks where they are
  panic(x, z, r, unit) {
    let k = 0;
    for (const n of this.hash.query(x, z, r, this._pan || (this._pan = []))) {
      const s = n.state;
      if (n.kind === 'police' || n.kind === 'story' || s === 'ko' || s === 'swim' || s === 'off' || s === 'flee' || s === 'cower' || s === 'stumble' || s === 'down' || s === 'handsup') continue;
      const d = Math.hypot(n.x - x, n.z - z);
      if ((n.unit || null) !== (unit || null) && d > r * 0.35) continue; // walls muffle it
      const duck = !!n.unit || s === 'vendor' || (n.seat && n.seat.indoor);
      this.unsit(n, !duck);
      n.scared = true;
      if (duck) {
        n.state = 'cower';
        n.t = 3 + Math.random() * 3;
      } else {
        n.state = 'flee';
        n.t = 3 + Math.random() * 2.5;
        n.fx = x;
        n.fz = z;
      }
      if (k++ < 2 && Math.random() < 0.7) this.say(n, pick(L.scream), 2);
    }
  }
  // back to normal after a scare
  calmDown(n) {
    n.scared = false;
    if (n.wasVendor && n.seat) {
      n.wasVendor = false;
      n.state = 'vendor';
      n.t = 3;
    } else if (n.seat) n.state = 'toSeat';
    else if (n.wander) this.nextWander(n);
    else this.rejoin(n);
  }

  flee(n, fx, fz, t = 1.6) {
    if (n.state === 'flee' || n.state === 'cower') return;
    if (n.seat && n.state !== 'toSeat') return;
    n.resume = n.state === 'flee' || n.state === 'cower' || n.state === 'angry' ? 'walk' : n.state;
    n.state = 'flee';
    n.t = t;
    n.fx = fx;
    n.fz = fz;
  }

  // ------------------------------------------------------------------ main update
  update(dt, ctx) {
    this.time += dt;
    this.ctx = ctx;
    const focus = ctx.focus;
    // rebuild the neighbour grid
    this.hash.clear();
    this.active.length = 0;
    for (const n of this.all)
      if (n.active) {
        this.active.push(n);
        this.hash.insert(n, n.x, n.z);
      }
    // spawn and recycle around the player
    this.spawnT -= dt;
    if (this.spawnT < 0) {
      this.spawnT = 0.2;
      let spawned = 0;
      for (const n of this.all) {
        if (n.active) {
          if (n.unit || n.kind === 'story') continue;
          const d = Math.hypot(n.x - focus.x, n.z - focus.z);
          if (d > 125 || (d > 70 && !ctx.inView(n.x, n.z) && Math.random() < 0.01)) this.despawn(n);
        } else if (n.kind !== 'police' && n.kind !== 'story' && spawned < (ctx.initial ? 999 : 2)) {
          if (this.trySpawn(n, ctx, ctx.initial)) spawned++;
        }
      }
    }
    for (const n of this.active) this.think(n, dt, ctx);
    this.reactToPlayer(dt, ctx);
    for (const n of this.active) this.animate(n, dt, ctx);
  }

  think(n, dt, ctx) {
    n.t -= dt;
    n.cool -= dt;
    if (n.bubbleT > 0) {
      n.bubbleT -= dt;
      if (n.bubbleT <= 0) n.bubble = null;
    }
    n.annoy = Math.max(0, (n.annoy || 0) - dt * 0.05);
    const st = n.st;
    st.mode = null;
    st.arms = null;
    st.beat = undefined;
    let wantLook = null;
    // the floor under their feet (upstairs in a building that is the floor they are on)
    const gy = () => (n.y = damp(n.y, n.level != null ? n.level : groundHeight(n.x, n.z, n.y), 14, dt));
    switch (n.state) {
      case 'walk': {
        const speed = n.jog ? 3.1 : n.walkSpeed * (n.walkArms === 'phone' ? 0.8 : 1);
        const tx = n.to.x, tz = n.to.z;
        const lx = tx - n.from.x, lz = tz - n.from.z, ll = Math.hypot(lx, lz) || 1;
        // keep to the right of the line between the two corners
        const ox = (-lz / ll) * n.keep, oz = (lx / ll) * n.keep;
        const d = this.steer(n, tx + ox, tz + oz, speed, dt, ctx);
        st.arms = n.walkArms;
        gy();
        if (d < 1.1) this.arrive(n, ctx);
        else if (!n.jog && Math.random() < dt * 0.012 && !n.cross) this.idle(n, Math.random() < 0.4 ? 'phone' : null, 4 + Math.random() * 6, true);
        // meet a friend
        if (!n.jog && n.cool <= 0 && !n.cross && Math.random() < dt * 0.6) {
          for (const o of this.hash.query(n.x, n.z, 2, tmpB)) {
            if (o === n || o.state !== 'walk' || o.jog || o.cool > 0) continue;
            const dd = Math.hypot(o.x - n.x, o.z - n.z);
            if (dd < 1.9 && dd > 0.7 && o.vx * n.vx + o.vz * n.vz < 0 && Math.random() < 0.12) {
              this.startChat(n, o);
              break;
            }
          }
          if (n.state === 'walk') n.cool = 1;
        }
        break;
      }
      case 'waitCross': {
        // stand at the curb, facing the road
        const dx = n.to.x - n.from.x, dz = n.to.z - n.from.z, dl = Math.hypot(dx, dz) || 1;
        const lane = ((n.id % 5) - 2) * 0.45;
        const wx = n.from.x + (dx / dl) * 1.1 + (-dz / dl) * lane, wz = n.from.z + (dz / dl) * 1.1 + (dx / dl) * lane;
        this.steer(n, wx, wz, n.walkSpeed, dt, ctx);
        if (n.speed < 0.2) this.face(n, Math.atan2(dx, dz), dt, 4);
        st.arms = n.jog ? null : n.waitArms;
        gy();
        n.t += 0; // waiting time grows in "wait"
        n.waited = (n.waited || 0) + dt;
        if (this.crossOk(n, ctx) || n.waited > 90) {
          n.state = 'crossing';
          n.waited = 0;
        }
        break;
      }
      case 'crossing': {
        const c = n.cross;
        const late = c && this.city.phase(c.ix, c.iz)[c.axis] !== 'G';
        const speed = n.jog ? 3.1 : n.walkSpeed * (late ? 1.6 : 1.08);
        const lx = n.to.x - n.from.x, lz = n.to.z - n.from.z, ll = Math.hypot(lx, lz) || 1;
        const d = this.steer(n, n.to.x + (-lz / ll) * n.keep * 0.6, n.to.z + (lx / ll) * n.keep * 0.6, speed, dt, ctx);
        gy();
        if (d < 1.1) {
          n.cross = null;
          this.arrive(n, ctx);
        }
        break;
      }
      case 'idle': {
        n.vx = damp(n.vx, 0, 6, dt);
        n.vz = damp(n.vz, 0, 6, dt);
        n.speed = Math.hypot(n.vx, n.vz);
        if (n.idleDir !== null) this.face(n, n.idleDir, dt, 3);
        else n.turn = 0;
        st.arms = n.idleArms;
        gy();
        if (n.t <= 0) n.state = n.resume || 'walk';
        break;
      }
      case 'toSeat': {
        const s = n.seat;
        const d = this.steer(n, s.x, s.z, n.walkSpeed * 0.9, dt, ctx, false);
        gy();
        n.seatT = (n.seatT || 0) + dt;
        // benches have collision boxes, so sit down once close enough (or give up after a while)
        if (d < 1.1 || n.seatT > 25) {
          n.seatT = 0;
          this.sitOn(n, s, 'sit');
        }
        break;
      }
      case 'sit': {
        const s = n.seat;
        n.x = damp(n.x, s.x, 6, dt);
        n.z = damp(n.z, s.z, 6, dt);
        n.y = s.y;
        this.face(n, s.rot, dt, 6);
        n.speed = 0;
        st.mode = 'sit';
        st.seatH = s.h;
        st.arms = n.sitArms;
        if (s.cafe || s.stool) if (Math.random() < dt * 0.08) n.sitArms = Math.random() < 0.5 ? 'drink' : Math.random() < 0.5 ? 'talk' : null;
        // people inside stay put until you leave the building
        if (n.t <= 0 && !s.stool && !s.indoor) this.standUp(n);
        else if (n.t <= 0) n.t = 30;
        break;
      }
      case 'lie':
      case 'ground': {
        const s = n.seat;
        n.speed = 0;
        n.turn = 0;
        n.dir = s.rot;
        const fx = Math.sin(s.rot), fz = Math.cos(s.rot);
        if (n.state === 'lie') {
          const front = n.lieFront ? -1 : 1;
          n.x = s.x + fx * 0.85 * front;
          n.z = s.z + fz * 0.85 * front;
          n.y = s.y + (s.lie ? s.h - 0.02 : 0);
          st.mode = n.lieFront ? 'lieFront' : 'lie';
        } else {
          n.x = s.x - fx * 0.2;
          n.z = s.z - fz * 0.2;
          n.y = s.y;
          st.mode = 'ground';
          st.arms = n.groundArms;
        }
        if (n.t <= 0) {
          n.t = 20 + Math.random() * 60;
          if (s.lie) n.lieFront = false;
          else if (n.state === 'lie') {
            n.state = 'ground';
            n.groundArms = Math.random() < 0.4 ? 'read' : Math.random() < 0.5 ? 'phone' : 'drink';
          } else {
            n.state = 'lie';
            n.lieFront = Math.random() < 0.4;
          }
        }
        break;
      }
      case 'swim': {
        if (Math.hypot(n.tx - n.x, n.tz - n.z) < 1 || n.t <= 0) {
          n.t = 6 + Math.random() * 12;
          n.tx = clamp(n.x + (Math.random() - 0.5) * 30, WATERLINE + 4, WATERLINE + 45);
          n.tz = clamp(n.z + (Math.random() - 0.5) * 30, BZ0, BZ1);
          if (Math.abs(n.tz) < 12 && n.tx < PIER.x1 + 4) n.tz = n.tz < 0 ? -12 : 12;
          n.treading = Math.random() < 0.35;
        }
        if (n.treading) {
          n.vx = damp(n.vx, 0, 2, dt);
          n.vz = damp(n.vz, 0, 2, dt);
          n.x += n.vx * dt;
          n.z += n.vz * dt;
          n.speed = 0;
          st.mode = 'tread';
          n.y = WATER_Y - 1.32 + (ctx.wave ? ctx.wave(n.x, n.z) : 0);
          if (ctx.player) this.face(n, Math.atan2(ctx.player.x - n.x, ctx.player.z - n.z), dt, 0.6);
        } else {
          this.steer(n, n.tx, n.tz, 0.75, dt, ctx, false);
          st.mode = 'swim';
          n.y = WATER_Y - 0.34 + (ctx.wave ? ctx.wave(n.x, n.z) : 0);
        }
        break;
      }
      case 'wander': {
        const d = this.steer(n, n.tx, n.tz, n.walkSpeed * 0.85, dt, ctx);
        gy();
        if (d < 0.6) {
          const w = n.wander;
          w.count--;
          if (w.area === 'pier' && n.railLook) {
            n.state = 'gaze';
            n.t = 5 + Math.random() * 10;
            n.gazeArms = Math.random() < 0.35 ? 'film' : Math.random() < 0.3 ? 'point' : Math.random() < 0.4 ? 'phone' : null;
          } else if (w.area === 'beach' && Math.random() < 0.35) {
            n.state = 'gaze';
            n.t = 4 + Math.random() * 8;
            n.gazeArms = Math.random() < 0.3 ? 'film' : null;
          } else if (w.count <= 0) {
            this.leaveWander(n);
          } else this.nextWander(n);
        }
        break;
      }
      case 'gaze': {
        n.vx = n.vz = n.speed = 0;
        const sea = n.wander && n.wander.area === 'pier' ? (n.z > 0 ? 0 : Math.PI) : Math.PI / 2;
        this.face(n, sea, dt, 2);
        st.arms = n.gazeArms;
        wantLook = { yaw: Math.sin(this.time * 0.3 + n.id) * 0.5, pitch: n.gazeArms === 'film' ? 0.05 : -0.05 };
        gy();
        if (n.t <= 0) {
          if (n.wander.count <= 0) this.leaveWander(n);
          else this.nextWander(n);
        }
        break;
      }
      case 'chat': {
        const o = n.partner;
        n.vx = damp(n.vx, 0, 6, dt);
        n.vz = damp(n.vz, 0, 6, dt);
        n.speed = Math.hypot(n.vx, n.vz);
        if (!o || !o.active || o.partner !== n) {
          n.partner = null;
          n.state = 'walk';
          break;
        }
        this.face(n, Math.atan2(o.x - n.x, o.z - n.z), dt, 4);
        gy();
        // take turns talking
        n.chatT -= dt;
        if (n.chatT <= 0 && n.chatLead) {
          const line = n.chatLines[n.chatI];
          const speaker = n.chatI % 2 === 0 ? n : o;
          speaker.talking = 2.6;
          (n.chatI % 2 === 0 ? o : n).talking = 0;
          if (ctx.player && Math.hypot(ctx.player.x - n.x, ctx.player.z - n.z) < 11 && line) this.say(speaker, line, 2.8);
          n.chatI++;
          n.chatT = 3;
          if (n.chatI > n.chatLines.length + 1) {
            for (const p of [n, o]) {
              p.partner = null;
              p.state = 'walk';
              p.cool = 30;
            }
          }
        }
        n.talking = (n.talking || 0) - dt;
        st.arms = n.talking > 0 ? 'talk' : (n.id + o.id) % 3 === 0 ? 'drink' : null;
        wantLook = this.lookAt(n, o.x, o.y + o.h.dims.eyeY, o.z);
        break;
      }
      case 'story': {
        // waiting for you where the story put them: they turn to you, wave when you come closer and
        // talk with their hands while you talk
        n.vx = damp(n.vx, 0, 6, dt);
        n.vz = damp(n.vz, 0, 6, dt);
        n.speed = Math.hypot(n.vx, n.vz);
        const p = ctx.playerCar || ctx.player;
        const d = p ? Math.hypot(p.x - n.x, p.z - n.z) : 99;
        if (p && d < 14) {
          this.face(n, Math.atan2(p.x - n.x, p.z - n.z), dt, 4);
          if (!n.greeted && d < 12) {
            n.greeted = true;
            n.waveT = 2.2;
          }
          wantLook = this.lookAt(n, p.x, (p.y || 0) + 1.55, p.z);
        } else {
          if (n.home) this.face(n, n.home.dir, dt, 2);
          else n.turn = 0;
          if (d > 30) n.greeted = false;
        }
        n.waveT = (n.waveT || 0) - dt;
        st.arms = n.talking ? (Math.sin(this.time * 1.3 + n.id) > -0.2 ? 'talk' : 'point') : n.waveT > 0 ? 'wave' : n.idleArms || null;
        gy();
        break;
      }
      case 'talk': {
        n.vx = n.vz = n.speed = 0;
        const p = ctx.player;
        if (p) this.face(n, Math.atan2(p.x - n.x, p.z - n.z), dt, 5);
        st.arms = n.t > 1.2 ? 'talk' : null;
        gy();
        if (n.t <= 0) n.state = n.resume || 'walk';
        break;
      }
      case 'vendor': {
        const v = n.seat;
        n.x = v.x;
        n.z = v.z;
        n.speed = 0;
        gy();
        this.face(n, v.rot + Math.sin(this.time * 0.2 + n.id) * 0.5, dt, 2);
        st.arms = Math.sin(this.time * 0.35 + n.id) > 0.4 ? 'talk' : null;
        if (n.t <= 0) {
          n.t = 9 + Math.random() * 8;
          if (v.unit) {
            if (ctx.player && ctx.player.unit === v.unit && Math.hypot(ctx.player.x - n.x, ctx.player.z - n.z) < 9) this.say(n, pick(v.lines || L.vendor), 3);
          } else if (ctx.player && Math.hypot(ctx.player.x - n.x, ctx.player.z - n.z) < 13) this.say(n, pick(L.vendor), 3);
        }
        break;
      }
      case 'handsup': {
        // a shop clerk being held up: hands in the air behind the counter, eyes on you
        n.vx = n.vz = n.speed = 0;
        if (n.seat) {
          n.x = damp(n.x, n.seat.x, 6, dt);
          n.z = damp(n.z, n.seat.z, 6, dt);
        }
        if (!n.unit) gy();
        st.arms = 'hands';
        if (ctx.player) {
          this.face(n, Math.atan2(ctx.player.x - n.x, ctx.player.z - n.z), dt, 6);
          wantLook = this.lookAt(n, ctx.player.x, ctx.player.y + 1.6, ctx.player.z);
        }
        if (n.t <= 0) {
          n.state = 'cower';
          n.scared = true;
          n.t = 5 + Math.random() * 4;
        }
        break;
      }
      case 'dance': {
        n.speed = 0;
        gy();
        st.mode = 'dance';
        st.beat = ctx.beat !== undefined ? ctx.beat + (n.beatOff || 0) : undefined;
        n.dir += Math.sin(this.time * 0.4 + n.id) * dt * 0.3;
        if (ctx.hour > 3 && ctx.hour < 19) {
          n.state = 'wander';
          n.wander = { area: 'beach', count: 1 };
          this.nextWander(n);
        }
        break;
      }
      case 'flee': {
        const ax = n.x - n.fx, az = n.z - n.fz, al = Math.hypot(ax, az) || 1;
        this.steer(n, n.x + (ax / al) * 4, n.z + (az / al) * 4, 4.6, dt, ctx);
        gy();
        if (n.t <= 0 && n.scared) {
          n.state = 'cower';
          n.t = 1.2 + Math.random() * 2;
        } else if (n.t <= 0) {
          n.state = 'angry';
          n.t = 2.6;
          if (n.cool <= 0) {
            this.say(n, pick(L.car), 2.6);
            n.cool = 4;
          }
        }
        break;
      }
      case 'cower': {
        n.vx = n.vz = n.speed = 0;
        st.mode = 'cower';
        if (!n.unit) gy();
        if (n.t <= 0 && n.scared) this.calmDown(n);
        else if (n.t <= 0) {
          n.state = 'angry';
          n.t = 2.4;
          this.say(n, pick(L.car), 2.6);
        }
        break;
      }
      case 'leap': {
        // through the air, arms up; then they run a few steps and say what they think of it
        n.x += n.vx * dt;
        n.z += n.vz * dt;
        this.city.collide(n, 0.28, n.y);
        n.speed = 0;
        st.mode = 'jump';
        n.y = groundHeight(n.x, n.z, n.y) + Math.max(0, Math.sin((clamp(n.t, 0, n.leapT) / n.leapT) * Math.PI)) * (0.2 + n.leapT * 0.7);
        if (n.t <= 0) {
          n.y = groundHeight(n.x, n.z, n.y);
          n.state = n.kind === 'police' ? 'chase' : 'flee';
          n.t = 0.9;
        }
        break;
      }
      case 'stumble': {
        n.x += n.vx * dt;
        n.z += n.vz * dt;
        n.vx = damp(n.vx, 0, 4, dt);
        n.vz = damp(n.vz, 0, 4, dt);
        this.city.collide(n, 0.28, n.y);
        n.speed = 0;
        st.mode = 'stumble';
        if (!n.unit) gy();
        if (n.t <= 0 && n.kind === 'police') n.state = 'chase';
        else if (n.t <= 0 && n.scared) {
          n.state = n.unit ? 'cower' : 'flee';
          n.t = n.unit ? 3 : 3.5;
        } else if (n.t <= 0) {
          n.state = 'angry';
          n.t = 2.8;
          this.say(n, pick(n.annoy > 2 ? L.annoyed : L.bump), 2.8);
        }
        break;
      }
      case 'down': {
        n.x += n.vx * dt;
        n.z += n.vz * dt;
        n.vx = damp(n.vx, 0, 3, dt);
        n.vz = damp(n.vz, 0, 3, dt);
        this.city.collide(n, 0.3, n.y);
        n.speed = 0;
        st.mode = n.t > 2.6 ? 'stumble' : 'ground';
        if (!n.unit) gy();
        if (n.t <= 0 && n.kind === 'police') n.state = 'chase';
        else if (n.t <= 0 && n.scared) {
          n.state = n.unit ? 'cower' : 'flee';
          n.t = n.unit ? 2.5 : 3.5;
          this.say(n, pick(L.down), 2.4);
        } else if (n.t <= 0) {
          n.state = 'angry';
          n.t = 3;
          this.say(n, pick(L.down), 3);
        }
        break;
      }
      case 'chase': {
        // police: run where police.js says (you, or back to the car)
        const g = n.goal;
        if (!g) {
          n.vx = damp(n.vx, 0, 8, dt);
          n.vz = damp(n.vz, 0, 8, dt);
          n.speed = Math.hypot(n.vx, n.vz);
          n.turn = 0;
        } else this.steer(n, g.x, g.z, g.speed, dt, ctx, true, false);
        // gun drawn: face whoever they aim at
        if (n.aimAt) this.face(n, Math.atan2(n.aimAt.x - n.x, n.aimAt.z - n.z), dt, 9);
        gy();
        break;
      }
      case 'ko': {
        // knocked out: lying still until somebody takes them away (when nobody is looking)
        n.x += n.vx * dt;
        n.z += n.vz * dt;
        n.vx = damp(n.vx, 0, 4, dt);
        n.vz = damp(n.vz, 0, 4, dt);
        if (Math.abs(n.vx) + Math.abs(n.vz) > 0.05) this.city.collide(n, 0.3, n.y);
        n.speed = n.turn = 0;
        st.mode = 'ko';
        // once the body lies still, blood spreads out from under it
        n.koT = (n.koT || 0) + dt;
        if (!n.pooled && n.koT > 0.9 && Math.abs(n.vx) + Math.abs(n.vz) < 0.4) {
          n.pooled = true;
          if (this.onPool) this.onPool(n);
        }
        if (!n.unit) n.y = damp(n.y, n.level != null ? n.level : Math.max(groundHeight(n.x, n.z, n.y), WATER_Y - 0.2), 8, dt);
        if (n.t <= 0) {
          const d = Math.hypot(n.x - ctx.camPos.x, n.z - ctx.camPos.z);
          if (d > 30 || !ctx.inView(n.x, n.z)) this.despawn(n);
        }
        st.look = null;
        st.speed = 0;
        st.turn = 0;
        return;
      }
      case 'cuff': {
        // police: got you – stand next to you and talk
        n.vx = n.vz = n.speed = 0;
        const p = ctx.player;
        if (p) this.face(n, Math.atan2(p.x - n.x, p.z - n.z), dt, 6);
        st.arms = 'talk';
        gy();
        break;
      }
      case 'angry': {
        n.vx = n.vz = n.speed = 0;
        const p = ctx.playerCar || ctx.player;
        if (p) this.face(n, Math.atan2(p.x - n.x, p.z - n.z), dt, 5);
        st.arms = 'angry';
        gy();
        if (n.t <= 0 && n.kind === 'police') {
          n.state = 'chase';
          break;
        }
        if (n.t <= 0) {
          // carry on, a little faster than before
          n.walkSpeed = Math.min(n.walkSpeed + 0.1, 1.7);
          if (n.seat) n.state = 'toSeat';
          else if (n.wander) this.nextWander(n);
          else if (n.from && n.to) n.state = n.cross ? 'waitCross' : 'walk';
          else this.rejoin(n);
        }
        break;
      }
      default:
        break;
    }
    // look at the player when they are close (people are curious)
    const p = ctx.playerCar || ctx.player;
    if (n.lookT > 0) {
      n.lookT -= dt;
      if (n.lookAt) wantLook = this.lookAt(n, n.lookAt.x, (n.lookAt.y || 0) + 1, n.lookAt.z);
    } else if (!wantLook && p && n.curious) {
      const dx = p.x - n.x, dz = p.z - n.z;
      const d = Math.hypot(dx, dz);
      if (d < 7 && d > 0.4) {
        const yaw = wrapAngle(Math.atan2(dx, dz) - n.dir);
        if (Math.abs(yaw) < 1.6) wantLook = this.lookAt(n, p.x, (p.y || 0) + (ctx.playerCar ? 1.1 : 1.6), p.z);
      }
    }
    if (Math.random() < dt * 0.1) n.curious = Math.random() < 0.55;
    st.look = wantLook;
    st.speed = n.speed;
    st.turn = n.turn;
  }

  lookAt(n, x, y, z) {
    const dx = x - n.x, dz = z - n.z;
    const d = Math.hypot(dx, dz) || 1;
    n.look.yaw = wrapAngle(Math.atan2(dx, dz) - n.dir);
    n.look.pitch = clamp(Math.atan2(n.y + n.h.dims.eyeY - y, d), -0.5, 0.5);
    return n.look;
  }

  startChat(a, b) {
    a.state = b.state = 'chat';
    a.partner = b;
    b.partner = a;
    a.chatLead = true;
    b.chatLead = false;
    a.chatLines = pick(CHATS);
    a.chatI = 0;
    a.chatT = 0.8;
    a.cool = b.cool = 20;
  }

  standUp(n) {
    if (n.seat) this.taken.delete(n.seat);
    const s = n.seat;
    n.seat = null;
    if (s) {
      n.x = s.x + Math.sin(s.rot) * 0.5;
      n.z = s.z + Math.cos(s.rot) * 0.5;
    }
    this.rejoin(n);
  }
  leaveWander(n) {
    const w = n.wander;
    n.wander = null;
    void w;
    this.rejoin(n);
  }
  // find the nearest sidewalk node and continue walking from there
  rejoin(n) {
    let best = null, bd = 1e9;
    for (const nd of this.city.nodes) {
      const d = Math.abs(nd.x - n.x) + Math.abs(nd.z - n.z);
      if (d < bd) {
        bd = d;
        best = nd;
      }
    }
    if (!best) return;
    if (n.kind === 'beach' && n.x > BEACH_X + 2 && Math.random() < 0.6 && !n.wander) {
      this.startWander(n, 'beach', 3);
      return;
    }
    n.from = { x: n.x, z: n.z, links: [] };
    n.to = best;
    n.cross = null;
    n.state = 'walk';
    n.keep = 0.5;
  }

  // jump aside: (vx, vz) for t seconds through the air, away from (x, z)
  leap(n, vx, vz, t, x, z) {
    this.unsit(n, true);
    Object.assign(n, { state: 'leap', t, leapT: t, vx, vz, fx: x, fz: z, lookT: 0, goal: n.goal });
    n.dir = Math.atan2(vx, vz);
    if (n.cool <= 0 && Math.random() < 0.5) {
      this.say(n, pick(L.ouch), 1.3);
      n.cool = 2;
    }
  }
  // Something heavy comes this way (a car you drive, a police car in a chase, something that was sent flying).
  // Nobody is ever hit: whoever has time runs, and the others leap out of the way at the last moment.
  // (x, z) where it is, (fx, fz) the way it points, v its speed that way, hl, hw: half its length and width
  dodge(x, z, y, fx, fz, v, hl, hw) {
    const sp = Math.abs(v), s = Math.sign(v) || 1;
    for (const n of this.hash.query(x + fx * s * sp * 0.6, z + fz * s * sp * 0.6, hl + 3 + sp * 0.75, tmpA)) {
      if (n.state === 'swim' || n.state === 'off' || n.level != null || Math.abs(n.y - y) > 2.2) continue;
      const dx = n.x - x, dz = n.z - z;
      const f = (dx * fx + dz * fz) * s, l = dx * fz - dz * fx, al = Math.abs(l), out = Math.sign(l) || (Math.random() < 0.5 ? -1 : 1);
      if (Math.abs(f) < hl && al < hw) {
        // right against it: out to the side, unharmed
        n.x += fz * out * (hw - al + 0.05);
        n.z += -fx * out * (hw - al + 0.05);
        if (sp > 2.5 && n.state !== 'leap' && n.state !== 'ko') this.leap(n, fz * out * 3.5, -fx * out * 3.5, 0.35, x, z);
        continue;
      }
      if (n.state === 'ko' || n.state === 'leap' || f < 0 || sp < 2.5) continue;
      const T = Math.max(0, f - hl) / sp;
      if (al < hw + 0.7 && T < 0.75) {
        // the last moment: a leap just as long as it takes, to the side where there is room
        const t = clamp(T * 0.7, 0.16, 0.45), need = hw + 1.1;
        let side = out;
        const room = (k) => {
          const q = tmpLeap;
          q.x = n.x + fz * (k * need - l);
          q.z = n.z - fx * (k * need - l);
          const ax = q.x, az = q.z;
          this.city.collide(q, 0.28, n.y);
          return Math.hypot(q.x - ax, q.z - az) < 0.3;
        };
        if (!room(side) && room(-side)) side = -side;
        const w = clamp((side * need - l) / t, -11, 11);
        this.leap(n, fz * w, -fx * w, t, x, z);
      } else if (al < hw + 1.5 && T < 1.5 && sp > 5) {
        // run out of its path, to the side they are already on
        if (n.state === 'flee' || n.state === 'cower' || n.state === 'down' || n.state === 'stumble' || n.state === 'sit' || n.state === 'lie' || n.state === 'ground') continue;
        this.flee(n, n.x - fz * out * 3, n.z + fx * out * 3, 1.3);
      }
    }
  }
  // bumping, and getting out of the way of what moves fast
  reactToPlayer(dt, ctx) {
    const p = ctx.player, car = ctx.playerCar;
    for (const t of ctx.threats || []) this.dodge(t.x, t.z, t.y, t.vx / (t.v || 1), t.vz / (t.v || 1), t.v, t.r + 0.3, t.r + 0.2);
    for (const c of ctx.cars.cars) if (c.state === 'police' && !c.phys && !c.hidden && Math.abs(c.v) > 3) this.dodge(c.x, c.z, c.y, Math.sin(c.h), Math.cos(c.h), c.v, c.len / 2 + 0.3, c.m.W / 2 + 0.3);
    if (car) {
      this.dodge(car.x, car.z, car.y, Math.sin(car.h), Math.cos(car.h), car.v, car.len / 2 + 0.3, car.m.W / 2 + 0.3);
      return;
    }
    if (!p) return;
    const ps = Math.hypot(p.vx || 0, p.vz || 0);
    for (const n of this.hash.query(p.x, p.z, 1.6, tmpA)) {
      if (n.state === 'swim' || n.state === 'lie' || n.state === 'ground') continue;
      const dx = n.x - p.x, dz = n.z - p.z;
      const d = Math.hypot(dx, dz);
      const rr = 0.62;
      if (d < rr && d > 1e-4 && Math.abs(n.y - p.y) < 1.2) {
        const push = rr - d;
        if (!n.seat || n.state === 'toSeat') {
          n.x += (dx / d) * push * 0.6;
          n.z += (dz / d) * push * 0.6;
        }
        p.x -= (dx / d) * push * 0.4;
        p.z -= (dz / d) * push * 0.4;
        if (ps > 3.6 && n.state !== 'stumble' && n.state !== 'down' && (!n.seat || n.state === 'toSeat') && n.state !== 'vendor' && n.state !== 'handsup' && n.kind !== 'police') {
          n.state = 'stumble';
          n.t = 0.75;
          n.vx = (p.vx || 0) * 0.5 + (dx / d) * 1.2;
          n.vz = (p.vz || 0) * 0.5 + (dz / d) * 1.2;
          n.annoy += 1;
          if (ctx.onBump) ctx.onBump(n);
        } else if (n.cool <= 0 && ps > 0.5 && Math.random() < 0.5) {
          this.say(n, pick(L.excuse), 2);
          n.cool = 6;
          n.lookT = 1.5;
          n.lookAt = p;
        }
      }
    }
  }

  animate(n, dt, ctx) {
    const d = Math.abs(n.x - ctx.camPos.x) + Math.abs(n.z - ctx.camPos.z);
    const vis = d < 30 || ctx.inView(n.x, n.z);
    const every = !vis ? 0.3 : d < 35 ? 0 : d < 70 ? 1 / 24 : 1 / 12;
    n.animAcc += dt;
    if (n.animAcc >= every) {
      n.anim.update(n.animAcc, n.st);
      n.animAcc = 0;
    }
    const root = n.h.root;
    root.position.set(n.x, n.y, n.z);
    root.rotation.y = n.dir;
    const sh = this.q.shadows && d < 34;
    if (n.h.mesh.castShadow !== sh) n.h.mesh.castShadow = sh;
  }

  // people near a point (for cars and the player)
  near(x, z, r) {
    return this.hash.query(x, z, r, this._near || (this._near = []));
  }
}
