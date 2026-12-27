// Street races: drive a car into a 🏁 start beam and stop. After a 3-2-1 countdown you race through
// glowing checkpoints at the crossings against the clock. Gold, silver and bronze times pay cash and
// your best times are kept.
import * as THREE from '../lib/three.min.js';
import { roadX, roadZ, gridZ, NX, NZ, groundHeight } from './city.js';
import { cityKey } from './places.js';
import { clamp } from './util.js';

// a: the crossing you start from, b: the first checkpoint (the start beam is half way between them).
// The rows are as they were when the town was 8 blocks from north to south (the street at z = 0 was
// row 4). The town has grown to the north since, so ROW moves them onto the grid as it is now.
const ROW = Math.round(gridZ(0)) - 4;
const RACES = [
  { name: 'Palm Sprint', a: [2, 2], b: [3, 2], steps: 10, seed: 11 },
  { name: 'Harbor Dash', a: [6, 1], b: [6, 2], steps: 12, seed: 5 },
  { name: 'Sunset Loop', a: [1, 6], b: [2, 6], steps: 11, seed: 23 },
  { name: 'Neon Mile', a: [7, 6], b: [7, 5], steps: 14, seed: 42 },
].map((R) => ({ ...R, a: [R.a[0], R.a[1] + ROW], b: [R.b[0], R.b[1] + ROW] }));
const MEDALS = [
  { icon: '🥇', name: 'Gold', pay: 1 },
  { icon: '🥈', name: 'Silver', pay: 0.6 },
  { icon: '🥉', name: 'Bronze', pay: 0.3 },
];
const START_R = 7, CP_R = 10.5, COUNT = 3;
const KEY = cityKey('palmera:races');

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// a random drive through the street grid that never comes back to a crossing (the same every time)
function makeRoute(R) {
  const rnd = rng(R.seed);
  // (inside the rows the town had then, so every race keeps its route)
  const ok = (x, z) => x >= 0 && x <= NX && z >= ROW && z <= Math.min(NZ, ROW + 8);
  for (let tries = 0; tries < 80; tries++) {
    const pts = [R.b];
    const seen = new Set([R.a.join(), R.b.join()]);
    let d = [Math.sign(R.b[0] - R.a[0]), Math.sign(R.b[1] - R.a[1])];
    let turns = 0;
    while (pts.length < R.steps) {
      const cur = pts[pts.length - 1];
      const opts = [d, [-d[1], d[0]], [d[1], -d[0]]].filter(([dx, dz]) => ok(cur[0] + dx, cur[1] + dz) && !seen.has(cur[0] + dx + ',' + (cur[1] + dz)));
      if (!opts.length) break;
      // mostly straight on, sometimes a turn (never two turns at the very start)
      const nd = opts.includes(d) && rnd() < 0.45 ? d : opts[Math.floor(rnd() * opts.length)];
      if (nd !== d) turns++;
      d = nd;
      const nx = cur[0] + d[0], nz = cur[1] + d[1];
      seen.add(nx + ',' + nz);
      pts.push([nx, nz]);
    }
    if (pts.length === R.steps) return { pts, turns };
  }
  return null;
}

// a column of light: bright at the street and at its edges, fading up into the sky, with soft bands
// rising through it (the race beams, and the story's markers)
let beamGeo = null, ringGeo = null;
const BEAM_VERT = `
  varying vec2 vUv;
  varying float vEdge;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vEdge = 1.0 - abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }`;
const BEAM_FRAG = `
  uniform vec3 color;
  uniform float opacity;
  uniform float time;
  varying vec2 vUv;
  varying float vEdge;
  void main() {
    float up = 1.0 - vUv.y;
    float a = pow(up, 1.6) * (0.34 + 0.66 * vEdge * vEdge);
    a += up * 0.16 * smoothstep(0.6, 1.0, sin(vUv.y * 60.0 - time * 5.0));
    a *= smoothstep(0.0, 0.02, vUv.y + 0.001) * opacity;
    gl_FragColor = vec4(color * (1.0 + up * 0.6), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
export function makeBeam(scene, color, r, h) {
  if (!beamGeo) {
    beamGeo = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true).translate(0, 0.5, 0);
    ringGeo = new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2);
  }
  const mat = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, opacity: { value: 0.8 }, time: { value: 0 } },
    vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, mat);
  beam.scale.set(r, h, r);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
  ring.scale.set(r, 1, r);
  ring.position.y = 0.12;
  beam.renderOrder = ring.renderOrder = 2;
  const o = new THREE.Group();
  o.add(beam, ring);
  o.visible = false;
  o.userData = { beam, ring, base: 0.8 };
  scene.add(o);
  return o;
}
// the beams breathe a little
export function pulseBeam(o, time) {
  const u = o.userData.beam.material.uniforms;
  u.opacity.value = o.userData.base * (0.85 + Math.sin(time * 4) * 0.15);
  u.time.value = time;
}

function fmt(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

export class Races {
  constructor(scene, ctx) {
    this.ctx = ctx; // { ui, sound, arsenal }
    this.state = 'idle'; // idle | count | race
    this.best = {};
    try {
      this.best = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    } catch (e) {}
    this.list = [];
    for (const R of RACES) {
      const r = makeRoute(R);
      if (!r) continue;
      const ax = roadX(R.a[0]), az = roadZ(R.a[1]), bx = roadX(R.b[0]), bz = roadZ(R.b[1]);
      const dx = Math.sign(bx - ax), dz = Math.sign(bz - az);
      // in the right-hand lane, half way along the block
      const sx = (ax + bx) / 2 - dz * 1.75, sz = (az + bz) / 2 + dx * 1.75;
      const cps = r.pts.map(([i, j]) => ({ x: roadX(i), z: roadZ(j) }));
      let len = Math.hypot(cps[0].x - sx, cps[0].z - sz);
      for (let k = 1; k < cps.length; k++) len += Math.hypot(cps[k].x - cps[k - 1].x, cps[k].z - cps[k - 1].z);
      // the medal times: gold needs good, fast driving; bronze is for everyone who keeps going
      const gold = Math.round(len / 19 + r.turns * 1.5);
      this.list.push({
        name: R.name, x: sx, z: sz, h: Math.atan2(dx, dz), cps, len, turns: r.turns,
        times: [gold, Math.round(gold * 1.3), Math.round(gold * 1.7)],
        pay: Math.round(len * 0.45 / 10) * 10,
      });
    }
    // the Grand Prix on the race track: against five other cars
    if (ctx.speedway) this.list.push(ctx.speedway.race());
    this.build(scene);
    this.el = document.getElementById('race');
    this.big = document.getElementById('raceBig');
    this.prompt = null;
    this.away = new Set(); // starts you must drive out of before they work again
  }

  build(scene) {
    this.mats = [];
    const mk = (color, r, h) => {
      const o = makeBeam(scene, color, r, h);
      this.mats.push(o.userData.beam.material);
      return o;
    };
    this.starts = this.list.map((r) => {
      const o = mk(0xff3d8b, START_R - 1, 34);
      o.position.set(r.x, groundHeight(r.x, r.z), r.z);
      return o;
    });
    this.cur = mk(0xffc21a, CP_R - 2.5, 60);
    this.cur.userData.base = 1;
    this.next = mk(0x7fe8ff, CP_R - 4, 26);
    this.next.userData.base = 0.45;
    this.fin = mk(0x6dff8a, CP_R - 2, 80);
  }

  get racing() {
    return this.state !== 'idle';
  }

  saveBest() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.best));
    } catch (e) {}
  }

  // where the beams go while you race
  place(o, cp) {
    if (!cp) {
      o.visible = false;
      return;
    }
    o.visible = true;
    o.position.set(cp.x, groundHeight(cp.x, cp.z), cp.z);
  }
  showRoute() {
    const r = this.race, k = this.k, last = r.cps.length - 1;
    this.place(this.cur, k < last ? r.cps[k] : null);
    this.place(this.fin, r.cps[last]);
    this.place(this.next, k + 1 < last ? r.cps[k + 1] : null);
  }

  begin(i, car) {
    this.race = this.list[i];
    this.ri = i;
    this.state = 'count';
    this.t = COUNT;
    this.k = 0;
    this.lastBeep = COUNT + 1;
    this.hold = { x: car.x, z: car.z };
    if (this.race.gp) {
      this.hold = { x: this.race.x, z: this.race.z };
      this.race.gp.line(this.hold);
    }
    for (const o of this.starts) o.visible = false;
    this.showRoute();
    const b = this.best[this.race.name];
    this.ctx.ui.toast(`🏁 ${this.race.name} · ${this.race.laps ? this.race.laps + ' laps · 5 rivals · first past the line wins' : this.race.cps.length + ' checkpoints · 🥇 ' + fmt(this.race.times[0])}${b ? ' · your best ' + fmt(b) : ''}`, 3.2);
  }

  end(msg, t = 3) {
    if (msg) this.ctx.ui.toast(msg, t);
    if (this.race) this.away.add(this.ri);
    if (this.race && this.race.gp) this.race.gp.home();
    this.state = 'idle';
    this.race = null;
    this.cur.visible = this.next.visible = this.fin.visible = false;
    this.hud(null);
  }

  // a race was won: medal, money and maybe a new record
  finish() {
    const r = this.race, t = this.t;
    const m = r.gp ? this.pos.place - 1 : r.times.findIndex((x) => t <= x); // (the Grand Prix: the place you came in)
    const medal = MEDALS[m];
    const pay = medal ? Math.round((r.pay * medal.pay) / 10) * 10 : 40;
    const best = this.best[r.name];
    const record = !best || t < best;
    if (record) {
      this.best[r.name] = Math.round(t * 10) / 10;
      this.saveBest();
    }
    const { arsenal, sound, ui } = this.ctx;
    arsenal.addCash(pay);
    arsenal.save();
    sound.cash();
    this.bigText(medal ? medal.icon : '🏁', 'fin');
    const head = r.gp ? `${medal ? medal.icon : '🏁'} You came ${['1st', '2nd', '3rd'][m] || m + 1 + 'th'} of ${this.pos.of}! ` : medal ? `${medal.icon} ${medal.name}! ` : 'Finished! ';
    this.end(`${head}${fmt(t)}${record && best ? ' – new record!' : ''} · You won $${pay}${medal || r.gp ? '' : ' (🥉 ' + fmt(r.times[2]) + ')'}`, 4.5);
  }

  bigText(text, cls = '') {
    const el = this.big;
    if (!el) return;
    el.textContent = text;
    el.className = '';
    void el.offsetWidth;
    el.className = 'pop ' + cls;
    el.hidden = false;
    this.bigT = 1.1;
  }

  hud(info) {
    const el = this.el;
    if (!el) return;
    if (!!info !== this._on) {
      this._on = !!info;
      document.body.classList.toggle('racing', !!info);
    }
    if (!info) {
      el.hidden = true;
      this._html = null;
      return;
    }
    el.hidden = false;
    const html = `<b>${info.name}</b><span class="cp">${info.cp}</span><span class="t">${info.time}</span><span class="m">${info.goal}</span>`;
    if (html !== this._html) {
      this._html = html;
      el.innerHTML = html + '<i class="arr">▲</i>';
      this.arr = el.querySelector('.arr');
    }
  }

  // which start beam you are in (or -1)
  startAt(x, z) {
    for (let i = 0; i < this.list.length; i++) if (Math.hypot(x - this.list[i].x, z - this.list[i].z) < START_R) return i;
    return -1;
  }

  update(dt, { car, camera, live, time = 0 }) {
    const { sound } = this.ctx;
    this.prompt = null;
    if (this.bigT > 0) {
      this.bigT -= dt;
      if (this.bigT <= 0 && this.big) this.big.hidden = true;
    }
    // the beams breathe a little
    const pulse = 0.85 + Math.sin(time * 4) * 0.15;
    for (const o of [this.cur, this.next, this.fin, ...this.starts]) {
      if (!o.visible) continue;
      const u = o.userData.beam.material.uniforms;
      u.opacity.value = o.userData.base * pulse;
      u.time.value = time;
    }

    if (this.state === 'idle') {
      for (const o of this.starts) o.visible = true;
      if (!car || !live) return;
      for (const i of this.away) if (Math.hypot(car.x - this.list[i].x, car.z - this.list[i].z) > START_R + 6) this.away.delete(i);
      const i = this.startAt(car.x, car.z);
      if (i < 0 || this.away.has(i)) return;
      const r = this.list[i];
      if (Math.abs(car.v) > 3) {
        this.prompt = `🏁 ${r.name} – stop here to race`;
        return;
      }
      this.begin(i, car);
      return;
    }

    const r = this.race;
    if (!car || !live) {
      this.end(live ? 'Race over – you left the car.' : null);
      return;
    }
    if (this.state === 'count') {
      // hold the car on the line and point it at the first checkpoint
      car.x = this.hold.x;
      car.z = this.hold.z;
      car.v = 0;
      const want = Math.atan2(r.cps[0].x - car.x, r.cps[0].z - car.z);
      let dh = want - car.h;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      car.h += dh * clamp(dt * 4, 0, 1);
      this.t -= dt;
      const n = Math.ceil(this.t);
      if (n < this.lastBeep && n > 0) {
        this.lastBeep = n;
        sound.beep(false);
        this.bigText(String(n));
      }
      if (this.t <= 0) {
        this.state = 'race';
        this.t = 0;
        sound.beep(true);
        this.bigText('GO!', 'go');
      }
      this.hud({ name: r.name, cp: r.laps ? `Lap 1/${r.laps}` : `0/${r.cps.length}`, time: fmt(0), goal: r.gp ? 'P6/6' : '🥇 ' + fmt(r.times[0]) });
      return;
    }

    // racing
    this.t += dt;
    if (r.gp) this.pos = r.gp.drive(dt, car);
    const cp = r.cps[this.k];
    if (Math.hypot(car.x - cp.x, car.z - cp.z) < (r.gp ? CP_R + 4 : CP_R)) {
      this.k++;
      if (this.k >= r.cps.length) {
        this.finish();
        return;
      }
      if (r.laps && this.k % r.per === 0) {
        const lap = this.k / r.per + 1;
        sound.beep(true);
        this.bigText(lap === r.laps ? 'LAST LAP' : 'LAP ' + lap, 'go');
      } else sound.ding();
      this.showRoute();
    }
    if (this.t > r.times[2] * 2.2) {
      sound.nope();
      this.end('⏱️ Out of time! Try again – the 🏁 is still there.', 3.5);
      return;
    }
    // the medal you are still on course for
    const m = r.times.findIndex((x) => this.t <= x);
    this.hud({ name: r.name, cp: r.laps ? `Lap ${Math.floor(this.k / r.per) + 1}/${r.laps}` : `${this.k}/${r.cps.length}`, time: fmt(this.t), goal: r.gp ? `P${this.pos.place}/${this.pos.of}` : m >= 0 ? MEDALS[m].icon + ' ' + fmt(r.times[m]) : '🏁' });
    // the arrow points at the next checkpoint, seen from the camera
    if (this.arr && camera) {
      const e = camera.matrixWorld.elements;
      const yaw = Math.atan2(-e[8], -e[10]);
      const tgt = r.cps[this.k];
      let rel = Math.atan2(tgt.x - camera.position.x, tgt.z - camera.position.z) - yaw;
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      this.arr.style.transform = `rotate(${(-rel * 180) / Math.PI}deg)`;
    }
  }

  // on the map: the start flags (the nearest one always), or the checkpoints while you race
  marks(x, z) {
    if (this.race) {
      const r = this.race, last = r.cps.length - 1, out = [];
      const c = r.cps[this.k];
      out.push(this.k === last ? { x: c.x, z: c.z, icon: '🏁' } : { x: c.x, z: c.z, dot: '#ffd23d', big: true });
      if (this.k < last) out.push({ x: r.cps[last].x, z: r.cps[last].z, icon: '🏁', local: true });
      if (this.k + 1 < last) out.push({ x: r.cps[this.k + 1].x, z: r.cps[this.k + 1].z, dot: '#7fe8ff', local: true });
      return out;
    }
    let best = null, bd = 1e9;
    for (const r of this.list) {
      const d = Math.hypot(r.x - x, r.z - z);
      if (d < bd) {
        bd = d;
        best = r;
      }
    }
    return this.list.map((r) => ({ x: r.x, z: r.z, icon: '🏁', local: r !== best }));
  }
}
