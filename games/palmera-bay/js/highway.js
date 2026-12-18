// The Palmera Expressway: three lanes each way in a loop round the town and the airport, with
// rounded corners. Its east side runs out in the bay on a causeway (the road climbs from the land
// onto a deck on pillars over the beach and the water). Roads lead out to it from the north and
// the south of the town, and on the west side the road to Fort Palmera, the air force base, leaves
// it. A barrier down the middle (with gaps where the roads join), guard rails on the causeway,
// lights on tall poles, big green signs before the exits. Traffic: cars.js (its own lanes).
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { GB, col, lean } from './geo.js';
import { HWY, LINKS, hwFrame, hwDeckY, sandH, BEACH_X, Z0, ZE } from './city.js';

const SIGNS = [
  // [link index in LINKS, text]
  [0, 'North Shore'], [2, 'Bayfront'], [4, 'Palmera Arena'],
  [1, 'South Point'], [3, 'Midtown'], [5, 'Neon Mile'],
  [6, 'Fort Palmera AFB'],
];

export class Highway {
  constructor(city) {
    this.city = city;
    city.builders.push((r) => this.build(r));
    city.mapPainters.push((g, rect, k, layer) => this.drawMap(g, rect, k, layer));
  }

  // where each road joins the highway: the frame index and which side of the barrier
  junctions(F) {
    const out = [];
    for (const L of LINKS) {
      const x = (L.x0 + L.x1) / 2, z = (L.z0 + L.z1) / 2;
      const px = L.axis === 'z' ? x : HWY.xW, pz = L.axis === 'z' ? (L.end === 'N' ? HWY.zN : HWY.zS) : z;
      let best = 0, bd = 1e9;
      F.forEach((f, i) => {
        const d = Math.hypot(f.x - px, f.z - pz);
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      out.push({ i: best, x: px, z: pz, side: L.axis === 'z' ? -1 : 1, L });
    }
    return out;
  }

  build(r) {
    const C = this.city, M = C.mats;
    const F = hwFrame(8, 28), n = F.length, HW = HWY.HW;
    this.frame = F;
    const J = this.junctions(F);
    this.J = J;
    const near = (i, side, gap) => J.some((j) => (side === 0 || j.side === side) && Math.min(Math.abs(i - j.i), n - Math.abs(i - j.i)) <= gap);
    const road = new GB(false), mark = new GB(true), conc = new GB(true), steel = new GB(true);
    const P = (i, o) => {
      const f = F[((i % n) + n) % n];
      return [f.x + f.nx * o, f.z + f.nz * o];
    };
    const Y = (i) => hwDeckY(F[((i % n) + n) % n].x);
    // a strip between offsets o0 and o1 from point i to point j, at height y (+dy)
    const strip = (gb, i, j, o0, o1, dy, c, uv = false) => {
      const a0 = P(i, o0), a1 = P(i, o1), b0 = P(j, o0), b1 = P(j, o1);
      const ya = Y(i) + dy, yb = Y(j) + dy;
      if (uv) {
        const s0 = i * 0.8, s1 = j * 0.8;
        gb.quad([a0[0], ya, a0[1]], [b0[0], yb, b0[1]], [b1[0], yb, b1[1]], [a1[0], ya, a1[1]], [0, 1, 0], [o0 / 10, s0], [o0 / 10, s1], [o1 / 10, s1], [o1 / 10, s0], c);
      } else gb.quad([a0[0], ya, a0[1]], [b0[0], yb, b0[1]], [b1[0], yb, b1[1]], [a1[0], ya, a1[1]], [0, 1, 0], [0, 0], [0, 1], [1, 1], [1, 0], c);
    };
    // a wall along offset o from i to j, facing out (+1) or in (-1)
    const side = (gb, i, j, o, y0, y1, face, c) => {
      const a = P(i, o), b = P(j, o);
      if (face > 0) gb.wall(b[0], b[1], a[0], a[1], y0, y1, 0, 0.25, 0.25, 0, c);
      else gb.wall(a[0], a[1], b[0], b[1], y0, y1, 0, 0.25, 0.25, 0, c);
    };
    const grey = col('#a9a6a0'), darkC = col('#8d8a85'), white = col('#ecebe6'), yellow = col('#e2b33c'), rail = col('#c4c8cc'), post = col('#8f969c');
    const boxes = (i, o, h) => {
      // collision along a barrier: short boxes on the bends (an 8 m box on a bend would block a lane)
      const a = P(i, o), b = P(i + 1, o), y = Y(i);
      const straight = Math.abs(a[0] - b[0]) < 0.01 || Math.abs(a[1] - b[1]) < 0.01;
      const k = straight ? 1 : 8;
      for (let s = 0; s < k; s++) {
        const p = [a[0] + ((b[0] - a[0]) * s) / k, a[1] + ((b[1] - a[1]) * s) / k], q = [a[0] + ((b[0] - a[0]) * (s + 1)) / k, a[1] + ((b[1] - a[1]) * (s + 1)) / k];
        const bx = C.addBox(Math.min(p[0], q[0]) - 0.3, Math.min(p[1], q[1]) - 0.3, Math.max(p[0], q[0]) + 0.3, Math.max(p[1], q[1]) + 0.3, y + h, y - 1.5);
        bx.noCam = true;
      }
    };
    for (let i = 0; i < n; i++) {
      const j = i + 1, y = Y(i), up = Math.max(y, Y(j)) > 0.35;
      // the deck
      strip(road, i, j, -HW, HW, 0, null, true);
      // lane lines: dashes between the lanes, solid lines at the edges, yellow by the barrier
      for (const o of [-9.4, -5.7, 5.7, 9.4]) {
        const a = P(i, o), b = P(j, o), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const t = Math.min(1, 3.2 / L);
        const e = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const f = F[i];
        const q0 = [a[0] - f.nx * 0.07, a[1] - f.nz * 0.07], q1 = [a[0] + f.nx * 0.07, a[1] + f.nz * 0.07];
        const r0 = [e[0] - f.nx * 0.07, e[1] - f.nz * 0.07], r1 = [e[0] + f.nx * 0.07, e[1] + f.nz * 0.07];
        if (i % 2 === 0) mark.quad([q0[0], y + 0.012, q0[1]], [r0[0], y + 0.012, r0[1]], [r1[0], y + 0.012, r1[1]], [q1[0], y + 0.012, q1[1]], [0, 1, 0], [0, 0], [0, 1], [1, 1], [1, 0], white);
      }
      for (const [o, c] of [[-13.25, white], [13.15, white], [-1.35, yellow], [1.25, yellow]]) strip(mark, i, j, o, o + 0.12, 0.012, c);
      // the barrier down the middle (a gap where a road joins, so you can turn)
      if (!near(i, 0, 2)) {
        side(conc, i, j, 0.35, y, y + 0.85, 1, grey);
        side(conc, i, j, -0.35, y, y + 0.85, -1, grey);
        strip(conc, i, j, -0.22, 0.22, 0.85, white);
        boxes(i, 0, 0.9);
      }
      // guard rails on both edges (open where a road joins), solid concrete on the causeway
      for (const s of [-1, 1]) {
        if (near(i, s, 2)) continue;
        const o = s * (HW - 0.25);
        if (up) {
          side(conc, i, j, o + s * 0.25, y, y + 1.05, s, grey);
          side(conc, i, j, o - s * 0.15, y, y + 1.05, -s, grey);
          strip(conc, i, j, Math.min(o - s * 0.15, o + s * 0.25), Math.max(o - s * 0.15, o + s * 0.25), 1.05, white);
          boxes(i, o, 1.1);
        } else {
          side(steel, i, j, o + s * 0.05, y + 0.45, y + 0.78, -s, rail);
          side(steel, i, j, o + s * 0.07, y + 0.45, y + 0.78, s, rail);
          const p = P(i, o + s * 0.2);
          steel.box(p[0] - 0.08, y, p[1] - 0.08, p[0] + 0.08, y + 0.75, p[1] + 0.08, post);
        }
      }
      // up on the causeway: the sides of the deck, the underside, pillars
      if (up) {
        const onLand = F[i].x < BEACH_X + 6;
        const bottom = onLand ? -0.4 : Math.min(y, Y(j)) - 1.4;
        side(conc, i, j, HW, bottom, y, 1, darkC);
        side(conc, i, j, -HW, bottom, y, -1, darkC);
        if (!onLand) {
          const a0 = P(i, -HW), a1 = P(i, HW), b0 = P(j, -HW), b1 = P(j, HW), yb = bottom;
          conc.quad([a0[0], yb, a0[1]], [a1[0], yb, a1[1]], [b1[0], yb, b1[1]], [b0[0], yb, b0[1]], [0, -1, 0], [0, 0], [1, 0], [1, 1], [0, 1], darkC);
          if (i % 4 === 0) {
            // a pier: two columns and a cap beam under the deck
            for (const o of [-HW + 3.5, -3, 3, HW - 3.5]) {
              const p = P(i, o), g = Math.min(sandH(p[0]), -0.2) - 1;
              conc.cyl(p[0], g, p[1], 0.85, 0.85, bottom - g, darkC, 10);
            }
            const a = P(i, -HW + 1), b = P(i, HW - 1);
            const f = F[i], tx = -f.nz, tz = f.nx;
            conc.wall(b[0] - tx * 0.8, b[1] - tz * 0.8, a[0] - tx * 0.8, a[1] - tz * 0.8, bottom - 1.1, bottom, 0, 0.25, 0.25, 0, darkC);
            conc.wall(a[0] + tx * 0.8, a[1] + tz * 0.8, b[0] + tx * 0.8, b[1] + tz * 0.8, bottom - 1.1, bottom, 0, 0.25, 0.25, 0, darkC);
            conc.quad([a[0] - tx * 0.8, bottom - 1.1, a[1] - tz * 0.8], [b[0] - tx * 0.8, bottom - 1.1, b[1] - tz * 0.8], [b[0] + tx * 0.8, bottom - 1.1, b[1] + tz * 0.8], [a[0] + tx * 0.8, bottom - 1.1, a[1] + tz * 0.8], [0, -1, 0], [0, 0], [1, 0], [1, 1], [0, 1], darkC);
          }
        }
      }
      // tall lights on the barrier, one arm over each carriageway
      if (i % 7 === 3 && !near(i, 0, 3)) {
        const f = F[i];
        C.at(f.x, f.z);
        C.lamp(f.x, y, f.z, Math.atan2(-f.nz, f.nx), false, [f.x + f.nx * 5, f.z + f.nz * 5]);
        C.lamp(f.x, y, f.z, Math.atan2(f.nz, -f.nx), false, [f.x - f.nx * 5, f.z - f.nz * 5]);
      }
    }
    // the roads out to the highway
    for (const L of LINKS) {
      const along = L.axis === 'z';
      let { x0, z0, x1, z1 } = L;
      if (along) {
        // the town's tarmac reaches this far
        if (L.end === 'N') z1 = Math.min(z1, Z0 - 94 + 0.5);
        else z0 = Math.max(z0, ZE + 94 - 0.5);
      }
      road.quad([x0, 0.03, z1], [x1, 0.03, z1], [x1, 0.03, z0], [x0, 0.03, z0], [0, 1, 0], [x0 / 10, -z1 / 10], [x1 / 10, -z1 / 10], [x1 / 10, -z0 / 10], [x0 / 10, -z0 / 10]);
      const m = (a, b, c, d, cc) => mark.quad([a, 0.045, d], [b, 0.045, d], [b, 0.045, c], [a, 0.045, c], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1], cc);
      if (along) {
        const c = (L.x0 + L.x1) / 2;
        m(c - 0.22, c - 0.1, L.z0, L.z1, yellow);
        m(c + 0.1, c + 0.22, L.z0, L.z1, yellow);
        m(L.x0 + 0.5, L.x0 + 0.62, L.z0, L.z1, white);
        m(L.x1 - 0.62, L.x1 - 0.5, L.z0, L.z1, white);
        for (let z = L.z0 + 12; z < L.z1 - 8; z += 30) {
          C.at(L.x0, z);
          C.lamp(L.x0 - 0.8, 0.03, z, 0);
          C.at(L.x1, z + 15);
          C.lamp(L.x1 + 0.8, 0.03, z + 15, Math.PI);
        }
      } else {
        m(L.x0, L.x1, -0.22, -0.1, yellow);
        m(L.x0, L.x1, 0.1, 0.22, yellow);
      }
    }
    // big green signs over the road before each exit
    for (const [li, text] of SIGNS) {
      const j = J[li];
      if (!j) continue;
      // traffic on the inner lanes drives in frame order, on the outer lanes the other way
      const back = j.side < 0 ? -26 : 26;
      const i = (((j.i + back) % n) + n) % n;
      this.gantry(steel, i, j.side, text, F, P, Y);
    }
    const add = (gb, mat, shadow = true) => {
      if (!gb.count) return;
      const m = new THREE.Mesh(lean(gb.geometry()), mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      C.scene.add(m);
    };
    add(road, M.asphalt, false);
    add(mark, M.marking, false);
    add(conc, M.trim);
    add(steel, M.metal);
    void r;
  }

  // a sign bridge over one side of the highway, with a sign facing the traffic
  gantry(gb, i, s, text, F, P, Y) {
    const f = F[i], y = Y(i), HW = HWY.HW;
    const a = P(i, s * 0.9), b = P(i, s * (HW + 0.6));
    const grey = col('#9aa0a6');
    for (const p of [a, b]) gb.box(p[0] - 0.25, y, p[1] - 0.25, p[0] + 0.25, y + 7.6, p[1] + 0.25, grey);
    // the beam across (made of short boxes along the normal)
    for (let k = 0; k <= 10; k++) {
      const o = s * (0.9 + ((HW - 0.3) * k) / 10), p = P(i, o);
      gb.box(p[0] - 0.35, y + 7.2, p[1] - 0.35, p[0] + 0.35, y + 7.7, p[1] + 0.35, grey);
    }
    // the sign
    const cv = T.canvas(512, 128);
    const g = cv.getContext('2d');
    g.fillStyle = '#0e6a3c';
    g.fillRect(0, 0, 512, 128);
    g.strokeStyle = '#f4f4ee';
    g.lineWidth = 6;
    g.strokeRect(8, 8, 496, 112);
    g.fillStyle = '#f4f4ee';
    g.font = 'bold 52px Arial, sans-serif';
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillText(text, 28, 54, 380);
    g.font = 'bold 26px Arial, sans-serif';
    g.fillText('EXIT ' + (s < 0 ? '↘' : '↙') + '  1/4 mile', 28, 100);
    g.fillStyle = '#e8c33a';
    g.fillRect(430, 26, 60, 60);
    g.fillStyle = '#1b1b1b';
    g.font = 'bold 40px Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('↑', 460, 58);
    const mat = new THREE.MeshStandardMaterial({ map: T.tex(cv, { repeat: false }), roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.08 });
    mat.emissiveMap = mat.map;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(11, 2.75), mat);
    const mid = P(i, s * 7.5);
    // traffic on this side comes from: inner (s < 0) in frame order, outer the other way
    const nx = F[(i + 1) % F.length].x - f.x, nz = F[(i + 1) % F.length].z - f.z, dir = s < 0 ? 1 : -1;
    m.position.set(mid[0], y + 5.6, mid[1]);
    m.rotation.y = Math.atan2(-nx * dir, -nz * dir);
    this.city.scene.add(m);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(11, 2.75), this.city.mats.trim);
    back.position.copy(m.position);
    back.rotation.y = m.rotation.y + Math.PI;
    this.city.scene.add(back);
    for (const p of [P(i, s * 2.2), P(i, s * 12.8)]) gb.box(p[0] - 0.08, y + 6.9, p[1] - 0.08, p[0] + 0.08, y + 7.25, p[1] + 0.08, grey);
  }

  drawMap(g, rect, k, layer) {
    if (layer !== 'under' || !this.frame) return;
    const F = this.frame, box = this.city.mapBox;
    const X = (x) => (x - box.x0) * k, Z = (z) => (z - box.z0) * k;
    g.strokeStyle = '#4a4e56';
    g.lineWidth = HWY.HW * 2 * k;
    g.lineJoin = 'round';
    g.beginPath();
    F.forEach((f, i) => (i ? g.lineTo(X(f.x), Z(f.z)) : g.moveTo(X(f.x), Z(f.z))));
    g.closePath();
    g.stroke();
    g.strokeStyle = '#e2b33c';
    g.lineWidth = Math.max(1, 0.8 * k);
    g.stroke();
    g.fillStyle = '#3a3e46';
    for (const L of LINKS) rect(L.x0, L.z0, L.x1, L.z1);
  }
}
