// The plan of the world: where the streets, the airport, the expressway, the base and the sea are.
// Only numbers and small functions, so every other file can use it.
import { clamp, smoothstep } from './util.js';

// the street grid: avenues (along z) at roadX(0..NX), streets (along x) at roadZ(0..NZ)
// (OLD_ROW: the first of the 18 rows the town had before it grew at both ends. It has grown twice, by three
//  rows at each end: GROWN is how far everything outside the town moved out the second time)
export const PITCH = 84, NX = 9, NZ = 30, OLD_ROW = 6, OLD_ROWS = 18, GROWN = 3 * PITCH;
export const X0 = -504, Z0 = -1260;
export const movedOut = (z) => z + Math.sign(z) * GROWN;
export const XE = X0 + NX * PITCH, ZE = Z0 + NZ * PITCH;
export const roadX = (i) => X0 + i * PITCH;
export const roadZ = (j) => Z0 + j * PITCH;
export const gridX = (x) => (x - X0) / PITCH;
export const gridZ = (z) => (z - Z0) / PITCH;
export const WATER_Y = -0.3, WATERLINE = 326, BEACH_X = 266, PROM_X = 258;
export const PIER = { x0: 266, x1: 420, hw: 4, ramp: 288, deck: 0.9, endX: 396, endHW: 10 };
// the airport, west of the city (the road at z = 0 leads there)
export const AIRPORT = { x0: -1180, x1: -596, z0: -640, z1: 640, gate: 0 };
// the Palmera Expressway: a loop with rounded corners round the town and the airport; its east side
// is a causeway out in the bay (the deck rises from the land to DECK metres over the water)
export const HWY = { xW: -1400, xE: 620, zN: -2320 - GROWN, zS: 2152 + GROWN, RC: 150, HW: 15.6, DECK: 3.2, LANE: 3.7 };
// Fort Palmera, the air force base west of the highway
export const BASE = { x0: -2180, x1: -1460, z0: -660, z1: 660, gateZ: 0 };
// the Palmera Crosstown: the second highway, from the west side of the expressway to the causeway,
// high over the avenues just north of town (HW: from the middle to the edge)
export const CROSS = { z: -1190 - GROWN, HW: 9.6, x0: -700, x1: 270 };
// the hill districts begin this far from z = 0 (in the north there is room for the Crosstown first)
export const GAP_N = 168;
export const hillEdge = (z) => ZE + (z < 0 ? GAP_N : 0);
// Palmera Speedway, the race track, north of the expressway (avenue 4 leads there over a bridge)
export const SPEEDWAY = { x0: -760, x1: 200, z0: -2985 - GROWN, z1: -2480 - GROWN };
// roads from the town (and the base) out to the highway: how they meet it is in roads.js
export const LINKS = [];
for (const k of [1, 4, 7]) {
  LINKS.push({ x0: X0 + k * PITCH - 6, z0: HWY.zN + HWY.HW - 1, x1: X0 + k * PITCH + 6, z1: Z0 - 6, axis: 'z', end: 'N' });
  LINKS.push({ x0: X0 + k * PITCH - 6, z0: ZE + 6, x1: X0 + k * PITCH + 6, z1: HWY.zS - HWY.HW + 1, axis: 'z', end: 'S' });
}
LINKS.push({ x0: BASE.x1 - 2, z0: -6, x1: HWY.xW - HWY.HW + 1, z1: 6, axis: 'x', end: 'W' });
export const BOUNDS = { x0: BASE.x0 + 6, x1: HWY.xE + 170, z0: HWY.zN - 690, z1: HWY.zS + 170 };
// keep a walker or a car inside the world (fences keep you out of the airport and the base)
export function clampWorld(p) {
  p.x = clamp(p.x, BOUNDS.x0 + 1, BOUNDS.x1 - 2);
  p.z = clamp(p.z, BOUNDS.z0 + 1, BOUNDS.z1 - 1);
  return p;
}
// Driving towards the end of the map (by land: the sea has railings): how many metres are left, and how fast
// the car is getting there. (vx, vz): its speed. near: this close there is no turning back (a fast car needs
// more room to stop; the race track and the air force base lie right by the edge, so there it is very close)
export function mapEnd(x, z, vx, vz) {
  let left = 1e9, v = 0;
  for (const [d, out] of [[x - BOUNDS.x0, -vx], [z - BOUNDS.z0, -vz], [BOUNDS.z1 - z, vz]])
    if (d < left) (left = d), (v = out);
  const tight = inBase(x, z) || (z < SPEEDWAY.z1 && x > SPEEDWAY.x0 - 40 && x < SPEEDWAY.x1 + 40);
  return { left, v, near: tight ? 20 : clamp((v * v) / 16, 30, 75) };
}
// how far (x, z) is from the middle of the highway (minus: inside the loop)
export function hwDist(x, z) {
  const ix0 = HWY.xW + HWY.RC, ix1 = HWY.xE - HWY.RC, iz0 = HWY.zN + HWY.RC, iz1 = HWY.zS - HWY.RC;
  const dx = Math.max(ix0 - x, 0, x - ix1), dz = Math.max(iz0 - z, 0, z - iz1);
  if (dx === 0 && dz === 0) return -HWY.RC - Math.min(x - ix0, ix1 - x, z - iz0, iz1 - z);
  return Math.hypot(dx, dz) - HWY.RC;
}
// the height of the road deck: at street level on land, up on the causeway over the beach and the sea
// (by the port it climbs to a high bridge, so that ships can pass under it)
export const HARBOR_BRIDGE = { z: 1138, half: 310, up: 8.8 };
export const hump = (z) => {
  const d = Math.abs(z - HARBOR_BRIDGE.z) / HARBOR_BRIDGE.half;
  return d < 1 ? HARBOR_BRIDGE.up * 0.5 * (1 + Math.cos(Math.PI * d)) : 0;
};
export const hwDeckY = (x, z) => 0.05 + smoothstep(235, 335, x) * (HWY.DECK - 0.05 + hump(z));
export function hwHeight(x, z) {
  return Math.abs(hwDist(x, z)) <= HWY.HW + 0.6 ? hwDeckY(x, z) : null;
}
// the middle line of the highway, all the way round (in the order traffic on the inner lanes
// drives): points with the outward normal; a lane is the same points moved out along the normal
export function hwFrame(step = 8, arcN = 28) {
  const R = HWY.RC, ix0 = HWY.xW + R, ix1 = HWY.xE - R, iz0 = HWY.zN + R, iz1 = HWY.zS - R;
  const out = [];
  const side = (ax, az, bx, bz, nx, nz) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 0; k < n; k++) out.push({ x: ax + ((bx - ax) * k) / n + nx * R, z: az + ((bz - az) * k) / n + nz * R, nx, nz });
  };
  const arc = (cx, cz, a0) => {
    for (let k = 0; k < arcN; k++) {
      const a = a0 + ((k / arcN) * Math.PI) / 2;
      out.push({ x: cx + Math.cos(a) * R, z: cz + Math.sin(a) * R, nx: Math.cos(a), nz: Math.sin(a) });
    }
  };
  side(ix1, iz0, ix1, iz1, 1, 0); // east (the causeway), southward
  arc(ix1, iz1, 0);
  side(ix1, iz1, ix0, iz1, 0, 1); // south, westward
  arc(ix0, iz1, Math.PI / 2);
  side(ix0, iz1, ix0, iz0, -1, 0); // west, northward
  arc(ix0, iz0, Math.PI);
  side(ix0, iz0, ix1, iz0, 0, -1); // north, eastward
  arc(ix1, iz0, Math.PI * 1.5);
  return out;
}
// lanes: three each way; the inner ones go round in hwFrame order, the outer ones the other way
export const HW_LANES = [-3.85, -7.55, -11.25, 3.85, 7.55, 11.25];
// the sand and the bottom of the sea
export function sandH(x) {
  if (x < BEACH_X) return 0.15;
  if (x < WATERLINE) return 0.15 - (x - BEACH_X) * 0.0075;
  return WATER_Y - (x - WATERLINE) * 0.035;
}
export const onLink = (x, z) => LINKS.some((L) => x >= L.x0 && x <= L.x1 && z >= L.z0 && z <= L.z1);
export const inBase = (x, z) => x > BASE.x0 && x < BASE.x1 && z > BASE.z0 && z < BASE.z1;

// ------------------------------------------------------------------ the port and the railway
// The port, on the shore at the south end of town: a quay you can drive onto (it climbs from the promenade to
// y), and north of it a marina with floating jetties. JETTIES: [x0, z0, x1, z1]
export const PORT = { x0: BEACH_X, x1: 392, z0: 1022, z1: 1254, y: 1.3, ramp: 290, dock: 0.35 };
export const JETTIES = [[352, 922, 355, 1012]];
export const BERTHS = []; // where the boats lie: { x, z, h }
for (let k = 0; k < 5; k++) {
  const z = 926 + k * 18;
  JETTIES.push([355, z, 371, z + 1.6], [336, z, 352, z + 1.6]);
  if (k < 4) BERTHS.push({ x: 363, z: z + 5.4, h: Math.PI / 2 }, { x: 363, z: z + 13.6, h: Math.PI / 2 });
}
// (the way down to the jetties)
const GANG = { x0: 352, x1: 355, z0: 1012, z1: PORT.z0 };
export const inPort = (x, z) => x >= PORT.x0 && x <= PORT.x1 && z >= PORT.z0 && z <= PORT.z1;
export function portH(x, z) {
  if (x < BEACH_X || x > PORT.x1 || z < 920 || z > PORT.z1) return null;
  if (z >= PORT.z0) return x < PORT.ramp ? 0.15 + (PORT.y - 0.15) * smoothstep(PORT.x0, PORT.ramp, x) : PORT.y;
  if (x >= GANG.x0 && x <= GANG.x1 && z >= GANG.z0) return PORT.dock + ((PORT.y - PORT.dock) * (z - GANG.z0)) / (GANG.z1 - GANG.z0);
  for (const [a, b, c, d] of JETTIES) if (x >= a && x <= c && z >= b && z <= d) return PORT.dock;
  return null;
}
// where people can swim and sunbathe (not in the marina)
export const BEACH_Z = { z0: Z0 + 12, z1: 896 };
// Boats leave the bay under the high part of the causeway, and sail on east to the other city.
export const SEA = { x1: 1240, z0: -1500, z1: 1720, go: 1200 };

// The railway: two tracks along the west side of town, from tunnel to tunnel. Trains keep right, so the
// eastern track goes north and the western one south.
export const RAIL = { x: AIRPORT.x1 + 7, y: 0.3, off: 2.1, hw: 6, z0: Z0 - 240, z1: ZE + 100, gauge: 0.72 };
export const STATIONS = [
  { id: 'north', name: 'Crystal Point', z: -1050, len: 112 },
  { id: 'central', name: 'Palmera Central', z: 74, len: 124, main: true },
  { id: 'south', name: 'Harborside', z: 1100, len: 112 },
];
// the mouths of the tunnels: the front of the wall, which way is out, and the squares of land that are cut away
export const PORTALS = [{ z: RAIL.z0 + 6, out: 1 }, { z: RAIL.z1 - 4, out: -1 }];
export const PORTAL = { x0: RAIL.x - 11, x1: RAIL.x + 13, deep: 24, tunnel: 84, h: 9.2 };
export const inPortal = (x, z) => x > PORTAL.x0 && x < PORTAL.x1 && PORTALS.some((p) => (p.z - z) * p.out > 0 && (p.z - z) * p.out < PORTAL.deep);
export const trackX = (dir) => RAIL.x - dir * RAIL.off; // dir: 1 southward (+z), -1 northward
export const onRail = (x, z, pad = 0) => Math.abs(x - RAIL.x) < RAIL.hw + pad && z > RAIL.z0 - 60 - pad && z < RAIL.z1 + 60 + pad;
