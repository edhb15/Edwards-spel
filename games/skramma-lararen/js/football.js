// Football on the schoolyard pitch: you and two students (one in goal) against three students,
// with a student as referee. Two halves of 1½ minutes, throw-ins, corners, goal kicks, free kicks
// and penalties. A draw goes to golden goal.
//
// The match module (match.js) owns the people and the camera; this file has the rules, the ball
// and how everybody plays. Teams: 0 = yours, 1 = the students.
import { YARD } from './map.js';
import { sfx } from './audio.js';
import { G, clamp, rand, pick, dist, yawTo, gauss, steer, runTo, faceYaw, lookAt, rollAhead, laneBlocked } from './sportkit.js';

const P = YARD.pitch;
const MX = (P.x0 + P.x1) / 2;
const MZ = (P.z0 + P.z1) / 2;
const R = 0.11; // the ball
const LINE = [P.x0, P.x1]; // goal lines
const POST_X = [P.x0 + 0.1, P.x1 - 0.1]; // the posts stand just inside the line (see props.js)
const POST_Z = 1.55;
const POST_R = 0.045;
const BAR_Y = 2.05;
const NET_D = 1.05; // how deep the net is
const BOX_D = 4.2; // penalty area (painted in yard.js)
const BOX_HW = 4.5;
const PEN_D = 3.1;
const HALF = 90;
const GOLDEN = 90;
const BALL = { bounce: 0.55, skid: 0.86, roll: 0.9, rollDrag: 0.3, drag: 0.05 };
const RUN = 4.7; // you
const SPRINT = 6.1;
const AI_RUN = 4.35; // the students (times their skill)

const LINES = {
  goal: ['MÅÅÅL!', 'JAAA!', 'Mitt i krysset!', 'Vilken bomb!', 'Såg ni den?!'],
  conceded: ['Nej!', 'Åh nej …', 'Målvakten sov!', 'Kom igen nu!'],
  save: ['Tagen!', 'Inte idag!', 'Ha!', 'Min boll!'],
  foul: ['Frispark!', 'Det där var en fula!', 'Ojoj – frispark!'],
  penalty: ['STRAFF!', 'Straffspark!'],
  call: ['Passa!', 'Hit!', 'Jag är fri!'],
  tackleWon: ['Snodd!', 'Tack för bollen!', 'Ha!'],
};

const dirOf = (m, t) => (m.fb.defSide[t] === 0 ? 1 : -1); // which way the team attacks (in x)
const attackSide = (m, t) => 1 - m.fb.defSide[t];
const outfield = (m, t) => m.teams[t].filter((p) => p.role !== 'gk');
const keeperOf = (m, t) => m.teams[t].find((p) => p.role === 'gk');
function inBox(side, x, z) {
  if (Math.abs(z - MZ) > BOX_HW) return false;
  return side === 0 ? x < P.x0 + BOX_D && x > P.x0 - 1.5 : x > P.x1 - BOX_D && x < P.x1 + 1.5;
}
function nearestOf(list, x, z) {
  let best = null;
  let bd = Infinity;
  for (const o of list) {
    const d = Math.hypot(o.x - x, o.z - z);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return { o: best, d: bd };
}
const clock = (s) => {
  const t = Math.max(0, Math.ceil(s));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
};

// ---------------------------------------------------------------------------- the match
export const football = {
  key: 'football',
  home: 'pitch',
  icon: '⚽',
  label: 'fotboll',
  title: 'Fotbollsmatch',
  roles: { us: ['gk', 'out'], them: ['gk', 'out', 'out'], ref: true },
  area: [P.x0 - 1.6, P.z0 - 1.4, P.x1 + 1.6, P.z1 + 1.4],
  near: (x, z) => x > P.x0 - 2 && x < P.x1 + 2 && z > P.z0 - 2 && z < P.z1 + 2,
  rules: [
    '3 mot 3 med målvakter: du och två elever mot tre elever. En elev är domare.',
    'Två halvlekar på 1½ minut. Blir det lika: förlängning där nästa mål vinner.',
    'Inkast, hörnor, målsparkar och frisparkar – tacklar du bakifrån kan det bli frispark (eller straff!).',
  ],
  keys: '<kbd>E</kbd> skjut (håll = hårdare, sikta med <kbd>W</kbd>/<kbd>S</kbd>) · <kbd>Space</kbd> passa · <kbd>Shift</kbd> spurta · utan boll: <kbd>E</kbd> tackla, <kbd>Space</kbd> hoppa/nicka',
  setup,
  update,
  camera,
  board,
  controls,
};

function setup(m) {
  m.fb = {
    defSide: [0, 1], // team 0 defends the west goal in the first half
    half: 1,
    clock: HALF,
    golden: false,
    phase: 'lineup',
    phaseT: 0,
    kickTeam: 0,
    firstKick: 0,
    restart: null,
    pending: [],
    shot: null,
    pass: null,
    lastTeam: -1,
    koLock: false,
    koT: 0,
    call: 0,
    chaser: [null, null],
    likely: 0,
    inGoal: -1,
    all: m.people.filter((p) => p.role !== 'ref'),
  };
  for (const t of [0, 1]) outfield(m, t).forEach((p, i) => (p.ai.lane = i));
  for (const p of m.people) {
    p.ai.think = rand() * 0.3;
    p.ai.zoff = gauss() * 0.8;
    p.diving = -1;
    p.headCD = 0;
  }
  lineup(m, 0);
}

// Everybody to their places for a kick-off.
function lineup(m, kickTeam) {
  const fb = m.fb;
  fb.phase = 'lineup';
  fb.phaseT = 0;
  fb.kickTeam = kickTeam;
  fb.restart = null;
  fb.shot = null;
  fb.pass = null;
  fb.inGoal = -1;
  fb.throwIn = false;
  fb.pending.length = 0;
  m.ball.owner = null;
  m.ball.held = false;
  m.ball.placed = false;
  m.ball.overhead = false;
  m.ball.set(MX, R, MZ);
  for (const t of [0, 1]) {
    const a = dirOf(m, t);
    const gx = LINE[m.fb.defSide[t]];
    const gk = keeperOf(m, t);
    if (gk) gk.target = { x: gx + a * 0.8, z: MZ };
    outfield(m, t).forEach((p, i) => {
      if (t === kickTeam) p.target = i === 0 ? { x: MX - a * 0.34, z: MZ } : { x: MX - a * 2.6, z: MZ - 3 };
      else p.target = { x: MX - a * 4.4, z: MZ + (i === 0 ? 2.4 : -2.4) };
    });
  }
  for (const p of m.people) {
    p.busy = 0;
    p.diving = -1;
    p.lunge = null;
    p.anchored = false;
    p.ai.hold = 0;
  }
  if (m.ref) m.ref.target = { x: MX + 1.5, z: P.z1 - 1.3 };
}

// ---------------------------------------------------------------------------- every frame
function update(m, dt, c) {
  const fb = m.fb;
  fb.phaseT += dt;
  if (fb.call > 0) fb.call -= dt;
  for (const p of m.people) {
    if (p.touchCD > 0) p.touchCD -= dt;
    if (p.tackleCD > 0) p.tackleCD -= dt;
    if (p.headCD > 0) p.headCD -= dt;
    if (p.busy > 0) p.busy -= dt;
    if (p.jumpT >= 0) {
      p.jumpT += dt;
      p.y = Math.sin((Math.PI * Math.min(p.jumpT, 0.5)) / 0.5) * 0.38;
      if (p.jumpT >= 0.5) {
        p.jumpT = -1;
        p.y = 0;
      }
    }
    if (p.diving >= 0) p.diving += dt;
  }
  for (let i = fb.pending.length - 1; i >= 0; i--) {
    const q = fb.pending[i];
    q.t -= dt;
    if (q.t <= 0) {
      fb.pending.splice(i, 1);
      q.fn();
    }
  }
  m.meter = null;
  switch (fb.phase) {
    case 'lineup':
      doLineup(m, dt);
      break;
    case 'ready':
      doReady(m, dt);
      break;
    case 'play':
      doPlay(m, dt, c);
      break;
    case 'dead':
      doDead(m, dt, c);
      break;
    case 'restart':
      doRestart(m, dt, c);
      break;
    case 'celebrate':
      doCelebrate(m, dt);
      break;
    case 'break':
    case 'over':
      doPause(m, dt);
      break;
  }
  if (m.ref) refStep(m, dt);
  for (const p of m.people) {
    p.x = clamp(p.x, P.x0 - 0.8, P.x1 + 0.8);
    p.z = clamp(p.z, P.z0 - 0.9, P.z1 + 0.9);
    // nobody walks into the goals
    if (Math.abs(p.z - MZ) < POST_Z + 0.3) {
      if (p.x < P.x0 + 0.12) p.x = P.x0 + 0.12;
      if (p.x > P.x1 - 0.12) p.x = P.x1 - 0.12;
    }
  }
}

function doLineup(m, dt) {
  const fb = m.fb;
  let all = true;
  for (const p of m.people) {
    if (!p.target) continue;
    const done = runTo(p, p.target.x, p.target.z, 5.6, dt);
    if (!done) all = false;
    if (p.speed < 0.5) lookAt(p, MX, MZ, dt, 6);
    m.pose(p, p.role === 'gk' ? 'keeper' : 'idle');
  }
  ballStep(m, dt);
  if (all || fb.phaseT > 4) {
    for (const p of m.people) {
      if (!p.target) continue;
      p.x = p.target.x;
      p.z = p.target.z;
      p.vx = p.vz = 0;
      p.speed = 0;
    }
    fb.phase = 'ready';
    fb.phaseT = 0;
  }
}

function doReady(m, dt) {
  const fb = m.fb;
  const kicker = outfield(m, fb.kickTeam)[0];
  for (const p of m.people) {
    steer(p, 0, 0, dt, 10);
    lookAt(p, MX, MZ, dt, 8);
    m.pose(p, p.role === 'gk' ? 'keeper' : 'idle');
  }
  m.ball.set(MX, R, MZ);
  m.ball.sync();
  if (fb.phaseT > 1.1) {
    sfx.whistle(0.9);
    fb.phase = 'play';
    fb.phaseT = 0;
    fb.koLock = true;
    fb.koT = 0;
    m.ball.owner = kicker;
    m.ball.lastTouch = kicker;
    fb.lastTeam = kicker.team;
    kicker.ai.think = 0.5 + rand() * 0.4;
    m.say(m.ref, 'Avspark!', 1.4);
  }
}

function doPlay(m, dt, c) {
  const fb = m.fb;
  fb.clock -= dt;
  if (fb.koLock) {
    fb.koT += dt;
    if (fb.koT > 3 || Math.hypot(m.ball.x - MX, m.ball.z - MZ) > 1) fb.koLock = false;
  }
  chasers(m);
  for (const p of fb.all) {
    if (p.isPlayer) playerCtl(m, p, dt, c);
    else if (p.role === 'gk') aiKeeper(m, p, dt);
    else aiOut(m, p, dt);
  }
  ballStep(m, dt);
  if (fb.phase === 'play' && fb.clock <= 0) endOfTime(m);
}

function doDead(m, dt, c) {
  // the ball is out (or a foul): it rolls on for a moment while everybody stops
  const fb = m.fb;
  fb.clock -= dt;
  for (const p of fb.all) {
    if (p.isPlayer) playerCtl(m, p, dt, c, true);
    else {
      steer(p, 0, 0, dt, 5);
      lookAt(p, m.ball.x, m.ball.z, dt, 5);
      m.pose(p, p.role === 'gk' ? 'keeper' : 'idle');
    }
  }
  ballStep(m, dt);
  if (fb.phaseT > 1.0) beginRestart(m);
}

function doPause(m, dt) {
  const fb = m.fb;
  for (const p of fb.all) {
    steer(p, 0, 0, dt, 5);
    if (fb.phase === 'over' && m.result) m.pose(p, m.result.winner === p.team ? 'celebrate' : m.result.winner < 0 ? 'idle' : 'sad');
    else m.pose(p, 'idle');
  }
  ballStep(m, dt);
  if (fb.phase === 'break' && fb.phaseT > 2.8) {
    if (fb.half === 1) {
      fb.half = 2;
      fb.defSide = [fb.defSide[1], fb.defSide[0]];
      fb.clock = HALF;
      m.banner('2:a halvlek – lagen byter sida', 'info', 1800);
      lineup(m, 1 - fb.firstKick);
    } else {
      fb.golden = true;
      fb.clock = GOLDEN;
      lineup(m, rand() < 0.5 ? 0 : 1);
    }
  }
}

function doCelebrate(m, dt) {
  const fb = m.fb;
  const team = fb.goalTeam;
  const scorer = fb.scorer;
  for (const p of fb.all) {
    if (p.team === team && p.role !== 'gk' && scorer && scorer.team === team && p !== scorer) {
      // run to the one who scored
      if (Math.hypot(scorer.x - p.x, scorer.z - p.z) > 1.1) runTo(p, scorer.x, scorer.z, 4.5, dt);
      else steer(p, 0, 0, dt, 6);
      m.pose(p, 'celebrate');
    } else if (p.team === team) {
      steer(p, 0, 0, dt, 5);
      m.pose(p, 'celebrate');
    } else {
      steer(p, 0, 0, dt, 4);
      m.pose(p, 'sad');
    }
  }
  if (scorer && scorer.team === team && !scorer.isPlayer) {
    // the scorer runs off towards the corner flag
    const a = dirOf(m, team);
    runTo(scorer, clamp(scorer.x + a * 2, P.x0 + 1, P.x1 - 1), scorer.z < MZ ? P.z0 + 1 : P.z1 - 1, 3.5, dt);
  }
  ballStep(m, dt);
  if (fb.phaseT > 3.2) {
    if (fb.golden) end(m, team);
    else lineup(m, 1 - team);
  }
}

// ---------------------------------------------------------------------------- you
// noBall: the ball is not in play – you can only run.
function playerCtl(m, p, dt, c, noBall) {
  const fb = m.fb;
  const b = m.ball;
  if (p.lunge) {
    // sliding in
    p.lunge.t -= dt;
    p.x += p.lunge.vx * dt;
    p.z += p.lunge.vz * dt;
    p.vx = p.lunge.vx;
    p.vz = p.lunge.vz;
    p.speed = Math.hypot(p.vx, p.vz);
    if (!p.lunge.done && fb.phase === 'play') {
      const fx = p.x + (p.lunge.vx / 6.5) * 0.35;
      const fz = p.z + (p.lunge.vz / 6.5) * 0.35;
      if (Math.hypot(b.x - fx, b.z - fz) < 0.55 && b.y < 0.6) {
        p.lunge.done = true;
        const own = b.owner;
        if (own && own.team !== p.team) resolveTackle(m, p, own);
        else if (!own) gainBall(m, p, false);
      }
    }
    if (p.lunge.t <= 0) p.lunge = null;
    return;
  }
  if (p.busy > 0) {
    steer(p, 0, 0, dt, 6);
    return;
  }
  const have = b.owner === p && !noBall;
  let speed = RUN;
  if (c.sprint && m.stamina > 0.04 && c.mag > 0.2) {
    speed = SPRINT;
    m.stamina = Math.max(0, m.stamina - dt * 0.24);
  } else m.stamina = Math.min(1, m.stamina + dt * (c.mag > 0.2 ? 0.08 : 0.16));
  if (have) speed *= 0.9;
  if (m.charge >= 0) speed *= 0.55;
  steer(p, c.wx * speed, c.wz * speed, dt, have ? 7 : 9);
  if (c.mag < 0.1) lookAt(p, b.x, b.z, dt, 5);
  m.pose(p, 'idle');
  if (noBall) {
    m.charge = -1;
    return;
  }
  if (have) {
    if (c.actionDown && m.charge < 0) m.charge = 0;
    if (m.charge >= 0) {
      m.charge += dt;
      m.meter = { v: power(m.charge) };
      if (!c.actionHeld || m.charge > 1.1) {
        const pw = power(m.charge);
        m.charge = -1;
        shoot(m, p, pw, Math.abs(c.wz) > 0.3 ? c.wz * 1.35 : null, false);
      }
    } else if (c.jumpDown) {
      const r = bestPassTarget(m, p, c.mag > 0.3 ? c.wx : -Math.sin(p.yaw), c.mag > 0.3 ? c.wz : -Math.cos(p.yaw));
      if (r) passTo(m, p, r, dist(p, r) > 14);
      else kickAhead(m, p, 9);
    }
    return;
  }
  m.charge = -1;
  if (c.actionDown) {
    const own = b.owner;
    if (own && own.team === p.team) {
      fb.call = 1.4;
      m.pose(p, 'callBall', true, 0.6);
      m.say(p, pick(LINES.call), 1.2);
    } else {
      // slide in towards the ball
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      const fx = d < 3 ? dx / d : -Math.sin(p.yaw);
      const fz = d < 3 ? dz / d : -Math.cos(p.yaw);
      p.lunge = { vx: fx * 6.5, vz: fz * 6.5, t: 0.28, done: false };
      p.busy = 0.62;
      p.yaw = yawTo(fx, fz);
      m.pose(p, 'tackle', true, 0.75);
      sfx.step(false, 0.8);
    }
  }
  if (c.jumpDown && p.jumpT < 0) p.jumpT = 0;
}
function power(t) {
  return clamp(0.3 + (t / 0.85) * 0.7, 0.3, 1);
}

// ---------------------------------------------------------------------------- kicking the ball
function kick(m, p, vx, vy, vz, hard) {
  const b = m.ball;
  const fb = m.fb;
  b.owner = null;
  b.held = false;
  b.vx = vx;
  b.vy = vy;
  b.vz = vz;
  b.lastTouch = p;
  fb.lastTeam = p.team;
  fb.pass = null;
  fb.shot = null;
  p.touchCD = 0.35;
  m.pose(p, 'kick', true, 0.45);
  sfx.kick(m.vol(b.x, b.z), hard);
}

// A shot at the goal. aimZ: how far from the middle of the goal (null = away from the keeper).
function shoot(m, p, pw, aimZ, ai, penalty) {
  const fb = m.fb;
  const b = m.ball;
  const side = attackSide(m, p.team);
  const gx = LINE[side];
  const gk = keeperOf(m, 1 - p.team);
  let tz;
  if (aimZ === null || aimZ === undefined) {
    const away = gk ? (gk.z > MZ ? -1 : 1) : rand() < 0.5 ? -1 : 1;
    tz = MZ + away * (0.6 + rand() * 0.75);
  } else tz = MZ + clamp(aimZ, -1.4, 1.4);
  const dx = gx - b.x;
  const dz = tz - b.z;
  const d = Math.hypot(dx, dz);
  const opps = m.teams[1 - p.team].filter((o) => o.role !== 'gk');
  const pressed = nearestOf(opps, p.x, p.z).d < 1.3;
  const err = (0.016 + 0.045 * pw * pw + 0.003 * d + (pressed ? 0.03 : 0)) * (ai ? 1.2 / p.skill : 1);
  const ang = Math.atan2(dz, dx) + gauss() * err;
  const v = 9 + pw * 14;
  const ty = clamp(0.2 + pw * pw * 1.25 + gauss() * 0.3 * pw + (ai ? gauss() * 0.15 : 0), 0.15, 3.2);
  const t = Math.max(0.15, d / v);
  const vy = (ty - b.y + 0.5 * G * t * t) / t;
  kick(m, p, Math.cos(ang) * v, clamp(vy, 0, 9), Math.sin(ang) * v, pw > 0.7);
  fb.shot = { team: p.team, by: p, side, t: 0 };
  // a penalty: the keeper has to guess
  if (penalty && gk) {
    const g = rand();
    const guess = g < 0.42 ? -1 : g < 0.84 ? 1 : 0;
    if (guess) startDive(m, gk, MZ + guess * 1.1);
    gk.ai.guess = guess;
  }
}

// A pass along the ground (or a lofted one) that arrives at the receiver's feet.
function passTo(m, p, r, lofted) {
  const b = m.ball;
  const lead = clamp(dist(p, r) / 9, 0.25, 1.2);
  let tx = clamp(r.x + r.vx * lead, P.x0 + 0.5, P.x1 - 0.5);
  let tz = clamp(r.z + r.vz * lead, P.z0 + 0.5, P.z1 - 0.5);
  if (r.role === 'gk') {
    tx = r.x;
    tz = r.z;
  }
  passToPoint(m, p, tx, tz, lofted);
  m.fb.pass = { to: r, from: p };
  r.ai.expect = 1.5;
}
function passToPoint(m, p, tx, tz, lofted) {
  const b = m.ball;
  const dx = tx - b.x;
  const dz = tz - b.z;
  const d = Math.max(0.5, Math.hypot(dx, dz));
  const err = gauss() * (0.03 + (p.isPlayer ? 0 : 0.02 / p.skill));
  const ang = Math.atan2(dz, dx) + err;
  if (lofted) {
    const t = 0.55 + d * 0.055;
    const vh = (d / t) * 1.04;
    kick(m, p, Math.cos(ang) * vh, 0.5 * G * t, Math.sin(ang) * vh, d > 14);
  } else {
    const v = clamp(Math.sqrt(12 + 5.2 * d), 5, 15.5);
    kick(m, p, Math.cos(ang) * v, 0.4, Math.sin(ang) * v, false);
  }
}
function kickAhead(m, p, d) {
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  passToPoint(m, p, p.x + fx * d, p.z + fz * d, false);
}

// Who to pass to: dirX/dirZ is where you point (or the way the team attacks).
function bestPassTarget(m, p, dirX, dirZ) {
  const opps = m.teams[1 - p.team];
  const dl = Math.hypot(dirX, dirZ) || 1;
  let best = null;
  let bs = -Infinity;
  for (const r of m.teams[p.team]) {
    if (r === p) continue;
    const dx = r.x - p.x;
    const dz = r.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 1.8) continue;
    let s = ((dx * dirX + dz * dirZ) / (d * dl)) * 6;
    s -= Math.abs(d - 9) * 0.25;
    if (r.role === 'gk') s -= 5;
    s += Math.min(nearestOf(opps, r.x, r.z).d, 4);
    if (laneBlocked(p.x, p.z, r.x, r.z, opps, 0.7)) s -= 4;
    s += (r.x - p.x) * dirOf(m, p.team) * 0.12;
    if (s > bs) {
      bs = s;
      best = r;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------- the ball
function ballStep(m, dt) {
  const fb = m.fb;
  const b = m.ball;
  if (b.owner) carry(m, b.owner, dt);
  else if (!b.placed) {
    const px = b.x;
    const py = b.y;
    const pz = b.z;
    const hit = b.fly(dt, BALL);
    if (hit > 1.5) sfx.bounce(m.vol(b.x, b.z) * Math.min(1, hit / 7), false);
    goalFrames(m);
    if (fb.phase === 'play') {
      keeperSaves(m, px, py, pz);
      if (!b.owner) touches(m);
    }
    if (fb.shot) fb.shot.t += dt;
  }
  if (fb.phase === 'play') rules(m);
  b.sync();
}

function carry(m, p, dt) {
  const b = m.ball;
  if (b.held) {
    // in the keeper's hands (or over the head for a throw-in)
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const over = b.overhead;
    b.x = p.x + fx * (over ? -0.05 : 0.28);
    b.z = p.z + fz * (over ? -0.05 : 0.28);
    b.y = (over ? 1.72 : 0.95) * (p.ch ? p.ch.H / 1.45 : 1) + p.y;
    b.vx = p.vx;
    b.vz = p.vz;
    b.vy = 0;
    return;
  }
  // at the feet, a little ahead of the way you run
  const sp = Math.hypot(p.vx, p.vz);
  let fx;
  let fz;
  if (sp > 0.5) {
    fx = p.vx / sp;
    fz = p.vz / sp;
  } else {
    fx = -Math.sin(p.yaw);
    fz = -Math.cos(p.yaw);
  }
  const off = 0.36 + Math.min(sp, 6) * 0.035;
  const k = Math.min(1, dt * 14);
  b.x += (p.x + fx * off - b.x) * k;
  b.z += (p.z + fz * off - b.z) * k;
  b.y = R;
  b.vy = 0;
  b.vx = p.vx;
  b.vz = p.vz;
}

// Posts, crossbar and the nets.
function goalFrames(m) {
  const b = m.ball;
  const fb = m.fb;
  for (const side of [0, 1]) {
    const px = POST_X[side];
    if (Math.abs(b.x - px) > 1.6 || Math.abs(b.z - MZ) > 2.4 || b.y > 2.8) continue;
    let hit = 0;
    for (const sz of [-POST_Z, POST_Z]) hit = Math.max(hit, b.hitSegment(px, 0, MZ + sz, px, BAR_Y, MZ + sz, POST_R, 0.6));
    hit = Math.max(hit, b.hitSegment(px, BAR_Y, MZ - POST_Z, px, BAR_Y, MZ + POST_Z, POST_R, 0.6));
    if (hit > 2) {
      sfx.rim(m.vol(b.x, b.z) * 0.8);
      if (fb.shot && fb.phase === 'play') m.banner(b.y > BAR_Y - 0.2 ? 'I ribban!' : 'I stolpen!', 'info', 1200);
    }
    if (fb.inGoal !== side) continue;
    // in the net: it stops the ball
    const back = side === 0 ? LINE[0] - NET_D : LINE[1] + NET_D;
    if (side === 0 ? b.x < back + R : b.x > back - R) {
      b.x = side === 0 ? back + R : back - R;
      b.vx *= -0.12;
      b.vz *= 0.5;
      b.vy *= 0.4;
    }
    if (Math.abs(b.z - MZ) > POST_Z - R) {
      b.z = MZ + Math.sign(b.z - MZ) * (POST_Z - R);
      b.vz *= -0.2;
    }
    const roof = BAR_Y - Math.abs(b.x - LINE[side]) * 1.4;
    if (b.y > roof - R) {
      b.y = Math.max(R, roof - R);
      b.vy = -Math.abs(b.vy) * 0.2;
    }
  }
}

// A shot flies past a keeper: did they get a hand on it?
function keeperSaves(m, px, py, pz) {
  const fb = m.fb;
  const b = m.ball;
  for (const t of [0, 1]) {
    const k = keeperOf(m, t);
    if (!k || k.touchCD > 0) continue;
    const side = fb.defSide[t];
    if (side === 0 ? b.vx > -3 : b.vx < 3) continue;
    const kx = k.x;
    const crossed = side === 0 ? px > kx && b.x <= kx : px < kx && b.x >= kx;
    if (!crossed || !inBox(side, kx, k.z)) continue;
    const f = (kx - px) / (b.x - px || 1e-6);
    const cz = pz + (b.z - pz) * f;
    const cy = py + (b.y - py) * f;
    const dz = cz - k.z;
    const dive = k.diving >= 0 ? Math.min(1, k.diving / 0.22) : 0;
    const reach = 0.45 + 0.9 * dive + (k.skill - 1) * 0.4;
    const top = 1.7 - 0.45 * dive + k.y;
    if (Math.abs(dz) > reach || cy > top) continue;
    const onTarget = Math.abs(cz - MZ) < POST_Z && cy < BAR_Y + 0.1;
    const sp = b.speed();
    b.x = kx;
    b.z = cz;
    b.y = Math.max(R, cy);
    const wasShot = !!fb.shot;
    if (sp < 15 && Math.abs(dz) < 0.5 && dive < 0.6) gainBall(m, k, true);
    else {
      // punched away
      const away = side === 0 ? 1 : -1;
      b.vx = away * (2.5 + sp * 0.16);
      b.vz = Math.sign(dz || gauss()) * (1.5 + rand() * 3);
      b.vy = 1.5 + rand() * 2.5;
      b.lastTouch = k;
      fb.lastTeam = k.team;
      k.touchCD = 0.6;
      sfx.kick(m.vol(b.x, b.z) * 0.6, false);
    }
    fb.shot = null;
    if (onTarget && wasShot) {
      m.banner('RÄDDNING!', t === 0 ? 'good' : 'bad', 1300);
      m.say(k, pick(LINES.save), 1.5);
      m.onSave(k);
    }
    return;
  }
}

// Somebody near a loose ball: take it down, head it or get hit by it.
function touches(m) {
  const fb = m.fb;
  const b = m.ball;
  let best = null;
  let bd = Infinity;
  let kind = '';
  const bs = b.speed();
  for (const p of fb.all) {
    if (p.touchCD > 0 || (p.busy > 0 && !p.lunge) || p.diving >= 0) continue;
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (d > 0.9) continue;
    const hands = p.role === 'gk' && inBox(fb.defSide[p.team], p.x, p.z);
    const rel = Math.hypot(b.vx - p.vx, b.vz - p.vz);
    let k = '';
    if (hands && b.y < 1.85 + p.y && d < 0.7) k = 'catch';
    else if (b.y < 0.5 && d < 0.58) k = rel > 15 ? 'block' : 'feet';
    else if (b.y < 1.15 && d < 0.45) k = bs < 8 ? 'feet' : 'block';
    else if (b.y < 1.75 + p.y && d < 0.48 && p.headCD <= 0) k = 'head';
    if (k && d < bd) {
      best = p;
      bd = d;
      kind = k;
    }
  }
  if (!best) return;
  if (kind === 'catch' || kind === 'feet') gainBall(m, best, kind === 'catch');
  else if (kind === 'head') header(m, best);
  else {
    b.vx = -b.vx * 0.3 + gauss() * 1.5;
    b.vz = -b.vz * 0.3 + gauss() * 1.5;
    b.vy = Math.abs(b.vy) * 0.3 + 1;
    b.lastTouch = best;
    fb.lastTeam = best.team;
    best.touchCD = 0.3;
    fb.shot = null;
    sfx.kick(m.vol(b.x, b.z) * 0.5, false);
  }
}

function gainBall(m, p, hands) {
  const fb = m.fb;
  const b = m.ball;
  if (fb.pass && fb.pass.from.team !== p.team && !p.isPlayer) m.say(p, pick(LINES.tackleWon), 1.2);
  b.owner = p;
  b.held = !!hands;
  b.overhead = false;
  b.lastTouch = p;
  fb.lastTeam = p.team;
  fb.pass = null;
  fb.shot = null;
  p.ai.hold = 0;
  p.ai.think = 0.12 + rand() * 0.2;
  p.ai.expect = 0;
  if (hands) m.pose(p, 'catchBall', true, 0.4);
  sfx.kick(m.vol(b.x, b.z) * 0.3, false);
}

function header(m, p) {
  const fb = m.fb;
  const b = m.ball;
  const side = attackSide(m, p.team);
  const gx = LINE[side];
  const dg = Math.hypot(gx - b.x, MZ - b.z);
  let dx;
  let dz;
  let sp;
  let vy;
  if (dg < 11) {
    const tz = MZ + gauss() * 0.9;
    dx = gx - b.x;
    dz = tz - b.z;
    sp = 8.5 + rand() * 3;
    vy = -0.6 + rand() * 1.6;
  } else {
    dx = dirOf(m, p.team);
    dz = gauss() * 0.6;
    sp = 7 + rand() * 2;
    vy = 3 + rand();
  }
  const l = Math.hypot(dx, dz) || 1;
  b.vx = (dx / l) * sp;
  b.vz = (dz / l) * sp;
  b.vy = vy;
  b.lastTouch = p;
  fb.lastTeam = p.team;
  fb.pass = null;
  fb.shot = dg < 11 ? { team: p.team, by: p, side, t: 0 } : null;
  p.headCD = 0.6;
  p.touchCD = 0.3;
  m.pose(p, 'header', true, 0.35);
  sfx.kick(m.vol(b.x, b.z) * 0.55, false);
}

// Tackle: t tries to take the ball from own.
function resolveTackle(m, t, own) {
  const fb = m.fb;
  const b = m.ball;
  const fx = -Math.sin(own.yaw);
  const fz = -Math.cos(own.yaw);
  const ax = own.x - t.x;
  const az = own.z - t.z;
  const ad = Math.hypot(ax, az) || 1;
  const behind = (fx * ax + fz * az) / ad > 0.35;
  // the students find it harder to take the ball off you than off each other
  let chance = (t.isPlayer ? 0.62 : 0.42 * t.skill) * (own.isPlayer ? 0.65 : 1 / own.skill);
  if (behind) chance *= 0.8;
  const foul = rand() < (behind ? (t.isPlayer ? 0.35 : 0.3) : 0.05);
  if (foul) return foulBy(m, t, own);
  if (rand() < chance) {
    if (rand() < 0.55) gainBall(m, t, false);
    else {
      b.owner = null;
      const dx = t.x - own.x;
      const dz = t.z - own.z;
      const d = Math.hypot(dx, dz) || 1;
      b.vx = (dx / d) * 2.5 + gauss();
      b.vz = (dz / d) * 2.5 + gauss();
      b.vy = 0.8;
      b.lastTouch = t;
      fb.lastTeam = t.team;
    }
    own.touchCD = 0.6;
    own.busy = Math.max(own.busy, 0.25);
    sfx.kick(m.vol(b.x, b.z) * 0.5, false);
    if (!t.isPlayer && rand() < 0.4) m.say(t, pick(LINES.tackleWon), 1.2);
    return 'won';
  }
  t.busy = Math.max(t.busy, 0.45);
  return 'miss';
}

function foulBy(m, fouler, fouled) {
  const fb = m.fb;
  const team = fouled.team;
  const side = fb.defSide[fouler.team];
  sfx.whistle(1);
  fouled.busy = 0.8;
  m.pose(fouled, 'fall', true, 1.2);
  if (inBox(side, fouled.x, fouled.z)) {
    m.say(m.ref, pick(LINES.penalty), 1.8);
    stop(m, 'penalty', team, LINE[side] + (side === 0 ? PEN_D : -PEN_D), MZ, fouled);
  } else {
    m.say(m.ref, pick(LINES.foul), 1.6);
    stop(m, 'free', team, clamp(fouled.x, P.x0 + 1, P.x1 - 1), clamp(fouled.z, P.z0 + 0.6, P.z1 - 0.6), fouled);
  }
  if (fouler.isPlayer) m.say(fouler, 'Oj, förlåt!', 1.4);
}

// ---------------------------------------------------------------------------- the rules
function rules(m) {
  const fb = m.fb;
  const b = m.ball;
  for (const side of [0, 1]) {
    const over = side === 0 ? b.x < LINE[0] - R : b.x > LINE[1] + R;
    if (!over) continue;
    if (Math.abs(b.z - MZ) < POST_Z - POST_R && b.y < BAR_Y) return goal(m, side);
    const defTeam = fb.defSide[0] === side ? 0 : 1;
    const zc = b.z < MZ ? P.z0 : P.z1;
    if (fb.lastTeam === defTeam) return stop(m, 'corner', 1 - defTeam, LINE[side], zc);
    return stop(m, 'goalkick', defTeam, LINE[side] + (side === 0 ? 1.6 : -1.6), MZ + (b.z < MZ ? -1.4 : 1.4));
  }
  // a throw-in starts outside the line: the ball is not out again until it has come in (or never does)
  if (fb.throwIn) {
    const inside = b.z >= P.z0 && b.z <= P.z1;
    if (inside || b.owner || fb.phaseT > 1.5) fb.throwIn = false;
    else return;
  }
  if (b.z < P.z0 - R || b.z > P.z1 + R) return stop(m, 'throw', fb.lastTeam === 0 ? 1 : 0, clamp(b.x, P.x0 + 0.6, P.x1 - 0.6), b.z < MZ ? P.z0 : P.z1);
}

function goal(m, side) {
  const fb = m.fb;
  const b = m.ball;
  const team = fb.defSide[0] === side ? 1 : 0;
  if (b.owner) {
    // dribbled all the way in
    b.vx = b.owner.vx;
    b.vz = b.owner.vz;
    b.owner = null;
    b.held = false;
  }
  m.score[team]++;
  fb.inGoal = side;
  fb.goalTeam = team;
  const scorer = b.lastTouch;
  fb.scorer = scorer;
  fb.phase = 'celebrate';
  fb.phaseT = 0;
  fb.shot = null;
  sfx.whistle(0.8);
  if (team === 0) sfx.cheer(true);
  else sfx.groan();
  const own = scorer && scorer.team !== team;
  m.banner(`${own ? 'SJÄLVMÅL!' : 'MÅÅÅL!'} ${m.score[0]}–${m.score[1]}`, team === 0 ? 'good' : 'bad', 2600);
  if (scorer && !own) m.say(scorer, pick(LINES.goal), 2);
  const gk = keeperOf(m, 1 - team);
  if (gk) m.say(gk, pick(LINES.conceded), 2);
  m.onGoal(team, { scorer, own, points: 1 });
}

const RESTART_NAME = { throw: 'Inkast', corner: 'Hörna', goalkick: 'Målspark', free: 'Frispark', penalty: 'STRAFF' };
function stop(m, kind, team, x, z, fouled) {
  const fb = m.fb;
  const b = m.ball;
  if (b.owner) {
    b.vx = b.owner.vx;
    b.vz = b.owner.vz;
    b.owner = null;
    b.held = false;
  }
  fb.phase = 'dead';
  fb.phaseT = 0;
  fb.shot = null;
  fb.pass = null;
  fb.throwIn = false;
  fb.restart = { kind, team, x, z, fouled };
  m.banner(`${RESTART_NAME[kind]} – ${team === 0 ? 'ert lag' : 'eleverna'}`, kind === 'penalty' ? (team === 0 ? 'good' : 'bad') : 'info', kind === 'penalty' ? 2000 : 1300);
  if (m.ref) m.pose(m.ref, kind === 'free' || kind === 'penalty' ? 'whistle' : 'point', true, 1);
  m.charge = -1;
}

function endOfTime(m) {
  const fb = m.fb;
  const s = m.score;
  if (fb.golden) return end(m, -1);
  if (fb.half === 1) {
    whistles(3);
    fb.phase = 'break';
    fb.phaseT = 0;
    m.banner(`Halvtid ${s[0]}–${s[1]}`, 'info', 2600);
    stopBall(m);
    return;
  }
  if (s[0] === s[1]) {
    whistles(2);
    fb.phase = 'break';
    fb.phaseT = 0;
    m.banner('Lika! Förlängning – nästa mål vinner!', 'info', 2800);
    stopBall(m);
    return;
  }
  end(m, s[0] > s[1] ? 0 : 1);
}
function end(m, winner) {
  const fb = m.fb;
  whistles(3);
  fb.phase = 'over';
  fb.phaseT = 0;
  stopBall(m);
  m.finish(winner);
}
function stopBall(m) {
  const b = m.ball;
  b.placed = false;
  if (b.owner) {
    b.owner = null;
    b.held = false;
    b.set(b.x, R, b.z);
  }
}
function whistles(n) {
  for (let i = 0; i < n; i++) setTimeout(() => sfx.whistle(0.9), i * 380);
}

// ---------------------------------------------------------------------------- restarts
function beginRestart(m) {
  const fb = m.fb;
  const r = fb.restart;
  const b = m.ball;
  fb.phase = 'restart';
  fb.phaseT = 0;
  b.owner = null;
  b.held = false;
  b.overhead = false;
  b.set(r.x, R, r.z);
  b.placed = true;
  b.sync();
  let taker;
  if (r.kind === 'goalkick') taker = keeperOf(m, r.team);
  else if (r.kind === 'penalty' && r.team === 0) taker = m.me;
  else if (r.fouled && r.fouled.role !== 'gk') taker = r.fouled;
  else {
    let bd = Infinity;
    for (const p of outfield(m, r.team)) {
      const d = Math.hypot(p.x - r.x, p.z - r.z) * (p.isPlayer ? 0.8 : 1);
      if (d < bd) {
        bd = d;
        taker = p;
      }
    }
  }
  r.taker = taker;
  r.ready = false;
  r.waitT = 0;
  r.delay = 0.6 + rand() * 0.7;
  r.executing = false;
  // stand behind the ball, looking where it should go
  const side = attackSide(m, r.team);
  let ax = LINE[side] - r.x;
  let az = MZ - r.z;
  if (r.kind === 'throw') {
    ax = dirOf(m, r.team) * 0.6;
    az = r.z < MZ ? 1 : -1;
  }
  const al = Math.hypot(ax, az) || 1;
  r.ax = ax / al;
  r.az = az / al;
  if (r.kind === 'throw') {
    r.tx = r.x;
    r.tz = r.z + (r.z < MZ ? -0.3 : 0.3);
  } else {
    r.tx = r.x - r.ax * 0.5;
    r.tz = r.z - r.az * 0.5;
  }
  if (taker.isPlayer) m.banner(r.kind === 'throw' ? 'Ditt inkast!' : r.kind === 'penalty' ? 'Du lägger straffen!' : `${RESTART_NAME[r.kind]} – din tur!`, 'good', 1500);
}

function doRestart(m, dt, c) {
  const fb = m.fb;
  const r = fb.restart;
  const b = m.ball;
  const t = r.taker;
  fb.clock -= dt;
  chasers(m);
  for (const p of fb.all) {
    if (p === t) continue;
    if (p.isPlayer) playerCtl(m, p, dt, c, true);
    else if (p.role === 'gk') aiKeeper(m, p, dt);
    else aiOut(m, p, dt);
  }
  if (!r.ready) {
    const done = runTo(t, r.tx, r.tz, 5.4, dt);
    lookAt(t, r.x + r.ax * 3, r.z + r.az * 3, dt, 8);
    m.pose(t, 'idle');
    if ((done && fb.phaseT > 0.8) || fb.phaseT > 4.5) {
      r.ready = true;
      t.x = r.tx;
      t.z = r.tz;
      t.vx = t.vz = 0;
      t.speed = 0;
      t.anchored = true;
      t.yaw = yawTo(r.ax, r.az);
      if (r.kind === 'throw') {
        b.owner = t;
        b.held = true;
        b.overhead = true;
        b.placed = false;
      }
    }
  } else if (!r.executing) {
    r.waitT += dt;
    steer(t, 0, 0, dt, 12);
    if (r.kind === 'throw') m.pose(t, 'throwHold');
    if (t.isPlayer) playerRestart(m, t, dt, c);
    else if (r.waitT > r.delay) aiRestart(m, t);
  } else steer(t, 0, 0, dt, 12);
  ballStep(m, dt);
}

function playerRestart(m, p, dt, c) {
  const r = m.fb.restart;
  if (c.mag > 0.2) faceYaw(p, yawTo(c.wx, c.wz), dt, 6);
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  if (c.jumpDown || r.waitT > 9) return execRestart(m, p, 'pass', fx, fz, 0.5, c);
  if (c.actionDown && m.charge < 0) m.charge = 0;
  if (m.charge >= 0) {
    m.charge += dt;
    m.meter = { v: power(m.charge) };
    if (!c.actionHeld || m.charge > 1.1) {
      const pw = power(m.charge);
      m.charge = -1;
      execRestart(m, p, 'long', fx, fz, pw, c);
    }
  }
}

function aiRestart(m, p) {
  const r = m.fb.restart;
  const side = attackSide(m, p.team);
  const dg = Math.hypot(LINE[side] - r.x, MZ - r.z);
  if (r.kind === 'penalty') return execRestart(m, p, 'long', r.ax, r.az, 0.72 + rand() * 0.22, null);
  if (r.kind === 'free' && dg < 15 && Math.abs(r.z - MZ) < 6 && rand() < 0.45) return execRestart(m, p, 'long', r.ax, r.az, 0.65 + rand() * 0.3, null);
  if (r.kind === 'corner' || (r.kind === 'goalkick' && rand() < 0.6)) return execRestart(m, p, 'long', r.ax, r.az, 0.6, null);
  // a throw-in goes into the pitch (r.ax, r.az points in and a little forward), anything else forward
  if (r.kind === 'throw') return execRestart(m, p, 'pass', r.ax, r.az, 0.5, null);
  execRestart(m, p, 'pass', dirOf(m, p.team), 0, 0.5, null);
}

// how: 'pass' (short, to a team-mate) or 'long' (shot / cross / long ball / long throw)
function execRestart(m, p, how, fx, fz, pw, c) {
  const fb = m.fb;
  const r = fb.restart;
  const b = m.ball;
  r.executing = true;
  const go = () => {
    p.anchored = false;
    p.touchCD = 0.5;
    b.placed = false;
    fb.phase = 'play';
    fb.phaseT = 0;
    fb.restart = null;
  };
  const side = attackSide(m, p.team);
  const a = dirOf(m, p.team);
  if (r.kind === 'throw') {
    // throw it in with both hands over the head
    m.pose(p, 'throw', true, 0.7);
    fb.pending.push({
      t: 0.4,
      fn: () => {
        b.owner = null;
        b.held = false;
        b.overhead = false;
        go();
        let tx;
        let tz;
        const mate = how === 'pass' ? bestPassTarget(m, p, fx, fz) : null;
        if (mate) {
          tx = mate.x + mate.vx * 0.5;
          tz = mate.z + mate.vz * 0.5;
          fb.pass = { to: mate, from: p };
        } else {
          const d = how === 'long' ? 6 + pw * 6 : 6;
          tx = p.x + fx * d;
          tz = p.z + fz * d;
        }
        // well into the pitch, never along the line – and no further than an arm can throw
        tx = clamp(tx, P.x0 + 0.5, P.x1 - 0.5);
        tz = clamp(tz, P.z0 + 1.5, P.z1 - 1.5);
        const far = Math.hypot(tx - b.x, tz - b.z);
        if (far > 10) {
          tx = b.x + ((tx - b.x) / far) * 10;
          tz = b.z + ((tz - b.z) / far) * 10;
        }
        fb.throwIn = true;
        const d = Math.hypot(tx - b.x, tz - b.z);
        const tt = 0.45 + d * 0.05;
        const vy = (R + 0.3 - b.y + 0.5 * G * tt * tt) / tt;
        b.vx = ((tx - b.x) / tt) * 0.98;
        b.vz = ((tz - b.z) / tt) * 0.98;
        b.vy = vy;
        b.lastTouch = p;
        fb.lastTeam = p.team;
        sfx.kick(m.vol(b.x, b.z) * 0.3, false);
      },
    });
    return;
  }
  go();
  b.placed = false;
  if (how === 'pass') {
    const mate = bestPassTarget(m, p, fx, fz);
    if (mate) passTo(m, p, mate, dist(p, mate) > 13);
    else kickAhead(m, p, 8);
    return;
  }
  if (r.kind === 'free' || r.kind === 'penalty') {
    const aimZ = c ? (Math.abs(c.wz) > 0.3 ? c.wz * 1.35 : null) : (rand() < 0.5 ? -1 : 1) * (0.75 + rand() * 0.55);
    shoot(m, p, pw, aimZ, !p.isPlayer, r.kind === 'penalty');
    return;
  }
  if (r.kind === 'corner') {
    // a cross into the box, to a team-mate if one is there
    const gx = LINE[side];
    const mates = m.teams[p.team].filter((q) => q !== p && q.role !== 'gk');
    const inside = mates.filter((q) => inBox(side, q.x, q.z));
    let tx = gx - a * (2.2 + rand() * 2);
    let tz = MZ + gauss() * 1.4;
    if (c && Math.abs(c.wz) > 0.3) tz = MZ + c.wz * 2.2;
    else if (inside.length) {
      const q = pick(inside);
      tx = q.x;
      tz = q.z;
    }
    passToPoint(m, p, tx, tz, true);
    return;
  }
  // a long ball up the pitch
  const d = 9 + pw * 10;
  passToPoint(m, p, clamp(p.x + fx * d, P.x0 + 1, P.x1 - 1), clamp(p.z + fz * d, P.z0 + 1, P.z1 - 1), true);
}

// ---------------------------------------------------------------------------- the students
// Who of each team should go for the ball (the rest keep their positions).
function chasers(m) {
  const fb = m.fb;
  const b = m.ball;
  const best = [Infinity, Infinity];
  for (const t of [0, 1]) {
    let ch = null;
    let me = Infinity;
    for (const p of outfield(m, t)) {
      const tt = timeTo(m, p);
      if (p.isPlayer) {
        me = tt;
        continue;
      }
      if (tt < best[t]) {
        best[t] = tt;
        ch = p;
      }
    }
    if (t === 0 && ch) {
      // let you go for it if you are closer (and actually running at it)
      const p = m.me;
      const toward = (p.vx * (b.x - p.x) + p.vz * (b.z - p.z)) / (Math.hypot(b.x - p.x, b.z - p.z) || 1) > 1.5;
      if (best[0] > me - 0.25 && (toward || best[0] > me + 0.8)) ch = null;
      best[0] = Math.min(best[0], me);
    }
    fb.chaser[t] = ch;
  }
  fb.likely = best[0] <= best[1] ? 0 : 1;
}
function timeTo(m, p) {
  const b = m.ball;
  let d = Math.hypot(b.x - p.x, b.z - p.z);
  const q = rollAhead(b, d / 4.5, BALL.roll, BALL.rollDrag);
  d = Math.hypot(q.x - p.x, q.z - p.z);
  return d / (p.isPlayer ? RUN : AI_RUN * p.skill) + (p.busy > 0 ? p.busy : 0);
}
// where to run to meet the ball
function intercept(m, p, spd) {
  const b = m.ball;
  if (b.y > 0.6 && b.vy !== 0) {
    const tl = (b.vy + Math.sqrt(b.vy * b.vy + 2 * G * Math.max(0, b.y - R))) / G;
    return { x: b.x + b.vx * tl, z: b.z + b.vz * tl };
  }
  let t = Math.hypot(b.x - p.x, b.z - p.z) / spd;
  let q = { x: b.x, z: b.z };
  for (let i = 0; i < 3; i++) {
    q = rollAhead(b, t, BALL.roll, BALL.rollDrag);
    t = Math.hypot(q.x - p.x, q.z - p.z) / spd;
  }
  return q;
}

// Where a student without the ball should be. poss: the team that has (or will have) the ball.
function positionFor(m, p, poss) {
  const fb = m.fb;
  const b = m.ball;
  const t = p.team;
  const a = dirOf(m, t);
  const gx = LINE[fb.defSide[t]];
  const lane = p.ai.lane || 0;
  let tx;
  let tz;
  if (poss === t) {
    const own = b.owner;
    if (own && own.role === 'gk') {
      tx = gx + a * (7 + lane * 4);
      tz = MZ + (lane ? 4 : -4);
    } else {
      // ahead of the ball, on the other side of the pitch
      tx = b.x + a * (4.5 + lane * 1.5);
      tz = MZ - Math.sign(b.z - MZ || (lane ? 1 : -1)) * (3 + lane) + p.ai.zoff;
    }
    const ox = LINE[1 - fb.defSide[t]];
    tx = a > 0 ? Math.min(tx, ox - 1.8) : Math.max(tx, ox + 1.8);
    // move away from a defender standing right there
    for (const o of m.teams[1 - t]) {
      if (Math.hypot(o.x - tx, o.z - tz) < 1.6) tz += o.z > tz ? -1.8 : 1.8;
    }
  } else {
    // mark the most dangerous attacker who does not have the ball
    let mark = null;
    let md = Infinity;
    for (const o of outfield(m, 1 - t)) {
      if (o === b.owner) continue;
      const d = Math.abs(o.x - gx);
      if (d < md) {
        md = d;
        mark = o;
      }
    }
    if (mark) {
      const dx = gx - mark.x;
      const dz = MZ - mark.z;
      const d = Math.hypot(dx, dz) || 1;
      tx = mark.x + (dx / d) * 1.6;
      tz = mark.z + (dz / d) * 1.6;
    } else {
      tx = gx + a * 5;
      tz = MZ + (b.z - MZ) * 0.4;
    }
  }
  return { x: clamp(tx, P.x0 + 1.2, P.x1 - 1.2), z: clamp(tz, P.z0 + 1, P.z1 - 1) };
}

function aiOut(m, p, dt) {
  const fb = m.fb;
  const b = m.ball;
  const t = p.team;
  const spd = AI_RUN * p.skill;
  if (p.busy > 0) {
    steer(p, 0, 0, dt, 5);
    return;
  }
  if (p.ai.expect > 0) p.ai.expect -= dt;
  m.pose(p, 'idle');
  if (fb.phase === 'restart') {
    const r = fb.restart;
    let q = positionFor(m, p, r.team);
    if (r.kind === 'penalty') {
      // everybody waits outside the box
      const side = fb.defSide[1 - r.team];
      q = { x: side === 0 ? P.x0 + BOX_D + 1.2 : P.x1 - BOX_D - 1.2, z: MZ + (p.ai.lane ? 2.5 : -2.5) + (t ? 1 : 0) };
    }
    const keep = r.kind === 'throw' ? 2 : 3;
    const d = Math.hypot(q.x - r.x, q.z - r.z);
    if (t !== r.team && d < keep) {
      q.x = r.x + ((q.x - r.x) / (d || 1)) * keep;
      q.z = r.z + ((q.z - r.z) / (d || 1)) * keep;
    }
    runTo(p, q.x, q.z, spd * 0.9, dt);
    if (p.speed < 0.6) lookAt(p, b.x, b.z, dt, 5);
    return;
  }
  if (b.owner === p) return aiDribble(m, p, dt);
  const own = b.owner;
  let q;
  if (p.ai.expect > 0 && !own) {
    // a pass is on its way to me
    q = intercept(m, p, spd);
    runTo(p, q.x, q.z, spd * 1.05, dt);
    return;
  }
  if (!own) {
    if (fb.chaser[t] === p) {
      q = intercept(m, p, spd);
      runTo(p, clamp(q.x, P.x0 - 0.5, P.x1 + 0.5), clamp(q.z, P.z0 - 0.5, P.z1 + 0.5), spd * 1.07, dt);
      return;
    }
    q = positionFor(m, p, fb.likely);
  } else if (own.team === t) q = positionFor(m, p, t);
  else if (own.role === 'gk' && b.held) q = positionFor(m, p, 1 - t);
  else if (fb.chaser[t] === p) return press(m, p, own, dt);
  else q = positionFor(m, p, 1 - t);
  if (fb.koLock && t !== fb.kickTeam) {
    const d = Math.hypot(q.x - MX, q.z - MZ);
    if (d < 2.8) {
      q.x = MX + ((q.x - MX) / (d || 1)) * 2.8;
      q.z = MZ + ((q.z - MZ) / (d || 1)) * 2.8;
    }
  }
  runTo(p, q.x, q.z, spd * 0.92, dt);
  if (p.speed < 0.6) lookAt(p, b.x, b.z, dt, 5);
}

function press(m, p, own, dt) {
  const fb = m.fb;
  const b = m.ball;
  // stand between the ball and the goal – and go for the ball itself, also when the one who has
  // it turns their back (then a tackle may come from behind: a foul!)
  const gx = LINE[fb.defSide[p.team]];
  const dx = gx - b.x;
  const dz = MZ - b.z;
  const d = Math.hypot(dx, dz) || 1;
  const close = Math.hypot(own.x - p.x, own.z - p.z) < 1.8;
  const k = close ? 0.35 : 0.7;
  runTo(p, b.x + (dx / d) * k, b.z + (dz / d) * k, AI_RUN * p.skill * 1.05, dt);
  if (p.speed < 1) lookAt(p, b.x, b.z, dt, 8);
  if (Math.hypot(b.x - p.x, b.z - p.z) < 0.95 && p.tackleCD <= 0 && !fb.koLock) {
    p.tackleCD = 0.8 + rand() * 0.8;
    m.pose(p, 'tackle', true, 0.5);
    resolveTackle(m, p, own);
  }
}

function aiDribble(m, p, dt) {
  const fb = m.fb;
  const b = m.ball;
  const a = dirOf(m, p.team);
  const side = attackSide(m, p.team);
  const gx = LINE[side];
  const dg = Math.hypot(gx - p.x, MZ - p.z);
  const opps = m.teams[1 - p.team];
  const near = nearestOf(opps.filter((o) => o.role !== 'gk'), p.x, p.z);
  p.ai.think -= dt;
  if (p.ai.think <= 0) {
    p.ai.think = 0.22 + rand() * 0.15;
    // you asked for the ball
    if (fb.call > 0 && p.team === 0 && !laneBlocked(p.x, p.z, m.me.x, m.me.z, opps, 0.5)) {
      fb.call = 0;
      return passTo(m, p, m.me, dist(p, m.me) > 14);
    }
    if (fb.koLock) {
      const r = bestPassTarget(m, p, -a, 0);
      if (r) return passTo(m, p, r, false);
    }
    const lane = !laneBlocked(p.x, p.z, gx, MZ, opps.filter((o) => o.role !== 'gk'), 0.8);
    let sp = 0;
    if (dg < 7) sp = 0.6;
    else if (dg < 11) sp = lane ? 0.32 : 0.1;
    else if (dg < 15) sp = lane ? 0.07 : 0;
    if (Math.abs(p.z - MZ) > 5.5 && dg < 8) sp *= 0.4;
    if (rand() < sp) return shoot(m, p, 0.5 + rand() * 0.45, null, true);
    const pressed = near.d < 1.7;
    const r = bestPassTarget(m, p, a, 0);
    if (r && (pressed ? rand() < 0.5 : rand() < 0.08) && !laneBlocked(p.x, p.z, r.x, r.z, opps, 0.6)) return passTo(m, p, r, dist(p, r) > 13 && rand() < 0.5);
  }
  // dribble towards goal, around whoever is in the way
  let dx = gx - a * 1.5 - p.x;
  let dz = MZ + p.ai.zoff - p.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  if (near.o && near.d < 2.6) {
    const ox = near.o.x - p.x;
    const oz = near.o.z - p.z;
    if ((ox * dx + oz * dz) / near.d > 0.2) {
      const s = ox * dz - oz * dx > 0 ? 1 : -1;
      const px = -dz * s;
      const pz = dx * s;
      dx += px * 1.2;
      dz += pz * 1.2;
    }
  }
  // stay away from the touchlines
  if (p.z < P.z0 + 1.5) dz += 0.8;
  if (p.z > P.z1 - 1.5) dz -= 0.8;
  const dl = Math.hypot(dx, dz) || 1;
  const spd = AI_RUN * p.skill * 0.88;
  steer(p, (dx / dl) * spd, (dz / dl) * spd, dt, 6);
}

function startDive(m, k, z) {
  k.diving = 0;
  k.diveZ = z;
  // the keeper's right hand side is (-fz, fx) where (fx, fz) is the way they look
  const fx = -Math.sin(k.yaw);
  m.side(k, fx * (z - k.z) >= 0 ? 1 : -1);
  m.pose(k, 'dive', true, 1.1);
}

function shotThreat(m, side) {
  const b = m.ball;
  if (b.owner) return null;
  const v = side === 0 ? -b.vx : b.vx;
  if (v < 5) return null;
  const tc = (LINE[side] - b.x) / b.vx;
  if (tc <= 0 || tc > 1.6) return null;
  const zc = b.z + b.vz * tc;
  let yc = b.y + b.vy * tc - 0.5 * G * tc * tc;
  if (yc < R) yc = R + 0.2;
  if (Math.abs(zc - MZ) > POST_Z + 0.6 || yc > BAR_Y + 0.4) return null;
  return { z: zc, y: yc, t: tc };
}

function aiKeeper(m, k, dt) {
  const fb = m.fb;
  const b = m.ball;
  const side = fb.defSide[k.team];
  const gx = LINE[side];
  const a = side === 0 ? 1 : -1;
  if (k.diving >= 0) {
    // flying through the air, then lying on the grass for a moment
    if (k.diving < 0.45) {
      const dz = k.diveZ - k.z;
      steer(k, 0, clamp(dz * 12, -6, 6), dt, 14);
    } else steer(k, 0, 0, dt, 8);
    if (k.diving > 1.15) {
      k.diving = -1;
      k.poseHold = 0;
    }
    return;
  }
  if (b.owner === k && b.held) {
    // got it: look up, then throw or kick it out
    k.ai.hold += dt;
    steer(k, 0, 0, dt, 8);
    faceYaw(k, yawTo(a, 0), dt, 5);
    m.pose(k, 'catchBall');
    if (k.ai.hold > 1.3) {
      if (fb.call > 0 && k.team === 0) {
        fb.call = 0;
        return passTo(m, k, m.me, dist(k, m.me) > 12);
      }
      const r = bestPassTarget(m, k, a, 0);
      b.held = false;
      if (r && dist(k, r) < 12) {
        b.y = R;
        passTo(m, k, r, false);
      } else if (r) passTo(m, k, r, true);
      else passToPoint(m, k, gx + a * 14, MZ + gauss() * 3, true);
    }
    return;
  }
  m.pose(k, 'keeper');
  // a shot is coming: react, then move (or dive) into its way
  const th = fb.phase === 'play' ? shotThreat(m, side) : null;
  if (th) {
    if (k.ai.react === undefined || k.ai.react === null) k.ai.react = (0.13 + rand() * 0.12) / k.skill;
    k.ai.react -= dt;
    if (k.ai.react <= 0) {
      const dz = th.z - k.z;
      if (Math.abs(dz) > 0.55 && th.t < 0.55) return startDive(m, k, th.z);
      steer(k, 0, clamp(dz * 10, -5.2, 5.2), dt, 14);
    }
    lookAt(k, b.x, b.z, dt, 10);
    return;
  }
  k.ai.react = null;
  // a loose ball in the box: go and grab it (if nobody else is closer)
  if (fb.phase === 'play' && !b.owner && inBox(side, b.x, b.z) && b.y < 2.2) {
    const mine = Math.hypot(b.x - k.x, b.z - k.z) / 4.4;
    const theirs = Math.min(...outfield(m, 1 - k.team).map((o) => timeTo(m, o)));
    if (mine < theirs + 0.1) {
      const q = intercept(m, k, 4.4);
      runTo(k, q.x, q.z, 4.6, dt);
      return;
    }
  }
  // an attacker running at goal: come out and make yourself big
  const own = b.owner;
  if (fb.phase === 'play' && own && own.team !== k.team && inBox(side, own.x, own.z)) {
    const dx = gx - own.x;
    const dz = MZ - own.z;
    const d = Math.hypot(dx, dz) || 1;
    runTo(k, own.x + (dx / d) * 0.9, own.z + (dz / d) * 0.9, 4.4, dt);
    if (Math.hypot(b.x - k.x, b.z - k.z) < 0.8 && k.tackleCD <= 0) {
      k.tackleCD = 1.4;
      if (rand() < 0.42 * k.skill) {
        gainBall(m, k, true);
        own.touchCD = 0.6;
        m.pose(k, 'dive', true, 0.6);
      } else k.busy = 0.5;
    }
    lookAt(k, b.x, b.z, dt, 8);
    return;
  }
  // normal: on the line between the ball and the middle of the goal
  const bd = Math.hypot(b.x - gx, b.z - MZ);
  const out = clamp(0.5 + bd * 0.07, 0.5, 2.2);
  const kk = out / Math.max(bd, 0.1);
  let tx = gx + (b.x - gx) * kk;
  let tz = clamp(MZ + (b.z - MZ) * kk, MZ - 1.4, MZ + 1.4);
  if (fb.phase === 'restart' && fb.restart && fb.restart.kind === 'penalty' && fb.restart.team !== k.team) {
    tx = gx + a * 0.2;
    tz = MZ;
  }
  tx = side === 0 ? Math.max(tx, gx + 0.35) : Math.min(tx, gx - 0.35);
  runTo(k, tx, tz, 4.2, dt, 12);
  lookAt(k, b.x, b.z, dt, 8);
}

function refStep(m, dt) {
  const fb = m.fb;
  const r = m.ref;
  const b = m.ball;
  if (fb.phase === 'lineup' && r.target) runTo(r, r.target.x, r.target.z, 5, dt);
  else {
    // keep up with play, a few metres away and out of the way
    const tx = clamp(b.x + (b.x > MX ? -3 : 3), P.x0 + 2, P.x1 - 2);
    const tz = clamp(b.z + (b.z < MZ ? 3.5 : -3.5), P.z0 + 0.8, P.z1 - 0.8);
    runTo(r, tx, tz, 3.8, dt);
  }
  if (r.speed < 0.5) lookAt(r, b.x, b.z, dt, 5);
  m.pose(r, 'idle');
}

// ---------------------------------------------------------------------------- camera and HUD
// A TV camera high up on the school side of the pitch.
function camera(m) {
  const b = m.ball;
  const fx = clamp(b.x * 0.72 + m.me.x * 0.28, P.x0 + 6.5, P.x1 - 6.5);
  const fz = clamp(b.z * 0.45 + MZ * 0.55, P.z0 + 5, P.z1 - 4);
  return { x: fx, y: 10.4, z: -1.4, lx: fx, ly: 0, lz: fz - 1.2, fov: 50 };
}

function board(m) {
  const fb = m.fb;
  return { clock: clock(fb.clock), sub: fb.golden ? 'Förlängning – nästa mål vinner' : `${fb.half}:a halvlek` };
}

function controls(m) {
  const fb = m.fb;
  const b = m.ball;
  const me = m.me;
  const r = fb.restart;
  if (fb.phase === 'restart' && r && r.taker === me && r.ready) {
    const name = { throw: 'Kasta', corner: 'Skjut', goalkick: 'Skjut', free: 'Skjut', penalty: 'Skjut' }[r.kind];
    const long = { throw: 'långt inkast', corner: 'inlägg', goalkick: 'långt', free: 'skjut', penalty: 'skjut' }[r.kind];
    return { action: name, jump: 'Passa', keys: `Sikta med <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> · <kbd>E</kbd> ${long} (håll = hårdare) · <kbd>Space</kbd> passa` };
  }
  if (b.owner === me) return { action: 'Skjut', jump: 'Passa', keys: '<kbd>E</kbd> skjut – håll för hårdare, sikta med <kbd>W</kbd>/<kbd>S</kbd> · <kbd>Space</kbd> passa · <kbd>Shift</kbd> spurta' };
  const mate = b.owner && b.owner.team === me.team;
  return {
    action: mate ? 'Ropa' : 'Tackla',
    jump: 'Hoppa',
    keys: mate ? '<kbd>E</kbd> ropa på bollen · <kbd>Space</kbd> hoppa · <kbd>Shift</kbd> spurta' : '<kbd>E</kbd> tackla (inte bakifrån!) · <kbd>Space</kbd> hoppa/nicka · <kbd>Shift</kbd> spurta',
  };
}
