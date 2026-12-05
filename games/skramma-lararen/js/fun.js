// Everything that makes you want "one more round": missions, combos, golden crayons,
// school events (break, fire drill, lesson), achievements with outfits, and screen effects.
import * as THREE from '../lib/three.min.js';
import { Missions } from './missions.js';
import * as P from './progress.js';
import { world, levelOfY, roomAt, tileVisible, isOutdoor } from './world.js';
import { props } from './props.js';
import { reachableNear } from './nav.js';
import { LEVEL_H as H } from './map.js';
import * as ui from './ui.js';
import { sfx } from './audio.js';
import { staff, setStationOverride, redirectStaff } from './staff.js';
import { chasingStudents, studentsEvent } from './students.js';
import { rng } from './geo.js';

let ctx = null; // { game, player, scene, addCoins, addScore }
let missions = null;
export const juice = { shake: 0, slow: 0 };
export const run = {};

function resetRun() {
  Object.assign(run, {
    combo: 0,
    comboT: 0,
    scared: new Set(),
    pranks: 0,
    escapes: 0,
    wasChased: false,
    calmT: 0,
    roomId: null,
    roomT: 0,
    outside: false,
    studentScares: 0,
    newAchievements: [],
    crayons: 0,
    missionsDone: 0,
    bonusScore: 0,
    zeroChecked: false,
  });
}
resetRun();

export function initFun(c) {
  ctx = c;
  missions = new Missions({ staff, tenths: () => ctx.game.tenths, level: () => levelOfY(ctx.player.y + 0.2) }, missionDone);
  makeCrayons(c.scene);
  makeDrillStations();
  setStationOverride(stationOverride);
}

export function startRun() {
  resetRun();
  missions.reset();
  for (const c of crayons) {
    c.taken = false;
    c.mesh.visible = true;
  }
  event.type = null;
  event.nextIn = 55 + Math.random() * 25;
  setStationOverride(stationOverride);
  ui.showEvent(null);
  ui.showCombo(0);
  const st = P.progress().stats;
  st.games++;
  P.save();
  if (st.games >= 10) achieve('regular');
  renderMissions();
}

// seconds you have to scare the next one for a combo (Edward's special ability makes it longer)
function comboTime() {
  return (ctx && ctx.player.perk && ctx.player.perk.combo) || 15;
}

function reward(coins, score) {
  if (coins) ctx.addCoins(coins);
  if (score) {
    ctx.addScore(score);
    run.bonusScore += score;
  }
}

// ------------------------------------------------------------------ achievements
function achieve(id) {
  const a = P.unlock(id);
  if (!a) return;
  run.newAchievements.push(a);
  const o = P.outfitFor(id);
  sfx.win();
  ui.toast(`🏅 <b>Ny utmärkelse: ${a.icon} ${a.name}</b>${o ? `<br>Ny klädsel upplåst: <b>${o.name}</b>` : ''}`, 'good', 4500);
}

// ------------------------------------------------------------------ missions
function missionDone(m) {
  run.missionsDone++;
  const st = P.progress().stats;
  st.missions++;
  P.save();
  reward(m.reward, m.reward);
  sfx.mission();
  ui.toast(`📋 <b>Uppdrag klart!</b> ${m.text} <span class="plus">+${m.reward} 🪙 +${m.reward} poäng</span>`, 'good', 3200);
  if (st.missions >= 15) achieve('missions');
  renderMissions();
  setTimeout(renderMissions, 1900);
}
export function renderMissions() {
  if (!missions) return;
  ui.setMissions(missions.list, P.crayonsFound(), P.CRAYON_COUNT, run.crayons);
}
export function missionList() {
  return missions ? missions.list : [];
}

// ------------------------------------------------------------------ game events → fun
// kind: locker | wc | corner | distracted | sneak | face ; tenths: stars given
export function onScare(s, kind, airborne, tenths) {
  // combo: scares close after each other
  const pk = ctx.player.perk || {};
  run.combo = run.comboT > 0 ? run.combo + 1 : 1;
  run.comboT = comboTime();
  const base = Math.round(tenths * 50 * (pk.scare || 1));
  let bonus = 0;
  if (run.combo >= 2) {
    bonus = Math.round(200 * (run.combo - 1) * (pk.scare || 1));
    reward(50 * (run.combo - 1), 0);
  }
  reward(0, base + bonus);
  ui.showCombo(run.combo, base + bonus);
  run.scared.add(s.def.id);
  const st = P.progress().stats;
  st.scares++;
  if (kind === 'locker' || kind === 'wc') st.lockerScares++;
  P.save();
  achieve('first-boo');
  if (s.def.role === 'principal') achieve('principal');
  if (run.scared.size >= 5) achieve('all-five');
  if (run.combo >= 4) achieve('combo-4');
  if (st.lockerScares >= 5) achieve('lockers');
  juice.shake = Math.max(juice.shake, 0.12);
  juice.slow = 0.4;
  missions.event({ type: 'scare', staff: s, kind, airborne, combo: run.combo, disguised: !!(ctx && ctx.player.disguise) });
  renderMissions();
  return base + bonus;
}

export function onPrank(s, kind, tenths) {
  run.pranks++;
  const st = P.progress().stats;
  st.pranks++;
  P.save();
  const pts = tenths * 50;
  reward(0, pts);
  if (run.pranks >= 3) achieve('pranks-3');
  achieve('first-boo');
  if (s.def.role === 'principal') achieve('principal');
  run.scared.add(s.def.id);
  if (run.scared.size >= 5) achieve('all-five');
  missions.event({ type: 'prank', staff: s, kind });
  renderMissions();
  return pts;
}

export function onStudentScare(s) {
  run.studentScares++;
  missions.event({ type: 'student', student: s });
  renderMissions();
}

// a match against the students (match.js) ended
export function onMatch(sport, won, info) {
  missions.event({ type: 'match', sport, won });
  const st = P.progress().stats;
  if (won) achieve('match-win');
  if ((st.footballWins || 0) > 0 && (st.basketWins || 0) > 0) achieve('both-sports');
  if (won && info.score[1] === 0 && !info.forfeit) achieve('shutout');
  renderMissions();
}
export function onMatchGoal(sport, info) {
  missions.event({ type: 'match-goal', sport, three: !!info.three });
  renderMissions();
}

// changed into the gym clothes from a gym bag
export function onDisguise(outfit) {
  run.disguises = (run.disguises || 0) + 1;
  const st = P.progress().stats;
  st.disguises = (st.disguises || 0) + 1;
  P.save();
  missions.event({ type: 'disguise', outfit });
  renderMissions();
}

export function onIntrude(n) {
  missions.event({ type: 'intrude', girls: n });
  renderMissions();
}

// thrown out of the girls' changing room: that is not "getting away"
export function onThrown() {
  run.wasChased = false;
  run.calmT = 0;
}

export function onKnock(o) {
  P.progress().stats.knocks++;
  P.save();
  juice.shake = Math.max(juice.shake, o.knock.size === 'large' ? 0.35 : o.knock.size === 'medium' ? 0.2 : 0.1);
  missions.event({ type: 'knock', size: o.knock.size, obj: o });
  renderMissions();
}

export function onHide() {
  missions.event({ type: 'hide' });
  renderMissions();
}

export function onCaught() {
  P.progress().stats.caught++;
  P.save();
  run.wasChased = false;
  run.calmT = 0;
  run.combo = 0;
  run.comboT = 0;
  ui.showCombo(0);
  juice.shake = 0.4;
}

export function onWin(g) {
  const st = P.progress().stats;
  st.wins++;
  const best = st.bestScore === null || g.score > st.bestScore;
  if (best) st.bestScore = g.score;
  if (st.fastestWin === null || g.time < st.fastestWin) st.fastestWin = g.time;
  P.save();
  achieve('win');
  if (g.caught === 0) achieve('clean-win');
  if (g.time < 360) achieve('speed');
  return { best, bestScore: st.bestScore };
}

export function onLose(g) {
  const st = P.progress().stats;
  return { best: false, bestScore: st.bestScore };
}

// ------------------------------------------------------------------ per frame
export function updateFun(dt, playing) {
  if (!ctx) return;
  // golden crayons spin
  const t = performance.now() / 1000;
  for (const c of crayons) {
    if (c.taken) continue;
    c.mesh.rotation.y = t * 1.6;
    c.mesh.position.y = c.y + Math.sin(t * 2 + c.phase) * 0.08;
    c.mesh.visible = tileVisible(c.L, c.x, c.z);
  }
  if (!playing) return;
  const p = ctx.player;
  const L = levelOfY(p.y + 0.2);
  // combo timer
  if (run.comboT > 0) {
    run.comboT -= dt;
    if (run.comboT <= 0) {
      run.combo = 0;
      ui.showCombo(0);
    } else ui.comboTimer(run.comboT / comboTime());
  }
  // picking up crayons
  for (const c of crayons) {
    if (c.taken || c.L !== L || p.hidden) continue;
    if (Math.hypot(c.x - p.x, c.z - p.z) < 0.95) takeCrayon(c);
  }
  // escaping a chase
  const chasing = staff.some((s) => s.state === 'chase') || chasingStudents().length > 0;
  const hunting = staff.some((s) => ['chase', 'search', 'alerted'].includes(s.state));
  if (chasing) {
    run.wasChased = true;
    run.calmT = 0;
  } else if (run.wasChased && !hunting) {
    run.calmT += dt;
    if (run.calmT > 2) {
      run.wasChased = false;
      run.escapes++;
      reward(0, 250);
      ui.toast('😮‍💨 <b>Du kom undan!</b> <span class="plus">+250 poäng</span>', 'good');
      missions.event({ type: 'escape' });
      if (run.escapes >= 3) achieve('escape');
      renderMissions();
    }
  }
  // entering rooms
  run.roomT -= dt;
  if (run.roomT <= 0) {
    run.roomT = 0.3;
    const r = roomAt(L, p.x, p.z);
    const id = r ? r.id : null;
    const outside = L === 0 && isOutdoor(0, p.x, p.z) > 0;
    if (outside && !run.outside) {
      missions.event({ type: 'yard' });
      renderMissions();
    }
    run.outside = outside;
    if (id !== run.roomId) {
      run.roomId = id;
      if (r) {
        missions.event({ type: 'room', room: r });
        renderMissions();
      }
    }
  }
  // exactly zero money
  if (ctx.game.coins === 0 && !run.zeroChecked) {
    run.zeroChecked = true;
    achieve('zero');
  }
  updateEvents(dt);
  // effects fade
  if (juice.shake > 0) juice.shake = Math.max(0, juice.shake - dt * 1.6);
}

// ------------------------------------------------------------------ golden crayons
const crayons = [];
const CRAYON_ROOMS = ['v1-mask', 'v0-hemk', 'v0-mat', 'v1-matsal', 'v2-mote', 'v3-stud', 'v3-rektor', 'v2-pascal', 'v0-girls', 'v1-tra', 'v3-lar', 'v2-virvel'];
function makeCrayons(scene) {
  const gold = new THREE.MeshStandardMaterial({ color: 0xf5c542, metalness: 0.85, roughness: 0.28, emissive: 0x5a4300, emissiveIntensity: 0.6 });
  const tip = new THREE.MeshStandardMaterial({ color: 0xfff2b0, metalness: 0.6, roughness: 0.3, emissive: 0x806000, emissiveIntensity: 0.5 });
  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,230,120,0.85)');
    grd.addColorStop(1, 'rgba(255,200,40,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const r = rng(77);
  CRAYON_ROOMS.forEach((id, n) => {
    const room = world.rooms.find((x) => x.id === id);
    if (!room) return;
    let q = null;
    for (let tries = 0; tries < 12 && !q; tries++) {
      const rc = room.rects[0];
      const x = rc[0] + 0.8 + r() * (rc[2] - rc[0] - 1.6);
      const z = rc[1] + 0.8 + r() * (rc[3] - rc[1] - 1.6);
      const p = reachableNear(room.level, x, z, 3);
      if (p && roomAt(room.level, p.x, p.z) === room) q = p;
    }
    if (!q) q = reachableNear(room.level, room.cx, room.cz, 6);
    if (!q) return;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), gold);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 8), tip);
    cone.position.y = 0.2;
    g.add(body, cone);
    g.rotation.z = 0.5;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false }));
    glow.scale.set(0.9, 0.9, 1);
    const holder = new THREE.Group();
    holder.add(g, glow);
    const y = room.level * H + 0.9;
    holder.position.set(q.x, y, q.z);
    scene.add(holder);
    crayons.push({ id: 'k' + n, L: room.level, x: q.x, z: q.z, y, mesh: holder, room, phase: r() * 6, taken: false });
  });
}
function takeCrayon(c) {
  c.taken = true;
  c.mesh.visible = false;
  run.crayons++;
  const isNew = P.crayonFound(c.id);
  reward(150, 200);
  sfx.crayon();
  ui.toast(`🖍️ <b>Guldkrita${isNew ? ' – ny i samlingen!' : '!'}</b> (${P.crayonsFound()}/${P.CRAYON_COUNT} hittade) <span class="plus">+150 🪙 +200 poäng</span>`, 'good', 3200);
  missions.event({ type: 'crayon' });
  if (P.crayonsFound() >= P.CRAYON_COUNT) achieve('crayons-all');
  renderMissions();
}
export function crayonList() {
  return crayons;
}

// ------------------------------------------------------------------ school events
const event = { type: null, until: 0, nextIn: 60, alarmT: 0 };
export const EVENTS = {
  rast: { icon: '🔔', name: 'Rast!', dur: 32, text: 'Personalen tar en kaffepaus – perfekt läge för prutt-kuddar och salt i kaffet!' },
  lektion: { icon: '📚', name: 'Lektionen börjar!', dur: 36, text: 'Lärarna står vid tavlan – smyg fram och skräm dem mitt i jobbet!' },
  brand: { icon: '🚨', name: 'Brandövning!', dur: 26, text: 'Alla går till gympasalen på våning 0 – resten av skolan är din!' },
};
let drill = [];
function makeDrillStations() {
  const gym = world.rooms.find((r) => r.type === 'gym');
  if (!gym) return;
  const [x0, z0, x1, z1] = gym.rects[0];
  drill = [];
  for (let i = 0; i < 6; i++) {
    const x = x0 + 3 + (i % 3) * ((x1 - x0 - 6) / 2);
    const z = (z0 + z1) / 2 + (i < 3 ? -2 : 2);
    drill.push({ id: 'drill' + i, L: gym.level, x, z, ax: x, az: z, yaw: i < 3 ? 0 : Math.PI, act: 'look', room: gym, prank: null });
  }
}
function stationOverride(s) {
  if (!event.type || s.state === 'chase') return null;
  if (event.type === 'brand') return drill;
  const sameFloor = (list) => {
    const L = levelOfY(s.y + 0.2);
    const same = list.filter((st) => st.L === L);
    return same.length >= 2 ? same : list;
  };
  if (event.type === 'rast') return sameFloor(props.stations.filter((st) => ['coffee', 'sit', 'type', 'read'].includes(st.act)));
  if (event.type === 'lektion' && s.def.role === 'teacher') return sameFloor(props.stations.filter((st) => st.act === 'write'));
  return null;
}
function updateEvents(dt) {
  if (event.type) {
    event.until -= dt;
    ui.eventTimer(event.until / EVENTS[event.type].dur);
    if (event.type === 'brand') {
      event.alarmT -= dt;
      if (event.alarmT <= 0) {
        event.alarmT = 1.1;
        sfx.alarm();
      }
    }
    if (event.until <= 0) {
      event.type = null;
      event.nextIn = 75 + Math.random() * 40;
      ui.showEvent(null);
      redirectStaff(() => true);
      studentsEvent(null);
    }
    return;
  }
  event.nextIn -= dt;
  if (event.nextIn > 0) return;
  const r = Math.random();
  const type = r < 0.4 ? 'rast' : r < 0.75 ? 'lektion' : 'brand';
  event.type = type;
  event.until = EVENTS[type].dur;
  event.alarmT = 0;
  sfx.bell();
  ui.showEvent(EVENTS[type]);
  // everybody who is not chasing you goes to the event
  redirectStaff((s) => s.state !== 'chase');
  studentsEvent(type);
}
export function currentEvent() {
  return event.type;
}
