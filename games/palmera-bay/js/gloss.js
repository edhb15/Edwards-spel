// What looks expensive: the paint of the cars (and the gun in your hand). Two layers: below the colour with tiny
// metal flakes (or fine scratches on a gun), on top a clear coat, smooth as glass. A shiny coat is nothing without
// something to reflect, so there are two kinds of surroundings:
// - Surroundings: on the high setting the real streets around you, photographed in all six directions, one
//   direction per picture so that it never stutters. The paint moves the reflections along as a car drives past.
// - skyline(): on the other settings a painted model of a Palmera Bay street under the same sky.
import * as THREE from '../lib/three.min.js';
import { canvas, tex } from './textures.js';

// where the reflections were photographed (w: 0 when they are to be taken as endlessly far away)
const uFrom = { value: new THREE.Vector4(0, 0, 0, 0) };
const EYE = 1.5; // the camera's height over the ground
const AROUND = 24; // how far away the houses are supposed to be

const NEAR = /* glsl */ `
uniform vec4 uFrom;
// the direction in the photograph of what this point sees in direction d (the photo was taken somewhere else)
vec3 pbNear( vec3 d ) {
	if ( uFrom.w < 0.5 ) return d;
	vec3 p = transpose( mat3( viewMatrix ) ) * ( - vViewPosition ) + cameraPosition - uFrom.xyz;
	p *= min( 1.0, ${(AROUND * 0.6).toFixed(1)} / max( length( p ), 0.001 ) );
	float b = dot( p, d );
	float t = - b + sqrt( max( b * b - dot( p, p ) + ${(AROUND * AROUND).toFixed(1)}, 0.0 ) );
	if ( d.y < - 0.001 ) t = min( t, max( p.y + ${EYE.toFixed(1)}, 0.05 ) / - d.y );
	return normalize( p + d * t );
}
`;
// (only in the shader of one material: reflections that know where they were taken)
function nearReflections(sh) {
  sh.uniforms.uFrom = uFrom;
  const to = 'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );';
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment;
  if (!chunk.includes(to)) return console.warn('gloss: could not patch the reflections');
  sh.fragmentShader = sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>', NEAR + chunk.replace(to, to + '\n\t\t\treflectVec = pbNear( reflectVec );'));
}

// Flakes: every little cube of the car's own space has a flake that leans its own way. They are as small as one or
// two dots on the screen however far away you are (so they never flicker), and fade away at a distance.
const FLAKES = /* glsl */ `
vec3 pbFlake( vec3 c ) {
	vec3 q = fract( c * vec3( 0.1031, 0.1030, 0.0973 ) );
	q += dot( q, q.yxz + 33.33 );
	return fract( ( q.xxy + q.yxx ) * q.zyx );
}
`;
export function flakePaint(mat) {
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    before(sh, r);
    nearReflections(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FLAKES)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
	{
		float px = max( length( fwidth( vCar ) ), 0.0004 );
		float lv = max( log2( px * 0.75 / 0.0025 ), 0.0 ), l0 = floor( lv );
		vec3 a = pbFlake( floor( vCar / ( 0.0025 * exp2( l0 ) ) ) + 500.0 ), b = pbFlake( floor( vCar / ( 0.005 * exp2( l0 ) ) ) + 900.0 );
		vec3 fl = mix( a, b, lv - l0 ) - 0.5;
		float show = ( 1.0 - smoothstep( 0.008, 0.03, px ) ) * ( 1.0 - burnt );
		normal = normalize( normal + fl * 0.17 * show );
		// some flakes are a little lighter than others, and the colour is deeper where you look along the surface
		float facing = saturate( dot( nonPerturbedNormal, normalize( vViewPosition ) ) );
		diffuseColor.rgb *= ( 1.0 + fl.y * 0.12 * show ) * mix( 1.0, mix( 0.7, 0.96, facing ), 1.0 - burnt );
	}`);
  };
}
// car windows
export function nearGlass(mat) {
  mat.onBeforeCompile = nearReflections;
}

// A gun: blued steel and oiled wood under a thin coat of oil, with fine scratches along the barrel (z).
export function gunMaterial(low) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.55, clearcoat: low ? 0.5 : 0.7, clearcoatRoughness: 0.12, envMapIntensity: 0.9 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGun;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvGun = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGun;\n' + FLAKES)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
	{
		float px = length( fwidth( vGun ) );
		float show = 1.0 - smoothstep( 0.0015, 0.006, px );
		vec3 s = pbFlake( floor( vec3( vGun.xy / 0.0011, vGun.z / 0.03 + vGun.x * 90.0 ) ) + 700.0 );
		normal = normalize( normal + ( s - 0.5 ) * 0.22 * show );
		// here and there a scratch down to the bare metal
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.43, 0.45 ), step( 0.972, s.z ) * 0.5 * show );
	}`);
  };
  return m;
}

// ------------------------------------------------------------------ the painted street
// A street of pastel houses, palms and asphalt around the origin, seen only in reflections.
export function skyline() {
  const G = new THREE.Group();
  const walls = ['#f6c9c4', '#bfe8dc', '#f8e3b0', '#c9d8f2', '#f3ede0', '#e8b9a0', '#d7c6ec', '#9fd6de'];
  const c = canvas(512, 256), g = c.getContext('2d'), n = canvas(512, 256), h = n.getContext('2d');
  h.fillStyle = '#000';
  h.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 8; i++) {
    const x = i * 64;
    g.fillStyle = walls[i];
    g.fillRect(x, 0, 64, 256);
    for (let y = 10; y < 236; y += 24)
      for (let k = 0; k < 4; k++) {
        g.fillStyle = (i * 7 + y + k * 3) % 5 ? '#4b6b7c' : '#a9c6d2';
        g.fillRect(x + 6 + k * 14, y, 9, 14);
        if ((i * 13 + y * 7 + k * 29) % 11 < 4) {
          h.fillStyle = '#ffc27a';
          h.fillRect(x + 6 + k * 14, y, 9, 14);
        }
      }
    h.fillStyle = ['#ff4dc4', '#3df2ff', '#ffe14d', '#ff7a4d'][i % 4];
    h.fillRect(x + 6, 232, 52, 9);
    g.fillStyle = '#31414c';
    g.fillRect(x + 5, 240, 54, 16);
  }
  const day = new THREE.MeshBasicMaterial({ map: tex(c, { repeat: false }), fog: false });
  const lit = new THREE.MeshBasicMaterial({ map: tex(n, { repeat: false }), fog: false, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  const plain = (hex) => new THREE.MeshBasicMaterial({ color: hex, fog: false });
  const ground = plain('#4a4c50'), walk = plain('#b9b3a8'), green = plain('#3f6f35'), bark = plain('#8a7358');
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    G.add(m);
    return m;
  };
  add(new THREE.CircleGeometry(600, 24).rotateX(-Math.PI / 2), ground, 0, -EYE, 0);
  for (const s of [-1, 1]) {
    add(new THREE.PlaneGeometry(7, 400).rotateX(-Math.PI / 2), walk, s * 13, -EYE + 0.1, 0);
    for (let i = 0; i < 14; i++) {
      const w = 20 + ((i * 7) % 5) * 2, hh = 14 + ((i * 37 + (s > 0 ? 11 : 0)) % 6) * 7;
      const geo = new THREE.BoxGeometry(20, hh, w), uv = geo.attributes.uv, k = (i * 3 + (s > 0 ? 4 : 0)) % 8;
      for (let j = 0; j < uv.count; j++) uv.setX(j, (k + 0.02 + uv.getX(j) * 0.96) / 8);
      const x = s * (27 + ((i * 5) % 3) * 1.5), z = (i - 6.5) * 27;
      add(geo, day, x, hh / 2 - EYE, z);
      add(geo, lit, x, hh / 2 - EYE, z).renderOrder = 1;
      const px = s * 11.5, pz = z + 12;
      add(new THREE.CylinderGeometry(0.18, 0.3, 9, 5), bark, px, 4.5 - EYE, pz);
      for (let a = 0; a < 6; a++) {
        const f = add(new THREE.ConeGeometry(0.5, 4, 3), green, px + Math.cos(a * 1.05) * 1.6, 8.8 - EYE, pz + Math.sin(a * 1.05) * 1.6);
        f.rotation.set(Math.sin(a * 1.05) * 1.9, 0, -Math.cos(a * 1.05) * 1.9);
      }
    }
  }
  const all = [day, ground, walk, green, bark].map((m) => [m, m.color.clone()]);
  // the light on it: K is the light of the hour (env.js), night 0..1
  G.userData.light = (K, night) => {
    const sun = K.sun.clone().multiplyScalar(K.sunI * 0.2 * (1 - night)), sky = K.sky.clone().multiplyScalar(K.hemiI * 0.3);
    for (const [m, c0] of all) m.color.copy(c0).multiply(sun.clone().add(sky));
    lit.color.setScalar(night * 1.4);
  };
  return G;
}

// ------------------------------------------------------------------ the real streets
const SIZE = 256;
export class Surroundings {
  constructor(renderer, scene, pmrem) {
    Object.assign(this, { renderer, scene, pmrem });
    this.cube = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: false });
    this.rig = new THREE.CubeCamera(0.3, 700, this.cube);
    this.rig.coordinateSystem = renderer.coordinateSystem;
    this.rig.updateCoordinateSystem();
    this.mats = new Set(); // what reflects them
    this.maps = [null, null]; // (two, taking turns)
    this.turn = 0;
    this.face = -1; // the direction that is next (-1: waiting)
    this.wait = 0;
    this.at = new THREE.Vector3(1e9, 0, 0);
    this.on = false; // true once there is a picture
  }
  // the light changed a lot: a new picture soon
  stale() {
    this.at.x = 1e9;
  }
  // at: where you are (on the ground); flying: no houses near; hide: things that must not be in the picture
  update(dt, at, { flying, hide, sky, slow }) {
    this.wait -= dt;
    if (this.face < 0) {
      if (this.wait > 0) return;
      if (this.at.distanceTo(at) < 5 && this.wait > -5) return; // (people and light change too, slowly)
      this.at.copy(at);
      this.rig.position.set(at.x, at.y + EYE, at.z);
      this.rig.updateMatrixWorld(true);
      this.flying = flying;
      this.face = 0;
    }
    const R = this.renderer, S = this.scene, shadow = R.shadowMap, auto = shadow.autoUpdate, need = shadow.needsUpdate, target = R.getRenderTarget();
    const off = [];
    for (const o of hide()) if (o && o.visible) off.push(o), (o.visible = false);
    const disc = sky.showSunDisc.value;
    sky.showSunDisc.value = 0; // (far too bright for a reflection: the sun's own highlight is there already)
    shadow.autoUpdate = shadow.needsUpdate = S.matrixWorldAutoUpdate = false;
    R.setRenderTarget(this.cube, this.face);
    R.clear();
    R.render(S, this.rig.children[this.face]);
    shadow.autoUpdate = auto;
    shadow.needsUpdate = need;
    S.matrixWorldAutoUpdate = true;
    sky.showSunDisc.value = disc;
    for (const o of off) o.visible = true;
    if (++this.face > 5) {
      this.face = -1;
      this.wait = slow ? 1.5 : 0.35;
      const i = (this.turn = 1 - this.turn);
      this.maps[i] = this.pmrem.fromCubemap(this.cube.texture, this.maps[i]);
      for (const m of this.mats) {
        if (!m.envMap) m.needsUpdate = true;
        m.envMap = this.maps[i].texture;
      }
      uFrom.value.set(this.rig.position.x, this.rig.position.y, this.rig.position.z, this.flying ? 0 : 1);
      this.on = true;
    }
    R.setRenderTarget(target);
  }
}
