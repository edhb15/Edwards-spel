// The cars, all made in code. Every body type is a list of measurements (TYPES): the line of the bonnet,
// the slope of the windscreen, where the wheels sit ... From them the bodywork is drawn as smooth curved
// surfaces: a lower body made of cross-sections along the car, with rounded ends and wheel arches cut out,
// and the cabin on top. The windows, lamps, grille, seams and handles are drawn flat, seen from the side,
// the front or the back, and laid on those surfaces. Each car is three meshes – the painted body, the glass
// and everything else ("trim") – in three levels of detail, and there are five kinds of wheels.
import * as THREE from '../lib/three.min.js';

// colour, roughness, metalness, light from the front lamps, light from the rear lamps
const LOOK = {
  chrome: ['#c9cdd1', 0.18, 1], rail: ['#a9adb2', 0.3, 1], steel: ['#8d9196', 0.25, 1], gloss: ['#0a0b0d', 0.16, 0.2],
  plastic: ['#17191c', 0.72, 0], under: ['#08090a', 0.95, 0], grille: ['#070809', 0.5, 0.2], seam: ['#0b0c0d', 0.8, 0],
  lampDark: ['#2a2e34', 0.12, 0.5], lampChrome: ['#c4c8cc', 0.15, 1], drl: ['#f4f8ff', 0.3, 0, 1], proj: ['#cfdcea', 0.08, 0.4, 0.75],
  redLens: ['#6e0707', 0.12, 0, 0, 0.3], redBar: ['#b00808', 0.2, 0, 0, 1], reflector: ['#8a0a0a', 0.2, 0], amber: ['#a05008', 0.2, 0],
  tyre: ['#17181a', 0.88, 0], disc: ['#4a4d51', 0.45, 0.7], hub: ['#6d7176', 0.4, 0.8], caliper: ['#8d1a16', 0.45, 0.1],
};
const RIMS = [['#a4a9ae', 0.3, 0.9], ['#b4b8bc', 0.26, 0.9], ['#7f848a', 0.35, 0.85], ['#33363b', 0.28, 0.8], ['#8a8e93', 0.5, 0.5]];

// ------------------------------------------------------------------ the measurements
// z points forward, y up, metres. top: the upper line of the lower body (bonnet, windowsill, boot);
// cab: windscreen foot, roof front, roof rear, rear window foot; wb/wr: half width at the sill and the roof
export const TYPES = {
  sedan: {
    W: 1.84, zf: 2.38, zr: -2.36, zA: 1.42, zB: -1.38, R: 0.34, ra: 0.4, sill: 0.25, rim: 0,
    top: [[-2.4, 0.95], [-2.0, 1.0], [-1.4, 0.985], [0, 0.95], [1.0, 0.94], [1.6, 0.895], [2.1, 0.82], [2.4, 0.755]],
    cab: [1.16, 0.2, -0.95, -1.98], roof: 1.44, wb: 0.835, wr: 0.61, doors: [0.98, -0.12, -1.13], hood: 1.12, boot: -1.93,
    lamp: 'slim', tail: 'wide', grille: 'wide',
  },
  hatch: {
    W: 1.77, zf: 2.0, zr: -1.98, zA: 1.27, zB: -1.26, R: 0.32, ra: 0.375, sill: 0.25, rim: 2,
    top: [[-2, 0.98], [-1.2, 0.985], [0, 0.95], [0.9, 0.94], [1.4, 0.9], [1.8, 0.84], [2, 0.785]],
    cab: [1.08, 0.2, -1.42, -1.9], roof: 1.48, wb: 0.805, wr: 0.61, doors: [0.88, -0.2, -1.05], hood: 1.02, spoiler: true,
    lamp: 'round', tail: 'tall', grille: 'low',
  },
  suv: {
    W: 1.97, zf: 2.42, zr: -2.42, zA: 1.48, zB: -1.45, R: 0.4, ra: 0.47, sill: 0.36, rim: 0,
    top: [[-2.45, 1.14], [-1.2, 1.15], [0, 1.12], [1.2, 1.11], [1.8, 1.07], [2.2, 1.0], [2.45, 0.92]],
    cab: [1.3, 0.5, -1.92, -2.32], roof: 1.79, wb: 0.9, wr: 0.7, doors: [1.02, -0.1, -1.18], hood: 1.27, spoiler: true, rails: true, clad: 0.09, third: true,
    lamp: 'block', tail: 'tall', grille: 'tall', ew: 0.24,
  },
  sport: {
    W: 1.94, zf: 2.26, zr: -2.22, zA: 1.38, zB: -1.32, R: 0.345, ra: 0.39, sill: 0.17, rim: 3,
    top: [[-2.3, 0.9], [-1.9, 0.94], [-1.3, 0.95], [-0.5, 0.88], [0.6, 0.875], [1.35, 0.905], [1.8, 0.8], [2.3, 0.64]],
    cab: [0.92, -0.12, -0.78, -1.9], roof: 1.23, wb: 0.79, wr: 0.54, doors: [0.7, -0.62], hood: 0.88, flare: 0.045, wing: true,
    lamp: 'sweep', tail: 'bar', grille: 'mouth', ew: 0.36,
  },
  van: {
    W: 2.0, zf: 2.55, zr: -2.55, zA: 1.72, zB: -1.68, R: 0.36, ra: 0.43, sill: 0.3, rim: 4,
    top: [[-2.6, 1.1], [0, 1.1], [1.6, 1.1], [2.0, 1.05], [2.35, 0.95], [2.6, 0.84]],
    cab: [2.02, 1.16, -2.36, -2.47], roof: 2.07, wb: 0.95, wr: 0.82, doors: [1.25, 0.1], hood: 1.98, cargo: true, clad: 0.05,
    lamp: 'tall', tail: 'post', grille: 'low', ew: 0.22, rc: 0.13, slide: [0.0, -1.12],
  },
  estate: {
    W: 1.84, zf: 2.4, zr: -2.42, zA: 1.44, zB: -1.38, R: 0.34, ra: 0.4, sill: 0.25, rim: 1,
    top: [[-2.45, 1.0], [-1.4, 0.99], [0, 0.955], [1.0, 0.94], [1.6, 0.895], [2.1, 0.82], [2.45, 0.755]],
    cab: [1.16, 0.22, -1.82, -2.3], roof: 1.46, wb: 0.835, wr: 0.63, doors: [0.98, -0.12, -1.13], hood: 1.12, rails: true, spoiler: true, third: true,
    lamp: 'slim', tail: 'wide', grille: 'wide',
  },
  crossover: {
    W: 1.86, zf: 2.16, zr: -2.14, zA: 1.31, zB: -1.31, R: 0.36, ra: 0.43, sill: 0.33, rim: 1,
    top: [[-2.2, 1.08], [-1.2, 1.08], [0, 1.04], [1.0, 1.03], [1.5, 0.98], [1.9, 0.89], [2.2, 0.81]],
    cab: [1.12, 0.28, -1.48, -2.02], roof: 1.61, wb: 0.845, wr: 0.65, doors: [0.88, -0.2, -1.08], hood: 1.07, spoiler: true, rails: true, clad: 0.13,
    lamp: 'split', tail: 'bar', grille: 'tall',
  },
  // the dealers' own (dealer.js): a long-nosed muscle car, and a very low one that is nearly all engine
  muscle: {
    W: 1.95, zf: 2.4, zr: -2.26, zA: 1.52, zB: -1.34, R: 0.355, ra: 0.4, sill: 0.19, rim: 2,
    top: [[-2.3, 0.95], [-1.9, 0.99], [-1.3, 0.985], [-0.5, 0.925], [0.6, 0.915], [1.4, 0.925], [1.95, 0.86], [2.4, 0.74]],
    cab: [0.7, -0.3, -0.95, -1.95], roof: 1.29, wb: 0.8, wr: 0.56, doors: [0.5, -0.82], hood: 0.66, flare: 0.05, spoiler: true,
    lamp: 'round', tail: 'wide', grille: 'low', ew: 0.3,
  },
  hyper: {
    W: 2.02, zf: 2.3, zr: -2.28, zA: 1.42, zB: -1.36, R: 0.355, ra: 0.4, sill: 0.14, rim: 3,
    top: [[-2.35, 0.9], [-1.9, 0.94], [-1.3, 0.95], [-0.5, 0.85], [0.6, 0.81], [1.4, 0.865], [1.85, 0.74], [2.35, 0.55]],
    cab: [1.18, 0.12, -0.5, -1.82], roof: 1.13, wb: 0.79, wr: 0.49, doors: [0.9, -0.42], hood: 1.14, flare: 0.06, wing: true,
    lamp: 'sweep', tail: 'bar', grille: 'mouth', ew: 0.38,
  },
};

// ------------------------------------------------------------------ small tools
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x));
// a smooth curve through points sorted by their first number (monotone, so it never overshoots)
function curve(pts) {
  const n = pts.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
// a point some way (0-1) along a line of points
function along(line, t) {
  if (line.length === 1) return line[0];
  let L = 0;
  const seg = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]));
  for (const s of seg) L += s;
  let d = t * L, i = 0;
  while (i < seg.length - 1 && d > seg[i]) d -= seg[i++];
  const k = seg[i] ? d / seg[i] : 0;
  return [lerp(line[i][0], line[i + 1][0], k), lerp(line[i][1], line[i + 1][1], k)];
}

const _c = new THREE.Color();
class Mesh {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.m = [];
    this.i = [];
  }
  look(L) {
    if (L) {
      const a = typeof L === 'string' ? LOOK[L] : L;
      _c.set(a[0]);
      this.L = [_c.r, _c.g, _c.b, a[1] * 255, a[2] * 255, (a[3] || 0) * 255, (a[4] || 0) * 255];
    }
    return this;
  }
  v(p, n) {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    if (this.L) {
      this.c.push(this.L[0], this.L[1], this.L[2]);
      this.m.push(this.L[3], this.L[4], this.L[5], this.L[6]);
    }
    return this.p.length / 3 - 1;
  }
  // a triangle, turned so that it faces the way its corners do
  t(a, b, c) {
    const { p, n } = this, g = (i, k) => p[i * 3 + k];
    const ux = g(b, 0) - g(a, 0), uy = g(b, 1) - g(a, 1), uz = g(b, 2) - g(a, 2), vx = g(c, 0) - g(a, 0), vy = g(c, 1) - g(a, 1), vz = g(c, 2) - g(a, 2);
    const X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx;
    if (X * X + Y * Y + Z * Z < 1e-14) return;
    let d = 0;
    for (const i of [a, b, c]) d += X * n[i * 3] + Y * n[i * 3 + 1] + Z * n[i * 3 + 2];
    if (d >= 0) this.i.push(a, b, c);
    else this.i.push(a, c, b);
  }
  // a net of points (rows of the same length; null where there is nothing), each { p, n }
  net(rows) {
    const id = rows.map((r) => r.map((q) => (q ? this.v(q.p, q.n) : -1)));
    for (let i = 0; i < id.length - 1; i++)
      for (let j = 0; j < id[i].length - 1; j++) {
        const a = id[i][j], b = id[i][j + 1], c = id[i + 1][j + 1], d = id[i + 1][j];
        if (a < 0 || b < 0 || c < 0 || d < 0) continue;
        this.t(a, b, c);
        this.t(a, c, d);
      }
  }
  // the same, with the normals worked out from the net itself (outwards from `from`)
  smooth(rows, from = [0, 0.7, 0]) {
    const N = rows.map((r) => r.map(() => [0, 0, 0]));
    const add = (a, b, c) => {
      const [A, B, C] = [a, b, c].map(([i, j]) => rows[i][j]);
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const [i, j] of [a, b, c]) for (let k = 0; k < 3; k++) N[i][j][k] += w[k];
    };
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < rows[i].length - 1; j++) {
        add([i, j], [i, j + 1], [i + 1, j + 1]);
        add([i, j], [i + 1, j + 1], [i + 1, j]);
      }
    let s = 0;
    rows.forEach((r, i) => r.forEach((p, j) => (s += (p[0] - from[0]) * N[i][j][0] + (p[1] - from[1]) * N[i][j][1] + (p[2] - from[2]) * N[i][j][2])));
    // (corners in the same place share their normal, also where two edges of the net meet)
    const same = new Map(), key = (p) => p.map((x) => Math.round(x * 2000)).join();
    rows.forEach((r, i) => r.forEach((p, j) => {
      const k = key(p), o = same.get(k);
      if (o) for (let q = 0; q < 3; q++) o[q] += N[i][j][q];
      else same.set(k, N[i][j].slice());
    }));
    this.net(rows.map((r) => r.map((p) => {
      const n = same.get(key(p)), l = (Math.hypot(...n) || 1) * (s < 0 ? -1 : 1);
      return { p, n: [n[0] / l, n[1] / l, n[2] / l] };
    })));
  }
  // a box with its edges taken off
  box(x0, y0, z0, x1, y1, z1, b = 0.012) {
    b = Math.min(b, (x1 - x0) / 2.1, (y1 - y0) / 2.1, (z1 - z0) / 2.1);
    const lo = [x0, y0, z0], hi = [x1, y1, z1];
    const s = Math.SQRT1_2;
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, w = (a + 2) % 3;
      for (const k of [0, 1]) {
        const at = (i, j) => {
          const p = [0, 0, 0], n = [0, 0, 0];
          p[a] = k ? hi[a] : lo[a];
          p[u] = i ? hi[u] - b : lo[u] + b;
          p[w] = j ? hi[w] - b : lo[w] + b;
          n[a] = k ? 1 : -1;
          return { p, n };
        };
        this.net([[at(0, 0), at(0, 1)], [at(1, 0), at(1, 1)]]);
      }
      // the four slanting edges that run along w
      for (const i of [0, 1]) for (const k of [0, 1]) {
        const n = [0, 0, 0];
        n[a] = k ? s : -s;
        n[u] = i ? s : -s;
        const at = (e, j) => {
          const p = [0, 0, 0];
          p[a] = (k ? hi[a] : lo[a]) + (e ? (k ? -b : b) : 0);
          p[u] = (i ? hi[u] : lo[u]) + (e ? 0 : i ? -b : b);
          p[w] = j ? hi[w] - b : lo[w] + b;
          return { p, n };
        };
        this.net([[at(0, 0), at(0, 1)], [at(1, 0), at(1, 1)]]);
      }
    }
  }
  // an egg shape, squarer the higher k is
  blob(c, r, nu = 10, nv = 6, k = 0.7) {
    const pw = (x) => Math.sign(x) * Math.abs(x) ** k, rows = [];
    for (let i = 0; i <= nv; i++) {
      const a = (i / nv) * Math.PI, row = [];
      for (let j = 0; j <= nu; j++) {
        const b = (j / nu) * Math.PI * 2;
        row.push([c[0] + r[0] * pw(Math.cos(b)) * pw(Math.sin(a)), c[1] + r[1] * pw(Math.cos(a)), c[2] + r[2] * pw(Math.sin(b)) * pw(Math.sin(a))]);
      }
      rows.push(row);
    }
    this.smooth(rows, c);
  }
  // a pipe along z
  pipe(x, y, z0, z1, r, n = 12) {
    const ring = (z, q, nn) => Array.from({ length: n + 1 }, (_, j) => {
      const a = (j / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      return { p: [x + c * q, y + s * q, z], n: nn || [c, s, 0] };
    });
    this.net([ring(z0, r), ring(z1, r)]);
    this.net([ring(z0, r, [0, 0, z0 < z1 ? -1 : 1]), ring(z0, r * 0.78, [0, 0, z0 < z1 ? -1 : 1])]);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), nv = this.p.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    const n = new Int8Array(nv * 4);
    for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) n[i * 4 + k] = Math.round(clamp(this.n[i * 3 + k], -1, 1) * 127);
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(n, 4), 3, 0, true));
    if (this.c.length) {
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute('aMat', new THREE.BufferAttribute(new Uint8Array(this.m), 4, true));
    }
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}

// Looks at a mesh along one axis (0: from the side, 1: from above, 2: from the front or the back) and
// tells where a line of sight first meets it, so that things can be laid on the surface.
function look(M, axis, sign) {
  const [A, B] = axis === 0 ? [2, 1] : axis === 1 ? [0, 2] : [0, 1], S = 0.12, bins = new Map();
  for (let t = 0; t < M.i.length; t += 3) {
    const v = [M.i[t] * 3, M.i[t + 1] * 3, M.i[t + 2] * 3];
    if (v.reduce((s, i) => s + M.n[i + axis] * sign, 0) <= 0.02) continue;
    const a = v.map((i) => M.p[i + A]), b = v.map((i) => M.p[i + B]);
    for (let i = Math.floor(Math.min(...a) / S); i <= Math.floor(Math.max(...a) / S); i++)
      for (let j = Math.floor(Math.min(...b) / S); j <= Math.floor(Math.max(...b) / S); j++) {
        const k = i * 1000 + j;
        if (bins.has(k)) bins.get(k).push(v);
        else bins.set(k, [v]);
      }
  }
  return (a, b, off = 0) => {
    let best = null, bd = -1e9;
    for (const v of bins.get(Math.floor(a / S) * 1000 + Math.floor(b / S)) || []) {
      const [a0, a1, a2] = v.map((i) => M.p[i + A]), [b0, b1, b2] = v.map((i) => M.p[i + B]);
      const D = (b1 - b2) * (a0 - a2) + (a2 - a1) * (b0 - b2);
      if (Math.abs(D) < 1e-12) continue;
      const u = ((b1 - b2) * (a - a2) + (a2 - a1) * (b - b2)) / D, w = ((b2 - b0) * (a - a2) + (a0 - a2) * (b - b2)) / D, q = 1 - u - w;
      if (u < -1e-4 || w < -1e-4 || q < -1e-4) continue;
      const mix = (arr, k) => u * arr[v[0] + k] + w * arr[v[1] + k] + q * arr[v[2] + k];
      const d = mix(M.p, axis) * sign;
      if (d <= bd) continue;
      bd = d;
      best = [mix(M.p, 0), mix(M.p, 1), mix(M.p, 2), mix(M.n, 0), mix(M.n, 1), mix(M.n, 2)];
    }
    if (!best) return null;
    const l = Math.hypot(best[3], best[4], best[5]) || 1, n = [best[3] / l, best[4] / l, best[5] / l];
    return { p: [best[0] + n[0] * off, best[1] + n[1] * off, best[2] + n[2] * off], n };
  };
}

// ------------------------------------------------------------------ the bodywork
// how far in the side is at every height (0: the bottom edge, 1: the shoulder under the windows)
const SIDE = curve([[0, 0.062], [0.08, 0.036], [0.2, 0.02], [0.42, 0.004], [0.6, 0.004], [0.72, 0], [0.78, 0.007], [0.9, 0.022], [1, 0.042]]);

function lowerBody(T, lod) {
  const { zf, zr, zA, zB, ra, R, sill } = T, w0 = T.W / 2, top = curve(T.top);
  const eF = 0.3, eR = 0.24, ew = T.ew || 0.29, nE = [7, 4, 2][lod];
  // the places along the car: close together round the ends and over the wheels
  const st = [];
  for (let k = nE; k >= 0; k--) st.push({ z: zr + eR * (1 - Math.sin((k / nE) * Math.PI / 2)), e: 1 - Math.cos((k / nE) * Math.PI / 2), end: -1 });
  const mids = new Set();
  const step = [0.16, 0.3, 0.7][lod], a0 = zr + eR, a1 = zf - eF;
  for (let z = a0 + step; z < a1 - step * 0.5; z += step) if (Math.min(Math.abs(z - zA), Math.abs(z - zB)) > ra + 0.03) mids.add(z);
  const arch = [];
  const nA = [16, 8, 6][lod];
  for (const c of [zB, zA]) {
    arch.push({ z: c - ra, y: sill }, { z: c + ra, y: sill });
    for (let k = 0; k <= nA; k++) {
      const a = Math.PI * (1 - k / nA);
      arch.push({ z: c + Math.cos(a) * ra, y: R + Math.sin(a) * ra, arch: true, k });
    }
  }
  const list = [...[...mids].map((z) => ({ z, y: sill })), ...arch.map((a, i) => ({ ...a, i }))].filter((a) => a.z > a0 + 0.004 && a.z < a1 - 0.004);
  // (at the edges of an arch the bottom jumps up: the lower point comes first going in, last coming out)
  list.sort((p, q) => p.z - q.z || (p.arch ? 1 : 0) * (Math.abs(p.z - zA + ra) < 1e-6 || Math.abs(p.z - zB + ra) < 1e-6 ? 1 : -1) - (q.arch ? 1 : 0) * (Math.abs(q.z - zA + ra) < 1e-6 || Math.abs(q.z - zB + ra) < 1e-6 ? 1 : -1));
  st.push(...list);
  for (let k = 0; k <= nE; k++) st.push({ z: zf - eF * (1 - Math.sin((k / nE) * Math.PI / 2)), e: 1 - Math.cos((k / nE) * Math.PI / 2), end: 1 });
  const nS = [13, 7, 4][lod], nC = [5, 3, 2][lod], nX = [6, 3, 2][lod], er = 0.075, flare = T.flare || 0.018;
  const bump = (z, h) => {
    const f = (c) => Math.exp(-(((z - c) / (ra * 1.25)) ** 4));
    return flare * (f(zA) + f(zB)) * sm(0.1, 0.45, h) * (1 - sm(0.8, 1, h) * 0.7);
  };
  // the ends lean back above and below the bumper, and are curved seen from above
  const lean = (z, x, y) => {
    const F = sm(zf - 0.75, zf, z), B = 1 - sm(zr, zr + 0.6, z), q = (x / w0) ** 2;
    const yb = sill + 0.3, u = Math.max(0, y - yb), d = Math.max(0, yb - y);
    return z - F * (0.13 * q + (T.leanF || 0.38) * u * u + 0.55 * d * d) + B * (0.09 * q + (T.leanR || 0.3) * u * u + 0.9 * d * d);
  };
  const rows = st.map((s) => {
    const e = s.e || 0, z = s.z;
    const taper = 0.035 * sm(zA - 0.3, zf, z) + 0.03 * (1 - sm(zr, zB + 0.3, z));
    const w = w0 - taper - e * ew;
    const yT = top(z) - e * 0.085, crown = 0.035 + 0.03 * sm(0.8, zA, z) * (T.cargo ? 0.5 : 1), yS = yT - crown;
    const y0 = (s.end ? sill : s.y) + e * 0.05, base = sill + e * 0.05;
    const half = [];
    const sideX = (y) => {
      const h = (y - base) / (yS - er - base);
      return w - SIDE(clamp(h, 0, 1)) + bump(z, h) * (1 - e);
    };
    for (let k = 0; k < nS; k++) half.push([sideX(lerp(y0, yS - er, k / (nS - 1))), lerp(y0, yS - er, k / (nS - 1))]);
    const xe = half[nS - 1][0] - er;
    for (let k = 1; k <= nC; k++) {
      const a = (k / nC) * 1.42;
      half.push([xe + er * Math.cos(a), yS - er + er * Math.sin(a)]);
    }
    const [x1, y1] = half[half.length - 1];
    // over the bonnet: a gentle crown, with a soft ridge on either side
    for (let k = 1; k <= nX; k++) {
      const f = 1 - k / nX, ridge = 0.012 * sm(0.9, 1.2, z) * Math.exp(-(((f - 0.68) / 0.14) ** 2));
      half.push([x1 * f, lerp(yT, y1, f ** 2.2) + ridge]);
    }
    const full = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
    return full.map(([x, y]) => [x, y, lean(z, x, y)]);
  });
  // close the ends
  const cap = (row, z) => {
    const K = [6, 3, 2][lod], out = [];
    for (let k = 1; k <= K; k++) out.push(row.map(([x, y]) => [x * (1 - k / K), y, lean(z, x * (1 - k / K), y)]));
    return out;
  };
  const all = [...cap(rows[0], st[0].z).reverse(), ...rows, ...cap(rows[rows.length - 1], st[st.length - 1].z)];
  // the edges of the wheel arches
  const arches = [zB, zA].map((c) => rows.filter((_, i) => st[i].arch && Math.abs(st[i].z - c) < ra + 0.01).map((r) => r[0]));
  return { rows: all, arches, top };
}

// the cabin: rings from the windowsill up to the roof (t: 0 the middle of the windscreen, 1 the middle of the rear window)
function cabinShape(T, top) {
  const [z0, z1, z2, z3] = T.cab, edge = T.roof - 0.055;
  const cut = [0.24, 0.33, 0.67, 0.76];
  return (t, v) => {
    const vv = Math.min(v, 1), bow = 0.13, bowR = T.cargo ? 0.03 : 0.08;
    const zF = lerp(z0, z1, vv) + 0.05 * Math.sin(Math.PI * vv) * (1 - 0.3 * vv), zR = lerp(z3, z2, vv) - (T.cargo ? 0.01 : 0.055) * Math.sin(Math.PI * vv);
    const w = lerp(T.wb, T.wr, vv ** 1.25), rc = Math.min(T.rc || 0.2, (zF - zR) / 3);
    let x, z;
    if (t <= cut[0]) {
      x = (w - rc * 0.8) * (t / cut[0]);
      z = zF - bow * (x / w) ** 2;
    } else if (t < cut[1]) {
      const a = ((t - cut[0]) / (cut[1] - cut[0])) * (Math.PI / 2), xs = w - rc * 0.8;
      x = xs + rc * 0.8 * Math.sin(a);
      z = zF - bow * (xs / w) ** 2 - rc * (1 - Math.cos(a)) - 0.05 * Math.sin(a);
    } else if (t <= cut[2]) {
      x = w;
      z = lerp(zF - bow * ((w - rc * 0.8) / w) ** 2 - rc - 0.05, zR + bowR * ((w - rc * 0.8) / w) ** 2 + rc + 0.05, (t - cut[1]) / (cut[2] - cut[1]));
    } else if (t < cut[3]) {
      const a = ((cut[3] - t) / (cut[3] - cut[2])) * (Math.PI / 2), xs = w - rc * 0.8;
      x = xs + rc * 0.8 * Math.sin(a);
      z = zR + bowR * (xs / w) ** 2 + rc * (1 - Math.cos(a)) + 0.05 * Math.sin(a);
    } else {
      x = (w - rc * 0.8) * ((1 - t) / (1 - cut[3]));
      z = zR + bowR * (x / w) ** 2;
    }
    // narrower towards the back
    const back = clamp((z1 - z) / (z1 - z3), 0, 1.2);
    x *= 1 - (T.cargo ? 0.01 : 0.085) * back * back;
    // the roof is highest above the seats
    const mid = lerp(z1, z2, 0.35), sag = (z - mid) / (z1 - z2 + 0.5), roof = edge - (T.cargo ? 0.02 : 0.1) * sag * sag;
    const base = top(z) - 0.05;
    let y = lerp(base, roof, vv);
    if (v > 1) {
      // over the edge and up on to the roof
      const k = v - 1, zs = clamp(z, z2 + 0.25, z1 - 0.3);
      const zk = lerp(z, zs, k), sg = (zk - mid) / (z1 - z2 + 0.5);
      x *= 1 - k;
      z = zk;
      y = edge - (T.cargo ? 0.02 : 0.1) * sg * sg + 0.055 * (1 - (1 - k) ** 2.6);
    }
    return [x, y, z];
  };
}

// ------------------------------------------------------------------ a whole car
function buildCar(T, lod) {
  const body = new Mesh(), glass = new Mesh(), trim = new Mesh();
  const low = lowerBody(T, lod), gh = cabinShape(T, low.top), hi = lod === 0, mid = lod < 2;
  body.smooth(low.rows);
  // the cabin's shell
  const ts = [];
  const cnt = [[5, 5, 12, 4, 4], [3, 3, 6, 3, 2], [1, 1, 3, 1, 1]][lod], cut = [0, 0.24, 0.33, 0.67, 0.76, 1];
  cnt.forEach((n, i) => {
    for (let k = 0; k < n; k++) ts.push(lerp(cut[i], cut[i + 1], k / n));
  });
  ts.push(1);
  const vs = [[0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 0.94, 1, 1.05, 1.12, 1.25, 1.5, 1.75, 2], [0, 0.3, 0.6, 0.9, 1, 1.1, 1.3, 1.65, 2], [0, 0.5, 1, 1.25, 2]][lod];
  const ring = (v) => {
    const h = ts.map((t) => gh(t, v));
    return [...h, ...h.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z])];
  };
  body.smooth(vs.map(ring), [0, T.roof - 0.5, (T.cab[1] + T.cab[2]) / 2]);

  const S = { side: look(body, 0, 1), front: look(body, 2, 1), rear: look(body, 2, -1), top: look(body, 1, 1) };
  const far = [1, 2.4, 6][lod]; // (the coarser the surface, the further out things must lie not to sink into it)
  // a patch between two lines, laid on the surface; mirrored to the other side as well
  const patch = (M, view, lo, up, nu, nv, off, both = true) => {
    if (lod) (nu = Math.max(1, Math.ceil(nu / (lod === 1 ? 2 : 4)))), (nv = Math.max(1, Math.ceil(nv / (lod === 1 ? 2 : 4))));
    const rows = [];
    for (let j = 0; j <= nv; j++) {
      const row = [];
      for (let i = 0; i <= nu; i++) {
        const a = along(lo, i / nu), b = along(up, i / nu), k = j / nv;
        row.push(S[view](lerp(a[0], b[0], k), lerp(a[1], b[1], k), (typeof off === 'function' ? off(i / nu, k) : off) * far));
      }
      rows.push(row);
    }
    M.net(rows);
    if (both) M.net(rows.map((r) => r.map((q) => q && { p: [-q.p[0], q.p[1], q.p[2]], n: [-q.n[0], q.n[1], q.n[2]] })));
  };
  // a thin line along points
  const line = (M, view, pts, w, off, both = true, n = 14) => {
    const L = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [p, [(-(b[1] - a[1]) / l) * w * 0.5, ((b[0] - a[0]) / l) * w * 0.5]];
    });
    patch(M, view, L.map(([p, q]) => [p[0] - q[0], p[1] - q[1]]), L.map(([p, q]) => [p[0] + q[0], p[1] + q[1]]), n, 1, off, both);
  };
  const disc = (M, view, x, y, r, off, n = 14) => {
    const c = S[view](x, y, off * far);
    if (!c) return;
    for (const s of [1, -1]) {
      const m = (q) => [q[0] * s, q[1], q[2]], i0 = M.v(m(c.p), [c.n[0] * s, c.n[1], c.n[2]]), ids = [];
      for (let k = 0; k <= n; k++) {
        const q = S[view](x + Math.cos((k / n) * Math.PI * 2) * r, y + Math.sin((k / n) * Math.PI * 2) * r, off * far * 0.6) || c;
        ids.push(M.v(m(q.p), [c.n[0] * s, c.n[1], c.n[2]]));
      }
      for (let k = 0; k < n; k++) M.t(i0, ids[k], ids[k + 1]);
    }
  };

  // ---- wheel arches: a folded edge, and the dark inside
  for (const a of low.arches) for (const s of [1, -1]) {
    const c = (Math.min(...a.map((p) => p[2])) + Math.max(...a.map((p) => p[2]))) / 2;
    const r = (dx, dr) => a.map(([x, y, z]) => {
      const ny = y - T.R, nz = z - c, l = Math.hypot(ny, nz) || 1;
      return { p: [s * (x + dx), y + (ny / l) * dr, z + (nz / l) * dr], n: [0, -ny / l, -nz / l] };
    });
    (T.clad ? trim.look('plastic') : body).net([r(0.001, 0), r(-0.035, -0.006)]);
    trim.look('under').net([r(-0.035, -0.006), r(-0.4, 0)]);
    if (T.clad && mid) {
      // plastic round the arches
      const out = (dr, dx) => a.map(([x, y, z]) => {
        const ny = y - T.R, nz = z - c, l = Math.hypot(ny, nz) || 1, Y = y + (ny / l) * dr, Z = z + (nz / l) * dr, q = S.side(Z, Y);
        return { p: [s * ((q ? q.p[0] : x) + dx), Y, Z], n: [s, 0, 0] };
      });
      trim.look('plastic').net([out(0, 0.012), out(0.055, 0.012), out(0.06, 0)]);
    }
  }
  const w0 = T.W / 2, { zf, zr, zA, zB, ra, sill } = T;
  // underneath, and closing off the arches from the inside
  trim.look('under').box(-w0 + 0.12, sill - 0.03, zr + 0.25, w0 - 0.12, sill + 0.05, zf - 0.3);
  for (const z of [zA, zB]) trim.box(-w0 + 0.42, sill, z - ra, w0 - 0.42, low.top(z + (z > 0 ? ra : -ra)) - 0.16, z + ra);
  trim.box(-w0 + 0.42, sill, zB, w0 - 0.42, 0.6, zA);

  // ---- sills
  const h = (z) => low.top(z) - 0.035; // the shoulder
  if (mid) {
    const c = T.clad || 0.035;
    for (const [a, b] of [[zB + ra + 0.004, zA - ra - 0.004], [zr + 0.26, zB - ra - 0.004], [zA + ra + 0.004, zf - 0.32]])
      if (b - a > 0.05) patch(trim.look('plastic'), 'side', [[a, sill + 0.002], [b, sill + 0.002]], [[a, sill + c], [b, sill + c]], 8, 2, 0.008);
  }

  // ---- windows. seen from the side: the line of the pillars from the cabin's own shape
  const pillar = (t, v) => {
    const p = gh(t, v);
    return [p[2], p[1]];
  };
  const A = (v, d = 0) => { const p = pillar(0.33, v); return [p[0] - d, p[1]]; };
  const C = (v, d = 0) => { const p = pillar(0.67, v); return [p[0] + d, p[1]]; };
  const beltUp = 0.045, v0 = (z) => low.top(z) + beltUp;
  const roofAt = (z, dv = 0.93) => {
    // the height of the upper window line at z
    let lo = 0.33, hi2 = 0.67;
    for (let k = 0; k < 18; k++) {
      const m = (lo + hi2) / 2;
      if (gh(m, dv)[2] > z) lo = m;
      else hi2 = m;
    }
    return gh((lo + hi2) / 2, dv)[1];
  };
  const vb = 0.17, vt = 0.93, nW = 10;
  const front = A(vb, 0.0), fTop = A(vt, 0.0), rear = C(vb, T.third ? 0.03 : 0.1), rTop = C(vt, T.third ? 0.05 : 0.09);
  // the whole window band in gloss black, then the panes on it
  const span = (a0, a1, b0, b1, pad) => {
    // a pane between a0-a1 along the sill and b0-b1 along the roof (front to back)
    const lo = [], up = [];
    for (let k = 0; k <= nW; k++) {
      const z = lerp(a0, a1, k / nW), q = lerp(b0, b1, k / nW);
      lo.push([z, v0(z) + pad]);
      up.push([q, roofAt(q, vt) - pad]);
    }
    return [lo, up];
  };
  const bSplit = T.doors[1], slant = 0.05;
  const zEnd = T.cargo ? bSplit : rear[0], zEndT = T.cargo ? bSplit - 0.02 : rTop[0];
  {
    const [lo, up] = span(front[0], zEnd, fTop[0], zEndT, 0);
    if (mid) patch(trim.look('gloss'), 'side', lo, up, 18, 6, 0.004);
    const pane = (a0, a1, b0, b1) => {
      const [l, u] = span(a0, a1, b0, b1, 0.02);
      patch(glass, 'side', l, u, 8, 6, 0.009);
    };
    const cSplit = T.doors[2];
    if (!mid) pane(front[0] - 0.03, zEnd + 0.03, fTop[0] - 0.03, zEndT + 0.03);
    else if (T.cargo) pane(front[0] - 0.05, zEnd + 0.03, fTop[0] - 0.03, zEndT + 0.03);
    else if (T.doors.length === 2) {
      pane(front[0] - 0.06, bSplit + 0.03, fTop[0] - 0.03, bSplit - slant + 0.03);
      if (bSplit - 0.09 > rear[0] + 0.12) pane(bSplit - 0.03, rear[0] + 0.05, bSplit - slant - 0.03, rTop[0] + 0.03);
    } else {
      pane(front[0] - 0.06, bSplit + 0.035, fTop[0] - 0.03, bSplit - slant + 0.035);
      const last = Math.max(cSplit + 0.02, rear[0] + 0.04), lastT = Math.max(cSplit - 0.02, rTop[0] + 0.03);
      pane(bSplit - 0.035, last, bSplit - slant - 0.035, lastT);
      if (T.third && cSplit - 0.06 > rear[0] + 0.1) pane(cSplit - 0.05, rear[0] + 0.035, cSplit - 0.08, rTop[0] + 0.03);
    }
    if (hi && !T.cargo) {
      // a bright line under the windows
      line(trim.look(T.wing ? 'gloss' : 'chrome'), 'side', lo.map(([z, y]) => [z, y - 0.006]), 0.013, 0.01, true, 20);
    }
  }
  // windscreen and rear window follow the cabin's own rings
  const screen = (t0, t1, va, vb2, nu, nv, off, M) => {
    const rows = [];
    if (lod) (nu = Math.ceil(nu / (lod * 2))), (nv = Math.ceil(nv / (lod * 2)));
    for (let j = 0; j <= nv; j++) {
      const v = lerp(va, vb2, j / nv), row = [];
      for (let i = -nu; i <= nu; i++) {
        const f = Math.abs(i / nu), t = t0 === 0 ? t1 * f : 1 - (1 - t0) * f, s = i < 0 ? -1 : 1;
        const p = gh(t, v), d = 0.004, q = gh(clamp(t + (t0 === 0 ? d : -d), 0, 1), v), o = gh(t, v + d);
        const a = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], b = [o[0] - p[0], o[1] - p[1], o[2] - p[2]];
        let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const l = (Math.hypot(...n) || 1) * (n[2] * (t0 === 0 ? 1 : -1) < 0 ? -1 : 1);
        n = n.map((x) => x / l);
        row.push({ p: [(p[0] + n[0] * off) * s, p[1] + n[1] * off, p[2] + n[2] * off], n: [n[0] * s, n[1], n[2]] });
      }
      rows.push(row);
    }
    M.net(rows);
  };
  const offs = [0.006, 0.02, 0.035][lod];
  if (mid) screen(0, 0.29, 0.08, 0.965, 8, 8, offs - 0.002, trim.look('gloss'));
  screen(0, 0.28, 0.1, 0.94, 8, 8, offs + 0.004, glass);
  if (T.cargo) {
    if (mid) screen(0.8, 1, 0.24, 0.8, 6, 6, offs - 0.002, trim.look('gloss'));
    screen(0.812, 1, 0.26, 0.78, 6, 6, offs + 0.004, glass);
  } else {
    if (mid) screen(0.745, 1, 0.15, 0.94, 8, 8, offs - 0.002, trim.look('gloss'));
    screen(0.755, 1, 0.18, 0.91, 8, 8, offs + 0.004, glass);
  }

  // ---- lamps, grille and bumpers
  const yHood = low.top(zf - 0.1) - 0.09, nose = yHood; // the front edge of the bonnet
  const wF = w0 - 0.09;
  const lampF = {
    slim: { o: [[0.46, nose - 0.115], [0.62, nose - 0.13], [wF, nose - 0.1]], u: [[0.46, nose - 0.045], [0.62, nose - 0.02], [wF, nose + 0.005]], proj: [[0.6, 0.036], [0.7, 0.036]], drl: 'u' },
    round: { o: [[0.44, nose - 0.17], [0.6, nose - 0.2], [wF, nose - 0.13]], u: [[0.44, nose - 0.05], [0.6, nose - 0.01], [wF, nose + 0.01]], proj: [[0.6, 0.066]], drl: 'ring' },
    block: { o: [[0.52, nose - 0.17], [0.7, nose - 0.18], [wF, nose - 0.16]], u: [[0.52, nose - 0.03], [0.7, nose - 0.02], [wF, nose - 0.015]], proj: [[0.625, 0.042], [0.745, 0.042]], drl: 'both' },
    sweep: { o: [[0.5, nose - 0.13], [0.7, nose - 0.1], [wF - 0.02, nose + 0.0]], u: [[0.5, nose - 0.085], [0.7, nose - 0.02], [wF - 0.02, nose + 0.05]], proj: [[0.66, 0.028], [0.74, 0.028]], drl: 'o' },
    tall: { o: [[0.6, nose - 0.27], [0.72, nose - 0.28], [wF, nose - 0.22]], u: [[0.6, nose - 0.02], [0.72, nose + 0.01], [wF, nose + 0.03]], proj: [[0.72, 0.055]], drl: 'o' },
    split: { o: [[0.46, nose - 0.08], [0.65, nose - 0.085], [wF, nose - 0.06]], u: [[0.46, nose - 0.035], [0.65, nose - 0.02], [wF, nose + 0.0]], proj: [], drl: 'all', low: true },
  }[T.lamp];
  const shift = (pts, d) => pts.map(([a, b]) => [a, b + d]);
  const mixL = (a, b, k) => a.map((p, i) => [lerp(p[0], b[i][0], k), lerp(p[1], b[i][1], k)]);
  patch(trim.look(mid ? 'lampDark' : 'proj'), 'front', lampF.o, lampF.u, 12, 4, 0.006);
  if (mid) {
    const d = trim.look('drl');
    if (lampF.drl === 'u' || lampF.drl === 'both') patch(d, 'front', mixL(lampF.o, lampF.u, 0.8), mixL(lampF.o, lampF.u, 0.95), 12, 1, 0.011);
    if (lampF.drl === 'o' || lampF.drl === 'both') patch(d, 'front', mixL(lampF.o, lampF.u, 0.06), mixL(lampF.o, lampF.u, 0.24), 12, 1, 0.011);
    if (lampF.drl === 'all') patch(d, 'front', mixL(lampF.o, lampF.u, 0.25), mixL(lampF.o, lampF.u, 0.75), 12, 1, 0.011);
    for (const [x, r] of lampF.proj) {
      const y = lerp(along(lampF.o, 0.5)[1], along(lampF.u, 0.5)[1], 0.46);
      disc(trim.look(lampF.drl === 'ring' ? 'drl' : 'lampChrome'), 'front', x, y, r, 0.012, 16);
      disc(trim.look('proj'), 'front', x, y, r * 0.78, 0.018, 14);
    }
    if (lampF.low) {
      const y = nose - 0.25;
      patch(trim.look('gloss'), 'front', [[0.5, y - 0.07], [wF - 0.05, y - 0.06]], [[0.5, y + 0.06], [wF - 0.05, y + 0.06]], 8, 3, 0.006);
      for (const x of [0.57, 0.68]) disc(trim.look('proj'), 'front', x, y, 0.042, 0.014, 14);
    }
  }
  const slats = (x, y0, y1, n, look2) => {
    if (hi) for (let k = 1; k <= n; k++) {
      const y = lerp(y0, y1, k / (n + 1));
      patch(trim.look(look2), 'front', [[-x(y), y - 0.006], [0, y - 0.006], [x(y), y - 0.006]], [[-x(y), y + 0.006], [0, y + 0.006], [x(y), y + 0.006]], 12, 1, 0.016, false);
    }
  };
  const panel = (lk, view, a, y0, b, y1, off = 0.007, nu = 12, nv = 3) => patch(trim.look(lk), view, [[-a, y0], [0, y0], [a, y0]], [[-b, y1], [0, y1], [b, y1]], nu, nv, off, false);
  const g = T.grille, yL = sill + 0.07;
  if (g === 'wide') {
    panel('grille', 'front', 0.37, nose - 0.23, 0.43, nose - 0.055);
    if (hi) for (const [y, w] of [[nose - 0.235, 0.375], [nose - 0.05, 0.435]]) panel('chrome', 'front', w, y - 0.006, w, y + 0.006, 0.014, 12, 1);
    slats((y) => lerp(0.36, 0.42, (y - nose + 0.23) / 0.175), nose - 0.23, nose - 0.055, 4, 'steel');
    panel('grille', 'front', 0.52, yL, 0.6, yL + 0.115);
  } else if (g === 'tall') {
    panel('grille', 'front', 0.36, nose - 0.31, 0.42, nose - 0.05);
    slats((y) => lerp(0.35, 0.41, (y - nose + 0.31) / 0.26), nose - 0.31, nose - 0.05, 3, 'chrome');
    if (hi) for (const s of [1, -1]) patch(trim.look('chrome'), 'front', [[s * 0.355, nose - 0.315], [s * 0.415, nose - 0.045]], [[s * 0.37, nose - 0.315], [s * 0.43, nose - 0.045]], 6, 1, 0.014, false);
    panel('plastic', 'front', 0.6, sill + 0.05, 0.62, sill + 0.16);
    if (mid) panel('rail', 'front', 0.34, sill + 0.055, 0.38, sill + 0.095, 0.016);
  } else if (g === 'mouth') {
    panel('grille', 'front', 0.36, yL - 0.02, 0.42, yL + 0.13);
    if (mid) patch(trim.look('grille'), 'front', [[0.5, yL - 0.02], [0.72, yL + 0.02]], [[0.55, yL + 0.13], [0.76, yL + 0.12]], 6, 3, 0.007);
    slats((y) => 0.36, yL - 0.02, yL + 0.13, 3, 'gloss');
    if (mid) trim.look('plastic').box(-0.72, sill - 0.012, zf - 0.3, 0.72, sill + 0.012, zf - 0.02, 0.005);
  } else {
    panel('grille', 'front', 0.42, nose - 0.115, 0.42, nose - 0.075);
    panel('grille', 'front', 0.5, yL + 0.01, 0.56, yL + 0.17);
    slats((y) => 0.5, yL + 0.01, yL + 0.17, 3, 'plastic');
  }
  // fog lamps in the corners of the bumper
  if (mid && g !== 'mouth') {
    const y = yL + 0.08;
    patch(trim.look('gloss'), 'front', [[0.64, y - 0.045], [wF - 0.06, y - 0.035]], [[0.66, y + 0.045], [wF - 0.06, y + 0.055]], 5, 2, 0.007);
    if (hi) disc(trim.look('lampChrome'), 'front', 0.7, y, 0.022, 0.012, 10);
  }

  // the back
  const yd = low.top(zr + 0.12) - 0.1, wR = w0 - 0.09;
  const tail = {
    wide: [[[0.4, yd - 0.12], [0.6, yd - 0.15], [wR, yd - 0.13]], [[0.4, yd - 0.03], [0.6, yd - 0.01], [wR, yd + 0.0]]],
    tall: [[[0.56, yd - 0.24], [0.68, yd - 0.27], [wR, yd - 0.24]], [[0.52, yd - 0.02], [0.68, yd - 0.0], [wR, yd + 0.01]]],
    bar: [[[0.46, yd - 0.11], [0.62, yd - 0.13], [wR, yd - 0.09]], [[0.46, yd - 0.045], [0.62, yd - 0.03], [wR, yd - 0.01]]],
    post: [[[0.76, yd - 0.34], [0.8, yd - 0.34], [wR + 0.01, yd - 0.32]], [[0.76, yd - 0.01], [0.8, yd - 0.01], [wR + 0.01, yd - 0.01]]],
  }[T.tail];
  patch(trim.look('redLens'), 'rear', tail[0], tail[1], 12, 5, 0.006);
  if (mid) {
    const band = (a, b) => patch(trim.look('redBar'), 'rear', mixL(tail[0], tail[1], a), mixL(tail[0], tail[1], b), 12, 1, 0.011);
    if (T.tail === 'bar') {
      band(0.3, 0.7);
      panel('gloss', 'rear', 0.46, yd - 0.11, 0.46, yd - 0.045, 0.006);
      panel('redBar', 'rear', 0.45, yd - 0.085, 0.45, yd - 0.067, 0.011, 12, 1);
    } else {
      band(0.72, 0.9);
      band(0.12, 0.26);
      const m = mixL(tail[0], tail[1], 0.36), k = mixL(tail[0], tail[1], 0.6), at = (L, a, b) => [along(L, a), along(L, b)];
      patch(trim.look('lampChrome'), 'rear', at(m, 0.12, 0.42), at(k, 0.12, 0.42), 3, 1, 0.01);
      patch(trim.look('amber'), 'rear', at(m, 0.46, 0.7), at(k, 0.46, 0.7), 3, 1, 0.01);
    }
    // the bumper's lower part, reflectors, exhausts
    panel('plastic', 'rear', 0.66, sill + 0.045, 0.62, sill + 0.18, 0.008);
    patch(trim.look('reflector'), 'rear', [[0.56, sill + 0.215], [0.72, sill + 0.215]], [[0.56, sill + 0.24], [0.72, sill + 0.24]], 3, 1, 0.009);
    if (!T.cargo) for (const x of T.wing ? [-0.5, -0.38, 0.38, 0.5] : [-0.48, 0.48]) {
      trim.look('steel').pipe(x, sill + 0.06, zr + 0.015, zr + 0.3, 0.042, hi ? 14 : 8);
      trim.look('under').pipe(x, sill + 0.06, zr + 0.03, zr + 0.031, 0.036, hi ? 14 : 8);
    }
    // brake light high up on the rear window
    if (hi && !T.cargo) {
      const p = gh(1, 0.96);
      trim.look('redBar').box(-0.13, p[1] - 0.008, p[2] - 0.012, 0.13, p[1] + 0.008, p[2] + 0.03, 0.003);
    }
  }

  // ---- seams, handles, badges
  if (mid) {
    const sw = hi ? 0.008 : 0.012, so = 0.0035, D = T.doors, yBot = sill + (T.clad || 0.035) + 0.03;
    const seam = (view, pts, both = true, n = 14) => line(trim.look('seam'), view, pts, sw, so, both, n);
    // front edge of the front door, the middle, and the rear edge (bent round the wheel arch)
    seam('side', [[D[0], yBot], [D[0] + 0.015, 0.6], [D[0] - 0.02, h(D[0]) - 0.02]]);
    seam('side', [[D[1] + 0.01, yBot], [D[1], 0.7], [D[1] - 0.005, h(D[1]) - 0.02]]);
    seam('side', [[D[0], yBot], [D[1] + 0.01, yBot]]);
    if (D[2]) {
      const e = [];
      const r = ra + 0.075, y0 = T.R + r * 0.35, a0 = Math.asin(clamp((y0 - T.R) / r, -1, 1));
      e.push([zB + r * Math.cos(Math.asin(clamp((yBot - T.R) / r, -1, 1))), yBot]);
      for (let k = 0; k <= 6; k++) {
        const a = lerp(a0, 1.15, k / 6);
        e.push([zB + r * Math.cos(a), T.R + r * Math.sin(a)]);
      }
      e.push([D[2] - 0.02, h(D[2]) - 0.02]);
      seam('side', e, true, 24);
      seam('side', [[D[1] + 0.01, yBot], [e[0][0], yBot]]);
    }
    if (T.slide) {
      const [a, b] = T.slide, y1 = 1.83;
      seam('side', [[a, yBot], [a, 1.1], [a, y1]], true, 20);
      seam('side', [[b, 0.85], [b, 1.2], [b, y1]], true, 20);
      seam('side', [[a, y1], [b, y1]]);
      seam('side', [[zB + 0.5, 1.13], [-2.2, 1.13]]);
    }
    // the bonnet and the boot
    seam('top', [[0.7 * w0 / 0.92, T.hood], [0.72 * w0 / 0.92, zA], [0.6 * w0 / 0.92, zf - 0.28]]);
    seam('front', [[-0.6 * w0 / 0.92, nose + 0.01], [0, nose - 0.012], [0.6 * w0 / 0.92, nose + 0.01]], false);
    const bt = T.cargo ? 0.75 : 0.62;
    if (T.cargo) {
      seam('rear', [[0, sill + 0.22], [0, 1.9]], false, 20);
      seam('rear', [[0.74, sill + 0.24], [0.74, 1.0]]);
    } else {
      if (T.boot) seam('top', [[bt + 0.06, T.boot], [bt + 0.04, zr + 0.2]]);
      seam('rear', [[-bt, sill + 0.27], [0, sill + 0.26], [bt, sill + 0.27]], false);
      seam('rear', [[bt, sill + 0.27], [bt - 0.005, yd - 0.2]]);
    }
    // handles: a lens-shaped bulge in the paint, with a dark hollow behind it
    const handle = (z) => {
      const y = h(z) - (T.cargo ? 0.13 : 0.135), a = z + 0.09, b = z - 0.09, bulge = (u, v) => 0.004 + 0.026 * Math.sin(Math.PI * u) ** 0.5 * Math.sin(Math.PI * v) ** 0.6;
      patch(trim.look('seam'), 'side', [[a - 0.02, y - 0.022], [b + 0.02, y - 0.022]], [[a - 0.02, y + 0.012], [b + 0.02, y + 0.012]], 4, 1, 0.002);
      patch(body, 'side', [[a, y - 0.013], [b, y - 0.013]], [[a, y + 0.013], [b, y + 0.013]], 8, 4, bulge);
    };
    if (hi) {
      for (let k = 1; k < Math.min(3, D.length); k++) handle(D[k] + 0.17);
      if (T.slide) handle(T.slide[0] - 0.17);
      // fuel cap, indicator on the wing, wipers, the sun's name badge
      const fz = zB - 0.12, fy = Math.min(h(zB) - 0.16, T.R + ra + 0.17), q = 0.065;
      if (fy - q > T.R + ra + 0.02) line(trim.look('seam'), 'side', [[fz - q, fy - q], [fz + q, fy - q], [fz + q, fy + q], [fz - q, fy + q], [fz - q, fy - q]], 0.006, 0.002, false, 24);
      for (const s of [1, -1]) {
        const w = [];
        for (let k = 0; k <= 8; k++) {
          const p = gh(0.2 * (k / 8), 0.12 + 0.05 * Math.sin((k / 8) * Math.PI));
          w.push([(p[0] - 0.05) * s, p[1] + 0.012, p[2] + 0.016]);
        }
        const up = [0, 0.8, 0.6];
        trim.look('plastic').net([w.map((p) => ({ p, n: up })), w.map((p) => ({ p: [p[0], p[1] + 0.012, p[2] - 0.006], n: up }))]);
      }
      const b = S.front(0, nose - 0.03, 0.004);
      if (b) trim.look('chrome').blob([0, b.p[1], b.p[2]], [0.034, 0.034, 0.012], 12, 6, 1);
      const c = S.rear(0, yd - (T.tail === 'bar' ? 0.02 : 0.05), 0.004);
      if (c) trim.look('chrome').blob([0, c.p[1], c.p[2]], [0.034, 0.034, 0.01], 12, 6, 1);
    }
  }

  // ---- mirrors
  {
    const p = gh(0.34, 0.2), z = p[2] - 0.06, y = p[1] + 0.045, x = p[0] + 0.05, big = T.cargo ? 1.5 : 1;
    for (const s of [1, -1]) {
      if (mid) trim.look('plastic').box(Math.min(s * (x - 0.09), s * (x + 0.07)), y - 0.055, z - 0.03, Math.max(s * (x - 0.09), s * (x + 0.07)), y - 0.03, z + 0.03, 0.008);
      (T.cargo ? trim.look('plastic') : body).blob([s * (x + 0.1), y + 0.012 * big, z], [0.1, 0.062 * big, 0.062], [16, 8, 5][lod], [10, 5, 3][lod], 0.62);
      if (hi) {
        const Q = (a, b) => ({ p: [s * (x + 0.1) + a * 0.082, y + 0.012 * big + b * 0.047 * big, z - 0.0635], n: [0, 0, -1] });
        glass.net([[Q(-1, -1), Q(1, -1)], [Q(-1, 1), Q(1, 1)]]);
      }
    }
  }

  // ---- on the roof
  if (T.rails && mid) for (const s of [1, -1]) {
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const z = lerp(T.cab[1] - 0.25, T.cab[2] + 0.22, k / 8), q = S.top(T.wr - 0.1, z);
      if (q) pts.push([s * (T.wr - 0.1), q.p[1] + 0.045 * Math.min(1, Math.sin((k / 8) * Math.PI) * 3), z]);
    }
    const r = 0.013, ringAt = (p) => Array.from({ length: 7 }, (_, j) => {
      const a = (j / 6) * Math.PI * 2;
      return { p: [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r, p[2]], n: [Math.cos(a), Math.sin(a), 0] };
    });
    trim.look('rail').net(pts.map(ringAt));
  }
  if (T.spoiler && mid) {
    // a lip that carries the roof on over the rear window
    const rows = [];
    for (const [d, y] of [[0.12, 0.012], [-0.03, 0.012], [-0.13, -0.006], [-0.135, -0.026], [0.02, -0.05]]) {
      const row = [];
      for (let i = -6; i <= 6; i++) {
        const f = i / 6, w = T.wr * 0.86, q = gh(1 - 0.24 * Math.abs(f), 1);
        row.push([w * f, q[1] + 0.045 * (1 - Math.abs(f) ** 3) + y, q[2] + d]);
      }
      rows.push(row);
    }
    body.smooth(rows, [0, T.roof - 0.03, T.cab[2]]);
  }
  if (T.wing) {
    const y = low.top(zr + 0.2) + 0.17, z = zr + 0.2;
    if (mid) for (const s of [0.5, -0.5]) trim.look('gloss').box(s - 0.012, y - 0.2, z - 0.05, s + 0.012, y, z + 0.06, 0.004);
    body.blob([0, y, z], [0.78, 0.018, 0.13], [16, 10, 6][lod], [6, 4, 2][lod], 0.75);
  }
  if (hi && !T.wing) {
    const z = T.cab[2] + 0.22, q = S.top(0, z);
    if (q) body.blob([0, q.p[1] + 0.008, z], [0.016, 0.034, 0.08], 8, 6, 1);
  }

  const out = { body: body.geometry(), glass: glass.geometry(), trim: trim.geometry() };
  if (lod === 0) {
    // what the game wants to know: where the plates sit, how wide and high it is
    const pl = (view, y) => [y - 0.0775, y + 0.0775].map((k) => (S[view](0, k, 0.012) || S[view](0, y, 0.012)).p);
    const yf = Math.max(sill + 0.145, g === 'tall' ? nose - 0.4 : g === 'mouth' ? yL + 0.055 : lerp(yL + 0.17, nose - 0.24, 0.5)), yr = T.tail === 'bar' ? yd - 0.23 : T.cargo ? 0.72 : lerp(sill + 0.3, yd - 0.06, 0.45);
    out.info = {
      L: zf - zr, W: T.W, zf, zr, zA, zB, wheelR: T.R, ra, rim: T.rim, track: w0 - 0.14, plate: [...pl('front', yf), ...pl('rear', yr)],
      door: S.side(0, 0.66).p[0], bar: S.top(0, -0.3).p[1], cabin: [[T.cab[0], low.top(T.cab[0])], [T.cab[1], T.roof], [T.cab[2], T.roof], [T.cab[3], low.top(T.cab[3])]],
    };
  }
  return out;
}

// ------------------------------------------------------------------ wheels (0.34 m high, the outside towards +x)
function buildWheel(kind, lod) {
  const M = new Mesh(), n = [40, 20, 12][lod], rim = RIMS[kind];
  // turned round the axle: [x, r] points from the inside out
  const lathe = (pts) => {
    const rows = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / l, nr = (b[0] - a[0]) / l;
      rows.push(Array.from({ length: n + 1 }, (_, j) => {
        const t = (j / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        return { p: [pts[i][0], pts[i][1] * c, pts[i][1] * s], n: [nx, nr * c, nr * s] };
      }));
    }
    M.net(rows);
  };
  const r0 = kind === 3 ? 0.252 : kind === 4 ? 0.21 : 0.237; // the rim's edge
  M.look('tyre');
  lathe(lod < 2 ? [[-0.105, 0.2], [-0.118, 0.27], [-0.108, 0.318], [-0.085, 0.337], [0, 0.34], [0.085, 0.337], [0.108, 0.318], [0.119, 0.28], [0.112, r0]] : [[-0.11, 0.2], [-0.1, 0.33], [0.1, 0.33], [0.112, r0]]);
  if (lod === 0) {
    // grooves in the tread
    M.look('under');
    for (const x of [-0.045, 0, 0.045]) lathe([[x - 0.004, 0.3405], [x + 0.004, 0.3405]]);
  }
  M.look(rim);
  lathe([[0.112, r0 + 0.004], [0.12, r0 - 0.003], [0.112, r0 - 0.014]]);
  {
    // the inside of the barrel, facing the axle
    const rows = [[0.112, r0 - 0.014], [0.02, r0 - 0.03], [-0.07, r0 - 0.034]].map(([x, r]) => Array.from({ length: n + 1 }, (_, j) => {
      const t = (j / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      return { p: [x, r * c, r * s], n: [0.2, -c, -s] };
    }));
    M.net(rows);
  }
  const face = (x, a, b, lk) => {
    M.look(lk);
    M.net([a, b].map((r) => Array.from({ length: n + 1 }, (_, j) => {
      const t = (j / n) * Math.PI * 2;
      return { p: [x, r * Math.cos(t), r * Math.sin(t)], n: [1, 0, 0] };
    })));
  };
  face(-0.06, 0, r0 - 0.03, 'under');
  face(-0.005, 0.05, r0 * 0.74, 'disc');
  if (lod === 0 && kind !== 4) {
    M.look(kind === 3 ? 'caliper' : 'hub');
    const rows = [r0 * 0.5, r0 * 0.8].map((r) => Array.from({ length: 7 }, (_, j) => {
      const t = 0.35 + (j / 6) * 0.75;
      return { p: [0.02, r * Math.cos(t), r * Math.sin(t)], n: [1, 0, 0] };
    }));
    M.net(rows);
  }
  // a spoke from the hub to the rim: flat on the front, sloping in at the sides
  const spoke = (a, wIn, wOut, twist = 0, xIn = 0.075, xOut = 0.1, depth = 0.045) => {
    const rows = [];
    const steps = [5, 2, 1][lod];
    for (let k = 0; k <= steps; k++) {
      const f = k / steps, r = lerp(0.035, r0 - 0.01, f), w = lerp(wIn, wOut, f) / 2, x = lerp(xIn, xOut, f * f) - 0.012 * Math.sin(Math.PI * f), A2 = a + twist * f;
      const c = Math.cos(A2), s = Math.sin(A2);
      rows.push([[-1, x - depth], [-0.72, x], [0.72, x], [1, x - depth]].map(([q, X]) => [X, r * c - q * w * s, r * s + q * w * c]));
    }
    // (flat faces: every strip has its own normals)
    for (let j = 0; j < 3; j++) M.smooth(rows.map((r) => [r[j], r[j + 1]]), [-0.4, r0 * 0.5 * Math.cos(a + twist / 2), r0 * 0.5 * Math.sin(a + twist / 2)]);
  };
  M.look(rim);
  const T2 = Math.PI * 2;
  if (kind === 0) for (let k = 0; k < 5; k++) for (const s of [-1, 1]) spoke((k / 5) * T2 + s * 0.13, 0.026, 0.03, s * 0.09);
  if (kind === 1) for (let k = 0; k < 10; k++) spoke((k / 10) * T2, 0.024, 0.02, 0);
  if (kind === 2) for (let k = 0; k < 5; k++) spoke((k / 5) * T2, 0.062, 0.105, 0);
  if (kind === 3) for (let k = 0; k < 7; k++) for (const s of [0, 1]) spoke((k / 7) * T2, 0.024, 0.02, s ? 0.2 : -0.2, 0.06, 0.106);
  if (kind === 4) {
    lathe([[0.05, 0.03], [0.078, 0.07], [0.082, 0.1], [0.055, 0.14], [0.05, 0.175], [0.075, r0 - 0.008]].reverse());
    if (lod < 2) for (let k = 0; k < 10; k++) {
      const a = (k / 10) * T2, c = [0.0555, 0.158 * Math.cos(a), 0.158 * Math.sin(a)];
      M.look('under').blob(c, [0.006, 0.013, 0.013], 8, 4, 1);
    }
  }
  // the hub, its cap and the bolts
  const hx = kind === 4 ? 0.09 : 0.08;
  M.look(kind === 4 ? 'hub' : rim);
  lathe([[hx - 0.05, 0.062], [hx, 0.055], [hx + 0.006, 0.03], [hx + 0.008, 0.0005]].reverse());
  if (lod === 0) {
    M.look('gloss');
    face(hx + 0.0095, 0.0005, 0.024, 'gloss');
    for (let k = 0; k < 5; k++) {
      const a = ((k + 0.5) / 5) * T2;
      M.look('hub').blob([hx + 0.003, 0.042 * Math.cos(a), 0.042 * Math.sin(a)], [0.006, 0.007, 0.007], 6, 4, 1);
    }
  }
  return M.geometry();
}

let made = null;
// every body type (in the order of names) and all the wheels, nearest level of detail first
export function carModels(names) {
  if (made) return made;
  made = {
    cars: names.map((k) => {
      const lods = [0, 1, 2].map((l) => buildCar(TYPES[k], l));
      return { ...lods[0].info, lods };
    }),
    wheels: RIMS.map((_, i) => [0, 1, 2].map((l) => buildWheel(i, l))),
  };
  return made;
}

// The trim's material: reads what every vertex is made of (aMat), and how brightly each car's lamps shine (iGlow).
export function trimMaterial(lamps) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aMat;\nvarying vec4 vMat;\n${lamps ? 'attribute vec2 iGlow;\nvarying vec2 vGlow;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n\tvMat = aMat;\n${lamps ? '\tvGlow = iGlow;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vMat;\n${lamps ? 'varying vec2 vGlow;' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;');
    if (lamps)
      sh.fragmentShader = sh.fragmentShader
        // (iGlow below zero: a burnt-out wreck, sooty all over)
        .replace('#include <color_fragment>', '#include <color_fragment>\n\tfloat burnt = step( vGlow.x, -0.5 );\n\tdiffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.02, 0.018, 0.016 ), burnt );')
        .replace('float roughnessFactor = vMat.x;', 'float roughnessFactor = mix( vMat.x, 0.9, burnt );')
        .replace('float metalnessFactor = vMat.y;', 'float metalnessFactor = vMat.y * ( 1.0 - burnt );')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += ( 1.0 - burnt ) * ( vec3( 1.0, 0.95, 0.86 ) * vMat.z * vGlow.x + vec3( 1.0, 0.035, 0.025 ) * vMat.w * vGlow.y );');
  };
  m.customProgramCacheKey = () => 'car-trim-' + !!lamps;
  return m;
}
