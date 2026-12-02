// People built from smooth shapes (capsules and spheres) with painted faces, and hand-made
// animations (walk, run, sneak, sit, write on the board, drink coffee … and lots of ways to get scared).
import * as THREE from '../lib/three.min.js';
import { blobTexture } from './textures.js';

const matCache = new Map();
// kind: skin | cloth | hair | shoe | shiny
function mat(color, kind) {
  const key = color + ':' + (kind || 'cloth');
  if (!matCache.has(key)) {
    const r = { skin: 0.5, cloth: 0.88, hair: 0.62, shoe: 0.4, shiny: 0.25 }[kind || 'cloth'];
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: r, metalness: kind === 'shiny' ? 0.6 : 0, envMapIntensity: 0.55 }));
  }
  return matCache.get(key);
}
export function characterMaterials() {
  return [...matCache.values()];
}

const geoCache = new Map();
function capsuleGeo(r, len) {
  const key = 'c' + r.toFixed(3) + ':' + len.toFixed(3);
  if (!geoCache.has(key)) geoCache.set(key, new THREE.CapsuleGeometry(r, Math.max(0.001, len), 4, 10));
  return geoCache.get(key);
}
const sphereGeo = new THREE.SphereGeometry(0.5, 16, 12);
const lowSphere = new THREE.SphereGeometry(0.5, 10, 8);

function add(parent, geo, material, x, y, z, sx, sy, sz) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x || 0, y || 0, z || 0);
  if (sx) m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}
// a limb hanging down from its joint
function limb(parent, r, len, material, x, z) {
  return add(parent, capsuleGeo(r, len - 2 * r), material, x || 0, -len / 2, z || 0);
}
function ball(parent, material, sx, sy, sz, x, y, z, low) {
  return add(parent, low ? lowSphere : sphereGeo, material, x, y, z, sx, sy, sz);
}

// part of a sphere (for hair, caps and the face)
function sphereSegment(r, phiStart, phiLength, thetaStart, thetaLength, segs) {
  return new THREE.SphereGeometry(r, segs || 20, Math.max(4, Math.round((segs || 20) * 0.6)), phiStart, phiLength, thetaStart, thetaLength);
}

const FRONT = (3 * Math.PI) / 2; // phi that points to -z (where the face is)

// spec: { height, width, skin, hair, hairStyle, top, bottom, shoes, skirt, glasses, mustache, beard, tie, cap, belly, hold, whistle, backpack, lipstick, eye, sleeve }
export function makeCharacter(spec) {
  const H = spec.height || 1.75;
  const W = spec.width || 1;
  const k = H / 1.75;
  const legLen = H * 0.47;
  const torsoLen = H * 0.3;
  const headS = H * 0.148; // head height
  const skin = mat(spec.skin, 'skin');
  const top = mat(spec.top);
  const bottom = mat(spec.bottom);
  const hair = mat(spec.hair, 'hair');
  const shoes = mat(spec.shoes, 'shoe');
  const sleeve = mat(spec.sleeve || spec.top);

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hips = new THREE.Group();
  hips.position.y = legLen;
  body.add(hips);

  // torso: chest + waist, a bit wider at the shoulders
  const torso = new THREE.Group();
  hips.add(torso);
  const cw = 0.2 * W * k; // half width of the chest
  const cd = 0.12 * W * k;
  add(torso, capsuleGeo(0.5, 0.6), top, 0, torsoLen * 0.66, 0, cw * 2, torsoLen * 0.42, cd * 2);
  add(torso, capsuleGeo(0.5, 0.5), top, 0, torsoLen * 0.25, 0, cw * 1.7, torsoLen * 0.38, cd * 1.9);
  // pelvis
  ball(hips, bottom, cw * 1.85, 0.2 * k, cd * 2.1, 0, -0.02 * k, 0);
  if (spec.belly) ball(torso, top, cw * 1.9, torsoLen * 0.55, cd * 2.6, 0, torsoLen * 0.33, -cd * 0.45);
  const front = -cd * (spec.belly ? 1.35 : 1.0);
  if (spec.shirt) add(torso, new THREE.BoxGeometry(1, 1, 1), mat(spec.shirt), 0, torsoLen * 0.78, front * 0.92, cw * 0.55, torsoLen * 0.32, 0.02);
  if (spec.tie) add(torso, new THREE.BoxGeometry(1, 1, 1), mat(spec.tie, 'shiny'), 0, torsoLen * 0.62, front * 0.95 - 0.012, 0.045 * k, torsoLen * 0.5, 0.012);
  if (spec.stripes) {
    for (const sx of [-1, 1]) add(torso, new THREE.BoxGeometry(1, 1, 1), mat(spec.stripes), sx * cw * 0.98, torsoLen * 0.5, 0, 0.018, torsoLen * 0.8, cd * 1.6);
  }
  if (spec.cardigan) {
    for (const sx of [-1, 1]) add(torso, new THREE.BoxGeometry(1, 1, 1), mat(spec.cardigan), sx * cw * 0.62, torsoLen * 0.52, front * 0.86, cw * 0.62, torsoLen * 0.88, 0.03);
  }
  if (spec.whistle) {
    add(torso, new THREE.BoxGeometry(1, 1, 1), mat('#dfe6e9'), -0.04, torsoLen * 0.8, front - 0.01, 0.008, torsoLen * 0.38, 0.008);
    add(torso, new THREE.CylinderGeometry(0.018, 0.018, 0.05, 8), mat('#c0c6ca', 'shiny'), -0.04, torsoLen * 0.6, front - 0.02).rotation.z = Math.PI / 2;
  }
  if (spec.backpack) {
    add(torso, capsuleGeo(0.5, 0.4), mat(spec.backpack), 0, torsoLen * 0.52, cd + 0.07 * k, cw * 1.5, torsoLen * 0.45, 0.16 * k);
    for (const sx of [-1, 1]) add(torso, new THREE.BoxGeometry(1, 1, 1), mat('#1e8449'), sx * cw * 0.55, torsoLen * 0.7, front * 0.98, 0.03, torsoLen * 0.6, 0.015);
  }
  if (spec.skirt) {
    const sk = new THREE.Mesh(new THREE.CylinderGeometry(cw * 0.95, cw * 1.35, legLen * 0.5, 16, 1, true), mat(spec.skirt));
    sk.position.y = -legLen * 0.2;
    hips.add(sk);
  }

  // neck and head
  const neck = new THREE.Group();
  neck.position.y = torsoLen;
  torso.add(neck);
  add(neck, new THREE.CylinderGeometry(0.045 * k, 0.05 * k, 0.1 * k, 10), skin, 0, 0.03 * k, 0);
  if (spec.shirt) add(neck, new THREE.CylinderGeometry(0.058 * k, 0.062 * k, 0.04 * k, 10, 1, true), mat(spec.shirt), 0, 0.0, 0);
  const head = new THREE.Group();
  head.position.y = 0.025 * k;
  neck.add(head);
  const hr = headS * 0.5; // head radius
  const hcy = hr * 1.05; // head centre height
  ball(head, skin, hr * 1.9, hr * 2.2, hr * 2.05, 0, hcy, 0);
  ball(head, skin, hr * 0.28, hr * 0.42, hr * 0.2, -hr * 0.95, hcy, 0.02, true); // ears
  ball(head, skin, hr * 0.28, hr * 0.42, hr * 0.2, hr * 0.95, hcy, 0.02, true);
  ball(head, skin, hr * 0.26, hr * 0.38, hr * 0.32, 0, hcy - hr * 0.05, -hr * 1.0, true); // nose
  // painted face on a slightly bigger part of a sphere in front of the head
  const ft = faceTexture({ mustache: spec.mustache, brow: spec.brow || spec.hair, lipstick: spec.lipstick, eye: spec.eye, skin: spec.skin });
  const faceMat = new THREE.MeshStandardMaterial({ map: ft, transparent: true, alphaTest: 0.04, roughness: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, envMapIntensity: 0.4 });
  const faceGeo = sphereSegment(1, FRONT - 0.95, 1.9, Math.PI * 0.28, Math.PI * 0.5, 22);
  remapUV(faceGeo);
  const face = new THREE.Mesh(faceGeo, faceMat);
  face.scale.set(hr * 0.965, hr * 1.115, hr * 1.04);
  face.position.y = hcy;
  head.add(face);
  // hair
  const hairParts = [];
  const hp = (m) => {
    hairParts.push(m);
    return m;
  };
  const cap = (thetaLen, scale) => {
    const m = new THREE.Mesh(sphereSegment(1, 0, Math.PI * 2, 0, thetaLen, 22), hair);
    m.scale.set(hr * 1.0 * scale, hr * 1.13 * scale, hr * 1.07 * scale);
    m.position.y = hcy;
    head.add(m);
    return hp(m);
  };
  const backHair = (t0, tLen, scale) => {
    const m = new THREE.Mesh(sphereSegment(1, FRONT + 0.95, Math.PI * 2 - 1.9, t0, tLen, 22), hair);
    m.scale.set(hr * 1.0 * scale, hr * 1.13 * scale, hr * 1.07 * scale);
    m.position.y = hcy;
    head.add(m);
    return hp(m);
  };
  if (spec.hairStyle === 'bun') {
    cap(Math.PI * 0.32, 1.04);
    backHair(Math.PI * 0.3, Math.PI * 0.32, 1.04);
    hp(ball(head, hair, hr * 0.9, hr * 0.8, hr * 0.85, 0, hcy + hr * 0.75, hr * 0.75));
  } else if (spec.hairStyle === 'curly') {
    cap(Math.PI * 0.35, 1.1);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      if (Math.sin(a) < -0.55) continue; // keep the face free
      hp(ball(head, hair, hr * 0.62, hr * 0.62, hr * 0.62, Math.cos(a) * hr * 0.95, hcy + hr * 0.35 + (i % 2) * hr * 0.15, Math.sin(a) * hr * 0.9, true));
    }
    backHair(Math.PI * 0.3, Math.PI * 0.42, 1.12);
  } else if (spec.hairStyle === 'bald') {
    backHair(Math.PI * 0.38, Math.PI * 0.24, 1.035);
  } else if (spec.hairStyle === 'side') {
    cap(Math.PI * 0.3, 1.045);
    backHair(Math.PI * 0.28, Math.PI * 0.3, 1.045);
    hp(ball(head, hair, hr * 0.9, hr * 0.32, hr * 1.0, -hr * 0.35, hcy + hr * 0.95, -hr * 0.1, true));
  } else {
    cap(Math.PI * 0.3, 1.04);
    backHair(Math.PI * 0.28, Math.PI * 0.27, 1.04);
  }
  if (spec.cap) {
    const cm = mat(spec.cap);
    const dome = new THREE.Mesh(sphereSegment(1, 0, Math.PI * 2, 0, Math.PI * 0.4, 20), cm);
    dome.scale.set(hr * 1.1, hr * 1.18, hr * 1.12);
    dome.position.y = hcy + hr * 0.05;
    head.add(dome);
    const brim = add(head, new THREE.CylinderGeometry(hr * 0.85, hr * 0.85, 0.012, 16, 1, false, 0, Math.PI), cm, 0, hcy + hr * 0.38, spec.capBack ? hr * 0.95 : -hr * 0.95);
    brim.rotation.y = spec.capBack ? 0 : Math.PI;
    brim.scale.set(1, 1, 0.75);
  }
  if (spec.glasses) {
    const gm = mat(spec.glasses, 'shiny');
    const ring = new THREE.TorusGeometry(hr * 0.26, hr * 0.035, 6, 18);
    for (const sx of [-1, 1]) add(head, ring, gm, sx * hr * 0.34, hcy + hr * 0.12, -hr * 1.02);
    add(head, new THREE.BoxGeometry(hr * 0.2, hr * 0.04, hr * 0.04), gm, 0, hcy + hr * 0.15, -hr * 1.02);
  }
  if (spec.beard) {
    const bm = new THREE.Mesh(sphereSegment(1, FRONT - 1.1, 2.2, Math.PI * 0.6, Math.PI * 0.32, 18), hair);
    bm.scale.set(hr * 1.02, hr * 1.16, hr * 1.1);
    bm.position.y = hcy;
    head.add(bm);
  }

  // arms
  const armLen = H * 0.36;
  const arms = [];
  for (const sx of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * (cw + 0.03 * k), torsoLen * 0.9, 0);
    torso.add(shoulder);
    ball(shoulder, sleeve, 0.125 * k, 0.125 * k, 0.125 * k, 0, 0, 0, true);
    limb(shoulder, 0.056 * k, armLen * 0.5, sleeve);
    const elbow = new THREE.Group();
    elbow.position.y = -armLen * 0.48;
    shoulder.add(elbow);
    limb(elbow, 0.048 * k, armLen * 0.44, spec.shortSleeve ? skin : sleeve);
    const hand = new THREE.Group();
    hand.position.y = -armLen * 0.44;
    elbow.add(hand);
    ball(hand, skin, 0.085 * k, 0.11 * k, 0.05 * k, 0, -0.035 * k, 0, true);
    arms.push({ shoulder, elbow, hand });
  }
  // legs
  const legs = [];
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(sx * cw * 0.5, 0, 0);
    hips.add(hip);
    limb(hip, 0.078 * k * W, legLen * 0.52, spec.skirt ? skin : bottom);
    const knee = new THREE.Group();
    knee.position.y = -legLen * 0.5;
    hip.add(knee);
    limb(knee, 0.06 * k, legLen * 0.46, spec.skirt ? skin : bottom);
    const shoe = add(knee, capsuleGeo(0.045 * k, 0.12 * k), shoes, 0, -legLen * 0.46, -0.05 * k);
    shoe.rotation.x = Math.PI / 2;
    shoe.scale.set(1.1, 1, 0.75);
    legs.push({ hip, knee });
  }
  // something in the hand
  let held = null;
  if (spec.hold) {
    held = new THREE.Group();
    arms[1].hand.add(held);
    const bx = (w, h, d, c, x, y, z, kind) => add(held, new THREE.BoxGeometry(w, h, d), mat(c, kind), x, y, z);
    if (spec.hold === 'clipboard') {
      bx(0.24, 0.32, 0.015, '#8d6e63', 0, -0.12, -0.05);
      bx(0.2, 0.25, 0.005, '#ffffff', 0, -0.14, -0.06);
      bx(0.06, 0.03, 0.02, '#b0b6bb', 0, 0.03, -0.055, 'shiny');
    } else if (spec.hold === 'mug') {
      add(held, new THREE.CylinderGeometry(0.04, 0.036, 0.1, 14), mat('#f4f1ea', 'shiny'), 0, -0.07, -0.05);
      add(held, new THREE.CylinderGeometry(0.034, 0.034, 0.005, 14), mat('#4e342e'), 0, -0.022, -0.05);
    } else if (spec.hold === 'book') {
      bx(0.17, 0.24, 0.04, '#b03a2e', 0, -0.11, -0.05);
      bx(0.16, 0.23, 0.035, '#f5f0e6', 0.006, -0.11, -0.05);
    } else if (spec.hold === 'phone') {
      bx(0.07, 0.14, 0.01, '#1c1c1e', 0, -0.06, -0.045, 'shiny');
    }
  }
  // the ghost costume: a white sheet with eye holes over everything
  if (spec.ghost) {
    const sheetMat = new THREE.MeshStandardMaterial({ color: 0xf7f7f2, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.5 });
    const sheet = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * k, 0.38 * k, H * 0.72, 20, 1, true), sheetMat);
    sheet.position.y = H * 0.5;
    body.add(sheet);
    const dome = new THREE.Mesh(sphereSegment(1, 0, Math.PI * 2, 0, Math.PI * 0.5, 20), sheetMat);
    dome.scale.set(0.2 * k, 0.24 * k, 0.2 * k);
    dome.position.y = H * 0.86;
    body.add(dome);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(sphereGeo, eyeMat);
      e.scale.set(0.05 * k, 0.075 * k, 0.02);
      e.position.set(sx * 0.07 * k, H * 0.9, -0.19 * k);
      body.add(e);
    }
    for (const p of [...hairParts, face]) p.visible = false;
  }
  // soft shadow on the floor
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(0.95 * W * k, 0.95 * W * k, 1);
  shadow.position.y = 0.015;
  shadow.renderOrder = 1;
  root.add(shadow);

  // fewer draw calls: merge the pieces of each body part that share a material
  const keep = new Set([face, shadow]);
  let mergedHair = null;
  root.traverse((g) => {
    if (!g.isGroup && g !== root) return;
    const buckets = new Map();
    for (const c of g.children) {
      if (!c.isMesh || keep.has(c)) continue;
      const key = c.material.uuid + (hairParts.includes(c) ? ':hair' : '');
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(c);
    }
    for (const [key, list] of buckets) {
      if (list.length < 2 && !key.endsWith(':hair')) continue;
      const merged = new THREE.Mesh(mergeMeshes(list), list[0].material);
      for (const c of list) g.remove(c);
      g.add(merged);
      if (key.endsWith(':hair')) mergedHair = merged;
    }
  });
  if (mergedHair) {
    hairParts.length = 0;
    hairParts.push(mergedHair);
  } else hairParts.length = 0;

  return {
    root, body, hips, torso, neck, head, arms, legs, face, faceMat, held, hairParts, shadow,
    H, legLen, torsoLen, headS: headS * 1.3,
    phase: Math.random() * 10,
    mood: 0,
    setMood(m) {
      if (this.mood === m) return;
      this.mood = m;
      ft.offset.x = m / 5;
    },
  };
}

function mergeMeshes(list) {
  let count = 0;
  const parts = list.map((m) => {
    m.updateMatrix();
    const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
    count += g.attributes.position.count;
    return g;
  });
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.computeBoundingSphere();
  return out;
}

function remapUV(geo) {
  const uv = geo.attributes.uv;
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    u0 = Math.min(u0, uv.getX(i));
    u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i));
    v1 = Math.max(v1, uv.getY(i));
  }
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - u0) / (u1 - u0), (uv.getY(i) - v0) / (v1 - v0));
  uv.needsUpdate = true;
}

const shadowMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.9 });

// ---------------------------------------------------------------------------- faces
// 5 moods side by side: 0 calm, 1 scared, 2 angry, 3 suspicious, 4 happy
function faceTexture(o) {
  const c = document.createElement('canvas');
  c.width = 256 * 5;
  c.height = 256;
  const g = c.getContext('2d');
  for (let m = 0; m < 5; m++) drawFace(g, m * 256, o, m);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(1 / 5, 1);
  t.anisotropy = 4;
  return t;
}

function drawFace(g, ox, o, mood) {
  // the canvas covers the front of the head: x 0..256 left→right, y 0 = forehead, 256 = chin
  const cx = ox + 128;
  const eyeY = 104;
  const eyeDX = 40;
  g.save();
  g.beginPath();
  g.rect(ox, 0, 256, 256);
  g.clip();
  // soft cheeks and nose shadow
  g.fillStyle = 'rgba(210,90,90,0.12)';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(cx + s * 58, 160, 24, 16, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(90,50,30,0.14)';
  g.beginPath();
  g.ellipse(cx, 150, 16, 6, 0, 0, Math.PI * 2);
  g.fill();
  // eyes
  const open = mood === 1 ? 1.35 : mood === 3 ? 0.55 : mood === 2 ? 0.8 : 1;
  for (const s of [-1, 1]) {
    const ex = cx + s * eyeDX;
    g.fillStyle = '#fbfbf8';
    g.beginPath();
    g.ellipse(ex, eyeY, 17, 10 * open, 0, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.beginPath();
    g.ellipse(ex, eyeY, 17, 10 * open, 0, 0, Math.PI * 2);
    g.clip();
    const look = mood === 3 ? 5 * s : 0;
    g.fillStyle = o.eye || '#5b3a24';
    g.beginPath();
    g.arc(ex + look, eyeY + 1, mood === 1 ? 7 : 9, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#111';
    g.beginPath();
    g.arc(ex + look, eyeY + 1, mood === 1 ? 3 : 4.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.arc(ex + look - 3, eyeY - 3, 2.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
    // upper lid line
    g.strokeStyle = 'rgba(60,35,25,0.85)';
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(ex, eyeY, 17, 10 * open, 0, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
  }
  // brows
  g.strokeStyle = o.brow || '#4a3426';
  g.lineWidth = 7;
  g.lineCap = 'round';
  for (const s of [-1, 1]) {
    const ex = cx + s * eyeDX;
    g.beginPath();
    if (mood === 2) {
      g.moveTo(ex + s * 20, eyeY - 30);
      g.lineTo(ex - s * 14, eyeY - 18);
    } else if (mood === 1) {
      g.moveTo(ex + s * 20, eyeY - 30);
      g.quadraticCurveTo(ex, eyeY - 44, ex - s * 16, eyeY - 34);
    } else if (mood === 3 && s === 1) {
      g.moveTo(ex + 20, eyeY - 34);
      g.lineTo(ex - 16, eyeY - 38);
    } else {
      g.moveTo(ex + s * 20, eyeY - 24);
      g.quadraticCurveTo(ex, eyeY - 32, ex - s * 16, eyeY - 26);
    }
    g.stroke();
  }
  if (o.mustache) {
    g.fillStyle = o.brow || '#4a3426';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(cx + s * 16, 172, 20, 8, s * 0.25, 0, Math.PI * 2);
      g.fill();
    }
  }
  // mouth
  const lip = o.lipstick ? '#b3394f' : '#a8545a';
  g.lineCap = 'round';
  if (mood === 1) {
    g.fillStyle = '#3a1414';
    g.beginPath();
    g.ellipse(cx, 196, 17, 24, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = lip;
    g.lineWidth = 5;
    g.stroke();
    g.fillStyle = '#f2f2ee';
    g.fillRect(cx - 11, 175, 22, 6);
  } else if (mood === 2) {
    g.strokeStyle = lip;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(cx - 24, 198);
    g.quadraticCurveTo(cx, 184, cx + 24, 198);
    g.stroke();
  } else if (mood === 4) {
    g.fillStyle = '#5a1f22';
    g.beginPath();
    g.moveTo(cx - 26, 186);
    g.quadraticCurveTo(cx, 214, cx + 26, 186);
    g.closePath();
    g.fill();
    g.strokeStyle = lip;
    g.lineWidth = 4;
    g.stroke();
  } else if (mood === 3) {
    g.strokeStyle = lip;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(cx - 18, 194);
    g.lineTo(cx + 20, 189);
    g.stroke();
  } else {
    g.strokeStyle = lip;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(cx - 20, 190);
    g.quadraticCurveTo(cx, 199, cx + 20, 190);
    g.stroke();
  }
  g.restore();
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// st: { speed (m/s), pose, t (seconds in pose), air (bool), crouch (0..1) }
export function animate(ch, dt, st) {
  const sp = st.speed || 0;
  const running = sp > 3.2;
  ch.phase += dt * (sp > 0.1 ? 2.2 + sp * 1.45 : 0);
  const ph = ch.phase;
  const amp = Math.min(1, sp / 4.5) * (running ? 0.95 : 0.6);
  const [aL, aR] = ch.arms;
  const [lL, lR] = ch.legs;
  // reset
  ch.body.position.set(0, 0, 0);
  ch.body.rotation.set(0, 0, 0);
  ch.hips.position.y = ch.legLen;
  ch.hips.rotation.set(0, 0, 0);
  ch.torso.rotation.set(0, 0, 0);
  ch.neck.rotation.set(0, 0, 0);
  ch.head.rotation.set(0, 0, 0);
  for (const a of ch.arms) {
    a.shoulder.rotation.set(0, 0, 0);
    a.elbow.rotation.set(0, 0, 0);
  }
  for (const l of ch.legs) {
    l.hip.rotation.set(0, 0, 0);
    l.knee.rotation.set(0, 0, 0);
  }
  for (const h of ch.hairParts) h.scale.y = h.userData.sy || (h.userData.sy = h.scale.y);

  // walking / running
  const sw = Math.sin(ph);
  lL.hip.rotation.x = sw * amp * 0.9;
  lR.hip.rotation.x = -sw * amp * 0.9;
  lL.knee.rotation.x = Math.max(0, -Math.cos(ph)) * amp * 1.3;
  lR.knee.rotation.x = Math.max(0, Math.cos(ph)) * amp * 1.3;
  aL.shoulder.rotation.x = -sw * amp * 0.8;
  aR.shoulder.rotation.x = sw * amp * 0.8;
  aL.elbow.rotation.x = -0.3 - amp * 0.6;
  aR.elbow.rotation.x = -0.3 - amp * 0.6;
  aL.shoulder.rotation.z = -0.08;
  aR.shoulder.rotation.z = 0.08;
  ch.body.position.y = Math.abs(Math.cos(ph)) * amp * 0.07;
  ch.torso.rotation.x = running ? 0.22 : sp > 0.1 ? 0.05 : 0;
  // breathing
  const br = Math.sin(performance.now() / 700 + ch.phase * 0.1);
  ch.torso.scale.y = 1 + br * 0.012;

  const t = st.t || 0;
  const pose = st.pose || 'idle';
  if (st.crouch) {
    const c = st.crouch;
    ch.hips.position.y = ch.legLen * (1 - 0.22 * c);
    lL.hip.rotation.x -= 0.6 * c;
    lR.hip.rotation.x -= 0.6 * c;
    lL.knee.rotation.x += 1.0 * c;
    lR.knee.rotation.x += 1.0 * c;
    ch.torso.rotation.x += 0.35 * c;
    aL.shoulder.rotation.x -= 0.4 * c;
    aR.shoulder.rotation.x -= 0.4 * c;
  }
  if (st.air) {
    lL.hip.rotation.x = -0.6;
    lR.hip.rotation.x = 0.2;
    lL.knee.rotation.x = 1.1;
    lR.knee.rotation.x = 0.5;
    aL.shoulder.rotation.z = -1.0;
    aR.shoulder.rotation.z = 1.0;
  }
  switch (pose) {
    case 'sit':
    case 'type': {
      ch.hips.position.y = 0.46;
      lL.hip.rotation.x = -1.45;
      lR.hip.rotation.x = -1.45;
      lL.knee.rotation.x = 1.45;
      lR.knee.rotation.x = 1.45;
      if (pose === 'type') {
        aL.shoulder.rotation.x = -1.0 + Math.sin(t * 18) * 0.05;
        aR.shoulder.rotation.x = -1.0 + Math.cos(t * 17) * 0.05;
        aL.elbow.rotation.x = -0.5;
        aR.elbow.rotation.x = -0.5;
        ch.neck.rotation.x = 0.25;
      } else {
        aL.shoulder.rotation.x = -0.4;
        aR.shoulder.rotation.x = -0.4;
        ch.head.rotation.y = Math.sin(t * 0.6) * 0.5;
      }
      break;
    }
    case 'write':
      aR.shoulder.rotation.x = -2.2 + Math.sin(t * 6) * 0.15;
      aR.shoulder.rotation.z = 0.3 + Math.cos(t * 5) * 0.15;
      aR.elbow.rotation.x = -0.4;
      ch.head.rotation.x = -0.1;
      break;
    case 'coffee': {
      const sip = (Math.sin(t * 1.3) + 1) / 2;
      aR.shoulder.rotation.x = lerp(-0.6, -1.5, sip);
      aR.elbow.rotation.x = lerp(-1.0, -1.9, sip);
      ch.head.rotation.x = -sip * 0.25;
      break;
    }
    case 'phone':
      aR.shoulder.rotation.x = -1.2;
      aR.shoulder.rotation.z = 0.5;
      aR.elbow.rotation.x = -2.1;
      ch.head.rotation.z = 0.15;
      ch.body.rotation.y = Math.sin(t * 0.8) * 0.4;
      break;
    case 'read':
      aL.shoulder.rotation.x = -1.0;
      aR.shoulder.rotation.x = -1.0;
      aL.elbow.rotation.x = -0.6;
      aR.elbow.rotation.x = -0.6;
      aL.shoulder.rotation.z = 0.25;
      aR.shoulder.rotation.z = -0.25;
      ch.neck.rotation.x = 0.4;
      break;
    case 'look':
      ch.head.rotation.y = Math.sin(t * 0.9) * 0.9;
      aL.shoulder.rotation.x = 0.2;
      aR.shoulder.rotation.x = 0.2;
      aL.elbow.rotation.x = -1.6;
      aR.elbow.rotation.x = -1.6;
      aL.shoulder.rotation.z = -0.5;
      aR.shoulder.rotation.z = 0.5;
      break;
    case 'whistle':
      aR.shoulder.rotation.x = -2.0;
      aR.elbow.rotation.x = -1.6;
      aL.shoulder.rotation.z = -0.4 - Math.abs(Math.sin(t * 3)) * 1.2;
      ch.head.rotation.y = Math.sin(t * 0.7) * 0.6;
      break;
    case 'stretch':
      aL.shoulder.rotation.z = -2.8;
      aR.shoulder.rotation.z = 2.8;
      ch.torso.rotation.z = Math.sin(t * 1.5) * 0.35;
      break;
    case 'search':
      ch.head.rotation.y = Math.sin(t * 2.2) * 1.0;
      ch.body.rotation.y = Math.sin(t * 1.1) * 0.6;
      aL.shoulder.rotation.z = -0.3;
      aR.shoulder.rotation.z = 0.3;
      break;
    case 'catch':
      aL.shoulder.rotation.x = -1.6;
      aR.shoulder.rotation.x = -1.6;
      aL.elbow.rotation.x = -0.2;
      aR.elbow.rotation.x = -0.2;
      ch.torso.rotation.x = 0.25;
      break;
    case 'angry':
      aL.shoulder.rotation.x = -0.8 + Math.sin(t * 14) * 0.5;
      aR.shoulder.rotation.x = -2.6 + Math.sin(t * 14) * 0.25;
      aR.elbow.rotation.x = -0.3;
      ch.body.position.y = Math.abs(Math.sin(t * 10)) * 0.08;
      break;
    case 'jump': {
      // scared: jump straight up, arms and legs everywhere
      const k = Math.min(1, t / 0.8);
      ch.body.position.y = Math.sin(k * Math.PI) * 0.75;
      aL.shoulder.rotation.z = -2.7;
      aR.shoulder.rotation.z = 2.7;
      lL.hip.rotation.z = 0.5;
      lR.hip.rotation.z = -0.5;
      lL.knee.rotation.x = 0.6;
      for (const h of ch.hairParts) h.scale.y = h.userData.sy * (1 + Math.sin(k * Math.PI) * 1.2);
      break;
    }
    case 'spin': {
      const k = Math.min(1, t / 1.2);
      ch.body.rotation.y = k * Math.PI * 4;
      ch.body.position.y = Math.sin(k * Math.PI) * 0.3;
      aL.shoulder.rotation.z = -1.6 - Math.sin(t * 20) * 0.4;
      aR.shoulder.rotation.z = 1.6 + Math.sin(t * 20) * 0.4;
      break;
    }
    case 'fall': {
      // lands on the bottom
      const k = Math.min(1, t / 0.45);
      ch.body.rotation.x = -k * 1.2;
      ch.body.position.y = -k * ch.legLen * 0.55;
      ch.body.position.z = k * 0.35;
      lL.hip.rotation.x = -k * 1.4;
      lR.hip.rotation.x = -k * 1.2;
      aL.shoulder.rotation.z = -1.2 - Math.sin(t * 8) * 0.3;
      aR.shoulder.rotation.z = 1.2 + Math.sin(t * 8) * 0.3;
      if (t > 1.6) {
        const u = Math.min(1, (t - 1.6) / 0.6);
        ch.body.rotation.x = -1.2 * (1 - u);
        ch.body.position.y = -ch.legLen * 0.55 * (1 - u);
        ch.body.position.z = 0.35 * (1 - u);
      }
      break;
    }
    case 'faint': {
      const k = Math.min(1, t / 0.9);
      ch.body.rotation.x = k * k * 1.45;
      ch.body.position.y = Math.sin(k * 1.2) * 0.1;
      aL.shoulder.rotation.z = -0.6;
      aR.shoulder.rotation.z = 0.6;
      if (t > 2.0) {
        const u = Math.min(1, (t - 2.0) / 0.7);
        ch.body.rotation.x = 1.45 * (1 - u);
      }
      break;
    }
    case 'flail':
      aL.shoulder.rotation.z = -2.5 + Math.sin(t * 22) * 0.6;
      aR.shoulder.rotation.z = 2.5 + Math.cos(t * 22) * 0.6;
      aL.shoulder.rotation.x = Math.sin(t * 17) * 0.8;
      aR.shoulder.rotation.x = Math.cos(t * 19) * 0.8;
      ch.head.rotation.z = Math.sin(t * 15) * 0.3;
      break;
    case 'shiver':
      ch.body.position.x = Math.sin(t * 60) * 0.03;
      ch.body.rotation.z = Math.sin(t * 45) * 0.05;
      aL.shoulder.rotation.x = -1.4;
      aR.shoulder.rotation.x = -1.4;
      aL.elbow.rotation.x = -1.5;
      aR.elbow.rotation.x = -1.5;
      aL.shoulder.rotation.z = 0.6;
      aR.shoulder.rotation.z = -0.6;
      for (const h of ch.hairParts) h.scale.y = h.userData.sy * 2.0;
      break;
    case 'spit': {
      const k = Math.min(1, t / 0.3);
      ch.torso.rotation.x = -0.3 * k + Math.sin(t * 25) * 0.05;
      ch.neck.rotation.x = -0.4 * k;
      aR.shoulder.rotation.x = -0.8;
      aR.elbow.rotation.x = -1.2;
      aL.shoulder.rotation.z = -1.2;
      break;
    }
    case 'cover':
      aL.shoulder.rotation.x = -2.6;
      aR.shoulder.rotation.x = -2.6;
      aL.elbow.rotation.x = -1.2;
      aR.elbow.rotation.x = -1.2;
      ch.torso.rotation.x = 0.5;
      ch.hips.position.y = ch.legLen * 0.8;
      lL.knee.rotation.x = 0.8;
      lR.knee.rotation.x = 0.8;
      lL.hip.rotation.x = -0.5;
      lR.hip.rotation.x = -0.5;
      break;
    case 'boo':
      aL.shoulder.rotation.x = -2.3;
      aR.shoulder.rotation.x = -2.3;
      aL.shoulder.rotation.z = -0.5;
      aR.shoulder.rotation.z = 0.5;
      aL.elbow.rotation.x = -0.6;
      aR.elbow.rotation.x = -0.6;
      ch.torso.rotation.x = -0.15;
      break;
    default:
      break;
  }
  if (sp < 0.1 && pose === 'idle') {
    ch.head.rotation.y = Math.sin(performance.now() / 1900 + ch.phase) * 0.25;
  }
}

export const STAFF_LOOKS = {
  frost: { height: 1.72, width: 0.92, skin: '#efc3a0', hair: '#6e3d1c', hairStyle: 'bun', top: '#efe6d8', cardigan: '#7d3c98', sleeve: '#7d3c98', bottom: '#2c3e50', skirt: '#34495e', shoes: '#2d1f1a', glasses: '#3d2a1c', lipstick: true, hold: 'book', eye: '#3f6b3a' },
  kvist: { height: 1.86, width: 1.12, skin: '#d9a07a', hair: '#c9a227', hairStyle: 'short', cap: '#c0392b', top: '#1e6fd1', stripes: '#ffffff', bottom: '#183a80', shoes: '#f1f2f4', whistle: true, eye: '#2e86c1' },
  berg: { height: 1.8, width: 1.0, skin: '#eec4a0', hair: '#9aa0a5', hairStyle: 'side', top: '#3b4754', shirt: '#f7f7f7', tie: '#b03a2e', bottom: '#2c3640', shoes: '#141414', mustache: true, hold: 'clipboard' },
  holm: { height: 1.68, width: 1.0, skin: '#8a5a3c', hair: '#1f130d', hairStyle: 'curly', top: '#a93226', shirt: '#fbeee6', bottom: '#2d3436', shoes: '#5d4037', glasses: '#c9a227', hold: 'mug', lipstick: true, eye: '#3e2723' },
  stahl: { height: 1.94, width: 1.1, skin: '#f0cbb0', hair: '#c3c8cc', hairStyle: 'bald', top: '#1c2230', shirt: '#ffffff', tie: '#d4ac0d', bottom: '#1c2230', shoes: '#050505', belly: true, beard: true, hold: 'phone', eye: '#5d6d7e' },
};

export const PLAYER_LOOK = { height: 1.45, width: 1.0, skin: '#f3c9a4', hair: '#5d3a1a', hairStyle: 'short', cap: '#2d98da', capBack: true, top: '#ff7f2a', sleeve: '#ff7f2a', bottom: '#2f4f6f', shoes: '#ecf0f1', backpack: '#27ae60', eye: '#4a7fb5' };
