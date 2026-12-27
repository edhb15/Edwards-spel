// The railway along the west side of town: two tracks from tunnel to tunnel, three stations and a level
// crossing on the airport road. Where it runs: layout.js. The trains: trains.js.
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { col, setGround } from './geo.js';
import { rng } from './util.js';
import { RAIL, STATIONS, PORTALS, PORTAL, X0, PITCH, trackX, roadZ, NZ } from './layout.js';
import { beam, sign } from './blocks.js';
import { AWAY, OTHER } from './places.js';

export const PLAT = { y: 0.35, e0: RAIL.x + 3.75, e1: RAIL.x + 11, w0: RAIL.x - 6.9, w1: RAIL.x - 3.75 };
const HALL = { x0: -577.8, x1: -524, z0: 12, z1: 72 }; // Palmera Central
const PASS = { z0: 35, z1: 49 }; // the way through it

export class Railway {
  constructor(city) {
    this.city = city;
    this.gate = 0; // the barriers: 0 up, 1 down
    this.arms = [];
    this.boards = [];
    city.builders.push(() => this.build());
    city.mapPainters.push((g, rect, k, layer) => this.map(rect, g, layer));
    const nav = city.onNav;
    city.onNav = (node, link, C) => {
      if (nav) nav(node, link, C);
      this.nav(node, link);
    };
  }
  nav(node, link) {
    const x = PLAT.e0 + 2.6;
    for (const s of STATIONS) {
      const P = [];
      for (let z = s.z - s.len / 2 + 6; z <= s.z + s.len / 2 - 5; z += 20) P.push(node(x, z, 'platform'));
      for (let k = 1; k < P.length; k++) link(P[k - 1], P[k]);
      const near = (z) => P.reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a));
      if (s.main) {
        const a = node(-574, 42, 'platform'), b = node(-520, 42, 'platform'), c = node(-512, 8, 'corner');
        link(near(42), a);
        link(a, b);
        link(b, node(-512, 42, 'platform'));
        link(node(-512, 42, 'platform'), c);
      } else
        for (let j = 0; j <= NZ; j++) {
          const z = roadZ(j);
          if (Math.abs(z - s.z) > s.len / 2 - 4) continue;
          const a = node(-576, z, 'platform');
          link(near(z), a);
          link(a, node(X0 - 8, z + 8, 'corner'));
        }
    }
  }
  build() {
    const C = this.city, was = setGround(null);
    this.track(C);
    for (const p of PORTALS) this.portal(C, p);
    for (const s of STATIONS) this.station(C, s);
    this.central(C);
    this.crossing(C);
    setGround(was);
  }

  track(C) {
    // a picture of 12 metres of ballast and sleepers
    const cv = T.canvas(256, 512), g = cv.getContext('2d'), r = rng(303);
    g.fillStyle = '#7d766c';
    g.fillRect(0, 0, 256, 512);
    for (let k = 0; k < 9000; k++) {
      const v = r.int(80, 160);
      g.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
      g.fillRect(r() * 256, r() * 512, r.range(1, 4), r.range(1, 4));
    }
    for (let k = 0; k < 20; k++) {
      const y = k * 25.6 + 6;
      g.fillStyle = 'rgba(0,0,0,.35)';
      g.fillRect(36, y + 2, 186, 13);
      g.fillStyle = k % 3 ? '#a49d92' : '#968f84';
      g.fillRect(34, y, 186, 11);
      g.fillStyle = '#5a4a3e';
      for (const x of [64, 176]) g.fillRect(x - 4, y + 1, 18, 9);
    }
    const map = T.tex(cv), mat = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
    mat.userData.noShadow = true;
    const gb = C.bucket(mat), a = PORTALS[0].z - PORTAL.tunnel, b = PORTALS[1].z + PORTAL.tunnel, y = 0.19, w = 2.1;
    const side = col('#7d766c');
    for (let z = a; z < b - 0.1; z += 60) {
      const e = Math.min(b, z + 60);
      for (const d of [-1, 1]) {
        const x = trackX(d);
        gb.quad([x - w, y, e], [x + w, y, e], [x + w, y, z], [x - w, y, z], [0, 1, 0], [0, e / 12], [1, e / 12], [1, z / 12], [0, z / 12]);
        C.at(x, z + 1);
        const M = C.metal, rail = col('#8d8a86');
        for (const s of [-1, 1]) {
          const rx = x + s * RAIL.gauge;
          M.box(rx - 0.045, y, z, rx + 0.045, RAIL.y, e, rail);
        }
      }
      C.at(RAIL.x, z + 1);
      for (const s of [-1, 1]) C.trim.face([RAIL.x + s * 4.2, y, z], [RAIL.x + s * 4.2, y, e], [RAIL.x + s * 4.9, 0.02, e], [RAIL.x + s * 4.9, 0.02, z], [s * 0.3, 0.95, 0], side);
    }
    // signals beside the line
    for (const z of [-900, -640, -330, 330, 640, 900]) for (const d of [-1, 1]) {
      const x = RAIL.x - d * 5.6;
      C.at(x, z);
      C.metal.box(x - 0.07, 0, z - 0.07, x + 0.07, 4.4, z + 0.07, col('#6b7076'));
      C.trim.box(x - 0.24, 3.3, z - 0.16, x + 0.24, 4.6, z + 0.16, col('#17181a'));
      C.neonTubes.ball(x, 4.25, z - d * 0.18, 0.11, 0.11, 0.05, col('#24d05a'), 6);
      C.addCircle(x, z, 0.2, 4.4);
    }
  }

  // the mouth of a tunnel (p.out: which way is out)
  portal(C, p) {
    const { x0, x1, deep, tunnel, h } = PORTAL, a = RAIL.x - 6.4, b = RAIL.x + 6.4, top = 7.2, z = (d) => p.z - p.out * d;
    C.at(RAIL.x, p.z);
    const G = C.trim, stone = col('#b9ae9b'), cap = col('#d9d0be'), dark = col('#8d8475');
    const box = (xa, ya, d0, xb, yb, d1, c) => G.box(xa, ya, Math.min(z(d0), z(d1)), xb, yb, Math.max(z(d0), z(d1)), c, 0.25);
    box(x0, -1, 0, a, h, deep, stone);
    box(b, -1, 0, x1, h, deep, stone);
    box(a, top, 0, b, h, deep, stone);
    box(x0 - 0.4, h, -0.4, x1 + 0.4, h + 0.7, 1.2, cap);
    for (const x of [a - 0.9, b - 0.1]) box(x, 0, -0.35, x + 1, h, 0.2, cap);
    box(a, top - 0.1, -0.3, b, top + 0.8, 0.2, cap);
    for (const [xa, xb] of [[x0 - 9, x0], [x1, x1 + 9]]) box(xa, -1, 0, xb, h - 2, 1, dark); // wing walls
    sign(C, OTHER.name.toUpperCase(), RAIL.x, h - 0.75, z(-0.36), 9, 0.95, '#3a342b', '#d9d0be', p.out > 0 ? 0 : Math.PI, true);
    // inside: dark walls, a few lamps, blackness at the end
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
    mat.userData.noShadow = true;
    const I = C.bucket(mat), w0 = col('#4a453d'), w1 = col('#060606'), N = 7;
    for (let k = 0; k < N; k++) {
      const d0 = (k / N) * tunnel, d1 = ((k + 1) / N) * tunnel, c = w0.clone().lerp(w1, Math.min(1, k / 3.2));
      const F = (q, n) => I.face(...q, n, c);
      for (const [x, n] of [[a + 0.02, 1], [b - 0.02, -1]]) F([[x, 0, z(d0)], [x, 0, z(d1)], [x, top, z(d1)], [x, top, z(d0)]], [n, 0, 0]);
      F([[a, top - 0.02, z(d0)], [a, top - 0.02, z(d1)], [b, top - 0.02, z(d1)], [b, top - 0.02, z(d0)]], [0, -1, 0]);
      if (k) C.neonTubes.box(a + 0.1, 4.6, Math.min(z(d0), z(d0 + 1.2)), a + 0.2, 4.8, Math.max(z(d0), z(d0 + 1.2)), col('#ffb65c'));
    }
    I.face([a, 0, z(tunnel)], [b, 0, z(tunnel)], [b, top, z(tunnel)], [a, top, z(tunnel)], [0, 0, p.out], col('#020202'));
    // nobody walks in
    const wall = (xa, d0, xb, d1, hh) => C.addBox(xa, Math.min(z(d0), z(d1)), xb, Math.max(z(d0), z(d1)), hh, -5);
    wall(x0, 0, a, deep, h);
    wall(b, 0, x1, deep, h);
    wall(a, 3, b, deep, h).noCam = true;
    for (const x of [a - 2, b + 1]) sign(C, 'DANGER  NO ENTRY', x + 0.5, 2.4, z(-0.06), 2.3, 0.5, '#ffffff', '#c22a22', p.out > 0 ? 0 : Math.PI);
  }

  station(C, s) {
    const G0 = s.z - s.len / 2, G1 = s.z + s.len / 2, y = PLAT.y, grey = col('#c4beb2'), yel = col('#e8c02f'), white = col('#f3f1ea');
    const accent = col(AWAY ? '#2f6fb0' : '#0f8f8a'), accentHex = AWAY ? '#2f6fb0' : '#0f8f8a', wood = col('#9a744c');
    for (const [a, b, edge] of [[PLAT.e0, PLAT.e1, PLAT.e0], [PLAT.w0, PLAT.w1, PLAT.w1]]) {
      for (let z = G0; z < G1; z += 28) {
        C.at(a, z + 1);
        const e = Math.min(G1, z + 28);
        C.trim.box(a, 0, z, b, y, e, grey);
        C.bucket(C.mats.sidewalk).flat(a, z, b, e, y + 0.004, 0.25);
        C.trim.flat(edge === a ? a + 0.5 : b - 0.7, z, edge === a ? a + 0.7 : b - 0.5, e, y + 0.012, 0.1, yel);
      }
      C.raise(a, G0, b, G1, y);
      // the roof on its posts
      const east = edge === a, p = east ? b - 0.8 : a + 0.55, r0 = east ? a + 0.2 : a, r1 = east ? b - 0.1 : b - 0.2, z0 = s.z - 32, z1 = s.z + 32;
      C.at(a, s.z);
      const G = C.trim;
      for (let z = z0 + 2; z <= z1; z += 10) {
        G.box(p - 0.14, y, z - 0.14, p + 0.14, 4.5, z + 0.14, white);
        beam(G, [p, 3.3, z], [east ? a + 0.8 : b - 0.6, 4.45, z], 0.07, white);
        C.addCircle(p, z, 0.2, 4.5);
      }
      G.box(r0, 4.5, z0, r1, 4.72, z1, white, 0.5, { bottom: true });
      G.box(r0 - 0.05, 4.4, z0 - 0.05, r1 + 0.05, 4.62, z0 + 0.1, accent);
      G.box(r0 - 0.05, 4.4, z1 - 0.1, r1 + 0.05, 4.62, z1 + 0.05, accent);
      G.box(east ? r0 - 0.06 : r1 - 0.02, 4.38, z0, east ? r0 + 0.02 : r1 + 0.06, 4.78, z1, accent);
      C.neonTubes.box((r0 + r1) / 2 - 0.08, 4.4, z0 + 2, (r0 + r1) / 2 + 0.08, 4.47, z1 - 2, col('#fff2cf'));
      // names, benches, lamps
      for (const z of [z0 + 7, s.z + 3, z1 - 9]) sign(C, s.name.toUpperCase(), east ? b - 0.75 - 0.2 : a + 0.75, 3, z, 5, 0.75, '#ffffff', accentHex, east ? -Math.PI / 2 : Math.PI / 2);
      if (east) for (const z of [z0 + 13, z0 + 23, z1 - 16, z1 - 26]) {
        G.box(b - 1.7, y + 0.4, z - 1.2, b - 1.2, y + 0.47, z + 1.2, wood);
        G.box(b - 1.2, y + 0.6, z - 1.2, b - 1.12, y + 1, z + 1.2, wood);
        for (const q of [-1, 1]) C.metal.box(b - 1.6, y, z + q - 0.04, b - 1.2, y + 0.4, z + q + 0.04, col('#44484c'));
        C.addBox(b - 1.7, z - 1.2, b - 1.1, z + 1.2, y + 0.9);
        for (const q of [-0.6, 0.6]) C.benches.push({ x: b - 1.45, z: z + q, y, rot: -Math.PI / 2, h: 0.47 });
      }
      for (const z of [G0 + 5, G1 - 5]) C.lamp(p, y, z, east ? Math.PI : 0);
    }
    if (s.main) return;
    // small stations: a ticket machine and a sign on the street
    const z = roadZ(Math.round((s.z - 0 - roadZ(0)) / PITCH));
    C.at(-576, z);
    C.trim.box(-577.6, 0.15, z + 3, -576.4, 2.3, z + 4.2, accent);
    C.fine.box(-576.42, 1.2, z + 3.2, -576.36, 1.9, z + 4, col('#7fe3ff'));
    C.addBox(-577.6, z + 3, -576.4, z + 4.2, 2.3);
    for (const q of [-5.4, 5.4]) C.trim.box(-516.2, 0, z + q - 0.2, -515.8, 4.4, z + q + 0.2, white);
    C.trim.box(-516.2, 4, z - 5.6, -515.8, 5.4, z + 5.6, accent);
    for (const d of [-1, 1]) sign(C, s.name.toUpperCase() + ' STATION', -516 + d * 0.22, 4.7, z, 10, 0.85, '#ffffff', accentHex, (d * Math.PI) / 2);
    for (const q of [-5.4, 5.4]) C.addBox(-516.3, z + q - 0.25, -515.7, z + q + 0.25, 4.4);
  }

  // Palmera Central: two halls with an open concourse between them, and a clock tower
  central(C) {
    const { x0, x1, z0, z1 } = HALL, h = 11, cream = col(AWAY ? '#fbf6ea' : '#f3e3c4'), trimc = col('#ffffff'), roof = col(AWAY ? '#c06a45' : '#b5583c'), gl = col('#24404e'), base = col('#b9a888');
    C.at(-550, 42);
    C.sidewalkBlock(-582, 6, -510, 78);
    const G = C.trim, F = C.fine;
    const arch = (x, z, w, y0, y1, nx, nz) => { // a tall window with a round top, on a wall that faces (nx, nz)
      const tx = -nz, tz = nx, P = (u, v, o) => [x + tx * u + nx * o, v, z + tz * u + nz * o], K = 8;
      for (const [r, o, c] of [[w / 2 + 0.28, 0.03, trimc], [w / 2, 0.06, gl]]) {
        G.face(P(-r, y0 - (r > w / 2 ? 0.25 : 0), o), P(r, y0 - (r > w / 2 ? 0.25 : 0), o), P(r, y1, o), P(-r, y1, o), [nx, 0, nz], c);
        for (let k = 0; k < K; k++) {
          const a = (k / K) * Math.PI, b = ((k + 1) / K) * Math.PI;
          const e = P(Math.cos(a) * r, y1 + Math.sin(a) * r, o);
          G.face(P(0, y1, o), P(Math.cos(b) * r, y1 + Math.sin(b) * r, o), e, e, [nx, 0, nz], c);
        }
      }
      for (const u of [-w / 6, w / 6]) F.face(P(u - 0.05, y0, 0.08), P(u + 0.05, y0, 0.08), P(u + 0.05, y1 + w / 2.6, 0.08), P(u - 0.05, y1 + w / 2.6, 0.08), [nx, 0, nz], trimc);
    };
    const wing = (za, zb) => {
      G.box(x0, 0, za, x1, h, zb, cream, 0.3);
      G.box(x0 - 0.12, 0, za - 0.12, x1 + 0.12, 1.1, zb + 0.12, base);
      G.box(x0 - 0.35, h, za - 0.35, x1 + 0.35, h + 0.5, zb + 0.35, trimc);
      // a tiled roof, hipped
      const a = x0 - 0.6, b = x1 + 0.6, c = za - 0.6, d = zb + 0.6, m = (c + d) / 2, y0 = h + 0.5, y1 = h + 4.4, i = (d - c) / 2;
      G.face([a, y0, c], [b, y0, c], [b - i, y1, m], [a + i, y1, m], [0, 0.94, -0.34], roof);
      G.face([a, y0, d], [b, y0, d], [b - i, y1, m], [a + i, y1, m], [0, 0.94, 0.34], roof);
      G.face([a, y0, c], [a, y0, d], [a + i, y1, m], [a + i, y1, m - 0.01], [-0.34, 0.94, 0], roof);
      G.face([b, y0, c], [b, y0, d], [b - i, y1, m], [b - i, y1, m - 0.01], [0.34, 0.94, 0], roof);
      C.addBox(x0, za, x1, zb, h + 3);
      C.footprints.push([x0, za, x1, zb, h + 3]);
      const n = Math.round((zb - za) / 5.6);
      for (let k = 0; k < n; k++) arch(x1, za + ((k + 0.5) * (zb - za)) / n, 2.5, 1.8, 6.2, 1, 0);
      for (let k = 0; k < n; k++) arch(x0, za + ((k + 0.5) * (zb - za)) / n, 2.5, 1.8, 5.2, -1, 0);
      for (let k = 0; k < 9; k++) arch(x0 + ((k + 0.5) * (x1 - x0)) / 9, zb < 45 ? za : zb, 2.6, 1.8, 6.2, 0, zb < 45 ? -1 : 1);
    };
    wing(z0, PASS.z0);
    wing(PASS.z1, z1);
    // the concourse: a floor, a glass roof on ribs, shops and boards along the walls
    const { z0: p0, z1: p1 } = PASS, pm = (p0 + p1) / 2, M = C.metal;
    for (let x = -581; x < x1 + 3; x += 3) G.flat(x, p0, x + 0.12, p1, 0.172, 0.1, col('#a8977a'));
    const K = 10, R = (p1 - p0) / 2, vault = (t) => [pm - Math.cos(t * Math.PI) * R, h - 0.5 + Math.sin(t * Math.PI) * 4.6];
    const glass = new THREE.MeshStandardMaterial({ color: '#bfe3ea', roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
    glass.userData.noShadow = true;
    const V = C.bucket(glass);
    for (let k = 0; k < K; k++) {
      const [za, ya] = vault(k / K), [zb, yb] = vault((k + 1) / K);
      V.face([x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb], [0, 1, zb - pm > 0 ? 0.4 : -0.4], null);
      for (let x = x0; x <= x1 + 0.1; x += (x1 - x0) / 9) beam(M, [x, ya, za], [x, yb, zb], 0.09, trimc);
      beam(M, [x0, ya, za], [x1, ya, za], 0.05, trimc);
    }
    const shops = [['TICKETS', '#0f8f8a', -570], ['CAFÉ EXPRESS', '#b5462f', -556], ['NEWS & GUM', '#1f4f7a', -542], ['LEFT LUGGAGE', '#6b4a8c', -530]];
    for (const s of [1, -1]) shops.forEach(([n, c, x], k) => {
      if (s < 0 && k % 2) return;
      const z = s > 0 ? p0 : p1, o = (d) => z + s * d;
      const b = (xa, ya, d0, xb, yb, d1, cc) => G.box(xa, ya, Math.min(o(d0), o(d1)), xb, yb, Math.max(o(d0), o(d1)), cc);
      b(x - 4.4, 0.16, 0, x + 4.4, 3.8, 0.12, trimc);
      b(x - 4, 1.1, 0.12, x + 4, 3, 0.16, col('#ffd98f'));
      b(x - 4.2, 0.16, 0.12, x + 4.2, 1.1, 0.5, col('#7a5a3c'));
      C.neonTubes.box(x - 4, 3.02, Math.min(o(0.14), o(0.2)), x + 4, 3.1, Math.max(o(0.14), o(0.2)), col('#ffd9a0'));
      sign(C, s < 0 && k === 2 ? 'FLOWERS' : s < 0 ? 'SNACKS' : n, x, 3.5, o(0.2), 7, 0.62, '#ffffff', c, s > 0 ? 0 : Math.PI);
    });
    for (const x of [-563, -549, -535]) {
      G.box(x - 1.4, 0.56, pm - 0.5, x + 1.4, 0.64, pm + 0.5, col('#8a6240'));
      G.box(x - 1.2, 0.16, pm - 0.1, x + 1.2, 0.56, pm + 0.1, col('#44484c'));
      C.addBox(x - 1.4, pm - 0.5, x + 1.4, pm + 0.5, 0.7);
      for (const s of [-1, 1]) for (const q of [-0.7, 0.7]) C.benches.push({ x: x + q, z: pm + s * 0.26, y: 0.16, rot: s > 0 ? 0 : Math.PI, h: 0.46 });
    }
    // the front: a canopy, the name, the clock tower
    G.box(x1, 6.6, p0 - 3, x1 + 5, 7, p1 + 3, trimc, 0.5, { bottom: true });
    for (const z of [p0 - 2.4, p1 + 2.4]) {
      G.cyl(x1 + 4.4, 0.15, z, 0.36, 0.3, 6.5, trimc, 10);
      C.addCircle(x1 + 4.4, z, 0.4, 6.5);
    }
    sign(C, 'PALMERA CENTRAL', x1 + 5.05, 7.9, pm, 18, 1.8, '#ffffff', AWAY ? '#2f6fb0' : '#0f8f8a', Math.PI / 2);
    sign(C, 'PALMERA CENTRAL', x0 - 0.15, 8.2, pm, 13, 1.3, '#ffffff', AWAY ? '#2f6fb0' : '#0f8f8a', -Math.PI / 2);
    G.box(x1 + 4.7, 6.9, pm - 9.2, x1 + 5, 8.9, pm + 9.2, trimc);
    G.box(x0 - 0.12, 7.4, p0, x0 + 0.1, 9, p1, trimc);
    const tx = x1 - 5, tz = z0 + 5, th = 27;
    G.box(tx - 4, 0, tz - 4, tx + 4, th, tz + 4, cream);
    G.box(tx - 4.4, th, tz - 4.4, tx + 4.4, th + 0.7, tz + 4.4, trimc);
    for (let y = 13; y < 19; y += 5) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) arch(tx + nx * 4, tz + nz * 4, 1.6, y, y + 2, nx, nz);
    const pk = [tx, th + 6.4, tz];
    for (const [a, b, n] of [[[-1, -1], [1, -1], [0, 0.6, -0.8]], [[1, -1], [1, 1], [0.8, 0.6, 0]], [[1, 1], [-1, 1], [0, 0.6, 0.8]], [[-1, 1], [-1, -1], [-0.8, 0.6, 0]]])
      G.face([tx + a[0] * 4.8, th + 0.7, tz + a[1] * 4.8], [tx + b[0] * 4.8, th + 0.7, tz + b[1] * 4.8], pk, [pk[0], pk[1], pk[2] + 0.001], n, roof);
    C.beacons.push([tx, th + 7, tz]);
    C.addBox(tx - 4, tz - 4, tx + 4, tz + 4, th);
    C.footprints.push([tx - 4, tz - 4, tx + 4, tz + 4, th]);
    // the clocks show the time of day
    const cc = T.canvas(256, 256);
    this.clock = { g: cc.getContext('2d'), map: T.tex(cc, { repeat: false, dynamic: true }), t: -1 };
    const cm = new THREE.MeshBasicMaterial({ map: this.clock.map, toneMapped: true });
    this.clock.mat = cm;
    for (const [nx, nz, ry] of [[1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2], [0, 1, 0], [0, -1, Math.PI]]) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(2.6, 28), cm);
      m.position.set(tx + nx * 4.06, 23.3, tz + nz * 4.06);
      m.rotation.y = ry;
      C.put(m);
    }
    // the departure board
    const bc = T.canvas(512, 256);
    this.board = { g: bc.getContext('2d'), map: T.tex(bc, { repeat: false, dynamic: true }), key: '' };
    const bm = new THREE.MeshBasicMaterial({ map: this.board.map });
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), bm);
      m.position.set(x0 + 9 + s * 0.12, 7.4, pm);
      m.rotation.y = (s * Math.PI) / 2;
      C.put(m);
    }
    G.box(x0 + 8.92, 5.5, pm - 3.7, x0 + 9.08, 9.3, pm + 3.7, col('#17181a'));
    for (const s of [-1, 1]) M.box(x0 + 8.96, 9.3, pm + s * 3 - 0.04, x0 + 9.04, 14.4, pm + s * 3 + 0.04, col('#33363a'));
    for (const x of [-568, -552, -536]) C.lights.push([x, pm]);
    // palms and planters in front
    for (const z of [18, 27, 57, 66]) C.palm(x1 + 9, 0.15, z, rng(z));
  }

  crossing(C) {
    const y = 0.22, X = RAIL.x;
    C.at(X, 0);
    const A = C.bucket(C.mats.asphalt), M = C.metal, G = C.trim;
    const strip = (xa, ya, xb, yb) => A.quad([xa, ya, 6], [xb, yb, 6], [xb, yb, -6], [xa, ya, -6], [0, 1, 0], [xa / 10, 0.6], [xb / 10, 0.6], [xb / 10, -0.6], [xa / 10, -0.6]);
    strip(X - 6, y + 0.012, X + 6, y + 0.012);
    strip(X - 11, 0.012, X - 6, y + 0.012);
    strip(X + 6, y + 0.012, X + 11, 0.012);
    for (const d of [-1, 1]) for (const s of [-1, 1]) M.box(trackX(d) + s * RAIL.gauge - 0.05, y, -6, trackX(d) + s * RAIL.gauge + 0.05, RAIL.y - 0.02, 6, col('#9a9793'));
    for (const s of [-1, 1]) {
      // on the right-hand side for whoever comes: lights, a cross, a barrier over the whole road
      const x = X + s * 8.2, z = -s * 6.9;
      G.box(x - 0.5, 0, z - 0.35, x + 0.5, 1.2, z + 0.35, col('#d9dcdf'));
      M.box(x - 0.08, 0, z - s * 0.6 - 0.08, x + 0.08, 4, z - s * 0.6 + 0.08, col('#cfd3d6'));
      beam(G, [x + s * 0.1, 3.2, z - s * 0.6 - 0.7], [x + s * 0.1, 4.1, z - s * 0.6 + 0.7], 0.11, col('#ffffff'));
      beam(G, [x + s * 0.1, 4.1, z - s * 0.6 - 0.7], [x + s * 0.1, 3.2, z - s * 0.6 + 0.7], 0.11, col('#d23b30'));
      G.box(x + s * 0.05 - 0.1, 2.3, z - s * 0.6 - 0.6, x + s * 0.05 + 0.1, 2.9, z - s * 0.6 + 0.6, col('#17181a'));
      C.addCircle(x, z, 0.5, 2);
      const arm = new THREE.Group(), len = 12.4, n = 8;
      for (let k = 0; k < n; k++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, len / n), k % 2 ? new THREE.MeshStandardMaterial({ color: '#d23b30' }) : new THREE.MeshStandardMaterial({ color: '#f4f4f2' }));
        m.position.z = s * ((k + 0.5) * (len / n));
        arm.add(m);
      }
      arm.position.set(x, 1.05, z);
      C.scene.add(arm);
      const lamps = [-0.35, 0.35].map((q) => {
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.2, 14), new THREE.MeshBasicMaterial({ color: '#300', toneMapped: false, side: THREE.DoubleSide }));
        m.position.set(x + s * 0.17, 2.6, z - s * 0.6 + q);
        m.rotation.y = (s * Math.PI) / 2;
        C.scene.add(m);
        return m;
      });
      const box = C.addBox(x - 0.1, -6.4, x + 0.1, 6.4, 1.3, 0.6);
      box.off = true;
      this.arms.push({ arm, s, lamps, box });
    }
  }

  map(rect, g, layer) {
    if (layer === 'under') return;
    g.fillStyle = '#54504a';
    rect(RAIL.x - 5, PORTALS[0].z - 10, RAIL.x + 5, PORTALS[1].z + 10);
    g.fillStyle = '#e9e4d8';
    for (const d of [-1, 1]) rect(trackX(d) - 0.9, PORTALS[0].z, trackX(d) + 0.9, PORTALS[1].z);
    g.fillStyle = '#d23b30';
    for (const s of STATIONS) {
      rect(PLAT.e0, s.z - s.len / 2, PLAT.e1, s.z + s.len / 2);
      rect(PLAT.w0, s.z - s.len / 2, PLAT.w1, s.z + s.len / 2);
    }
  }

  // down: is a train near the crossing? next: [[name, seconds, platform] ...] for the board
  update(dt, t, hour, down, next) {
    this.gate += Math.sign((down ? 1 : 0) - this.gate) * Math.min(Math.abs((down ? 1 : 0) - this.gate), dt * 0.55);
    for (const a of this.arms) {
      a.arm.rotation.x = -a.s * (1 - this.gate) * 1.42;
      a.box.off = this.gate < 0.75;
      a.lamps.forEach((m, k) => m.material.color.set(down && Math.floor(t * 2.4) % 2 === k ? '#ff2a1a' : '#2a0606'));
    }
    const c = this.clock, min = Math.floor(hour * 60);
    if (c && c.t !== min) {
      c.t = min;
      const g = c.g;
      g.fillStyle = '#fffbe9';
      g.fillRect(0, 0, 256, 256);
      g.strokeStyle = '#2a2520';
      g.lineCap = 'round';
      for (let k = 0; k < 12; k++) {
        g.lineWidth = k % 3 ? 5 : 11;
        const a = (k / 12) * Math.PI * 2;
        g.beginPath();
        g.moveTo(128 + Math.sin(a) * 96, 128 - Math.cos(a) * 96);
        g.lineTo(128 + Math.sin(a) * 114, 128 - Math.cos(a) * 114);
        g.stroke();
      }
      for (const [a, l, w] of [[(hour / 12) * Math.PI * 2, 58, 13], [((min % 60) / 60) * Math.PI * 2, 92, 8]]) {
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(128, 128);
        g.lineTo(128 + Math.sin(a) * l, 128 - Math.cos(a) * l);
        g.stroke();
      }
      c.map.needsUpdate = true;
    }
    const b = this.board;
    if (b && next) {
      const key = next.map((n) => n.join()).join('|');
      if (key !== b.key) {
        b.key = key;
        const g = b.g;
        g.fillStyle = '#0d0f12';
        g.fillRect(0, 0, 512, 256);
        g.textBaseline = 'middle';
        g.font = '700 26px Arial, sans-serif';
        g.fillStyle = '#8fa3b0';
        g.textAlign = 'left';
        g.fillText('DEPARTURES', 22, 32);
        g.textAlign = 'right';
        g.fillText('TRACK', 490, 32);
        next.forEach(([name, when, track], k) => {
          const y = 86 + k * 58;
          g.fillStyle = '#ffb02a';
          g.font = '700 34px "Courier New", monospace';
          g.textAlign = 'left';
          g.fillText(name, 22, y, 290);
          g.fillText(when, 330, y, 110);
          g.textAlign = 'right';
          g.fillText(track, 486, y);
        });
        b.map.needsUpdate = true;
      }
    }
  }
}
