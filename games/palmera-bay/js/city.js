// Palmera Bay: a made-up coastal city. A 6 x 6 grid of blocks with downtown towers,
// pastel art deco hotels on the Neon Mile, homes, shops, a park, a plaza, the beach and a pier.
import * as THREE from '../lib/three.min.js';
import * as T from './textures.js';
import * as P from './props.js';
import { GB, col } from './geo.js';
import { rng, clamp, lerp, nextFrame } from './util.js';
import * as Hs from './houses.js';

export const PITCH = 84, EDGE = 252, NB = 6;
export const roadPos = (i) => -EDGE + i * PITCH;
export const WATER_Y = -0.3, WATERLINE = 326, BEACH_X = 266, PROM_X = 258;
export const PIER = { x0: 266, x1: 420, hw: 4, ramp: 288, deck: 0.9, endX: 396, endHW: 10 };
export const BOUNDS = { x0: -261.6, x1: 440, z0: -261.6, z1: 261.6 };
const mod = (a, n) => ((a % n) + n) % n;

export function sandH(x) {
  if (x < BEACH_X) return 0.15;
  if (x < WATERLINE) return 0.15 - (x - BEACH_X) * 0.0075;
  return WATER_Y - (x - WATERLINE) * 0.035;
}
export function onPier(x, z) {
  if (x < PIER.x0 || x > PIER.x1) return false;
  if (Math.abs(z) <= PIER.hw) return true;
  return x >= PIER.endX && Math.abs(z) <= PIER.endHW;
}
export function pierH(x) {
  return x < PIER.ramp ? lerp(0.15, PIER.deck, (x - PIER.x0) / (PIER.ramp - PIER.x0)) : PIER.deck;
}
export function inBlock(x, z) {
  const lx = mod(x + EDGE, PITCH), lz = mod(z + EDGE, PITCH);
  return lx >= 6 && lx <= 78 && lz >= 6 && lz <= 78;
}
// raised floors (porches, steps and the floors of houses), kept in a grid of 16 m cells
const RAISED = new Map();
export function raiseGround(x0, z0, x1, z1, y) {
  const a = { x0, z0, x1, z1, y };
  for (let cx = Math.floor(x0 / 16); cx <= Math.floor(x1 / 16); cx++)
    for (let cz = Math.floor(z0 / 16); cz <= Math.floor(z1 / 16); cz++) {
      const k = cx * 1000 + cz;
      if (!RAISED.has(k)) RAISED.set(k, []);
      RAISED.get(k).push(a);
    }
}
function raisedAt(x, z) {
  const arr = RAISED.get(Math.floor(x / 16) * 1000 + Math.floor(z / 16));
  let y = 0.15;
  if (arr) for (const a of arr) if (a.y > y && x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) y = a.y;
  return y;
}
export function groundHeight(x, z) {
  if (onPier(x, z)) return pierH(x);
  if (x >= BEACH_X) return sandH(x);
  if (x >= PROM_X) return 0.15;
  if (x < -258 || z < -258 || z > 258) return 0.15;
  return inBlock(x, z) ? raisedAt(x, z) : 0;
}
export const isRoad = (x, z) => x < PROM_X && x >= -258 && Math.abs(z) <= 258 && !inBlock(x, z);

// R homes, M shops and flats, D downtown, P park, Q plaza, H hotels (Neon Mile)
const DMAP = ['RRMMMH', 'RMDDMH', 'RMDDDH', 'MPDDMH', 'RMMMQH', 'RRMMMH'];
export function district(i, j) {
  if (i < 0 || j < 0 || j > 5 || i > 5) return 'O';
  return DMAP[j][i];
}
const DNAMES = { R: 'Mango Heights', M: 'Coral Quarter', D: 'Downtown', P: 'Palm Grove Park', Q: 'Sunset Plaza', H: 'Neon Mile', O: 'Palmera Bay' };
export function placeName(x, z) {
  if (onPier(x, z)) return 'Palmera Pier';
  if (x >= BEACH_X) return x > WATERLINE + 2 ? 'The Atlantic... ish' : 'Palmera Beach';
  if (x >= 244) return 'Neon Mile';
  const i = Math.floor((x + EDGE - 6) / PITCH), j = Math.floor((z + EDGE - 6) / PITCH);
  return DNAMES[district(clamp(i, -1, 5), clamp(j, -1, 6))];
}

const HOTEL_NAMES = ['Hotel Paloma', 'The Seaglass', 'Coral Sands', 'Moonwave', 'Starlite', 'Hotel Azul', 'Sol y Mar', 'Hotel Lumen', 'The Pearl',
  'Bahia Rosa', 'Neptune Arms', 'Casa Brisa', 'Hotel Marisol', 'Sunburst', 'The Lagoon', 'Aqua Vista', 'Hotel Orquidea', 'Palm Royale'];
const NEON = ['#ff3d9a', '#3df2ff', '#b65cff', '#ffe14d', '#4dff88', '#ff7a3d', '#6d8bff', '#ff4d6d'];
const DECO_WALLS = ['#f7b9c8', '#a9e5d0', '#a9d5f3', '#fff0a8', '#dac8f3', '#ffd2aa', '#f5f2ea', '#bdf0e6'];
const STUCCO = ['#eadcc2', '#e3b892', '#f0eee6', '#bfdac9', '#f3d8b6', '#d8c3a5', '#f1e1c9'];

export class City {
  constructor(scene, quality) {
    this.scene = scene;
    this.q = quality;
    this.boxes = [];
    this.grid = new Map();
    this.circles = [];
    this.cgrid = new Map();
    this.buckets = new Map();
    this.trim = new GB(true);
    this.neonTubes = new GB(true);
    this.inst = {};
    this.footprints = [];
    this.neonSigns = [];
    this.lights = []; // street lights (for light pools)
    this.signals = []; // traffic signal heads
    this.benches = []; // seats people can use
    this.towels = [];
    this.parking = []; // parking spots along curbs
    this.nodes = [];
    this.zones = {};
    this.night = 0;
    this.time = 0;
  }

  // ------------------------------------------------------------------ collisions
  cellKey(cx, cz) {
    return cx * 1000 + cz;
  }
  addBox(x0, z0, x1, z1, h = 50, y0 = -5) {
    const b = { x0, z0, x1, z1, h, y0 };
    this.boxes.push(b);
    for (let cx = Math.floor(x0 / 16); cx <= Math.floor(x1 / 16); cx++)
      for (let cz = Math.floor(z0 / 16); cz <= Math.floor(z1 / 16); cz++) {
        const k = this.cellKey(cx, cz);
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(b);
      }
    return b;
  }
  removeBox(b) {
    const i = this.boxes.indexOf(b);
    if (i >= 0) this.boxes.splice(i, 1);
    for (let cx = Math.floor(b.x0 / 16); cx <= Math.floor(b.x1 / 16); cx++)
      for (let cz = Math.floor(b.z0 / 16); cz <= Math.floor(b.z1 / 16); cz++) {
        const arr = this.grid.get(this.cellKey(cx, cz));
        const j = arr ? arr.indexOf(b) : -1;
        if (j >= 0) arr.splice(j, 1);
      }
  }
  raise(x0, z0, x1, z1, y) {
    raiseGround(x0, z0, x1, z1, y);
  }
  addCircle(x, z, r, h = 3) {
    const c = { x, z, r, h };
    this.circles.push(c);
    const k = this.cellKey(Math.floor(x / 16), Math.floor(z / 16));
    if (!this.cgrid.has(k)) this.cgrid.set(k, []);
    this.cgrid.get(k).push(c);
  }
  near(x, z, r, out, grid) {
    out.length = 0;
    const seen = out;
    for (let cx = Math.floor((x - r) / 16); cx <= Math.floor((x + r) / 16); cx++)
      for (let cz = Math.floor((z - r) / 16); cz <= Math.floor((z + r) / 16); cz++) {
        const arr = grid.get(this.cellKey(cx, cz));
        if (arr) for (const b of arr) if (!seen.includes(b)) seen.push(b);
      }
    return out;
  }
  // push a circle (x,z,r) at height y out of buildings and props; returns the corrected position
  collide(pos, r, y = 0, hit) {
    const boxes = this.near(pos.x, pos.z, r + 1, this._tmpB || (this._tmpB = []), this.grid);
    let any = false;
    for (const b of boxes) {
      if (b.off || y > b.h || y + 1.6 < b.y0) continue;
      const cx = clamp(pos.x, b.x0, b.x1), cz = clamp(pos.z, b.z0, b.z1);
      let dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      any = true;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        pos.x = cx + (dx / d) * r;
        pos.z = cz + (dz / d) * r;
        if (hit) hit.set(dx / d, 0, dz / d);
      } else {
        // centre inside the box: leave by the nearest side
        const opts = [[pos.x - b.x0, -1, 0], [b.x1 - pos.x, 1, 0], [pos.z - b.z0, 0, -1], [b.z1 - pos.z, 0, 1]];
        opts.sort((a, c) => a[0] - c[0]);
        const [, nx, nz] = opts[0];
        if (nx) pos.x = nx < 0 ? b.x0 - r : b.x1 + r;
        else pos.z = nz < 0 ? b.z0 - r : b.z1 + r;
        if (hit) hit.set(nx, 0, nz);
      }
    }
    const circ = this.near(pos.x, pos.z, r + 1, this._tmpC || (this._tmpC = []), this.cgrid);
    for (const c of circ) {
      if (y > c.h) continue;
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const rr = r + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 < 1e-8) continue;
      const d = Math.sqrt(d2);
      pos.x = c.x + (dx / d) * rr;
      pos.z = c.z + (dz / d) * rr;
      any = true;
      if (hit) hit.set(dx / d, 0, dz / d);
    }
    return any;
  }
  // distance along a ray (origin o, unit dir d) to the first building, up to max
  raycast(o, d, max) {
    let best = max;
    const steps = Math.ceil(max / 8);
    const seen = new Set();
    for (let s = 0; s <= steps; s++) {
      const x = o.x + d.x * s * 8, z = o.z + d.z * s * 8;
      const arr = this.grid.get(this.cellKey(Math.floor(x / 16), Math.floor(z / 16)));
      if (!arr) continue;
      for (const b of arr) {
        if (seen.has(b) || b.off || b.noCam) continue;
        seen.add(b);
        let t0 = 0, t1 = best;
        const ax = [[o.x, d.x, b.x0, b.x1], [o.y, d.y, b.y0, b.h], [o.z, d.z, b.z0, b.z1]];
        let ok = true;
        for (const [oo, dd, lo, hi] of ax) {
          if (Math.abs(dd) < 1e-9) {
            if (oo < lo || oo > hi) { ok = false; break; }
          } else {
            let ta = (lo - oo) / dd, tb = (hi - oo) / dd;
            if (ta > tb) [ta, tb] = [tb, ta];
            t0 = Math.max(t0, ta);
            t1 = Math.min(t1, tb);
            if (t0 > t1) { ok = false; break; }
          }
        }
        if (ok && t0 < best) best = t0;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ materials
  makeMaterials() {
    const M = (this.mats = {});
    const a = T.asphalt();
    M.asphalt = new THREE.MeshStandardMaterial({ map: a.map, normalMap: a.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.93 });
    const c = T.concrete(4, 21);
    M.sidewalk = new THREE.MeshStandardMaterial({ map: c.map, normalMap: c.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.86 });
    const s = T.sand();
    M.sand = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normal, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.97, vertexColors: true });
    const g = T.grass();
    M.grass = new THREE.MeshStandardMaterial({ map: g.map, normalMap: g.normal, roughness: 0.95 });
    const r = T.roofGravel();
    M.roof = new THREE.MeshStandardMaterial({ map: r.map, normalMap: r.normal, roughness: 0.95, color: 0xc8c4bc });
    M.trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, envMapIntensity: 0.6 });
    M.metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5 });
    M.foliage = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    M.marking = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    M.neonTube = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    M.lens = new THREE.MeshBasicMaterial({ color: 0xfff0d0, toneMapped: false });
    M.signal = new THREE.MeshBasicMaterial({ toneMapped: false });
    M.pool = new THREE.MeshBasicMaterial({ map: T.radial('rgba(255,214,150,1)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false });
    M.pool.polygonOffset = true;
    M.pool.polygonOffsetFactor = -4;
    M.beacon = new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false });
    M.pool2 = M.pool;
    M.wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    M.pool3 = new THREE.MeshStandardMaterial({ color: 0x3fc6e6, roughness: 0.05, metalness: 0.1, emissive: 0x0a3d4d, envMapIntensity: 1.2 });

    const mk = (o, family) => {
      const t = T.facade(o);
      const glass = o.style === 'glass';
      const m = new THREE.MeshStandardMaterial({
        map: t.map, emissiveMap: t.emissive, roughnessMap: t.rough, roughness: 1, metalness: glass ? 0.75 : 0.02,
        emissive: 0xffffff, emissiveIntensity: 0, envMapIntensity: glass ? 1.1 : 0.7,
      });
      m.userData = { texW: o.texW, texH: o.texH, family };
      return m;
    };
    this.fac = { deco: [], stucco: [], office: [], glass: [] };
    let seed = 100;
    DECO_WALLS.forEach((w) => this.fac.deco.push(mk({ wall: w, frame: '#fbfaf6', glass: '#3a5d70', seed: seed++, winW: 0.62, winH: 0.5, texW: 25.6, texH: 26.4, lit: 0.42 }, 'deco')));
    STUCCO.forEach((w, k) =>
      this.fac.stucco.push(mk({ wall: w, frame: k % 2 ? '#f6f3ec' : '#e2d6c2', glass: '#33495a', seed: seed++, winW: 0.42, winH: 0.58, shutters: k % 3 === 0, shutterColor: ['#5d8f7a', '#3f6b8f', '#8f5d4a'][k % 3], balcony: k % 3 === 1, texW: 25.6, texH: 25.6, lit: 0.35, warm: 0.9 }, 'stucco')),
    );
    [
      { wall: '#c9c5bc', frame: '#6d7075', glass: '#2b3d4c' },
      { wall: '#b67a5e', frame: '#ece6dc', glass: '#2e3b45' },
      { wall: '#d9d4ca', frame: '#8c959d', glass: '#3a4f60' },
      { wall: '#a8a49c', frame: '#ddd8cf', glass: '#283642' },
    ].forEach((o) => this.fac.office.push(mk({ ...o, seed: seed++, winW: 0.7, winH: 0.62, sill: false, texW: 20.8, texH: 28.8, lit: 0.5, warm: 0.45 }, 'office')));
    [
      { glass: '#3a6688', frame: '#c9d3db' },
      { glass: '#2f6d6e', frame: '#a9baba' },
      { glass: '#6c5c48', frame: '#3b3530' },
      { glass: '#7f909e', frame: '#e5e9ec' },
      { glass: '#30475e', frame: '#d9dfe5' },
    ].forEach((o) => this.fac.glass.push(mk({ ...o, style: 'glass', seed: seed++, texW: 12.8, texH: 30.4, lit: 0.55, warm: 0.3 }, 'glass')));
    this.shopMats = [0, 1, 2, 3].map((k) => {
      const t = T.storefronts(500 + k);
      return new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.emissive, roughnessMap: t.rough, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.25, envMapIntensity: 0.9 });
    });
    // brick walk-ups, precast panel towers and their coloured podiums
    this.fac.brick = [];
    this.fac.panel = [];
    this.fac.podium = [];
    [
      { wall: '#a4513a', frame: '#2a2a28', stone: '#e6dccb' },
      { wall: '#7d4a35', frame: '#f1ede4', stone: '#d9cfbd' },
      { wall: '#e3a7a0', frame: '#ffffff', stone: '#fbf3ea', mortar: 'rgba(255,245,240,0.6)' },
      { wall: '#cbb38a', frame: '#2f4a3a', stone: '#efe6d4' },
    ].forEach((o) => this.fac.brick.push(mk({ ...o, style: 'brick', glass: '#2e4150', seed: seed++, winW: 0.4, winH: 0.56, texW: 25.6, texH: 25.6, lit: 0.4, warm: 0.85 }, 'brick')));
    ['#b9c9a8', '#cfe0d2', '#efe6cc', '#d9dde0'].forEach((w) =>
      this.fac.panel.push(mk({ wall: w, style: 'panel', frame: '#f8f8f4', glass: '#3a5566', seed: seed++, texW: 25.6, texH: 25.6, lit: 0.4, warm: 0.7 }, 'panel')),
    );
    ['#e6a39a', '#d98c6a', '#e7b7c8'].forEach((w) =>
      this.fac.podium.push(mk({ wall: w, frame: '#fbfaf6', glass: '#33495a', seed: seed++, winW: 0.3, winH: 0.42, texW: 25.6, texH: 25.6, lit: 0.3, warm: 0.8 }, 'podium')),
    );
    for (const m of [...this.fac.brick, ...this.fac.panel, ...this.fac.podium]) m.userData.wall = m.userData.wall || '#e6a39a';
    this.fac.podium.forEach((m, k) => (m.userData.wall = ['#e6a39a', '#d98c6a', '#e7b7c8'][k]));
    this.allFacades = [...this.fac.deco, ...this.fac.stucco, ...this.fac.office, ...this.fac.glass, ...this.fac.brick, ...this.fac.panel, ...this.fac.podium];
    Hs.houseMaterials(this);
  }

  bucket(mat) {
    if (!this.buckets.has(mat)) this.buckets.set(mat, new GB(!!mat.vertexColors));
    return this.buckets.get(mat);
  }

  // ------------------------------------------------------------------ buildings
  // walls of a prism with a facade material, optionally shop fronts on some sides
  prism(x0, z0, x1, z1, y0, y1, mat, { shops = null, shopTop = 4.6, shopMat, r, uo = 0, skip = null, fixedU = false } = {}) {
    const gb = this.bucket(mat);
    const { texW, texH } = mat.userData;
    const sides = [
      ['N', x1, z0, x0, z0],
      ['W', x0, z0, x0, z1],
      ['S', x0, z1, x1, z1],
      ['E', x1, z1, x1, z0],
    ];
    for (const [f, px, pz, qx, qz] of sides) {
      const u0 = uo + (r && !fixedU ? r.int(0, 7) / 8 : 0);
      if (skip && skip.includes(f)) {
        // the ground floor of this side is built by houses.js (shop fronts, entrances)
        if (y1 > shopTop + 0.01) gb.wall(px, pz, qx, qz, shopTop, y1, u0, 1 / texW, 1 / texH, 0);
      } else if (shops && shops.includes(f) && y0 < 1) {
        const sb = this.bucket(shopMat);
        sb.wall(px, pz, qx, qz, y0, shopTop, r ? r.int(0, 3) / 4 : 0, 1 / 28, 1 / (shopTop - y0), -y0 / (shopTop - y0));
        gb.wall(px, pz, qx, qz, shopTop, y1, u0, 1 / texW, 1 / texH, 0);
      } else {
        gb.wall(px, pz, qx, qz, y0, y1, u0, 1 / texW, 1 / texH, (y0 - shopTop) / texH);
      }
    }
  }
  roofTop(x0, z0, x1, z1, y, trimCol, r, extras = true) {
    this.bucket(this.mats.roof).flat(x0, z0, x1, z1, y, 0.25);
    const t = 0.3, h = 0.9, c = col(trimCol);
    this.trim.box(x0, y, z0, x1, y + h, z0 + t, c);
    this.trim.box(x0, y, z1 - t, x1, y + h, z1, c);
    this.trim.box(x0, y, z0 + t, x0 + t, y + h, z1 - t, c);
    this.trim.box(x1 - t, y, z0 + t, x1, y + h, z1 - t, c);
    if (!extras || !r) return;
    const w = x1 - x0, d = z1 - z0;
    const n = r.int(1, 4);
    for (let k = 0; k < n; k++) {
      const sx = r.range(1.2, 2.6), sz = r.range(1.2, 2.2), sh = r.range(0.8, 1.6);
      const cx = r.range(x0 + 2, x1 - 2 - sx), cz = r.range(z0 + 2, z1 - 2 - sz);
      if (w < 6 || d < 6) break;
      this.trim.box(cx, y, cz, cx + sx, y + sh, cz + sz, col('#a7aaad', 0.1, r));
    }
    if (r() < 0.3 && w > 8) {
      // water tank on legs
      const cx = r.range(x0 + 3, x1 - 3), cz = r.range(z0 + 3, z1 - 3);
      const tank = new THREE.CylinderGeometry(1.1, 1.1, 2.2, 12);
      this.trim.addGeometry(tank, new THREE.Matrix4().makeTranslation(cx, y + 2.6, cz), col('#8a7a66'));
      for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) this.trim.box(cx + dx - 0.06, y, cz + dz - 0.06, cx + dx + 0.06, y + 1.5, cz + dz + 0.06, col('#555'));
    }
  }

  // a regular building on a lot; street = sides that face a street
  building(L, kind, r) {
    const { x0, z0, x1, z1 } = L;
    const street = L.street;
    // the newer kinds of building (houses.js): family houses, brick walk-ups and panel blocks
    const w = x1 - x0, d = z1 - z0;
    if (kind === 'R' && street.length && w > 8.5 && d > 13 && r() < 0.88) return Hs.house(this, L, r);
    if ((kind === 'M' || kind === 'D') && street.length) {
      const roll = r();
      if (roll < 0.3) return Hs.walkup(this, L, r);
      if (roll < 0.5 && Math.min(w, d) >= 12) return Hs.panelBlock(this, L, r);
    }
    if (kind === 'O' && r() < 0.25 && Math.min(w, d) >= 12) return Hs.panelBlock(this, L, r, { enter: false });
    let floors, fh, mat, shops = null, shopMat = r.pick(this.shopMats);
    const base = 0.15;
    if (kind === 'R') {
      floors = r.int(2, 4);
      fh = 3.2;
      mat = r.pick(this.fac.stucco);
      if (r() < 0.25) shops = street;
    } else if (kind === 'M') {
      floors = r.int(3, 8);
      fh = 3.3;
      mat = r() < 0.65 ? r.pick(this.fac.stucco) : r.pick(this.fac.office);
      shops = street;
    } else if (kind === 'O') {
      floors = r.int(3, 9);
      fh = 3.3;
      mat = r() < 0.5 ? r.pick(this.fac.stucco) : r.pick(this.fac.office);
      shops = r() < 0.5 ? street : null;
    } else {
      floors = r.int(4, 7);
      fh = 3.3;
      mat = r.pick(this.fac.office);
      shops = street;
    }
    const shopTop = shops ? 4.6 : base;
    const top = (shops ? shopTop : base) + floors * fh;
    // in town the shops on the main street side are real shops you can walk into
    const enter = shops && street.length && (kind === 'M' || kind === 'D');
    this.prism(x0, z0, x1, z1, base, top, mat, { shops, shopMat, shopTop, r, skip: enter ? [street[0]] : null });
    const band = enter ? Hs.shopsOnFront(this, L, r, { shopTop, lobby: r() < 0.4 }) : null;
    const wallTone = mat.userData.family === 'office' ? '#bdb8ae' : '#e8e2d6';
    this.roofTop(x0, z0, x1, z1, top, wallTone, r);
    if (shops) {
      // cornice above the shops and some awnings
      for (const f of shops) this.cornice(L, f, shopTop, r);
    }
    if (kind === 'R' || (kind === 'M' && r() < 0.5)) this.balconies(L, street, base + (shops ? shopTop : 0), top, fh, r);
    if (band) Hs.finishBand(this, band.F, band.units, shopTop - 0.4, top + 1);
    else this.addBox(x0, z0, x1, z1, top + 1);
    this.footprints.push([x0, z0, x1, z1, top]);
    return top;
  }

  cornice(L, f, y, r, color = '#efe9dd') {
    const { x0, z0, x1, z1 } = L;
    const d = 0.35, c = col(color);
    if (f === 'N') this.trim.box(x0 - 0.1, y, z0 - d, x1 + 0.1, y + 0.4, z0, c);
    if (f === 'S') this.trim.box(x0 - 0.1, y, z1, x1 + 0.1, y + 0.4, z1 + d, c);
    if (f === 'W') this.trim.box(x0 - d, y, z0 - 0.1, x0, y + 0.4, z1 + 0.1, c);
    if (f === 'E') this.trim.box(x1, y, z0 - 0.1, x1 + d, y + 0.4, z1 + 0.1, c);
    if (r() < 0.55) {
      const ac = col(r.pick(['#1f6f8a', '#b5281e', '#2e7d32', '#f2a93b', '#5b3a8e', '#e5e0d5', '#cf4a6d', '#1d3557']));
      const len = f === 'N' || f === 'S' ? x1 - x0 : z1 - z0;
      const n = Math.max(1, Math.floor(len / 7.5));
      for (let k = 0; k < n; k++) {
        if (r() < 0.3) continue;
        const a = (len / n) * k + 0.8, b = (len / n) * (k + 1) - 0.8;
        const yy = y - 1.05, dep = 1.3;
        if (f === 'N') this.trim.box(x0 + a, yy, z0 - dep, x0 + b, yy + 0.18, z0, ac);
        if (f === 'S') this.trim.box(x0 + a, yy, z1, x0 + b, yy + 0.18, z1 + dep, ac);
        if (f === 'W') this.trim.box(x0 - dep, yy, z0 + a, x0, yy + 0.18, z0 + b, ac);
        if (f === 'E') this.trim.box(x1, yy, z0 + a, x1 + dep, yy + 0.18, z0 + b, ac);
      }
    }
  }

  balconies(L, street, y0, top, fh, r) {
    const { x0, z0, x1, z1 } = L;
    const c = col(r.pick(['#f4f1ea', '#d9d2c4', '#6f7a80', '#ffffff']));
    for (const f of street) {
      const len = f === 'N' || f === 'S' ? x1 - x0 : z1 - z0;
      const bays = Math.floor(len / 3.2);
      for (let fl = 1; fl < Math.round((top - y0) / fh); fl++) {
        const y = y0 + fl * fh;
        for (let b = 1; b < bays; b += 2) {
          if (r() < 0.25) continue;
          const a = b * 3.2 - 1.3, e = a + 2.6, d = 1.0;
          if (f === 'N') { this.trim.box(x0 + a, y - 0.1, z0 - d, x0 + e, y + 0.05, z0, c); this.trim.box(x0 + a, y + 0.05, z0 - d, x0 + e, y + 1.0, z0 - d + 0.06, c); }
          if (f === 'S') { this.trim.box(x0 + a, y - 0.1, z1, x0 + e, y + 0.05, z1 + d, c); this.trim.box(x0 + a, y + 0.05, z1 + d - 0.06, x0 + e, y + 1.0, z1 + d, c); }
          if (f === 'W') { this.trim.box(x0 - d, y - 0.1, z0 + a, x0, y + 0.05, z0 + e, c); this.trim.box(x0 - d, y + 0.05, z0 + a, x0 - d + 0.06, y + 1.0, z0 + e, c); }
          if (f === 'E') { this.trim.box(x1, y - 0.1, z0 + a, x1 + d, y + 0.05, z0 + e, c); this.trim.box(x1 + d - 0.06, y + 0.05, z0 + a, x1 + d, y + 1.0, z0 + e, c); }
        }
      }
    }
  }

  tower(L, r) {
    let { x0, z0, x1, z1 } = L;
    const floors = r.int(10, 36);
    const glass = r() < 0.65;
    const mat = glass ? r.pick(this.fac.glass) : r.pick(this.fac.office);
    const fh = glass ? 3.8 : 3.6;
    const shopTop = 5.2, base = 0.15;
    const podium = floors > 14 ? 3 : 0;
    let y = shopTop;
    // lobby: glass shop front on all street sides, the entrance on the side nearest a street
    const lobby = r.pick(this.shopMats);
    const bi = Math.floor(((x0 + x1) / 2 + EDGE) / PITCH), bj = Math.floor(((z0 + z1) / 2 + EDGE) / PITCH);
    const dist = { N: z0 - roadPos(bj), S: roadPos(bj + 1) - z1, W: x0 - roadPos(bi), E: roadPos(bi + 1) - x1 };
    const side = Object.keys(dist).sort((a, b) => dist[a] - dist[b])[0];
    this.prism(x0, z0, x1, z1, base, shopTop, mat, { shops: ['N', 'S', 'E', 'W'].filter((f) => f !== side), shopMat: lobby, shopTop, r, skip: [side] });
    const band = Hs.officeLobby(this, { x0, z0, x1, z1 }, r, side, shopTop);
    this.trim.box(x0 - 0.5, shopTop, z0 - 0.5, x1 + 0.5, shopTop + 0.5, z1 + 0.5, col('#d8d4cc'));
    const tiers = [];
    if (podium) {
      const pm = r.pick(this.fac.office);
      const yt = y + podium * 3.6;
      this.prism(x0, z0, x1, z1, y, yt, pm, { r });
      this.roofTop(x0, z0, x1, z1, yt, '#cfcac0', r, false);
      y = yt;
      const ins = r.range(2.5, 4.5);
      x0 += ins; z0 += ins; x1 -= ins; z1 -= ins;
    }
    let remaining = floors - podium;
    const split = remaining > 22 && r() < 0.6 ? Math.floor(remaining * r.range(0.65, 0.8)) : remaining;
    tiers.push(split);
    if (split < remaining) tiers.push(remaining - split);
    for (let t = 0; t < tiers.length; t++) {
      const yt = y + tiers[t] * fh;
      this.prism(x0, z0, x1, z1, y, yt, mat, { r });
      y = yt;
      if (t < tiers.length - 1) {
        this.roofTop(x0, z0, x1, z1, y, '#cfd3d6', r, false);
        const ins = r.range(2, 3.5);
        x0 += ins; z0 += ins; x1 -= ins; z1 -= ins;
      }
    }
    // crown
    this.trim.box(x0 - 0.2, y, z0 - 0.2, x1 + 0.2, y + 1.6, z1 + 0.2, col(glass ? '#dfe5ea' : '#cbc6bd'));
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    this.trim.box(cx - 2.5, y, cz - 2.5, cx + 2.5, y + 3.5, cz + 2.5, col('#9da3a8'));
    let peak = y + 3.5;
    if (r() < 0.45) {
      const sh = r.range(8, 22);
      this.trim.box(cx - 0.25, peak, cz - 0.25, cx + 0.25, peak + sh, cz + 0.25, col('#c0c4c8'));
      peak += sh;
    }
    if (r() < 0.5) {
      // glowing crown band at night
      const nc = col(r.pick(['#ffffff', '#9fe6ff', '#ffd27a', '#ff6fb0', '#6dffb5']));
      this.neonTubes.box(x0 - 0.25, y + 1.1, z0 - 0.25, x1 + 0.25, y + 1.3, z1 + 0.25, nc);
    }
    this.beacons.push([cx, peak + 0.4, cz]);
    Hs.finishBand(this, band.F, band.units, shopTop - 0.5, y + 4);
    this.footprints.push([L.x0, L.z0, L.x1, L.z1, y]);
  }

  hotel(L, name, r) {
    const { x0, z0, x1, z1 } = L; // front faces east (+x)
    const floors = r.int(3, 6), fh = 3.3, lobbyTop = 4.4, base = 0.15;
    const mat = r.pick(this.fac.deco);
    const top = lobbyTop + floors * fh;
    const neon = r.pick(NEON);
    const nc = col(neon);
    this.prism(x0, z0, x1, z1, base, top, mat, { skip: ['E'], shopTop: lobbyTop, r });
    const band = Hs.hotelLobby(this, L, r, { lobbyTop, name, deco: r.pick(['#f6efe2', '#f7e3ea', '#e3f3ef', '#fdf3d8']) });
    const doorZ = band.F.z(band.units[0].door.dc, 0);
    const white = col('#fbfaf5');
    // eyebrows over each floor on the front, plus neon tubes on their edges
    for (let f = 1; f <= floors; f++) {
      const y = lobbyTop + f * fh - 0.55;
      this.trim.box(x1, y, z0 + 0.3, x1 + 0.7, y + 0.16, z1 - 0.3, white);
      if (f === floors || f === 1) this.neonTubes.box(x1 + 0.66, y - 0.02, z0 + 0.4, x1 + 0.74, y + 0.06, z1 - 0.4, nc);
    }
    this.trim.box(x1, lobbyTop - 0.2, z0, x1 + 1.6, lobbyTop + 0.15, z1, white); // canopy over the terrace door
    this.neonTubes.box(x1 + 1.55, lobbyTop - 0.18, z0 + 0.2, x1 + 1.63, lobbyTop - 0.1, z1 - 0.2, nc);
    // stepped deco crown
    const cz = (z0 + z1) / 2, w = (z1 - z0) * 0.35;
    this.roofTop(x0, z0, x1, z1, top, '#f4f0e6', r, true);
    this.trim.box(x1 - 4, top, cz - w, x1, top + 2.2, cz + w, white);
    this.trim.box(x1 - 3, top + 2.2, cz - w * 0.55, x1, top + 3.4, cz + w * 0.55, col(DECO_WALLS[r.int(0, DECO_WALLS.length - 1)]));
    this.neonTubes.box(x1 + 0.0, top + 2.1, cz - w, x1 + 0.08, top + 2.2, cz + w, nc);
    // vertical fin with the name in neon letters on both sides
    const fz = r() < 0.5 ? z0 + 2.5 : z1 - 2.5;
    const finTop = top + 4.5;
    this.trim.box(x1, lobbyTop + 1, fz - 0.4, x1 + 1.8, finTop, fz + 0.4, white);
    const word = name.replace(/^(Hotel|The) /, '').toUpperCase();
    const vt = T.neonText(word, neon, { vertical: true, w: 1024, h: 160 });
    const vm = new THREE.MeshBasicMaterial({ map: vt, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.neonSigns.push(vm);
    const vh = finTop - lobbyTop - 1.6;
    for (const s of [-1, 1]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.6, vh), vm);
      pl.position.set(x1 + 0.9, lobbyTop + 1.3 + vh / 2, fz + s * 0.42);
      pl.rotation.y = s > 0 ? 0 : Math.PI;
      this.scene.add(pl);
    }
    // script name across the facade
    const ht = T.neonText(name, neon, { w: 1024, h: 256 });
    const hm = new THREE.MeshBasicMaterial({ map: ht, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.neonSigns.push(hm);
    const sw = Math.min(z1 - z0 - 6, 15);
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw / 4), hm);
    sp.position.set(x1 + 0.75, top - sw / 8 - 0.2 + 0.0, (fz < cz ? cz + 2 : cz - 2));
    sp.rotation.y = Math.PI / 2;
    this.scene.add(sp);
    // roof outline in neon
    this.neonTubes.box(x1 - 0.04, top + 0.86, z0, x1 + 0.04, top + 0.94, z1, nc);
    // terrace with cafe tables in front of the hotel
    for (let z = z0 + 2; z < z1 - 2; z += 3.2) {
      if (Math.abs(z - fz) < 1.4 || Math.abs(z - doorZ) < 2.4) continue;
      this.inst.cafe.add(x1 + 1.8 + r.range(-0.2, 0.2), 0.15, z, r.range(-0.3, 0.3), 1, null);
      this.cafeColors.push(neon);
      this.addCircle(x1 + 1.8, z, 0.85, 1);
      this.benches.push({ x: x1 + 1.8 + 0.65, z, y: 0.15, rot: -Math.PI / 2, h: 0.46, cafe: true });
      this.benches.push({ x: x1 + 1.8 - 0.65, z, y: 0.15, rot: Math.PI / 2, h: 0.46, cafe: true });
    }
    Hs.finishBand(this, band.F, band.units, lobbyTop - 0.4, top + 1);
    this.addBox(x1, fz - 0.4, x1 + 1.8, fz + 0.4, finTop, lobbyTop + 0.9);
    this.footprints.push([x0, z0, x1, z1, top]);
  }

  // ------------------------------------------------------------------ blocks
  lotsAlong(a, b, wMin, wMax, gapP, gapW, r) {
    const out = [];
    let x = a;
    while (b - x > wMin * 0.7) {
      let w = r.range(wMin, wMax);
      if (b - x - w < wMin) w = b - x;
      out.push([x, x + w]);
      x += w;
      if (x < b - wMin && r() < gapP) x += gapW;
    }
    return out;
  }
  // lots around the edge of the inner block area; 'full' sides span the whole length
  perimeter(ix0, iz0, ix1, iz1, depth, r, { wMin = 12, wMax = 24, gapP = 0.45, gapW = 2.5, sides = 'NSEW', fullNS = true } = {}) {
    const lots = [];
    const has = (f) => sides.includes(f);
    if (fullNS) {
      for (const [a, b] of this.lotsAlong(ix0, ix1, wMin, wMax, gapP, gapW, r)) {
        if (has('N')) lots.push({ x0: a, z0: iz0, x1: b, z1: iz0 + depth, street: ['N', ...(a <= ix0 + 0.01 && has('W') ? ['W'] : []), ...(b >= ix1 - 0.01 && has('E') ? ['E'] : [])] });
      }
      for (const [a, b] of this.lotsAlong(ix0, ix1, wMin, wMax, gapP, gapW, r)) {
        if (has('S')) lots.push({ x0: a, z0: iz1 - depth, x1: b, z1: iz1, street: ['S', ...(a <= ix0 + 0.01 && has('W') ? ['W'] : []), ...(b >= ix1 - 0.01 && has('E') ? ['E'] : [])] });
      }
      const za = has('N') ? iz0 + depth + 2 : iz0, zb = has('S') ? iz1 - depth - 2 : iz1;
      for (const [a, b] of this.lotsAlong(za, zb, wMin, wMax, gapP, gapW, r)) if (has('W')) lots.push({ x0: ix0, z0: a, x1: ix0 + depth, z1: b, street: ['W'] });
      for (const [a, b] of this.lotsAlong(za, zb, wMin, wMax, gapP, gapW, r)) if (has('E')) lots.push({ x0: ix1 - depth, z0: a, x1: ix1, z1: b, street: ['E'] });
    } else {
      for (const [a, b] of this.lotsAlong(iz0, iz1, wMin, wMax, gapP, gapW, r)) if (has('W')) lots.push({ x0: ix0, z0: a, x1: ix0 + depth, z1: b, street: ['W', ...(a <= iz0 + 0.01 ? ['N'] : []), ...(b >= iz1 - 0.01 ? ['S'] : [])] });
      const xa = has('W') ? ix0 + depth + 2 : ix0, xb = has('E') ? ix1 - depth - 2 : ix1;
      for (const [a, b] of this.lotsAlong(xa, xb, wMin, wMax, gapP, gapW, r)) {
        if (has('N')) lots.push({ x0: a, z0: iz0, x1: b, z1: iz0 + depth, street: ['N'] });
      }
      for (const [a, b] of this.lotsAlong(xa, xb, wMin, wMax, gapP, gapW, r)) {
        if (has('S')) lots.push({ x0: a, z0: iz1 - depth, x1: b, z1: iz1, street: ['S'] });
      }
    }
    return lots;
  }

  sidewalkBlock(X0, Z0, X1, Z1) {
    const gb = this.bucket(this.mats.sidewalk);
    gb.flat(X0, Z0, X1, Z1, 0.15, 0.25);
    gb.wall(X1, Z0, X0, Z0, 0, 0.15, 0, 0.25, 0.25);
    gb.wall(X0, Z0, X0, Z1, 0, 0.15, 0, 0.25, 0.25);
    gb.wall(X0, Z1, X1, Z1, 0, 0.15, 0, 0.25, 0.25);
    gb.wall(X1, Z1, X1, Z0, 0, 0.15, 0, 0.25, 0.25);
  }

  courtyard(x0, z0, x1, z1, r) {
    if (x1 - x0 < 8 || z1 - z0 < 8) return;
    this.bucket(this.mats.grass).flat(x0, z0, x1, z1, 0.17, 0.2);
    if (r() < 0.5 && x1 - x0 > 16) {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      this.trim.box(cx - 5, 0.15, cz - 3, cx + 5, 0.45, cz + 3, col('#f1efe9'));
      const water = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 5.4), this.mats.pool3);
      water.rotation.x = -Math.PI / 2;
      water.position.set(cx, 0.4, cz);
      this.scene.add(water);
    }
    for (let k = 0; k < 3; k++) this.palm(r.range(x0 + 2, x1 - 2), 0.17, r.range(z0 + 2, z1 - 2), r);
  }

  palm(x, y, z, r, collide = true) {
    const v = r.int(0, this.palmVariants - 1);
    this.inst['palm' + v].add(x, y, z, r() * Math.PI * 2, r.range(0.85, 1.2));
    if (collide) this.addCircle(x, z, 0.38, 6);
  }

  // street furniture along one side of a block (the curb runs from (ax,az) to (bx,bz))
  furnish(side, X0, Z0, X1, Z1, r, opts = {}) {
    const inset = 0.85;
    let ax, az, bx, bz, rot;
    if (side === 'N') { ax = X0; az = Z0 + inset; bx = X1; bz = az; rot = Math.PI / 2; }
    if (side === 'S') { ax = X0; az = Z1 - inset; bx = X1; bz = az; rot = -Math.PI / 2; }
    if (side === 'W') { ax = X0 + inset; az = Z0; bx = ax; bz = Z1; rot = Math.PI; }
    if (side === 'E') { ax = X1 - inset; az = Z0; bx = ax; bz = Z1; rot = 0; }
    const len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    const at = (d) => [ax + ux * d, az + uz * d];
    // street lights
    for (let d = 10; d < len - 6; d += 28) {
      const [x, z] = at(d);
      this.inst.lamp.add(x, 0.15, z, rot);
      this.addCircle(x, z, 0.18, 8);
      const ox = Math.cos(rot) * 1.95, oz = -Math.sin(rot) * 1.95;
      this.lights.push([x + ox, z + oz]);
    }
    // palms or trees between them
    const tree = opts.trees;
    for (let d = 17; d < len - 8; d += opts.palmStep || 14) {
      if (r() < 0.15) continue;
      const [x, z] = at(d + r.range(-1, 1));
      if (tree && r() < 0.6) {
        this.inst.tree.add(x, 0.15, z, r() * 6.28, r.range(0.8, 1.1));
        this.addCircle(x, z, 0.3, 4);
      } else this.palm(x, 0.15, z, r);
    }
    // the odd bench, bin and hydrant
    for (let d = 24; d < len - 10; d += 28) {
      const roll = r();
      const [x, z] = at(d + 6);
      if (roll < 0.35) {
        const brot = rot - Math.PI / 2;
        this.inst.bench.add(x, 0.15, z, brot + Math.PI);
        this.addCircle(x, z, 0.55, 0.9);
        const fx = Math.sin(brot + Math.PI), fz = Math.cos(brot + Math.PI);
        for (const s of [-0.45, 0.45]) this.benches.push({ x: x + Math.cos(brot) * s * 0 + ux * s, z: z + uz * s, y: 0.15, rot: Math.atan2(fx, fz), h: 0.46 });
      } else if (roll < 0.55) {
        this.inst.bin.add(x, 0.15, z, 0);
        this.addCircle(x, z, 0.32, 1);
      } else if (roll < 0.68) {
        this.inst.hydrant.add(x, 0.15, z, r() * 6);
        this.addCircle(x, z, 0.22, 0.8);
      }
    }
  }

  block(i, j, r) {
    const X0 = roadPos(i) + 6, X1 = roadPos(i + 1) - 6, Z0 = roadPos(j) + 6, Z1 = roadPos(j + 1) - 6;
    const d = district(i, j);
    this.sidewalkBlock(X0, Z0, X1, Z1);
    const ix0 = X0 + 4, ix1 = X1 - 4, iz0 = Z0 + 4, iz1 = Z1 - 4;
    // outer blocks only get street furniture on the side that faces the city
    const cityFacing = (f) => {
      if (d !== 'O') return true;
      if (i === -1) return f === 'E' && j >= 0 && j <= 5;
      if (j === -1) return f === 'S';
      if (j === 6) return f === 'N';
      return false;
    };
    for (const f of ['N', 'S', 'W', 'E']) {
      if (!cityFacing(f)) continue;
      if (d === 'H' && f === 'E') {
        this.furnish(f, X0, Z0, X1, Z1, r, { palmStep: 10 });
        continue;
      }
      this.furnish(f, X0, Z0, X1, Z1, r, { trees: d === 'P' || d === 'D' });
    }

    if (d === 'O') {
      // solid wall of buildings facing the city
      const along = i === -1 ? [iz0, iz1] : [ix0, ix1];
      const lots = this.lotsAlong(along[0], along[1], 14, 26, 0, 0, r);
      for (const [a, b] of lots) {
        const L = i === -1 ? { x0: ix0, z0: a, x1: ix1, z1: b, street: ['E'] } : { x0: a, z0: iz0, x1: b, z1: iz1, street: [j === -1 ? 'S' : 'N'] };
        if (i === -1 && (j === -1 || j === 6)) L.street = [];
        this.building(L, 'O', r);
      }
      return;
    }
    if (d === 'P') return this.park(ix0, iz0, ix1, iz1, r);
    if (d === 'Q') return this.plaza(ix0, iz0, ix1, iz1, r);
    if (d === 'D') {
      const layout = r.int(0, 2);
      if (layout === 0) {
        const mx = (ix0 + ix1) / 2, mz = (iz0 + iz1) / 2;
        const q = [[ix0, iz0, mx - 3, mz - 3], [mx + 3, iz0, ix1, mz - 3], [ix0, mz + 3, mx - 3, iz1], [mx + 3, mz + 3, ix1, iz1]];
        for (const [a, b, c, e] of q) {
          if (r() < 0.25) this.building({ x0: a, z0: b, x1: c, z1: e, street: ['N', 'S', 'E', 'W'] }, 'D', r);
          else this.tower({ x0: a + 1, z0: b + 1, x1: c - 1, z1: e - 1 }, r);
        }
        this.plazaDecor(mx - 3, mz - 3, mx + 3, mz + 3, r);
      } else if (layout === 1) {
        this.tower({ x0: ix0 + 9, z0: iz0 + 9, x1: ix1 - 9, z1: iz1 - 9 }, r);
        this.plazaRing(ix0, iz0, ix1, iz1, 9, r);
      } else {
        const lots = this.perimeter(ix0, iz0, ix1, iz1, 20, r, { sides: 'NW', wMin: 14, wMax: 22 });
        for (const L of lots) this.building(L, 'M', r);
        this.tower({ x0: ix0 + 26, z0: iz0 + 26, x1: ix1 - 2, z1: iz1 - 2 }, r);
        this.plazaDecor(ix0 + 22, iz1 - 8, ix0 + 24, iz1 - 2, r);
      }
      return;
    }
    if (d === 'H') {
      const hw = 26;
      const hl = this.lotsAlong(iz0, iz1, 18, 22, 1, 2, r);
      for (const [a, b] of hl) {
        this.hotel({ x0: ix1 - hw, z0: a, x1: ix1 - 3.5, z1: b }, HOTEL_NAMES[this.hotelCount++ % HOTEL_NAMES.length], r);
      }
      const lots = this.perimeter(ix0, iz0, ix1 - hw - 3, iz1, 17, r, { sides: 'NSW' });
      for (const L of lots) this.building(L, 'M', r);
      return;
    }
    const depth = d === 'R' ? r.range(15, 19) : r.range(17, 21);
    const lots = this.perimeter(ix0, iz0, ix1, iz1, depth, r, { gapP: d === 'R' ? 0.6 : 0.35, wMin: d === 'R' ? 10 : 13, wMax: d === 'R' ? 17 : 24 });
    for (const L of lots) this.building(L, d, r);
    this.courtyard(ix0 + depth + 1, iz0 + depth + 1, ix1 - depth - 1, iz1 - depth - 1, r);
  }

  plazaDecor(x0, z0, x1, z1, r) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    this.palm(cx, 0.15, cz, r);
  }
  plazaRing(ix0, iz0, ix1, iz1, w, r) {
    for (let k = 0; k < 8; k++) {
      const t = (k + 0.5) / 8;
      this.palm(lerp(ix0 + 3, ix1 - 3, t), 0.15, iz0 + 3, r);
      this.palm(lerp(ix0 + 3, ix1 - 3, t), 0.15, iz1 - 3, r);
    }
    for (let k = 0; k < 4; k++) {
      const z = lerp(iz0 + 12, iz1 - 12, (k + 0.5) / 4);
      for (const [x, rot] of [[ix0 + 4, Math.PI / 2], [ix1 - 4, -Math.PI / 2]]) {
        this.inst.bench.add(x, 0.15, z, rot);
        this.addCircle(x, z, 0.55, 0.9);
        for (const s of [-0.45, 0.45]) this.benches.push({ x, z: z + s, y: 0.15, rot, h: 0.46 });
      }
    }
  }

  park(ix0, iz0, ix1, iz1, r) {
    const cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
    const grass = this.bucket(this.mats.grass);
    const path = this.bucket(this.mats.sidewalk);
    // four lawns between two paths
    const pw = 2.5;
    grass.flat(ix0, iz0, cx - pw, cz - pw, 0.17, 0.2);
    grass.flat(cx + pw, iz0, ix1, cz - pw, 0.17, 0.2);
    grass.flat(ix0, cz + pw, cx - pw, iz1, 0.17, 0.2);
    grass.flat(cx + pw, cz + pw, ix1, iz1, 0.17, 0.2);
    void path;
    // fountain
    const basin = new THREE.CylinderGeometry(4.2, 4.4, 0.7, 24, 1, true);
    this.trim.addGeometry(basin, new THREE.Matrix4().makeTranslation(cx, 0.5, cz), col('#e6e1d6'));
    const rim = new THREE.TorusGeometry(4.3, 0.18, 6, 24);
    rim.rotateX(Math.PI / 2);
    this.trim.addGeometry(rim, new THREE.Matrix4().makeTranslation(cx, 0.85, cz), col('#efebe2'));
    this.trim.addGeometry(new THREE.CylinderGeometry(0.5, 0.8, 2.2, 12), new THREE.Matrix4().makeTranslation(cx, 1.2, cz), col('#e6e1d6'));
    this.trim.addGeometry(new THREE.CylinderGeometry(1.6, 0.4, 0.35, 16), new THREE.Matrix4().makeTranslation(cx, 2.4, cz), col('#efebe2'));
    const water = new THREE.Mesh(new THREE.CircleGeometry(4.1, 32), this.mats.pool3);
    water.rotation.x = -Math.PI / 2;
    water.position.set(cx, 0.72, cz);
    this.scene.add(water);
    this.fountain = { x: cx, y: 2.6, z: cz };
    this.addCircle(cx, cz, 4.5, 1);
    // trees, palms and benches
    for (let k = 0; k < 26; k++) {
      const x = r.range(ix0 + 3, ix1 - 3), z = r.range(iz0 + 3, iz1 - 3);
      if (Math.abs(x - cx) < pw + 2.5 || Math.abs(z - cz) < pw + 2.5) continue;
      if (Math.hypot(x - cx, z - cz) < 9) continue;
      if (r() < 0.55) {
        this.inst.tree.add(x, 0.17, z, r() * 6.28, r.range(0.9, 1.35));
        this.addCircle(x, z, 0.32, 4);
      } else this.palm(x, 0.17, z, r);
    }
    for (const [x, z, rot] of [
      [cx - 12, cz - pw - 1, 0], [cx + 12, cz - pw - 1, 0], [cx - 12, cz + pw + 1, Math.PI], [cx + 12, cz + pw + 1, Math.PI],
      [cx - pw - 1, cz - 14, Math.PI / 2], [cx + pw + 1, cz + 14, -Math.PI / 2], [cx + 6.2, cz, -Math.PI / 2], [cx - 6.2, cz, Math.PI / 2],
    ]) {
      this.inst.bench.add(x, 0.15, z, rot);
      this.addCircle(x, z, 0.55, 0.9);
      for (const s of [-0.45, 0.45]) this.benches.push({ x: x + Math.cos(rot) * s, z: z - Math.sin(rot) * s, y: 0.15, rot, h: 0.46 });
    }
    // picnic towels on the lawns
    for (let k = 0; k < 6; k++) {
      const x = r.range(ix0 + 4, cx - 6), z = r.range(iz0 + 4, iz1 - 4);
      if (Math.abs(z - cz) < 5) continue;
      this.towels.push({ x, z, y: 0.19, rot: r() * 6.28, park: true });
    }
    this.zones.park = { x0: ix0 + 1, z0: iz0 + 1, x1: ix1 - 1, z1: iz1 - 1, cx, cz };
  }

  plaza(ix0, iz0, ix1, iz1, r) {
    const cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
    // food trucks along the north edge
    const colors = ['#ff6f61', '#2ec4b6', '#ffbf46', '#8e7dff'];
    for (let k = 0; k < 3; k++) {
      const x = ix0 + 12 + k * 18, z = iz0 + 6;
      const g = P.foodTruckGeometry(colors[k]);
      const m = new THREE.Mesh(g, this.mats.trim);
      m.position.set(x, 0.15, z);
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
      this.addBox(x - 2.9, z - 1.1, x + 2.9, z + 1.1, 3.2);
      this.vendors = this.vendors || [];
      this.vendors.push({ x: x - 0.3, z: z + 2.3, rot: Math.PI });
    }
    for (let k = 0; k < 10; k++) {
      const x = ix0 + 8 + (k % 5) * 11, z = cz + (k < 5 ? -4 : 6);
      this.inst.cafe.add(x, 0.15, z, r() * 0.5, 1);
      this.cafeColors.push(r.pick(['#ffffff', '#ff6f61', '#2ec4b6', '#ffbf46']));
      this.addCircle(x, z, 0.85, 1);
      this.benches.push({ x: x + 0.65, z, y: 0.15, rot: -Math.PI / 2, h: 0.46, cafe: true });
      this.benches.push({ x: x - 0.65, z, y: 0.15, rot: Math.PI / 2, h: 0.46, cafe: true });
    }
    for (let k = 0; k < 8; k++) this.palm(lerp(ix0 + 4, ix1 - 4, k / 7), 0.15, iz1 - 4, r);
    // string lights criss-crossing the square
    const bulbs = col('#ffd98a');
    for (let k = 0; k < 6; k++) {
      const x = lerp(ix0 + 4, ix1 - 4, k / 5);
      for (let s = 0; s < 14; s++) {
        const z = lerp(iz0 + 12, iz1 - 8, s / 13);
        const y = 4.6 - Math.sin((s / 13) * Math.PI) * 0.8;
        this.neonTubes.box(x - 0.07, y - 0.07, z - 0.07, x + 0.07, y + 0.07, z + 0.07, bulbs);
      }
      this.trim.box(x - 0.08, 0.15, iz0 + 11.9, x + 0.08, 4.7, iz0 + 12.1, col('#333'));
      this.trim.box(x - 0.08, 0.15, iz1 - 8.1, x + 0.08, 4.7, iz1 - 7.9, col('#333'));
    }
    this.zones.plaza = { x0: ix0 + 2, z0: iz0 + 10, x1: ix1 - 2, z1: iz1 - 6, cx, cz };
  }

  // ------------------------------------------------------------------ roads
  markings() {
    const gb = new GB(true);
    const white = col('#e8e6df'), yellow = col('#e2b33c');
    const y = 0.012;
    const strip = (x0, z0, x1, z1, c) => gb.flat(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), y, 0.1, c);
    for (let k = 0; k <= NB; k++) {
      const c = roadPos(k);
      for (let s = 0; s < NB; s++) {
        const a = roadPos(s) + 10.5, b = roadPos(s + 1) - 10.5;
        // roads along z (x = c) and along x (z = c)
        strip(c - 0.22, a, c - 0.1, b, yellow);
        strip(c + 0.1, a, c + 0.22, b, yellow);
        strip(a, c - 0.22, b, c - 0.1, yellow);
        strip(a, c + 0.1, b, c + 0.22, yellow);
        // parking lane lines
        for (const o of [-3.55, 3.45]) {
          strip(c + o, a, c + o + 0.1, b, white);
          strip(a, c + o, b, c + o + 0.1, white);
        }
      }
      for (let s = 0; s <= NB; s++) {
        const C = roadPos(s);
        // crosswalks and stop lines around intersection (k, s): x = c, z = C
        for (const dir of [-1, 1]) {
          // across the road that runs along z (walkers go along x)
          if ((dir < 0 && s > 0) || (dir > 0 && s < NB)) {
            for (let t = -5.5; t < 5.5; t += 1.1) strip(c + t, C + dir * 6.3, c + t + 0.55, C + dir * 9.7, white);
            const sl = C + dir * 10.3;
            if (dir < 0) strip(c - 5.9, sl - 0.2, c, sl + 0.2, white);
            else strip(c, sl - 0.2, c + 5.9, sl + 0.2, white);
          }
          if ((dir < 0 && k > 0) || (dir > 0 && k < NB)) {
            for (let t = -5.5; t < 5.5; t += 1.1) strip(c + dir * 6.3, C + t, c + dir * 9.7, C + t + 0.55, white);
            const sl = c + dir * 10.3;
            if (dir < 0) strip(sl - 0.2, C, sl + 0.2, C + 5.9, white);
            else strip(sl - 0.2, C - 5.9, sl + 0.2, C, white);
          }
        }
      }
    }
    const m = new THREE.Mesh(gb.geometry(), this.mats.marking);
    m.receiveShadow = true;
    this.scene.add(m);
  }

  signalsAt() {
    for (let ix = 0; ix <= NB; ix++)
      for (let iz = 0; iz <= NB; iz++) {
        const C = [roadPos(ix), roadPos(iz)];
        const approaches = [];
        if (iz > 0) approaches.push([0, 1]); // coming from the north, driving +z
        if (iz < NB) approaches.push([0, -1]);
        if (ix > 0) approaches.push([1, 0]);
        if (ix < NB) approaches.push([-1, 0]);
        if (approaches.length < 3) continue;
        for (const [dx, dz] of approaches) {
          const rx = -dz, rz = dx; // driver's right
          const px = C[0] - dx * 6.8 + rx * 6.8, pz = C[1] - dz * 6.8 + rz * 6.8;
          const rot = Math.atan2(dx, dz);
          this.inst.signal.add(px, 0.15, pz, rot);
          this.addCircle(px, pz, 0.22, 6);
          this.signals.push({ ix, iz, axis: dz !== 0 ? 'ns' : 'ew', px, pz, rot });
        }
      }
  }

  // signal phase: 0-14 s north/south green, then yellow, all red, east/west green ...
  phase(ix, iz, t = this.time) {
    const p = mod(t + ((ix * 7 + iz * 13) % 6) * 6, 36);
    const ns = p < 14 ? 'G' : p < 17 ? 'Y' : 'R';
    const ew = p >= 18 && p < 32 ? 'G' : p >= 32 && p < 35 ? 'Y' : 'R';
    return { ns, ew, p };
  }
  // seconds of green left for traffic on this axis (0 if not green)
  greenLeft(ix, iz, axis, t = this.time) {
    const { p } = this.phase(ix, iz, t);
    if (axis === 'ns') return p < 14 ? 14 - p : 0;
    return p >= 18 && p < 32 ? 32 - p : 0;
  }

  // ------------------------------------------------------------------ beach & pier
  beach(r) {
    // sand that slopes into the sea
    const x0 = BEACH_X, x1 = 520, z0 = -330, z1 = 330;
    const nx = 90, nz = 40;
    const pos = [], uv = [], colr = [], idx = [];
    const c = new THREE.Color();
    for (let zi = 0; zi <= nz; zi++)
      for (let xi = 0; xi <= nx; xi++) {
        const t = xi / nx;
        const x = x0 + (x1 - x0) * Math.pow(t, 1.4), z = z0 + ((z1 - z0) * zi) / nz;
        const y = sandH(x) + (x > BEACH_X + 3 && x < WATERLINE - 4 ? Math.sin(z * 0.05 + x * 0.1) * 0.04 : 0);
        pos.push(x, y, z);
        uv.push(x / 6, z / 6);
        const wet = clamp((x - (WATERLINE - 7)) / 6, 0, 1);
        c.setRGB(1, 1, 1).lerp(new THREE.Color(0.62, 0.55, 0.45), wet);
        if (x > WATERLINE + 2) c.setRGB(0.55, 0.52, 0.42);
        colr.push(c.r, c.g, c.b);
      }
    for (let zi = 0; zi < nz; zi++)
      for (let xi = 0; xi < nx; xi++) {
        const a = zi * (nx + 1) + xi, b = a + nx + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.mats.sand);
    m.receiveShadow = true;
    this.scene.add(m);

    // promenade (raised walk between the boulevard and the sand)
    this.sidewalkBlock(PROM_X, -270, BEACH_X, 270);
    this.sidewalkBlock(246, -270, PROM_X, -258);
    this.sidewalkBlock(246, 258, PROM_X, 270);
    for (let z = -250; z <= 250; z += 12) {
      if (Math.abs(z) < 8) continue;
      this.palm(PROM_X + 1.1, 0.15, z + r.range(-1, 1), r);
      if (Math.abs(z % 36) < 1) {
        this.inst.lamp.add(PROM_X + 1.0, 0.15, z + 6, 0 + Math.PI);
        this.addCircle(PROM_X + 1.0, z + 6, 0.18, 8);
        this.lights.push([PROM_X + 1.0 - 1.95, z + 6]);
      }
      if (Math.abs(z % 24) < 1) {
        this.inst.bench.add(BEACH_X - 0.7, 0.15, z + 4, Math.PI / 2);
        this.addCircle(BEACH_X - 0.7, z + 4, 0.55, 0.9);
        for (const s of [-0.45, 0.45]) this.benches.push({ x: BEACH_X - 0.7, z: z + 4 + s, y: 0.15, rot: Math.PI / 2, h: 0.46 });
      }
    }
    // umbrellas, loungers and towels in groups
    const umbrellaCols = [['#ff5d73', '#ffffff'], ['#2ec4b6', '#ffffff'], ['#ffbf46', '#ff7b54'], ['#3a86ff', '#ffffff'], ['#8338ec', '#ff006e']];
    this.umbrellaGeos = umbrellaCols.map((c) => P.umbrellaGeometry(c));
    this.umbrellaInst = umbrellaCols.map(() => new P.Instancer());
    for (let z = -240; z < 240; z += r.range(7, 13)) {
      if (Math.abs(z) < 12) continue;
      const x = r.range(282, 312);
      const u = r.int(0, umbrellaCols.length - 1);
      this.umbrellaInst[u].add(x, sandH(x) - 0.1, z, r() * 6.28);
      this.addCircle(x, z, 0.12, 2);
      const ly = sandH(x + 1.2);
      if (r() < 0.7) {
        this.inst.lounger.add(x + 1.3, ly, z - 0.8, -Math.PI / 2 + r.range(-0.2, 0.2));
        this.loungerColors.push(r.pick(['#2a9d8f', '#e76f51', '#f4a261', '#264653', '#e9c46a']));
        this.benches.push({ x: x + 1.3, z: z - 0.8, y: ly, rot: Math.PI / 2, h: 0.33, lie: true });
      }
      if (r() < 0.8) this.towels.push({ x: x + r.range(-1.8, 1.8), z: z + r.range(1, 2.6), y: sandH(x) + 0.02, rot: Math.PI / 2 + r.range(-0.3, 0.3) });
    }
    // lifeguard towers
    const lg = ['#ff9ec7', '#8fe3cf', '#ffe066', '#9ec9ff', '#c5a3ff'];
    [-200, -110, 60, 150, 225].forEach((z, k) => {
      const x = 300;
      const m2 = new THREE.Mesh(P.lifeguardGeometry(lg[k]), this.mats.trim);
      m2.position.set(x, sandH(x), z);
      m2.castShadow = m2.receiveShadow = true;
      this.scene.add(m2);
      this.addBox(x - 1.4, z - 1.4, x + 1.6, z + 1.4, 1.7, -1);
    });
    // beach bar next to the pier
    this.beachBar(r);
    // rock groynes at the ends of the beach
    for (const s of [-1, 1]) {
      for (let x = BEACH_X; x < 420; x += 3) {
        const z = s * (264 + r.range(0, 2));
        const h = r.range(0.8, 1.8);
        this.trim.obox(x, sandH(x) + h / 2 - 0.3, z, r.range(2.5, 4), h + 0.6, r.range(3, 5), r() * 0.6, col('#6f6a63', 0.12, r));
      }
    }
    this.zones.beach = { x0: 272, z0: -250, x1: 322, z1: 250 };
  }

  beachBar(r) {
    const x = 296, z = 22;
    const gb = this.trim;
    const wood = col('#8a6240'), dark = col('#4a3524'), thatch = col('#c9a56a');
    gb.box(x - 4, sandH(x), z - 3, x + 4, sandH(x) + 1.1, z + 3, wood);
    gb.box(x - 4.2, sandH(x) + 1.1, z - 3.2, x + 4.2, sandH(x) + 1.25, z + 3.2, dark);
    for (const [dx, dz] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) gb.box(x + dx - 0.12, sandH(x), z + dz - 0.12, x + dx + 0.12, sandH(x) + 3.4, z + dz + 0.12, dark);
    const roof = new THREE.ConeGeometry(7, 1.8, 4, 1);
    roof.rotateY(Math.PI / 4);
    gb.addGeometry(roof, new THREE.Matrix4().makeTranslation(x, sandH(x) + 4.2, z), thatch);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const sx = x + Math.cos(a) * 5.2, sz = z + Math.sin(a) * 4.6;
      gb.box(sx - 0.25, sandH(sx), sz - 0.25, sx + 0.25, sandH(sx) + 0.75, sz + 0.25, col('#5b4330'));
      this.benches.push({ x: sx, z: sz, y: sandH(sx), rot: Math.atan2(x - sx, z - sz), h: 0.75, stool: true });
    }
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      this.neonTubes.box(x + Math.cos(a) * 6 - 0.08, sandH(x) + 3.3, z + Math.sin(a) * 6 - 0.08, x + Math.cos(a) * 6 + 0.08, sandH(x) + 3.46, z + Math.sin(a) * 6 + 0.08, col(NEON[k % NEON.length]));
    }
    const t = T.neonText('Sandbar', '#3df2ff', { w: 1024, h: 256 });
    const mm = new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.neonSigns.push(mm);
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), mm);
    sp.position.set(x - 4.6, sandH(x) + 3.0, z);
    sp.rotation.y = -Math.PI / 2;
    this.scene.add(sp);
    this.addBox(x - 4, z - 3, x + 4, z + 3, 1.2, -1);
    // warm light over the bar at night (not on phones: every light costs on small GPUs)
    if (!this.q.low) {
      this.barLight = new THREE.PointLight(0xffb36b, 0, 22, 1.6);
      this.barLight.position.set(x, sandH(x) + 3.2, z);
      this.scene.add(this.barLight);
    }
    this.bar = { x, z, y: sandH(x) };
  }

  pier(r) {
    const gb = new GB(true);
    const plank = col('#9c7a55'), dark = col('#5f4a35'), rail = col('#f3efe6');
    const { x0, x1, hw, endX, endHW } = PIER;
    // deck in planks
    for (let x = x0; x < x1; x += 1.0) {
      const y0 = pierH(x), y1 = pierH(Math.min(x + 1, x1));
      const c = col('#9c7a55', 0.08, r);
      const zz = x >= endX ? endHW : hw;
      gb.quad([x, y0 + 0.1, zz], [x + 0.96, y1 + 0.1, zz], [x + 0.96, y1 + 0.1, -zz], [x, y0 + 0.1, -zz], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1], c);
      // front edge of each plank, for the ramp
      gb.quad([x + 0.96, y1 - 0.15, zz], [x + 0.96, y1 - 0.15, -zz], [x + 0.96, y1 + 0.1, -zz], [x + 0.96, y1 + 0.1, zz], [1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1], dark);
    }
    void plank;
    // side beams, rails and pilings
    for (const s of [-1, 1]) {
      for (let x = x0; x < x1; x += 4) {
        const zz = x >= endX ? endHW : hw;
        const y = pierH(x);
        gb.box(x - 0.08, y + 0.1, s * zz - 0.08, x + 0.08, y + 1.15, s * zz + 0.08, rail);
        if (x > PIER.ramp) gb.box(x - 0.22, sandH(x) - 0.5, s * zz - 0.22, x + 0.22, y + 0.1, s * zz + 0.22, dark);
      }
      for (let x = x0; x < x1; x += 1) {
        const zz = x >= endX ? endHW : hw;
        const y = pierH(x), y1 = pierH(Math.min(x1, x + 1));
        gb.quad([x, y + 1.05, s * zz], [x + 1, y1 + 1.05, s * zz], [x + 1, y1 + 1.15, s * zz], [x, y + 1.15, s * zz], [0, 0, s], [0, 0], [1, 0], [1, 1], [0, 1], rail);
        gb.quad([x + 1, y1 + 1.05, s * zz], [x, y + 1.05, s * zz], [x, y + 1.15, s * zz], [x + 1, y1 + 1.15, s * zz], [0, 0, -s], [0, 0], [1, 0], [1, 1], [0, 1], rail);
      }
    }
    for (let x = PIER.ramp; x < x1; x += 6) gb.box(x - 0.2, sandH(x) - 0.5, -0.2, x + 0.2, PIER.deck, 0.2, dark);
    const m = new THREE.Mesh(gb.geometry(), this.mats.wood);
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
    // rails block the sides
    for (let x = x0; x < endX; x += 6) {
      this.addBox(x, -hw - 0.3, x + 6, -hw + 0.12, PIER.deck + 1.2, -3);
      this.addBox(x, hw - 0.12, x + 6, hw + 0.3, PIER.deck + 1.2, -3);
    }
    this.addBox(endX, -endHW - 0.3, x1, -endHW + 0.12, 3, -3);
    this.addBox(endX, endHW - 0.12, x1, endHW + 0.3, 3, -3);
    this.addBox(x1 - 0.12, -endHW, x1 + 0.3, endHW, 3, -3);
    for (let x = PIER.ramp + 10; x < x1; x += 22) {
      this.inst.lamp.add(x, PIER.deck + 0.1, -hw + 0.3, Math.PI / 2);
      this.lights.push([x, -hw + 0.3 + 1.95]);
      this.inst.bench.add(x + 6, PIER.deck + 0.1, hw - 0.6, 0);
      this.addCircle(x + 6, hw - 0.6, 0.55, 2);
      for (const s of [-0.45, 0.45]) this.benches.push({ x: x + 6 + s, z: hw - 0.6, y: PIER.deck + 0.1, rot: 0, h: 0.46 });
    }
    this.zones.pier = { x0: PIER.ramp + 2, z0: -hw + 1, x1: x1 - 2, z1: hw - 1 };
  }

  // ------------------------------------------------------------------ navigation for pedestrians
  navigation() {
    const nodes = this.nodes;
    const key = new Map();
    const node = (x, z, kind = 'corner') => {
      const k = Math.round(x * 10) + ':' + Math.round(z * 10);
      if (key.has(k)) return key.get(k);
      const n = { id: nodes.length, x, z, kind, links: [] };
      nodes.push(n);
      key.set(k, n);
      return n;
    };
    const link = (a, b, cross = null) => {
      if (!a || !b || a === b) return;
      if (a.links.some((l) => l.to === b)) return;
      a.links.push({ to: b, cross });
      b.links.push({ to: a, cross });
    };
    const inside = (x, z) => x >= BOUNDS.x0 && x <= 268 && z >= BOUNDS.z0 && z <= BOUNDS.z1;
    const corners = {};
    for (let j = -1; j <= 6; j++)
      for (let i = -1; i <= 5; i++) {
        const X0 = roadPos(i) + 6, X1 = roadPos(i + 1) - 6, Z0 = roadPos(j) + 6, Z1 = roadPos(j + 1) - 6;
        const c = {
          nw: inside(X0 + 2, Z0 + 2) ? node(X0 + 2, Z0 + 2) : null,
          ne: inside(X1 - 2, Z0 + 2) ? node(X1 - 2, Z0 + 2) : null,
          se: inside(X1 - 2, Z1 - 2) ? node(X1 - 2, Z1 - 2) : null,
          sw: inside(X0 + 2, Z1 - 2) ? node(X0 + 2, Z1 - 2) : null,
        };
        corners[i + ',' + j] = c;
        link(c.nw, c.ne);
        link(c.ne, c.se);
        link(c.se, c.sw);
        link(c.sw, c.nw);
      }
    const C = (i, j) => corners[i + ',' + j] || {};
    for (let j = -1; j <= 6; j++)
      for (let i = -1; i <= 5; i++) {
        const a = C(i, j);
        if (i + 1 <= 5) {
          const b = C(i + 1, j);
          link(a.ne, b.nw, { ix: i + 1, iz: j, axis: 'ew' });
          link(a.se, b.sw, { ix: i + 1, iz: j + 1, axis: 'ew' });
        }
        const b = C(i, j + 1);
        link(a.sw, b.nw, { ix: i, iz: j + 1, axis: 'ns' });
        link(a.se, b.ne, { ix: i + 1, iz: j + 1, axis: 'ns' });
      }
    // a crossing only waits for the lights where it really crosses a road
    for (const n of nodes)
      for (const l of n.links) {
        const c = l.cross;
        if (!c) continue;
        const mx = (n.x + l.to.x) / 2, mz = (n.z + l.to.z) / 2;
        if (!isRoad(mx, mz) || c.ix < 0 || c.ix > 6 || c.iz < 0 || c.iz > 6) l.cross = null;
      }
    // promenade along the beach
    const prom = [];
    const pz = [-260];
    for (let j = 0; j < 6; j++) pz.push(roadPos(j) + 8, roadPos(j + 1) - 8);
    pz.push(260, 0);
    pz.sort((a, b) => a - b);
    for (const z of pz) prom.push(node(262, z, 'prom'));
    for (let k = 0; k < prom.length - 1; k++) link(prom[k], prom[k + 1]);
    for (let j = 0; j < 6; j++) {
      const h = C(5, j);
      link(h.ne, node(262, roadPos(j) + 8, 'prom'), { ix: 6, iz: j, axis: 'ew' });
      link(h.se, node(262, roadPos(j + 1) - 8, 'prom'), { ix: 6, iz: j + 1, axis: 'ew' });
    }
    link(C(5, -1).se, node(262, -260, 'prom'));
    link(C(5, 6).ne, node(262, 260, 'prom'));
    this.promNodes = prom;
    this.pierNode = node(262, 0, 'prom');
    const park = C(1, 3);
    this.parkNodes = [park.nw, park.ne, park.se, park.sw].filter(Boolean);
    const plaza = C(4, 4);
    this.plazaNodes = [plaza.nw, plaza.ne, plaza.se, plaza.sw].filter(Boolean);
    for (const n of nodes) n.links = n.links.filter((l) => l.to);
  }

  // ------------------------------------------------------------------ build everything
  async build(progress) {
    const r = rng(2026);
    this.makeMaterials();
    this.hotelCount = 0;
    this.beacons = [];
    this.cafeColors = [];
    this.loungerColors = [];
    progress('Painting the streets', 0.18);
    await nextFrame();
    // instanced props
    const I = this.inst;
    for (const k of ['lamp', 'bench', 'bin', 'hydrant', 'signal', 'cafe', 'lounger', 'tree']) I[k] = new P.Instancer();
    this.palmVariants = 4;
    for (let v = 0; v < this.palmVariants; v++) I['palm' + v] = new P.Instancer();

    // ground
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), this.mats.asphalt);
    ground.geometry.attributes.uv.array.forEach((v, k, arr) => (arr[k] = v * 90));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(-180, 0, 0);
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.markings();

    progress('Raising the buildings', 0.25);
    await nextFrame();
    for (let j = -1; j <= 6; j++) {
      for (let i = -1; i <= 5; i++) this.block(i, j, r);
      if (j % 2) await nextFrame();
    }
    for (let k = 0; k <= NB; k++) {
      const c = roadPos(k);
      if (k < NB) {
        this.sidewalkBlock(c - 6, -330, c + 6, -258);
        this.sidewalkBlock(c - 6, 258, c + 6, 330);
      }
      this.sidewalkBlock(-330, c - 6, -258, c + 6);
    }
    progress('Planting palm trees', 0.4);
    await nextFrame();
    this.signalsAt();
    this.beach(r);
    this.pier(r);
    this.navigation();

    // parking spots along the curbs (cars.js decides which are used)
    for (let k = 0; k <= NB; k++)
      for (let s = 0; s < NB; s++) {
        const c = roadPos(k);
        const a = roadPos(s) + 14, b = roadPos(s + 1) - 14;
        for (let d = a; d < b; d += 6.5) {
          // right-hand traffic: cars park facing the way their side of the road drives
          this.parking.push({ x: c - 4.75, z: d + 3, rot: 0 });
          this.parking.push({ x: c + 4.75, z: d + 3, rot: Math.PI });
          this.parking.push({ x: d + 3, z: c - 4.75, rot: -Math.PI / 2 });
          this.parking.push({ x: d + 3, z: c + 4.75, rot: Math.PI / 2 });
        }
      }

    // ------- merge the geometry buckets into meshes
    for (const [mat, gb] of this.buckets) {
      if (!gb.count) continue;
      const m = new THREE.Mesh(gb.geometry(), mat);
      m.castShadow = mat !== this.mats.sidewalk && mat !== this.mats.grass && !mat.userData.noShadow;
      m.receiveShadow = true;
      this.scene.add(m);
    }
    const trim = new THREE.Mesh(this.trim.geometry(), this.mats.trim);
    trim.castShadow = trim.receiveShadow = true;
    this.scene.add(trim);
    const tubes = new THREE.Mesh(this.neonTubes.geometry(), this.mats.neonTube);
    this.scene.add(tubes);
    const metal = new THREE.Mesh(this.metal.geometry(), this.mats.metal);
    // fire escapes and railings: thin shadows are a luxury on phones
    metal.castShadow = !this.q.low;
    metal.receiveShadow = true;
    this.scene.add(metal);
    // the meshes have their own copies now: let the big build arrays go (phones need the memory)
    this.buckets.clear();
    this.trim = this.metal = this.neonTubes = null;

    // ------- instanced props
    const add = (m) => m && this.scene.add(m);
    add(I.lamp.mesh(P.lampGeometry(), this.mats.metal));
    this.lensMesh = I.lamp.mesh(P.lampLensGeometry(), this.mats.lens, { shadow: false });
    add(this.lensMesh);
    add(I.bench.mesh(P.benchGeometry(), this.mats.trim));
    add(I.bin.mesh(P.binGeometry(), this.mats.trim));
    add(I.hydrant.mesh(P.hydrantGeometry(), this.mats.trim));
    add(I.signal.mesh(P.signalGeometry(), this.mats.metal));
    add(I.tree.mesh(P.treeGeometry(7), this.mats.foliage));
    I.cafe.list.forEach((it, k) => (it.color = null));
    // cafe sets come in a few colours: split by colour
    const cafeBy = {};
    I.cafe.list.forEach((it, k) => {
      const c = this.cafeColors[k] || '#ffffff';
      (cafeBy[c] = cafeBy[c] || new P.Instancer()).list.push(it);
    });
    for (const c in cafeBy) add(cafeBy[c].mesh(P.cafeSetGeometry(c), this.mats.trim));
    const loungerBy = {};
    I.lounger.list.forEach((it, k) => {
      const c = this.loungerColors[k] || '#2a9d8f';
      (loungerBy[c] = loungerBy[c] || new P.Instancer()).list.push(it);
    });
    for (const c in loungerBy) add(loungerBy[c].mesh(P.loungerGeometry(c), this.mats.trim));
    this.umbrellaInst.forEach((ins, k) => add(ins.mesh(this.umbrellaGeos[k], this.mats.trim)));
    // towels (random colours)
    const tw = new P.Instancer();
    for (const t of this.towels) tw.add(t.x, t.y, t.z, t.rot, 1, new THREE.Color().setHSL(Math.random(), 0.7, 0.55));
    add(tw.mesh(P.towelGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.95 }), { shadow: false }));

    progress('Growing palms', 0.5);
    await nextFrame();
    const pm = P.palmMaterials();
    for (let v = 0; v < this.palmVariants; v++) {
      const g = P.palmGeometry(300 + v * 17);
      add(I['palm' + v].mesh(g.trunk, pm.bark));
      add(I['palm' + v].mesh(g.fronds, pm.frond));
    }

    // signal lenses: 3 per head
    const lensGeo = new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    lensGeo.rotateX(-Math.PI / 2);
    this.lensInst = new THREE.InstancedMesh(lensGeo, this.mats.signal, this.signals.length * 3);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    this.signals.forEach((s, k) => {
      q.setFromEuler(e.set(0, s.rot, 0));
      P.SIGNAL_LENS.forEach((lp, li) => {
        v3.set(lp[0], lp[1] + 0.15, lp[2]).applyQuaternion(q).add(new THREE.Vector3(s.px, 0, s.pz));
        m4.compose(v3, q, one);
        this.lensInst.setMatrixAt(k * 3 + li, m4);
        this.lensInst.setColorAt(k * 3 + li, new THREE.Color(0.1, 0.1, 0.1));
      });
    });
    this.scene.add(this.lensInst);

    // pools of light under street lights (visible at night)
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), this.mats.pool, this.lights.length);
    this.lights.forEach(([x, z], k) => {
      m4.makeTranslation(x, groundHeight(x, z) + 0.03, z);
      pool.setMatrixAt(k, m4);
    });
    pool.renderOrder = 2;
    this.scene.add(pool);
    // red aircraft beacons on the towers
    const bg = new THREE.SphereGeometry(0.35, 8, 6);
    this.beaconMesh = new THREE.InstancedMesh(bg, this.mats.beacon, Math.max(1, this.beacons.length));
    this.beacons.forEach(([x, y, z], k) => this.beaconMesh.setMatrixAt(k, m4.makeTranslation(x, y, z)));
    this.scene.add(this.beaconMesh);
    this.minimap();
  }

  // ------------------------------------------------------------------ per frame
  update(dt, night, time) {
    this.time = time;
    this.night = night;
    P.windTime.value += dt;
    const k = night;
    for (const m of this.allFacades) m.emissiveIntensity = k * (m.userData.family === 'glass' ? 1.1 : 0.95);
    for (const m of this.shopMats) m.emissiveIntensity = 0.18 + k * 0.9;
    for (const m of this.neonSigns) m.color.setScalar(0.35 + k * 2.4);
    this.mats.neonTube.color.setScalar(0.45 + k * 2.6);
    this.mats.lens.color.setRGB(0.6 + k * 3.2, 0.55 + k * 2.6, 0.45 + k * 1.8);
    this.mats.pool.opacity = k * 0.55;
    this.mats.beacon.color.setRGB(Math.sin(time * 3) > 0.6 ? 3 : 0.15, 0.02, 0.02);
    this.mats.pool3.emissiveIntensity = 0.3 + k * 1.2;
    if (this.barLight) this.barLight.intensity = k * 60;
    Hs.updateHouseMats(this, k);
    // traffic signal colours (only when they change)
    if (!this._sigT || time - this._sigT > 0.25) {
      this._sigT = time;
      const c = this._c || (this._c = new THREE.Color());
      const on = 2.2 + k * 2;
      this.signals.forEach((s, i) => {
        const st = this.phase(s.ix, s.iz)[s.axis];
        this.lensInst.setColorAt(i * 3, c.setRGB(st === 'R' ? on : 0.18, st === 'R' ? 0.08 : 0.02, 0.02));
        this.lensInst.setColorAt(i * 3 + 1, c.setRGB(st === 'Y' ? on : 0.18, st === 'Y' ? on * 0.65 : 0.12, 0.02));
        this.lensInst.setColorAt(i * 3 + 2, c.setRGB(0.02, st === 'G' ? on : 0.15, st === 'G' ? on * 0.6 : 0.08));
      });
      this.lensInst.instanceColor.needsUpdate = true;
    }
  }

  // top-down map picture for the minimap
  minimap() {
    const S = 1024;
    this.mapBox = { x0: -340, z0: -400, size: 800 };
    const c = T.canvas(S);
    const g = c.getContext('2d');
    const k = S / this.mapBox.size;
    const X = (x) => (x - this.mapBox.x0) * k, Z = (z) => (z - this.mapBox.z0) * k;
    g.fillStyle = '#2a8fb5';
    g.fillRect(0, 0, S, S);
    g.fillStyle = '#e8d6a6';
    g.fillRect(X(BEACH_X), Z(-268), X(WATERLINE) - X(BEACH_X), Z(268) - Z(-268));
    g.fillStyle = '#3a3e46';
    g.fillRect(X(-340), Z(-340), X(PROM_X) - X(-340), Z(340) - Z(-340));
    g.fillStyle = '#9a968e';
    for (let j = -1; j <= 6; j++)
      for (let i = -1; i <= 5; i++) {
        const X0 = roadPos(i) + 6, X1 = roadPos(i + 1) - 6, Z0 = roadPos(j) + 6, Z1 = roadPos(j + 1) - 6;
        g.fillRect(X(X0), Z(Z0), (X1 - X0) * k, (Z1 - Z0) * k);
      }
    g.fillRect(X(PROM_X), Z(-268), (BEACH_X - PROM_X) * k, 536 * k);
    if (this.zones.park) {
      const p = this.zones.park;
      g.fillStyle = '#5c9a48';
      g.fillRect(X(p.x0), Z(p.z0), (p.x1 - p.x0) * k, (p.z1 - p.z0) * k);
    }
    for (const [x0, z0, x1, z1, h] of this.footprints) {
      const t = clamp(h / 120, 0, 1);
      g.fillStyle = `rgb(${210 - t * 70},${200 - t * 70},${190 - t * 60})`;
      g.fillRect(X(x0), Z(z0), (x1 - x0) * k, (z1 - z0) * k);
    }
    g.fillStyle = '#8a6a46';
    g.fillRect(X(PIER.x0), Z(-PIER.hw), (PIER.x1 - PIER.x0) * k, PIER.hw * 2 * k);
    g.fillRect(X(PIER.endX), Z(-PIER.endHW), (PIER.x1 - PIER.endX) * k, PIER.endHW * 2 * k);
    this.mapCanvas = c;
  }
}
