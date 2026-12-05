// Matches against the students in the schoolyard: challenge them to football on the pitch or to
// basketball at the hoop. Win and you get 1 000 coins – lose and you pay 500.
//
// This file owns a match: who plays (you and students borrowed from students.js), the ball, the
// bibs and the rings on the ground, the camera, the scoreboard and the result. The rules and how
// everybody plays are in football.js and basket.js; sportkit.js has what they share.
//
// What a sport gets (m):  people, teams[0] (you and your team-mates), teams[1] (the students),
//   me, ref, ball, score, result, stamina, charge, meter, and the helpers pose(), say(), banner(),
//   vol(), side(), onGoal(), onSave() and finish().
// Each person (p):  x, y (jump height), z, vx, vz, yaw, speed, team, role, isPlayer, skill, ai {},
//   ch (the character) and a few timers the sports use.
import * as THREE from '../lib/three.min.js';
import { player } from './player.js';
import { claimStudent, releaseStudent, sayStudent, freeOutside } from './students.js';
import { addBib, removeBib } from './characters.js';
import { makeSprite, setSpriteText } from './staff.js';
import { props } from './props.js';
import { isReachable, reachableNear } from './nav.js';
import { levelOfY } from './world.js';
import { input } from './input.js';
import { sfx } from './audio.js';
import { Ball, makeRing, makeArrow, separate, clamp, rand } from './sportkit.js';
import { football } from './football.js';
import { basket } from './basket.js';
import * as P from './progress.js';

export const WIN_COINS = 1000;
export const LOSE_COINS = 500;
export const SPORTS = { football, basket };
const TEAM_COLOR = ['#ffd23f', '#2f80ed'];
const KEEPER_COLOR = ['#2ecc71', '#e84393'];
const REF_COLOR = '#23272f';
const END_AFTER = 4.6; // seconds of celebrating (or sulking) before you are back in the game
const COOLDOWN = 6; // before you can challenge anybody again

let scene = null;
let hooks = {};
const balls = {};
let m = null; // the match being played
let offer = null; // the match you have been offered (the challenge screen is open)
let cooldown = 0;
const rings = [];
let arrow = null;
let bubble = null;
let bubbleT = 0;
const hiddenBalls = [];
const $ = (id) => document.getElementById(id);

export function initMatch(sc, h) {
  scene = sc;
  hooks = h || {};
}
export function inMatch() {
  return !!m;
}
export function currentMatch() {
  return m;
}
export function tickMatchCooldown(dt) {
  if (cooldown > 0) cooldown -= dt;
}

// ---------------------------------------------------------------------------- the challenge
const needed = (sport) => sport.roles.us.length + sport.roles.them.length + (sport.roles.ref ? 1 : 0);
function centreOf(sport) {
  const a = sport.area;
  return { x: (a[0] + a[2]) / 2, z: (a[1] + a[3]) / 2 };
}
// Students who could play: the ones who already play there first, then the closest.
function playersFor(sport) {
  const c = centreOf(sport);
  return freeOutside()
    .map((s) => ({ s, d: Math.hypot(s.x - c.x, s.z - c.z) }))
    .filter((q) => q.d < 42)
    .sort((a, b) => (a.s.home === sport.home ? a.d - 40 : a.d) - (b.s.home === sport.home ? b.d - 40 : b.d))
    .map((q) => q.s);
}

// Standing by the pitch or the court? Returns { sport, enough } (or null).
export function challengeAt(p) {
  if (m || cooldown > 0 || p.hidden || levelOfY(p.y + 0.2) !== 0) return null;
  for (const sport of Object.values(SPORTS)) {
    if (!sport.near(p.x, p.z)) continue;
    return { sport, enough: playersFor(sport).length >= needed(sport) };
  }
  return null;
}

// Pick the teams. Returns what the challenge screen shows.
export function makeOffer(sport) {
  const kids = playersFor(sport).slice(0, needed(sport));
  if (kids.length < needed(sport)) return null;
  // shuffle a little, so it is not always the same students in the same roles
  for (let i = kids.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [kids[i], kids[j]] = [kids[j], kids[i]];
  }
  const us = sport.roles.us.map((role) => ({ s: kids.shift(), role }));
  const them = sport.roles.them.map((role) => ({ s: kids.shift(), role }));
  const ref = sport.roles.ref ? kids.shift() : null;
  const name = (q) => q.s.name + (q.role === 'gk' ? ' (mål)' : '');
  offer = { sport, us, them, ref, names: { us: us.map(name), them: them.map(name), ref: ref ? ref.name : '' } };
  return offer;
}
export function cancelOffer() {
  offer = null;
}

// ---------------------------------------------------------------------------- start and end
// How good the students are. Your team-mates are a bit better than the other team, so a match is
// yours to win; the other team gets a little better every time you beat them (but not by much).
export const SKILL = { them: 0.7, mates: 1.0, spread: 0.1, perWin: 0.01, maxWin: 0.06, comeback: 0.06 };
function skillFor(team) {
  const st = P.progress().stats;
  const wins = (st.footballWins || 0) + (st.basketWins || 0);
  const base = team === 1 ? SKILL.them + Math.min(SKILL.maxWin, wins * SKILL.perWin) : SKILL.mates;
  return base + rand() * SKILL.spread;
}

function makePerson(src, ch, team, role, isPlayer) {
  return {
    src,
    ch,
    team,
    role,
    isPlayer,
    name: isPlayer ? 'Du' : src.name,
    skill: isPlayer ? 1 : skillFor(team),
    x: isPlayer ? player.x : src.x,
    y: 0,
    z: isPlayer ? player.z : src.z,
    vx: 0,
    vz: 0,
    yaw: isPlayer ? player.yaw : src.yaw,
    speed: 0,
    ai: {},
    target: null,
    anchored: false,
    busy: 0,
    touchCD: 0,
    tackleCD: 0,
    headCD: 0,
    stealCD: 0,
    jumpT: -1,
    diving: -1,
    lunge: null,
    poseName: 'idle',
    poseHold: 0,
    poseNew: true,
  };
}

function ballFor(kind) {
  if (!balls[kind]) {
    balls[kind] = new Ball(scene, kind);
    if (hooks.newMesh) hooks.newMesh(balls[kind].mesh);
  }
  const b = balls[kind];
  b.reset();
  b.placed = false;
  b.overhead = false;
  b.show(true);
  return b;
}

export function startMatch() {
  const o = offer;
  offer = null;
  if (!o || m) return false;
  // somebody may have run off while you were reading the rules
  const all = [...o.us.map((q) => q.s), ...o.them.map((q) => q.s), ...(o.ref ? [o.ref] : [])];
  if (all.some((s) => s.state !== 'idle' && s.state !== 'walk')) return false;
  const sport = o.sport;
  m = {
    sport,
    key: sport.key,
    people: [],
    teams: [[], []],
    me: null,
    ref: null,
    ball: ballFor(sport.key),
    score: [0, 0],
    result: null,
    stamina: 1,
    charge: -1,
    meter: null,
    myGoals: 0,
    t: 0,
    pose: setPose,
    say,
    banner,
    vol,
    side: (p, s) => {
      p.ch.poseSide = s;
    },
    onGoal,
    onSave,
    finish,
  };
  // you first, then your team-mates, then the students, then the referee
  const me = makePerson(null, player.ch, 0, 'out', true);
  m.me = me;
  m.teams[0].push(me);
  for (const q of o.us) m.teams[0].push(makePerson(q.s, q.s.ch, 0, q.role, false));
  for (const q of o.them) m.teams[1].push(makePerson(q.s, q.s.ch, 1, q.role, false));
  m.people.push(...m.teams[0], ...m.teams[1]);
  if (o.ref) {
    m.ref = makePerson(o.ref, o.ref.ch, -1, 'ref', false);
    m.people.push(m.ref);
  }
  for (const p of m.people) {
    if (!p.isPlayer) claimStudent(p.src);
    addBib(p.ch, p.role === 'ref' ? REF_COLOR : p.role === 'gk' ? KEEPER_COLOR[p.team] : TEAM_COLOR[p.team]);
    p.ch.poseSide = 0;
  }
  if (hooks.newMesh) for (const p of m.people) hooks.newMesh(p.ch.root);
  // you
  player.vx = player.vy = player.vz = 0;
  player.onGround = true;
  player.sneaking = false;
  player.ch.root.visible = true;
  input.sneakToggle = false;
  // the balls lying around there are put away
  for (const ob of props.knock) {
    if ((ob.type === 'football' || ob.type === 'basketball') && ob.state === 'up' && sport.near(ob.x, ob.z)) {
      ob.state = 'match';
      hiddenBalls.push(ob);
    }
  }
  markers(true);
  camBlend = 0;
  sport.setup(m);
  showHud(true);
  sfx.whistle(0.9);
  return true;
}

// Back to the game (silent: a new game or the menu – no result, no messages).
function endMatch(silent) {
  const mm = m;
  m = null;
  if (!mm) return;
  for (const p of mm.people) {
    removeBib(p.ch);
    p.ch.poseSide = 0;
    if (!p.isPlayer) releaseStudent(p.src);
  }
  // you are back where you stood (on solid ground)
  const me = mm.me;
  let x = me.x;
  let z = me.z;
  if (!isReachable(0, x, z)) {
    const q = reachableNear(0, x, z, 8);
    if (q) {
      x = q.x;
      z = q.z;
    }
  }
  player.x = x;
  player.z = z;
  player.y = 0;
  player.vx = player.vy = player.vz = 0;
  player.onGround = true;
  player.camYaw = player.yaw;
  player.camPitch = 0.3;
  player.pose = 'idle';
  player.poseT = 0;
  mm.ball.show(false);
  mm.ball.owner = null;
  for (const ob of hiddenBalls) if (ob.state === 'match') ob.state = 'up';
  hiddenBalls.length = 0;
  markers(false);
  if (bubble) bubble.visible = false;
  showHud(false);
  input.sneakToggle = false;
  cooldown = COOLDOWN;
  if (!silent && hooks.ended) hooks.ended(mm);
}

// A new game or the main menu while a match is on.
export function abortMatch() {
  offer = null;
  if (m) endMatch(true);
}

// Give up (from the pause menu): it counts as a loss.
export function forfeit() {
  if (!m || m.result) return;
  m.forfeit = true;
  banner('Du gav upp …', 'bad', 1500);
  finish(1);
  m.result.t = END_AFTER - 1.2;
}

// ---------------------------------------------------------------------------- what the sports call
function setPose(p, name, restart, hold) {
  if (!restart && p.poseHold > 0) return;
  if (restart || p.poseName !== name) {
    p.poseName = name;
    p.poseNew = true;
  }
  p.poseHold = restart ? hold || 0 : 0;
}

function say(p, text, dur) {
  if (!p || !text) return;
  if (!p.isPlayer) {
    sayStudent(p.src, text, dur || 1.6);
    return;
  }
  if (!bubble) {
    bubble = makeSprite(1.7, 0.42);
    scene.add(bubble);
  }
  setSpriteText(bubble, text, { size: text.length > 20 ? 30 : 38 });
  bubble.visible = true;
  bubbleT = dur || 1.4;
}

let bannerTimer = 0;
function banner(text, kind, ms) {
  const el = $('mh-banner');
  if (!el) return;
  el.textContent = text;
  el.className = 'show ' + (kind || 'info');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove('show'), ms || 1500);
}

// how loud something is, from how far from the camera it happens
function vol(x, z) {
  const d = Math.hypot(x - camPos.x, z - camPos.z);
  return clamp(1.2 - d / 30, 0.35, 1);
}

function onGoal(team, info) {
  if (info && info.scorer && info.scorer.isPlayer && !info.own) m.myGoals++;
  // a chance to come back: while the students lead, they play a little worse (football: per goal,
  // basketball: per 4 points)
  const lead = m.score[1] - m.score[0];
  const steps = Math.max(0, Math.min(3, m.sport.key === 'football' ? lead : Math.floor(lead / 4)));
  for (const p of m.people) {
    if (p.team !== 1) continue;
    if (p.baseSkill === undefined) p.baseSkill = p.skill;
    p.skill = p.baseSkill - SKILL.comeback * steps;
  }
  if (hooks.goal) hooks.goal(m.sport, team, info || {});
}
function onSave() {}

function finish(winner) {
  if (!m || m.result) return;
  m.result = { winner, t: 0 };
  const won = winner === 0;
  if (won) {
    sfx.cheer(true);
    setTimeout(() => sfx.win(), 400);
  } else sfx.groan();
  const el = $('mh-result');
  if (el) {
    el.className = won ? 'won' : 'lost';
    el.innerHTML = won
      ? `<b>🏆 Ni vann!</b><span>${m.score[0]}–${m.score[1]}</span><em class="plus">+${WIN_COINS.toLocaleString('sv-SE').replace(/\s/g, ' ')} 🪙</em>`
      : `<b>${m.forfeit ? '🏳️ Du gav upp' : '😞 Ni förlorade'}</b><span>${m.score[0]}–${m.score[1]}</span><em class="minus">−${LOSE_COINS} 🪙</em>`;
    el.hidden = false;
  }
  if (hooks.result) hooks.result(m.sport, won, { score: m.score.slice(), goals: m.myGoals, forfeit: !!m.forfeit });
}

// ---------------------------------------------------------------------------- every frame
function controlsFrom(look) {
  const mx = input.moveX;
  const my = input.moveY;
  const len = Math.hypot(mx, my);
  const mag = Math.min(1, len);
  const k = len > 0 ? mag / len : 0;
  // the camera looks along −z, so "up" on the stick is −z
  return {
    wx: mx * k,
    wz: -my * k,
    mag,
    sprint: input.sneakHeld || input.sneakToggle,
    actionDown: !!look.action,
    actionHeld: !!input.actionHeld,
    jumpDown: !!look.jump,
  };
}

export function updateMatch(dt, look) {
  if (!m) return;
  m.t += dt;
  for (const p of m.people) if (p.poseHold > 0) p.poseHold -= dt;
  m.sport.update(m, dt, controlsFrom(look));
  if (!m) return; // the game ended (it cannot really, but just in case)
  separate(m.people, 0.5);
  for (const p of m.people) sync(p);
  placeMarkers(dt);
  hud();
  if (m.result) {
    m.result.t += dt;
    if (m.result.t > END_AFTER) endMatch(false);
  }
}

// The match moves the people; the student and player code draw them.
function sync(p) {
  if (p.isPlayer) {
    player.x = p.x;
    player.z = p.z;
    player.y = p.y;
    player.vx = p.vx;
    player.vz = p.vz;
    player.vy = 0;
    player.yaw = p.yaw;
    player.speed = p.speed;
    player.onGround = true;
    player.sneaking = false;
    if (p.poseNew || player.pose !== p.poseName) {
      player.pose = p.poseName;
      player.poseT = 0;
    }
  } else {
    const s = p.src;
    s.x = p.x;
    s.z = p.z;
    s.y = p.y;
    s.yaw = p.yaw;
    s.speed = p.speed;
    s.pose = p.poseName;
    if (p.poseNew) s.poseRestart = true;
  }
  p.poseNew = false;
}

// ---------------------------------------------------------------------------- rings and arrow
function markers(on) {
  if (on) {
    if (!arrow) {
      arrow = makeArrow();
      scene.add(arrow);
    }
    arrow.visible = true;
    let i = 0;
    for (const p of m.people) {
      if (p.role === 'ref') continue;
      if (!rings[i]) {
        rings[i] = makeRing(0xffffff, 0.95);
        scene.add(rings[i]);
      }
      rings[i].material.color.set(p.isPlayer ? '#fff36b' : TEAM_COLOR[p.team]);
      rings[i].visible = true;
      rings[i].userData.p = p;
      i++;
    }
    for (; i < rings.length; i++) rings[i].visible = false;
  } else {
    if (arrow) arrow.visible = false;
    for (const r of rings) {
      r.visible = false;
      r.userData.p = null;
    }
  }
}
function placeMarkers(dt) {
  for (const r of rings) {
    const p = r.userData.p;
    if (!p) continue;
    r.position.set(p.x, 0.02, p.z);
  }
  if (arrow) {
    const me = m.me;
    arrow.position.set(me.x, me.y + player.ch.H + 0.45 + Math.sin(m.t * 5) * 0.06, me.z);
  }
  if (bubble && bubble.visible) {
    bubbleT -= dt;
    bubble.position.set(player.x, player.y + player.ch.H + 0.8, player.z);
    bubble.scale.set(1.7 * 2, 0.42 * 2, 1);
    if (bubbleT <= 0) bubble.visible = false;
  }
}

// ---------------------------------------------------------------------------- camera
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const want = new THREE.Vector3();
const wantLook = new THREE.Vector3();
let camBlend = 0;
const DEG = Math.PI / 180;

// The sport says where the camera should be (for a wide screen); on narrow screens it pulls back.
export function matchCamera(camera, dt) {
  if (!m) return;
  const c = m.sport.camera(m);
  if (camBlend === 0) {
    camPos.copy(camera.position);
    camera.getWorldDirection(want);
    camLook.copy(camPos).addScaledVector(want, 8);
  }
  const k = camBlend < 1 ? Math.min(1, dt * 2.2) : Math.min(1, dt * 4);
  camBlend = Math.min(1, camBlend + dt * 0.8);
  // how much wider the view has to be than on a 16:10 screen (a phone held upright gets a
  // narrower view that follows the ball – the whole width would make everybody tiny)
  const t = Math.tan((c.fov / 2) * DEG);
  const need = t * Math.min(2, 1.6 / Math.max(0.3, camera.aspect));
  let fov = c.fov;
  let back = 1;
  if (need > t) {
    const maxT = Math.tan(40 * DEG);
    fov = (2 * Math.atan(Math.min(need, maxT))) / DEG;
    if (need > maxT) back = Math.min(1.7, need / maxT);
  }
  wantLook.set(c.lx, c.ly, c.lz);
  want.set(c.x, c.y, c.z).sub(wantLook).multiplyScalar(back).add(wantLook);
  // the school is behind the camera (its wall is at z = 0): go up instead of into it
  if (want.z > -0.4) {
    want.y += (want.z + 0.4) * 0.9;
    want.z = -0.4;
  }
  camPos.lerp(want, k);
  camLook.lerp(wantLook, k);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  if (Math.abs(camera.fov - fov) > 0.05) {
    camera.fov += (fov - camera.fov) * k;
    camera.updateProjectionMatrix();
  }
}

// ---------------------------------------------------------------------------- HUD
const shown = {};
function setText(id, text, html) {
  if (shown[id] === text) return;
  shown[id] = text;
  const el = $(id);
  if (!el) return;
  if (html) el.innerHTML = text;
  else el.textContent = text;
}

function showHud(on) {
  document.body.classList.toggle('in-match', on);
  const hudEl = $('match-hud');
  if (hudEl) hudEl.hidden = !on;
  for (const k of Object.keys(shown)) delete shown[k];
  if (on) {
    setText('mh-us', m.sport.key === 'football' ? 'Ditt lag' : 'Ni');
    setText('mh-them', 'Eleverna');
    $('mh-result').hidden = true;
    $('mh-banner').className = '';
    $('btn-sneak').textContent = 'Spurt';
    $('btn-sneak').classList.remove('active');
  } else {
    $('mh-meter').hidden = true;
    $('btn-action').textContent = 'BU!';
    $('btn-jump').textContent = 'Hoppa';
    $('btn-sneak').textContent = 'Smyg';
    $('btn-sneak').classList.remove('active');
  }
}

function hud() {
  const b = m.sport.board(m);
  setText('mh-score', `${m.score[0]} – ${m.score[1]}`);
  setText('mh-clock', b.clock);
  setText('mh-sub', b.sub);
  const ctl = m.result ? { action: '…', jump: '…', keys: '' } : m.sport.controls(m);
  setText('mh-keys', ctl.keys, true);
  setText('btn-action', ctl.action);
  setText('btn-jump', ctl.jump);
  const meter = $('mh-meter');
  if (m.meter) {
    meter.hidden = false;
    meter.classList.toggle('timing', !!m.meter.sweet);
    const fill = meter.querySelector('.fill');
    fill.style.width = Math.round(clamp(m.meter.v, 0, 1) * 100) + '%';
    const sweet = meter.querySelector('.sweet');
    if (m.meter.sweet) {
      sweet.style.left = m.meter.sweet[0] * 100 + '%';
      sweet.style.width = (m.meter.sweet[1] - m.meter.sweet[0]) * 100 + '%';
    }
  } else if (!meter.hidden) meter.hidden = true;
  const st = $('mh-stamina').firstElementChild;
  const w = Math.round(m.stamina * 100) + '%';
  if (st.style.width !== w) st.style.width = w;
  $('mh-stamina').classList.toggle('low', m.stamina < 0.25);
}

// For tests in the browser console.
export const matchDebug = {
  get m() {
    return m;
  },
  get offer() {
    return offer;
  },
  challengeAt,
  makeOffer,
  startMatch,
  forfeit,
  abortMatch,
  finish: (w) => m && finish(w),
};
