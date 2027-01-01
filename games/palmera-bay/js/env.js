// Sky, sun and moon, day and night, haze, stars and the sea.
import * as THREE from '../lib/three.min.js';
import { skyline } from './gloss.js';
import { Sky } from '../lib/three.min.js';
import * as T from './textures.js';
import { clamp, lerp, smoothstep } from './util.js';
import { WATERLINE, WATER_Y } from './city.js';

// by sun elevation (degrees): sun colour, sun strength, sky light, ground light, fill strength, haze colour, haze density, exposure
const KEYS = [
  [-20, '#9fb6ff', 0.0, '#2c3766', '#15121c', 1.0, '#141a33', 0.0019, 1.25],
  [-6, '#ff9a6b', 0.0, '#4f4f82', '#241d24', 1.0, '#32304f', 0.0019, 1.1],
  [-1, '#ff6a2a', 0.5, '#8a7398', '#4a3a36', 0.9, '#c27a72', 0.0018, 0.9],
  [4, '#ff9858', 2.8, '#a3a5c8', '#6a5444', 0.85, '#e3a586', 0.0016, 0.72],
  [11, '#ffcf9c', 4.4, '#aec2df', '#7a6a58', 0.62, '#d6cbc2', 0.0014, 0.58],
  [28, '#fff0dc', 5.8, '#b4cdea', '#86786a', 0.5, '#bccfe0', 0.0012, 0.5],
  [75, '#fff8ee', 6.6, '#bcd5f0', '#8a7f72', 0.5, '#b9cfe4', 0.0011, 0.48],
];
const cA = new THREE.Color(), cB = new THREE.Color();

function keyAt(e) {
  let k = 0;
  while (k < KEYS.length - 2 && KEYS[k + 1][0] < e) k++;
  const a = KEYS[k], b = KEYS[k + 1];
  const t = clamp((e - a[0]) / (b[0] - a[0]), 0, 1);
  const col = (i) => new THREE.Color(a[i]).lerp(cB.set(b[i]), t);
  return { sun: col(1), sunI: lerp(a[2], b[2], t), sky: col(3), ground: col(4), hemiI: lerp(a[5], b[5], t), fog: col(6), fogD: lerp(a[7], b[7], t), exp: lerp(a[8], b[8], t) };
}

const domeVS = `varying vec3 vDir;
void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p; gl_Position.z = gl_Position.w; }`;
const domeFS = `varying vec3 vDir; uniform float uNight; uniform float uTime; uniform vec3 uMoon;
float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(vec3(0.11, 0.08, 0.2), vec3(0.008, 0.014, 0.045), pow(h, 0.42));
  // glow of the city to the west
  col += vec3(0.12, 0.06, 0.1) * pow(1.0 - h, 6.0) * smoothstep(0.2, -0.9, d.x);
  vec3 q = d * 260.0; vec3 c = floor(q); float s = hash(c);
  float star = step(0.9965, s) * smoothstep(0.42, 0.0, length(fract(q) - 0.5)) * smoothstep(0.05, 0.35, h);
  star *= 0.6 + 0.4 * sin(uTime * (2.0 + s * 5.0) + s * 60.0);
  col += vec3(star) * 2.2;
  float m = dot(d, normalize(uMoon));
  col += vec3(1.0, 0.97, 0.9) * smoothstep(0.99955, 0.99975, m) * 3.0 + vec3(0.25, 0.3, 0.45) * pow(max(m, 0.0), 300.0) * 0.4;
  gl_FragColor = vec4(col * uNight, 1.0);
}`;

export class Env {
  constructor(renderer, scene, q) {
    this.renderer = renderer;
    this.scene = scene;
    this.q = q;
    this.hour = 17.6;
    this.speed = 1; // game minutes per real second
    this.waterT = { value: 0 };
    this.sunDir = new THREE.Vector3();
    this.moonDir = new THREE.Vector3();
    this.night = 0;
    this.elev = 0;

    const sky = (this.sky = new Sky());
    sky.scale.setScalar(9000);
    const u = sky.material.uniforms;
    u.turbidity.value = 3.2;
    u.rayleigh.value = 2.0;
    u.mieCoefficient.value = 0.0035;
    u.mieDirectionalG.value = 0.82;
    u.cloudCoverage.value = 0.32;
    u.cloudDensity.value = 0.55;
    u.cloudElevation.value = 0.55;
    scene.add(sky);
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(8000, 32, 16),
      new THREE.ShaderMaterial({
        vertexShader: domeVS, fragmentShader: domeFS, side: THREE.BackSide, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, fog: false,
        uniforms: { uNight: { value: 0 }, uTime: { value: 0 }, uMoon: { value: new THREE.Vector3(0, 1, 0) } },
      }),
    );
    this.dome.renderOrder = -1;
    scene.add(this.dome);

    // environment map scene (sky only) for reflections
    this.envScene = new THREE.Scene();
    const sky2 = new Sky();
    sky2.material.uniforms = u;
    sky2.scale.setScalar(900);
    this.envScene.add(sky2);
    const dome2 = new THREE.Mesh(new THREE.SphereGeometry(800, 16, 8), this.dome.material);
    this.envScene.add(dome2);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
    this.lastEnvElev = 999;
    this.reflective = new Set();
    this.shiny = new Set(); // what gets a street in its reflections, not only the sky (gloss.js)
    this.street = null;

    const sun = (this.sun = new THREE.DirectionalLight(0xffffff, 3));
    sun.castShadow = q.shadows;
    sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    const R = q.shadowRange;
    Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 1200 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.045;
    scene.add(sun, sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd5f0, 0x8a7f72, 1);
    scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xbcd0e0, 0.0013);
    this.makeSea();
  }

  makeSea() {
    const xs = [WATERLINE - 7, WATERLINE - 3, WATERLINE, WATERLINE + 3, WATERLINE + 8, WATERLINE + 16, WATERLINE + 30, WATERLINE + 55, WATERLINE + 90, 520, 700, 1000, 1600, 2600, 4200];
    const zs = [-4200, -3000, -2000, -1400, -1000, -600];
    for (let z = -400; z <= 400; z += 40) zs.push(z);
    zs.push(600, 1000, 1400, 2000, 3000, 4200);
    const pos = [], uv = [], col = [], idx = [];
    const shallow = new THREE.Color('#3fcfc4'), mid = new THREE.Color('#1a8fae'), deep = new THREE.Color('#0b3f66');
    const c = new THREE.Color();
    for (let j = 0; j < zs.length; j++)
      for (let i = 0; i < xs.length; i++) {
        const x = xs[i], z = zs[j];
        pos.push(x, WATER_Y, z);
        uv.push(x / 34, z / 34);
        const t = smoothstep(WATERLINE - 4, WATERLINE + 40, x), t2 = smoothstep(WATERLINE + 30, 700, x);
        c.copy(shallow).lerp(mid, t).lerp(deep, t2);
        const a = lerp(0.25, 0.95, smoothstep(WATERLINE - 6, WATERLINE + 45, x));
        col.push(c.r, c.g, c.b, a);
      }
    const nx = xs.length;
    for (let j = 0; j < zs.length - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + nx;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, transparent: true, roughness: 0.06, metalness: 0.0, normalMap: T.waterNormal(), normalScale: new THREE.Vector2(0.4, 0.4), envMapIntensity: 0.9, depthWrite: false,
    });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = this.waterT;
      sh.fragmentShader = 'uniform float uT;\n' + sh.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 mapN = texture2D( normalMap, vNormalMapUv + vec2( uT * 0.011, uT * 0.0063 ) ).xyz * 2.0 - 1.0;
          vec3 mapN2 = texture2D( normalMap, vNormalMapUv * 2.7 + vec2( -uT * 0.019, uT * 0.014 ) ).xyz * 2.0 - 1.0;
          mapN = normalize( vec3( mapN.xy + mapN2.xy * 0.7, mapN.z * mapN2.z ) );
          mapN.xy *= normalScale;
          normal = normalize( tbn * mapN );
        #endif`,
      );
    };
    const sea = new THREE.Mesh(g, mat);
    sea.receiveShadow = true;
    sea.renderOrder = 1;
    this.scene.add(sea);
    this.sea = sea;
    this.reflective.add(mat);
    // foam where the waves wash onto the sand
    const ft = T.foam();
    ft.wrapS = THREE.RepeatWrapping;
    ft.repeat.set(55, 1);
    this.foams = [];
    for (let k = 0; k < 2; k++) {
      const fm = new THREE.MeshStandardMaterial({ map: ft, transparent: true, depthWrite: false, roughness: 0.9, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
      // 5200 m along the shore (z), 9 m across it (x)
      const f = new THREE.Mesh(new THREE.PlaneGeometry(5200, 9), fm);
      f.rotation.x = -Math.PI / 2;
      f.rotation.z = -Math.PI / 2;
      f.position.set(WATERLINE - 1, WATER_Y + 0.03, 0);
      f.renderOrder = 2;
      this.scene.add(f);
      this.foams.push(f);
    }
  }

  setHour(h) {
    this.hour = ((h % 24) + 24) % 24;
    this.lastEnvElev = 999;
  }

  update(dt, focus) {
    this.hour = (this.hour + (dt * this.speed) / 60) % 24;
    this.waterT.value += dt;
    this.dome.material.uniforms.uTime.value += dt;
    this.sky.material.uniforms.time.value += dt;
    // sun path: rises over the sea in the east (+x), sets behind the city in the west
    const dayT = (this.hour - 6) / 12;
    const elev = Math.sin(dayT * Math.PI) * 72;
    const az = dayT * Math.PI;
    const er = (elev * Math.PI) / 180;
    this.sunDir.set(Math.cos(az) * Math.cos(er), Math.sin(er), Math.sin(az) * Math.cos(er) * 0.55 + 0.25).normalize();
    this.elev = elev;
    // the moon is up at night
    const mT = (this.hour - 18 + 24) % 24 / 12;
    const mEl = Math.sin(clamp(mT, 0, 1) * Math.PI) * 55 + 8;
    this.moonDir.set(Math.cos(mT * Math.PI) * Math.cos((mEl * Math.PI) / 180), Math.sin((mEl * Math.PI) / 180), -0.35).normalize();
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir).multiplyScalar(450000);
    u.showSunDisc.value = elev > -2 ? 1 : 0;
    const K = keyAt(elev);
    this.night = 1 - smoothstep(-3, 7, elev);
    this.dome.material.uniforms.uNight.value = 1 - smoothstep(-9, 1, elev);
    this.dome.material.uniforms.uMoon.value.copy(this.moonDir);
    const moonUp = 1 - smoothstep(-6, -2, elev);
    const sun = this.sun;
    if (moonUp > 0.5) {
      sun.color.set('#a9bfff');
      sun.intensity = 0.55 * moonUp;
      this.lightDir = this.moonDir;
    } else {
      sun.color.copy(K.sun);
      sun.intensity = K.sunI;
      this.lightDir = this.sunDir;
    }
    this.hemi.color.copy(K.sky);
    this.hemi.groundColor.copy(K.ground);
    this.hemi.intensity = K.hemiI;
    this.scene.fog.color.copy(K.fog);
    this.scene.fog.density = K.fogD;
    this.renderer.toneMappingExposure = K.exp;
    this.exposure = K.exp;

    // shadow camera follows the player, snapped to shadow texels so edges do not crawl
    const d = this.lightDir;
    const R = this.q.shadowRange;
    const texel = (2 * R) / this.q.shadowSize;
    const fwd = d.clone().negate();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd);
    const px = Math.round(focus.dot(right) / texel) * texel, py = Math.round(focus.dot(up) / texel) * texel, pz = focus.dot(fwd);
    const target = right.multiplyScalar(px).add(up.multiplyScalar(py)).add(fwd.clone().multiplyScalar(pz));
    sun.target.position.copy(target);
    sun.position.copy(target).addScaledVector(d, 500);
    sun.target.updateMatrixWorld();

    // refresh the reflections now and then
    if (Math.abs(elev - this.lastEnvElev) > 1.6) {
      this.lastEnvElev = elev;
      const old = this.envRT;
      // without the sun disc: its huge brightness would wash out every reflection
      const disc = u.showSunDisc.value;
      u.showSunDisc.value = 0;
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 1, 2000);
      u.showSunDisc.value = disc;
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = lerp(0.1, 0.26, smoothstep(-6, 10, elev));
      // glass, car paint and water get real reflections
      for (const m of this.reflective) {
        m.envMap = this.envRT.texture;
        m.needsUpdate = !m._hadEnv;
        m._hadEnv = true;
      }
      if (old) old.dispose();
      // car paint and guns reflect a street as well: the real one (main.js), or until there is one a painted one
      if (this.live) this.live.stale();
      if (this.shiny.size && !(this.live && this.live.on)) {
        if (!this.street) this.street = skyline();
        this.street.userData.light(K, this.night);
        this.envScene.add(this.street);
        u.showSunDisc.value = 0;
        const was = this.streetRT;
        this.streetRT = this.pmrem.fromScene(this.envScene, 0, 0.3, 2000);
        u.showSunDisc.value = disc;
        this.envScene.remove(this.street);
        for (const m of this.shiny) {
          if (!m.envMap) m.needsUpdate = true;
          m.envMap = this.streetRT.texture;
        }
        if (was) was.dispose();
      }
    }
    // waves washing in and out
    const t = this.waterT.value;
    this.foams.forEach((f, k) => {
      const ph = t * 0.55 + k * Math.PI;
      f.position.x = WATERLINE - 1.5 + Math.sin(ph) * 2.2;
      f.material.opacity = (0.35 + 0.45 * (0.5 + 0.5 * Math.cos(ph))) * lerp(1, 0.35, this.night);
      f.material.map.offset.y = Math.sin(ph) * 0.05;
    });
    this.wave = 0.5 + 0.5 * Math.cos(t * 0.55);
  }
}
