// The guns of Palmera Bay: what each one does, what it costs in the gun shop, and how it looks.
// Every gun is built from boxes, tubes and cones here (no model files), so the same parts make the
// gun in your hands, the ones spinning on the street, the ones hanging on the wall of the gun shop
// and the little side views in the HUD and the shop menu.
import * as THREE from '../lib/three.min.js';
import { GB, col } from './geo.js';
import * as T from './textures.js';

// the order Q goes through them; SLOT is the number key (pressing it again picks the other one in that slot)
export const ORDER = ['fists', 'bat', 'pistol', 'revolver', 'smg', 'shotgun', 'rifle', 'sniper', 'minigun', 'launcher', 'rpg'];
export const SLOT = { fists: 1, bat: 1, pistol: 2, revolver: 2, smg: 3, shotgun: 4, rifle: 5, sniper: 6, minigun: 7, launcher: 8, rpg: 8 };
// rate: seconds between shots; spread: aimed, hip: from the hip; muzzle and fore (the left hand) in the gun's
// own frame; stock: how far in front of the shoulder the grip is; low: held this much lower (at the hip)
export const GUNS = {
  fists: { name: 'Fists', melee: true, rate: 0.42, dmg: 26 },
  bat: { name: 'Baseball bat', melee: true, swing: true, rate: 0.62, dmg: 55, reach: 2.0, fore: [0, 0, 0.11] },
  pistol: { name: 'Pistol', rate: 0.17, dmg: 34, spread: 0.008, hip: 0.03, range: 100, kick: 0.03, muzzle: [0, 0.04, 0.16], two: false },
  revolver: { name: 'Revolver', rate: 0.48, dmg: 75, spread: 0.004, hip: 0.035, range: 130, kick: 0.085, muzzle: [0, 0.052, 0.28], two: false },
  smg: { name: 'SMG', rate: 0.075, auto: true, dmg: 16, spread: 0.028, hip: 0.05, range: 75, kick: 0.014, muzzle: [0, 0.035, 0.3], fore: [0, -0.03, 0.15], stock: 0.245, two: true },
  shotgun: { name: 'Shotgun', rate: 0.8, dmg: 14, pellets: 8, spread: 0.06, hip: 0.08, range: 40, kick: 0.09, muzzle: [0, 0.045, 0.63], fore: [0, 0.0, 0.23], stock: 0.42, two: true },
  rifle: { name: 'Rifle', rate: 0.1, auto: true, dmg: 28, spread: 0.01, hip: 0.045, range: 160, kick: 0.022, muzzle: [0, 0.04, 0.58], fore: [0, 0.0, 0.23], stock: 0.36, two: true },
  sniper: { name: 'Sniper rifle', rate: 1.1, dmg: 150, spread: 0.0006, hip: 0.07, range: 320, kick: 0.06, muzzle: [0, 0.035, 0.97], fore: [0, -0.005, 0.33], stock: 0.4, two: true, scope: true },
  minigun: { name: 'Minigun', rate: 0.045, auto: true, spin: true, dmg: 12, spread: 0.038, hip: 0.05, range: 95, kick: 0.007, muzzle: [0, 0.09, 0.97], fore: [0, 0.2, 0.17], stock: 0.12, low: 0.34, two: true, heavy: true },
  launcher: { name: 'Grenade launcher', rate: 0.8, proj: 'grenade', speed: 24, spread: 0.008, hip: 0.025, range: 70, kick: 0.09, muzzle: [0, 0.05, 0.53], fore: [0, -0.035, 0.31], stock: 0.36, two: true },
  rpg: { name: 'Rocket launcher', rate: 1.5, proj: 'rocket', speed: 58, spread: 0.003, hip: 0.015, range: 220, kick: 0.12, muzzle: [0, 0.11, 0.96], fore: [0, -0.03, 0.24], stock: 0.1, two: true },
};
// what the gun shop asks for them (the shots never run out, so you only ever buy a gun once)
export const PRICES = { bat: 60, pistol: 150, revolver: 400, smg: 650, shotgun: 800, rifle: 1300, sniper: 2200, launcher: 3200, rpg: 4500, minigun: 6000 };

// the parts of each gun: boxes [cx, cy, cz, sx, sy, sz, tilt, colour], tubes [y, z0, z1, r, colour, x]
// and cones [y, z0, z1, r0, r1, colour] along the barrel (+z is forward, +y is up, the origin is where the hand grips)
export const PARTS = {
  bat: [
    ['cone', 0, -0.07, 0.84, 0.017, 0.037, 'ash'],
    ['tube', 0, -0.06, 0.2, 0.021, 'tape'],
    ['tube', 0, -0.1, -0.06, 0.03, 'ash'],
  ],
  pistol: [
    ['box', 0, 0.04, 0.055, 0.03, 0.032, 0.21, 0, 'steel'],
    ['box', 0, 0.015, 0.06, 0.028, 0.022, 0.15, 0, 'black'],
    ['box', 0, -0.045, -0.012, 0.03, 0.11, 0.042, 0.25, 'grip'],
    ['box', 0, -0.012, 0.04, 0.008, 0.02, 0.045, 0, 'black'],
  ],
  revolver: [
    ['tube', 0.052, 0.06, 0.28, 0.012, 'chrome'],
    ['box', 0, 0.068, 0.16, 0.012, 0.014, 0.24, 0, 'chrome'],
    ['box', 0, 0.04, 0.02, 0.028, 0.06, 0.1, 0, 'chrome'],
    ['tube', 0.042, 0.0, 0.085, 0.031, 'steel'],
    ['box', 0, -0.05, -0.035, 0.03, 0.11, 0.045, 0.35, 'wood'],
    ['box', 0, 0.07, -0.035, 0.01, 0.025, 0.03, 0, 'black'],
    ['box', 0, -0.008, 0.035, 0.008, 0.026, 0.04, 0, 'black'],
    ['box', 0, 0.082, 0.27, 0.006, 0.014, 0.012, 0, 'black'],
  ],
  smg: [
    ['box', 0, 0.03, 0.065, 0.042, 0.06, 0.27, 0, 'black'],
    ['tube', 0.035, 0.2, 0.3, 0.011, 'steel'],
    ['box', 0, -0.05, -0.005, 0.032, 0.1, 0.04, 0.2, 'grip'],
    ['box', 0, -0.085, 0.1, 0.026, 0.14, 0.036, -0.12, 'black'],
    ['box', 0, -0.025, 0.155, 0.026, 0.05, 0.032, 0, 'grip'],
    ['box', 0, 0.02, -0.15, 0.012, 0.03, 0.17, 0, 'steel'],
    ['box', 0, 0.0, -0.235, 0.022, 0.075, 0.016, 0, 'black'],
  ],
  shotgun: [
    ['box', 0, 0.028, 0.0, 0.045, 0.065, 0.2, 0, 'black'],
    ['tube', 0.048, 0.08, 0.63, 0.014, 'steel'],
    ['tube', 0.012, 0.08, 0.52, 0.013, 'black'],
    ['tube', 0.012, 0.2, 0.37, 0.023, 'wood'],
    ['box', 0, -0.005, -0.25, 0.04, 0.075, 0.3, 0.12, 'wood'],
    ['box', 0, -0.03, -0.405, 0.044, 0.12, 0.028, 0.1, 'black'],
    ['box', 0, -0.05, -0.04, 0.03, 0.09, 0.04, 0.35, 'wood'],
  ],
  rifle: [
    ['box', 0, 0.03, 0.04, 0.045, 0.07, 0.3, 0, 'black'],
    ['tube', 0.042, 0.18, 0.58, 0.01, 'black'],
    ['box', 0, 0.036, 0.3, 0.052, 0.056, 0.22, 0, 'tan'],
    ['box', 0, 0.074, 0.06, 0.02, 0.014, 0.28, 0, 'black'],
    ['box', 0, 0.09, -0.06, 0.022, 0.03, 0.035, 0, 'black'],
    ['box', 0, 0.078, 0.39, 0.012, 0.045, 0.012, 0, 'black'],
    ['box', 0, -0.06, 0.11, 0.028, 0.13, 0.05, -0.28, 'black'],
    ['box', 0, -0.05, -0.02, 0.03, 0.1, 0.04, 0.3, 'tan'],
    ['box', 0, 0.02, -0.22, 0.04, 0.07, 0.24, 0, 'tan'],
    ['box', 0, 0.0, -0.345, 0.046, 0.11, 0.026, 0, 'black'],
  ],
  sniper: [
    ['box', 0, 0.03, 0.05, 0.044, 0.065, 0.3, 0, 'black'],
    ['tube', 0.035, 0.2, 0.97, 0.011, 'black'],
    ['tube', 0.035, 0.88, 0.97, 0.016, 'black'],
    ['box', 0, 0.022, 0.33, 0.05, 0.06, 0.28, 0, 'olive'],
    ['box', 0, 0.01, -0.22, 0.042, 0.085, 0.3, 0.04, 'olive'],
    ['box', 0, -0.015, -0.385, 0.046, 0.14, 0.03, 0, 'black'],
    ['box', 0, -0.05, -0.03, 0.03, 0.1, 0.04, 0.32, 'olive'],
    ['box', 0, 0.085, 0.06, 0.016, 0.03, 0.14, 0, 'black'],
    ['tube', 0.112, -0.06, 0.2, 0.02, 'black'],
    ['cone', 0.112, 0.17, 0.25, 0.02, 0.03, 'black'],
    ['cone', 0.112, -0.11, -0.05, 0.027, 0.02, 'black'],
    ['box', 0.03, 0.07, 0.12, 0.012, 0.012, 0.035, 0, 'steel'],
  ],
  minigun: [
    ['box', 0, 0.09, 0.12, 0.15, 0.15, 0.34, 0, 'steel'],
    ['box', 0, 0.09, 0.3, 0.12, 0.12, 0.04, 0, 'black'],
    ['box', 0, -0.03, 0.0, 0.03, 0.13, 0.045, 0.15, 'grip'],
    ['box', 0, 0.2, 0.17, 0.03, 0.03, 0.2, 0, 'black'],
    ['box', 0, 0.175, 0.09, 0.025, 0.05, 0.025, 0, 'black'],
    ['box', 0, 0.175, 0.25, 0.025, 0.05, 0.025, 0, 'black'],
    ['box', 0.11, 0.04, 0.12, 0.08, 0.14, 0.2, 0, 'olive'],
    ['box', 0, 0.09, -0.07, 0.11, 0.11, 0.05, 0, 'black'],
  ],
  launcher: [
    ['tube', 0.05, 0.1, 0.53, 0.032, 'black'],
    ['tube', 0.05, 0.47, 0.53, 0.038, 'black'],
    ['tube', 0.03, -0.03, 0.15, 0.068, 'steel'],
    ['box', 0, 0.045, -0.06, 0.04, 0.07, 0.1, 0, 'black'],
    ['box', 0, 0.03, -0.24, 0.032, 0.05, 0.3, 0, 'black'],
    ['box', 0, 0.0, -0.4, 0.045, 0.12, 0.03, 0, 'black'],
    ['box', 0, -0.05, -0.04, 0.03, 0.1, 0.04, 0.3, 'grip'],
    ['box', 0, -0.04, 0.31, 0.028, 0.09, 0.035, -0.15, 'grip'],
    ['box', 0, 0.1, 0.4, 0.008, 0.03, 0.012, 0, 'black'],
  ],
  rpg: [
    ['tube', 0.11, -0.56, 0.62, 0.045, 'olive'],
    ['cone', 0.11, -0.72, -0.56, 0.068, 0.045, 'olive'],
    ['tube', 0.11, 0.5, 0.62, 0.05, 'black'],
    ['tube', 0.11, -0.2, -0.08, 0.05, 'black'],
    ['cone', 0.11, 0.62, 0.8, 0.032, 0.07, 'warhead'],
    ['cone', 0.11, 0.8, 0.96, 0.07, 0.008, 'warhead'],
    ['box', 0, -0.04, 0.0, 0.03, 0.1, 0.04, 0.25, 'black'],
    ['box', 0, -0.03, 0.24, 0.028, 0.08, 0.035, 0, 'black'],
    ['box', 0.055, 0.19, 0.14, 0.012, 0.05, 0.04, 0, 'black'],
  ],
};
// the minigun's six barrels spin (they are a mesh of their own, around its axis)
export const SPIN = {
  minigun: { y: 0.09, parts: [...[0, 1, 2, 3, 4, 5].map((i) => ['tube', Math.sin((i * Math.PI) / 3) * 0.042, 0.29, 0.97, 0.011, 'steel', Math.cos((i * Math.PI) / 3) * 0.042]), ['tube', 0, 0.62, 0.66, 0.058, 'black'], ['tube', 0, 0.9, 0.94, 0.058, 'black'], ['tube', 0, 0.29, 0.97, 0.016, 'black']] },
};
export const PAL = { steel: '#3a3e45', black: '#1b1c1f', grip: '#2c2723', wood: '#7b4a26', tan: '#a8916b', chrome: '#9aa1a8', olive: '#4c5530', ash: '#c9a06a', tape: '#1d2a44', warhead: '#59613a' };
const UNIT = new THREE.BoxGeometry(1, 1, 1), TUBE = new THREE.CylinderGeometry(1, 1, 1, 10);
const CONES = new Map();
const cone = (r0, r1) => {
  const k = r0.toFixed(3) + ',' + r1.toFixed(3);
  if (!CONES.has(k)) CONES.set(k, new THREE.CylinderGeometry(r1, r0, 1, 12));
  return CONES.get(k);
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();

// add the parts of a gun to a geometry builder (through a matrix: where it is and which way it points)
export function addParts(g, parts, M = null, dy = 0) {
  for (const p of parts) {
    if (p[0] === 'box') {
      const [, cx, cy, cz, sx, sy, sz, rx, c] = p;
      _m.compose(V(cx, cy + dy, cz), _q.setFromEuler(_e.set(rx, 0, 0)), V(sx, sy, sz));
      g.addGeometry(UNIT, M ? _m2.multiplyMatrices(M, _m) : _m, col(PAL[c]));
    } else if (p[0] === 'tube') {
      const [, y, z0, z1, r, c, x = 0] = p;
      _m.compose(V(x, y + dy, (z0 + z1) / 2), _q.setFromEuler(_e.set(Math.PI / 2, 0, 0)), V(r, z1 - z0, r));
      g.addGeometry(TUBE, M ? _m2.multiplyMatrices(M, _m) : _m, col(PAL[c]));
    } else {
      const [, y, z0, z1, r0, r1, c] = p;
      _m.compose(V(0, y + dy, (z0 + z1) / 2), _q.setFromEuler(_e.set(Math.PI / 2, 0, 0)), V(1, z1 - z0, 1));
      g.addGeometry(cone(r0, r1), M ? _m2.multiplyMatrices(M, _m) : _m, col(PAL[c]));
    }
  }
}
// which: 'all' (a whole gun), 'body' (without the spinning barrels) or 'spin' (only those, around their axis)
export function gunGeometry(kind, which = 'all') {
  const g = new GB(true);
  if (which !== 'spin') addParts(g, PARTS[kind]);
  const S = SPIN[kind];
  if (S && which !== 'body') addParts(g, S.parts, null, which === 'spin' ? 0 : S.y);
  return g.geometry();
}
// a whole gun into a geometry builder (the gun shop's walls and glass cases)
export function gunInto(g, kind, M) {
  addParts(g, PARTS[kind], M);
  const S = SPIN[kind];
  if (S) addParts(g, S.parts, M, S.y);
}

// a flat side view of a gun for the HUD and the shop menu (drawn from the same parts)
export function gunIcon(kind) {
  const c = T.canvas(160, 64), g = c.getContext('2d');
  const emoji = { fists: '👊', armor: '🛡️', health: '❤️' }[kind];
  if (emoji) {
    g.font = '44px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emoji, 80, 34);
    return c.toDataURL();
  }
  const parts = [...PARTS[kind], ...(SPIN[kind] ? SPIN[kind].parts.map((p) => (p[0] === 'tube' ? ['tube', p[1] + SPIN[kind].y, p[2], p[3], p[4]] : p)) : [])];
  let z0 = 1, z1 = -1, y0 = 1, y1 = -1;
  const shapes = parts.map((p) => {
    if (p[0] === 'box') {
      const [, , cy, cz, , sy, sz, rx] = p;
      return { cy, cz, sy, sz, rx };
    }
    if (p[0] === 'tube') {
      const [, y, a, b, r] = p;
      return { cy: y, cz: (a + b) / 2, sy: r * 2, sz: b - a, rx: 0 };
    }
    const [, y, a, b, r0, r1] = p;
    return { cy: y, cz: (a + b) / 2, sy: Math.max(r0, r1) * 2, sz: b - a, rx: 0, r0, r1 };
  });
  // (a bat is long and thin: drawn a bit fatter, or it is just a line at HUD size)
  if (kind === 'bat')
    for (const s of shapes) {
      s.cy *= 2;
      s.sy *= 2;
      if (s.r0 !== undefined) {
        s.r0 *= 2;
        s.r1 *= 2;
      }
    }
  for (const s of shapes) {
    const ext = Math.max(s.sy, s.sz) / 2;
    z0 = Math.min(z0, s.cz - ext);
    z1 = Math.max(z1, s.cz + ext);
    y0 = Math.min(y0, s.cy - ext * 0.6);
    y1 = Math.max(y1, s.cy + ext * 0.6);
  }
  const k = Math.min(140 / (z1 - z0), 50 / (y1 - y0));
  const ox = 80 - ((z0 + z1) / 2) * k, oy = 32 + ((y0 + y1) / 2) * k;
  for (const pass of [0, 1])
    for (const s of shapes) {
      g.save();
      g.translate(ox + s.cz * k, oy - s.cy * k);
      g.rotate(s.rx);
      g.fillStyle = pass ? '#ffffff' : 'rgba(10,6,25,.85)';
      const pad = pass ? 0 : 2.5;
      if (s.r0 !== undefined) {
        // a cone: a trapezoid from r0 (back) to r1 (front)
        const hz = (s.sz / 2) * k;
        g.beginPath();
        g.moveTo(-hz - pad, -s.r0 * k - pad);
        g.lineTo(hz + pad, -s.r1 * k - pad);
        g.lineTo(hz + pad, s.r1 * k + pad);
        g.lineTo(-hz - pad, s.r0 * k + pad);
        g.closePath();
        g.fill();
      } else g.fillRect((-s.sz / 2) * k - pad, (-s.sy / 2) * k - pad, s.sz * k + pad * 2, s.sy * k + pad * 2);
      g.restore();
    }
  return c.toDataURL();
}

// what flies out of the launchers: a grenade and a rocket (with its fins)
export function shellGeometry(kind) {
  const g = new GB(true);
  if (kind === 'grenade') {
    g.ball(0, 0, 0, 0.045, 0.045, 0.06, col('#4c5530'), 8);
    g.cyl(0, -0.01, -0.06, 0.03, 0.03, 0.02, col('#9aa1a8'), 8);
  } else {
    addParts(g, [['tube', 0, -0.3, 0.12, 0.032, 'olive'], ['cone', 0, 0.12, 0.28, 0.045, 0.005, 'warhead'], ['cone', 0, -0.02, 0.12, 0.032, 0.045, 'warhead']]);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      _m.compose(V(Math.cos(a) * 0.05, Math.sin(a) * 0.05, -0.26), _q.setFromEuler(_e.set(0, 0, a)), V(0.06, 0.006, 0.08));
      g.addGeometry(UNIT, _m, col('#1b1c1f'));
    }
  }
  return g.geometry();
}

// how far a gun reaches back (the butt) and forward (the muzzle) from where the hand grips
export function gunExtent(kind) {
  let z0 = 0, z1 = 0;
  for (const p of [...PARTS[kind], ...(SPIN[kind] ? SPIN[kind].parts : [])]) {
    if (p[0] === 'box') {
      z0 = Math.min(z0, p[3] - p[6] / 2);
      z1 = Math.max(z1, p[3] + p[6] / 2);
    } else {
      z0 = Math.min(z0, p[2]);
      z1 = Math.max(z1, p[3]);
    }
  }
  return { z0, z1 };
}
