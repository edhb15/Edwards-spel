// Buildings that fall down. Every building in town is built into the same big meshes as its
// neighbours, but each vertex knows which building it belongs to (geo.js tag()). A small data
// texture holds, for every building, how far it has sunk, how far it leans and which way, how
// crumpled and how sooty it is; the vertex shader of every building material moves its vertices by
// that (and the shadows follow). So a building can come down on its own:
//  - a bomb (or rockets, or a crashing plane) damages everything around it: windows go dark and the
//    walls turn black with soot; enough damage and the building comes down,
//  - it shudders, then drops into its own footprint (the lower floors give way first, like a real
//    collapse), leaning more and more to one side while the walls buckle,
//  - a wall of dust rolls out along the streets and a cloud boils up where the top was, chunks of
//    concrete and glass rain down, fires burn in the rubble and smoke rises for a long time,
//  - and a heap of rubble is left (you can climb it, cars bump over it).
// Long after, when you are far away and not looking, the building is back (like everything else).
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import { addRubble, removeRubble, groundHeight } from './city.js';
import { clamp, lerp, smoothstep, rng } from './util.js';

const W = 256; // buildings per row of the data texture (two texel rows per building row)
const G = 6.2; // a collapsing building falls a little slower than a stone (the floors hold it up)
const R = (a, b) => a + Math.random() * (b - a);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

const VERT_PARS = `
attribute float bid;
uniform highp sampler2D uBld;
uniform float uBldT;
#ifndef BLD_DEPTH
varying float vSoot;
#endif
`;
const VERT_MAIN = `
#include <begin_vertex>
#ifndef BLD_DEPTH
vSoot = 0.0;
#endif
if (bid > 1.5) {
  int bi = int(bid + 0.5);
  ivec2 bc = ivec2(bi - (bi / ${W}) * ${W}, (bi / ${W}) * 2);
  vec4 bs = texelFetch(uBld, bc, 0);
  if (bs.x != 0.0 || bs.w != 0.0) {
    vec4 bq = texelFetch(uBld, bc + ivec2(0, 1), 0);
    // shudder before it goes
    transformed.xz += vec2(sin(uBldT * 53.0 + bq.x), cos(uBldT * 47.0 + bq.x * 1.7)) * bq.z;
    // drop into the footprint, leaning more the higher up
    float h = transformed.y - bq.y - bs.x; // (bq.y: the ground it stands on)
    float above = max(h, 0.0);
    transformed.xz += vec2(cos(bs.z), sin(bs.z)) * above * bs.y;
    transformed.y = bq.y + h - above * bs.y * bs.y * 0.5;
    // buckle: every corner is pushed about a little (shared corners move together: no gaps)
    float n1 = fract(sin(dot(position.xz + position.y * 0.37, vec2(12.9898, 78.233))) * 43758.5453);
    float n2 = fract(n1 * 91.17 + 0.31), n3 = fract(n1 * 47.31 + 0.71);
    transformed += (vec3(n1, n2, n3) - 0.5) * bq.w * vec3(2.2, 1.6, 2.2);
    // nothing comes back up through the ground
    if (h < 0.0) transformed.y = min(transformed.y, bq.y + h);
#ifndef BLD_DEPTH
    vSoot = bs.w;
#endif
  }
}
`;
const FRAG_PARS = 'varying float vSoot;\n';

// make a material move its vertices with its building (and go dark with soot)
function patch(m, U, depth = false) {
  if (m.userData.bldPatched) return m;
  m.userData.bldPatched = true;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) {
    if (prev) prev.call(this, s, r);
    s.uniforms.uBld = U.uBld;
    s.uniforms.uBldT = U.uBldT;
    s.vertexShader = (depth ? '#define BLD_DEPTH\n' : '') + VERT_PARS + s.vertexShader.replace('#include <begin_vertex>', VERT_MAIN);
    if (!depth) {
      s.fragmentShader = FRAG_PARS + s.fragmentShader.replace('#define BLD_OK true', '#define BLD_OK (vSoot <= 0.0)');
      s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb *= 1.0 - vSoot * 0.78;');
      if (s.fragmentShader.includes('#include <emissivemap_fragment>'))
        s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= clamp(1.0 - vSoot * 2.5, 0.0, 1.0);');
    }
  };
  m.customProgramCacheKey = function () {
    return (prevKey ? prevKey.call(this) : '') + '|bld' + (depth ? 'd' : '');
  };
  m.needsUpdate = true;
  return m;
}

// ------------------------------------------------------------------ the rubble heap
// a mound over the footprint with a ragged top, in the building's colours, as one small mesh
function moundGeometry(B, h, r) {
  const n = 14;
  const x0 = B.x0 - 1.2, x1 = B.x1 + 1.2, z0 = B.z0 - 1.2, z1 = B.z1 + 1.2;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  const pos = [], colr = [], uv = [], idx = [];
  const base = new THREE.Color(B.color || '#b9b2a6'), grey = new THREE.Color('#8f8b84'), dark = new THREE.Color('#3d3a36');
  const c = new THREE.Color();
  const hgt = [];
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1, v = (j / n) * 2 - 1;
      const d = Math.max(Math.abs(u), Math.abs(v)) * 0.55 + Math.hypot(u, v) * 0.45;
      let y = h * Math.pow(clamp(1 - d, 0, 1), 0.65);
      if (i > 0 && i < n && j > 0 && j < n) y += (r() - 0.45) * Math.min(1.6, h * 0.25);
      y = Math.max(y, 0) + 0.05;
      hgt.push(y);
      pos.push(cx + u * hx, y, cz + v * hz);
      uv.push((cx + u * hx) / 4, (cz + v * hz) / 4);
      const k = r();
      c.copy(k < 0.45 ? grey : k < 0.8 ? base : dark).offsetHSL(0, 0, (r() - 0.5) * 0.12);
      c.lerp(dark, 0.18);
      colr.push(c.r, c.g, c.b);
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + n + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the height of the heap at any point (for walking and driving on it)
  const at = (x, z) => {
    const fi = ((x - cx) / hx + 1) * 0.5 * n, fj = ((z - cz) / hz + 1) * 0.5 * n;
    if (fi <= 0 || fj <= 0 || fi >= n || fj >= n) return 0;
    const i = Math.floor(fi), j = Math.floor(fj), ti = fi - i, tj = fj - j;
    const H = (a, b) => hgt[b * (n + 1) + a];
    return lerp(lerp(H(i, j), H(i + 1, j), ti), lerp(H(i, j + 1), H(i + 1, j + 1), ti), tj);
  };
  return { g, at, rect: { x0, z0, x1, z1 } };
}

export class Demolition {
  constructor(scene, city, fx, q) {
    Object.assign(this, { scene, city, fx, q });
    this.list = city.blds;
    this.active = []; // buildings that are falling, burning or waiting to come back
    this.U = { uBld: { value: null }, uBldT: { value: 0 } };
    const rows = Math.ceil((this.list.length + 2) / W);
    this.data = new Float32Array(W * rows * 2 * 4);
    const tex = new THREE.DataTexture(this.data, W, rows * 2, THREE.RGBAFormat, THREE.FloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.tex = tex;
    this.U.uBld.value = tex;
    this.depthMat = patch(new THREE.MeshDepthMaterial(), this.U, true);
    // every material that a building is made of learns to fall
    const mats = new Set();
    scene.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.bid) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) mats.add(m);
      if (o.castShadow) o.customDepthMaterial = this.depthMat;
    });
    for (const m of mats) patch(m, this.U);
    // what is left: heaps of rubble, and slabs, beams and bits of wall on them
    const ct = T.concrete(2, 77);
    this.moundMat = new THREE.MeshStandardMaterial({ map: ct.map, normalMap: ct.normal, vertexColors: true, roughness: 1 });
    const cap = q.low ? 1500 : 4000;
    this.chunks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: ct.map, roughness: 0.95, metalness: 0.05 }), cap);
    this.chunks.castShadow = !q.low;
    this.chunks.receiveShadow = true;
    this.chunks.frustumCulled = false;
    for (let i = 0; i < cap; i++) this.chunks.setMatrixAt(i, ZERO);
    this.chunks.setColorAt(0, _c.set(1, 1, 1));
    this.free = [];
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
    this.chunks.count = cap;
    this.chunks.visible = false; // (nothing has come down yet)
    scene.add(this.chunks);
    // a quick way to find the buildings near a point
    this.grid = new Map();
    for (const B of this.list) {
      B.hp = B.hp0 = 8 * Math.sqrt(Math.max(30, (B.x1 - B.x0) * (B.z1 - B.z0) * (B.top - B.y0)));
      B.state = 'ok';
      B.dmg = 0;
      for (let cx = Math.floor(B.x0 / 64); cx <= Math.floor(B.x1 / 64); cx++)
        for (let cz = Math.floor(B.z0 / 64); cz <= Math.floor(B.z1 / 64); cz++) {
          const k = cx * 10000 + cz;
          if (!this.grid.has(k)) this.grid.set(k, []);
          this.grid.get(k).push(B);
        }
    }
    this.onCollapse = null; // (B) the game decides who gets hurt
    this.sound = null;
  }

  near(x, z, r) {
    const out = new Set();
    for (let cx = Math.floor((x - r) / 64); cx <= Math.floor((x + r) / 64); cx++)
      for (let cz = Math.floor((z - r) / 64); cz <= Math.floor((z + r) / 64); cz++) {
        const a = this.grid.get(cx * 10000 + cz);
        if (a) for (const B of a) out.add(B);
      }
    return out;
  }
  // the building whose walls are at (x, y, z), if any
  at(x, y, z, pad = 0.6) {
    for (const B of this.near(x, z, 2)) if (B.state === 'ok' && x > B.x0 - pad && x < B.x1 + pad && z > B.z0 - pad && z < B.z1 + pad && y < B.top + 2) return B;
    return null;
  }

  // ------------------------------------------------------------------ damage
  // an explosion of the given power at (x, y, z): a bomb is about 3.5, a rocket 1, a grenade 0.8
  blast(x, y, z, power, from = null) {
    const Rr = 9 * power, full = 1500 * Math.pow(power / 3.5, 1.5);
    for (const B of this.near(x, z, Rr)) {
      if (B.state !== 'ok' && B.state !== 'hurt') continue;
      const dx = Math.max(B.x0 - x, 0, x - B.x1), dz = Math.max(B.z0 - z, 0, z - B.z1), dy = Math.max(B.y0 - y, 0, y - B.top);
      const d = Math.hypot(dx, dy, dz);
      if (d >= Rr) continue;
      const dmg = full * (1 - d / Rr) * (from === B ? 1.3 : 1);
      this.hurt(B, dmg, x, Math.min(y, B.top - 1), z);
    }
  }
  hurt(B, dmg, x, y, z, net = false) {
    if (this.shared && !net) dmg = Math.ceil(dmg); // (whole numbers: they add up to the same everywhere)
    if (!net && this.onHurt) this.onHurt(B, dmg, x, y, z); // (playing online: everybody hears about it)
    B.hp -= dmg;
    B.hitX = x;
    B.hitZ = z;
    const k = 1 - B.hp / B.hp0;
    if (B.hp <= 0) return this.collapse(B, x, z);
    // scorched where it was hit, and on fire for a while
    if (B.state === 'ok') {
      B.state = 'hurt';
      B.t = 0;
      this.active.push(B);
    }
    B.dmg = Math.max(B.dmg, k);
    B.burnT = Math.max(B.burnT || 0, 25 + k * 40);
    B.fireAt = B.fireAt || [];
    if (B.fireAt.length < 4) B.fireAt.push([clamp(x, B.x0, B.x1), clamp(y, B.y0 + 1, B.top), clamp(z, B.z0, B.z1)]);
    this.set(B, 0, 0, 0, Math.min(0.75, 0.15 + k * 0.8), 0, 0);
  }

  // ------------------------------------------------------------------ online: the same damage for everybody
  // while `shared` is on, the server knows how much each building has taken in all, and when it is built up
  // again. sum: all the damage so far; quiet: it happened before you came (no crash, no dust)
  sync(id, sum, x, y, z, quiet = false) {
    const B = this.list[id - 2];
    if (!B || B.id !== id || B.state === 'falling' || B.state === 'down') return;
    const dmg = B.hp - (B.hp0 - sum);
    if (dmg <= 0) return; // (your own hit, already counted)
    if (!quiet) return this.hurt(B, dmg, x, y, z, true);
    if (sum < B.hp0) {
      this.hurt(B, dmg, (B.x0 + B.x1) / 2, B.y0 + 2, (B.z0 + B.z1) / 2, true);
      B.burnT = 0;
      B.fireAt = [];
      return;
    }
    B.hp = 0;
    if (B.state === 'ok') this.active.push(B);
    this.clear(B);
    Object.assign(B, { state: 'down', t: 0, sink: 0, smokeT: 0, emit: 0 });
    if (this.onGone) this.onGone(B);
    this.rubble(B);
    B.mound.scale.y = 1;
    this.set(B, B.top - B.y0 + 50, 0, 0, 1, 0, 0);
    this.mapMark(B, true);
  }
  // built up again
  rebuild(id) {
    const i = this.active.findIndex((B) => B.id === id);
    if (i >= 0) this.restore(this.active[i], i);
  }
  // you just came online: what the server says goes. sums: Map(id -> all the damage)
  syncAll(sums) {
    for (const B of this.active.slice()) if (!(sums.get(B.id) >= B.hp0 - B.hp)) this.rebuild(B.id);
    for (const [id, sum] of sums) this.sync(id, sum, 0, 0, 0, true);
  }

  // its walls, rooms and doors are gone
  clear(B) {
    B.rubbleH = clamp(1.6 + (B.top - B.y0) * 0.11, 2, 13);
    for (const b of B.boxes) b.off = true;
    for (const U of B.units) U.gone = true;
    for (const d of B.doors) {
      d.gone = true;
      if (d.box) d.box.off = true;
    }
    for (const m of B.meshes) m.visible = false;
  }

  // down it comes
  collapse(B, x = (B.x0 + B.x1) / 2, z = (B.z0 + B.z1) / 2) {
    if (B.state === 'falling' || B.state === 'down') return;
    if (B.state === 'ok') this.active.push(B);
    B.state = 'falling';
    B.t = 0;
    B.delay = R(0.25, 0.6);
    const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
    // it leans away from the blast (or any way at all when hit straight on)
    let a = Math.atan2(cz - z, cx - x);
    if (Math.hypot(cx - x, cz - z) < 2) a = Math.random() * Math.PI * 2;
    B.leanDir = a + R(-0.5, 0.5);
    B.lean = R(0.04, 0.16) * (B.top - B.y0 > 40 ? 0.7 : 1);
    B.fallT = Math.sqrt((2 * (B.top - B.y0 + 3)) / G);
    B.emit = 0;
    B.debrisT = 0;
    this.clear(B);
    if (this.onCollapse) this.onCollapse(B);
    if (this.sound) this.sound.collapse(this.camDist(cx, cz), clamp((B.top - B.y0) / 60, 0.3, 1.4));
    this.mapMark(B, true);
  }

  camDist(x, z) {
    const c = this.camera ? this.camera.position : { x: 0, z: 0 };
    return Math.hypot(x - c.x, z - c.z);
  }

  // write one building's row in the data texture
  set(B, sink, lean, dir, soot, shake, crumple) {
    const i = B.id, row = Math.floor(i / W) * 2, col = i % W;
    const a = (row * W + col) * 4, b = ((row + 1) * W + col) * 4;
    const D = this.data;
    D[a] = sink;
    D[a + 1] = lean;
    D[a + 2] = dir;
    D[a + 3] = soot;
    D[b] = (B.x0 * 0.37) % 6.28;
    D[b + 1] = B.y0;
    D[b + 2] = shake;
    D[b + 3] = crumple;
    this.dirty = true;
  }

  // ------------------------------------------------------------------ the rubble
  rubble(B) {
    const r = rng(B.id * 31 + 7);
    const M = moundGeometry(B, B.rubbleH, r);
    const mesh = new THREE.Mesh(M.g, this.moundMat);
    mesh.position.y = B.y0;
    mesh.receiveShadow = true;
    mesh.castShadow = !this.q.low;
    mesh.scale.y = 0.01;
    this.scene.add(mesh);
    B.mound = mesh;
    B.moundAt = M.at;
    B.rub = addRubble(M.rect, (x, z) => B.y0 + M.at(x, z) * mesh.scale.y + 0.1);
    // slabs, beams and bits of wall lying about (and some sticking up)
    const n = clamp(Math.round(((B.x1 - B.x0) * (B.z1 - B.z0)) / 9), 14, this.q.low ? 40 : 110);
    B.chunks = [];
    const base = new THREE.Color(B.color || '#b9b2a6');
    for (let k = 0; k < n && this.free.length; k++) {
      const i = this.free.pop();
      const x = R(B.x0, B.x1), z = R(B.z0, B.z1);
      const y = M.at(x, z);
      const kind = r();
      let sx, sy, sz;
      if (kind < 0.45) [sx, sy, sz] = [R(1.5, 4.5), R(0.2, 0.35), R(1.2, 3.5)]; // floor slabs
      else if (kind < 0.7) [sx, sy, sz] = [R(0.25, 0.45), R(0.25, 0.45), R(2.5, 6)]; // beams
      else if (kind < 0.85) [sx, sy, sz] = [R(2, 5), R(1.5, 4), R(0.25, 0.35)]; // a piece of wall
      else [sx, sy, sz] = [R(0.4, 1.2), R(0.4, 1.0), R(0.4, 1.2)]; // lumps
      _e.set(R(-0.6, 0.6) * (kind > 0.7 && kind < 0.85 ? 0.6 : 1), R(0, 6.28), R(-0.6, 0.6));
      _q.setFromEuler(_e);
      _p.set(x, B.y0 + y + sy * 0.25, z);
      _s.set(sx, sy, sz);
      this.chunks.setMatrixAt(i, _m.compose(_p, _q, _s));
      const t = r();
      _c.copy(t < 0.5 ? base : t < 0.85 ? new THREE.Color(0.55, 0.54, 0.52) : new THREE.Color(0.25, 0.24, 0.23)).offsetHSL(0, 0, R(-0.08, 0.05));
      this.chunks.setColorAt(i, _c);
      B.chunks.push(i);
    }
    this.chunks.visible = true;
    this.chunks.instanceMatrix.needsUpdate = true;
    if (this.chunks.instanceColor) this.chunks.instanceColor.needsUpdate = true;
  }

  // ------------------------------------------------------------------ the dust and the smoke
  dust(B, k, dt) {
    const fx = this.fx, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, hx = (B.x1 - B.x0) / 2, hz = (B.z1 - B.z0) / 2;
    const big = clamp(Math.sqrt((B.top - B.y0) / 20), 0.7, 2.6);
    const sink = B.sink;
    B.emit -= dt;
    if (B.emit > 0) return;
    B.emit = this.q.low ? 0.07 : 0.045;
    const g = 0.66 + Math.random() * 0.1;
    // a wall of dust rolling out from the foot of the building
    for (let i = 0; i < (this.q.low ? 2 : 4); i++) {
      const a = Math.random() * Math.PI * 2;
      const ex = Math.cos(a), ez = Math.sin(a);
      const px = cx + clamp(ex * 1e3, -hx, hx), pz = cz + clamp(ez * 1e3, -hz, hz);
      const sp = R(5, 13) * big * (1 - k * 0.5);
      fx.smoke.add(fx.P({ x: px, y: groundHeight(px, pz) + R(0.5, 2.5), z: pz, vx: ex * sp, vy: R(0.5, 2.5), vz: ez * sp, life: R(9, 16), size: R(3, 5) * big, grow: R(3, 4.5),
        drag: 0.55, buoy: 0.12, wind: 1, cell: fx.puffCell(), spin: R(-0.2, 0.2), r: g, g: g * 0.97, b: g * 0.9, a: 0.8, fin: 0.03, fout: 0.55 }));
    }
    // a cloud boiling up where the top is coming down
    const top = Math.max(B.top - sink, B.y0 + 1);
    for (let i = 0; i < (this.q.low ? 1 : 3); i++) {
      const px = R(B.x0, B.x1), pz = R(B.z0, B.z1);
      fx.smoke.add(fx.P({ x: px, y: top + R(-2, 3), z: pz, vx: R(-3, 3), vy: R(1, 5), vz: R(-3, 3), life: R(8, 14), size: R(3, 6) * big, grow: R(2.5, 4),
        drag: 0.6, buoy: 0.25, wind: 1, cell: fx.puffCell(), spin: R(-0.2, 0.2), r: g * 0.95, g: g * 0.92, b: g * 0.86, a: 0.85, fin: 0.04, fout: 0.55 }));
    }
    // chunks breaking off the top and falling outward
    if (Math.random() < 0.8)
      for (let i = 0; i < (this.q.low ? 1 : 3); i++) {
        const side = Math.random() < 0.5;
        const px = side ? (Math.random() < 0.5 ? B.x0 : B.x1) : R(B.x0, B.x1), pz = side ? R(B.z0, B.z1) : Math.random() < 0.5 ? B.z0 : B.z1;
        const ox = Math.sign(px - cx) * R(1, 5), oz = Math.sign(pz - cz) * R(1, 5);
        fx.bit(px, top + R(-3, 1), pz, ox, R(0, 3), oz, R(0.25, 1.1), Math.random() < 0.6 ? this.hex(B) : 0x7a7772, R(4, 7), Math.random() < 0.12 ? 1 : 0, R(0.6, 2), R(0.3, 0.8), R(0.6, 2));
      }
  }
  hex(B) {
    return new THREE.Color(B.color || '#b9b2a6').getHex();
  }
  // the last of it: a big puff all round, fires in the heap
  settle(B) {
    const fx = this.fx, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
    const big = clamp(Math.sqrt((B.top - B.y0) / 20), 0.7, 2.6);
    for (let i = 0; i < (this.q.low ? 10 : 24); i++) {
      const a = Math.random() * Math.PI * 2, sp = R(6, 16) * big;
      const g = 0.62 + Math.random() * 0.12;
      fx.smoke.add(fx.P({ x: cx + Math.cos(a) * (B.x1 - B.x0) * 0.4, y: B.y0 + R(1, 4), z: cz + Math.sin(a) * (B.z1 - B.z0) * 0.4, vx: Math.cos(a) * sp, vy: R(0.5, 3), vz: Math.sin(a) * sp,
        life: R(10, 18), size: R(4, 7) * big, grow: R(3, 4.5), drag: 0.5, buoy: 0.1, wind: 1, cell: fx.puffCell(), spin: R(-0.2, 0.2), r: g, g: g * 0.97, b: g * 0.9, a: 0.85, fin: 0.03, fout: 0.55 }));
    }
    const nf = clamp(Math.round((B.x1 - B.x0) * (B.z1 - B.z0) / 120), 2, 7);
    for (let i = 0; i < nf; i++) fx.groundFire(R(B.x0 + 2, B.x1 - 2), R(B.z0 + 2, B.z1 - 2), R(20, 45), R(0.7, 1.4));
    B.smokeT = 90;
  }

  // ------------------------------------------------------------------ every frame
  update(dt, ctx) {
    this.U.uBldT.value += dt;
    this.camera = ctx.camera;
    const cam = ctx.camera.position;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const B = this.active[i];
      B.t += dt;
      const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
      if (B.state === 'hurt') {
        // burning where it was hit, then just scorched
        B.burnT -= dt;
        if (B.burnT > 0) this.burn(B, dt);
        if (!this.shared && B.burnT <= 0 && B.t > 200 && this.away(B, cam, ctx)) this.restore(B, i);
        continue;
      }
      if (B.state === 'falling') {
        const t = B.t - B.delay;
        if (t < 0) {
          // it shudders
          this.set(B, 0.02, 0, 0, Math.max(0.25, B.dmg), 0.12 + 0.2 * (B.t / B.delay), 0);
          if (ctx.rig && this.camDist(cx, cz) < 150) ctx.rig.shake = Math.max(ctx.rig.shake, 0.25);
          continue;
        }
        const k = clamp(t / B.fallT, 0, 1);
        B.sink = 0.5 * G * t * t;
        const lean = B.lean * smoothstep(0, 1, k) * (1 + k);
        this.set(B, B.sink, lean, B.leanDir, clamp(0.35 + k, 0, 1), 0.06 * (1 - k), k * clamp((B.top - B.y0) / 25, 0.5, 2.2));
        this.dust(B, k, dt);
        if (!B.mound && k > 0.25) this.rubble(B);
        if (B.mound) B.mound.scale.y = smoothstep(0.25, 1, k);
        const d = this.camDist(cx, cz);
        if (ctx.rig && d < 220) ctx.rig.shake = Math.max(ctx.rig.shake, clamp(0.9 - d / 250, 0.1, 0.7) * (1 - k * 0.5));
        if (k >= 1) {
          B.state = 'down';
          B.t = 0;
          this.set(B, B.top - B.y0 + 50, 0, 0, 1, 0, 0);
          if (B.mound) B.mound.scale.y = 1;
          this.settle(B);
        }
        continue;
      }
      if (B.state === 'down') {
        // smoke from the heap for a long time
        if (B.smokeT > 0) {
          B.smokeT -= dt;
          B.emit -= dt;
          if (B.emit <= 0 && this.camDist(cx, cz) < 900) {
            B.emit = this.q.low ? 0.5 : 0.25;
            const k = B.smokeT / 90, dark = Math.random() < 0.6;
            const gg = dark ? R(0.08, 0.16) : R(0.45, 0.6);
            this.fx.smoke.add(this.fx.P({ x: R(B.x0, B.x1), y: B.y0 + B.rubbleH * 0.6, z: R(B.z0, B.z1), vx: R(-0.5, 0.5), vy: R(1.5, 3.5), vz: R(-0.5, 0.5), life: R(8, 14), size: R(1.5, 3) * (0.5 + k),
              grow: 5, drag: 0.6, buoy: 0.5, wind: 1.2, cell: this.fx.puffCell(), spin: R(-0.2, 0.2), r: gg, g: gg, b: gg, r1: dark ? [0.3, 0.29, 0.28] : null, a: 0.75 * (0.4 + k), fin: 0.05, fout: 0.5 }));
          }
        }
        if (!this.shared && B.t > 240 && this.away(B, cam, ctx)) this.restore(B, i);
      }
    }
    if (this.dirty) {
      this.tex.needsUpdate = true;
      this.dirty = false;
    }
  }
  // fire and smoke out of the windows where it was hit
  burn(B, dt) {
    B.burnE = (B.burnE || 0) - dt;
    if (B.burnE > 0 || this.camDist(B.x0, B.z0) > 700) return;
    B.burnE = this.q.low ? 0.12 : 0.07;
    for (const [x, y, z] of B.fireAt) {
      const k = clamp(B.burnT / 40, 0.2, 1);
      this.fx.flame(x + R(-1, 1), y + R(-0.5, 0.5), z + R(-1, 1), R(-0.3, 0.3), R(1, 2.2), R(-0.3, 0.3), R(0.5, 0.9), R(0.8, 1.6) * k, 1.6);
      if (Math.random() < 0.5) {
        const gg = R(0.06, 0.12);
        this.fx.smoke.add(this.fx.P({ x, y: y + 1.5, z, vx: R(-0.4, 0.4), vy: R(2, 3.5), vz: R(-0.4, 0.4), life: R(7, 12), size: R(1.2, 2.2), grow: 5, drag: 0.6, buoy: 0.6, wind: 1.2,
          cell: this.fx.puffCell(), r: gg, g: gg, b: gg, r1: [0.3, 0.29, 0.28], a: 0.85, fin: 0.04, fout: 0.5, heat: 1, heatT: 0.12 }));
      }
      this.fx.fireAt(x, y, z);
    }
  }
  away(B, cam, ctx) {
    const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
    return Math.hypot(cx - cam.x, cz - cam.z) > 380 && !(ctx.inView && ctx.inView(cx, cz));
  }
  // as good as new
  restore(B, i) {
    this.active.splice(i, 1);
    B.state = 'ok';
    B.hp = B.hp0;
    B.dmg = 0;
    B.fireAt = null;
    B.burnT = 0;
    B.sink = 0;
    this.set(B, 0, 0, 0, 0, 0, 0);
    for (const b of B.boxes) b.off = false;
    for (const U of B.units) U.gone = false;
    for (const d of B.doors) {
      d.gone = false;
      if (d.box) d.box.off = d.open > 0.3;
    }
    for (const m of B.meshes) m.visible = true;
    if (B.mound) {
      this.scene.remove(B.mound);
      B.mound.geometry.dispose();
      B.mound = null;
    }
    if (B.rub) removeRubble(B.rub);
    B.rub = null;
    if (B.chunks) {
      for (const k of B.chunks) {
        this.chunks.setMatrixAt(k, ZERO);
        this.free.push(k);
      }
      if (this.free.length === this.chunks.count) this.chunks.visible = false;
      this.chunks.instanceMatrix.needsUpdate = true;
      B.chunks = null;
    }
    this.mapMark(B, false);
    if (this.onRestore) this.onRestore(B);
  }
  // the map shows the heap of rubble (and the building again when it is back)
  mapMark(B, down) {
    const c = this.city, box = c.mapBox, cv = c.mapCanvas;
    if (!box || !cv) return;
    const g = cv.getContext('2d'), k = cv.width / box.size;
    const X = (x) => (x - box.x0) * k, Z = (z) => (z - box.z0) * k;
    if (down) {
      g.fillStyle = '#6b5a4a';
      g.fillRect(X(B.x0), Z(B.z0), (B.x1 - B.x0) * k, (B.z1 - B.z0) * k);
    } else
      for (const f of B.foot || []) c.mapHouse(g, f, k);
  }
  // is there a heap of rubble or a falling building here (for people walking into it)
  down(B) {
    return B.state === 'falling' || B.state === 'down';
  }
}
