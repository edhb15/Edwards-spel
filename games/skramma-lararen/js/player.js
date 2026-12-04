// The player: a kid in an orange hoodie, seen from behind (third person).
import * as THREE from '../lib/three.min.js';
import { makeCharacter, animate, disposeCharacter, PLAYER_LOOK } from './characters.js';
import { moveCircle, fall } from './collide.js';
import { queryBoxes, levelOfY, stairAt, isOutdoor } from './world.js';
import { LEVEL_H as H, PLAYER_START } from './map.js';
import { input } from './input.js';

export const RUN = 5.2;
export const SNEAK = 2.2;
export const RADIUS = 0.3;
const GRAVITY = 19;
const JUMP_V = 5.6;

export const player = {
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
  yaw: 0, camYaw: 0, camPitch: 0.32,
  onGround: true, wasOnGround: true, sneaking: false, speed: 0,
  hidden: null, frozen: false, ch: null, pose: 'idle', poseT: 0,
  L: 0, stepT: 0, landed: false, justJumped: false,
  lastSeenHiddenT: 0,
  perk: {}, // the chosen person's special ability (see PEOPLE in progress.js)
};

export function initPlayer(scene) {
  player.ch = makeCharacter(PLAYER_LOOK);
  scene.add(player.ch.root);
  resetPlayer();
}

// New clothes: build the character again with the outfit's colours.
export function setPlayerLook(scene, outfitLook) {
  const vis = player.ch ? player.ch.root.visible : true;
  if (player.ch) {
    scene.remove(player.ch.root);
    disposeCharacter(player.ch);
  }
  player.ch = makeCharacter(Object.assign({}, PLAYER_LOOK, outfitLook || {}));
  player.ch.root.visible = vis;
  scene.add(player.ch.root);
  return player.ch.root;
}

export function resetPlayer() {
  player.x = PLAYER_START.x;
  player.z = PLAYER_START.z;
  player.y = PLAYER_START.level * H;
  player.vx = player.vy = player.vz = 0;
  player.yaw = PLAYER_START.yaw;
  player.camYaw = PLAYER_START.yaw;
  player.camPitch = 0.3;
  player.hidden = null;
  player.frozen = false;
  player.pose = 'idle';
  player.ch.root.visible = true;
}

export function teleport(x, y, z, yaw) {
  player.x = x;
  player.y = y;
  player.z = z;
  player.vx = player.vy = player.vz = 0;
  if (yaw !== undefined) {
    player.yaw = yaw;
    player.camYaw = yaw;
  }
}

// Returns events for the game: { jumped, landed, step }
export function updatePlayer(dt, look) {
  const ev = { jumped: false, landed: false, step: false };
  // camera look
  player.camYaw -= look.dx;
  player.camPitch = Math.max(-0.45, Math.min(1.15, player.camPitch + look.dy * 0.8));
  if (player.hidden) {
    player.speed = 0;
    player.vx = player.vz = 0;
    return ev;
  }
  // movement wish relative to the camera
  let mx = input.moveX;
  let my = input.moveY;
  if (player.frozen) mx = my = 0;
  const mag = Math.min(1, Math.hypot(mx, my));
  const fx = -Math.sin(player.camYaw);
  const fz = -Math.cos(player.camYaw);
  const rx = Math.cos(player.camYaw);
  const rz = -Math.sin(player.camYaw);
  let wx = fx * my + rx * mx;
  let wz = fz * my + rz * mx;
  const wl = Math.hypot(wx, wz);
  if (wl > 0) {
    wx /= wl;
    wz /= wl;
  }
  const analogSneak = input.touchMode && mag > 0 && mag < 0.6;
  player.sneaking = input.sneakHeld || input.sneakToggle || analogSneak;
  const speedUp = player.sneaking ? player.perk.sneak || 1 : player.perk.run || 1;
  const target = mag > 0 ? (player.sneaking ? SNEAK : RUN) * speedUp * (input.touchMode && !player.sneaking ? Math.max(0.75, mag) : 1) : 0;
  const accel = player.onGround ? 28 : 9;
  const tvx = wx * target;
  const tvz = wz * target;
  player.vx += (tvx - player.vx) * Math.min(1, accel * dt * 0.5);
  player.vz += (tvz - player.vz) * Math.min(1, accel * dt * 0.5);
  if (mag === 0 && player.onGround) {
    player.vx *= Math.max(0, 1 - dt * 14);
    player.vz *= Math.max(0, 1 - dt * 14);
  }
  // jump
  if (look.jump && player.onGround && !player.frozen) {
    player.vy = JUMP_V;
    player.onGround = false;
    ev.jumped = true;
  }
  const ox = player.x;
  const oz = player.z;
  moveCircle(player, player.vx * dt, player.vz * dt, RADIUS, 1.5);
  // real speed (after walls) for animations and noise
  if (dt > 0) player.speed = Math.hypot(player.x - ox, player.z - oz) / dt;
  player.wasOnGround = player.onGround;
  const was = player.onGround;
  player.onGround = fall(player, dt, GRAVITY);
  if (!was && player.onGround) ev.landed = true;
  player.L = levelOfY(player.y);
  // face where we walk
  if (Math.hypot(player.vx, player.vz) > 0.3) {
    const want = Math.atan2(-player.vx, -player.vz);
    let d = want - player.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    player.yaw += d * Math.min(1, dt * 12);
  }
  // footsteps
  if (player.onGround && player.speed > 0.8) {
    player.stepT += dt * player.speed;
    if (player.stepT > (player.sneaking ? 0.9 : 1.25)) {
      player.stepT = 0;
      ev.step = true;
    }
  }
  return ev;
}

export function animatePlayer(dt) {
  const ch = player.ch;
  ch.root.position.set(player.x, player.y, player.z);
  ch.root.rotation.y = player.yaw;
  player.poseT += dt;
  animate(ch, dt, {
    speed: player.speed,
    pose: player.pose,
    t: player.poseT,
    air: !player.onGround && Math.abs(player.vy) > 1,
    crouch: player.sneaking && !player.hidden ? 1 : 0,
  });
  ch.setMood(player.pose === 'boo' ? 4 : player.frozen ? 1 : 0);
}

export function setPlayerPose(p) {
  if (player.pose !== p) {
    player.pose = p;
    player.poseT = 0;
  }
}

// ------------------------------------------------------------------- camera
const camState = { dist: 3.3 };
const tmp = new THREE.Vector3();
const boxes = [];

function rayBox(ox, oy, oz, dx, dy, dz, b) {
  let tmin = 0;
  let tmax = 1;
  const o = [ox, oy, oz];
  const d = [dx, dy, dz];
  const mn = [b.x0 - 0.12, b.y0, b.z0 - 0.12];
  const mx = [b.x1 + 0.12, b.y1, b.z1 + 0.12];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-9) {
      if (o[a] < mn[a] || o[a] > mx[a]) return 1;
    } else {
      let t1 = (mn[a] - o[a]) / d[a];
      let t2 = (mx[a] - o[a]) / d[a];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return 1;
    }
  }
  return tmin;
}

export function updateCamera(camera, dt, override) {
  if (override) {
    camera.position.lerp(override.pos, Math.min(1, dt * 4));
    camera.lookAt(override.look);
    return;
  }
  if (player.hidden) {
    const h = player.hidden;
    const yaw = h.yaw + Math.max(-1.1, Math.min(1.1, angleDiff(player.camYaw, h.yaw)));
    // peek out through the slits in the door
    const out = h.obj ? h.obj.fd / 2 + 0.06 : 0.1;
    camera.position.set(h.x - Math.sin(h.yaw) * out, player.y + 1.35, h.z - Math.cos(h.yaw) * out);
    tmp.set(camera.position.x - Math.sin(yaw) * 3, camera.position.y - 0.2 - player.camPitch * 0.8, camera.position.z - Math.cos(yaw) * 3);
    camera.lookAt(tmp);
    player.ch.root.visible = false;
    return;
  }
  const tx = player.x;
  const ty = player.y + (player.sneaking ? 1.15 : 1.45);
  const tz = player.z;
  const pitch = player.camPitch;
  const want = 3.4;
  const bx = Math.sin(player.camYaw) * Math.cos(pitch);
  const by = Math.sin(pitch);
  const bz = Math.cos(player.camYaw) * Math.cos(pitch);
  // over the right shoulder
  const sx = Math.cos(player.camYaw) * 0.35;
  const sz = -Math.sin(player.camYaw) * 0.35;
  const dx = bx * want + sx;
  const dy = by * want;
  const dz = bz * want + sz;
  let t = 1;
  boxes.length = 0;
  const L = levelOfY(player.y);
  queryBoxes(L, tx, tz, want + 1, boxes);
  if (L + 1 < 4) queryBoxes(L + 1, tx, tz, want + 1, boxes);
  for (const b of boxes) {
    if (b.kind === 'furn' && b.y1 - b.y0 < 1.6) continue;
    if (b.kind === 'block' || b.kind === 'fence') continue;
    const h = rayBox(tx, ty, tz, dx, dy, dz, b);
    if (h < t) t = h;
  }
  // ceiling and floor
  const levelY = L * H;
  const onStairs = stairAt(player.x, player.z, L);
  const ceil = onStairs ? levelY + 2 * H - 0.4 : isOutdoor(L, player.x, player.z) ? levelY + 12 : levelY + H - 0.25;
  if (ty + dy * t > ceil) t = Math.min(t, (ceil - ty) / dy);
  if (ty + dy * t < player.y + 0.25 && dy < 0) t = Math.min(t, (player.y + 0.25 - ty) / dy);
  const target = Math.max(0.25, want * t - 0.15);
  if (target < camState.dist) camState.dist = target;
  else camState.dist += (target - camState.dist) * Math.min(1, dt * 3);
  const k = camState.dist / want;
  camera.position.set(tx + dx * k, ty + dy * k, tz + dz * k);
  tmp.set(tx + sx * 0.6, ty, tz + sz * 0.6);
  camera.lookAt(tmp);
  player.ch.root.visible = camState.dist > 0.8;
}

export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
