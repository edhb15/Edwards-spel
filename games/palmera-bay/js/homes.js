// Houses you can buy. About every third house in town has a FOR SALE sign in the front garden: walk up to
// it and buy the house. It is empty, it is yours, and it stays yours the next time you play. At home you
// sleep (and wake up healthy) and change clothes for free, and a free roam starts outside your door.
import * as THREE from '../lib/three.min.js';
import { GB } from './geo.js';
import * as T from './textures.js';
import { groundHeight, placeName, BEACH_X, GROWN } from './city.js';
import { hillPlace } from './hills.js';
import { store } from './util.js';
import { cityKey } from './places.js';

const KEY = cityKey('palmera:homes');
export const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// what a house costs: its size, and where it is
function priceOf(U) {
  const area = (U.u1 - U.u0) * (U.v1 - U.v0);
  const where = hillPlace(U.cx, U.cz) ? 1.9 : placeName(U.cx, U.cz) === 'Mango Heights' ? 1 : 1.2;
  const sea = U.cx > BEACH_X - 260 ? 1.35 : 1;
  return Math.max(4000, Math.round((area * 85 * where * sea) / 500) * 500);
}

export class Homes {
  // not: a house that is not for sale (the story needs it)
  constructor(scene, { city, arsenal, not = null }) {
    this.city = city;
    this.arsenal = arsenal;
    this.list = []; // { U, x, z, y, yaw, price, mine }
    for (const U of city.units) {
      if (U.kind !== 'home' || U.upper || U === not || !U.F || !U.rooms || !U.doors || !U.doors.length || U.dc === undefined) continue;
      // (the same houses every time)
      if (U.seed % 100 >= 34) continue;
      const [x, z] = U.F.p(U.dc - 1.45, 0.95);
      this.list.push({ U, x, z, y: groundHeight(x, z), yaw: U.F.yaw(0, -1), price: priceOf(U), mine: false, name: U.name });
    }
    for (const H of this.list) H.U.vacant = true;
    this.refund = 0;
    this.load();
    this.signs(scene);
    this.t = 0;
  }
  load() {
    const saved = store(KEY);
    if (!Array.isArray(saved)) return;
    for (const s of saved) {
      // (the town grew at both ends, and the houses on the hills moved out with them)
      if (s && !(s.v >= 2) && Math.abs(s.z) > 840) s.z += s.z < 0 ? -420 : 252;
      if (s && !(s.v >= 3) && Math.abs(s.z) > 1110) s.z += s.z < 0 ? -GROWN : GROWN; // (and again)
      const H = s && this.list.find((h) => !h.mine && Math.hypot(h.U.cx - s.x, h.U.cz - s.z) < 4);
      if (H) this.take(H, s.price);
      else if (s && s.price > 0) this.refund += s.price; // the town was rebuilt and the house is gone: you get your money back
    }
    if (this.refund) {
      this.arsenal.addCash(this.refund);
      this.arsenal.save();
    }
    if (saved.length) this.save();
  }
  save() {
    store(KEY, this.mine().map((H) => ({ x: +H.U.cx.toFixed(1), z: +H.U.cz.toFixed(1), price: H.paid, v: 3 })));
  }
  take(H, paid) {
    H.mine = true;
    H.paid = paid > 0 ? paid : H.price;
    H.U.name = 'Your home';
  }
  mine() {
    return this.list.filter((H) => H.mine);
  }
  buy(H) {
    this.take(H, H.price);
    this.save();
    this.draw();
  }
  // half of what you paid
  sell(H) {
    H.mine = false;
    H.U.name = H.name;
    this.save();
    this.draw();
    return this.value(H);
  }
  value(H) {
    return Math.round((H.paid || H.price) / 2);
  }

  // ------------------------------------------------------------------ the signs
  signs(scene) {
    const post = new GB(true), wood = new THREE.Color('#f4f1e8');
    post.box(-0.045, -0.3, -0.045, 0.045, 1.75, 0.045, wood);
    post.box(-0.045, 1.6, -0.035, 0.86, 1.67, 0.035, wood);
    post.box(0.12, 1.02, -0.018, 0.8, 1.54, 0.018, wood);
    const board = new GB(false), n = 0.022;
    board.quad([0.12, 1.02, n], [0.8, 1.02, n], [0.8, 1.54, n], [0.12, 1.54, n], [0, 0, 1], [0, 0], [1, 0], [1, 1], [0, 1]);
    board.quad([0.8, 1.02, -n], [0.12, 1.02, -n], [0.12, 1.54, -n], [0.8, 1.54, -n], [0, 0, -1], [0, 0], [1, 0], [1, 1], [0, 1]);
    const face = (bg, a, b, icon) => {
      const c = T.canvas(256, 196), g = c.getContext('2d');
      g.fillStyle = bg;
      g.fillRect(0, 0, 256, 196);
      g.strokeStyle = '#fff';
      g.lineWidth = 6;
      g.strokeRect(9, 9, 238, 178);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '52px sans-serif';
      g.fillStyle = '#fff';
      g.fillText(icon, 128, 50);
      g.font = '900 50px Arial Black, Arial, sans-serif';
      g.fillText(a, 128, 104, 220);
      g.fillText(b, 128, 154, 220);
      return new THREE.MeshStandardMaterial({ map: T.tex(c, { repeat: false }), roughness: 0.6 });
    };
    const mk = (geo, mat) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, this.list.length));
      im.frustumCulled = false;
      im.receiveShadow = true;
      scene.add(im);
      return im;
    };
    this.posts = mk(post.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    const g = board.geometry();
    this.forSale = mk(g, face('#d6336c', 'FOR', 'SALE', '🏠'));
    this.yours = mk(g, face('#1f8a5b', 'MY', 'HOME', '❤️'));
    this.draw();
  }
  draw() {
    const m = new THREE.Matrix4();
    this.list.forEach((H, i) => {
      const gone = (H.gone = !!H.U.gone);
      m.makeRotationY(H.yaw).setPosition(H.x, H.y, H.z);
      this.posts.setMatrixAt(i, gone ? ZERO : m);
      this.forSale.setMatrixAt(i, gone || H.mine ? ZERO : m);
      this.yours.setMatrixAt(i, gone || !H.mine ? ZERO : m);
    });
    for (const im of [this.posts, this.forSale, this.yours]) im.instanceMatrix.needsUpdate = true;
  }
  // a house that was blown up takes its sign with it (until it is built again)
  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.5;
    if (this.list.some((H) => !!H.U.gone !== H.gone)) this.draw();
  }

  // the house whose sign you stand at, or your own house when you stand by the bed
  near(p) {
    if (p.level != null || p.seat) return null;
    if (p.unit) {
      const H = p.unit.kind === 'home' && this.list.find((h) => h.U === p.unit && h.mine);
      if (!H || !H.U.built) return null;
      return H.U.built.seats.some((s) => s.lie && Math.hypot(s.x - p.x, s.z - p.z) < 2) ? H : null;
    }
    let best = null, bd = 2.2;
    for (const H of this.list) {
      const d = Math.hypot(H.x - p.x, H.z - p.z);
      if (d < bd && !H.gone && Math.abs(H.y - p.y) < 2) {
        bd = d;
        best = H;
      }
    }
    return best;
  }
  text(H) {
    return H.mine ? 'Your home 🏡' : `Buy this house 🏠 ${money(H.price)}`;
  }
  // what you can do: [the same kind of list as in a shop]
  items(H, inside) {
    if (!H.mine) {
      const rooms = H.U.rooms.length;
      return [{ id: 'house', type: 'house', name: 'Buy the house', emoji: '🏠', price: H.price, desc: `${rooms} rooms, ${Math.round((H.U.u1 - H.U.u0) * (H.U.v1 - H.U.v0))} m²` }];
    }
    if (!inside) return [{ id: 'sell', type: 'sell', name: 'Sell the house', emoji: '💰', price: 0, desc: `you get ${money(this.value(H))}`, tag: 'Sell' }];
    return [
      { id: 'sleep', type: 'sleep', name: 'Go to bed', emoji: '🛏️', price: 0, desc: 'sleep & heal' },
      { id: 'outfit', type: 'look', name: 'Change clothes', emoji: '👕', price: 0 },
      { id: 'beach', type: 'look', name: 'Beachwear', emoji: '🩳', price: 0 },
      { id: 'nocap', type: 'look', name: 'Hat off', emoji: '🙅', price: 0 },
    ];
  }
  // where you come out when you start at home: on the path, with your back to the door
  start() {
    const H = this.mine().find((h) => !h.U.gone);
    if (!H) return null;
    const [x, z] = H.U.F.p(H.U.dc, 0.5);
    return { x, z, dir: H.yaw };
  }
  // for the map: your homes, and the houses for sale around you
  marks(x, z) {
    const out = [];
    for (const H of this.list) {
      if (H.gone) continue;
      if (H.mine) out.push({ x: H.x, z: H.z, icon: '🏡' });
      else if (Math.abs(H.x - x) < 130 && Math.abs(H.z - z) < 130) out.push({ x: H.x, z: H.z, icon: '🏠', local: true });
    }
    return out;
  }
}
