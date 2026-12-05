// Everything on top of the 3D view: HUD, notifications, menus, maps and the leaderboard.
import { world, LEVEL_COLORS, WALL, RAIL, BLOCK, FENCE } from './world.js';
import { NX, NZ, OX, OZ, CELL, LEVEL_NAMES, FOOTPRINTS, YARD } from './map.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('sv-SE').replace(/ /g, ' ').replace('-', '−');

let handlers = {};
let current = 'loading';
let screenStack = [];

export function initUI(h) {
  handlers = h;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    e.preventDefault();
    const act = b.dataset.act;
    if (handlers.click) handlers.click();
    if (act === 'back') back();
    else if (handlers[act]) handlers[act]();
  });
  // stars
  const st = $('stars');
  for (let i = 0; i < 5; i++) {
    const s = document.createElement('span');
    s.className = 'star';
    s.innerHTML = '★<span class="full">★</span>';
    st.appendChild(s);
  }
  $('save-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (handlers.save) handlers.save($('save-name').value);
  });
  // big map tabs
  const tabs = $('map-tabs');
  LEVEL_NAMES.forEach((n, L) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = n;
    b.style.borderBottom = `3px solid ${LEVEL_COLORS[L]}`;
    b.addEventListener('click', () => {
      mapLevel = L;
      drawBigMap();
    });
    tabs.appendChild(b);
  });
}

export function showScreen(name, push) {
  if (push) screenStack.push(current);
  else screenStack = [];
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('show', s.id === 'scr-' + name);
  current = name;
}
export function back() {
  const prev = screenStack.pop() || 'menu';
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('show', s.id === 'scr-' + prev);
  current = prev;
  if (handlers.backTo) handlers.backTo(prev);
}
export function currentScreen() {
  return current;
}
export function hideScreens() {
  for (const s of document.querySelectorAll('.screen')) s.classList.remove('show');
  current = 'none';
  screenStack = [];
}

export function setLoading(p, text) {
  $('load-bar').style.width = Math.round(p * 100) + '%';
  if (text) $('load-text').textContent = text;
}

export function showHUD(on) {
  $('hud').hidden = !on;
  document.body.classList.toggle('playing', on);
}

// ---------------------------------------------------------------------------- HUD
const last = { coins: null, score: null, stars: null };
export function updateHUD(g) {
  if (last.coins !== g.coins) {
    const el = $('st-coins');
    if (last.coins !== null && g.coins < last.coins - 1) retrigger(el, 'bad');
    last.coins = g.coins;
    $('coins').textContent = fmt(g.coins);
    el.classList.toggle('low', g.coins < 500);
  }
  if (last.score !== g.score) {
    const el = $('st-score');
    if (last.score !== null && g.score < last.score - 1) retrigger(el, 'bad');
    last.score = g.score;
    $('score').textContent = fmt(g.score);
    $('score').classList.toggle('neg', g.score < 0);
  }
  if (last.stars !== g.tenths) {
    if (last.stars !== null && g.tenths > last.stars) retrigger($('st-wanted'), 'flash');
    last.stars = g.tenths;
    const stars = $('stars').children;
    for (let i = 0; i < 5; i++) {
      const f = Math.max(0, Math.min(1, g.tenths / 10 - i));
      stars[i].firstElementChild.style.width = f * 100 + '%';
    }
    $('wanted').textContent = (g.tenths / 10).toFixed(1).replace('.', ',') + '/5';
  }
}
export function resetHUD() {
  last.coins = last.score = last.stars = null;
}
function retrigger(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

export function setWhere(levelIdx, text) {
  $('where').innerHTML = `<i style="background:${LEVEL_COLORS[levelIdx]}"></i>${LEVEL_NAMES[levelIdx]} · ${escapeHtml(text)}`;
}

let lastChasers = '';
export function setChasers(list) {
  const html = list.map((c) => `<span class="${c.cls}">${c.icon} ${escapeHtml(c.text)}</span>`).join('');
  if (html !== lastChasers) {
    $('chasers').innerHTML = html;
    lastChasers = html;
  }
}

let lastPrompt = '';
export function setPrompt(html) {
  if (html === lastPrompt) return;
  lastPrompt = html;
  const p = $('prompt');
  p.innerHTML = html || '';
  p.classList.toggle('show', !!html);
  $('btn-action').classList.toggle('ready', !!html && html.indexOf('data-scare') >= 0);
}

export function setActionLabel(text) {
  const b = $('btn-action');
  if (b.textContent !== text) b.textContent = text;
}

export function setVignette(mode) {
  const v = $('vignette');
  v.className = mode || '';
}

export function showHidden(where) {
  $('hidden-info').hidden = !where;
  if (where) $('hidden-where').textContent = where;
}

// Messages come one at a time, so they never pile up over the game. A new one waits until the one
// on screen is done; while others wait, each is shown a little shorter. The same message twice is
// skipped, and if too many wait, plain info goes first (warnings and rewards are kept).
const TOAST_MIN = 1400; // ms a message stays at least, also when others wait
const TOAST_GAP = 380; // ms for the one on screen to fade out
const TOAST_WAIT = 3; // at most this many waiting
const queue = [];
let cur = null; // the message on screen: { el, html, start, end, timer, leaving }
export function toast(html, kind, ms) {
  if ((cur && !cur.leaving && cur.html === html) || queue.some((q) => q.html === html)) return;
  queue.push({ html, kind: kind || '', ms: ms || 2600 });
  while (queue.length > TOAST_WAIT) {
    const i = queue.findIndex((q) => q.kind === 'info' || !q.kind);
    queue.splice(i >= 0 ? i : 0, 1);
  }
  if (!cur) nextToast();
  else if (!cur.leaving && cur.end > cur.start + TOAST_MIN) showUntil(cur, cur.start + TOAST_MIN);
}
function nextToast() {
  const q = queue.shift();
  if (!q) {
    cur = null;
    return;
  }
  const el = document.createElement('div');
  el.className = 'toast ' + q.kind;
  el.innerHTML = q.html;
  $('toasts').appendChild(el);
  const now = performance.now();
  cur = { el, html: q.html, start: now, end: 0, timer: 0, leaving: false };
  showUntil(cur, now + (queue.length ? Math.min(q.ms, TOAST_MIN) : q.ms));
}
function showUntil(c, end) {
  clearTimeout(c.timer);
  c.end = end;
  c.timer = setTimeout(() => hideToast(c), Math.max(0, end - performance.now()));
}
function hideToast(c) {
  if (c !== cur || c.leaving) return;
  c.leaving = true;
  c.el.classList.add('out');
  setTimeout(() => {
    c.el.remove();
    if (cur === c) nextToast();
  }, TOAST_GAP);
}
export function clearToasts() {
  queue.length = 0;
  if (cur) {
    clearTimeout(cur.timer);
    cur.el.remove();
    cur = null;
  }
}

export function showCaught(on, who, quote) {
  $('scr-caught').classList.toggle('show', on);
  if (on) {
    $('caught-who').textContent = who;
    $('caught-quote').textContent = '”' + quote + '”';
  }
}

function setResult(prefix, g) {
  $(prefix + '-score').textContent = fmt(g.score);
  $(prefix + '-coins').textContent = fmt(g.coins) + ' 🪙';
  $(prefix + '-stars').textContent = (g.tenths / 10).toFixed(1).replace('.', ',') + '/5 ★';
  $(prefix + '-time').textContent = timeStr(g.time);
  $(prefix + '-facts').textContent = `Skrämda: ${g.scares} · Pranks: ${g.pranks} · Vält: ${g.knocks} · Fångad: ${g.caught} gånger`;
}

export function showWin(g, name) {
  setResult('win', g);
  $('save-name').value = name || '';
  $('save-form').hidden = false;
  $('save-msg').textContent = '';
  $('win-board').innerHTML = '';
  const c = $('confetti');
  c.innerHTML = '';
  const colors = ['#ffcc33', '#ff5d73', '#3fa7ff', '#36c46f', '#b36bff', '#ffffff'];
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + '%';
    p.style.background = colors[i % colors.length];
    p.style.animationDuration = 2.5 + Math.random() * 3 + 's';
    p.style.animationDelay = -Math.random() * 5 + 's';
    c.appendChild(p);
  }
  showScreen('win');
}

export function showLose(g, reason) {
  setResult('lose', g);
  $('lose-reason').textContent = reason;
  const c = $('coins-rain');
  c.innerHTML = '';
  for (let i = 0; i < 26; i++) {
    const p = document.createElement('i');
    p.textContent = i % 3 ? '🪙' : '💸';
    p.style.left = Math.random() * 100 + '%';
    p.style.animationDuration = 2 + Math.random() * 3 + 's';
    p.style.animationDelay = -Math.random() * 4 + 's';
    c.appendChild(p);
  }
  showScreen('lose');
}

export function saveResult(msg, ok) {
  $('save-msg').textContent = msg;
  if (ok) $('save-form').hidden = true;
}

export function renderBoard(el, data, highlight) {
  const list = typeof el === 'string' ? $(el) : el;
  list.innerHTML = '';
  if (!data.rows.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Inga resultat än – bli först!';
    list.appendChild(li);
    return;
  }
  let marked = false;
  for (const r of data.rows) {
    const li = document.createElement('li');
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = r.name;
    const s = document.createElement('span');
    s.className = 's';
    s.textContent = fmt(r.score) + ' p';
    li.append(n, s);
    if (!marked && highlight && r.name === highlight.name && r.score === highlight.score) {
      li.classList.add('me');
      marked = true;
    }
    list.appendChild(li);
  }
}
export function boardNote(text) {
  $('board-note').textContent = text;
}

export function setSoundLabel(on) {
  $('menu-sound').textContent = on ? '🔊 Ljud på' : '🔇 Ljud av';
}

function timeStr(s) {
  s = Math.floor(s);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

// ---------------------------------------------------------------------------- maps
const levelImages = [];
function levelImage(L) {
  if (levelImages[L]) return levelImages[L];
  const lv = world.levels[L];
  const c = document.createElement('canvas');
  c.width = NX;
  c.height = NZ;
  const g = c.getContext('2d');
  const img = g.createImageData(NX, NZ);
  const roomColors = new Map();
  const roomColor = (r) => {
    if (!roomColors.has(r)) {
      const room = world.rooms[r - 1];
      const h = (r * 67) % 360;
      roomColors.set(r, room.type === 'stairs' || room.type === 'lobby' ? [214, 205, 186] : hsl(h, 0.35, 0.78));
    }
    return roomColors.get(r);
  };
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++) {
      const c4 = (k * NX + i) * 4;
      const n = k * NX + i;
      let col = null;
      if (lv.wall[n] === WALL) col = [40, 34, 58];
      else if (lv.wall[n] === RAIL) col = [80, 120, 170];
      else if (lv.wall[n] === BLOCK) col = [150, 110, 110];
      else if (lv.wall[n] === FENCE) col = [60, 110, 70];
      else if (lv.hole[n]) col = [255, 170, 60];
      else if (lv.outdoor[n]) col = OUTDOOR_MAP[lv.outdoor[n]];
      else if (lv.floor[n]) col = lv.room[n] ? roomColor(lv.room[n]) : [236, 232, 222];
      if (lv.occ[n] && !lv.wall[n] && lv.floor[n]) col = col.map((v) => v * 0.82);
      if (col) {
        img.data[c4] = col[0];
        img.data[c4 + 1] = col[1];
        img.data[c4 + 2] = col[2];
        img.data[c4 + 3] = 255;
      }
    }
  // walkable stairs on the lower level
  for (const s of world.stairs) {
    if (s.level !== L) continue;
    for (let k = s.k0; k < s.k1; k++)
      for (let i = s.i0; i < s.i1; i++) {
        const c4 = (k * NX + i) * 4;
        const stripe = (k % 4) < 2 ? 200 : 170;
        img.data[c4] = 255;
        img.data[c4 + 1] = stripe;
        img.data[c4 + 2] = 60;
        img.data[c4 + 3] = 255;
      }
  }
  g.putImageData(img, 0, 0);
  levelImages[L] = c;
  return c;
}

// map colours of the schoolyard ground (asphalt, grass, football pitch, sand, rubber)
const OUTDOOR_MAP = { 1: [170, 172, 176], 2: [150, 205, 120], 3: [96, 176, 88], 4: [236, 214, 160], 5: [214, 120, 100] };

function hsl(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

const toPx = (x) => (x - OX) / CELL;
const toPz = (z) => (z - OZ) / CELL;

export function drawMinimap(L, p, people) {
  const c = $('minimap');
  const g = c.getContext('2d');
  const W = c.width;
  const H = c.height;
  const view = 26; // metres across
  const scale = W / (view / CELL);
  g.save();
  g.fillStyle = '#1a1230';
  g.fillRect(0, 0, W, H);
  g.imageSmoothingEnabled = false;
  g.translate(W / 2, H / 2);
  g.scale(scale, scale);
  g.translate(-toPx(p.x), -toPz(p.z));
  g.drawImage(levelImage(L), 0, 0);
  for (const s of people) {
    if (s.L !== L) continue;
    g.fillStyle = s.color;
    g.beginPath();
    g.arc(toPx(s.x), toPz(s.z), s.r || 3.4, 0, Math.PI * 2);
    g.fill();
    if (s.hunting) {
      g.strokeStyle = '#ff2d4b';
      g.lineWidth = 1.6;
      g.stroke();
    }
  }
  g.restore();
  // the player arrow (map is north-up)
  g.save();
  g.translate(W / 2, H / 2);
  g.rotate(-p.camYaw);
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.beginPath();
  g.moveTo(0, 0);
  g.arc(0, 0, W * 0.38, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
  g.closePath();
  g.fill();
  g.restore();
  g.save();
  g.translate(W / 2, H / 2);
  g.rotate(-p.yaw);
  g.fillStyle = '#ff7f2a';
  g.strokeStyle = '#fff';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(0, -11);
  g.lineTo(8, 9);
  g.lineTo(0, 4);
  g.lineTo(-8, 9);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
  g.fillStyle = '#fff';
  g.font = 'bold 18px sans-serif';
  g.fillText('N', W / 2 - 6, 20);
}

let mapLevel = 0;
let mapPeople = [];
let mapPlayer = null;
export function openBigMap(L, p, people) {
  mapLevel = L;
  mapPlayer = p;
  mapPeople = people || [];
  drawBigMap();
}
function drawBigMap() {
  const c = $('bigmap');
  const g = c.getContext('2d');
  g.fillStyle = '#1a1230';
  g.fillRect(0, 0, c.width, c.height);
  // fit the part of the grid that this level actually uses
  let bx0 = Infinity;
  let bz0 = Infinity;
  let bx1 = -Infinity;
  let bz1 = -Infinity;
  for (const r of mapLevel === 0 ? [...FOOTPRINTS[0], YARD.rect] : FOOTPRINTS[mapLevel]) {
    bx0 = Math.min(bx0, toPx(r[0]) - 4);
    bz0 = Math.min(bz0, toPz(r[1]) - 4);
    bx1 = Math.max(bx1, toPx(r[2]) + 5);
    bz1 = Math.max(bz1, toPz(r[3]) + 5);
  }
  const s = Math.min(c.width / (bx1 - bx0), c.height / (bz1 - bz0));
  const offX = (c.width - (bx1 - bx0) * s) / 2 - bx0 * s;
  const offZ = (c.height - (bz1 - bz0) * s) / 2 - bz0 * s;
  g.save();
  g.translate(offX, offZ);
  g.save();
  g.imageSmoothingEnabled = false;
  g.scale(s, s);
  g.drawImage(levelImage(mapLevel), 0, 0);
  g.restore();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const r of world.rooms) {
    if (r.level !== mapLevel || r.type === 'lobby') continue;
    const size = Math.max(12, Math.min(22, s * (r.area < 25 ? 1.6 : 2.6)));
    g.font = `bold ${size}px Trebuchet MS, sans-serif`;
    g.fillStyle = '#2a1f45';
    g.fillText(r.name, toPx(r.cx) * s, toPz(r.cz) * s);
  }
  if (mapLevel === 0) {
    g.font = 'bold 22px Trebuchet MS, sans-serif';
    g.fillStyle = '#1f4d22';
    g.fillText('🌳 ' + YARD.name, toPx((YARD.rect[0] + YARD.rect[2]) / 2 - 14) * s, toPz(-20) * s);
  }
  for (const st of world.stairs) {
    for (const end of [st.bottom, st.top]) {
      if (end.L !== mapLevel) continue;
      g.font = 'bold 13px Trebuchet MS, sans-serif';
      g.fillStyle = '#b35c00';
      const lbl = end === st.bottom ? '↑ ' + LEVEL_NAMES[st.level + 1] : '↓ ' + LEVEL_NAMES[st.level];
      g.fillText(lbl, toPx(end.x) * s, toPz(end.z) * s);
    }
  }
  for (const p of mapPeople) {
    if (p.L !== mapLevel) continue;
    g.fillStyle = p.color;
    g.beginPath();
    g.arc(toPx(p.x) * s, toPz(p.z) * s, p.r ? p.r * 2.4 : 9, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = p.hunting ? '#ff2d4b' : '#fff';
    g.lineWidth = p.r ? 1.5 : 3;
    g.stroke();
  }
  if (mapPlayer && mapPlayer.L === mapLevel) {
    g.save();
    g.translate(toPx(mapPlayer.x) * s, toPz(mapPlayer.z) * s);
    g.rotate(-mapPlayer.yaw);
    g.fillStyle = '#ff7f2a';
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, -16);
    g.lineTo(12, 13);
    g.lineTo(0, 6);
    g.lineTo(-12, 13);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
  g.restore();
  g.fillStyle = '#fff';
  g.font = 'bold 22px sans-serif';
  g.textAlign = 'left';
  g.fillText('N ↑', 14, 24);
  [...$('map-tabs').children].forEach((b, i) => b.classList.toggle('on', i === mapLevel));
  $('map-legend').textContent = 'Orange = trappa · Du är den orange pilen' + (mapPeople.length ? ' · Stora prickar = personal, små gula = elever (röd ring = jagar dig)' : '');
}

// ---------------------------------------------------------------------------- missions, events, combo
let lastMissionKey = '';
export function setMissions(list, found, total, runCrayons) {
  const key = list.map((m) => m.id + m.count + (m.completed ? 'd' : '')).join('|') + found + ':' + runCrayons;
  if (key === lastMissionKey) return;
  lastMissionKey = key;
  const box = $('missions');
  box.innerHTML = '';
  const head = document.createElement('div');
  head.className = 'head';
  head.innerHTML = `<span>📋 Uppdrag</span><span>🖍️ ${found}/${total}</span>`;
  box.appendChild(head);
  for (const m of list) {
    const el = document.createElement('div');
    el.className = 'm' + (m.completed ? ' done' : '') + (m.fresh ? ' fresh' : '');
    m.fresh = false;
    el.innerHTML = `${m.completed ? '✅ ' : ''}${escapeHtml(m.text)}${m.goal > 1 ? ` (${m.count}/${m.goal})` : ''}<small>+${m.reward} 🪙 · +${m.reward} poäng</small>`;
    box.appendChild(el);
  }
}
export function resetMissionsView() {
  lastMissionKey = '';
}

export function showCombo(n, pts) {
  const el = $('combo');
  if (n < 2) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.querySelector('b').textContent = `KOMBO ×${n}!`;
  el.querySelector('span').textContent = pts ? `+${pts} poäng` : '';
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}
export function comboTimer(f) {
  const bar = $('combo').querySelector('.bar');
  bar.style.transform = `scaleX(${Math.max(0, Math.min(1, f))})`;
}

export function showEvent(ev) {
  const el = $('event');
  document.body.classList.toggle('has-event', !!ev);
  if (!ev) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.className = ev.name.startsWith('Brand') ? 'brand' : '';
  el.querySelector('.ico').textContent = ev.icon;
  el.querySelector('b').textContent = ev.name;
  el.querySelector('small').textContent = ev.text;
}
export function eventTimer(f) {
  $('event').querySelector('.bar').style.transform = `scaleX(${Math.max(0, Math.min(1, f))})`;
}

// little stars that fly from the scared person to the wanted meter
export function flyStars(x, y, n) {
  const box = $('flyers');
  const target = $('st-wanted').getBoundingClientRect();
  for (let i = 0; i < Math.min(8, n); i++) {
    const s = document.createElement('i');
    s.textContent = '★';
    s.style.left = x + (Math.random() - 0.5) * 40 + 'px';
    s.style.top = y + (Math.random() - 0.5) * 40 + 'px';
    box.appendChild(s);
    setTimeout(() => {
      s.style.transform = `translate(${target.left + target.width / 2 - x}px, ${target.top + target.height / 2 - y}px) scale(0.5)`;
      s.style.opacity = '0.2';
    }, 30 + i * 60);
    setTimeout(() => s.remove(), 1000 + i * 60);
  }
}

export function setMenuInfo(html) {
  $('menu-info').innerHTML = html;
}

// ---------------------------------------------------------------------------- achievements screen
export function renderUnlocks(P) {
  const prog = P.progress();
  const got = Object.keys(prog.achievements).length;
  $('unlock-summary').textContent = `${got}/${P.ACHIEVEMENTS.length} utmärkelser · 🖍️ ${P.crayonsFound()}/${P.CRAYON_COUNT} guldkritor · ${prog.stats.wins} vinster på ${prog.stats.games} rundor`;
  const ab = $('achievements');
  ab.innerHTML = '';
  for (const a of P.ACHIEVEMENTS) {
    const el = document.createElement('div');
    el.className = 'ach' + (prog.achievements[a.id] ? ' got' : '');
    const o = P.outfitFor(a.id);
    el.innerHTML = `<span class="i">${a.icon}</span><span><b>${escapeHtml(a.name)}</b>${escapeHtml(a.desc)}${o ? ` <small>(👕 ${escapeHtml(o.name)} gratis)</small>` : ''}</span>`;
    ab.appendChild(el);
  }
}

// The challenge screen: what the match is, who plays and what is at stake.
export function openChallenge(o, money) {
  const sp = o.sport;
  const list = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' och ' + a[a.length - 1] : a[0] || '');
  $('ch-title').textContent = `${sp.icon} ${sp.title}`;
  $('ch-us').innerHTML = `<b>Ditt lag:</b> du${o.names.us.length ? ' + ' + escapeHtml(list(o.names.us)) : ''}`;
  $('ch-them').innerHTML = `<b>Mot:</b> ${escapeHtml(list(o.names.them))}`;
  $('ch-ref').hidden = !o.names.ref;
  $('ch-ref').innerHTML = o.names.ref ? `<b>Domare:</b> ${escapeHtml(o.names.ref)}` : '';
  $('ch-win').textContent = `+${money.win} 🪙`;
  $('ch-lose').textContent = `−${money.lose} 🪙`;
  $('ch-rules').innerHTML = sp.rules.map((r) => `<li>${r}</li>`).join('');
  $('ch-keys').innerHTML = sp.keys;
  showScreen('challenge');
}

export function setPausePiggy(html) {
  $('pause-piggy').innerHTML = html;
}

// personal best and new achievements on the end screens
export function setEndExtra(prefix, extra) {
  const box = $(prefix + '-extra');
  let html = '';
  if (extra.best) html += '<span class="record">🎉 Nytt personligt rekord!</span><br>';
  else if (extra.bestScore !== null && extra.bestScore !== undefined) html += `Ditt bästa: <b>${fmt(extra.bestScore)} poäng</b><br>`;
  if (extra.missions) html += `📋 ${extra.missions} uppdrag klara · `;
  if (extra.crayons !== undefined) html += `🖍️ ${extra.crayons} guldkritor i rundan<br>`;
  if (extra.piggy !== undefined) html += `<span class="piggy-line">🐷 <b>+${fmt(extra.piggy)}</b> till spargrisen${extra.doubled ? ' (dubbelt för vinsten!)' : ''} · du har <b>${fmt(extra.bank)}</b></span><br>`;
  if (extra.achievements && extra.achievements.length) html += extra.achievements.map((a) => `<span class="newach">${a.icon} ${escapeHtml(a.name)}</span>`).join('');
  box.innerHTML = html;
}
