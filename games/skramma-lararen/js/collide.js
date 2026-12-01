// Moving round bodies (player and staff) through the building without going through walls.
import { queryBoxes, groundAt, levelOfY } from './world.js';
import { LEVEL_H as H } from './map.js';

const list = [];

// Push a circle at (e.x, e.z) out of every box it overlaps.
function resolve(e, r, yFeet, height, skipFurniture) {
  list.length = 0;
  const L0 = levelOfY(yFeet + 0.4);
  const L1 = levelOfY(yFeet + height);
  queryBoxes(L0, e.x, e.z, r + 0.3, list);
  if (L1 !== L0) queryBoxes(L1, e.x, e.z, r + 0.3, list);
  const yLo = yFeet + 0.42;
  const yHi = yFeet + height;
  let hit = false;
  for (const b of list) {
    if (b.y1 <= yLo || b.y0 >= yHi) continue;
    if (skipFurniture && b.kind === 'furn') continue;
    const cx = Math.max(b.x0, Math.min(e.x, b.x1));
    const cz = Math.max(b.z0, Math.min(e.z, b.z1));
    let dx = e.x - cx;
    let dz = e.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    hit = true;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      e.x += (dx / d) * (r - d);
      e.z += (dz / d) * (r - d);
    } else {
      // centre is inside the box: push out the shortest way
      const left = e.x - b.x0;
      const right = b.x1 - e.x;
      const top = e.z - b.z0;
      const bottom = b.z1 - e.z;
      const m = Math.min(left, right, top, bottom);
      if (m === left) e.x = b.x0 - r;
      else if (m === right) e.x = b.x1 + r;
      else if (m === top) e.z = b.z0 - r;
      else e.z = b.z1 + r;
    }
  }
  return hit;
}

// Move e by (dx, dz). Returns true if something was hit.
export function moveCircle(e, dx, dz, r, height, skipFurniture) {
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / 0.1));
  let hit = false;
  for (let s = 0; s < steps; s++) {
    e.x += dx / steps;
    e.z += dz / steps;
    for (let it = 0; it < 2; it++) if (resolve(e, r, e.y, height, skipFurniture)) hit = true;
  }
  return hit;
}

// Gravity and standing on floors / stairs. Returns true when on the ground.
export function fall(e, dt, gravity) {
  const ground = groundAt(e.x, e.z, e.y + 0.05);
  e.vy -= gravity * dt;
  e.y += e.vy * dt;
  if (e.y <= ground) {
    e.y = ground;
    if (e.vy < 0) e.vy = 0;
    return true;
  }
  // stick to stairs when walking down them
  if (e.vy <= 0 && e.wasOnGround && e.y - ground < 0.32) {
    e.y = ground;
    e.vy = 0;
    return true;
  }
  if (ground === -Infinity && e.y < -20) {
    e.y = 0;
    e.vy = 0;
  }
  return false;
}

void H;
