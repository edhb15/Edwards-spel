// The students: kids who hang out in the schoolyard, the halls, the canteen and the changing rooms.
// They see the way the staff do: a kid who has noticed you cannot be scared. Scare one and they hold
// a grudge – they may come after you (for 15 seconds at most) and might tell a teacher where you are.
// Walk into the girls' changing room and the girls in there scream and chase you out.
import * as THREE from '../lib/three.min.js';
import { makeCharacter, animate } from './characters.js';
import { findPath, isWalkable, isReachable, randomNear, lineClear } from './nav.js';
import { moveCircle, fall } from './collide.js';
import { world, roomAt, isOutdoor, levelOfY, losClear } from './world.js';
import { LEVEL_H as H, YARD, ENTRANCES } from './map.js';
import { makeSprite, setSpriteText, staff, iconTexture } from './staff.js';
import { rng } from './geo.js';

export const GIRLS_ROOM = 'v0-girls';
const CHASE_SPEED = 4.3; // the player runs 5.2 and sneaks 2.2
export const CHASE_TIME = 15; // a student gives up a chase after 15 seconds
export const TELL_CHANCE = 0.1; // … and then tells a teacher where you are, one time in ten
const SEE_RANGE = 13; // students see a little less far than the staff (17) …
const SNEAK_RANGE = 8; // … also when you sneak (10)
const AWARE_TIME = 1.5; // seen you this long: you cannot scare them any more (same as the staff)
const BUSY = new Set(['phone', 'read', 'stretch']);
const SCARE_POSES = ['jump', 'spin', 'flail', 'shiver', 'cover', 'fall'];
const POSE_TIME = { jump: 1.3, spin: 1.4, flail: 1.6, shiver: 1.6, cover: 1.5, fall: 2.2 };

const LINES = {
  hello: ['Hej!', 'Tjena!', 'Ska vi spela fotboll sen?', 'Har du sett Frost?', 'Är det rast snart?', 'Snygg keps!', 'Har du gjort läxan?', 'Vad gör du här?'],
  scared: ['AAAH!', 'MAMMA!', 'Iiih!', 'Sluta!', 'Du skrämde mig!', 'Inte roligt!', 'Hjälp!', 'Jag säger till fröken!'],
  intrude: ['IIIIH! UT!', 'FEL OMKLÄDNINGSRUM!', 'Killar får inte vara här!', 'UT HÄRIFRÅN!', 'Vi säger till fröken!!', 'Kan du inte läsa skylten?!'],
  chase: ['Stanna!', 'Vi tar dig!', 'Ut med dig!', 'Spring inte!', 'Du ska få!'],
  giveUp: ['Och stanna ute!', 'Hmpf!', 'Kom inte tillbaka!', 'Typiskt killar …'],
  thrown: ['Och stanna ute!', 'Ut med dig!', 'Läs skylten nästa gång!'],
  boys: ['Tjena!', 'Har du gympa nu?', 'Glömde du gympapåsen?', 'Kvist är på hugget idag …'],
  revenge: ['Nu ska du få!', 'Kom hit!', 'Vänta bara!', 'Du skrämde mig!', 'Stanna där!'],
  spotted: ['Där är du ju!', 'Det var DU!', 'Hallå! Du där!', 'Jag känner igen dig!'],
  wary: ['Hmm …?', 'Är det …?', 'Va?'],
  grudgeChase: ['Stanna!', 'Spring inte!', 'Jag tar dig!', 'Kom tillbaka!'],
  grudgeGiveUp: ['Pust … jag orkar inte!', 'Nästa gång!', 'Vänta du bara …', 'Hmpf!', 'Du kommer inte undan nästa gång!'],
  shove: ['Där fick du!', 'Nu är vi kvitt!', 'Skräm mig inte igen!', 'Ha! Tänk på det nästa gång!'],
  aware: ['Jag ser dig!', 'Försök inte!', 'Nej nej, inte igen!', 'Jag ser vad du gör!'],
};

const GIRL_NAMES = ['Alva', 'Elsa', 'Maja', 'Saga', 'Wilma', 'Ella', 'Ebba', 'Alice', 'Vera', 'Selma', 'Nora', 'Freja', 'Signe', 'Agnes', 'Lilly', 'Stella'];
const BOY_NAMES = ['Liam', 'Hugo', 'Elias', 'Noah', 'Oscar', 'William', 'Lucas', 'Adam', 'Vincent', 'Leo', 'Ludvig', 'Nils', 'Theo', 'Melvin', 'Sixten', 'Malte'];

const SKINS = ['#f3c9a4', '#efc3a0', '#f6d5b8', '#e0ac83', '#c68863', '#a0694a', '#7a4a30', '#5c3a24'];
const HAIRS = ['#2b1a10', '#5d3a1a', '#8b5a2b', '#c9a227', '#e3c16f', '#1f130d', '#a0522d', '#d35400', '#f1d18a'];
const TOPS = ['#e74c3c', '#3498db', '#2ecc71', '#9b59b6', '#f1c40f', '#1abc9c', '#e67e22', '#ecf0f1', '#34495e', '#ff6f91', '#6c5ce7', '#00b894', '#fd79a8', '#0984e3'];
const BOTTOMS = ['#2f4f6f', '#34495e', '#2c3e50', '#7f8c8d', '#5d4037', '#1b2631', '#4a69bd', '#6d214f'];
const SHOES = ['#ecf0f1', '#2d3436', '#e74c3c', '#0984e3', '#fdcb6e', '#ffffff'];
const EYES = ['#4a7fb5', '#3e2723', '#3f6b3a', '#5d6d7e', '#6d4c41'];

// Where the students are and what they do there. act: what they do when they stand still.
const GROUPS = [
  { zone: 'pitch', n: 6, play: true },
  { zone: 'court', n: 3, play: true },
  { zone: 'yard', n: 5, acts: ['idle', 'phone', 'look', 'idle', 'read'] },
  { zone: 'hall0', n: 2, acts: ['idle', 'phone', 'read'] },
  { zone: 'hall1', n: 2, acts: ['idle', 'phone', 'read', 'look'] },
  { zone: 'hall2', n: 2, acts: ['idle', 'phone', 'read'] },
  { zone: 'hall3', n: 2, acts: ['idle', 'phone', 'look'] },
  { zone: 'matsal', n: 2, acts: ['idle', 'phone'] },
  { zone: 'girls', n: 4, girls: true, acts: ['idle', 'look', 'phone', 'idle', 'stretch'] },
  { zone: 'boys', n: 2, boys: true, acts: ['idle', 'look', 'stretch'] },
];

export const students = [];
const spots = {}; // zone -> [{ x, z, L }]
let hooks = {};
let searches = 0;
let helloT = 0;
let tellCD = 0; // a group of students who give up together only get one chance to tell
const rand = Math.random;
const pick = (a) => a[Math.floor(rand() * a.length)];

// ---------------------------------------------------------------------------- zones
function inPitch(x, z) {
  const p = YARD.pitch;
  return x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1;
}
export function inCourt(x, z) {
  const c = YARD.courtArea;
  return x > c[0] && x < c[2] && z > c[1] && z < c[3];
}
function hallTest(L) {
  return (x, z) => !isOutdoor(L, x, z) && !roomAt(L, x, z);
}
function roomTest(L, id) {
  return (x, z) => {
    const r = roomAt(L, x, z);
    return !!r && r.id === id;
  };
}
const ZONES = {
  pitch: { L: 0, rects: () => [[YARD.pitch.x0 + 1, YARD.pitch.z0 + 1, YARD.pitch.x1 - 1, YARD.pitch.z1 - 1]], test: (x, z) => isOutdoor(0, x, z) > 0 },
  court: { L: 0, rects: () => [[YARD.courtArea[0] + 1, YARD.courtArea[1] + 1.2, YARD.courtArea[2] - 1, YARD.courtArea[3] - 0.6]], test: (x, z) => isOutdoor(0, x, z) > 0 },
  yard: { L: 0, rects: () => [[YARD.rect[0] + 1, YARD.rect[1] + 1, YARD.rect[2] - 1, YARD.rect[3] - 1.2]], test: (x, z) => isOutdoor(0, x, z) > 0 && !inPitch(x + 0.5, z + 0.5) && !inPitch(x - 0.5, z - 0.5) && !inCourt(x + 0.5, z + 0.5) && !inCourt(x - 0.5, z - 0.5) },
  hall0: { L: 0, rects: () => [[0, 0, 30, 52]], test: hallTest(0) },
  hall1: { L: 1, rects: () => [[0, 0, 60, 50]], test: hallTest(1) },
  hall2: { L: 2, rects: () => [[0, 0, 60, 37]], test: hallTest(2) },
  hall3: { L: 3, rects: () => [[0, 0, 60, 37]], test: hallTest(3) },
  matsal: { L: 1, rects: () => roomRects('v1-matsal'), test: roomTest(1, 'v1-matsal') },
  girls: { L: 0, rects: () => roomRects(GIRLS_ROOM), test: roomTest(0, GIRLS_ROOM) },
  boys: { L: 0, rects: () => roomRects('v0-boys'), test: roomTest(0, 'v0-boys') },
};
function roomRects(id) {
  const r = world.rooms.find((q) => q.id === id);
  return r ? r.rects : [];
}

// Free spots in each zone: walkable with a little room around them, reachable, not in a doorway.
function findSpots(zone, r) {
  const Z = ZONES[zone];
  const rects = Z.rects();
  const out = [];
  if (!rects.length) return out;
  const area = rects.reduce((a, q) => a + (q[2] - q[0]) * (q[3] - q[1]), 0);
  for (let tries = 0; tries < 900 && out.length < 28; tries++) {
    // pick a rectangle by its size, then a point in it
    let t = r() * area;
    let q = rects[0];
    for (const rc of rects) {
      t -= (rc[2] - rc[0]) * (rc[3] - rc[1]);
      if (t <= 0) {
        q = rc;
        break;
      }
    }
    const x = q[0] + 0.6 + r() * (q[2] - q[0] - 1.2);
    const z = q[1] + 0.6 + r() * (q[3] - q[1] - 1.2);
    if (!Z.test(x, z) || !isReachable(Z.L, x, z)) continue;
    let open = true;
    for (const [dx, dz] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) if (!isWalkable(Z.L, x + dx, z + dz) || !Z.test(x + dx, z + dz)) open = false;
    if (!open) continue;
    if (nearDoor(Z.L, x, z)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 1.6)) continue;
    out.push({ x, z, L: Z.L });
  }
  return out;
}
function nearDoor(L, x, z) {
  for (const e of ENTRANCES) if (e.level === L && Math.abs(x - e.x) < e.w / 2 + 1.5 && Math.abs(z - e.z) < 3.2) return true;
  for (const d of world.doors) {
    if (d.L !== L) continue;
    const dx = d.axis === 'x' ? d.line : d.c;
    const dz = d.axis === 'x' ? d.c : d.line;
    if (Math.abs(x - dx) < 1.6 + d.w / 2 && Math.abs(z - dz) < 1.6 + d.w / 2) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------- looks
function kidLook(r, girl) {
  const p = (a) => a[Math.floor(r() * a.length)];
  const top = p(TOPS);
  const look = {
    height: 1.28 + r() * 0.24,
    width: 0.9 + r() * 0.14,
    skin: p(SKINS),
    hair: p(HAIRS),
    hairStyle: girl ? p(['long', 'long', 'bun', 'curly', 'side']) : p(['short', 'side', 'curly', 'buzz', 'spiky', 'short']),
    top,
    sleeve: r() < 0.25 ? p(TOPS) : top,
    bottom: p(BOTTOMS),
    shoes: p(SHOES),
    eye: p(EYES),
  };
  if (girl && r() < 0.35) look.skirt = p(['#8e44ad', '#c0392b', '#2c3e50', '#16a085', '#e84393']);
  if (r() < 0.3) look.backpack = p(TOPS);
  if (r() < 0.14) look.glasses = p(['#222222', '#8e44ad', '#c0392b']);
  if (!girl && r() < 0.22) {
    look.cap = p(TOPS);
    look.capBack = r() < 0.5;
  }
  if (r() < 0.12) look.stripes = '#ffffff';
  return look;
}

// ---------------------------------------------------------------------------- setup
export function initStudents(scene, h) {
  hooks = h || {};
  const r = rng(2024);
  for (const z of Object.keys(ZONES)) spots[z] = findSpots(z, r);
  const girlNames = [...GIRL_NAMES];
  const boyNames = [...BOY_NAMES];
  const takeName = (list) => list.splice(Math.floor(r() * list.length), 1)[0] || 'Kim';
  for (const g of GROUPS) {
    if (!spots[g.zone].length) {
      console.warn('no spots for students in', g.zone);
      continue;
    }
    for (let i = 0; i < g.n; i++) {
      const girl = g.girls ? true : g.boys ? false : r() < 0.5;
      const ch = makeCharacter(kidLook(r, girl));
      ch.root.visible = false;
      scene.add(ch.root);
      students.push({
        ch, girl, name: takeName(girl ? girlNames : boyNames), home: g.zone, zone: g.zone, play: !!g.play, acts: g.acts || ['idle'],
        x: 0, y: 0, z: 0, vy: 0, yaw: 0, speed: 0, walk: 1.15 + r() * 0.4, wasOnGround: true,
        bubble: null, bubbleT: 0, visible: false,
      });
    }
  }
  resetStudents();
}

export function resetStudents() {
  const used = new Set();
  for (const s of students) {
    const list = spots[s.home];
    let sp = null;
    for (let t = 0; t < 10 && (!sp || used.has(sp)); t++) sp = pick(list);
    used.add(sp);
    s.zone = s.home;
    s.x = sp.x;
    s.z = sp.z;
    s.y = sp.L * H;
    s.vy = 0;
    s.yaw = rand() * Math.PI * 2;
    s.spot = sp;
    setState(s, 'idle');
    s.idleT = 2 + rand() * 8;
    s.act = pick(s.acts);
    s.scareCD = 0;
    s.helloT = 0;
    s.chaseT = 0;
    s.chaseKind = null;
    s.grudge = false;
    s.susp = 0;
    s.seesT = 0;
    s.sees = false;
    s.iconT = 0;
    if (s.icon) s.icon.visible = false;
    if (s.bubble) s.bubble.visible = false;
    s.bubbleT = 0;
  }
  tellCD = 0;
}

export function studentLevel(s) {
  return levelOfY(s.y + 0.1);
}

function setState(s, st) {
  s.state = st;
  s.stateT = 0;
  s.path = null;
  s.pathI = 0;
  s.pathPending = false;
  s.repathT = 0;
  s.stuckT = 0;
  s.progress = 0;
}

export function sayStudent(s, text, dur) {
  if (!s.bubble) {
    s.bubble = makeSprite(1.7, 0.42);
    s.ch.root.parent.add(s.bubble);
  }
  setSpriteText(s.bubble, text, { size: text.length > 20 ? 30 : 38 });
  s.bubble.visible = s.ch.root.visible;
  s.bubbleT = dur || 2.2;
}

// "?" when a kid starts to recognise you, "!" when they come after you (like the staff).
function showIcon(s, ch, color, dur) {
  if (!s.icon) {
    s.icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(ch, color), depthTest: false, transparent: true }));
    s.icon.scale.set(0.36, 0.36, 1);
    s.icon.renderOrder = 11;
    s.ch.root.parent.add(s.icon);
  }
  s.icon.material.map = iconTexture(ch, color);
  s.icon.visible = s.ch.root.visible;
  s.iconT = dur;
}

// ---------------------------------------------------------------------------- seeing
// The same rules as the staff: in front of them, in range, nothing in the way. Kids who are busy
// with their phone or a book only notice you close by.
function canSeePlayer(s, p, L, pL, dist) {
  if (p.hidden || pL !== L || Math.abs(p.y - s.y) > 1.9) return false;
  if (dist > (p.sneaking ? SNEAK_RANGE : SEE_RANGE)) return false;
  if (dist > 1.2) {
    const cos = (-Math.sin(s.yaw) * (p.x - s.x) - Math.cos(s.yaw) * (p.z - s.z)) / dist;
    const fov = s.state === 'chase' || s.state === 'shock' ? 0.2 : 0.42; // ~157° / ~130°
    if (cos < fov) return false;
    if (studentBusy(s) && dist > 5) return false;
  }
  return losClear(L, s.x, s.z, p.x, p.z);
}
export function studentBusy(s) {
  return s.state === 'idle' && BUSY.has(s.pose);
}
// Has this kid noticed you (and cannot be scared)?
export function studentAware(s) {
  return s.seesT > AWARE_TIME || s.susp >= 0.6;
}

// ---------------------------------------------------------------------------- moving
// A few path searches per frame are shared by all students (the staff have their own).
function goPath(s, L, x, z) {
  s.target = { L, x, z };
  if (searches >= 2) {
    s.pathPending = true;
    return true;
  }
  searches++;
  s.pathPending = false;
  s.path = findPath(studentLevel(s), s.x, s.z, L, x, z, 6000);
  s.pathI = 1;
  return !!s.path;
}

function followPath(s, dt, speed) {
  if (s.pathPending) return false;
  if (!s.path || s.pathI >= s.path.length) return true;
  const p = s.path[s.pathI];
  const dx = p.x - s.x;
  const dz = p.z - s.z;
  const d = Math.hypot(dx, dz);
  const onStair = !!p.stair;
  if (d < (onStair ? 0.25 : 0.4)) {
    s.pathI++;
    return s.pathI >= s.path.length;
  }
  const step = Math.min(d, speed * dt);
  const prev = s.path[s.pathI - 1];
  moveBy(s, (dx / d) * step, (dz / d) * step, dt, onStair || (prev && prev.stair));
  return false;
}

function moveBy(s, mx, mz, dt, noCollide) {
  const ox = s.x;
  const oz = s.z;
  // nobody sees students far away, so they skip the (slower) collision test there
  if (noCollide || !s.visible) {
    s.x += mx;
    s.z += mz;
  } else moveCircle(s, mx, mz, 0.24, 1.4, false);
  const moved = Math.hypot(s.x - ox, s.z - oz);
  if (dt > 0) s.speed = moved / dt;
  if (moved > 0.001) faceTo(s, Math.atan2(-(s.x - ox), -(s.z - oz)), dt, 10);
  s.progress += moved;
}

function faceTo(s, yaw, dt, rate) {
  let d = yaw - s.yaw;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  s.yaw += d * Math.min(1, dt * rate);
}

function stuck(s, dt) {
  s.stuckT += dt;
  if (s.stuckT < 3) return false;
  const bad = s.progress < 0.4 && s.path && s.pathI < s.path.length;
  s.stuckT = 0;
  s.progress = 0;
  if (bad && !isWalkable(studentLevel(s), s.x, s.z)) {
    const q = randomNear(studentLevel(s), s.x, s.z, 1.2);
    if (q) {
      s.x = q.x;
      s.z = q.z;
    }
  }
  return bad;
}

// A new place to stand in the student's zone (not where somebody else stands).
function nextSpot(s) {
  const list = spots[s.zone] && spots[s.zone].length ? spots[s.zone] : spots[s.home];
  let best = null;
  for (let t = 0; t < 8; t++) {
    const sp = pick(list);
    if (sp === s.spot) continue;
    if (students.some((o) => o !== s && o.spot === sp)) continue;
    // stay fairly close, unless it is time for a longer walk
    const d = Math.hypot(sp.x - s.x, sp.z - s.z);
    if (!best || (d < 16 && rand() < 0.7)) best = sp;
  }
  return best || pick(list);
}

function walkTo(s, sp) {
  setState(s, 'walk');
  s.spot = sp;
  if (!goPath(s, sp.L, sp.x, sp.z)) {
    setState(s, 'idle');
    s.idleT = 2 + rand() * 3;
  }
}

// ---------------------------------------------------------------------------- update
// p: the player. grace: nobody may catch the player right now.
export function updateStudents(dt, p, now, grace) {
  searches = 0;
  if (helloT > 0) helloT -= dt;
  if (tellCD > 0) tellCD -= dt;
  const pL = levelOfY(p.y + 0.1);
  for (const s of students) if (s.state !== 'match') updateOne(s, dt, p, pL, grace);
  // keep people from walking inside each other (students give way to staff and the player)
  for (let i = 0; i < students.length; i++) {
    const a = students[i];
    if (!a.visible || a.state === 'match') continue;
    for (let j = i + 1; j < students.length; j++) {
      const b = students[j];
      if (b.state === 'match') continue;
      const k = overlap(a, b, 0.55);
      if (k) {
        nudge(a, -k.x * 0.5, -k.z * 0.5);
        nudge(b, k.x * 0.5, k.z * 0.5);
      }
    }
    for (const o of staff) {
      const k = overlap(a, o, 0.6);
      if (k) nudge(a, -k.x, -k.z);
    }
    if (!p.hidden) {
      const k = overlap(a, p, 0.62);
      if (k) nudge(a, -k.x, -k.z);
    }
  }
}

// How far a and b are inside each other (as a vector from a towards b), or null.
function overlap(a, b, min) {
  if (Math.abs(a.y - b.y) > 1) return null;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  if (d >= min || d < 0.001) return null;
  return { x: (dx / d) * (min - d), z: (dz / d) * (min - d) };
}
function nudge(s, dx, dz) {
  if (isWalkable(studentLevel(s), s.x + dx, s.z + dz)) {
    s.x += dx;
    s.z += dz;
  }
}

function updateOne(s, dt, p, pL, grace) {
  if (s.pathPending && searches < 2) goPath(s, s.target.L, s.target.x, s.target.z);
  s.stateT += dt;
  s.speed = 0;
  if (s.scareCD > 0) s.scareCD -= dt;
  if (s.helloT > 0) s.helloT -= dt;
  const L = studentLevel(s);
  const dist = Math.hypot(p.x - s.x, p.z - s.z);
  const sameLevel = pL === L && Math.abs(p.y - s.y) < 1.2;
  const sees = canSeePlayer(s, p, L, pL, dist);
  s.seesT = sees ? s.seesT + dt : 0;
  s.sees = sees;
  if (s.iconT > 0) s.iconT -= dt;

  switch (s.state) {
    case 'idle': {
      s.pose = s.play ? 'idle' : s.act;
      if (s.faceYaw !== undefined) faceTo(s, s.faceYaw, dt, 4);
      s.idleT -= dt;
      if (s.idleT <= 0) {
        if (s.play || rand() < 0.6 || s.zone !== s.home) walkTo(s, nextSpot(s));
        else {
          s.act = pick(s.acts);
          s.idleT = 4 + rand() * 8;
        }
      }
      // say hi when the player comes by
      if (sameLevel && dist < 3 && !p.hidden && s.helloT <= 0 && helloT <= 0 && rand() < dt * 0.8) {
        sayStudent(s, pick(s.home === 'boys' ? LINES.boys : LINES.hello), 2.2);
        s.helloT = 30;
        helloT = 5;
      }
      break;
    }
    case 'walk': {
      s.pose = 'idle';
      const speed = s.play ? 2.6 + (s.walk - 1.15) * 2 : s.walk;
      const done = followPath(s, dt, speed);
      if (done) {
        setState(s, 'idle');
        s.idleT = s.play ? 0.3 + rand() * 1.6 : 5 + rand() * 12;
        s.act = pick(s.acts);
        // turn towards a friend who stands close by, otherwise anywhere
        const friend = students.find((o) => o !== s && o.state === 'idle' && Math.abs(o.y - s.y) < 1 && Math.hypot(o.x - s.x, o.z - s.z) < 3);
        s.faceYaw = friend ? Math.atan2(-(friend.x - s.x), -(friend.z - s.z)) : s.yaw;
      } else if (stuck(s, dt)) walkTo(s, nextSpot(s));
      break;
    }
    case 'scared': {
      s.pose = s.scarePose;
      if (s.stateT > s.scareDur) {
        s.ch.setMood(0);
        // half of them come after you – if they can still see you
        if (s.grudge && !grace && !p.hidden && sameLevel && dist < SEE_RANGE && losClear(L, s.x, s.z, p.x, p.z) && rand() < 0.5) {
          startChase(s, p, 'grudge');
          break;
        }
        // run a few steps away from the one who scared them, then carry on
        const away = s.scaredBy ? { x: s.x + (s.x - s.scaredBy.x) * 3, z: s.z + (s.z - s.scaredBy.z) * 3 } : null;
        const q = away && isWalkable(L, away.x, away.z) && ZONES[s.zone].test(away.x, away.z) ? { L, x: away.x, z: away.z } : nextSpot(s);
        setState(s, 'flee');
        goPath(s, q.L, q.x, q.z);
      }
      break;
    }
    case 'flee': {
      s.pose = 'idle';
      const done = followPath(s, dt, 3.6);
      if (done || s.stateT > 3 || stuck(s, dt)) {
        setState(s, 'idle');
        s.idleT = 2 + rand() * 4;
        s.act = 'idle';
        s.faceYaw = s.yaw;
      }
      break;
    }
    case 'shock': {
      // the first second after a boy walks in: scream (he gets a moment to turn around), then run at him
      s.pose = s.shockPose;
      faceTo(s, Math.atan2(-(p.x - s.x), -(p.z - s.z)), dt, 6);
      if (s.stateT > 1.1) {
        setState(s, 'chase');
        s.lostT = 0;
      }
      break;
    }
    case 'chase': {
      s.pose = 'idle';
      s.chaseT += dt;
      // a chaser looks everywhere, not only ahead
      const seesNow = sameLevel && !p.hidden && dist < 22 && losClear(L, s.x, s.z, p.x, p.z);
      if (seesNow) {
        s.lostT = 0;
        s.lastSeen = { x: p.x, z: p.z, L: pL };
      } else s.lostT += dt;
      const girls = s.chaseKind === 'girls';
      const far = girls && !ZONES[s.home].test(p.x, p.z) && distToRoom(s.home, p.x, p.z) > 16;
      if ((girls && pL !== 0) || p.hidden || s.chaseT > CHASE_TIME || s.lostT > 3 || far) {
        chaseOver(s, girls ? LINES.giveUp : LINES.grudgeGiveUp, p);
        break;
      }
      if (sameLevel && dist < 0.9 && !grace) {
        if (girls) {
          if (hooks.onThrowOut) hooks.onThrowOut(s);
        } else if (hooks.onShove) hooks.onShove(s);
        break;
      }
      if (seesNow && dist < 7 && lineClear(L, s.x, s.z, p.x, p.z)) {
        const step = Math.min(dist, CHASE_SPEED * dt);
        moveBy(s, ((p.x - s.x) / dist) * step, ((p.z - s.z) / dist) * step, dt, false);
        s.path = null;
      } else {
        s.repathT -= dt;
        const t = s.lastSeen || { x: p.x, z: p.z, L: pL };
        if (!s.path || s.repathT <= 0) {
          goPath(s, t.L === undefined ? L : t.L, t.x, t.z);
          s.repathT = 0.5;
        }
        if (s.path) followPath(s, dt, CHASE_SPEED);
      }
      if (s.chaseT % 4 < dt && s.chaseT > 1 && rand() < 0.6) sayStudent(s, pick(girls ? LINES.chase : LINES.grudgeChase), 1.6);
      break;
    }
    case 'return': {
      s.pose = 'idle';
      if (!s.path && !s.pathPending) goPath(s, s.spot.L, s.spot.x, s.spot.z);
      const done = followPath(s, dt, s.walk * 1.4);
      if (done || stuck(s, dt)) {
        setState(s, 'idle');
        s.idleT = 3 + rand() * 5;
        s.act = 'idle';
        s.faceYaw = s.yaw;
      }
      break;
    }
    default:
      setState(s, 'idle');
  }
  // a kid you scared remembers you: seeing you again, they work out it is you (as the staff do)
  const calm = s.state === 'idle' || s.state === 'walk' || s.state === 'flee' || s.state === 'return';
  if (s.grudge && calm && sees && !grace) {
    const range = p.sneaking ? SNEAK_RANGE : SEE_RANGE;
    const running = !p.sneaking && p.speed > 3;
    let rate = (running ? 1.7 : p.sneaking ? 0.45 : 1.0) * (1.25 - dist / range) * 1.6;
    if (dist < 4) rate *= 2.5;
    const before = s.susp;
    s.susp += Math.max(0.05, rate) * dt;
    if (s.susp > 0.25 && s.iconT <= 0) showIcon(s, '?', '#f4a261', 1.2);
    if (before <= 0.25 && s.susp > 0.25 && rand() < 0.5) sayStudent(s, pick(LINES.wary), 1.4);
    if (s.susp >= 1) startChase(s, p, 'grudge', LINES.spotted);
  } else if (!sees && s.state !== 'chase') s.susp = Math.max(0, s.susp - dt * 0.2);
  fall(s, dt, 19);
}

function startChase(s, p, kind, lines) {
  setState(s, 'chase');
  s.chaseKind = kind;
  s.chaseT = 0;
  s.lostT = 0;
  s.susp = 1;
  s.lastSeen = { x: p.x, z: p.z, L: levelOfY(p.y + 0.1) };
  s.ch.setMood(2);
  showIcon(s, '!', '#e63946', 1.8);
  sayStudent(s, pick(lines || LINES.revenge), 1.8);
  if (hooks.onStudentChase) hooks.onStudentChase(s);
}

// A chase is over (the kid gave up or got you): back to what they were doing. The grudge is
// settled – and one time in ten they go and tell a teacher where you are.
function chaseOver(s, lines, p, noTell) {
  giveUp(s, lines);
  s.grudge = false;
  s.susp = 0;
  if (noTell || !p || tellCD > 0) return;
  tellCD = 4;
  if (rand() < TELL_CHANCE && hooks.onTell) hooks.onTell(s);
}

function distToRoom(zone, x, z) {
  let best = Infinity;
  for (const r of ZONES[zone].rects()) {
    const dx = Math.max(r[0] - x, 0, x - r[2]);
    const dz = Math.max(r[1] - z, 0, z - r[3]);
    best = Math.min(best, Math.hypot(dx, dz));
  }
  return best;
}

function giveUp(s, lines) {
  s.ch.setMood(0);
  if (rand() < 0.7) sayStudent(s, pick(lines || LINES.giveUp), 2);
  setState(s, 'return');
  s.zone = s.home;
  s.spot = nextSpot(s);
  s.chaseT = 0;
}

// ---------------------------------------------------------------------------- the wrong changing room
// The player walked into the girls' changing room: every girl in there who is not busy being
// scared screams and runs at them. Returns the students who noticed.
export function intrude(p) {
  const out = [];
  for (const s of students) {
    if (s.home !== 'girls' || s.state === 'scared' || s.state === 'chase' || s.state === 'shock') continue;
    if (studentLevel(s) !== 0 || (!ZONES.girls.test(s.x, s.z) && Math.hypot(s.x - p.x, s.z - p.z) > 6)) continue;
    setState(s, 'shock');
    s.chaseKind = 'girls';
    s.shockPose = pick(['cover', 'jump', 'flail']);
    s.chaseT = 0;
    s.lostT = 0;
    s.lastSeen = { x: p.x, z: p.z };
    s.ch.setMood(2);
    sayStudent(s, pick(LINES.intrude), 2.2);
    out.push(s);
  }
  return out;
}

export function chasingStudents() {
  return students.filter((s) => s.state === 'chase' || s.state === 'shock');
}

// Every chase ends at once: the player was thrown out (thrown) or shoved, or a teacher caught them
// (p is null then – nobody needs to tell anybody anything).
export function endStudentChase(thrown, p) {
  for (const s of students) if (s.state === 'chase' || s.state === 'shock') chaseOver(s, thrown ? LINES.thrown : s.chaseKind === 'girls' ? LINES.giveUp : LINES.shove, p, !p);
}

// One kid caught the player and gave them a shove: that kid is done; the others keep going.
export function shoveDone(s, p) {
  chaseOver(s, LINES.shove, p);
}

// The player changed clothes: kids chasing who did not see it lose track of them.
export function loseStudents(p) {
  for (const s of students) if (s.state === 'chase' && s.lostT > 0) chaseOver(s, s.chaseKind === 'girls' ? LINES.giveUp : LINES.grudgeGiveUp, p, true);
}

// Where you land when you are thrown out: in the corridor, outside the door nearest to (x, z).
export function changingRoomExit(x, z) {
  let best = null;
  let bd = Infinity;
  for (const d of world.doors) {
    if (d.room.id !== GIRLS_ROOM) continue;
    const out = -d.side;
    const q = d.axis === 'x' ? { x: d.line + out * 1.3, z: d.c, yaw: out > 0 ? -Math.PI / 2 : Math.PI / 2 } : { x: d.c, z: d.line + out * 1.3, yaw: out > 0 ? Math.PI : 0 };
    // only doors that lead to the corridor
    const r = roomAt(d.L, q.x, q.z);
    if (r) continue;
    const dd = Math.hypot(q.x - x, q.z - z);
    if (dd < bd) {
      bd = dd;
      best = q;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------- scaring students
export function canScareStudent(s) {
  return s.scareCD <= 0 && !['scared', 'shock'].includes(s.state);
}

// The students within reach of the player (same floor, nothing in between), nearest first.
export function studentsNear(p, range) {
  const pL = levelOfY(p.y + 0.1);
  const out = [];
  for (const s of students) {
    if (s.state === 'match' || studentLevel(s) !== pL || Math.abs(s.y - p.y) > 1.3) continue;
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    if (d > range || !losClear(pL, s.x, s.z, p.x, p.z)) continue;
    out.push({ s, d });
  }
  return out.sort((a, b) => a.d - b.d);
}

// "I see you!" – said by a kid you try to scare who has already noticed you (now and then).
export function studentNoticed(s) {
  if (s.bubbleT <= 0 && rand() < 0.7) sayStudent(s, pick(LINES.aware), 1.6);
}

export function scareStudent(s, p) {
  const chasing = s.state === 'chase';
  setState(s, 'scared');
  let pose = pick(SCARE_POSES);
  if (pose === s.lastScarePose) pose = pick(SCARE_POSES);
  s.lastScarePose = pose;
  s.scarePose = pose;
  s.scareDur = POSE_TIME[pose] || 1.5;
  s.pose = pose;
  s.scareCD = 25;
  s.grudge = true;
  s.susp = 0;
  s.seesT = 0;
  s.scaredBy = { x: p.x, z: p.z };
  s.ch.setMood(1);
  if (chasing) s.zone = s.home;
  if (s.icon) s.icon.visible = false;
  s.iconT = 0;
  sayStudent(s, pick(LINES.scared), 2);
  faceTo(s, Math.atan2(-(p.x - s.x), -(p.z - s.z)), 1, 1);
}

// ---------------------------------------------------------------------------- matches
// The matches (match.js) borrow students: while they play, the match moves and poses them.
export function claimStudent(s) {
  setState(s, 'match');
  s.susp = 0;
  s.iconT = 0;
  if (s.icon) s.icon.visible = false;
  s.pose = 'idle';
  s.poseRestart = true;
  s.vy = 0;
  s.bubbleT = 0;
  if (s.bubble) s.bubble.visible = false;
}
export function releaseStudent(s) {
  setState(s, 'idle');
  s.y = 0;
  s.vy = 0;
  s.speed = 0;
  s.zone = s.home;
  s.idleT = 1 + rand() * 3;
  s.act = pick(s.acts);
  s.pose = s.play ? 'idle' : s.act;
  s.poseRestart = true;
  s.ch.poseSide = 0;
  s.ch.setMood(0);
}
// Students outside on the ground floor who are free to play (not scared, not chasing anybody).
export function freeOutside() {
  return students.filter((s) => (s.state === 'idle' || s.state === 'walk') && studentLevel(s) === 0 && isOutdoor(0, s.x, s.z) > 0);
}

// ---------------------------------------------------------------------------- school events
// During the break and the fire drill the kids in the halls on the lower floors go outside.
export function studentsEvent(type) {
  for (const s of students) {
    if (['girls', 'pitch', 'court', 'yard', 'matsal'].includes(s.home)) continue;
    const out = (type === 'rast' && (s.home === 'hall0' || s.home === 'hall1' || s.home === 'boys')) || (type === 'brand' && ['hall0', 'hall1', 'boys'].includes(s.home));
    const zone = out ? 'yard' : s.home;
    if (zone === s.zone) continue;
    s.zone = zone;
    if (s.state === 'idle' || s.state === 'walk') walkTo(s, nextSpot(s));
  }
}

// ---------------------------------------------------------------------------- visuals
export function animateStudents(dt, camera) {
  for (const s of students) {
    const ch = s.ch;
    if (!ch.root.visible) {
      if (s.bubble) s.bubble.visible = false;
      if (s.icon) s.icon.visible = false;
      if (s.bubbleT > 0) s.bubbleT -= dt;
      continue;
    }
    ch.root.position.set(s.x, s.y, s.z);
    ch.root.rotation.y = s.yaw;
    const moving = s.speed > 0.2;
    // in a match the match decides the pose (kicks, shots …), also while running
    const pose = moving && s.state !== 'scared' && s.state !== 'shock' && s.state !== 'match' ? 'idle' : s.pose || 'idle';
    if (pose !== s.animPose || s.poseRestart) {
      s.animPose = pose;
      s.poseT = 0;
      s.poseRestart = false;
    }
    s.poseT = (s.poseT || 0) + dt;
    animate(ch, dt, { speed: s.speed, pose, t: s.poseT });
    if (s.state === 'chase') ch.setMood(2);
    // scale bubbles and icons a bit with distance so they stay readable
    const k = Math.max(1, Math.min(2.2, camera.position.distanceTo(ch.root.position) / 7));
    const talking = s.bubble && s.bubbleT > 0;
    if (s.bubble) {
      if (talking) {
        s.bubbleT -= dt;
        s.bubble.position.set(s.x, s.y + ch.H + 0.75, s.z);
        s.bubble.visible = s.bubbleT > 0;
        s.bubble.scale.set(1.7 * k, 0.42 * k, 1);
      } else s.bubble.visible = false;
    }
    // "!" for as long as they chase you (like the staff), "?" while they wonder
    if (s.state === 'chase' && s.iconT <= 0) showIcon(s, '!', '#e63946', 0.3);
    if (s.icon) {
      s.icon.visible = s.iconT > 0;
      s.icon.position.set(s.x, s.y + ch.H + (talking ? 0.75 + 0.42 * k : 0.45), s.z);
      s.icon.scale.set(0.36 * k, 0.36 * k, 1);
    }
  }
}

// Show only the students that can be seen (same rules as the staff) and are not too far away.
export function cullStudents(isVisible, camera) {
  for (const s of students) {
    const v = isVisible(studentLevel(s), s.x, s.z) && Math.hypot(s.x - camera.position.x, s.z - camera.position.z) < 48;
    s.visible = v;
    s.ch.root.visible = v;
    if (!v && s.bubble) s.bubble.visible = false;
    if (!v && s.icon) s.icon.visible = false;
  }
}

export function studentsForMap() {
  return students.map((s) => ({ x: s.x, z: s.z, L: studentLevel(s), color: s.state === 'chase' ? '#ff6fa8' : '#ffe08a', hunting: s.state === 'chase', r: 2.3 }));
}

void THREE;
