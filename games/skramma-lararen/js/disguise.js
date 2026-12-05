// Gym bags in the changing rooms. Take one and change into the gym clothes in it: the staff need
// twice as long to recognise you – until one of them sees through it (or catches you).
import * as THREE from '../lib/three.min.js';
import { props } from './props.js';
import { roomAt, tileVisible, levelOfY } from './world.js';
import { LEVEL_H as H } from './map.js';

export const GYM_ROOMS = ['v0-boys', 'v0-girls'];
export const DISGUISE_MULT = 0.5; // suspicion grows at half speed: it takes 100 % longer to see it is you
const REACH = 1.35;

// What is in the bags (one outfit per bag, in this order).
export const GYM_OUTFITS = [
  { name: 'blå gympakläder', look: { top: '#1e88e5', shortSleeve: true, bottom: '#1b1f2a', shoes: '#ffffff', hat: 'bandana', hatColor: '#1e88e5', stripes: '#ffffff' } },
  { name: 'röd träningsoverall', look: { top: '#c62828', sleeve: '#c62828', bottom: '#c62828', stripes: '#ffffff', shoes: '#212121', hat: 'beanie', hatColor: '#212121' } },
  { name: 'gul matchtröja', look: { top: '#fdd835', shortSleeve: true, bottom: '#1565c0', shoes: '#1565c0', cap: '#1565c0' } },
  { name: 'grön löparjacka', look: { top: '#43a047', sleeve: '#2e7d32', bottom: '#263238', shoes: '#ff7043', hat: 'headphones', hatColor: '#212121' } },
];

export const bags = [];

// The player's look in a gym outfit: the person stays the same, the clothes are new.
export function disguisedLook(base, outfit) {
  const o = outfit.look;
  return Object.assign({}, base, { coat: '', cape: '', cardigan: '', shirt: '', tie: '', stripes: '', cap: '', hat: '', backpack: '', shortSleeve: false, skirt: '', ghost: false, sleeve: o.top }, o);
}

function bagMesh(color) {
  const g = new THREE.Group();
  const cloth = new THREE.MeshLambertMaterial({ color });
  const dark = new THREE.MeshLambertMaterial({ color: new THREE.Color(color).multiplyScalar(0.55) });
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff });
  // a drawstring bag lying on the bench: a soft body, a tied neck and the cord
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.32), cloth);
  body.position.y = 0.08;
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.26), cloth);
  top.position.y = 0.18;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.1, 8), dark);
  neck.rotation.z = Math.PI / 2;
  neck.position.set(0.24, 0.1, 0);
  const cord = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 5, 14), white);
  cord.rotation.x = Math.PI / 2;
  cord.position.set(0.34, 0.03, 0);
  const logo = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.005, 0.12), white);
  logo.position.y = 0.212;
  g.add(body, top, neck, cord, logo);
  return g;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(150,200,255,0.8)');
  grd.addColorStop(1, 'rgba(90,140,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// One bag on every bench in the two changing rooms.
export function initBags(scene) {
  const glow = glowTexture();
  const benches = props.statics.filter((o) => o.type === 'bench' && o.L === 0 && GYM_ROOMS.includes((roomAt(0, o.x, o.z) || {}).id));
  // the boys' room first, so its bags get the first outfits
  benches.sort((a, b) => GYM_ROOMS.indexOf(roomAt(0, a.x, a.z).id) - GYM_ROOMS.indexOf(roomAt(0, b.x, b.z).id));
  benches.forEach((b, i) => {
    const outfit = GYM_OUTFITS[i % GYM_OUTFITS.length];
    const along = i % 2 ? -0.45 : 0.45; // not in the middle of the bench
    const x = b.x + Math.cos(b.rot) * along;
    const z = b.z - Math.sin(b.rot) * along;
    const y = b.L * H + b.cat.h;
    const holder = new THREE.Group();
    const mesh = bagMesh(outfit.look.top);
    mesh.rotation.y = b.rot + 0.4;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false }));
    halo.scale.set(0.95, 0.95, 1);
    halo.position.y = 0.15;
    holder.add(mesh, halo);
    holder.position.set(x, y, z);
    scene.add(holder);
    bags.push({ id: 'bag' + i, L: b.L, x, z, y, room: roomAt(0, b.x, b.z).id, outfit, mesh: holder, halo, taken: false, phase: i * 1.7 });
  });
}

export function resetBags() {
  for (const b of bags) {
    b.taken = false;
    b.mesh.visible = true;
  }
}

// The bag the player can reach, or null.
export function nearBag(p) {
  if (p.hidden) return null;
  const L = levelOfY(p.y + 0.2);
  let best = null;
  let bd = REACH;
  for (const b of bags) {
    if (b.taken || b.L !== L) continue;
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}

export function takeBag(b) {
  b.taken = true;
  b.mesh.visible = false;
  return b.outfit;
}

export function bagsLeft() {
  return bags.filter((b) => !b.taken).length;
}

// Per frame: only the bags in sight are drawn; the glow breathes so you notice them.
export function animateBags() {
  const t = performance.now() / 1000;
  for (const b of bags) {
    if (b.taken) continue;
    b.mesh.visible = tileVisible(b.L, b.x, b.z);
    const k = 0.85 + Math.sin(t * 2.4 + b.phase) * 0.15;
    b.halo.scale.set(k, k, 1);
    b.halo.material.opacity = 0.55 + Math.sin(t * 2.4 + b.phase) * 0.25;
  }
}

export function bagsForMap() {
  return bags.filter((b) => !b.taken).map((b) => ({ x: b.x, z: b.z, L: b.L }));
}
