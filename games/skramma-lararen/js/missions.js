// Small missions that keep coming: always three at a time, each with a reward.
import { world } from './world.js';
import { LEVEL_NAMES } from './map.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];

// Each template makes a mission: { text, goal, reward, test(ev) -> true when the event counts }
function templates(ctx) {
  const staff = ctx.staff;
  return [
    {
      id: 'scare-person',
      make() {
        const s = pick(staff.filter((x) => x.def.role !== 'principal' || ctx.tenths() > 20));
        const reward = s.def.role === 'principal' ? 500 : s.def.role === 'vp' ? 350 : 250;
        return { text: `Skräm ${s.def.name}`, goal: 1, reward, test: (e) => e.type === 'scare' && e.staff === s };
      },
    },
    {
      id: 'scare-kind',
      make() {
        const k = pick([
          ['corner', 'Gör en hörnskräck (dyk upp runt ett hörn)'],
          ['locker', 'Hoppa ut ur ett skåp på någon'],
          ['sneak', 'Smyg fram och skräm någon bakifrån'],
          ['distracted', 'Skräm någon som är mitt i jobbet'],
        ]);
        return { text: k[1], goal: 1, reward: 300, test: (e) => e.type === 'scare' && (e.kind === k[0] || (k[0] === 'locker' && e.kind === 'wc')) };
      },
    },
    {
      id: 'prank',
      make() {
        return pick([
          { text: 'Lägg en prutt-kudde som någon sätter sig på', goal: 1, reward: 350, test: (e) => e.type === 'prank' && e.kind === 'whoopee' },
          { text: 'Häll salt i kaffet i lärarrummet', goal: 1, reward: 350, test: (e) => e.type === 'prank' && e.kind === 'salt' },
        ]);
      },
    },
    {
      id: 'visit',
      make() {
        const rooms = world.rooms.filter((r) => !['wc', 'stairs', 'lobby', 'storage'].includes(r.type) && r.level !== ctx.level());
        const r = pick(rooms);
        return { text: `Ta dig till ${r.name} (${LEVEL_NAMES[r.level]})`, goal: 1, reward: 200, test: (e) => e.type === 'room' && e.room === r, room: r };
      },
    },
    {
      id: 'jump',
      make() {
        return { text: 'Skräm någon mitt i ett hopp', goal: 1, reward: 350, test: (e) => e.type === 'scare' && e.airborne };
      },
    },
    {
      id: 'combo',
      make() {
        return { text: 'Gör en kombo ×2 (två skrämslar i rad)', goal: 1, reward: 400, test: (e) => e.type === 'scare' && e.combo >= 2 };
      },
    },
    {
      id: 'escape',
      make() {
        return { text: 'Bli jagad – och kom undan', goal: 1, reward: 300, test: (e) => e.type === 'escape' };
      },
    },
    {
      id: 'crayon',
      make() {
        return { text: 'Hitta en guldkrita', goal: 1, reward: 250, test: (e) => e.type === 'crayon' };
      },
    },
    {
      id: 'hide',
      make() {
        return { text: 'Göm dig 2 gånger', goal: 2, reward: 150, test: (e) => e.type === 'hide' };
      },
    },
    {
      id: 'big',
      make() {
        return { text: 'Välta något stort (skelett, akvarium, plint …)', goal: 1, reward: 650, test: (e) => e.type === 'knock' && e.size === 'large' };
      },
    },
    {
      id: 'students',
      make() {
        return { text: 'Skräm 3 elever', goal: 3, reward: 250, test: (e) => e.type === 'student' };
      },
    },
    {
      id: 'yard',
      make() {
        return { text: 'Spring ut på skolgården', goal: 1, reward: 150, test: (e) => e.type === 'yard' };
      },
    },
    {
      id: 'girls',
      make() {
        return { text: 'Smyg in i fel omklädningsrum (tjejernas!)', goal: 1, reward: 300, test: (e) => e.type === 'intrude' };
      },
    },
    {
      id: 'disguise',
      make() {
        return pick([
          { text: 'Byt om med en gympapåse i ett omklädningsrum', goal: 1, reward: 250, test: (e) => e.type === 'disguise' },
          { text: 'Skräm en lärare medan du är förklädd i gympakläder', goal: 1, reward: 400, test: (e) => e.type === 'scare' && e.disguised },
        ]);
      },
    },
    {
      id: 'match-win',
      make() {
        return pick([
          { text: 'Vinn en match mot eleverna (fotboll eller basket)', goal: 1, reward: 400, test: (e) => e.type === 'match' && e.won },
          { text: 'Vinn en fotbollsmatch mot eleverna', goal: 1, reward: 450, test: (e) => e.type === 'match' && e.won && e.sport === 'football' },
          { text: 'Vinn en basketmatch mot eleverna', goal: 1, reward: 450, test: (e) => e.type === 'match' && e.won && e.sport === 'basket' },
        ]);
      },
    },
    {
      id: 'match-goal',
      make() {
        return pick([
          { text: 'Gör ett mål i en fotbollsmatch', goal: 1, reward: 250, test: (e) => e.type === 'match-goal' && e.sport === 'football' },
          { text: 'Sätt 3 korgar i basket', goal: 3, reward: 300, test: (e) => e.type === 'match-goal' && e.sport === 'basket' },
          { text: 'Sätt en trepoängare i basket', goal: 1, reward: 300, test: (e) => e.type === 'match-goal' && e.three },
        ]);
      },
    },
    {
      id: 'scare-n',
      make() {
        return { text: 'Skräm 3 olika personer', goal: 3, reward: 450, seen: new Set(), test(e) {
          if (e.type !== 'scare' || this.seen.has(e.staff)) return false;
          this.seen.add(e.staff);
          return true;
        } };
      },
    },
  ];
}

export class Missions {
  constructor(ctx, onDone) {
    this.ctx = ctx;
    this.onDone = onDone;
    this.list = [];
    this.done = 0;
  }
  reset() {
    this.list = [];
    this.done = 0;
    while (this.list.length < 3) this.add();
  }
  add() {
    const used = new Set(this.list.map((m) => m.tid));
    const options = templates(this.ctx).filter((t) => !used.has(t.id));
    const t = pick(options);
    const m = t.make();
    m.tid = t.id;
    m.count = 0;
    m.fresh = true;
    m.id = Math.random().toString(36).slice(2);
    this.list.push(m);
  }
  // Something happened in the game.
  event(e) {
    for (const m of [...this.list]) {
      if (m.completed || !m.test(e)) continue;
      m.count++;
      if (m.count >= m.goal) {
        m.completed = true;
        this.done++;
        this.onDone(m);
        setTimeout(() => {
          const i = this.list.indexOf(m);
          if (i >= 0) {
            this.list.splice(i, 1);
            this.add();
          }
        }, 1800);
      }
    }
  }
}
