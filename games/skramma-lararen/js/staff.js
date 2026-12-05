// The school staff: two teachers, two vice principals and the head principal.
// Each has a daily routine (walk between "stations" and do things there) and hunts the
// player when they are part of the chase (decided by the wanted level).
import * as THREE from '../lib/three.min.js';
import { makeCharacter, animate, STAFF_LOOKS } from './characters.js';
import { findPath, isWalkable, randomNear, lineClear, canSearch, newFrame } from './nav.js';
import { moveCircle, fall } from './collide.js';
import { losClear, levelOfY, world } from './world.js';
import { props } from './props.js';
import { LEVEL_H as H } from './map.js';
import { textCanvas } from './textures.js';
import { DISGUISE_MULT } from './disguise.js';

export const DEFS = [
  {
    id: 'frost', name: 'Fröken Frost', short: 'Frost', role: 'teacher', tier: 0, walk: 1.45, chase: 4.25, voice: 1.35,
    levels: [2, 3], color: '#8e44ad', icon: '👩‍🏫', title: 'Lärare 1',
    personality: 'Sträng mattelärare. Ser allt bakom sina glasögon.',
    lines: {
      chase: ['Stanna genast!', 'Spring inte i korridoren!', 'Jag ser dig!', 'Det där var inte okej!'],
      scared: ['AAAH!', 'Herregud!', 'Mitt hjärta!', 'Hjälp!!', 'Usch, vad du skrämde mig!'],
      search: ['Vart tog du vägen?', 'Jag vet att du är här…', 'Kom fram nu!'],
      catch: ['Kvarsittning! Nu!', 'Det här blir ett samtal hem!', 'Fångad! Ett extra matteprov åt dig!'],
      hello: ['Hej hej!', 'Har du inte lektion nu?', 'Gå lugnt i korridoren!'],
      knock: ['Vad var det som lät?!', 'Vem välte den?!'],
    },
  },
  {
    id: 'kvist', name: 'Herr Kvist', short: 'Kvist', role: 'teacher', tier: 1, walk: 1.6, chase: 4.5, voice: 0.8,
    levels: [0, 1], color: '#1e88e5', icon: '🧑‍🏫', title: 'Lärare 2',
    personality: 'Idrottslärare med visselpipa. Snabbast i skolan.',
    lines: {
      chase: ['Tio varv runt gympasalen!', 'Jag har sprungit Vasaloppet, du kommer inte undan!', 'Upp med tempot!'],
      scared: ['WAAH!', 'Min visselpipa!', 'Jag tappade pulsen!', 'AJAJAJ!'],
      search: ['Kom fram!', 'Jag hittar dig, jag är tränad för det!'],
      catch: ['Nu blir det burpees!', 'Fångad! Tio armhävningar!', 'Ha! Där satt den!'],
      hello: ['Tjena kompis!', 'Glöm inte gympapåsen!'],
      knock: ['Vem är det som stökar?!'],
    },
  },
  {
    id: 'berg', name: 'Biträdande rektor Berg', short: 'Berg', role: 'vp', tier: 2, walk: 1.35, chase: 4.0, voice: 0.95,
    office: 'v2-bitr', extraRooms: ['v2-mote'], levels: [2], color: '#3d4a57', icon: '👨‍💼', title: 'Biträdande rektor 1',
    personality: 'Skriver upp allt på sin skrivplatta.',
    lines: {
      chase: ['Det här noteras!', 'Halt där!', 'Jag har dig på listan!'],
      scared: ['OJ OJ OJ!', 'Mina papper!', 'Vad i…!'],
      search: ['Var är den lilla buspojken?', 'Det här ska utredas.'],
      catch: ['Till mitt kontor!', 'Jag skriver en lapp hem!', 'Detta hamnar i protokollet!'],
      hello: ['God dag.', 'Mm, fortsätt.'],
      knock: ['Någon har förstört skolans egendom!'],
    },
  },
  {
    id: 'holm', name: 'Biträdande rektor Holm', short: 'Holm', role: 'vp', tier: 3, walk: 1.35, chase: 4.0, voice: 1.2,
    office: 'v3-bitr2', extraRooms: ['v3-lar'], levels: [3], color: '#c0392b', icon: '👩‍💼', title: 'Biträdande rektor 2',
    personality: 'Har alltid en kaffekopp i handen.',
    lines: {
      chase: ['Inte i mina korridorer!', 'Stopp där!', 'Jag spiller inte en droppe – och du kommer inte undan!'],
      scared: ['MITT KAFFE!', 'AAAAH!', 'Nej men hallå!'],
      search: ['Var gömmer du dig?', 'Jag hittar dig, vännen.'],
      catch: ['Nu ringer vi dina föräldrar!', 'Fångad! Och mitt kaffe blev kallt!'],
      hello: ['Hej vännen!', 'Har du sett min kaffekopp? …Ah, här.'],
      knock: ['Vad håller ni på med?!'],
    },
  },
  {
    id: 'stahl', name: 'Rektor Ståhl', short: 'Ståhl', role: 'principal', tier: 4, walk: 1.3, chase: 4.15, voice: 0.65,
    office: 'v3-rektor', extraRooms: [], levels: [3], color: '#1b1f2a', icon: '🎩', title: 'Rektor',
    personality: 'Skolans chef. Långsam – men ger aldrig upp.',
    lines: {
      chase: ['REKTORN SER ALLT!', 'Ingen springer ifrån mig!', 'Du stannar. NU.'],
      scared: ['…MAMMA!', 'VAD I HELA FRIDEN!', 'AAAAAAH!'],
      search: ['Jag känner varje vrå av den här skolan.', 'Kom fram, så slipper vi det här.'],
      catch: ['Avstängd! …nästan.', 'Det här blir en lång dag för dig.', 'Rektorns kontor. Direkt.'],
      hello: ['Mm.', 'God morgon.'],
      knock: ['VEM VÄLTE DET DÄR?!'],
    },
  },
];

export const ROLE_MULT = { teacher: 1, vp: 1.5, principal: 2 };
const SCARE_POSES = ['jump', 'spin', 'fall', 'faint', 'flail', 'shiver', 'cover'];
const POSE_TIME = { jump: 1.4, spin: 1.5, fall: 2.4, faint: 2.9, flail: 1.9, shiver: 1.9, cover: 1.8, spit: 1.8 };
const BUSY_ACTS = new Set(['sit', 'type', 'write', 'coffee', 'read', 'phone', 'stretch']);

export const staff = [];
let hooks = {};
const rand = Math.random;
const pick = (a) => a[Math.floor(rand() * a.length)];

// ---------------------------------------------------------------------------- sprites
export function makeSprite(w, h) {
  const c = document.createElement('canvas');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  const s = new THREE.Sprite(mat);
  s.scale.set(w, h, 1);
  s.renderOrder = 10;
  s.visible = false;
  return s;
}
export function setSpriteText(sprite, text, opts) {
  const c = textCanvas(text, opts);
  sprite.material.map.image = c;
  sprite.material.map.needsUpdate = true;
}

const iconCanvases = {};
export function iconTexture(ch, color) {
  if (!iconCanvases[ch]) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = color;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 8;
    g.beginPath();
    g.arc(64, 64, 52, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#fff';
    g.font = '900 84px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ch, 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    iconCanvases[ch] = t;
  }
  return iconCanvases[ch];
}

// ---------------------------------------------------------------------------- setup
export function initStaff(scene, h) {
  hooks = h || {};
  for (const def of DEFS) {
    const ch = makeCharacter(STAFF_LOOKS[def.id]);
    scene.add(ch.root);
    const bubble = makeSprite(2.0, 0.5);
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture('!', '#e63946'), depthTest: false, transparent: true }));
    icon.scale.set(0.42, 0.42, 1);
    icon.renderOrder = 11;
    icon.visible = false;
    scene.add(bubble);
    scene.add(icon);
    const s = { def, ch, bubble, icon, x: 0, y: 0, z: 0, vy: 0, yaw: 0 };
    staff.push(s);
  }
  resetStaff();
}

function homeStations(s) {
  const d = s.def;
  if (d.office && !s.active) {
    const rooms = [d.office, ...(d.extraRooms || [])];
    const list = props.stations.filter((st) => st.room && rooms.includes(st.room.id));
    if (list.length) return list;
  }
  if (!s.active) return props.stations.filter((st) => d.levels.includes(st.L));
  return props.stations;
}

export function resetStaff() {
  for (const s of staff) {
    s.active = s.def.tier === 0;
    s.state = 'routine';
    s.stateT = 0;
    s.path = null;
    s.pathI = 0;
    s.repathT = 0;
    s.station = null;
    s.susp = 0;
    s.seeT = 0;
    s.visible = false;
    s.lastHiddenT = 0;
    s.lastSeen = null;
    s.scareCD = 0;
    s.scaredCount = 0;
    s.pose = 'idle';
    s.poseT = 0;
    s.bubbleT = 0;
    s.iconT = 0;
    s.trackT = 0;
    s.sawHide = null;
    s.searchPts = null;
    s.stuckT = 0;
    s.lastProgress = 0;
    s.helloT = 0;
    s.speed = 0;
    s.pranked = false;
    s.voiceT = 0;
    // start at a home station
    const list = homeStations(s);
    const st = list[Math.floor(rand() * list.length)];
    s.x = st.ax;
    s.z = st.az;
    s.y = st.L * H;
    s.vy = 0;
    s.yaw = st.yaw;
    s.ch.root.visible = true;
    s.bubble.visible = false;
    s.icon.visible = false;
    startStation(s, st, true);
  }
  // keep the starting teachers away from the entrance
  const frost = staff[0];
  if (frost && frost.y < H * 1.5) startStation(frost, pick(props.stations.filter((st) => st.L === 2)), true);
}

export function level(s) {
  return levelOfY(s.y + 0.1);
}

// ---------------------------------------------------------------------------- talking
export function say(s, text, dur) {
  setSpriteText(s.bubble, text, { size: text.length > 22 ? 30 : 38 });
  s.bubble.visible = true;
  s.bubbleT = dur || 2.4;
  if (hooks.onSay) hooks.onSay(s, text);
}
function sayLine(s, kind, dur) {
  const lines = s.def.lines[kind];
  if (!lines) return;
  let line = pick(lines);
  if (lines.length > 1 && line === s.lastLine) line = pick(lines);
  s.lastLine = line;
  say(s, line, dur);
}
function showIcon(s, ch, color, dur) {
  s.icon.material.map = iconTexture(ch, color);
  s.icon.visible = true;
  s.iconT = dur;
}

// ---------------------------------------------------------------------------- states
function setState(s, st) {
  s.state = st;
  s.stateT = 0;
  s.pathPending = false;
  s.path = null;
  s.pathI = 0;
  s.repathT = 0;
}

function startStation(s, st, instant) {
  setState(s, 'routine');
  s.station = st;
  s.workT = 6 + rand() * 9;
  if (instant) {
    s.x = st.ax;
    s.z = st.az;
    s.y = st.L * H;
    s.state = 'work';
    s.workT = 3 + rand() * 8;
    s.pose = st.act;
    s.poseT = 0;
  }
}

// School events (break, fire drill, lesson) can send staff somewhere else.
let stationOverride = null;
export function setStationOverride(fn) {
  stationOverride = fn;
}
export function redirectStaff(pred) {
  for (const s of staff) {
    if (!pred(s) || !['routine', 'work', 'grumble', 'investigate'].includes(s.state)) continue;
    if (s.station && s.station.seat && s.state === 'work') {
      s.x = s.station.ax;
      s.z = s.station.az;
    }
    nextStation(s, -1);
  }
}

function nextStation(s, playerL) {
  let list = homeStations(s);
  const ov = stationOverride && stationOverride(s);
  if (ov && ov.length) list = ov;
  else if (s.active && rand() < 0.55) {
    const near = list.filter((st) => st.L === playerL);
    if (near.length) list = near;
  }
  if (s.station && list.length > 1) list = list.filter((st) => st !== s.station);
  // stations someone else is using are taken
  const free = list.filter((st) => !staff.some((o) => o !== s && o.station === st));
  list = free.length ? free : ov && ov.length ? ov : homeStations(s);
  startStation(s, pick(list));
}

function goPath(s, L, x, z) {
  s.pendingTarget = { L, x, z };
  if (!canSearch()) {
    // out of search budget this frame: keep the old path and search next frame
    s.pathPending = true;
    return true;
  }
  s.pathPending = false;
  const path = findPath(level(s), s.x, s.z, L, x, z);
  s.path = path;
  s.pathI = 1;
  return !!path;
}

// Steer along the current path. Returns true when the end is reached.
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
  moveTowards(s, (dx / d) * step, (dz / d) * step, dt, onStair || (s.path[s.pathI - 1] && s.path[s.pathI - 1].stair));
  return false;
}

function moveTowards(s, mx, mz, dt, noCollide) {
  const ox = s.x;
  const oz = s.z;
  if (noCollide) {
    s.x += mx;
    s.z += mz;
  } else moveCircle(s, mx, mz, 0.3, 1.6, false);
  const moved = Math.hypot(s.x - ox, s.z - oz);
  if (dt > 0) s.speed = moved / dt;
  if (moved > 0.001) faceTo(s, Math.atan2(-(s.x - ox), -(s.z - oz)), dt, 10);
  s.lastProgress += moved;
}

function faceTo(s, yaw, dt, rate) {
  let d = yaw - s.yaw;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  s.yaw += d * Math.min(1, dt * rate);
}

// --------------------------------------------------------------------------- perception
function canSee(s, p) {
  if (p.hidden) return false;
  const sl = level(s);
  const pl = levelOfY(p.y + 0.1);
  if (Math.abs(s.y - p.y) > 1.9) return false;
  const dx = p.x - s.x;
  const dz = p.z - s.z;
  const d = Math.hypot(dx, dz);
  const range = p.sneaking ? 10 : 17;
  if (d > range) return false;
  if (d > 1.4) {
    const fx = -Math.sin(s.yaw);
    const fz = -Math.cos(s.yaw);
    const cos = (fx * dx + fz * dz) / d;
    const fov = s.state === 'chase' || s.state === 'search' || s.state === 'alerted' ? 0.2 : 0.42; // ~157° / ~130°
    if (cos < fov) return false;
    // busy people only notice things close by
    if (s.state === 'work' && BUSY_ACTS.has(s.pose) && d > 6) return false;
  }
  const L = sl === pl ? sl : Math.min(sl, pl);
  return losClear(L, s.x, s.z, p.x, p.z);
}

// Called by the game when the player makes noise (running, landing, scaring, BU!).
export function noise(x, z, y, radius, susp) {
  for (const s of staff) {
    if (!s.active || s.state === 'chase' || s.state === 'scared' || s.state === 'caught') continue;
    if (Math.abs(s.y - y) > 1.9) continue;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d > radius) continue;
    s.susp = Math.min(0.95, s.susp + (susp || 0.3));
    if (s.state !== 'alerted' && s.state !== 'investigate') {
      setState(s, 'investigate');
      s.target = { x, z, L: levelOfY(y + 0.1) };
      showIcon(s, '?', '#f4a261', 1.6);
    }
  }
}

// A knocked-over object: every active pursuer knows exactly where the player is.
export function alertAll(p) {
  for (const s of staff) if (s.active && s.state !== 'caught') alertOne(s, p);
}
function alertOne(s, p) {
  if (s.state === 'scared') {
    s.afterScare = 'alerted';
    return;
  }
  if (s.state === 'chase') {
    s.lastSeen = { x: p.x, z: p.z, L: levelOfY(p.y + 0.1), t: performance.now() };
    return;
  }
  setState(s, 'alerted');
  s.target = { x: p.x, z: p.z, L: levelOfY(p.y + 0.1) };
  s.trackT = 3.0; // they keep "hearing" where the player is for a few seconds
  // they know where you are – not that it is you, if you wear somebody else's gym clothes
  s.susp = Math.max(s.susp, p.disguise ? 0.4 : 0.8);
  showIcon(s, '!', '#e63946', 1.8);
  if (rand() < 0.6) sayLine(s, 'knock', 2);
}

// A student tells on the player: the nearest pursuer (who is free to listen) hears where they are.
export function tellOn(p, from) {
  let best = null;
  let bd = Infinity;
  const fL = levelOfY(from.y + 0.1);
  for (const s of staff) {
    if (!s.active || s.state === 'caught' || s.state === 'chase') continue;
    const d = Math.hypot(s.x - from.x, s.z - from.z) + Math.abs(level(s) - fL) * 40;
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  if (best) alertOne(best, p);
  return best;
}

// The player changed clothes: pursuers who could not see it lose track of them.
export function loseTrack(p) {
  for (const s of staff) {
    if (s.visible) continue;
    if (s.state === 'chase') beginSearch(s, s.lastSeen, p);
    else if (s.state === 'alerted') s.trackT = 0;
  }
}

function startChase(s, p) {
  const was = s.state;
  // whoever starts chasing you has seen who you are: no gym clothes help any more
  if (p.disguise && hooks.onSeeThrough) hooks.onSeeThrough(s);
  setState(s, 'chase');
  s.susp = 1;
  s.lastSeen = { x: p.x, z: p.z, L: levelOfY(p.y + 0.1), t: performance.now() };
  if (was !== 'chase') {
    showIcon(s, '!', '#e63946', 1.8);
    sayLine(s, 'chase', 2.2);
    if (hooks.onChaseStart) hooks.onChaseStart(s);
  }
}

// --------------------------------------------------------------------------- update
export function updateStaff(dt, p, now, grace) {
  newFrame();
  for (const s of staff) updateOne(s, dt, p, now, grace);
  // keep people from walking inside each other
  for (let i = 0; i < staff.length; i++)
    for (let j = i + 1; j < staff.length; j++) {
      const a = staff[i];
      const b = staff[j];
      if (Math.abs(a.y - b.y) > 1) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.65 && d > 0.001) {
        const push = (0.65 - d) / 2;
        a.x -= (dx / d) * push;
        a.z -= (dz / d) * push;
        b.x += (dx / d) * push;
        b.z += (dz / d) * push;
      }
    }
}

function updateOne(s, dt, p, now, grace) {
  if (s.pathPending && canSearch()) {
    const t = s.pendingTarget;
    goPath(s, t.L, t.x, t.z);
  }
  s.stateT += dt;
  s.poseT += dt;
  s.speed = 0;
  if (s.scareCD > 0) s.scareCD -= dt;
  if (s.helloT > 0) s.helloT -= dt;
  // sight
  const sees = canSee(s, p);
  if (sees && !s.visible) s.becameVisibleAt = now;
  if (!sees) s.lastHiddenT = now;
  s.visible = sees;
  const dist = Math.hypot(p.x - s.x, p.z - s.z);
  const sameLevel = Math.abs(p.y - s.y) < 1.2;

  switch (s.state) {
    case 'routine': {
      if (!s.path) {
        if (!goPath(s, s.station.L, s.station.ax, s.station.az)) {
          nextStation(s, levelOfY(p.y));
          break;
        }
      }
      const done = followPath(s, dt, s.def.walk * (s.active ? 1.1 : 1));
      s.pose = 'idle';
      if (done && Math.hypot(s.x - s.station.ax, s.z - s.station.az) > 1.2) {
        // could not get there – pick something else to do
        nextStation(s, levelOfY(p.y));
        break;
      }
      if (done) {
        s.state = 'work';
        s.stateT = 0;
        s.pose = s.station.act;
        s.poseT = 0;
        if (s.station.seat) {
          s.x = s.station.x;
          s.z = s.station.z;
        }
      }
      stuckCheck(s, dt, p);
      break;
    }
    case 'work': {
      const st = s.station;
      faceTo(s, st.yaw, dt, 5);
      s.pose = st.act;
      if (st.prank && st.armed && s.stateT > 0.7) {
        triggerPrank(s, st);
        return;
      }
      if (s.stateT > s.workT) {
        if (st.seat) {
          s.x = st.ax;
          s.z = st.az;
        }
        nextStation(s, levelOfY(p.y));
      }
      break;
    }
    case 'investigate': {
      s.pose = 'idle';
      if (!s.path && s.stateT < 0.2) goPath(s, s.target.L, s.target.x, s.target.z);
      const done = !s.path || followPath(s, dt, 2.3);
      if (done) {
        s.pose = 'search';
        if (s.stateT > 0.2 && !s.lookStart) s.lookStart = s.stateT;
        if (s.lookStart && s.stateT - s.lookStart > 2.6) {
          s.lookStart = 0;
          s.susp *= 0.5;
          nextStation(s, levelOfY(p.y));
        }
      }
      stuckCheck(s, dt, p);
      break;
    }
    case 'alerted': {
      if (s.trackT > 0) {
        s.trackT -= dt;
        s.target = { x: p.x, z: p.z, L: levelOfY(p.y + 0.1) };
        s.repathT -= dt;
        if (s.repathT <= 0) {
          goPath(s, s.target.L, s.target.x, s.target.z);
          s.repathT = 0.7;
        }
      } else if (!s.path) goPath(s, s.target.L, s.target.x, s.target.z);
      s.pose = 'idle';
      const done = !s.path || followPath(s, dt, s.def.chase * 0.92);
      if (done && s.trackT <= 0) beginSearch(s, s.target, p);
      stuckCheck(s, dt, p);
      break;
    }
    case 'chase': {
      s.pose = 'idle';
      if (sees) {
        s.lastSeen = { x: p.x, z: p.z, L: levelOfY(p.y + 0.1), t: now, vx: p.vx, vz: p.vz };
        if (p.hidden) s.sawHide = p.hidden;
      }
      if (p.hidden && s.sawHide === p.hidden) {
        // walk to the hiding place and pull the player out
        const h = p.hidden;
        if (!s.path || s.repathT <= 0) {
          goPath(s, h.L, h.ex, h.ez);
          s.repathT = 1.0;
        }
        s.repathT -= dt;
        followPath(s, dt, s.def.chase);
        if (Math.hypot(h.ex - s.x, h.ez - s.z) < 1.3 && Math.abs(s.y - h.L * H) < 1 && !grace && hooks.onCatch) hooks.onCatch(s, true);
        break;
      }
      if (p.hidden) {
        beginSearch(s, s.lastSeen, p);
        break;
      }
      // catch
      if (sameLevel && dist < 1.05 && !grace) {
        if (hooks.onCatch) hooks.onCatch(s, false);
        break;
      }
      const lostFor = (now - s.lastSeen.t) / 1000;
      if (lostFor > 0.9) {
        const ls = s.lastSeen;
        beginSearch(s, { x: ls.x + (ls.vx || 0) * 0.7, z: ls.z + (ls.vz || 0) * 0.7, L: ls.L }, p);
        break;
      }
      const speed = s.def.chase * (grace ? 0.5 : 1);
      if (sees && sameLevel && dist < 8 && lineClear(level(s), s.x, s.z, p.x, p.z)) {
        // straight at the player
        const step = Math.min(dist, speed * dt);
        moveTowards(s, ((p.x - s.x) / dist) * step, ((p.z - s.z) / dist) * step, dt, false);
        s.path = null;
      } else {
        s.repathT -= dt;
        if (!s.path || s.repathT <= 0) {
          goPath(s, s.lastSeen.L, s.lastSeen.x, s.lastSeen.z);
          s.repathT = 0.45;
        }
        if (s.path) followPath(s, dt, speed);
      }
      if (s.stateT % 6 < dt && s.stateT > 1) sayLine(s, 'chase', 2);
      break;
    }
    case 'search': {
      s.pose = 'idle';
      if (!s.searchPts) {
        s.searchPts = [];
        for (let i = 0; i < 3; i++) {
          const q = randomNear(s.searchCenter.L, s.searchCenter.x, s.searchCenter.z, 7);
          if (q) s.searchPts.push(q);
        }
        s.searchI = -1;
        s.lookT = 1.6;
      }
      if (s.lookT > 0) {
        s.lookT -= dt;
        s.pose = 'search';
        if (s.lookT <= 0) {
          s.searchI++;
          if (s.searchI >= s.searchPts.length) {
            s.searchPts = null;
            s.susp = 0.3;
            if (rand() < 0.5) sayLine(s, 'search', 2);
            nextStation(s, levelOfY(p.y));
            break;
          }
          const q = s.searchPts[s.searchI];
          goPath(s, q.L, q.x, q.z);
        }
      } else {
        const done = !s.path || followPath(s, dt, 2.7);
        if (done) s.lookT = 1.4 + rand();
      }
      stuckCheck(s, dt, p);
      break;
    }
    case 'scared': {
      s.pose = s.scarePose;
      if (s.stateT > s.scareDur) {
        s.ch.setMood(0);
        if (s.active) {
          s.afterScare = null;
          startChase(s, p);
        } else {
          s.pose = 'angry';
          s.state = 'grumble';
          s.stateT = 0;
          say(s, pick(['Vem var det?!', 'Inte roligt!', 'Jag ska ta reda på vem det var!']), 2);
        }
      }
      break;
    }
    case 'grumble': {
      s.pose = 'angry';
      if (s.stateT > 1.6) nextStation(s, levelOfY(p.y));
      break;
    }
    case 'caught': {
      s.pose = 'catch';
      faceTo(s, Math.atan2(-(p.x - s.x), -(p.z - s.z)), dt, 8);
      break;
    }
    default:
      setState(s, 'routine');
  }

  // suspicion → chase (only the pursuers)
  if (s.active && !grace && sees && s.state !== 'chase' && s.state !== 'scared' && s.state !== 'caught') {
    const range = p.sneaking ? 10 : 17;
    const running = !p.sneaking && p.speed > 3;
    let rate = (running ? 1.7 : p.sneaking ? 0.45 : 1.0) * (1.25 - dist / range) * 1.6;
    if (dist < 4) rate *= 2.5;
    if (s.state === 'alerted' || s.state === 'search') rate *= 2.2;
    s.susp += Math.max(0.05, rate) * dt * ((p.perk && p.perk.seen) || 1) * (p.disguise ? DISGUISE_MULT : 1);
    if (s.susp > 0.25 && s.iconT <= 0) showIcon(s, '?', '#f4a261', 1.2);
    if (s.susp >= 1) startChase(s, p);
  } else if (!sees && s.state !== 'chase') {
    s.susp = Math.max(0, s.susp - dt * 0.2);
  }
  // say hello (people who are not hunting)
  if (!s.active && sees && dist < 3.5 && s.helloT <= 0 && s.state === 'work' && s.stateT > 2) {
    sayLine(s, 'hello', 2);
    s.helloT = 25;
  }
  // gravity / stairs
  s.wasOnGround = true;
  fall(s, dt, 19);
}

function beginSearch(s, at, p) {
  setState(s, 'search');
  s.searchCenter = at || { x: s.x, z: s.z, L: level(s) };
  s.searchPts = null;
  s.sawHide = null;
  goPath(s, s.searchCenter.L, s.searchCenter.x, s.searchCenter.z);
  s.lookT = 0;
  // walk to the spot first
  s.searchPts = [];
  for (let i = 0; i < 3; i++) {
    const q = randomNear(s.searchCenter.L, s.searchCenter.x, s.searchCenter.z, 7);
    if (q) s.searchPts.push(q);
  }
  s.searchPts.unshift({ x: s.searchCenter.x, z: s.searchCenter.z, L: s.searchCenter.L });
  s.searchI = 0;
  showIcon(s, '?', '#f4a261', 1.5);
  void p;
}

function stuckCheck(s, dt, p) {
  s.stuckT += dt;
  if (s.stuckT > 2.5) {
    if (s.lastProgress < 0.4 && s.path && s.pathI < s.path.length) {
      // stuck on something – try another plan
      if (s.state === 'routine') nextStation(s, levelOfY(p.y));
      else s.path = null;
      // nudge to the nearest walkable spot
      if (!isWalkable(level(s), s.x, s.z)) {
        const q = randomNear(level(s), s.x, s.z, 1.5);
        if (q) {
          s.x = q.x;
          s.z = q.z;
        }
      }
    }
    s.stuckT = 0;
    s.lastProgress = 0;
  }
}

// --------------------------------------------------------------------------- scares and pranks
export function canBeScared(s) {
  return s.state !== 'scared' && s.state !== 'caught' && s.state !== 'grumble' && s.scareCD <= 0;
}

export function isBusy(s) {
  return s.state === 'work' && BUSY_ACTS.has(s.pose);
}

export function scare(s, kind, p) {
  if (s.station && s.station.seat && s.state === 'work') {
    s.x = s.station.ax;
    s.z = s.station.az;
  }
  setState(s, 'scared');
  let pose = pick(SCARE_POSES);
  if (pose === s.lastScarePose) pose = pick(SCARE_POSES);
  if (kind === 'salt') pose = 'spit';
  if (kind === 'whoopee') pose = pick(['jump', 'spin', 'flail']);
  s.lastScarePose = pose;
  s.scarePose = pose;
  s.scareDur = POSE_TIME[pose] || 1.8;
  s.pose = pose;
  s.poseT = 0;
  s.scareCD = 28;
  s.scaredCount++;
  s.susp = 1;
  s.ch.setMood(1);
  if (kind === 'whoopee') say(s, pick(['PRRRRT?!', 'Vem lade dit den?!', 'Det var inte jag!!']), 2.4);
  else if (kind === 'salt') say(s, pick(['PTUI! SALT?!', 'Blä! Salt i kaffet!', 'Vem har bytt ut sockret?!']), 2.4);
  else sayLine(s, 'scared', 2.4);
  if (p) faceTo(s, Math.atan2(-(p.x - s.x), -(p.z - s.z)), 1, 1);
  // anyone nearby who is hunting hears the scream
  noise(s.x, s.z, s.y, 12, 0.5);
}

function triggerPrank(s, st) {
  st.armed = false;
  st.cooldown = 45;
  if (st.prop) st.prop.visible = false;
  if (hooks.onPrank) hooks.onPrank(s, st);
}

export function staffAt(s) {
  return s.state;
}

// --------------------------------------------------------------------------- visuals
export function animateStaff(dt, camera) {
  for (const s of staff) {
    const ch = s.ch;
    ch.root.position.set(s.x, s.y, s.z);
    ch.root.rotation.y = s.yaw;
    const moving = s.speed > 0.2;
    const pose = moving && !['scared', 'caught'].includes(s.state) ? 'idle' : s.pose;
    if (pose !== s.animPose) {
      s.animPose = pose;
      s.poseT = 0;
    }
    animate(ch, dt, { speed: s.speed, pose, t: s.poseT });
    if (s.state === 'chase' || s.state === 'caught') ch.setMood(2);
    else if (s.state === 'scared') ch.setMood(1);
    else if (s.state === 'search' || s.state === 'investigate' || s.state === 'alerted') ch.setMood(3);
    else ch.setMood(s.state === 'grumble' ? 2 : 0);
    // bubble and icon
    const top = s.y + ch.H + 0.55;
    if (s.bubbleT > 0) {
      s.bubbleT -= dt;
      s.bubble.position.set(s.x, top + 0.25, s.z);
      s.bubble.visible = s.bubbleT > 0 && ch.root.visible;
    }
    if (s.iconT > 0) {
      s.iconT -= dt;
      s.icon.position.set(s.x, s.bubble.visible ? top + 0.75 : top, s.z);
      s.icon.visible = s.iconT > 0 && ch.root.visible;
    } else if (s.state === 'chase') {
      s.icon.material.map = iconTexture('!', '#e63946');
      s.icon.position.set(s.x, s.bubble.visible ? top + 0.75 : top, s.z);
      s.icon.visible = ch.root.visible;
    }
    // scale bubbles a bit with distance so they stay readable
    const d = camera.position.distanceTo(ch.root.position);
    const k = Math.max(1, Math.min(2.2, d / 7));
    s.bubble.scale.set(2.0 * k, 0.5 * k, 1);
    s.icon.scale.set(0.42 * k, 0.42 * k, 1);
  }
}

export function setVisibleByLevel(L) {
  for (const s of staff) {
    const v = Math.abs(level(s) - L) <= 1;
    s.ch.root.visible = v;
    if (!v) {
      s.bubble.visible = false;
      s.icon.visible = false;
    }
  }
}

export function activate(s, p) {
  if (s.active) return;
  s.active = true;
  if (s.state === 'work' || s.state === 'routine') nextStation(s, levelOfY(p.y));
}

export function afterCatch(s) {
  for (const o of staff) {
    o.susp = 0;
    o.sawHide = null;
    if (o.state === 'chase' || o.state === 'alerted' || o.state === 'search' || o.state === 'investigate' || o.state === 'caught') {
      o.ch.setMood(0);
      nextStation(o, -1);
    }
  }
  void s;
}

export function setCaughtState(s) {
  setState(s, 'caught');
  sayLine(s, 'catch', 2.8);
}

void world;
