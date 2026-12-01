// Turns the floor plans (map.js) into a playable building: grids for walls and floors,
// collision boxes, stair ramps, and all the meshes for walls, floors, ceilings, doors and signs.
import * as THREE from '../lib/three.min.js';
import * as M from './map.js';
import { Batch, col, shade, Shape, appendGeometry } from './geo.js';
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
  // entrances: keep clear
  for (const e of M.ENTRANCES) {
    const lv = levels[e.level];
    for (let k = ck(e.z); k < ck(e.z + 2.5); k++) for (let i = ci(e.x - e.w / 2 - 0.5); i < ci(e.x + e.w / 2 + 0.5); i++) lv.keep[idx(i, k)] = 1;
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
        kind: r.key === WALL ? 'wall' : r.key === RAIL ? 'rail' : 'block',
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
  return M.HALL_NAMES[L];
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

const materials = {};
function makeMaterials() {
  materials.struct = new THREE.MeshLambertMaterial({ vertexColors: true, map: T.wallTexture() });
  materials.lino = new THREE.MeshLambertMaterial({ vertexColors: true, map: T.linoTexture() });
  materials.carpet = new THREE.MeshLambertMaterial({ vertexColors: true, map: T.carpetTexture() });
  materials.tile = new THREE.MeshLambertMaterial({ vertexColors: true, map: T.tileTexture() });
  materials.wood = new THREE.MeshLambertMaterial({ vertexColors: true, map: T.woodTexture() });
  materials.concrete = new THREE.MeshLambertMaterial({ vertexColors: true, map: T.concreteTexture() });
  materials.ceiling = new THREE.MeshLambertMaterial({ vertexColors: true, map: T.ceilingTexture() });
  materials.light = new THREE.MeshBasicMaterial({ color: 0xfffbea });
  materials.glass = new THREE.MeshBasicMaterial({ vertexColors: true });
  materials.door = new THREE.MeshLambertMaterial({ vertexColors: true });
  world.materials = materials;
}
const UV_SCALE = { lino: 2, carpet: 1.5, tile: 0.6, wood: 2.5, concrete: 2.5 };

function addMesh(lv, batch, mat, order) {
  if (batch.empty) return null;
  const mesh = new THREE.Mesh(batch.geometry(), mat);
  mesh.matrixAutoUpdate = false;
  if (order !== undefined) mesh.renderOrder = order;
  lv.group.add(mesh);
  return mesh;
}

function buildWalls(lv) {
  const b = new Batch();
  const y0 = lv.y;
  const levelStripe = col(LEVEL_COLORS[lv.L]);
  const walkable = (c) => (lv.floor[c] || lv.hole[c]) && lv.wall[c] !== WALL;
  const emit = (dir, line, a0, a1, key) => {
    // dir: 0 = face looking -z, 1 = +z, 2 = -x, 3 = +x ; key = room index + 1 of the side we look from
    const base = col(wallColorFor(lv.L, key - 1));
    const isHall = key - 1 === 0 || ['stairs', 'lobby'].includes(world.rooms[key - 2] ? world.rooms[key - 2].type : '');
    const bands = isHall
      ? [[0, 0.12, shade(base, 0.45)], [0.12, 1.05, shade(base, 0.9)], [1.05, 1.22, levelStripe], [1.22, H, base]]
      : [[0, 0.12, shade(base, 0.5)], [0.12, H, base]];
    for (const [h0, h1, cc] of bands) {
      if (dir === 0) b.vquadZ(a0, a1, line, y0 + h0, y0 + h1, -1, cc);
      else if (dir === 1) b.vquadZ(a0, a1, line, y0 + h0, y0 + h1, 1, cc);
      else if (dir === 2) b.vquadX(a0, a1, line, y0 + h0, y0 + h1, -1, cc);
      else b.vquadX(a0, a1, line, y0 + h0, y0 + h1, 1, cc);
    }
  };
  // faces along z (looking north / south)
  for (let k = 0; k < NZ; k++) {
    for (const [dir, nk, zl] of [[0, k - 1, OZ + k * C], [1, k + 1, OZ + (k + 1) * C]]) {
      let run = null;
      for (let i = 0; i <= NX; i++) {
        let key = 0;
        if (i < NX && inside(i, nk) && lv.wall[idx(i, k)] === WALL && walkable(idx(i, nk))) key = lv.room[idx(i, nk)] + 1;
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
        if (k < NZ && inside(ni, k) && lv.wall[idx(i, k)] === WALL && walkable(idx(ni, k))) key = lv.room[idx(ni, k)] + 1;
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
  // railings
  const railRects = greedy((i, k) => (lv.wall[idx(i, k)] === RAIL ? 1 : 0));
  const metal = col('#5b6670');
  const glassCol = col('#a9d3e8');
  for (const r of railRects) {
    const x0 = OX + r.i0 * C;
    const z0 = OZ + r.k0 * C;
    const x1 = OX + (r.i1 + 1) * C;
    const z1 = OZ + (r.k1 + 1) * C;
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    const alongX = x1 - x0 >= z1 - z0;
    if (alongX) {
      b.box(x0, lv.y + 1.0, mz - 0.05, x1, lv.y + 1.08, mz + 0.05, metal);
      b.box(x0, lv.y + 0.08, mz - 0.02, x1, lv.y + 1.0, mz + 0.02, glassCol);
      for (let x = x0; x <= x1 + 0.01; x += Math.max(0.25, (x1 - x0) / Math.max(1, Math.round((x1 - x0) / 1.2)))) b.box(x - 0.03, lv.y, mz - 0.03, x + 0.03, lv.y + 1.0, mz + 0.03, metal);
    } else {
      b.box(mx - 0.05, lv.y + 1.0, z0, mx + 0.05, lv.y + 1.08, z1, metal);
      b.box(mx - 0.02, lv.y + 0.08, z0, mx + 0.02, lv.y + 1.0, z1, glassCol);
      for (let z = z0; z <= z1 + 0.01; z += Math.max(0.25, (z1 - z0) / Math.max(1, Math.round((z1 - z0) / 1.2)))) b.box(mx - 0.03, lv.y, z - 0.03, mx + 0.03, lv.y + 1.0, z + 0.03, metal);
    }
  }
  // stairs (solid steps) that start on this level
  for (const s of world.stairs.filter((s) => s.level === lv.L)) stairSteps(b, s.x0, s.x1, s.z0, s.z1, s.up, lv.y, H, 20);
  for (const s of M.CLOSED_STAIRS.filter((s) => s.level === lv.L)) {
    stairSteps(b, s.x0, s.x1, s.z0, s.z1, s.up, lv.y, H, 20);
    // the gate
    const gz = s.up === 's' ? s.z0 - 0.12 : s.z1 + 0.12;
    const bar = col('#3b3f45');
    b.box(s.x0 - 0.1, lv.y + 1.6, gz - 0.04, s.x1 + 0.1, lv.y + 1.7, gz + 0.04, bar);
    for (let x = s.x0; x <= s.x1 + 0.01; x += 0.18) b.box(x - 0.02, lv.y, gz - 0.02, x + 0.02, lv.y + 1.7, gz + 0.02, bar);
  }
  // lintels and frames over the doors
  const frame = col('#7b5a3a');
  const lint = col('#e6dfcf');
  for (const d of world.doors) {
    if (d.L !== lv.L) continue;
    const top = d.w > 2.6 ? 2.7 : 2.25;
    if (d.axis === 'x') {
      const x = OX + ci(d.line) * C;
      b.box(x, lv.y + top, d.c - d.w / 2, x + C, lv.y + H, d.c + d.w / 2, lint);
      if (d.w <= 3) {
        b.box(x - 0.03, lv.y, d.c - d.w / 2, x + C + 0.03, lv.y + top, d.c - d.w / 2 + 0.06, frame);
        b.box(x - 0.03, lv.y, d.c + d.w / 2 - 0.06, x + C + 0.03, lv.y + top, d.c + d.w / 2, frame);
        b.box(x - 0.03, lv.y + top - 0.06, d.c - d.w / 2, x + C + 0.03, lv.y + top, d.c + d.w / 2, frame);
      }
    } else {
      const z = OZ + ck(d.line) * C;
      b.box(d.c - d.w / 2, lv.y + top, z, d.c + d.w / 2, lv.y + H, z + C, lint);
      if (d.w <= 3) {
        b.box(d.c - d.w / 2, lv.y, z - 0.03, d.c - d.w / 2 + 0.06, lv.y + top, z + C + 0.03, frame);
        b.box(d.c + d.w / 2 - 0.06, lv.y, z - 0.03, d.c + d.w / 2, lv.y + top, z + C + 0.03, frame);
        b.box(d.c - d.w / 2, lv.y + top - 0.06, z - 0.03, d.c + d.w / 2, lv.y + top, z + C + 0.03, frame);
      }
    }
  }
  // entrances
  for (const e of M.ENTRANCES.filter((e) => e.level === lv.L)) {
    const z = e.z + C + 0.02;
    b.box(e.x - e.w / 2 - 0.1, lv.y, z, e.x + e.w / 2 + 0.1, lv.y + 2.6, z + 0.08, col('#2e3a46'));
    b.box(e.x - e.w / 2, lv.y + 0.001, z + 0.1, e.x + e.w / 2, lv.y + 0.02, z + 1.6, col('#4a4036'));
  }
  addMesh(lv, b, materials.struct);
}

function stairSteps(b, x0, x1, z0, z1, up, y0, rise, n) {
  const d = (z1 - z0) / n;
  const step = col('#cfc9bd');
  const nose = col('#4b4f55');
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
    b.box(x0, y0, za, x1, top, zb, j % 2 ? step : shade(step, 0.95), true);
    const nz = up === 's' ? za : zb - 0.05;
    b.box(x0, top - 0.005, nz, x1, top + 0.01, nz + 0.05, nose, true);
  }
}

function buildFloors(lv) {
  const batches = {};
  const get = (kind) => (batches[kind] = batches[kind] || new Batch());
  const rects = greedy((i, k) => {
    const c = idx(i, k);
    if (!lv.floor[c] || lv.wall[c] === WALL) return 0;
    return lv.room[c] + 1;
  });
  let gymRoom = null;
  for (const r of rects) {
    const [kind, color] = floorFor(r.key - 1);
    if (kind === 'gym') {
      gymRoom = world.rooms[r.key - 2];
      continue;
    }
    get(kind).hquad(OX + r.i0 * C, OZ + r.k0 * C, OX + (r.i1 + 1) * C, OZ + (r.k1 + 1) * C, lv.y, true, col(color), UV_SCALE[kind]);
  }
  for (const kind in batches) addMesh(lv, batches[kind], materials[kind], 0);
  if (gymRoom) {
    const [x0, z0, x1, z1] = gymRoom.rects[0];
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshLambertMaterial({ map: T.gymTexture(x1 - x0, z1 - z0) });
    const m = new THREE.Mesh(geo, mat);
    m.position.set((x0 + x1) / 2, lv.y + 0.002, (z0 + z1) / 2);
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    lv.group.add(m);
  }
}

function buildCeiling(lv) {
  const above = world.levels[lv.L + 1];
  const b = new Batch();
  const lights = new Batch();
  const rects = greedy((i, k) => {
    const c = idx(i, k);
    if (!lv.floor[c] && !lv.wall[c] && !lv.hole[c]) return 0;
    if (above && above.hole[c]) return 0;
    return 1;
  });
  const cc = col('#f4f3ee');
  for (const r of rects) b.hquad(OX + r.i0 * C, OZ + r.k0 * C, OX + (r.i1 + 1) * C, OZ + (r.k1 + 1) * C, lv.y + H, false, cc, 1.2);
  addMesh(lv, b, materials.ceiling);
  // light panels
  const white = [1, 1, 1];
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
        if ((!lv.floor[c] && !lv.hole[c]) || lv.wall[c] || (above && above.hole[c])) ok = false;
      }
      if (ok) lights.hquad(x - 0.6, z - 0.2, x + 0.6, z + 0.2, lv.y + H - 0.02, false, white);
    }
  addMesh(lv, lights, materials.light);
}

function buildWindows(lv) {
  const glass = new Batch();
  const frames = new Batch();
  const frameC = col('#f7f7f2');
  const sky0 = col('#bfe3ff');
  const sky1 = col('#e9f6ff');
  const y0 = lv.y + 1.0;
  const y1 = lv.y + 2.35;
  const place = (dir, line, a0, a1) => {
    const len = a1 - a0;
    if (len < 1.8) return;
    const n = Math.max(1, Math.floor((len - 0.6) / 2.4));
    const step = len / n;
    for (let j = 0; j < n; j++) {
      const m = a0 + step * (j + 0.5);
      if (dir <= 1 && M.ENTRANCES.some((e) => e.level === lv.L && Math.abs(line - e.z) < 1 && Math.abs(m - e.x) < e.w / 2 + 1.2)) continue;
      const w = Math.min(1.5, step - 0.6);
      const off = dir === 0 || dir === 2 ? -0.012 : 0.012;
      const q = (gb, h0, h1, c, inset) => {
        if (dir <= 1) gb.vquadZ(m - w / 2 - inset, m + w / 2 + inset, line + off * (inset ? 0.5 : 1), h0, h1, dir === 0 ? -1 : 1, c);
        else gb.vquadX(m - w / 2 - inset, m + w / 2 + inset, line + off * (inset ? 0.5 : 1), h0, h1, dir === 2 ? -1 : 1, c);
      };
      q(frames, y0 - 0.08, y1 + 0.08, frameC, 0.08);
      // gradient sky: two quads
      q(glass, y0, (y0 + y1) / 2, sky1, 0);
      q(glass, (y0 + y1) / 2, y1, sky0, 0);
    }
  };
  // outer walls facing in
  for (let k = 0; k < NZ; k++) {
    for (const [dir, nk, zl] of [[0, k - 1, OZ + k * C], [1, k + 1, OZ + (k + 1) * C]]) {
      let run = null;
      for (let i = 0; i <= NX; i++) {
        const ok = i < NX && inside(i, nk) && lv.outer[idx(i, k)] && lv.wall[idx(i, k)] === WALL && lv.floor[idx(i, nk)] && !lv.wall[idx(i, nk)];
        const okLevel = lv.L > 0 || k <= 5;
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
          const ok = k < NZ && inside(ni, k) && lv.outer[idx(i, k)] && lv.wall[idx(i, k)] === WALL && lv.floor[idx(ni, k)] && !lv.wall[idx(ni, k)];
          if (run !== null && !ok) {
            place(dir, xl, OZ + run * C, OZ + k * C);
            run = null;
          }
          if (ok && run === null) run = k;
        }
      }
    }
  // entrances: big glass doors
  for (const e of M.ENTRANCES.filter((e) => e.level === lv.L)) {
    const z = e.z + C + 0.11;
    glass.vquadZ(e.x - e.w / 2, e.x + e.w / 2, z, lv.y, lv.y + 2.5, 1, sky1);
    frames.vquadZ(e.x - 0.04, e.x + 0.04, z + 0.01, lv.y, lv.y + 2.5, 1, col('#2e3a46'));
  }
  addMesh(lv, glass, materials.glass);
  addMesh(lv, frames, materials.struct);
}

// door leaves: one instanced mesh per level
function buildDoors(lv) {
  const leafShape = new Shape();
  leafShape.box(1, 2.12, 0.05, '#b98a58', 0.5, 0, 0);
  leafShape.box(0.2, 0.7, 0.06, '#d9ecf5', 0.72, 1.25, 0);
  leafShape.box(0.12, 0.04, 0.12, '#c9c9c9', 0.88, 1.0, 0);
  const geo = leafShape.geometry();
  const leaves = [];
  for (const d of world.doors) {
    if (d.L !== lv.L || d.w > 3.1) continue;
    const double = d.w >= 2.4;
    const wLeaf = double ? d.w / 2 - 0.04 : d.w - 0.08;
    let hinge;
    let theta0;
    let delta;
    const s = d.side; // +1: room on the + side of the line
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
  const mesh = new THREE.InstancedMesh(geo, materials.door, leaves.length);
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

// Called every frame with everyone who can open doors. Returns doors that started opening/closing.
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
  const b = new Batch();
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
    const out = -d.side; // the sign hangs on the side that is not the room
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
    const uv = atlas.add(e.name.toUpperCase(), '#2e3a46', '#ffffff', 'Låst under skoltid');
    put(e.x, lv.y + 2.65, e.z + C + 0.13, 1.6, 0.4, 's', uv);
  }
  for (const s of M.CLOSED_STAIRS.filter((s) => s.level === lv.L)) {
    const uv = atlas.add(s.sign, '#b3261e', '#ffffff');
    const gz = s.up === 's' ? s.z0 - 0.2 : s.z1 + 0.2;
    put((s.x0 + s.x1) / 2, lv.y + 1.85, gz, 1.6, 0.4, s.up === 's' ? 'n' : 's', uv);
  }
  if (!b.empty) {
    const mat = new THREE.MeshBasicMaterial({ map: atlas.texture, transparent: false });
    addMesh(lv, b, mat);
  }
}

// --------------------------------------------------------------------------------------- build
export function buildWorld(scene) {
  makeMaterials();
  buildGrids();
  buildCollision();
  const atlas = new T.SignAtlas();
  world.signAtlas = atlas;
  for (const lv of world.levels) {
    buildWalls(lv);
    buildFloors(lv);
    buildCeiling(lv);
    buildWindows(lv);
    buildDoors(lv);
    buildSigns(lv, atlas);
    scene.add(lv.group);
  }
  return world;
}

export function setVisibleLevels(L) {
  for (const lv of world.levels) lv.group.visible = Math.abs(lv.L - L) <= 1;
}
