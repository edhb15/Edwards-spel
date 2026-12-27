// Screens and the heads-up display: loading, title, clock and place name, the round radar,
// button prompts, speech bubbles over people's heads, toasts, wanted stars, BUSTED!, health and
// armor, the weapon in your hand, the crosshair, the lift's buttons, WASTED and the pause menu.
import { local } from './places.js';
import * as THREE from '../lib/three.min.js';
import { clamp } from './util.js';

const $ = (id) => document.getElementById(id);
// a button you tap or click: it fires when the finger comes up without having slid (so a list can scroll)
function tapOn(b, fn) {
  let t0 = null;
  b.addEventListener('touchstart', (e) => {
    e.stopPropagation();
    const t = e.changedTouches[0];
    t0 = { x: t.clientX, y: t.clientY, id: t.identifier };
  }, { passive: true });
  b.addEventListener('touchend', (e) => {
    e.stopPropagation();
    const t = [...e.changedTouches].find((k) => t0 && k.identifier === t0.id);
    if (!t) return;
    const moved = Math.hypot(t.clientX - t0.x, t.clientY - t0.y);
    t0 = null;
    if (e.cancelable) e.preventDefault(); // (no extra mouse click afterwards)
    if (moved < 14) fn();
  }, { passive: false });
  b.addEventListener('touchcancel', () => (t0 = null));
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  });
}
const _v = new THREE.Vector3();

export class UI {
  constructor() {
    this.el = {
      loading: $('loading'), bar: $('loadBar'), msg: $('loadMsg'), title: $('title'), hud: $('hud'), clock: $('clock'), place: $('place'),
      radar: $('radar'), prompt: $('prompt'), toast: $('toast'), bubbles: $('bubbles'), speed: $('speed'), pause: $('pause'), touch: $('touch'),
      joy: $('joy'), knob: $('knob'), fps: $('fpsMeter'), wanted: $('wanted'), crime: $('crime'), bustbar: $('bustbar'), busted: $('busted'),
      cross: $('crosshair'), lift: $('lift'), hp: $('hpbox'), weapon: $('weapon'), hurt: $('hurt'), dead: $('dead'), fade: $('fade'), weapBtn: $('weapBtn'), fireBtn: $('fireBtn'),
      cash: $('cash'), fines: $('fines'), robbar: $('robbar'), shop: $('shop'), scope: $('scope'), grabBtn: document.querySelector('[data-btn="grab"]'),
    };
    // the title when you go down: one letter at a time
    const w = this.el.dead.querySelector('.wasted');
    [...'WASTED'].forEach((ch, i) => {
      const s = document.createElement('span');
      s.textContent = ch;
      s.style.setProperty('--i', i);
      w.appendChild(s);
    });
    this.hpBar = this.el.hp.querySelector('.hp i');
    this.arBar = this.el.hp.querySelector('.ar i');
    this.arWrap = this.el.hp.querySelector('.ar');
    this.wImg = this.el.weapon.querySelector('img');
    this.wAmmo = this.el.weapon.querySelector('.ammo');
    this.hurtA = 0;
    this._hud = {};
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
    p.textContent = local(name);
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

  // (raw: the names in it are right for this city already)
  toast(text, t = 2.5, raw = false) {
    this.el.toast.textContent = raw ? text : local(text);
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
    this._flightHTML = null;
    this.el.speed.innerHTML = `${Math.round(Math.abs(v) * 3.6)}<small>km/h</small>`;
  }

  // in a plane: speed in knots, height in feet and the throttle
  flight(p) {
    const el = this.el.speed;
    el.hidden = false;
    const n = Math.round(p.throttle * 10);
    const bombs = p.bombs ? `<span class="bombs">${'💣'.repeat(p.ammo)}${'·'.repeat(p.bombs.length - p.ammo)}</span>` : '';
    const html = `${Math.round(p.v * 1.944)}<small>kt</small><span class="alt">${Math.max(0, Math.round(p.y * 3.281))} ft</span><span class="thr"><i style="width:${n * 10}%"></i></span>${bombs}`;
    if (html !== this._flightHTML) {
      this._flightHTML = html;
      el.innerHTML = html;
    }
  }

  update(dt) {
    if (this.hurtA > 0 || this._hurtShown) {
      this.hurtA = Math.max(0, this.hurtA - dt * 1.6);
      this.el.hurt.style.opacity = this.hurtA.toFixed(2);
      this._hurtShown = this.hurtA > 0;
    }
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
      el.classList.toggle('more', n > 5); // past five stars a second row of (red) stars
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
  clearCrime() {
    this.el.crime.hidden = true;
    this.crimeT = 0;
  }
  // how close the police are to catching you in your car
  bust(f) {
    const show = f > 0.04;
    if (this.el.bustbar.hidden === show) this.el.bustbar.hidden = !show;
    if (show) this.el.bustbar.querySelector('i').style.width = Math.round(clamp(f, 0, 1) * 100) + '%';
  }
  busted(on, text) {
    if (text) this.el.busted.querySelector('p').textContent = text;
    this.el.busted.hidden = !on;
  }

  // health and armor bars (they pulse when health is low)
  health(hp, armor) {
    const h = this._hud;
    const hi = Math.round(clamp(hp, 0, 100)), ai = Math.round(clamp(armor, 0, 100));
    if (h.hp !== hi) {
      h.hp = hi;
      this.hpBar.style.width = hi + '%';
      this.el.hp.classList.toggle('low', hi < 30);
    }
    if (h.ar !== ai) {
      h.ar = ai;
      this.arBar.style.width = ai + '%';
      this.arWrap.hidden = ai <= 0;
    }
  }
  // the weapon in your hand (the shots never run out: ∞)
  weapon(kind, icon) {
    if (this._hud.w === kind) return;
    this._hud.w = kind;
    if (this.wImg._src !== icon) {
      this.wImg._src = icon;
      this.wImg.src = icon;
      if (this.el.weapBtn) this.el.weapBtn.querySelector('img').src = icon;
    }
    const melee = kind === 'fists' || kind === 'bat';
    this.wAmmo.textContent = melee ? '' : '∞';
    if (this.el.fireBtn) this.el.fireBtn.textContent = melee ? '👊' : '💥';
  }
  // your money (it pops when it changes)
  cash(n) {
    if (this._hud.cash === n) return;
    const before = this._hud.cash;
    this._hud.cash = n;
    const el = this.el.cash;
    el.querySelector('b').textContent = '$' + n.toLocaleString('en-US');
    if (before === undefined) return;
    el.classList.remove('pop');
    el.classList.toggle('down', n < before);
    void el.offsetWidth;
    el.classList.add('pop');
  }
  // the fines you owe, next to your money
  fines(n) {
    if (this._hud.fines === n) return;
    this._hud.fines = n;
    const el = this.el.fines;
    el.hidden = n <= 0;
    el.textContent = '🧾 −$' + n.toLocaleString('en-US');
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }
  // the grab button in shops turns into a gun when you can rob the place
  grabIcon(rob) {
    const b = this.el.grabBtn;
    if (!b || this._hud.rob === rob) return;
    this._hud.rob = rob;
    b.textContent = rob ? '🔫' : '✋';
    b.setAttribute('aria-label', rob ? 'Rob the shop' : 'Grab something');
  }
  // the till being emptied in a robbery (f: 0..1; 0 hides it)
  robbery(f, text) {
    const el = this.el.robbar, show = f > 0.001 || !!text;
    if (el.hidden === show) el.hidden = !show;
    if (!show) return;
    if (text && this._hud.robText !== text) {
      this._hud.robText = text;
      el.querySelector('span').textContent = text;
    }
    el.querySelector('i').style.width = Math.round(clamp(f, 0, 1) * 100) + '%';
  }
  scope(on) {
    if (this._hud.scope === on) return;
    this._hud.scope = on;
    this.el.scope.hidden = !on;
    document.body.classList.toggle('scoped', on);
  }
  // a shop's menu: what they sell, with prices (null closes it). state(it) says what to show instead of
  // the price (owned, full ...). A tap buys (a finger that slides scrolls the list instead).
  shop(st, buy, close, state, cash) {
    const el = this.el.shop;
    document.body.classList.toggle('shopping', !!st);
    if (!st) {
      el.hidden = true;
      return;
    }
    this.shopState = state;
    this.shopList = st.list;
    const box = el.querySelector('.slist');
    box.innerHTML = '';
    const n = st.list.length;
    const narrow = innerWidth < 560;
    this.shopCols = narrow ? Math.min(3, n) : n <= 4 ? n : n <= 8 ? 4 : 5;
    box.style.setProperty('--cols', this.shopCols);
    st.list.forEach((it, i) => {
      const b = document.createElement('button');
      b.className = 'sitem';
      if (it.icon && !it.emoji) {
        const img = document.createElement('img');
        img.src = it.icon;
        img.alt = '';
        b.appendChild(img);
      } else {
        const e = document.createElement('span');
        e.className = 'em';
        e.textContent = it.emoji || it.icon;
        b.appendChild(e);
      }
      const nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = it.name;
      b.appendChild(nm);
      if (it.desc) {
        const ds = document.createElement('span');
        ds.className = 'ds';
        ds.textContent = it.desc;
        b.appendChild(ds);
      }
      const pr = document.createElement('span');
      pr.className = 'pr';
      b.appendChild(pr);
      b.setAttribute('aria-label', st.bag ? it.name : `${it.name}, $${it.price}`);
      tapOn(b, () => buy(i));
      box.appendChild(b);
    });
    el.querySelector('.sname').textContent = st.title || (st.U && st.U.name) || 'Shop';
    el.classList.toggle('mine', !!st.own);
    el.classList.toggle('bag', !!st.bag);
    el.querySelector('.shint .verb').textContent = st.bag ? 'use' : 'buy';
    el.querySelector('.shint .t').textContent = st.bag ? 'Tap something to use it' : 'Tap something to buy it';
    const x = el.querySelector('.sclose');
    if (!x.dataset.bound) {
      x.dataset.bound = '1';
      tapOn(x, () => this.onShopClose && this.onShopClose());
    }
    this.onShopClose = close;
    this.shopMsg('');
    el.hidden = false;
    this.shopRefresh(cash);
    this.shopSel(st.sel);
  }
  shopRefresh(cash) {
    const el = this.el.shop;
    el.querySelector('.scash').textContent = '$' + cash.toLocaleString('en-US');
    el.querySelectorAll('.sitem').forEach((b, i) => {
      const it = this.shopList[i], st = this.shopState(it);
      b.classList.toggle('own', !!st && !it.type.startsWith('car')); // (at the car dealer it is only a label)
      b.classList.toggle('poor', !st && cash < it.price);
      b.querySelector('.pr').textContent = st || (it.price ? '$' + it.price.toLocaleString('en-US') : 'Free');
    });
  }
  shopSel(i) {
    const bs = this.el.shop.querySelectorAll('.sitem');
    bs.forEach((b, k) => b.classList.toggle('sel', k === i));
    const b = bs[i];
    if (b && b.scrollIntoView && this._shopSel !== i) b.scrollIntoView({ block: 'nearest' });
    this._shopSel = i;
  }
  // a line in the menu itself (what happened when you tapped something)
  shopMsg(text, kind) {
    const m = this.el.shop.querySelector('.smsg');
    if (!m) return;
    m.textContent = text || '';
    m.className = 'smsg' + (kind ? ' ' + kind : '');
    if (text) {
      m.classList.remove('pop');
      void m.offsetWidth;
      m.classList.add('pop');
    }
  }
  // crosshair: opens up with spread, flashes when you hit something; only a dot while the gun is down
  crosshair(show, spreadPx, hit, aiming) {
    const el = this.el.cross;
    if (el.hidden === show) el.hidden = !show;
    if (!show) return;
    if (this._hud.ca !== aiming) {
      this._hud.ca = aiming;
      el.classList.toggle('idle', !aiming);
    }
    const g = Math.round(clamp(spreadPx, 3, 40));
    if (this._hud.cg !== g) {
      this._hud.cg = g;
      el.style.setProperty('--gap', g + 'px');
    }
    if (this._hud.ch !== hit) {
      this._hud.ch = hit;
      el.classList.toggle('hit', hit);
    }
  }
  // the lift's buttons (st.list from the top floor down, 0 is the lobby; st.cur is where you are)
  lift(st, pick, close) {
    const el = this.el.lift;
    if (!st) {
      el.hidden = true;
      return;
    }
    const box = el.querySelector('.lbtns');
    box.innerHTML = '';
    const tap = tapOn;
    for (const li of st.list) {
      const b = document.createElement('button');
      b.textContent = li === 0 ? 'L' : String(li);
      b.setAttribute('aria-label', li === 0 ? 'Lobby' : 'Floor ' + li);
      if (li === st.cur) b.className = 'cur';
      tap(b, () => li !== st.cur && pick(li));
      box.appendChild(b);
    }
    box.style.setProperty('--cols', Math.min(6, Math.max(2, Math.ceil(st.list.length / 2))));
    const x = el.querySelector('.lclose');
    if (!x.dataset.bound) {
      x.dataset.bound = '1';
      tap(x, () => this.onLiftClose && this.onLiftClose());
    }
    this.onLiftClose = close;
    el.hidden = false;
    this.liftSel(st.sel);
  }
  liftSel(i) {
    const bs = this.el.lift.querySelectorAll('.lbtns button');
    bs.forEach((b, k) => b.classList.toggle('sel', k === i));
  }
  hurt(amount) {
    this.hurtA = Math.min(1, this.hurtA + 0.25 + amount * 0.03);
  }
  dead(on) {
    this.el.dead.hidden = !on; // showing it again restarts its animations
    document.body.classList.toggle('dying', on);
  }
  // black over everything (secs: how long it takes to get there)
  fade(a, secs = 0) {
    const s = this.el.fade.style;
    const tr = secs ? `opacity ${secs}s ease` : 'none';
    if (s.transition !== tr) s.transition = tr;
    s.opacity = a;
  }

  // round radar that turns with the camera
  radar(city, px, pz, pdir, camYaw, marks, range = 110) {
    const g = this.rctx, c = this.el.radar;
    const W = c.width, R = W / 2;
    const map = city.mapCanvas, box = city.mapBox;
    const k = map.width / box.size;
    const s = (R / range) / k; // metres from the middle to the edge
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
      if (m.small) {
        // pickups: little dots, only when they are on the map
        if (d > R - 8) continue;
        g.beginPath();
        g.arc(mx, mz, 3.6, 0, Math.PI * 2);
        g.fillStyle = m.dot;
        g.fill();
        g.lineWidth = 1.2;
        g.strokeStyle = 'rgba(0,0,0,.6)';
        g.stroke();
        continue;
      }
      if (d > R - 12) {
        if (m.local) continue; // (only shown when it is on the map)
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
        el.textContent = local(b.text);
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
