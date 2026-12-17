// Hand-made (procedural) animation for the people: walking and running with planted feet (leg IK),
// idle weight shifts and breathing, sitting, lying in the sun, swimming, dancing, phone, talking, falling over …
import { B } from './human.js';
import { clamp, lerp, smoothstep, damp } from './util.js';

const N = 19;
const FULL = ['sit', 'lie', 'lieFront', 'swim', 'tread', 'dance', 'cower', 'stumble', 'jump', 'ground', 'drive', 'ko'];
const ARMS = ['phone', 'call', 'talk', 'wave', 'clap', 'film', 'angry', 'point', 'drink', 'read', 'shrug', 'hands'];
const frac = (x) => x - Math.floor(x);
const set = (a, b, x, y, z) => {
  a[b * 3] = x;
  a[b * 3 + 1] = y;
  a[b * 3 + 2] = z;
};
const add = (a, b, x, y, z) => {
  a[b * 3] += x;
  a[b * 3 + 1] += y;
  a[b * 3 + 2] += z;
};

export class Animator {
  constructor(h) {
    this.h = h;
    this.d = h.dims;
    this.phase = Math.random();
    this.t = Math.random() * 100;
    this.out = new Float32Array(N * 3);
    this.tmp = new Float32Array(N * 3);
    this.w = {};
    for (const m of FULL) this.w[m] = 0;
    for (const m of ARMS) this.w[m] = 0;
    this.pelvisY = this.d.legT;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.lean = 0;
    this.style = Math.floor(Math.random() * 3);
    this.seatH = 0.46;
    this.onStep = null;
    this._lastP = [0, 0];
    this.swimPhase = 0;
  }

  // st: { speed, turn, mode, arms, look:{yaw,pitch}|null, seatH, beat }
  update(dt, st) {
    this.t += dt;
    this._dt = dt;
    const w = this.w;
    for (const m of FULL) w[m] = damp(w[m], st.mode === m ? 1 : 0, m === 'stumble' || m === 'jump' ? 10 : m === 'ko' ? 4.5 : 5, dt);
    for (const m of ARMS) w[m] = damp(w[m], st.arms === m ? 1 : 0, 6, dt);
    if (st.seatH !== undefined) this.seatH = st.seatH;
    const o = this.out;
    o.fill(0);
    const pel = this.locomotion(dt, st, o);
    const tmp = this.tmp;
    for (const m of FULL) {
      const wm = w[m];
      if (wm < 0.002) continue;
      tmp.set(o);
      const p2 = this[m](tmp, st);
      for (let i = 0; i < o.length; i++) o[i] = lerp(o[i], tmp[i], wm);
      pel[0] = lerp(pel[0], p2[0], wm);
      pel[1] = lerp(pel[1], p2[1], wm);
      pel[2] = lerp(pel[2], p2[2], wm);
    }
    for (const m of ARMS) {
      const wm = w[m];
      if (wm < 0.002) continue;
      tmp.set(o);
      this[m](tmp, st);
      for (let i = 0; i < o.length; i++) o[i] = lerp(o[i], tmp[i], wm);
    }
    // head turns towards what the person looks at
    const ly = st.look ? clamp(st.look.yaw, -1.25, 1.25) : 0, lp = st.look ? clamp(st.look.pitch, -0.6, 0.5) : 0;
    this.lookYaw = damp(this.lookYaw, ly, 5, dt);
    this.lookPitch = damp(this.lookPitch, lp, 5, dt);
    const busy = Math.min(1, w.lie + w.lieFront + w.swim + w.ko);
    add(o, B.neck, this.lookPitch * 0.3, this.lookYaw * 0.38 * (1 - busy), 0);
    add(o, B.head, this.lookPitch * 0.6, this.lookYaw * 0.52 * (1 - busy), 0);
    add(o, B.chest, 0, this.lookYaw * 0.12 * (1 - busy), 0);

    const bones = this.h.bones;
    for (let i = 0; i < N; i++) bones[i].rotation.set(o[i * 3], o[i * 3 + 1], o[i * 3 + 2]);
    const rest = this.h.rest[B.hips];
    bones[B.hips].position.set(rest.x + pel[0], rest.y + pel[1], rest.z + pel[2]);
    // whole-body tilt for lying and swimming, lean into turns
    const pose = this.h.pose;
    const lean = clamp(-(st.turn || 0) * Math.abs(st.speed || 0) * 0.035, -0.22, 0.22);
    this.lean = damp(this.lean, lean, 6, dt);
    // knocked out: falls backwards (a little faster at the end, like a real fall)
    const ko = w.ko * w.ko * (3 - 2 * w.ko);
    pose.rotation.set(-Math.PI / 2 * (w.lie + ko) + (Math.PI / 2) * w.lieFront + 1.38 * w.swim, 0, this.lean * (1 - busy));
    pose.position.set(0, 0.11 * (w.lie + w.lieFront + ko) + 0.28 * w.swim, 0);
  }

  // ------------------------------------------------------------ walking / running / standing
  locomotion(dt, st, o) {
    const d = this.d;
    const L1 = d.l1, L2 = d.l2, LL = L1 + L2;
    const sp = st.speed || 0;
    const s = Math.abs(sp);
    const dir = sp < 0 ? -1 : 1;
    const run = smoothstep(2.4, 3.9, s);
    const legK = Math.sqrt(0.83 / LL);
    const fc = lerp(0.55 + 0.28 * Math.min(s, 2.6), 1.22 + 0.045 * s, run) * legK;
    this.phase += fc * dt * dir;
    const moving = smoothstep(0.04, 0.45, s);
    const beta = lerp(0.6, 0.37, run);
    const S = s / Math.max(fc, 0.01);
    const R = Math.min(beta * S, LL * lerp(0.95, 1.15, run)) * moving;
    const lift = lerp(0.05 + 0.035 * Math.min(s, 2), 0.24, run) * (LL / 0.83) * moving;
    const feet = [];
    for (let side = 0; side < 2; side++) {
      const p = frac(this.phase + side * 0.5);
      let fz, fy, pitch;
      if (p < beta) {
        const t = p / beta;
        fz = R * (0.5 - t);
        fy = smoothstep(0.72, 1, t) * 0.045 * moving;
        pitch = (-0.18 * (1 - smoothstep(0, 0.16, t)) + 0.55 * smoothstep(0.7, 1, t)) * moving;
      } else {
        const t = (p - beta) / (1 - beta);
        const e = t * t * (3 - 2 * t);
        fz = R * (-0.5 + e);
        fy = lift * Math.pow(Math.sin(Math.PI * Math.pow(t, lerp(1, 0.7, run))), 0.85) + 0.045 * (1 - smoothstep(0, 0.25, t)) * moving;
        pitch = (0.55 * (1 - smoothstep(0, 0.35, t)) - 0.3 * Math.sin(Math.PI * t) - 0.18 * smoothstep(0.75, 1, t)) * moving;
      }
      fz += 0.03 * run;
      feet.push([fz, fy, pitch, p]);
      // footstep event at heel strike
      const lp = this._lastP[side];
      if (this.onStep && moving > 0.5 && lp > 0.8 && p < 0.2) this.onStep(side, s);
      this._lastP[side] = p;
    }
    // pelvis as high as the legs allow (gives the natural bob)
    const reachK = lerp(0.993, 0.95, run);
    let py = d.legT;
    for (const [fz, fy] of feet) {
      const reach = fy + d.ankY + Math.sqrt(Math.max(0, (LL * reachK) ** 2 - fz * fz));
      py = Math.min(py, reach);
    }
    py -= 0.004 + 0.02 * run;
    // idle: slow weight shift and breathing
    const idle = 1 - moving;
    py -= idle * (0.006 + 0.006 * Math.sin(this.t * 0.37));
    this.pelvisY = damp(this.pelvisY, py, 22, dt);
    const phase2 = this.phase * Math.PI * 2;
    const sway = Math.sin(phase2) * 0.018 * moving * (1 - run) + Math.sin(this.t * 0.37) * 0.022 * idle;
    const yaw = -0.11 * Math.cos(phase2) * moving * (1 - 0.4 * run);
    const roll = 0.045 * Math.sin(phase2) * moving * (1 - run) + Math.sin(this.t * 0.37) * 0.03 * idle;
    set(o, B.hips, 0.02 * run, yaw, roll);
    set(o, B.spine, 0.03 + 0.03 * moving + 0.13 * run, -yaw * 0.5, -roll * 0.6);
    set(o, B.chest, 0.02 + Math.sin(this.t * 1.7) * 0.012 * idle, -yaw * 1.4, -roll * 0.3);
    set(o, B.neck, -0.02 - 0.05 * run, yaw * 0.6, 0);
    set(o, B.head, -0.02 - 0.06 * run + Math.sin(this.t * 0.23) * 0.03 * idle, yaw * 0.7 + Math.sin(this.t * 0.17) * 0.12 * idle, roll * 0.2);
    // legs by inverse kinematics
    const hipJ = this.pelvisY;
    const legIdx = [[B.thighL, B.shinL, B.footL, 1], [B.thighR, B.shinR, B.footR, -1]];
    for (let side = 0; side < 2; side++) {
      const [T, S2, F, sg] = legIdx[side];
      const [fz, fy, pitch] = feet[side];
      const dz = fz + 0.012, dy = fy + d.ankY - hipJ;
      const dist = clamp(Math.hypot(dz, dy), 0.08, LL * 0.9995);
      const phi = Math.atan2(dz, -dy);
      const knee = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1));
      const alpha = Math.acos(clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1));
      const tx = -(phi + alpha);
      const lat = -sg * 0.018 * moving - roll - sway / LL * sg * 0;
      set(o, T, tx, -yaw * 0.6, lat + sway / LL);
      set(o, S2, knee, 0, 0);
      set(o, F, -(tx + knee) + pitch - 0.02 * run, 0, -lat * 0.8);
    }
    // arms swing against the legs
    const amp = lerp(0.18 + 0.12 * Math.min(s, 2), 0.62, run) * moving;
    const fwdL = feet[0][0] / (R * 0.5 + 0.02), fwdR = feet[1][0] / (R * 0.5 + 0.02);
    const breathe = Math.sin(this.t * 1.7) * 0.01 * idle;
    const elbow = (fwd) => -lerp(0.14 + 0.25 * Math.max(0, fwd) * moving, 1.45, run);
    set(o, B.shL, 0, 0, -0.02 * run + breathe);
    set(o, B.shR, 0, 0, 0.02 * run - breathe);
    set(o, B.uarmL, -amp * fwdR - 0.05 * run + 0.02 * idle, 0.1 * run, 0.06 + 0.04 * idle);
    set(o, B.uarmR, -amp * fwdL - 0.05 * run + 0.02 * idle, -0.1 * run, -0.06 - 0.04 * idle);
    set(o, B.farmL, elbow(-fwdR), 0, 0);
    set(o, B.farmR, elbow(-fwdL), 0, 0);
    set(o, B.handL, 0, 0, -0.1);
    set(o, B.handR, 0, 0, 0.1);
    return [sway, this.pelvisY - d.legT, 0];
  }

  // ------------------------------------------------------------ full body poses
  sit(o) {
    const d = this.d;
    const seat = this.seatH;
    const high = smoothstep(0.55, 0.75, seat); // bar stool
    const thigh = -lerp(1.5, 1.3, high), knee = lerp(1.5, 1.05, high);
    for (const [T, S, F, sg] of [[B.thighL, B.shinL, B.footL, 1], [B.thighR, B.shinR, B.footR, -1]]) {
      set(o, T, thigh, 0, sg * 0.1);
      set(o, S, knee, 0, -sg * 0.08);
      set(o, F, -(thigh + knee), 0, 0);
    }
    set(o, B.hips, -0.05, 0, 0);
    set(o, B.spine, -0.06 + Math.sin(this.t * 0.3) * 0.02, 0, 0);
    set(o, B.chest, 0.04 + Math.sin(this.t * 1.6) * 0.012, 0, 0);
    set(o, B.uarmL, -0.42, 0, 0.12);
    set(o, B.uarmR, -0.42, 0, -0.12);
    set(o, B.farmL, -0.8, 0, 0);
    set(o, B.farmR, -0.8, 0, 0);
    set(o, B.head, 0.05 + Math.sin(this.t * 0.21) * 0.05, Math.sin(this.t * 0.13) * 0.25, 0);
    return [0, seat + 0.085 - d.legT, -0.1];
  }
  ground(o) {
    // sitting on the ground, leaning back on the hands (after being knocked over)
    const d = this.d;
    set(o, B.thighL, -1.35, 0, 0.12);
    set(o, B.thighR, -1.3, 0, -0.12);
    set(o, B.shinL, 0.5, 0, 0);
    set(o, B.shinR, 0.7, 0, 0);
    set(o, B.footL, 0.4, 0, 0);
    set(o, B.footR, 0.3, 0, 0);
    set(o, B.spine, -0.35, 0, 0);
    set(o, B.chest, -0.1, 0, 0);
    set(o, B.uarmL, 0.75, 0, 0.35);
    set(o, B.uarmR, 0.75, 0, -0.35);
    set(o, B.farmL, -0.15, 0, 0);
    set(o, B.farmR, -0.15, 0, 0);
    set(o, B.head, 0.25, 0, 0);
    return [0, 0.1 - d.legT, -0.2];
  }
  lie(o) {
    // on the back (the pose group rotates the whole body)
    const v = this.style;
    set(o, B.uarmL, 0, 0, v === 1 ? 2.6 : 0.25);
    set(o, B.uarmR, 0, 0, v === 1 ? -2.6 : -0.25);
    set(o, B.farmL, v === 1 ? -1.8 : -0.1, 0, 0);
    set(o, B.farmR, v === 1 ? -1.8 : -0.1, 0, 0);
    if (v === 2) {
      set(o, B.thighL, -0.6, 0, 0.05);
      set(o, B.shinL, 1.2, 0, 0);
      set(o, B.footL, -0.6, 0, 0);
    }
    set(o, B.footL, 0.5, 0, 0.1);
    set(o, B.footR, 0.5, 0, -0.1);
    set(o, B.head, -0.15, Math.sin(this.t * 0.1) * 0.3, 0);
    set(o, B.chest, Math.sin(this.t * 1.4) * 0.015, 0, 0);
    return [0, 0, 0];
  }
  ko(o) {
    // flat on the back, arms flung out, head to one side
    set(o, B.uarmL, 0.25, 0, 1.05);
    set(o, B.uarmR, 0.1, 0, -0.8);
    set(o, B.farmL, -0.55, 0, 0);
    set(o, B.farmR, -0.25, 0, 0);
    set(o, B.thighL, 0.04, 0, 0.2);
    set(o, B.thighR, -0.12, 0, -0.08);
    set(o, B.shinR, 0.35, 0, 0);
    set(o, B.footL, 0.65, 0, 0.25);
    set(o, B.footR, 0.5, 0, -0.1);
    set(o, B.head, -0.1, 0.75, 0);
    return [0, 0, 0];
  }
  lieFront(o) {
    set(o, B.uarmL, -2.7, 0, 0.5);
    set(o, B.uarmR, -2.7, 0, -0.5);
    set(o, B.farmL, -1.7, 0, 0);
    set(o, B.farmR, -1.7, 0, 0);
    set(o, B.head, -0.5, 0.6, 0);
    set(o, B.footL, 0.7, 0, 0);
    set(o, B.footR, 0.7, 0, 0);
    set(o, B.shinL, 0.3 + Math.max(0, Math.sin(this.t * 0.8)) * 0.8, 0, 0);
    return [0, 0, 0];
  }
  swim(o, st) {
    this.swimPhase += (st.speed > 0.2 ? 0.75 : 0.4) * (this._dt || 0.016);
    const a = this.swimPhase * Math.PI * 2;
    set(o, B.uarmL, -a % (Math.PI * 2), 0, 0.15);
    set(o, B.uarmR, -(a + Math.PI) % (Math.PI * 2), 0, -0.15);
    set(o, B.farmL, -0.3 - 0.4 * Math.max(0, Math.sin(a)), 0, 0);
    set(o, B.farmR, -0.3 - 0.4 * Math.max(0, Math.sin(a + Math.PI)), 0, 0);
    const k = Math.sin(a * 3);
    set(o, B.thighL, 0.25 * k, 0, 0.05);
    set(o, B.thighR, -0.25 * k, 0, -0.05);
    set(o, B.shinL, 0.25 + 0.2 * k, 0, 0);
    set(o, B.shinR, 0.25 - 0.2 * k, 0, 0);
    set(o, B.footL, 0.9, 0, 0);
    set(o, B.footR, 0.9, 0, 0);
    set(o, B.head, -0.75, Math.sin(a) > 0.85 ? 0.9 : 0, 0);
    set(o, B.hips, 0, 0.08 * Math.sin(a), 0);
    return [0, 0, 0];
  }
  tread(o) {
    const a = this.t * 3;
    set(o, B.uarmL, -0.3, 0, 0.9 + Math.sin(a) * 0.3);
    set(o, B.uarmR, -0.3, 0, -0.9 - Math.sin(a) * 0.3);
    set(o, B.farmL, -0.9, Math.sin(a) * 0.6, 0);
    set(o, B.farmR, -0.9, -Math.sin(a) * 0.6, 0);
    set(o, B.thighL, -0.5 - Math.sin(a) * 0.4, 0, 0.1);
    set(o, B.thighR, -0.5 + Math.sin(a) * 0.4, 0, -0.1);
    set(o, B.shinL, 0.9 + Math.cos(a) * 0.4, 0, 0);
    set(o, B.shinR, 0.9 - Math.cos(a) * 0.4, 0, 0);
    set(o, B.footL, 0.6, 0, 0);
    set(o, B.footR, 0.6, 0, 0);
    return [0, Math.sin(a * 0.5) * 0.03, 0];
  }
  dance(o, st) {
    const d = this.d;
    const bt = (st.beat !== undefined ? st.beat : this.t * 1.95) * Math.PI * 2;
    const bounce = Math.abs(Math.sin(bt * 0.5));
    const dip = 0.05 + 0.05 * bounce;
    // feet planted a bit apart, knees bend with the beat
    const hip = d.legT - dip;
    for (const [T, S, F, sg] of [[B.thighL, B.shinL, B.footL, 1], [B.thighR, B.shinR, B.footR, -1]]) {
      const step = this.style === 2 ? Math.max(0, Math.sin(bt * 0.5 + (sg > 0 ? 0 : Math.PI))) * 0.06 : 0;
      const dy = d.ankY + step - hip, dz = 0.03;
      const dist = clamp(Math.hypot(dz, dy), 0.1, (d.l1 + d.l2) * 0.999);
      const phi = Math.atan2(dz, -dy);
      const knee = Math.PI - Math.acos(clamp((d.l1 ** 2 + d.l2 ** 2 - dist ** 2) / (2 * d.l1 * d.l2), -1, 1));
      const al = Math.acos(clamp((d.l1 ** 2 + dist ** 2 - d.l2 ** 2) / (2 * d.l1 * dist), -1, 1));
      set(o, T, -(phi + al), 0, sg * 0.1);
      set(o, S, knee, 0, -sg * 0.05);
      set(o, F, (phi + al) - knee, 0, -sg * 0.05);
    }
    const sw = Math.sin(bt * 0.5);
    set(o, B.hips, 0.02, sw * 0.18, sw * 0.08);
    set(o, B.spine, 0.06, -sw * 0.1, -sw * 0.06);
    set(o, B.chest, 0.02, -sw * 0.12, 0);
    set(o, B.head, 0.08 * Math.sin(bt), sw * 0.15, 0);
    if (this.style === 0) {
      set(o, B.uarmL, -0.55 + 0.35 * Math.sin(bt), 0, 0.3);
      set(o, B.uarmR, -0.55 - 0.35 * Math.sin(bt), 0, -0.3);
      set(o, B.farmL, -1.6, 0, 0);
      set(o, B.farmR, -1.6, 0, 0);
    } else if (this.style === 1) {
      set(o, B.uarmL, -0.2, 0, 2.5 + 0.25 * Math.sin(bt));
      set(o, B.uarmR, -0.2, 0, -2.5 + 0.25 * Math.sin(bt));
      set(o, B.farmL, -0.4, 0, 0.3 * sw);
      set(o, B.farmR, -0.4, 0, 0.3 * sw);
    } else {
      set(o, B.uarmL, -0.35, 0, 0.35 + 0.2 * sw);
      set(o, B.uarmR, -0.35, 0, -0.35 + 0.2 * sw);
      set(o, B.farmL, -1.25 + 0.3 * Math.sin(bt), 0, 0);
      set(o, B.farmR, -1.25 - 0.3 * Math.sin(bt), 0, 0);
    }
    return [sw * 0.05, hip - d.legT, 0];
  }
  cower(o) {
    const d = this.d;
    const hip = d.legT - 0.38;
    for (const [T, S, F, sg] of [[B.thighL, B.shinL, B.footL, 1], [B.thighR, B.shinR, B.footR, -1]]) {
      const dy = d.ankY - hip, dz = 0.08;
      const dist = clamp(Math.hypot(dz, dy), 0.1, (d.l1 + d.l2) * 0.999);
      const phi = Math.atan2(dz, -dy);
      const knee = Math.PI - Math.acos(clamp((d.l1 ** 2 + d.l2 ** 2 - dist ** 2) / (2 * d.l1 * d.l2), -1, 1));
      const al = Math.acos(clamp((d.l1 ** 2 + dist ** 2 - d.l2 ** 2) / (2 * d.l1 * dist), -1, 1));
      set(o, T, -(phi + al), 0, sg * 0.15);
      set(o, S, knee, 0, 0);
      set(o, F, (phi + al) - knee, 0, 0);
    }
    set(o, B.spine, 0.5, 0, 0);
    set(o, B.chest, 0.35, 0, 0);
    set(o, B.head, 0.45, 0, 0);
    set(o, B.uarmL, -2.5, 0, 0.6);
    set(o, B.uarmR, -2.5, 0, -0.6);
    set(o, B.farmL, -2.0, 0, 0);
    set(o, B.farmR, -2.0, 0, 0);
    return [0, hip - d.legT, -0.05];
  }
  stumble(o) {
    const f = this.t * 13;
    set(o, B.spine, -0.35, 0, 0.1 * Math.sin(f * 0.5));
    set(o, B.chest, -0.15, 0, 0);
    set(o, B.head, -0.35, 0, 0);
    set(o, B.uarmL, -0.6 + Math.sin(f) * 0.5, 0, 1.2 + Math.sin(f * 1.3) * 0.4);
    set(o, B.uarmR, -0.6 - Math.sin(f) * 0.5, 0, -1.2 - Math.sin(f * 1.1) * 0.4);
    set(o, B.farmL, -0.6, 0, 0);
    set(o, B.farmR, -0.6, 0, 0);
    return [0, -0.02, 0];
  }
  jump(o) {
    set(o, B.thighL, -0.75, 0, 0.06);
    set(o, B.thighR, -0.45, 0, -0.06);
    set(o, B.shinL, 1.25, 0, 0);
    set(o, B.shinR, 0.9, 0, 0);
    set(o, B.footL, 0.35, 0, 0);
    set(o, B.footR, 0.4, 0, 0);
    set(o, B.spine, 0.12, 0, 0);
    set(o, B.uarmL, -0.9, 0, 0.35);
    set(o, B.uarmR, -0.6, 0, -0.35);
    set(o, B.farmL, -0.6, 0, 0);
    set(o, B.farmR, -0.8, 0, 0);
    return [0, 0, 0];
  }
  drive(o) {
    this.seatH = 0.42;
    const r = this.sit(o);
    set(o, B.uarmL, -1.05, 0, -0.1);
    set(o, B.uarmR, -1.05, 0, 0.1);
    set(o, B.farmL, -0.65, 0, 0);
    set(o, B.farmR, -0.65, 0, 0);
    return r;
  }

  // ------------------------------------------------------------ arm overlays
  phone(o) {
    set(o, B.uarmR, -0.38, 0, 0.28);
    set(o, B.farmR, -1.85, 0.3, 0);
    set(o, B.handR, -0.3, 0, 0);
    set(o, B.uarmL, -0.2, 0, -0.1);
    set(o, B.farmL, -1.1, -0.3, 0);
    o[B.head * 3] += 0.42;
    o[B.neck * 3] += 0.18;
  }
  call(o) {
    set(o, B.uarmR, -0.5, 0, -0.42);
    set(o, B.farmR, -2.55, 0, 0);
    set(o, B.handR, 0, 0, 0.3);
    o[B.head * 3 + 2] += -0.12;
  }
  talk(o) {
    const t = this.t;
    const n1 = Math.sin(t * 2.3) * 0.6 + Math.sin(t * 3.7) * 0.4, n2 = Math.sin(t * 1.7 + 1) * 0.5 + Math.sin(t * 4.1) * 0.5;
    set(o, B.uarmL, -0.25 - 0.18 * Math.max(0, n2), 0, 0.15 + 0.08 * n1);
    set(o, B.uarmR, -0.28 - 0.2 * Math.max(0, n1), 0, -0.15 - 0.08 * n2);
    set(o, B.farmL, -0.9 - 0.35 * n1, 0.4, 0);
    set(o, B.farmR, -1.0 - 0.35 * n2, -0.4, 0);
    set(o, B.handL, 0, 0.4, 0);
    set(o, B.handR, 0, -0.4, 0);
    o[B.head * 3] += Math.sin(t * 2.9) * 0.05;
    o[B.head * 3 + 1] += Math.sin(t * 0.9) * 0.12;
  }
  wave(o) {
    set(o, B.uarmR, -0.3, 0, -2.45);
    set(o, B.farmR, -0.35, 0, 0.45 * Math.sin(this.t * 9));
    set(o, B.handR, 0, 0, 0);
  }
  clap(o) {
    const c = Math.max(0, Math.sin(this.t * 13));
    set(o, B.uarmL, -0.85, 0, -0.18);
    set(o, B.uarmR, -0.85, 0, 0.18);
    set(o, B.farmL, -1.0, -0.4 - 0.25 * c, 0);
    set(o, B.farmR, -1.0, 0.4 + 0.25 * c, 0);
  }
  film(o) {
    set(o, B.uarmL, -1.2, 0, -0.32);
    set(o, B.uarmR, -1.2, 0, 0.32);
    set(o, B.farmL, -1.05, 0, 0);
    set(o, B.farmR, -1.05, 0, 0);
    o[B.head * 3] -= 0.05;
  }
  angry(o) {
    const s = Math.sin(this.t * 6);
    set(o, B.uarmL, -0.35, 0, 0.55);
    set(o, B.uarmR, -0.35, 0, -0.55);
    set(o, B.farmL, -1.1 + 0.25 * s, 0.6, 0);
    set(o, B.farmR, -1.1 - 0.25 * s, -0.6, 0);
    o[B.head * 3] -= 0.1;
    o[B.spine * 3] += 0.08;
  }
  point(o) {
    set(o, B.uarmR, -1.45, 0, -0.1);
    set(o, B.farmR, -0.1, 0, 0);
  }
  drink(o) {
    const c = smoothstep(0.75, 0.85, frac(this.t / 7)) * (1 - smoothstep(0.93, 1, frac(this.t / 7)));
    set(o, B.uarmR, -0.35 - 0.25 * c, 0, -0.05);
    set(o, B.farmR, -1.3 - 1.0 * c, 0, 0);
    o[B.head * 3] -= 0.15 * c;
  }
  read(o) {
    set(o, B.uarmL, -0.5, 0, -0.1);
    set(o, B.uarmR, -0.5, 0, 0.1);
    set(o, B.farmL, -1.45, -0.2, 0);
    set(o, B.farmR, -1.45, 0.2, 0);
    o[B.head * 3] += 0.38;
  }
  // hands up! (a shop clerk with a gun pointed at them), shaking a little
  hands(o) {
    const s = Math.sin(this.t * 17) * 0.04;
    set(o, B.uarmL, -0.35, 0, 1.75 + s);
    set(o, B.uarmR, -0.35, 0, -1.75 - s);
    set(o, B.farmL, 0, 0, 1.25);
    set(o, B.farmR, 0, 0, -1.25);
    set(o, B.handL, 0, 0, 0.2);
    set(o, B.handR, 0, 0, -0.2);
    o[B.head * 3] += 0.08;
    o[B.spine * 3] -= 0.06;
  }
  shrug(o) {
    set(o, B.shL, 0, 0, 0.15);
    set(o, B.shR, 0, 0, -0.15);
    set(o, B.uarmL, -0.2, 0, 0.35);
    set(o, B.uarmR, -0.2, 0, -0.35);
    set(o, B.farmL, -1.4, 0.8, 0);
    set(o, B.farmR, -1.4, -0.8, 0);
  }
}
