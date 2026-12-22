// The car radio. Palmera FM is the game's own synthwave station (made in audio.js); the others are
// real radio stations, streamed live over the internet while you sit in a car or a plane:
//   - Radio Paradise: listener-supported, no ads. It publishes its stream links for "WiFi radios and
//     other players" (radioparadise.com/listen/stream-links), and its stream server lets web pages play them.
//   - Sveriges Radio P3: the live stream link from Sveriges Radio's open API (api.sr.se).
// R (T in a fighter jet, 📻 on a touch screen) turns the dial. The stream stops as soon as you get out, so it only uses
// data while you drive or fly.

const RP = 'https://stream.radioparadise.com/';
export const STATIONS = [
  { id: 'palmera', name: 'Palmera FM', by: 'Made in Palmera Bay', genre: 'Synthwave all day', color: '#ff4fa3', synth: true },
  { id: 'rp-main', name: 'Main Mix', by: 'Radio Paradise', genre: 'Rock, pop, electronic and more', color: '#3df2ff', url: RP + 'aac-128', mp3: RP + 'mp3-192', cors: true },
  { id: 'rp-rock', name: 'Rock Mix', by: 'Radio Paradise', genre: 'Rock', color: '#ff5a3d', url: RP + 'rock-128', mp3: RP + 'rock-192', cors: true },
  { id: 'rp-global', name: 'Global Mix', by: 'Radio Paradise', genre: 'Music from all over the world', color: '#ffd23d', url: RP + 'global-128', mp3: RP + 'global-192', cors: true },
  { id: 'rp-soul', name: 'ParaSoul', by: 'Radio Paradise', genre: 'Soul and feel-good songs', color: '#ff9a3d', url: RP + 'parasoul-128', mp3: RP + 'parasoul-192', cors: true },
  { id: 'rp-mellow', name: 'Mellow Mix', by: 'Radio Paradise', genre: 'Chill', color: '#7fe8a0', url: RP + 'mellow-128', mp3: RP + 'mellow-192', cors: true },
  { id: 'rp-velvet', name: 'Velvet', by: 'Radio Paradise', genre: 'Neon nights', color: '#b98cff', url: RP + 'velvet-128', mp3: RP + 'velvet-192', cors: true },
  { id: 'sr-p3', name: 'P3', by: 'Sveriges Radio', genre: 'Live from Sweden 🇸🇪', color: '#ff2d8b', url: 'https://www.sverigesradio.se/topsy/direkt/srapi/164.mp3', cors: false },
  { id: 'off', name: 'Radio off', by: '', genre: '', color: '#9aa3ab', off: true },
];
const LEVEL = 0.42; // a stream next to the game's own sounds (Palmera FM plays at 0.55)

// a tiny silent WAV: playing it from a tap "unlocks" an audio element on iPhones and iPads
function silentWav() {
  const n = 400, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
  const str = (o, s) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, 'data');
  v.setUint32(40, n, true);
  b.fill(128, 44);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return 'data:audio/wav;base64,' + btoa(s);
}

export class CarRadio {
  constructor(sound, opts = {}) {
    this.sound = sound;
    this.touch = !!opts.touch;
    this.i = Math.max(0, STATIONS.findIndex((s) => s.id === opts.station));
    this.auto = opts.auto !== false; // turn on by itself when you get in
    this.onChange = opts.onChange || (() => {});
    this.inCar = false; // (or in a plane)
    this.key = 'R';
    this.live = false; // you are in a car and the radio is on
    this.status = 'off'; // off | synth | tuning | playing | nosignal
    this.fade = 0; // 0..1 for the stream
    this.tuneT = 0; // waiting before we start loading (turning the dial fast loads nothing)
    this.waitT = 0;
    this.showT = 0;
    this.src = null;
    this.mode = null; // 'cors' (through Web Audio) or 'plain' (just the element)
    this.tried = {};
    this.hidden = false;
    this.el = document.getElementById('carRadio');
    this.aacOK = !!new Audio().canPlayType('audio/aac');
  }

  get station() {
    return STATIONS[this.i];
  }
  // what main.js gives to the synth music: how loud Palmera FM plays in the car
  get synth() {
    return this.live && this.station.synth ? 1 : 0;
  }

  // from a click or a tap (the play button): let the audio elements play later without one
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    this.make();
    const wav = silentWav();
    for (const a of [this.a, this.b]) {
      if (!a) continue;
      a.src = wav;
      const p = a.play();
      if (p && p.then) p.then(() => a.pause(), () => {});
    }
  }
  make() {
    if (this.a) return;
    // a: through Web Audio (volume works everywhere, and it dims when you die); b: a plain element
    // for stations whose servers don't allow that
    this.a = new Audio();
    this.a.crossOrigin = 'anonymous';
    this.b = new Audio();
    for (const [el, mode] of [[this.a, 'cors'], [this.b, 'plain']]) {
      el.preload = 'none';
      el.addEventListener('playing', () => el === this.cur && this.onPlaying());
      el.addEventListener('waiting', () => el === this.cur && this.status === 'playing' && this.setStatus('tuning'));
      el.addEventListener('error', () => el === this.cur && this.src && this.onError(mode));
      el.addEventListener('ended', () => el === this.cur && this.src && this.onError(mode));
    }
  }
  wire() {
    const s = this.sound;
    if (this.node || !s.ctx || !this.a) return;
    try {
      this.node = s.ctx.createMediaElementSource(this.a);
      this.gain = s.ctx.createGain();
      this.gain.gain.value = 0;
      this.meter = s.ctx.createAnalyser();
      this.meter.fftSize = 512;
      this.node.connect(this.gain).connect(s.master);
      this.node.connect(this.meter);
      this.buf = new Float32Array(this.meter.fftSize);
    } catch (e) {
      this.node = null;
    }
  }

  // ------------------------------------------------------------------ you get in, you get out
  enter(key = 'R') {
    this.inCar = true;
    this.key = key;
    this.live = this.auto && !this.station.off;
    if (this.live) this.tune(0.15);
    else this.setStatus('off');
    this.show(this.live ? 3.5 : 0);
  }
  leave() {
    this.inCar = false;
    this.live = false;
    this.stop();
    this.setStatus('off');
    this.showT = 0;
    this.render();
  }
  // R / 📻: the next station (the first press turns it on if it was off when you got in)
  turn(dir = 1) {
    if (!this.inCar) return;
    if (!this.live && !this.station.off) this.live = true;
    else {
      this.i = (this.i + dir + STATIONS.length) % STATIONS.length;
      this.live = !this.station.off;
      this.onChange(this.station.id);
    }
    this.sound.dial();
    this.stop();
    if (this.live) this.tune(0.4);
    else this.setStatus('off');
    this.show(3.5);
  }

  tune(wait) {
    const st = this.station;
    this.tried = {};
    if (st.synth) {
      this.setStatus('synth');
      return;
    }
    this.setStatus('tuning');
    this.tuneT = wait;
    this.waitT = 0;
  }
  load() {
    const st = this.station;
    this.make();
    this.wire();
    const plain = !st.cors || !this.node || this.tried.cors;
    const url = (!this.aacOK || this.tried.aac) && st.mp3 ? st.mp3 : st.url;
    this.mode = plain ? 'plain' : 'cors';
    this.cur = plain ? this.b : this.a;
    this.src = url;
    this.heard = 0;
    this.playT = 0;
    this.cur.src = url;
    this.cur.volume = plain ? 0 : 1;
    const p = this.cur.play();
    if (p && p.catch)
      p.catch((e) => {
        if (e && e.name === 'NotAllowedError') this.setStatus('nosignal', 'Tap the screen, then 📻');
      });
  }
  stop() {
    for (const el of [this.a, this.b]) {
      if (!el || !el.src || el.src.startsWith('data:')) continue;
      el.pause();
      el.removeAttribute('src');
      try {
        el.load(); // (this is what really closes the connection)
      } catch (e) {
        /* fine */
      }
    }
    this.src = null;
    this.cur = null;
    this.fade = 0;
    if (this.gain) this.gain.gain.value = 0;
  }
  onPlaying() {
    this.setStatus('playing');
  }
  onError(mode) {
    const st = this.station;
    // try the MP3 stream, then without Web Audio, before we give up
    if (!this.tried.aac && st.mp3 && this.src === st.url) this.tried.aac = true;
    else if (mode === 'cors' && !this.tried.cors) this.tried.cors = true;
    else {
      this.stop();
      this.setStatus('nosignal');
      return;
    }
    this.stop();
    this.setStatus('tuning');
    this.tuneT = 0.3;
  }
  setStatus(s, why) {
    if (this.status === s && !why) return;
    this.status = s;
    this.why = why || '';
    this.render();
  }

  // ------------------------------------------------------------------ every frame
  // duck: 0..1, how much quieter (someone is talking to you); paused: the pause menu is open
  update(frameDt, { duck = 0, paused = false } = {}) {
    // (real time: on a slow device the game's frames are short, but tuning in shouldn't take longer)
    const now = performance.now();
    const dt = this.lastT ? Math.min(0.5, (now - this.lastT) / 1000) : frameDt;
    this.lastT = now;
    // a hidden tab: the stream stops (and starts again when you come back)
    if (document.hidden !== this.hidden) {
      this.hidden = document.hidden;
      if (this.hidden) this.stop();
      else if (this.live && !this.station.synth) this.tune(0.2);
    }
    if (this.live && !this.station.synth && !this.hidden) {
      if (this.tuneT > 0) {
        this.tuneT -= dt;
        if (this.tuneT <= 0) this.load();
      } else if (this.status === 'tuning') {
        this.waitT += dt;
        if (this.waitT > 15) {
          this.stop();
          this.setStatus('nosignal');
        }
      }
      if (this.status === 'playing') {
        this.fade = Math.min(1, this.fade + dt * 1.5);
        this.check(dt);
      }
    }
    const vol = this.sound.musicVol * (1 - duck * 0.7) * (paused ? 0.5 : 1) * this.fade;
    if (this.mode === 'cors' && this.gain) this.gain.gain.setTargetAtTime(vol * LEVEL, this.sound.ctx.currentTime, 0.1);
    else if (this.mode === 'plain' && this.cur) this.cur.volume = Math.min(1, vol * LEVEL * this.sound.volume);
    // a soft hiss while it tunes in, a little more with no signal at all
    this.sound.setHiss(this.live && !this.hidden ? (this.status === 'tuning' ? 0.6 : this.status === 'nosignal' ? 0.35 : 0) * (paused ? 0.3 : 1) : 0);
    if (this.showT > 0) {
      this.showT -= dt;
      if (this.showT <= 0) this.render();
    }
  }
  // some browsers play a stream through Web Audio as silence: if we hear nothing at all for the
  // first few seconds, play it without Web Audio instead
  check(dt) {
    if (this.mode !== 'cors' || !this.meter || this.heard < 0) return;
    this.playT += dt;
    this.meter.getFloatTimeDomainData(this.buf);
    let m = 0;
    for (let k = 0; k < this.buf.length; k += 4) m = Math.max(m, Math.abs(this.buf[k]));
    if (m > 0.002) this.heard = -1;
    else if (this.playT > 6 && !this.tried.cors) {
      this.tried.cors = true;
      this.stop();
      this.setStatus('tuning');
      this.tuneT = 0.1;
    }
  }

  // ------------------------------------------------------------------ the display
  show(t) {
    this.showT = t;
    this.render();
  }
  render() {
    const el = this.el;
    if (!el) return;
    if (!this.inCar) {
      el.hidden = true;
      return;
    }
    const st = this.station, big = this.showT > 0;
    const on = this.live;
    const state = !on
      ? this.touch ? 'Tap 📻 to turn it on' : `Press ${this.key} to turn it on`
      : this.status === 'tuning' ? 'Tuning in<span class="dots"></span>'
      : this.status === 'nosignal' ? this.why || 'No signal 📵'
      : st.synth ? 'Made right here' : '<span class="onair">● LIVE</span>';
    el.hidden = false;
    el.classList.toggle('big', big);
    el.classList.toggle('off', !on);
    el.style.setProperty('--c', on ? st.color : '#9aa3ab');
    const dots = STATIONS.map((s, k) => `<i class="${k === this.i ? 'sel' : ''}"></i>`).join('');
    const name = on ? st.name : st.off ? 'Radio off' : 'Radio off';
    const by = on && st.by ? st.by : '';
    el.innerHTML = big
      ? `<div class="rby">📻 ${by || 'Radio'}</div><div class="rname">${name}</div>` +
        `<div class="rgenre">${on && st.genre ? st.genre + ' · ' : ''}${state}</div>` +
        `<div class="rdial">${dots}</div><div class="rkey">${this.touch ? 'Tap 📻 for the next station' : `<b>${this.key}</b> next station · <b>Shift ${this.key}</b> back`}</div>`
      : `📻 <b>${name}</b>${on && !st.synth ? ' <span class="rs">' + (this.status === 'playing' ? '<span class="onair">●</span>' : this.status === 'tuning' ? '…' : '📵') + '</span>' : ''}`;
  }
}
