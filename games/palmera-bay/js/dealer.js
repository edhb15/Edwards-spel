// The car dealers: showrooms in town (🔑 on the map) that sell sports cars made the way you want them.
// Pick a car, a colour, stripes and an engine – the one in the window changes while you choose – and pay
// in cash. The race engine takes any of them to 200 km/h. The car waits for you at the kerb outside, it is
// yours for good, and it stands near you when you start to play. Lost it somewhere? Any dealer fetches it.
import { store } from './util.js';
import { groundHeight } from './city.js';
import { money } from './homes.js';

const KEY = 'palmera:cars';
const MAX = 5; // cars you can own
const KMH = 1 / 3.6;
// i: the body type's number (cars.js); top: km/h, pull: m/s²
export const SPORTS = {
  coral: { i: 3, name: 'Coral GT', price: 5000, top: 170, pull: 10, desc: 'light and nimble' },
  marlin: { i: 7, name: 'Marlin V8', price: 9000, top: 185, pull: 11.5, desc: 'American muscle' },
  tormenta: { i: 8, name: 'Tormenta', price: 16000, top: 200, pull: 13, desc: 'low and wild' },
};
const RACE = { price: 3000, top: 200, pull: 2.5 };
const PAINTS = [
  ['Racing red', '#c8141a'], ['Sunset orange', '#f0601a'], ['Taxi yellow', '#f2c012'], ['Lime', '#7ed321'], ['Palm green', '#0f6b3c'], ['Ocean blue', '#1257c9'],
  ['Turquoise', '#16b8b0'], ['Purple rain', '#6a2bd1'], ['Flamingo pink', '#ff5fae'], ['Pearl white', '#f2f2ee'], ['Silver', '#a9adb2'], ['Midnight black', '#0c0d10'],
];
const STRIPES = [['No stripes', 0], ['White stripes', 200], ['Black stripes', 200], ['Gold stripes', 600]];
const STRIPE_COL = [null, '#ffffff', '#111111', '#d9a520'];

// a small picture of the car from the side, in its colours
const pics = new Map();
function picture(id, paint, stripe) {
  const key = id + paint + stripe;
  if (pics.has(key)) return pics.get(key);
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 80;
  const g = c.getContext('2d');
  const S = {
    coral: ['M8 54 Q8 40 24 37 L50 35 Q66 20 90 20 Q104 21 118 35 Q146 38 152 50 L152 56 L8 56Z', 'M56 35 Q70 24 88 24 Q100 25 111 35Z'],
    marlin: ['M8 54 L8 38 Q30 33 46 33 Q58 20 76 20 Q90 20 102 33 L144 36 Q153 40 152 56 L8 56Z', 'M52 33 Q62 24 76 24 Q86 24 95 33Z'],
    tormenta: ['M8 55 L8 42 Q24 36 46 34 Q68 22 88 23 Q108 28 124 40 Q148 45 153 56Z', 'M66 33 Q76 27 88 27 Q102 30 114 39 L68 37Z'],
  }[id];
  g.fillStyle = paint;
  g.fill(new Path2D(S[0]));
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.lineWidth = 1.5;
  g.stroke(new Path2D(S[0]));
  g.fillStyle = '#0d1820';
  g.fill(new Path2D(S[1]));
  if (stripe) {
    g.fillStyle = STRIPE_COL[stripe];
    g.fillRect(12, 47, 136, 3);
  }
  if (id !== 'marlin') {
    g.fillStyle = paint;
    g.fillRect(8, 28, 20, 4);
    g.fillRect(16, 30, 4, 10);
  }
  for (const x of [36, 124]) {
    g.fillStyle = '#111';
    g.beginPath();
    g.arc(x, 56, 12, 0, 7);
    g.fill();
    g.fillStyle = '#9aa0a6';
    g.beginPath();
    g.arc(x, 56, 7, 0, 7);
    g.fill();
  }
  const url = c.toDataURL();
  pics.set(key, url);
  return url;
}
function swatch(hex) {
  const key = 'sw' + hex;
  if (pics.has(key)) return pics.get(key);
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = hex;
  g.strokeStyle = 'rgba(255,255,255,.7)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(80, 40, 32, 0, 7);
  g.fill();
  g.stroke();
  pics.set(key, c.toDataURL());
  return pics.get(key);
}

export class Dealer {
  // ctx: { city, cars, shops, arsenal, ui, sound, interiors, input }
  constructor(ctx) {
    Object.assign(this, ctx);
    this.places = [];
    for (const U of this.city.units) {
      if (U.kind !== 'shop' || U.sub !== 'cars' || !U.F || !U.door) continue;
      const [x, z] = U.F.p(U.door.dc, -2);
      this.places.push({ U, x, z });
    }
    this.show = []; // the cars in the windows: { car, U, id }
    this.interiors.onShowroom = (U, spots) => (spots ? this.fill(U, spots) : this.empty(U));
    // yours: { id, paint, stripe, race, paid, car }
    this.owned = [];
    const saved = store(KEY);
    if (Array.isArray(saved)) for (const s of saved.slice(0, MAX))
      if (s && Object.hasOwn(SPORTS, s.id) && /^#[0-9a-f]{6}$/i.test(s.paint)) this.owned.push({ id: s.id, paint: s.paint, stripe: STRIPES[s.stripe] ? s.stripe : 0, race: !!s.race, paid: +s.paid || 0, car: null });
    this.wish = null; // what you are putting together: { id, paint, stripe, race }
  }
  save() {
    store(KEY, this.owned.map(({ id, paint, stripe, race, paid }) => ({ id, paint, stripe, race, paid })));
  }

  // ------------------------------------------------------------------ the showroom
  fill(U, spots) {
    const ids = Object.keys(SPORTS).reverse();
    spots.forEach((s, k) => {
      const id = ids[k % ids.length], paint = PAINTS[(U.seed + k * 5) % PAINTS.length][1];
      let S = this.show.find((o) => !o.U && o.id === id);
      if (!S) {
        const car = this.cars.makeCar(SPORTS[id].i, paint);
        if (!car) return;
        this.show.push((S = { car, id }));
      }
      const c = S.car;
      S.U = U;
      S.paint = paint;
      S.stripe = k === 0 ? 1 + (U.seed % 3) : 0;
      this.cars.show(c);
      this.cars.paintCar(c, paint, S.stripe);
      Object.assign(c, { state: 'parked', show: true, x: s.x, z: s.z, y: s.y, h: s.rot, v: 0, vy: 0, air: false, bump: 0, pitch: 0, roll: 0, steer: 0.25, dirty: true });
    });
  }
  empty(U) {
    for (const S of this.show) if (S.U === U) {
      S.U = null;
      this.cars.repair(S.car);
      this.cars.hide(S.car);
    }
  }
  // the car in the window looks like the one you are putting together
  preview() {
    const M = this.shops.menu, W = this.wish;
    for (const S of this.show) {
      if (!S.U || S.car.state === 'wreck') continue;
      const mine = W && M && S.U === M.U && S.id === W.id, paint = mine ? W.paint : S.paint, stripe = mine ? W.stripe : S.stripe;
      if (S.car.color !== paint || S.car.stripe !== stripe) this.cars.paintCar(S.car, paint, stripe);
    }
  }

  // ------------------------------------------------------------------ the menu (the same one as in the shops)
  off(U) {
    return this.shops.mine(U) ? 0.5 : 1;
  }
  price(W, U) {
    return Math.round((SPORTS[W.id].price + STRIPES[W.stripe][1] + (W.race ? RACE.price : 0)) * this.off(U));
  }
  spec(W) {
    const S = SPORTS[W.id];
    return { top: W.race ? Math.max(S.top, RACE.top) : S.top, pull: S.pull + (W.race ? RACE.pull : 0) };
  }
  open(M) {
    this.wish = null;
    M.page = 'cars';
  }
  // the first page
  items(U) {
    const off = this.off(U), list = [];
    for (const [id, S] of Object.entries(SPORTS)) list.push({ type: 'car', id, name: S.name, icon: picture(id, PAINTS[{ coral: 1, marlin: 5, tormenta: 0 }[id]][1], 0), price: Math.round(S.price * off), desc: `${S.top} km/h, ${S.desc}` });
    if (this.owned.length) list.push({ type: 'carlist', name: 'Your cars', emoji: '🔑', price: 0, tag: `${this.owned.length} of ${MAX}`, desc: 'fetch or sell' });
    list.push(...this.shops.business(U));
    return list;
  }
  page(name, sel = 0, msg = '') {
    const M = this.shops.menu, W = this.wish, U = M.U;
    const back = { type: 'carback', name: 'Back', emoji: '↩️', price: 0, tag: '–' };
    M.page = name;
    let title = U.name;
    if (name === 'cars') {
      this.wish = null;
      M.list = this.items(U);
    } else if (name === 'build') {
      const S = this.spec(W);
      title = SPORTS[W.id].name;
      M.list = [
        { type: 'carbuy', name: 'Buy it!', icon: picture(W.id, W.paint, W.stripe), price: this.price(W, U), desc: `top speed ${S.top} km/h` },
        { type: 'carpaint', name: 'Colour', icon: swatch(W.paint), price: 0, tag: 'Change', desc: PAINTS.find((p) => p[1] === W.paint)[0] },
        { type: 'carstripe', name: 'Stripes', emoji: '🏁', price: 0, tag: W.stripe ? '+' + money(STRIPES[W.stripe][1] * this.off(U)) : 'Change', desc: STRIPES[W.stripe][0].toLowerCase() },
        { type: 'carrace', name: 'Race engine', emoji: '🚀', price: 0, tag: W.race ? 'Fitted ✓' : '+' + money(RACE.price * this.off(U)), desc: SPORTS[W.id].top < RACE.top ? '200 km/h' : 'even quicker' },
        back,
      ];
    } else if (name === 'paint') {
      title = 'Pick a colour';
      M.list = [...PAINTS.map(([n, hex]) => ({ type: 'carcolour', name: n, icon: swatch(hex), hex, price: 0, tag: hex === W.paint ? '✓' : 'Free' })), back];
    } else if (name === 'mine') {
      title = 'Your cars';
      M.list = [...this.owned.map((R) => ({ type: 'carown', R, name: SPORTS[R.id].name, icon: picture(R.id, R.paint, R.stripe), price: 0, tag: 'Choose', desc: `${this.spec(R).top} km/h` })), back];
    } else {
      const R = M.R;
      title = SPORTS[R.id].name;
      M.list = [
        { type: 'carfetch', name: 'Bring it here', icon: picture(R.id, R.paint, R.stripe), price: 0, desc: 'good as new' },
        { type: 'carsell', name: 'Sell it', emoji: '💰', price: 0, tag: 'Sell', desc: `you get ${money(R.paid / 2)}` },
        back,
      ];
    }
    M.sure = false;
    M.sel = Math.min(sel, M.list.length - 1);
    this.ui.shop({ ...M, title, own: this.shops.mine(U) }, (i) => this.shops.buy(i), () => this.shops.closeMenu(), (it) => this.shops.state(it, M.player), this.arsenal.cash);
    if (msg) this.ui.shopMsg(msg, 'ok');
    this.preview();
  }
  use(it) {
    const M = this.shops.menu, W = this.wish, sel = M.sel;
    const no = (msg) => {
      this.ui.shopMsg(msg, 'warn');
      this.sound.nope();
    };
    if (it.type !== 'carbuy' && it.type !== 'carsell') this.sound.click(0.6);
    switch (it.type) {
      case 'car':
        this.wish = { id: it.id, paint: PAINTS[{ coral: 1, marlin: 5, tormenta: 0 }[it.id]][1], stripe: 0, race: false };
        return this.page('build', 0, 'Make it yours: colour, stripes, engine. Look in the window! 👀');
      case 'carlist': return this.page('mine');
      case 'carback': return this.page(M.page === 'paint' ? 'build' : M.page === 'own' ? 'mine' : 'cars');
      case 'carpaint': return this.page('paint', PAINTS.findIndex((p) => p[1] === W.paint));
      case 'carcolour':
        W.paint = it.hex;
        return this.page('build', 0, `${it.name} – nice!`);
      case 'carstripe':
        W.stripe = (W.stripe + 1) % STRIPES.length;
        return this.page('build', sel, STRIPES[W.stripe][0]);
      case 'carrace':
        W.race = !W.race;
        return this.page('build', sel, W.race ? '200 km/h. Hold on to your hat! 🚀' : 'The normal engine, then.');
      case 'carown':
        M.R = it.R;
        return this.page('own');
      case 'carbuy': return this.buy(W, M, no);
      case 'carfetch': {
        const s = this.deliver(M.R, M.player);
        if (!s) return no('There is no room in the street outside. Try again in a moment.');
        this.shops.closeMenu();
        this.ui.toast(`Your ${SPORTS[M.R.id].name} is outside, ${Math.round(s)} m away (🚘 on the map).`, 4);
        return;
      }
      case 'carsell': {
        if (!M.sure) {
          M.sure = true;
          return this.ui.shopMsg(`Really sell your ${SPORTS[M.R.id].name} for ${money(M.R.paid / 2)}? Choose it once more to sell.`, 'warn');
        }
        const R = M.R;
        this.owned.splice(this.owned.indexOf(R), 1);
        if (R.car) {
          R.car.own = false;
          this.cars.hide(R.car);
        }
        this.arsenal.addCash(Math.round(R.paid / 2));
        this.arsenal.save();
        this.save();
        this.sound.cash();
        return this.page('cars', 0, `Sold for ${money(R.paid / 2)}. 💵`);
      }
    }
  }
  buy(W, M, no) {
    const price = this.price(W, M.U), name = SPORTS[W.id].name;
    if (this.owned.length >= MAX) return no(`You already have ${MAX} cars. Sell one first!`);
    if (this.arsenal.cash < price) return no(`Not enough cash! It costs ${money(price)} – you need ${money(price - this.arsenal.cash)} more. 💵`);
    const R = { ...W, paid: price, car: null };
    const d = this.deliver(R, M.player);
    if (!d) return no('There is no room in the street outside. Try again in a moment.');
    this.arsenal.spend(price);
    this.arsenal.save();
    this.owned.push(R);
    this.save();
    this.sound.cash();
    this.shops.closeMenu();
    this.ui.toast(`The ${name} is yours! 🏎️ ${this.spec(R).top} km/h, waiting outside ${Math.round(d)} m away (🚘 on the map).`, 5.5);
  }

  // ------------------------------------------------------------------ your cars
  // the nearest free place along the kerb (car: the one that is going there)
  kerb(at, car) {
    const { cars } = this;
    let best = null, bd = 160;
    for (const s of cars.spots) {
      const d = Math.hypot(s.x - at.x, s.z - at.z);
      if (d >= bd || d < 3 || s.car) continue;
      if (cars.cars.some((c) => c !== car && !c.hidden && Math.abs(c.x - s.x) + Math.abs(c.z - s.z) < 5.5)) continue;
      bd = d;
      best = s;
    }
    return best;
  }
  // put one at the nearest free place along the kerb; returns how far away that is (0: no room)
  deliver(R, at) {
    const { cars } = this, best = this.kerb(at, R.car);
    if (!best) return 0;
    const bd = Math.hypot(best.x - at.x, best.z - at.z);
    if (!R.car) {
      const i = SPORTS[R.id].i;
      // (all of that kind taken: one that is put away, or a parked one far off)
      const c = cars.makeCar(i, R.paint) || cars.cars.find((o) => o.model === i && !o.own && !o.show && !o.police && !o.noSteal && (o.hidden || (o.state === 'parked' && !o.mine && Math.hypot(o.x - at.x, o.z - at.z) > 200)));
      if (!c) return 0;
      if (c.spot) c.spot = c.spot.car = null;
      R.car = c;
    }
    const c = R.car, S = this.spec(R);
    cars.setPath(c, null);
    cars.show(c);
    cars.repair(c);
    cars.paintCar(c, R.paint, R.stripe);
    Object.assign(c, {
      state: 'parked', own: true, mine: true, noSteal: false, fromTraffic: false, wasTraffic: false, alarmT: 0, siren: false, top: S.top * KMH, pull: S.pull, armor: 0.38,
      x: best.x, z: best.z, h: best.rot, v: 0, vy: 0, brake: 0, steer: 0, air: false, bump: 0, dirty: true,
    });
    const fx = Math.sin(c.h) * 1.5, fz = Math.cos(c.h) * 1.5, a = groundHeight(c.x + fx, c.z + fz), b = groundHeight(c.x - fx, c.z - fz);
    c.y = (a + b) / 2;
    c.pitch = Math.atan2(b - a, 3);
    return bd;
  }
  // they stand near you when you start to play
  bringAll(at) {
    for (const R of this.owned) this.deliver(R, at);
  }
  // for the map: the nearest dealer always, the others when they are close, and your own cars
  marks(x, z, driving) {
    let best = null, bd = 1e9;
    for (const p of this.places) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd && !p.U.gone) (bd = d), (best = p);
    }
    const out = this.places.filter((p) => !p.U.gone).map((p) => ({ x: p.x, z: p.z, icon: '🔑', local: p !== best }));
    for (const R of this.owned) if (R.car && !R.car.hidden && R.car !== driving) out.push({ x: R.car.x, z: R.car.z, icon: '🚘' });
    return out;
  }
  update() {
    if (this.wish && !this.shops.menu) {
      this.wish = null;
      this.preview();
    }
  }
}
