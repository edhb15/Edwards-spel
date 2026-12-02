// Small helpers for building merged, vertex-coloured geometry (one draw call per batch).
import * as THREE from '../lib/three.min.js';

const tmpColor = new THREE.Color();

export function col(hex) {
  tmpColor.set(hex);
  return [tmpColor.r, tmpColor.g, tmpColor.b];
}

export function shade(c, f) {
  return [Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)];
}

// A growing buffer of triangles with position / normal / colour / uv.
export class Batch {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.uv = [];
  }
  get empty() {
    return this.p.length === 0;
  }
  // Quad from 4 corners (counter-clockwise seen from the front).
  // colors: optional array of 4 per-corner colours (for soft shading gradients)
  quad(a, b, c, d, normal, color, uvs, colors) {
    const pts = [a, b, c, a, c, d];
    const u = uvs || [[0, 0], [1, 0], [1, 1], [0, 1]];
    const us = [u[0], u[1], u[2], u[0], u[2], u[3]];
    const cs = colors ? [colors[0], colors[1], colors[2], colors[0], colors[2], colors[3]] : null;
    for (let i = 0; i < 6; i++) {
      this.p.push(pts[i][0], pts[i][1], pts[i][2]);
      this.n.push(normal[0], normal[1], normal[2]);
      const cc = cs ? cs[i] : color;
      this.c.push(cc[0], cc[1], cc[2]);
      this.uv.push(us[i][0], us[i][1]);
    }
  }
  // Horizontal quad facing up (y = h) or down.
  hquad(x0, z0, x1, z1, y, up, color, uvScale) {
    const s = uvScale || 1;
    const uv = [[x0 / s, -z0 / s], [x1 / s, -z0 / s], [x1 / s, -z1 / s], [x0 / s, -z1 / s]];
    if (up) this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], color, [uv[3], uv[2], uv[1], uv[0]]);
    else this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, -1, 0], color, uv);
  }
  // Vertical quad on the line z = const (normal ±z) or x = const (normal ±x).
  // colorTop: optional colour at the top edge (vertical gradient)
  vquadZ(x0, x1, z, y0, y1, nz, color, uvScale, colorTop) {
    const s = uvScale || 1;
    const t = colorTop || color;
    if (nz < 0) this.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], [0, 0, -1], color, [[x1 / s, y0 / s], [x0 / s, y0 / s], [x0 / s, y1 / s], [x1 / s, y1 / s]], colorTop ? [color, color, t, t] : null);
    else this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1], color, [[x0 / s, y0 / s], [x1 / s, y0 / s], [x1 / s, y1 / s], [x0 / s, y1 / s]], colorTop ? [color, color, t, t] : null);
  }
  vquadX(z0, z1, x, y0, y1, nx, color, uvScale, colorTop) {
    const s = uvScale || 1;
    const t = colorTop || color;
    if (nx < 0) this.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [-1, 0, 0], color, [[z0 / s, y0 / s], [z1 / s, y0 / s], [z1 / s, y1 / s], [z0 / s, y1 / s]], colorTop ? [color, color, t, t] : null);
    else this.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], [1, 0, 0], color, [[z1 / s, y0 / s], [z0 / s, y0 / s], [z0 / s, y1 / s], [z1 / s, y1 / s]], colorTop ? [color, color, t, t] : null);
  }
  // Axis-aligned box (min corner / max corner), all six faces unless skip says otherwise.
  box(x0, y0, z0, x1, y1, z1, color, skipBottom) {
    const top = shade(color, 1.08);
    const side = color;
    const dark = shade(color, 0.86);
    this.hquad(x0, z0, x1, z1, y1, true, top);
    if (!skipBottom) this.hquad(x0, z0, x1, z1, y0, false, dark);
    this.vquadZ(x0, x1, z0, y0, y1, -1, side);
    this.vquadZ(x0, x1, z1, y0, y1, 1, dark);
    this.vquadX(z0, z1, x0, y0, y1, -1, dark);
    this.vquadX(z0, z1, x1, y0, y1, 1, side);
  }
  // Box centred on (cx, cz) standing on y0, rotated by ry around its centre.
  rbox(cx, y0, cz, w, h, d, ry, color) {
    if (!ry) return this.box(cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, color);
    const start = this.p.length;
    this.box(-w / 2, y0, -d / 2, w / 2, y0 + h, d / 2, color);
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    for (let i = start; i < this.p.length; i += 3) {
      const x = this.p[i];
      const z = this.p[i + 2];
      this.p[i] = cx + x * cos + z * sin;
      this.p[i + 2] = cz - x * sin + z * cos;
      const nx = this.n[i];
      const nz = this.n[i + 2];
      this.n[i] = nx * cos + nz * sin;
      this.n[i + 2] = -nx * sin + nz * cos;
    }
  }
  // lightUV: function (x, z) -> [u, v] for the baked light map (second uv set). Vertical faces
  // sample the light a little in front of themselves so they get the light of the room they face.
  geometry(lightUV) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (lightUV) {
      const n = this.p.length / 3;
      const uv1 = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const q = lightUV(this.p[i * 3] + this.n[i * 3] * 0.14, this.p[i * 3 + 2] + this.n[i * 3 + 2] * 0.14);
        uv1[i * 2] = q[0];
        uv1[i * 2 + 1] = q[1];
      }
      g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    }
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// Builder for small props: local coordinates, origin at the base centre.
// Parts are boxes, cylinders and spheres; everything becomes one vertex-coloured geometry.
export class Shape {
  constructor() {
    this.geos = [];
  }
  add(geo, color, x, y, z, rx, ry, rz) {
    const g = geo.toNonIndexed ? (geo.index ? geo.toNonIndexed() : geo) : geo;
    if (rx || ry || rz) g.rotateX(rx || 0).rotateY(ry || 0).rotateZ(rz || 0);
    g.translate(x || 0, y || 0, z || 0);
    const c = col(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c[0];
      arr[i * 3 + 1] = c[1];
      arr[i * 3 + 2] = c[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    this.geos.push(g);
    return this;
  }
  // box by size, with its bottom at y
  box(w, h, d, color, x, y, z, rx, ry, rz) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, (y || 0) + h / 2, z, rx, ry, rz);
  }
  // box centred at (x, y, z)
  cbox(w, h, d, color, x, y, z, rx, ry, rz) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }
  cyl(rt, rb, h, color, x, y, z, seg, rx, ry, rz) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, Math.min(seg || 8, 10)), color, x, (y || 0) + h / 2, z, rx, ry, rz);
  }
  ccyl(rt, rb, h, color, x, y, z, seg, rx, ry, rz) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, Math.min(seg || 8, 10)), color, x, y, z, rx, ry, rz);
  }
  sphere(r, color, x, y, z, seg, sy) {
    const sg = Math.min(seg || 7, 7);
    const g = new THREE.SphereGeometry(r, sg, Math.max(4, Math.round(sg * 0.7)));
    if (sy) g.scale(1, sy, 1);
    return this.add(g, color, x, y, z);
  }
  geometry() {
    let count = 0;
    for (const g of this.geos) count += g.attributes.position.count;
    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const colr = new Float32Array(count * 3);
    let o = 0;
    for (const g of this.geos) {
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      colr.set(g.attributes.color.array, o * 3);
      o += g.attributes.position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    out.computeBoundingBox();
    out.computeBoundingSphere();
    return out;
  }
}

// Append a (non-indexed, coloured) geometry transformed by a matrix into a Batch.
const v3 = new THREE.Vector3();
const n3 = new THREE.Matrix3();
export function appendGeometry(batch, geo, matrix) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const colr = geo.attributes.color;
  n3.getNormalMatrix(matrix);
  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i).applyMatrix4(matrix);
    batch.p.push(v3.x, v3.y, v3.z);
    v3.fromBufferAttribute(nor, i).applyMatrix3(n3).normalize();
    batch.n.push(v3.x, v3.y, v3.z);
    batch.c.push(colr.getX(i), colr.getY(i), colr.getZ(i));
    batch.uv.push(0, 0);
  }
}

// Seeded random numbers so the school looks the same every time.
export function rng(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
