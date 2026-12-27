// The two cities. Santa Marea is built by the same code as Palmera Bay, but from another plan of the blocks,
// with other random numbers, other colours on the houses and other names. You get from one to the other by
// train (through the tunnels) or by boat (out to sea past the harbour bridge): travel.js.
import { store } from './util.js';

export const CITIES = {
  palmera: { id: 'palmera', name: 'Palmera Bay', other: 'marea', seed: 0, tag: 'A sunny coastal city that never sleeps.' },
  marea: { id: 'marea', name: 'Santa Marea', other: 'palmera', seed: 90210, tag: 'White walls, blue shutters and a sea breeze.' },
};
const KEY = 'palmera:city';
const asked = new URLSearchParams(location.search).get('city') || store(KEY);
export const CITY = CITIES[Object.hasOwn(CITIES, asked) ? asked : 'palmera'];
export const OTHER = CITIES[CITY.other];
export const AWAY = CITY.id !== 'palmera'; // in the other city
export const setCity = (id) => store(KEY, id);
// things you own in one city (houses, businesses) are not in the other one
export const cityKey = (key) => (AWAY ? key + ':' + CITY.id : key);

// All names in the code are Palmera Bay's. Everything that is shown goes through here first.
const NAMES = [
  ['Palmera Bay', 'Santa Marea'], ['PALMERA BAY', 'SANTA MAREA'], ['Palmera', 'Marea'], ['PALMERA', 'MAREA'],
  ['Mango Heights', 'Olive Heights'], ['Coral Quarter', 'Old Quarter'], ['Bayfront', 'Torre Alta'], ['Neon Mile', 'Paseo del Sol'],
  ['Palm Grove Park', 'Jardines Reales'], ['Flamingo Park', 'Heron Park'], ['Sunset Plaza', 'Plaza Mayor'], ['Harbor Yards', 'Los Muelles'],
  ['Crystal Point', 'Punta Blanca'], ['Key Grove', 'Costa Verde'], ['Marlin Point', 'Isla Vieja'], ['Harborside', 'Puerto Viejo'],
  ['North Shore', 'Playa Norte'], ['South Point', 'Playa Sur'], ['Midtown', 'El Centro'], ['Vista Hills', 'Monte Claro'],
  ['Laguna Heights', 'Monte Azul'], ['Eagle Ridge', 'Alto del Rey'], ['Cypress Canyon', 'Valle Verde'], ['Seaview', 'Bellavista'],
  ['Mirador', 'La Cumbre'], ['Orange Grove', 'Los Olivos'], ['The Glades', 'The Hills'], ['The Atlantic... ish', 'The Mediterranean... ish'],
];
for (const [a, b] of NAMES.slice()) if (a !== a.toUpperCase()) NAMES.push([a.toUpperCase(), b.toUpperCase()]);
export function local(text) {
  if (!AWAY || typeof text !== 'string') return text;
  for (const [a, b] of NAMES) if (text.includes(a)) text = text.split(a).join(b);
  return text;
}
