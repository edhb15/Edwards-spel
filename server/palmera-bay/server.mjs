// The server behind Palmera Bay online. It passes on where everybody is, their shots, hits and explosions,
// remembers which buildings are damaged or down (so that they are for everybody, also those who come later),
// and runs the chat: every message is checked by an AI first, and whoever is rude can't write for five minutes.
//
// One room per city. All that is remembered is in memory: a restart gives a whole city again.
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { judge, chatReady } from './moderation.mjs';

const env = process.env;
const num = (v, d) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : d);
const PORT = num(env.PORT, 8787);
const ORIGINS = (env.ALLOWED_ORIGINS || 'https://edhb15.github.io').split(',').map((s) => s.trim()).filter(Boolean);
const MUTE_MS = num(env.MUTE_MS, 5 * 60 * 1000);
const REBUILD_MS = num(env.REBUILD_MS, 5 * 60 * 1000); // a building is back this long after the last hit...
const REBUILD_AWAY = 450; // ...when nobody is this close to it (metres)
const PER_ROOM = 32, TOTAL = 150;
const TICK = 100, NEAR = 700, SHOT_R = 450, HIT_R = 450;
const MAX_TEXT = 160;

const rooms = new Map(); // key -> { key, players: Map(id -> player), blds: Map(id -> { sum, x, z, at }) }
let nextId = 1, tick = 0;

// ------------------------------------------------------------------ small things
const finite = (a, min, max) => Array.isArray(a) && a.length >= min && a.length <= max && a.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 2e7);
const clean = (s, n) => Array.from(String(s ?? '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, n).join('');
const cleanName = (s) => clean(clean(s, 40).replace(/[^\p{L}\p{N} _\-.]/gu, ''), 12);
// so many at once, and so many a second after that
class Bucket {
  constructor(size, rate) {
    Object.assign(this, { size, rate, n: size, t: Date.now() });
  }
  take(k = 1) {
    const now = Date.now();
    this.n = Math.min(this.size, this.n + ((now - this.t) / 1000) * this.rate);
    this.t = now;
    if (this.n < k) return false;
    this.n -= k;
    return true;
  }
}
const send = (p, o) => p.ws.readyState === 1 && p.ws.send(typeof o === 'string' ? o : JSON.stringify(o));
function cast(room, o, not = null, near = null, r = 0) {
  const text = JSON.stringify(o);
  for (const p of room.players.values()) if (p !== not && (!near || (p.s && dist(p, near) < r))) send(p, text);
}
const dist = (p, q) => Math.hypot(p.s[0] - q[0], p.s[1] - q[1], p.s[2] - q[2]);

// ------------------------------------------------------------------ who may not write right now
const mutes = new Map(); // the player's own secret id -> until
const ipMutes = new Map(); // address -> { since, until }
const seen = new Map(); // secret id -> when it was first here
// (a new id from an address where somebody was just muted is most likely the same person in a new window;
// others who were already playing from there, a brother or a classmate, can go on writing)
function muteLeft(p) {
  const now = Date.now(), m = ipMutes.get(p.ip);
  const until = Math.max(mutes.get(p.key) || 0, m && seen.get(p.key) > m.since ? m.until : 0);
  return Math.max(0, until - now);
}
function mute(p) {
  const now = Date.now(), until = now + MUTE_MS;
  mutes.set(p.key, until);
  ipMutes.set(p.ip, { since: now, until });
  for (const room of rooms.values()) for (const q of room.players.values()) if (q.key === p.key) send(q, { t: 'muted', ms: MUTE_MS });
}

// ------------------------------------------------------------------ chat
const pending = new Set(); // secret ids with a message at the AI
async function chat(p, raw) {
  const text = clean(raw, MAX_TEXT);
  if (!text) return;
  const left = muteLeft(p);
  if (left) return send(p, { t: 'muted', ms: left });
  if (!chatReady) return send(p, { t: 'chatno', why: 'off' });
  if (pending.has(p.key) || !p.chatB.take()) return send(p, { t: 'chatno', why: 'slow' });
  pending.add(p.key);
  let verdict;
  try {
    verdict = await judge(text, { earlier: p.said });
  } finally {
    pending.delete(p.key);
  }
  if (verdict === 'rude') return mute(p);
  if (verdict !== 'ok') return send(p, { t: 'chatno', why: 'error' });
  p.said = [...p.said, text].slice(-3);
  if (p.room.players.has(p.id)) cast(p.room, { t: 'chat', id: p.id, name: p.name, text });
}
// Names are seen by everybody too, so they are checked the same way. Until then you are "Player 7".
const names = new Map(); // name -> 'ok' | 'rude'
async function checkName(p, name) {
  if (!name || !chatReady) return;
  let v = names.get(name);
  if (!v) {
    if (!p.nameB.take()) return;
    v = await judge(name, { name: true });
    if (v === 'error') return;
    if (names.size > 5000) names.clear();
    names.set(name, v);
  }
  if (v !== 'ok') return;
  p.name = name;
  if (p.room.players.has(p.id)) cast(p.room, { t: 'name', id: p.id, name });
}

// ------------------------------------------------------------------ messages from a player
const LOOK_MAX = 1800;
function hello(p, m) {
  const key = typeof m.key === 'string' && /^[\w-]{8,64}$/.test(m.key) ? m.key : null;
  const roomKey = typeof m.room === 'string' && /^[\w:-]{1,40}$/.test(m.room) ? m.room : null;
  if (!key || !roomKey) return p.ws.close(4000, 'bad hello');
  let room = rooms.get(roomKey);
  if (!room) {
    if (rooms.size >= 20) return p.ws.close(4001, 'full');
    rooms.set(roomKey, (room = { key: roomKey, players: new Map(), blds: new Map() }));
  }
  if (room.players.size >= PER_ROOM) return p.ws.close(4001, 'full');
  if (!seen.has(key)) seen.set(key, Date.now());
  Object.assign(p, { key, room, name: 'Player ' + p.id, look: look(m.look) });
  send(p, {
    t: 'welcome', id: p.id, name: p.name, muted: muteLeft(p), chat: chatReady,
    players: [...room.players.values()].map((q) => ({ id: q.id, name: q.name, look: q.look })),
    blds: [...room.blds].map(([i, b]) => [i, Math.round(b.sum)]),
  });
  cast(room, { t: 'join', id: p.id, name: p.name, look: p.look });
  room.players.set(p.id, p);
  checkName(p, cleanName(m.name));
}
const look = (o) => (o && typeof o === 'object' && !Array.isArray(o) && JSON.stringify(o).length <= LOOK_MAX ? o : null);

const ON = {
  // where you are (see js/online.js for what the numbers mean), and the shots since last time
  s(p, m) {
    if (!finite(m.s, 13, 26)) return;
    p.s = m.s;
    p.fresh = true;
    p.at = Date.now();
    const shots = Array.isArray(m.sh) ? m.sh.slice(0, 8).filter((a) => finite(a, 4, 16)) : [];
    const shells = Array.isArray(m.pr) ? m.pr.slice(0, 4).filter((a) => finite(a, 7, 7)) : [];
    if (shots.length || shells.length) cast(p.room, { t: 'shots', id: p.id, sh: shots, pr: shells }, p, p.s, SHOT_R);
  },
  hit(p, m) {
    const q = p.room.players.get(m.to);
    if (!q || q === p || !p.s || !q.s || !finite([m.d, m.x, m.z], 3, 3) || m.d <= 0) return;
    if ((p.s[12] | q.s[12]) & 7 || dist(p, q.s) > HIT_R) return; // (paused, down or on the title screen)
    const d = Math.min(150, m.d);
    if (p.dmgB.take(d)) send(q, { t: 'hit', id: p.id, d, x: m.x, z: m.z });
  },
  boom(p, m) {
    if (!p.s || !finite(m.b, 5, 5) || !p.boomB.take()) return;
    const b = m.b.slice();
    b[3] = Math.min(3.5, Math.max(0.2, b[3]));
    cast(p.room, { t: 'boom', id: p.id, b }, p, b, 1500);
  },
  // damage to buildings: [building, damage, x, y, z]. What counts is the sum of it all, so that everybody's
  // city ends up the same whichever order things arrive in.
  bld(p, m) {
    if (!p.s || !Array.isArray(m.l)) return;
    const out = [], now = Date.now();
    for (const a of m.l.slice(0, 80)) {
      if (!finite(a, 5, 5) || !Number.isInteger(a[0]) || a[0] < 2 || a[0] > 60000 || a[1] <= 0 || !p.bldB.take()) continue;
      const b = p.room.blds.get(a[0]) || { sum: 0 };
      b.sum = Math.min(1e6, b.sum + Math.min(20000, a[1]));
      Object.assign(b, { x: a[2], z: a[4], at: now });
      p.room.blds.set(a[0], b);
      out.push([a[0], Math.round(b.sum), a[2], a[3], a[4]]);
    }
    if (out.length) cast(p.room, { t: 'bld', id: p.id, l: out });
  },
  dead(p, m) {
    if (!p.deadB.take()) return;
    const by = p.room.players.get(m.by);
    cast(p.room, { t: 'dead', id: p.id, by: by && by !== p ? by.id : 0 });
  },
  look(p, m) {
    if (!p.lookB.take()) return;
    p.look = look(m.look);
    cast(p.room, { t: 'look', id: p.id, look: p.look }, p);
  },
  name(p, m) {
    const name = cleanName(m.name);
    if (name && name !== p.name) checkName(p, name);
  },
  chat(p, m) {
    if (typeof m.text === 'string') chat(p, m.text).catch((e) => console.error('[chat]', e));
  },
};

// ------------------------------------------------------------------ the server
const server = http.createServer((req, res) => {
  // (the game asks here first: a sleeping free server wakes up)
  let n = 0;
  for (const r of rooms.values()) n += r.players.size;
  res.writeHead(req.url === '/' || req.url.startsWith('/health') ? 200 : 404, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ ok: true, players: n, chat: chatReady }));
});
const local = (o) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 16 * 1024,
  verifyClient: ({ origin }) => ORIGINS.includes('*') || ORIGINS.includes(origin) || local(origin || ''),
});
wss.on('connection', (ws, req) => {
  if (wss.clients.size > TOTAL) return ws.close(4001, 'full');
  const p = {
    id: nextId++, ws, ip: String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim(), room: null, s: null, said: [], at: Date.now(),
    msgB: new Bucket(80, 40), dmgB: new Bucket(700, 500), boomB: new Bucket(20, 6), bldB: new Bucket(250, 80), deadB: new Bucket(4, 0.5), chatB: new Bucket(4, 0.4), nameB: new Bucket(3, 0.02), lookB: new Bucket(4, 0.5),
  };
  ws.on('error', () => {});
  ws.on('message', (data, binary) => {
    if (binary || !p.msgB.take()) return;
    let m;
    try {
      m = JSON.parse(data);
    } catch (e) {
      return;
    }
    if (!m || typeof m !== 'object') return;
    if (!p.room) return m.t === 'hello' ? hello(p, m) : undefined;
    if (Object.hasOwn(ON, m.t)) ON[m.t](p, m);
  });
  ws.on('close', () => {
    if (p.room && p.room.players.delete(p.id)) cast(p.room, { t: 'leave', id: p.id });
  });
});

// ten times a second: where everybody is (those far away only once a second, for the map)
setInterval(() => {
  tick++;
  for (const room of rooms.values()) {
    const all = [...room.players.values()].filter((q) => q.s);
    for (const p of all) {
      if (p.ws.bufferedAmount > 256 * 1024) continue; // (a slow line: skip a few)
      const l = [];
      for (const q of all) if (q !== p && (tick % 10 === q.id % 10 || (q.fresh && dist(p, q.s) < (p.s[13] === 2 || q.s[13] === 2 ? 2500 : NEAR)))) l.push([q.id, ...q.s]);
      if (l.length) send(p, { t: 'w', l });
    }
    for (const p of all) p.fresh = false;
  }
}, TICK);

// buildings that have been down long enough, with nobody near, are built up again (for everybody at once)
setInterval(() => {
  const now = Date.now();
  for (const [key, room] of rooms) {
    const back = [];
    for (const [i, b] of room.blds) {
      if (now - b.at < REBUILD_MS || [...room.players.values()].some((p) => p.s && Math.hypot(p.s[0] - b.x, p.s[2] - b.z) < REBUILD_AWAY)) continue;
      room.blds.delete(i);
      back.push(i);
    }
    if (back.length) cast(room, { t: 'fix', l: back });
    if (!room.players.size && !room.blds.size) rooms.delete(key);
  }
  for (const m of [mutes, ipMutes]) for (const [k, v] of m) if ((v.until || v) < now) m.delete(k);
  if (seen.size > 20000) seen.clear();
}, Math.min(5000, REBUILD_MS));

setInterval(() => {
  for (const ws of wss.clients) if (ws.readyState === 1) ws.ping();
}, 25000);
setInterval(() => {
  // nothing heard for a while: the computer went to sleep, or the tab is hidden (the game connects again)
  for (const room of rooms.values()) for (const p of room.players.values()) if (Date.now() - p.at > 90000) p.ws.terminate();
}, 10000);

server.listen(PORT, () => console.log(`Palmera Bay server on port ${PORT}, chat ${chatReady ? 'on' : 'OFF (OPENROUTER_API_KEY is missing)'}`));
process.on('SIGTERM', () => {
  for (const ws of wss.clients) ws.close(1012, 'restart');
  setTimeout(() => process.exit(0), 300);
});
