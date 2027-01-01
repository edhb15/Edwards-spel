// Geometry builder: collects quads and boxes (with uv and optional vertex colours)
// so that a whole district can become one mesh per material.
import * as THREE from '../lib/three.min.js';

const UP = new THREE.Vector3(0, 1, 0);
const SPH = {};
const CYL = {};
const SPHERE = (seg) => SPH[seg] || (SPH[seg] = new THREE.SphereGeometry(1, seg, Math.max(3, seg - 2)).toNonIndexed());
const tmpC = new THREE.Color();

// A list of numbers that grows like an array (push, length) but stores them as 32-bit numbers:
// half the memory of a plain array while a whole district is built (phones run out of memory).
class Grow {
  constructor(T) {
    this.T = T;
    this.a = new T(96);
    this.length = 0;
  }
  push() {
    const k = arguments.length;
    let o = this.length;
    if (o + k > this.a.length) {
      let m = this.a.length * 2;
      while (m < o + k) m *= 2;
      const b = new this.T(m);
      b.set(this.a.subarray(0, o));
      this.a = b;
    }
    const a = this.a;
    for (let i = 0; i < k; i++) a[o++] = arguments[i];
    this.length = o;
  }
  // the same for two or three numbers, much quicker (this is where most of the time goes)
  room(k) {
    let m = this.a.length * 2;
    while (m < this.length + k) m *= 2;
    const b = new this.T(m);
    b.set(this.a.subarray(0, this.length));
    this.a = b;
  }
  push2(x, y) {
    const o = this.length;
    if (o + 2 > this.a.length) this.room(2);
    this.a[o] = x;
    this.a[o + 1] = y;
    this.length = o + 2;
  }
  push3(x, y, z) {
    const o = this.length;
    if (o + 3 > this.a.length) this.room(3);
    this.a[o] = x;
    this.a[o + 1] = y;
    this.a[o + 2] = z;
    this.length = o + 3;
  }
  // a copy of exactly the right size
  take(T = this.T) {
    return T === this.T ? this.a.slice(0, this.length) : T.from(this.a.subarray(0, this.length));
  }
}

// Every vertex remembers which building it belongs to (0: none), so that a building can fall down
// on its own even though a whole district is one mesh (see destroy.js). tag(id) sets the building
// that the next vertices go to, whichever builder they are added to.
let TAG = 0;
export function tag(id = 0) {
  const was = TAG;
  TAG = id;
  return was;
}
export const tagNow = () => TAG;

// Where things are built. place({x, z, y, rot}) puts everything that is built next in a frame of its
// own: turned rot round the y axis and moved to (x, y, z), so a house can be drawn as if it stood at
// the origin and still end up at any angle on any hill. place(null) goes back to the world.
// Without a place, everything stands on the ground: setGround(h) gives the height of the land, flat
// things are draped over it and the rest is lifted to it.
let PL = null, GROUND = null, DY = 0, BUSY = false;
export function place(p) {
  const was = PL;
  PL = p ? { x: 0, z: 0, y: 0, rot: 0, ...p, c: Math.cos(p.rot || 0), s: Math.sin(p.rot || 0) } : null;
  return was;
}
export const placeNow = () => PL;
export function setGround(h) {
  const was = GROUND;
  GROUND = h;
  return was;
}
export const groundNow = () => (PL ? null : GROUND);
// from a place's own coordinates to the world, and back
export const toWorld = (p, x, z) => (p ? [p.x + x * p.c + z * p.s, p.z - x * p.s + z * p.c] : [x, z]);
export const toLocal = (p, x, z) => (p ? [(x - p.x) * p.c - (z - p.z) * p.s, (x - p.x) * p.s + (z - p.z) * p.c] : [x, z]);
// the same for a point of a thing that is not in a builder: [x, z, how much to lift it, how much to turn it]
export function lifted(x, z) {
  if (PL) return [PL.x + x * PL.c + z * PL.s, PL.z - x * PL.s + z * PL.c, PL.y, PL.rot];
  return [x, z, GROUND ? GROUND(x, z) : 0, 0];
}
const DRAPE = 12; // the size of the ground's triangles in town
const OFF = 6; // (the grid's lines go through x = 6, 18, 30 ... + n * 84)
function lift(gb, x, z, fn) {
  BUSY = true;
  DY = GROUND(x, z);
  fn();
  DY = 0;
  BUSY = false;
}
const cut = (a, b) => {
  const out = [a];
  for (let c = Math.ceil((a - OFF + 1e-6) / DRAPE) * DRAPE + OFF; c < b - 1e-6; c += DRAPE) out.push(c);
  out.push(b);
  return out;
};

export class GB {
  constructor(colors = false) {
    this.p = new Grow(Float32Array);
    this.n = new Grow(Float32Array);
    this.u = new Grow(Float32Array);
    this.c = colors ? new Grow(Float32Array) : null;
    this.i = new Grow(Uint32Array);
    this.b = null; // building ids (made the first time a tagged vertex comes in)
  }
  get count() {
    return this.p.length / 3;
  }
  // start over, keeping the room it has made (geometry() copies what it needs)
  empty() {
    this.p.length = this.n.length = this.u.length = this.i.length = 0;
    if (this.c) this.c.length = 0;
    this.b = null;
  }
  vert(x, y, z, nx, ny, nz, u, v, col) {
    if (TAG || this.b) {
      if (!this.b) {
        this.b = new Grow(Float32Array);
        for (let k = this.p.length / 3; k > 0; k--) this.b.push(0);
      }
      this.b.push(TAG);
    }
    if (PL) {
      const { c, s } = PL, wx = PL.x + x * c + z * s;
      z = PL.z - x * s + z * c;
      x = wx;
      y += PL.y;
      const mx = nx * c + nz * s;
      nz = nz * c - nx * s;
      nx = mx;
    }
    this.p.push3(x, y + DY, z);
    this.n.push3(nx, ny, nz);
    this.u.push2(u, v);
    if (this.c) this.c.push3(col ? col.r : 1, col ? col.g : 1, col ? col.b : 1);
  }
  // a, b, c, d counter-clockwise seen from the front; uvs as [u,v] pairs
  quad(a, b, c, d, n, uva, uvb, uvc, uvd, col) {
    const o = this.count;
    this.vert(a[0], a[1], a[2], n[0], n[1], n[2], uva[0], uva[1], col);
    this.vert(b[0], b[1], b[2], n[0], n[1], n[2], uvb[0], uvb[1], col);
    this.vert(c[0], c[1], c[2], n[0], n[1], n[2], uvc[0], uvc[1], col);
    this.vert(d[0], d[1], d[2], n[0], n[1], n[2], uvd[0], uvd[1], col);
    this.i.push3(o, o + 1, o + 2);
    this.i.push3(o, o + 2, o + 3);
  }
  // vertical wall from P to Q (left to right seen from outside)
  wall(px, pz, qx, qz, y0, y1, u0 = 0, us = 1, vs = 1, v0 = 0, col) {
    const dx = qx - px, dz = qz - pz;
    if (GROUND && !PL && !BUSY) {
      if (y1 < 1 && (!dx || !dz) && Math.abs(dx + dz) > 2) return this.kerb(px, pz, qx, qz, y0, y1, u0, us, vs, v0, col);
      return lift(this, (px + qx) / 2, (pz + qz) / 2, () => this.wall(px, pz, qx, qz, y0, y1, u0, us, vs, v0, col));
    }
    const len = Math.hypot(dx, dz) || 1;
    const n = [-dz / len, 0, dx / len];
    const u1 = u0 + len * us;
    const va = v0, vb = v0 + (y1 - y0) * vs;
    this.quad([px, y0, pz], [qx, y0, qz], [qx, y1, qz], [px, y1, pz], n, [u0, va], [u1, va], [u1, vb], [u0, vb], col);
  }
  // a low wall (a kerb) that follows the ground
  kerb(px, pz, qx, qz, y0, y1, u0, us, vs, v0, col) {
    const along = Math.abs(qx - px) > Math.abs(qz - pz);
    const a = along ? px : pz, b = along ? qx : qz, len = Math.abs(b - a);
    const cs = cut(Math.min(a, b), Math.max(a, b));
    if (b < a) cs.reverse();
    const n = [-(qz - pz) / len, 0, (qx - px) / len];
    BUSY = true;
    for (let i = 0; i < cs.length - 1; i++) {
      const [ax, az, bx, bz] = along ? [cs[i], pz, cs[i + 1], pz] : [px, cs[i], px, cs[i + 1]];
      const ga = GROUND(ax, az), gb = GROUND(bx, bz), ua = u0 + Math.abs(cs[i] - a) * us, ub = u0 + Math.abs(cs[i + 1] - a) * us, vb = v0 + (y1 - y0) * vs;
      this.quad([ax, ga + y0, az], [bx, gb + y0, bz], [bx, gb + y1, bz], [ax, ga + y1, az], n, [ua, v0], [ub, v0], [ub, vb], [ua, vb], col);
    }
    BUSY = false;
  }
  // a flat rectangle laid over the ground like a cloth, exactly on the ground's own triangles
  drape(x0, z0, x1, z1, y, us, col, uo, vo) {
    let xs = cut(x0, x1), zs = cut(z0, z1);
    BUSY = true;
    const cell = (v) => Math.floor((v - OFF) / DRAPE) * DRAPE + OFF;
    // (flat land needs no cuts)
    let level = true;
    for (let x = cell(x0); level && x < x1 + DRAPE; x += DRAPE) for (let z = cell(z0); z < z1 + DRAPE; z += DRAPE) if (GROUND(x, z) !== 0) { level = false; break; }
    if (level) {
      this.flat(x0, z0, x1, z1, y, us, col, false, uo, vo);
      BUSY = false;
      return;
    }
    for (let i = 0; i < xs.length - 1; i++)
      for (let j = 0; j < zs.length - 1; j++) {
        const a = xs[i], b = xs[i + 1], c = zs[j], d = zs[j + 1];
        const cx = cell((a + b) / 2), cz = cell((c + d) / 2);
        const h00 = GROUND(cx, cz), h10 = GROUND(cx + DRAPE, cz), h01 = GROUND(cx, cz + DRAPE), h11 = GROUND(cx + DRAPE, cz + DRAPE);
        const parts = [];
        if (Math.abs(h00 + h11 - h10 - h01) < 0.004) parts.push([[a, c], [a, d], [b, d], [b, c]]);
        else {
          // two triangles, split along x - cx = z - cz
          const box = [[a, c], [a, d], [b, d], [b, c]];
          for (const s of [1, -1]) {
            const poly = [];
            for (let k = 0; k < 4; k++) {
              const p = box[k], q = box[(k + 1) % 4];
              const fp = (p[0] - cx - (p[1] - cz)) * s, fq = (q[0] - cx - (q[1] - cz)) * s;
              if (fp >= -1e-9) poly.push(p);
              if ((fp > 1e-9 && fq < -1e-9) || (fp < -1e-9 && fq > 1e-9)) {
                const t = fp / (fp - fq);
                poly.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
              }
            }
            if (poly.length >= 3) parts.push(poly);
          }
        }
        for (const poly of parts) {
          const o = this.count;
          for (const [x, z] of poly) {
            const gx = (GROUND(x + 4, z) - GROUND(x - 4, z)) / 8, gz = (GROUND(x, z + 4) - GROUND(x, z - 4)) / 8, l = 1 / Math.hypot(gx, 1, gz);
            this.vert(x, GROUND(x, z) + y, z, -gx * l, l, -gz * l, x * us + uo, -z * us + vo, col);
          }
          for (let k = 1; k < poly.length - 1; k++) this.i.push(o, o + k, o + k + 1);
        }
      }
    BUSY = false;
  }
  // horizontal rectangle facing up (or down)
  flat(x0, z0, x1, z1, y, us = 1, col, down = false, uoff = 0, voff = 0) {
    if (GROUND && !PL && !BUSY) {
      if (!down && y < 1) return this.drape(x0, z0, x1, z1, y, us, col, uoff, voff);
      return lift(this, (x0 + x1) / 2, (z0 + z1) / 2, () => this.flat(x0, z0, x1, z1, y, us, col, down, uoff, voff));
    }
    if (!down)
      this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0],
        [x0 * us + uoff, -z1 * us + voff], [x1 * us + uoff, -z1 * us + voff], [x1 * us + uoff, -z0 * us + voff], [x0 * us + uoff, -z0 * us + voff], col);
    else
      this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], [0, 0], [1, 0], [1, 1], [0, 1], col);
  }
  // axis-aligned box from corner to corner (all 6 faces unless told otherwise)
  box(x0, y0, z0, x1, y1, z1, col, us = 0.5, { bottom = false, top = true, skip = '' } = {}) {
    if (GROUND && !PL && !BUSY) return lift(this, (x0 + x1) / 2, (z0 + z1) / 2, () => this.box(x0, y0, z0, x1, y1, z1, col, us, { bottom, top, skip }));
    if (skip !== 'N') this.wall(x1, z0, x0, z0, y0, y1, 0, us, us, 0, col);
    if (skip !== 'W') this.wall(x0, z0, x0, z1, y0, y1, 0, us, us, 0, col);
    if (skip !== 'S') this.wall(x0, z1, x1, z1, y0, y1, 0, us, us, 0, col);
    if (skip !== 'E') this.wall(x1, z1, x1, z0, y0, y1, 0, us, us, 0, col);
    if (top) this.flat(x0, z0, x1, z1, y1, us, col);
    if (bottom) this.flat(x0, z0, x1, z1, y0, us, col, true);
  }
  // rotated box: centre, size, rotation around y
  obox(cx, cy, cz, sx, sy, sz, rot, col) {
    if (GROUND && !PL && !BUSY) return lift(this, cx, cz, () => this.obox(cx, cy, cz, sx, sy, sz, rot, col));
    const c = Math.cos(rot), s = Math.sin(rot);
    const hx = sx / 2, hz = sz / 2;
    const pt = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
    const p = [pt(hx, -hz), pt(-hx, -hz), pt(-hx, hz), pt(hx, hz)];
    const y0 = cy - sy / 2, y1 = cy + sy / 2;
    for (let k = 0; k < 4; k++) {
      const a = p[k], b = p[(k + 1) % 4];
      this.wall(a[0], a[1], b[0], b[1], y0, y1, 0, 0.5, 0.5, 0, col);
    }
    const n = [0, 1, 0];
    this.quad([p[2][0], y1, p[2][1]], [p[3][0], y1, p[3][1]], [p[0][0], y1, p[0][1]], [p[1][0], y1, p[1][1]], n, [0, 0], [1, 0], [1, 1], [0, 1], col);
  }
  // run fn with everything it draws lifted onto the ground at (x, z) (see lift)
  onGround(x, z, fn) {
    if (GROUND && !PL && !BUSY) lift(this, x, z, fn);
    else fn();
  }
  // add an existing BufferGeometry (with optional colour) transformed by matrix
  addGeometry(geo, matrix, col) {
    if (GROUND && !PL && !BUSY) return lift(this, matrix.elements[12], matrix.elements[14], () => this.addGeometry(geo, matrix, col));
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
    const v = new THREE.Vector3(), nn = new THREE.Vector3();
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const flip = matrix.determinant() < 0; // a mirroring matrix turns the triangles inside out
    const o = this.count;
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(matrix);
      nn.fromBufferAttribute(nrm, k).applyMatrix3(nm).normalize();
      this.vert(v.x, v.y, v.z, nn.x, nn.y, nn.z, uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0, col);
    }
    for (let k = 0; k + 2 < pos.count; k += 3) {
      if (flip) this.i.push(o + k, o + k + 2, o + k + 1);
      else this.i.push(o + k, o + k + 1, o + k + 2);
    }
  }
  // a wall from P to Q (like wall()) with rectangular openings: holes are [a0, a1, y0, y1],
  // a measured along the wall from P
  wallHoles(px, pz, qx, qz, y0, y1, holes, u0 = 0, us = 1, vs = 1, v0 = 0, col) {
    if (!holes || !holes.length) return this.wall(px, pz, qx, qz, y0, y1, u0, us, vs, v0, col);
    const dx = qx - px, dz = qz - pz;
    const len = Math.hypot(dx, dz) || 1;
    const ex = dx / len, ez = dz / len;
    const n = [-ez, 0, ex];
    const xs = [0, len];
    for (const h of holes) xs.push(Math.min(len, Math.max(0, h[0])), Math.min(len, Math.max(0, h[1])));
    xs.sort((a, b) => a - b);
    const emit = (xa, xb, ya, yb) => {
      if (yb - ya < 1e-4) return;
      const ua = u0 + xa * us, ub = u0 + xb * us, va = v0 + (ya - y0) * vs, vb = v0 + (yb - y0) * vs;
      this.quad([px + ex * xa, ya, pz + ez * xa], [px + ex * xb, ya, pz + ez * xb], [px + ex * xb, yb, pz + ez * xb], [px + ex * xa, yb, pz + ez * xa], n,
        [ua, va], [ub, va], [ub, vb], [ua, vb], col);
    };
    for (let i = 0; i < xs.length - 1; i++) {
      const xa = xs[i], xb = xs[i + 1];
      if (xb - xa < 1e-4) continue;
      const cover = [];
      for (const h of holes) if (h[0] <= xa + 1e-5 && h[1] >= xb - 1e-5) cover.push([Math.max(h[2], y0), Math.min(h[3], y1)]);
      cover.sort((a, b) => a[0] - b[0]);
      let y = y0;
      for (const [h0, h1] of cover) {
        if (h0 > y) emit(xa, xb, y, h0);
        y = Math.max(y, h1);
      }
      if (y < y1) emit(xa, xb, y, y1);
    }
  }
  // the inner faces of an opening (sides, top and optionally the sill) through a wall of the
  // given depth; the wall runs from P to Q and its outside faces the normal of wall()
  reveal(px, pz, qx, qz, h, depth, col, sill = true) {
    const dx = qx - px, dz = qz - pz;
    const len = Math.hypot(dx, dz) || 1;
    const ex = dx / len, ez = dz / len;
    const ix = ez * depth, iz = -ex * depth; // inwards
    const [a0, a1, y0, y1] = h;
    const A = [px + ex * a0, pz + ez * a0], B = [px + ex * a1, pz + ez * a1];
    // side at a0 faces +e, side at a1 faces -e, head faces down, sill faces up
    this.face([A[0] + ix, y0, A[1] + iz], [A[0], y0, A[1]], [A[0], y1, A[1]], [A[0] + ix, y1, A[1] + iz], [ex, 0, ez], col);
    this.face([B[0], y0, B[1]], [B[0] + ix, y0, B[1] + iz], [B[0] + ix, y1, B[1] + iz], [B[0], y1, B[1]], [-ex, 0, -ez], col);
    this.face([A[0], y1, A[1]], [B[0], y1, B[1]], [B[0] + ix, y1, B[1] + iz], [A[0] + ix, y1, A[1] + iz], [0, -1, 0], col);
    if (sill) this.face([A[0] + ix, y0, A[1] + iz], [B[0] + ix, y0, B[1] + iz], [B[0], y0, B[1]], [A[0], y0, A[1]], [0, 1, 0], col);
  }
  // any flat quad: points in order around it, n = the side it should face (winding is fixed up)
  face(a, b, c, d, n, col, us = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) [b, d] = [d, b];
    // planar uvs along the face's main axes
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]);
    const UV = (p) => (ay > 0.7 ? [p[0] * us, -p[2] * us] : ax > 0.7 ? [p[2] * us, p[1] * us] : [p[0] * us, p[1] * us]);
    this.quad(a, b, c, d, n, UV(a), UV(b), UV(c), UV(d), col);
  }
  // a cylinder standing on y0 (or any THREE geometry centred at x,y,z)
  cyl(x, y0, z, r0, r1, h, col, seg = 8, open = false) {
    // one shared unit cylinder per shape, scaled into place
    const s = Math.max(r0, r1) || 1e-3;
    const a = r0 / s, b = r1 / s;
    const key = seg + (open ? 'o' : 'c') + a.toFixed(2) + '|' + b.toFixed(2);
    const g = CYL[key] || (CYL[key] = new THREE.CylinderGeometry(b, a, 1, seg, 1, open).toNonIndexed());
    this.addGeometry(g, new THREE.Matrix4().makeScale(s, h, s).setPosition(x, y0 + h / 2, z), col);
  }
  ball(x, y, z, sx, sy, sz, col, seg = 6) {
    this.addGeometry(SPHERE(seg), new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z), col);
  }
  // The finished geometry, packed small: normals and colours are bytes (they were 32-bit numbers),
  // and what a material does not use is left out ({ uv: false } for plain painted things). It is
  // about half the memory, and less for the graphics chip to read: phones stay cooler.
  geometry({ uv = true } = {}) {
    const g = new THREE.BufferGeometry(), n = this.count;
    g.setAttribute('position', new THREE.BufferAttribute(this.p.take(), 3));
    const bytes = (src, k, T, name) => {
      const a = new T(n * 4), s = src.a;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 3; j++) {
          const v = s[i * 3 + j];
          a[i * 4 + j] = Math.round((v > 1 ? 1 : v < -1 ? -1 : v) * k);
        }
      g.setAttribute(name, new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a, 4), 3, 0, true));
    };
    bytes(this.n, 127, Int8Array, 'normal');
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(this.u.take(), 2));
    if (this.c) bytes(this.c, 255, Uint8Array, 'color');
    if (this.b) {
      const a = new Uint16Array(n * 2);
      for (let i = 0; i < n; i++) a[i * 2] = this.b.a[i];
      g.setAttribute('bid', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a, 2), 1, 0, false));
    }
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? this.i.take() : this.i.take(Uint16Array), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// Once a mesh is on the graphics chip, its copy in JavaScript is dead weight. lean(geometry) lets it
// go after the upload: only for meshes that are never changed or read again (the town's walls, floors
// and trim), and never for a geometry that is shared with something built later.
function drop() {
  this.array = null;
}
export function lean(g) {
  for (const k in g.attributes) (g.attributes[k].data || g.attributes[k]).onUpload(drop);
  if (g.index) g.index.onUpload(drop);
  return g;
}

export function col(hex, jitter = 0, r) {
  const c = new THREE.Color(hex);
  if (jitter && r) c.offsetHSL(0, 0, (r() - 0.5) * jitter);
  return c;
}

// colour every vertex of a geometry (for merging parts with different colours)
export function paint(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  tmpC.set(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = tmpC.r;
    a[i * 3 + 1] = tmpC.g;
    a[i * 3 + 2] = tmpC.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

export { UP };
