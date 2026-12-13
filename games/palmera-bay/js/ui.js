// Screens and the heads-up display: loading, title, clock and place name, the round radar,
// button prompts, speech bubbles over people's heads, toasts, wanted stars, BUSTED! and the pause menu.
import * as THREE from '../lib/three.min.js';
import { clamp } from './util.js';

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3();

export class UI {
  constructor() {
    this.el = {
      loading: $('loading'), bar: $('loadBar'), msg: $('loadMsg'), title: $('title'), hud: $('hud'), clock: $('clock'), place: $('place'),
      radar: $('radar'), prompt: $('prompt'), toast: $('toast'), bubbles: $('bubbles'), speed: $('speed'), pause: $('pause'), touch: $('touch'),
      joy: $('joy'), knob: $('knob'), fps: $('fps'), wanted: $('wanted'), crime: $('crime'), bustbar: $('bustbar'), busted: $('busted'),
    };
    this.stars = 0;
    this.crimeT = 0;
    this.rctx = this.el.radar.getContext('2d');
    this.bubblePool = [];
    this.lastPlace = '';
    this.toastT = 0;
  }

  progress(msg, f) {
    this.el.msg.textContent = msg + '…';
    this.el.bar.style.width = Math.round(clamp(f, 0, 1) * 100) + '%';
  }
  hideLoading() {
    this.el.loading.classList.add('gone');
    setTimeout(() => (this.el.loading.hidden = true), 700);
  }
  show(name, v) {
    this.el[name].hidden = !v;
  }

  setPlace(name) {
    if (name === this.lastPlace) return;
    this.lastPlace = name;
    const p = this.el.place;
    p.classList.remove('pop');
    void p.offsetWidth;
    p.textContent = name;
    p.classList.add('pop');
  }

  clock(hour) {
    const h = Math.floor(hour) % 24, m = Math.floor((hour % 1) * 60);
    const ampm = h < 12 ? 'AM' : 'PM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    this.el.clock.textContent = `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
  }

  prompt(text) {
    if (text === this._prompt) return;
    this._prompt = text;
    this.el.prompt.hidden = !text;
    if (text) this.el.prompt.innerHTML = text;
  }

  toast(text, t = 2.5) {
    this.el.toast.textContent = text;
    this.el.toast.hidden = false;
    this.el.toast.classList.remove('pop');
    void this.el.toast.offsetWidth;
    this.el.toast.classList.add('pop');
    this.toastT = t;
  }

  speed(v) {
    if (v === null) {
      this.el.speed.hidden = true;
      return;
    }
    this.el.speed.hidden = false;
    this.el.speed.innerHTML = `${Math.round(Math.abs(v) * 2.237)}<small>mph</small>`;
  }

  update(dt) {
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) this.el.toast.hidden = true;
    }
    if (this.crimeT > 0) {
      this.crimeT -= dt;
      if (this.crimeT <= 0) this.el.crime.hidden = true;
    }
  }

  // wanted stars: they blink while the police cannot see you
  wanted(n, blink) {
    const el = this.el.wanted;
    if (n !== this.stars) {
      const up = n > this.stars;
      this.stars = n;
      el.hidden = n === 0;
      [...el.children].forEach((s, i) => s.classList.toggle('on', i < n));
      if (up) {
        el.classList.remove('pop');
        void el.offsetWidth;
        el.classList.add('pop');
      }
    }
    if (blink !== this._blink) {
      this._blink = blink;
      el.classList.toggle('blink', blink);
    }
  }
  crime(text) {
    if (!text) return;
    const el = this.el.crime;
    el.textContent = text;
    el.hidden = false;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    this.crimeT = 2.6;
  }
  // how close the police are to catching you in your car
  bust(f) {
    const show = f > 0.04;
    if (this.el.bustbar.hidden === show) this.el.bustbar.hidden = !show;
    if (show) this.el.bustbar.querySelector('i').style.width = Math.round(clamp(f, 0, 1) * 100) + '%';
  }
  busted(on) {
    this.el.busted.hidden = !on;
  }

  // round radar that turns with the camera
  radar(city, px, pz, pdir, camYaw, marks) {
    const g = this.rctx, c = this.el.radar;
    const W = c.width, R = W / 2;
    const map = city.mapCanvas, box = city.mapBox;
    const k = map.width / box.size;
    const s = (R / 110) / k; // 110 m radius
    g.save();
    g.clearRect(0, 0, W, W);
    g.beginPath();
    g.arc(R, R, R - 3, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#2a8fb5';
    g.fillRect(0, 0, W, W);
    g.translate(R, R);
    const a = camYaw - Math.PI;
    g.rotate(a);
    g.scale(s, s);
    g.imageSmoothingEnabled = true;
    g.drawImage(map, -(px - box.x0) * k, -(pz - box.z0) * k);
    g.restore();
    g.save();
    g.translate(R, R);
    const rot = (x, z) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
    // markers (bar, pier ...)
    for (const m of marks) {
      let [mx, mz] = rot((m.x - px) * k * s, (m.z - pz) * k * s);
      const d = Math.hypot(mx, mz);
      if (d > R - 12) {
        mx *= (R - 12) / d;
        mz *= (R - 12) / d;
      }
      if (m.dot) {
        g.beginPath();
        g.arc(mx, mz, m.big ? 7 : 5.5, 0, Math.PI * 2);
        g.fillStyle = m.dot;
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = '#fff';
        g.stroke();
        continue;
      }
      g.font = '15px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(m.icon, mx, mz);
    }
    // the player arrow
    const [dx, dz] = rot(Math.sin(pdir), Math.cos(pdir));
    const ang = Math.atan2(dz, dx);
    g.rotate(ang);
    g.beginPath();
    g.moveTo(10, 0);
    g.lineTo(-7, 6.5);
    g.lineTo(-4, 0);
    g.lineTo(-7, -6.5);
    g.closePath();
    g.fillStyle = '#fff';
    g.strokeStyle = '#ff3d8b';
    g.lineWidth = 2.5;
    g.stroke();
    g.fill();
    g.restore();
    // ring and north
    g.beginPath();
    g.arc(R, R, R - 3, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 4;
    g.stroke();
    const [nx, nz] = rot(0, -1);
    g.fillStyle = '#ff3d8b';
    g.beginPath();
    g.arc(R + nx * (R - 4), R + nz * (R - 4), 9, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 11px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('N', R + nx * (R - 4), R + nz * (R - 4) + 0.5);
  }

  // speech bubbles above heads
  bubbles(list, camera, w, h) {
    let i = 0;
    for (const b of list) {
      _v.set(b.x, b.y, b.z).project(camera);
      if (_v.z > 1 || _v.z < -1 || Math.abs(_v.x) > 1.1 || Math.abs(_v.y) > 1.1) continue;
      let el = this.bubblePool[i];
      if (!el) {
        el = document.createElement('div');
        el.className = 'bubble';
        this.el.bubbles.appendChild(el);
        this.bubblePool.push(el);
      }
      if (el._t !== b.text) {
        el._t = b.text;
        el.textContent = b.text;
      }
      const sx = (_v.x * 0.5 + 0.5) * w, sy = (-_v.y * 0.5 + 0.5) * h;
      el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%) scale(${clamp(1.25 - b.d / 22, 0.62, 1).toFixed(2)})`;
      el.style.opacity = clamp(1.6 - b.d / 14, 0.35, 1).toFixed(2);
      el.hidden = false;
      i++;
    }
    for (; i < this.bubblePool.length; i++) this.bubblePool[i].hidden = true;
  }

  joy(on, x, y, dx, dy) {
    const j = this.el.joy;
    if (!on) {
      j.classList.remove('on');
      return;
    }
    j.classList.add('on');
    j.style.left = x + 'px';
    j.style.top = y + 'px';
    this.el.knob.style.transform = `translate(${dx * 42}px, ${dy * 42}px)`;
  }
}
