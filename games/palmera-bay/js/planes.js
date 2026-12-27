// Planes at Palmera Bay International. Airliners board at the gates, push back, taxi out, take off
// to the north and swing round over the town; others come in from the south, land and taxi to a free
// gate. Light aircraft wait by the hangars. Climb into any of them (it is stealing) and fly it.
// At Fort Palmera, the air force base, fighter jets stand on the apron with six bombs each under
// their wings: fast, nimble, and the bombs fall like real ones (they keep the plane's speed and
// drop in an arc; a ring on the ground shows where they will land). More are fitted in flight.
import * as THREE from '../lib/three.min.js';
import { GB, col } from './geo.js';
import { AP, DESTINATIONS } from './airport.js';
import { groundHeight, onPier, WATER_Y, WATERLINE } from './city.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, rng } from './util.js';

const G = 9.81;
const EAST = Math.PI / 2; // headings: forward is (sin h, cos h)
const FAR = 3300; // past this a flying plane is turned back toward town
// how each kind flies (speeds in m/s)
export const SPECS = {
  jet: { L: 37, span: 34.4, mid: 4, r: 2, vr: 62, stall: 50, vmax: 128, thrust: 3.4, brake: 4.5, steer: 0.32, cam: 46, crew: 'airliner' },
  light: { L: 8.6, span: 11, mid: 1.45, r: 0.7, vr: 25, stall: 20, vmax: 64, thrust: 2.8, brake: 4, steer: 0.75, cam: 15, crew: 'light aircraft' },
  fighter: { L: 15.5, span: 10, mid: 1.95, r: 1.0, vr: 58, stall: 46, vmax: 250, thrust: 15, brake: 7, steer: 0.55, cam: 22, crew: 'fighter jet', roll: 2.7, pitch: 0.95, turn: 2.1, bank: 1.35 },
};
export const BOMBS = 6; // under the wings of a fighter
const BOMB_AT = [[1.9, 1.12, -0.5], [-1.9, 1.12, -0.5], [2.85, 1.18, -1.0], [-2.85, 1.18, -1.0], [3.8, 1.24, -1.5], [-3.8, 1.24, -1.5]];
const AIRLINES = [
  { name: 'Palmera Air', code: 'PA', tail: '#0f8f8a', stripe: '#ff4f8b', belly: '#c9ced3' },
  { name: 'Coral Airways', code: 'CW', tail: '#e0603a', stripe: '#e0603a', belly: '#d7d9db' },
  { name: 'Bluewave', code: 'BW', tail: '#1f5fb8', stripe: '#1f5fb8', belly: '#1f5fb8' },
];

// ------------------------------------------------------------------ shapes
// a smooth tube from stations [z, centre y, radius] (nose first); colour by (z, angle from the top)
function tube(g, st, seg, colorAt) {
  const rings = st.map(([z, yc, r]) => {
    const ring = [];
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      ring.push([Math.sin(a) * r, yc + Math.cos(a) * r, z, Math.sin(a), Math.cos(a), a]);
    }
    return ring;
  });
  for (let i = 0; i < rings.length - 1; i++)
    for (let k = 0; k < seg; k++) {
      const A = rings[i][k], B = rings[i][k + 1], C = rings[i + 1][k + 1], D = rings[i + 1][k];
      const am = (A[5] + B[5]) / 2;
      const c = colorAt((A[2] + D[2]) / 2, Math.acos(Math.cos(am)), Math.sin(am));
      const o = g.count;
      for (const P of [A, B, C, D]) g.vert(P[0], P[1], P[2], P[3], P[4], 0, 0, 0, c);
      g.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
}
// a flat slab (wing, tail): root and tip edges given as [x, y, zLeading, zTrailing], thickness at both
function slab(g, root, tip, t0, t1, c, cEdge = c) {
  const [xr, yr, lr, tr] = root, [xt, yt, lt, tt] = tip;
  const up = [0, 1, 0], dn = [0, -1, 0];
  const s = Math.sign(xt - xr) || 1;
  g.face([xr, yr + t0 / 2, lr], [xt, yt + t1 / 2, lt], [xt, yt + t1 / 2, tt], [xr, yr + t0 / 2, tr], up, c);
  g.face([xr, yr - t0 / 2, lr], [xr, yr - t0 / 2, tr], [xt, yt - t1 / 2, tt], [xt, yt - t1 / 2, lt], dn, c);
  g.face([xr, yr - t0 / 2, lr], [xt, yt - t1 / 2, lt], [xt, yt + t1 / 2, lt], [xr, yr + t0 / 2, lr], [0, 0, 1], cEdge);
  g.face([xr, yr - t0 / 2, tr], [xr, yr + t0 / 2, tr], [xt, yt + t1 / 2, tt], [xt, yt - t1 / 2, tt], [0, 0, -1], c);
  g.face([xt, yt - t1 / 2, lt], [xt, yt - t1 / 2, tt], [xt, yt + t1 / 2, tt], [xt, yt + t1 / 2, lt], [s, 0, 0], c);
}
// a vertical fin: root and tip [y, zLeading, zTrailing] at x = 0
function fin(g, root, tip, t, c) {
  const [yr, lr, tr] = root, [yt, lt, tt] = tip;
  for (const s of [-1, 1]) g.face([s * t, yr, lr], [s * t * 0.4, yt, lt], [s * t * 0.4, yt, tt], [s * t, yr, tr], [s, 0, 0], c);
  g.face([-t, yr, lr], [t, yr, lr], [t * 0.4, yt, lt], [-t * 0.4, yt, lt], [0, 0.3, 1], c);
  g.face([-t * 0.4, yt, lt], [t * 0.4, yt, lt], [t * 0.4, yt, tt], [-t * 0.4, yt, tt], [0, 1, 0], c);
}
const _q = new THREE.Quaternion(), _u = new THREE.Vector3(0, 1, 0), _dv = new THREE.Vector3(), _fwd = new THREE.Vector3(0, 0, 1);
// a round rod from p to q
function rod(g, p, q, r, c, seg = 6) {
  _dv.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
  const len = _dv.length();
  _q.setFromUnitVectors(_u, _dv.normalize());
  const geo = new THREE.CylinderGeometry(r, r, len, seg, 1, true);
  const m = new THREE.Matrix4().compose(new THREE.Vector3((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), _q, new THREE.Vector3(1, 1, 1));
  g.addGeometry(geo, m, c);
}
function wheel(g, x, y, z, r, w, c) {
  const geo = new THREE.CylinderGeometry(r, r, w, 12).rotateZ(Math.PI / 2);
  g.addGeometry(geo, new THREE.Matrix4().makeTranslation(x, y, z), c);
}
function cylZ(g, x, y, z0, z1, r0, r1, c, seg = 14) {
  const geo = new THREE.CylinderGeometry(r1, r0, Math.abs(z1 - z0), seg, 1, false).rotateX(Math.PI / 2);
  g.addGeometry(geo, new THREE.Matrix4().makeTranslation(x, y, (z0 + z1) / 2), c);
}

function jetGeometry(L) {
  const body = new GB(true), gear = new GB(true), lights = new GB(true);
  const white = col('#f3f4f6'), belly = col(L.belly), tail = col(L.tail), stripe = col(L.stripe), glass = col('#1d2730');
  const metal = col('#c9ced2'), dark = col('#2b2f33'), tyre = col('#1b1b1b');
  tube(body, [
    [18.6, 3.72, 0], [18.35, 3.76, 0.55], [17.8, 3.84, 1.05], [16.9, 3.92, 1.5], [15.7, 3.98, 1.82], [14.2, 4, 2], [8, 4, 2], [-6, 4, 2],
    [-9, 4.16, 1.86], [-12, 4.48, 1.5], [-15, 4.86, 1.02], [-17.4, 5.25, 0.52], [-18.6, 5.45, 0.14],
  ], 18, (z, u, side) => {
    if (z > 15.5 && z < 17.4 && u > 0.55 && u < 1.25) return glass; // the cockpit windows
    if (u > 1.95) return belly;
    if (u > 1.68 && u < 1.86 && z < 14.5 && z > -13) return stripe;
    if (z < -12 && u < 0.8) return tail;
    return white;
  });
  // passenger windows and doors
  for (const s of [-1, 1]) {
    const x = s * 2.01;
    for (let z = 12.2; z > -7; z -= 0.56) {
      if (Math.abs(z - 2) < 1.2) continue; // over the wing: emergency exits
      body.face([x, 4.28, z], [x, 4.28, z - 0.26], [x, 4.66, z - 0.26], [x, 4.66, z], [s, 0, 0], glass);
    }
    for (const z of [13.6, -8.6]) body.face([x * 1.002, 2.9, z], [x * 1.002, 2.9, z - 0.95], [x * 1.002, 4.95, z - 0.95], [x * 1.002, 4.95, z], [s, 0, 0], col('#d9dde0'));
  }
  // wings with a little sweep and dihedral, winglets
  for (const s of [-1, 1]) {
    slab(body, [s * 1.6, 2.75, 3.2, -4.8], [s * 17.2, 3.95, -5.3, -7.4], 0.55, 0.15, metal, white);
    body.face([s * 17.2, 3.95, -5.3], [s * 17.2, 3.95, -7.4], [s * 17.5, 5.5, -7.9], [s * 17.5, 5.5, -6.9], [s, 0, 0], tail);
    body.face([s * 17.2, 3.95, -5.3], [s * 17.5, 5.5, -6.9], [s * 17.5, 5.5, -7.9], [s * 17.2, 3.95, -7.4], [-s, 0, 0], tail);
    // engine under the wing on a pylon
    const ex = s * 6.3;
    cylZ(body, ex, 1.95, 4.8, 0.1, 1.08, 0.82, col('#dfe3e6'));
    body.face([ex - 0.9, 1.95 - 0.9, 4.81], [ex + 0.9, 1.95 - 0.9, 4.81], [ex + 0.9, 1.95 + 0.9, 4.81], [ex - 0.9, 1.95 + 0.9, 4.81], [0, 0, 1], dark);
    cylZ(body, ex, 1.95, 0.1, -0.9, 0.82, 0.45, metal, 10);
    body.box(ex - 0.18, 2.8, -1.8, ex + 0.18, 3.1, 2.8, metal);
    lights.ball(s * 17.25, 3.95, -5.9, 0.16, 0.16, 0.16, col(s > 0 ? '#ff2a2a' : '#2aff5a'));
  }
  lights.ball(0, 5.5, -18.6, 0.14, 0.14, 0.14, col('#ffffff'));
  // tailplane and fin
  for (const s of [-1, 1]) slab(body, [s * 0.8, 5.05, -13.1, -16.6], [s * 6.5, 5.5, -16.1, -17.9], 0.32, 0.1, white);
  fin(body, [5.6, -10.6, -17.6], [11.5, -15.6, -18.4], 0.18, tail);
  // landing gear (it folds away in flight)
  rod(gear, [0, 2.2, 14.5], [0, 0.5, 14.6], 0.13, metal);
  for (const s of [-1, 1]) wheel(gear, s * 0.32, 0.5, 14.6, 0.5, 0.3, tyre);
  for (const s of [-1, 1]) {
    rod(gear, [s * 3.1, 2.7, -0.9], [s * 3.1, 0.65, -0.9], 0.18, metal);
    for (const z of [-0.3, -1.5]) for (const w of [-0.38, 0.38]) wheel(gear, s * 3.1 + w, 0.62, z, 0.62, 0.34, tyre);
  }
  return { body: body.geometry(), gear: gear.geometry(), lights: lights.geometry() };
}

function lightGeometry(c1, c2) {
  const body = new GB(true), lights = new GB(true), prop = new GB(true);
  const white = col('#f4f4f1'), a = col(c1), b = col(c2), glass = col('#25313b'), tyre = col('#1b1b1b'), metal = col('#b9bec2');
  tube(body, [
    [4.25, 1.45, 0], [4.15, 1.45, 0.3], [3.95, 1.46, 0.5], [3.4, 1.46, 0.6], [2.6, 1.5, 0.64], [1.6, 1.6, 0.7], [0.2, 1.62, 0.7],
    [-1, 1.62, 0.6], [-2.4, 1.64, 0.42], [-3.8, 1.68, 0.24], [-4.4, 1.72, 0.08],
  ], 12, (z, u) => {
    if (z < 2.4 && z > -0.6 && u < 1.35) return glass;
    if (u > 1.5 && u < 1.85 && z < 2.6) return a;
    if (z > 2.6) return b;
    return white;
  });
  for (const s of [-1, 1]) {
    slab(body, [s * 0.3, 2.28, 1.0, -0.55], [s * 5.5, 2.36, 0.95, -0.45], 0.14, 0.1, white);
    body.face([s * 5.5, 2.31, 0.95], [s * 5.5, 2.31, -0.45], [s * 5.51, 2.41, -0.45], [s * 5.51, 2.41, 0.95], [s, 0, 0], a);
    rod(body, [s * 0.55, 1.05, 0.25], [s * 2.8, 2.22, 0.25], 0.035, metal);
    slab(body, [s * 0.1, 1.78, -3.6, -4.3], [s * 1.75, 1.8, -3.85, -4.35], 0.08, 0.05, white);
    lights.ball(s * 5.52, 2.33, 0.3, 0.07, 0.07, 0.07, col(s > 0 ? '#ff2a2a' : '#2aff5a'));
  }
  fin(body, [1.8, -2.9, -4.4], [3.0, -3.9, -4.45], 0.05, a);
  // fixed landing gear
  for (const s of [-1, 1]) {
    rod(body, [s * 0.45, 1.0, 0.1], [s * 1.15, 0.3, 0.0], 0.04, metal);
    wheel(body, s * 1.15, 0.28, 0, 0.28, 0.16, tyre);
  }
  rod(body, [0, 0.95, 3.0], [0, 0.24, 2.9], 0.035, metal);
  wheel(body, 0, 0.24, 2.9, 0.24, 0.12, tyre);
  // the propeller (turns round its own axis at z = 0)
  cylZ(prop, 0, 0, 0.25, 0, 0.02, 0.17, b, 10);
  for (const s of [-1, 1]) prop.box(-0.06, 0, -0.03, 0.06, s * 0.95, 0.03, col('#2a2a2a'));
  return { body: body.geometry(), lights: lights.geometry(), prop: prop.geometry() };
}

// a fighter: a slim body with the canopy far forward, intakes on the sides, cropped delta wings,
// a single fin, the afterburner nozzle at the back; pylons under the wings for the bombs
function fighterGeometry() {
  const body = new GB(true), gear = new GB(true), lights = new GB(true), flame = new GB(true);
  const grey = col('#7d8790'), light = col('#9aa3ab'), dark = col('#3b4147'), glass = col('#1a232b'), metal = col('#c9ced2'), tyre = col('#1b1b1b');
  const nose = col('#5c646b'), mark = col('#2e7d4f');
  tube(body, [
    [7.75, 1.95, 0], [7.4, 1.95, 0.16], [6.6, 1.97, 0.38], [5.4, 2.0, 0.62], [3.8, 2.05, 0.82], [1.6, 2.05, 0.95], [-2, 2.05, 0.98], [-5, 2.05, 0.9], [-6.9, 2.05, 0.74], [-7.4, 2.05, 0.7],
  ], 14, (z, u) => (z > 5.8 ? nose : u > 1.9 ? light : grey));
  // the canopy
  body.ball(0, 2.72, 3.75, 0.5, 0.48, 1.75, glass, 10);
  body.box(-0.08, 2.5, 2.2, 0.08, 3.05, 2.35, dark);
  // intakes on the sides
  for (const s of [-1, 1]) {
    body.box(s * 0.82 - 0.36, 1.45, -0.8, s * 0.82 + 0.36, 2.25, 2.6, grey);
    body.face([s * 0.82 - 0.36, 1.45, 2.61], [s * 0.82 + 0.36, 1.45, 2.61], [s * 0.82 + 0.36, 2.25, 2.61], [s * 0.82 - 0.36, 2.25, 2.61], [0, 0, 1], dark);
  }
  // wings (cropped delta) with missiles on the tips, and the tailplanes
  for (const s of [-1, 1]) {
    slab(body, [s * 0.85, 1.85, 2.4, -4.4], [s * 5.0, 1.78, -2.9, -4.75], 0.3, 0.08, grey, light);
    rod(body, [s * 5.05, 1.78, 0.2], [s * 5.05, 1.78, -4.4], 0.08, col('#e9ece9'), 6);
    slab(body, [s * 0.75, 2.0, -5.0, -7.1], [s * 2.95, 1.98, -6.6, -7.5], 0.14, 0.05, grey);
    lights.ball(s * 5.0, 1.82, -3.0, 0.09, 0.09, 0.09, col(s > 0 ? '#ff2a2a' : '#2aff5a'));
    // pylons for the bombs
    for (let k = 0; k < 3; k++) {
      const [bx, by, bz] = BOMB_AT[k * 2];
      body.box(s * bx - 0.06, by + 0.28, bz - 0.9, s * bx + 0.06, 1.78, bz + 0.6, dark);
    }
  }
  fin(body, [2.95, -3.9, -6.9], [5.3, -6.3, -7.55], 0.1, grey);
  body.face([0.11, 4.1, -5.6], [0.11, 4.1, -6.5], [0.11, 4.7, -6.8], [0.11, 4.7, -5.95], [1, 0, 0], mark);
  body.face([-0.11, 4.1, -6.5], [-0.11, 4.1, -5.6], [-0.11, 4.7, -5.95], [-0.11, 4.7, -6.8], [-1, 0, 0], mark);
  cylZ(body, 0, 2.05, -7.3, -8.0, 0.7, 0.62, dark, 14);
  // the afterburner: a cone of fire out of the nozzle (shown with the throttle)
  const cone = new THREE.ConeGeometry(0.55, 4.2, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -2.1);
  flame.addGeometry(cone, new THREE.Matrix4(), col('#ffb347'));
  const core = new THREE.ConeGeometry(0.3, 2.2, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -1.1);
  flame.addGeometry(core, new THREE.Matrix4(), col('#bfe4ff'));
  lights.ball(0, 2.05, -8.02, 0.5, 0.5, 0.05, col('#ff8a3d'));
  // landing gear
  rod(gear, [0, 1.6, 5.2], [0, 0.32, 5.3], 0.07, metal);
  wheel(gear, 0, 0.32, 5.3, 0.32, 0.16, tyre);
  for (const s of [-1, 1]) {
    rod(gear, [s * 1.3, 1.6, -1.6], [s * 1.45, 0.4, -1.6], 0.09, metal);
    wheel(gear, s * 1.45, 0.4, -1.6, 0.4, 0.22, tyre);
  }
  return { body: body.geometry(), gear: gear.geometry(), lights: lights.geometry(), flame: flame.geometry() };
}
// a bomb (pointing +z): a fat body, a pointed nose, four fins
export function bombGeometry() {
  const g = new GB(true), olive = col('#4d5a3a'), band = col('#d6b33c'), dark = col('#2c3226');
  cylZ(g, 0, 0, -0.75, 0.75, 0.2, 0.2, olive, 10);
  cylZ(g, 0, 0, 0.75, 1.25, 0.2, 0.03, olive, 10);
  cylZ(g, 0, 0, -0.75, -1.05, 0.2, 0.1, olive, 10);
  cylZ(g, 0, 0, 0.62, 0.7, 0.205, 0.205, band, 10);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    g.face([c * 0.08, s * 0.08, -0.7], [c * 0.08, s * 0.08, -1.1], [c * 0.36, s * 0.36, -1.12], [c * 0.36, s * 0.36, -0.88], [s, -c, 0], dark);
    g.face([c * 0.08, s * 0.08, -1.1], [c * 0.08, s * 0.08, -0.7], [c * 0.36, s * 0.36, -0.88], [c * 0.36, s * 0.36, -1.12], [-s, c, 0], dark);
  }
  return g.geometry();
}

// ------------------------------------------------------------------ routes
class Route {
  constructor(pts) {
    this.p = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      this.cum.push(this.cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    this.length = this.cum[this.cum.length - 1];
    this.k = 0;
  }
  at(s, o) {
    s = clamp(s, 0, this.length);
    let k = Math.min(this.k, this.p.length - 2);
    while (k > 0 && this.cum[k] > s) k--;
    while (k < this.p.length - 2 && this.cum[k + 1] < s) k++;
    this.k = k;
    const a = this.p[k], b = this.p[k + 1], L = this.cum[k + 1] - this.cum[k] || 1;
    const t = (s - this.cum[k]) / L;
    o.x = lerp(a[0], b[0], t);
    o.y = lerp(a[1], b[1], t);
    o.z = lerp(a[2], b[2], t);
    o.dx = (b[0] - a[0]) / L;
    o.dy = (b[1] - a[1]) / L;
    o.dz = (b[2] - a[2]) / L;
    return o;
  }
}
// a route on the ground through the given [x, z] corners, with rounded turns of radius R
function taxiRoute(pts, R = 22) {
  const out = [[pts[0][0], 0, pts[0][1]]];
  for (let i = 1; i < pts.length - 1; i++) {
    const A = pts[i - 1], B = pts[i], C = pts[i + 1];
    let ux = B[0] - A[0], uz = B[1] - A[1], wx = C[0] - B[0], wz = C[1] - B[1];
    const la = Math.hypot(ux, uz), lb = Math.hypot(wx, wz);
    ux /= la; uz /= la; wx /= lb; wz /= lb;
    const ang = Math.acos(clamp(ux * wx + uz * wz, -1, 1));
    if (ang < 0.02) {
      out.push([B[0], 0, B[1]]);
      continue;
    }
    const t = Math.min(R * Math.tan(ang / 2), la / 2, lb / 2);
    const P1 = [B[0] - ux * t, B[1] - uz * t], P2 = [B[0] + wx * t, B[1] + wz * t];
    for (let k = 0; k <= 8; k++) {
      const s = k / 8, u = 1 - s;
      out.push([u * u * P1[0] + 2 * u * s * B[0] + s * s * P2[0], 0, u * u * P1[1] + 2 * u * s * B[1] + s * s * P2[1]]);
    }
  }
  const L = pts[pts.length - 1];
  out.push([L[0], 0, L[1]]);
  return new Route(out);
}
// a smooth route through the air
function airRoute(pts, n = 120) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
  return new Route(curve.getSpacedPoints(n).map((v) => [v.x, v.y, v.z]));
}

// ------------------------------------------------------------------ one plane
let uid = 0;
class Plane {
  constructor(sys, kind, look) {
    this.id = uid++;
    this.kind = kind;
    this.spec = SPECS[kind];
    this.sys = sys;
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    const geo = kind === 'jet' ? jetGeometry(look) : kind === 'fighter' ? sys.fighterGeo || (sys.fighterGeo = fighterGeometry()) : lightGeometry(look[0], look[1]);
    this.look = look;
    this.body = new THREE.Mesh(geo.body, sys.mat);
    this.body.castShadow = this.body.receiveShadow = true;
    this.root.add(this.body);
    if (geo.gear) {
      this.gear = new THREE.Mesh(geo.gear, sys.mat);
      this.gear.castShadow = true;
      this.root.add(this.gear);
    }
    this.lights = new THREE.Mesh(geo.lights, sys.lightMat);
    this.root.add(this.lights);
    if (geo.prop) {
      this.prop = new THREE.Mesh(geo.prop, sys.mat);
      this.prop.position.set(0, 1.45, 4.27);
      this.root.add(this.prop);
    }
    if (geo.flame) {
      this.flame = new THREE.Mesh(geo.flame, sys.flameMat);
      this.flame.position.set(0, 2.05, -8.0);
      this.flame.visible = false;
      this.root.add(this.flame);
      // the bombs under the wings
      this.bombs = BOMB_AT.map(([x, y, z]) => {
        const m = new THREE.Mesh(sys.bombGeo, sys.mat);
        m.position.set(x, y, z);
        m.castShadow = true;
        this.root.add(m);
        return m;
      });
      this.ammo = BOMBS;
      this.reload = 0;
    }
    sys.scene.add(this.root);
    Object.assign(this, { x: 0, y: 0, z: 0, h: 0, pitch: 0, roll: 0, v: 0, sink: 0, throttle: 0, hp: 100, state: 'off', air: false, owner: 'ai', route: null, s: 0, t: 0, spin: 0 });
    this.root.visible = false;
  }
  get mid() {
    return this.y + this.spec.mid;
  }
  sync() {
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.set(-this.pitch, this.h, this.roll);
    if (this.gear) this.gear.visible = !this.gearUp;
    if (this.bombs) this.bombs.forEach((m, k) => (m.visible = k < this.ammo));
    if (this.flame) {
      const k = this.throttle > 0.05 && (this.state === 'player' || this.owner === 'enemy' || this.owner === 'net') ? this.throttle : 0;
      this.flame.visible = k > 0;
      this.flame.scale.set(0.6 + k * 0.5, 0.6 + k * 0.5, 0.2 + k * k * 1.1);
    }
  }
  // a point on the plane (local: x to the left, y up, z forward) in the world
  point(lx, ly, lz, out) {
    _e.set(-this.pitch, this.h, this.roll, 'YXZ');
    out.set(lx, ly, lz).applyEuler(_e);
    out.x += this.x;
    out.y += this.y;
    out.z += this.z;
    return out;
  }
}
const _e = new THREE.Euler(), _p = new THREE.Vector3(), _p2 = new THREE.Vector3(), _o = {};

// ------------------------------------------------------------------ all of them
export class Planes {
  constructor(scene, city, airport) {
    Object.assign(this, { scene, city, airport });
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.18, envMapIntensity: 1 });
    this.lightMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.flameMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.bombGeo = bombGeometry();
    this.falling = []; // bombs on their way down
    this.onBomb = null; // (x, y, z, what) where a bomb went off
    this.list = [];
    this.gates = AP.gates.map(() => null);
    this.timer = 10;
    this.arriving = null;
    this.departing = null;
    this.flights = new Map(); // plane -> {code, dest, gate}
    this.cancelled = [];
    this.boardT = 0;
    this.clock = 12;
    this.noise = { d: 999, jet: 0 };
    this.onCrash = this.onCrime = this.onBoard = null;
    const r = rng(733);
    // six airliners (four at the gates to start with) and three light aircraft
    for (let k = 0; k < 6; k++) this.list.push(new Plane(this, 'jet', AIRLINES[k % 3]));
    [['#c0392b', '#2c3e50'], ['#1f6fb8', '#e8b33a'], ['#2e8b57', '#c0392b']].forEach((c) => this.list.push(new Plane(this, 'light', c)));
    const jets = this.jets();
    [0, 1, 3, 4].forEach((g, k) => this.park(jets[k], g));
    for (let k = 0; k < 3; k++) {
      const p = this.list[6 + k];
      p.home = [AP.ga.x0 + 30, AP.ga.z0 + 30 + k * 45];
      this.toGA(p);
    }
    this.timer = 6 + r() * 6;
    this.routes();
  }
  toGA(p) {
    Object.assign(p, { x: p.home[0], y: groundHeight(p.home[0], p.home[1]), z: p.home[1], h: p.home[2] ?? -EAST, pitch: 0, roll: 0, v: 0, state: 'ga', owner: 'ai', air: false, hp: 100, throttle: 0, gearUp: false });
    if (p.bombs) p.ammo = BOMBS;
    p.root.visible = true;
    p.sync();
  }
  // fighters on the apron at the base: [x, z, heading] for each
  addFighters(spots) {
    for (const [x, z, h] of spots) {
      const p = new Plane(this, 'fighter', null);
      p.home = [x, z, h];
      this.list.push(p);
      this.toGA(p);
    }
  }
  // the plane another player flies (online.js moves it); like: a plane of the same kind and colours
  netPlane(like) {
    const p = new Plane(this, like.kind, like.look);
    p.owner = 'net';
    this.list.push(p);
    return p;
  }
  jets() {
    return this.list.filter((p) => p.kind === 'jet' && p.owner !== 'net');
  }
  // a fighter for the air force to fly at you (dogfight.js flies it): one that is free, or a new one
  enemy() {
    let p = this.list.find((q) => q.owner === 'enemy' && q.state === 'off' && !q.busy);
    if (!p) {
      p = new Plane(this, 'fighter', null);
      this.list.push(p);
    }
    Object.assign(p, { owner: 'enemy', state: 'enemy', air: true, gearUp: true, hp: 100, v: 150, throttle: 0.8, pitch: 0, roll: 0, sink: 0, ammo: 0, busy: true });
    p.root.visible = true;
    return p;
  }

  // the fixed routes (gate routes are made per gate)
  routes() {
    const { rw, tw } = AP;
    this.depClimb = airRoute([
      [rw.x, 0, -40], [rw.x, 40, -500], [rw.x, 150, -1200], [rw.x + 150, 260, -1800], [-300, 360, -1900], [500, 430, -1300], [1300, 470, -500], [2400, 520, 400], [4200, 560, 1600],
    ], 200);
    // a straight-in final from the south, three degrees down to the touchdown point
    const td = rw.z1 - 170, fz = td + 220 / Math.tan((3 * Math.PI) / 180);
    this.final = new Route([[rw.x, 220, fz], [rw.x, 0, td]]);
    this.touchZ = td;
    this.arrApproach = airRoute([[rw.x + 2400, 520, fz + 2800], [rw.x + 1200, 380, fz + 1600], [rw.x + 150, 260, fz + 450], [rw.x, 222, fz + 12]], 120);
  }
  gateNose(g) {
    return [AP.noseX - (SPECS.jet.L / 2 - 0.1), AP.gates[g]];
  }
  park(p, g) {
    const [x, z] = this.gateNose(g);
    Object.assign(p, { x, y: 0, z, h: EAST, pitch: 0, roll: 0, v: 0, state: 'gate', gate: g, air: false, gearUp: false, route: null, owner: 'ai', hp: 100 });
    this.gates[g] = p;
    p.root.visible = true;
    p.sync();
    this.flights.set(p, this.newFlight(g));
  }
  newFlight(g) {
    const r = Math.random;
    const L = AIRLINES[Math.floor(r() * 3)];
    return { code: `${L.code} ${100 + Math.floor(r() * 880)}`, dest: DESTINATIONS[Math.floor(r() * DESTINATIONS.length)], gate: 'A' + (g + 1) };
  }

  // ------------------------------------------------------------------ the schedule
  schedule(dt, ctx) {
    this.timer -= dt;
    if (!this.departing && this.timer <= 0) {
      const ready = this.jets().filter((p) => p.state === 'gate' && p.owner === 'ai');
      if (ready.length && !this.arriving) {
        const p = ready[Math.floor(Math.random() * ready.length)];
        p.state = 'board';
        p.t = 22;
        this.departing = p;
        this.boardT = 0;
      } else if (!ready.length) this.timer = 5;
      else this.timer = 4;
    }
    // an arrival once the last departure is on its way (or when the gates are empty)
    if (!this.arriving && (this.departing ? ['taxi', 'hold', 'roll', 'climb'].includes(this.departing.state) : this.timer < -20 || this.timer > 0)) {
      this.arrT = (this.arrT === undefined ? 12 : this.arrT) - dt;
      if (this.arrT <= 0) {
        this.arrT = 12;
        const g = this.gates.findIndex((x) => !x);
        const p = this.jets().find((q) => q.state === 'off' && q.owner === 'ai');
        if (g >= 0 && p) this.startArrival(p, g);
      }
    }
    this.boardT -= dt;
    if (this.boardT <= 0) {
      this.boardT = 4;
      this.drawBoard();
    }
    void ctx;
  }
  startArrival(p, g) {
    this.gates[g] = p; // reserved
    p.gate = g;
    p.route = this.arrApproach;
    p.s = 0;
    p.route.at(0, _o);
    Object.assign(p, { x: _o.x, y: _o.y, z: _o.z, h: Math.atan2(_o.dx, _o.dz), pitch: 0, roll: 0, v: 85, state: 'approach', air: true, gearUp: true, hp: 100 });
    p.root.visible = true;
    this.arriving = p;
    this.flights.set(p, this.newFlight(g));
  }
  drawBoard() {
    if (!this.airport.board) return;
    const rows = [];
    const hh = (h) => {
      h = ((h % 24) + 24) % 24;
      const H = Math.floor(h), M = Math.floor((h - H) * 60);
      return String(H).padStart(2, '0') + ':' + String(M).padStart(2, '0');
    };
    const now = this.clock;
    const dep = this.departing;
    if (dep && this.flights.get(dep)) {
      const f = this.flights.get(dep);
      rows.push({ time: hh(now + 0.05), flight: f.code, dest: f.dest, gate: f.gate, status: dep.state === 'board' ? 'BOARDING' : dep.state === 'climb' ? 'DEPARTED' : 'TAXIING' });
    }
    for (const c of this.cancelled) rows.push(c);
    let k = 1;
    for (const p of this.gates) {
      if (!p || p === dep || p.state !== 'gate' || p.owner !== 'ai') continue;
      const f = this.flights.get(p);
      if (f) rows.push({ time: hh(now + 0.25 * k++), flight: f.code, dest: f.dest, gate: f.gate, status: 'ON TIME' });
    }
    const key = rows.map((r) => r.time + r.flight + r.status).join('|');
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.airport.drawBoard(this.airport.board, rows);
  }

  // ------------------------------------------------------------------ the computer flies
  ai(p, dt, ctx) {
    const S = p.spec;
    if (p.state === 'gate' || p.state === 'ga' || p.state === 'parked') return;
    if (p.state === 'board') {
      p.t -= dt;
      if (p.t <= 0) {
        // push back: tail to the north onto the taxilane, nose ends up pointing south
        const [x, z] = this.gateNose(p.gate);
        p.route = taxiRoute([[x, z], [AP.laneX + 14, z], [AP.laneX, z - 16]], 16);
        p.s = 0;
        p.state = 'push';
        this.gates[p.gate] = null;
      }
      return;
    }
    const ground = !p.air;
    let vt = 0;
    if (p.state === 'push') vt = 1.8;
    else if (p.state === 'taxi' || p.state === 'taxiin') {
      // slower in turns, and stop for whatever is in the way
      p.route.at(Math.min(p.route.length, p.s + 30), _o);
      const ahead = Math.atan2(_o.dx, _o.dz);
      vt = lerp(9, 4, clamp(Math.abs(wrapAngle(ahead - p.h)) / 1.2, 0, 1));
    } else if (p.state === 'hold') vt = 0;
    if (ground && p.state !== 'roll' && p.state !== 'rollout' && this.blocked(p, ctx)) vt = 0;
    if (p.state === 'roll') {
      p.v += 3 * dt;
      if (p.v > S.vr) {
        p.pitch = Math.min(0.17, p.pitch + dt * 0.12);
        if (p.pitch > 0.12) {
          // airborne: on to the climb out
          p.state = 'climb';
          p.air = true;
          p.route = this.depClimb;
          p.s = 0;
          let best = 0, bd = 1e9;
          for (let i = 0; i < p.route.p.length; i++) {
            const q = p.route.p[i], d = Math.hypot(q[0] - p.x, q[2] - p.z);
            if (d < bd && q[2] < p.z) {
              bd = d;
              best = i;
            }
          }
          p.s = p.route.cum[best];
          p.t = 0;
        }
      }
    } else if (p.state === 'climb' || p.state === 'approach' || p.state === 'final') {
      const want = p.state === 'climb' ? Math.min(118, 68 + p.t * 2.5) : p.state === 'approach' ? 82 : 70;
      p.v = damp(p.v, want, 0.5, dt);
    } else if (p.state === 'rollout') {
      p.v = Math.max(10, p.v - 2.6 * dt);
      if (p.s > p.rollEnd) p.state = 'taxiin';
    } else p.v = damp(p.v, vt, vt < p.v ? 1.6 : 0.5, dt);
    p.s += Math.abs(p.v) * dt;
    p.t += dt;
    const R = p.route;
    R.at(p.s, _o);
    const ph = p.h;
    if (p.state === 'push') p.h = dampAngle(p.h, Math.atan2(_o.dx, _o.dz) + Math.PI, 3, dt);
    else p.h = dampAngle(p.h, Math.atan2(_o.dx, _o.dz), p.air ? 2 : 4, dt);
    const yawRate = wrapAngle(p.h - ph) / Math.max(dt, 1e-3);
    p.x = _o.x;
    p.z = _o.z;
    if (p.air) {
      p.y = _o.y;
      const slope = Math.atan2(_o.dy, Math.hypot(_o.dx, _o.dz));
      let wantP = slope + (p.state === 'final' ? 0.06 : 0.04);
      if (p.state === 'final' && p.y < 14) wantP = lerp(0.12, wantP, p.y / 14); // the flare
      p.pitch = damp(p.pitch, wantP, 2, dt);
      p.roll = damp(p.roll, clamp(Math.atan((-yawRate * p.v) / G), -0.5, 0.5), 2, dt);
      if (p.state === 'climb' && p.t > 7) p.gearUp = true;
      if (p.state === 'final' && p.y < 220) p.gearUp = false;
    } else {
      p.y = groundHeight(p.x, p.z, p.y);
      p.roll = damp(p.roll, 0, 4, dt);
      if (p.state !== 'roll') p.pitch = damp(p.pitch, 0, 2, dt);
    }
    // what comes next
    if (p.s >= R.length - 0.01) this.next(p, ctx);
    else if (p.state === 'taxi' && p.holdS && p.s >= p.holdS && !p.cleared) {
      if (this.runwayBusy(p)) {
        p.v = 0;
        p.s = p.holdS;
      } else p.cleared = true;
    }
    p.sync();
  }
  // somebody (you, or your car) right in front of a moving plane: it waits
  blocked(p, ctx) {
    const f = ctx.focus;
    if (!f || Math.abs(f.y - p.y) > 6) return false;
    const fx = Math.sin(p.h), fz = Math.cos(p.h);
    const dx = f.x - p.x, dz = f.z - p.z;
    const along = (dx * fx + dz * fz) * (p.state === 'push' ? -1 : 1), side = Math.abs(dx * fz - dz * fx);
    return along > 0 && along < p.spec.L / 2 + 22 && side < p.spec.span / 2 + 1;
  }
  runwayBusy(p) {
    const a = this.arriving;
    if (a && a !== p && (a.state === 'final' || a.state === 'rollout' || (a.state === 'approach' && a.route.length - a.s < 2500))) return true;
    for (const q of this.list) if (q !== p && q.owner !== 'ai' && q.state !== 'off' && Math.abs(q.x - AP.rw.x) < AP.rw.hw + 10 && Math.abs(q.z) < AP.rw.z1 + 40 && !q.air) return true;
    return false;
  }
  next(p) {
    const { rw, tw } = AP;
    if (p.state === 'push') {
      // taxi out: down the taxilane, out to the taxiway, south to the end and on to the runway
      p.state = 'taxi';
      const z0 = p.z;
      const hz = AP.exits[3];
      p.route = taxiRoute([[AP.laneX, z0], [AP.laneX, AP.links[1]], [tw.x, AP.links[1]], [tw.x, hz], [rw.x + rw.hw + 22, hz], [rw.x + 4, hz], [rw.x, hz - 30], [rw.x, hz - 31]], 22);
      // the hold-short point
      let best = 0;
      for (let i = 0; i < p.route.p.length; i++) if (p.route.p[i][0] > rw.x + rw.hw + 18 && Math.abs(p.route.p[i][2] - hz) < 1) best = i;
      p.holdS = p.route.cum[best];
      p.cleared = false;
      p.s = 0;
    } else if (p.state === 'taxi') {
      p.state = 'roll';
      p.route = new Route([[rw.x, 0, p.z], [rw.x, 0, rw.z0 - 40]]);
      p.s = 0;
      p.v = Math.max(p.v, 3);
    } else if (p.state === 'climb') {
      // gone: free for a later arrival
      p.state = 'off';
      p.root.visible = false;
      p.air = false;
      if (this.departing === p) this.departing = null;
      this.timer = 10 + Math.random() * 15;
    } else if (p.state === 'approach') {
      p.state = 'final';
      p.route = this.final;
      p.s = 0;
    } else if (p.state === 'final') {
      p.state = 'rollout';
      p.air = false;
      p.y = 0;
      if (this.onTouch) this.onTouch(p);
      // slow down along the runway, turn off at the far end and taxi to the gate
      const g = p.gate, [nx, nz] = this.gateNose(g);
      const ex = AP.exits[0];
      p.route = taxiRoute([[rw.x, this.touchZ], [rw.x, ex + 26], [rw.x, ex], [tw.x, ex], [tw.x, AP.links[0]], [AP.laneX, AP.links[0]], [AP.laneX, nz - 22], [AP.laneX, nz], [nx, nz]], 22);
      p.s = 0;
      p.rollEnd = this.touchZ - (ex + 26);
    } else if (p.state === 'rollout' || p.state === 'taxiin') {
      this.park(p, p.gate);
      if (this.arriving === p) this.arriving = null;
      this.timer = Math.min(this.timer, 18);
    }
  }

  // ------------------------------------------------------------------ you fly
  // stick: roll (-1 left .. 1 right), pitch (1 nose up), throttle change, brake
  fly(p, dt, inp, ctx) {
    const S = p.spec;
    p.throttle = clamp(p.throttle + inp.throttle * dt * 0.55, 0, 1);
    const ctrl = clamp(p.v / S.stall, 0.15, 1);
    const thrust = p.throttle * S.thrust, drag = (S.thrust / (S.vmax * S.vmax)) * p.v * p.v;
    if (!p.air) {
      // on the wheels
      p.v = Math.max(0, p.v + (thrust - drag - 0.12 - (inp.brake ? S.brake : 0)) * dt);
      const steerK = p.v < 14 ? S.steer : S.steer * 0.25;
      p.h -= inp.roll * steerK * clamp(p.v / 3, 0, 1) * dt * (p.v < 14 ? 1.6 : 1);
      p.roll = damp(p.roll, 0, 6, dt);
      if (p.v > S.vr * 0.9 && inp.pitch > 0) p.pitch = Math.min(0.22, p.pitch + inp.pitch * 0.35 * dt);
      else p.pitch = damp(p.pitch, 0, 3, dt);
      p.sink = 0;
      if (p.pitch > 0.07 && p.v > S.vr * 0.92) {
        p.air = true;
        p.airT = 0;
      }
    } else {
      p.airT += dt;
      // forgiving controls: the plane levels its wings and its nose by itself when let go
      const bank = S.bank || 1;
      p.roll = clamp(p.roll + inp.roll * (S.roll || 1.1) * ctrl * dt, -bank, bank);
      if (!inp.roll) p.roll = damp(p.roll, 0, 1.1, dt);
      p.pitch = clamp(p.pitch + inp.pitch * (S.pitch || 0.42) * ctrl * dt * (0.55 + 0.45 * Math.cos(p.roll)), -0.75, 0.6);
      if (!inp.pitch) p.pitch = damp(p.pitch, 0, 0.45, dt);
      // a banked plane turns (a fighter pulls hard)
      p.h -= ((G * Math.tan(clamp(p.roll, -1.2, 1.2))) / Math.max(p.v, 18)) * dt * (S.turn || 0.9);
      // far out over the sea and the swamps: swing back toward town
      const far = Math.hypot(p.x, p.z);
      if (far > FAR) {
        const want = Math.atan2(-p.x, -p.z);
        let dh = want - p.h;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        p.h += clamp(dh, -1, 1) * clamp((far - FAR) / 300, 0, 1) * 0.6 * dt;
        p.out = true;
      } else p.out = false;
      p.v = Math.max(0, p.v + (thrust - drag - G * Math.sin(p.pitch)) * dt);
      // too slow: the wings let go
      const lift = clamp(p.v / S.stall, 0, 1);
      p.sink = damp(p.sink, (1 - lift * lift) * 16, 1.5, dt);
      if (lift < 0.9) p.pitch = Math.max(-0.5, p.pitch - (0.9 - lift) * 0.6 * dt);
      // close to the ground with the wheels down: ease the nose up (a gentle flare)
      const agl = p.y - groundHeight(p.x, p.z, p.y);
      if (agl < 7 && !p.gearUp && p.airT > 2 && Math.sin(p.pitch) * p.v - p.sink < -1.5 && Math.abs(p.roll) < 0.4) {
        p.pitch = damp(p.pitch, 0.05, 1.6, dt);
        p.sink = damp(p.sink, 0, 2, dt);
      }
      // gear: up once well clear of the ground, down when low
      if (p.gear) {
        if (p.airT > 3 && agl > 50) p.gearUp = true;
        else if (agl < 40) p.gearUp = false;
      }
    }
    const px = p.x, py = p.y, pz = p.z;
    const cp = Math.cos(p.pitch);
    p.x += Math.sin(p.h) * cp * p.v * dt;
    p.z += Math.cos(p.h) * cp * p.v * dt;
    const ny = p.air ? p.y + (Math.sin(p.pitch) * p.v - p.sink) * dt : p.y;
    p.y = ny;
    p.y = Math.min(p.y, 1400);
    // the ground, the sea, buildings, other planes
    const sea = p.x > WATERLINE && !onPier(p.x, p.z);
    const gy = sea ? WATER_Y : groundHeight(p.x, p.z, p.y);
    if (p.air && p.y <= gy) {
      const vy = Math.sin(p.pitch) * p.v - p.sink;
      if (sea || vy < -8.5 || Math.abs(p.roll) > 0.45 || p.pitch < -0.18 || p.gearUp) return this.crash(p, ctx, sea ? 'sea' : 'ground');
      // touchdown
      p.air = false;
      p.y = gy;
      p.sink = 0;
      if (ctx.onLand) ctx.onLand(p, -vy);
    } else if (!p.air) {
      if (sea) return this.crash(p, ctx, 'sea');
      p.y = gy;
    }
    // hit something?
    const hit = this.solid(p, px, py, pz);
    if (hit) {
      if (!p.air && p.v < 12) {
        // a bump at taxi speed: back to where it was, and stop
        p.x = px;
        p.z = pz;
        if (p.v > 3 && ctx.onBump) ctx.onBump(p);
        p.v = 0;
      } else return this.crash(p, ctx, 'building');
    }
    for (const q of this.list) {
      if (q === p || !q.root.visible || q.state === 'off') continue;
      const d = Math.hypot(q.x - p.x, q.mid - p.mid, q.z - p.z);
      if (d < (q.spec.L + p.spec.L) * 0.32 && (p.v > 6 || q.v > 6)) {
        this.destroy(q, ctx);
        return this.crash(p, ctx, 'plane');
      } else if (d < (q.spec.L + p.spec.L) * 0.32) p.v = 0;
    }
    if (p.hp <= 0) return this.crash(p, ctx, 'fire');
    if (p.prop) p.spin += dt * (20 + p.throttle * 60);
    p.sync();
    return null;
  }
  // did any part of the plane run into a building on its way from (px, py, pz) this frame?
  solid(p, px, py, pz) {
    const S = p.spec, C = this.city;
    const pts = [[0, S.mid, S.L / 2], [0, S.mid, 0], [0, S.mid + (p.kind === 'jet' ? 1.2 : 0.4), -S.L / 2], [S.span / 2, S.mid * 0.8, 0], [-S.span / 2, S.mid * 0.8, 0]];
    const arr = this._near || (this._near = []);
    const mx = p.x - px, my = p.y - py, mz = p.z - pz;
    const len = Math.hypot(mx, mz);
    for (const [lx, ly, lz] of pts) {
      p.point(lx, ly, lz, _p);
      // the swept segment from where this point was to where it is
      const ax = _p.x - mx, ay = _p.y - my, az = _p.z - mz;
      C.near(_p.x - mx / 2, _p.z - mz / 2, len / 2 + 1, arr, C.grid);
      for (const b of arr) {
        if (b.off || b.h <= 1.5) continue;
        let t0 = 0, t1 = 1, ok = true;
        for (const [o, d, lo, hi] of [[ax, mx, b.x0, b.x1], [ay, my, b.y0, b.h], [az, mz, b.z0, b.z1]]) {
          if (Math.abs(d) < 1e-9) {
            if (o < lo || o > hi) {
              ok = false;
              break;
            }
            continue;
          }
          let ta = (lo - o) / d, tb = (hi - o) / d;
          if (ta > tb) [ta, tb] = [tb, ta];
          t0 = Math.max(t0, ta);
          t1 = Math.min(t1, tb);
          if (t0 > t1) {
            ok = false;
            break;
          }
        }
        if (ok) return b;
      }
    }
    return null;
  }
  crash(p, ctx, why) {
    p.state = 'off';
    p.owner = 'ai';
    p.backT = 90;
    p.root.visible = false;
    p.v = 0;
    if (this.onCrash) this.onCrash(p, p.x, Math.max(p.y + p.spec.mid, why === 'sea' ? WATER_Y : 0), p.z, why);
    return why;
  }
  // a plane that was not yours blows up (crashed into, shot or caught in a blast)
  destroy(q, ctx) {
    if (q.state === 'off') return;
    const x = q.x, y = q.mid, z = q.z;
    if (q.gate !== undefined && this.gates[q.gate] === q) this.gates[q.gate] = null;
    if (this.departing === q) this.departing = null;
    if (this.arriving === q) this.arriving = null;
    q.state = 'off';
    q.root.visible = false;
    q.owner = 'ai';
    q.backT = 90;
    q.v = 0;
    if (this.onExplode) this.onExplode(q, x, y, z);
    void ctx;
  }
  damage(q, dmg, ctx) {
    if (q.state === 'off' || q.owner === 'net') return; // (another player's: they get a message instead)
    // the air force's fighters: dogfight.js decides what a hit does to them
    if (q.owner === 'enemy') {
      if (this.onEnemyHit) this.onEnemyHit(q, dmg);
      return;
    }
    q.hp -= dmg;
    if (q.hp <= 0 && q.owner !== 'player') this.destroy(q, ctx);
  }

  // ------------------------------------------------------------------ getting in and out
  // the plane you could climb into from (x, z): near its door (airliner) or its wing (light aircraft)
  nearest(x, z, y = 0) {
    let best = null, bd = 1e9;
    for (const p of this.list) {
      if (!p.root.visible || p.owner === 'player' || p.owner === 'net' || p.state === 'off' || p.air || Math.abs(p.v) > 3 || Math.abs(y - p.y) > 3) continue;
      // the door is at the front on the left
      const door = p.kind === 'jet' ? p.point(2.6, 0, 13, _p2) : p.kind === 'fighter' ? p.point(1.7, 0, 3.4, _p2) : p.point(1.1, 0, 0.8, _p2);
      const d = Math.hypot(door.x - x, door.z - z);
      const reach = p.kind === 'jet' ? 7 : p.kind === 'fighter' ? 3.6 : 2.6;
      if (d < reach && d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }
  takeOver(p) {
    const wasAi = p.owner === 'ai' || p.state === 'ga';
    if (p.gate !== undefined && this.gates[p.gate] === p) this.gates[p.gate] = null;
    if (this.departing === p) this.departing = null;
    if (this.arriving === p) this.arriving = null;
    const f = this.flights.get(p);
    if (f && wasAi) {
      this.cancelled = [{ time: '--:--', flight: f.code, dest: f.dest, gate: f.gate, status: 'CANCELLED' }];
      setTimeout(() => (this.cancelled = []), 120000);
      this.boardT = 0;
    }
    p.owner = 'player';
    p.state = 'player';
    p.route = null;
    p.throttle = 0;
    p.sink = 0;
    p.airT = 0;
    return wasAi;
  }
  leave(p) {
    p.owner = 'left';
    p.leftT = 0;
    p.state = 'parked';
    p.throttle = 0;
    p.v = 0;
  }
  // where you stand after climbing out
  exitPoint(p, out) {
    return p.kind === 'jet' ? p.point(4.2, 0, 13.5, out) : p.kind === 'fighter' ? p.point(2.4, 0, 3.4, out) : p.point(1.6, 0, 0.6, out);
  }

  // ------------------------------------------------------------------ bullets
  // first plane hit along a ray: {t, kind: 'plane', obj, nx, ny, nz}
  cast(o, d, max, skip = null) {
    let best = null;
    for (const p of this.list) {
      if (!p.root.visible || p.state === 'off' || p === skip) continue;
      const S = p.spec;
      const cx = p.x - o.x, cz = p.z - o.z;
      if (cx * cx + cz * cz > (max + S.L) * (max + S.L)) continue;
      // the fuselage as a rod from tail to nose
      const A = p.point(0, S.mid, -S.L / 2 + 1, _p), B = p.point(0, S.mid, S.L / 2 - 1, _p2);
      let t = raySegment(o, d, A, B, S.r, best ? best.t : max);
      // and the wings, tip to tip
      const W0 = p.point(S.span / 2, S.mid * 0.8, p.kind === 'jet' ? 1 : 0.6, _p), W1 = p.point(-S.span / 2, S.mid * 0.8, p.kind === 'jet' ? 1 : 0.6, _p2);
      const tw = raySegment(o, d, W0, W1, S.r * 0.3, t ?? (best ? best.t : max));
      if (tw !== null) t = tw;
      if (t !== null) best = { t, kind: 'plane', obj: p, nx: -d.x, ny: -d.y, nz: -d.z };
    }
    return best;
  }

  // ------------------------------------------------------------------ every frame
  update(dt, ctx) {
    this.clock = ctx.hour;
    this.schedule(dt, ctx);
    let near = 999, loud = 0;
    for (const p of this.list) {
      // light aircraft come back to their spot after a while; planes you left are towed away
      if (p.state === 'off' && p.home && (p.backT -= dt) < 0 && Math.hypot(p.home[0] - ctx.camPos.x, p.home[1] - ctx.camPos.z) > 160) this.toGA(p);
      if (p.owner === 'left' && (p.leftT += dt) > 60 && Math.hypot(p.x - ctx.camPos.x, p.z - ctx.camPos.z) > 260) {
        if (p.home) this.toGA(p);
        else Object.assign(p, { state: 'off', owner: 'ai', v: 0 });
      }
      if (p.state === 'off') {
        p.root.visible = false;
        continue;
      }
      if (p.owner === 'ai' && p.state !== 'player') this.ai(p, dt, ctx);
      // how loud: moving airliners are loud
      if (p.kind === 'jet' && p.owner !== 'player' && p.state !== 'gate' && p.state !== 'board' && p.state !== 'parked' && p.root.visible) {
        const d = Math.hypot(p.x - ctx.camPos.x, p.mid - ctx.camPos.y, p.z - ctx.camPos.z);
        const k = clamp(1 - d / (p.air ? 1400 : 500), 0, 1) * (p.state === 'roll' || p.state === 'climb' ? 1 : 0.45);
        if (k > loud) loud = k;
        near = Math.min(near, d);
      }
      if (p.prop) p.prop.rotation.z = p.spin;
      // hide what is far away
      const dc = Math.hypot(p.x - ctx.camPos.x, p.z - ctx.camPos.z);
      p.root.visible = p.state !== 'off' && dc < (p.kind === 'jet' ? 5000 : 1800);
      // a fighter in the air gets more bombs fitted (it is a game)
      if (p.bombs && p.ammo < BOMBS && p.owner !== 'enemy') {
        p.reload += dt;
        if (p.reload > (p.air ? 3.5 : 1)) {
          p.reload = 0;
          p.ammo++;
        }
      }
    }
    this.stepBombs(dt);
    this.noise.jet = loud;
    this.noise.d = near;
  }

  // ------------------------------------------------------------------ bombs
  // let one go (from the pylon whose turn it is); it keeps the plane's speed
  drop(p) {
    if (!p.bombs || p.ammo <= 0) return null;
    const k = BOMBS - p.ammo;
    p.ammo--;
    p.reload = 0;
    const [bx, by, bz] = BOMB_AT[k];
    p.point(bx, by - 0.15, bz, _p);
    const cp = Math.cos(p.pitch);
    const v = { x: Math.sin(p.h) * cp * p.v, y: Math.sin(p.pitch) * p.v - p.sink - 1.5, z: Math.cos(p.h) * cp * p.v };
    let mesh = this.bombPool && this.bombPool.find((m) => !m.visible);
    if (!mesh) {
      mesh = new THREE.Mesh(this.bombGeo, this.mat);
      mesh.castShadow = true;
      this.scene.add(mesh);
      (this.bombPool = this.bombPool || []).push(mesh);
    }
    mesh.visible = true;
    const b = { x: _p.x, y: _p.y, z: _p.z, vx: v.x, vy: v.y, vz: v.z, mesh, t: 0, from: p };
    this.falling.push(b);
    p.sync();
    return b;
  }
  // one step of a falling bomb; returns what it hit ('ground', 'sea', 'building', 'plane') or null
  bombStep(b, dt) {
    b.vy -= G * dt;
    const dr = Math.exp(-0.015 * dt);
    b.vx *= dr;
    b.vz *= dr;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    const sea = b.x > WATERLINE && !onPier(b.x, b.z) && groundHeight(b.x, b.z, b.y) < 0;
    const gy = sea ? WATER_Y : groundHeight(b.x, b.z, b.y);
    if (b.y <= gy) {
      b.y = gy;
      return sea ? 'sea' : 'ground';
    }
    // a roof or a wall
    const C = this.city, arr = this._bn || (this._bn = []);
    C.near(b.x, b.z, 1, arr, C.grid);
    for (const o of arr) if (!o.off && o.h > 1.5 && b.x > o.x0 && b.x < o.x1 && b.z > o.z0 && b.z < o.z1 && b.y < o.h && b.y > o.y0) return 'building';
    return null;
  }
  stepBombs(dt) {
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const b = this.falling[i];
      b.t += dt;
      let hit = null;
      const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy, b.vz) * dt) / 3));
      for (let k = 0; k < n && !hit; k++) hit = this.bombStep(b, dt / n);
      // nose along the way it falls
      _dv.set(b.vx, b.vy, b.vz).normalize();
      b.mesh.quaternion.setFromUnitVectors(_fwd, _dv);
      b.mesh.position.set(b.x, b.y, b.z);
      if (hit || b.t > 40) {
        b.mesh.visible = false;
        this.falling.splice(i, 1);
        if (hit && this.onBomb) this.onBomb(b.x, b.y, b.z, hit, b);
      }
    }
  }
  // where a bomb let go now would land (for the ring on the ground)
  predict(p, out) {
    if (!p.bombs || !p.air) return null;
    const cp = Math.cos(p.pitch);
    p.point(0, 1, 0, _p);
    const b = { x: _p.x, y: _p.y, z: _p.z, vx: Math.sin(p.h) * cp * p.v, vy: Math.sin(p.pitch) * p.v - p.sink - 1.5, vz: Math.cos(p.h) * cp * p.v };
    for (let k = 0; k < 400; k++) {
      const hit = this.bombStep(b, 0.05);
      if (hit) {
        out.set(b.x, b.y, b.z);
        out.hit = hit;
        return out;
      }
    }
    return null;
  }
}

// distance along ray (o, unit d) to a rod from A to B of radius r, or null
function raySegment(o, d, A, B, r, max) {
  const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z;
  const wx = o.x - A.x, wy = o.y - A.y, wz = o.z - A.z;
  const a = d.x * d.x + d.y * d.y + d.z * d.z, b = d.x * ux + d.y * uy + d.z * uz, c = ux * ux + uy * uy + uz * uz;
  const dd = d.x * wx + d.y * wy + d.z * wz, e = ux * wx + uy * wy + uz * wz;
  const den = a * c - b * b;
  let t = den > 1e-9 ? (b * e - c * dd) / den : 0, s = den > 1e-9 ? (a * e - b * dd) / den : 0;
  s = clamp(s, 0, 1);
  t = (b * s - dd) / a;
  if (t < 0 || t > max) return null;
  const px = o.x + d.x * t - (A.x + ux * s), py = o.y + d.y * t - (A.y + uy * s), pz = o.z + d.z * t - (A.z + uz * s);
  const dist2 = px * px + py * py + pz * pz;
  if (dist2 > r * r) return null;
  return Math.max(0, t - Math.sqrt(r * r - dist2));
}
