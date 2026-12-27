// The newest kinds of block, and the small things that make a street look used: car parks, building sites
// with a crane, petrol stations; bus stops, manholes, mended tarmac and billboards on the roofs.
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { col, tag } from './geo.js';
import { ground } from './terrain.js';
import { rng, lerp } from './util.js';
import { roadX, roadZ, NX, NZ, district } from './city.js';
import { local } from './places.js';

const CAR_COLS = ['#c9ccd1', '#2b2f36', '#a3202c', '#1f4f8b', '#e9e7e0', '#5b6b52', '#d8a02a', '#7d8794'];
// a parked car seen from far below: a body, a cabin
function dummyCar(gb, x, y, z, alongX, c) {
  const L = 2.15, W = 0.88, a = alongX ? [L, W] : [W, L], b = alongX ? [1.15, 0.76] : [0.76, 1.15];
  gb.box(x - a[0], y + 0.28, z - a[1], x + a[0], y + 0.86, z + a[1], c);
  gb.box(x - b[0], y + 0.86, z - b[1], x + b[0], y + 1.38, z + b[1], col('#1c242c'));
  gb.box(x - b[0] * 0.92, y + 1.36, z - b[1] * 0.86, x + b[0] * 0.92, y + 1.42, z + b[1] * 0.86, c);
}

// ------------------------------------------------------------------ a multi-storey car park, with shops beside it
export function carPark(C, ix0, iz0, ix1, iz1, r) {
  const shops = C.perimeter(ix0, iz0, ix1, iz1, 15, r, { sides: 'S', wMin: 13, wMax: 20 });
  for (const L of shops) C.building(L, 'M', r);
  const L = { x0: ix0 + 1, z0: iz0 + 1, x1: ix1 - 1, z1: iz1 - 18, street: ['N', 'W', 'E'] };
  const n = r.int(4, 6), H = 3.1, wall = r.pick(['#d9d6cd', '#c7cfd2', '#e6ddcb']), band = r.pick(['#e2682f', '#2c7fb8', '#3f9b62', '#d63f6c']);
  C.tagged(L, () => {
    const { x0, z0, x1, z1 } = L, G = C.trim, c = col(wall), dark = col('#6e6d69'), b = col(band), top = 0.15 + n * H;
    for (let f = 1; f <= n; f++) {
      const y = 0.15 + f * H;
      G.box(x0, y - 0.32, z0, x1, y, z1, dark, 0.5, { bottom: true });
      // the wall round every deck, with a coloured line
      for (const [a, d, e, g] of [[x0, z0, x1, z0 + 0.22], [x0, z1 - 0.22, x1, z1], [x0, z0, x0 + 0.22, z1], [x1 - 0.22, z0, x1, z1]]) {
        G.box(a, y - 0.32, d, e, y + 1.05, g, c);
        if (f === n) G.box(a - 0.04, y + 0.78, d - 0.04, e + 0.04, y + 1.12, g + 0.04, b);
      }
      // a row of cars behind the wall on each side
      const fine = C.fine;
      for (let x = x0 + 3; x < x1 - 3; x += 2.7) for (const z of [z0 + 3, z1 - 3]) if (r() < 0.55) dummyCar(f === n ? G : fine, x, y, z, false, col(r.pick(CAR_COLS)));
    }
    for (let x = x0 + 0.6; x <= x1 - 0.5; x += (x1 - x0 - 1.2) / 6) for (const z of [z0 + 0.6, (z0 + z1) / 2, z1 - 0.6]) G.box(x - 0.3, 0, z - 0.3, x + 0.3, top - 0.3, z + 0.3, c);
    // dark inside, the stair tower and the way in
    G.box(x0 + 9, 0.15, z0 + 9, x1 - 9, top - 0.35, z1 - 9, col('#3a3b3d'));
    G.box(x1 - 7, 0.15, z1 - 7, x1 + 0.3, top + 3.4, z1 + 0.3, b);
    for (let f = 0; f < n; f++) C.fine.box(x1 + 0.3, 0.9 + f * H, z1 - 5.4, x1 + 0.36, 2.9 + f * H, z1 - 1.4, col('#2b3a46'));
    G.box((x0 + x1) / 2 - 7, 0.16, z0 - 0.4, (x0 + x1) / 2 + 7, 0.2, z0 + 9, col('#4a4b4e'));
    G.box((x0 + x1) / 2 - 7, 2.75, z0 - 0.35, (x0 + x1) / 2 + 7, 3.35, z0, b);
    C.addBox(x0, z0, x1, z1, top + 1.1);
    C.footprints.push([x0, z0, x1, z1, top + 1]);
    C.lastWall = wall;
    sign(C, 'PARKING', (x0 + x1) / 2, 3.05, z0 - 0.4, 6, 0.55, '#ffffff', band, Math.PI);
  });
}
// a flat sign with a text, facing rot (0: south)
export function sign(C, text, x, y, z, w, h, fg, bg, rot, raw = false) {
  const cv = T.canvas(512, Math.max(32, Math.round((512 * h) / w))), g = cv.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = fg;
  g.font = `800 ${Math.round(cv.height * 0.72)}px Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(raw ? text : local(text), cv.width / 2, cv.height * 0.54, cv.width * 0.94);
  const map = T.tex(cv, { repeat: false }), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.25 }));
  m.position.set(x, y, z);
  m.rotation.y = rot;
  C.put(m);
  return m;
}

// ------------------------------------------------------------------ a building site: the bare floors of a tower, and a crane
export function buildingSite(C, ix0, iz0, ix1, iz1, r) {
  const G = C.trim, M = C.metal, mx = (ix0 + ix1) / 2, mz = (iz0 + iz1) / 2;
  C.at(mx, mz);
  C.bucket(C.mats.sand).flat(ix0 + 0.4, iz0 + 0.4, ix1 - 0.4, iz1 - 0.4, 0.17, 0.2, col('#b59a78'));
  // the hoarding round it, with a gap for the lorries
  const boards = [col('#2f7fb5'), col('#eef0ee')];
  const fence = (x0, z0, x1, z1) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 3)), t = 0.06;
    for (let k = 0; k < n; k++) {
      const a = [lerp(x0, x1, k / n), lerp(z0, z1, k / n)], b = [lerp(x0, x1, (k + 1) / n), lerp(z0, z1, (k + 1) / n)];
      G.box(Math.min(a[0], b[0]) - t, 0.15, Math.min(a[1], b[1]) - t, Math.max(a[0], b[0]) + t, 2.35, Math.max(a[1], b[1]) + t, boards[k % 3 ? 0 : 1]);
    }
    C.addBox(Math.min(x0, x1) - 0.1, Math.min(z0, z1) - 0.1, Math.max(x0, x1) + 0.1, Math.max(z0, z1) + 0.1, 2.4);
  };
  fence(ix0, iz0, ix1, iz0);
  fence(ix0, iz0, ix0, iz1);
  fence(ix1, iz0, ix1, iz1);
  fence(ix0, iz1, mx - 5, iz1);
  fence(mx + 5, iz1, ix1, iz1);
  // the concrete frame
  const L = { x0: ix0 + 8, z0: iz0 + 6, x1: ix1 - 20, z1: iz1 - 22, street: ['S'] };
  const n = r.int(9, 14), H = 3.6, grey = col('#b8b5ae'), light = col('#cfccc4');
  C.tagged(L, () => {
    const { x0, z0, x1, z1 } = L, top = 0.15 + n * H, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let f = 1; f <= n; f++) {
      const y = 0.15 + f * H;
      G.box(x0, y - 0.3, z0, x1, y, z1, f > n - 2 ? light : grey, 0.5, { bottom: true });
      // orange netting along the edge of the upper floors
      if (f > n - 5) for (const [a, b, c, d] of [[x0, z0, x1, z0 + 0.05], [x0, z1 - 0.05, x1, z1], [x0, z0, x0 + 0.05, z1], [x1 - 0.05, z0, x1, z1]]) C.fine.box(a, y + 0.1, b, c, y + 1.05, d, col('#e8641e'));
    }
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 3; j++) {
      const x = lerp(x0 + 0.5, x1 - 0.5, i / 4), z = lerp(z0 + 0.5, z1 - 0.5, j / 3);
      G.box(x - 0.28, 0, z - 0.28, x + 0.28, top - 0.2 + (i % 2 ? 0 : 1.3), z + 0.28, light);
    }
    G.box(cx - 3.5, 0.15, cz - 3.5, cx + 3.5, top + 4.5, cz + 3.5, grey);
    C.addBox(x0, z0, x1, z1, top);
    C.footprints.push([x0, z0, x1, z1, top]);
    C.lastWall = '#b8b5ae';
  });
  // the crane
  const kx = ix1 - 9, kz = iz0 + 12, kh = 0.15 + n * H + 16, yel = col('#eab21f'), dirk = r.range(0.6, 2.4), ux = Math.cos(dirk), uz = Math.sin(dirk);
  for (const [a, b] of [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]]) M.box(kx + a - 0.1, 0, kz + b - 0.1, kx + a + 0.1, kh, kz + b + 0.1, yel);
  for (let y = 2; y < kh; y += 2.4) {
    M.box(kx - 0.86, y, kz - 0.86, kx + 0.86, y + 0.1, kz + 0.86, yel);
    beam(M, [kx - 0.8, y, kz - 0.8], [kx + 0.8, y + 2.3, kz - 0.8], 0.06, yel);
    beam(M, [kx + 0.8, y, kz + 0.8], [kx - 0.8, y + 2.3, kz + 0.8], 0.06, yel);
  }
  G.box(kx - 2.4, 0.15, kz - 2.4, kx + 2.4, 0.9, kz + 2.4, grey);
  G.box(kx - 1, kh - 2.4, kz - 1, kx + 1, kh - 0.2, kz + 1, col('#e8eaec'));
  const at = (d, y) => [kx + ux * d, y, kz + uz * d];
  beam(M, at(-14, kh), at(42, kh), 0.32, yel);
  beam(M, at(0, kh + 1.6), at(40, kh + 0.6), 0.1, yel);
  beam(M, at(0, kh), at(0, kh + 7), 0.28, yel);
  beam(M, at(0, kh + 7), at(30, kh + 0.6), 0.07, yel);
  beam(M, at(0, kh + 7), at(-13, kh + 0.3), 0.07, yel);
  for (let d = 3; d < 39; d += 3) beam(M, at(d, kh + 1.55 - (d / 40) * 1), at(d + 1.5, kh), 0.05, yel);
  M.box(kx - ux * 12.5 - 1.2, kh - 2.6, kz - uz * 12.5 - 1.2, kx - ux * 12.5 + 1.2, kh, kz - uz * 12.5 + 1.2, col('#7d7b76'));
  const h = at(27, 0);
  M.box(h[0] - 0.04, kh - 14, h[2] - 0.04, h[0] + 0.04, kh, h[2] + 0.04, col('#2b2b2b'));
  M.box(h[0] - 1.8, kh - 15, h[2] - 0.5, h[0] + 1.8, kh - 14.4, h[2] + 0.5, col('#a56a3a'));
  C.addCircle(kx, kz, 2.4, kh);
  C.beacons.push([kx, kh + 7.4, kz]);
  // huts, a heap of sand, a digger
  C.container(ix1 - 6, 0.15, iz1 - 16, 6.1, '#e6e3da');
  C.container(ix1 - 6, 2.75, iz1 - 16, 6.1, '#d98a1c');
  C.addBox(ix1 - 6, iz1 - 16, ix1 - 3.5, iz1 - 9.9, 5.3);
  const cone = new THREE.ConeGeometry(4, 2.6, 12);
  G.addGeometry(cone, new THREE.Matrix4().makeTranslation(ix0 + 9, 1.4, iz1 - 10), col('#c4a57c'));
  C.addCircle(ix0 + 9, iz1 - 10, 2.6, 2);
  const dx = mx + 9, dz = iz1 - 13, or = col('#e0921a'), blk = col('#26282b');
  for (const s of [-1, 1]) G.box(dx - 1.9, 0.15, dz + s * 1.1 - 0.3, dx + 1.9, 0.95, dz + s * 1.1 + 0.3, blk);
  G.box(dx - 1.7, 0.95, dz - 1.2, dx + 1.2, 2, dz + 1.2, or);
  G.box(dx - 0.2, 2, dz - 1.1, dx + 1.2, 3.1, dz, col('#2c3a44'));
  beam(G, [dx + 0.8, 1.6, dz + 0.5], [dx + 4, 4.2, dz + 0.5], 0.24, or);
  beam(G, [dx + 4, 4.2, dz + 0.5], [dx + 5.6, 1.4, dz + 0.5], 0.2, or);
  G.box(dx + 5.1, 0.6, dz, dx + 6.1, 1.5, dz + 1, blk);
  C.addBox(dx - 2, dz - 1.5, dx + 2, dz + 1.5, 3.2);
}
// a square beam between two points
export function beam(gb, a, b, half, c) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
  if (len < 1e-3) return;
  d.divideScalar(len);
  const up = Math.abs(d.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const s = new THREE.Vector3().crossVectors(d, up).normalize().multiplyScalar(half), t = new THREE.Vector3().crossVectors(s, d).normalize().multiplyScalar(half);
  const P = (p, i, j) => [p[0] + s.x * i + t.x * j, p[1] + s.y * i + t.y * j, p[2] + s.z * i + t.z * j];
  const n = (v) => [v.x / half, v.y / half, v.z / half], neg = (v) => v.map((q) => -q), N = [0, 0];
  const face = (p, q, i0, j0, i1, j1, nn) => gb.quad(P(p, i0, j0), P(q, i0, j0), P(q, i1, j1), P(p, i1, j1), nn, N, N, N, N, c);
  face(a, b, -1, 1, 1, 1, n(t));
  face(a, b, 1, -1, -1, -1, neg(n(t)));
  face(a, b, 1, 1, 1, -1, n(s));
  face(a, b, -1, -1, -1, 1, neg(n(s)));
}

// ------------------------------------------------------------------ a petrol station on the south half, houses on the north
export function petrolStation(C, ix0, iz0, ix1, iz1, r) {
  for (const L of C.perimeter(ix0, iz0, ix1, iz1, 18, r, { sides: 'N', wMin: 13, wMax: 22 })) C.building(L, 'M', r);
  C.courtyard(ix0 + 1, iz0 + 20, ix1 - 1, iz0 + 29, r);
  const z0 = iz0 + 31, G = C.trim, [brand, c1, c2] = r.pick([['SOLARA', '#e2432f', '#ffd23c'], ['MARLIN GAS', '#1f63b5', '#ffffff'], ['PALMOIL', '#1f8f5a', '#ffe14d']]);
  const mx = (ix0 + ix1) / 2 + 6, mz = (z0 + iz1) / 2, red = col(c1), white = col('#f3f2ee');
  C.building({ x0: ix0 + 1, z0: z0 + 2, x1: ix0 + 15, z1: iz1 - 3, street: ['E'] }, 'V', r);
  C.at(mx, mz);
  // (the pavement in front is dropped: cars drive straight in)
  C.bucket(C.mats.asphalt).flat(ix0 + 16, z0, ix1 + 4, iz1 + 4, 0.16, 0.1);
  const cx0 = mx - 13, cx1 = mx + 13, cz0 = mz - 6.5, cz1 = mz + 6.5, y = 5;
  G.box(cx0, y, cz0, cx1, y + 0.9, cz1, white, 0.5, { bottom: true });
  G.box(cx0 - 0.06, y + 0.2, cz0 - 0.06, cx1 + 0.06, y + 0.62, cz1 + 0.06, red);
  C.neonTubes.box(cx0 - 0.1, y + 0.04, cz0 - 0.1, cx1 + 0.1, y + 0.12, cz1 + 0.1, col(c2));
  for (const x of [mx - 7.5, mx + 7.5]) {
    G.box(x - 0.3, 0, mz - 0.3, x + 0.3, y, mz + 0.3, white);
    C.addBox(x - 0.4, mz - 4.6, x + 0.4, mz + 4.6, 1.7);
    G.box(x - 0.75, 0.15, mz - 5, x + 0.75, 0.34, mz + 5, col('#c9c6bd'));
    for (const z of [mz - 3.6, mz + 3.6]) {
      G.box(x - 0.42, 0.34, z - 0.75, x + 0.42, 2.05, z + 0.75, white);
      G.box(x - 0.45, 1.5, z - 0.78, x + 0.45, 2.1, z + 0.78, red);
      for (const s of [-1, 1]) C.fine.box(x + s * 0.43 - 0.01, 1.05, z - 0.4, x + s * 0.43 + 0.01, 1.42, z + 0.4, col('#16202a'));
    }
    C.lights.push([x, mz]);
  }
  sign(C, brand, mx, y + 0.44, cz1 + 0.12, 7, 0.8, c2, c1, 0);
  // the pole with the prices
  const px = ix1 - 1, pz = iz1 - 1.5;
  G.box(px - 0.18, 0, pz - 0.18, px + 0.18, 7.5, pz + 0.18, white);
  G.box(px - 1.5, 4, pz - 0.14, px + 1.5, 7.6, pz + 0.14, red);
  C.addCircle(px, pz, 0.3, 7);
  for (const s of [1, -1]) {
    sign(C, brand, px, 7, pz + s * 0.16, 2.8, 0.8, c2, c1, s > 0 ? 0 : Math.PI);
    sign(C, '3.49', px, 5.9, pz + s * 0.16, 2.5, 0.9, '#ffb02a', '#15181c', s > 0 ? 0 : Math.PI);
    sign(C, '3.89', px, 4.8, pz + s * 0.16, 2.5, 0.9, '#5dff7a', '#15181c', s > 0 ? 0 : Math.PI);
  }
}

// ------------------------------------------------------------------ the streets
const ADS = [['NEON COLA', '#e6194b', '#ffffff', 'Ice cold. Always.'], ['TURBO MANGO', '#ff9f1c', '#3a1500', 'Drink the sun'], ['PALMERA AIR', '#0f8f8a', '#ffffff', 'Fly away today'], ['CORAL BANK', '#22408f', '#ffd9a0', 'Your money, our beach'],
  ['SUNBURST FM', '#5a1a8c', '#ffe14d', '99.9 all night'], ['FLAMINGO TYRES', '#ff5fa2', '#1b1b1b', 'Grip it'], ['MOONWAVE', '#0c1d33', '#8ff0ff', 'The new album'], ['BIG KAHUNA', '#1f8a4c', '#fff4c9', 'Burgers till 4 AM']];
export function streetLife(C) {
  const r = rng(60601), mark = () => C.bucket(C.mats.marking);
  const spot = (x, z, rad) => { // a manhole cover
    const gb = mark(), o = gb.count, c = col('#4b4c4f'), y = ground(x, z) + 0.013;
    gb.vert(x, y, z, 0, 1, 0, 0, 0, c);
    for (let k = 0; k < 10; k++) gb.vert(x + Math.cos((k / 10) * 6.2832) * rad, y, z + Math.sin((k / 10) * 6.2832) * rad, 0, 1, 0, 0, 0, col(k % 2 ? '#3c3d40' : '#545558'));
    for (let k = 0; k < 10; k++) gb.i.push(o, o + 1 + ((k + 1) % 10), o + 1 + k);
  };
  const road = (x0, z0, x1, z1) => {
    const along = x1 - x0 > z1 - z0;
    C.at((x0 + x1) / 2, (z0 + z1) / 2);
    for (let k = 0; k < 3; k++) {
      // mended tarmac: long narrow strips and squares
      const l = r.range(2, 13), w = r.range(0.7, 2.2), a = along ? r.range(x0, x1 - l) : r.range(z0, z1 - l), b = (along ? z0 : x0) + r.range(0.8, 3 + (k % 2) * 5);
      if (r() < 0.75) mark().flat(...(along ? [a, b, a + l, b + w] : [b, a, b + w, a + l]), 0.009, 0.1, col(r.pick(['#3b3c3f', '#47484b', '#535457'])));
    }
    const t = r.range(0.15, 0.85);
    if (along) spot(lerp(x0, x1, t), (z0 + z1) / 2 + r.pick([-1.9, 1.9]), 0.36);
    else spot((x0 + x1) / 2 + r.pick([-1.9, 1.9]), lerp(z0, z1, t), 0.36);
  };
  for (let k = 0; k <= NX; k++) for (let s = 0; s < NZ; s++) road(roadX(k) - 6, roadZ(s) + 12, roadX(k) + 6, roadZ(s + 1) - 12);
  for (let k = 0; k <= NZ; k++) for (let s = 0; s < NX; s++) road(roadX(s) + 12, roadZ(k) - 6, roadX(s + 1) - 12, roadZ(k) + 6);
  // bus stops on three of the avenues
  for (const k of [2, 5, 8]) for (let s = 1; s < NZ; s += 3) for (const side of [1, -1]) {
    const z = roadZ(s) + 6 + (side > 0 ? 52 : 24.5), x = roadX(k) + side * 7.4;
    if (['P', 'Q', 'A'].includes(district(side > 0 ? k : k - 1, s))) continue;
    busStop(C, x, z, side);
  }
  // billboards on some of the flat roofs
  const cv = T.canvas(1024, 1024), g = cv.getContext('2d');
  ADS.forEach(([name, bg, fg, line], k) => {
    const x = (k % 2) * 512, y = Math.floor(k / 2) * 256;
    const f = g.createLinearGradient(x, y, x + 512, y + 256);
    f.addColorStop(0, bg);
    f.addColorStop(1, '#' + new THREE.Color(bg).offsetHSL(0.06, 0, -0.1).getHexString());
    g.fillStyle = f;
    g.fillRect(x, y, 512, 256);
    g.globalAlpha = 0.18;
    g.fillStyle = fg;
    g.beginPath();
    g.arc(x + 420, y + 60, 110, 0, 7);
    g.fill();
    g.globalAlpha = 1;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = '900 78px Arial, sans-serif';
    g.fillText(local(name), x + 28, y + 112, 456);
    g.font = '600 36px Arial, sans-serif';
    g.fillText(line, x + 30, y + 190, 440);
  });
  const map = T.tex(cv, { repeat: false }), mat = new THREE.MeshStandardMaterial({ map, roughness: 0.7, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0 });
  C.adMat = mat;
  for (const B of C.blds) {
    const w = B.x1 - B.x0, d = B.z1 - B.z0, h = B.top - B.y0;
    if (B.X || !B.foot.length || h < 13 || h > 34 || Math.min(w, d) < 12 || r() > 0.13) continue;
    const k = r.int(0, 7), W = Math.min(11, w - 2), x = (B.x0 + B.x1) / 2, s = r() < 0.5 ? 1 : -1, z = s > 0 ? B.z1 - 2 : B.z0 + 2, y = B.top + 1.2, H = W / 2;
    const was = tag(B.id), u = (k % 2) / 2, v = 1 - Math.floor(k / 2) / 4;
    C.at(x, z);
    const face = C.bucket(mat), a = [x - (W / 2) * s, z + 0.13 * s], b = [x + (W / 2) * s, z + 0.13 * s];
    face.quad([a[0], y + 1, a[1]], [b[0], y + 1, b[1]], [b[0], y + 1 + H, b[1]], [a[0], y + 1 + H, a[1]], [0, 0, s], [u, v - 0.25], [u + 0.5, v - 0.25], [u + 0.5, v], [u, v]);
    const m = (x0, y0, z0, x1, y1, z1, c) => {
      const p = C.metal;
      p.wall(x1, z0, x0, z0, y0, y1, 0, 0.5, 0.5, 0, c);
      p.wall(x0, z0, x0, z1, y0, y1, 0, 0.5, 0.5, 0, c);
      p.wall(x0, z1, x1, z1, y0, y1, 0, 0.5, 0.5, 0, c);
      p.wall(x1, z1, x1, z0, y0, y1, 0, 0.5, 0.5, 0, c);
    };
    const steel = col('#4a4f55');
    m(x - W / 2 - 0.12, y + 0.9, z - 0.12, x + W / 2 + 0.12, y + 1.1 + H, z + 0.12, steel);
    for (const o of [-0.38, 0, 0.38]) m(x + o * W - 0.1, y - 1.4, z - 0.1, x + o * W + 0.1, y + 1, z + 0.1, steel);
    tag(was);
  }
}
function busStop(C, x, z, side) {
  C.at(x, z);
  const M = C.metal, dark = col('#3b4046'), glass = col('#9fc0cc'), back = x + side * 1.15;
  M.box(back - 0.05, 0.15, z - 2.2, back + 0.05, 2.35, z + 2.2, glass);
  for (const q of [-2.2, 2.2]) M.box(Math.min(x, back) - 0.05, 0.15, z + q - 0.05, Math.max(x, back) + 0.05, 2.4, z + q + 0.05, dark);
  M.box(Math.min(x - side * 0.5, back) - 0.05, 2.4, z - 2.4, Math.max(x - side * 0.5, back) + 0.05, 2.52, z + 2.4, dark);
  C.trim.box(back - side * 0.12 - 0.2, 0.55, z - 1.5, back - side * 0.12 + 0.2, 0.62, z + 1.5, col('#8a6240'));
  M.box(x - side * 0.9 - 0.05, 0.15, z + 2.9, x - side * 0.9 + 0.05, 2.9, z + 3, dark);
  C.trim.box(x - side * 0.9 - 0.04, 2.3, z + 2.62, x - side * 0.9 + 0.04, 2.95, z + 3.28, col('#1f63b5'));
  C.addBox(back - 0.08, z - 2.2, back + 0.08, z + 2.2, 2.5);
  for (const q of [-0.8, 0.8]) C.benches.push({ x: back - side * 0.2, z: z + q, y: 0.15, rot: side > 0 ? -Math.PI / 2 : Math.PI / 2, h: 0.47 });
  // the yellow box on the road where the bus stops
  const e = x - side * 2.9, m = C.bucket(C.mats.marking), c = col('#e2b33c');
  for (const [a, b, p, q] of [[-1.2, -6, 1.2, -5.85], [-1.2, 5.85, 1.2, 6], [-1.2, -6, -1.08, 6], [1.08, -6, 1.2, 6]]) m.flat(e + a, z + b, e + p, z + q, 0.014, 0.1, c);
}
