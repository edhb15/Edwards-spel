// Furnishes every room and hall, and keeps track of the objects you can knock over,
// the places you can hide and the "stations" where staff do things (and where pranks can be set up).
import * as THREE from '../lib/three.min.js';
import { CATALOG, geometryOf } from './catalog.js';
import { rng, appendGeometry, Shape } from './geo.js';
import { tileOf, lightUV } from './tiles.js';
import { world, cellI, cellK, idx, inside, addBox, WALL, losClear, finishStructure } from './world.js';
import { CELL as C, OX, OZ, NX, NZ, YARD } from './map.js';
import { whiteboardTexture } from './textures.js';
import { isReachable, reachableNear } from './nav.js';

export const props = {
  statics: [],
  knock: [], // knockable objects
  hides: [],
  stations: [],
  boards: [],
  knockHash: [], // per level Map
  meshes: [], // instanced meshes per level per type
};

const R = rng(20251201);
const pick = (arr) => arr[Math.floor(R() * arr.length)];

// --------------------------------------------------------------------------- placement
function footprint(type, rot) {
  const c = CATALOG[type];
  const q = Math.round(rot / (Math.PI / 2));
  const exact = Math.abs(rot - q * (Math.PI / 2)) < 0.01;
  if (exact) return Math.abs(q) % 2 === 1 ? [c.d, c.w] : [c.w, c.d];
  const cs = Math.abs(Math.cos(rot));
  const sn = Math.abs(Math.sin(rot));
  return [c.w * cs + c.d * sn, c.w * sn + c.d * cs];
}

function cellsOf(x, z, fw, fd, pad, fn) {
  const i0 = cellI(x - fw / 2 - pad + 0.001);
  const i1 = cellI(x + fw / 2 + pad - 0.001);
  const k0 = cellK(z - fd / 2 - pad + 0.001);
  const k1 = cellK(z + fd / 2 + pad - 0.001);
  for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) if (fn(i, k) === false) return false;
  return true;
}

// Can `type` stand at (x, z)? opts.allowKeep: ignore door clearance, opts.pad: extra space around
export function canPlace(type, L, x, z, rot, opts) {
  const o = opts || {};
  const lv = world.levels[L];
  const [fw, fd] = footprint(type, rot);
  const pad = o.pad === undefined ? 0.05 : o.pad;
  return cellsOf(x, z, fw, fd, pad, (i, k) => {
    if (!inside(i, k)) return false;
    const c = idx(i, k);
    if (!lv.floor[c] || lv.wall[c] || lv.hole[c]) return false;
    if (lv.occ[c] && !o.onTop && !o.ignoreOcc) return false;
    if (lv.keep[c] && !o.allowKeep) return false;
    return true;
  });
}

let nextId = 1;
// Put something in the world. y defaults to the floor; on top of furniture pass opts.y.
export function place(type, L, x, z, rot, opts) {
  const o = opts || {};
  const cat = CATALOG[type];
  if (!cat) throw new Error('unknown prop ' + type);
  rot = rot || 0;
  if (!o.force && !o.onTop && !cat.decor && !canPlace(type, L, x, z, rot, o)) return null;
  const lv = world.levels[L];
  const y = lv.y + (o.y || 0);
  const obj = { id: nextId++, type, L, x, y, z, rot, cat, tint: o.tint, onTop: !!o.onTop };
  const [fw, fd] = footprint(type, rot);
  obj.fw = fw;
  obj.fd = fd;
  if (cat.knock) {
    obj.state = 'up';
    obj.knock = cat.knock;
    props.knock.push(obj);
    if (!o.onTop) cellsOf(x, z, fw, fd, 0, (i, k) => {
      if (inside(i, k) && !lv.occ[idx(i, k)]) lv.occ[idx(i, k)] = -obj.id;
    });
  } else {
    props.statics.push(obj);
    if (!cat.decor) {
      cellsOf(x, z, fw, fd, 0, (i, k) => {
        if (inside(i, k)) lv.occ[idx(i, k)] = obj.id;
      });
      const box = { x0: x - fw / 2, x1: x + fw / 2, z0: z - fd / 2, z1: z + fd / 2, y0: y, y1: y + cat.h, kind: 'furn', obj };
      obj.box = box;
      addBox(lv, box);
    }
  }
  return obj;
}

// Mark the floor under a standing object as taken again (new game).
export function restoreOccupancy(obj) {
  const lv = world.levels[obj.L];
  if (obj.onTop) return;
  cellsOf(obj.x, obj.z, obj.fw, obj.fd, 0, (i, k) => {
    if (inside(i, k) && !lv.occ[idx(i, k)]) lv.occ[idx(i, k)] = -obj.id;
  });
}

// Remove the "blocks the way" marks of a knocked-over object.
export function clearOccupancy(obj) {
  const lv = world.levels[obj.L];
  cellsOf(obj.x, obj.z, obj.fw, obj.fd, 0, (i, k) => {
    if (inside(i, k) && lv.occ[idx(i, k)] === -obj.id) lv.occ[idx(i, k)] = 0;
  });
}

// ------------------------------------------------------------------- room coordinate frames
// u runs along the "front" wall, v goes from the front wall into the room.
function frameOf(room) {
  let best = room.rects[0];
  for (const r of room.rects) if ((r[2] - r[0]) * (r[3] - r[1]) > (best[2] - best[0]) * (best[3] - best[1])) best = r;
  const ax0 = best[0] + C;
  const az0 = best[1] + C;
  const ax1 = best[2];
  const az1 = best[3];
  let front = 'n';
  const d = room.doors[0];
  if (d) {
    const [axis, line] = d;
    if (axis === 'z') front = Math.abs(line - best[3]) < Math.abs(line - best[1]) ? 'n' : 's';
    else front = Math.abs(line - best[2]) < Math.abs(line - best[0]) ? 'w' : 'e';
  }
  const f = { front, room, L: room.level };
  if (front === 'n') Object.assign(f, { W: ax1 - ax0, D: az1 - az0, rot: 0, to: (u, v) => [ax0 + u, az0 + v] });
  if (front === 's') Object.assign(f, { W: ax1 - ax0, D: az1 - az0, rot: Math.PI, to: (u, v) => [ax1 - u, az1 - v] });
  if (front === 'w') Object.assign(f, { W: az1 - az0, D: ax1 - ax0, rot: Math.PI / 2, to: (u, v) => [ax0 + v, az1 - u] });
  if (front === 'e') Object.assign(f, { W: az1 - az0, D: ax1 - ax0, rot: -Math.PI / 2, to: (u, v) => [ax1 - v, az0 + u] });
  f.rect = [ax0, az0, ax1, az1];
  return f;
}

// place in frame coordinates; r = rotation relative to "facing the front wall"
function fp(f, type, u, v, r, opts) {
  const [x, z] = f.to(u, v);
  return place(type, f.L, x, z, f.rot + (r || 0), opts);
}
// something standing against a wall: side = 'front' | 'back' | 'left' | 'right', t = 0..1 along it
function againstWall(f, type, side, t, opts) {
  const c = CATALOG[type];
  const gap = 0.04;
  opts = Object.assign({ pad: 0 }, opts || {});
  if (side === 'front') return fp(f, type, t * f.W, c.d / 2 + gap, Math.PI, opts); // its front faces into the room (+v)
  if (side === 'back') return fp(f, type, t * f.W, f.D - c.d / 2 - gap, 0, opts);
  if (side === 'left') return fp(f, type, c.d / 2 + gap, t * f.D, -Math.PI / 2, opts);
  return fp(f, type, f.W - c.d / 2 - gap, t * f.D, Math.PI / 2, opts);
}
function onTopOf(base, type, dx, dz, rot, opts) {
  if (!base) return null;
  const cs = Math.cos(base.rot);
  const sn = Math.sin(base.rot);
  const x = base.x + dx * cs + dz * sn;
  const z = base.z - dx * sn + dz * cs;
  return place(type, base.L, x, z, base.rot + (rot || 0), Object.assign({ onTop: true, y: base.cat.h + (base.y - world.levels[base.L].y) }, opts || {}));
}

function station(f, act, u, v, faceR, extra) {
  const [x, z] = f.to(u, v);
  const s = Object.assign({ id: props.stations.length, L: f.L, x, z, yaw: f.rot + (faceR || 0), act, room: f.room, prank: null }, extra || {});
  if (s.ax === undefined) {
    s.ax = x;
    s.az = z;
  }
  props.stations.push(s);
  return s;
}
// station where you sit on a chair; approach point in front of it
function seatStation(f, chairObj, act, prank, extra) {
  if (!chairObj) return null;
  const fwd = [-Math.sin(chairObj.rot), -Math.cos(chairObj.rot)];
  const s = Object.assign({ id: props.stations.length, L: f.L, x: chairObj.x, z: chairObj.z, yaw: chairObj.rot, act, room: f.room, prank, seat: chairObj, ax: chairObj.x + fwd[0] * 0.75, az: chairObj.z + fwd[1] * 0.75 }, extra || {});
  props.stations.push(s);
  return s;
}

function hide(f, obj, kind, name) {
  if (!obj) return null;
  const fwd = [-Math.sin(obj.rot), -Math.cos(obj.rot)];
  const h = { id: props.hides.length, L: obj.L, x: obj.x, z: obj.z, yaw: obj.rot, kind, name, obj, ex: obj.x + fwd[0] * (obj.fd / 2 + 0.45), ez: obj.z + fwd[1] * (obj.fd / 2 + 0.45) };
  props.hides.push(h);
  return h;
}

function board(f, u, w) {
  const [x, z] = f.to(u, 0.005);
  props.boards.push({ L: f.L, x, z, rot: f.rot, w, tex: props.boards.length % 8 });
}

// ------------------------------------------------------------------------- room layouts
const CHAIR_TINTS = ['#e74c3c', '#3498db', '#2ecc71', '#f39c12', '#9b59b6', '#1abc9c', '#e84393', '#f1c40f'];

function classroom(room) {
  const f = frameOf(room);
  const tint = pick(CHAIR_TINTS);
  board(f, f.W / 2, Math.min(3.2, f.W - 1.4));
  station(f, 'write', f.W / 2 + 0.3, 0.75, 0);
  const narrow = f.W < 5.5;
  const tu = narrow ? f.W - 1.0 : f.W / 2 + 1.3;
  const desk = fp(f, 'teacherDesk', tu, 1.7, Math.PI, { allowKeep: true });
  const chair = fp(f, 'officeChair', tu, 0.85, Math.PI, { allowKeep: true, ignoreOcc: true });
  if (chair) {
    // the teacher's chair never falls over – it is where pranks go
    convertToStatic(chair);
    seatStation(f, chair, 'sit', 'chair');
  }
  onTopOf(desk, R() < 0.5 ? 'globe' : 'smallPlant', -0.5, 0.05, 0);
  onTopOf(desk, 'mug', 0.05, -0.15, 0);
  // student desks
  const cols = Math.max(1, Math.floor((f.W - 1.3 + 1.0) / 1.95));
  const total = cols * 0.9 + (cols - 1) * 1.05;
  const u0 = (f.W - total) / 2 + 0.45;
  let row = 0;
  for (let v = 3.3; v + 1.2 < f.D - 0.9; v += 1.85, row++) {
    for (let c = 0; c < cols; c++) {
      const u = u0 + c * 1.95;
      const d = fp(f, 'desk', u, v, 0);
      if (!d) continue;
      fp(f, 'chair', u, v + 0.55, 0, { tint, ignoreOcc: true });
      if (R() < 0.3) onTopOf(d, 'books', (R() - 0.5) * 0.4, 0.05, R() - 0.5);
    }
  }
  againstWall(f, 'shelf', 'back', 0.22);
  againstWall(f, 'plant', 'back', 0.9) || againstWall(f, 'plant', 'left', 0.95);
  fp(f, 'trashCan', 0.35, 0.45, 0, { allowKeep: true }) || fp(f, 'trashCan', f.W - 0.35, 0.45, 0);
  if (R() < 0.5) againstWall(f, 'coatRack', 'right', 0.55);
  if (R() < 0.4) againstWall(f, 'boardStand', 'left', 0.45);
  if (R() < 0.35) againstWall(f, 'aquarium', 'right', 0.3);
  const cl = againstWall(f, 'closet', 'back', 0.9) || againstWall(f, 'closet', 'back', 0.6) || againstWall(f, 'closet', 'left', 0.88) || againstWall(f, 'closet', 'right', 0.88);
  if (cl) hide(f, cl, 'closet', 'skåpet i ' + room.name);
  station(f, 'look', f.W / 2, f.D - 1.4, Math.PI);
}

function science(room) {
  const f = frameOf(room);
  board(f, f.W / 2, Math.min(3, f.W - 1.4));
  station(f, 'write', f.W / 2 + 0.2, 0.75, 0);
  const demo = fp(f, 'labBench', f.W / 2, 1.9, Math.PI, { allowKeep: true });
  onTopOf(demo, 'flasks', 0.5, 0, 0);
  onTopOf(demo, 'microscope', -0.6, 0, 0);
  const tch = fp(f, 'stool', f.W / 2, 1.1, Math.PI, { allowKeep: true, ignoreOcc: true });
  if (tch) {
    convertToStatic(tch);
    seatStation(f, tch, 'sit', 'chair');
  }
  const cols = Math.max(1, Math.floor((f.W - 1.0 + 1.2) / 3.4));
  const total = cols * 2.2 + (cols - 1) * 1.2;
  for (let v = 3.6; v + 1.3 < f.D - 0.8; v += 2.4) {
    for (let c = 0; c < cols; c++) {
      const u = (f.W - total) / 2 + 1.1 + c * 3.4;
      const b = fp(f, 'labBench', u, v, 0);
      if (!b) continue;
      fp(f, 'stool', u - 0.55, v + 0.65, 0, { ignoreOcc: true });
      fp(f, 'stool', u + 0.55, v + 0.65, 0, { ignoreOcc: true });
      if (R() < 0.6) onTopOf(b, R() < 0.5 ? 'flasks' : 'microscope', (R() - 0.5) * 1.4, 0, 0);
    }
  }
  fp(f, 'skeleton', 0.6, 1.0, Math.PI) || fp(f, 'skeleton', f.W - 0.6, 1.0, Math.PI);
  againstWall(f, 'shelf', 'back', 0.75);
  againstWall(f, 'plant', 'back', 0.1);
  fp(f, 'trashCan', f.W - 0.4, f.D - 0.4, 0);
  const cl = againstWall(f, 'closet', 'right', 0.5) || againstWall(f, 'closet', 'back', 0.4) || againstWall(f, 'closet', 'left', 0.85);
  hide(f, cl, 'closet', 'labbskåpet');
  station(f, 'look', f.W / 2, f.D - 1.4, Math.PI);
}

function kinder(room) {
  const f = frameOf(room);
  fp(f, 'rug', f.W / 2, f.D * 0.42, 0, { force: true });
  const tint = pick(CHAIR_TINTS);
  for (const [tu, tv] of [[0.3, 0.72], [0.7, 0.72]]) {
    const t = fp(f, 'lowTable', f.W * tu, f.D * tv, 0);
    if (!t) continue;
    fp(f, 'kidChair', f.W * tu - 0.35, f.D * tv - 0.6, Math.PI, { tint, ignoreOcc: true });
    fp(f, 'kidChair', f.W * tu + 0.35, f.D * tv - 0.6, Math.PI, { tint, ignoreOcc: true });
    fp(f, 'kidChair', f.W * tu - 0.35, f.D * tv + 0.6, 0, { tint, ignoreOcc: true });
    fp(f, 'kidChair', f.W * tu + 0.35, f.D * tv + 0.6, 0, { tint, ignoreOcc: true });
    if (R() < 0.6) onTopOf(t, 'teddy', 0.2, 0, 0);
  }
  againstWall(f, 'toyShelf', 'front', 0.25);
  againstWall(f, 'toyShelf', 'left', 0.3);
  fp(f, 'blocks', f.W * 0.35, f.D * 0.38, 0);
  fp(f, 'blocks', f.W * 0.62, f.D * 0.3, 0.4);
  fp(f, 'teddy', f.W * 0.5, f.D * 0.5, 0.8);
  fp(f, 'beanBag', 0.7, f.D - 0.7, 0) || fp(f, 'beanBag', f.W - 0.7, f.D - 0.7, 0);
  againstWall(f, 'easel', 'right', 0.35);
  if (R() < 0.6) againstWall(f, 'aquarium', 'front', 0.7);
  againstWall(f, 'plant', 'back', 0.5);
  fp(f, 'trashCan', 0.4, 0.4, 0, { allowKeep: true });
  const cl = againstWall(f, 'closet', 'right', 0.85) || againstWall(f, 'closet', 'back', 0.15) || againstWall(f, 'closet', 'left', 0.85);
  hide(f, cl, 'closet', 'leksaksgarderoben');
  station(f, 'read', f.W * 0.5, f.D * 0.45, 0);
}

function wc(room) {
  const f = frameOf(room);
  fp(f, 'toilet', f.W / 2, 0.4, Math.PI, { allowKeep: true, force: true });
  fp(f, 'sink', f.W / 2, f.D * 0.55, Math.PI / 2, { force: true });
  fp(f, 'rolls', f.W - 0.25, 0.25, 0, { allowKeep: true });
  // you hide by locking yourself in
  const [x, z] = f.to(f.W / 2, Math.min(1.4, f.D * 0.35));
  const d = world.doors.find((dd) => dd.room === room);
  const doorX = d.axis === 'x' ? d.line + C / 2 : d.c;
  const doorZ = d.axis === 'x' ? d.c : d.line + C / 2;
  const h = { id: props.hides.length, L: f.L, x, z, yaw: f.rot + Math.PI, kind: 'wc', name: 'toaletten', ex: doorX + (d.axis === 'x' ? -d.side * 0.75 : 0), ez: doorZ + (d.axis === 'z' ? -d.side * 0.75 : 0) };
  props.hides.push(h);
}

function office(room) {
  const f = frameOf(room);
  const big = room.area > 70;
  const desk = fp(f, 'teacherDesk', f.W / 2, 1.6, Math.PI, { allowKeep: true });
  const chair = fp(f, 'officeChair', f.W / 2, 0.8, Math.PI, { allowKeep: true, ignoreOcc: true });
  if (chair) {
    convertToStatic(chair);
    seatStation(f, chair, 'type', 'chair');
  }
  onTopOf(desk, 'mug', 0.45, 0.1, 0);
  onTopOf(desk, 'trophy', -0.55, 0.1, 0);
  fp(f, 'chair', f.W / 2 - 0.5, 2.55, 0, { tint: '#7f8c8d', ignoreOcc: true });
  fp(f, 'chair', f.W / 2 + 0.5, 2.55, 0, { tint: '#7f8c8d', ignoreOcc: true });
  againstWall(f, 'cabinet', 'back', 0.1) || againstWall(f, 'cabinet', 'left', 0.85);
  againstWall(f, 'shelf', 'left', 0.5) || againstWall(f, 'shelf', 'right', 0.5);
  againstWall(f, 'plant', 'back', 0.9) || againstWall(f, 'plant', 'right', 0.85);
  if (R() < 0.7) againstWall(f, 'coatRack', 'back', 0.85);
  if (big) {
    fp(f, 'sofa', f.W * 0.3, f.D - 0.9, 0);
    fp(f, 'roundTable', f.W * 0.72, f.D - 1.6, 0);
    fp(f, 'lamp', f.W - 0.5, f.D - 0.5, 0);
    againstWall(f, 'trophyCase', 'right', 0.3);
  }
  const cl = againstWall(f, 'closet', 'right', 0.75) || againstWall(f, 'closet', 'left', 0.8) || againstWall(f, 'closet', 'back', 0.15) || againstWall(f, 'closet', 'back', 0.85);
  hide(f, cl, 'closet', 'garderoben');
  station(f, 'phone', f.W * 0.25, 1.0, Math.PI);
  station(f, 'read', f.W * 0.5, f.D * 0.55, -Math.PI / 2);
}

function staffRoom(room) {
  const f = frameOf(room);
  const cc = againstWall(f, 'coffeeCounter', 'front', 0.35, { allowKeep: true });
  if (cc) {
    const fwd = [-Math.sin(cc.rot), -Math.cos(cc.rot)];
    props.stations.push({ id: props.stations.length, L: f.L, x: cc.x + fwd[0] * 0.65 + 0.4 * Math.cos(cc.rot), z: cc.z + fwd[1] * 0.65 - 0.4 * Math.sin(cc.rot), yaw: cc.rot + Math.PI, act: 'coffee', room, prank: 'coffee' });
    const last = props.stations[props.stations.length - 1];
    last.ax = last.x;
    last.az = last.z;
  }
  againstWall(f, 'fridge', 'front', 0.88, { allowKeep: true });
  const sofa = againstWall(f, 'sofa', 'left', 0.45);
  if (sofa) seatStation(f, sofa, 'sit', 'chair');
  const t = fp(f, 'roundTable', f.W * 0.65, f.D * 0.55, 0);
  if (t) {
    fp(f, 'chair', f.W * 0.65, f.D * 0.55 - 0.85, Math.PI, { tint: '#16a085', ignoreOcc: true });
    fp(f, 'chair', f.W * 0.65 + 0.85, f.D * 0.55, Math.PI / 2, { tint: '#16a085', ignoreOcc: true });
    fp(f, 'chair', f.W * 0.65 - 0.85, f.D * 0.55, -Math.PI / 2, { tint: '#16a085', ignoreOcc: true });
    onTopOf(t, 'mug', 0.2, 0.1, 0);
    onTopOf(t, 'thermos', -0.2, -0.1, 0);
  }
  againstWall(f, 'plant', 'back', 0.15);
  station(f, 'read', f.W * 0.65, f.D * 0.55 + 0.9, Math.PI);
}

function meeting(room) {
  const f = frameOf(room);
  const long = f.W > f.D;
  // the table runs along the long side of the room
  const t = fp(f, 'longTable', f.W / 2, f.D / 2, long ? Math.PI / 2 : 0);
  if (t) {
    for (let k = -2; k <= 2; k++) {
      if (long) {
        fp(f, 'chair', f.W / 2 + k * 1.05, f.D / 2 - 0.8, Math.PI, { tint: '#34495e', ignoreOcc: true });
        fp(f, 'chair', f.W / 2 + k * 1.05, f.D / 2 + 0.8, 0, { tint: '#34495e', ignoreOcc: true });
      } else {
        fp(f, 'chair', f.W / 2 - 0.8, f.D / 2 + k * 1.05, -Math.PI / 2, { tint: '#34495e', ignoreOcc: true });
        fp(f, 'chair', f.W / 2 + 0.8, f.D / 2 + k * 1.05, Math.PI / 2, { tint: '#34495e', ignoreOcc: true });
      }
    }
    onTopOf(t, 'thermos', 0, -1, 0);
    onTopOf(t, 'mug', 0.2, 0.5, 0);
    onTopOf(t, 'books', -0.2, 1.4, 0.3);
  }
  const head = long ? fp(f, 'officeChair', f.W / 2 - 3.25, f.D / 2, -Math.PI / 2, { ignoreOcc: true }) : fp(f, 'officeChair', f.W / 2, f.D / 2 - 3.25, Math.PI, { ignoreOcc: true });
  if (head) {
    convertToStatic(head);
    seatStation(f, head, 'sit', 'chair');
  }
  board(f, f.W / 2, Math.min(2.6, f.W - 1));
  station(f, 'write', f.W / 2, 0.75, 0);
  fp(f, 'plant', 0.45, f.D - 0.45, 0);
  fp(f, 'plant', f.W - 0.45, f.D - 0.45, 0);
  fp(f, 'trashCan', f.W - 0.4, 0.4, 0);
}

function library(room) {
  const f = frameOf(room);
  againstWall(f, 'shelf', 'front', 0.2);
  againstWall(f, 'shelf', 'front', 0.8);
  againstWall(f, 'shelf', 'left', 0.35);
  againstWall(f, 'shelf', 'left', 0.7);
  againstWall(f, 'shelf', 'right', 0.35);
  againstWall(f, 'shelf', 'right', 0.7);
  const t1 = fp(f, 'table', f.W / 2, f.D * 0.45, 0);
  if (t1) {
    fp(f, 'chair', f.W / 2 - 0.35, f.D * 0.45 + 0.7, 0, { tint: '#8e44ad', ignoreOcc: true });
    fp(f, 'chair', f.W / 2 + 0.35, f.D * 0.45 - 0.7, Math.PI, { tint: '#8e44ad', ignoreOcc: true });
    onTopOf(t1, 'books', 0.3, 0, 0.2);
    onTopOf(t1, 'books', -0.4, 0.1, -0.4);
  }
  fp(f, 'lamp', 1.0, f.D * 0.45, 0);
  fp(f, 'globe', f.W - 1.1, f.D * 0.25, 0);
  fp(f, 'beanBag', f.W - 1.0, f.D * 0.7, 0);
  station(f, 'read', f.W * 0.3, 0.9, 0);
  station(f, 'read', 0.9, f.D * 0.6, -Math.PI / 2);
}

function gym(room) {
  const f = frameOf(room); // door on the west → front is the east wall
  const L = f.L;
  const [x0, z0, x1, z1] = f.rect;
  const mx = (x0 + x1) / 2;
  place('hoop', L, mx, z0 + 0.1, 0, { force: true });
  place('hoop', L, mx, z1 - 0.1, Math.PI, { force: true });
  place('wallBars', L, x0 + 0.12, z0 + 5, -Math.PI / 2, { force: true });
  place('wallBars', L, x0 + 0.12, z1 - 5, -Math.PI / 2, { force: true });
  place('wallBars', L, x1 - 0.12, z0 + 5, Math.PI / 2, { force: true });
  for (const z of [z0 + 8.5, z1 - 8.5]) {
    place('bench', L, x0 + 0.35, z, -Math.PI / 2);
    place('bench', L, x1 - 0.35, z, Math.PI / 2);
  }
  place('mats', L, x0 + 1.4, z1 - 1.0, 0);
  place('mats', L, x1 - 1.4, z0 + 1.0, 0);
  place('ballCart', L, x1 - 0.7, z0 + 13.5, Math.PI / 2);
  place('vaultBox', L, x0 + 0.7, z1 - 3.2, Math.PI / 2);
  for (let k = 0; k < 4; k++) place('cone', L, x1 - 1.6, z1 - 3 - k * 1.3, 0);
  place('basketball', L, mx + 2.2, z0 + 4, 0);
  place('basketball', L, mx - 3, z1 - 6, 0);
  props.stations.push({ id: props.stations.length, L, x: mx, z: (z0 + z1) / 2, yaw: Math.PI / 2, act: 'whistle', room, prank: null, ax: mx, az: (z0 + z1) / 2 });
  props.stations.push({ id: props.stations.length, L, x: mx - 3, z: z0 + 4, yaw: 0, act: 'stretch', room, prank: null, ax: mx - 3, az: z0 + 4 });
}

function changing(room) {
  const f = frameOf(room);
  const [x0, z0, x1, z1] = f.rect;
  // benches in the middle, lockers along the walls
  let hidden = 0;
  for (const t of [0.25, 0.75]) {
    const l = againstWall(f, 'lockers', 'back', t);
    if (l && hidden++ < 1) hide(f, l, 'locker', 'ett omklädningsskåp');
  }
  againstWall(f, 'lockers', 'left', 0.5);
  fp(f, 'bench', f.W / 2, f.D / 2, 0);
  fp(f, 'bag', f.W / 2 + 0.4, f.D / 2 + 0.5, 0.3);
  fp(f, 'bag', f.W * 0.25, f.D * 0.3, 1.2);
  fp(f, 'trashCan', 0.4, 0.4, 0);
  for (const r of room.rects) {
    // the frame's own rectangle (the biggest one) is done above
    if (r[2] === x1 && r[3] === z1) continue;
    const cx = (r[0] + r[2]) / 2;
    const cz = (r[1] + r[3]) / 2;
    place('bench', f.L, cx, cz, 0);
    place('bag', f.L, cx + 0.8, cz + 0.6, 0.4);
  }
  void x0, z0;
}

function storage(room) {
  const f = frameOf(room);
  againstWall(f, 'shelf', 'front', 0.3);
  againstWall(f, 'shelf', 'front', 0.75);
  againstWall(f, 'shelf', 'back', 0.6);
  fp(f, 'boxStack', f.W * 0.25, f.D * 0.6, 0.2);
  fp(f, 'box', f.W * 0.55, f.D * 0.45, -0.3);
  fp(f, 'box', f.W * 0.7, f.D * 0.7, 0.5);
  fp(f, 'cone', f.W * 0.85, f.D * 0.35, 0);
  fp(f, 'ballCart', f.W * 0.4, f.D * 0.8, 0);
  const cl = againstWall(f, 'closet', 'right', 0.5) || againstWall(f, 'closet', 'left', 0.5) || againstWall(f, 'closet', 'back', 0.2);
  hide(f, cl, 'closet', 'förrådsskåpet');
}

function woodwork(room) {
  const f = frameOf(room);
  for (const [u, v] of [[0.3, 0.4], [0.72, 0.4], [0.3, 0.75], [0.72, 0.75]]) {
    const b = fp(f, 'workbench', f.W * u, f.D * v, 0);
    if (!b) continue;
    fp(f, 'stool', f.W * u, f.D * v + 0.75, 0, { ignoreOcc: true });
    if (R() < 0.6) onTopOf(b, 'toolbox', (R() - 0.5) * 1.0, 0, 0);
  }
  board(f, f.W / 2, 2.2);
  station(f, 'write', f.W / 2, 0.75, 0);
  fp(f, 'sawhorse', f.W * 0.5, f.D * 0.18, 0, { allowKeep: false });
  againstWall(f, 'planks', 'right', 0.15);
  againstWall(f, 'shelf', 'back', 0.5);
  fp(f, 'trashCan', 0.4, f.D - 0.4, 0);
  station(f, 'look', f.W * 0.5, f.D * 0.58, Math.PI);
}

function machine(room) {
  const f = frameOf(room);
  fp(f, 'machine', f.W * 0.3, f.D * 0.55, 0);
  fp(f, 'machine', f.W * 0.75, f.D * 0.55, 0);
  fp(f, 'drum', f.W - 0.5, f.D - 0.5, 0);
  fp(f, 'drum', 0.5, f.D - 0.5, 0);
  againstWall(f, 'shelf', 'front', 0.2);
  fp(f, 'toolbox', f.W * 0.55, f.D * 0.2, 0.3);
}

function homeec(room) {
  const f = frameOf(room);
  const c1 = againstWall(f, 'counter', 'front', 0.3);
  againstWall(f, 'stove', 'front', 0.7);
  againstWall(f, 'fridge', 'front', 0.92);
  const c2 = againstWall(f, 'counter', 'left', 0.55);
  onTopOf(c1, 'pot', 0.4, 0, 0);
  onTopOf(c1, 'plates', -0.4, 0, 0);
  onTopOf(c2, 'pot', 0.3, 0, 0.5);
  const t = fp(f, 'table', f.W * 0.6, f.D * 0.62, 0);
  if (t) {
    fp(f, 'chair', f.W * 0.6 - 0.35, f.D * 0.62 + 0.7, 0, { tint: '#e67e22', ignoreOcc: true });
    fp(f, 'chair', f.W * 0.6 + 0.35, f.D * 0.62 + 0.7, 0, { tint: '#e67e22', ignoreOcc: true });
    fp(f, 'chair', f.W * 0.6 - 0.35, f.D * 0.62 - 0.7, Math.PI, { tint: '#e67e22', ignoreOcc: true });
  }
  station(f, 'coffee', f.W * 0.7, 1.0, 0);
}

function canteen(room) {
  const f = frameOf(room); // door in the north wall → front is the south wall
  const L = f.L;
  const [x0, z0, x1, z1] = f.rect;
  // serving counter along the east wall
  place('foodCounter', L, x1 - 0.45, z0 + 4.5, -Math.PI / 2);
  place('trays', L, x1 - 0.5, z0 + 2.0, 0);
  place('milkMachine', L, x1 - 0.4, z0 + 7.5, -Math.PI / 2);
  place('recycling', L, x1 - 0.3, z1 - 1.6, -Math.PI / 2);
  // long tables in rows
  for (let z = z0 + 3.2; z < z1 - 1.6; z += 2.7) {
    for (let x = x0 + 2.6; x < x1 - 4.2; x += 4.2) {
      if (Math.abs(x - 47.1) < 2.4 && z < z0 + 4) continue; // keep the stairs free
      const t = place('canteenTable', L, x, z, 0);
      if (!t) continue;
      for (const dx of [-0.85, 0, 0.85]) {
        place('chair', L, x + dx, z - 0.65, 0, { tint: '#d35400', ignoreOcc: true });
        place('chair', L, x + dx, z + 0.65, Math.PI, { tint: '#d35400', ignoreOcc: true });
      }
      if (R() < 0.4) onTopOf(t, 'trays', (R() - 0.5) * 1.6, 0, 0);
    }
  }
  place('bigPlant', L, x0 + 0.7, z0 + 0.7, 0);
  place('bigPlant', L, x0 + 0.7, z1 - 0.7, 0);
  props.stations.push({ id: props.stations.length, L, x: x1 - 1.7, z: z0 + 4.5, yaw: -Math.PI / 2, act: 'look', room, prank: null, ax: x1 - 1.7, az: z0 + 4.5 });
  props.stations.push({ id: props.stations.length, L, x: (x0 + x1) / 2, z: z1 - 1.2, yaw: 0, act: 'look', room, prank: null, ax: (x0 + x1) / 2, az: z1 - 1.2 });
}

function convertToStatic(obj) {
  // used for the teacher's own chair: it stays put
  const i = props.knock.indexOf(obj);
  if (i >= 0) props.knock.splice(i, 1);
  const lv = world.levels[obj.L];
  cellsOf(obj.x, obj.z, obj.fw, obj.fd, 0, (a, b) => {
    if (inside(a, b)) lv.occ[idx(a, b)] = obj.id;
  });
  delete obj.knock;
  delete obj.state;
  obj.staticChair = true;
  props.statics.push(obj);
  const box = { x0: obj.x - obj.fw / 2, x1: obj.x + obj.fw / 2, z0: obj.z - obj.fd / 2, z1: obj.z + obj.fd / 2, y0: obj.y, y1: obj.y + obj.cat.h, kind: 'furn', obj };
  obj.box = box;
  addBox(lv, box);
}

// --------------------------------------------------------------------------- halls
// Things along the walls of the corridors: lockers, benches, plants, bins and notice boards.
function decorateHalls() {
  for (const lv of world.levels) {
    const L = lv.L;
    const runs = [];
    const hallCell = (c) => lv.floor[c] && !lv.wall[c] && !lv.hole[c] && lv.room[c] === 0 && !lv.outdoor[c];
    // collect wall faces that look into the hall
    for (let k = 1; k < NZ - 1; k++) {
      for (const [nk, dir] of [[k + 1, 's'], [k - 1, 'n']]) {
        let run = null;
        for (let i = 0; i <= NX; i++) {
          const ok = i < NX && lv.wall[idx(i, k)] === WALL && hallCell(idx(i, nk));
          if (run && !ok) {
            runs.push(run);
            run = null;
          }
          if (ok && !run) run = { axis: 'z', line: dir === 's' ? OZ + (k + 1) * C : OZ + k * C, a0: OX + i * C, a1: 0, dir };
          if (run) run.a1 = OX + (i + 1) * C;
        }
      }
    }
    for (let i = 1; i < NX - 1; i++) {
      for (const [ni, dir] of [[i + 1, 'e'], [i - 1, 'w']]) {
        let run = null;
        for (let k = 0; k <= NZ; k++) {
          const ok = k < NZ && lv.wall[idx(i, k)] === WALL && hallCell(idx(ni, k));
          if (run && !ok) {
            runs.push(run);
            run = null;
          }
          if (ok && !run) run = { axis: 'x', line: dir === 'e' ? OX + (i + 1) * C : OX + i * C, a0: OZ + k * C, a1: 0, dir };
          if (run) run.a1 = OZ + (k + 1) * C;
        }
      }
    }
    const seq = ['lockers', 'plant', 'bench', 'lockers', 'trashCan', 'noticeBoard', 'lockers', 'bigPlant', 'bench', 'fountain', 'lockers', 'trashCan', 'plant'];
    let n = Math.floor(R() * seq.length);
    let lockerCount = 0;
    for (const r of runs) {
      if (r.a1 - r.a0 < 2.2) continue;
      // rotation so the object's front (-z) faces away from the wall
      const rot = { s: Math.PI, n: 0, e: -Math.PI / 2, w: Math.PI / 2 }[r.dir];
      const out = { s: 1, n: -1, e: 1, w: -1 }[r.dir];
      let a = r.a0 + 0.6 + R() * 1.2;
      while (a < r.a1 - 0.6) {
        const type = seq[n++ % seq.length];
        const cat = CATALOG[type];
        const half = cat.w / 2;
        const m = a + half;
        if (m + half > r.a1 - 0.3) break;
        const off = cat.d / 2 + 0.05;
        const x = r.axis === 'z' ? m : r.line + out * off;
        const z = r.axis === 'z' ? r.line + out * off : m;
        if (cat.decor && !canPlace(type, L, x, z, rot, { pad: 0.02 })) {
          a += 1.0;
          continue;
        }
        const obj = place(type, L, x, z, rot, { pad: 0.02 });
        if (obj && type === 'lockers' && lockerCount++ % 3 === 0) hide(null, obj, 'locker', 'ett elevskåp');
        a = m + half + 1.2 + R() * 2.2;
      }
    }
  }
}

function specials() {
  // reception next to Entré 1
  place('receptionDesk', 0, 23.5, 15.5, -Math.PI / 2, { allowKeep: true });
  place('officeChair', 0, 22.55, 15.5, -Math.PI / 2, { allowKeep: true });
  place('brochures', 0, 22.3, 12.6, -Math.PI / 2);
  place('bigPlant', 0, 22.4, 18.2, 0);
  props.stations.push({ id: props.stations.length, L: 0, x: 23.9, z: 15.5, yaw: -Math.PI / 2, act: 'phone', room: null, prank: null, ax: 23.9, az: 15.5 });
  // trophy cabinets and an aquarium in the halls
  place('trophyCase', 0, 0.55, 30, -Math.PI / 2);
  place('trophyCase', 2, 40, 12.3, Math.PI);
  place('aquarium', 1, 14, 0.55, Math.PI);
  place('piano', 1, 18.5, 0.6, Math.PI);
  place('pingpong', 1, 15.5, 27, 0);
  place('sofa', 3, 30, 20.5, Math.PI);
  place('sofa', 3, 42, 20.5, Math.PI);
  place('roundTable', 3, 36, 19.5, 0);
  place('sofa', 2, 30, 23.5, Math.PI);
  place('beanBag', 2, 34, 22.5, 0);
  place('beanBag', 2, 35.2, 23.2, 0);
  place('pingpong', 2, 45, 20, Math.PI / 2);
  // hall stations
  const hall = (L, x, z, yaw, act) => props.stations.push({ id: props.stations.length, L, x, z, yaw, act, room: null, prank: null, ax: x, az: z });
  hall(0, 4, 20, Math.PI / 2, 'look');
  hall(0, 4, 40, 0, 'phone');
  hall(0, 26, 30, -Math.PI / 2, 'look');
  hall(1, 15, 22, 0, 'look');
  hall(1, 24, 30, Math.PI, 'phone');
  hall(1, 4, 23, -Math.PI / 2, 'look');
  hall(2, 14, 6, 0, 'look');
  hall(2, 25, 20, 0, 'phone');
  hall(2, 46, 16, Math.PI, 'look');
  hall(2, 14, 33, 0, 'look');
  hall(3, 20, 12, 0, 'look');
  hall(3, 48, 15, Math.PI / 2, 'phone');
  hall(3, 33, 11, 0, 'look');
  hall(3, 55, 20, -Math.PI / 2, 'look');
}

// --------------------------------------------------------------------------- the schoolyard
function schoolyard() {
  const L = 0;
  const outdoorStation = (x, z, yaw, act) => props.stations.push({ id: props.stations.length, L, x, z, yaw, act, room: null, prank: null, ax: x, az: z, outdoor: true });
  // trees along the fence
  for (let x = 3; x <= 57.5; x += 6.8) place('tree', L, x + R() * 0.8, -27.2, R() * 6);
  for (const z of [-21.5, -13.5, -5.5]) {
    place('tree', L, 0.8, z + R(), R() * 6);
    place('tree', L, 59.2, z + R(), R() * 6);
  }
  // the football pitch
  const P = YARD.pitch;
  const mz = (P.z0 + P.z1) / 2;
  place('footballGoal', L, P.x0 - 0.5, mz, -Math.PI / 2, { pad: 0 });
  place('footballGoal', L, P.x1 + 0.5, mz, Math.PI / 2, { pad: 0 });
  place('football', L, (P.x0 + P.x1) / 2, mz, 0);
  place('football', L, P.x0 + 5, mz - 3, 0);
  for (let k = 0; k < 4; k++) place('cone', L, P.x0 + 7 + k * 2.2, P.z1 - 1.2, 0);
  for (const x of [P.x0 + 4, P.x1 - 4]) place('parkBench', L, x, -6.4, Math.PI);
  outdoorStation((P.x0 + P.x1) / 2, -6.3, 0, 'whistle');
  // basketball
  place('basketHoop', L, YARD.court.x, YARD.court.z, Math.PI);
  place('basketball', L, YARD.court.x + 1.5, YARD.court.z + 4, 0);
  // the playground
  place('swingSet', L, 8.5, -23.4, 0);
  place('slide', L, 4.2, -19.2, Math.PI);
  place('climbFrame', L, 23, -22.4, 0.2);
  place('seesaw', L, 18.3, -20.6, 0);
  place('springRider', L, 27.4, -20.2, Math.PI);
  place('springRider', L, 27.4, -23.6, Math.PI);
  // the tool shed and some bushes – places to hide
  const shed = place('shed', L, 2.4, -11.5, -Math.PI / 2, { pad: 0 });
  hide(null, shed, 'locker', 'redskapsboden');
  for (const [x, z, rot] of [[34.2, -26.4, 0], [58.4, -2.2, Math.PI / 2], [2.3, -5.2, -Math.PI / 2]]) {
    const b = place('bush', L, x, z, rot, { pad: 0 });
    hide(null, b, 'locker', 'en buske');
  }
  place('bush', L, 14.5, -26.6, 0);
  place('bush', L, 47.6, -26.4, 0.5);
  // along the school wall: benches, bins, bikes, flowers
  for (const x of [9, 15.2, 19.6, 33.5, 40, 46.5, 53]) {
    place('parkBench', L, x, -0.95, 0);
    place('trashCan', L, x + 1.3, -0.7, 0);
  }
  place('bikeRack', L, 11.9, -0.65, 0);
  const tints = ['#e74c3c', '#2980b9', '#27ae60', '#f39c12', '#8e44ad'];
  [10.9, 11.7, 12.5, 13.1].forEach((x, i) => place('bike', L, x, -2.15, 0.05 - i * 0.04, { tint: tints[i % tints.length], pad: 0.01 }));
  place('bikeRack', L, 36.8, -0.65, 0);
  [35.8, 36.6, 37.6].forEach((x, i) => place('bike', L, x, -2.15, -0.05 + i * 0.05, { tint: tints[(i + 2) % tints.length], pad: 0.01 }));
  place('planter', L, 29.6, -0.75, 0);
  place('planter', L, 6.95, -0.75, 0);
  place('planter', L, 43.3, -0.75, 0);
  place('flagPole', L, 17.2, -3.2, Math.PI / 2);
  // picnic tables and lamp posts
  place('picnicTable', L, 13, -10.8, 0);
  place('picnicTable', L, 15.4, -10.8, 0.1);
  place('picnicTable', L, 25.5, -25.4, Math.PI / 2);
  for (const [x, z] of [[20.2, -16.4], [10.5, -14], [32.9, -3.4], [45, -4.4], [31.2, -26]]) place('lampPost', L, x, z, R() * 6);
  // staff out on break supervision
  outdoorStation(24.5, -3.0, 0, 'look');
  outdoorStation(15.5, -6.5, Math.PI / 2, 'phone');
  outdoorStation(11, -17, 0, 'look');
}

// --------------------------------------------------------------------------- build
const LAYOUTS = { classroom, science, kinder, wc, office, staff: staffRoom, meeting, library, gym, changing, storage, woodwork, machine, homeec, canteen };

export function furnish() {
  specials();
  schoolyard();
  for (const room of world.rooms) {
    const fn = LAYOUTS[room.type];
    if (fn) fn(room);
  }
  decorateHalls();
  fixStations();
  for (let L = 0; L < world.levels.length; L++) props.knockHash.push(new Map());
  for (const o of props.knock) hashKnock(o);
}

// Make sure every station can be walked to: move its approach point to the nearest free spot.
function freeAt(L, x, z) {
  const lv = world.levels[L];
  for (const [dx, dz] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) {
    const i = cellI(x + dx);
    const k = cellK(z + dz);
    if (!inside(i, k)) return false;
    const c = idx(i, k);
    if (!lv.floor[c] || lv.wall[c] || lv.hole[c] || lv.occ[c]) return false;
  }
  return true;
}
function fixStations() {
  props.stations = props.stations.filter((s) => {
    if (freeAt(s.L, s.ax, s.az) && (!s.seat || Math.hypot(s.ax - s.x, s.az - s.z) < 1.3)) return true;
    for (let r = 0.5; r <= 2.0; r += 0.25)
      for (let a = 0; a < 16; a++) {
        const t = (a / 16) * Math.PI * 2 + 0.3;
        const x = s.x + Math.cos(t) * r;
        const z = s.z + Math.sin(t) * r;
        if (freeAt(s.L, x, z) && losClear(s.L, s.x, s.z, x, z)) {
          s.ax = x;
          s.az = z;
          if (!s.seat) {
            s.x = x;
            s.z = z;
          }
          return true;
        }
      }
    return false;
  });
  props.stations.forEach((s, i) => (s.id = i));
  for (const h of props.hides) {
    if (freeAt(h.L, h.ex, h.ez)) continue;
    for (let r = 0.5; r <= 2.0; r += 0.25) {
      let found = false;
      for (let a = 0; a < 16 && !found; a++) {
        const t = (a / 16) * Math.PI * 2;
        const x = h.x + Math.cos(t) * r;
        const z = h.z + Math.sin(t) * r;
        if (freeAt(h.L, x, z)) {
          h.ex = x;
          h.ez = z;
          found = true;
        }
      }
      if (found) break;
    }
  }
}

// After the navigation grid exists: every station and hiding place must be reachable.
export function validateReachability() {
  let moved = 0;
  props.stations = props.stations.filter((st) => {
    if (isReachable(st.L, st.ax, st.az)) return true;
    const q = reachableNear(st.L, st.ax, st.az, 6);
    if (!q) return false;
    const limit = st.seat ? 1.6 : 2.5;
    if (Math.hypot(q.x - st.x, q.z - st.z) > limit) return false;
    st.ax = q.x;
    st.az = q.z;
    if (!st.seat) {
      st.x = q.x;
      st.z = q.z;
    }
    moved++;
    return true;
  });
  props.stations.forEach((st, i) => (st.id = i));
  props.hides = props.hides.filter((h) => {
    if (isReachable(h.L, h.ex, h.ez)) return true;
    const q = reachableNear(h.L, h.ex, h.ez, 4);
    if (!q || Math.hypot(q.x - h.x, q.z - h.z) > 2.2) return false;
    h.ex = q.x;
    h.ez = q.z;
    return true;
  });
  return moved;
}

function hashKnock(o) {
  const m = props.knockHash[o.L];
  const key = Math.floor(o.x / 2) * 1000 + Math.floor(o.z / 2);
  if (!m.has(key)) m.set(key, []);
  m.get(key).push(o);
}

export function knockablesNear(L, x, z, out) {
  out = out || [];
  const m = props.knockHash[L];
  if (!m) return out;
  const bx = Math.floor(x / 2);
  const bz = Math.floor(z / 2);
  for (let a = bx - 1; a <= bx + 1; a++)
    for (let b = bz - 1; b <= bz + 1; b++) {
      const list = m.get(a * 1000 + b);
      if (list) for (const o of list) out.push(o);
    }
  return out;
}

const mat4 = new THREE.Matrix4();
const quat = new THREE.Quaternion();
const pos = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const tmpColor = new THREE.Color();

export function buildPropMeshes() {
  const knockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, envMapIntensity: 0.55 });
  props.knockMat = knockMat;
  // static furniture: merged per tile into the wall mesh, lit by the baked light
  const batches = world.levels.map((lv) => lv.structBatch);
  for (const o of props.statics) {
    quat.setFromAxisAngle(UP, o.rot);
    pos.set(o.x, o.y, o.z);
    mat4.compose(pos, quat, one);
    appendGeometry(batches[o.L].at(o.x, o.z), geometryOf(o.type), mat4);
  }
  // whiteboard frames go with the furniture
  for (const b of props.boards) {
    quat.setFromAxisAngle(UP, b.rot);
    pos.set(b.x, world.levels[b.L].y, b.z);
    mat4.compose(pos, quat, one);
    const fr = new Shape();
    fr.box(b.w + 0.1, 1.3, 0.03, '#b9bfc4', 0, 0.9, 0);
    fr.box(b.w * 0.8, 0.04, 0.1, '#9aa2a8', 0, 0.9, 0.06);
    appendGeometry(batches[b.L].at(b.x, b.z), fr.geometry(), mat4);
  }
  finishStructure();
  // knockables: instanced per type and level; only the ones in visible tiles are drawn
  const groups = new Map();
  for (const o of props.knock) {
    const key = o.L + ':' + o.type;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  }
  props.groups = [];
  for (const [, list] of groups) {
    const L = list[0].L;
    const type = list[0].type;
    const mesh = new THREE.InstancedMesh(geometryOf(type), knockMat, list.length);
    mesh.frustumCulled = false;
    const tinted = CATALOG[type].tint || list.some((o) => o.tint);
    list.forEach((o, n) => {
      o.mesh = mesh;
      o.slot = n;
      o.matrix = new THREE.Matrix4();
      o.color = new THREE.Color(o.tint || '#ffffff');
      setUprightMatrix(o);
      if (tinted) mesh.setColorAt(n, o.color);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    world.levels[L].group.add(mesh);
    props.meshes.push(mesh);
    props.groups.push({ L, mesh, list, tinted });
  }
  // whiteboards: one small mesh each, hung in its tile
  const boardMats = new Map();
  for (const b of props.boards) {
    const key = b.L + ':' + b.tex;
    if (!boardMats.has(key)) {
      const m = world.levels[b.L].mats.board.clone();
      m.map = whiteboardTexture(b.tex);
      boardMats.set(key, m);
    }
    const geo = new THREE.PlaneGeometry(b.w, 1.2);
    const obj = new THREE.Object3D();
    obj.position.set(b.x + Math.sin(b.rot) * 0.035, world.levels[b.L].y + 1.55, b.z + Math.cos(b.rot) * 0.035);
    obj.rotation.y = b.rot;
    obj.updateMatrix();
    geo.applyMatrix4(obj.matrix);
    const p = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const uv1 = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const q = lightUV(p.getX(i) + nrm.getX(i) * 0.14, p.getZ(i) + nrm.getZ(i) * 0.14);
      uv1[i * 2] = q[0];
      uv1[i * 2 + 1] = q[1];
    }
    geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    const mesh = new THREE.Mesh(geo, boardMats.get(key));
    mesh.matrixAutoUpdate = false;
    world.levels[b.L].tiles[tileOf(b.x, b.z)].group.add(mesh);
  }
}

// Where the object is drawn (standing up). Its instance slot may change when it is culled.
export function setUprightMatrix(o) {
  quat.setFromAxisAngle(UP, o.rot);
  pos.set(o.x, o.y, o.z);
  o.matrix.compose(pos, quat, one);
  o.cx = o.x;
  o.cz = o.z;
  if (o.slot >= 0) {
    o.mesh.setMatrixAt(o.slot, o.matrix);
    o.mesh.instanceMatrix.needsUpdate = true;
  }
}

// Pack the objects that are in visible tiles at the front of each instanced mesh.
export function refreshKnockVisibility(tileVisible) {
  for (const g of props.groups) {
    const lv = world.levels[g.L];
    if (!lv.group.visible) {
      g.mesh.visible = false;
      for (const o of g.list) o.slot = -1;
      continue;
    }
    let n = 0;
    for (const o of g.list) {
      // the balls lying on the pitch and the court are put away while a match is on
      if (o.state === 'match') o.slot = -1;
      else if (tileVisible(g.L, o.cx, o.cz)) {
        o.slot = n;
        g.mesh.setMatrixAt(n, o.matrix);
        if (g.tinted) g.mesh.setColorAt(n, o.color);
        n++;
      } else o.slot = -1;
    }
    g.mesh.count = n;
    g.mesh.visible = n > 0;
    g.mesh.instanceMatrix.needsUpdate = true;
    if (g.mesh.instanceColor) g.mesh.instanceColor.needsUpdate = true;
  }
}
