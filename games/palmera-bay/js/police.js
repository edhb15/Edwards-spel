// Wanted stars and the police of Palmera Bay. Take somebody's car, knock people over, grab things
// in a shop or start shooting and the stars go up: police cruisers with flashing lights and sirens
// come after you, officers jump out and run after you, and from four stars a helicopter joins in.
// From three stars (or as soon as you attack them) officers draw their pistols and shoot back.
// Stay out of sight long enough (hiding inside a building works well) and they give up. If they
// catch you: BUSTED – and you walk out of the police station with no stars.
import * as THREE from '../lib/three.min.js';
import { GB, col } from './geo.js';
import { clamp, lerp, damp, dampAngle, wrapAngle } from './util.js';
import { roadPos, NB, PITCH, EDGE, groundHeight } from './city.js';
import * as T from './textures.js';

const STAR_AT = [1, 3, 6, 10, 15]; // heat needed for each star
export const CRIMES = {
  carjack: { heat: 1, cool: 1, text: 'Car theft!' },
  alarm: { heat: 1, cool: 1, text: 'Car alarm!' },
  hit: { heat: 1, cool: 2.5, text: 'You knocked somebody over!' },
  hitcop: { heat: 2.5, cool: 2, text: 'You knocked over a police officer!' },
  ram: { heat: 1.2, cool: 3, text: 'You rammed a police car!' },
  copcar: { heat: 3, cool: 1, text: 'You stole a police car!' },
  shoplift: { heat: 1, cool: 1, text: 'Shoplifting!' },
  trespass: { heat: 1, cool: 5, text: 'Breaking into a house!' },
  shove: { heat: 0.35, cool: 1.2, text: 'Pushing people around!' },
  speeding: { heat: 1, cool: 8, text: 'Speeding past the police!' },
  gunfire: { heat: 1, cool: 6, text: 'Shots fired!' },
  shoot: { heat: 1.2, cool: 1.5, text: 'Attacking people!' },
  punch: { heat: 0.7, cool: 1.5, text: 'Fighting!' },
  ko: { heat: 1.5, cool: 0.6, text: 'Person down!' },
  shootcop: { heat: 3, cool: 1.5, text: 'Attacking the police!' },
  copko: { heat: 4, cool: 0.6, text: 'Officer down!' },
  explosion: { heat: 2.5, cool: 2, text: 'Explosion!' },
};
const ANGRY = new Set(['shootcop', 'copko', 'hitcop']), ARMED = new Set(['gunfire', 'shoot', 'ko', 'explosion']);
const FLEET = 6, PATROLS = 2;
const gi = (v) => (v + EDGE) / PITCH;
const ci = (i) => clamp(i, 0, NB);
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), DOWN = new THREE.Vector3(0, -1, 0);

export class Police {
  constructor(scene, city, cars, people, q) {
    Object.assign(this, { scene, city, cars, people, q });
    this.heat = 0;
    this.stars = 0;
    this.seen = false;
    this.unseenT = 0;
    this.seeT = 0;
    this.lastSeen = { x: 0, z: 0 };
    this.bustT = 0;
    this.busting = 0;
    this.trackT = 0; // after a crime the radio tells every police car where you are, for a little while
    this.cool = {};
    this.fleet = [];
    this.loose = []; // officers without a car (their car was taken)
    this.time = 0;
    this.manageT = 0;
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: false, maxV: 34 };
    this.angryT = 0; // you attacked the police
    this.armedT = 0; // you have been shooting
    this.heliT = 0;
    this.arsenal = null;
    this.onCrime = this.onBusted = this.onLost = null;
  }

  init(player) {
    for (let i = 0; i < FLEET; i++) {
      const c = this.cars.makePolice();
      if (!c) break;
      c.cop = { mode: 'off', crew: [] };
      this.cars.hide(c);
      this.fleet.push(c);
    }
    // two cruisers on patrol from the start
    for (let i = 0; i < PATROLS; i++) this.startPatrol(this.fleet[i], player, true);
    this.buildStation();
    this.buildHeli();
  }

  // ------------------------------------------------------------------ the police station
  buildStation() {
    // an office building in the middle of town becomes the police station
    let best = null, bd = 1e9;
    for (const U of this.city.units) {
      if (U.kind !== 'office' || !U.F || !U.door) continue;
      const p = U.F.p(U.door.dc, -2);
      const d = Math.hypot(p[0] + 30, p[1] - 30);
      if (d < bd) {
        bd = d;
        best = U;
      }
    }
    const U = best;
    if (!U) {
      this.station = { x: 0, z: 0, dir: 0 };
      return;
    }
    U.name = 'Police Station';
    U.police = true;
    const F = U.F, dc = U.door.dc, dh = U.door.dh;
    const p = F.p(dc, -2.4);
    this.station = { x: p[0], z: p[1], dir: F.yaw(0, -1), unit: U };
    // the sign over the door and a blue lamp on each side
    const c = T.canvas(512, 128);
    const g = c.getContext('2d');
    g.fillStyle = '#16264a';
    g.fillRect(0, 0, 512, 128);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 8;
    g.strokeRect(10, 10, 492, 108);
    g.fillStyle = '#ffffff';
    g.font = '900 70px Arial Black, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('★ POLICE ★', 256, 68, 470);
    const w = 3.2, h = 0.8, y = U.y + dh + 0.65;
    const a = F.p(dc - w / 2, -0.22), b = F.p(dc + w / 2, -0.22), n = F.dir(0, -1);
    const sg = new GB(false);
    sg.quad([a[0], y - h / 2, a[1]], [b[0], y - h / 2, b[1]], [b[0], y + h / 2, b[1]], [a[0], y + h / 2, a[1]], [n[0], 0, n[1]], [0, 0], [1, 0], [1, 1], [0, 1]);
    const st = T.tex(c, { repeat: false });
    const sign = new THREE.Mesh(sg.geometry(), new THREE.MeshStandardMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.35, roughness: 0.5, side: THREE.DoubleSide }));
    this.scene.add(sign);
    const lg = new GB(true);
    for (const s of [-1, 1]) {
      const q = F.p(dc + s * (U.door.dw / 2 + 0.5), -0.2);
      lg.box(q[0] - 0.14, U.y + dh - 0.1, q[1] - 0.14, q[0] + 0.14, U.y + dh + 0.25, q[1] + 0.14, col('#3d7bff'));
    }
    this.lamps = new THREE.Mesh(lg.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    this.scene.add(this.lamps);
    // two cruisers parked out front (the parked cars that stood there move away)
    const spots = this.city.parking.map((s) => [Math.hypot(s.x - p[0], s.z - p[1]), s]).filter((e) => e[0] < 26).sort((x, y) => x[0] - y[0]);
    let k = 0;
    for (const [, s] of spots) {
      if (k >= 2) break;
      if (spots.some(([, o]) => o !== s && o.used === this && Math.hypot(o.x - s.x, o.z - s.z) < 5)) continue;
      for (const o of this.cars.cars) if (o.state === 'parked' && Math.hypot(o.x - s.x, o.z - s.z) < 3.5) this.cars.hide(o);
      const car = this.cars.makePolice();
      if (!car) break;
      Object.assign(car, { x: s.x, z: s.z, h: s.rot, y: groundHeight(s.x, s.z), state: 'parked', dirty: true, cop: { mode: 'station', crew: [] } });
      s.used = this;
      k++;
    }
  }

  // ------------------------------------------------------------------ the helicopter
  buildHeli() {
    const g = new GB(true);
    const navy = col('#1a2440'), white = col('#eef1f4'), dark = col('#14161a'), glass = col('#1d3550');
    g.ball(0, 0, 0.3, 1.25, 1.15, 2.1, navy, 10);
    g.ball(0, 0.15, 1.35, 1.0, 0.85, 1.05, glass, 10);
    g.box(-0.16, -0.05, -4.6, 0.16, 0.3, -1.2, navy);
    g.box(-0.05, 0.1, -4.9, 0.05, 1.3, -4.3, white);
    g.box(-1.1, -0.04, -4.5, 1.1, 0.06, -4.2, white);
    g.box(-1.26, -0.3, -0.6, 1.26, 0.15, 0.9, white);
    g.box(-0.3, 1.05, -0.3, 0.3, 1.3, 0.3, dark);
    for (const s of [-1, 1]) {
      g.box(s * 0.85 - 0.06, -1.45, -1.4, s * 0.85 + 0.06, -1.36, 1.5, dark);
      g.box(s * 0.75 - 0.04, -1.4, -0.6, s * 0.75 + 0.04, -0.7, -0.5, dark);
      g.box(s * 0.75 - 0.04, -1.4, 0.7, s * 0.75 + 0.04, -0.7, 0.8, dark);
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3 });
    const body = new THREE.Mesh(g.geometry(), mat);
    body.castShadow = true;
    const rg = new GB(true);
    rg.box(-5.4, 0, -0.16, 5.4, 0.05, 0.16, dark);
    rg.box(-0.16, 0, -5.4, 0.16, 0.05, 5.4, dark);
    const rotor = new THREE.Mesh(rg.geometry(), mat);
    rotor.position.y = 1.32;
    const tg = new GB(true);
    tg.box(-0.02, -0.7, -0.07, 0.02, 0.7, 0.07, dark);
    const tail = new THREE.Mesh(tg.geometry(), mat);
    tail.position.set(0.12, 0.75, -4.75);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.2), new THREE.MeshBasicMaterial({ color: 0xff2030, toneMapped: false }));
    lamp.position.set(0, -0.35, -1.6);
    const root = new THREE.Group();
    root.add(body, rotor, tail, lamp);
    root.visible = false;
    this.scene.add(root);
    // the searchlight at night
    const cone = new THREE.CylinderGeometry(0.25, 5, 1, 20, 1, true).translate(0, -0.5, 0);
    const beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xfff3d6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    beam.visible = false;
    beam.frustumCulled = false;
    this.scene.add(beam);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: T.radial('rgba(255,244,214,1)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }));
    pool.visible = false;
    this.scene.add(pool);
    this.heli = { root, rotor, tail, lamp, beam, pool, state: 'off', hp: 100, x: 0, z: 0, y: 60, h: 0, a: 0, vx: 0, vz: 0, spotX: 0, spotZ: 0 };
  }

  // ------------------------------------------------------------------ crimes and stars
  crime(kind, x, z) {
    const c = CRIMES[kind];
    if (!c || this.cool[kind] > 0 || this.busting > 0) return false;
    this.cool[kind] = c.cool;
    if (ANGRY.has(kind)) this.angryT = 120;
    if (ARMED.has(kind)) this.armedT = 90;
    const before = this.stars;
    this.addHeat(c.heat);
    if (x !== undefined) {
      // somebody saw it and called the police
      this.lastSeen.x = x;
      this.lastSeen.z = z;
      this.unseenT = 0;
      this.trackT = 4 + this.stars * 2;
    }
    if (this.onCrime) this.onCrime(kind, c.text, this.stars > before);
    return true;
  }
  addHeat(h) {
    this.heat = Math.min(this.heat + h, 20);
    let s = 0;
    while (s < 5 && this.heat >= STAR_AT[s] - 1e-6) s++;
    if (s > this.stars) this.stars = s;
  }
  loseTime() {
    return 8 + this.stars * 4;
  }
  // officers stop being polite: they draw their pistols
  lethal() {
    return this.stars >= 3 || (this.stars >= 1 && this.angryT > 0) || (this.stars >= 2 && this.armedT > 0);
  }
  lose() {
    this.stars = 0;
    this.heat = 0;
    this.unseenT = 0;
    this.trackT = 0;
    this.bustT = 0;
    for (const c of this.fleet) if (c.cop.mode === 'chase' || c.cop.mode === 'wait') this.leave(c);
    if (this.onLost) this.onLost();
  }

  // ------------------------------------------------------------------ the fleet
  startPatrol(c, P, initial = false, inView = null) {
    if (!c) return false;
    this.cars.show(c);
    c.state = 'traffic';
    c.siren = false;
    c.cop = { mode: 'patrol', crew: [] };
    if (!this.cars.placeOnLane(c, P, Math.random, initial, inView)) {
      this.cars.hide(c);
      c.cop.mode = 'off';
      return false;
    }
    return true;
  }
  startChase(c) {
    if (c.state === 'traffic') this.cars.setPath(c, null);
    c.state = 'police';
    c.siren = true;
    c.cop = { mode: 'chase', crew: c.cop ? c.cop.crew : [], wp: null, wpT: 0, stuckT: 0, revT: 0, lane: 1.75, losT: 0, los: false, lost: 0, search: null };
  }
  // a cruiser from the pool appears on a road some way off, out of sight
  spawnChaser(c, P, inView) {
    const lanes = this.cars.net.lanes, o = {};
    // when you drive, new cars come from ahead of you
    const fx = P.h !== undefined ? Math.sin(P.h) : 0, fz = P.h !== undefined ? Math.cos(P.h) : 0, moving = Math.abs(P.v || 0) > 8;
    for (let tries = 0; tries < 50; tries++) {
      const lane = lanes[Math.floor(Math.random() * lanes.length)];
      lane.at(4 + Math.random() * (lane.length - 8), o);
      const d = Math.hypot(o.x - P.x, o.z - P.z);
      if (d < 65 || d > 135 || (tries < 35 && inView(o.x, o.z))) continue;
      if (moving && tries < 20 && (o.x - P.x) * fx + (o.z - P.z) * fz < d * 0.3) continue;
      if (Math.sin(o.h) * (P.x - o.x) + Math.cos(o.h) * (P.z - o.z) < 0 && tries < 25) continue;
      if (this.cars.cars.some((k) => !k.hidden && Math.abs(k.x - o.x) + Math.abs(k.z - o.z) < 8)) continue;
      this.cars.show(c);
      Object.assign(c, { x: o.x, z: o.z, h: o.h, y: 0, v: 9, steer: 0 });
      this.startChase(c);
      return true;
    }
    return false;
  }
  leave(c) {
    c.cop.mode = 'leave';
    c.siren = false;
    // drive to a crossing far away from you
    const ix = Math.round(gi(c.x)), iz = Math.round(gi(c.z));
    const px = Math.round(gi(this.lastSeen.x)), pz = Math.round(gi(this.lastSeen.z));
    c.cop.goal = { x: roadPos(ci(ix + (ix >= px ? 3 : -3))), z: roadPos(ci(iz + (iz >= pz ? 3 : -3))) };
    c.cop.wp = null;
    for (const o of c.cop.crew) o.goal = null;
  }
  hideCar(c) {
    for (const o of c.cop.crew) if (o.active && o.copCar === c) this.people.despawn(o);
    c.cop = { mode: 'off', crew: [] };
    this.cars.hide(c);
  }

  manage(ctx, P) {
    const fleet = this.fleet;
    const dist = (c) => Math.hypot(c.x - P.x, c.z - P.z);
    if (this.stars > 0) {
      let chasing = fleet.filter((c) => c.cop.mode === 'chase' || c.cop.mode === 'wait').length;
      // patrol cars close by join in first
      for (const c of fleet)
        if (c.cop.mode === 'patrol' && chasing < this.stars && dist(c) < 170) {
          this.startChase(c);
          chasing++;
        }
      // cars that left but are still around turn back
      for (const c of fleet)
        if (c.cop.mode === 'leave' && chasing < this.stars && c.cop.crew.length === 0) {
          this.startChase(c);
          chasing++;
        }
      if (chasing < this.stars) {
        const c = fleet.find((k) => k.cop.mode === 'off');
        if (c) this.spawnChaser(c, P, ctx.inView);
      }
    } else {
      let patrols = fleet.filter((c) => c.cop.mode === 'patrol').length;
      if (patrols < PATROLS) {
        const c = fleet.find((k) => k.cop.mode === 'off');
        if (c) this.startPatrol(c, P, false, ctx.inView);
      }
    }
    for (const c of fleet) {
      // a cruiser that was blown up: its crew is on foot, the wreck is towed away later
      if (c.state === 'wreck' && c.cop.mode !== 'wreck') {
        for (const o of c.cop.crew) if (o.active && o.copCar === c) {
          o.copCar = null;
          this.loose.push(o);
        }
        c.cop = { mode: 'wreck', crew: [] };
      }
      if (c.cop.mode === 'wreck') {
        if ((c.wreckT || 0) > 12 && ((dist(c) > 60 && !ctx.inView(c.x, c.z)) || dist(c) > 200)) this.hideCar(c);
        continue;
      }
      const d = dist(c), m = c.cop.mode;
      // patrols far away come back somewhere near you
      if (m === 'patrol' && d > 240) this.cars.placeOnLane(c, P, Math.random, false, ctx.inView);
      // cars that are leaving (or got stuck far away) vanish once nobody sees them
      // (and a car that is stuck somewhere out of sight is replaced by a fresh one)
      const gone = m === 'chase' && (d > 230 || (c.cop.lost > 9 && d > 40) || (c.cop.slowT > 6 && d > 50));
      if ((m === 'leave' && c.cop.crew.length === 0 && ((d > 60 && !ctx.inView(c.x, c.z)) || d > 170)) || (gone && !ctx.inView(c.x, c.z))) this.hideCar(c);
      // a cruiser you took and left behind goes back to the station
      if (m === 'stolen' && c.state === 'parked' && d > 120 && !ctx.inView(c.x, c.z)) this.hideCar(c);
    }
    // officers whose car was taken walk off once you are gone
    this.loose = this.loose.filter((o) => {
      if (!o.active || o.copCar || o.state === 'ko') return false;
      if (this.stars === 0 && Math.hypot(o.x - P.x, o.z - P.z) > 30 && !ctx.inView(o.x, o.z)) {
        this.people.despawn(o);
        return false;
      }
      return true;
    });
  }

  // ------------------------------------------------------------------ seeing you
  clear(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz);
    if (d < 1) return true;
    _o.set(ax, ay, az);
    _d.set(dx / d, dy / d, dz / d);
    return this.city.raycast(_o, _d, d) >= d - 0.7;
  }
  look(ctx, P) {
    const py = (P.y || 0) + 1.0;
    let seen = false;
    for (const c of this.fleet) {
      const m = c.cop.mode;
      if (m !== 'chase' && m !== 'wait' && m !== 'patrol') continue;
      const d = Math.hypot(c.x - P.x, c.z - P.z);
      c.cop.los = d < 90 && this.clear(c.x, c.y + 1.4, c.z, P.x, py, P.z);
      if (c.cop.los) seen = true;
    }
    for (const o of this.officers()) {
      const d = Math.hypot(o.x - P.x, o.z - P.z);
      if (d < 45 && this.clear(o.x, o.y + 1.6, o.z, P.x, py, P.z)) seen = true;
    }
    const H = this.heli;
    if (H.state === 'in' && Math.hypot(H.x - P.x, H.z - P.z) < 75 && !(ctx.player.unit && !ctx.car)) seen = true;
    return seen;
  }
  officers() {
    const out = [];
    for (const c of this.fleet) for (const o of c.cop.crew) if (o.active && o.copCar === c && o.state !== 'ko') out.push(o);
    for (const o of this.loose) if (o.active && o.state !== 'ko') out.push(o);
    return out;
  }

  // ------------------------------------------------------------------ every frame
  update(dt, ctx) {
    this.time += dt;
    this.ctx = ctx;
    for (const k in this.cool) this.cool[k] -= dt;
    this.angryT -= dt;
    this.armedT -= dt;
    this.heliT -= dt;
    for (const c of this.fleet) if (c.state === 'wreck') c.wreckT = (c.wreckT || 0) + dt;
    const P = ctx.car || ctx.player;
    if (ctx.player.dead) {
      // you are down: everybody holds still until you wake up in hospital
      for (const o of this.officers()) {
        o.goal = null;
        o.aimAt = null;
      }
      for (const c of this.fleet) if (c.state === 'police') this.drive(c, dt, ctx, P, true);
      this.updateHeli(dt, ctx, P);
      return;
    }
    if (this.busting > 0) {
      this.busting -= dt;
      for (const c of this.fleet) if (c.state === 'police') this.drive(c, dt, ctx, P, true);
      if (this.busting <= 0) this.finishBust(ctx);
      this.updateHeli(dt, ctx, P);
      return;
    }
    // who can see you?
    if (this.stars > 0) {
      this.seeT -= dt;
      this.trackT -= dt;
      if (this.seeT <= 0) {
        this.seeT = 0.25;
        this.seen = this.look(ctx, P) || this.trackT > 0;
      }
      if (this.seen) {
        this.unseenT = 0;
        this.lastSeen.x = P.x;
        this.lastSeen.z = P.z;
        this.addHeat(dt * 0.03); // a long chase makes it worse
      } else {
        this.unseenT += dt;
        if (this.unseenT > this.loseTime()) this.lose();
      }
    } else {
      this.seen = false;
      // speeding right past a patrol car
      if (ctx.car && Math.abs(ctx.car.v) > 24) {
        for (const c of this.fleet)
          if (c.cop.mode === 'patrol' && Math.hypot(c.x - P.x, c.z - P.z) < 22) {
            this.crime('speeding', P.x, P.z);
            break;
          }
      }
    }
    this.manageT -= dt;
    if (this.manageT <= 0) {
      this.manageT = 0.8;
      this.manage(ctx, P);
    }
    for (const c of this.fleet) if (c.state === 'police') this.drive(c, dt, ctx, P, false);
    this.updateCrews(dt, ctx, P);
    this.updateHeli(dt, ctx, P);
    // caught? (not once they are shooting)
    if (this.stars > 0 && !this.lethal()) {
      let close = false;
      if (!ctx.car) {
        for (const o of this.officers())
          if (o.state === 'chase' && Math.hypot(o.x - P.x, o.z - P.z) < 0.95 && Math.abs(o.y - P.y) < 1.2) {
            this.bust(ctx);
            return;
          }
      } else if (Math.abs(ctx.car.v) < 1.6) {
        for (const c of this.fleet) if ((c.cop.mode === 'chase' || c.cop.mode === 'wait') && Math.hypot(c.x - P.x, c.z - P.z) < 8) close = true;
        for (const o of this.officers()) if (Math.hypot(o.x - P.x, o.z - P.z) < 3.2) close = true;
      }
      this.bustT = close ? this.bustT + dt : Math.max(0, this.bustT - dt * 2);
      if (this.bustT > 2.4) this.bust(ctx);
    } else this.bustT = 0;
  }

  // the nearest point on a road to (x, z)
  roadPoint(x, z) {
    const ax = roadPos(ci(Math.round(gi(x)))), az = roadPos(ci(Math.round(gi(z))));
    const cx = clamp(x, -EDGE, EDGE), cz = clamp(z, -EDGE, EDGE);
    return Math.abs(x - ax) + Math.abs(cz - z) < Math.abs(z - az) + Math.abs(cx - x) ? { x: ax, z: cz } : { x: cx, z: az };
  }

  // steer towards the next crossing on the way to (tx, tz), keeping to a free lane
  route(c, tx, tz) {
    const cop = c.cop;
    const G = [ci(Math.round(gi(tx))), ci(Math.round(gi(tz)))];
    const fx = gi(c.x), fz = gi(c.z);
    const ix = ci(Math.round(fx)), iz = ci(Math.round(fz));
    const onNS = Math.abs(c.x - roadPos(ix)) < 7.5 && Math.abs(c.z) < EDGE + 8, onEW = Math.abs(c.z - roadPos(iz)) < 7.5 && Math.abs(c.x) < EDGE + 8;
    const hx = Math.sin(c.h), hz = Math.cos(c.h);
    const man = (a) => Math.abs(a[0] - G[0]) + Math.abs(a[1] - G[1]);
    let wp = cop.wp;
    const atWp = wp && Math.abs(c.x - roadPos(wp[0])) < 7 && Math.abs(c.z - roadPos(wp[1])) < 7;
    if (!wp || atWp || this.time > cop.wpT || cop.G !== G[0] * 10 + G[1]) {
      cop.wpT = this.time + 2;
      cop.G = G[0] * 10 + G[1];
      if (onNS && onEW) {
        if (ix === G[0] && iz === G[1]) wp = null;
        else {
          let bs = 1e9;
          wp = null;
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const n = [ix + dx, iz + dz];
            if (n[0] < 0 || n[0] > NB || n[1] < 0 || n[1] > NB) continue;
            const sc = man(n) - (dx * hx + dz * hz) * 0.4;
            if (sc < bs) {
              bs = sc;
              wp = n;
            }
          }
        }
      } else if (onNS || onEW) {
        const a = onNS ? [ix, ci(Math.floor(fz))] : [ci(Math.floor(fx)), iz];
        const b = onNS ? [ix, ci(Math.floor(fz) + 1)] : [ci(Math.floor(fx) + 1), iz];
        const behind = (n) => ((roadPos(n[0]) - c.x) * hx + (roadPos(n[1]) - c.z) * hz < 0 ? 1.5 : 0);
        wp = man(a) + behind(a) <= man(b) + behind(b) ? a : b;
      } else wp = [ix, iz]; // off the streets: back to the nearest crossing
      cop.wp = wp;
    }
    if (!wp) return null;
    let ax = roadPos(wp[0]), az = roadPos(wp[1]);
    const dx = ax - c.x, dz = az - c.z, d = Math.hypot(dx, dz);
    // will the car have to turn at that crossing?
    const sx = Math.abs(dx) > Math.abs(dz) ? Math.sign(dx) : 0, sz = sx ? 0 : Math.sign(dz);
    const nx = wp[0] + sx, nz = wp[1] + sz;
    cop.turnAhead = man(wp) === 0 || nx < 0 || nx > NB || nz < 0 || nz > NB || man([nx, nz]) >= man(wp);
    if (d > 18) {
      // pick the lane with more room ahead (cars ahead in your lane? use the other one)
      const ux = dx / d, uz = dz / d, rx = -uz, rz = ux;
      const free = (off) => {
        let best = 40;
        for (const o of this.cars.cars) {
          if (o === c || o.hidden) continue;
          const ox = o.x - c.x, oz = o.z - c.z;
          const f = ox * ux + oz * uz;
          if (f < 2 || f > 40) continue;
          const l = ox * rx + oz * rz + (c.x * rx + c.z * rz) - ((ax * rx + az * rz));
          if (Math.abs(l - off) < 1.9) best = Math.min(best, f);
        }
        return best;
      };
      const mine = free(cop.lane), other = free(-cop.lane);
      if (other > mine + 6) cop.lane = -cop.lane;
      ax += rx * cop.lane;
      az += rz * cop.lane;
    }
    cop.wpD = d;
    return { x: ax, z: az };
  }

  drive(c, dt, ctx, P, frozen) {
    const cop = c.cop, inp = this.input;
    inp.throttle = inp.brake = inp.steer = 0;
    inp.handbrake = false;
    const dP = Math.hypot(P.x - c.x, P.z - c.z);
    let aim = null, vt = 0, stopNear = false;
    if (cop.mode === 'wait' || frozen) {
      inp.handbrake = Math.abs(c.v) > 0.05; // stop (the brake pedal would start reversing)
    } else {
      let goal;
      if (cop.mode === 'leave') goal = cop.goal;
      else if (this.seen || dP < 25) {
        goal = { x: P.x, z: P.z };
        cop.lost = 0;
      } else {
        // look around where you were last seen
        cop.lost += dt;
        if (!cop.search || this.time > cop.search.t || Math.hypot(cop.search.x - c.x, cop.search.z - c.z) < 10) {
          const a = Math.random() * Math.PI * 2, r = cop.lost < 3 ? 0 : 25 + Math.random() * 45;
          const rp = this.roadPoint(this.lastSeen.x + Math.cos(a) * r, this.lastSeen.z + Math.sin(a) * r);
          cop.search = { x: rp.x, z: rp.z, t: this.time + 8 };
        }
        goal = cop.search;
      }
      cop.losT -= dt;
      const dG = Math.hypot(goal.x - c.x, goal.z - c.z);
      if (cop.losT <= 0) {
        cop.losT = 0.3;
        cop.direct = dG < 50 && this.clear(c.x, c.y + 1, c.z, goal.x, groundHeight(goal.x, goal.z) + 1, goal.z);
      }
      let final = !!cop.direct;
      if (cop.direct) aim = goal;
      else {
        const rp = this.roadPoint(goal.x, goal.z);
        aim = this.route(c, rp.x, rp.z);
        if (!aim) {
          aim = rp;
          final = true;
        }
      }
      vt = cop.mode === 'leave' ? 13 : 19 + this.stars * 2.4;
      const toPlayer = cop.mode === 'chase' && cop.direct && aim === goal && this.seen;
      if (toPlayer && !ctx.car) {
        // on foot: pull up next to you and let the officers out
        vt = Math.min(vt, Math.max(0, dP - 6) * 1.2);
        stopNear = dP < 14;
      } else if (toPlayer && ctx.car) vt = dP < 10 ? Math.abs(ctx.car.v) + 3 : Math.max(vt, Math.abs(ctx.car.v) + 6);
      else if (!final && cop.turnAhead && cop.wpD < 30) vt = Math.min(vt, 8 + cop.wpD * 0.55); // slow down before turning
      if (final && !this.seen && Math.hypot(aim.x - c.x, aim.z - c.z) < 6) vt = 0; // got there: look around
    }
    // people in front of the car jump out of the way (and the car slows down for them)
    if (c.v > 2) {
      const fx = Math.sin(c.h), fz = Math.cos(c.h);
      for (const n of this.people.near(c.x + fx * (3 + c.v * 0.25), c.z + fz * (3 + c.v * 0.25), 3)) {
        if (n.kind === 'police' || n.state === 'off' || n.state === 'swim') continue;
        vt = Math.min(vt, 3);
        if (n.state !== 'down' && n.state !== 'stumble') this.people.flee(n, c.x, c.z, 1.2);
      }
    }
    if (aim) {
      const diff = wrapAngle(Math.atan2(aim.x - c.x, aim.z - c.z) - c.h);
      const ad = Math.abs(diff);
      if (ad > 0.35) vt = Math.min(vt, lerp(16, 5, clamp((ad - 0.35) / 1.2, 0, 1)));
      if (cop.revT > 0) {
        cop.revT -= dt;
        inp.brake = 1;
        inp.steer = clamp(diff * 2.2, -1, 1);
      } else {
        inp.steer = -clamp(diff * 2.2, -1, 1);
        if (c.v < vt - 0.4) inp.throttle = 1;
        else if (c.v > vt + 1.5) inp.brake = clamp((c.v - vt) / 6, 0.25, 1);
        // stuck against something: back up a little
        if (inp.throttle && Math.abs(c.v) < 1) cop.stuckT += dt;
        else cop.stuckT = Math.max(0, cop.stuckT - dt * 0.5);
        if (cop.stuckT > 1.1) {
          cop.stuckT = 0;
          cop.revT = 1.2;
        }
      }
    }
    this.cars.playerDrive(c, dt, inp, {});
    cop.slowT = cop.mode === 'chase' && Math.abs(c.v) < 2 ? (cop.slowT || 0) + dt : 0;
    if (stopNear && Math.abs(c.v) < 2.5 && cop.mode === 'chase') this.crewOut(c);
  }

  // a cruiser on fire: everybody out
  bail(c) {
    const m = c.cop && c.cop.mode;
    if (!m || m === 'wait' || m === 'stolen' || m === 'station' || m === 'wreck' || m === 'off') return;
    this.startChase(c);
    c.v = 0;
    this.crewOut(c);
  }
  crewOut(c) {
    const n = this.stars >= 2 ? 2 : 1;
    const lx = Math.cos(c.h), lz = -Math.sin(c.h);
    for (let k = 0; k < n; k++) {
      const side = k === 0 ? 1 : -1, off = c.m.W / 2 + 0.55;
      const o = this.people.officer(c.x + lx * side * off, c.z + lz * side * off, c.h + side * Math.PI / 2);
      if (!o) break;
      o.copCar = c;
      o.goal = null;
      o.shoutT = Math.random() * 2;
      c.cop.crew.push(o);
    }
    if (c.cop.crew.length) {
      c.cop.mode = 'wait';
      this.people.shout(c.cop.crew[0], 'cop', 2.4);
    }
  }

  updateCrews(dt, ctx, P) {
    for (const c of this.fleet) {
      const cop = c.cop;
      if (!cop.crew.length) {
        if (cop.mode === 'wait') cop.mode = this.stars > 0 ? 'chase' : 'leave';
        continue;
      }
      const lethal = this.lethal();
      const recall = this.stars === 0 || cop.mode === 'leave' || c.state !== 'police' || (ctx.car && Math.hypot(ctx.car.x - c.x, ctx.car.z - c.z) > (lethal ? 35 : 7)) || this.unseenT > 7;
      cop.crew = cop.crew.filter((o) => {
        if (!o.active || o.copCar !== c) return false;
        if (o.state === 'ko') {
          o.copCar = null;
          return false;
        }
        if (c.state !== 'police') {
          // somebody took the car: on foot from now on
          o.copCar = null;
          this.loose.push(o);
          return false;
        }
        if (o.state !== 'chase') return true; // knocked over, dodging a car ...
        const lx = Math.cos(c.h), lz = -Math.sin(c.h), side = o.id % 2 ? -1 : 1;
        if (recall) {
          const dx = c.x + lx * side * (c.m.W / 2 + 0.5), dz = c.z + lz * side * (c.m.W / 2 + 0.5);
          o.goal = { x: dx, z: dz, speed: 4.4 };
          o.gunOut = false;
          o.aimAt = null;
          if (Math.hypot(o.x - dx, o.z - dz) < 1.2 || (Math.hypot(o.x - P.x, o.z - P.z) > 40 && !ctx.inView(o.x, o.z))) {
            this.people.despawn(o);
            return false;
          }
        } else this.chaseOnFoot(o, dt, P, ctx);
        return true;
      });
      if (!cop.crew.length && cop.mode === 'wait') cop.mode = this.stars > 0 ? 'chase' : 'leave';
    }
    const lethal = this.lethal();
    for (const o of this.loose) if (o.active && o.state === 'chase') {
      if (this.stars > 0 && (!ctx.car || lethal)) this.chaseOnFoot(o, dt, P, ctx);
      else {
        o.goal = null;
        o.gunOut = false;
        o.aimAt = null;
      }
    }
  }
  chaseOnFoot(o, dt, P, ctx) {
    const t = this.seen ? P : this.lastSeen;
    const d = Math.hypot(o.x - P.x, o.z - P.z);
    if (this.lethal() && this.arsenal) {
      // gun out: keep some distance and shoot when there is a clear line
      o.gunOut = true;
      o.losT = (o.losT || 0) - dt;
      if (o.losT <= 0) {
        o.losT = 0.35;
        o.los = d < 34 && this.clear(o.x, o.y + 1.5, o.z, P.x, (P.y || 0) + 1.1, P.z);
      }
      if (o.los && this.seen) {
        o.aimAt = { x: P.x, y: (P.y || 0) + (ctx.car ? 0.9 : 1.2), z: P.z };
        if (d > 16) o.goal = { x: P.x, z: P.z, speed: 4.4 };
        else if (d < 5) o.goal = { x: o.x + ((o.x - P.x) / (d || 1)) * 3, z: o.z + ((o.z - P.z) / (d || 1)) * 3, speed: 3 };
        else o.goal = null;
        o.fireT = (o.fireT ?? 0.5 + Math.random()) - dt;
        if (o.fireT <= 0 && o.state === 'chase') {
          o.fireT = 0.8 + Math.random() * 1.1;
          this.arsenal.copShoot(o, ctx);
        }
        o.shoutT = (o.shoutT || 0) - dt;
        if (o.shoutT <= 0) {
          o.shoutT = 5 + Math.random() * 5;
          this.people.shout(o, 'copGun', 2);
        }
        return;
      }
      o.aimAt = null;
    } else {
      o.gunOut = false;
      o.aimAt = null;
    }
    o.goal = { x: t.x, z: t.z, speed: 4.9 };
    o.shoutT = (o.shoutT || 0) - dt;
    if (o.shoutT <= 0 && this.seen && Math.hypot(o.x - P.x, o.z - P.z) < 20) {
      o.shoutT = 4 + Math.random() * 4;
      this.people.shout(o, 'cop', 2.2);
    }
  }

  // ------------------------------------------------------------------ busted!
  bust(ctx) {
    this.busting = 3.2;
    this.bustT = 0;
    for (const o of this.officers()) if (o.state === 'chase' && Math.hypot(o.x - ctx.player.x, o.z - ctx.player.z) < 6) o.state = 'cuff';
    if (this.onBusted) this.onBusted('start');
  }
  finishBust() {
    this.clearAll();
    if (this.onBusted) this.onBusted('end');
  }
  // a fresh start: no stars, everybody goes home (after BUSTED and after you wake up in hospital)
  clearAll() {
    this.stars = 0;
    this.heat = 0;
    this.unseenT = 0;
    this.trackT = 0;
    this.bustT = 0;
    this.busting = 0;
    this.angryT = this.armedT = 0;
    for (const c of this.fleet) if (c.cop.mode !== 'patrol' && c.cop.mode !== 'stolen' && c.state !== 'player') this.hideCar(c);
    for (const o of this.loose) if (o.active && o.state !== 'ko') this.people.despawn(o);
    this.loose = [];
    const H = this.heli;
    H.state = 'off';
    H.root.visible = H.beam.visible = H.pool.visible = false;
  }
  // shooting at the helicopter: enough hits and it turns away (and stays away for a while)
  hitHeli(dmg) {
    const H = this.heli;
    if (H.state !== 'in') return;
    H.hp -= dmg;
    if (H.hp <= 0) {
      H.state = 'out';
      this.heliT = 60;
    }
  }

  // ------------------------------------------------------------------ the helicopter
  updateHeli(dt, ctx, P) {
    const H = this.heli;
    if (H.state === 'off') {
      if (this.stars >= 4 && this.busting <= 0 && this.heliT <= 0) {
        const a = Math.random() * Math.PI * 2;
        Object.assign(H, { state: 'in', hp: 100, x: P.x + Math.cos(a) * 170, z: P.z + Math.sin(a) * 170, y: 70, a: a + Math.PI, vx: 0, vz: 0, spotX: P.x, spotZ: P.z });
        H.root.visible = true;
      } else return;
    }
    if (H.state === 'in' && this.stars < 4) H.state = 'out';
    const c = this.seen ? P : this.lastSeen;
    let tx, tz, ty;
    if (H.state === 'in') {
      H.a += dt * 0.32;
      tx = c.x + Math.cos(H.a) * 24;
      tz = c.z + Math.sin(H.a) * 24;
      ty = 36;
    } else {
      const dx = H.x - P.x, dz = H.z - P.z, d = Math.hypot(dx, dz) || 1;
      tx = H.x + (dx / d) * 60;
      tz = H.z + (dz / d) * 60;
      ty = 70;
      if (d > 230) {
        H.state = 'off';
        H.root.visible = H.beam.visible = H.pool.visible = false;
        return;
      }
    }
    // fly there smoothly (at most 24 m/s)
    const dx = tx - H.x, dz = tz - H.z, d = Math.hypot(dx, dz) || 1;
    const sp = Math.min(24, d * 0.8);
    H.vx = damp(H.vx, (dx / d) * sp, 1.5, dt);
    H.vz = damp(H.vz, (dz / d) * sp, 1.5, dt);
    H.x += H.vx * dt;
    H.z += H.vz * dt;
    H.y = damp(H.y, ty, 0.8, dt);
    const speed = Math.hypot(H.vx, H.vz);
    if (speed > 1) H.h = dampAngle(H.h, Math.atan2(H.vx, H.vz), 1.5, dt);
    H.root.position.set(H.x, H.y, H.z);
    H.root.rotation.set(clamp(speed * 0.012, 0, 0.25), H.h, 0, 'YXZ');
    H.rotor.rotation.y += dt * 28;
    H.tail.rotation.x += dt * 40;
    H.lamp.visible = this.time % 1.2 < 0.15;
    // the searchlight sweeps around where you are
    const wob = this.seen ? 1.5 : 9;
    H.spotX = damp(H.spotX, c.x + Math.sin(this.time * 0.9) * wob, 2.5, dt);
    H.spotZ = damp(H.spotZ, c.z + Math.cos(this.time * 0.7) * wob, 2.5, dt);
    const night = ctx.night || 0;
    const on = night > 0.25 && H.state === 'in';
    H.beam.visible = H.pool.visible = on;
    if (on) {
      const gy = groundHeight(H.spotX, H.spotZ);
      _d.set(H.spotX - H.x, gy - (H.y - 0.4), H.spotZ - H.z);
      const len = _d.length();
      _d.divideScalar(len);
      H.beam.position.set(H.x, H.y - 0.4, H.z);
      H.beam.quaternion.copy(_q.setFromUnitVectors(DOWN, _d));
      H.beam.scale.set(1, len, 1);
      H.beam.material.opacity = 0.09 * night;
      H.pool.position.set(H.spotX, gy + 0.05, H.spotZ);
      H.pool.material.opacity = 0.75 * night;
    }
  }

  // for the radar and the sounds
  sirenDist(x, z) {
    let d = 999;
    for (const c of this.cars.cars) if (c.siren && !c.hidden) d = Math.min(d, Math.hypot(c.x - x, c.z - z));
    return d;
  }
  heliDist(x, z) {
    const H = this.heli;
    return H.state === 'off' ? 999 : Math.hypot(H.x - x, H.z - z, H.y);
  }
  blips() {
    const out = [];
    if (this.stars > 0 || this.busting > 0) {
      const blue = this.time % 0.6 < 0.3;
      for (const c of this.fleet) if (c.state === 'police') out.push({ x: c.x, z: c.z, dot: blue ? '#3d7bff' : '#ff3d5a' });
      if (this.heli.state !== 'off') out.push({ x: this.heli.x, z: this.heli.z, dot: blue ? '#ff3d5a' : '#3d7bff', big: true });
    }
    return out;
  }
}
