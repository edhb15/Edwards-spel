// The lie of the land. One height field for the whole world, on a grid of 6 m: the hills in town,
// the big green hills north and south of it, and (on a coarse grid) the mountains far away.
// smooth(x, z) is the gentle shape that roads follow; ground(x, z) is the same with roads and
// house lots cut into it (hills.js does the cutting). Everything that is flat stays exactly 0: the
// beach, the airport, the air force base and the expressway.
import { X0, Z0, ZE, PITCH, AIRPORT, BASE, BOUNDS, HWY, hwDist, hillEdge, movedOut, RAIL } from './layout.js';
import { smoothstep, lerp } from './util.js';

export const CELL = 6;
export const OX = X0 + 6 - CELL * 170, OZ = Z0 + 6 - CELL * 336, GX = 328, GZ = 976; // origin and size of the grid
const FAR = 160; // the coarse grid for the mountains

// [x, z, height, how wide]
const TOWN = [[-315, -285, 11.5, 135], [-330, 335, 13, 150], [-240, 655, 9, 105], [-290, -640, 9, 110], [20, 455, 5.5, 115]];
const HILLS = [
  // Vista Hills, north
  [-170, -1820, 46, 210], [-420, -1600, 20, 150], [40, -2040, 20, 150], [-860, -1750, 52, 230], [-1120, -1980, 26, 170], [-640, -2060, 26, 160],
  // Laguna Heights, south
  [-190, 1582, 40, 200], [30, 1812, 24, 150], [-440, 1852, 28, 170], [-880, 1672, 56, 240], [-1130, 1432, 24, 170], [-660, 1372, 20, 150],
].map(([x, z, h, s]) => [x, movedOut(z), h, s]);
const outside = (x, z, R) => Math.hypot(Math.max(R.x0 - x, 0, x - R.x1), Math.max(R.z0 - z, 0, z - R.z1));

function shape(x, z) {
  const track = Math.abs(x - RAIL.x), open = z > RAIL.z0 && z < RAIL.z1;
  if (open && track < 12) return 0; // the railway is level
  return land(x, z) * (open ? smoothstep(12, 40, track) : 1);
}
// a hill at each end of the railway, for its tunnels
const TUNNELS = [[RAIL.x, RAIL.z0 - 62, 13, 52], [RAIL.x, RAIL.z1 + 62, 13, 52]];
function land(x, z) {
  const inside = -hwDist(x, z) - HWY.HW;
  if (inside > 0) {
    if (x > 236) return 0;
    let h = 0;
    for (const [cx, cz, H, s] of TOWN) h += H * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s));
    h *= 1 - smoothstep(-90, 110, x);
    let g = 0;
    for (const [cx, cz, H, s] of HILLS) g += H * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s));
    h += g * (1 - smoothstep(40, 236, x)) * smoothstep(hillEdge(z) + 30, hillEdge(z) + 330, Math.abs(z));
    h *= smoothstep(8, 230, inside) * smoothstep(6, 190, outside(x, z, AIRPORT));
    for (const [cx, cz, H, s] of TUNNELS) h = Math.max(h, H * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s)));
    return h;
  }
  // out past the expressway: flat round the base, then mountains
  if (x > 100) return 0;
  const d = Math.min(outside(x, z, BOUNDS), 4000);
  const m = smoothstep(120, 1500, d);
  if (m <= 0) return 0;
  const a = Math.sin(x * 0.0021 + 1.3) * Math.cos(z * 0.0017 - 0.4), b = Math.sin(x * 0.0051 - z * 0.0043 + 2.1), c = Math.cos(x * 0.0093 + z * 0.0081);
  return m * (1 - smoothstep(-700, 100, x)) * Math.max(0, 130 + a * 120 + b * 55 + c * 18);
}

export const smoothH = new Float32Array(GX * GZ), groundH = new Float32Array(GX * GZ);
const farMemo = new Map();
let ready = false;

export function initTerrain() {
  if (ready) return;
  ready = true;
  for (let j = 0; j < GZ; j++)
    for (let i = 0; i < GX; i++) {
      const h = shape(OX + i * CELL, OZ + j * CELL);
      smoothH[j * GX + i] = h < 0.02 ? 0 : h;
    }
  // in town the ground is drawn with bigger triangles (12 m): the points between lie exactly on them
  const j0 = Math.round((-ZE - 120 - OZ) / CELL / 2) * 2, j1 = Math.round((ZE + 120 - OZ) / CELL / 2) * 2;
  for (let j = j0; j <= j1; j++)
    for (let i = 0; i < GX - 1; i++) {
      const k = j * GX + i, oi = i % 2, oj = j % 2;
      if (oi && oj) smoothH[k] = (smoothH[k - GX - 1] + at2(i + 1, j + 1)) / 2;
      else if (oi) smoothH[k] = (smoothH[k - 1] + smoothH[k + 1]) / 2;
      else if (oj) smoothH[k] = (smoothH[k - GX] + smoothH[k + GX]) / 2;
    }
  // the avenues that go on through the hills are level from side to side, with a bend every 12 m
  for (const k of [1, 4, 7]) {
    const i = Math.round((X0 + k * PITCH - 6 - OX) / CELL);
    for (let j = 0; j < GZ; j += 2) {
      if (j > j0 && j < j1) continue;
      const n = j * GX + i, h = (smoothH[n] + smoothH[n + 2]) / 2;
      smoothH[n] = smoothH[n + 1] = smoothH[n + 2] = h;
    }
    for (let j = 1; j < GZ - 1; j += 2) {
      if (j > j0 && j < j1) continue;
      for (let q = 0; q < 3; q++) smoothH[j * GX + i + q] = (smoothH[(j - 1) * GX + i + q] + smoothH[(j + 1) * GX + i + q]) / 2;
    }
  }
  groundH.set(smoothH);
}
const at2 = (i, j) => smoothH[j * GX + i];

function sample(H, x, z) {
  const fx = (x - OX) / CELL, fz = (z - OZ) / CELL;
  const i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= GX - 1 || j >= GZ - 1) return farH(x, z);
  const tx = fx - i, tz = fz - j, k = j * GX + i;
  const a = H[k], d = H[k + GX + 1];
  if (tx > tz) {
    const b = H[k + 1];
    return a + (b - a) * tx + (d - b) * tz;
  }
  const c = H[k + GX];
  return a + (c - a) * tz + (d - c) * tx;
}
const farNode = (i, j) => {
  const k = i * 4096 + j;
  let h = farMemo.get(k);
  if (h === undefined) farMemo.set(k, (h = shape(i * FAR, j * FAR)));
  return h;
};
export const FAR_CELL = FAR;
export function farH(x, z) {
  const i = Math.floor(x / FAR), j = Math.floor(z / FAR), tx = x / FAR - i, tz = z / FAR - j;
  const a = farNode(i, j), d = farNode(i + 1, j + 1);
  if (tx > tz) {
    const b = farNode(i + 1, j);
    return a + (b - a) * tx + (d - b) * tz;
  }
  const c = farNode(i, j + 1);
  return a + (c - a) * tz + (d - c) * tx;
}
export const smooth = (x, z) => sample(smoothH, x, z);
export const ground = (x, z) => sample(groundH, x, z);

// the highest and lowest ground under a rectangle
export function range(x0, z0, x1, z1, H = ground) {
  let lo = 1e9, hi = -1e9;
  const nx = Math.max(1, Math.ceil((x1 - x0) / CELL)), nz = Math.max(1, Math.ceil((z1 - z0) / CELL));
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= nz; j++) {
      const h = H(lerp(x0, x1, i / nx), lerp(z0, z1, j / nz));
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
  return [lo, hi];
}
