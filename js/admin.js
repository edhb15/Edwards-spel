// Admin page for Spelfabriken: review the games the AI has built and choose which ones come out in the world.
// Open it with  .../edwards-spel/?admin&code=YOUR-CODE  (the code is the GitHub secret ADMIN_CODE).
//
// New ideas can wait for the admin's OK before the AI builds them (the switch at the top; on by default).
// A decision is saved as a row "u:av:<id>:<action>:<time>:<token>" in the scores table. The token is made from the code,
// so the robot (tools/ai-games/worker.mjs) can check that it came from someone who knows it. The code itself is never saved.
(function () {
  'use strict';
  const ITERATIONS = 150000; // same as the robot
  const ACT = { approve: 1, reject: 2, remove: 3, rebuild: 4, drop: 5, build: 6, auto: 7, review: 8 };
  const CONFIG = 'config'; // the "id" of decisions about the robot itself (build new ideas directly or not)
  const PENDING = 'eoj-admin-pending';
  const $app = document.getElementById('app');
  let code = '';
  let list = { games: [] };
  let queue = [];
  let building = {};
  let loggedIn = false;
  const shown = {}; // previews that are open

  // ---------------------------------------------------------------- helpers
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((k) => { if (k !== null && k !== undefined && k !== false) e.append(typeof k === 'object' ? k : String(k)); });
    return e;
  }
  const btn = (text, fn, cls) => h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick: fn }, text);
  const ago = (iso) => {
    if (!iso) return '';
    const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
    return s < 60 ? 'nyss' : s < 3600 ? Math.floor(s / 60) + ' min sedan' : s < 86400 ? Math.floor(s / 3600) + ' tim sedan' : Math.floor(s / 86400) + ' d sedan';
  };
  const safeColor = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#30304b');
  const tile = (g) => h('div', { class: 'ai-tile', style: 'background:' + safeColor(g.color), 'aria-hidden': 'true' }, g.emoji || '📦');
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const swedishDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

  async function token(msg) {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('eoj-ai|' + msg), iterations: ITERATIONS }, key, 192));
    return btoa(String.fromCharCode(...bits)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // ---------------------------------------------------------------- Supabase (same table as the leaderboards)
  function db() {
    const c = window.EOJ_CONFIG || {};
    if (!c.supabaseUrl || !c.supabaseKey) return null;
    const headers = { apikey: c.supabaseKey };
    if (/^eyJ/.test(c.supabaseKey)) headers.Authorization = 'Bearer ' + c.supabaseKey;
    return { base: c.supabaseUrl.replace(/\/$/, '') + '/rest/v1/scores', headers };
  }
  async function rows(prefix, days) {
    const d = db();
    if (!d) return [];
    const since = new Date(Date.now() - days * 86400e3).toISOString();
    const q = d.base + '?select=board,name,score,created_at&board=like.' + encodeURIComponent(prefix + '*') + '&created_at=gte.' + encodeURIComponent(since) + '&order=created_at.asc';
    const out = [];
    try {
      // Supabase gives at most 1000 rows per request: read in pages
      for (let offset = 0; offset < 20000; offset += 1000) {
        const r = await fetch(q + '&limit=1000&offset=' + offset, { headers: d.headers });
        if (!r.ok) break;
        const page = await r.json();
        out.push(...page);
        if (page.length < 1000) break;
      }
    } catch (e) {}
    return out;
  }
  async function post(board) {
    const d = db();
    if (!d) return false;
    try {
      const r = await fetch(d.base, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }, d.headers), body: JSON.stringify({ board, name: 'Världen', score: 0 }) });
      return r.ok;
    } catch (e) {
      return false;
    }
  }

  // ---------------------------------------------------------------- data
  async function load() {
    try {
      const r = await fetch('ai-games/games.json?t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) list = await r.json();
    } catch (e) {}
    list.games = list.games || [];
    const [req, built] = await Promise.all([rows('u:aq:', 7), rows('u:ab:', 7)]);
    building = {};
    built.forEach((r) => (building[r.board.slice(5)] = r.created_at));
    // ideas that are not finished yet (the same rules as the robot: all parts from the same person)
    const by = {};
    req.forEach((r) => {
      const m = /^u:aq:([a-z0-9]{6}):([0-9a-z]):([\s\S]*)$/.exec(r.board);
      if (!m) return;
      (by[m[1]] = by[m[1]] || []).push({ i: parseInt(m[2], 36), text: m[3], name: r.name, n: r.score, at: r.created_at });
    });
    queue = [];
    Object.entries(by).forEach(([id, parts]) => {
      const first = parts.find((p) => p.i === 0);
      if (!first) return;
      const got = [];
      parts.forEach((p) => { if (p.name === first.name && p.n === first.n && got[p.i] === undefined) got[p.i] = p.text; });
      const all = got.join('');
      const nl = all.indexOf('\n');
      const g = list.games.find((x) => x.id === id);
      if (g && g.status !== 'queued') return;
      queue.push({ id, by: first.name, at: first.at, title: nl < 0 ? '' : all.slice(0, nl), text: nl < 0 ? all : all.slice(nl + 1), complete: got.filter((x) => x !== undefined).length >= first.n });
    });
    list.games.filter((g) => g.status === 'queued' && !by[g.id]).forEach((g) => queue.push({ id: g.id, by: g.by, at: g.requested, title: (g.idea || {}).title, text: (g.idea || {}).text, complete: true }));
    queue.sort((a, b) => (a.at < b.at ? -1 : 1));
  }

  // ---------------------------------------------------------------- decisions
  const pendingAll = () => store.get(PENDING, {});
  const reviewMode = () => list.reviewIdeas !== false; // new ideas wait for an OK here before the AI builds them
  function pendingFor(g) {
    const p = pendingAll()[g.id];
    if (!p || Date.now() - p.t > 45 * 60e3) return null;
    const cur = g.id === CONFIG ? null : list.games.find((x) => x.id === g.id);
    const status = cur ? cur.status : null;
    const settled = { approve: 'approved', reject: 'rejected', remove: 'removed', drop: 'dropped' }[p.action];
    if (settled && status === settled) return null;
    if (p.action === 'build' && status) return null;
    if (p.action === 'rebuild' && cur && cur.built && Date.parse(cur.built) > p.t) return null;
    if (p.action === 'review' && reviewMode()) return null;
    if (p.action === 'auto' && !reviewMode()) return null;
    return p;
  }
  async function decide(g, action, el) {
    const name = g.title || 'Utan namn';
    const words = {
      reject: 'Neka "' + name + '"? Spelfilen tas bort.',
      remove: 'Ta bort "' + name + '" från världen? Spelfilen tas bort.',
      rebuild: 'Låta AI:n bygga "' + name + '" en gång till? Det räknas som ett av dagens spel.',
      drop: 'Ta bort idén "' + name + '"? Den byggs aldrig, och texten sparas inte.',
      auto: 'Låta roboten bygga alla nya idéer direkt, utan att du kollar dem först? Idéer som väntar nu börjar också byggas.',
    };
    if (words[action] && !confirm(words[action])) return;
    el.disabled = true;
    const a = ACT[action];
    const ts = Date.now().toString(36);
    const ok = await post('u:av:' + g.id + ':' + a + ':' + ts + ':' + (await token(g.id + '|' + a + '|' + ts)));
    if (!ok) { el.disabled = false; alert('Det gick inte att spara beslutet (ingen kontakt med databasen). Försök igen.'); return; }
    const p = pendingAll();
    p[g.id] = { action, t: Date.now() };
    store.set(PENDING, p);
    render();
  }

  // ---------------------------------------------------------------- UI
  function pendingText(p) {
    return {
      approve: '⏳ Godkänt! Roboten lägger ut spelet i världen inom ca 5–10 minuter.',
      reject: '⏳ Nekat. Roboten tar bort spelet inom ca 5–10 minuter.',
      remove: '⏳ Roboten tar bort spelet från världen inom ca 5–10 minuter.',
      rebuild: '⏳ Spelet byggs om. Det dyker upp här igen när AI:n är klar.',
      drop: '⏳ Idén tas bort. Roboten stryker den nästa gång den kör (ca 5–10 minuter).',
      build: '⏳ OK! Roboten börjar bygga spelet nästa gång den kör (ca 5–10 minuter).',
    }[p.action];
  }
  function card(g) {
    const p = pendingFor(g);
    const preview = h('div');
    function togglePreview(e) {
      shown[g.id] = !shown[g.id];
      e.currentTarget.textContent = shown[g.id] ? '⏹ Stäng' : '▶ Testa här';
      fillPreview();
    }
    function fillPreview() {
      preview.innerHTML = '';
      if (!shown[g.id]) return;
      const f = h('iframe', { src: 'ai-games/games/' + g.id + '.html', sandbox: 'allow-scripts allow-pointer-lock', allow: 'fullscreen; gamepad; autoplay', title: g.title });
      preview.append(h('div', { class: 'preview' }, f));
      f.addEventListener('load', () => f.focus());
    }
    fillPreview();
    const playable = g.status === 'review' || g.status === 'approved';
    const buttons = [];
    if (playable) {
      buttons.push(btn(shown[g.id] ? '⏹ Stäng' : '▶ Testa här', togglePreview, 'ghost'));
      buttons.push(h('a', { class: 'btn ghost', href: 'play.html?id=' + g.id, target: '_blank', rel: 'noopener' }, '↗ Ny flik'));
    }
    if (!p) {
      if (g.status === 'review') buttons.push(btn('✅ Godkänn – lägg ut i världen', (e) => decide(g, 'approve', e.currentTarget), 'ok'), btn('❌ Neka', (e) => decide(g, 'reject', e.currentTarget), 'no'));
      if (g.status === 'approved') buttons.push(btn('🗑️ Ta bort från världen', (e) => decide(g, 'remove', e.currentTarget), 'no'));
      if (!['approved', 'queued', 'dropped'].includes(g.status)) buttons.push(btn('🔁 Bygg om', (e) => decide(g, 'rebuild', e.currentTarget), 'ghost'));
    }
    const idea = g.idea || {};
    return h('div', { class: 'card' + (p ? ' done' : '') },
      h('div', { class: 'head' }, tile(g), h('div', null,
        h('h3', null, g.title || idea.title || 'Utan namn'),
        h('small', { class: 'muted' }, 'Idé: ' + (g.by || '?') + ' · beställt ' + ago(g.requested) + (g.built ? ' · byggt ' + ago(g.built) : '') + (g.approved ? ' · godkänt ' + ago(g.approved) : '') + (g.tag ? ' · ' + g.tag : '')))),
      g.status === 'dropped' ? h('p', { class: 'ai muted small' }, '🗑️ Idén togs bort innan den byggdes.') : h('div', { class: 'idea' }, h('b', null, 'Idén' + (idea.title ? ': ' + idea.title : '')), idea.text || '(ingen text)'),
      g.desc ? h('p', { class: 'ai' }, '🤖 ' + g.desc) : null,
      g.how ? h('p', { class: 'ai muted small' }, '🎮 ' + g.how) : null,
      g.note ? h('p', { class: 'ai muted small' }, '📝 ' + g.note) : null,
      buttons.length ? h('div', { class: 'row' }, buttons) : null,
      p ? h('div', { class: 'pending' }, pendingText(p)) : null,
      preview);
  }
  // an idea that is not built yet: waiting for an OK, in the queue or being built right now
  const isWaiting = (q) => reviewMode() && !list.games.some((g) => g.id === q.id) && !building[q.id];
  function queueCard(q) {
    const b = building[q.id];
    const waiting = isWaiting(q);
    const p = pendingFor(q);
    const buttons = [];
    if (!p && q.complete) {
      if (waiting) buttons.push(btn('✅ Bygg spelet', (e) => decide(q, 'build', e.currentTarget), 'ok'));
      buttons.push(btn('🗑️ Ta bort idén', (e) => decide(q, 'drop', e.currentTarget), 'no'));
    }
    const state = !q.complete ? 'alla delar har inte kommit fram' : b ? 'AI:n bygger det (startade ' + ago(b) + ')' : waiting ? 'väntar på ditt OK' : 'i kö';
    return h('div', { class: 'card' + (p ? ' done' : '') },
      h('div', { class: 'head' }, tile({ emoji: b ? '🛠️' : waiting ? '💡' : '⏳' }), h('div', null,
        h('h3', null, q.title || 'Utan namn'),
        h('small', { class: 'muted' }, 'Idé: ' + (q.by || '?') + ' · beställt ' + ago(q.at) + ' · ' + state))),
      h('div', { class: 'idea' }, h('b', null, 'Idén'), q.text || ''),
      buttons.length ? h('div', { class: 'row' }, buttons) : null,
      p ? h('div', { class: 'pending' }, pendingText(p)) : null);
  }
  function modeSwitch() {
    const p = pendingFor({ id: CONFIG });
    if (p) return h('span', null, '💡 Nya idéer: ⏳ ändras när roboten kör nästa gång…');
    return reviewMode()
      ? h('span', null, '💡 Nya idéer: ', h('b', null, 'du kollar dem först'), ' ', btn('Bygg direkt i stället', (e) => decide({ id: CONFIG, title: '' }, 'auto', e.currentTarget), 'chip'))
      : h('span', null, '💡 Nya idéer: ', h('b', null, 'byggs direkt'), ' ', btn('Kolla dem först i stället', (e) => decide({ id: CONFIG, title: '' }, 'review', e.currentTarget), 'chip'));
  }
  function section(title, items, make, emptyText) {
    return [h('h2', null, title + ' (' + items.length + ')'), items.length ? h('div', { class: 'cards' }, items.map(make)) : h('p', { class: 'empty' }, emptyText)];
  }

  function render() {
    $app.innerHTML = '';
    const repo = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] + '/' + (location.pathname.split('/')[1] || '') : 'edhb15/edwards-spel';
    const s = list.stats || {};
    const today = s.date === swedishDay() ? s.built : 0;
    const warn = !list.adminCheck ? h('p', { class: 'warn-box warn' }, '⚠️ Roboten har inte fått någon admin-kod än. Lägg in ADMIN_CODE under Settings → Secrets and variables → Actions på GitHub. Tills dess gör knapparna ingenting.') : null;
    $app.append(
      h('div', { class: 'panel adm-stats' },
        h('span', null, '✅ Inloggad'),
        h('span', null, '🛠️ Byggda idag: ', h('b', null, String(today || 0)), s.limit ? ' / ' + s.limit : ''),
        modeSwitch(),
        h('a', { href: 'https://github.com/' + repo + '/actions/workflows/ai-games.yml', target: '_blank', rel: 'noopener' }, '⚡ Kör roboten direkt (GitHub)'),
        btn('🔄 Uppdatera', async () => { await load(); render(); }, 'chip')),
      warn || '',
      ...(reviewMode() ? section('💡 Nya idéer – väntar på ditt OK', queue.filter(isWaiting), queueCard, 'Inga nya idéer just nu.') : []),
      ...section('🔍 Att granska', list.games.filter((g) => g.status === 'review'), card, 'Inga spel väntar på granskning just nu.'),
      ...section('🛠️ På väg', queue.filter((q) => !isWaiting(q)), queueCard, 'Inga beställningar i kön.'),
      ...section('🌍 Publicerade i världen', list.games.filter((g) => g.status === 'approved'), card, 'Inga publicerade spel än.'),
      ...section('🗂️ Nekade, borttagna och misslyckade', list.games.filter((g) => ['rejected', 'removed', 'failed', 'dropped'].includes(g.status)), card, 'Inga.'));
  }

  function loginForm(msg) {
    loggedIn = false;
    document.getElementById('logout').hidden = true;
    const input = h('input', { type: 'password', placeholder: 'Admin-kod', autocomplete: 'current-password', autofocus: true });
    $app.innerHTML = '';
    $app.append(h('div', { class: 'panel login' },
      h('h2', { style: 'margin-top:0' }, '🔒 Logga in'),
      h('p', { class: 'muted' }, 'Skriv admin-koden (samma som GitHub-hemligheten ADMIN_CODE).'),
      msg ? h('p', { class: 'warn-box' }, msg) : null,
      h('form', { onsubmit: (e) => { e.preventDefault(); login(input.value); } }, input, h('button', { class: 'btn', type: 'submit' }, 'Logga in'))));
    setTimeout(() => input.focus(), 30);
  }
  async function login(c) {
    code = String(c || '').trim();
    if (!code) return loginForm();
    $app.innerHTML = '';
    $app.append(h('div', { class: 'panel' }, 'Kollar koden…'));
    await load();
    if (list.adminCheck && (await token('check')) !== list.adminCheck) {
      try { sessionStorage.removeItem('eoj-admin-code'); } catch (e) {}
      return loginForm('Fel kod.');
    }
    try { sessionStorage.setItem('eoj-admin-code', code); } catch (e) {}
    loggedIn = true;
    document.getElementById('logout').hidden = false;
    render();
  }
  document.getElementById('logout').addEventListener('click', () => {
    try { sessionStorage.removeItem('eoj-admin-code'); } catch (e) {}
    code = '';
    loginForm();
  });

  // ---------------------------------------------------------------- start
  if (!window.crypto || !crypto.subtle) {
    $app.append(h('p', { class: 'warn-box' }, 'Admin-sidan måste öppnas via https.'));
    return;
  }
  const q = new URLSearchParams(location.search);
  let start = q.get('code') || '';
  if (start) history.replaceState(null, '', location.pathname + '?admin'); // don't leave the code in the address bar
  if (!start) { try { start = sessionStorage.getItem('eoj-admin-code') || ''; } catch (e) {} }
  if (start) login(start);
  else loginForm();

  // keep the page fresh while it is open (unless a game is being tested)
  setInterval(async () => {
    if (!loggedIn || document.hidden || Object.values(shown).some(Boolean)) return;
    await load();
    render();
  }, 30000);
})();
