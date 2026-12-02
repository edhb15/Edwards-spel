// The building is cut into 8 × 8 m tiles. Only tiles you can actually see are drawn.
import * as THREE from '../lib/three.min.js';
import { Batch } from './geo.js';
import { OX, OZ, NX, NZ, CELL } from './map.js';

export const TILE = 12;
export const TX = Math.ceil((NX * CELL) / TILE);
export const TZ = Math.ceil((NZ * CELL) / TILE);
export const TILE_CELLS = TILE / CELL;

export function tileOf(x, z) {
  const tx = Math.max(0, Math.min(TX - 1, Math.floor((x - OX) / TILE)));
  const tz = Math.max(0, Math.min(TZ - 1, Math.floor((z - OZ) / TILE)));
  return tz * TX + tx;
}

// world (x, z) -> uv of the baked light map
export function lightUV(x, z) {
  return [(x - OX) / (NX * CELL), (z - OZ) / (NZ * CELL)];
}

// Split [a0, a1] at tile borders (origin o).
export function splitRange(a0, a1, o) {
  const out = [];
  let s = a0;
  while (s < a1 - 1e-6) {
    const edge = o + (Math.floor((s - o) / TILE + 1e-9) + 1) * TILE;
    const e = Math.min(a1, edge);
    out.push([s, e]);
    s = e;
  }
  return out;
}

// Same drawing calls as Batch, but every piece goes to the tile it is in (long walls are cut up).
export class TileBatch {
  constructor() {
    this.tiles = new Map();
  }
  at(x, z) {
    const t = tileOf(x, z);
    let b = this.tiles.get(t);
    if (!b) this.tiles.set(t, (b = new Batch()));
    return b;
  }
  hquad(x0, z0, x1, z1, y, up, color, uvScale) {
    for (const [a, b] of splitRange(x0, x1, OX)) for (const [c, d] of splitRange(z0, z1, OZ)) this.at((a + b) / 2, (c + d) / 2).hquad(a, c, b, d, y, up, color, uvScale);
  }
  vquadZ(x0, x1, z, y0, y1, nz, color, uvScale, colorTop) {
    for (const [a, b] of splitRange(x0, x1, OX)) this.at((a + b) / 2, z + nz * 0.05).vquadZ(a, b, z, y0, y1, nz, color, uvScale, colorTop);
  }
  vquadX(z0, z1, x, y0, y1, nx, color, uvScale, colorTop) {
    for (const [a, b] of splitRange(z0, z1, OZ)) this.at(x + nx * 0.05, (a + b) / 2).vquadX(a, b, x, y0, y1, nx, color, uvScale, colorTop);
  }
  box(x0, y0, z0, x1, y1, z1, color, skipBottom) {
    for (const [a, b] of splitRange(x0, x1, OX)) for (const [c, d] of splitRange(z0, z1, OZ)) this.at((a + b) / 2, (c + d) / 2).box(a, y0, c, b, y1, d, color, skipBottom);
  }
  rbox(cx, y0, cz, w, h, d, ry, color) {
    this.at(cx, cz).rbox(cx, y0, cz, w, h, d, ry, color);
  }
  quad(a, b, c, d, normal, color, uvs, colors) {
    this.at((a[0] + b[0] + c[0] + d[0]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4).quad(a, b, c, d, normal, color, uvs, colors);
  }
  // Make one mesh per tile and hang it in the level's tile groups.
  build(lv, material, order, lightmapped) {
    const meshes = [];
    for (const [t, b] of this.tiles) {
      if (b.empty) continue;
      const mesh = new THREE.Mesh(b.geometry(lightmapped === false ? null : lightUV), material);
      mesh.matrixAutoUpdate = false;
      if (order !== undefined) mesh.renderOrder = order;
      lv.tiles[t].group.add(mesh);
      meshes.push(mesh);
    }
    return meshes;
  }
}
