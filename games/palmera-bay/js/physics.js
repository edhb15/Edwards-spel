// What happens after a hard hit. Until then cars, lamps and benches move (or stand) the normal way; when something is
// hit hard enough a real physics engine (Rapier, lib/rapier.min.js) takes it over: it gets the speed and the
// direction of the hit at the very point where it was hit, so that a knock on the corner spins it round and one from
// underneath turns it over. Everything has its own weight. When it has come to rest a car that stands on
// its wheels is an ordinary car again; the others lie there until nobody can see them, and are then tidied away.
// The engine is fetched in the background once the game runs; until it is here things fall over the old way (topple.js).
import * as THREE from '../lib/three.min.js';
import { clamp } from './util.js';
import { groundHeight } from './city.js';

// kilos
const CAR = { sedan: 1450, hatch: 1150, suv: 2100, sport: 1300, van: 2300, estate: 1600, crossover: 1650, muscle: 1700, hyper: 1350 };
export const PROP = { lamp: 130, signal: 210, hydrant: 85, bin: 22, bench: 48, cafe: 30 };
const CHAIR = 6, WHEEL = 20;
export const HARD = 6.5; // m/s between two cars: slower than that is only a nudge
const CELL = 16; // the ground round the action is built in squares of this size
// who bumps into whom: 1 ground and houses, 2 cars, 4 light things, 8 cars that still drive by themselves, 16 you on foot,
// 128 posts that stand, 32 lamps and the like, 64 a car you (or the police) drive: what that does to other cars is worked out in press()
const mask = (is, hits) => ((is << 16) | hits) >>> 0;
const G = { ground: mask(1, 38), car: mask(2, 175), pole: mask(32, 239), light: mask(4, 255), driver: mask(8, 38), foot: mask(16, 4), mine: mask(64, 36), post: mask(128, 38), loose: mask(2, 47) };

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const UP = new THREE.Vector3(0, 1, 0);
export const massOf = (car) => CAR[car.m.name] || 1500;
const R01 = (a, b) => a + Math.random() * (b - a);

export class Physics {
  constructor(scene, city, cars, fx, sound, low) {
    Object.assign(this, { scene, city, cars, fx, sound, cap: low ? 26 : 60 });
    this.ready = false;
    this.items = []; // everything the engine moves: {kind, body, t, group | car, ...}
    this.squares = new Map(); // the ground that is built at the moment
    this.posts = new Map(); // collision circle of the town -> its collider
    this.drivers = new Map(); // car -> a body that goes where the car goes
    this.threats = []; // what people had better jump away from
    this.clangT = 0;
    this.onRest = null; // (car, was in traffic)
    cars.phys = this;
  }
  async load() {
    try {
      const A = await import('../lib/rapier.min.js');
      await A.init();
      this.A = A;
      this.world = new A.World({ x: 0, y: -9.81, z: 0 });
      this.ready = true;
    } catch (e) {
      console.warn('no physics engine, things fall over the simple way', e);
    }
  }

  // ------------------------------------------------------------------ the ground, walls and posts near the action
  square(cx, cz, y) {
    const A = this.A, W = this.world, k = cx * 10000 + cz, old = this.squares.get(k);
    if (old) {
      old.used = this.frame;
      return;
    }
    const x0 = cx * CELL, z0 = cz * CELL, n = CELL, H = new Float32Array((n + 1) * (n + 1)), list = [], posts = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) H[i * (n + 1) + j] = groundHeight(x0 + i, z0 + j, y);
    const put = (d, g = G.ground) => {
      const c = W.createCollider(d.setCollisionGroups(g).setFriction(0.7));
      list.push(c);
      return c;
    };
    put(A.ColliderDesc.heightfield(n, n, H, { x: CELL, y: 1, z: CELL }).setTranslation(x0 + CELL / 2, 0, z0 + CELL / 2));
    for (const b of this.city.grid.get(this.city.cellKey(cx, cz)) || []) {
      if (b.off || b.h < y - 1 || b.y0 > y + 12) continue;
      // (a big house lies in many squares: only the piece in this one)
      if (b.X) {
        const X = b.X, l = (b.l0 + b.l1) / 2, m = (b.m0 + b.m1) / 2;
        put(A.ColliderDesc.cuboid((b.l1 - b.l0) / 2, (Math.min(b.h, y + 14) - b.y0) / 2, (b.m1 - b.m0) / 2)
          .setTranslation(X.x + l * X.c + m * X.s, (Math.min(b.h, y + 14) + b.y0) / 2, X.z - l * X.s + m * X.c)
          .setRotation(_q.setFromAxisAngle(UP, Math.atan2(X.s, X.c))));
        continue;
      }
      const ax = Math.max(b.x0, x0), bx = Math.min(b.x1, x0 + CELL), az = Math.max(b.z0, z0), bz = Math.min(b.z1, z0 + CELL), top = Math.min(b.h, y + 14);
      if (bx - ax < 0.02 || bz - az < 0.02 || top - b.y0 < 0.02) continue;
      put(A.ColliderDesc.cuboid((bx - ax) / 2, (top - b.y0) / 2, (bz - az) / 2).setTranslation((ax + bx) / 2, (top + b.y0) / 2, (az + bz) / 2));
    }
    for (const c of this.city.cgrid.get(this.city.cellKey(cx, cz)) || []) {
      const g = groundHeight(c.x, c.z, y), h = c.h - g > 3 ? 16 : clamp(c.h - g, 0.3, 3); // (nothing may come to lie on top of a pole)
      this.posts.set(c, put(A.ColliderDesc.cylinder(h / 2, Math.max(0.08, c.r * 0.8)).setTranslation(c.x, g + h / 2, c.z), G.post));
      posts.push(c);
    }
    this.squares.set(k, { list, posts, used: this.frame });
  }
  ground(x, y, z, r) {
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) this.square(cx, cz, y);
  }
  // a post that fell over is not in the way any more
  unpost(c) {
    const k = c && this.posts.get(c);
    if (!k) return;
    this.world.removeCollider(k, true);
    this.posts.delete(c);
    for (const s of this.squares.values()) if (s.list.includes(k)) s.list.splice(s.list.indexOf(k), 1);
  }

  // ------------------------------------------------------------------ bodies
  add(it, at, quat, shapes, { mass, heavy = false, friction = 0.6, bounce = 0.15, damp = 0.25 }) {
    const A = this.A;
    this.frame = this.frame || 1;
    this.ground(at.x, at.y, at.z, 9);
    const b = this.world.createRigidBody(A.RigidBodyDesc.dynamic().setTranslation(at.x, at.y + 0.02, at.z).setRotation(quat).setLinearDamping(0.08).setAngularDamping(damp).setCcdEnabled(true));
    let sum = 0;
    for (const s of shapes) sum += s.share || 1;
    for (const s of shapes) {
      const d = s.r !== undefined ? A.ColliderDesc.cylinder(s.h / 2, s.r) : A.ColliderDesc.cuboid(Math.max(0.02, s.x / 2), Math.max(0.02, s.y / 2), Math.max(0.02, s.z / 2));
      if (s.q) d.setRotation(s.q);
      this.world.createCollider(d.setTranslation(s.at.x, s.at.y, s.at.z).setMass((mass * (s.share || 1)) / sum).setFriction(friction).setRestitution(bounce).setCollisionGroups(heavy ? (it.kind === 'car' ? G.car : G.pole) : G.light), b);
    }
    b.recomputeMassPropertiesFromColliders();
    Object.assign(it, { body: b, t: 0, mass, vy: 0, x: at.x, y: at.y, z: at.z, sp: 0 });
    this.items.push(it);
    return it;
  }
  remove(it) {
    const i = this.items.indexOf(it);
    if (i < 0) return;
    this.items.splice(i, 1);
    this.world.removeRigidBody(it.body);
    it.body = null;
    if (it.group) this.scene.remove(it.group);
    if (it.own) for (const g of it.own) g.dispose();
  }
  kick(it, j, p) {
    it.body.applyImpulseAtPoint(j, p, true);
  }

  // ------------------------------------------------------------------ street furniture (topple.js makes the moving copy)
  // hit: {x, y, z} the point, (dx, dz) the way, v the speed, m the weight of what hit it, up: from below.
  // Gives back how much of its speed the thing that hit it loses (0..1)
  prop(p, group, hit) {
    const mass = PROP[p.kind], rot = _q2.setFromAxisAngle(UP, p.rot || 0).clone(), at = { x: p.x, y: p.y, z: p.z };
    const turn = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(rot);
    let shapes;
    if (p.kind === 'lamp') shapes = [{ h: 7.7, r: 0.09, at: turn(0, 3.85, 0), share: 5 }, { x: 0.3, y: 0.3, z: 0.3, at: turn(0, 0.2, 0), q: rot, share: 2 }, { x: 2, y: 0.14, z: 0.2, at: turn(1, 7.6, 0), q: rot, share: 1 }];
    else if (p.kind === 'signal') shapes = [{ h: 6.2, r: 0.11, at: turn(0, 3.1, 0), share: 5 }, { x: 0.4, y: 0.4, z: 0.4, at: turn(0, 0.2, 0), q: rot, share: 3 }, { x: 6.3, y: 0.16, z: 0.16, at: turn(3.1, 5.75, 0), q: rot, share: 1.4 }, { x: 0.4, y: 1, z: 0.4, at: turn(6, 5.6, 0), q: rot, share: 0.8 }];
    else if (p.kind === 'bin') shapes = [{ h: 1, r: 0.3, at: turn(0, 0.5, 0) }];
    else if (p.kind === 'hydrant') shapes = [{ h: 0.74, r: 0.17, at: turn(0, 0.37, 0), share: 3 }, { x: 0.5, y: 0.16, z: 0.16, at: turn(0, 0.48, 0), q: rot }];
    else if (p.kind === 'cafe') shapes = [{ h: 0.06, r: 0.42, at: turn(0, 0.73, 0), share: 3 }, { h: 0.06, r: 0.26, at: turn(0, 0.04, 0), share: 3 }, { h: 2.3, r: 0.04, at: turn(0, 1.2, 0), share: 1 }, { x: 1.7, y: 0.35, z: 1.7, at: turn(0, 2.5, 0), q: rot, share: 1.2 }];
    else {
      const b = box(group), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      shapes = [{ x: s.x, y: s.y * 0.55, z: s.z, at: turn(c.x, b.min.y + s.y * 0.275, c.z), q: rot, share: 3 }];
    }
    const it = this.add({ kind: 'prop', prop: p, group }, at, { x: 0, y: 0, z: 0, w: 1 }, shapes, { mass, heavy: mass > 70, friction: p.kind === 'bin' || p.kind === 'hydrant' ? 0.45 : 0.6, bounce: p.kind === 'bin' ? 0.35 : 0.15 });
    return { it, loss: this.strike(it, hit) };
  }
  // the blow itself
  strike(it, hit) {
    const v = it.body.linvel(), close = hit.v - (v.x * hit.dx + v.z * hit.dz);
    if (close <= 0) return 0;
    const eff = 1 / (1 / hit.m + this.give(it, hit, hit.dx, 0, hit.dz)), j = close * eff * (1 + (hit.soft ? 0 : 0.25)), up = hit.up === undefined ? 0.08 + Math.min(0.2, close * 0.008) : hit.up, n = Math.hypot(1, up);
    this.kick(it, { x: (hit.dx / n) * j, y: (up / n) * j, z: (hit.dz / n) * j }, { x: hit.x, y: hit.y, z: hit.z });
    return clamp(j / hit.m / Math.max(1, hit.v), 0, 0.65);
  }
  // how easily it gives way at a point (1 / kilos): easier far from its middle, where the blow mostly turns it
  give(it, p, dx, dy, dz) {
    const c = it.body.worldCom(), I = it.body.effectiveWorldInvInertiaSqrt(), rx = p.x - c.x, ry = p.y - c.y, rz = p.z - c.z;
    const tx = ry * dz - rz * dy, ty = rz * dx - rx * dz, tz = rx * dy - ry * dx;
    const a = I.m11 * tx + I.m12 * ty + I.m13 * tz, b = I.m12 * tx + I.m22 * ty + I.m23 * tz, d = I.m13 * tx + I.m23 * ty + I.m33 * tz;
    return 1 / it.mass + a * a + b * b + d * d;
  }
  // a car (m kilos, speed vx, vz) leans on one that is already loose, at p and in the direction (nx, nz), deep metres in.
  // Gives back the push: it moves out of the way, so you are slowed down but never stuck
  press(o, p, nx, nz, vx, vz, m, deep) {
    const it = o.phys, v = it.body.linvel(), w = it.body.angvel(), c = it.body.worldCom(), rx = p.x - c.x, ry = p.y - c.y, rz = p.z - c.z;
    const close = (vx - (v.x + w.y * rz - w.z * ry)) * nx + (vz - (v.z + w.x * ry - w.y * rx)) * nz + Math.min(3, deep * 6);
    if (close <= 0) return 0;
    const j = close / (1 / m + this.give(it, p, nx, 0, nz));
    this.kick(it, { x: nx * j, y: 0, z: nz * j }, p);
    return j;
  }
  // a piece that comes off: mesh(es) in a group that stands at (x, y, z) turned by q
  piece(group, at, q, shapes, mass, vel, spin, own, prop) {
    if (!this.room()) {
      if (own) for (const g of own) g.dispose();
      return null;
    }
    group.position.copy(at);
    group.quaternion.copy(q);
    this.scene.add(group);
    const it = this.add({ kind: 'part', group, own, prop }, at, q, shapes, { mass, bounce: 0.3 });
    it.body.setLinvel(vel, true);
    it.body.setAngvel(spin, true);
    return it;
  }
  // room for one more? If not, the oldest loose part that nobody sees goes
  room() {
    if (this.items.length < this.cap) return true;
    const old = this.items.find((k) => k.kind === 'part' && !this.seen(k));
    if (old) this.remove(old);
    return !!old;
  }
  seen(it) {
    return !this.ctx || this.ctx.inView(it.x, it.z) || Math.hypot(it.x - this.ctx.cam.x, it.z - this.ctx.cam.z) < 12;
  }

  // ------------------------------------------------------------------ cars
  can(o) {
    return this.ready && !o.net && !o.show && !o.tough && !o.hidden && (o.state === 'parked' || o.state === 'traffic' || o.state === 'police' || o.state === 'wreck');
  }
  // from now on the engine moves this car
  take(o) {
    if (o.phys) return o.phys;
    if (!this.can(o) || (this.items.length >= this.cap && !this.room())) return null;
    const m = o.m, top = m.cabin[1][1], sill = 0.22, belt = m.cabin[0][1], mass = massOf(o);
    const h = o.h, v = o.state === 'parked' || o.state === 'wreck' ? 0 : o.v;
    const q = o.pq ? o.pq.clone() : new THREE.Quaternion().setFromEuler(_e.set(o.pitch || 0, h, o.roll || 0));
    const shapes = [
      { x: m.W * 0.96, y: belt - sill, z: m.L * 0.97, at: { x: 0, y: (belt + sill) / 2, z: 0 }, share: 8 },
      { x: m.W * 0.72, y: top - belt, z: Math.abs(m.cabin[1][0] - m.cabin[2][0]) + 0.5, at: { x: 0, y: (top + belt) / 2, z: (m.cabin[1][0] + m.cabin[2][0]) / 2 }, share: 1 },
      // (the wheels: as wide as the car, so that it stands on them)
      { x: m.W * 0.9, y: 0.3, z: m.wheelR * 1.4, at: { x: 0, y: 0.15, z: m.zA }, share: 1.5 },
      { x: m.W * 0.9, y: 0.3, z: m.wheelR * 1.4, at: { x: 0, y: 0.15, z: m.zB }, share: 1.5 },
    ];
    const was = o.state;
    if (was === 'traffic') {
      this.cars.setPath(o, null);
      o.state = o.police ? 'police' : 'parked';
      if (!o.police) o.fromTraffic = true;
    }
    this.drop(o);
    const it = this.add({ kind: 'car', car: o, driver: was === 'traffic' && !o.police }, { x: o.x, y: o.y + (o.lift || 0), z: o.z }, q, shapes, { mass, heavy: true, friction: 0.42, bounce: 0.12, damp: 0.5 });
    it.body.setLinvel({ x: Math.sin(h) * v, y: 0, z: Math.cos(h) * v }, true);
    Object.assign(o, { phys: it, pq: q, v: 0, tipped: false, air: false, bump: 0, lift: 0, blastT: undefined, dirty: true });
    return it;
  }
  // hit hard by something: see strike(). Gives back the speed it lost, or null if this car can't be knocked about
  car(o, hit) {
    const it = this.take(o);
    if (!it) return null;
    if (hit.up === undefined) hit.up = 0.04 + Math.min(0.09, hit.v * 0.003);
    const loss = this.strike(it, hit);
    if (o.state === 'parked' && !o.alarmT && Math.random() < 0.5) o.alarmT = 6;
    this.bits(o, hit);
    if (hit.v > 12) this.cars.damage(o, (hit.v - 12) * 1.6);
    return loss;
  }
  // glass, a mirror, the bumper, the taxi sign, and when it is very hard a wheel
  bits(o, hit) {
    const v = hit.v, y = hit.y + 0.2;
    if (this.fx) {
      for (let i = 0; i < Math.min(14, v * 0.7); i++) this.fx.spark(hit.x, y, hit.z, hit.dx * v * 0.3 + R01(-3, 3), R01(1, 4), hit.dz * v * 0.3 + R01(-3, 3), R01(0.15, 0.4), 0.018, 3, 2.1, 0.8, -12);
      for (let i = 0; i < Math.min(9, v * 0.5); i++) this.fx.bit(hit.x, y, hit.z, hit.dx * v * 0.35 + R01(-3, 3), R01(1, 4.5), hit.dz * v * 0.35 + R01(-3, 3), R01(0.02, 0.05), i % 3 ? 0xbfd6de : 0x1a1c1f, R01(3, 6));
    }
    if (v < 9) return;
    const q = o.pq, to = (x, yy, z) => _v.set(x, yy, z).applyQuaternion(q).add(_v2.set(o.x, o.y, o.z)).clone();
    const fly = (k) => ({ x: hit.dx * v * k + R01(-1.5, 1.5), y: R01(1.5, 3.5) + v * 0.06, z: hit.dz * v * k + R01(-1.5, 1.5) }), spin = () => ({ x: R01(-9, 9), y: R01(-9, 9), z: R01(-9, 9) });
    const local = _v.set(hit.x - o.x, 0, hit.z - o.z).applyQuaternion(_q.copy(q).invert()), lx = local.x, lz = local.z;
    const solid = (sx, sy, sz, color) => {
      const g = new THREE.BoxGeometry(sx, sy, sz), mat = color ? this.painted(color) : this.black || (this.black = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.55 })), M = new THREE.Mesh(g, mat);
      M.castShadow = true;
      return [new THREE.Group().add(M), [{ x: sx, y: sy, z: sz, at: { x: 0, y: 0, z: 0 } }], [g]];
    };
    // the bumper at the end that was hit, or the mirror on that side
    if (Math.abs(lz) > o.m.L * 0.3) {
      const [g, s, own] = solid(o.m.W * 0.8, 0.13, 0.07);
      this.piece(g, to(0, 0.42, Math.sign(lz) * (o.m.L / 2 + 0.1)), q, s, 7, fly(0.5), spin(), own);
    } else {
      const [g, s, own] = solid(0.12, 0.15, 0.2, o.tint);
      this.piece(g, to(Math.sign(lx || 1) * (o.m.W / 2 + 0.15), 1, o.m.cabin[0][0] - 0.25), q, s, 1.5, fly(0.6), spin(), own);
    }
    if (o.taxiSlot !== undefined && !o.noSign) {
      o.noSign = true;
      const T = this.cars.taxiSigns, g = new THREE.Group().add(new THREE.Mesh(T.geometry, T.material));
      this.piece(g, to(0, o.m.cabin[1][1] + 0.05, -0.2), q, [{ x: 0.64, y: 0.22, z: 0.24, at: { x: 0, y: 0.11, z: 0 } }], 2, fly(0.45), spin());
    }
    if (v > 21 && !(o.lost > 0)) {
      // the wheel nearest to the blow
      const i = (lz > 0 ? 0 : 2) + (lx < 0 ? 0 : 1), r = o.m.wheelR;
      o.lost = 1 << i;
      const ws = this.cars.wheels[o.m.rim], M = new THREE.Mesh(ws[0].mesh.geometry, ws[0].mesh.material), s = r / 0.34;
      M.scale.set(1, s, s);
      M.castShadow = true;
      this.piece(new THREE.Group().add(M), to((i % 2 ? 1 : -1) * (o.m.track + 0.25), r, i < 2 ? o.m.zA : o.m.zB), q, [{ h: 0.2, r, at: { x: 0, y: 0, z: 0 }, q: new THREE.Quaternion().setFromAxisAngle(_v.set(0, 0, 1), Math.PI / 2) }], WHEEL, fly(0.7), { x: R01(-20, 20), y: R01(-3, 3), z: R01(-3, 3) });
    }
  }
  painted(c) {
    const k = c.getHexString();
    this.paints = this.paints || new Map();
    if (!this.paints.has(k)) this.paints.set(k, new THREE.MeshStandardMaterial({ color: new THREE.Color(Math.min(1, c.r % 2), Math.min(1, c.g), Math.min(1, c.b)), roughness: 0.35, metalness: 0.2 }));
    return this.paints.get(k);
  }
  // back to an ordinary car (or off the map, or repaired)
  free(o) {
    if (o.phys) this.remove(o.phys);
    o.phys = null;
  }
  rest(it) {
    const o = it.car, q = o.pq, up = _v.set(0, 1, 0).applyQuaternion(q).y;
    this.free(o);
    o.knocked = true;
    if (up > 0.8) {
      _v.set(0, 0, 1).applyQuaternion(q);
      Object.assign(o, { h: Math.atan2(_v.x, _v.z), pitch: 0, roll: 0, pq: null, v: 0, steer: 0, dirty: true });
      o.y = groundHeight(o.x, o.z, o.y);
    } else {
      o.tipped = true;
      if (o.police && o.cop && o.state === 'police') Object.assign(o, { state: 'wreck', siren: false, wreckT: 10 }); // (its crew goes on on foot: police.js)
    }
    if (this.onRest) this.onRest(o, it.driver);
  }

  // ------------------------------------------------------------------ an explosion: everything loose is thrown out and up
  blast(x, y, z, r) {
    if (!this.ready) return;
    const push = (it, k) => {
      const dx = it.x - x, dz = it.z - z, d = Math.hypot(dx, dz) || 1, v = k * (1 - Math.min(1, d / r)) + 0.5;
      // (underneath, on the side that faces the blast: that turns it over)
      this.kick(it, { x: (dx / d) * v * it.mass * 0.7, y: v * it.mass * 0.75, z: (dz / d) * v * it.mass * 0.7 }, { x: it.x - (dx / d) * 0.7, y: it.y, z: it.z - (dz / d) * 0.7 });
    };
    const had = this.items.filter((it) => it.t > 0.1 && Math.hypot(it.x - x, it.z - z) < r && Math.abs(it.y - y) < 8);
    for (const it of had) push(it, it.kind === 'car' ? 8 : 11);
    for (const o of this.cars.cars) {
      if (o.phys || !this.can(o) || Math.hypot(o.x - x, o.z - z) > r * 0.7 || Math.abs(o.y - y) > 5) continue;
      const it = this.take(o);
      if (it) push(it, 8);
    }
  }
  // the car itself blows up: up in the air, turning
  boom(o) {
    const it = this.take(o);
    if (!it) return false;
    const a = Math.random() * 6.28, m = it.mass;
    this.kick(it, { x: R01(-1, 1) * m, y: m * 7.5, z: R01(-1, 1) * m }, { x: o.x + Math.cos(a) * 0.42, y: o.y, z: o.z + Math.sin(a) * 0.7 });
    it.t = 0;
    return true;
  }

  // ------------------------------------------------------------------ every frame
  // cars that drive themselves, and you, are in the way too
  driver(c, want, dt) {
    const A = this.A;
    let b = this.drivers.get(c);
    if (b && want && b.is !== c.state) this.drop(c), (b = null);
    if (!want) {
      if (b) this.drop(c);
      return;
    }
    const foot = !c.m, hy = foot ? 0.85 : c.m.cabin[1][1] / 2, y = c.y + hy + (foot ? 0.1 : 0.12), p = { x: c.x, y, z: c.z };
    if (!b) {
      b = this.world.createRigidBody(A.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z));
      this.world.createCollider((foot ? A.ColliderDesc.capsule(0.55, 0.3) : A.ColliderDesc.cuboid(c.m.W * 0.47, hy, c.m.L * 0.48)).setFriction(0.3).setCollisionGroups(foot ? G.foot : c.state === 'player' || c.state === 'police' || c.state === 'mission' ? G.mine : G.driver), b);
      b.is = c.state;
      this.drivers.set(c, b);
    }
    const t = b.translation(), q = !foot && c.pq ? c.pq : _q.setFromAxisAngle(UP, c.h || 0);
    if (Math.hypot(t.x - p.x, t.z - p.z) > 80 * dt + 1) {
      b.setTranslation(p, true);
      b.setRotation(q, true);
    }
    b.setNextKinematicTranslation(p);
    b.setNextKinematicRotation(q);
  }
  drop(c) {
    const b = this.drivers.get(c);
    if (b) this.world.removeRigidBody(b);
    this.drivers.delete(c);
  }
  // ctx: {cam, inView, player (on foot, or null), playerCar}
  update(dt, ctx) {
    this.ctx = ctx;
    this.threats.length = 0;
    if (!this.ready || !this.items.length) {
      if (this.squares && this.squares.size) this.clear();
      return;
    }
    if (dt <= 0) return;
    this.frame = (this.frame || 0) + 1;
    this.clangT -= dt;
    const awake = [];
    for (const it of this.items) {
      it.t += dt;
      // (nothing rolls for ever)
      if (!it.slow && it.t > 2.5) {
        it.slow = true;
        it.body.setAngularDamping(1.6);
        it.body.setLinearDamping(0.5);
      }
      if (!it.body.isSleeping()) awake.push(it);
    }
    // the world round what moves
    for (const it of this.items) this.ground(it.x, it.y, it.z, it.sp > 1 ? 8 + it.sp * 0.2 : 4);
    for (const [k, s] of this.squares)
      if (s.used < this.frame - 30) {
        for (const c of s.list) this.world.removeCollider(c, false);
        for (const c of s.posts) this.posts.delete(c);
        this.squares.delete(k);
      }
    const close = (c, r) => awake.some((it) => Math.abs(it.x - c.x) < r && Math.abs(it.z - c.z) < r);
    for (const c of this.cars.cars) {
      const mine = c === ctx.playerCar;
      this.driver(c, !c.hidden && !c.phys && (mine ? this.items.some((it) => Math.abs(it.x - c.x) < 14 && Math.abs(it.z - c.z) < 14) : close(c, 12)), dt);
    }
    if (ctx.player) this.driver(ctx.player, this.items.some((it) => Math.abs(it.x - ctx.player.x) < 4 && Math.abs(it.z - ctx.player.z) < 4), dt);
    else if (this.me) this.drop(this.me);
    this.me = ctx.player;

    const n = clamp(Math.ceil(dt * 60 - 0.2), 1, 4);
    this.world.timestep = Math.min(dt, 0.1) / n;
    for (let i = 0; i < n; i++) this.world.step();

    for (const it of awake) this.sync(it, ctx);
    this.tidy(ctx);
  }
  sync(it, ctx) {
    const o = it.car, b = it.body, p = b.translation(), q = b.rotation(), v = b.linvel(), w = b.angvel();
    const g = groundHeight(p.x, p.z, p.y + 1);
    // (fell through the ground, or was squeezed out of a wall at a mad speed)
    if (p.y < g - 2.5 || !(Math.abs(p.x) < 1e5)) b.setTranslation({ x: it.x, y: groundHeight(it.x, it.z, it.y) + 0.3, z: it.z }, true), b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    const sp = Math.hypot(v.x, v.y, v.z), k = Math.min(1, 32 / sp);
    const rise = o ? 7.6 : 11;
    if (k < 1 || v.y > rise) b.setLinvel({ x: v.x * k, y: Math.min(rise, v.y * k), z: v.z * k }, true);
    const turn = Math.hypot(w.x, w.y, w.z), most = o ? 7 : it.mass > 100 ? 6 : 25;
    if (turn > most) b.setAngvel({ x: (w.x / turn) * most, y: (w.y / turn) * most, z: (w.z / turn) * most }, true);
    if (it.vy < -2.6 && v.y > it.vy * 0.4) this.landed(it, -it.vy, ctx);
    Object.assign(it, { x: p.x, y: p.y, z: p.z, sp, vy: v.y });
    if (o) {
      o.pq.set(q.x, q.y, q.z, q.w);
      _v.set(0, 0, 1).applyQuaternion(o.pq);
      Object.assign(o, { x: p.x, y: p.y, z: p.z, h: Math.atan2(_v.x, _v.z), v: 0, dirty: true });
      o.wheelRot += ((v.x * _v.x + v.z * _v.z) * this.world.timestep * 1.5) / o.m.wheelR;
    } else {
      it.group.position.set(p.x, p.y, p.z);
      it.group.quaternion.set(q.x, q.y, q.z, q.w);
    }
    if (sp > 2.2 && p.y < g + 3) this.threats.push({ x: p.x, z: p.z, y: g, vx: v.x, vz: v.z, v: Math.hypot(v.x, v.z), r: o ? o.m.L * 0.5 : it.mass > 100 ? 1.6 : 0.6 });
    // it hits others on its way
    if (sp > 4 && it.mass > 20) this.chain(it, p, v, sp, g);
    if (o && it.t > 0.6) {
      // wedged up in the air between a pole and a wall: the pole lets go
      it.high = p.y > g + 2 && sp < 1.2 ? (it.high || 0) + 1 : 0;
      if (it.high > 20) {
        for (let i = 0; i < b.numColliders(); i++) b.collider(i).setCollisionGroups(G.loose);
        b.applyImpulse({ x: R01(-2, 2) * it.mass, y: 0, z: R01(-2, 2) * it.mass }, true);
        it.high = 0;
      }
      it.still = sp < 0.3 && Math.hypot(w.x, w.y, w.z) < 0.35 ? (it.still || 0) + 1 : 0;
      if ((it.still > 12 || b.isSleeping() || (it.t > 14 && sp < 1.5)) && (p.y < g + 2.4 || it.t > 20)) this.rest(it);
    }
  }
  chain(it, p, v, sp, g) {
    const h = Math.hypot(v.x, v.z) || 1, dx = v.x / h, dz = v.z / h, r = it.car ? it.car.m.W * 0.55 : 0.5;
    if (h < 4 || p.y > g + 2.2) return;
    for (const c of this.city.near(p.x + dx * r, p.z + dz * r, r + 1, this._c || (this._c = []), this.city.cgrid)) {
      if (!c.prop || c.prop.down || Math.hypot(c.x - p.x - dx * r, c.z - p.z - dz * r) > r + c.r + 0.35 || c.h < p.y) continue;
      if (this.topple && this.topple.ram(c.prop, { v: h, fx: dx, fz: dz, m: it.mass }, { x: p.x, z: p.z })) return;
    }
    if (it.mass < 400) return;
    for (const o of this.cars.cars) {
      if (o.phys || o === it.car || !this.can(o) || Math.abs(o.x - p.x) > 5 || Math.abs(o.z - p.z) > 5 || Math.abs(o.y - p.y) > 1.6) continue;
      const ox = o.x - p.x, oz = o.z - p.z, d = Math.hypot(ox, oz) || 1, into = (v.x * ox + v.z * oz) / d;
      if (into < HARD - 1.5 || d > (it.car ? it.car.len : 3) * 0.5 + o.len * 0.5 - 0.5) continue;
      this.car(o, { v: into, dx: ox / d, dz: oz / d, x: p.x + ox * 0.55, y: o.y + 0.5, z: p.z + oz * 0.55, m: it.mass });
      return;
    }
  }
  landed(it, hard, ctx) {
    const d = Math.hypot(it.x - ctx.cam.x, it.z - ctx.cam.z);
    if (this.fx && d < 90 && hard > 3) for (let k = 0; k < (it.car ? 4 : 2); k++) this.fx.puff(it.x + R01(-1, 1), it.y + 0.15, it.z + R01(-1, 1), R01(-0.8, 0.8), 0.6, R01(-0.8, 0.8), 1.2, 0.3, 0.72, 4, 0, 2, 0.5);
    if (this.clangT > 0 || !this.sound) return;
    this.clangT = 0.12;
    this.sound.clang(d, clamp((it.mass / 200) * (hard / 6), 0.12, 1));
  }
  // what came off is swept away as soon as nobody sees it (street furniture is put back by topple.js)
  tidy(ctx) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.kind !== 'part' || (it.prop && it.prop.down) || it.t < 8) continue;
      const d = Math.hypot(it.x - ctx.cam.x, it.z - ctx.cam.z);
      if ((d > 18 && !ctx.inView(it.x, it.z)) || d > 150) this.remove(it);
    }
  }
  clear() {
    for (const s of this.squares.values()) for (const c of s.list) this.world.removeCollider(c, false);
    this.squares.clear();
    this.posts.clear();
    for (const c of [...this.drivers.keys()]) this.drop(c);
  }
}

// the size of what is in a group, without the turn it stands in
function box(group) {
  const b = new THREE.Box3();
  for (const m of group.children) {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    b.union(m.geometry.boundingBox);
  }
  return b;
}
export { CHAIR, box };
