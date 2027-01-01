// Weapons: fists and a baseball bat, a pistol and a revolver, a compact SMG, a pump shotgun, a rifle,
// a sniper rifle with a scope, a minigun, a grenade launcher and a rocket launcher (the models are in
// guns.js) – found around town floating over glowing rings, with health hearts, body armor and bundles
// of cash, or bought (or taken at gunpoint) in the gun shops. Aim over the shoulder and shoot – the shots
// never run out. The arms hold the gun with a little two-bone IK. Bullets are instant rays with a
// tracer; grenades and rockets fly and blow up; people who get hit fall over (no blood – it's a cartoon
// city), cars smoke, burn and blow up. Officers use the same pistols when the police stop being polite.
import * as THREE from '../lib/three.min.js';
import { GB, col } from './geo.js';
import { B } from './human.js';
import { clamp, damp, lerp, rng, store } from './util.js';
import { RUBY_SPOTS } from './rubies.js';
import { groundHeight, WATER_Y, onPier, X0, XE, Z0, ZE } from './city.js';
import * as T from './textures.js';
import { ORDER, SLOT, GUNS, SPIN, gunGeometry, lightGun, gunIcon, shellGeometry } from './guns.js';

export { ORDER, SLOT, GUNS, gunIcon };
const BLADE = 0.6; // with a long gun you stand turned this much to the right of the target
export const START_CASH = 250; // what you have in your pocket the first time you play
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// health heart and body armor (for the pickups)
function heartGeometry() {
  const g = new GB(true), c = col('#ff3d6e');
  g.ball(-0.11, 0.08, 0, 0.14, 0.14, 0.09, c, 10);
  g.ball(0.11, 0.08, 0, 0.14, 0.14, 0.09, c, 10);
  g.addGeometry(new THREE.ConeGeometry(0.245, 0.32, 4, 1), new THREE.Matrix4().compose(V(0, -0.1, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, Math.PI / 4, 0)), V(1, 1, 0.42)), c);
  return g.geometry();
}
function armorGeometry() {
  const g = new GB(true), c = col('#2c5aa8'), d = col('#1a2f55');
  g.box(-0.2, -0.24, -0.07, 0.2, 0.18, 0.07, c, 0.5, { bottom: true });
  g.box(-0.2, 0.18, -0.06, -0.08, 0.3, 0.06, c, 0.5, { bottom: true });
  g.box(0.08, 0.18, -0.06, 0.2, 0.3, 0.06, c, 0.5, { bottom: true });
  g.box(-0.21, -0.1, -0.075, 0.21, -0.05, 0.075, d, 0.5, { bottom: true });
  g.box(-0.21, 0.04, -0.075, 0.21, 0.09, 0.075, d, 0.5, { bottom: true });
  return g.geometry();
}
// a fat bundle of banknotes with a paper band round it
function cashGeometry() {
  const g = new GB(true), c = col('#5fbf6a'), d = col('#3e8f48'), band = col('#f4e8c8');
  g.box(-0.24, -0.08, -0.12, 0.24, 0.08, 0.12, c, 0.5, { bottom: true });
  for (const y of [-0.04, 0.0, 0.04]) g.box(-0.245, y - 0.004, -0.125, 0.245, y + 0.004, 0.125, d, 0.5, { bottom: true });
  g.box(-0.05, -0.085, -0.125, 0.05, 0.085, 0.125, band, 0.5, { bottom: true });
  return g.geometry();
}

// a cut ruby: a flat top, slanted sides and a point at the bottom
function rubyGeometry() {
  const g = new GB(true), at = (y) => new THREE.Matrix4().makeTranslation(0, y, 0);
  g.addGeometry(new THREE.CylinderGeometry(0.15, 0.27, 0.12, 8), at(0.14), col('#ff4d6d'));
  g.addGeometry(new THREE.CylinderGeometry(0.27, 0.01, 0.32, 8), at(-0.08), col('#d90f36'));
  return g.geometry();
}

// ------------------------------------------------------------------ two-bone IK for the arms
const _S = V(0, 0, 0), _E = V(0, 0, 0), _D = V(0, 0, 0), _P = V(0, 0, 0), _v = V(0, 0, 0), _w = V(0, 0, 0), _r = V(0, 0, 0), _Q = new THREE.Quaternion();
function armIK(h, left, target, pole) {
  const ua = h.bones[left ? B.uarmL : B.uarmR], fa = h.bones[left ? B.farmL : B.farmR], hd = h.bones[left ? B.handL : B.handR];
  ua.getWorldPosition(_S);
  const l1 = fa.position.length(), l2 = hd.position.length() + 0.04;
  _D.subVectors(target, _S);
  let d = _D.length();
  if (d < 1e-4) return;
  _D.divideScalar(d);
  d = clamp(d, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.998);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _P.copy(pole).addScaledVector(_D, -pole.dot(_D));
  if (_P.lengthSq() < 1e-6) _P.set(0, -1, 0);
  _P.normalize();
  _E.copy(_S).addScaledVector(_D, a).addScaledVector(_P, hh);
  // upper arm points at the elbow
  _v.subVectors(_E, _S).normalize();
  ua.parent.getWorldQuaternion(_Q).invert();
  _v.applyQuaternion(_Q);
  _w.copy(fa.position).normalize();
  ua.quaternion.setFromUnitVectors(_w, _v);
  ua.updateMatrixWorld(true);
  // forearm points at the hand
  _r.copy(_S).addScaledVector(_D, d);
  _v.subVectors(_r, _E).normalize();
  ua.getWorldQuaternion(_Q).invert();
  _v.applyQuaternion(_Q);
  _w.copy(hd.position).normalize();
  fa.quaternion.setFromUnitVectors(_w, _v);
  hd.quaternion.identity();
  fa.updateMatrixWorld(true);
}

const _a = V(0, 0, 0), _b = V(0, 0, 0), _f = V(0, 0, 0), _u = V(0, 0, 0), _l = V(0, 0, 0), _g = V(0, 0, 0), _t = V(0, 0, 0), _t2 = V(0, 0, 0), _pole = V(0, 0, 0);
const _m4 = new THREE.Matrix4(), _q4 = new THREE.Quaternion(), UPV = V(0, 1, 0);
const _hR = V(0, 0, 0), _hL = V(0, 0, 0), _pR = V(0, 0, 0), _pL = V(0, 0, 0), _hv = V(0, 0, 0), _ro = V(0, 0, 0), _rd = V(0, 0, 0);
// a frame from a forward direction: f forward, u up, l left (the gun model's +x)
function frame(fwd, upHint = UPV) {
  _f.copy(fwd).normalize();
  _l.crossVectors(upHint, _f);
  if (_l.lengthSq() < 1e-6) _l.set(1, 0, 0);
  _l.normalize();
  _u.crossVectors(_f, _l).normalize();
  _m4.makeBasis(_l, _u, _f);
  return _q4.setFromRotationMatrix(_m4);
}
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const local = (out, pos, q, off) => out.set(off[0], off[1], off[2]).applyQuaternion(q).add(pos);
// what a bullet throws up where it lands: sparks off metal, dust off the rest
const impactKind = ({ kind: k, ride }) => (ride || k === 'car' || k === 'heli' || k === 'plane' || k === 'prop' ? 'car' : k === 'player' ? 'person' : k);

// ------------------------------------------------------------------ the arsenal
export class Arsenal {
  constructor(scene, city, fx, q) {
    Object.assign(this, { scene, city, fx, q });
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.55 });
    this.geo = {}; // light ones, for the guns on the street and in other people's hands
    for (const k of ORDER) if (k !== 'fists') this.geo[k] = lightGun(k);
    this.icons = {};
    for (const k of ORDER) this.icons[k] = gunIcon(k);
    // your guns (one mesh each, only the one in your hand is shown)
    this.held = {};
    for (const k of ORDER)
      if (this.geo[k]) {
        const m = new THREE.Mesh(gunGeometry(k, SPIN[k] ? 'body' : 'all', q.low), this.mat);
        m.castShadow = true;
        m.visible = false;
        m.matrixAutoUpdate = true;
        scene.add(m);
        this.held[k] = m;
        if (SPIN[k]) {
          // the barrels that spin
          const sp = new THREE.Mesh(gunGeometry(k, 'spin', q.low), this.mat);
          sp.position.y = SPIN[k].y;
          sp.castShadow = true;
          m.add(sp);
          m.userData.spin = sp;
        }
      }
    this.shellGeo = { grenade: shellGeometry('grenade'), rocket: shellGeometry('rocket') };
    this.shells = []; // grenades and rockets on their way
    this.copGuns = new Map();
    // what you carry, and your money
    // (kept in the browser; anything odd in an old save is dropped)
    const saved = store('palmera:inv');
    const guns = { fists: {} };
    if (saved && saved.guns && typeof saved.guns === 'object') {
      for (const k of ORDER) {
        const g = saved.guns[k];
        if (k !== 'fists' && g) guns[k] = {};
      }
    } else guns.pistol = {};
    const best = ['pistol', 'smg', 'shotgun', 'rifle'].find((k) => guns[k]) || ORDER.slice(1).find((k) => guns[k]) || 'fists';
    const cash = saved && Number.isFinite(saved.cash) ? Math.max(0, Math.floor(saved.cash)) : START_CASH;
    const fines = saved && Number.isFinite(saved.fines) ? Math.max(0, Math.floor(saved.fines)) : 0; // what you owe for your crimes
    this.inv = { cur: saved && guns[saved.cur] ? saved.cur : best, guns, cash, fines };
    this.cool = 0;
    this.aimW = 0;
    this.aimT = 0;
    this.queue = 0;
    this.punchT = 0;
    this.swingHit = false;
    this.spinV = 0; // how fast the minigun's barrels turn (0..1)
    this.spinA = 0;
    this.hitT = 0;
    this.spreadNow = 0;
    this.saveT = 0;
    this.aimPoint = V(0, 0, 0);
    this.aimTarget = null;
    this.time = 0;
    this.pickups = [];
    this.peers = []; // the other players (online.js)
    this.onPeerHit = this.onShot = this.onShell = null;
    this.onPlayerHit = this.onCrime = this.onKO = this.onPickup = this.onExplode = this.onBlast = null;
  }

  init(ctx) {
    Object.assign(this, ctx); // cars, people, police, player, sound, rubies
    this.buildPickups();
    this.buildHospital();
  }

  get cur() {
    return this.inv.cur;
  }
  get gun() {
    return GUNS[this.inv.cur];
  }
  get cash() {
    return this.inv.cash;
  }
  has(k) {
    return !!this.inv.guns[k];
  }
  select(k) {
    if (!this.has(k) || k === this.inv.cur) return false;
    this.inv.cur = k;
    this.cool = Math.max(this.cool, 0.25);
    this.punchT = Math.min(this.punchT, 0);
    this.swingHit = false;
    this.dirty = true;
    if (this.sound) this.sound.click(0.6);
    return true;
  }
  next(dir = 1) {
    const i = ORDER.indexOf(this.inv.cur);
    for (let k = 1; k <= ORDER.length; k++) {
      const n = ORDER[(i + dir * k + ORDER.length * 2) % ORDER.length];
      if (this.has(n)) return this.select(n);
    }
    return false;
  }
  // in a car you can only shoot: the next real gun (false: you have none)
  nextGun() {
    const i = ORDER.indexOf(this.inv.cur);
    for (let k = 1; k <= ORDER.length; k++) {
      const n = ORDER[(i + k) % ORDER.length];
      if (this.has(n) && !GUNS[n].melee) return n === this.inv.cur || this.select(n);
    }
    return false;
  }
  // a number key: the gun in that slot (pressed again: the other gun in the same slot)
  slot(n) {
    const list = ORDER.filter((k) => SLOT[k] === n && this.has(k));
    if (!list.length) return false;
    const i = list.indexOf(this.inv.cur);
    return this.select(list[(i + 1) % list.length]);
  }
  // a new gun (bought, found or handed over in a robbery): straight into your hands
  give(k) {
    if (!GUNS[k] || this.inv.guns[k]) return false;
    this.inv.guns[k] = {};
    this.select(k);
    this.dirty = true;
    return true;
  }
  addCash(n) {
    this.inv.cash = Math.max(0, Math.floor(this.inv.cash + n));
    this.dirty = true;
    if (this.onCash) this.onCash(n);
  }
  // fines pile up until you die or get busted: then they are taken from your cash
  addFine(n) {
    this.inv.fines += n;
    this.dirty = true;
  }
  // what you paid, and what you still owe (you can't pay more than you have: the rest waits for next time)
  payFines() {
    const paid = Math.min(this.inv.cash, this.inv.fines);
    this.inv.fines -= paid;
    if (paid) this.addCash(-paid);
    this.save();
    return { paid, left: this.inv.fines };
  }
  spend(n) {
    if (this.inv.cash < n) return false;
    this.addCash(-n);
    this.save();
    return true;
  }
  save() {
    store('palmera:inv', this.inv);
    this.dirty = false;
  }

  // ------------------------------------------------------------------ pickups
  buildPickups() {
    const r = rng(4242);
    const nodes = this.city.nodes.filter((n) => n.x > X0 && n.x < XE - 2 && n.z > Z0 && n.z < ZE);
    const kinds = ['pistol', 'smg', 'smg', 'shotgun', 'shotgun', 'rifle', 'rifle', 'health', 'health', 'health', 'health', 'armor', 'armor', 'armor', 'smg', 'shotgun', 'health', 'armor',
      'pistol', 'smg', 'rifle', 'shotgun', 'health', 'health', 'armor', 'health', 'armor', 'rifle',
      // (added later: more spots, so the old ones stay where they were)
      'cash', 'bat', 'cash', 'revolver', 'cash', 'cash', 'sniper', 'cash', 'bat', 'cash', 'revolver', 'cash', 'cash', 'cash', 'health', 'cash'];
    const spots = [];
    const far = (x, z) => spots.every((s) => Math.hypot(s[0] - x, s[1] - z) > 42);
    // a few on the beach and the pier too
    for (const [x, z] of [[300, 60], [320, -110], [300, 170], [395, 0]]) if (far(x, z)) spots.push([x, z]);
    for (let i = 0; i < 400 && spots.length < kinds.length; i++) {
      const n = nodes[Math.floor(r() * nodes.length)];
      const a = r() * Math.PI * 2;
      const x = n.x + Math.cos(a) * 1.2, z = n.z + Math.sin(a) * 1.2;
      if (far(x, z) && !this.city.collide({ x, z }, 0.5, groundHeight(x, z))) spots.push([x, z]);
    }
    const ringTex = T.radial('rgba(255,255,255,1)');
    const extra = { health: heartGeometry(), armor: armorGeometry(), cash: cashGeometry(), ruby: rubyGeometry() };
    const glowCol = { health: 0xff4f7a, armor: 0x3d8bff, cash: 0x4dff88, ruby: 0xff1f4b };
    // and the hidden rubies you haven't found yet (these never come back)
    const all = spots.map(([x, z], i) => ({ x, z, kind: kinds[i % kinds.length] }));
    for (const s of RUBY_SPOTS) if (!this.rubies.found.includes(s.id)) all.push({ ...s, kind: 'ruby' });
    all.forEach(({ x, z, kind, id }, i) => {
      const geo = this.geo[kind] || extra[kind];
      const item = new THREE.Mesh(geo, this.mat);
      const s = this.geo[kind] ? 2.1 : 1.15;
      item.scale.setScalar(s);
      item.castShadow = true;
      const ring = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ringTex, color: glowCol[kind] || 0xffc93d, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.9 }));
      const root = new THREE.Group();
      root.add(item, ring);
      const y = groundHeight(x, z);
      root.position.set(x, y, z);
      ring.position.y = 0.04;
      this.scene.add(root);
      this.pickups.push({ kind, x, z, y, root, item, ring, on: true, t: 0, ph: i * 1.7, id });
    });
  }
  updatePickups(dt, P, live) {
    for (const p of this.pickups) {
      const d = Math.abs(p.x - P.x) + Math.abs(p.z - P.z);
      if (!p.on) {
        p.t -= dt;
        if (p.t <= 0 && d > 25 && p.kind !== 'ruby') p.on = true;
      }
      p.root.visible = p.on && d < 160;
      if (!p.root.visible) continue;
      p.item.rotation.y = this.time * 1.6 + p.ph;
      p.item.position.y = 0.85 + Math.sin(this.time * 2.2 + p.ph) * 0.08;
      p.ring.material.opacity = 0.65 + Math.sin(this.time * 4 + p.ph) * 0.25;
      if (live && d < 2.2 && Math.hypot(p.x - P.x, p.z - P.z) < 1.15 && Math.abs(p.y - P.y) < 1.5) this.take(p, P);
    }
  }
  take(p, P) {
    const k = p.kind;
    let msg;
    if (k === 'health') {
      if (P.hp >= 100) return;
      P.hp = Math.min(100, P.hp + 50);
      msg = 'Health +50 ❤️';
    } else if (k === 'armor') {
      if (P.armor >= 100) return;
      P.armor = 100;
      msg = 'Body armor 🛡️';
    } else if (k === 'cash') {
      const n = 10 * Math.round(6 + Math.random() * 14);
      this.addCash(n);
      msg = `+$${n} 💵`;
    } else if (k === 'ruby') {
      this.rubies.find(p.id);
      msg = `You found a hidden ruby! 💎 You have ${this.rubies.count()}.`;
    } else {
      if (this.inv.guns[k]) return; // the shots never run out, so a second one is no use
      this.give(k);
      msg = `You found a ${GUNS[k].name}! (${SLOT[k]})`;
    }
    p.on = false;
    p.t = k === 'cash' ? 90 : 45;
    if (this.sound) k === 'cash' || k === 'ruby' ? this.sound.cash() : this.sound.pickup();
    if (this.onPickup) this.onPickup(msg);
  }
  radarDots(x, z) {
    const out = [];
    for (const p of this.pickups) {
      if (!p.on || this.inv.guns[p.kind] || Math.abs(p.x - x) > 120 || Math.abs(p.z - z) > 120) continue;
      out.push({ x: p.x, z: p.z, dot: p.kind === 'health' ? '#ff4f7a' : p.kind === 'armor' ? '#3d8bff' : p.kind === 'cash' ? '#4dff88' : p.kind === 'ruby' ? '#ff1f4b' : '#ffc93d', small: true });
    }
    return out;
  }

  // ------------------------------------------------------------------ the hospital (where you wake up)
  buildHospital() {
    let best = null, bd = 1e9;
    const avoid = this.police && this.police.station && this.police.station.unit;
    for (const U of this.city.units) {
      if ((U.kind !== 'office' && U.kind !== 'lobby') || !U.F || !U.door || U === avoid) continue;
      const p = U.F.p(U.door.dc, -2);
      const d = Math.hypot(p[0] - 110, p[1] + 110);
      if (d < bd) {
        bd = d;
        best = U;
      }
    }
    const U = best;
    if (!U) {
      this.hospital = { x: 262, z: 46, dir: Math.PI };
      return;
    }
    U.name = 'Palmera General Hospital';
    U.hospital = true;
    const F = U.F, dc = U.door.dc, dh = U.door.dh;
    const p = F.p(dc, -2.4);
    this.hospital = { x: p[0], z: p[1], dir: F.yaw(0, -1), unit: U };
    const c = T.canvas(512, 128), g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = '#1769c2';
    g.fillRect(14, 14, 100, 100);
    g.fillStyle = '#ffffff';
    g.fillRect(52, 28, 24, 72);
    g.fillRect(28, 52, 72, 24);
    g.fillStyle = '#1769c2';
    g.font = '900 62px Arial Black, Arial, sans-serif';
    g.textBaseline = 'middle';
    g.fillText('HOSPITAL', 132, 68, 366);
    // above the door (and above the canopy of a lobby)
    const w = 3.6, h = 0.9, y = U.y + dh + (U.kind === 'lobby' ? 1.2 : 0.7);
    const a = F.p(dc - w / 2, -0.22), b = F.p(dc + w / 2, -0.22), n = F.dir(0, -1);
    const sg = new GB(false);
    sg.quad([a[0], y - h / 2, a[1]], [b[0], y - h / 2, b[1]], [b[0], y + h / 2, b[1]], [a[0], y + h / 2, a[1]], [n[0], 0, n[1]], [0, 0], [1, 0], [1, 1], [0, 1]);
    const st = T.tex(c, { repeat: false });
    this.scene.add(new THREE.Mesh(sg.geometry(), new THREE.MeshStandardMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.4, roughness: 0.5, side: THREE.DoubleSide })));
  }

  // ------------------------------------------------------------------ what's in the way of a shot
  // first thing along the ray: {t, kind, obj, nx, ny, nz}
  cast(o, d, max, skip = null, people = true) {
    let best = { t: max, kind: null, obj: null, nx: -d.x, ny: -d.y, nz: -d.z };
    // buildings, walls and doors
    const tw = this.city.raycast(o, d, max);
    if (tw < best.t) best = { t: tw, kind: 'world', obj: null, nx: -d.x, ny: 0, nz: -d.z };
    // the ground or the sea
    if (d.y < -1e-3) {
      let t = (o.y - groundHeight(o.x, o.z, o.y)) / -d.y;
      for (let k = 0; k < 3; k++) {
        const x = o.x + d.x * t, z = o.z + d.z * t;
        const g = groundHeight(x, z, o.y), s = onPier(x, z) ? g : Math.max(g, WATER_Y);
        t = (o.y - s) / -d.y;
      }
      if (t > 0 && t < best.t) {
        const x = o.x + d.x * t, z = o.z + d.z * t;
        const wet = !onPier(x, z) && groundHeight(x, z, o.y) < WATER_Y - 0.05;
        best = { t, kind: wet ? 'water' : 'ground', obj: null, nx: 0, ny: 1, nz: 0 };
      }
    }
    // cars
    for (const c of this.cars.cars) {
      if (c.hidden || c === skip) continue;
      const cx = c.x - o.x, cz = c.z - o.z;
      if (cx * cx + cz * cz > (best.t + 4) * (best.t + 4)) continue;
      const ch = Math.cos(c.h), sh = Math.sin(c.h);
      // into the car's frame (x right, z forward)
      const lox = -cx * ch + cz * sh, loz = -cx * sh - cz * ch, loy = o.y - c.y;
      const ldx = d.x * ch - d.z * sh, ldz = d.x * sh + d.z * ch, ldy = d.y;
      const hw = c.m.W / 2, hl = c.m.L / 2, top = c.m.cabin[1][1];
      let t0 = 0, t1 = best.t, ax = 0;
      const slab = (oo, dd, lo, hi, axis) => {
        if (Math.abs(dd) < 1e-9) return oo >= lo && oo <= hi;
        let ta = (lo - oo) / dd, tb = (hi - oo) / dd;
        if (ta > tb) [ta, tb] = [tb, ta];
        if (ta > t0) {
          t0 = ta;
          ax = axis;
        }
        t1 = Math.min(t1, tb);
        return t0 <= t1;
      };
      if (slab(lox, ldx, -hw, hw, 1) && slab(loy, ldy, 0.25, top, 2) && slab(loz, ldz, -hl, hl, 3) && t0 > 0 && t0 < best.t) {
        let nx = -d.x, ny = 0, nz = -d.z;
        if (ax === 2) (nx = 0), (ny = 1), (nz = 0);
        best = { t: t0, kind: 'car', obj: c, nx, ny, nz };
      }
    }
    // people
    if (people)
      for (const n of this.people.active) {
        if (n === skip || n.state === 'off' || n.state === 'ko' || n.state === 'swim') continue;
        const cx = n.x - o.x, cz = n.z - o.z;
        if (cx * cx + cz * cz > (best.t + 2) * (best.t + 2)) continue;
        const low = n.state === 'lie' || n.state === 'ground' || n.state === 'down';
        const H = low ? 0.6 : n.state === 'sit' ? 1.3 : n.state === 'cower' ? 1.05 : n.h.dims.H;
        const base = n.y;
        const r = low ? 0.55 : 0.3;
        const t = this.hitCylinder(o, d, n.x, n.z, r, base, base + H, best.t);
        if (t !== null) best = { t, kind: 'person', obj: n, nx: -d.x, ny: 0, nz: -d.z };
      }
    // the police helicopter
    const H = this.police && this.police.heli;
    if (H && H.state !== 'off') {
      _hv.set(H.x - o.x, H.y - o.y, H.z - o.z);
      const tc = _hv.dot(d);
      if (tc > 0 && tc < best.t) {
        const dd = _hv.lengthSq() - tc * tc;
        if (dd < 2.4 * 2.4) best = { t: tc - Math.sqrt(2.4 * 2.4 - dd), kind: 'heli', obj: H, nx: -d.x, ny: -d.y, nz: -d.z };
      }
    }
    // planes
    if (this.planes) {
      const ph = this.planes.cast(o, d, best.t, skip);
      if (ph && ph.t < best.t) best = ph;
    }
    // street lamps, traffic lights, hydrants and bins
    if (this.props) {
      const ph = this.props.cast(o, d, best.t);
      if (ph && ph.t < best.t) best = ph;
    }
    // other players, and what they ride in
    if (best.obj && best.obj.net) best = { ...best, kind: best.obj.peer ? 'player' : 'world', ride: true, obj: best.obj.peer };
    if (people)
      for (const n of this.peers) {
        if (!n.body) continue;
        const low = n.state === 'lie' || n.state === 'swim', H = low ? 0.7 : n.state === 'sit' ? 1.3 : n.h.dims.H, y = n.state === 'swim' ? n.y + 1 : n.y;
        const t = this.hitCylinder(o, d, n.x, n.z, n.onDeck ? 1.1 : low ? 0.55 : 0.34, y, y + (n.onDeck ? 2.6 : H), best.t);
        if (t !== null) best = { t, kind: 'player', obj: n, nx: -d.x, ny: 0, nz: -d.z };
      }
    return best;
  }
  // damage to whatever the player rides in
  hurtRide(r, dmg) {
    if (r.isBoat || r.kind === 'train') this.onVesselHit(dmg);
    else if (r.spec) this.planes.damage(r, dmg * 1.5);
    else this.cars.damage(r, dmg);
  }
  hitCylinder(o, d, x, z, r, y0, y1, max) {
    const ox = o.x - x, oz = o.z - z;
    const a = d.x * d.x + d.z * d.z;
    if (a < 1e-9) return null;
    const b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const sq = Math.sqrt(disc);
    const t0 = (-b - sq) / (2 * a), t1 = (-b + sq) / (2 * a);
    if (t1 < 0 || t0 > max) return null;
    let t = Math.max(0, t0);
    let y = o.y + d.y * t;
    if (y > y1 && d.y < 0) t = (y1 - o.y) / d.y;
    else if (y < y0 && d.y > 0) t = (y0 - o.y) / d.y;
    if (t > t1 || t > max || t < 0) return null;
    y = o.y + d.y * t;
    return y >= y0 - 0.02 && y <= y1 + 0.02 ? t : null;
  }

  // ------------------------------------------------------------------ aiming (before the player moves)
  // where the middle of the screen points (with a little help on touch screens)
  aim(dt, ctx) {
    const { camera, player, touch, wantAim } = ctx;
    this.time += dt;
    this.cool -= dt;
    this.punchT -= dt;
    this.hitT -= dt;
    this.queue -= dt;
    if (ctx.fireHit) this.queue = 0.3;
    const armed = !this.gun.melee && !player.seat && !player.swimming && !player.dead;
    if ((ctx.fireHit || ctx.fireHeld) && armed) this.aimT = 0.7;
    else this.aimT -= dt;
    this.aiming = armed && (wantAim || this.aimT > 0);
    this.aimW = damp(this.aimW, this.aiming ? 1 : 0, 12, dt);
    const o = _ro, d = camera.getWorldDirection(_rd);
    o.copy(camera.position);
    // start the ray at the player (things between the camera and you don't count)
    const along = Math.max(0, (player.x - o.x) * d.x + (player.y + 1.3 - o.y) * d.y + (player.z - o.z) * d.z) + 0.4;
    o.addScaledVector(d, along);
    const range = this.gun.range || 60;
    const hit = this.cast(o, d, range, ctx.car || null);
    this.aimPoint.copy(o).addScaledVector(d, hit.t);
    this.aimTarget = hit.kind === 'person' ? hit.obj : null;
    // touch screens: lock on to somebody near the middle of the screen
    const sky = touch && this.aiming ? this.assistHeli(o, d, range) : null;
    if (sky) {
      this.aimTarget = null;
      this.aimPoint.set(sky.x, sky.y, sky.z);
    } else if (touch && this.aiming) {
      const c = ctx.car ? this.assistCar(d, range, ctx.car) : null;
      const t = c ? null : this.assist(o, d, range, player);
      if (c) this.aimPoint.set(c.x, c.y + 0.8, c.z);
      else if (t) {
        this.aimTarget = t.peer ? null : t;
        this.aimPoint.set(t.x, t.y + (t.state === 'sit' ? 0.9 : t.state === 'cower' ? 0.7 : t.h.dims.H * 0.72), t.z);
      }
    }
    if (!this.aiming) return null;
    const dx = this.aimPoint.x - player.x, dz = this.aimPoint.z - player.z;
    const dy = this.aimPoint.y - (player.y + 1.4);
    return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)), blade: this.gun.two ? BLADE : 0 };
  }
  // on a touch screen, looking up: the police helicopter, if it is anywhere near the middle of the screen
  assistHeli(o, d, range) {
    const H = this.police.heli;
    if ((H.state !== 'in' && H.state !== 'out') || d.y < 0.12) return null;
    const dx = H.x - o.x, dy = H.y - o.y, dz = H.z - o.z, l = Math.hypot(dx, dy, dz) || 1;
    if (l > range + 2 || (dx * d.x + dy * d.y + dz * d.z) / l < 0.93) return null;
    return this.police.clear(o.x, o.y, o.z, H.x, H.y, H.z) ? H : null;
  }
  // from a car on a touch screen: the police cars after you and the car you chase, near where you look
  assistCar(d, range, car) {
    let best = null, bs = 1e9;
    for (const c of this.cars.cars) {
      if (c === car || c.hidden || !(c.state === 'mission' || (c.state === 'police' && this.police.stars > 0))) continue;
      const dx = c.x - car.x, dz = c.z - car.z, dist = Math.hypot(dx, dz);
      if (dist > Math.min(range, 80) || dist < 1) continue;
      const cos = (dx * d.x + dz * d.z) / (dist * Math.hypot(d.x, d.z) || 1);
      if (cos < 0.8) continue;
      const score = (1 - cos) * 100 + dist - (c.state === 'mission' ? 40 : 0);
      if (score < bs && this.police.clear(car.x, car.y + 1.2, car.z, c.x, c.y + 1, c.z)) {
        bs = score;
        best = c;
      }
    }
    return best;
  }
  assist(o, d, range, player) {
    let best = null, bs = 1e9;
    for (const n of [...this.people.active, ...this.peers]) {
      if (n.peer ? !n.body || n.shield : n.state === 'off' || n.state === 'ko' || (n.unit || null) !== (player.unit || null)) continue;
      const dx = n.x - player.x, dz = n.z - player.z, dist = Math.hypot(dx, dz);
      if (dist > Math.min(range, 45) || dist < 0.5) continue;
      const fx = n.x - o.x, fz = n.z - o.z, fl = Math.hypot(fx, fz);
      const cos = (fx * d.x + fz * d.z) / (fl * Math.hypot(d.x, d.z) || 1);
      if (cos < 0.93) continue;
      const score = (1 - cos) * 400 + dist - (n.kind === 'police' && this.police.stars > 0 ? 12 : 0);
      if (score < bs && this.police.clear(player.x, player.y + 1.4, player.z, n.x, n.y + 1.2, n.z)) {
        bs = score;
        best = n;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ after the player moved: hands, gun, shots
  update(dt, ctx) {
    const { player, fireHeld, car, drive } = ctx; // drive: the car you drive (you shoot out of its window)
    const G = this.gun;
    // the gun in your hand
    for (const k in this.held) this.held[k].visible = false;
    const busy = drive ? player.dead || G.melee : car || player.seat || player.swimming || player.dead || !player.h.root.visible;
    if (drive) {
      if (!busy) this.windowGun(drive, this.held[this.cur]);
    } else if (!busy) {
      if (G.swing) this.batPose(dt, ctx);
      else if (G.melee) this.fists(dt, ctx);
      else this.hold(player.h, this.held[this.cur], G, this.aimW > 0.4 ? this.aimPoint : null, player);
      // looking through the scope: no gun in front of your eye
      if (ctx.scoped && this.held[this.cur]) this.held[this.cur].visible = false;
    }
    // the minigun's barrels have to get going before it fires
    const spinning = !busy && G.spin && ctx.live && (fireHeld || this.queue > 0) && this.aimW > 0.3;
    this.spinV = clamp(this.spinV + (spinning ? dt * 2.6 : -dt * 1.1), 0, 1);
    if (this.spinV > 0) {
      this.spinA += this.spinV * dt * 48;
      const sp = this.held.minigun && this.held.minigun.userData.spin;
      if (sp) sp.rotation.z = this.spinA;
    }
    if (this.sound && this.sound.spin) this.sound.spin(G.spin && !busy && ctx.live ? this.spinV : 0);
    // shooting
    if (!busy && ctx.live) {
      if (G.swing) {
        if (this.queue > 0 && this.punchT <= -0.05) {
          this.queue = 0;
          this.swing(ctx);
        }
      } else if (G.melee) {
        if (this.queue > 0 && this.punchT <= 0) {
          this.queue = 0;
          this.punch(ctx);
        }
      } else if ((this.queue > 0 || (G.auto && fireHeld)) && this.cool <= 0 && this.aimW > 0.6 && (!G.spin || this.spinV > 0.85)) {
        // unlimited shots: no magazine to run dry, no reloading
        this.queue = 0;
        this.shoot(ctx);
      }
    }
    // the bat connects halfway through the swing
    if (this.swingHit && this.punchT <= GUNS.bat.rate * 0.62) {
      this.swingHit = false;
      if (!busy && G.swing) this.batHit(ctx);
    }
    this.spreadNow = damp(this.spreadNow, 0, 6, dt);
    this.updateCopGuns(dt, ctx);
    this.updatePickups(dt, player, ctx.live && !car && !player.dead);
    this.stepShells(dt, ctx);
    // smoke from damaged cars and the helicopter
    for (const c of this.cars.cars) if (c.hp < 55 && !c.hidden) this.fx.carSmoke(c, dt);
    const H = this.police.heli;
    if (H.state !== 'off' && H.hp < 50) {
      H.smokeT = (H.smokeT || 0) - dt;
      if (H.smokeT <= 0) {
        H.smokeT = H.state === 'fall' ? 0.035 : 0.1;
        if (H.state === 'fall') this.fx.flame(H.x, H.y + 0.5, H.z, 0, 1.5, 0, 0.5, 0.8, 2.2, 0);
        this.fx.trail(H.x, H.y + 0.6, H.z, -H.vx * 0.3, -0.5, -H.vz * 0.3, H.hp < 20 ? 0.08 : 0.25);
      }
    }
    this.saveT -= dt;
    if (this.dirty && this.saveT <= 0) {
      this.saveT = 4;
      this.save();
    }
  }

  // out of the window of the car, on the side you aim at
  windowGun(c, mesh) {
    if (!mesh) return;
    const sh = Math.sin(c.h), ch = Math.cos(c.h);
    const lat = (this.aimPoint.x - c.x) * ch - (this.aimPoint.z - c.z) * sh; // + is the driver's side
    if (Math.abs(lat) > 1.5 || !this.winSide) this.winSide = lat < 0 ? -1 : 1;
    const out = this.winSide * (c.m.W / 2 + 0.1);
    mesh.position.set(c.x + ch * out + sh * 0.15, c.y + Math.min(c.m.cabin[1][1] - 0.25, 1.7), c.z - sh * out + ch * 0.15);
    mesh.quaternion.copy(frame(_v.subVectors(this.aimPoint, mesh.position)));
    mesh.visible = this.aimW > 0.3;
  }

  // put a gun in somebody's hands: aimed at a point, or held low
  hold(h, mesh, G, aimAt, who) {
    if (!mesh) return;
    h.root.updateMatrixWorld(true);
    const R = h.bones[B.uarmR].getWorldPosition(_a), L = h.bones[B.uarmL].getWorldPosition(_b);
    const mid = _g.addVectors(R, L).multiplyScalar(0.5);
    const yaw = who.dir;
    const bf = _t.set(Math.sin(yaw), 0, Math.cos(yaw)); // body forward
    const right = _t2.set(-Math.cos(yaw), 0, Math.sin(yaw));
    let q;
    const pos = mesh.position;
    if (aimAt) {
      if (!G.two) {
        // pistol: both arms out in front, between the shoulders
        pos.copy(mid).addScaledVector(right, 0.035).addScaledVector(bf, 0.5);
        pos.y += 0.02;
      } else {
        // long guns: the butt in the right shoulder, the gun along the line to the target
        // (the body is turned a little to the right, see BLADE, so the left hand reaches the front)
        const fx = aimAt.x - R.x, fz = aimAt.z - R.z, fl = Math.hypot(fx, fz) || 1;
        _hv.set(R.x + (fx / fl) * 0.03 + (fz / fl) * 0.07, R.y - 0.02 - (G.low || 0), R.z + (fz / fl) * 0.03 - (fx / fl) * 0.07);
        _v.subVectors(aimAt, _hv).normalize();
        pos.copy(_hv).addScaledVector(_v, G.stock);
      }
      q = frame(_v.subVectors(aimAt, pos));
    } else if (!G.two) {
      // pistol pointing down beside the leg
      pos.copy(R).addScaledVector(right, 0.06).addScaledVector(bf, 0.12);
      pos.y -= 0.5;
      q = frame(_v.copy(bf).multiplyScalar(0.5).add(_w.set(0, -1, 0)));
    } else {
      // long gun held across the body, pointing down and to the left (the heavy ones lower down, pointing ahead)
      pos.copy(mid).addScaledVector(bf, 0.27).addScaledVector(right, 0.13);
      pos.y -= 0.3 + (G.low || 0) * 0.5;
      q = G.low ? frame(_v.copy(bf).addScaledVector(right, -0.15).add(_w.set(0, -0.12, 0))) : frame(_v.copy(bf).multiplyScalar(0.75).addScaledVector(right, -0.45).add(_w.set(0, -0.3, 0)));
    }
    mesh.quaternion.copy(q);
    mesh.visible = true;
    // hands onto the gun
    const fwd = _f, up = _u, left = _l; // from frame()
    _hR.copy(pos).addScaledVector(fwd, -0.05).addScaledVector(up, -0.065).addScaledVector(left, 0.015);
    _pR.copy(up).multiplyScalar(-0.6).addScaledVector(right, 0.8);
    _pR.y -= 0.4;
    if (G.two) {
      local(_hL, pos, q, G.fore);
      _hL.addScaledVector(up, -0.045);
    } else _hL.copy(pos).addScaledVector(fwd, -0.04).addScaledVector(up, -0.085).addScaledVector(left, 0.04);
    _pL.copy(up).multiplyScalar(-0.6).addScaledVector(right, -0.6);
    _pL.y -= 0.4;
    armIK(h, false, _hR, _pR);
    if (aimAt || G.two) armIK(h, true, _hL, _pL);
  }

  // fists: a quick jab with the right hand, the left hand up as a guard
  fists(dt, ctx) {
    const P = ctx.player, h = P.h;
    if (this.punchT < -0.8) return;
    const k = this.punchT > 0 ? 1 - this.punchT / GUNS.fists.rate : 0;
    const ext = Math.sin(clamp(k, 0, 1) * Math.PI);
    h.root.updateMatrixWorld(true);
    const C = h.bones[B.chest].getWorldPosition(_a);
    const yaw = P.dir, bf = _t.set(Math.sin(yaw), 0, Math.cos(yaw)), right = _t2.set(-Math.cos(yaw), 0, Math.sin(yaw));
    const guard = clamp(1 + this.punchT / 0.8, 0, 1);
    if (guard <= 0) return;
    _r.copy(C).addScaledVector(bf, 0.18 + 0.36 * ext).addScaledVector(right, 0.1 - 0.08 * ext);
    _r.y += 0.12;
    _hR.copy(_r);
    _pR.set(0, -1, 0).addScaledVector(right, 0.7);
    _hL.copy(C).addScaledVector(bf, 0.22).addScaledVector(right, -0.1);
    _hL.y += 0.2;
    _pL.set(0, -1, 0).addScaledVector(right, -0.7);
    armIK(h, false, _hR, _pR);
    armIK(h, true, _hL, _pL);
  }
  punch(ctx) {
    const P = ctx.player;
    this.punchT = GUNS.fists.rate;
    this.aimT = 0;
    // who is right in front of you?
    const fx = Math.sin(P.dir), fz = Math.cos(P.dir);
    let best = null, bd = 1.45;
    for (const n of [...this.people.active, ...this.peers]) {
      if (n.peer ? !n.body : n.state === 'off' || n.state === 'ko' || (n.unit || null) !== (P.unit || null)) continue;
      const dx = n.x - P.x, dz = n.z - P.z, d = Math.hypot(dx, dz);
      if (d < bd && (dx * fx + dz * fz) / (d || 1) > 0.45 && Math.abs(n.y - P.y) < 1) {
        bd = d;
        best = n;
      }
    }
    if (this.sound) this.sound.whoosh();
    if (!best) return;
    const n = best;
    setTimeout(() => {
      if (n.peer) {
        if (this.sound) this.sound.punch();
        this.fx.impact(n.x - fx * 0.2, n.y + 1.45, n.z - fz * 0.2, -fx, 0, -fz, 'person');
        if (this.onPeerHit) this.onPeerHit(n, GUNS.fists.dmg, fx, fz);
        if (this.onCrime) this.onCrime('punch');
        return;
      }
      if (n.state === 'ko' || !n.active) return;
      const r = this.people.punched(n, fx, fz, GUNS.fists.dmg);
      if (this.sound) this.sound.punch();
      this.fx.impact(n.x - fx * 0.2, n.y + 1.45, n.z - fz * 0.2, -fx, 0, -fz, 'person');
      if (ctx.rig) ctx.rig.shake = Math.max(ctx.rig.shake, 0.12);
      if (this.onCrime) this.onCrime(n.kind === 'police' ? (r === 'ko' ? 'copko' : 'hitcop') : r === 'ko' ? 'ko' : 'punch', n);
      if (r === 'ko' && this.onKO) this.onKO(n);
    }, 110);
  }

  // the bat: resting on the right shoulder, then a big swing across the body (both hands on the handle)
  batPose(dt, ctx) {
    const P = ctx.player, h = P.h, G = GUNS.bat, mesh = this.held.bat;
    // k: 0 ready … 1 back on the shoulder (keys: wind up, hit, follow through, bring it back)
    const k = this.punchT > 0 ? 1 - this.punchT / G.rate : 0;
    const KEYS = [[0, 2.3, 1.0, 0.24, 0.1], [0.16, 2.65, 0.8, 0.22, 0.12], [0.38, 0, 0.06, 0.46, -0.04], [0.56, -1.9, -0.18, 0.34, -0.1], [0.78, -0.2, 1.3, 0.24, 0.12], [1, 2.3, 1.0, 0.24, 0.1]];
    let i = 0;
    while (i < KEYS.length - 2 && k > KEYS[i + 1][0]) i++;
    const A = KEYS[i], Bk = KEYS[i + 1];
    const u = smooth((k - A[0]) / (Bk[0] - A[0]));
    const th = lerp(A[1], Bk[1], u), el = lerp(A[2], Bk[2], u), hr = lerp(A[3], Bk[3], u), hy = lerp(A[4], Bk[4], u);
    h.root.updateMatrixWorld(true);
    const C = h.bones[B.chest].getWorldPosition(_a);
    const yaw = P.dir;
    const bf = _t.set(Math.sin(yaw), 0, Math.cos(yaw)), right = _t2.set(-Math.cos(yaw), 0, Math.sin(yaw));
    // the hands go round the chest a little, the bat a lot
    const ph = th * 0.5;
    const pos = mesh.position;
    pos.copy(C).addScaledVector(bf, Math.cos(ph) * hr).addScaledVector(right, Math.sin(ph) * hr);
    pos.y += hy;
    _v.copy(bf).multiplyScalar(Math.cos(th) * Math.cos(el)).addScaledVector(right, Math.sin(th) * Math.cos(el));
    _v.y += Math.sin(el);
    const q = frame(_v);
    mesh.quaternion.copy(q);
    mesh.visible = true;
    _hR.copy(pos).addScaledVector(_f, -0.01);
    _pR.set(0, -1, 0).addScaledVector(right, 0.7);
    local(_hL, pos, q, G.fore);
    _pL.set(0, -1, 0).addScaledVector(right, -0.7);
    armIK(h, false, _hR, _pR);
    armIK(h, true, _hL, _pL);
  }
  swing(ctx) {
    this.punchT = GUNS.bat.rate;
    this.swingHit = true;
    this.aimT = 0;
    if (this.sound) setTimeout(() => this.sound.whoosh(), 120);
  }
  // whoever is in front of you when the bat comes round (two of them if they stand close together)
  batHit(ctx) {
    const P = ctx.player, G = GUNS.bat;
    const fx = Math.sin(P.dir), fz = Math.cos(P.dir);
    const hits = [];
    for (const n of [...this.people.active, ...this.peers]) {
      if (n.peer ? !n.body : n.state === 'off' || n.state === 'ko' || (n.unit || null) !== (P.unit || null)) continue;
      const dx = n.x - P.x, dz = n.z - P.z, d = Math.hypot(dx, dz);
      if (d < G.reach && (dx * fx + dz * fz) / (d || 1) > 0.25 && Math.abs(n.y - P.y) < 1) hits.push([d, n]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    for (const [, n] of hits.slice(0, 2)) {
      if (n.peer) {
        this.fx.impact(n.x - fx * 0.25, n.y + 1.3, n.z - fz * 0.25, -fx, 0, -fz, 'person');
        if (this.onPeerHit) this.onPeerHit(n, G.dmg, fx, fz);
        if (this.onCrime) this.onCrime('punch');
        continue;
      }
      const r = this.people.punched(n, fx, fz, G.dmg);
      this.fx.impact(n.x - fx * 0.25, n.y + 1.3, n.z - fz * 0.25, -fx, 0, -fz, 'person');
      if (this.onCrime) this.onCrime(n.kind === 'police' ? (r === 'ko' ? 'copko' : 'hitcop') : r === 'ko' ? 'ko' : 'punch', n);
      if (r === 'ko' && this.onKO) this.onKO(n);
    }
    // a car in front of you gets a dent (and maybe its alarm goes off)
    let car = null;
    if (!hits.length && P.level == null)
      for (const c of this.cars.cars) {
        if (c.hidden || c.state === 'wreck') continue;
        const dx = c.x - P.x, dz = c.z - P.z, d = Math.hypot(dx, dz);
        if (d < c.m.L / 2 + 1.2 && (dx * fx + dz * fz) / (d || 1) > 0.2) car = c;
      }
    if (car) {
      this.cars.damage(car, 9);
      this.fx.impact(P.x + fx * 1.2, P.y + 0.9, P.z + fz * 1.2, -fx, 0, -fz, 'car');
    }
    if (hits.length || car) {
      if (this.sound) this.sound.bonk(!!car);
      if (ctx.rig) ctx.rig.shake = Math.max(ctx.rig.shake, 0.16);
      this.hitT = 0.18;
    }
  }

  // ------------------------------------------------------------------ grenades and rockets
  fireShell(kind, mz, dir, G, from = null) {
    const mesh = new THREE.Mesh(this.shellGeo[kind], this.mat);
    mesh.castShadow = true;
    mesh.position.copy(mz);
    this.scene.add(mesh);
    const v = G.speed;
    // (fired from a car: it has the car's speed too, and flies clear of it)
    const cx = from ? Math.sin(from.h) * from.v : 0, cz = from ? Math.cos(from.h) * from.v : 0;
    const s = { from, kind, x: mz.x, y: mz.y, z: mz.z, vx: dir.x * v + cx, vy: dir.y * v + (kind === 'grenade' ? 2.2 : 0), vz: dir.z * v + cz, t: 0, mesh, smokeT: 0, bounced: 0 };
    this.shells.push(s);
    if (this.onShell) this.onShell(s);
  }
  // one that another player fired: you see it fly (the bang comes from them)
  ghostShell(kind, x, y, z, vx, vy, vz, from) {
    const mesh = new THREE.Mesh(this.shellGeo[kind], this.mat);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.shells.push({ ghost: true, from, kind, x, y, z, vx, vy, vz, t: 0, mesh, smokeT: 0, bounced: 0 });
  }
  stepShells(dt, ctx) {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.t += dt;
      if (s.kind === 'grenade') s.vy -= 9.8 * dt;
      else {
        s.vy -= 0.8 * dt; // a rocket drops only a little
        s.smokeT -= dt;
        if (s.smokeT <= 0) {
          s.smokeT = 0.024;
          const sp = Math.hypot(s.vx, s.vy, s.vz) || 1;
          this.fx.trail(s.x - (s.vx / sp) * 0.35, s.y - (s.vy / sp) * 0.35, s.z - (s.vz / sp) * 0.35, -s.vx * 0.04 + (Math.random() - 0.5), 0.4, -s.vz * 0.04 + (Math.random() - 0.5), 0.55);
          this.fx.flame(s.x - (s.vx / sp) * 0.3, s.y - (s.vy / sp) * 0.3, s.z - (s.vz / sp) * 0.3, -s.vx * 0.05, 0, -s.vz * 0.05, 0.12, 0.35, 1.2, 0);
        }
      }
      const sp = Math.hypot(s.vx, s.vy, s.vz);
      const step = sp * dt;
      _rd.set(s.vx, s.vy, s.vz).divideScalar(sp || 1);
      _ro.set(s.x, s.y, s.z);
      const hit = sp > 0.05 ? this.cast(_ro, _rd, step + 0.06, s.from, true) : { kind: null };
      let boom = false;
      if (hit.kind) {
        const hx = s.x + _rd.x * hit.t, hy = s.y + _rd.y * hit.t, hz = s.z + _rd.z * hit.t;
        if (s.kind === 'rocket' || hit.kind === 'person' || hit.kind === 'player' || hit.kind === 'car' || hit.kind === 'heli' || hit.kind === 'plane' || hit.kind === 'water') {
          s.x = hx - _rd.x * 0.2;
          s.y = hy - _rd.y * 0.2;
          s.z = hz - _rd.z * 0.2;
          s.hit = hit;
          boom = true;
        } else {
          // a grenade bounces off the ground and the walls (and rolls to a stop)
          const nx = hit.nx, ny = hit.ny, nz = hit.nz, nl = Math.hypot(nx, ny, nz) || 1;
          const dn = (s.vx * nx + s.vy * ny + s.vz * nz) / nl;
          s.vx = (s.vx - (2 * dn * nx) / nl) * 0.55;
          s.vy = (s.vy - (2 * dn * ny) / nl) * 0.4;
          s.vz = (s.vz - (2 * dn * nz) / nl) * 0.55;
          s.x = hx + (nx / nl) * 0.06;
          s.y = hy + (ny / nl) * 0.06;
          s.z = hz + (nz / nl) * 0.06;
          if (Math.abs(dn) > 2 && this.sound) this.sound.clink(Math.hypot(s.x - ctx.camera.position.x, s.z - ctx.camera.position.z));
          s.bounced++;
        }
      } else {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
      }
      if (s.kind === 'grenade') {
        // never sinks into the ground between frames
        const g = groundHeight(s.x, s.z, s.y) + 0.05;
        if (s.y < g) {
          s.y = g;
          s.vy = Math.abs(s.vy) * 0.3;
          s.vx *= 0.8;
          s.vz *= 0.8;
        }
        if (s.t > 1.9) boom = true;
      } else if (s.t > 5) boom = true;
      s.mesh.position.set(s.x, s.y, s.z);
      if (sp > 0.3) s.mesh.quaternion.copy(frame(_v.set(s.vx, s.vy, s.vz)));
      if (boom) {
        this.scene.remove(s.mesh);
        this.shells.splice(i, 1);
        if (!s.ghost) this.blast(s.x, s.y, s.z, s.kind === 'rocket' ? 1.05 : 0.8, ctx, s.hit);
      }
    }
  }
  // a grenade or a rocket goes off: the same fireball as a car, and everything close by gets it
  blast(x, y, z, power, ctx, hit = null) {
    const gy = groundHeight(x, z, y);
    this.fx.explosion(x, Math.max(gy, y - 1.0), z, power);
    const dl = Math.hypot(x - ctx.camera.position.x, z - ctx.camera.position.z, y - ctx.camera.position.y);
    if (this.sound) this.sound.boom(dl);
    if (ctx.rig) ctx.rig.shake = Math.max(ctx.rig.shake, clamp(1.7 - dl / 45, 0, 1.5));
    const R = 5.5 * power, R2 = 12 * power;
    let kos = 0;
    for (const n of this.people.near(x, z, R2)) {
      if (n.state === 'off' || n.state === 'ko' || Math.abs(n.y - y) > 6) continue;
      const d = Math.hypot(n.x - x, n.z - z) || 0.1;
      if (d < R) {
        this.people.hurt(n, 200, (n.x - x) / d, (n.z - z) / d);
        kos++;
        if (this.onCrime) this.onCrime(n.kind === 'police' ? 'copko' : 'ko', n);
        if (this.onKO) this.onKO(n);
      } else this.people.knockDown(n, (n.x - x) / d, (n.z - z) / d);
    }
    this.people.panic(x, z, 50, null);
    // a direct hit blows a car up; close by they catch fire
    if (hit && hit.kind === 'car' && hit.obj) this.cars.damage(hit.obj, 400);
    for (const o of this.cars.cars) {
      if (o.hidden || o.state === 'wreck') continue;
      const d = Math.hypot(o.x - x, o.z - z, (o.y + 0.8 - y) * 0.6);
      if (d < 9 * power) this.cars.damage(o, 110 * (1 - d / (9 * power)) + 15);
    }
    if (this.planes)
      for (const o of this.planes.list) {
        if (o.state === 'off' || !o.root.visible) continue;
        const d = Math.hypot(o.x - x, o.z - z, o.mid - y);
        const r = 12 + o.spec.L * 0.3;
        if (hit && hit.obj === o) this.planes.damage(o, 300);
        else if (d < r) this.planes.damage(o, 80 * (1 - d / r) + 20);
      }
    // the police helicopter does not like rockets
    const H = this.police && this.police.heli;
    if (H && H.state !== 'off' && (Math.hypot(H.x - x, H.y - y, H.z - z) < 7 || (hit && hit.kind === 'heli'))) {
      this.police.hitHeli(150);
      if (this.onCrime) this.onCrime('shootcop');
    }
    if (this.props) this.props.blast(x, y, z, 11 * power);
    if (this.onCrime) this.onCrime('explosion');
    if (this.onBlast) this.onBlast(x, y, z, power);
  }

  // one pull of the trigger
  shoot(ctx) {
    const G = this.gun, P = ctx.player;
    this.cool = G.rate;
    const mesh = this.held[this.cur];
    mesh.updateMatrixWorld();
    const mz = local(_a, mesh.position, mesh.quaternion, G.muzzle).clone();
    const dir0 = _b.subVectors(this.aimPoint, mz).normalize().clone();
    // spread: aimed shots are tight, shots from the hip and on the run less so
    const moving = Math.hypot(P.vx, P.vz);
    const spread = (ctx.wantAim || ctx.touch || ctx.drive ? G.spread : G.hip) * (1 + moving * 0.12) + this.spreadNow;
    this.spreadNow = Math.min(this.spreadNow + G.kick * 0.5, 0.06);
    let anyHit = false;
    const ends = this.onShot && !G.proj ? [] : null; // (what the other players see of it)
    const crimes = new Set();
    // grenades and rockets fly on their own
    if (G.proj) {
      const d = _v.copy(dir0);
      const a = Math.random() * Math.PI * 2, r = spread * Math.sqrt(Math.random());
      d.x += Math.cos(a) * r;
      d.y += Math.sin(a) * r;
      d.normalize();
      this.fireShell(G.proj, mz, d, G, ctx.drive);
      if (G.proj === 'rocket') for (let i = 0; i < 6; i++) this.fx.trail(mz.x - d.x * (1.2 + i * 0.15), mz.y - d.y * 1.2, mz.z - d.z * (1.2 + i * 0.15), -d.x * 3 + (Math.random() - 0.5) * 2, 0.5, -d.z * 3 + (Math.random() - 0.5) * 2, 0.6); // the back blast
    }
    for (let i = 0; i < (G.proj ? 0 : G.pellets || 1); i++) {
      const d = _v.copy(dir0);
      const a = Math.random() * Math.PI * 2, r = spread * Math.sqrt(Math.random());
      const ax = _w.set(dir0.z, 0, -dir0.x);
      if (ax.lengthSq() < 1e-8) ax.set(1, 0, 0);
      ax.normalize();
      const ay = _P.crossVectors(dir0, ax).normalize();
      d.addScaledVector(ax, Math.cos(a) * r).addScaledVector(ay, Math.sin(a) * r).normalize();
      const hit = this.cast(mz, d, G.range, ctx.drive || null);
      const ex = mz.x + d.x * hit.t, ey = mz.y + d.y * hit.t, ez = mz.z + d.z * hit.t;
      if (i < 3 || hit.kind) this.fx.shot(mz.x, mz.y, mz.z, ex, ey, ez);
      if (ends && ends.length < 3) ends.push([ex, ey, ez, hit.kind ? impactKind(hit) : null]);
      if (!hit.kind) continue;
      this.fx.impact(ex, ey, ez, hit.nx, hit.ny, hit.nz, impactKind(hit));
      if (hit.kind === 'person') {
        const n = hit.obj, res = this.people.hurt(n, G.dmg, d.x, d.z);
        if (!res) continue;
        anyHit = true;
        crimes.add(n.kind === 'police' ? (res === 'ko' ? 'copko' : 'shootcop') : res === 'ko' ? 'ko' : 'shoot');
        if (res === 'ko' && this.onKO) this.onKO(n);
      } else if (hit.kind === 'player') {
        anyHit = true;
        if (this.onPeerHit) this.onPeerHit(hit.obj, G.dmg, d.x, d.z);
        crimes.add('shoot');
        if (hit.ride && this.sound) this.sound.ricochet(hit.t);
      } else if (hit.kind === 'car') {
        anyHit = true;
        this.cars.damage(hit.obj, G.dmg * 0.35);
        if (this.sound) this.sound.ricochet(hit.t);
        if (hit.obj.police) crimes.add('shootcop');
      } else if (hit.kind === 'heli') {
        anyHit = true;
        this.police.hitHeli(G.dmg * 0.25);
        crimes.add('shootcop');
      } else if (hit.kind === 'plane') {
        anyHit = true;
        this.planes.damage(hit.obj, G.dmg * 0.22);
        if (this.sound) this.sound.ricochet(hit.t);
      } else if (hit.kind === 'prop') {
        this.props.hit(hit.obj, d.x, d.z, G.dmg, ex, ey, ez);
        if (this.sound) this.sound.ricochet(hit.t);
      }
    }
    const fwd = dir0;
    this.fx.muzzle(mz.x, mz.y, mz.z, fwd.x, fwd.y, fwd.z, G.pellets || G.proj === 'rocket' ? 2 : G.dmg > 60 ? 1.5 : 1);
    if (this.sound) this.sound.gun(this.cur, 0);
    if (ends) this.onShot(this.cur, mz, ends);
    if (anyHit) this.hitT = 0.18;
    // recoil
    if (ctx.rig) {
      ctx.rig.pitch += G.kick * (0.6 + Math.random() * 0.4);
      ctx.rig.yaw += (Math.random() - 0.5) * G.kick * 0.5;
      ctx.rig.shake = Math.max(ctx.rig.shake, G.pellets || G.proj ? 0.22 : G.dmg > 60 ? 0.14 : 0.06);
    }
    // everybody nearby runs; the police hear about it
    this.people.panic(P.x, P.z, 45, P.unit || null);
    if (this.onCrime) {
      for (const c of crimes) this.onCrime(c);
      this.onCrime('gunfire');
    }
  }

  // one round from something that is not a hand gun (the cannon of a fighter jet): what it hits
  // gets hurt the way a bullet hurts it; returns the hit
  bullet(o, d, max, dmg, skip = null) {
    const hit = this.cast(o, d, max, skip);
    if (!hit.kind) return hit;
    const ex = o.x + d.x * hit.t, ey = o.y + d.y * hit.t, ez = o.z + d.z * hit.t;
    this.fx.impact(ex, ey, ez, hit.nx, hit.ny, hit.nz, impactKind(hit));
    let crime = null;
    if (hit.kind === 'person') {
      const n = hit.obj, res = this.people.hurt(n, dmg, d.x, d.z);
      if (res) crime = n.kind === 'police' ? (res === 'ko' ? 'copko' : 'shootcop') : res === 'ko' ? 'ko' : 'shoot';
      if (res === 'ko' && this.onKO) this.onKO(n);
    } else if (hit.kind === 'player') {
      if (this.onPeerHit) this.onPeerHit(hit.obj, dmg, d.x, d.z);
      crime = 'shoot';
    } else if (hit.kind === 'car') {
      this.cars.damage(hit.obj, dmg * 0.6);
      if (hit.obj.police) crime = 'shootcop';
    } else if (hit.kind === 'heli') {
      this.police.hitHeli(dmg * 0.4);
      crime = 'shootcop';
    } else if (hit.kind === 'plane') this.planes.damage(hit.obj, dmg * 0.4);
    else if (hit.kind === 'prop') this.props.hit(hit.obj, d.x, d.z, dmg, ex, ey, ez);
    if (crime && this.onCrime) this.onCrime(crime);
    return hit;
  }

  // ------------------------------------------------------------------ police officers' pistols
  copGun(o) {
    let m = this.copGuns.get(o);
    if (!m) {
      m = new THREE.Mesh(this.geo.pistol, this.mat);
      m.castShadow = false;
      m.visible = false;
      this.scene.add(m);
      this.copGuns.set(o, m);
    }
    return m;
  }
  updateCopGuns(dt, ctx) {
    for (const [o, m] of this.copGuns) {
      m.visible = false;
      if (!o.active || !o.gunOut || o.state === 'ko' || o.state === 'off' || !o.h.root.visible) {
        o.gunOut = o.active && o.state !== 'ko' ? o.gunOut : false;
        continue;
      }
      const d = Math.hypot(o.x - ctx.camera.position.x, o.z - ctx.camera.position.z);
      if (d > 70 || !ctx.inView(o.x, o.z)) continue;
      const aim = o.aimAt && (o.state === 'chase' || o.state === 'angry') ? _g.set(o.aimAt.x, o.aimAt.y, o.aimAt.z).clone() : null;
      this.hold(o.h, m, GUNS.pistol, aim, o);
    }
    for (const n of this.people.all) if (n.kind === 'police' && n.gunOut && !this.copGuns.has(n)) this.copGun(n);
  }
  // an officer fires at you (they miss a lot, more when you run, are far away or hide)
  copShoot(o, ctx) {
    const P = ctx.car || ctx.player;
    const m = this.copGun(o);
    const ty = ctx.car ? ctx.car.y + 0.9 : ctx.player.y + 1.25;
    let mz;
    if (m.visible) mz = local(_a, m.position, m.quaternion, GUNS.pistol.muzzle).clone();
    else mz = V(o.x + Math.sin(o.dir) * 0.5, o.y + 1.35, o.z + Math.cos(o.dir) * 0.5);
    const dist = Math.hypot(P.x - mz.x, P.z - mz.z);
    const sp = ctx.car ? Math.abs(ctx.car.v) : Math.hypot(ctx.player.vx, ctx.player.vz);
    const pHit = clamp(0.6 - dist * 0.011 - sp * 0.04, 0.1, 0.62);
    const hit = Math.random() < pHit;
    const miss = hit ? 0.12 : 0.7 + Math.random() * 0.9;
    const a = Math.random() * Math.PI * 2;
    const tx = P.x + Math.cos(a) * miss, tz = P.z + Math.sin(a) * miss, tyy = ty + (hit ? (Math.random() - 0.5) * 0.3 : (Math.random() - 0.2) * 0.8);
    const d = V(tx - mz.x, tyy - mz.y, tz - mz.z);
    const len = d.length();
    d.divideScalar(len);
    const res = this.cast(mz, d, hit ? len + 0.5 : len + 30, ctx.car || null, !hit);
    const blocked = res.kind && res.t < len - 0.6 && res.kind !== 'person';
    const end = hit && !blocked ? len : res.t;
    this.fx.shot(mz.x, mz.y, mz.z, mz.x + d.x * end, mz.y + d.y * end, mz.z + d.z * end);
    this.fx.muzzle(mz.x, mz.y, mz.z, d.x, d.y, d.z, 1);
    if (this.sound) this.sound.gun('pistol', Math.hypot(o.x - ctx.camera.position.x, o.z - ctx.camera.position.z));
    if (hit && !blocked) {
      if (ctx.car) {
        this.hurtRide(ctx.car, 4);
        this.fx.impact(mz.x + d.x * end, mz.y + d.y * end, mz.z + d.z * end, -d.x, 0, -d.z, 'car');
        if (this.onPlayerHit) this.onPlayerHit(2, o);
      } else if (this.onPlayerHit) this.onPlayerHit(7 + Math.random() * 3, o);
    } else if (res.kind) {
      this.fx.impact(mz.x + d.x * end, mz.y + d.y * end, mz.z + d.z * end, res.nx, res.ny, res.nz, res.kind === 'person' ? 'ground' : impactKind(res));
      if (res.kind === 'car') this.cars.damage(res.obj, 3);
      else if (res.kind === 'plane') this.planes.damage(res.obj, 3);
      else if (res.kind === 'prop') this.props.hit(res.obj, d.x, d.z, 20, mz.x + d.x * end, mz.y + d.y * end, mz.z + d.z * end);
    }
  }

  // the sharpshooter in the police helicopter (seven stars and more)
  heliShoot(H, ctx) {
    const P = ctx.car || ctx.player;
    const side = Math.sin(this.time * 0.37) > 0 ? 1 : -1; // whichever door faces you
    const mz = V(H.x + Math.cos(H.h) * 1.25 * side, H.y - 0.7, H.z - Math.sin(H.h) * 1.25 * side);
    const ty = ctx.car ? ctx.car.y + 0.9 : ctx.player.y + 1.2;
    const sp = ctx.car ? Math.abs(ctx.car.v) : Math.hypot(ctx.player.vx, ctx.player.vz);
    const hit = Math.random() < clamp(0.4 - sp * 0.025, 0.12, 0.4);
    const miss = hit ? 0.1 : 0.8 + Math.random() * 1.6;
    const a = Math.random() * Math.PI * 2;
    const d = V(P.x + Math.cos(a) * miss - mz.x, ty - mz.y, P.z + Math.sin(a) * miss - mz.z);
    const len = d.length();
    d.divideScalar(len);
    // (the ray starts clear of the helicopter itself)
    const res = this.cast(mz.clone().addScaledVector(d, 2.6), d, len + 40, ctx.car || null, !hit);
    res.t += 2.6;
    const blocked = res.kind && res.t < len - 0.6 && res.kind !== 'person';
    const end = hit && !blocked ? len : res.t;
    this.fx.shot(mz.x, mz.y, mz.z, mz.x + d.x * end, mz.y + d.y * end, mz.z + d.z * end);
    this.fx.muzzle(mz.x, mz.y, mz.z, d.x, d.y, d.z, 1.3);
    if (this.sound) this.sound.gun('rifle', Math.hypot(H.x - ctx.camera.position.x, H.z - ctx.camera.position.z, H.y - ctx.camera.position.y));
    if (hit && !blocked) {
      if (ctx.car) {
        this.hurtRide(ctx.car, 5);
        this.fx.impact(mz.x + d.x * end, mz.y + d.y * end, mz.z + d.z * end, -d.x, -d.y, -d.z, 'car');
        if (this.onPlayerHit) this.onPlayerHit(2);
      } else if (this.onPlayerHit) this.onPlayerHit(9 + Math.random() * 4);
    } else if (res.kind) {
      this.fx.impact(mz.x + d.x * end, mz.y + d.y * end, mz.z + d.z * end, res.nx, res.ny, res.nz, res.kind === 'person' ? 'ground' : impactKind(res));
      if (res.kind === 'car') this.cars.damage(res.obj, 3);
      else if (res.kind === 'plane') this.planes.damage(res.obj, 3);
      else if (res.kind === 'prop') this.props.hit(res.obj, d.x, d.z, 20, mz.x + d.x * end, mz.y + d.y * end, mz.z + d.z * end);
    }
  }

  // ------------------------------------------------------------------ boom
  explode(car, ctx) {
    const x = car.x, y = car.y, z = car.z;
    this.fx.explosion(x, y, z, car.m.L > 5 ? 1.15 : 1);
    const dl = Math.hypot(x - ctx.camera.position.x, z - ctx.camera.position.z);
    if (this.sound) this.sound.boom(dl);
    if (ctx.rig) ctx.rig.shake = Math.max(ctx.rig.shake, clamp(1.7 - dl / 45, 0, 1.5));
    for (const n of this.people.near(x, z, 12)) {
      if (n.state === 'off' || n.state === 'ko') continue;
      const d = Math.hypot(n.x - x, n.z - z) || 0.1;
      if (d < 5.5) {
        this.people.hurt(n, 200, (n.x - x) / d, (n.z - z) / d);
        if (this.onKO) this.onKO(n);
      } else this.people.knockDown(n, (n.x - x) / d, (n.z - z) / d);
    }
    this.people.panic(x, z, 50, null);
    for (const o of this.cars.cars) {
      if (o === car || o.hidden || o.state === 'wreck') continue;
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < 9) this.cars.damage(o, 75 * (1 - d / 9) + 10);
    }
    if (this.planes)
      for (const o of this.planes.list) {
        if (o === car || o.state === 'off' || !o.root.visible) continue;
        const d = Math.hypot(o.x - x, o.z - z, o.mid - y);
        if (d < 12 + o.spec.L * 0.3) this.planes.damage(o, 60 * (1 - d / (12 + o.spec.L * 0.3)) + 20);
      }
    // the blast knocks over lamps, signals and bins
    if (this.props) this.props.blast(x, y, z, 11);
    if (this.onExplode) this.onExplode(car, x, z);
  }
}
