// Your bag: what you carry besides your guns and your cash. Food, medicine and armor you buy while you
// don't need them end up here, and so does whatever you grab in the shops. Kept in the browser.
// (The menu that shows it is in shop.js, the guns are in weapons.js.)
import { store } from './util.js';

const KEY = 'palmera:bag';
export const MAX = 9; // of each thing
// what you can grab in each kind of shop: [what, emoji, health if you eat or use it]
export const LOOT = {
  cafe: ['a blueberry muffin', '🧁', 15], grocery: ['a mango', '🥭', 10], boutique: ['a pair of sunglasses', '🕶️'], bakery: ['a cinnamon roll', '🥐', 20],
  pizza: ['a slice of pizza', '🍕', 25], gelato: ['a gelato', '🍨', 15], books: ['a comic book', '📘'], flowers: ['a sunflower', '🌻'],
  arcade: ['a teddy bear', '🧸'], surf: ['some board wax', '🏄'], toys: ['a bouncy ball', '⚽'], pharmacy: ['a bottle of sunscreen', '🧴'],
  diner: ['a milkshake', '🥤', 20], juice: ['a smoothie', '🥤', 25], electronics: ['some headphones', '🎧'], cars: ['a toy car', '🏎️'], salon: ['a hairbrush', '💇'],
  guns: ['a box of bullets', '📦'], jewels: ['a silver ring', '💍'],
};
const title = (s) => s.replace(/^(a pair of|a bottle of|a box of|a slice of|an?|some) /, '').replace(/^./, (c) => c.toUpperCase());

export class Bag {
  // food: what the shops sell (shop.js), by kind of shop
  constructor(food) {
    this.kinds = {
      medkit: { name: 'First aid kit', emoji: '❤️', hp: 100, med: true },
      armor: { name: 'Body armor', emoji: '🛡️', armor: true },
    };
    for (const sub in food) for (const [id, name, emoji, , hp] of food[sub]) this.kinds[sub + '.' + id] = { name, emoji, hp, med: sub === 'pharmacy' };
    for (const sub in LOOT) {
      const [what, emoji, hp] = LOOT[sub];
      this.kinds['loot.' + sub] = { name: title(what), emoji, hp, wear: sub === 'boutique' ? 'shades' : null };
    }
    this.n = {};
    const saved = store(KEY);
    if (saved && typeof saved === 'object')
      for (const k in this.kinds) {
        const n = Math.floor(saved[k]);
        if (n > 0) this.n[k] = Math.min(MAX, n);
      }
  }
  count(k) {
    return this.n[k] || 0;
  }
  full(k) {
    return this.count(k) >= MAX;
  }
  add(k) {
    if (!this.kinds[k] || this.full(k)) return false;
    this.n[k] = this.count(k) + 1;
    store(KEY, this.n);
    return true;
  }
  take(k) {
    if (!this.count(k)) return false;
    if (--this.n[k] <= 0) delete this.n[k];
    store(KEY, this.n);
    return true;
  }
  // everything in it: what helps you first, then the rest
  list() {
    const rank = (t) => (t.med ? 0 : t.armor ? 1 : t.hp ? 2 : 3);
    return Object.keys(this.kinds).filter((k) => this.count(k)).map((k) => ({ id: k, ...this.kinds[k] })).sort((a, b) => rank(a) - rank(b));
  }
}
