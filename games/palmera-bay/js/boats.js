// Boats: a speedboat, a fishing boat and a motor yacht in every marina, and a few that somebody else is out in.
// Steal one, take it round the harbour and up along the beach, or go out under the Harbor Bridge and east past
// the last buoys: that is the way to the other city (travel.js).
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { GB, col } from './geo.js';
import { WATER_Y, WATERLINE, HWY, SEA, BERTHS, HARBOR_BRIDGE, hwDeckY, sandH, portH } from './layout.js';
import { onPier, groundHeight } from './city.js';
import { clamp, damp, wrapAngle } from './util.js';
import { AWAY } from './places.js';

export const BOATS = {
  speed: { name: 'speedboat', L: 7.6, W: 2.5, tall: 2.0, draft: 0.45, top: 31, pull: 9, turn: 1.15, bank: 0.34, trim: 0.13, spec: { mid: 0.9, L: 7, cam: 11 } },
  fish: { name: 'fishing boat', L: 11, W: 3.7, tall: 5.4, draft: 0.7, top: 14, pull: 3.2, turn: 0.75, bank: 0.12, trim: 0.05, spec: { mid: 1.7, L: 11, cam: 16 } },
  yacht: { name: 'yacht', L: 15.5, W: 4.5, tall: 6.2, draft: 0.8, top: 21, pull: 4, turn: 0.6, bank: 0.12, trim: 0.06, spec: { mid: 2.2, L: 15, cam: 22 } },
};
const HULLS = AWAY ? { speed: ['#f4f1e8', '#2f6fb0', '#1d1f22'], fish: ['#2f6fb0', '#f0c04a', '#f4f1e8'], yacht: ['#ffffff', '#1f3f66', '#b98a5a'] } : { speed: ['#ffffff', '#ff4f8b', '#1d1f22'], fish: ['#f4f1e8', '#c8402f', '#2e7d6f'], yacht: ['#ffffff', '#14343f', '#b98a5a'] };

// a hull lofted from stations [z, half width at the deck, y of the keel, y of the deck], the bow last
function loft(g, st, side, below, deck, stripe) {
  const prof = ([z, w, k, d]) => [[0, k], [w * 0.62, k + (d - k) * 0.22], [w * 0.9, k + (d - k) * 0.5], [w, d - 0.16], [w, d]].map(([x, y]) => [x, y, z]);
  for (const s of [-1, 1])
    for (let i = 0; i < st.length - 1; i++) {
      const A = prof(st[i]), B = prof(st[i + 1]);
      for (let k = 0; k < 4; k++) {
        const m = (p) => [p[0] * s, p[1], p[2]], a = m(A[k]), b = m(B[k]), c = m(B[k + 1]), d = m(A[k + 1]);
        const ny = k === 0 ? -1.2 : k === 1 ? -0.7 : -0.15, nz = (st[i][1] - st[i + 1][1]) / (st[i + 1][0] - st[i][0]), l = Math.hypot(1, ny, nz);
        g.face(a, b, c, d, [s / l, ny / l, nz / l], k < 1 ? below : k === 3 ? stripe : side);
      }
    }
  const T0 = prof(st[0]);
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) g.face([0, T0[k][1], T0[k][2]], [T0[k][0] * s, T0[k][1], T0[k][2]], [T0[k + 1][0] * s, T0[k + 1][1], T0[k + 1][2]], [0, T0[k + 1][1], T0[k + 1][2]], [0, 0, -1], k ? side : below);
  for (let i = 0; i < st.length - 1; i++) {
    const [za, wa, , da] = st[i], [zb, wb, , db] = st[i + 1];
    g.face([-wa, da - 0.12, za], [wa, da - 0.12, za], [wb, db - 0.12, zb], [-wb, db - 0.12, zb], [0, 1, 0], deck);
  }
}
const windows = col('#1b2a35');
// a cabin with sloping ends
function cabin(g, z0, z1, w, y0, y1, slope, c, w0 = 0.35, w1 = 0.82) {
  const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const B = [[-w, y0, z0], [w, y0, z0], [w, y0, z1], [-w, y0, z1]], U = [[-w * 0.88, y1, z0 + slope * 0.4], [w * 0.88, y1, z0 + slope * 0.4], [w * 0.88, y1, z1 - slope], [-w * 0.88, y1, z1 - slope]];
  const N = [[0, 0.2, -1], [1, 0.1, 0], [0, 0.5, 1], [-1, 0.1, 0]];
  for (let k = 0; k < 4; k++) {
    const a = B[k], b = B[(k + 1) % 4], c2 = U[(k + 1) % 4], d = U[k], n = N[k];
    g.face(a, b, c2, d, n, c);
    const o = (p) => p.map((v, i) => v + n[i] * 0.02), i = (p, q, t) => lerp3(p, q, t);
    const l0 = i(a, d, w0), r0 = i(b, c2, w0), l1 = i(a, d, w1), r1 = i(b, c2, w1);
    g.face(o(i(l0, r0, 0.06)), o(i(l0, r0, 0.94)), o(i(l1, r1, 0.94)), o(i(l1, r1, 0.06)), n, windows);
  }
  g.face(...U, [0, 1, 0], c);
}
function rail(g, pts, h, c) {
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z] = pts[i];
    g.box(x - 0.025, y, z - 0.025, x + 0.025, y + h, z + 0.025, c);
    if (i) {
      const p = pts[i - 1], n = [z - p[2], 0, p[0] - x], l = Math.hypot(...n) || 1;
      for (const s of [-1, 1]) g.face([p[0], p[1] + h - 0.03, p[2]], [x, y + h - 0.03, z], [x, y + h + 0.03, z], [p[0], p[1] + h + 0.03, p[2]], n.map((v) => (v / l) * s), c);
    }
  }
}
function geometry(kind, crew) {
  const g = new GB(true), [c0, c1, c2] = HULLS[kind].map((c) => col(c)), chrome = col('#d5dade'), teak = col('#b98f5e'), seat = col(kind === 'speed' ? HULLS.speed[1] : '#efe7d6'), dark = col('#1d1f22');
  const man = (x, y, z) => {
    g.box(x - 0.2, y + 0.42, z - 0.13, x + 0.2, y + 1.0, z + 0.13, col('#3a6fa8'));
    g.box(x - 0.17, y, z - 0.1, x + 0.17, y + 0.45, z + 0.25, col('#d8c9a5'));
    g.ball(x, y + 1.17, z, 0.12, 0.15, 0.13, col('#c98d62'), 7);
    g.ball(x, y + 1.25, z - 0.02, 0.15, 0.08, 0.16, col('#f0eee6'), 7);
  };
  if (kind === 'speed') {
    loft(g, [[-3.6, 1.08, -0.42, 0.72], [-1.5, 1.22, -0.45, 0.76], [0.6, 1.25, -0.45, 0.84], [2.2, 0.98, -0.36, 0.94], [3.3, 0.45, -0.05, 1.02], [3.85, 0.02, 0.55, 1.05]], c0, dark, teak, c1);
    g.box(-0.95, 0.72, 0.5, 0.95, 0.98, 1.9, c0);
    g.face([-0.95, 0.98, 1.05], [0.95, 0.98, 1.05], [0.82, 1.5, 0.45], [-0.82, 1.5, 0.45], [0, 0.6, 0.8], windows);
    g.face([-0.95, 0.98, 1.05], [0.95, 0.98, 1.05], [0.82, 1.5, 0.45], [-0.82, 1.5, 0.45], [0, -0.6, -0.8], windows);
    for (const x of [-0.5, 0.5]) {
      g.box(x - 0.3, 0.62, -0.75, x + 0.3, 0.98, -0.2, seat);
      g.box(x - 0.3, 0.98, -0.85, x + 0.3, 1.5, -0.7, seat);
    }
    g.box(-0.95, 0.62, -2.5, 0.95, 0.98, -1.9, seat);
    g.box(-0.95, 0.98, -2.62, 0.95, 1.42, -2.48, seat);
    g.box(-0.3, 0.3, -4.1, 0.3, 1.25, -3.55, dark);
    g.box(-0.26, 1.25, -4.05, 0.26, 1.42, -3.6, c1);
    rail(g, [[-0.95, 0.9, 2.1], [-0.42, 0.98, 3.2], [0, 1, 3.7], [0.42, 0.98, 3.2], [0.95, 0.9, 2.1]], 0.3, chrome);
    if (crew) man(-0.5, 0.75, -0.42);
  } else if (kind === 'fish') {
    loft(g, [[-5.3, 1.5, -0.6, 1.0], [-2, 1.8, -0.75, 1.0], [1.5, 1.8, -0.75, 1.15], [3.6, 1.3, -0.6, 1.5], [5, 0.55, 0, 1.85], [5.6, 0.03, 0.8, 2.0]], c0, c1, teak, c2);
    cabin(g, -0.6, 2.4, 1.15, 0.95, 3.1, 0.35, c0, 0.5, 0.88);
    g.box(-1.3, 3.1, -0.9, 1.3, 3.22, 2.4, c1);
    g.box(-0.07, 3.2, 0.2, 0.07, 5.2, 0.34, chrome);
    g.box(-0.6, 4.4, 0.24, 0.6, 4.5, 0.3, chrome);
    for (const s of [-1, 1]) {
      rail(g, [[s * 1.45, 1.0, -5.1], [s * 1.7, 1.0, -3], [s * 1.75, 1.0, -0.8]], 0.55, chrome);
      rail(g, [[s * 1.65, 1.15, 1.9], [s * 1.2, 1.45, 3.7], [s * 0.4, 1.8, 5.1]], 0.6, chrome);
    }
    g.box(-1.0, 1.0, -4.4, -0.2, 1.5, -3.5, col('#3a78a8'));
    g.box(0.2, 1.0, -4.2, 1.0, 1.4, -3.3, col('#e0a030'));
    g.box(-0.08, 1, -2.6, 0.08, 3.6, -2.44, c1);
    g.box(-0.05, 3.5, -4.9, 0.05, 3.62, -2.5, c1);
    if (crew) man(0.5, 0.95, -1.4);
  } else {
    loft(g, [[-7.5, 1.95, -0.6, 1.35], [-3, 2.2, -0.8, 1.35], [2, 2.2, -0.8, 1.6], [5, 1.5, -0.65, 1.95], [7, 0.6, 0, 2.2], [7.9, 0.03, 1.0, 2.3]], c0, c1, teak, c1);
    cabin(g, -4.2, 4.2, 1.75, 1.3, 3.1, 1.7, c0, 0.3, 0.8);
    g.box(-1.7, 3.1, -5.6, 1.7, 3.24, 2.3, c0, 0.5, { bottom: true });
    g.box(-1.3, 3.24, 0.5, 1.3, 3.9, 1.6, c0);
    g.face([-1.3, 3.9, 1.6], [1.3, 3.9, 1.6], [1.1, 4.35, 1.2], [-1.1, 4.35, 1.2], [0, 0.6, 0.8], windows);
    g.box(-1.1, 3.24, -2.4, 1.1, 3.6, -1.7, seat);
    g.box(-1.1, 3.6, -2.55, 1.1, 4.1, -2.4, seat);
    for (const s of [-1, 1]) {
      g.box(s * 1.5 - 0.07, 3.24, -3.4, s * 1.5 + 0.07, 5.1, -3.2, c0);
      g.box(s * 1.55 - 0.06, 1.35, -5.5, s * 1.55 + 0.06, 3.1, -5.38, c0);
      rail(g, [[s * 1.6, 1.85, 3.9], [s * 1.35, 2.0, 5.2], [s * 0.6, 2.2, 6.9], [0, 2.3, 7.7]], 0.65, chrome);
      rail(g, [[s * 1.62, 3.24, -5.4], [s * 1.62, 3.24, -3], [s * 1.62, 3.24, 0.4]], 0.6, chrome);
    }
    g.box(-1.6, 5.0, -3.6, 1.6, 5.14, -3.0, c0);
    g.ball(0, 5.35, -3.3, 0.35, 0.26, 0.35, c0, 8);
    g.box(-1.3, 1.3, -7.2, 1.3, 1.7, -6.5, seat);
    if (crew) man(-0.4, 3.24, -0.6);
  }
  return g.geometry();
}

export class Boats {
  constructor(scene, city) {
    this.scene = scene;
    this.city = city;
    this.t = 0;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1, envMapIntensity: 0.7 });
    // the wake: two foamy lines that spread out behind
    const cv = T.canvas(128, 256), g = cv.getContext('2d');
    for (let k = 0; k < 900; k++) {
      const v = Math.random(), s = Math.random() < 0.5 ? -1 : 1, w = 8 + v * 46, a = (1 - v) * 0.5;
      g.fillStyle = `rgba(255,255,255,${a * (0.4 + Math.random() * 0.6)})`;
      const x = 64 + s * w * (0.72 + Math.random() * 0.3), y = v * 256;
      g.beginPath();
      g.ellipse(x, y, 2 + Math.random() * 5, 2 + Math.random() * 7, 0, 0, 7);
      g.fill();
      if (v < 0.5 && k % 2) {
        g.fillStyle = `rgba(255,255,255,${(0.5 - v) * 0.5})`;
        g.beginPath();
        g.ellipse(64 + (Math.random() - 0.5) * 16, y, 5, 9, 0, 0, 7);
        g.fill();
      }
    }
    const map = T.tex(cv, { repeat: false }), plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
    this.wakeGeo = plane;
    this.wakeMap = map;
    this.geo = {};
    this.list = [];
    BERTHS.forEach((b, k) => {
      const kind = ['speed', 'yacht', 'speed', 'fish', 'fish', 'speed', 'yacht', 'speed'][k % 8];
      this.add(kind, b.x + (kind === 'yacht' ? 1.5 : 0), b.z, b.h);
    });
    // a few more along the beach
    for (const [z, kind] of [[-1010, 'speed'], [-420, 'speed'], [-60, 'fish'], [300, 'speed'], [650, 'speed']]) this.add(kind, kind === 'fish' ? 362 : 351, z, 0.2);
    // and some that are out on the water
    this.add('speed', 470, 700, 0, [[455, 1050], [560, 900], [565, 200], [470, 120], [440, 700]]);
    this.add('yacht', 700, 1138, 0, [[440, 1060], [445, 500], [560, 420], [560, 1050], [620, 1138], [900, 1150], [960, 700], [900, 1120], [620, 1138], [520, 1110]]);
    this.add('fish', 540, -500, 0, [[540, -900], [440, -800], [450, -200], [550, -260]]);
  }
  add(kind, x, z, h, route = null) {
    const m = BOATS[kind], key = kind + (route ? 1 : 0);
    const o = new THREE.Group(), body = new THREE.Mesh(this.geo[key] || (this.geo[key] = geometry(kind, !!route)), this.mat);
    body.castShadow = true;
    o.add(body);
    o.rotation.order = 'YXZ';
    this.scene.add(o);
    const wake = new THREE.Mesh(this.wakeGeo, new THREE.MeshBasicMaterial({ map: this.wakeMap, transparent: true, depthWrite: false, opacity: 0 }));
    wake.renderOrder = 2;
    wake.visible = false;
    this.scene.add(wake);
    const b = { kind, m, spec: m.spec, isBoat: true, x, z, h, y: WATER_Y, v: 0, side: 0, thr: 0, steer: 0, pitch: 0, roll: 0, air: false, hp: 100, state: route ? 'sail' : 'moored', home: { x, z, h }, route, leg: 0, o, body, wake, ph: Math.abs(x * 7 + z) % 6 };
    this.list.push(b);
    return b;
  }
  // may a boat be here? (deep enough, no jetty, no quay; a tall boat only goes under the high part of the bridge)
  blocked(b, x, z) {
    if (x < WATERLINE + 4 || z < SEA.z0 || z > SEA.z1) return true;
    if (portH(x, z) !== null || onPier(x, z)) return true;
    if (WATER_Y - sandH(x) < b.m.draft) return true;
    return Math.abs(x - HWY.xE) < HWY.HW + 1.5 && hwDeckY(HWY.xE, z) - 1.4 - WATER_Y < b.m.tall;
  }
  sail(b, dt) {
    const p = b.route[b.leg], dx = p[0] - b.x, dz = p[1] - b.z;
    if (Math.hypot(dx, dz) < 16) b.leg = (b.leg + 1) % b.route.length;
    const e = wrapAngle(Math.atan2(dx, dz) - b.h);
    this.step(b, dt, { thr: (Math.abs(e) > 0.7 ? 0.25 : 0.5) * (b.held ? 0 : 1), steer: clamp(-e * 1.6, -1, 1) });
  }
  // inp: { thr -1..1, steer -1 left .. 1 right }
  step(b, dt, inp, on = {}) {
    const m = b.m;
    b.thr = damp(b.thr, inp.thr, 3, dt);
    b.steer = damp(b.steer, inp.steer, 4, dt);
    const drag = m.pull / m.top;
    b.v += (b.thr * m.pull * (b.thr < 0 ? 0.45 : 1) - b.v * drag) * dt;
    if (inp.brake) b.v -= Math.sign(b.v) * Math.min(Math.abs(b.v), m.pull * 0.7 * dt);
    // (a boat needs some speed, or its propeller, to turn)
    const bite = clamp(Math.abs(b.v) / 5, 0, 1), dirn = b.v < -0.3 ? -1 : 1, w = -b.steer * m.turn * Math.max(bite, Math.abs(b.thr) * 0.35) * (1 - 0.35 * clamp(Math.abs(b.v) / m.top, 0, 1)) * dirn;
    b.h = wrapAngle(b.h + w * dt);
    b.side = damp(b.side, w * b.v * 0.35, 2, dt);
    const fx = Math.sin(b.h), fz = Math.cos(b.h), ox = b.x, oz = b.z;
    let nx = b.x + (fx * b.v + fz * b.side) * dt, nz = b.z + (fz * b.v - fx * b.side) * dt;
    // the hull is three circles in a row
    const r = m.W / 2, reach = m.L / 2 - r * 0.7;
    let hit = false;
    for (const o of [reach, 0, -reach]) {
      const cx = nx + fx * o, cz = nz + fz * o;
      for (const [ax, az] of [[r, 0], [-r, 0], [0, r], [0, -r], [0, 0]])
        if (this.blocked(b, cx + ax, cz + az)) {
          // back out of it, the way that is open
          const d = 0.12;
          nx -= Math.sign(ax) * d + (ax ? 0 : fx * Math.sign(o || b.v) * 0.05);
          nz -= Math.sign(az) * d + (az ? 0 : fz * Math.sign(o || b.v) * 0.05);
          hit = true;
        }
      const p = { x: nx + fx * o, z: nz + fz * o }, px = p.x, pz = p.z;
      if (this.city.collide(p, r * 0.85, 0.2)) {
        nx += p.x - px;
        nz += p.z - pz;
        hit = true;
      }
      for (const q of this.list) {
        if (q === b || q.hidden || Math.abs(q.x - nx) > 16 || Math.abs(q.z - nz) > 16) continue;
        const qf = [Math.sin(q.h), Math.cos(q.h)], qr = q.m.W / 2, qe = q.m.L / 2 - qr * 0.7;
        for (const e of [qe, 0, -qe]) {
          const dx = nx + fx * o - q.x - qf[0] * e, dz = nz + fz * o - q.z - qf[1] * e, d = Math.hypot(dx, dz), lim = r + qr;
          if (d >= lim || d < 1e-4) continue;
          nx += (dx / d) * (lim - d) * 0.6;
          nz += (dz / d) * (lim - d) * 0.6;
          if (q.state !== 'player') {
            const tx = q.x - (dx / d) * (lim - d) * 0.4, tz = q.z - (dz / d) * (lim - d) * 0.4;
            if (!this.blocked(q, tx, tz)) (q.x = tx), (q.z = tz);
          }
          hit = true;
        }
      }
    }
    if (hit) {
      const was = Math.abs(b.v);
      const gone = ((nx - ox) * fx + (nz - oz) * fz) / Math.max(dt, 1e-3);
      b.v = Math.abs(gone) < Math.abs(b.v) ? clamp(gone, -Math.abs(b.v), Math.abs(b.v)) * 0.9 : b.v * 0.9;
      b.side *= 0.5;
      if (was - Math.abs(b.v) > 2.5 && on.crash) on.crash(was - Math.abs(b.v));
    }
    b.x = nx;
    b.z = nz;
  }
  // on the waves
  float(b, dt, wave) {
    const fx = Math.sin(b.h), fz = Math.cos(b.h), L = b.m.L * 0.42, W = b.m.W * 0.5, W_ = (x, z) => wave(x, z) * 1.6;
    const c = W_(b.x, b.z), f = W_(b.x + fx * L, b.z + fz * L), a = W_(b.x - fx * L, b.z - fz * L), p = W_(b.x + fz * W, b.z - fx * W), s = W_(b.x - fz * W, b.z + fx * W);
    const sp = clamp(Math.abs(b.v) / b.m.top, 0, 1), chop = Math.sin(this.t * 9 + b.ph) * 0.05 * sp;
    b.y = WATER_Y + (c * 2 + f + a) / 4 + sp * 0.16 + chop;
    b.pitch = damp(b.pitch, Math.atan2(f - a, L * 2) + b.m.trim * sp * (1 - sp * 0.45) * 1.8 + chop * 0.5, 5, dt);
    b.roll = damp(b.roll, Math.atan2(p - s, W * 2) * 0.6 - b.steer * b.m.bank * sp, 4, dt);
    b.o.position.set(b.x, b.y, b.z);
    b.o.rotation.set(-b.pitch, b.h, -b.roll);
    const k = clamp((Math.abs(b.v) - 1.5) / 10, 0, 1);
    b.wake.visible = k > 0.02;
    if (b.wake.visible) {
      const back = b.v < 0 ? -1 : 1;
      b.wake.position.set(b.x - fx * b.m.L * 0.3 * back, WATER_Y + 0.06, b.z - fz * b.m.L * 0.3 * back);
      b.wake.rotation.y = b.h + (back < 0 ? Math.PI : 0);
      b.wake.scale.set(b.m.W * 2.2 + Math.abs(b.v) * 0.22, 1, 6 + Math.abs(b.v) * 1.15);
      b.wake.material.opacity = k * 0.8;
    }
  }
  // the boat you could get into: from a jetty, from the beach or from the water
  nearest(p) {
    let best = null, bd = 1e9;
    for (const b of this.list) {
      if (b.hidden || b.state === 'net' || Math.abs(b.v) > 5 || Math.abs(p.y - b.y) > 2.4) continue;
      const dx = p.x - b.x, dz = p.z - b.z, fx = Math.sin(b.h), fz = Math.cos(b.h);
      const f = Math.max(0, Math.abs(dx * fx + dz * fz) - b.m.L / 2), l = Math.max(0, Math.abs(dx * fz - dz * fx) - b.m.W / 2), d = Math.hypot(f, l);
      if (d < 3.6 && d < bd) [best, bd] = [b, d];
    }
    return best;
  }
  take(b) {
    const stolen = b.state !== 'left';
    b.state = 'player';
    if (b.route) {
      // whoever was in it jumps overboard
      b.route = null;
      b.body.geometry = this.geo[b.kind + 0] || (this.geo[b.kind + 0] = geometry(b.kind, false));
    }
    return stolen;
  }
  // where you get off: on a jetty or the quay when there is one within reach, else on the beach or in the water
  exitPoint(b, out) {
    const fx = Math.sin(b.h), fz = Math.cos(b.h);
    let best = null, bd = 1e9;
    for (let k = -4; k <= 4; k++) for (const s of [-1, 1]) for (const w of [0.7, 1.6, 2.6]) {
      const x = b.x + fx * (k / 4) * (b.m.L / 2) + fz * s * (b.m.W / 2 + w), z = b.z + fz * (k / 4) * (b.m.L / 2) - fx * s * (b.m.W / 2 + w);
      const dry = portH(x, z) !== null, g = groundHeight(x, z, 0.5), p = { x, z };
      if (g > 1.6 || this.city.collide(p, 0.3, g)) continue;
      const cost = (dry ? 0 : g > WATER_Y - 1 ? 20 : 40) + w + Math.abs(k) * 0.2;
      if (cost < bd) [best, bd] = [[x, z], cost];
    }
    [out.x, out.z] = best || [b.x - fx * (b.m.L / 2 + 0.8), b.z - fz * (b.m.L / 2 + 0.8)];
    out.y = groundHeight(out.x, out.z, 0.5);
    out.swim = WATER_Y - out.y > 1.15;
    return out;
  }
  // you sail in from the east, under way
  arrive(kind) {
    let b = this.list.find((q) => q.kind === kind && !q.route && q.state === 'moored') || this.list[0];
    this.take(b);
    Object.assign(b, { x: SEA.go - 130, z: HARBOR_BRIDGE.z, h: -Math.PI / 2, v: b.m.top * 0.55, side: 0, pitch: 0, roll: 0, steer: 0, thr: 0.5 });
    return b;
  }
  // ctx: { player, wave, cam, busy }
  update(dt, ctx) {
    this.t += dt;
    this.noise = 0;
    const P = ctx.player;
    for (const b of this.list) {
      const d = Math.hypot(b.x - P.x, b.z - P.z), seen = Math.hypot(b.x - ctx.cam.x, b.z - ctx.cam.z);
      if (b.state === 'sail') {
        b.held = ctx.onFoot && d < 14; // (it waits rather than run you over)
        this.sail(b, dt);
      } else if (b.state === 'left') {
        this.step(b, dt, { thr: 0, steer: 0 });
        // it turns up in its berth again when you are far away
        if (d > 420 && Math.hypot(b.home.x - P.x, b.home.z - P.z) > 160) Object.assign(b, { ...b.home, v: 0, side: 0, state: 'moored' });
      } else if (b.state === 'moored' && (Math.abs(b.v) > 0.02 || Math.abs(b.side) > 0.02)) this.step(b, dt, { thr: 0, steer: 0 });
      b.o.visible = seen < 1100;
      if (seen < 700 || b.state === 'player') this.float(b, dt, ctx.wave);
      else (b.o.position.set(b.x, WATER_Y, b.z), (b.o.rotation.y = b.h), (b.wake.visible = false));
      if (b.state !== 'player' && b.v > 1) this.noise = Math.max(this.noise, clamp(1 - d / 110, 0, 1) * (b.v / b.m.top));
    }
  }
}
