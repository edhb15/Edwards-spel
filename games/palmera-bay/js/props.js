// Street furniture and plants: palms, trees, street lights, benches, bins, traffic signals,
// beach umbrellas … Each is built once and drawn many times (instancing).
import * as THREE from '../lib/three.min.js';
import { GB, paint } from './geo.js';
import { signal } from './kitbash.js';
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
// The street furniture, the cafes, the beach and the food trucks are built in the workshop (kitbash.js).
// where the three lamps of a traffic light are, from the foot of its mast
export const SIGNAL_LENS = [
  [6.3, 5.98, -0.14],
  [6.3, 5.6, -0.14],
  [6.3, 5.22, -0.14],
];
export {
  lamp as lampGeometry, lampLens as lampLensGeometry, bench as benchGeometry, bin as binGeometry, hydrant as hydrantGeometry, umbrella as umbrellaGeometry,
  lounger as loungerGeometry, cafeSet as cafeSetGeometry, lifeguard as lifeguardGeometry, foodTruck as foodTruckGeometry,
} from './kitbash.js';
export const signalGeometry = (far = false) => signal(SIGNAL_LENS, far);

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
