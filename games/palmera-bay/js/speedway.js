// Palmera Speedway, the race track north of the expressway (avenue 4 leads there, over a bridge): a closed
// circuit with kerbs, gravel, tyre walls, grandstands, a paddock with parked cars and a pit building.
// The Palmera Grand Prix (races.js) runs here; its rival cars are driven by this file too.
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { GB, col, lean, place, setGround } from './geo.js';
import { clamp, damp, lerp, rng } from './util.js';
import { ribbon } from './roads.js';
import { local } from './places.js';

const Y = 0.05, W = 6.5, STEP = 5; // height, half the width, metres between the points of the line
// the way round, clockwise from the start straight
const CORNERS = [
  [40, -2812], [-60, -2812], [-200, -2812], [-380, -2812], [-560, -2812], [-655, -2832], [-700, -2902], [-670, -2977], [-580, -2997], [-500, -2952], [-420, -2917], [-345, -2952],
  [-345, -3042], [-430, -3092], [-470, -3152], [-400, -3207], [-250, -3207], [-60, -3202], [60, -3177], [95, -3102], [40, -3042],
  [-70, -3017], [-90, -2947], [-10, -2917], [90, -2922], [150, -2892], [145, -2832], [100, -2812],
];
const LINE_X = -150; // the start line
export const LAPS = 3;

// points at an even distance: { x, z, hx, hz (the way it goes), k (how sharp it bends: + to the right) }; it starts at the line
function circuit() {
  const n = CORNERS.length, fine = [];
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((d) => CORNERS[(i + d + n) % n]);
    for (let q = 0; q < 40; q++) {
      const t = q / 40, f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      fine.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  // begin at the start line
  let s = 0;
  for (let i = 0; i < 400; i++) if (fine[i][0] >= LINE_X && fine[i + 1][0] < LINE_X) s = i + 1;
  const line = [...fine.slice(s), ...fine.slice(0, s)];
  line.push(line[0]);
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const len = at[at.length - 1], N = Math.round(len / STEP), out = [];
  for (let k = 0, i = 1; k < N; k++) {
    const d = (len * k) / N;
    while (at[i] < d) i++;
    const t = (d - at[i - 1]) / (at[i] - at[i - 1] || 1);
    out.push({ x: lerp(line[i - 1][0], line[i][0], t), z: lerp(line[i - 1][1], line[i][1], t) });
  }
  const P = (i) => out[(i + N) % N];
  for (let i = 0; i < N; i++) {
    const a = P(i - 1), b = P(i + 1), l = Math.hypot(b.x - a.x, b.z - a.z);
    out[i].hx = (b.x - a.x) / l;
    out[i].hz = (b.z - a.z) / l;
  }
  for (let i = 0; i < N; i++) {
    const a = P(i - 2), b = P(i + 2);
    out[i].k = (a.hx * b.hz - a.hz * b.hx) / (4 * (len / N));
  }
  return { pts: out, len };
}

export class Speedway {
  constructor(city) {
    this.city = city;
    Object.assign(this, circuit());
    this.N = this.pts.length;
    city.builders.push(() => this.build());
    city.mapPainters.push((g, rect, k, layer) => layer === 'under' && this.drawMap(g, rect, k));
    this.speeds();
  }
  // a place on the track: s metres after the line, o metres to the right of the middle
  at(s, o = 0, out = {}) {
    const f = ((((s / this.len) % 1) + 1) % 1) * this.N, i = Math.floor(f) % this.N, t = f - Math.floor(f), a = this.pts[i], b = this.pts[(i + 1) % this.N];
    const hx = lerp(a.hx, b.hx, t), hz = lerp(a.hz, b.hz, t);
    return Object.assign(out, { x: lerp(a.x, b.x, t) - hz * o, z: lerp(a.z, b.z, t) + hx * o, h: Math.atan2(hx, hz), i });
  }
  // how far round (x, z) is, near point number i
  near(x, z, i) {
    let best = i, bd = 1e9;
    for (let d = -14; d <= 14; d++) {
      const j = (i + d + this.N) % this.N, p = this.pts[j], q = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (q < bd) [bd, best] = [q, j];
    }
    const p = this.pts[best];
    return { i: best, s: (best * this.len) / this.N + (x - p.x) * p.hx + (z - p.z) * p.hz };
  }
  // how fast a car can go at every point: slow in the bends, and braking before them
  speeds() {
    const N = this.N, ds = this.len / N, V = (this.vmax = this.pts.map((p) => Math.min(60, Math.sqrt(19 / Math.max(1e-4, Math.abs(p.k))))));
    for (let i = 2 * N; i >= 0; i--) V[i % N] = Math.min(V[i % N], Math.sqrt(V[(i + 1) % N] ** 2 + 2 * 11 * ds));
  }
  // how far a point is from other parts of the track (skip: the points next to i)
  clearOf(x, z, i, r) {
    const N = this.N;
    return !this.pts.some((p, j) => {
      const d = Math.min(Math.abs(i - j), N - Math.abs(i - j));
      return d > (i < 0 ? -1 : 12) && (p.x - x) ** 2 + (p.z - z) ** 2 < r * r;
    });
  }

  // ---------------------------------------------------------------- building it
  build() {
    const C = this.city, M = C.mats, N = this.N, P = (i) => this.pts[(i + N) % N], r = rng(1967);
    const was = setGround(null);
    ribbon('Palmera Speedway', this.pts.map((p) => [p.x, p.z]), () => Y, W, { closed: true, track: true });
    const tar = new GB(false), mark = new GB(true), trim = new GB(true), steel = new GB(true), pt = (i, o, y = Y) => {
      const p = P(i);
      return [p.x - p.hz * o, y, p.z + p.hx * o];
    };
    const white = col('#f2f0ea'), red = col('#c8202a'), grey = col('#b9b6ae'), dark = col('#2a2b30'), gravel = col('#c9b78e'), blue = col('#1f57b8');
    const strip = (gb, i, o0, o1, y, c, y1 = y) => gb.quad(pt(i, o0, y), pt(i, o1, y1), pt(i + 1, o1, y1), pt(i + 1, o0, y), [0, 1, 0], [o0 / 10, i / 2], [o1 / 10, i / 2], [o1 / 10, (i + 1) / 2], [o0 / 10, (i + 1) / 2], c);
    // (which side is outside: the track goes round clockwise or not)
    let area = 0;
    for (let i = 0; i < N; i++) area += P(i).x * P(i + 1).z - P(i + 1).x * P(i).z;
    const out = area > 0 ? -1 : 1;
    this.out = out;
    for (let i = 0; i < N; i++) {
      strip(tar, i, -W, W, Y);
      for (const s of [-1, 1]) strip(mark, i, s * (W - 0.3) - 0.08, s * (W - 0.3) + 0.08, Y + 0.012, white);
      const k = Math.max(Math.abs(P(i).k), Math.abs(P(i + 1).k), Math.abs(P(i - 2).k), Math.abs(P(i + 3).k));
      // red and white kerbs in the bends, gravel outside them
      if (k > 1 / 130) {
        for (const s of [-1, 1])
          for (let q = 0; q < 4; q++) {
            const a = pt(i, 0, 0), b = pt(i + 1, 0, 0), n0 = P(i), n1 = P(i + 1), e = (t, o, y) => {
              const hx = lerp(n0.hx, n1.hx, t), hz = lerp(n0.hz, n1.hz, t);
              return [lerp(a[0], b[0], t) - hz * o * s, y, lerp(a[2], b[2], t) + hx * o * s];
            };
            trim.face(e(q / 4, W - 0.05, Y + 0.01), e((q + 1) / 4, W - 0.05, Y + 0.01), e((q + 1) / 4, W + 0.95, Y + 0.05), e(q / 4, W + 0.95, Y + 0.05), [0, 1, 0], q % 2 ? white : red);
          }
        const s = P(i).k > 0 ? -1 : 1, m = pt(i, s * (W + 5));
        if (k > 1 / 95 && this.clearOf(m[0], m[2], i, W + 7)) strip(trim, i, s * (W + 1), s * (W + 8), 0.03, gravel);
      }
    }
    // the start line, the grid
    const L = P(0);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 13; b++) mark.quad(...[[a, b], [a, b + 1], [a + 1, b + 1], [a + 1, b]].map(([u, v]) => [L.x + L.hx * u * 0.7 - L.hz * (v - 6.5) * 0.95, Y + 0.014, L.z + L.hz * u * 0.7 + L.hx * (v - 6.5) * 0.95]), [0, 1, 0], [0, 0], [0, 1], [1, 1], [1, 0], (a + b) % 2 ? white : dark);
    for (let k = 0; k < 8; k++) {
      const g = this.at(-this.slot(k).back + 2.6, this.slot(k).o);
      mark.quad([g.x + 0.1, Y + 0.013, g.z - 1.2], [g.x - 0.1, Y + 0.013, g.z - 1.2], [g.x - 0.1, Y + 0.013, g.z + 1.2], [g.x + 0.1, Y + 0.013, g.z + 1.2], [0, 1, 0], [0, 0], [0, 1], [1, 1], [1, 0], white);
    }
    this.walls(trim, steel, out, { white, red, dark, grey, blue });
    this.gantry(steel, L);
    this.paddock(tar, mark, trim, white, r);
    setGround(null);
    // two grandstands on the inside of the start straight, one by the first bend
    this.stand(trim, -330, -212, -2828, -1, r);
    this.stand(trim, -192, -74, -2828, -1, r);
    this.stand(trim, -560, -440, -2795, 1, r);
    // floodlights
    for (let i = 6; i < N; i += 14) {
      const o = out * (W + (this.pitSide(i) ? 3.2 : 11)), p = pt(i, o);
      if (!this.clearOf(p[0], p[2], -1, W + 1.5)) continue;
      const q = P(i), h = Math.atan2(-q.hx * out * -1, -q.hz * out * -1);
      C.at(p[0], p[2]);
      C.lamp(p[0], 0, p[2], h, false, [p[0] + q.hz * out * 6, p[2] - q.hx * out * 6]);
    }
    const add = (gb, mat, shadow = true) => {
      const m = new THREE.Mesh(lean(gb.geometry()), mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      C.scene.add(m);
    };
    add(tar, M.asphalt, false);
    add(mark, M.marking, false);
    add(trim, M.trim);
    add(steel, M.metal);
    setGround(was);
  }
  // beside the pits (there the wall stands close to the track)
  pitSide(i) {
    const p = this.pts[(i + this.N) % this.N];
    return p.z > -2814.5 && p.x > -420 && p.x < 70;
  }
  // a bump between two points
  bump(a, b, half, h) {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]), was = place({ x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, y: 0, rot: Math.atan2(a[2] - b[2], b[0] - a[0]) || 1e-6 });
    this.city.addBox(-l / 2, -half, l / 2, half, h).noCam = true;
    place(was);
  }
  // the walls round the outside, with advertisements; tyres in front of them in the bends
  walls(trim, steel, out, c) {
    const N = this.N, ads = new GB(false), names = ['PALMERA BAY', 'NEON COLA', 'FLAMINGO TYRES', 'SUNBURST FM', 'TURBO MANGO', 'CORAL BANK', 'GATOR OIL', 'SOL Y MAR'];
    const cv = T.canvas(1024, 512), g = cv.getContext('2d');
    names.forEach((n, i) => {
      const x = (i % 2) * 512, y = Math.floor(i / 2) * 128, [bg, fg] = [['#ff3d8b', '#fff'], ['#111a3a', '#3df2ff'], ['#f6f2e8', '#d81e5b'], ['#ffc21a', '#1b1b1b'], ['#0f8f5b', '#fff'], ['#1f57b8', '#fff'], ['#1b1b1b', '#ffd23d'], ['#ff7a3d', '#fff']][i];
      g.fillStyle = bg;
      g.fillRect(x, y, 512, 128);
      g.fillStyle = fg;
      g.font = 'italic 900 66px Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(local(n), x + 256, y + 68, 470);
    });
    let last = null, count = 0;
    for (let k = 0; k <= N; k++) {
      const i = k % N, p = this.pts[i], pit = this.pitSide(i), o = out * (pit ? W + 2.2 : W + 9.5), a = [p.x - p.hz * o, 0, p.z + p.hx * o];
      // the way in from the paddock
      if ((pit && ((a[0] > 12 && a[0] < 40) || (a[0] > -372 && a[0] < -344))) || !this.clearOf(a[0], a[2], -1, pit ? W + 1.5 : W + 8.5)) {
        if (pit) last = null;
        continue;
      }
      if (last && Math.hypot(a[0] - last[0], a[2] - last[2]) < 22) {
        const b = last, l = Math.hypot(a[0] - b[0], a[2] - b[2]), nx = (p.hz * out), nz = (-p.hx * out); // (towards the track)
        const q = (e, y) => [e[0] - nx * 0.35, y, e[2] - nz * 0.35], h = 1.05;
        trim.face([a[0], 0, a[2]], [b[0], 0, b[2]], [b[0], h, b[2]], [a[0], h, a[2]], [nx, 0, nz], c.white);
        trim.face(q(a, 0), q(b, 0), q(b, h), q(a, h), [-nx, 0, -nz], c.grey);
        trim.face([a[0], h, a[2]], [b[0], h, b[2]], q(b, h), q(a, h), [0, 1, 0], count % 2 ? c.white : c.red);
        if (count % 3 !== 2 && l > 2) {
          // an advertisement, readable from the track
          const n = Math.floor(count / 3) * 5 % 8, u = (n % 2) / 2, v = 1 - Math.floor(n / 2) / 4, e = 0.02;
          const A = [a[0] + nx * e, a[2] + nz * e], B = [b[0] + nx * e, b[2] + nz * e], half = count % 3 ? 0.25 : 0;
          const flip = (B[0] - A[0]) * -nz + (B[1] - A[1]) * nx > 0; // (which end is on the left)
          const [S, E, us, ue] = flip ? [B, A, u + half, u + half + 0.25] : [A, B, u + (0.25 - half), u + (0.25 - half) + 0.25];
          ads.quad([S[0], 0.1, S[1]], [E[0], 0.1, E[1]], [E[0], 0.98, E[1]], [S[0], 0.98, S[1]], [nx, 0, nz], [us, v - 0.25], [ue, v - 0.25], [ue, v], [us, v]);
        }
        this.bump(a, b, 0.4, 1.05);
        // a fence to keep the cars away from the people
        if (!pit) {
          for (const y of [1.9, 2.7]) steel.face(q(a, y), q(b, y), q(b, y + 0.05), q(a, y + 0.05), [nx, 0, nz], c.grey);
          const w = q(a, 0);
          steel.box(w[0] - 0.05, 0, w[2] - 0.05, w[0] + 0.05, 2.8, w[2] + 0.05, c.grey);
        }
        // tyres
        if (Math.abs(p.k) > 1 / 95 && !pit)
          for (let d = 0.5; d < l; d += 1) {
            const x = lerp(a[0], b[0], d / l) + nx * 0.55, z = lerp(a[2], b[2], d / l) + nz * 0.55;
            trim.cyl(x, 0, z, 0.48, 0.48, 1, Math.floor(d) % 4 ? c.dark : c.red, 7);
          }
        count++;
      }
      last = a;
    }
    const map = T.tex(cv, { repeat: false }), m = new THREE.Mesh(ads.geometry(), new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.08, side: THREE.DoubleSide }));
    this.city.scene.add(m);
  }
  // the bridge with the lights over the start line
  gantry(S, L) {
    const dark = col('#23262e'), x = L.x - 1;
    for (const z of [L.z - W - 2.6, L.z + W + 1.6]) {
      S.box(x - 0.35, 0, z - 0.35, x + 0.35, 7.6, z + 0.35, dark);
      this.city.addBox(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 7.6);
    }
    S.box(x - 0.45, 6.2, L.z - W - 2.9, x + 0.45, 7.7, L.z + W + 1.9, dark, 0.5, { bottom: true });
    const cv = T.canvas(1024, 96), g = cv.getContext('2d');
    g.fillStyle = '#ff3d8b';
    g.fillRect(0, 0, 1024, 96);
    for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 ? '#fff' : '#15161a';
      for (const o of [0, 736 + 192 - 96]) g.fillRect(o + i * 16, j * 24, 16, 24);
    }
    g.fillStyle = '#fff';
    g.font = 'italic 900 62px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(local('PALMERA SPEEDWAY'), 512, 51, 610);
    const map = T.tex(cv, { repeat: false }), mat = new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.35 });
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 1.36), mat);
      m.position.set(x + s * 0.47, 6.95, L.z - 0.5);
      m.rotation.y = (s * Math.PI) / 2;
      this.city.scene.add(m);
    }
    // five red lights
    for (let k = 0; k < 5; k++) this.city.at(x, L.z).neon.box(x + 0.46, 5.75, L.z - 2.4 + k * 1.2 - 0.2, x + 0.6, 6.15, L.z - 2.4 + k * 1.2 + 0.2, col('#ff2a2a'));
  }
  // the paddock at the end of avenue 4: tarmac, parking, a pit building with garages
  paddock(tar, mark, trim, white, r) {
    const C = this.city, line = (x0, z0, x1, z1) => mark.flat(x0, z0, x1, z1, 0.062, 0.1, white);
    tar.flat(-372, -2797, 40, -2738, 0.05, 0.1);
    for (const [a, b] of [[14, 40], [-370, -346]]) tar.flat(a, -2806, b, -2797, 0.05, 0.1); // onto the track
    // rows of parked cars
    for (const [x0, x1] of [[-150, -20]])
      for (const [z, rot] of [[-2748, 0], [-2766, Math.PI], [-2772, 0]])
        for (let x = x0; x < x1; x += 3.4) {
          line(x - 0.06, z - 2.7, x + 0.06, z + 2.7);
          C.parking.push({ x: x + 1.7, z, rot });
        }
    // the pit building
    const x0 = -325, x1 = -205, z0 = -2789, z1 = -2776, h = 8.6, wall = col('#eceae4'), dark = col('#33363d'), pink = col('#ff3d8b');
    C.tagged({ x0, z0, x1, z1 }, () => {
      C.at((x0 + x1) / 2, (z0 + z1) / 2);
      const G = C.trim, n = 12, w = (x1 - x0) / n;
      G.box(x0, 0, z0 + 0.6, x1, 4.2, z1, wall);
      for (let k = 0; k <= n; k++) G.box(x0 + k * w - (k ? 0.4 : 0), 0, z0, x0 + k * w + (k < n ? 0.4 : 0), 4.2, z0 + 0.7, wall);
      for (let k = 0; k < n; k++) {
        const a = x0 + k * w + 0.5, b = a + w - 1;
        G.box(a, 0.03, z0 + 0.45, b, 3.4, z0 + 0.62, k % 3 === 1 ? dark : col('#9ca3ab'));
        for (let y = 0.6; y < 3.3; y += 0.55) G.box(a, y, z0 + 0.42, b, y + 0.04, z0 + 0.46, dark);
        G.box(a, 3.5, z0 + 0.3, b, 4.05, z0 + 0.62, [pink, col('#1f57b8'), col('#ffc21a'), col('#0f8f5b')][k % 4]);
      }
      const glass = C.fac.glass[0];
      G.box(x0 - 0.4, 4.2, z0 - 1.4, x1 + 0.4, 4.5, z1 + 0.4, wall, 0.5, { bottom: true });
      C.prism(x0, z0, x1, z1, 4.5, h, glass, { r, shopTop: 4.5 });
      G.box(x0 - 0.8, h, z0 - 2.2, x1 + 0.8, h + 0.35, z1 + 0.8, wall, 0.5, { bottom: true });
      C.addBox(x0, z0, x1, z1, h + 0.35);
      C.footprints.push([x0, z0, x1, z1, h]);
    });
  }
  // a grandstand from x0 to x1; its front row is at z, and it rises towards dir (-1: north)
  stand(G, x0, x1, z, dir, r) {
    const rows = 11, deep = 0.9, up = 0.5, base = 1.3, conc = col('#bdbab2'), C = this.city;
    const seats = ['#ff3d8b', '#2fb6d6', '#ffc21a', '#f4f2ec'].map((c) => col(c)), folk = ['#d9453b', '#2a4f8f', '#f2f0ea', '#e8b23a', '#2f8f5b', '#26262a', '#b65cff', '#ff8a3d'].map((c) => col(c)), skin = ['#8a5a3b', '#c98d63', '#e8b894', '#5d3b26'].map((c) => col(c));
    const zz = (d) => z + dir * d, box = (a, y0, d0, b, y1, d1, c, o) => G.box(a, y0, Math.min(zz(d0), zz(d1)), b, y1, Math.max(zz(d0), zz(d1)), c, 0.5, o);
    for (let k = 0; k < rows; k++) {
      const y = base + k * up, d = k * deep;
      box(x0, k ? y - up : 0, d, x1, y, k === rows - 1 ? d + deep + 0.4 : d + deep, conc);
      for (let x = x0 + 1; x < x1 - 1; x += 5.9) {
        // (blocks of seats with stairs between them)
        const c = seats[Math.floor((x - x0) / 23.6) % 4];
        box(x, y, d + 0.4, x + 5, y + 0.38, d + 0.75, c);
        for (let q = 0; q < 8; q++) if (r() < (C.q.low ? 0.18 : 0.42)) {
          const px = x + 0.35 + q * 0.61, s = r.pick(folk);
          box(px - 0.2, y + 0.38, d + 0.42, px + 0.2, y + 0.98, d + 0.68, s);
          box(px - 0.11, y + 0.99, d + 0.45, px + 0.11, y + 1.24, d + 0.66, r.pick(skin));
        }
      }
    }
    // the back wall and the roof on its posts
    const D = rows * deep + 0.4, top = base + rows * up + 3.2, wall = col('#e8e5dd');
    box(x0, 0, D, x1, top, D + 0.4, wall);
    for (const x of [x0, x1 - 0.3]) box(x, 0, 0.2, x + 0.3, base + rows * up * 0.5, D, wall);
    for (let x = x0 + 6; x < x1; x += 18) box(x - 0.15, 0, D - 0.2, x + 0.15, top + 0.4, D + 0.1, wall);
    box(x0 - 1, top, -0.5, x1 + 1, top + 0.35, D + 0.8, col('#ff3d8b'), { bottom: true });
    C.addBox(x0, Math.min(zz(0), zz(D + 0.4)), x1, Math.max(zz(0), zz(D + 0.4)), top);
    C.footprints.push([x0, Math.min(zz(0), zz(D)), x1, Math.max(zz(0), zz(D)), top]);
  }
  drawMap(g, rect, k) {
    const B = this.city.mapBox;
    g.fillStyle = '#6f757f';
    rect(-372, -2797, 40, -2738);
    g.lineJoin = 'round';
    for (const [w, c] of [[2 * W + 6, '#f4f2ec'], [2 * W, '#3a3e46']]) {
      g.strokeStyle = c;
      g.lineWidth = w * k;
      g.beginPath();
      this.pts.forEach((p, i) => (i ? g.lineTo((p.x - B.x0) * k, (p.z - B.z0) * k) : g.moveTo((p.x - B.x0) * k, (p.z - B.z0) * k)));
      g.closePath();
      g.stroke();
    }
  }

  // ---------------------------------------------------------------- the Grand Prix
  // place number k on the grid (metres behind the line, metres to the right of the middle)
  slot(k) {
    return { back: 7 + k * 8, o: k % 2 ? 2.7 : -2.7 };
  }
  // the race for races.js: a start beam behind the last rival, and checkpoints all the way round
  race() {
    const n = Math.round(this.len / 95), cps = [];
    for (let l = 0; l < LAPS; l++) for (let k = 1; k <= n; k++) {
      const p = this.at((this.len * k) / n);
      cps.push({ x: p.x, z: p.z });
    }
    const s = this.at(-this.slot(RIVALS).back, this.slot(RIVALS).o), len = this.len * LAPS, gold = Math.round(len / 34);
    return { name: 'Palmera Grand Prix', x: s.x, z: s.z, h: s.h, cps, len, turns: 0, laps: LAPS, per: n, times: [gold, Math.round(gold * 1.2), Math.round(gold * 1.6)], pay: 6000, gp: this };
  }
  // the rivals are made once and kept out of sight until somebody starts a race
  makeRivals(cars) {
    const sport = cars.modelNamed('sport');
    this.cars = cars;
    this.rivals = [];
    const paint = ['#d81e2c', '#1f57b8', '#ffc21a', '#0f8f5b', '#ff7a3d'];
    for (let k = 0; k < RIVALS; k++) {
      const c = cars.makeCar(sport, paint[k]);
      if (!c) break;
      c.noSteal = true;
      cars.hide(c);
      this.rivals.push({ c, skill: 0.9 + k * 0.025, s: 0, o: 0, want: 0 });
    }
  }
  line(car) {
    this.rivals.forEach((R, k) => {
      // (the fastest at the front)
      const { back, o } = this.slot(RIVALS - 1 - k), c = R.c;
      this.cars.show(c);
      Object.assign(R, { s: -back, o, want: o });
      Object.assign(c, { state: 'rival', v: 0, y: Y, pitch: 0, roll: 0, steer: 0 });
      this.put(R, 0);
    });
    const n = this.near(car.x, car.z, 0);
    this.me = { i: n.i, s: n.s > this.len / 2 ? n.s - this.len : n.s };
  }
  put(R, dt) {
    const c = R.c, p = this.at(R.s, R.o, this._p || (this._p = {})), side = dt > 0 ? (R.o - (R.o0 ?? R.o)) / dt : 0, h = c.h;
    R.o0 = R.o;
    c.x = p.x;
    c.z = p.z;
    c.y = Y;
    c.h = p.h - Math.atan2(side, Math.max(c.v, 6));
    const turn = dt > 0 ? Math.atan2(Math.sin(c.h - h), Math.cos(c.h - h)) / dt : 0;
    c.roll = damp(c.roll, clamp(turn * c.v * 0.004, -0.07, 0.07), 6, dt);
    c.steer = clamp(turn * 0.25, -0.5, 0.5);
    c.wheelRot += (c.v * dt) / c.m.wheelR;
    c.dirty = true;
  }
  // one step of the race; returns the place you are in
  drive(dt, car) {
    const N = this.N, me = this.me, was = me.s, n = this.near(car.x, car.z, me.i);
    // (how far you have gone, all laps together)
    let d = n.s - (((was % this.len) + this.len) % this.len);
    if (d > this.len / 2) d -= this.len;
    if (d < -this.len / 2) d += this.len;
    me.s += d;
    me.i = n.i;
    const o = (car.x - this.pts[n.i].x) * -this.pts[n.i].hz + (car.z - this.pts[n.i].z) * this.pts[n.i].hx;
    const field = this.rivals.filter((R) => R.c.state === 'rival'), top = car.top ? Math.min(car.top, 50) : { sport: 44, van: 26, suv: 33 }[car.m.name] || 36;
    let place = 1;
    for (const R of field) {
      const c = R.c, i = Math.floor(((((R.s % this.len) + this.len) % this.len) / this.len) * N) % N;
      if (R.s > me.s) place++;
      // as fast as the bends allow; they ease off a little when they are far ahead of you, and push when behind
      const band = clamp(1 + (me.s - R.s) / 900, 0.86, 1.12);
      let v = Math.min(top * 0.97 * R.skill, this.vmax[(i + 1) % N] * (0.86 + R.skill * 0.12)) * band;
      // the inside of the next bend, unless somebody is there
      const k = this.pts[(i + 8) % N].k;
      R.want = clamp(k * 400, -4, 4) || R.want;
      const all = [...field.filter((Q) => Q !== R).map((Q) => [Q.s, Q.o, Q.c.v]), [me.s, o, car.v]];
      for (const [s, q, w] of all) {
        const gap = s - R.s;
        if (gap > -5 && gap < 16 && Math.abs(q - R.o) < 2.6) {
          R.want = q + (q > 0 ? -3.2 : 3.2);
          if (gap > 0 && gap < 7.5) v = Math.min(v, Math.max(0, w - 1));
        }
      }
      R.want = clamp(R.want, -W + 1.4, W - 1.4);
      c.brake = v < c.v - 1 ? 1 : 0;
      c.v = v > c.v ? Math.min(v, c.v + (c.v < 20 ? 8.5 : 5) * dt) : Math.max(v, c.v - 13 * dt);
      R.o += clamp(R.want - R.o, -3 * dt, 3 * dt) * Math.min(1, c.v / 8);
      R.s += c.v * dt;
      this.put(R, dt);
    }
    return { place, of: field.length + 1 };
  }
  // the race is over: they drive home
  home() {
    for (const R of this.rivals) this.cars.hide(R.c);
  }
}
const RIVALS = 5;
