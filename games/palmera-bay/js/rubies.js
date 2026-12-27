// Rubies: the finest thing you can own in Palmera Bay. Two of them are hidden in town, and the two
// jewellers sell them for $100,000 each – or hand one over at gunpoint, but only once: a jeweller you
// robbed never opens the case for you again. Whoever has the most rubies is "Rikaste mannen" on the start
// page: an online high score in the same database as the other games on the site (js/config.js).
import { store } from './util.js';
import { AWAY } from './places.js';

export const RUBY_PRICE = 100000;
// where the two hidden ones are (nobody hid any in Santa Marea)
export const RUBY_SPOTS = AWAY ? [] : [{ id: 'pier', x: 404, z: 6 }, { id: 'hills', x: -1047, z: 1763 }];
// a red gem for the menus (there is no emoji for one)
export const RUBY_ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="#e0143c" d="M18 10h28l14 16-28 30L4 26z"/><path fill="#ff6f8b" d="M18 10l-14 16h16z"/><path fill="#ffb3c1" d="M18 10h28L32 26z" opacity=".9"/><path fill="#ff3d62" d="M46 10l14 16H44z"/><path fill="#b50d2e" d="M44 26h16L32 56z"/><path fill="#f5274f" d="M20 26h24L32 56z"/></svg>');

const KEY = 'palmera:rubies', TOP_KEY = 'palmera:richest', NAME_KEY = 'eoj:name'; // (the same name as in the other games)
const BOARD = 'u:rubies:palmera'; // (boards that start with u: are not shown in the world map's feed: this game is hidden)
const MAX = 99999999; // the most the table takes
const BAD = ['fitta', 'kuk', 'hora', 'jävla', 'javla', 'neger', 'nigg', 'fuck', 'shit', 'cunt', 'dick', 'bitch', 'whore', 'slut', 'cock', 'pussy', 'hitler', 'nazi', 'rape', 'våldt', 'bög', 'fag', 'retard', 'mongo', 'porr', 'porn', 'sex'];

// names are public: short and clean (null: pick another one)
export function cleanName(raw) {
  const n = String(raw || '').replace(/[^\p{L}\p{N} _\-.]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12).trim();
  if (!n) return null;
  const flat = n.toLowerCase().replace(/[^a-zåäö0-9]/g, '').replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's');
  return BAD.some((b) => flat.includes(b)) ? null : n;
}
function savedName() {
  try {
    const raw = localStorage.getItem(NAME_KEY);
    try {
      return cleanName(JSON.parse(raw));
    } catch (e) {
      return cleanName(raw);
    }
  } catch (e) {
    return null;
  }
}
async function table(query, body) {
  const c = window.EOJ_CONFIG || {};
  if (!c.supabaseUrl || !c.supabaseKey) throw new Error('offline');
  const headers = { apikey: c.supabaseKey };
  if (/^eyJ/.test(c.supabaseKey)) headers.Authorization = 'Bearer ' + c.supabaseKey;
  if (body) Object.assign(headers, { 'Content-Type': 'application/json', Prefer: 'return=minimal' });
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(c.supabaseUrl.replace(/\/$/, '') + '/rest/v1/scores' + query, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body), signal: ctl.signal });
    if (!r.ok) throw new Error('http ' + r.status);
    return body ? null : await r.json();
  } finally {
    clearTimeout(timer);
  }
}

export class Rubies {
  constructor() {
    const s = store(KEY) || {}, list = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []);
    this.n = Number.isFinite(s.n) ? Math.min(MAX, Math.max(0, Math.floor(s.n))) : 0;
    this.found = list(s.found); // the hidden ones you have taken
    this.robbed = list(s.robbed); // the jewellers you have robbed
    this.sent = s.sent && typeof s.sent === 'object' ? s.sent : null; // { name, n }: the last score that got through
    this.name = savedName();
    this.top = store(TOP_KEY); // { name, n }: the richest one, as far as we know
    this.busy = false;
    this.onChange = null; // (the start page draws itself again)
  }
  save() {
    store(KEY, { n: this.n, found: this.found, robbed: this.robbed, sent: this.sent });
  }
  add() {
    this.n = Math.min(MAX, this.n + 1);
    this.save();
    this.sync();
  }
  find(id) {
    if (this.found.includes(id)) return;
    this.found.push(id);
    this.add();
  }
  // a jeweller hands one over: never again
  rob(U) {
    if (this.wasRobbed(U)) return;
    this.robbed.push(U.name);
    this.add();
  }
  wasRobbed(U) {
    return !!U && U.sub === 'jewels' && this.robbed.includes(U.name);
  }
  count() {
    return this.n === 1 ? '1 ruby' : this.n.toLocaleString('en-US') + ' rubies';
  }

  // ------------------------------------------------------------------ the high score
  setName(raw) {
    const n = cleanName(raw);
    if (!n) return false;
    this.name = n;
    store(NAME_KEY, n);
    this.sync();
    return true;
  }
  // the richest: the best one online, or you if you have more than that
  richest() {
    const T = this.top && this.top.name && this.top.n > 0 ? this.top : null;
    if (this.name && this.n > (T ? T.n : 0)) return { name: this.name, n: this.n, me: true };
    return T && { ...T, me: !!this.name && T.name.toLowerCase() === this.name.toLowerCase() };
  }
  // send your score if it is news (it is tried again the next time if it didn't get through)
  async sync() {
    if (this.onChange) this.onChange();
    this.again = this.busy; // (something changed on the way: once more when this one is done)
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.name && this.n > 0 && !(this.sent && this.sent.name === this.name && this.sent.n >= this.n)) {
        const row = { name: this.name, n: this.n };
        await table('', { board: BOARD, name: row.name, score: row.n });
        this.sent = row;
        this.save();
      }
      // (the first to get there wins a tie)
      const rows = await table(`?board=eq.${encodeURIComponent(BOARD)}&select=name,score&order=score.desc,created_at.asc&limit=20`);
      const best = rows.find((r) => cleanName(r.name) && r.score >= 1);
      this.top = best ? { name: cleanName(best.name), n: Math.floor(best.score) } : null;
      store(TOP_KEY, this.top);
    } catch (e) {
      /* offline: what we knew last time will do */
    }
    this.busy = false;
    if (this.again) return this.sync();
    if (this.onChange) this.onChange();
  }
}
