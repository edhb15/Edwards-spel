// Things that are remembered between games on this device: achievements, the piggy bank, bought people
// and outfits, golden crayons found, personal best and lifetime numbers.
const KEY = 'skramma-lararen:progress';
export const START_BANK = 1000; // a welcome gift in the piggy bank, so you can buy something right away

const defaults = () => ({
  stats: { games: 0, wins: 0, scares: 0, pranks: 0, knocks: 0, caught: 0, missions: 0, lockerScares: 0, bestScore: null, fastestWin: null, banked: 0, matches: 0, footballWins: 0, basketWins: 0 },
  crayons: {},
  achievements: {},
  outfit: 'standard',
  person: 'ny',
  bank: START_BANK,
  ownedPeople: {},
  ownedOutfits: {},
});

let data = load();
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && d.stats) return Object.assign(defaults(), d, { stats: Object.assign(defaults().stats, d.stats) });
  } catch (e) {}
  return defaults();
}
export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {}
}
export function progress() {
  return data;
}

// ------------------------------------------------------------------ the piggy bank (🐷)
// Everything you earn in a round (+2 every second, missions, crayons, combos) goes into the piggy bank
// when the round ends – double if you win. The money in the piggy bank buys people and clothes in the shop.
export function bank() {
  return data.bank;
}
export function addBank(n) {
  data.bank = Math.max(0, Math.round(data.bank + n));
  save();
  return data.bank;
}

// ------------------------------------------------------------------ people you can play as
// look: body, hair and their own clothes. perk: a small special ability.
// (The looks are made up – change colours, hair and glasses here.)
export const PEOPLE = [
  { id: 'ny', name: 'Nya eleven', price: 0, perk: null, look: {} },
  {
    id: 'maxi', name: 'Maxi', price: 2500, perk: { text: 'Springer 8 % snabbare', run: 1.08 },
    look: { height: 1.42, hair: '#d9a441', hairStyle: 'curly', cap: '', top: '#c0392b', sleeve: '#c0392b', bottom: '#2d3436', shoes: '#ffffff', backpack: '#2c3e50', eye: '#3b7a57' },
  },
  {
    id: 'isak', name: 'Isak', price: 2500, perk: { text: 'Smyger 25 % snabbare – och är ändå tyst', sneak: 1.25 },
    look: { height: 1.5, hair: '#3b2414', hairStyle: 'side', glasses: '#1d1d1d', cap: '', top: '#16a085', sleeve: '#16a085', bottom: '#34495e', shoes: '#2d3436', backpack: '#e67e22', eye: '#5d4037' },
  },
  {
    id: 'henry', name: 'Henry', price: 2500, perk: { text: 'Dubbel hoppbonus när du skrämmer mitt i ett hopp', jump: 2 },
    look: { height: 1.47, hair: '#b0552a', hairStyle: 'short', cap: '#1f3a5f', capBack: false, top: '#2e86de', sleeve: '#2e86de', bottom: '#7f8c8d', shoes: '#ecf0f1', backpack: '#c0392b', eye: '#4a7fb5' },
  },
  {
    id: 'valter', name: 'Valter', price: 2500, perk: { text: 'Skrämslar ger 25 % mer poäng', scare: 1.25 },
    // blue coat and blue trousers, almost no hair, big thick glasses, two big front teeth and braces
    look: { height: 1.52, hair: '#c9a27a', hairStyle: 'buzz', glasses: '#1a1a1a', glassesBig: true, teeth: true, braces: true, cap: '', top: '#2f62b3', sleeve: '#2f62b3', coat: '#2f62b3', bottom: '#2f62b3', shoes: '#2d3436', backpack: '#1f2d4d', eye: '#4a7fb5' },
  },
  {
    id: 'august', name: 'August', price: 2500, perk: { text: 'Personalen märker dig 15 % senare', seen: 0.85 },
    look: { height: 1.44, hair: '#1b1b1b', hairStyle: 'long', cap: '', hat: 'beanie', hatColor: '#2c3e50', top: '#f39c12', sleeve: '#f39c12', bottom: '#1e272e', shoes: '#2d3436', backpack: '#3498db', eye: '#5d4037' },
  },
  {
    id: 'edward', name: 'Edward', price: 2500, perk: { text: 'Kombotiden är 20 sekunder i stället för 15', combo: 20 },
    look: { height: 1.48, hair: '#6b4423', hairStyle: 'side', cap: '#e74c3c', capBack: true, top: '#2d3436', sleeve: '#2d3436', stripes: '#ffffff', bottom: '#0984e3', shoes: '#ffffff', backpack: '#e74c3c', eye: '#4a7fb5' },
  },
];

// ------------------------------------------------------------------ outfits
// look: changes to the clothes. price: in the piggy bank. unlock: an achievement that also gives it for free.
export const OUTFITS = [
  { id: 'standard', name: 'Egna kläder', look: {}, price: 0, unlock: null },
  { id: 'gron', name: 'Grön hoodie', look: { top: '#2ecc71', sleeve: '#2ecc71', cap: '#145a32', backpack: '#f39c12' }, price: 400, unlock: 'first-boo' },
  { id: 'pyjamas', name: 'Pyjamas', look: { top: '#a9d6f5', sleeve: '#a9d6f5', bottom: '#a9d6f5', stripes: '#ffffff', shoes: '#f7c6d9', cap: '', hat: 'nightcap', hatColor: '#5dade2', backpack: '' }, price: 500, unlock: null },
  { id: 'sverige', name: 'Sverigetröjan', look: { top: '#005293', sleeve: '#fecb00', bottom: '#005293', cap: '#fecb00', capBack: true, backpack: '#fecb00', shoes: '#ffffff' }, price: 600, unlock: null },
  { id: 'vinter', name: 'Vinterjacka', look: { top: '#1abc9c', sleeve: '#1abc9c', bottom: '#2c3e50', cap: '', hat: 'beanie', hatColor: '#e74c3c', backpack: '#e74c3c', shoes: '#4e342e' }, price: 700, unlock: null },
  { id: 'kamo', name: 'Kamouflage', look: { top: '#556b2f', sleeve: '#6b8e23', bottom: '#4b5320', cap: '#3d4a1f', backpack: '#2f3a1a', shoes: '#3e2723' }, price: 800, unlock: null },
  { id: 'clown', name: 'Busfrö', look: { top: '#f1c40f', sleeve: '#3498db', bottom: '#e74c3c', cap: '#2ecc71', backpack: '#9b59b6' }, price: 800, unlock: 'pranks-3' },
  { id: 'kock', name: 'Kocken', look: { top: '#ffffff', sleeve: '#ffffff', bottom: '#2d3436', shoes: '#2d3436', cap: '', hat: 'chef', backpack: '' }, price: 900, unlock: null },
  { id: 'brand', name: 'Brandman', look: { top: '#b71c1c', sleeve: '#b71c1c', stripes: '#f1c40f', bottom: '#263238', shoes: '#111111', cap: '', hat: 'helmet', hatColor: '#f1c40f', backpack: '#78909c' }, price: 1000, unlock: null },
  { id: 'guldkeps', name: 'Guldkeps', look: { cap: '#d4ac0d', top: '#1f3a93', sleeve: '#1f3a93' }, price: 1000, unlock: 'win' },
  { id: 'pirat', name: 'Piraten', look: { top: '#f5f5f5', sleeve: '#f5f5f5', stripes: '#c0392b', bottom: '#3e2723', shoes: '#212121', cap: '', hat: 'bandana', hatColor: '#c0392b', backpack: '#6d4c41' }, price: 1000, unlock: null },
  { id: 'neon', name: 'Neon', look: { top: '#39ff14', sleeve: '#ff2fd2', bottom: '#2a2a72', cap: '#00e5ff', backpack: '#ff2fd2' }, price: 1200, unlock: 'combo-4' },
  { id: 'lava', name: 'Lava', look: { top: '#ff4500', sleeve: '#1a1a1a', bottom: '#1a1a1a', cap: '#ff8c00', backpack: '#ff4500', shoes: '#ff4500' }, price: 1200, unlock: null },
  { id: 'is', name: 'Is', look: { top: '#d6f3ff', sleeve: '#9fdcff', bottom: '#5dade2', cap: '#ffffff', backpack: '#aee9ff', shoes: '#ffffff' }, price: 1200, unlock: null },
  { id: 'racer', name: 'Racerjacka', look: { top: '#e74c3c', sleeve: '#ffffff', cap: '#ffffff', bottom: '#1c1c1c', backpack: '#1c1c1c' }, price: 1500, unlock: 'speed' },
  { id: 'kung', name: 'Rektorns jacka', look: { top: '#6c3483', sleeve: '#6c3483', cap: '#f1c40f', backpack: '#f1c40f' }, price: 1500, unlock: 'principal' },
  { id: 'dj', name: 'DJ', look: { top: '#121212', sleeve: '#ff2fd2', bottom: '#121212', shoes: '#ffffff', cap: '', hat: 'headphones', hatColor: '#00e5ff', backpack: '#ff2fd2' }, price: 1500, unlock: null },
  { id: 'galax', name: 'Galax', look: { top: '#2b0a5c', sleeve: '#4b2a99', bottom: '#120630', cap: '#7d3cff', backpack: '#00d2ff', shoes: '#7d3cff' }, price: 1800, unlock: null },
  { id: 'ninja', name: 'Ninja', look: { top: '#151515', sleeve: '#151515', bottom: '#151515', cap: '#151515', shoes: '#151515', backpack: '#2c2c2c' }, price: 2000, unlock: 'all-five' },
  { id: 'hjalte', name: 'Superhjälte', look: { top: '#1e5bd8', sleeve: '#1e5bd8', bottom: '#1e5bd8', shoes: '#c0392b', cape: '#c0392b', cap: '', backpack: '' }, price: 2000, unlock: null },
  { id: 'spoke', name: 'Spökdräkt', look: { ghost: true, top: '#f2f2ec', sleeve: '#f2f2ec', bottom: '#f2f2ec', shoes: '#f2f2ec', cap: '', backpack: '' }, price: 2500, unlock: 'clean-win' },
  { id: 'astronaut', name: 'Astronaut', look: { top: '#eceff1', sleeve: '#eceff1', bottom: '#eceff1', stripes: '#1565c0', shoes: '#90a4ae', cap: '', hat: 'space', backpack: '#b0bec5' }, price: 2500, unlock: null },
  { id: 'kunglig', name: 'Kunglig', look: { top: '#6c3483', sleeve: '#6c3483', bottom: '#2c2c54', shoes: '#d4ac0d', cape: '#8e1a1a', cap: '', hat: 'crown', backpack: '' }, price: 3000, unlock: null },
  { id: 'guld', name: 'Guld från topp till tå', look: { top: '#d4ac0d', sleeve: '#d4ac0d', bottom: '#b7950b', cap: '#f7dc6f', shoes: '#f7dc6f', backpack: '#9a7d0a' }, price: 5000, unlock: 'crayons-all' },
];

// Can you wear it? Bought, free, or unlocked with an achievement.
export function outfitUnlocked(o) {
  return !o.price || !!data.ownedOutfits[o.id] || (!!o.unlock && !!data.achievements[o.unlock]);
}
export function personOwned(p) {
  return !p.price || !!data.ownedPeople[p.id];
}
export function currentOutfit() {
  const o = OUTFITS.find((x) => x.id === data.outfit);
  return o && outfitUnlocked(o) ? o : OUTFITS[0];
}
export function setOutfit(id) {
  const o = OUTFITS.find((x) => x.id === id);
  if (!o || !outfitUnlocked(o)) return false;
  data.outfit = id;
  save();
  return true;
}
export function currentPerson() {
  const p = PEOPLE.find((x) => x.id === data.person);
  return p && personOwned(p) ? p : PEOPLE[0];
}
export function setPerson(id) {
  const p = PEOPLE.find((x) => x.id === id);
  if (!p || !personOwned(p)) return false;
  data.person = id;
  save();
  return true;
}
// Buy something with the piggy bank. kind: 'person' | 'outfit'. Returns '' when it worked, otherwise why not.
export function buy(kind, id) {
  const list = kind === 'person' ? PEOPLE : OUTFITS;
  const item = list.find((x) => x.id === id);
  if (!item) return 'finns inte';
  if (kind === 'person' ? personOwned(item) : outfitUnlocked(item)) return 'har redan';
  if (data.bank < item.price) return 'för lite pengar';
  data.bank -= item.price;
  (kind === 'person' ? data.ownedPeople : data.ownedOutfits)[id] = Date.now();
  if (kind === 'person') data.person = id;
  else data.outfit = id;
  save();
  return '';
}
// The whole look for the player: a person wearing an outfit.
// An outfit that has its own top replaces the person's coat/stripes, and one with a cap or hat replaces theirs.
export function lookFor(person, outfit) {
  person = person || currentPerson();
  outfit = outfit || currentOutfit();
  const o = outfit.look;
  const look = Object.assign({}, person.look, o);
  if ('top' in o) {
    look.coat = o.coat || '';
    look.stripes = o.stripes || '';
  }
  if ('cap' in o || 'hat' in o) {
    look.cap = o.cap || '';
    look.hat = o.hat || '';
  }
  if (o.ghost) look.hat = '';
  return look;
}
export function perk() {
  return currentPerson().perk || {};
}

// ------------------------------------------------------------------ achievements
export const ACHIEVEMENTS = [
  { id: 'first-boo', icon: '👻', name: 'Första BU:et', desc: 'Skräm någon för första gången.' },
  { id: 'principal', icon: '🎩', name: 'Rektorsskräck', desc: 'Skräm rektor Ståhl.' },
  { id: 'all-five', icon: '🖐️', name: 'Hela personalen', desc: 'Skräm alla fem i samma runda.' },
  { id: 'pranks-3', icon: '🎈', name: 'Busfrö', desc: 'Lura personalen 3 gånger i samma runda.' },
  { id: 'combo-4', icon: '🔥', name: 'Kombokung', desc: 'Gör en kombo ×4.' },
  { id: 'win', icon: '🏆', name: 'Skräckmästare', desc: 'Vinn en runda.' },
  { id: 'clean-win', icon: '🫥', name: 'Osynlig', desc: 'Vinn utan att bli fångad en enda gång.' },
  { id: 'speed', icon: '⚡', name: 'Blixten', desc: 'Vinn på under 6 minuter.' },
  { id: 'crayons-all', icon: '🖍️', name: 'Samlaren', desc: 'Hitta alla 12 guldkritor (de sparas mellan rundorna).' },
  { id: 'lockers', icon: '🚪', name: 'Skåpmonster', desc: 'Gör 5 skåp- eller toaskräckar (totalt).' },
  { id: 'missions', icon: '📋', name: 'Uppdragsproffs', desc: 'Klara 15 uppdrag (totalt).' },
  { id: 'escape', icon: '🐍', name: 'Hal som en ål', desc: 'Undkom 3 jakter i samma runda.' },
  { id: 'zero', icon: '🪙', name: 'På håret', desc: 'Ha exakt 0 pengar – och klara dig.' },
  { id: 'regular', icon: '🎮', name: 'Stammis', desc: 'Spela 10 rundor.' },
  { id: 'match-win', icon: '⚽', name: 'Skolgårdens stjärna', desc: 'Vinn en match mot eleverna.' },
  { id: 'both-sports', icon: '🏀', name: 'Allround', desc: 'Vinn både en fotbollsmatch och en basketmatch (totalt).' },
  { id: 'shutout', icon: '🧤', name: 'Nolla', desc: 'Vinn en match utan att eleverna får ett enda mål eller en enda korg.' },
];

// Unlock an achievement. Returns the achievement if it is new.
export function unlock(id) {
  if (data.achievements[id]) return null;
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) return null;
  data.achievements[id] = Date.now();
  save();
  return a;
}
export function outfitFor(achievementId) {
  return OUTFITS.find((o) => o.unlock === achievementId) || null;
}

// ------------------------------------------------------------------ crayons
export const CRAYON_COUNT = 12;
export function crayonFound(id) {
  const isNew = !data.crayons[id];
  data.crayons[id] = true;
  save();
  return isNew;
}
export function crayonsFound() {
  return Object.keys(data.crayons).length;
}
