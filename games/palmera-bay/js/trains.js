// Two trains, one on each track. They stop at the three stations and leave through the tunnels, on their way
// to the other city (travel.js); a while later the next one comes in at the other end. You can ride along (you
// get a seat by the window) or steal one and drive it yourself.
import * as THREE from '../lib/three.min.js';
import { GB, col } from './geo.js';
import { RAIL, STATIONS, PORTALS, PORTAL, trackX } from './layout.js';
import { clamp, damp, rng } from './util.js';
import { AWAY, OTHER, local } from './places.js';
import { PLAT } from './railway.js';

const CAR = 21, GAP = 0.8, N = 4, HALF = (N * CAR + (N - 1) * GAP) / 2, HW = 1.43, FLOOR = 0.98;
const VMAX = 29, TOP = 46; // the timetable's speed, and what it does when you drive (m/s)
const PITCH = 2.05; // from one row of seats to the next
const DEEP = PORTAL.tunnel - 12;
const SEAT = { car: 1, z: 0.9, x: 0.98 }; // where you sit: which coach, how far along it, how far from its middle

// one coach, its front towards +z; end: 1 a cab at the front, -1 a cab at the back, 0 none
function coach(end, seed) {
  const g = new GB(true), n_ = new GB(true), glass = new GB(true), r = rng(seed), L = CAR / 2;
  const white = col('#f2f1ec'), band = col(AWAY ? '#2f6fb0' : '#0f8f8a'), band2 = col(AWAY ? '#f2b632' : '#ff6b4a'), dark = col('#2a2d31'), grey = col('#8d9499'), floor = col('#6f6a63'), wood = col('#c9b28c'), blue = col(AWAY ? '#a8432f' : '#27607a'), roof = col('#c5cace'), tint = col('#ffffff');
  const y0 = 0.62, w0 = 1.78, w1 = 2.92, y1 = 3.42, a = end < 0 ? -L + 2.6 : -L, b = end > 0 ? L - 2.6 : L; // (the saloon runs from a to b)
  // underframe, bogies, wheels
  g.box(-1.2, 0.45, -L + 0.3, 1.2, y0 + 0.02, L - 0.3, dark, 0.5, { bottom: true });
  for (const z of [-7, 7]) {
    g.box(-0.95, 0.16, z - 1.5, 0.95, 0.62, z + 1.5, col('#3a3e43'));
    for (const q of [-0.95, 0.95]) for (const s of [-1, 1]) {
      const wh = new THREE.CylinderGeometry(0.42, 0.42, 0.12, 14).rotateZ(Math.PI / 2);
      g.addGeometry(wh, new THREE.Matrix4().makeTranslation(s * 0.78, 0.42, z + q), col('#17181a'));
    }
  }
  n_.box(-1.3, FLOOR - 0.04, a, 1.3, FLOOR, b, floor);
  // the sides: below and above the windows, posts between them
  const inner = col('#e4ddcf');
  for (const s of [-1, 1]) {
    const o = (u, v) => [Math.min(s * u, s * v), Math.max(s * u, s * v)];
    const [p, q] = o(HW - 0.06, HW);
    g.box(p, y0, a, q, w0, b, white);
    g.face([s * (HW + 0.004), 1.0, a], [s * (HW + 0.004), 1.0, b], [s * (HW + 0.004), 1.5, b], [s * (HW + 0.004), 1.5, a], [s, 0, 0], band);
    g.face([s * (HW + 0.004), 0.86, a], [s * (HW + 0.004), 0.86, b], [s * (HW + 0.004), 0.96, b], [s * (HW + 0.004), 0.96, a], [s, 0, 0], band2);
    n_.face([s * (HW - 0.065), FLOOR, a], [s * (HW - 0.065), FLOOR, b], [s * (HW - 0.065), w0, b], [s * (HW - 0.065), w0, a], [-s, 0, 0], inner);
    g.box(p, w1, a, q, y1, b, white, 0.5, { bottom: true });
    const n = Math.round((b - a) / PITCH);
    for (let k = 0; k <= n; k++) {
      const z = a + ((b - a) * k) / n;
      const e0 = Math.max(a, z - 0.11), e1 = Math.min(b, z + 0.11), xi = s * (HW - 0.064);
      g.box(p, w0, e0, q, w1, e1, white);
      n_.face([xi, w0, e0], [xi, w0, e1], [xi, w1, e1], [xi, w1, e0], [-s, 0, 0], inner);
    }
    glass.face([s * (HW - 0.03), w0, a], [s * (HW - 0.03), w0, b], [s * (HW - 0.03), w1, b], [s * (HW - 0.03), w1, a], [s, 0, 0], tint);
    // doors
    for (const z of [-5.6, 5.6]) for (const d of [-1, 1]) {
      const za = z + (d < 0 ? -0.72 : 0.03), zb = za + 0.69, x = s * (HW + 0.03);
      g.face([x, 0.72, za], [x, 0.72, zb], [x, w0 + 0.05, zb], [x, w0 + 0.05, za], [s, 0, 0], band2);
      g.face([x, w0 + 0.05, za], [x, w0 + 0.05, zb], [x, w1 + 0.1, zb], [x, w1 + 0.1, za], [s, 0, 0], col('#26343d'));
      g.box(...((v) => [v[0], 0.5, z - 0.75, v[1], 0.56, z + 0.75])(o(HW, HW + 0.12)), col('#e2b33c'));
    }
  }
  // the roof: a flat top with rounded shoulders
  const R = [[HW, y1], [1.28, 3.66], [0.85, 3.82], [0, 3.88]];
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const [xa, ya] = R[k], [xb, yb] = R[k + 1], nx = yb - ya, ny = xa - xb, l = Math.hypot(nx, ny);
    g.face([s * xa, ya, -L], [s * xa, ya, L], [s * xb, yb, L], [s * xb, yb, -L], [(s * nx) / l, ny / l, 0], roof);
  }
  for (const s of [-1, 1]) n_.face([s * (HW - 0.065), w1, a], [s * (HW - 0.065), w1, b], [s * (HW - 0.065), y1, b], [s * (HW - 0.065), y1, a], [-s, 0, 0], inner);
  for (const [z, d] of [[a + 0.09, 1], [b - 0.09, -1]]) n_.face([-HW + 0.07, FLOOR, z], [HW - 0.07, FLOOR, z], [HW - 0.07, y1, z], [-HW + 0.07, y1, z], [0, 0, d], inner);
  n_.face([-HW, y1 - 0.02, a], [-HW, y1 - 0.02, b], [HW, y1 - 0.02, b], [HW, y1 - 0.02, a], [0, -1, 0], col('#efeae0'));
  for (const z of [-4, 4]) g.box(-0.75, 3.84, z - 1.6, 0.75, 4.12, z + 1.6, grey);
  // the ends
  for (const s of [-1, 1]) {
    const e = s * L, cab = end === s;
    if (!cab) {
      g.box(-HW, y0, Math.min(e, e - s * 0.08), HW, y1, Math.max(e, e - s * 0.08), white, 0.5, { bottom: true });
      g.face([-HW, y1, e], [HW, y1, e], [0.85, 3.82, e], [-0.85, 3.82, e], [0, 0, s], white);
      g.box(-0.6, 0.8, Math.min(e, e + s * 0.42), 0.6, 3.1, Math.max(e, e + s * 0.42), dark); // the gangway
      continue;
    }
    // a slanting nose with a wide windscreen
    const c = s > 0 ? b : a, P = (x, y, d) => [x, y, e - s * d], top = 3.5;
    g.box(-HW, y0, Math.min(c, c - s * 0.06), HW, y1, Math.max(c, c - s * 0.06), inner);
    for (const q of [-1, 1]) {
      g.face(P(q * HW, y0, 2.6), P(q * 1.3, y0, 0.1), P(q * 1.3, 1.75, 0), P(q * HW, 1.75, 2.6), [q, 0, 0], band);
      g.face(P(q * HW, 1.75, 2.6), P(q * 1.3, 1.75, 0), P(q * 1.15, 2.95, 0.95), P(q * HW, 2.95, 2.6), [q, 0, 0], col('#1b2730'));
      g.face(P(q * HW, 2.95, 2.6), P(q * 1.15, 2.95, 0.95), P(q * 1.0, top, 1.5), P(q * HW, y1, 2.6), [q, 0.2, 0], white);
    }
    g.face(P(-1.3, y0 - 0.2, 0.1), P(1.3, y0 - 0.2, 0.1), P(1.3, 1.1, 0), P(-1.3, 1.1, 0), [0, 0, s], band2);
    g.face(P(-1.3, 1.1, 0), P(1.3, 1.1, 0), P(1.3, 1.75, 0), P(-1.3, 1.75, 0), [0, 0, s], band);
    g.face(P(-1.3, 1.75, 0), P(1.3, 1.75, 0), P(1.15, 2.95, 0.95), P(-1.15, 2.95, 0.95), [0, 0.6, s * 0.8], col('#16212a'));
    g.face(P(-1.15, 2.95, 0.95), P(1.15, 2.95, 0.95), P(1.0, top, 1.5), P(-1.0, top, 1.5), [0, 0.6, s * 0.8], white);
    g.face(P(-1.0, top, 1.5), P(1.0, top, 1.5), P(0.85, 3.82, 2.6), P(-0.85, 3.82, 2.6), [0, 1, s * 0.2], roof);
    g.box(-1.1, 0.34, Math.min(e, e + s * 0.25), 1.1, 0.62, Math.max(e, e + s * 0.25), dark);
  }
  // seats two and two on both sides of the aisle, all facing the front; some of them taken
  const skin = ['#e0ac7e', '#8d5a3b', '#f1c9a5', '#b97a50', '#5e3a26'], cloth = ['#d8574a', '#3a6fa8', '#f0c04a', '#4f9a6b', '#efeee9', '#7d5aa0', '#2b2f36'];
  for (let k = 0; ; k++) {
    const z = a + 1.35 + k * PITCH * 0.5;
    if (z > b - 0.9) break;
    if (Math.abs(Math.abs(z) - 5.6) < 1.05) continue;
    for (const s of [-1, 1]) {
      const x = s * 0.9;
      n_.box(x - 0.46, FLOOR + 0.36, z - 0.24, x + 0.46, FLOOR + 0.46, z + 0.24, blue);
      n_.box(x - 0.46, FLOOR + 0.46, z - 0.34, x + 0.46, FLOOR + 1.12, z - 0.24, blue);
      n_.box(x - 0.4, FLOOR, z - 0.2, x + 0.4, FLOOR + 0.36, z + 0.1, grey);
      if (r() < 0.24 && Math.abs(z - SEAT.z) > 1.4) {
        const px = x + (r() < 0.5 ? 0.2 : -0.2), c = col(r.pick(cloth));
        n_.box(px - 0.19, FLOOR + 0.46, z - 0.2, px + 0.19, FLOOR + 1.0, z + 0.04, c);
        n_.box(px - 0.17, FLOOR + 0.46, z + 0.02, px + 0.17, FLOOR + 0.6, z + 0.44, col('#38445a'));
        n_.ball(px, FLOOR + 1.17, z - 0.06, 0.11, 0.14, 0.12, col(r.pick(skin)), 7);
        n_.ball(px, FLOOR + 1.23, z - 0.09, 0.12, 0.11, 0.12, col(r.pick(['#2a1b12', '#59381f', '#b98d4a', '#191919'])), 7);
      }
    }
  }
  for (const s of [-1, 1]) n_.box(s * 1.12 - 0.13, 3.05, a, s * 1.12 + 0.13, 3.1, b, wood); // luggage racks
  return { body: g.geometry(), inside: n_.geometry(), glass: glass.geometry() };
}

export class Trains {
  // on: { toast, horn(dist), crash(v), hitPlayer(v), hitPerson(n) }
  constructor(scene, city, railway, on) {
    Object.assign(this, { scene, city, railway, on, t: 0 });
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.08, envMapIntensity: 0.6 });
    // the saloon: lit from its own lamps at night
    this.inMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, envMapIntensity: 0.5 });
    this.glow = { value: 0 };
    this.inMat.onBeforeCompile = (sh) => {
      sh.uniforms.uGlow = this.glow;
      sh.fragmentShader = 'uniform float uGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.86, 0.66) * uGlow;');
    };
    this.glass = new THREE.MeshStandardMaterial({ color: '#a9cfdd', roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    this.lampMat = new THREE.MeshBasicMaterial({ color: '#fff6da', toneMapped: false });
    this.tailMat = new THREE.MeshBasicMaterial({ color: '#ff2a1a', toneMapped: false });
    this.lightMat = new THREE.MeshBasicMaterial({ color: '#ffe9b8', toneMapped: false });
    const G = [coach(1, 11), coach(0, 22), coach(0, 33), coach(-1, 44)];
    const lamp = new THREE.CircleGeometry(0.17, 14), strip = new THREE.BoxGeometry(0.16, 0.04, CAR - 6);
    this.list = [-1, 1].map((dir, k) => {
      const t = { kind: 'train', dir, x: trackX(dir), y: RAIL.y, z: 0, h: dir > 0 ? 0 : Math.PI, s: STATIONS[1].z, v: 0, thr: 0, pitch: 0, air: false, hp: 100, state: 'service', dwell: 8, stop: 'central', served: null, wait: 0, doors: 1, spec: { mid: 3.1, L: 24, cam: 25 }, track: k ? '2' : '1', cars: [] };
      G.forEach((q, i) => {
        const o = new THREE.Group(), body = new THREE.Mesh(q.body, this.mat);
        body.castShadow = body.receiveShadow = true;
        const gl = new THREE.Mesh(q.glass, this.glass), li = new THREE.Mesh(strip, this.lightMat);
        gl.renderOrder = 3;
        li.position.set(0, 3.36, 0);
        const ins = new THREE.Mesh(q.inside, this.inMat);
        ins.receiveShadow = true;
        o.add(body, ins, gl, li);
        if (i === 0 || i === N - 1) for (const x of [-0.95, 0.95]) {
          const m = new THREE.Mesh(lamp, i ? this.tailMat : this.lampMat);
          m.position.set(x, 1.36, (i ? -1 : 1) * (CAR / 2 + 0.03));
          if (i) m.rotation.y = Math.PI;
          o.add(m);
        }
        o.rotation.y = t.h;
        scene.add(o);
        t.cars.push(o);
      });
      return t;
    });
    // the southbound one starts further up the line
    Object.assign(this.list[1], { s: -420, v: VMAX, dwell: 0 });
    this.place();
  }
  // the middle of coach i
  carZ(t, i) {
    return t.s + t.dir * (HALF - CAR / 2 - i * (CAR + GAP));
  }
  head(t) {
    return t.s + t.dir * HALF;
  }
  place() {
    for (const t of this.list) {
      t.cars.forEach((o, i) => {
        const z = this.carZ(t, i);
        o.visible = !t.wait && z > PORTALS[0].z - DEEP && z < PORTALS[1].z + DEEP;
        o.position.set(t.x, t.y, z);
      });
      t.z = this.carZ(t, t.rider ? SEAT.car : 0);
    }
  }
  nextStop(t, past = false) { // (past: the one after the station it stands at)
    let best = null, bd = 1e9;
    for (const s of STATIONS) {
      const d = (s.z - t.s) * t.dir;
      if (d > -1 && d < bd && t.served !== s.id && !(past && Math.abs(d) < 22)) [best, bd] = [s, d];
    }
    return best;
  }
  nextName(t) {
    const s = this.nextStop(t, Math.abs(t.v) < 1.3);
    return s ? local(s.name) : OTHER.name;
  }
  at(t) { // the station it stands at
    return Math.abs(t.v) < 0.4 && STATIONS.find((s) => Math.abs(s.z - t.s) < 22);
  }
  inTunnel(t) {
    const h = this.head(t), b = t.s - t.dir * HALF;
    return Math.max(h, b) > PORTALS[1].z - 1 || Math.min(h, b) < PORTALS[0].z + 1;
  }

  service(t, dt, P) {
    if (t.wait > 0) {
      t.wait -= dt;
      if (t.wait > 0) return;
      const p = t.dir > 0 ? PORTALS[0].z : PORTALS[1].z;
      Object.assign(t, { wait: 0, s: p - t.dir * (HALF + 16), v: 22, served: null, dwell: 0 });
    }
    if (t.dwell > 0) {
      t.dwell -= dt;
      t.v = 0;
      if (t.dwell <= 0) {
        t.served = t.stop;
        if (t.rider) this.on.toast(this.nextStop(t) ? 'Next stop: ' + this.nextName(t) : `Next stop: ${OTHER.name}! 🌅`, 4);
      }
      return;
    }
    const st = this.nextStop(t), d = st ? (st.z - t.s) * t.dir : 1e9;
    // nobody in front of it, please
    const ahead = (P.z - this.head(t)) * t.dir;
    if (ahead > 0 && ahead < 130 && Math.abs(P.x - t.x) < 2.2 && (t.hornT || 0) < this.t) {
      t.hornT = this.t + 3;
      this.on.horn(ahead);
    }
    const want = Math.min(VMAX, Math.sqrt(2 * 1.35 * Math.max(0, d - 0.12)) + 0.12);
    t.v += clamp(want - t.v, -2.4 * dt, 1.5 * dt);
    t.thr = clamp(want - t.v, 0, 1);
    t.s += t.dir * t.v * dt;
    if (st && d < 0.4 && t.v < 1.4) {
      t.v = 0;
      t.dwell = t.rider ? 11 : 15;
      t.stop = st.id;
      if (t.rider) this.on.toast(`🚉 ${local(st.name)}`, 3);
    }
    if (!st && (this.head(t) - (t.dir > 0 ? PORTALS[1].z : PORTALS[0].z)) * t.dir > DEEP + 2 * HALF && !t.rider) t.wait = 9;
  }
  // you at the controls: thr -1 .. 1 (backwards when it stands still)
  drive(t, dt, thr) {
    t.thr = damp(t.thr, Math.max(0, thr * (t.v < 0 ? -1 : 1)), 4, dt);
    if (thr > 0) t.v += (t.v < 0 ? 5 : 2.6 * (1 - t.v / TOP)) * dt;
    else if (thr < 0) t.v = Math.max(t.v - (t.v > 0 ? 6 : 1.6) * dt, t.v > 0 ? 0 : -14);
    else t.v -= Math.sign(t.v) * Math.min(Math.abs(t.v), 0.35 * dt);
    if (thr < 0 && t.v > 0 && t.v < 0.1) t.v = 0;
    t.s += t.dir * t.v * dt;
    // at the platform the doors are open for the people on it: forget which station was the last
    t.served = null;
  }
  // how far the end that goes first is into a tunnel; { end: 0 north, 1 south, d }
  deep(t) {
    const a = this.head(t), b = t.s - t.dir * HALF, lo = Math.min(a, b), hi = Math.max(a, b);
    const n = PORTALS[0].z - lo, s = hi - PORTALS[1].z;
    return n > s ? { end: 0, d: n } : { end: 1, d: s };
  }

  // the train you could get into from here: { t, station }
  nearest(p) {
    for (const t of this.list) {
      if (t.wait || Math.abs(p.x - t.x) > 4.3 || Math.abs(p.z - t.s) > HALF + 1.5 || Math.abs(t.v) > 1.2 || p.y > 2.5 || this.inTunnel(t)) continue;
      return { t, station: this.at(t) || null };
    }
    return null;
  }
  // a seat by the window, on the side of the sea
  sit(t) {
    t.rider = true;
    if (t.dwell > 5) t.dwell = 5;
    this.place();
    return this.seat(t, { h: 0.46, taken: true });
  }
  seat(t, o) {
    o.x = t.x + SEAT.x;
    o.z = this.carZ(t, SEAT.car) + t.dir * SEAT.z;
    o.y = t.y + FLOOR;
    o.rot = t.h;
    return o;
  }
  // where you step off
  exitPoint(t, out, z = t.z) {
    const s = STATIONS.find((q) => Math.abs(q.z - z) < q.len / 2 - 1), side = t.dir < 0 ? 1 : -1;
    out.x = s ? (side > 0 ? PLAT.e0 + 1.1 : PLAT.w1 - 0.9) : t.x + side * 2.6;
    out.z = z;
    out.dir = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    return out;
  }
  // it comes out of the tunnel with you: end 0 north, 1 south
  arrive(end, driving) {
    const dir = end ? -1 : 1, t = this.list.find((q) => q.dir === dir);
    Object.assign(t, { s: PORTALS[end].z + dir * (HALF - 26), v: driving ? 24 : 26, wait: 0, dwell: 0, served: null, state: driving ? 'player' : 'service' });
    this.place();
    return t;
  }

  // minutes and seconds until a train is at a station
  eta(t, st) {
    if (t.state !== 'service') return null;
    if (t.wait) return t.wait + 20 + Math.abs(st.z - (t.dir > 0 ? PORTALS[0].z : PORTALS[1].z)) / 24;
    const d = (st.z - t.s) * t.dir;
    if (t.dwell > 0 && t.stop === st.id) return 0;
    if (d < 0 || t.served === st.id) return 60 + (RAIL.z1 - RAIL.z0 + d) / 20;
    const stops = STATIONS.filter((q) => (q.z - t.s) * t.dir > 1 && (st.z - q.z) * t.dir > 1).length;
    return d / 24 + stops * 20 + 6 + Math.max(0, t.dwell);
  }

  // ctx: { player, onFoot, car, cars, people, night, hour, cam }
  update(dt, ctx) {
    this.t += dt;
    const P = ctx.player;
    for (const t of this.list) {
      if (t.state === 'service') this.service(t, dt, ctx.onFoot || ctx.car ? P : { x: 1e6, z: 1e6 });
      else if (t.state === 'left') {
        // it rolls to a stop; when you are gone it goes back to work
        t.v -= Math.sign(t.v) * Math.min(Math.abs(t.v), 1.2 * dt);
        t.s += t.dir * t.v * dt;
        if (Math.hypot(P.x - t.x, P.z - t.s) > 330) Object.assign(t, { state: 'service', served: null, dwell: 0, v: Math.abs(t.v) });
      }
      // waiting for a train on a platform should not take all day: one that is out of sight skips ahead
      if (t.state === 'service' && !t.rider && ctx.onFoot && Math.abs(P.x - RAIL.x) < 9) {
        const s = STATIONS.find((q) => Math.abs(q.z - P.z) < q.len / 2 + 8), far = (z) => Math.abs(z - ctx.cam.z) > 430;
        const from = s && Math.max(-1e9, s.z - t.dir * 520), p = t.dir > 0 ? PORTALS[0].z : PORTALS[1].z;
        if (s && this.eta(t, s) > 45 && (t.wait || (far(t.s - HALF) && far(t.s + HALF)))) {
          const inside = (from - p) * t.dir < HALF;
          Object.assign(t, { wait: 0, dwell: 0, served: null, v: inside ? 22 : VMAX, s: inside ? p - t.dir * (HALF + 16) : from });
          // (not past a station it should have stopped at)
          for (const q of STATIONS) if ((q.z - t.s) * t.dir < HALF && (q.z - t.s) * t.dir > -1) t.served = q.id;
        }
      }
    }
    this.place();
    for (const t of this.list) if (!t.wait) this.hits(t, dt, ctx);
    const k = ctx.night;
    this.lightMat.color.setRGB(0.75 + k * 1.3, 0.7 + k * 1.05, 0.55 + k * 0.7);
    this.glow.value = 0.06 + k * 0.62;
    this.lampMat.color.setScalar(1.2 + k * 2.2);
    // the barriers and the departure board
    let down = false;
    for (const t of this.list) {
      const d = -t.s * t.dir;
      if (!t.wait && d < HALF + 185 && d > -HALF - 7 && (Math.abs(t.v) > 0.3 ? t.v > 0 || d < HALF + 60 : t.state === 'service' ? t.dwell < 4.5 : d < HALF + 7)) down = true;
    }
    const near = Math.abs(P.x - RAIL.x) < 260 && Math.abs(P.z) < 320;
    let next = null;
    if (near) {
      const rows = [];
      for (const t of this.list) {
        const e = this.eta(t, STATIONS[1]);
        rows.push([e === null ? 1e9 : e, [OTHER.name, e === null ? 'STOLEN?!' : e <= 0 ? 'NOW' : e < 25 ? 'SOON' : Math.ceil(e / 60) + ' MIN', t.track]]);
      }
      rows.sort((a, b) => a[0] - b[0]);
      next = rows.map((r) => r[1]);
    }
    this.railway.update(dt, this.t, ctx.hour, down, next);
    this.noise = 0;
    for (const t of this.list) if (!t.wait) this.noise = Math.max(this.noise, clamp(1 - Math.max(0, Math.hypot(P.x - t.x, Math.max(0, Math.abs(P.z - t.s) - HALF)) - 6) / 90, 0, 1) * clamp(Math.abs(t.v) / 20, 0.12, 1));
    this.down = down;
  }

  // a train does not stop for anybody
  hits(t, dt, ctx) {
    const vz = t.v * t.dir, sp = Math.abs(t.v), a = t.s - HALF, b = t.s + HALF, mine = t.state === 'player';
    const inside = (x, z, r) => Math.abs(x - t.x) < HW + r && z > a - r && z < b + r;
    const P = ctx.player;
    if (ctx.onFoot && !P.seat && P.y < 3.4 && !P.dead && inside(P.x, P.z, 0.34)) {
      const ex = HW + 0.34 - Math.abs(P.x - t.x), ez = vz > 0 ? b + 0.34 - P.z : P.z - a + 0.34, s = Math.sign(P.x - t.x) || 1;
      P.x += s * ex;
      if (sp > 1.5 && ez < 3 + sp * dt * 2) {
        P.vx = s * 5;
        P.vz = vz * 0.4;
        P.stumbleT = 0.8;
        this.on.hitPlayer(sp);
      }
    }
    for (const c of ctx.cars.cars) {
      if (c.hidden || c.state === 'off' || Math.abs(c.x - t.x) > 7 || c.z < a - 4 || c.z > b + 4) continue;
      const along = Math.abs(Math.cos(c.h)), rx = along * c.m.W / 2 + (1 - along) * c.m.L / 2, rz = along * c.m.L / 2 + (1 - along) * c.m.W / 2;
      if (Math.abs(c.x - t.x) > HW + rx || c.z < a - rz || c.z > b + rz) continue;
      const s = Math.sign(c.x - t.x) || 1;
      if (sp > 1.5 && (vz > 0 ? b + rz - c.z : c.z - a + rz) < 4 + sp * dt * 2) {
        // hit by the front: thrown aside
        c.z += vz * dt * 1.2;
        c.x += s * (6 + sp * 0.25) * dt;
        c.h += s * dt * 2.4;
        // (flung off the line, turning: physics.js)
        if (c !== ctx.car && ctx.cars.phys && !c.phys && sp > 6) ctx.cars.phys.car(c, { v: sp, dx: s * 0.55, dz: Math.sign(vz) * 0.83, x: c.x - s * c.m.W * 0.4, y: c.y + 0.5, z: c.z - Math.sign(vz) * rz, m: 9000 });
        if (!(c.trainT > this.t)) {
          c.trainT = this.t + 0.7;
          this.on.crash(sp);
          if (!c.tough) ctx.cars.damage(c, sp * 5);
        }
      } else if (c.phys) {
        // (loose and against the side of the train: it slides off)
        const B = c.phys.body, v = B.linvel();
        B.setLinvel({ x: s * Math.max(3, Math.abs(v.x)), y: v.y, z: v.z }, true);
      } else c.x = t.x + s * (HW + rx);
      c.v *= Math.exp(-3 * dt);
      c.dirty = true;
    }
    if (sp > 2) for (const n of ctx.people.active) {
      if (n.state === 'off' || n.state === 'ko' || !inside(n.x, n.z, 0.2)) continue;
      // (they jump clear in the last moment)
      const s = Math.sign(n.x - t.x) || 1;
      n.x = t.x + s * (HW + 0.35);
      ctx.people.leap(n, s * 4.5, 0, 0.4, t.x, n.z);
    }
  }
  marks() {
    return STATIONS.map((s) => ({ x: PLAT.e0, z: s.z, icon: '🚆', local: !s.main }));
  }
}
