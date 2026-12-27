// From one city to the other. The other city is a world of its own, so the page loads again: what you came
// in (and as whom, at what time) is written down here first and picked up on the other side.
import { CITY, OTHER, setCity } from './places.js';

const KEY = 'palmera:trip';
let going = false;
export const leaving = () => going;

// trip: { via: 'train' | 'boat' | 'menu', end, driving, boat, mode, hour, hp, armor }
export function depart(trip) {
  if (going) return;
  going = true;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...trip, to: OTHER.id }));
  } catch (e) {
    /* then you just start on the promenade over there */
  }
  setCity(OTHER.id);
  const el = document.getElementById('trip');
  el.querySelector('.ticon').textContent = trip.via === 'boat' ? '⛵' : trip.via === 'train' ? '🚆' : '🧳';
  el.querySelector('b').textContent = OTHER.name;
  el.querySelector('small').textContent = trip.via === 'train' ? 'Next stop' : 'On the way to';
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('on'));
  setTimeout(() => {
    const u = new URL(location.href);
    u.searchParams.delete('city');
    if (u.href === location.href) location.reload();
    else location.replace(u.href);
  }, 900);
}
// the trip that brought you here, once (null: the game was just started)
export function arrival() {
  try {
    const t = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    sessionStorage.removeItem(KEY);
    return t && t.to === CITY.id ? t : null;
  } catch (e) {
    return null;
  }
}
// "Welcome to ...": one tap and you are there (a browser wants a tap before it plays sound)
export function welcome(trip, go) {
  const el = document.getElementById('trip');
  el.querySelector('.ticon').textContent = trip.via === 'boat' ? '⛵' : trip.via === 'train' ? '🚆' : '🧳';
  el.querySelector('small').textContent = 'Welcome to';
  el.querySelector('b').textContent = CITY.name;
  el.querySelector('button').hidden = false;
  el.hidden = false;
  el.classList.add('on');
  let done = false;
  const start = (e) => {
    if (done || (e && e.type === 'keydown' && !['Enter', 'Space', 'KeyE', 'KeyW'].includes(e.code))) return;
    done = true;
    removeEventListener('keydown', start);
    el.classList.remove('on');
    setTimeout(() => {
      el.hidden = true;
    }, 700);
    go();
  };
  addEventListener('keydown', start);
  el.querySelector('button').onclick = start;
}
