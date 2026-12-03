// High scores: shared online in the same Supabase table as the other games on the site
// (settings in js/config.js), with a copy on this device that also works offline.
//
// The online table only accepts scores >= 0, but in this game the score can be negative,
// so the online value is stored as score + OFFSET. Sorting still works the same way.
const BOARD = 'skramma-lararen';
const OFFSET = 1000000;
const LOCAL_KEY = 'skramma-lararen:highscores';
const NAME_KEY = 'eoj:name'; // same name as in the other games

const BAD = ['fitta', 'kuk', 'hora', 'jävla', 'javla', 'neger', 'nigg', 'fuck', 'shit', 'cunt', 'dick', 'bitch', 'whore', 'slut', 'cock', 'pussy', 'hitler', 'nazi', 'rape', 'våldt', 'bög', 'fag', 'retard', 'mongo', 'porr', 'porn', 'sex'];

export function cleanName(raw) {
  const n = String(raw || '')
    .replace(/[^\p{L}\p{N} _\-.]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12);
  if (!n) return null;
  const flat = n.toLowerCase().replace(/[^a-zåäö0-9]/g, '').replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's');
  if (BAD.some((b) => flat.includes(b))) return null;
  return n;
}

function store(k, v) {
  try {
    if (v === undefined) return JSON.parse(localStorage.getItem(k));
    localStorage.setItem(k, JSON.stringify(v));
  } catch (e) {
    return undefined;
  }
  return undefined;
}

export function savedName() {
  try {
    const raw = localStorage.getItem(NAME_KEY);
    if (!raw) return '';
    try {
      return JSON.parse(raw) || '';
    } catch (e) {
      return raw;
    }
  } catch (e) {
    return '';
  }
}

function cfg() {
  const c = window.EOJ_CONFIG || {};
  return c.supabaseUrl && c.supabaseKey ? c : null;
}
function headers(c, extra) {
  const h = Object.assign({ apikey: c.supabaseKey }, extra || {});
  if (/^eyJ/.test(c.supabaseKey)) h.Authorization = 'Bearer ' + c.supabaseKey;
  return h;
}

// ------------------------------------------------------------------ the world (Edwards och Johns spel)
// Like the other games on the site, the game tells the world map how much it is played:
//   u:time:skramma          every 2 minutes of active play (hurts the boss, counts for challenges)
//   u:res:skramma-lararen   a saved result (score + OFFSET, shown in the live feed)
const GAME_ID = 'skramma'; // the game's id on the world map (js/data.js in the site root)
const TIME_EVERY = 120;
let playT = 0;
function post(board, name, score) {
  const c = cfg();
  if (!c) return Promise.resolve(false);
  return withTimeout(
    fetch(c.supabaseUrl.replace(/\/$/, '') + '/rest/v1/scores', {
      method: 'POST',
      headers: headers(c, { 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
      body: JSON.stringify({ board, name, score: Math.max(0, Math.min(99999999, Math.round(score))) }),
    }),
    6000,
  ).then((r) => r.ok, () => false);
}
// Called every frame while a round is running (not paused). dt in seconds.
export function tickPlayTime(dt) {
  playT += Math.min(Math.max(dt, 0), 1);
  if (playT < TIME_EVERY) return;
  playT -= TIME_EVERY;
  post('u:time:' + GAME_ID, cleanName(savedName()) || 'Anonym', TIME_EVERY);
}

function localList() {
  const l = store(LOCAL_KEY);
  return Array.isArray(l) ? l : [];
}

// Save a result. Every result becomes a new row – nothing is ever overwritten.
export async function submitScore(name, score) {
  const clean = cleanName(name);
  if (!clean) throw new Error('name');
  try {
    localStorage.setItem(NAME_KEY, JSON.stringify(clean));
  } catch (e) {}
  const entry = { name: clean, score: Math.round(score), t: Date.now() };
  const list = localList();
  list.push(entry);
  store(LOCAL_KEY, list.slice(-500));
  let online = false;
  const c = cfg();
  if (c) {
    try {
      const value = Math.max(0, Math.min(99999999, Math.round(score) + OFFSET));
      const r = await withTimeout(
        fetch(c.supabaseUrl.replace(/\/$/, '') + '/rest/v1/scores', {
          method: 'POST',
          headers: headers(c, { 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
          body: JSON.stringify({ board: BOARD, name: clean, score: value }),
        }),
        6000,
      );
      online = r.ok;
    } catch (e) {
      online = false;
    }
    if (online) post('u:res:' + BOARD, clean, Math.round(score) + OFFSET);
  }
  return { name: clean, online, entry };
}

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

// Best results, highest first. { rows: [{name, score, t, mine}], online: bool }
export async function topScores(limit) {
  limit = limit || 15;
  const c = cfg();
  if (c) {
    try {
      const q = 'board=eq.' + encodeURIComponent(BOARD) + '&select=name,score,created_at&order=score.desc&limit=' + limit;
      const r = await withTimeout(fetch(c.supabaseUrl.replace(/\/$/, '') + '/rest/v1/scores?' + q, { headers: headers(c) }), 6000);
      if (r.ok) {
        const rows = await r.json();
        return { online: true, rows: rows.map((x) => ({ name: x.name, score: Math.round(x.score - OFFSET), t: Date.parse(x.created_at) })) };
      }
    } catch (e) {}
  }
  const rows = localList()
    .slice()
    .sort((a, b) => b.score - a.score || a.t - b.t)
    .slice(0, limit);
  return { online: false, rows };
}
