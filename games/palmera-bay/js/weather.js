// Weather: sunshine, a cloudy sky, rain showers and thunderstorms. On "Auto" it changes by itself every few
// minutes (mostly sunny – this is Palmera Bay). Clouds dim the sun and grey the sky and the haze; rain falls
// as streaks around the camera (one draw call: the drops move in the vertex shader), the streets get wet,
// darker and shiny, and in a storm lightning flashes over the city and thunder rolls in after it.
import * as THREE from '../lib/three.min.js';
import { clamp, lerp, damp } from './util.js';

// o: how overcast, rain: how hard it rains, storm: lightning and wind
const KINDS = {
  clear: { o: 0, rain: 0, storm: 0 },
  cloudy: { o: 0.55, rain: 0, storm: 0 },
  rain: { o: 0.85, rain: 0.7, storm: 0 },
  storm: { o: 1, rain: 1, storm: 1 },
};
const AUTO = [['clear', 0.55], ['cloudy', 0.22], ['rain', 0.15], ['storm', 0.08]];
const BOX = [40, 24, 40]; // the box of rain around the camera (m)

const rainVS = /* glsl */ `
uniform float uTime, uAmount;
uniform vec3 uCam;
uniform vec2 uWind;
attribute float aEnd;
varying float vA;
const vec3 BOX = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
void main() {
	float r = fract( position.x * 91.7 + position.z * 37.3 + position.y * 11.1 );
	float speed = 11.0 + r * 4.0;
	vec3 p = position * BOX;
	p.y -= uTime * speed;
	p.xz += uWind * uTime;
	vec3 o = uCam - BOX * 0.5;
	p = mod( p - o, BOX ) + o;
	// a streak along the way it falls
	vec3 vel = vec3( uWind.x, -speed, uWind.y );
	p += aEnd * vel * 0.055;
	float keep = step( r, uAmount );
	// thinner far away, none right in front of the lens
	float d = length( p - uCam );
	vA = keep * ( 1.0 - aEnd * 0.7 ) * smoothstep( 0.6, 2.5, d ) * ( 1.0 - smoothstep( 14.0, 20.0, d ) );
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
	if ( keep < 0.5 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}`;
const rainFS = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying float vA;
void main() {
	gl_FragColor = vec4( uColor, vA * uAlpha );
}`;

export class Weather {
  constructor(scene, env, city, q) {
    Object.assign(this, { scene, env, city, q });
    this.mode = 'auto'; // 'auto' or one of KINDS
    this.kind = 'clear';
    this.o = 0;
    this.rain = 0;
    this.storm = 0;
    this.wet = 0;
    this.t = 0;
    this.nextT = 200 + Math.random() * 200;
    this.flash = 0;
    this.flashT = 6;
    this.boltQ = [];
    this.lastEnvO = 0;
    this.onChange = this.onThunder = null;
    this.wind = new THREE.Vector2(1.2, 0.5);
    this.makeRain();
    this.makeOvercast();
    // the surfaces that get damp all over (the water itself lies in puddles.js): [material, roughness when wet, how much darker]
    const M = city.mats;
    this.wetMats = [[M.asphalt, 0.58, 0.74], [M.sidewalk, 0.62, 0.82], [M.marking, 0.6, 0.86], [M.roof, 0.45, 0.75], [M.land, 0.75, 0.85]]
      .filter(([m]) => m)
      .map(([m, r, k]) => ({ m, r, k, r0: m.roughness, c0: m.color.clone(), e0: m.envMapIntensity }));
    this.flashEl = document.getElementById('flash');
  }

  makeRain() {
    const n = this.q.low ? 2200 : 4000;
    const pos = new Float32Array(n * 6), end = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = Math.random(), y = Math.random(), z = Math.random();
      pos.set([x, y, z, x, y, z], i * 6);
      end[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.u = {
      uTime: { value: 0 }, uAmount: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector2() },
      uColor: { value: new THREE.Color(0.75, 0.8, 0.88) }, uAlpha: { value: 0.3 },
    };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: rainVS, fragmentShader: rainFS, transparent: true, depthWrite: false, fog: false });
    this.drops = new THREE.LineSegments(g, m);
    this.drops.frustumCulled = false;
    this.drops.renderOrder = 5;
    this.drops.visible = false;
    this.scene.add(this.drops);
  }

  // a grey layer over the sky (and over the sky the reflections are made from), as thick as it is overcast
  makeOvercast() {
    this.ou = { uColor: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uA: { value: 0 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.ou, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p; gl_Position.z = gl_Position.w; }',
      fragmentShader: `varying vec3 vDir; uniform vec3 uColor, uTop; uniform float uA;
        void main(){ vec3 d = normalize(vDir); float h = clamp(d.y, 0.0, 1.0);
          gl_FragColor = vec4(mix(uColor, uTop, smoothstep(0.0, 0.5, h)), uA * smoothstep(-0.25, 0.02, d.y)); }`,
    });
    this.cover = new THREE.Mesh(new THREE.SphereGeometry(7500, 24, 12), m);
    this.cover.renderOrder = -0.5;
    this.cover.frustumCulled = false;
    this.cover.visible = false;
    this.scene.add(this.cover);
    const c2 = new THREE.Mesh(new THREE.SphereGeometry(850, 16, 8), m);
    this.env.envScene.add(c2);
    this.cover2 = c2;
  }

  // the weather menu: 'auto', 'clear', 'cloudy', 'rain' or 'storm'
  setMode(mode) {
    this.mode = KINDS[mode] ? mode : 'auto';
    if (this.mode !== 'auto') this.set(this.mode);
    else this.nextT = Math.min(this.nextT, 120);
  }
  set(kind, now = false) {
    if (!KINDS[kind] || kind === this.kind) return;
    const was = this.kind;
    this.kind = kind;
    if (now) {
      const K = KINDS[kind];
      this.o = K.o;
      this.rain = K.rain;
      this.storm = K.storm;
      this.wet = K.rain > 0 ? 1 : 0;
    }
    if (this.onChange) this.onChange(kind, was);
  }
  pick() {
    let x = Math.random();
    for (const [k, w] of AUTO) {
      x -= w;
      if (x <= 0) return k;
    }
    return 'clear';
  }

  // every frame, after env.update(): what the weather does to the light, the sky, the haze and the streets
  update(dt, { camera, indoors, night }) {
    this.t += dt;
    if (this.mode === 'auto') {
      this.nextT -= dt;
      if (this.nextT <= 0) {
        // a shower does not last as long as a sunny spell
        const k = this.pick();
        this.nextT = (k === 'clear' ? 300 : k === 'cloudy' ? 200 : 140) + Math.random() * 180;
        this.set(k);
      }
    }
    const K = KINDS[this.kind];
    // the clouds come first, then the rain; the rain stops before the sky clears up
    this.o = damp(this.o, K.o, 0.09, dt);
    const rainTo = this.o > K.o - 0.2 || K.rain === 0 ? K.rain : 0;
    this.rain = damp(this.rain, rainTo, 0.25, dt);
    this.storm = damp(this.storm, K.storm, 0.2, dt);
    if (this.rain < 0.002 && rainTo === 0) this.rain = 0;
    this.wet = this.rain > 0.15 ? Math.min(1, this.wet + dt / 25) : Math.max(0, this.wet - dt / 100);
    const o = this.o, env = this.env;

    // light, haze and sky
    // (under a thick grey sky there are no sharp shadows: nearly all the light comes from the clouds)
    const cover = o * o * (3 - 2 * o);
    env.sun.intensity *= 1 - 0.95 * clamp((o - 0.15) / 0.75, 0, 1) ** 1.3;
    // (at night the clouds glow with the light of the city)
    env.hemi.intensity *= 1 + 0.45 * cover - 0.12 * this.rain * (1 - night) + 0.6 * cover * night;
    if (night > 0) env.hemi.color.lerp(_c.setRGB(0.55, 0.42, 0.36), cover * night * 0.5);
    const grey = (c, k) => {
      const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
      c.lerp(_c.setRGB(l * 0.95, l, l * 1.04), k);
    };
    grey(env.hemi.color, o * 0.7);
    grey(env.scene.fog.color, o * 0.8);
    env.scene.fog.color.multiplyScalar(1 - 0.22 * o - 0.12 * this.rain);
    env.scene.fog.density *= 1 + 1.6 * o + 1.4 * this.rain;
    env.renderer.toneMappingExposure *= 1 + 0.12 * o * (1 - night);
    const su = env.sky.material.uniforms;
    su.cloudCoverage.value = lerp(0.32, 0.97, o);
    su.cloudDensity.value = lerp(0.55, 1, o);
    su.turbidity.value = lerp(3.2, 10, o);
    su.rayleigh.value = lerp(2, 0.8, o);
    env.dome.material.uniforms.uNight.value *= 1 - 0.9 * o; // no stars through the clouds
    // the grey sky: the colour of the haze at the horizon, a little darker overhead
    const fc = env.scene.fog.color;
    if (night > 0) fc.lerp(_c.setRGB(0.16, 0.11, 0.09), cover * night * 0.6);
    this.ou.uColor.value.copy(fc);
    this.ou.uTop.value.copy(fc).multiplyScalar(0.78 - 0.12 * this.storm);
    this.ou.uA.value = clamp((o - 0.3) / 0.6, 0, 1) * 0.94;
    this.cover.visible = this.cover2.visible = this.ou.uA.value > 0.005;
    this.cover.position.copy(camera.position);
    if (Math.abs(o - this.lastEnvO) > 0.12 || (o === 0 && this.lastEnvO > 0)) {
      this.lastEnvO = o;
      env.lastEnvElev = 999; // new reflections of the new sky
    }

    // wet streets: darker and shiny
    for (const w of this.wetMats) {
      w.m.roughness = lerp(w.r0, w.r, this.wet);
      w.m.color.copy(w.c0).multiplyScalar(lerp(1, w.k, this.wet));
      w.m.envMapIntensity = w.e0 * (1 + this.wet * 0.8);
    }

    // the rain around the camera
    const show = this.rain > 0.01 && !indoors;
    this.drops.visible = show;
    if (show) {
      const u = this.u;
      u.uTime.value = this.t % 600;
      u.uAmount.value = this.rain;
      u.uCam.value.copy(camera.position);
      u.uWind.value.copy(this.wind).multiplyScalar(1 + this.storm * 2.5);
      u.uAlpha.value = lerp(0.62, 0.32, night) + this.flash * 0.4;
    }

    // lightning
    if (this.storm > 0.5) {
      this.flashT -= dt;
      if (this.flashT <= 0) {
        this.flashT = 5 + Math.random() * 13;
        const dist = Math.random();
        const n = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) this.boltQ.push({ t: i * (0.08 + Math.random() * 0.12), k: (1 - dist * 0.6) * (i ? 0.6 : 1) });
        this.boltQ.push({ t: 0.25 + dist * 2.8, thunder: dist });
      }
    }
    let fl = 0;
    for (let i = this.boltQ.length - 1; i >= 0; i--) {
      const b = this.boltQ[i];
      b.t -= dt;
      if (b.t > 0) continue;
      if (b.thunder !== undefined) {
        if (this.onThunder && !indoors) this.onThunder(b.thunder);
        if (this.onThunder && indoors) this.onThunder(b.thunder + 0.4);
        this.boltQ.splice(i, 1);
        continue;
      }
      if (b.t > -0.12) fl = Math.max(fl, b.k * (1 + b.t / 0.12));
      else this.boltQ.splice(i, 1);
    }
    this.flash = fl;
    if (fl > 0) {
      env.hemi.intensity += fl * 2.5;
      env.renderer.toneMappingExposure *= 1 + fl * 0.6;
    }
    if (this.flashEl) {
      const a = indoors ? fl * 0.12 : fl * 0.32;
      if (a !== this._fa) {
        this._fa = a;
        this.flashEl.style.opacity = a.toFixed(3);
      }
    }
  }
}
const _c = new THREE.Color();
