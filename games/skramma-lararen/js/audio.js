// All sounds are made with the Web Audio API – no sound files to download.
let ctx = null;
let master;
let sfxGain;
let musicGain;
let ambGain;
let noiseBuf = null;
export const audioState = { muted: false, music: true, voices: true, chase: 0 };

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = audioState.muted ? 0 : 0.9;
  master.connect(ctx.destination);
  sfxGain = ctx.createGain();
  sfxGain.gain.value = 0.8;
  sfxGain.connect(master);
  musicGain = ctx.createGain();
  musicGain.gain.value = 0;
  musicGain.connect(master);
  ambGain = ctx.createGain();
  ambGain.gain.value = 0.0;
  ambGain.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // iOS: play a silent buffer inside the tap to unlock audio
  const b = ctx.createBufferSource();
  b.buffer = ctx.createBuffer(1, 1, 22050);
  b.connect(master);
  b.start(0);
  startAmbience();
  startMusic();
  // the voices need to be "unlocked" by a tap too
  try {
    if (window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    }
  } catch (e) {}
}

export function resumeAudio() {
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

export function setMuted(m) {
  audioState.muted = m;
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05);
}
export function setMusic(on) {
  audioState.music = on;
}

const now = () => ctx.currentTime;

function env(g, t, a, peak, dec, end) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, end || 0.0001), t + a + dec);
}

function noise(t, dur, filterType, freq, q, vol, dest) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.frequency.value = freq;
  f.Q.value = q || 1;
  const g = ctx.createGain();
  src.connect(f).connect(g).connect(dest || sfxGain);
  env(g, t, 0.005, vol, dur);
  src.start(t, Math.random() * 0.5, dur + 0.1);
  return { src, f, g };
}

function tone(t, type, f0, f1, dur, vol, dest) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  o.connect(g).connect(dest || sfxGain);
  env(g, t, 0.01, vol, dur);
  o.start(t);
  o.stop(t + dur + 0.05);
  return { o, g };
}

export const sfx = {
  step(sneak, vol) {
    if (!ctx) return;
    const v = (vol === undefined ? 1 : vol) * (sneak ? 0.05 : 0.16);
    if (v < 0.005) return;
    noise(now(), 0.07, 'bandpass', 900 + Math.random() * 500, 1.5, v);
    tone(now(), 'sine', 120, 70, 0.06, v * 0.6);
  },
  crash(size, vol) {
    if (!ctx) return;
    const t = now();
    const v = vol === undefined ? 1 : vol;
    const big = size === 'large' ? 1 : size === 'medium' ? 0.65 : 0.35;
    noise(t, 0.25 + big * 0.5, 'lowpass', 1400 + big * 800, 0.7, 0.5 * v * (0.5 + big));
    tone(t, 'sine', 160 - big * 80, 40, 0.3 + big * 0.3, 0.55 * v * big);
    // clatter
    for (let i = 0; i < 3 + big * 6; i++) {
      const tt = t + 0.05 + Math.random() * (0.2 + big * 0.5);
      noise(tt, 0.05, 'bandpass', 2000 + Math.random() * 3000, 6, 0.12 * v);
    }
  },
  scream(pitch, vol) {
    if (!ctx) return;
    const t = now();
    const v = vol === undefined ? 1 : vol;
    const base = 260 * (pitch || 1);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(base, t);
    o.frequency.exponentialRampToValueAtTime(base * 2.1, t + 0.12);
    o.frequency.exponentialRampToValueAtTime(base * 1.6, t + 0.7);
    o.frequency.exponentialRampToValueAtTime(base * 0.9, t + 1.0);
    const vib = ctx.createOscillator();
    vib.frequency.value = 7;
    const vg = ctx.createGain();
    vg.gain.value = base * 0.06;
    vib.connect(vg).connect(o.frequency);
    const g = ctx.createGain();
    // vowel "AAA": two formants
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.value = 800;
    f1.Q.value = 5;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.value = 1250;
    f2.Q.value = 6;
    o.connect(f1).connect(g);
    o.connect(f2).connect(g);
    g.connect(sfxGain);
    env(g, t, 0.04, 0.9 * v, 1.0);
    o.start(t);
    vib.start(t);
    o.stop(t + 1.1);
    vib.stop(t + 1.1);
  },
  boo() {
    if (!ctx) return;
    const t = now();
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.45);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 600;
    f.Q.value = 4;
    const g = ctx.createGain();
    o.connect(f).connect(g).connect(sfxGain);
    env(g, t, 0.03, 0.6, 0.5);
    o.start(t);
    o.stop(t + 0.6);
  },
  whistle(vol) {
    if (!ctx) return;
    const t = now();
    const v = vol === undefined ? 1 : vol;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 2900;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 28;
    const lg = ctx.createGain();
    lg.gain.value = 180;
    lfo.connect(lg).connect(o.frequency);
    const g = ctx.createGain();
    o.connect(g).connect(sfxGain);
    env(g, t, 0.01, 0.25 * v, 0.7);
    o.start(t);
    lfo.start(t);
    o.stop(t + 0.8);
    lfo.stop(t + 0.8);
  },
  door(open, vol) {
    if (!ctx) return;
    const t = now();
    const v = (vol === undefined ? 1 : vol) * 0.5;
    if (v < 0.01) return;
    if (open) {
      tone(t, 'triangle', 300, 520, 0.25, 0.05 * v);
      noise(t, 0.12, 'bandpass', 600, 2, 0.12 * v);
    } else {
      tone(t, 'sine', 110, 55, 0.18, 0.5 * v);
      noise(t, 0.08, 'lowpass', 500, 1, 0.3 * v);
    }
  },
  fart(vol) {
    if (!ctx) return;
    const t = now();
    const v = vol === undefined ? 1 : vol;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(95, t);
    o.frequency.linearRampToValueAtTime(70, t + 0.9);
    const am = ctx.createOscillator();
    am.frequency.value = 23;
    const amg = ctx.createGain();
    amg.gain.value = 25;
    am.connect(amg).connect(o.frequency);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    const g = ctx.createGain();
    o.connect(f).connect(g).connect(sfxGain);
    env(g, t, 0.02, 0.7 * v, 0.9);
    o.start(t);
    am.start(t);
    o.stop(t + 1);
    am.stop(t + 1);
  },
  spit(vol) {
    if (!ctx) return;
    const t = now();
    const v = vol === undefined ? 1 : vol;
    noise(t, 0.18, 'highpass', 2500, 1, 0.5 * v);
    tone(t, 'square', 600, 200, 0.12, 0.08 * v);
  },
  caught() {
    if (!ctx) return;
    const t = now();
    const notes = [392, 370, 349, 330];
    notes.forEach((f, i) => {
      const dur = i === 3 ? 0.9 : 0.32;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t + i * 0.36);
      if (i === 3) {
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 6;
        const lg = ctx.createGain();
        lg.gain.value = 10;
        lfo.connect(lg).connect(o.frequency);
        lfo.start(t + i * 0.36);
        lfo.stop(t + i * 0.36 + dur);
      }
      const fl = ctx.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = 1100;
      const g = ctx.createGain();
      o.connect(fl).connect(g).connect(sfxGain);
      env(g, t + i * 0.36, 0.03, 0.28, dur);
      o.start(t + i * 0.36);
      o.stop(t + i * 0.36 + dur + 0.05);
    });
  },
  star() {
    if (!ctx) return;
    const t = now();
    [784, 988, 1175, 1568].forEach((f, i) => tone(t + i * 0.07, 'triangle', f, f, 0.25, 0.18));
  },
  coinLoss() {
    if (!ctx) return;
    const t = now();
    tone(t, 'square', 660, 220, 0.35, 0.09);
    tone(t + 0.12, 'square', 440, 110, 0.4, 0.07);
  },
  alert() {
    if (!ctx) return;
    const t = now();
    tone(t, 'square', 523, 523, 0.12, 0.12);
    tone(t + 0.14, 'square', 784, 784, 0.2, 0.12);
  },
  hide() {
    if (!ctx) return;
    const t = now();
    tone(t, 'sine', 140, 60, 0.2, 0.4);
    noise(t, 0.1, 'lowpass', 700, 1, 0.2);
  },
  prank() {
    if (!ctx) return;
    const t = now();
    tone(t, 'triangle', 520, 780, 0.12, 0.15);
    tone(t + 0.12, 'triangle', 780, 1040, 0.15, 0.15);
  },
  win() {
    if (!ctx) return;
    const t = now();
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(t + i * 0.13, 'square', f, f, i === 6 ? 0.8 : 0.16, 0.12));
  },
  lose() {
    if (!ctx) return;
    sfx.caught();
  },
  bell() {
    if (!ctx) return;
    const t = now();
    for (let i = 0; i < 8; i++) tone(t + i * 0.09, 'triangle', 1800, 1700, 0.08, 0.03);
  },
  mission() {
    if (!ctx) return;
    const t = now();
    [659, 784, 988, 1319].forEach((f, i) => tone(t + i * 0.09, 'square', f, f, i === 3 ? 0.35 : 0.1, 0.1));
  },
  crayon() {
    if (!ctx) return;
    const t = now();
    [1047, 1319, 1568, 2093].forEach((f, i) => tone(t + i * 0.06, 'sine', f, f * 1.01, 0.3, 0.14));
  },
  alarm() {
    if (!ctx) return;
    const t = now();
    tone(t, 'square', 880, 880, 0.18, 0.05);
    tone(t + 0.22, 'square', 660, 660, 0.18, 0.05);
  },
  combo(n) {
    if (!ctx) return;
    const t = now();
    for (let i = 0; i < Math.min(5, n); i++) tone(t + i * 0.05, 'triangle', 523 * Math.pow(1.122, i + n), 523 * Math.pow(1.122, i + n), 0.12, 0.12);
  },
  click() {
    if (!ctx) return;
    tone(now(), 'triangle', 880, 660, 0.06, 0.08);
  },
  // ------------------------------------------------ the schoolyard matches
  kick(vol, hard) {
    if (!ctx) return;
    const t = now();
    const v = vol === undefined ? 1 : vol;
    if (v < 0.02) return;
    tone(t, 'sine', hard ? 190 : 150, 55, 0.09, 0.5 * v);
    noise(t, 0.05, 'lowpass', hard ? 1600 : 900, 0.8, 0.35 * v);
    if (hard) noise(t, 0.03, 'bandpass', 2600, 2, 0.12 * v);
  },
  bounce(vol, basket) {
    if (!ctx) return;
    const t = now();
    const v = vol === undefined ? 1 : vol;
    if (v < 0.02) return;
    tone(t, 'sine', basket ? 120 : 95, 60, 0.08, 0.35 * v);
    if (basket) tone(t, 'triangle', 560, 480, 0.05, 0.05 * v);
    noise(t, 0.04, 'bandpass', basket ? 420 : 300, 2, 0.12 * v);
  },
  swish() {
    if (!ctx) return;
    const t = now();
    const n = noise(t, 0.32, 'bandpass', 4200, 0.7, 0.16);
    n.f.frequency.exponentialRampToValueAtTime(2200, t + 0.3);
  },
  rim(vol) {
    if (!ctx) return;
    const t = now();
    const v = vol === undefined ? 1 : vol;
    [620, 1310, 1985].forEach((f, i) => tone(t, i ? 'triangle' : 'square', f, f * 0.995, 0.3 + i * 0.08, (i ? 0.05 : 0.04) * v));
    noise(t, 0.04, 'highpass', 3000, 1, 0.08 * v);
  },
  board(vol) {
    if (!ctx) return;
    const t = now();
    const v = vol === undefined ? 1 : vol;
    tone(t, 'sine', 210, 120, 0.12, 0.3 * v);
    noise(t, 0.06, 'bandpass', 900, 1.5, 0.15 * v);
  },
  // kids cheering (good = your team scored)
  cheer(good) {
    if (!ctx) return;
    const t = now();
    const g = ctx.createGain();
    g.connect(sfxGain);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(good ? 0.34 : 0.16, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (good ? 2.0 : 1.2));
    for (const [f, q] of [[1300, 0.8], [2400, 1.2], [700, 0.7]]) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const fl = ctx.createBiquadFilter();
      fl.type = 'bandpass';
      fl.frequency.value = f;
      fl.Q.value = q;
      src.connect(fl).connect(g);
      src.start(t, Math.random() * 0.4, 2.2);
    }
    if (good) [523, 659, 784].forEach((f, i) => tone(t + 0.1 + i * 0.12, 'triangle', f, f * 1.02, 0.35, 0.06));
  },
  groan() {
    if (!ctx) return;
    const t = now();
    for (const f of [260, 330]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.8);
      const fl = ctx.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = 900;
      const g = ctx.createGain();
      o.connect(fl).connect(g).connect(sfxGain);
      env(g, t, 0.08, 0.05, 0.8);
      o.start(t);
      o.stop(t + 1);
    }
  },
};

// --------------------------------------------------------------------- ambience & music
function startAmbience() {
  // distant chatter: band-passed noise that slowly swells
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 500;
  f.Q.value = 0.8;
  const g = ctx.createGain();
  g.gain.value = 0.05;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.13;
  const lg = ctx.createGain();
  lg.gain.value = 0.03;
  lfo.connect(lg).connect(g.gain);
  src.connect(f).connect(g).connect(ambGain);
  src.start();
  lfo.start();
}

export function setAmbience(on) {
  if (!ctx) return;
  ambGain.gain.setTargetAtTime(on ? 0.6 : 0, ctx.currentTime, 0.5);
}

let musicTimer = null;
let step = 0;
let nextT = 0;
const BPM = 156;
const BASS = [41, 41, 53, 41, 44, 44, 56, 44, 46, 46, 58, 46, 44, 43, 42, 41];
const LEAD = [65, 0, 68, 0, 70, 68, 65, 0, 63, 0, 65, 0, 68, 0, 0, 0, 65, 0, 68, 0, 70, 72, 73, 72, 70, 68, 65, 63, 65, 0, 0, 0];
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

function startMusic() {
  nextT = ctx.currentTime + 0.1;
  musicTimer = setInterval(scheduleMusic, 60);
}

function scheduleMusic() {
  if (!ctx) return;
  const target = audioState.music && audioState.chase > 0 ? 0.32 * audioState.chase : 0;
  musicGain.gain.setTargetAtTime(target, ctx.currentTime, 0.4);
  const sixteenth = 60 / BPM / 4;
  while (nextT < ctx.currentTime + 0.25) {
    if (musicGain.gain.value > 0.003 || target > 0) {
      const s = step % 32;
      if (s % 2 === 0) {
        const b = BASS[(s / 2) % 16];
        tone(nextT, 'square', midi(b), midi(b), sixteenth * 1.6, 0.16, musicGain);
      }
      if (s % 4 === 0) noise(nextT, 0.08, 'lowpass', 180, 1, 0.5, musicGain);
      if (s % 4 === 2) noise(nextT, 0.04, 'highpass', 7000, 1, 0.12, musicGain);
      if (s % 8 === 4) noise(nextT, 0.12, 'bandpass', 1800, 0.8, 0.22, musicGain);
      const l = LEAD[s];
      if (l) tone(nextT, 'triangle', midi(l + 12), midi(l + 12), sixteenth * 1.8, 0.09, musicGain);
    }
    step++;
    nextT += sixteenth;
  }
}

export function setChase(level) {
  audioState.chase = level;
}

// ------------------------------------------------------------------- voices (optional)
let svVoice = null;
let voicesChecked = false;
function findVoice() {
  if (voicesChecked && svVoice) return svVoice;
  if (!window.speechSynthesis) return null;
  const vs = speechSynthesis.getVoices();
  if (vs.length) voicesChecked = true;
  svVoice = vs.find((v) => /^sv/i.test(v.lang)) || null;
  return svVoice;
}
if (typeof window !== 'undefined' && window.speechSynthesis) {
  try {
    speechSynthesis.onvoiceschanged = () => {
      voicesChecked = false;
      findVoice();
    };
  } catch (e) {}
}
let lastSpeak = 0;
export function speak(text, pitch, vol) {
  if (!audioState.voices || audioState.muted || !window.speechSynthesis) return;
  const v = findVoice();
  if (!v) return; // only with a Swedish voice – otherwise it sounds silly in the wrong way
  const t = performance.now();
  if (t - lastSpeak < 900) return;
  lastSpeak = t;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = v;
    u.lang = v.lang;
    u.pitch = Math.max(0.1, Math.min(2, pitch || 1));
    u.rate = 1.1;
    u.volume = Math.max(0, Math.min(1, vol === undefined ? 1 : vol));
    speechSynthesis.speak(u);
  } catch (e) {}
}

export function stopAll() {
  setChase(0);
  if (window.speechSynthesis) {
    try {
      speechSynthesis.cancel();
    } catch (e) {}
  }
}

void musicTimer;
