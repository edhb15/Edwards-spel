// Real windows on the town's buildings. From far away a wall is a picture of a wall with windows; the
// windows near you are taken out of the picture (the wall gets real holes) and built for real: a recess
// in the wall, a frame with glazing bars, a window sill that sticks out, shutters, stone lintels, and
// glass with a room behind it that you can look into from any angle (it is worked out in the shader).
//   wall()    notes a wall when it is built, and gives it a whole number of windows
//   house()   notes a window of a family house (houses.js builds those with real holes already): near you it
//             gets a thicker sill, a ledge over it and slats in its shutters
//   update()  builds the windows round the camera, whenever it has moved a few metres
import * as THREE from '../lib/three.min.js';
import { GB, col, lifted, placeNow, toWorld, tagNow } from './geo.js';

const MARK = 64; // (walls that are noted have this added to their u: so the shader knows them)
const SQ = 32;
const ROOM = `
  float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  // what you see through the window: p on the glass, d the way you look; the room is s.x wide, s.y high
  vec3 room(vec2 p, vec3 d, vec2 s, float id, vec4 win, float blind, float lamp, float day, vec3 light) {
    float D = 3.6 + h1(id) * 1.6;
    vec3 ds = vec3(abs(d.x) < 1e-4 ? 1e-4 : d.x, abs(d.y) < 1e-4 ? 1e-4 : d.y, min(d.z, -1e-3));
    float top = s.y - 0.22;
    float tx = ((ds.x > 0.0 ? s.x : 0.0) - p.x) / ds.x, ty = ((ds.y > 0.0 ? top : 0.02) - p.y) / ds.y, tz = -D / ds.z;
    float t = min(tz, min(tx, ty));
    vec3 q = vec3(p, 0.0) + ds * t;
    vec3 paint = mix(vec3(0.82, 0.76, 0.66), mix(vec3(0.62, 0.74, 0.74), vec3(0.86, 0.68, 0.58), h1(id + 3.0)), h1(id + 1.0) * 0.8);
    vec3 c = paint;
    if (t == ty) c = ds.y > 0.0 ? vec3(0.9) : mix(vec3(0.42, 0.27, 0.16), vec3(0.55, 0.5, 0.46), step(0.6, h1(id + 5.0))) * (0.85 + 0.15 * step(0.08, fract(q.x * 3.0)));
    else if (t == tz) {
      // a picture or a door on the back wall
      float px = s.x * (0.25 + 0.5 * h1(id + 7.0));
      if (h1(id + 8.0) > 0.45) {
        vec2 a = abs(q.xy - vec2(px, 1.65)) - vec2(0.5, 0.36);
        if (max(a.x, a.y) < 0.0) c = max(a.x, a.y) > -0.05 ? vec3(0.15, 0.1, 0.07) : 0.5 + 0.5 * cos(vec3(0.0, 2.0, 4.0) + h1(id + 9.0) * 6.28 + q.x * 3.0 + q.y * 5.0);
      } else if (abs(q.x - px) < 0.45 && q.y < 2.05) c = vec3(0.45, 0.33, 0.24);
      c *= 0.86;
    } else c *= 0.72;
    // furniture: a sofa or a cupboard, and a lamp or a plant
    float zf = -D * 0.62, tf = zf / ds.z;
    if (tf < t) {
      vec3 f = vec3(p, 0.0) + ds * tf;
      float fx = s.x * (0.2 + 0.6 * h1(id + 11.0));
      float hgt = h1(id + 12.0) > 0.6 ? 1.7 : 0.85;
      if (abs(f.x - fx) < (hgt > 1.0 ? 0.5 : 0.95) && f.y < hgt) {
        c = hgt > 1.0 ? vec3(0.4, 0.26, 0.17) * (0.7 + 0.5 * step(0.07, fract(f.y * 2.4))) : mix(vec3(0.24, 0.32, 0.42), vec3(0.62, 0.36, 0.28), h1(id + 13.0)) * (f.y < 0.42 ? 1.0 : 0.8);
        q = f;
      }
      float gx = fx + (h1(id + 14.0) > 0.5 ? 1.25 : -1.25);
      if (length((f.xy - vec2(gx, 1.0)) * vec2(1.0, 0.8)) < 0.34) { c = vec3(0.16, 0.34, 0.14); q = f; }
    }
    // daylight falls in from the window; a lamp in the evening
    float deep = clamp(-q.z / D, 0.0, 1.0);
    vec3 L = vec3(day * mix(0.8, 0.2, sqrt(deep)));
    float under = 1.0 / (1.0 + 0.35 * dot(q - vec3(s.x * 0.5, top - 0.25, -D * 0.5), q - vec3(s.x * 0.5, top - 0.25, -D * 0.5)));
    L += light * lamp * (0.35 + 1.1 * under);
    c = c * L;
    // curtains at the sides, a blind from the top
    vec2 w = (p - win.xy) / win.zw;
    float side = min(w.x, 1.0 - w.x) * win.z;
    float drape = h1(id + 20.0) > 0.4 ? 0.09 + 0.16 * h1(id + 21.0) : 0.0;
    vec3 cloth = mix(vec3(0.88, 0.84, 0.76), 0.55 + 0.35 * cos(vec3(0.0, 2.1, 4.2) + h1(id + 22.0) * 6.28), 0.35);
    vec3 shine = vec3(day * 0.6) + light * lamp * 0.75;
    if (side < drape * win.z) c = cloth * shine * (0.72 + 0.28 * sin(p.x * 58.0));
    if (1.0 - w.y < blind) c = vec3(0.86, 0.83, 0.76) * shine * (0.72 + 0.28 * smoothstep(0.1, 0.5, fract(p.y * 16.0)));
    return c;
  }`;

export class Facades {
  constructor(q) {
    this.q = q;
    this.walls = [];
    this.cells = new Map();
    this.homes = new Map(); // (the windows of the family houses, by square)
    this.specs = new Map(); // one for each kind of window: its shape, and the mesh with all of them near you
    this.max = q.low ? 30 : q.name === 'high' ? 56 : 42; // how far away the real windows begin (metres)
    this.cap = q.low ? 800 : q.name === 'high' ? 2600 : 1600;
    this.R = this.max;
    this.U = { uNear: { value: new THREE.Vector4(0, -1e4, 0, 0) } };
    this.at = new THREE.Vector3(1e9, 0, 0);
    this.state = '';
  }

  // a wall of a building from (px, pz) to (qx, qz) (left to right seen from outside), rows of windows from
  // y0 to y1. The picture is stretched a little, so that there is a whole number of windows and floors.
  // skipU: which window of the picture it starts with; row0: which floor of the picture
  wall(gb, mat, px, pz, qx, qz, y0, y1, u0 = 0, row0 = 0) {
    const { texW, texH } = mat.userData, bay = texW / 8, floor = texH / 8, len = Math.hypot(qx - px, qz - pz);
    const nb = Math.max(1, Math.round(len / bay)), nf = Math.max(1, Math.round((y1 - y0) / floor)), first = Math.round(u0 * 8);
    gb.wall(px, pz, qx, qz, y0, y1, MARK + first / 8, nb / 8 / len, nf / 8 / (y1 - y0), row0 / 8);
    const X = placeNow(), [ax, az] = toWorld(X, px, pz), [bx, bz] = toWorld(X, qx, qz), dy = X ? X.y : lifted((px + qx) / 2, (pz + qz) / 2)[2];
    const ex = (bx - ax) / len, ez = (bz - az) / len;
    const W = { id: tagNow(), mat, x: ax, z: az, ex, ez, nx: -ez, nz: ex, bw: len / nb, fh: (y1 - y0) / nf, nb, nf, first, row0, y0: y0 + dy, y1: y1 + dy };
    const k = this.walls.push(W) - 1;
    for (let cx = Math.floor(Math.min(ax, bx) / SQ); cx <= Math.floor(Math.max(ax, bx) / SQ); cx++)
      for (let cz = Math.floor(Math.min(az, bz) / SQ); cz <= Math.floor(Math.max(az, bz) / SQ); cz++) {
        const c = cx * 4096 + cz;
        if (!this.cells.has(c)) this.cells.set(c, []);
        this.cells.get(c).push(k);
      }
    return W;
  }

  // a window of a family house, from P to Q (left to right seen from outside)
  house(P, Q, y0, y1, frame, shutters, sw, gap) {
    const [ax, az, dy] = lifted(P[0], P[1]), [bx, bz] = lifted(Q[0], Q[1]), w = Math.hypot(bx - ax, bz - az), x = (ax + bx) / 2, z = (az + bz) / 2;
    const k = Math.floor(x / SQ) * 4096 + Math.floor(z / SQ);
    if (!this.homes.has(k)) this.homes.set(k, []);
    this.homes.get(k).push({ id: tagNow(), x, z, ex: (bx - ax) / w, ez: (bz - az) / w, w, y0: y0 + dy, y1: y1 + dy, frame, shutters, sw, gap });
  }

  // teach a facade material to leave out the windows near you
  cut(m) {
    const U = this.U, bay = (m.userData.texW / 8).toFixed(3), floor = (m.userData.texH / 8).toFixed(3), prev = m.onBeforeCompile;
    m.onBeforeCompile = function (s, r) {
      if (prev) prev.call(this, s, r);
      s.uniforms.uNear = U.uNear;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWall;\nvarying vec3 vOut;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n\tvWall = (modelMatrix * vec4(transformed, 1.0)).xyz;\n\tvOut = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWall;\nvarying vec3 vOut;\nuniform vec4 uNear;\n#define BLD_OK true')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
	if (vMapUv.x > ${(MARK / 2).toFixed(1)} && texelRoughness.g < 0.5 && BLD_OK) {
		// the middle of this window: near enough to be a real one?
		vec2 cell = (fract(vMapUv * 8.0) - 0.5) * vec2(${bay}, ${floor});
		vec3 mid = vWall - vec3(vOut.z, 0.0, -vOut.x) * cell.x - vec3(0.0, cell.y, 0.0);
		if (distance(mid, uNear.xyz) < uNear.w) discard;
	}`);
    };
    const key = 'nearwin' + bay + floor;
    m.customProgramCacheKey = () => key;
  }

  // everything that sticks out or goes in round one window: x along the wall and y up from the corner of its
  // square of wall, z out of the wall
  shape(o, c) {
    const g = new GB(true), W = o.texW / 8, H = o.texH / 8, D = 0.17;
    const x0 = c.x0 * W, x1 = c.x1 * W, y0 = c.y0 * H, y1 = c.y1 * H, xm = (x0 + x1) / 2;
    const frame = col(o.frame), wall = col(o.wall || o.frame), inside = wall.clone().multiplyScalar(0.82);
    const box = (a, b, z0, d, e, z1, k) => g.box(a, b, z0, d, e, z1, k, 0.5, { bottom: true });
    // the sides of the hole
    g.face([x0, y0, 0], [x0, y1, 0], [x0, y1, -D], [x0, y0, -D], [1, 0, 0], inside);
    g.face([x1, y0, 0], [x1, y1, 0], [x1, y1, -D], [x1, y0, -D], [-1, 0, 0], inside);
    g.face([x0, y1, 0], [x1, y1, 0], [x1, y1, -D], [x0, y1, -D], [0, -1, 0], inside);
    g.face([x0, y0, 0], [x1, y0, 0], [x1, y0, -D], [x0, y0, -D], [0, 1, 0], inside);
    const f = 0.055, z0 = -D, z1 = -D + 0.06;
    if (o.style === 'glass') {
      // a glass front: metal bars between the panes, a band at every floor
      box(-0.035, 0, -D, 0.035, H, 0.1, frame);
      box(0, y1, -0.02, W, H, 0.035, frame);
      box(0, y1 - 0.02, -D, W, y1 + 0.05, 0.07, frame);
      box(0, y0 + 0.92, z0, W, y0 + 0.97, z1, frame);
      box(0, y0 - 0.02, -D, W, y0 + 0.05, 0.04, frame);
      return g.geometry({ uv: false });
    }
    // the frame, and the bars across the glass
    box(x0, y0, z0, x0 + f, y1, z1, frame);
    box(x1 - f, y0, z0, x1, y1, z1, frame);
    box(x0 + f, y1 - f, z0, x1 - f, y1, z1, frame);
    box(x0 + f, y0, z0, x1 - f, y0 + f * 1.3, z1, frame);
    const bar = (a, b, d, e) => box(a, b, z0, d, e, z1 - 0.015, frame);
    const wide = x1 - x0;
    if (o.style === 'panel') {
      if (wide > 1.3) bar(x0 + wide * 0.62 - 0.025, y0, x0 + wide * 0.62 + 0.025, y1);
    } else bar(xm - 0.025, y0, xm + 0.025, y1);
    if (o.style === 'brick') bar(x0, (y0 + y1) / 2 - 0.03, x1, (y0 + y1) / 2 + 0.03);
    else if (o.style !== 'panel') bar(x0, y0 + (y1 - y0) * 0.7, x1, y0 + (y1 - y0) * 0.7 + 0.04);
    // round it on the wall
    if (o.style === 'brick') {
      const stone = col(o.stone || '#e6dccb');
      box(x0 - 0.18, y1 + 0.02, -0.02, x1 + 0.18, y1 + 0.27, 0.07, stone);
      box(xm - 0.12, y1 + 0.0, -0.02, xm + 0.12, y1 + 0.33, 0.1, stone);
      box(x0 - 0.16, y0 - 0.13, -0.05, x1 + 0.16, y0, 0.17, stone);
      return g.geometry({ uv: false });
    }
    const t = o.style === 'panel' ? 0.09 : 0.13, p = 0.045;
    box(x0 - t, y0 - 0.02, -0.02, x0, y1 + t, p, frame);
    box(x1, y0 - 0.02, -0.02, x1 + t, y1 + t, p, frame);
    box(x0, y1, -0.02, x1, y1 + t, p, frame);
    // the window sill: it sticks out, with a small lip under it
    box(x0 - t - 0.06, y0 - 0.09, -D + 0.04, x1 + t + 0.06, y0 + 0.005, 0.19, frame);
    box(x0 - t, y0 - 0.15, -0.02, x1 + t, y0 - 0.09, 0.09, wall.clone().multiplyScalar(0.9));
    if (o.shutters) {
      const s = col(o.shutterColor || '#5d8f7a'), dark = s.clone().multiplyScalar(0.7), w = wide * 0.42;
      for (const a of [x0 - t - 0.02 - w, x1 + t + 0.02]) {
        box(a, y0 - 0.02, 0, a + w, y1 + 0.04, 0.035, dark);
        box(a, y0 - 0.02, 0.03, a + 0.06, y1 + 0.04, 0.075, s);
        box(a + w - 0.06, y0 - 0.02, 0.03, a + w, y1 + 0.04, 0.075, s);
        const n = 9, h = (y1 - y0 + 0.06) / n;
        for (let k = 0; k < n; k++) box(a + 0.06, y0 - 0.02 + k * h, 0.03, a + w - 0.06, y0 - 0.02 + k * h + h * 0.55, 0.062, s);
      }
    }
    return g.geometry({ uv: false });
  }

  build(scene, mats) {
    this.scene = scene;
    this.trim = mats.trim;
    // the glass: one mesh for every window
    this.uDay = { value: 1 };
    this.uLamp = { value: 0 };
    const m = (this.glass = new THREE.MeshStandardMaterial({ color: 0x0a0d10, roughness: 0.06, metalness: 0, envMapIntensity: 1.1 }));
    m.onBeforeCompile = (s) => {
      s.uniforms.uDay = this.uDay;
      s.uniforms.uLamp = this.uLamp;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
  attribute vec4 iWin;
  attribute vec4 iRoom;
  attribute vec3 iLit;
  varying vec4 vWin;
  varying vec4 vRoom;
  varying vec3 vLit;
  varying vec2 vP;
  varying vec3 vSee;`).replace('#include <project_vertex>', `#include <project_vertex>
  vWin = iWin;
  vRoom = iRoom;
  vLit = iLit;
  vP = iWin.xy + (position.xy + 0.5) * iWin.zw;
  vec3 seen = (instanceMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;
  vSee = vec3(dot(seen, normalize(instanceMatrix[0].xyz)), seen.y, dot(seen, normalize(instanceMatrix[2].xyz)));`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
  uniform float uDay;
  uniform float uLamp;
  varying vec4 vWin;
  varying vec4 vRoom;
  varying vec3 vLit;
  varying vec2 vP;
  varying vec3 vSee;
  ${ROOM}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += room(vP, normalize(vSee), vRoom.xy, vRoom.z, vWin, vRoom.w, uLamp, uDay, vLit);`);
    };
    this.panes = this.mesh(new THREE.PlaneGeometry(1, 1), m, this.cap, false);
    for (const [name, n] of [['iWin', 4], ['iRoom', 4], ['iLit', 3]]) this.panes.geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(this.cap * n), n).setUsage(THREE.DynamicDrawUsage));
  }
  // the parts for the family houses, one metre wide (the slats also one metre high)
  houseParts() {
    const w = col('#ffffff'), a = new GB(true), b = new GB(true), o = { bottom: true };
    const box = (g, x0, y0, z0, x1, y1, z1) => g.box(x0, y0, z0, x1, y1, z1, w, 0.5, o);
    box(a, -0.5, -0.09, 0, 0.5, 0.012, 0.2);
    box(a, -0.47, -0.15, 0, 0.47, -0.09, 0.09);
    for (const x of [-0.5, 0.42]) box(b, x, 0, 0.04, x + 0.08, 1, 0.085);
    for (const y of [0, 0.47, 0.94]) box(b, -0.42, y, 0.04, 0.42, y + 0.06, 0.085);
    for (let k = 0; k < 14; k++) if (k !== 6 && k !== 7) box(b, -0.42, 0.06 + k * 0.063, 0.04, 0.42, 0.095 + k * 0.063, 0.07);
    const t = new GB(true);
    box(t, -0.5, 0, 0, 0.5, 0.07, 0.13);
    box(t, -0.47, -0.05, 0, 0.47, 0, 0.08);
    this.parts = [a, t, b].map((g, k) => {
      const m = this.mesh(g.geometry({ uv: false }), this.trim, k === 2 ? 600 : 400, !this.q.low);
      m.setColorAt(0, w);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      return m;
    });
  }
  nearHouses(p, blds) {
    if (!this.parts) this.houseParts();
    const R = Math.min(this.max, 45), n = [0, 0, 0], M = this.parts;
    const add = (k, h, x, y, z, sx, sy, c) => {
      const o = n[k] * 16, m = M[k].instanceMatrix.array;
      if (o >= m.length) return;
      m.fill(0, o, o + 16);
      m[o] = h.ex * sx;
      m[o + 2] = h.ez * sx;
      m[o + 5] = sy;
      m[o + 8] = -h.ez;
      m[o + 10] = h.ex;
      m[o + 12] = x;
      m[o + 13] = y;
      m[o + 14] = z;
      m[o + 15] = 1;
      c.toArray(M[k].instanceColor.array, n[k]++ * 3);
    };
    for (let cx = Math.floor((p.x - R) / SQ); cx <= Math.floor((p.x + R) / SQ); cx++)
      for (let cz = Math.floor((p.z - R) / SQ); cz <= Math.floor((p.z + R) / SQ); cz++)
        for (const h of this.homes.get(cx * 4096 + cz) || []) {
          const dx = p.x - h.x, dz = p.z - h.z;
          if (dx * dx + dz * dz > R * R || dz * h.ex - dx * h.ez < 0) continue;
          const B = h.id > 1 ? blds[h.id - 2] : null;
          if (B && B.state && B.state !== 'ok') continue;
          add(0, h, h.x, h.y0, h.z, h.w + 0.34, 1, h.frame);
          add(1, h, h.x, h.y1 + 0.08, h.z, h.w + 0.3, 1, h.frame);
          if (h.shutters)
            for (const s of [-1, 1]) {
              const a = s * (h.w / 2 + h.gap + h.sw / 2);
              add(2, h, h.x + h.ex * a, h.y0 - 0.04, h.z + h.ez * a, h.sw, h.y1 - h.y0 + 0.08, h.shutters);
            }
        }
    M.forEach((m, k) => {
      m.count = n[k];
      m.visible = n[k] > 0;
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
    });
  }
  mesh(geo, mat, cap, shadow) {
    const im = new THREE.InstancedMesh(geo, mat, cap);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.castShadow = shadow;
    im.receiveShadow = true;
    im.count = 0;
    im.visible = false;
    this.scene.add(im);
    return im;
  }
  // the mesh for this kind of window (made the first time one comes near)
  spec(mat, c) {
    const u = mat.userData, key = u.no + '|' + (c.x1 - c.x0).toFixed(3);
    let S = this.specs.get(key);
    if (!S) this.specs.set(key, (S = { geo: this.shape(u.look, c), n: 0, cap: 0, im: null }));
    return S;
  }
  put(S, a) {
    if (S.n >= S.cap) {
      const was = S.im, cap = Math.max(64, S.cap * 2);
      S.im = this.mesh(S.geo, this.trim, cap, !this.q.low);
      if (was) {
        S.im.instanceMatrix.array.set(was.instanceMatrix.array);
        this.scene.remove(was);
        was.dispose();
      }
      S.cap = cap;
    }
    S.im.instanceMatrix.array.set(a, S.n++ * 16);
  }

  // day: how light it is outside (0..1), lamp: how strongly the lamps in the rooms shine
  update(camera, blds, active, day, lamp) {
    this.uDay.value = day;
    this.uLamp.value = lamp;
    const p = camera.position;
    // (a building that has been hit goes back to its picture: that one can shake and fall)
    let state = '';
    for (const B of active) state += B.id + B.state;
    if (p.distanceToSquared(this.at) < 9 && state === this.state) return;
    this.at.copy(p);
    this.state = state;
    this.rebuild(p, blds);
    this.nearHouses(p, blds);
  }
  rebuild(p, blds) {
    const R = this.R, R2 = (R + 0.7) ** 2, seen = new Set(), P = this.panes, m = this.m || (this.m = new Float32Array(16)), pm = P.instanceMatrix.array;
    const win = P.geometry.attributes.iWin.array, room = P.geometry.attributes.iRoom.array, lit = P.geometry.attributes.iLit.array;
    for (const S of this.specs.values()) S.n = 0;
    let n = 0, over = false;
    m[15] = 1;
    for (let cx = Math.floor((p.x - R) / SQ); cx <= Math.floor((p.x + R) / SQ); cx++)
      for (let cz = Math.floor((p.z - R) / SQ); cz <= Math.floor((p.z + R) / SQ); cz++)
        for (const k of this.cells.get(cx * 4096 + cz) || []) {
          if (seen.has(k)) continue;
          seen.add(k);
          const W = this.walls[k], dx = p.x - W.x, dz = p.z - W.z, out = dx * W.nx + dz * W.nz;
          if (out < 0 || out > R || p.y < W.y0 - R || p.y > W.y1 + R) continue;
          // (only walls you can see the front of, on buildings that are whole)
          const B = W.id > 1 ? blds[W.id - 2] : null;
          if (B && B.state && B.state !== 'ok') continue;
          const u = W.mat.userData, along = dx * W.ex + dz * W.ez, reach = Math.sqrt(Math.max(0, R2 - out * out));
          const i0 = Math.max(0, Math.floor((along - reach) / W.bw)), i1 = Math.min(W.nb - 1, Math.floor((along + reach) / W.bw));
          const j0 = Math.max(0, Math.floor((p.y - reach - W.y0) / W.fh)), j1 = Math.min(W.nf - 1, Math.floor((p.y + reach - W.y0) / W.fh));
          const sx = W.bw / (u.texW / 8), sy = W.fh / (u.texH / 8);
          m[0] = W.ex * sx;
          m[2] = W.ez * sx;
          m[5] = sy;
          m[8] = W.nx;
          m[10] = W.nz;
          for (let i = i0; i <= i1; i++)
            for (let j = j0; j <= j1; j++) {
              const y = W.y0 + j * W.fh, da = (i + 0.5) * W.bw - along, dy = y + W.fh / 2 - p.y;
              if (da * da + dy * dy + out * out > R2) continue;
              const c = u.cells[(7 - ((((W.row0 + j) % 8) + 8) % 8)) * 8 + ((W.first + i) % 8)];
              if (!c) continue;
              if (n >= this.cap) {
                over = true;
                continue;
              }
              m[12] = W.x + W.ex * i * W.bw;
              m[13] = y;
              m[14] = W.z + W.ez * i * W.bw;
              this.put(this.spec(W.mat, c), m);
              // its glass
              const w = (c.x1 - c.x0) * W.bw, h = (c.y1 - c.y0) * W.fh, ax = c.x0 * W.bw, ay = c.y0 * W.fh, o = n * 16, D = 0.15;
              pm[o] = W.ex * w;
              pm[o + 1] = 0;
              pm[o + 2] = W.ez * w;
              pm[o + 4] = 0;
              pm[o + 5] = h;
              pm[o + 6] = 0;
              pm[o + 8] = W.nx;
              pm[o + 9] = 0;
              pm[o + 10] = W.nz;
              pm[o + 12] = m[12] + W.ex * (ax + w / 2) - W.nx * D;
              pm[o + 13] = y + ay + h / 2;
              pm[o + 14] = m[14] + W.ez * (ax + w / 2) - W.nz * D;
              pm[o + 15] = 1;
              win[n * 4] = ax;
              win[n * 4 + 1] = ay;
              win[n * 4 + 2] = w;
              win[n * 4 + 3] = h;
              room[n * 4] = W.bw;
              room[n * 4 + 1] = W.fh;
              room[n * 4 + 2] = ((k * 7 + i * 13 + j * 31) % 997) * 0.37 + 1;
              room[n * 4 + 3] = c.blind;
              lit[n * 3] = c.lit[0];
              lit[n * 3 + 1] = c.lit[1];
              lit[n * 3 + 2] = c.lit[2];
              n++;
            }
        }
    if (over && R > 16) {
      // more windows than there is room for: begin a little closer
      this.R *= 0.88;
      return this.rebuild(p, blds);
    }
    this.U.uNear.value.set(p.x, p.y, p.z, R);
    this.count = n;
    if (n < this.cap * 0.6) this.R = Math.min(this.max, R * 1.08);
    const up = (im, k, attrs) => {
      im.count = k;
      im.visible = k > 0;
      for (const a of attrs) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, k * a.itemSize);
        a.needsUpdate = true;
      }
    };
    const g = P.geometry.attributes;
    up(P, n, [P.instanceMatrix, g.iWin, g.iRoom, g.iLit]);
    for (const S of this.specs.values()) if (S.im) up(S.im, S.n, [S.im.instanceMatrix]);
  }
}
