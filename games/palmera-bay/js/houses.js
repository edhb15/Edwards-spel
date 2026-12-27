// Buildings you can walk into. Detached family houses with pitched roofs, porches and front yards;
// brick walk-ups with fire escapes and water tanks; panel apartment blocks on a coloured podium with
// a column of recessed balconies; and real shop fronts with glass doors.
// Every ground floor you can enter is a "unit". Its walls, windows, floor and ceiling are built here
// together with the rest of the city (so you can look in through the windows from the street).
// The furniture is added by interiors.js when you come close. The floors above the lobby of an
// apartment building are listed here (bld.levels) and made by floors.js when you go up.
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { GB, col, placeNow, toWorld, toLocal } from './geo.js';
import { clamp, lerp } from './util.js';

const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
const LEFT = { N: 'E', S: 'W', W: 'N', E: 'S' };
export const WALL_T = 0.25; // outside walls
export const PART_T = 0.12; // walls between rooms

// ------------------------------------------------------------------ shops and their signs
export const SHOP_TYPES = {
  cafe: [['CAFÉ SOL', '#7a3e1d', '#ffe9c9'], ['BEAN THERE', '#2d5a4a', '#f6e7c1'], ['MORNING BREW', '#c8553d', '#fff4e0']],
  grocery: [['MINI MARKET', '#2e7d32', '#ffffff'], ['FRESH MART', '#f2a93b', '#1d3b2a']],
  boutique: [['BOUTIQUE', '#1f1f1f', '#f1d6a8'], ['STYLE BAY', '#d96aa0', '#ffffff']],
  bakery: [['BAKERY', '#a8703a', '#fff3dc'], ['PAN DULCE', '#f4d9b0', '#7a3e1d']],
  pizza: [['PIZZA', '#b5281e', '#ffffff'], ['SLICE OF BAY', '#1f6f3a', '#ffffff']],
  gelato: [['GELATO', '#f7b9c8', '#7a2f55'], ['SCOOPS', '#a9e5d0', '#1d5a4a']],
  books: [['BOOKS', '#3d3f7a', '#f6e7c1'], ['PAGE TURNER', '#5b3a29', '#f1e2c4']],
  flowers: [['FLOWERS', '#c2185b', '#ffffff'], ['BLOOM', '#f3d8e6', '#8a2050']],
  arcade: [['ARCADE', '#1b1035', '#3df2ff'], ['PIXEL PALACE', '#2a0f3d', '#ff4dc4']],
  surf: [['SURF SHOP', '#1d6f8a', '#ffffff'], ['WAVE RIDERS', '#ffbf46', '#123a5a']],
  toys: [['TOY BOX', '#ff7043', '#ffffff'], ['FUN FACTORY', '#3a86ff', '#ffe14d']],
  pharmacy: [['PHARMACY', '#1f8a4c', '#ffffff']],
  diner: [['DINER', '#00838f', '#ffffff'], ['TACOS', '#d98a1c', '#ffffff'], ['BURGERS', '#c8361d', '#ffe14d']],
  juice: [['JUICE BAR', '#4caf50', '#ffffff']],
  electronics: [['ELECTRONICS', '#1565c0', '#ffffff']],
  salon: [['SALON', '#8a3d7a', '#ffffff'], ['BARBER', '#1d3557', '#f1faee']],
  guns: [['BAYSIDE ARMS', '#1c1c1c', '#ffcc33'], ['GUNS & AMMO', '#5a1414', '#ffffff'], ['PALM ARMORY', '#26331f', '#f4e3b0']],
  cars: [['PALMERA MOTORS', '#14161c', '#ff5a3c'], ['BAYSIDE SPORTS CARS', '#7a0f1c', '#ffffff'], ['VELOCE AUTO', '#0d3b4f', '#ffe14d']],
  office: [['OCEAN ONE', '#20262e', '#e8eef2'], ['BAYVIEW CENTER', '#20262e', '#d8e6f0'], ['CORAL TOWER', '#2a2420', '#f0e0c8']],
  jewels: [['BAY JEWELLERS', '#4a0d1c', '#ffd98a'], ['ROYAL JEWELLERS', '#1a1030', '#ffd98a']],
};
const SIGNS = [];
for (const k in SHOP_TYPES) for (const s of SHOP_TYPES[k]) SIGNS.push([...s, k]);
const SHOP_KINDS = Object.keys(SHOP_TYPES).filter((k) => k !== 'office' && k !== 'guns' && k !== 'cars' && k !== 'jewels'); // (the gun shops, the car dealers and the jewellers have fixed places)
const titleCase = (s) => s.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());

// ------------------------------------------------------------------ materials
// interiors get a soft light of their own (rooms are in the shade of their building all day)
export const GLOW = { value: new THREE.Color(0.2, 0.19, 0.17) };
export function glowify(m) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlow = GLOW;
    s.fragmentShader = 'uniform vec3 uGlow;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * uGlow;');
  };
  m.customProgramCacheKey = () => 'glow1';
  m.userData.noShadow = true;
  return m;
}

export function houseMaterials(city) {
  const P = T.plaster();
  const H = {};
  H.plaster = new THREE.MeshStandardMaterial({ map: P.map, normalMap: P.normal, normalScale: new THREE.Vector2(0.6, 0.6), vertexColors: true, roughness: 0.92 });
  H.wall = glowify(new THREE.MeshStandardMaterial({ map: P.map, vertexColors: true, roughness: 0.9 }));
  const rt = T.roofTiles(), sh = T.shingles();
  H.tiles = new THREE.MeshStandardMaterial({ map: rt.map, normalMap: rt.normal, vertexColors: true, roughness: 0.82 });
  H.shingles = new THREE.MeshStandardMaterial({ map: sh.map, normalMap: sh.normal, vertexColors: true, roughness: 0.95 });
  H.glass = new THREE.MeshStandardMaterial({ color: 0x6d8796, transparent: true, opacity: 0.34, roughness: 0.03, metalness: 0.4, envMapIntensity: 1.4, depthWrite: false });
  H.glass.userData.noShadow = true;
  H.glassDark = new THREE.MeshStandardMaterial({ color: 0x3f5563, roughness: 0.08, metalness: 0.6, envMapIntensity: 1.1 });
  H.glassLit = new THREE.MeshStandardMaterial({ color: 0x3f5563, roughness: 0.08, metalness: 0.6, envMapIntensity: 1.1, emissive: 0xffc27a, emissiveIntensity: 0 });
  const fl = (t, rough = 0.6) => glowify(new THREE.MeshStandardMaterial({ map: t.map, vertexColors: true, roughness: rough }));
  H.floor = {
    wood: fl(T.woodFloor(), 0.55),
    tile: fl(T.tiles(5), 0.35),
    checker: fl(T.tiles(4, true), 0.3),
    stone: fl(T.terrazzo(), 0.25),
    carpet: fl(T.carpet(), 0.95),
  };
  const st = T.stoneWall();
  H.stone = new THREE.MeshStandardMaterial({ map: st.map, normalMap: st.normal, vertexColors: true, roughness: 0.95 });
  // fences and railings: one flat picture with see-through gaps instead of hundreds of little sticks
  const mesh = (t) => new THREE.MeshStandardMaterial({ map: t, vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 });
  H.fence = mesh(T.pickets());
  H.bars = mesh(T.railing());
  const cr = T.corrugated();
  H.corr = new THREE.MeshStandardMaterial({ map: cr.map, normalMap: cr.normal, vertexColors: true, roughness: 0.6, metalness: 0.25 });
  H.floorScale = { wood: 0.5, tile: 0.67, checker: 0.5, stone: 0.4, carpet: 0.67 };
  const sa = T.signAtlas(SIGNS);
  H.sign = new THREE.MeshStandardMaterial({ map: sa.map, emissiveMap: sa.map, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.55 });
  H.signCells = sa.cells;
  H.reflective = [H.glass, H.glassDark, H.glassLit];
  // these are drawn square by square (city.js), and the insides only from near by; the panes of glass
  // that you can see through turn into dark ones when you are far away (so nothing has to be drawn behind)
  const low = city.q.low, inFar = low ? 100 : 190;
  for (const m of [H.plaster, H.tiles, H.shingles, H.stone, H.corr, H.glassDark, H.glassLit]) m.userData.region = true;
  for (const m of [H.fence, H.bars]) Object.assign(m.userData, { region: true, far: low ? 110 : 200 });
  for (const m of [H.wall, ...Object.values(H.floor)]) Object.assign(m.userData, { region: true, far: inFar });
  Object.assign(H.glass.userData, { region: true, swap: [H.glass, H.glassDark, inFar - 5] });
  Object.assign(H.sign.userData, { region: true, far: low ? 220 : 420, noShadow: true });
  H.glassDark.userData.noShadow = H.glassLit.userData.noShadow = true;
  city.hm = H;
  city.units = [];
  city.doors = [];
}

export function updateHouseMats(city, night) {
  const H = city.hm;
  GLOW.value.setRGB(lerp(0.2, 0.6, night), lerp(0.19, 0.48, night), lerp(0.17, 0.32, night));
  H.glassLit.emissiveIntensity = night * 1.4;
  H.sign.emissiveIntensity = 0.12 + night * 1.1;
}

// ------------------------------------------------------------------ a lot seen from its street
// u runs to the right along the street, v inwards from the street, y is up.
export function frame(L, side) {
  const { x0, z0, x1, z1 } = L;
  let o;
  if (side === 'N') o = [x1, z0, -1, 0, 0, 1, x1 - x0, z1 - z0];
  else if (side === 'S') o = [x0, z1, 1, 0, 0, -1, x1 - x0, z1 - z0];
  else if (side === 'W') o = [x0, z0, 0, 1, 1, 0, z1 - z0, x1 - x0];
  else o = [x1, z1, 0, -1, -1, 0, z1 - z0, x1 - x0];
  const [ox, oz, ux, uz, vx, vz, W, D] = o;
  const F = {
    side, W, D, L,
    x: (u, v) => ox + ux * u + vx * v,
    z: (u, v) => oz + uz * u + vz * v,
    p: (u, v) => [ox + ux * u + vx * v, oz + uz * u + vz * v],
    rect(u0, v0, u1, v1) {
      const a = F.p(u0, v0), b = F.p(u1, v1);
      return { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) };
    },
    box(gb, u0, y0, v0, u1, y1, v1, c, opt) {
      const R = F.rect(u0, v0, u1, v1);
      gb.box(R.x0, y0, R.z0, R.x1, y1, R.z1, c, 0.5, opt);
    },
    dir: (du, dv) => [ux * du + vx * dv, uz * du + vz * dv],
    yaw(du, dv) {
      const d = F.dir(du, dv);
      return Math.atan2(d[0], d[1]);
    },
    ws: (ls) => (ls === 'f' ? side : ls === 'b' ? OPP[side] : ls === 'l' ? LEFT[side] : OPP[LEFT[side]]),
    uv: (x, z) => [(x - ox) * ux + (z - oz) * uz, (x - ox) * vx + (z - oz) * vz],
    mat: () => new THREE.Matrix4().set(ux, 0, vx, ox, 0, 1, 0, 0, uz, 0, vz, oz, 0, 0, 0, 1),
  };
  return F;
}

// the same frame out in the world, for a building that was put somewhere and turned (geo.js place())
function worldFrame(F, X) {
  if (!X || !X.rot) return F;
  const G = {
    side: F.side, W: F.W, D: F.D, L: F.L,
    p: (u, v) => toWorld(X, F.x(u, v), F.z(u, v)),
    x: (u, v) => G.p(u, v)[0],
    z: (u, v) => G.p(u, v)[1],
    rect(u0, v0, u1, v1) {
      const c = [G.p(u0, v0), G.p(u1, v0), G.p(u0, v1), G.p(u1, v1)], xs = c.map((p) => p[0]), zs = c.map((p) => p[1]);
      return { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
    },
    dir(du, dv) {
      const [x, z] = F.dir(du, dv);
      return [x * X.c + z * X.s, -x * X.s + z * X.c];
    },
    yaw(du, dv) {
      const d = G.dir(du, dv);
      return Math.atan2(d[0], d[1]);
    },
  };
  return G;
}

// a wall face in a frame. n = the way it faces: 'f' (-v, to the street), 'b' (+v), 'l' (-u), 'r' (+u);
// it stands at v = c (f, b) or u = c (l, r) and runs from a0 to a1; holes are [c0, c1, y0, y1]
function ends(F, n, c, a0, a1) {
  if (n === 'f') return [F.p(a0, c), F.p(a1, c), (h) => h - a0];
  if (n === 'b') return [F.p(a1, c), F.p(a0, c), (h) => a1 - h];
  if (n === 'l') return [F.p(c, a1), F.p(c, a0), (h) => a1 - h];
  return [F.p(c, a0), F.p(c, a1), (h) => h - a0];
}
const toA = (A, h) => {
  const p = A(h[0]), q = A(h[1]);
  return [Math.min(p, q), Math.max(p, q), h[2], h[3]];
};
export function lwall(gb, F, n, c, a0, a1, y0, y1, holes, colr, us = 0.25, v0 = 0) {
  const [P, Q, A] = ends(F, n, c, a0, a1);
  const hs = holes && holes.length ? holes.filter((h) => h[1] > a0 + 1e-4 && h[0] < a1 - 1e-4).map((h) => toA(A, h)) : null;
  gb.wallHoles(P[0], P[1], Q[0], Q[1], y0, y1, hs, 0, us, us, v0, colr);
}
export function lreveal(gb, F, n, c, h, depth, colr, sill = true) {
  const [P, Q, A] = ends(F, n, c, 0, 1);
  gb.reveal(P[0], P[1], Q[0], Q[1], toA(A, h), depth, colr, sill);
}
// a box sticking out of (o > 0) or sunk into (o < 0) a wall face
export function pbox(gb, F, n, c, a0, a1, y0, y1, o0, o1, colr) {
  // (the side against the wall is never seen)
  const opt = Math.abs(o0) < 0.03 ? { skip: F.ws({ f: 'b', b: 'f', l: 'r', r: 'l' }[n]) } : undefined;
  if (n === 'f') F.box(gb, a0, y0, c - o1, a1, y1, c - o0, colr, opt);
  else if (n === 'b') F.box(gb, a0, y0, c + o0, a1, y1, c + o1, colr, opt);
  else if (n === 'l') F.box(gb, c - o1, y0, a0, c - o0, y1, a1, colr, opt);
  else F.box(gb, c + o0, y0, a0, c + o1, y1, a1, colr, opt);
}
// a flat board on a wall: only its face, and the edges that can be seen (l, r along the wall, t, b)
export function plate(gb, F, n, c, a0, a1, y0, y1, o, colr, edges = '') {
  const k = n === 'f' || n === 'l' ? -1 : 1, c1 = c + k * o, lo = Math.min(c, c1), hi = Math.max(c, c1), along = n === 'f' || n === 'b';
  lwall(gb, F, n, c1, a0, a1, y0, y1, null, colr, 0.5);
  if (edges.includes('l')) lwall(gb, F, along ? 'l' : 'f', a0, lo, hi, y0, y1, null, colr, 0.5);
  if (edges.includes('r')) lwall(gb, F, along ? 'r' : 'b', a1, lo, hi, y0, y1, null, colr, 0.5);
  for (const e of 'tb')
    if (edges.includes(e)) {
      const R = along ? F.rect(a0, lo, a1, hi) : F.rect(lo, a0, hi, a1);
      gb.flat(R.x0, R.z0, R.x1, R.z1, e === 't' ? y1 : y0, 0.5, colr, e === 'b');
    }
}
const inward = (n) => (n === 'f' || n === 'l' ? 1 : -1);
// a quad given by local points [u, y, v]
function lface(gb, F, pts, nl, colr) {
  const w = pts.map(([u, y, v]) => [F.x(u, v), y, F.z(u, v)]);
  const d = F.dir(nl[0], nl[2]);
  gb.face(w[0], w[1], w[2], w[3], [d[0], nl[1], d[1]], colr);
}
// a sloping roof face (points in local coords) with the tiles running down the slope; the underside too
function roofFace(top, under, F, pts, colr, ucol, us = 0.5) {
  const w = pts.map(([u, y, v]) => new THREE.Vector3(F.x(u, v), y, F.z(u, v)));
  const n = new THREE.Vector3().subVectors(w[1], w[0]).cross(new THREE.Vector3().subVectors(w[2], w[0]));
  if (n.lengthSq() < 1e-10) n.subVectors(w[2], w[0]).cross(new THREE.Vector3().subVectors(w[3], w[0]));
  n.normalize();
  if (n.y < 0) {
    n.negate();
    w.reverse();
  }
  const e = new THREE.Vector3(n.z, 0, -n.x).normalize();
  const s = new THREE.Vector3().crossVectors(n, e);
  const uv = w.map((p) => [p.dot(e) * us, p.dot(s) * us]);
  const P = w.map((p) => [p.x, p.y, p.z]);
  top.quad(P[0], P[1], P[2], P[3], [n.x, n.y, n.z], uv[0], uv[1], uv[2], uv[3], colr);
  if (under) {
    const d = n.clone().multiplyScalar(-0.06);
    const Q = w.map((p) => [p.x + d.x, p.y + d.y, p.z + d.z]);
    under.quad(Q[3], Q[2], Q[1], Q[0], [-n.x, -n.y, -n.z], [0, 0], [0, 0], [0, 0], [0, 0], ucol);
  }
}

// ------------------------------------------------------------------ collision helpers
function subtract(rs, h) {
  const out = [];
  for (const r of rs) {
    if (h.u1 <= r.u0 || h.u0 >= r.u1 || h.v1 <= r.v0 || h.v0 >= r.v1) {
      out.push(r);
      continue;
    }
    if (h.u0 > r.u0) out.push({ u0: r.u0, v0: r.v0, u1: h.u0, v1: r.v1 });
    if (h.u1 < r.u1) out.push({ u0: h.u1, v0: r.v0, u1: r.u1, v1: r.v1 });
    const a = Math.max(r.u0, h.u0), b = Math.min(r.u1, h.u1);
    if (h.v0 > r.v0) out.push({ u0: a, v0: r.v0, u1: b, v1: h.v0 });
    if (h.v1 < r.v1) out.push({ u0: a, v0: h.v1, u1: b, v1: r.v1 });
  }
  return out.filter((r) => r.u1 - r.u0 > 0.01 && r.v1 - r.v0 > 0.01);
}
// the ground floor is solid except the rooms and the doorways; above the ceiling it is all solid
function solids(city, F, foot, holes, h, above) {
  let rs = [foot];
  for (const x of holes) rs = subtract(rs, x);
  for (const q of rs) {
    const R = F.rect(q.u0, q.v0, q.u1, q.v1);
    city.addBox(R.x0, R.z0, R.x1, R.z1, h);
  }
  if (above) {
    const R = F.rect(foot.u0, foot.v0, foot.u1, foot.v1);
    return city.addBox(R.x0, R.z0, R.x1, R.z1, above.h, above.y0);
  }
  return null;
}

// a door in the opening [a0, a1] of the wall facing n at c (outer face) that is t thick
function addDoor(city, F, n, c, a0, a1, y, h, t, type, colr, opts = {}) {
  const k = inward(n);
  const cm = c + k * t * 0.5;
  const along = n === 'f' || n === 'b';
  let A = along ? F.p(a0, cm) : F.p(cm, a0), B = along ? F.p(a1, cm) : F.p(cm, a1);
  let inDir = along ? F.dir(0, k) : F.dir(k, 0);
  const R = along ? F.rect(a0, c, a1, c + k * t) : F.rect(c, a0, c + k * t, a1);
  const box = city.addBox(R.x0, R.z0, R.x1, R.z1, y + h);
  const X = placeNow(), up = X ? X.y : 0;
  if (X) {
    [A, B] = [toWorld(X, ...A), toWorld(X, ...B)];
    inDir = [inDir[0] * X.c + inDir[1] * X.s, -inDir[0] * X.s + inDir[1] * X.c];
    y += up;
  }
  const door = {
    a: A, b: B, inDir, y, h, w: a1 - a0, type, color: colr, auto: !!opts.auto, double: !!opts.double, open: 0, target: 0, box,
    x: (A[0] + B[0]) / 2, z: (A[1] + B[1]) / 2, unit: null, id: city.doors.length,
  };
  city.doors.push(door);
  return door;
}

function addUnit(city, F, U) {
  // F: out in the world (people, police, the story); FL: in the building's own place X (walls, furniture)
  const X = placeNow();
  U.FL = F;
  U.X = X;
  U.F = worldFrame(F, X);
  U.rect = U.F.rect(U.u0, U.v0, U.u1, U.v1);
  U.id = city.units.length;
  shell(city, U);
  // from here on heights are heights in the world
  const up = X ? X.y : 0;
  U.y += up;
  for (const o of U.open) {
    o.y0 += up;
    o.y1 += up;
  }
  U.cx = (U.rect.x0 + U.rect.x1) / 2;
  U.cz = (U.rect.z0 + U.rect.z1) / 2;
  for (const d of U.doors) d.unit = U;
  city.units.push(U);
  return U;
}

// is (x, z) inside the unit's outline?
export function inUnit(U, x, z, pad = 0.05) {
  const R = U.rect;
  if (x <= R.x0 - pad || x >= R.x1 + pad || z <= R.z0 - pad || z >= R.z1 + pad) return false;
  if (!U.X || !U.X.rot) return true;
  const [lx, lz] = toLocal(U.X, x, z), [u, v] = U.FL.uv(lx, lz);
  return u > U.u0 - pad && u < U.u1 + pad && v > U.v0 - pad && v < U.v1 + pad;
}

// floor, ceiling and the inside of the walls of a unit's rooms (with holes for windows and doorways)
export function shell(city, U) {
  const H = city.hm, F = U.FL || U.F;
  const wall = city.bucket(H.wall);
  const y0 = U.y, y1 = U.y + U.h;
  const eps = 0.02;
  const holesFor = (R, face, c) => {
    const out = [];
    // outside openings on this side of the unit
    const ext = { b: R.v0 <= U.v0 + eps ? 'f' : null, f: R.v1 >= U.v1 - eps ? 'b' : null, r: R.u0 <= U.u0 + eps ? 'l' : null, l: R.u1 >= U.u1 - eps ? 'r' : null }[face];
    if (ext) for (const o of U.open) if (o.n === ext) out.push([o.c0, o.c1, o.y0, Math.min(o.y1, y1)]);
    // doorways in the walls between rooms
    const axis = face === 'b' || face === 'f' ? 'u' : 'v';
    for (const w of U.ways) if (w.axis === axis && Math.abs(w.c - c) < PART_T / 2 + eps) out.push([w.c0, w.c1, y0, y0 + w.h]);
    return out;
  };
  for (const R of U.rooms) {
    const fm = H.floor[R.floor];
    const FR = F.rect(R.u0, R.v0, R.u1, R.v1);
    city.bucket(fm).flat(FR.x0, FR.z0, FR.x1, FR.z1, y0 + 0.004, H.floorScale[R.floor], col(R.floorCol || '#ffffff'));
    wall.flat(FR.x0, FR.z0, FR.x1, FR.z1, y1, 0.25, col(R.ceil || '#f4f1ea'), true);
    const wc = col(R.wall);
    lwall(wall, F, 'b', R.v0, R.u0, R.u1, y0, y1, holesFor(R, 'b', R.v0 - PART_T / 2), wc);
    lwall(wall, F, 'f', R.v1, R.u0, R.u1, y0, y1, holesFor(R, 'f', R.v1 + PART_T / 2), wc);
    lwall(wall, F, 'r', R.u0, R.v0, R.v1, y0, y1, holesFor(R, 'r', R.u0 - PART_T / 2), wc);
    lwall(wall, F, 'l', R.u1, R.v0, R.v1, y0, y1, holesFor(R, 'l', R.u1 + PART_T / 2), wc);
    // skirting boards
    if (R.skirt) {
      const sc = col(R.skirt);
      const sk = (n, c, a0, a1) => {
        const hs = holesFor(R, n, n === 'b' ? c - PART_T / 2 : n === 'f' ? c + PART_T / 2 : n === 'r' ? c - PART_T / 2 : c + PART_T / 2).filter((h) => h[2] < y0 + 0.2);
        let a = a0;
        const cuts = hs.map((h) => [h[0], h[1]]).sort((p, q) => p[0] - q[0]);
        for (const [h0, h1] of [...cuts, [a1, a1]]) {
          if (h0 > a + 0.05) plate(city.fine, F, n, c, a, h0, y0, y0 + 0.09, 0.02, sc, 't');
          a = Math.max(a, h1);
        }
      };
      sk('b', R.v0, R.u0, R.u1);
      sk('f', R.v1, R.u0, R.u1);
      sk('r', R.u0, R.v0, R.v1);
      sk('l', R.u1, R.v0, R.v1);
    }
  }
  // the sides and tops of doorways between rooms
  for (const w of U.ways) {
    const wc = col(U.rooms[0].wall);
    if (w.axis === 'u') lreveal(wall, F, 'f', w.c - PART_T / 2, [w.c0, w.c1, y0, y0 + w.h], PART_T, wc, false);
    else lreveal(wall, F, 'l', w.c - PART_T / 2, [w.c0, w.c1, y0, y0 + w.h], PART_T, wc, false);
  }
}

// a window: hole in the wall, reveal, glass, frame and sill (clear = you can see in)
export function windowAt(city, F, n, c, a, w, y0, y1, o) {
  const H = city.hm;
  const t = o.t ?? WALL_T;
  const fc = col(o.frame || '#f6f4ee');
  lreveal(city.fine, F, n, c, [a - w / 2, a + w / 2, y0, y1], t, fc);
  const gm = o.clear ? H.glass : o.lit ? H.glassLit : H.glassDark;
  const k = inward(n);
  lwall(city.bucket(gm), F, n, c + k * t * (o.clear ? 0.5 : 0.35), a - w / 2, a + w / 2, y0, y1, null, null);
  if (o.trim === false) return;
  const fw = 0.08, g = city.fine, L0 = a - w / 2, L1 = a + w / 2;
  plate(g, F, n, c, L0 - fw, L0, y0 - fw, y1 + fw, 0.05, fc, 'l');
  plate(g, F, n, c, L1, L1 + fw, y0 - fw, y1 + fw, 0.05, fc, 'r');
  plate(g, F, n, c, L0, L1, y1, y1 + fw, 0.05, fc, 't');
  plate(g, F, n, c, L0 - 0.12, L1 + 0.12, y0 - 0.07, y0, 0.13, fc, 'lrtb');
  // glazing bars at the glass (seen from both sides when you can look in)
  const ym = y0 + (y1 - y0) * 0.62, back = { f: 'b', b: 'f', l: 'r', r: 'l' }[n];
  const bar = (p0, p1, q0, q1) => {
    plate(g, F, n, c, p0, p1, q0, q1, -t * 0.5 + 0.03, fc);
    if (o.clear) lwall(g, F, back, c + k * (t * 0.5 + 0.03), p0, p1, q0, q1, null, fc);
  };
  if (w > 0.9) bar(a - 0.025, a + 0.025, y0, y1);
  if (y1 - y0 > 1.1) bar(L0, L1, ym, ym + 0.05);
  const sw = Math.min(0.55, w * 0.45);
  if (city.facades) {
    // (the parts that are only there when you are near)
    const [P, Q] = ends(F, n, c, L0, L1);
    city.facades.house(P, Q, y0, y1, fc, o.shutters ? col(o.shutters) : null, sw, fw + 0.04);
  }
  if (o.shutters) {
    const sc = col(o.shutters);
    plate(g, F, n, c, L0 - fw - 0.04 - sw, L0 - fw - 0.04, y0 - 0.04, y1 + 0.04, 0.05, sc, 'lr');
    plate(g, F, n, c, L1 + fw + 0.04, L1 + fw + 0.04 + sw, y0 - 0.04, y1 + 0.04, 0.05, sc, 'lr');
  }
}

// a fence or a railing from (u0, v0) to (u1, v1): one flat piece, us = how many times the picture repeats per metre
function railTo(city, mat, F, u0, v0, u1, v1, y0, y1, colr, us) {
  const P = F.p(u0, v0), Q = F.p(u1, v1);
  city.bucket(mat).wall(P[0], P[1], Q[0], Q[1], y0, y1, 0, us, 1 / (y1 - y0), 0, colr);
}

// ------------------------------------------------------------------ pitched roofs
// footprint [u0,u1] x [v0,v1], walls up to y; kind 'gu' (ridge along the street), 'gv' (gable to the street), 'hip'
function pitchedRoof(city, F, u0, v0, u1, v1, y, kind, tan, o, mat, rc, wallCol, trimCol) {
  const top = city.bucket(mat), tr = city.trim, pl = city.bucket(city.hm.plaster);
  const tc = col(trimCol), wc = col(wallCol);
  const ye = y - o * tan; // height of the eaves edge
  const U0 = u0 - o, U1 = u1 + o, V0 = v0 - o, V1 = v1 + o;
  let ridge;
  if (kind === 'gu' || (kind === 'hip' && u1 - u0 >= v1 - v0)) {
    const vm = (v0 + v1) / 2, yr = y + (vm - v0) * tan;
    ridge = yr;
    if (kind === 'gu') {
      roofFace(top, tr, F, [[U0, ye, V0], [U1, ye, V0], [U1, yr, vm], [U0, yr, vm]], rc, tc);
      roofFace(top, tr, F, [[U1, ye, V1], [U0, ye, V1], [U0, yr, vm], [U1, yr, vm]], rc, tc);
      // gable ends and barge boards
      lface(pl, F, [[u0, y, v0], [u0, y, v1], [u0, yr, vm], [u0, yr, vm]], [-1, 0, 0], wc);
      lface(pl, F, [[u1, y, v1], [u1, y, v0], [u1, yr, vm], [u1, yr, vm]], [1, 0, 0], wc);
      for (const [uu, s] of [[U0, -1], [U1, 1]])
        for (const [va, vb] of [[V0, vm], [V1, vm]]) {
          lface(tr, F, [[uu, ye - 0.22, va], [uu, yr - 0.22, vb], [uu, yr + 0.06, vb], [uu, ye + 0.06, va]], [s, 0, 0], tc);
          lface(tr, F, [[uu - s * 0.06, ye - 0.22, va], [uu - s * 0.06, yr - 0.22, vb], [uu, yr - 0.22, vb], [uu, ye - 0.22, va]], [0, -1, 0], tc);
        }
    } else {
      const d = (v1 - v0) / 2;
      roofFace(top, tr, F, [[U0, ye, V0], [U1, ye, V0], [u1 - d, yr, vm], [u0 + d, yr, vm]], rc, tc);
      roofFace(top, tr, F, [[U1, ye, V1], [U0, ye, V1], [u0 + d, yr, vm], [u1 - d, yr, vm]], rc, tc);
      roofFace(top, tr, F, [[U0, ye, V1], [U0, ye, V0], [u0 + d, yr, vm], [u0 + d, yr, vm]], rc, tc);
      roofFace(top, tr, F, [[U1, ye, V0], [U1, ye, V1], [u1 - d, yr, vm], [u1 - d, yr, vm]], rc, tc);
    }
    // ridge cap
    F.box(tr, kind === 'gu' ? U0 : u0 + (v1 - v0) / 2, yr - 0.02, vm - 0.12, kind === 'gu' ? U1 : u1 - (v1 - v0) / 2, yr + 0.1, vm + 0.12, rc.clone().multiplyScalar(0.8));
  } else {
    const um = (u0 + u1) / 2, yr = y + (um - u0) * tan;
    ridge = yr;
    if (kind === 'gv') {
      roofFace(top, tr, F, [[U0, ye, V1], [U0, ye, V0], [um, yr, V0], [um, yr, V1]], rc, tc);
      roofFace(top, tr, F, [[U1, ye, V0], [U1, ye, V1], [um, yr, V1], [um, yr, V0]], rc, tc);
      lface(pl, F, [[u1, y, v0], [u0, y, v0], [um, yr, v0], [um, yr, v0]], [0, 0, -1], wc);
      lface(pl, F, [[u0, y, v1], [u1, y, v1], [um, yr, v1], [um, yr, v1]], [0, 0, 1], wc);
      for (const [vv, s] of [[V0, -1], [V1, 1]])
        for (const [ua, ub] of [[U0, um], [U1, um]]) {
          lface(tr, F, [[ua, ye - 0.22, vv], [ub, yr - 0.22, vv], [ub, yr + 0.06, vv], [ua, ye + 0.06, vv]], [0, 0, s], tc);
          lface(tr, F, [[ua, ye - 0.22, vv - s * 0.06], [ub, yr - 0.22, vv - s * 0.06], [ub, yr - 0.22, vv], [ua, ye - 0.22, vv]], [0, -1, 0], tc);
        }
      F.box(tr, um - 0.12, yr - 0.02, V0, um + 0.12, yr + 0.1, V1, rc.clone().multiplyScalar(0.8));
    } else {
      const d = (u1 - u0) / 2;
      roofFace(top, tr, F, [[U0, ye, V1], [U0, ye, V0], [um, yr, v0 + d], [um, yr, v1 - d]], rc, tc);
      roofFace(top, tr, F, [[U1, ye, V0], [U1, ye, V1], [um, yr, v1 - d], [um, yr, v0 + d]], rc, tc);
      roofFace(top, tr, F, [[U1, ye, V0], [U0, ye, V0], [um, yr, v0 + d], [um, yr, v0 + d]], rc, tc);
      roofFace(top, tr, F, [[U0, ye, V1], [U1, ye, V1], [um, yr, v1 - d], [um, yr, v1 - d]], rc, tc);
      F.box(tr, um - 0.12, yr - 0.02, v0 + d, um + 0.12, yr + 0.1, v1 - d, rc.clone().multiplyScalar(0.8));
    }
  }
  // fascia boards and gutters along the eaves
  const g = col('#f2f0ea');
  if (kind !== 'gv') {
    F.box(tr, U0, ye - 0.24, V0 - 0.05, U1, ye + 0.02, V0, tc);
    F.box(tr, U0, ye - 0.24, V1, U1, ye + 0.02, V1 + 0.05, tc);
    F.box(tr, U0, ye - 0.2, V0 - 0.16, U1, ye - 0.06, V0 - 0.05, g);
    F.box(tr, U0, ye - 0.2, V1 + 0.05, U1, ye - 0.06, V1 + 0.16, g);
  }
  if (kind !== 'gu') {
    F.box(tr, U0 - 0.05, ye - 0.24, V0, U0, ye + 0.02, V1, tc);
    F.box(tr, U1, ye - 0.24, V0, U1 + 0.05, ye + 0.02, V1, tc);
  }
  return ridge;
}

// ------------------------------------------------------------------ family houses (Mango Heights)
const HOUSE_WALLS = ['#f7d6c1', '#cfe8e0', '#fbe7a1', '#e8d1f0', '#f4c2c2', '#d4e8f5', '#ffffff', '#f2e6d0', '#bfe3c8', '#ffd8b1', '#fde2e4', '#e2ece9'];
const DOOR_COLS = ['#1f6f8a', '#b5281e', '#1d3557', '#f2a93b', '#ffffff', '#2e7d32', '#e76f51', '#5b3a8e', '#3a3a3a'];
const SHUTTERS = ['#5d8f7a', '#3f6b8f', '#8f5d4a', '#ffffff', '#2a9d8f', '#e9c46a', '#264653'];
const ROOFS = [['tiles', '#c0643a'], ['tiles', '#b5532c'], ['tiles', '#cf7a4a'], ['tiles', '#a84c30'], ['shingles', '#6b6f73'], ['shingles', '#7a5a48'], ['shingles', '#4f6d7a'], ['shingles', '#8c8c86']];
const WALL_INSIDE = ['#f4efe6', '#e9f0ec', '#f6e9dc', '#e8eef5', '#fbf3e4', '#f0e6ef', '#eef0e2', '#fdf6ec'];
const FLOOR_WOOD = ['#c8955a', '#a8764a', '#d9b07a', '#8a5a3a', '#e0c49a'];

export function house(city, L, r, opts = {}) {
  const side = L.street[0];
  const F = frame(L, side);
  const W = F.W, D = F.D;
  const H = city.hm;
  const t = WALL_T;
  // size and place on the lot
  let sm = W >= 12 ? r.range(1.3, 2.2) : 1.0;
  let hw = W - 2 * sm;
  if (hw > 14) {
    sm = (W - 14) / 2;
    hw = 14;
  }
  const sb = opts.sb || r.range(3.6, 4.8);
  const hd = clamp(Math.min(D - sb - 0.8, r.range(8.5, 11.5)), 7, 12);
  const hu0 = sm, hu1 = sm + hw, hv0 = sb, hv1 = sb + hd;
  const floors = hw * hd > 90 && r() < 0.55 ? 2 : 1;
  const fy = 0.45, storey = 3.1, ceil = 2.85;
  const wallTop = fy + floors * storey - 0.05;
  const wallCol = r.pick(HOUSE_WALLS);
  const trimCol = r() < 0.75 ? '#fbfaf6' : r.pick(['#f1e4cc', '#e8eef0', '#3a3a3a']);
  const wc = col(wallCol), tc = col(trimCol);
  const shutters = r() < 0.4 ? r.pick(SHUTTERS) : null;
  const doorCol = r.pick(DOOR_COLS);
  const [roofKind, roofHex] = r.pick(ROOFS);
  const roofType = hw / hd > 1.25 ? (r() < 0.6 ? 'gu' : 'hip') : r() < 0.4 ? 'gv' : r() < 0.6 ? 'hip' : 'gu';
  const tan = r.range(0.42, 0.62);
  // garage on one side of bigger houses
  const garage = hw >= 11 && r() < 0.5 ? (r() < 0.5 ? 'l' : 'r') : null;
  const gw = 3.5;
  const iu0 = garage === 'l' ? hu0 + gw + 0.2 : hu0 + t;
  const iu1 = garage === 'r' ? hu1 - gw - 0.2 : hu1 - t;
  const iv0 = hv0 + t, iv1 = hv1 - t;
  const uw = iu1 - iu0;

  // ---- floor plan: open living room and kitchen at the front, bedrooms and a bathroom at the back
  const vb = iv0 + (iv1 - iv0) * r.range(0.5, 0.58);
  const flip = r() < 0.5; // kitchen on the left or the right
  const bw = r.range(2.3, 2.8);
  const backRooms = [];
  if (uw > 10.5) {
    const b1 = iu0 + (uw - bw) / 2;
    backRooms.push(['bedroom', iu0, b1 - PART_T / 2], ['bathroom', b1 + PART_T / 2, b1 + bw - PART_T / 2], ['kidsroom', b1 + bw + PART_T / 2, iu1]);
  } else if (flip) backRooms.push(['bathroom', iu0, iu0 + bw], ['bedroom', iu0 + bw + PART_T, iu1]);
  else backRooms.push(['bedroom', iu0, iu1 - bw - PART_T], ['bathroom', iu1 - bw, iu1]);
  const wIn = r.pick(WALL_INSIDE);
  const woodCol = r.pick(FLOOR_WOOD);
  const rooms = [{ name: 'living', u0: iu0, v0: iv0, u1: iu1, v1: vb, floor: 'wood', floorCol: woodCol, wall: wIn, skirt: '#ffffff' }];
  const ways = [];
  for (const [name, a, b] of backRooms) {
    const bath = name === 'bathroom';
    rooms.push({ name, u0: a, v0: vb + PART_T, u1: b, v1: iv1, floor: bath ? 'tile' : r() < 0.25 ? 'carpet' : 'wood', floorCol: bath ? r.pick(['#ffffff', '#dfeef0', '#f3e6d8']) : name === 'kidsroom' ? r.pick(['#bfe3f2', '#f6c6d8', '#d8f0c2']) : woodCol, wall: bath ? '#eef6f6' : name === 'kidsroom' ? r.pick(['#d6ecfa', '#fde0ec', '#e6f6d6', '#fff2c2']) : r.pick(WALL_INSIDE), skirt: bath ? null : '#ffffff' });
    const mid = (a + b) / 2, dw = 0.9;
    const c = clamp(mid + (b - a) * 0.2 * (r() - 0.5), a + 0.6, b - 0.6 - dw);
    ways.push({ axis: 'u', c: vb + PART_T / 2, c0: c, c1: c + dw, h: 2.1 });
  }

  // ---- openings
  const holes = { f: [], b: [], l: [], r: [] };
  const wins = [];
  const open = [];
  const lit = () => r() < 0.4;
  const addWin = (n, a, w, y0, y1, ground) => {
    holes[n].push([a - w / 2, a + w / 2, y0, y1]);
    wins.push({ n, a, w, y0, y1, clear: ground, lit: !ground && lit() });
    if (ground) open.push({ n, c0: a - w / 2, c1: a + w / 2, y0, y1 });
  };
  const gy0 = fy + 0.85, gy1 = fy + 2.25;
  // front door in the living room
  const dw = 1.0, dh = 2.15;
  const dc = clamp(iu0 + uw * (flip ? 0.62 : 0.38) + r.range(-0.4, 0.4), iu0 + 1.2, iu1 - 1.2);
  holes.f.push([dc - dw / 2, dc + dw / 2, fy, fy + dh]);
  open.push({ n: 'f', c0: dc - dw / 2, c1: dc + dw / 2, y0: fy, y1: fy + dh, door: true });
  // front windows either side of the door
  const sideA = [iu0 + 0.5, dc - dw / 2 - 0.9], sideB = [dc + dw / 2 + 0.9, iu1 - 0.5];
  for (const [a, b] of [sideA, sideB]) {
    const span = b - a;
    if (span < 1.2) continue;
    const w = Math.min(span - 0.2, span > 3.4 ? 1.8 : 1.3);
    addWin('f', (a + b) / 2, w, gy0, gy1, true);
  }
  // back windows, one per room
  for (const [name, a, b] of backRooms) {
    if (name === 'bathroom') addWin('b', (a + b) / 2, 0.7, fy + 1.45, fy + 2.15, true);
    else addWin('b', (a + b) / 2, Math.min(1.4, b - a - 1.2), gy0, gy1, true);
  }
  // side windows (not on the garage side)
  for (const n of ['l', 'r']) {
    if (garage === n) continue;
    addWin(n, (iv0 + vb) / 2, 1.2, gy0, gy1, true);
    const br = n === 'l' ? backRooms[0] : backRooms[backRooms.length - 1];
    if (br[0] === 'bathroom') addWin(n, (vb + iv1) / 2, 0.6, fy + 1.45, fy + 2.1, true);
    else addWin(n, (vb + iv1) / 2, 1.1, gy0, gy1, true);
  }
  // the upper floor (curtains drawn)
  if (floors === 2) {
    const uy0 = fy + storey + 0.85, uy1 = fy + storey + 2.2;
    const n = Math.max(2, Math.floor(hw / 3));
    for (let k = 0; k < n; k++) addWin('f', hu0 + (hw * (k + 0.5)) / n, 1.2, uy0, uy1, false);
    for (let k = 0; k < n; k++) addWin('b', hu0 + (hw * (k + 0.5)) / n, 1.2, uy0, uy1, false);
    addWin('l', hv0 + hd / 2, 1.1, uy0, uy1, false);
    addWin('r', hv0 + hd / 2, 1.1, uy0, uy1, false);
  }
  // garage door
  let gd = null;
  if (garage) {
    const g0 = garage === 'l' ? hu0 : hu1 - gw;
    gd = [g0 + 0.35, g0 + gw - 0.35, 0.15, 2.45];
    holes.f.push(gd);
  }

  // ---- outside walls (from the ground: the house stands on a low plinth)
  const pl = city.bucket(H.plaster);
  lwall(pl, F, 'f', hv0, hu0, hu1, 0.15, wallTop, holes.f, wc);
  lwall(pl, F, 'b', hv1, hu0, hu1, 0.15, wallTop, holes.b, wc);
  lwall(pl, F, 'l', hu0, hv0, hv1, 0.15, wallTop, holes.l, wc);
  lwall(pl, F, 'r', hu1, hv0, hv1, 0.15, wallTop, holes.r, wc);
  const plinth = wc.clone().multiplyScalar(0.72);
  const pcut = gd ? [[gd[0], gd[1]]] : [];
  pbox(city.trim, F, 'f', hv0, hu0 - 0.04, gd ? gd[0] : hu1 + 0.04, 0.15, fy, 0, 0.04, plinth);
  if (gd) pbox(city.trim, F, 'f', hv0, gd[1], hu1 + 0.04, 0.15, fy, 0, 0.04, plinth);
  pbox(city.trim, F, 'b', hv1, hu0 - 0.04, hu1 + 0.04, 0.15, fy, 0, 0.04, plinth);
  pbox(city.trim, F, 'l', hu0, hv0, hv1, 0.15, fy, 0, 0.04, plinth);
  pbox(city.trim, F, 'r', hu1, hv0, hv1, 0.15, fy, 0, 0.04, plinth);
  void pcut;
  // corner boards and a band between the floors
  for (const [u, v] of [[hu0, hv0], [hu1, hv0], [hu0, hv1], [hu1, hv1]]) F.box(city.fine, u - 0.07, fy, v - 0.07, u + 0.07, wallTop, v + 0.07, tc);
  if (floors === 2) {
    const yb = fy + storey - 0.1;
    pbox(city.fine, F, 'f', hv0, hu0, hu1, yb, yb + 0.16, 0, 0.05, tc);
    pbox(city.fine, F, 'b', hv1, hu0, hu1, yb, yb + 0.16, 0, 0.05, tc);
    pbox(city.fine, F, 'l', hu0, hv0, hv1, yb, yb + 0.16, 0, 0.05, tc);
    pbox(city.fine, F, 'r', hu1, hv0, hv1, yb, yb + 0.16, 0, 0.05, tc);
  }
  const wallC = { f: hv0, b: hv1, l: hu0, r: hu1 };
  for (const w of wins) windowAt(city, F, w.n, wallC[w.n], w.a, w.w, w.y0, w.y1, { clear: w.clear, lit: w.lit, frame: trimCol, shutters: w.w > 0.9 ? shutters : null });
  // front door: reveal, frame, a little light
  lreveal(city.fine, F, 'f', hv0, [dc - dw / 2, dc + dw / 2, fy, fy + dh], t, tc, false);
  pbox(city.fine, F, 'f', hv0, dc - dw / 2 - 0.12, dc - dw / 2, fy, fy + dh + 0.12, -0.01, 0.06, tc);
  pbox(city.fine, F, 'f', hv0, dc + dw / 2, dc + dw / 2 + 0.12, fy, fy + dh + 0.12, -0.01, 0.06, tc);
  pbox(city.fine, F, 'f', hv0, dc - dw / 2 - 0.2, dc + dw / 2 + 0.2, fy + dh + 0.12, fy + dh + 0.26, -0.01, 0.09, tc);
  pbox(city.neonTubes, F, 'f', hv0, dc + dw / 2 + 0.28, dc + dw / 2 + 0.4, fy + 1.85, fy + 2.05, 0, 0.12, col('#ffd9a0'));
  const door = addDoor(city, F, 'f', hv0, dc - dw / 2, dc + dw / 2, fy, dh, t, 'wood', doorCol);
  // garage door: panels set into the opening
  if (gd) {
    lreveal(city.fine, F, 'f', hv0, gd, t, tc, false);
    const gc = col(r() < 0.6 ? '#f4f2ec' : trimCol);
    pbox(city.fine, F, 'f', hv0, gd[0], gd[1], gd[2], gd[3], -0.16, -0.1, gc);
    for (let k = 1; k < 4; k++) pbox(city.fine, F, 'f', hv0, gd[0] + 0.05, gd[1] - 0.05, gd[2] + k * 0.57, gd[2] + k * 0.57 + 0.04, -0.1, -0.08, gc.clone().multiplyScalar(0.85));
  }

  // ---- roof
  const roofMat = roofKind === 'tiles' ? H.tiles : H.shingles;
  const rc = col(roofHex, 0.12, r);
  const ridge = pitchedRoof(city, F, hu0, hv0, hu1, hv1, wallTop, roofType, tan, 0.5, roofMat, rc, wallCol, trimCol);
  // solar panels on some roofs
  if (roofType === 'gu' && r() < 0.3) {
    const vm = (hv0 + hv1) / 2, back = r() < 0.5;
    const n = Math.floor((hw - 2) / 1.1);
    for (let k = 0; k < n; k++)
      for (let row = 0; row < 2; row++) {
        const ua = hu0 + 1 + k * 1.1, ub = ua + 1.0;
        const d0 = 0.6 + row * 1.75, d1 = d0 + 1.65;
        const va = back ? vm + (hv1 - vm) * 0 + d0 : vm - d0, vb2 = back ? vm + d1 : vm - d1;
        const ya = wallTop + (Math.abs(vm - hv0) - Math.abs(va - vm)) * tan + 0.08, yb = wallTop + (Math.abs(vm - hv0) - Math.abs(vb2 - vm)) * tan + 0.08;
        if (Math.abs(vb2 - vm) > hd / 2 - 0.3) continue;
        lface(city.metal, F, [[ua, ya, va], [ub, ya, va], [ub, yb, vb2], [ua, yb, vb2]], [0, 1, back ? 0.5 : -0.5], col('#1c2a40'));
      }
  }

  // ---- porch or stoop, steps, path, garden
  const sw = city.bucket(city.mats.sidewalk);
  const raise = (u0, v0, u1, v1, y) => {
    const R = F.rect(u0, v0, u1, v1);
    city.raise(R.x0, R.z0, R.x1, R.z1, y);
  };
  raise(hu0, hv0, hu1, hv1, fy);
  const deck = col(r() < 0.5 ? '#d8d2c6' : '#9a7a5a');
  let stepV, stepA, stepB;
  if (r() < 0.55) {
    // porch with columns and its own little roof
    const full = r() < 0.35;
    const pu0 = full ? hu0 + 0.2 : clamp(dc - r.range(1.8, 2.8), hu0 + 0.2, hu1 - 3);
    const pu1 = full ? hu1 - 0.2 - (garage === 'r' ? gw : 0) : clamp(dc + r.range(1.8, 2.8), pu0 + 3, hu1 - 0.2);
    const pa = full && garage === 'l' ? Math.max(pu0, hu0 + gw + 0.1) : pu0;
    const pd = 2.2;
    F.box(city.trim, pa, 0.15, hv0 - pd, pu1, fy, hv0, deck);
    raise(pa, hv0 - pd, pu1, hv0, fy);
    stepV = hv0 - pd;
    stepA = dc - 0.8;
    stepB = dc + 0.8;
    const py = floors === 1 ? wallTop - 0.55 : fy + storey - 0.05;
    const pf = py - 0.35;
    // columns
    const cols = [pa + 0.15, pu1 - 0.15];
    const nmid = Math.floor((pu1 - pa) / 2.6);
    for (let k = 1; k < nmid; k++) {
      const u = lerp(pa + 0.15, pu1 - 0.15, k / nmid);
      if (Math.abs(u - dc) > 1.0) cols.push(u);
    }
    for (const u of cols) {
      F.box(city.trim, u - 0.1, fy, hv0 - pd + 0.1, u + 0.1, pf, hv0 - pd + 0.3, tc);
      const [x, z] = F.p(u, hv0 - pd + 0.2);
      city.addCircle(x, z, 0.16, 3);
    }
    // shed roof
    roofFace(city.bucket(roofMat), city.trim, F, [[pa - 0.2, pf, hv0 - pd - 0.3], [pu1 + 0.2, pf, hv0 - pd - 0.3], [pu1 + 0.2, py, hv0], [pa - 0.2, py, hv0]], rc, tc);
    F.box(city.trim, pa - 0.2, pf - 0.22, hv0 - pd - 0.35, pu1 + 0.2, pf + 0.02, hv0 - pd - 0.3, tc);
    const R = F.rect(pa - 0.2, hv0 - pd - 0.3, pu1 + 0.2, hv0);
    city.addBox(R.x0, R.z0, R.x1, R.z1, py + 0.1, pf - 0.1);
    // railings with balusters (gap for the steps)
    if (r() < 0.6) {
      const rail = (u0, u1, v0, v1) => {
        if (Math.abs(u1 - u0) + Math.abs(v1 - v0) < 0.3) return;
        F.box(city.fine, Math.min(u0, u1) - 0.04, fy + 0.86, Math.min(v0, v1) - 0.04, Math.max(u0, u1) + 0.04, fy + 0.93, Math.max(v0, v1) + 0.04, tc);
        F.box(city.fine, Math.min(u0, u1) - 0.03, fy + 0.1, Math.min(v0, v1) - 0.03, Math.max(u0, u1) + 0.03, fy + 0.15, Math.max(v0, v1) + 0.03, tc);
        railTo(city, H.bars, F, u0, v0, u1, v1, fy + 0.13, fy + 0.88, tc, 1.1);
        const Rr = F.rect(Math.min(u0, u1) - 0.05, Math.min(v0, v1) - 0.05, Math.max(u0, u1) + 0.05, Math.max(v0, v1) + 0.05);
        city.addBox(Rr.x0, Rr.z0, Rr.x1, Rr.z1, fy + 0.95);
      };
      const vf = hv0 - pd + 0.2;
      rail(pa + 0.25, stepA, vf, vf);
      rail(stepB, pu1 - 0.25, vf, vf);
      rail(pa + 0.15, pa + 0.15, vf + 0.15, hv0 - 0.05);
      rail(pu1 - 0.15, pu1 - 0.15, vf + 0.15, hv0 - 0.05);
    }
  } else {
    // stoop with a small canopy over the door
    stepA = dc - 0.9;
    stepB = dc + 0.9;
    F.box(city.trim, stepA, 0.15, hv0 - 1.3, stepB, fy, hv0, deck);
    raise(stepA, hv0 - 1.3, stepB, hv0, fy);
    stepV = hv0 - 1.3;
    F.box(city.trim, dc - 0.95, fy + dh + 0.32, hv0 - 1.0, dc + 0.95, fy + dh + 0.45, hv0, tc);
    for (const s of [-1, 1]) F.box(city.trim, dc + s * 0.8 - 0.05, fy + dh - 0.1, hv0 - 0.3, dc + s * 0.8 + 0.05, fy + dh + 0.32, hv0, tc);
  }
  // one step down to the path
  F.box(city.trim, stepA, 0.15, stepV - 0.34, stepB, 0.3, stepV, deck);
  raise(stepA, stepV - 0.34, stepB, stepV, 0.3);
  // front yard: lawn, path, driveway, fence, plants, mailbox
  const grass = city.bucket(city.mats.grass);
  const LR = F.rect(0, 0, W, D);
  grass.flat(LR.x0, LR.z0, LR.x1, LR.z1, 0.165, 0.2);
  const pathR = F.rect(dc - 0.6, 0, dc + 0.6, stepV - 0.34);
  sw.flat(pathR.x0, pathR.z0, pathR.x1, pathR.z1, 0.175, 0.25);
  if (gd) {
    const dr = F.rect(gd[0] - 0.1, 0, gd[1] + 0.1, hv0);
    sw.flat(dr.x0, dr.z0, dr.x1, dr.z1, 0.18, 0.25);
    // somebody's car on the drive
    if (opts.parked && sb > 6) city.parking.push({ x: F.x((gd[0] + gd[1]) / 2, hv0 - 3), z: F.z((gd[0] + gd[1]) / 2, hv0 - 3), rot: F.yaw(0, -1) });
  }
  // steps from the path down to the pavement, where the lot lies higher than the street
  if (placeNow() && placeNow().y && city.steps) {
    const o = F.dir(0, -1);
    city.steps(F.x(dc, 0), F.z(dc, 0), o[0], o[1], 1.5, 0.15);
  }
  const fence = r();
  const gaps = [[dc - 0.75, dc + 0.75]];
  if (gd) gaps.push([gd[0] - 0.2, gd[1] + 0.2]);
  gaps.sort((a, b) => a[0] - b[0]);
  let fa = 0.15;
  const fv0 = 0.12, fv1 = 0.24;
  for (const [g0, g1] of [...gaps, [W - 0.15, W]]) {
    const fb = g0;
    if (fb - fa > 0.3) {
      if (fence < 0.35) {
        // hedge
        F.box(city.trim, fa, 0.15, fv0 - 0.15, fb, r.range(0.8, 1.1), fv1 + 0.2, col('#3f6b35', 0.15, r));
      } else if (fence < 0.65) {
        // low garden wall with a cap
        F.box(city.trim, fa, 0.15, fv0, fb, 0.75, fv1, wc);
        F.box(city.trim, fa - 0.03, 0.75, fv0 - 0.03, fb + 0.03, 0.82, fv1 + 0.03, tc);
      } else {
        // white picket fence
        const pc = col('#f7f5ef');
        railTo(city, H.fence, F, fa, fv0 + 0.06, fb, fv0 + 0.06, 0.15, 0.95, pc, 1.25);
      }
      const Rf = F.rect(fa, fv0 - 0.05, fb, fv1 + 0.05);
      city.addBox(Rf.x0, Rf.z0, Rf.x1, Rf.z1, 0.95);
    }
    fa = Math.max(fa, g1);
  }
  // mailbox by the path
  {
    const u = dc + 1.0, v = 0.5;
    F.box(city.fine, u - 0.04, 0.15, v - 0.04, u + 0.04, 1.05, v + 0.04, col('#4a4a4a'));
    F.box(city.fine, u - 0.14, 1.05, v - 0.25, u + 0.14, 1.3, v + 0.2, col(r.pick(['#1d3557', '#2a2a2a', '#b5281e', '#ffffff'])));
  }
  // shrubs along the front of the house
  for (let u = hu0 + 0.5; u < hu1 - 0.4; u += r.range(0.9, 1.5)) {
    if (Math.abs(u - dc) < 2.0 || (gd && u > gd[0] - 0.4 && u < gd[1] + 0.4)) continue;
    const s = r.range(0.35, 0.55);
    const [x, z] = F.p(u, hv0 - 0.6);
    city.fine.ball(x, 0.17 + s * 0.7, z, s, s * 0.85, s, col(r.pick(['#3c7a3a', '#4f8f3f', '#2f6a3a', '#5a9a4a']), 0.1, r), 6);
    if (r() < 0.3) city.fine.ball(x + 0.1, 0.17 + s * 1.3, z, 0.08, 0.08, 0.08, col(r.pick(['#ff6fa0', '#ffd23f', '#ff8c42', '#ffffff'])), 4);
  }
  if (r() < 0.6) {
    const u = r() < 0.5 ? 1.3 : W - 1.3;
    if (Math.abs(u - dc) > 2) {
      const [x, z] = F.p(u, r.range(1.4, sb - 1.2));
      city.palm(x, 0.17, z, r);
    }
  }
  // air conditioner on the side
  {
    const n = garage === 'l' ? 'r' : 'l';
    const u = n === 'l' ? hu0 - 0.55 : hu1 + 0.55, v = hv1 - 1.5;
    F.box(city.fine, u - 0.4, 0.17, v - 0.45, u + 0.4, 0.9, v + 0.45, col('#c9cbcd'));
    F.box(city.fine, u - 0.3, 0.9, v - 0.35, u + 0.3, 0.92, v + 0.35, col('#55595c'));
    const [x, z] = F.p(u, v);
    city.addCircle(x, z, 0.55, 1);
  }

  // ---- the unit you can walk into
  const U = addUnit(city, F, {
    kind: 'home', name: r.pick(['Cozy house', 'Family home', 'Somebody\'s house', 'Beach cottage', 'Sweet home']),
    u0: iu0, v0: iv0, u1: iu1, v1: iv1, y: fy, h: ceil, rooms, ways, open, doors: [door], flip, seed: Math.floor(r() * 1e9),
    backRooms: backRooms.map(([n, a, b]) => ({ n, a, b })), vb, dc, wallCol,
  });
  void U;
  // collision: walls, partitions and the roof
  const passages = [{ u0: dc - dw / 2, v0: hv0 - 0.01, u1: dc + dw / 2, v1: iv0 + 0.01 }];
  for (const w of ways) passages.push({ u0: w.c0, v0: vb - 0.01, u1: w.c1, v1: vb + PART_T + 0.01 });
  solids(city, F, { u0: hu0, v0: hv0, u1: hu1, v1: hv1 }, [...rooms, ...passages], fy + ceil, { y0: fy + ceil, h: ridge + 0.3 });
  city.footprints.push([F.rect(hu0, hv0, hu1, hv1).x0, F.rect(hu0, hv0, hu1, hv1).z0, F.rect(hu0, hv0, hu1, hv1).x1, F.rect(hu0, hv0, hu1, hv1).z1, ridge]);
  return ridge;
}

// ------------------------------------------------------------------ shop fronts and entrances
// the ground floor band on the street side: shops, apartment entrances, hotel and office lobbies.
// segs: [{a0, a1, type: 'shop'|'lobby'|'hotel'|'office', depth, sub?, name?}]
export function frontBand(city, F, r, { top, segs, bandCol, frameCol = '#2b2b2b', sign = true, deco = false, blind = [] }) {
  const H = city.hm, t = WALL_T;
  const holes = [];
  const bc = col(bandCol), fc = col(frameCol);
  const glassG = city.bucket(H.glass);
  const tall = top > 4;
  const office = segs.some((x) => x.type === 'office');
  const winTop = office ? top - 0.7 : tall ? Math.min(top - 1.25, 3.35) : top - 0.9;
  const units = [];
  for (const s of segs) {
    const a0 = s.a0, a1 = s.a1, w = a1 - a0;
    const ins = (n) => (n === 'l' ? (a0 < 0.05 ? t : PART_T / 2) : a1 > F.W - 0.05 ? t : PART_T / 2);
    const U = { kind: s.type, sub: s.sub, u0: a0 + ins('l'), v0: t, u1: a1 - ins('r'), v1: s.depth, y: 0.15, h: (s.type === 'office' ? top - 0.5 : top - 0.45) - 0.15, open: [], ways: [], doors: [], seed: Math.floor(r() * 1e9) };
    const winY0 = s.type === 'hotel' || s.type === 'office' ? 0.45 : 0.7;
    // door position
    let dw = s.type === 'lobby' ? 1.1 : s.type === 'shop' ? (w > 9 && r() < 0.4 ? 1.8 : 1.15) : 2.0;
    let dc = s.type === 'shop' ? lerp(a0 + 1.2 + dw / 2, a1 - 1.2 - dw / 2, r.pick([0.0, 0.5, 1.0, 0.5])) : (a0 + a1) / 2;
    if (w < dw + 1.4) dc = (a0 + a1) / 2;
    const dh = s.type === 'office' ? 2.8 : 2.4;
    holes.push([dc - dw / 2, dc + dw / 2, 0.15, 0.15 + dh, 'door']);
    U.open.push({ n: 'f', c0: dc - dw / 2, c1: dc + dw / 2, y0: 0.15, y1: 0.15 + dh, door: true });
    // transom above the door
    if (winTop - (0.15 + dh) > 0.4) {
      holes.push([dc - dw / 2, dc + dw / 2, 0.27 + dh, winTop, 'win']);
      U.open.push({ n: 'f', c0: dc - dw / 2, c1: dc + dw / 2, y0: 0.27 + dh, y1: winTop });
    }
    // display windows split into panes
    const pier = s.type === 'lobby' ? 0.35 : 0.45;
    const runs = s.type === 'lobby' ? [[dc + dw / 2 + 0.15, Math.min(a1 - pier, dc + dw / 2 + 0.75)], [Math.max(a0 + pier, dc - dw / 2 - 0.75), dc - dw / 2 - 0.15]] : [[a0 + pier, dc - dw / 2 - 0.25], [dc + dw / 2 + 0.25, a1 - pier]];
    const paneMax = deco ? 1.6 : s.type === 'office' ? 2.0 : 2.5;
    for (const [ra, rb] of runs) {
      if (rb - ra < 0.4) continue;
      const n = Math.max(1, Math.ceil((rb - ra) / paneMax));
      const pw = (rb - ra - (n - 1) * 0.14) / n;
      for (let k = 0; k < n; k++) {
        const pa = ra + k * (pw + 0.14);
        const y0 = s.type === 'lobby' ? 0.45 : winY0;
        holes.push([pa, pa + pw, y0, winTop, 'win']);
        U.open.push({ n: 'f', c0: pa, c1: pa + pw, y0, y1: winTop });
      }
    }
    U.door = { dc, dw, dh };
    const type = s.type === 'lobby' ? 'wood' : 'glass';
    const door = addDoor(city, F, 'f', 0, dc - dw / 2, dc + dw / 2, 0.15, dh, t, type, s.type === 'lobby' ? r.pick(DOOR_COLS) : '#2b2b2b', { auto: s.type !== 'lobby', double: dw > 1.5 });
    U.doors.push(door);
    // the sign over the shop
    if (s.type === 'shop' || s.type === 'office') {
      const list = SIGNS.map((e, i) => [e, i]).filter(([e]) => e[3] === (s.type === 'office' ? 'office' : s.sub));
      let [e, idx] = s.signIdx !== undefined ? [SIGNS[s.signIdx], s.signIdx] : r.pick(list);
      if (s.sub === 'cars') [e, idx] = list[Math.abs(Math.round(F.p(0, 0)[0])) % list.length]; // (a different name in every part of town)
      if (s.sub === 'jewels') [e, idx] = list[s.jeweller];
      U.name = titleCase(e[0]);
      if (sign) {
        const sy0 = tall ? winTop + 0.35 : winTop + 0.12, sy1 = tall ? Math.min(top - 0.25, sy0 + 0.75) : top - 0.12;
        const sw2 = Math.min(w - 0.6, (sy1 - sy0) * 9);
        const sc = (a0 + a1) / 2;
        pbox(city.trim, F, 'f', 0, sc - sw2 / 2 - 0.05, sc + sw2 / 2 + 0.05, sy0 - 0.05, sy1 + 0.05, 0, 0.12, col(e[1]).multiplyScalar(0.8));
        const [u0, v0, u1, v1] = H.signCells[idx];
        const P = F.p(sc - sw2 / 2, -0.125), Q = F.p(sc + sw2 / 2, -0.125);
        const n = F.dir(0, -1);
        city.bucket(H.sign).quad([P[0], sy0, P[1]], [Q[0], sy0, Q[1]], [Q[0], sy1, Q[1]], [P[0], sy1, P[1]], [n[0], 0, n[1]], [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
      }
    } else if (s.type === 'lobby') {
      U.name = 'Apartment lobby';
      // a canopy and the house number
      pbox(city.trim, F, 'f', 0, dc - 1.0, dc + 1.0, 0.15 + dh + 0.25, 0.15 + dh + 0.37, 0, 1.1, col('#2b2b2b'));
      pbox(city.trim, F, 'f', 0, dc + dw / 2 + 0.2, dc + dw / 2 + 0.55, 1.6, 1.85, 0, 0.03, col('#1d3557'));
      pbox(city.neonTubes, F, 'f', 0, dc - 0.15, dc + 0.15, 0.15 + dh + 0.2, 0.15 + dh + 0.25, 0.3, 0.6, col('#ffe0b0'));
    } else U.name = s.name || 'Lobby';
    U.rooms = [{ u0: U.u0, v0: U.v0, u1: U.u1, v1: U.v1, floor: s.floor || 'tile', floorCol: s.floorCol || '#ffffff', wall: s.wall || '#f2eee6', ceil: '#f7f5f0', skirt: s.type === 'lobby' ? '#6b5a4a' : null }];
    units.push(U);
  }
  // stretches without a shop of their own (the side of the shop on the corner): tall dark windows
  for (const [ba, bb] of blind) {
    const n = Math.floor((bb - ba - 0.8) / 2.3);
    if (n < 1) continue;
    const st = (bb - ba) / n;
    for (let k = 0; k < n; k++) holes.push([ba + st * k + 0.4, ba + st * (k + 1) - 0.4, 0.8, winTop, 'blind']);
  }
  // the band wall with all the holes, the reveals and the glass
  lwall(city.bucket(H.plaster), F, 'f', 0, 0, F.W, 0.15, top, holes.map((h) => h.slice(0, 4)), bc);
  // a darker plinth along the bottom (not across the doors)
  {
    let a = -0.02;
    const doors = holes.filter((h) => h[4] === 'door').sort((p, q) => p[0] - q[0]);
    for (const [h0, h1] of [...doors.map((h) => [h[0] - 0.02, h[1] + 0.02]), [F.W + 0.02, F.W + 0.02]]) {
      if (h0 > a + 0.05) pbox(city.trim, F, 'f', 0, a, h0, 0.15, 0.45, 0, 0.05, bc.clone().multiplyScalar(0.7));
      a = h1;
    }
  }
  for (const h of holes) {
    lreveal(city.fine, F, 'f', 0, h.slice(0, 4), t, fc, h[4] !== 'door');
    if (h[4] === 'blind') lwall(city.bucket(r() < 0.5 ? H.glassLit : H.glassDark), F, 'f', t * 0.45, h[0], h[1], h[2], h[3], null, null);
    if (h[4] === 'win') {
      lwall(glassG, F, 'f', t * 0.45, h[0], h[1], h[2], h[3], null, null);
      // thin frame where the glass meets the reveal
      pbox(city.fine, F, 'f', 0, h[0], h[1], h[2], h[2] + 0.06, -t * 0.5, -t * 0.4, fc);
      pbox(city.fine, F, 'f', 0, h[0], h[1], h[3] - 0.05, h[3], -t * 0.5, -t * 0.4, fc);
    }
  }
  for (const U of units) {
    addUnit(city, F, U);
  }
  return units;
}

// a rectangle in frame G, seen from frame F of the same building
function inFrame(F, G, u0, v0, u1, v1) {
  const a = F.uv(...G.p(u0, v0)), b = F.uv(...G.p(u1, v1));
  return { u0: Math.min(a[0], b[0]), v0: Math.min(a[1], b[1]), u1: Math.max(a[0], b[0]), v1: Math.max(a[1], b[1]) };
}
// real shops along the other streets of a building too, in what room is left behind the ones already there
export function sideShops(city, L, units, sides, r, { top, bandCol, frameCol, sign = true }) {
  const out = [];
  for (const side of sides) {
    const G = frame(L, side);
    const used = [...units, ...out].map((U) => inFrame(G, U.FL, U.u0 - 0.2, U.v0 - 0.2, U.u1 + 0.2, U.v1 + 0.2));
    // the longest free stretch along this street
    let best = [0, 0], a = 0;
    const cuts = used.filter((q) => q.v0 < 5.6).map((q) => [q.u0, q.u1]).sort((p, q) => p[0] - q[0]);
    for (const [c0, c1] of [...cuts, [G.W, G.W]]) {
      if (c0 - a > best[1] - best[0]) best = [a, c0];
      a = Math.max(a, c1);
    }
    [a] = best;
    const b = Math.min(G.W, best[1]);
    let segs = [];
    if (b - a >= 5) {
      let depth = Math.min(G.D - 0.6, r.range(8.5, 10.5));
      for (const q of used) if (q.u1 > a && q.u0 < b) depth = Math.min(depth, q.v0);
      const n = b - a > 19 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const sub = r.pick(SHOP_KINDS);
        segs.push({ a0: a + ((b - a) * k) / n, a1: a + ((b - a) * (k + 1)) / n, type: 'shop', sub, depth, ...shopLook(sub, r) });
      }
    }
    const blind = segs.length ? [[0, a], [b, G.W]] : [[0, G.W]];
    out.push(...frontBand(city, G, r, { top, segs, bandCol, frameCol, sign, blind: blind.filter(([p, q]) => q - p > 2.4) }));
  }
  return out;
}

// collision for a building whose ground floor has units along its street side
function bandSolids(city, F, units, ceilY, top) {
  const holes = [];
  for (const U of units) {
    const d = U.door;
    holes.push(inFrame(F, U.FL, U.u0, U.v0, U.u1, U.v1), inFrame(F, U.FL, d.dc - d.dw / 2, -0.01, d.dc + d.dw / 2, U.v0 + 0.01));
  }
  return solids(city, F, { u0: 0, v0: 0, u1: F.W, v1: F.D }, holes, ceilY, { y0: ceilY, h: top });
}
// the floors you can go up to from an apartment lobby (made by floors.js when you get there)
function upstairs(units, bld) {
  const X = placeNow();
  if (X) for (const l of bld.levels) l.y += X.y;
  for (const U of units) {
    if (U.kind !== 'lobby') continue;
    U.bld = bld;
    bld.lobby = U;
  }
}

// pick shops for a front of width W: one or two shops, maybe with an apartment entrance
function shopSegs(W, r, { lobby = false, depth = 10, D = 18, guns = false, cars = false, jeweller = -1 }) {
  const segs = [];
  let a = 0, b = W;
  const dep = () => Math.min(D - 1, depth + r.range(-1.5, 1.5));
  if (lobby && W > 12) {
    const lw = 3.6;
    if (r() < 0.5) {
      segs.push({ a0: 0, a1: lw, type: 'lobby', depth: Math.min(D - 1, 7.5), floor: 'checker', floorCol: '#ffffff', wall: r.pick(['#e9e2d0', '#dce8e4', '#efe0d6']) });
      a = lw;
    } else {
      segs.push({ a0: W - lw, a1: W, type: 'lobby', depth: Math.min(D - 1, 7.5), floor: 'checker', floorCol: '#ffffff', wall: r.pick(['#e9e2d0', '#dce8e4', '#efe0d6']) });
      b = W - lw;
    }
  }
  const n = b - a > 19 ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const sub = r.pick(SHOP_KINDS);
    segs.push({ a0: a + ((b - a) * k) / n, a1: a + ((b - a) * (k + 1)) / n, type: 'shop', sub, depth: dep(), ...shopLook(sub, r) });
  }
  // the gun shop (or the car dealer) takes the widest of them (without using up any random numbers: the rest of the town stays the same)
  if (guns || cars) {
    const s = segs.filter((x) => x.type === 'shop').sort((p, q) => q.a1 - q.a0 - (p.a1 - p.a0))[0];
    if (s) Object.assign(s, guns ? { sub: 'guns', floor: 'stone', floorCol: '#bdb6aa', wall: '#e9e3d6' } : { sub: 'cars', floor: 'stone', floorCol: '#e4e6ea', wall: '#f4f4f2' });
  }
  // (and so do the jewellers)
  if (jeweller >= 0) {
    const s = segs.filter((x) => x.type === 'shop').sort((p, q) => q.a1 - q.a0 - (p.a1 - p.a0))[0];
    if (s) Object.assign(s, { sub: 'jewels', jeweller, floor: 'stone', floorCol: '#f3ede2', wall: '#5a1626' });
  }
  return segs.sort((p, q) => p.a0 - q.a0);
}
const SHOP_LOOK = {
  cafe: [['wood', '#b98a5a'], ['checker', '#ffffff']], grocery: [['tile', '#ffffff']], boutique: [['wood', '#e0c49a'], ['stone', '#ffffff']], bakery: [['tile', '#f3e6d8'], ['checker', '#fff3dc']],
  pizza: [['checker', '#ffffff'], ['tile', '#f6e1d0']], gelato: [['checker', '#ffe0ea'], ['tile', '#e6f7f1']], books: [['wood', '#8a5a3a'], ['carpet', '#7a3a3a']], flowers: [['stone', '#f0f0e8']],
  arcade: [['carpet', '#3a2a6a'], ['carpet', '#1f3a5a']], surf: [['wood', '#d9b07a']], toys: [['carpet', '#7ac4ff'], ['tile', '#fff2c2']], pharmacy: [['tile', '#ffffff']], diner: [['checker', '#ffffff'], ['tile', '#ffe8d0']],
  juice: [['tile', '#e6f7d6']], electronics: [['stone', '#ffffff']], salon: [['checker', '#ffffff'], ['stone', '#f6ecf6']],
};
const SHOP_WALLS = {
  cafe: ['#f3e3cf', '#e6efe8'], grocery: ['#f4f4ee'], boutique: ['#f7efe9', '#ffffff'], bakery: ['#fbeedd'], pizza: ['#f3e0cf', '#e8f0e0'], gelato: ['#ffe8f0', '#e0f7f0'], books: ['#efe4d0'], flowers: ['#f2f7ee'],
  arcade: ['#2a2346', '#1f2440'], surf: ['#e0f3f7', '#fff6e0'], toys: ['#fff2c2', '#e0f0ff'], pharmacy: ['#f4fbf6'], diner: ['#fff4e8', '#e8f8f8'], juice: ['#f0f9e6'], electronics: ['#eef2f6'], salon: ['#f7eaf3', '#eef3f7'],
};
function shopLook(sub, r) {
  const [floor, floorCol] = r.pick(SHOP_LOOK[sub] || [['tile', '#ffffff']]);
  return { floor, floorCol, wall: r.pick(SHOP_WALLS[sub] || ['#f2eee6']) };
}
const BANDS = ['#2b2b2b', '#1f3a2f', '#f4f1ea', '#7a2e2e', '#1d3557', '#e8dcc4', '#2f5d62', '#ffffff', '#4a3a2a'];

// a regular building (flats over shops) gets real shop fronts on its main street side
export function shopsOnFront(city, L, r, { shopTop, bandCol, lobby = false, guns = false, sides = null }) {
  const F = frame(L, L.street[0]);
  const segs = shopSegs(F.W, r, { lobby, D: F.D, depth: Math.min(F.D - 1, r.range(8.5, 11)), guns, cars: city.dealerHere(L), jeweller: city.jewellerHere(L) });
  const look = { top: shopTop, bandCol: bandCol || r.pick(BANDS), frameCol: r.pick(['#2b2b2b', '#f4f1ea', '#3a3a3a', '#1f3a2f']) };
  const units = frontBand(city, F, r, { ...look, segs });
  units.push(...sideShops(city, L, units, (sides || L.street).slice(1), r, look));
  return { F, units };
}
export function finishBand(city, F, units, ceilY, top) {
  bandSolids(city, F, units, ceilY, top);
}

// ------------------------------------------------------------------ brick walk-ups (fire escapes, water tanks)
export function walkup(city, L, r) {
  const side = L.street[0];
  const shopTop = 4.6, fh = 3.2, base = 0.15;
  const floors = r.int(3, 6);
  const top = shopTop + floors * fh;
  const mat = r.pick(city.fac.brick);
  const others = L.street.slice(1);
  city.prism(L.x0, L.z0, L.x1, L.z1, base, top, mat, { shopTop, r, skip: L.street, fixedU: true });
  const { F, units } = shopsOnFront(city, L, r, { shopTop, lobby: true });
  city.cornice(L, side, shopTop, r, '#e9e2d4');
  for (const f of others) city.cornice(L, f, shopTop, r, '#e9e2d4');
  // heavy cornice with brackets on the street sides
  const cc = col(r.pick(['#e9e2d4', '#d8cfc0', '#5a4636', '#2f3a35']));
  for (const f of L.street) {
    const G = frame(L, f);
    G.box(city.trim, -0.15, top - 0.95, -0.25, G.W + 0.15, top - 0.6, 0, cc);
    G.box(city.trim, -0.3, top - 0.6, -0.65, G.W + 0.3, top - 0.25, 0, cc);
    G.box(city.trim, -0.35, top - 0.25, -0.75, G.W + 0.35, top + 0.05, 0, cc);
    for (let u = 0.6; u < G.W - 0.4; u += 1.6) G.box(city.trim, u - 0.08, top - 0.95, -0.55, u + 0.08, top - 0.6, 0, cc);
  }
  // fire escape on the street side, in line with two columns of windows
  const bay0 = mat.userData.texW / 8, fit = (w) => w / Math.max(1, Math.round(w / bay0)); // (the windows are spread out evenly: facades.js)
  const nb = Math.floor(F.W / bay0), bay = fit(F.W);
  if (nb >= 3 && r() < 0.8) {
    const k = r.int(0, nb - 2);
    fireEscape(city, F, k * bay + 0.25, (k + 2) * bay - 0.25, shopTop, floors, fh, r);
  }
  // air conditioners in some windows
  for (const f of L.street) {
    const G = frame(L, f);
    const n = Math.floor(G.W / bay0), bay = fit(G.W);
    for (let fl = 0; fl < floors; fl++)
      for (let b = 0; b < n; b++) {
        if (r() > 0.12) continue;
        const u = (b + 0.5) * bay, y = shopTop + fl * fh + 0.85;
        G.box(city.trim, u - 0.32, y, -0.45, u + 0.32, y + 0.42, 0.0, col('#cfd1d2', 0.1, r));
        G.box(city.trim, u - 0.25, y + 0.08, -0.46, u + 0.25, y + 0.34, -0.45, col('#77797b'));
      }
  }
  city.roofTop(L.x0, L.z0, L.x1, L.z1, top, '#d8d2c6', r, false);
  // stair house and a wooden water tank on the roof
  const Rf = frame(L, side);
  const su = r.range(1.5, Math.max(1.6, Rf.W - 5)), sv = r.range(Rf.D * 0.45, Rf.D - 4);
  Rf.box(city.trim, su, top, sv, su + 3, top + 2.6, sv + 3, col('#bdb6aa'));
  if (r() < 0.75) {
    const [x, z] = Rf.p(r.range(2.5, Rf.W - 2.5), r.range(Rf.D * 0.3, Rf.D - 2.5));
    waterTank(city, x, top, z, r);
  }
  const above = bandSolids(city, F, units, shopTop - 0.4, top + 1);
  const levels = [];
  for (let k = 0; k < floors; k++) levels.push({ y: shopTop + k * fh + 0.02, h: fh - 0.34 });
  upstairs(units, { F, levels, front: 0.4, above, seed: Math.abs(Math.floor(L.x0 * 7919 + L.z0 * 104729)), kind: 'walkup' });
  city.footprints.push([L.x0, L.z0, L.x1, L.z1, top]);
  return top;
}

function fireEscape(city, F, uA, uB, y0, floors, fh, r) {
  const g = city.metal;
  const c = col(r.pick(['#2b2f33', '#2f3a33', '#3a2f2b', '#22262a']));
  const dep = 1.15;
  for (let k = 0; k < floors; k++) {
    const y = y0 + k * fh + 0.55;
    F.box(g, uA, y - 0.06, -dep, uB, y, -0.02, c);
    // railing: top and middle rails, posts and bars
    F.box(g, uA, y + 0.95, -dep, uB, y + 1.0, -dep + 0.04, c);
    F.box(g, uA, y + 0.45, -dep, uB, y + 0.48, -dep + 0.03, c);
    for (const u of [uA, uB - 0.04]) {
      F.box(g, u, y + 0.95, -dep, u + 0.04, y + 1.0, 0, c);
      F.box(g, u, y, -dep, u + 0.04, y + 1.0, -dep + 0.04, c);
    }
    railTo(city, city.hm.bars, F, uA, -dep + 0.02, uB, -dep + 0.02, y, y + 0.95, c, 0.9);
    // a steep flight of steps down to the landing below
    if (k > 0) {
      const run = 2.3, ua = uA + 0.35, vb = -dep + 0.08, va = -dep + 0.62;
      const ang = Math.atan2(fh, run), len = Math.hypot(fh, run);
      for (const v of [vb, va]) {
        const m = F.mat().multiply(new THREE.Matrix4().makeTranslation(ua + run / 2, y - fh / 2, v)).multiply(new THREE.Matrix4().makeRotationZ(ang));
        g.addGeometry(new THREE.BoxGeometry(len, 0.16, 0.035), m, c);
      }
      const ns = 11;
      for (let s = 1; s < ns; s++) {
        const u = ua + (run * s) / ns, yy = y - fh + (fh * s) / ns;
        F.box(g, u - 0.1, yy - 0.03, vb, u + 0.1, yy, va, c);
      }
    } else {
      // drop ladder
      const ua = uB - 0.75;
      for (const u of [ua, ua + 0.4]) F.box(g, u, y - 2.2, -dep + 0.04, u + 0.04, y + 1.0, -dep + 0.08, c);
      for (let yy = y - 2.0; yy < y; yy += 0.3) F.box(g, ua, yy, -dep + 0.04, ua + 0.44, yy + 0.03, -dep + 0.08, c);
    }
  }
}

function waterTank(city, x, y, z, r) {
  const g = city.trim;
  const steel = col('#4a4d50'), wood = col(r.pick(['#8b6b4a', '#7a5c40', '#9a7a58']), 0.08, r);
  for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) g.box(x + dx - 0.07, y, z + dz - 0.07, x + dx + 0.07, y + 1.6, z + dz + 0.07, steel);
  g.box(x - 1.2, y + 1.5, z - 1.2, x + 1.2, y + 1.65, z + 1.2, steel);
  g.cyl(x, y + 1.65, z, 1.15, 1.1, 2.6, wood, 12);
  for (const h of [0.4, 1.3, 2.2]) g.cyl(x, y + 1.65 + h, z, 1.17, 1.15, 0.07, col('#3a3a3a'), 12, true);
  g.addGeometry(new THREE.ConeGeometry(1.3, 0.8, 12), new THREE.Matrix4().makeTranslation(x, y + 4.65, z), col('#5a5048'));
  g.ball(x, y + 5.1, z, 0.12, 0.12, 0.12, col('#5a5048'), 6);
  // ladder
  g.box(x + 1.15, y, z - 0.2, x + 1.2, y + 4.2, z - 0.16, steel);
  g.box(x + 1.15, y, z + 0.16, x + 1.2, y + 4.2, z + 0.2, steel);
}

// ------------------------------------------------------------------ panel blocks on a podium
export function panelBlock(city, L, r, { enter = true } = {}) {
  const side = L.street.length ? L.street[0] : 'N';
  const F = frame(L, side);
  const W = F.W, D = F.D, base = 0.15;
  const podFl = 3.4, podTop = base + 2 * podFl;
  const tfh = 3.2;
  const n = r.int(5, 9);
  const top = podTop + n * tfh;
  const podMat = r.pick(city.fac.podium);
  const mat = r.pick(city.fac.panel);
  const accent = col(podMat.userData.wall);
  const others = L.street.slice(1);
  let units = [];
  const gTop = base + podFl;
  if (enter && L.street.length) {
    city.prism(L.x0, L.z0, L.x1, L.z1, base, podTop, podMat, { shopTop: gTop, skip: L.street, r });
    const segs = shopSegs(W, r, { lobby: true, D, depth: Math.min(D - 1, r.range(8, 10)) });
    const look = { top: gTop, bandCol: podMat.userData.wall, frameCol: '#f4f1ea' };
    units = frontBand(city, F, r, { ...look, segs });
    units.push(...sideShops(city, L, units, others, r, look));
  } else city.prism(L.x0, L.z0, L.x1, L.z1, base, podTop, podMat, { r });
  // band between podium and tower
  F.box(city.trim, -0.2, podTop - 0.12, -0.2, W + 0.2, podTop + 0.22, D + 0.2, col('#f2efe8'));
  // tower walls with a column of recessed balconies (loggias) on the street side
  const bay0 = mat.userData.texW / 8, nb = Math.floor(W / bay0), bay = W / Math.max(1, Math.round(W / bay0)); // (a whole number of windows)
  const pts = [[0, 0]];
  let n0 = -1, n1 = -1;
  const dn = 1.4;
  if (nb >= 4) {
    const k = r.int(1, nb - 2);
    n0 = k * bay;
    n1 = (k + 1) * bay;
    pts.push([n0, 0], [n0, dn], [n1, dn], [n1, 0]);
  }
  pts.push([W, 0], [W, D], [0, D], [0, 0]);
  const gb = city.bucket(mat);
  let ua = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const P = F.p(a[0], a[1]), Q = F.p(b[0], b[1]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // (the sides of the balconies have no windows)
    if (n0 >= 0 && len === dn) gb.wall(P[0], P[1], Q[0], Q[1], podTop + 0.22, top, ua / 8, 0.004, 1 / mat.userData.texH, 0);
    else {
      city.facades.wall(gb, mat, P[0], P[1], Q[0], Q[1], podTop + 0.22, top, (ua % 8) / 8);
      ua += Math.max(1, Math.round(len / bay0));
    }
  }
  if (n0 >= 0) {
    const pc = accent, sc = col('#e9e6df');
    for (let j = 0; j < n; j++) {
      const y = podTop + 0.22 + j * tfh;
      F.box(city.trim, n0, y - 0.2, 0, n1, y, dn, sc);
      F.box(city.trim, n0, y, 0, n1, y + 1.05, 0.12, pc);
      F.box(city.trim, n0 - 0.02, y + 1.05, -0.02, n1 + 0.02, y + 1.12, 0.14, sc);
    }
  }
  // overhanging roof slab with machine rooms and vent pipes
  F.box(city.trim, -0.55, top, -0.55, W + 0.55, top + 0.38, D + 0.55, col('#f0eee8'));
  const RR = F.rect(0.3, 0.3, W - 0.3, D - 0.3);
  city.bucket(city.mats.roof).flat(RR.x0, RR.z0, RR.x1, RR.z1, top + 0.39, 0.25);
  const boxes = r.int(1, 2);
  for (let k = 0; k < boxes; k++) {
    const bw = r.range(3, 4.5), bd = r.range(3, 4), bu = r.range(1, W - bw - 1), bv = r.range(1, D - bd - 1);
    F.box(city.trim, bu, top + 0.38, bv, bu + bw, top + 2.9, bv + bd, k ? col('#e8e4dc') : accent.clone().lerp(col('#ffffff'), 0.3));
    F.box(city.trim, bu - 0.15, top + 2.9, bv - 0.15, bu + bw + 0.15, top + 3.1, bv + bd + 0.15, col('#f0eee8'));
    for (let p = 0; p < 3; p++) {
      const [x, z] = F.p(bu + 0.6 + p * 0.9, bv + bd + 0.6);
      city.metal.cyl(x, top + 0.38, z, 0.12, 0.12, r.range(1.0, 1.8), col('#8a8d90'), 8);
    }
  }
  if (r() < 0.5) {
    const [x, z] = F.p(W * 0.5, D * 0.5);
    city.metal.box(x - 0.04, top + 0.38, z - 0.04, x + 0.04, top + 6, z + 0.04, col('#9a9da0'));
  }
  if (units.length) {
    const above = bandSolids(city, F, units, gTop - 0.4, top + 1);
    const levels = [{ y: gTop + 0.02, h: podFl - 0.36 }];
    // (the tower floors have the column of balconies in front of them)
    for (let j = 0; j < n; j++) levels.push({ y: podTop + 0.22 + j * tfh + 0.02, h: tfh - 0.34, recess: n0 >= 0 ? [n0, n1, dn] : null });
    upstairs(units, { F, levels, front: n0 >= 0 ? dn + 0.4 : 0.4, above, seed: Math.abs(Math.floor(L.x0 * 7919 + L.z0 * 104729)), kind: 'panel' });
  } else city.addBox(L.x0, L.z0, L.x1, L.z1, top + 1);
  city.footprints.push([L.x0, L.z0, L.x1, L.z1, top]);
  return top;
}

// ------------------------------------------------------------------ hotel and office lobbies
export function hotelLobby(city, L, r, { lobbyTop, name, deco }) {
  const F = frame(L, 'E');
  const depth = Math.min(F.D - 2, 12.5);
  const units = frontBand(city, F, r, {
    top: lobbyTop, deco: true, sign: false, bandCol: '#fbfaf5', frameCol: r.pick(['#c9a24a', '#f4f1ea', '#2b2b2b']),
    segs: [{ a0: 0, a1: F.W, type: 'hotel', depth, name: name + ' lobby', floor: r.pick(['checker', 'stone']), floorCol: r.pick(['#ffffff', '#f7e8ee', '#e6f4f1']), wall: deco || '#f6efe2' }],
  });
  units[0].hotel = name;
  return { F, units };
}
export function officeLobby(city, L, r, side, shopTop) {
  const F = frame(L, side);
  const depth = Math.min(F.D - 2, 15);
  const look = { top: shopTop, bandCol: r.pick(['#2a2f35', '#d8d4cc', '#3a3530']), frameCol: '#1f2328' };
  const units = frontBand(city, F, r, {
    ...look, sign: true,
    segs: [{ a0: 0, a1: F.W, type: 'office', depth, floor: 'stone', floorCol: r.pick(['#ffffff', '#efe8dc', '#e4e8ec']), wall: r.pick(['#ece9e2', '#e2e6ea', '#f1ebe0']) }],
  });
  units.push(...sideShops(city, L, units, ['N', 'S', 'E', 'W'].filter((f) => f !== side), r, look));
  return { F, units };
}
