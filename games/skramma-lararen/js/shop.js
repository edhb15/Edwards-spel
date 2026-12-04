// The shop ("Affären"): buy and choose people and clothes with the money in the piggy bank.
// The 3D pictures are drawn by main.js (hooks.thumb / hooks.showcase) with the game's own renderer.
import * as P from './progress.js';
import { sfx } from './audio.js';

let hooks = null; // { thumb(canvas, look, key), showcase(canvas, look, key), changed() }
const state = { tab: 'people', focus: null };
const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('sv-SE').replace(/\s/g, ' ');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function initShop(h) {
  hooks = h;
  for (const b of document.querySelectorAll('.shop-tabs [data-tab]')) {
    b.addEventListener('click', () => {
      if (state.tab === b.dataset.tab) return;
      sfx.click();
      state.tab = b.dataset.tab;
      state.focus = null;
      render();
    });
  }
}

export function openShop(tab) {
  if (tab) state.tab = tab;
  state.focus = null;
  render();
}

const isPeople = () => state.tab === 'people';
const list = () => (isPeople() ? P.PEOPLE : P.OUTFITS);
const owned = (it) => (isPeople() ? P.personOwned(it) : P.outfitUnlocked(it));
const current = () => (isPeople() ? P.currentPerson() : P.currentOutfit());
// people are shown in their own clothes, clothes on the person you play as
const lookOf = (it) => (isPeople() ? P.lookFor(it, P.OUTFITS[0]) : P.lookFor(P.currentPerson(), it));
const keyOf = (it) => (isPeople() ? 'p:' + it.id : 'o:' + P.currentPerson().id + ':' + it.id);

function pixelCanvas(canvas) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function render() {
  $('shop-bank').textContent = fmt(P.bank());
  for (const b of document.querySelectorAll('.shop-tabs [data-tab]')) b.classList.toggle('on', b.dataset.tab === state.tab);
  const cur = current();
  const focus = list().find((x) => x.id === state.focus) || cur;
  const grid = $('shop-grid');
  grid.innerHTML = '';
  for (const it of list()) {
    const b = document.createElement('button');
    b.type = 'button';
    const have = owned(it);
    const can = !have && P.bank() >= it.price;
    b.className = 'shop-item' + (it === cur ? ' on' : '') + (it === focus ? ' focus' : '') + (have ? ' owned' : can ? ' can' : ' cant');
    b.dataset.id = it.id;
    const tag = it === cur ? '✓ Vald' : have ? 'Din' : `🐷 ${fmt(it.price)}`;
    const ach = !isPeople() && it.unlock && !have ? '<i class="ach-hint" title="Kan också låsas upp med en utmärkelse">🏅</i>' : '';
    b.innerHTML = `<canvas></canvas><b>${esc(it.name)}</b><small>${tag}</small>${ach}`;
    b.addEventListener('click', () => {
      sfx.click();
      state.focus = it.id;
      render();
    });
    grid.appendChild(b);
  }
  renderDetail(focus, cur);
  // pictures: after layout, so the canvases have their real size
  requestAnimationFrame(() => {
    for (const b of grid.children) {
      const it = list().find((x) => x.id === b.dataset.id);
      const c = b.querySelector('canvas');
      if (!it || !c) continue;
      pixelCanvas(c);
      hooks.thumb(c, lookOf(it), keyOf(it));
    }
    const pv = $('shop-preview');
    pixelCanvas(pv);
    hooks.showcase(pv, lookOf(focus), keyOf(focus) + ':' + pv.width + 'x' + pv.height);
  });
}

function renderDetail(it, cur) {
  const box = $('shop-detail');
  const have = owned(it);
  let html = `<h3>${esc(it.name)}</h3>`;
  if (isPeople()) {
    html += it.perk ? `<p class="perk">⭐ <b>Specialförmåga:</b> ${esc(it.perk.text)}</p>` : '<p class="perk">Ingen specialförmåga – men gratis!</p>';
  } else {
    const a = it.unlock ? P.ACHIEVEMENTS.find((x) => x.id === it.unlock) : null;
    if (a) html += `<p class="perk">${P.progress().achievements[a.id] ? '🏅 Upplåst med' : '🏅 Gratis om du klarar'} <b>${esc(a.icon + ' ' + a.name)}</b> (${esc(a.desc)})</p>`;
    else if (!it.price) html += '<p class="perk">Kläderna personen har på sig från början.</p>';
  }
  if (it === cur) html += '<button class="btn primary" type="button" disabled>✓ Vald</button>';
  else if (have) html += '<button class="btn primary" type="button" data-shop="choose">Välj</button>';
  else if (P.bank() >= it.price) html += `<button class="btn primary buy" type="button" data-shop="buy">Köp för ${fmt(it.price)} 🐷</button>`;
  else {
    html += `<button class="btn primary" type="button" disabled>Köp för ${fmt(it.price)} 🐷</button>`;
    html += `<p class="need">Du behöver <b>${fmt(it.price - P.bank())}</b> till – spela en runda till!</p>`;
  }
  box.innerHTML = html;
  const btn = box.querySelector('[data-shop]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    if (btn.dataset.shop === 'buy') {
      const why = P.buy(isPeople() ? 'person' : 'outfit', it.id);
      if (why) return;
      sfx.mission();
      flash(it.id);
    } else {
      if (isPeople()) P.setPerson(it.id);
      else P.setOutfit(it.id);
      sfx.click();
    }
    hooks.changed();
    render();
  });
}

function flash(id) {
  requestAnimationFrame(() => {
    const el = document.querySelector(`.shop-item[data-id="${id}"]`);
    if (el) el.classList.add('bought');
    const pig = $('shop-bank').parentElement;
    pig.classList.remove('bump');
    void pig.offsetWidth;
    pig.classList.add('bump');
  });
}
