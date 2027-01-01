// The guns of Palmera Bay: what each one does, what it costs in the gun shop, and how it looks.
// The guns are put together in the workshop (kitbash.js): the full model is the one in your hands, a lighter
// one spins on the street, hangs on the wall of the gun shop, is carried by others and makes the little side
// views in the HUD and the shop menu.
import * as THREE from '../lib/three.min.js';
import { GB, col } from './geo.js';
import { gun, hasGun } from './kitbash.js';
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

// the bat (and the rocket below) are turned wood and metal: tubes [y, z0, z1, r, colour, x] and cones
// [y, z0, z1, r0, r1, colour] along the barrel (+z is forward, +y is up, the origin is where the hand grips)
const BAT = [
  ['cone', 0, -0.07, 0.84, 0.017, 0.037, 'ash'],
  ['tube', 0, -0.06, 0.2, 0.021, 'tape'],
  ['tube', 0, -0.1, -0.06, 0.03, 'ash'],
];
// the minigun's six barrels spin (they are a mesh of their own, around its axis)
export const SPIN = { minigun: { y: 0.09 } };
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
// which: 'all' (a whole gun), 'body' (without the spinning barrels) or 'spin' (only those, around their axis);
// light: with about a third of the triangles
export function gunGeometry(kind, which = 'all', light = false) {
  const g = new GB(true);
  if (hasGun(kind)) gun(g, kind, { which, light });
  else addParts(g, BAT);
  return g.geometry();
}
// a whole gun into a geometry builder (the gun shop's walls and glass cases)
export function gunInto(g, kind, M) {
  if (hasGun(kind)) gun(g, kind, { light: true, M });
  else addParts(g, BAT, M);
}
const LIGHT = new Map();
export function lightGun(kind) {
  if (!LIGHT.has(kind)) LIGHT.set(kind, gunGeometry(kind, 'all', true));
  return LIGHT.get(kind);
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
  // the shadow of the light model, seen from the side: an outline first, then white on top
  const geo = lightGun(kind), P = geo.attributes.position, I = geo.index, b = geo.boundingBox;
  const fat = kind === 'bat' ? 2 : 1; // (a bat is long and thin: drawn a bit fatter, or it is just a line at HUD size)
  const k = Math.min(140 / (b.max.z - b.min.z), 50 / ((b.max.y - b.min.y) * fat));
  const X = (i) => 80 + (P.getZ(i) - (b.min.z + b.max.z) / 2) * k, Y = (i) => 32 - (P.getY(i) - (b.min.y + b.max.y) / 2) * k * fat;
  g.beginPath();
  for (let t = 0; t < I.count; t += 3) {
    const [p, q, r] = [I.getX(t), I.getX(t + 1), I.getX(t + 2)];
    const turn = (X(q) - X(p)) * (Y(r) - Y(p)) - (X(r) - X(p)) * (Y(q) - Y(p));
    if (Math.abs(turn) < 0.01) continue;
    // (all the same way round, so that they do not cut holes in each other)
    g.moveTo(X(p), Y(p));
    for (const i of turn > 0 ? [q, r] : [r, q]) g.lineTo(X(i), Y(i));
    g.closePath();
  }
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(10,6,25,.85)';
  g.lineWidth = 5;
  g.stroke();
  g.fillStyle = g.strokeStyle = '#ffffff';
  g.lineWidth = 0.6;
  g.stroke();
  g.fill();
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
  const b = lightGun(kind).boundingBox;
  return { z0: Math.min(0, b.min.z), z1: Math.max(0, b.max.z) };
}
