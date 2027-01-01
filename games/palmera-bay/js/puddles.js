// Puddles on the streets. A mask made of noise in two sizes decides where the water lies, with more of it where
// water collects: in the gutters, in the wheel tracks and in dips. In a puddle the ground is darker, flat and smooth as
// glass, round it is a damp edge, and the rest stays dry. The water shows the world mirrored in it (the
// street is drawn once more from below), and whatever goes through makes rings.
// The same mask is read here (wetAt) and in the shaders, so that a splash is heard where the water is seen.
import * as THREE from '../lib/three.min.js';
import { rng, smoothstep } from './util.js';
import { noiseField } from './textures.js';
import { X0, Z0, XE, ZE, PITCH } from './layout.js';
import { AWAY } from './places.js';

const S = 512, BIG = 97, SMALL = 13.7; // the texture, and how many metres each layer covers
const ROAD = 6; // from the middle of a street to the kerb
const RINGS = 20, LIFE = 2.2;
const DRY = 0.235, FULL = 0.315; // the height of the water: a sunny day, and after a lot of rain

// red: big patches, green: small ones (both spread out evenly over 0..1), blue: dips in the ground
function paint() {
  const even = (f) => {
    const order = Uint32Array.from(f, (_, i) => i).sort((a, b) => f[a] - f[b]), out = new Float32Array(f.length);
    order.forEach((i, k) => (out[i] = k / f.length));
    return out;
  };
  const a = even(noiseField(S, 7, 3, 501, 0.4)), b = even(noiseField(S, 6, 4, 502, 0.5)), d = new Float32Array(S * S), r = rng(503);
  for (let k = 0; k < 86; k++) {
    const cx = r() * S, cy = r() * S, R = 3.2 + r() * 5.6, q = 0.6 + r() * 0.5, A = r() * 3.14, c = Math.cos(A), s = Math.sin(A), n = Math.ceil(R / q);
    for (let y = -n; y <= n; y++)
      for (let x = -n; x <= n; x++) {
        const e = Math.hypot((x * c + y * s) / R, ((y * c - x * s) / R) * q), i = ((Math.round(cy + y) + S) % S) * S + ((Math.round(cx + x) + S) % S);
        d[i] = Math.max(d[i], 1 - smoothstep(0.1, 1, e));
      }
  }
  const px = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) px.set([a[i] * 255, b[i] * 255, d[i] * 255, 255], i * 4);
  return px;
}
const px = paint();
const mask = new THREE.DataTexture(px, S, S, THREE.RGBAFormat);
mask.wrapS = mask.wrapT = THREE.RepeatWrapping;
mask.magFilter = THREE.LinearFilter;
mask.minFilter = THREE.LinearMipmapLinearFilter;
mask.generateMipmaps = true;
mask.needsUpdate = true;
const none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
none.needsUpdate = true;

const U = {
  uPudMask: { value: mask }, uPudLevel: { value: DRY }, uPudRain: { value: 0 }, uPudTime: { value: 0 },
  uPudMirror: { value: none }, uPudMat: { value: new THREE.Matrix4() }, uPudOn: { value: 0 }, uPudY: { value: 0 },
  uPudRings: { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0)) }, uPudN: { value: 0 },
};

// how high the water would reach at (x, z): more than 1 - level is under water (the shader does the same)
function read(x, z, size, ch) {
  const u = (x / size) * S - 0.5, v = (z / size) * S - 0.5, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const at = (a, b) => px[((((b % S) + S) % S) * S + (((a % S) + S) % S)) * 4 + ch] / 255;
  return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
}
function field(x, z) {
  let f = read(x, z, BIG, 0) * 0.56 + read(x, z, SMALL, 1) * 0.3 + read(x, z, BIG, 2) * 0.3;
  if (x > X0 - 10 && x < XE + 10 && z > Z0 - 10 && z < ZE + 10) {
    const g = (v) => Math.abs(v - Math.floor(v + 0.5)) * PITCH, ax = g((x - X0) / PITCH), az = g((z - Z0) / PITCH);
    const c = Math.min(ax, az), o = Math.max(ax, az);
    if (c < ROAD && o > ROAD) {
      f += 0.2 * smoothstep(ROAD - 1.5, ROAD - 0.1, c) - 0.1 * (1 - smoothstep(0.1, 0.8, c));
      f += 0.09 * (1 - smoothstep(0.1, 0.45, Math.abs(Math.abs(c - 1.75) - 0.8)));
    }
  }
  return f;
}
export const wetAt = (x, z) => field(x, z) > 1 - U.uPudLevel.value + 0.01;
export const pudField = field;

const f1 = (v) => v.toFixed(3);
const HEAD = /* glsl */ `
varying highp vec3 vPud; varying vec3 vPudNor;
uniform sampler2D uPudMask, uPudMirror;
uniform highp mat4 uPudMat;
uniform highp float uPudTime;
uniform float uPudLevel, uPudRain, uPudOn, uPudY;
uniform highp vec4 uPudRings[ ${RINGS} ];
uniform int uPudN;
float pudWater, pudDamp; vec2 pudTilt;
float pudField( highp vec2 p, float far ) {
  vec3 a = texture2D( uPudMask, p / ${f1(BIG)} ).rgb;
  float f = a.r * 0.56 + mix( texture2D( uPudMask, p / ${f1(SMALL)} ).g, 0.5, far ) * 0.3 + a.b * 0.3;
  if ( p.x > ${f1(X0 - 10)} && p.x < ${f1(XE + 10)} && p.y > ${f1(Z0 - 10)} && p.y < ${f1(ZE + 10)} ) {
    highp vec2 g = ( p - vec2( ${f1(X0)}, ${f1(Z0)} ) ) / ${f1(PITCH)};
    g = abs( g - floor( g + 0.5 ) ) * ${f1(PITCH)};
    float c = min( g.x, g.y );
    if ( c < ${f1(ROAD)} && max( g.x, g.y ) > ${f1(ROAD)} ) {
      f += 0.2 * smoothstep( ${f1(ROAD - 1.5)}, ${f1(ROAD - 0.1)}, c ) - 0.1 * ( 1.0 - smoothstep( 0.1, 0.8, c ) );
      f += 0.09 * ( 1.0 - smoothstep( 0.1, 0.45, abs( abs( c - 1.75 ) - 0.8 ) ) );
    }
  }
  return f;
}
// one ring that has been growing for t seconds, r metres from its middle: how steep the water is there
float pudRing( float r, float t, float speed, float wide ) {
  float d = ( r - t * speed ) / wide;
  return abs( d ) > 3.0 ? 0.0 : cos( d * 4.0 ) * exp( - d * d );
}
// rings of raindrops: one drop at a time in every square
vec2 pudDrops( highp vec2 p, float size, float seed ) {
  highp vec2 c = floor( p / size );
  vec3 h = fract( sin( vec3( dot( mod( c, 251.0 ), vec2( 12.99, 78.23 ) ), dot( mod( c, 241.0 ), vec2( 39.35, 11.14 ) ), dot( mod( c, 239.0 ), vec2( 73.16, 52.24 ) ) ) + seed ) * 437.58 );
  float t = fract( uPudTime * 1.3 + h.z );
  vec2 d = p - ( c + 0.3 + 0.4 * h.xy ) * size;
  float r = length( d ) + 1e-4;
  return d / r * pudRing( r, t, size * 0.3, 0.022 ) * ( 1.0 - t ) * step( h.x, uPudRain );
}
`;

// the streets, the pavements and the lines painted on them
export function wetGround(m) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = function (s, r) {
    prev.call(this, s, r);
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying highp vec3 vPud; varying vec3 vPudNor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPud = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vPudNor = mat3( modelMatrix ) * normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  {
    float away = distance( cameraPosition, vPud );
    float flat_ = smoothstep( 0.985, 0.997, normalize( vPudNor ).y ) * ( 1.0 - smoothstep( 130.0, 220.0, away ) );
    pudWater = pudDamp = 0.0; pudTilt = vec2( 0.0 );
    if ( flat_ > 0.0 ) {
      float h = pudField( vPud.xz, smoothstep( 40.0, 120.0, away ) ) - 1.0 + uPudLevel;
      float soft = 0.006 + away * 0.0004;
      pudWater = smoothstep( - soft, soft, h ) * flat_;
      pudDamp = smoothstep( -0.07, -0.015, h ) * flat_;
      diffuseColor.rgb *= mix( 1.0, mix( 0.54, 0.76, uPudRain ), pudDamp ) * mix( 1.0, 0.62, pudWater );
      if ( pudWater > 0.0 && away < 45.0 ) {
        for ( int i = 0; i < ${RINGS}; i ++ ) {
          if ( i >= uPudN ) break;
          highp vec4 R = uPudRings[ i ];
          float t = uPudTime - R.z;
          highp vec2 d = vPud.xz - R.xy;
          float r = length( d ) + 1e-4;
          if ( t < ${f1(LIFE)} && r < 2.6 ) pudTilt += d / r * R.w * ( pudRing( r, t, 0.75, 0.1 ) + 0.6 * pudRing( r, max( t - 0.22, 0.0 ), 0.75, 0.08 ) ) * exp( - t * 1.5 ) * smoothstep( ${f1(LIFE)}, 1.2, t );
        }
        if ( uPudRain > 0.02 && away < 22.0 ) pudTilt += ( pudDrops( vPud.xz, 0.34, 1.7 ) + pudDrops( vPud.zx + 7.1, 0.47, 4.2 ).yx ) * 0.16 * ( 1.0 - away / 22.0 );
        pudTilt *= pudWater;
      }
    }
  }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix( mix( roughnessFactor, min( roughnessFactor, 0.42 ), pudDamp ), 0.05, pudWater );`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize( mix( normal, ( viewMatrix * vec4( normalize( vec3( pudTilt.x, 1.0, pudTilt.y ) ), 0.0 ) ).xyz, pudWater ) );`)
      .replace('#include <opaque_fragment>', /* glsl */ `
  if ( pudWater > 0.0 && uPudOn > 0.0 ) {
    vec3 eye = normalize( vPud - cameraPosition );
    // (a point out along the mirrored line of sight: also right on a pavement a little over the street)
    vec3 ray = reflect( eye, normalize( vec3( pudTilt.x, 1.0, pudTilt.y ) * vec3( 0.6, 1.0, 0.6 ) ) );
    ray.y = max( ray.y, 0.01 );
    highp vec4 q = uPudMat * vec4( vPud + ray * 9.0, 1.0 );
    vec2 uv = q.xy / q.w;
    vec2 side = smoothstep( vec2( -0.02 ), vec2( 0.03 ), uv ) * smoothstep( vec2( 1.02 ), vec2( 0.97 ), uv );
    float ok = pudWater * uPudOn * side.x * side.y * ( 1.0 - smoothstep( 0.3, 0.9, abs( vPud.y - uPudY ) ) );
    float look = 0.1 + 0.9 * pow( 1.0 - clamp( - eye.y, 0.0, 1.0 ), 3.5 );
    vec3 seen = min( texture2D( uPudMirror, clamp( uv, 0.002, 0.998 ) ).rgb, vec3( 6.0 ) );
    outgoingLight = mix( outgoingLight, ( totalDiffuse + totalEmissiveRadiance ) * ( 1.0 - look ) + seen * look + reflectedLight.directSpecular, ok );
  }
  #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => key + '|puddles';
  return m;
}

const _n = new THREE.Vector3(), _v = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Plane(), _c = new THREE.Vector4(), _q = new THREE.Vector4(), _s = new THREE.Vector2();
const HALF = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export class Puddles {
  // size: of the mirrored picture against the real one; every: how many pictures between new ones; far: how far it sees; plain: no small things
  constructor(renderer, scene, city, { size = 0.5, every = 1, far = 150, plain = false } = {}) {
    Object.assign(this, { renderer, scene, city, size, every, far, plain });
    this.target = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType });
    this.eye = new THREE.PerspectiveCamera();
    // what only shows its upper side is never seen from below (in the hilly town the land is)
    const M = city.mats;
    this.under = [M.asphalt, M.sidewalk, M.marking, M.sand, M.grass, M.roof, M.pool, ...(AWAY ? [] : [M.land])].filter((m) => m);
    this.level = 0;
    this.n = this.tick = 0;
    this.time = 0;
    this.last = new WeakMap(); // where everyone last made a ring
  }
  // a ring spreading from (x, z); k: how big a wave
  ring(x, z, k) {
    U.uPudRings.value[this.n++ % RINGS].set(x, z, this.time, k);
    U.uPudN.value = Math.min(this.n, RINGS);
  }
  // something that moves over the ground: a new ring for every `step` metres through water. True when it splashed
  through(who, x, z, step, k) {
    const a = this.last.get(who);
    if (a && (a[0] - x) ** 2 + (a[1] - z) ** 2 < step * step) return false;
    if (a) (a[0] = x), (a[1] = z);
    else this.last.set(who, [x, z]);
    if (!a || !wetAt(x, z)) return false;
    this.ring(x, z, k);
    return true;
  }
  update(dt, weather) {
    this.time += dt;
    if (this.time > 900) {
      for (const r of U.uPudRings.value) r.z -= this.time;
      this.time = 0;
    }
    U.uPudTime.value = this.time;
    U.uPudRain.value = weather.rain;
    // it fills up in a shower, and dries slowly afterwards
    this.level = weather.wet > this.level ? weather.wet : Math.max(weather.rain > 0.15 ? this.level : 0, this.level - dt / 240);
    U.uPudLevel.value = DRY + (FULL - DRY) * this.level;
  }
  // no mirror in the picture (indoors, in the air, and while other pictures are made)
  off() {
    U.uPudOn.value = 0;
  }
  // the street once more, seen from under the ground. y: the height of the street; hide: what must not be in it
  draw(camera, y, hide = []) {
    const R = this.renderer, E = this.eye, up = camera.position.y - y;
    if (up < 0.05 || up > 45) return this.off();
    U.uPudOn.value = 1 - smoothstep(30, 45, up);
    if (this.tick++ % this.every) return;
    R.getDrawingBufferSize(_s);
    const w = Math.max(64, Math.round((_s.x * this.size) / 16) * 16), h = Math.max(64, Math.round((_s.y * this.size) / 16) * 16);
    if (w !== this.target.width || h !== this.target.height) this.target.setSize(w, h);
    // the camera mirrored in the ground
    E.position.copy(camera.position);
    E.position.y = 2 * y - E.position.y;
    camera.getWorldDirection(_v);
    _v.y *= -1;
    _t.copy(E.position).add(_v);
    E.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    E.up.y *= -1;
    E.lookAt(_t);
    E.updateMatrixWorld();
    E.projectionMatrix.copy(camera.projectionMatrix);
    U.uPudMat.value.copy(HALF).multiply(E.projectionMatrix).multiply(E.matrixWorldInverse);
    U.uPudY.value = y;
    // nothing under the ground (the near side of what it sees is laid along the street)
    _p.setFromNormalAndCoplanarPoint(_n.set(0, 1, 0), _t.set(0, y + 0.01, 0)).applyMatrix4(E.matrixWorldInverse);
    _c.set(_p.normal.x, _p.normal.y, _p.normal.z, _p.constant);
    const P = E.projectionMatrix, e = P.elements;
    _q.set((Math.sign(_c.x) + e[8]) / e[0], (Math.sign(_c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    _c.multiplyScalar(2 / _c.dot(_q));
    e[2] = _c.x; e[6] = _c.y; e[10] = _c.z + 1; e[14] = _c.w;
    E.projectionMatrixInverse.copy(P).invert();

    const off = [], drop = (o) => o && o.visible && (off.push(o), (o.visible = false));
    const simple = [], swapped = [];
    for (const o of hide) drop(o);
    for (const r of this.city.regions.values()) {
      if (!r.group) continue;
      const b = r.box, dx = Math.max(b.min.x - camera.position.x, 0, camera.position.x - b.max.x), dz = Math.max(b.min.z - camera.position.z, 0, camera.position.z - b.max.z);
      if (dx * dx + dz * dz > this.far * this.far) {
        drop(r.group);
        continue;
      }
      // (the simple shapes that are made for far away are good enough in the water)
      for (const m of r.group.children) {
        const N = m.userData.near, W = m.userData.swap;
        if (!m.visible) continue;
        if (this.plain && m.userData.far < 130) drop(m);
        else if (N && m.geometry === N[0]) simple.push(m), (m.geometry = N[1]);
        if (W && m.material === W[0]) swapped.push(m), (m.material = W[1]);
      }
    }
    for (const m of this.under) drop(m);
    const shadow = R.shadowMap, auto = shadow.autoUpdate, need = shadow.needsUpdate, was = R.getRenderTarget(), on = U.uPudOn.value, M = this.scene.matrixWorldAutoUpdate;
    shadow.autoUpdate = shadow.needsUpdate = this.scene.matrixWorldAutoUpdate = false;
    U.uPudOn.value = 0;
    U.uPudMirror.value = none; // (a picture cannot be painted from itself)
    R.setRenderTarget(this.target);
    R.clear();
    R.render(this.scene, E);
    R.setRenderTarget(was);
    U.uPudMirror.value = this.target.texture;
    U.uPudOn.value = on;
    shadow.autoUpdate = auto;
    shadow.needsUpdate = need;
    this.scene.matrixWorldAutoUpdate = M;
    for (const o of off) o.visible = true;
    for (const m of simple) m.geometry = m.userData.near[0];
    for (const m of swapped) m.material = m.userData.swap[0];
  }
}
