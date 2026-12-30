// The hills north and south of the town: Vista Hills, Laguna Heights and their neighbours. No street
// grid here: the roads wind round the hills, and every house stands on its own terrace, turned the way
// its bit of road runs. There are little village shops too, and they are real shops like in town.
//   plan()   lays out the roads and the lots and cuts them into the land (terrain.js)
//   build()  draws the roads, the lots, the houses and the land itself
//   hillAt() the height of a road or a pavement up here (null: not on one)
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { GB, col, lean, place, setGround } from './geo.js';
import { rng, clamp, lerp, smoothstep } from './util.js';
import { X0, ZE, PITCH, AIRPORT, HWY, LINKS, hwDist, hillEdge, movedOut, inPortal } from './layout.js';
import { nearRibbon } from './roads.js';
import { CELL, OX, OZ, GX, GZ, FAR_CELL, smoothH, groundH, smooth, ground, farH } from './terrain.js';
import * as Hs from './houses.js';
import { local } from './places.js';

const HALF = 4, WALK = 6; // the road is 8 m wide, with a pavement of 2 m on each side
export const ROADS = [], LOTS = [];
// loop roads: middle, size, how wobbly, name
const LOOPS = [
  { x: -42, z: -1530, rx: 76, rz: 195, a: 0.05, p: 0.4, b: 0.04, q: 1.2, name: 'Vista Hills' },
  { x: -294, z: -1920, rx: 78, rz: 235, a: 0.05, p: 2.1, b: 0.05, q: 0.3, name: 'Vista Hills' },
  { x: -905, z: -1755, rx: 215, rz: 205, a: 0.13, p: 1.0, b: 0.07, q: 2.2, name: 'Eagle Ridge' },
  { x: 160, z: -1710, rx: 37, rz: 330, a: 0.03, p: 0, b: 0.03, q: 1, name: 'Seaview' },
  { x: -550, z: -1580, rx: 84, rz: 190, a: 0.07, p: 0.8, b: 0.06, q: 1.9, name: 'Cypress Canyon' },
  { x: -42, z: 1732, rx: 76, rz: 240, a: 0.05, p: 1.7, b: 0.04, q: 0.5, name: 'Laguna Heights' },
  { x: -294, z: 1382, rx: 80, rz: 190, a: 0.05, p: 0.2, b: 0.05, q: 2.6, name: 'Laguna Heights' },
  { x: -900, z: 1642, rx: 225, rz: 225, a: 0.12, p: 2.6, b: 0.08, q: 0.9, name: 'Mirador' },
  { x: 160, z: 1552, rx: 37, rz: 340, a: 0.03, p: 1, b: 0.03, q: 2, name: 'Seaview' },
  { x: -552, z: 1752, rx: 86, rz: 200, a: 0.06, p: 1.9, b: 0.06, q: 0.4, name: 'Orange Grove' },
].map((L) => ({ ...L, z: movedOut(L.z) }));
// roads between a loop and an avenue ([loop, angle, avenue's x]) or another loop ([loop, angle, loop, angle])
const SPURS = [
  [0, 0.1, 84], [0, 3.0, -168], [1, 0.4, -168], [1, 2.8, -420], [3, 2.7, 84], [3, 3.6, 84], [4, 0.2, -420], [2, 0.35, 4, 3.0],
  [5, -0.3, 84], [5, 3.4, -168], [6, 0.2, -168], [6, 3.3, -420], [8, 2.6, 84], [8, 3.7, 84], [9, 0.1, -420], [7, 0.1, 9, 3.3],
];

const CELLS = new Map(); // the pieces of road in squares of 24 m
const key = (a, b) => a * 4096 + b;
const onLoop = (L, t) => {
  const k = 1 + L.a * Math.sin(2 * t + L.p) + L.b * Math.sin(3 * t + L.q);
  return [L.x + Math.cos(t) * L.rx * k, L.z + Math.sin(t) * L.rz * k];
};
// points at an even distance along a line
function even(pts, step, closed) {
  const src = closed ? [...pts, pts[0]] : pts;
  let len = 0;
  const at = [0];
  for (let i = 1; i < src.length; i++) at.push((len += Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1])));
  const n = Math.max(2, Math.round(len / step)), out = [];
  for (let k = 0, i = 1; k < (closed ? n : n + 1); k++) {
    const s = (len * k) / n;
    while (i < src.length - 1 && at[i] < s) i++;
    const t = (s - at[i - 1]) / (at[i] - at[i - 1] || 1);
    out.push([lerp(src[i - 1][0], src[i][0], t), lerp(src[i - 1][1], src[i][1], t)]);
  }
  return out;
}
function road(pts, closed, name) {
  const R = { pts, closed, name, h: [], n: [], gaps: [], id: ROADS.length };
  const N = pts.length, P = (i) => (closed ? pts[(i + N) % N] : pts[clamp(i, 0, N - 1)]);
  for (let i = 0; i < N; i++) {
    const a = P(i - 1), b = P(i + 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    R.n.push([-(b[1] - a[1]) / l, (b[0] - a[0]) / l]); // to the right of the way the points run
    let h = 0;
    for (let k = -3; k <= 3; k++) h += smooth(P(i + k)[0], P(i + k)[1]);
    R.h.push(h / 7);
  }
  // no bumps
  for (let it = 0; it < 6; it++) {
    const old = R.h.slice(), H = (i) => (closed ? old[(i + N) % N] : old[clamp(i, 0, N - 1)]);
    for (let i = 0; i < N; i++) R.h[i] = (H(i - 1) + 2 * H(i) + H(i + 1)) / 4;
  }
  R.segs = closed ? N : N - 1;
  ROADS.push(R);
  return R;
}
function index(R) {
  const N = R.pts.length;
  for (let i = 0; i < R.segs; i++) {
    const a = R.pts[i], b = R.pts[(i + 1) % N];
    const S = { R, i, ax: a[0], az: a[1], bx: b[0], bz: b[1], ha: R.h[i], hb: R.h[(i + 1) % N] };
    for (let cx = Math.floor((Math.min(a[0], b[0]) - 30) / 24); cx <= Math.floor((Math.max(a[0], b[0]) + 30) / 24); cx++)
      for (let cz = Math.floor((Math.min(a[1], b[1]) - 30) / 24); cz <= Math.floor((Math.max(a[1], b[1]) + 30) / 24); cz++) {
        const k = key(cx + 200, cz + 200);
        if (!CELLS.has(k)) CELLS.set(k, []);
        CELLS.get(k).push(S);
      }
  }
}
// the nearest road (within 30 m): how far to its middle, and its height there
const NEAR = { d: 1e9, h: 0, R: null, i: 0, side: 0 };
function nearRoad(x, z, only = null, skip = null) {
  NEAR.d = 1e9;
  NEAR.R = null;
  const arr = CELLS.get(key(Math.floor(x / 24) + 200, Math.floor(z / 24) + 200));
  if (arr)
    for (const S of arr) {
      if ((only && S.R !== only) || S.R === skip) continue;
      const dx = S.bx - S.ax, dz = S.bz - S.az;
      const t = clamp(((x - S.ax) * dx + (z - S.az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const ex = x - S.ax - dx * t, ez = z - S.az - dz * t, d = Math.hypot(ex, ez);
      if (d < NEAR.d) {
        NEAR.d = d;
        NEAR.h = S.ha + (S.hb - S.ha) * t;
        NEAR.R = S.R;
        NEAR.i = S.i;
        NEAR.side = dx * ez - dz * ex > 0 ? 1 : 0;
      }
    }
  return NEAR;
}
const isGap = (R, i, side) => R.gaps.some((g) => g.side === side && Math.min(Math.abs(i - g.i), R.pts.length - Math.abs(i - g.i)) <= 1);
export function hillAt(x, z) {
  if (Math.abs(z) < 950) return null;
  const n = nearRoad(x, z);
  if (n.d > WALK) return null;
  if (n.d <= HALF) return n.h;
  const { h, R, i, side } = n;
  if (!R.closed) return h - 0.04;
  return isGap(R, i, side) ? h : h + 0.15;
}
export function hillPlace(x, z) {
  let best = null, bd = 1;
  for (const L of LOOPS) {
    const d = Math.hypot((x - L.x) / (L.rx + 70), (z - L.z) / (L.rz + 70));
    if (d < bd) {
      bd = d;
      best = L.name;
    }
  }
  return best;
}
// free land for a tree?
export function hillFree(x, z, pad = 3) {
  if (Math.abs(z) < 950) return true;
  if (nearRoad(x, z).d < WALK + pad) return false;
  return !LOTS.some((l) => Math.abs(l.x - x) < 24 && Math.abs(l.z - z) < 24 && inLot(l, x, z, pad) );
}
function lotLocal(l, x, z) {
  const dx = x - l.x, dz = z - l.z;
  return [dx * l.c - dz * l.s, dx * l.s + dz * l.c];
}
// a lot's own coordinates: x along the road (-W/2 .. W/2), z from the back (-D) to the front (0)
const lotDist = (l, x, z) => {
  const [a, b] = lotLocal(l, x, z);
  return Math.hypot(Math.max(Math.abs(a) - l.W / 2, 0), Math.max(-l.D - b, 0, b));
};
const inLot = (l, x, z, pad) => lotDist(l, x, z) < pad;

const corners = (l, m = 0) => [[-l.W / 2 - m, m], [l.W / 2 + m, m], [l.W / 2 + m, -l.D - m], [-l.W / 2 - m, -l.D - m]].map(([a, b]) => [l.x + a * l.c + b * l.s, l.z - a * l.s + b * l.c]);
function overlap(A, B) {
  const a = corners(A, 0.4), b = corners(B, 0.4);
  for (const l of [A, B])
    for (const [ax, az] of [[l.c, -l.s], [l.s, l.c]]) {
      const p = a.map((q) => q[0] * ax + q[1] * az), r = b.map((q) => q[0] * ax + q[1] * az);
      if (Math.max(...p) <= Math.min(...r) || Math.max(...r) <= Math.min(...p)) return false;
    }
  return true;
}
function lotOk(l) {
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++) {
      const a = (i / 4 - 0.5) * l.W, b = (-j / 4) * l.D;
      const x = l.x + a * l.c + b * l.s, z = l.z - a * l.s + b * l.c;
      if (i && i < 4 && j && j < 4) continue;
      if (nearRoad(x, z).d < WALK + 0.1) return false;
      for (const k of [1, 4, 7]) if (Math.abs(x - (X0 + k * PITCH)) < 9) return false;
      if (hwDist(x, z) > -HWY.HW - 14 || x > 234 || Math.abs(z) < hillEdge(z) + 112) return false;
      if (x < AIRPORT.x1 + 20 && Math.abs(z) < AIRPORT.z1 + 30) return false;
    }
  return !LOTS.some((o) => Math.hypot(o.x - l.x, o.z - l.z) < 55 && overlap(o, l));
}

export function plan() {
  if (ROADS.length) return;
  const r = rng(4711);
  const loops = LOOPS.map((L) => {
    const pts = [];
    for (let k = 0; k < 240; k++) pts.push(onLoop(L, (k / 240) * Math.PI * 2));
    const R = road(even(pts, 6, true), true, L.name);
    index(R);
    return R;
  });
  for (const [a, ta, b, tb] of SPURS) {
    const p = onLoop(LOOPS[a], ta), other = tb === undefined ? null : onLoop(LOOPS[b], tb);
    const q = other || [b + Math.sign(p[0] - b) * 5.5, p[1] + (p[0] - b) * 0.25 * Math.sign(LOOPS[a].z)];
    const line = [];
    for (let k = 0; k <= 20; k++) {
      const t = k / 20, w = other ? Math.sin(t * Math.PI) * 14 : 0;
      line.push([lerp(p[0], q[0], t), lerp(p[1], q[1], smoothstep(0, 1, t)) + w]);
    }
    const ends = [loops[a], other ? loops[b] : null].map((R, e) => {
      const at = e ? q : p, from = e ? line[17] : line[3];
      if (!R) return smooth(at[0], at[1]) + 0.03;
      const n = nearRoad(at[0], at[1], R), h = n.h, i = n.i;
      const d = R.n[i];
      R.gaps.push({ i, side: (from[0] - at[0]) * d[0] + (from[1] - at[1]) * d[1] > 0 ? 1 : 0 });
      return h;
    });
    const S = road(even(line, 4, false), false, LOOPS[a].name), N = S.pts.length;
    // level with the roads it joins
    const lin = S.h.slice();
    for (let i = 0; i < N; i++) {
      const da = i * 4, db = (N - 1 - i) * 4;
      const wa = 1 - smoothstep(3, 22, da), wb = 1 - smoothstep(3, 22, db);
      S.h[i] = lerp(lin[i], (ends[0] * wa + ends[1] * wb) / Math.max(wa + wb, 1e-6), clamp(wa + wb, 0, 1)) - (i < 2 ? 0.02 : 0);
    }
    index(S);
  }
  // lots along both sides of the loops
  for (const R of loops) {
    const N = R.pts.length, len = N * 6;
    let n = 0;
    for (const side of [1, -1]) {
      let s = r.range(4, 14);
      while (s < len - 12) {
        const W = r.range(15.5, 21), D = r.range(21, 25);
        const i = Math.floor((s + W / 2) / 6) % N, p = R.pts[i], nn = R.n[i];
        let done = false;
        for (const off of [6.3, 7.4, 9]) {
          const nx = nn[0] * side, nz = nn[1] * side; // away from the road
          const rot = Math.atan2(-nx, -nz) + r.range(-0.07, 0.07);
          const l = { x: p[0] + nx * off, z: p[1] + nz * off, W, D, rot, c: Math.cos(rot), s: Math.sin(rot), y: R.h[i], R, i };
          if (!lotOk(l)) continue;
          // the shops of the village: a few lots next to the roads in
          l.shop = R.gaps.some((g) => Math.min(Math.abs(g.i - i), N - Math.abs(g.i - i)) < 9);
          LOTS.push(l);
          done = true;
          n++;
          break;
        }
        s += done ? W + r.range(1.5, r() < 0.25 ? 30 : 9) : 7;
      }
    }
    void n;
  }
  // (no houses where the ramps of the expressway are)
  for (let i = LOTS.length - 1; i >= 0; i--) {
    const l = LOTS[i];
    const pts = [];
    for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) pts.push([(a / 4 - 0.5) * l.W, (-b / 4) * l.D]);
    if (pts.some(([a, b]) => nearRibbon(l.x + a * l.c + b * l.s, l.z - a * l.s + b * l.c, 5))) LOTS.splice(i, 1);
  }
  // cut the roads and the lots into the hills
  for (let j = 1; j < GZ - 1; j++) {
    const z = OZ + j * CELL;
    if (Math.abs(z) < ZE + 98) continue;
    for (let i = 1; i < GX - 1; i++) {
      const x = OX + i * CELL, k = j * GX + i;
      let h = smoothH[k];
      if ([1, 4, 7].some((a) => Math.abs(x - (X0 + a * PITCH)) < 7)) {
        // (an avenue: only cut where it climbs to its bridge)
        const rb = nearRibbon(x, z, 26);
        if (rb && !LINKS.some((L) => x > L.x0 - 2 && x < L.x1 + 2 && z > L.z0 - 6 && z < L.z1 + 6)) groundH[k] = Math.min(h, rb.y - 0.6 + Math.max(0, rb.d - 7) * 0.45);
        continue;
      }
      const n = nearRoad(x, z);
      const rd = n.d, rh = n.h - 0.3;
      let ld = 1e9, lh = 0;
      for (const l of LOTS) {
        if (Math.abs(l.x - x) > 48 || Math.abs(l.z - z) > 48) continue;
        const d = lotDist(l, x, z);
        if (d < ld) {
          ld = d;
          lh = l.y - 0.2;
        }
      }
      if (ld < 20) h = lerp(lh, h, smoothstep(7, 20, ld));
      if (rd < 30) {
        const w = 1 - smoothstep(13, 28, rd);
        h = ld < 9 && rd < 15 ? Math.min(rh, lh) : lerp(h, rh, ld < 9 ? 0 : w);
      }
      // never up through a ramp
      const rb = nearRibbon(x, z, 26);
      if (rb) h = Math.min(h, rb.y - 0.6 + Math.max(0, rb.d - 7) * 0.45);
      groundH[k] = h;
    }
  }
}

export class Hills {
  constructor(city) {
    this.city = city;
    city.builders.push((r) => this.build(r));
    city.mapPainters.push((g, rect, k, layer) => this.drawMap(g, rect, k, layer));
    const nav = city.onNav;
    city.onNav = (...a) => {
      if (nav) nav(...a);
      this.navigation(a[0], a[1]);
    };
  }
  build() {
    const C = this.city, r = rng(99173);
    const was = setGround(null);
    this.roads();
    this.land();
    setGround(was);
    let k = 0;
    for (const l of LOTS) {
      C.at(l.x, l.z);
      place({ x: l.x, z: l.z, y: l.y, rot: l.rot });
      const L = { x0: -l.W / 2, z0: -l.D, x1: l.W / 2, z1: 0, street: ['S'] };
      if (l.shop && k++ % 2 === 0) {
        L.z0 = Math.max(L.z0, -17);
        L.z1 = -1.5;
        C.terrace({ ...L, z0: -l.D, z1: 0 }, 'paved');
        C.building(L, 'V', r);
        C.palm(-l.W / 2 + 0.9, 0.15, -0.8, r);
      } else {
        C.terrace(L, 'garden');
        C.tagged(L, () => Hs.house(C, L, r, { sb: r.range(6.2, 8.5), parked: true }));
      }
      place(null);
    }
    // lamps along the pavements
    for (const R of ROADS) {
      if (!R.closed) continue;
      const N = R.pts.length;
      for (let i = 3; i < N; i += 8) {
        const side = i % 16 < 8 ? 1 : -1, p = R.pts[i], n = R.n[i];
        if (isGap(R, i, side > 0 ? 1 : 0)) continue;
        const x = p[0] + n[0] * side * 5.6, z = p[1] + n[1] * side * 5.6;
        C.at(x, z);
        const g = setGround(null);
        C.lamp(x, R.h[i] + 0.15, z, Math.atan2(n[1] * side, -n[0] * side));
        setGround(g);
      }
    }
    this.sign();
  }

  // the roads: tarmac, pavements with kerbs, and a yellow line
  roads() {
    const C = this.city, M = C.mats;
    for (const R of ROADS) {
      const N = R.pts.length;
      const P = (i, o, y) => {
        const k = R.closed ? (i + N) % N : i;
        return [R.pts[k][0] + R.n[k][0] * o, R.h[k] + y, R.pts[k][1] + R.n[k][1] * o];
      };
      const strip = (gb, i, o0, y0, o1, y1, s, c) => {
        // from offset o0 (left) to o1 (right), between the points i and i + 1
        const a = P(i, o0, y0), b = P(i, o1, y1), d = P(i + 1, o0, y0), e = P(i + 1, o1, y1);
        const ux = d[0] - a[0], uy = d[1] - a[1], uz = d[2] - a[2], vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        const u0 = o0 * s, u1 = (o1 + (y1 - y0)) * s, v0 = i * 6 * s, v1 = (i + 1) * 6 * s;
        gb.quad(a, d, e, b, [nx, ny, nz], [u0, v0], [u0, v1], [u1, v1], [u1, v0], c);
      };
      const yel = col('#e2b33c'), white = col('#e8e6df');
      for (let i = 0; i < R.segs; i++) {
        C.at(R.pts[i][0], R.pts[i][1]);
        const road = C.bucket(M.asphalt), walk = C.bucket(M.sidewalk), mark = C.bucket(M.marking);
        // (the points run so that -n is on the left: draw from right to left to face up)
        strip(road, i, HALF, 0, -HALF, 0, 0.1);
        if (R.closed) {
          if (i % 2) strip(mark, i, 0.07, 0.012, -0.07, 0.012, 0.1, yel);
          for (const o of [-3.7, 3.7]) strip(mark, i, o + 0.05, 0.012, o - 0.05, 0.012, 0.1, white);
          for (const s of [1, 0]) {
            if (isGap(R, i, s)) {
              strip(road, i, s ? WALK : -HALF, -0.005, s ? HALF : -WALK, -0.005, 0.1);
              continue;
            }
            strip(walk, i, s ? WALK : -HALF, 0.15, s ? HALF : -WALK, 0.15, 0.25);
            if (s) strip(walk, i, HALF, 0.15, HALF, 0, 0.25);
            else strip(walk, i, -HALF, 0, -HALF, 0.15, 0.25);
            if (s) strip(walk, i, WALK, -0.8, WALK, 0.15, 0.25);
            else strip(walk, i, -WALK, 0.15, -WALK, -0.8, 0.25);
          }
        } else {
          const conc = C.bucket(M.sidewalk);
          strip(conc, i, HALF + 0.8, -0.04, HALF, -0.04, 0.25);
          strip(conc, i, -HALF, -0.04, -HALF - 0.8, -0.04, 0.25);
          strip(conc, i, HALF + 0.8, -0.9, HALF + 0.8, -0.04, 0.25);
          strip(conc, i, -HALF - 0.8, -0.04, -HALF - 0.8, -0.9, 0.25);
        }
      }
    }
  }

  // the land itself: the hills on a grid of 6 m in squares, the far mountains on a coarse one
  land() {
    const C = this.city, M = C.mats;
    const c = new THREE.Color(), tan = new THREE.Color(1.15, 0.98, 0.72), green = new THREE.Color(0.78, 0.84, 0.6), rock = new THREE.Color(1.1, 0.82, 0.66), dry = new THREE.Color(0.95, 0.92, 0.66);
    const colour = (x, z, h, ny) => {
      const v = Math.sin(x * 0.0121 + z * 0.0073) * 0.5 + Math.sin(x * 0.031 - z * 0.027) * 0.5;
      c.copy(dry).lerp(green, clamp(h / 14, 0, 1) * 0.85).lerp(tan, clamp(v, 0, 1) * 0.45).lerp(rock, smoothstep(0.93, 0.8, ny) * 0.85);
      return c.offsetHSL(0, 0, v * 0.02);
    };
    const S = 28; // 168 m
    const skip = (x0, z0, x1, z1) => {
      if (inPortal((x0 + x1) / 2, (z0 + z1) / 2)) return true; // the mouth of a railway tunnel
      if (x0 >= 264) return true;
      if (x0 >= AIRPORT.x1 - 1 && Math.abs((z0 + z1) / 2) < ZE + 78) return true; // the town has a ground of its own
      return x0 >= AIRPORT.x0 - 1 && x1 <= AIRPORT.x1 + 7 && Math.abs((z0 + z1) / 2) < AIRPORT.z1;
    };
    const H = (i, j) => groundH[clamp(j, 0, GZ - 1) * GX + clamp(i, 0, GX - 1)];
    for (let J = 0; J < GZ - 1; J += S)
      for (let I = 0; I < GX - 1; I += S) {
        const gb = new GB(true), map = new Map();
        const vert = (i, j) => {
          const k = j * GX + i;
          let v = map.get(k);
          if (v === undefined) {
            const x = OX + i * CELL, z = OZ + j * CELL, h = H(i, j);
            const gx = (H(i + 1, j) - H(i - 1, j)) / (2 * CELL), gz = (H(i, j + 1) - H(i, j - 1)) / (2 * CELL), l = 1 / Math.hypot(gx, 1, gz);
            v = gb.count;
            gb.vert(x, h - 0.02, z, -gx * l, l, -gz * l, x * 0.12, -z * 0.12, colour(x, z, h, l));
            map.set(k, v);
          }
          return v;
        };
        // flat squares are one tile of 24 m, hills are drawn on the full grid
        const iE = Math.min(I + S, GX - 1), jE = Math.min(J + S, GZ - 1);
        for (let j = J; j < jE; j++)
          for (let i = I; i < iE; i++) {
            const x0 = OX + i * CELL, z0 = OZ + j * CELL;
            if (skip(x0, z0, x0 + CELL, z0 + CELL)) continue;
            const a = vert(i, j), b = vert(i + 1, j), d = vert(i + 1, j + 1), e = vert(i, j + 1);
            gb.i.push(a, d, b, a, e, d);
          }
        if (!gb.count) continue;
        const m = new THREE.Mesh(lean(gb.geometry()), M.land);
        m.receiveShadow = true;
        m.userData.land = true;
        C.scene.add(m);
      }
    // out to the horizon
    const gb = new GB(true), F = FAR_CELL, fx0 = OX, fx1 = OX + (GX - 1) * CELL, fz0 = OZ, fz1 = OZ + (GZ - 1) * CELL;
    const quad = (x0, z0, x1, z1) => {
      if (x1 - x0 < 0.1 || z1 - z0 < 0.1) return;
      const q = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]], o = gb.count;
      for (const [x, z] of q) {
        const h = farH(x, z), gx = (farH(x + 80, z) - farH(x - 80, z)) / 160, gz = (farH(x, z + 80) - farH(x, z - 80)) / 160, l = 1 / Math.hypot(gx, 1, gz);
        gb.vert(x, h - 0.02, z, -gx * l, l, -gz * l, x * 0.05, -z * 0.05, colour(x * 0.3, z * 0.3, h * 0.2, l));
      }
      gb.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    for (let j = -38; j < 38; j++)
      for (let i = -44; i < 2; i++) {
        const x0 = i * F, z0 = j * F, x1 = Math.min(x0 + F, 266), z1 = z0 + F;
        if (x0 >= 266) continue;
        const cx0 = clamp(fx0, x0, x1), cx1 = clamp(fx1, x0, x1), cz0 = clamp(fz0, z0, z1), cz1 = clamp(fz1, z0, z1);
        if (cx1 <= cx0 || cz1 <= cz0) quad(x0, z0, x1, z1);
        else {
          quad(x0, z0, x1, cz0);
          quad(x0, cz1, x1, z1);
          quad(x0, cz0, cx0, cz1);
          quad(cx1, cz0, x1, cz1);
        }
      }
    const m = new THREE.Mesh(lean(gb.geometry()), M.land);
    C.scene.add(m);
  }

  // big white letters on the hillside, and a radio mast on the highest top
  sign() {
    const C = this.city;
    const cv = T.canvas(1024, 160), g = cv.getContext('2d');
    g.fillStyle = '#ffffff';
    g.font = '900 170px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(local('PALMERA'), 512, 88, 1000);
    const mat = new THREE.MeshStandardMaterial({ map: T.tex(cv, { repeat: false }), alphaTest: 0.5, roughness: 0.8, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.12 });
    const x = -800, z = movedOut(1442), w = 96, h = 15, y = ground(x, z);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y + h / 2 + 3, z);
    m.rotation.y = Math.atan2(420, -1442); // towards the town
    C.scene.add(m);
    C.at(x, z);
    for (let k = -4; k <= 4; k++) {
      const px = x + Math.cos(m.rotation.y) * k * 11, pz = z - Math.sin(m.rotation.y) * k * 11, py = ground(px, pz);
      const was = setGround(null);
      C.metal.box(px - 0.15, py - 0.5, pz - 0.15, px + 0.15, y + h + 1, pz + 0.15, col('#8f969c'));
      setGround(was);
    }
    const mx = -905, mz = movedOut(-1755);
    C.at(mx, mz);
    for (let k = 0; k < 12; k++) {
      const w0 = 2.4 * (1 - k / 13), c = col(k % 2 ? '#d8412f' : '#f2f2ee');
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) C.metal.box(mx + a * w0 - 0.14, k * 5, mz + b * w0 - 0.14, mx + a * w0 + 0.14, k * 5 + 5, mz + b * w0 + 0.14, c);
      C.metal.box(mx - w0, k * 5 + 4.9, mz - w0, mx + w0, k * 5 + 5, mz + w0, c);
    }
    C.addCircle(mx, mz, 3.4, 60);
    C.beacons.push([mx, 61, mz]);
  }

  // where people walk up here: along both pavements, and across at the junctions
  navigation(node, link) {
    for (const R of ROADS) {
      if (!R.closed) continue;
      const N = R.pts.length, sides = [];
      for (const s of [1, -1]) {
        const ns = [];
        for (let i = 0; i < N; i += 5) ns.push(node(R.pts[i][0] + R.n[i][0] * s * 5, R.pts[i][1] + R.n[i][1] * s * 5, 'hill'));
        ns.forEach((n, i) => link(n, ns[(i + 1) % ns.length]));
        sides.push(ns);
      }
      for (let i = 0; i < sides[0].length; i += 9) link(sides[0][i], sides[1][i]);
    }
  }

  drawMap(g, rect, k, layer) {
    const box = this.city.mapBox, X = (x) => (x - box.x0) * k, Z = (z) => (z - box.z0) * k;
    if (layer === 'under') return;
    if (layer === 'land') {
      // the hills, lit from the north-west
      const im = T.canvas(Math.ceil(GX / 2), Math.ceil(GZ / 2)), ig = im.getContext('2d'), d = ig.createImageData(im.width, im.height);
      for (let j = 0; j < im.height; j++)
        for (let i = 0; i < im.width; i++) {
          const a = Math.min(j * 2, GZ - 3) * GX + Math.min(i * 2, GX - 3), h = smoothH[a], o = (j * im.width + i) * 4;
          const s = clamp((smoothH[a + 2 * GX + 2] - h) * -9, -40, 40);
          d.data[o] = 142 - h * 0.9 - s;
          d.data[o + 1] = 160 - h * 0.35 - s;
          d.data[o + 2] = 106 - h * 0.7 - s;
          d.data[o + 3] = h > 0.5 ? 255 * clamp(h / 6, 0, 1) : 0;
        }
      ig.putImageData(d, 0, 0);
      g.drawImage(im, X(OX), Z(OZ), GX * CELL * k, GZ * CELL * k);
      return;
    }
    for (const [w, c] of [[WALK * 2, '#9a968e'], [HALF * 2, '#3a3e46']])
      for (const R of ROADS) {
        if (w > 10 && !R.closed) continue;
        g.strokeStyle = c;
        g.lineWidth = Math.max(1, w * k);
        g.beginPath();
        R.pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1]))));
        if (R.closed) g.closePath();
        g.stroke();
      }
  }
}
// the lanes for traffic: [points], one each way round every loop
export function hillLanes() {
  const out = [];
  for (const R of ROADS)
    if (R.closed)
      for (const o of [1.9, -1.9]) {
        const pts = R.pts.map((p, i) => [p[0] + R.n[i][0] * o, p[1] + R.n[i][1] * o]);
        out.push(o > 0 ? pts : pts.reverse());
      }
  return out;
}
