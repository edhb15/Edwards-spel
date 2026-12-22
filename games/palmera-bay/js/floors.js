// Upstairs in the apartment buildings. In a lobby you take the lift or the stairs and come out in
// a corridor on the floor you chose, with the front doors of the flats along it (they open, and the
// flats are furnished like the houses). Only the floor you are on exists: it is made when you get
// there and thrown away when you leave, so a tower with ten floors costs no more than one.
import * as THREE from '../lib/three.min.js';
import { GB, col } from './geo.js';
import { rng, clamp } from './util.js';
import { frame, shell, windowAt, lreveal, pbox, PART_T } from './houses.js';

const T = 0.16; // walls along the corridor and between the flats
const DW = 0.95, DH = 2.1; // flat doors
const CW = 2.2; // corridor width
const DOOR_COLS = ['#5b3a29', '#1d3557', '#7a2e2e', '#2f5d62', '#3a3a3a', '#8a6a4a', '#f4f1ea', '#556b2f'];
const HALLS = [
  { wall: '#e8e2d6', floor: 'carpet', floorCol: '#9a4a4a' },
  { wall: '#eeeae2', floor: 'tile', floorCol: '#d8d4cc' },
  { wall: '#e2e8ea', floor: 'carpet', floorCol: '#4a5a7a' },
  { wall: '#f0e8dc', floor: 'stone', floorCol: '#d0c8bc' },
  { wall: '#efe6d2', floor: 'checker', floorCol: '#ffffff' },
];
const WALL_INSIDE = ['#f4efe6', '#e9f1ee', '#f6e9dc', '#eef0f6', '#fbf3df', '#f0e6ee', '#e6efe0', '#ffffff'];
const FLOOR_WOOD = ['#b8875a', '#a8764a', '#c8a070', '#8a5a3a', '#d4b088'];
const LETTERS = 'ABCDEFGHJK';

export class Floors {
  constructor(scene, city, interiors) {
    this.scene = scene;
    this.city = city;
    this.interiors = interiors;
    this.cur = null;
  }

  // the floors you can go to from a building (0 is the lobby)
  floorsOf(bld) {
    const out = [];
    for (let i = bld.levels.length; i >= 1; i--) out.push(i);
    if (bld.lobby && bld.lobby.lift) out.push(0);
    return out;
  }
  // the spot on floor li where you come out: by the lift, at the top of the stairs (up) or at the bottom (down)
  arrival(bld, li, via) {
    if (li === 0) {
      const L = bld.lobby;
      return (via === 'lift' && L.lift) || L.up || L.lift;
    }
    const c = this.enter(bld, li).corridor;
    return via === 'lift' ? c.lift : via === 'up' ? c.down : c.up || c.down;
  }

  // ------------------------------------------------------------------ making a floor
  enter(bld, li) {
    if (this.cur && this.cur.bld === bld && this.cur.li === li) return this.cur;
    this.leave();
    const city = this.city, F = bld.F, W = F.W, D = F.D;
    const lv = bld.levels[li - 1], y = lv.y, h = lv.h;
    const r = rng((bld.seed * 31 + li * 977) >>> 0);
    const H = city.hm;
    // a stand-in for the city while the walls are drawn: everything goes into our own meshes
    const P = {
      hm: H,
      trim: new GB(true),
      get fine() {
        return this.trim;
      },
      buckets: new Map(),
      bucket(m) {
        if (!this.buckets.has(m)) this.buckets.set(m, new GB(!!m.vertexColors));
        return this.buckets.get(m);
      },
    };
    const boxes = [];
    const box = (G, u0, v0, u1, v1, y0 = y - 0.3, y1 = y + h + 0.3) => {
      const R = G.rect(Math.min(u0, u1), Math.min(v0, v1), Math.max(u0, u1), Math.max(v0, v1));
      const b = city.addBox(R.x0, R.z0, R.x1, R.z1, y1, y0);
      boxes.push(b);
      return b;
    };
    // the rest of the building stays solid above and below us
    const A = bld.above;
    const FR = F.rect(0, 0, W, D);
    if (A) {
      A.off = true;
      // (its top well under your feet: you stand a touch low while walking, and the slab must not push you out)
      boxes.push(city.addBox(FR.x0, FR.z0, FR.x1, FR.z1, y - 0.3, A.y0));
      boxes.push(city.addBox(FR.x0, FR.z0, FR.x1, FR.z1, A.h, y + h));
    }

    // ---- the plan: a corridor along the building, flats on one or both sides of it
    const lobby = bld.lobby;
    const lobbyLeft = (lobby.u0 + lobby.u1) / 2 < W / 2;
    const iu0 = 0.35, iu1 = W - 0.35, iv0 = bld.front, iv1 = D - 0.35;
    const Di = iv1 - iv0;
    const two = Di >= 2 * 5.4 + CW + 2 * T;
    const cv0 = two ? iv0 + (Di - CW) / 2 : iv0, cv1 = cv0 + CW;
    // outside walls
    box(F, 0, 0, iu0, D);
    box(F, iu1, 0, W, D);
    box(F, iu0, 0, iu1, iv0);
    box(F, iu0, iv1, iu1, D);

    const hall = r.pick(HALLS);
    const Rc = F.rect(iu0, cv0, iu1, cv1);
    // the corridor's own frame: the lift is at its far end (u1), above the lobby
    const Fc = frame(Rc, F.ws(lobbyLeft ? 'b' : 'f'));
    const Uc = {
      kind: 'corridor', name: 'Floor ' + li, F: Fc, u0: 0, v0: 0, u1: Fc.W, v1: Fc.D, y, h, upper: true, top: li === bld.levels.length,
      rooms: [{ u0: 0, v0: 0, u1: Fc.W, v1: Fc.D, floor: hall.floor, floorCol: hall.floorCol, wall: hall.wall, ceil: '#f7f5f0', skirt: '#6b5a4a' }],
      ways: [], open: [], doors: [], mats: [], seed: Math.floor(r() * 1e9), doorCol: r.pick(['#5b6f86', '#7a2e2e', '#3a3a3a', '#2f5d62']),
    };
    Uc.rect = Rc;
    const toC = (bu) => (lobbyLeft ? iu1 - bu : bu - iu0); // building u -> corridor u
    const Lc = Fc.W;

    const units = [Uc], doors = [];
    let nFlat = 0;
    // a row of flats between v0 and v1 (building), their doors on the corridor side (face 'f': the row behind the corridor)
    const row = (rv0, rv1, face) => {
      const len = iu1 - iu0;
      const n = Math.max(1, Math.round(len / 7.2));
      const fw = len / n;
      const onV1 = (face === 'f') !== lobbyLeft; // which side of the corridor (in its own frame)
      // keep the doors clear of the lift and the stairs
      const zones = [[Lc - 1.35, Lc + 1]];
      zones.push(onV1 ? [-1, 4.1] : [-1, 1.25]);
      const free = (cu) => zones.every(([a, b]) => cu + DW / 2 < a || cu - DW / 2 > b);
      // the wall along the corridor (with gaps for the doors)
      const cw0 = face === 'f' ? rv0 - T : rv1, cw1 = cw0 + T;
      for (let i = 0; i < n; i++) {
        const a0 = iu0 + i * fw + (i ? T / 2 : 0), a1 = iu0 + (i + 1) * fw - (i < n - 1 ? T / 2 : 0);
        if (i) box(F, a0 - T, rv0 - (face === 'f' ? T : 0), a0, rv1 + (face === 'b' ? T : 0));
        const made = this.flat(P, box, units, doors, { F, a0, a1, rv0, rv1, face, y, h, r, li, idx: nFlat, toC, free, recess: lv.recess, front: bld.front });
        if (made) {
          nFlat++;
          Uc.open.push({ n: onV1 ? 'b' : 'f', c0: made.cu - DW / 2, c1: made.cu + DW / 2, y0: y, y1: y + DH, door: true });
          Uc.mats.push([made.cu, onV1 ? Fc.D - 0.35 : 0.35]);
          // the corridor wall either side of the door, and above it
          const bu0 = made.bu - DW / 2, bu1 = made.bu + DW / 2;
          box(F, a0 - (i ? T / 2 : 0), cw0, bu0, cw1);
          box(F, bu1, cw0, a1 + (i < n - 1 ? T / 2 : 0), cw1);
          box(F, bu0, cw0, bu1, cw1, y + DH, y + h + 0.3);
        } else box(F, a0 - (i ? T / 2 : 0), cw0, a1 + (i < n - 1 ? T / 2 : 0), cw1);
      }
    };
    row(cv1 + T, iv1, 'f');
    if (two) row(iv0, cv0 - T, 'b');

    // ---- draw it all
    for (const U of units) {
      U.cx = (U.rect.x0 + U.rect.x1) / 2;
      U.cz = (U.rect.z0 + U.rect.z1) / 2;
      shell(P, U);
    }
    const group = new THREE.Group();
    const add = (gb, mat) => {
      if (!gb.count) return;
      const m = new THREE.Mesh(gb.geometry(), mat);
      m.castShadow = false;
      m.receiveShadow = true;
      group.add(m);
    };
    for (const [m, gb] of P.buckets) add(gb, m);
    add(P.trim, this.interiors.mats.f);
    this.scene.add(group);
    for (const d of doors) this.interiors.addDoor(d);
    // furniture, and whoever is at home
    for (const U of units) this.interiors.build(U);
    this.cur = { bld, li, y, h, units, corridor: Uc, group, boxes, doors };
    return this.cur;
  }

  // one flat: a living room with a kitchen at the front, bedrooms and a bathroom behind it
  flat(P, box, units, doors, o) {
    const { F, a0, a1, rv0, rv1, face, y, h, r, li, idx, toC, free } = o;
    const R = F.rect(a0, rv0, a1, rv1);
    const Ff = frame(R, F.ws(face)); // v = 0 at the corridor wall
    const Wf = Ff.W, Df = Ff.D;
    const toB = (lu) => (face === 'f' ? a0 + lu : a1 - lu); // flat u -> building u
    // the door: a little off the middle, on the living room side, and not by the lift or the stairs
    let flip = r() < 0.5, dc = -1;
    for (const f of [flip, !flip]) {
      const c = clamp(Wf * (f ? 0.62 : 0.38) + r.range(-0.3, 0.3), 1.0, Wf - 1.0);
      if (free(toC(toB(c)))) {
        flip = f;
        dc = c;
        break;
      }
    }
    if (dc < 0)
      for (let c = 1.0; c <= Wf - 1.0; c += 0.25)
        if (free(toC(toB(c)))) {
          dc = c;
          break;
        }
    if (dc < 0 || Wf < 3.2 || Df < 3.6) {
      box(F, a0, rv0, a1, rv1);
      return null;
    }
    // rooms
    const wIn = r.pick(WALL_INSIDE), woodCol = r.pick(FLOOR_WOOD);
    const studio = Df < 5.6;
    const vb = studio ? Df : Df * r.range(0.5, 0.56);
    const rooms = [{ name: 'living', u0: 0, v0: 0, u1: Wf, v1: vb, floor: 'wood', floorCol: woodCol, wall: wIn, skirt: '#ffffff' }];
    const ways = [];
    if (!studio) {
      const bw = r.range(2.3, 2.7);
      const back = [];
      if (Wf > 10.5) {
        const b1 = (Wf - bw) / 2;
        back.push(['bedroom', 0, b1 - PART_T / 2], ['bathroom', b1 + PART_T / 2, b1 + bw - PART_T / 2], ['kidsroom', b1 + bw + PART_T / 2, Wf]);
      } else if (Wf < 5.2) back.push(['bedroom', 0, Wf]);
      else if (flip) back.push(['bathroom', 0, bw], ['bedroom', bw + PART_T, Wf]);
      else back.push(['bedroom', 0, Wf - bw - PART_T], ['bathroom', Wf - bw, Wf]);
      for (const [name, a, b] of back) {
        const bath = name === 'bathroom';
        rooms.push({
          name, u0: a, v0: vb + PART_T, u1: b, v1: Df, floor: bath ? 'tile' : r() < 0.3 ? 'carpet' : 'wood',
          floorCol: bath ? r.pick(['#ffffff', '#dfeef0', '#f3e6d8']) : name === 'kidsroom' ? r.pick(['#bfe3f2', '#f6c6d8', '#d8f0c2']) : woodCol,
          wall: bath ? '#eef6f6' : name === 'kidsroom' ? r.pick(['#d6ecfa', '#fde0ec', '#e6f6d6', '#fff2c2']) : r.pick(WALL_INSIDE), skirt: bath ? null : '#ffffff',
        });
        const c = clamp((a + b) / 2 + (b - a) * 0.2 * (r() - 0.5) - 0.45, a + 0.5, b - 0.5 - 0.9);
        ways.push({ axis: 'u', c: vb + PART_T / 2, c0: c, c1: c + 0.9, h: 2.1 });
      }
      // partition walls (collision)
      let u = 0;
      for (const w of [...ways].sort((p, q) => p.c0 - q.c0)) {
        box(Ff, u, vb, w.c0, vb + PART_T);
        box(Ff, w.c0, vb, w.c1, vb + PART_T, y + w.h, y + h + 0.3);
        u = w.c1;
      }
      box(Ff, u, vb, Wf, vb + PART_T);
      for (let i = 1; i < rooms.length - 1; i++) box(Ff, rooms[i].u1, vb + PART_T, rooms[i + 1].u0, Df);
    }
    // windows in the outside wall, one or two a room
    const open = [{ n: 'f', c0: dc - DW / 2, c1: dc + DW / 2, y0: y, y1: y + DH, door: true }];
    const wins = [];
    // how far it is from the inside of the outside wall to the face of the building
    // (none behind the balconies of a panel block)
    const depthAt = (b0, b1) => {
      if (face === 'f') return 0.35;
      const rc = o.recess;
      if (rc && Math.max(b0, b1) > rc[0] - 0.2 && Math.min(b0, b1) < rc[1] + 0.2) return null;
      return o.front;
    };
    for (const R2 of rooms) {
      if (R2.v1 < Df - 0.01) continue;
      const rw = R2.u1 - R2.u0;
      const n = rw > 5.5 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const c = R2.u0 + (rw * (k + 0.5)) / n, w = Math.min(1.3, rw / n - 0.7);
        if (w < 0.6) continue;
        const t = depthAt(toB(c - w / 2 - 0.1), toB(c + w / 2 + 0.1));
        if (t == null) continue;
        open.push({ n: 'b', c0: c - w / 2, c1: c + w / 2, y0: y + 0.85, y1: y + Math.min(h - 0.35, 2.35) });
        wins.push([c, w, t]);
      }
    }
    const doorCol = r.pick(DOOR_COLS);
    const U = {
      kind: 'home', name: 'Apartment ' + li + LETTERS[idx % LETTERS.length], F: Ff, u0: 0, v0: 0, u1: Wf, v1: Df, y, h, upper: true,
      rooms, ways, open, doors: [], flip, seed: Math.floor(r() * 1e9), door: { dc, dw: DW, dh: DH },
    };
    U.rect = R;
    units.push(U);
    // the door and its frame
    const A2 = Ff.p(dc - DW / 2, -T / 2), B2 = Ff.p(dc + DW / 2, -T / 2);
    const DR = Ff.rect(dc - DW / 2, -T, dc + DW / 2, 0);
    const dbox = this.city.addBox(DR.x0, DR.z0, DR.x1, DR.z1, y + DH, y - 0.3);
    const door = {
      a: A2, b: B2, inDir: Ff.dir(0, 1), y, h: DH, w: DW, type: 'wood', color: doorCol, auto: false, double: false, open: 0, target: 0, box: dbox,
      x: (A2[0] + B2[0]) / 2, z: (A2[1] + B2[1]) / 2, unit: U, upper: true,
    };
    U.doors.push(door);
    doors.push(door);
    const wall = P.bucket(P.hm.wall);
    lreveal(wall, Ff, 'f', -T, [dc - DW / 2, dc + DW / 2, y, y + DH], T, col(wIn), false);
    const fc = col('#f4f1ea');
    pbox(P.trim, Ff, 'f', -T, dc - DW / 2 - 0.08, dc - DW / 2, y, y + DH + 0.08, 0, 0.025, fc);
    pbox(P.trim, Ff, 'f', -T, dc + DW / 2, dc + DW / 2 + 0.08, y, y + DH + 0.08, 0, 0.025, fc);
    pbox(P.trim, Ff, 'f', -T, dc - DW / 2 - 0.08, dc + DW / 2 + 0.08, y + DH, y + DH + 0.08, 0, 0.025, fc);
    // a brass number plate and a doorbell
    pbox(P.trim, Ff, 'f', -T, dc + DW / 2 + 0.16, dc + DW / 2 + 0.36, y + 1.5, y + 1.62, 0, 0.015, col('#c8a050'));
    pbox(P.trim, Ff, 'f', -T, dc + DW / 2 + 0.22, dc + DW / 2 + 0.3, y + 1.25, y + 1.33, 0, 0.02, col('#f4f1ea'));
    // windows: a hole, a reveal through to the face of the building and clear glass
    for (const [c, w, t] of wins) windowAt(P, Ff, 'b', Df + t, c, w, y + 0.85, y + Math.min(h - 0.35, 2.35), { t, clear: true, trim: false });
    return { cu: toC(toB(dc)), bu: toB(dc) };
  }

  // ------------------------------------------------------------------ leaving it again
  leave() {
    const c = this.cur;
    if (!c) return;
    for (const U of c.units) this.interiors.clear(U);
    for (const d of c.doors) this.interiors.dropDoor(d);
    for (const b of c.boxes) this.city.removeBox(b);
    for (const d of c.doors) this.city.removeBox(d.box);
    this.scene.remove(c.group);
    c.group.traverse((o) => o.geometry && o.geometry.dispose());
    if (c.bld.above) c.bld.above.off = false;
    this.cur = null;
  }
}
