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

// ============================================================================ realistic surfaces
// Each surface is drawn twice: a colour image and a height image. The height image is turned
// into a normal map so light catches seams, grout and grain.

function heightToNormal(hc, strength) {
  const w = hc.width;
  const h = hc.height;
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvas(w, h);
  const og = out.getContext('2d');
  const img = og.createImageData(w, h);
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  og.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function surface(size, seed, strength, draw) {
  const c = canvas(size, size);
  const hc = canvas(size, size);
  const g = c.getContext('2d');
  const hg = hc.getContext('2d');
  hg.fillStyle = '#808080';
  hg.fillRect(0, 0, size, size);
  draw(g, hg, rng(seed), size);
  const map = tex(c, true);
  map.anisotropy = 8;
  return { map, normal: heightToNormal(hc, strength) };
}

function noiseDots(g, r, size, n, minV, maxV, alpha, maxR) {
  for (let i = 0; i < n; i++) {
    const v = minV + Math.floor(r() * (maxV - minV));
    g.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    g.beginPath();
    g.arc(r() * size, r() * size, 0.4 + r() * (maxR || 1.2), 0, Math.PI * 2);
    g.fill();
  }
}

// 50 cm vinyl tiles with speckles (texture covers 2 × 2 m)
export function vinylSurface() {
  return surface(512, 101, 2.2, (g, hg, r, S) => {
    const n = 4;
    const t = S / n;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = 236 + Math.floor(r() * 14);
        g.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
        g.fillRect(x * t, y * t, t, t);
        // soft marbling
        for (let k = 0; k < 6; k++) {
          g.strokeStyle = `rgba(150,140,125,${0.05 + r() * 0.05})`;
          g.lineWidth = 2 + r() * 6;
          g.beginPath();
          const sx = x * t + r() * t;
          const sy = y * t + r() * t;
          g.moveTo(sx, sy);
          g.bezierCurveTo(sx + r() * 60 - 30, sy + r() * 60 - 30, sx + r() * 80 - 40, sy + r() * 80 - 40, sx + r() * 100 - 50, sy + r() * 100 - 50);
          g.stroke();
        }
      }
    noiseDots(g, r, S, 4500, 90, 200, 0.55, 1.1);
    noiseDots(g, r, S, 600, 250, 255, 0.8, 1.3);
    // seams
    g.strokeStyle = 'rgba(70,60,50,0.35)';
    hg.strokeStyle = '#3a3a3a';
    g.lineWidth = 2;
    hg.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      for (const ctx of [g, hg]) {
        ctx.beginPath();
        ctx.moveTo(i * t, 0);
        ctx.lineTo(i * t, S);
        ctx.moveTo(0, i * t);
        ctx.lineTo(S, i * t);
        ctx.stroke();
      }
    }
    noiseDots(hg, r, S, 3000, 110, 150, 0.4, 2);
  });
}

// short-pile carpet (covers 1.5 m)
export function carpetSurface() {
  return surface(256, 102, 1.6, (g, hg, r, S) => {
    g.fillStyle = '#e4e4e4';
    g.fillRect(0, 0, S, S);
    noiseDots(g, r, S, 9000, 175, 255, 0.5, 0.9);
    noiseDots(hg, r, S, 9000, 60, 200, 0.6, 0.9);
  });
}

// 20 cm ceramic tiles with grout (covers 0.6 m → 3 × 3 tiles)
export function ceramicSurface() {
  return surface(256, 103, 4, (g, hg, r, S) => {
    const n = 3;
    const t = S / n;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = 238 + Math.floor(r() * 12);
        const grd = g.createLinearGradient(x * t, y * t, x * t + t, y * t + t);
        grd.addColorStop(0, `rgb(${v},${v},${v})`);
        grd.addColorStop(1, `rgb(${v - 10},${v - 10},${v - 8})`);
        g.fillStyle = grd;
        g.fillRect(x * t, y * t, t, t);
        hg.fillStyle = '#a0a0a0';
        hg.fillRect(x * t + 3, y * t + 3, t - 6, t - 6);
      }
    g.strokeStyle = '#9a958c';
    g.lineWidth = 4;
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo(i * t, 0);
      g.lineTo(i * t, S);
      g.moveTo(0, i * t);
      g.lineTo(S, i * t);
      g.stroke();
    }
  });
}

// oak planks (covers 2.5 m)
export function woodSurface() {
  return surface(512, 104, 2.5, (g, hg, r, S) => {
    const rows = 10;
    const ph = S / rows;
    for (let row = 0; row < rows; row++) {
      let x = -r() * S;
      while (x < S) {
        const len = S * (0.35 + r() * 0.5);
        const base = 196 + Math.floor(r() * 36);
        g.fillStyle = `rgb(${base},${Math.floor(base * 0.82)},${Math.floor(base * 0.6)})`;
        g.fillRect(x, row * ph, len, ph);
        for (let k = 0; k < 14; k++) {
          const yy = row * ph + r() * ph;
          g.strokeStyle = `rgba(110,70,35,${0.06 + r() * 0.12})`;
          g.lineWidth = 0.6 + r() * 1.6;
          g.beginPath();
          g.moveTo(x, yy);
          g.bezierCurveTo(x + len * 0.3, yy + (r() - 0.5) * 6, x + len * 0.7, yy + (r() - 0.5) * 6, x + len, yy + (r() - 0.5) * 4);
          g.stroke();
        }
        if (r() < 0.3) {
          g.fillStyle = 'rgba(100,60,30,0.25)';
          g.beginPath();
          g.ellipse(x + r() * len, row * ph + ph / 2, 6 + r() * 6, 2 + r() * 2, 0, 0, Math.PI * 2);
          g.fill();
        }
        hg.strokeStyle = '#404040';
        hg.lineWidth = 2;
        hg.strokeRect(x, row * ph, len, ph);
        g.strokeStyle = 'rgba(60,35,15,0.45)';
        g.lineWidth = 1.2;
        g.strokeRect(x, row * ph, len, ph);
        x += len;
      }
    }
  });
}

export function concreteSurface() {
  return surface(256, 105, 1.4, (g, hg, r, S) => {
    g.fillStyle = '#d9d6d0';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 40; i++) {
      const grd = g.createRadialGradient(r() * S, r() * S, 0, r() * S, r() * S, 20 + r() * 60);
      grd.addColorStop(0, `rgba(${150 + r() * 60},${150 + r() * 60},${150 + r() * 50},0.25)`);
      grd.addColorStop(1, 'rgba(200,200,200,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, S, S);
    }
    noiseDots(g, r, S, 2500, 120, 230, 0.5, 1.2);
    noiseDots(hg, r, S, 2500, 80, 180, 0.5, 1.6);
  });
}

// painted plaster wall (covers 1 m)
export function plasterSurface() {
  return surface(256, 106, 0.9, (g, hg, r, S) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 30; i++) {
      const x = r() * S;
      const y = r() * S;
      const grd = g.createRadialGradient(x, y, 0, x, y, 30 + r() * 50);
      grd.addColorStop(0, `rgba(230,228,224,${0.25 + r() * 0.2})`);
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, S, S);
    }
    noiseDots(g, r, S, 1500, 232, 252, 0.6, 1);
    noiseDots(hg, r, S, 7000, 90, 170, 0.5, 1.4);
  });
}

// suspended ceiling: 60 cm acoustic tiles in a metal grid (covers 1.2 m → 2 × 2)
export function ceilingSurface() {
  return surface(256, 107, 3, (g, hg, r, S) => {
    const t = S / 2;
    g.fillStyle = '#f3f2ee';
    g.fillRect(0, 0, S, S);
    noiseDots(g, r, S, 2600, 150, 205, 0.45, 0.9);
    // fissures
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = 'rgba(150,148,140,0.35)';
      g.lineWidth = 0.8;
      g.beginPath();
      const x = r() * S;
      const y = r() * S;
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 10, y + (r() - 0.5) * 10);
      g.stroke();
    }
    noiseDots(hg, r, S, 2600, 40, 120, 0.6, 1);
    for (let i = 0; i <= 2; i++) {
      for (const [ctx, c, w] of [[g, '#d6d6d2', 6], [hg, '#d0d0d0', 6]]) {
        ctx.fillStyle = c;
        ctx.fillRect(i * t - w / 2, 0, w, S);
        ctx.fillRect(0, i * t - w / 2, S, w);
      }
    }
  });
}

// ============================================================================ the schoolyard
// asphalt with small stones and a few cracks (covers 4 m)
export function asphaltSurface() {
  return surface(512, 201, 1.8, (g, hg, r, S) => {
    g.fillStyle = '#d2d2d0';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 24; i++) {
      const x = r() * S;
      const y = r() * S;
      const grd = g.createRadialGradient(x, y, 0, x, y, 40 + r() * 90);
      const v = 170 + Math.floor(r() * 60);
      grd.addColorStop(0, `rgba(${v},${v},${v - 4},0.35)`);
      grd.addColorStop(1, 'rgba(200,200,200,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, S, S);
    }
    noiseDots(g, r, S, 9000, 120, 250, 0.55, 1.3);
    noiseDots(hg, r, S, 9000, 60, 230, 0.6, 1.6);
    for (let i = 0; i < 5; i++) {
      let x = r() * S;
      let y = r() * S;
      g.strokeStyle = 'rgba(60,60,60,0.35)';
      hg.strokeStyle = 'rgba(20,20,20,0.9)';
      g.lineWidth = hg.lineWidth = 1.2;
      g.beginPath();
      hg.beginPath();
      g.moveTo(x, y);
      hg.moveTo(x, y);
      for (let k = 0; k < 8; k++) {
        x += (r() - 0.5) * 30;
        y += (r() - 0.5) * 30;
        g.lineTo(x, y);
        hg.lineTo(x, y);
      }
      g.stroke();
      hg.stroke();
    }
  });
}

// lawn: lots of short blades in different greens (covers 3 m)
export function grassSurface() {
  return surface(512, 202, 2.4, (g, hg, r, S) => {
    g.fillStyle = '#b9d59a';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 30; i++) {
      const x = r() * S;
      const y = r() * S;
      const grd = g.createRadialGradient(x, y, 0, x, y, 30 + r() * 70);
      grd.addColorStop(0, r() < 0.5 ? 'rgba(150,190,110,0.5)' : 'rgba(215,230,160,0.4)');
      grd.addColorStop(1, 'rgba(190,215,150,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, S, S);
    }
    for (let i = 0; i < 14000; i++) {
      const x = r() * S;
      const y = r() * S;
      const v = r();
      g.strokeStyle = v < 0.33 ? 'rgba(120,170,80,0.7)' : v < 0.66 ? 'rgba(205,230,165,0.65)' : 'rgba(160,200,110,0.7)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 3, y - 2 - r() * 4);
      g.stroke();
    }
    noiseDots(hg, r, S, 12000, 70, 230, 0.6, 1.5);
  });
}

// artificial grass on the football pitch: stripes from the mower look (covers 2 m)
export function turfSurface() {
  return surface(256, 203, 1.6, (g, hg, r, S) => {
    g.fillStyle = '#e6f2df';
    g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(190,215,180,0.55)';
    g.fillRect(0, 0, S / 2, S);
    noiseDots(g, r, S, 7000, 180, 255, 0.45, 0.9);
    noiseDots(hg, r, S, 9000, 80, 200, 0.7, 1.1);
  });
}

// sand in the playground (covers 3 m)
export function sandSurface() {
  return surface(256, 204, 2.0, (g, hg, r, S) => {
    g.fillStyle = '#f4ead2';
    g.fillRect(0, 0, S, S);
    noiseDots(g, r, S, 8000, 170, 255, 0.5, 1.1);
    for (let i = 0; i < 16; i++) {
      const x = r() * S;
      const y = r() * S;
      const grd = hg.createRadialGradient(x, y, 0, x, y, 10 + r() * 30);
      grd.addColorStop(0, `rgba(${r() < 0.5 ? 40 : 220},128,128,0.5)`);
      grd.addColorStop(1, 'rgba(128,128,128,0)');
      hg.fillStyle = grd;
      hg.fillRect(0, 0, S, S);
    }
    noiseDots(hg, r, S, 6000, 60, 220, 0.6, 1.2);
  });
}

// soft rubber tiles under the climbing frame (covers 2 m)
export function rubberSurface() {
  return surface(256, 205, 2.4, (g, hg, r, S) => {
    g.fillStyle = '#ecdcd8';
    g.fillRect(0, 0, S, S);
    noiseDots(g, r, S, 9000, 150, 255, 0.5, 1.0);
    noiseDots(hg, r, S, 9000, 90, 200, 0.6, 1.2);
    for (const ctx of [g, hg]) {
      ctx.strokeStyle = ctx === g ? 'rgba(80,40,30,0.25)' : 'rgba(30,30,30,0.9)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * (S / 2), 0);
        ctx.lineTo(i * (S / 2), S);
        ctx.moveTo(0, i * (S / 2));
        ctx.lineTo(S, i * (S / 2));
        ctx.stroke();
      }
    }
  });
}

// red brick for the outside of the school (texture covers 1 × 1 m)
export function brickSurface() {
  return surface(256, 206, 2.6, (g, hg, r, S) => {
    g.fillStyle = '#d9d2c6';
    g.fillRect(0, 0, S, S);
    hg.fillStyle = '#202020';
    hg.fillRect(0, 0, S, S);
    const rows = 16;
    const bh = S / rows;
    const bw = S / 4;
    for (let row = 0; row < rows; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let k = -1; k < 5; k++) {
        const x = k * bw + off;
        const v = 0.78 + r() * 0.3;
        g.fillStyle = `rgb(${Math.round(255 * v)},${Math.round(205 * v)},${Math.round(190 * v)})`;
        g.fillRect(x + 1.5, row * bh + 1.5, bw - 3, bh - 3);
        hg.fillStyle = `rgb(${150 + Math.floor(r() * 40)},128,128)`;
        hg.fillRect(x + 1.5, row * bh + 1.5, bw - 3, bh - 3);
      }
    }
    noiseDots(g, r, S, 2500, 120, 255, 0.25, 1);
  });
}

// the sky above the schoolyard (a dome around the camera)
export function skyTexture() {
  const c = canvas(32, 256);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#3f86d6');
  grd.addColorStop(0.42, '#7fb7ea');
  grd.addColorStop(0.5, '#d4e8f8');
  grd.addColorStop(1, '#e9eef0');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// soft white clouds (a ring of sprites in the sky)
export function cloudTexture(seed) {
  const c = canvas(256, 128);
  const g = c.getContext('2d');
  const r = rng(seed || 301);
  for (let k = 0; k < 14; k++) {
    const x = 50 + r() * 156;
    const y = 50 + r() * 40;
    const rad = 18 + r() * 30;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)');
    grd.addColorStop(0.7, 'rgba(250,252,255,0.6)');
    grd.addColorStop(1, 'rgba(240,245,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// a painted line texture for the yard (white lines, transparent around them)
export function paintTexture(draw, w, h) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// What you see through the windows: sky, clouds, trees and houses (a wide panorama).
export function outsideTexture() {
  const W = 2048;
  const Hh = 512;
  const c = canvas(W, Hh);
  const g = c.getContext('2d');
  const r = rng(108);
  const sky = g.createLinearGradient(0, 0, 0, Hh * 0.62);
  sky.addColorStop(0, '#5ea6e8');
  sky.addColorStop(1, '#d7ecfb');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, Hh);
  for (let i = 0; i < 26; i++) {
    const x = r() * W;
    const y = 30 + r() * 140;
    for (let k = 0; k < 7; k++) {
      g.fillStyle = `rgba(255,255,255,${0.5 + r() * 0.35})`;
      g.beginPath();
      g.ellipse(x + (r() - 0.5) * 120, y + (r() - 0.5) * 22, 30 + r() * 50, 14 + r() * 16, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  // far hills
  g.fillStyle = '#7f9e7a';
  g.beginPath();
  g.moveTo(0, Hh * 0.62);
  for (let x = 0; x <= W; x += 32) g.lineTo(x, Hh * 0.56 - Math.sin(x / 210) * 14 - Math.sin(x / 77) * 6);
  g.lineTo(W, Hh);
  g.lineTo(0, Hh);
  g.fill();
  // houses
  for (let i = 0; i < 22; i++) {
    const x = r() * W;
    const w = 60 + r() * 120;
    const h = 40 + r() * 120;
    const base = Hh * 0.66;
    g.fillStyle = ['#c9b8a6', '#b85c4a', '#e0d6c2', '#8fa1b3', '#d9c38f'][i % 5];
    g.fillRect(x, base - h, w, h);
    g.fillStyle = 'rgba(40,50,70,0.55)';
    for (let wy = base - h + 10; wy < base - 12; wy += 22) for (let wx = x + 8; wx < x + w - 12; wx += 20) g.fillRect(wx, wy, 9, 12);
    g.fillStyle = '#5a4136';
    g.beginPath();
    g.moveTo(x - 6, base - h);
    g.lineTo(x + w / 2, base - h - 26);
    g.lineTo(x + w + 6, base - h);
    g.fill();
  }
  // trees
  for (let i = 0; i < 90; i++) {
    const x = r() * W;
    const s = 22 + r() * 46;
    const base = Hh * 0.7 + r() * 30;
    g.fillStyle = '#5b4030';
    g.fillRect(x - 3, base - s * 0.6, 6, s * 0.6);
    g.fillStyle = ['#3f7d3a', '#4f9a45', '#2f6b33', '#6aa84f'][i % 4];
    g.beginPath();
    g.arc(x, base - s * 0.75, s * 0.55, 0, Math.PI * 2);
    g.fill();
  }
  // schoolyard
  const grd = g.createLinearGradient(0, Hh * 0.75, 0, Hh);
  grd.addColorStop(0, '#7dbb5e');
  grd.addColorStop(1, '#5e9a45');
  g.fillStyle = grd;
  g.fillRect(0, Hh * 0.8, W, Hh * 0.2);
  // a white strip at the very bottom: the ceiling lamps use it
  g.fillStyle = '#ffffff';
  g.fillRect(0, Hh - 16, W, 16);
  const t = tex(c, true);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// soft round shadow under people
export function blobTexture() {
  const c = canvas(64, 64);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(0.6, 'rgba(0,0,0,0.25)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
