// Basketball at the hoop in the schoolyard: two against two on the half court (you and a student
// against two students). Baskets are worth 2 – or 3 from behind the line. First to 11 wins, or
// whoever leads after 3 minutes (a tie: next basket wins). After a steal or a rebound the ball
// has to be taken out behind the three-point line first, and there is a 14 second shot clock.
import { YARD } from './map.js';
import { sfx } from './audio.js';
import { G, clamp, rand, pick, dist, yawTo, gauss, steer, runTo, faceYaw, lookAt, laneBlocked } from './sportkit.js';

const C = YARD.courtArea; // [x0, baseline z, x1, far line z]
const CX = YARD.court.x;
const RIM = { x: CX, y: 3.05, z: YARD.court.z + 1.12 };
const RIM_R = 0.23;
const RIM_T = 0.018;
const BOARD = { x0: CX - 0.9, x1: CX + 0.9, y0: 2.5, y1: 3.55, z0: YARD.court.z + 0.82, z1: YARD.court.z + 0.88 };
const THREE = 6.75;
const CORNER_X = 6.66;
const CORNER_Z = RIM.z + THREE * Math.sin(0.16);
const TOP = { x: CX, z: C[3] - 1.4 };
const R = 0.12;
const TARGET = 11;
const TIME = 180;
const SHOT_CLOCK = 14;
const BALL = { bounce: 0.74, skid: 0.9, roll: 0.5, rollDrag: 0.25, drag: 0.02 };
const JUMP_T = 0.6;
const SWEET = [0.42, 0.64]; // the green part of the shot meter
const ENTRY = 1.2; // how steeply a shot comes down into the hoop (the slope, about 50°)
const RUN = 4.7;
const SPRINT = 6.0;
const AI_RUN = 4.3;
// places to stand on offence
const SPOTS = [
  [CX - 4.6, -9.2], [CX + 4.6, -9.2], [CX - 6.1, -12.4], [CX + 6.1, -12.4], [CX - 2.4, -6.3], [CX + 2.4, -6.3],
  [CX - 2.0, -8.2], [CX + 2.0, -8.2], [CX - 1.5, -11.5], [CX + 1.5, -11.5],
];

const LINES = {
  make: ['Swish!', 'Japp!', 'Bara nät!', 'Pang!', 'För enkelt!'],
  three: ['TREA!', 'Från downtown!', 'Trepoängare!'],
  block: ['Inte i mitt hus!', 'BLOCK!', 'Nej nej nej!'],
  steal: ['Snodd!', 'Tack!', 'Min boll!'],
  call: ['Passa!', 'Hit!', 'Jag är fri!'],
  miss: ['Nää …', 'Nästan!', 'Ajaj …'],
};

const mateOf = (m, p) => m.teams[p.team].find((q) => q !== p);
const distRim = (x, z) => Math.hypot(x - RIM.x, z - RIM.z);
function isThree(x, z) {
  if (z < CORNER_Z) return Math.abs(x - CX) > CORNER_X;
  return distRim(x, z) > THREE;
}
const outside = (x, z) => x < C[0] || x > C[2] || z < C[1] || z > C[3];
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
const hs = (p) => (p.ch ? p.ch.H / 1.45 : 1);
const clock = (s) => {
  const t = Math.max(0, Math.ceil(s));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
};

export const basket = {
  key: 'basket',
  home: 'court',
  icon: '🏀',
  label: 'basket',
  title: 'Basketmatch',
  roles: { us: ['out'], them: ['out', 'out'], ref: false },
  area: [C[0] - 1, C[1] - 1.5, C[2] + 1, C[3] + 0.8],
  near: (x, z) => x > C[0] - 1.5 && x < C[2] + 1.5 && z > C[1] - 1.5 && z < C[3] + 1.5,
  rules: [
    '2 mot 2 på halvplan: du och en elev mot två elever.',
    'En korg = 2 poäng, bakom linjen = 3. Först till 11 – eller den som leder efter 3 minuter.',
    'Efter en returtagning eller en snodd boll måste bollen ut bakom trepoängslinjen innan ni får skjuta. 14 sekunders skottklocka.',
  ],
  keys: '<kbd>E</kbd> håll inne för att skjuta – släpp när mätaren är i det gröna · <kbd>Space</kbd> passa · <kbd>Shift</kbd> spurta · försvar: <kbd>E</kbd> sno bollen, <kbd>Space</kbd> hoppa/blocka',
  setup,
  update,
  camera,
  board,
  controls,
};

function setup(m) {
  m.bk = {
    phase: 'lineup',
    phaseT: 0,
    clock: TIME,
    sudden: false,
    poss: 0,
    needClear: [false, false],
    shotClock: SHOT_CLOCK,
    shot: null,
    pass: null,
    lastTeam: 0,
    call: 0,
    holder: null,
  };
  for (const p of m.people) {
    p.bmode = null;
    p.ai.think = rand() * 0.3;
    p.ai.spotT = 0;
    p.stealCD = 0;
    p.dribPh = rand() * 3;
  }
  check(m, rand() < 0.5 ? 0 : 1, true);
}

// ---------------------------------------------------------------------------- set-ups
// A check at the top of the key: `team` gets the ball.
function check(m, team, first) {
  const bk = m.bk;
  const b = m.ball;
  bk.phase = 'lineup';
  bk.phaseT = 0;
  bk.poss = team;
  bk.needClear = [false, false];
  bk.shotClock = SHOT_CLOCK;
  bk.shot = null;
  bk.pass = null;
  b.owner = null;
  b.held = false;
  for (const p of m.people) {
    p.bmode = null;
    p.busy = 0;
    p.anchored = false;
  }
  const off = m.teams[team];
  const def = m.teams[1 - team];
  // the player is always the one who checks when it is your ball
  const holder = team === 0 ? m.me : pick(off);
  const other = off.find((p) => p !== holder);
  const side = rand() < 0.5 ? -1 : 1;
  holder.target = { x: TOP.x, z: TOP.z };
  other.target = { x: CX + side * 4.6, z: -9.2 };
  assign(m, 1 - team);
  for (const d of def) {
    const man = d.ai.man;
    const dx = RIM.x - man.target.x;
    const dz = RIM.z - man.target.z;
    const l = Math.hypot(dx, dz) || 1;
    d.target = { x: man.target.x + (dx / l) * 1.3, z: man.target.z + (dz / l) * 1.3 };
  }
  bk.holder = holder;
  if (!first) b.set(b.x, Math.max(R, b.y), b.z);
  else b.set(TOP.x, R, TOP.z - 0.6);
}

// Who guards whom (for the team that defends).
function assign(m, defTeam) {
  const def = m.teams[defTeam];
  const off = m.teams[1 - defTeam];
  if (def.length < 2 || off.length < 2) {
    for (const d of def) d.ai.man = off[0];
    return;
  }
  const pos = (p) => p.target || p;
  const a = dist(pos(def[0]), pos(off[0])) + dist(pos(def[1]), pos(off[1]));
  const b = dist(pos(def[0]), pos(off[1])) + dist(pos(def[1]), pos(off[0]));
  if (defTeam === 0) {
    // you guard whoever you like: your team-mate takes the one you are further from
    const mate = def.find((p) => !p.isPlayer);
    mate.ai.man = dist(m.me, off[0]) > dist(m.me, off[1]) ? off[0] : off[1];
    m.me.ai.man = off.find((o) => o !== mate.ai.man);
    return;
  }
  def[0].ai.man = a <= b ? off[0] : off[1];
  def[1].ai.man = a <= b ? off[1] : off[0];
}

// ---------------------------------------------------------------------------- every frame
function update(m, dt, c) {
  const bk = m.bk;
  bk.phaseT += dt;
  if (bk.call > 0) bk.call -= dt;
  m.meter = null;
  for (const p of m.people) {
    if (p.busy > 0) p.busy -= dt;
    if (p.stealCD > 0) p.stealCD -= dt;
    if (p.touchCD > 0) p.touchCD -= dt;
    if (p.jumpT >= 0) {
      p.jumpT += dt;
      p.y = Math.sin((Math.PI * Math.min(p.jumpT, JUMP_T)) / JUMP_T) * 0.36;
      if (p.jumpT >= JUMP_T) {
        p.jumpT = -1;
        p.y = 0;
      }
    }
  }
  switch (bk.phase) {
    case 'lineup':
      doLineup(m, dt);
      break;
    case 'check':
      doCheck(m, dt);
      break;
    case 'play':
      doPlay(m, dt, c);
      break;
    case 'dead':
    case 'over':
      doDead(m, dt);
      break;
  }
  for (const p of m.people) {
    const e = p.isPlayer ? 0.7 : 0.25;
    p.x = clamp(p.x, C[0] - e, C[2] + e);
    p.z = clamp(p.z, C[1] - e, C[3] + e);
  }
}

function doLineup(m, dt) {
  const bk = m.bk;
  let all = true;
  for (const p of m.people) {
    const done = runTo(p, p.target.x, p.target.z, 5.4, dt);
    if (!done) all = false;
    if (p.speed < 0.5) lookAt(p, bk.holder.x, bk.holder.z, dt, 6);
    m.pose(p, 'idle');
  }
  ballFree(m, dt);
  if (all || bk.phaseT > 3.5) {
    for (const p of m.people) {
      p.x = p.target.x;
      p.z = p.target.z;
      p.vx = p.vz = 0;
      p.speed = 0;
    }
    const h = bk.holder;
    m.ball.owner = h;
    h.bmode = 'hold';
    bk.phase = 'check';
    bk.phaseT = 0;
    m.banner(bk.poss === 0 ? 'Er boll – check!' : 'Deras boll – check!', 'info', 1100);
  }
}

function doCheck(m, dt) {
  const bk = m.bk;
  const h = bk.holder;
  for (const p of m.people) {
    steer(p, 0, 0, dt, 10);
    if (p === h) faceYaw(p, yawTo(RIM.x - p.x, RIM.z - p.z), dt, 8);
    else lookAt(p, h.x, h.z, dt, 8);
    m.pose(p, p === h ? 'holdBall' : p.team !== bk.poss ? 'defend' : 'idle');
  }
  carry(m, h, dt);
  m.ball.sync();
  if (bk.phaseT > 1.1) {
    bk.phase = 'play';
    bk.phaseT = 0;
    h.bmode = 'dribble';
    h.ai.think = 0.3 + rand() * 0.4;
    bk.lastTeam = h.team;
    sfx.bounce(0.6, true);
  }
}

function doDead(m, dt) {
  const bk = m.bk;
  for (const p of m.people) {
    steer(p, 0, 0, dt, 5);
    if (bk.phase === 'over' && m.result) m.pose(p, m.result.winner === p.team ? 'celebrate' : m.result.winner < 0 ? 'idle' : 'sad');
    else if (bk.celebrate === p.team && bk.phaseT < 1.6) m.pose(p, 'celebrate');
    else m.pose(p, 'idle');
  }
  ballFree(m, dt);
  if (bk.phase === 'dead' && bk.phaseT > (bk.deadFor || 1.2)) {
    if (!endCheck(m)) check(m, bk.next, false);
  }
}

function doPlay(m, dt, c) {
  const bk = m.bk;
  const b = m.ball;
  bk.clock -= dt;
  bk.shotClock -= dt;
  for (const p of m.people) {
    if (p.isPlayer) playerCtl(m, p, dt, c);
    else if (p.team === bk.poss) aiOffense(m, p, dt);
    else aiDefense(m, p, dt);
  }
  if (b.owner) {
    const o = b.owner;
    carry(m, o, dt);
    // stepped out with the ball
    if (outside(o.x, o.z) && o.bmode !== 'shoot') return turnover(m, 1 - o.team, 'Utanför!');
    if (bk.needClear[o.team] && (isThree(o.x, o.z) || o.z > C[3] - 1.2)) {
      bk.needClear[o.team] = false;
      if (o.team === 0) m.banner('Rensad – nu får ni skjuta!', 'info', 900);
    }
    b.sync();
  } else ballFree(m, dt);
  if (bk.phase !== 'play') return;
  if (bk.shotClock <= 0 && !(bk.shot && !bk.shot.done)) {
    sfx.alarm();
    return turnover(m, 1 - bk.poss, 'Skottklockan!');
  }
  if (bk.clock <= 0 && !bk.sudden && !(bk.shot && !bk.shot.done)) {
    if (m.score[0] !== m.score[1]) return finish(m, m.score[0] > m.score[1] ? 0 : 1);
    bk.sudden = true;
    sfx.whistle(0.8);
    m.banner('Lika! Nästa korg vinner!', 'info', 2200);
  }
}

// ---------------------------------------------------------------------------- the ball
function carry(m, p, dt) {
  const b = m.ball;
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const k = hs(p);
  if (p.bmode === 'shoot') {
    b.x = p.x + fx * 0.12;
    b.z = p.z + fz * 0.12;
    b.y = p.y + 1.62 * k + Math.min(1, p.shotT / 0.2) * 0.12;
  } else if (p.bmode === 'hold') {
    b.x = p.x + fx * 0.3;
    b.z = p.z + fz * 0.3;
    b.y = p.y + 0.95 * k;
  } else {
    // bouncing it at the right hand side
    const sp = Math.hypot(p.vx, p.vz);
    const before = Math.floor(p.dribPh / Math.PI);
    p.dribPh += dt * (sp > 1 ? 9.5 : 7);
    if (Math.floor(p.dribPh / Math.PI) !== before) sfx.bounce(m.vol(p.x, p.z) * 0.45, true);
    b.x = p.x + -fz * 0.3 + fx * 0.2;
    b.z = p.z + fx * 0.3 + fz * 0.2;
    b.y = R + Math.abs(Math.sin(p.dribPh)) * (0.8 * k - R);
  }
  b.vx = p.vx;
  b.vz = p.vz;
  b.vy = 0;
}

// The ball in the air or bouncing: rim, backboard, the basket, catches and rebounds.
function ballFree(m, dt) {
  const bk = m.bk;
  const b = m.ball;
  const steps = Math.max(1, Math.ceil((b.speed() * dt) / 0.06));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const py = b.y;
    const hit = b.fly(h, BALL);
    if (hit > 1) {
      sfx.bounce(m.vol(b.x, b.z) * Math.min(1, hit / 5), true);
      if (bk.phase === 'play' && outside(b.x, b.z)) return turnover(m, bk.lastTeam === 0 ? 1 : 0, 'Utanför!');
    }
    // the rim (the closest point on the ring) and the backboard
    const dx = b.x - RIM.x;
    const dz = b.z - RIM.z;
    const hd = Math.hypot(dx, dz) || 1e-6;
    if (Math.abs(b.y - RIM.y) < 0.4 && hd < RIM_R + 0.4) {
      const rh = b.hitPoint(RIM.x + (dx / hd) * RIM_R, RIM.y, RIM.z + (dz / hd) * RIM_R, RIM_T, 0.5);
      if (rh > 0.6) {
        sfx.rim(m.vol(b.x, b.z) * Math.min(1, rh / 4));
        if (bk.shot) bk.shot.rim = true;
        bk.shotClock = SHOT_CLOCK;
      }
    }
    const bh = b.hitBox(BOARD.x0, BOARD.y0, BOARD.z0, BOARD.x1, BOARD.y1, BOARD.z1, 0.6);
    if (bh > 0.6) sfx.board(m.vol(b.x, b.z) * Math.min(1, bh / 5));
    // through the hoop from above?
    if (py >= RIM.y && b.y < RIM.y && b.vy < 0 && distRim(b.x, b.z) < RIM_R - 0.03 && bk.phase === 'play') {
      scored(m);
      b.vx *= 0.25;
      b.vz *= 0.25;
      b.vy *= 0.5;
    }
  }
  if (bk.shot) bk.shot.t += dt;
  if (bk.phase === 'play') catches(m);
  b.sync();
}

function catches(m) {
  const bk = m.bk;
  const b = m.ball;
  if (b.owner) return;
  let best = null;
  let bd = Infinity;
  for (const p of m.people) {
    if (p.busy > 0 || p.touchCD > 0) continue;
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    const reach = 1.72 * hs(p) + p.y + 0.3;
    if (d > 0.62 || b.y > reach || b.y < 0.08) continue;
    if (Math.hypot(b.vx - p.vx, b.vy, b.vz - p.vz) > 15) continue;
    // a pass going past a defender: they only sometimes get a hand on it
    if (bk.pass && p.team !== bk.pass.from.team) {
      if (bk.pass.tried.has(p)) continue;
      bk.pass.tried.add(p);
      if (rand() > 0.5 * (p.isPlayer ? 1.2 : p.skill)) continue;
    }
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  if (best) gain(m, best);
}

function gain(m, p) {
  const bk = m.bk;
  const b = m.ball;
  const prev = bk.poss;
  const wasShot = bk.shot && !bk.shot.done;
  const intercepted = bk.pass && bk.pass.from.team !== p.team;
  b.owner = p;
  p.bmode = 'dribble';
  p.ai.think = 0.2 + rand() * 0.25;
  b.lastTouch = p;
  bk.lastTeam = p.team;
  bk.pass = null;
  if (bk.shot) bk.shot.done = true;
  bk.shot = null;
  if (prev !== p.team) {
    // change of possession: the ball has to be cleared, new shot clock, new match-ups
    bk.poss = p.team;
    bk.needClear[p.team] = true;
    bk.shotClock = SHOT_CLOCK;
    assign(m, 1 - p.team);
    if (p.team === 0) m.banner(intercepted ? 'Snodd! Ut bakom linjen först' : 'Retur! Ut bakom linjen först', 'good', 1300);
    else if (wasShot) m.banner('Deras retur', 'bad', 900);
    if (intercepted && !p.isPlayer) m.say(p, pick(LINES.steal), 1.2);
  } else if (wasShot) {
    bk.shotClock = SHOT_CLOCK;
    if (p.team === 0) m.banner('Offensiv retur!', 'good', 900);
  }
  sfx.bounce(m.vol(b.x, b.z) * 0.35, true);
}

// ---------------------------------------------------------------------------- shooting
function startShot(m, p) {
  const bk = m.bk;
  p.bmode = 'shoot';
  p.shotT = 0;
  p.shotFrom = { x: p.x, z: p.z };
  p.jumpT = 0;
  p.layup = distRim(p.x, p.z) < 2.0;
  p.yaw = yawTo(RIM.x - p.x, RIM.z - p.z);
  m.pose(p, p.layup ? 'layup' : 'shootSet', true, JUMP_T);
  p.ai.release = 0.24 + rand() * 0.14;
  // the defenders see it coming and jump
  for (const d of m.teams[1 - p.team]) {
    if (d.isPlayer) continue;
    if (dist(d, p) < 2.3) d.ai.contest = 0.08 + rand() * 0.16 / d.skill;
  }
  bk.shotClockStop = true;
}

// a layup: glide in to about a metre in front of the hoop (closer and the ball hits the rim from below)
function layupStep(p, dt) {
  const dx = p.x - RIM.x;
  const dz = Math.max(0.4, p.z - RIM.z);
  const l = Math.hypot(dx, dz) || 1;
  steer(p, (RIM.x + (dx / l) * 1.05 - p.x) * 2.5, (RIM.z + (dz / l) * 1.05 - p.z) * 2.5, dt, 6);
}

function timingOf(t) {
  const v = t / JUMP_T;
  if (v >= SWEET[0] && v <= SWEET[1]) return 'perfect';
  if (v >= 0.28 && v <= 0.8) return 'good';
  return 'poor';
}

function release(m, p, timing) {
  const bk = m.bk;
  const b = m.ball;
  const from = p.shotFrom || p;
  const three = isThree(from.x, from.z);
  const d = distRim(p.x, p.z);
  b.owner = null;
  p.bmode = null;
  m.pose(p, p.layup ? 'layup' : 'shootRelease', true, 0.45);
  // blocked?
  const opps = m.teams[1 - p.team];
  for (const o of opps) {
    if (o.y > 0.14 && dist(o, p) < 0.95 && rand() < (o.isPlayer ? 0.4 : 0.28 * o.skill)) {
      b.vx = gauss() * 2.5 + (p.x - o.x) * 2;
      b.vz = gauss() * 2.5 + (p.z - o.z) * 2;
      b.vy = 1 + rand();
      b.lastTouch = o;
      bk.lastTeam = o.team;
      bk.shot = null;
      p.touchCD = 0.4;
      sfx.board(0.8);
      m.banner('BLOCKAD!', o.team === 0 ? 'good' : 'bad', 1100);
      m.say(o, pick(LINES.block), 1.4);
      return;
    }
  }
  // how likely it goes in
  // (a miss that hits the rim sometimes rattles in anyway, so these are a bit lower than they look)
  let pct = d < 2 ? 0.66 : d < 3.5 ? 0.48 : d < 5.5 ? 0.38 : !three ? 0.33 : d < 7.6 ? 0.26 : 0.1;
  pct *= { perfect: 1.4, good: 1.0, poor: 0.5 }[timing];
  const def = nearestOf(opps, p.x, p.z);
  if (def.d < 1.3) {
    pct *= def.d < 0.8 ? 0.55 : 0.75;
    if (def.o.y > 0.12) pct *= 0.75;
  }
  if (!p.isPlayer) pct *= p.skill;
  else pct *= 1.12; // your shots go in a little more often
  pct = clamp(pct, 0.03, 0.95);
  const make = rand() < pct;
  // aim: (almost) the middle of the rim for a make, the rim or worse for a miss
  const a = rand() * Math.PI * 2;
  let off = make ? rand() * 0.045 : 0.17 + rand() * 0.2;
  if (!make && timing === 'poor' && d > 4 && rand() < 0.3) off = 0.55 + rand() * 0.4;
  const tx = RIM.x + Math.cos(a) * off;
  const tz = RIM.z + Math.sin(a) * off * 0.8;
  let sx = p.x + (-Math.sin(p.yaw)) * 0.15;
  let sz = p.z + (-Math.cos(p.yaw)) * 0.15;
  // never from right under the hoop: the ball would go up through the rim
  const rd = Math.hypot(sx - RIM.x, sz - RIM.z);
  if (rd < 0.95) {
    const ux = rd > 0.01 ? (sx - RIM.x) / rd : 0;
    const uz = rd > 0.01 ? (sz - RIM.z) / rd : 1;
    sx = RIM.x + ux * 0.95;
    sz = Math.max(RIM.z + 0.3, RIM.z + uz * 0.95);
  }
  const sy = b.y;
  const D = Math.max(0.3, Math.hypot(tx - sx, tz - sz));
  const dy = RIM.y - sy;
  // an arc that drops into the hoop at about 50° (flatter shots clip the rim): for a throw from
  // the side, the slope where it lands is tan(launch angle) − 2·dy/D
  const th = Math.min(1.33, Math.atan(ENTRY + (2 * dy) / D));
  const cos = Math.cos(th);
  const v = Math.sqrt((G * D * D) / (2 * cos * cos * Math.max(0.05, D * Math.tan(th) - dy)));
  b.x = sx;
  b.z = sz;
  b.vx = ((tx - sx) / D) * v * Math.cos(th);
  b.vz = ((tz - sz) / D) * v * Math.cos(th);
  b.vy = v * Math.sin(th);
  b.lastTouch = p;
  bk.lastTeam = p.team;
  bk.shot = { team: p.team, by: p, three, pts: three ? 3 : 2, cleared: !bk.needClear[p.team], rim: false, t: 0, timing };
  p.touchCD = 0.35;
  if (m.log) m.log(`skott ${p.name} lag ${p.team} ${d.toFixed(1)} m ${timing} ${Math.round(pct * 100)}% ${make ? 'träff' : 'miss'}`);
  if (p.isPlayer) m.banner(timing === 'perfect' ? 'Perfekt släpp!' : timing === 'good' ? 'Bra släpp' : 'Dåligt släpp', timing === 'perfect' ? 'good' : 'info', 800);
}

function scored(m) {
  const bk = m.bk;
  const shot = bk.shot;
  const team = shot ? shot.team : bk.lastTeam;
  const pts = shot ? shot.pts : 2;
  if (bk.shot) bk.shot.done = true;
  bk.shot = null;
  sfx.swish();
  if (shot && !shot.cleared) {
    m.banner('Räknas inte – bollen var inte rensad!', 'info', 1600);
    return dead(m, 1 - team, 1.3);
  }
  m.score[team] += pts;
  if (team === 0) sfx.cheer(true);
  else sfx.groan();
  m.banner(`${pts === 3 ? 'TREPOÄNGARE!' : 'KORG!'} ${m.score[0]}–${m.score[1]}`, team === 0 ? 'good' : 'bad', 1700);
  if (shot && shot.by && !shot.by.isPlayer) m.say(shot.by, pick(pts === 3 ? LINES.three : LINES.make), 1.6);
  m.onGoal(team, { scorer: shot && shot.by, points: pts, three: pts === 3 });
  bk.celebrate = team;
  dead(m, 1 - team, 1.5);
}

function turnover(m, team, why) {
  const bk = m.bk;
  m.banner(`${why} ${team === 0 ? 'Er boll' : 'Deras boll'}`, team === 0 ? 'good' : 'bad', 1300);
  dead(m, team, 1.0);
}

// The ball is dead for a moment; then `next` checks it at the top.
function dead(m, next, t) {
  const bk = m.bk;
  const b = m.ball;
  if (b.owner) {
    b.owner.bmode = null;
    b.owner = null;
  }
  bk.phase = 'dead';
  bk.phaseT = 0;
  bk.next = next;
  bk.deadFor = t;
  bk.shot = null;
  bk.pass = null;
  m.charge = -1;
}

// Somebody reached 11, or a basket in sudden death.
function endCheck(m) {
  const bk = m.bk;
  const s = m.score;
  if (s[0] >= TARGET || s[1] >= TARGET) return finish(m, s[0] > s[1] ? 0 : 1);
  if (bk.sudden && s[0] !== s[1]) return finish(m, s[0] > s[1] ? 0 : 1);
  if (bk.clock <= 0 && !bk.sudden && s[0] !== s[1]) return finish(m, s[0] > s[1] ? 0 : 1);
  if (bk.clock <= 0 && !bk.sudden) {
    bk.sudden = true;
    m.banner('Lika! Nästa korg vinner!', 'info', 2200);
  }
  return false;
}
function finish(m, winner) {
  const bk = m.bk;
  for (let i = 0; i < 3; i++) setTimeout(() => sfx.whistle(0.9), i * 380);
  bk.phase = 'over';
  bk.phaseT = 0;
  if (m.ball.owner) {
    m.ball.owner.bmode = null;
    m.ball.owner = null;
  }
  m.finish(winner);
  return true;
}

// ---------------------------------------------------------------------------- passing and stealing
function passTo(m, p, r) {
  const bk = m.bk;
  const b = m.ball;
  b.owner = null;
  p.bmode = null;
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const sx = p.x + fx * 0.3;
  const sz = p.z + fz * 0.3;
  const sy = p.y + 1.0 * hs(p);
  const lead = clamp(dist(p, r) / 9.5, 0.15, 0.8);
  const tx = clamp(r.x + r.vx * lead, C[0] + 0.3, C[2] - 0.3);
  const tz = clamp(r.z + r.vz * lead, C[1] + 0.3, C[3] - 0.3);
  const ty = 1.05 * hs(r);
  const D = Math.max(0.5, Math.hypot(tx - sx, tz - sz));
  const t = D / 9.5;
  const err = gauss() * (p.isPlayer ? 0.03 : 0.05 / p.skill);
  const ang = Math.atan2(tz - sz, tx - sx) + err;
  b.x = sx;
  b.z = sz;
  b.y = sy;
  b.vx = Math.cos(ang) * 9.5;
  b.vz = Math.sin(ang) * 9.5;
  b.vy = (ty - sy + 0.5 * G * t * t) / t;
  b.lastTouch = p;
  bk.lastTeam = p.team;
  bk.pass = { from: p, to: r, tried: new Set() };
  p.touchCD = 0.3;
  r.ai.expect = 1.2;
  m.pose(p, 'pass', true, 0.3);
  sfx.bounce(m.vol(sx, sz) * 0.25, true);
}

function trySteal(m, p, own) {
  const bk = m.bk;
  const b = m.ball;
  p.stealCD = p.isPlayer ? 1.0 : 1.3 + rand();
  m.pose(p, 'catch', true, 0.3);
  if (Math.hypot(b.x - p.x, b.z - p.z) > 1.25 || own.bmode === 'shoot') {
    p.busy = 0.25;
    return;
  }
  // reaching in from behind the one dribbling rarely works
  const fx = -Math.sin(own.yaw);
  const fz = -Math.cos(own.yaw);
  const front = ((p.x - own.x) * fx + (p.z - own.z) * fz) / (dist(p, own) || 1);
  // the students find it harder to steal from you than from each other
  let chance = (p.isPlayer ? 0.24 : 0.2 * p.skill) * (own.isPlayer ? 0.65 : 1 / own.skill);
  if (front < -0.2) chance *= 0.5;
  if (rand() < chance) {
    if (rand() < 0.5) {
      gain(m, p);
      bk.needClear[p.team] = true;
    } else {
      b.owner = null;
      own.bmode = null;
      b.vx = (p.x - own.x) * 2 + gauss();
      b.vz = (p.z - own.z) * 2 + gauss();
      b.vy = 1.5;
      b.lastTouch = p;
      bk.lastTeam = p.team;
    }
    own.touchCD = 0.5;
    own.busy = 0.25;
    sfx.bounce(0.6, true);
  } else p.busy = p.isPlayer ? 0.4 : 0.35;
}

// ---------------------------------------------------------------------------- you
function playerCtl(m, p, dt, c) {
  const bk = m.bk;
  const b = m.ball;
  if (b.owner === p && p.bmode === 'shoot') {
    // up in the air, the shot meter fills: let go in the green
    p.shotT += dt;
    m.meter = { v: clamp(p.shotT / JUMP_T, 0, 1), sweet: SWEET };
    if (p.layup) layupStep(p, dt);
    else steer(p, 0, 0, dt, 12);
    if (!c.actionHeld || p.shotT > 1.0) release(m, p, timingOf(p.shotT));
    return;
  }
  if (p.busy > 0) {
    steer(p, 0, 0, dt, 6);
    return;
  }
  const have = b.owner === p;
  let speed = RUN;
  if (c.sprint && m.stamina > 0.04 && c.mag > 0.2) {
    speed = SPRINT;
    m.stamina = Math.max(0, m.stamina - dt * 0.24);
  } else m.stamina = Math.min(1, m.stamina + dt * (c.mag > 0.2 ? 0.08 : 0.16));
  if (have) speed *= 0.88;
  steer(p, c.wx * speed, c.wz * speed, dt, 10);
  if (c.mag < 0.1) {
    if (have) faceYaw(p, yawTo(RIM.x - p.x, RIM.z - p.z), dt, 4);
    else lookAt(p, b.x, b.z, dt, 5);
  }
  const defending = b.owner && b.owner.team !== p.team;
  m.pose(p, have ? 'dribble' : defending ? 'defend' : 'idle');
  if (have) {
    if (c.actionDown) startShot(m, p);
    else if (c.jumpDown) {
      const r = mateOf(m, p);
      if (r) passTo(m, p, r);
    }
    return;
  }
  if (c.actionDown) {
    if (b.owner && b.owner.team === p.team) {
      bk.call = 1.4;
      m.pose(p, 'callBall', true, 0.6);
      m.say(p, pick(LINES.call), 1.2);
    } else if (b.owner && p.stealCD <= 0) trySteal(m, p, b.owner);
  }
  if (c.jumpDown && p.jumpT < 0) {
    p.jumpT = 0;
    m.pose(p, 'block', true, JUMP_T);
  }
}

// ---------------------------------------------------------------------------- the students
function aiShooting(m, p, dt) {
  p.shotT += dt;
  if (p.layup) layupStep(p, dt);
  else steer(p, 0, 0, dt, 8);
  if (p.shotT >= p.ai.release) {
    const r = rand() * p.skill;
    release(m, p, r > 0.72 ? 'perfect' : r > 0.2 ? 'good' : 'poor');
  }
}

// jumping for a rebound or to contest a shot
function aiJump(m, p, dt) {
  const b = m.ball;
  if (p.ai.contest !== undefined && p.ai.contest !== null) {
    p.ai.contest -= dt;
    if (p.ai.contest <= 0) {
      p.ai.contest = null;
      if (p.jumpT < 0) {
        p.jumpT = 0;
        m.pose(p, 'block', true, JUMP_T);
      }
    }
  }
  if (!b.owner && p.jumpT < 0 && b.vy < 0 && b.y > 1.9 && b.y < 2.9 && Math.hypot(b.x - p.x, b.z - p.z) < 0.8 && rand() < 0.3) {
    p.jumpT = 0;
    m.pose(p, 'block', true, JUMP_T);
  }
}

// where a loose ball will come down to catching height
function landing(m) {
  const b = m.ball;
  const h = 1.5;
  if (b.y > h || b.vy > 0) {
    const t = (b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 2 * G * (b.y - h)))) / G;
    return { x: b.x + b.vx * t, z: b.z + b.vz * t };
  }
  return { x: b.x + b.vx * 0.3, z: b.z + b.vz * 0.3 };
}

// loose ball: the closest of each team goes for it, the other waits near the basket
function aiLoose(m, p, dt) {
  const b = m.ball;
  const q = landing(m);
  const mate = mateOf(m, p);
  const mine = Math.hypot(q.x - p.x, q.z - p.z);
  const theirs = mate ? Math.hypot(q.x - mate.x, q.z - mate.z) : Infinity;
  if (mine <= theirs || (mate && mate.isPlayer && mate.speed < 1)) {
    runTo(p, clamp(q.x, C[0] - 0.2, C[2] + 0.2), clamp(q.z, C[1] - 0.2, C[3] + 0.2), AI_RUN * p.skill * 1.05, dt);
  } else {
    const a = Math.atan2(p.z - RIM.z, p.x - RIM.x);
    runTo(p, RIM.x + Math.cos(a) * 2.2, Math.max(RIM.z + 0.6, RIM.z + Math.sin(a) * 2.2), AI_RUN * p.skill, dt);
  }
  lookAt(p, b.x, b.z, dt, 6);
  m.pose(p, 'idle');
}

function aiOffense(m, p, dt) {
  const bk = m.bk;
  const b = m.ball;
  aiJump(m, p, dt);
  if (p.busy > 0) {
    steer(p, 0, 0, dt, 5);
    return;
  }
  if (b.owner === p) {
    if (p.bmode === 'shoot') return aiShooting(m, p, dt);
    return aiHandler(m, p, dt);
  }
  if (!b.owner) {
    if (bk.pass && bk.pass.to === p) {
      runTo(p, b.x + b.vx * 0.15, b.z + b.vz * 0.15, AI_RUN * p.skill, dt);
      lookAt(p, b.x, b.z, dt, 8);
      return;
    }
    return aiLoose(m, p, dt);
  }
  // a team-mate has the ball: find space
  if (b.owner.team === p.team && b.owner.bmode === 'shoot') {
    // crash the boards
    const a = Math.atan2(p.z - RIM.z, p.x - RIM.x);
    runTo(p, RIM.x + Math.cos(a) * 1.8, Math.max(RIM.z + 0.6, RIM.z + Math.sin(a) * 1.8), AI_RUN * p.skill, dt);
    m.pose(p, 'idle');
    return;
  }
  p.ai.spotT -= dt;
  const h = b.owner;
  if (!p.ai.spot || p.ai.spotT <= 0 || Math.hypot(p.ai.spot[0] - h.x, p.ai.spot[1] - h.z) < 2.6) {
    p.ai.spotT = 1.8 + rand() * 2.4;
    const ok = SPOTS.filter((s) => Math.hypot(s[0] - h.x, s[1] - h.z) > 3.2);
    p.ai.spot = pick(ok.length ? ok : SPOTS);
  }
  runTo(p, p.ai.spot[0], p.ai.spot[1], AI_RUN * p.skill * 0.85, dt);
  if (p.speed < 0.6) lookAt(p, h.x, h.z, dt, 6);
  m.pose(p, 'idle');
}

function aiHandler(m, p, dt) {
  const bk = m.bk;
  const opps = m.teams[1 - p.team];
  const mate = mateOf(m, p);
  const def = nearestOf(opps, p.x, p.z);
  const d = distRim(p.x, p.z);
  m.pose(p, 'dribble');
  p.ai.think -= dt;
  if (bk.needClear[p.team]) {
    // take it out behind the line first
    const a = Math.atan2(p.z - RIM.z, p.x - RIM.x);
    const tx = clamp(RIM.x + Math.cos(a) * 7.4, C[0] + 0.6, C[2] - 0.6);
    const tz = clamp(Math.max(RIM.z + Math.sin(a) * 7.4, -9), C[1] + 0.5, C[3] - 0.5);
    runTo(p, tx, tz, AI_RUN * p.skill * 0.9, dt);
    if (p.ai.think <= 0) {
      p.ai.think = 0.4;
      if (bk.call > 0 && mate && mate.isPlayer && isThree(mate.x, mate.z) && !laneBlocked(p.x, p.z, mate.x, mate.z, opps, 0.5)) {
        bk.call = 0;
        passTo(m, p, mate);
      }
    }
    return;
  }
  if (p.ai.think <= 0) {
    p.ai.think = 0.25 + rand() * 0.2;
    const mateOpen = mate && nearestOf(opps, mate.x, mate.z).d > 1.7 && !laneBlocked(p.x, p.z, mate.x, mate.z, opps, 0.5);
    if (bk.call > 0 && mate && mate.isPlayer && !laneBlocked(p.x, p.z, mate.x, mate.z, opps, 0.45)) {
      bk.call = 0;
      return passTo(m, p, mate);
    }
    const open = def.d > 1.5;
    const three = isThree(p.x, p.z);
    let sp = 0;
    if (d < 1.9) sp = 0.75;
    else if (bk.shotClock < 2.5) sp = 1;
    else if (open && d < 7.6) sp = three ? 0.32 : 0.42;
    else if (d < 5 && def.d > 0.9) sp = 0.12;
    if (rand() < sp) return startShot(m, p);
    if (def.d < 1.2 && mateOpen && rand() < 0.45) return passTo(m, p, mate);
    if (mateOpen && rand() < 0.08) return passTo(m, p, mate);
    p.ai.drive = rand() < 0.55 ? 'rim' : 'spot';
    if (p.ai.drive === 'spot') p.ai.dspot = pick(SPOTS);
  }
  // drive to the basket (around the defender) or to a new spot
  let tx = p.ai.drive === 'spot' && p.ai.dspot ? p.ai.dspot[0] : RIM.x;
  let tz = p.ai.drive === 'spot' && p.ai.dspot ? p.ai.dspot[1] : RIM.z + 0.9;
  let dx = tx - p.x;
  let dz = tz - p.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  if (def.o && def.d < 1.8) {
    const ox = def.o.x - p.x;
    const oz = def.o.z - p.z;
    if ((ox * dx + oz * dz) / def.d > 0.3) {
      const s = ox * dz - oz * dx > 0 ? 1 : -1;
      const px = -dz * s;
      const pz = dx * s;
      dx += px * 1.1;
      dz += pz * 1.1;
    }
  }
  const dl = Math.hypot(dx, dz) || 1;
  const spd = AI_RUN * p.skill * 0.85;
  if (l < 0.4) steer(p, 0, 0, dt, 8);
  else steer(p, (dx / dl) * spd, (dz / dl) * spd, dt, 8);
}

function aiDefense(m, p, dt) {
  const b = m.bk && m.ball;
  aiJump(m, p, dt);
  if (p.busy > 0) {
    steer(p, 0, 0, dt, 5);
    return;
  }
  if (!b.owner) return aiLoose(m, p, dt);
  const man = p.ai.man && m.teams[1 - p.team].includes(p.ai.man) ? p.ai.man : m.teams[1 - p.team][0];
  const onBall = b.owner === man;
  const gap = onBall ? 0.95 : 1.7;
  const dx = RIM.x - man.x;
  const dz = RIM.z + 0.6 - man.z;
  const l = Math.hypot(dx, dz) || 1;
  let tx = man.x + (dx / l) * gap;
  let tz = man.z + (dz / l) * gap;
  if (!onBall) {
    tx += (b.x - tx) * 0.25;
    tz += (b.z - tz) * 0.25;
  }
  runTo(p, tx, tz, AI_RUN * p.skill * 1.02, dt, 10);
  lookAt(p, b.x, b.z, dt, 8);
  m.pose(p, 'defend');
  if (onBall && man.bmode === 'dribble' && p.stealCD <= 0 && Math.hypot(b.x - p.x, b.z - p.z) < 1.0) {
    if (rand() < 0.5) trySteal(m, p, man);
    else p.stealCD = 0.6 + rand();
  }
}

// ---------------------------------------------------------------------------- camera and HUD
// Behind the half court, looking at the hoop.
function camera(m) {
  const b = m.ball;
  const fx = CX + clamp(b.x - CX, -6, 6) * 0.4;
  return { x: fx, y: 7.8, z: -0.4, lx: CX + clamp(b.x - CX, -6, 6) * 0.6, ly: 0.3, lz: -8.8, fov: 56 };
}

function board(m) {
  const bk = m.bk;
  let sub = bk.sudden ? 'Nästa korg vinner' : `Först till ${TARGET}`;
  if (bk.phase === 'play') {
    sub += ` · skottklocka ${Math.max(0, Math.ceil(bk.shotClock))}`;
    if (bk.poss === 0 && bk.needClear[0]) sub = 'Ut bakom linjen först!';
  }
  return { clock: clock(bk.clock), sub };
}

function controls(m) {
  const b = m.ball;
  const me = m.me;
  if (b.owner === me && me.bmode === 'shoot') return { action: 'Släpp!', jump: 'Passa', keys: 'Släpp <kbd>E</kbd> när mätaren är i det gröna!' };
  if (b.owner === me) return { action: 'Skjut', jump: 'Passa', keys: '<kbd>E</kbd> håll för att skjuta – släpp i det gröna · <kbd>Space</kbd> passa · <kbd>Shift</kbd> spurta' };
  const mate = b.owner && b.owner.team === me.team;
  return {
    action: mate ? 'Ropa' : 'Sno',
    jump: 'Hoppa',
    keys: mate ? '<kbd>E</kbd> ropa på bollen · <kbd>Space</kbd> hoppa · <kbd>Shift</kbd> spurta' : '<kbd>E</kbd> sno bollen · <kbd>Space</kbd> hoppa/blocka · <kbd>Shift</kbd> spurta',
  };
}
