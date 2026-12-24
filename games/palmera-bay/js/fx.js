// Effects for the action: bullet tracers, muzzle flashes, dust, sparks and splashes where bullets
// land, smoke and flames from damaged cars, and big explosions (a fireball, a column of smoke, a
// ring of dust, glowing embers, flying debris, burning bits on the ground and a scorch mark).
// Fire and smoke are soft textured sprites that always face the camera: one draw call for
// everything that glows and one for everything that is smoke or dust, drawn back to front. The
// textures are painted on a canvas when the game starts. Smoke is lit like the rest of the city
// (bright by day, dark at night) and glows orange from the fire inside it. A light flashes with
// explosions and shots, and burning cars light up the street at night (not on phones).
// People bleed when they are shot or killed: a spray of drops that land and leave little splats,
// and a pool that slowly spreads under a body (marks on the ground have their own batch, so the
// smoke never pushes them out). It can be turned off in the pause menu (Blood).
import * as THREE from '../lib/three.min.js';
import { groundHeight, WATER_Y } from './city.js';
import { clamp, rng } from './util.js';

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _c = new THREE.Color(), _c2 = new THREE.Color();
const Z = new THREE.Vector3(0, 0, 1), _e = new THREE.Euler();
const R = (a, b) => a + Math.random() * (b - a);
const WIND_X = -0.8, WIND_Z = 0.3; // a sea breeze, blowing inland

// atlas cells (4 x 4)
const PUFF = [0, 1, 2, 3], DOT = 4, STAR = 5, SCORCH = 6, RING = 7, POOL = 8, SPLAT = 9, DROP = 10, SMEAR = 11;
const puffCell = () => PUFF[(Math.random() * 4) | 0];

// colour over life (r, g, b can go above 1: it glows)
const FIRE = [[0, 4.2, 3.4, 2.3], [0.1, 3.4, 2.0, 0.7], [0.32, 2.3, 0.9, 0.2], [0.6, 1.1, 0.3, 0.06], [1, 0, 0, 0]];
const BALL = [[0, 3.0, 2.2, 1.2], [0.08, 2.7, 1.5, 0.45], [0.3, 2.3, 0.95, 0.2], [0.6, 1.1, 0.3, 0.05], [1, 0, 0, 0]];
const EMBER = [[0, 3.2, 2.4, 1.2], [0.25, 2.8, 1.2, 0.3], [1, 0.7, 0.12, 0.02]];
function ramp(r, f, out) {
  let i = 0;
  while (i < r.length - 2 && r[i + 1][0] < f) i++;
  const a = r[i], b = r[i + 1], t = clamp((f - a[0]) / (b[0] - a[0] || 1), 0, 1);
  out[0] = a[1] + (b[1] - a[1]) * t;
  out[1] = a[2] + (b[2] - a[2]) * t;
  out[2] = a[3] + (b[3] - a[3]) * t;
}
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------ the textures
function atlas() {
  const C = 128, cv = document.createElement('canvas');
  cv.width = C * 4;
  cv.height = C * 4;
  const g = cv.getContext('2d');
  // cells 0-3 are in the bottom row of the canvas (the texture is flipped)
  const at = (cell) => [(cell % 4) * C + C / 2, (3 - Math.floor(cell / 4)) * C + C / 2];
  const blob = (x, y, r, rgb, a) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${rgb},${a})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  const mask = (cx, cy, r) => {
    g.globalCompositeOperation = 'destination-in';
    const gr = g.createRadialGradient(cx, cy, r * 0.25, cx, cy, r);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(cx - C / 2, cy - C / 2, C, C);
    g.globalCompositeOperation = 'source-over';
  };
  // billowing puffs, lighter on top
  for (const cell of PUFF) {
    const [cx, cy] = at(cell), r = rng(91 + cell * 7);
    g.save();
    g.beginPath();
    g.rect(cx - C / 2, cy - C / 2, C, C);
    g.clip();
    for (let i = 0; i < 34; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * C * 0.27, rr = C * (0.1 + r() * 0.17);
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      const v = Math.round(255 * (0.62 + 0.38 * clamp(1 - (y - cy + C * 0.3) / (C * 0.6), 0, 1)));
      blob(x, y, rr, `${v},${v},${v}`, 0.5);
      blob(x - rr * 0.2, y - rr * 0.3, rr * 0.55, '255,255,255', 0.35);
    }
    for (let i = 0; i < 14; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * C * 0.3;
      g.globalCompositeOperation = 'source-atop';
      blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d + C * 0.06, C * (0.05 + r() * 0.08), '90,90,90', 0.35);
      g.globalCompositeOperation = 'source-over';
    }
    mask(cx, cy, C * 0.47);
    g.restore();
  }
  // a soft round glow
  {
    const [cx, cy] = at(DOT);
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, C * 0.48);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.2, 'rgba(255,255,255,0.75)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.2)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(cx - C / 2, cy - C / 2, C, C);
  }
  // a muzzle-flash star
  {
    const [cx, cy] = at(STAR), r = rng(5);
    g.save();
    g.translate(cx, cy);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.283 + r() * 0.4, L = C * (0.26 + r() * 0.2), w = C * (0.035 + r() * 0.03);
      g.save();
      g.rotate(a);
      const gr = g.createLinearGradient(0, 0, L, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, -w);
      g.lineTo(L, 0);
      g.lineTo(0, w);
      g.fill();
      g.restore();
    }
    g.restore();
    blob(cx, cy, C * 0.2, '255,255,255', 1);
  }
  // a scorch mark
  {
    const [cx, cy] = at(SCORCH), r = rng(17);
    g.save();
    g.beginPath();
    g.rect(cx - C / 2, cy - C / 2, C, C);
    g.clip();
    for (let i = 0; i < 40; i++) {
      const a = r() * 6.283, d = Math.pow(r(), 0.7) * C * 0.3;
      blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, C * (0.06 + r() * 0.14), '255,255,255', 0.7);
    }
    // streaks out from the middle
    for (let i = 0; i < 16; i++) {
      const a = r() * 6.283, L = C * (0.28 + r() * 0.18);
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = 2 + r() * 4;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L);
      g.stroke();
    }
    mask(cx, cy, C * 0.48);
    g.restore();
  }
  // a ring (shock wave dust, ripples on the water)
  {
    const [cx, cy] = at(RING);
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, C * 0.48);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.05)');
    gr.addColorStop(0.8, 'rgba(255,255,255,0.85)');
    gr.addColorStop(0.92, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(cx - C / 2, cy - C / 2, C, C);
  }
  // blood: a pool with a darker rim and a glossy middle, splats of drops, a single drop, a smear
  {
    const [cx, cy] = at(POOL), r = rng(311);
    g.save();
    g.beginPath();
    g.rect(cx - C / 2, cy - C / 2, C, C);
    g.clip();
    // an uneven puddle: overlapping blobs, solid in the middle
    for (let i = 0; i < 26; i++) {
      const a = r() * 6.283, d = Math.pow(r(), 0.8) * C * 0.2;
      const rr = C * (0.1 + r() * 0.12);
      g.fillStyle = 'rgba(255,255,255,1)';
      g.beginPath();
      g.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rr, rr * (0.7 + r() * 0.3), r() * 3, 0, 7);
      g.fill();
    }
    // runs out from the edge
    for (let i = 0; i < 7; i++) {
      const a = r() * 6.283, d0 = C * 0.22, L = C * (0.05 + r() * 0.16);
      g.strokeStyle = 'rgba(255,255,255,1)';
      g.lineWidth = 3 + r() * 6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * d0, cy + Math.sin(a) * d0);
      g.lineTo(cx + Math.cos(a) * (d0 + L), cy + Math.sin(a) * (d0 + L));
      g.stroke();
    }
    // the rim dries darker, the middle is wet: a little lighter (the shader multiplies by the colour)
    g.globalCompositeOperation = 'source-atop';
    const gr = g.createRadialGradient(cx - C * 0.04, cy - C * 0.05, 0, cx, cy, C * 0.42);
    gr.addColorStop(0, 'rgba(255,235,235,1)');
    gr.addColorStop(0.55, 'rgba(225,205,205,1)');
    gr.addColorStop(1, 'rgba(120,95,95,1)');
    g.fillStyle = gr;
    g.fillRect(cx - C / 2, cy - C / 2, C, C);
    g.globalCompositeOperation = 'source-over';
    g.restore();
  }
  {
    const [cx, cy] = at(SPLAT), r = rng(77);
    g.save();
    g.beginPath();
    g.rect(cx - C / 2, cy - C / 2, C, C);
    g.clip();
    g.fillStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    g.arc(cx, cy, C * 0.11, 0, 7);
    g.fill();
    for (let i = 0; i < 30; i++) {
      const a = r() * 6.283, d = C * (0.08 + Math.pow(r(), 1.6) * 0.36), rr = C * (0.008 + r() * 0.035) * (1 - d / (C * 0.5));
      g.beginPath();
      g.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rr * 1.8, rr, a, 0, 7);
      g.fill();
    }
    g.restore();
  }
  {
    const [cx, cy] = at(DROP);
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, C * 0.42);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.95)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(cx, cy, C * 0.42, 0, 7);
    g.fill();
  }
  {
    const [cx, cy] = at(SMEAR), r = rng(19);
    g.save();
    g.beginPath();
    g.rect(cx - C / 2, cy - C / 2, C, C);
    g.clip();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 14; i++) {
      const y = cy + (r() - 0.5) * C * 0.22, x0 = cx - C * 0.4 + r() * C * 0.1, x1 = cx + C * (0.05 + r() * 0.35);
      g.beginPath();
      g.ellipse((x0 + x1) / 2, y, (x1 - x0) / 2, C * (0.012 + r() * 0.03), 0, 0, 7);
      g.fill();
    }
    g.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 2;
  return tex;
}

const VS = `
attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; attribute vec4 aD;
varying vec2 vUv; varying vec4 vCol; varying float vHeat;
#include <fog_pars_vertex>
void main() {
  float s = aA.w;
  vec2 c = position.xy;
  vec4 mvPosition;
  float cs = cos(aC.x), sn = sin(aC.x);
  if (aC.w > 0.5) {
    // lying flat on the ground (scorch marks, rings)
    mvPosition = modelViewMatrix * vec4(aA.xyz + vec3(c.x * cs - c.y * sn, 0.0, c.x * sn + c.y * cs) * s, 1.0);
  } else {
    mvPosition = modelViewMatrix * vec4(aA.xyz, 1.0);
    vec3 v = (modelViewMatrix * vec4(aD.xyz, 0.0)).xyz;
    float L = length(v.xy);
    if (aD.w > 0.0 && L > 1e-3) {
      // a streak along the way it flies (sparks)
      vec2 d = v.xy / L;
      mvPosition.xy += d * c.y * (s + L * aD.w) + vec2(-d.y, d.x) * c.x * s;
    } else {
      mvPosition.xy += vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) * s;
    }
  }
  vUv = (vec2(mod(aC.y, 4.0), floor(aC.y / 4.0)) + uv) * vec2(0.25, 0.25);
  vCol = aB;
  // fade out what comes right up to the camera
  vCol.a *= smoothstep(0.15, 0.8 + s * 0.3, -mvPosition.z);
  vHeat = aC.z;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FS = `
uniform sampler2D map; uniform vec3 uLight;
varying vec2 vUv; varying vec4 vCol; varying float vHeat;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv);
  #ifdef ADDITIVE
    gl_FragColor = vec4(vCol.rgb * t.rgb, vCol.a * t.a);
  #else
    gl_FragColor = vec4(vCol.rgb * t.rgb * uLight + vec3(1.0, 0.4, 0.09) * vHeat * t.r, vCol.a * t.a);
  #endif
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(- fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    #ifdef ADDITIVE
      gl_FragColor.a *= 1.0 - fogFactor;
    #else
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
    #endif
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// a batch of camera-facing sprites
class Sprites {
  constructor(scene, tex, light, cap, additive, order) {
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    this.arr = [];
    for (const k of ['aA', 'aB', 'aC', 'aD']) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(k, a);
      this.arr.push(a);
    }
    g.instanceCount = 0;
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);
    uniforms.map = { value: tex };
    uniforms.uLight = { value: light };
    const mat = new THREE.ShaderMaterial({
      uniforms, vertexShader: VS, fragmentShader: FS, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: !additive, defines: additive ? { ADDITIVE: 1 } : {},
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
    this.geo = g;
    this.cap = cap;
    this.list = [];
  }
  add(p) {
    // full: the oldest goes (but not a mark on the ground)
    if (this.list.length >= this.cap) {
      const i = this.list.findIndex((q) => !q.keep);
      this.list.splice(i < 0 ? 0 : i, 1);
    }
    this.list.push(p);
    return p;
  }
}

// a particle: everything has a default
function P(o) {
  return Object.assign({ t: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, grow: 1, rot: Math.random() * 6.283, spin: 0, cell: DOT,
    drag: 0, grav: 0, buoy: 0, wind: 0, a: 1, fin: 0.05, fout: 0.6, r: 1, g: 1, b: 1, r1: null, ramp: null, heat: 0, heatT: 0.3,
    stretch: 0, flat: 0, keep: false, bounce: 0, fy: -99, lift: 0.32, gT: 0 }, o);
}
const _col = [0, 0, 0];

export class FX {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.env = opts.env || null;
    this.camera = opts.camera || null;
    this.q = opts.q || {};
    this.k = this.q.low ? 0.6 : 1; // fewer bits on phones
    const tex = atlas();
    this.uLight = new THREE.Color(1, 1, 1);
    this.smoke = new Sprites(scene, tex, this.uLight, this.q.low ? 380 : 640, false, 4);
    this.glow = new Sprites(scene, tex, this.uLight, this.q.low ? 480 : 800, true, 5);
    // marks on the ground that stay a while (blood)
    this.marks = new Sprites(scene, tex, this.uLight, this.q.low ? 90 : 180, false, 3);
    this.marks.mesh.material.polygonOffset = true;
    this.marks.mesh.material.polygonOffsetFactor = -2;
    this.marks.mesh.material.polygonOffsetUnits = -2;
    this.bloodOn = true;
    this.P = P; // (destroy.js makes its own dust)
    this.puffCell = puffCell;
    // solid bits that fly about: debris and chips of stone
    const dm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.2, flatShading: true });
    this.debris = { im: new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), dm, 200), list: [], cap: 200 };
    const im = this.debris.im;
    im.frustumCulled = false;
    for (let i = 0; i < 200; i++) im.setMatrixAt(i, ZERO);
    im.setColorAt(0, _c.set(1, 1, 1));
    im.count = 0;
    scene.add(im);
    // tracers: thin glowing streaks that fly along the bullet's path
    const tg = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
    const tm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.tracer = { im: new THREE.InstancedMesh(tg, tm, 60), list: [], cap: 60 };
    this.tracer.im.frustumCulled = false;
    this.tracer.im.renderOrder = 6;
    this.tracer.im.setColorAt(0, _c.set(1, 1, 1));
    this.tracer.im.count = 0;
    scene.add(this.tracer.im);
    // fires burning on the ground after an explosion
    this.fires = [];
    // flashes of light: a real light on computers (and the sky light, for big ones, everywhere)
    this.light = null;
    if (!this.q.low) {
      this.light = new THREE.PointLight(0xff9a4a, 0, 45, 1.6);
      scene.add(this.light);
    }
    this.flash = null; // {x, y, z, t, time, power}
    this.fireSource = null;
  }

  // ------------------------------------------------------------------ simple makers
  spark(x, y, z, vx, vy, vz, life, size, r, g, b, grav = -9) {
    this.glow.add(P({ x, y, z, vx, vy, vz, life, size, r, g, b, grav, drag: 1.2, stretch: 0.03, fout: 0.4, fy: groundHeight(x, z, y), bounce: 0.3 }));
  }
  puff(x, y, z, vx, vy, vz, life, size, grey, grow = 3, grav = 0, drag = 1.2, a = 0.7) {
    this.smoke.add(P({ x, y, z, vx, vy, vz, life, size, grow, r: grey, g: grey, b: grey, grav, drag, a, cell: puffCell(), spin: R(-0.4, 0.4), wind: 1, fout: 0.45, fy: groundHeight(x, z, y) }));
  }
  ember(x, y, z, vx, vy, vz, life, size) {
    this.glow.add(P({ x, y, z, vx, vy, vz, life, size, ramp: EMBER, grav: -9.8, drag: 0.5, stretch: 0.035, fout: 0.7, fy: groundHeight(x, z, y), bounce: 0.35 }));
  }
  flame(x, y, z, vx, vy, vz, life, size, grow = 1.6, buoy = 4) {
    this.glow.add(P({ x, y, z, vx, vy, vz, life, size, grow, ramp: FIRE, buoy, drag: 2, cell: puffCell(), spin: R(-1.2, 1.2), wind: 0.6, a: 0.9, fin: 0.08, fout: 0.5 }));
  }
  shot(sx, sy, sz, ex, ey, ez) {
    const dx = ex - sx, dy = ey - sy, dz = ez - sz, len = Math.hypot(dx, dy, dz);
    if (len < 0.5) return;
    const T = this.tracer;
    if (T.list.length >= T.cap) T.list.shift();
    T.list.push({ sx, sy, sz, ux: dx / len, uy: dy / len, uz: dz / len, len, t: 0, speed: 400, streak: Math.min(6, len * 0.5) });
  }
  // the flash at the end of the barrel, a puff of gun smoke and a flicker of light
  muzzle(x, y, z, ux, uy, uz, big = 1) {
    const fx = x + ux * 0.05, fy = y + uy * 0.05, fz = z + uz * 0.05;
    this.glow.add(P({ x: fx + ux * 0.06, y: fy + uy * 0.06, z: fz + uz * 0.06, life: 0.06, size: 0.3 * big, grow: 1.3, cell: STAR, r: 3.2, g: 2.4, b: 1.3, fin: 0, fout: 0.3 }));
    this.glow.add(P({ x: fx + ux * 0.2 * big, y: fy + uy * 0.2 * big, z: fz + uz * 0.2 * big, vx: ux, vy: uy, vz: uz, life: 0.05, size: 0.09 * big, stretch: 0.32 * big, cell: DOT, r: 3, g: 2, b: 0.8, fin: 0, fout: 0.3 }));
    this.glow.add(P({ x: fx, y: fy, z: fz, life: 0.07, size: 0.5 * big, grow: 1.2, cell: DOT, r: 1.4, g: 0.8, b: 0.3, a: 0.6, fin: 0, fout: 0.2 }));
    for (let i = 0; i < 1 + big * 2; i++) this.spark(fx, fy, fz, ux * 7 + R(-1.5, 1.5), uy * 7 + R(-1.5, 1.5), uz * 7 + R(-1.5, 1.5), R(0.06, 0.14), 0.012, 3, 2, 0.8, -4);
    for (let i = 0; i < big; i++)
      this.smoke.add(P({ x: fx + ux * 0.1, y: fy + uy * 0.1, z: fz + uz * 0.1, vx: ux * 1.2, vy: uy * 1.2 + 0.3, vz: uz * 1.2, life: R(0.8, 1.3), size: 0.1, grow: 5, drag: 2.5, buoy: 0.4, wind: 1,
        cell: puffCell(), spin: R(-1, 1), r: 0.85, g: 0.85, b: 0.85, a: 0.32, fout: 0.3 }));
    this.lightFlash(x, y, z, 0.05, (0.012 + 0.06 * (this.env ? this.env.night : 1)) * big);
  }
  lightFlash(x, y, z, time, power) {
    const F = this.flash;
    if (F && F.power * (1 - F.t / F.time) > power) return;
    this.flash = { x, y, z, t: 0, time, power };
  }

  // where a bullet lands: dust and chips from walls and the ground, sparks from metal, a splash
  // from water, and little gold stars from people (no blood)
  impact(x, y, z, nx, ny, nz, kind) {
    if (kind === 'car' || kind === 'heli') {
      for (let i = 0; i < 9; i++) {
        const v = R(3, 8);
        this.spark(x, y, z, nx * v + R(-3, 3), ny * v + R(0, 3.5), nz * v + R(-3, 3), R(0.15, 0.45), 0.018, 3, 2.1, 0.8, -12);
      }
      this.glow.add(P({ x: x + nx * 0.05, y: y + ny * 0.05, z: z + nz * 0.05, life: 0.06, size: 0.22, cell: STAR, r: 3, g: 2.4, b: 1.4, fin: 0, fout: 0.2 }));
      this.puff(x + nx * 0.1, y + ny * 0.1, z + nz * 0.1, nx * 0.8, ny * 0.8 + 0.4, nz * 0.8, 0.9, 0.1, 0.55, 4, 0, 2, 0.4);
    } else if (kind === 'person' && this.bloodOn) {
      // the bullet goes on through: a spray out of the far side, a little back toward the gun
      this.blood(x, y, z, -nx, -ny, -nz, 1);
    } else if (kind === 'person') {
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * 6.28;
        this.glow.add(P({ x, y, z, vx: Math.cos(a) * 1.8, vy: R(1, 2.6), vz: Math.sin(a) * 1.8, life: R(0.35, 0.55), size: 0.06, cell: STAR, spin: R(-6, 6), r: 2.4, g: 2.0, b: 0.5, grav: -4, drag: 1.5, fout: 0.5 }));
      }
    } else if (kind === 'water') {
      // a splash: a spout of water, falling drops, mist and a ripple
      this.smoke.add(P({ x, y: y + 0.3, z, vy: 5, life: 0.45, size: 0.09, stretch: 0.12, grav: -9.8, cell: DOT, r: 1.3, g: 1.35, b: 1.4, a: 0.8, fin: 0, fout: 0.4 }));
      for (let i = 0; i < 16; i++) {
        const s = R(0.5, 1);
        this.smoke.add(P({ x: x + R(-0.1, 0.1), y, z: z + R(-0.1, 0.1), vx: R(-1.1, 1.1), vy: R(2.5, 6) * s, vz: R(-1.1, 1.1), life: R(0.6, 1.1), size: R(0.07, 0.15), grow: 1.5, cell: DOT,
          r: 1.25, g: 1.3, b: 1.35, a: 0.9, grav: -9.8, drag: 0.4, fout: 0.6, stretch: 0.02, fy: WATER_Y - 0.3 }));
      }
      this.puff(x, y + 0.3, z, 0, 1, 0, 1.2, 0.25, 1.15, 5, 0, 2, 0.55);
      this.smoke.add(P({ x, y: WATER_Y + 0.03, z, life: 1.6, size: 0.3, grow: 9, cell: RING, flat: 1, r: 1.3, g: 1.35, b: 1.4, a: 0.75, fin: 0.02, fout: 0.3 }));
    } else {
      // dust from stone, sand or tarmac
      const sand = kind === 'ground' && x > 270;
      const gr = sand ? [0.9, 0.8, 0.62] : [0.72, 0.69, 0.64];
      for (let i = 0; i < 3; i++) {
        const v = R(0.8, 2.2);
        this.smoke.add(P({ x: x + nx * 0.06, y: y + ny * 0.06, z: z + nz * 0.06, vx: nx * v + R(-0.4, 0.4), vy: ny * v + R(0, 0.7), vz: nz * v + R(-0.4, 0.4), life: R(0.9, 1.6), size: R(0.08, 0.14),
          grow: R(4, 6), drag: 3, buoy: 0.3, wind: 0.6, cell: puffCell(), spin: R(-1, 1), r: gr[0], g: gr[1], b: gr[2], a: 0.75, fin: 0.02, fout: 0.35 }));
      }
      for (let i = 0; i < 4; i++) {
        const v = R(2, 5);
        this.bit(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, nx * v + R(-1.5, 1.5), ny * v + R(0.5, 3), nz * v + R(-1.5, 1.5), R(0.015, 0.035), sand ? 0xc9b48a : 0x8a8680, R(0.8, 1.4));
      }
      if (!sand) this.spark(x, y, z, nx * 3, ny * 3 + 1, nz * 3, 0.07, 0.014, 2.6, 2, 1, -6);
    }
  }
  // a broken hydrant: a column of water with mist at the top (call it every frame)
  gush(x, y, z, dt, k = 1) {
    this.gushAcc = (this.gushAcc || 0) + dt * 90 * k;
    const fy = groundHeight(x, z) + 0.03;
    while (this.gushAcc > 1) {
      this.gushAcc--;
      const s = R(0.75, 1.05) * (0.6 + 0.4 * k);
      // the column (tight, bright) and the spray falling off it (wider, softer)
      const core = Math.random() < 0.45;
      const sp = core ? 0.35 : 1.1;
      this.smoke.add(P({ x: x + R(-0.06, 0.06), y, z: z + R(-0.06, 0.06), vx: R(-sp, sp), vy: R(8, 11) * s, vz: R(-sp, sp), life: R(1.3, 1.9), size: core ? R(0.2, 0.32) : R(0.12, 0.22), grow: 2.6,
        cell: core ? puffCell() : DOT, r: core ? 1.0 : 0.85, g: core ? 1.1 : 0.96, b: core ? 1.3 : 1.15, a: core ? 0.7 : 1, grav: -9.8, drag: 0.3, fout: 0.45, stretch: 0.03, fy }));
    }
    if (Math.random() < dt * 5 * k) this.puff(x + R(-0.5, 0.5), y + R(3, 5) * k, z + R(-0.5, 0.5), R(-0.6, 0.6), R(-0.5, 0.5), R(-0.6, 0.6), 1.5, 0.5, 1.15, 4, -0.6, 1.5, 0.3);
    if (Math.random() < dt * 3) this.smoke.add(P({ x: x + R(-1.5, 1.5), y: fy, z: z + R(-1.5, 1.5), life: 1.2, size: 0.25, grow: 6, cell: RING, flat: 1, r: 1.2, g: 1.25, b: 1.3, a: 0.22, fin: 0.02, fout: 0.4 }));
  }
  // a solid bit flying about (debris)
  bit(x, y, z, vx, vy, vz, size, color, life, trail = 0, sx = 1, sy = 1, sz = 1) {
    const D = this.debris;
    if (D.list.length >= D.cap) D.list.shift();
    D.list.push({ x, y, z, vx, vy, vz, t: 0, life, size, sx, sy, sz, color, trail, trailT: 0, rx: R(0, 6), ry: R(0, 6), rz: R(0, 6), wx: R(-9, 9), wy: R(-9, 9), wz: R(-9, 9), fy: groundHeight(x, z, y), rest: false });
  }

  // ------------------------------------------------------------------ blood
  // a spray of blood from (x, y, z), mostly along (dx, dy, dz): fine mist, drops that fly and fall,
  // and where the drops land a splat on the ground (they are worked out now and appear on time)
  blood(x, y, z, dx, dy, dz, amount = 1) {
    if (!this.bloodOn) return;
    const L = Math.hypot(dx, dy, dz) || 1;
    dx /= L;
    dy /= L;
    dz /= L;
    const gy = groundHeight(x, z, y);
    const n = Math.round((this.q.low ? 10 : 18) * amount);
    for (let i = 0; i < n; i++) {
      const back = i < n * 0.2 ? -0.5 : 1; // a little comes back out of the entry wound
      const sp = R(2.5, 7) * (back < 0 ? 0.45 : 1) * Math.sqrt(amount);
      const vx = (dx * back + R(-0.45, 0.45)) * sp, vy = (dy * back + R(-0.15, 0.55)) * sp, vz = (dz * back + R(-0.45, 0.45)) * sp;
      const life = R(0.5, 1.1);
      this.smoke.add(P({ x, y, z, vx, vy, vz, life, size: R(0.025, 0.06), cell: DROP, grav: -9.8, stretch: 0.025, r: 0.42, g: 0.02, b: 0.03, a: 1, fin: 0, fout: 0.85, fy: gy, lift: 0 }));
      // where it lands (no drag on drops: a plain throw)
      if (i % 3 === 0) {
        const h = y - gy, t = (vy + Math.sqrt(vy * vy + 2 * 9.8 * Math.max(h, 0))) / 9.8;
        if (t > 0 && t < life + 0.4) this.splat(x + vx * t, z + vz * t, R(0.12, 0.3) * Math.sqrt(amount), t, SPLAT, 70, y);
      }
    }
    // a puff of fine red mist
    for (let i = 0; i < 2 + amount; i++)
      this.smoke.add(P({ x: x + dx * 0.15, y: y + dy * 0.15, z: z + dz * 0.15, vx: dx * R(0.8, 2), vy: dy * R(0.8, 2) + 0.2, vz: dz * R(0.8, 2), life: R(0.35, 0.6), size: R(0.12, 0.2) * Math.sqrt(amount),
        grow: R(3, 4.5), drag: 3.5, cell: puffCell(), spin: R(-1, 1), r: 0.45, g: 0.04, b: 0.05, a: 0.55, fin: 0.02, fout: 0.3, fy: gy }));
  }
  // a mark on the ground (in `delay` seconds)
  splat(x, z, size, delay = 0, cell = SPLAT, life = 70, from) {
    if (!this.bloodOn) return;
    const y = groundHeight(x, z, from);
    if (y < WATER_Y - 0.05) return;
    this.marks.add(P({ x, y: y + 0.035, z, t: -delay, life, size, grow: 1.15, gT: 0.25, rot: R(0, 6.283), cell, flat: 1, keep: true, r: 0.3, g: 0.012, b: 0.02, a: 0.92, fin: 0.004, fout: 0.85 }));
  }
  // a pool of blood spreading slowly under somebody lying on the ground
  bloodPool(x, z, size = 1, delay = 0) {
    if (!this.bloodOn) return;
    const y = groundHeight(x, z);
    if (y < WATER_Y - 0.05) return; // the sea washes it away
    this.marks.add(P({ x, y: y + 0.04, z, t: -delay, life: 110, size: 0.35 * size, grow: 4.2, gT: R(7, 11), rot: R(0, 6.283), cell: POOL, flat: 1, keep: true,
      r: 0.26, g: 0.008, b: 0.016, a: 0.95, fin: 0.002, fout: 0.88 }));
    // a few smears and drops round it
    for (let i = 0; i < 3; i++) {
      const a = R(0, 6.283), d = R(0.4, 1.1) * size;
      this.marks.add(P({ x: x + Math.cos(a) * d, y: y + 0.038, z: z + Math.sin(a) * d, t: -delay, life: 100, size: R(0.25, 0.55) * size, grow: 1.1, gT: 0.5, rot: a, cell: i ? SPLAT : SMEAR, flat: 1, keep: true,
        r: 0.3, g: 0.012, b: 0.02, a: 0.9, fin: 0.004, fout: 0.88 }));
    }
  }
  // somebody caught in a blast or crushed: blood thrown all round, and splats on the ground
  bloodBurst(x, y, z, amount = 1.5) {
    if (!this.bloodOn) return;
    for (let k = 0; k < 3; k++) {
      const a = R(0, 6.283);
      this.blood(x, y, z, Math.cos(a), R(0.2, 0.8), Math.sin(a), amount / 2);
    }
    for (let i = 0; i < 4; i++) {
      const a = R(0, 6.283), d = R(0.4, 1.8);
      this.splat(x + Math.cos(a) * d, z + Math.sin(a) * d, R(0.3, 0.7), R(0.2, 0.6), SPLAT);
    }
  }

  // ------------------------------------------------------------------ a car blows up
  explosion(x, y, z, power = 1) {
    const k = this.k, gy = groundHeight(x, z, y), cy = y + 1.1;
    // the flash
    this.glow.add(P({ x, y: cy, z, life: 0.22, size: 12 * power, grow: 1.25, cell: DOT, r: 2.2, g: 1.5, b: 0.75, a: 0.6, fin: 0, fout: 0.15 }));
    this.glow.add(P({ x, y: cy, z, life: 0.12, size: 9 * power, grow: 1.3, cell: STAR, r: 2.2, g: 1.6, b: 0.9, a: 0.8, fin: 0, fout: 0.2 }));
    // the fireball: hot balls of flame that billow up and out
    for (let i = 0; i < 18 * k; i++) {
      const a = R(0, 6.283), e = R(-0.2, 1.2), sp = R(2, 7) * power;
      this.glow.add(P({ x: x + Math.cos(a) * R(0, 1.4), y: cy + R(-0.3, 1.2), z: z + Math.sin(a) * R(0, 1.4), vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp + R(1.5, 4), vz: Math.sin(a) * Math.cos(e) * sp,
        life: R(0.9, 1.6), size: R(2.2, 3.4) * power, grow: R(1.7, 2.4), ramp: BALL, buoy: 5, drag: 2.4, cell: puffCell(), spin: R(-1, 1), a: 0.58, fin: 0.02, fout: 0.45, wind: 0.5 }));
    }
    // tongues of flame thrown further out
    for (let i = 0; i < 10 * k; i++) {
      const a = R(0, 6.283), e = R(0, 0.9), sp = R(9, 16) * power;
      this.glow.add(P({ x, y: cy, z, vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp + 2, vz: Math.sin(a) * Math.cos(e) * sp,
        life: R(0.5, 0.9), size: R(1, 1.6) * power, grow: 2, ramp: FIRE, buoy: 3, drag: 3.2, cell: puffCell(), spin: R(-2, 2), a: 0.9, fin: 0.02, fout: 0.4 }));
    }
    // a big column of black smoke, lit orange from the fire inside at first
    for (let i = 0; i < 30 * k; i++) {
      const a = R(0, 6.283), d = R(0, 1.8), up = R(2.5, 7);
      this.smoke.add(P({ x: x + Math.cos(a) * d, y: cy + R(0, 1.5), z: z + Math.sin(a) * d, vx: Math.cos(a) * R(1, 4), vy: up, vz: Math.sin(a) * R(1, 4), t: -R(0.05, 0.5),
        life: R(6, 11), size: R(1.8, 2.8) * power, grow: R(3, 4.2), drag: 0.9, buoy: 0.9, wind: 1, cell: puffCell(), spin: R(-0.25, 0.25),
        r: R(0.05, 0.09), g: R(0.05, 0.08), b: R(0.05, 0.08), r1: [0.3, 0.29, 0.28], a: 0.93, fin: 0.04, fout: 0.55, heat: R(1.6, 2.4), heatT: 0.22, fy: gy }));
    }
    // the shock wave kicks up a ring of dust
    this.smoke.add(P({ x, y: gy + 0.06, z, life: 0.9, size: 2.5, grow: 10 * power, cell: RING, flat: 1, r: 0.8, g: 0.75, b: 0.68, a: 0.75, fin: 0.01, fout: 0.25 }));
    for (let i = 0; i < 20 * k; i++) {
      const a = R(0, 6.283), sp = R(9, 15) * power;
      this.smoke.add(P({ x: x + Math.cos(a) * 1.6, y: gy + 0.4, z: z + Math.sin(a) * 1.6, vx: Math.cos(a) * sp, vy: R(0.3, 1.2), vz: Math.sin(a) * sp,
        life: R(2.5, 4), size: R(0.9, 1.4), grow: R(3, 4), drag: 3, buoy: 0.15, wind: 1, cell: puffCell(), spin: R(-0.4, 0.4), r: 0.62, g: 0.59, b: 0.55, a: 0.6, fin: 0.03, fout: 0.4, fy: gy }));
    }
    // glowing embers that fall and bounce
    for (let i = 0; i < 50 * k; i++) {
      const a = R(0, 6.283), e = R(0.1, 1.4), sp = R(6, 22);
      this.ember(x, cy, z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 2, Math.sin(a) * Math.cos(e) * sp, R(0.8, 2.4), R(0.035, 0.07));
    }
    // flying debris: bits of the car, some of them on fire and trailing smoke
    for (let i = 0; i < 18 * k; i++) {
      const a = R(0, 6.283), e = R(0.35, 1.35), sp = R(6, 15);
      this.bit(x + R(-1, 1), cy, z + R(-1, 1), Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp, Math.sin(a) * Math.cos(e) * sp, R(0.08, 0.32),
        Math.random() < 0.5 ? 0x1b1a19 : 0x3a3633, R(5, 8), i < 6 ? 1 : 0, R(0.6, 1.6), R(0.25, 0.7), R(0.6, 1.6));
    }
    // the fuel tank goes a moment later
    const sa = R(0, 6.283);
    for (let i = 0; i < 7 * k; i++) {
      const a = R(0, 6.283), sp = R(2, 5);
      this.glow.add(P({ x: x + Math.cos(sa) * 1.2, y: cy - 0.3, z: z + Math.sin(sa) * 1.2, vx: Math.cos(a) * sp, vy: R(3, 6), vz: Math.sin(a) * sp, t: -R(0.35, 0.5),
        life: R(0.7, 1.1), size: R(1.4, 2.2) * power, grow: 2, ramp: BALL, buoy: 5, drag: 2.6, cell: puffCell(), spin: R(-1, 1), a: 0.75, fin: 0.02, fout: 0.45 }));
    }
    // fires left burning on the ground around it
    for (let i = 0; i < 3; i++) {
      const a = R(0, 6.283), d = R(1.6, 3.2);
      this.groundFire(x + Math.cos(a) * d, z + Math.sin(a) * d, R(5, 10), R(0.6, 1));
    }
    // a black scorch mark under it
    this.smoke.add(P({ x, y: gy + 0.05, z, life: 80, size: 9.5 * power, rot: R(0, 6.283), cell: SCORCH, flat: 1, keep: true, r: 0.015, g: 0.013, b: 0.012, a: 1, fin: 0.002, fout: 0.85 }));
    this.lightFlash(x, cy + 1, z, 0.9, 1);
  }
  groundFire(x, z, life, size) {
    const y = groundHeight(x, z);
    if (y < WATER_Y - 0.05) return;
    this.fires.push({ x, y, z, t: 0, life, size, emitT: 0 });
    if (this.fires.length > 14) this.fires.shift();
  }

  // a damaged car smokes, then burns before it blows up; a wreck burns, then smoulders
  carSmoke(car, dt) {
    const hp = car.hp;
    if (hp >= 55 || car.hidden) return;
    const m = car.m, wreck = car.state === 'wreck', bad = hp < 25 && !wreck;
    const fx = Math.sin(car.h), fz = Math.cos(car.h), rx = Math.cos(car.h), rz = -Math.sin(car.h);
    // from the middle of the bonnet (a wreck burns all over at first, then smoulders from the middle)
    const f = wreck ? R(-m.L * 0.3, m.L * 0.3) : (m.L / 2 + m.cabin[0][0]) / 2 + R(-0.3, 0.3);
    const side = R(-0.45, 0.45) * (m.W || 1.8);
    const x = car.x + fx * f + rx * side, z = car.z + fz * f + rz * side;
    const y = car.y + (wreck ? m.cabin[1][1] - 0.3 : m.cabin[0][1]) + 0.05;
    const mvx = fx * car.v, mvz = fz * car.v;
    const fresh = wreck && (car.wreckT || 0) < 9;
    if (bad || fresh) this.fireAt(car.x, car.y, car.z);
    // flames
    car.flameT = (car.flameT || 0) - dt;
    if ((bad || fresh) && car.flameT <= 0) {
      car.flameT = this.q.low ? 0.06 : 0.035;
      const big = fresh ? 1.5 : 1;
      this.flame(x, y + 0.05, z, -mvx * 0.3 + R(-0.3, 0.3), R(1.2, 2.4), -mvz * 0.3 + R(-0.3, 0.3), R(0.45, 0.8), R(0.45, 0.75) * big, 1.7);
      if (Math.random() < 0.2) this.ember(x, y + 0.3, z, R(-1, 1), R(2, 4), R(-1, 1), R(0.6, 1.2), 0.03);
    }
    // smoke
    car.smokeT = (car.smokeT || 0) - dt;
    if (car.smokeT > 0) return;
    car.smokeT = wreck ? (fresh ? 0.12 : 0.3) : bad ? 0.09 : 0.16;
    const grey = wreck || bad ? R(0.06, 0.1) : 0.72, dark = grey < 0.2;
    const big = fresh ? 1.6 : wreck ? 1.1 : bad ? 1.2 : 0.8;
    this.smoke.add(P({ x, y: y + (dark ? 0.6 : 0.1), z, vx: -mvx * 0.35 + R(-0.3, 0.3), vy: R(1.4, 2.4), vz: -mvz * 0.35 + R(-0.3, 0.3), life: dark ? R(4, 6.5) : R(2, 3),
      size: 0.4 * big, grow: dark ? 6 : 4.5, drag: 0.9, buoy: dark ? 0.8 : 0.4, wind: 1, cell: puffCell(), spin: R(-0.3, 0.3),
      r: grey, g: grey, b: grey, r1: dark ? [0.28, 0.27, 0.26] : null, a: dark ? 0.85 : 0.5, fin: 0.06, fout: 0.5, heat: bad || fresh ? 1.1 : 0, heatT: 0.15 }));
  }
  // a damaged helicopter trails smoke
  trail(x, y, z, vx, vy, vz, grey = 0.12) {
    this.smoke.add(P({ x, y, z, vx, vy, vz, life: R(2.5, 3.5), size: 0.6, grow: 4.5, drag: 0.8, wind: 1, cell: puffCell(), spin: R(-0.3, 0.3), r: grey, g: grey, b: grey, r1: [0.3, 0.3, 0.3], a: 0.8, fout: 0.45 }));
  }

  // ------------------------------------------------------------------ every frame
  update(dt) {
    // the light on the smoke follows the sun, the moon and the sky
    if (this.env) {
      const e = this.env;
      _c.copy(e.sun.color).multiplyScalar(e.sun.intensity * 0.6);
      _c2.copy(e.hemi.groundColor).lerp(e.hemi.color, 0.65).multiplyScalar(e.hemi.intensity);
      this.uLight.copy(_c).add(_c2).multiplyScalar(1 / Math.PI);
    }
    // fires on the ground
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const F = this.fires[i];
      F.t += dt;
      if (F.t >= F.life) {
        this.fires.splice(i, 1);
        continue;
      }
      if (F.size > 0.5) this.fireAt(F.x, F.y, F.z);
      F.emitT -= dt;
      if (F.emitT > 0) continue;
      F.emitT = this.q.low ? 0.09 : 0.06;
      const k = F.size * (1 - smooth(0.6, 1, F.t / F.life));
      this.flame(F.x + R(-0.3, 0.3) * k, F.y + 0.1, F.z + R(-0.3, 0.3) * k, R(-0.2, 0.2), R(0.8, 1.6), R(-0.2, 0.2), R(0.4, 0.7), R(0.35, 0.6) * k, 1.6, 3);
      if (Math.random() < 0.35)
        this.smoke.add(P({ x: F.x, y: F.y + 0.8 * k, z: F.z, vx: R(-0.2, 0.2), vy: R(1, 1.8), vz: R(-0.2, 0.2), life: R(2.5, 4), size: 0.35 * k + 0.1, grow: 5, drag: 0.9, buoy: 0.6, wind: 1,
          cell: puffCell(), r: 0.08, g: 0.08, b: 0.08, r1: [0.3, 0.29, 0.28], a: 0.7, fout: 0.5, heat: 0.8, heatT: 0.15 }));
    }
    this.stepDebris(dt);
    this.step(this.glow, dt, false);
    this.step(this.smoke, dt, true);
    this.step(this.marks, dt, false);
    this.stepTracers(dt);
    this.stepLight(dt);
  }

  // the light: flashes, else the nearest fire (it flickers)
  stepLight(dt) {
    let power = 0, lx = 0, ly = 0, lz = 0, fire = false;
    const F = this.flash;
    if (F) {
      F.t += dt;
      const k = 1 - F.t / F.time;
      if (k <= 0) this.flash = null;
      else {
        power = F.power * k * k;
        lx = F.x;
        ly = F.y;
        lz = F.z;
      }
    }
    const cam = this.camera ? this.camera.position : null;
    // the sky light flashes too (everywhere, so only for explosions close to you)
    if (this.env && F && F.power > 0.5 && cam && power > 0) {
      const near = clamp(1 - Math.hypot(lx - cam.x, lz - cam.z) / 110, 0, 1);
      this.env.hemi.intensity += power * near * (0.25 + 2.2 * (this.env.night || 0));
    }
    const L = this.light, S = this.fireSource;
    this.fireSource = null;
    if (!L) return;
    if (power < 0.03 && S) {
      const tt = performance.now();
      lx = S.x;
      ly = S.y + 1.3;
      lz = S.z;
      fire = true;
      power = 0.03 * (0.8 + 0.2 * Math.sin(tt * 0.023) * Math.sin(tt * 0.0137 + 1));
    }
    L.intensity = power * 5000;
    L.distance = power > 0.3 ? 70 : 32;
    if (power > 0) L.position.set(lx, ly, lz);
    L.color.setHex(fire ? 0xff7a2a : 0xffa860);
  }
  // a fire that may light up the street (the nearest one wins)
  fireAt(x, y, z) {
    const cam = this.camera && this.camera.position;
    if (!cam) return;
    const d = Math.hypot(x - cam.x, z - cam.z);
    if (d > 60) return;
    if (!this.fireSource || d < this.fireSource.d) this.fireSource = { x, y, z, d };
  }

  step(S, dt, alpha) {
    const [A, B, C, D] = S.arr;
    const a = A.array, b = B.array, c = C.array, d = D.array;
    const list = S.list;
    // move everything, drop what is done
    let w = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      list[w++] = p;
      if (p.t < 0) continue;
      p.vy += (p.grav + p.buoy) * dt;
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr;
      p.vy *= dr;
      p.vz *= dr;
      p.x += (p.vx + WIND_X * p.wind) * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + WIND_Z * p.wind) * dt;
      p.rot += p.spin * dt;
      if (p.bounce && p.y < p.fy + 0.02 && p.vy < 0) {
        p.y = p.fy + 0.02;
        p.vy *= -p.bounce;
        p.vx *= 0.55;
        p.vz *= 0.55;
      }
    }
    list.length = w;
    // smoke and dust: back to front (marks on the ground first)
    if (alpha && this.camera) {
      const cp = this.camera.position;
      for (const p of list) p.dd = (p.x - cp.x) ** 2 + (p.y - cp.y) ** 2 + (p.z - cp.z) ** 2 + (p.flat ? 1e7 : 0);
      list.sort((p, q) => q.dd - p.dd);
    }
    let k = 0;
    for (const p of list) {
      if (p.t < 0) continue;
      const f = p.t / p.life, fg = p.gT ? Math.min(1, p.t / p.gT) : f;
      const s = p.size * (1 + (p.grow - 1) * (1 - (1 - fg) * (1 - fg)));
      const al = p.a * (p.fin > 0 ? smooth(0, p.fin, f) : 1) * (1 - smooth(p.fout, 1, f));
      if (al <= 0.003) continue;
      if (p.ramp) ramp(p.ramp, f, _col);
      else if (p.r1) {
        const t = smooth(0.05, 0.7, f);
        _col[0] = p.r + (p.r1[0] - p.r) * t;
        _col[1] = p.g + (p.r1[1] - p.g) * t;
        _col[2] = p.b + (p.r1[2] - p.b) * t;
      } else {
        _col[0] = p.r;
        _col[1] = p.g;
        _col[2] = p.b;
      }
      const o = k * 4;
      // soft things don't cut into the ground
      a[o] = p.x;
      a[o + 1] = p.flat ? p.y : Math.max(p.y, p.fy + s * p.lift);
      a[o + 2] = p.z;
      a[o + 3] = s;
      b[o] = _col[0];
      b[o + 1] = _col[1];
      b[o + 2] = _col[2];
      b[o + 3] = al;
      c[o] = p.rot;
      c[o + 1] = p.cell;
      c[o + 2] = p.heat ? p.heat * (1 - smooth(0, p.heatT, f)) : 0;
      c[o + 3] = p.flat;
      d[o] = p.vx;
      d[o + 1] = p.vy;
      d[o + 2] = p.vz;
      d[o + 3] = p.stretch;
      k++;
    }
    S.geo.instanceCount = k;
    for (const at of S.arr) {
      at.clearUpdateRanges();
      at.addUpdateRange(0, k * 4);
      at.needsUpdate = true;
    }
  }

  stepDebris(dt) {
    const D = this.debris, im = D.im;
    let k = 0, w = 0;
    for (let i = 0; i < D.list.length; i++) {
      const p = D.list[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      D.list[w++] = p;
      if (!p.rest) {
        p.vy -= 9.8 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rx += p.wx * dt;
        p.ry += p.wy * dt;
        p.rz += p.wz * dt;
        const floor = p.fy + p.size * 0.25;
        if (p.y < floor && p.vy < 0) {
          p.y = floor;
          p.vy *= -0.3;
          p.vx *= 0.5;
          p.vz *= 0.5;
          p.wx *= 0.5;
          p.wy *= 0.5;
          p.wz *= 0.5;
          if (Math.abs(p.vy) < 0.6) {
            p.rest = true;
            // burning bits keep burning where they land
            if (p.trail && p.size > 0.15) this.groundFire(p.x, p.z, R(2.5, 5), 0.45);
          }
        }
        // burning bits trail fire and smoke while they fly
        if (p.trail && p.t < 2.2) {
          p.trailT -= dt;
          if (p.trailT <= 0) {
            p.trailT = this.q.low ? 0.07 : 0.045;
            this.flame(p.x, p.y, p.z, 0, 0.5, 0, R(0.25, 0.4), p.size * 2.2, 1.5, 1);
            if ((p.puffN = (p.puffN || 0) + 1) % 2 === 0)
              this.smoke.add(P({ x: p.x, y: p.y, z: p.z, vy: 0.4, life: R(1.4, 2.2), size: p.size * 2, grow: 4, drag: 1, buoy: 0.4, wind: 1, cell: puffCell(),
                r: 0.08, g: 0.08, b: 0.08, r1: [0.3, 0.3, 0.3], a: 0.7, fout: 0.4, heat: 0.6, heatT: 0.2 }));
          }
        }
      }
      const fade = 1 - smooth(0.85, 1, p.t / p.life);
      _q.setFromEuler(_e.set(p.rx, p.ry, p.rz));
      _p.set(p.x, p.y, p.z);
      _s.set(p.size * p.sx * fade, p.size * p.sy * fade, p.size * p.sz * fade);
      im.setMatrixAt(k, _m.compose(_p, _q, _s));
      im.setColorAt(k, _c.setHex(p.color));
      k++;
    }
    D.list.length = w;
    im.count = k;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }

  stepTracers(dt) {
    const T = this.tracer, im = T.im;
    let k = 0;
    T.list = T.list.filter((t) => {
      t.t += dt;
      const head = Math.min(t.t * t.speed, t.len), tail = Math.max(0, t.t * t.speed - t.streak);
      if (tail >= t.len) return false;
      const l = head - tail;
      if (l > 0.01) {
        _p.set(t.sx + t.ux * tail, t.sy + t.uy * tail, t.sz + t.uz * tail);
        _q.setFromUnitVectors(Z, _s.set(t.ux, t.uy, t.uz));
        _s.set(0.022, 0.022, l);
        _m.compose(_p, _q, _s);
        im.setMatrixAt(k, _m);
        im.setColorAt(k, _c.setRGB(3, 2.2, 1));
        k++;
      }
      return true;
    });
    im.count = k;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
}
