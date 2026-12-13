// Effects for the action: bullet tracers, muzzle flashes, sparks and dust where bullets land,
// smoke and fire from damaged cars, and explosions. Everything is drawn with a few instanced
// meshes (glowing balls, soft smoke puffs and tracer streaks), so lots of it costs little.
import * as THREE from '../lib/three.min.js';

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _c = new THREE.Color();
const Z = new THREE.Vector3(0, 0, 1), _e = new THREE.Euler();

class Pool {
  constructor(scene, geo, mat, cap, order = 0) {
    this.im = new THREE.InstancedMesh(geo, mat, cap);
    this.im.frustumCulled = false;
    this.im.renderOrder = order;
    for (let i = 0; i < cap; i++) this.im.setMatrixAt(i, ZERO);
    this.im.setColorAt(0, new THREE.Color(1, 1, 1));
    this.im.count = 0;
    scene.add(this.im);
    this.cap = cap;
    this.list = [];
  }
  add(p) {
    if (this.list.length >= this.cap) this.list.shift();
    this.list.push(p);
    return p;
  }
}

export class FX {
  constructor(scene) {
    this.scene = scene;
    // glowing bits: flashes, sparks, fire (added on top, so they glow at night and in bloom)
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.glow = new Pool(scene, new THREE.IcosahedronGeometry(1, 1), glowMat, 360, 5);
    // smoke puffs and bits of debris (solid, low-poly)
    const smokeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.78, depthWrite: false });
    this.smoke = new Pool(scene, new THREE.IcosahedronGeometry(1, 1), smokeMat, 220, 4);
    // tracers: thin streaks that fly along the bullet's path
    const tg = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
    this.tracer = new Pool(scene, tg, glowMat.clone(), 60, 6);
  }

  // ------------------------------------------------------------------ makers
  spark(x, y, z, vx, vy, vz, life, size, r, g, b, grav = -9, grow = 0) {
    this.glow.add({ x, y, z, vx, vy, vz, t: 0, life, size, grow, r, g, b, grav, drag: 1.5 });
  }
  puff(x, y, z, vx, vy, vz, life, size, grey, grow = 1.8, grav = 0, drag = 1.2) {
    this.smoke.add({ x, y, z, vx, vy, vz, t: 0, life, size, grow, r: grey, g: grey, b: grey, grav, drag, rx: Math.random() * 6, ry: Math.random() * 6 });
  }
  shot(sx, sy, sz, ex, ey, ez) {
    const dx = ex - sx, dy = ey - sy, dz = ez - sz, len = Math.hypot(dx, dy, dz);
    if (len < 0.5) return;
    this.tracer.add({ sx, sy, sz, ux: dx / len, uy: dy / len, uz: dz / len, len, t: 0, speed: 420, streak: Math.min(5, len * 0.5) });
  }
  muzzle(x, y, z, ux, uy, uz, big = 1) {
    this.spark(x + ux * 0.05, y + uy * 0.05, z + uz * 0.05, ux * 2, uy * 2, uz * 2, 0.05, 0.11 * big, 3, 2.4, 1.2, 0, 1.5);
    this.spark(x + ux * 0.14, y + uy * 0.14, z + uz * 0.14, ux * 3, uy * 3, uz * 3, 0.04, 0.07 * big, 3, 1.8, 0.6, 0, 1);
    for (let i = 0; i < 2 + big * 2; i++)
      this.spark(x, y, z, ux * 6 + (Math.random() - 0.5) * 3, uy * 6 + (Math.random() - 0.5) * 3, uz * 6 + (Math.random() - 0.5) * 3, 0.08 + Math.random() * 0.06, 0.018, 3, 2, 0.8, -4);
  }
  // where a bullet lands: dust from walls and the ground, sparks from cars, little gold stars from people
  impact(x, y, z, nx, ny, nz, kind) {
    if (kind === 'car') {
      for (let i = 0; i < 7; i++) {
        const v = 2 + Math.random() * 4;
        this.spark(x, y, z, nx * v + (Math.random() - 0.5) * 4, ny * v + Math.random() * 3, nz * v + (Math.random() - 0.5) * 4, 0.18 + Math.random() * 0.2, 0.02, 3, 2.2, 0.9, -12);
      }
    } else if (kind === 'person') {
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * 6.28;
        this.spark(x, y, z, Math.cos(a) * 1.6, 1 + Math.random() * 1.5, Math.sin(a) * 1.6, 0.3 + Math.random() * 0.15, 0.035, 2.4, 2.0, 0.6, -3);
      }
    } else if (kind === 'water') {
      for (let i = 0; i < 6; i++) this.puff(x, y, z, (Math.random() - 0.5) * 1.2, 2 + Math.random() * 2.5, (Math.random() - 0.5) * 1.2, 0.5, 0.05, 0.95, 0.5, -9, 0.5);
    } else {
      for (let i = 0; i < 4; i++) {
        const v = 0.6 + Math.random() * 1.4;
        this.puff(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, nx * v + (Math.random() - 0.5), ny * v + Math.random() * 0.6, nz * v + (Math.random() - 0.5), 0.6 + Math.random() * 0.4, 0.05, 0.72, 2.2, 0.4, 2.5);
      }
      this.spark(x, y, z, nx * 3, ny * 3 + 1, nz * 3, 0.06, 0.03, 2.6, 2, 1, 0);
    }
  }
  // a car blows up
  explosion(x, y, z) {
    // a fireball: a hot core and a few orange balls that roll up and out
    this.spark(x, y + 1, z, 0, 1, 0, 0.28, 1.0, 1.8, 1.2, 0.5, 0, 3.2);
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * 6.28, v = 1.5 + Math.random() * 2.5;
      this.spark(x + Math.cos(a) * 0.6, y + 0.9 + Math.random() * 0.6, z + Math.sin(a) * 0.6, Math.cos(a) * v, 2.5 + Math.random() * 2.5, Math.sin(a) * v, 0.55 + Math.random() * 0.35, 0.55 + Math.random() * 0.35, 1.6, 0.75, 0.12, 1.5, 1.3);
    }
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * 6.28, e = Math.random() * 1.3, v = 4 + Math.random() * 9;
      this.spark(x, y + 1, z, Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v + 2, Math.sin(a) * Math.cos(e) * v, 0.5 + Math.random() * 0.6, 0.06 + Math.random() * 0.08, 2.4, 1.3 + Math.random() * 0.6, 0.25, -6, 0.5);
    }
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * 6.28, v = 1 + Math.random() * 4;
      this.puff(x + Math.cos(a) * 0.8, y + 1 + Math.random(), z + Math.sin(a) * 0.8, Math.cos(a) * v, 2.5 + Math.random() * 3, Math.sin(a) * v, 2.2 + Math.random() * 1.8, 0.5 + Math.random() * 0.4, 0.08 + Math.random() * 0.1, 2.3, 0.6, 1);
    }
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.28, v = 4 + Math.random() * 8;
      this.puff(x, y + 1, z, Math.cos(a) * v, 5 + Math.random() * 7, Math.sin(a) * v, 1.4, 0.09 + Math.random() * 0.08, 0.05, 0, -16, 0.3);
    }
  }
  // a damaged car smokes (and burns before it blows up)
  carSmoke(car, dt) {
    const hp = car.hp;
    if (hp >= 55 || car.hidden) return;
    car.smokeT = (car.smokeT || 0) - dt;
    if (car.smokeT > 0) return;
    const bad = hp < 25;
    car.smokeT = car.state === 'wreck' ? 0.35 : bad ? 0.07 : 0.16;
    // from the middle of the bonnet (a wreck smoulders from the middle)
    const m = car.m, wreck = car.state === 'wreck';
    const fx = Math.sin(car.h), fz = Math.cos(car.h), f = wreck ? 0 : (m.L / 2 + m.cabin[0][0]) / 2;
    const x = car.x + fx * f + (Math.random() - 0.5) * 0.5, z = car.z + fz * f + (Math.random() - 0.5) * 0.5;
    const y = car.y + (wreck ? m.cabin[1][1] - 0.2 : m.cabin[0][1]) + 0.05;
    const grey = wreck ? 0.16 : bad ? 0.2 : 0.62;
    this.puff(x, y, z, (Math.random() - 0.5) * 0.4 - fx * car.v * 0.3, 1.2 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4 - fz * car.v * 0.3, 1.8 + Math.random(), 0.2, grey, 2.6, 0.3, 0.8);
    if (bad && !wreck)
      for (let i = 0; i < 3; i++) this.spark(x + (Math.random() - 0.5) * 0.7, y + 0.05, z + (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.6, 1.2 + Math.random() * 1.2, (Math.random() - 0.5) * 0.6, 0.3 + Math.random() * 0.25, 0.13 + Math.random() * 0.1, 1.6, 0.45 + Math.random() * 0.35, 0.06, 2.4, 0.3);
  }

  // ------------------------------------------------------------------ every frame
  update(dt) {
    this.step(this.glow, dt, true);
    this.step(this.smoke, dt, false);
    // tracers
    const T = this.tracer, im = T.im;
    let k = 0;
    T.list = T.list.filter((t) => {
      t.t += dt;
      const head = Math.min(t.t * t.speed, t.len), tail = Math.max(0, t.t * t.speed - t.streak);
      if (tail >= t.len) return false;
      const l = head - tail;
      if (l > 0.01) {
        _p.set(t.sx + t.ux * tail, t.sy + t.uy * tail, t.sz + t.uz * tail);
        _q.setFromUnitVectors(Z, _s.set(t.ux, t.uy, t.uz));
        _s.set(0.016, 0.016, l);
        _m.compose(_p, _q, _s);
        im.setMatrixAt(k, _m);
        im.setColorAt(k, _c.setRGB(2.6, 2.0, 0.9));
        k++;
      }
      return true;
    });
    im.count = k;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
  step(P, dt, glow) {
    const im = P.im;
    let k = 0;
    P.list = P.list.filter((p) => {
      p.t += dt;
      if (p.t >= p.life) return false;
      const f = p.t / p.life;
      p.vy += p.grav * dt;
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr;
      p.vy *= dr;
      p.vz *= dr;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.02 && p.vy < 0) {
        p.y = 0.02;
        p.vy *= -0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      let s;
      if (glow) {
        s = p.size * (1 + p.grow * f) * (1 - f * 0.5);
        const fade = 1 - f;
        im.setColorAt(k, _c.setRGB(p.r * fade, p.g * fade * fade, p.b * fade * fade));
        _q.identity();
      } else {
        // puffs grow, then shrink away at the end
        s = p.size * (1 + p.grow * Math.sqrt(f)) * (f > 0.7 ? 1 - (f - 0.7) / 0.3 : 1);
        im.setColorAt(k, _c.setRGB(p.r, p.g, p.b));
        p.rx += dt * 0.6;
        _q.setFromEuler(_e.set(p.rx, p.ry, 0));
      }
      _p.set(p.x, p.y, p.z);
      _s.set(s, s, s);
      im.setMatrixAt(k, _m.compose(_p, _q, _s));
      k++;
      return true;
    });
    im.count = k;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
}
