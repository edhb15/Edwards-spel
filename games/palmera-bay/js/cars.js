// Cars: nine body types (drawn up in carmodels.js), with less detail further away; traffic that keeps its lane, stops at red lights,
// queues and brakes for people, parked cars along the curbs, police cruisers with flashing light
// bars, car alarms, the car the player drives – and damage: smoke, fire, explosions and burnt wrecks.
import * as THREE from '../lib/three.min.js';
import { HARD, massOf } from './physics.js';
import { flakePaint, nearGlass } from './gloss.js';
import { GB } from './geo.js';
import { rng, clamp, lerp, damp, wrapAngle, R as RAND } from './util.js';
import { roadX, roadZ, NX, NZ, groundHeight, WATERLINE, clampWorld, onDeck, inPort } from './city.js';
import { mapEnd } from './layout.js';
import { laneNet } from './roads.js';
import { hillLanes } from './hills.js';
import * as T from './textures.js';
import { carModels, trimMaterial } from './carmodels.js';
import { local } from './places.js';

// ------------------------------------------------------------------ models
const WRECK = new THREE.Color(0, 0, 2), COP = new THREE.Color(0, 0, 1.25); // see the paint material
// how common they are (new kinds go last: the story asks for its cars by number)
const WEIGHTS = { sedan: 4, hatch: 3, suv: 3, sport: 1, van: 1, estate: 2, crossover: 3, muscle: 0, hyper: 0 }; // (0: only at the car dealers)
const KINDS = carModels(Object.keys(WEIGHTS));
const MODELS = Object.entries(WEIGHTS).map(([name, weight], i) => ({ name, weight, ...KINDS.cars[i] }));
const PAINT = ['#d9dad6', '#d9dad6', '#111214', '#111214', '#a9adb2', '#a9adb2', '#5d6166', '#1d2f55', '#8e1b1b', '#c9b99a', '#1f4a3a', '#7fb7d9', '#e9c22e', '#e26a2c', '#4fb8a8', '#e98fb0', '#2a4f8f', '#7a7f85'];

// plain coloured parts as trim (the police kit)
function asTrim(g0) {
  const g = g0.index ? g0.toNonIndexed() : g0, n = g.attributes.position.count, mat = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) mat.set([140, 76, 0, 0], i * 4);
  g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4, true));
  return g;
}

// the police look: white doors (in the paint material) with POLICE on them, a push bar and a light bar on the roof
function policeKit(m) {
  const g = new GB(true);
  const blk = new THREE.Color('#15171a'), hw = m.door, roof = m.bar + 0.005, rz = -0.3, zf = m.zf;
  // the push bar: two uprights and three bars across
  for (const x of [-0.36, 0.36]) g.box(x - 0.03, 0.26, zf - 0.06, x + 0.03, 0.78, zf + 0.07, blk);
  for (const y of [0.32, 0.52, 0.72]) g.box(-0.5, y - 0.025, zf + 0.03, 0.5, y + 0.025, zf + 0.08, blk);
  g.box(-0.62, roof - 0.05, rz - 0.13, 0.62, roof + 0.06, rz + 0.13, blk);
  const lamp = (x0, x1) => {
    const b = new GB(false);
    b.box(x0, roof + 0.06, rz - 0.12, x1, roof + 0.17, rz + 0.12);
    return b.geometry();
  };
  // the word on both doors, readable from each side
  const d = new GB(false);
  const ty0 = 0.52, ty1 = 0.8, tz0 = -0.62, tz1 = 0.62, x = hw + 0.012;
  d.quad([x, ty0, tz1], [x, ty0, tz0], [x, ty1, tz0], [x, ty1, tz1], [1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
  d.quad([-x, ty0, tz0], [-x, ty0, tz1], [-x, ty1, tz1], [-x, ty1, tz0], [-1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
  return { kit: asTrim(g.geometry()), red: lamp(-0.58, -0.03), blue: lamp(0.03, 0.58), decal: d.geometry() };
}
function policeText() {
  const c = T.canvas(512, 128);
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 128);
  g.fillStyle = '#16264a';
  g.font = '900 92px Arial Black, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('POLICE', 256, 68, 490);
  return T.tex(c, { repeat: false });
}

// ------------------------------------------------------------------ road network
class Path {
  constructor(pts) {
    this.pts = pts;
    this.len = [0];
    for (let i = 1; i < pts.length; i++) this.len.push(this.len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.length = this.len[this.len.length - 1];
    this.cars = [];
  }
  at(s, out) {
    s = clamp(s, 0, this.length);
    let i = 1;
    while (i < this.len.length - 1 && this.len[i] < s) i++;
    const a = this.pts[i - 1], b = this.pts[i];
    const t = (s - this.len[i - 1]) / (this.len[i] - this.len[i - 1] || 1);
    out.x = lerp(a[0], b[0], t);
    out.z = lerp(a[1], b[1], t);
    out.h = Math.atan2(b[0] - a[0], b[1] - a[1]);
    // (up on the highways the height and the slope come with it)
    out.y = a.length > 2 ? lerp(a[2], b[2], t) : undefined;
    out.up = a.length > 2 ? (b[2] - a[2]) / (this.len[i] - this.len[i - 1] || 1) : 0;
    return out;
  }
}

function buildNetwork() {
  const inter = (ix, iz) => [roadX(ix), roadZ(iz)];
  const lanes = new Map(); // "ix,iz>jx,jz"
  const key = (a, b) => a.join(',') + '>' + b.join(',');
  const nbrs = (ix, iz) => [[ix + 1, iz], [ix - 1, iz], [ix, iz + 1], [ix, iz - 1]].filter(([x, z]) => x >= 0 && x <= NX && z >= 0 && z <= NZ);
  for (let ix = 0; ix <= NX; ix++)
    for (let iz = 0; iz <= NZ; iz++)
      for (const nb of nbrs(ix, iz)) {
        const A = inter(ix, iz), Bp = inter(...nb);
        const dx = Math.sign(Bp[0] - A[0]), dz = Math.sign(Bp[1] - A[1]);
        const rx = -dz, rz = dx;
        const p0 = [A[0] + dx * 6 + rx * 1.75, A[1] + dz * 6 + rz * 1.75];
        const p1 = [Bp[0] - dx * 10.5 + rx * 1.75, Bp[1] - dz * 10.5 + rz * 1.75];
        const lane = new Path([p0, p1]);
        Object.assign(lane, { from: [ix, iz], to: nb, d: [dx, dz], axis: dz ? 'ns' : 'ew', turns: [], kind: 'lane' });
        lanes.set(key([ix, iz], nb), lane);
      }
  // the highways, their ramps and the avenues out to them (roads.js). Every lane is cut where a ramp leaves or
  // joins it; at the end of each piece `nexts` says where a car can go on.
  const hw = [];
  const piece = (pts, o) => {
    const p = Object.assign(new Path(pts), { kind: 'hw', turns: [], nexts: [] }, o);
    hw.push(p);
    return p;
  };
  const { lanes: long, joins } = laneNet(groundHeight);
  const cuts = new Map([...long.keys()].map((id) => [id, []]));
  // the nearest point of a lane to (x, z)
  const nearest = (id, x, z) => {
    let best = 0, bd = 1e9;
    long.get(id).pts.forEach((p, i) => {
      const d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
      if (d < bd) [bd, best] = [d, i];
    });
    return best;
  };
  for (const j of joins) {
    const a = j.pts[0], b = j.pts[j.pts.length - 1];
    cuts.get(j.from).push({ i: nearest(j.from, a[0], a[1]), j, leave: true });
    cuts.get(j.to).push({ i: nearest(j.to, b[0], b[1]), j });
  }
  for (const [id, L] of long) {
    const closed = L.closed, N = L.pts.length, end = closed ? N : N - 1;
    const at = new Set([0, end, ...cuts.get(id).map((c) => c.i)]);
    // (no piece longer than 200 m: a car only looks one piece ahead)
    let len = 0;
    for (let i = 1; i <= end; i++) {
      const p = L.pts[i % N], q = L.pts[i - 1];
      len += Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (at.has(i)) len = 0;
      else if (len > 190 && ![...at].some((c) => c > i && c < i + 5)) {
        at.add(i);
        len = 0;
      }
    }
    const marks = [...at].sort((a, b) => a - b), segs = [];
    for (let k = 0; k + 1 < marks.length; k++) {
      const pts = [];
      for (let i = marks[k]; i <= marks[k + 1]; i++) pts.push(L.pts[i % N]);
      segs.push(piece(pts, { speed: L.speed, id }));
    }
    segs.forEach((p, k) => (segs[k + 1] || closed) && p.nexts.push(segs[(k + 1) % segs.length]));
    const k0 = (i) => marks.indexOf(i % (closed ? N : 1e9));
    for (const c of cuts.get(id)) {
      if (c.leave) c.j.at = segs[(k0(c.i) - 1 + segs.length) % segs.length];
      else c.j.into = segs[k0(c.i) % segs.length];
    }
    if (L.town) {
      // where the avenue meets the town: cars out to it turn here, and cars in from it wait for the light
      const [k, e] = L.town, iz = e === 'N' ? 0 : NZ, dz = e === 'N' ? 1 : -1, off = [k, iz - dz], here = [k, iz];
      if (L.out) lanes.set(key(here, off), Object.assign(segs[0], { from: here, to: off, d: [0, -dz], axis: 'ns' }));
      else {
        const last = segs[segs.length - 1];
        lanes.set(key(off, here), Object.assign(last, { from: off, to: here, d: [0, dz], axis: 'ns', kind: 'lane', nexts: null }));
      }
    }
  }
  for (const j of joins) {
    const p = piece(j.pts, { speed: j.speed, ramp: true });
    j.at.nexts.push(p);
    p.nexts.push(j.into);
  }
  // up in the hills the cars go round and round their loop
  for (const pts of hillLanes()) {
    const segs = [];
    for (let k = 0; k < pts.length; k += 12) {
      const sp = [];
      for (let m = k; m <= Math.min(k + 12, pts.length); m++) sp.push(pts[m % pts.length]);
      const path = new Path(sp);
      Object.assign(path, { kind: 'hw', hill: true, turns: [], lane: 0 });
      segs.push(path);
    }
    segs.forEach((p, i) => (p.nexts = [segs[(i + 1) % segs.length]]));
    hw.push(...segs);
  }
  // turning paths through each intersection
  for (const lane of lanes.values()) {
    if (lane.kind !== 'lane') continue;
    const [bx, bz] = lane.to;
    const Bp = inter(bx, bz);
    const [dx, dz] = lane.d;
    const ways = nbrs(bx, bz);
    for (const nb of [[bx, -1], [bx, NZ + 1]]) if (Math.abs(nb[1] - bz) === 1 && lanes.has(key([bx, bz], nb))) ways.push(nb);
    for (const nb of ways) {
      if (nb[0] === lane.from[0] && nb[1] === lane.from[1] && ways.length > 1) continue;
      const out = lanes.get(key([bx, bz], nb));
      const [ex, ez] = out.d;
      const cross = dx * ez - dz * ex; // >0 left turn... (x right-handed: see below)
      const p0 = lane.pts[lane.pts.length - 1];
      const p1 = [Bp[0] - dx * 6 + -dz * 1.75, Bp[1] - dz * 6 + dx * 1.75];
      const p3 = out.pts[0].slice(0, 2);
      const pts = [p0, p1];
      if (ex === dx && ez === dz) pts.push(p3);
      else {
        // control point where the two lane lines meet
        const det = dx * -ez - dz * -ex;
        const tt = ((p3[0] - p1[0]) * -ez - (p3[1] - p1[1]) * -ex) / (det || 1);
        const c = [p1[0] + dx * tt, p1[1] + dz * tt];
        for (let k = 1; k <= 8; k++) {
          const t = k / 8, u = 1 - t;
          pts.push([u * u * p1[0] + 2 * u * t * c[0] + t * t * p3[0], u * u * p1[1] + 2 * u * t * c[1] + t * t * p3[1]]);
        }
      }
      const path = new Path(pts);
      const type = ex === dx && ez === dz ? 'straight' : cross > 0 ? 'right' : 'left';
      Object.assign(path, { kind: 'turn', inter: bx + ',' + bz, axis: lane.axis, type, out, from: lane });
      lane.turns.push(path);
    }
  }
  return { lanes: [...new Set([...lanes.values(), ...hw])], byKey: lanes, key };
}

// ------------------------------------------------------------------ the car system
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _o = {};
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _w = new THREE.Matrix4(), _w2 = new THREE.Matrix4(), _pm = new THREE.Matrix4(), _fr = new THREE.Frustum(), _sp = new THREE.Sphere(new THREE.Vector3(), 6);

const GRAVITY = 15; // for cars that fly (m/s²: a little more than real, it feels better)

// The point of a car's outline nearest to (x, z), and the way in from there: straight through its side, its nose or a corner
const _edge = { x: 0, z: 0, nx: 0, nz: 0 };
function edge(o, x, z) {
  const s = Math.sin(o.h), c = Math.cos(o.h), dx = x - o.x, dz = z - o.z, l = dx * c - dz * s, f = dx * s + dz * c, W = o.m.W / 2, L = o.m.L / 2;
  let pl = clamp(l, -W, W), pf = clamp(f, -L, L), nl = pl - l, nf = pf - f;
  const d = Math.hypot(nl, nf);
  if (d < 1e-3) {
    // (already inside: the nearest side)
    const side = W - Math.abs(l) < L - Math.abs(f);
    nl = side ? -Math.sign(l) || 1 : 0;
    nf = side ? 0 : -Math.sign(f) || 1;
    if (side) pl = -nl * W;
    else pf = -nf * L;
  } else {
    nl /= d;
    nf /= d;
  }
  return Object.assign(_edge, { x: o.x + pl * c + pf * s, z: o.z - pl * s + pf * c, nx: nl * c + nf * s, nz: -nl * s + nf * c });
}

export class Cars {
  constructor(scene, city, q) {
    this.scene = scene;
    this.city = city;
    this.q = q;
    this.cars = [];
    this.net = buildNetwork();
    this.cap = q.low ? 72 : 130; // room per body type (only the cars in view are drawn)
    this.time = 0;
    this.paint = new THREE.MeshPhysicalMaterial({ roughness: 0.4, metalness: 0.2, specularIntensity: 0.35, clearcoat: 1, clearcoatRoughness: 0.03 });
    // a burnt-out wreck (instance colour WRECK, blue above 1) is matt black and sooty, without the shine
    this.paint.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvCar = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n\tfloat burnt = step( 1.5, vColor.b );\n\tdiffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.022, 0.019, 0.017 ), burnt );\n\t// a police car (blue between 1 and 1.5): black, with white doors\n\tfloat cop = step( 1.1, vColor.b ) * ( 1.0 - burnt );\n\tfloat white = step( abs( vCar.z + 0.07 ), 0.93 ) * step( 0.5, abs( vCar.x ) ) * step( 0.33, vCar.y ) * step( vCar.y, 0.96 );\n\tdiffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.006, 0.008, 0.014 ), vec3( 0.82 ), white ), cop );')
        // racing stripes: 2 (white), 4 (black) or 6 (gold) on top of the red
        .replace('float burnt = step( 1.5, vColor.b );', 'float burnt = step( 1.5, vColor.b );\n\tfloat stripe = floor( vColor.r * 0.5 + 0.02 );\n\tif ( stripe > 0.5 ) {\n\t\tdiffuseColor.r = max( vColor.r - stripe * 2.0, 0.0 );\n\t\tfloat sx = abs( vCar.x );\n\t\tif ( sx > 0.07 && sx < 0.3 ) diffuseColor.rgb = stripe < 1.5 ? vec3( 0.86 ) : stripe < 2.5 ? vec3( 0.006 ) : vec3( 0.7, 0.4, 0.04 );\n\t}')
        .replace('#include <common>', '#include <common>\nvarying vec3 vCar;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mix( roughnessFactor, 0.9, burnt );')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor = mix( metalnessFactor, 0.1, burnt );')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n\tmaterial.clearcoat *= 1.0 - burnt;');
    };
    // (flakes in the colour, and reflections of the street: gloss.js)
    flakePaint(this.paint);
    this.glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0b1116, roughness: 0.04, metalness: 0.6 });
    nearGlass(this.glassMat);
    this.trimMat = trimMaterial(true);
    this.wheelMat = trimMaterial(false);
    this.all = []; // every mesh the cars are drawn with
    // instanced meshes that are filled anew for every picture, with the cars in view (see draw)
    const room = (m) => (m.weight ? this.cap : 16);
    const mk = (geo, mat, cap, shadow) => {
      const im = new THREE.InstancedMesh(geo, mat, cap);
      im.castShadow = shadow;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      im.visible = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(im);
      this.all.push(im);
      return im;
    };
    // per body type: its levels of detail, nearest first
    this.meshes = MODELS.map((m) => ({
      used: 0,
      cap: room(m),
      lods: m.lods.map((g) => {
        const l = { n: 0, body: mk(g.body, this.paint, room(m), true), glass: mk(g.glass, this.glassMat, room(m), true), trim: mk(g.trim, this.trimMat, room(m), false) };
        l.body.setColorAt(0, new THREE.Color(1, 1, 1));
        l.glow = new THREE.InstancedBufferAttribute(new Float32Array(room(m) * 2), 2).setUsage(THREE.DynamicDrawUsage);
        g.trim.setAttribute('iGlow', l.glow);
        return l;
      }),
    }));
    const wcap = this.cap * MODELS.length * 4;
    this.wheels = KINDS.wheels.map((w) => w.map((g) => ({ n: 0, mesh: mk(g, this.wheelMat, wcap, true) })));
    this.makePlates(mk);
    // taxi signs
    const tsg = new GB(true);
    tsg.box(-0.32, 0, -0.12, 0.32, 0.22, 0.12, new THREE.Color('#ffd23d'));
    this.taxiSigns = new THREE.InstancedMesh(tsg.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0x554400, roughness: 0.5 }), 12);
    for (let i = 0; i < 12; i++) this.taxiSigns.setMatrixAt(i, ZERO);
    this.taxiSigns.frustumCulled = false;
    scene.add(this.taxiSigns);
    this.taxiUsed = 0;
    // headlight pools on the road at night
    this.poolMat = new THREE.MeshBasicMaterial({ map: T.radial('rgba(255,236,200,1)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(5, 11).rotateX(-Math.PI / 2), this.poolMat, 80);
    for (let i = 0; i < 80; i++) this.pools.setMatrixAt(i, ZERO);
    this.pools.frustumCulled = false;
    this.pools.renderOrder = 3;
    scene.add(this.pools);
    // police cruisers: the extra parts and the light bar lamps
    const pk = policeKit(MODELS[0]);
    const kc = 12;
    const kmk = (geo, mat, shadow) => {
      const im = new THREE.InstancedMesh(geo, mat, kc);
      im.castShadow = shadow;
      im.frustumCulled = false;
      for (let i = 0; i < kc; i++) im.setMatrixAt(i, ZERO);
      scene.add(im);
      this.all.push(im);
      return im;
    };
    this.kit = kmk(pk.kit, this.wheelMat, false);
    this.lampMatR = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.lampRed = kmk(pk.red, this.lampMatR, false);
    this.lampBlue = kmk(pk.blue, this.lampMatR, false);
    for (let i = 0; i < kc; i++) {
      this.lampRed.setColorAt(i, new THREE.Color(0.3, 0.02, 0.02));
      this.lampBlue.setColorAt(i, new THREE.Color(0.02, 0.05, 0.3));
    }
    this.decal = kmk(pk.decal, new THREE.MeshStandardMaterial({ map: policeText(), alphaTest: 0.5, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }), false);
    this.kitCap = kc;
    this.kitUsed = 0;
  }

  // number plates: a sheet with sixteen different ones
  makePlates(mk) {
    const c = T.canvas(1024, 512), g = c.getContext('2d'), r = rng(4711);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
    const ch = () => L[Math.floor(r() * L.length)], num = () => Math.floor(r() * 10);
    for (let i = 0; i < 16; i++) {
      const x = (i % 4) * 256, y = Math.floor(i / 4) * 128;
      const sky = g.createLinearGradient(0, y, 0, y + 128);
      sky.addColorStop(0, '#ffd9b0');
      sky.addColorStop(0.45, '#fbf6ea');
      sky.addColorStop(1, '#f4f1e6');
      g.fillStyle = sky;
      g.fillRect(x, y, 256, 128);
      g.strokeStyle = '#27406b';
      g.lineWidth = 5;
      g.strokeRect(x + 5, y + 5, 246, 118);
      g.fillStyle = '#d0466b';
      g.font = 'bold 22px Arial, sans-serif';
      g.fillText(local('PALMERA BAY'), x + 128, y + 25);
      g.fillStyle = '#1b2f57';
      g.font = 'bold 66px Arial Narrow, Arial, sans-serif';
      g.fillText(`${ch()}${ch()}${ch()} ${num()}${num()}${num()}`, x + 128, y + 78, 222);
    }
    const mat = new THREE.MeshStandardMaterial({ map: T.tex(c, { repeat: false }), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float iPlate;').replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvMapUv = ( vMapUv + vec2( mod( iPlate, 4.0 ), 3.0 - floor( iPlate / 4.0 ) ) ) / 4.0;');
    };
    this.plateCap = 80;
    this.plates = mk(new THREE.PlaneGeometry(0.31, 0.155), mat, this.plateCap, false);
    this.plateNo = new THREE.InstancedBufferAttribute(new Float32Array(this.plateCap), 1).setUsage(THREE.DynamicDrawUsage);
    this.plates.geometry.setAttribute('iPlate', this.plateNo);
    // where they sit on every model: [front, rear]
    for (const m of MODELS) {
      m.plateM = [0, 2].map((k) => {
        const a = m.plate[k], b = m.plate[k + 1], s = k ? -1 : 1;
        const tilt = Math.atan2((a[2] - b[2]) * s, b[1] - a[1]);
        return new THREE.Matrix4().makeTranslation(0, a[1], a[2] + s * 0.012).multiply(new THREE.Matrix4().makeRotationY(k ? Math.PI : 0)).multiply(new THREE.Matrix4().makeRotationX(-tilt));
      });
    }
  }

  // (the last sedans are kept for the police, or the town's own cars would leave no room for them)
  alloc(modelIndex, police) {
    const set = this.meshes[modelIndex];
    if (set.used >= set.cap - (modelIndex === 0 && !police ? this.kitCap : 0)) return -1;
    return set.used++;
  }

  makeCar(modelIndex, colorHex, taxi = false, police = false) {
    const slot = this.alloc(modelIndex, police);
    if (slot < 0) return null;
    const m = MODELS[modelIndex];
    const car = {
      model: modelIndex, m, slot, x: 0, z: 0, y: 0, h: 0, v: 0, steer: 0, wheelRot: 0, pitch: 0, roll: 0, brake: 0, state: 'parked',
      path: null, s: 0, next: null, vmax: RAND.range(10.5, 14), wait: 0, honk: 0, color: colorHex, taxi, dirty: true,
      radius: m.W * 0.5, len: m.L, hp: 100, fuse: 0,
    };
    car.tint = new THREE.Color(colorHex);
    car.mat = new Float32Array(16); // where it stands, and its four wheels
    car.wheelMats = new Float32Array(64);
    car.glow = [0, 0];
    car.lod = 2;
    car.no = this.cars.length % 16; // number plate
    if (taxi && this.taxiUsed < 12) car.taxiSlot = this.taxiUsed++;
    this.cars.push(car);
    return car;
  }

  modelNamed(name) {
    return MODELS.findIndex((m) => m.name === name);
  }
  // a police cruiser (a sedan in navy and white)
  makePolice() {
    if (this.kitUsed >= this.kitCap) return null;
    const car = this.makeCar(0, '#0b1226', false, true);
    if (!car) return null;
    car.police = true;
    car.tint = COP.clone();
    car.kitSlot = this.kitUsed++;
    car.vmax = 12.5;
    return car;
  }

  // the car another player drives (online.js moves it): it is only shown here, so nothing hurts it or takes it
  netCar(modelIndex) {
    const car = this.makeCar(modelIndex, '#ffffff');
    if (car) Object.assign(car, { net: true, own: true, noSteal: true, state: 'net' });
    return car;
  }
  paintNet(car, hex, stripe, police, wreck) {
    Object.assign(car, { color: hex, stripe });
    car.tint = wreck ? WRECK : police ? COP : this.tintOf(car);
  }

  // take a car out of the world (kept for later) and put it back
  hide(car) {
    this.setPath(car, null);
    this.whole(car);
    Object.assign(car, { state: 'off', hidden: true, v: 0, siren: false, x: 1e5, z: 1e5, brake: 0 });
    if (car.kitSlot !== undefined) {
      for (const im of [this.kit, this.lampRed, this.lampBlue, this.decal]) im.setMatrixAt(car.kitSlot, ZERO);
      this.kitDirty = true;
    }
    if (car.taxiSlot !== undefined) {
      this.taxiSigns.setMatrixAt(car.taxiSlot, ZERO);
      this.taxiSigns.instanceMatrix.needsUpdate = true;
    }
  }
  // nothing left of what a hard hit did to it (physics.js)
  whole(car) {
    if (car.phys) this.phys.free(car);
    Object.assign(car, { pq: null, tipped: false, lost: 0, noSign: false, knocked: false, knockT: 0 });
  }
  show(car) {
    car.hidden = false;
    car.dirty = true;
    if (car.hp < 100 || car.state === 'wreck') this.repair(car);
  }

  // a new colour for a car (the story's cars)
  paintCar(car, hex, stripe = 0) {
    car.color = hex;
    car.stripe = stripe;
    if (car.state !== 'wreck') car.tint = this.tintOf(car);
    car.dirty = true;
  }

  tintOf(car) {
    const c = new THREE.Color(car.color);
    if (car.stripe) c.r += car.stripe * 2; // (see the paint material)
    return c;
  }

  // ------------------------------------------------------------------ damage, fire and wrecks
  // bullets and crashes: a car smokes below half, burns below a quarter and then blows up
  damage(car, dmg) {
    if (car.hidden || car.net || car.state === 'wreck' || dmg <= 0 || car.tough) return; // (tough: the cheat car, nothing bites on it)
    if (car.armor) dmg *= car.armor; // (an armoured car in the story takes less)
    const before = car.hp;
    car.hp = Math.max(0, car.hp - dmg);
    if (car.hp <= 0 && !car.fuse) car.fuse = 2.6 + Math.random();
    if (this.onDamage) this.onDamage(car, before);
  }
  wreck(car) {
    if (car.state === 'traffic') {
      this.setPath(car, null);
      car.wasTraffic = true;
    }
    Object.assign(car, { state: 'wreck', v: 0, brake: 0, siren: false, alarmT: 0, fuse: 0, hp: 0, wreckT: 0, doomed: false, dirty: true });
    car.tint = WRECK;
  }
  // The end of the map: the engine dies, the car brakes by itself until it stands still, and then it blows up
  // with you in it. Returns how hard it brakes (m/s²), or 0 when the car is not at the end of the map.
  // (it goes for every car, the cheat car too)
  worldEnd(car) {
    const E = mapEnd(car.x, car.z, Math.sin(car.h) * car.v, Math.cos(car.h) * car.v);
    if (!car.doomed) {
      if (E.left > E.near || E.v < 1) return 0; // (you can drive along the edge, or away from it)
      car.doomed = true;
      car.hp = Math.min(car.hp, 50); // it starts to smoke
      if (this.onDoomed) this.onDoomed(car);
    }
    if (Math.abs(car.v) < 0.6 && !car.fuse) {
      car.hp = Math.min(car.hp, 20); // fire
      car.fuse = 0.9;
    }
    return Math.max(4, E.v > 0 ? (E.v * E.v) / (2 * Math.max(1, E.left - 4)) : 0);
  }
  // the blast throws the car up in the air; it comes down tilted, sagging on burnt tyres
  blast(car) {
    if (this.phys && this.phys.boom(car)) return;
    Object.assign(car, { blastT: 0, blastP: (Math.random() - 0.5) * 0.5, blastR: (Math.random() - 0.5) * 0.6, blastH: (Math.random() - 0.5) * 0.5, lift: 0 });
  }
  jump(car, dt) {
    const t = (car.blastT += dt), T0 = 0.92, T1 = 0.29;
    let lift = 0, k = 0;
    if (t < T0) {
      lift = 4.5 * t - 4.9 * t * t;
      k = Math.sin((t / T0) * Math.PI);
      car.h += car.blastH * dt;
    } else if (t < T0 + T1) {
      const u = t - T0;
      lift = 1.4 * u - 4.9 * u * u;
      k = -0.25 * Math.sin((u / T1) * Math.PI);
    }
    const sag = Math.min(1, t / T0);
    car.lift = Math.max(0, lift) - 0.09 * sag;
    car.pitch = car.blastP * k + 0.02 * sag;
    car.roll = car.blastR * k + 0.035 * sag;
    car.dirty = true;
    if (t > T0 + T1) car.blastT = undefined;
  }
  repair(car) {
    if (car.pq) car.y = groundHeight(car.x, car.z, car.y);
    this.whole(car);
    car.hp = 100;
    car.fuse = 0;
    car.doomed = false;
    car.lift = 0;
    car.pitch = car.roll = 0;
    car.blastT = undefined;
    if (car.state === 'wreck') car.state = 'parked';
    car.tint = car.police ? COP.clone() : this.tintOf(car);
    car.dirty = true;
  }

  randomModel(r) {
    const tot = MODELS.reduce((a, m) => a + m.weight, 0);
    let x = r() * tot;
    for (let i = 0; i < MODELS.length; i++) {
      x -= MODELS[i].weight;
      if (x <= 0) return i;
    }
    return 0;
  }

  populate(playerPos) {
    const r = rng(99);
    // parked cars
    const spots = this.city.parking.slice();
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    const nParked = this.q.low ? 110 : 220;
    this.spots = spots.map((sp) => ({ x: sp.x, z: sp.z, rot: sp.rot, car: null }));
    let placed = 0;
    for (const sp of this.spots) {
      if (placed >= nParked) break;
      const mi = this.randomModel(r);
      const car = this.makeCar(mi, r.pick(PAINT));
      if (!car) continue;
      this.park(car, sp, r);
      placed++;
    }
    // traffic
    const nTraffic = this.q.low ? 20 : 40;
    for (let k = 0; k < nTraffic; k++) {
      const taxi = r() < 0.12;
      const car = this.makeCar(taxi ? 0 : this.randomModel(r), taxi ? '#f2c230' : r.pick(PAINT), taxi);
      if (!car) continue;
      car.state = 'traffic';
      this.placeOnLane(car, playerPos, r, true);
    }
  }

  park(car, sp, r) {
    if (car.spot) car.spot.car = null;
    this.whole(car);
    car.spot = sp;
    sp.car = car;
    car.x = sp.x;
    car.z = sp.z;
    car.h = sp.rot + (r() - 0.5) * 0.03;
    const fx = Math.sin(car.h) * 1.5, fz = Math.cos(car.h) * 1.5, a = groundHeight(car.x + fx, car.z + fz), b = groundHeight(car.x - fx, car.z - fz);
    car.y = (a + b) / 2;
    car.pitch = Math.atan2(b - a, 3);
    car.dirty = true;
  }
  // The town has far more parking places than cars. Parked cars you have left behind turn up again in the
  // streets you are coming to, out of sight: the streets are full everywhere, with few cars in all.
  moveParked(ctx) {
    const { x, z } = ctx.focus, IN = 230, OUT = 300, want = this.q.low ? 60 : 130;
    const untouched = (c) => c.state === 'parked' && c.spot && !c.hidden && !c.mine && !c.noSteal && !c.police && !c.alarmT && c.hp >= 100 && Math.abs(c.x - c.spot.x) + Math.abs(c.z - c.spot.z) < 0.01;
    let here = 0;
    const away = [];
    for (const c of this.cars) {
      if (c.spot && c.spot.car === c && !untouched(c)) {
        c.spot.car = c.spot = null; // somebody drove off in it (or hit it)
        continue;
      }
      if (!c.spot) continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < IN) here++;
      else if (d > OUT && !(ctx.inView && d < 500 && ctx.inView(c.x, c.z))) away.push(c);
    }
    if (here >= want || !away.length) return;
    const free = this.spots.filter((s) => !s.car && Math.abs(s.x - x) < IN && Math.abs(s.z - z) < IN && Math.hypot(s.x - x, s.z - z) > 45 && !(ctx.inView && ctx.inView(s.x, s.z)));
    for (let k = 0; k < 8 && free.length && away.length && here < want; k++, here++) {
      const s = free.splice(Math.floor(Math.random() * free.length), 1)[0];
      if (this.cars.some((c) => !c.hidden && Math.abs(c.x - s.x) + Math.abs(c.z - s.z) < 4)) continue;
      this.park(away.pop(), s, Math.random);
    }
  }

  placeOnLane(car, playerPos, r = Math.random, initial = false, avoidView = null) {
    // only lanes that come near the right distance (the town is big: random picks mostly miss)
    const lanes = this.net.lanes.filter((l) => {
      const a = l.pts[0], b = l.pts[l.pts.length - 1], mx = (a[0] + b[0]) / 2 - playerPos.x, mz = (a[1] + b[1]) / 2 - playerPos.z;
      return Math.hypot(mx, mz) < 230 + l.length / 2;
    });
    if (!lanes.length) return false;
    for (let tries = 0; tries < 40; tries++) {
      const lane = lanes[Math.floor(r() * lanes.length)];
      const s = 4 + r() * (lane.length - 12);
      lane.at(s, _o);
      const d = Math.hypot(_o.x - playerPos.x, _o.z - playerPos.z);
      if (initial ? d > 230 : d < 80 || d > 220) continue;
      if (avoidView && avoidView(_o.x, _o.z)) continue;
      if (lane.cars.some((c) => Math.abs(c.s - s) < 12)) continue;
      this.whole(car);
      this.setPath(car, lane, s);
      car.y = _o.y !== undefined ? _o.y : groundHeight(_o.x, _o.z);
      car.v = car.vmax * (lane.speed ? lane.speed * 0.8 : 0.7);
      return true;
    }
    return false;
  }

  setPath(car, path, s = 0) {
    if (car.path) {
      const i = car.path.cars.indexOf(car);
      if (i >= 0) car.path.cars.splice(i, 1);
    }
    car.path = path;
    car.s = s;
    if (path) {
      path.cars.push(car);
      if (path.kind === 'lane') {
        const opts = path.turns;
        const straight = opts.find((t) => t.type === 'straight');
        car.next = straight && Math.random() < 0.55 ? straight : opts[Math.floor(Math.random() * opts.length)];
      } else if (path.nexts) car.next = path.nexts[path.nexts.length > 1 && Math.random() < 0.35 ? 1 : 0]; // (1: the ramp)
      else car.next = path.out;
    }
  }

  // distance to the nearest thing ahead of a traffic car on its route
  gapAhead(car, ctx) {
    const far = car.path.speed > 1.5 ? 140 : 60;
    let best = far;
    const half = car.len / 2;
    const scan = (path, offset) => {
      for (const o of path.cars) {
        if (o === car) continue;
        const ds = o.s - (path === car.path ? car.s : -offset);
        if (path === car.path && ds <= 0) continue;
        const gap = (path === car.path ? ds : o.s + offset) - half - o.len / 2;
        if (gap < best) best = gap;
      }
    };
    scan(car.path, 0);
    const rest = car.path.length - car.s;
    if (car.next && rest < far) {
      scan(car.next, rest);
      if (car.next.kind === 'turn' && car.next.out && rest + car.next.length < 60) scan(car.next.out, rest + car.next.length);
    }
    // the light at the end of the lane
    if (car.path.kind === 'lane') {
      const [ix, iz] = car.path.to;
      const corner = (ix === 0 || ix === NX) && (iz === 0 || iz === NZ);
      const st = corner ? 'G' : this.city.phase(ix, iz)[car.path.axis];
      const stopGap = rest - half + 0.5;
      let stop = false;
      if (st === 'R') stop = true;
      else if (st === 'Y') stop = stopGap > (car.v * car.v) / (2 * 5) + 1;
      else {
        // green: wait while cross traffic is still in the box, and give way to oncoming cars when turning left
        const key = ix + ',' + iz;
        for (const o of this.cars) {
          if (o.state !== 'traffic' || !o.path || o.path.kind !== 'turn' || o.path.inter !== key) continue;
          if (o.path.axis !== car.path.axis && o.s < o.path.length - 2) stop = true;
        }
        if (car.next && car.next.type === 'left' && stopGap < 15) {
          const opp = this.net.byKey.get(this.net.key([ix + car.path.d[0], iz + car.path.d[1]], [ix, iz]));
          if (opp && opp.cars.some((o) => o.v > 1.5 && opp.length - o.s < 35 && o.next && o.next.type !== 'left')) {
            car.wait += ctx.dt;
            if (car.wait < 7) stop = true;
          }
        }
      }
      if (stop) best = Math.min(best, stopGap);
      else car.wait = 0;
    }
    // people and the player in front of the car
    const fx = Math.sin(car.h), fz = Math.cos(car.h);
    const check = (x, z, r2) => {
      const dx = x - car.x, dz = z - car.z;
      const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx);
      if (f > 0 && f < 16 && l < car.radius + r2 + 0.5) best = Math.min(best, f - half - 1.2);
    };
    if (ctx.player) check(ctx.player.x, ctx.player.z, 0.5);
    if (ctx.peds) for (const p of ctx.peds(car.x + fx * 8, car.z + fz * 8, 10)) check(p.x, p.z, 0.4);
    if (ctx.playerCar && ctx.playerCar !== car) check(ctx.playerCar.x, ctx.playerCar.z, ctx.playerCar.radius);
    // other traffic going roughly the same way (merges after turns)
    for (const o of this.cars) {
      if (o === car) continue;
      if ((o.phys || o.knocked) && !o.hidden && Math.abs(o.y - car.y) < 3) check(o.x, o.z, o.radius); // (a crash in the way)
      const cop = o.state === 'police'; // a police car chasing somebody: wait for it whichever way it points
      if (o.state !== 'traffic' && !cop) continue;
      const dx = o.x - car.x, dz = o.z - car.z;
      if (dx * dx + dz * dz > 400) continue;
      const dh = Math.abs(wrapAngle(o.h - car.h));
      if (dh > 1.1 && !cop) continue;
      const f = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx);
      if (f > 0 && l < car.radius + o.radius + 0.2) best = Math.min(best, f - half - o.len / 2);
    }
    return best;
  }

  update(dt, ctx) {
    ctx.dt = dt;
    this.time += dt;
    this.parkT = (this.parkT || 0) - dt;
    if (this.parkT <= 0 && this.spots && ctx.focus) {
      this.parkT = 0.4;
      this.moveParked(ctx);
    }
    for (const car of this.cars) {
      if (car.net) {
        car.dirty = true;
        continue;
      }
      if (car.state === 'traffic' && car.path) this.drive(car, dt, ctx);
      if (car.state === 'player' || car.state === 'police') car.dirty = true;
      if (car.alarmT > 0) car.alarmT -= dt;
      if (car.hidden) continue;
      // nobody at the wheel any more up in the air (the driver jumped, it blew up): it falls on by itself
      if (!car.drove && !car.pq) {
        if (car.air && car.state !== 'traffic') {
          const x0 = car.x, z0 = car.z;
          car.x += Math.sin(car.h) * car.v * dt;
          car.z += Math.cos(car.h) * car.v * dt;
          this.ride(car, dt, ctx, x0, z0);
          if (!car.air) car.v = 0;
          car.dirty = true;
        } else if (car.air || car.bump) {
          car.air = false;
          car.bump = 0;
          car.dirty = true;
        }
      }
      car.drove = false;
      // on fire: it gets worse by itself, then it blows up
      if (car.state !== 'wreck' && car.hp < 25) {
        car.hp = Math.max(0, car.hp - dt * 4);
        if (car.hp <= 0 && !car.fuse) car.fuse = 1.5;
      }
      if (car.fuse > 0) {
        car.fuse -= dt;
        if (car.fuse <= 0) {
          this.wreck(car);
          this.blast(car);
          if (this.onExplode) this.onExplode(car);
        }
      }
      if (car.blastT !== undefined) this.jump(car, dt);
      // burnt-out wrecks are towed away once nobody is looking (police cars: police.js)
      if (car.state === 'wreck' && !car.police) {
        car.wreckT += dt;
        const d = Math.hypot(car.x - ctx.focus.x, car.z - ctx.focus.z);
        if (car.wreckT > 25 && d > 60 && !ctx.inView(car.x, car.z)) {
          this.repair(car);
          if (car.fromTraffic || car.wasTraffic) {
            car.fromTraffic = true; // drives off again once you are far away (below)
            car.wasTraffic = false;
          }
        }
      }
    }
    // cars that were knocked about are fetched too, and drive on or stand somewhere else
    for (const car of this.cars) {
      if (!car.knocked || car.phys || car.hidden || car.state !== 'parked') continue;
      car.knockT = (car.knockT || 0) + dt;
      if (car.knockT < 15 || Math.hypot(car.x - ctx.focus.x, car.z - ctx.focus.z) < 60 || ctx.inView(car.x, car.z)) continue;
      const hurt = car.tipped || car.lost;
      if (!car.own && !car.mine && !car.police) {
        this.repair(car);
        if (this.placeOnLane(car, ctx.focus, Math.random, false, ctx.inView)) Object.assign(car, { state: 'traffic', fromTraffic: false });
        else car.fromTraffic = true;
      } else if (hurt) this.repair(car);
      else car.knocked = false;
    }
    // keep traffic around the player
    this._respawnT = (this._respawnT || 0) - dt;
    if (this._respawnT < 0) {
      this._respawnT = 0.5;
      for (const car of this.cars) {
        if (car.state === 'parked' && car.fromTraffic && !car.police) {
          // a car you took from the traffic and left somewhere: it drives on again once you are far away
          const d = Math.hypot(car.x - ctx.focus.x, car.z - ctx.focus.z);
          if (d > 140 && !ctx.inView(car.x, car.z) && this.placeOnLane(car, ctx.focus, Math.random, false, ctx.inView)) {
            car.state = 'traffic';
            car.fromTraffic = false;
          }
          continue;
        }
        if (car.state !== 'traffic' || car.police) continue;
        const d = Math.hypot(car.x - ctx.focus.x, car.z - ctx.focus.z);
        if (d > 260 || !car.path) this.placeOnLane(car, ctx.focus, Math.random, false, ctx.inView);
      }
    }
    this.render(ctx);
  }

  drive(car, dt, ctx) {
    const gap = this.gapAhead(car, ctx);
    let target = car.vmax * (car.path.speed || 1); // 85-115 km/h on the highway
    // slower ahead (a ramp, the town): brake in time
    if (car.path.speed && car.next && (car.next.speed || 1) < car.path.speed) target = Math.min(target, Math.sqrt((car.vmax * (car.next.speed || 1)) ** 2 + 5 * Math.max(0, car.path.length - car.s)));
    if (car.path.hill) target *= 0.75;
    if (car.path.kind === 'turn' && car.path.type !== 'straight') target = Math.min(target, 6.5);
    else if (car.path.kind === 'lane' && car.next && car.next.type !== 'straight' && car.path.length - car.s < 18) target = Math.min(target, 7.5);
    const vGap = Math.sqrt(Math.max(0, 2 * 4.2 * Math.max(0, gap - 1.5)));
    target = Math.min(target, vGap);
    const acc = target > car.v ? 2.2 : -7;
    const prev = car.v;
    car.v = clamp(car.v + acc * dt, Math.min(target, car.v), Math.max(target, car.v));
    if (car.v < 0) car.v = 0;
    car.brake = car.v < prev - 0.02 || car.v < 0.3 ? 1 : 0;
    // honk at someone standing in the way
    if (car.v < 0.2 && gap < 3 && ctx.player && Math.hypot(ctx.player.x - car.x, ctx.player.z - car.z) < 9) {
      car.honk += dt;
      if (car.honk > 2.5) {
        car.honk = -3;
        if (ctx.onHonk) ctx.onHonk(car);
      }
    } else car.honk = Math.max(0, car.honk - dt);
    car.s += car.v * dt;
    while (car.s > car.path.length) {
      const over = car.s - car.path.length;
      const nx = car.next;
      this.setPath(car, nx, over);
    }
    const ph = car.h;
    car.path.at(car.s, _o);
    car.x = _o.x;
    car.z = _o.z;
    car.h = _o.h;
    const turn = wrapAngle(car.h - ph) / Math.max(dt, 1e-3);
    car.roll = damp(car.roll, clamp(turn * car.v * 0.012, -0.05, 0.05), 5, dt);
    let slope = 0;
    if (_o.y !== undefined) {
      car.y = _o.y;
      slope = -Math.atan(_o.up);
    } else {
      // the slope under the wheels
      const fx = Math.sin(car.h) * 1.5, fz = Math.cos(car.h) * 1.5;
      const a = groundHeight(car.x + fx, car.z + fz, car.y), b = groundHeight(car.x - fx, car.z - fz, car.y);
      car.y = (a + b) / 2;
      slope = Math.atan2(b - a, 3);
    }
    car.pitch = damp(car.pitch, clamp(-(car.v - prev) / Math.max(dt, 1e-3) * 0.005, -0.03, 0.03) + slope, 7, dt);
    car.steer = clamp(turn * 0.35, -0.5, 0.5);
    car.wheelRot += (car.v * dt) / car.m.wheelR;
    car.dirty = true;
  }

  // ------------------------------------------------------------------ player driving
  // (a very fast car in small steps, or it could jump right through a wall between two pictures)
  playerDrive(car, dt, input, ctx) {
    const n = clamp(Math.ceil((Math.abs(car.v) * dt) / (Math.abs(car.v) > 60 ? 0.85 : 1.4)), 1, 9);
    for (let i = 0; i < n && (!i || car.state === 'player'); i++) this.driveStep(car, dt / n, input, ctx);
  }
  driveStep(car, dt, input, ctx) {
    const m = car.m;
    const doom = this.worldEnd(car);
    const thr = doom ? 0 : input.throttle, brk = doom ? 0 : input.brake, steerIn = input.steer;
    const fwd = car.v;
    // (a car from the dealer has a top speed and an engine of its own)
    const maxV = input.maxV || car.top || (m.name === 'sport' ? 44 : m.name === 'van' ? 26 : m.name === 'suv' ? 33 : 36);
    const accel = car.pull || (m.name === 'sport' ? 9 : m.name === 'van' ? 4.2 : 6), pullTo = car.top && !input.maxV ? maxV * 1.06 : maxV; // (so that it really gets there)
    let a = 0;
    if (thr > 0) a += (fwd < -0.5 ? 12 : accel * (1 - Math.pow(Math.max(0, fwd) / pullTo, 2))) * thr;
    if (brk > 0) a -= fwd > 0.5 ? (car.tough ? 40 : 14) * brk : 5 * brk;
    if (!thr && !brk) a -= Math.sign(fwd) * Math.min(Math.abs(fwd) / dt, 1.6 + Math.abs(fwd) * 0.03);
    if (input.handbrake) a -= Math.sign(fwd) * Math.min(Math.abs(fwd) / dt, 9);
    const onSand = car.x > 266 && !inPort(car.x, car.z) && !onDeck(car.x, car.z, car.y);
    if (onSand) a -= fwd * 0.6;
    if (doom) a = -Math.sign(fwd) * Math.min(Math.abs(fwd) / dt, doom);
    if (car.air) a = 0; // (no grip up in the air)
    car.v = car.air ? car.v : clamp(car.v + a * dt, -9, Math.max(maxV, car.v));
    car.brake = brk > 0 || input.handbrake || doom ? 1 : 0;
    const steerMax = 0.6 / (1 + Math.abs(car.v) / 14) / (1 + Math.max(0, Math.abs(car.v) - 36) / 24); // (calmer when it goes really fast)
    car.steer = damp(car.steer, -steerIn * steerMax, 8, dt);
    const wb = m.zA - m.zB;
    const yawRate = (car.v / wb) * Math.tan(car.steer) * (input.handbrake && Math.abs(car.v) > 6 ? 1.7 : 1) * (car.air ? 0.1 : 1);
    car.h += yawRate * dt;
    // slide a little when the handbrake is on
    car.slip = damp(car.slip || 0, input.handbrake && Math.abs(car.v) > 6 ? yawRate * 0.25 : 0, 3, dt);
    const dir = car.h - car.slip;
    // (put here from somewhere else since last time: straight down on the wheels)
    if (car.px === undefined || Math.abs(car.x - car.px) + Math.abs(car.z - car.pz) > 6) this.settle(car);
    const x0 = car.x, z0 = car.z;
    const nx = car.x + Math.sin(dir) * car.v * dt, nz = car.z + Math.cos(dir) * car.v * dt;
    car.x = nx;
    car.z = nz;
    // collisions: three circles along the car
    let hit = 0;
    const p = new THREE.Vector3();
    const fx = Math.sin(car.h), fz = Math.cos(car.h);
    const ram = this._ram || (this._ram = {});
    Object.assign(ram, { v: Math.abs(car.v), fx: fx * Math.sign(car.v || 1), fz: fz * Math.sign(car.v || 1), car });
    this.city.rammed = this.city.ramLoss = 0;
    let knock = null; // a car hit so hard that the physics takes it
    for (const off of [-m.L * 0.32, 0, m.L * 0.32]) {
      p.set(car.x + fx * off, 0, car.z + fz * off);
      const ox = p.x, oz = p.z;
      if (this.city.collide(p, car.radius * 0.95, car.y + 0.3, undefined, ram)) {
        const dx = p.x - ox, dz = p.z - oz;
        car.x += dx;
        car.z += dz;
        hit = Math.max(hit, Math.hypot(dx, dz));
      }
    }
    // other cars
    for (const o of this.cars) {
      if (o === car || o.hidden || Math.abs(o.y - car.y) > 2) continue; // (one can fly over the other)
      const dx = o.x - car.x, dz = o.z - car.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 49) continue;
      const ov = o.phys ? 0 : o.v || 0, P = this.phys;
      const free = !!P && P.can(o), rvx = Math.sin(dir) * car.v - Math.sin(o.h) * ov, rvz = Math.cos(dir) * car.v - Math.cos(o.h) * ov;
      let touched = false, deep = 0;
      for (const a1 of [-m.L * 0.3, m.L * 0.3]) for (const a2 of [-o.m.L * 0.3, o.m.L * 0.3]) {
        const ax = car.x + fx * a1, az = car.z + fz * a1;
        const bx = o.x + Math.sin(o.h) * a2, bz = o.z + Math.cos(o.h) * a2;
        const ddx = ax - bx, ddz = az - bz;
        const rr = car.radius + o.radius;
        const dd = Math.hypot(ddx, ddz);
        if (dd < rr && dd > 1e-4) {
          if (free && o.phys) {
            // pushing something that is already loose: heavy going, but you never get stuck on it
            const e = edge(o, ax, az), j = P.press(o, { x: e.x, y: o.y + 0.5, z: e.z }, e.nx, e.nz, Math.sin(dir) * car.v, Math.cos(dir) * car.v, massOf(car), rr - dd);
            if (o.phys.t > 0.1) car.v -= Math.sign(car.v) * Math.min(Math.abs(car.v) * 3 * dt, j / massOf(car));
            break;
          }
          const e = free ? edge(o, ax, az) : null, close = e ? rvx * e.nx + rvz * e.nz : 0; // how fast they meet, straight at the side that is hit
          if (free && (close > HARD || (o.tipped && Math.abs(car.v) > 1))) {
            if (rr - dd > deep) {
              deep = rr - dd;
              const n = Math.hypot(rvx, rvz) || 1, mx = e.nx * 0.7 + (rvx / n) * 0.3, mz = e.nz * 0.7 + (rvz / n) * 0.3, l = Math.hypot(mx, mz) || 1;
              knock = { o, v: Math.max(close, 1), dx: mx / l, dz: mz / l, x: e.x, y: o.y + 0.42, z: e.z, m: massOf(car), soft: close < HARD };
            }
            continue;
          }
          const push = (rr - dd) / dd;
          if (free && o.state === 'parked') {
            // a light touch: it moves over a bit
            p.set(o.x - ddx * push * 0.3, 0, o.z - ddz * push * 0.3);
            const qx = p.x, qz = p.z;
            if (!this.city.collide(p, o.radius * 0.9, o.y + 0.3)) {
              o.x = qx;
              o.z = qz;
              o.dirty = true;
            }
          }
          car.x += ddx * push * 0.7;
          car.z += ddz * push * 0.7;
          if (o.state === 'traffic') {
            o.v = 0;
            o.honk = 2.6;
          }
          hit = Math.max(hit, rr - dd);
          touched = true;
        }
      }
      if (knock && knock.o === o) {
        const v = Math.hypot(rvx, rvz), loss = P.car(o, knock);
        if (loss !== null) {
          // you lose what the other one gets
          const was = Math.abs(car.v);
          car.v *= 1 - loss;
          if (!knock.soft && ctx.onCrash) ctx.onCrash(Math.max(5, was));
          if (was > 15) this.damage(car, (was - 15) * 1.5);
          if (!knock.soft && ctx.onCarHit) ctx.onCarHit(o, v);
        }
        knock = null;
        continue;
      }
      if (touched && ctx.onCarHit) ctx.onCarHit(o, Math.abs(car.v - o.v * Math.cos(o.h - car.h)));
    }
    // keep out of the deep sea, and inside the world
    if (car.x > WATERLINE + 4 && !inPort(car.x, car.z) && !onDeck(car.x, car.z, car.y + 1)) {
      if (car.x > WATERLINE + 12) {
        // (off the causeway: the railing stops it)
        car.x = x0;
        car.z = z0;
      } else car.x = WATERLINE + 4;
      hit = Math.max(hit, 0.5);
    }
    const ox = car.x, oz = car.z;
    clampWorld(car);
    if (Math.abs(car.x - ox) + Math.abs(car.z - oz) > 0.01) hit = Math.max(hit, 0.5);
    // knocked something over: a jolt, and a little speed lost
    if (this.city.rammed) {
      car.v *= this.phys && this.phys.ready ? 1 - this.city.ramLoss : 0.86;
      if (ctx.onCrash && (!this.phys || !this.phys.ready || ram.v > 5)) ctx.onCrash(Math.abs(car.v) * 0.4);
    }
    if (hit > 0.02) {
      if (Math.abs(car.v) > 4 && ctx.onCrash) ctx.onCrash(Math.abs(car.v));
      // a big crash dents the car (two or three very fast ones and it catches fire)
      if (Math.abs(car.v) > 15 && hit > 0.1) this.damage(car, (Math.abs(car.v) - 15) * 3.5);
      car.v *= hit > 0.15 ? 0.35 : 0.8;
    }
    this.ride(car, dt, ctx, x0, z0, clamp(-a * 0.004, -0.04, 0.04), clamp(yawRate * car.v * 0.01, -0.07, 0.07));
    car.wheelRot += (car.v * dt) / m.wheelR;
    car.dirty = true;
    car.drove = true;
    car.px = car.x;
    car.pz = car.z;
  }

  // on the ground, standing still up and down
  settle(car) {
    car.y = groundHeight(car.x, car.z, car.y);
    car.vy = car.bump = car.slide = 0;
    car.air = false;
  }
  // Up and down: the car has a speed of its own that way. The wheels push it up when the ground rises, and
  // when the ground falls away faster than the car can drop (over a crest, off a cliff) it flies until it
  // lands. (x0, z0): where it was before this step; lean and tilt: from braking and cornering.
  ride(car, dt, ctx, x0, z0, lean = 0, tilt = 0) {
    const fx = Math.sin(car.h), fz = Math.cos(car.h), s = car.v < 0 ? -1 : 1, v = Math.abs(car.v), mx = fx * s, mz = fz * s;
    // the foot of a cliff is a wall, not a road
    if (v > 0.5 && groundHeight(car.x + mx * 1.2, car.z + mz * 1.2, car.y) - car.y > 0.3 + 1.2 * (1.2 + v * dt)) {
      car.x = x0;
      car.z = z0;
      if (v > 4 && ctx.onCrash) ctx.onCrash(v);
      if (v > 15) this.damage(car, (v - 15) * 3.5);
      car.v *= -0.2;
    }
    const g0 = groundHeight(x0, z0, car.y), gy = groundHeight(car.x, car.z, car.y);
    const down = Math.max(1, (v / 56) ** 2); // (wings: faster than 200 km/h it is pressed down, or every hill would be a take-off)
    car.vy = (car.vy || 0) - (car.air ? GRAVITY : GRAVITY * 2) * down * dt; // (the springs hold it down over small bumps)
    car.y += car.vy * dt;
    if (car.y <= gy) {
      let vg;
      if (car.air) {
        // landing: hard on the flat, softer on a slope that goes the same way
        vg = clamp((groundHeight(car.x + mx, car.z + mz, car.y) - groundHeight(car.x - mx, car.z - mz, car.y)) / 2, -2, 0.35) * v;
        const hard = vg - car.vy;
        if (hard > 6) vg += hard * 0.18; // it bounces
        if (hard > 10) {
          car.v *= 0.75;
          this.damage(car, Math.min(45, (hard - 10) * 3));
        }
        if (hard > 3 && ctx.onLand) ctx.onLand(hard);
        car.air = false;
      } else {
        // the slope it has just driven over (not the one in front: that is how it can leave the edge)
        vg = clamp((gy - groundHeight(car.x - mx * 2.5, car.z - mz * 2.5, car.y)) / 2.5, -2, 0.35) * v;
        if (dt > 0) vg = Math.max(vg, (gy - g0) / dt - 1);
        vg = Math.min(vg, 0.35 * v);
        // up a kerb: the springs take it
        const step = gy - g0 - Math.max(0, vg) * dt;
        if (step > 0.06) car.bump = Math.max(-0.4, (car.bump || 0) - step);
      }
      car.y = gy;
      car.vy = vg;
    } else if (car.y - gy > 0.2) car.air = true;
    car.bump = damp(car.bump || 0, 0, 12, dt);
    if (car.air) {
      // the nose follows the way it is falling
      car.pitch = damp(car.pitch, clamp(Math.atan2(-car.vy, Math.max(v, 4)) * 0.9, -0.5, 1.15) * s, 2.2, dt);
      car.roll = damp(car.roll, 0, 1, dt);
      return;
    }
    const up = (groundHeight(car.x + fx * 1.6, car.z + fz * 1.6, car.y) - groundHeight(car.x - fx * 1.6, car.z - fz * 1.6, car.y)) / 3.2;
    car.pitch = damp(car.pitch, lean + clamp(Math.atan(-up), -1.1, 1.1), 6, dt);
    car.roll = damp(car.roll, tilt, 6, dt);
    // too steep to stand on: it rolls down, or slides if it stands across
    if (Math.abs(up) > 0.4) car.v = clamp(car.v - 9.8 * Math.sin(Math.atan(up)) * dt, -20, Math.max(62, car.top || 0));
    const lx = fz, lz = -fx, side = (groundHeight(car.x + lx * 1.2, car.z + lz * 1.2, car.y) - groundHeight(car.x - lx * 1.2, car.z - lz * 1.2, car.y)) / 2.4;
    if (Math.abs(side) > 0.7) {
      car.slide = Math.min(8, (car.slide || 0) + 8 * dt);
      car.x -= lx * Math.sign(side) * car.slide * dt;
      car.z -= lz * Math.sign(side) * car.slide * dt;
    } else car.slide = 0;
  }

  takeFromTraffic(car) {
    this.setPath(car, null);
    car.state = 'player';
  }

  nearestCar(x, z, maxD) {
    let best = null, bd = maxD;
    for (const c of this.cars) {
      if (c.phys || c.tipped || c.lost || c.state === 'player' || c.state === 'wreck' || c.hidden || c.show || c.net) continue;
      const d = Math.hypot(c.x - x, c.z - z) - c.m.W * 0.5;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  render(ctx) {
    const night = ctx.night || 0;
    let pool = 0;
    const cl = this._c || (this._c = new THREE.Color());
    const flash = (this.time * 2.4) % 1;
    for (const car of this.cars) {
      if (car.hidden) continue;
      const moving = car.state !== 'parked' && car.state !== 'wreck';
      const dead = car.state === 'wreck';
      if (car.dirty) {
        car.dirty = car.state !== 'parked' && car.state !== 'wreck';
        _p.set(car.x, car.y + (car.lift || 0) + (car.bump || 0), car.z);
        if (car.pq) _q.copy(car.pq); // (knocked about: physics.js)
        else _q.setFromEuler(_e.set(car.pitch, car.h, car.roll));
        _m.compose(_p, _q, _s);
        _m.toArray(car.mat);
        if (car.taxiSlot !== undefined) {
          const top = car.m.cabin[1][1] + 0.02;
          const tm = new THREE.Matrix4().makeTranslation(0, top, -0.2);
          this.taxiSigns.setMatrixAt(car.taxiSlot, car.noSign ? ZERO : tm.premultiply(_m));
          this.taxiSigns.instanceMatrix.needsUpdate = true;
        }
        if (car.kitSlot !== undefined) {
          for (const im of [this.kit, this.lampRed, this.lampBlue, this.decal]) im.setMatrixAt(car.kitSlot, _m);
          this.kitDirty = true;
        }
        const m = car.m;
        const ws = m.wheelR / 0.34, track = m.track;
        let k = 0;
        for (const [zx, front] of [[m.zA, true], [m.zB, false]])
          for (const sx of [-1, 1]) {
            // (the wheels on the right are turned round, so that the rim faces out)
            const turn = sx < 0 ? Math.PI : 0;
            _w.makeRotationY((front ? car.steer : 0) + turn).multiply(_w2.makeRotationX(turn ? -car.wheelRot : car.wheelRot));
            _w.premultiply(_w2.makeTranslation(sx * track, m.wheelR, zx));
            _w.multiply(_w2.makeScale(1, ws, ws)).premultiply(_m);
            if (car.lost & (1 << (k / 16))) _w.copy(ZERO); // (came off)
            _w.toArray(car.wheelMats, k);
            k += 16;
          }
      }
      // lights (a car alarm blinks them all)
      const blink = car.alarmT > 0 ? ((car.alarmT * 2.5) % 1 < 0.5 ? 3 : 0.15) : 0;
      const lit = dead ? 0.02 : blink || (moving ? 0.6 + night * 3.2 : 0.35);
      const br = dead ? 0.02 : blink || (car.brake && moving ? 3.2 : moving ? 0.6 + night * 1.2 : 0.25);
      car.glow[0] = dead ? -1 : lit;
      car.glow[1] = br;
      if (car.kitSlot !== undefined) {
        // red and blue, flashing in turns while the siren is on
        let r = 0.22, b = 0.22;
        if (car.siren) {
          const k = flash < 0.5 ? flash * 2 : flash * 2 - 1, on = k < 0.22 || (k > 0.4 && k < 0.62) ? 3 : 0.22;
          if (flash < 0.5) (r = on), (b = 0.12);
          else (b = on), (r = 0.12);
        }
        this.lampRed.setColorAt(car.kitSlot, cl.setRGB(r, r * 0.04, r * 0.04));
        this.lampBlue.setColorAt(car.kitSlot, cl.setRGB(b * 0.05, b * 0.2, b));
      }
      if (moving && night > 0.05 && pool < 80) {
        const fx = Math.sin(car.h), fz = Math.cos(car.h);
        const px = car.x + fx * (car.m.L / 2 + 5), pz = car.z + fz * (car.m.L / 2 + 5), py = groundHeight(px, pz, car.y);
        _p.set(px, py + 0.04, pz);
        _q.setFromEuler(_e.set(clamp(Math.atan2(car.y - py, car.m.L / 2 + 5), -0.3, 0.3), car.h, 0));
        this.pools.setMatrixAt(pool++, _m.compose(_p, _q, _s));
      }
    }
    for (let i = pool; i < (this._lastPool || 80); i++) this.pools.setMatrixAt(i, ZERO);
    this._lastPool = pool;
    this.pools.instanceMatrix.needsUpdate = true;
    this.poolMat.opacity = night * 0.45;
    if (this.kitDirty) for (const im of [this.kit, this.lampRed, this.lampBlue, this.decal]) im.instanceMatrix.needsUpdate = true;
    this.kitDirty = false;
    if (this.kitUsed) this.lampRed.instanceColor.needsUpdate = this.lampBlue.instanceColor.needsUpdate = true;
  }

  // Just before the picture is drawn: line up the cars in view, each with the detail its size on the
  // screen needs (a zoomed-in sight brings cars closer). Cars behind you stay if their shadow could show.
  draw(camera) {
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _fr.setFromProjectionMatrix(_pm);
    const cp = camera.position, zoom = Math.tan((camera.fov * Math.PI) / 360) / 0.6;
    const D = this.q.low ? [9, 32] : this.q.bloom ? [17, 60] : [13, 45];
    for (const set of this.meshes) for (const l of set.lods) l.n = 0;
    for (const w of this.wheels) for (const l of w) l.n = 0;
    const far = (this.q.low ? 260 : 460) + Math.max(0, cp.y - groundHeight(cp.x, cp.z) - 20) * 2; // (tiny specks further off)
    let plates = 0;
    for (const car of this.cars) {
      if (car.hidden) continue;
      _sp.center.set(car.x, car.y + (car.lift || 0) + 0.8, car.z);
      const d = _sp.center.distanceTo(cp);
      if (d > 40 && (d * zoom > far || !_fr.intersectsSphere(_sp))) continue;
      // (a little slack, so that a car at the limit doesn't flicker between two levels)
      const e = d * zoom, lod = e < D[0] * (car.lod < 1 ? 1.12 : 1) ? 0 : e < D[1] * (car.lod < 2 ? 1.12 : 1) ? 1 : 2;
      car.lod = lod;
      const lods = this.meshes[car.model].lods, l = lods[Math.min(lod, lods.length - 1)];
      const i = l.n++, o = i * 16;
      l.body.instanceMatrix.array.set(car.mat, o);
      l.glass.instanceMatrix.array.set(car.mat, o);
      l.trim.instanceMatrix.array.set(car.mat, o);
      car.tint.toArray(l.body.instanceColor.array, i * 3);
      l.glow.array.set(car.glow, i * 2);
      const ws = this.wheels[car.m.rim], w = ws[Math.min(lod, ws.length - 1)];
      w.mesh.instanceMatrix.array.set(car.wheelMats, w.n * 16);
      w.n += 4;
      if (lod < 2 && car.state !== 'wreck')
        for (const pm of car.m.plateM) {
          if (plates >= this.plateCap) break;
          this.plateNo.array[plates] = car.no;
          _w.fromArray(car.mat).multiply(pm).toArray(this.plates.instanceMatrix.array, plates++ * 16);
        }
    }
    const fill = (im, n, attrs) => {
      im.count = n;
      im.visible = n > 0;
      if (!n) return;
      for (const [a, size] of attrs) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * size);
        a.needsUpdate = true;
      }
    };
    for (const set of this.meshes)
      for (const l of set.lods) {
        fill(l.body, l.n, [[l.body.instanceMatrix, 16], [l.body.instanceColor, 3]]);
        fill(l.glass, l.n, [[l.glass.instanceMatrix, 16]]);
        fill(l.trim, l.n, [[l.trim.instanceMatrix, 16], [l.glow, 2]]);
      }
    for (const w of this.wheels) for (const l of w) fill(l.mesh, l.n, [[l.mesh.instanceMatrix, 16]]);
    fill(this.plates, plates, [[this.plates.instanceMatrix, 16], [this.plateNo, 1]]);
  }
}
