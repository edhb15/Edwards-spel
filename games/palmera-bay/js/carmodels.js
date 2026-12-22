// The car models: loads models/cars/cars.bin (made by tools/palmera-cars, see models/cars/CREDITS.md).
// Seven body types in three levels of detail and five kinds of wheels. Every car is three meshes –
// the painted body, the glass, and everything else ("trim": lamps, grille, chrome, plastic) – and
// every vertex of the trim knows what it is made of, so that chrome shines and lamps can light up.
import * as THREE from '../lib/three.min.js';

// colour, roughness, metalness, light from the front lamps, light from the rear lamps
const LOOK = {
  CHROME: ['#c9cdd1', 0.18, 1], RAIL: ['#a9adb2', 0.3, 1], EXHAUST: ['#8d9196', 0.25, 1], GLOSS: ['#0a0b0d', 0.2, 0.2],
  PLASTIC: ['#15171a', 0.72, 0], SILL: ['#15171a', 0.66, 0], GRILLE: ['#070809', 0.55, 0.2],
  LAMPDARK: ['#33373d', 0.28, 0.6], LAMPCHROME: ['#c4c8cc', 0.15, 1], DRL: ['#f4f8ff', 0.3, 0, 1], PROJ: ['#cfdcea', 0.08, 0.4, 0.75],
  REDA: ['#b00808', 0.2, 0, 0, 1], REDB: ['#5a0505', 0.2, 0.1, 0, 0.16], FLENS: ['#8d99a5', 0.12, 0.3, 0.5], RLENS: ['#6e0707', 0.15, 0, 0, 0.45],
  REFL: ['#8a0a0a', 0.2, 0], AMBER: ['#a05008', 0.2, 0],
  WHEEL_TYRE: ['#17181a', 0.85, 0], WHEEL_RIM: ['#8f949a', 0.32, 0.9], WHEEL_HUB: ['#6d7176', 0.4, 0.8], WHEEL_DISC: ['#3c3f43', 0.5, 0.6],
};
// the rims by kind of wheel (0: five double spokes, 1: ten thin, 2: five wide, 3: dark sports wheel, 4: steel wheel)
const RIMS = [null, null, ['#7f848a', 0.35, 0.85], ['#33363b', 0.28, 0.8], ['#73787e', 0.5, 0.5]];

export let CARMODELS = null;

export async function loadCarModels(url = 'models/cars/cars.bin') {
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const buf = await res.arrayBuffer();
  const dv = new DataView(buf);
  if (dv.getUint32(0) !== 0x50424331) throw new Error('not a car file'); // "PBC1"
  const hl = dv.getUint32(4, true), base = 8 + hl;
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
  const c = new THREE.Color();
  const geo = (m, trim, rim) => {
    const g = new THREE.BufferGeometry();
    const p = new Int16Array(buf, base + m.p, m.nv * 3), pos = new Float32Array(m.nv * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = p[i] / 10000;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // (four bytes for each normal: graphics chips want them in steps of four)
    const n = new Int8Array(buf, base + m.n, m.nv * 3), nrm = new Int8Array(m.nv * 4);
    for (let i = 0; i < m.nv; i++) for (let k = 0; k < 3; k++) nrm[i * 4 + k] = n[i * 3 + k];
    const ib = new THREE.InterleavedBuffer(nrm, 4);
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 0, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, base + m.i, m.ni).slice(), 1));
    if (trim) {
      const part = new Uint8Array(buf, base + m.c, m.nv), col = new Float32Array(m.nv * 3), mat = new Uint8Array(m.nv * 4);
      const looks = H.parts.map((name) => {
        const L = (rim && name === 'WHEEL_RIM' && rim) || LOOK[name] || LOOK.GLOSS;
        c.set(L[0]);
        return [c.r, c.g, c.b, L[1] * 255, L[2] * 255, (L[3] || 0) * 255, (L[4] || 0) * 255];
      });
      for (let i = 0; i < m.nv; i++) {
        const L = looks[part[i]];
        col.set([L[0], L[1], L[2]], i * 3);
        mat.set([L[3], L[4], L[5], L[6]], i * 4);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4, true));
    }
    g.computeBoundingSphere();
    return g;
  };
  CARMODELS = {
    cars: H.cars.map((k) => ({ ...k, lods: k.lods.map((l) => ({ body: geo(l.body), glass: geo(l.glass), trim: geo(l.trim, true) })) })),
    wheels: H.wheels.map((w, i) => w.lods.map((l) => geo(l, true, RIMS[i]))),
  };
  return CARMODELS;
}

// The trim's material: reads what every vertex is made of (aMat), and how brightly each car's lamps shine (iGlow).
export function trimMaterial(lamps) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aMat;\nvarying vec4 vMat;\n${lamps ? 'attribute vec2 iGlow;\nvarying vec2 vGlow;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n\tvMat = aMat;\n${lamps ? '\tvGlow = iGlow;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vMat;\n${lamps ? 'varying vec2 vGlow;' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;');
    if (lamps)
      sh.fragmentShader = sh.fragmentShader
        // (iGlow below zero: a burnt-out wreck, sooty all over)
        .replace('#include <color_fragment>', '#include <color_fragment>\n\tfloat burnt = step( vGlow.x, -0.5 );\n\tdiffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.02, 0.018, 0.016 ), burnt );')
        .replace('float roughnessFactor = vMat.x;', 'float roughnessFactor = mix( vMat.x, 0.9, burnt );')
        .replace('float metalnessFactor = vMat.y;', 'float metalnessFactor = vMat.y * ( 1.0 - burnt );')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += ( 1.0 - burnt ) * ( vec3( 1.0, 0.95, 0.86 ) * vMat.z * vGlow.x + vec3( 1.0, 0.035, 0.025 ) * vMat.w * vGlow.y );');
  };
  m.customProgramCacheKey = () => 'car-trim-' + !!lamps;
  return m;
}
