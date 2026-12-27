// Every texture in the game is painted here in code (no image files): asphalt, concrete,
// sand, grass, water, stone, building facades, neon signs and palm leaves.
import * as THREE from '../lib/three.min.js';
import { rng, clamp } from './util.js';
import { local } from './places.js';

export let maxAniso = 4;
export function setAniso(n) {
  maxAniso = n;
}

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h || w;
  return c;
}

// Phones run out of memory long before they run out of speed (iOS then throws away the 3D graphics or
// the whole tab). There every big texture is painted at full size and then shrunk (0.5 = half as wide,
// a quarter of the memory).
let texScale = 1;
export function setTexScale(s) {
  texScale = s;
}
const shrunk = new WeakMap(); // big canvas -> its small copy (if a canvas is made into two textures)
function shrink(c) {
  if (shrunk.has(c)) return shrunk.get(c);
  if (texScale >= 1 || c.width * c.height <= 256 * 256) return c;
  const s = canvas(Math.max(1, Math.round(c.width * texScale)), Math.max(1, Math.round(c.height * texScale)));
  const g = s.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, 0, 0, s.width, s.height);
  shrunk.set(c, s);
  release(c);
  return s;
}
// A canvas keeps its own copy of the picture even after it has been copied to the graphics chip.
// Emptying it gives that memory back (the texture on the GPU is not touched).
function release(c) {
  c.width = 1;
  c.height = 1;
}
const waiting = new WeakMap(); // canvas -> how many of its textures have not been uploaded yet

// dynamic: the canvas is drawn on again later (it keeps its size and its pixels)
export function tex(c, { srgb = true, repeat = true, mip = true, dynamic = false } = {}) {
  if (!dynamic) c = shrink(c);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.needsUpdate = true;
  if (!dynamic) {
    waiting.set(c, (waiting.get(c) || 0) + 1);
    t.onUpdate = () => {
      t.onUpdate = null;
      const n = waiting.get(c) - 1;
      waiting.set(c, n);
      if (n === 0) release(c);
    };
  }
  return t;
}

// ---------------------------------------------------------------- noise
// Tileable fractal value noise in [0,1].
export function noiseField(size, cells, octaves, seed, persistence = 0.5) {
  const r = rng(seed);
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const p = cells << o;
    const lat = new Float32Array(p * p);
    for (let i = 0; i < lat.length; i++) lat[i] = r();
    const scale = p / size;
    for (let y = 0; y < size; y++) {
      const fy = y * scale, iy = Math.floor(fy), ty = fy - iy;
      const sy = ty * ty * (3 - 2 * ty);
      const y0 = (iy % p) * p, y1 = ((iy + 1) % p) * p;
      for (let x = 0; x < size; x++) {
        const fx = x * scale, ix = Math.floor(fx), tx = fx - ix;
        const sx = tx * tx * (3 - 2 * tx);
        const x0 = ix % p, x1 = (ix + 1) % p;
        const a = lat[y0 + x0], b = lat[y0 + x1], c = lat[y1 + x0], d = lat[y1 + x1];
        out[y * size + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      }
    }
    total += amp;
    amp *= persistence;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

// Normal map (tangent space) from a height field.
export function normalFromHeight(h, size, strength) {
  const c = canvas(size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const l = h[y * size + ((x - 1 + size) % size)], rr = h[y * size + ((x + 1) % size)];
      const u = h[((y - 1 + size) % size) * size + x], dn = h[((y + 1) % size) * size + x];
      let nx = (l - rr) * strength, ny = (u - dn) * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const i = (y * size + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255;
      d[i + 1] = (ny * 0.5 + 0.5) * 255;
      d[i + 2] = (nz * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return c;
}

function fieldToCanvas(h, size, fn) {
  const c = canvas(size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  const col = [0, 0, 0];
  for (let i = 0; i < size * size; i++) {
    fn(h[i], col, i % size, (i / size) | 0);
    d[i * 4] = col[0];
    d[i * 4 + 1] = col[1];
    d[i * 4 + 2] = col[2];
    d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// ---------------------------------------------------------------- ground
export function asphalt() {
  const S = 512;
  const n = noiseField(S, 8, 6, 11, 0.62);
  const big = noiseField(S, 2, 3, 12);
  const r = rng(13);
  const c = fieldToCanvas(n, S, (v, col, x, y) => {
    const b = big[y * S + x];
    let k = 52 + v * 34 + (b - 0.5) * 18 + (r() - 0.5) * 22;
    if (r() < 0.012) k += 40; // light stones in the mix
    col[0] = k; col[1] = k; col[2] = k * 1.03;
  });
  const g = c.getContext('2d');
  // where the road was dug up and mended: darker squares with a sealed edge
  for (let i = 0; i < 5; i++) {
    const x = r() * S * 0.8, y = r() * S * 0.8, w = 40 + r() * 90, h = 30 + r() * 80;
    g.fillStyle = `rgba(${r() < 0.6 ? '18,18,20' : '120,118,112'},${0.12 + r() * 0.16})`;
    g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(12,12,13,0.45)';
    g.lineWidth = 2.5;
    g.strokeRect(x, y, w, h);
  }
  // oil stains
  for (let i = 0; i < 22; i++) {
    const x = r() * S, y = r() * S, q = 6 + r() * 34, gr = g.createRadialGradient(x, y, 0, x, y, q);
    gr.addColorStop(0, `rgba(16,16,18,${0.12 + r() * 0.2})`);
    gr.addColorStop(1, 'rgba(16,16,18,0)');
    g.fillStyle = gr;
    g.fillRect(x - q, y - q, q * 2, q * 2);
  }
  // cracks: thin ones, and some filled with shiny black tar
  g.lineJoin = 'round';
  for (let i = 0; i < 13; i++) {
    const tar = i < 5;
    g.strokeStyle = tar ? 'rgba(14,14,16,0.75)' : 'rgba(10,10,10,0.5)';
    g.lineWidth = tar ? 3.2 : 1;
    let x = r() * S, y = r() * S, a = r() * 6.28;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 16; k++) {
      a += (r() - 0.5) * 1.1;
      x += Math.cos(a) * 12;
      y += Math.sin(a) * 12;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const nm = normalFromHeight(n, S, 2.2);
  return { map: tex(c), normal: tex(nm, { srgb: false }) };
}

export function concrete(tilesAcross = 4, seed = 21, tone = 1) {
  const S = 512;
  const n = noiseField(S, 8, 5, seed, 0.55);
  const r = rng(seed + 1);
  const c = fieldToCanvas(n, S, (v, col) => {
    const k = (150 + v * 50 + (r() - 0.5) * 14) * tone;
    col[0] = k * 1.02; col[1] = k; col[2] = k * 0.96;
  });
  const g = c.getContext('2d');
  const step = S / tilesAcross;
  // slight colour differences per slab
  for (let ty = 0; ty < tilesAcross; ty++)
    for (let tx = 0; tx < tilesAcross; tx++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.06})`;
      g.fillRect(tx * step, ty * step, step, step);
    }
  g.strokeStyle = 'rgba(60,58,55,0.75)';
  g.lineWidth = 2.5;
  for (let i = 0; i <= tilesAcross; i++) {
    g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, S); g.stroke();
    g.beginPath(); g.moveTo(0, i * step); g.lineTo(S, i * step); g.stroke();
  }
  for (let i = 0; i < 25; i++) {
    g.fillStyle = `rgba(40,35,30,${0.04 + r() * 0.08})`;
    g.beginPath();
    g.arc(r() * S, r() * S, 3 + r() * 16, 0, Math.PI * 2);
    g.fill();
  }
  // height for normals: joints are low
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const jx = Math.min(x % step, step - (x % step)), jy = Math.min(y % step, step - (y % step));
      const joint = Math.min(jx, jy) < 2.5 ? -0.6 : 0;
      h[y * S + x] = n[y * S + x] * 0.5 + joint;
    }
  return { map: tex(c), normal: tex(normalFromHeight(h, S, 1.6), { srgb: false }) };
}

export function sand() {
  const S = 512;
  const n = noiseField(S, 16, 5, 31, 0.6);
  const ripple = noiseField(S, 4, 3, 32);
  const r = rng(33);
  const c = fieldToCanvas(n, S, (v, col) => {
    const k = 0.86 + v * 0.22 + (r() - 0.5) * 0.12;
    col[0] = 232 * k; col[1] = 198 * k; col[2] = 142 * k;
  });
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const w = ripple[y * S + x];
      h[y * S + x] = Math.sin((x / S) * Math.PI * 2 * 14 + w * 9 + (y / S) * 6) * 0.35 + n[y * S + x] * 0.5;
    }
  return { map: tex(c), normal: tex(normalFromHeight(h, S, 1.2), { srgb: false }) };
}

export function grass() {
  const S = 512;
  const n = noiseField(S, 8, 6, 41, 0.6);
  const big = noiseField(S, 2, 2, 42);
  const r = rng(43);
  const c = fieldToCanvas(n, S, (v, col, x, y) => {
    const b = big[y * S + x];
    const k = 0.7 + v * 0.45 + (r() - 0.5) * 0.25;
    // (dry sunny grass: olive, with yellower patches)
    col[0] = (92 + b * 44) * k; col[1] = (118 + b * 22) * k; col[2] = (58 + b * 12) * k;
  });
  const g = c.getContext('2d');
  for (let i = 0; i < 9000; i++) {
    const x = r() * S, y = r() * S;
    g.strokeStyle = r() < 0.5 ? 'rgba(150,190,90,0.35)' : 'rgba(30,60,20,0.35)';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 3, y - 2 - r() * 5);
    g.stroke();
  }
  return { map: tex(c), normal: tex(normalFromHeight(n, S, 2), { srgb: false }) };
}

export function roofGravel() {
  const S = 256;
  const n = noiseField(S, 32, 3, 51, 0.7);
  const r = rng(52);
  const c = fieldToCanvas(n, S, (v, col) => {
    const k = 105 + v * 60 + (r() - 0.5) * 50;
    col[0] = k; col[1] = k * 0.98; col[2] = k * 0.94;
  });
  return { map: tex(c), normal: tex(normalFromHeight(n, S, 3), { srgb: false }) };
}

// Tileable ripples for the sea (sum of waves with whole numbers of periods).
export function waterNormal() {
  const S = 512;
  const h = new Float32Array(S * S);
  const r = rng(61);
  const waves = [];
  for (let i = 0; i < 26; i++) {
    const kx = Math.round((r() - 0.5) * 24), ky = Math.round((r() - 0.5) * 24);
    if (!kx && !ky) continue;
    waves.push([kx, ky, r() * Math.PI * 2, 1 / Math.hypot(kx, ky)]);
  }
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      let v = 0;
      for (const [kx, ky, ph, a] of waves) v += Math.sin(((kx * x + ky * y) / S) * Math.PI * 2 + ph) * a;
      h[y * S + x] = v;
    }
  const n = noiseField(S, 16, 3, 62);
  for (let i = 0; i < h.length; i++) h[i] = h[i] * 0.5 + n[i] * 0.6;
  return tex(normalFromHeight(h, S, 3.5), { srgb: false });
}

export function foam() {
  const S = 256;
  const n = noiseField(S, 8, 5, 71, 0.6);
  const c = canvas(S);
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      // u runs along the beach; v from sea (0) to land (1)
      const v = y / S;
      const lace = clamp((n[i] - 0.42) * 4, 0, 1);
      const edge = Math.pow(Math.sin(v * Math.PI), 0.6);
      const a = clamp(lace * edge * 1.2 + (v > 0.82 && v < 0.92 ? 0.55 * lace + 0.3 : 0), 0, 1);
      img.data[i * 4] = 255; img.data[i * 4 + 1] = 255; img.data[i * 4 + 2] = 255;
      img.data[i * 4 + 3] = a * 255;
    }
  g.putImageData(img, 0, 0);
  return tex(c);
}

export function radial(inner = 'rgba(255,255,255,1)', size = 128) {
  const c = canvas(size);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.45)'));
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return tex(c, { repeat: false });
}

// ---------------------------------------------------------------- buildings
// A facade texture shows BAYS x FLOORS windows. Returns colour, glow (lit windows at night) and roughness.
export const BAYS = 8, FLOORS = 8;
// Depth, painted in: windows lie a hand's breadth inside the wall, so the wall throws a shadow on the top
// and one side of the glass, and the wall just under a window is a little dirtier. The red channel of
// the roughness picture becomes a height map (for the bumps on the faster settings): no extra picture.
function relief(g, gr, S) {
  const A = g.getImageData(0, 0, S, S), R = gr.getImageData(0, 0, S, S), a = A.data, q = R.data;
  const glass = (x, y) => q[(((y + S) % S) * S + ((x + S) % S)) * 4 + 1] < 90;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      let k = 1;
      if (glass(x, y)) {
        if (!glass(x, y - 3)) k = 0.5;
        else if (!glass(x, y - 6)) k = 0.72;
        if (!glass(x - 3, y)) k *= 0.7;
        q[i] = 40;
      } else {
        if (glass(x, y - 5) || glass(x, y - 9)) k = 0.9;
        // (light bricks and frames stand out, joints lie deeper)
        q[i] = 120 + (a[i] + a[i + 1] + a[i + 2]) * 0.17;
      }
      if (k !== 1) {
        a[i] *= k;
        a[i + 1] *= k;
        a[i + 2] *= k;
      }
    }
  g.putImageData(A, 0, 0);
  gr.putImageData(R, 0, 0);
}
export function facade(opts) {
  const {
    wall = '#e8d9c4', glass = '#2f4656', frame = '#f4f1ea', style = 'punched', seed = 1,
    lit = 0.38, warm = 0.75, winW = 0.55, winH = 0.55, sill = true, shutters = false, balcony = false,
  } = opts;
  const S = 512, cw = S / BAYS, ch = S / FLOORS;
  const r = rng(seed);
  const c = canvas(S), e = canvas(S), ro = canvas(S);
  const g = c.getContext('2d'), ge = e.getContext('2d'), gr = ro.getContext('2d');
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, S, S);
  gr.fillStyle = 'rgb(0,230,0)'; // green channel = roughness (rough walls)
  gr.fillRect(0, 0, S, S);

  // where the windows are, for the real ones near you (facades.js): the part of its square each one fills
  // (from the bottom left), how far down its blind is, the light in it at night
  const cells = new Array(BAYS * FLOORS).fill(null);
  const note = (bx, fy, wx, wy, ww, wh) => (cells[fy * BAYS + bx] = { x0: wx / cw - bx, x1: (wx + ww) / cw - bx, y0: fy + 1 - (wy + wh) / ch, y1: fy + 1 - wy / ch, blind: 0, lit: [0, 0, 0] });
  const light = (c) => (c.lit = new THREE.Color(ge.fillStyle).toArray().map((v) => v * ge.globalAlpha));

  // wall with plaster noise
  g.fillStyle = wall;
  g.fillRect(0, 0, S, S);
  const n = noiseField(128, 8, 4, seed * 7 + 3);
  const tmp = fieldToCanvas(n, 128, (v, col) => {
    const k = (v - 0.5) * 70;
    col[0] = col[1] = col[2] = 128 + k;
  });
  g.globalAlpha = 0.18;
  g.globalCompositeOperation = 'overlay';
  g.drawImage(tmp, 0, 0, S, S);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  // grime streaks under windows
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(60,50,40,${r() * 0.05})`;
    g.fillRect(r() * S, r() * S, 2 + r() * 6, 10 + r() * 40);
  }

  if (style === 'brick') {
    // courses of bricks (a little bigger than life, so they still read at this resolution)
    const bh = 4, bw = 10;
    const base = new THREE.Color(wall);
    for (let y = 0; y < S; y += bh) {
      const off = (y / bh) % 2 ? bw / 2 : 0;
      for (let x = -bw; x < S; x += bw) {
        const k = 0.82 + r() * 0.3;
        const c2 = base.clone().multiplyScalar(k);
        g.fillStyle = '#' + c2.getHexString();
        g.fillRect(x + off, y, bw - 1, bh - 1);
      }
    }
    g.fillStyle = opts.mortar || 'rgba(225,215,200,0.55)';
    for (let y = bh - 1; y < S; y += bh) g.fillRect(0, y, S, 1);
  }
  if (style === 'panel') {
    // precast panels: one per floor and bay, each a slightly different tone, with joints
    for (let fy = 0; fy < FLOORS; fy++)
      for (let bx = 0; bx < BAYS; bx++) {
        g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.05})`;
        g.fillRect(bx * cw, fy * ch, cw, ch);
      }
    g.fillStyle = 'rgba(60,60,60,0.35)';
    for (let fy = 0; fy <= FLOORS; fy++) g.fillRect(0, fy * ch - 1, S, 2);
    for (let bx = 0; bx <= BAYS; bx++) g.fillRect(bx * cw - 1, 0, 2, S);
    // window columns of different widths (the same in every floor), some columns blank
    const widths = [];
    for (let bx = 0; bx < BAYS; bx++) widths.push(r() < 0.14 ? 0 : r.pick([0.32, 0.5, 0.5, 0.72]));
    for (let fy = 0; fy < FLOORS; fy++)
      for (let bx = 0; bx < BAYS; bx++) {
        if (!widths[bx]) continue;
        const x = bx * cw, y = fy * ch;
        const ww = cw * widths[bx], wh = ch * 0.5;
        const wx = x + (cw - ww) / 2, wy = y + ch * 0.2;
        g.fillStyle = frame;
        g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        const grd = g.createLinearGradient(wx, wy, wx, wy + wh);
        const gl = new THREE.Color(glass);
        grd.addColorStop(0, '#' + gl.clone().lerp(new THREE.Color('#a8bfcc'), 0.45).getHexString());
        grd.addColorStop(1, '#' + gl.getHexString());
        g.fillStyle = grd;
        g.fillRect(wx, wy, ww, wh);
        const cell = note(bx, fy, wx, wy, ww, wh);
        if (r() < 0.3) {
          g.fillStyle = `rgba(${210 + r() * 45},${200 + r() * 40},${180 + r() * 40},0.7)`;
          g.fillRect(wx, wy, ww, wh * (cell.blind = 0.3 + r() * 0.5));
        }
        g.fillStyle = frame;
        if (ww > cw * 0.4) g.fillRect(wx + ww * 0.62, wy, 3, wh);
        g.fillStyle = 'rgba(0,0,0,0.2)';
        g.fillRect(wx - 3, wy + wh + 3, ww + 6, 3);
        gr.fillStyle = 'rgb(0,25,0)';
        gr.fillRect(wx, wy, ww, wh);
        if (r() < lit) {
          ge.fillStyle = r() < warm ? `rgb(${230 + r() * 25},${165 + r() * 55},${90 + r() * 50})` : `rgb(${170 + r() * 50},${200 + r() * 40},255)`;
          ge.globalAlpha = 0.5 + r() * 0.5;
          light(cell);
          ge.fillRect(wx, wy, ww, wh);
          ge.globalAlpha = 1;
        }
      }
  } else if (style === 'shed') {
    // a warehouse: ribbed metal cladding with a row of small high windows under the eaves
    const base = new THREE.Color(wall);
    for (let x = 0; x < S; x += 6) {
      g.fillStyle = '#' + base.clone().multiplyScalar(0.8).getHexString();
      g.fillRect(x, 0, 2, S);
      g.fillStyle = '#' + base.clone().multiplyScalar(1.08).getHexString();
      g.fillRect(x + 2, 0, 1, S);
    }
    for (let fy = 0; fy < FLOORS; fy += 3)
      for (let bx = 0; bx < BAYS; bx++) {
        if ((bx + fy) % 2) continue;
        const x = bx * cw, y = fy * ch;
        const wx = x + cw * 0.15, wy = y + ch * 0.15, ww = cw * 0.7, wh = ch * 0.3;
        g.fillStyle = frame;
        g.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
        g.fillStyle = glass;
        g.fillRect(wx, wy, ww, wh);
        gr.fillStyle = 'rgb(0,25,0)';
        gr.fillRect(wx, wy, ww, wh);
        if (r() < lit) {
          ge.fillStyle = `rgb(${200 + r() * 40},${210 + r() * 30},${190 + r() * 40})`;
          ge.fillRect(wx, wy, ww, wh);
        }
      }
  } else if (style === 'glass') {
    // curtain wall: glass everywhere, thin mullions, spandrel bands
    for (let fy = 0; fy < FLOORS; fy++)
      for (let bx = 0; bx < BAYS; bx++) {
        const x = bx * cw, y = fy * ch;
        const cell = note(bx, fy, x, y + ch * 0.18, cw, ch * 0.82);
        const tone = 0.85 + r() * 0.3;
        const gl = new THREE.Color(glass).multiplyScalar(tone);
        const grd = g.createLinearGradient(x, y, x + cw, y + ch);
        grd.addColorStop(0, '#' + gl.clone().multiplyScalar(1.25).getHexString());
        grd.addColorStop(1, '#' + gl.getHexString());
        g.fillStyle = grd;
        g.fillRect(x, y + ch * 0.18, cw, ch * 0.82);
        g.fillStyle = frame; // spandrel
        g.globalAlpha = 0.85;
        g.fillRect(x, y, cw, ch * 0.18);
        g.globalAlpha = 1;
        gr.fillStyle = 'rgb(0,18,0)';
        gr.fillRect(x, y + ch * 0.18, cw, ch * 0.82);
        if (r() < lit) {
          const warmLight = r() < warm;
          ge.fillStyle = warmLight ? `rgb(${220 + r() * 35},${170 + r() * 50},${100 + r() * 40})` : `rgb(${180 + r() * 40},${210 + r() * 30},255)`;
          ge.globalAlpha = 0.45 + r() * 0.55;
          light(cell);
          ge.fillRect(x + 1, y + ch * 0.2, cw - 2, ch * 0.78);
          ge.globalAlpha = 1;
        }
      }
    g.fillStyle = 'rgba(30,34,40,0.9)';
    for (let bx = 0; bx <= BAYS; bx++) g.fillRect(bx * cw - 1.5, 0, 3, S);
  } else {
    for (let fy = 0; fy < FLOORS; fy++)
      for (let bx = 0; bx < BAYS; bx++) {
        const x = bx * cw, y = fy * ch;
        const ww = cw * winW, wh = ch * winH;
        const wx = x + (cw - ww) / 2, wy = y + (ch - wh) * 0.42;
        if (balcony) {
          g.fillStyle = 'rgba(0,0,0,0.18)';
          g.fillRect(x + cw * 0.08, y + ch * 0.1, cw * 0.84, ch * 0.82);
        }
        // frame
        g.fillStyle = frame;
        g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        // glass with sky reflection gradient
        const grd = g.createLinearGradient(wx, wy, wx, wy + wh);
        const gl = new THREE.Color(glass);
        grd.addColorStop(0, '#' + gl.clone().lerp(new THREE.Color('#9fb8c8'), 0.45).getHexString());
        grd.addColorStop(1, '#' + gl.getHexString());
        g.fillStyle = grd;
        g.fillRect(wx, wy, ww, wh);
        // curtains / blinds
        const cell = note(bx, fy, wx, wy, ww, wh), blind = r();
        if (blind < 0.35) {
          g.fillStyle = `rgba(${200 + r() * 55},${190 + r() * 50},${170 + r() * 50},0.75)`;
          g.fillRect(wx, wy, ww, wh * (cell.blind = 0.2 + r() * 0.6));
        }
        // mullion (sash windows get a cross)
        g.fillStyle = frame;
        g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
        if (style === 'brick') {
          g.fillRect(wx, wy + wh / 2 - 1.5, ww, 3);
          g.fillStyle = opts.stone || '#e6dccb';
          g.fillRect(wx - 7, wy - 10, ww + 14, 7);
          g.fillRect(wx - 6, wy + wh + 3, ww + 12, 5);
        }
        if (sill && style !== 'brick') {
          g.fillStyle = 'rgba(255,255,255,0.55)';
          g.fillRect(wx - 5, wy + wh + 2, ww + 10, 4);
          g.fillStyle = 'rgba(0,0,0,0.18)';
          g.fillRect(wx - 5, wy + wh + 6, ww + 10, 3);
        }
        if (shutters) {
          g.fillStyle = opts.shutterColor || '#5d8f7a';
          g.fillRect(wx - ww * 0.3 - 3, wy - 3, ww * 0.26, wh + 6);
          g.fillRect(wx + ww + 3 + ww * 0.04, wy - 3, ww * 0.26, wh + 6);
        }
        gr.fillStyle = 'rgb(0,25,0)';
        gr.fillRect(wx, wy, ww, wh);
        if (r() < lit) {
          const warmLight = r() < warm;
          ge.fillStyle = warmLight ? `rgb(${230 + r() * 25},${160 + r() * 60},${80 + r() * 50})` : `rgb(${170 + r() * 50},${200 + r() * 40},255)`;
          ge.globalAlpha = 0.5 + r() * 0.5;
          light(cell);
          ge.fillRect(wx, wy, ww, wh);
          if (blind < 0.35) {
            ge.globalAlpha *= 0.5;
            ge.fillRect(wx, wy, ww, wh * 0.5);
          }
          ge.globalAlpha = 1;
        }
      }
  }
  relief(g, gr, S);
  return {
    map: tex(c),
    emissive: tex(e),
    rough: tex(ro, { srgb: false }),
    cells,
  };
}

export function neonText(text, color, { font = "'Pacifico', 'Brush Script MT', cursive", vertical = false, w = 1024, h = 256 } = {}) {
  const c = vertical ? canvas(h, w) : canvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const draw = (blur, alpha, col, lw) => {
    g.shadowColor = color;
    g.shadowBlur = blur;
    g.globalAlpha = alpha;
    g.strokeStyle = col;
    g.fillStyle = col;
    g.lineWidth = lw;
    if (vertical) {
      const letters = text.replace(/ /g, '').split('');
      const step = c.height / (letters.length + 0.5);
      g.font = `bold ${Math.min(c.width * 0.8, step * 0.95)}px Arial Black, Arial, sans-serif`;
      letters.forEach((ch, i) => {
        g.strokeText(ch, c.width / 2, step * (i + 0.75));
        g.fillText(ch, c.width / 2, step * (i + 0.75));
      });
    } else {
      g.font = `${Math.floor(c.height * 0.62)}px ${font}`;
      g.strokeText(text, c.width / 2, c.height / 2, c.width * 0.92);
      g.fillText(text, c.width / 2, c.height / 2, c.width * 0.92);
    }
  };
  draw(40, 0.6, color, 10);
  draw(14, 1, color, 6);
  draw(4, 1, '#ffffff', 1.5);
  return tex(c, { repeat: false });
}

// ---------------------------------------------------------------- plants
export function palmBark() {
  const W = 128, H = 256;
  const c = canvas(W, H);
  const g = c.getContext('2d');
  const r = rng(81);
  g.fillStyle = '#8a7356';
  g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 10) {
    g.fillStyle = `rgba(60,45,30,${0.35 + r() * 0.3})`;
    g.fillRect(0, y, W, 3 + r() * 2);
    g.fillStyle = `rgba(200,180,150,${0.15 + r() * 0.15})`;
    g.fillRect(0, y + 4, W, 2);
  }
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '40,30,20' : '180,160,130'},${r() * 0.25})`;
    g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 5);
  }
  return tex(c);
}

// One palm frond: a rib with leaflets, on a transparent background (u along the frond).
export function palmFrond() {
  const W = 512, H = 128;
  const c = canvas(W, H);
  const g = c.getContext('2d');
  const r = rng(91);
  g.clearRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    const t = i / 70;
    const x = 20 + t * (W - 40);
    const len = Math.sin(Math.min(1, t * 1.15) * Math.PI) * (H * 0.48) * (0.75 + r() * 0.3) + 6;
    for (const side of [-1, 1]) {
      const hue = 80 + r() * 25, l = 26 + r() * 16;
      g.strokeStyle = `hsl(${hue},${45 + r() * 20}%,${l}%)`;
      g.lineWidth = 3.5 - t * 1.5;
      g.beginPath();
      g.moveTo(x, H / 2);
      g.quadraticCurveTo(x + 14, H / 2 + side * len * 0.5, x + 26 + r() * 8, H / 2 + side * len);
      g.stroke();
    }
  }
  g.strokeStyle = '#6b6a3a';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(0, H / 2);
  g.lineTo(W, H / 2);
  g.stroke();
  return tex(c, { repeat: false });
}

// ---------------------------------------------------------------- houses and rooms
// Light, almost white textures: the colour comes from the vertices, so one texture serves many colours.
export function plaster(seed = 61) {
  const S = 256;
  const n = noiseField(S, 16, 4, seed, 0.75);
  const c = fieldToCanvas(n, S, (v, col) => {
    const k = 226 + (v - 0.5) * 26;
    col[0] = col[1] = col[2] = k;
  });
  return { map: tex(c), normal: tex(normalFromHeight(n, S, 1.2), { srgb: false }) };
}
// clay barrel tiles: 8 columns and 6 rows per texture
export function roofTiles(seed = 62) {
  const S = 256, cols = 8, rows = 6, cw = S / cols, rh = S / rows;
  const r = rng(seed);
  const h = new Float32Array(S * S);
  const tone = [];
  for (let i = 0; i < cols * rows; i++) tone.push(0.8 + r() * 0.3);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const cx = (x % cw) / cw, row = Math.floor(y / rh), ry = (y % rh) / rh;
      const up = Math.floor(x / cw) % 2 === 0;
      const prof = Math.sin(Math.PI * cx);
      h[y * S + x] = (up ? prof : 0.55 - prof * 0.45) * 0.8 + ry * 0.35;
      void row;
    }
  const c = fieldToCanvas(h, S, (v, col, x, y) => {
    const t = tone[Math.floor(y / rh) * cols + Math.floor(x / cw)];
    const ry = (y % rh) / rh;
    const k = (120 + v * 120) * t * (ry > 0.9 ? 0.75 : 1);
    col[0] = col[1] = col[2] = Math.min(255, k);
  });
  return { map: tex(c), normal: tex(normalFromHeight(h, S, 5), { srgb: false }) };
}
// asphalt shingles
export function shingles(seed = 63) {
  const S = 256, rows = 8, rh = S / rows, tw = S / 6;
  const r = rng(seed);
  const n = noiseField(S, 32, 2, seed, 0.6);
  const h = new Float32Array(S * S);
  const tone = new Float32Array(rows * 8);
  for (let i = 0; i < tone.length; i++) tone[i] = 0.75 + r() * 0.35;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const row = Math.floor(y / rh), ry = (y % rh) / rh;
      const xo = (x + (row % 2) * tw * 0.5) % S;
      const gap = xo % tw < 2 ? 0.4 : 1;
      h[y * S + x] = (ry * 0.6 + 0.3) * gap + n[y * S + x] * 0.2;
    }
  const c = fieldToCanvas(h, S, (v, col, x, y) => {
    const row = Math.floor(y / rh);
    const xo = (x + (row % 2) * tw * 0.5) % S;
    const t = tone[row * 8 + Math.floor(xo / tw)];
    const k = (70 + v * 150) * t;
    col[0] = col[1] = col[2] = Math.min(255, k);
  });
  return { map: tex(c), normal: tex(normalFromHeight(h, S, 3), { srgb: false }) };
}
// wooden floor boards (2 m of floor per texture)
export function woodFloor(seed = 64) {
  const S = 256, pw = S / 12;
  const r = rng(seed);
  const n = noiseField(S, 8, 3, seed, 0.5);
  const c = canvas(S), g = c.getContext('2d');
  for (let p = 0; p < 12; p++) {
    let y = -r() * S;
    while (y < S) {
      const len = S * (0.35 + r() * 0.45);
      const k = 185 + r() * 60;
      g.fillStyle = `rgb(${k},${k},${k})`;
      g.fillRect(p * pw, y, pw - 1, len - 1);
      // copy the plank to the other side so the texture tiles
      if (y < 0) g.fillRect(p * pw, y + S, pw - 1, len - 1);
      if (y + len > S) g.fillRect(p * pw, y - S, pw - 1, len - 1);
      y += len;
    }
  }
  // grain
  g.globalAlpha = 0.07;
  for (let i = 0; i < 900; i++) {
    g.fillStyle = r() < 0.5 ? '#000' : '#fff';
    g.fillRect(Math.floor(r() * 12) * pw + r() * pw, r() * S, 1, 6 + r() * 30);
  }
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(0,0,0,0.35)';
  for (let p = 0; p <= 12; p++) g.fillRect(p * pw - 1, 0, 1, S);
  void n;
  return { map: tex(c) };
}
// square tiles with grout; checker = alternate light and dark
export function tiles(n = 4, checker = false, seed = 65) {
  const S = 256, t = S / n;
  const r = rng(seed);
  const c = canvas(S), g = c.getContext('2d');
  g.fillStyle = '#b9b6b0';
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dark = checker && (x + y) % 2;
      const k = dark ? 70 + r() * 10 : 236 + r() * 14;
      g.fillStyle = `rgb(${k},${k},${k})`;
      g.fillRect(x * t + 1, y * t + 1, t - 2, t - 2);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(x * t + 3, y * t + 3, t * 0.4, t * 0.15);
    }
  return { map: tex(c) };
}
// polished terrazzo / stone
export function terrazzo(seed = 66) {
  const S = 256;
  const r = rng(seed);
  const c = canvas(S), g = c.getContext('2d');
  g.fillStyle = '#e8e5df';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1400; i++) {
    const k = 120 + r() * 120;
    g.fillStyle = `rgb(${k},${k * (0.95 + r() * 0.08)},${k * 0.95})`;
    const s2 = 1 + r() * 3;
    g.fillRect(r() * S, r() * S, s2, s2 * (0.6 + r() * 0.6));
  }
  return { map: tex(c) };
}
export function carpet(seed = 67) {
  const S = 128;
  const n = noiseField(S, 32, 2, seed, 0.7);
  const c = fieldToCanvas(n, S, (v, col) => {
    const k = 190 + (v - 0.5) * 70;
    col[0] = col[1] = col[2] = k;
  });
  return { map: tex(c) };
}

// Shop signs: one texture with many names (2 columns x 16 rows); returns the uv box of each.
export function signAtlas(list) {
  const cw = 512, ch = 64, W = 1024;
  const H = Math.max(64, 2 ** Math.ceil(Math.log2(Math.ceil(list.length / 2) * ch))); // a power of two that holds every sign
  const c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  const cells = [];
  list.forEach(([name, bg, fg], i) => {
    const x = (i % 2) * cw, y = Math.floor(i / 2) * ch;
    g.fillStyle = bg;
    g.fillRect(x, y, cw, ch);
    g.strokeStyle = fg;
    g.globalAlpha = 0.5;
    g.lineWidth = 3;
    g.strokeRect(x + 6, y + 6, cw - 12, ch - 12);
    g.globalAlpha = 1;
    g.fillStyle = fg;
    g.font = 'bold 40px Arial, Helvetica, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(local(name), x + cw / 2, y + ch / 2 + 2, cw - 40);
    cells.push([x / W, 1 - (y + ch) / H, (x + cw) / W, 1 - y / H]);
  });
  return { map: tex(c, { repeat: false }), cells };
}

// rough stone blocks, for the walls that hold up terraces on the hills
export function stoneWall(seed = 71) {
  const S = 256, r = rng(seed), n = noiseField(S, 16, 4, seed, 0.6);
  const c = canvas(S), g = c.getContext('2d'), h = new Float32Array(S * S);
  g.fillStyle = '#6f695f';
  g.fillRect(0, 0, S, S);
  const rows = 8, rh = S / rows;
  for (let y = 0; y < rows; y++) {
    const m = 4 + Math.floor(r() * 2), off = r() * S;
    for (let k = 0; k < m; k++) {
      const x0 = off + (k * S) / m + r() * 4, w = S / m - 3 - r() * 5, t = 150 + r() * 70, w2 = r() * 14;
      for (const dx of [0, -S]) {
        g.fillStyle = `rgb(${t + w2},${t + 2},${t - w2})`;
        g.fillRect(x0 + dx, y * rh + 2, w, rh - 4);
      }
      for (let j = Math.floor(y * rh + 2); j < (y + 1) * rh - 2; j++) for (let i = 0; i < w; i++) h[j * S + (Math.floor(x0 + i) % S)] = 0.7 + r() * 0.05;
    }
  }
  const im = g.getImageData(0, 0, S, S);
  for (let i = 0; i < S * S; i++) {
    const k = 0.72 + n[i] * 0.55;
    for (let j = 0; j < 3; j++) im.data[i * 4 + j] *= k;
    h[i] += n[i] * 0.8;
  }
  g.putImageData(im, 0, 0);
  return { map: tex(c), normal: tex(normalFromHeight(h, S, 2.4), { srgb: false }) };
}

// Big flat things (roads, lawns, pavements, hills) repeat one picture over and over. This makes the
// shader look at the same picture again, much bigger and much smaller, and mix it in: no two places look
// quite alike, and there is something to see close up. It costs no memory at all.
export function varied(m, { macro = 0.5, detail = 0.35, big = 0.093, small = 6.3 } = {}) {
  const prev = m.onBeforeCompile;
  const f = (v) => v.toFixed(3);
  m.onBeforeCompile = function (s, r) {
    if (prev) prev.call(this, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
\t{
\t\tvec3 vA = texture2D( map, vMapUv.yx * ${f(big)} + 0.37 ).rgb;
\t\tvec3 vM = textureLod( map, vMapUv, 9.0 ).rgb + 0.001;
\t\tdiffuseColor.rgb *= mix( vec3( 1.0 ), clamp( vA / vM, 0.55, 1.6 ), ${f(macro)} );
${detail ? `\t\tvec3 vD = texture2D( map, vMapUv * ${f(small)} + 0.21 ).rgb;\n\t\tdiffuseColor.rgb *= mix( vec3( 1.0 ), clamp( vD / vM, 0.6, 1.5 ), ${f(detail)} );` : ''}
\t}`);
  };
  const key = 'varied' + [macro, detail, big, small].join();
  m.customProgramCacheKey = () => key;
  return m;
}

// white pickets with gaps between them (see-through), and thin upright bars
function sticks(n, w, pointed) {
  const S = 128, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.01)';
  g.fillRect(0, 0, S, S);
  const st = S / n;
  for (let k = 0; k < n; k++) {
    const x = k * st + (st - w * st) / 2, ww = w * st;
    g.fillStyle = '#ffffff';
    if (pointed) {
      g.beginPath();
      g.moveTo(x, S);
      g.lineTo(x, 14);
      g.lineTo(x + ww / 2, 1);
      g.lineTo(x + ww, 14);
      g.lineTo(x + ww, S);
      g.fill();
    } else g.fillRect(x, 0, ww, S);
    g.fillStyle = 'rgba(0,0,0,0.16)';
    g.fillRect(x + ww * 0.7, 0, ww * 0.3, S);
  }
  g.fillStyle = '#e8e8e8';
  if (pointed) for (const y of [38, 92]) g.fillRect(0, y, S, 9);
  return tex(c);
}
export const pickets = () => sticks(5, 0.52, true);
export const railing = () => sticks(6, 0.24, false);

// ribbed steel (shipping containers)
export function corrugated() {
  const S = 128, h = new Float32Array(S * S), n = noiseField(S, 8, 4, 91, 0.6);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = clamp(Math.sin((x / S) * Math.PI * 2 * 8) * 1.6, -1, 1);
  const c = fieldToCanvas(h, S, (v, col, x, y) => {
    const k = (205 + v * 26) * (0.86 + n[y * S + x] * 0.24);
    col[0] = k;
    col[1] = col[2] = k * (n[y * S + x] > 0.66 ? 0.85 : 1);
  });
  return { map: tex(c), normal: tex(normalFromHeight(h, S, 1.6), { srgb: false }) };
}
