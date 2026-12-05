// The outside of the school, seen from the schoolyard: the brick facade with its windows,
// the fence, the lines painted on the ground, and the sky. The ground itself, the trees,
// the playground and everything you can bump into are part of the world grid (world.js, props.js).
import * as THREE from '../lib/three.min.js';
import { Batch, col, shade } from './geo.js';
import { TileBatch } from './tiles.js';
import { world, idx, FENCE, centerX, centerZ } from './world.js';
import { YARD, ENTRANCES, LEVEL_H as H, LEVELS, NX, NZ, OX, OZ, CELL as C } from './map.js';
import * as T from './textures.js';

export const outside = { facade: null, sky: null, skyParts: [] };

const ROOF = LEVELS * H + 0.8; // top of the parapet
const FRONT = -0.012; // the facade sits just in front of the north wall (z = 0)
const DEEP = -0.262; // … and of the yard's edge wall east of the building's ground floor

// ------------------------------------------------------------------------------- the facade
function buildFacade(group) {
  const brick = new Batch();
  const trim = new Batch();
  const glass = new Batch();
  const white = [1, 1, 1];
  const stone = col('#cfc8bb');
  const plinth = col('#6f6a64');
  const frame = col('#f2f1ec');
  const glassC = [1, 1, 1];
  // north wall: x 0 … 30 goes straight up, with holes for the two entrances
  const holes = ENTRANCES.filter((e) => e.level === 0).map((e) => [e.x - e.w / 2, e.x + e.w / 2]).sort((a, b) => a[0] - b[0]);
  let x = 0;
  for (const [h0, h1] of holes) {
    if (h0 > x) brick.vquadZ(x, h0, FRONT, 0, ROOF, -1, white, 1);
    brick.vquadZ(h0, h1, FRONT, 2.6, ROOF, -1, white, 1);
    x = h1;
  }
  brick.vquadZ(x, 30, FRONT, 0, ROOF, -1, white, 1);
  // x 30 … 60: floors 0 and 1 stand a little further out, floors 2 and 3 are flush
  brick.vquadZ(30, 60, DEEP, 0, 2 * H, -1, white, 1);
  brick.vquadZ(30, 60, FRONT, 2 * H, ROOF, -1, white, 1);
  brick.vquadX(DEEP, FRONT, 30, 0, 2 * H, -1, white, 1);
  trim.hquad(30, DEEP, 60, FRONT, 2 * H, true, stone);
  // the ends of the building (seen at an angle through the fence)
  brick.vquadX(0, 46, -0.012, 0, 2 * H, -1, white, 1);
  brick.vquadX(0, 37, -0.012, 2 * H, ROOF, -1, white, 1);
  brick.vquadX(DEEP, 37, 60.012, 0, ROOF, 1, white, 1);
  // stone plinth, a band at every floor and the parapet on top
  const band = (x0, x1, z, y0, y1, c, out) => trim.box(x0, y0, z - (out || 0.05), x1, y1, z + 0.004, c);
  x = 0;
  for (const [h0, h1] of holes) {
    band(x, h0, FRONT, 0, 0.45, plinth, 0.03);
    x = h1;
  }
  band(x, 30, FRONT, 0, 0.45, plinth, 0.03);
  band(30, 60, DEEP, 0, 0.45, plinth, 0.03);
  for (let L = 1; L < LEVELS; L++) {
    const y = L * H - 0.05;
    band(0, 30, FRONT, y, y + 0.16, stone);
    band(30, 60, L < 2 ? DEEP : FRONT, y, y + 0.16, stone);
  }
  trim.box(-0.1, ROOF - 0.18, FRONT - 0.12, 60.1, ROOF, 37, stone);
  // windows: the real ones (from world.js) and pretend ones where the building has no rooms behind the wall
  const wins = world.facadeWindows.map((w) => ({ x: w.x, w: w.w, y0: w.y0, y1: w.y1, z: FRONT }));
  for (let L = 0; L < 2; L++)
    for (let wx = 32.2; wx < 59; wx += 2.6) wins.push({ x: wx, w: 1.5, y0: L * H + 0.95, y1: L * H + 2.4, z: DEEP });
  for (const w of wins) {
    const z = w.z - 0.02;
    const x0 = w.x - w.w / 2;
    const x1 = w.x + w.w / 2;
    glass.quad([x1, w.y0, z], [x0, w.y0, z], [x0, w.y1, z], [x1, w.y1, z], [0, 0, -1], glassC);
    const t = 0.07;
    const f = (a, b, c, d, e, g) => trim.box(a, b, c, d, e, g, frame);
    f(x0 - t, w.y0 - t, z - 0.05, x1 + t, w.y0, z + 0.01);
    f(x0 - t, w.y1, z - 0.05, x1 + t, w.y1 + t, z + 0.01);
    f(x0 - t, w.y0, z - 0.05, x0, w.y1, z + 0.01);
    f(x1, w.y0, z - 0.05, x1 + t, w.y1, z + 0.01);
    f(w.x - 0.025, w.y0, z - 0.04, w.x + 0.025, w.y1, z + 0.01);
    trim.box(x0 - 0.12, w.y0 - 0.12, z - 0.16, x1 + 0.12, w.y0 - 0.06, z + 0.01, stone);
  }
  // a little roof over each entrance
  for (const e of ENTRANCES) {
    trim.box(e.x - e.w / 2 - 0.5, 3.05, -1.5, e.x + e.w / 2 + 0.5, 3.2, FRONT, col('#3b4650'));
    for (const sx of [-1, 1]) trim.box(e.x + sx * (e.w / 2 + 0.3) - 0.05, 0, -1.45, e.x + sx * (e.w / 2 + 0.3) + 0.05, 3.05, -1.35, col('#3b4650'));
  }
  const brickSrf = T.brickSurface();
  const brickMat = new THREE.MeshStandardMaterial({ map: brickSrf.map, normalMap: brickSrf.normal, normalScale: new THREE.Vector2(0.9, 0.9), color: new THREE.Color('#c46a52'), roughness: 0.92, envMapIntensity: 0.12 });
  const trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, envMapIntensity: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#33495c'), roughness: 0.06, metalness: 0.55, envMapIntensity: 1.1 });
  for (const [b, m] of [[brick, brickMat], [trim, trimMat], [glass, glassMat]]) {
    const mesh = new THREE.Mesh(b.geometry(), m);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  // the school's name up on the parapet
  const c = T.textCanvas('SKOLAN', { bubble: false, size: 92, color: '#f4efe4' });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  sign.position.set(15, ROOF - 1.1, FRONT - 0.04);
  sign.rotation.y = Math.PI;
  sign.renderOrder = 2;
  group.add(sign);
}

// --------------------------------------------------------------------------------- the fence
function chainLinkTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.strokeStyle = '#2f4f3a';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(64, 64);
  g.moveTo(64, 0);
  g.lineTo(0, 64);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function buildFence(group) {
  const lv = world.levels[0];
  // runs of fence cells, merged into long straight pieces
  const used = new Uint8Array(NX * NZ);
  const runs = [];
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++) {
      const c = idx(i, k);
      if (used[c] || lv.wall[c] !== FENCE) continue;
      let i1 = i;
      while (i1 + 1 < NX && lv.wall[idx(i1 + 1, k)] === FENCE && !used[idx(i1 + 1, k)]) i1++;
      let k1 = k;
      if (i1 === i) while (k1 + 1 < NZ && lv.wall[idx(i, k1 + 1)] === FENCE && !used[idx(i, k1 + 1)]) k1++;
      for (let b = k; b <= k1; b++) for (let a = i; a <= i1; a++) used[idx(a, b)] = 1;
      runs.push({ x0: OX + i * C, x1: OX + (i1 + 1) * C, z0: OZ + k * C, z1: OZ + (k1 + 1) * C });
    }
  const posts = new Batch();
  const mesh = new Batch();
  const green = col('#2f4f3a');
  const FH = 1.8;
  const white = [1, 1, 1];
  for (const r of runs) {
    const alongX = r.x1 - r.x0 >= r.z1 - r.z0;
    const len = alongX ? r.x1 - r.x0 : r.z1 - r.z0;
    if (len < 0.3) continue;
    const mx = (r.x0 + r.x1) / 2;
    const mz = (r.z0 + r.z1) / 2;
    const n = Math.max(1, Math.round(len / 2.5));
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      const px = alongX ? r.x0 + t * len : mx;
      const pz = alongX ? mz : r.z0 + t * len;
      posts.box(px - 0.04, 0, pz - 0.04, px + 0.04, FH + 0.05, pz + 0.04, green);
    }
    if (alongX) {
      posts.box(r.x0, FH - 0.03, mz - 0.025, r.x1, FH + 0.02, mz + 0.025, green);
      posts.box(r.x0, 0.06, mz - 0.02, r.x1, 0.1, mz + 0.02, green);
      const u = len / 0.14;
      const v = FH / 0.14;
      mesh.quad([r.x0, 0.05, mz], [r.x1, 0.05, mz], [r.x1, FH, mz], [r.x0, FH, mz], [0, 0, 1], white, [[0, 0], [u, 0], [u, v], [0, v]]);
    } else {
      posts.box(mx - 0.025, FH - 0.03, r.z0, mx + 0.025, FH + 0.02, r.z1, green);
      posts.box(mx - 0.02, 0.06, r.z0, mx + 0.02, 0.1, r.z1, green);
      const u = len / 0.14;
      const v = FH / 0.14;
      mesh.quad([mx, 0.05, r.z1], [mx, 0.05, r.z0], [mx, FH, r.z0], [mx, FH, r.z1], [1, 0, 0], white, [[0, 0], [u, 0], [u, v], [0, v]]);
    }
  }
  const postMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3, envMapIntensity: 0.4 });
  const meshMat = new THREE.MeshStandardMaterial({ map: chainLinkTexture(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.3, envMapIntensity: 0.3 });
  for (const [b, m] of [[posts, postMat], [mesh, meshMat]]) {
    const o = new THREE.Mesh(b.geometry(), m);
    o.matrixAutoUpdate = false;
    group.add(o);
  }
}

// ------------------------------------------------------------------------- lines on the ground
// Painted with the ground's own material (so the paint gets the same light and texture).
function buildPaint() {
  const lv = world.levels[0];
  const onTurf = new TileBatch();
  const onAsphalt = new TileBatch();
  const W = [1.25, 1.25, 1.22];
  const y = 0.004;
  const line = (b, x0, z0, x1, z1, w, c) => {
    // a straight stripe from (x0, z0) to (x1, z1)
    const dx = x1 - x0;
    const dz = z1 - z0;
    const l = Math.hypot(dx, dz);
    if (l < 1e-4) return;
    const nx = (-dz / l) * (w / 2);
    const nz = (dx / l) * (w / 2);
    b.quad([x0 - nx, y, z0 - nz], [x0 + nx, y, z0 + nz], [x1 + nx, y, z1 + nz], [x1 - nx, y, z1 - nz], [0, 1, 0], c || W);
  };
  const rect = (b, x0, z0, x1, z1, w, c) => {
    line(b, x0, z0, x1, z0, w, c);
    line(b, x1, z0, x1, z1, w, c);
    line(b, x1, z1, x0, z1, w, c);
    line(b, x0, z1, x0, z0, w, c);
  };
  const arc = (b, cx, cz, r, a0, a1, w, c) => {
    const n = Math.max(6, Math.round((Math.abs(a1 - a0) * r) / 0.4));
    for (let i = 0; i < n; i++) {
      const t0 = a0 + ((a1 - a0) * i) / n;
      const t1 = a0 + ((a1 - a0) * (i + 1)) / n;
      line(b, cx + Math.cos(t0) * r, cz + Math.sin(t0) * r, cx + Math.cos(t1) * r, cz + Math.sin(t1) * r, w, c);
    }
  };
  const fill = (b, x0, z0, x1, z1, c) => b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], c);
  // the football pitch
  const P = YARD.pitch;
  const mx = (P.x0 + P.x1) / 2;
  const mz = (P.z0 + P.z1) / 2;
  rect(onTurf, P.x0, P.z0, P.x1, P.z1, 0.1);
  line(onTurf, mx, P.z0, mx, P.z1, 0.1);
  arc(onTurf, mx, mz, 2.6, 0, Math.PI * 2, 0.1);
  arc(onTurf, mx, mz, 0.12, 0, Math.PI * 2, 0.2);
  for (const [gx, dir] of [[P.x0, 1], [P.x1, -1]]) {
    rect(onTurf, Math.min(gx, gx + dir * 4.2), mz - 4.5, Math.max(gx, gx + dir * 4.2), mz + 4.5, 0.1);
    rect(onTurf, Math.min(gx, gx + dir * 1.6), mz - 2.4, Math.max(gx, gx + dir * 1.6), mz + 2.4, 0.1);
    arc(onTurf, gx + dir * 3.1, mz, 0.1, 0, Math.PI * 2, 0.18);
  }
  // basketball: baseline, the key, the free-throw circle and the three-point arc
  const cx = YARD.court.x;
  const rimZ = YARD.court.z + 1.12;
  const base = YARD.court.z + 0.25;
  const orange = [1.25, 0.62, 0.25];
  line(onAsphalt, YARD.courtArea[0], base, YARD.courtArea[2], base, 0.08);
  fill(onAsphalt, cx - 1.95, base, cx + 1.95, base + 5.8, [0.95, 0.45, 0.3]);
  rect(onAsphalt, cx - 1.95, base, cx + 1.95, base + 5.8, 0.08);
  arc(onAsphalt, cx, base + 5.8, 1.8, 0, Math.PI, 0.08);
  arc(onAsphalt, cx, rimZ, 6.75, 0.16, Math.PI - 0.16, 0.08);
  line(onAsphalt, cx - 6.66, base, cx - 6.66, rimZ + 6.75 * Math.sin(0.16), 0.08);
  line(onAsphalt, cx + 6.66, base, cx + 6.66, rimZ + 6.75 * Math.sin(0.16), 0.08);
  arc(onAsphalt, cx, rimZ, 0.12, 0, Math.PI * 2, 0.16, orange);
  // the edges of the half court
  const [ca0, , ca1, caFar] = YARD.courtArea;
  line(onAsphalt, ca0, base, ca0, caFar, 0.08);
  line(onAsphalt, ca1, base, ca1, caFar, 0.08);
  line(onAsphalt, ca0, caFar, ca1, caFar, 0.08);
  // hopscotch: 1 2 (3 4) 5 (6 7) 8 and a half circle "home"
  const hx = YARD.hopscotch.x;
  let hz = YARD.hopscotch.z + 2.6;
  const s = 0.55;
  const cols = [[1.3, 1.1, 0.3], [1.3, 0.5, 0.7], [0.4, 0.8, 1.3], [0.5, 1.15, 0.45]];
  const rows = [1, 1, 2, 1, 2, 1];
  let n = 0;
  for (const r of rows) {
    for (let j = 0; j < r; j++) {
      const x0 = r === 1 ? hx - s / 2 : hx - s + j * s;
      fill(onAsphalt, x0 + 0.03, hz - s + 0.03, x0 + s - 0.03, hz - 0.03, cols[n++ % cols.length]);
      rect(onAsphalt, x0, hz - s, x0 + s, hz, 0.05);
    }
    hz -= s;
  }
  arc(onAsphalt, hx, hz, s / 2, Math.PI, Math.PI * 2, 0.05);
  // four square ("kung") with a coloured corner for the king
  const fx = 8.8;
  const fz = -12.6;
  rect(onAsphalt, fx - 2, fz - 2, fx + 2, fz + 2, 0.08);
  line(onAsphalt, fx, fz - 2, fx, fz + 2, 0.08);
  line(onAsphalt, fx - 2, fz, fx + 2, fz, 0.08);
  fill(onAsphalt, fx - 1.95, fz - 1.95, fx - 0.05, fz - 0.05, [1.3, 1.1, 0.3]);
  const paint = (m) => {
    const c = m.clone();
    c.polygonOffset = true;
    c.polygonOffsetFactor = -1;
    c.polygonOffsetUnits = -4;
    return c;
  };
  onTurf.build(lv, paint(lv.mats.turf), 1);
  onAsphalt.build(lv, paint(lv.mats.asphalt), 1);
}

// ------------------------------------------------------------------------------------- the sky
// the slim three.js build has no BackSide constant (it is 1 in three.js)
const BACK = THREE.BackSide !== undefined ? THREE.BackSide : 1;

function buildSky(scene) {
  const sky = new THREE.Group();
  sky.visible = false;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(70, 24, 12), new THREE.MeshBasicMaterial({ map: T.skyTexture(), side: BACK, fog: false, depthWrite: false }));
  dome.renderOrder = -3;
  sky.add(dome);
  // houses, hills and trees far away (the same picture as in the windows)
  const far = T.outsideTexture();
  far.repeat.set(3, 0.62);
  far.offset.set(0, 0.12);
  far.wrapT = THREE.ClampToEdgeWrapping;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(58, 58, 16, 48, 1, true), new THREE.MeshBasicMaterial({ map: far, side: BACK, fog: false, depthWrite: false, color: new THREE.Color(0.92, 0.94, 0.96) }));
  band.position.y = 6;
  band.renderOrder = -2;
  sky.add(band);
  // grass all around the schoolyard (outside the fence)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), new THREE.MeshStandardMaterial({ color: new THREE.Color('#6d9a4f'), roughness: 1, envMapIntensity: 0.05 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  ground.renderOrder = -1;
  sky.add(ground);
  // clouds
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.cloudTexture(300 + i), fog: false, depthWrite: false, transparent: true, opacity: 0.85 }));
    const a = (i / 9) * Math.PI * 2 + Math.random() * 0.4;
    m.position.set(Math.cos(a) * 50, 20 + Math.random() * 14, Math.sin(a) * 50);
    m.scale.set(26 + Math.random() * 14, 11 + Math.random() * 5, 1);
    m.renderOrder = -2;
    sky.add(m);
  }
  scene.add(sky);
  outside.sky = sky;
}

// ------------------------------------------------------------------------------------- build
export function buildOutside(scene) {
  const group = new THREE.Group();
  group.visible = false;
  buildFacade(group);
  buildFence(group);
  scene.add(group);
  outside.facade = group;
  buildPaint();
  buildSky(scene);
  return group;
}

// Called every frame: the sky and the outside of the school are only drawn when you can see the yard.
export function updateOutside(camera, scene, visible) {
  if (!outside.sky) return;
  outside.sky.visible = visible;
  outside.facade.visible = visible;
  if (visible) outside.sky.position.set(camera.position.x, 0, camera.position.z);
  if (scene.fog) {
    if (visible) {
      scene.fog.color.set('#cfdce6');
      scene.fog.near = 40;
      scene.fog.far = 130;
    } else {
      scene.fog.color.set('#d6d0c4');
      scene.fog.near = 26;
      scene.fog.far = 70;
    }
  }
}

void shade;
void centerX;
void centerZ;
