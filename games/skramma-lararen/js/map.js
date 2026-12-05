// The school, copied from the four hand-drawn floor plans.
//
// Units are metres. x runs west → east, z runs north → south.
// Page 1 of the drawings (floor 2 and 3) has north at the top of the page,
// page 2 (floor 0 and the first floor) has north to the right. Read that way,
// every staircase on one drawing lands in the matching staircase on the next:
//   floor 0 "Stairs to floor 1"   → floor 1 "Stairs from entrance"   (north-east)
//   floor 1 "Stairs to floor 2"   → floor 2 "Stairs from floor 1"    (north-west)
//   floor 2 "Stairs from floor 1" → floor 3 "Stairs from floor 2"    (north-west, continues up)
//   floor 2 "Stairs to floor 3"   → floor 3 "Stairs to floor 4"      (south-west, continues up)
// The north-west corners of both building parts line up.
//
// Things the drawings do not show and that are filled in here:
//   * the canteen at the bottom of floor 2's "Stairs to canteen" (one room under floor 2),
//   * floor 4 and the far end of the Carl Larsson staircase (closed gates),
//   * where exactly the doors are,
//   * the schoolyard north of the two entrances (see YARD below).

export const LEVEL_H = 3.6;
export const LEVELS = 4;
export const CELL = 0.25;
export const OX = -1;
export const OZ = -29;
export const NX = 248; // covers x -1 … 61
export const NZ = 332; // covers z -29 … 54 (the schoolyard is north of z = 0)

export const LEVEL_NAMES = ['Våning 0', 'Våning 1', 'Våning 2', 'Våning 3'];

// Area that has a floor on every level. [x0, z0, x1, z1]
export const FOOTPRINTS = [
  [[0, 0, 30, 46], [0, 46, 12, 52.75]],
  [[0, 0, 30, 46], [34, 35.75, 58, 50], [45.5, 29.5, 48.5, 35.75]],
  [[0, 0, 60, 37]],
  [[0, 0, 60, 37]],
];

// Name of the open hall on each level (everything that is not a room).
export const HALL_NAMES = ['Korridoren', 'Stora hallen', 'Hallen', 'Hallen'];

// type decides furniture, floor and wall colours.
// doors: [axis, line, centre, width] – 'x' = door in a wall running north-south at x = line,
//                                       'z' = door in a wall running east-west at z = line.
export const ROOMS = [
  // ---------------------------------------------------------------- floor 0 (under the first floor)
  { id: 'v0-carl', level: 0, name: 'Carl Larsson-trappan', type: 'stairs', rects: [[0, 46, 7, 52.75]], doors: [['z', 46, 3.5, 2]] },
  { id: 'v0-hemk', level: 0, name: 'Hemkunskap', type: 'homeec', rects: [[7, 46, 12, 52.75]], doors: [['x', 7, 49, 1.25]] },
  { id: 'v0-mat', level: 0, name: 'Materialrum', type: 'storage', rects: [[7, 42.75, 15.25, 46]], doors: [['x', 7, 44.5, 1.25]] },
  { id: 'v0-boys', level: 0, name: 'Omklädningsrum killar', type: 'changing', rects: [[7, 36.25, 15.25, 42.75], [15.25, 36.25, 21.75, 46]], doors: [['x', 7, 39.5, 1.5], ['z', 36.25, 18.5, 1.5], ['x', 21.75, 41, 1.5]] },
  { id: 'v0-gym', level: 0, name: 'Gympasalen', type: 'gym', rects: [[7, 13.25, 21.75, 36.25]], doors: [['x', 7, 24.75, 2.5], ['x', 21.75, 24.75, 2.5]] },
  { id: 'v0-girls', level: 0, name: 'Omklädningsrum tjejer', type: 'changing', rects: [[12.75, 0, 21.75, 13.25], [7, 9, 12.75, 13.25]], doors: [['x', 7, 11.1, 1.5], ['z', 13.25, 17, 1.5], ['x', 21.75, 6.5, 1.5]] },
  { id: 'v0-vmat', level: 0, name: 'Materialrum för slöjd', type: 'storage', rects: [[7, 0, 12.75, 9]], doors: [['x', 7, 4.5, 1.25]] },

  // ---------------------------------------------------------------- floor 1 (first floor) + canteen
  { id: 'v1-t2', level: 1, name: 'Trappa till våning 2', type: 'stairs', rects: [[0, 0, 7.25, 19]], doors: [['z', 19, 4.5, 3], ['x', 7.25, 15, 3]] },
  { id: 'v1-te', level: 1, name: 'Trappa från entrén', type: 'stairs', rects: [[20.5, 0, 30, 18.5]], doors: [['x', 20.5, 12.5, 4], ['z', 18.5, 24.5, 4]] },
  { id: 'v1-no2', level: 1, name: 'NO-sal 2', type: 'science', rects: [[0, 26.25, 8.5, 32.25]], doors: [['x', 8.5, 29.25, 1.5]] },
  { id: 'v1-tra', level: 1, name: 'Träslöjd', type: 'woodwork', rects: [[0, 32.25, 8.5, 40.75]], doors: [['x', 8.5, 35, 1.5]] },
  { id: 'v1-mask', level: 1, name: 'Maskinrum', type: 'machine', rects: [[0, 40.75, 8.5, 46]], doors: [['z', 40.75, 4.25, 1.25]] },
  { id: 'v1-mat', level: 1, name: 'Materialrum', type: 'storage', rects: [[8.5, 37.25, 16.25, 46]], doors: [['z', 37.25, 12.25, 1.25]] },
  { id: 'v1-no1', level: 1, name: 'NO-sal 1', type: 'science', rects: [[16.25, 37.25, 30, 46]], doors: [['z', 37.25, 19.5, 1.5], ['z', 37.25, 27, 1.5]] },
  { id: 'v1-matsal', level: 1, name: 'Matsalen', type: 'canteen', rects: [[34, 35.75, 58, 50]], doors: [['z', 35.75, 47.125, 2.75]] },
  { id: 'v1-tm', level: 1, name: 'Trappa till matsalen', type: 'stairs', rects: [[45.5, 29.5, 48.5, 35.75]], doors: [], nowalls: true },

  // ---------------------------------------------------------------- floor 2
  { id: 'v2-ta', level: 2, name: 'Trappa från våning 1', type: 'stairs', rects: [[0, 0, 11.5, 11.25]], doors: [['x', 11.5, 3, 1.75], ['x', 11.5, 9.5, 1.75], ['z', 11.25, 7.5, 2]] },
  { id: 'v2-lob', level: 2, name: 'Trapphallen', type: 'lobby', rects: [[0, 11.25, 11.5, 25.75]], doors: [['x', 11.5, 18.5, 9]] },
  { id: 'v2-tb', level: 2, name: 'Trappa till våning 3', type: 'stairs', rects: [[0, 25.75, 11.5, 37]], doors: [['z', 25.75, 8.5, 2], ['x', 11.5, 31, 1.75]] },
  { id: 'v2-pascal', level: 2, name: 'Kinder "Pascal"', type: 'kinder', rects: [[16.25, 0, 27.25, 11.75]], doors: [['z', 11.75, 19.6, 1.75]] },
  { id: 'v2-wc1', level: 2, name: 'WC', type: 'wc', rects: [[16.25, 8, 18.25, 11.75]], doors: [['z', 11.75, 17.25, 1]] },
  { id: 'v2-wc2', level: 2, name: 'WC', type: 'wc', rects: [[21, 8, 23.25, 11.75]], doors: [['z', 11.75, 22.125, 1]] },
  { id: 'v2-4a', level: 2, name: '4A', type: 'classroom', rects: [[27.25, 0, 31.75, 11.75]], doors: [['z', 11.75, 29.5, 1.5]] },
  { id: 'v2-3b', level: 2, name: '3B', type: 'classroom', rects: [[31.75, 0, 36.25, 11.75]], doors: [['z', 11.75, 34, 1.5]] },
  { id: 'v2-2b', level: 2, name: '2B', type: 'classroom', rects: [[36.25, 0, 42.75, 11.75]], doors: [['z', 11.75, 39.5, 1.5]] },
  { id: 'v2-2a', level: 2, name: '2A', type: 'classroom', rects: [[42.75, 0, 50, 11.75]], doors: [['z', 11.75, 46.375, 1.5]] },
  { id: 'v2-1b', level: 2, name: '1B', type: 'classroom', rects: [[50, 0, 60, 11.75]], doors: [['z', 11.75, 52.375, 1.5]] },
  { id: 'v2-mote', level: 2, name: 'Mötesrum', type: 'meeting', rects: [[54.75, 11.75, 60, 27.75]], doors: [['x', 54.75, 19.75, 1.5]] },
  { id: 'v2-1a', level: 2, name: '1A / Kinder "Molnet"', type: 'kinder', rects: [[50, 27.75, 60, 37]], doors: [['z', 27.75, 52.375, 1.5]] },
  { id: 'v2-3a', level: 2, name: '3A', type: 'classroom', rects: [[16.25, 28, 25.75, 37]], doors: [['z', 28, 21, 1.5]] },
  { id: 'v2-solen', level: 2, name: 'Kinder "Solen"', type: 'kinder', rects: [[28.25, 28, 37.75, 33]], doors: [['z', 28, 33, 1.5]] },
  { id: 'v2-bitr', level: 2, name: 'Biträdande rektor', type: 'office', rects: [[28.25, 33, 37.75, 37]], doors: [['x', 28.25, 35, 1.25]] },
  { id: 'v2-virvel', level: 2, name: 'Kinder "Virvelvinden"', type: 'kinder', rects: [[37.75, 28, 44.25, 37]], doors: [['z', 28, 41, 1.5]] },
  { id: 'v2-tm', level: 2, name: 'Trappa till matsalen', type: 'stairs', rects: [[44.25, 28, 50, 37]], doors: [['z', 28, 47.125, 2.5]] },

  // ---------------------------------------------------------------- floor 3
  { id: 'v3-ta', level: 3, name: 'Trappa från våning 2', type: 'stairs', rects: [[0, 0, 11, 14]], doors: [['x', 11, 11, 1.75], ['z', 14, 6, 2]] },
  { id: 'v3-lob', level: 3, name: 'Trapphallen', type: 'lobby', rects: [[0, 14, 11, 26]], doors: [['x', 11, 20, 8]] },
  { id: 'v3-tb', level: 3, name: 'Trappa till våning 4', type: 'stairs', rects: [[0, 26, 11, 37]], doors: [['z', 26, 2.75, 1.75], ['z', 26, 9, 1.75]] },
  { id: 'v3-wc0', level: 3, name: 'WC', type: 'wc', rects: [[11, 0, 15.75, 3.25]], doors: [['z', 3.25, 13.375, 1]] },
  { id: 'v3-lar', level: 3, name: 'Lärarrummet', type: 'staff', rects: [[15.75, 0, 21.5, 7.75]], doors: [['z', 7.75, 18.625, 1.5]] },
  { id: 'v3-wc1', level: 3, name: 'WC', type: 'wc', rects: [[21.5, 0, 23.5, 5.75]], doors: [['z', 5.75, 22.5, 1]] },
  { id: 'v3-wc2', level: 3, name: 'WC', type: 'wc', rects: [[23.5, 0, 25.5, 5.75]], doors: [['z', 5.75, 24.5, 1]] },
  { id: 'v3-wc3', level: 3, name: 'WC', type: 'wc', rects: [[25.5, 0, 27.5, 5.75]], doors: [['z', 5.75, 26.5, 1]] },
  { id: 'v3-wc4', level: 3, name: 'WC', type: 'wc', rects: [[27.5, 0, 29.5, 5.75]], doors: [['z', 5.75, 28.5, 1]] },
  { id: 'v3-stud', level: 3, name: 'Studierummet', type: 'library', rects: [[29.5, 0, 36.25, 7.5]], doors: [['z', 7.5, 32.875, 1.5]] },
  { id: 'v3-6b', level: 3, name: '6B', type: 'classroom', rects: [[36.25, 0, 44.25, 7.75]], doors: [['z', 7.75, 40.25, 1.5]] },
  { id: 'v3-7b', level: 3, name: '7B', type: 'classroom', rects: [[44.25, 0, 51.75, 7.75]], doors: [['z', 7.75, 48, 1.5]] },
  { id: 'v3-5a', level: 3, name: '5A', type: 'classroom', rects: [[51.75, 0, 60, 7.75]], doors: [['z', 7.75, 55.875, 1.5]] },
  { id: 'v3-bitr2', level: 3, name: 'Biträdande rektor 2', type: 'office', rects: [[11, 26, 17.25, 37], [17.25, 30.5, 19.5, 37]], doors: [['z', 30.5, 18.375, 1.25]] },
  { id: 'v3-rektor', level: 3, name: 'Rektors kontor', type: 'office', rects: [[19.5, 26, 29.25, 37]], doors: [['z', 26, 24.375, 1.5]] },
  { id: 'v3-4b', level: 3, name: '4B', type: 'classroom', rects: [[29.25, 26, 34.25, 37]], doors: [['z', 26, 31.75, 1.5]] },
  { id: 'v3-6a', level: 3, name: '6A', type: 'classroom', rects: [[34.25, 26, 41.75, 37]], doors: [['z', 26, 38, 1.5]] },
  { id: 'v3-7a', level: 3, name: '7A', type: 'classroom', rects: [[41.75, 26, 51.25, 37]], doors: [['z', 26, 46.5, 1.5]] },
  { id: 'v3-5b', level: 3, name: '5B', type: 'classroom', rects: [[51.25, 26, 60, 37]], doors: [['z', 26, 55.625, 1.5]] },
];

// Extra wall pieces that are not the edge of a room: [level, axis, line, from, to]
export const EXTRA_WALLS = [
  [2, 'x', 16.25, 17.75, 28], // floor 2: wall between the west corridor and the big hall (open at the north end)
];

// Walkable staircases. The stair climbs from `level` to `level + 1`.
// up: direction you walk when climbing ('n' = towards smaller z, 's' = towards larger z).
export const STAIRS = [
  { id: 'R0', level: 0, x0: 27.25, x1: 30, z0: 3, z1: 9, up: 's', name: 'Trappan vid entrén' },
  { id: 'R1', level: 1, x0: 0.25, x1: 2.75, z0: 5, z1: 11, up: 'n', name: 'Trappan till våning 2' },
  { id: 'R2', level: 2, x0: 6.25, x1: 8.75, z0: 1.5, z1: 7.5, up: 's', name: 'Nordvästra trappan' },
  { id: 'R3', level: 2, x0: 1.5, x1: 4, z0: 28.5, z1: 34.5, up: 'n', name: 'Sydvästra trappan' },
  { id: 'R4', level: 1, x0: 45.75, x1: 48.5, z0: 29.75, z1: 35.75, up: 'n', name: 'Trappan till matsalen' },
];

// Staircases that lead somewhere not on the drawings – you can see them but a gate is closed.
export const CLOSED_STAIRS = [
  { level: 3, x0: 7, x1: 9.5, z0: 28.5, z1: 34.5, up: 'n', sign: 'Våning 4 – ingen åtkomst' },
  { level: 0, x0: 1, x1: 5.5, z0: 47.5, z1: 52.5, up: 's', sign: 'Carl Larsson-trappan – stängd' },
];

// Main entrances: open doorways in the north wall of floor 0 that lead out to the schoolyard.
export const ENTRANCES = [
  { level: 0, x: 24.5, z: 0, w: 4, name: 'Entré 1' },
  { level: 0, x: 3.5, z: 0, w: 4, name: 'Entré 2' },
];

// The schoolyard: outside the entrances on floor 0, with a fence around it. [x0, z0, x1, z1]
// The school building's north wall (z = 0) is its southern edge.
export const YARD = {
  rect: [0, -28, 60, 0],
  name: 'Skolgården',
  // ground: asphalt everywhere except these patches
  grass: [[0, -28, 60, -26.5], [0, -26.5, 1.5, 0], [58.5, -26.5, 60, 0], [30.5, -26.5, 58.5, -24.75], [30.5, -7.25, 58.5, -5.5], [30.5, -24.75, 32, -7.25], [57, -24.75, 58.5, -7.25]],
  turf: [[32, -24.75, 57, -7.25]], // the football pitch (artificial grass)
  sand: [[2, -25.5, 15.5, -15]], // the playground
  rubber: [[16, -25.5, 29, -19]], // soft red ground under the climbing frame and the picnic tables
  pitch: { x0: 32.6, z0: -24.2, x1: 56.4, z1: -7.8 },
  court: { x: 24.5, z: -13.6 }, // basketball hoop (faces the school)
  courtArea: [16.9, -13.35, 32.1, -4], // the half court in front of the hoop: baseline, sidelines and the far line
  hopscotch: { x: 8, z: -8 },
};

export const PLAYER_START = { level: 0, x: 24.5, z: 4.5, yaw: Math.PI }; // just inside Entré 1, facing into the school
