// The model workshop: guns, street furniture, beach things and furniture, put together from pieces of free
// CC0 models (parts.js; where they come from is in models/CREDITS.md). Nothing is used as it came: every model
// mixes pieces from several packs, resized, recoloured to the town's colours and with small things added.
// A piece is a few groups of triangles, each with one colour. Every model keeps the origin, the size and the
// direction that the rest of the game counts on (where the hand grips, where the muzzle is, where you sit).
import * as THREE from '../lib/three.min.js';
import { GB, col } from './geo.js';
import { INDEX, DATA } from './parts.js';

let RAW = null;
const CACHE = new Map();
// a piece in metres of its own pack: {lo, ext, groups: [{c, p, n, i}]}; light: the version with fewer triangles
function piece(name, light) {
  const key = name + (light ? '-' : '+');
  let P = CACHE.get(key);
  if (P) return P;
  if (!RAW) {
    const s = atob(DATA);
    RAW = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) RAW[i] = s.charCodeAt(i);
  }
  const [lo, ext, levels] = INDEX[name];
  const groups = ((light && levels[1]) || levels[0]).map(([hex, o, nv, ni]) => {
    const q = new Uint16Array(RAW.buffer, o, nv * 3), p = new Float32Array(nv * 3);
    for (let k = 0; k < p.length; k++) p[k] = lo[k % 3] + (q[k] / 65535) * ext[k % 3];
    return { c: col(hex), p, i: new Uint16Array(RAW.buffer, o + nv * 6, ni), n: new Int8Array(RAW.buffer, o + nv * 6 + ni * 2, nv * 3) };
  });
  P = { lo, ext, groups };
  CACHE.set(key, P);
  return P;
}

const _l = new THREE.Matrix4(), _w = new THREE.Matrix4(), _nm = new THREE.Matrix3(), _e = new THREE.Euler(), _q = new THREE.Quaternion();
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), ID = new THREE.Matrix4();
const colours = new Map();
const C = (c) => (c && c.isColor ? c : colours.get(c) || (colours.set(c, col(c)), colours.get(c)));

// Draw a piece into a geometry builder.
// at: where it goes; rot: turned around x, y, z; size: how big it becomes [x, y, z] (0: as the others);
// k: its scale, a number or [x, y, z] (with size: the ends keep this scale and only the middle is stretched);
// from: 'b' (middle of the bottom, the usual), 'c' (the middle) or 'o' (the origin it had in its pack);
// cols: a colour per group (missing: its own); to: a builder per group (null: leave the group out);
// warp: (v) => changes a corner [x, y, z] after the scaling (to make one end of a piece thinner);
// paint: (x, y, z, group) => colour for each triangle, from its middle in the piece's own pack coordinates
export function add(gb, name, { at = [0, 0, 0], rot = null, size = null, k = 1, from = 'b', cols = [], to = [], paint = null, warp = null, light = false, M = ID } = {}) {
  const P = piece(name, light), { lo, ext } = P;
  const K = typeof k === 'number' ? [k, k, k] : k;
  const s = [0, 0, 0], g = [0, 0, 0], o = [0, 0, 0];
  let uni = 0;
  if (size) for (let a = 0; a < 3; a++) if (size[a]) uni = uni || size[a] / ext[a];
  for (let a = 0; a < 3; a++) {
    if (!size) s[a] = K[a];
    else if (!size[a]) s[a] = uni;
    else if (k !== 1 && K[a]) {
      s[a] = K[a];
      g[a] = (size[a] - ext[a] * K[a]) / 2;
    } else s[a] = size[a] / ext[a];
    o[a] = from === 'o' ? 0 : lo[a] + ext[a] * (from === 'b' && a === 1 ? 0 : 0.5);
  }
  const mid = (a) => lo[a] + ext[a] / 2;
  _l.compose(_v.set(at[0], at[1], at[2]), _q.setFromEuler(_e.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0)), ONE);
  _w.multiplyMatrices(M, _l);
  const put = (b, W) => {
    _nm.getNormalMatrix(W);
    const flip = W.determinant() * s[0] * s[1] * s[2] < 0;
    P.groups.forEach((G, gi) => {
      const out = to[gi] === undefined ? b : to[gi];
      if (!out) return;
      const c = cols[gi] ? C(cols[gi]) : G.c;
      const corner = (j, cc) => {
        const v = [0, 0, 0];
        for (let a = 0; a < 3; a++) {
          const x = G.p[j * 3 + a];
          v[a] = (x - o[a]) * s[a] + (g[a] ? (x > mid(a) + 1e-4 ? g[a] : x < mid(a) - 1e-4 ? -g[a] : 0) + (from === 'b' && a === 1 ? g[a] : 0) : 0);
        }
        if (warp) warp(v);
        _v.fromArray(v).applyMatrix4(W);
        _n.set(G.n[j * 3] / s[0], G.n[j * 3 + 1] / s[1], G.n[j * 3 + 2] / s[2]).applyMatrix3(_nm).normalize();
        out.vert(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, 0, 0, cc);
      };
      const base = out.count, I = G.i;
      if (paint) {
        for (let t = 0; t < I.length; t += 3) {
          const m = (a) => (G.p[I[t] * 3 + a] + G.p[I[t + 1] * 3 + a] + G.p[I[t + 2] * 3 + a]) / 3;
          const cc = C(paint(m(0), m(1), m(2), gi) || c), b0 = base + t;
          for (let j = 0; j < 3; j++) corner(I[t + j], cc);
          out.i.push(b0, flip ? b0 + 2 : b0 + 1, flip ? b0 + 1 : b0 + 2);
        }
      } else {
        for (let j = 0; j < G.n.length / 3; j++) corner(j, c);
        for (let t = 0; t < I.length; t += 3) out.i.push(base + I[t], base + I[t + (flip ? 2 : 1)], base + I[t + (flip ? 1 : 2)]);
      }
    });
  };
  gb.onGround(_w.elements[12], _w.elements[14], () => put(gb, _w));
}
// (the pack's poles are as thick as they are for a toy town: thinner here, but the arm keeps its reach)
const slim = (f) => (v) => {
  if (Math.abs(v[0]) < 0.45) v[0] *= f;
  v[2] *= f;
};
const dark = (c, f = 0.7) => C(c).clone().multiplyScalar(f);
const PI = Math.PI;

// ------------------------------------------------------------------ guns
// Every gun is a list of pieces in the gun pack's own units (x along the barrel, y up), then scaled by s and
// moved by [y, z] so that the hand, the muzzle and the butt end up where weapons.js expects them (GUNS).
const P = { steel: '#3a3e45', black: '#1b1c1f', grip: '#2c2723', wood: '#7b4a26', walnut: '#5d3820', tan: '#a8916b', chrome: '#9aa1a8', olive: '#4c5530', brass: '#b8893a', shell: '#a8322a', lens: '#16405c', teal: '#1f7f86' };
const row = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const RECIPES = {
  pistol: {
    s: 0.115, y: -0.036, z: 0,
    parts: [
      ['pFrame', { cols: [P.black, P.grip] }],
      ['pSlide', { cols: [P.steel, P.chrome, P.black] }],
      // a little lamp under the barrel
      ['flash', { at: [0.9, 0.2, 0], rot: [PI, 0, 0], k: 0.85, cols: [P.black, '#dfe8d0'] }],
    ],
  },
  revolver: {
    s: 0.155, y: -0.042, z: 0.006,
    parts: [
      ['rBody', { cols: [P.chrome, P.grip] }],
      ['rDrum', { cols: [P.steel] }],
      ['rGrip', { at: [-0.03, 0.02, 0], k: [1, 1, 0.95], cols: [P.wood] }],
      // the ring for a lanyard
      ['nut', { at: [-0.1, -0.3, 0], from: 'c', k: 0.35, cols: [P.brass, P.brass] }],
    ],
  },
  smg: {
    s: 0.115, y: -0.019, z: 0,
    parts: [
      ['sBody', { cols: [P.black] }],
      ['sFore', { cols: [P.grip] }],
      ['sMag', { at: [0, -0.04, 0], cols: [P.steel] }],
      ['sStock', { at: [-0.05, -0.15, 0], k: [1.1, 1, 1], cols: [P.steel] }],
      ['silShort', { at: [2.08, 0.47, 0], k: [0.62, 0.72, 0.72], cols: [P.steel] }],
    ],
  },
  shotgun: {
    s: 0.16, y: 0.002, z: 0,
    parts: [
      ['gRecv', { cols: [P.black, P.steel, P.steel] }],
      ['gStock', { at: [-0.16, 0.04, 0], k: [1.6, 1, 1], cols: [P.wood], paint: (x) => (x < -1.2 ? P.black : P.wood) }],
      ['gPump', { at: [-0.35, 0.04, 0], cols: [P.wood] }],
      // spare shells on the side
      ...row(5, (i) => ['silShort', { at: [0.42 + i * 0.16, -0.02, -0.17], rot: [0, 0, PI / 2], k: [0.3, 0.36, 0.36], light: true, paint: (x) => (x < 0.15 ? P.brass : P.shell) }]),
    ],
  },
  rifle: {
    s: 0.16, y: -0.061, z: 0,
    parts: [
      ['aBody', { paint: (x, y) => (x > 1.12 && x < 2.25 ? P.tan : x < 0.25 && y < 0.3 ? P.tan : P.black) }],
      ['aStock', { at: [-0.34, 0.16, 0], k: [0.82, 1, 1], cols: [P.tan, P.black] }],
      ['kMag', { at: [-0.13, -0.16, 0], cols: [P.steel] }],
      ['vGrip', { at: [1.62, 0.08, 0], k: 0.95, cols: [P.tan] }],
      ['flash', { at: [2.0, 0.62, -0.2], rot: [-PI / 2, 0, 0], k: 0.6, cols: [P.black, '#dfe8d0'] }],
    ],
  },
  sniper: {
    s: 0.158, y: -0.03, z: 0,
    parts: [
      ['nStock', { k: [1.2, 1, 1], cols: [P.olive, P.black] }],
      ['nBarrel', { at: [0, 0.11, 0], cols: [P.black] }],
      ['scope2', { at: [0.62, 0.62, 0], k: 1.08, cols: [P.black, P.lens] }],
      ['silRib', { at: [5.35, 0.4, 0], k: [0.52, 0.72, 0.72], cols: [P.steel] }],
      // the two legs, folded forward under the barrel
      ['bipod', { at: [2.5, 0.16, 0], rot: [0, 0, PI / 2 - 0.05], k: [0.9, 0.9, 0.35], cols: [P.steel] }],
    ],
  },
  minigun: {
    s: 0.15, y: 0.09, z: 0,
    parts: [
      // the motor: a lorry's wheel pulled out into a drum, a nut behind and a ring in front
      ['wheel', { at: [0.8, 0, 0], from: 'c', k: [5.6, 1.7, 1.7], light: true, cols: [P.steel, P.black, P.steel, P.black, P.steel] }],
      ['nut', { at: [-0.45, 0, 0], from: 'c', rot: [0, 0, PI / 2], k: [3.4, 3.4, 3.2], cols: [P.black, P.black] }],
      ['tyre', { at: [1.95, 0, 0], from: 'c', k: [0.8, 1.45, 1.45], light: true, cols: [P.black] }],
      // the handle on top: a fore grip lying down, on two bolts
      ['vGrip', { at: [1.15, 0.76, 0], from: 'c', rot: [0, 0, PI / 2], k: [0.8, 1.9, 0.8], cols: [P.grip] }],
      ['bolt', { at: [0.62, 0.42, 0], k: [0.9, 1.4, 0.9], cols: [P.black, P.black] }],
      ['bolt', { at: [1.68, 0.42, 0], k: [0.9, 1.4, 0.9], cols: [P.black, P.black] }],
      ['vGrip', { at: [-0.02, -0.95, 0], from: 'c', rot: [0, 0, -0.15], k: [1, 1.3, 0.9], cols: [P.grip] }],
      // the ammunition: a skip, made tiny, with a belt of cartridges up to the gun
      ['skip', { at: [0.8, -0.95, -0.78], rot: [0, 0, 0], size: [1.45, 1.0, 0.6], cols: [P.olive, '#3d4526', '#333a20', P.olive] }],
      ...row(6, (i) => ['silShort', { at: [0.55, 0.02 + i * 0.07, -0.72 + i * 0.07], k: [0.5, 0.24, 0.24], light: true, cols: [P.brass] }]),
    ],
    spin: [
      ...row(6, (i) => ['silLong', { at: [2.05, Math.sin((i * PI) / 3) * 0.28, Math.cos((i * PI) / 3) * 0.28], k: [1.72, 0.47, 0.47], light: true, cols: [P.steel] }]),
      ['wheel', { at: [4.27, 0, 0], from: 'c', k: [0.85, 1.35, 1.35], light: true, cols: [P.black, P.steel, P.black, P.steel, P.black] }],
      ['wheel', { at: [6.13, 0, 0], from: 'c', k: [0.85, 1.35, 1.35], light: true, cols: [P.black, P.steel, P.black, P.steel, P.black] }],
    ],
  },
  launcher: {
    s: 0.15, y: 0, z: 0,
    parts: [
      ['silRib', { at: [0.75, 0.335, 0], k: [1.68, 1.45, 1.45], cols: [P.black] }],
      ['tyre', { at: [3.35, 0.335, 0], from: 'c', k: [0.9, 0.92, 0.92], light: true, cols: [P.steel] }],
      // the drum of a revolver, four times the size
      ['rDrum', { at: [0.45, 0.25, 0], from: 'c', k: [4.1, 3.1, 3.1], cols: [P.steel] }],
      ['aLower', { at: [-0.1, -0.12, 0], k: [0.9, 1, 1.1], cols: [P.black] }],
      ['wire', { at: [-0.2, 0.2, 0], k: [1.55, 1.15, 1.6], cols: [P.steel] }],
      ['sFore', { at: [0.55, -0.1, 0], cols: [P.grip] }],
      ['flash', { at: [1.3, 0.6, 0], k: 0.8, cols: [P.black, P.shell] }],
    ],
  },
  rpg: {
    s: 0.15, y: 0.11, z: 0,
    parts: [
      ['silLong', { at: [-3.62, 0, 0], k: [3.0, 1.84, 1.84], cols: [P.olive] }],
      ['tyre', { at: [-1, 0, 0], from: 'c', k: [1.9, 1.16, 1.16], light: true, cols: [P.black] }],
      ['tyre', { at: [3.7, 0, 0], from: 'c', k: [2.1, 1.14, 1.14], light: true, cols: [P.black] }],
      ['kGrip', { at: [-0.05, -0.68, 0], k: [1, 1.1, 1.2], cols: [P.wood, P.black] }],
      ['vGrip', { at: [1.6, -0.62, 0], from: 'c', k: [1, 1.05, 1], cols: [P.wood] }],
      // the sight stands beside the tube
      ['scope1', { at: [0.9, 0.36, -0.2], k: [0.6, 0.85, 0.85], cols: [P.black, P.lens] }],
      // the rocket in it
      ['silShort', { at: [4.1, 0, 0], k: [0.75, 1.25, 1.25], light: true, cols: [P.olive] }],
    ],
    cones: [[-0.72, -0.53, 0.068, 0.046, P.olive], [0.66, 0.8, 0.034, 0.07, '#59613a'], [0.8, 0.94, 0.07, 0.014, '#59613a'], [0.94, 0.965, 0.014, 0.01, P.brass]],
  },
};
export const hasGun = (kind) => !!RECIPES[kind];
const _g = new THREE.Matrix4(), _g2 = new THREE.Matrix4();
// which: 'all', 'body' (without the barrels that spin) or 'spin' (only those, around their own axis)
export function gun(gb, kind, { which = 'all', light = false, M = null } = {}) {
  const R = RECIPES[kind];
  const at = (y) => {
    // the pack's x (along the barrel) becomes the game's z
    _g.makeRotationY(-PI / 2).scale(_v.set(R.s, R.s, R.s)).setPosition(0, y, R.z);
    return M ? _g2.multiplyMatrices(M, _g) : _g;
  };
  const draw = (list, y) => {
    for (const [name, o] of list) add(gb, name, { from: 'o', ...o, light: light || o.light, M: at(y) });
  };
  if (which !== 'spin') {
    draw(R.parts, R.y);
    for (const [z0, z1, r0, r1, c] of R.cones || []) {
      _g.makeRotationX(PI / 2).setPosition(0, R.y, (z0 + z1) / 2);
      gb.addGeometry(new THREE.CylinderGeometry(r1, r0, z1 - z0, light ? 8 : 14), M ? _g2.multiplyMatrices(M, _g) : _g, C(c));
    }
  }
  if (R.spin && which !== 'body') draw(R.spin, which === 'spin' ? 0 : R.y);
}

// ------------------------------------------------------------------ in the street
const IRON = '#34383c', POLE = '#3f454b';
// a thin tube from a to b, for things seen from far away
function tube(g, a, b, r, c) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), L = d.length();
  const M = new THREE.Matrix4().compose(A.addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), ONE);
  g.addGeometry(new THREE.CylinderGeometry(r, r, L, 5, 1, true), M, C(c));
}
// a street light: the pole at the origin, the arm towards +x
// (far: from a distance, without the small things and with about a third of the triangles; the same for the others)
export function lamp(far = false) {
  const g = new GB(true);
  if (far) {
    tube(g, [0, 0, 0], [0, 1.9, 0], 0.15, POLE);
    tube(g, [0, 1.9, 0], [0, 6.7, 0], 0.07, POLE);
    tube(g, [0, 6.7, 0], [0.32, 7.35, 0], 0.07, POLE);
    tube(g, [0.32, 7.35, 0], [1.2, 7.58, 0], 0.07, POLE);
    add(g, 'slab', { at: [1.64, 7.54, 0], size: [0.96, 0.2, 0.42], cols: [IRON] });
  } else add(g, 'lampPole', { from: 'o', rot: [0, PI, 0], k: [8.9, 8.1, 7], warp: (v) => v[1] < 6.2 && slim(0.58)(v), cols: [POLE, IRON, '#4a5157', '#2f3337', '#2f3337'] });
  if (!far) g.cyl(0, 0, 0, 0.24, 0.2, 0.12, C(IRON), 7);
  // a pink pennant on two arms
  if (!far) for (const y of [4.1, 5.5]) add(g, 'slab', { at: [-0.34, y, 0], size: [0.66, 0.05, 0.05], cols: [IRON] });
  add(g, 'awning', { at: [-0.42, 4.13, 0], rot: [0, 0, 0], size: [0.46, 1.38, 0.03], paint: (x, y) => (y > 0.37 ? '#ff8fb1' : '#f2668f') });
  // the box with the fuses
  if (!far) add(g, 'slab', { at: [0, 1.25, 0.15], size: [0.2, 0.36, 0.1], cols: ['#59626a'] });
  return g.geometry();
}
// the glass under the lamp head
export function lampLens() {
  const g = new THREE.SphereGeometry(1, 8, 2, 0, PI * 2, PI / 2, PI / 2);
  g.scale(0.36, 0.1, 0.17);
  g.translate(1.95, 7.55, 0);
  return g;
}
// a mast with traffic lights: the pole at the origin, the arm along +x, the lamps face -z (lenses: where they shine)
export function signal(lenses, far = false) {
  const g = new GB(true);
  const yellow = '#d8a62a', back = '#1f2124';
  if (far) {
    tube(g, [0, 0, 0], [0, 1.4, 0], 0.16, '#5c6268');
    tube(g, [0, 1.4, 0], [0, 5.4, 0], 0.1, '#5c6268');
    tube(g, [0, 5.4, 0], [0.6, 5.95, 0], 0.1, '#5c6268');
    tube(g, [0.6, 5.95, 0], [6.3, 6.02, 0], 0.09, '#5c6268');
  } else add(g, 'sigPole', { from: 'o', rot: [0, PI, 0], k: [8.55, 6.5, 5.6], warp: (v) => v[1] < 4.6 && slim(0.62)(v), cols: ['#5c6268', '#484d52'] });
  if (!far) g.cyl(0, 0, 0, 0.27, 0.23, 0.14, C('#484d52'), 7);
  const [x, y1] = lenses[0], y0 = lenses[2][1], my = (y0 + y1) / 2 + 0.15;
  // a dark plate behind, the yellow box and a hood over every lamp
  add(g, 'plate', { at: [x, my, 0.2], from: 'c', rot: [PI / 2, 0, 0], size: [0.86, 0.06, 1.5], cols: [back, back, back, back] });
  add(g, 'sigHead', { at: [x, my, 0.03], from: 'c', rot: [0, PI, 0], size: [0.46, 1.26, 0.3], cols: [yellow, yellow, yellow] });
  if (!far) for (const [lx, ly] of lenses) add(g, 'awning', { at: [lx, ly + 0.3, -0.24], rot: [0.12, PI, 0], size: [0.34, 0.04, 0.24], cols: [back, back] });
  // the name of the street, and the button and the lamp for people on foot
  if (!far) add(g, 'slab', { at: [1.5, 5.15, 0.02], from: 'c', rot: [PI / 2, 0, 0], size: [1.75, 0.05, 0.42], cols: ['#e9efe9'] });
  add(g, 'slab', { at: [1.5, 5.15, 0], from: 'c', rot: [PI / 2, 0, 0], size: [1.66, 0.07, 0.34], cols: ['#1f6f43'] });
  if (far) return g.geometry();
  add(g, 'sigBox', { at: [0.02, 2.5, -0.1], rot: [0, PI, 0], k: 4.2, cols: [yellow, yellow, '#1f6f43', yellow, '#6a7076', back, yellow, back] });
  // a camera on the arm
  add(g, 'flash', { at: [3.6, 6.08, 0], rot: [0, PI / 2, 0], k: 1.15, light: true, cols: ['#d9dcde', '#101418'] });
  return g.geometry();
}
// a bench along x, people face +z
export function bench(far = false) {
  const g = new GB(true);
  const wood = '#a8713f', iron = '#2b2d30';
  // the seat and the back of a kitchen bench, stretched, on a cast iron frame that was the butt of a gun
  add(g, 'bench', { size: [1.8, 0.95, 0.5], k: [1.9, 0, 0], paint: (x, y) => (y > 0.19 ? (y > 0.35 ? '#b57d49' : wood) : iron), at: [0, 0, -0.03] });
  if (far) return g.geometry();
  for (const s of [-1, 1]) {
    add(g, 'wire', { at: [s * 0.82, 0.66, -0.22], from: 'o', rot: [0, PI / 2, 0], k: [0.27, 0.27, 0.5], light: true, cols: [iron] });
    add(g, 'slab', { at: [s * 0.82, 0.68, 0], size: [0.07, 0.035, 0.46], cols: ['#b57d49'] });
  }
  add(g, 'slab', { at: [0, 0.8, -0.2], from: 'c', rot: [PI / 2, 0, 0], size: [0.24, 0.025, 0.07], cols: ['#c9a14a'] });
  return g.geometry();
}
export function bin() {
  const g = new GB(true);
  add(g, 'trashcan', { size: [0.6, 1.02, 0.6], cols: ['#1f7f78', '#22303a'] });
  g.cyl(0, 0, 0, 0.33, 0.31, 0.07, C('#22303a'), 8);
  add(g, 'bag', { at: [0, 0.9, 0.06], size: [0.34, 0.14, 0.34], cols: ['#e9e6dc'] });
  add(g, 'slab', { at: [0, 0.5, 0.25], from: 'c', rot: [PI / 2, 0, 0], size: [0.22, 0.03, 0.26], cols: ['#f3efe2'] });
  return g.geometry();
}
export function hydrant() {
  const g = new GB(true);
  add(g, 'hydrant', { size: [0.46, 0.74, 0.44], cols: ['#e0b52c', '#f0cf5a'] });
  for (const s of [-1, 1]) add(g, 'nut', { at: [s * 0.24, 0.43, 0], from: 'c', rot: [0, 0, PI / 2], size: [0.14, 0.07, 0.14], cols: ['#3f6fa8', '#3f6fa8'] });
  add(g, 'bolt', { at: [0, 0.71, 0], size: [0.09, 0.11, 0.09], cols: ['#3f6fa8', '#3f6fa8'] });
  return g.geometry();
}
// stripes of colour around the middle of a parasol
const wedge = (cs, n) => (x, y, z) => cs[Math.floor(((Math.atan2(z, x * 1.15) / PI + 1) / 2) * n) % cs.length];
// two canopies over each other, the upper one turned: a parasol with a vent
function canopy(g, r, y, h, cs) {
  add(g, 'shadeB', { at: [0, y, 0], size: [r * 2, h * 0.94, r * 2], paint: wedge(cs, 6) });
  add(g, 'shadeA', { at: [0, y + h * 0.66, 0], rot: [0, PI / 6, 0], size: [r * 0.8, h * 0.5, r * 0.8], cols: [cs[1] || cs[0], cs[1] || cs[0], cs[1] || cs[0]] });
  g.cyl(0, y + h * 1.12, 0, 0.05, 0.015, 0.12, C('#e8e2d8'), 5);
}
export function umbrella(cs) {
  const g = new GB(true);
  g.cyl(0, 0, 0, 0.032, 0.028, 2.3, C('#e8e2d8'), 5);
  canopy(g, 1.28, 2.0, 0.46, cs);
  return g.geometry();
}
// a sun bed: the head towards +z
export function lounger(c, far = false) {
  const g = new GB(true);
  const white = '#f2f0ea';
  if (far) add(g, 'slab', { at: [0, 0.16, -0.18], size: [0.68, 0.07, 1.5], cols: [white] });
  else add(g, 'tableCoffeeGlass', { at: [0, 0, -0.18], size: [0.68, 0.24, 1.5], k: [1.1, 0, 1.3], cols: [white] });
  // the mattress: long sofa cushions side by side, the last one raised
  for (let i = 0; i < 2; i++) add(g, 'pillowBlueLong', { at: [0, 0.27, -0.6 + i * 0.64], from: 'c', rot: [PI / 2, 0, 0], size: [0.64, 0.66, 0.11], cols: [c] });
  add(g, 'pillowBlueLong', { at: [0, 0.5, 0.62], from: 'c', rot: [PI / 2 - 0.75, 0, 0], size: [0.64, 0.72, 0.11], cols: [c] });
  if (!far) add(g, 'pillowLong', { at: [0, 0.69, 0.74], from: 'c', rot: [PI / 2 - 0.75, 0, 0], size: [0.46, 0.2, 0.1], cols: ['#fffaf0'] });
  add(g, 'slab', { at: [0, 0.38, 0.84], rot: [-0.9, 0, 0], size: [0.6, 0.04, 0.5], cols: [white] });
  if (!far) for (const s of [-1, 1]) add(g, 'tyre', { at: [s * 0.34, 0.11, 0.48], from: 'c', size: [0.06, 0.22, 0.22], light: true, cols: ['#3b4248'] });
  return g.geometry();
}
// a round table with two chairs (at x = -0.65 and 0.65) under a parasol
// (only: 't' just the table and the parasol, -1 or 1 just one chair: when a car sends it flying)
export function cafeSet(c, far = false, only = null) {
  const g = new GB(true);
  const metal = '#3a3d40';
  if (only === null || only === 't') add(g, 'tableRound', { size: [0.84, 0.76, 0.84], paint: (x, y) => (y > 0.05 ? '#efece4' : metal) });
  for (const s of [-1, 1]) {
    if (only === null || only === s) add(g, 'chairModernCushion', { at: [s * 0.68, 0, 0], rot: [0, (-s * PI) / 2, 0], size: [0.44, 0.9, 0.44], cols: [metal, C(c).r > 0.9 && C(c).g > 0.9 ? '#2ec4b6' : c] });
    if (!far && only === null) add(g, 'silShort', { at: [s * 0.2, 0.76, s * 0.1], from: 'b', rot: [0, 0, 0], size: [0.08, 0.1, 0.08], light: true, cols: [s > 0 ? '#ffffff' : '#ffb84a'] });
  }
  if (only !== null && only !== 't') return g.geometry();
  g.cyl(0, 0.74, 0, 0.028, 0.028, 1.9, C('#d9dcde'), 6);
  canopy(g, 1.3, 2.46, 0.46, [c, C(c).r > 0.9 && C(c).g > 0.9 ? '#ffe3b8' : '#ffffff']);
  return g.geometry();
}
// a lifeguard's hut on stilts, facing +x (the sea)
export function lifeguard(c, far = false) {
  const g = new GB(true);
  const white = '#f3eee4', trim = '#ff6a5e', light = C(c).clone().lerp(new THREE.Color('#ffffff'), 0.45);
  // the legs: the crossed legs of a garden table, stood on end to end
  for (const z of [-1.05, 1.05]) {
    if (!far) add(g, 'tableCross', { at: [0.05, 0, z], size: [2.7, 1.82, 0.5], cols: [white] });
    else for (const s of [-1, 1]) tube(g, [0.05 - s * 1.2, 0, z], [0.05 + s * 1.2, 1.82, z], 0.08, white);
  }
  add(g, 'slab', { at: [0.1, 1.78, 0], size: [3.1, 0.18, 2.9], cols: [white] });
  // the cabin: panelled walls around a plain core
  g.box(-1.16, 1.95, -1.16, 1.16, 3.9, 1.16, C(c));
  if (!far) for (const [x, z, r] of [[0, -1.17, PI], [0, 1.17, 0], [-1.17, 0, -PI / 2]])
    for (const o of [-0.58, 0.58]) add(g, 'paneling', { at: [x + (x ? 0 : o), 1.95, z + (z ? 0 : o)], rot: [0, r, 0], size: [1.16, 1.95, 0.08], cols: [o < 0 === (r === 0) ? light : c] });
  // the window to the sea with a raised shutter, and a counter under it
  g.box(1.15, 2.72, -0.82, 1.2, 3.5, 0.82, C('#26485c'));
  add(g, 'awning', { at: [1.36, 3.5, 0], rot: [0.5, PI / 2, 0], size: [1.9, 0.07, 0.62], cols: [trim, '#ffffff'] });
  add(g, 'slab', { at: [1.3, 2.6, 0], size: [0.34, 0.07, 1.9], cols: [white] });
  // the roof: a parasol's canopy pulled out over the corners
  add(g, 'overhang', { at: [0, 3.84, 0], size: [2.9, 0.2, 2.9], cols: [white, white, white] });
  add(g, 'shadeB', { at: [0, 4.0, 0], size: [3.2, 0.85, 3.2], paint: wedge([trim, '#ffffff'], 6) });
  // the rail in front
  for (const z of [-1.3, 1.3]) add(g, 'slab', { at: [1.4, 2.72, z], size: [0.5, 0.06, 0.06], cols: [white] });
  for (const z of [-1.35, -0.45, 0.45, 1.35]) g.cyl(1.58, 1.95, z, 0.035, 0.035, 0.8, C(white), 6);
  add(g, 'slab', { at: [1.58, 2.72, 0], size: [0.08, 0.06, 2.85], cols: [white] });
  // the stairs down to the sand
  if (far) for (let i = 0; i < 6; i++) g.box(-3.75 + i * 0.44, i * 0.3, -0.45, -3.31 + i * 0.44, i * 0.3 + 0.12, 0.45, C(white));
  else add(g, 'stairsOpen', { at: [-2.55, 0, 0], rot: [0, 0, 0], size: [2.7, 1.85, 1.0], light: true, cols: [white, '#e0d6c4', white] });
  // a life ring, a rescue board, a loudspeaker and the flag
  if (!far) add(g, 'tyre', { at: [0.3, 2.95, 1.26], from: 'c', rot: [0, PI / 2, 0], size: [0.14, 0.72, 0.72], light: true, paint: (x, y, z) => (Math.abs(Math.atan2(y, z)) % (PI / 2) < 0.5 ? '#ffffff' : '#ff5a46') });
  g.ball(0.2, 2.75, -1.27, 0.98, 0.22, 0.045, C('#ffd23f'), 10);
  if (!far) add(g, 'lampWall', { at: [1.0, 4.25, 0.9], rot: [0, PI / 2, 0], k: 2.4, cols: ['#d9dcde', '#6a7076'] });
  g.cyl(1.4, 4.1, 1.2, 0.03, 0.03, 2.1, C('#dddddd'), 6);
  add(g, 'awning', { at: [1.4, 5.55, 1.6], rot: [0, PI / 2, 0], size: [0.76, 0.52, 0.02], cols: ['#ff4040', '#ff4040'] });
  return g.geometry();
}
// a food truck: the cab towards +x, the hatch on the +z side
export function foodTruck(c) {
  const g = new GB(true);
  const dk = dark(c, 0.72), cream = '#fff4e0', T = (o) => ({ rot: [0, PI / 2, 0], ...o });
  // the delivery van's groups: chassis, box roof, grey, box sides, black, light, white, lamps
  add(g, 'truck', T({ at: [0, 0.3, 0], size: [2.1, 2.65, 5.6], cols: ['#4a4f55', c, '#9aa1a8', c, '#22272c', '#bfe0ea', cream, '#ffe9a0'] }));
  for (const x of [-1.62, 1.72])
    for (const s of [-1, 1]) add(g, 'wheel', { at: [x, 0.42, s * 0.88], from: 'c', rot: [0, (s * -PI) / 2, 0], size: [0.34, 0.84, 0.84], light: true, cols: ['#202226', '#e8e4da', '#cfcac0', '#ffffff', '#55595e'] });
  add(g, 'truckDoor', T({ at: [-2.76, 0.72, 0], size: [1.55, 1.95, 0.14], cols: [dk, cream, cream] }));
  // the hatch: dark inside, a counter, and the flap held up by a striped awning
  g.box(-2.3, 1.3, 1.0, 0.75, 2.3, 1.07, C('#20262c'));
  g.box(-2.2, 1.34, 1.06, 0.65, 1.62, 1.075, C('#ffcf7a'));
  add(g, 'slab', { at: [-0.78, 1.2, 1.28], size: [3.3, 0.09, 0.56], cols: ['#d9c3a0'] });
  for (let i = 0; i < 7; i++) add(g, 'awning', { at: [-2.18 + i * 0.465, 2.28, 1.52], rot: [0.42, 0, 0], size: [0.465, 0.1, 1.0], cols: i % 2 ? [cream, cream] : [dk, dk] });
  // what they cook with
  add(g, 'kitchenCoffeeMachine', { at: [-1.9, 1.28, 1.2], size: [0.4, 0.42, 0.34], light: true, cols: ['#8d969c', '#dfeaec', '#ffffff'] });
  add(g, 'kitchenBlender', { at: [0.4, 1.28, 1.25], size: [0.22, 0.4, 0.2], light: true, cols: ['#ff9f6b', '#8d969c'] });
  for (let i = 0; i < 3; i++) g.cyl(-0.9 + i * 0.16, 1.29, 1.36, 0.045, 0.045, 0.2, C(['#d8342b', '#f2b632', '#4f8f3f'][i]), 6);
  // on the roof: the cooker hood's chimney, a cooler and the sign
  add(g, 'hoodLarge', { at: [-1.9, 2.86, -0.2], size: [0.8, 0.62, 0.7], cols: ['#a7adb2', '#a7adb2'] });
  ac(g, { at: [-0.2, 2.86, -0.35], size: [0.9, 0.42, 0.8] });
  add(g, 'sigHead', { at: [-0.75, 3.22, 0.72], from: 'c', rot: [0, 0, PI / 2], size: [0.56, 2.2, 0.16], cols: [dk, cream, dk] });
  // a gas bottle behind and the menu beside the hatch
  add(g, 'silShort', { at: [-2.78, 0.62, 0.5], from: 'b', rot: [0, 0, PI / 2], size: [0.6, 0.3, 0.3], light: true, cols: ['#e8e4da'] });
  add(g, 'paneling', { at: [1.05, 1.25, 1.05], size: [0.42, 0.95, 0.06], cols: ['#2b3a34'] });
  return g.geometry();
}

// ------------------------------------------------------------------ on the houses
// an air conditioner: a rounded box with a big nut for the ring around its fan. up: the fan is on top
// (at: the middle of its foot), otherwise it is in front, towards -z (at: its middle)
export function ac(g, { at, size, M, c = '#c9cdd0', up = true }) {
  const [w, h, l] = size, d = '#4f555a', r = Math.min(w, up ? l : h) * 0.78;
  if (up) {
    add(g, 'slab', { M, at, size, cols: [c] });
    add(g, 'nut', { M, at: [at[0], at[1] + h - 0.01, at[2]], size: [r, 0.07, r], cols: [d, d] });
  } else {
    add(g, 'slab', { M, at, from: 'c', size, cols: [c] });
    add(g, 'nut', { M, at: [at[0] - w * 0.14, at[1], at[2] - l / 2], from: 'c', rot: [PI / 2, 0, 0], size: [r, 0.05, r], cols: [d, d] });
  }
}
// a wooden water tank on legs
export function waterTower(g, x, y, z, k, wood, M) {
  add(g, 'tower', { M, at: [x, y, z], k, cols: ['#4e565c', wood, '#6c757b', '#5b6369'] });
  add(g, 'silLong', { M, at: [x + 0.27 * k, y + 0.2 * k, z], rot: [0, 0, PI / 2], k: [k * 0.15, k * 0.1, k * 0.1], from: 'c', light: true, cols: ['#8d969c'] });
}
// one stripe of a shop's awning: w wide, leaning out d from the wall (towards +z) at the top y
export function awning(g, x, y, w, d, c, M) {
  add(g, 'awning', { M, at: [x, y - 0.2, d / 2], rot: [0.24, 0, 0], size: [w, 0.2, d * 1.03], cols: [c, dark(c, 0.8)] });
}

// ------------------------------------------------------------------ furniture (interiors.js)
// M: from the piece's own coordinates (its front towards -z) to the world; f, s, e: painted, shiny, lit
const back = (o) => ({ ...o, rot: [o.rot ? o.rot[0] : 0, PI + (o.rot ? o.rot[1] : 0), 0] });
export const Furniture = {
  sofa(K, w, c, cushion) {
    const big = w > 1.9;
    add(K.f, big ? 'loungeDesignSofa' : 'loungeSofa', back({ M: K.M, size: [w, 0.86, 0.9], k: [1.7, 0, 0], cols: [c, big ? '#8d969c' : '#3a2a1a'] }));
    add(K.f, 'pillowLong', { M: K.M, at: [-w / 2 + 0.47, 0.68, 0.12], from: 'c', rot: [0.3, 0.2, 0], size: [0.44, 0.34, 0.14], cols: [cushion] });
    add(K.f, 'pillowLong', { M: K.M, at: [w / 2 - 0.47, 0.66, 0.12], from: 'c', rot: [0.3, -0.3, 0.1], size: [0.4, 0.3, 0.13], cols: [dark(c, 0.75)] });
  },
  armchair(K, c) {
    add(K.f, 'loungeChair', back({ M: K.M, size: [0.84, 0.88, 0.8], cols: [c, '#3a2a1a'] }));
    add(K.f, 'pillowLong', { M: K.M, at: [0, 0.66, 0.1], from: 'c', rot: [0.3, 0, 0], size: [0.38, 0.28, 0.12], cols: [dark(c, 0.75)] });
  },
  chair(K, c, h, hasBack) {
    const leg = dark(c, 0.7), hex = C(c).getHex(), kind = ((hex >> 16) + (hex >> 8) + hex) % 3; // (chairs of one colour are a set)
    if (!hasBack) return add(K.f, 'benchCushionLow', { M: K.M, size: [0.42, h, 0.42], cols: [leg, c, leg] });
    if (kind === 1) add(K.f, 'chairRounded', back({ M: K.M, size: [0.43, h + 0.44, 0.43], light: true, paint: (x, y) => (y > 0.18 ? c : leg) }));
    else add(K.f, kind ? 'chairCushion' : 'chairModernCushion', back({ M: K.M, size: [0.43, h + 0.44, 0.43], light: true, cols: [leg, c] }));
  },
  stool(K, c, h) {
    add(K.f, 'stoolBar', { M: K.M, size: [0.4, h, 0.4], light: true, cols: ['#8d969c', c] });
  },
  table(K, w, d, c, h) {
    const leg = dark(c, 0.75), cross = w > 1.3 && d > 0.65;
    add(K.f, cross ? 'tableCross' : 'table', { M: K.M, size: [w, h, d], k: [Math.min(1.7, w / 0.86), 0, Math.min(1.7, d / 0.46)], paint: (x, y) => (y > (cross ? 0.3 : 0.28) ? c : leg) });
  },
  roundTable(K, rad, c, h) {
    add(K.f, 'tableRound', { M: K.M, size: [rad * 2.1, h, rad * 2.1], paint: (x, y) => (y > 0.05 ? c : '#2f2f2f') });
  },
  plant(K, big, pot, leaf) {
    if (big) add(K.f, 'pottedPlant', { M: K.M, size: [0.56, 1.35, 0.56], cols: [leaf, pot, '#4a3524'] });
    else add(K.f, C(pot).getHex() & 8 ? 'plantSmall1' : 'plantSmall3', { M: K.M, size: [0.42, 0.72, 0.42], cols: [pot, leaf] });
  },
  lampFloor(K) {
    add(K.f, 'lampRoundFloor', { M: K.M, size: [0.4, 1.64, 0.4], cols: ['#fff1cf', '#33373b'], to: [K.e, K.s] });
  },
  tv(K, w, y, screen, on) {
    add(K.s, 'televisionModern', back({ M: K.M, at: [0, y - 0.04, 0], size: [w, w * 0.62, 0.16], cols: ['#16181a', screen], to: [K.s, on ? K.e : K.s] }));
  },
  tvStand(K, w, c) {
    add(K.f, 'cabinetTelevisionDoors', back({ M: K.M, size: [w, 0.49, 0.45], k: [1.5, 0, 0], light: true, cols: [c, '#c8c0b0'] }));
    add(K.f, 'speaker', back({ M: K.M, at: [-w / 2 + 0.1, 0.49, 0.06], size: [0.15, 0.42, 0.16], light: true, cols: [dark(c, 0.8), '#2a2d30'] }));
  },
  coffeeTable(K, w, d, c, book) {
    add(K.f, 'tableCoffee', { M: K.M, size: [w, 0.42, d], paint: (x, y) => (y > 0.19 ? c : dark(c)) });
    add(K.f, 'books', { M: K.M, at: [-0.05, 0.42, 0], rot: [0, 0.4, 0], size: [0.22, 0.14, 0.16], cols: [book, '#f4efe6', dark(book), '#ffffff'] });
  },
  // the front and the top of a shop's counter: kitchen bars side by side
  counter(K, L, c, top, h) {
    const n = Math.max(1, Math.round(L / 0.8));
    for (let i = 0; i < n; i++) add(K.f, 'kitchenBar', back({ M: K.M, at: [-L / 2 + ((i + 0.5) * L) / n, 0, -0.01], size: [L / n, h, 0.74], cols: [c, top, dark(c, 0.8)] }));
  },
  register(K, x, z, h) {
    add(K.s, 'computerScreen', { M: K.M, at: [x, h, z], rot: [0, 0, 0], size: [0.38, 0.34, 0.14], cols: ['#2a2d30', '#8fd0ff'], to: [K.s, K.e] });
    add(K.s, 'computerKeyboard', { M: K.M, at: [x, h, z + 0.17], size: [0.32, 0.03, 0.13], cols: ['#3a3e42'] });
    add(K.s, 'toaster', { M: K.M, at: [x + 0.28, h, z + 0.04], size: [0.16, 0.12, 0.16], cols: ['#dfe3e6', '#3a3e42'] });
  },
  // cabinets along a wall: left is where it starts, then the places of the sink, the cooker and the fridge (x)
  kitchen(K, { left, end, sink, hob, right, cab, top, fridge, uppers }) {
    const at = (x0, x1, name, o) => add(K.f, name, back({ M: K.M, at: [(x0 + x1) / 2, o.y || 0, o.z || 0], light: name === 'kitchenStove', ...o, size: [x1 - x0, o.h, o.d || 0.63] }));
    const steel = '#b8bec2', door = dark(cab, 0.85);
    const s0 = Math.max(left, Math.min(sink - 0.3, hob - 0.9)), s1 = s0 + 0.6;
    at(s0, s1, 'kitchenSink', { h: 0.99, cols: [cab, steel, top, door, steel] });
    at(hob - 0.3, hob + 0.3, 'kitchenStove', { h: 0.92, cols: ['#2a2d30', '#3a3e42', '#151719', '#d9dcde'] });
    let i = 0;
    for (const [a, b] of [[left, s0], [s1, hob - 0.3], [hob + 0.3, end]]) {
      const n = Math.round((b - a) / 0.6) || (b - a > 0.04 ? 1 : 0);
      for (let j = 0; j < n; j++) at(a + ((b - a) * j) / n, a + ((b - a) * (j + 1)) / n, i++ % 2 || (b - a) / n < 0.35 ? 'kitchenCabinet' : 'kitchenCabinetDrawer', { h: 0.91, cols: [cab, top, door] });
    }
    add(K.s, 'hoodLarge', back({ M: K.M, at: [hob, 1.52, 0.1], size: [0.66, 0.78, 0.4], cols: [steel, steel] }));
    if (uppers)
      for (const [a, b] of [[left, hob - 0.4], [hob + 0.4, end]]) {
        const n = Math.round((b - a) / 0.7);
        for (let j = 0; j < n; j++) at(a + ((b - a) * j) / n, a + ((b - a) * (j + 1)) / n, 'kitchenCabinetUpperDouble', { y: 1.5, z: 0.14, h: 0.7, d: 0.34, cols: [cab, door, steel] });
      }
    add(K.s, 'kitchenFridgeLarge', back({ M: K.M, at: [(right + end) / 2 + 0.01, 0, 0.02], size: [right - end - 0.02, 1.86, 0.66], light: true, cols: [fridge, '#6a7076'] }));
    // something on the worktop
    if (hob - 0.3 - s1 > 0.3) add(K.s, 'toaster', back({ M: K.M, at: [(s1 + hob - 0.3) / 2, 0.91, 0.1], size: [0.28, 0.2, 0.17], cols: [fridge, '#3a3e42'] }));
    if (end - hob > 0.75) add(K.s, 'kitchenMicrowave', back({ M: K.M, at: [end - 0.28, 0.91, 0.08], size: [0.46, 0.28, 0.34], light: true, cols: ['#e8eaec', '#2a2d30', '#2a2d30'] }));
  },
  bed(K, w, c, wood, pillow) {
    const two = w > 1.2;
    add(K.f, two ? 'bedDouble' : 'bedSingle', back({ M: K.M, size: [w + 0.06, 0.84, 2.08], cols: two ? [wood, '#f6f4ef', c, pillow] : [wood, c, '#f6f4ef', pillow] }));
    add(K.f, 'pillowBlueLong', { M: K.M, at: [0, 0.68, 0.42], from: 'c', rot: [0.9, 0, 0], size: [w * 0.5, 0.26, 0.13], cols: [dark(c, 0.7)] });
  },
  nightstand(K, c, lamp) {
    add(K.f, 'cabinetBedDrawer', back({ M: K.M, size: [0.5, 0.52, 0.42], light: true, cols: [c, '#c8c0b0', '#c8c0b0'] }));
    if (lamp) add(K.f, C(c).getHex() & 16 ? 'lampSquareTable' : 'lampRoundTable', { M: K.M, at: [0, 0.52, 0.02], size: [0.28, 0.44, 0.28], cols: ['#fff1cf', '#8d969c'], to: [K.e, K.s] });
  },
  wardrobe(K, w, c) {
    add(K.f, 'bookcaseClosedDoors', back({ M: K.M, size: [w, 2.05, 0.62], cols: [c, '#c8c0b0'] }));
    add(K.f, 'carton', { M: K.M, at: [-w * 0.18, 2.05, 0.02], size: [0.42, 0.24, 0.36] });
  },
  computer(K, y, screen) {
    add(K.s, 'computerScreen', back({ M: K.M, at: [0, y, 0.14], size: [0.58, 0.42, 0.18], cols: ['#2a2a2a', screen], to: [K.s, K.e] }));
    add(K.s, 'computerKeyboard', back({ M: K.M, at: [0, y, -0.1], size: [0.4, 0.03, 0.15], cols: ['#3a3e42'] }));
  },
  deskChair(K, c) {
    add(K.f, 'chairDesk', back({ M: K.M, size: [0.56, 0.98, 0.56], light: true, cols: [c, '#33373b'] }));
  },
  salonChair(K) {
    add(K.f, 'chairDesk', back({ M: K.M, size: [0.62, 1.16, 0.62], light: true, cols: ['#2a2a2a', '#b9bfc3'], to: [K.f, K.s] }));
    add(K.f, 'pillowLong', { M: K.M, at: [0, 1.18, 0.2], from: 'c', size: [0.3, 0.16, 0.1], cols: ['#2a2a2a'] });
    add(K.s, 'slab', { M: K.M, at: [0, 0.14, -0.34], size: [0.34, 0.04, 0.18], cols: ['#b9bfc3'] });
  },
  bathtub(K) {
    add(K.f, 'bathtub', back({ M: K.M, size: [1.6, 0.58, 0.76], light: true, cols: ['#fbfbf9', '#c0c6ca'] }));
  },
  toilet(K) {
    add(K.f, 'toilet', back({ M: K.M, at: [0, 0, 0.07], size: [0.42, 0.8, 0.6], light: true, cols: ['#fbfbf9', '#9aa3a8'] }));
  },
  sink(K) {
    add(K.f, 'bathroomSinkSquare', back({ M: K.M, size: [0.64, 1.02, 0.5], light: true, cols: ['#fbfbf9', '#c0c6ca'] }));
  },
  crate(K) {
    add(K.f, 'carton', { M: K.M, size: [0.6, 0.5, 0.44], cols: ['#a07a50', '#b48c5e', '#8a6742', '#8a6742'] });
  },
  // two padded benches with high backs, facing each other
  booth(K, w, c) {
    for (const s of [-1, 1]) {
      add(K.f, 'slab', { M: K.M, at: [0, 0, s * 0.75], size: [w - 0.04, 0.34, 0.46], cols: [dark(c, 0.55)] });
      add(K.f, 'pillowBlueLong', { M: K.M, at: [0, 0.39, s * 0.74], from: 'c', rot: [PI / 2, 0, 0], size: [w, 0.5, 0.14], cols: [c] });
      add(K.f, 'slab', { M: K.M, at: [0, 0.3, s * 0.975], size: [w, 0.92, 0.07], cols: [dark(c, 0.55)] });
      const n = Math.max(3, Math.round(w / 0.24));
      for (let i = 0; i < n; i++) add(K.f, 'pillowBlueLong', { M: K.M, at: [-w / 2 + ((i + 0.5) * w) / n, 0.82, s * 0.91], from: 'c', rot: [0, 0, PI / 2], size: [0.72, w / n, 0.12], cols: [i % 2 ? '#f6efe0' : c] });
    }
  },
  padBench(K, w, c, cushion) {
    add(K.f, 'benchCushionLow', { M: K.M, size: [w, 0.45, 0.5], k: [1.1, 0, 0], cols: [c, cushion, c] });
  },
  planter(K, w, h, d, c) {
    add(K.f, 'skip', { M: K.M, size: [w, h, d], cols: [c, dark(c, 0.85), dark(c, 0.6), c] });
  },
};
