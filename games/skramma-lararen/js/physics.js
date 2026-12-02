// Real physics only for things that have been knocked over (cannon-es).
// Standing objects never move by themselves – they only fall when the player runs into them.
import * as CANNON from '../lib/cannon-es.min.js';
import * as THREE from '../lib/three.min.js';
import { world, queryBoxes, idx } from './world.js';
import { OX, OZ, CELL as C, NX, NZ } from './map.js';
import { knockablesNear } from './props.js';

let phys = null;
const active = []; // knocked-over objects
const addedStatic = new Set();
let playerBody = null;

export function initPhysics() {
  phys = new CANNON.World({ gravity: new CANNON.Vec3(0, -13, 0) });
  phys.broadphase = new CANNON.SAPBroadphase(phys);
  phys.allowSleep = true;
  phys.defaultContactMaterial.friction = 0.45;
  phys.defaultContactMaterial.restitution = 0.15;
  phys.solver.iterations = 8;
  // floor slabs: one thin box per run of floor cells on each level
  for (const lv of world.levels) {
    const used = new Uint8Array(NX * NZ);
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++) {
        const c = idx(i, k);
        if (used[c] || !lv.floor[c]) continue;
        let i1 = i;
        while (i1 + 1 < NX && lv.floor[idx(i1 + 1, k)] && !used[idx(i1 + 1, k)]) i1++;
        let k1 = k;
        outer: while (k1 + 1 < NZ) {
          for (let a = i; a <= i1; a++) if (!lv.floor[idx(a, k1 + 1)] || used[idx(a, k1 + 1)]) break outer;
          k1++;
        }
        for (let b = k; b <= k1; b++) for (let a = i; a <= i1; a++) used[idx(a, b)] = 1;
        const w = (i1 - i + 1) * C;
        const d = (k1 - k + 1) * C;
        const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
        body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, 0.2, d / 2)));
        body.position.set(OX + i * C + w / 2, lv.y - 0.2, OZ + k * C + d / 2);
        phys.addBody(body);
      }
  }
  // the player pushes debris around
  playerBody = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC });
  playerBody.addShape(new CANNON.Box(new CANNON.Vec3(0.28, 0.8, 0.28)));
  playerBody.position.set(0, -50, 0);
  phys.addBody(playerBody);
}

// walls, furniture and standing objects around a falling object become colliders
function addStaticsAround(L, x, z, y) {
  for (const b of queryBoxes(L, x, z, 4)) {
    if (addedStatic.has(b)) continue;
    addedStatic.add(b);
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    body.addShape(new CANNON.Box(new CANNON.Vec3((b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2, (b.z1 - b.z0) / 2)));
    body.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
    phys.addBody(body);
  }
  for (const o of knockablesNear(L, x, z)) {
    if (o.state !== 'up' || o.staticBody) continue;
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    body.addShape(new CANNON.Box(new CANNON.Vec3(o.fw / 2 * 0.9, o.cat.h / 2, o.fd / 2 * 0.9)));
    body.position.set(o.x, o.y + o.cat.h / 2, o.z);
    phys.addBody(body);
    o.staticBody = body;
  }
  void y;
}

// Knock an object over. dir = horizontal direction of the push, speed = how hard.
export function topple(o, dirX, dirZ, speed) {
  if (o.staticBody) {
    phys.removeBody(o.staticBody);
    o.staticBody = null;
  }
  addStaticsAround(o.L, o.x, o.z, o.y);
  const c = o.cat;
  const hx = (o.cat.w / 2) * 0.92;
  const hy = (c.h / 2) * 0.96;
  const hz = (o.cat.d / 2) * 0.92;
  const body = new CANNON.Body({ mass: c.knock.mass, linearDamping: 0.08, angularDamping: 0.25 });
  body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
  body.position.set(o.x, o.y + c.h / 2 + 0.01, o.z);
  body.quaternion.setFromEuler(0, o.rot, 0);
  const len = Math.hypot(dirX, dirZ) || 1;
  const nx = dirX / len;
  const nz = dirZ / len;
  const small = c.knock.size === 'small';
  const push = Math.min(6, 1.2 + speed * (small ? 0.9 : 0.55));
  body.velocity.set(nx * push, small ? 1.6 : 0.6, nz * push);
  // tip it over away from the player: rotate around the axis perpendicular to the push
  const spin = (small ? 7 : 4.5) / Math.max(0.4, c.h);
  body.angularVelocity.set(nz * spin, (Math.random() - 0.5) * 2, -nx * spin);
  body.sleepSpeedLimit = 0.15;
  body.sleepTimeLimit = 0.6;
  phys.addBody(body);
  o.body = body;
  o.hy = c.h / 2;
  active.push(o);
}

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const off = new THREE.Matrix4();

export function stepPhysics(dt, player) {
  if (!active.length) return;
  if (player) {
    playerBody.position.set(player.x, player.y + 0.85, player.z);
    playerBody.velocity.set(player.vx, player.vy, player.vz);
    // wake debris the player walks into
    for (const o of active) {
      const b = o.body;
      if (b.sleepState === CANNON.Body.SLEEPING && Math.abs(b.position.y - player.y) < 1.5 && Math.hypot(b.position.x - player.x, b.position.z - player.z) < 0.9) {
        b.wakeUp();
        addStaticsAround(o.L, b.position.x, b.position.z, b.position.y);
      }
    }
  }
  phys.step(1 / 60, dt, 3);
  for (const o of active) {
    const b = o.body;
    if (b.sleepState === CANNON.Body.SLEEPING && o.synced) continue;
    o.synced = b.sleepState === CANNON.Body.SLEEPING;
    if (b.position.y < -10) {
      b.position.set(o.x, o.y + 0.3, o.z);
      b.velocity.set(0, 0, 0);
    }
    p.set(b.position.x, b.position.y, b.position.z);
    q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    m4.compose(p, q, one);
    off.makeTranslation(0, -o.hy, 0);
    m4.multiply(off);
    o.matrix.copy(m4);
    o.cx = b.position.x;
    o.cz = b.position.z;
    if (o.slot >= 0) {
      o.mesh.setMatrixAt(o.slot, m4);
      o.mesh.instanceMatrix.needsUpdate = true;
    }
    o.fallenY = b.position.y;
  }
}

export function fallenCount() {
  return active.length;
}

// New game: everything stands up again where it was.
export function resetKnocked(onEach) {
  for (const o of active) {
    phys.removeBody(o.body);
    o.body = null;
    o.synced = false;
    o.state = 'up';
    if (onEach) onEach(o);
  }
  active.length = 0;
}
