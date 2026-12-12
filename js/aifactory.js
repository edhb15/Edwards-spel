// Spelfabriken: describe a game, the AI builds it, the admin approves it – and then it shows up in the world.
//
// How it works (no server of our own):
//  1. The idea is saved in the Supabase table "scores" as rows "u:aq:<id>:<part>:<text>" (a board name is max 60 characters).
//  2. A GitHub Action (tools/ai-games/worker.mjs) runs every 5 minutes, asks an AI (through OpenRouter) to build the game and saves it in
//     ai-games/games/<id>.html. The list of all games is ai-games/games.json.
//  3. The admin reviews the game on admin.html (?admin&code=...). Approved games get an arcade machine outside Spelfabriken
//     and a place in "Alla spel".
(function () {
  'use strict';
  const { h, toast, modal, closeModal } = W;

  const LIST_URL = 'ai-games/games.json';
  const MINE = 'eojw:ai-mine'; // [{ id, title, t }]
  const SEEN = 'eojw:ai-status'; // { id: status } – to notice when a game is ready
  const PER_DAY = 3;
  const CHUNK = 46; // 60 characters minus "u:aq:<id>:<part>:"
  const MAX_TITLE = 40, MAX_TEXT = 600;
  const IDEAS = [
    'Ett plattformsspel där en pingvin hoppar mellan isflak och samlar fiskar. Det kommer sälar som man måste hoppa över, och isflaken smälter.',
    'Ett rymdspel där man flyger ett laserskepp och skjuter sönder asteroider. Ibland kommer power-ups som ger dubbelskott eller sköld. En boss var tredje nivå.',
    'Ett 3D-racingspel där man kör gokart runt en bana med loopar mot tre datorbilar. Först i mål efter tre varv vinner.',
    'En hamster ska ta sig igenom en labyrint och hitta osten innan katten hittar hamstern. Labyrinten blir större för varje nivå.',
    'Ett fotbollsspel där man ska skjuta straffar mot en målvakt som blir bättre och bättre. Man har fem skott per omgång.',
    'Ett spel där man är en drake som flyger över en stad och samlar guldmynt, men man måste undvika flygplan och fåglar.',
  ];

  let list = { games: [] };
  let loadedAt = 0;
  let building = {};
  const mine = () => W.ls.get(MINE, []);
  const byId = (id) => list.games.find((g) => g.id === id);
  const approved = () => list.games.filter((g) => g.status === 'approved').sort((a, b) => ((a.approved || '') < (b.approved || '') ? 1 : -1));
  const playUrl = (g) => new URL('play.html?id=' + g.id, location.href).href;
  const safeColor = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#5ee7ff');

  // ---------------------------------------------------------------- data
  async function load() {
    try {
      const r = await fetch(LIST_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) {
        const data = await r.json();
        if (data && Array.isArray(data.games)) list = data;
      }
    } catch (e) {}
    loadedAt = Date.now();
    W.world.setAiGames(approved());
    noticeChanges();
    return list;
  }
  // "u:ab:<id>" = the robot has started building that game
  async function loadBuilding() {
    const rows = await W.rows({ prefix: 'u:ab:', since: new Date(Date.now() - 2 * 86400e3).toISOString(), limit: 500 });
    building = {};
    rows.forEach((r) => (building[r.board.slice(5)] = r.created_at));
  }
  function cfg() {
    const c = window.EOJ_CONFIG || {};
    return c.supabaseUrl && c.supabaseKey ? c : null;
  }
  async function post(board, score, name) {
    const c = cfg();
    if (!c) return false;
    const headers = { apikey: c.supabaseKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
    if (/^eyJ/.test(c.supabaseKey)) headers.Authorization = 'Bearer ' + c.supabaseKey;
    for (let tryNo = 0; tryNo < 3; tryNo++) {
      try {
        const r = await fetch(c.supabaseUrl.replace(/\/$/, '') + '/rest/v1/scores', { method: 'POST', headers, body: JSON.stringify({ board, name, score }) });
        if (r.ok) return true;
        if (r.status >= 400 && r.status < 500) return false;
      } catch (e) {}
      await new Promise((res) => setTimeout(res, 700 * (tryNo + 1)));
    }
    return false;
  }
  function newId() {
    const a = new Uint8Array(6);
    crypto.getRandomValues(a);
    return Array.from(a, (x) => (x % 36).toString(36)).join('');
  }
  const clean = (s, n) => Array.from(String(s || '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim()).slice(0, n).join('');
  // same word filter as player names, one word at a time
  const badTitle = (t) => t.split(/\s+/).some((w) => w.replace(/[^\p{L}\p{N}]/gu, '') && !W.cleanName(w.slice(0, 12)));
  const todayMine = () => mine().filter((m) => W.dayOf(m.t) === W.today()).length;

  async function sendIdea(title, text) {
    const id = newId();
    const chars = Array.from(title + '\n' + text);
    const parts = [];
    for (let i = 0; i < chars.length; i += CHUNK) parts.push(chars.slice(i, i + CHUNK).join(''));
    const name = W.profile.name;
    const ok = await Promise.all(parts.map((p, i) => post('u:aq:' + id + ':' + i.toString(36) + ':' + p, parts.length, name)));
    if (ok.includes(false)) return null;
    const m = mine();
    m.unshift({ id, title, t: Date.now() });
    W.ls.set(MINE, m.slice(0, 40));
    return id;
  }

  // ---------------------------------------------------------------- status of my games
  function statusOf(id) {
    const g = byId(id);
    const st = g ? g.status : null;
    if (st === 'review') return { icon: '✅', text: 'Klart! Testa ditt spel. Admin kollar det snart – blir det godkänt hamnar det i världen.', ready: true };
    if (st === 'approved') return { icon: '🌍', text: 'Publicerat! Ditt spel står i världen utanför Spelfabriken och alla kan spela det.', ready: true, live: true };
    if (st === 'rejected') return { icon: '🙈', text: 'Admin valde att inte lägga ut det här spelet i världen.', end: true };
    if (st === 'removed') return { icon: '🗑️', text: 'Spelet är borttaget från världen.', end: true };
    if (st === 'failed') return { icon: '😵', text: (g && g.note) || 'Det gick inte att bygga spelet.', end: true };
    if (st === 'dropped') return { icon: '🗑️', text: 'Admin tog bort idén innan den byggdes. Hitta på en ny!', end: true };
    if (building[id]) return { icon: '🛠️', text: 'AI:n bygger ditt spel just nu… Det brukar ta några minuter.', busy: true };
    if (!g && list.reviewIdeas !== false) return { icon: '💡', text: 'Admin kollar din idé först. Sedan bygger AI:n spelet – det tar några minuter.', wait: true };
    const s = list.stats;
    if (s && s.date === W.today() && s.built >= s.limit) return { icon: '⏳', text: 'Spelfabriken har byggt så många spel den hinner idag. Ditt spel byggs i morgon!', wait: true };
    return { icon: '⏳', text: 'I kö. Roboten vaknar ungefär var 5:e minut och börjar bygga.', wait: true };
  }
  function pending() {
    return mine().filter((m) => { const s = statusOf(m.id); return s.wait || s.busy; });
  }
  // A toast when one of my games is ready or approved – even while walking around in the world.
  function noticeChanges() {
    const seen = W.ls.get(SEEN, {});
    let changed = false;
    mine().forEach((m) => {
      const g = byId(m.id);
      if (!g || seen[m.id] === g.status) return;
      if (seen[m.id] !== undefined || Date.now() - m.t < 3 * 86400e3) {
        if (g.status === 'review') toast('🤖 Ditt spel "' + g.title + '" är klart! Gå till Spelfabriken och testa.', 'big');
        if (g.status === 'approved') toast('🌍 "' + g.title + '" är godkänt och står nu i världen!', 'big');
        if (g.status === 'failed') toast('😵 Spelfabriken kunde inte bygga "' + (g.title || m.title) + '".');
        if (g.status === 'dropped') toast('🗑️ Admin tog bort idén "' + m.title + '". Hitta på en ny!');
      }
      seen[m.id] = g.status;
      changed = true;
    });
    if (changed) W.ls.set(SEEN, seen);
  }

  // ---------------------------------------------------------------- UI
  const btn = (text, fn, cls) => h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick: fn }, text);
  function tile(g, big) {
    return h('div', { class: 'ai-tile' + (big ? ' big' : ''), style: 'background:' + safeColor(g.color), 'aria-hidden': 'true' }, g.emoji || '🎮');
  }
  function play(g) {
    W.insert('u:play:ai', 1);
    W.addXp(10);
    W.track('spela-ai-' + g.id, 'spela: ' + g.title);
    setTimeout(() => { location.href = playUrl(g); }, 200);
  }
  function share(g) {
    W.share(g.title, 'Spela ' + g.title + ' – ett spel som ' + g.by + ' gjorde i Spelfabriken!', playUrl(g));
  }
  function slotOf(g) {
    const s = W.world.structs.find((x) => x.slot && x.game && x.game.id === g.id);
    return s ? s.id : null;
  }

  function openGame(g) {
    const slot = slotOf(g);
    modal((g.emoji || '🎮') + ' ' + g.title, h('div', { class: 'ai-game' },
      tile(g, true),
      h('div', null,
        h('div', { class: 'tags' }, h('span', { class: 'tag' }, g.tag || 'Spelfabriken'), h('span', { class: 'tag alt' }, '🤖 Gjort i Spelfabriken')),
        g.desc ? h('p', null, g.desc) : null,
        g.how ? h('p', { class: 'muted small' }, '🎮 ' + g.how) : null,
        h('p', { class: 'muted small' }, '💡 Idé: ', h('b', null, g.by || 'någon'), ' – byggt av AI'),
        h('a', { class: 'btn big play-big', href: playUrl(g), onclick: (e) => { e.preventDefault(); play(g); } }, '▶ Spela ' + g.title),
        h('div', { class: 'row' },
          btn('📤 Dela', () => share(g), 'ghost'),
          slot ? btn('🚶 Gå till spelautomaten', () => { closeModal(); W.world.teleport(slot); }, 'ghost') : null,
          btn('🤖 Bygg ditt eget spel', () => openFactory('create'), 'ghost')))), { cls: 'wide' });
  }

  function gameCard(g) {
    return h('div', { class: 'ag ai-ag' }, tile(g),
      h('div', null, h('b', null, g.title), h('small', null, (g.tag || 'Spelfabriken') + ' · idé: ' + (g.by || '?')),
        h('div', { class: 'row' }, btn('▶ Spela', () => play(g), 'chip'), btn('ℹ️ Mer', () => openGame(g), 'chip ghost'))));
  }

  // The part of "Alla spel" that lists the players' games
  function allSection() {
    const games = approved();
    return h('div', null,
      h('h3', null, '🤖 Spelarnas spel – byggda i Spelfabriken'),
      games.length ? h('div', { class: 'all-games' }, games.map(gameCard)) : h('p', { class: 'muted' }, 'Inga än – bli först!'),
      h('div', { class: 'row' }, btn('✨ Bygg ditt eget spel', () => openFactory('create'), 'chip')));
  }

  function openFactory(tab) {
    tab = tab || (pending().length ? 'mine' : 'create');
    const body = h('div', { class: 'ai-factory' });
    const tabs = h('div', { class: 'tabs', role: 'tablist' });
    const pane = h('div');
    let timer = null;
    function setTab(t) {
      tab = t;
      tabs.innerHTML = '';
      [['create', '✨ Bygg ett spel'], ['mine', '🎮 Mina spel (' + mine().length + ')'], ['all', '🌍 Spelarnas spel (' + approved().length + ')']].forEach(([id, label]) =>
        tabs.appendChild(h('button', { type: 'button', role: 'tab', 'aria-selected': String(id === tab), class: id === tab ? 'sel' : '', onclick: () => setTab(id) }, label)));
      pane.innerHTML = '';
      pane.appendChild(tab === 'create' ? createPane() : tab === 'mine' ? minePane() : allPane());
    }
    function createPane() {
      const left = PER_DAY - todayMine();
      const title = h('input', { maxlength: MAX_TITLE, placeholder: 'T.ex. Pingvinhoppet', autocomplete: 'off', id: 'ai-title' });
      const text = h('textarea', { maxlength: MAX_TEXT, rows: 6, id: 'ai-text', placeholder: 'Vad gör man i spelet? Hur vinner man? Vad är svårt? Ska det vara 2D eller 3D?' });
      const count = h('small', { class: 'muted' }, '0 / ' + MAX_TEXT);
      const msg = h('p', { class: 'small', role: 'status' });
      text.addEventListener('input', () => { count.textContent = Array.from(text.value).length + ' / ' + MAX_TEXT; });
      const send = h('button', { class: 'btn big', type: 'submit', disabled: left <= 0 }, '✨ Bygg mitt spel!');
      const form = h('form', { class: 'ai-form', onsubmit: (e) => {
        e.preventDefault();
        const tt = clean(title.value, MAX_TITLE), tx = clean(text.value, MAX_TEXT);
        if (Array.from(tx).length < 15) { msg.textContent = 'Berätta lite mer om spelet (minst några meningar).'; text.focus(); return; }
        if (badTitle(tt)) { msg.textContent = 'Välj ett annat namn på spelet.'; title.focus(); return; }
        if (todayMine() >= PER_DAY) { msg.textContent = 'Du har redan beställt ' + PER_DAY + ' spel idag. Kom tillbaka i morgon!'; return; }
        W.needName(async () => {
          send.disabled = true;
          msg.textContent = '📨 Skickar till Spelfabriken…';
          const id = await sendIdea(tt, tx);
          if (!id) {
            send.disabled = false;
            msg.textContent = '😕 Det gick inte att skicka just nu (ingen kontakt med servern). Försök igen om en stund.';
            if (!document.body.contains(body)) toast('😕 Det gick inte att skicka till Spelfabriken. Försök igen!');
            return;
          }
          W.addXp(20);
          W.track('spelfabriken-bestall', 'spelfabriken: beställning');
          toast('🤖 Spelfabriken har fått din idé!', 'big');
          if (!document.body.contains(body)) openFactory('mine');
          else setTab('mine');
        }, 'Välj ett namn så att alla ser vem som kom på spelet.');
      } },
        h('label', { for: 'ai-title' }, 'Vad ska spelet heta?'), title,
        h('label', { for: 'ai-text' }, 'Beskriv spelet'), text,
        h('div', { class: 'ai-meta' }, count, h('small', { class: 'muted' }, left > 0 ? 'Du kan beställa ' + left + ' spel till idag.' : 'Du har beställt ' + PER_DAY + ' spel idag – kom tillbaka i morgon!')),
        h('div', { class: 'ai-ideas' }, h('small', { class: 'muted' }, '💡 Behöver du en idé? '),
          IDEAS.map((idea) => h('button', { type: 'button', class: 'btn chip', onclick: () => { text.value = idea; text.dispatchEvent(new Event('input')); text.focus(); } }, idea.split(' ').slice(0, 5).join(' ') + '…'))),
        h('div', { class: 'row' }, send),
        msg);
      return h('div', null,
        h('p', { class: 'lead' }, 'Beskriv spelet du drömmer om – så bygger AI:n det åt dig! När det är klart kan du spela det direkt. Om admin tycker att det är bra hamnar det i världen så att alla kan spela det.'),
        form,
        h('p', { class: 'muted small' }, (list.reviewIdeas !== false ? '⏱️ Admin kollar idén först, sedan bygger AI:n den på några minuter.' : '⏱️ Det tar oftast 5–15 minuter.') + ' Du kan stänga rutan och utforska världen under tiden – du får en notis när spelet är klart. Skriv inga riktiga namn och inget hemligt eller elakt: idén skickas till en AI och kan läsas av admin.'));
    }
    function minePane() {
      const m = mine();
      if (!m.length) return h('div', null, h('p', { class: 'muted' }, 'Du har inte byggt något spel än.'), h('div', { class: 'row' }, btn('✨ Bygg ditt första spel', () => setTab('create'), 'big')));
      return h('ul', { class: 'ai-mine' }, m.map((x) => {
        const g = byId(x.id) || { id: x.id, title: x.title || 'Mitt spel', emoji: '📦', color: '#30304b' };
        const s = statusOf(x.id);
        return h('li', { class: 'ai-item' + (s.busy ? ' busy' : '') }, tile(g),
          h('div', null,
            h('b', null, (g.status === 'dropped' ? x.title : g.title) || x.title || 'Mitt spel'), h('small', { class: 'muted' }, ' · ' + W.ago(new Date(x.t).toISOString())),
            h('p', { class: 'ai-status' }, h('span', { class: s.busy ? 'ai-spin' : '' }, s.icon), ' ', s.text),
            s.ready ? h('div', { class: 'row' }, btn('▶ Spela', () => play(g), 'chip'), s.live ? btn('📤 Dela', () => share(g), 'chip ghost') : null) : null));
      }));
    }
    function allPane() {
      const games = approved();
      if (!games.length) return h('div', null, h('p', { class: 'muted' }, 'Inga spel är publicerade än. Bygg ett – kanske blir ditt det första i världen!'), h('div', { class: 'row' }, btn('✨ Bygg ett spel', () => setTab('create'), 'big')));
      return h('div', { class: 'all-games' }, games.map(gameCard));
    }
    async function refresh() {
      if (!document.body.contains(body)) { clearInterval(timer); return; }
      await Promise.all([load(), loadBuilding()]);
      if (tab !== 'create' && document.body.contains(body)) setTab(tab);
    }
    body.append(tabs, pane);
    setTab(tab);
    modal('🤖 Spelfabriken', body, { cls: 'wide' });
    refresh();
    timer = setInterval(refresh, 20000);
  }

  // ---------------------------------------------------------------- world
  W.on('enter', (s) => {
    if (s.id === 'factory') openFactory();
    else if (s.type === 'ai' && s.game) openGame(s.game);
  });
  // check now and then if a game I ordered is ready
  setInterval(() => {
    if (document.hidden || !pending().length || Date.now() - loadedAt < 50000) return;
    Promise.all([load(), loadBuilding()]).catch(() => {});
  }, 60000);
  load();
  if (pending().length) loadBuilding().catch(() => {});

  W.ai = { open: openFactory, openGame, allSection, load, approved };
})();
