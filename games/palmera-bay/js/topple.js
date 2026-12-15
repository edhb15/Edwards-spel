// Street furniture that falls over: street lamps, traffic lights, hydrants and bins topple when they
// are shot, caught in a blast or rammed by a car. A broken hydrant gushes water. Some time later,
// once nobody is around to see it, the town puts them back up.
import * as THREE from '../lib/three.min.js';
import { clamp } from './util.js';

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
    this.down = []; // the ones lying in the street
    this.broken = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.4 }); // dead lamps and signal lenses
    this.sound = null;
    this.onFall = null; // (prop, why) => {}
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
    for (const p of this.props) {
      if (p.down || Math.abs(p.y - y) > 8) continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d > r) continue;
      if (d > r * 0.75 && p.kind !== 'bin' && p.kind !== 'hydrant' && Math.random() < 0.5) continue;
      this.fall(p, dx / (d || 1), dz / (d || 1), 0.8 + (1 - d / r) * 2.2, 'blast');
    }
  }
  // a car drove into it (speed in m/s): true if it went over (the car keeps going)
  ram(p, speed, dx, dz) {
    if (p.down || speed < 6) return false;
    this.fall(p, dx, dz, 0.4 + speed * 0.09, 'car');
    return true;
  }

  fall(p, dx, dz, kick, why) {
    if (p.down) return;
    const C = this.city;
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
    const refs = p.it.refs || [];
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
      g.add(mesh);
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
    if (p.kind === 'hydrant') {
      p.gushT = 28;
      if (this.fx) this.fx.impact(p.x, p.y + 0.4, p.z, 0, 1, 0, 'water');
    }
    this.down.push(p);
    if (this.onFall) this.onFall(p, why);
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
    Object.assign(p, { down: false, group: null, saved: null, hp: HP[p.kind], gushT: 0 });
  }

  update(dt, cam) {
    for (let i = this.down.length - 1; i >= 0; i--) {
      const p = this.down[i];
      if (!p.settled) {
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
      if (p.settled && p.lieT > 45 && p.gushT <= 0 && Math.hypot(p.x - cam.x, p.z - cam.z) > 110) {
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
