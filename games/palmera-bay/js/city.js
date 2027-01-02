// Palmera Bay: a made-up coastal city. A 9 x 18 grid of blocks with downtown towers, the
// supertall towers of Bayfront, Midtown, the Palmera Arena, pastel art deco hotels on the Neon Mile,
// homes, shops, warehouses, two parks, a plaza, the beach and a pier. To the west Palmera Bay
// International (airport.js), around it all the Palmera Expressway (highway.js, out over the sea on
// a causeway), and beyond the highway Fort Palmera, an air force base (base.js).
import * as THREE from '../lib/three.min.js';
import { wetGround } from './puddles.js';
import * as T from './textures.js';
import * as P from './props.js';
import * as Kb from './kitbash.js';
import { GB, col, lean, tag, tagNow, place, placeNow, setGround, toWorld, lifted } from './geo.js';
import { PITCH, NX, NZ, X0, Z0, XE, ZE, roadX, roadZ, gridX, gridZ, WATER_Y, WATERLINE, BEACH_X, PROM_X, PIER, AIRPORT, HWY, BASE, LINKS, BOUNDS, CROSS, SPEEDWAY, OLD_ROW, OLD_ROWS, hillEdge, sandH, hwDist, hwHeight, inBase, PORT, portH, BEACH_Z, RAIL, onRail, STATIONS, PORTALS, hump } from './layout.js';
import { AWAY, CITY, local } from './places.js';
import * as New from './blocks.js';
import { initTerrain, ground, range } from './terrain.js';
import { planRoads, deckAt, nearRibbon } from './roads.js';
import { Facades } from './facades.js';
import { hillAt, hillPlace, hillFree, plan } from './hills.js';
import { rng, clamp, lerp, smoothstep, nextFrame } from './util.js';
import * as Hs from './houses.js';

export * from './layout.js';
const mod = (a, n) => ((a % n) + n) % n;

export function onPier(x, z) {
  if (x < PIER.x0 || x > PIER.x1) return false;
  if (Math.abs(z) <= PIER.hw) return true;
  return x >= PIER.endX && Math.abs(z) <= PIER.endHW;
}
export function pierH(x) {
  return x < PIER.ramp ? lerp(0.15, PIER.deck, (x - PIER.x0) / (PIER.ramp - PIER.x0)) : PIER.deck;
}
export function inBlock(x, z) {
  const lx = mod(x - X0, PITCH), lz = mod(z - Z0, PITCH);
  return lx >= 6 && lx <= 78 && lz >= 6 && lz <= 78;
}
export const inAirport = (x, z) => x < AIRPORT.x1 && x > AIRPORT.x0 && z > AIRPORT.z0 && z < AIRPORT.z1;
// raised floors (porches, steps and the floors of houses), kept in a grid of 16 m cells
const RAISED = new Map();
// (cut: the floor is dug into a slope: it counts even where the land around it is higher.
//  X: the rectangle is turned, and given in that place's own coordinates)
export function raiseGround(x0, z0, x1, z1, y, cut = false, X = null) {
  const a = { x0, z0, x1, z1, y, cut, X };
  if (X) {
    Object.assign(a, { l0: x0, m0: z0, l1: x1, m1: z1 });
    const R = turned(X, x0, z0, x1, z1);
    [x0, z0, x1, z1] = [R.x0, R.z0, R.x1, R.z1];
  }
  for (let cx = Math.floor(x0 / 16); cx <= Math.floor(x1 / 16); cx++)
    for (let cz = Math.floor(z0 / 16); cz <= Math.floor(z1 / 16); cz++) {
      const k = cx * 1000 + cz;
      if (!RAISED.has(k)) RAISED.set(k, []);
      RAISED.get(k).push(a);
    }
}
// heaps of rubble where a building came down (destroy.js): h(x, z) is the top of the heap
const RUBBLE = new Map();
export function addRubble(R, h) {
  const a = { x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, h, cells: [] };
  for (let cx = Math.floor(R.x0 / 16); cx <= Math.floor(R.x1 / 16); cx++)
    for (let cz = Math.floor(R.z0 / 16); cz <= Math.floor(R.z1 / 16); cz++) {
      const k = cx * 1000 + cz;
      if (!RUBBLE.has(k)) RUBBLE.set(k, []);
      RUBBLE.get(k).push(a);
      a.cells.push(k);
    }
  return a;
}
export function removeRubble(a) {
  for (const k of a.cells) {
    const arr = RUBBLE.get(k), i = arr ? arr.indexOf(a) : -1;
    if (i >= 0) arr.splice(i, 1);
  }
}
// the world rectangle round a turned one
export function turned(X, x0, z0, x1, z1) {
  const a = toWorld(X, x0, z0), b = toWorld(X, x1, z0), c = toWorld(X, x0, z1), d = toWorld(X, x1, z1);
  return { x0: Math.min(a[0], b[0], c[0], d[0]), z0: Math.min(a[1], b[1], c[1], d[1]), x1: Math.max(a[0], b[0], c[0], d[0]), z1: Math.max(a[1], b[1], c[1], d[1]) };
}
function inRaised(a, x, z) {
  const X = a.X;
  if (!X) return x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1;
  const dx = x - X.x, dz = z - X.z, lx = dx * X.c - dz * X.s, lz = dx * X.s + dz * X.c;
  return lx >= a.l0 && lx <= a.l1 && lz >= a.m0 && lz <= a.m1;
}
function raisedAt(x, z, base = 0.15) {
  const k = Math.floor(x / 16) * 1000 + Math.floor(z / 16);
  const arr = RAISED.get(k);
  let y = base;
  if (arr) {
    let floor = -1e9;
    for (const a of arr) if (a.cut && a.y > floor && inRaised(a, x, z)) floor = a.y;
    if (floor > -1e8) y = floor;
    for (const a of arr) if (a.y > y && !a.cut && inRaised(a, x, z)) y = a.y;
  }
  if (RUBBLE.size) {
    const rb = RUBBLE.get(k);
    if (rb) for (const a of rb) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) y = Math.max(y, a.h(x, z));
  }
  return y;
}
// (y: how high up whoever asks is. Roads can pass over each other: you stand on the one that is under you,
// and without a y you are down on the ground)
export function groundHeight(x, z, y) {
  const g = baseHeight(x, z, y), h = deckAt(x, z, y === undefined ? g : Math.max(y, g));
  return h !== null && h > g - 0.3 ? h : g;
}
function baseHeight(x, z, y) {
  if (onPier(x, z)) return pierH(x);
  const quay = portH(x, z);
  if (quay !== null) return raisedAt(x, z, quay);
  // the highway (only worth asking near it)
  if (z < HWY.zN + HWY.RC + 30 || z > HWY.zS - HWY.RC - 30 || x > HWY.xE - HWY.RC - 30 || x < HWY.xW + HWY.RC + 30) {
    const h = hwHeight(x, z);
    // (down in the water under the high bridge you are not on it)
    if (h !== null && !(y !== undefined && x > WATERLINE && y < h - 2.6)) return h;
  }
  if (x >= BEACH_X) return sandH(x);
  if (x >= PROM_X) return 0.15;
  if (Math.abs(x - RAIL.x) < 12 && z > PORTALS[0].z && z < PORTALS[1].z) {
    // the railway: ballast between the platforms, a hump where the airport road crosses
    if (Math.abs(z) < 7) return 0.22 * (1 - smoothstep(6, 11, Math.abs(x - RAIL.x)));
    return raisedAt(x, z, 0.15);
  }
  if (Math.abs(z) > ZE + PITCH + 6 || x < X0 - PITCH - 10) {
    // the airport, the base, the hills and the land
    const h = hillAt(x, z);
    return raisedAt(x, z, h !== null ? h : ground(x, z));
  }
  const g = ground(x, z);
  if (x < X0 - 6 && Math.abs(z) < 6) return g; // the airport road
  return raisedAt(x, z, inBlock(x, z) ? g + 0.15 : g);
}
// on a highway, a ramp or a bridge (y: how high up)
export const onDeck = (x, z, y) => hwHeight(x, z) !== null || deckAt(x, z, y) !== null;
export const isRoad = (x, z) => x < PROM_X && x >= X0 - 6 && z >= Z0 - 6 && z <= ZE + 6 && !inBlock(x, z);

// R homes, M shops and flats, D downtown (and Midtown), F the supertall towers of Bayfront,
// K a car park, C a building site, E a petrol station,
// A the arena, P park, G the small park, Q plaza, H hotels (Neon Mile), I warehouses by the
// airport; O the ring of buildings around the town. Rows 8-15 are the old town; the first three rows
// (Crystal Point) and the last three (Key Grove) are the newest.
const DMAP = [
  'IKRMMDDMH', 'IRCMDFDKH', 'IRRMEMMMH',
  'IMRRMMMRH', 'IMDDFFDMH', 'IRMDFFMMH',
  'IRRRRMMRH', 'IRRRMMMMH', 'IRMFFFMMH', 'IRMFFFAMH', 'IMMMFFMMH',
  'IRRRRMMMH', 'IRRRRMMMH', 'IRMRMDDMH', 'IMGRMDDDH', 'IRMMPDDMH', 'IMRRMMMQH', 'IRRRRMMMH', 'IIRRMMMMH',
  'IIRMMDDMH', 'IRRMDDDMH', 'IRRRMMDMH', 'IRRRRMMMH', 'IIRRRRMMH',
  'IRRMMDMRH', 'IRMDDDDMH', 'IRRRMMRMH',
  'IRMEMDMII', 'IRRMDFDKI', 'IIRMCMMII',
];
// Santa Marea: the same town seen in a mirror (but for the port, which is where the sea wants it)
if (AWAY) {
  const flip = (row) => row[0] + [...row.slice(1, 8)].reverse().join('') + row[8];
  const mid = DMAP.slice(3, -3).reverse().map(flip);
  DMAP.splice(0, DMAP.length, 'IRKMDDMMH', 'IKDFDMCRH', 'IMMEMRRRH', ...mid, 'IRMDMEMII', 'IKDFDMRII', 'IRMMCMRII');
}
// The third time the town grew, it was the high-rise part of it: Downtown, Bayfront and Midtown took over the
// blocks between them. What the block became, and how many random numbers the old one used up: those are
// still taken, so every house in the other blocks stands where it stood. (In Santa Marea some blocks became
// new shopping streets too, for the gun shops and the car dealers that had no house to be in.)
const REBUILT = AWAY ? {
  M: {
    '7,1': 469, '7,3': 889, '7,10': 258, '5,14': 677, '2,16': 232, '2,24': 554, '6,29': 441,
  },
  D: {
    '2,5': 629, '4,5': 639, '3,8': 696, '5,8': 888, '1,9': 704, '5,9': 590, '1,10': 653, '4,10': 590, '2,11': 624, '3,11': 653, '4,11': 647,
    '3,12': 546, '4,12': 457, '2,13': 663, '3,13': 628, '4,13': 653, '4,15': 702, '5,16': 840, '1,17': 758, '5,17': 830, '2,18': 627, '5,18': 901,
    '2,19': 692, '5,19': 679, '6,19': 721, '1,20': 712, '1,21': 786, '2,21': 616, '6,21': 642, '1,22': 610, '5,22': 904, '2,23': 730, '5,23': 854,
    '1,24': 541, '6,24': 680, '1,25': 695, '2,26': 562, '4,26': 684, '5,26': 448,
  },
  F: {
    '4,16': 682, '4,17': 487, '3,18': 614, '4,18': 857, '3,22': 587, '4,22': 537, '4,23': 753,
  },
} : {
  D: {
    '3,3': 898, '4,3': 614, '6,3': 680, '7,4': 666, '2,5': 506, '6,5': 782, '7,5': 573, '3,6': 456, '6,6': 646, '3,7': 848, '7,7': 608,
    '2,8': 758, '6,8': 563, '7,8': 689, '2,9': 633, '7,9': 688, '2,10': 648, '3,10': 686, '6,10': 620, '3,11': 864, '6,11': 625, '3,12': 793,
    '7,12': 718, '3,13': 863, '4,14': 665, '3,15': 676, '4,16': 588, '5,16': 618, '6,16': 647, '4,17': 470, '5,17': 653, '4,18': 610, '5,18': 588,
    '6,18': 639, '4,19': 619, '7,19': 629, '3,20': 654, '7,20': 684, '3,21': 841, '5,21': 543, '4,24': 661, '6,24': 751,
  },
  F: {
    '4,6': 905, '4,7': 603, '5,7': 602, '4,11': 894, '5,11': 620, '4,12': 775, '4,13': 582,
  },
};
const REUSED = new Map();
for (const d in REBUILT)
  for (const k in REBUILT[d]) {
    const [i, j] = k.split(',').map(Number);
    DMAP[j] = DMAP[j].slice(0, i) + d + DMAP[j].slice(i + 1);
    REUSED.set(k, REBUILT[d][k]);
  }
export function district(i, j) {
  if (i < 0 || j < 0 || j >= NZ || i >= NX) return 'O';
  return DMAP[j][i];
}
const DNAMES = { R: 'Mango Heights', M: 'Coral Quarter', D: 'Downtown', F: 'Bayfront', A: 'Palmera Arena', P: 'Palm Grove Park', G: 'Flamingo Park', Q: 'Sunset Plaza', H: 'Neon Mile', I: 'Harbor Yards', O: 'Palmera Bay' };
export function placeName(x, z) {
  if (onPier(x, z)) return 'Palmera Pier';
  if (portH(x, z) !== null) return z < PORT.z0 ? 'Palmera Marina' : 'Port of Palmera';
  if (Math.abs(x - RAIL.x) < 12 && z > RAIL.z0 && z < RAIL.z1 && Math.abs(z) > 8) {
    const s = STATIONS.find((q) => Math.abs(z - q.z) < q.len / 2 + 6);
    if (s) return s.name + (s.main ? '' : ' Station');
  }
  if (x > HWY.xE + 40) return 'Open sea';
  if (x > SPEEDWAY.x0 && x < SPEEDWAY.x1 && z > SPEEDWAY.z0 && z < SPEEDWAY.z1) return 'Palmera Speedway';
  if (Math.abs(z - CROSS.z) < CROSS.HW + 4 && x > HWY.xW + 20 && x < HWY.xE - 20) return 'Palmera Crosstown';
  const hd = Math.abs(hwDist(x, z));
  if (hd < HWY.HW + 2) return x > WATERLINE ? (hump(z) > 3 ? 'Harbor Bridge' : 'Palmera Causeway') : 'Palmera Expressway';
  if (inBase(x, z)) return 'Fort Palmera Air Force Base';
  if (x >= BEACH_X) return x > WATERLINE + 2 ? 'The Atlantic... ish' : 'Palmera Beach';
  if (x >= XE - 8 && z > Z0 - 6 && z < ZE + 6) return 'Neon Mile';
  if (x < AIRPORT.x1 + 4 && x > AIRPORT.x0 && z > AIRPORT.z0 && z < AIRPORT.z1) return 'Palmera Bay International';
  if (z < Z0 - PITCH - 8 || z > ZE + PITCH + 8 || x < X0 - PITCH - 10) return hillPlace(x, z) || 'The Glades';
  const i = Math.floor(gridX(x - 6)), j = Math.floor(gridZ(z - 6));
  if (i < 0 && Math.abs(z) < 12) return 'Airport Road';
  const d = district(clamp(i, -1, NX - 1), clamp(j, -1, NZ));
  // the new parts of town have names of their own
  if (d !== 'H' && d !== 'O' && d !== 'I' && j < OLD_ROW - 3) return 'Marlin Point';
  if (j >= OLD_ROW + OLD_ROWS + 3 && d !== 'H' && d !== 'O') return 'Harborside';
  if (d !== 'H' && d !== 'O' && d !== 'I' && j < OLD_ROW) return 'Crystal Point';
  if (d !== 'H' && d !== 'O' && d !== 'I' && j >= OLD_ROW + OLD_ROWS) return 'Key Grove';
  if ((d === 'R' || d === 'M' || d === 'I') && j <= 10) return d === 'R' ? 'North Shore' : d === 'I' ? 'Harbor Yards' : 'Bayfront';
  if (j >= 19 && d !== 'H') return d === 'D' ? 'Midtown' : d === 'I' ? 'Harbor Yards' : 'South Point';
  return DNAMES[d];
}

const HOTEL_NAMES = AWAY ? ['Hotel Marea', 'Casa Blanca', 'El Faro', 'La Terraza', 'Hotel Alba', 'Mar y Luz', 'Costa Serena', 'Villa Azzurra', 'El Mirador', 'Hotel Olivia', 'Las Olas', 'Gran Hotel', 'La Perla', 'Hotel Celeste', 'Buena Vista', 'La Sirena', 'Hotel Dorado', 'Puerta del Mar'] : ['Hotel Paloma', 'The Seaglass', 'Coral Sands', 'Moonwave', 'Starlite', 'Hotel Azul', 'Sol y Mar', 'Hotel Lumen', 'The Pearl',
  'Bahia Rosa', 'Neptune Arms', 'Casa Brisa', 'Hotel Marisol', 'Sunburst', 'The Lagoon', 'Aqua Vista', 'Hotel Orquidea', 'Palm Royale'];
const NEON = ['#ff3d9a', '#3df2ff', '#b65cff', '#ffe14d', '#4dff88', '#ff7a3d', '#6d8bff', '#ff4d6d'];
const DECO_WALLS = AWAY ? ['#fdfbf4', '#f6e7c8', '#e9b189', '#fffdf6', '#c9dfee', '#f3d38c', '#ffffff', '#dfa58c'] : ['#f7b9c8', '#a9e5d0', '#a9d5f3', '#fff0a8', '#dac8f3', '#ffd2aa', '#f5f2ea', '#bdf0e6'];
const STUCCO = AWAY ? ['#fbf6ea', '#f3dfb8', '#ffffff', '#e8c39a', '#f7efe0', '#d9a07c', '#fbf8f1'] : ['#eadcc2', '#e3b892', '#f0eee6', '#bfdac9', '#f3d8b6', '#d8c3a5', '#f1e1c9'];

const STATION_ROW = Math.round((-Z0) / PITCH), STATION_SKIP = 161;
const REG = 252; // metres per drawing square (three blocks)
const DEALERS = [[66, -68], [100, 212], [152, -380], [-268, 44], [65, 741], [-19, -741]]; // the houses with a car dealer downstairs
const JEWELLERS = AWAY ? [] : [[40, -236], [205, 354]]; // the houses with a jeweller downstairs (only in Palmera Bay)
const GUN_BLOCKS = AWAY ? ['7,1', '6,5', '4,9', '7,13', '2,16', '6,20', '2,24', '6,29'] : ['7,15', '5,12', '2,15', '6,17', '1,14', '6,7', '4,21', '3,19', '5,3', '4,26', '3,0', '3,29']; // where the gun shops are (block column, row)
const DEALER_BLOCKS = ['7,3', '7,10', '5,14', '7,18', '7,25']; // the same for the car dealers of Santa Marea
const INSTANCED = ['lamp', 'bench', 'bin', 'hydrant', 'signal', 'cafe', 'lounger', 'tree', 'palm0', 'palm1', 'palm2', 'palm3'];

// things that stand on something: everything put in while a place is set (geo.js) goes there, and
// everything else is lifted to the ground
const UPV = new THREE.Vector3(0, 1, 0);
class Standing extends P.Instancer {
  add(x, y, z, rotY = 0, scale = 1, color) {
    const [wx, wz, dy, rot] = lifted(x, z);
    return super.add(wx, y + dy, wz, rotY + rot, scale, color);
  }
}
const standing = (fix) => {
  const list = [];
  list.push = (...a) => Array.prototype.push.apply(list, a.map(fix));
  return list;
};
const seat = (b) => {
  const [x, z, dy, rot] = lifted(b.x, b.z);
  return Object.assign(b, { x, z, y: b.y + dy, rot: b.rot + rot });
};

export class City {
  constructor(scene, quality) {
    this.scene = scene;
    this.q = quality;
    this.boxes = [];
    this.grid = new Map();
    this.circles = [];
    this.cgrid = new Map();
    this.props = []; // street furniture that can fall over
    this.regions = new Map();
    this.buckets = new Map();
    this.palmVariants = quality.low ? 2 : 4; // each variant is two more meshes in every square
    this.at(0, 0);
    this.footprints = standing(([x0, z0, x1, z1, h]) => {
      const X = placeNow(), dy = lifted((x0 + x1) / 2, (z0 + z1) / 2)[2];
      if (!X || !X.rot) return [x0, z0, x1, z1, h + dy];
      const R = turned(X, x0, z0, x1, z1);
      return [R.x0, R.z0, R.x1, R.z1, h + dy, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => toWorld(X, x, z))];
    });
    this.neonSigns = [];
    this.facades = new Facades(quality); // the real windows near you
    this.lights = []; // street lights (for light pools)
    this.signals = []; // traffic signal heads
    this.benches = standing(seat); // seats people can use
    this.towels = standing(seat);
    this.parking = standing((p) => { const [x, z, , rot] = lifted(p.x, p.z); return { x, z, rot: p.rot + rot }; }); // parking spots along curbs
    this.nodes = [];
    this.zones = {};
    this.night = 0;
    this.time = 0;
    this.cuts = []; // what is built on in the block being built
    this.blds = []; // every building that can come down (destroy.js)
    this.builders = []; // more to build once the town is there: the highway, the base (each async (r) => {})
    this.mapPainters = []; // and their pictures on the minimap
  }

  // ------------------------------------------------------------------ buildings that can fall
  // Each building gets an id. Every vertex built while it is being built carries that id (geo.js
  // tag()), and the building remembers its collision boxes, rooms, doors and extra meshes, so
  // destroy.js can bring it down (and put it back).
  registerBuildings() {
    for (const name of ['building', 'tower', 'hotel', 'warehouse', 'supertall', 'arena']) {
      const fn = this[name];
      this[name] = (...a) => this.tagged(a[0], () => fn.apply(this, a));
    }
  }
  tagged(L, fn, extra = {}) {
    if (tagNow()) return fn(); // a building inside a building is the same building
    // on a slope a building stands on a level base, as high as the highest pavement outside its doors
    const own = !placeNow();
    if (own) {
      let y = -1e9;
      const e = 0.4, at = { N: [L.x0, L.z0 - e, L.x1, L.z0 - e], S: [L.x0, L.z1 + e, L.x1, L.z1 + e], W: [L.x0 - e, L.z0, L.x0 - e, L.z1], E: [L.x1 + e, L.z0, L.x1 + e, L.z1] };
      const sides = L.street && L.street.length ? L.street : ['N', 'S', 'E', 'W'];
      for (const f of sides) y = Math.max(y, range(...at[f])[1]);
      this.cuts.push([L.x0, L.z0, L.x1, L.z1]);
      place({ y });
      this.terrace(L);
    }
    const X = placeNow();
    const id = this.blds.length + 2;
    const s = { b: this.boxes.length, u: this.units.length, d: this.doors.length, f: this.footprints.length, k: this.scene.children.length, bc: this.beacons ? this.beacons.length : 0 };
    this.lastWall = null;
    const was = tag(id);
    let out;
    try {
      out = fn();
      if (X.y) this.doorSteps(this.doors.slice(s.d));
    } finally {
      tag(was);
      if (own) place(null);
    }
    const foot = this.footprints.slice(s.f);
    const B = { id, foot, boxes: this.boxes.slice(s.b), units: this.units.slice(s.u), doors: this.doors.slice(s.d), meshes: this.scene.children.slice(s.k),
      beacons: this.beacons ? [s.bc, this.beacons.length] : [0, 0], color: extra.color || this.lastWall || '#cfc6b8', y0: X.y, X: X.rot ? X : null, ...extra };
    if (foot.length) {
      B.x0 = Math.min(...foot.map((f) => f[0]));
      B.z0 = Math.min(...foot.map((f) => f[1]));
      B.x1 = Math.max(...foot.map((f) => f[2]));
      B.z1 = Math.max(...foot.map((f) => f[3]));
      B.top = Math.max(...foot.map((f) => f[4]));
    } else Object.assign(B, { x0: L.x0, z0: L.z0, x1: L.x1, z1: L.z1, top: (extra.top || 8) + X.y });
    this.blds.push(B);
    return out;
  }
  // ------------------------------------------------------------------ slopes
  // the level ground of a lot: walls down to the land where it is lower, and up to it where it is higher
  terrace(L, top = null) {
    const X = placeNow(), { x0, z0, x1, z1 } = L;
    const n = 6, side = (ax, az, bx, bz) => {
      let lo = 1e9, hi = -1e9;
      for (let k = 0; k <= n; k++) {
        const [x, z] = toWorld(X, lerp(ax, bx, k / n), lerp(az, bz, k / n)), h = ground(x, z) - X.y;
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      return [lo, hi];
    };
    const gb = this.bucket(this.hm.stone), c = col('#cfc8ba'), t = 0.25;
    const S = [['N', x1, z0, x0, z0], ['W', x0, z0, x0, z1], ['S', x0, z1, x1, z1], ['E', x1, z1, x1, z0]];
    let any = false;
    for (const [f, px, pz, qx, qz] of S) {
      const [lo, hi] = side(px, pz, qx, qz);
      if (lo < -0.02) {
        gb.wall(px, pz, qx, qz, lo - 0.4, 0.17, 0, 0.35, 0.35, 0, c);
        any = true;
      }
      if (hi > 0.05) any = true;
      if (hi > 0.3 && (L.garden || top) && !(top && f === 'S')) { // (S: the building itself)
        const y1 = hi + 0.35;
        const R = f === 'N' ? [x0, z0, x1, z0 + t] : f === 'S' ? [x0, z1 - t, x1, z1] : f === 'W' ? [x0, z0, x0 + t, z1] : [x1 - t, z0, x1, z1];
        gb.box(R[0], 0.1, R[1], R[2], y1, R[3], c, 0.35);
        this.addBox(...R, y1);
      }
    }
    if (any || X.rot) this.raise(x0, z0, x1, z1, 0.15, true);
    if (top) this.bucket(this.mats.sidewalk).flat(x0, z0, x1, z1, 0.152, 0.25);
  }
  // steps from (x, z) down to the ground, going out along (ox, oz); y = the floor up there (all in the place)
  steps(x, z, ox, oz, w, y) {
    const X = placeNow(), sx = Math.abs(oz) * w / 2, sz = Math.abs(ox) * w / 2;
    const under = (d) => {
      const [wx, wz] = toWorld(X, x + ox * d, z + oz * d);
      return groundHeight(wx, wz) - X.y;
    };
    // where the drop is: right at the door, or at the edge of the terrace in front of it
    let a = 0;
    if (y - under(0.5) < 0.22) {
      let e = 0.5;
      while (e < 10 && y - under(e) < 0.24) e += 0.1;
      if (e >= 10) return;
      a = e - 0.12;
      y = Math.min(y, under(e - 0.15));
      if (y - under(e + 0.1) < 0.24) return;
      w = Math.max(w, 2.2);
    }
    const c = col('#c9c3b7'), tread = 0.3, parts = [];
    let d = a + 0.55, h = y;
    for (let k = 0; k < 14; k++) {
      const g = Math.min(under(d), under(d - 0.2));
      parts.push([a, d, h, g]);
      if (h - under(d + 0.15) < 0.24) break;
      a = d;
      d += tread;
      h -= 0.2;
    }
    for (const [p, q, top, g] of parts) {
      const R = [Math.min(x - sx + ox * p, x + sx + ox * q, x - sx + ox * q, x + sx + ox * p), Math.min(z - sz + oz * p, z + sz + oz * q, z - sz + oz * q, z + sz + oz * p), Math.max(x - sx + ox * p, x + sx + ox * q, x - sx + ox * q, x + sx + ox * p), Math.max(z - sz + oz * p, z + sz + oz * q, z - sz + oz * q, z + sz + oz * p)];
      this.trim.box(R[0], g - 0.35, R[1], R[2], top, R[3], c);
      this.raise(...R, top);
    }
  }
  doorSteps(doors) {
    const X = placeNow();
    for (const d of doors) {
      const dx = d.x - X.x, dz = d.z - X.z;
      const x = dx * X.c - dz * X.s, z = dx * X.s + dz * X.c, ix = d.inDir[0] * X.c - d.inDir[1] * X.s, iz = d.inDir[0] * X.s + d.inDir[1] * X.c;
      this.steps(x - ix * 0.13, z - iz * 0.13, -Math.round(ix), -Math.round(iz), d.w + 0.9, d.y - X.y);
    }
  }
  // the red lights on top of a tower go out when it falls
  showBeacons(B, on) {
    const M = this.beaconMesh;
    if (!M || B.beacons[1] <= B.beacons[0]) return;
    const m4 = new THREE.Matrix4();
    for (let k = B.beacons[0]; k < B.beacons[1]; k++) {
      const [x, y, z] = this.beacons[k];
      M.setMatrixAt(k, on ? m4.makeTranslation(x, y, z) : m4.makeScale(0, 0, 0));
    }
    M.instanceMatrix.needsUpdate = true;
  }

  // Streets and lawns are only drawn where you can make them out. Seen from a hilltop or a plane the
  // rest of the town stands on this: one coarse grey-green sheet a little under the real ground.
  farGround() {
    const D = 24, W = AIRPORT.x1, nx = Math.ceil((XE - W + 6) / D), nz = Math.ceil((ZE - Z0 + 96) / D), pos = [], idx = [];
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const x = Math.min(W + i * D, XE + 6), z = Math.min(Z0 - 48 + j * D, ZE + 48);
        pos.push(x, range(x - D, z - D, x + D, z + D)[0] - 1.6, z);
        if (i < nx && j < nz) {
          const a = j * (nx + 1) + i, b = a + nx + 1;
          idx.push(a, b, b + 1, a, b + 1, a + 1);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#6c6f66', roughness: 1 }));
    m.receiveShadow = false;
    this.scene.add(m);
  }

  // ------------------------------------------------------------------ regions
  // The detailed parts of the town (trim, railings, neon, palms, lamps ...) are drawn in squares of
  // REG metres, each with its own meshes, so whatever is behind the camera, far away or outside the
  // sun's shadow box is skipped. at(x, z) picks the square that the next pieces go into; trim,
  // neonTubes, metal and inst are that square's. Walls and floors (bucket()) are few triangles in
  // many materials: they stay one mesh per material for the whole town.
  at(x, z) {
    const rx = Math.floor((x - X0) / REG), rz = Math.floor((z - Z0) / REG);
    const k = rx + ',' + rz;
    let R = this.regions.get(k);
    if (!R) {
      const inst = {};
      for (const t of INSTANCED) inst[t] = new Standing();
      R = { k, mats: new Map(), fine: new GB(true), trims: [0, 1, 2, 3].map(() => new GB(true)), mids: [0, 1, 2, 3].map(() => new GB(true)), neon: new GB(true), metal: new GB(true), inst };
      this.regions.set(k, R);
    }
    this.reg = R;
    // (the trim is most of the triangles: a mesh for each quarter of the square, so that fewer of them are
    // drawn when only a corner is in view, or in the light that casts the shadows)
    this.quarter = ((x - X0) / REG - rx >= 0.5 ? 1 : 0) + ((z - Z0) / REG - rz >= 0.5 ? 2 : 0);
    return R;
  }
  get trim() {
    return this.reg.trims[this.quarter];
  }
  // balconies, brackets and air conditioners: they are not drawn where they would be a pixel or two
  get mid() {
    return this.reg.mids[this.quarter];
  }
  // small parts (skirting, window frames, fences): only drawn when you are near
  get fine() {
    return this.reg.fine;
  }
  get neonTubes() {
    return this.reg.neon;
  }
  get metal() {
    return this.reg.metal;
  }
  get inst() {
    return this.reg.inst;
  }
  // hide the squares further than far metres from (x, z); small things (benches, bins, railings)
  // go sooner than palms and walls: each mesh may carry its own userData.far
  cull(x, z, far) {
    this.cullSmall(x, z);
    for (const R of this.regions.values()) {
      if (!R.group) continue;
      const b = R.box;
      const dx = Math.max(b.min.x - x, 0, x - b.max.x), dz = Math.max(b.min.z - z, 0, z - b.max.z);
      const d = Math.sqrt(dx * dx + dz * dz);
      R.group.visible = d < far;
      if (d >= far) continue;
      for (const m of R.group.children) {
        if (m.userData.farOf) continue; // (looked after together with the near ones)
        const own = m.userData.own;
        let e = d;
        if (own) e = Math.hypot(Math.max(own.min.x - x, 0, x - own.max.x), Math.max(own.min.z - z, 0, z - own.max.z));
        m.visible = e < Math.min(far, m.userData.far || far);
        const W = m.userData.swap; // [near material, far material, switch distance]
        if (W) m.material = d > W[2] ? W[1] : W[0];
        const N = m.userData.near; // [the full geometry, a light one, switch distance]
        if (N) m.geometry = d > N[2] ? N[1] : N[0];
        const L = m.userData.lod; // [near geometry, far geometry, switch distance]
        if (L) {
          this.splitLod(m, L, d, x, z);
          if (L.tiny) L.far.geometry = d > (this.q.low ? 180 : 260) ? L.tiny : L.low;
          m.visible = m.count > 0; // (an empty mesh still costs a draw call)
        }
      }
    }
  }
  // Signs, fountains and such are meshes of their own, all over town. Far away they are smaller than a pixel or
  // two: they go to a layer that no camera looks at. (visible belongs to destroy.js: a fallen house has no sign)
  cullSmall(x, z) {
    if (Math.abs(x - this.smallAt[0]) + Math.abs(z - this.smallAt[1]) < 12) return;
    this.smallAt = [x, z];
    for (const s of this.small) s.m.layers.mask = (s.m.position.x - x) ** 2 + (s.m.position.z - z) ** 2 < s.d2 ? 1 : 0;
  }
  findSmall() {
    this.small = [];
    this.smallAt = [1e9, 1e9];
    for (const m of this.scene.children) {
      if (!m.isMesh || m.isInstancedMesh || !m.frustumCulled || m.children.length || !m.geometry.attributes.position) continue;
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const s = m.geometry.boundingSphere, r = s.radius * Math.max(m.scale.x, m.scale.y, m.scale.z);
      // (only what stands where its position says)
      if (r > 12 || s.center.length() > 6) continue;
      this.small.push({ m, d2: Math.max(160, r * 160) ** 2 });
    }
  }
  // Palms and trees: the ones near you in full detail, and all the others in a mesh of simpler ones.
  // (m holds the near ones, L.far the others; L.all is where every one of them stands)
  splitLod(m, L, d, x, z) {
    const near = L[2];
    if (d > near ? L.none : !L.none && L.x !== undefined && Math.abs(x - L.x) + Math.abs(z - L.z) < 6) return;
    L.x = x;
    L.z = z;
    L.none = d > near;
    const A = L.all, C = L.colors, F = L.far, a = m.instanceMatrix.array, b = F.instanceMatrix.array;
    let n = 0, f = 0;
    for (let i = 0; i < A.length; i += 16) {
      const dx = A[i + 12] - x, dz = A[i + 14] - z, close = !L.none && dx * dx + dz * dz < near * near;
      const to = close ? a : b, o = (close ? n : f) * 16;
      for (let k = 0; k < 16; k++) to[o + k] = A[i + k];
      if (C) for (let k = 0; k < 3; k++) (close ? m : F).instanceColor.array[(o / 16) * 3 + k] = C[(i / 16) * 3 + k];
      if (close) n++;
      else f++;
    }
    for (const [M, k] of [[m, n], [F, f]]) {
      M.count = k;
      M.visible = k > 0;
      M.instanceMatrix.needsUpdate = true;
      if (C) M.instanceColor.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------------ collisions
  cellKey(cx, cz) {
    return cx * 1000 + cz;
  }
  addBox(x0, z0, x1, z1, h = 50, y0 = -5) {
    const X = placeNow(), dy = X ? X.y : lifted((x0 + x1) / 2, (z0 + z1) / 2)[2];
    const b = { x0, z0, x1, z1, h: h + dy, y0: y0 + dy };
    if (X && X.rot) {
      // a turned box: its own rectangle (l0, m0 .. l1, m1) in the place X, and the world rectangle round it
      Object.assign(b, { X, l0: x0, m0: z0, l1: x1, m1: z1 }, turned(X, x0, z0, x1, z1));
      ({ x0, z0, x1, z1 } = b);
    }
    this.boxes.push(b);
    for (let cx = Math.floor(x0 / 16); cx <= Math.floor(x1 / 16); cx++)
      for (let cz = Math.floor(z0 / 16); cz <= Math.floor(z1 / 16); cz++) {
        const k = this.cellKey(cx, cz);
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(b);
      }
    return b;
  }
  removeBox(b) {
    const i = this.boxes.indexOf(b);
    if (i >= 0) this.boxes.splice(i, 1);
    for (let cx = Math.floor(b.x0 / 16); cx <= Math.floor(b.x1 / 16); cx++)
      for (let cz = Math.floor(b.z0 / 16); cz <= Math.floor(b.z1 / 16); cz++) {
        const arr = this.grid.get(this.cellKey(cx, cz));
        const j = arr ? arr.indexOf(b) : -1;
        if (j >= 0) arr.splice(j, 1);
      }
  }
  raise(x0, z0, x1, z1, y, cut = false) {
    const X = placeNow(), dy = X ? X.y : lifted((x0 + x1) / 2, (z0 + z1) / 2)[2];
    raiseGround(x0, z0, x1, z1, y + dy, cut, X && X.rot ? X : null);
  }
  addCircle(x, z, r, h = 3) {
    const [wx, wz, dy] = lifted(x, z);
    const c = { x: wx, z: wz, r, h: h + dy };
    this.circles.push(c);
    this.cellCircle(c, true);
    return c;
  }
  // put a circle in (or take it out of) the collision grid
  cellCircle(c, on) {
    const k = this.cellKey(Math.floor(c.x / 16), Math.floor(c.z / 16));
    if (!this.cgrid.has(k)) this.cgrid.set(k, []);
    const arr = this.cgrid.get(k), j = arr.indexOf(c);
    if (on && j < 0) arr.push(c);
    else if (!on && j >= 0) arr.splice(j, 1);
  }
  // street furniture that can be knocked over (lamps, traffic lights, hydrants, bins)
  streetProp(kind, x, y, z, rot, r, h, extra) {
    const it = this.inst[kind].add(x, y, z, rot);
    const c = r ? this.addCircle(x, z, r, h) : null;
    [x, y, z, rot] = [it.x, it.y, it.z, it.rotY];
    const prop = Object.assign({ kind, it, c, x, y, z, rot, down: false }, extra);
    if (c) c.prop = prop;
    this.props.push(prop);
    return prop;
  }
  lamp(x, y, z, rot, collide = true, pool = [x + Math.cos(rot) * 1.95, z - Math.sin(rot) * 1.95]) {
    this.lights.push(pool);
    return this.streetProp('lamp', x, y, z, rot, collide ? 0.18 : 0, 8, { light: this.lights.length - 1 });
  }
  // put a mesh in the world: on the ground, or in the place that is being built
  put(m) {
    const [x, z, dy, rot] = lifted(m.position.x, m.position.z);
    m.position.set(x, m.position.y + dy, z);
    if (rot) m.rotateOnWorldAxis(UPV, rot);
    this.scene.add(m);
    return m;
  }
  near(x, z, r, out, grid) {
    out.length = 0;
    const seen = out;
    for (let cx = Math.floor((x - r) / 16); cx <= Math.floor((x + r) / 16); cx++)
      for (let cz = Math.floor((z - r) / 16); cz <= Math.floor((z + r) / 16); cz++) {
        const arr = grid.get(this.cellKey(cx, cz));
        if (arr) for (const b of arr) if (!seen.includes(b)) seen.push(b);
      }
    return out;
  }
  // push a circle (x,z,r) at height y out of buildings and props; returns the corrected position
  // ram: {v, fx, fz} when a car drives into things: street furniture it is fast enough to knock over gives way
  collide(pos, r, y = 0, hit, ram = null) {
    const boxes = this.near(pos.x, pos.z, r + 1, this._tmpB || (this._tmpB = []), this.grid);
    let any = false;
    for (const b of boxes) {
      if (b.off || y > b.h || y + 1.6 < b.y0) continue;
      if (b.X) {
        any = this.pushTurned(b, pos, r, hit) || any;
        continue;
      }
      const cx = clamp(pos.x, b.x0, b.x1), cz = clamp(pos.z, b.z0, b.z1);
      let dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      any = true;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        pos.x = cx + (dx / d) * r;
        pos.z = cz + (dz / d) * r;
        if (hit) hit.set(dx / d, 0, dz / d);
      } else {
        // centre inside the box: leave by the nearest side
        const opts = [[pos.x - b.x0, -1, 0], [b.x1 - pos.x, 1, 0], [pos.z - b.z0, 0, -1], [b.z1 - pos.z, 0, 1]];
        opts.sort((a, c) => a[0] - c[0]);
        const [, nx, nz] = opts[0];
        if (nx) pos.x = nx < 0 ? b.x0 - r : b.x1 + r;
        else pos.z = nz < 0 ? b.z0 - r : b.z1 + r;
        if (hit) hit.set(nx, 0, nz);
      }
    }
    const circ = this.near(pos.x, pos.z, r + 1, this._tmpC || (this._tmpC = []), this.cgrid);
    for (const c of circ) {
      if (y > c.h) continue;
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const rr = r + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 < 1e-8) continue;
      if (ram && c.prop && this.onRam && this.onRam(c.prop, ram, pos)) {
        this.rammed = (this.rammed || 0) + 1;
        continue;
      }
      const d = Math.sqrt(d2);
      pos.x = c.x + (dx / d) * rr;
      pos.z = c.z + (dz / d) * rr;
      any = true;
      if (hit) hit.set(dx / d, 0, dz / d);
    }
    return any;
  }
  // the same for a turned box
  pushTurned(b, pos, r, hit) {
    const X = b.X, wx = pos.x - X.x, wz = pos.z - X.z;
    let x = wx * X.c - wz * X.s, z = wx * X.s + wz * X.c;
    const cx = clamp(x, b.l0, b.l1), cz = clamp(z, b.m0, b.m1), dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) return false;
    let nx, nz;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      nx = dx / d;
      nz = dz / d;
      x = cx + nx * r;
      z = cz + nz * r;
    } else {
      const a = x - b.l0, c = b.l1 - x, e = z - b.m0, f = b.m1 - z, m = Math.min(a, c, e, f);
      nx = m === a ? -1 : m === c ? 1 : 0;
      nz = nx ? 0 : m === e ? -1 : 1;
      if (nx) x = nx < 0 ? b.l0 - r : b.l1 + r;
      else z = nz < 0 ? b.m0 - r : b.m1 + r;
    }
    pos.x = X.x + x * X.c + z * X.s;
    pos.z = X.z - x * X.s + z * X.c;
    if (hit) hit.set(nx * X.c + nz * X.s, 0, -nx * X.s + nz * X.c);
    return true;
  }
  // distance along a ray (origin o, unit dir d) to the first building, up to max
  raycast(o, d, max) {
    let best = max;
    const steps = Math.ceil(max / 8);
    const seen = new Set();
    for (let s = 0; s <= steps; s++) {
      const x = o.x + d.x * s * 8, z = o.z + d.z * s * 8;
      const arr = this.grid.get(this.cellKey(Math.floor(x / 16), Math.floor(z / 16)));
      if (!arr) continue;
      for (const b of arr) {
        if (seen.has(b) || b.off || b.noCam) continue;
        seen.add(b);
        let t0 = 0, t1 = best;
        const X = b.X;
        let ax;
        if (X) {
          const wx = o.x - X.x, wz = o.z - X.z;
          ax = [[wx * X.c - wz * X.s, d.x * X.c - d.z * X.s, b.l0, b.l1], [o.y, d.y, b.y0, b.h], [wx * X.s + wz * X.c, d.x * X.s + d.z * X.c, b.m0, b.m1]];
        } else ax = [[o.x, d.x, b.x0, b.x1], [o.y, d.y, b.y0, b.h], [o.z, d.z, b.z0, b.z1]];
        let ok = true;
        for (const [oo, dd, lo, hi] of ax) {
          if (Math.abs(dd) < 1e-9) {
            if (oo < lo || oo > hi) { ok = false; break; }
          } else {
            let ta = (lo - oo) / dd, tb = (hi - oo) / dd;
            if (ta > tb) [ta, tb] = [tb, ta];
            t0 = Math.max(t0, ta);
            t1 = Math.min(t1, tb);
            if (t0 > t1) { ok = false; break; }
          }
        }
        if (ok && t0 < best) best = t0;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ materials
  makeMaterials() {
    const M = (this.mats = {});
    const a = T.asphalt();
    M.asphalt = new THREE.MeshStandardMaterial({ map: a.map, normalMap: a.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.93 });
    const c = T.concrete(4, 21);
    M.sidewalk = new THREE.MeshStandardMaterial({ map: c.map, normalMap: c.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.86 });
    const s = T.sand();
    M.sand = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normal, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.97, vertexColors: true });
    const g = T.grass();
    M.grass = new THREE.MeshStandardMaterial({ map: g.map, normalMap: g.normal, roughness: 0.95 });
    const r = T.roofGravel();
    M.roof = new THREE.MeshStandardMaterial({ map: r.map, normalMap: r.normal, roughness: 0.95, color: 0xc8c4bc });
    M.trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, envMapIntensity: 0.6 });
    M.metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66, metalness: 0.4 });
    M.foliage = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    M.marking = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    M.neonTube = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    M.lens = new THREE.MeshBasicMaterial({ color: 0xfff0d0, toneMapped: false });
    M.signal = new THREE.MeshBasicMaterial({ toneMapped: false });
    M.pool = new THREE.MeshBasicMaterial({ map: T.radial('rgba(255,214,150,1)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false });
    M.pool.polygonOffset = true;
    M.pool.polygonOffsetFactor = -4;
    M.beacon = new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false });
    M.pool2 = M.pool;
    M.wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    M.pool3 = new THREE.MeshStandardMaterial({ color: 0x3fc6e6, roughness: 0.05, metalness: 0.1, emissive: 0x0a3d4d, envMapIntensity: 1.2 });

    const mk = (o, family) => {
      const t = T.facade(o);
      const glass = o.style === 'glass';
      const m = new THREE.MeshStandardMaterial({
        map: t.map, emissiveMap: t.emissive, roughnessMap: t.rough, bumpMap: this.q.low ? null : t.rough, bumpScale: 2.2, roughness: 1, metalness: glass ? 0.75 : 0.02,
        emissive: 0xffffff, emissiveIntensity: 0, envMapIntensity: glass ? 1.1 : 0.7,
      });
      m.userData = { texW: o.texW, texH: o.texH, family, wall: o.wall || o.glass, no: o.seed, cells: t.cells, look: o };
      if (o.style !== 'shed') this.facades.cut(m);
      return m;
    };
    this.fac = { deco: [], stucco: [], office: [], glass: [] }; // (the pictures of walls)
    let seed = 100;
    DECO_WALLS.forEach((w) => this.fac.deco.push(mk({ wall: w, frame: '#fbfaf6', glass: '#3a5d70', seed: seed++, winW: 0.62, winH: 0.5, texW: 25.6, texH: 26.4, lit: 0.42 }, 'deco')));
    STUCCO.forEach((w, k) =>
      this.fac.stucco.push(mk({ wall: w, frame: k % 2 ? '#f6f3ec' : '#e2d6c2', glass: '#33495a', seed: seed++, winW: 0.42, winH: 0.58, shutters: k % 3 === 0, shutterColor: (AWAY ? ['#2f6fb0', '#1f5f9b', '#3a86b8'] : ['#5d8f7a', '#3f6b8f', '#8f5d4a'])[k % 3], balcony: k % 3 === 1, texW: 25.6, texH: 25.6, lit: 0.35, warm: 0.9 }, 'stucco')),
    );
    [
      { wall: '#c9c5bc', frame: '#6d7075', glass: '#2b3d4c' },
      { wall: '#b67a5e', frame: '#ece6dc', glass: '#2e3b45' },
      { wall: '#d9d4ca', frame: '#8c959d', glass: '#3a4f60' },
      { wall: '#a8a49c', frame: '#ddd8cf', glass: '#283642' },
    ].forEach((o) => this.fac.office.push(mk({ ...o, seed: seed++, winW: 0.7, winH: 0.62, sill: false, texW: 20.8, texH: 28.8, lit: 0.5, warm: 0.45 }, 'office')));
    [
      { glass: '#3a6688', frame: '#c9d3db' },
      { glass: '#2f6d6e', frame: '#a9baba' },
      { glass: '#6c5c48', frame: '#3b3530' },
      { glass: '#7f909e', frame: '#e5e9ec' },
      { glass: '#30475e', frame: '#d9dfe5' },
    ].forEach((o) => this.fac.glass.push(mk({ ...o, style: 'glass', seed: seed++, texW: 12.8, texH: 30.4, lit: 0.55, warm: 0.3 }, 'glass')));
    // brick walk-ups, precast panel towers and their coloured podiums
    this.fac.brick = [];
    this.fac.panel = [];
    this.fac.podium = [];
    [
      { wall: '#a4513a', frame: '#2a2a28', stone: '#e6dccb' },
      { wall: '#7d4a35', frame: '#f1ede4', stone: '#d9cfbd' },
      { wall: '#e3a7a0', frame: '#ffffff', stone: '#fbf3ea', mortar: 'rgba(255,245,240,0.6)' },
      { wall: '#cbb38a', frame: '#2f4a3a', stone: '#efe6d4' },
    ].forEach((o) => this.fac.brick.push(mk({ ...o, style: 'brick', glass: '#2e4150', seed: seed++, winW: 0.4, winH: 0.56, texW: 25.6, texH: 25.6, lit: 0.4, warm: 0.85 }, 'brick')));
    ['#b9c9a8', '#cfe0d2', '#efe6cc', '#d9dde0'].forEach((w) =>
      this.fac.panel.push(mk({ wall: w, style: 'panel', frame: '#f8f8f4', glass: '#3a5566', seed: seed++, texW: 25.6, texH: 25.6, lit: 0.4, warm: 0.7 }, 'panel')),
    );
    ['#e6a39a', '#d98c6a', '#e7b7c8'].forEach((w) =>
      this.fac.podium.push(mk({ wall: w, frame: '#fbfaf6', glass: '#33495a', seed: seed++, winW: 0.3, winH: 0.42, texW: 25.6, texH: 25.6, lit: 0.3, warm: 0.8 }, 'podium')),
    );
    this.fac.shed = ['#c9ccc8', '#8fa6b5', '#d6c7a1', '#b8846a'].map((w) =>
      mk({ wall: w, style: 'shed', frame: '#e8e8e4', glass: '#3a4d5a', seed: seed++, texW: 25.6, texH: 25.6, lit: 0.3, warm: 0.2 }, 'shed'),
    );
    for (const m of [...this.fac.brick, ...this.fac.panel, ...this.fac.podium]) m.userData.wall = m.userData.wall || '#e6a39a';
    this.fac.podium.forEach((m, k) => (m.userData.wall = ['#e6a39a', '#d98c6a', '#e7b7c8'][k]));
    const near = this.q.low ? 0 : 0.35;
    T.varied(M.asphalt, { macro: 0.55, detail: near });
    T.varied(M.sidewalk, { macro: 0.35, detail: 0, big: 0.21 });
    T.varied(M.grass, { macro: 0.6, detail: near });
    T.varied(M.sand, { macro: 0.4, detail: 0 });
    for (const m of [M.asphalt, M.sidewalk, M.marking]) wetGround(m); // (puddles.js)
    for (const m of [M.asphalt, M.sidewalk, M.grass, M.marking]) m.userData.region = m.userData.noShadow = true;
    M.marking.userData.far = this.q.low ? 240 : 400;
    this.allFacades = [...this.fac.deco, ...this.fac.stucco, ...this.fac.office, ...this.fac.glass, ...this.fac.brick, ...this.fac.panel, ...this.fac.podium, ...this.fac.shed];
    Hs.houseMaterials(this);
  }

  bucket(mat) {
    const B = mat.userData.region ? this.reg.mats : this.buckets;
    if (!B.has(mat)) B.set(mat, new GB(!!mat.vertexColors));
    return B.get(mat);
  }

  // ------------------------------------------------------------------ buildings
  // walls of a prism with a facade material (skip: the sides whose ground floor houses.js builds)
  prism(x0, z0, x1, z1, y0, y1, mat, { shopTop = 4.6, r, uo = 0, skip = null, fixedU = false } = {}) {
    const gb = this.bucket(mat);
    const { texW, texH } = mat.userData, real = mat.userData.family !== 'shed';
    if (!this.lastWall) this.lastWall = mat.userData.wall;
    const sides = [
      ['N', x1, z0, x0, z0],
      ['W', x0, z0, x0, z1],
      ['S', x0, z1, x1, z1],
      ['E', x1, z1, x1, z0],
    ];
    for (const [f, px, pz, qx, qz] of sides) {
      const u0 = uo + (r && !fixedU ? r.int(0, 7) / 8 : 0);
      if (skip && skip.includes(f)) {
        // the ground floor of this side is built by houses.js (shop fronts, entrances)
        if (y1 > shopTop + 0.01) {
          if (real) this.facades.wall(gb, mat, px, pz, qx, qz, shopTop, y1, u0);
          else gb.wall(px, pz, qx, qz, shopTop, y1, u0, 1 / texW, 1 / texH, 0);
        }
      } else if (real) {
        if (y0 < shopTop - 1 && y1 > shopTop + 1) {
          this.facades.wall(gb, mat, px, pz, qx, qz, shopTop, y1, u0);
          this.facades.wall(gb, mat, px, pz, qx, qz, y0, shopTop, u0, 7);
        } else this.facades.wall(gb, mat, px, pz, qx, qz, y0, y1, u0);
      } else {
        gb.wall(px, pz, qx, qz, y0, y1, u0, 1 / texW, 1 / texH, (y0 - shopTop) / texH);
      }
    }
  }
  roofTop(x0, z0, x1, z1, y, trimCol, r, extras = true) {
    this.bucket(this.mats.roof).flat(x0, z0, x1, z1, y, 0.25);
    const t = 0.3, h = 0.9, c = col(trimCol);
    this.trim.box(x0, y, z0, x1, y + h, z0 + t, c);
    this.trim.box(x0, y, z1 - t, x1, y + h, z1, c);
    this.trim.box(x0, y, z0 + t, x0 + t, y + h, z1 - t, c);
    this.trim.box(x1 - t, y, z0 + t, x1, y + h, z1 - t, c);
    if (!extras || !r) return;
    const w = x1 - x0, d = z1 - z0;
    const n = r.int(1, 4);
    for (let k = 0; k < n; k++) {
      const sx = r.range(1.2, 2.6), sz = r.range(1.2, 2.2), sh = r.range(0.8, 1.6);
      const cx = r.range(x0 + 2, x1 - 2 - sx), cz = r.range(z0 + 2, z1 - 2 - sz);
      if (w < 6 || d < 6) break;
      const c = col('#a7aaad', 0.1, r), M = new THREE.Matrix4().makeTranslation(cx + sx / 2, y, cz + sz / 2);
      // (from far away only the plain box inside it is seen)
      this.trim.box(cx + 0.08, y, cz + 0.08, cx + sx - 0.08, y + sh - 0.06, cz + sz - 0.08, c);
      Kb.ac(this.mid, { at: [0, 0, 0], size: [sx, sh, sz], c, M });
      if (k) Kb.add(this.mid, 'silLong', { M, at: [sx / 2 + 0.25, 0.4, 0], from: 'c', rot: [0, 0, 0], size: [1.3, 0.16, 0.16], light: true, cols: ['#8d969c'] });
    }
    if (r() < 0.3 && w > 8) {
      // water tank on legs
      const cx = r.range(x0 + 3, x1 - 3), cz = r.range(z0 + 3, z1 - 3);
      Kb.waterTower(this.trim, 0, 0, 0, 5.6, '#8a7a66', new THREE.Matrix4().makeTranslation(cx, y, cz));
    }
  }

  // a regular building on a lot; street = sides that face a street
  building(L, kind, r) {
    const { x0, z0, x1, z1 } = L;
    const street = L.street;
    // the newer kinds of building (houses.js): family houses, brick walk-ups and panel blocks
    const w = x1 - x0, d = z1 - z0;
    if (kind === 'R' && street.length && w > 8.5 && d > 13 && r() < 0.88) return Hs.house(this, L, r);
    if ((kind === 'M' || kind === 'D') && street.length) {
      const roll = r();
      if (roll < 0.3) return Hs.walkup(this, L, r);
      if (roll < 0.5 && Math.min(w, d) >= 12) return Hs.panelBlock(this, L, r);
    }
    if (kind === 'O' && r() < 0.25 && Math.min(w, d) >= 12) return Hs.panelBlock(this, L, r, { enter: false });
    let floors, fh, mat, shops = null;
    const base = 0.15;
    if (kind === 'R') {
      floors = r.int(2, 4);
      fh = 3.2;
      mat = r.pick(this.fac.stucco);
      if (r() < 0.25) shops = street;
    } else if (kind === 'M') {
      floors = r.int(3, 8);
      fh = 3.3;
      mat = r() < 0.65 ? r.pick(this.fac.stucco) : r.pick(this.fac.office);
      shops = street;
    } else if (kind === 'V') {
      // a village shop up in the hills
      floors = r.int(0, 2);
      fh = 3.2;
      mat = r.pick(this.fac.stucco);
      shops = street;
    } else if (kind === 'O') {
      floors = r.int(3, 9);
      fh = 3.3;
      mat = r() < 0.5 ? r.pick(this.fac.stucco) : r.pick(this.fac.office);
      shops = r() < 0.5 ? street : null;
    } else {
      floors = r.int(4, 7);
      fh = 3.3;
      mat = r.pick(this.fac.office);
      shops = street;
    }
    const shopTop = shops ? 4.6 : base;
    const top = (shops ? shopTop : base) + floors * fh;
    // every shop is a real one that you can walk into, whichever street it faces
    const enter = shops && street.length > 0;
    if (!enter) shops = null;
    this.prism(x0, z0, x1, z1, base, top, mat, { shopTop, r, skip: shops });
    const band = enter ? Hs.shopsOnFront(this, L, r, { shopTop, lobby: kind !== 'V' && r() < 0.4, guns: kind !== 'V' && this.gunShopHere(L), sides: street }) : null;
    const wallTone = mat.userData.family === 'office' ? '#bdb8ae' : '#e8e2d6';
    this.roofTop(x0, z0, x1, z1, top, wallTone, r);
    if (shops) {
      // cornice above the shops and some awnings
      for (const f of shops) this.cornice(L, f, shopTop, r);
    }
    if (kind === 'R' || ((kind === 'M' || kind === 'V') && r() < 0.5)) this.balconies(L, street, shops ? shopTop : base, top, fh, r, mat.userData.texW / 8);
    if (band) Hs.finishBand(this, band.F, band.units, shopTop - 0.4, top + 1);
    else this.addBox(x0, z0, x1, z1, top + 1);
    this.footprints.push([x0, z0, x1, z1, top]);
    return top;
  }

  dealerHere(L) {
    if (AWAY) {
      const k = Math.floor(gridX((L.x0 + L.x1) / 2)) + ',' + Math.floor(gridZ((L.z0 + L.z1) / 2));
      this.dealerBlocks = this.dealerBlocks || new Set();
      if (!DEALER_BLOCKS.includes(k) || this.dealerBlocks.has(k)) return false;
      this.dealerBlocks.add(k);
      return true;
    }
    return DEALERS.some(([x, z]) => x > L.x0 && x < L.x1 && z > L.z0 && z < L.z1);
  }
  // the two jewellers: which of them (0 or 1) has its shop in this house, or -1
  jewellerHere(L) {
    return JEWELLERS.findIndex(([x, z]) => x > L.x0 && x < L.x1 && z > L.z0 && z < L.z1);
  }
  // a few gun shops around town: one in each of these blocks, in the first row of shops built there
  gunShopHere(L) {
    const k = Math.floor(gridX((L.x0 + L.x1) / 2)) + ',' + Math.floor(gridZ((L.z0 + L.z1) / 2));
    this.gunBlocks = this.gunBlocks || new Set();
    if (!GUN_BLOCKS.includes(k) || this.gunBlocks.has(k)) return false;
    this.gunBlocks.add(k);
    return true;
  }

  cornice(L, f, y, r, color = '#efe9dd') {
    const { x0, z0, x1, z1 } = L;
    const d = 0.35, c = col(color);
    if (f === 'N') this.trim.box(x0 - 0.1, y, z0 - d, x1 + 0.1, y + 0.4, z0, c);
    if (f === 'S') this.trim.box(x0 - 0.1, y, z1, x1 + 0.1, y + 0.4, z1 + d, c);
    if (f === 'W') this.trim.box(x0 - d, y, z0 - 0.1, x0, y + 0.4, z1 + 0.1, c);
    if (f === 'E') this.trim.box(x1, y, z0 - 0.1, x1 + d, y + 0.4, z1 + 0.1, c);
    if (r() < 0.55) {
      const ac = col(r.pick(['#1f6f8a', '#b5281e', '#2e7d32', '#f2a93b', '#5b3a8e', '#e5e0d5', '#cf4a6d', '#1d3557']));
      const len = f === 'N' || f === 'S' ? x1 - x0 : z1 - z0;
      const n = Math.max(1, Math.floor(len / 7.5));
      for (let k = 0; k < n; k++) {
        if (r() < 0.3) continue;
        const a = (len / n) * k + 0.8, b = (len / n) * (k + 1) - 0.8;
        const yy = y - 1.05, dep = 1.3;
        // stripes side by side, every other one cream, leaning out from the wall
        const M = new THREE.Matrix4().makeRotationY({ S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 }[f]);
        const u = (a + b) / 2, m = Math.max(3, Math.round((b - a) / (this.q.low ? 2 : 1.3)) | 1), w = (b - a) / m;
        M.setPosition(f === 'E' ? x1 : f === 'W' ? x0 : x0 + u, yy + 0.3, f === 'S' ? z1 : f === 'N' ? z0 : z0 + u);
        for (let i = 0; i < m; i++) Kb.awning(this.trim, (i + 0.5) * w - (b - a) / 2, 0, w, dep, i % 2 ? '#f6efe0' : ac, M);
      }
    }
  }

  // (bay: how wide the squares of wall with a window in them are in the picture)
  balconies(L, street, y0, top, fh, r, bay = 3.2) {
    const { x0, z0, x1, z1 } = L;
    const c = col(r.pick(['#f4f1ea', '#d9d2c4', '#6f7a80', '#ffffff']));
    for (const f of street) {
      const len = f === 'N' || f === 'S' ? x1 - x0 : z1 - z0;
      const bays = Math.floor(len / 3.2), nb = Math.max(1, Math.round(len / bay)), bw = len / nb;
      for (let fl = 1; fl < Math.round((top - y0) / fh); fl++) {
        const y = y0 + fl * fh;
        for (let b = 1; b < bays; b += 2) {
          if (r() < 0.25) continue;
          if (b >= nb) continue;
          // in front of a window (the walls run from left to right seen from outside)
          const wide = Math.min(2.6, bw - 0.3), at = f === 'S' || f === 'W' ? (b + 0.5) * bw : len - (b + 0.5) * bw, a = at - wide / 2, e = a + wide, d = 1.0;
          // a slab, a wall in front and at both ends, and a handrail on top
          const put = (p, q0, q, r0, y0, y1) => {
            // (p..q along the wall, q0..r0 out from it)
            if (f === 'N') this.mid.box(x0 + p, y0, z0 - r0, x0 + q, y1, z0 - q0, c, 0.5, { bottom: true });
            else if (f === 'S') this.mid.box(x0 + p, y0, z1 + q0, x0 + q, y1, z1 + r0, c, 0.5, { bottom: true });
            else if (f === 'W') this.mid.box(x0 - r0, y0, z0 + p, x0 - q0, y1, z0 + q, c, 0.5, { bottom: true });
            else this.mid.box(x1 + q0, y0, z0 + p, x1 + r0, y1, z0 + q, c, 0.5, { bottom: true });
          };
          put(a, 0, e, d, y - 0.12, y + 0.05);
          put(a, d - 0.06, e, d, y + 0.05, y + 0.95);
          for (const p of [a, e - 0.06]) put(p, 0, p + 0.06, d - 0.06, y + 0.05, y + 0.95);
          put(a - 0.03, d - 0.1, e + 0.03, d + 0.03, y + 0.95, y + 1.02);
        }
      }
    }
  }

  tower(L, r) {
    let { x0, z0, x1, z1 } = L;
    const floors = r.int(10, 36);
    const glass = r() < 0.65;
    const mat = glass ? r.pick(this.fac.glass) : r.pick(this.fac.office);
    const fh = glass ? 3.8 : 3.6;
    const shopTop = 5.2, base = 0.15;
    const podium = floors > 14 ? 3 : 0;
    let y = shopTop;
    // lobby: glass shop front on all street sides, the entrance on the side nearest a street
    const bi = Math.floor(gridX((x0 + x1) / 2)), bj = Math.floor(gridZ((z0 + z1) / 2));
    const dist = { N: z0 - roadZ(bj), S: roadZ(bj + 1) - z1, W: x0 - roadX(bi), E: roadX(bi + 1) - x1 };
    const side = Object.keys(dist).sort((a, b) => dist[a] - dist[b])[0];
    this.prism(x0, z0, x1, z1, base, shopTop, mat, { shopTop, r, skip: ['N', 'S', 'E', 'W'] });
    const band = Hs.officeLobby(this, { x0, z0, x1, z1 }, r, side, shopTop);
    this.trim.box(x0 - 0.5, shopTop, z0 - 0.5, x1 + 0.5, shopTop + 0.5, z1 + 0.5, col('#d8d4cc'));
    const tiers = [];
    if (podium) {
      const pm = r.pick(this.fac.office);
      const yt = y + podium * 3.6;
      this.prism(x0, z0, x1, z1, y, yt, pm, { r });
      this.roofTop(x0, z0, x1, z1, yt, '#cfcac0', r, false);
      y = yt;
      const ins = r.range(2.5, 4.5);
      x0 += ins; z0 += ins; x1 -= ins; z1 -= ins;
    }
    let remaining = floors - podium;
    const split = remaining > 22 && r() < 0.6 ? Math.floor(remaining * r.range(0.65, 0.8)) : remaining;
    tiers.push(split);
    if (split < remaining) tiers.push(remaining - split);
    for (let t = 0; t < tiers.length; t++) {
      const yt = y + tiers[t] * fh;
      this.prism(x0, z0, x1, z1, y, yt, mat, { r });
      y = yt;
      if (t < tiers.length - 1) {
        this.roofTop(x0, z0, x1, z1, y, '#cfd3d6', r, false);
        const ins = r.range(2, 3.5);
        x0 += ins; z0 += ins; x1 -= ins; z1 -= ins;
      }
    }
    // crown
    this.trim.box(x0 - 0.2, y, z0 - 0.2, x1 + 0.2, y + 1.6, z1 + 0.2, col(glass ? '#dfe5ea' : '#cbc6bd'));
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    this.trim.box(cx - 2.5, y, cz - 2.5, cx + 2.5, y + 3.5, cz + 2.5, col('#9da3a8'));
    let peak = y + 3.5;
    if (r() < 0.45) {
      const sh = r.range(8, 22);
      this.trim.box(cx - 0.25, peak, cz - 0.25, cx + 0.25, peak + sh, cz + 0.25, col('#c0c4c8'));
      peak += sh;
    }
    if (r() < 0.5) {
      // glowing crown band at night
      const nc = col(r.pick(['#ffffff', '#9fe6ff', '#ffd27a', '#ff6fb0', '#6dffb5']));
      this.neonTubes.box(x0 - 0.25, y + 1.1, z0 - 0.25, x1 + 0.25, y + 1.3, z1 + 0.25, nc);
    }
    this.beacons.push([cx, peak + 0.4, cz]);
    Hs.finishBand(this, band.F, band.units, shopTop - 0.5, y + 4);
    this.footprints.push([L.x0, L.z0, L.x1, L.z1, y]);
  }

  // walls round a polygon (n sides, the first corner at angle rot): round and octagonal towers
  shaft(cx, cz, rad, n, rot, y0, y1, mat, v0 = 0) {
    const gb = this.bucket(mat);
    const { texW, texH } = mat.userData;
    const P = (k) => {
      const a = rot + (k / n) * Math.PI * 2;
      return [cx + Math.cos(a) * rad, cz + Math.sin(a) * rad];
    };
    let u = 0;
    for (let k = 0; k < n; k++) {
      const p = P(k + 1), q = P(k);
      gb.wall(p[0], p[1], q[0], q[1], y0, y1, u, 1 / texW, 1 / texH, v0);
      u += Math.hypot(p[0] - q[0], p[1] - q[1]) / texW;
    }
    if (!this.lastWall) this.lastWall = mat.userData.wall;
  }
  // a flat polygon (a roof, a floor) and a rim round it
  polyCap(cx, cz, rad, n, rot, y, gb, c = null) {
    const P = (k) => {
      const a = rot + (k / n) * Math.PI * 2;
      return [cx + Math.cos(a) * rad, y, cz + Math.sin(a) * rad];
    };
    const C = [cx, y, cz];
    for (let k = 0; k < n; k++) {
      const a = P(k), b = P(k + 1);
      gb.quad(C, b, a, C, [0, 1, 0], [cx / 4, cz / 4], [b[0] / 4, b[2] / 4], [a[0] / 4, a[2] / 4], [cx / 4, cz / 4], c);
    }
  }
  ring(cx, cz, r0, r1, n, rot, y0, y1, gb, c) {
    // a band round a polygon (outer radius r1, inner r0): cornices, crowns and balconies
    for (let k = 0; k < n; k++) {
      const a0 = rot + (k / n) * Math.PI * 2, a1 = rot + ((k + 1) / n) * Math.PI * 2;
      const o0 = [cx + Math.cos(a0) * r1, cz + Math.sin(a0) * r1], o1 = [cx + Math.cos(a1) * r1, cz + Math.sin(a1) * r1];
      const i0 = [cx + Math.cos(a0) * r0, cz + Math.sin(a0) * r0], i1 = [cx + Math.cos(a1) * r0, cz + Math.sin(a1) * r0];
      gb.wall(o1[0], o1[1], o0[0], o0[1], y0, y1, 0, 0.5, 0.5, 0, c);
      gb.quad([i0[0], y1, i0[1]], [i1[0], y1, i1[1]], [o1[0], y1, o1[1]], [o0[0], y1, o0[1]], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1], c);
    }
  }

  // Bayfront: the tallest towers in town (up to 60-odd floors), round or octagonal, on a square
  // podium with a lobby, setbacks on the way up, and a crown that glows at night
  supertall(L, r) {
    const { x0, z0, x1, z1 } = L;
    const shopTop = 5.2, base = 0.15;
    const mat = r.pick(this.fac.glass);
    const bi = Math.floor(gridX((x0 + x1) / 2)), bj = Math.floor(gridZ((z0 + z1) / 2));
    const dist = { N: z0 - roadZ(bj), S: roadZ(bj + 1) - z1, W: x0 - roadX(bi), E: roadX(bi + 1) - x1 };
    const side = Object.keys(dist).sort((a, b) => dist[a] - dist[b])[0];
    this.prism(x0, z0, x1, z1, base, shopTop, mat, { shopTop, r, skip: ['N', 'S', 'E', 'W'] });
    const band = Hs.officeLobby(this, { x0, z0, x1, z1 }, r, side, shopTop);
    this.trim.box(x0 - 0.6, shopTop, z0 - 0.6, x1 + 0.6, shopTop + 0.6, z1 + 0.6, col('#e4e1da'));
    // the podium
    const pm = r.pick(this.fac.office);
    let y = shopTop + r.int(2, 4) * 3.6;
    this.prism(x0, z0, x1, z1, shopTop + 0.6, y, pm, { r });
    this.roofTop(x0, z0, x1, z1, y, '#d6d2ca', r, false);
    // the tower
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    let rad = Math.min(x1 - x0, z1 - z0) / 2 - 1.5;
    const round = r() < 0.5;
    const n = round ? 28 : 8, rot = round ? 0 : Math.PI / 8;
    const floors = r.int(34, 62), fh = 3.9;
    const tiers = r() < 0.7 ? [0.55, 0.3, 0.15] : [1];
    const white = col('#eef2f4');
    let first = true;
    for (const t of tiers) {
      const yt = y + Math.max(4, Math.round(floors * t)) * fh;
      this.shaft(cx, cz, rad, n, rot, y, yt, mat, first ? 0 : (y - shopTop) / mat.userData.texH);
      // a white band at every setback, and on the octagons, white fins up the corners
      this.ring(cx, cz, rad - 0.4, rad + 0.35, n, rot, yt - 0.2, yt + 0.6, this.trim, white);
      if (!round)
        for (let k = 0; k < n; k++) {
          const a = rot + (k / n) * Math.PI * 2;
          this.trim.obox(cx + Math.cos(a) * (rad + 0.1), (y + yt) / 2, cz + Math.sin(a) * (rad + 0.1), 0.45, yt - y, 0.45, -a, white);
        }
      this.polyCap(cx, cz, rad, n, rot, yt + 0.6, this.bucket(this.mats.roof));
      y = yt + 0.6;
      rad *= 0.8;
      first = false;
    }
    // the crown: a glowing ring, a lantern and a spire
    const nc = col(r.pick(['#9fe6ff', '#ffffff', '#ff6fb0', '#6dffb5', '#ffd27a', '#b65cff']));
    this.ring(cx, cz, rad + 0.25, rad + 0.45, n, rot, y + 1.2, y + 1.5, this.neonTubes, nc);
    this.shaft(cx, cz, rad * 0.55, n, rot, y, y + 7, mat, 0);
    this.ring(cx, cz, 0, rad * 0.55 + 0.2, n, rot, y + 7, y + 7.4, this.trim, white);
    const spire = r.range(18, 45);
    this.trim.cyl(cx, y + 7.4, cz, 0.9, 0.12, spire, col('#d5dade'), 8);
    const peak = y + 7.4 + spire;
    this.beacons.push([cx, peak + 0.3, cz]);
    Hs.finishBand(this, band.F, band.units, shopTop - 0.5, y + 8);
    this.footprints.push([x0, z0, x1, z1, y]);
  }

  // the Palmera Arena: an oval bowl with a white roof ring, stands round the pitch and floodlights
  arena(L, r) {
    const { x0, z0, x1, z1 } = L;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const rx = (x1 - x0) / 2, rz = (z1 - z0) / 2;
    const n = 36, H = 19;
    const P = (k, s) => {
      const a = (k / n) * Math.PI * 2;
      return [cx + Math.cos(a) * rx * s, cz + Math.sin(a) * rz * s];
    };
    const mat = this.fac.panel[3];
    const wall = this.bucket(mat), trim = this.trim;
    const { texW, texH } = mat.userData;
    const white = col('#f4f4f0'), seat = [col('#d43a4a'), col('#1f6fb5'), col('#f2f2ee')];
    let u = 0;
    for (let k = 0; k < n; k++) {
      const p = P(k + 1, 1), q = P(k, 1);
      wall.wall(p[0], p[1], q[0], q[1], 0.15, H, u, 1 / texW, 1 / texH, 0);
      u += Math.hypot(p[0] - q[0], p[1] - q[1]) / texW;
      // white ribs up the outside
      if (k % 3 === 0) {
        const a = (k / n) * Math.PI * 2;
        trim.obox(q[0] + Math.cos(a) * 0.4, H / 2 + 1, q[1] + Math.sin(a) * 0.4, 0.8, H + 2, 0.8, -a, white);
      }
    }
    this.lastWall = '#d9dde0';
    // the stands: rings of seats stepping down to the pitch (inside faces)
    const steps = 9;
    for (let s = 0; s < steps; s++) {
      const s0 = 0.97 - s * 0.045, s1 = s0 - 0.045;
      const y = H - 2 - s * 1.7;
      const c = seat[Math.floor(s / 3) % 3];
      for (let k = 0; k < n; k++) {
        const a0 = P(k, s0), a1 = P(k + 1, s0), b0 = P(k, s1), b1 = P(k + 1, s1);
        trim.quad([b0[0], y, b0[1]], [b1[0], y, b1[1]], [a1[0], y, a1[1]], [a0[0], y, a0[1]], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1], c);
        // the riser down to the next row (faces the pitch)
        trim.quad([b1[0], y - 1.7, b1[1]], [b0[0], y - 1.7, b0[1]], [b0[0], y, b0[1]], [b1[0], y, b1[1]], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1], c.clone().multiplyScalar(0.75));
      }
    }
    // the pitch
    const fl = 0.97 - steps * 0.045;
    this.bucket(this.mats.grass).flat(cx - rx * fl * 0.72, cz - rz * fl * 0.72, cx + rx * fl * 0.72, cz + rz * fl * 0.72, 0.2, 0.2);
    for (let k = 0; k < n; k++) {
      const a = P(k, fl), b = P(k + 1, fl);
      trim.quad([cx, 0.19, cz], [b[0], 0.19, b[1]], [a[0], 0.19, a[1]], [cx, 0.19, cz], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1], col('#4c8f3a'));
    }
    const lc = col('#ffffff');
    trim.box(cx - 0.1, 0.2, cz - rz * fl * 0.6, cx + 0.1, 0.22, cz + rz * fl * 0.6, lc);
    // the roof ring: a white canopy sloping in over the stands
    for (let k = 0; k < n; k++) {
      const o0 = P(k, 1.03), o1 = P(k + 1, 1.03), i0 = P(k, 0.72), i1 = P(k + 1, 0.72);
      trim.quad([i0[0], H + 3.2, i0[1]], [i1[0], H + 3.2, i1[1]], [o1[0], H + 0.4, o1[1]], [o0[0], H + 0.4, o0[1]], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1], white);
      trim.quad([o0[0], H + 0.2, o0[1]], [o1[0], H + 0.2, o1[1]], [i1[0], H + 3.0, i1[1]], [i0[0], H + 3.0, i0[1]], [0, -1, 0], [0, 0], [1, 0], [1, 1], [0, 1], col('#c8ccd0'));
      if (k % 2 === 0) this.neonTubes.box(i0[0] - 0.15, H + 3.2, i0[1] - 0.15, i0[0] + 0.15, H + 3.5, i0[1] + 0.15, col('#9fe6ff'));
    }
    // four floodlight masts
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const mx = cx + sx * rx * 0.78, mz = cz + sz * rz * 0.78;
      this.metal.box(mx - 0.5, 0.15, mz - 0.5, mx + 0.5, H + 16, mz + 0.5, col('#9aa0a6'));
      this.metal.box(mx - 3, H + 14, mz - 0.6, mx + 3, H + 18, mz + 0.6, col('#6f757b'));
      this.neonTubes.box(mx - 2.8, H + 14.2, mz + sz * -0.62, mx + 2.8, H + 17.8, mz + sz * -0.6, col('#fffbe8'));
    }
    // the name in lights
    const t = T.neonText(local('Palmera Arena'), '#3df2ff', { w: 1024, h: 256 });
    const mm = new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.neonSigns.push(mm);
    for (const s of [-1, 1]) {
      const sp = new THREE.Mesh(new THREE.PlaneGeometry(26, 6.5), mm);
      sp.position.set(cx + s * (rx + 0.6), H - 5, cz);
      sp.rotation.y = s * Math.PI / 2;
      this.put(sp);
    }
    // (solid where the wall is: the boxes used to stick out over the pavement and the benches there)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, bx = cx + Math.cos(a) * (rx - 5), bz = cz + Math.sin(a) * (rz - 5);
      this.addBox(bx - 5, bz - 5, bx + 5, bz + 5, H + 3);
    }
    this.footprints.push([x0, z0, x1, z1, H + 3]);
  }

  hotel(L, name, r) {
    const { x0, z0, x1, z1 } = L; // front faces east (+x)
    const floors = r.int(3, 6), fh = 3.3, lobbyTop = 4.4, base = 0.15;
    const mat = r.pick(this.fac.deco);
    const top = lobbyTop + floors * fh;
    const neon = r.pick(NEON);
    const nc = col(neon);
    this.prism(x0, z0, x1, z1, base, top, mat, { skip: ['E'], shopTop: lobbyTop, r });
    const band = Hs.hotelLobby(this, L, r, { lobbyTop, name, deco: r.pick(['#f6efe2', '#f7e3ea', '#e3f3ef', '#fdf3d8']) });
    const doorZ = band.F.z(band.units[0].door.dc, 0);
    const white = col('#fbfaf5');
    // eyebrows over each floor on the front, plus neon tubes on their edges
    for (let f = 1; f <= floors; f++) {
      const y = lobbyTop + f * fh - 0.55;
      this.trim.box(x1, y, z0 + 0.3, x1 + 0.7, y + 0.16, z1 - 0.3, white);
      if (f === floors || f === 1) this.neonTubes.box(x1 + 0.66, y - 0.02, z0 + 0.4, x1 + 0.74, y + 0.06, z1 - 0.4, nc);
    }
    this.trim.box(x1, lobbyTop - 0.2, z0, x1 + 1.6, lobbyTop + 0.15, z1, white); // canopy over the terrace door
    this.neonTubes.box(x1 + 1.55, lobbyTop - 0.18, z0 + 0.2, x1 + 1.63, lobbyTop - 0.1, z1 - 0.2, nc);
    // stepped deco crown
    const cz = (z0 + z1) / 2, w = (z1 - z0) * 0.35;
    this.roofTop(x0, z0, x1, z1, top, '#f4f0e6', r, true);
    this.trim.box(x1 - 4, top, cz - w, x1, top + 2.2, cz + w, white);
    this.trim.box(x1 - 3, top + 2.2, cz - w * 0.55, x1, top + 3.4, cz + w * 0.55, col(DECO_WALLS[r.int(0, DECO_WALLS.length - 1)]));
    this.neonTubes.box(x1 + 0.0, top + 2.1, cz - w, x1 + 0.08, top + 2.2, cz + w, nc);
    // vertical fin with the name in neon letters on both sides
    const fz = r() < 0.5 ? z0 + 2.5 : z1 - 2.5;
    const finTop = top + 4.5;
    this.trim.box(x1, lobbyTop + 1, fz - 0.4, x1 + 1.8, finTop, fz + 0.4, white);
    const word = name.replace(/^(Hotel|The) /, '').toUpperCase();
    const vt = T.neonText(word, neon, { vertical: true, w: 1024, h: 160 });
    const vm = new THREE.MeshBasicMaterial({ map: vt, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.neonSigns.push(vm);
    const vh = finTop - lobbyTop - 1.6;
    for (const s of [-1, 1]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.6, vh), vm);
      pl.position.set(x1 + 0.9, lobbyTop + 1.3 + vh / 2, fz + s * 0.42);
      pl.rotation.y = s > 0 ? 0 : Math.PI;
      this.put(pl);
    }
    // script name across the facade
    const ht = T.neonText(name, neon, { w: 1024, h: 256 });
    const hm = new THREE.MeshBasicMaterial({ map: ht, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.neonSigns.push(hm);
    const sw = Math.min(z1 - z0 - 6, 15);
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw / 4), hm);
    sp.position.set(x1 + 0.75, top - sw / 8 - 0.2 + 0.0, (fz < cz ? cz + 2 : cz - 2));
    sp.rotation.y = Math.PI / 2;
    this.put(sp);
    // roof outline in neon
    this.neonTubes.box(x1 - 0.04, top + 0.86, z0, x1 + 0.04, top + 0.94, z1, nc);
    // terrace with cafe tables in front of the hotel
    for (let z = z0 + 2; z < z1 - 2; z += 3.2) {
      if (Math.abs(z - fz) < 1.4 || Math.abs(z - doorZ) < 2.4) continue;
      this.inst.cafe.add(x1 + 1.8 + r.range(-0.2, 0.2), 0.15, z, r.range(-0.3, 0.3), 1, null).tint = neon;
      this.addCircle(x1 + 1.8, z, 0.85, 1);
      this.benches.push({ x: x1 + 1.8 + 0.65, z, y: 0.15, rot: -Math.PI / 2, h: 0.46, cafe: true });
      this.benches.push({ x: x1 + 1.8 - 0.65, z, y: 0.15, rot: Math.PI / 2, h: 0.46, cafe: true });
    }
    Hs.finishBand(this, band.F, band.units, lobbyTop - 0.4, top + 1);
    this.addBox(x1, fz - 0.4, x1 + 1.8, fz + 0.4, finTop, lobbyTop + 0.9);
    this.footprints.push([x0, z0, x1, z1, top]);
  }

  // ------------------------------------------------------------------ blocks
  lotsAlong(a, b, wMin, wMax, gapP, gapW, r) {
    const out = [];
    let x = a;
    while (b - x > wMin * 0.7) {
      let w = r.range(wMin, wMax);
      if (b - x - w < wMin) w = b - x;
      out.push([x, x + w]);
      x += w;
      if (x < b - wMin && r() < gapP) x += gapW;
    }
    return out;
  }
  // lots around the edge of the inner block area; 'full' sides span the whole length
  perimeter(ix0, iz0, ix1, iz1, depth, r, { wMin = 12, wMax = 24, gapP = 0.45, gapW = 2.5, sides = 'NSEW', fullNS = true } = {}) {
    const lots = [];
    const has = (f) => sides.includes(f);
    if (fullNS) {
      for (const [a, b] of this.lotsAlong(ix0, ix1, wMin, wMax, gapP, gapW, r)) {
        if (has('N')) lots.push({ x0: a, z0: iz0, x1: b, z1: iz0 + depth, street: ['N', ...(a <= ix0 + 0.01 && has('W') ? ['W'] : []), ...(b >= ix1 - 0.01 && has('E') ? ['E'] : [])] });
      }
      for (const [a, b] of this.lotsAlong(ix0, ix1, wMin, wMax, gapP, gapW, r)) {
        if (has('S')) lots.push({ x0: a, z0: iz1 - depth, x1: b, z1: iz1, street: ['S', ...(a <= ix0 + 0.01 && has('W') ? ['W'] : []), ...(b >= ix1 - 0.01 && has('E') ? ['E'] : [])] });
      }
      const za = has('N') ? iz0 + depth + 2 : iz0, zb = has('S') ? iz1 - depth - 2 : iz1;
      for (const [a, b] of this.lotsAlong(za, zb, wMin, wMax, gapP, gapW, r)) if (has('W')) lots.push({ x0: ix0, z0: a, x1: ix0 + depth, z1: b, street: ['W'] });
      for (const [a, b] of this.lotsAlong(za, zb, wMin, wMax, gapP, gapW, r)) if (has('E')) lots.push({ x0: ix1 - depth, z0: a, x1: ix1, z1: b, street: ['E'] });
    } else {
      for (const [a, b] of this.lotsAlong(iz0, iz1, wMin, wMax, gapP, gapW, r)) if (has('W')) lots.push({ x0: ix0, z0: a, x1: ix0 + depth, z1: b, street: ['W', ...(a <= iz0 + 0.01 ? ['N'] : []), ...(b >= iz1 - 0.01 ? ['S'] : [])] });
      const xa = has('W') ? ix0 + depth + 2 : ix0, xb = has('E') ? ix1 - depth - 2 : ix1;
      for (const [a, b] of this.lotsAlong(xa, xb, wMin, wMax, gapP, gapW, r)) {
        if (has('N')) lots.push({ x0: a, z0: iz0, x1: b, z1: iz0 + depth, street: ['N'] });
      }
      for (const [a, b] of this.lotsAlong(xa, xb, wMin, wMax, gapP, gapW, r)) {
        if (has('S')) lots.push({ x0: a, z0: iz1 - depth, x1: b, z1: iz1, street: ['S'] });
      }
    }
    return lots;
  }

  sidewalkBlock(X0, Z0, X1, Z1) {
    this.bucket(this.mats.sidewalk).flat(X0, Z0, X1, Z1, 0.15, 0.25);
    this.kerbs(X0, Z0, X1, Z1);
  }
  kerbs(X0, Z0, X1, Z1) {
    const gb = this.bucket(this.mats.sidewalk);
    gb.wall(X1, Z0, X0, Z0, 0, 0.15, 0, 0.25, 0.25);
    gb.wall(X0, Z0, X0, Z1, 0, 0.15, 0, 0.25, 0.25);
    gb.wall(X0, Z1, X1, Z1, 0, 0.15, 0, 0.25, 0.25);
    gb.wall(X1, Z1, X1, Z0, 0, 0.15, 0, 0.25, 0.25);
  }

  courtyard(x0, z0, x1, z1, r) {
    if (x1 - x0 < 8 || z1 - z0 < 8) return;
    this.bucket(this.mats.grass).flat(x0, z0, x1, z1, 0.17, 0.2);
    const [lo, hi] = range(x0, z0, x1, z1);
    if (r() < 0.5 && x1 - x0 > 16 && hi - lo < 0.4) {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      this.trim.box(cx - 5, 0.15, cz - 3, cx + 5, 0.45, cz + 3, col('#f1efe9'));
      const water = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 5.4), this.mats.pool3);
      water.rotation.x = -Math.PI / 2;
      water.position.set(cx, 0.4, cz);
      this.put(water);
    }
    for (let k = 0; k < 3; k++) this.palm(r.range(x0 + 2, x1 - 2), 0.17, r.range(z0 + 2, z1 - 2), r);
  }

  palm(x, y, z, r, collide = true) {
    const v = r.int(0, this.palmVariants - 1);
    this.inst['palm' + v].add(x, y, z, r() * Math.PI * 2, r.range(0.85, 1.2));
    if (collide) this.addCircle(x, z, 0.38, 6);
  }

  // street furniture along one side of a block (the curb runs from (ax,az) to (bx,bz))
  furnish(side, X0, Z0, X1, Z1, r, opts = {}) {
    const inset = 0.85;
    let ax, az, bx, bz, rot;
    if (side === 'N') { ax = X0; az = Z0 + inset; bx = X1; bz = az; rot = Math.PI / 2; }
    if (side === 'S') { ax = X0; az = Z1 - inset; bx = X1; bz = az; rot = -Math.PI / 2; }
    if (side === 'W') { ax = X0 + inset; az = Z0; bx = ax; bz = Z1; rot = Math.PI; }
    if (side === 'E') { ax = X1 - inset; az = Z0; bx = ax; bz = Z1; rot = 0; }
    const len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    const at = (d) => [ax + ux * d, az + uz * d];
    // street lights
    for (let d = 10; d < len - 6; d += 28) {
      const [x, z] = at(d);
      this.lamp(x, 0.15, z, rot);
    }
    // palms or trees between them
    const tree = opts.trees;
    for (let d = 17; d < len - 8; d += opts.palmStep || 14) {
      if (r() < 0.15) continue;
      const [x, z] = at(d + r.range(-1, 1));
      if (tree && r() < 0.6) {
        this.inst.tree.add(x, 0.15, z, r() * 6.28, r.range(0.8, 1.1));
        this.addCircle(x, z, 0.3, 4);
      } else this.palm(x, 0.15, z, r);
    }
    // the odd bench, bin and hydrant
    for (let d = 24; d < len - 10; d += 28) {
      const roll = r();
      const [x, z] = at(d + 6);
      if (roll < 0.35) {
        const brot = rot - Math.PI / 2;
        this.inst.bench.add(x, 0.15, z, brot + Math.PI);
        this.addCircle(x, z, 0.55, 0.9);
        const fx = Math.sin(brot + Math.PI), fz = Math.cos(brot + Math.PI);
        for (const s of [-0.45, 0.45]) this.benches.push({ x: x + Math.cos(brot) * s * 0 + ux * s, z: z + uz * s, y: 0.15, rot: Math.atan2(fx, fz), h: 0.46 });
      } else if (roll < 0.55) {
        this.streetProp('bin', x, 0.15, z, 0, 0.32, 1);
      } else if (roll < 0.68) {
        this.streetProp('hydrant', x, 0.15, z, r() * 6, 0.22, 0.8);
      }
    }
  }

  block(i, j, r) {
    const X0 = roadX(i) + 6, X1 = roadX(i + 1) - 6, Z0 = roadZ(j) + 6, Z1 = roadZ(j + 1) - 6;
    const d = district(i, j);
    this.at((X0 + X1) / 2, (Z0 + Z1) / 2);
    this.cuts = [];
    const used = REUSED.get(i + ',' + j);
    if (used) {
      this.fillBlock(i, j, rng(40503 + i * 977 + j * 7919 + CITY.seed), d, X0, Z0, X1, Z1);
      for (let k = 0; k < used; k++) r();
    } else this.fillBlock(i, j, r, d, X0, Z0, X1, Z1);
    // the pavement, except where something is built (floors may lie lower than the slope outside)
    this.at((X0 + X1) / 2, (Z0 + Z1) / 2);
    this.kerbs(X0, Z0, X1, Z1);
    let rs = [[X0, Z0, X1, Z1]];
    for (const [a, b, c, e] of this.cuts) {
      const out = [];
      for (const [p, q, u, v] of rs) {
        if (a >= u || c <= p || b >= v || e <= q) {
          out.push([p, q, u, v]);
          continue;
        }
        if (b > q) out.push([p, q, u, b]);
        if (e < v) out.push([p, e, u, v]);
        const lo = Math.max(q, b), hi = Math.min(v, e);
        if (a > p) out.push([p, lo, a, hi]);
        if (c < u) out.push([c, lo, u, hi]);
      }
      rs = out.filter(([p, q, u, v]) => u - p > 0.02 && v - q > 0.02);
    }
    for (const R of rs) this.bucket(this.mats.sidewalk).flat(...R, 0.15, 0.25);
  }
  fillBlock(i, j, r, d, X0, Z0, X1, Z1) {
    const ix0 = X0 + 4, ix1 = X1 - 4, iz0 = Z0 + 4, iz1 = Z1 - 4;
    // outer blocks only get street furniture on the side that faces the city
    const cityFacing = (f) => {
      if (d !== 'O') return true;
      if (i === -1) return f === 'E' && j >= 0 && j < NZ;
      if (j === -1) return f === 'S';
      if (j === NZ) return f === 'N';
      return false;
    };
    for (const f of ['N', 'S', 'W', 'E']) {
      if (!cityFacing(f)) continue;
      if (d === 'H' && f === 'E') {
        this.furnish(f, X0, Z0, X1, Z1, r, { palmStep: 10 });
        continue;
      }
      this.furnish(f, X0, Z0, X1, Z1, r, { trees: d === 'P' || d === 'D' });
    }

    // (Central Station stands on what was a yard: it uses up as many random numbers, so the rest of the town stays put)
    if (i === -1 && j === STATION_ROW) {
      for (let k = 0; k < STATION_SKIP; k++) r();
      return;
    }
    if (d === 'I' || (d === 'O' && i === -1)) return this.yards(ix0, iz0, ix1, iz1, r, d === 'O' ? 'EW' : 'NSEW');
    if (d === 'G') return this.park(ix0, iz0, ix1, iz1, r, true);
    if (d === 'O') {
      // solid wall of buildings facing the city
      const along = i === -1 ? [iz0, iz1] : [ix0, ix1];
      const lots = this.lotsAlong(along[0], along[1], 14, 26, 0, 0, r);
      for (const [a, b] of lots) {
        const L = i === -1 ? { x0: ix0, z0: a, x1: ix1, z1: b, street: ['E'] } : { x0: a, z0: iz0, x1: b, z1: iz1, street: [j === -1 ? 'S' : 'N'] };
        if (i === -1 && (j === -1 || j === NZ)) L.street = [];
        this.building(L, 'O', r);
      }
      return;
    }
    if (d === 'K') return New.carPark(this, ix0, iz0, ix1, iz1, r);
    if (d === 'C') return New.buildingSite(this, ix0, iz0, ix1, iz1, r);
    if (d === 'E') return New.petrolStation(this, ix0, iz0, ix1, iz1, r);
    if (d === 'P') return this.park(ix0, iz0, ix1, iz1, r);
    if (d === 'Q') return this.plaza(ix0, iz0, ix1, iz1, r);
    if (d === 'A') {
      this.arena({ x0: ix0 + 1, z0: iz0 + 1, x1: ix1 - 1, z1: iz1 - 1 }, r);
      for (const [x, z] of [[ix0 + 1.5, iz0 + 1.5], [ix1 - 1.5, iz0 + 1.5], [ix0 + 1.5, iz1 - 1.5], [ix1 - 1.5, iz1 - 1.5]]) this.palm(x, 0.15, z, r);
      return;
    }
    if (d === 'F') {
      if ((i + j + OLD_ROW) % 2 === 0) {
        this.supertall({ x0: ix0 + 11, z0: iz0 + 11, x1: ix1 - 11, z1: iz1 - 11 }, r);
        this.plazaRing(ix0, iz0, ix1, iz1, 9, r);
      } else {
        const mx = (ix0 + ix1) / 2, mz = (iz0 + iz1) / 2;
        this.supertall({ x0: ix0 + 1, z0: iz0 + 1, x1: mx - 3, z1: mz - 3 }, r);
        this.supertall({ x0: mx + 3, z0: mz + 3, x1: ix1 - 1, z1: iz1 - 1 }, r);
        this.tower({ x0: mx + 4, z0: iz0 + 2, x1: ix1 - 2, z1: mz - 4 }, r);
        this.plazaDecor(ix0 + 4, mz + 4, mx - 4, iz1 - 4, r);
      }
      return;
    }
    if (d === 'D') {
      const layout = r.int(0, 2);
      if (layout === 0) {
        const mx = (ix0 + ix1) / 2, mz = (iz0 + iz1) / 2;
        const q = [[ix0, iz0, mx - 3, mz - 3], [mx + 3, iz0, ix1, mz - 3], [ix0, mz + 3, mx - 3, iz1], [mx + 3, mz + 3, ix1, iz1]];
        for (const [a, b, c, e] of q) {
          if (r() < 0.25) this.building({ x0: a, z0: b, x1: c, z1: e, street: ['N', 'S', 'E', 'W'] }, 'D', r);
          else this.tower({ x0: a + 1, z0: b + 1, x1: c - 1, z1: e - 1 }, r);
        }
        this.plazaDecor(mx - 3, mz - 3, mx + 3, mz + 3, r);
      } else if (layout === 1) {
        this.tower({ x0: ix0 + 9, z0: iz0 + 9, x1: ix1 - 9, z1: iz1 - 9 }, r);
        this.plazaRing(ix0, iz0, ix1, iz1, 9, r);
      } else {
        const lots = this.perimeter(ix0, iz0, ix1, iz1, 20, r, { sides: 'NW', wMin: 14, wMax: 22 });
        for (const L of lots) this.building(L, 'M', r);
        this.tower({ x0: ix0 + 26, z0: iz0 + 26, x1: ix1 - 2, z1: iz1 - 2 }, r);
        this.plazaDecor(ix0 + 22, iz1 - 8, ix0 + 24, iz1 - 2, r);
      }
      return;
    }
    if (d === 'H') {
      const hw = 26;
      const hl = this.lotsAlong(iz0, iz1, 18, 22, 1, 2, r);
      for (const [a, b] of hl) {
        this.hotel({ x0: ix1 - hw, z0: a, x1: ix1 - 3.5, z1: b }, HOTEL_NAMES[this.hotelCount++ % HOTEL_NAMES.length], r);
      }
      const lots = this.perimeter(ix0, iz0, ix1 - hw - 3, iz1, 17, r, { sides: 'NSW' });
      for (const L of lots) this.building(L, 'M', r);
      return;
    }
    if (d === 'R') return this.homes(ix0, iz0, ix1, iz1, r);
    const depth = r.range(17, 21);
    const lots = this.perimeter(ix0, iz0, ix1, iz1, depth, r, { gapP: 0.35, wMin: 13, wMax: 24 });
    // the row is not one straight wall: some houses stand back a little, and here and there is a small square
    const square = r() < 0.4 ? r.int(0, lots.length - 1) : -1;
    lots.forEach((L, k) => {
      if (k === square && L.street.length === 1) return this.pocket(L, r);
      const back = r() < 0.45 ? r.range(0.6, 2.4) : 0;
      if (back && L.street.length === 1) {
        const f = L.street[0];
        if (f === 'N') L.z0 += back;
        else if (f === 'S') L.z1 -= back;
        else if (f === 'W') L.x0 += back;
        else L.x1 -= back;
      }
      this.building(L, d, r);
    });
    this.courtyard(ix0 + depth + 1, iz0 + depth + 1, ix1 - depth - 1, iz1 - depth - 1, r);
  }
  // a small square between two houses: grass, a tree or two and a bench
  pocket(L, r) {
    const { x0, z0, x1, z1, street } = L, m = 1.2;
    this.bucket(this.mats.grass).flat(x0 + m, z0 + m, x1 - m, z1 - m, 0.17, 0.2);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let k = 0; k < 4; k++) {
      const x = r.range(x0 + 2, x1 - 2), z = r.range(z0 + 2, z1 - 2);
      if (Math.hypot(x - cx, z - cz) < 2.5) continue;
      if (r() < 0.6) {
        this.inst.tree.add(x, 0.17, z, r() * 6.28, r.range(0.8, 1.15));
        this.addCircle(x, z, 0.32, 4);
      } else this.palm(x, 0.17, z, r);
    }
    const rot = { N: Math.PI, S: 0, W: -Math.PI / 2, E: Math.PI / 2 }[street[0]];
    this.inst.bench.add(cx, 0.15, cz, rot);
    this.addCircle(cx, cz, 0.55, 0.9);
    for (const q of [-0.45, 0.45]) this.benches.push({ x: cx + Math.cos(rot) * q, z: cz - Math.sin(rot) * q, y: 0.15, rot, h: 0.46 });
  }
  // a lot turned any way you like, for one family house: (x, z) is the middle of its front, rot the way it faces
  // (0: +z, towards the south). It stands on a level terrace.
  turnedHouse(x, z, W, D, rot, r) {
    const X = { x, z, rot, c: Math.cos(rot), s: Math.sin(rot) };
    let y = -1e9;
    for (let i = 0; i <= 3; i++) for (let j = 0; j <= 3; j++) y = Math.max(y, ground(...toWorld(X, (i / 3 - 0.5) * W, (-j / 3) * D)));
    place({ x, z, y, rot });
    const L = { x0: -W / 2, z0: -D, x1: W / 2, z1: 0, street: ['S'], garden: true };
    this.terrace(L);
    this.tagged(L, () => Hs.house(this, L, r));
    place(null);
  }
  // homes: along the streets, round a green, or in rows across the block
  homes(ix0, iz0, ix1, iz1, r) {
    const cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
    const roll = r();
    const green = (a, b, c, d) => this.bucket(this.mats.grass).flat(a, b, c, d, 0.17, 0.2);
    if (roll < 0.3) {
      // a close: houses in a ring, turned to a green in the middle, with paths in from two streets
      const n = 7, a0 = r.pick([0, 1, 2, 3]) * (Math.PI / 2) + r.range(-0.2, 0.2);
      green(ix0, iz0, ix1, iz1);
      this.disc(cx, cz, 11.5, 0.185, this.mats.sidewalk);
      this.disc(cx, cz, 7.5, 0.2, this.mats.grass);
      this.inst.tree.add(cx, 0.17, cz, r() * 6, 1.4);
      this.addCircle(cx, cz, 0.4, 4);
      for (let k = 0; k < 4; k++) {
        const a = (k + 0.5) * (Math.PI / 2), x = cx + Math.cos(a) * 9.4, z = cz + Math.sin(a) * 9.4, rot = Math.atan2(-Math.cos(a), -Math.sin(a));
        this.inst.bench.add(x, 0.18, z, rot);
        this.addCircle(x, z, 0.55, 0.9);
        for (const q of [-0.45, 0.45]) this.benches.push({ x: x + Math.cos(rot) * q, z: z - Math.sin(rot) * q, y: 0.18, rot, h: 0.46 });
      }
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * Math.PI * 2;
        if (k === 0) {
          // the way in
          for (let q = 11; q < 40; q += 1.6) {
            const x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q;
            if (x < ix0 || x > ix1 || z < iz0 || z > iz1) break;
            this.disc(x, z, 1.7, 0.186, this.mats.sidewalk, 8);
          }
          continue;
        }
        this.turnedHouse(cx + Math.cos(a) * 13, cz + Math.sin(a) * 13, 12.2, 17.5, Math.atan2(-Math.cos(a), -Math.sin(a)), r);
      }
      for (const [x, z] of [[ix0 + 2, iz0 + 2], [ix1 - 2, iz0 + 2], [ix0 + 2, iz1 - 2], [ix1 - 2, iz1 - 2]]) this.palm(x, 0.17, z, r);
      return;
    }
    if (roll < 0.55) {
      // rows of houses across the block at an angle, with a lane between them
      const a = r.range(0.35, 0.75) * (r() < 0.5 ? 1 : -1), ux = Math.cos(a), uz = Math.sin(a);
      green(ix0, iz0, ix1, iz1);
      const fits = (x, z, W, D, rot) => {
        const X = { x, z, c: Math.cos(rot), s: Math.sin(rot) };
        return [[-W / 2, 0], [W / 2, 0], [W / 2, -D], [-W / 2, -D]].every(([p, q]) => {
          const [wx, wz] = toWorld(X, p, q);
          return wx > ix0 && wx < ix1 && wz > iz0 && wz < iz1;
        });
      };
      for (const row of [-21.5, 21.5]) {
        for (let d = -44; d < 44; d += 1.6) {
          const x = cx + ux * d - uz * row, z = cz + uz * d + ux * row;
          if (x > ix0 + 1 && x < ix1 - 1 && z > iz0 + 1 && z < iz1 - 1) this.disc(x, z, 1.5, 0.186, this.mats.sidewalk, 8);
        }
        for (const side of [-1, 1]) {
          let d = -46;
          while (d < 46) {
            const W = r.range(11.5, 14), D = r.range(16, 17.6), m = d + W / 2, o = row + side * 1.8;
            const x = cx + ux * m - uz * o, z = cz + uz * m + ux * o;
            const rot = Math.atan2(uz * side, -ux * side);
            if (fits(x, z, W, D, rot)) {
              this.turnedHouse(x, z, W, D, rot, r);
              d += W + r.range(0.6, 3);
            } else d += 2;
          }
        }
      }
      return;
    }
    // along the streets: every house its own distance from the pavement
    const depth = r.range(16, 19);
    for (const L of this.perimeter(ix0, iz0, ix1, iz1, depth, r, { gapP: 0.6, wMin: 10, wMax: 17 })) {
      L.garden = true;
      this.building(L, 'R', r);
    }
    this.courtyard(ix0 + depth + 1, iz0 + depth + 1, ix1 - depth - 1, iz1 - depth - 1, r);
  }
  // a round flat patch laid over the ground
  disc(cx, cz, rad, y, mat, n = 20) {
    const gb = this.bucket(mat), o = gb.count, was = setGround(null);
    const v = (x, z) => gb.vert(x, ground(x, z) + y, z, 0, 1, 0, x * 0.25, -z * 0.25);
    v(cx, cz);
    const rings = rad > 5 ? 3 : 1;
    for (let q = 1; q <= rings; q++) for (let k = 0; k < n; k++) v(cx + Math.cos((k / n) * Math.PI * 2) * rad * (q / rings), cz + Math.sin((k / n) * Math.PI * 2) * rad * (q / rings));
    for (let k = 0; k < n; k++) {
      const e = (k + 1) % n;
      gb.i.push(o, o + 1 + e, o + 1 + k);
      for (let q = 1; q < rings; q++) {
        const a = o + 1 + (q - 1) * n, b = a + n;
        gb.i.push(a + k, a + e, b + k, a + e, b + e, b + k);
      }
    }
    setGround(was);
  }

  // Harbor Yards: warehouses with roll-up doors, and shipping containers in the yards between them
  yards(ix0, iz0, ix1, iz1, r, sides) {
    const depth = 22;
    for (const L of this.perimeter(ix0, iz0, ix1, iz1, depth, r, { sides, wMin: 22, wMax: 34, gapP: 0.5, gapW: 7 })) this.warehouse(L, r);
    const x0 = sides.includes('W') ? ix0 + depth + 3 : ix0 + 2, x1 = sides.includes('E') ? ix1 - depth - 3 : ix1 - 2;
    const z0 = sides.includes('N') ? iz0 + depth + 3 : iz0 + 2, z1 = sides.includes('S') ? iz1 - depth - 3 : iz1 - 2;
    const CC = ['#b5381e', '#1f5f8b', '#2e7d4f', '#d98a1c', '#6d6f73', '#7a2e5a', '#1d8a8a'];
    // rows of containers along z, stacked one or two high
    for (let x = x0 + 1; x + 2.5 < x1; x += 5.5)
      for (let z = z0 + 1; z + 6.2 < z1; z += r() < 0.3 ? 14 : 7) {
        if (r() < 0.2) continue;
        const len = z + 12.4 < z1 && r() < 0.4 ? 12.2 : 6.1;
        const n = r() < 0.35 ? 2 : 1;
        for (let k = 0; k < n; k++) this.container(x, 0.15 + k * 2.6, z, len, CC[r.int(0, CC.length - 1)]);
        this.addBox(x, z, x + 2.44, z + len, 0.15 + n * 2.6);
        this.footprints.push([x, z, x + 2.44, z + len, n * 2.6]);
        if (len > 7) z += 6.1;
      }
  }
  container(x, y, z, len, c) {
    const C = col(c), dark = col(c).multiplyScalar(0.7);
    this.bucket(this.hm.corr).box(x, y, z, x + 2.44, y + 2.59, z + len, C, 0.42);
    // frames at the ends, and the doors
    for (const q of [z - 0.02, z + len - 0.1]) this.fine.box(x - 0.03, y, q, x + 2.47, y + 0.16, q + 0.12, dark);
    this.fine.box(x + 0.1, y + 0.1, z + len, x + 2.34, y + 2.5, z + len + 0.04, dark, 0.5, { skip: 'N' });
  }
  warehouse(L, r) {
    const { x0, z0, x1, z1 } = L;
    const h = r.range(7, 11.5);
    const mat = r.pick(this.fac.shed);
    this.prism(x0, z0, x1, z1, 0.15, h, mat, { r });
    this.roofTop(x0, z0, x1, z1, h, '#a3a8ac', r);
    // roll-up doors with a yellow bumper on the sides that face a street
    const door = col('#5d646b'), stripe = col('#e0b021');
    for (const f of L.street) {
      const len = f === 'N' || f === 'S' ? x1 - x0 : z1 - z0;
      const n = Math.max(1, Math.floor(len / 9));
      for (let k = 0; k < n; k++) {
        if (r() < 0.25) continue;
        const a = (len / n) * (k + 0.5) - 2.1, b = a + 4.2;
        const y0 = 0.15, y1 = 4.8;
        if (f === 'N') { this.trim.box(x0 + a, y0, z0 - 0.06, x0 + b, y1, z0, door); this.trim.box(x0 + a - 0.3, y0, z0 - 0.3, x0 + a, 1.1, z0, stripe); this.trim.box(x0 + b, y0, z0 - 0.3, x0 + b + 0.3, 1.1, z0, stripe); }
        if (f === 'S') { this.trim.box(x0 + a, y0, z1, x0 + b, y1, z1 + 0.06, door); this.trim.box(x0 + a - 0.3, y0, z1, x0 + a, 1.1, z1 + 0.3, stripe); this.trim.box(x0 + b, y0, z1, x0 + b + 0.3, 1.1, z1 + 0.3, stripe); }
        if (f === 'W') { this.trim.box(x0 - 0.06, y0, z0 + a, x0, y1, z0 + b, door); this.trim.box(x0 - 0.3, y0, z0 + a - 0.3, x0, 1.1, z0 + a, stripe); this.trim.box(x0 - 0.3, y0, z0 + b, x0, 1.1, z0 + b + 0.3, stripe); }
        if (f === 'E') { this.trim.box(x1, y0, z0 + a, x1 + 0.06, y1, z0 + b, door); this.trim.box(x1, y0, z0 + a - 0.3, x1 + 0.3, 1.1, z0 + a, stripe); this.trim.box(x1, y0, z0 + b, x1 + 0.3, 1.1, z0 + b + 0.3, stripe); }
      }
    }
    this.addBox(x0, z0, x1, z1, h + 1);
    this.footprints.push([x0, z0, x1, z1, h]);
  }

  plazaDecor(x0, z0, x1, z1, r) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    this.palm(cx, 0.15, cz, r);
  }
  plazaRing(ix0, iz0, ix1, iz1, w, r) {
    for (let k = 0; k < 8; k++) {
      const t = (k + 0.5) / 8;
      this.palm(lerp(ix0 + 3, ix1 - 3, t), 0.15, iz0 + 3, r);
      this.palm(lerp(ix0 + 3, ix1 - 3, t), 0.15, iz1 - 3, r);
    }
    for (let k = 0; k < 4; k++) {
      const z = lerp(iz0 + 12, iz1 - 12, (k + 0.5) / 4);
      for (const [x, rot] of [[ix0 + 4, Math.PI / 2], [ix1 - 4, -Math.PI / 2]]) {
        this.inst.bench.add(x, 0.15, z, rot);
        this.addCircle(x, z, 0.55, 0.9);
        for (const s of [-0.45, 0.45]) this.benches.push({ x, z: z + s, y: 0.15, rot, h: 0.46 });
      }
    }
  }

  park(ix0, iz0, ix1, iz1, r, small = false) {
    const cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
    const grass = this.bucket(this.mats.grass);
    const path = this.bucket(this.mats.sidewalk);
    // four lawns between two paths
    const pw = 2.5;
    grass.flat(ix0, iz0, cx - pw, cz - pw, 0.17, 0.2);
    grass.flat(cx + pw, iz0, ix1, cz - pw, 0.17, 0.2);
    grass.flat(ix0, cz + pw, cx - pw, iz1, 0.17, 0.2);
    grass.flat(cx + pw, cz + pw, ix1, iz1, 0.17, 0.2);
    void path;
    // fountain
    const basin = new THREE.CylinderGeometry(4.2, 4.4, 0.7, 24, 1, true);
    this.trim.addGeometry(basin, new THREE.Matrix4().makeTranslation(cx, 0.5, cz), col('#e6e1d6'));
    const rim = new THREE.TorusGeometry(4.3, 0.18, 6, 24);
    rim.rotateX(Math.PI / 2);
    this.trim.addGeometry(rim, new THREE.Matrix4().makeTranslation(cx, 0.85, cz), col('#efebe2'));
    this.trim.addGeometry(new THREE.CylinderGeometry(0.5, 0.8, 2.2, 12), new THREE.Matrix4().makeTranslation(cx, 1.2, cz), col('#e6e1d6'));
    this.trim.addGeometry(new THREE.CylinderGeometry(1.6, 0.4, 0.35, 16), new THREE.Matrix4().makeTranslation(cx, 2.4, cz), col('#efebe2'));
    const water = new THREE.Mesh(new THREE.CircleGeometry(4.1, 32), this.mats.pool3);
    water.rotation.x = -Math.PI / 2;
    water.position.set(cx, 0.72, cz);
    this.put(water);
    if (!small) this.fountain = { x: cx, y: 2.6 + ground(cx, cz), z: cz };
    this.addCircle(cx, cz, 4.5, 1);
    // trees, palms and benches
    for (let k = 0; k < 26; k++) {
      const x = r.range(ix0 + 3, ix1 - 3), z = r.range(iz0 + 3, iz1 - 3);
      if (Math.abs(x - cx) < pw + 2.5 || Math.abs(z - cz) < pw + 2.5) continue;
      if (Math.hypot(x - cx, z - cz) < 9) continue;
      if (r() < 0.55) {
        this.inst.tree.add(x, 0.17, z, r() * 6.28, r.range(0.9, 1.35));
        this.addCircle(x, z, 0.32, 4);
      } else this.palm(x, 0.17, z, r);
    }
    for (const [x, z, rot] of [
      [cx - 12, cz - pw - 1, 0], [cx + 12, cz - pw - 1, 0], [cx - 12, cz + pw + 1, Math.PI], [cx + 12, cz + pw + 1, Math.PI],
      [cx - pw - 1, cz - 14, Math.PI / 2], [cx + pw + 1, cz + 14, -Math.PI / 2], [cx + 6.2, cz, -Math.PI / 2], [cx - 6.2, cz, Math.PI / 2],
    ]) {
      this.inst.bench.add(x, 0.15, z, rot);
      this.addCircle(x, z, 0.55, 0.9);
      for (const s of [-0.45, 0.45]) this.benches.push({ x: x + Math.cos(rot) * s, z: z - Math.sin(rot) * s, y: 0.15, rot, h: 0.46 });
    }
    // picnic towels on the lawns
    for (let k = 0; k < 6; k++) {
      const x = r.range(ix0 + 4, cx - 6), z = r.range(iz0 + 4, iz1 - 4);
      if (Math.abs(z - cz) < 5) continue;
      this.towels.push({ x, z, y: 0.19, rot: r() * 6.28, park: true });
    }
    const zone = { x0: ix0 + 1, z0: iz0 + 1, x1: ix1 - 1, z1: iz1 - 1, cx, cz };
    if (small) this.zones.park2 = zone;
    else this.zones.park = zone;
  }

  plaza(ix0, iz0, ix1, iz1, r) {
    const cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
    // food trucks along the north edge
    const colors = ['#ff6f61', '#2ec4b6', '#ffbf46', '#8e7dff'];
    for (let k = 0; k < 3; k++) {
      const x = ix0 + 12 + k * 18, z = iz0 + 6;
      const g = P.foodTruckGeometry(colors[k]);
      const m = new THREE.Mesh(g, this.mats.trim);
      m.position.set(x, 0.15, z);
      m.castShadow = m.receiveShadow = true;
      this.put(m);
      this.addBox(x - 2.9, z - 1.1, x + 2.9, z + 1.1, 3.2);
      this.vendors = this.vendors || [];
      this.vendors.push({ x: x - 0.3, z: z + 2.3, rot: Math.PI });
    }
    for (let k = 0; k < 10; k++) {
      const x = ix0 + 8 + (k % 5) * 11, z = cz + (k < 5 ? -4 : 6);
      this.inst.cafe.add(x, 0.15, z, r() * 0.5, 1).tint = r.pick(['#ffffff', '#ff6f61', '#2ec4b6', '#ffbf46']);
      this.addCircle(x, z, 0.85, 1);
      this.benches.push({ x: x + 0.65, z, y: 0.15, rot: -Math.PI / 2, h: 0.46, cafe: true });
      this.benches.push({ x: x - 0.65, z, y: 0.15, rot: Math.PI / 2, h: 0.46, cafe: true });
    }
    for (let k = 0; k < 8; k++) this.palm(lerp(ix0 + 4, ix1 - 4, k / 7), 0.15, iz1 - 4, r);
    // string lights criss-crossing the square
    const bulbs = col('#ffd98a');
    for (let k = 0; k < 6; k++) {
      const x = lerp(ix0 + 4, ix1 - 4, k / 5);
      for (let s = 0; s < 14; s++) {
        const z = lerp(iz0 + 12, iz1 - 8, s / 13);
        const y = 4.6 - Math.sin((s / 13) * Math.PI) * 0.8;
        this.neonTubes.box(x - 0.07, y - 0.07, z - 0.07, x + 0.07, y + 0.07, z + 0.07, bulbs);
      }
      this.trim.box(x - 0.08, 0.15, iz0 + 11.9, x + 0.08, 4.7, iz0 + 12.1, col('#333'));
      this.trim.box(x - 0.08, 0.15, iz1 - 8.1, x + 0.08, 4.7, iz1 - 7.9, col('#333'));
    }
    this.zones.plaza = { x0: ix0 + 2, z0: iz0 + 10, x1: ix1 - 2, z1: iz1 - 6, cx, cz };
  }

  // ------------------------------------------------------------------ roads
  markings() {
    const white = col('#e8e6df'), yellow = col('#e2b33c');
    const y = 0.012;
    const strip = (x0, z0, x1, z1, c) => this.at((x0 + x1) / 2, (z0 + z1) / 2) && this.bucket(this.mats.marking).flat(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), y, 0.1, c);
    // avenues (along z, x = c): centre lines and parking lanes between the crossings
    for (let k = 0; k <= NX; k++) {
      const c = roadX(k);
      for (let s = 0; s < NZ; s++) {
        const a = roadZ(s) + 10.5, b = roadZ(s + 1) - 10.5;
        strip(c - 0.22, a, c - 0.1, b, yellow);
        strip(c + 0.1, a, c + 0.22, b, yellow);
        for (const o of [-3.55, 3.45]) strip(c + o, a, c + o + 0.1, b, white);
      }
    }
    // streets (along x, z = c)
    for (let k = 0; k <= NZ; k++) {
      const c = roadZ(k);
      for (let s = 0; s < NX; s++) {
        const a = roadX(s) + 10.5, b = roadX(s + 1) - 10.5;
        strip(a, c - 0.22, b, c - 0.1, yellow);
        strip(a, c + 0.1, b, c + 0.22, yellow);
        for (const o of [-3.55, 3.45]) strip(a, c + o, b, c + o + 0.1, white);
      }
    }
    // crosswalks and stop lines around every crossing (k, s): x = c, z = C
    for (let k = 0; k <= NX; k++)
      for (let s = 0; s <= NZ; s++) {
        const c = roadX(k), C = roadZ(s);
        for (const dir of [-1, 1]) {
          // across the avenue (walkers go along x)
          if ((dir < 0 && s > 0) || (dir > 0 && s < NZ) || k % 3 === 1) {
            for (let t = -5.5; t < 5.5; t += 1.1) strip(c + t, C + dir * 6.3, c + t + 0.55, C + dir * 9.7, white);
            const sl = C + dir * 10.3;
            if (dir < 0) strip(c - 5.9, sl - 0.2, c, sl + 0.2, white);
            else strip(c, sl - 0.2, c + 5.9, sl + 0.2, white);
          }
          if ((dir < 0 && k > 0) || (dir > 0 && k < NX)) {
            for (let t = -5.5; t < 5.5; t += 1.1) strip(c + dir * 6.3, C + t, c + dir * 9.7, C + t + 0.55, white);
            const sl = c + dir * 10.3;
            if (dir < 0) strip(sl - 0.2, C, sl + 0.2, C + 5.9, white);
            else strip(sl - 0.2, C - 5.9, sl + 0.2, C, white);
          }
        }
      }
    // the airport road: from the town's west edge to the terminal
    for (let x = roadX(0) - 10.5; x > AIRPORT.x1 - 40; x -= 6) strip(x - 3, -0.1, x, 0.1, white);
  }

  signalsAt() {
    for (let ix = 0; ix <= NX; ix++)
      for (let iz = 0; iz <= NZ; iz++) {
        const C = [roadX(ix), roadZ(iz)];
        const approaches = [];
        const link = [1, 4, 7].includes(ix);
        if (iz > 0 || link) approaches.push([0, 1]); // coming from the north, driving +z
        if (iz < NZ || link) approaches.push([0, -1]);
        if (ix > 0) approaches.push([1, 0]);
        if (ix < NX) approaches.push([-1, 0]);
        if (approaches.length < 3) continue;
        for (const [dx, dz] of approaches) {
          const rx = -dz, rz = dx; // driver's right
          const px = C[0] - dx * 6.8 + rx * 6.8, pz = C[1] - dz * 6.8 + rz * 6.8;
          const rot = Math.atan2(dx, dz);
          this.at(px, pz);
          this.signals.push({ ix, iz, axis: dz !== 0 ? 'ns' : 'ew', px, pz, rot });
          this.streetProp('signal', px, 0.15, pz, rot, 0.22, 6, { sig: this.signals.length - 1 });
        }
      }
  }

  // signal phase: 0-14 s north/south green, then yellow, all red, east/west green ...
  phase(ix, iz, t = this.time) {
    const p = mod(t + ((ix * 7 + iz * 13) % 6) * 6, 36);
    const ns = p < 14 ? 'G' : p < 17 ? 'Y' : 'R';
    const ew = p >= 18 && p < 32 ? 'G' : p >= 32 && p < 35 ? 'Y' : 'R';
    return { ns, ew, p };
  }
  // seconds of green left for traffic on this axis (0 if not green)
  greenLeft(ix, iz, axis, t = this.time) {
    const { p } = this.phase(ix, iz, t);
    if (axis === 'ns') return p < 14 ? 14 - p : 0;
    return p >= 18 && p < 32 ? 32 - p : 0;
  }

  // trees and scrub on the land round the town (in clumps), off the roads, the airport and the base
  countryside(r) {
    const free = (x, z, pad) => {
      if (x > BEACH_X - 20) return false;
      if (x > X0 - PITCH - 10 - pad && z > Z0 - PITCH - 10 - pad && z < ZE + PITCH + 10 + pad) return false; // the town
      if (x > AIRPORT.x0 - pad && x < AIRPORT.x1 + pad && z > AIRPORT.z0 - pad && z < AIRPORT.z1 + pad) return false;
      if (x > BASE.x0 - pad && x < BASE.x1 + pad && z > BASE.z0 - pad && z < BASE.z1 + pad) return false;
      if (Math.abs(hwDist(x, z)) < HWY.HW + 8 + pad) return false;
      if (!hillFree(x, z, pad + 2)) return false;
      if (onRail(x, z, 6 + pad)) return false;
      if (nearRibbon(x, z, 5 + pad) || (x > SPEEDWAY.x0 - 10 && x < SPEEDWAY.x1 + 10 && z < SPEEDWAY.z1 + 10)) return false;
      if (LINKS.some((L) => x > L.x0 - 6 - pad && x < L.x1 + 6 + pad && z > L.z0 - 6 - pad && z < L.z1 + 6 + pad)) return false;
      return true;
    };
    const n = this.q.low ? 260 : 520;
    for (let k = 0; k < n; k++) {
      const cx = r.range(BOUNDS.x0 - 300, BEACH_X), cz = r.range(BOUNDS.z0 - 300, BOUNDS.z1 + 300);
      if (!free(cx, cz, 10)) continue;
      const m = r.int(4, 12), spread = r.range(14, 40);
      for (let i = 0; i < m; i++) {
        const x = cx + r.range(-spread, spread), z = cz + r.range(-spread, spread);
        if (!free(x, z, 2)) continue;
        this.at(x, z);
        if (r() < 0.3) this.palm(x, -0.06, z, r);
        else {
          this.inst.tree.add(x, -0.08, z, r() * 6.28, r.range(0.8, 1.7));
          this.addCircle(x, z, 0.35, 5);
        }
      }
    }
  }

  // ------------------------------------------------------------------ beach & pier
  beach(r) {
    // sand that slopes into the sea
    this.at(PROM_X, 0);
    const x0 = BEACH_X, x1 = 520, z0 = -3560, z1 = 3560;
    const nx = 60, nz = 298;
    const pos = [], uv = [], colr = [], idx = [];
    const c = new THREE.Color();
    for (let zi = 0; zi <= nz; zi++)
      for (let xi = 0; xi <= nx; xi++) {
        const t = xi / nx;
        const x = x0 + (x1 - x0) * Math.pow(t, 1.4), z = z0 + ((z1 - z0) * zi) / nz;
        const y = sandH(x) + (x > BEACH_X + 3 && x < WATERLINE - 4 ? Math.sin(z * 0.05 + x * 0.1) * 0.04 : 0);
        pos.push(x, y, z);
        uv.push(x / 6, z / 6);
        const wet = clamp((x - (WATERLINE - 7)) / 6, 0, 1);
        c.setRGB(1, 1, 1).lerp(new THREE.Color(0.62, 0.55, 0.45), wet);
        if (x > WATERLINE + 2) c.setRGB(0.55, 0.52, 0.42);
        colr.push(c.r, c.g, c.b);
      }
    for (let zi = 0; zi < nz; zi++)
      for (let xi = 0; xi < nx; xi++) {
        const a = zi * (nx + 1) + xi, b = a + nx + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.mats.sand);
    m.receiveShadow = true;
    this.scene.add(m);

    // promenade (raised walk between the boulevard and the sand)
    const PZ = ZE + 18; // the promenade runs the length of the town
    this.sidewalkBlock(PROM_X, -PZ, BEACH_X, PZ);
    this.sidewalkBlock(246, -PZ, PROM_X, Z0 - 6);
    this.sidewalkBlock(246, ZE + 6, PROM_X, PZ);
    for (let z = Z0 + 8; z <= ZE - 8; z += 12) {
      this.at(PROM_X, z);
      if (Math.abs(z) < 8 || (z > PORT.z0 - 6 && z < PORT.z1 + 6)) continue;
      this.palm(PROM_X + 1.1, 0.15, z + r.range(-1, 1), r);
      if (Math.abs(z % 36) < 1) {
        this.lamp(PROM_X + 1.0, 0.15, z + 6, Math.PI);
      }
      if (Math.abs(z % 24) < 1) {
        this.inst.bench.add(BEACH_X - 0.7, 0.15, z + 4, Math.PI / 2);
        this.addCircle(BEACH_X - 0.7, z + 4, 0.55, 0.9);
        for (const s of [-0.45, 0.45]) this.benches.push({ x: BEACH_X - 0.7, z: z + 4 + s, y: 0.15, rot: Math.PI / 2, h: 0.46 });
      }
    }
    // umbrellas, loungers and towels in groups
    const umbrellaCols = [['#ff5d73', '#ffffff'], ['#2ec4b6', '#ffffff'], ['#ffbf46', '#ff7b54'], ['#3a86ff', '#ffffff'], ['#8338ec', '#ff006e']];
    this.umbrellaGeos = umbrellaCols.map((c) => P.umbrellaGeometry(c));
    this.umbrellaInst = umbrellaCols.map(() => new Standing());
    for (let z = Z0 + 6; z < BEACH_Z.z1; z += r.range(7, 13)) {
      if (Math.abs(z) < 12) continue;
      this.at(PROM_X, z);
      const x = r.range(282, 312);
      const u = r.int(0, umbrellaCols.length - 1);
      this.umbrellaInst[u].add(x, sandH(x) - 0.1, z, r() * 6.28);
      this.addCircle(x, z, 0.12, 2);
      const ly = sandH(x + 1.2);
      if (r() < 0.7) {
        this.inst.lounger.add(x + 1.3, ly, z - 0.8, -Math.PI / 2 + r.range(-0.2, 0.2)).tint = r.pick(['#2a9d8f', '#e76f51', '#f4a261', '#264653', '#e9c46a']);
        this.benches.push({ x: x + 1.3, z: z - 0.8, y: ly, rot: Math.PI / 2, h: 0.33, lie: true });
      }
      if (r() < 0.8) this.towels.push({ x: x + r.range(-1.8, 1.8), z: z + r.range(1, 2.6), y: sandH(x) + 0.02, rot: Math.PI / 2 + r.range(-0.3, 0.3) });
    }
    // lifeguard towers
    const lg = ['#ff9ec7', '#8fe3cf', '#ffe066', '#9ec9ff', '#c5a3ff', '#ffb38a', '#a3f7b5'];
    [-1200, -1115, -1030, -950, -870, -790, -700, -610, -520, -430, -290, -200, -110, 60, 150, 225, 310, 440, 530, 620, 710, 790, 870].forEach((z, k) => {
      const x = 300;
      const m2 = new THREE.Mesh(P.lifeguardGeometry(lg[k % lg.length], this.q.low), this.mats.trim);
      m2.position.set(x, sandH(x), z);
      m2.castShadow = m2.receiveShadow = true;
      this.put(m2);
      this.addBox(x - 1.4, z - 1.4, x + 1.6, z + 1.4, 1.7, -1);
    });
    // beach bar next to the pier
    this.beachBar(r);
    // rock groynes at the ends of the beach
    for (const s of [-1, 1]) {
      this.at(PROM_X, s * ZE);
      for (let x = BEACH_X; x < 420; x += 3) {
        const z = s * (ZE + 12 + r.range(0, 2));
        const h = r.range(0.8, 1.8);
        this.trim.obox(x, sandH(x) + h / 2 - 0.3, z, r.range(2.5, 4), h + 0.6, r.range(3, 5), r() * 0.6, col('#6f6a63', 0.12, r));
      }
    }
    this.zones.beach = { x0: 272, z0: Z0 + 4, x1: 322, z1: BEACH_Z.z1 };
  }

  beachBar(r) {
    const x = 296, z = 22;
    this.at(x, z);
    const gb = this.trim;
    const wood = col('#8a6240'), dark = col('#4a3524'), thatch = col('#c9a56a');
    gb.box(x - 4, sandH(x), z - 3, x + 4, sandH(x) + 1.1, z + 3, wood);
    gb.box(x - 4.2, sandH(x) + 1.1, z - 3.2, x + 4.2, sandH(x) + 1.25, z + 3.2, dark);
    for (const [dx, dz] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) gb.box(x + dx - 0.12, sandH(x), z + dz - 0.12, x + dx + 0.12, sandH(x) + 3.4, z + dz + 0.12, dark);
    // on the counter: a coffee machine, a blender, glasses and bottles, and a menu beside it
    const Mb = new THREE.Matrix4().makeTranslation(x, sandH(x) + 1.25, z);
    const put = (name, px, pz, rot, size, cols) => Kb.add(gb, name, { M: Mb, at: [px, 0, pz], rot: [0, rot, 0], size, cols });
    put('kitchenCoffeeMachine', -3, 2.8, 0, [0.46, 0.5, 0.42], ['#8d969c', '#dfeaec', '#ffffff']);
    put('kitchenBlender', 2.4, 2.8, 0, [0.24, 0.46, 0.22], ['#ff9f6b', '#8d969c']);
    put('kitchenBlender', -2.2, -2.8, Math.PI, [0.24, 0.46, 0.22], ['#8fe3a0', '#8d969c']);
    put('speaker', 3.5, -2.7, Math.PI, [0.34, 0.9, 0.3], ['#4a3524', '#2a2d30']);
    put('plantSmall1', 3.4, 2.7, 0, [0.36, 0.56, 0.36], ['#c8643c', '#3c7a3a']);
    put('paneling', -3.95, 0, -Math.PI / 2, [1.0, 1.5, 0.08], ['#2b3a34']);
    for (let k = 0; k < 9; k++) gb.cyl(x - 1.4 + k * 0.32, sandH(x) + 1.25, z + 2.85, 0.045, k % 3 ? 0.06 : 0.03, k % 3 ? 0.16 : 0.34, col(['#2f6a3a', '#ffd6a0', '#bfe3ee'][k % 3]), 6);
    // the front of the bar: panels all the way round
    for (let k = 0; k < 8; k++) {
      const u = -3.5 + k;
      for (const s of [-1, 1]) Kb.add(gb, 'paneling', { M: Mb, at: [u, -1.25, s * 3.0], rot: [0, s > 0 ? 0 : Math.PI, 0], size: [1, 1.1, 0.07], cols: [k % 2 ? '#9a7048' : '#7d5838'] });
      if (k < 6) for (const s of [-1, 1]) Kb.add(gb, 'paneling', { M: Mb, at: [s * 4, -1.25, k - 2.5], rot: [0, (s * Math.PI) / 2, 0], size: [1, 1.1, 0.07], cols: [k % 2 ? '#9a7048' : '#7d5838'] });
    }
    const roof = new THREE.ConeGeometry(7, 1.8, 4, 1);
    roof.rotateY(Math.PI / 4);
    gb.addGeometry(roof, new THREE.Matrix4().makeTranslation(x, sandH(x) + 4.2, z), thatch);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const sx = x + Math.cos(a) * 5.2, sz = z + Math.sin(a) * 4.6;
      Kb.add(gb, 'stoolBar', { M: new THREE.Matrix4().makeTranslation(sx, sandH(sx), sz), size: [0.46, 0.75, 0.46], light: true, cols: ['#5b4330', NEON[k % NEON.length]] });
      this.benches.push({ x: sx, z: sz, y: sandH(sx), rot: Math.atan2(x - sx, z - sz), h: 0.75, stool: true });
    }
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      this.neonTubes.box(x + Math.cos(a) * 6 - 0.08, sandH(x) + 3.3, z + Math.sin(a) * 6 - 0.08, x + Math.cos(a) * 6 + 0.08, sandH(x) + 3.46, z + Math.sin(a) * 6 + 0.08, col(NEON[k % NEON.length]));
    }
    const t = T.neonText('Sandbar', '#3df2ff', { w: 1024, h: 256 });
    const mm = new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.neonSigns.push(mm);
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), mm);
    sp.position.set(x - 4.6, sandH(x) + 3.0, z);
    sp.rotation.y = -Math.PI / 2;
    this.put(sp);
    this.addBox(x - 4, z - 3, x + 4, z + 3, 1.2, -1);
    // warm light over the bar at night (not on phones: every light costs on small GPUs)
    if (!this.q.low) {
      this.barLight = new THREE.PointLight(0xffb36b, 0, 22, 1.6);
      this.barLight.position.set(x, sandH(x) + 3.2, z);
      this.scene.add(this.barLight);
    }
    this.bar = { x, z, y: sandH(x) };
  }

  pier(r) {
    const gb = new GB(true);
    const plank = col('#9c7a55'), dark = col('#5f4a35'), rail = col('#f3efe6');
    const { x0, x1, hw, endX, endHW } = PIER;
    // deck in planks
    for (let x = x0; x < x1; x += 1.0) {
      const y0 = pierH(x), y1 = pierH(Math.min(x + 1, x1));
      const c = col('#9c7a55', 0.08, r);
      const zz = x >= endX ? endHW : hw;
      gb.quad([x, y0 + 0.1, zz], [x + 0.96, y1 + 0.1, zz], [x + 0.96, y1 + 0.1, -zz], [x, y0 + 0.1, -zz], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1], c);
      // front edge of each plank, for the ramp
      gb.quad([x + 0.96, y1 - 0.15, zz], [x + 0.96, y1 - 0.15, -zz], [x + 0.96, y1 + 0.1, -zz], [x + 0.96, y1 + 0.1, zz], [1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1], dark);
    }
    void plank;
    // side beams, rails and pilings
    for (const s of [-1, 1]) {
      for (let x = x0; x < x1; x += 4) {
        const zz = x >= endX ? endHW : hw;
        const y = pierH(x);
        gb.box(x - 0.08, y + 0.1, s * zz - 0.08, x + 0.08, y + 1.15, s * zz + 0.08, rail);
        if (x > PIER.ramp) gb.box(x - 0.22, sandH(x) - 0.5, s * zz - 0.22, x + 0.22, y + 0.1, s * zz + 0.22, dark);
      }
      for (let x = x0; x < x1; x += 1) {
        const zz = x >= endX ? endHW : hw;
        const y = pierH(x), y1 = pierH(Math.min(x1, x + 1));
        gb.quad([x, y + 1.05, s * zz], [x + 1, y1 + 1.05, s * zz], [x + 1, y1 + 1.15, s * zz], [x, y + 1.15, s * zz], [0, 0, s], [0, 0], [1, 0], [1, 1], [0, 1], rail);
        gb.quad([x + 1, y1 + 1.05, s * zz], [x, y + 1.05, s * zz], [x, y + 1.15, s * zz], [x + 1, y1 + 1.15, s * zz], [0, 0, -s], [0, 0], [1, 0], [1, 1], [0, 1], rail);
      }
    }
    for (let x = PIER.ramp; x < x1; x += 6) gb.box(x - 0.2, sandH(x) - 0.5, -0.2, x + 0.2, PIER.deck, 0.2, dark);
    const m = new THREE.Mesh(lean(gb.geometry()), this.mats.wood);
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
    // rails block the sides
    for (let x = x0; x < endX; x += 6) {
      this.addBox(x, -hw - 0.3, x + 6, -hw + 0.12, PIER.deck + 1.2, -3);
      this.addBox(x, hw - 0.12, x + 6, hw + 0.3, PIER.deck + 1.2, -3);
    }
    this.addBox(endX, -endHW - 0.3, x1, -endHW + 0.12, 3, -3);
    this.addBox(endX, endHW - 0.12, x1, endHW + 0.3, 3, -3);
    this.addBox(x1 - 0.12, -endHW, x1 + 0.3, endHW, 3, -3);
    this.at(x1, 0);
    for (let x = PIER.ramp + 10; x < x1; x += 22) {
      this.lamp(x, PIER.deck + 0.1, -hw + 0.3, Math.PI / 2, false, [x, -hw + 0.3 + 1.95]);
      this.inst.bench.add(x + 6, PIER.deck + 0.1, hw - 0.6, 0);
      this.addCircle(x + 6, hw - 0.6, 0.55, 2);
      for (const s of [-0.45, 0.45]) this.benches.push({ x: x + 6 + s, z: hw - 0.6, y: PIER.deck + 0.1, rot: 0, h: 0.46 });
    }
    this.zones.pier = { x0: PIER.ramp + 2, z0: -hw + 1, x1: x1 - 2, z1: hw - 1 };
  }

  // ------------------------------------------------------------------ navigation for pedestrians
  navigation() {
    const nodes = this.nodes;
    const key = new Map();
    const node = (x, z, kind = 'corner') => {
      const k = Math.round(x * 10) + ':' + Math.round(z * 10);
      if (key.has(k)) return key.get(k);
      const n = { id: nodes.length, x, z, kind, links: [] };
      nodes.push(n);
      key.set(k, n);
      return n;
    };
    const link = (a, b, cross = null) => {
      if (!a || !b || a === b) return;
      if (a.links.some((l) => l.to === b)) return;
      a.links.push({ to: b, cross });
      b.links.push({ to: a, cross });
    };
    const inside = (x, z) => x >= roadX(-1) && x <= 268 && z >= BOUNDS.z0 && z <= BOUNDS.z1;
    const corners = {};
    for (let j = -1; j <= NZ; j++)
      for (let i = -1; i < NX; i++) {
        const X0 = roadX(i) + 6, X1 = roadX(i + 1) - 6, Z0 = roadZ(j) + 6, Z1 = roadZ(j + 1) - 6;
        const c = {
          nw: inside(X0 + 2, Z0 + 2) ? node(X0 + 2, Z0 + 2) : null,
          ne: inside(X1 - 2, Z0 + 2) ? node(X1 - 2, Z0 + 2) : null,
          se: inside(X1 - 2, Z1 - 2) ? node(X1 - 2, Z1 - 2) : null,
          sw: inside(X0 + 2, Z1 - 2) ? node(X0 + 2, Z1 - 2) : null,
        };
        corners[i + ',' + j] = c;
        link(c.nw, c.ne);
        link(c.ne, c.se);
        link(c.se, c.sw);
        link(c.sw, c.nw);
      }
    const C = (i, j) => corners[i + ',' + j] || {};
    for (let j = -1; j <= NZ; j++)
      for (let i = -1; i < NX; i++) {
        const a = C(i, j);
        if (i + 1 < NX) {
          const b = C(i + 1, j);
          link(a.ne, b.nw, { ix: i + 1, iz: j, axis: 'ew' });
          link(a.se, b.sw, { ix: i + 1, iz: j + 1, axis: 'ew' });
        }
        const b = C(i, j + 1);
        link(a.sw, b.nw, { ix: i, iz: j + 1, axis: 'ns' });
        link(a.se, b.ne, { ix: i + 1, iz: j + 1, axis: 'ns' });
      }
    // a crossing only waits for the lights where it really crosses a road
    for (const n of nodes)
      for (const l of n.links) {
        const c = l.cross;
        if (!c) continue;
        const mx = (n.x + l.to.x) / 2, mz = (n.z + l.to.z) / 2;
        if (!isRoad(mx, mz) || c.ix < 0 || c.ix > NX || c.iz < 0 || c.iz > NZ) l.cross = null;
      }
    // promenade along the beach
    const prom = [];
    const pz = [Z0 - 8];
    for (let j = 0; j < NZ; j++) pz.push(roadZ(j) + 8, roadZ(j + 1) - 8);
    pz.push(ZE + 8, 0);
    pz.sort((a, b) => a - b);
    for (const z of pz) prom.push(node(262, z, 'prom'));
    for (let k = 0; k < prom.length - 1; k++) link(prom[k], prom[k + 1]);
    for (let j = 0; j < NZ; j++) {
      const h = C(NX - 1, j);
      link(h.ne, node(262, roadZ(j) + 8, 'prom'), { ix: NX, iz: j, axis: 'ew' });
      link(h.se, node(262, roadZ(j + 1) - 8, 'prom'), { ix: NX, iz: j + 1, axis: 'ew' });
    }
    link(C(NX - 1, -1).se, node(262, Z0 - 8, 'prom'));
    link(C(NX - 1, NZ).ne, node(262, ZE + 8, 'prom'));
    this.promNodes = prom;
    this.pierNode = node(262, 0, 'prom');
    const cell = (ch) => {
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (district(i, j) === ch) return C(i, j);
      return {};
    };
    const park = cell('P');
    this.parkNodes = [park.nw, park.ne, park.se, park.sw].filter(Boolean);
    const plaza = cell('Q');
    this.plazaNodes = [plaza.nw, plaza.ne, plaza.se, plaza.sw].filter(Boolean);
    if (this.onNav) this.onNav(node, link, C); // the airport
    for (const n of nodes) n.links = n.links.filter((l) => l.to);
  }

  // ------------------------------------------------------------------ build everything
  async build(progress) {
    const r = rng(2026 + 1447 * 0x6d2b79f5 + CITY.seed);
    this.makeMaterials();
    this.registerBuildings();
    this.hotelCount = 0;
    this.beacons = standing(([x, y, z]) => { const [wx, wz, dy] = lifted(x, z); return [wx, y + dy, wz]; });
    progress('Painting the streets', 0.18);
    await nextFrame();
    // the lie of the land first: hills, with the roads and the lots of the hill districts cut into them
    initTerrain();
    planRoads();
    plan();
    setGround(ground);
    // tarmac on the streets, draped over the slopes
    {
      const T1 = [Z0 - 6, ZE + 6];
      for (let k = 0; k <= NX; k++)
        for (let j = 0; j <= NZ; j++) {
          this.at(roadX(k), roadZ(j));
          const gb = this.bucket(this.mats.asphalt);
          gb.flat(roadX(k) - 6, roadZ(j) - 6, roadX(k) + 6, Math.min(roadZ(j) + 78, T1[1]), 0, 0.1);
          if (k < NX) gb.flat(roadX(k) + 6, roadZ(j) - 6, roadX(k + 1) - 6, roadZ(j) + 6, 0, 0.1);
        }
      this.at(X0 - 40, 0);
      this.bucket(this.mats.asphalt).flat(AIRPORT.x1, -6, X0 - 6, 6, 0, 0.1);
    }
    this.mats.land = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.mats.grass.map, normalMap: this.mats.grass.normalMap, roughness: 1 });
    T.varied(this.mats.land, { macro: 0.7, detail: this.q.low ? 0 : 0.5, big: 0.071 });
    this.markings();

    progress('Raising the buildings', 0.25);
    await nextFrame();
    // (the streets that were there before the town grew come first, with the same random numbers as then:
    // every house still stands where it stood)
    for (let j = OLD_ROW; j < OLD_ROW + OLD_ROWS; j++) {
      for (let i = -1; i < NX; i++) this.block(i, j, r);
      if (j % 2) await nextFrame();
    }
    // (then the rows from the first time it grew, with the ring round the town, in the order they were built)
    const rNew = rng(7117 + CITY.seed), a = OLD_ROW, b = OLD_ROW + OLD_ROWS;
    for (const j of [-1, a - 3, a - 2, a - 1, b, b + 1, b + 2, NZ]) {
      for (let i = -1; i < NX; i++) this.block(i, j, rNew);
      if (j % 2) await nextFrame();
    }
    // and last the newest ones
    const rTop = rng(5309 + CITY.seed);
    for (const j of [0, 1, 2, b + 3, b + 4, b + 5]) {
      for (let i = -1; i < NX; i++) this.block(i, j, rTop);
      if (j % 2) await nextFrame();
    }
    // the ends of the streets that lead out of town are paved over (but for the airport road and the
    // three avenues that go on out to the highway)
    const pave = (x0, z0, x1, z1) => {
      this.sidewalkBlock(x0, z0, x1, z1);
      this.raise(x0, z0, x1, z1, 0.15);
    };
    for (let k = 0; k < NX; k++) {
      const c = roadX(k);
      if (LINKS.some((L) => L.axis === 'z' && c > L.x0 && c < L.x1)) continue;
      this.at(c, Z0 - 40);
      pave(c - 6, Z0 - 78, c + 6, Z0 - 6);
      this.at(c, ZE + 40);
      pave(c - 6, ZE + 6, c + 6, ZE + 78);
    }
    for (let k = 0; k <= NZ; k++) {
      const c = roadZ(k);
      this.at(X0 - 40, c);
      if (Math.abs(c) > 1) pave(roadX(-1) - 6, c - 6, X0 - 6, c + 6);
    }
    // a strip between the warehouses and the airport fence
    this.at(roadX(-1), -200);
    pave(AIRPORT.x1, Z0 - 78, roadX(-1) + 6, -6);
    this.at(roadX(-1), 200);
    pave(AIRPORT.x1, 6, roadX(-1) + 6, ZE + 78);
    New.streetLife(this);
    progress('Planting palm trees', 0.4);
    await nextFrame();
    this.signalsAt();
    this.beach(r);
    this.pier(r);
    this.navigation();

    // parking spots along the curbs (cars.js decides which are used)
    for (let k = 0; k <= NX; k++)
      for (let s = 0; s < NZ; s++) {
        const c = roadX(k);
        const a = roadZ(s) + 14, b = roadZ(s + 1) - 14;
        // right-hand traffic: cars park facing the way their side of the road drives
        for (let d = a; d < b; d += 6.5) {
          this.parking.push({ x: c - 4.75, z: d + 3, rot: 0 });
          this.parking.push({ x: c + 4.75, z: d + 3, rot: Math.PI });
        }
      }
    for (let k = 0; k <= NZ; k++)
      for (let s = 0; s < NX; s++) {
        const c = roadZ(k);
        const a = roadX(s) + 14, b = roadX(s + 1) - 14;
        for (let d = a; d < b; d += 6.5) {
          this.parking.push({ x: d + 3, z: c - 4.75, rot: -Math.PI / 2 });
          this.parking.push({ x: d + 3, z: c + 4.75, rot: Math.PI / 2 });
        }
      }
    progress('Shaping the hills', 0.45);
    await nextFrame();
    if (this.onBuild) await this.onBuild(r); // the airport
    for (const b of this.builders) await b(r); // the highway, the base
    this.countryside(r);

    // ------- walls and floors: one mesh per material
    for (const [mat, gb] of this.buckets) {
      if (!gb.count) continue;
      const m = new THREE.Mesh(lean(gb.geometry()), mat);
      m.castShadow = mat !== this.mats.sidewalk && mat !== this.mats.grass && !mat.userData.noShadow;
      m.receiveShadow = true;
      this.scene.add(m);
    }
    this.buckets.clear();
    setGround(null);
    this.facades.build(this.scene, this.mats);
    this.farGround();
    // ------- every square becomes a group of meshes
    const geos = {
      lamp: P.lampGeometry(), lens: P.lampLensGeometry(), bench: P.benchGeometry(), bin: P.binGeometry(), hydrant: P.hydrantGeometry(),
      lampFar: P.lampGeometry(true), signalFar: P.signalGeometry(true), benchFar: P.benchGeometry(true),
      signal: P.signalGeometry(), tree: P.treeGeometry(7), treeFar: P.treeGeometry(7, 1), cafe: {}, lounger: {}, cafeFar: {}, loungerFar: {},
    };
    // props further off than the next square or so are drawn with fewer triangles (see cull)
    const near = (m, geo, far) => {
      if (m) m.userData.near = [geo, far, this.q.low ? 1 : 28];
      return m;
    };
    const pm = P.palmMaterials();
    const palms = [];
    const palmsFar = [], palmsTiny = [];
    for (let v = 0; v < this.palmVariants; v++) {
      palms.push(P.palmGeometry(300 + v * 17));
      palmsFar.push(P.palmGeometry(300 + v * 17, 1));
      palmsTiny.push(P.palmGeometry(300 + v * 17, 2));
    }
    progress('Growing palms', 0.5);
    await nextFrame();
    const small = { shadow: !this.q.low }; // benches, bins, chairs: their shadows are a luxury on phones
    for (const R of this.regions.values()) {
      const G = new THREE.Group();
      const add = (m, far) => {
        if (!m) return;
        if (far) m.userData.far = far;
        G.add(m);
      };
      const addLod = (m, far, dist, tiny = null) => {
        if (!m) return;
        const F = new THREE.InstancedMesh(far, m.material, m.count), L = [null, null, dist];
        F.castShadow = false; // (they are further away than the shadows reach)
        F.receiveShadow = m.receiveShadow;
        // (the size of all of them together, whichever mesh they are in at the moment)
        F.boundingSphere = m.boundingSphere.clone();
        m.computeBoundingBox();
        F.boundingBox = m.boundingBox.clone();
        if (m.instanceColor) F.setColorAt(0, new THREE.Color());
        F.userData.farOf = m;
        Object.assign(L, { low: far, tiny, far: F, all: m.instanceMatrix.array.slice(), colors: m.instanceColor && m.instanceColor.array.slice() });
        m.userData.lod = L;
        G.add(m, F);
      };
      for (const [list, far] of [[R.trims, 0], [R.mids, this.q.low ? 240 : 420]])
        for (const gb of list) {
          if (!gb.count) continue;
          const trim = new THREE.Mesh(lean(gb.geometry({ uv: false })), this.mats.trim);
          trim.castShadow = trim.receiveShadow = true;
          if (far) trim.userData.own = trim.geometry.boundingBox; // (its own distance counts, not the square's)
          add(trim, far);
        }
      if (R.fine.count) {
        const fine = new THREE.Mesh(lean(R.fine.geometry({ uv: false })), this.mats.trim);
        fine.receiveShadow = true;
        add(fine, this.q.low ? 95 : 170);
      }
      for (const [mat, gb] of R.mats) {
        if (!gb.count) continue;
        const u = mat.userData, m = new THREE.Mesh(lean(gb.geometry({ uv: !!mat.map })), mat);
        m.castShadow = !u.noShadow;
        m.receiveShadow = true;
        if (u.swap) m.userData.swap = u.swap;
        add(m, u.far);
      }
      R.mats = R.fine = null;
      if (R.neon.count) G.add(new THREE.Mesh(lean(R.neon.geometry({ uv: false })), this.mats.neonTube));
      if (R.metal.count) {
        const metal = new THREE.Mesh(lean(R.metal.geometry({ uv: false })), this.mats.metal);
        // fire escapes and railings: thin shadows are a luxury on phones
        metal.castShadow = !this.q.low;
        metal.receiveShadow = true;
        add(metal, 300);
      }
      // the meshes have their own copies now: let the big build arrays go (phones need the memory)
      R.trims = R.mids = R.neon = R.metal = null;
      // instanced props
      const I = R.inst;
      add(near(I.lamp.mesh(geos.lamp, this.mats.metal), geos.lamp, geos.lampFar), 420);
      add(I.lamp.mesh(geos.lens, this.mats.lens, { shadow: false }), 420);
      add(near(I.bench.mesh(geos.bench, this.mats.trim, small), geos.bench, geos.benchFar), this.q.low ? 110 : 160);
      add(I.bin.mesh(geos.bin, this.mats.trim, small), 140);
      add(I.hydrant.mesh(geos.hydrant, this.mats.trim, small), 140);
      add(near(I.signal.mesh(geos.signal, this.mats.metal), geos.signal, geos.signalFar), 300);
      {
        const m = I.tree.mesh(geos.tree, this.mats.foliage);
        addLod(m, geos.treeFar, this.q.low ? 45 : 90);
      }
      // cafe sets and loungers come in a few colours: one mesh per colour
      for (const [kind, make, def] of [['cafe', P.cafeSetGeometry, '#ffffff'], ['lounger', P.loungerGeometry, '#2a9d8f']]) {
        const by = {};
        for (const it of I[kind].list) (by[it.tint || def] = by[it.tint || def] || new P.Instancer()).list.push(it);
        for (const c in by) {
          const a = (geos[kind][c] = geos[kind][c] || make(c)), b = (geos[kind + 'Far'][c] = geos[kind + 'Far'][c] || make(c, true));
          add(near(by[c].mesh(a, this.mats.trim, small), a, b), this.q.low ? 100 : 160);
        }
      }
      for (let v = 0; v < this.palmVariants; v++) {
        for (const part of ['trunk', 'fronds']) {
          const m = I['palm' + v].mesh(palms[v][part], part === 'trunk' ? pm.bark : pm.frond);
          addLod(m, palmsFar[v][part], this.q.low ? 45 : 90, palmsTiny[v][part]);
        }
      }
      if (!G.children.length) continue;
      this.scene.add(G);
      R.group = G;
      R.box = new THREE.Box3().setFromObject(G);
      G.updateMatrixWorld(true);
      G.updateMatrixWorld = () => {}; // (nothing in here ever moves: no need to work out where it is every time)
    }
    const add = (m) => m && this.scene.add(m);
    this.umbrellaInst.forEach((ins, k) => add(ins.mesh(this.umbrellaGeos[k], this.mats.trim)));
    // towels (random colours)
    const tw = new P.Instancer();
    for (const t of this.towels) tw.add(t.x, t.y, t.z, t.rot, 1, new THREE.Color().setHSL(Math.random(), 0.7, 0.55));
    add(tw.mesh(P.towelGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.95 }), { shadow: false }));


    // signal lenses: 3 per head
    const lensGeo = new THREE.CircleGeometry(0.15, 10).rotateY(Math.PI);
    this.lensInst = new THREE.InstancedMesh(lensGeo, this.mats.signal, this.signals.length * 3);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    this.signals.forEach((s, k) => {
      q.setFromEuler(e.set(0, s.rot, 0));
      P.SIGNAL_LENS.forEach((lp, li) => {
        v3.set(lp[0], lp[1] + 0.15, lp[2] - 0.02).applyQuaternion(q).add(new THREE.Vector3(s.px, ground(s.px, s.pz), s.pz));
        m4.compose(v3, q, one);
        this.lensInst.setMatrixAt(k * 3 + li, m4);
        this.lensInst.setColorAt(k * 3 + li, new THREE.Color(0.1, 0.1, 0.1));
      });
    });
    this.scene.add(this.lensInst);

    // pools of light under street lights (visible at night)
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), this.mats.pool, this.lights.length);
    this.lights.forEach(([x, z, y], k) => {
      m4.makeTranslation(x, groundHeight(x, z, y) + 0.03, z);
      pool.setMatrixAt(k, m4);
    });
    pool.renderOrder = 2;
    this.scene.add(pool);
    this.poolInst = pool;
    // red aircraft beacons on the towers
    const bg = new THREE.SphereGeometry(0.35, 8, 6);
    this.beaconMesh = new THREE.InstancedMesh(bg, this.mats.beacon, Math.max(1, this.beacons.length));
    this.beacons.forEach(([x, y, z], k) => this.beaconMesh.setMatrixAt(k, m4.makeTranslation(x, y, z)));
    this.scene.add(this.beaconMesh);
    this.findSmall();
    this.minimap();
  }

  // ------------------------------------------------------------------ per frame
  update(dt, night, time) {
    this.time = time;
    this.night = night;
    P.windTime.value += dt;
    const k = night;
    for (const m of this.allFacades) m.emissiveIntensity = k * (m.userData.family === 'glass' ? 1.1 : 0.95);
    for (const m of this.neonSigns) m.color.setScalar(0.35 + k * 2.4);
    if (this.adMat) this.adMat.emissiveIntensity = 0.05 + k * 0.75;
    this.mats.neonTube.color.setScalar(0.45 + k * 2.6);
    this.mats.lens.color.setRGB(0.6 + k * 3.2, 0.55 + k * 2.6, 0.45 + k * 1.8);
    this.mats.pool.opacity = k * 0.55;
    this.mats.beacon.color.setRGB(Math.sin(time * 3) > 0.6 ? 3 : 0.15, 0.02, 0.02);
    this.mats.pool3.emissiveIntensity = 0.3 + k * 1.2;
    if (this.barLight) this.barLight.intensity = k * 60;
    Hs.updateHouseMats(this, k);
    // traffic signal colours (only when they change)
    if (!this._sigT || time - this._sigT > 0.25) {
      this._sigT = time;
      const c = this._c || (this._c = new THREE.Color());
      const on = 2.2 + k * 2;
      this.signals.forEach((s, i) => {
        const st = this.phase(s.ix, s.iz)[s.axis];
        this.lensInst.setColorAt(i * 3, c.setRGB(st === 'R' ? on : 0.18, st === 'R' ? 0.08 : 0.02, 0.02));
        this.lensInst.setColorAt(i * 3 + 1, c.setRGB(st === 'Y' ? on : 0.18, st === 'Y' ? on * 0.65 : 0.12, 0.02));
        this.lensInst.setColorAt(i * 3 + 2, c.setRGB(0.02, st === 'G' ? on : 0.15, st === 'G' ? on * 0.6 : 0.08));
      });
      this.lensInst.instanceColor.needsUpdate = true;
    }
  }

  mapHouse(g, [x0, z0, x1, z1, h, poly], k) {
    const t = clamp(h / 120, 0, 1), b = this.mapBox;
    g.fillStyle = `rgb(${210 - t * 70},${200 - t * 70},${190 - t * 60})`;
    if (!poly) return g.fillRect((x0 - b.x0) * k, (z0 - b.z0) * k, (x1 - x0) * k, (z1 - z0) * k);
    g.beginPath();
    for (const [x, z] of poly) g.lineTo((x - b.x0) * k, (z - b.z0) * k);
    g.fill();
  }
  // top-down map picture for the minimap
  minimap() {
    const S = this.q.low ? 1540 : 2300; // (a canvas may be 4096 high at most on some phones)
    this.mapBox = { x0: BASE.x0 - 220, z0: BOUNDS.z0 - 20, size: 3300, depth: BOUNDS.z1 - BOUNDS.z0 + 40 };
    const c = T.canvas(S, Math.round((S * this.mapBox.depth) / this.mapBox.size));
    const g = c.getContext('2d');
    const k = S / this.mapBox.size;
    const X = (x) => (x - this.mapBox.x0) * k, Z = (z) => (z - this.mapBox.z0) * k;
    const rect = (x0, z0, x1, z1) => g.fillRect(X(x0), Z(z0), (x1 - x0) * k, (z1 - z0) * k);
    g.fillStyle = '#9aa476'; // the land
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#2a8fb5';
    rect(WATERLINE, -4000, 4000, 4000);
    g.fillStyle = '#e8d6a6';
    rect(BEACH_X, -4000, WATERLINE, 4000);
    for (const p of this.mapPainters) p(g, rect, k, 'land'); // (the hills first: the streets lie on top of them)
    g.fillStyle = '#3a3e46';
    rect(AIRPORT.x1, Z0 - 90, PROM_X, ZE + 90);
    for (const p of this.mapPainters) p(g, rect, k, 'under');
    g.fillStyle = '#9a968e';
    for (let j = -1; j <= NZ; j++)
      for (let i = -1; i < NX; i++) rect(roadX(i) + 6, roadZ(j) + 6, roadX(i + 1) - 6, roadZ(j + 1) - 6);
    rect(PROM_X, Z0 - 24, BEACH_X, ZE + 24);
    g.fillStyle = '#5c9a48';
    for (const p of [this.zones.park, this.zones.park2]) if (p) rect(p.x0, p.z0, p.x1, p.z1);
    if (this.drawAirportMap) this.drawAirportMap(g, rect, k);
    for (const f of this.footprints) this.mapHouse(g, f, k);
    g.fillStyle = '#8a6a46';
    g.fillRect(X(PIER.x0), Z(-PIER.hw), (PIER.x1 - PIER.x0) * k, PIER.hw * 2 * k);
    g.fillRect(X(PIER.endX), Z(-PIER.endHW), (PIER.x1 - PIER.endX) * k, PIER.endHW * 2 * k);
    for (const p of this.mapPainters) p(g, rect, k, 'over');
    this.mapCanvas = c;
  }
}
