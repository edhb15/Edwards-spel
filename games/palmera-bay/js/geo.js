// Geometry builder: collects quads and boxes (with uv and optional vertex colours)
// so that a whole district can become one mesh per material.
import * as THREE from '../lib/three.min.js';

const UP = new THREE.Vector3(0, 1, 0);
const tmpC = new THREE.Color();

export class GB {
  constructor(colors = false) {
    this.p = [];
    this.n = [];
    this.u = [];
    this.c = colors ? [] : null;
    this.i = [];
  }
  get count() {
    return this.p.length / 3;
  }
  vert(x, y, z, nx, ny, nz, u, v, col) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.u.push(u, v);
    if (this.c) this.c.push(col ? col.r : 1, col ? col.g : 1, col ? col.b : 1);
  }
  // a, b, c, d counter-clockwise seen from the front; uvs as [u,v] pairs
  quad(a, b, c, d, n, uva, uvb, uvc, uvd, col) {
    const o = this.count;
    this.vert(a[0], a[1], a[2], n[0], n[1], n[2], uva[0], uva[1], col);
    this.vert(b[0], b[1], b[2], n[0], n[1], n[2], uvb[0], uvb[1], col);
    this.vert(c[0], c[1], c[2], n[0], n[1], n[2], uvc[0], uvc[1], col);
    this.vert(d[0], d[1], d[2], n[0], n[1], n[2], uvd[0], uvd[1], col);
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  // vertical wall from P to Q (left to right seen from outside)
  wall(px, pz, qx, qz, y0, y1, u0 = 0, us = 1, vs = 1, v0 = 0, col) {
    const dx = qx - px, dz = qz - pz;
    const len = Math.hypot(dx, dz) || 1;
    const n = [-dz / len, 0, dx / len];
    const u1 = u0 + len * us;
    const va = v0, vb = v0 + (y1 - y0) * vs;
    this.quad([px, y0, pz], [qx, y0, qz], [qx, y1, qz], [px, y1, pz], n, [u0, va], [u1, va], [u1, vb], [u0, vb], col);
  }
  // horizontal rectangle facing up (or down)
  flat(x0, z0, x1, z1, y, us = 1, col, down = false, uoff = 0, voff = 0) {
    if (!down)
      this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0],
        [x0 * us + uoff, -z1 * us + voff], [x1 * us + uoff, -z1 * us + voff], [x1 * us + uoff, -z0 * us + voff], [x0 * us + uoff, -z0 * us + voff], col);
    else
      this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], [0, 0], [1, 0], [1, 1], [0, 1], col);
  }
  // axis-aligned box from corner to corner (all 6 faces unless told otherwise)
  box(x0, y0, z0, x1, y1, z1, col, us = 0.5, { bottom = false, top = true } = {}) {
    this.wall(x1, z0, x0, z0, y0, y1, 0, us, us, 0, col);
    this.wall(x0, z0, x0, z1, y0, y1, 0, us, us, 0, col);
    this.wall(x0, z1, x1, z1, y0, y1, 0, us, us, 0, col);
    this.wall(x1, z1, x1, z0, y0, y1, 0, us, us, 0, col);
    if (top) this.flat(x0, z0, x1, z1, y1, us, col);
    if (bottom) this.flat(x0, z0, x1, z1, y0, us, col, true);
  }
  // rotated box: centre, size, rotation around y
  obox(cx, cy, cz, sx, sy, sz, rot, col) {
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
  // add an existing BufferGeometry (with optional colour) transformed by matrix
  addGeometry(geo, matrix, col) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
    const v = new THREE.Vector3(), nn = new THREE.Vector3();
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const o = this.count;
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(matrix);
      nn.fromBufferAttribute(nrm, k).applyMatrix3(nm).normalize();
      this.vert(v.x, v.y, v.z, nn.x, nn.y, nn.z, uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0, col);
      this.i.push(o + k);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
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
