// Palmera Bay – an open-world walk around a sunny (and neon-lit) coastal city.
import * as THREE from '../lib/three.min.js';
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass } from '../lib/three.min.js';
import { City, groundHeight, onPier, placeName, BEACH_X, WATER_Y, WATERLINE } from './city.js';
import { Env } from './env.js';
import { People, TALK_R } from './npc.js';
import { Interiors } from './interiors.js';
import { Cars } from './cars.js';
import { Player, CameraRig } from './player.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { Sound } from './audio.js';
import * as Human from './human.js';
import { loadBodyTemplate } from './body.js';
import { setAniso } from './textures.js';
import { clamp, lerp, store, nextFrame } from './util.js';
import { tickPlayTime } from './playtime.js';

const params = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('touch', touch);
const QUALITY = {
  high: { name: 'high', low: false, shadows: true, shadowSize: 2048, shadowRange: 75, bloom: true, maxDpr: 2, aa: true },
  medium: { name: 'medium', low: false, shadows: true, shadowSize: 1024, shadowRange: 60, bloom: false, maxDpr: 1.5, aa: true },
  low: { name: 'low', low: true, shadows: true, shadowSize: 1024, shadowRange: 45, bloom: false, maxDpr: 1.25, aa: false },
};
const settings = Object.assign(
  { quality: touch ? 'low' : 'high', sens: 1, invert: false, volume: 0.8, music: 0.7, timeSpeed: 1, radio: true, look: 7, hour: 17.6 },
  store('palmera:settings') || {},
);
if (params.get('q')) settings.quality = params.get('q');
const save = () => store('palmera:settings', settings);
const q = QUALITY[settings.quality] || QUALITY.high;

// ------------------------------------------------------------------ renderer
const canvas = document.getElementById('c');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: q.aa && !q.bloom, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: params.has('pdb') });
} catch (e) {
  document.getElementById('loadMsg').textContent = 'Your browser could not start 3D graphics (WebGL). Try another browser.';
  throw e;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
// phones can drop the 3D context when memory runs low: tell the player and start again
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  console.warn('WebGL context lost');
  const m = document.getElementById('lost');
  if (m) m.hidden = false;
});
renderer.toneMapping = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping }[params.get('tm') || 'neutral'];
renderer.shadowMap.enabled = q.shadows;
renderer.shadowMap.type = q.low ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
const maxPr = Math.min(devicePixelRatio || 1, q.maxDpr);
let pixelRatio = q.low ? Math.min(maxPr, 1) : maxPr;
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
setAniso(renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xbfd8e8, 0.0035);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 1600);
camera.position.set(262, 3, 52);

let composer = null, bloom = null;
if (q.bloom) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.35, 0.55, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}
function resize() {
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (composer) {
    composer.setPixelRatio(pixelRatio);
    composer.setSize(innerWidth, innerHeight);
  }
}
addEventListener('resize', resize);

// ------------------------------------------------------------------ the world
const ui = new UI();
const input = new Input(canvas, document.getElementById('touchArea'));
const sound = new Sound();
sound.volume = settings.volume;
sound.musicVol = settings.music;
sound.radioOn = settings.radio;
const env = new Env(renderer, scene, q);
env.speed = settings.timeSpeed;
const city = new City(scene, q);
const people = new People(scene, city, q);
let cars, player, rig, interiors;
let state = 'loading';
let time = 0;
let car = null; // the car you are driving

const frustum = new THREE.Frustum(), projM = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 2.2);
const inView = (x, z) => {
  const dx = x - camera.position.x, dz = z - camera.position.z;
  if (dx * dx + dz * dz > 180 * 180) return false;
  sph.center.set(x, 1, z);
  return frustum.intersectsSphere(sph);
};
const wave = (x, z) => Math.sin(time * 1.25 + x * 0.21 + z * 0.13) * 0.05 + Math.sin(time * 0.8 - x * 0.07) * 0.04;

async function boot() {
  ui.progress('Waking up the city', 0.02);
  await nextFrame();
  try {
    await Promise.race([document.fonts.load("64px 'Pacifico'"), new Promise((r) => setTimeout(r, 2500))]);
  } catch (e) {
    /* the neon signs fall back to another script font */
  }
  // everyone's body is shaped from one sculpted base mesh (more detail on faster devices)
  ui.progress('Meeting the locals', 0.03);
  // (if the browser still had an older human.js, skeletonFor is missing: then the simple people are used)
  if (!params.has('simple') && Human.skeletonFor)
    try {
      await loadBodyTemplate({ skeletonFor: Human.skeletonFor, levels: q.low ? 0 : 1 });
    } catch (e) {
      console.warn('Could not load the body model, using the simple people instead.', e);
    }
  Human.initHumans();
  env.setHour(params.get('hour') ? parseFloat(params.get('hour')) : settings.hour);
  await city.build((m, f) => ui.progress(m, f * 0.6));
  ui.progress('Fueling the cars', 0.6);
  await nextFrame();
  cars = new Cars(scene, city, q);
  // real reflections on glass towers, car paint and car windows
  for (const m of city.allFacades) if (m.userData.family === 'glass') {
    m.envMapIntensity = 0.75;
    env.reflective.add(m);
  }
  for (const m of city.hm.reflective) env.reflective.add(m);
  cars.paint.envMapIntensity = 0.8;
  cars.glassMat.envMapIntensity = 1.0;
  env.reflective.add(cars.paint);
  env.reflective.add(cars.glassMat);
  await people.build((m, f) => ui.progress(m, f));
  player = new Player(scene, city, q);
  player.setLook(settings.look);
  if (params.get('pos')) {
    const [x, z] = params.get('pos').split(',').map(Number);
    player.x = x;
    player.z = z;
  }
  player.y = groundHeight(player.x, player.z);
  player.sync();
  interiors = new Interiors(scene, city, q);
  interiors.people = people;
  interiors.init();
  rig = new CameraRig(camera, city);
  rig.yaw = params.get('yaw') ? parseFloat(params.get('yaw')) : player.dir;
  rig.pivotJump = true;
  cars.populate(player);
  hookEvents();
  ui.progress('Opening the beach bar', 0.95);
  // a first frame so that the people spawn around you
  env.update(0, focusVec());
  rig.update(0.016, input, { player }, settings, 0);
  camera.updateMatrixWorld();
  projM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(projM);
  people.update(0.016, peopleCtx(true));
  for (let i = 0; i < 20; i++) people.update(0.05, peopleCtx(false));
  interiors.warm(player);
  // compile the shaders before the curtain goes up
  try {
    renderer.compile(scene, camera);
  } catch (e) {
    /* compile is only a speed-up */
  }
  await nextFrame();
  ui.hideLoading();
  state = 'title';
  ui.show('title', true);
  if (params.has('auto')) play();
  requestAnimationFrame(frame);
}

const _focus = new THREE.Vector3();
function focusVec() {
  if (car) return _focus.set(car.x, car.y, car.z);
  return _focus.set(player.x, player.y, player.z);
}

function peopleCtx(initial) {
  return {
    focus: focusVec(), player, playerCar: car, hour: env.hour, cars, inView, camPos: camera.position, beat: sound.beat, wave, initial,
    onBump: (n) => {
      sound.bump();
      if (rig) rig.shake = Math.max(rig.shake, 0.15);
    },
    onHit: (n) => {
      sound.bump();
      rig.shake = Math.max(rig.shake, 0.3);
    },
  };
}

// ------------------------------------------------------------------ playing
function play() {
  if (state === 'play') return;
  state = 'play';
  sound.start();
  ui.show('title', false);
  ui.show('pause', false);
  ui.show('hud', true);
  ui.show('touch', touch);
  document.body.classList.toggle('touch', touch);
  input.enabled = true;
  if (!touch && canvas.requestPointerLock) {
    try {
      const p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {
      /* drag to look instead */
    }
  }
  if (!store('palmera:seenHelp')) {
    ui.toast(touch ? 'Left thumb: walk · Right thumb: look around' : 'WASD to walk · Shift to run · Mouse to look', 5);
    store('palmera:seenHelp', 1);
  }
}
function pause() {
  if (state !== 'play') return;
  state = 'pause';
  input.enabled = false;
  input.unlock();
  ui.show('pause', true);
  syncSettingsUI();
}

function hookEvents() {
  input.onJoy = (on, x, y, dx, dy) => ui.joy(on, x, y, dx, dy);
  input.onUnlock = () => {
    if (state === 'play' && !touch) pause();
  };
  input.bindButtons(document.getElementById('touch'));
  player.onStep = (side, s, p) => {
    let surf = 'stone';
    if (onPier(p.x, p.z)) surf = 'wood';
    else if (p.x >= BEACH_X) surf = WATER_Y - groundHeight(p.x, p.z) > 0.1 ? 'water' : 'sand';
    else if (city.zones.park && p.x > city.zones.park.x0 && p.x < city.zones.park.x1 && p.z > city.zones.park.z0 && p.z < city.zones.park.z1) surf = 'grass';
    sound.footstep(surf, Math.hypot(p.vx, p.vz));
  };
  player.onSplash = () => sound.splash();
  player.onLand = () => sound.footstep(onPier(player.x, player.z) ? 'wood' : player.x >= BEACH_X ? 'sand' : 'stone', 4);
  player.onWave = (p) => people.greet(p);
  player.onDance = (p) => people.cheer(p);
  player.onNudge = () => {
    sound.bump();
    rig.shake = 0.2;
  };

  document.getElementById('play').onclick = () => play();
  document.getElementById('resume').onclick = () => play();
  document.getElementById('pauseBtn').onclick = (e) => {
    e.preventDefault();
    pause();
  };
  document.getElementById('newLook').onclick = () => {
    settings.look = Math.floor(Math.random() * 1e6);
    save();
    player.setLook(settings.look);
  };
  for (const b of document.querySelectorAll('[data-hour]'))
    b.onclick = () => {
      settings.hour = parseFloat(b.dataset.hour);
      env.setHour(settings.hour);
      save();
      syncSettingsUI();
    };
  const bind = (id, key, conv, after) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.oninput = el.onchange = () => {
      settings[key] = conv(el);
      save();
      if (after) after();
    };
  };
  bind('sens', 'sens', (e) => parseFloat(e.value));
  bind('invert', 'invert', (e) => e.checked);
  bind('vol', 'volume', (e) => parseFloat(e.value), () => sound.setVolume(settings.volume));
  bind('music', 'music', (e) => parseFloat(e.value), () => (sound.musicVol = settings.music));
  bind('radio', 'radio', (e) => e.checked, () => (sound.radioOn = settings.radio));
  bind('tspeed', 'timeSpeed', (e) => parseFloat(e.value), () => (env.speed = settings.timeSpeed));
  bind('quality', 'quality', (e) => e.value, () => {
    document.getElementById('qnote').hidden = false;
  });
  syncSettingsUI();
  document.getElementById('reload').onclick = () => location.reload();
  addEventListener('keydown', (e) => {
    if ((e.code === 'Escape' || e.code === 'KeyP') && state === 'play') pause();
    else if ((e.code === 'Escape' || e.code === 'KeyP') && state === 'pause' && e.code === 'KeyP') play();
    else if (e.code === 'Enter' && state === 'title') play();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
}
function syncSettingsUI() {
  const setv = (id, v) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.type === 'checkbox') el.checked = v;
    else el.value = v;
  };
  setv('sens', settings.sens);
  setv('invert', settings.invert);
  setv('vol', settings.volume);
  setv('music', settings.music);
  setv('radio', settings.radio);
  setv('tspeed', settings.timeSpeed);
  setv('quality', settings.quality);
  for (const b of document.querySelectorAll('[data-hour]')) b.classList.toggle('sel', Math.abs(parseFloat(b.dataset.hour) - env.hour) < 2.5);
}

// ------------------------------------------------------------------ per frame
let last = performance.now();
let frameAvg = 16, resT = 0, crashT = 0, fpsT = 0, fpsN = 0;
const carInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

function enterCar(c) {
  car = c;
  car.state = 'player';
  car.v = 0;
  player.hide(true);
  player.emote = null;
  rig.yaw = car.h;
  rig.pitch = 0.2;
  sound.bump();
  ui.toast(touch ? 'Joystick to drive · ⤒ handbrake' : 'W/S drive · A/D steer · Space handbrake · H horn', 3.5);
}
function exitCar() {
  if (Math.abs(car.v) > 2.5) {
    ui.toast('Slow down first!', 1.5);
    return;
  }
  const c = car;
  const lx = Math.cos(c.h), lz = -Math.sin(c.h);
  let placed = false;
  for (const side of [1, -1]) {
    const px = c.x + lx * side * (c.m.W / 2 + 0.6), pz = c.z + lz * side * (c.m.W / 2 + 0.6);
    const probe = { x: px, z: pz };
    city.collide(probe, 0.32, groundHeight(px, pz));
    if (Math.hypot(probe.x - px, probe.z - pz) < 0.2) {
      player.x = px;
      player.z = pz;
      placed = true;
      break;
    }
  }
  if (!placed) {
    player.x = c.x + lx * (c.m.W / 2 + 0.6);
    player.z = c.z + lz * (c.m.W / 2 + 0.6);
  }
  player.y = groundHeight(player.x, player.z);
  player.vx = player.vz = player.vy = 0;
  player.dir = c.h;
  player.hide(false);
  player.sync();
  c.state = 'parked';
  c.v = 0;
  c.brake = 0;
  c.dirty = true;
  car = null;
  rig.pivotJump = true;
  sound.bump();
}

function nearest(list, x, z, r, filter) {
  let best = null, bd = r;
  for (const o of list) {
    if (filter && !filter(o)) continue;
    const d = Math.hypot(o.x - x, o.z - z);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min(0.1, (now - last) / 1000);
  last = now;
  const dt = Math.min(raw, 0.05);
  frameAvg = lerp(frameAvg, raw * 1000, 0.05);
  const playing = state === 'play';
  const wdt = state === 'pause' ? 0 : dt;
  time += wdt;

  let prompt = null;
  if (playing) tickPlayTime(dt);
  if (!car) {
    if (playing) {
      // talk, sit, drive
      const here = player.unit || null;
      const talkTo = nearest(people.active, player.x, player.z, TALK_R, (n) => n.state !== 'off' && (n.unit || null) === here);
      const door = player.seat ? null : interiors.doorNear(player);
      const doorFirst = door && (!talkTo || Math.hypot(door.x - player.x, door.z - player.z) < Math.hypot(talkTo.x - player.x, talkTo.z - player.z) - 0.3);
      const parked = cars.nearestCar(player.x, player.z, 2.4);
      const k = touch ? '' : '<b>E</b> ';
      const f = touch ? '' : '<b>F</b> ';
      if (player.seat) prompt = k + 'Stand up';
      else if (doorFirst) prompt = k + (door.target > 0.5 ? 'Close the door' : 'Open the door');
      else if (talkTo) prompt = k + 'Talk';
      else if (city.benches.some((s) => Math.abs(s.x - player.x) + Math.abs(s.z - player.z) < 1.8 && !people.taken.has(s))) prompt = k + 'Sit down';
      if (parked && parked.state === 'parked' && !player.seat) prompt = (prompt ? prompt + '&nbsp;&nbsp; ' : '') + f + 'Drive';
      if (input.hit('KeyE', 'btn:act')) {
        if (player.seat) player.standUp({ people });
        else if (doorFirst) interiors.toggle(door);
        else if (!people.talk(player.x, player.z, player.dir, { hour: env.hour, player })) player.trySit(people);
      }
      if (input.hit('KeyF', 'btn:car') && !player.seat) {
        if (parked && parked.state === 'parked') enterCar(parked);
        else if (parked) ui.toast('Someone is driving that one!', 1.6);
        else ui.toast('Find a parked car to drive', 1.6);
      }
    }
    player.update(wdt, input, rig.yaw, { cars, people, wave, beat: sound.beat, lookAt: talkingTo() });
  } else if (playing) {
    const a = input.axis();
    carInput.throttle = Math.max(0, a.y);
    carInput.brake = Math.max(0, -a.y);
    carInput.steer = a.x;
    carInput.handbrake = input.down('Space', 'btn:jump');
    if (input.hit('KeyH', 'btn:horn')) people.honk(car);
    cars.playerDrive(car, wdt, carInput, {
      onCrash: (v) => {
        if (crashT > 0) return;
        crashT = 0.4;
        sound.crash(v);
        rig.shake = Math.min(1, v / 14);
      },
    });
    prompt = Math.abs(car.v) < 2.5 ? (touch ? 'Get out' : '<b>F</b> Get out') : null;
    if (input.hit('KeyF', 'btn:car')) exitCar();
  }
  if (state === 'title') {
    // slow orbit around you on the title screen
    rig.yaw += dt * 0.08;
  }
  crashT -= dt;

  env.update(wdt, focusVec());
  city.update(wdt, env.night, time);
  const night = env.night;
  cars.update(wdt, {
    focus: focusVec(), player: car ? null : player, playerCar: car, peds: (x, z, r) => people.near(x, z, r), inView, night,
    onHonk: (c) => sound.honk(Math.hypot(c.x - player.x, c.z - player.z)),
  });
  people.update(wdt, peopleCtx(false));
  interiors.update(wdt, player, !!car);
  if (car) {
    player.x = car.x;
    player.z = car.z;
    player.y = car.y;
  }
  rig.update(dt, playing ? input : { lookX: 0, lookY: 0, wheel: 0 }, car ? { car } : { player }, settings, time);
  camera.updateMatrixWorld();
  projM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(projM);

  // HUD
  if (state !== 'loading') {
    ui.clock(env.hour);
    const f = focusVec();
    ui.setPlace(!car && interiors.inside ? interiors.inside.name : placeName(f.x, f.z));
    ui.radar(city, f.x, f.z, car ? car.h : player.dir, rig.yaw, MARKS);
    ui.speed(car ? car.v : null);
    ui.prompt(playing ? prompt : null);
    document.body.classList.toggle('driving', !!car);
    ui.update(dt);
    const list = [];
    for (const n of people.active) {
      if (!n.bubble) continue;
      const d = camera.position.distanceTo(_bub.set(n.x, n.y, n.z));
      if (d > 28) continue;
      list.push({ text: n.bubble, x: n.x, y: n.y + n.h.dims.H + 0.42, z: n.z, d });
      if (n._said !== n.bubble) {
        n._said = n.bubble;
        sound.voice(n.kid ? 330 : n.spec.male ? 135 : 225, d);
      }
    }
    list.sort((a, b) => b.d - a.d);
    ui.bubbles(list.slice(-6), camera, innerWidth, innerHeight);
  }

  // sound
  let trafficDist = 99;
  for (const c of cars.cars) if (c.state === 'traffic') trafficDist = Math.min(trafficDist, Math.hypot(c.x - player.x, c.z - player.z));
  const bar = city.bar;
  sound.update(dt, {
    x: player.x, night, inCar: !!car, carV: car ? car.v : 0, throttle: carInput.throttle * (car ? 1 : 0), skid: car && carInput.handbrake && Math.abs(car.v) > 5,
    horn: car && input.down('KeyH', 'btn:horn') && playing, trafficDist, barDist: bar ? Math.hypot(bar.x - player.x, bar.z - player.z) : undefined,
    party: smooth01((env.hour >= 12 ? env.hour - 19 : env.hour + 5) * 0.8) * (env.hour >= 12 || env.hour < 3.5 ? 1 : 0),
  });

  if (bloom) {
    bloom.strength = 0.18 + night * 0.62;
    bloom.threshold = lerp(6, 0.85, night); // HDR values before tone mapping: by day only real highlights glow
  }
  if (composer) composer.render();
  else renderer.render(scene, camera);
  input.endFrame();

  // keep the frame rate up by changing the resolution
  resT += raw;
  if (resT > 1.5 && state === 'play') {
    resT = 0;
    const minPr = Math.max(0.5, maxPr * 0.5);
    if (frameAvg > 24 && pixelRatio > minPr) {
      pixelRatio = Math.max(minPr, pixelRatio * 0.88);
      resize();
    } else if (frameAvg < 15.5 && pixelRatio < maxPr) {
      pixelRatio = Math.min(maxPr, pixelRatio * 1.07);
      resize();
    }
  }
  fpsT += raw;
  fpsN++;
  if (fpsT > 1 && ui.el.fps && params.has('fps')) {
    ui.el.fps.hidden = false;
    ui.el.fps.textContent = `${Math.round(fpsN / fpsT)} fps · ${pixelRatio.toFixed(2)}x · ${renderer.info.render.calls} calls`;
    fpsT = fpsN = 0;
  }
}
const _bub = new THREE.Vector3();
const smooth01 = (x) => clamp(x, 0, 1);
const MARKS = [
  { x: 296, z: 22, icon: '🍹' },
  { x: 410, z: 0, icon: '🎣' },
];
function talkingTo() {
  for (const n of people.active) if (n.state === 'talk' && Math.hypot(n.x - player.x, n.z - player.z) < 3.5) return n;
  return null;
}

boot().catch((e) => {
  console.error(e);
  ui.progress('Something went wrong: ' + e.message, 1);
});

// for testing in the browser console
// run the world for n steps without drawing (used to test the simulation)
function sim(n, dt = 0.05) {
  for (let i = 0; i < n; i++) {
    time += dt;
    env.update(dt, focusVec());
    city.update(dt, env.night, time);
    cars.update(dt, { focus: focusVec(), player: car ? null : player, playerCar: car, peds: (x, z, r) => people.near(x, z, r), inView, night: env.night });
    people.update(dt, peopleCtx(false));
    interiors.update(dt, player, !!car);
  }
}
window.palmera = { sim, renderer, scene, camera, get interiors() { return interiors; }, get rig() { return rig; }, get player() { return player; }, get car() { return car; }, env, city, people, get cars() { return cars; }, settings, play, enterCar, exitCar };
