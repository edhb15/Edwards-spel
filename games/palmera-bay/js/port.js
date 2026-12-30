// The Port of Palmera: a quay with cranes, stacks of containers and a ship that is being loaded, a marina
// where the small boats lie, a lighthouse, the towers of the Harbor Bridge and the buoys that show the way
// out to sea. Where it all is: layout.js. The boats: boats.js.
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { col, place, setGround } from './geo.js';
import { rng } from './util.js';
import { PORT, JETTIES, HARBOR_BRIDGE, HWY, BEACH_X, WATER_Y, SEA, sandH, portH, hwDeckY, ZE } from './layout.js';
import { beam, sign } from './blocks.js';
import { AWAY } from './places.js';

const GATES = [1092, 1176];
export const LIGHTHOUSE = { x: 414, z: ZE + 13 };
export const FAIRWAY = []; // the buoys: green on one side, red on the other
for (let x = 450; x <= SEA.go + 20; x += x < 700 ? 60 : 100) for (const s of [-1, 1]) if (Math.abs(x - HWY.xE) > 24) FAIRWAY.push({ x, z: HARBOR_BRIDGE.z + s * 34, c: s > 0 ? '#1f9d55' : '#d23b30' });

export class Port {
  constructor(city) {
    this.city = city;
    this.t = 0;
    city.builders.push(() => this.build());
    city.mapPainters.push((g, rect, k, layer) => this.map(rect, g, layer));
    const nav = city.onNav;
    city.onNav = (node, link, C) => {
      if (nav) nav(node, link, C);
      this.nav(node, link);
    };
  }
  nav(node, link) {
    const P = (x, z) => node(x, z, 'port');
    let last = null;
    for (const z of [1040, 1092, 1140, 1176, 1240]) {
      const a = P(281, z), b = P(364, z);
      if (z !== 1140) link(a, b);
      if (last) link(last[0], a), link(last[1], b);
      last = [a, b];
    }
    for (const z of GATES) link(node(262, z + (z === 1092 ? 8 : 8), 'prom'), P(281, z));
    const j = P(353.5, 1006), e = P(353.5, 930);
    link(P(364, 1040), P(353.5, 1030));
    link(P(353.5, 1030), j);
    link(j, e);
  }
  build() {
    const C = this.city, was = setGround(null), r = rng(8080 + (AWAY ? 5 : 0));
    this.quay(C);
    this.stacks(C, r);
    this.cranes(C);
    this.ship(C, r);
    this.houses(C, r);
    this.marina(C, r);
    this.lighthouse(C);
    this.bridge(C);
    this.buoys(C);
    setGround(was);
  }

  quay(C) {
    const { x0, x1, z0, z1, y, ramp } = PORT, wall = col('#8f8c85'), edge = col('#c9c5bb'), yel = col('#e2b33c');
    C.at((x0 + x1) / 2, (z0 + z1) / 2);
    const A = C.bucket(C.mats.asphalt), G = C.trim, K = C.bucket(C.mats.marking);
    // the way up from the promenade
    for (let x = x0; x < ramp - 0.1; x += 3) {
      const a = portH(x, z0 + 1), b = portH(x + 3, z0 + 1);
      A.quad([x, a, z1], [x + 3, b, z1], [x + 3, b, z0], [x, a, z0], [0, 1, 0], [x / 10, z1 / 10], [(x + 3) / 10, z1 / 10], [(x + 3) / 10, z0 / 10], [x / 10, z0 / 10]);
      for (const z of [z0, z1]) G.box(x, -1.4, z - 0.15, x + 3, (a + b) / 2 + 0.22, z + 0.15, wall, 0.25);
    }
    A.flat(ramp, z0, x1 - 26, z1, y, 0.1);
    C.bucket(C.mats.sidewalk).flat(x1 - 26, z0, x1, z1, y, 0.12);
    // the walls down to the bottom of the sea, and a low kerb along the edge
    G.box(x1 - 0.4, -4, z0, x1 + 0.1, y, z1, wall, 0.25);
    for (const z of [z0, z1]) G.box(ramp, -4, z - 0.15, x1, y, z + 0.15, wall, 0.25);
    const kerb = (a, b, c, d) => {
      G.box(a, y, b, c, y + 0.32, d, edge);
    };
    kerb(x1 - 0.5, z0, x1, z1);
    kerb(ramp, z0, 351.6, z0 + 0.5);
    kerb(355.4, z0, x1, z0 + 0.5);
    kerb(ramp, z1 - 0.5, x1, z1);
    const stop = (a, b, c, d, h = y + 0.5) => (C.addBox(a, b, c, d, h, -5).noCam = true);
    stop(x1 - 0.5, z0, x1 + 0.1, z1);
    stop(ramp, z1 - 0.5, x1, z1 + 0.15);
    stop(ramp, z0 - 0.15, 351.6, z0 + 0.5);
    stop(355.4, z0 - 0.15, x1, z0 + 0.5);
    stop(x0, z0 - 0.15, ramp, z0 + 0.15, 1.6);
    stop(x0, z1 - 0.15, ramp, z1 + 0.15, 1.6);
    // rubber fenders, bollards, yellow stripe
    for (let z = z0 + 5; z < z1; z += 12) {
      G.box(x1 + 0.1, -1.2, z - 0.5, x1 + 0.45, y - 0.2, z + 0.5, col('#1c1c1e'));
      C.metal.cyl(x1 - 1, y, z + 6, 0.26, 0.2, 0.6, col('#d9a31f'), 8);
    }
    K.flat(x1 - 2.2, z0 + 1, x1 - 2, z1 - 1, y + 0.012, 0.1, yel);
    // the fence towards the promenade, and the gates
    const fx = x0 + 3, fy = portH(fx, z0 + 1), M = C.metal, wire = col('#8d959b');
    let a = z0;
    for (const g of [...GATES, null]) {
      const b = g === null ? z1 : g - 9;
      for (let z = a; z <= b + 0.01; z += 3) M.box(fx - 0.05, fy, z - 0.05, fx + 0.05, fy + 2.3, z + 0.05, wire);
      for (const h of [0.25, 0.8, 1.35, 1.9, 2.25]) M.box(fx - 0.025, fy + h, a, fx + 0.025, fy + h + 0.05, b, wire);
      C.addBox(fx - 0.12, a, fx + 0.12, b, fy + 2.3).noCam = true;
      if (g !== null) {
        for (const s of [-1, 1]) {
          G.box(fx - 0.6, 0, g + s * 9 - 0.6, fx + 0.6, 6.4, g + s * 9 + 0.6, col('#e9e4d8'));
          C.addBox(fx - 0.6, g + s * 9 - 0.6, fx + 0.6, g + s * 9 + 0.6, 6.4);
        }
        G.box(fx - 0.4, 5.2, g - 9, fx + 0.4, 6.9, g + 9, col('#1f4f7a'));
        for (const s of [-1, 1]) sign(C, 'PORT OF PALMERA', fx + s * 0.42, 6.05, g, 12, 1.2, '#ffffff', '#1f4f7a', (s * Math.PI) / 2);
        // a guard's hut and a lifted barrier
        G.box(fx + 3, 0.2, g + 9.6, fx + 6, 3.2, g + 12.6, col('#f1ede2'));
        C.fine.box(fx + 2.95, 1.4, g + 10, fx + 6.05, 2.5, g + 12.2, col('#2b3a46'));
        G.box(fx + 2.7, 3.2, g + 9.3, fx + 6.3, 3.45, g + 12.9, col('#1f4f7a'));
        C.addBox(fx + 3, g + 9.6, fx + 6, g + 12.6, 3.4);
        beam(M, [fx + 3.6, 1.2, g + 9.2], [fx + 3.6, 7.6, g + 6.4], 0.07, col('#d23b30'));
        a = g + 9;
      }
    }
    // lane markings
    for (const g of GATES) for (let x = ramp + 2; x < x1 - 30; x += 6) K.flat(x, g - 0.08, x + 3, g + 0.08, y + 0.012, 0.1, col('#e8e6df'));
    for (let z = z0 + 6; z < z1 - 6; z += 6) K.flat(361.9, z, 362.06, z + 3, y + 0.012, 0.1, col('#e8e6df'));
    // tall lights
    for (const x of [296, 363.5]) for (let z = z0 + 26; z < z1; z += 42) if (GATES.every((g) => Math.abs(z - g) > 8)) C.lamp(x, y, z, x < 300 ? 0 : Math.PI);
    for (let z = 1204; z < 1240; z += 4) {
      K.flat(284.5, z, 290, z + 0.1, y - 0.03, 0.1, col('#e8e6df'));
    }
  }

  stacks(C, r) {
    const CC = ['#b5381e', '#1f5f8b', '#2e7d4f', '#d98a1c', '#6d6f73', '#7a2e5a', '#1d8a8a', '#e8e4da'], y = PORT.y;
    const free = (z, len) => GATES.every((g) => z > g + 7 || z + len < g - 7);
    for (const [bx, n] of [[299, 5], [322, 5], [345, 5]])
      for (let z = 1100; z + 12.2 < 1250; z += 13) {
        if (!free(z, 12.2)) continue;
        for (let i = 0; i < n; i++) {
          const h = Math.max(0, r.int(-1, 4) - (i === 0 || i === n - 1 ? 1 : 0)), x = bx + i * 2.62;
          if (!h) continue;
          C.at(x, z);
          const half = r() < 0.25;
          for (let k = 0; k < h; k++) {
            if (half) for (const q of [0, 6.15]) C.container(x, y + k * 2.6, z + q, 6.05, r.pick(CC));
            else C.container(x, y + k * 2.6, z, 12.2, r.pick(CC));
          }
          C.addBox(x, z, x + 2.44, z + 12.2, y + h * 2.6);
          C.raise(x, z, x + 2.44, z + 12.2, y + h * 2.6);
          C.footprints.push([x, z, x + 2.44, z + 12.2, h * 2.6]);
        }
      }
  }

  // ship-to-shore cranes on rails along the edge
  cranes(C) {
    const y = PORT.y;
    for (const [z, up, tint] of [[1112, false, '#d8402f'], [1158, true, '#2f6fb5'], [1206, false, '#d8402f']]) {
      C.at(380, z);
      const M = C.metal, c = col(tint), w = col('#e9edf0'), H = 34, x0 = 370, x1 = 389;
      for (const x of [x0, x1]) {
        for (const s of [-1, 1]) {
          M.box(x - 0.6, y, z + s * 8 - 0.6, x + 0.6, y + H, z + s * 8 + 0.6, c);
          C.trim.box(x - 0.9, y, z + s * 8 - 2, x + 0.9, y + 1.1, z + s * 8 + 2, col('#2b2d30'));
          C.addBox(x - 0.8, z + s * 8 - 1.6, x + 0.8, z + s * 8 + 1.6, y + H);
        }
        M.box(x - 0.5, y + 12, z - 8, x + 0.5, y + 13.2, z + 8, c);
        M.box(x - 0.5, y + H - 1.2, z - 8, x + 0.5, y + H, z + 8, c);
      }
      for (const s of [-1, 1]) {
        M.box(x0, y + 12, z + s * 8 - 0.45, x1, y + 13, z + s * 8 + 0.45, c);
        beam(M, [x0, y + 13, z + s * 8], [x1, y + H, z + s * 8], 0.35, c);
      }
      // the back of the boom, the boom (up when it is resting) and its mast
      for (const s of [-1, 1]) {
        beam(M, [352, y + H - 0.4, z + s * 2.6], [x1 + 1, y + H - 0.4, z + s * 2.6], 0.6, c);
        const tip = up ? [402, y + H + 40, z + s * 2.6] : [430, y + H - 0.4, z + s * 2.6];
        beam(M, [x1 + 1, y + H - 0.4, z + s * 2.6], tip, 0.6, c);
        beam(M, [x1 - 1, y + H, z + s * 3], [x1 - 1, y + H + 17, z], 0.45, c);
        beam(M, [x1 - 1, y + H + 17, z], up ? [398, y + H + 26, z + s * 2.6] : [421, y + H, z + s * 2.6], 0.13, w);
        beam(M, [x1 - 1, y + H + 17, z], [356, y + H, z + s * 2.6], 0.13, w);
      }
      for (let x = 354; x < (up ? 390 : 430); x += 6) M.box(x, y + H - 0.2, z - 2.6, x + 0.3, y + H + 0.1, z + 2.6, c);
      C.trim.box(358, y + H + 0.4, z - 3.4, 369, y + H + 4.6, z + 3.4, w);
      C.beacons.push([x1 - 1, y + H + 17.6, z]);
      if (!up) {
        // the trolley with the cab, and a container on its way
        const tx = z < 1150 ? 404 : 398, ty = z < 1150 ? y + 21 : y + 25;
        M.box(tx - 2, y + H - 1.6, z - 2.4, tx + 2, y + H - 0.9, z + 2.4, w);
        C.trim.box(tx - 4.6, y + H - 3.8, z - 1.1, tx - 2.4, y + H - 1.4, z + 1.1, w);
        for (const [a, b] of [[-1, -4], [1, -4], [-1, 4], [1, 4]]) beam(M, [tx + a, y + H - 1.5, z + b * 0.4], [tx + a, ty + 2.7, z + b], 0.05, col('#222222'));
        M.box(tx - 1.3, ty + 2.6, z - 6, tx + 1.3, ty + 2.95, z + 6, col('#e2b33c'));
        C.container(tx - 1.22, ty, z - 6.1, 12.2, '#d98a1c');
      }
    }
    C.at(380, 1140);
    for (const x of [370, 389]) C.metal.box(x - 0.08, y, PORT.z0 + 3, x + 0.08, y + 0.07, PORT.z1 - 3, col('#6d6a66'));
  }

  // MV Marlin Star, 150 metres long
  ship(C, r) {
    C.at(410, 1160);
    const G = C.trim, hull = col(AWAY ? '#7d1f2b' : '#1d3f63'), red = col('#8c2f26'), white = col('#efeee9'), deck = col('#6b4a3c');
    const xc = 408, hw = 11.5, z0 = 1082, z1 = 1236, top = 6.2;
    // outline seen from above: a pointed bow at z0, a flat stern at z1
    const L = [[0, z0], [5, z0 + 9], [9, z0 + 20], [hw, z0 + 34], [hw, z1 - 8], [9.6, z1]];
    const ring = [...L.map(([w, z]) => [xc + w, z]), ...L.slice(1).reverse().map(([w, z]) => [xc - w, z])];
    const at = (p, k) => [xc + (p[0] - xc) * k, p[1] + (p[1] < z0 + 34 ? (1 - k) * 14 : 0)];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], n = [b[1] - a[1], a[0] - b[0]], l = Math.hypot(...n) * (n[0] * ((a[0] + b[0]) / 2 - xc) + n[1] * ((a[1] + b[1]) / 2 - 1160) < 0 ? -1 : 1), N = [n[0] / l, 0, n[1] / l];
      const side = (k0, y0, k1, y1, c) => {
        const p = at(a, k0), q = at(b, k0), s = at(b, k1), t = at(a, k1);
        G.face([p[0], y0, p[1]], [q[0], y0, q[1]], [s[0], y1, s[1]], [t[0], y1, t[1]], N, c);
        if (y0 >= top) G.face([p[0], y0, p[1]], [q[0], y0, q[1]], [s[0], y1, s[1]], [t[0], y1, t[1]], N.map((v) => -v), c);
      };
      side(0.86, -2.4, 0.92, 0.7, red);
      side(0.92, 0.7, 1, top, hull);
      side(1, top, 1, top + 1.1, white);
    }
    G.box(xc - hw + 0.2, top - 0.6, z0 + 32, xc + hw - 0.2, top, z1 - 1, deck);
    G.box(xc - 8, top - 0.6, z0 + 14, xc + 8, top, z0 + 32, deck);
    // the cargo
    const CC = ['#b5381e', '#1f5f8b', '#2e7d4f', '#d98a1c', '#7a2e5a', '#1d8a8a', '#e8e4da', '#6d6f73'];
    for (let z = z0 + 26; z < z1 - 40; z += 13.4) for (let i = 0; i < 8; i++) for (let k = 0, n = r.int(1, 4); k < n; k++) G.box(xc - 10.4 + i * 2.6, top + k * 2.6, z, xc - 10.4 + i * 2.6 + 2.44, top + k * 2.6 + 2.56, z + 12.2, col(r.pick(CC)));
    // the bridge and the funnel
    G.box(xc - 10, top, z1 - 24, xc + 10, top + 13, z1 - 12, white);
    G.box(xc - 11.5, top + 13, z1 - 25, xc + 11.5, top + 16, z1 - 14, white);
    for (let k = 0; k < 4; k++) C.fine.box(xc - 10.06, top + 1.6 + k * 3, z1 - 24.06, xc + 10.06, top + 2.5 + k * 3, z1 - 11.94, col('#22303c'));
    G.box(xc - 11.56, top + 14, z1 - 25.06, xc + 11.56, top + 15.2, z1 - 20, col('#22303c'));
    G.box(xc - 3, top + 4, z1 - 11, xc + 3, top + 18, z1 - 5, hull);
    G.box(xc - 3.05, top + 14, z1 - 11.05, xc + 3.05, top + 15.6, z1 - 4.95, col('#e2b33c'));
    C.beacons.push([xc, top + 20, z1 - 18]);
    sign(C, AWAY ? 'ESTRELLA DEL MAR' : 'MARLIN STAR', xc + hw + 0.04, 4.6, z0 + 46, 16, 1.3, '#ffffff', AWAY ? '#7d1f2b' : '#1d3f63', Math.PI / 2);
    C.addBox(xc - hw, z0 + 30, xc + hw, z1, top + 1, -5);
    C.addBox(xc - 7, z0 + 9, xc + 7, z0 + 30, top + 1, -5);
    C.addBox(xc - 10, z1 - 24, xc + 10, z1 - 12, top + 16, top);
    C.footprints.push([xc - hw, z0 + 24, xc + hw, z1, 8]);
    // ropes to the quay
    for (const [a, b] of [[z0 + 20, 1074], [z0 + 34, 1130], [z1 - 6, 1246]]) beam(C.metal, [xc - (a < z0 + 30 ? 8 : hw), top, a], [PORT.x1 - 1, PORT.y + 0.4, b], 0.05, col('#d8cfb4'));
  }

  houses(C, r) {
    // two sheds and the harbour master's office, on the quay
    const y = PORT.y - 0.15;
    for (const [x0, z0, x1, z1] of [[294, 1030, 326, 1052], [294, 1058, 326, 1080]]) {
      C.at(x0, z0);
      place({ x: 0, z: 0, y });
      C.tagged({ x0, z0, x1, z1, street: ['E'] }, () => C.warehouse({ x0, z0, x1, z1, street: ['E'] }, r));
      place(null);
    }
    const L = { x0: 334, z0: 1032, x1: 349, z1: 1048, street: ['E'] };
    C.at(340, 1040);
    const G = C.trim, w = col('#f4f0e4'), b = col('#1f4f7a'), gl = col('#223340');
    G.box(L.x0, y, L.z0, L.x1, 8.4, L.z1, w);
    G.box(L.x0 - 0.3, 8.4, L.z0 - 0.3, L.x1 + 0.3, 8.8, L.z1 + 0.3, b);
    for (const h of [2.2, 5.6]) C.fine.box(L.x0 - 0.05, h, L.z0 + 1, L.x1 + 0.05, h + 1.5, L.z1 - 1, gl);
    G.box(338, 8.8, 1036, 345, 12.4, 1043, gl);
    G.box(337.4, 12.4, 1035.4, 345.6, 12.9, 1043.6, b);
    C.metal.box(341.4, 12.9, 1039.4, 341.6, 18, 1039.6, col('#cccccc'));
    C.addBox(L.x0, L.z0, L.x1, L.z1, 12);
    C.footprints.push([L.x0, L.z0, L.x1, L.z1, 9]);
    sign(C, 'HARBOR MASTER', L.x1 + 0.08, 4.7, 1040, 9, 0.8, '#1f4f7a', '#f4f0e4', Math.PI / 2);
    for (let k = 0; k < 14; k++) { // barrels and pallets
      const x = r.range(329, 332), z = 1056 + k * 2.1;
      if (r() < 0.5) G.cyl(x, PORT.y, z, 0.32, 0.32, 0.92, col(r.pick(['#2f6fb5', '#d8402f', '#3d3f42'])), 8);
      else G.box(x - 0.6, PORT.y, z - 0.5, x + 0.6, PORT.y + r.range(0.3, 1.4), z + 0.5, col('#a5814f'));
      C.addCircle(x, z, 0.55, PORT.y + 1);
    }
  }

  marina(C, r) {
    const wood = col('#a98a63'), dark = col('#5f4a35'), y = PORT.dock, w = col('#efeee9');
    C.at(353, 960);
    const G = C.trim;
    for (const [a, b, c, d] of JETTIES) {
      const long = d - b > c - a, n = Math.round((long ? d - b : c - a) / 1.2);
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 0.93) / n, tint = col('#a98a63', 0.07, r);
        if (long) G.flat(a, b + (d - b) * t0, c, b + (d - b) * t1, y, 0.1, tint);
        else G.flat(a + (c - a) * t0, b, a + (c - a) * t1, d, y, 0.1, tint);
      }
      G.box(a, y - 0.55, b, c, y - 0.02, d, dark);
      for (const [px, pz] of long ? [] : [[a > 350 ? c : a, b - 0.2], [a > 350 ? c : a, d + 0.2], [(a + c) / 2, b - 0.2]]) {
        G.cyl(px, -4, pz, 0.17, 0.17, 5.4, dark, 7);
        G.cyl(px, 1.4, pz, 0.2, 0.05, 0.24, w, 7);
      }
    }
    // the gangway, with railings
    const p0 = PORT.dock, p1 = PORT.y, z0 = 1012, z1 = PORT.z0;
    G.quad([352, p1, z1], [355, p1, z1], [355, p0, z0], [352, p0, z0], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1], wood);
    for (const x of [352, 355]) {
      beam(C.metal, [x, p0 + 1, z0], [x, p1 + 1, z1], 0.05, w);
      for (const z of [z0, (z0 + z1) / 2, z1]) C.metal.box(x - 0.05, portH(353, z) - 0.2, z - 0.05, x + 0.05, portH(353, z) + 1, z + 0.05, w);
    }
    for (let z = 934; z < 1010; z += 18) C.lamp(352.3, y, z + 0.8, 0, false);
    sign(C, 'PALMERA MARINA', 353.5, PORT.y + 3.4, PORT.z0 + 0.6, 8, 0.9, '#ffffff', '#0f8f8a', 0);
    for (const s of [-1, 1]) C.metal.box(353.5 + s * 3.8 - 0.08, PORT.y, PORT.z0 + 0.4, 353.5 + s * 3.8 + 0.08, PORT.y + 3.9, PORT.z0 + 0.56, w);
    // sailing boats, laid up for the season
    for (let k = 0; k < 8; k++) {
      const z = 926 + Math.floor(k / 2) * 18 + (k % 2 ? 13 : 5.6), x = 343, c = col(r.pick(['#ffffff', '#1f3f66', '#f1ead8', '#9c2a2a'])), l = r.range(4.2, 5.4);
      if (r() < 0.15) continue;
      hull(G, x, z, l, 1.35, 1.0, c);
      G.box(x - 1.6, 0.55, z - 0.7, x + 1.4, 1.1, z + 0.7, w);
      C.metal.cyl(x + 0.3, 0.5, z, 0.07, 0.05, 10.5, col('#dfe3e6'), 6);
      C.metal.box(x - 3.2, 1.7, z - 0.06, x + 0.3, 1.82, z + 0.06, col('#dfe3e6'));
      G.box(x - 3, 1.82, z - 0.16, x + 0.1, 2.15, z + 0.16, col(r.pick(['#2f6fb5', '#1d8a8a', '#b5381e'])));
      C.addBox(x - l, z - 1.2, x + l, z + 1.2, 0.9, -3);
    }
  }

  lighthouse(C) {
    const { x, z } = LIGHTHOUSE;
    C.at(x, z);
    const G = C.trim, base = col('#7c766d'), w = col('#f5f2ea'), r = col(AWAY ? '#2f6fb0' : '#d23b30');
    G.cyl(x, -4, z, 6.5, 5.4, 6, base, 14);
    for (let k = 0; k < 6; k++) G.cyl(x, 2 + k * 3.4, z, 2.7 - k * 0.2, 2.5 - k * 0.2, 3.4, k % 2 ? r : w, 16, true);
    G.cyl(x, 22.4, z, 2.4, 2.4, 0.4, col('#2b2d30'), 16);
    C.metal.cyl(x, 23.6, z, 2.35, 2.35, 0.08, col('#2b2d30'), 16, true);
    C.bucket(C.mats.lens).cyl(x, 22.8, z, 1.1, 1.1, 2.2, null, 12);
    G.cyl(x, 25, z, 1.7, 0.1, 1.6, r, 14);
    G.box(x - 0.6, 2, z - 2.9, x + 0.6, 4.2, z - 2.5, col('#5b4330'));
    C.addCircle(x, z, 6, 2);
    C.addCircle(x, z, 2.8, 22);
    // the beam that sweeps over the bay at night
    const g = new THREE.ConeGeometry(7, 130, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, -65);
    const cv = T.canvas(4, 128), q = cv.getContext('2d'), f = q.createLinearGradient(0, 0, 0, 128);
    f.addColorStop(0, 'rgba(255,240,200,1)');
    f.addColorStop(1, 'rgba(255,240,200,0)');
    q.fillStyle = f;
    q.fillRect(0, 0, 4, 128);
    const m = (this.beamMat = new THREE.MeshBasicMaterial({ map: T.tex(cv, { repeat: false }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0, toneMapped: false, fog: false }));
    this.beam = new THREE.Group();
    for (const a of [0, Math.PI]) {
      const c = new THREE.Mesh(g, m);
      c.rotation.y = a;
      this.beam.add(c);
    }
    this.beam.position.set(x, 23.9, z);
    this.beam.visible = false;
    C.scene.add(this.beam);
  }

  // the towers and the cables of the Harbor Bridge (the road itself: highway.js)
  bridge(C) {
    const x = HWY.xE, B = HARBOR_BRIDGE.z, w = col('#eceae4'), HW = HWY.HW + 1.2;
    C.at(x, B);
    const G = C.trim, M = C.metal, cable = col('#f1efe8');
    for (const s of [-1, 1]) {
      const z = B + s * 74, y = hwDeckY(x, z);
      for (const o of [-1, 1]) {
        beam(G, [x + o * (HW + 1.4), -5, z], [x + o * (HW + 0.9), y + 12, z], 1.4, w);
        beam(G, [x + o * (HW + 0.9), y + 12, z], [x + o * 2.2, y + 50, z], 1.15, w);
        C.addBox(x + o * (HW + 1.4) - 1.5, z - 1.5, x + o * (HW + 1.4) + 1.5, z + 1.5, y + 13, -6);
        G.box(x + o * (HW + 1.4) - 4, -5, z - 4, x + o * (HW + 1.4) + 4, 0.9, z + 4, col('#a7a39a'));
        C.addBox(x + o * (HW + 1.4) - 4, z - 4, x + o * (HW + 1.4) + 4, z + 4, 0.9, -6);
        for (let k = 1; k <= 8; k++) for (const d of [-1, 1]) {
          const cz = z + d * k * 8.6;
          beam(M, [x + o * 2.6, y + 49 - k * 1.7, z], [x + o * (HWY.HW + 0.1), hwDeckY(x, cz) + 0.9, cz], 0.075, cable);
        }
      }
      G.box(x - HW - 1, y - 3.2, z - 1.3, x + HW + 1, y - 1.5, z + 1.3, w);
      G.box(x - 4.5, y + 43, z - 1.2, x + 4.5, y + 50, z + 1.2, w);
      C.beacons.push([x, y + 50.8, z]);
    }
  }
  buoys(C) {
    for (const b of FAIRWAY) {
      const c = col(b.c);
      C.at(b.x, b.z);
      C.trim.cyl(b.x, WATER_Y - 0.5, b.z, 1.1, 1.1, 1.1, c, 10);
      C.trim.cyl(b.x, WATER_Y + 0.6, b.z, 0.7, 0.22, 2.2, c, 8);
      C.neonTubes.ball(b.x, WATER_Y + 3.05, b.z, 0.22, 0.26, 0.22, c, 6);
      C.addCircle(b.x, b.z, 1.1, 2.5);
    }
  }

  map(rect, g, layer) {
    if (layer === 'land') return;
    if (layer === 'under') {
      g.fillStyle = '#b9b4a8';
      rect(PORT.x0, PORT.z0, PORT.x1, PORT.z1);
      return;
    }
    g.fillStyle = '#8a6a46';
    for (const [a, b, c, d] of JETTIES) rect(a, b, c, d);
    rect(352, 1010, 355, PORT.z0);
    g.fillStyle = '#e9e4d8';
    rect(LIGHTHOUSE.x - 5, LIGHTHOUSE.z - 5, LIGHTHOUSE.x + 5, LIGHTHOUSE.z + 5);
    for (const b of FAIRWAY) {
      g.fillStyle = b.c;
      rect(b.x - 3, b.z - 3, b.x + 3, b.z + 3);
    }
  }
  update(dt, night) {
    if (!this.beam) return;
    this.beam.visible = night > 0.25;
    this.beamMat.opacity = night * 0.16;
    this.beam.rotation.y += dt * 0.55;
  }
}
// a simple hull pointing east: l is half the length, w half the width
export function hull(G, x, z, l, w, h, c) {
  const y0 = WATER_Y - 0.35, y1 = WATER_Y + h, P = [[1, 0], [0.62, 0.72], [0.1, 1], [-1, 0.82], [-1, -0.82], [0.1, -1], [0.62, -0.72]];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], n = [(b[1] - a[1]) * w, -(b[0] - a[0]) * l], q = Math.hypot(...n) * (n[0] * (a[0] + b[0]) * l + n[1] * (a[1] + b[1]) * w < 0 ? -1 : 1), N = [n[0] / q, 0, n[1] / q];
    const A = (p, k, y) => [x + p[0] * l * k, y, z + p[1] * w * k];
    G.face(A(b, 0.8, y0), A(a, 0.8, y0), A(a, 1, y1), A(b, 1, y1), N, c);
    const o = G.count;
    G.vert(x, y1 - 0.12, z, 0, 1, 0, 0, 0, col('#d9d4c8'));
    G.vert(...A(b, 1, y1 - 0.12), 0, 1, 0, 0, 0, col('#d9d4c8'));
    G.vert(...A(a, 1, y1 - 0.12), 0, 1, 0, 0, 0, col('#d9d4c8'));
    G.i.push(o, o + 1, o + 2, o, o + 2, o + 1);
  }
}
