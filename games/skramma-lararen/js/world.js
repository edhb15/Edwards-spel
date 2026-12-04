// Turns the floor plans (map.js) into a playable building: grids for walls and floors,
// collision boxes, stair ramps, and all the meshes for walls, floors, ceilings, doors and signs.
import * as THREE from '../lib/three.min.js';
import * as M from './map.js';
import { Batch, col, shade, Shape } from './geo.js';
import { TileBatch, TILE, TX, TZ, TILE_CELLS, tileOf, lightUV, splitRange } from './tiles.js';
import * as T from './textures.js';

const { CELL: C, OX, OZ, NX, NZ, LEVEL_H: H } = M;

export const ci = (x) => Math.round((x - OX) / C); // grid line / first cell at a coordinate
export const ck = (z) => Math.round((z - OZ) / C);
export const cellI = (x) => Math.floor((x - OX) / C); // cell containing a point
export const cellK = (z) => Math.floor((z - OZ) / C);
export const centerX = (i) => OX + (i + 0.5) * C;
export const centerZ = (k) => OZ + (k + 0.5) * C;
export const inside = (i, k) => i >= 0 && k >= 0 && i < NX && k < NZ;
export const idx = (i, k) => k * NX + i;

export const WALL = 1; // full wall
export const RAIL = 2; // stair railing (collides, does not block sight)
export const BLOCK = 3; // invisible blocker (closed staircases)
export const FENCE = 4; // the schoolyard fence (collides, you can see through it)
// ground outside (lv.outdoor): 1 asphalt, 2 grass, 3 artificial grass, 4 sand, 5 soft rubber
export const OUT = { asphalt: 1, grass: 2, turf: 3, sand: 4, rubber: 5 };
const OUT_FLOOR = { 1: ['asphalt', '#9a9a97'], 2: ['grass', '#8fbf6a'], 3: ['turf', '#5fae4e'], 4: ['sand', '#e8d4a2'], 5: ['rubber', '#c8553d'] };
const OUTSIDE_KEY = 9999; // wall faces that look out into the schoolyard
export const STEP = 0.5; // how high you can step up

export const LEVEL_COLORS = ['#2f86d6', '#2fa860', '#f0932b', '#d93a55'];

const TYPE_WALL = {
  hall: '#ece6d8', lobby: '#ece6d8', stairs: '#e8e2d2', classroom: '#f4ecd0', kinder: '#ffd9e4', wc: '#cfe7ee',
  office: '#e9dcc4', staff: '#e2eedb', library: '#efe0c8', meeting: '#e3e3f3', science: '#d9efe9', woodwork: '#eadcc6',
  machine: '#dad6cc', storage: '#d8d3c8', gym: '#d5e2ee', changing: '#cfe6e4', homeec: '#fdeed0', canteen: '#fbe5c0',
};
const KINDER_WALLS = ['#ffd6e2', '#d4e9ff', '#fff1a8', '#d9f3cf'];
const TYPE_FLOOR = {
  hall: ['lino', '#c7bfae'], lobby: ['lino', '#c7bfae'], stairs: ['lino', '#bdb5a5'], classroom: ['lino', '#9db6c8'],
  kinder: ['carpet', '#e6a0b6'], wc: ['tile', '#dce8ea'], office: ['carpet', '#7f93ab'], staff: ['wood', '#c79d6d'],
  library: ['carpet', '#93789f'], meeting: ['carpet', '#71907d'], science: ['lino', '#b4cfc2'], woodwork: ['concrete', '#b6ab98'],
  machine: ['concrete', '#a7a59f'], storage: ['concrete', '#aaa69c'], gym: ['gym', '#ffffff'], changing: ['tile', '#bfd8d6'],
  homeec: ['tile', '#f1e0bf'], canteen: ['tile', '#e9d2aa'],
};
const KINDER_FLOORS = ['#e6a0b6', '#9fc4ea', '#f2d36b', '#a8d99a'];
const SIGN_COLORS = {
  classroom: '#1f5fae', kinder: '#d6457a', wc: '#5d6b73', office: '#255e3c', staff: '#7a4a1f', library: '#6a3f8f',
  meeting: '#3b4a8f', science: '#16806e', woodwork: '#8a5a2b', machine: '#555', storage: '#6b6b6b', gym: '#c0392b',
  changing: '#2a7f8a', homeec: '#c4781a', canteen: '#c26a1a', stairs: '#e07b12', lobby: '#e07b12',
};

export const world = {
  facadeWindows: [], // windows in the north wall (yard.js draws them on the outside too)
  facadeRuns: [], // wall faces on floor 0 that look out into the schoolyard
  yardTiles: [], // tiles on floor 0 that have schoolyard in them
  yardVisible: false,
  levels: [],
  rooms: [],
  doors: [],
  stairs: [],
  groups: [],
  signAtlas: null,
};

// ------------------------------------------------------------------------------------------- grids
function makeLevel(L) {
  const n = NX * NZ;
  return {
    L,
    y: L * H,
    floor: new Uint8Array(n),
    wall: new Uint8Array(n),
    outer: new Uint8Array(n),
    hole: new Uint8Array(n),
    room: new Uint8Array(n),
    outdoor: new Uint8Array(n), // schoolyard ground type (see OUT), 0 = inside
    keep: new Uint8Array(n), // keep clear of furniture (doors, stairs)
    occ: new Int16Array(n), // furniture: 0 = free, >0 static furniture id+1, <0 knockable -(id+1)
    boxes: [],
    hash: new Map(),
    group: new THREE.Group(),
  };
}

function rectCells(r, fn) {
  // closed range (walls on both edges)
  const i0 = ci(r[0]);
  const k0 = ck(r[1]);
  const i1 = ci(r[2]);
  const k1 = ck(r[3]);
  for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) fn(i, k);
}

function perimeterOf(mask, fn) {
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++) {
      if (!mask[idx(i, k)]) continue;
      let edge = false;
      for (let dk = -1; dk <= 1 && !edge; dk++)
        for (let di = -1; di <= 1; di++) {
          const a = i + di;
          const b = k + dk;
          if (!inside(a, b) || !mask[idx(a, b)]) {
            edge = true;
            break;
          }
        }
      fn(i, k, edge);
    }
}

function lineCells(axis, line, from, to, fn) {
  if (axis === 'x') {
    const i = ci(line);
    for (let k = ck(from); k <= ck(to); k++) fn(i, k);
  } else {
    const k = ck(line);
    for (let i = ci(from); i <= ci(to); i++) fn(i, k);
  }
}

export function rampHeight(s, z) {
  let t = s.up === 's' ? (z - s.z0) / (s.z1 - s.z0) : (s.z1 - z) / (s.z1 - s.z0);
  t = Math.max(0, Math.min(1, t));
  return s.level * H + t * H;
}

function buildGrids() {
  const levels = [];
  for (let L = 0; L < M.LEVELS; L++) levels.push(makeLevel(L));
  world.levels = levels;
  world.rooms = M.ROOMS.map((r, i) => Object.assign({ index: i + 1 }, r));
  world.stairs = M.STAIRS.map((s, i) => Object.assign({ index: i }, s));

  for (const lv of levels) {
    // 1. floor
    for (const r of M.FOOTPRINTS[lv.L]) rectCells(r, (i, k) => (lv.floor[idx(i, k)] = 1));
    // 2. outer walls
    perimeterOf(lv.floor, (i, k, edge) => {
      if (edge) {
        lv.wall[idx(i, k)] = WALL;
        lv.outer[idx(i, k)] = 1;
      }
    });
  }
  // 2b. the schoolyard on floor 0 (its fence is worked out separately from the building's walls)
  buildYardGrid(levels[0]);
  // 3. rooms
  for (const room of world.rooms) {
    const lv = levels[room.level];
    const mask = new Uint8Array(NX * NZ);
    for (const r of room.rects) rectCells(r, (i, k) => (mask[idx(i, k)] = 1));
    perimeterOf(mask, (i, k, edge) => {
      const c = idx(i, k);
      if (edge && !room.nowalls) lv.wall[c] = WALL;
      else lv.room[c] = room.index;
    });
    let sx = 0;
    let sz = 0;
    let a = 0;
    for (const r of room.rects) {
      const ar = (r[2] - r[0]) * (r[3] - r[1]);
      sx += ((r[0] + r[2]) / 2) * ar;
      sz += ((r[1] + r[3]) / 2) * ar;
      a += ar;
    }
    room.cx = sx / a;
    room.cz = sz / a;
    room.area = a;
  }
  // 4. extra walls
  for (const [L, axis, line, from, to] of M.EXTRA_WALLS) lineCells(axis, line, from, to, (i, k) => (levels[L].wall[idx(i, k)] = WALL));
  // 5. walkable stairs
  for (const s of world.stairs) {
    const lo = levels[s.level];
    const hi = levels[s.level + 1];
    const i0 = ci(s.x0);
    const i1 = ci(s.x1); // exclusive
    const k0 = ck(s.z0);
    const k1 = ck(s.z1); // exclusive
    s.i0 = i0;
    s.i1 = i1;
    s.k0 = k0;
    s.k1 = k1;
    for (let k = k0; k < k1; k++)
      for (let i = i0; i < i1; i++) {
        const c = idx(i, k);
        lo.wall[c] = 0;
        hi.wall[c] = 0;
        hi.floor[c] = 0;
        hi.hole[c] = 1;
        lo.keep[c] = 1;
        hi.keep[c] = 1;
      }
    // side walls on the lower level, railings on the upper level
    for (let k = k0 - 1; k <= k1; k++) {
      for (const i of [i0 - 1, i1]) {
        lo.wall[idx(i, k)] = WALL;
        if (!hi.wall[idx(i, k)]) hi.wall[idx(i, k)] = RAIL;
      }
    }
    const topRow = s.up === 's' ? k1 : k0 - 1;
    const lowRow = s.up === 's' ? k0 - 1 : k1;
    for (let i = i0 - 1; i <= i1; i++) {
      lo.wall[idx(i, topRow)] = WALL;
      if (!hi.wall[idx(i, lowRow)]) hi.wall[idx(i, lowRow)] = RAIL;
    }
    // keep the landings free of furniture
    for (let k = k0 - 8; k < k1 + 8; k++)
      for (let i = i0 - 4; i < i1 + 4; i++) {
        if (!inside(i, k)) continue;
        lo.keep[idx(i, k)] = 1;
        hi.keep[idx(i, k)] = 1;
      }
    // where you get on and off (used by the AI)
    const xm = (s.x0 + s.x1) / 2;
    const bottomZ = s.up === 's' ? s.z0 - 0.7 : s.z1 + 0.7;
    const topZ = s.up === 's' ? s.z1 + 0.7 : s.z0 - 0.7;
    s.bottom = { x: xm, z: bottomZ, L: s.level };
    s.top = { x: xm, z: topZ, L: s.level + 1 };
    s.length = Math.hypot(H, s.z1 - s.z0);
  }
  // 6. closed staircases
  for (const s of M.CLOSED_STAIRS) {
    const lv = levels[s.level];
    for (let k = ck(s.z0); k < ck(s.z1); k++) for (let i = ci(s.x0); i < ci(s.x1); i++) lv.wall[idx(i, k)] = BLOCK;
    const gateRow = s.up === 's' ? ck(s.z0) - 1 : ck(s.z1);
    for (let i = ci(s.x0) - 1; i <= ci(s.x1); i++) if (!lv.wall[idx(i, gateRow)]) lv.wall[idx(i, gateRow)] = RAIL;
  }
  // 7. doors
  for (const room of world.rooms) {
    const lv = levels[room.level];
    for (const d of room.doors) {
      const [axis, line, c, w] = d;
      const cells = [];
      if (axis === 'x') {
        const i = ci(line);
        for (let k = ck(c - w / 2); k < ck(c + w / 2); k++) cells.push([i, k]);
      } else {
        const k = ck(line);
        for (let i = ci(c - w / 2); i < ci(c + w / 2); i++) cells.push([i, k]);
      }
      for (const [i, k] of cells) {
        lv.wall[idx(i, k)] = 0;
        lv.room[idx(i, k)] = 0;
      }
      // which side of the wall is the room?
      const probe = axis === 'x' ? idx(ci(line) + 1, ck(c)) : idx(ci(c), ck(line) + 1);
      const side = lv.room[probe] === room.index ? 1 : -1;
      const door = { room, L: room.level, axis, line, c, w, side, open: 0, target: 0, leaves: [] };
      world.doors.push(door);
      // keep 1.6 m in front of and behind the door free
      const r = 1.6 / C;
      const dc = axis === 'x' ? [ci(line), ck(c)] : [ci(c), ck(line)];
      for (let dk = -r; dk <= r; dk++)
        for (let di = -r; di <= r; di++) {
          const a = dc[0] + di;
          const b = dc[1] + dk;
          if (!inside(a, b)) continue;
          if (axis === 'x' && Math.abs(dk) * C > w / 2 + 0.5) continue;
          if (axis === 'z' && Math.abs(di) * C > w / 2 + 0.5) continue;
          lv.keep[idx(a, b)] = 1;
        }
    }
  }
  // entrances: open onto the schoolyard, and keep clear on both sides
  for (const e of M.ENTRANCES) {
    const lv = levels[e.level];
    const k = ck(e.z);
    for (let i = ci(e.x - e.w / 2); i < ci(e.x + e.w / 2); i++) {
      lv.wall[idx(i, k)] = 0;
      lv.floor[idx(i, k)] = 1;
    }
    for (let k2 = ck(e.z - 3); k2 < ck(e.z + 2.5); k2++) for (let i = ci(e.x - e.w / 2 - 0.5); i < ci(e.x + e.w / 2 + 0.5); i++) if (inside(i, k2)) lv.keep[idx(i, k2)] = 1;
  }
}

function inRects(list, x, z) {
  for (const r of list || []) if (x >= r[0] && x < r[2] && z >= r[1] && z < r[3]) return true;
  return false;
}
function yardGround(x, z) {
  const Y = M.YARD;
  if (inRects(Y.turf, x, z)) return OUT.turf;
  if (inRects(Y.sand, x, z)) return OUT.sand;
  if (inRects(Y.rubber, x, z)) return OUT.rubber;
  if (inRects(Y.grass, x, z)) return OUT.grass;
  return OUT.asphalt;
}
// Ground cells north of the building. The cells on the edge become the fence – except along the
// building, where the yard runs right up to the school's outer wall (or becomes that wall where
// floor 0 has no rooms behind it).
function buildYardGrid(lv) {
  const [x0, z0, x1, z1] = M.YARD.rect;
  const mask = new Uint8Array(NX * NZ);
  const building = (c) => lv.floor[c] || lv.wall[c];
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++) {
      const x = centerX(i);
      const z = centerZ(k);
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      if (building(idx(i, k))) continue;
      mask[idx(i, k)] = 1;
    }
  const cells = [];
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++) {
      const c = idx(i, k);
      if (!mask[c]) continue;
      let edge = false;
      let towardsSchool = false;
      for (let dk = -1; dk <= 1; dk++)
        for (let di = -1; di <= 1; di++) {
          const a = i + di;
          const b = k + dk;
          if (!inside(a, b)) {
            edge = true;
            continue;
          }
          const n = idx(a, b);
          if (mask[n] || building(n)) continue;
          edge = true;
          if (dk > 0 && centerZ(b) > z1 - 0.01) towardsSchool = true;
        }
      cells.push([c, edge, towardsSchool]);
    }
  for (const [c, edge, towardsSchool] of cells) {
    lv.floor[c] = 1;
    lv.outdoor[c] = yardGround(centerX(c % NX), centerZ(Math.floor(c / NX)));
    if (edge) {
      lv.wall[c] = towardsSchool ? WALL : FENCE;
      if (towardsSchool) lv.outer[c] = 1;
    }
  }
}

// ------------------------------------------------------------------------------------ collision
function greedy(test) {
  const used = new Uint8Array(NX * NZ);
  const out = [];
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++) {
      const c = idx(i, k);
      if (used[c]) continue;
      const key = test(i, k);
      if (!key) continue;
      let i1 = i;
      while (i1 + 1 < NX && !used[idx(i1 + 1, k)] && test(i1 + 1, k) === key) i1++;
      let k1 = k;
      outer: while (k1 + 1 < NZ) {
        for (let a = i; a <= i1; a++) if (used[idx(a, k1 + 1)] || test(a, k1 + 1) !== key) break outer;
        k1++;
      }
      for (let b = k; b <= k1; b++) for (let a = i; a <= i1; a++) used[idx(a, b)] = 1;
      out.push({ i0: i, k0: k, i1, k1, key });
    }
  return out;
}

const HASH = 4;
function hashKey(bx, bz) {
  return bx * 1000 + bz;
}
export function addBox(lv, box) {
  lv.boxes.push(box);
  const bx0 = Math.floor(box.x0 / HASH);
  const bx1 = Math.floor(box.x1 / HASH);
  const bz0 = Math.floor(box.z0 / HASH);
  const bz1 = Math.floor(box.z1 / HASH);
  for (let bx = bx0; bx <= bx1; bx++)
    for (let bz = bz0; bz <= bz1; bz++) {
      const key = hashKey(bx, bz);
      let list = lv.hash.get(key);
      if (!list) lv.hash.set(key, (list = []));
      list.push(box);
    }
}
export function removeBox(lv, box) {
  box.dead = true;
}

let queryStamp = 1;
// All collision boxes on one level near (x, z).
export function queryBoxes(L, x, z, r, out) {
  out = out || [];
  const lv = world.levels[L];
  if (!lv) return out;
  queryStamp++;
  const bx0 = Math.floor((x - r) / HASH);
  const bx1 = Math.floor((x + r) / HASH);
  const bz0 = Math.floor((z - r) / HASH);
  const bz1 = Math.floor((z + r) / HASH);
  for (let bx = bx0; bx <= bx1; bx++)
    for (let bz = bz0; bz <= bz1; bz++) {
      const list = lv.hash.get(hashKey(bx, bz));
      if (!list) continue;
      for (const b of list) {
        if (b.dead || b.stamp === queryStamp) continue;
        b.stamp = queryStamp;
        if (b.x1 < x - r || b.x0 > x + r || b.z1 < z - r || b.z0 > z + r) continue;
        out.push(b);
      }
    }
  return out;
}

function buildCollision() {
  // the wall above every door (keeps the camera from peeking over it)
  for (const d of world.doors) {
    const lv = world.levels[d.L];
    const top = d.w > 2.6 ? 2.7 : 2.25;
    if (d.axis === 'x') {
      const x = OX + ci(d.line) * C;
      addBox(lv, { x0: x, x1: x + C, z0: d.c - d.w / 2, z1: d.c + d.w / 2, y0: lv.y + top, y1: lv.y + H, kind: 'lintel' });
    } else {
      const z = OZ + ck(d.line) * C;
      addBox(lv, { x0: d.c - d.w / 2, x1: d.c + d.w / 2, z0: z, z1: z + C, y0: lv.y + top, y1: lv.y + H, kind: 'lintel' });
    }
  }
  for (const e of M.ENTRANCES) {
    const lv = world.levels[e.level];
    const z = OZ + ck(e.z) * C;
    addBox(lv, { x0: e.x - e.w / 2, x1: e.x + e.w / 2, z0: z, z1: z + C, y0: lv.y + 2.6, y1: lv.y + H, kind: 'lintel' });
  }
  for (const lv of world.levels) {
    const rects = greedy((i, k) => lv.wall[idx(i, k)]);
    for (const r of rects) {
      addBox(lv, {
        x0: OX + r.i0 * C,
        z0: OZ + r.k0 * C,
        x1: OX + (r.i1 + 1) * C,
        z1: OZ + (r.k1 + 1) * C,
        y0: lv.y,
        y1: lv.y + H,
        kind: r.key === WALL ? 'wall' : r.key === RAIL ? 'rail' : r.key === FENCE ? 'fence' : 'block',
      });
    }
  }
}

// --------------------------------------------------------------------------------- queries
export function levelOfY(y) {
  return Math.max(0, Math.min(M.LEVELS - 1, Math.floor((y + 0.6) / H)));
}

// Height of the ground under (x, z) for something whose feet are at y.
export function groundAt(x, z, y) {
  let best = -Infinity;
  const i = cellI(x);
  const k = cellK(z);
  if (inside(i, k)) {
    const c = idx(i, k);
    const L0 = Math.max(0, Math.floor(y / H) - 1);
    const L1 = Math.min(M.LEVELS - 1, Math.floor(y / H) + 1);
    for (let L = L0; L <= L1; L++) {
      const lv = world.levels[L];
      if (lv.floor[c] && !lv.hole[c]) {
        const h = lv.y;
        if (h <= y + STEP && h > best) best = h;
      }
    }
  }
  for (const s of world.stairs) {
    if (x >= s.x0 - 0.05 && x <= s.x1 + 0.05 && z >= s.z0 && z <= s.z1) {
      const h = rampHeight(s, z);
      if (h <= y + STEP && h > best) best = h;
    }
  }
  return best;
}

export function stairAt(x, z, L) {
  for (const s of world.stairs) {
    if (L !== undefined && L !== s.level && L !== s.level + 1) continue;
    if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return s;
  }
  return null;
}

// Can you see from a to b on one level? Only real walls block the view.
export function losClear(L, x0, z0, x1, z1) {
  const lv = world.levels[L];
  if (!lv) return false;
  const dx = x1 - x0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  const steps = Math.ceil(dist / 0.18);
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const i = cellI(x0 + dx * t);
    const k = cellK(z0 + dz * t);
    if (!inside(i, k)) return false;
    const c = idx(i, k);
    if (lv.wall[c] === WALL) return false;
    if (!lv.floor[c] && !lv.hole[c]) return false;
  }
  return true;
}

export function roomAt(L, x, z) {
  const lv = world.levels[L];
  const i = cellI(x);
  const k = cellK(z);
  if (!lv || !inside(i, k)) return null;
  const r = lv.room[idx(i, k)];
  return r ? world.rooms[r - 1] : null;
}

export function roomName(L, x, z) {
  const r = roomAt(L, x, z);
  if (r) return r.name;
  const s = stairAt(x, z, L);
  if (s) return s.name;
  if (isOutdoor(L, x, z)) return M.YARD.name;
  return M.HALL_NAMES[L];
}

// Is (x, z) out in the schoolyard? (0 = no, otherwise the kind of ground, see OUT)
export function isOutdoor(L, x, z) {
  const lv = world.levels[L];
  const i = cellI(x);
  const k = cellK(z);
  if (!lv || !inside(i, k)) return 0;
  return lv.outdoor[idx(i, k)];
}

export function isFree(L, x, z) {
  const lv = world.levels[L];
  const i = cellI(x);
  const k = cellK(z);
  if (!lv || !inside(i, k)) return false;
  const c = idx(i, k);
  return lv.floor[c] && !lv.wall[c] && !lv.occ[c];
}

// ----------------------------------------------------------------------------------- meshes
function wallColorFor(L, roomIdx) {
  if (!roomIdx) return TYPE_WALL.hall;
  const room = world.rooms[roomIdx - 1];
  if (room.type === 'kinder') return KINDER_WALLS[room.index % KINDER_WALLS.length];
  return TYPE_WALL[room.type] || TYPE_WALL.hall;
}

function floorFor(roomIdx) {
  if (!roomIdx) return TYPE_FLOOR.hall;
  const room = world.rooms[roomIdx - 1];
  if (room.type === 'kinder') return ['carpet', KINDER_FLOORS[room.index % KINDER_FLOORS.length]];
  return TYPE_FLOOR[room.type] || TYPE_FLOOR.hall;
}

// How bright the baked light is (1.0 in the light map = this much light).
export const LIGHTMAP_INTENSITY = 1.75 * Math.PI;
const surfaces = {};
const shared = {};
function makeSharedTextures() {
  surfaces.plaster = T.plasterSurface();
  surfaces.lino = T.vinylSurface();
  surfaces.carpet = T.carpetSurface();
  surfaces.tile = T.ceramicSurface();
  surfaces.wood = T.woodSurface();
  surfaces.concrete = T.concreteSurface();
  surfaces.ceiling = T.ceilingSurface();
  surfaces.asphalt = T.asphaltSurface();
  surfaces.grass = T.grassSurface();
  surfaces.turf = T.turfSurface();
  surfaces.sand = T.sandSurface();
  surfaces.rubber = T.rubberSurface();
  shared.outside = T.outsideTexture();
  shared.lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.35, 2.2) });
  shared.glass = new THREE.MeshBasicMaterial({ map: shared.outside, vertexColors: true });
  shared.door = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, envMapIntensity: 0.45 });
  shared.sign = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.92, 0.92, 0.92) });
  world.shared = shared;
}

function lightTexture(lv) {
  const data = new Uint8Array(NX * NZ * 4);
  for (let i = 0; i < NX * NZ; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 100;
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, NX, NZ, THREE.RGBAFormat);
  t.channel = 1;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function levelMaterials(lv) {
  lv.lightTex = lightTexture(lv);
  lv.floorLightTex = lightTexture(lv);
  const std = (o) =>
    new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.85, metalness: 0, lightMap: lv.lightTex, lightMapIntensity: LIGHTMAP_INTENSITY, envMapIntensity: 0.1 }, o));
  const floor = (srf, rough, env, scale) =>
    std({ map: srf.map, normalMap: srf.normal, normalScale: new THREE.Vector2(scale, scale), roughness: rough, envMapIntensity: env, lightMap: lv.floorLightTex });
  lv.mats = {
    struct: std({ map: surfaces.plaster.map, normalMap: surfaces.plaster.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.82 }),
    lino: floor(surfaces.lino, 0.3, 0.22, 0.6),
    carpet: floor(surfaces.carpet, 0.96, 0.06, 0.8),
    tile: floor(surfaces.tile, 0.2, 0.25, 0.8),
    wood: floor(surfaces.wood, 0.38, 0.2, 0.7),
    concrete: floor(surfaces.concrete, 0.78, 0.1, 0.6),
    asphalt: floor(surfaces.asphalt, 0.9, 0.05, 0.8),
    grass: floor(surfaces.grass, 0.95, 0.03, 1.0),
    turf: floor(surfaces.turf, 0.85, 0.04, 0.8),
    sand: floor(surfaces.sand, 0.97, 0.02, 1.0),
    rubber: floor(surfaces.rubber, 0.9, 0.04, 0.7),
    ceiling: std({ map: surfaces.ceiling.map, normalMap: surfaces.ceiling.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92, envMapIntensity: 0.08 }),
    furn: std({ roughness: 0.55, envMapIntensity: 0.2 }),
    board: std({ roughness: 0.15, envMapIntensity: 0.35, vertexColors: false }),
  };
}

const UV_SCALE = { lino: 2, carpet: 1.5, tile: 0.6, wood: 2.5, concrete: 2.5, asphalt: 4, grass: 3, turf: 2, sand: 3, rubber: 2 };

function makeTiles(lv) {
  lv.tiles = [];
  for (let t = 0; t < TX * TZ; t++) {
    const g = new THREE.Group();
    g.matrixAutoUpdate = false;
    lv.group.add(g);
    lv.tiles.push({ group: g });
  }
  lv.tileVis = new Uint8Array(TX * TZ);
  lv.lamps = [];
  lv.windowLights = [];
}

function buildWalls(lv) {
  const b = new TileBatch();
  const y0 = lv.y;
  const levelStripe = col(LEVEL_COLORS[lv.L]);
  const walkable = (c) => (lv.floor[c] || lv.hole[c]) && lv.wall[c] !== WALL;
  const emit = (dir, line, a0, a1, key) => {
    // dir: 0 = face looking -z, 1 = +z, 2 = -x, 3 = +x ; key = room index + 1 of the side we look from
    if (key === OUTSIDE_KEY) return emitFacade(b, dir, line, a0, a1, y0);
    const base = col(wallColorFor(lv.L, key - 1));
    const isHall = key - 1 === 0 || ['stairs', 'lobby'].includes(world.rooms[key - 2] ? world.rooms[key - 2].type : '');
    // soft darkening near the floor and the ceiling (ambient occlusion)
    const dark = shade(base, 0.78);
    const topc = shade(base, 0.9);
    const bands = isHall
      ? [[0, 0.11, shade(base, 0.38)], [0.11, 1.05, shade(base, 0.82), shade(base, 0.9)], [1.05, 1.2, levelStripe], [1.2, 2.9, base], [2.9, H, base, topc]]
      : [[0, 0.11, shade(base, 0.42)], [0.11, 0.7, dark, base], [0.7, 2.9, base], [2.9, H, base, topc]];
    for (const [h0, h1, cc, ct] of bands) {
      if (dir === 0) b.vquadZ(a0, a1, line, y0 + h0, y0 + h1, -1, cc, 1, ct);
      else if (dir === 1) b.vquadZ(a0, a1, line, y0 + h0, y0 + h1, 1, cc, 1, ct);
      else if (dir === 2) b.vquadX(a0, a1, line, y0 + h0, y0 + h1, -1, cc, 1, ct);
      else b.vquadX(a0, a1, line, y0 + h0, y0 + h1, 1, cc, 1, ct);
    }
    // skirting board sticks out a little
    const sk = shade(base, 0.35);
    if (dir === 0) b.box(a0, y0, line - 0.015, a1, y0 + 0.11, line, sk, true);
    else if (dir === 1) b.box(a0, y0, line, a1, y0 + 0.11, line + 0.015, sk, true);
    else if (dir === 2) b.box(line - 0.015, y0, a0, line, y0 + 0.11, a1, sk, true);
    else b.box(line, y0, a0, line + 0.015, y0 + 0.11, a1, sk, true);
  };
  for (let k = 0; k < NZ; k++) {
    for (const [dir, nk, zl] of [[0, k - 1, OZ + k * C], [1, k + 1, OZ + (k + 1) * C]]) {
      let run = null;
      for (let i = 0; i <= NX; i++) {
        let key = 0;
        if (i < NX && inside(i, nk) && lv.wall[idx(i, k)] === WALL && walkable(idx(i, nk))) key = lv.outdoor[idx(i, nk)] ? OUTSIDE_KEY : lv.room[idx(i, nk)] + 1;
        if (run && (key !== run.key || !key)) {
          emit(dir, zl, OX + run.i0 * C, OX + i * C, run.key);
          run = null;
        }
        if (key && !run) run = { i0: i, key };
      }
    }
  }
  for (let i = 0; i < NX; i++) {
    for (const [dir, ni, xl] of [[2, i - 1, OX + i * C], [3, i + 1, OX + (i + 1) * C]]) {
      let run = null;
      for (let k = 0; k <= NZ; k++) {
        let key = 0;
        if (k < NZ && inside(ni, k) && lv.wall[idx(i, k)] === WALL && walkable(idx(ni, k))) key = lv.outdoor[idx(ni, k)] ? OUTSIDE_KEY : lv.room[idx(ni, k)] + 1;
        if (run && (key !== run.key || !key)) {
          emit(dir, xl, OZ + run.k0 * C, OZ + k * C, run.key);
          run = null;
        }
        if (key && !run) run = { k0: k, key };
      }
    }
  }
  // edges of the floor slab around stair holes
  const slab = col('#9c968a');
  for (let k = 1; k < NZ - 1; k++)
    for (let i = 1; i < NX - 1; i++) {
      const c = idx(i, k);
      if (!lv.hole[c]) continue;
      const x0 = OX + i * C;
      const z0 = OZ + k * C;
      if (lv.floor[idx(i, k - 1)]) b.vquadZ(x0, x0 + C, z0, lv.y - 0.4, lv.y, 1, slab);
      if (lv.floor[idx(i, k + 1)]) b.vquadZ(x0, x0 + C, z0 + C, lv.y - 0.4, lv.y, -1, slab);
      if (lv.floor[idx(i - 1, k)]) b.vquadX(z0, z0 + C, x0, lv.y - 0.4, lv.y, 1, slab);
      if (lv.floor[idx(i + 1, k)]) b.vquadX(z0, z0 + C, x0 + C, lv.y - 0.4, lv.y, -1, slab);
    }
  // railings: brushed steel posts, wooden handrail, glass
  const railRects = greedy((i, k) => (lv.wall[idx(i, k)] === RAIL ? 1 : 0));
  const metal = col('#8b949c');
  const handrail = col('#9a6a3e');
  const glassCol = col('#b9dcea');
  for (const r of railRects) {
    const x0 = OX + r.i0 * C;
    const z0 = OZ + r.k0 * C;
    const x1 = OX + (r.i1 + 1) * C;
    const z1 = OZ + (r.k1 + 1) * C;
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    if (x1 - x0 >= z1 - z0) {
      b.box(x0, lv.y + 1.0, mz - 0.05, x1, lv.y + 1.07, mz + 0.05, handrail);
      b.box(x0, lv.y + 0.1, mz - 0.012, x1, lv.y + 0.98, mz + 0.012, glassCol);
      for (let x = x0; x <= x1 + 0.01; x += Math.max(0.25, (x1 - x0) / Math.max(1, Math.round((x1 - x0) / 1.2)))) b.box(x - 0.025, lv.y, mz - 0.025, x + 0.025, lv.y + 1.0, mz + 0.025, metal);
    } else {
      b.box(mx - 0.05, lv.y + 1.0, z0, mx + 0.05, lv.y + 1.07, z1, handrail);
      b.box(mx - 0.012, lv.y + 0.1, z0, mx + 0.012, lv.y + 0.98, z1, glassCol);
      for (let z = z0; z <= z1 + 0.01; z += Math.max(0.25, (z1 - z0) / Math.max(1, Math.round((z1 - z0) / 1.2)))) b.box(mx - 0.025, lv.y, z - 0.025, mx + 0.025, lv.y + 1.0, z + 0.025, metal);
    }
  }
  for (const s of world.stairs.filter((s) => s.level === lv.L)) stairSteps(b, s.x0, s.x1, s.z0, s.z1, s.up, lv.y, H, 20);
  for (const s of M.CLOSED_STAIRS.filter((s) => s.level === lv.L)) {
    stairSteps(b, s.x0, s.x1, s.z0, s.z1, s.up, lv.y, H, 20);
    const gz = s.up === 's' ? s.z0 - 0.12 : s.z1 + 0.12;
    const bar = col('#3b3f45');
    b.box(s.x0 - 0.1, lv.y + 1.6, gz - 0.04, s.x1 + 0.1, lv.y + 1.7, gz + 0.04, bar);
    for (let x = s.x0; x <= s.x1 + 0.01; x += 0.18) b.box(x - 0.02, lv.y, gz - 0.02, x + 0.02, lv.y + 1.7, gz + 0.02, bar);
  }
  // lintels and painted wooden frames around the doors
  const frame = col('#efe9dc');
  const lint = col('#ece6d8');
  for (const d of world.doors) {
    if (d.L !== lv.L) continue;
    const top = d.w > 2.6 ? 2.7 : 2.25;
    const t = 0.07;
    if (d.axis === 'x') {
      const x = OX + ci(d.line) * C;
      b.box(x, lv.y + top, d.c - d.w / 2, x + C, lv.y + H, d.c + d.w / 2, lint);
      if (d.w <= 3) {
        b.box(x - 0.025, lv.y, d.c - d.w / 2 - t, x + C + 0.025, lv.y + top + t, d.c - d.w / 2, frame);
        b.box(x - 0.025, lv.y, d.c + d.w / 2, x + C + 0.025, lv.y + top + t, d.c + d.w / 2 + t, frame);
        b.box(x - 0.025, lv.y + top, d.c - d.w / 2, x + C + 0.025, lv.y + top + t, d.c + d.w / 2, frame);
      }
    } else {
      const z = OZ + ck(d.line) * C;
      b.box(d.c - d.w / 2, lv.y + top, z, d.c + d.w / 2, lv.y + H, z + C, lint);
      if (d.w <= 3) {
        b.box(d.c - d.w / 2 - t, lv.y, z - 0.025, d.c - d.w / 2, lv.y + top + t, z + C + 0.025, frame);
        b.box(d.c + d.w / 2, lv.y, z - 0.025, d.c + d.w / 2 + t, lv.y + top + t, z + C + 0.025, frame);
        b.box(d.c - d.w / 2, lv.y + top, z - 0.025, d.c + d.w / 2, lv.y + top + t, z + C + 0.025, frame);
      }
    }
  }
  for (const e of M.ENTRANCES.filter((e) => e.level === lv.L)) {
    // an open doorway: wall above (plaster inside, brick outside), a dark metal frame and door mats
    const z = OZ + ck(e.z) * C;
    const x0 = e.x - e.w / 2;
    const x1 = e.x + e.w / 2;
    const metal = col('#2e3a46');
    b.box(x0, lv.y + 2.6, z, x1, lv.y + H, z + C, col(TYPE_WALL.hall));
    b.box(x0, lv.y + 2.5, z - 0.03, x1, lv.y + 2.62, z + C + 0.03, metal);
    for (const x of [x0, x1 - 0.1]) b.box(x, lv.y, z - 0.03, x + 0.1, lv.y + 2.6, z + C + 0.03, metal);
    b.box(x0 + 0.1, lv.y + 0.001, z + C, x1 - 0.1, lv.y + 0.015, z + C + 1.6, col('#3a332c'));
    b.box(x0 + 0.1, lv.y + 0.001, z - 1.4, x1 - 0.1, lv.y + 0.015, z, col('#3a332c'));
  }
  lv.structBatch = b; // light fixtures and window frames are added later
}

// Wall faces that look out into the schoolyard are drawn by yard.js as one brick facade
// (with the floors above), so here they are only remembered.
function emitFacade(b, dir, line, a0, a1, y0) {
  world.facadeRuns.push({ dir, line, a0, a1, y0 });
}

function stairSteps(b, x0, x1, z0, z1, up, y0, rise, n) {
  const d = (z1 - z0) / n;
  const step = col('#bdb7ab');
  const nose = col('#3b3f45');
  for (let j = 0; j < n; j++) {
    const top = y0 + ((j + 1) * rise) / n;
    let za;
    let zb;
    if (up === 's') {
      za = z0 + j * d;
      zb = za + d;
    } else {
      zb = z1 - j * d;
      za = zb - d;
    }
    b.box(x0, y0, za, x1, top, zb, j % 2 ? step : shade(step, 0.96), true);
    const nz = up === 's' ? za : zb - 0.05;
    b.box(x0, top - 0.005, nz, x1, top + 0.012, nz + 0.05, nose, true);
  }
}

function buildFloors(lv) {
  const batches = {};
  const get = (kind) => (batches[kind] = batches[kind] || new TileBatch());
  const rects = greedy((i, k) => {
    const c = idx(i, k);
    if (!lv.floor[c] || lv.wall[c] === WALL) return 0;
    if (lv.outdoor[c]) return 1000 + lv.outdoor[c];
    return lv.room[c] + 1;
  });
  let gymRoom = null;
  for (const r of rects) {
    const [kind, color] = r.key > 1000 ? OUT_FLOOR[r.key - 1000] : floorFor(r.key - 1);
    if (kind === 'gym') {
      gymRoom = world.rooms[r.key - 2];
      continue;
    }
    get(kind).hquad(OX + r.i0 * C, OZ + r.k0 * C, OX + (r.i1 + 1) * C, OZ + (r.k1 + 1) * C, lv.y, true, col(color), UV_SCALE[kind]);
  }
  for (const kind in batches) batches[kind].build(lv, lv.mats[kind], 0);
  if (gymRoom) {
    // the gym court texture is stretched over the whole room, cut into tiles
    const [x0, z0, x1, z1] = gymRoom.rects[0];
    const gx0 = x0 + C;
    const gz0 = z0 + C;
    const tb = new TileBatch();
    const white = [1, 1, 1];
    for (const [a, bb] of splitRange(gx0, x1, OX))
      for (const [c, d] of splitRange(gz0, z1, OZ)) {
        const u = (x) => (x - gx0) / (x1 - gx0);
        const v = (z) => 1 - (z - gz0) / (z1 - gz0);
        tb.at((a + bb) / 2, (c + d) / 2).quad([a, lv.y + 0.002, d], [bb, lv.y + 0.002, d], [bb, lv.y + 0.002, c], [a, lv.y + 0.002, c], [0, 1, 0], white, [[u(a), v(d)], [u(bb), v(d)], [u(bb), v(c)], [u(a), v(c)]]);
      }
    const mat = new THREE.MeshStandardMaterial({ map: T.gymTexture(x1 - gx0, z1 - gz0), normalMap: surfaces.wood.normal, roughness: 0.3, envMapIntensity: 0.22, lightMap: lv.floorLightTex, lightMapIntensity: LIGHTMAP_INTENSITY });
    tb.build(lv, mat, 0);
  }
}

function buildCeiling(lv) {
  const above = world.levels[lv.L + 1];
  const b = new TileBatch();
  const lamps = lv.glassBatch;
  const sb = lv.structBatch;
  const rects = greedy((i, k) => {
    const c = idx(i, k);
    if (!lv.floor[c] && !lv.wall[c] && !lv.hole[c]) return 0;
    if (lv.outdoor[c]) return 0;
    if (above && above.hole[c]) return 0;
    return 1;
  });
  const cc = col('#f2f1ec');
  for (const r of rects) b.hquad(OX + r.i0 * C, OZ + r.k0 * C, OX + (r.i1 + 1) * C, OZ + (r.k1 + 1) * C, lv.y + H, false, cc, 1.2);
  b.build(lv, lv.mats.ceiling);
  // light fittings in a regular grid wherever there is ceiling
  const housing = col('#d9d9d4');
  const white = [2.3, 2.25, 2.1];
  const lampUV = [[0.001, 0.006], [0.999, 0.006], [0.999, 0.02], [0.001, 0.02]];
  for (let z = 1.75; z < 54; z += 3.5)
    for (let x = 1.75; x < 61; x += 3.5) {
      let ok = true;
      for (const [dx, dz] of [[-0.8, -0.4], [0.8, 0.4], [0.8, -0.4], [-0.8, 0.4]]) {
        const i = cellI(x + dx);
        const k = cellK(z + dz);
        if (!inside(i, k)) {
          ok = false;
          break;
        }
        const c = idx(i, k);
        if ((!lv.floor[c] && !lv.hole[c]) || lv.wall[c] || lv.outdoor[c] || (above && above.hole[c])) ok = false;
      }
      if (!ok) continue;
      sb.box(x - 0.66, lv.y + H - 0.06, z - 0.26, x + 0.66, lv.y + H, z + 0.26, housing, false);
      const y = lv.y + H - 0.065;
      lamps.quad([x - 0.6, y, z - 0.2], [x + 0.6, y, z - 0.2], [x + 0.6, y, z + 0.2], [x - 0.6, y, z + 0.2], [0, -1, 0], white, lampUV);
      lv.lamps.push({ x, z });
    }
}

function buildWindows(lv) {
  const glass = lv.glassBatch;
  const glassCol = [1.15, 1.15, 1.15];
  const sb = lv.structBatch;
  const frameC = col('#f5f4ef');
  const sill = col('#d8d2c6');
  const y0 = lv.y + 0.95;
  const y1 = lv.y + 2.4;
  const place = (dir, line, a0, a1) => {
    const len = a1 - a0;
    if (len < 1.8) return;
    const n = Math.max(1, Math.floor((len - 0.6) / 2.4));
    const step = len / n;
    for (let j = 0; j < n; j++) {
      const m = a0 + step * (j + 0.5);
      if (dir <= 1 && M.ENTRANCES.some((e) => e.level === lv.L && Math.abs(line - e.z) < 1 && Math.abs(m - e.x) < e.w / 2 + 1.2)) continue;
      const w = Math.min(1.6, step - 0.6);
      const nrm = dir === 0 ? -1 : dir === 1 ? 1 : dir === 2 ? -1 : 1;
      const off = nrm * 0.01;
      // the view outside: a panorama that continues from window to window
      const u0 = (m - w / 2) / 40 + lv.L * 0.21 + dir * 0.13;
      const u1 = (m + w / 2) / 40 + lv.L * 0.21 + dir * 0.13;
      const v0 = 0.25 + lv.L * 0.08;
      const v1 = 0.72 + lv.L * 0.08;
      if (dir <= 1) {
        const z = line + off;
        const a = nrm < 0 ? [m + w / 2, m - w / 2] : [m - w / 2, m + w / 2];
        glass.quad([a[0], y0, z], [a[1], y0, z], [a[1], y1, z], [a[0], y1, z], [0, 0, nrm], glassCol, nrm < 0 ? [[u1, v0], [u0, v0], [u0, v1], [u1, v1]] : [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
        const t = 0.06;
        const z2 = line + nrm * 0.06;
        const zz = [Math.min(line, z2), Math.max(line, z2)];
        sb.box(m - w / 2 - t, y0 - t, zz[0], m + w / 2 + t, y0, zz[1], frameC);
        sb.box(m - w / 2 - t, y1, zz[0], m + w / 2 + t, y1 + t, zz[1], frameC);
        sb.box(m - w / 2 - t, y0, zz[0], m - w / 2, y1, zz[1], frameC);
        sb.box(m + w / 2, y0, zz[0], m + w / 2 + t, y1, zz[1], frameC);
        sb.box(m - 0.025, y0, zz[0], m + 0.025, y1, zz[1], frameC);
        sb.box(m - w / 2, y0 + (y1 - y0) * 0.62, zz[0], m + w / 2, y0 + (y1 - y0) * 0.62 + 0.04, zz[1], frameC);
        const zs = [Math.min(line, line + nrm * 0.2), Math.max(line, line + nrm * 0.2)];
        sb.box(m - w / 2 - 0.12, y0 - 0.09, zs[0], m + w / 2 + 0.12, y0 - 0.05, zs[1], sill);
        lv.windowLights.push({ x: m, z: line + nrm * 0.35, nx: 0, nz: nrm });
        // the same window seen from the schoolyard
        const back = line - nrm * C;
        if (nrm > 0 && Math.abs(back) < 0.01) world.facadeWindows.push({ L: lv.L, x: m, z: back, w, y0, y1 });
      } else {
        const x = line + off;
        const a = nrm < 0 ? [m - w / 2, m + w / 2] : [m + w / 2, m - w / 2];
        glass.quad([x, y0, a[0]], [x, y0, a[1]], [x, y1, a[1]], [x, y1, a[0]], [nrm, 0, 0], glassCol, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
        const t = 0.06;
        const x2 = line + nrm * 0.06;
        const xx = [Math.min(line, x2), Math.max(line, x2)];
        sb.box(xx[0], y0 - t, m - w / 2 - t, xx[1], y0, m + w / 2 + t, frameC);
        sb.box(xx[0], y1, m - w / 2 - t, xx[1], y1 + t, m + w / 2 + t, frameC);
        sb.box(xx[0], y0, m - w / 2 - t, xx[1], y1, m - w / 2, frameC);
        sb.box(xx[0], y0, m + w / 2, xx[1], y1, m + w / 2 + t, frameC);
        sb.box(xx[0], y0, m - 0.025, xx[1], y1, m + 0.025, frameC);
        sb.box(xx[0], y0 + (y1 - y0) * 0.62, m - w / 2, xx[1], y0 + (y1 - y0) * 0.62 + 0.04, m + w / 2, frameC);
        const xs = [Math.min(line, line + nrm * 0.2), Math.max(line, line + nrm * 0.2)];
        sb.box(xs[0], y0 - 0.09, m - w / 2 - 0.12, xs[1], y0 - 0.05, m + w / 2 + 0.12, sill);
        lv.windowLights.push({ x: line + nrm * 0.35, z: m, nx: nrm, nz: 0 });
      }
    }
  };
  for (let k = 0; k < NZ; k++) {
    for (const [dir, nk, zl] of [[0, k - 1, OZ + k * C], [1, k + 1, OZ + (k + 1) * C]]) {
      let run = null;
      for (let i = 0; i <= NX; i++) {
        const ok = i < NX && inside(i, nk) && lv.outer[idx(i, k)] && lv.wall[idx(i, k)] === WALL && lv.floor[idx(i, nk)] && !lv.wall[idx(i, nk)] && !lv.outdoor[idx(i, nk)];
        const okLevel = lv.L > 0 || OZ + k * C <= 0.5;
        if (run && !(ok && okLevel)) {
          place(dir, zl, OX + run * C, OX + i * C);
          run = null;
        }
        if (ok && okLevel && run === null) run = i;
      }
    }
  }
  if (lv.L > 0)
    for (let i = 0; i < NX; i++) {
      for (const [dir, ni, xl] of [[2, i - 1, OX + i * C], [3, i + 1, OX + (i + 1) * C]]) {
        let run = null;
        for (let k = 0; k <= NZ; k++) {
          const ok = k < NZ && inside(ni, k) && lv.outer[idx(i, k)] && lv.wall[idx(i, k)] === WALL && lv.floor[idx(ni, k)] && !lv.wall[idx(ni, k)] && !lv.outdoor[idx(ni, k)];
          if (run !== null && !ok) {
            place(dir, xl, OZ + run * C, OZ + k * C);
            run = null;
          }
          if (ok && run === null) run = k;
        }
      }
    }
  // entrances: daylight comes in through the open doors
  for (const e of M.ENTRANCES.filter((e) => e.level === lv.L)) {
    const z = OZ + ck(e.z) * C + C;
    lv.windowLights.push({ x: e.x, z: z + 0.5, nx: 0, nz: 1, big: true });
  }
}

// door leaves: one instanced mesh per level
function buildDoors(lv) {
  const leafShape = new Shape();
  leafShape.box(1, 2.12, 0.045, '#c4935d', 0.5, 0, 0);
  leafShape.box(0.92, 0.03, 0.05, '#b5844f', 0.5, 2.04, 0);
  leafShape.box(0.2, 0.72, 0.055, '#cfe6f2', 0.72, 1.22, 0);
  leafShape.box(0.24, 0.04, 0.06, '#e8e2d6', 0.72, 1.18, 0);
  leafShape.box(0.24, 0.04, 0.06, '#e8e2d6', 0.72, 1.94, 0);
  leafShape.box(0.13, 0.03, 0.13, '#c9cdd1', 0.87, 1.0, 0);
  leafShape.box(0.92, 0.18, 0.05, '#a9a9a2', 0.5, 0.02, 0);
  const geo = leafShape.geometry();
  const leaves = [];
  for (const d of world.doors) {
    if (d.L !== lv.L || d.w > 3.1) continue;
    const double = d.w >= 2.4;
    const wLeaf = double ? d.w / 2 - 0.04 : d.w - 0.08;
    let hinge;
    let theta0;
    let delta;
    const s = d.side;
    if (d.axis === 'z') {
      const z = OZ + ck(d.line) * C + C / 2;
      hinge = [d.c - d.w / 2 + 0.04, z];
      theta0 = 0;
      delta = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    } else {
      const x = OX + ci(d.line) * C + C / 2;
      hinge = [x, d.c - d.w / 2 + 0.04];
      theta0 = -Math.PI / 2;
      delta = s > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    leaves.push({ door: d, x: hinge[0], z: hinge[1], theta0, delta, w: wLeaf });
    if (double) {
      const h2 = d.axis === 'z' ? [d.c + d.w / 2 - 0.04, hinge[1]] : [hinge[0], d.c + d.w / 2 - 0.04];
      leaves.push({ door: d, x: h2[0], z: h2[1], theta0: theta0 + Math.PI, delta: -delta, w: wLeaf });
    }
  }
  if (!leaves.length) return;
  const mesh = new THREE.InstancedMesh(geo, shared.door, leaves.length);
  mesh.frustumCulled = false;
  lv.group.add(mesh);
  lv.doorMesh = mesh;
  lv.doorLeaves = leaves;
  leaves.forEach((leaf, n) => {
    leaf.index = n;
    leaf.door.leaves.push(leaf);
  });
  updateDoorLeaves(lv, true);
}

const m4 = new THREE.Matrix4();
const q4 = new THREE.Quaternion();
const p4 = new THREE.Vector3();
const s4 = new THREE.Vector3();
const yAxis = new THREE.Vector3(0, 1, 0);
function updateDoorLeaves(lv, all) {
  if (!lv.doorLeaves) return;
  let dirty = false;
  for (const leaf of lv.doorLeaves) {
    const d = leaf.door;
    if (!all && !d.moving) continue;
    const t = d.open * d.open * (3 - 2 * d.open);
    q4.setFromAxisAngle(yAxis, leaf.theta0 + leaf.delta * t * 0.95);
    p4.set(leaf.x, lv.y, leaf.z);
    s4.set(leaf.w, 1, 1);
    m4.compose(p4, q4, s4);
    lv.doorMesh.setMatrixAt(leaf.index, m4);
    dirty = true;
  }
  if (dirty) lv.doorMesh.instanceMatrix.needsUpdate = true;
}

// Called every frame with everyone who can open doors.
export function updateDoors(dt, actors, onSound) {
  for (const d of world.doors) {
    if (!d.leaves.length) continue;
    let near = false;
    const dx = d.axis === 'x' ? OX + ci(d.line) * C : d.c;
    const dz = d.axis === 'x' ? d.c : OZ + ck(d.line) * C;
    for (const a of actors) {
      if (Math.abs(a.y - d.L * H) > 1.6) continue;
      if (Math.abs(a.x - dx) < 1.7 + d.w / 2 && Math.abs(a.z - dz) < 1.7 + d.w / 2 && Math.hypot(a.x - dx, a.z - dz) < 1.6 + d.w / 2) {
        near = true;
        break;
      }
    }
    const target = near ? 1 : 0;
    if (target !== d.target && onSound) onSound(d, target, dx, dz);
    d.target = target;
    const before = d.open;
    if (d.open < d.target) d.open = Math.min(1, d.open + dt * 3.2);
    else if (d.open > d.target) d.open = Math.max(0, d.open - dt * 1.6);
    d.moving = before !== d.open;
  }
  for (const lv of world.levels) updateDoorLeaves(lv, false);
}

function buildSigns(lv, atlas) {
  const b = new TileBatch();
  const put = (x, y, z, w, h, dir, uv) => {
    const u = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
    if (dir === 'n') b.quad([x + w / 2, y, z], [x - w / 2, y, z], [x - w / 2, y + h, z], [x + w / 2, y + h, z], [0, 0, -1], [1, 1, 1], u);
    else if (dir === 's') b.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], [0, 0, 1], [1, 1, 1], u);
    else if (dir === 'w') b.quad([x, y, z - w / 2], [x, y, z + w / 2], [x, y + h, z + w / 2], [x, y + h, z - w / 2], [-1, 0, 0], [1, 1, 1], u);
    else b.quad([x, y, z + w / 2], [x, y, z - w / 2], [x, y + h, z - w / 2], [x, y + h, z + w / 2], [1, 0, 0], [1, 1, 1], u);
  };
  for (const d of world.doors) {
    if (d.L !== lv.L || d.room.type === 'lobby') continue;
    const room = d.room;
    const sub = room.type === 'stairs' ? M.LEVEL_NAMES[lv.L] : null;
    const uv = atlas.add(room.name, SIGN_COLORS[room.type] || '#1f3b5c', '#fff', sub);
    const out = -d.side;
    const along = d.c + d.w / 2 + 0.45;
    const y = lv.y + 1.75;
    if (d.axis === 'z') {
      const z0 = OZ + ck(d.line) * C;
      const z = out < 0 ? z0 - 0.015 : z0 + C + 0.015;
      put(along, y, z, 0.8, 0.2, out < 0 ? 'n' : 's', uv);
    } else {
      const x0 = OX + ci(d.line) * C;
      const x = out < 0 ? x0 - 0.015 : x0 + C + 0.015;
      put(x, y, along, 0.8, 0.2, out < 0 ? 'w' : 'e', uv);
    }
  }
  for (const e of M.ENTRANCES.filter((e) => e.level === lv.L)) {
    const z = OZ + ck(e.z) * C;
    const uvIn = atlas.add(e.name.toUpperCase(), '#2e3a46', '#ffffff', 'Ut till skolgården');
    put(e.x, lv.y + 2.85, z + C + 0.015, 1.6, 0.4, 's', uvIn);
    const uvOut = atlas.add(e.name.toUpperCase(), '#2e3a46', '#ffffff', 'Välkommen!');
    put(e.x, lv.y + 3.4, -1.53, 1.6, 0.4, 'n', uvOut); // standing on the front edge of the canopy (yard.js)
  }
  for (const s of M.CLOSED_STAIRS.filter((s) => s.level === lv.L)) {
    const uv = atlas.add(s.sign, '#b3261e', '#ffffff');
    const gz = s.up === 's' ? s.z0 - 0.2 : s.z1 + 0.2;
    put((s.x0 + s.x1) / 2, lv.y + 1.85, gz, 1.6, 0.4, s.up === 's' ? 'n' : 's', uv);
  }
  shared.sign.map = atlas.texture;
  b.build(lv, shared.sign, undefined, false);
}

// --------------------------------------------------------------------------------------- build
export function buildWorld(scene) {
  makeSharedTextures();
  buildGrids();
  buildCollision();
  const lv0 = world.levels[0];
  const yt = new Set();
  for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) if (lv0.outdoor[idx(i, k)]) yt.add(tileOf(centerX(i), centerZ(k)));
  world.yardTiles = [...yt];
  const atlas = new T.SignAtlas();
  world.signAtlas = atlas;
  for (const lv of world.levels) {
    makeTiles(lv);
    levelMaterials(lv);
    lv.glassBatch = new TileBatch();
    buildWalls(lv);
    buildFloors(lv);
    buildCeiling(lv);
    buildWindows(lv);
    lv.glassBatch.build(lv, shared.glass, undefined, false);
    lv.glassBatch = null;
    // the wall batch stays open: the furniture is added to it (finishStructure)
    buildDoors(lv);
    buildSigns(lv, atlas);
    scene.add(lv.group);
  }
  return world;
}

// Walls, frames and furniture share one mesh per tile.
export function finishStructure() {
  for (const lv of world.levels) {
    lv.structBatch.build(lv, lv.mats.struct);
    lv.structBatch = null;
  }
}

// ------------------------------------------------------------------------------ baked lighting
// Light from the ceiling lamps and the windows is worked out once when the game loads,
// including which walls block it, and soft shadows in corners and under furniture.
const LAMP_COLOR = [1.0, 0.97, 0.9];
const WIN_COLOR = [0.78, 0.9, 1.08];
const AMBIENT = [0.2, 0.195, 0.19];
const DAYLIGHT = [1.22, 1.2, 1.12]; // out in the schoolyard
export function bakeLighting() {
  const CW = NX / 2;
  const CH = NZ / 2;
  for (const lv of world.levels) {
    const L = lv.L;
    // 1. direct light on a 0.5 m grid
    const E = new Float32Array(CW * CH * 3);
    for (let b = 0; b < CH; b++)
      for (let a = 0; a < CW; a++) {
        const x = OX + (a + 0.5) * 0.5;
        const z = OZ + (b + 0.5) * 0.5;
        const c = idx(a * 2, b * 2);
        if (!lv.floor[c] && !lv.hole[c]) continue;
        if (lv.outdoor[c]) {
          const o = (b * CW + a) * 3;
          E[o] = DAYLIGHT[0];
          E[o + 1] = DAYLIGHT[1];
          E[o + 2] = DAYLIGHT[2];
          continue;
        }
        let r = AMBIENT[0];
        let g = AMBIENT[1];
        let bl = AMBIENT[2];
        for (const l of lv.lamps) {
          const dx = l.x - x;
          const dz = l.z - z;
          const r2 = dx * dx + dz * dz;
          if (r2 > 81) continue;
          const d = Math.sqrt(r2 + 12.25);
          const e = (2.3 * 3.5) / (d * d * d);
          if (e < 0.01 || !losClear(L, x, z, l.x, l.z)) continue;
          r += e * LAMP_COLOR[0];
          g += e * LAMP_COLOR[1];
          bl += e * LAMP_COLOR[2];
        }
        for (const w of lv.windowLights) {
          const dx = x - w.x;
          const dz = z - w.z;
          const d = Math.hypot(dx, dz);
          if (d > 8) continue;
          const dot = d < 0.01 ? 1 : (dx * w.nx + dz * w.nz) / d;
          if (dot <= 0) continue;
          const e = ((w.big ? 0.6 : 0.36) * (0.3 + 0.7 * dot)) / (1 + (d / 2.6) * (d / 2.6));
          if (e < 0.01 || !losClear(L, x, z, w.x, w.z)) continue;
          r += e * WIN_COLOR[0];
          g += e * WIN_COLOR[1];
          bl += e * WIN_COLOR[2];
        }
        const o = (b * CW + a) * 3;
        E[o] = r;
        E[o + 1] = g;
        E[o + 2] = bl;
      }
    // 2. soft shadows on the fine grid
    const blockedWall = (i, k) => !inside(i, k) || lv.wall[idx(i, k)] === WALL || (!lv.floor[idx(i, k)] && !lv.hole[idx(i, k)]);
    const blockedAll = (i, k) => blockedWall(i, k) || lv.occ[idx(i, k)] > 0;
    // outside, only real walls (and things standing on the ground) shade: the open sky is all around
    const blockedOut = (i, k) => inside(i, k) && lv.wall[idx(i, k)] === WALL;
    const blockedOutAll = (i, k) => blockedOut(i, k) || (inside(i, k) && lv.occ[idx(i, k)] > 0);
    const ao = (i, k, fn, R, strength) => {
      let w = 0;
      let o = 0;
      for (let dk = -R; dk <= R; dk++)
        for (let di = -R; di <= R; di++) {
          if (!di && !dk) continue;
          const d = Math.hypot(di, dk);
          if (d > R + 0.5) continue;
          const wt = 1 / d;
          w += wt;
          if (fn(i + di, k + dk)) o += wt;
        }
      return 1 - strength * (o / w);
    };
    const light = lv.lightTex.image.data;
    const floorLight = lv.floorLightTex.image.data;
    const val = new Float32Array(NX * NZ * 3);
    const valF = new Float32Array(NX * NZ * 3);
    const known = new Uint8Array(NX * NZ);
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++) {
        const c = idx(i, k);
        if ((!lv.floor[c] && !lv.hole[c]) || lv.wall[c] === WALL) continue;
        // bilinear sample of the coarse grid
        const fx = Math.max(0, Math.min(CW - 1.001, (i + 0.5) / 2 - 0.5));
        const fz = Math.max(0, Math.min(CH - 1.001, (k + 0.5) / 2 - 0.5));
        const a0 = Math.floor(fx);
        const b0 = Math.floor(fz);
        const tx = fx - a0;
        const tz = fz - b0;
        const out = lv.outdoor[c];
        const aoW = ao(i, k, out ? blockedOut : blockedWall, 4, out ? 0.35 : 0.55);
        const aoA = Math.min(aoW, ao(i, k, out ? blockedOutAll : blockedAll, 3, 0.6)) * (lv.occ[c] > 0 ? 0.55 : 1);
        for (let ch = 0; ch < 3; ch++) {
          const e00 = E[(b0 * CW + a0) * 3 + ch];
          const e10 = E[(b0 * CW + a0 + 1) * 3 + ch];
          const e01 = E[((b0 + 1) * CW + a0) * 3 + ch];
          const e11 = E[((b0 + 1) * CW + a0 + 1) * 3 + ch];
          // coarse cells outside the building are 0: use the others
          const vals = [e00, e10, e01, e11];
          const ws = [(1 - tx) * (1 - tz), tx * (1 - tz), (1 - tx) * tz, tx * tz];
          let sum = 0;
          let wsum = 0;
          for (let q = 0; q < 4; q++)
            if (vals[q] > 0) {
              sum += vals[q] * ws[q];
              wsum += ws[q];
            }
          const e = wsum > 0 ? sum / wsum : AMBIENT[ch];
          val[c * 3 + ch] = e * aoW;
          valF[c * 3 + ch] = e * aoA;
        }
        known[c] = 1;
      }
    // 3. walls and outside take the light of the nearest floor (so walls get the room's light)
    for (let pass = 0; pass < 3; pass++) {
      const add = [];
      for (let k = 0; k < NZ; k++)
        for (let i = 0; i < NX; i++) {
          const c = idx(i, k);
          if (known[c]) continue;
          let n = 0;
          const s = [0, 0, 0];
          for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (!inside(i + di, k + dk)) continue;
            const q = idx(i + di, k + dk);
            if (!known[q]) continue;
            n++;
            for (let ch = 0; ch < 3; ch++) s[ch] += val[q * 3 + ch];
          }
          if (n) add.push([c, s.map((v) => v / n)]);
        }
      for (const [c, v] of add) {
        known[c] = 1;
        for (let ch = 0; ch < 3; ch++) {
          val[c * 3 + ch] = v[ch];
          valF[c * 3 + ch] = v[ch];
        }
      }
    }
    // 4. blur the floor shadows a little and store (1.0 light = 128)
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++) {
        const c = idx(i, k);
        for (let ch = 0; ch < 3; ch++) {
          let sum = 0;
          let n = 0;
          for (let dk = -1; dk <= 1; dk++)
            for (let di = -1; di <= 1; di++) {
              if (!inside(i + di, k + dk)) continue;
              const q = idx(i + di, k + dk);
              if (!known[q]) continue;
              sum += valF[q * 3 + ch];
              n++;
            }
          const f = n ? sum / n : val[c * 3 + ch];
          floorLight[c * 4 + ch] = Math.min(255, Math.round((f / 2) * 255));
          light[c * 4 + ch] = Math.min(255, Math.round((val[c * 3 + ch] / 2) * 255));
        }
      }
    lv.lightTex.needsUpdate = true;
    lv.floorLightTex.needsUpdate = true;
  }
}

// Brightness of the baked light at a spot (for characters standing there).
export function lightAt(L, x, z) {
  const lv = world.levels[L];
  const i = cellI(x);
  const k = cellK(z);
  if (!lv || !inside(i, k)) return 1;
  const d = lv.lightTex.image.data;
  const c = idx(i, k) * 4;
  return ((d[c] + d[c + 1] + d[c + 2]) / 3 / 255) * 2;
}

// --------------------------------------------------------------------------------- visibility
// Only the tiles you can actually see from the camera (or from the player) are drawn: a
// "field of view" is worked out on the wall grid. Other floors are only drawn near stairs.
const OCT = [
  [1, 0, 0, -1, -1, 0, 0, 1],
  [0, 1, -1, 0, 0, -1, 1, 0],
  [0, 1, 1, 0, 0, -1, -1, 0],
  [1, 0, 0, 1, -1, 0, 0, -1],
];
const MARGIN = 6; // cells: also show the neighbour tile when we see close to its edge
function markCell(lv, i, k) {
  const tx = Math.floor(i / TILE_CELLS);
  const tz = Math.floor(k / TILE_CELLS);
  if (tx < 0 || tz < 0 || tx >= TX || tz >= TZ) return;
  const vis = lv.tileVis;
  vis[tz * TX + tx] = 1;
  const li = i - tx * TILE_CELLS;
  const lk = k - tz * TILE_CELLS;
  const left = li < MARGIN && tx > 0;
  const right = li >= TILE_CELLS - MARGIN && tx < TX - 1;
  const up = lk < MARGIN && tz > 0;
  const down = lk >= TILE_CELLS - MARGIN && tz < TZ - 1;
  if (left) vis[tz * TX + tx - 1] = 1;
  if (right) vis[tz * TX + tx + 1] = 1;
  if (up) vis[(tz - 1) * TX + tx] = 1;
  if (down) vis[(tz + 1) * TX + tx] = 1;
  if (left && up) vis[(tz - 1) * TX + tx - 1] = 1;
  if (right && up) vis[(tz - 1) * TX + tx + 1] = 1;
  if (left && down) vis[(tz + 1) * TX + tx - 1] = 1;
  if (right && down) vis[(tz + 1) * TX + tx + 1] = 1;
}
function opaque(lv, i, k) {
  if (!inside(i, k)) return true;
  const c = idx(i, k);
  return lv.wall[c] === WALL || (!lv.floor[c] && !lv.hole[c]);
}
function castLight(lv, cx, cy, row, start, end, radius, xx, xy, yx, yy) {
  if (start < end) return;
  const r2 = radius * radius;
  let newStart = 0;
  for (let j = row; j <= radius; j++) {
    let dx = -j - 1;
    const dy = -j;
    let blocked = false;
    while (dx <= 0) {
      dx++;
      const X = cx + dx * xx + dy * xy;
      const Y = cy + dx * yx + dy * yy;
      const lSlope = (dx - 0.5) / (dy + 0.5);
      const rSlope = (dx + 0.5) / (dy - 0.5);
      if (start < rSlope) continue;
      if (end > lSlope) break;
      if (dx * dx + dy * dy < r2) markCell(lv, X, Y);
      if (blocked) {
        if (opaque(lv, X, Y)) {
          newStart = rSlope;
          continue;
        }
        blocked = false;
        start = newStart;
      } else if (opaque(lv, X, Y) && j < radius) {
        blocked = true;
        castLight(lv, cx, cy, j + 1, start, lSlope, radius, xx, xy, yx, yy);
        newStart = rSlope;
      }
    }
    if (blocked) break;
  }
}
function fov(lv, x, z, radiusM) {
  const i = cellI(x);
  const k = cellK(z);
  if (!inside(i, k) || opaque(lv, i, k)) return false;
  markCell(lv, i, k);
  const R = Math.round(radiusM / C);
  for (let o = 0; o < 8; o++) castLight(lv, i, k, 1, 1.0, 0.0, R, OCT[0][o], OCT[1][o], OCT[2][o], OCT[3][o]);
  return true;
}
function markAround(lv, x, z) {
  const t = tileOf(x, z);
  const tx = t % TX;
  const tz = Math.floor(t / TX);
  for (let b = tz - 1; b <= tz + 1; b++) for (let a = tx - 1; a <= tx + 1; a++) if (a >= 0 && b >= 0 && a < TX && b < TZ) lv.tileVis[b * TX + a] = 1;
}

// eyes: [{x, z}] (camera and player). Returns the list of levels that are drawn.
export function updateVisibility(L, eyes, player) {
  for (const lv of world.levels) lv.tileVis.fill(0);
  const lv = world.levels[L];
  let any = false;
  let outside = false;
  for (const e of eyes) {
    if (fov(lv, e.x, e.z, 42)) any = true;
    if (L === 0 && isOutdoor(0, e.x, e.z)) outside = true;
  }
  markAround(lv, player.x, player.z);
  // out in the schoolyard you can see all of it
  if (outside) for (const t of world.yardTiles) lv.tileVis[t] = 1;
  if (!any) lv.tileVis.fill(1); // camera somewhere odd: draw the whole floor rather than nothing
  // stairwells: look up / down to the next floor
  for (const s of world.stairs) {
    if (L !== s.level && L !== s.level + 1) continue;
    const near = player.x > s.x0 - 3.5 && player.x < s.x1 + 3.5 && player.z > s.z0 - 3.5 && player.z < s.z1 + 3.5;
    if (!near) continue;
    const other = world.levels[L === s.level ? s.level + 1 : s.level];
    const cx = (s.x0 + s.x1) / 2;
    const cz = (s.z0 + s.z1) / 2;
    fov(other, cx, cz, 18);
    for (const e of eyes) fov(other, e.x, e.z, 18);
    markAround(other, cx, cz);
  }
  world.yardVisible = L === 0 && world.yardTiles.some((t) => world.levels[0].tileVis[t] === 1);
  const drawn = [];
  for (const l of world.levels) {
    let n = 0;
    for (let t = 0; t < TX * TZ; t++) {
      const v = l.tileVis[t] === 1;
      l.tiles[t].group.visible = v;
      if (v) n++;
    }
    l.group.visible = n > 0;
    if (n) drawn.push(l.L);
  }
  return drawn;
}

export function tileVisible(L, x, z) {
  const lv = world.levels[L];
  return !!lv && lv.group.visible && lv.tileVis[tileOf(x, z)] === 1;
}

export function showEverything(on) {
  for (const lv of world.levels) {
    lv.group.visible = on;
    for (const t of lv.tiles) t.group.visible = on;
    if (on) lv.tileVis.fill(1);
  }
}

void TILE;
