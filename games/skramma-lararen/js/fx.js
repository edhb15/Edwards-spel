// Small particle bursts: stars when someone gets scared, dust when things fall over.
import * as THREE from '../lib/three.min.js';

const pool = [];
const textures = {};
let scene = null;

function emojiTex(ch, color) {
  const key = ch + color;
  if (textures[key]) return textures[key];
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (ch === 'dust') {
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, 'rgba(235,225,210,0.9)');
    grd.addColorStop(1, 'rgba(235,225,210,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  } else {
    g.font = '900 52px Arial, sans-serif';
    g.fillStyle = color || '#ffcc33';
    g.strokeStyle = '#222';
    g.lineWidth = 4;
    g.strokeText(ch, 32, 36);
    g.fillText(ch, 32, 36);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  textures[key] = t;
  return t;
}

export function initFx(sc) {
  scene = sc;
  for (let i = 0; i < 40; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    s.visible = false;
    s.renderOrder = 9;
    scene.add(s);
    pool.push({ s, life: 0, max: 1, vx: 0, vy: 0, vz: 0, spin: 0, grow: 0 });
  }
}

function spawn(x, y, z, tex, opts) {
  const p = pool.find((q) => q.life <= 0);
  if (!p) return;
  p.s.material.map = tex;
  p.s.material.needsUpdate = true;
  p.s.material.rotation = 0;
  p.s.position.set(x, y, z);
  const size = opts.size || 0.35;
  p.s.scale.set(size, size, 1);
  p.size = size;
  p.vx = opts.vx || 0;
  p.vy = opts.vy || 0;
  p.vz = opts.vz || 0;
  p.g = opts.g === undefined ? 4 : opts.g;
  p.spin = opts.spin || 0;
  p.grow = opts.grow || 0;
  p.life = p.max = opts.life || 1;
  p.s.visible = true;
}

export function scareBurst(x, y, z) {
  const kinds = [['★', '#ffcc33'], ['!', '#ff5d73'], ['★', '#ffffff'], ['?', '#3fa7ff']];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const [ch, c] = kinds[i % kinds.length];
    spawn(x, y, z, emojiTex(ch, c), { vx: Math.cos(a) * 2.2, vz: Math.sin(a) * 2.2, vy: 3 + Math.random() * 2, g: 7, life: 1.1, size: 0.32, spin: (Math.random() - 0.5) * 8 });
  }
}

export function dustBurst(x, y, z, big) {
  const n = big ? 9 : 5;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    spawn(x, y + 0.15, z, emojiTex('dust'), { vx: Math.cos(a) * 1.4, vz: Math.sin(a) * 1.4, vy: 0.6, g: 0.5, life: 0.9, size: big ? 0.8 : 0.5, grow: 1.2 });
  }
}

export function floatText(x, y, z, ch, color) {
  spawn(x, y, z, emojiTex(ch, color), { vy: 1.2, g: 0, life: 1.4, size: 0.5 });
}

export function updateFx(dt) {
  for (const p of pool) {
    if (p.life <= 0) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.s.visible = false;
      continue;
    }
    p.vy -= p.g * dt;
    p.s.position.x += p.vx * dt;
    p.s.position.y += p.vy * dt;
    p.s.position.z += p.vz * dt;
    p.s.material.rotation += p.spin * dt;
    const k = p.size * (1 + p.grow * (1 - p.life / p.max));
    p.s.scale.set(k, k, 1);
    p.s.material.opacity = Math.min(1, (p.life / p.max) * 2);
  }
}

export function clearFx() {
  for (const p of pool) {
    p.life = 0;
    p.s.visible = false;
  }
}
