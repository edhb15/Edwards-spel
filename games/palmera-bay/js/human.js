// Procedural people: one skinned mesh per person with a real skeleton (19 bones), body shape from
// rings of measured proportions, painted faces, hair styles, clothes with fabric patterns and shoes.
import * as THREE from '../lib/three.min.js';
import { rng, clamp, lerp } from './util.js';
import { canvas, tex, noiseField } from './textures.js';
import { BONES, B, PARENT, TEMPLATE, MODEL, buildBody, faceAngles } from './body.js';
export { BONES, B };

export const SKIN = ['#f2d2bd', '#e6b592', '#cf976f', '#ad744d', '#87532f', '#5a3620'];
const HAIR = { black: '#15110f', dark: '#2e1f15', brown: '#5b3a22', light: '#8a6238', blonde: '#c8a467', platinum: '#e2d2ad', red: '#8a3a1c', gray: '#8f8a85', white: '#d9d5cf', pink: '#e86aa6', blue: '#3d6fd8' };

// ---------------------------------------------------------------- texture atlas (8 x 8 cells)
const CELLS = 8, CS = 256, AS = CELLS * CS;
export const CELL = { skin: 0, knit: 1, denim: 2, floralRed: 3, leafBlue: 4, stripes: 5, plaid: 6, palms: 7, dots: 8, hstripes: 9, hair: 10, faceBase: 16 };
const FACE_VARIANTS = 5; // male, male stubble, female, old male, old female
const faceCell = (tone, v) => CELL.faceBase + tone * FACE_VARIANTS + v;
const cellUV = (c, cu, cv) => [((c % CELLS) + 0.03 + cu * 0.94) / CELLS, 1 - (Math.floor(c / CELLS) + 0.03 + (1 - cv) * 0.94) / CELLS];

// head uv: angle from the front (phi) and from the top (theta) -> cell coords, the face gets more room
function headCU(phi) {
  const d = phi / Math.PI;
  return 0.5 + 0.5 * Math.sign(d) * Math.pow(Math.abs(d), 0.62);
}

let atlasTex = null;
export let humanMaterial = null;

function paintAtlas() {
  const c = canvas(AS);
  const g = c.getContext('2d');
  const r = rng(777);
  const cellXY = (k) => [(k % CELLS) * CS, Math.floor(k / CELLS) * CS];
  const noiseImg = (seed, cells, lo, hi, tint = [1, 1, 1]) => {
    const n = noiseField(CS, cells, 4, seed, 0.6);
    const im = g.createImageData(CS, CS);
    for (let i = 0; i < CS * CS; i++) {
      const v = lo + (hi - lo) * n[i] + (r() - 0.5) * 0.04;
      im.data[i * 4] = clamp(v * tint[0], 0, 1) * 255;
      im.data[i * 4 + 1] = clamp(v * tint[1], 0, 1) * 255;
      im.data[i * 4 + 2] = clamp(v * tint[2], 0, 1) * 255;
      im.data[i * 4 + 3] = 255;
    }
    return im;
  };
  // skin: almost white with soft mottling
  let [x, y] = cellXY(CELL.skin);
  g.putImageData(noiseImg(1, 16, 0.93, 1.0), x, y);
  // knit fabric
  [x, y] = cellXY(CELL.knit);
  g.putImageData(noiseImg(2, 32, 0.86, 1.0), x, y);
  g.globalAlpha = 0.08;
  g.fillStyle = '#000';
  for (let k = 0; k < CS; k += 3) g.fillRect(x, y + k, CS, 1);
  g.globalAlpha = 1;
  // denim (diagonal twill)
  [x, y] = cellXY(CELL.denim);
  g.putImageData(noiseImg(3, 24, 0.78, 1.0), x, y);
  g.save();
  g.beginPath();
  g.rect(x, y, CS, CS);
  g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  for (let k = -CS; k < CS * 2; k += 4) {
    g.beginPath();
    g.moveTo(x + k, y);
    g.lineTo(x + k + CS, y + CS);
    g.stroke();
  }
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + CS * 0.5, y);
  g.lineTo(x + CS * 0.5, y + CS);
  g.stroke();
  g.restore();
  // colourful patterns
  const flowers = (k, bg, cols, leaf) => {
    const [px, py] = cellXY(k);
    g.save();
    g.beginPath();
    g.rect(px, py, CS, CS);
    g.clip();
    g.fillStyle = bg;
    g.fillRect(px, py, CS, CS);
    for (let i = 0; i < 70; i++) {
      const fx = px + r() * CS, fy = py + r() * CS, s = 5 + r() * 9;
      g.fillStyle = leaf;
      g.beginPath();
      g.ellipse(fx + s, fy, s * 1.4, s * 0.45, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 55; i++) {
      const fx = px + r() * CS, fy = py + r() * CS, s = 3 + r() * 6;
      g.fillStyle = cols[i % cols.length];
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        g.beginPath();
        g.arc(fx + Math.cos(a) * s, fy + Math.sin(a) * s, s * 0.75, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#ffe680';
      g.beginPath();
      g.arc(fx, fy, s * 0.4, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };
  flowers(CELL.floralRed, '#c8323a', ['#ffffff', '#ffd1dc', '#ffb347'], '#1f7a4d');
  flowers(CELL.leafBlue, '#1d5f9e', ['#ffffff', '#ffe066', '#9be7ff'], '#2e8b57');
  flowers(CELL.palms, '#2aa198', ['#fdf6e3', '#ffcc66'], '#0b4f3e');
  // navy and white stripes (vertical)
  [x, y] = cellXY(CELL.stripes);
  g.fillStyle = '#f4f4f0';
  g.fillRect(x, y, CS, CS);
  g.fillStyle = '#1d2d50';
  for (let k = 0; k < CS; k += 16) g.fillRect(x, y + k, CS, 7);
  // plaid
  [x, y] = cellXY(CELL.plaid);
  g.fillStyle = '#a8222a';
  g.fillRect(x, y, CS, CS);
  g.fillStyle = 'rgba(20,20,30,0.45)';
  for (let k = 0; k < CS; k += 32) {
    g.fillRect(x + k, y, 12, CS);
    g.fillRect(x, y + k, CS, 12);
  }
  g.fillStyle = 'rgba(255,255,255,0.25)';
  for (let k = 16; k < CS; k += 32) {
    g.fillRect(x + k, y, 2, CS);
    g.fillRect(x, y + k, CS, 2);
  }
  // dots (tinted by the garment colour)
  [x, y] = cellXY(CELL.dots);
  g.fillStyle = '#c8c8c8';
  g.fillRect(x, y, CS, CS);
  g.fillStyle = '#ffffff';
  for (let a = 0; a < CS; a += 22) for (let b = 0; b < CS; b += 22) {
    g.beginPath();
    g.arc(x + a + ((b / 22) % 2) * 11, y + b, 4, 0, Math.PI * 2);
    g.fill();
  }
  // horizontal stripes (tinted)
  [x, y] = cellXY(CELL.hstripes);
  g.fillStyle = '#ffffff';
  g.fillRect(x, y, CS, CS);
  g.fillStyle = '#9a9a9a';
  for (let k = 0; k < CS; k += 20) g.fillRect(x + k, y, 9, CS);
  // hair strands
  [x, y] = cellXY(CELL.hair);
  g.putImageData(noiseImg(4, 8, 0.84, 1.0), x, y);
  for (let k = 0; k < 1400; k++) {
    g.strokeStyle = r() < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.13)';
    const sx = x + r() * CS;
    g.beginPath();
    g.moveTo(sx, y);
    g.bezierCurveTo(sx + (r() - 0.5) * 20, y + CS * 0.3, sx + (r() - 0.5) * 20, y + CS * 0.7, sx + (r() - 0.5) * 16, y + CS);
    g.stroke();
  }
  // faces
  for (let t = 0; t < SKIN.length; t++) for (let v = 0; v < FACE_VARIANTS; v++) paintFace(g, ...cellXY(faceCell(t, v)), t, v, r);
  atlasTex = tex(c, { repeat: false });
  atlasTex.anisotropy = 4;
}

// a face painted onto the sculpted head: every feature is drawn where the sculpt has it (positions on
// the model in metres, carried into the head's texture through faceAngles)
function paintSculptFace(g, x0, y0, tone, variant, r) {
  const male = variant === 0 || variant === 1 || variant === 3;
  const old = variant >= 3;
  const A = (phi, th) => [x0 + headCU(phi) * CS * 0.94 + CS * 0.03, y0 + (th / Math.PI) * CS * 0.94 + CS * 0.03];
  const Q = (x, y) => A(...faceAngles(x, y));
  const F = MODEL.face;
  const skin = new THREE.Color(SKIN[tone]);
  const hex = (c) => '#' + c.getHexString();
  const rgba = (c, a) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
  const shade = skin.clone().multiplyScalar(0.55).lerp(new THREE.Color('#4a1a10'), 0.3);
  // pixels per metre around the eyes (for line widths)
  const ppm = (Q(0.045, F.eye[1])[0] - Q(0.02, F.eye[1])[0]) / 0.025;
  const pts = (fn, n = 18) => Array.from({ length: n + 1 }, (_, k) => fn(k / n));
  const trace = (list, close) => {
    g.beginPath();
    list.forEach(([x, y], k) => {
      const [px, py] = Q(x, y);
      if (k) g.lineTo(px, py);
      else g.moveTo(px, py);
    });
    if (close) g.closePath();
  };
  const bez = (p0, p1, p2) => (t) => [(1 - t) * (1 - t) * p0[0] + 2 * t * (1 - t) * p1[0] + t * t * p2[0], (1 - t) * (1 - t) * p0[1] + 2 * t * (1 - t) * p1[1] + t * t * p2[1]];
  const blob = (x, y, rx, ry, color, a) => {
    const [px, py] = Q(x, y);
    const sx = Math.abs(Q(x + rx, y)[0] - px) + 0.5, sy = Math.abs(Q(x, y - ry)[1] - py) + 0.5;
    const m = Math.max(sx, sy);
    const rg = g.createRadialGradient(px, py, 0, px, py, m);
    rg.addColorStop(0, rgba(color, a));
    rg.addColorStop(1, rgba(color, 0));
    g.save();
    g.translate(px, py);
    g.scale(sx / m, sy / m);
    g.translate(-px, -py);
    g.fillStyle = rg;
    g.beginPath();
    g.arc(px, py, m, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  g.save();
  g.beginPath();
  g.rect(x0, y0, CS, CS);
  g.clip();
  // the same brightness as the body's skin texture, so there is no edge at the neck
  g.fillStyle = hex(skin.clone().multiplyScalar(0.965));
  g.fillRect(x0, y0, CS, CS);
  // a little unevenness in the skin
  for (let k = 0; k < 400; k++) {
    g.fillStyle = r() < 0.5 ? 'rgba(120,40,30,0.018)' : 'rgba(255,240,230,0.018)';
    g.beginPath();
    g.arc(x0 + r() * CS, y0 + r() * CS, 1 + r() * 4, 0, Math.PI * 2);
    g.fill();
  }
  const pink = new THREE.Color('#c04848'), white = new THREE.Color('#ffffff'), brown = new THREE.Color('#3a1408');
  // cheeks, the shade under the brow, the sides of the nose, under the lower lip and below the chin
  for (const s of [-1, 1]) {
    blob(s * 0.045, 1.622, 0.02, 0.016, pink, male ? 0.06 : 0.14);
    blob(s * 0.031, F.eye[1] + 0.003, 0.021, 0.012, brown, 0.13);
    blob(s * 0.012, 1.637, 0.006, 0.02, brown, 0.08);
    blob(s * 0.017, 1.609, 0.006, 0.008, brown, 0.12);
    blob(s * 0.06, 1.6, 0.02, 0.035, brown, 0.06);
  }
  blob(0, 1.578, 0.016, 0.004, brown, 0.12);
  blob(0, 1.705, 0.05, 0.025, white, 0.07);
  blob(0, 1.632, 0.004, 0.02, white, 0.1);
  blob(0, 1.614, 0.006, 0.005, white, 0.1);
  // nostrils
  for (const s of [-1, 1]) {
    trace(pts((t) => [s * (0.0085 + 0.0035 * Math.cos(t * Math.PI * 2)), 1.6045 + 0.0018 * Math.sin(t * Math.PI * 2)], 14), true);
    g.fillStyle = rgba(shade.clone().multiplyScalar(0.5), 0.6);
    g.fill();
  }
  // mouth
  const mw = male ? 0.0235 : 0.0215, my = F.mouth[1] + 0.0005;
  const lipC = skin.clone().lerp(new THREE.Color(male ? '#8a4440' : ['#b5485a', '#c46a6a', '#a8404a', '#c8787a'][r.int(0, 3)]), male ? 0.3 : 0.55);
  const upH = male ? 0.0048 : 0.0064, loH = male ? 0.0062 : 0.0084;
  const upper = [...pts(bez([-mw, my], [-0.008, my + upH * 1.3], [0, my + upH * 0.82]), 10), ...pts(bez([0, my + upH * 0.82], [0.008, my + upH * 1.3], [mw, my]), 10)];
  const line = pts(bez([mw, my], [0, my - 0.0012], [-mw, my]), 14);
  trace([...upper, ...line], true);
  g.fillStyle = hex(lipC.clone().multiplyScalar(0.84));
  g.fill();
  trace([...pts(bez([-mw * 0.96, my - 0.0003], [0, my - loH * 1.75], [mw * 0.96, my - 0.0003]), 18), ...pts(bez([mw, my], [0, my - 0.0012], [-mw, my]), 14)], true);
  g.fillStyle = hex(lipC);
  g.fill();
  blob(0, my - loH * 0.5, mw * 0.45, loH * 0.25, white, male ? 0.08 : 0.18);
  trace(line);
  g.strokeStyle = rgba(shade.clone().multiplyScalar(0.45), 0.75);
  g.lineWidth = Math.max(1, 0.0011 * ppm);
  g.stroke();
  for (const s of [-1, 1]) blob(s * (mw + 0.001), my, 0.003, 0.003, brown, 0.25);
  // stubble and beards
  if (variant === 1 || (variant === 3 && r() < 0.6)) {
    const col = variant === 3 ? 'rgba(150,145,140,' : tone >= 3 ? 'rgba(10,6,4,' : 'rgba(40,26,18,';
    const dot = (px, py) => {
      g.fillStyle = col + (0.14 + r() * 0.26) + ')';
      g.fillRect(px, py, 1.4, 1.4);
    };
    for (let k = 0; k < 2600; k++) {
      const x = (r() * 2 - 1) * 0.064, y = 1.53 + r() * 0.08;
      const ax = Math.abs(x);
      const top = ax < 0.026 ? 1.6005 - ax * 0.05 : 1.599 + (ax - 0.026) * 0.75;
      if (y > top) continue;
      if (ax < mw + 0.0015 && y > my - loH - 0.0015 && y < my + upH + 0.0005) continue;
      if (ax > 0.03 && ax < 0.06 && y > 1.6 - (ax - 0.03) * 0.3 && y > top - 0.03) continue;
      dot(...Q(x, y));
    }
    // under the chin
    const thChin = faceAngles(0, 1.556)[1];
    for (let k = 0; k < 900; k++) {
      const phi = (r() * 2 - 1) * 1.4, th = thChin + r() * (Math.PI * 0.97 - thChin) * (1 - 0.3 * Math.abs(phi));
      dot(...A(phi, th));
    }
  }
  // eyes
  const iris = new THREE.Color(['#3b2314', '#2a1a10', '#5a3a1e', '#4a6a8a', '#5d7a4a', '#6a4a2a'][tone >= 3 ? r.int(0, 1) : r.int(0, 5)]);
  const browC = old ? new THREE.Color('#8a8078') : tone >= 3 ? new THREE.Color('#0c0806') : new THREE.Color('#37231a');
  for (const s of [-1, 1]) {
    const ex = s * F.eye[0], ey = F.eye[1];
    const inner = [s * 0.0195, ey - 0.0004], outer = [s * 0.0465, ey + 0.0012];
    const lidUp = pts(bez(inner, [ex - s * 0.002, ey + (male ? 0.0072 : 0.0082)], outer));
    const lidLo = pts(bez(outer, [ex + s * 0.0005, ey - 0.0052], inner));
    // the white of the eye, then the iris inside it
    g.save();
    trace([...lidUp, ...lidLo], true);
    g.fillStyle = '#ece7df';
    g.fill();
    g.clip();
    trace(pts((t) => [ex - s * 0.0008 + 0.0058 * Math.cos(t * Math.PI * 2), ey + 0.0004 + 0.0058 * Math.sin(t * Math.PI * 2)], 20), true);
    g.fillStyle = hex(iris);
    g.fill();
    trace(pts((t) => [ex - s * 0.0008 + 0.0026 * Math.cos(t * Math.PI * 2), ey + 0.0004 + 0.0026 * Math.sin(t * Math.PI * 2)], 14), true);
    g.fillStyle = '#060404';
    g.fill();
    const [hx, hy] = Q(ex - s * 0.0008 + 0.0018, ey + 0.0022);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillRect(hx - 0.7, hy - 0.7, 1.6, 1.6);
    // the upper lid casts a shadow over the eye
    trace(pts(bez(inner, [ex, ey + 0.0058], outer)).concat(lidUp.slice().reverse()), true);
    g.fillStyle = 'rgba(40,15,8,0.35)';
    g.fill();
    g.restore();
    // lid line and lashes
    trace(male ? lidUp : lidUp.concat([[outer[0] + s * 0.003, outer[1] + 0.0022]]));
    g.strokeStyle = male ? 'rgba(25,12,8,0.85)' : 'rgba(8,4,3,0.95)';
    g.lineWidth = Math.max(1, (male ? 0.0011 : 0.0017) * ppm);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.stroke();
    trace(lidLo);
    g.strokeStyle = 'rgba(60,25,15,0.3)';
    g.lineWidth = Math.max(0.8, 0.0007 * ppm);
    g.stroke();
    // crease above the lid
    trace(pts(bez([s * 0.021, ey + 0.004], [ex, ey + 0.0118], [s * 0.046, ey + 0.0052])));
    g.strokeStyle = 'rgba(70,30,18,0.28)';
    g.lineWidth = Math.max(0.8, 0.0008 * ppm);
    g.stroke();
    // eyebrow: thick near the nose, thinning outwards
    const bw = male ? 0.0042 : 0.0026;
    const b0 = [s * 0.012, 1.6705], b1 = [s * 0.033, 1.6775 + (male ? 0 : 0.0012)], b2 = [s * 0.056, 1.6715];
    const mid = pts(bez(b0, b1, b2), 16);
    const upperB = mid.map(([x, y], k) => [x, y + bw * (0.5 - 0.25 * (k / 16))]);
    const lowerB = mid.map(([x, y], k) => [x, y - bw * (0.5 - 0.3 * (k / 16))]).reverse();
    trace([...upperB, ...lowerB], true);
    g.fillStyle = rgba(browC, male ? 0.82 : 0.75);
    g.fill();
    g.strokeStyle = rgba(browC, 0.5);
    g.lineWidth = 0.7;
    for (let k = 0; k < 26; k++) {
      const t = r(), [x, y] = bez(b0, b1, b2)(t);
      const [px, py] = Q(x, y - bw * 0.4 + r() * bw * 0.8);
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + s * (1.5 + r() * 1.5), py - 0.8 - r());
      g.stroke();
    }
  }
  if (old) {
    g.strokeStyle = 'rgba(70,30,20,0.25)';
    g.lineWidth = Math.max(0.8, 0.0007 * ppm);
    for (let k = 0; k < 3; k++) {
      const y = 1.698 + k * 0.009;
      trace(pts(bez([-0.042, y - 0.002], [0, y + 0.003], [0.042, y - 0.002])));
      g.stroke();
    }
    for (const s of [-1, 1]) {
      trace(pts(bez([s * 0.017, 1.608], [s * 0.031, 1.596], [s * 0.029, 1.58])));
      g.stroke();
      trace(pts(bez([s * 0.047, 1.657], [s * 0.052, 1.652], [s * 0.055, 1.648])));
      g.stroke();
    }
  }
  g.restore();
}

function paintFace(g, x0, y0, tone, variant, r) {
  if (TEMPLATE) return paintSculptFace(g, x0, y0, tone, variant, r);
  const male = variant === 0 || variant === 1 || variant === 3;
  const old = variant >= 3;
  const P = (phi, th) => [x0 + headCU(phi) * CS * 0.94 + CS * 0.03, y0 + (th / Math.PI) * CS * 0.94 + CS * 0.03];
  const skin = new THREE.Color(SKIN[tone]);
  const hex = (c) => '#' + c.getHexString();
  const dark = (k) => hex(skin.clone().multiplyScalar(k));
  g.save();
  g.beginPath();
  g.rect(x0, y0, CS, CS);
  g.clip();
  g.fillStyle = hex(skin);
  g.fillRect(x0, y0, CS, CS);
  const [cx, cyEye] = P(0, Math.PI * 0.5);
  // soft shading: darker under the chin and around the edge of the face, lighter forehead and nose
  let gr = g.createLinearGradient(0, y0, 0, y0 + CS);
  gr.addColorStop(0, 'rgba(255,255,255,0.06)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0)');
  gr.addColorStop(0.86, 'rgba(0,0,0,0.05)');
  gr.addColorStop(1, 'rgba(40,10,0,0.25)');
  g.fillStyle = gr;
  g.fillRect(x0, y0, CS, CS);
  const blob = (px, py, rx, ry, color) => {
    const rg = g.createRadialGradient(px, py, 0, px, py, Math.max(rx, ry));
    rg.addColorStop(0, color);
    rg.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
    g.fillStyle = rg;
    g.save();
    g.translate(px, py);
    g.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
    g.translate(-px, -py);
    g.beginPath();
    g.arc(px, py, Math.max(rx, ry), 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  // cheeks
  for (const s of [-1, 1]) {
    const [px, py] = P(s * 0.55, Math.PI * 0.6);
    blob(px, py, 16, 12, male ? 'rgba(170,60,50,0.07)' : 'rgba(210,70,80,0.16)');
    // eye socket shade
    const [ex, ey] = P(s * 0.37, Math.PI * 0.5);
    blob(ex, ey - 2, 15, 9, 'rgba(60,20,10,0.13)');
  }
  // nose
  const [nx, ny] = P(0, Math.PI * 0.6);
  blob(nx, ny - 8, 5, 16, 'rgba(255,255,255,0.09)');
  for (const s of [-1, 1]) {
    const [ax, ay] = P(s * 0.13, Math.PI * 0.6);
    blob(ax, ay, 4, 9, 'rgba(60,20,10,0.12)');
    const [bx, by] = P(s * 0.06, Math.PI * 0.645);
    g.fillStyle = 'rgba(40,12,6,0.55)';
    g.beginPath();
    g.ellipse(bx, by, 2.4, 1.4, 0, 0, Math.PI * 2);
    g.fill();
  }
  // mouth
  const lip = skin.clone().lerp(new THREE.Color(male ? '#8a4a42' : r() < 0.5 ? '#b5485a' : '#c46a6a'), male ? 0.35 : 0.55);
  const [mx, my] = P(0, Math.PI * 0.725);
  const mw = P(0.27, 0)[0] - cx;
  g.fillStyle = hex(lip.clone().multiplyScalar(0.85));
  g.beginPath();
  g.moveTo(mx - mw, my);
  g.quadraticCurveTo(mx - mw * 0.4, my - 5, mx, my - 3);
  g.quadraticCurveTo(mx + mw * 0.4, my - 5, mx + mw, my);
  g.quadraticCurveTo(mx, my + 1, mx - mw, my);
  g.fill();
  g.fillStyle = hex(lip);
  g.beginPath();
  g.moveTo(mx - mw * 0.9, my + 0.5);
  g.quadraticCurveTo(mx, my + (male ? 6 : 8), mx + mw * 0.9, my + 0.5);
  g.quadraticCurveTo(mx, my + 1.5, mx - mw * 0.9, my + 0.5);
  g.fill();
  g.strokeStyle = 'rgba(40,10,8,0.55)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(mx - mw, my);
  g.quadraticCurveTo(mx, my + 1.2, mx + mw, my);
  g.stroke();
  // stubble / beard
  if (variant === 1 || (variant === 3 && r() < 0.6)) {
    const col = variant === 3 ? 'rgba(150,145,140,' : tone >= 3 ? 'rgba(10,6,4,' : 'rgba(40,26,18,';
    for (let k = 0; k < 1600; k++) {
      const phi = (r() - 0.5) * 2.2, th = Math.PI * (0.64 + r() * 0.3);
      if (Math.abs(phi) < 0.18 && th < Math.PI * 0.71 && th > Math.PI * 0.69) continue;
      if (th < Math.PI * 0.69 && Math.abs(phi) > 0.32) continue;
      const [px, py] = P(phi, th);
      g.fillStyle = col + (0.15 + r() * 0.25) + ')';
      g.fillRect(px, py, 1.5, 1.5);
    }
  }
  // eyes
  const iris = ['#3b2314', '#2a1a10', '#5a3a1e', '#4a6a8a', '#5d7a4a', '#6a4a2a'][tone >= 3 ? r.int(0, 1) : r.int(0, 5)];
  for (const s of [-1, 1]) {
    const [ex, ey] = P(s * 0.37, Math.PI * 0.5);
    const ew = 9, eh = 4.2;
    g.fillStyle = '#f2efe9';
    g.beginPath();
    g.moveTo(ex - ew, ey);
    g.quadraticCurveTo(ex, ey - eh * 1.4, ex + ew, ey);
    g.quadraticCurveTo(ex, ey + eh * 1.1, ex - ew, ey);
    g.fill();
    g.fillStyle = iris;
    g.beginPath();
    g.arc(ex + s * -0.5, ey + 0.3, 3.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#080605';
    g.beginPath();
    g.arc(ex + s * -0.5, ey + 0.3, 1.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(ex + s * -0.5 + 1, ey - 1.5, 1.4, 1.4);
    // upper lid line and lashes
    g.strokeStyle = male ? 'rgba(25,12,8,0.85)' : 'rgba(10,5,4,0.95)';
    g.lineWidth = male ? 1.6 : 2.4;
    g.beginPath();
    g.moveTo(ex - ew - 1, ey + 0.5);
    g.quadraticCurveTo(ex, ey - eh * 1.5, ex + ew + 1, ey - (male ? 0 : 1.5));
    g.stroke();
    // lid crease
    g.strokeStyle = 'rgba(60,25,15,0.25)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(ex - ew, ey - 3);
    g.quadraticCurveTo(ex, ey - eh * 2.4, ex + ew, ey - 3.5);
    g.stroke();
    // eyebrows
    const browCol = old ? 'rgba(120,110,100,0.85)' : tone >= 3 ? 'rgba(12,8,6,0.9)' : 'rgba(55,35,22,0.85)';
    g.strokeStyle = browCol;
    g.lineWidth = male ? 3.6 : 2.4;
    g.lineCap = 'round';
    const [b0x, b0y] = P(s * 0.17, Math.PI * 0.43);
    const [b1x, b1y] = P(s * 0.6, Math.PI * 0.425);
    g.beginPath();
    g.moveTo(b0x, b0y);
    g.quadraticCurveTo((b0x + b1x) / 2, Math.min(b0y, b1y) - (male ? 3 : 6), b1x, b1y + 2);
    g.stroke();
  }
  if (old) {
    g.strokeStyle = 'rgba(70,30,20,0.22)';
    g.lineWidth = 1;
    for (let k = 0; k < 3; k++) {
      const [ax, ay] = P(-0.5, Math.PI * (0.32 + k * 0.03));
      const [bx2, by2] = P(0.5, Math.PI * (0.32 + k * 0.03));
      g.beginPath();
      g.moveTo(ax, ay);
      g.quadraticCurveTo(cx, ay - 3, bx2, by2);
      g.stroke();
    }
    for (const s of [-1, 1]) {
      const [ax, ay] = P(s * 0.16, Math.PI * 0.62);
      const [bx2, by2] = P(s * 0.3, Math.PI * 0.74);
      g.beginPath();
      g.moveTo(ax, ay);
      g.quadraticCurveTo(ax + s * 6, (ay + by2) / 2, bx2, by2);
      g.stroke();
    }
  }
  void dark;
  void cyEye;
  g.restore();
}

export function initHumans() {
  if (humanMaterial) return humanMaterial;
  paintAtlas();
  humanMaterial = new THREE.MeshStandardMaterial({ map: atlasTex, vertexColors: true, roughness: 0.66, metalness: 0, envMapIntensity: 0.55 });
  return humanMaterial;
}

// ---------------------------------------------------------------- random looks
const CASUAL = ['#f5f5f2', '#1d1f22', '#8c8f94', '#1f3b63', '#d8c9a8', '#f2a6b3', '#9ee0c7', '#ff7a5c', '#8fc1e8', '#ffd45c', '#6b7a3a', '#7a2433', '#e8e2d0', '#4b5d73', '#c94f6d', '#3f8f88', '#ffffff', '#2c2c2c'];
const PANTS = ['#2b3a55', '#3b4f73', '#1c1d20', '#c9b994', '#7a7266', '#e8e3d6', '#4a5a3a', '#5b6f8f', '#d9cdb4'];
const BRIGHT = ['#ff3d6e', '#26c6da', '#ffca28', '#7c4dff', '#00e676', '#ff7043', '#ec407a', '#29b6f6', '#ffffff', '#111111'];
const SHOES = ['#f4f4f4', '#1a1a1a', '#6b4a32', '#b3002d', '#2f5aa8', '#c9c2b5', '#e8e8e8'];

export function randomLook(r, kind = 'city') {
  const S = {};
  const age = kind === 'police' ? 'adult' : r() < 0.07 ? 'kid' : r() < 0.18 ? 'old' : 'adult';
  S.age = age;
  S.male = r() < 0.5;
  S.tone = r.pick([0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5]);
  const gauss = () => (r() + r() + r() - 1.5) / 1.5;
  if (age === 'kid') S.height = r.range(1.1, 1.5);
  else S.height = (S.male ? 1.77 : 1.64) + gauss() * 0.09 - (age === 'old' ? 0.03 : 0);
  S.build = clamp(0.42 + gauss() * 0.3 + (age === 'old' ? 0.1 : 0), 0.05, 1);
  if (age === 'kid') S.build = clamp(S.build * 0.6, 0.1, 0.6);
  // hair
  const hc = age === 'old' ? r.pick(['gray', 'white', 'gray', 'dark']) : S.tone >= 3 ? r.pick(['black', 'black', 'dark', 'dark', 'brown']) : r.pick(['black', 'dark', 'brown', 'brown', 'light', 'blonde', 'blonde', 'platinum', 'red']);
  S.hairColor = r() < 0.03 && age !== 'old' ? r.pick(['pink', 'blue']) : hc;
  if (S.male) {
    S.hair = age === 'old' && r() < 0.35 ? 'balding' : r.pick(['short', 'short', 'short', 'buzz', 'buzz', 'side', 'curly', S.tone >= 3 ? 'afro' : 'curly', 'bald', 'long']);
    if (S.tone >= 4 && r() < 0.3) S.hair = 'buzz';
  } else {
    S.hair = r.pick(['long', 'long', 'long', 'ponytail', 'ponytail', 'bun', 'bob', S.tone >= 3 ? 'afro' : 'long', 'curlylong']);
    if (age === 'old') S.hair = r.pick(['bob', 'bun', 'short']);
  }
  S.face = S.male ? (age === 'old' ? 3 : r() < 0.35 ? 1 : 0) : age === 'old' ? 4 : 2;
  S.cap = S.male && r() < 0.14 ? r.pick(BRIGHT.concat(['#1f3b63', '#222', '#c62828'])) : null;
  S.capBack = r() < 0.25;
  S.sunglasses = r() < (kind === 'beach' ? 0.5 : 0.22) && age !== 'kid';
  S.sunhat = !S.male && kind === 'beach' && r() < 0.25 ? r.pick(['#e8d6a6', '#ffffff', '#f4c2c2']) : null;
  S.bag = !S.male && kind === 'city' && r() < 0.3 ? r.pick(['#5a3a22', '#1d1d1d', '#c94f6d', '#d8c9a8']) : null;
  S.backpack = (age === 'kid' || r() < 0.08) && kind === 'city' ? r.pick(BRIGHT) : null;

  // clothes
  const top = (S.top = { kind: 'tee', color: r.pick(CASUAL), cell: CELL.knit, sleeve: 0.32, hem: 0.62 });
  const bot = (S.bottom = { kind: 'pants', color: r.pick(PANTS), cell: CELL.knit, leg: 1.0, waist: 0.7 });
  S.shoes = { color: r.pick(SHOES), sole: '#f0f0f0' };
  const jeans = () => {
    bot.cell = CELL.denim;
    bot.color = r.pick(['#3f5f8f', '#2e4a73', '#5b7fae', '#1f2f4a', '#7f9cc2', '#2a2a2e']);
  };
  if (kind === 'beach') {
    S.shoes = r() < 0.6 ? { color: SKIN[S.tone], sole: r.pick(['#1a1a1a', '#ff5d73', '#2ec4b6', '#ffbf46']), flip: true } : { color: SKIN[S.tone], sole: SKIN[S.tone], flip: true };
    if (S.male) {
      top.kind = r() < 0.7 ? 'none' : 'tank';
      top.color = r.pick(CASUAL);
      bot.kind = 'trunks';
      bot.leg = r.range(0.25, 0.4);
      bot.color = r.pick(BRIGHT);
      if (r() < 0.35) Object.assign(bot, { cell: r.pick([CELL.floralRed, CELL.leafBlue, CELL.palms, CELL.hstripes]), color: '#ffffff' });
    } else {
      const c = r.pick(BRIGHT);
      if (r() < 0.65) {
        top.kind = 'bikini';
        top.color = c;
        bot.kind = 'bikini';
        bot.color = r() < 0.7 ? c : r.pick(BRIGHT);
      } else if (r() < 0.5) {
        top.kind = 'swimsuit';
        top.color = c;
        bot.kind = 'bikini';
        bot.color = c;
      } else {
        top.kind = 'dress';
        top.color = r.pick(['#ffffff', '#f6d6e0', '#bfe8ff', '#ffe9a8', '#ff8a80']);
        top.skirt = r.range(0.3, 0.45);
        bot.kind = 'bikini';
        bot.color = top.color;
      }
      if (r() < 0.3 && top.kind !== 'dress') S.sarong = r.pick(BRIGHT);
    }
  } else if (kind === 'jog') {
    top.kind = r() < 0.5 ? 'tank' : 'tee';
    top.color = r.pick(BRIGHT);
    bot.kind = 'shorts';
    bot.leg = 0.3;
    bot.color = r.pick(['#1a1a1a', '#2b3a55', '#555', '#ffffff']);
    if (!S.male && r() < 0.5) {
      top.kind = 'crop';
      top.hem = 0.78;
      bot.kind = 'pants';
      bot.leg = r.range(0.75, 1.0);
      bot.color = r.pick(['#1a1a1a', '#3a2b55', '#2b3a55']);
    }
    S.shoes = { color: r.pick(BRIGHT), sole: '#ffffff' };
    S.cap = S.male && r() < 0.3 ? r.pick(BRIGHT) : null;
  } else if (kind === 'business') {
    top.kind = 'long';
    top.sleeve = 1;
    top.color = r.pick(['#ffffff', '#dce8f5', '#f2f2f2', '#1f2a3a', '#3a3a3a', '#e9dfd0']);
    bot.color = r.pick(['#1c1d20', '#2b3247', '#3a3a3a', '#6b6b6b']);
    S.shoes = { color: r.pick(['#1a1a1a', '#4a2f1f']), sole: '#1a1a1a' };
    if (!S.male && r() < 0.5) {
      bot.kind = 'skirt';
      bot.skirt = r.range(0.42, 0.55);
      S.shoes = { color: r.pick(['#1a1a1a', '#7a2433', '#d8c9a8']), sole: '#1a1a1a' };
    }
    S.cap = null;
    S.backpack = null;
  } else {
    // everyday Miami-style clothes
    const t = r();
    if (S.male) {
      if (t < 0.38) top.kind = 'tee';
      else if (t < 0.52) { top.kind = 'tank'; }
      else if (t < 0.66) { top.kind = 'tee'; top.cell = r.pick([CELL.floralRed, CELL.leafBlue, CELL.palms]); top.color = '#ffffff'; top.loose = true; }
      else if (t < 0.8) { top.kind = 'long'; top.sleeve = r() < 0.5 ? 1 : 0.62; top.color = r.pick(['#ffffff', '#dce8f5', '#c9e4d0', '#f7e1c7', '#1f2a3a']); top.cell = r() < 0.2 ? CELL.plaid : CELL.knit; if (top.cell === CELL.plaid) top.color = '#ffffff'; }
      else { top.kind = 'tee'; top.cell = r() < 0.5 ? CELL.stripes : CELL.hstripes; if (top.cell === CELL.stripes) top.color = '#ffffff'; }
      if (r() < 0.5) { bot.kind = 'shorts'; bot.leg = r.range(0.38, 0.5); bot.color = r.pick(PANTS.concat(['#d9cdb4', '#8fa3b8'])); }
      else if (r() < 0.6) jeans();
    } else {
      if (t < 0.26) { top.kind = 'dress'; top.color = r.pick(CASUAL.concat(['#ffb3c7', '#fff1a8', '#b3e5fc'])); top.skirt = r.range(0.34, 0.6); if (r() < 0.25) { top.cell = r.pick([CELL.floralRed, CELL.dots, CELL.palms]); if (top.cell !== CELL.dots) top.color = '#ffffff'; } }
      else if (t < 0.46) { top.kind = 'tank'; }
      else if (t < 0.6) { top.kind = 'crop'; top.hem = 0.77; }
      else if (t < 0.8) { top.kind = 'tee'; }
      else { top.kind = 'long'; top.sleeve = r() < 0.5 ? 1 : 0.6; top.color = r.pick(['#ffffff', '#f6d6e0', '#e8e2d0', '#1d1f22']); }
      if (top.kind !== 'dress') {
        const b = r();
        if (b < 0.3) { bot.kind = 'shorts'; bot.leg = r.range(0.22, 0.36); jeans(); if (r() < 0.4) bot.cell = CELL.knit, bot.color = r.pick(PANTS); }
        else if (b < 0.55) { bot.kind = 'skirt'; bot.skirt = r.range(0.3, 0.55); bot.color = r.pick(CASUAL); }
        else if (b < 0.75) jeans();
        else { bot.kind = 'pants'; bot.color = r.pick(['#1a1a1a', '#e8e3d6', '#c9b994', '#ffffff']); }
      }
      if (r() < 0.35) S.shoes = { color: SKIN[S.tone], sole: r.pick(['#d8c9a8', '#1a1a1a', '#c94f6d']), flip: true };
    }
  }
  if (kind === 'police') {
    // a police officer: navy uniform shirt and trousers, black shoes and a cap
    Object.assign(top, { kind: 'tee', color: '#24365e', cell: CELL.knit, sleeve: 0.32, hem: 0.62, loose: false, skirt: undefined });
    Object.assign(bot, { kind: 'pants', color: '#1a2238', cell: CELL.knit, leg: 1.0, waist: 0.7 });
    S.shoes = { color: '#111111', sole: '#111111' };
    S.cap = '#1a2238';
    S.capBack = false;
    S.sunhat = S.bag = S.backpack = S.sarong = null;
    S.sunglasses = r() < 0.35;
    if (!S.male) S.hair = r.pick(['bun', 'ponytail', 'bob']);
  }
  if (age === 'kid') {
    S.bag = null;
    S.sunglasses = false;
  }
  return S;
}

// ---------------------------------------------------------------- mesh building
const _c = new THREE.Color();
class Builder {
  constructor() {
    this.p = []; this.n = []; this.uv = []; this.c = []; this.si = []; this.sw = []; this.i = [];
    this.seams = [];
  }
  get count() {
    return this.p.length / 3;
  }
  v(x, y, z, u, vv, color, w) {
    this.p.push(x, y, z);
    this.n.push(0, 0, 0);
    this.uv.push(u, vv);
    this.c.push(color.r, color.g, color.b);
    const ws = w.slice(0, 4);
    let tot = 0;
    for (const [, wt] of ws) tot += wt;
    for (let k = 0; k < 4; k++) {
      this.si.push(ws[k] ? ws[k][0] : 0);
      this.sw.push(ws[k] ? ws[k][1] / tot : 0);
    }
  }
  // rings: [{c:[x,y,z], ax, side, front, rx, rzF, rzB, w, color, cell, u0, uSpan, v, start}]
  tube(rings, seg = 14, sq = 2.0) {
    let prev = -1;
    for (const R of rings) {
      const base = this.count;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const ex = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / sq), ez = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / sq);
        const rz = sa >= 0 ? R.rzF : R.rzB;
        const x = R.c[0] + R.side[0] * ex * R.rx + R.front[0] * ez * rz;
        const y = R.c[1] + R.side[1] * ex * R.rx + R.front[1] * ez * rz;
        const z = R.c[2] + R.side[2] * ex * R.rx + R.front[2] * ez * rz;
        let col = R.color;
        if (R.ao) {
          const f = R.ao(ca, sa);
          col = _c.copy(R.color).multiplyScalar(f);
        }
        const [u, vv] = cellUV(R.cell, (R.u0 || 0) + (k / seg) * (R.uSpan || 1), clamp(R.v, 0, 1));
        this.v(x, y, z, u, vv, col, R.w);
      }
      this.seams.push([base, seg]);
      if (prev >= 0 && !R.start) {
        // keep the triangles facing outwards whichever way the ring frame turns
        const sx = R.side, fr = R.front, ax = R.ax;
        const cx = sx[1] * fr[2] - sx[2] * fr[1], cy = sx[2] * fr[0] - sx[0] * fr[2], cz = sx[0] * fr[1] - sx[1] * fr[0];
        const out = cx * ax[0] + cy * ax[1] + cz * ax[2] > 0;
        for (let k = 0; k < seg; k++) {
          const a = prev + k, b = base + k;
          if (out) this.i.push(a, a + 1, b, a + 1, b + 1, b);
          else this.i.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
      prev = base;
    }
  }
  // add a THREE geometry transformed by matrix, skinned to bone weights
  geo(g, m, color, w, cell = CELL.skin, uvFn) {
    const pos = g.attributes.position, uv = g.attributes.uv;
    const base = this.count;
    const v = new THREE.Vector3();
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k);
      const local = v.clone();
      v.applyMatrix4(m);
      const [u, vv] = uvFn ? uvFn(local, k) : cellUV(cell, uv ? uv.getX(k) : 0.5, uv ? uv.getY(k) : 0.5);
      const col = typeof color === 'function' ? color(local, k) : color;
      const ww = typeof w === 'function' ? w(local, v) : w;
      this.v(v.x, v.y, v.z, u, vv, col, ww);
    }
    const idx = g.index ? g.index.array : null;
    if (idx) for (let k = 0; k < idx.length; k++) this.i.push(base + idx[k]);
    else for (let k = 0; k < pos.count; k++) this.i.push(base + k);
  }
  // append a finished mesh (the sculpted body) whose normals are kept as they are
  raw(m) {
    const base = this.count;
    this.kept = this.kept || [];
    this.kept.push([base, m.nor]);
    for (let i = 0; i < m.pos.length; i++) {
      this.p.push(m.pos[i]);
      this.n.push(0);
      this.c.push(m.col[i]);
    }
    for (let i = 0; i < m.uv.length; i++) this.uv.push(m.uv[i]);
    for (let i = 0; i < m.si.length; i++) {
      this.si.push(m.si[i]);
      this.sw.push(m.sw[i]);
    }
    for (let i = 0; i < m.idx.length; i++) this.i.push(base + m.idx[i]);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.i);
    g.computeVertexNormals();
    // smooth the seam of every ring (first and last vertex share a position)
    const n = g.attributes.normal;
    for (const [s, seg] of this.seams) {
      const a = s, b = s + seg;
      if (b >= n.count) continue;
      const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l);
      n.setXYZ(b, x / l, y / l, z / l);
    }
    for (const [base, nor] of this.kept || []) for (let k = 0; k < nor.length; k++) n.array[base * 3 + k] = nor[k];
    return g;
  }
}

// interpolate a profile [[s, ...values, weights]] at s
function sample(profile, s) {
  let k = 0;
  while (k < profile.length - 2 && profile[k + 1][0] < s) k++;
  const a = profile[k], b = profile[k + 1];
  const t = clamp((s - a[0]) / (b[0] - a[0] || 1), 0, 1);
  const vals = [];
  for (let q = 1; q < a.length - 1; q++) vals.push(lerp(a[q], b[q], t));
  const wm = new Map();
  for (const [bn, w] of a[a.length - 1]) wm.set(bn, (wm.get(bn) || 0) + w * (1 - t));
  for (const [bn, w] of b[b.length - 1]) wm.set(bn, (wm.get(bn) || 0) + w * t);
  const w = [...wm.entries()].filter((e) => e[1] > 0.001).sort((x, y) => y[1] - x[1]);
  return { vals, w };
}
// s values of a profile plus hems (each hem appears twice: end of one strip, start of the next)
function stations(profile, hems) {
  const out = profile.map((p) => ({ s: p[0], hem: false }));
  for (const h of hems) if (h > profile[0][0] && h < profile[profile.length - 1][0]) out.push({ s: h, hem: true });
  out.sort((a, b) => a.s - b.s);
  return out;
}

// torso profile (male): y as a fraction of B, half width, front depth, back depth
const TORSO = [
  [0.575, 0.092, 0.075, 0.08, [[0, 1]]],
  [0.615, 0.152, 0.085, 0.1, [[0, 1]]],
  [0.655, 0.163, 0.086, 0.106, [[0, 1]]],
  [0.7, 0.152, 0.083, 0.09, [[0, 0.6], [1, 0.4]]],
  [0.735, 0.142, 0.085, 0.083, [[1, 1]]],
  [0.785, 0.15, 0.097, 0.086, [[1, 0.55], [2, 0.45]]],
  [0.835, 0.16, 0.107, 0.091, [[2, 1]]],
  [0.88, 0.167, 0.108, 0.092, [[2, 1]]],
  [0.918, 0.166, 0.094, 0.088, [[2, 1]]],
  [0.94, 0.158, 0.08, 0.078, [[2, 1]]],
  [0.953, 0.128, 0.068, 0.066, [[2, 1]]],
  [0.964, 0.072, 0.058, 0.054, [[2, 0.5], [3, 0.5]]],
  [0.985, 0.054, 0.05, 0.049, [[3, 1]]],
  [1.03, 0.05, 0.048, 0.045, [[3, 0.45], [4, 0.55]]],
];
const LEG = (T, S, F) => [
  [-0.1, 0.088, 0.088, 0.088, [[0, 0.6], [T, 0.4]]],
  [0.0, 0.088, 0.086, 0.09, [[T, 0.8], [0, 0.2]]],
  [0.12, 0.083, 0.08, 0.085, [[T, 1]]],
  [0.25, 0.075, 0.072, 0.075, [[T, 1]]],
  [0.38, 0.064, 0.062, 0.062, [[T, 1]]],
  [0.46, 0.056, 0.055, 0.055, [[T, 0.75], [S, 0.25]]],
  [0.5, 0.053, 0.054, 0.05, [[T, 0.5], [S, 0.5]]],
  [0.54, 0.051, 0.05, 0.052, [[T, 0.2], [S, 0.8]]],
  [0.6, 0.053, 0.048, 0.06, [[S, 1]]],
  [0.68, 0.055, 0.048, 0.066, [[S, 1]]],
  [0.8, 0.044, 0.04, 0.048, [[S, 1]]],
  [0.92, 0.034, 0.033, 0.034, [[S, 1]]],
  [1.0, 0.031, 0.031, 0.031, [[S, 0.7], [F, 0.3]]],
  [1.1, 0.03, 0.03, 0.03, [[S, 0.3], [F, 0.7]]],
];
const ARM = (C, U, F, H) => [
  [-0.07, 0.008, 0.008, 0.008, [[C, 0.4], [U, 0.6]]],
  [-0.05, 0.026, 0.026, 0.026, [[C, 0.3], [U, 0.7]]],
  [-0.02, 0.04, 0.04, 0.04, [[C, 0.1], [U, 0.9]]],
  [0.02, 0.05, 0.047, 0.047, [[U, 1]]],
  [0.15, 0.046, 0.043, 0.043, [[U, 1]]],
  [0.3, 0.04, 0.038, 0.038, [[U, 1]]],
  [0.43, 0.035, 0.034, 0.034, [[U, 0.8], [F, 0.2]]],
  [0.5, 0.034, 0.033, 0.033, [[U, 0.5], [F, 0.5]]],
  [0.56, 0.035, 0.032, 0.032, [[U, 0.15], [F, 0.85]]],
  [0.66, 0.037, 0.032, 0.032, [[F, 1]]],
  [0.83, 0.031, 0.026, 0.026, [[F, 1]]],
  [0.97, 0.025, 0.02, 0.02, [[F, 0.8], [H, 0.2]]],
  [1.0, 0.024, 0.019, 0.019, [[F, 0.6], [H, 0.4]]],
];

const lin = (hex) => new THREE.Color(hex);

// joints in the bind pose (standing, facing +z, feet on y = 0), shared by the body, the animation and the template fitting
export function skeletonFor(spec) {
  const H = spec.height;
  const headH = 0.2275 * Math.pow(H / 1.75, 0.45);
  const Bh = H - headH; // chin height
  const k = Bh / 1.5225; // scale of the body measurements
  const male = spec.male;
  const b = spec.build;
  const kid = spec.age === 'kid';
  const shX = (male && !kid ? 0.118 : 0.108) * Bh * (1 + 0.07 * b);
  const hipX = (male ? 0.058 : 0.064) * Bh * (1 + 0.1 * b);
  const armA = 0.12;
  const l1 = 0.19 * Bh, l2 = 0.167 * Bh;
  const legT = 0.598 * Bh, kneeY = 0.328 * Bh, ankY = 0.0525 * Bh;
  // with the sculpted body the joints sit as far forward or back as they do in the model
  const T = TEMPLATE;
  const zOf = (bone, fallback) => (T ? T.Jb[bone][2] * (k / T.ref.k) : fallback);
  const tilt = T ? 0.14 : 0;
  const armDir = (s) => {
    const v = [s * Math.sin(armA), -Math.cos(armA), tilt];
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const J = [];
  J[B.hips] = [0, 0.637 * Bh, zOf(B.hips, 0)];
  J[B.spine] = [0, 0.722 * Bh, zOf(B.spine, -0.005)];
  J[B.chest] = [0, 0.828 * Bh, zOf(B.chest, 0)];
  J[B.neck] = [0, 0.959 * Bh, zOf(B.neck, -0.012)];
  J[B.head] = [0, Bh + 0.025 * k, zOf(B.head, 0)];
  for (const s of [1, -1]) {
    const L = s > 0;
    const sh = L ? B.shL : B.shR, ua = L ? B.uarmL : B.uarmR, fa = L ? B.farmL : B.farmR, ha = L ? B.handL : B.handR;
    J[sh] = [s * 0.03 * k, 0.925 * Bh, zOf(sh, -0.012)];
    J[ua] = [s * shX, 0.932 * Bh, zOf(ua, -0.012)];
    const d = armDir(s);
    J[fa] = [J[ua][0] + d[0] * l1, J[ua][1] + d[1] * l1, J[ua][2] + d[2] * l1];
    J[ha] = [J[fa][0] + d[0] * l2, J[fa][1] + d[1] * l2, J[fa][2] + d[2] * l2];
    const th = L ? B.thighL : B.thighR, sn = L ? B.shinL : B.shinR, ft = L ? B.footL : B.footR;
    J[th] = [s * hipX, legT, zOf(th, 0)];
    J[sn] = [s * hipX, kneeY, zOf(sn, 0.004)];
    J[ft] = [s * hipX, ankY, zOf(ft, -0.004)];
  }
  return { H, headH, Bh, k, male, b, kid, shX, hipX, armA, armDir, l1, l2, legT, kneeY, ankY, crotchY: 0.565 * Bh, J };
}

export function createHuman(spec) {
  initHumans();
  const r = rng(Math.floor((spec.seed || 1) * 1000) + 7);
  const S = skeletonFor(spec);
  if (TEMPLATE) return createSculptedHuman(spec, S, r);
  const { H, headH, Bh, k, shX, hipX, armA, l1, l2, legT, kneeY, ankY, J } = S;
  const male = spec.male;
  const b = spec.build;
  const wS = (0.88 + 0.3 * b) * k;
  const belly = Math.max(0, b - 0.45) / 0.55;
  const kid = spec.age === 'kid';
  const skin = lin(SKIN[spec.tone]);
  const top = spec.top, bot = spec.bottom;
  const topCol = lin(top.color), botCol = lin(bot.color);

  const bd = new Builder();
  const UPV = [0, 1, 0], SIDE = [1, 0, 0], FRONT = [0, 0, 1];
  const isCloth = { top: (yf) => false, bot: (yf) => false };
  // ---- torso
  const hasTop = top.kind !== 'none';
  const topRange = (() => {
    if (top.kind === 'none') return [9, 9];
    if (top.kind === 'bikini') return [0.8, 0.885];
    if (top.kind === 'swimsuit') return [0.58, 0.93];
    if (top.kind === 'dress') return [0.575, 0.94];
    if (top.kind === 'tank') return [top.hem || 0.62, 0.95];
    return [top.hem || 0.62, 0.958];
  })();
  const botRange = bot.kind === 'bikini' || bot.kind === 'trunks' ? [0, bot.kind === 'trunks' ? 0.69 : 0.645] : [0, bot.waist || 0.7];
  isCloth.top = (yf) => yf >= topRange[0] && yf <= topRange[1];
  isCloth.bot = (yf) => yf <= botRange[1];
  const torsoProfile = TORSO.map((row) => {
    const [yf, rx0, rzf0, rzb0, w] = row;
    let rx = rx0, rzF = rzf0, rzB = rzb0;
    if (!male) {
      if (yf >= 0.6 && yf <= 0.7) { rx += 0.022; rzB += 0.016; }
      if (yf > 0.71 && yf < 0.8) rx -= 0.02;
      if (yf >= 0.82 && yf <= 0.95) rx -= 0.014;
      if (yf > 0.82 && yf < 0.9 && !kid) rzF += yf < 0.86 ? 0.03 : 0.022;
      if (yf > 0.95) { rx -= 0.006; rzF -= 0.004; rzB -= 0.004; }
    }
    if (yf > 0.72 && yf < 0.84) { rzF += 0.07 * belly * (yf < 0.8 ? 1 : 0.6); rx += 0.03 * belly; }
    const sc = yf > 0.95 ? k * (0.95 + 0.1 * b) : wS;
    return [yf, rx * sc, rzF * sc, rzB * sc, w];
  });
  const torsoHems = [];
  if (hasTop) torsoHems.push(topRange[0], topRange[1]);
  torsoHems.push(botRange[1]);
  const clothAt = (yf) => {
    if (hasTop && isCloth.top(yf)) return ['top', topCol, top.cell];
    if (isCloth.bot(yf)) return ['bot', botCol, bot.cell];
    return ['skin', skin, CELL.skin];
  };
  const tRings = [];
  for (const st of stations(torsoProfile, torsoHems)) {
    const { vals, w } = sample(torsoProfile, st.s);
    const make = (yf, start) => {
      const [kind, color, cell] = clothAt(yf);
      const pad = kind === 'skin' ? 0 : top.loose && kind === 'top' ? 0.012 : 0.004;
      return {
        c: [0, st.s * Bh, yf > 0.7 && yf < 0.8 ? -0.004 : 0], ax: UPV, side: SIDE, front: FRONT,
        rx: vals[0] + pad, rzF: vals[1] + pad, rzB: vals[2] + pad, w, color, cell, u0: 0, uSpan: 1, v: (st.s - 0.575) * Bh * 1.4, start,
        ao: (ca) => (st.s > 0.86 && st.s < 0.95 ? 1 - Math.pow(Math.abs(ca), 6) * 0.22 : 1),
      };
    };
    if (st.hem) {
      tRings.push(make(st.s - 0.0001, false));
      tRings.push(make(st.s + 0.0001, true));
    } else tRings.push(make(st.s, false));
  }
  // close the crotch
  tRings.unshift({ ...tRings[0], c: [0, 0.565 * Bh, 0], rx: 0.01, rzF: 0.01, rzB: 0.01 });
  bd.tube(tRings, 16, 2.3);

  // ---- legs
  for (const s of [1, -1]) {
    const L = s > 0;
    const T = L ? B.thighL : B.thighR, S = L ? B.shinL : B.shinR, F = L ? B.footL : B.footR;
    const prof = LEG(T, S, F).map(([ss, rr, rf, rb, w]) => {
      const fem = !male && ss < 0.35 ? 0.008 : 0;
      const sc = (0.9 + 0.25 * b) * k;
      return [ss, (rr + fem) * sc, (rf + fem) * sc, (rb + fem) * sc, w];
    });
    const legY = (ss) => (ss <= 0.5 ? legT - (ss / 0.5) * (legT - kneeY) : kneeY - ((ss - 0.5) / 0.5) * (kneeY - ankY));
    const dress = top.kind === 'dress';
    const pantsTo = dress ? 0.04 : bot.kind === 'pants' || bot.kind === 'shorts' || bot.kind === 'trunks' ? bot.leg : bot.kind === 'bikini' ? -0.02 : 0.05;
    const legCol = dress ? topCol : botCol, legCell = dress ? top.cell : bot.cell;
    const swimsuitLeg = top.kind === 'swimsuit' ? -0.02 : -1;
    const hems = [pantsTo];
    const rings = [];
    for (const st of stations(prof, hems)) {
      const { vals, w } = sample(prof, st.s);
      const make = (ss, start) => {
        const cloth = ss < pantsTo;
        const color = cloth ? legCol : skin;
        const cell = cloth ? legCell : CELL.skin;
        const pad = cloth ? (bot.kind === 'pants' && bot.cell === CELL.knit ? 0.012 : 0.005) : 0;
        void swimsuitLeg;
        return {
          c: [s * hipX, legY(ss), 0], ax: [0, -1, 0], side: SIDE, front: FRONT,
          rx: vals[0] + pad, rzF: vals[1] + pad, rzB: vals[2] + pad, w, color, cell, u0: L ? 0 : 0.5, uSpan: 0.45, v: ss * 0.9, start,
          ao: (ca) => (ss < 0.3 ? 1 - Math.max(0, -ca * s) * 0.25 : 1),
        };
      };
      if (st.hem) {
        rings.push(make(st.s - 0.0001, false));
        rings.push(make(st.s + 0.0001, true));
      } else rings.push(make(st.s, false));
    }
    bd.tube(rings, 12, 2);
  }

  // ---- arms
  for (const s of [1, -1]) {
    const L = s > 0;
    const C = L ? B.shL : B.shR, U = L ? B.uarmL : B.uarmR, F = L ? B.farmL : B.farmR, Hn = L ? B.handL : B.handR;
    const d = [s * Math.sin(armA), -Math.cos(armA), 0];
    const side = [Math.cos(armA) * s, Math.sin(armA), 0];
    const sleeve = !hasTop || ['tank', 'bikini', 'swimsuit', 'dress'].includes(top.kind) ? -1 : top.sleeve;
    const sleeveEnd = sleeve < 0 ? -1 : sleeve * 1.0 - 0.06;
    const prof = ARM(C, U, F, Hn).map(([ss, rr, rf, rb, w]) => {
      const sc = (male ? 1 : 0.86) * (0.86 + 0.32 * b) * k;
      return [ss, rr * sc, rf * sc, rb * sc, w];
    });
    const pos = (ss) => {
      const t = ss <= 0.5 ? (ss / 0.5) * l1 : l1 + ((ss - 0.5) / 0.5) * l2;
      return [J[U][0] + d[0] * t, J[U][1] + d[1] * t, J[U][2] + d[2] * t];
    };
    const rings = [];
    const hems = sleeveEnd > 0 ? [sleeveEnd] : [];
    for (const st of stations(prof, hems)) {
      const { vals, w } = sample(prof, st.s);
      const make = (ss, start) => {
        const cloth = ss < sleeveEnd;
        const pad = cloth ? (top.loose ? 0.012 : 0.006) : 0;
        return {
          c: pos(ss), ax: d, side, front: FRONT, rx: vals[0] + pad, rzF: vals[1] + pad, rzB: vals[2] + pad, w,
          color: cloth ? topCol : skin, cell: cloth ? top.cell : CELL.skin, u0: L ? 0.1 : 0.55, uSpan: 0.35, v: 0.2 + ss * 0.5, start,
          ao: (ca) => 1 - Math.max(0, -ca) * 0.12,
        };
      };
      if (st.hem) {
        rings.push(make(st.s - 0.0001, false));
        rings.push(make(st.s + 0.0001, true));
      } else rings.push(make(st.s, false));
    }
    bd.tube(rings, 10, 2);
    // hand (mitten with a thumb), palm facing the thigh
    const wrist = pos(1);
    const hl = 0.118 * Bh * 0.95, hw = (male ? 0.046 : 0.04) * k, ht = 0.016 * k;
    const sph = new THREE.SphereGeometry(1, 10, 8);
    const m = new THREE.Matrix4();
    const up = new THREE.Vector3(-d[0], -d[1], -d[2]), fw = new THREE.Vector3(0, 0, 1);
    const basis = new THREE.Matrix4().makeBasis(up.clone().cross(fw), up, fw);
    m.copy(basis).multiply(new THREE.Matrix4().makeScale(ht, hl * 0.5, hw)).premultiply(new THREE.Matrix4().makeTranslation(wrist[0] + d[0] * hl * 0.45, wrist[1] + d[1] * hl * 0.45, wrist[2] + 0.004));
    bd.geo(sph, m, skin, [[Hn, 1]]);
    const thumb = new THREE.Matrix4().copy(basis).multiply(new THREE.Matrix4().makeRotationZ(-0.4 * s)).multiply(new THREE.Matrix4().makeScale(ht * 0.8, hl * 0.22, ht * 0.9));
    thumb.premultiply(new THREE.Matrix4().makeTranslation(wrist[0] + d[0] * hl * 0.25 - side[0] * 0.006, wrist[1] + d[1] * hl * 0.25, wrist[2] + hw * 0.75));
    bd.geo(sph, thumb, skin, [[Hn, 1]]);
  }

  addSkirt(bd, spec, { Bh, legT, ankY, wS, male });

  // ---- feet / shoes
  for (const s of [1, -1]) {
    const F = s > 0 ? B.footL : B.footR;
    const sh = new THREE.SphereGeometry(1, 14, 9);
    const len = 0.128 * k * (male ? 1.04 : 0.96), wid = 0.047 * k * (male ? 1.05 : 0.95), hgt = 0.054 * k;
    const cz = 0.062 * k, cy = hgt * 0.55;
    const p = sh.attributes.position;
    for (let q = 0; q < p.count; q++) {
      let x = p.getX(q), y = p.getY(q), z = p.getZ(q);
      // flat sole, lower toe box, narrower heel
      if (y < 0) y *= 0.55;
      if (z > 0.2) y -= (z - 0.2) * 0.35 * (y > 0 ? 1 : 0);
      if (z < -0.3) x *= 0.85;
      p.setXYZ(q, x * wid, y * hgt + cy, z * len + cz);
    }
    const shoe = lin(spec.shoes.color), sole = lin(spec.shoes.sole);
    const m = new THREE.Matrix4().makeTranslation(J[F][0], 0, J[F][2] + 0.0);
    bd.geo(sh, m, (lp) => (lp.y < hgt * 0.62 ? sole : spec.shoes.flip && lp.y < hgt * 0.75 ? sole : shoe), (lp) => (lp.y > hgt * 1.7 ? [[F, 0.6], [s > 0 ? B.shinL : B.shinR, 0.4]] : [[F, 1]]), CELL.knit);
  }

  // ---- head
  const hs = headH / 0.2275;
  const hx = 0.074 * hs * (male ? 1.02 : 0.97), hy = headH / 2, hz = 0.096 * hs;
  const hc = [0, J[B.head][1] - 0.025 * k + hy, 0.014 * hs];
  const headGeo = new THREE.SphereGeometry(1, 26, 20);
  headGeo.rotateY(-Math.PI / 2); // the sphere's uv seam goes to the back of the head
  const hp = headGeo.attributes.position, hsu = headGeo.attributes.uv;
  const huv = [];
  for (let q = 0; q < hp.count; q++) {
    const x = hp.getX(q), y = hp.getY(q), z = hp.getZ(q);
    huv.push([headCU((hsu.getX(q) - 0.5) * Math.PI * 2), hsu.getY(q)]);
    let X = x, Y = y, Z = z;
    // jaw narrows, chin a bit forward, back of the skull rounder, nose, brow and cheekbones
    if (Y < 0) {
      const t = Math.pow(-Y, 1.6);
      X *= 1 - 0.34 * t * (male ? 0.85 : 1);
      Z *= Z > 0 ? 1 - 0.2 * t : 1 - 0.45 * t;
    }
    if (Z < 0) Z *= 1.04;
    if (Y > 0.55) X *= 1 - (Y - 0.55) * 0.25;
    let dz = 0;
    dz += 0.2 * Math.exp(-((X / 0.11) ** 2) - (((Y + 0.2) / 0.2) ** 2)) * (Z > 0 ? 1 : 0);
    dz += 0.05 * Math.exp(-(((Y - 0.12) / 0.08) ** 2)) * (Z > 0.7 ? 1 : 0);
    dz -= 0.06 * Math.exp(-(((Math.abs(X) - 0.36) / 0.16) ** 2) - (((Y - 0.02) / 0.12) ** 2)) * (Z > 0 ? 1 : 0);
    dz += 0.04 * Math.exp(-(((Y + 0.68) / 0.1) ** 2) - ((X / 0.25) ** 2)) * (Z > 0 ? 1 : 0);
    const cheek = 0.04 * Math.exp(-(((Math.abs(X) - 0.6) / 0.2) ** 2) - (((Y + 0.15) / 0.2) ** 2));
    hp.setXYZ(q, X * hx * (1 + cheek), Y * hy, (Z + dz) * hz);
  }
  const fc = faceCell(spec.tone, spec.face);
  bd.geo(headGeo, new THREE.Matrix4().makeTranslation(...hc), lin('#ffffff'), [[B.head, 1]], fc, (lp, q) => cellUV(fc, huv[q][0], huv[q][1]));
  // ears
  for (const s of [1, -1]) {
    const ear = new THREE.SphereGeometry(1, 8, 6);
    const m = new THREE.Matrix4().makeTranslation(hc[0] + s * hx * 0.96, hc[1] - hy * 0.05, hc[2] - hz * 0.1).multiply(new THREE.Matrix4().makeRotationY(s * 0.35)).multiply(new THREE.Matrix4().makeScale(0.012 * hs, 0.03 * hs, 0.02 * hs));
    bd.geo(ear, m, skin.clone().multiplyScalar(0.95), [[B.head, 1]]);
  }

  // ---- hair
  const hairCol = lin(HAIR[spec.hairColor] || spec.hairColor);
  const hairUV = (lp) => cellUV(CELL.hair, 0.5 + Math.atan2(lp.x, lp.z) / (Math.PI * 2), clamp((lp.y + 1) / 2, 0, 1));
  const capHair = (scale, hairline, bump = 0, flat = 1) => {
    const g = new THREE.SphereGeometry(1, 22, 16);
    g.rotateY(-Math.PI / 2);
    const p = g.attributes.position;
    for (let q = 0; q < p.count; q++) {
      const x = p.getX(q), y = p.getY(q), z = p.getZ(q);
      const phi = Math.atan2(x, z);
      const front = Math.cos(phi); // 1 at the forehead, -1 at the back
      const line = hairline(front, Math.abs(Math.sin(phi)));
      const t = clamp((y - line) / 0.1, 0, 1);
      let sc = lerp(0.55, scale + bump * Math.sin(x * 13) * Math.cos(z * 11 + y * 7), t);
      let Y = y;
      if (Y < 0) Y *= 1;
      p.setXYZ(q, x * hx * sc * flat, Y * hy * sc, z * hz * sc);
    }
    g.computeVertexNormals();
    bd.geo(g, new THREE.Matrix4().makeTranslation(hc[0], hc[1], hc[2]), (lp, q) => hairCol.clone().multiplyScalar(0.85 + ((q * 7919) % 100) / 100 * 0.3), [[B.head, 1]], CELL.hair);
  };
  const std = (frontY, sideY, backY) => (front, side) => (front > 0 ? lerp(sideY, frontY, front) : lerp(sideY, backY, -front)) - side * 0.0;
  const hairStyle = spec.cap || spec.sunhat ? (spec.hair === 'long' || spec.hair === 'curlylong' || spec.hair === 'ponytail' ? spec.hair : 'buzz') : spec.hair;
  if (hairStyle === 'short') capHair(1.07, std(0.42, 0.02, -0.38));
  else if (hairStyle === 'buzz') capHair(1.025, std(0.5, 0.08, -0.32));
  else if (hairStyle === 'side') capHair(1.1, std(0.36, -0.02, -0.4), 0.01);
  else if (hairStyle === 'curly') capHair(1.13, std(0.4, 0.0, -0.35), 0.035);
  else if (hairStyle === 'afro') capHair(1.35, std(0.38, -0.05, -0.32), 0.05);
  else if (hairStyle === 'balding') capHair(1.04, (front, side) => (front > -0.2 ? 0.9 : lerp(-0.1, -0.35, -front)) + (side > 0.8 ? -0.6 : 0));
  else if (hairStyle === 'bob' || hairStyle === 'short') capHair(1.1, std(0.32, -0.42, -0.6), 0);
  else if (hairStyle !== 'bald') capHair(1.08, std(0.38, -0.1, -0.5), 0.004);
  if (hairStyle === 'long' || hairStyle === 'curlylong') {
    // long hair falling behind the shoulders
    const len = r.range(0.22, 0.34) * hs;
    const g = new THREE.CylinderGeometry(hx * 1.05, hx * 1.25, len, 18, 4, true, Math.PI * 0.4, Math.PI * 1.2); // open at the face
    const p = g.attributes.position;
    for (let q = 0; q < p.count; q++) {
      const y = p.getY(q);
      const t = 0.5 - y / len; // 0 top, 1 bottom
      p.setXYZ(q, p.getX(q) * (1 + (hairStyle === 'curlylong' ? Math.sin(q) * 0.06 : 0)), y, p.getZ(q) * (hz / hx) * (1 + t * 0.15) - t * 0.02);
    }
    g.computeVertexNormals();
    const m = new THREE.Matrix4().makeTranslation(hc[0], hc[1] - len / 2 + hy * 0.1, hc[2] - 0.012);
    bd.geo(g, m, hairCol, (lp) => (lp.y < -len * 0.2 ? [[B.head, 0.55], [B.neck, 0.45]] : [[B.head, 1]]), CELL.hair);
  } else if (hairStyle === 'ponytail') {
    const g = new THREE.SphereGeometry(1, 10, 8);
    const m = new THREE.Matrix4().makeTranslation(hc[0], hc[1] - hy * 0.15, hc[2] - hz * 1.15).multiply(new THREE.Matrix4().makeRotationX(0.35)).multiply(new THREE.Matrix4().makeScale(0.03 * hs, 0.11 * hs, 0.03 * hs));
    bd.geo(g, m, hairCol, [[B.head, 1]], CELL.hair, hairUV);
  } else if (hairStyle === 'bun') {
    const g = new THREE.SphereGeometry(1, 10, 8);
    const m = new THREE.Matrix4().makeTranslation(hc[0], hc[1] + hy * 0.55, hc[2] - hz * 0.75).multiply(new THREE.Matrix4().makeScale(0.045 * hs, 0.04 * hs, 0.045 * hs));
    bd.geo(g, m, hairCol, [[B.head, 1]], CELL.hair, hairUV);
  }
  // ---- cap or sun hat
  if (spec.cap) {
    const c = lin(spec.cap);
    const g = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const m = new THREE.Matrix4().makeTranslation(hc[0], hc[1] + hy * 0.16, hc[2] - 0.004).multiply(new THREE.Matrix4().makeScale(hx * 1.12, hy * 0.82, hz * 1.1));
    bd.geo(g, m, c, [[B.head, 1]], CELL.knit);
    const brim = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false, -Math.PI * 0.5, Math.PI);
    const bm = new THREE.Matrix4().makeTranslation(hc[0], hc[1] + hy * 0.2, hc[2] + (spec.capBack ? -hz * 0.9 : hz * 0.9)).multiply(new THREE.Matrix4().makeRotationY(spec.capBack ? Math.PI : 0)).multiply(new THREE.Matrix4().makeRotationX(0.12)).multiply(new THREE.Matrix4().makeScale(hx * 0.95, 0.008, 0.075 * hs));
    bd.geo(brim, bm, c.clone().multiplyScalar(0.85), [[B.head, 1]], CELL.knit);
  }
  if (spec.sunhat) {
    const c = lin(spec.sunhat);
    const crown = new THREE.CylinderGeometry(hx * 0.95, hx * 1.1, hy * 0.6, 16, 1, false);
    bd.geo(crown, new THREE.Matrix4().makeTranslation(hc[0], hc[1] + hy * 0.62, hc[2] - 0.005).multiply(new THREE.Matrix4().makeScale(1, 1, hz / hx)), c, [[B.head, 1]], CELL.knit);
    const brim = new THREE.CylinderGeometry(0.21 * hs, 0.23 * hs, 0.01, 24);
    bd.geo(brim, new THREE.Matrix4().makeTranslation(hc[0], hc[1] + hy * 0.35, hc[2]), c.clone().multiplyScalar(0.95), [[B.head, 1]], CELL.knit);
  }
  if (spec.sunglasses) {
    const dark = lin('#0d0f12');
    for (const s of [1, -1]) {
      const g = new THREE.SphereGeometry(1, 10, 6);
      const m = new THREE.Matrix4().makeTranslation(hc[0] + s * 0.032 * hs, hc[1] + 0.004 * hs, hc[2] + hz * 0.93).multiply(new THREE.Matrix4().makeScale(0.024 * hs, 0.016 * hs, 0.006));
      bd.geo(g, m, dark, [[B.head, 1]], CELL.knit);
    }
    const bar = new THREE.BoxGeometry(hx * 2.05, 0.006, 0.006);
    bd.geo(bar, new THREE.Matrix4().makeTranslation(hc[0], hc[1] + 0.016 * hs, hc[2] + hz * 0.86), dark, [[B.head, 1]], CELL.knit);
  }
  addBags(bd, spec, { Bh, k, wS, shX });

  return finishHuman(bd, spec, J, { H, Bh, headH, l1: legT - kneeY, l2: kneeY - ankY, legT, ankY, hipX, hipsY: J[B.hips][1], al1: l1, al2: l2, eyeY: hc[1] + 0.005, headTop: H });
}

// skirt or dress hanging from the waist, bending with the thighs
function addSkirt(bd, spec, { Bh, legT, ankY, wS, male, girth }) {
  const top = spec.top, bot = spec.bottom;
  const UPV = [0, 1, 0], SIDE = [1, 0, 0], FRONT = [0, 0, 1];
  const skirtLen = top.kind === 'dress' ? top.skirt : bot.kind === 'skirt' ? bot.skirt : spec.sarong ? 0.5 : 0;
  if (skirtLen > 0) {
    const sc = top.kind === 'dress' ? top : bot;
    const color = spec.sarong && top.kind !== 'dress' && bot.kind !== 'skirt' ? lin(spec.sarong) : lin(sc.color);
    const cell = sc.cell || CELL.knit;
    const y0 = (top.kind === 'dress' ? 0.68 : 0.7) * Bh;
    const y1 = legT - skirtLen * (legT - ankY) * 1.0;
    const rows = 6;
    const rings = [];
    for (let q = 0; q <= rows; q++) {
      const t = q / rows;
      const y = lerp(y0, y1, t);
      const flare = lerp(1.0, 1.35 + skirtLen * 0.3, Math.pow(t, 0.8));
      if (girth) {
        // around the real body: as wide as the hips below the waistband, then flaring out
        const gw = girth(Math.min(y, y0 - 0.02), Math.max(y1, y0 - 0.25));
        const g0 = girth(y0 - 0.015, y0 + 0.015);
        const at = Math.min(1, t * 4);
        const rx = lerp(g0.rx + 0.006, gw.rx + 0.012, at) * lerp(1, flare, t), rzF = lerp(g0.zf + 0.006, gw.zf + 0.012, at) * lerp(1, flare, t), rzB = lerp(g0.zb + 0.006, gw.zb + 0.012, at) * lerp(1, flare, t);
        rings.push({ c: [0, y, gw.cz], ax: UPV, side: SIDE, front: FRONT, rx, rzF, rzB, w: null, t, color, cell, u0: 0, uSpan: 1, v: 0.1 + t * 0.6 });
        continue;
      }
      const rx = (0.172 + (male ? 0 : 0.02)) * wS * flare, rz = 0.115 * wS * flare;
      rings.push({ c: [0, y, -0.01], ax: UPV, side: SIDE, front: FRONT, rx, rzF: rz, rzB: rz * 1.06, w: null, t, color, cell, u0: 0, uSpan: 1, v: 0.1 + t * 0.6 });
    }
    // per-vertex weights: the sides follow their thigh
    const seg = 16;
    let prev = -1;
    for (const R of rings) {
      const base = bd.count;
      for (let q = 0; q <= seg; q++) {
        const a = (q / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const x = R.c[0] + ca * R.rx, y = R.c[1], z = R.c[2] + sa * (sa > 0 ? R.rzF : R.rzB);
        const follow = R.t * 0.85;
        const left = ca > 0;
        const side = Math.min(1, Math.abs(ca) * 1.3 + 0.35);
        const w = [[B.hips, 1 - follow * side], [left ? B.thighL : B.thighR, follow * side]];
        const [u, vv] = cellUV(R.cell, q / seg, R.v);
        bd.v(x, y, z, u, vv, R.color, w);
      }
      bd.seams.push([base, seg]);
      if (prev >= 0) for (let q = 0; q < seg; q++) bd.i.push(prev + q, prev + q + 1, base + q, prev + q + 1, base + q + 1, base + q);
      // inside face, so the skirt is not see-through from below
      if (prev >= 0) for (let q = 0; q < seg; q++) bd.i.push(prev + q, base + q, prev + q + 1, prev + q + 1, base + q, base + q + 1);
      prev = base;
    }
  }

}

// backpack and shoulder bag
function addBags(bd, spec, { Bh, k, wS, shX, backZ, cz = 0 }) {
  if (spec.backpack) {
    const g = new THREE.BoxGeometry(0.28 * wS / k * k, 0.38 * k, 0.14 * k, 2, 2, 2);
    const p = g.attributes.position;
    for (let q = 0; q < p.count; q++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, q);
      const n = v.clone().normalize();
      v.lerp(n.multiplyScalar(v.length()), 0.3);
      p.setXYZ(q, v.x, v.y, v.z);
    }
    bd.geo(g, new THREE.Matrix4().makeTranslation(0, 0.82 * Bh, backZ !== undefined ? backZ - 0.065 * k : -0.1 * wS - 0.07), lin(spec.backpack), [[B.chest, 1]], CELL.knit);
  }
  if (spec.bag) {
    const g = new THREE.BoxGeometry(0.06, 0.2 * k, 0.26 * k);
    bd.geo(g, new THREE.Matrix4().makeTranslation(-shX - 0.06, 0.62 * Bh, cz), lin(spec.bag), [[B.hips, 0.4], [B.chest, 0.6]], CELL.knit);
    const strap = new THREE.BoxGeometry(0.02, 0.32 * k, 0.012);
    bd.geo(strap, new THREE.Matrix4().makeTranslation(-shX - 0.03, 0.78 * Bh, cz).multiply(new THREE.Matrix4().makeRotationZ(-0.1)), lin(spec.bag).multiplyScalar(0.7), [[B.chest, 1]], CELL.knit);
  }

}

// skeleton, skinned mesh and the parts the animation needs
function finishHuman(bd, spec, J, dims) {
  const geo = bd.build();
  const bones = BONES.map((n) => {
    const bone = new THREE.Bone();
    bone.name = n;
    return bone;
  });
  bones.forEach((bone, i) => {
    const p = PARENT[i];
    const pp = p >= 0 ? J[p] : [0, 0, 0];
    bone.position.set(J[i][0] - pp[0], J[i][1] - pp[1], J[i][2] - pp[2]);
    if (p >= 0) bones[p].add(bone);
  });
  const mesh = new THREE.SkinnedMesh(geo, humanMaterial);
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(bones);
  mesh.bind(skel);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  geo.computeBoundingSphere();
  geo.boundingSphere.radius += 0.4;

  const pose = new THREE.Group();
  pose.add(mesh);
  const root = new THREE.Group();
  root.add(pose);
  const rest = bones.map((b2) => b2.position.clone());
  return { root, pose, mesh, bones, rest, spec, dims };
}

// ---------------------------------------------------------------- people built from the sculpted body (body.js)
// long hair: a thick sheet that falls from the sides and back of the head and lies on the back
function addLongHair(bd, L, col, len, curly, r) {
  const hc = L.headC, [hx, hy, hz] = L.headR, ht = L.hairThick;
  const NC = 18, NR = 14;
  const th0 = Math.PI * 0.36;
  const grid = [];
  // the ends are a little uneven, but smoothly so; the sides are a bit shorter than the back
  const ph = r() * 6;
  const ends = Array.from({ length: NC + 1 }, (_, k) => 1 + 0.05 * Math.sin(k * 1.1 + ph) + 0.03 * Math.sin(k * 2.7 + ph * 2) - 0.12 * Math.pow(Math.abs(k / NC - 0.5) * 2, 3));
  // the sheet starts inside the hair on top of the head and never goes back into the head on its way down
  const y0 = hc[1] + hy * 0.5;
  const rx = new Array(NC + 1).fill(0), rz = new Array(NC + 1).fill(0);
  const headR = (y) => {
    const q = (y - hc[1]) / hy;
    return Math.abs(q) < 1 ? Math.sqrt(1 - q * q) : 0;
  };
  for (let j = 0; j <= NR; j++) {
    const t = j / NR, ts = t * t * (3 - 2 * t);
    const row = [];
    for (let k = 0; k <= NC; k++) {
      const th = Math.PI + (th0 + ((Math.PI * 2 - 2 * th0) * k) / NC - Math.PI) * (1 - 0.22 * ts);
      const y = y0 - (len + hy * 0.5) * t * ends[k];
      const hr = headR(y);
      rx[k] = Math.max(rx[k], 0.86 + (1.6 - 0.86) * ts, hr + (ht * 0.3) / hx);
      rz[k] = Math.max(rz[k], 0.86 + (1.05 - 0.86) * ts, hr + (ht * 0.3) / hz);
      let x = hc[0] + Math.sin(th) * hx * rx[k];
      let z = hc[2] - 0.004 + Math.cos(th) * hz * rz[k];
      if (curly) x += Math.sin(th * 7 + t * 11) * 0.007 * t;
      // never inside the body: lie on the back and behind the shoulders
      z = Math.min(z, L.backDepth(x, y) - 0.016 - 0.006 * t);
      row.push([x, y, z]);
    }
    grid.push(row);
  }
  // lean each row a little on the one above, so the sheet bends smoothly where it meets the back
  for (let j = 1; j <= NR; j++) for (let k = 0; k <= NC; k++) grid[j][k][2] = Math.min(grid[j][k][2], grid[j - 1][k][2] + 0.04);
  const base = bd.count;
  const w = (t) => (t < 0.25 ? [[B.head, 1]] : [[B.head, 1 - 0.75 * Math.min(1, (t - 0.25) / 0.5)], [B.chest, 0.75 * Math.min(1, (t - 0.25) / 0.5)]]);
  const inner = col.clone().multiplyScalar(0.6);
  // outer and inner surface: the inner one sits a little closer to the head
  for (const side of [0, 1]) for (let j = 0; j <= NR; j++) for (let k = 0; k <= NC; k++) {
    const [x, y, z] = grid[j][k];
    const t = j / NR;
    const d = side ? 0.009 - 0.005 * t : 0;
    const dx = x - hc[0], dz = z - hc[2];
    const l = Math.hypot(dx, dz) || 1;
    const [u, v] = cellUV(CELL.hair, k / NC, 1 - t * 0.98);
    bd.v(x - (dx / l) * d, y, z - (dz / l) * d, u, v, side ? inner : col, w(t));
  }
  const id = (side, j, k) => base + side * (NR + 1) * (NC + 1) + j * (NC + 1) + k;
  for (let j = 0; j < NR; j++) for (let k = 0; k < NC; k++) {
    const a = id(0, j, k), b2 = id(0, j, k + 1), c = id(0, j + 1, k), d = id(0, j + 1, k + 1);
    bd.i.push(a, c, b2, b2, c, d);
    const a1 = id(1, j, k), b1 = id(1, j, k + 1), c1 = id(1, j + 1, k), d1 = id(1, j + 1, k + 1);
    bd.i.push(a1, b1, c1, b1, d1, c1);
  }
  // close the bottom and the two side edges
  for (let k = 0; k < NC; k++) {
    const a = id(0, NR, k), b2 = id(0, NR, k + 1), c = id(1, NR, k), d = id(1, NR, k + 1);
    bd.i.push(a, b2, c, b2, d, c);
  }
  for (let j = 0; j < NR; j++) {
    for (const [k, flip] of [[0, false], [NC, true]]) {
      const a = id(0, j, k), b2 = id(0, j + 1, k), c = id(1, j, k), d = id(1, j + 1, k);
      if (flip) bd.i.push(a, b2, c, b2, d, c);
      else bd.i.push(a, c, b2, b2, c, d);
    }
  }
}

function createSculptedHuman(spec, S, r) {
  const { H, headH, Bh, k, shX, hipX, l1, l2, legT, kneeY, ankY, J } = S;
  const male = spec.male, b = spec.build;
  const wS = (0.88 + 0.3 * b) * k;
  const top = spec.top, bot = spec.bottom;
  // under a cap the cap itself is the shell over the head; long hair still hangs out below it
  const longHair = ['long', 'curlylong', 'ponytail'].includes(spec.hair) ? spec.hair : null;
  const hairStyle = spec.cap ? 'cap' : spec.sunhat ? longHair || 'buzz' : spec.hair;
  const skin = lin(SKIN[spec.tone]);
  const hairCol = lin(HAIR[spec.hairColor] || spec.hairColor);
  const botPad = bot.kind === 'pants' ? (bot.cell === CELL.denim ? 0.006 : 0.009) : bot.kind === 'shorts' ? 0.006 : 0.002;
  const topPad = top.loose ? 0.011 : top.kind === 'bikini' || top.kind === 'swimsuit' ? 0.002 : top.kind === 'long' ? 0.006 : 0.005;
  const layers = [
    { color: skin, cell: CELL.skin, pad: 0 },
    { color: lin(bot.color), cell: bot.cell, pad: botPad },
    { color: lin(top.color), cell: top.cell, pad: topPad },
    { color: lin(spec.shoes.color), cell: CELL.knit, pad: 0.007 },
    { color: lin(spec.shoes.sole), cell: CELL.knit, pad: 0.0075 },
    spec.cap ? { color: lin(spec.cap), cell: CELL.knit, pad: 0 } : { color: hairCol, cell: CELL.hair, pad: 0 },
  ];
  const body = buildBody({ ...spec, hairStyle }, S, { layers, faceCell: faceCell(spec.tone, spec.face), faceTint: lin('#ffffff'), cellUV, headCU }, r);
  const bd = new Builder();
  bd.raw(body);
  const L = body.land;
  const hc = L.headC, [hx, hy, hz] = L.headR, hs = L.hs, ht = L.hairThick;

  // ---- hair that does not lie on the head
  const hairUV = (lp) => cellUV(CELL.hair, 0.5 + Math.atan2(lp.x, lp.z) / (Math.PI * 2), clamp((lp.y + 1) / 2, 0, 1));
  const hang = spec.cap ? longHair : hairStyle;
  if (hang === 'long' || hang === 'curlylong') {
    addLongHair(bd, L, hairCol, r.range(0.2, 0.36) * hs, hang === 'curlylong', r);
  } else if (hang === 'ponytail') {
    const g = new THREE.SphereGeometry(1, 10, 8);
    const m = new THREE.Matrix4().makeTranslation(hc[0], hc[1] - hy * 0.2, hc[2] - hz - 0.022 * hs).multiply(new THREE.Matrix4().makeRotationX(0.35)).multiply(new THREE.Matrix4().makeScale(0.03 * hs, 0.11 * hs, 0.03 * hs));
    bd.geo(g, m, hairCol, [[B.head, 1]], CELL.hair, hairUV);
  } else if (hang === 'bun') {
    const g = new THREE.SphereGeometry(1, 10, 8);
    const m = new THREE.Matrix4().makeTranslation(hc[0], hc[1] + hy * 0.62, hc[2] - hz * 0.72).multiply(new THREE.Matrix4().makeScale(0.045 * hs, 0.04 * hs, 0.045 * hs));
    bd.geo(g, m, hairCol, [[B.head, 1]], CELL.hair, hairUV);
  }
  // ---- cap or sun hat
  if (spec.cap) {
    const c = lin(spec.cap);
    const brim = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false, -Math.PI * 0.5, Math.PI);
    const bm = new THREE.Matrix4().makeTranslation(hc[0], hc[1] + hy * (spec.capBack ? 0.12 : 0.33), hc[2] + (spec.capBack ? -hz * 0.9 : hz * 0.8)).multiply(new THREE.Matrix4().makeRotationY(spec.capBack ? Math.PI : 0)).multiply(new THREE.Matrix4().makeRotationX(0.12)).multiply(new THREE.Matrix4().makeScale(hx * 0.98, 0.008, 0.075 * hs));
    bd.geo(brim, bm, c.clone().multiplyScalar(0.85), [[B.head, 1]], CELL.knit);
  }
  if (spec.sunhat) {
    const c = lin(spec.sunhat);
    const crown = new THREE.CylinderGeometry(hx * 1.02 + ht, hx * 1.16 + ht, hy * 0.86, 18, 1, false);
    bd.geo(crown, new THREE.Matrix4().makeTranslation(hc[0], hc[1] + hy * 0.75, hc[2] - 0.01 * hs).multiply(new THREE.Matrix4().makeScale(1, 1, (hz * 1.02) / hx)), c, [[B.head, 1]], CELL.knit);
    const brim = new THREE.CylinderGeometry(0.2 * hs, 0.22 * hs, 0.008, 28);
    bd.geo(brim, new THREE.Matrix4().makeTranslation(hc[0], hc[1] + hy * 0.33, hc[2] - 0.01 * hs), c.clone().multiplyScalar(0.95), [[B.head, 1]], CELL.knit);
  }
  if (spec.sunglasses) {
    const dark = lin('#0d0f12');
    for (const e of [L.eyeL, L.eyeR]) {
      const g = new THREE.SphereGeometry(1, 10, 6);
      const m = new THREE.Matrix4().makeTranslation(e[0], e[1] + 0.002 * hs, e[2] + 0.011 * hs).multiply(new THREE.Matrix4().makeScale(0.023 * hs, 0.016 * hs, 0.005));
      bd.geo(g, m, dark, [[B.head, 1]], CELL.knit);
    }
    const bar = new THREE.BoxGeometry(Math.abs(L.eyeL[0] - L.eyeR[0]) + 0.05 * hs, 0.005, 0.005);
    bd.geo(bar, new THREE.Matrix4().makeTranslation((L.eyeL[0] + L.eyeR[0]) / 2, L.eyeL[1] + 0.013 * hs, L.eyeL[2] + 0.01 * hs), dark, [[B.head, 1]], CELL.knit);
    for (const e of [L.eyeL, L.eyeR]) {
      const s = Math.sign(e[0]);
      const arm = new THREE.BoxGeometry(0.004, 0.004, hz * 0.95);
      bd.geo(arm, new THREE.Matrix4().makeTranslation(e[0] + s * 0.03 * hs, e[1] + 0.012 * hs, e[2] - hz * 0.45), dark, [[B.head, 1]], CELL.knit);
    }
  }
  // ---- shoes: a smooth toe box over the sculpted toes
  if (!spec.shoes.flip) {
    const upper = lin(spec.shoes.color), sole = lin(spec.shoes.sole);
    for (const f of L.feet) {
      const g = new THREE.SphereGeometry(1, 16, 10);
      const p = g.attributes.position;
      const hw = (f.x1 - f.x0) / 2 + 0.0055, hh = f.yt + 0.0075, rz = f.z1 - f.zb + 0.009;
      for (let q = 0; q < p.count; q++) {
        let x = p.getX(q), y = p.getY(q), z = p.getZ(q);
        // a fuller, boxier shape than a ball, flat underneath
        const sp = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
        x = sp(x, 0.7);
        z = sp(z, 0.8);
        y = y < 0 ? y * 0.02 : Math.pow(y, 0.75) * (1 - 0.12 * Math.max(0, z));
        p.setXYZ(q, x * hw, y * hh, z * rz);
      }
      const m = new THREE.Matrix4().makeTranslation((f.x0 + f.x1) / 2, -0.0015, f.zb);
      bd.geo(g, m, (lp) => (lp.y < 0.016 ? sole : upper), [[f.ft, 1]], CELL.knit);
    }
  }
  addSkirt(bd, spec, { Bh, legT, ankY, wS, male, girth: L.girth });
  addBags(bd, spec, { Bh, k, wS, shX, backZ: L.backZ, cz: J[B.hips][2] });
  return finishHuman(bd, spec, J, { H, Bh, headH, l1: legT - kneeY, l2: kneeY - ankY, legT, ankY, hipX, hipsY: J[B.hips][1], al1: l1, al2: l2, eyeY: L.eyeL[1], headTop: H });
}
