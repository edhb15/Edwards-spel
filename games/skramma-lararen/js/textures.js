// Every texture is drawn in code – nothing to download.
import * as THREE from '../lib/three.min.js';
import { rng } from './geo.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tex(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = 4;
  return t;
}

// Greyscale-ish textures are multiplied with the vertex colour of the floor.
export function linoTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  const r = rng(11);
  g.fillStyle = '#f2f2f2';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 190 + Math.floor(r() * 65);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2);
  }
  g.strokeStyle = 'rgba(0,0,0,0.10)';
  g.lineWidth = 2;
  g.strokeRect(0, 0, 256, 256);
  return tex(c, true);
}

export function carpetTexture() {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  const r = rng(12);
  g.fillStyle = '#e8e8e8';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 3000; i++) {
    const v = 200 + Math.floor(r() * 55);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(r() * 128, r() * 128, 1, 1);
  }
  return tex(c, true);
}

export function tileTexture() {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#f4f4f4';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#e4e4e4';
  g.fillRect(64, 0, 64, 64);
  g.fillRect(0, 64, 64, 64);
  g.strokeStyle = '#a9a9a9';
  g.lineWidth = 3;
  for (let i = 0; i <= 128; i += 64) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 128);
    g.moveTo(0, i);
    g.lineTo(128, i);
    g.stroke();
  }
  return tex(c, true);
}

export function woodTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  const r = rng(13);
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    let x = -r() * 200;
    while (x < 256) {
      const len = 120 + r() * 140;
      const v = 205 + Math.floor(r() * 40);
      g.fillStyle = `rgb(${v},${v - 6},${v - 18})`;
      g.fillRect(x, y, len, 32);
      g.strokeStyle = 'rgba(80,50,20,0.25)';
      g.lineWidth = 1.5;
      g.strokeRect(x, y, len, 32);
      for (let k = 0; k < 4; k++) {
        g.strokeStyle = 'rgba(120,80,40,0.12)';
        g.beginPath();
        const yy = y + 4 + r() * 24;
        g.moveTo(x, yy);
        g.bezierCurveTo(x + len * 0.3, yy + 3, x + len * 0.6, yy - 3, x + len, yy);
        g.stroke();
      }
      x += len;
    }
  }
  return tex(c, true);
}

export function concreteTexture() {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  const r = rng(14);
  g.fillStyle = '#e0e0e0';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = 170 + Math.floor(r() * 80);
    g.fillStyle = `rgba(${v},${v},${v},0.6)`;
    g.beginPath();
    g.arc(r() * 128, r() * 128, r() * 2.2, 0, Math.PI * 2);
    g.fill();
  }
  return tex(c, true);
}

export function wallTexture() {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  const r = rng(15);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1500; i++) {
    const v = 228 + Math.floor(r() * 27);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(r() * 128, r() * 128, 2, 2);
  }
  return tex(c, true);
}

export function ceilingTexture() {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  const r = rng(16);
  g.fillStyle = '#f7f7f4';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = 'rgba(150,150,140,0.35)';
    g.fillRect(r() * 128, r() * 128, 1, 1);
  }
  g.strokeStyle = '#c9c9c2';
  g.lineWidth = 3;
  g.strokeRect(0, 0, 128, 128);
  return tex(c, true);
}

// The gym floor: wooden boards with court lines and the two circles from the drawing.
export function gymTexture(w, d) {
  const scale = 24; // px per metre
  const c = canvas(Math.round(w * scale), Math.round(d * scale));
  const g = c.getContext('2d');
  const r = rng(17);
  g.fillStyle = '#d9a866';
  g.fillRect(0, 0, c.width, c.height);
  for (let x = 0; x < c.width; x += 8) {
    const v = Math.floor(r() * 25);
    g.fillStyle = `rgba(${150 + v},${95 + v},${40},0.25)`;
    g.fillRect(x, 0, 7, c.height);
  }
  g.strokeStyle = '#ffffff';
  g.lineWidth = 4;
  g.strokeRect(scale * 0.8, scale * 0.8, c.width - scale * 1.6, c.height - scale * 1.6);
  // centre line across the long side
  g.beginPath();
  g.moveTo(scale * 0.8, c.height / 2);
  g.lineTo(c.width - scale * 0.8, c.height / 2);
  g.stroke();
  // the two circles
  g.strokeStyle = '#1f6fd1';
  g.lineWidth = 5;
  for (const f of [0.32, 0.68]) {
    g.beginPath();
    g.arc(c.width / 2, c.height * f, scale * 1.9, 0, Math.PI * 2);
    g.stroke();
  }
  g.strokeStyle = '#e23b3b';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(c.width / 2, c.height / 2, scale * 3.2, 0, Math.PI * 2);
  g.stroke();
  const t = tex(c, false);
  return t;
}

// A whiteboard with some lesson left on it.
const BOARD_TEXTS = [
  ['7 × 8 = 56', '12 + 30 = 42', 'Läxa: s. 34–35'],
  ['Fotosyntes', 'ljus + CO₂ + H₂O', '→ socker + O₂'],
  ['Glosor v. 49', 'dog = hund', 'school = skola'],
  ['Prov på fredag!', 'Kapitel 4–5'],
  ['Sveriges landskap', 'Skåne, Småland,', 'Uppland …'],
  ['x + 5 = 12', 'x = ?'],
  ['Tyst läsning', '15 min'],
  ['Vem tog min', 'röda penna??'],
];
export function whiteboardTexture(i) {
  const c = canvas(256, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#fbfdff';
  g.fillRect(0, 0, 256, 128);
  const lines = BOARD_TEXTS[i % BOARD_TEXTS.length];
  const colors = ['#1d4fb8', '#c0262d', '#178a3a', '#222'];
  g.font = 'bold 20px "Comic Sans MS", "Chalkboard SE", "Marker Felt", sans-serif';
  lines.forEach((l, k) => {
    g.fillStyle = colors[(i + k) % colors.length];
    g.fillText(l, 14, 30 + k * 30);
  });
  // doodle
  g.strokeStyle = colors[(i + 2) % colors.length];
  g.lineWidth = 2;
  g.beginPath();
  g.arc(215, 90, 18, 0, Math.PI * 2);
  g.moveTo(209, 86);
  g.arc(208, 86, 1, 0, Math.PI * 2);
  g.moveTo(222, 86);
  g.arc(221, 86, 1, 0, Math.PI * 2);
  g.moveTo(206, 96);
  g.quadraticCurveTo(215, 104, 224, 96);
  g.stroke();
  return tex(c, false);
}

// Text atlas for room signs: one canvas, many signs.
export class SignAtlas {
  constructor() {
    this.cols = 8;
    this.rows = 24;
    this.sw = 256;
    this.sh = 64;
    this.c = canvas(this.cols * this.sw, this.rows * this.sh);
    this.g = this.c.getContext('2d');
    this.n = 0;
    this.texture = tex(this.c, false);
    this.texture.anisotropy = 8;
  }
  // returns uv rect [u0, v0, u1, v1]
  add(text, bg, fg, sub) {
    const i = this.n++;
    const cx = (i % this.cols) * this.sw;
    const cy = Math.floor(i / this.cols) * this.sh;
    const g = this.g;
    g.fillStyle = bg || '#1f3b5c';
    roundRect(g, cx + 2, cy + 2, this.sw - 4, this.sh - 4, 10);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.65)';
    g.lineWidth = 3;
    roundRect(g, cx + 6, cy + 6, this.sw - 12, this.sh - 12, 8);
    g.stroke();
    g.fillStyle = fg || '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = sub ? 26 : 32;
    g.font = `bold ${size}px "Trebuchet MS", "Avenir Next", Arial, sans-serif`;
    while (g.measureText(text).width > this.sw - 24 && size > 12) {
      size -= 2;
      g.font = `bold ${size}px "Trebuchet MS", "Avenir Next", Arial, sans-serif`;
    }
    g.fillText(text, cx + this.sw / 2, cy + this.sh / 2 - (sub ? 9 : 0));
    if (sub) {
      g.font = `600 17px "Trebuchet MS", Arial, sans-serif`;
      g.fillText(sub, cx + this.sw / 2, cy + this.sh / 2 + 17);
    }
    this.texture.needsUpdate = true;
    const W = this.c.width;
    const H = this.c.height;
    return [cx / W, 1 - (cy + this.sh) / H, (cx + this.sw) / W, 1 - cy / H];
  }
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// Faces for the characters. mood: 0 calm, 1 scared, 2 angry, 3 suspicious, 4 happy
export function faceTexture(opts) {
  const c = canvas(128 * 5, 128);
  const g = c.getContext('2d');
  for (let m = 0; m < 5; m++) {
    const ox = m * 128;
    g.clearRect(ox, 0, 128, 128);
    drawFace(g, ox, opts, m);
  }
  const t = tex(c, false);
  t.repeat.set(1 / 5, 1);
  return t;
}

function drawFace(g, ox, o, mood) {
  const eyeY = 52;
  const eyeDX = 24;
  const cx = ox + 64;
  // cheeks
  g.fillStyle = 'rgba(255,120,120,0.25)';
  g.beginPath();
  g.arc(cx - 36, 74, 10, 0, Math.PI * 2);
  g.arc(cx + 36, 74, 10, 0, Math.PI * 2);
  g.fill();
  // eyes
  const big = mood === 1 ? 1.6 : 1;
  for (const s of [-1, 1]) {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(cx + s * eyeDX, eyeY, 11 * big, (mood === 3 ? 6 : 12) * big, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = o.eye || '#2b2b2b';
    g.beginPath();
    g.arc(cx + s * eyeDX + (mood === 3 ? 3 : 0), eyeY + 1, (mood === 1 ? 4 : 6), 0, Math.PI * 2);
    g.fill();
  }
  // brows
  g.strokeStyle = o.brow || '#4a3426';
  g.lineWidth = 5;
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    g.beginPath();
    if (mood === 2) {
      g.moveTo(cx + s * (eyeDX + 13), eyeY - 22);
      g.lineTo(cx + s * (eyeDX - 10), eyeY - 13);
    } else if (mood === 1) {
      g.moveTo(cx + s * (eyeDX + 12), eyeY - 30);
      g.lineTo(cx + s * (eyeDX - 10), eyeY - 34);
    } else if (mood === 3 && s === 1) {
      g.moveTo(cx + s * (eyeDX + 12), eyeY - 26);
      g.lineTo(cx + s * (eyeDX - 10), eyeY - 30);
    } else {
      g.moveTo(cx + s * (eyeDX + 12), eyeY - 20);
      g.lineTo(cx + s * (eyeDX - 10), eyeY - 21);
    }
    g.stroke();
  }
  // mouth
  g.lineWidth = 5;
  g.strokeStyle = '#6b2a2a';
  g.fillStyle = '#5a1f22';
  g.beginPath();
  if (mood === 1) {
    g.ellipse(cx, 92, 13, 17, 0, 0, Math.PI * 2);
    g.fill();
  } else if (mood === 2) {
    g.moveTo(cx - 16, 96);
    g.quadraticCurveTo(cx, 84, cx + 16, 96);
    g.stroke();
  } else if (mood === 4) {
    g.moveTo(cx - 18, 86);
    g.quadraticCurveTo(cx, 104, cx + 18, 86);
    g.stroke();
  } else if (mood === 3) {
    g.moveTo(cx - 12, 92);
    g.lineTo(cx + 14, 89);
    g.stroke();
  } else {
    g.moveTo(cx - 14, 90);
    g.quadraticCurveTo(cx, 97, cx + 14, 90);
    g.stroke();
  }
  if (o.mustache) {
    g.fillStyle = o.brow || '#4a3426';
    g.beginPath();
    g.ellipse(cx - 10, 80, 12, 5, 0.2, 0, Math.PI * 2);
    g.ellipse(cx + 10, 80, 12, 5, -0.2, 0, Math.PI * 2);
    g.fill();
  }
  if (o.lipstick && mood !== 1) {
    g.strokeStyle = '#c2185b';
    g.lineWidth = 4;
    g.stroke();
  }
}

// Text sprite (speech bubbles, ! and ?).
export function textCanvas(text, opts) {
  const o = opts || {};
  const size = o.size || 40;
  const c = canvas(512, 128);
  const g = c.getContext('2d');
  g.font = `900 ${size}px "Trebuchet MS", Arial, sans-serif`;
  const w = Math.min(500, g.measureText(text).width + 40);
  const x = (512 - w) / 2;
  if (o.bubble !== false) {
    g.fillStyle = o.bg || '#ffffff';
    g.strokeStyle = o.border || '#222';
    g.lineWidth = 5;
    roundRect(g, x, 14, w, 78, 26);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(256 - 14, 90);
    g.lineTo(256, 118);
    g.lineTo(256 + 14, 90);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = o.bg || '#ffffff';
    g.fillRect(256 - 11, 86, 22, 6);
  }
  g.fillStyle = o.color || '#222';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 54);
  return c;
}
