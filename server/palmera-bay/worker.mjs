// The server behind Palmera Bay online. It passes on where everybody is, their shots, hits and explosions,
// and remembers which buildings are damaged or down (so that they are for everybody, also those who come later).
//
// It runs on Cloudflare: one Durable Object ("World") that everybody is connected to, with one room per city.
import { DurableObject } from 'cloudflare:workers';

const num = (v, d) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : d);
const REBUILD_AWAY = 450; // a building is only built up again when nobody is this close to it (metres)
const PER_ROOM = 32, TOTAL = 150;
const TICK = 100, NEAR = 700, SHOT_R = 450, HIT_R = 450;
const MAX_MESSAGE = 16 * 1024;
const LOOK_MAX = 1800;

// ------------------------------------------------------------------ small things
const finite = (a, min, max) => Array.isArray(a) && a.length >= min && a.length <= max && a.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 2e7);
const clean = (s, n) => Array.from(String(s ?? '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, n).join('');
// names are seen by everybody: short and clean ('' when it can't be used; the same rules as cleanName in the game's js/rubies.js)
const BAD = ['fitta', 'kuk', 'hora', 'jävla', 'javla', 'neger', 'nigg', 'fuck', 'shit', 'cunt', 'dick', 'bitch', 'whore', 'slut', 'cock', 'pussy', 'hitler', 'nazi', 'rape', 'våldt', 'bög', 'fag', 'retard', 'mongo', 'porr', 'porn', 'sex'];
function cleanName(raw) {
  const n = clean(clean(raw, 40).replace(/[^\p{L}\p{N} _\-.]/gu, ''), 12);
  const flat = n.toLowerCase().replace(/[^a-zåäö0-9]/g, '').replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's');
  return BAD.some((b) => flat.includes(b)) ? '' : n;
}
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
const send = (p, o) => {
  try {
    p.ws.send(typeof o === 'string' ? o : JSON.stringify(o));
  } catch (e) {
    // (just gone)
  }
};
function cast(room, o, not = null, near = null, r = 0) {
  const text = JSON.stringify(o);
  for (const p of room.players.values()) if (p !== not && (!near || (p.s && dist(p, near) < r))) send(p, text);
}
const dist = (p, q) => Math.hypot(p.s[0] - q[0], p.s[1] - q[1], p.s[2] - q[2]);
const look = (o) => (o && typeof o === 'object' && !Array.isArray(o) && JSON.stringify(o).length <= LOOK_MAX ? o : null);

// ------------------------------------------------------------------ messages from a player (this: the World)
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
    if (out.length) this.dirty = true;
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
    if (!name || name === p.name || !p.nameB.take()) return;
    p.name = name;
    cast(p.room, { t: 'name', id: p.id, name });
  },
};

// ------------------------------------------------------------------ the server
export class World extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rebuildMs = num(env.REBUILD_MS, 5 * 60 * 1000); // a building is back this long after the last hit
    this.rooms = new Map(); // key -> { key, players: Map(id -> player), blds: Map(id -> { sum, x, z, at }) }
    this.players = new Map(); // id -> player, everybody who is connected
    this.nextId = 1;
    this.ticks = 0;
    this.dirty = false;
    // left over from before a restart: they connect again by themselves
    for (const ws of ctx.getWebSockets()) ws.close(1012, 'restart');
    ctx.blockConcurrencyWhile(async () => {
      const s = await ctx.storage.get('world');
      if (!s) return;
      for (const [key, blds] of s.rooms) this.rooms.set(key, { key, players: new Map(), blds: new Map(blds) });
    });
  }
  // Cloudflare puts the server away when nobody plays: buildings that are down are kept
  save() {
    this.dirty = false;
    this.ctx.storage.put('world', { rooms: [...this.rooms.values()].filter((r) => r.blds.size).map((r) => [r.key, [...r.blds]]) });
  }

  // ------------------------------------------------------------------ connections
  fetch(req) {
    if (new URL(req.url).pathname !== '/ws') return Response.json({ ok: true, players: this.players.size }, { headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });
    const [mine, theirs] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(theirs);
    if (this.players.size >= TOTAL) theirs.close(4001, 'full');
    else {
      const p = {
        id: this.nextId++, ws: theirs, room: null, s: null, at: Date.now(),
        msgB: new Bucket(80, 40), dmgB: new Bucket(700, 500), boomB: new Bucket(20, 6), bldB: new Bucket(250, 80), deadB: new Bucket(4, 0.5), nameB: new Bucket(3, 0.1), lookB: new Bucket(4, 0.5),
      };
      theirs.serializeAttachment(p.id);
      this.players.set(p.id, p);
      this.start();
    }
    return new Response(null, { status: 101, webSocket: mine });
  }
  webSocketMessage(ws, data) {
    const p = this.players.get(ws.deserializeAttachment());
    if (!p || typeof data !== 'string' || data.length > MAX_MESSAGE || !p.msgB.take()) return;
    let m;
    try {
      m = JSON.parse(data);
    } catch (e) {
      return;
    }
    if (!m || typeof m !== 'object') return;
    if (!p.room) return m.t === 'hello' ? this.hello(p, m) : undefined;
    if (Object.hasOwn(ON, m.t)) return ON[m.t].call(this, p, m);
  }
  webSocketClose(ws) {
    try {
      ws.close(); // (hang up here too, or the browser waits for it)
    } catch (e) {
      // (already closed)
    }
    this.gone(this.players.get(ws.deserializeAttachment()));
  }
  webSocketError(ws) {
    this.gone(this.players.get(ws.deserializeAttachment()));
  }
  gone(p) {
    if (!p || !this.players.delete(p.id)) return;
    if (p.room && p.room.players.delete(p.id)) cast(p.room, { t: 'leave', id: p.id });
    if (this.players.size) return;
    for (const t of this.timers) clearInterval(t);
    this.timers = null;
    this.save();
  }

  // ------------------------------------------------------------------ what happens all the time (while somebody plays)
  start() {
    if (this.timers) return;
    this.rebuild();
    this.timers = [
      setInterval(() => this.tick(), TICK),
      setInterval(() => this.rebuild(), Math.min(5000, this.rebuildMs)),
      setInterval(() => this.look(), 10000),
    ];
  }
  // ten times a second: where everybody is (those far away only once a second, for the map)
  tick() {
    const tick = ++this.ticks;
    for (const room of this.rooms.values()) {
      const all = [...room.players.values()].filter((q) => q.s);
      for (const p of all) {
        const l = [];
        for (const q of all) if (q !== p && (tick % 10 === q.id % 10 || (q.fresh && dist(p, q.s) < (p.s[13] === 2 || q.s[13] === 2 ? 2500 : NEAR)))) l.push([q.id, ...q.s]);
        if (l.length) send(p, { t: 'w', l });
      }
      for (const p of all) p.fresh = false;
    }
  }
  // buildings that have been down long enough, with nobody near, are built up again (for everybody at once)
  rebuild() {
    const now = Date.now();
    for (const [key, room] of this.rooms) {
      const back = [];
      for (const [i, b] of room.blds) {
        if (now - b.at < this.rebuildMs || [...room.players.values()].some((p) => p.s && Math.hypot(p.s[0] - b.x, p.s[2] - b.z) < REBUILD_AWAY)) continue;
        room.blds.delete(i);
        back.push(i);
      }
      if (back.length) {
        this.dirty = true;
        cast(room, { t: 'fix', l: back });
      }
      if (!room.players.size && !room.blds.size) this.rooms.delete(key);
    }
  }
  look() {
    // nothing heard for a while: the computer went to sleep, or the tab is hidden (the game connects again)
    for (const p of [...this.players.values()])
      if (Date.now() - p.at > 90000) {
        p.ws.close(4002, 'silent');
        this.gone(p);
      }
    if (this.dirty) this.save();
  }

  // ------------------------------------------------------------------ somebody comes
  hello(p, m) {
    const roomKey = typeof m.room === 'string' && /^[\w:-]{1,40}$/.test(m.room) ? m.room : null;
    if (!roomKey) return p.ws.close(4000, 'bad hello');
    let room = this.rooms.get(roomKey);
    if (!room) {
      if (this.rooms.size >= 20) return p.ws.close(4001, 'full');
      this.rooms.set(roomKey, (room = { key: roomKey, players: new Map(), blds: new Map() }));
    }
    if (room.players.size >= PER_ROOM) return p.ws.close(4001, 'full');
    Object.assign(p, { room, name: cleanName(m.name) || 'Player ' + p.id, look: look(m.look) });
    send(p, {
      t: 'welcome', id: p.id, name: p.name,
      players: [...room.players.values()].map((q) => ({ id: q.id, name: q.name, look: q.look })),
      blds: [...room.blds].map(([i, b]) => [i, Math.round(b.sum)]),
    });
    cast(room, { t: 'join', id: p.id, name: p.name, look: p.look });
    room.players.set(p.id, p);
  }
}

// ------------------------------------------------------------------ the way in
const local = (o) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
export default {
  fetch(req, env) {
    const { pathname } = new URL(req.url), origin = req.headers.get('Origin') || '';
    if (pathname === '/ws') {
      const ok = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim());
      if (!ok.includes(origin) && !local(origin)) return new Response('Not from here', { status: 403 });
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    } else if (pathname !== '/' && pathname !== '/health') return new Response('Not found', { status: 404 });
    return env.WORLD.get(env.WORLD.idFromName('world'), { locationHint: 'weur' }).fetch(req);
  },
};
