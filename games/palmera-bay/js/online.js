// Playing together: everybody in the same city sees each other. A small server (server/palmera-bay) passes on
// where everybody is ten times a second, their shots and explosions, and keeps count of the damage to every
// building, so that a house that is down is down for everybody. The people of the town, the traffic and the
// police are each player's own.
//
// Who decides what: whoever shoots decides if it was a hit (that is what they saw), whoever is hit takes the
// damage off their own health. Without the server the game is the same as before, just alone.
import * as THREE from '../lib/three.min.js';
import { createHuman, randomLook } from './human.js';
import { Animator } from './anim.js';
import { ORDER, GUNS } from './guns.js';
import { Chat } from './chat.js';
import { CITY } from './places.js';
import { clamp, lerp, wrapAngle, rng, store } from './util.js';

const SEND = 0.1; // seconds between two messages about where you are
const DELAY = 160; // the others are shown this long ago (ms), so that there are always two places to move between
const BODY_R = 350; // somebody's body is made when they first come this close
const MODES = [null, 'sit', 'lie', 'swim', 'tread', 'jump', 'stumble', 'ko'];
const IMPACT = [null, 'world', 'ground', 'water', 'car', 'person'];
const BOAT = ['speed', 'yacht', 'fish'], PLANE = ['jet', 'light', 'fighter'], SHELL = ['grenade', 'rocket'];
// flags
const PAUSED = 1, DEAD = 2, HIDDEN = 4, AIMING = 8, SHIELD = 16;
// what the numbers in a message are: 0-2 x y z, 3 direction, 4 mode, 5 speed, 6 weapon, 7-9 where you aim, 10 health,
// 11 how many times you have swung your fists or the bat, 12 flags, 13 what you ride (0 nothing, 1 car, 2 plane,
// 3 boat, 4 train), 14- about that
const TURNS = [3, 18, 19], SLIDES = [0, 1, 2, 5, 7, 8, 9, 20, 21];
const r2 = (v) => Math.round(v * 100) / 100 || 0, r3 = (v) => Math.round(v * 1000) / 1000 || 0;
const _v = new THREE.Vector3(), _d = new THREE.Vector3();

// ------------------------------------------------------------------ another player
class Peer {
  constructor(on, { id, name, look }) {
    Object.assign(this, { on, id, name, look, peer: true, buf: [], x: 0, y: -100, z: 0, dir: 0, state: 'off', body: false, hp: 100, kind: 0, bubble: null, bubbleT: 0, swings: 0, punchT: -9, animAcc: 0, losT: 0, seen: true });
    this.st = { speed: 0, turn: 0, mode: null, arms: null, look: null, seatH: 0.46 };
    this.tag = document.createElement('div');
    this.tag.className = 'ptag';
    this.tag.hidden = true;
    this.tagName = document.createElement('span');
    this.tagHp = document.createElement('i');
    this.tag.append(this.tagName, this.tagHp);
    document.getElementById('ptags').append(this.tag);
  }
  push(s) {
    const now = performance.now(), l = this.buf[this.buf.length - 1];
    if (l && l.s[13] !== s[13]) this.buf.length = 0; // (got in or out of something)
    this.buf.push({ t: now, s });
    if (this.buf.length > 12) this.buf.shift();
  }
  // where they were DELAY ago
  at(now) {
    const B = this.buf, t = now - DELAY;
    if (!B.length) return null;
    while (B.length > 2 && B[1].t < t) B.shift();
    const a = B[0], b = B[1] || a;
    if (a === b || t <= a.t) return a.s;
    if (Math.hypot(b.s[0] - a.s[0], b.s[2] - a.s[2]) > 80) return b.s;
    const k = clamp((t - a.t) / Math.max(1, b.t - a.t), 0, 1), o = b.s.slice();
    for (const i of SLIDES) if (i < o.length) o[i] = lerp(a.s[i], b.s[i], k);
    for (const i of TURNS) if (i < o.length) o[i] = a.s[i] + wrapAngle(b.s[i] - a.s[i]) * k;
    return o;
  }
  makeBody() {
    const g = this.on.g;
    let spec = this.look, h = null;
    const own = spec && spec.top && spec.bottom && spec.shoes;
    for (const mine of own ? [true, false] : [false]) {
      try {
        spec = mine ? { ...spec, height: clamp(+spec.height || 1.75, 1.55, 1.95), build: clamp(+spec.build || 0.4, 0, 1) } : { ...randomLook(rng(this.id * 7919), 'city') };
        spec.age = 'adult';
        h = createHuman(spec);
        break;
      } catch (e) {
        console.warn('A look that could not be shown', e);
      }
    }
    if (!h) return;
    h.mesh.frustumCulled = true;
    h.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h.dims.H * 0.5, 0), h.dims.H * 0.75);
    h.root.visible = false;
    g.scene.add(h.root);
    this.h = h;
    this.anim = new Animator(h);
    this.gun = new THREE.Mesh(g.arsenal.geo.pistol, g.arsenal.mat);
    this.gun.visible = false;
    this.gun.castShadow = true;
    g.scene.add(this.gun);
  }
  dropBody() {
    if (!this.h) return;
    this.on.g.scene.remove(this.h.root, this.gun);
    this.h.mesh.geometry.dispose();
    this.h = this.anim = this.gun = null;
    this.body = false;
  }

  update(dt, now, cam) {
    const g = this.on.g, s = this.at(now);
    if (this.bubbleT > 0 && (this.bubbleT -= dt) <= 0) this.bubble = null;
    if (!s) return;
    const turn = wrapAngle(s[3] - this.dir) / Math.max(dt, 1e-3);
    [this.x, this.y, this.z, this.dir] = s;
    this.hp = clamp(s[10], 0, 100);
    this.flags = s[12];
    this.shield = !!(this.flags & SHIELD);
    this.riding = s[13];
    const away = !!(this.flags & HIDDEN), d = Math.hypot(this.x - cam.x, this.y - cam.y, this.z - cam.z);
    this.d = d;
    this.ride(away ? 0 : this.riding, s, dt);
    if (!this.h && !away && d < BODY_R && this.on.maySpend()) this.makeBody();
    this.onDeck = this.riding === 3 || this.riding === 4;
    this.body = !!this.h && !(this.flags & (HIDDEN | PAUSED | DEAD)) && (!this.riding || this.onDeck);
    const mode = MODES[s[4]] || null;
    this.state = mode === 'sit' || mode === 'lie' ? mode : mode === 'swim' || mode === 'tread' ? 'swim' : 'walk';
    if (!this.h) return;
    const root = this.h.root, show = !away && !this.riding && d < BODY_R;
    root.visible = show;
    this.gun.visible = false;
    if (!show) {
      if (d > BODY_R * 1.5) this.dropBody();
      return;
    }
    root.position.set(this.x, this.y, this.z);
    root.rotation.y = this.dir;
    this.h.mesh.castShadow = g.q.shadows && d < 40;
    if (!g.inView(this.x, this.z) && d > 12) return;
    const st = this.st;
    st.mode = mode;
    st.speed = s[5];
    st.turn = lerp(st.turn, clamp(turn, -4, 4), 0.2);
    const aim = this.flags & AIMING ? _v.set(s[7], s[8], s[9]) : null;
    st.look = aim ? { yaw: clamp(wrapAngle(Math.atan2(aim.x - this.x, aim.z - this.z) - this.dir), -1.4, 1.4), pitch: -Math.atan2(aim.y - this.y - 1.4, Math.hypot(aim.x - this.x, aim.z - this.z)) * 0.8 } : null;
    this.animAcc += dt;
    if (d < 60 || this.animAcc > 1 / 15) {
      this.anim.update(this.animAcc, st);
      this.animAcc = 0;
    }
    // what they have in their hands
    const kind = ORDER[s[6]] || 'fists', G = GUNS[kind];
    if (s[11] !== this.swings) {
      this.swings = s[11];
      if (G.melee) this.punchT = G.rate;
    }
    this.punchT -= dt;
    if ((mode && mode !== 'jump' && mode !== 'stumble') || d > 90) return;
    const A = g.arsenal;
    if (kind !== 'fists') this.gun.geometry = A.geo[kind];
    if (kind === 'fists') A.fists.call(this, dt, { player: this });
    else if (kind === 'bat') A.batPose.call({ punchT: this.punchT, held: { bat: this.gun } }, dt, { player: this });
    else A.hold(this.h, this.gun, G, aim ? aim.clone() : null, this);
  }

  // the car, plane, boat or train they are in
  ride(kind, s, dt) {
    const g = this.on.g, key = kind === 1 ? '1:' + s[14] : kind === 2 ? '2:' + s[14] + ':' + s[15] : kind === 3 ? '3:' + s[14] : kind === 4 ? '4' : '';
    if (key !== this.rideKey) {
      this.dropRide();
      this.rideKey = key;
      if (key) this.v = this.on.pool(kind, key, s);
      if (this.v) this.v.peer = this;
    }
    const v = this.v;
    if (!v) return;
    if (kind === 1) {
      const bits = s[17] | 0;
      Object.assign(v, { x: s[0], y: s[1], z: s[2], h: s[3], pitch: s[18], roll: s[19], steer: clamp(s[20], -1, 1), v: s[21], hp: clamp(s[22], 0, 100), siren: !!(bits & 2), brake: bits & 8 ? 1 : 0 });
      v.wheelRot += (v.v * dt) / v.m.wheelR;
      const paint = [s[15], s[16], bits & 5].join();
      if (paint !== v.painted) {
        v.painted = paint;
        g.cars.paintNet(v, '#' + (s[15] & 0xffffff).toString(16).padStart(6, '0'), clamp(s[16] | 0, 0, 3), !!(bits & 1), !!(bits & 4));
      }
    } else if (kind === 2) {
      Object.assign(v, { x: s[0], y: s[1], z: s[2], h: s[3], pitch: s[18], roll: s[19], throttle: clamp(s[20], 0, 1), v: s[21], hp: s[22], gearUp: !!s[16], air: !!s[17], ammo: 0 });
      v.spin += dt * (4 + v.throttle * 40);
      v.sync();
    } else if (kind === 3) Object.assign(v, { x: s[0], z: s[2], h: s[3], v: s[21], steer: clamp(s[20], -1, 1) });
    else if (kind === 4) {
      // (four coaches: they sit in number s[14])
      v.position.set(s[0], s[1], s[2]);
      v.rotation.y = s[3];
      v.children.forEach((o, i) => o.position.set(0, 0, ((s[14] | 0) - i) * this.on.coachGap));
    }
  }
  dropRide() {
    if (this.v) this.on.unpool(this.v);
    this.v = null;
    this.rideKey = '';
  }
  gone() {
    this.dropRide();
    this.dropBody();
    this.tag.remove();
  }
}

// ------------------------------------------------------------------ all of it
export class Online {
  // g: the parts of the game (main.js), sample(): what you are doing, hurt(dmg): damage to you, blast(x, z, power):
  // an explosion near you
  constructor(g) {
    this.g = g;
    this.peers = new Map();
    this.free = new Map(); // cars, planes, boats nobody uses right now
    this.ws = null;
    this.id = 0;
    this.on = false; // connected, and in the city
    this.sendT = 0;
    this.shots = [];
    this.shells = [];
    this.blds = [];
    this.shieldT = 0;
    this.last = { by: 0, t: -99 }; // who hurt you last
    this.time = 0;
    this.tries = 0;
    this.wanted = false;
    this.lookT = 0;
    const c = window.EOJ_CONFIG || {}, own = new URLSearchParams(location.search).get('server');
    // (?server=ws://localhost:8787/ws to test; only your own computer, so that a link can't send you elsewhere)
    this.url = own && /^ws:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(own) ? own : c.palmeraServer || '';
    let me = store('palmera:online');
    if (typeof me !== 'string' || !/^[\w-]{8,64}$/.test(me)) {
      const a = crypto.getRandomValues(new Uint32Array(4));
      me = [...a].map((n) => n.toString(36)).join('-');
      store('palmera:online', me);
    }
    this.key = me;
    this.chip = document.getElementById('online');
    this.chat = new Chat({
      onSend: (text) => this.send({ t: 'chat', text }),
      onOpen: () => g.chatOpen(true),
      onClose: (esc) => g.chatOpen(false, esc),
    });
    // A plan of the city made by other code is another city: the number of a building would mean another one
    let sum = 7;
    for (const B of g.city.blds) sum = (Math.imul(sum, 31) + Math.round(B.x0 * 10) + Math.round(B.z1 * 10) * 7 + Math.round((B.top - B.y0) * 10) * 13) | 0;
    this.room = `${CITY.id}:${g.city.blds.length}:${(sum >>> 0).toString(36)}`;
    const D = g.demolition;
    D.onHurt = (B, dmg, x, y, z) => this.on && this.blds.push([B.id, dmg, r2(x), r2(y), r2(z)]);
    const A = g.arsenal;
    A.peers = [];
    A.onPeerHit = (p, dmg, x, z) => {
      if (!p || !this.on || p.shield) return;
      this.send({ t: 'hit', to: p.id, d: r2(dmg), x: r3(x), z: r3(z) });
    };
    A.onShot = (gun, m, ends) => {
      if (this.on && this.peers.size && this.shots.length < 6) this.shots.push([ORDER.indexOf(gun), r2(m.x), r2(m.y), r2(m.z), ...ends.flatMap(([x, y, z, k]) => [r2(x), r2(y), r2(z), Math.max(0, IMPACT.indexOf(k))])]);
    };
    A.onShell = (s) => {
      if (this.on && this.peers.size) this.shells.push([SHELL.indexOf(s.kind), s.x, s.y, s.z, s.vx, s.vy, s.vz].map(r2));
    };
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.wanted && !this.ws) this.connect();
    });
    this.wake();
    this.showChip();
  }
  // the server is put away when nobody plays: call for it while the title screen shows
  wake() {
    if (this.url && this.g.settings.online !== false) fetch(this.url.replace(/^ws/, 'http').replace(/\/ws$/, '/health'), { cache: 'no-store' }).catch(() => {});
  }

  // ------------------------------------------------------------------ the line to the server
  start() {
    if (!this.url || this.g.settings.online === false) return this.stop();
    if (this.wanted) return;
    this.wanted = true;
    this.connect();
  }
  stop() {
    this.wanted = false;
    clearTimeout(this.retry);
    if (this.ws) this.ws.close();
    this.showChip();
  }
  connect() {
    clearTimeout(this.retry);
    if (this.ws || !this.wanted || document.hidden) return;
    let ws;
    try {
      ws = this.ws = new WebSocket(this.url);
    } catch (e) {
      return;
    }
    const slow = setTimeout(() => ws.readyState === 0 && ws.close(), 90000);
    ws.onopen = () => {
      this.spec = this.g.player.spec;
      ws.send(JSON.stringify({ t: 'hello', key: this.key, room: this.room, name: this.g.name(), look: this.spec }));
    };
    ws.onmessage = (e) => {
      let m;
      try {
        m = JSON.parse(e.data);
      } catch (err) {
        return;
      }
      if (Object.hasOwn(HANDLE, m.t)) HANDLE[m.t].call(this, m);
    };
    ws.onclose = (e) => {
      clearTimeout(slow);
      this.ws = null;
      this.left();
      if (!this.wanted) return;
      this.full = e.code === 4001;
      this.tries++;
      this.retry = setTimeout(() => this.connect(), Math.min(30, 2 ** this.tries) * 1000 * (0.8 + Math.random() * 0.4));
      this.showChip();
    };
    this.showChip();
  }
  left() {
    this.on = false;
    for (const p of this.peers.values()) p.gone();
    this.peers.clear();
    this.g.arsenal.peers = [];
    this.g.demolition.shared = false; // (alone again: the buildings come back by themselves)
    this.shots = [];
    this.shells = [];
    this.blds = [];
    this.chat.reset();
    this.showChip();
  }
  send(o) {
    if (!this.on || !this.ws || this.ws.readyState !== 1) return false;
    this.ws.send(JSON.stringify(o));
    return true;
  }
  showChip() {
    const n = this.peers.size + 1, off = !this.url || this.g.settings.online === false;
    this.chip.textContent = this.on ? `🟢 ${n} online` : off ? '⚪ Offline' : this.full ? '🟠 The city is full' : '🟠 Connecting…';
    document.body.classList.toggle('online', this.on);
  }
  nameOf(id) {
    return id === this.id ? 'You' : (this.peers.get(id) || {}).name || 'Somebody';
  }
  add(o) {
    const p = new Peer(this, o);
    this.peers.set(o.id, p);
    this.g.arsenal.peers = [...this.peers.values()];
    this.showChip();
  }
  // (making a body takes a moment: at most one every other picture)
  maySpend() {
    if (this.spent) return false;
    this.spent = 2;
    return true;
  }

  // ------------------------------------------------------------------ things to ride in for the others
  pool(kind, key, s) {
    const g = this.g, list = this.free.get(key);
    let v = list && list.pop();
    if (kind === 1) {
      const model = s[14] | 0;
      if (!v) v = model >= 0 && model < g.cars.meshes.length ? g.cars.netCar(model) : null;
      if (v) {
        // the same car stands parked in your town too: that one goes somewhere else
        const C = g.cars, twin = C.cars.find((c) => c.state === 'parked' && c.spot && !c.hidden && !c.mine && !c.own && !c.noSteal && c.model === model && Math.hypot(c.x - s[0], c.z - s[2]) < 3.5);
        const at = twin && C.spots.find((q) => !q.car && Math.hypot(q.x - g.player.x, q.z - g.player.z) > 300);
        if (at) C.park(twin, at, Math.random);
        g.cars.show(v);
        v.state = 'net';
        v.painted = '';
      }
    } else if (kind === 2) {
      if (!v) {
        const L = g.planes.list, want = PLANE[s[14]] || 'light', q = L[s[15]];
        v = g.planes.netPlane(q && q.kind === want ? q : L.find((p) => p.kind === want));
        v.net = true;
      }
      v.state = 'net';
      v.root.visible = true;
    } else if (kind === 3) {
      if (!v) v = g.boats.add(BOAT[s[14]] || 'speed', 1e5, 1e5, 0);
      v.state = 'net';
      v.hidden = false;
    } else if (kind === 4) {
      if (!v) {
        const C = g.trains.list[0].cars;
        this.coachGap = Math.abs(C[1].position.z - C[0].position.z);
        v = new THREE.Group();
        for (const o of C) {
          const c = o.clone();
          c.visible = true;
          c.rotation.set(0, 0, 0);
          v.add(c);
        }
        v.isTrain = true;
        g.scene.add(v);
      }
      v.visible = true;
    }
    if (v) v.poolKey = key;
    return v;
  }
  unpool(v) {
    v.peer = null;
    if (v.isTrain) v.visible = false;
    else if (v.isBoat) Object.assign(v, { x: 1e5, z: 1e5, v: 0, hidden: true });
    else if (v.root) {
      v.state = 'off';
      v.root.visible = false;
    } else this.g.cars.hide(v);
    if (!this.free.has(v.poolKey)) this.free.set(v.poolKey, []);
    this.free.get(v.poolKey).push(v);
  }

  // ------------------------------------------------------------------ you
  // what the others need to know about you
  state() {
    const { player: P, car, plane, vessel, ticket, state } = this.g.sample(), A = this.g.arsenal, a = A.aimPoint;
    const flags = (state === 'title' ? HIDDEN : 0) | (state !== 'play' ? PAUSED : 0) | (P.dead ? DEAD : 0) | (A.aiming ? AIMING : 0) | (this.shieldT > 0 ? SHIELD : 0);
    const s = [r2(P.x), r2(P.y), r2(P.z), r3(P.dir), Math.max(0, MODES.indexOf(P.st.mode)), r2(P.st.speed), ORDER.indexOf(A.cur), r2(a.x), r2(a.y), r2(a.z), Math.round(P.hp), this.swung || 0, flags, 0];
    if (car) {
      const bits = (car.police ? 1 : 0) | (car.siren ? 2 : 0) | (car.state === 'wreck' ? 4 : 0) | (car.brake ? 8 : 0);
      s[1] = r2(car.y + (car.bump || 0) + (car.lift || 0));
      s[3] = r3(car.h);
      s[13] = 1;
      s.push(car.model, _c.set(car.color).getHex(), car.stripe || 0, bits, r3(car.pitch), r3(car.roll), r3(car.steer), r2(car.v), Math.round(car.hp));
    } else if (plane) {
      s[3] = r3(plane.h);
      s[13] = 2;
      s.push(PLANE.indexOf(plane.kind), this.g.planes.list.indexOf(plane), plane.gearUp ? 1 : 0, plane.air ? 1 : 0, r3(plane.pitch), r3(plane.roll), r2(plane.throttle), r2(plane.v), Math.round(plane.hp));
      if (plane.kind === 'fighter') s[15] = 0;
    } else if (vessel) {
      s[0] = r2(vessel.x);
      s[1] = r2(vessel.y);
      s[2] = r2(vessel.z);
      s[3] = r3(vessel.h);
      s[13] = vessel.isBoat ? 3 : 4;
      s.push(vessel.isBoat ? Math.max(0, BOAT.indexOf(vessel.kind)) : ticket ? 1 : 0, 0, 0, 0, 0, 0, vessel.isBoat ? r2(vessel.steer) : 0, r2(vessel.v), 100);
    }
    return s;
  }
  shield(secs) {
    this.shieldT = secs;
  }
  // may another player hurt you now?
  get open() {
    const { player: P, state } = this.g.sample();
    return state === 'play' && !P.dead && this.shieldT <= 0;
  }
  hurtBy(id) {
    this.last = { by: id, t: this.time };
  }
  died() {
    this.send({ t: 'dead', by: this.time - this.last.t < 10 ? this.last.by : 0 });
    this.last = { by: 0, t: -99 };
  }
  // something of yours blew up
  boom(x, y, z, power) {
    if (this.peers.size) this.send({ t: 'boom', b: [r2(x), r2(y), r2(z), r2(power), 0] });
  }

  // ------------------------------------------------------------------ every picture
  update(dt, cam) {
    this.time += dt;
    if (this.spent) this.spent--;
    const g = this.g, A = g.arsenal, { state } = g.sample();
    if (this.shieldT > 0 && state === 'play') this.shieldT -= dt;
    if (A.punchT > (this.wasPunch ?? -9) + 0.1) this.swung = ((this.swung || 0) + 1) % 1000;
    this.wasPunch = A.punchT;
    const now = performance.now();
    for (const p of this.peers.values()) p.update(dt, now, cam);
    if (!this.on) return;
    if (this.blds.length) this.send({ t: 'bld', l: this.blds.splice(0, 80) });
    this.sendT -= dt;
    if (this.sendT > 0) return;
    this.sendT = Math.max(0, this.sendT + (state === 'play' || this.wasPlay ? SEND : 1)); // (pausing: once a second is enough)
    this.wasPlay = state === 'play';
    const m = { t: 's', s: this.state() };
    if (this.shots.length) m.sh = this.shots;
    if (this.shells.length) m.pr = this.shells;
    this.send(m);
    this.shots = [];
    this.shells = [];
    // new clothes
    if (g.player.spec !== this.spec && now - this.lookT > 3000) {
      this.lookT = now;
      this.spec = g.player.spec;
      this.send({ t: 'look', look: this.spec });
    }
  }
  // names over their heads
  tags(dt, camera, w, h) {
    for (const p of this.peers.values()) {
      const far = p.riding ? 160 : 70;
      let show = p.buf.length && !(p.flags & HIDDEN) && p.d < far && !(p.bubble && p.d < 45);
      if (show) {
        const up = p.riding === 2 ? 5 : p.riding === 1 ? 2.1 : p.riding ? 3.4 : p.state === 'swim' ? 1.9 : (p.h ? p.h.dims.H : 1.75) + 0.22;
        _v.set(p.x, p.y + (p.flags & DEAD ? 0.8 : up), p.z);
        // (not through walls)
        if ((p.losT -= dt) <= 0) {
          p.losT = 0.25;
          _d.subVectors(_v, camera.position);
          const l = _d.length();
          p.seen = this.g.city.raycast(camera.position, _d.divideScalar(l || 1), l) >= l - 0.5;
        }
        _v.project(camera);
        show = p.seen && Math.abs(_v.z) < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05;
      }
      if (p.tag.hidden === !!show) p.tag.hidden = !show;
      if (!show) continue;
      const text = (p.flags & PAUSED ? '💤 ' : p.shield ? '🛡️ ' : '') + p.name;
      if (p.tagName.textContent !== text) p.tagName.textContent = text;
      p.tagHp.style.setProperty('--hp', p.hp + '%');
      p.tag.style.transform = `translate(${((_v.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-_v.y * 0.5 + 0.5) * h).toFixed(1)}px) translate(-50%, -100%) scale(${clamp(1.1 - p.d / far / 2, 0.6, 1).toFixed(2)})`;
    }
  }
  bubbles(cam) {
    const out = [];
    for (const p of this.peers.values()) if (p.bubble && p.d < 45 && !(p.flags & HIDDEN)) out.push({ text: p.bubble, x: p.x, y: p.y + (p.riding ? 2.9 : (p.h ? p.h.dims.H : 1.75) + 0.62), z: p.z, d: Math.min(p.d, 20) });
    return out;
  }
  marks() {
    const out = [];
    for (const p of this.peers.values()) if (p.buf.length && !(p.flags & HIDDEN)) out.push({ x: p.x, z: p.z, dot: '#3df2ff' });
    return out;
  }
}
const _c = new THREE.Color();

// ------------------------------------------------------------------ what the server says
const HANDLE = {
  welcome(m) {
    this.id = m.id;
    this.on = true;
    this.full = false;
    this.tries = 0;
    for (const p of m.players) this.add(p);
    this.g.demolition.shared = true;
    this.g.demolition.syncAll(new Map(m.blds));
    this.shield(4);
    if (m.muted > 0) this.chat.mute(m.muted);
    this.chat.add(null, m.players.length ? `🌐 You are online with ${m.players.length} other player${m.players.length > 1 ? 's' : ''}.` : '🌐 You are online. Nobody else is here right now.', 'info');
    this.showChip();
  },
  join(m) {
    this.add(m);
    this.chat.add(null, `👋 ${m.name} is here`, 'info');
  },
  leave(m) {
    const p = this.peers.get(m.id);
    if (!p) return;
    this.chat.add(null, `${p.name} left`, 'info');
    p.gone();
    this.peers.delete(m.id);
    this.g.arsenal.peers = [...this.peers.values()];
    this.showChip();
  },
  name(m) {
    const p = this.peers.get(m.id);
    if (p) p.name = m.name;
  },
  look(m) {
    const p = this.peers.get(m.id);
    if (!p) return;
    p.look = m.look;
    p.dropBody(); // (it is made again in the new clothes)
  },
  w(m) {
    for (const [id, ...s] of m.l) {
      const p = this.peers.get(id);
      if (p) p.push(s);
    }
  },
  // somebody fired
  shots(m) {
    const { fx, sound, arsenal, people, camera } = this.g, p = this.peers.get(m.id), now = this.time;
    for (const [k, x, y, z, ...e] of m.sh) {
      const G = GUNS[ORDER[k]];
      if (!G) continue;
      const l = Math.hypot(e[0] - x, e[1] - y, e[2] - z) || 1;
      fx.muzzle(x, y, z, (e[0] - x) / l, (e[1] - y) / l, (e[2] - z) / l, G.pellets ? 2 : 1);
      sound.gun(ORDER[k], Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z));
      for (let i = 0; i + 3 < e.length; i += 4) {
        const [ex, ey, ez, what] = e.slice(i, i + 4), q = Math.hypot(ex - x, ey - y, ez - z) || 1;
        fx.shot(x, y, z, ex, ey, ez);
        if (IMPACT[what]) fx.impact(ex, ey, ez, what === 2 || what === 3 ? 0 : (x - ex) / q, what === 2 || what === 3 ? 1 : 0, what === 2 || what === 3 ? 0 : (z - ez) / q, IMPACT[what]);
      }
      if (now - (this.panicT || -9) > 1) {
        this.panicT = now;
        people.panic(x, z, 45, null);
      }
    }
    for (const [k, x, y, z, vx, vy, vz] of m.pr) {
      if (!SHELL[k]) continue;
      arsenal.ghostShell(SHELL[k], x, y, z, vx, vy, vz, p && p.v && p.rideKey[0] === '1' ? p.v : null);
      sound.gun(k ? 'rpg' : 'launcher', Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z));
    }
  },
  // somebody hit you
  hit(m) {
    if (!this.open) return;
    this.hurtBy(m.id);
    this.g.shot(m.d, m.x, m.z);
  },
  // something of theirs blew up: it looks and sounds the same here, and hurts you and the people of your town
  // (the buildings come in a message of their own, 'bld')
  boom(m) {
    const { fx, sound, rig, people, topple, camera } = this.g, [x, y, z, power] = m.b;
    const p = clamp(power, 0.2, 3.5), dl = Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z);
    fx.explosion(x, y, z, p);
    sound.boom(dl);
    rig.shake = Math.max(rig.shake, clamp(1.7 - dl / 45, 0, 1.5));
    for (const n of people.near(x, z, 12 * p).slice()) {
      if (n.state === 'off' || n.state === 'ko' || Math.abs(n.y - y) > 6) continue;
      const d = Math.hypot(n.x - x, n.z - z) || 0.1;
      if (d < 5.5 * p) people.hurt(n, 200, (n.x - x) / d, (n.z - z) / d);
      else people.knockDown(n, (n.x - x) / d, (n.z - z) / d);
    }
    people.panic(x, z, 50, null);
    topple.blast(x, y, z, 11 * p);
    if (!this.open) return;
    const P = this.g.player;
    if (Math.hypot(P.x - x, P.y - y, P.z - z) < 14 * p) this.hurtBy(m.id);
    this.g.blast(x, y, z, p);
  },
  bld(m) {
    for (const [id, sum, x, y, z] of m.l) {
      const B = this.g.demolition.list[id - 2], P = this.g.player;
      // (if it comes down on you, it was them)
      if (m.id !== this.id && B && P.x > B.x0 - 8 && P.x < B.x1 + 8 && P.z > B.z0 - 8 && P.z < B.z1 + 8) this.hurtBy(m.id);
      this.g.demolition.sync(id, sum, x, y, z);
    }
  },
  fix(m) {
    for (const id of m.l) this.g.demolition.rebuild(id);
  },
  dead(m) {
    if (!m.by) return;
    const who = this.nameOf(m.id);
    if (m.by === this.id) this.g.ui.toast(`💥 You took down ${who}!`, 3, true);
    this.chat.add(null, `💥 ${this.nameOf(m.by)} took down ${who === 'You' ? 'you' : who}`, 'info');
  },
  chat(m) {
    const mine = m.id === this.id, p = this.peers.get(m.id);
    this.chat.add(mine ? 'You' : m.name, m.text, mine ? 'mine' : '');
    if (mine) this.chat.sent();
    if (p) {
      p.bubble = m.text;
      p.bubbleT = 4 + m.text.length * 0.06;
    }
    if (!mine) this.g.sound.click(0.5);
  },
  chatno(m) {
    this.chat.failed(m.why);
  },
  muted(m) {
    this.chat.mute(m.ms);
  },
};
