// You: walking, sprinting, jumping, swimming, sitting on benches, aiming (the arms and the gun are
// placed by weapons.js), health and armor, falling over when you lose – plus the third-person
// camera that orbits behind you, comes in over the shoulder to aim and never goes through walls.
import * as THREE from '../lib/three.min.js';
import { createHuman, randomLook } from './human.js';
import { Animator } from './anim.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, rng, smoothstep } from './util.js';
import { groundHeight, WATER_Y, clampWorld, onPier } from './city.js';

export class Player {
  constructor(scene, city, q) {
    this.scene = scene;
    this.city = city;
    this.q = q;
    this.x = 262;
    this.z = 46;
    this.y = 0.15;
    this.vx = this.vz = this.vy = 0;
    this.dir = Math.PI;
    this.grounded = true;
    this.mode = 'foot'; // foot | car
    this.st = { speed: 0, turn: 0, mode: null, arms: null, look: { yaw: 0, pitch: 0 }, seatH: 0.46 };
    this.seat = null;
    this.level = null; // the height of the floor you are on upstairs in a building (null: down in the street)
    this.swimming = false;
    this.air = 0;
    this.stumbleT = 0;
    this.onStep = null;
    this.hp = 100;
    this.armor = 0;
    this.dead = false;
  }

  setLook(seed) {
    const r = rng(seed);
    const kind = r() < 0.3 ? 'beach' : 'city';
    const spec = randomLook(r, kind);
    if (spec.age === 'kid' || spec.age === 'old') spec.age = 'adult';
    spec.seed = r();
    spec.height = clamp(spec.height, 1.6, 1.88);
    this.setSpec(spec);
  }
  // a look from the shops (or a saved one): the same person, new clothes or hair
  setSpec(spec) {
    if (this.h) {
      this.scene.remove(this.h.root);
      this.h.mesh.geometry.dispose();
    }
    this.spec = spec;
    this.h = createHuman(spec);
    this.h.mesh.castShadow = true;
    this.h.mesh.frustumCulled = false;
    this.scene.add(this.h.root);
    this.anim = new Animator(this.h);
    this.anim.onStep = (side, s) => this.onStep && this.onStep(side, s, this);
    this.sync();
  }
  // shopping: new clothes ('outfit', 'beach'), sunglasses, a cap, a haircut, a new hair colour
  restyle(what, seed = Math.random() * 1e6) {
    const old = this.spec;
    const r = rng(Math.floor(seed));
    let spec = JSON.parse(JSON.stringify(old));
    if (what === 'outfit' || what === 'beach') {
      const fresh = randomLook(r, what === 'beach' ? 'beach' : 'city');
      // the same body, face and hair: only the clothes (and what goes with them) are new
      for (const k of ['age', 'male', 'tone', 'height', 'build', 'hair', 'hairColor', 'face', 'seed']) fresh[k] = old[k];
      fresh.sunglasses = old.sunglasses;
      if (fresh.age === 'kid' || fresh.age === 'old') fresh.age = 'adult';
      spec = fresh;
    } else if (what === 'shades') spec.sunglasses = true;
    else if (what === 'cap') {
      const caps = ['#ff3d6e', '#26c6da', '#ffca28', '#7c4dff', '#00e676', '#ff7043', '#1f3b63', '#222222', '#c62828', '#ffffff'].filter((c) => c !== old.cap);
      spec.cap = caps[Math.floor(r() * caps.length)];
      spec.capBack = r() < 0.4;
      spec.sunhat = null;
    } else if (what === 'nocap') {
      spec.cap = null;
      spec.sunhat = null;
    } else if (what === 'haircut') {
      const list = (old.male ? ['short', 'buzz', 'side', 'curly', 'afro', 'long', 'bald'] : ['long', 'ponytail', 'bun', 'bob', 'afro', 'curlylong', 'short']).filter((h) => h !== old.hair);
      spec.hair = list[Math.floor(r() * list.length)];
      spec.cap = null; // (you take the cap off at the hairdresser's)
    } else if (what === 'dye') {
      const list = ['black', 'dark', 'brown', 'light', 'blonde', 'platinum', 'red', 'pink', 'blue'].filter((c) => c !== old.hairColor);
      spec.hairColor = list[Math.floor(r() * list.length)];
      if (spec.hair === 'bald') spec.hair = old.male ? 'buzz' : 'bob';
    }
    const vis = this.h ? this.h.root.visible : true;
    this.setSpec(spec);
    this.h.root.visible = vis;
    return spec;
  }

  get eye() {
    return this.h ? this.h.dims.eyeY : 1.6;
  }

  sync() {
    if (!this.h) return;
    this.h.root.position.set(this.x, this.y, this.z);
    this.h.root.rotation.y = this.dir;
  }

  // the floor under your feet (on an upper floor of a building it is that floor)
  ground(x, z) {
    return this.level != null ? this.level : groundHeight(x, z, this.y);
  }

  // on foot
  update(dt, input, camYaw, ctx) {
    const st = this.st;
    st.mode = null;
    st.arms = null;
    if (this.dead) {
      // knocked out: lying on the ground until you wake up in hospital
      this.vx = this.vz = this.vy = 0;
      if (this.seat) this.standUp(ctx);
      this.y = this.swimming ? damp(this.y, WATER_Y - 0.2, 4, dt) : damp(this.y, this.ground(this.x, this.z), 10, dt);
      st.mode = 'ko';
      st.speed = st.turn = 0;
      st.look = null;
      this.anim.update(dt, st);
      this.sync();
      return;
    }
    const aim = ctx.aim;
    const ax = input.axis();
    const mag = Math.min(1, Math.hypot(ax.x, ax.y));
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
    let wx = fx * ax.y + rx * ax.x, wz = fz * ax.y + rz * ax.x;
    const wl = Math.hypot(wx, wz);
    if (wl > 1e-3) {
      wx /= wl;
      wz /= wl;
    }
    const sprint = input.down('ShiftLeft', 'ShiftRight', 'btn:sprint');
    const depth = WATER_Y - this.ground(this.x, this.z);
    this.swimming = depth > 1.15 && this.y < WATER_Y - 0.5;
    const wading = !this.swimming && depth > 0.35;
    let vmax;
    if (this.swimming) vmax = sprint ? 1.9 : 1.15;
    else if (ax.analog) vmax = sprint ? 5.6 : mag < 0.85 ? lerp(0.9, 2.0, mag / 0.85) : 3.1;
    else vmax = sprint ? 5.6 : 1.95;
    if (wading) vmax *= 0.55;
    if (aim) vmax = Math.min(vmax, 2.6); // walking while aiming

    // getting up from a bench
    if (this.seat && (mag > 0.2 || input.hit('Space', 'btn:jump'))) this.standUp(ctx); // E is handled in main.js (it would undo the sit in the same frame)

    if (this.seat) {
      const s = this.seat;
      this.x = damp(this.x, s.x, 8, dt);
      this.z = damp(this.z, s.z, 8, dt);
      this.y = s.y;
      this.dir = dampAngle(this.dir, s.rot, 8, dt);
      this.vx = this.vz = 0;
      st.mode = s.lie ? 'lie' : 'sit';
      st.seatH = s.h;
      if (s.lie) {
        this.x = s.x + Math.sin(s.rot) * 0.85;
        this.z = s.z + Math.cos(s.rot) * 0.85;
        this.y = s.y + s.h - 0.02;
      }
    } else {
      const tvx = wx * vmax * (mag > 0.05 ? 1 : 0), tvz = wz * vmax * (mag > 0.05 ? 1 : 0);
      const k = this.grounded || this.swimming ? (mag > 0.05 ? 9 : 12) : 1.5;
      this.vx = damp(this.vx, tvx, k, dt);
      this.vz = damp(this.vz, tvz, k, dt);
      if (this.stumbleT > 0) {
        this.stumbleT -= dt;
        st.mode = 'stumble';
      }
      // move with a step-height rule (curbs yes, walls no)
      const ox = this.x, oz = this.z;
      const tryMove = (nx, nz) => {
        const g = this.ground(nx, nz);
        if (g - this.y > 0.5 && !this.swimming) return false;
        this.x = nx;
        this.z = nz;
        return true;
      };
      if (!tryMove(ox + this.vx * dt, oz + this.vz * dt)) {
        if (!tryMove(ox + this.vx * dt, oz)) tryMove(ox, oz + this.vz * dt);
      }
      this.city.collide(this, 0.32, this.y);
      this.collideCars(ctx.cars);
      clampWorld(this);
      // vertical
      const g = this.ground(this.x, this.z);
      if (this.swimming) {
        this.vy = 0;
        const sy = WATER_Y - 1.28 + (ctx.wave ? ctx.wave(this.x, this.z) : 0);
        this.y = damp(this.y, sy, 4, dt);
        this.grounded = false;
        if (depth < 1.1) {
          this.swimming = false;
          this.y = Math.max(this.y, g);
        }
      } else {
        if (this.grounded && input.hit('Space', 'btn:jump') && !wading) {
          this.vy = 4.3;
          this.grounded = false;
          this.air = 0;
        }
        this.vy -= 17 * dt;
        this.y += this.vy * dt;
        if (this.y <= g) {
          if (!this.grounded && this.vy < -3 && this.onLand) this.onLand(this);
          this.y = this.grounded ? damp(this.y, g, 20, dt) : g;
          if (Math.abs(this.y - g) < 0.01) this.y = g;
          this.y = Math.max(this.y, g - 0.02);
          this.vy = 0;
          this.grounded = true;
        } else if (this.y - g < 0.2 && this.vy <= 0 && this.grounded) {
          // stick to stairs and curbs going down
          this.y = damp(this.y, g, 18, dt);
          this.vy = 0;
        } else {
          this.grounded = false;
        }
        // into the sea from the pier
        if (WATER_Y - g > 1.15 && this.y < WATER_Y - 0.6) {
          this.swimming = true;
          if (this.onSplash) this.onSplash(this);
        }
      }
      this.air = this.grounded ? 0 : this.air + dt;
      const sp = Math.hypot(this.vx, this.vz);
      if (aim && !this.swimming) {
        // aiming: face where you aim, walk any way (backwards when you back off)
        const prev = this.dir;
        this.dir = dampAngle(this.dir, aim.yaw - (aim.blade || 0), 16, dt);
        st.turn = wrapAngle(this.dir - prev) / Math.max(dt, 1e-3) * 0.3;
        const along = this.vx * Math.sin(this.dir) + this.vz * Math.cos(this.dir);
        st.speed = this.grounded ? (along < -0.3 * sp ? -sp : sp) : st.speed;
      } else {
        if (sp > 0.25) {
          const prev = this.dir;
          this.dir = dampAngle(this.dir, Math.atan2(this.vx, this.vz), sp > 3 ? 9 : 11, dt);
          st.turn = wrapAngle(this.dir - prev) / Math.max(dt, 1e-3);
        } else st.turn = 0;
        st.speed = this.grounded || this.swimming ? sp : st.speed;
      }
      if (this.swimming) st.mode = sp > 0.3 ? 'swim' : 'tread';
      else if (!this.grounded && this.air > 0.12) st.mode = 'jump';
    }

    st.beat = undefined;
    // the head follows the camera a little when standing (and looks along the gun when aiming)
    const ly = wrapAngle(camYaw - this.dir);
    st.look = Math.abs(ly) < 1.7 && !this.seat?.lie ? { yaw: ly * 0.8, pitch: 0 } : null;
    if (aim) st.look = { yaw: wrapAngle(aim.yaw - this.dir), pitch: -aim.pitch * 0.8 };
    if (ctx.lookAt) {
      const dx = ctx.lookAt.x - this.x, dz = ctx.lookAt.z - this.z;
      st.look = { yaw: wrapAngle(Math.atan2(dx, dz) - this.dir), pitch: 0.05 };
    }
    this.anim.update(dt, st);
    this.sync();
  }

  collideCars(cars) {
    if (!cars) return;
    for (const c of cars.cars) {
      const dx = this.x - c.x, dz = this.z - c.z;
      if (dx * dx + dz * dz > 30) continue;
      if (this.y > c.y + c.m.cabin[1][1] + 0.1) continue; // standing on the roof
      const fx = Math.sin(c.h), fz = Math.cos(c.h);
      const f = dx * fx + dz * fz, l = dx * fz - dz * fx;
      const hl = c.m.L / 2 + 0.3, hw = c.m.W / 2 + 0.3;
      if (Math.abs(f) < hl && Math.abs(l) < hw) {
        const pf = hl - Math.abs(f), pl = hw - Math.abs(l);
        if (pf < pl) {
          this.x += fx * Math.sign(f) * pf;
          this.z += fz * Math.sign(f) * pf;
        } else {
          this.x += fz * Math.sign(l) * pl;
          this.z += -fx * Math.sign(l) * pl;
        }
        // a moving car nudges you
        if (Math.abs(c.v) > 2.5 && this.stumbleT <= 0) {
          this.stumbleT = 0.7;
          this.vx += fx * c.v * 0.5;
          this.vz += fz * c.v * 0.5;
          if (this.onNudge) this.onNudge(c);
        }
      }
    }
  }

  // sitting down on a bench, café chair, bar stool or sun lounger
  trySit(people) {
    let best = null, bd = 1.7;
    for (const s of this.city.benches) {
      const d = Math.hypot(s.x - this.x, s.z - this.z);
      if (d < bd && !people.taken.has(s) && Math.abs(s.y - this.y) < 1) {
        bd = d;
        best = s;
      }
    }
    if (!best) return false;
    this.seat = best;
    people.taken.add(best);
    return true;
  }
  standUp(ctx) {
    const s = this.seat;
    if (!s) return;
    if (ctx.people) ctx.people.taken.delete(s);
    this.seat = null;
    // step out in front, or wherever there is room (chairs stand at tables, beds are long)
    const fx = Math.sin(s.rot), fz = Math.cos(s.rot), off = s.lie ? 1.45 : 0.6;
    const tries = [[fx * off, fz * off], [fz * 0.65, -fx * 0.65], [-fz * 0.65, fx * 0.65], [-fx * 0.6, -fz * 0.6]];
    let best = tries[0];
    for (const t of tries) {
      const p = { x: s.x + t[0], z: s.z + t[1] };
      if (!this.city.collide(p, 0.3, s.y)) {
        best = t;
        break;
      }
    }
    this.x = s.x + best[0];
    this.z = s.z + best[1];
    this.y = this.ground(this.x, this.z);
  }

  hide(v) {
    if (this.h) this.h.root.visible = !v;
  }
}

// ------------------------------------------------------------------ camera
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _t = new THREE.Vector3(), _look = new THREE.Vector3();

export class CameraRig {
  constructor(camera, city) {
    this.camera = camera;
    this.city = city;
    this.yaw = Math.PI;
    this.pitch = 0.16;
    this.dist = 3.9;
    this.cur = 3.9;
    this.carDist = 7.2;
    this.pivot = new THREE.Vector3();
    this.shake = 0;
    this.fov = 62;
    this.lastManual = -10;
    this.aimW = 0;
  }

  // The camera's middle point follows you, always the same distance behind at the same speed, also when one
  // picture takes longer than the next. (Just moving it part of the way every time made you shake back and
  // forth on the screen when the pictures came unevenly.)
  follow(to, k, dt) {
    const was = this.lastTo || (this.lastTo = to.clone());
    const jump = was.distanceToSquared(to) > 9 || dt <= 0;
    const e = Math.exp(-k * dt);
    for (const a of ['x', 'y', 'z']) {
      const lag = jump ? 0 : (to[a] - was[a]) / dt / k;
      this.pivot[a] = to[a] - lag + (this.pivot[a] - (jump ? to[a] : was[a]) + lag) * e;
    }
    was.copy(to);
  }
  update(dt, input, target, settings, time) {
    const sens = settings.sens || 1;
    const invert = settings.invert ? -1 : 1;
    const manual = input.lookX !== 0 || input.lookY !== 0;
    const zoom = clamp(this.fov / 55, 0.2, 1); // slower to turn while looking through a scope
    this.yaw -= input.lookX * 0.0024 * sens * zoom;
    this.pitch = clamp(this.pitch + input.lookY * 0.0024 * sens * invert * zoom, target.plane ? -0.55 : -1.5, target.cabin ? 0.9 : 1.15); // (-1.5: straight up at the sky)
    if (manual) this.lastManual = time;
    if (input.wheel) {
      if (target.plane) this.planeZoom = clamp((this.planeZoom || 1) + input.wheel * 0.06, 0.5, 2);
      else if (target.car) this.carDist = clamp(this.carDist + input.wheel * 0.8, 4.5, 14);
      else this.dist = clamp(this.dist + input.wheel * 0.4, 1.8, 8);
    }
    let dist, fov;
    if (target.cabin) {
      // from a seat in the train, looking out
      const c = target.cabin;
      this.pivot.set(c.x, c.y + target.eye, c.z);
      this.pivotJump = false;
      dist = 0.06;
      this.cur = 0.06;
      fov = 66;
    } else if (target.plane) {
      // behind and a little above the plane, swinging round with it
      const P = target.plane, S = P.spec;
      _t.set(P.x, P.y + S.mid + S.L * 0.1, P.z);
      dist = (S.cam + Math.min(P.v * 0.05, 4)) * (this.planeZoom || 1);
      fov = 62 + Math.min(P.v * 0.08, 10);
      if (time - this.lastManual > 1.3 && (P.v > 2 || P.air)) {
        this.yaw = dampAngle(this.yaw, P.h, P.air ? 3 : 2, dt);
        this.pitch = damp(this.pitch, clamp(0.16 - P.pitch * 0.8, -0.5, 0.9), 2, dt);
      }
      this.follow(_t, 20, dt);
      if (this.pivotJump) {
        this.pivot.copy(_t);
        this.pivotJump = false;
      }
    } else if (target.car) {
      const car = target.car;
      // shooting out of the window: the camera a little higher and flatter, to see over the roof
      this.driveW = damp(this.driveW || 0, target.aim ? 1 : 0, 8, dt);
      _t.set(car.x, car.y + (car.bump || 0) + 1.45 + 0.8 * this.driveW, car.z);
      const sp = Math.abs(car.v);
      dist = this.carDist + Math.min(sp * 0.05, 2);
      fov = 63 + Math.min(sp * 0.35, 14);
      if (target.aim) {
        // (keeps pointing the same way out of the car, also round the corners)
        if (this.carH !== undefined) this.yaw += wrapAngle(car.h - this.carH);
        this.lastManual = time;
      } else if (time - this.lastManual > 1.3 && sp > 1.5) {
        const back = car.v < -1 ? car.h + Math.PI : car.h;
        this.yaw = dampAngle(this.yaw, back, 2.6, dt);
        this.pitch = damp(this.pitch, 0.2, 1.5, dt);
      }
      this.carH = car.h;
      this.follow(_t, 14, dt);
    } else if (target.showcase) {
      // choosing who you are: the camera in front of you, a little to the side so that you stand
      // next to the menu (above it on a phone held upright), swaying slowly
      const p = target.player, cam = this.camera, upright = cam.aspect < 0.9;
      this.yaw = dampAngle(this.yaw, p.dir + Math.PI + Math.sin(time * 0.3) * 0.32, 2.4, dt);
      this.pitch = damp(this.pitch, upright ? 0.04 : 0.07, 3, dt);
      const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
      const side = upright ? 0 : clamp(0.32 + (cam.aspect - 1.2) * 0.55, 0.3, 0.85);
      _t.set(p.x + rx * side, p.y + (upright ? -0.3 : 0.98), p.z + rz * side);
      dist = upright ? 6.4 : 3.1;
      fov = 40;
      this.pivot.lerp(_t, 1 - Math.exp(-6 * dt));
      if (this.pivotJump) {
        this.pivot.copy(_t);
        this.pivotJump = false;
      }
    } else if (target.player.dead) {
      // down: the camera drifts up and away and slowly circles you, zooming in a little as it goes
      const p = target.player, t = Math.max(0, target.deathT || 0);
      if (!this.dying) {
        this.dying = true;
        this.spin = Math.random() < 0.5 ? -1 : 1;
        this.pitch = Math.max(this.pitch, 0.25);
      }
      this.yaw += dt * this.spin * lerp(0.42, 0.13, Math.min(1, t / 2.5));
      this.pitch = damp(this.pitch, 0.78, 0.55, dt);
      _t.set(p.x, p.y + 0.45, p.z);
      dist = lerp(3.2, 8.5, Math.min(1, t / 5.5) * (2 - Math.min(1, t / 5.5)));
      fov = 44;
      this.pivot.lerp(_t, 1 - Math.exp(-4 * dt));
    } else {
      const p = target.player;
      const sitting = !!p.seat;
      // aiming: in close over the right shoulder
      this.aimW = damp(this.aimW, target.aim ? 1 : 0, 10, dt);
      // the sniper rifle's scope: the camera goes to your eye and zooms right in
      this.scopeW = damp(this.scopeW || 0, target.scope ? 1 : 0, 12, dt);
      if (this.scopeW < 0.002) this.scopeW = 0;
      const aw = this.aimW, sw = this.scopeW;
      _t.set(p.x, p.y + (sitting ? 1.0 : p.swimming ? 0.35 : p.dead ? 0.6 : p.eye + 0.05 - 0.05 * aw * (1 - sw)), p.z);
      // look over the right shoulder a little
      const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
      _t.x += rx * lerp(0.35, 0.62, aw) * (1 - sw);
      _t.z += rz * lerp(0.35, 0.62, aw) * (1 - sw);
      // closer in small rooms
      dist = lerp(lerp(p.unit ? Math.min(this.dist, 2.7) : this.dist, 1.9, aw), 0.1, sw);
      fov = lerp(lerp(60 + Math.min(Math.hypot(p.vx, p.vz) * 0.9, 6), 50, aw), 15, sw);
      this.follow(_t, p.grounded ? 18 : 10, dt);
      if (this.pivotJump) {
        this.pivot.copy(_t);
        this.pivotJump = false;
      }
    }
    this.fov = damp(this.fov, fov, this.dying ? 0.7 : this.scopeW > 0 ? 14 : 3, dt);
    if (!target.car) {
      this.driveW = 0;
      this.carH = undefined;
    }
    const pitch = this.pitch - 0.13 * (this.driveW || 0);
    const cp = Math.cos(pitch), sp2 = Math.sin(pitch);
    _d.set(-Math.sin(this.yaw) * cp, sp2, -Math.cos(this.yaw) * cp); // from pivot towards the camera
    // Looking up at the sky: there is no room for the camera under the ground, so it stays low behind you
    // (or your car), comes closer, and only turns its nose up.
    const up = Math.max(0, -pitch), foot = !target.car && !target.plane && !target.showcase && !!target.player && !target.player.dead;
    _look.copy(_d).negate();
    if (up > 0 && (foot || target.car)) {
      const who = foot ? target.player : target.car, w = smoothstep(0.1, 0.9, up), sw = this.scopeW || 0;
      const back = Math.max(cp * dist, foot ? 0.95 * (1 - sw) : who.m.L / 2 + 1.3);
      const y = Math.max(sp2 * dist, Math.min(0, who.y + lerp(0.4, foot ? 1.15 : 0.8, w) - this.pivot.y) * (1 - sw));
      _d.set(-Math.sin(this.yaw) * back, y, -Math.cos(this.yaw) * back);
      dist = _d.length();
      _d.divideScalar(dist || 1);
    }
    // keep the camera out of buildings
    _o.copy(this.pivot);
    const hit = this.city.raycast(_o, _d, dist + 0.3);
    const want = target.cabin ? dist : Math.max(lerp(0.6, 0.08, this.scopeW || 0), Math.min(dist, hit - 0.35));
    this.cur = want < this.cur ? damp(this.cur, want, 25, dt) : damp(this.cur, want, 3, dt);
    const cam = this.camera;
    cam.position.copy(this.pivot).addScaledVector(_d, this.cur);
    const lv = target.player && !target.car && !target.plane ? target.player.level : null;
    const g = lv != null ? lv : groundHeight(cam.position.x, cam.position.z, cam.position.y);
    cam.position.y = Math.max(cam.position.y, Math.max(g, onPier(cam.position.x, cam.position.z) ? g : WATER_Y) + 0.28);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.5);
      const s = this.shake * 0.12;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      cam.position.z += (Math.random() - 0.5) * s;
    }
    if (up > 0) {
      // (level: at you; the more you look up, the more exactly where you point)
      const k = Math.min(1, up / 0.15);
      _t.copy(cam.position).addScaledVector(_look, Math.max(0.5, this.cur)).lerp(this.pivot, 1 - k);
      cam.lookAt(_t);
    } else cam.lookAt(this.pivot);
    if (Math.abs(cam.fov - this.fov) > 0.05) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }
  // back on your feet: a normal camera straight away
  endDeath() {
    this.dying = false;
    this.scopeW = 0;
    this.fov = 60;
    this.cur = this.dist;
  }
}
