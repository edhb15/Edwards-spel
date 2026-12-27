// The story of Palmera Bay: eight missions for three friends against Victor "The Shark" Salazar,
// who owns half the town and pays Colonel Hawk of Fort Palmera for fighter jets.
//
//   Flamingo 🦩 runs Flamingo Motors (stolen cars) in Harbor Yards,
//   Ghost 👻 is a thief who hangs out in Palm Grove Park,
//   Ace ✈️ is a pilot at the air force base who hates Hawk.
//
// The person who has the next job waits at their spot under a beam in their colour (and on the map).
// Walk up and talk to them (E): they tell you what to do, then a line at the top says what to do
// next, a yellow beam (and a yellow dot on the map) shows where. Do it and the mission is passed:
// cash, and the next one opens. Go down or get busted and the mission starts over by itself (as soon
// as you are back on your feet); mess it up some other way and the mission is failed: try
// again from where you got it (R or the button).
//
// Story mode only: in free mode none of this is there. Progress is kept between visits.
import * as THREE from '../lib/three.min.js';
import { groundHeight, placeName, roadX, roadZ, NX, NZ } from './city.js';
import { CAST, characterById } from './characters.js';
import { makeBeam, pulseBeam } from './races.js';
import { clamp, store, wrapAngle } from './util.js';
import { Shops } from './shop.js';

const KEY = 'palmera:story';
// where the people of the story wait for you
export const SPOTS = {
  sandbar: { x: 281, z: 36, dir: -1.1 }, // by the beach bar, where you start
  park: { x: -126, z: 30, dir: 0 }, // Palm Grove Park
  garage: { x: -462, z: 93.2, dir: Math.PI }, // Flamingo Motors, Harbor Yards
  gate: { x: -1440, z: 10.5, dir: Math.PI / 2 }, // outside the gate of Fort Palmera
};
// where Flamingo wants the cars (on the street in front of the garage)
export const GARAGE = { x: -462, z: 84 };
const YELLOW = '#ffd23d';
const R = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ------------------------------------------------------------------ the missions
// run(S, d) is called when you take the job: it finds the places it needs and returns the lines
// you hear first (intro), the steps, what you hear on the radio after it (outro), a check that fails
// the mission (returns the reason) and what to tidy up afterwards.
const MISSIONS = [
  { id: 'welcome', title: 'Welcome to Palmera Bay', giver: 'flamingo', spot: 'sandbar', pay: 300, run: welcome },
  { id: 'sticky', title: 'Sticky Fingers', giver: 'ghost', spot: 'park', pay: 500, run: sticky },
  { id: 'house', title: 'House Call', giver: 'ghost', spot: 'park', pay: 1000, run: houseCall },
  { id: 'pursuit', title: 'Hot Pursuit', giver: 'flamingo', spot: 'garage', pay: 1500, run: hotPursuit },
  { id: 'stickup', title: "Stick 'Em Up", giver: 'ghost', spot: 'park', pay: 2000, run: stickUp },
  { id: 'penthouse', title: 'Penthouse', giver: 'ghost', spot: 'park', pay: 2500, run: penthouse },
  { id: 'sky', title: 'Sky Thief', giver: 'ace', spot: 'gate', pay: 5000, run: skyThief },
  { id: 'shark', title: 'Shark Bait', giver: 'flamingo', spot: 'garage', pay: 10000, run: sharkBait },
];
export const MISSION_COUNT = MISSIONS.length;
export const missionTitle = (i) => (MISSIONS[i] ? MISSIONS[i].title : null);

// 1. Flamingo wants a car: steal one, bring it to the garage without the police behind you
function welcome(S, d) {
  return {
    intro: [
      ['flamingo', 'Well, well! Fresh off the boat? Welcome to Palmera Bay, {me}!'],
      ['flamingo', 'Name\'s Flamingo. I run Flamingo Motors – the finest pre-owned cars in town.'],
      ['me', 'Pre-owned?'],
      ['flamingo', 'Owned by somebody else until five minutes ago. 😏'],
      ['flamingo', 'Bring me a car – any car – and you\'re in business. I\'ll meet you at the garage in Harbor Yards.'],
    ],
    steps: [
      {
        enter: () => {
          d.where = { flamingo: 'garage' };
          S.hint(S.touch ? 'Walk up to a car and tap 🚗 to take it' : 'Walk up to a car and press F to take it', 4);
        },
        text: () => 'Steal a car 🚗',
        tick: () => !!S.g.car,
      },
      S.deliver(d, () => 'the car', () => true),
      S.talk([
        ['flamingo', 'Not bad, {me}! A little dusty, but she\'ll sell.'],
        ['flamingo', 'Here\'s your cut. Come back when you want more work.'],
      ]),
    ],
    outro: [['flamingo', 'Oh – a friend of mine wants to meet you. Ghost. She hangs out in Palm Grove Park. 👻']],
  };
}

// 2. Ghost: grab something from a shop, lose the police, come back
function sticky(S, d) {
  d.U = S.nearestShop((U) => U.sub === 'electronics') || S.nearestShop(() => true);
  const U = d.U;
  return {
    intro: [
      ['ghost', 'So you\'re the driver Flamingo keeps talking about. I\'m Ghost.'],
      ['ghost', 'In and out, and nobody ever sees me. Let\'s see if you can do the same.'],
      ['ghost', `The store "${U.name}" in ${placeName(U.cx, U.cz)} has something I want. Walk in and take it. ${S.touch ? 'Tap ✋ inside.' : 'Press G inside.'}`],
      ['me', 'Just... take it?'],
      ['ghost', 'Just take it. Then lose the cops and come back to me.'],
    ],
    steps: [
      {
        text: () => (S.P.unit === U ? 'Grab something! ' + S.key('G', '✋') : `Go to ${U.name} 🛍️`),
        at: () => (S.P.unit === U ? S.unitPoint(U) : S.doorOut(U)),
        tick: () => d.grabbed,
      },
      S.lose(),
      S.meet('ghost', 'Go back to Ghost 👻'),
      S.talk([
        ['ghost', 'Not bad. Not bad at all.'],
        ['ghost', 'Here\'s the thing. This town belongs to Victor "The Shark" Salazar. Every shop pays him.'],
        ['ghost', 'He keeps a little black book with all his deals in it. I want that book.'],
      ]),
    ],
    onGrab: (V) => V === U && (d.grabbed = true),
    onRobbed: (V) => V === U && (d.grabbed = true),
  };
}

// 3. Ghost: the black book from a house in Mango Heights (a silent alarm goes off)
function houseCall(S, d) {
  d.H = S.findHouse();
  const H = d.H;
  const book = S.backOf(H);
  return {
    intro: [
      ['ghost', 'Victor\'s accountant lives up in Mango Heights. The black book is in his house.'],
      ['ghost', 'Get in, find the book, get out. The neighbours up there call the cops fast.'],
    ],
    steps: [
      {
        enter: () => S.item('book', book.x, H.y + 0.95, book.z),
        text: () => (S.P.unit === H ? 'Find the black book 📕' : 'Go to the house in Mango Heights 🏠'),
        at: () => (S.P.unit === H ? { x: book.x, z: book.z, y: H.y, indoor: true } : S.doorOut(H)),
        act: () =>
          S.P.unit === H && S.close(book.x, H.y, book.z, 1.7)
            ? {
              text: 'Take the black book 📕',
              run: () => {
                d.got = true;
                S.item(null);
                S.g.sound.pickup();
                S.g.sound.alarm(0);
                S.g.police.atLeast(2, S.P.x, S.P.z);
                S.hint('A silent alarm! The cops are on their way! 🚨', 3);
              },
            }
            : null,
        tick: () => d.got,
      },
      S.lose('Get out and lose the cops ⭐'),
      S.meet('ghost', 'Bring the book to Ghost 👻'),
      S.talk([
        ['ghost', 'Let\'s see... payments, payments... wait.'],
        ['ghost', 'Victor is paying Colonel Hawk. At Fort Palmera. For FIGHTER JETS.'],
        ['ghost', 'If The Shark gets his own air force, nobody can stop him. Go and see Flamingo – we need wheels.'],
      ]),
    ],
  };
}

// 4. Flamingo: a police car, delivered with no stars
function hotPursuit(S, d) {
  return {
    intro: [
      ['flamingo', '{me}! Ghost told me everything. We\'re going to need wheels nobody stops.'],
      ['flamingo', 'A police car. Nobody pulls over a police car! 🚓'],
      ['flamingo', 'Bring one here – and no cops on your tail.'],
    ],
    steps: [
      {
        enter: () => S.hint('Police cars patrol the streets – and wait outside the police station 🚓', 4),
        text: () => 'Steal a police car 🚓',
        at: () => S.nearestPoliceCar() || S.g.police.station,
        tick: () => {
          if (S.g.car && S.g.car.police) d.c = S.g.car;
          return !!d.c;
        },
      },
      S.deliver(d, () => 'the police car', () => S.g.car === d.c, () => d.c),
      S.talk([
        ['flamingo', 'Ha! Look at her. Perfect.'],
        ['flamingo', 'Ghost has another job for you. She\'s in the park.'],
      ]),
    ],
    check: () => (d.c && (d.c.state === 'wreck' || d.c.hidden || d.c.hp <= 0) ? 'The police car was destroyed!' : null),
  };
}

// 5. Ghost: rob the gun shop that Victor owns
function stickUp(S, d) {
  d.U = S.nearestGunShop();
  const U = d.U;
  return {
    intro: [
      ['ghost', `Victor's men buy their guns at ${U.name} in ${placeName(U.cx, U.cz)}. He owns the place.`],
      ['ghost', 'Rob it. It hurts his wallet – and you\'ll need what\'s behind that counter.'],
      ['ghost', S.touch ? 'Point a gun at the clerk and keep it on them until the till is empty.' : 'Point a gun at the clerk (right mouse) and keep it on them until the till is empty.'],
    ],
    steps: [
      {
        enter: () => {
          // a pistol from Ghost if you have nothing to point at the clerk
          const A = S.g.arsenal;
          if (!['pistol', 'revolver', 'smg', 'shotgun', 'rifle', 'sniper', 'minigun', 'launcher', 'rpg'].some((k) => A.has(k))) {
            A.give('pistol');
            A.save();
            S.hint('Ghost gave you a pistol 🔫', 3);
          }
        },
        text: () => (S.P.unit === U ? 'Rob the shop! Aim at the clerk ' + S.key('G', '🔫') : `Go to ${U.name} 🔫`),
        at: () => (S.P.unit === U ? S.unitPoint(U) : S.doorOut(U)),
        tick: () => d.robbed,
      },
      S.lose(),
      S.meet('ghost', 'Go back to Ghost 👻'),
      S.talk([
        ['ghost', 'Ha! Victor is going to be furious.'],
        ['ghost', 'Now listen. Hawk keeps a keycard to the base in a safe in his penthouse.'],
        ['ghost', 'Next job is the big one. Come and see me when you\'re ready.'],
      ]),
    ],
    onRobbed: (V) => V === U && (d.robbed = true),
  };
}

// 6. Ghost: up to the top floor of a tower, crack the safe, bring the keycard to Ace at the base
function penthouse(S, d) {
  d.L = S.findTower();
  const L = d.L, B = L.bld, top = B.levels.length;
  const atTop = () => S.g.floors.cur && S.g.floors.cur.bld === B && S.g.floors.cur.li === top && S.P.level != null;
  const inB = () => S.P.unit === L || (S.g.floors.cur && S.g.floors.cur.bld === B && S.P.level != null);
  d.crack = 0;
  return {
    intro: [
      ['ghost', `Hawk lives on the top floor of the tower in ${placeName(L.cx, L.cz)}. Take the elevator all the way up.`],
      ['ghost', 'The keycard is in a safe in his apartment. Crack it, take the card, get out.'],
      ['ghost', 'Then bring it to my friend Ace at the gate of Fort Palmera. She hates Hawk even more than I do.'],
    ],
    steps: [
      {
        text: () => {
          if (atTop()) return `Find the safe 🔐 and crack it (hold ${S.touch ? '✋' : 'E'})`;
          if (inB()) return `Take the elevator to the top floor (${top}) 🛗`;
          return 'Go to Hawk\'s tower 🏢';
        },
        at: () => {
          if (atTop()) {
            const s = S.safeSpot(d);
            return s ? { x: s.x, z: s.z, y: s.y, indoor: true } : null;
          }
          if (inB()) return L.lift ? { x: L.lift.x, z: L.lift.z, y: L.lift.y, indoor: true } : S.unitPoint(L);
          return S.doorOut(L);
        },
        act: () => {
          if (!atTop()) return null;
          const s = S.safeSpot(d);
          return s && S.close(s.x, s.y, s.z, 1.7) ? { text: `Crack the safe 🔐 (hold ${S.touch ? '✋' : 'E'})`, hold: true } : null;
        },
        tick: (dt) => {
          const s = atTop() ? S.safeSpot(d) : null;
          S.item(s ? 'safe' : null, s && s.x, s && s.y, s && s.z, s && s.dir);
          if (s && S.close(s.x, s.y, s.z, 1.7) && S.g.input.down('KeyE', 'KeyG', 'btn:act', 'btn:grab')) {
            d.crack += dt;
            d.cracking = true;
            S.g.ui.robbery(d.crack / 4, 'Cracking the safe… 🔐');
            if (Math.random() < dt * 5) S.g.sound.click(0.4);
          } else if (d.cracking) {
            d.cracking = false;
            S.g.ui.robbery(0);
          }
          if (d.crack >= 4) {
            S.g.ui.robbery(0);
            S.item(null);
            S.g.sound.pickup();
            S.g.sound.alarm(0);
            S.g.police.atLeast(3, S.P.x, S.P.z);
            S.hint('You got Hawk\'s keycard! 💳 The alarm went off – get out!', 3.5);
            return true;
          }
          return false;
        },
      },
      {
        text: () => (S.P.level != null || S.P.unit === L ? 'Get out of the building! 🏃' : 'Lose the cops ⭐'),
        at: () => (S.P.level != null ? (S.g.floors.cur && S.g.floors.cur.corridor.lift ? { ...S.g.floors.cur.corridor.lift, indoor: true } : null) : null),
        tick: () => S.P.level == null && S.P.unit !== L && S.g.police.stars === 0,
      },
      {
        enter: () => {
          d.where = { ghost: 'park', ace: 'gate' };
          S.radio([['ghost', 'Got the card? Great. Ace is waiting for you at the gate of Fort Palmera – west of the airport. ✈️']]);
        },
        text: () => 'Bring the keycard to Ace at Fort Palmera ✈️',
        at: () => S.contactPos('ace'),
        tick: () => S.nearContact('ace'),
      },
      S.talk([
        ['ace', 'So you\'re Ghost\'s friend. Captain Dani Torres – call me Ace.'],
        ['ace', 'Hawk sold half of our jets to The Shark. Nobody believes me...'],
        ['ace', 'With this keycard we can prove it – and take one back. Come and see me when you\'re ready to fly.'],
      ]),
    ],
  };
}

// 7. Ace: steal a fighter jet and win the dogfight (two Vipers, then Hawk himself)
function skyThief(S, d) {
  const AF = S.g.airforce;
  const kills = () => AF.kills - d.k0;
  return {
    intro: [
      ['ace', 'Here\'s the plan. The jets are parked on the apron. Take one and get in the air.'],
      ['ace', 'Hawk will send his Vipers after you – they fly for The Shark now. Shoot them down.'],
      ['ace', S.touch ? '🔫 is the cannon. 🚀 fires a missile – wait until the box turns yellow. ✨ drops flares when a missile comes. Good luck!' : 'Left mouse fires the cannon. Right mouse (or R) fires a missile – wait until the box turns yellow. X drops flares. Good luck!'],
    ],
    steps: [
      {
        enter: () => AF.clear(),
        text: () => 'Steal a fighter jet ✈️',
        at: () => S.nearestFighter(),
        tick: () => {
          const P = S.g.plane;
          if (P && P.kind === 'fighter') d.P = P;
          return !!d.P;
        },
      },
      {
        text: () => (S.g.plane === d.P ? 'Take off! 🛫' : 'Get back in the jet ✈️'),
        at: () => (S.g.plane === d.P ? null : d.P),
        tick: () => S.g.plane === d.P && d.P.air && d.P.y - groundHeight(d.P.x, d.P.z) > 40,
      },
      {
        enter: () => {
          d.k0 = AF.kills;
          d.armed = true;
          S.radio([
            ['hawk', 'This is Colonel Hawk. Whoever is in my jet: land it now, or be shot down.'],
            ['ace', 'Don\'t listen to him! Two Vipers coming in from behind – turn and fight!'],
          ]);
          AF.scramble([{ name: 'Viper 1' }, { name: 'Viper 2' }], d.P);
        },
        text: () => `Shoot down the Vipers <span class="n">${clamp(kills(), 0, 2)}/2</span>`,
        tick: () => kills() >= 2,
      },
      {
        enter: () => {
          S.radio([
            ['hawk', 'Enough! I\'m coming up myself.'],
            ['ace', 'That\'s Hawk! He\'s the best pilot on the base – watch your six!'],
          ]);
          AF.scramble([{ name: 'Col. Hawk', ace: true }], d.P);
        },
        text: () => 'Shoot down Colonel Hawk 🦅',
        tick: () => kills() >= 3,
      },
    ],
    outro: [
      ['ace', 'Hawk is going down! WOO! You did it!'],
      ['ace', 'Now land that thing somewhere quiet. Flamingo says The Shark is on the run – go see him at the garage.'],
    ],
    check: () => {
      if (!d.armed) return null;
      if (!S.g.plane) return d.P && d.P.hp <= 0 ? 'Your jet was shot down!' : 'You left the jet in the middle of the fight!';
      return null;
    },
    cleanup: (passed) => {
      if (passed) AF.leave();
      else AF.clear();
    },
  };
}

// 8. Flamingo: a pink sports car; wreck Victor's black SUV and take him down when he runs
function sharkBait(S, d) {
  return {
    intro: [
      ['flamingo', '{me}! Victor knows it was you. He\'s leaving town – RIGHT NOW!'],
      ['flamingo', 'Take my pink beauty. Fastest car in the bay. 🦩'],
      ['flamingo', 'Stop The Shark! Wreck his car and don\'t let him get away!'],
    ],
    steps: [
      {
        enter: () => (d.pink = S.pinkCar()),
        text: () => 'Get in the pink car 🦩',
        at: () => d.pink,
        tick: () => !!S.g.car,
      },
      {
        enter: () => {
          d.vc = S.victorCar();
          S.radio([['ghost', 'Victor\'s black SUV is heading out of town. It\'s armoured – hit it hard! 🦈']]);
        },
        text: () => `Wreck Victor's car 🦈 <span class="n">${Math.max(0, Math.round(((d.vc.hp - 30) / 70) * 100))}%</span>`,
        at: () => d.vc,
        tick: (dt) => {
          S.driveVictor(d.vc, dt);
          return d.vc.hp < 30 || d.vc.state === 'wreck';
        },
      },
      {
        enter: () => {
          d.v = S.victorOut(d.vc);
          S.radio([['victor', 'You think you can stop ME? This is MY town!']]);
        },
        text: () => 'Take down Victor! 🦈',
        at: () => d.v,
        tick: () => {
          S.victorRun(d.v);
          return d.v.state === 'ko';
        },
      },
    ],
    outro: [
      ['ghost', 'The Shark is finished. Palmera Bay is free! 👻'],
      ['flamingo', 'Drinks at the Sandbar – on me! 🍹'],
      ['ace', 'And I\'ve got my air force back. Nice work, partner. ✈️'],
    ],
    check: () => {
      if (d.v && d.v.state !== 'ko' && S.dist(d.v) > 170) return 'Victor got away!';
      if (!d.v && d.vc && S.dist(d.vc) > 800) return 'Victor got away!';
      return null;
    },
    cleanup: (passed) => S.victorGone(d, passed),
    final: true,
  };
}

// ------------------------------------------------------------------ the story engine
export class Story {
  // g: { ui, sound, people, police, cars, planes, airforce, arsenal, shops, city, floors, input, settings, touch,
  //      player, car, plane (getters), teleport(x, z, dir), exitCar(force), exitPlane(force) }
  constructor(scene, g) {
    this.scene = scene;
    this.g = g;
    this.touch = g.touch;
    this.on = false;
    const s = store(KEY) || {};
    this.m = clamp(s.m | 0, 0, MISSIONS.length); // the next mission
    this.cur = null;
    this.contacts = {};
    for (const id of ['flamingo', 'ghost', 'ace', 'victor']) {
      const n = g.people.addStory(CAST[id].spec);
      n.cast = id;
      this.contacts[id] = n;
    }
    this.contacts.ghost.idleArms = 'phone';
    // what they say when you talk to them in the middle of a job
    this.contacts.flamingo.lines = ['Go on, the clock is ticking! ⏰', 'Don\'t scratch the paint! 🦩', 'Business is business, baby.', 'Why are you still here?'];
    this.contacts.ghost.lines = ['Shh. Don\'t blow my cover. 👻', 'You know what to do.', 'Stop looking at me, people will notice.', 'Go! I\'ll be right here.'];
    this.contacts.ace.lines = ['Ready when you are, pilot. ✈️', 'Hawk won\'t see us coming.', 'Stay low, stay fast.'];
    this.contacts.victor.lines = ['Get away from me!', 'You\'ll regret this!'];
    this.dlg = null; // the conversation on the screen
    this.radioQ = [];
    this.radioT = 0;
    this.radioOn = null;
    this.time = 0;
    this.cool = 0;
    this.later = [];
    this.resultT = 0;
    this.titleT = 0;
    this.retryAt = -1; // a failed mission you can try again (the card with the button)
    this.restartAt = -1; // you went down or got busted: this mission starts over when you are back
    // the beams: one over whoever has the next job, a yellow one where you have to go
    this.beams = {};
    for (const id of ['flamingo', 'ghost', 'ace']) this.beams[id] = makeBeam(scene, CAST[id].color, 1.3, 60);
    this.target = makeBeam(scene, YELLOW, 2.4, 70);
    this.small = makeBeam(scene, YELLOW, 0.75, 2.2); // indoors
    this.items = this.makeItems(scene);
    this.sign = this.makeSign(scene);
    // the screen
    const $ = (id) => document.getElementById(id);
    this.el = { obj: $('objective'), title: $('mtitle'), result: $('mresult'), dlg: $('dialog') };
    this.el.dface = this.el.dlg.querySelector('.dface');
    this.el.dname = this.el.dlg.querySelector('.dname');
    this.el.dtext = this.el.dlg.querySelector('.dtext');
    this.el.retry = this.el.result.querySelector('.retry');
    this.el.dlg.addEventListener('pointerdown', (e) => {
      if (this.dlg) {
        e.preventDefault();
        this.advance();
      }
    });
    this.el.retry.addEventListener('click', () => this.retry());
    this._obj = null;
  }

  // ------------------------------------------------------------------ helpers for the missions
  get P() {
    return this.g.player;
  }
  // where you are (in a car or a plane: where that is)
  pos() {
    return this.g.plane || this.g.car || this.g.player;
  }
  dist(o) {
    const p = this.pos();
    return Math.hypot(o.x - p.x, o.z - p.z);
  }
  close(x, y, z, r) {
    const P = this.P;
    return !this.g.car && !this.g.plane && Math.hypot(x - P.x, z - P.z) < r && Math.abs(y - P.y) < 1.6;
  }
  key(k, icon) {
    return this.touch ? icon : `(${k})`;
  }
  a(name) {
    return (/^[AEIOU]/i.test(name) ? 'an ' : 'a ') + name;
  }
  hint(text, t = 3) {
    this.g.ui.toast(text, t);
  }
  nameOf(who) {
    if (who === 'me') {
      const c = characterById(this.g.settings.char);
      return { name: c ? c.name : 'You', emoji: c ? c.emoji : '😎', color: YELLOW, male: c ? c.body.male : true };
    }
    const c = CAST[who];
    return { name: c.name, emoji: c.emoji, color: c.color, male: c.spec ? c.spec.male : true };
  }
  fill(text) {
    return text.replace(/\{me\}/g, this.nameOf('me').name);
  }
  // in front of a unit's door, outside
  doorOut(U) {
    if (U.door && U.F && U.door.dc !== undefined) {
      const p = U.F.p(U.door.dc, -2);
      return { x: p[0], z: p[1] };
    }
    const D = U.doors && U.doors[0];
    return D ? { x: D.x, z: D.z } : { x: U.cx, z: U.cz };
  }
  unitPoint(U) {
    return { x: U.cx, z: U.cz, y: U.y, indoor: true };
  }
  // the back of the deepest room of a house (where the book is)
  backOf(U) {
    let best = U.rooms[0];
    for (const r of U.rooms) if (r.v1 > best.v1 || (r.v1 === best.v1 && r.u1 - r.u0 < best.u1 - best.u0)) best = r;
    const p = U.F.p((best.u0 + best.u1) / 2, best.v1 - 0.7);
    return { x: p[0], z: p[1] };
  }
  nearestShop(filter) {
    const S = SPOTS.park;
    let best = null, bd = 1e9;
    for (const U of this.g.city.units) {
      if (U.kind !== 'shop' || !filter(U) || this.g.shops.mine(U)) continue;
      const d = Math.hypot(U.cx - S.x, U.cz - S.z);
      if (d < bd) {
        bd = d;
        best = U;
      }
    }
    return best;
  }
  nearestGunShop() {
    const S = SPOTS.park;
    const list = Shops.gunShops(this.g.city).filter((U) => !this.g.shops.mine(U));
    list.sort((a, b) => Math.hypot(a.cx - S.x, a.cz - S.z) - Math.hypot(b.cx - S.x, b.cz - S.z));
    // (one that was robbed a moment ago has an empty till: the next one then)
    return list.find((U) => !this.g.shops.closed(U)) || list[0];
  }
  findHouse() {
    const S = SPOTS.park;
    let best = null, bd = 1e9;
    for (const U of this.g.city.units) {
      if (U.kind !== 'home' || U.upper || !U.F || !U.rooms || U.rooms.length < 3 || !U.doors || !U.doors.length) continue;
      if (placeName(U.cx, U.cz) !== 'Mango Heights') continue;
      const d = Math.hypot(U.cx - S.x, U.cz - S.z);
      if (d < bd) {
        bd = d;
        best = U;
      }
    }
    if (best) return best;
    for (const U of this.g.city.units) if (U.kind === 'home' && !U.upper && U.F && U.rooms && U.doors && U.doors.length) return U;
    return null;
  }
  findTower() {
    const S = SPOTS.park;
    let best = null, bs = -1e9;
    for (const U of this.g.city.units) {
      if (U.kind !== 'lobby' || !U.bld || !U.bld.levels || U.bld.levels.length < 4) continue;
      const s = U.bld.levels.length * 60 - Math.hypot(U.cx - S.x, U.cz - S.z);
      if (s > bs) {
        bs = s;
        best = U;
      }
    }
    return best;
  }
  // the safe: in the flat furthest from the lift, in the corner of its back room
  safeSpot(d) {
    const fl = this.g.floors.cur;
    if (!fl) return null;
    if (d.safeFor === fl) return d.safe;
    d.safeFor = fl;
    const lift = fl.corridor.lift || { x: fl.corridor.cx, z: fl.corridor.cz };
    let U = null, bd = -1;
    for (const u of fl.units) {
      if (u.kind !== 'home') continue;
      const dd = Math.hypot(u.cx - lift.x, u.cz - lift.z);
      if (dd > bd) {
        bd = dd;
        U = u;
      }
    }
    if (!U) return (d.safe = null);
    const room = U.rooms.find((r) => r.name === 'bedroom') || U.rooms[U.rooms.length - 1];
    const p = U.F.p(room.u0 + 0.6, room.v1 - 0.55);
    const q = U.F.p(room.u0 + 0.6, room.v1 - 1.55);
    d.safe = { x: p[0], z: p[1], y: U.y, dir: Math.atan2(q[0] - p[0], q[1] - p[1]), U };
    return d.safe;
  }
  nearestPoliceCar() {
    const p = this.pos();
    let best = null, bd = 1e9;
    for (const c of this.g.cars.cars) {
      if (!c.police || c.hidden || c.state === 'wreck') continue;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }
  nearestFighter() {
    const p = this.pos();
    let best = null, bd = 1e9;
    for (const q of this.g.planes.list) {
      if (q.kind !== 'fighter' || q.state === 'off' || q.owner === 'enemy' || q.owner === 'net' || q.air || !q.root.visible) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    return best;
  }
  contactPos(who) {
    const n = this.contacts[who];
    return n.active ? n : SPOTS[(this.cur && this.cur.d.where && this.cur.d.where[who]) || 'park'];
  }
  nearContact(who) {
    const n = this.contacts[who];
    if (!n.active || n.state === 'ko') return false;
    return this.dist(n) < (this.g.car ? 6 : 3.4);
  }

  // ------------------------------------------------------------------ steps that come up again and again
  talk(lines) {
    const st = { done: false };
    st.enter = () => {
      st.done = false;
      this.say(lines, () => (st.done = true));
    };
    st.tick = () => st.done;
    st.text = () => null;
    return st;
  }
  lose(text = 'Lose the cops ⭐') {
    return { text: () => text, tick: () => this.g.police.stars === 0 };
  }
  meet(who, text) {
    return { text: () => text, at: () => this.contactPos(who), tick: () => this.nearContact(who) };
  }
  // drive a car (want() says if the one you are in counts) to the garage, with no police after you
  deliver(d, what, want, car) {
    return {
      text: () => {
        const ok = this.g.car && want();
        if (!ok) return car ? `Get back in ${what()} 🚓` : 'Get back in a car 🚗';
        if (this.g.police.stars > 0) return 'Lose the cops first ⭐';
        return `Bring ${what()} to Flamingo Motors 🦩`;
      },
      at: () => {
        if (!(this.g.car && want())) return car ? car() : null;
        return this.g.police.stars > 0 ? null : GARAGE;
      },
      tick: () => {
        const c = this.g.car;
        if (!c || !want() || this.g.police.stars > 0) return false;
        if (Math.hypot(c.x - GARAGE.x, c.z - GARAGE.z) > 9) return false;
        if (Math.abs(c.v) > 3) {
          if (!d.slowHint) {
            d.slowHint = true;
            this.hint('Stop the car here', 1.6);
          }
          return false;
        }
        // Flamingo's guys take it from here
        this.g.exitCar(true);
        c.mine = false;
        c.siren = false;
        return true;
      },
    };
  }

  // ------------------------------------------------------------------ talking
  // a conversation (you stand still; E, Enter, Space, a click or a tap for the next line)
  say(lines, then) {
    this.dlg = { lines: lines.map(([w, t]) => [w, this.fill(t)]), i: -1, then, shown: 0 };
    // whoever you talk to (main.js turns the camera so that you see both of you)
    let best = null, bd = 9;
    for (const id in this.contacts) {
      const n = this.contacts[id];
      if (!n.active || n.state === 'ko') continue;
      const d = Math.hypot(n.x - this.P.x, n.z - this.P.z);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    this.partner = best;
    this.g.input.release && this.g.input.release();
    this.nextLine();
  }
  nextLine() {
    const D = this.dlg;
    D.i++;
    if (D.i >= D.lines.length) {
      this.dlg = null;
      this.partner = null;
      this.cool = 0.35;
      this.showDialog(null);
      if (D.then) D.then();
      return;
    }
    D.shown = 0;
    const [who] = D.lines[D.i];
    const N = this.nameOf(who);
    this.showDialog(N, '', false);
    this.g.sound.voice(N.male ? 135 : 225, 2);
    for (const id in this.contacts) this.contacts[id].talking = id === who;
  }
  advance() {
    const D = this.dlg;
    if (!D) return;
    const text = D.lines[D.i][1];
    if (D.shown < text.length) D.shown = text.length;
    else this.nextLine();
  }
  showDialog(N, text, radio) {
    const el = this.el.dlg;
    if (!N) {
      el.hidden = true;
      document.body.classList.remove('talking', 'radioing');
      for (const id in this.contacts) this.contacts[id].talking = false;
      this._dlgWho = null;
      return;
    }
    el.hidden = false;
    el.classList.toggle('radio', !!radio);
    document.body.classList.toggle('talking', !radio);
    document.body.classList.toggle('radioing', !!radio);
    if (this._dlgWho !== N.name + radio) {
      this._dlgWho = N.name + radio;
      el.style.setProperty('--c', N.color);
      this.el.dface.textContent = N.emoji;
      this.el.dname.textContent = N.name;
      // (the pop-in animation again for every new speaker)
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
    }
    if (this.el.dtext.textContent !== text) this.el.dtext.textContent = text;
  }
  // over the radio: lines one after another at the top of the screen, while you play on
  radio(lines) {
    for (const [w, t] of lines) this.radioQ.push([w, this.fill(t)]);
  }
  radioStep(dt) {
    if (this.dlg) return; // (a conversation first)
    if (this.radioOn) {
      this.radioT -= dt;
      const [who, text] = this.radioOn;
      const shown = Math.min(text.length, Math.floor((this.radioLen - this.radioT) * 45));
      this.showDialog(this.nameOf(who), text.slice(0, shown), true);
      if (this.radioT > 0) return;
      this.radioOn = null;
      this.showDialog(null);
    }
    if (this.radioQ.length) {
      this.radioOn = this.radioQ.shift();
      this.radioLen = this.radioT = clamp(this.radioOn[1].length * 0.065, 3, 7.5);
      this.g.sound.radio();
    }
  }
  get talking() {
    return !!this.dlg;
  }

  // ------------------------------------------------------------------ the screen
  objective(text) {
    const el = this.el.obj;
    if (!text) {
      if (!el.hidden) {
        el.hidden = true;
        document.body.classList.remove('hasobj');
      }
      this._obj = null;
      return;
    }
    if (el.hidden) {
      el.hidden = false;
      document.body.classList.add('hasobj');
    }
    if (text !== this._obj) {
      const plain = (s) => (s || '').replace(/<[^>]+>.*?<\/[^>]+>/g, '');
      const changed = plain(text) !== plain(this._obj);
      this._obj = text;
      el.innerHTML = text;
      if (changed) {
        el.classList.remove('pop');
        void el.offsetWidth;
        el.classList.add('pop');
      }
    }
  }
  titleCard(n, title) {
    const el = this.el.title;
    el.querySelector('small').textContent = n;
    el.querySelector('b').textContent = title;
    el.hidden = false;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    this.titleT = 3.4;
  }
  resultCard(pass, why, pay, retry) {
    const el = this.el.result;
    el.classList.toggle('fail', !pass);
    el.querySelector('b').textContent = pass ? 'MISSION PASSED!' : 'MISSION FAILED';
    el.querySelector('.why').textContent = why || '';
    el.querySelector('.pay').textContent = pay ? '+$' + pay.toLocaleString('en-US') : '';
    this.el.retry.hidden = !retry;
    this.el.retry.textContent = this.touch ? '↻ Retry mission' : '↻ Retry mission (R)';
    el.hidden = false;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    this.resultT = pass ? 5 : 8;
  }

  // ------------------------------------------------------------------ things in the world
  makeItems(scene) {
    const items = {};
    // the black book: a little black notebook with a red band, turning slowly in the air
    const book = new THREE.Group();
    book.add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.34), new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.6, emissive: 0x220000 })));
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.065, 0.345), new THREE.MeshStandardMaterial({ color: 0xc81e2a, roughness: 0.5, emissive: 0x400000 }));
    band.position.x = 0.07;
    book.add(band);
    items.book = book;
    // the safe: a steel box with a dial and a handle
    const safe = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.35, metalness: 0.8 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.4, metalness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc8a050, roughness: 0.3, metalness: 0.9 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.78, 0.6), steel);
    body.position.y = 0.39;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.64, 0.03), dark);
    door.position.set(0, 0.4, 0.31);
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 20).rotateX(Math.PI / 2), brass);
    dial.position.set(-0.08, 0.46, 0.34);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.04), brass);
    handle.position.set(0.15, 0.4, 0.345);
    safe.add(body, door, dial, handle);
    items.safe = safe;
    for (const k in items) {
      items[k].visible = false;
      items[k].traverse((o) => (o.castShadow = true));
      scene.add(items[k]);
    }
    return items;
  }
  // show one thing (or none) at (x, y, z)
  item(kind, x, y, z, dir = 0) {
    for (const k in this.items) {
      const o = this.items[k];
      o.visible = k === kind;
      if (k === kind) {
        o.position.set(x, y, z);
        o.rotation.y = dir;
        o.userData.y = y;
      }
    }
    this.itemKind = kind;
  }
  // the sign over Flamingo Motors
  makeSign(scene) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#1a0b2e';
    g.fillRect(0, 0, 512, 128);
    g.strokeStyle = '#ff4fa3';
    g.lineWidth = 8;
    g.strokeRect(6, 6, 500, 116);
    g.font = "56px 'Pacifico', cursive";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = '#ff4fa3';
    g.shadowBlur = 18;
    g.fillStyle = '#ffd6ec';
    g.fillText('Flamingo Motors', 256, 62);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide }));
    const S = SPOTS.garage;
    const gy = groundHeight(S.x, S.z);
    m.position.set(S.x, gy + 5.2, S.z + 1.4);
    m.rotation.y = Math.PI;
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.5, metalness: 0.6 });
    const grp = new THREE.Group();
    for (const s of [-3.4, 3.4]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6.2, 8), poleMat);
      p.position.set(S.x + s, gy + 3.1, S.z + 1.45);
      grp.add(p);
    }
    grp.add(m);
    scene.add(grp);
    return grp;
  }

  // ------------------------------------------------------------------ the people of the story
  // whoever the story wants where right now: { who: spot }
  wanted() {
    if (!this.on) return {};
    if (this.cur) return this.cur.d.where || { [this.cur.def.giver]: this.cur.def.spot };
    const M = MISSIONS[this.m];
    return M ? { [M.giver]: M.spot } : {};
  }
  syncContacts() {
    const want = this.wanted();
    const p = this.pos();
    for (const id of ['flamingo', 'ghost', 'ace']) {
      const n = this.contacts[id];
      const spot = want[id] && SPOTS[want[id]];
      // (taking somebody away or moving them: only where you can't see it)
      const far = (s) => Math.hypot(s.x - p.x, s.z - p.z) > 45;
      if (!spot) {
        if (n.active && (far(n) || !this.on)) this.g.people.despawn(n);
        n.spot = null;
        continue;
      }
      if (!n.active || (n.spot !== spot && far(spot) && far(n))) {
        this.place(n, spot);
        continue;
      }
      // nobody hurts the people of the story for long (they shrug it off and go back to their spot)
      n.hp = 1e6;
      if (n.state !== 'story' && n.state !== 'off') {
        n.backT = (n.backT || 0) + 1 / 60;
        if (n.backT > 2.5 && n.state !== 'ko') {
          n.state = 'story';
          n.backT = 0;
        }
      }
      if (n.state === 'ko' && far(n)) this.place(n, spot);
      if (Math.hypot(n.x - spot.x, n.z - spot.z) > 2 && far(n) && far(spot)) this.place(n, spot);
    }
  }
  place(n, spot) {
    this.g.people.placeOut(n, spot.x, spot.z, spot.dir, 'story');
    n.home = spot;
    n.spot = spot;
    n.greeted = false;
    n.hp = 1e6;
  }

  // ------------------------------------------------------------------ Victor
  // Flamingo's pink sports car, in front of the garage
  pinkCar() {
    const cars = this.g.cars;
    let c = this.pink;
    if (!c || c.hidden || c.state === 'wreck' || c.state === 'player') {
      if (!c || c.state === 'player') c = cars.makeCar(3, '#ff6eb8') || cars.cars.find((o) => o.state === 'parked' && !o.police && !o.hidden && !o.own && !o.show && !o.noSteal);
      if (!c) return null;
      this.pink = c;
    }
    cars.paintCar(c, '#ff6eb8');
    cars.repair(c);
    if (c.hidden) cars.show(c);
    Object.assign(c, { x: GARAGE.x + 4, z: GARAGE.z + 3.2, h: -Math.PI / 2, v: 0, state: 'parked', mine: true, hidden: false, dirty: true, fromTraffic: false, brake: 0 });
    c.y = groundHeight(c.x, c.z);
    return c;
  }
  // The Shark's black SUV, somewhere out of sight, driving away from you
  victorCar() {
    const cars = this.g.cars, p = this.pos();
    let c = this.vCar;
    if (!c) {
      c = cars.makeCar(2, '#141416') || cars.cars.find((o) => o.state === 'parked' && !o.police && !o.hidden && !o.own && !o.show && o !== this.pink);
      this.vCar = c;
    }
    cars.paintCar(c, '#141416');
    cars.repair(c);
    if (c.hidden) cars.show(c);
    // an intersection 250-400 m away
    let best = null, bs = -1e9;
    for (let i = 0; i <= NX; i++)
      for (let j = 0; j <= NZ; j++) {
        const x = roadX(i), z = roadZ(j), dd = Math.hypot(x - p.x, z - p.z);
        const s = -Math.abs(dd - 300) + Math.random() * 60;
        if (s > bs) {
          bs = s;
          best = [i, j];
        }
      }
    const V = { node: best, prev: null, stuckT: 0, backT: 0 };
    V.next = this.nextNode(V, best, null);
    const x = roadX(best[0]), z = roadZ(best[1]);
    const h = Math.atan2(roadX(V.next[0]) - x, roadZ(V.next[1]) - z);
    Object.assign(c, { x: x + Math.cos(h) * 1.75, z: z - Math.sin(h) * 1.75, h, v: 8, state: 'mission', hidden: false, mine: false, noSteal: true, armor: 0.45, police: false, siren: false, dirty: true, path: null, fromTraffic: false });
    c.y = groundHeight(c.x, c.z);
    c.V = V;
    return c;
  }
  // the next intersection: away from you, never back the way it came
  nextNode(V, at, from) {
    const p = this.pos();
    let best = null, bs = -1e9;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = at[0] + di, j = at[1] + dj;
      if (i < 0 || i > NX || j < 0 || j > NZ) continue;
      if (from && i === from[0] && j === from[1]) continue;
      const s = Math.hypot(roadX(i) - p.x, roadZ(j) - p.z) + Math.random() * 90;
      if (s > bs) {
        bs = s;
        best = [i, j];
      }
    }
    return best || from;
  }
  // Victor drives (with the same physics as your car)
  driveVictor(c, dt) {
    const V = c.V;
    if (!V || c.state !== 'mission') return;
    const tx0 = roadX(V.next[0]), tz0 = roadZ(V.next[1]);
    const fx = roadX(V.node[0]), fz = roadZ(V.node[1]);
    const hd = Math.atan2(tx0 - fx, tz0 - fz);
    // keep to the right-hand lane
    const tx = tx0 + Math.cos(hd) * 1.75, tz = tz0 - Math.sin(hd) * 1.75;
    const dist = Math.hypot(tx0 - c.x, tz0 - c.z);
    if (dist < 8) {
      V.prev = V.node;
      V.node = V.next;
      V.next = this.nextNode(V, V.node, V.prev);
    }
    // look further ahead when far from the corner
    const want = Math.atan2(tx - c.x, tz - c.z);
    const dh = wrapAngle(want - c.h);
    const inp = this._vin || (this._vin = { throttle: 0, brake: 0, steer: 0, handbrake: false, maxV: 30 });
    if (V.backT > 0) {
      // stuck against something: back up with the wheels turned the other way
      V.backT -= dt;
      Object.assign(inp, { throttle: 0, brake: 1, steer: clamp(dh * 3, -1, 1), handbrake: false });
    } else {
      // slow down for the corners
      const turnAhead = Math.abs(wrapAngle(Math.atan2(roadX(this.peek(V)[0]) - tx0, roadZ(this.peek(V)[1]) - tz0) - hd));
      const slow = dist < 30 && turnAhead > 0.5 && c.v > 13;
      Object.assign(inp, { throttle: slow ? 0 : 1, brake: slow ? 0.6 : 0, steer: clamp(-dh * 2.4, -1, 1), handbrake: false });
      if (Math.abs(dh) > 1.2 && c.v > 8) inp.brake = 0.8;
      V.stuckT = Math.abs(c.v) < 1.5 ? V.stuckT + dt : 0;
      if (V.stuckT > 1.1) {
        V.stuckT = 0;
        V.backT = 1.3;
      }
    }
    this.g.cars.playerDrive(c, dt, inp, {});
    c.state = 'mission';
  }
  peek(V) {
    // the intersection after the next one (only for slowing down; chosen for real when it gets there)
    if (!V.after || V.afterFor !== V.next) {
      V.afterFor = V.next;
      V.after = this.nextNode(V, V.next, V.node);
    }
    return V.after;
  }
  // the car is done for: Victor jumps out and runs
  victorOut(c) {
    c.state = 'parked';
    c.v = 0;
    const n = this.contacts.victor;
    const lx = Math.cos(c.h), lz = -Math.sin(c.h);
    this.g.people.placeOut(n, c.x + lx * (c.m.W / 2 + 0.9), c.z + lz * (c.m.W / 2 + 0.9), c.h + Math.PI / 2, 'flee');
    this.g.city.collide(n, 0.3, n.y);
    n.hp = 140;
    n.scared = true;
    n.cool = 0;
    this.victorRun(n);
    return n;
  }
  victorRun(n) {
    if (n.state === 'ko' || n.state === 'off') return;
    const p = this.pos();
    // (shot, punched or tripped: up again and away)
    if (!['flee', 'stumble', 'down', 'ko'].includes(n.state)) n.state = 'flee';
    n.fx = p.x;
    n.fz = p.z;
    n.t = 5;
    n.scared = true;
    n.vtalk = (n.vtalk || 0) - 1 / 60;
    if (n.vtalk <= 0 && this.dist(n) < 25) {
      n.vtalk = 4 + Math.random() * 3;
      this.g.people.say(n, pick(['You\'ll never catch me!', 'Do you know who I am?!', 'Somebody stop this lunatic!', 'I own this town!', 'My lawyers will hear about this!']), 2.6);
    }
  }
  victorGone(d, passed) {
    const n = this.contacts.victor;
    if (n.active) {
      if (passed) this.later.push({ t: 25, fn: () => n.active && this.g.people.despawn(n) });
      else this.g.people.despawn(n);
    }
    const c = this.vCar;
    if (c && !passed && c.state !== 'player') {
      this.g.cars.hide(c);
    } else if (c && c.state === 'mission') c.state = 'parked';
  }
  // your car into Victor's: it hurts his car
  onRam(o, v) {
    if (!this.cur || o !== this.vCar || o.state === 'wreck' || v < 5) return;
    if ((this.ramT || 0) > this.time) return;
    this.ramT = this.time + 0.35;
    this.g.cars.damage(o, (v - 3) * 2.6);
    this.g.sound.crash(v);
  }

  // ------------------------------------------------------------------ running the story
  setMode(on) {
    this.on = on;
    if (!on) this.abort();
    this.syncContacts();
    document.body.classList.toggle('story', on);
  }
  begin(i, retry = false) {
    const M = MISSIONS[i];
    if (!M) return;
    this.abort();
    const d = {};
    const spec = M.run(this, d);
    this.cur = { def: M, idx: i, d, spec, steps: spec.steps, i: -1 };
    this.titleCard(`Mission ${i + 1}`, M.title);
    this.g.sound.sting();
    const go = () => {
      if (this.cur && this.cur.d === d) this.step(0);
    };
    if (retry) go();
    else this.say(spec.intro, go);
  }
  step(i) {
    const C = this.cur;
    C.i = i;
    if (i >= C.steps.length) return this.pass();
    const st = C.steps[i];
    if (st.enter) st.enter();
  }
  pass() {
    const C = this.cur;
    const M = C.def;
    this.cleanup(true);
    this.cur = null;
    this.g.arsenal.addCash(M.pay);
    this.g.arsenal.save();
    this.m = Math.max(this.m, C.idx + 1);
    store(KEY, { m: this.m });
    this.g.sound.fanfare();
    this.resultCard(true, M.final ? 'The Shark is finished. Thanks for playing! 🌴' : M.title, M.pay, false);
    if (C.spec.outro) this.later.push({ t: 2.6, fn: () => this.radio(C.spec.outro) });
    if (M.final) {
      this.g.police.clearAll();
      this.later.push({ t: 14, fn: () => this.hint('🌴 The story is over – Palmera Bay is all yours. Have fun!', 5) });
    }
  }
  fail(why) {
    const C = this.cur;
    if (!C) return;
    this.cleanup(false);
    this.cur = null;
    this.retryAt = C.idx;
    this.g.sound.failTone();
    this.resultCard(false, why, 0, true);
  }
  // you went down or got busted: no "mission failed", the mission waits until you are back on your feet
  // (main.js calls restart() then)
  interrupt() {
    const i = this.cur ? this.cur.idx : this.retryAt;
    if (i < 0) return;
    this.cleanup(false);
    this.cur = null;
    this.clearRetry();
    this.restartAt = i;
  }
  // back from the hospital or the police station: the mission from the start (false: there was none)
  restart() {
    const i = this.restartAt;
    this.restartAt = -1;
    if (i < 0 || !this.on || this.cur) return false;
    this.g.player.hp = 100;
    this.replay(i);
    return true;
  }
  clearRetry() {
    if (this.retryAt < 0) return;
    this.retryAt = -1;
    this.el.result.hidden = true;
    this.resultT = 0;
  }
  // the button (or R) after a failed mission
  retry() {
    // (not in handcuffs and not while you are down: that would cut the scene off halfway)
    if (this.retryAt < 0 || this.cur || this.g.player.dead || this.g.police.busting > 0) return;
    const i = this.retryAt;
    this.clearRetry();
    this.replay(i);
  }
  // back to where you got the job, and straight on with it (no talking this time)
  replay(i) {
    const S = SPOTS[MISSIONS[i].spot];
    // (nobody goes on talking about the last try)
    this.radioQ = [];
    if (this.radioOn) {
      this.radioOn = null;
      this.showDialog(null);
    }
    this.g.police.clearAll();
    // (a step in front of them, facing them)
    this.g.teleport(S.x + Math.sin(S.dir) * 3, S.z + Math.cos(S.dir) * 3, S.dir + Math.PI);
    this.syncContacts();
    this.begin(i, true);
  }
  // stop the mission (main menu, free mode, starting over)
  abort() {
    this.restartAt = -1;
    this.clearRetry();
    if (!this.cur) return;
    this.cleanup(false);
    this.cur = null;
  }
  cleanup(passed) {
    const C = this.cur;
    if (!C) return;
    if (C.spec.cleanup) C.spec.cleanup(passed);
    this.item(null);
    this.g.ui.robbery(0);
    this.objective(null);
    this.target.visible = this.small.visible = false;
    if (this.dlg) {
      this.dlg = null;
      this.partner = null;
      this.showDialog(null);
    }
  }
  reset() {
    this.abort();
    this.m = 0;
    store(KEY, { m: 0 });
    this.syncContacts();
  }

  // ------------------------------------------------------------------ hooks from main.js
  onGrab(U) {
    if (this.cur && this.cur.spec.onGrab) this.cur.spec.onGrab(U);
  }
  onRobbed(U) {
    if (this.cur && this.cur.spec.onRobbed) this.cur.spec.onRobbed(U);
  }
  onWasted() {
    this.interrupt();
  }
  onBusted() {
    this.interrupt();
  }
  // E: what you can do here for the story (null: nothing)
  interact() {
    if (!this.on || this.dlg || this.cool > 0) return null;
    const C = this.cur;
    if (C) {
      const st = C.i >= 0 ? C.steps[C.i] : null;
      return st && st.act ? st.act() : null;
    }
    const M = MISSIONS[this.m];
    if (!M) return null;
    const n = this.contacts[M.giver];
    if (!n.active || n.state === 'ko' || this.g.car || this.g.plane) return null;
    if (Math.hypot(n.x - this.P.x, n.z - this.P.z) > 2.8 || Math.abs(n.y - this.P.y) > 1.5) return null;
    return { text: `Talk to ${CAST[M.giver].name} ${CAST[M.giver].emoji}`, run: () => this.begin(this.m) };
  }

  // what you carry for the mission (shown in your bag)
  carrying() {
    const C = this.cur, d = C && C.d;
    if (!C) return [];
    if (C.def.id === 'house' && d.got) return [{ name: 'Black book', emoji: '📕', desc: 'for Ghost' }];
    if (C.def.id === 'penthouse' && d.crack >= 4) return [{ name: "Hawk's keycard", emoji: '💳', desc: 'for Ace' }];
    return [];
  }

  // ------------------------------------------------------------------ every frame
  update(dt, live) {
    this.time += dt;
    this.cool -= dt;
    for (let i = this.later.length - 1; i >= 0; i--) {
      const L = this.later[i];
      L.t -= dt;
      if (L.t <= 0) {
        this.later.splice(i, 1);
        L.fn();
      }
    }
    if (this.titleT > 0) {
      this.titleT -= dt;
      if (this.titleT <= 0) this.el.title.hidden = true;
    }
    if (this.resultT > 0) {
      this.resultT -= dt;
      if (this.resultT <= 0) {
        this.el.result.hidden = true;
        this.retryAt = -1;
      }
    }
    if (this.retryAt >= 0 && live && this.g.input.hit('KeyR') && !this.g.plane) this.retry();
    // the conversation: letters appear one by one; E (and friends) for the next line
    const D = this.dlg;
    if (D) {
      const text = D.lines[D.i][1];
      D.shown = Math.min(text.length, D.shown + dt * 45);
      this.showDialog(this.nameOf(D.lines[D.i][0]), text.slice(0, Math.floor(D.shown)), false);
      if (this.g.input.hit('KeyE', 'Enter', 'Space', 'Mouse0', 'btn:act')) this.advance();
    }
    this.radioStep(dt);
    if (!this.on) {
      for (const id in this.beams) this.beams[id].visible = false;
      this.target.visible = this.small.visible = false;
      this.objective(null);
      return;
    }
    this.syncContacts();
    // the mission
    const C = this.cur;
    let at = null;
    if (C && C.i >= 0 && !this.dlg && live) {
      const why = C.spec.check && C.spec.check();
      if (why) return this.fail(why);
      for (let k = 0; k < 4 && this.cur === C; k++) {
        const st = C.steps[C.i];
        if (!st.tick(dt)) break;
        this.step(C.i + 1);
        if (this.cur !== C || this.dlg) break;
      }
    }
    if (this.cur && this.cur === C && C.i >= 0 && !this.dlg) {
      const st = C.steps[C.i];
      at = st && st.at ? st.at() : null;
      let text = st && st.text ? st.text() : null;
      if (text && at && !at.indoor) {
        const dd = this.dist(at);
        if (dd > 40) text += ` <span class="n">${dd < 1000 ? Math.round(dd / 10) * 10 + ' m' : (dd / 1000).toFixed(1) + ' km'}</span>`;
      }
      this.objective(text);
    } else if (!this.cur) this.objective(null);
    else if (this.dlg) this.objective(null);
    // the yellow beam where you have to go
    const tb = this.target, sb = this.small;
    if (at && !this.dlg) {
      const big = !at.indoor && !(at.root && at.air);
      const B = big ? tb : sb;
      (big ? sb : tb).visible = false;
      const y = at.y !== undefined ? at.y : groundHeight(at.x, at.z);
      B.position.set(at.x, y, at.z);
      B.visible = big ? this.dist(at) > 6 : true;
      pulseBeam(B, this.time);
    } else tb.visible = sb.visible = false;
    this.at = at;
    // the beams over whoever has the next job
    const M = !this.cur ? MISSIONS[this.m] : null;
    for (const id in this.beams) {
      const b = this.beams[id], n = this.contacts[id];
      // (gone when you are right there: they are easy to see then)
      const show = M && M.giver === id && n.active && !this.dlg && this.dist(n) > 4.5;
      b.visible = !!show;
      if (show) {
        b.position.set(n.x, n.y, n.z);
        pulseBeam(b, this.time);
      }
    }
    // the book turns in the air
    if (this.itemKind === 'book') {
      const o = this.items.book;
      o.rotation.y += dt * 1.6;
      o.position.y = o.userData.y + Math.sin(this.time * 2.2) * 0.06;
    }
  }

  // the map: whoever has the next job, and where to go
  marks() {
    const out = [];
    if (!this.on) return out;
    const M = !this.cur ? MISSIONS[this.m] : null;
    if (M) {
      const n = this.contacts[M.giver];
      const s = n.active ? n : SPOTS[M.spot];
      out.push({ x: s.x, z: s.z, icon: CAST[M.giver].emoji });
    }
    if (this.at) out.push({ x: this.at.x, z: this.at.z, dot: YELLOW, big: true });
    return out;
  }

  // for the title screen: how far you are
  progress() {
    return { done: this.m, total: MISSIONS.length, next: MISSIONS[this.m] ? MISSIONS[this.m].title : null, nextN: this.m + 1 };
  }
}
