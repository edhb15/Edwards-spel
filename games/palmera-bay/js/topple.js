// Street furniture that falls over: street lamps, traffic lights, hydrants, bins, benches and cafe tables topple
// when they are shot, caught in a blast or rammed by a car. The physics engine moves them (physics.js); until it is
// loaded the posts tip over by themselves, and the benches and tables stand where they are. A broken hydrant gushes water. Some time later,
// once nobody is around to see it, the town puts them back up.
import * as THREE from '../lib/three.min.js';
import { clamp } from './util.js';
import { PROP, CHAIR, box, massOf } from './physics.js';
import { cafeSetGeometry } from './props.js';

// how much it takes to bring one down, and how it is hit by bullets: radius and height of the post
const HP = { lamp: 60, signal: 60, hydrant: 30, bin: 12 };
const POST = { lamp: [0.2, 7.9], signal: [0.24, 6.3], hydrant: [0.24, 0.75], bin: [0.34, 1.03] };
// where it lies when it is down: the angle it falls through, and how fast it gets there
const REST = { lamp: Math.PI / 2 - 0.02, signal: Math.PI / 2 - 0.03, hydrant: 1.35, bin: Math.PI / 2 };
const PULL = { lamp: 2.2, signal: 2.6, hydrant: 14, bin: 16 };
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _ax = new THREE.Vector3();

export class Topple {
  constructor(scene, city, fx) {
    this.scene = scene;
    this.city = city;
    this.fx = fx;
    this.props = city.props;
    this.soft = []; // benches and cafe tables
    this.down = []; // the ones lying in the street
    this.broken = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.4 }); // dead lamps and signal lenses
    this.sets = new Map(); // the pieces of a cafe set, per colour
    this.sound = null;
    this.onFall = null; // (prop, why) => {}
  }

  // the physics engine, and the benches and cafe tables that it can move too
  link(phys, people, player) {
    Object.assign(this, { phys, people, player });
    phys.topple = this;
    const C = this.city, seats = new Map(), key = (x, z) => Math.floor(x / 2) + ',' + Math.floor(z / 2);
    for (const s of C.benches) {
      if (s.lie || s.stool || s.indoor) continue;
      if (!seats.has(key(s.x, s.z))) seats.set(key(s.x, s.z), []);
      seats.get(key(s.x, s.z)).push(s);
    }
    for (const R of C.regions.values())
      for (const kind of ['bench', 'cafe'])
        for (const it of (R.inst && R.inst[kind].list) || []) {
          if (!it.refs) continue;
          const c = C.near(it.x, it.z, 0.5, [], C.cgrid).find((k) => !k.prop && Math.hypot(k.x - it.x, k.z - it.z) < 0.45 && Math.abs(k.r - (kind === 'bench' ? 0.55 : 0.85)) < 0.02);
          if (!c) continue;
          const mine = [];
          for (const i of [-2, 0, 2]) for (const j of [-2, 0, 2]) for (const s of seats.get(key(it.x + i, it.z + j)) || []) if (Math.hypot(s.x - it.x, s.z - it.z) < 1) mine.push(s);
          c.prop = { kind, it, c, x: it.x, y: it.y, z: it.z, rot: it.rotY, down: false, gushT: 0, seats: mine };
          this.soft.push(c.prop);
        }
  }

  // a bullet: the first prop along the ray, as {t, kind: 'prop', obj, nx, ny, nz}
  cast(o, d, max) {
    let best = null, bt = max;
    const a = d.x * d.x + d.z * d.z;
    for (const p of this.props) {
      if (p.down) continue;
      const [r, H] = POST[p.kind];
      const ox = o.x - p.x, oz = o.z - p.z;
      // quick reject: too far along or to the side of the ray
      const along = -(ox * d.x + oz * d.z);
      if (along < -2 || along > bt + 2) continue;
      if (a > 1e-9) {
        const b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - r * r;
        const disc = b * b - 4 * a * c;
        if (disc >= 0) {
          const t = Math.max(0, (-b - Math.sqrt(disc)) / (2 * a));
          const y = o.y + d.y * t;
          if (t < bt && y > p.y && y < p.y + H) {
            bt = t;
            best = p;
            continue;
          }
        }
      }
      // the arm and the lights at the end of it
      if (p.kind === 'lamp' || p.kind === 'signal') {
        const L = p.kind === 'lamp' ? 1.95 : 6.3, hy = p.y + (p.kind === 'lamp' ? 7.6 : 5.75), hr = p.kind === 'lamp' ? 0.45 : 0.75;
        for (const f of p.kind === 'lamp' ? [1] : [0.35, 0.65, 1]) {
          const hx = p.x + Math.cos(p.rot) * L * f, hz = p.z - Math.sin(p.rot) * L * f;
          const t = sphere(o, d, hx, hy, hz, f < 1 ? 0.3 : hr, bt);
          if (t !== null) {
            bt = t;
            best = p;
          }
        }
      }
    }
    return best ? { t: bt, kind: 'prop', obj: best, nx: -d.x, ny: -d.y, nz: -d.z } : null;
  }

  // shot: damage it; enough and over it goes, away from the shooter
  hit(p, dx, dz, dmg) {
    if (p.down) return;
    p.hp = (p.hp ?? HP[p.kind]) - dmg;
    if (p.hp <= 0) this.fall(p, dx, dz, 0.5, 'shot');
  }
  // a blast knocks over everything close enough, away from the middle
  blast(x, y, z, r) {
    if (this.phys) this.phys.blast(x, y, z, r);
    for (const p of this.props) {
      if (p.down || Math.abs(p.y - y) > 8) continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d > r) continue;
      if (d > r * 0.75 && p.kind !== 'bin' && p.kind !== 'hydrant' && Math.random() < 0.5) continue;
      this.fall(p, dx / (d || 1), dz / (d || 1), 0.8 + (1 - d / r) * 2.2, 'blast');
    }
    if (!this.phys || !this.phys.ready) return;
    for (const p of this.soft) {
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (!p.down && d < r * 0.8 && Math.abs(p.y - y) < 6) this.fall(p, dx / (d || 1), dz / (d || 1), 0.8 + (1 - d / r) * 2.2, 'blast');
    }
  }
  // a car drove into it (speed in m/s): true if it went over (the car keeps going)
  // ram: {v, fx, fz, car or m (its weight)}; pos: the middle of the part of the car that touches it
  ram(p, ram, pos) {
    const speed = ram.v, on = this.phys && this.phys.ready, light = p.kind === 'bin' || p.kind === 'bench' || p.kind === 'cafe';
    if (p.down || speed < (on && light ? 1 : 6) || (!on && !POST[p.kind])) return false;
    if (!on) {
      this.fall(p, ram.fx, ram.fz, 0.4 + speed * 0.09, 'car');
      return true;
    }
    // where it was hit: off the middle it starts to spin; the way: mostly where the car was going, partly off its side
    let nx = p.x - pos.x, nz = p.z - pos.z;
    const d = Math.hypot(nx, nz) || 1, side = clamp(-nx * ram.fz + nz * ram.fx, -0.75, 0.75), wide = p.kind === 'bench' ? 0.9 : p.kind === 'cafe' ? 0.5 : 0.25;
    nx /= d;
    nz /= d;
    let dx = ram.fx * 0.75 + nx * 0.25, dz = ram.fz * 0.75 + nz * 0.25;
    const l = Math.hypot(dx, dz) || 1, hit = { v: speed * clamp(nx * ram.fx + nz * ram.fz, 0.4, 1), dx: (dx /= l), dz: (dz /= l), m: ram.m || (ram.car ? massOf(ram.car) : 1400), soft: speed < 6 };
    Object.assign(hit, { x: p.x - dx * 0.15 + ram.fz * side * wide, y: p.y + Math.min(0.45, p.kind === 'bench' ? 0.25 : 0.45), z: p.z - dz * 0.15 - ram.fx * side * wide });
    const loss = this.fall(p, dx, dz, 1, speed < 6 ? 'nudge' : ram.car ? 'car' : 'chain', hit);
    if (loss === false) return false;
    this.city.ramLoss = Math.max(this.city.ramLoss || 0, loss || 0);
    return true;
  }

  // (with the engine: gives back how much speed it cost whoever hit it)
  fall(p, dx, dz, kick, why, hit) {
    if (p.down) return false;
    const C = this.city, on = this.phys && this.phys.ready && this.phys.room();
    if (!on && !POST[p.kind]) return false;
    if (p.seats) {
      // nobody sits on it any more (not if it is you who sits there)
      const you = this.player();
      if (you && you.seat && p.seats.includes(you.seat)) return false;
      for (const n of this.people.active) if (n.seat && p.seats.includes(n.seat)) this.people.leap(n, -dz * 5, dx * 5, 0.4, p.x, p.z);
      for (const s of p.seats) if (C.benches.includes(s)) C.benches.splice(C.benches.indexOf(s), 1);
    }
    const len = Math.hypot(dx, dz) || 1;
    p.down = true;
    p.dir = [dx / len, dz / len];
    p.ang = 0;
    p.w = kick;
    p.lieT = 0;
    p.settled = false;
    // a moving copy at the foot of the post, made of the same pieces as the instances it hides
    const g = new THREE.Group();
    g.position.set(p.x, p.y, p.z);
    _inv.makeTranslation(-p.x, -p.y, -p.z);
    p.saved = [];
    const refs = p.it.refs || [], off = [];
    for (let i = 0; i < refs.length; i += 2) {
      const im = refs[i], k = refs[i + 1];
      im.getMatrixAt(k, _m);
      p.saved.push(im, k, _m.clone());
      const dead = im.material === C.mats.lens;
      const mesh = new THREE.Mesh(im.geometry, dead ? this.broken : im.material);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.multiplyMatrices(_inv, _m);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // (a cafe table and its chairs, and the glass of a street lamp, are loose pieces)
      if (on && p.kind === 'cafe') {
        const col = p.it.tint || '#ffffff', made = this.sets.get(col) || this.sets.set(col, ['t', -1, 1].map((s) => cafeSetGeometry(col, false, s))).get(col);
        mesh.geometry = made[0];
        for (const s of [1, 2]) {
          const ch = mesh.clone();
          ch.matrixAutoUpdate = false;
          ch.geometry = made[s];
          off.push(ch);
        }
        g.add(mesh);
      } else if (on && dead) off.push(mesh);
      else g.add(mesh);
      im.setMatrixAt(k, HIDE);
      im.instanceMatrix.needsUpdate = true;
    }
    // the traffic light's lenses go with it (dark), and the street light's pool of light goes out
    if (p.sig !== undefined && C.lensInst) {
      for (let li = 0; li < 3; li++) {
        const k = p.sig * 3 + li;
        C.lensInst.getMatrixAt(k, _m);
        p.saved.push(C.lensInst, k, _m.clone());
        const mesh = new THREE.Mesh(C.lensInst.geometry, this.broken);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.multiplyMatrices(_inv, _m);
        g.add(mesh);
        C.lensInst.setMatrixAt(k, HIDE);
      }
      C.lensInst.instanceMatrix.needsUpdate = true;
      C.signals[p.sig].down = true;
    }
    if (p.light !== undefined && C.poolInst) {
      C.poolInst.getMatrixAt(p.light, _m);
      p.saved.push(C.poolInst, p.light, _m.clone());
      C.poolInst.setMatrixAt(p.light, HIDE);
      C.poolInst.instanceMatrix.needsUpdate = true;
    }
    this.scene.add(g);
    p.group = g;
    if (p.c) C.cellCircle(p.c, false);
    let loss = 0;
    if (on) {
      if (p.c) this.phys.unpost(p.c);
      const M = PROP[p.kind], v = why === 'blast' ? 2 + kick * 3 : 2.2;
      // a shot hits it high up, a blast from underneath
      hit = hit || { v, dx, dz, m: M * 3, x: p.x - dx * 0.2, y: p.y + (why === 'blast' ? 0.05 : Math.min(1.3, (POST[p.kind] || [0, 0.8])[1] * 0.8)), z: p.z - dz * 0.2, up: why === 'blast' ? 0.9 : 0.02 };
      const made = this.phys.prop(p, g, hit);
      p.rb = made.it;
      loss = made.loss;
      p.bits = off.map((m) => {
        const b = box({ children: [m] }), s = b.getSize(new THREE.Vector3()), q = new THREE.Quaternion().setFromAxisAngle(_ax.set(0, 1, 0), p.rot), k = 0.25 + Math.random() * 0.5;
        const at = b.getCenter(new THREE.Vector3()).applyQuaternion(q);
        return this.phys.piece(new THREE.Group().add(m), new THREE.Vector3(p.x, p.y, p.z), { x: 0, y: 0, z: 0, w: 1 }, [{ x: s.x, y: s.y, z: s.z, at, q }], p.kind === 'cafe' ? CHAIR : 3,
          { x: hit.dx * hit.v * k, y: hit.v * 0.15 + (why === 'blast' ? 3 : 0), z: hit.dz * hit.v * k }, { x: (Math.random() - 0.5) * hit.v, y: (Math.random() - 0.5) * hit.v, z: (Math.random() - 0.5) * hit.v }, null, p);
      });
    }
    if (p.kind === 'hydrant') {
      p.gushT = 28;
      if (this.fx) this.fx.impact(p.x, p.y + 0.4, p.z, 0, 1, 0, 'water');
    }
    this.down.push(p);
    if (this.onFall) this.onFall(p, why);
    return loss;
  }

  // stand it back up, as good as new
  restore(p) {
    const C = this.city;
    for (let i = 0; i < p.saved.length; i += 3) {
      const im = p.saved[i];
      im.setMatrixAt(p.saved[i + 1], p.saved[i + 2]);
      im.instanceMatrix.needsUpdate = true;
    }
    if (p.sig !== undefined) C.signals[p.sig].down = false;
    if (p.c) C.cellCircle(p.c, true);
    this.scene.remove(p.group);
    if (p.rb) this.phys.remove(p.rb);
    for (const b of p.bits || []) if (b) this.phys.remove(b);
    if (p.seats) Array.prototype.push.apply(C.benches, p.seats);
    p.rb = p.bits = null;
    Object.assign(p, { down: false, group: null, saved: null, hp: HP[p.kind], gushT: 0 });
  }

  update(dt, cam, inView) {
    for (let i = this.down.length - 1; i >= 0; i--) {
      const p = this.down[i];
      if (p.rb) {
        // (the engine has it)
        p.lieT += dt;
        if (!p.settled && (p.rb.body.isSleeping() || p.lieT > 12)) p.settled = true;
      } else if (!p.settled) {
        // an upended pendulum: slow to start, fast at the end, a small bounce
        p.w += PULL[p.kind] * Math.sin(p.ang + 0.06) * dt;
        p.ang += p.w * dt;
        const rest = REST[p.kind];
        if (p.ang >= rest) {
          p.ang = rest;
          const hard = p.w;
          if (hard > 1.4) {
            p.w = -hard * 0.22;
            this.landed(p, hard, cam);
          } else {
            p.w = 0;
            p.settled = true;
          }
        }
        this.pose(p);
      } else p.lieT += dt;
      if (p.gushT > 0) {
        p.gushT -= dt;
        if (this.fx && Math.hypot(p.x - cam.x, p.z - cam.z) < 120) this.fx.gush(p.x, p.y + 0.15, p.z, dt, clamp(p.gushT / 6, 0.3, 1));
      }
      // put back once it has lain there a while and the camera is far away
      if (p.settled && p.lieT > 45 && p.gushT <= 0 && Math.hypot(p.x - cam.x, p.z - cam.z) > 110 && !(inView && (inView(p.x, p.z) || (p.rb && inView(p.rb.x, p.rb.z))) && Math.hypot(p.x - cam.x, p.z - cam.z) < 260)) {
        this.restore(p);
        this.down.splice(i, 1);
      }
    }
  }
  pose(p) {
    const [fx, fz] = p.dir;
    // tip over about the horizontal axis across the direction of the fall
    _ax.set(fz, 0, -fx);
    p.group.quaternion.setFromAxisAngle(_ax, p.ang);
    // round things roll onto their side rather than through the street
    p.group.position.y = p.y + Math.sin(p.ang) * POST[p.kind][0] * (p.kind === 'bin' || p.kind === 'hydrant' ? 1 : 0.6);
  }
  landed(p, hard, cam) {
    const [fx, fz] = p.dir;
    const L = POST[p.kind][1];
    const dist = Math.hypot(p.x - cam.x, p.z - cam.z);
    if (this.sound) this.sound.clang(dist, p.kind === 'lamp' || p.kind === 'signal' ? 1 : 0.5);
    if (!this.fx) return;
    // dust and sparks where it hits the street
    for (let k = 1; k <= 3; k++) {
      const f = (k / 3) * 0.9;
      this.fx.puff(p.x + fx * L * f, p.y + 0.2, p.z + fz * L * f, fx * 0.4, 0.6, fz * 0.4, 1.4, 0.35, 0.72, 4, 0, 2, 0.55);
    }
    if (p.kind === 'lamp' || p.kind === 'signal')
      for (let k = 0; k < 8; k++) this.fx.spark(p.x + fx * L * 0.95, p.y + 0.3, p.z + fz * L * 0.95, (Math.random() - 0.5) * 5, 2 + Math.random() * 3, (Math.random() - 0.5) * 5, 0.3, 0.018, 3, 2.2, 0.9, -12);
  }
}

// ray (o, unit d) against a sphere: distance or null
function sphere(o, d, x, y, z, r, max) {
  const cx = x - o.x, cy = y - o.y, cz = z - o.z;
  const tc = cx * d.x + cy * d.y + cz * d.z;
  if (tc < 0) return null;
  const d2 = cx * cx + cy * cy + cz * cz - tc * tc;
  if (d2 > r * r) return null;
  const t = tc - Math.sqrt(r * r - d2);
  return t >= 0 && t < max ? t : null;
}
