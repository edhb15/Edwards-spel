// The people you can play as (chosen on the title screen), each with three outfits, and the people
// of the story (Flamingo, Ghost, Ace and Victor "The Shark"). Every one of them is a look for
// human.js: body, face, hair and clothes.
import { CELL, SKIN } from './human.js';

const top = (kind, color, o = {}) => ({ kind, color, cell: CELL.knit, sleeve: 0.32, hem: 0.62, ...o });
const bottom = (kind, color, o = {}) => ({ kind, color, cell: CELL.knit, leg: 1.0, waist: 0.7, ...o });
const shoes = (color, sole = '#f0f0f0', o = {}) => ({ color, sole, ...o });
const flips = (tone, sole) => ({ color: SKIN[tone], sole, flip: true });
const jeans = (color = '#2e4a73', o = {}) => bottom('pants', color, { cell: CELL.denim, ...o });

// a whole look: the body stays the same, the outfit changes
function look(body, outfit) {
  return {
    age: 'adult', cap: null, capBack: false, sunglasses: false, sunhat: null, bag: null, backpack: null, sarong: null,
    ...body, ...outfit, seed: body.seed,
  };
}

export const CHARACTERS = [
  {
    id: 'rico', name: 'Rico', role: 'The Driver', emoji: '🏎️',
    bio: 'Grew up fixing cars. Drives faster than the cops – and knows it.',
    body: { male: true, tone: 2, height: 1.78, build: 0.42, hair: 'short', hairColor: 'black', face: 0, seed: 0.21 },
    outfits: [
      { name: 'Street', emoji: '🧢', top: top('tee', '#ffffff'), bottom: jeans('#2e4a73'), shoes: shoes('#f4f4f4'), cap: '#c62828', capBack: true },
      { name: 'Miami', emoji: '🌺', top: top('tee', '#ffffff', { cell: CELL.palms, loose: true }), bottom: bottom('shorts', '#d9cdb4', { leg: 0.45 }), shoes: shoes('#f4f4f4'), sunglasses: true },
      { name: 'Night', emoji: '🌙', top: top('long', '#1d1f22', { sleeve: 1 }), bottom: bottom('pants', '#1c1d20'), shoes: shoes('#1a1a1a', '#1a1a1a') },
    ],
  },
  {
    id: 'jade', name: 'Jade', role: 'The Thief', emoji: '💎',
    bio: 'Quick hands, quiet feet. If it is locked, she wants what is inside.',
    body: { male: false, tone: 1, height: 1.68, build: 0.3, hair: 'ponytail', hairColor: 'dark', face: 2, seed: 0.47 },
    outfits: [
      { name: 'Stealth', emoji: '🖤', top: top('long', '#1d1f22', { sleeve: 1 }), bottom: bottom('pants', '#1c1d20'), shoes: shoes('#1a1a1a', '#1a1a1a'), sunglasses: true },
      { name: 'Street', emoji: '👟', top: top('crop', '#ff3d6e', { hem: 0.77 }), bottom: jeans('#5b7fae'), shoes: shoes('#ffffff') },
      { name: 'Beach', emoji: '🏖️', top: top('swimsuit', '#26c6da'), bottom: bottom('bikini', '#26c6da'), shoes: flips(1, '#ff5d73'), sarong: '#ffca28', sunglasses: true },
    ],
  },
  {
    id: 'marcus', name: 'Marcus', role: 'The Muscle', emoji: '💪',
    bio: 'Big, calm and very hard to knock over. Loves his mom and his gym.',
    body: { male: true, tone: 4, height: 1.88, build: 0.85, hair: 'buzz', hairColor: 'black', face: 1, seed: 0.63 },
    outfits: [
      { name: 'Gym', emoji: '🏋️', top: top('tank', '#1d1f22'), bottom: bottom('shorts', '#c62828', { leg: 0.42 }), shoes: shoes('#ffffff') },
      { name: 'Suit', emoji: '🕴️', top: top('long', '#ffffff', { sleeve: 1 }), bottom: bottom('pants', '#1c1d20'), shoes: shoes('#1a1a1a', '#1a1a1a'), sunglasses: true },
      { name: 'Track', emoji: '🟡', top: top('tee', '#ffca28'), bottom: bottom('pants', '#1a1a1a'), shoes: shoes('#111111'), cap: '#111111', capBack: true },
    ],
  },
  {
    id: 'luna', name: 'Luna', role: 'The Hacker', emoji: '💻',
    bio: 'Can open any door with her laptop. Blue hair, no fear.',
    body: { male: false, tone: 0, height: 1.62, build: 0.25, hair: 'bob', hairColor: 'blue', face: 2, seed: 0.12 },
    outfits: [
      { name: 'Neon', emoji: '💜', top: top('long', '#7c4dff', { sleeve: 1 }), bottom: bottom('pants', '#1a1a1a'), shoes: shoes('#ffffff') },
      { name: 'Party', emoji: '🪩', top: top('crop', '#ec407a', { hem: 0.77 }), bottom: bottom('skirt', '#ffffff', { skirt: 0.4 }), shoes: shoes('#ffffff') },
      { name: 'Comfy', emoji: '☁️', top: top('tee', '#26c6da'), bottom: jeans('#1f2f4a', { kind: 'shorts', leg: 0.3 }), shoes: shoes('#2f5aa8') },
    ],
  },
  {
    id: 'kai', name: 'Kai', role: 'The Surfer', emoji: '🏄',
    bio: 'Lives on the beach, sleeps in his van. Nothing ever stresses him out.',
    body: { male: true, tone: 1, height: 1.8, build: 0.38, hair: 'long', hairColor: 'blonde', face: 0, seed: 0.88 },
    outfits: [
      { name: 'Surf', emoji: '🌊', top: top('none', '#ffffff'), bottom: bottom('trunks', '#ffffff', { cell: CELL.floralRed, leg: 0.35 }), shoes: flips(1, '#2ec4b6'), sunglasses: true },
      { name: 'Chill', emoji: '🌴', top: top('tank', '#ff7043'), bottom: bottom('shorts', '#8fa3b8', { leg: 0.42 }), shoes: flips(1, '#1a1a1a') },
      { name: 'Town', emoji: '👕', top: top('tee', '#ffffff', { cell: CELL.hstripes }), bottom: jeans('#7f9cc2'), shoes: shoes('#c9c2b5') },
    ],
  },
  {
    id: 'nova', name: 'Nova', role: 'The Boss', emoji: '👑',
    bio: 'Smart, rich-looking and always three steps ahead of everybody.',
    body: { male: false, tone: 5, height: 1.72, build: 0.4, hair: 'afro', hairColor: 'black', face: 2, seed: 0.33 },
    outfits: [
      { name: 'Boss', emoji: '💼', top: top('dress', '#ffd45c', { skirt: 0.45 }), bottom: bottom('bikini', '#ffd45c'), shoes: shoes('#1a1a1a', '#1a1a1a'), sunglasses: true, bag: '#1d1d1d' },
      { name: 'Street', emoji: '⚡', top: top('tank', '#ffffff'), bottom: jeans('#2a2a2e'), shoes: shoes('#b3002d') },
      { name: 'Beach', emoji: '🌞', top: top('dress', '#ffffff', { skirt: 0.36, cell: CELL.floralRed }), bottom: bottom('bikini', '#ff3d6e'), shoes: flips(5, '#d8c9a8'), sunhat: '#e8d6a6' },
    ],
  },
];

export function characterById(id) {
  return CHARACTERS.find((c) => c.id === id) || null;
}
// the look of a character in one of its outfits
export function characterLook(id, outfit = 0) {
  const c = characterById(id);
  if (!c) return null;
  const o = c.outfits[Math.max(0, Math.min(c.outfits.length - 1, outfit))];
  const { name, emoji, ...clothes } = o;
  void name;
  void emoji;
  return JSON.parse(JSON.stringify(look(c.body, clothes)));
}

// ------------------------------------------------------------------ the people of the story
export const CAST = {
  flamingo: {
    name: 'Flamingo', full: 'Vinnie "Flamingo" Flores', emoji: '🦩', color: '#ff4fa3',
    spec: look({ male: true, tone: 2, height: 1.74, build: 0.62, hair: 'side', hairColor: 'black', face: 1, seed: 0.71 },
      { top: top('tee', '#ffffff', { cell: CELL.floralRed, loose: true }), bottom: bottom('pants', '#e8e3d6'), shoes: shoes('#f4f4f4'), sunglasses: true }),
  },
  ghost: {
    name: 'Ghost', full: 'Sofia "Ghost" Reyes', emoji: '👻', color: '#b9c6ff',
    spec: look({ male: false, tone: 2, height: 1.66, build: 0.28, hair: 'bun', hairColor: 'black', face: 2, seed: 0.52 },
      { top: top('long', '#2c2c2c', { sleeve: 1 }), bottom: bottom('pants', '#1c1d20'), shoes: shoes('#1a1a1a', '#1a1a1a'), sunglasses: true }),
  },
  ace: {
    name: 'Ace', full: 'Captain Dani "Ace" Torres', emoji: '✈️', color: '#7fe8ff',
    spec: look({ male: false, tone: 3, height: 1.7, build: 0.36, hair: 'ponytail', hairColor: 'brown', face: 2, seed: 0.91 },
      { top: top('long', '#6b7a3a', { sleeve: 1 }), bottom: bottom('pants', '#4a5a3a'), shoes: shoes('#1a1a1a', '#1a1a1a'), sunglasses: true }),
  },
  victor: {
    name: 'Victor', full: 'Victor "The Shark" Salazar', emoji: '🦈', color: '#ff5a3d',
    spec: look({ male: true, tone: 1, height: 1.8, build: 0.55, hair: 'side', hairColor: 'dark', face: 1, seed: 0.05 },
      { top: top('long', '#f5f5f2', { sleeve: 1 }), bottom: bottom('pants', '#f5f5f2'), shoes: shoes('#4a2f1f', '#1a1a1a'), sunglasses: true }),
  },
  hawk: { name: 'Col. Hawk', full: 'Colonel Hawk', emoji: '🦅', color: '#9aa3ab' },
};
