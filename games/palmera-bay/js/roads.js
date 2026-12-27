// Roads that can pass over each other: the Crosstown expressway, the ramps and bridges of the
// interchanges, and the race track. Each is a ribbon: a line of points with a height of its own.
//   planRoads()        lays them out (before the hills are cut: hills.js keeps its houses off them)
//   deckAt(x, z, y)    the road surface at (x, z) that somebody at height y stands on (or null)
//   nearRibbon(x,z,r)  the nearest ribbon within r metres (for trees, houses and the land)
//   laneNet()          the lanes on them, and where traffic can go from one to another (cars.js)
// Only numbers here: highway.js and speedway.js draw them.
import { clamp, lerp, smoothstep } from './util.js';
import { roadX, Z0, ZE, HWY, CROSS, LINKS, BASE, hwDist, hwDeckY, hwFrame, HW_LANES } from './layout.js';
import { smooth } from './terrain.js';

export const RIBBONS = [];
const CELLS = new Map(), CELL = 24;
const key = (a, b) => (a + 512) * 1024 + b + 512;
export const BRIDGE = 6.4; // how high a road is where it crosses the expressway

// A place where a road meets another: u runs with the traffic on the near carriageway, v towards
// where the side road comes from (so v is always on the right of u, and traffic keeps right).
const DIRS = { N: [1, 0, 0, 1], S: [-1, 0, 0, -1], W: [0, -1, 1, 0], E: [0, 1, -1, 0] };
export function spot(ox, oz, dir) {
  const [ux, uz, vx, vz] = DIRS[dir];
  return { ox, oz, dir, at: (u, v) => [ox + u * ux + v * vx, oz + u * uz + v * vz], uv: (x, z) => [(x - ox) * ux + (z - oz) * uz, (x - ox) * vx + (z - oz) * vz] };
}
// draws a line in a spot's own coordinates: straight on, bends and curves
class Pen {
  constructor(T, u, v, hu, hv) {
    Object.assign(this, { T, u, v, hu, hv });
    this.pts = [[u, v]];
  }
  line(len) {
    const n = Math.max(1, Math.round(len / 5)), { u, v } = this;
    for (let k = 1; k <= n; k++) this.pts.push([u + (this.hu * len * k) / n, v + (this.hv * len * k) / n]);
    [this.u, this.v] = this.pts[this.pts.length - 1];
    return this;
  }
  // a bend: radius, angle, side (1: to the right)
  arc(R, a, side) {
    const { hu, hv } = this, ru = -hv * side, rv = hu * side, cu = this.u + ru * R, cv = this.v + rv * R;
    const n = Math.max(3, Math.round((R * a) / 4));
    for (let k = 1; k <= n; k++) {
      const c = Math.cos((a * k) / n), s = Math.sin((a * k) / n);
      this.pts.push([cu - (ru * c - hu * s) * R, cv - (rv * c - hv * s) * R]);
      this.hu = hu * c + ru * s;
      this.hv = hv * c + rv * s;
    }
    [this.u, this.v] = this.pts[this.pts.length - 1];
    return this;
  }
  // a smooth curve to (u, v), arriving in the direction (hu, hv); a and b: how long it keeps each direction
  to(u, v, hu, hv, a, b = a) {
    const p = [this.u, this.v], q = [p[0] + this.hu * a, p[1] + this.hv * a], r = [u - hu * b, v - hv * b], e = [u, v];
    const n = Math.max(3, Math.round(Math.hypot(u - p[0], v - p[1]) / 4.5));
    for (let k = 1; k <= n; k++) {
      const t = k / n, w = 1 - t;
      this.pts.push([0, 1].map((i) => w * w * w * p[i] + 3 * w * w * t * q[i] + 3 * w * t * t * r[i] + t * t * t * e[i]));
    }
    Object.assign(this, { u, v, hu, hv });
    return this;
  }
  world() {
    return this.pts.map(([u, v]) => this.T.at(u, v));
  }
}

// line: points [x, z]; yAt(s, length, x, z): the height; w: half the width (or a function of (x, z))
export function ribbon(name, line, yAt, w, o = {}) {
  const N = line.length, closed = !!o.closed, pts = [];
  let s = 0;
  const S = line.map((p, i) => (i ? (s += Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1])) : 0));
  for (let i = 0; i < N; i++) {
    const a = line[closed ? (i + N - 1) % N : Math.max(0, i - 1)], b = line[closed ? (i + 1) % N : Math.min(N - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const hx = (b[0] - a[0]) / l, hz = (b[1] - a[1]) / l;
    pts.push({ x: line[i][0], z: line[i][1], y: yAt(S[i], s, line[i][0], line[i][1]), s: S[i], hx, hz, nx: -hz, nz: hx, w: typeof w === 'function' ? w(line[i][0], line[i][1]) : w });
  }
  const R = { name, pts, len: s, segs: closed ? N : N - 1, dy: 0, ...o };
  for (let i = 0; i < R.segs; i++) {
    const a = pts[i], b = pts[(i + 1) % N], seg = { R, i, a, b }, m = 30;
    for (let cx = Math.floor((Math.min(a.x, b.x) - m) / CELL); cx <= Math.floor((Math.max(a.x, b.x) + m) / CELL); cx++)
      for (let cz = Math.floor((Math.min(a.z, b.z) - m) / CELL); cz <= Math.floor((Math.max(a.z, b.z) + m) / CELL); cz++) {
        const k = key(cx, cz);
        if (!CELLS.has(k)) CELLS.set(k, []);
        CELLS.get(k).push(seg);
      }
  }
  RIBBONS.push(R);
  return R;
}

const cellAt = (x, z) => CELLS.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
// where (x, z) is beside a piece of a ribbon: how far outside its edge (minus: on it), and the height there
const HIT = { d: 0, y: 0 };
function beside(S, x, z) {
  const { a, b } = S, dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
  const t0 = ((x - a.x) * dx + (z - a.z) * dz) / L2, t = clamp(t0, 0, 1);
  const N = S.R.segs, past = !S.R.closed && ((S.i === 0 && t0 < 0) || (S.i === N - 1 && t0 > 1));
  const w = a.w + (b.w - a.w) * t;
  HIT.d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t) - w;
  if (past && HIT.d < 0) HIT.d = Math.abs(t0 - t) * Math.sqrt(L2) - 0.3; // (off its end)
  HIT.y = a.y + (b.y - a.y) * t;
  return HIT;
}
export function deckAt(x, z, y, skip = null) {
  const arr = cellAt(x, z);
  if (!arr) return null;
  // (of each road the piece whose middle is nearest; the pieces of one road come one after the other)
  let best = null, R = null, d = 0, h = 0;
  const take = () => {
    if (R && d <= 0.25 && h <= y + 1.3 && (best === null || h > best)) best = h;
  };
  for (const S of arr) {
    if (S.R === skip) continue;
    const p = beside(S, x, z);
    if (S.R !== R) {
      take();
      R = S.R;
      d = p.d;
      h = p.y;
    } else if (p.d < d) {
      d = p.d;
      h = p.y;
    }
  }
  take();
  return best;
}
export function nearRibbon(x, z, r) {
  const arr = cellAt(x, z);
  if (!arr) return null;
  let d = r, y = 0, R = null;
  for (const S of arr) {
    const h = beside(S, x, z);
    // (on two at once: the lower one counts)
    if (h.d < d && !(R && d <= 0 && h.y > y)) {
      d = Math.max(0, h.d);
      y = h.y;
      R = S.R;
    } else if (R && h.d <= 0 && h.y < y) {
      y = h.y;
      R = S.R;
    }
  }
  return R ? { d, y, R } : null;
}
// another road surface at the same height here (then there is no railing, and the edge line is dashed)
// (over: only roads that are drawn on top of this one: the big roads first, then the ramps in order)
const rank = (R) => (R.cross || R.avenue ? 1 : R.street ? 2 : R.tip ? 4 : 3) * 1000 + RIBBONS.indexOf(R);
export function joined(x, z, y, self, over = false) {
  if (self !== 'ring' && Math.abs(hwDist(x, z)) < HWY.HW && Math.abs(hwDeckY(x, z) - y) < 0.8) return true;
  if (LINKS.some((L) => x > L.x0 && x < L.x1 && z > L.z0 && z < L.z1) && Math.abs(smooth(x, z) - y) < 0.8 && !self.avenue) return true;
  let tip = false;
  const arr = cellAt(x, z), mine = over ? (self.rank ??= rank(self)) : 0;
  if (arr) for (const S of arr) if (S.R !== self && !(over && (S.R.rank ??= rank(S.R)) > mine)) {
    const h = beside(S, x, z);
    if (h.d > 0 || Math.abs(h.y - y) > 0.8) continue;
    if (!S.R.tip) return true;
    tip = 'tip';
  }
  return tip;
}

// ------------------------------------------------------------------ the plan
// the height of the Crosstown: over the expressway in the west, down on the ground north of the airport, up
// over the avenues, and over the causeway in the east
export function crossY(x) {
  const e = HWY.xE, w = HWY.xW;
  return x < -1000 ? lerp(BRIDGE, 0.06, smoothstep(w + 50, w + 215, x))
    : x < 0 ? lerp(0.06, 6.2, smoothstep(-860, -640, x)) : lerp(6.2, hwDeckY(e, CROSS.z) + BRIDGE, smoothstep(320, e - 40, x));
}
// A ramp has the height of the road it leaves as long as the two lie side by side, then climbs or falls
// evenly, and has the height of the next road from where it meets that one. (Such a road is a host: y the
// height, d how far outside its edge a point is.)
const ringHost = { y: (x, z) => hwDeckY(x, z), d: (x, z) => Math.abs(hwDist(x, z)) - HWY.HW };
const crossHost = { y: (x) => crossY(x), d: (x, z) => Math.abs(z - CROSS.z) - CROSS.HW };
const GORE = 1.8; // (the striped tip between the two is this wide at most)
function climb(line, A, B) {
  const n = line.length, S = [0];
  for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  let i0 = 0, i1 = n - 1;
  while (i0 < n - 2 && A.d(...line[i0]) < RW + GORE) i0++;
  while (i1 > i0 + 1 && B.d(...line[i1]) < RW + GORE) i1--;
  const soft = (t) => (t < 0.25 ? (t * t) / 0.375 : t > 0.75 ? 1 - ((1 - t) * (1 - t)) / 0.375 : (t - 0.125) / 0.75);
  return (s, L, x, z) => {
    const t = soft(clamp((s - S[i0]) / (S[i1] - S[i0]), 0, 1));
    return t <= 0 ? A.y(x, z) : t >= 1 ? B.y(x, z) : lerp(A.y(x, z), B.y(x, z), t);
  };
}
const ramp = (name, pen, A, B, o) => {
  const line = pen.world(), R = ribbon(name, line, climb(line, A, B), RW, { ramp: true, dy: -0.01, ...o });
  R.tips = [];
  // the striped tips where it leaves a road and where it joins one (they are ground to stand on too)
  for (const [H, end] of [[A, 0], [B, 1]]) {
    const at = [];
    for (let k = 0; k < line.length; k++) {
      const p = R.pts[end ? line.length - 1 - k : k], gap = H.d(p.x, p.z) - RW;
      if (gap > GORE + 0.4) break;
      if (gap < -0.1) continue;
      // (which way the road is)
      const e = 0.5, gx = (H.d(p.x + e, p.z) - H.d(p.x - e, p.z)) / (2 * e), gz = (H.d(p.x, p.z + e) - H.d(p.x, p.z - e)) / (2 * e), l = Math.hypot(gx, gz);
      if (l < 0.2) continue;
      const m = RW + gap / 2;
      at.push({ x: p.x - (gx / l) * m, z: p.z - (gz / l) * m, y: p.y, w: gap / 2 + 0.2 });
    }
    if (at.length < 2) continue;
    let k = 0;
    const G = ribbon(name + ' tip', at.map((a) => [a.x, a.z]), () => at[k++].y, () => 1, { tip: true, exit: o.exit && !end, dy: -0.004, of: R });
    G.pts.forEach((p, i) => (p.w = at[i].w));
    R.tips.push(G);
  }
  return R;
};
const RW = 3.1, LANE3 = 11.25, OUT = HWY.HW + 1.9; // half a ramp's width; the outer lane; the lane beside it for slowing down

// the slip roads on the near side: from the side road onto the expressway, and off it again
function slips(T, name, o, side, vs, ut, par, tap, a, b, ids, meta) {
  const on = new Pen(T, o, vs, 0, -1).to(ut, OUT, 1, 0, a, b).line(par).to(ut + par + tap, LANE3, 1, 0, tap * 0.45);
  ramp(name + ' on', on, side, ringHost, { from: ids.out, to: ids.inner, T, host: 'ring', ...meta });
  const off = new Pen(T, -(ut + par + tap), LANE3, 1, 0).to(-(ut + par), OUT, 1, 0, tap * 0.45).line(par).to(-o, vs, 0, 1, b, a);
  ramp(name + ' off', off, ringHost, side, { from: ids.inner, to: ids.in, T, exit: true, host: 'ring', ...meta });
}
// A trumpet: the side road crosses over the expressway. Traffic for the far carriageway goes round the loop,
// traffic from it comes round the outside of the loop and over the bridge.
function trumpet(T, name, o, oR, side, sl, ids, meta) {
  slips(T, name, oR, side, sl[3] || 175, sl[0], sl[1], sl[2], sl[4] || 92, 50, { ...ids, out: ids.outR || ids.out, in: ids.inR || ids.in }, meta);
  const R = 34, far = -OUT - R, cu = o + R, R2 = 41.5;
  const loop = new Pen(T, o, -26, 0, -1).line(-far - 26).arc(R, Math.PI * 1.5, 1).line(16).to(cu - 66, -LANE3, -1, 0, 22);
  ramp(name + ' loop', loop, side, ringHost, { from: ids.out, to: 'r11.25', T, slow: true, host: 'ring', ...meta });
  const off = new Pen(T, 215, -LANE3, -1, 0).to(165, -OUT, -1, 0, 22).to(cu + 25, far - R2, -1, 0, 48).line(25).arc(R2, Math.PI / 2, -1).to(-o, -26, 0, 1, 9);
  ramp(name + ' far off', off, ringHost, side, { from: 'r11.25', to: ids.in, T, exit: true, host: 'ring', ...meta });
}
// A diamond under the Crosstown: four ramps down to the avenue below, and a street that joins their ends
function diamond(k, name) {
  const x = roadX(k), yG = (px, pz) => smooth(px, pz) + 0.05, ave = { y: yG, d: (px) => Math.abs(px - x) - 44 }, edge = CROSS.HW + 2;
  for (const dir of ['N', 'S']) {
    const T = spot(x, CROSS.z, dir), east = dir === 'N', lane = east ? 'cE2' : 'cW2', meta = { host: 'cross', exitName: name };
    const off = new Pen(T, -195, 6.3, 1, 0).to(-152, edge, 1, 0, 19).to(-62, 30, 1, 0, 40).line(26).to(-1.75, 64, 0, 1, 20);
    ramp(name + ' down', off, crossHost, ave, { from: lane, to: (east ? 'i' : 'o') + k + 'N', T, exit: true, ...meta });
    const on = new Pen(T, 1.75, 64, 0, -1).to(36, 30, 1, 0, 20).line(26).to(152, edge, 1, 0, 40).to(195, 6.3, 1, 0, 19);
    ramp(name + ' up', on, ave, crossHost, { from: (east ? 'o' : 'i') + k + 'N', to: lane, T, ...meta });
    for (const u of [-46, 5.9]) ribbon(name + ' street', new Pen(T, u, 30, 1, 0).line(40.1).world(), (s, L, px, pz) => yG(px, pz), 4.4, { street: true, dy: 0 });
  }
}

export const AVENUES = []; // the roads out of town: { k, end, T, x, v1 (where the ribbon begins), bridge }
export let CROSS_R = null;
export function planRoads() {
  if (RIBBONS.length) return;
  const line = (x0, z0, x1, z1) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 6)), out = [];
    for (let k = 0; k <= n; k++) out.push([lerp(x0, x1, k / n), lerp(z0, z1, k / n)]);
    return out;
  };
  // the Crosstown itself, from bridge to bridge (narrower at the ends, where only the ramps go on)
  CROSS_R = ribbon('Palmera Crosstown', line(HWY.xW - 30, CROSS.z, HWY.xE + 30, CROSS.z), (s, L, x) => crossY(x), (x) => {
    const past = Math.max(HWY.xW - 16 - x, x - HWY.xE - 16, 0);
    return lerp(CROSS.HW, 6.4, clamp(past / 14, 0, 1));
  }, { cross: true, dy: 0 });
  trumpet(spot(HWY.xW, CROSS.z, 'W'), 'Crosstown west', 2.6, 6.3, crossHost, [84, 45, 55, 222, 84], { out: 'cW1', in: 'cE1', outR: 'cW2', inR: 'cE2', inner: 'r-11.25' }, { exitName: 'Palmera Crosstown' });
  trumpet(spot(HWY.xE, CROSS.z, 'E'), 'Crosstown east', 2.6, 6.3, crossHost, [70, 45, 55], { out: 'cE1', in: 'cW1', outR: 'cE2', inR: 'cW2', inner: 'r-11.25' }, { exitName: 'Palmera Crosstown' });
  diamond(1, 'Cypress Avenue');
  diamond(7, 'Seaview Avenue');
  // the avenues out to the expressway
  const NAMES = { '1N': 'Eagle Ridge', '1S': 'Mirador', '7N': 'Seaview', '7S': 'Neon Mile', '4S': 'Laguna Heights', '4N': 'Speedway' };
  for (const k of [1, 4, 7])
    for (const end of ['N', 'S']) {
      const x = roadX(k), T = spot(x, end === 'N' ? HWY.zN : HWY.zS, end), id = k + end, flat = id === '4S';
      const yS = flat ? (px, pz) => smooth(px, pz) + 0.05 : (px, pz) => {
        const v = T.uv(px, pz)[1];
        if (v >= 196) return smooth(px, pz) + 0.04;
        if (v < 40) return id === '4N' ? lerp(0.05, BRIDGE, smoothstep(-160, -34, v)) : BRIDGE;
        // (from the slope of the land, evenly to the bridge)
        const t = (196 - v) / 156, a = (z) => smooth(...T.at(0, z)) + 0.04, h = a(196), m = clamp((h - a(208)) / 12, -0.12, 0.12) * 156;
        return (2 * t ** 3 - 3 * t * t + 1) * h + (t ** 3 - 2 * t * t + t) * m + (3 * t * t - 2 * t ** 3) * BRIDGE;
      };
      const side = { y: yS, d: (px, pz) => { const [u, v] = T.uv(px, pz); return v > -32 || id === '4N' ? Math.abs(u) - 6 : 99; } };
      const A = { k, end, id, T, x, y: yS, v1: flat ? 96 : 196, name: NAMES[id] };
      AVENUES.push(A);
      const ids = { out: 'o' + id, in: 'i' + id, inner: 'r-11.25' }, meta = { exitName: NAMES[id] };
      if (flat) {
        slips(T, 'Avenue ' + id, 1.75, side, 96, 38, 22, 38, 46, 28, ids, meta);
        A.v0 = 96;
      } else {
        const far = id === '4N' ? -166 : -30;
        const p = [T.at(0, 196), T.at(0, far)];
        A.R = ribbon('Avenue ' + id, line(...p[0], ...p[1]), (s, L, px, pz) => yS(px, pz), 6, { avenue: true, dy: 0, id });
        A.v0 = far;
        if (id !== '4N') trumpet(T, 'Avenue ' + id, 1.75, 1.75, side, [60, 32, 50], ids, meta);
      }
    }
  // the gate of the air force base: slip roads straight off the expressway
  slips(spot(HWY.xW, 0, 'E'), 'Fort Palmera', 1.75, { y: () => 0.05, d: (x, z) => Math.abs(z) - 6 }, 50, 44, 40, 50, 20, 20, { out: null, in: null, inner: 'r11.25' }, { exitName: 'Fort Palmera AFB' });
  // the straight roads as rectangles (trees, the map and the kerbs of the town need them)
  LINKS.length = 0;
  for (const A of AVENUES) {
    const a = Math.min(...[A.T.at(0, A.v1)[1], A.end === 'N' ? Z0 - 6 : ZE + 6]), b = Math.max(...[A.T.at(0, A.v1)[1], A.end === 'N' ? Z0 - 6 : ZE + 6]);
    LINKS.push({ x0: A.x - 6, x1: A.x + 6, z0: a, z1: b, axis: 'z', end: A.end, A });
  }
  LINKS.push({ x0: BASE.x1 - 2, z0: -6, x1: BASE.x1 + 11, z1: 6, axis: 'x', end: 'W' });
}

// ------------------------------------------------------------------ the lanes for traffic
// { lanes: Map id -> { pts: [x, z, y], closed, speed }, joins: [{ from, a: [x, z], to, b: [x, z], pts, speed }] }
export function laneNet(townY) {
  const lanes = new Map();
  const F = hwFrame(8, 28);
  for (const o of HW_LANES) {
    const pts = F.map((f) => [f.x + f.nx * o, f.z + f.nz * o, hwDeckY(f.x + f.nx * o, f.z + f.nz * o)]);
    lanes.set('r' + o, { pts: o > 0 ? pts.reverse() : pts, closed: true, speed: 2.25 });
  }
  const c = (x0, x1, o) => {
    const n = Math.round(Math.abs(x1 - x0) / 8), pts = [];
    for (let k = 0; k <= n; k++) {
      const x = lerp(x0, x1, k / n);
      pts.push([x, CROSS.z + o, crossY(x)]);
    }
    return { pts, speed: 2 };
  };
  const w = HWY.xW, e = HWY.xE;
  lanes.set('cE1', c(w - 26, e + 26, 2.6));
  lanes.set('cE2', c(w + 222, e - 175, 6.3));
  lanes.set('cW1', c(e + 26, w - 26, -2.6));
  lanes.set('cW2', c(e - 175, w + 222, -6.3));
  for (const A of AVENUES) {
    if (A.id === '4N') continue;
    const town = A.end === 'N' ? A.T.uv(0, Z0 - 6)[1] : A.T.uv(0, ZE + 6)[1], v0 = A.id === '4S' ? 96 : -26;
    const mk = (u, town) => {
      const n = Math.round((town - v0) / 8), pts = [];
      for (let k = 0; k <= n; k++) {
        const v = lerp(town, v0, k / n), [x, z] = A.T.at(u, v);
        pts.push([x, z, v > 190 ? townY(x, z) + 0.03 : A.y(x, z)]);
      }
      return pts;
    };
    lanes.set('o' + A.id, { pts: mk(1.75, town), speed: 1.15, town: [A.k, A.end], out: true });
    lanes.set('i' + A.id, { pts: mk(-1.75, town - 4.5).reverse(), speed: 1.15, town: [A.k, A.end] });
  }
  const joins = [];
  for (const R of RIBBONS) if (R.ramp && R.from && R.to) joins.push({ from: R.from, to: R.to, pts: R.pts.map((p) => [p.x, p.z, p.y]), speed: R.slow ? 0.85 : 1.15 });
  return { lanes, joins };
}
