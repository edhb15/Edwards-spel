// The highways. The Palmera Expressway: three lanes each way in a loop round the town and the airport, with
// rounded corners; its east side runs out in the bay on a causeway (the road climbs from the land onto a
// deck on pillars over the beach and the water). The Palmera Crosstown: two lanes each way straight across,
// on a viaduct over the avenues north of town. Where roads meet the expressway there are real interchanges:
// slip roads with a lane of their own to slow down in, bridges, loops, striped tips and big green signs.
// Where everything runs is worked out in roads.js; here it is drawn. Traffic: cars.js.
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { GB, col, lean, place, setGround } from './geo.js';
import { ground } from './terrain.js';
import { lerp } from './util.js';
import { local } from './places.js';
import { HWY, CROSS, LINKS, hwFrame, hwDist, hwDeckY, sandH, roadX, BEACH_X, HARBOR_BRIDGE, onRail } from './city.js';
import { RIBBONS, AVENUES, deckAt, nearRibbon, joined } from './roads.js';

const land = (x, z) => (x > BEACH_X ? sandH(x) : ground(x, z));
const UP = [0, 1, 0], NO = [0, 0];
const C_ = { grey: col('#b3b0a9'), dark: col('#8d8a85'), white: col('#ecebe6'), yellow: col('#e2b33c'), rail: col('#c4c8cc'), post: col('#8f969c'), sign: col('#9aa0a6'), black: col('#26262a') };

export class Highway {
  constructor(city) {
    this.city = city;
    city.builders.push((r) => this.build(r));
    city.mapPainters.push((g, rect, k, layer) => this.drawMap(g, rect, k, layer));
  }

  // the two places where the barrier in the middle has a gap: by Fort Palmera and at avenue 4 in the south
  gaps(F) {
    return [[HWY.xW, 0], [roadX(4), HWY.zS]].map(([x, z]) => {
      let best = 0, bd = 1e9;
      F.forEach((f, i) => {
        const d = Math.hypot(f.x - x, f.z - z);
        if (d < bd) [bd, best] = [d, i];
      });
      return best;
    });
  }

  build() {
    const C = this.city, M = C.mats;
    setGround(null); // (these roads have heights of their own; the avenues out to them follow the land)
    this.road = new GB(false);
    this.mark = new GB(true);
    this.conc = new GB(true);
    this.steel = new GB(true);
    this.ring();
    for (const R of RIBBONS) if (!R.track) this.ribbon(R);
    setGround(ground);
    this.avenues();
    setGround(null);
    this.signs();
    const add = (gb, mat, shadow = true) => {
      if (!gb.count) return;
      const m = new THREE.Mesh(lean(gb.geometry()), mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      C.scene.add(m);
    };
    add(this.road, M.asphalt, false);
    add(this.mark, M.marking, false);
    add(this.conc, M.trim);
    add(this.steel, M.metal);
    this.road = this.mark = this.conc = this.steel = null;
    setGround(ground);
  }

  // ---------------------------------------------------------------- small parts
  // a painted line from a to b ([x, y, z]), half as wide as w
  line(a, b, w, c) {
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * w, nz = (dx / l) * w, y = 0.014;
    this.mark.quad([a[0] - nx, a[1] + y, a[2] - nz], [a[0] + nx, a[1] + y, a[2] + nz], [b[0] + nx, b[1] + y, b[2] + nz], [b[0] - nx, b[1] + y, b[2] - nz], UP, NO, NO, NO, NO, c);
  }
  // a wall between a and b, facing the side its normal (nx, nz) points to
  face(gb, a, b, ya0, ya1, yb0, yb1, nx, nz, c) {
    gb.face([a[0], ya0, a[2]], [b[0], yb0, b[2]], [b[0], yb1, b[2]], [a[0], ya1, a[2]], [nx, 0, nz], c, 0.25);
  }
  // something you bump into, along the line from a to b
  bump(a, b, half, y0, y1) {
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz);
    const was = place({ x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, y: 0, rot: Math.atan2(-dz, dx) || 1e-6 });
    this.city.addBox(-l / 2, -half, l / 2, half, y1, y0).noCam = true;
    place(was);
  }
  // a concrete railing; (nx, nz) points off the road
  parapet(a, b, nx, nz, solid = true) {
    const t = 0.3, A = [a[0] - nx * t, a[1], a[2] - nz * t], B = [b[0] - nx * t, b[1], b[2] - nz * t], h = 0.95, G = this.conc;
    this.face(G, a, b, a[1] - 0.1, a[1] + h, b[1] - 0.1, b[1] + h, nx, nz, C_.grey);
    this.face(G, A, B, a[1] - 0.05, a[1] + h, b[1] - 0.05, b[1] + h, -nx, -nz, C_.grey);
    G.face([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], [B[0], b[1] + h, B[2]], [A[0], a[1] + h, A[2]], UP, C_.white);
    if (solid) this.bump(a, b, 0.25, Math.min(a[1], b[1]) - 0.7, Math.max(a[1], b[1]) + h);
  }
  guard(a, b, nx, nz) {
    const S = this.steel, m = [a[0] + nx * 0.14, a[1], a[2] + nz * 0.14];
    for (const s of [-1, 1]) this.face(S, a, b, a[1] + 0.45, a[1] + 0.78, b[1] + 0.45, b[1] + 0.78, nx * s, nz * s, C_.rail);
    S.box(m[0] - 0.07, m[1] - 0.2, m[2] - 0.07, m[0] + 0.07, m[1] + 0.74, m[2] + 0.07, C_.post);
  }
  // may a pillar stand here? (not on a road below)
  clear(x, z, y, R) {
    for (const [dx, dz] of [[0, 0], [1.9, 0], [-1.9, 0], [0, 1.9], [0, -1.9]]) {
      if (Math.abs(hwDist(x + dx, z + dz)) < HWY.HW && y - hwDeckY(x, z) > 2) return false;
      if (onRail(x + dx, z + dz, -0.5)) return false;
      if (deckAt(x + dx, z + dz, y - 2.4, R) !== null) return false;
      if (LINKS.some((L) => x + dx > L.x0 && x + dx < L.x1 && z + dz > L.z0 && z + dz < L.z1)) return false;
    }
    return true;
  }
  pillars(p, list, bottom) {
    for (const o of list) {
      const x = p.x + p.nx * o, z = p.z + p.nz * o, g = land(x, z) - 1;
      this.conc.cyl(x, g, z, 0.8, 0.8, bottom - g, C_.dark, 10);
      this.city.addCircle(x, z, 0.85, bottom - 0.5);
    }
    // the beam on top of them
    const w = Math.abs(list[0]) + 1.3, k = 0.8, P = (o, t) => [p.x + p.nx * o + p.hx * t, p.z + p.nz * o + p.hz * t], y0 = bottom - 1, y1 = bottom + 0.05;
    const c = [P(-w, -k), P(w, -k), P(w, k), P(-w, k)], N = [[-p.hx, -p.hz], [p.nx, p.nz], [p.hx, p.hz], [-p.nx, -p.nz]];
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) % 4];
      this.conc.face([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [N[i][0], 0, N[i][1]], C_.dark);
    }
    this.conc.face(...c.map((q) => [q[0], y0, q[1]]), [0, -1, 0], C_.dark);
  }

  // ---------------------------------------------------------------- the expressway
  ring() {
    const C = this.city, F = hwFrame(8, 28), n = F.length, HW = HWY.HW;
    this.frame = F;
    const G = this.gaps(F), gap = (i, d) => G.some((g) => Math.min(Math.abs(i - g), n - Math.abs(i - g)) <= d);
    const P = (i, o, dy = 0) => {
      const f = F[i % n], x = f.x + f.nx * o;
      return [x, hwDeckY(f.x, f.z) + dy, f.z + f.nz * o];
    };
    for (let i = 0; i < n; i++) {
      const j = i + 1, f = F[i], y = hwDeckY(f.x, f.z), y2 = hwDeckY(F[j % n].x, F[j % n].z), up = Math.max(y, y2) > 0.35;
      // the deck
      const s0 = i * 0.8, s1 = j * 0.8;
      this.road.quad(P(i, -HW), P(j, -HW), P(j, HW), P(i, HW), UP, [-HW / 10, s0], [-HW / 10, s1], [HW / 10, s1], [HW / 10, s0]);
      // dashes between the lanes, solid yellow lines by the barrier
      if (i % 2 === 0) for (const o of [-9.4, -5.7, 5.7, 9.4]) {
        const a = P(i, o), b = P(j, o), t = Math.min(1, 3.2 / Math.hypot(b[0] - a[0], b[2] - a[2]));
        this.line(a, [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], 0.07, C_.white);
      }
      for (const o of [-1.3, 1.3]) this.line(P(i, o), P(j, o), 0.06, C_.yellow);
      // the barrier down the middle
      if (!gap(i, 2)) {
        for (const s of [-1, 1]) this.face(this.conc, P(i, s * 0.35), P(j, s * 0.35), y, y + 0.85, y2, y2 + 0.85, f.nx * s, f.nz * s, C_.grey);
        this.conc.face(P(i, -0.35, 0.85), P(j, -0.35, 0.85), P(j, 0.35, 0.85), P(i, 0.35, 0.85), UP, C_.white);
        this.bump(P(i, 0), P(j, 0), 0.3, y - 1.5, y2 + 0.9);
      }
      // the edges: a white line and a railing, but where a slip road joins the line is dashed and open
      for (const s of [-1, 1]) this.edge('ring', P(i, s * HW), P(j, s * HW), f.nx * s, f.nz * s, C_.white, up, nearRibbon(f.x + f.nx * s * HW, f.z + f.nz * s * HW, 14) ? 2 : 1, i);
      // up on the causeway: the sides of the deck, the underside, pillars
      if (up) {
        const onLand = f.x < BEACH_X + 6, b0 = onLand ? -0.4 : y - 1.4, b1 = onLand ? -0.4 : y2 - 1.4;
        for (const s of [-1, 1]) this.face(this.conc, P(i, s * HW), P(j, s * HW), b0, y, b1, y2, f.nx * s, f.nz * s, C_.dark);
        if (!onLand) {
          this.conc.face(P(i, -HW, -1.4), P(j, -HW, -1.4), P(j, HW, -1.4), P(i, HW, -1.4), [0, -1, 0], C_.dark);
          if (i % 4 === 0 && !(f.x > 500 && Math.abs(f.z - HARBOR_BRIDGE.z) < 74)) this.pillars({ x: f.x, z: f.z, nx: f.nx, nz: f.nz, hx: -f.nz, hz: f.nx }, [-HW + 3.5, -3, 3, HW - 3.5], b0);
        }
      }
      // tall lights on the barrier, one arm over each carriageway (not under a bridge)
      if (i % 7 === 3 && !gap(i, 3) && !(deckAt(f.x, f.z, 30) > y + 2)) this.lights(f.x, y, f.z, f.nx, f.nz, 5);
    }
  }
  lights(x, y, z, nx, nz, reach) {
    const C = this.city;
    C.at(x, z);
    for (const s of [1, -1]) C.lamp(x, y, z, Math.atan2(-nz * s, nx * s), false, [x + nx * s * reach, z + nz * s * reach, y]);
  }
  // one side of a road from a to b, cut in k pieces; (nx, nz) points off it
  edge(R, a, b, nx, nz, c, high, k, i) {
    for (let q = 0; q < k; q++) {
      const at = (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
      const p = at(q / k), e = at((q + 1) / k), m = at((q + 0.5) / k);
      const over = R !== 'ring' && joined(m[0] - nx * 0.1, m[2] - nz * 0.1, m[1], R, true);
      if (over && over !== 'tip') continue; // (this bit is on another road)
      const next = joined(m[0] + nx * 0.7, m[2] + nz * 0.7, m[1], R);
      const in_ = (v, o) => [v[0] - nx * o, v[1], v[2] - nz * o];
      if (!R.street && !(next === true && (i + q) % 2)) this.line(in_(p, 0.55), in_(e, 0.55), 0.07, c);
      if (next) continue;
      const h = m[1] - land(m[0] + nx, m[2] + nz);
      if (high || h > 0.7) this.parapet(p, e, nx, nz);
      else if (R === 'ring' || R.cross) this.guard(p, e, nx, nz);
    }
  }

  // ---------------------------------------------------------------- bridges, slip roads and the Crosstown
  ribbon(R) {
    const P = R.pts, N = P.length, at = (p, o, dy = R.dy) => [p.x + p.nx * o, p.y + dy, p.z + p.nz * o];
    // how much of the width is its own (the rest lies on a bigger road): [from, to] at every point
    const own = P.map((p) => {
      const on = (o) => joined(p.x + p.nx * o, p.z + p.nz * o, p.y, R, true) === true;
      if (R.cross || R.avenue) return [-p.w, p.w];
      const K = 14, free = [];
      for (let k = 0; k <= K; k++) free.push(!on(lerp(-p.w, p.w, k / K)));
      const a = free.indexOf(true), b = free.lastIndexOf(true);
      if (a < 0) return null;
      const fine = (u, v) => { // (u is covered, v is not)
        for (let q = 0; q < 6; q++) on((u + v) / 2) ? (u = (u + v) / 2) : (v = (u + v) / 2);
        return u;
      };
      const O = (k) => lerp(-p.w, p.w, k / K);
      return [a ? fine(O(a - 1), O(a)) - 0.12 : -p.w, b < K ? fine(O(b + 1), O(b)) + 0.12 : p.w];
    });
    let wasSolid = null, due = 14;
    for (let i = 0; i < N - 1; i++) {
      const a = P[i], b = P[i + 1];
      let A = own[i], B = own[i + 1];
      if (A || B) {
        const shut = (S, w, W) => [S[1] > W - 0.05 ? w : -w, S[1] > W - 0.05 ? w : -w];
        A = A || shut(B, a.w, b.w);
        B = B || shut(A, b.w, a.w);
        this.road.quad(at(a, A[0]), at(a, A[1]), at(b, B[1]), at(b, B[0]), UP, [A[0] / 10, a.s / 10], [A[1] / 10, a.s / 10], [B[1] / 10, b.s / 10], [B[0] / 10, b.s / 10]);
      } else continue;
      if (R.tip) {
        // white stripes, like arrowheads
        const w = Math.min(a.w, b.w) - 0.3;
        if (w > 0.35) for (const s of [-1, 1]) this.line(at(a, 0, 0), [a.x + (b.x - a.x) * 0.5 + a.nx * s * w, lerp(a.y, b.y, 0.5), a.z + (b.z - a.z) * 0.5 + a.nz * s * w], 0.22, C_.white);
        continue;
      }
      for (const s of [-1, 1]) this.edge(R, at(a, s * a.w), at(b, s * b.w), a.nx * s, a.nz * s, R.ramp && s < 0 ? C_.yellow : C_.white, false, 1, i);
      // lines and barriers down the middle
      if (R.avenue) for (const o of [-0.16, 0.16]) this.line(at(a, o), at(b, o), 0.06, C_.yellow);
      if (R.cross) {
        for (const o of [-0.95, 0.95]) this.line(at(a, o), at(b, o), 0.06, C_.yellow);
        if (i % 2 === 0 && a.w > 9) for (const o of [-4.45, 4.45]) this.line(at(a, o), at({ ...b, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, y: (a.y + b.y) / 2 }, o), 0.07, C_.white);
        for (const s of [-1, 1]) this.face(this.conc, at(a, s * 0.3), at(b, s * 0.3), a.y, a.y + 0.85, b.y, b.y + 0.85, a.nx * s, a.nz * s, C_.grey);
        this.conc.face(at(a, -0.3, 0.85), at(b, -0.3, 0.85), at(b, 0.3, 0.85), at(a, 0.3, 0.85), UP, C_.white);
        this.bump(at(a, 0), at(b, 0), 0.3, a.y - 1, b.y + 0.9);
        if (i % 8 === 4) this.lights(a.x, a.y, a.z, a.nx, a.nz, 4);
      }
      if (R.street) continue;
      // what holds it up: walls and earth where it is low, a bridge on pillars where it is high
      const low = [-1, 1].map((s) => Math.min(land(a.x + a.nx * s * a.w, a.z + a.nz * s * a.w), land(b.x + b.nx * s * b.w, b.z + b.nz * s * b.w))), h = (a.y + b.y) / 2 - Math.min(...low);
      if (h < 0.12) {
        wasSolid = true;
        continue;
      }
      const solid = h < 3.1 && a.x < BEACH_X && Math.abs(hwDist(a.x, a.z)) > HWY.HW + 1;
      for (const [k, s] of [[0, -1], [1, 1]]) {
        const p = at(a, s * a.w, 0), q = at(b, s * b.w, 0), y0 = solid ? low[k] - 0.6 : 0;
        // (nothing to see where it lies against another road)
        if (joined((p[0] + q[0]) / 2 + a.nx * s * 0.4, (p[2] + q[2]) / 2 + a.nz * s * 0.4, (a.y + b.y) / 2, R) === true) continue;
        this.face(this.conc, p, q, solid ? y0 : a.y - 1.1, a.y + R.dy, solid ? y0 : b.y - 1.1, b.y + R.dy, a.nx * s, a.nz * s, C_.dark);
        if (solid && h > 0.8) this.bump(p, q, 0.2, y0, Math.min(a.y, b.y) - 0.4);
      }
      if (!solid) this.conc.face(at(a, -a.w, -1.1), at(b, -b.w, -1.1), at(b, b.w, -1.1), at(a, a.w, -1.1), [0, -1, 0], C_.dark);
      if (wasSolid !== null && wasSolid !== solid) {
        // the end wall, where the earth stops and the bridge begins
        const s = solid ? -1 : 1, p = at(a, -a.w, 0), q = at(a, a.w, 0), g = Math.min(...low) - 1;
        this.face(this.conc, p, q, g, a.y - 0.05, g, a.y - 0.05, a.hx * s, a.hz * s, C_.grey);
        this.bump(p, q, 0.3, g, a.y - 0.5);
        due = 16;
      }
      wasSolid = solid;
      due -= b.s - a.s;
      if (!solid && due <= 0) {
        const cols = a.w > 5 ? [-a.w * 0.55, a.w * 0.55] : [0];
        if (cols.every((o) => this.clear(a.x + a.nx * o, a.z + a.nz * o, a.y, R))) {
          this.pillars(a, cols, a.y - 1.1);
          due = 24;
        }
      }
    }
    // the end of a bridge that goes nowhere: only the ramps carry on
    if (R.tip && R.exit && P[N - 1].w > 0.8) this.cushion(R);
  }
  // yellow barrels at the end of the striped tip, with a sign
  cushion(R) {
    const p = R.pts[R.pts.length - 1], C = this.city;
    for (const [d, w] of [[0.6, 0], [1.7, 0.45], [1.7, -0.45], [2.8, 0.45], [2.8, -0.45]]) {
      const x = p.x - p.hx * (3 - d) + p.nx * w, z = p.z - p.hz * (3 - d) + p.nz * w;
      this.conc.cyl(x, p.y, z, 0.4, 0.4, 1, C_.yellow, 10);
      this.conc.cyl(x, p.y + 0.35, z, 0.415, 0.415, 0.3, C_.black, 10, true);
    }
    const x = p.x - p.hx * 1.2, z = p.z - p.hz * 1.2;
    this.bump([p.x - p.hx * 2.8, 0, p.z - p.hz * 2.8], [p.x + p.hx * 0.2, 0, p.z + p.hz * 0.2], 0.8, p.y - 0.5, p.y + 1);
    this.tips = this.tips || [];
    this.tips.push({ x: x + p.hx * 1.6, y: p.y, z: z + p.hz * 1.6, hx: p.hx, hz: p.hz, R: R.of });
    void C;
  }

  // the avenues from the edge of town to where they climb (they follow the land)
  avenues() {
    const C = this.city;
    for (const L of LINKS) {
      this.road.flat(L.x0, L.z0, L.x1, L.z1, 0.03, 0.1);
      const m = (a, b, c, d, cc) => this.mark.flat(a, c, b, d, 0.045, 0.1, cc);
      if (L.axis === 'z') {
        const c = (L.x0 + L.x1) / 2;
        m(c - 0.22, c - 0.1, L.z0, L.z1, C_.yellow);
        m(c + 0.1, c + 0.22, L.z0, L.z1, C_.yellow);
        m(L.x0 + 0.5, L.x0 + 0.62, L.z0, L.z1, C_.white);
        m(L.x1 - 0.62, L.x1 - 0.5, L.z0, L.z1, C_.white);
        for (let z = L.z0 + 12; z < L.z1 - 8; z += 30)
          for (const [x, zz, rot] of [[L.x0 - 0.8, z, 0], [L.x1 + 0.8, z + 15, Math.PI]]) {
            const over = nearRibbon(x, zz, 1.5);
            if (over && (over.R.ramp || over.R.street || over.R.cross)) continue;
            C.at(x, zz);
            C.lamp(x, 0.03, zz, rot);
          }
      } else {
        m(L.x0, L.x1, -0.22, -0.1, C_.yellow);
        m(L.x0, L.x1, 0.1, 0.22, C_.yellow);
      }
    }
  }

  // ---------------------------------------------------------------- signs
  // All the signs share one picture: a row for each exit, with the sign over the road and the small one at the tip
  signs() {
    const exits = RIBBONS.filter((R) => R.exit && R.ramp), nums = new Map();
    for (const R of exits) if (!nums.has(R.T)) nums.set(R.T, nums.size + 1);
    // (one row for each different text)
    const rows = [], rowOf = (text, n) => {
      let k = rows.findIndex((r) => r[0] === text && r[1] === n);
      if (k < 0) k = rows.push([text, n]) - 1;
      return k;
    };
    const jobs = exits.map((R) => ({ R, k: rowOf(R.exitName, nums.get(R.T)) }));
    const speedway = rowOf('Palmera Speedway', 0);
    const H = 128, cv = T.canvas(1024, H * rows.length), g = cv.getContext('2d');
    const panel = (x, y, w, h) => {
      g.fillStyle = '#0b6b3d';
      g.fillRect(x, y, w, h);
      g.strokeStyle = '#f4f4ee';
      g.lineWidth = 5;
      g.beginPath();
      g.roundRect(x + 7, y + 7, w - 14, h - 14, 14);
      g.stroke();
      g.fillStyle = '#f4f4ee';
      g.textBaseline = 'middle';
    };
    const arrow = (x, y, s, a) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.lineWidth = s * 0.28;
      g.strokeStyle = '#f4f4ee';
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(0, s);
      g.lineTo(0, -s);
      g.moveTo(-s * 0.65, -s * 0.3);
      g.lineTo(0, -s);
      g.lineTo(s * 0.65, -s * 0.3);
      g.stroke();
      g.restore();
    };
    rows.forEach(([text, n], k) => {
      const y = k * H;
      panel(0, y, 704, H);
      g.textAlign = 'left';
      g.font = 'bold 60px Arial, sans-serif';
      g.fillText(local(text), 30, y + (n ? 50 : 66), 540);
      if (n) {
        g.font = 'bold 32px Arial, sans-serif';
        g.fillText('EXIT ' + n, 32, y + 100);
      }
      arrow(640, y + 64, 34, n ? 0.75 : 0);
      panel(714, y, 300, H);
      g.textAlign = 'center';
      g.font = 'bold 46px Arial, sans-serif';
      g.fillText('EXIT', 808, y + 42);
      g.fillText(n || '', 808, y + 90);
      arrow(945, y + 64, 32, 0.75);
    });
    const map = T.tex(cv, { repeat: false }), mat = new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 });
    const gb = new GB(false);
    // a sign with its middle at (x, y, z), read by traffic with the heading (hx, hz)
    const put = (x, y, z, hx, hz, w, h, k, small) => {
      const rx = -hz, rz = hx, u0 = small ? 714 / 1024 : 0, u1 = small ? 1014 / 1024 : 704 / 1024, v1 = 1 - k / rows.length, v0 = 1 - (k + 1) / rows.length;
      const L = [x - (rx * w) / 2, z - (rz * w) / 2], Q = [x + (rx * w) / 2, z + (rz * w) / 2];
      gb.quad([L[0], y - h / 2, L[1]], [Q[0], y - h / 2, Q[1]], [Q[0], y + h / 2, Q[1]], [L[0], y + h / 2, L[1]], [-hx, 0, -hz], [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
      const b = 0.06;
      this.conc.face([L[0] + hx * b, y - h / 2, L[1] + hz * b], [Q[0] + hx * b, y - h / 2, Q[1] + hz * b], [Q[0] + hx * b, y + h / 2, Q[1] + hz * b], [L[0] + hx * b, y + h / 2, L[1] + hz * b], [hx, 0, hz], C_.dark);
    };
    // a bridge of steel over one side of the road, from offset a to offset b (to the right of (x, z))
    const gantry = (x, y, z, hx, hz, a, b, mid, k) => {
      const S = this.steel, rx = -hz, rz = hx, at = (o) => [x + rx * o, z + rz * o];
      for (const o of [a, b]) {
        const [px, pz] = at(o), low = Math.min(y, land(px, pz)) - 0.2;
        S.box(px - 0.22, low, pz - 0.22, px + 0.22, y + 8, pz + 0.22, C_.sign);
        this.city.addCircle(px, pz, 0.35, y + 8);
      }
      for (const h of [6.9, 7.8]) {
        const [ax, az] = at(a), [bx, bz] = at(b);
        S.box(Math.min(ax, bx) - 0.12, y + h - 0.12, Math.min(az, bz) - 0.12, Math.max(ax, bx) + 0.12, y + h + 0.12, Math.max(az, bz) + 0.12, C_.sign);
      }
      const n = Math.max(3, Math.round((b - a) / 1.6));
      for (let q = 0; q < n; q++) {
        const [px, pz] = at(lerp(a, b, (q + 0.5) / n));
        S.box(px - 0.06, y + 6.9, pz - 0.06, px + 0.06, y + 7.8, pz + 0.06, C_.sign);
      }
      const [mx, mz] = at(mid);
      put(mx - hx * 0.35, y + 7.2, mz - hz * 0.35, hx, hz, 11, 2, k, false);
    };
    for (const { R, k } of jobs) {
      const p = R.pts[0], ring = R.host === 'ring', off = ring ? 11.25 : 6.3; // (the lane it leaves from)
      const hx = Math.round(p.hx), hz = Math.round(p.hz), edge = ring ? HWY.HW + 0.7 : CROSS.HW + 0.35;
      // (its post must not stand on another slip road)
      let x, z;
      for (const back of [55, 40, 25, 75, 95]) {
        x = p.x - hx * back + hz * off; // the middle of the road
        z = p.z - hz * back - hx * off;
        const on = nearRibbon(x - hz * edge, z + hx * edge, 1.2);
        if (!on || on.R.cross) break;
      }
      const road = ring ? hwDeckY(x, z) : nearRibbon(x, z, 1)?.y ?? p.y;
      gantry(x, road, z, hx, hz, ring ? 0.75 : 0.7, edge, ring ? 8.2 : 5.2, k);
      const t = (this.tips || []).find((q) => q.R === R);
      if (t) {
        const S = this.steel;
        for (const s of [-0.7, 0.7]) S.box(t.x - t.hz * s - 0.05, t.y, t.z + t.hx * s - 0.05, t.x - t.hz * s + 0.05, t.y + 3.4, t.z + t.hx * s + 0.05, C_.sign);
        put(t.x - t.hx * 0.1, t.y + 2.8, t.z - t.hz * 0.1, t.hx, t.hz, 2.6, 1.15, k, true);
      }
    }
    const A = AVENUES.find((a) => a.id === '4N');
    if (A) {
      const [x, z] = A.T.at(0, 230);
      gantry(x, ground(x, z), z, 0, -1, 0 - 6.8, 6.8, 1.5, speedway);
    }
    const m = new THREE.Mesh(gb.geometry(), mat);
    this.city.scene.add(m);
    this.signMat = mat;
  }

  drawMap(g, rect, k, layer) {
    if (layer !== 'under' || !this.frame) return;
    const F = this.frame, box = this.city.mapBox;
    const X = (x) => (x - box.x0) * k, Z = (z) => (z - box.z0) * k;
    const path = (pts, w, c, closed) => {
      g.strokeStyle = c;
      g.lineWidth = Math.max(1, w * k);
      g.beginPath();
      pts.forEach((f, i) => (i ? g.lineTo(X(f.x), Z(f.z)) : g.moveTo(X(f.x), Z(f.z))));
      if (closed) g.closePath();
      g.stroke();
    };
    g.lineJoin = 'round';
    g.fillStyle = '#3a3e46';
    for (const L of LINKS) rect(L.x0, L.z0, L.x1, L.z1);
    path(F, HWY.HW * 2, '#4a4e56', true);
    path(F, 0.8, '#e2b33c', true);
    for (const R of RIBBONS) if (R.ramp || R.street) path(R.pts, 7, '#5a5f69');
    for (const R of RIBBONS) if (R.avenue) path(R.pts, 12, '#3a3e46');
    for (const R of RIBBONS) if (R.cross) {
      path(R.pts, CROSS.HW * 2, '#4a4e56');
      path(R.pts, 0.8, '#e2b33c');
    }
  }
}
