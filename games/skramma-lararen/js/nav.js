// Path finding for the staff: A* on a 0.5 m grid per level, stairs are links between levels.
import { world, idx, inside } from './world.js';
import { NX, NZ, OX, OZ, LEVELS, LEVEL_H as H } from './map.js';

const S = 0.5; // nav cell size (2 × 2 world cells)
export const GX = NX / 2;
export const GZ = NZ / 2;
const PER = GX * GZ;
const TOTAL = PER * LEVELS;

const walk = new Uint8Array(TOTAL); // 1 = walkable
const cost = new Uint8Array(TOTAL); // extra cost near obstacles
const links = new Map(); // node -> [{to, cost, stair, up}]

export const gx = (x) => Math.floor((x - OX) / S);
export const gz = (z) => Math.floor((z - OZ) / S);
export const wx = (a) => OX + (a + 0.5) * S;
export const wz = (b) => OZ + (b + 0.5) * S;
const node = (L, a, b) => L * PER + b * GX + a;

function blockedFine(lv, i, k) {
  if (!inside(i, k)) return true;
  const c = idx(i, k);
  return !lv.floor[c] || lv.wall[c] || lv.occ[c] !== 0 || lv.hole[c];
}

function computeCell(L, a, b) {
  const lv = world.levels[L];
  const n = node(L, a, b);
  let ok = true;
  for (let dk = 0; dk < 2 && ok; dk++) for (let di = 0; di < 2 && ok; di++) if (blockedFine(lv, a * 2 + di, b * 2 + dk)) ok = false;
  // stair footprints are only crossed through links
  if (ok) {
    const x = wx(a);
    const z = wz(b);
    for (const s of world.stairs) if ((s.level === L || s.level + 1 === L) && x > s.x0 - 0.3 && x < s.x1 + 0.3 && z > s.z0 - 0.1 && z < s.z1 + 0.1) ok = false;
  }
  walk[n] = ok ? 1 : 0;
  if (ok) {
    let near = 0;
    for (let dk = -1; dk <= 2; dk++) for (let di = -1; di <= 2; di++) if (blockedFine(lv, a * 2 + di, b * 2 + dk)) near++;
    cost[n] = near ? 3 : 0;
  }
}

export function buildNav() {
  for (let L = 0; L < LEVELS; L++) for (let b = 0; b < GZ; b++) for (let a = 0; a < GX; a++) computeCell(L, a, b);
  for (const s of world.stairs) {
    const bn = nearestWalkable(s.bottom.L, s.bottom.x, s.bottom.z, 4);
    const tn = nearestWalkable(s.top.L, s.top.x, s.top.z, 4);
    if (bn < 0 || tn < 0) {
      console.warn('stair without nav link', s.id);
      continue;
    }
    const c = s.length + 1.5;
    if (!links.has(bn)) links.set(bn, []);
    if (!links.has(tn)) links.set(tn, []);
    links.get(bn).push({ to: tn, cost: c, stair: s, up: true });
    links.get(tn).push({ to: bn, cost: c, stair: s, up: false });
    s.navBottom = bn;
    s.navTop = tn;
    ends.push({ L: s.level, node: bn, stair: s, cost: c });
    ends.push({ L: s.level + 1, node: tn, stair: s, cost: c });
  }
  // distance from every stair landing to every spot on its level
  for (const e of ends) e.field = flood(e.node);
  // edges of the little "stair graph"
  for (let a = 0; a < ends.length; a++)
    for (let b = 0; b < ends.length; b++) {
      if (a === b) continue;
      const A = ends[a];
      const B = ends[b];
      if (A.stair === B.stair) edges.push([a, b, A.cost]);
      else if (A.L === B.L) edges.push([a, b, A.field[B.node % PER]]);
    }
}

const ends = [];
const edges = [];

// Dijkstra over one level from one nav node.
function flood(start) {
  const field = new Float32Array(PER).fill(Infinity);
  const L = Math.floor(start / PER);
  stamp++;
  hLen = 0;
  const local = start % PER;
  field[local] = 0;
  push(start, 0);
  while (hLen) {
    const n = pop();
    if (closed[n] === stamp) continue;
    closed[n] = stamp;
    const ln = n % PER;
    const a = ln % GX;
    const b = Math.floor(ln / GX);
    const gn = field[ln];
    for (const [da, db, dc] of DIRS) {
      const na = a + da;
      const nb = b + db;
      if (na < 0 || nb < 0 || na >= GX || nb >= GZ) continue;
      const m = node(L, na, nb);
      if (!walk[m]) continue;
      if (da && db && (!walk[node(L, a + da, b)] || !walk[node(L, a, b + db)])) continue;
      const lm = m % PER;
      const ng = gn + dc * S + cost[m] * 0.15;
      if (ng < field[lm]) {
        field[lm] = ng;
        push(m, ng);
      }
    }
  }
  return field;
}

// ---------------------------------------------------------------------- connected areas
// Every walkable cell gets an area number (stairs connect levels). Path goals are always
// picked inside the same area as the start, so nobody tries to walk into a sealed pocket.
const comp = new Int32Array(TOTAL);
let compDirty = true;
export let mainComp = 0;
const queue = new Int32Array(TOTAL);
function computeComponents() {
  comp.fill(0);
  let id = 0;
  const sizes = [0];
  for (let start = 0; start < TOTAL; start++) {
    if (!walk[start] || comp[start]) continue;
    id++;
    let qh = 0;
    let qt = 0;
    queue[qt++] = start;
    comp[start] = id;
    let size = 0;
    while (qh < qt) {
      const n = queue[qh++];
      size++;
      const L = Math.floor(n / PER);
      const a = n % GX;
      const b = Math.floor((n % PER) / GX);
      for (let d = 0; d < 4; d++) {
        const na = a + (d === 0 ? 1 : d === 1 ? -1 : 0);
        const nb = b + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (na < 0 || nb < 0 || na >= GX || nb >= GZ) continue;
        const m = node(L, na, nb);
        if (walk[m] && !comp[m]) {
          comp[m] = id;
          queue[qt++] = m;
        }
      }
      const lk = links.get(n);
      if (lk)
        for (const l of lk)
          if (walk[l.to] && !comp[l.to]) {
            comp[l.to] = id;
            queue[qt++] = l.to;
          }
    }
    sizes.push(size);
  }
  mainComp = 1;
  for (let i = 1; i < sizes.length; i++) if (sizes[i] > sizes[mainComp]) mainComp = i;
  compDirty = false;
}
function compOf(n) {
  if (compDirty) computeComponents();
  return n >= 0 ? comp[n] : 0;
}

// Nearest spot that belongs to the big connected part of the school.
export function reachableNear(L, x, z, maxR) {
  const n = nearestWalkable(L, x, z, maxR || 8, mainCompId());
  if (n < 0) return null;
  return { x: wx(n % GX), z: wz(Math.floor((n % PER) / GX)), L };
}
export function mainCompId() {
  if (compDirty) computeComponents();
  return mainComp;
}
export function isReachable(L, x, z) {
  const a = gx(x);
  const b = gz(z);
  if (a < 0 || b < 0 || a >= GX || b >= GZ) return false;
  const n = node(L, a, b);
  return walk[n] === 1 && compOf(n) === mainCompId();
}

// After furniture is knocked over the floor under it is free again.
export function refreshArea(L, x, z, r) {
  const a0 = Math.max(0, gx(x - r));
  const a1 = Math.min(GX - 1, gx(x + r));
  const b0 = Math.max(0, gz(z - r));
  const b1 = Math.min(GZ - 1, gz(z + r));
  for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) computeCell(L, a, b);
  compDirty = true;
}

export function isWalkable(L, x, z) {
  const a = gx(x);
  const b = gz(z);
  if (a < 0 || b < 0 || a >= GX || b >= GZ) return false;
  return walk[node(L, a, b)] === 1;
}

export function nearestWalkable(L, x, z, maxR, wantComp) {
  const a0 = gx(x);
  const b0 = gz(z);
  let best = -1;
  let bd = Infinity;
  const R = maxR || 6;
  for (let r = 0; r <= R; r++) {
    for (let db = -r; db <= r; db++)
      for (let da = -r; da <= r; da++) {
        if (Math.max(Math.abs(da), Math.abs(db)) !== r) continue;
        const a = a0 + da;
        const b = b0 + db;
        if (a < 0 || b < 0 || a >= GX || b >= GZ) continue;
        const n = node(L, a, b);
        if (!walk[n]) continue;
        if (wantComp && compOf(n) !== wantComp) continue;
        const d = Math.hypot(wx(a) - x, wz(b) - z);
        if (d < bd) {
          bd = d;
          best = n;
        }
      }
    if (best >= 0) return best;
  }
  return -1;
}

// ---------------------------------------------------------------------------- A*
const g = new Float32Array(TOTAL);
const parent = new Int32Array(TOTAL);
const seen = new Uint32Array(TOTAL);
const closed = new Uint32Array(TOTAL);
let stamp = 1;
// binary heap on typed arrays (no garbage while searching)
const HCAP = 1 << 17;
const hKey = new Float32Array(HCAP);
const hVal = new Int32Array(HCAP);
let hLen = 0;
function push(n, f) {
  if (hLen >= HCAP) return;
  let i = hLen++;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (hKey[p] <= f) break;
    hKey[i] = hKey[p];
    hVal[i] = hVal[p];
    i = p;
  }
  hKey[i] = f;
  hVal[i] = n;
}
function pop() {
  const top = hVal[0];
  const lastK = hKey[--hLen];
  const lastV = hVal[hLen];
  let i = 0;
  for (;;) {
    const l = i * 2 + 1;
    if (l >= hLen) break;
    const r = l + 1;
    const m = r < hLen && hKey[r] < hKey[l] ? r : l;
    if (hKey[m] >= lastK) break;
    hKey[i] = hKey[m];
    hVal[i] = hVal[m];
    i = m;
  }
  hKey[i] = lastK;
  hVal[i] = lastV;
  return top;
}

const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

export let lastSearchNodes = 0;
let searchesThisFrame = 0;
// The staff share a small budget of path searches per frame so a phone never stutters.
export function newFrame() {
  searchesThisFrame = 0;
}
export function canSearch() {
  return searchesThisFrame < 2;
}

// Returns a list of waypoints {x, z, L, stair?} from (L0, x0, z0) to (L1, x1, z1), or null.
export function findPath(L0, x0, z0, L1, x1, z1, maxNodes) {
  let start = nearestWalkable(L0, x0, z0, 4);
  if (start < 0) return null;
  // stuck in a pocket? start from the nearest spot in the main area instead
  if (compOf(start) !== mainCompId()) {
    const s2 = nearestWalkable(L0, x0, z0, 6, mainCompId());
    if (s2 >= 0) start = s2;
  }
  const goal = nearestWalkable(L1, x1, z1, 10, compOf(start));
  if (goal < 0) return null;
  stamp++;
  hLen = 0;
  searchesThisFrame++;
  const gL = Math.floor(goal / PER);
  const gA = goal % GX;
  const gB = Math.floor((goal % PER) / GX);
  // On the goal's level: straight-line distance. On other levels: the (almost exact) distance
  // to the goal through the best staircase, from the precomputed stair fields.
  let toGoal = null;
  if (Math.floor(start / PER) !== gL && ends.length) {
    toGoal = new Float32Array(ends.length).fill(Infinity);
    ends.forEach((e, i) => {
      if (e.L === gL) toGoal[i] = e.field[goal % PER];
    });
    for (let it = 0; it < ends.length; it++)
      for (const [a, b, w] of edges) if (w + toGoal[b] < toGoal[a]) toGoal[a] = w + toGoal[b];
  }
  const hfn = (n) => {
    const L = Math.floor(n / PER);
    if (L === gL || !toGoal) {
      const a = n % GX;
      const b = Math.floor((n % PER) / GX);
      return Math.hypot(a - gA, b - gB) * S * 1.1 + Math.abs(L - gL) * 4;
    }
    let best = Infinity;
    const ln = n % PER;
    for (let i = 0; i < ends.length; i++) {
      if (ends[i].L !== L) continue;
      const v = ends[i].field[ln] + toGoal[i];
      if (v < best) best = v;
    }
    return best === Infinity ? 999 : best;
  };
  g[start] = 0;
  seen[start] = stamp;
  parent[start] = -1;
  push(start, hfn(start));
  let count = 0;
  const limit = maxNodes || 30000;
  let found = false;
  while (hLen) {
    const n = pop();
    if (closed[n] === stamp) continue;
    closed[n] = stamp;
    if (n === goal) {
      found = true;
      break;
    }
    if (++count > limit) break;
    const L = Math.floor(n / PER);
    const a = n % GX;
    const b = Math.floor((n % PER) / GX);
    for (const [da, db, dc] of DIRS) {
      const na = a + da;
      const nb = b + db;
      if (na < 0 || nb < 0 || na >= GX || nb >= GZ) continue;
      const m = node(L, na, nb);
      if (!walk[m]) continue;
      if (da && db && (!walk[node(L, a + da, b)] || !walk[node(L, a, b + db)])) continue;
      const ng = g[n] + dc * S + cost[m] * 0.15;
      if (seen[m] === stamp && ng >= g[m]) continue;
      seen[m] = stamp;
      g[m] = ng;
      parent[m] = n;
      push(m, ng + hfn(m));
    }
    const lk = links.get(n);
    if (lk)
      for (const l of lk) {
        const ng = g[n] + l.cost;
        if (seen[l.to] === stamp && ng >= g[l.to]) continue;
        seen[l.to] = stamp;
        g[l.to] = ng;
        parent[l.to] = n;
        push(l.to, ng + hfn(l.to));
      }
  }
  lastSearchNodes = count;
  if (!found) return null;
  // rebuild
  const nodes = [];
  for (let n = goal; n >= 0; n = parent[n]) nodes.push(n);
  nodes.reverse();
  const pts = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const L = Math.floor(n / PER);
    const a = n % GX;
    const b = Math.floor((n % PER) / GX);
    const p = { x: wx(a), z: wz(b), L };
    if (i > 0) {
      const prevL = pts[pts.length - 1].L;
      if (prevL !== L) {
        // a stair link: walk along the ramp
        const lk = links.get(nodes[i - 1]).find((l) => l.to === n);
        const s = lk.stair;
        const xm = (s.x0 + s.x1) / 2;
        const zA = lk.up ? (s.up === 's' ? s.z0 : s.z1) : s.up === 's' ? s.z1 : s.z0;
        const zB = lk.up ? (s.up === 's' ? s.z1 : s.z0) : s.up === 's' ? s.z0 : s.z1;
        pts.push({ x: xm, z: zA, L: prevL, stair: s });
        pts.push({ x: xm, z: zB, L, stair: s });
      }
    }
    pts.push(p);
  }
  return smooth(pts, x1, z1, L1);
}

// Remove waypoints that can be skipped in a straight line.
function lineWalkable(L, x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.ceil(d / 0.25);
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    if (!isWalkable(L, x, z)) return false;
    // also check a little to the sides so we do not clip corners
  }
  return true;
}

function smooth(pts, gxw, gzw, gL) {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = i + 1;
    if (!pts[i].stair && !pts[j].stair) {
      while (j + 1 < pts.length && pts[j + 1].L === pts[i].L && !pts[j + 1].stair && lineWalkable(pts[i].L, pts[i].x, pts[i].z, pts[j + 1].x, pts[j + 1].z)) j++;
    }
    out.push(pts[j]);
    i = j;
  }
  void gxw;
  void gzw;
  void gL;
  return out;
}

export function lineClear(L, x0, z0, x1, z1) {
  return lineWalkable(L, x0, z0, x1, z1);
}

// A random walkable spot near (x, z) on level L.
export function randomNear(L, x, z, r, rand) {
  const rnd = rand || Math.random;
  for (let tries = 0; tries < 30; tries++) {
    const a = rnd() * Math.PI * 2;
    const d = 1.5 + rnd() * r;
    const px = x + Math.cos(a) * d;
    const pz = z + Math.sin(a) * d;
    if (isWalkable(L, px, pz)) return { x: px, z: pz, L };
  }
  return null;
}

void H;
