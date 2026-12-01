// Blocky cartoon people built from boxes, with hand-made animations
// (walk, run, sneak, sit, write on the board, drink coffee … and lots of ways to get scared).
import * as THREE from '../lib/three.min.js';
import { faceTexture } from './textures.js';

const matCache = new Map();
function mat(color) {
  if (!matCache.has(color)) matCache.set(color, new THREE.MeshLambertMaterial({ color }));
  return matCache.get(color);
}
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const sphereGeo = new THREE.SphereGeometry(0.5, 12, 9);
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);

function part(parent, geo, color, sx, sy, sz, x, y, z) {
  const m = new THREE.Mesh(geo, mat(color));
  m.scale.set(sx, sy, sz);
  m.position.set(x || 0, y || 0, z || 0);
  parent.add(m);
  return m;
}
const box = (p, c, sx, sy, sz, x, y, z) => part(p, boxGeo, c, sx, sy, sz, x, y, z);
const ball = (p, c, sx, sy, sz, x, y, z) => part(p, sphereGeo, c, sx, sy, sz, x, y, z);
const cyl = (p, c, sx, sy, sz, x, y, z) => part(p, cylGeo, c, sx, sy, sz, x, y, z);

// spec: { height, width, skin, hair, hairStyle, top, bottom, shoes, skirt, glasses, mustache, beard, tie, cap, belly, hold, whistle, backpack, lipstick, eye }
export function makeCharacter(spec) {
  const H = spec.height || 1.75;
  const W = spec.width || 1;
  const legLen = H * 0.44;
  const torsoLen = H * 0.32;
  const headS = H * 0.2;
  const root = new THREE.Group();
  const body = new THREE.Group(); // everything that tilts/jumps
  root.add(body);
  const hips = new THREE.Group();
  hips.position.y = legLen;
  body.add(hips);

  // torso
  const torso = new THREE.Group();
  hips.add(torso);
  const tw = 0.42 * W * (H / 1.75);
  const td = 0.24 * W * (H / 1.75);
  box(torso, spec.top, tw, torsoLen, td * (spec.belly ? 1.25 : 1), 0, torsoLen / 2, spec.belly ? -0.03 : 0);
  if (spec.belly) ball(torso, spec.top, tw * 0.95, torsoLen * 0.7, td * 1.2, 0, torsoLen * 0.38, -td * 0.32);
  if (spec.shirt) box(torso, spec.shirt, tw * 0.3, torsoLen * 0.55, 0.02, 0, torsoLen * 0.68, -td / 2 - (spec.belly ? 0.05 : 0.005));
  if (spec.tie) box(torso, spec.tie, tw * 0.1, torsoLen * 0.5, 0.025, 0, torsoLen * 0.62, -td / 2 - (spec.belly ? 0.06 : 0.015));
  if (spec.stripes) {
    box(torso, spec.stripes, 0.03, torsoLen * 0.9, td * 1.02, -tw / 2 + 0.01, torsoLen / 2, 0);
    box(torso, spec.stripes, 0.03, torsoLen * 0.9, td * 1.02, tw / 2 - 0.01, torsoLen / 2, 0);
  }
  if (spec.whistle) {
    box(torso, '#dfe6e9', 0.01, torsoLen * 0.45, 0.01, -0.05, torsoLen * 0.75, -td / 2 - 0.01);
    box(torso, '#b2bec3', 0.05, 0.03, 0.04, -0.05, torsoLen * 0.52, -td / 2 - 0.02);
  }
  if (spec.backpack) box(torso, spec.backpack, tw * 0.8, torsoLen * 0.8, 0.16, 0, torsoLen * 0.5, td / 2 + 0.08);
  if (spec.skirt) {
    const sk = new THREE.Mesh(new THREE.CylinderGeometry(tw * 0.55, tw * 0.75, legLen * 0.45, 10), mat(spec.skirt));
    sk.position.y = -legLen * 0.2;
    hips.add(sk);
  }

  // head
  const neck = new THREE.Group();
  neck.position.y = torsoLen;
  torso.add(neck);
  box(neck, spec.skin, 0.1, 0.08, 0.1, 0, 0.04, 0);
  const head = new THREE.Group();
  head.position.y = 0.06;
  neck.add(head);
  box(head, spec.skin, headS * 0.95, headS, headS * 0.9, 0, headS / 2, 0);
  ball(head, spec.skin, 0.05, 0.08, 0.05, -headS * 0.49, headS * 0.45, 0); // ears
  ball(head, spec.skin, 0.05, 0.08, 0.05, headS * 0.49, headS * 0.45, 0);
  ball(head, spec.skin, 0.06, 0.07, 0.07, 0, headS * 0.4, -headS * 0.47); // nose
  // face
  const ft = faceTexture({ mustache: spec.mustache, brow: spec.brow || spec.hair, lipstick: spec.lipstick, eye: spec.eye });
  const faceMat = new THREE.MeshBasicMaterial({ map: ft, transparent: true });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(headS * 0.9, headS * 0.9), faceMat);
  face.position.set(0, headS * 0.48, -headS * 0.452);
  face.rotation.y = Math.PI;
  head.add(face);
  // hair
  const hairTop = headS * 1.0;
  if (spec.hairStyle === 'bun') {
    box(head, spec.hair, headS * 1.0, headS * 0.25, headS * 0.95, 0, hairTop, 0.0);
    box(head, spec.hair, headS * 1.0, headS * 0.6, headS * 0.2, 0, headS * 0.7, headS * 0.4);
    ball(head, spec.hair, headS * 0.45, headS * 0.45, headS * 0.45, 0, hairTop + headS * 0.15, headS * 0.3);
  } else if (spec.hairStyle === 'curly') {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      ball(head, spec.hair, headS * 0.5, headS * 0.5, headS * 0.5, Math.cos(a) * headS * 0.45, hairTop - 0.02 + (i % 2) * 0.04, Math.sin(a) * headS * 0.4 + 0.03);
    }
    ball(head, spec.hair, headS * 0.8, headS * 0.5, headS * 0.8, 0, hairTop + 0.03, 0.02);
  } else if (spec.hairStyle === 'bald') {
    box(head, spec.hair, headS * 1.02, headS * 0.35, headS * 0.5, 0, headS * 0.55, headS * 0.25);
    box(head, spec.hair, 0.04, headS * 0.35, headS * 0.6, -headS * 0.49, headS * 0.55, 0.02);
    box(head, spec.hair, 0.04, headS * 0.35, headS * 0.6, headS * 0.49, headS * 0.55, 0.02);
  } else if (spec.hairStyle === 'side') {
    box(head, spec.hair, headS * 1.02, headS * 0.18, headS * 0.95, 0, hairTop, 0.01);
    box(head, spec.hair, headS * 0.5, headS * 0.12, headS * 0.95, -headS * 0.25, hairTop + 0.06, 0.01);
    box(head, spec.hair, headS * 1.0, headS * 0.5, headS * 0.2, 0, headS * 0.75, headS * 0.4);
  } else {
    box(head, spec.hair, headS * 1.02, headS * 0.2, headS * 0.95, 0, hairTop, 0.01);
    box(head, spec.hair, headS * 1.0, headS * 0.45, headS * 0.2, 0, headS * 0.78, headS * 0.4);
  }
  if (spec.cap) {
    box(head, spec.cap, headS * 1.06, headS * 0.28, headS * 1.0, 0, hairTop + 0.02, 0);
    box(head, spec.cap, headS * 0.9, 0.03, headS * 0.5, 0, hairTop - 0.08, spec.capBack ? headS * 0.65 : -headS * 0.65);
  }
  if (spec.glasses) {
    const gc = spec.glasses;
    box(head, gc, headS * 0.32, headS * 0.2, 0.02, -headS * 0.22, headS * 0.52, -headS * 0.48);
    box(head, gc, headS * 0.32, headS * 0.2, 0.02, headS * 0.22, headS * 0.52, -headS * 0.48);
    box(head, gc, headS * 0.12, 0.02, 0.02, 0, headS * 0.55, -headS * 0.48);
    // lenses (light)
    box(head, '#e8f6ff', headS * 0.26, headS * 0.14, 0.01, -headS * 0.22, headS * 0.52, -headS * 0.475);
    box(head, '#e8f6ff', headS * 0.26, headS * 0.14, 0.01, headS * 0.22, headS * 0.52, -headS * 0.475);
  }
  if (spec.beard) box(head, spec.hair, headS * 0.85, headS * 0.3, headS * 0.2, 0, headS * 0.12, -headS * 0.4);
  const hairParts = head.children.filter((c) => c.material === mat(spec.hair));

  // arms
  const armLen = H * 0.36;
  const arms = [];
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(s * (tw / 2 + 0.06), torsoLen * 0.92, 0);
    torso.add(shoulder);
    box(shoulder, spec.sleeve || spec.top, 0.11, armLen * 0.52, 0.11, 0, -armLen * 0.25, 0);
    const elbow = new THREE.Group();
    elbow.position.y = -armLen * 0.5;
    shoulder.add(elbow);
    box(elbow, spec.sleeve || spec.top, 0.1, armLen * 0.4, 0.1, 0, -armLen * 0.2, 0);
    const hand = new THREE.Group();
    hand.position.y = -armLen * 0.45;
    elbow.add(hand);
    ball(hand, spec.skin, 0.1, 0.11, 0.1, 0, -0.03, 0);
    arms.push({ shoulder, elbow, hand });
  }
  // legs
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(s * tw * 0.24, 0, 0);
    hips.add(hip);
    box(hip, spec.bottom, 0.14, legLen * 0.52, 0.15, 0, -legLen * 0.25, 0);
    const knee = new THREE.Group();
    knee.position.y = -legLen * 0.5;
    hip.add(knee);
    box(knee, spec.skirt ? spec.skin : spec.bottom, 0.12, legLen * 0.45, 0.13, 0, -legLen * 0.22, 0);
    box(knee, spec.shoes, 0.14, 0.08, 0.26, 0, -legLen * 0.47, -0.05);
    legs.push({ hip, knee });
  }
  // something in the hand
  let held = null;
  if (spec.hold) {
    held = new THREE.Group();
    arms[1].hand.add(held);
    if (spec.hold === 'clipboard') {
      box(held, '#8d6e63', 0.24, 0.32, 0.02, 0, -0.1, -0.06);
      box(held, '#ffffff', 0.2, 0.25, 0.01, 0, -0.12, -0.075);
    } else if (spec.hold === 'mug') {
      cyl(held, '#ffffff', 0.08, 0.11, 0.08, 0, -0.06, -0.06);
      cyl(held, '#6d4c41', 0.07, 0.01, 0.07, 0, -0.005, -0.06);
    } else if (spec.hold === 'book') {
      box(held, '#c0392b', 0.2, 0.26, 0.05, 0, -0.1, -0.06);
    } else if (spec.hold === 'ruler') {
      box(held, '#f1c40f', 0.04, 0.02, 0.5, 0, -0.05, -0.2);
    } else if (spec.hold === 'phone') {
      box(held, '#222', 0.07, 0.13, 0.015, 0, -0.06, -0.05);
    }
  }
  // blob shadow
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.38 * W * (H / 1.75), 16), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  root.traverse((o) => {
    if (o.isMesh) o.matrixWorldAutoUpdate = true;
  });

  return {
    root, body, hips, torso, neck, head, arms, legs, face, faceMat, held, hairParts, shadow,
    H, legLen, torsoLen, headS,
    phase: Math.random() * 10,
    mood: 0,
    setMood(m) {
      if (this.mood === m) return;
      this.mood = m;
      ft.offset.x = m / 5;
    },
  };
}

const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });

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
  frost: { height: 1.72, width: 0.95, skin: '#f1c7a5', hair: '#7a4520', hairStyle: 'bun', top: '#8e44ad', bottom: '#2c3e50', skirt: '#2c3e50', shoes: '#2d1f1a', glasses: '#4a2f1b', lipstick: true, hold: 'book' },
  kvist: { height: 1.86, width: 1.12, skin: '#e2ad85', hair: '#c9a227', hairStyle: 'short', cap: '#d63031', top: '#1e88e5', stripes: '#ffffff', bottom: '#1a3d8f', shoes: '#f5f6fa', whistle: true },
  berg: { height: 1.8, width: 1.0, skin: '#f0c9a6', hair: '#a0a6aa', hairStyle: 'side', top: '#3d4a57', shirt: '#ffffff', tie: '#c0392b', bottom: '#2f3a44', shoes: '#111', mustache: true, hold: 'clipboard' },
  holm: { height: 1.68, width: 1.0, skin: '#8d5a3b', hair: '#24160f', hairStyle: 'curly', top: '#c0392b', shirt: '#fbeee6', bottom: '#2d3436', shoes: '#5d4037', glasses: '#c9a227', hold: 'mug', lipstick: true, eye: '#3e2723' },
  stahl: { height: 1.96, width: 1.12, skin: '#f3cfb0', hair: '#bdc3c7', hairStyle: 'bald', top: '#1b1f2a', shirt: '#ffffff', tie: '#f1c40f', bottom: '#1b1f2a', shoes: '#000', belly: true, beard: true, hold: 'phone' },
};

export const PLAYER_LOOK = { height: 1.45, width: 1.0, skin: '#f5cba7', hair: '#5d3a1a', hairStyle: 'short', cap: '#2d98da', capBack: true, top: '#ff7f2a', sleeve: '#ff7f2a', bottom: '#34495e', shoes: '#ecf0f1', backpack: '#27ae60' };
