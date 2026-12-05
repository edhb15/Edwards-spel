// Shared pieces for the schoolyard matches (football.js, basket.js): the ball and its physics,
// moving people around the field, markers on the ground and a bit of maths.
import * as THREE from '../lib/three.min.js';
import { blobTexture } from './textures.js';

export const G = 9.81;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = Math.random;
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// the people face -z, so this is the yaw that makes them look along (dx, dz)
export const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
export function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
// a normal-ish random number (mean 0, about ±1)
export function gauss() {
  return (rand() + rand() + rand() - 1.5) * 1.4;
}

// ---------------------------------------------------------------------------- textures
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
// Equirectangular picture of a ball: 12 black pentagons where a real football has them.
function footballTexture() {
  const W = 512;
  const H = 256;
  const c = canvas(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#f7f7f4';
  g.fillRect(0, 0, W, H);
  const phi = (1 + Math.sqrt(5)) / 2;
  const centres = [];
  for (const a of [-1, 1]) for (const b of [-phi, phi]) centres.push([0, a, b], [a, b, 0], [b, 0, a]);
  g.fillStyle = '#16181c';
  for (const [x, y, z] of centres) {
    const l = Math.hypot(x, y, z);
    const theta = Math.acos(y / l);
    const u = (Math.atan2(x, z) / (Math.PI * 2) + 0.5) * W;
    const v = (theta / Math.PI) * H;
    const sx = 1 / Math.max(0.25, Math.sin(theta));
    for (const off of [-W, 0, W]) {
      g.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        const px = u + off + Math.cos(a) * 26 * sx;
        const py = v + Math.sin(a) * 26;
        if (i) g.lineTo(px, py);
        else g.moveTo(px, py);
      }
      g.closePath();
      g.fill();
    }
  }
  // thin seams
  g.strokeStyle = 'rgba(60,60,60,0.35)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 9; i++) {
    g.beginPath();
    g.moveTo(0, (i / 8) * H);
    g.lineTo(W, (i / 8) * H);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function basketballTexture() {
  const W = 512;
  const H = 256;
  const c = canvas(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#d4621c';
  g.fillRect(0, 0, W, H);
  // pebbled leather
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,190,120,0.12)' : 'rgba(80,20,0,0.12)';
    g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  g.strokeStyle = '#1b0f08';
  g.lineWidth = 5;
  const lineAt = (fn) => {
    g.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const y = fn(x);
      if (x) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  };
  lineAt(() => H / 2);
  for (const u of [0, 0.5]) {
    g.beginPath();
    g.moveTo(u * W + 2, 0);
    g.lineTo(u * W + 2, H);
    g.stroke();
  }
  lineAt((x) => H / 2 + Math.cos((x / W) * Math.PI * 4) * H * 0.3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function ringTexture() {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  g.strokeStyle = '#ffffff';
  g.lineWidth = 12;
  g.beginPath();
  g.arc(64, 64, 52, 0, Math.PI * 2);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function arrowTexture() {
  const c = canvas(64, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#ffe14d';
  g.strokeStyle = '#3a2a00';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(8, 10);
  g.lineTo(56, 10);
  g.lineTo(32, 54);
  g.closePath();
  g.fill();
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------- the ball
const tmpQ = new THREE.Quaternion();
const tmpAxis = new THREE.Vector3();

export class Ball {
  constructor(scene, kind) {
    this.kind = kind;
    this.r = kind === 'basket' ? 0.12 : 0.11;
    const mat = new THREE.MeshStandardMaterial({ map: kind === 'basket' ? basketballTexture() : footballTexture(), roughness: kind === 'basket' ? 0.8 : 0.45, envMapIntensity: 0.6 });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(this.r, 22, 16), mat);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 1;
    this.mesh.visible = this.shadow.visible = false;
    scene.add(this.mesh);
    scene.add(this.shadow);
    this.reset();
  }
  reset() {
    this.x = this.y = this.z = 0;
    this.vx = this.vy = this.vz = 0;
    this.owner = null;
    this.held = false; // in someone's hands (not at their feet)
    this.lastTouch = null;
    this.px = this.pz = 0;
  }
  show(on) {
    this.mesh.visible = this.shadow.visible = on;
  }
  set(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = this.vy = this.vz = 0;
  }
  speedH() {
    return Math.hypot(this.vx, this.vz);
  }
  speed() {
    return Math.hypot(this.vx, this.vy, this.vz);
  }
  // Free flight: gravity, air drag, bouncing and rolling. Returns how hard it hit the ground (0 = no bounce).
  fly(dt, o) {
    let hit = 0;
    this.vy -= G * dt;
    const k = Math.max(0, 1 - o.drag * dt);
    this.vx *= k;
    this.vz *= k;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.z += this.vz * dt;
    if (this.y < this.r) {
      this.y = this.r;
      if (this.vy < -0.7) {
        hit = -this.vy;
        this.vy = -this.vy * o.bounce;
        this.vx *= o.skid;
        this.vz *= o.skid;
      } else this.vy = 0;
    }
    if (this.vy === 0 && this.y <= this.r + 1e-4) {
      const sp = Math.hypot(this.vx, this.vz);
      if (sp > 0) {
        const ns = Math.max(0, sp - (o.roll + sp * o.rollDrag) * dt);
        this.vx *= ns / sp;
        this.vz *= ns / sp;
      }
    }
    return hit;
  }
  // Bounce off a thin bar (a goal post, the crossbar, the rim): the segment a–b with radius rad.
  hitSegment(ax, ay, az, bx, by, bz, rad, rest) {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const l2 = dx * dx + dy * dy + dz * dz;
    let t = l2 > 0 ? ((this.x - ax) * dx + (this.y - ay) * dy + (this.z - az) * dz) / l2 : 0;
    t = clamp(t, 0, 1);
    return this.hitPoint(ax + dx * t, ay + dy * t, az + dz * t, rad, rest);
  }
  // Bounce off a point with radius rad. Returns the speed into the point (0 = no hit).
  hitPoint(px, py, pz, rad, rest) {
    let nx = this.x - px;
    let ny = this.y - py;
    let nz = this.z - pz;
    const d = Math.hypot(nx, ny, nz);
    const min = this.r + rad;
    if (d >= min || d < 1e-6) return 0;
    nx /= d;
    ny /= d;
    nz /= d;
    this.x = px + nx * min;
    this.y = py + ny * min;
    this.z = pz + nz * min;
    const vn = this.vx * nx + this.vy * ny + this.vz * nz;
    if (vn >= 0) return 0;
    this.vx -= (1 + rest) * vn * nx;
    this.vy -= (1 + rest) * vn * ny;
    this.vz -= (1 + rest) * vn * nz;
    // a little friction along the surface
    this.vx *= 0.92;
    this.vz *= 0.92;
    return -vn;
  }
  // Bounce off an axis-aligned box (the backboard).
  hitBox(x0, y0, z0, x1, y1, z1, rest) {
    return this.hitPoint(clamp(this.x, x0, x1), clamp(this.y, y0, y1), clamp(this.z, z0, z1), 0, rest);
  }
  // Move the picture to where the ball is; it spins as it rolls.
  sync() {
    const dx = this.x - this.px;
    const dz = this.z - this.pz;
    const d = Math.hypot(dx, dz);
    if (d > 1e-5 && d < 3) {
      tmpAxis.set(dz / d, 0, -dx / d);
      tmpQ.setFromAxisAngle(tmpAxis, d / this.r);
      this.mesh.quaternion.premultiply(tmpQ);
    }
    this.px = this.x;
    this.pz = this.z;
    this.mesh.position.set(this.x, this.y, this.z);
    const h = Math.max(0, this.y - this.r);
    const s = this.r * 2.6 * (1 + h * 0.25);
    this.shadow.scale.set(s, s, 1);
    this.shadow.position.set(this.x, 0.014, this.z);
    this.shadow.material.opacity = Math.max(0.12, 0.85 - h * 0.18);
  }
}

// ---------------------------------------------------------------------------- markers
// A coloured ring on the ground under each player (and a yellow arrow over you).
let ringTex = null;
let arrowTex = null;
export function makeRing(color, size) {
  if (!ringTex) ringTex = ringTexture();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: ringTex, color, transparent: true, opacity: 0.85, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}
export function makeArrow() {
  if (!arrowTex) arrowTex = arrowTexture();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: arrowTex, depthTest: false, transparent: true }));
  s.scale.set(0.32, 0.32, 1);
  s.renderOrder = 5;
  return s;
}

// ---------------------------------------------------------------------------- moving people
// p: { x, z, vx, vz, yaw, speed }. Steer towards a velocity with a quick (but not instant) turn.
export function steer(p, wx, wz, dt, accel) {
  const k = Math.min(1, dt * (accel || 9));
  p.vx += (wx - p.vx) * k;
  p.vz += (wz - p.vz) * k;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  p.speed = Math.hypot(p.vx, p.vz);
  if (p.speed > 0.4) faceYaw(p, yawTo(p.vx, p.vz), dt, 10);
}
// run to a point, slowing down on the last metre
export function runTo(p, tx, tz, maxSpeed, dt, accel) {
  const dx = tx - p.x;
  const dz = tz - p.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.05) {
    steer(p, 0, 0, dt, accel || 10);
    return true;
  }
  const sp = Math.min(maxSpeed, d * 3.2);
  steer(p, (dx / d) * sp, (dz / d) * sp, dt, accel);
  return d < 0.3;
}
export function faceYaw(p, yaw, dt, rate) {
  p.yaw += angDiff(yaw, p.yaw) * Math.min(1, dt * (rate || 8));
}
export function lookAt(p, x, z, dt, rate) {
  if (Math.hypot(x - p.x, z - p.z) > 0.05) faceYaw(p, yawTo(x - p.x, z - p.z), dt, rate);
}
// keep people from standing inside each other
export function separate(list, min) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d >= min || d < 1e-4) continue;
      const push = (min - d) / 2;
      const ka = a.anchored ? 0 : b.anchored ? 2 : 1;
      const kb = b.anchored ? 0 : a.anchored ? 2 : 1;
      a.x -= (dx / d) * push * ka;
      a.z -= (dz / d) * push * ka;
      b.x += (dx / d) * push * kb;
      b.z += (dz / d) * push * kb;
    }
  }
}
// where the ball will be after t seconds of rolling along the ground (decel: m/s², drag: 1/s)
export function rollAhead(b, t, decel, drag) {
  const sp = b.speedH();
  if (sp < 0.01) return { x: b.x, z: b.z };
  // simple steps are fine for a guess
  let s = sp;
  let d = 0;
  const n = 8;
  const h = t / n;
  for (let i = 0; i < n && s > 0; i++) {
    d += s * h;
    s = Math.max(0, s - (decel + s * drag) * h);
  }
  return { x: b.x + (b.vx / sp) * d, z: b.z + (b.vz / sp) * d };
}
// is anyone in `others` close to the straight line from a to b? (for passes and shots)
export function laneBlocked(ax, az, bx, bz, others, width) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-4) return false;
  for (const o of others) {
    const t = ((o.x - ax) * dx + (o.z - az) * dz) / l2;
    if (t < 0.08 || t > 0.95) continue;
    const px = ax + dx * t;
    const pz = az + dz * t;
    if (Math.hypot(o.x - px, o.z - pz) < width) return true;
  }
  return false;
}
