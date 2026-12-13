// Realistic bodies from a sculpted base mesh: "TOPOLOGY PRACTICE" by nguyenducthanhst16
// (https://sketchfab.com/3d-models/topology-practice-0adf49f7cad14f8080d236d90a293b90, CC BY 4.0).
// Changes made here: the model is re-posed (arms down, legs straight), rigged automatically to the
// game's 19-bone skeleton, smoothed with Loop subdivision and reshaped for every person
// (height, build, man / woman / child, face shape), with clothes, shoes and hair cut into the mesh.
import * as THREE from '../lib/three.min.js';

export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'shL', 'uarmL', 'farmL', 'handL', 'shR', 'uarmR', 'farmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
export const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 0, 16, 17];
const NB = BONES.length;
const SIDES = [[1, B.shL, B.uarmL, B.farmL, B.handL, B.thighL, B.shinL, B.footL], [-1, B.shR, B.uarmR, B.farmR, B.handR, B.thighR, B.shinR, B.footR]];

// ---------------------------------------------------------------- what was measured on the model
// (metres, after scaling it to 1.77 m, facing +z, +x is the model's left)
export const MODEL = {
  url: 'models/body/scene.gltf',
  height: 1.77,
  crotch: 0.82,
  chin: 1.555,
  tpose: {
    uarm: [0.185, 1.387, -0.085], farm: [0.405, 1.24, -0.102], hand: [0.58, 1.137, -0.006], tip: [0.69, 0.99, 0.07],
    thigh: [0.088, 0.875, 0.0], shin: [0.14, 0.49, -0.012], foot: [0.19, 0.095, -0.085], toe: [0.215, 0.01, 0.125],
  },
  // spine line (z of the body's middle at these heights)
  spineZ: [[0.9, 0.003], [1.06, 0.01], [1.23, -0.035], [1.45, -0.06], [1.58, -0.013]],
  head: { c: [0, 1.66, 0.0], r: [0.074, 0.1075, 0.1065] },
  face: { eye: [0.0325, 1.6565, 0.075], brow: [0.036, 1.673, 0.085], nose: [0, 1.6125, 0.1075], mouth: [0, 1.588, 0.093], chin: [0, 1.562, 0.083], jaw: [0.06, 1.585, 0.0], cheek: [0.055, 1.635, 0.06] },
};

// ---------------------------------------------------------------- glTF (positions + triangles only)
async function loadGLTF(url) {
  const gl = await (await fetch(url)).json();
  const base = url.slice(0, url.lastIndexOf('/') + 1);
  const bins = await Promise.all(gl.buffers.map(async (b) => new DataView(await (await fetch(base + b.uri)).arrayBuffer())));
  const read = (i) => {
    const a = gl.accessors[i], bv = gl.bufferViews[a.bufferView], dv = bins[bv.buffer];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const es = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1;
    const stride = bv.byteStride || n * es;
    const off0 = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const out = new Float64Array(a.count * n);
    for (let k = 0; k < a.count; k++)
      for (let j = 0; j < n; j++) {
        const o = off0 + k * stride + j * es;
        out[k * n + j] = a.componentType === 5126 ? dv.getFloat32(o, true) : a.componentType === 5125 ? dv.getUint32(o, true) : a.componentType === 5123 ? dv.getUint16(o, true) : dv.getUint8(o);
      }
    return out;
  };
  const P = [], I = [], keys = new Map();
  const v = new THREE.Vector3();
  const visit = (ni, parent) => {
    const node = gl.nodes[ni];
    const m = new THREE.Matrix4();
    if (node.matrix) m.fromArray(node.matrix);
    else m.compose(new THREE.Vector3(...(node.translation || [0, 0, 0])), new THREE.Quaternion(...(node.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(node.scale || [1, 1, 1])));
    const world = parent.clone().multiply(m);
    if (node.mesh !== undefined)
      for (const prim of gl.meshes[node.mesh].primitives) {
        const pos = read(prim.attributes.POSITION), idx = read(prim.indices);
        const remap = [];
        for (let k = 0; k < pos.length / 3; k++) {
          v.set(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]).applyMatrix4(world);
          // weld: the model comes in two pieces that share their edge vertices
          const key = Math.round(v.x * 2e4) + ',' + Math.round(v.y * 2e4) + ',' + Math.round(v.z * 2e4);
          if (!keys.has(key)) {
            keys.set(key, P.length / 3);
            P.push(v.x, v.y, v.z);
          }
          remap.push(keys.get(key));
        }
        for (let k = 0; k < idx.length; k++) I.push(remap[idx[k]]);
      }
    for (const c of node.children || []) visit(c, world);
  };
  for (const n of gl.scenes[gl.scene || 0].nodes) visit(n, new THREE.Matrix4());
  return { P: Float64Array.from(P), I: Uint32Array.from(I) };
}

// ---------------------------------------------------------------- small vector helpers
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function segDist(p, a, b) {
  const ab = sub(b, a), t = clamp01(dot(sub(p, a), ab) / (dot(ab, ab) || 1));
  return len(sub(p, add(a, mul(ab, t))));
}
const lerpTable = (tab, x) => {
  if (x <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (x <= tab[i][0]) return tab[i - 1][1] + ((x - tab[i - 1][0]) / (tab[i][0] - tab[i - 1][0])) * (tab[i][1] - tab[i - 1][1]);
  return tab[tab.length - 1][1];
};

// ---------------------------------------------------------------- the template (prepared once)
export let TEMPLATE = null;

// skeletonFor(spec) -> { J, Bh, k, headH, armDir(s) ... } from human.js, so that the body uses the same joints as the animation
export async function loadBodyTemplate({ skeletonFor, levels = 1, url = MODEL.url }) {
  const { P, I } = await loadGLTF(url);
  const n = P.length / 3;
  // normalise: feet on the ground, 1.77 m tall, centred left-right
  let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < n; i++) {
    y0 = Math.min(y0, P[i * 3 + 1]);
    y1 = Math.max(y1, P[i * 3 + 1]);
    x0 = Math.min(x0, P[i * 3]);
    x1 = Math.max(x1, P[i * 3]);
  }
  const s = MODEL.height / (y1 - y0), cx = (x0 + x1) / 2;
  for (let i = 0; i < n; i++) {
    P[i * 3] = (P[i * 3] - cx) * s;
    P[i * 3 + 1] = (P[i * 3 + 1] - y0) * s;
    P[i * 3 + 2] *= s;
  }
  // a smooth front at the crotch, like a mannequin
  relax(P, neighbours(n, I), Array.from({ length: n }, (_, i) => Math.exp(-((P[i * 3] / 0.05) ** 2) - ((P[i * 3 + 1] - 0.82) / 0.06) ** 2) * smooth(-0.01, 0.04, P[i * 3 + 2])), 40, 0.6);

  // ---- the reference skeleton: torso joints from the game's proportions, mapped onto this model's heights
  const ref = skeletonFor({ height: MODEL.height, male: true, build: 0.5, age: 'adult' });
  const Jf = ref.J;
  const T = MODEL.tpose;
  const mapY = (y) => lerpTable([[0, 0], [ref.crotchY, MODEL.crotch], [Jf[B.thighL][1], T.thigh[1]], [Jf[B.uarmL][1], T.uarm[1]], [ref.Bh, MODEL.chin], [MODEL.height, MODEL.height]], y);
  const spineZ = (y) => lerpTable(MODEL.spineZ, y);
  const Jt = []; // T-pose joints of the model
  for (const b of [B.hips, B.spine, B.chest, B.neck, B.head]) {
    const y = mapY(Jf[b][1]);
    Jt[b] = [0, y, spineZ(y)];
  }
  for (const [sg, sh, ua, fa, ha, th, sn, ft] of SIDES) {
    const X = (p) => [p[0] * sg, p[1], p[2]];
    Jt[ua] = X(T.uarm);
    Jt[fa] = X(T.farm);
    Jt[ha] = X(T.hand);
    const y = mapY(Jf[sh][1]);
    Jt[sh] = [sg * 0.03, y, T.uarm[2] * 0.6];
    Jt[th] = X(T.thigh);
    Jt[sn] = X(T.shin);
    Jt[ft] = X(T.foot);
  }
  const tips = { head: [0, MODEL.height, Jt[B.head][2]], hand: T.tip, toe: T.toe };

  // ---- automatic skin weights (in the T-pose)
  const W = autoWeights(P, I, Jt, tips);

  // ---- re-pose: arms down beside the body, legs straight, feet flat and pointing forward
  const bind = reposeTargets(Jt, tips, ref);
  const P2 = dqsDeform(P, W, bind.M);
  const Jb = bind.Jb; // joints in the bind pose
  const tipsB = bind.tips;

  // ---- per-vertex parameters used for clothes and texture mapping
  const prm = vertexParams(P2, I, W, Jb, tipsB, ref, mapY);

  let mesh = { n, P: P2, I, W, prm };
  for (let l = 0; l < levels; l++) mesh = loopSubdivide(mesh);

  TEMPLATE = { ...mesh, Jb, tips: tipsB, ref, mapY, debug: { P0: P, I0: I, W0: W, Jt } };
  faceGrid = null;
  return TEMPLATE;
}

// distance-based weights with a few anatomical rules, then smoothed over the surface
function autoWeights(P, I, Jt, tips) {
  const n = P.length / 3;
  const seg = [];
  seg[B.hips] = [Jt[B.hips], Jt[B.spine], 1.25];
  seg[B.spine] = [Jt[B.spine], Jt[B.chest], 1.1];
  seg[B.chest] = [Jt[B.chest], Jt[B.neck], 1.15];
  seg[B.neck] = [Jt[B.neck], Jt[B.head], 0.8];
  seg[B.head] = [Jt[B.head], tips.head, 1.0];
  for (const [sg, sh, ua, fa, ha, th, sn, ft] of SIDES) {
    const X = (p) => [p[0] * sg, p[1], p[2]];
    seg[sh] = [Jt[sh], Jt[ua], 0.9];
    seg[ua] = [Jt[ua], Jt[fa], 1.0];
    seg[fa] = [Jt[fa], Jt[ha], 1.0];
    seg[ha] = [Jt[ha], X(tips.hand), 1.0];
    seg[th] = [Jt[th], Jt[sn], 1.0];
    seg[sn] = [Jt[sn], Jt[ft], 1.0];
    seg[ft] = [Jt[ft], X(tips.toe), 1.0];
  }
  const W = new Float64Array(n * NB);
  const p = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    p[0] = P[i * 3];
    p[1] = P[i * 3 + 1];
    p[2] = P[i * 3 + 2];
    const side = p[0] > 0 ? 1 : -1;
    let tot = 0;
    for (let b = 0; b < NB; b++) {
      const [a, e, reach] = seg[b];
      // limbs only on their own side
      const bs = Math.sign(a[0] + e[0]);
      if (bs !== 0 && b !== B.hips && bs !== side && Math.abs(p[0]) > 0.012) continue;
      let gate = 1;
      const isLeg = b === B.thighL || b === B.thighR || b === B.shinL || b === B.shinR || b === B.footL || b === B.footR;
      if (isLeg) gate = smooth(Jt[B.thighL][1] + 0.07, Jt[B.thighL][1] - 0.04, p[1]);
      if (b === B.uarmL || b === B.uarmR) {
        const ax = norm(sub(e, a));
        gate = smooth(-0.07, 0.03, dot(sub(p, a), ax));
      }
      if (b === B.head) gate = smooth(Jt[B.head][1] - 0.04, Jt[B.head][1] + 0.01, p[1]);
      if (b === B.neck) gate = smooth(Jt[B.neck][1] - 0.08, Jt[B.neck][1] - 0.02, p[1]);
      if (gate <= 0) continue;
      const d = segDist(p, a, e) / reach + 0.012;
      const w = gate / (d * d * d * d);
      W[i * NB + b] = w;
      tot += w;
    }
    for (let b = 0; b < NB; b++) W[i * NB + b] /= tot || 1;
  }
  // smooth over the surface
  const nb = neighbours(n, I);
  let A = W, Bw = new Float64Array(W.length);
  for (let it = 0; it < 5; it++) {
    for (let i = 0; i < n; i++) {
      const ns = nb[i];
      for (let b = 0; b < NB; b++) {
        let s = 0;
        for (const j of ns) s += A[j * NB + b];
        Bw[i * NB + b] = A[i * NB + b] * 0.5 + (s / ns.length) * 0.5;
      }
    }
    [A, Bw] = [Bw, A];
  }
  // keep the four biggest
  for (let i = 0; i < n; i++) {
    const order = [...Array(NB).keys()].sort((x, y) => A[i * NB + y] - A[i * NB + x]);
    let tot = 0;
    for (let k = 0; k < NB; k++) {
      if (k >= 4 || A[i * NB + order[k]] < 0.01) A[i * NB + order[k]] = 0;
      tot += A[i * NB + order[k]];
    }
    for (let b = 0; b < NB; b++) A[i * NB + b] /= tot;
  }
  return A;
}

// smooth part of a mesh (weights 0..1 per vertex): Taubin smoothing, which does not shrink, or plain
// Laplacian smoothing when mu is 0
function relax(P, nb, wt, iters, lam, mu = 0) {
  const n = nb.length;
  const tmp = new Float64Array(P.length);
  const step = (f) => {
    for (let i = 0; i < n; i++) {
      const w = wt[i] * f;
      if (!w) continue;
      const ns = nb[i];
      let x = 0, y = 0, z = 0;
      for (const j of ns) {
        x += P[j * 3];
        y += P[j * 3 + 1];
        z += P[j * 3 + 2];
      }
      const k = ns.length;
      tmp[i * 3] = P[i * 3] + (x / k - P[i * 3]) * w;
      tmp[i * 3 + 1] = P[i * 3 + 1] + (y / k - P[i * 3 + 1]) * w;
      tmp[i * 3 + 2] = P[i * 3 + 2] + (z / k - P[i * 3 + 2]) * w;
    }
    for (let i = 0; i < n; i++) {
      if (!(wt[i] * f)) continue;
      P[i * 3] = tmp[i * 3];
      P[i * 3 + 1] = tmp[i * 3 + 1];
      P[i * 3 + 2] = tmp[i * 3 + 2];
    }
  };
  for (let it = 0; it < iters; it++) {
    step(lam);
    if (mu) step(mu);
  }
}

function neighbours(n, I) {
  const nb = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < I.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = I[t + e], b = I[t + ((e + 1) % 3)];
      nb[a].add(b);
      nb[b].add(a);
    }
  return nb.map((s) => [...s]);
}

// rigid bone transforms that take the T-pose to the game's bind pose
function reposeTargets(Jt, tips, ref) {
  const M = [];
  const Jb = Jt.map((j) => j.slice());
  const I4 = () => new THREE.Matrix4();
  for (let b = 0; b < NB; b++) M[b] = I4();
  const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const rotAbout = (pivotOld, pivotNew, q) => new THREE.Matrix4().makeTranslation(pivotNew[0], pivotNew[1], pivotNew[2]).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-pivotOld[0], -pivotOld[1], -pivotOld[2]));
  const app = (m, p) => v3(p).applyMatrix4(m).toArray();
  const tipsB = { head: tips.head.slice() };
  for (const [sg, sh, ua, fa, ha, th, sn, ft] of SIDES) {
    const X = (p) => [p[0] * sg, p[1], p[2]];
    // arms: hang along the game's arm direction
    const d = v3(ref.armDir(sg));
    const q1 = new THREE.Quaternion().setFromUnitVectors(v3(norm(sub(Jt[fa], Jt[ua]))), d);
    M[ua] = rotAbout(Jt[ua], Jt[ua], q1);
    const elbowB = app(M[ua], Jt[fa]);
    const fdir = v3(norm(sub(Jt[ha], Jt[fa]))).applyQuaternion(q1);
    const q2 = new THREE.Quaternion().setFromUnitVectors(fdir, d).multiply(q1);
    M[fa] = rotAbout(Jt[fa], elbowB, q2);
    M[ha] = M[fa].clone();
    Jb[fa] = elbowB;
    Jb[ha] = app(M[fa], Jt[ha]);
    if (sg > 0) tipsB.hand = app(M[ha], X(tips.hand));
    // legs: straight down, feet flat and forward
    const down = new THREE.Vector3(0, -1, 0);
    const q3 = new THREE.Quaternion().setFromUnitVectors(v3(norm(sub(Jt[sn], Jt[th]))), down);
    M[th] = rotAbout(Jt[th], Jt[th], q3);
    const kneeB = app(M[th], Jt[sn]);
    const sdir = v3(norm(sub(Jt[ft], Jt[sn]))).applyQuaternion(q3);
    const q4 = new THREE.Quaternion().setFromUnitVectors(sdir, down).multiply(q3);
    M[sn] = rotAbout(Jt[sn], kneeB, q4);
    const ankleB = app(M[sn], Jt[ft]);
    // the foot keeps its world orientation except for turning the toes straight forward
    const toe = X(tips.toe);
    const yaw = Math.atan2(toe[0] - Jt[ft][0], toe[2] - Jt[ft][2]);
    const q5 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
    M[ft] = rotAbout(Jt[ft], ankleB, q5);
    Jb[sn] = kneeB;
    Jb[ft] = ankleB;
    if (sg > 0) tipsB.toe = app(M[ft], toe);
  }
  return { M, Jb, tips: tipsB };
}

// dual-quaternion skinning (keeps volume at the shoulders and hips while re-posing)
function dqsDeform(P, W, M) {
  const n = P.length / 3;
  const dq = M.map((m) => {
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    const t = new THREE.Vector3().setFromMatrixPosition(m);
    // dual part = 0.5 * t * q
    const d = [
      0.5 * (t.x * q.w + t.y * q.z - t.z * q.y),
      0.5 * (-t.x * q.z + t.y * q.w + t.z * q.x),
      0.5 * (t.x * q.y - t.y * q.x + t.z * q.w),
      -0.5 * (t.x * q.x + t.y * q.y + t.z * q.z),
    ];
    return [q.x, q.y, q.z, q.w, ...d];
  });
  const out = new Float64Array(P.length);
  const r = new THREE.Quaternion(), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const s = [0, 0, 0, 0, 0, 0, 0, 0];
    let ref = null;
    for (let b = 0; b < NB; b++) {
      const w = W[i * NB + b];
      if (!w) continue;
      const D = dq[b];
      if (!ref) ref = D;
      const sg = D[0] * ref[0] + D[1] * ref[1] + D[2] * ref[2] + D[3] * ref[3] < 0 ? -w : w;
      for (let k = 0; k < 8; k++) s[k] += D[k] * sg;
    }
    const l = Math.hypot(s[0], s[1], s[2], s[3]);
    for (let k = 0; k < 8; k++) s[k] /= l;
    r.set(s[0], s[1], s[2], s[3]);
    // translation = 2 * dual * conj(real)
    const [qx, qy, qz, qw, dx, dy, dz, dw] = s;
    const tx = 2 * (-dw * qx + dx * qw - dy * qz + dz * qy);
    const ty = 2 * (-dw * qy + dx * qz + dy * qw - dz * qx);
    const tz = 2 * (-dw * qz - dx * qy + dy * qx + dz * qw);
    v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyQuaternion(r);
    out[i * 3] = v.x + tx;
    out[i * 3 + 1] = v.y + ty;
    out[i * 3 + 2] = v.z + tz;
  }
  return out;
}

// per-vertex parameters (in the bind pose): where along the body a vertex is, and texture coordinates per body part
// prm layout: 0 yf (torso height as a fraction of the chin height, the game's units for hems)
//             1 sa (arm: 0 shoulder joint, 0.5 elbow, 1 wrist)  2 sl (leg: 0 hip joint, 0.5 knee, 1 ankle)
//             3,4 torso uv  5,6 arm uv  7,8 leg uv  9,10,11 position around the head centre (divided by the head's radii)
//             12 ear (1 on the ears)  13 head/neck field (> 0 on the head)  14 height in the model
//             15 distance from the neck's axis  16,17 left/right arm share  18,19 left/right leg share (smoothed)
export const NP = 20;
function vertexParams(P, I, W, Jb, tips, ref, mapY) {
  const n = P.length / 3;
  const prm = new Float64Array(n * NP);
  // inverse of mapY: model height -> the game's torso fraction
  const ys = [];
  for (let y = 0; y <= MODEL.height + 0.001; y += 0.005) ys.push([mapY(y), y]);
  const unmapY = (y) => lerpTable(ys, y);
  const H = MODEL.head;
  const fold = (rx, rz) => Math.acos(Math.max(-1, Math.min(1, rz / (Math.hypot(rx, rz) || 1)))) / Math.PI; // 0 front, 1 back, the same on both sides
  for (let i = 0; i < n; i++) {
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    const sg = p[0] >= 0 ? 0 : 1;
    const [, , ua, fa, ha, th, sn, ft] = SIDES[sg];
    const o = i * NP;
    const yf = unmapY(p[1]) / ref.Bh;
    prm[o] = yf;
    // arm
    const l1 = len(sub(Jb[fa], Jb[ua])), l2 = len(sub(Jb[ha], Jb[fa]));
    const ad = norm(sub(Jb[ha], Jb[ua]));
    const t = dot(sub(p, Jb[ua]), ad);
    prm[o + 1] = t <= l1 ? (t / l1) * 0.5 : 0.5 + ((t - l1) / l2) * 0.5;
    // leg
    const L1 = Jb[th][1] - Jb[sn][1], L2 = Jb[sn][1] - Jb[ft][1];
    const dy = Jb[th][1] - p[1];
    prm[o + 2] = dy <= L1 ? (dy / L1) * 0.5 : 0.5 + ((dy - L1) / L2) * 0.5;
    // torso uv: around the spine line, height in metres
    prm[o + 3] = fold(p[0], p[2] - lerpTable(MODEL.spineZ, p[1]));
    prm[o + 4] = (p[1] - 0.75) / 0.75;
    // arm uv: around the arm
    const ar = sub(sub(p, Jb[ua]), mul(ad, t));
    prm[o + 5] = fold(ar[0] * (sg ? -1 : 1), ar[2]) * 0.5;
    prm[o + 6] = t / 0.62;
    // leg uv
    prm[o + 7] = fold((p[0] - Jb[th][0]) * (sg ? -1 : 1), p[2] - Jb[th][2]) * 0.5;
    prm[o + 8] = dy / 0.95;
    // head: sphere coordinates around the head centre (the same mapping the painted faces use)
    prm[o + 9] = (p[0] - H.c[0]) / H.r[0];
    prm[o + 10] = (p[1] - H.c[1]) / H.r[1];
    prm[o + 11] = (p[2] - H.c[2]) / H.r[2];
    prm[o + 12] = Math.abs(p[0]) > 0.071 && p[1] > 1.6 && p[1] < 1.69 && p[2] < 0.02 && p[2] > -0.05 ? 1 : 0;
    // the head ends on a slanted line under the jaw and down the nape
    prm[o + 13] = p[1] - 1.548 - 0.4 * (0.06 - p[2]);
    prm[o + 14] = p[1];
    prm[o + 15] = Math.hypot(p[0], p[2] + 0.05);
    prm[o + 16] = W[i * NB + B.uarmL] + W[i * NB + B.farmL] + W[i * NB + B.handL];
    prm[o + 17] = W[i * NB + B.uarmR] + W[i * NB + B.farmR] + W[i * NB + B.handR];
    prm[o + 18] = W[i * NB + B.thighL] + W[i * NB + B.shinL] + W[i * NB + B.footL];
    prm[o + 19] = W[i * NB + B.thighR] + W[i * NB + B.shinR] + W[i * NB + B.footR];
  }
  // smooth the body-part shares a lot, so the seams between parts (and the hems that follow them) are smooth lines
  const nb = neighbours(n, I);
  for (let it = 0; it < 24; it++) {
    const nx = prm.slice();
    for (let i = 0; i < n; i++)
      for (let k = 16; k < 20; k++) {
        let s = 0;
        for (const j of nb[i]) s += prm[j * NP + k];
        nx[i * NP + k] = prm[i * NP + k] * 0.4 + (s / nb[i].length) * 0.6;
      }
    prm.set(nx);
  }
  void W;
  void tips;
  return prm;
}

// ---------------------------------------------------------------- Loop subdivision (closed mesh), carrying weights and parameters
function loopSubdivide(m) {
  const { n, P, I, W, prm } = m;
  const nb = neighbours(n, I);
  const edges = new Map();
  const ek = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a);
  for (let t = 0; t < I.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = I[t + e], b = I[t + ((e + 1) % 3)], c = I[t + ((e + 2) % 3)];
      const k = ek(a, b);
      if (!edges.has(k)) edges.set(k, { a, b, opp: [c], id: -1 });
      else edges.get(k).opp.push(c);
    }
  const ne = edges.size;
  const N = n + ne;
  const P2 = new Float64Array(N * 3), W2 = new Float64Array(N * NB), R2 = new Float64Array(N * NP);
  const blend = (dst, di, src, stride, terms) => {
    for (let k = 0; k < stride; k++) {
      let s = 0;
      for (const [j, w] of terms) s += src[j * stride + k] * w;
      dst[di * stride + k] = s;
    }
  };
  // even (old) vertices
  for (let i = 0; i < n; i++) {
    const ns = nb[i], k = ns.length;
    const beta = k > 3 ? 3 / (8 * k) : 3 / 16;
    const terms = [[i, 1 - k * beta], ...ns.map((j) => [j, beta])];
    blend(P2, i, P, 3, terms);
    blend(W2, i, W, NB, terms);
    blend(R2, i, prm, NP, terms);
  }
  // odd (edge) vertices
  let id = n;
  for (const e of edges.values()) {
    e.id = id;
    const terms = e.opp.length === 2 ? [[e.a, 3 / 8], [e.b, 3 / 8], [e.opp[0], 1 / 8], [e.opp[1], 1 / 8]] : [[e.a, 0.5], [e.b, 0.5]];
    blend(P2, id, P, 3, terms);
    blend(W2, id, W, NB, terms);
    // parameters get the same weights as the positions, so the ones measured from the position
    // (heights, head coordinates) still match the smoothed surface exactly and hems stay straight
    blend(R2, id, prm, NP, terms);
    id++;
  }
  const I2 = new Uint32Array(I.length * 4);
  let o = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ab = edges.get(ek(a, b)).id, bc = edges.get(ek(b, c)).id, ca = edges.get(ek(c, a)).id;
    I2.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], o);
    o += 12;
  }
  return { n: N, P: P2, I: I2, W: W2, prm: R2 };
}

// ---------------------------------------------------------------- shared with the face painting
export function headAngles(hx, hy, hz) {
  const phi = Math.atan2(hx, hz);
  const th = Math.acos(Math.max(-1, Math.min(1, hy / (Math.hypot(hx, hy, hz) || 1))));
  return [phi, th];
}
export function headNorm(p) {
  const H = MODEL.head;
  return [(p[0] - H.c[0]) / H.r[0], (p[1] - H.c[1]) / H.r[1], (p[2] - H.c[2]) / H.r[2]];
}
// where a point on the front of the face, given by its x and y on the model (metres), lands in the
// head's texture: [phi, theta].
let faceGrid = null;
const FG = { x0: -0.11, y0: 1.48, step: 0.0015, nx: 147, ny: 214 };
function buildFaceGrid() {
  const { P, I } = TEMPLATE;
  const z = new Float32Array(FG.nx * FG.ny).fill(-Infinity);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    if (P[a + 1] < FG.y0 || P[a + 2] < -0.03) continue;
    const x1 = P[a], y1 = P[a + 1], x2 = P[b], y2 = P[b + 1], x3 = P[c], y3 = P[c + 1];
    const det = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3);
    if (Math.abs(det) < 1e-12) continue;
    const i0 = Math.max(0, Math.floor((Math.min(x1, x2, x3) - FG.x0) / FG.step)), i1 = Math.min(FG.nx - 1, Math.ceil((Math.max(x1, x2, x3) - FG.x0) / FG.step));
    const j0 = Math.max(0, Math.floor((Math.min(y1, y2, y3) - FG.y0) / FG.step)), j1 = Math.min(FG.ny - 1, Math.ceil((Math.max(y1, y2, y3) - FG.y0) / FG.step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = FG.x0 + i * FG.step, y = FG.y0 + j * FG.step;
      const l1 = ((y2 - y3) * (x - x3) + (x3 - x2) * (y - y3)) / det;
      const l2 = ((y3 - y1) * (x - x3) + (x1 - x3) * (y - y3)) / det;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      const zz = l1 * P[a + 2] + l2 * P[b + 2] + l3 * P[c + 2];
      if (zz > z[j * FG.nx + i]) z[j * FG.nx + i] = zz;
    }
  }
  return z;
}
export function faceZ(x, y) {
  if (!faceGrid) faceGrid = buildFaceGrid();
  const fi = Math.max(0, Math.min(FG.nx - 1.001, (x - FG.x0) / FG.step)), fj = Math.max(0, Math.min(FG.ny - 1.001, (y - FG.y0) / FG.step));
  const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
  let s = 0, wsum = 0;
  for (const [di, dj, w] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]]) {
    const zz = faceGrid[(j + dj) * FG.nx + i + di];
    if (zz > -1) {
      s += zz * w;
      wsum += w;
    }
  }
  if (wsum > 0) return s / wsum;
  const H = MODEL.head;
  const nx = (x - H.c[0]) / H.r[0], ny = (y - H.c[1]) / H.r[1];
  return H.c[2] + H.r[2] * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
}
export function faceAngles(x, y) {
  return headAngles(...headNorm([x, y, faceZ(x, y)]));
}

// ---------------------------------------------------------------- one person's body
const FS = 6 + NB + NP; // floats per vertex: position, normal, skin weights, parameters
const OW = 6, OR = 6 + NB;
const gs = (d2, s) => Math.exp(-d2 / (s * s));

// reshape the model (in its own space) into this person: woman / man, belly, face
function shapeBody(P, T, spec, r) {
  const n = T.n, W = T.W, R = T.prm;
  const fem = !spec.male && spec.age !== 'kid' ? 1 : 0;
  const kid = spec.age === 'kid' ? 1 : 0;
  const b = spec.build;
  const belly = Math.max(0, b - 0.45) / 0.55 + (spec.age === 'old' && spec.male ? 0.15 : 0);
  // face: small random differences so nobody looks the same, softer for women and children
  const soft = fem ? 1 : kid ? 0.7 : 0;
  const f = {
    nose: r() * 2 - 1, noseW: r() * 2 - 1, jaw: r() * 2 - 1 - soft * 1.2, chin: r() * 2 - 1, cheek: r() * 2 - 1, brow: r() * 2 - 1 - soft, lips: r() * 2 - 1,
  };
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    let x = P[o], y = P[o + 1], z = P[o + 2];
    const ax = Math.abs(x), sx = x < 0 ? -1 : 1;
    const armW = W[i * NB + B.uarmL] + W[i * NB + B.farmL] + W[i * NB + B.handL] + W[i * NB + B.uarmR] + W[i * NB + B.farmR] + W[i * NB + B.handR];
    const torsoW = 1 - armW;
    const zs = lerpTable(MODEL.spineZ, y);
    const front = smooth(zs, zs + 0.06, z), back = smooth(zs, zs - 0.06, z);
    if (R[i * NP + 13] < 0.01) {
      // ---- body
      if (fem) {
        // breasts
        const bb = 0.038 * (0.75 + 0.5 * b) * gs((ax - 0.085) ** 2 + ((y - 1.275) * 1.15) ** 2, 0.072) * front * torsoW;
        z += bb;
        y -= bb * 0.3;
        x += sx * bb * 0.18;
        // narrower waist, wider hips, rounder seat
        const waist = 0.075 * gs((y - 1.08) ** 2, 0.085) * torsoW;
        const hips = 0.065 * gs((y - 0.9) ** 2, 0.075) * (1 - armW);
        x *= 1 - waist + hips;
        z -= 0.018 * gs((y - 0.87) ** 2, 0.06) * back * (1 - armW);
        // less broad chest and back
        x *= 1 - 0.05 * gs((y - 1.33) ** 2, 0.1) * torsoW;
      }
      if (belly > 0) {
        z += 0.085 * belly * gs((y - 1.06) ** 2, 0.12) * gs(x * x, 0.15) * front * torsoW;
        x *= 1 + 0.07 * belly * gs((y - 1.04) ** 2, 0.13) * torsoW;
        z -= 0.02 * belly * gs((y - 1.05) ** 2, 0.12) * back * torsoW;
      }
      if (kid) {
        // less muscular chest
        z -= 0.008 * gs((ax - 0.08) ** 2 + (y - 1.3) ** 2, 0.08) * front * torsoW;
      }
    } else {
      // ---- head and face (model face: eyes at y 1.657, nose tip 1.612, mouth 1.588, chin 1.562)
      const faceFront = smooth(0.0, 0.05, z);
      // nose: length and width
      const nose = gs(x * x * 2 + (y - 1.62) ** 2, 0.03) * smooth(0.06, 0.1, z);
      z += nose * (0.005 * f.nose - 0.006 * soft);
      x *= 1 + nose * (0.12 * f.noseW - 0.08 * soft);
      // jaw width
      const jaw = smooth(1.62, 1.575, y) * smooth(-0.05, 0.02, z);
      x *= 1 + jaw * 0.05 * f.jaw;
      // chin forward/back
      z += gs(x * x + (y - 1.562) ** 2, 0.025) * faceFront * 0.005 * f.chin;
      // cheekbones
      x += sx * gs((ax - 0.055) ** 2 + (y - 1.635) ** 2, 0.025) * faceFront * 0.004 * f.cheek;
      // brow ridge
      z += gs((ax - 0.035) ** 2 * 0.5 + (y - 1.674) ** 2, 0.014) * faceFront * 0.0025 * f.brow;
      // lips
      z += gs(x * x * 0.6 + (y - 1.588) ** 2, 0.012) * faceFront * (0.002 * f.lips + 0.0015 * fem);
    }
    P[o] = x;
    P[o + 1] = y;
    P[o + 2] = z;
  }
}

// how each bone carries its part of the body from the model onto this person's skeleton
function boneFrames(T, S, spec) {
  const Jt = T.Jb, J = S.J, ref = T.ref;
  const male = spec.male, fem = !male && spec.age !== 'kid', b = spec.build;
  const ks = S.k / ref.k;
  const tw = ks * (0.88 + 0.3 * b) / 1.03;
  const nw = ks * (0.95 + 0.1 * b) / 1.0 * (fem ? 0.9 : 1) * (spec.age === 'kid' ? 0.94 : 1);
  const aw = ks * (male ? 1 : 0.86) * (0.86 + 0.32 * b) / 1.02;
  const lw = ks * (0.9 + 0.25 * b) / 1.025;
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  const F = [];
  const frame = (bone, a, e1, e2, sa, s1, s2) => (F[bone] = { Ot: Jt[bone], O: J[bone], a, e1, e2, sa, s1, s2 });
  const segY = (bone, child) => (J[child][1] - J[bone][1]) / (Jt[child][1] - Jt[bone][1]);
  frame(B.hips, Y, X, Z, segY(B.hips, B.spine), tw, tw);
  frame(B.spine, Y, X, Z, segY(B.spine, B.chest), tw, tw);
  frame(B.chest, Y, X, Z, segY(B.chest, B.neck), tw, tw);
  frame(B.neck, Y, X, Z, segY(B.neck, B.head), nw, nw);
  const hs = S.headH / ref.headH;
  frame(B.head, Y, X, Z, hs, hs, hs);
  for (const [sg, sh, ua, fa, ha, th, sn, ft] of SIDES) {
    const a = norm(sub(Jt[ua], Jt[sh]));
    const e1 = norm([-a[1], a[0], 0]);
    frame(sh, a, e1, [0, 0, 1], len(sub(J[ua], J[sh])) / len(sub(Jt[ua], Jt[sh])), tw, tw);
    const d = S.armDir(sg);
    const p1 = norm([d[1], -d[0], 0]), p2 = [d[1] * p1[2] - d[2] * p1[1], d[2] * p1[0] - d[0] * p1[2], d[0] * p1[1] - d[1] * p1[0]];
    frame(ua, d, p1, p2, S.l1 / len(sub(Jt[fa], Jt[ua])), aw, aw);
    frame(fa, d, p1, p2, S.l2 / len(sub(Jt[ha], Jt[fa])), aw, aw);
    const hw = ks * (male ? 1 : 0.9);
    frame(ha, d, p1, p2, hw, hw, hw);
    frame(th, Y, X, Z, (J[th][1] - J[sn][1]) / (Jt[th][1] - Jt[sn][1]), lw * (fem ? 1.04 : 1), lw);
    frame(sn, Y, X, Z, (J[sn][1] - J[ft][1]) / (Jt[sn][1] - Jt[ft][1]), lw, lw);
    const fl = ks * (male ? 1 : 0.92);
    frame(ft, Z, X, Y, fl, fl, J[ft][1] / Jt[ft][1]);
  }
  return F;
}

// cut every triangle that crosses f = 0; the vertices on the cut exist twice, once for each side
function slice(m, f, onNew, carry = []) {
  const { F, D } = m;
  const edges = new Map();
  const I2 = [];
  const n0 = m.n;
  for (let i = 0; i < n0; i++) if (f[i] === 0) f[i] = 1e-9;
  const newVert = (a, b, t, from) => {
    const id = m.n++;
    const oa = a * FS, ob = b * FS;
    for (let k = 0; k < FS; k++) F.push(F[oa + k] + (F[ob + k] - F[oa + k]) * t);
    D.push(D[from * 2], D[from * 2 + 1]);
    const pos = f[from] > 0;
    f.push(pos ? 1e-9 : -1e-9);
    // earlier fields stay defined on the new vertices
    for (const g of carry) g.push(g[a] + (g[b] - g[a]) * t);
    if (onNew) onNew(id, pos);
    return id;
  };
  const cut = (a, b) => {
    const k = a < b ? a * 8388608 + b : b * 8388608 + a;
    let e = edges.get(k);
    if (!e) {
      const t = f[a] / (f[a] - f[b]);
      e = { a, ca: newVert(a, b, t, a), cb: newVert(a, b, t, b) };
      edges.set(k, e);
    }
    return e.a === a ? [e.ca, e.cb] : [e.cb, e.ca];
  };
  const I = m.I;
  for (let t = 0; t < I.length; t += 3) {
    let a = I[t], b = I[t + 1], c = I[t + 2];
    const sa = f[a] > 0, sb = f[b] > 0, sc = f[c] > 0;
    if (sa === sb && sb === sc) {
      I2.push(a, b, c);
      continue;
    }
    // rotate so that a is the vertex alone on its side
    if (sb !== sa && sb !== sc) [a, b, c] = [b, c, a];
    else if (sc !== sa && sc !== sb) [a, b, c] = [c, a, b];
    const [ab_a, ab_b] = cut(a, b);
    const [ac_a, ac_c] = cut(a, c);
    I2.push(a, ab_a, ac_a);
    I2.push(ab_b, b, c, ab_b, c, ac_c);
  }
  m.I = I2;
}

function vertexNormals(P, I) {
  const N = new Float64Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) {
      N[o] += nx;
      N[o + 1] += ny;
      N[o + 2] += nz;
    }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}

// regions
export const REG = { torso: 0, armL: 1, armR: 2, legL: 3, legR: 4, head: 5 };
const LAYER = { skin: 0, bottom: 1, top: 2, shoe: 3, sole: 4, hair: 5 };

// hairlines: the height (on a unit sphere around the head) where the hair starts, at the front, the side and the back
const HAIRLINES = {
  short: [0.42, 0.04, -0.4, 0.008], buzz: [0.5, 0.1, -0.32, 0.0025], side: [0.36, 0.0, -0.42, 0.013], curly: [0.4, 0.02, -0.36, 0.02, 0.018],
  afro: [0.38, -0.04, -0.34, 0.05, 0.035], balding: [0.9, 0.04, -0.4, 0.006], bob: [0.32, -0.42, -0.62, 0.016], long: [0.38, -0.12, -0.55, 0.012],
  curlylong: [0.38, -0.12, -0.55, 0.02], ponytail: [0.4, -0.05, -0.5, 0.006], bun: [0.4, -0.05, -0.5, 0.006],
  // a cap is made the same way: a shell over the top of the head, with a sharp edge
  cap: [0.3, 0.33, 0.04, 0.0075, 0.003],
};

// spec: the person's look (from randomLook); S: skeleton (skeletonFor); paint: colours, atlas cells and uv helpers
export function buildBody(spec, S, paint, r) {
  const T = TEMPLATE;
  const n0 = T.n;
  const P = Float64Array.from(T.P);
  shapeBody(P, T, spec, r);
  // ---- fit to the skeleton
  const Fr = boneFrames(T, S, spec);
  const Q = new Float64Array(n0 * 3);
  for (let i = 0; i < n0; i++) {
    const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2];
    let x = 0, y = 0, z = 0;
    for (let b = 0; b < NB; b++) {
      const w = T.W[i * NB + b];
      if (!w) continue;
      const f = Fr[b];
      const rx = px - f.Ot[0], ry = py - f.Ot[1], rz = pz - f.Ot[2];
      const ta = rx * f.a[0] + ry * f.a[1] + rz * f.a[2];
      const t1 = rx * f.e1[0] + ry * f.e1[1] + rz * f.e1[2];
      const t2 = rx * f.e2[0] + ry * f.e2[1] + rz * f.e2[2];
      x += w * (f.O[0] + f.a[0] * ta * f.sa + f.e1[0] * t1 * f.s1 + f.e2[0] * t2 * f.s2);
      y += w * (f.O[1] + f.a[1] * ta * f.sa + f.e1[1] * t1 * f.s1 + f.e2[1] * t2 * f.s2);
      z += w * (f.O[2] + f.a[2] * ta * f.sa + f.e1[2] * t1 * f.s1 + f.e2[2] * t2 * f.s2);
    }
    Q[i * 3] = x;
    Q[i * 3 + 1] = y;
    Q[i * 3 + 2] = z;
  }
  const N = vertexNormals(Q, T.I);

  // ---- working mesh
  const F = new Array(n0 * FS), D = new Array(n0 * 2);
  for (let i = 0; i < n0; i++) {
    const o = i * FS;
    F[o] = Q[i * 3];
    F[o + 1] = Q[i * 3 + 1];
    F[o + 2] = Q[i * 3 + 2];
    F[o + 3] = N[i * 3];
    F[o + 4] = N[i * 3 + 1];
    F[o + 5] = N[i * 3 + 2];
    for (let b = 0; b < NB; b++) F[o + OW + b] = T.W[i * NB + b];
    for (let k = 0; k < NP; k++) F[o + OR + k] = T.prm[i * NP + k];
    D[i * 2] = 0;
    D[i * 2 + 1] = 0;
  }
  const m = { n: n0, F, D, I: Array.from(T.I) };
  const w = (i, b) => F[i * FS + OW + b];
  const pr = (i, k) => F[i * FS + OR + k];
  const armW = (i, sg) => pr(i, sg > 0 ? 16 : 17);
  const legW = (i, sg) => pr(i, sg > 0 ? 18 : 19);
  for (let i = 0; i < n0; i++) {
    D[i * 2] = pr(i, 13) > 0 ? REG.head : armW(i, 1) > 0.5 ? REG.armL : armW(i, -1) > 0.5 ? REG.armR : legW(i, 1) > 0.5 ? REG.legL : legW(i, -1) > 0.5 ? REG.legR : REG.torso;
  }
  const field = (fn) => {
    const f = new Array(m.n);
    for (let i = 0; i < m.n; i++) f[i] = fn(i);
    return f;
  };
  const setReg = (reg) => (id, pos) => {
    if (pos) D[id * 2] = reg;
  };
  // seams between body parts (so every part can have its own texture mapping)
  slice(m, field((i) => pr(i, 13)), setReg(REG.head));
  slice(m, field((i) => (D[i * 2] === REG.head ? -1 : armW(i, 1) - 0.5)), setReg(REG.armL));
  slice(m, field((i) => (D[i * 2] === REG.head ? -1 : armW(i, -1) - 0.5)), setReg(REG.armR));
  slice(m, field((i) => (D[i * 2] === REG.head ? -1 : legW(i, 1) - 0.5)), setReg(REG.legL));
  slice(m, field((i) => (D[i * 2] === REG.head ? -1 : legW(i, -1) - 0.5)), setReg(REG.legR));
  // the head is cut down the middle so the texture around it has no seam
  slice(m, field((i) => (D[i * 2] === REG.head ? pr(i, 9) : 1)), (id, pos) => (F[id * FS + OR + 9] = pos ? 1e-6 : -1e-6));

  // ---- clothes
  const top = spec.top, bot = spec.bottom;
  const hasTop = top.kind !== 'none';
  const topRange =
    top.kind === 'bikini' ? [0.8, 0.885] : top.kind === 'swimsuit' ? [0.58, 0.93] : top.kind === 'dress' ? [0.575, 0.94] : top.kind === 'tank' ? [top.hem || 0.62, 0.945] : [top.hem || 0.62, 0.955];
  const sleeve = !hasTop || ['tank', 'bikini', 'swimsuit', 'dress'].includes(top.kind) ? -1 : top.sleeve - 0.06;
  const waist = bot.kind === 'bikini' ? 0.645 : bot.kind === 'trunks' ? 0.69 : bot.waist || 0.7;
  const pantsTo = top.kind === 'dress' ? 0.04 : bot.kind === 'pants' || bot.kind === 'shorts' || bot.kind === 'trunks' ? bot.leg : bot.kind === 'bikini' ? -0.03 : 0.05;
  const flip = !!spec.shoes.flip;
  const isArm = (g) => g === REG.armL || g === REG.armR, isLeg = (g) => g === REG.legL || g === REG.legR;
  // necklines: a circle around the neck (wider for tank tops, dresses and women's tops)
  const collar = top.kind === 'bikini' ? 9 : top.kind === 'tank' || top.kind === 'swimsuit' || top.kind === 'dress' ? 0.1 : spec.male ? 0.074 : 0.088;
  // fields are roughly in metres, so the cloth can thin out evenly towards every hem
  const YF = 1.54, SA = 0.56, SL = 0.86;
  const noSleeve = sleeve <= 0;
  const fTop = (i) => {
    const g = D[i * 2];
    if (!hasTop) return -1;
    if (g === REG.torso) {
      let f = Math.min((pr(i, 0) - topRange[0]) * YF, top.kind === 'bikini' ? (topRange[1] - pr(i, 0)) * YF : Math.max((topRange[1] - 0.03 - pr(i, 0)) * YF, pr(i, 15) - collar));
      // no higher than the base of the neck (the shoulders beside it are higher)
      const ax = Math.abs(pr(i, 9)) * MODEL.head.r[0];
      f = Math.min(f, (topRange[1] + 0.012 + 3 * Math.max(0, ax - 0.055) - pr(i, 0)) * YF);
      // armholes of sleeveless tops end just before the arm
      if (noSleeve) f = Math.min(f, (0.46 - Math.max(pr(i, 16), pr(i, 17))) * 0.25);
      return f;
    }
    if (isArm(g)) return sleeve > 0 ? (sleeve - pr(i, 1)) * SA : -1;
    return -1;
  };
  const fBot = (i) => {
    const g = D[i * 2];
    if (g === REG.torso) return (waist - pr(i, 0)) * YF;
    if (isLeg(g)) return (pantsTo - pr(i, 2)) * SL;
    return -1;
  };
  const shoeTop = spec.shoes.low ? 0.075 : 0.095;
  const fShoe = (i) => (isLeg(D[i * 2]) && !flip ? shoeTop - pr(i, 14) : -1);
  const fSole = (i) => (isLeg(D[i * 2]) ? (flip ? 0.011 - pr(i, 14) : 0.016 - F[i * FS + 1]) : -1);
  const hl = HAIRLINES[spec.hairStyle] || null;
  const hairCut = (front, side) => (front > 0 ? hl[1] + (hl[0] - hl[1]) * front : hl[1] + (hl[2] - hl[1]) * -front) - side * 0.0;
  const fHair = (i) => {
    if (!hl || D[i * 2] !== REG.head || pr(i, 12) > 0.5) return -1;
    const hx = pr(i, 9), hy = pr(i, 10), hz = pr(i, 11);
    const rr = Math.hypot(hx, hy, hz) || 1;
    const phi = Math.atan2(hx, hz);
    let line = hairCut(Math.cos(phi), Math.abs(Math.sin(phi)));
    if (spec.hairStyle === 'balding') line = Math.cos(phi) > -0.3 ? 0.88 : line;
    return (hy / rr - line) * 0.1;
  };
  const fields = [];
  for (const [layer, fn] of [[LAYER.top, fTop], [LAYER.bottom, fBot], [LAYER.shoe, fShoe], [LAYER.sole, fSole], [LAYER.hair, fHair]]) {
    const f = field(fn);
    if (!f.some((v) => v > 0)) continue;
    slice(m, f, null, fields.filter(Boolean));
    for (let i = 0; i < m.n; i++) if (f[i] > 0) D[i * 2 + 1] |= 1 << layer;
    fields[layer] = f;
  }

  // ---- colours, texture coordinates, cloth thickness
  const n = m.n;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const pad = new Float64Array(n);
  const has = (i, l) => (D[i * 2 + 1] >> l) & 1;
  const thick = hl ? hl[3] * (spec.hairStyle === 'afro' || spec.hairStyle === 'curly' || spec.hairStyle === 'curlylong' ? 1 : 1) : 0;
  const curly = spec.hairStyle === 'afro' || spec.hairStyle === 'curly' || spec.hairStyle === 'curlylong';
  for (let i = 0; i < n; i++) {
    const o = i * FS, g = D[i * 2];
    const layer = has(i, LAYER.hair) ? LAYER.hair : has(i, LAYER.sole) ? LAYER.sole : has(i, LAYER.shoe) ? LAYER.shoe : has(i, LAYER.top) ? LAYER.top : has(i, LAYER.bottom) ? LAYER.bottom : LAYER.skin;
    const L = paint.layers[layer];
    let c = L.color, cell = L.cell, u = 0.5, v = 0.5;
    const hx = F[o + OR + 9], hy = F[o + OR + 10], hz = F[o + OR + 11];
    if (layer === LAYER.hair) {
      const [phi, th] = headAngles(hx, hy, hz);
      u = 0.5 + phi / (Math.PI * 2);
      v = 1 - th / Math.PI;
      const f = fields[LAYER.hair][i];
      let t = thick * smooth(0, hl[4] || 0.012, f);
      if (curly) t *= 1 + 0.18 * Math.sin(hx * 11 + hy * 4) * Math.cos(hz * 10 - hy * 7);
      pad[i] = t;
    } else if (g === REG.head && layer === LAYER.skin) {
      const [phi, th] = headAngles(hx, hy, hz);
      [u, v] = [paint.headCU(phi), 1 - th / Math.PI];
      cell = paint.faceCell;
      c = paint.faceTint;
    } else if (isArm(g)) {
      u = F[o + OR + 5];
      v = F[o + OR + 6];
    } else if (isLeg(g)) {
      u = F[o + OR + 7];
      v = F[o + OR + 8];
    } else {
      u = F[o + OR + 3];
      v = F[o + OR + 4];
    }
    if (layer !== LAYER.hair) {
      // cloth is thickest away from its edges
      const fade = (l) => smooth(0, 0.025, fields[l][i]);
      if (layer === LAYER.top) pad[i] = L.pad * fade(LAYER.top) + (has(i, LAYER.bottom) ? paint.layers[LAYER.bottom].pad * fade(LAYER.bottom) : 0);
      else if (layer === LAYER.bottom) pad[i] = L.pad * fade(LAYER.bottom);
      else if (layer === LAYER.shoe || layer === LAYER.sole) pad[i] = L.pad * smooth(0, 0.012, fields[LAYER.shoe] ? fields[LAYER.shoe][i] : fields[LAYER.sole][i] + 0.012);
      else pad[i] = 0;
    }
    const [U, V] = paint.cellUV(cell, clamp01(u), clamp01(v));
    uv[i * 2] = U;
    uv[i * 2 + 1] = V;
    // a touch of shading in the folds of the body
    const ao = 1 - 0.18 * smooth(0.3, 0.0, F[o + 4]) * (g === REG.torso || isLeg(g) ? smooth(0.62, 0.5, F[o + OR]) : 0);
    col[i * 3] = c.r * ao;
    col[i * 3 + 1] = c.g * ao;
    col[i * 3 + 2] = c.b * ao;
    // skin weights: the four biggest
    const ws = [];
    for (let b = 0; b < NB; b++) if (F[o + OW + b] > 0.004) ws.push([b, F[o + OW + b]]);
    ws.sort((p, q) => q[1] - p[1]);
    let tot = 0;
    for (let k = 0; k < 4 && k < ws.length; k++) tot += ws[k][1];
    for (let k = 0; k < 4; k++) {
      si[i * 4 + k] = ws[k] ? ws[k][0] : 0;
      sw[i * 4 + k] = ws[k] ? ws[k][1] / tot : 0;
    }
  }
  // the front of each foot (shoes get a smooth toe box over the sculpted toes)
  const feet = [];
  for (const [reg, ft] of [[REG.legL, B.footL], [REG.legR, B.footR]]) {
    const ids = [];
    let z1 = -Infinity;
    for (let i = 0; i < n; i++)
      if (D[i * 2] === reg && F[i * FS + OR + 14] < 0.07 && F[i * FS + OW + ft] > 0.5) {
        ids.push(i);
        z1 = Math.max(z1, F[i * FS + 2]);
      }
    const zb = z1 - 0.075 * S.k;
    let x0 = Infinity, x1 = -Infinity, yt = 0;
    for (const i of ids) {
      const x = F[i * FS], y = F[i * FS + 1], z = F[i * FS + 2];
      if (z > zb - 0.01) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
      }
      if (Math.abs(z - zb) < 0.012) yt = Math.max(yt, y);
    }
    feet.push({ ft, reg, x0, x1, zb, z1, yt });
  }
  // in shoes the toes hide inside the toe box
  if (!flip)
    for (let i = 0; i < n; i++) {
      const f = feet[D[i * 2] === REG.legL ? 0 : D[i * 2] === REG.legR ? 1 : -1];
      if (f && F[i * FS + OR + 14] < 0.07 && F[i * FS + 2] > f.zb - 0.004) pad[i] = -0.003;
    }
  // vertices that sit on top of each other (the two sides of a cut) move together: the thinner one wins
  const keyOf = (i) => Math.round(F[i * FS] * 1e5) + ',' + Math.round(F[i * FS + 1] * 1e5) + ',' + Math.round(F[i * FS + 2] * 1e5);
  const minPad = new Map();
  for (let i = 0; i < n; i++) {
    const k = keyOf(i), v = minPad.get(k);
    if (v === undefined || pad[i] < v) minPad.set(k, pad[i]);
  }
  // ---- where things are on this person (for hats, glasses and long hair)
  const hf = Fr[B.head];
  const onHead = (p) => [hf.O[0] + (p[0] - hf.Ot[0]) * hf.sa, hf.O[1] + (p[1] - hf.Ot[1]) * hf.sa, hf.O[2] + (p[2] - hf.Ot[2]) * hf.sa];
  const Hd = MODEL.head;
  const hC = onHead(Hd.c), hR = Hd.r.map((v) => v * hf.sa);
  // thick hair grows out from the middle of the head rather than straight off the skin, so it stays round
  const radial = Math.min(0.85, thick * 25);
  for (let i = 0; i < n; i++) {
    const o = i * FS;
    const p = minPad.get(keyOf(i));
    let nx = F[o + 3], ny = F[o + 4], nz = F[o + 5];
    let l = Math.hypot(nx, ny, nz) || 1;
    nor[i * 3] = nx / l;
    nor[i * 3 + 1] = ny / l;
    nor[i * 3 + 2] = nz / l;
    if (radial > 0 && p > 0 && has(i, LAYER.hair)) {
      const gx = (F[o] - hC[0]) / (hR[0] * hR[0]), gy = (F[o + 1] - hC[1]) / (hR[1] * hR[1]), gz = (F[o + 2] - hC[2]) / (hR[2] * hR[2]);
      const gl = Math.hypot(gx, gy, gz) || 1;
      nx = (nx / l) * (1 - radial) + (gx / gl) * radial;
      ny = (ny / l) * (1 - radial) + (gy / gl) * radial;
      nz = (nz / l) * (1 - radial) + (gz / gl) * radial;
      l = Math.hypot(nx, ny, nz) || 1;
    }
    pos[i * 3] = F[o] + (nx / l) * p;
    pos[i * 3 + 1] = F[o + 1] + (ny / l) * p;
    pos[i * 3 + 2] = F[o + 2] + (nz / l) * p;
  }
  const land = {
    headC: hC, headR: hR, eyeL: onHead(MODEL.face.eye), eyeR: onHead([-MODEL.face.eye[0], MODEL.face.eye[1], MODEL.face.eye[2]]),
    hairThick: thick, hs: hf.sa, feet,
  };
  // body width and depth between two heights (skirts), and where the back is (backpacks)
  const cz = S.J[B.hips][2];
  land.girth = (ya, yb) => {
    const lo = Math.min(ya, yb), hi = Math.max(ya, yb);
    let rx = 0, zf = 0, zb = 0;
    for (let i = 0; i < n; i++) {
      const g = D[i * 2];
      if (g === REG.head || isArm(g)) continue;
      const y = pos[i * 3 + 1];
      if (y < lo || y > hi) continue;
      rx = Math.max(rx, Math.abs(pos[i * 3]));
      zf = Math.max(zf, pos[i * 3 + 2] - cz);
      zb = Math.max(zb, cz - pos[i * 3 + 2]);
    }
    return { rx, zf, zb, cz };
  };
  // how far back the body reaches at (x, y): long hair lies on this
  const BD = { x0: -0.3, y0: S.J[B.hips][1], st: 0.012 };
  BD.nx = Math.ceil(0.6 / BD.st) + 1;
  BD.ny = Math.ceil((S.H - BD.y0) / BD.st) + 1;
  const back = new Float32Array(BD.nx * BD.ny).fill(Infinity);
  const I = m.I;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if ([a, b, c].some((v) => isArm(D[v * 2]) || isLeg(D[v * 2]))) continue;
    const x1 = pos[a * 3], y1 = pos[a * 3 + 1], x2 = pos[b * 3], y2 = pos[b * 3 + 1], x3 = pos[c * 3], y3 = pos[c * 3 + 1];
    const det = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3);
    if (Math.abs(det) < 1e-12) continue;
    const i0 = Math.max(0, Math.floor((Math.min(x1, x2, x3) - BD.x0) / BD.st)), i1 = Math.min(BD.nx - 1, Math.ceil((Math.max(x1, x2, x3) - BD.x0) / BD.st));
    const j0 = Math.max(0, Math.floor((Math.min(y1, y2, y3) - BD.y0) / BD.st)), j1 = Math.min(BD.ny - 1, Math.ceil((Math.max(y1, y2, y3) - BD.y0) / BD.st));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = BD.x0 + i * BD.st, y = BD.y0 + j * BD.st;
      const l1 = ((y2 - y3) * (x - x3) + (x3 - x2) * (y - y3)) / det, l2 = ((y3 - y1) * (x - x3) + (x1 - x3) * (y - y3)) / det, l3 = 1 - l1 - l2;
      if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
      const z = l1 * pos[a * 3 + 2] + l2 * pos[b * 3 + 2] + l3 * pos[c * 3 + 2];
      const k = j * BD.nx + i;
      if (z < back[k]) back[k] = z;
    }
  }
  land.backDepth = (x, y) => {
    const ii = Math.round((x - BD.x0) / BD.st), jj = Math.round((y - BD.y0) / BD.st);
    if (ii < 0 || jj < 0 || ii >= BD.nx || jj >= BD.ny) return Infinity;
    return back[jj * BD.nx + ii];
  };
  const chestY = 0.82 * S.Bh;
  land.backZ = 0;
  for (let i = 0; i < n; i++) if (D[i * 2] === REG.torso && Math.abs(pos[i * 3 + 1] - chestY) < 0.06 && Math.abs(pos[i * 3]) < 0.1) land.backZ = Math.min(land.backZ, pos[i * 3 + 2]);
  return { pos, nor, uv, col, si, sw, idx: m.I, land };
}

// for the debug viewer
export const _debug = { loadGLTF, autoWeights, reposeTargets, dqsDeform };
