// Street furniture and plants: palms, trees, street lights, benches, bins, traffic signals,
// beach umbrellas … Each is built once and drawn many times (instancing).
import * as THREE from '../lib/three.min.js';
import { GB, paint } from './geo.js';
import { rng, lerp } from './util.js';
import * as T from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- palms
// lod 1: the same palm with far fewer triangles, for palms far from the camera (2: fewer still, for the horizon)
export function palmGeometry(seed, lod = 0) {
  const r = rng(seed);
  const H = r.range(7, 11.5);
  const lean = r.range(0.4, 2.2);
  const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(lean * 0.2, H * 0.35, 0), V(lean * 0.65, H * 0.72, 0), V(lean, H, 0)]);
  // tapered tube with a flared foot
  const segs = [18, 5, 2][lod], ring = [10, 5, 3][lod];
  const pos = [], nrm = [], uv = [], idx = [];
  const frames = curve.computeFrenetFrames(segs, false);
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const p = curve.getPointAt(t);
    const rad = lerp(0.27, 0.17, t) + Math.max(0, 0.12 - t) * 1.6;
    const N = frames.normals[s], B = frames.binormals[s];
    for (let k = 0; k <= ring; k++) {
      const a = (k / ring) * Math.PI * 2;
      const cx = Math.cos(a), sx = Math.sin(a);
      const n = N.clone().multiplyScalar(cx).add(B.clone().multiplyScalar(sx));
      pos.push(p.x + n.x * rad, p.y + n.y * rad, p.z + n.z * rad);
      nrm.push(n.x, n.y, n.z);
      uv.push(k / ring, (t * H) / 2.4);
    }
  }
  for (let s = 0; s < segs; s++)
    for (let k = 0; k < ring; k++) {
      const a = s * (ring + 1) + k, b = a + ring + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const trunk = new THREE.BufferGeometry();
  trunk.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  trunk.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  trunk.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  trunk.setIndex(idx);

  // fronds: drooping strips folded in a V
  const top = curve.getPointAt(1);
  const fp = [], fn = [], fu = [], fi = [];
  const n = r.int(10, 13);
  for (let f = 0; f < n; f++) {
    const az = (f / n) * Math.PI * 2 + r.range(-0.2, 0.2);
    const L = r.range(3.4, 4.8);
    const e0 = f % 3 === 0 ? r.range(0.7, 1.1) : r.range(0.15, 0.6);
    const droop = r.range(0.18, 0.3);
    const dir = V(Math.cos(az), 0, Math.sin(az));
    const side = V(-dir.z, 0, dir.x);
    const steps = [10, 4, 2][lod];
    const base = fp.length / 3;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const d = t * L;
      const hx = d * Math.cos(e0), hy = d * Math.sin(e0) - droop * d * d;
      const c = top.clone().add(dir.clone().multiplyScalar(hx + 0.2)).add(V(0, hy + 0.1, 0));
      const w = 0.75 * Math.sin(Math.min(1, t * 1.25 + 0.08) * Math.PI) + 0.05;
      const fold = 0.22 * w;
      for (const k of [-1, 0, 1]) {
        const pnt = c.clone().add(side.clone().multiplyScalar(k * w));
        if (k !== 0) pnt.y -= fold;
        fp.push(pnt.x, pnt.y, pnt.z);
        fn.push(0, 1, 0);
        fu.push(t, (k + 1) / 2);
      }
    }
    for (let s = 0; s < steps; s++)
      for (let k = 0; k < 2; k++) {
        const a = base + s * 3 + k, b = a + 3;
        fi.push(a, b, a + 1, b, b + 1, a + 1);
      }
  }
  const fronds = new THREE.BufferGeometry();
  fronds.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  fronds.setAttribute('normal', new THREE.Float32BufferAttribute(fn, 3));
  fronds.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2));
  fronds.setIndex(fi);
  fronds.computeVertexNormals();
  return { trunk, fronds, top };
}

let palmMats = null;
export const windTime = { value: 0 };
export function palmMaterials() {
  if (palmMats) return palmMats;
  const bark = new THREE.MeshStandardMaterial({ map: T.palmBark(), roughness: 0.95 });
  const frond = new THREE.MeshStandardMaterial({ map: T.palmFrond(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 });
  frond.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windTime;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21;
      #else
        float ph = 0.0;
      #endif
      float reach = length(position.xz);
      transformed.y += sin(uWind * 1.7 + ph + reach * 0.6) * 0.06 * reach;
      transformed.x += sin(uWind * 1.1 + ph) * 0.03 * reach;`,
    );
  };
  palmMats = { bark, frond };
  return palmMats;
}

// ---------------------------------------------------------------- round trees
// lod 1: far away (a tenth of the triangles)
export function treeGeometry(seed, lod = 0) {
  const r = rng(seed);
  const gb = new GB(true);
  const trunkH = r.range(2.2, 3.2);
  const m = new THREE.Matrix4();
  const trunk = new THREE.CylinderGeometry(0.14, 0.22, trunkH, lod ? 3 : 7, 1, true);
  m.makeTranslation(0, trunkH / 2, 0);
  gb.addGeometry(paint(trunk, '#6b5440'), m, new THREE.Color('#6b5440'));
  const blobs = r.int(5, 8);
  for (let b = 0; b < blobs; b++) {
    const ico = new THREE.IcosahedronGeometry(r.range(1.1, 1.9), lod ? 0 : 1);
    const p = ico.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const s = 1 + (Math.sin(p.getX(k) * 3.1 + seed) * Math.cos(p.getZ(k) * 2.7 + b) * 0.18);
      p.setXYZ(k, p.getX(k) * s, p.getY(k) * s * 0.85, p.getZ(k) * s);
    }
    // (round, soft leaves: the light goes smoothly round every clump)
    const nn = ico.attributes.normal, vv = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      vv.fromBufferAttribute(p, k).normalize();
      nn.setXYZ(k, vv.x, vv.y, vv.z);
    }
    const a = r() * Math.PI * 2, d = b === 0 ? 0 : r.range(0.8, 1.6);
    m.makeTranslation(Math.cos(a) * d, trunkH + 1.0 + r.range(0, 1.4), Math.sin(a) * d);
    const c = new THREE.Color().setHSL(0.24 + r() * 0.06, 0.45 + r() * 0.15, 0.2 + r() * 0.1);
    if (lod && b % 2) continue;
    if (lod) m.scale(new THREE.Vector3(1.2, 1.15, 1.2));
    gb.addGeometry(ico, m, c);
  }
  return gb.geometry();
}

// ---------------------------------------------------------------- street furniture (vertex coloured)
function cyl(gb, r0, r1, h, x, y, z, color, seg = 10) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg);
  gb.addGeometry(g, new THREE.Matrix4().makeTranslation(x, y + h / 2, z), new THREE.Color(color));
}
function bx(gb, x0, y0, z0, x1, y1, z1, color) {
  gb.box(x0, y0, z0, x1, y1, z1, new THREE.Color(color), 0.5, { bottom: true });
}

// street light: pole at origin, arm towards +x
export function lampGeometry() {
  const gb = new GB(true);
  cyl(gb, 0.14, 0.09, 7.8, 0, 0, 0, '#3b3f44');
  cyl(gb, 0.22, 0.2, 0.6, 0, 0, 0, '#34383c');
  bx(gb, 0, 7.62, -0.06, 2.1, 7.74, 0.06, '#3b3f44');
  bx(gb, 1.55, 7.5, -0.2, 2.35, 7.72, 0.2, '#2f3337');
  return gb.geometry();
}
export function lampLensGeometry() {
  const g = new THREE.BoxGeometry(0.7, 0.05, 0.3);
  g.translate(1.95, 7.48, 0);
  return g;
}

// bench along x, people face +z
export function benchGeometry() {
  const gb = new GB(true);
  const wood = '#9a6b43', iron = '#2b2d30';
  for (let k = 0; k < 3; k++) bx(gb, -0.9, 0.44, -0.2 + k * 0.14, 0.9, 0.48, -0.09 + k * 0.14, wood);
  for (let k = 0; k < 2; k++) bx(gb, -0.9, 0.6 + k * 0.17, -0.27, 0.9, 0.72 + k * 0.17, -0.23, wood);
  for (const x of [-0.75, 0.75]) {
    bx(gb, x - 0.03, 0, -0.22, x + 0.03, 0.46, -0.16, iron);
    bx(gb, x - 0.03, 0, 0.12, x + 0.03, 0.46, 0.18, iron);
    bx(gb, x - 0.03, 0.44, -0.28, x + 0.03, 0.95, -0.22, iron);
  }
  return gb.geometry();
}

export function binGeometry() {
  const gb = new GB(true);
  cyl(gb, 0.28, 0.3, 0.95, 0, 0, 0, '#2f4a36', 12);
  cyl(gb, 0.33, 0.31, 0.08, 0, 0.95, 0, '#26302a', 12);
  return gb.geometry();
}

export function hydrantGeometry() {
  const gb = new GB(true);
  cyl(gb, 0.16, 0.14, 0.55, 0, 0, 0, '#d8b12a', 10);
  cyl(gb, 0.12, 0.05, 0.16, 0, 0.55, 0, '#c9a223', 10);
  bx(gb, -0.22, 0.32, -0.05, 0.22, 0.42, 0.05, '#c9a223');
  return gb.geometry();
}

// traffic signal mast: pole at origin, arm along +x, head faces -z
export function signalGeometry() {
  const gb = new GB(true);
  cyl(gb, 0.17, 0.13, 6.3, 0, 0, 0, '#5c6066');
  bx(gb, 0, 5.85, -0.07, 6.4, 6.0, 0.07, '#5c6066');
  bx(gb, 6.08, 5.0, -0.12, 6.52, 6.2, 0.18, '#d8b02a');
  bx(gb, 5.95, 4.9, 0.18, 6.65, 6.3, 0.22, '#222');
  // a small street-name sign on the pole
  bx(gb, 0.3, 5.2, -0.02, 1.9, 5.55, 0.02, '#1f6f43');
  return gb.geometry();
}
export const SIGNAL_LENS = [
  [6.3, 5.98, -0.14],
  [6.3, 5.6, -0.14],
  [6.3, 5.22, -0.14],
];

export function umbrellaGeometry(colors) {
  const gb = new GB(true);
  cyl(gb, 0.03, 0.03, 2.3, 0, 0, 0, '#e8e2d8', 6);
  const seg = 10, R = 1.25, top = 2.45, low = 2.05;
  for (let k = 0; k < seg; k++) {
    const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
    const c = new THREE.Color(colors[k % colors.length]);
    const p0 = [Math.cos(a0) * R, low, Math.sin(a0) * R], p1 = [Math.cos(a1) * R, low, Math.sin(a1) * R];
    const n = new THREE.Vector3(Math.cos((a0 + a1) / 2), 0.9, Math.sin((a0 + a1) / 2)).normalize();
    gb.quad(p1, p0, [0, top, 0], [0, top, 0], [n.x, n.y, n.z], [0, 0], [1, 0], [1, 1], [0, 1], c);
  }
  return gb.geometry();
}

export function loungerGeometry(color) {
  const gb = new GB(true);
  bx(gb, -0.32, 0.2, -0.95, 0.32, 0.3, 0.55, '#f2f0ea');
  // raised back
  gb.obox(0, 0.55, 0.78, 0.64, 0.08, 0.6, 0, new THREE.Color(color));
  for (const [x, z] of [[-0.28, -0.9], [0.28, -0.9], [-0.28, 0.5], [0.28, 0.5]]) bx(gb, x - 0.03, 0, z - 0.03, x + 0.03, 0.2, z + 0.03, '#d9d6cf');
  bx(gb, -0.3, 0.3, -0.92, 0.3, 0.36, 0.52, color);
  return gb.geometry();
}

export function cafeSetGeometry(color) {
  const gb = new GB(true);
  cyl(gb, 0.38, 0.38, 0.04, 0, 0.74, 0, '#e9e6df', 14);
  cyl(gb, 0.04, 0.04, 0.74, 0, 0, 0, '#333', 6);
  for (const s of [-1, 1]) {
    bx(gb, s * 0.65 - 0.2, 0.44, -0.2, s * 0.65 + 0.2, 0.48, 0.2, '#3a3a3a');
    bx(gb, s * 0.65 + s * 0.17, 0.44, -0.2, s * 0.65 + s * 0.21, 0.9, 0.2, '#3a3a3a');
    for (const z of [-0.17, 0.17]) bx(gb, s * 0.65 - 0.02, 0, z - 0.02, s * 0.65 + 0.02, 0.44, z + 0.02, '#3a3a3a');
  }
  // square umbrella
  cyl(gb, 0.025, 0.025, 2.4, 0, 0.74, 0, '#ddd', 6);
  const c = new THREE.Color(color);
  const t = 2.95, l = 2.55, R = 1.3;
  const P = [[R, l, R], [-R, l, R], [-R, l, -R], [R, l, -R]];
  for (let k = 0; k < 4; k++) {
    const a = P[k], b = P[(k + 1) % 4];
    const nx = (a[0] + b[0]) / 2, nz = (a[2] + b[2]) / 2;
    const n = new THREE.Vector3(nx, 1.6, nz).normalize();
    gb.quad(b, a, [0, t, 0], [0, t, 0], [n.x, n.y, n.z], [0, 0], [1, 0], [1, 1], [0, 1], c);
  }
  return gb.geometry();
}

// pastel lifeguard hut on stilts, facing +x (the sea)
export function lifeguardGeometry(color) {
  const gb = new GB(true);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) bx(gb, x - 0.08, 0, z - 0.08, x + 0.08, 1.8, z + 0.08, '#e9e4da');
  bx(gb, -1.4, 1.8, -1.4, 1.6, 1.95, 1.4, '#e9e4da');
  bx(gb, -1.2, 1.95, -1.2, 1.2, 3.9, 1.2, color);
  bx(gb, 1.21, 2.7, -0.8, 1.23, 3.5, 0.8, '#26485c');
  gb.obox(0, 4.05, 0, 2.9, 0.3, 2.9, 0, new THREE.Color('#ff5e5e'));
  bx(gb, -0.3, 4.2, -0.3, 0.3, 4.4, 0.3, '#ff5e5e');
  // ramp down to the sand
  for (let k = 0; k < 8; k++) {
    const x = -1.4 - k * 0.35;
    bx(gb, x - 0.35, 0, -0.5, x, 1.8 - k * 0.22, 0.5, '#e9e4da');
  }
  cyl(gb, 0.03, 0.03, 2.2, 1.4, 4.2, 1.2, '#ddd', 6);
  bx(gb, 1.43, 5.6, 1.2, 1.45, 6.1, 1.95, '#ff4040');
  return gb.geometry();
}

export function foodTruckGeometry(color) {
  const gb = new GB(true);
  bx(gb, -2.8, 0.55, -1.05, 2.8, 2.9, 1.05, color);
  bx(gb, 1.6, 0.55, -1.06, 2.8, 2.0, 1.06, '#2a3440');
  bx(gb, -1.8, 1.25, 1.05, 1.2, 2.3, 1.1, '#20262c');
  bx(gb, -1.9, 1.2, 1.05, 1.3, 1.28, 1.55, '#c9c3b8');
  gb.obox(-0.3, 2.55, 1.55, 3.2, 0.06, 1.0, 0, new THREE.Color('#f5f1e8'));
  for (const [x, z] of [[-1.9, -1.05], [1.9, -1.05], [-1.9, 1.05], [1.9, 1.05]]) {
    const w = new THREE.CylinderGeometry(0.38, 0.38, 0.26, 12);
    w.rotateX(Math.PI / 2);
    gb.addGeometry(w, new THREE.Matrix4().makeTranslation(x, 0.38, z), new THREE.Color('#1c1c1c'));
  }
  return gb.geometry();
}

export function towelGeometry() {
  const gb = new GB(true);
  gb.box(-0.45, 0.0, -0.95, 0.45, 0.025, 0.95, new THREE.Color('#ffffff'));
  return gb.geometry();
}

// ---------------------------------------------------------------- instancing helper
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
export class Instancer {
  constructor() {
    this.list = [];
  }
  add(x, y, z, rotY = 0, scale = 1, color) {
    const it = { x, y, z, rotY, scale, color };
    this.list.push(it);
    return it;
  }
  mesh(geo, mat, { shadow = true, receive = true } = {}) {
    if (!this.list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, this.list.length);
    this.list.forEach((it, i) => {
      _p.set(it.x, it.y, it.z);
      _q.setFromEuler(_e.set(0, it.rotY, 0));
      _s.setScalar(it.scale);
      m.setMatrixAt(i, _m.compose(_p, _q, _s));
      if (it.color) m.setColorAt(i, new THREE.Color(it.color));
      // every mesh this item is drawn in (a prop that falls over hides itself in all of them)
      (it.refs = it.refs || []).push(m, i);
    });
    m.castShadow = shadow;
    m.receiveShadow = receive;
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    return m;
  }
}
