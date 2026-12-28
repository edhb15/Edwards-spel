// The Air Force of Fort Palmera. Steal one of their fighter jets and they come after you: fighters
// that chase you, fire their cannons when you are in front of them and launch missiles once their
// seeker has you (the warning blinks and beeps). Your stolen jet has a cannon (hold the button),
// missiles that lock on to the jet in the box (it turns yellow) and flares that pull missiles off
// you. A hit jet trails smoke and fire, falls out of the sky and blows up where it comes down.
// The story sends them after you in "Sky Thief"; in free roam they come when you fly a fighter
// with four stars or more.
import * as THREE from '../lib/three.min.js';
import { groundHeight, onPier, WATER_Y, WATERLINE } from './city.js';
import { clamp, damp, wrapAngle } from './util.js';

const R = (a, b) => a + Math.random() * (b - a);
const GUN = { every: 0.065, range: 1100, dmg: 7, cone: 0.06 };
export const MISSILES = 6;
const LOCK_CONE = 0.36, LOCK_RANGE = 1900, LOCK_TIME = 0.9;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _near = [];

// where a plane is going (unit vector) and how fast it moves (m/s)
function heading(p, out) {
  const cp = Math.cos(p.pitch);
  return out.set(Math.sin(p.h) * cp, Math.sin(p.pitch), Math.cos(p.h) * cp);
}

export class AirForce {
  constructor(scene, ctx) {
    this.scene = scene;
    Object.assign(this, ctx); // planes, fx, sound, city, arsenal
    this.enemies = []; // { p, name, ace, hp, max, turn, vmax, skill, ... }
    this.missiles = [];
    this.flares = [];
    this.kills = 0;
    this.ammo = MISSILES;
    this.reload = 0;
    this.gunT = 0;
    this.flareCD = 0;
    this.lock = { e: null, t: 0, beepT: 0 };
    this.warnBeep = 0;
    this.hitT = 99; // since your jet was last hit
    this.onDown = this.onBoom = this.onPlayerHit = this.onCrime = null;
    // the boxes round the enemy jets, the gunsight, the warning and your weapons
    this.tgtEl = document.getElementById('tgts');
    this.sightEl = document.getElementById('gunsight');
    this.warnEl = document.getElementById('warn');
    this.armsEl = document.getElementById('arms');
    this.boxes = [];
    // a missile: a white body, a dark nose, fins, and the motor glowing at the back
    const body = new THREE.CylinderGeometry(0.13, 0.13, 2.6, 8).rotateX(Math.PI / 2);
    const nose = new THREE.ConeGeometry(0.13, 0.5, 8).rotateX(Math.PI / 2).translate(0, 0, 1.55);
    const fins = new THREE.BoxGeometry(0.7, 0.04, 0.4).translate(0, 0, -1.1);
    const fins2 = new THREE.BoxGeometry(0.04, 0.7, 0.4).translate(0, 0, -1.1);
    this.mGeo = [body, nose, fins, fins2];
    this.mMats = [new THREE.MeshStandardMaterial({ color: 0xe9ece9, roughness: 0.4 }), new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.5 })];
    this.glowMat = new THREE.MeshBasicMaterial({ color: 0xffb35a, toneMapped: false, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glowGeo = new THREE.SphereGeometry(0.45, 8, 6);
    this.pool = [];
  }

  get alive() {
    return this.enemies.filter((e) => e.state === 'fly').length;
  }
  get busy() {
    return this.enemies.length > 0;
  }

  // ------------------------------------------------------------------ they come after you
  // who: [{ name, ace }], P: your plane (they come in from behind it)
  scramble(who, P) {
    who.forEach((w, i) => {
      const p = this.planes.enemy();
      const back = P.h + Math.PI + (i - (who.length - 1) / 2) * 0.5 + R(-0.15, 0.15);
      const d = w.ace ? 1300 : R(950, 1300);
      const y = clamp(P.y + R(-40, 140), 220, 900);
      Object.assign(p, { x: P.x + Math.sin(back) * d, z: P.z + Math.cos(back) * d, y, h: back + Math.PI, pitch: 0, roll: 0, v: 190, throttle: 0.85 });
      p.sync();
      this.enemies.push({
        id: (this._id = (this._id || 0) + 1), p, name: w.name, ace: !!w.ace, state: 'fly', hp: w.ace ? 180 : 100, max: w.ace ? 180 : 100,
        turn: w.ace ? 0.95 : 0.75, vmax: w.ace ? 235 : 215, skill: w.ace ? 0.5 : 0.3, flareSkill: w.ace ? 0.55 : 0.25,
        burst: 0, fireT: 0, gunCD: R(2, 4), lockT: 0, misCD: R(6, 10), evade: 0, jink: 1, floorT: 0, floor: 0, fallT: 0, hitBy: null,
        orbit: R(0, 6.28),
      });
    });
  }
  // they turn for home and are gone once you can't see them
  leave() {
    for (const e of this.enemies) if (e.state === 'fly') e.leaving = true;
  }
  // everything gone at once (a new mission, the main menu)
  clear() {
    for (const e of this.enemies) this.release(e);
    this.enemies.length = 0;
    for (const m of this.missiles) m.mesh.visible = false;
    this.missiles.length = 0;
    this.flares.length = 0;
    this.lock.e = null;
    this.lock.t = 0;
    this.hud(null);
  }
  release(e) {
    const p = e.p;
    Object.assign(p, { state: 'off', owner: 'enemy', busy: false, v: 0 });
    p.root.visible = false;
  }

  // ------------------------------------------------------------------ flying them
  // the lowest they may fly here: over the roofs ahead with room to spare
  floorAt(p, dt, e) {
    e.floorT -= dt;
    if (e.floorT > 0) return e.floor;
    e.floorT = 0.25;
    heading(p, _d);
    let top = 0;
    for (const s of [0, 1.2, 2.4, 3.6]) {
      const x = p.x + _d.x * p.v * s, z = p.z + _d.z * p.v * s;
      top = Math.max(top, groundHeight(x, z), WATER_Y);
      this.city.near(x, z, 45, _near, this.city.grid);
      for (const b of _near) if (!b.off && b.h > top) top = b.h;
    }
    e.floor = top + 55;
    return e.floor;
  }
  fly(e, dt, P) {
    const p = e.p;
    let tx, ty, tz;
    const chase = P && !e.leaving;
    if (chase) {
      heading(P, _v);
      const dx = P.x - p.x, dy = P.mid - p.mid, dz = P.z - p.z, d = Math.hypot(dx, dy, dz) || 1;
      // you are on my tail: break hard to one side for a while
      const onMe = -(dx * _v.x + dy * _v.y + dz * _v.z) / d; // 1: I am right in front of your nose
      if (e.evade > 0) e.evade -= dt;
      else if (onMe > 0.92 && d < 750 && Math.random() < dt * (e.ace ? 0.8 : 0.5)) {
        e.evade = R(2.2, 3.8);
        e.jink = Math.random() < 0.5 ? -1 : 1;
      }
      if (e.evade > 0) {
        const side = p.h + e.jink * 1.5;
        tx = p.x + Math.sin(side) * 500;
        tz = p.z + Math.cos(side) * 500;
        ty = p.y + e.jink * 90;
      } else {
        // aim at where you will be
        // (close in: straight at you, so that the guns point at you)
        const lead = d < 450 ? 0 : clamp((d - 450) / 650, 0, 1.4);
        tx = P.x + _v.x * P.v * lead;
        ty = P.mid + _v.y * P.v * lead;
        tz = P.z + _v.z * P.v * lead;
        if (d < 45) ty += 30; // (and don't fly into you)
      }
      // keep apart from the other jets (they would fly as one otherwise)
      for (const o of this.enemies) {
        if (o === e || o.state !== 'fly') continue;
        const ox = p.x - o.p.x, oy = p.y - o.p.y, oz = p.z - o.p.z, od = Math.hypot(ox, oy, oz);
        if (od < 55 && od > 0.1) {
          const k = ((55 - od) / od) * 2;
          tx += ox * k;
          ty += oy * k * 0.5;
          tz += oz * k;
        }
      }
    } else {
      // nobody to chase (or going home): circle up high, or fly off to the west
      e.orbit += dt * 0.12;
      const c = e.leaving ? { x: p.x - 3000, z: p.z } : P ? P : { x: e.lastX ?? p.x, z: e.lastZ ?? p.z };
      tx = c.x + Math.cos(e.orbit) * 700;
      tz = c.z + Math.sin(e.orbit) * 700;
      ty = 420;
    }
    if (P) {
      e.lastX = P.x;
      e.lastZ = P.z;
    }
    const hd = Math.atan2(tx - p.x, tz - p.z);
    const hor = Math.hypot(tx - p.x, tz - p.z);
    let pd = clamp(Math.atan2(ty - p.mid, hor), -0.5, 0.55);
    const floor = this.floorAt(p, dt, e);
    if (p.y < floor + 30) pd = Math.max(pd, p.y < floor ? 0.55 : 0.15);
    if (p.y > 1300) pd = Math.min(pd, -0.1);
    const dh = wrapAngle(hd - p.h);
    const turn = e.turn * clamp(p.v / 120, 0.7, 1.25);
    p.h += clamp(dh, -turn * dt, turn * dt);
    p.roll = damp(p.roll, clamp(-dh * 1.9, -1.25, 1.25), 3, dt);
    p.pitch = damp(p.pitch, pd, 1.4, dt);
    // speed: fast, but not so fast that they shoot past you
    let vt = e.vmax * 0.85;
    if (chase) {
      // behind you: stay a couple of hundred metres back (in front of you: fly on past)
      const d = Math.hypot(P.x - p.x, P.mid - p.mid, P.z - p.z);
      heading(P, _w);
      const behind = ((p.x - P.x) * _w.x + (p.mid - P.mid) * _w.y + (p.z - P.z) * _w.z) / (d || 1) < 0.2;
      if (d > 1100) vt = e.vmax * 1.12; // afterburner to catch up
      else if (behind && e.evade <= 0) vt = clamp(P.v + (d - 230) * 0.25, 110, e.vmax);
      else vt = e.vmax;
    }
    p.v = damp(p.v, vt, 0.5, dt);
    p.throttle = clamp(vt / e.vmax, 0.35, 1);
    const px = p.x, py = p.y, pz = p.z;
    heading(p, _d);
    p.x += _d.x * p.v * dt;
    p.y += _d.y * p.v * dt;
    p.z += _d.z * p.v * dt;
    // into a building, a hill or the sea
    const sea = p.x > WATERLINE && !onPier(p.x, p.z);
    if (p.y <= (sea ? WATER_Y : groundHeight(p.x, p.z, p.y)) + 0.5 || this.planes.solid(p, px, py, pz)) return this.boom(e);
    p.sync();
  }
  // a hit jet: on fire, rolling over and falling, until it hits something
  fall(e, dt) {
    const p = e.p;
    e.fallT += dt;
    p.roll += dt * (e.spin || 1.6);
    p.pitch = damp(p.pitch, -0.75, 0.6, dt);
    p.v = Math.max(80, p.v - dt * 6);
    const px = p.x, py = p.y, pz = p.z;
    heading(p, _d);
    p.x += _d.x * p.v * dt;
    p.y += _d.y * p.v * dt - dt * 12;
    p.z += _d.z * p.v * dt;
    e.trailT = (e.trailT || 0) - dt;
    if (e.trailT <= 0) {
      e.trailT = 0.03;
      p.point(0, 2.05, -8.5, _a);
      this.fx.flame(_a.x, _a.y, _a.z, R(-1, 1), R(-1, 1), R(-1, 1), R(0.3, 0.6), R(1.4, 2.2), 1.6, 1);
      this.fx.trail(_a.x, _a.y, _a.z, -_d.x * 8, 1, -_d.z * 8, 0.08);
    }
    const sea = p.x > WATERLINE && !onPier(p.x, p.z);
    if (p.y <= (sea ? WATER_Y : groundHeight(p.x, p.z, p.y)) + 0.5 || this.planes.solid(p, px, py, pz) || e.fallT > 14) return this.boom(e);
    p.sync();
  }
  // shot down: a burst of fire in the air, then it falls
  down(e, by) {
    if (e.state !== 'fly') return;
    e.state = 'fall';
    e.hitBy = by;
    e.spin = (Math.random() < 0.5 ? -1 : 1) * R(1.2, 2.4);
    const p = e.p;
    this.airBurst(p.x, p.mid, p.z, 0.8);
    if (by === 'player') this.kills++;
    if (this.onDown) this.onDown(e, by);
  }
  // it comes down: the big bang where it lands (main.js does the damage and the buildings)
  boom(e) {
    const p = e.p;
    if (e.state === 'fly') {
      // flew into something by itself while you chased it: that counts too
      e.state = 'fall';
      this.kills++;
      if (this.onDown) this.onDown(e, 'crash');
    }
    e.state = 'gone';
    const sea = p.x > WATERLINE && !onPier(p.x, p.z);
    const gy = sea ? WATER_Y : groundHeight(p.x, p.z, p.y);
    if (p.y - gy < 12 || this.planes.solid(p, p.x, p.y, p.z)) {
      if (this.onBoom) this.onBoom(p, p.x, Math.max(p.y, gy), p.z, sea);
    } else this.airBurst(p.x, p.mid, p.z, 1.2);
    this.release(e);
  }
  // a fireball and smoke up in the sky (nothing on the ground)
  airBurst(x, y, z, k = 1) {
    const fx = this.fx;
    for (let i = 0; i < 14 * k; i++) {
      const a = R(0, 6.283), e = R(-1, 1), s = R(4, 12) * k;
      fx.flame(x, y, z, Math.cos(a) * s, e * s, Math.sin(a) * s, R(0.5, 1.0), R(1.8, 3) * k, 2.2, 1.5);
    }
    for (let i = 0; i < 10 * k; i++) fx.puff(x + R(-2, 2), y + R(-2, 2), z + R(-2, 2), R(-3, 3), R(-1, 3), R(-3, 3), R(3, 6), R(1.6, 2.6) * k, 0.1, 3.5, 0, 0.9, 0.85);
    for (let i = 0; i < 26 * k; i++) fx.ember(x, y, z, R(-22, 22), R(-12, 22), R(-22, 22), R(1, 2.6), R(0.05, 0.1));
    fx.lightFlash(x, y, z, 0.6, 0.9 * k);
    if (this.sound && this.camera) this.sound.boom(this.camera.position.distanceTo(_v.set(x, y, z)));
  }

  // ------------------------------------------------------------------ their guns and missiles
  shoot(e, dt, P) {
    const p = e.p;
    e.gunCD -= dt;
    e.misCD -= dt;
    if (!P || e.leaving) {
      e.burst = 0;
      e.lockT = 0;
      return;
    }
    heading(p, _d);
    const dx = P.x - p.x, dy = P.mid - p.mid, dz = P.z - p.z, d = Math.hypot(dx, dy, dz) || 1;
    const ang = Math.acos(clamp((dx * _d.x + dy * _d.y + dz * _d.z) / d, -1, 1));
    // the cannon: short bursts when you are right in front
    if (d < 780 && ang < 0.12 && e.burst <= 0 && e.gunCD <= 0) e.burst = R(0.9, 1.5);
    if (e.burst > 0) {
      e.burst -= dt;
      if (e.burst <= 0) e.gunCD = R(1.3, 2.6);
      e.fireT -= dt;
      // you are harder to hit when you turn hard or fly fast
      const jinking = clamp(Math.abs(P.roll) / 1.2, 0, 1) * 0.45 + clamp((P.v - 120) / 200, 0, 0.3);
      while (e.fireT <= 0) {
        e.fireT += 0.085;
        const chance = clamp(1 - ang / 0.11, 0, 1) * clamp(1.2 - d / 800, 0.15, 1) * e.skill * (1 - jinking);
        const hit = Math.random() < chance;
        p.point(0, 1.95, 7.9, _a);
        if (hit) _w.set(P.x + R(-1.5, 1.5), P.mid + R(-0.8, 0.8), P.z + R(-1.5, 1.5));
        else _w.copy(_a).addScaledVector(_d, d + 60).add(_v.set(R(-1, 1), R(-1, 1), R(-1, 1)).multiplyScalar(d * 0.05));
        this.fx.shot(_a.x, _a.y, _a.z, _w.x, _w.y, _w.z);
        if (hit) {
          this.fx.impact(_w.x, _w.y, _w.z, -_d.x, -_d.y, -_d.z, 'car');
          this.hurtYou(P, 2.4);
        }
      }
      if (this.camera && Math.random() < 0.5) this.sound.cannon(this.camera.position.distanceTo(_v.set(p.x, p.y, p.z)));
    }
    // the seeker: keep you in front long enough and a missile comes
    if (d > 220 && d < 1500 && ang < 0.4) e.lockT += dt;
    else e.lockT = Math.max(0, e.lockT - dt * 0.7);
    const mine = this.missiles.filter((m) => !m.mine && m.target === P).length;
    if (e.lockT > (e.ace ? 2 : 2.6) && e.misCD <= 0 && mine < 2) {
      e.lockT = 0;
      e.misCD = e.ace ? R(8, 12) : R(11, 16);
      this.launch(p, P, false);
    }
  }
  hurtYou(P, dmg) {
    P.hp -= dmg;
    this.hitT = 0;
    if (this.onPlayerHit) this.onPlayerHit(dmg);
  }

  // ------------------------------------------------------------------ missiles
  launch(from, target, mine) {
    let m = this.pool.find((q) => !q.mesh.visible);
    if (!m) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(this.mGeo[0], this.mMats[0]), new THREE.Mesh(this.mGeo[1], this.mMats[1]), new THREE.Mesh(this.mGeo[2], this.mMats[2]), new THREE.Mesh(this.mGeo[3], this.mMats[2]));
      const glow = new THREE.Mesh(this.glowGeo, this.glowMat);
      glow.position.z = -1.45;
      g.add(glow);
      g.rotation.order = 'YXZ';
      this.scene.add(g);
      m = { mesh: g };
      this.pool.push(m);
    }
    // off the rail under one wing
    const side = (this._side = -(this._side || 1));
    from.point(side * 2.2, 1.6, 0, _a);
    heading(from, _d);
    Object.assign(m, { x: _a.x, y: _a.y, z: _a.z, dx: _d.x, dy: _d.y, dz: _d.z, v: from.v + 25, vmax: mine ? 330 : 300, turn: mine ? 2.3 : 1.55, target, mine, t: 0, life: mine ? 7 : 9, trailT: 0, fooled: false, warned: false });
    m.mesh.visible = true;
    this.missiles.push(m);
    if (this.camera) this.sound.missile(this.camera.position.distanceTo(_v.set(m.x, m.y, m.z)));
    // a jet with a missile coming at it may throw out flares
    if (mine && target && target.owner === 'enemy') {
      const e = this.enemies.find((q) => q.p === target);
      if (e) e.flareAt = R(0.6, 1.6);
    }
    return m;
  }
  targetPos(T, out) {
    if (T.flare) return out.set(T.x, T.y, T.z);
    return out.set(T.x, T.mid, T.z);
  }
  stepMissiles(dt, P) {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.t += dt;
      m.v = Math.min(m.vmax, m.v + 90 * dt);
      let T = m.target;
      if (T && !T.flare && (T.state === 'off' || (T.owner === 'enemy' && !this.enemies.some((e) => e.p === T && e.state === 'fly')))) T = m.target = null;
      if (T && T.flare && T.t > T.life) T = m.target = null;
      if (T) {
        // turn toward where the target will be (a little lead), as fast as the fins allow
        this.targetPos(T, _w);
        const dist = Math.hypot(_w.x - m.x, _w.y - m.y, _w.z - m.z);
        if (!T.flare) {
          heading(T, _v);
          const tt = clamp(dist / (m.v + 1), 0, 2);
          _w.addScaledVector(_v, T.v * tt * 0.7);
        }
        _v.set(_w.x - m.x, _w.y - m.y, _w.z - m.z).normalize();
        _d.set(m.dx, m.dy, m.dz);
        const ang = Math.acos(clamp(_d.dot(_v), -1, 1));
        // it lost you (you turned too hard behind it)
        if (ang > 1.4 && m.t > 0.6) m.target = null;
        else if (ang > 1e-4) {
          const k = Math.min(1, (m.turn * dt) / ang);
          _d.lerp(_v, k).normalize();
          m.dx = _d.x;
          m.dy = _d.y;
          m.dz = _d.z;
        }
        if (dist < (T.flare ? 6 : 10)) {
          this.detonate(m, T);
          this.missiles.splice(i, 1);
          continue;
        }
      }
      // a missile of yours without a lock still goes off when it passes close to a jet
      if (!T && m.mine && m.t > 0.4) {
        const e = this.enemies.find((q) => q.state === 'fly' && Math.hypot(q.p.x - m.x, q.p.mid - m.y, q.p.z - m.z) < 14);
        if (e) {
          this.detonate(m, e.p);
          this.missiles.splice(i, 1);
          continue;
        }
      }
      const ox = m.x, oy = m.y, oz = m.z;
      m.x += m.dx * m.v * dt;
      m.y += m.dy * m.v * dt;
      m.z += m.dz * m.v * dt;
      // the smoke trail
      m.trailT -= dt;
      if (m.trailT <= 0) {
        m.trailT = 0.025;
        this.fx.puff(ox, oy, oz, R(-0.4, 0.4), R(0, 0.5), R(-0.4, 0.4), R(1.6, 2.6), 0.5, 0.85, 3.2, 0, 1.4, 0.5);
      }
      m.mesh.position.set(m.x, m.y, m.z);
      m.mesh.rotation.set(-Math.asin(clamp(m.dy, -1, 1)), Math.atan2(m.dx, m.dz), 0);
      const sea = m.x > WATERLINE && !onPier(m.x, m.z);
      const gy = sea ? WATER_Y : groundHeight(m.x, m.z);
      let hitWorld = m.y <= gy;
      if (!hitWorld) {
        this.city.near(m.x, m.z, 2, _near, this.city.grid);
        for (const b of _near) if (!b.off && b.h > 1.5 && m.x > b.x0 && m.x < b.x1 && m.z > b.z0 && m.z < b.z1 && m.y < b.h && m.y > b.y0) hitWorld = true;
      }
      if (hitWorld || m.t > m.life) {
        m.mesh.visible = false;
        this.missiles.splice(i, 1);
        if (hitWorld && this.onBoom) this.onBoom(null, m.x, Math.max(m.y, gy), m.z, sea, 0.7);
        else this.airBurst(m.x, m.y, m.z, 0.45);
      }
    }
    // the missile warning (somebody has a missile coming at you)
    const coming = P && this.missiles.some((m) => !m.mine && m.target === P);
    const locking = P && this.enemies.some((e) => e.state === 'fly' && e.lockT > 0.7);
    this.warning = coming ? 'missile' : locking ? 'lock' : null;
  }
  detonate(m, T) {
    m.mesh.visible = false;
    this.airBurst(m.x, m.y, m.z, T.flare ? 0.4 : 0.7);
    if (T.flare) return;
    if (T.owner === 'enemy') {
      const e = this.enemies.find((q) => q.p === T && q.state === 'fly');
      if (e) {
        e.hp -= 100;
        if (e.hp <= 0) this.down(e, 'player');
        else if (this.onEnemyHurt) this.onEnemyHurt(e);
      }
    } else if (T.owner === 'player') this.hurtYou(T, 34);
  }
  // flares: hot sparks behind the jet; missiles after it may go for them instead
  dropFlares(p, enemy = false) {
    heading(p, _d);
    for (let i = 0; i < 6; i++) {
      p.point(R(-2, 2), 1.6, -7, _a);
      const f = { flare: true, x: _a.x, y: _a.y, z: _a.z, vx: _d.x * (p.v * 0.6 - 30) + R(-14, 14), vy: R(-6, 4), vz: _d.z * (p.v * 0.6 - 30) + R(-14, 14), t: 0, life: 3 };
      this.flares.push(f);
      this.fx.spark(f.x, f.y, f.z, f.vx, f.vy, f.vz, 2.4, 0.55, 3.2, 2.6, 1.4, -3);
    }
    const decoy = this.flares[this.flares.length - 1];
    for (const m of this.missiles) {
      if (m.target !== p || m.fooled) continue;
      m.fooled = true;
      if (Math.random() < (enemy ? 0.6 : 0.85)) m.target = decoy;
    }
    if (this.camera) this.sound.flare(this.camera.position.distanceTo(_v.set(p.x, p.y, p.z)) / 4);
  }
  stepFlares(dt) {
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.t += dt;
      const k = Math.exp(-1.2 * dt); // (the same drag as the sparks you see)
      f.vx *= k;
      f.vy = f.vy * k - 3 * dt;
      f.vz *= k;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      if (f.t > f.life) this.flares.splice(i, 1);
    }
  }

  // ------------------------------------------------------------------ your weapons
  // which enemy is closest to the nose (for the missile seeker and the cannon's help)
  nearestToNose(P, cone, range) {
    heading(P, _d);
    let best = null, ba = cone;
    for (const e of this.enemies) {
      if (e.state !== 'fly') continue;
      const p = e.p;
      const dx = p.x - P.x, dy = p.mid - P.mid, dz = p.z - P.z, d = Math.hypot(dx, dy, dz);
      if (d > range) continue;
      const a = Math.acos(clamp((dx * _d.x + dy * _d.y + dz * _d.z) / d, -1, 1)) - Math.atan(9 / Math.max(d, 1));
      if (a < ba) {
        ba = a;
        best = e;
      }
    }
    return best;
  }
  // inp: { gun (held), missile (pressed), flare (pressed) }
  weapons(dt, P, inp) {
    // missiles come back one at a time; flares need a moment between drops
    if (this.ammo < MISSILES) {
      this.reload += dt;
      if (this.reload > 7) {
        this.reload = 0;
        this.ammo++;
      }
    }
    this.flareCD -= dt;
    this.hitT += dt;
    // a little self-repair when nothing has hit you for a while (it is a game)
    if (this.hitT > 8 && P.hp < 100) P.hp = Math.min(100, P.hp + dt * 2.5);
    // smoke from a damaged jet
    if (P.hp < 55) {
      P.smokeT = (P.smokeT || 0) - dt;
      if (P.smokeT <= 0) {
        P.smokeT = P.hp < 25 ? 0.03 : 0.07;
        P.point(R(-0.5, 0.5), 2.2, -6, _a);
        heading(P, _d);
        this.fx.trail(_a.x, _a.y, _a.z, -_d.x * 6, 1, -_d.z * 6, P.hp < 25 ? 0.07 : 0.5);
        if (P.hp < 25) this.fx.flame(_a.x, _a.y, _a.z, R(-1, 1), R(-1, 1), R(-1, 1), R(0.2, 0.4), R(0.8, 1.3), 1.5, 1);
      }
    }
    // the seeker: the jet nearest the nose; after a moment it is locked
    const L = this.lock;
    const cand = P.air ? this.nearestToNose(P, LOCK_CONE, LOCK_RANGE) : null;
    if (cand !== L.e) {
      L.e = cand;
      L.t = 0;
    } else if (cand) L.t += dt;
    L.beepT -= dt;
    if (cand && L.beepT <= 0) {
      const locked = L.t >= LOCK_TIME;
      L.beepT = locked ? 0.16 : 0.36;
      this.sound.lockTone(locked);
    }
    if (inp.missile && P.air) {
      if (this.ammo > 0) {
        this.ammo--;
        this.reload = 0;
        this.launch(P, L.e && L.t >= LOCK_TIME ? L.e.p : null, true);
      } else this.sound.nope();
    }
    if (inp.flare && P.air && this.flareCD <= 0) {
      this.flareCD = 2.5;
      this.dropFlares(P);
    }
    // the cannon
    this.gunT -= dt;
    if (inp.gun && P.air) {
      while (this.gunT <= 0) {
        this.gunT += GUN.every;
        this.fireGun(P);
      }
    } else this.gunT = Math.max(this.gunT, 0);
  }
  fireGun(P) {
    heading(P, _d);
    const side = (this._gun = -(this._gun || 1));
    P.point(side * 0.95, 1.85, 4.2, _a);
    const e = this.nearestToNose(P, GUN.cone, GUN.range);
    let ex, ey, ez;
    if (e && Math.random() < 0.72) {
      // a hit
      const p = e.p;
      ex = p.x + R(-1.2, 1.2);
      ey = p.mid + R(-0.6, 0.6);
      ez = p.z + R(-1.2, 1.2);
      this.fx.impact(ex, ey, ez, -_d.x, -_d.y, -_d.z, 'car');
      e.hp -= GUN.dmg;
      if (e.hp <= 0) this.down(e, 'player');
      else if (this.onEnemyHurt) this.onEnemyHurt(e);
      // a burst on its tail makes it break away
      if (e.evade <= 0 && Math.random() < 0.08) {
        e.evade = R(1.5, 3);
        e.jink = Math.random() < 0.5 ? -1 : 1;
      }
    } else {
      // a miss, or something on the ground (cars, people, buildings: the same as any bullet)
      _v.copy(_d);
      _v.x += R(-0.006, 0.006);
      _v.y += R(-0.006, 0.006);
      _v.z += R(-0.006, 0.006);
      _v.normalize();
      const hit = this.arsenal.bullet(_a, _v, GUN.range, 34, P);
      ex = _a.x + _v.x * hit.t;
      ey = _a.y + _v.y * hit.t;
      ez = _a.z + _v.z * hit.t;
    }
    this.fx.shot(_a.x, _a.y, _a.z, ex, ey, ez);
    if (this.arsenal.onShot) this.arsenal.onShot('minigun', _a, [[ex, ey, ez, null]]);
    this.fx.muzzle(_a.x, _a.y, _a.z, _d.x, _d.y, _d.z, 1);
    this.sound.cannon(0);
  }

  // an enemy jet hit by a bullet that was not one of the cannon's (planes.js sends these)
  hitPlane(q, dmg) {
    const e = this.enemies.find((o) => o.p === q && o.state === 'fly');
    if (!e) return;
    e.hp -= dmg * 2.5;
    if (e.hp <= 0) this.down(e, 'player');
    else if (this.onEnemyHurt) this.onEnemyHurt(e);
  }

  // ------------------------------------------------------------------ every frame
  // P: your plane when it is a fighter in the air (the jets chase it), you: where you are otherwise
  update(dt, P) {
    for (const e of this.enemies) {
      if (e.state === 'fly') {
        if (e.p.state === 'off') {
          // rammed by you in mid-air (planes.js blew it up)
          e.state = 'gone';
          this.kills++;
          if (this.onDown) this.onDown(e, 'crash');
          this.release(e);
          continue;
        }
        this.fly(e, dt, P);
        if (e.state === 'fly') this.shoot(e, dt, P);
        if (e.flareAt !== undefined) {
          e.flareAt -= dt;
          if (e.flareAt <= 0) {
            e.flareAt = undefined;
            if (Math.random() < e.flareSkill) this.dropFlares(e.p, true);
          }
        }
        // going home: gone once far away
        if (e.leaving && this.camera && this.camera.position.distanceTo(_v.set(e.p.x, e.p.y, e.p.z)) > 2600) {
          e.state = 'gone';
          this.release(e);
        }
      } else if (e.state === 'fall') this.fall(e, dt);
    }
    this.enemies = this.enemies.filter((e) => e.state !== 'gone');
    this.stepMissiles(dt, P);
    this.stepFlares(dt);
    // their missiles at a jet you are no longer in go nowhere
    for (const m of this.missiles) if (!m.mine && m.target && !m.target.flare && m.target !== P) m.target = null;
  }

  // ------------------------------------------------------------------ the heads-up display
  hud(ctx) {
    const show = !!ctx;
    if (!show) {
      for (const b of this.boxes) b.hidden = true;
      if (this.sightEl) this.sightEl.hidden = true;
      if (this.warnEl) this.warnEl.hidden = true;
      if (this.armsEl) this.armsEl.hidden = true;
      return;
    }
    const { camera, P, W, H } = ctx;
    // the gunsight: where the cannon points, 500 m ahead
    heading(P, _d);
    _v.set(P.x, P.mid, P.z).addScaledVector(_d, 500).project(camera);
    const sight = P.air && _v.z < 1 && Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1;
    if (this.sightEl.hidden === sight) this.sightEl.hidden = !sight;
    if (sight) this.sightEl.style.transform = `translate(${((_v.x * 0.5 + 0.5) * W).toFixed(1)}px, ${((-_v.y * 0.5 + 0.5) * H).toFixed(1)}px)`;
    // a box round every enemy jet (an arrow at the edge when it is off the screen)
    let i = 0;
    for (const e of this.enemies) {
      if (e.state !== 'fly') continue;
      const p = e.p;
      let b = this.boxes[i];
      if (!b) {
        b = document.createElement('div');
        b.className = 'tgt';
        b.innerHTML = '<i></i><span></span>';
        this.tgtEl.appendChild(b);
        this.boxes.push(b);
      }
      i++;
      b.hidden = false;
      const dist = Math.hypot(p.x - P.x, p.mid - P.mid, p.z - P.z);
      _v.set(p.x, p.mid, p.z).project(camera);
      const on = _v.z < 1 && Math.abs(_v.x) < 0.98 && Math.abs(_v.y) < 0.95;
      const L = this.lock;
      const cls = 'tgt' + (on ? '' : ' off') + (L.e === e ? (L.t >= LOCK_TIME ? ' lockon' : ' locking') : '');
      if (b.className !== cls) b.className = cls;
      if (on) {
        const label = `${e.name} · ${dist < 1000 ? Math.round(dist) + ' m' : (dist / 1000).toFixed(1) + ' km'}${L.e === e && L.t >= LOCK_TIME ? ' · LOCK' : ''}`;
        if (b._t !== label) {
          b._t = label;
          b.querySelector('span').textContent = label;
        }
        b.style.setProperty('--hp', Math.round((e.hp / e.max) * 100) + '%');
        b.style.transform = `translate(${((_v.x * 0.5 + 0.5) * W).toFixed(1)}px, ${((-_v.y * 0.5 + 0.5) * H).toFixed(1)}px)`;
      } else {
        // behind you the projection flips: point the other way
        let x = _v.x, y = _v.y;
        if (_v.z > 1) {
          x = -x;
          y = -y;
        }
        const a = Math.atan2(-y, x);
        const r = Math.min(W, H) * 0.42;
        const sx = W / 2 + Math.cos(a) * r, sy = H / 2 + Math.sin(a) * r;
        b.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) rotate(${((a * 180) / Math.PI + 90).toFixed(1)}deg)`;
      }
    }
    for (; i < this.boxes.length; i++) this.boxes[i].hidden = true;
    // missile warning
    const w = this.warning;
    if (this.warnEl.hidden === !w) this.warnEl.hidden = !w;
    if (w) {
      const txt = w === 'missile' ? '⚠ MISSILE!' + (ctx.touch ? ' ✨' : ' Drop flares (X)') : '⚠ LOCKED ON';
      if (this.warnEl.textContent !== txt) this.warnEl.textContent = txt;
      this.warnEl.classList.toggle('lock', w === 'lock');
      this.warnBeep -= ctx.dt;
      if (this.warnBeep <= 0) {
        this.warnBeep = w === 'missile' ? 0.22 : 0.6;
        this.sound.warnTone();
      }
    }
    // your missiles, flares and how your jet is doing
    const hp = Math.max(0, Math.round(P.hp));
    const html = `🚀 ${this.ammo}/${MISSILES} &nbsp; ✨ ${this.flareCD <= 0 ? 'ready' : '…'}<br>JET <span class="hp${hp < 35 ? ' low' : ''}"><i style="width:${hp}%"></i></span>`;
    if (this.armsEl.hidden) this.armsEl.hidden = false;
    if (this._arms !== html) {
      this._arms = html;
      this.armsEl.innerHTML = html;
    }
  }

  // the enemy jets on the map
  marks() {
    return this.enemies.filter((e) => e.state === 'fly').map((e) => ({ x: e.p.x, z: e.p.z, dot: '#ff3030', big: !!e.ace }));
  }
}
