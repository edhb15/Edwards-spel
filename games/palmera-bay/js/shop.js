// Shopping and robbing. In a gun shop you can buy guns, body armor and first aid with your cash – the
// legal way (they don't sell to anybody the police are after). Or pull a gun on the person behind the
// counter: their hands go up, the alarm bell rings, the police are called, and if you keep your gun on
// them until the till is empty you get the money (and in a gun shop a gun as well). Any shop with
// somebody behind the counter can be held up like that. A shop you robbed stays closed to you for a while.
import { GUNS, PRICES, ORDER, SLOT } from './guns.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const EXTRAS = {
  armor: { name: 'Body armor', price: 250, icon: '🛡️' },
  health: { name: 'First aid kit', price: 60, icon: '❤️' },
};
const SAY = {
  hello: ['Welcome to the gun shop! Take a look.', 'What can I get you?', 'Cash only, friend.'],
  bought: ['Pleasure doing business!', 'Good choice!', 'Enjoy! Safely, please.', 'Come back soon!'],
  broke: ['You can\'t afford that, pal.', 'Come back with more cash.', 'Nice try. That costs more.'],
  wanted: ['I don\'t sell to people the cops are after!', 'Not while the police are looking for you!', 'Get out, I don\'t want any trouble!'],
  start: ['Okay, okay! Don\'t shoot!', 'Please! Take the money!', 'Whoa, whoa! Easy with that thing!', 'Don\'t hurt me!'],
  during: ['Here, take it all!', 'I\'m hurrying, I\'m hurrying!', 'Please don\'t shoot!', 'It\'s all yours!', 'My hands are shaking!'],
  done: ['That\'s everything, I swear!', 'Just go! Please!', 'Take it and leave!'],
  again: ['YOU again?! Get out of my shop!', 'Not you again! The till is empty!', 'I already called the cops on you!'],
  laugh: ['Is that a joke? You need a real gun for that.', 'Ha! With your fists? Get out of here.'],
};
const ROB_TIME = 5, GUN_ROB_TIME = 6.5; // seconds to empty the till
const CLOSED = 150; // seconds a shop you robbed stays closed to you

export class Shops {
  constructor(ctx) {
    Object.assign(this, ctx); // arsenal, people, police, sound, ui
    this.time = 0;
    this.menu = null; // { U, clerk, list, sel }
    this.rob = null; // { U, clerk, gun, t, need, lineT, away }
    this.aimT = 0; // how long you have pointed your gun at a clerk
    this.onDone = null;
  }

  // the person behind the counter of a shop (if they are there and awake)
  clerkOf(U) {
    if (!U || !U.built) return null;
    const staff = U.built.staff;
    for (const n of this.people.active) if (n.unit === U && n.seat && staff.includes(n.seat) && n.state !== 'ko' && n.state !== 'off') return n;
    return null;
  }
  closed(U) {
    return U && U.robbedT > this.time;
  }
  // can you hold up this shop right now (with the gun in your hand)?
  robbable(U, clerk) {
    return !!(U && clerk && !this.rob && !this.closed(U) && !this.arsenal.gun.melee);
  }

  // ------------------------------------------------------------------ buying
  items() {
    const list = ORDER.filter((k) => PRICES[k]).sort((a, b) => PRICES[a] - PRICES[b]).map((k) => ({ id: k, name: GUNS[k].name, price: PRICES[k], icon: this.arsenal.icons[k], key: SLOT[k] }));
    for (const id in EXTRAS) list.push({ id, ...EXTRAS[id], emoji: EXTRAS[id].icon });
    return list;
  }
  owned(it, player) {
    if (EXTRAS[it.id]) return it.id === 'armor' ? player.armor >= 100 : player.hp >= 100;
    return this.arsenal.has(it.id);
  }
  // talk to the clerk of a gun shop: the menu (unless they won't serve you)
  openMenu(U, clerk, player) {
    if (this.closed(U)) {
      this.people.say(clerk, pick(SAY.again), 3);
      this.sound.nope();
      return false;
    }
    if (this.police.stars > 0) {
      this.people.say(clerk, pick(SAY.wanted), 3.2);
      this.ui.toast('Lose the cops first – then you can shop here. ⭐', 3);
      this.sound.nope();
      return false;
    }
    const list = this.items();
    // start on the cheapest gun you don't have yet
    let sel = list.findIndex((it) => !this.owned(it, player) && !EXTRAS[it.id]);
    this.menu = { U, clerk, list, sel: Math.max(0, sel), player };
    this.people.say(clerk, pick(SAY.hello), 2.6);
    clerk.lookT = 6;
    clerk.lookAt = player;
    this.ui.shop(this.menu, (i) => this.buy(i), () => this.closeMenu(), (it) => this.owned(it, player), this.arsenal.cash);
    this.sound.click(0.6);
    return true;
  }
  closeMenu() {
    if (!this.menu) return;
    this.menu = null;
    this.ui.shop(null);
  }
  buy(i) {
    const M = this.menu;
    if (!M) return;
    M.sel = i;
    const it = M.list[i], P = M.player;
    this.ui.shopSel(i);
    if (this.owned(it, P)) {
      this.ui.toast(EXTRAS[it.id] ? (it.id === 'armor' ? 'Your armor is fine.' : 'You are fit as a fiddle.') : `You already have a ${it.name}.`, 1.8);
      this.sound.nope();
      return;
    }
    if (!this.arsenal.spend(it.price)) {
      this.people.say(M.clerk, pick(SAY.broke), 2.6);
      this.ui.toast(`Not enough cash – the ${it.name} costs $${it.price.toLocaleString('en-US')}. 💵`, 2.4);
      this.sound.nope();
      return;
    }
    if (it.id === 'armor') P.armor = 100;
    else if (it.id === 'health') P.hp = 100;
    else this.arsenal.give(it.id);
    this.arsenal.save();
    this.sound.cash();
    this.people.say(M.clerk, pick(SAY.bought), 2.4);
    this.ui.toast(EXTRAS[it.id] ? `${it.name} ${it.icon}` : `You bought a ${it.name}! (${it.key}) ${it.id === 'bat' ? '⚾' : '🔫'}`, 2.2);
    this.ui.shopRefresh(this.arsenal.cash);
  }
  // keys while the menu is open (touch and mouse use the buttons)
  menuKeys(input) {
    const M = this.menu, n = M.list.length;
    if (input.hit('KeyW', 'ArrowUp')) M.sel = (M.sel + n - 1) % n;
    if (input.hit('KeyS', 'ArrowDown')) M.sel = (M.sel + 1) % n;
    this.ui.shopSel(M.sel);
    if (input.hit('KeyE', 'Enter', 'Space')) return this.buy(M.sel);
    if (input.hit('KeyQ', 'Backspace', 'btn:weap')) this.closeMenu();
  }

  // ------------------------------------------------------------------ robbing
  startRobbery(U, clerk, player) {
    if (this.rob) return;
    if (this.closed(U)) {
      this.people.say(clerk, pick(SAY.again), 3);
      this.ui.toast('This till is empty. Come back later.', 2.2);
      return;
    }
    if (this.arsenal.gun.melee) {
      this.people.say(clerk, pick(SAY.laugh), 3);
      return;
    }
    this.closeMenu();
    const gun = U.sub === 'guns';
    this.rob = { U, clerk, gun, t: 0, need: gun ? GUN_ROB_TIME : ROB_TIME, lineT: 2.2, away: 0 };
    clerk.state = 'handsup';
    clerk.t = 999;
    clerk.scared = true;
    clerk.lookT = 0;
    this.people.say(clerk, pick(SAY.start), 2.4);
    // everybody else in the shop ducks
    this.people.panic(clerk.x, clerk.z, 14, U);
    this.police.crime(gun ? 'gunrobbery' : 'robbery', player.x, player.z);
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
    this.ui.robbery(R.t / R.need, ok ? (R.gun ? 'Emptying the till… 💵🔫' : 'Emptying the till… 💵') : armed ? 'Get closer!' : 'Point a gun at them!');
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
    this.ui.toast(got ? `You got $${cash} and a ${GUNS[got].name}! (${SLOT[got]}) 💵🔫` : `You got $${cash}! 💵`, 3.4);
    if (this.onDone) this.onDone(R.U, cash, got);
  }

  // every frame: the robbery, and holding a gun on a clerk long enough starts one
  update(dt, { player, live, aiming, aimTarget }) {
    this.time += dt;
    if (this.menu && (!live || player.unit !== this.menu.U || !this.menu.clerk.active || this.menu.clerk.state === 'ko')) this.closeMenu();
    if (this.rob) {
      if (live) this.stepRobbery(dt, player);
      return;
    }
    const n = aimTarget;
    const U = player.unit;
    if (live && aiming && n && U && U.kind === 'shop' && n.unit === U && !this.arsenal.gun.melee && this.clerkOf(U) === n && !this.closed(U)) {
      this.aimT += dt;
      if (this.aimT > 0.45) {
        this.aimT = 0;
        this.startRobbery(U, n, player);
      }
    } else this.aimT = Math.max(0, this.aimT - dt * 2);
  }
  // the gun shops (for the map)
  static gunShops(city) {
    return city.units.filter((U) => U.kind === 'shop' && U.sub === 'guns');
  }
}
