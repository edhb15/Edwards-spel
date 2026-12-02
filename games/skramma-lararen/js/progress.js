// Things that are remembered between games on this device: achievements, unlocked outfits,
// golden crayons found, personal best and lifetime numbers.
const KEY = 'skramma-lararen:progress';

const defaults = () => ({
  stats: { games: 0, wins: 0, scares: 0, pranks: 0, knocks: 0, caught: 0, missions: 0, lockerScares: 0, bestScore: null, fastestWin: null },
  crayons: {},
  achievements: {},
  outfit: 'standard',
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

// ------------------------------------------------------------------ outfits
// look: changes to the player's clothes. unlock: achievement id that unlocks it.
export const OUTFITS = [
  { id: 'standard', name: 'Orange hoodie', look: {}, unlock: null },
  { id: 'gron', name: 'Grön hoodie', look: { top: '#2ecc71', sleeve: '#2ecc71', cap: '#145a32', backpack: '#f39c12' }, unlock: 'first-boo' },
  { id: 'racer', name: 'Racerjacka', look: { top: '#e74c3c', sleeve: '#ffffff', cap: '#ffffff', bottom: '#1c1c1c', backpack: '#1c1c1c' }, unlock: 'speed' },
  { id: 'ninja', name: 'Ninja', look: { top: '#151515', sleeve: '#151515', bottom: '#151515', cap: '#151515', shoes: '#151515', backpack: '#2c2c2c' }, unlock: 'all-five' },
  { id: 'kung', name: 'Rektorns jacka', look: { top: '#6c3483', sleeve: '#6c3483', cap: '#f1c40f', backpack: '#f1c40f' }, unlock: 'principal' },
  { id: 'clown', name: 'Busfrö', look: { top: '#f1c40f', sleeve: '#3498db', bottom: '#e74c3c', cap: '#2ecc71', backpack: '#9b59b6' }, unlock: 'pranks-3' },
  { id: 'neon', name: 'Neon', look: { top: '#39ff14', sleeve: '#ff2fd2', bottom: '#2a2a72', cap: '#00e5ff', backpack: '#ff2fd2' }, unlock: 'combo-4' },
  { id: 'guldkeps', name: 'Guldkeps', look: { cap: '#d4ac0d', top: '#1f3a93', sleeve: '#1f3a93' }, unlock: 'win' },
  { id: 'spoke', name: 'Spökdräkt', look: { ghost: true, top: '#f2f2ec', sleeve: '#f2f2ec', bottom: '#f2f2ec', shoes: '#f2f2ec', cap: '', backpack: '' }, unlock: 'clean-win' },
  { id: 'guld', name: 'Guld från topp till tå', look: { top: '#d4ac0d', sleeve: '#d4ac0d', bottom: '#b7950b', cap: '#f7dc6f', shoes: '#f7dc6f', backpack: '#9a7d0a' }, unlock: 'crayons-all' },
];

export function outfitUnlocked(o) {
  return !o.unlock || !!data.achievements[o.unlock];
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
