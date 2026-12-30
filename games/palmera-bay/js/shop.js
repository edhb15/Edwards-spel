// Shopping, owning businesses and robbing. Talk to anybody behind a counter and they show you what they
// sell: guns, body armor and first aid in the gun shops, food and drinks in the cafés, bakeries, diners,
// pizzerias, ice cream and juice bars, the corner shops and the food trucks (food makes you feel better),
// clothes in the boutiques, a new haircut in the salons and a room for the night in the hotels. And you
// can buy the place itself: a business of yours pays you money every minute, and in a gun shop of your
// own everything is half price. Or pull a gun on the person behind the counter: their hands go up, the
// alarm bell rings, the police are called, and if you keep your gun on them until the till is empty you
// get the money (and in a gun shop a gun as well). A shop you robbed stays closed to you for a while.
// The two jewellers sell rubies (rubies.js). You can rob each of them for a ruby once, and never shop there again.
import { GUNS, PRICES, ORDER, SLOT } from './guns.js';
import { store } from './util.js';
import { money } from './homes.js';
import { Bag } from './bag.js';
import { cityKey } from './places.js';
import { RUBY_PRICE, RUBY_ICON } from './rubies.js';

const BIZ_KEY = cityKey('palmera:biz');

const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const EXTRAS = {
  armor: { name: 'Body armor', price: 250, icon: '🛡️' },
  health: { name: 'First aid kit', price: 60, icon: '❤️' },
};
// food and drink: [id, name, emoji, price, health]
const FOOD = {
  cafe: [['coffee', 'Iced coffee', '🧋', 4, 10], ['pastry', 'Guava pastry', '🥐', 6, 20], ['sandwich', 'Cuban sandwich', '🥪', 9, 35], ['brunch', 'Big brunch', '🍳', 16, 70]],
  bakery: [['bread', 'Fresh bread', '🍞', 4, 15], ['roll', 'Cinnamon roll', '🥐', 5, 20], ['donut', 'Donut', '🍩', 3, 12], ['cake', 'A whole cake', '🎂', 25, 100]],
  pizza: [['slice', 'Pizza slice', '🍕', 5, 25], ['soda', 'Soda', '🥤', 2, 8], ['pie', 'Whole pizza', '🍕', 18, 100]],
  diner: [['shake', 'Milkshake', '🥤', 6, 20], ['pancakes', 'Pancakes', '🥞', 8, 35], ['taco', 'Tacos', '🌮', 7, 30], ['burger', 'Burger & fries', '🍔', 11, 55]],
  gelato: [['cone', 'Gelato cone', '🍦', 4, 15], ['cup', 'Coconut cup', '🥥', 5, 20], ['sundae', 'Giant sundae', '🍨', 12, 50]],
  juice: [['green', 'Green juice', '🥬', 5, 20], ['smoothie', 'Mango smoothie', '🥭', 6, 25], ['bowl', 'Açaí bowl', '🫐', 10, 45]],
  grocery: [['water', 'Water bottle', '💧', 1, 5], ['mango', 'Mango', '🥭', 2, 10], ['sandwich', 'Sandwich', '🥪', 6, 25], ['energy', 'Energy drink', '⚡', 4, 15]],
  pharmacy: [['bandaid', 'Band-aids', '🩹', 12, 25], ['vitamins', 'Vitamins', '💊', 20, 45], ['medkit', 'First aid kit', '❤️', 60, 100]],
  truck: [['soda', 'Soda', '🥤', 2, 8], ['taco', 'Taco', '🌮', 4, 20], ['burrito', 'Burrito', '🌯', 8, 45]],
};
// what a business costs (it earns about 4% of that every minute)
const BIZ = {
  cafe: 3000, bakery: 2500, pizza: 3500, diner: 4000, gelato: 2000, juice: 2000, grocery: 4500, books: 2500, flowers: 2000, arcade: 6000,
  surf: 3500, toys: 3000, pharmacy: 5000, electronics: 7500, salon: 2500, boutique: 5000, guns: 12000, cars: 25000, hotel: 40000, office: 90000,
};
const RATE = 0.04;
const PAYDAY = 60; // seconds between paydays
const HAIRCUTS = { male: ['short', 'buzz', 'side', 'curly', 'afro', 'long', 'bald'], female: ['long', 'ponytail', 'bun', 'bob', 'afro', 'curlylong', 'short'] };
const DYES = ['black', 'dark', 'brown', 'light', 'blonde', 'platinum', 'red', 'pink', 'blue'];
const CAPS = ['#ff3d6e', '#26c6da', '#ffca28', '#7c4dff', '#00e676', '#ff7043', '#1f3b63', '#222222', '#c62828', '#ffffff'];

const SAY = {
  hello: ['Welcome! Take a look.', 'What can I get you?', 'Cash only, friend.', 'Hi there! Have a look around.'],
  helloGuns: ['Welcome to the gun shop! Take a look.', 'What can I get you?', 'Cash only, friend.'],
  helloCars: ['Welcome! Looking for something fast?', 'Feel free to drool on the paint.', 'Which one do you want to see your neighbours stare at?'],
  helloJewels: ['Welcome! Our rubies are the finest on the coast.', 'Ah, a customer with taste! A ruby, perhaps?', 'Look all you like. Touch nothing.'],
  nervous: ['Make it quick, I can hear sirens…', 'I didn\'t see you, okay? What do you want?', 'Cops are looking for you, huh? Fine. Be quick.'],
  bought: ['Pleasure doing business!', 'Good choice!', 'Enjoy!', 'Come back soon!', 'Thank you!'],
  eat: ['Enjoy your meal!', 'Bon appétit!', 'Fresh and hot!', 'Enjoy!'],
  style: ['Looking good!', 'Wow, that really suits you!', 'Fabulous!', 'Brand new you!'],
  broke: ['You can\'t afford that, pal.', 'Come back with more cash.', 'Nice try. That costs more.'],
  owner: ['Welcome back, boss!', 'Hi boss! Business is good!', 'The boss is here! Everybody look busy!'],
  sold: ['It\'s all yours, boss!', 'Congratulations! You own the place now!', 'Here are the keys, boss.'],
  start: ['Okay, okay! Don\'t shoot!', 'Please! Take the money!', 'Whoa, whoa! Easy with that thing!', 'Don\'t hurt me!'],
  during: ['Here, take it all!', 'I\'m hurrying, I\'m hurrying!', 'Please don\'t shoot!', 'It\'s all yours!', 'My hands are shaking!'],
  done: ['That\'s everything, I swear!', 'Just go! Please!', 'Take it and leave!'],
  again: ['YOU again?! Get out of my shop!', 'Not you again! The till is empty!', 'I already called the cops on you!'],
  laugh: ['Is that a joke? You need a real gun for that.', 'Ha! With your fists? Get out of here.'],
};
const ROB_TIME = 5, GUN_ROB_TIME = 6.5, JEWEL_ROB_TIME = 8; // seconds to empty the till
const CLOSED = 150; // seconds a shop you robbed stays closed to you

export class Shops {
  constructor(ctx) {
    Object.assign(this, ctx); // arsenal, people, police, sound, ui, city, rubies
    this.time = 0;
    this.bag = new Bag(FOOD); // what you carry
    this.menu = null; // { U, clerk, list, sel, player, kind }
    this.rob = null; // { U, clerk, gun, t, need, lineT, away }
    this.aimT = 0; // how long you have pointed your gun at a clerk
    this.onDone = this.onSleep = this.onStyle = this.onOpen = this.onClose = this.onPayday = null;
    this.payT = PAYDAY;
    // the businesses you own (by their place in the city's list, checked by name; kept in the browser)
    this.owned = new Set();
    const saved = store(BIZ_KEY);
    if (Array.isArray(saved)) for (const b of saved) {
      const ok = (u) => !!u && u.name === b.name && !this.owned.has(u);
      // (where it stands is the surest way to find it; the older ones only have their place in the list)
      let U = null;
      if (this.city && b) U = b.x !== undefined ? this.city.units.find((u) => ok(u) && Math.hypot(u.cx - b.x, u.cz - b.z) < 4) : this.city.units[b.i];
      // (the town has grown since some were bought, so look for it by its name if it has moved)
      if (this.city && b && !ok(U)) U = this.city.units.find(ok);
      if (U) this.owned.add(U);
    }
  }

  // the person behind the counter of a shop (if they are there and awake)
  clerkOf(U) {
    if (!U || !U.built) return null;
    const staff = U.built.staff;
    for (const n of this.people.active) if (n.unit === U && n.seat && staff.includes(n.seat) && n.state !== 'ko' && n.state !== 'off') return n;
    return null;
  }
  closed(U) {
    return !!U && (U.robbedT > this.time || this.rubies.wasRobbed(U));
  }
  mine(U) {
    return !!U && this.owned.has(U);
  }
  // can you hold up this shop right now (with the gun in your hand)?
  robbable(U, clerk) {
    return !!(U && clerk && !this.rob && !this.closed(U) && !this.mine(U) && !this.arsenal.gun.melee);
  }
  // somebody you can buy from: the person behind a counter (shops, hotels, offices) or at a food truck.
  // Returns what they sell ('guns', 'food', 'style', 'hotel', 'biz') or null.
  seller(n, player) {
    if (!n || n.state !== 'vendor') return null;
    if (n.unit) {
      const U = n.unit;
      if (U !== player.unit || this.clerkOf(U) !== n) return null;
      if (U.kind === 'shop') return U.sub === 'guns' ? 'guns' : U.sub === 'cars' ? 'cars' : U.sub === 'jewels' ? 'jewels' : FOOD[U.sub] ? 'food' : U.sub === 'boutique' || U.sub === 'salon' ? 'style' : BIZ[U.sub] ? 'biz' : null;
      if (U.kind === 'hotel') return 'hotel';
      if (U.kind === 'office') return 'biz';
      return null;
    }
    // a food truck
    return !player.unit && this.city && this.city.vendors && this.city.vendors.includes(n.seat) ? 'food' : null;
  }
  static promptFor(kind, U) {
    if (kind === 'guns') return 'Buy guns 🛒';
    if (kind === 'cars') return 'Buy a sports car 🏎️';
    if (kind === 'jewels') return 'Buy rubies 💎';
    if (kind === 'food') return U && U.sub === 'pharmacy' ? 'Buy medicine 💊' : 'Order food 🍔';
    if (kind === 'style') return U.sub === 'salon' ? 'Get a haircut 💇' : 'Buy clothes 👕';
    if (kind === 'hotel') return 'Reception 🛎️';
    return 'Talk to the owner 💼';
  }

  // ------------------------------------------------------------------ what they sell
  items(U, kind) {
    const list = [];
    const off = this.mine(U) ? 0.5 : 1; // your own shop: half price
    if (kind === 'guns') {
      for (const k of ORDER.filter((k) => PRICES[k]).sort((a, b) => PRICES[a] - PRICES[b]))
        list.push({ id: k, type: 'gun', name: GUNS[k].name, price: Math.round(PRICES[k] * off), icon: this.arsenal.icons[k], key: SLOT[k] });
      list.push({ id: 'armor', type: 'armor', bag: 'armor', ...EXTRAS.armor, price: Math.round(EXTRAS.armor.price * off), emoji: EXTRAS.armor.icon });
      list.push({ id: 'health', type: 'heal', bag: 'medkit', hp: 100, med: true, ...EXTRAS.health, price: Math.round(EXTRAS.health.price * off), emoji: EXTRAS.health.icon });
    } else if (kind === 'jewels') {
      list.push({ id: 'ruby', type: 'ruby', name: 'Ruby', price: RUBY_PRICE, icon: RUBY_ICON, desc: 'be the richest' });
    } else if (kind === 'food') {
      const med = U && U.sub === 'pharmacy';
      for (const [id, name, emoji, price, hp] of FOOD[U ? U.sub : 'truck']) list.push({ id, type: 'heal', bag: `${U ? U.sub : 'truck'}.${id}`, name, emoji, price: Math.max(1, Math.round(price * off)), hp, med, desc: `+${hp} ❤️` });
    } else if (kind === 'style' && U.sub === 'boutique') {
      list.push({ id: 'outfit', type: 'look', name: 'Summer outfit', emoji: '👕', price: 120, desc: 'new clothes' });
      list.push({ id: 'beach', type: 'look', name: 'Beachwear', emoji: '🩳', price: 90, desc: 'for the beach' });
      list.push({ id: 'shades', type: 'look', name: 'Sunglasses', emoji: '🕶️', price: 40 });
      list.push({ id: 'cap', type: 'look', name: 'Cap', emoji: '🧢', price: 30, desc: 'new colour' });
    } else if (kind === 'style') {
      list.push({ id: 'haircut', type: 'look', name: 'New haircut', emoji: '💇', price: 35 });
      list.push({ id: 'dye', type: 'look', name: 'Hair colour', emoji: '🎨', price: 50 });
      list.push({ id: 'nocap', type: 'look', name: 'Lose the hat', emoji: '🙅', price: 0, desc: 'free' });
    } else if (kind === 'hotel') {
      list.push({ id: 'room', type: 'room', name: 'Room for the night', emoji: '🛏️', price: 80, desc: 'sleep & heal' });
    }
    list.push(...this.business(U, off));
    return list;
  }
  // the place itself is for sale too
  business(U, off = 1) {
    const list = [];
    const base = U && (U.kind === 'shop' ? BIZ[U.sub] : BIZ[U.kind]);
    if (base) list.push({ id: 'biz', type: 'biz', name: U.kind === 'shop' ? 'Buy the business' : U.kind === 'hotel' ? 'Buy the hotel' : 'Buy the building', emoji: U.kind === 'shop' ? '🏪' : '🏨', price: base, desc: `earns ${money(base * RATE)}/min` });
    return list;
  }
  // what to show instead of the price (null: it is for sale)
  state(it, P) {
    if (it.type === 'gun') return this.arsenal.has(it.id) ? 'Owned ✓' : null;
    // (what you don't need now goes in your bag)
    if (it.type === 'armor') return P.armor >= 100 && this.bag.full(it.bag) ? 'Bag full' : null;
    if (it.type === 'heal') return P.hp >= 100 && this.bag.full(it.bag) ? 'Bag full' : null;
    if (it.tag) return it.tag;
    if (it.type === 'biz') return this.mine(this.menu && this.menu.U) ? 'Yours ✓' : null;
    if (it.type === 'look' && P.spec) {
      if (it.id === 'shades' && P.spec.sunglasses) return 'Wearing ✓';
      if (it.id === 'nocap' && !P.spec.cap && !P.spec.sunhat) return '–';
    }
    return null;
  }

  // talk to somebody behind a counter: the menu (unless they won't serve you)
  openMenu(U, clerk, player, kind) {
    if (U && this.closed(U)) {
      this.people.say(clerk, pick(SAY.again), 3);
      this.ui.toast(this.rubies.wasRobbed(U) ? 'You robbed this jeweller. They will never sell you a ruby again!' : 'They won\'t sell you anything – you just robbed them! Come back later.', 3);
      this.sound.nope();
      return false;
    }
    const list = kind === 'cars' ? this.dealer.items(U) : this.items(U, kind);
    if (!list.length) return false;
    // start on the cheapest gun you don't have yet (or the first thing you can buy)
    const sel = list.findIndex((it) => !this.state(it, player) && it.type !== 'armor' && it.type !== 'biz');
    this.menu = { U, clerk, list, sel: Math.max(0, sel), player, kind };
    const own = this.mine(U);
    const say = own ? SAY.owner : this.police.stars > 0 ? SAY.nervous : kind === 'guns' ? SAY.helloGuns : kind === 'cars' ? SAY.helloCars : kind === 'jewels' ? SAY.helloJewels : null;
    this.people.say(clerk, say ? pick(say) : this.people.contextLine ? this.people.contextLine(clerk, {}) : pick(SAY.hello), 2.8);
    clerk.lookT = 8;
    clerk.lookAt = player;
    const title = U ? U.name : 'Food truck';
    this.ui.shop({ ...this.menu, title, own }, (i) => this.buy(i), () => this.closeMenu(), (it) => this.state(it, player), this.arsenal.cash);
    this.ui.shopMsg(own ? 'This place is yours – everything is half price! 💼' : kind === 'guns' && this.police.stars > 0 ? 'The clerk looks nervous… but sells.' : kind === 'jewels' ? `You have ${this.rubies.count()}. 💎` : '');
    if (kind === 'cars') this.dealer.open(this.menu);
    this.sound.click(0.6);
    if (this.onOpen) this.onOpen();
    return true;
  }
  // the same menu for a house: at its sign you buy or sell it, by your own bed you sleep and change clothes
  openHome(H, player) {
    const inside = !!player.unit, list = this.homes.items(H, inside);
    this.menu = { home: H, U: inside ? H.U : null, inside, list, sel: 0, player, kind: 'home' };
    this.ui.shop({ ...this.menu, title: H.mine ? 'Your home' : 'House for sale', own: H.mine }, (i) => this.buy(i), () => this.closeMenu(), (it) => it.tag || null, this.arsenal.cash);
    this.ui.shopMsg(H.mine ? (inside ? 'Home sweet home! 🏡' : 'You own this house. Go in and make yourself at home!') : 'Sleep and change clothes for free, whenever you like.');
    this.sound.click(0.6);
    if (this.onOpen) this.onOpen();
  }
  useHome(it) {
    const M = this.menu, H = M.home, no = (msg) => {
      this.ui.shopMsg(msg, 'warn');
      this.sound.nope();
    };
    if (it.type === 'house') {
      if (!this.arsenal.spend(it.price)) return no(`Not enough cash! The house costs ${money(it.price)} – you need ${money(it.price - this.arsenal.cash)} more. 💵`);
      this.homes.buy(H);
      this.arsenal.save();
      this.sound.cash();
      this.closeMenu();
      this.ui.toast('The house is yours! 🏡 Go in – by the bed you can sleep and change clothes.', 5);
    } else if (it.type === 'sell') {
      // (ask once more: it is easy to tap by mistake)
      if (!M.sure) {
        M.sure = true;
        this.ui.shopMsg(`Really sell your house for ${money(this.homes.value(H))}? Choose it once more to sell.`, 'warn');
        return;
      }
      const n = this.homes.sell(H);
      this.arsenal.addCash(n);
      this.arsenal.save();
      this.sound.cash();
      this.closeMenu();
      this.ui.toast(`You sold the house for ${money(n)}. 💵`, 3.5);
    } else if (it.type === 'sleep') {
      if (this.police.stars > 0) return no('You can\'t sleep with the police after you! Lose them first. ⭐');
      this.closeMenu();
      if (this.onSleep) this.onSleep();
    } else if (it.type === 'look') {
      if (it.id === 'nocap' && !M.player.spec.cap && !M.player.spec.sunhat) return no('Nothing to take off.');
      if (this.onStyle) this.onStyle(it.id);
      this.sound.click(0.6);
      this.ui.shopMsg('Looking good! 😎', 'ok');
    }
  }
  // your bag: things for the mission, your guns, and what you have bought or grabbed (a tap uses it)
  bagItems() {
    const A = this.arsenal, list = [];
    for (const t of this.story ? this.story.carrying() : []) list.push({ type: 'story', ...t });
    for (const k of ORDER) if (k !== 'fists' && A.has(k)) list.push({ id: k, type: 'gun', name: GUNS[k].name, icon: A.icons[k] });
    if (this.rubies.n) list.push({ id: 'ruby', type: 'ruby', name: 'Ruby', icon: RUBY_ICON, desc: `worth ${money(RUBY_PRICE)}` });
    for (const t of this.bag.list()) list.push({ type: 'thing', ...t, desc: t.hp ? `+${t.hp} ❤️` : t.armor ? 'put it on' : t.wear ? 'wear them' : 'souvenir' });
    if (!list.length) list.push({ type: 'none', name: 'Empty', emoji: '🎒' });
    return list;
  }
  openBag(player, sel = 0) {
    const list = this.bagItems();
    this.menu = { bag: true, U: null, list, sel: Math.min(sel, list.length - 1), player, kind: 'bag' };
    const label = (it) => (it.type === 'gun' ? (this.arsenal.cur === it.id ? 'In hand ✓' : `Key ${SLOT[it.id]}`) : it.type === 'thing' ? `× ${this.bag.count(it.id)}` : it.type === 'ruby' ? `× ${this.rubies.n.toLocaleString('en-US')}` : it.type === 'story' ? 'Mission' : '–');
    this.ui.shop({ ...this.menu, title: 'Your bag 🎒' }, (i) => this.buy(i), () => this.closeMenu(), label, this.arsenal.cash);
    if (this.onOpen) this.onOpen();
  }
  useBag(it) {
    const P = this.menu.player, sel = this.menu.sel;
    const no = (msg) => {
      this.ui.shopMsg(msg, 'warn');
      this.sound.nope();
    };
    let msg;
    if (it.type === 'none') return no('Buy or grab something in the shops and it ends up here.');
    if (it.type === 'ruby') return no('Beautiful! The one with the most rubies is Rikaste mannen on the start page. 💎');
    if (it.type === 'story') return no(`You need this for the mission: it is ${it.desc}.`);
    if (it.type === 'gun') {
      this.arsenal.select(it.id);
      msg = `${it.name} in your hand!`;
    } else if (it.hp) {
      if (P.hp >= 100) return no('You\'re as healthy as can be! Save it for later. 💪');
      this.bag.take(it.id);
      P.hp = Math.min(100, P.hp + it.hp);
      msg = `${it.name} ${it.emoji} – ${it.med ? 'you feel better' : 'yum'}! +${it.hp} health`;
      if (!it.med && this.sound.eat) this.sound.eat();
      else this.sound.pickup();
    } else if (it.armor) {
      if (P.armor >= 100) return no('Your armor is fine.');
      this.bag.take(it.id);
      P.armor = 100;
      msg = 'Body armor on! 🛡️';
      this.sound.pickup();
    } else if (it.wear) {
      if (P.spec && P.spec.sunglasses) return no('You\'re already wearing sunglasses. 😎');
      this.bag.take(it.id);
      if (this.onStyle) this.onStyle(it.wear);
      msg = 'Looking good! 😎';
      this.sound.click(0.6);
    } else return no(`${it.emoji} Just a souvenir. Nice, though!`);
    this.openBag(P, sel);
    this.ui.shopMsg(msg, 'ok');
  }
  closeMenu() {
    if (!this.menu) return;
    this.menu = null;
    this.ui.shop(null);
    if (this.onClose) this.onClose();
  }
  buy(i) {
    const M = this.menu;
    if (!M) return;
    M.sel = i;
    const it = M.list[i], P = M.player;
    this.ui.shopSel(i);
    if (M.home) return this.useHome(it);
    if (M.bag) return this.useBag(it);
    if (it.type.startsWith('car')) return this.dealer.use(it);
    const st = this.state(it, P);
    if (st) {
      const msg = it.type === 'gun' ? `You already have a ${it.name}.` : it.type === 'armor' || it.type === 'heal' ? 'You can\'t carry any more of those. 🎒' : it.type === 'biz' ? 'You already own this place, boss.' : it.id === 'shades' ? 'You\'re already wearing sunglasses. 😎' : 'Nothing to take off.';
      this.ui.shopMsg(msg, 'warn');
      this.sound.nope();
      return;
    }
    if (it.type === 'room' && this.police.stars > 0) {
      this.people.say(M.clerk, 'Not with the police after you! Lose them first.', 3);
      this.ui.shopMsg('Lose the cops first – then you can get a room. ⭐', 'warn');
      this.sound.nope();
      return;
    }
    if (!this.arsenal.spend(it.price)) {
      this.people.say(M.clerk, pick(SAY.broke), 2.6);
      this.ui.shopMsg(`Not enough cash! The ${it.name.toLowerCase()} costs ${money(it.price)} – you need ${money(it.price - this.arsenal.cash)} more. 💵`, 'warn');
      this.sound.nope();
      return;
    }
    let msg, say = SAY.bought;
    if (it.type === 'gun') {
      this.arsenal.give(it.id);
      msg = `You bought a ${it.name}! It's in your hand (${it.key}). ${it.id === 'bat' ? '⚾' : '🔫'}`;
    } else if (it.type === 'ruby') {
      this.rubies.add();
      msg = `You bought a ruby! 💎 You have ${this.rubies.count()}.`;
    } else if ((it.type === 'armor' && P.armor >= 100) || (it.type === 'heal' && P.hp >= 100)) {
      this.bag.add(it.bag);
      msg = `${it.name} ${it.emoji} – in your bag for later (${this.bag.count(it.bag)}) 🎒`;
    } else if (it.type === 'armor') {
      P.armor = 100;
      msg = 'Body armor on! 🛡️';
    } else if (it.type === 'heal') {
      P.hp = Math.min(100, P.hp + it.hp);
      msg = it.med ? `${it.name} ${it.emoji} – you feel better! +${it.hp} health` : `${it.name} ${it.emoji} – yum! +${it.hp} health`;
      if (!it.med) {
        say = SAY.eat;
        if (this.sound.eat) this.sound.eat();
      }
    } else if (it.type === 'look') {
      if (this.onStyle) this.onStyle(it.id);
      msg = it.id === 'nocap' ? 'Hat off! 🙂' : `${it.name} ${it.emoji} – looking good!`;
      say = SAY.style;
    } else if (it.type === 'room') {
      msg = 'Sweet dreams… 😴';
      this.closeMenu();
      if (this.onSleep) this.onSleep();
    } else if (it.type === 'biz') {
      this.owned.add(M.U);
      this.saveBiz();
      msg = `You own ${M.U.name} now! It earns you ${money(it.price * RATE)} every minute. 💼`;
      say = SAY.sold;
      // your own shop: everything is half price from now on
      const keep = M.sel;
      M.list = M.kind === 'cars' ? this.dealer.items(M.U) : this.items(M.U, M.kind);
      this.ui.shop({ ...M, title: M.U.name, own: true }, (k) => this.buy(k), () => this.closeMenu(), (x) => this.state(x, P), this.arsenal.cash);
      M.sel = keep;
      this.ui.shopSel(keep);
    }
    this.arsenal.save();
    this.sound.cash();
    this.people.say(M.clerk, pick(say), 2.4);
    this.ui.toast(msg, 2.6);
    if (this.menu) {
      this.ui.shopMsg(msg, 'ok');
      this.ui.shopRefresh(this.arsenal.cash);
    }
  }
  // keys while the menu is open (touch and mouse use the buttons)
  menuKeys(input) {
    const M = this.menu, n = M.list.length, cols = this.ui.shopCols || 4;
    if (input.hit('KeyW', 'ArrowUp')) M.sel = (M.sel - cols + n * cols) % n;
    if (input.hit('KeyS', 'ArrowDown')) M.sel = (M.sel + cols) % n;
    if (input.hit('KeyA', 'ArrowLeft')) M.sel = (M.sel + n - 1) % n;
    if (input.hit('KeyD', 'ArrowRight')) M.sel = (M.sel + 1) % n;
    this.ui.shopSel(M.sel);
    if (input.hit('KeyE', 'Enter', 'Space')) return this.buy(M.sel);
    if (input.hit('KeyQ', 'Backspace', 'Escape', 'btn:weap') || (M.bag && input.hit('KeyI', 'Tab'))) this.closeMenu();
  }

  // ------------------------------------------------------------------ the businesses you own
  saveBiz() {
    const units = this.city.units;
    store(BIZ_KEY, [...this.owned].map((U) => ({ i: units.indexOf(U), name: U.name, ...(U.cx === undefined ? {} : { x: +U.cx.toFixed(1), z: +U.cz.toFixed(1) }) })));
  }
  income() {
    let n = 0;
    for (const U of this.owned) n += (U.kind === 'shop' ? BIZ[U.sub] : BIZ[U.kind]) * RATE;
    return Math.round(n);
  }
  // where they are (for the map)
  marks() {
    const out = [];
    for (const U of this.owned) {
      if (!U.F || !U.door) continue;
      const p = U.F.p(U.door.dc, -2);
      out.push({ x: p[0], z: p[1], icon: '💼', local: true });
    }
    return out;
  }

  // ------------------------------------------------------------------ robbing
  startRobbery(U, clerk, player) {
    if (this.rob) return;
    if (this.mine(U)) {
      this.people.say(clerk, 'Boss?! You can\'t rob your own shop!', 3);
      return;
    }
    if (this.closed(U)) {
      this.people.say(clerk, pick(SAY.again), 3);
      this.ui.toast(this.rubies.wasRobbed(U) ? 'You can only rob a jeweller once.' : 'This till is empty. Come back later.', 2.2);
      return;
    }
    if (this.arsenal.gun.melee) {
      this.people.say(clerk, pick(SAY.laugh), 3);
      return;
    }
    this.closeMenu();
    const gun = U.sub === 'guns', jewels = U.sub === 'jewels';
    this.rob = { U, clerk, gun, jewels, t: 0, need: gun ? GUN_ROB_TIME : jewels ? JEWEL_ROB_TIME : ROB_TIME, lineT: 2.2, away: 0 };
    clerk.state = 'handsup';
    clerk.t = 999;
    clerk.scared = true;
    clerk.lookT = 0;
    this.people.say(clerk, pick(SAY.start), 2.4);
    // everybody else in the shop ducks
    this.people.panic(clerk.x, clerk.z, 14, U);
    this.police.crime(gun ? 'gunrobbery' : jewels ? 'jewelrobbery' : 'robbery', player.x, player.z);
    this.sound.bell(7);
    this.ui.toast('Keep your gun on them while they empty the till!', 3);
  }
  stepRobbery(dt, player) {
    const R = this.rob;
    const c = R.clerk;
    if (!c.active || c.state === 'ko' || c.unit !== R.U) return this.endRobbery(false, 'Nobody left to open the till.');
    if (player.unit !== R.U || player.dead) return this.endRobbery(false, player.dead ? null : 'You ran off without the money!');
    if (c.state !== 'handsup') {
      // shot at or knocked over: back up again with the hands (they are not going anywhere)
      if (c.state === 'cower' || c.state === 'vendor') {
        c.state = 'handsup';
        c.t = 999;
      }
    }
    const d = Math.hypot(player.x - c.x, player.z - c.z);
    const armed = !this.arsenal.gun.melee && !player.seat;
    const ok = armed && d < 7.5 && c.state === 'handsup';
    if (ok) {
      R.t += dt;
      R.away = 0;
    } else R.away += dt;
    // too long without a gun on them: they hit the floor and the money stays where it is
    if (R.away > 6) return this.endRobbery(false, 'You let them go. The till stays shut.');
    R.lineT -= dt;
    if (R.lineT <= 0) {
      R.lineT = 2.2 + Math.random();
      this.people.say(c, pick(ok ? SAY.during : SAY.start), 2);
    }
    this.ui.robbery(R.t / R.need, ok ? (R.gun ? 'Emptying the till… 💵🔫' : R.jewels ? 'Emptying the glass case… 💎' : 'Emptying the till… 💵') : armed ? 'Get closer!' : 'Point a gun at them!');
    if (R.t >= R.need) this.endRobbery(true);
  }
  endRobbery(win, msg) {
    const R = this.rob;
    this.rob = null;
    this.ui.robbery(0);
    const c = R.clerk;
    if (c.active && c.state === 'handsup') c.t = win ? 2.5 : 0.3;
    if (!win) {
      if (msg) this.ui.toast(msg, 2.6);
      return;
    }
    R.U.robbedT = this.time + CLOSED;
    const cash = 10 * Math.round(R.gun ? 55 + Math.random() * 55 : 14 + Math.random() * 26);
    this.arsenal.addCash(cash);
    let got = null;
    if (R.jewels) this.rubies.rob(R.U); // (once and for all)
    if (R.gun) {
      // and a gun from behind the counter (one you don't have yet)
      const left = ORDER.filter((k) => PRICES[k] && !this.arsenal.has(k));
      if (left.length) {
        got = pick(left);
        this.arsenal.give(got);
      }
    }
    this.arsenal.save();
    this.people.say(c, pick(SAY.done), 2.4);
    this.sound.cash();
    this.ui.toast(R.jewels ? `You got a ruby and $${cash}! 💎 You have ${this.rubies.count()}.` : got ? `You got $${cash} and a ${GUNS[got].name}! (${SLOT[got]}) 💵🔫` : `You got $${cash}! 💵`, 3.4);
    if (this.onDone) this.onDone(R.U, cash, got);
  }

  // every frame: the robbery, paydays, and holding a gun on a clerk long enough starts one
  update(dt, { player, live, aiming, aimTarget }) {
    this.time += dt;
    const M = this.menu;
    if (M && M.bag) {
      if (!live) this.closeMenu();
    } else if (M && M.home) {
      if (!live || player.unit !== M.U || (!M.inside && Math.hypot(M.home.x - player.x, M.home.z - player.z) > 4) || M.home.U.gone) this.closeMenu();
    } else if (M && (!live || (M.U ? player.unit !== M.U : !!player.unit) || !M.clerk.active || M.clerk.state === 'ko' || M.clerk.state === 'handsup' || Math.hypot(M.clerk.x - player.x, M.clerk.z - player.z) > 5)) this.closeMenu();
    // payday: your businesses pay you every minute you play
    if (live && this.owned.size) {
      this.payT -= dt;
      if (this.payT <= 0) {
        this.payT = PAYDAY;
        const n = this.income();
        this.arsenal.addCash(n);
        this.arsenal.save();
        if (this.onPayday) this.onPayday(n, this.owned.size);
      }
    }
    if (this.rob) {
      if (live) this.stepRobbery(dt, player);
      return;
    }
    const n = aimTarget;
    const U = player.unit;
    if (live && aiming && n && U && U.kind === 'shop' && n.unit === U && !this.arsenal.gun.melee && this.clerkOf(U) === n && !this.closed(U) && !this.mine(U)) {
      this.aimT += dt;
      if (this.aimT > 0.45) {
        this.aimT = 0;
        this.startRobbery(U, n, player);
      }
    } else this.aimT = Math.max(0, this.aimT - dt * 2);
  }
  // the jewellers (for the map)
  static jewellers(city) {
    return city.units.filter((U) => U.kind === 'shop' && U.sub === 'jewels');
  }
  // the gun shops (for the map)
  static gunShops(city) {
    return city.units.filter((U) => U.kind === 'shop' && U.sub === 'guns');
  }
}
