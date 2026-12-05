// The rules: money, score, wanted stars, scaring, pranks, hiding, getting caught, winning and losing.
import * as THREE from '../lib/three.min.js';
import { player, updatePlayer, setPlayerPose, teleport, resetPlayer, RADIUS, angleDiff } from './player.js';
import { staff, DEFS, ROLE_MULT, updateStaff, alertAll, noise, canBeScared, isBusy, scare, activate, afterCatch, setCaughtState, resetStaff, level as staffLevel, say, tellOn, loseTrack } from './staff.js';
import { props, knockablesNear, clearOccupancy, restoreOccupancy, setUprightMatrix } from './props.js';
import { topple, resetKnocked } from './physics.js';
import { refreshArea, reachableNear, isReachable } from './nav.js';
import { losClear, roomName, roomAt, levelOfY, world } from './world.js';
import { updateStudents, resetStudents, intrude, chasingStudents, endStudentChase, changingRoomExit, studentsNear, canScareStudent, studentAware, studentBusy, studentNoticed, scareStudent, sayStudent, shoveDone, loseStudents, studentsForMap, GIRLS_ROOM } from './students.js';
import { nearBag, takeBag, resetBags } from './disguise.js';
import { LEVEL_H as H } from './map.js';
import { input, consume, releaseLock, requestLock, resetInput } from './input.js';
import * as ui from './ui.js';
import { sfx, setChase, speak, audioState } from './audio.js';
import { scareBurst, dustBurst, floatText, clearFx } from './fx.js';
import { submitScore, topScores, savedName } from './leaderboard.js';
import * as fun from './fun.js';
import * as P from './progress.js';
import { inMatch, updateMatch, challengeAt, makeOffer, abortMatch, tickMatchCooldown, WIN_COINS, LOSE_COINS } from './match.js';

// ------------------------------------------------------------------ the numbers from the rules
export const START_COINS = 2000;
export const COIN_EVERY = 1; // every second …
export const COIN_AMOUNT = 2; // … +2 coins
export const SCORE_EVERY = 1; // +1 score every second
export const KNOCK_COINS = 500;
export const KNOCK_SCORE = 500;
export const CAUGHT_COINS = 1000;
export const CAUGHT_SCORE = 2500;
export const WIN_TENTHS = 50; // 5.0 stars
const KNOCK_SPEED = 3.0; // faster than this and you knock things over (sneaking is 2.2)
const SCARE_RANGE = 2.7;
const GRACE = 4; // seconds after being caught when nobody can catch you
const INTRUDE_TENTHS = 10; // walking into the girls' changing room: one whole star …
const INTRUDE_COOLDOWN = 40; // … at most once every 40 seconds
const THROWN_COINS = 300; // caught by the girls and thrown out
const THROWN_SCORE = 500;
// Scaring a student gives points (no stars – they are not staff), more for a better scare.
const KID_SCORE = { locker: 240, wc: 240, corner: 180, distracted: 150, sneak: 120, face: 80 };
const SHOVE_SCORE = 150; // a student you scared caught up with you and gave you a shove

const SCARE = {
  locker: { base: 0.8, name: 'Skåpskräck!' },
  wc: { base: 0.8, name: 'Toaskräck!' },
  corner: { base: 0.6, name: 'Hörnskräck!' },
  distracted: { base: 0.5, name: 'Mitt i jobbet!' },
  sneak: { base: 0.4, name: 'Bakifrån!' },
  face: { base: 0.25, name: 'BU!' },
  whoopee: { base: 0.5, name: 'Prutt-kudde!' },
  salt: { base: 0.5, name: 'Salt i kaffet!' },
};

const RESPAWNS = [
  { L: 1, x: 14.5, z: 21, yaw: 0 },
  { L: 2, x: 13.8, z: 20, yaw: -Math.PI / 2 },
  { L: 3, x: 35, z: 16, yaw: 0 },
  { L: 0, x: 3.5, z: 30, yaw: Math.PI },
  { L: 2, x: 40, z: 24, yaw: 0 },
  { L: 1, x: 25, z: 28, yaw: Math.PI },
  { L: 0, x: 26, z: 36, yaw: 0 },
  { L: 3, x: 52, z: 18, yaw: Math.PI / 2 },
];

export const game = {
  state: 'menu',
  coins: START_COINS,
  score: 0,
  tenths: 0,
  time: 0,
  coinAcc: 0,
  scoreAcc: 0,
  scares: 0,
  pranks: 0,
  knocks: 0,
  caught: 0,
  graceT: 0,
  caughtT: 0,
  catcher: null,
  unhiddenAt: -1e9,
  unhiddenKind: 'locker',
  reason: '',
  lastResult: null,
  noiseT: 0,
  earned: 0, // money earned this round (goes to the piggy bank when the round ends)
  banked: true,
};

const fmt = (n) => Math.round(n).toLocaleString('sv-SE').replace(/ /g, ' ').replace('-', '−');
const starStr = (t) => (t / 10).toFixed(1).replace('.', ',');

// ------------------------------------------------------------------ economy
export function tickEconomy(realDt) {
  // real time, only while the game runs (paused time does not count)
  const dt = Math.min(realDt, 1);
  game.time += dt;
  game.coinAcc += dt;
  game.scoreAcc += dt;
  while (game.coinAcc >= COIN_EVERY) {
    game.coinAcc -= COIN_EVERY;
    game.coins += COIN_AMOUNT;
    game.earned += COIN_AMOUNT;
  }
  while (game.scoreAcc >= SCORE_EVERY) {
    game.scoreAcc -= SCORE_EVERY;
    game.score += 1;
  }
}

// Take money. Returns false if the player went bankrupt (and the game is lost).
export function spend(amount, reason) {
  game.coins -= amount;
  if (game.coins < 0) {
    lose(reason);
    return false;
  }
  return true;
}

export function addCoins(n) {
  game.coins += n;
  if (n > 0) game.earned += n;
}

// ------------------------------------------------------------------ the piggy bank
// Everything earned in the round goes into the piggy bank when it ends (once per round). mult 2 = a win.
function bankRound(mult) {
  if (game.banked) return 0;
  game.banked = true;
  const n = Math.max(0, Math.round(game.earned * mult));
  P.addBank(n);
  const st = P.progress().stats;
  st.banked = (st.banked || 0) + n;
  P.save();
  return n;
}
// Leaving a round early (menu or "start over"): you still keep what you earned.
export function quitRound() {
  if (game.state !== 'playing' && game.state !== 'caught' && game.state !== 'paused') return 0;
  return bankRound(1);
}
export function pendingBank() {
  return game.banked ? 0 : Math.max(0, Math.round(game.earned));
}
export function addScore(n) {
  game.score += n;
}
// set by main.js: world position -> screen position (for flying stars)
export const view = { project: null };

export function addStars(tenths) {
  if (game.state !== 'playing' && game.state !== 'caught') return;
  const before = game.tenths;
  game.tenths = Math.min(WIN_TENTHS, game.tenths + Math.max(0, Math.round(tenths)));
  if (game.tenths > before) sfx.star();
  updateActivation(true);
  if (game.tenths >= WIN_TENTHS) win();
}

// Who is hunting you depends on the wanted level.
export function shouldBeActive(def, tenths) {
  return def.tier === 0 || tenths > def.tier * 10;
}
function updateActivation(announce) {
  for (const s of staff) {
    if (!s.active && shouldBeActive(s.def, game.tenths)) {
      activate(s, player);
      if (announce) {
        ui.toast(`⚠️ <b>${s.def.name}</b> jagar dig också nu!`, 'bad', 3200);
        sfx.alert();
      }
    }
  }
}

// ------------------------------------------------------------------ start / end
export function newGame() {
  abortMatch();
  game.state = 'playing';
  game.coins = START_COINS;
  game.score = 0;
  game.tenths = 0;
  game.time = 0;
  game.coinAcc = 0;
  game.scoreAcc = 0;
  game.scares = game.pranks = game.knocks = game.caught = 0;
  game.graceT = 0;
  game.caughtT = 0;
  game.catcher = null;
  game.unhiddenAt = -1e9;
  game.reason = '';
  game.lastResult = null;
  game.earned = 0;
  game.banked = false;
  player.perk = P.perk();
  resetKnocked((o) => {
    setUprightMatrix(o);
    restoreOccupancy(o);
    refreshArea(o.L, o.x, o.z, 1.2);
  });
  for (const st of props.stations) {
    st.armed = false;
    st.cooldown = 0;
    if (st.prop) st.prop.visible = false;
  }
  resetPlayer();
  resetStaff();
  resetStudents();
  resetBags();
  player.disguise = null;
  game.kidChaseToastT = 0;
  game.inGirls = false;
  game.intrudeCD = 0;
  updateActivation(false);
  resetInput();
  clearFx();
  ui.resetMissionsView();
  fun.startRun();
  ui.clearToasts();
  ui.resetHUD();
  ui.showCaught(false);
  ui.showHidden(null);
  setChase(0);
  input.enabled = true;
}

function endGame() {
  abortMatch();
  input.enabled = false;
  resetInput();
  releaseLock();
  setChase(0);
  ui.showCaught(false);
  ui.showHidden(null);
  ui.setPrompt('');
}

export function win() {
  if (game.state === 'won' || game.state === 'lost') return;
  game.state = 'won';
  endGame();
  sfx.win();
  game.lastResult = { score: game.score, coins: game.coins, tenths: game.tenths, time: game.time };
  const extra = fun.onWin(snapshot());
  extra.piggy = bankRound(2);
  extra.doubled = true;
  extra.bank = P.bank();
  setTimeout(() => {
    ui.showHUD(false);
    ui.showWin(snapshot(), savedName());
    ui.setEndExtra('win', Object.assign(extra, { achievements: fun.run.newAchievements, missions: fun.run.missionsDone, crayons: fun.run.crayons }));
    topScores(8).then((d) => ui.renderBoard('win-board', d));
  }, 900);
}

export function lose(reason) {
  if (game.state === 'won' || game.state === 'lost') return;
  game.state = 'lost';
  game.reason = reason;
  endGame();
  sfx.lose();
  const extra = fun.onLose(snapshot());
  extra.piggy = bankRound(1);
  extra.bank = P.bank();
  setTimeout(() => {
    ui.showHUD(false);
    ui.showLose(snapshot(), reason);
    ui.setEndExtra('lose', Object.assign(extra, { achievements: fun.run.newAchievements, missions: fun.run.missionsDone, crayons: fun.run.crayons }));
  }, 700);
}

function snapshot() {
  return { score: game.score, coins: game.coins, tenths: game.tenths, time: game.time, scares: game.scares, pranks: game.pranks, knocks: game.knocks, caught: game.caught };
}

let saving = false;
export async function saveScore(name) {
  if (!game.lastResult || saving) return;
  saving = true;
  try {
    const r = await submitScore(name, game.lastResult.score);
    ui.saveResult(r.online ? `Sparat, ${r.name}! Du finns nu på topplistan.` : `Sparat på den här enheten, ${r.name}! (Topplistan online gick inte att nå just nu.)`, true);
    const d = await topScores(8);
    ui.renderBoard('win-board', d, { name: r.name, score: Math.round(game.lastResult.score) });
    game.lastResult = null; // one save per win
  } catch (e) {
    ui.saveResult('Skriv ett snällt namn (1–12 tecken).', false);
  }
  saving = false;
}

// ------------------------------------------------------------------ knocking things over
const nearList = [];
function checkKnock() {
  if (player.hidden || game.state !== 'playing') return;
  nearList.length = 0;
  knockablesNear(levelOfY(player.y + 0.2), player.x, player.z, nearList);
  for (const o of nearList) {
    if (o.state !== 'up') continue;
    if (o.y > player.y + 1.45 || o.y + o.cat.h < player.y + 0.08) continue;
    const hw = o.fw / 2;
    const hd = o.fd / 2;
    const cx = Math.max(o.x - hw, Math.min(player.x, o.x + hw));
    const cz = Math.max(o.z - hd, Math.min(player.z, o.z + hd));
    const dx = player.x - cx;
    const dz = player.z - cz;
    const d = Math.hypot(dx, dz);
    if (d >= RADIUS + 0.05) continue;
    const fast = player.speed > KNOCK_SPEED || (!player.onGround && Math.abs(player.vy) > 2.5);
    if (fast) {
      knock(o);
      if (game.state !== 'playing') return;
    } else if (d > 1e-4) {
      // gently bump into it: it does not fall, it just stops you
      player.x = cx + (dx / d) * (RADIUS + 0.05);
      player.z = cz + (dz / d) * (RADIUS + 0.05);
    }
  }
}

export function knock(o) {
  if (o.state !== 'up') return; // only once per object
  o.state = 'down';
  clearOccupancy(o);
  refreshArea(o.L, o.x, o.z, 1.2);
  let dx = player.vx;
  let dz = player.vz;
  if (Math.hypot(dx, dz) < 0.5) {
    dx = o.x - player.x;
    dz = o.z - player.z;
  }
  topple(o, dx, dz, Math.max(2, player.speed));
  game.knocks++;
  sfx.crash(o.knock.size);
  dustBurst(o.x, o.y, o.z, o.knock.size !== 'small');
  // the rules: −500 coins, −500 score, stars by size, and every pursuer knows where you are
  const ok = spend(KNOCK_COINS, `Du välte ${o.knock.label} och hade inte råd att betala (−500 🪙).`);
  game.score -= KNOCK_SCORE;
  sfx.coinLoss();
  if (!ok) return;
  ui.toast(`💥 Du välte ${o.knock.label}! <span class="minus">−500 🪙</span> <span class="minus">−500 poäng</span> <span class="plus">+${starStr(Math.round(o.knock.stars * 10))} ★</span>`, 'bad');
  fun.onKnock(o);
  alertAll(player);
  addStars(Math.round(o.knock.stars * 10));
}

// ------------------------------------------------------------------ scaring
function awareOf(s, now) {
  if (s.active) return s.susp >= 0.6;
  return s.visible && now - (s.becameVisibleAt || now) > 1500;
}

function scareCandidate(range) {
  const now = performance.now();
  let best = null;
  for (const s of staff) {
    if (Math.abs(s.y - player.y) > 1.3) continue;
    const dx = player.x - s.x;
    const dz = player.z - s.z;
    const d = Math.hypot(dx, dz);
    if (d > (range || SCARE_RANGE)) continue;
    const L = levelOfY(Math.min(s.y, player.y) + 0.2);
    if (!losClear(L, s.x, s.z, player.x, player.z)) continue;
    if (!canBeScared(s)) {
      if (!best) best = { s, kind: null, why: s.scareCD > 0 && s.state !== 'scared' ? 'är redan på helspänn' : 'är upptagen av att vara rädd' , d };
      continue;
    }
    const cos = d > 0.01 ? (-Math.sin(s.yaw) * dx + -Math.cos(s.yaw) * dz) / d : 1;
    const behind = cos < -0.25;
    const justOut = now - game.unhiddenAt < 1600;
    const appeared = s.visible && now - (s.becameVisibleAt || 0) < 1200;
    const aware = awareOf(s, now);
    let kind = null;
    let why = '';
    if (justOut) kind = game.unhiddenKind;
    else if (s.state === 'chase' || s.state === 'alerted') {
      if (appeared && !behind) kind = 'corner';
      else why = 'jagar dig – göm dig och överraska hen!';
    } else if (isBusy(s) && !aware) kind = 'distracted';
    else if (behind && !aware) kind = 'sneak';
    else if (appeared) kind = 'corner';
    else if (!aware) kind = 'face';
    else why = 'har redan sett dig';
    const value = kind ? rewardTenths(s, kind) : -1;
    if (!best || value > (best.value || -1)) best = { s, kind, why, d, value };
  }
  return best;
}

function rewardTenths(s, kind) {
  const base = SCARE[kind].base;
  const fresh = Math.max(0.4, 1 - 0.2 * s.scaredCount);
  let v = base * ROLE_MULT[s.def.role] * fresh;
  if (!player.onGround && kind !== 'whoopee' && kind !== 'salt') v += 0.1 * ((player.perk && player.perk.jump) || 1);
  return Math.max(1, Math.round(v * 10));
}

function doScare(c) {
  const s = c.s;
  const tenths = rewardTenths(s, c.kind);
  const jump = !player.onGround;
  scare(s, c.kind, player);
  setPlayerPose('boo');
  game.scares++;
  sfx.boo();
  setTimeout(() => sfx.scream(s.def.voice, 1), 120);
  scareBurst(s.x, s.y + s.ch.H + 0.2, s.z);
  const pts = fun.onScare(s, c.kind, jump, tenths);
  ui.toast(`👻 <b>${SCARE[c.kind].name}</b> ${s.def.name}${jump ? ' (hopp-bonus!)' : ''} <span class="plus">+${starStr(tenths)} ★ +${pts} poäng</span>`, 'good');
  if (fun.run.combo >= 2) sfx.combo(fun.run.combo);
  flyFrom(s, tenths);
  addStars(tenths);
}

// The students see the way the staff do: once a kid has noticed you, the scare is gone.
function kidCandidate(range) {
  const now = performance.now();
  const justOut = now - game.unhiddenAt < 1600;
  let best = null;
  for (const { s, d } of studentsNear(player, range || SCARE_RANGE)) {
    if (!canScareStudent(s)) {
      if (!best) best = { s, kind: null, why: s.state === 'scared' || s.state === 'shock' ? 'är redan skraj' : 'är på sin vakt efter förra skräcken', d, value: -1 };
      continue;
    }
    const dx = player.x - s.x;
    const dz = player.z - s.z;
    const cos = d > 0.01 ? (-Math.sin(s.yaw) * dx + -Math.cos(s.yaw) * dz) / d : 1;
    const behind = cos < -0.25;
    const aware = studentAware(s);
    const appeared = s.sees && s.seesT < 1.2;
    let kind = null;
    let why = '';
    if (justOut) kind = game.unhiddenKind;
    else if (s.state === 'chase') {
      if (appeared && !behind) kind = 'corner';
      else why = 'jagar dig – göm dig och överraska hen!';
    } else if (studentBusy(s) && !aware) kind = 'distracted';
    else if (behind && !aware) kind = 'sneak';
    else if (appeared) kind = 'corner';
    else if (!aware) kind = 'face';
    else why = 'har redan sett dig';
    const value = kind ? KID_SCORE[kind] : -1;
    if (!best || value > best.value) best = { s, kind, why, d, value };
  }
  return best;
}

function doScareStudent(c) {
  const s = c.s;
  const pts = KID_SCORE[c.kind] || KID_SCORE.face;
  scareStudent(s, player);
  setPlayerPose('boo');
  sfx.boo();
  setTimeout(() => sfx.scream(1.65 + Math.random() * 0.35, 0.85), 120);
  scareBurst(s.x, s.y + s.ch.H + 0.2, s.z);
  addScore(pts);
  fun.onStudentScare(s);
  ui.toast(`👻 <b>${SCARE[c.kind].name}</b> Du skrämde <b>${s.name}</b>! <span class="plus">+${pts} poäng</span>`, 'good', 2000);
  // a scream – staff close by come and have a look
  noise(s.x, s.z, s.y, 9, 0.3);
}

// A student you scared caught up with you: a shove, some points gone, and you are even.
function onShove(s) {
  if (game.state !== 'playing') return;
  // in their own changing room the girls throw you out instead
  if (game.inGirls && s.home === 'girls') return onThrowOut(s);
  game.score -= SHOVE_SCORE;
  sfx.step(false, 1.6);
  sfx.coinLoss();
  dustBurst(player.x, player.y + 0.1, player.z);
  floatText(player.x, player.y + 2, player.z, '!', '#ff6b6b');
  noise(player.x, player.z, player.y, 8, 0.3);
  ui.toast(`😤 <b>${s.name}</b> hann ifatt och knuffade dig – nu är ni kvitt! <span class="minus">−${SHOVE_SCORE} poäng</span>`, 'bad', 3000);
  fun.onThrown(); // caught up with: that is not "getting away"
  shoveDone(s, player); // (and maybe off to tell a teacher)
}

// A student told a teacher where you are (one chase in ten ends like that).
function onTell(s) {
  if (game.state !== 'playing') return;
  const t = tellOn(player, s);
  if (!t) return;
  sayStudent(s, `${t.def.short}! Kolla där borta!`, 2.4);
  ui.toast(`🗣️ <b>${s.name}</b> skvallrade för ${t.def.name} var du är!`, 'bad', 3400);
  sfx.alert();
}

function onStudentChase(s) {
  if (game.state !== 'playing' || s.chaseKind !== 'grudge') return;
  const now = performance.now();
  if (now - (game.kidChaseToastT || 0) < 4000) return;
  game.kidChaseToastT = now;
  ui.toast(`😠 <b>${s.name}</b> känner igen dig och jagar dig! Hen ger upp efter 15 sekunder.`, 'bad', 2600);
}

// ------------------------------------------------------------------ gym bags: change clothes
// A gym bag in the changing rooms: put on the clothes in it and the staff need twice as long to
// see that it is you. The first one who does sees through it – then you wear your own again.
function changeClothes(b) {
  const seer = staff.find((s) => s.state === 'chase' && s.visible);
  if (seer) {
    ui.toast(`😬 Inte nu – ${seer.def.name} ser dig! Skaka av dig hen först.`, 'bad');
    return;
  }
  const outfit = takeBag(b);
  player.disguise = outfit;
  if (view.dress) view.dress(outfit);
  // whoever was after you but did not see you change is looking for somebody else now
  loseTrack(player);
  loseStudents(player);
  sfx.hide();
  dustBurst(player.x, player.y + 0.2, player.z, true);
  fun.onDisguise(outfit);
  ui.toast(`🎽 Du bytte om till <b>${outfit.name}</b>! Personalen behöver <b>dubbelt så lång tid</b> på sig att känna igen dig.`, 'good', 3600);
}

// A pursuer worked out who you are (or caught you): the disguise is gone.
function seeThrough(s, quiet) {
  if (!player.disguise) return;
  player.disguise = null;
  if (view.dress) view.dress(null);
  dustBurst(player.x, player.y + 0.2, player.z);
  if (quiet) return;
  ui.toast(`🕵️ <b>${s.def.name}</b> såg igenom förklädnaden – det är ju du!`, 'bad', 3200);
}

function flyFrom(s, tenths) {
  if (!view.project) return;
  const q = view.project(s.x, s.y + s.ch.H, s.z);
  if (q) ui.flyStars(q.x, q.y, Math.max(1, Math.round(tenths / 2)));
}

function onPrank(s, st) {
  if (game.state !== 'playing' && game.state !== 'caught') return;
  const kind = st.prank === 'coffee' ? 'salt' : 'whoopee';
  const tenths = rewardTenths(s, kind);
  scare(s, kind, null);
  game.pranks++;
  game.scares++;
  const d = Math.hypot(s.x - player.x, s.z - player.z) + Math.abs(s.y - player.y) * 6;
  const vol = Math.max(0.15, 1 - d / 30);
  if (kind === 'whoopee') sfx.fart(vol);
  else sfx.spit(vol);
  setTimeout(() => sfx.scream(s.def.voice, vol * 0.8), 300);
  scareBurst(s.x, s.y + s.ch.H, s.z);
  const pts = fun.onPrank(s, kind, tenths);
  ui.toast(`😂 <b>${SCARE[kind].name}</b> ${s.def.name} gick på det! <span class="plus">+${starStr(tenths)} ★ +${pts} poäng</span>`, 'good', 3200);
  flyFrom(s, tenths);
  addStars(tenths);
}

// ------------------------------------------------------------------ pranks
const prankMat = {
  whoopee: new THREE.MeshLambertMaterial({ color: 0xff5fa2 }),
  salt: new THREE.MeshLambertMaterial({ color: 0xffffff }),
};
function nearPrank() {
  const L = levelOfY(player.y + 0.2);
  let best = null;
  let bd = 1.5;
  for (const st of props.stations) {
    if (!st.prank || st.armed || st.L !== L) continue;
    const d = Math.min(Math.hypot(st.x - player.x, st.z - player.z), Math.hypot(st.ax - player.x, st.az - player.z));
    if (d < bd) {
      bd = d;
      best = st;
    }
  }
  return best;
}
function armPrank(st, scene) {
  if (st.cooldown > 0) {
    ui.toast(`Vänta lite – de är misstänksamma här just nu (${Math.ceil(st.cooldown)} s).`, 'info');
    return;
  }
  if (staff.some((s) => s.station === st && s.state === 'work')) {
    ui.toast('Någon sitter redan där!', 'info');
    return;
  }
  st.armed = true;
  if (!st.prop) {
    let mesh;
    if (st.prank === 'chair') {
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.06, 14), prankMat.whoopee);
      mesh.scale.set(1, 1, 0.8);
      mesh.position.set(st.x, st.L * H + (st.seat ? st.seat.cat.h * 0.52 : 0.47), st.z);
    } else {
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.12, 8), prankMat.salt);
      mesh.position.set(st.x - Math.sin(st.yaw) * 0.45, st.L * H + 0.98, st.z - Math.cos(st.yaw) * 0.45);
    }
    scene.add(mesh);
    st.prop = mesh;
  }
  st.prop.visible = true;
  sfx.prank();
  ui.toast(st.prank === 'chair' ? '🎈 Prutt-kudden ligger på stolen. Vänta tills någon sätter sig …' : '🧂 Du hällde salt i kaffet. Vänta tills någon tar en kopp …', 'info', 3400);
}

// ------------------------------------------------------------------ hiding
function nearHide() {
  const L = levelOfY(player.y + 0.2);
  let best = null;
  let bd = 1.3;
  for (const h of props.hides) {
    if (h.L !== L) continue;
    const d = Math.min(Math.hypot(h.ex - player.x, h.ez - player.z), Math.hypot(h.x - player.x, h.z - player.z) - 0.4);
    if (d < bd) {
      bd = d;
      best = h;
    }
  }
  return best;
}
function hide(h) {
  // anyone chasing who can see you right now saw where you went
  for (const s of staff) if (s.state === 'chase' && s.visible) s.sawHide = h;
  player.hidden = h;
  player.x = h.x;
  player.z = h.z;
  player.vx = player.vz = 0;
  player.camYaw = h.yaw;
  sfx.hide();
  ui.showHidden(h.name);
  ui.setVignette('hidden-view');
  fun.onHide(h);
}
function unhide(quiet) {
  const h = player.hidden;
  if (!h) return;
  player.hidden = null;
  player.x = h.ex;
  player.z = h.ez;
  player.yaw = h.yaw;
  player.camYaw = h.yaw;
  player.ch.root.visible = true;
  ui.showHidden(null);
  ui.setVignette('');
  if (quiet) return;
  sfx.hide();
  game.unhiddenAt = performance.now();
  game.unhiddenKind = h.kind === 'wc' ? 'wc' : 'locker';
  // jump out at someone close by
  const c = scareCandidate(3.4);
  if (c && c.kind) return doScare(c);
  const k = kidCandidate(3.4);
  if (k && k.kind) doScareStudent(k);
}

// ------------------------------------------------------------------ the action button
let sceneRef = null;
function onAction() {
  if (player.hidden) {
    unhide(false);
    return;
  }
  const c = scareCandidate();
  if (c && c.kind) return doScare(c);
  const st = nearPrank();
  if (st) return armPrank(st, sceneRef);
  const b = nearBag(player);
  if (b) return changeClothes(b);
  const h = nearHide();
  if (h) return hide(h);
  const ch = challengeAt(player);
  if (ch && ch.enough) return challenge(ch.sport);
  const kid = kidCandidate();
  if (kid && kid.kind) return doScareStudent(kid);
  if (ch) {
    ui.toast(`${ch.sport.icon} Det är för få elever här för en match just nu – kom tillbaka sen!`, 'info');
    return;
  }
  if (c && !c.kind) {
    ui.toast(`😬 ${c.s.def.name} ${c.why}`, 'info');
    return;
  }
  if (kid) {
    studentNoticed(kid.s);
    ui.toast(`😬 ${kid.s.name} ${kid.why}`, 'info');
    return;
  }
  // a loud BU! into thin air – the hunters hear it
  setPlayerPose('boo');
  sfx.boo();
  floatText(player.x, player.y + 2, player.z, '!', '#ffcc33');
  noise(player.x, player.z, player.y, 10, 0.4);
}

function promptText() {
  if (player.hidden) return '<kbd>E</kbd> Hoppa ut!';
  const c = scareCandidate();
  if (c && c.kind) return `<kbd>E</kbd> <span data-scare>Skräm ${c.s.def.short}</span> – ${SCARE[c.kind].name} <span class="bonus">+${starStr(c.value)} ★</span>`;
  const st = nearPrank();
  if (st) return st.prank === 'chair' ? '<kbd>E</kbd> Lägg en prutt-kudde på stolen' : '<kbd>E</kbd> Häll salt i kaffet';
  const b = nearBag(player);
  if (b) return `<kbd>E</kbd> <span data-scare>Ta gympapåsen och byt om</span> 🎽 <span class="bonus">svårare att känna igen</span>`;
  const h = nearHide();
  if (h) return `<kbd>E</kbd> Göm dig i ${h.name}`;
  const ch = challengeAt(player);
  if (ch && ch.enough) return `<kbd>E</kbd> <span data-scare>Utmana eleverna i ${ch.sport.label} ${ch.sport.icon}</span> <span class="bonus">vinst +${fmt(WIN_COINS)} 🪙</span> · förlust −${LOSE_COINS} 🪙`;
  const kid = kidCandidate();
  if (kid && kid.kind) return `<kbd>E</kbd> <span data-scare>Skräm ${kid.s.name}</span> – ${SCARE[kid.kind].name} <span class="bonus">+${kid.value} poäng</span>`;
  if (ch) return `${ch.sport.icon} För få elever här för en match just nu`;
  if (c && !c.kind) return `${c.s.def.short} ${c.why}`;
  if (kid) return `${kid.s.name} ${kid.why}`;
  return '';
}

// ------------------------------------------------------------------ matches against the students
// Challenge the students on the pitch or at the hoop (match.js plays the match). Win: +1 000 coins,
// lose: −500. You have to be able to pay, and nobody may be chasing you.
function challenge(sport) {
  if (staff.some((s) => s.state === 'chase') || chasingStudents().length) {
    ui.toast('😬 Inte nu – du är jagad! Skaka av dig dem först.', 'bad');
    return;
  }
  if (game.coins < LOSE_COINS) {
    ui.toast(`🪙 Du behöver minst ${LOSE_COINS} pengar för att utmana – förlorar du kostar det ${LOSE_COINS}.`, 'info', 3000);
    return;
  }
  const o = makeOffer(sport);
  if (!o) {
    ui.toast(`${sport.icon} Det är för få elever här för en match just nu.`, 'info');
    return;
  }
  if (!pause()) return;
  sfx.click();
  ui.openChallenge(o, { win: fmt(WIN_COINS), lose: fmt(LOSE_COINS) });
}

const matchName = (sport) => sport.title.toLowerCase() + 'en';
export const matchHooks = {
  result(sport, won, info) {
    if (game.state !== 'playing' && game.state !== 'caught') return;
    const st = P.progress().stats;
    const sc = `${info.score[0]}–${info.score[1]}`;
    if (won) {
      addCoins(WIN_COINS);
      ui.toast(`🏆 <b>Ni vann ${matchName(sport)}</b> med ${sc}! <span class="plus">+${fmt(WIN_COINS)} 🪙</span>`, 'good', 4600);
    } else {
      sfx.coinLoss();
      const ok = spend(LOSE_COINS, `Du förlorade ${matchName(sport)} och hade inte råd att betala (−${LOSE_COINS} 🪙).`);
      if (!ok) return;
      ui.toast(`${info.forfeit ? '🏳️ Du gav upp' : '😞 Ni förlorade'} ${matchName(sport)} med ${sc}. <span class="minus">−${LOSE_COINS} 🪙</span>`, 'bad', 4600);
    }
    st.matches = (st.matches || 0) + 1;
    if (won) {
      if (sport.key === 'football') st.footballWins = (st.footballWins || 0) + 1;
      else st.basketWins = (st.basketWins || 0) + 1;
    }
    P.save();
    fun.onMatch(sport.key, won, info);
  },
  goal(sport, team, info) {
    if (team === 0 && info.scorer && info.scorer.isPlayer && !info.own) fun.onMatchGoal(sport.key, info);
  },
  ended() {
    // a moment to get going again before anybody can catch you
    game.graceT = Math.max(game.graceT, 2);
  },
};

// ------------------------------------------------------------------ the wrong changing room
// Every player person is a boy, so the girls' changing room is the wrong one: walking in gives a
// star (the whole school hears the screams) and the girls in there chase you out.
function checkChangingRoom(dt) {
  if (game.intrudeCD > 0) game.intrudeCD -= dt;
  const L = levelOfY(player.y + 0.2);
  const r = L === 0 && !player.hidden ? roomAt(0, player.x, player.z) : null;
  const inside = !!r && r.id === GIRLS_ROOM;
  if (inside && !game.inGirls) {
    const girls = intrude(player);
    fun.onIntrude(girls.length);
    if (girls.length) {
      sfx.scream(1.8, 1);
      setTimeout(() => sfx.scream(2.0, 0.8), 220);
      if (girls.length > 2) setTimeout(() => sfx.scream(1.65, 0.7), 420);
    }
    if (game.intrudeCD <= 0) {
      game.intrudeCD = INTRUDE_COOLDOWN;
      ui.toast(`🚺 <b>Fel omklädningsrum!</b> ${girls.length ? 'Tjejerna skriker och jagar dig!' : 'Tänk om någon kommer …'} <span class="plus">+${starStr(INTRUDE_TENTHS)} ★</span>`, 'bad', 3400);
      if (girls.length) flyFrom(girls[0], INTRUDE_TENTHS);
      alertAll(player);
      addStars(INTRUDE_TENTHS);
    } else if (girls.length) ui.toast('🚺 Tjejerna känner igen dig – UT!', 'bad', 2200);
  }
  game.inGirls = inside;
}

// A girl caught you: out you go, into the corridor (and it costs a little).
function onThrowOut(s) {
  if (game.state !== 'playing') return;
  const q = changingRoomExit(player.x, player.z);
  endStudentChase(true, player);
  if (q) teleport(q.x, 0, q.z, q.yaw);
  game.inGirls = false;
  game.graceT = Math.max(game.graceT, 1.2);
  fun.onThrown();
  sfx.door(true, 1);
  sfx.coinLoss();
  noise(player.x, player.z, player.y, 10, 0.4);
  const ok = spend(THROWN_COINS, `${s.name} kastade ut dig ur tjejernas omklädningsrum och du hade inte råd med böterna (−300 🪙).`);
  game.score -= THROWN_SCORE;
  if (!ok) return;
  ui.toast(`🚪 <b>${s.name}</b> kastade ut dig ur tjejernas omklädningsrum! <span class="minus">−${THROWN_COINS} 🪙</span> <span class="minus">−${THROWN_SCORE} poäng</span>`, 'bad', 3400);
}

// ------------------------------------------------------------------ getting caught
function onCatch(s, pulledOut) {
  if (game.state !== 'playing' || game.graceT > 0) return;
  game.state = 'caught';
  game.caughtT = 0;
  game.catcher = s;
  game.caught++;
  fun.onCaught();
  seeThrough(s, true);
  if (player.hidden) unhide(true);
  player.frozen = true;
  player.vx = player.vz = 0;
  ui.setPrompt('');
  setCaughtState(s);
  ui.showCaught(true, (pulledOut ? `${s.def.name} drog ut dig ur gömstället!` : `${s.def.name} fångade dig!`), s.lastLine || '');
  sfx.caught();
  speakFor(s, s.lastLine || '');
  // the penalty – exactly once per capture
  const ok = spend(CAUGHT_COINS, `${s.def.name} fångade dig och du hade inte råd med böterna (−1 000 🪙).`);
  game.score -= CAUGHT_SCORE;
  if (!ok) return;
  ui.toast(`🚨 Fångad av ${s.def.short}! <span class="minus">−1 000 🪙</span> <span class="minus">−2 500 poäng</span>`, 'bad', 3400);
}

function respawn() {
  for (const r of RESPAWNS) {
    if (r.checked) continue;
    r.checked = true;
    if (!isReachable(r.L, r.x, r.z)) {
      const q = reachableNear(r.L, r.x, r.z, 8);
      if (q) Object.assign(r, { x: q.x, z: q.z });
    }
  }
  let best = RESPAWNS[0];
  let bestD = -1;
  for (const r of RESPAWNS) {
    let m = Infinity;
    for (const s of staff) {
      if (!s.active) continue;
      const d = Math.hypot(s.x - r.x, s.z - r.z) + Math.abs(staffLevel(s) - r.L) * 40;
      m = Math.min(m, d);
    }
    if (m > bestD) {
      bestD = m;
      best = r;
    }
  }
  teleport(best.x, best.L * H, best.z, best.yaw);
  player.frozen = false;
  setPlayerPose('idle');
  afterCatch(game.catcher);
  endStudentChase(false);
  game.catcher = null;
  game.graceT = GRACE;
  game.state = 'playing';
  ui.showCaught(false);
  ui.toast(`Du fick gå därifrån – nu till ${roomName(best.L, best.x, best.z)}. Spring!`, 'info', 3000);
}

// ------------------------------------------------------------------ frame update
let stepTimer = new Map();
// what the staff are told about you during a match: nothing to see, nowhere near
const OFF_FIELD = { x: -100, y: -100, z: -100, vx: 0, vy: 0, vz: 0, hidden: { L: 9 }, sneaking: true, speed: 0, perk: {} };
export function update(dt, realDt, scene) {
  sceneRef = scene;
  const now = performance.now();
  if (game.state === 'playing' || game.state === 'caught') tickEconomy(realDt);
  if (game.state !== 'playing' && game.state !== 'caught') return;

  const look = consume();
  if (inMatch()) {
    // a match is on: the match moves you; the staff do not see you (you are busy playing)
    if (game.graceT > 0) game.graceT -= dt;
    updateMatch(dt, look);
    updateStaff(dt, OFF_FIELD, now, true);
    updateStudents(dt, OFF_FIELD, now, true);
    fun.updateFun(dt, true);
    ui.setPrompt('');
    return;
  }
  tickMatchCooldown(dt);
  if (game.state === 'caught') {
    game.caughtT += dt;
    const s = game.catcher;
    if (s) {
      const fx = s.x - player.x;
      const fz = s.z - player.z;
      const want = Math.atan2(-fx, -fz);
      player.yaw += angleDiff(want, player.yaw) * Math.min(1, dt * 6);
      player.camYaw += angleDiff(want, player.camYaw) * Math.min(1, dt * 3);
    }
    updatePlayer(dt, { dx: 0, dy: 0, jump: false });
    updateStaff(dt, player, now, true);
    updateStudents(dt, player, now, true);
    if (game.caughtT > 2.8 && game.state === 'caught') respawn();
    return;
  }

  if (game.graceT > 0) game.graceT -= dt;
  const wasPose = player.pose;
  if ((wasPose === 'boo' && player.poseT > 0.6) || (wasPose !== 'boo' && wasPose !== 'idle')) setPlayerPose('idle');
  const ev = updatePlayer(dt, look);
  checkKnock();
  if (game.state !== 'playing') return;
  // noises the hunters can hear
  game.noiseT -= dt;
  if (ev.step) {
    sfx.step(player.sneaking);
    if (!player.sneaking && game.noiseT <= 0) {
      noise(player.x, player.z, player.y, 6.5, 0.22);
      game.noiseT = 0.8;
    }
  }
  if (ev.landed) {
    sfx.step(false, 1.4);
    noise(player.x, player.z, player.y, 5, 0.2);
  }
  if (look.action) onAction();
  if (game.state !== 'playing') return;
  for (const st of props.stations) if (st.cooldown > 0) st.cooldown -= dt;
  updateStaff(dt, player, now, game.graceT > 0);
  updateStudents(dt, player, now, game.graceT > 0);
  checkChangingRoom(dt);
  if (game.state !== 'playing') return;
  // staff footsteps
  for (const s of staff) {
    if (s.speed < 0.5 || Math.abs(s.y - player.y) > 2) continue;
    const d = Math.hypot(s.x - player.x, s.z - player.z);
    if (d > 14) continue;
    const t = (stepTimer.get(s) || 0) + dt * s.speed;
    if (t > 1.3) {
      sfx.step(false, Math.max(0, 1 - d / 14) * (s.state === 'chase' ? 1.3 : 0.8));
      stepTimer.set(s, 0);
    } else stepTimer.set(s, t);
  }
  fun.updateFun(dt, true);
  if (game.state !== 'playing') return;
  ui.setPrompt(promptText());
}

// HUD bits that change every frame
export function hudInfo() {
  const L = levelOfY(player.y + 0.2);
  const chasers = [];
  let chase = 0;
  for (const s of staff) {
    if (!s.active) continue;
    let cls = '';
    let text = s.def.short + ' patrullerar';
    if (s.state === 'chase') {
      cls = 'hunt';
      text = s.def.short + ' jagar dig!';
      chase = 1;
    } else if (['search', 'alerted', 'investigate'].includes(s.state)) {
      cls = 'search';
      text = s.def.short + (s.state === 'alerted' ? ' är på väg!' : ' letar …');
      chase = Math.max(chase, 0.45);
    } else if (s.state === 'scared') text = s.def.short + ' är skraj';
    chasers.push({ cls, text, icon: s.def.icon });
  }
  const kids = chasingStudents();
  if (kids.length) {
    const girls = kids.every((s) => s.chaseKind === 'girls');
    const text = kids.length === 1 ? `${kids[0].name} jagar dig!` : girls ? 'Tjejerna jagar dig!' : `${kids.length} elever jagar dig!`;
    chasers.unshift({ cls: 'hunt', text, icon: girls ? '👧' : '🧒' });
    chase = 1;
  }
  if (player.disguise) {
    // how close the nearest pursuer who can see you is to recognising you
    let w = null;
    for (const s of staff) if (s.active && s.visible && s.state !== 'chase' && s.susp > 0.25 && (!w || s.susp > w.susp)) w = s;
    chasers.unshift(w ? { cls: 'disguise warn', text: `${w.def.short} börjar känna igen dig …`, icon: '🎽' } : { cls: 'disguise', text: `Förklädd: ${player.disguise.name}`, icon: '🎽' });
  }
  return { L, chasers, chase };
}

export function speakFor(s, text) {
  if (!audioState.voices) return;
  const d = Math.hypot(s.x - player.x, s.z - player.z);
  if (d > 16 || Math.abs(s.y - player.y) > 2) return;
  speak(text.replace(/[!?]+/g, '!'), s.def.voice, Math.max(0.3, 1 - d / 16));
}

export const gameHooks = {
  onCatch,
  onThrowOut,
  onShove,
  onTell,
  onStudentChase,
  onSeeThrough: (s) => seeThrough(s, false),
  onPrank,
  onSay: (s, text) => speakFor(s, text),
  onChaseStart: (s) => {
    if (s.def.id === 'kvist') {
      const d = Math.hypot(s.x - player.x, s.z - player.z);
      sfx.whistle(Math.max(0.3, 1 - d / 25));
    }
    if (game.state === 'playing') sfx.alert();
  },
};

export function pause() {
  if (game.state !== 'playing' && game.state !== 'caught') return false;
  game.prevState = game.state;
  game.state = 'paused';
  input.enabled = false;
  resetInput();
  releaseLock();
  setChase(0);
  return true;
}
export function resume() {
  if (game.state !== 'paused') return;
  game.state = game.prevState || 'playing';
  input.enabled = true;
  requestLock();
}

export function staffForMap() {
  return [...studentsForMap(), ...staff.map((s) => ({ x: s.x, z: s.z, L: staffLevel(s), color: s.def.color, hunting: s.state === 'chase' }))];
}

// For automated tests and debugging in the browser console.
export const debug = { fun, knock, addStars, checkChangingRoom, onThrowOut, doScareStudent, kidCandidate, hudInfo: () => hudInfo(), changeClothes, seeThrough, onShove, onTell, nearBag, spend, onCatch, scareCandidate, doScare, hide, unhide, nearHide, nearPrank, armPrank: (st) => armPrank(st, sceneRef), onPrank, world, DEFS, say, shouldBeActive };
void THREE;
