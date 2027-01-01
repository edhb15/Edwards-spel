// Palmera Bay International, west of town: a runway, a parallel taxiway, the apron with five gates
// and jet bridges, a terminal you can walk into (check-in, seats, a café and the departures board),
// the control tower, hangars and a small apron for light aircraft. Planes are in planes.js.
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { GB, col } from './geo.js';
import { AIRPORT, gridZ } from './city.js';
import { rng } from './util.js';
import { local } from './places.js';

// the layout (x grows to the east, towards town; z to the south)
export const AP = {
  rw: { x: -960, hw: 23, z0: -620, z1: 620 }, // runway centre line, half width, ends
  tw: { x: -872, hw: 11.5, z0: -612, z1: 612 }, // the parallel taxiway
  exits: [-600, -250, 250, 600], // runway <-> taxiway
  links: [-200, 200], // taxiway <-> apron
  apron: { x0: -845, x1: -700, z0: -270, z1: 270 },
  term: { x0: -700, x1: -648, z0: -100, z1: 100, h: 14 },
  gates: [-80, -40, 0, 40, 80], // a parked jet points east with its nose at noseX
  noseX: -728,
  laneX: -800, // the taxilane behind the gates
  ga: { x0: -862, x1: -792, z0: -480, z1: -320 }, // light aircraft
  hangars: [
    { x0: -792, x1: -736, z0: -398, z1: -336 },
    { x0: -792, x1: -736, z0: -472, z1: -410 },
  ],
  tower: { x: -742, z: 330 },
  radar: { x: -760, z: 430 },
};
const FENCE_X = AIRPORT.x1;
export const DESTINATIONS = ['Coral Key', 'San Lorenzo', 'Port Aurora', 'Isla Verde', 'New Halden', 'Bahía Azul', 'Cape Marlin', 'Santa Brisa', 'Lake Orin', 'Mirador', 'Puerto Sol', 'Northgate'];

export class Airport {
  constructor(city) {
    this.city = city;
    this.scene = city.scene;
    this.doors = [];
    this.lights = [];
    this.time = 0;
    city.onBuild = (r) => this.build(r);
    city.drawAirportMap = (g, rect, k) => this.drawMap(g, rect, k);
    city.onNav = (node, link, C) => this.nav(node, link, C);
  }

  // ------------------------------------------------------------------ ground
  // every patch of ground is exactly one surface: the paved rectangles cut the grass into cells, so
  // nothing lies on top of anything (no flicker far away)
  ground() {
    const A = AIRPORT, { rw, tw, apron, term, ga } = AP;
    const R = []; // [kind, x0, z0, x1, z1] (later ones win)
    R.push(['shoulder', rw.x - rw.hw - 6, rw.z0 - 60, rw.x + rw.hw + 6, rw.z1 + 60]);
    R.push(['rw', rw.x - rw.hw, rw.z0 - 60, rw.x + rw.hw, rw.z1 + 60]);
    R.push(['tw', tw.x - tw.hw, tw.z0, tw.x + tw.hw, tw.z1]);
    for (const e of AP.exits) R.push(['tw', rw.x + rw.hw, e - 11.5, tw.x - tw.hw, e + 11.5]);
    for (const l of AP.links) R.push(['tw', tw.x + tw.hw, l - 12, apron.x0, l + 12]);
    R.push(['apron', apron.x0, apron.z0, apron.x1, apron.z1]);
    R.push(['apron', ga.x0, ga.z0, ga.x1, ga.z1]);
    R.push(['apron', ga.x0, ga.z1, ga.x0 + 30, apron.z0]); // GA apron to the main apron
    R.push(['apron', AP.tower.x - 14, AP.tower.z - 12, AP.tower.x + 14, AP.tower.z + 12]);
    R.push(['apron', -720, 270, -700, 360]); // service road to the tower
    // landside: the road in, the forecourt, the kerb and the car parks
    R.push(['road', -640, -6, FENCE_X, 6]);
    R.push(['walk', -640, -9.5, FENCE_X, -6]);
    R.push(['walk', -640, 6, FENCE_X, 9.5]);
    R.push(['park', -626, -112, -602, -9.5]);
    R.push(['park', -626, 9.5, -602, 112]);
    R.push(['road', -640, -118, -626, 118]);
    R.push(['walk', -648, -118, -640, 118]);
    R.push(['walk', term.x0, term.z0, term.x1, term.z1]);
    R.push(['walk', -626, -118, -602, -112]);
    R.push(['walk', -626, 112, -602, 118]);
    R.push(['road', -700, 100, -640, 112]); // the service road round the ends of the terminal
    R.push(['road', -700, -112, -640, -100]);
    const xs = new Set([A.x0, A.x1]), zs = new Set([A.z0, A.z1]);
    for (const [, x0, z0, x1, z1] of R) {
      xs.add(Math.max(A.x0, Math.min(A.x1, x0))).add(Math.max(A.x0, Math.min(A.x1, x1)));
      zs.add(Math.max(A.z0, Math.min(A.z1, z0))).add(Math.max(A.z0, Math.min(A.z1, z1)));
    }
    const X = [...xs].sort((a, b) => a - b), Z = [...zs].sort((a, b) => a - b);
    const M = this.city.mats;
    const surf = {
      grass: { gb: new GB(true), mat: this.city.mats.land, us: 1 / 8 },
      shoulder: { gb: new GB(false), mat: this.mats.shoulder, us: 0.1 },
      rw: { gb: new GB(false), mat: this.mats.runway, us: 0.1 },
      tw: { gb: new GB(false), mat: M.asphalt, us: 0.1 },
      road: { gb: new GB(false), mat: M.asphalt, us: 0.1 },
      park: { gb: new GB(false), mat: M.asphalt, us: 0.1 },
      apron: { gb: new GB(false), mat: this.mats.apron, us: 1 / 24 },
      walk: { gb: new GB(false), mat: M.sidewalk, us: 0.25 },
    };
    const c = new THREE.Color();
    for (let i = 0; i < X.length - 1; i++)
      for (let j = 0; j < Z.length - 1; j++) {
        const x0 = X[i], x1 = X[i + 1], z0 = Z[j], z1 = Z[j + 1];
        if (x1 - x0 < 0.01 || z1 - z0 < 0.01) continue;
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        let kind = 'grass';
        for (const [k, a, b, cc, d] of R) if (mx > a && mx < cc && mz > b && mz < d) kind = k;
        const S = surf[kind];
        const y = kind === 'walk' ? 0.15 : 0;
        if (kind === 'grass') {
          // big grass cells are cut up so the colour can drift
          const n = Math.max(1, Math.ceil(Math.max(x1 - x0, z1 - z0) / 120));
          const sx = (x1 - x0) / n, sz = (z1 - z0) / n;
          for (let a = 0; a < n; a++)
            for (let b = 0; b < n; b++) {
              const ax = x0 + a * sx, az = z0 + b * sz;
              const h = Math.sin(ax * 0.011 + az * 0.006) * 0.5 + Math.sin(ax * 0.004 - az * 0.013) * 0.5;
              c.setRGB(0.53 + h * 0.05, 0.6 + h * 0.04, 0.36 + h * 0.03);
              S.gb.flat(ax, az, ax + sx, az + sz, -0.02, S.us, c);
            }
        } else S.gb.flat(x0, z0, x1, z1, y, S.us);
        if (kind === 'walk') {
          this.city.raise(x0, z0, x1, z1, 0.15);
          // kerbs where the walk meets something lower
          const lower = (px, pz) => !R.some(([k, a, b, cc, d]) => k === 'walk' && px > a && px < cc && pz > b && pz < d);
          if (lower(x0 - 0.2, mz)) S.gb.wall(x0, z0, x0, z1, 0, 0.15, 0, 0.25, 0.25);
          if (lower(x1 + 0.2, mz)) S.gb.wall(x1, z1, x1, z0, 0, 0.15, 0, 0.25, 0.25);
          if (lower(mx, z0 - 0.2)) S.gb.wall(x1, z0, x0, z0, 0, 0.15, 0, 0.25, 0.25);
          if (lower(mx, z1 + 0.2)) S.gb.wall(x0, z1, x1, z1, 0, 0.15, 0, 0.25, 0.25);
        }
      }
    for (const k in surf) {
      const S = surf[k];
      if (!S.gb.count) continue;
      const m = new THREE.Mesh(S.gb.geometry(), S.mat);
      m.receiveShadow = true;
      this.scene.add(m);
    }
    this.rects = R;
  }

  // ------------------------------------------------------------------ paint
  markings() {
    const g = new GB(true);
    const W = col('#f4f4ef'), Y = col('#f2c230'), y = 0.03;
    const box = (x0, z0, x1, z1, c) => g.flat(x0, z0, x1, z1, y, 1, c);
    const { rw, tw, apron } = AP;
    // runway: edges, centre line, thresholds, aiming points, touchdown zones and the numbers
    box(rw.x - rw.hw + 0.5, rw.z0, rw.x - rw.hw + 1.4, rw.z1, W);
    box(rw.x + rw.hw - 1.4, rw.z0, rw.x + rw.hw - 0.5, rw.z1, W);
    for (let z = rw.z0 + 90; z < rw.z1 - 90; z += 50) box(rw.x - 0.45, z, rw.x + 0.45, z + 30, W);
    for (const end of [-1, 1]) {
      const z0 = end < 0 ? rw.z0 : rw.z1; // the threshold
      const inward = -end; // into the runway
      for (let k = 0; k < 8; k++) {
        const off = 3 + k * 2.4;
        for (const s of [-1, 1]) {
          const x = rw.x + s * off;
          box(Math.min(x, x + s * 1.6), Math.min(z0 + inward * 6, z0 + inward * 36), Math.max(x, x + s * 1.6), Math.max(z0 + inward * 6, z0 + inward * 36), W);
        }
      }
      // white bar across the threshold
      box(rw.x - rw.hw + 1.5, Math.min(z0, z0 + inward * 2.5), rw.x + rw.hw - 1.5, Math.max(z0, z0 + inward * 2.5), W);
      // aiming point
      const za = z0 + inward * 300;
      for (const s of [-1, 1]) box(rw.x + s * 6, Math.min(za, za + inward * 45), rw.x + s * 15, Math.max(za, za + inward * 45), W);
      // touchdown zone bars
      for (const d of [150, 450]) {
        const zt = z0 + inward * d;
        for (const s of [-1, 1]) for (const o of [6, 9.5]) box(rw.x + s * o - 0.9, Math.min(zt, zt + inward * 22), rw.x + s * o + 0.9, Math.max(zt, zt + inward * 22), W);
      }
      // the runway number (heading/10): 36 at the south end (planes head north), 18 at the north end
      this.digits(g, end > 0 ? '36' : '18', rw.x, z0 + inward * 52, inward, W, y);
    }
    // taxiway centre lines (and into the exits and the apron)
    box(tw.x - 0.2, tw.z0 + 10, tw.x + 0.2, tw.z1 - 10, Y);
    box(tw.x - tw.hw + 0.4, tw.z0, tw.x - tw.hw + 0.7, tw.z1, Y);
    box(tw.x + tw.hw - 0.7, tw.z0, tw.x + tw.hw - 0.4, tw.z1, Y);
    for (const e of AP.exits) {
      box(rw.x + 2, e - 0.2, tw.x, e + 0.2, Y);
      // hold short of the runway: two solid and two dashed lines
      const hx = rw.x + rw.hw + 18;
      for (const o of [0, 0.6]) box(hx + o, e - 11, hx + o + 0.25, e + 11, Y);
      for (const o of [1.4, 2]) for (let z = e - 11; z < e + 11; z += 2) box(hx + o, z, hx + o + 0.25, z + 1.2, Y);
    }
    for (const l of AP.links) box(tw.x, l - 0.2, apron.x0 + 8, l + 0.2, Y);
    // the apron: taxilane, lead-in lines and stop bars at every gate, the edge of the apron
    box(AP.laneX - 0.2, apron.z0 + 8, AP.laneX + 0.2, apron.z1 - 8, Y);
    box(apron.x0 + 8, -200.2, AP.laneX, -199.8, Y);
    box(apron.x0 + 8, 199.8, AP.laneX, 200.2, Y);
    for (const gz of AP.gates) {
      box(AP.laneX, gz - 0.2, AP.noseX - 2, gz + 0.2, Y);
      box(AP.noseX - 0.4, gz - 2.5, AP.noseX + 0.4, gz + 2.5, Y);
      // the safety box round the stand (red)
      const R = col('#c8372d');
      box(AP.laneX + 22, gz - 19.5, AP.term.x0 - 1, gz - 19.2, R);
      box(AP.laneX + 22, gz + 19.2, AP.term.x0 - 1, gz + 19.5, R);
    }
    // light aircraft parking: a T for each plane
    for (let k = 0; k < 3; k++) {
      const z = AP.ga.z0 + 30 + k * 45;
      box(AP.ga.x0 + 22, z - 0.15, AP.ga.x0 + 38, z + 0.15, Y);
      box(AP.ga.x0 + 37.7, z - 4, AP.ga.x0 + 38, z + 4, Y);
    }
    // car parks: bays
    for (const s of [-1, 1])
      for (let z = 14; z < 110; z += 3) {
        const zz = s * z;
        box(-626, zz - 0.06, -620.5, zz + 0.06, W);
        box(-607.5, zz - 0.06, -602, zz + 0.06, W);
      }
    // road in: centre line
    for (let x = -636; x < FENCE_X; x += 6) box(x, -0.1, x + 3, 0.1, W);
    const m = new THREE.Mesh(g.geometry(), this.city.mats.marking);
    m.receiveShadow = true;
    this.scene.add(m);
  }
  // painted numbers, 18 m tall, made of strokes (seen from a plane on the approach)
  digits(g, text, cx, cz, inward, c, y) {
    const SEG = {
      0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afedcg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg',
    };
    const H = 18, Wd = 8, t = 1.6, gap = 3;
    const total = text.length * Wd + (text.length - 1) * gap;
    // seen from the approach: "right" on the ground is -x when you look north (inward -1)
    const right = inward < 0 ? 1 : -1;
    [...text].forEach((ch, k) => {
      const ox = -total / 2 + k * (Wd + gap); // from the left edge, as the pilot sees it
      const P = (u, v) => [cx + right * (ox + u), cz + inward * (H - v)]; // u across, v up the digit
      const seg = (u0, v0, u1, v1) => {
        const [ax, az] = P(u0, v0), [bx, bz] = P(u1, v1);
        g.flat(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), y, 1, c);
      };
      const s = SEG[ch];
      if (s.includes('a')) seg(0, H - t, Wd, H);
      if (s.includes('b')) seg(Wd - t, H / 2, Wd, H);
      if (s.includes('c')) seg(Wd - t, 0, Wd, H / 2);
      if (s.includes('d')) seg(0, 0, Wd, t);
      if (s.includes('e')) seg(0, 0, t, H / 2);
      if (s.includes('f')) seg(0, H / 2, t, H);
      if (s.includes('g')) seg(0, H / 2 - t / 2, Wd, H / 2 + t / 2);
    });
  }

  // ------------------------------------------------------------------ lights along the runway
  runwayLights() {
    const geo = new THREE.CylinderGeometry(0.16, 0.2, 0.35, 6).translate(0, 0.17, 0);
    const kinds = { white: [], green: [], red: [], blue: [], amber: [] };
    const { rw, tw } = AP;
    for (let z = rw.z0; z <= rw.z1 + 0.1; z += 60) for (const s of [-1, 1]) kinds.white.push([rw.x + s * (rw.hw + 1), z]);
    for (const end of [rw.z0, rw.z1])
      for (let k = -8; k <= 8; k++) {
        if (Math.abs(k) < 1) continue;
        kinds.green.push([rw.x + k * 2.6, end + Math.sign(end) * 1.5]);
        kinds.red.push([rw.x + k * 2.6, end + Math.sign(end) * 4]);
      }
    // approach lights south of the runway (the planes come in from there)
    for (let d = 90; d <= 540; d += 30)
      for (let k = -2; k <= 2; k++) kinds.white.push([rw.x + k * 1.6 * (d % 150 === 0 ? 3 : 1), rw.z1 + d]);
    for (let z = tw.z0; z <= tw.z1; z += 40) for (const s of [-1, 1]) kinds.blue.push([tw.x + s * (tw.hw + 0.8), z]);
    for (const e of AP.exits) for (let k = -10; k <= 10; k += 2.5) kinds.amber.push([rw.x + rw.hw + 18.5, e + k]);
    const colors = { white: 0xfff4dc, green: 0x40ff70, red: 0xff3030, blue: 0x4a7dff, amber: 0xffb020 };
    const m4 = new THREE.Matrix4();
    for (const k in kinds) {
      const list = kinds[k];
      const mat = new THREE.MeshBasicMaterial({ color: colors[k], toneMapped: false });
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, z], i) => im.setMatrixAt(i, m4.makeTranslation(x, 0, z)));
      im.computeBoundingSphere();
      im.userData.base = new THREE.Color(colors[k]);
      this.scene.add(im);
      this.lights.push(im);
    }
  }

  // ------------------------------------------------------------------ the terminal
  terminal(r) {
    const C = this.city, { x0, x1, z0, z1, h } = AP.term;
    const glass = C.fac.glass[3];
    const gl = C.bucket(glass);
    const tw = 1 / glass.userData.texW, th = 1 / glass.userData.texH;
    const doorsE = [-50, 0, 50], doorsW = [-60, 0, 60], DW = 4, DH = 4.2;
    const holes = (list, from, flip) => list.map((z) => {
      const a = flip ? from - z : z - from;
      return [a - DW, a + DW, 0, DH];
    });
    // glass on both sides of the long walls (the inside faces are pushed in a little)
    gl.wallHoles(x1, z1, x1, z0, 0.15, h, holes(doorsE, z1, true), 0, tw, th, 0.2);
    gl.wallHoles(x1 - 0.35, z0, x1 - 0.35, z1, 0.15, h, holes(doorsE, z0, false), 0, tw, th, 0.2);
    gl.wallHoles(x0, z0, x0, z1, 0.15, h, holes(doorsW, z0, false), 0, tw, th, 0.2);
    gl.wallHoles(x0 + 0.35, z1, x0 + 0.35, z0, 0.15, h, holes(doorsW, z1, true), 0, tw, th, 0.2);
    // the ends: concrete outside, white inside
    const conc = C.fac.office[2];
    const cb = C.bucket(conc);
    cb.wall(x0, z1, x1, z1, 0.15, h, 0, 1 / conc.userData.texW, 1 / conc.userData.texH, 0);
    cb.wall(x1, z0, x0, z0, 0.15, h, 0, 1 / conc.userData.texW, 1 / conc.userData.texH, 0);
    const white = col('#efede6'), frame = col('#9aa3a8'), dark = col('#3b4248');
    C.at(x1, 0);
    const t = C.trim;
    t.wall(x0, z0 + 0.3, x1, z0 + 0.3, 0.15, h, 0, 0.5, 0.5, 0, white);
    t.wall(x1, z1 - 0.3, x0, z1 - 0.3, 0.15, h, 0, 0.5, 0.5, 0, white);
    // door frames and the sliding doors' tracks
    for (const z of doorsE) t.box(x1 - 0.5, DH, z - DW - 0.3, x1 + 0.2, DH + 0.5, z + DW + 0.3, frame);
    for (const z of doorsW) t.box(x0 - 0.2, DH, z - DW - 0.3, x0 + 0.5, DH + 0.5, z + DW + 0.3, frame);
    // mullions every 3.2 m outside
    for (let z = z0 + 3.2; z < z1 - 1; z += 3.2) {
      if (!doorsE.some((d) => Math.abs(z - d) < DW + 0.3)) t.box(x1, 0.15, z - 0.08, x1 + 0.12, h, z + 0.08, frame);
      if (!doorsW.some((d) => Math.abs(z - d) < DW + 0.3)) t.box(x0 - 0.12, 0.15, z - 0.08, x0, h, z + 0.08, frame);
    }
    // the floor (polished stone) and the ceiling
    const floor = new GB(false);
    floor.flat(x0, z0, x1, z1, 0.16, 1 / 3.2);
    const fm = new THREE.Mesh(floor.geometry(), this.mats.floor);
    fm.receiveShadow = true;
    this.scene.add(fm);
    t.flat(x0, z0, x1, z1, h - 0.05, 1, col('#f4f2ec'), true);
    // a big flat roof that reaches out over the kerb on slim columns
    const roofX1 = -636;
    t.box(x0 - 3, h, z0 - 3, roofX1, h + 0.9, z1 + 3, col('#e8e6e0'), 0.5, { bottom: true });
    C.bucket(C.mats.roof).flat(x0 - 2.5, z0 - 2.5, roofX1 - 0.5, z1 + 2.5, h + 1.02, 0.25); // a step up from the slab, or it flickers from afar
    for (let z = z0 + 10; z < z1; z += 20) {
      t.cyl(roofX1 + 1, 0.15, z, 0.35, 0.35, h - 0.15, col('#e3e1da'), 10);
      C.addCircle(roofX1 + 1, z, 0.4, h);
    }
    // the name along the front of the roof
    this.sign('PALMERA BAY INTERNATIONAL', roofX1 - 1, h + 2.3, 0, 62, 2.8, '#ffffff', 'rgba(0,0,0,0)', 'E', true);
    // columns inside
    for (const x of [-661, -687])
      for (let z = z0 + 12.5; z < z1 - 5; z += 25) {
        t.box(x - 0.45, 0.15, z - 0.45, x + 0.45, h, z + 0.45, white);
        C.addBox(x - 0.45, z - 0.45, x + 0.45, z + 0.45, h);
      }
    // lights in the ceiling
    for (let x = x0 + 6; x < x1 - 4; x += 8) C.neonTubes.box(x - 0.3, h - 0.12, z0 + 6, x + 0.3, h - 0.06, z1 - 6, col('#fff7e6'));
    // check-in: three islands of desks with the airlines' colours behind them
    const airline = ['#0f8f8a', '#e0603a', '#1f5fb8'];
    [[-72, -40], [-16, 16], [40, 72]].forEach(([za, zb], k) => {
      const xa = -673, xb = -666;
      t.box(xa, 0.15, za, xa + 0.6, 3.2, zb, white);
      t.box(xa + 0.02, 2.3, za + 0.5, xa + 0.62, 3.0, zb - 0.5, col(airline[k]));
      t.box(xb - 1.1, 0.15, za, xb, 1.1, zb, col('#cfc9bd'));
      t.box(xb - 1.15, 1.1, za, xb + 0.05, 1.16, zb, col('#6b5a48'));
      t.box(xa + 0.6, 0.15, za, xb - 1.1, 0.5, zb, dark); // the luggage belt
      for (let z = za + 3; z < zb - 1; z += 4) t.box(xb - 0.6, 1.16, z - 0.25, xb - 0.2, 1.5, z + 0.25, col('#2b2f33')); // screens
      C.addBox(xa, za, xb, zb, 3.2);
      this.sign(['PALMERA AIR', 'CORAL AIRWAYS', 'BLUEWAVE'][k], xa + 0.64, 3.6, (za + zb) / 2, 18, 1.6, '#ffffff', airline[k], 'E');
    });
    // rows of seats by the windows on the airside
    const seat = col('#2d5b8a'), leg = col('#8d9499');
    for (const [za, zb] of [[-92, -66], [-54, -6], [6, 54], [66, 92]]) {
      const x = -693;
      t.box(x - 0.05, 0.15, za, x + 0.05, 0.45, zb, leg);
      let n = 0;
      for (let z = za + 0.4; z < zb - 0.3; z += 0.62, n++)
        for (const s of [-1, 1]) {
          const sx = x + s * 0.3;
          t.box(sx - 0.25, 0.44, z, sx + 0.25, 0.52, z + 0.54, seat);
          t.box(s < 0 ? sx - 0.28 : sx + 0.2, 0.52, z, s < 0 ? sx - 0.2 : sx + 0.28, 1.05, z + 0.54, seat);
          // (people keep a seat free between them)
          if (n % 3 === 1) C.benches.push({ x: sx + s * 0.02, z: z + 0.27, y: 0.15, rot: s < 0 ? Math.PI / 2 : -Math.PI / 2, h: 0.37 });
        }
      C.addBox(x - 0.6, za, x + 0.6, zb, 0.9);
    }
    // a café at the north end and duty free at the south end
    t.box(-690, 0.15, z0 + 1, -670, 1.1, z0 + 6, col('#7a5236'));
    t.box(-690, 1.1, z0 + 1, -670, 1.16, z0 + 6, col('#e9e2d4'));
    t.box(-690, 0.15, z0 + 0.35, -670, 3.2, z0 + 0.6, col('#3b2a1e'));
    C.addBox(-690, z0 + 1, -670, z0 + 6, 1.2);
    this.sign('CAFÉ BRISA', -680, 4.2, z0 + 0.62, 12, 1.8, '#fff3d6', '#5a3a24', 'S');
    t.box(-692, 0.15, z1 - 7, -668, 2.4, z1 - 5.5, col('#d8d2c6'));
    for (let x = -691; x < -669; x += 2.2) t.box(x, 0.6, z1 - 7.2, x + 1.8, 2.2, z1 - 7, col(['#c03a4a', '#2a6fb0', '#e2a73a', '#3c9a6a'][Math.floor(((x + 691) / 2.2) % 4)]));
    C.addBox(-692, z1 - 7, -668, z1 - 5.5, 2.4);
    this.sign('DUTY FREE', -680, 4.2, z1 - 0.62, 12, 1.8, '#ffffff', '#1d2a44', 'N');
    // the departures board on a stand facing the entrance
    t.box(-656.2, 0.15, -4, -655.8, 3.4, 4, dark);
    C.addBox(-656.4, -4.2, -655.6, 4.2, 3.4);
    this.board = this.boardMesh(-655.75, 5.2, 0);
    // collisions: the walls, with gaps for the doors
    const wallBoxes = (x, list) => {
      let z = z0;
      for (const d of list) {
        C.addBox(x - 0.25, z, x + 0.25, d - DW, h);
        C.addBox(x - 0.25, d - DW, x + 0.25, d + DW, h, DH);
        z = d + DW;
      }
      C.addBox(x - 0.25, z, x + 0.25, z1, h);
    };
    wallBoxes(x1 - 0.15, doorsE);
    wallBoxes(x0 + 0.15, doorsW);
    C.addBox(x0, z0 - 0.25, x1, z0 + 0.35, h);
    C.addBox(x0, z1 - 0.35, x1, z1 + 0.25, h);
    C.addBox(x0 - 3, z0 - 3, roofX1, z1 + 3, h + 0.9, h - 0.1); // the roof (keeps the camera inside)
    C.footprints.push([x0, z0, x1, z1, h]);
    // sliding glass doors
    for (const z of doorsE) this.doors.push({ x: x1 - 0.18, z, open: 0 });
    for (const z of doorsW) this.doors.push({ x: x0 + 0.18, z, open: 0 });
    const dg = new THREE.BoxGeometry(0.08, DH - 0.2, DW).translate(0, (DH - 0.2) / 2 + 0.15, 0);
    this.doorMesh = new THREE.InstancedMesh(dg, this.mats.doorGlass, this.doors.length * 2);
    this.doorMesh.frustumCulled = false;
    this.scene.add(this.doorMesh);
    this.placeDoors();
  }
  placeDoors() {
    const m4 = new THREE.Matrix4();
    this.doors.forEach((d, k) => {
      for (const s of [-1, 1]) {
        const z = d.z + s * (2 + d.open * 3.7);
        this.doorMesh.setMatrixAt(k * 2 + (s > 0 ? 1 : 0), m4.makeTranslation(d.x, 0, z));
      }
    });
    this.doorMesh.instanceMatrix.needsUpdate = true;
  }

  // a flat sign with text (two-sided when told)
  sign(text, x, y, z, w, h, fg, bg, face, glow = false) {
    const c = T.canvas(1024, Math.round((1024 * h) / w / 4) * 4 || 64);
    const g = c.getContext('2d');
    if (bg !== 'rgba(0,0,0,0)') {
      g.fillStyle = bg;
      g.fillRect(0, 0, c.width, c.height);
    }
    g.fillStyle = fg;
    g.font = `700 ${Math.round(c.height * 0.62)}px 'Helvetica Neue', Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(local(text), c.width / 2, c.height / 2 + c.height * 0.03, c.width * 0.94);
    const tex = T.tex(c, { repeat: false });
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: bg === 'rgba(0,0,0,0)', alphaTest: 0.05, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow ? 0.35 : 0.15 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = { E: Math.PI / 2, W: -Math.PI / 2, N: Math.PI, S: 0 }[face];
    this.scene.add(m);
    if (glow) this.glowSigns = (this.glowSigns || []).concat(mat);
    return m;
  }
  // the departures board: redrawn by planes.js when the schedule changes
  boardMesh(x, y, z) {
    const c = T.canvas(1024, 512);
    const tex = T.tex(c, { repeat: false, dynamic: true });
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const geo = new THREE.PlaneGeometry(8, 4);
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(s > 0 ? x + 0.07 : x - 0.57, y, z);
      m.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.scene.add(m);
    }
    this.city.trim.box(x - 0.55, y - 2.15, z - 4.15, x + 0.05, y + 2.15, z + 4.15, col('#1b1e22'));
    const board = { c, tex };
    this.drawBoard(board, []);
    return board;
  }
  drawBoard(board, rows) {
    const g = board.c.getContext('2d');
    g.fillStyle = '#0b0e14';
    g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#ffd23a';
    g.font = "700 44px 'Helvetica Neue', Arial, sans-serif";
    g.textBaseline = 'middle';
    g.fillText('✈  DEPARTURES', 28, 44);
    g.font = "600 24px 'Helvetica Neue', Arial, sans-serif";
    g.fillStyle = '#8aa0b8';
    const cols = [28, 170, 330, 640, 760];
    ['TIME', 'FLIGHT', 'DESTINATION', 'GATE', 'STATUS'].forEach((t, k) => g.fillText(t, cols[k], 100));
    g.font = "600 30px 'Courier New', monospace";
    rows.slice(0, 8).forEach((row, i) => {
      const yy = 146 + i * 46;
      g.fillStyle = i % 2 ? '#10151d' : '#0d1219';
      g.fillRect(16, yy - 22, 992, 44);
      g.fillStyle = '#f2f2f2';
      g.fillText(row.time, cols[0], yy);
      g.fillText(row.flight, cols[1], yy);
      g.fillText(row.dest.toUpperCase(), cols[2], yy, 290);
      g.fillText(row.gate, cols[3], yy);
      g.fillStyle = row.status === 'BOARDING' ? '#4dff88' : row.status === 'DEPARTED' ? '#8aa0b8' : row.status === 'TAXIING' ? '#ffd23a' : '#f2f2f2';
      g.fillText(row.status, cols[4], yy, 240);
    });
    board.tex.needsUpdate = true;
  }

  // ------------------------------------------------------------------ the rest
  jetBridges() {
    const C = this.city, t = () => C.trim;
    for (const z of AP.gates) {
      C.at(-710, z);
      // (passengers board on the left: a jet facing east has its doors on the north side)
      const x0 = AP.term.x0, xe = AP.noseX - 5;
      // the tunnel with a strip of windows, the cab that meets the door, the legs and their wheels
      t().box(xe, 3.6, z - 5.7, x0, 6.3, z - 2.7, col('#a7adb1'));
      t().box(xe, 4.6, z - 5.74, x0, 5.4, z - 5.7, col('#3a4a56'));
      t().box(xe, 4.6, z - 2.7, x0, 5.4, z - 2.66, col('#3a4a56'));
      t().box(xe - 2.6, 3.4, z - 6.2, xe + 0.4, 6.6, z - 2.3, col('#c3c8cb'));
      t().box(xe - 2.4, 3.6, z - 2.35, xe + 0.2, 6.3, z - 1.95, col('#2a2f33'));
      for (const lz of [z - 5.2, z - 3.2]) {
        t().cyl(xe + 3, 0, lz, 0.22, 0.22, 3.6, col('#6d7377'), 8);
        C.addCircle(xe + 3, lz, 0.3, 3.5);
      }
      t().box(xe + 2.1, 0, z - 5.8, xe + 3.9, 0.7, z - 2.6, col('#3c4146'));
      // ground equipment: a baggage tug with two carts, and a fuel truck at every other gate
      const r = rng(Math.round(z * 7 + 900));
      const gx = AP.noseX - 16, gz = z + 13;
      t().box(gx - 1, 0.3, gz - 0.7, gx + 1.4, 1.3, gz + 0.7, col('#f0c22a'));
      for (let k = 0; k < 2; k++) {
        const cx = gx - 4.2 - k * 3.6;
        t().box(cx - 1.4, 0.4, gz - 0.8, cx + 1.4, 0.55, gz + 0.8, col('#5d6266'));
        for (let n = 0; n < (r() < 0.5 ? 3 : 2); n++) t().box(cx - 1.2 + n * 0.85, 0.55, gz - 0.6 + r() * 0.2, cx - 0.5 + n * 0.85, 1.0 + r() * 0.3, gz + 0.5, col(['#2b4d7a', '#7a2b2b', '#2b2b2b', '#3e6b45'][r.int(0, 3)]));
      }
      C.addBox(gx - 12.5, gz - 1, gx + 1.6, gz + 1, 1.4);
      if (Math.round(z / 40) % 2 === 0) {
        const fx = AP.noseX - 24, fz = z - 10;
        t().box(fx - 4, 0.4, fz - 1.2, fx + 4, 2.8, fz + 1.2, col('#f4f4f0'));
        t().box(fx + 4, 0.4, fz - 1.2, fx + 6.2, 2.6, fz + 1.2, col('#d63a2a'));
        t().box(fx - 4, 0.0, fz - 1.1, fx + 6.2, 0.45, fz + 1.1, col('#2b2b2b'));
        C.addBox(fx - 4, fz - 1.2, fx + 6.2, fz + 1.2, 2.8);
      }
      // cones
      for (const k of [-1, 1]) t().cyl(AP.noseX - 30, 0, z + k * 14, 0.22, 0.03, 0.7, col('#ff6a1a'), 6);
    }
  }

  tower() {
    const C = this.city, { x, z } = AP.tower;
    C.at(x, z);
    const t = C.trim, conc = col('#dcd7cd');
    t.box(x - 12, 0, z - 8, x + 12, 6, z + 8, col('#cfcac0'));
    t.box(x - 12.1, 2.2, z - 8.1, x + 12.1, 4.2, z + 8.1, col('#3a4a56'));
    t.cyl(x, 6, z, 3.4, 2.9, 32, conc, 14);
    t.cyl(x, 38, z, 2.9, 6.6, 2.2, conc, 12);
    t.cyl(x, 40.2, z, 6.6, 7.4, 4.4, col('#24394a'), 12);
    t.cyl(x, 44.6, z, 7.6, 7.6, 0.8, col('#eeeeea'), 12);
    t.cyl(x, 45.4, z, 2.5, 2.0, 1.6, conc, 10);
    C.metal.cyl(x, 47, z, 0.12, 0.08, 7, col('#d23030'), 6);
    C.neonTubes.ball(x, 54.2, z, 0.35, 0.35, 0.35, col('#ff2a2a'));
    C.addBox(x - 12, z - 8, x + 12, z + 8, 6);
    C.addBox(x - 3.2, z - 3.2, x + 3.2, z + 3.2, 46);
    C.addBox(x - 7.4, z - 7.4, x + 7.4, z + 7.4, 45.4, 38);
    C.footprints.push([x - 12, z - 8, x + 12, z + 8, 46]);
    this.beacons = [[x, 54.2, z]];
    // a radar antenna that turns
    const { x: rx, z: rz } = AP.radar;
    C.at(rx, rz);
    C.metal.cyl(rx, 0, rz, 1.4, 0.7, 14, col('#c9ccce'), 8);
    C.addCircle(rx, rz, 1.5, 14);
    const g = new GB(true);
    g.box(-4.5, 0.4, -0.25, 4.5, 2.4, 0.25, col('#e9ebec'));
    g.box(-0.3, 0, -0.3, 0.3, 0.6, 0.3, col('#7d8285'));
    this.radar = new THREE.Mesh(g.geometry(), C.mats.metal);
    this.radar.position.set(rx, 14, rz);
    this.radar.castShadow = true;
    this.scene.add(this.radar);
  }

  hangars() {
    const C = this.city;
    for (const H of AP.hangars) {
      const { x0, x1, z0, z1 } = H, h = 12;
      C.at((x0 + x1) / 2, (z0 + z1) / 2);
      const mat = C.fac.shed[0];
      C.prism(x0, z0, x1, z1, 0, h, mat, { skip: ['W'] });
      const t = C.trim;
      // the arched roof: half a cylinder along x, a little flattened
      const R = (z1 - z0) / 2;
      const arch = new THREE.CylinderGeometry(R, R, x1 - x0 + 1, 18, 1, true, -Math.PI / 2, Math.PI);
      arch.rotateZ(Math.PI / 2);
      arch.rotateX(-Math.PI / 2);
      t.addGeometry(arch, new THREE.Matrix4().makeScale(1, 0.42, 1).setPosition((x0 + x1) / 2, h, (z0 + z1) / 2), col('#b9bec1'));
      const end = new THREE.CircleGeometry(R, 18, 0, Math.PI);
      for (const [ex, ry] of [[x0 - 0.02, -Math.PI / 2], [x1 + 0.02, Math.PI / 2]])
        t.addGeometry(end, new THREE.Matrix4().makeRotationY(ry).premultiply(new THREE.Matrix4().makeScale(1, 0.42, 1)).setPosition(ex, h, (z0 + z1) / 2), col('#aab0b4'));
      // the big doors on the apron side: panels with ribs, one end standing a little open
      const door = col('#9ba3a8'), rib = col('#7f878c');
      const n = 6, pw = (z1 - z0 - 2) / n;
      for (let k = 0; k < n; k++) {
        const za = z0 + 1 + k * pw + (k === n - 1 ? 3 : 0), zb = za + pw - 0.1;
        const xo = k === n - 1 ? -0.5 : 0;
        t.box(x0 - 0.4 + xo, 0, za, x0 + xo, h - 0.5, zb, door);
        for (let y = 1; y < h - 1; y += 1.5) t.box(x0 - 0.45 + xo, y, za, x0 - 0.38 + xo, y + 0.12, zb, rib);
      }
      t.box(x0 - 0.2, 0, z1 - pw - 1, x0 + 2, h - 0.4, z1 - 1 + 0.01, col('#202326')); // the dark gap inside
      t.box(x0 - 0.6, h - 0.5, z0, x0 + 0.2, h, z1, col('#6d7377'));
      C.addBox(x0 - 0.6, z0, x1, z1, h + R * 0.42);
      C.footprints.push([x0, z0, x1, z1, h + 4]);
      this.sign(H === AP.hangars[0] ? 'HANGAR 1' : 'HANGAR 2', x0 - 0.7, h + 2.2, (z0 + z1) / 2, 14, 2.2, '#ffffff', '#1d3c5c', 'W');
    }
  }

  fence() {
    const A = AIRPORT, C = this.city;
    const H = 2.6, step = 4;
    const runs = [
      [A.x1, A.z0, A.x1, -9.5],
      [A.x1, 9.5, A.x1, A.z1],
      [A.x0, A.z0, A.x1, A.z0],
      [A.x0, A.z1, A.x1, A.z1],
      [A.x0, A.z0, A.x0, A.z1],
    ];
    const net = new GB(false);
    const post = col('#8e9396');
    for (const [ax, az, bx, bz] of runs) {
      const len = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / len, uz = (bz - az) / len;
      for (let d = 0; d <= len; d += step) {
        const x = ax + ux * d, z = az + uz * d;
        C.at(x, z);
        C.metal.box(x - 0.05, 0, z - 0.05, x + 0.05, H + 0.35, z + 0.05, post);
      }
      // the mesh, seen from both sides
      net.wall(ax, az, bx, bz, 0, H, 0, 1 / 1.2, 1 / 1.2, 0);
      net.wall(bx, bz, ax, az, 0, H, 0, 1 / 1.2, 1 / 1.2, 0);
      const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
      C.addBox(x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1, H);
    }
    const m = new THREE.Mesh(net.geometry(), this.mats.chain);
    this.scene.add(m);
    // the gate: two posts and a sign over the road in
    C.at(A.x1, 0);
    for (const s of [-1, 1]) C.metal.box(A.x1 - 0.3, 0, s * 9.5 - 0.3, A.x1 + 0.3, 6.5, s * 9.5 + 0.3, col('#5d6266'));
    C.metal.box(A.x1 - 0.25, 5.6, -9.8, A.x1 + 0.25, 6.4, 9.8, col('#1d3c5c'));
    this.sign('✈  AIRPORT', A.x1 + 0.27, 6, 0, 12, 0.8, '#ffffff', '#1d3c5c', 'E');
  }

  carPark() {
    const C = this.city;
    for (const s of [-1, 1])
      for (let z = 15.5; z < 108; z += 3) {
        C.parking.push({ x: -623.3, z: s * z, rot: Math.PI / 2 });
        C.parking.push({ x: -604.7, z: s * z, rot: -Math.PI / 2 });
      }
    // lights in the car parks and along the kerb
    for (const s of [-1, 1])
      for (let z = 20; z < 110; z += 26) {
        C.at(-614, s * z);
        C.lamp(-614, 0, s * z, 0);
      }
    for (let z = -110; z <= 110; z += 22) {
      C.at(-641, z);
      C.lamp(-641.2, 0.15, z, 0);
    }
    // palms along the road in and by the kerb
    const r = rng(404);
    for (let x = -632; x < FENCE_X - 2; x += 9) for (const s of [-1, 1]) C.palm(x, 0.15, s * 8.4, r);
    for (let z = -99; z <= 99; z += 22) C.palm(-641.6, 0.15, z, r);
    // apron floodlights: tall masts
    for (const z of [-250, -120, 120, 250]) {
      const x = -842;
      C.at(x, z);
      C.metal.cyl(x, 0, z, 0.35, 0.2, 22, col('#9ca2a6'), 8);
      C.metal.box(x - 0.4, 21.5, z - 2, x + 0.6, 23, z + 2, col('#5d6266'));
      C.neonTubes.box(x + 0.6, 21.7, z - 1.8, x + 0.65, 22.8, z + 1.8, col('#fff4dc'));
      C.addCircle(x, z, 0.4, 22);
    }
    // fuel farm behind the car park
    for (const [x, z] of [[-620, 150], [-620, 172], [-642, 150], [-642, 172]]) {
      C.at(x, z);
      C.trim.cyl(x, 0, z, 8, 8, 9, col('#eceae4'), 16);
      C.trim.cyl(x, 9, z, 8, 2, 1.4, col('#d8d6d0'), 16);
      C.addCircle(x, z, 8.1, 10);
      C.footprints.push([x - 8, z - 8, x + 8, z + 8, 10]);
    }
    // a windsock by the runway
    C.at(-916, -330);
    C.metal.cyl(-916, 0, -330, 0.08, 0.06, 6, col('#d0d0d0'), 6);
    const sock = new THREE.CylinderGeometry(0.25, 0.55, 3.2, 10, 1, true).rotateZ(Math.PI / 2);
    C.trim.addGeometry(sock, new THREE.Matrix4().makeTranslation(-916 + 1.7, 5.8, -330), col('#ff6a1a'));
  }

  // ------------------------------------------------------------------ build, map, people
  makeMaterials() {
    const C = this.city;
    const conc = T.concrete(4, 37, 1.05);
    const a = C.mats.asphalt;
    this.mats = {
      apron: new THREE.MeshStandardMaterial({ map: conc.map, normalMap: conc.normal, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.88, color: 0xe6e3dc }),
      runway: new THREE.MeshStandardMaterial({ map: a.map, normalMap: a.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.95, color: 0x8a8a8a }),
      shoulder: new THREE.MeshStandardMaterial({ map: a.map, roughness: 0.97, color: 0xb7b2a6 }),
      floor: new THREE.MeshStandardMaterial({ map: T.terrazzo(71).map, roughness: 0.48, color: 0xf0ede6, envMapIntensity: 0.6 }),
      doorGlass: new THREE.MeshStandardMaterial({ color: 0x7fa4b8, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.35, depthWrite: false }),
      chain: this.chainLink(),
    };
  }
  chainLink() {
    const c = T.canvas(64, 64);
    const g = c.getContext('2d');
    g.strokeStyle = 'rgba(190,196,200,1)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(64, 64);
    g.moveTo(64, 0);
    g.lineTo(0, 64);
    g.stroke();
    const t = T.tex(c);
    return new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 });
  }

  async build(r) {
    this.makeMaterials();
    this.ground();
    this.markings();
    this.runwayLights();
    this.terminal(r);
    this.jetBridges();
    this.tower();
    this.hangars();
    this.fence();
    this.carPark();
  }

  update(dt, night) {
    this.time += dt;
    if (this.radar) this.radar.rotation.y += dt * 1.6;
    for (const im of this.lights) im.material.color.copy(im.userData.base).multiplyScalar(0.35 + night * 0.65);
    for (const m of this.glowSigns || []) m.emissiveIntensity = 0.2 + night * 0.9;
  }
  // sliding doors open for whoever walks up (you, or anyone in the list)
  doorsUpdate(dt, walkers) {
    let moved = false;
    for (const d of this.doors) {
      let want = 0;
      for (const w of walkers) if (w && Math.abs(w.x - d.x) < 4 && Math.abs(w.z - d.z) < 5.5) want = 1;
      const o = d.open + Math.sign(want - d.open) * Math.min(Math.abs(want - d.open), dt * 2.2);
      if (o !== d.open) {
        d.open = o;
        moved = true;
      }
    }
    if (moved) this.placeDoors();
  }

  drawMap(g, rect) {
    const { rw, tw, apron, term, ga } = AP;
    g.fillStyle = '#8f9a6c';
    rect(AIRPORT.x0, AIRPORT.z0, AIRPORT.x1, AIRPORT.z1);
    g.fillStyle = '#4a4e55';
    for (const [k, x0, z0, x1, z1] of this.rects || []) {
      g.fillStyle = k === 'apron' ? '#a9aaa6' : k === 'walk' ? '#9a968e' : k === 'shoulder' ? '#8d8a80' : '#4a4e55';
      rect(x0, z0, x1, z1);
    }
    g.fillStyle = '#2f3238';
    rect(rw.x - rw.hw, rw.z0, rw.x + rw.hw, rw.z1);
    g.fillStyle = '#ffffff';
    for (let z = rw.z0 + 30; z < rw.z1 - 30; z += 50) rect(rw.x - 1, z, rw.x + 1, z + 28);
    g.fillStyle = '#f2c230';
    rect(tw.x - 0.8, tw.z0, tw.x + 0.8, tw.z1);
    g.fillStyle = '#c9c4ba';
    rect(term.x0, term.z0, term.x1, term.z1);
    void apron;
    void ga;
  }

  // walkers: from the end of town along the road in to the terminal, and around inside
  nav(node, link, C) {
    const j0 = Math.round(gridZ(0)); // the airport road is the street at z = 0
    const a = C(-1, j0 - 1).sw, b = C(-1, j0).nw;
    const chainN = [], chainS = [];
    for (let x = -592; x >= -636; x -= 11) {
      chainN.push(node(x, -7.8));
      chainS.push(node(x, 7.8));
    }
    link(a, chainN[0]);
    link(b, chainS[0]);
    for (let k = 0; k < chainN.length - 1; k++) {
      link(chainN[k], chainN[k + 1]);
      link(chainS[k], chainS[k + 1]);
    }
    // along the kerb
    const kerb = [];
    for (let z = -100; z <= 100; z += 25) kerb.push(node(-644, z === 0 ? -7.8 : z));
    kerb.splice(4, 0, node(-644, 7.8));
    kerb.sort((p, q) => p.z - q.z);
    for (let k = 0; k < kerb.length - 1; k++) link(kerb[k], kerb[k + 1]);
    link(chainN[chainN.length - 1], kerb.find((n) => n.z === -7.8));
    link(chainS[chainS.length - 1], kerb.find((n) => n.z === 7.8));
    // through the doors into the hall
    const hall = {};
    const H = (x, z) => hall[x + ',' + z] || (hall[x + ',' + z] = node(x, z));
    const xs = [-652, -662.5, -678, -684], zs = [-75, -50, -25, 0, 25, 50, 75];
    const islands = [[-72, -40], [-16, 16], [40, 72]];
    for (const x of xs) for (let k = 0; k < zs.length - 1; k++) link(H(x, zs[k]), H(x, zs[k + 1]));
    for (const z of zs)
      for (let k = 0; k < xs.length - 1; k++) {
        // (not through the check-in desks)
        if (xs[k] === -662.5 && islands.some(([a, b]) => z > a - 1 && z < b + 1)) continue;
        link(H(xs[k], z), H(xs[k + 1], z));
      }
    for (const z of [-50, 0, 50]) {
      const k = kerb.reduce((best, n) => (Math.abs(n.z - z) < Math.abs(best.z - z) ? n : best), kerb[0]);
      const door = node(-646, z);
      link(k, door);
      link(door, H(-652, z));
    }
  }
}
