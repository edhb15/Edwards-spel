// All sound is made on the fly with Web Audio: city hum, traffic, waves, gulls and birds by day,
// crickets at night, footsteps on stone, sand and wood, the car engine and horn, little voice
// murmurs when people talk, police sirens, the helicopter and car alarms, gunshots,
// punches and explosions – and a synthwave radio station (also playing at the beach bar at night).
import { clamp, lerp } from './util.js';

const CHORDS = [
  [57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62], // Am F C G
  [50, 53, 57], [53, 57, 60], [48, 52, 55], [52, 56, 59], // Dm F C E
];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Sound {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.musicVol = 0.7;
    this.beat = undefined;
    this.lastStep = 0;
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
    } catch (e) {
      this.ctx = null;
      return;
    }
    const c = this.ctx;
    if (c.state === 'suspended') c.resume().catch(() => {});
    this.master = c.createGain();
    this.master.gain.value = this.volume;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    // dying muffles the world (a low-pass on everything), while the death sounds stay clear
    this.muffleF = c.createBiquadFilter();
    this.muffleF.type = 'lowpass';
    this.muffleF.frequency.value = 20000;
    this.master.connect(this.muffleF).connect(comp).connect(c.destination);
    this.dry = c.createGain();
    this.dry.gain.value = this.volume;
    this.dry.connect(comp);
    this.sfx = c.createGain();
    this.sfx.connect(this.master);

    // noise buffers
    const len = c.sampleRate * 3;
    const white = c.createBuffer(1, len, c.sampleRate), brown = c.createBuffer(1, len, c.sampleRate), pink = c.createBuffer(1, len, c.sampleRate);
    const w = white.getChannelData(0), b = brown.getChannelData(0), p = pink.getChannelData(0);
    let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const x = Math.random() * 2 - 1;
      w[i] = x;
      last = (last + 0.02 * x) / 1.02;
      b[i] = last * 3.5;
      b0 = 0.997 * b0 + x * 0.029591;
      b1 = 0.985 * b1 + x * 0.032534;
      b2 = 0.95 * b2 + x * 0.048056;
      p[i] = (b0 + b1 + b2 + x * 0.05) * 0.6;
    }
    this.white = white;
    this.brownNoise = brown;
    const loop = (buf, type, freq, q) => {
      const s = c.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.loopStart = Math.random();
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      if (q) f.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0;
      s.connect(f).connect(g).connect(this.master);
      s.start(0, Math.random() * 2);
      return { s, f, g };
    };
    this.cityHum = loop(brown, 'lowpass', 380);
    this.traffic = loop(pink, 'bandpass', 700, 0.6);
    this.ocean = loop(brown, 'lowpass', 700);
    this.surf = loop(white, 'bandpass', 1400, 0.4);
    this.wind = loop(pink, 'highpass', 2500);
    // rain: a hiss and a softer rumble of drops (on a car roof it drums)
    this.rainHiss = loop(white, 'bandpass', 5200, 0.5);
    this.rainLow = loop(pink, 'lowpass', 900);
    this.squeal = loop(white, 'bandpass', 2600, 6);
    // jets: a deep roar and a high whine
    this.jetRoar = loop(brown, 'lowpass', 520);
    this.jetWhine = loop(white, 'bandpass', 2400, 4);
    // the car radio between stations (and when there is no signal)
    this.hiss = loop(white, 'bandpass', 2600, 0.7);
    this.hissLevel = 0;

    // engine of the player's car
    this.eng = c.createGain();
    this.eng.gain.value = 0;
    const ef = c.createBiquadFilter();
    ef.type = 'lowpass';
    ef.frequency.value = 600;
    this.engF = ef;
    this.engO = [c.createOscillator(), c.createOscillator(), c.createOscillator()];
    this.engO[0].type = 'sawtooth';
    this.engO[1].type = 'square';
    this.engO[2].type = 'sine';
    const mix = [0.35, 0.18, 0.6];
    this.engO.forEach((o, i) => {
      const g = c.createGain();
      g.gain.value = mix[i];
      o.connect(g).connect(ef);
      o.start();
    });
    ef.connect(this.eng).connect(this.master);

    // horn
    this.hornG = c.createGain();
    this.hornG.gain.value = 0;
    const hf = c.createBiquadFilter();
    hf.type = 'lowpass';
    hf.frequency.value = 1800;
    for (const f of [349, 440]) {
      const o = c.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      o.connect(hf);
      o.start();
    }
    hf.connect(this.hornG).connect(this.master);

    // police siren (the pitch is swept in update)
    this.sirenG = c.createGain();
    this.sirenG.gain.value = 0;
    const sf = c.createBiquadFilter();
    sf.type = 'lowpass';
    sf.frequency.value = 2600;
    this.sirenO = [c.createOscillator(), c.createOscillator()];
    this.sirenO[0].type = 'square';
    this.sirenO[1].type = 'sine';
    for (const o of this.sirenO) {
      o.frequency.value = 700;
      o.connect(sf);
      o.start();
    }
    sf.connect(this.sirenG).connect(this.master);
    this.sirenPh = 0;
    // helicopter: rumbling noise chopped by the rotor
    this.heli = loop(brown, 'lowpass', 420);
    const chop = c.createGain();
    chop.gain.value = 0.55;
    const lfo = c.createOscillator();
    lfo.frequency.value = 11;
    const lg = c.createGain();
    lg.gain.value = 0.45;
    lfo.connect(lg).connect(chop.gain);
    lfo.start();
    this.heli.g.disconnect();
    this.heli.g.connect(chop).connect(this.master);

    // music bus: radio in the car, or the beach bar's speakers
    this.music = c.createGain();
    this.music.gain.value = 0;
    this.musicF = c.createBiquadFilter();
    this.musicF.type = 'lowpass';
    this.musicF.frequency.value = 18000;
    this.music.connect(this.musicF).connect(this.master);
    // a short echo for the snare and lead
    this.echo = c.createDelay(1);
    this.echo.delayTime.value = 0.45;
    const fb = c.createGain();
    fb.gain.value = 0.3;
    const ehp = c.createBiquadFilter();
    ehp.type = 'highpass';
    ehp.frequency.value = 500;
    this.echo.connect(fb).connect(ehp).connect(this.echo);
    this.echo.connect(this.music);
    this.bpm = 102;
    this.step = 0;
    this.nextT = c.currentTime + 0.1;
    this.song = 0;
    this.newSong();
    this.chirpT = 0;
    this.gullT = 3;
    this.cricketT = 0;
    this.waveT = 0;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
    if (this.dry) this.dry.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  // the world sounds far away and under water while you are down
  muffle(on) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.muffleF.frequency.cancelScheduledValues(t);
    this.muffleF.frequency.setTargetAtTime(on ? 380 : 20000, t, on ? 0.35 : 0.6);
  }

  newSong() {
    this.song++;
    const r = (n) => Math.floor(Math.random() * n);
    this.prog = [r(2) * 4, r(2) * 4];
    this.lead = [];
    const scale = [0, 3, 5, 7, 10, 12, 15];
    for (let i = 0; i < 32; i++) this.lead.push(Math.random() < 0.55 ? scale[r(scale.length)] : null);
    this.bpm = 96 + r(16);
  }

  // ------------------------------------------------------------------ one-shots
  env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  noiseHit(t, type, freq, q, peak, dur, dest = this.sfx) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.white;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    s.connect(f).connect(g).connect(dest);
    this.env(g, t, 0.004, peak, dur);
    s.start(t, Math.random() * 2, dur + 0.05);
    return f;
  }
  tone(t, type, f0, f1, peak, dur, dest = this.sfx, a = 0.005) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = c.createGain();
    o.connect(g).connect(dest);
    this.env(g, t, a, peak, dur);
    o.start(t);
    o.stop(t + a + dur + 0.05);
  }

  footstep(surface, speed) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = clamp(0.1 + speed * 0.05, 0.1, 0.4);
    if (surface === 'sand') this.noiseHit(t, 'lowpass', 900, 0.7, v * 0.9, 0.11);
    else if (surface === 'wood') {
      this.noiseHit(t, 'bandpass', 700, 1.4, v * 0.8, 0.06);
      this.tone(t, 'sine', 160, 90, v * 0.6, 0.08);
    } else if (surface === 'grass') this.noiseHit(t, 'highpass', 2500, 0.5, v * 0.35, 0.07);
    else if (surface === 'water') this.noiseHit(t, 'bandpass', 1200, 0.6, v * 1.1, 0.25);
    else {
      this.noiseHit(t, 'bandpass', 2200 + Math.random() * 600, 1.2, v * 0.7, 0.045);
      this.tone(t, 'sine', 120, 70, v * 0.35, 0.05);
    }
  }
  splash() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = this.noiseHit(t, 'lowpass', 3000, 0.5, 0.6, 0.9);
    f.frequency.exponentialRampToValueAtTime(300, t + 0.9);
  }
  crash(strength) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = clamp(strength / 15, 0.2, 1);
    this.noiseHit(t, 'lowpass', 1800, 0.5, 0.7 * v, 0.35);
    this.tone(t, 'sine', 90, 40, 0.8 * v, 0.3);
    this.noiseHit(t + 0.02, 'highpass', 4000, 0.5, 0.25 * v, 0.25);
  }
  // a metal pole (or a bin) hitting the street
  clang(dist = 0, big = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = clamp(1 - dist / 90, 0, 1) * big;
    if (v <= 0.02) return;
    this.tone(t, 'triangle', 330, 240, 0.35 * v, 0.5);
    this.tone(t, 'square', 517, 470, 0.06 * v, 0.35);
    this.noiseHit(t, 'bandpass', 2200, 1.2, 0.4 * v, 0.2);
    this.tone(t, 'sine', 110, 50, 0.5 * v, 0.25);
  }
  bump() {
    if (!this.ctx) return;
    this.tone(this.ctx.currentTime, 'sine', 140, 80, 0.3, 0.12);
  }
  // gibberish voice for speech bubbles
  voice(pitch, dist) {
    if (!this.ctx) return;
    const v = clamp(1 - dist / 16, 0, 1) * 0.16;
    if (v <= 0.01) return;
    const c = this.ctx;
    let t = c.currentTime;
    const n = 4 + Math.floor(Math.random() * 6);
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator();
      o.type = 'triangle';
      const f = pitch * (0.85 + Math.random() * 0.35);
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * (Math.random() < 0.3 ? 1.25 : 0.92), t + 0.08);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 700 + Math.random() * 1200;
      bp.Q.value = 1.5;
      const g = c.createGain();
      o.connect(bp).connect(g).connect(this.sfx);
      const d = 0.06 + Math.random() * 0.06;
      this.env(g, t, 0.012, v * 2.4, d);
      o.start(t);
      o.stop(t + d + 0.05);
      t += d + 0.025 + Math.random() * 0.04;
    }
  }
  honk(dist) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = clamp(1 - dist / 60, 0, 1) * 0.12;
    for (const f of [392, 494]) this.tone(t, 'square', f, f, v, 0.35, this.sfx, 0.01);
  }

  // two chimes of a train far or near, a boat's horn, and wheels over a joint in the rails
  trainHorn(dist) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = clamp(1 - dist / 260, 0, 1) * 0.07;
    for (const [at, d] of [[0, 0.5], [0.65, 1.1]]) for (const f of [277, 330, 415]) this.tone(t + at, 'sawtooth', f, f * 0.995, v, d, this.sfx, 0.05);
  }
  boatHorn(small) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const f of small ? [330, 392] : [147, 185]) this.tone(t, 'sawtooth', f, f * 0.99, 0.1, small ? 0.5 : 1.3, this.sfx, 0.05);
  }
  clack(v) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const k of [0, 0.09]) this.noiseHit(t + k, 'lowpass', 420, 1, 0.16 * v, 0.06);
  }

  // police and crime
  alarm(dist) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = clamp(1 - dist / 70, 0, 1) * 0.07;
    for (let i = 0; i < 18; i++) this.tone(t + i * 0.25, 'square', i % 2 ? 1250 : 880, i % 2 ? 1250 : 880, v, 0.2, this.sfx, 0.01);
  }
  star() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'triangle', 880, 880, 0.16, 0.12);
    this.tone(t + 0.1, 'triangle', 1320, 1320, 0.16, 0.25);
  }
  busted() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 466, 415, 311].forEach((f, i) => this.tone(t + i * 0.24, 'triangle', f, f * (i === 3 ? 0.8 : 1), 0.2, i === 3 ? 0.7 : 0.2));
  }
  lost() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => this.tone(t + i * 0.11, 'triangle', f, f, 0.14, 0.18));
  }
  // thunder: a crack when it is close, then a long rumble
  thunder(dist = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = clamp(1.2 - dist, 0.25, 1);
    if (dist < 0.5) this.noiseHit(t, 'highpass', 1800, 0.5, 0.35 * k, 0.25);
    this.noiseHit(t + 0.05, 'lowpass', 260, 0.7, 0.9 * k, 2.6);
    this.noiseHit(t + 0.4, 'lowpass', 140, 0.7, 0.7 * k, 3.4);
    this.tone(t, 'sine', 60, 32, 0.5 * k, 2.2, this.sfx, 0.02);
  }
  // a bite or two (food from a shop)
  eat() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) this.noiseHit(t + 0.05 + i * 0.17, 'bandpass', 900 + Math.random() * 700, 1.2, 0.22, 0.07);
    this.tone(t + 0.62, 'sine', 380, 240, 0.12, 0.12);
  }
  grab() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'sine', 500, 1400, 0.22, 0.09);
    this.noiseHit(t, 'highpass', 3000, 0.7, 0.08, 0.06);
  }

  // weapons
  gun(kind, dist) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.pow(clamp(1 - dist / 260, 0.04, 1), 1.4);
    const far = dist > 40;
    if (kind === 'shotgun') {
      this.noiseHit(t, 'lowpass', far ? 700 : 1600, 0.5, 0.95 * v, 0.42);
      this.tone(t, 'sine', 95, 34, 0.9 * v, 0.32, this.sfx, 0.002);
      if (!far) this.noiseHit(t, 'highpass', 3500, 0.5, 0.25 * v, 0.08);
    } else if (kind === 'rifle') {
      if (!far) this.noiseHit(t, 'highpass', 2800, 0.7, 0.45 * v, 0.06);
      this.noiseHit(t, 'bandpass', far ? 600 : 1300, 0.6, 0.6 * v, 0.2);
      this.tone(t, 'sine', 120, 45, 0.55 * v, 0.16, this.sfx, 0.002);
    } else if (kind === 'smg') {
      this.noiseHit(t, 'bandpass', far ? 700 : 1700, 0.7, 0.42 * v, 0.08);
      this.tone(t, 'sine', 150, 60, 0.35 * v, 0.07, this.sfx, 0.002);
    } else if (kind === 'minigun') {
      this.noiseHit(t, 'bandpass', far ? 650 : 1500, 0.8, 0.36 * v, 0.06);
      this.tone(t, 'square', 110, 55, 0.08 * v, 0.04, this.sfx, 0.002);
    } else if (kind === 'revolver') {
      // a heavy bang that rolls on
      if (!far) this.noiseHit(t, 'highpass', 2600, 0.6, 0.4 * v, 0.07);
      this.noiseHit(t, 'bandpass', far ? 550 : 1300, 0.5, 0.8 * v, 0.3);
      this.tone(t, 'sine', 110, 36, 0.85 * v, 0.3, this.sfx, 0.002);
    } else if (kind === 'sniper') {
      // a sharp crack and a long echo down the streets
      this.noiseHit(t, 'highpass', 3200, 0.7, 0.6 * v, 0.06);
      this.noiseHit(t, 'bandpass', far ? 500 : 1100, 0.5, 0.85 * v, 0.35);
      this.tone(t, 'sine', 100, 30, 0.9 * v, 0.4, this.sfx, 0.002);
      for (let i = 1; i < 4; i++) this.noiseHit(t + 0.18 * i + Math.random() * 0.05, 'lowpass', 900 - i * 180, 0.6, (0.3 / i) * v, 0.3);
    } else if (kind === 'launcher') {
      // a hollow thunk
      this.tone(t, 'sine', 220, 70, 0.7 * v, 0.16, this.sfx, 0.002);
      this.noiseHit(t, 'lowpass', 900, 0.8, 0.4 * v, 0.12);
    } else if (kind === 'rpg') {
      // the launch, then the rocket motor hissing away
      this.noiseHit(t, 'lowpass', far ? 600 : 1400, 0.5, 0.9 * v, 0.35);
      this.tone(t, 'sine', 80, 40, 0.7 * v, 0.3, this.sfx, 0.002);
      const f = this.noiseHit(t + 0.05, 'bandpass', 2400, 0.9, 0.35 * v, 1.1);
      f.frequency.exponentialRampToValueAtTime(700, t + 1.1);
    } else {
      this.noiseHit(t, 'bandpass', far ? 650 : 1900, 0.6, 0.55 * v, 0.13);
      this.noiseHit(t, 'lowpass', 700, 0.6, 0.45 * v, 0.2);
      this.tone(t, 'sine', 140, 50, 0.5 * v, 0.12, this.sfx, 0.002);
    }
  }
  click(v = 1) {
    if (!this.ctx) return;
    this.noiseHit(this.ctx.currentTime, 'highpass', 3500, 1, 0.12 * v, 0.03);
  }
  ricochet(dist) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = clamp(1 - dist / 80, 0.1, 1) * 0.08;
    this.tone(t, 'sine', 2600 + Math.random() * 1200, 900, v, 0.18);
  }
  whoosh() {
    if (!this.ctx) return;
    const f = this.noiseHit(this.ctx.currentTime, 'bandpass', 600, 1.2, 0.12, 0.14);
    f.frequency.exponentialRampToValueAtTime(1800, this.ctx.currentTime + 0.12);
  }
  // the bat: a wooden bonk (a clang off a car)
  bonk(metal = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (metal) {
      this.tone(t, 'triangle', 620, 380, 0.3, 0.25);
      this.noiseHit(t, 'bandpass', 2400, 2, 0.25, 0.12);
    } else {
      this.tone(t, 'sine', 420, 160, 0.5, 0.12);
      this.tone(t, 'triangle', 900, 500, 0.12, 0.06);
      this.noiseHit(t, 'lowpass', 1600, 0.7, 0.3, 0.07);
    }
  }
  // a grenade bouncing on the street
  clink(dist = 0) {
    if (!this.ctx) return;
    const v = clamp(1 - dist / 50, 0, 1);
    if (v <= 0) return;
    this.tone(this.ctx.currentTime, 'triangle', 1800 + Math.random() * 600, 1200, 0.08 * v, 0.06);
  }
  // the minigun's barrels winding up and down (v: 0..1)
  spin(v) {
    if (!this.ctx) return;
    if (!this.spinO) {
      if (v <= 0.01) return;
      const c = this.ctx;
      this.spinO = c.createOscillator();
      this.spinO.type = 'sawtooth';
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 900;
      f.Q.value = 1.2;
      this.spinG = c.createGain();
      this.spinG.gain.value = 0;
      this.spinO.connect(f).connect(this.spinG).connect(this.sfx);
      this.spinO.start();
    }
    const t = this.ctx.currentTime;
    this.spinO.frequency.setTargetAtTime(40 + v * 150, t, 0.05);
    this.spinG.gain.setTargetAtTime(v * 0.09, t, 0.05);
  }
  // ka-ching: the till (buying something, or the money from a robbery)
  cash() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noiseHit(t, 'highpass', 4000, 0.8, 0.12, 0.05);
    this.tone(t + 0.05, 'triangle', 1568, 1568, 0.12, 0.08);
    this.tone(t + 0.12, 'triangle', 2093, 2093, 0.14, 0.35);
    this.tone(t + 0.12, 'sine', 3136, 3136, 0.05, 0.3);
  }
  // the shop's alarm bell
  bell(secs = 6) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < secs * 14; i++) this.tone(t + i / 14, 'square', 1900, 1900, 0.035, 0.05, this.sfx, 0.002);
  }
  // no money: a dull buzz
  nope() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'square', 180, 150, 0.06, 0.18);
  }
  punch() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'sine', 160, 55, 0.6, 0.12);
    this.noiseHit(t, 'lowpass', 1200, 0.7, 0.35, 0.08);
  }
  // an explosion: a sharp crack, a deep blast that rolls on, a thump you feel, bits clattering down
  // and the fire crackling (far away it comes later, softer and duller)
  // a building coming down: a deep roar that rolls on for seconds, with concrete cracking in it
  collapse(dist, size = 1) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + Math.min(dist / 340, 2.5);
    const v = Math.pow(clamp(1 - dist / 1000, 0.04, 1), 1.1) * clamp(size, 0.35, 1.3), dull = clamp(1 - dist / 500, 0.2, 1);
    const dur = 3.5 + size * 3;
    const long = (buf, f0, f1, peak, a) => {
      const s = c.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.6;
      f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = c.createGain();
      s.connect(f).connect(g).connect(this.sfx);
      this.env(g, t, a, peak, dur);
      s.start(t, Math.random() * 2);
      s.stop(t + a + dur + 0.1);
    };
    long(this.brownNoise, 380, 90, 1.4 * v, 0.5);
    long(this.white, 1400 * dull, 160, 0.45 * v, 0.8);
    this.tone(t, 'sine', 48, 24, 0.9 * v, dur * 0.7, this.sfx, 0.4);
    for (let i = 0; i < 22; i++) this.noiseHit(t + Math.random() * dur * 0.85, 'bandpass', 250 + Math.random() * 2200 * dull, 1.6, (0.08 + Math.random() * 0.16) * v, 0.05 + Math.random() * 0.18);
  }
  boom(dist) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + Math.min(dist / 340, 1.2);
    const v = Math.pow(clamp(1 - dist / 450, 0.05, 1), 1.2), dull = clamp(1 - dist / 300, 0.25, 1);
    const long = (buf, type, f0, f1, q, peak, a, dur) => {
      const s = c.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      const f = c.createBiquadFilter();
      f.type = type;
      f.Q.value = q;
      f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = c.createGain();
      s.connect(f).connect(g).connect(this.sfx);
      this.env(g, t, a, peak, dur);
      s.start(t, Math.random() * 2);
      s.stop(t + a + dur + 0.1);
    };
    this.noiseHit(t, 'lowpass', 7000 * dull, 0.5, 0.9 * v, 0.18);
    long(this.white, 'lowpass', 3200 * dull, 110, 0.5, 1.25 * v, 0.004, 3.4);
    long(this.brownNoise, 'lowpass', 420, 60, 0.7, 0.9 * v, 0.12, 4.5);
    this.tone(t, 'sine', 68, 20, 1.4 * v, 1.8, this.sfx, 0.004);
    this.tone(t + 0.02, 'triangle', 110, 35, 0.35 * v, 0.6, this.sfx, 0.003);
    for (let i = 0; i < 10; i++) this.noiseHit(t + 0.35 + Math.random() * 2.2, 'bandpass', 1200 + Math.random() * 2500, 2, 0.1 * v * dull, 0.04 + Math.random() * 0.05);
    for (let i = 0; i < 14; i++) this.noiseHit(t + 0.8 + Math.random() * 3, 'highpass', 2500 + Math.random() * 2000, 1, 0.05 * v * dull, 0.015);
  }
  hurt() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'sine', 210, 120, 0.35, 0.12);
    this.noiseHit(t, 'lowpass', 900, 0.8, 0.25, 0.09);
  }
  // a hit, a deep slow boom, two heartbeats and a dark chord that swells in under the title
  die() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, D = this.dry;
    this.noiseHit(t, 'lowpass', 1400, 0.8, 0.5, 0.12, D);
    this.tone(t, 'sine', 95, 28, 0.9, 2.2, D, 0.01);
    this.tone(t + 0.02, 'triangle', 150, 45, 0.25, 1.2, D, 0.01);
    for (const h of [0.75, 1.05, 2.0, 2.3, 3.4, 3.7]) {
      const v = h > 3 ? 0.35 : h > 1.9 ? 0.5 : 0.65;
      this.tone(t + h, 'sine', 70, 42, v, 0.16, D, 0.008);
      this.noiseHit(t + h, 'lowpass', 220, 0.7, v * 0.4, 0.1, D);
    }
    // the chord: slow attack, long tail
    const chord = (f, peak, at, dur) => {
      const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
      o.type = 'sawtooth';
      o2.type = 'sawtooth';
      o.frequency.value = f;
      o2.frequency.value = f * 1.006;
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(300, at);
      lp.frequency.linearRampToValueAtTime(1100, at + 2.2);
      lp.frequency.linearRampToValueAtTime(350, at + dur);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(peak, at + 1.6);
      g.gain.setTargetAtTime(0, at + dur - 1.8, 0.5);
      o.connect(lp);
      o2.connect(lp);
      lp.connect(g).connect(D);
      o.start(at);
      o2.start(at);
      o.stop(at + dur + 1);
      o2.stop(at + dur + 1);
    };
    for (const f of [73.4, 110, 130.8, 174.6]) chord(f, 0.045, t + 0.9, 5.4);
    this.tone(t + 1.2, 'sine', 587, 523, 0.05, 3.5, D, 1.2);
  }
  // a door: the latch and a creak (opening), or a thud (shutting)
  door(open, dist = 0) {
    if (!this.ctx || dist > 30) return;
    const t = this.ctx.currentTime, v = 1 / (1 + dist * 0.15);
    if (open) {
      this.noiseHit(t, 'bandpass', 2600, 4, 0.1 * v, 0.05);
      this.tone(t + 0.06, 'sawtooth', 210, 150, 0.018 * v, 0.35, this.sfx, 0.06);
    } else {
      this.noiseHit(t, 'lowpass', 260, 0.8, 0.32 * v, 0.16);
      this.tone(t, 'sine', 95, 60, 0.18 * v, 0.14);
      this.noiseHit(t + 0.02, 'bandpass', 2200, 5, 0.06 * v, 0.04);
    }
  }
  // the lift is here
  // the race countdown: three short beeps and a high one for GO
  beep(go = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'square', go ? 1760 : 880, go ? 1760 : 880, 0.07, go ? 0.5 : 0.16, this.sfx, 0.003);
    this.tone(t, 'sine', go ? 3520 : 1760, go ? 3520 : 1760, 0.03, go ? 0.4 : 0.12, this.sfx, 0.003);
  }
  ding() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'sine', 1318, 1318, 0.12, 0.9, this.sfx, 0.004);
    this.tone(t, 'sine', 2636, 2636, 0.025, 0.5, this.sfx, 0.004);
  }
  // footsteps up or down a flight of stairs
  stairs() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) this.noiseHit(t + i * 0.13, 'lowpass', 420, 1, 0.12, 0.07);
  }
  pickup() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [659, 880, 1319].forEach((f, i) => this.tone(t + i * 0.07, 'triangle', f, f, 0.14, 0.14));
  }
  // ------------------------------------------------------------------ the story and the air force
  // mission passed: a bright little fanfare
  fanfare() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1047].forEach((f, i) => {
      this.tone(t + i * 0.11, 'square', f, f, 0.05, 0.18);
      this.tone(t + i * 0.11, 'triangle', f, f, 0.12, 0.22);
    });
    this.tone(t + 0.46, 'triangle', 1047, 1047, 0.14, 0.9);
    this.tone(t + 0.46, 'square', 1568, 1568, 0.035, 0.7);
    this.noiseHit(t + 0.46, 'highpass', 6000, 0.7, 0.05, 0.5);
  }
  // mission failed: down it goes
  failTone() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [392, 330, 262].forEach((f, i) => this.tone(t + i * 0.2, 'triangle', f, f * 0.98, 0.14, 0.3));
    this.tone(t + 0.6, 'sawtooth', 196, 98, 0.05, 0.9);
  }
  // a new mission: a short sting
  sting() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'triangle', 392, 392, 0.1, 0.16);
    this.tone(t + 0.13, 'triangle', 587, 587, 0.11, 0.5);
    this.tone(t + 0.13, 'sine', 1175, 1175, 0.03, 0.4);
  }
  // the car radio: a burst of static as you turn the dial, a soft hiss while it tunes in
  dial() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noiseHit(t, 'bandpass', 2600, 0.7, 0.12 * this.musicVol + 0.02, 0.22, this.master);
    this.tone(t, 'square', 2400, 2400, 0.012, 0.03, this.master, 0.002);
  }
  setHiss(v) {
    this.hissLevel = v;
  }
  // a radio call starts: a click and a breath of static
  radio() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.noiseHit(t, 'highpass', 3000, 1, 0.1, 0.03);
    this.noiseHit(t + 0.02, 'bandpass', 2200, 0.8, 0.05, 0.25);
  }
  // the missile seeker: slow beeps while it looks for the target, a steady high tone once it has it
  lockTone(locked) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'square', locked ? 1760 : 1175, locked ? 1760 : 1175, 0.035, locked ? 0.09 : 0.06, this.sfx, 0.002);
  }
  // somebody has a missile on you
  warnTone() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 'sawtooth', 1320, 1320, 0.05, 0.08, this.sfx, 0.002);
    this.tone(t + 0.1, 'sawtooth', 990, 990, 0.05, 0.08, this.sfx, 0.002);
  }
  // a missile leaves the rail
  missile(dist = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.pow(clamp(1 - dist / 900, 0.05, 1), 1.2);
    this.noiseHit(t, 'lowpass', 1800, 0.6, 0.6 * v, 0.25);
    const f = this.noiseHit(t + 0.04, 'bandpass', 3000, 0.9, 0.3 * v, 1.4);
    f.frequency.exponentialRampToValueAtTime(600, t + 1.4);
  }
  // flares: a row of pops and a hiss
  flare() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 6; i++) this.noiseHit(t + i * 0.07, 'bandpass', 2600, 1.2, 0.16, 0.06);
    this.noiseHit(t, 'highpass', 4500, 0.7, 0.06, 0.8);
  }
  // the fighter's cannon: a very fast, deep buzz
  cannon(dist = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.pow(clamp(1 - dist / 700, 0.04, 1), 1.3);
    this.noiseHit(t, 'bandpass', 900, 0.9, 0.5 * v, 0.07);
    this.tone(t, 'square', 80, 55, 0.12 * v, 0.06, this.sfx, 0.002);
  }
  respawn() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [392, 523, 659, 784].forEach((f, i) => this.tone(t + i * 0.1, 'triangle', f, f, 0.13, 0.2));
  }

  // ------------------------------------------------------------------ continuous sounds
  update(dt, s) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const set = (param, v, tc = 0.3) => param.setTargetAtTime(v, t, tc);
    const day = 1 - s.night;
    // the city: louder downtown in the day, quiet on the beach
    const urban = clamp(1 - (s.x - 200) / 80, 0.15, 1);
    set(this.cityHum.g.gain, (0.05 + 0.07 * day) * urban * (s.inCar ? 0.5 : 1));
    set(this.traffic.g.gain, clamp(1 - s.trafficDist / 40, 0, 1) * 0.12 * (s.inCar ? 0.4 : 1));
    this.traffic.f.frequency.setTargetAtTime(500 + clamp(1 - s.trafficDist / 40, 0, 1) * 500, t, 0.3);
    // waves breaking: slow swells
    this.waveT += dt;
    const beach = clamp(1 - Math.abs(s.x - 326) / 120, 0, 1);
    const swell = 0.55 + 0.45 * Math.pow(Math.sin(this.waveT * 0.85) * 0.5 + 0.5, 3);
    set(this.ocean.g.gain, beach * 0.32 * swell * (s.inCar ? 0.5 : 1), 0.2);
    set(this.surf.g.gain, beach * 0.07 * swell * swell, 0.2);
    // rain (muffled indoors), and more wind in a storm
    const rain = s.rain || 0, cover = s.indoors ? 0.25 : 1;
    set(this.rainHiss.g.gain, rain * 0.09 * cover * (s.inCar ? 0.6 : 1), 0.4);
    set(this.rainLow.g.gain, rain * (s.inCar ? 0.2 : 0.09) * cover, 0.4);
    set(this.wind.g.gain, (s.storm || 0) * 0.05 * cover + 0.012 + beach * 0.02 + (s.underwater ? 0 : 0) + (s.inCar ? Math.min(Math.abs(s.carV) / 40, 1) * 0.05 : 0));

    // birds and gulls by day, crickets at night
    this.chirpT -= dt;
    if (this.chirpT < 0 && day > 0.4 && !s.inCar) {
      this.chirpT = 1.5 + Math.random() * 5;
      const n = 2 + Math.floor(Math.random() * 5), f = 2800 + Math.random() * 2200;
      for (let i = 0; i < n; i++) this.tone(t + i * 0.09, 'sine', f * (1 + Math.random() * 0.15), f * 1.3, 0.025 * urban + 0.01, 0.06);
    }
    this.gullT -= dt;
    if (this.gullT < 0 && day > 0.4 && beach > 0.2) {
      this.gullT = 4 + Math.random() * 9;
      for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) this.tone(t + i * 0.32, 'sawtooth', 1300, 820, 0.035 * beach, 0.26);
    }
    this.cricketT -= dt;
    if (this.cricketT < 0 && s.night > 0.6 && !s.inCar) {
      this.cricketT = 0.4 + Math.random() * 0.8;
      const f = 4300 + Math.random() * 600;
      for (let i = 0; i < 3; i++) this.tone(t + i * 0.045, 'sine', f, f, 0.012 * (1 - beach * 0.5), 0.025);
    }

    // engine
    if (s.inCar) {
      const v = Math.min(Math.abs(s.carV), 56 + Math.abs(s.carV) * 0.08); // (or it would scream at 500 km/h)
      const gear = Math.min(5, Math.floor(v / 9));
      const rpm = 0.25 + ((v - gear * 9) / 9) * 0.55 + gear * 0.05 + s.throttle * 0.15;
      const f = 34 + rpm * 70;
      this.engO[0].frequency.setTargetAtTime(f, t, 0.05);
      this.engO[1].frequency.setTargetAtTime(f * 0.5, t, 0.05);
      this.engO[2].frequency.setTargetAtTime(f * 0.5, t, 0.05);
      set(this.engF.frequency, 380 + s.throttle * 900 + v * 15, 0.08);
      set(this.eng.gain, 0.13 + s.throttle * 0.08, 0.08);
      set(this.squeal.g.gain, s.skid ? 0.06 : 0, 0.05);
    } else if (s.prop !== null && s.prop !== undefined) {
      // a light aircraft: a steady buzz that rises with the throttle
      const f = 46 + s.prop * 46;
      this.engO[0].frequency.setTargetAtTime(f, t, 0.2);
      this.engO[1].frequency.setTargetAtTime(f * 0.5, t, 0.2);
      this.engO[2].frequency.setTargetAtTime(f * 2, t, 0.2);
      set(this.engF.frequency, 500 + s.prop * 1200, 0.2);
      set(this.eng.gain, 0.11 + s.prop * 0.07, 0.2);
      set(this.squeal.g.gain, 0, 0.05);
    } else {
      set(this.eng.gain, 0, 0.15);
      set(this.squeal.g.gain, 0, 0.05);
    }
    const jet = s.jet || 0;
    set(this.jetRoar.g.gain, jet * 0.6, 0.4);
    set(this.jetWhine.g.gain, jet * 0.035 * (0.4 + (s.jetPitch || 0)), 0.4);
    this.jetWhine.f.frequency.setTargetAtTime(1700 + (s.jetPitch || 0) * 1500, t, 0.5);
    set(this.hornG.gain, s.horn ? 0.14 : 0, 0.02);
    // sirens: a slow wail, a fast yelp when they are right behind you
    const sd = s.siren === undefined ? 999 : s.siren;
    if (sd < 160) {
      const close = sd < 25 ? 1 : 0;
      this.sirenPh += dt / (close ? 0.32 : 2.6);
      const k = 0.5 - 0.5 * Math.cos(this.sirenPh * Math.PI * 2);
      const f = close ? 900 + 600 * k : 640 + 560 * k;
      this.sirenO[0].frequency.setTargetAtTime(f, t, 0.01);
      this.sirenO[1].frequency.setTargetAtTime(f, t, 0.01);
      set(this.sirenG.gain, Math.pow(clamp(1 - sd / 160, 0, 1), 1.6) * 0.055 * (s.inCar && sd > 1 ? 0.7 : 1), 0.1);
    } else set(this.sirenG.gain, 0, 0.2);
    const hd = s.heli === undefined ? 999 : s.heli;
    set(this.heli.g.gain, hd < 250 ? Math.pow(clamp(1 - hd / 250, 0, 1), 1.3) * 0.5 : 0, 0.3);

    // music: the car radio (on Palmera FM, the station made right here), or the beach bar at night
    const bar = s.barDist !== undefined ? clamp(1 - s.barDist / 70, 0, 1) * s.party : 0;
    const want = s.carMusic ? s.carMusic : bar;
    set(this.hiss.g.gain, this.hissLevel * (0.25 + this.musicVol * 0.5) * 0.05, 0.08);
    set(this.music.gain, want * this.musicVol * 0.55, 0.4);
    set(this.musicF.frequency, s.inCar || s.carMusic ? 16000 : lerp(500, 6000, bar), 0.3);
    if (want > 0.01) this.schedule();
    else {
      this.nextT = t + 0.05;
      this.beat = undefined;
    }
    if (want > 0.01) this.beat = this.step / 4 + (t - this.nextT) * (this.bpm / 60);
  }

  schedule() {
    const c = this.ctx;
    const spb = 60 / this.bpm / 4; // sixteenth notes
    while (this.nextT < c.currentTime + 0.12) {
      this.play16(this.step, this.nextT, spb);
      this.nextT += spb;
      this.step++;
      if (this.step % 256 === 0) this.newSong();
    }
  }

  play16(step, t, spb) {
    const m = this.music;
    const bar = Math.floor(step / 16);
    const s16 = step % 16;
    const prog = this.prog[Math.floor(bar / 8) % 2];
    const chord = CHORDS[prog + (bar % 4)];
    // drums
    if (s16 % 4 === 0) this.tone(t, 'sine', 150, 45, 0.9, 0.28, m);
    if (s16 === 4 || s16 === 12) {
      this.noiseHit(t, 'bandpass', 1800, 0.7, 0.5, 0.22, m);
      this.noiseHit(t, 'bandpass', 1800, 0.7, 0.18, 0.22, this.echo);
      this.tone(t, 'triangle', 220, 160, 0.25, 0.1, m);
    }
    if (s16 % 2 === 0) this.noiseHit(t, 'highpass', 8000, 0.7, s16 % 4 === 2 ? 0.16 : 0.07, 0.04, m);
    // bass: driving eighths
    if (s16 % 2 === 0) {
      const root = chord[0] - 24 + (s16 === 14 ? 12 : 0);
      this.synth(t, 'sawtooth', mtof(root), 0.28, spb * 1.6, 500, m);
    }
    // pad on each bar
    if (s16 === 0)
      for (const n of chord) {
        this.synth(t, 'sawtooth', mtof(n) * 1.003, 0.05, spb * 15, 1400, m, 0.25);
        this.synth(t, 'sawtooth', mtof(n) * 0.997, 0.05, spb * 15, 1400, m, 0.25);
      }
    // arpeggio
    if (bar % 8 >= 2 && s16 % 2 === 1) {
      const n = chord[(s16 >> 1) % 3] + 12;
      this.synth(t, 'square', mtof(n), 0.05, spb * 0.9, 2600, m);
    }
    // lead melody in the second half of each song section
    if (bar % 8 >= 4 && s16 % 4 === 0) {
      const note = this.lead[(bar % 4) * 4 + s16 / 4 + (bar % 8 >= 6 ? 16 : 0)];
      if (note !== null && note !== undefined) {
        this.synth(t, 'sawtooth', mtof(69 + note), 0.07, spb * 3.5, 3200, m, 0.02);
        this.synth(t, 'sawtooth', mtof(69 + note), 0.03, spb * 3.5, 3200, this.echo, 0.02);
      }
    }
  }
  synth(t, type, f, peak, dur, cutoff, dest, a = 0.005) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const fl = c.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.setValueAtTime(cutoff, t);
    fl.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.3), t + a + dur);
    const g = c.createGain();
    o.connect(fl).connect(g).connect(dest);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + a + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dur);
    o.start(t);
    o.stop(t + a + dur + 0.05);
  }
}
