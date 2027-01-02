// Palmera Bay – an open-world walk around a sunny (and neon-lit) coastal city.
import * as THREE from '../lib/three.min.js';
import { Surroundings } from './gloss.js';
import { Puddles, wetAt } from './puddles.js';
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass } from '../lib/three.min.js';
import { Hills } from './hills.js';
import { City, groundHeight, onPier, placeName, BEACH_X, WATER_Y, WATERLINE } from './city.js';
import { Env } from './env.js';
import { Airport } from './airport.js';
import { Highway } from './highway.js';
import { Base } from './base.js';
import { Demolition } from './destroy.js';
import { Planes } from './planes.js';
import { Topple } from './topple.js';
import { Physics } from './physics.js';
import { People, TALK_R } from './npc.js';
import { Interiors } from './interiors.js';
import { Floors } from './floors.js';
import { Cars } from './cars.js';
import { Police } from './police.js';
import { FX } from './fx.js';
import { Arsenal } from './weapons.js';
import { Shops } from './shop.js';
import { Player, CameraRig } from './player.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { Sound } from './audio.js';
import * as Human from './human.js';
import { loadBodyTemplate } from './body.js';
import { Homes } from './homes.js';
import { Dealer } from './dealer.js';
import { LOOT } from './bag.js';
import { Rubies, RUBY_ICON } from './rubies.js';
import { setAniso, setTexScale } from './textures.js';
import { clamp, lerp, smoothstep, store, nextFrame, dampAngle } from './util.js';
import { tickPlayTime, savedName, cleanName } from './playtime.js';
import { Online } from './online.js';
import { setupLook } from './look.js';
import { Weather } from './weather.js';
import { Races } from './races.js';
import { Port } from './port.js';
import { Railway } from './railway.js';
import { Trains } from './trains.js';
import { Boats } from './boats.js';
import { CITY, OTHER, AWAY, local } from './places.js';
import { depart, arrival, welcome, leaving } from './travel.js';
import { SEA } from './layout.js';
import { Speedway } from './speedway.js';
import { Story, MISSION_COUNT } from './story.js';
import { CarRadio } from './radio.js';
import { AirForce } from './dogfight.js';
import { CHARACTERS, characterById, characterLook } from './characters.js';

const params = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('touch', touch);
document.title = CITY.name;
for (const el of document.querySelectorAll('.logo')) el.textContent = CITY.name;
document.querySelector('#title .tag').textContent = CITY.tag;
const QUALITY = {
  high: { name: 'high', low: false, shadows: true, shadowSize: 2048, shadowRange: 75, bloom: true, maxDpr: 2, aa: true },
  medium: { name: 'medium', low: false, shadows: true, shadowSize: 1024, shadowRange: 60, bloom: false, maxDpr: 1.5, aa: true },
  low: { name: 'low', low: true, shadows: true, shadowSize: 1024, shadowRange: 45, bloom: false, maxDpr: 1.25, aa: false },
};
const settings = Object.assign(
  { quality: touch ? 'low' : 'high', weather: 'auto', sens: 1, invert: false, volume: 0.8, music: 0.7, timeSpeed: 1, radio: true, station: 'rp-main', look: 7, hour: 17.6, blood: true, fps: touch ? 30 : 0, char: 'rico', outfit: 0, mode: 'story', online: true, name: '' },
  store('palmera:settings') || {},
);
if (params.get('q')) settings.quality = params.get('q');
const save = () => store('palmera:settings', settings);
const q = QUALITY[settings.quality] || QUALITY.high;
// phones and tablets (and the low setting) get the textures at half size: a quarter of the memory.
// Memory is what runs out on an iPhone, whatever the graphics setting.
setTexScale(touch || q.low ? 0.5 : 1);
// the colour grade, cloud shadows and the shade along the ground (in the shaders, before anything is drawn)
const LOOK = params.get('look') !== '0';
if (LOOK) setupLook({ clouds: params.get('clouds') !== '0', contact: params.get('ao') !== '0' });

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
renderer.toneMapping = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping, graded: THREE.CustomToneMapping }[params.get('tm') || (LOOK ? 'graded' : 'neutral')];
renderer.shadowMap.enabled = q.shadows;
renderer.shadowMap.type = THREE.PCFShadowMap;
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
  // the glow only gets so much from any pixel: the midday sky is so bright that it used to wash out the
  // whole picture (looking out over the sea at noon everything went white)
  const hp = bloom.materialHighPassFilter;
  if (hp && hp.fragmentShader.includes('vec4 texel = texture2D( tDiffuse, vUv );')) {
    hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = texture2D( tDiffuse, vUv ); texel.rgb = min( texel.rgb, vec3( luminosityThreshold * 1.6 + 1.0 ) );');
    hp.needsUpdate = true;
  }
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}
// the look when you go down: the colour drains away, everything turns red, black bars close in.
// A pass of our own (the composer calls render() on anything that looks like a pass). It only
// runs while you are down: on the high setting it joins the bloom chain, otherwise a small chain
// of its own is made the first time it is needed.
const grade = {
  enabled: false, needsSwap: true, clear: false, renderToScreen: false,
  u: { tDiffuse: { value: null }, uAmt: { value: 0 }, uFlash: { value: 0 }, uBar: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 } },
  setSize(w, h) {
    this.u.uAspect.value = w / Math.max(1, h);
  },
  render(r, write, read) {
    if (!this.quad) {
      this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D tDiffuse; uniform float uAmt, uFlash, uBar, uTime, uAspect; varying vec2 vUv;
          void main() {
            vec3 c = texture2D(tDiffuse, vUv).rgb;
            float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
            vec3 g = mix(c, vec3(l), 0.88 * uAmt);
            g *= mix(vec3(1.0), vec3(1.9, 0.5, 0.45), uAmt);
            g += vec3(0.025, 0.0, 0.0) * uAmt;
            vec2 d = vUv - 0.5; d.x *= uAspect;
            g *= mix(1.0, smoothstep(1.1, 0.25, length(d)), 0.6 * uAmt);
            g += uFlash * vec3(1.6, 0.18, 0.12);
            float n = fract(sin(dot(floor(vUv * 900.0) + uTime * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
            g *= 1.0 + (n - 0.5) * 0.16 * uAmt;
            if (vUv.y < uBar || vUv.y > 1.0 - uBar) g = vec3(0.0);
            gl_FragColor = vec4(g, 1.0);
          }`,
      }));
    }
    this.u.tDiffuse.value = read.texture;
    r.setRenderTarget(this.renderToScreen ? null : write);
    r.render(this.quad, this.cam);
  },
  dispose() {},
};
let gradeComposer = null;
if (composer) composer.insertPass(grade, 2);
function gradeChain() {
  if (composer) return composer;
  if (!gradeComposer) {
    const rt = new THREE.WebGLRenderTarget(innerWidth * pixelRatio, innerHeight * pixelRatio, { type: THREE.HalfFloatType, samples: q.aa ? 4 : 0 });
    gradeComposer = new EffectComposer(renderer, rt);
    gradeComposer.setPixelRatio(pixelRatio);
    gradeComposer.setSize(innerWidth, innerHeight);
    gradeComposer.addPass(new RenderPass(scene, camera));
    gradeComposer.addPass(grade);
    gradeComposer.addPass(new OutputPass());
  }
  return gradeComposer;
}
function resize() {
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  for (const c of [composer, gradeComposer]) {
    if (!c) continue;
    c.setPixelRatio(pixelRatio);
    c.setSize(innerWidth, innerHeight);
  }
}
addEventListener('resize', resize);

// ------------------------------------------------------------------ the world
const ui = new UI();
const input = new Input(canvas, document.getElementById('touchArea'));
const sound = new Sound();
sound.volume = settings.volume;
sound.musicVol = settings.music;
// the radio in cars and planes: Palmera FM and real stations streamed live (R / 📻 turns the dial)
const radio = new CarRadio(sound, {
  touch, station: settings.station, auto: settings.radio,
  onChange: (id) => {
    settings.station = id;
    save();
  },
});
const env = new Env(renderer, scene, q);
env.speed = settings.timeSpeed;
const city = new City(scene, q);
const airport = new Airport(city);
const highway = new Highway(city);
const base = new Base(city);
const speedway = new Speedway(city);
const port = new Port(city);
const railway = new Railway(city);
new Hills(city); // the districts up on the hills
const people = new People(scene, city, q);
let cars, player, rig, interiors, floors, police, fx, arsenal, planes, topple, shops, weather, races, demolition, story, airforce, trains, boats;
let physics = null; // what was hit hard (Rapier)
let puddles = null; // the water on the streets, and what is mirrored in it
let online = null; // the other players
let rubies = null; // your rubies, and who has the most of them
let dealer = null; // the car dealers and your sports cars
let homes = null; // the houses you can buy
let START = null; // where you begin (and come back to from the main menu)
let state = 'loading';
let time = 0;
let car = null; // the car you are driving
let plane = null; // the plane you are flying
let vessel = null; // the boat or the train you are in
let ticket = null; // your seat, when you only ride along in the train
let cabin = true; // riding along: look out of the window, or see the train from outside
let trip = null; // how you came here, if you came from the other city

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
  weather = new Weather(scene, env, city, q);
  weather.setMode(settings.weather);
  if (params.get('weather')) weather.set(params.get('weather'), true);
  else if (settings.weather !== 'auto') weather.set(settings.weather, true);
  // real reflections on glass towers, car paint and car windows
  for (const m of city.allFacades) if (m.userData.family === 'glass') {
    m.envMapIntensity = 0.55;
    env.reflective.add(m);
  }
  for (const m of city.hm.reflective) env.reflective.add(m);
  env.reflective.add(city.facades.glass);
  cars.paint.envMapIntensity = 1.25;
  cars.glassMat.envMapIntensity = 1.3;
  env.shiny.add(cars.paint).add(cars.glassMat);
  // (chrome, lamps and rims)
  for (const m of [cars.trimMat, cars.wheelMat]) {
    m.envMapIntensity = 1.25;
    env.shiny.add(m);
  }
  // on fast computers they reflect the real streets around you
  if (q.bloom && params.get('live') !== '0') {
    env.live = new Surroundings(renderer, scene, env.pmrem);
    env.live.mats = env.shiny;
  }
  puddles = new Puddles(renderer, scene, city, { high: { size: 0.5, every: 2, far: 130 }, medium: { size: 0.45, every: 2, far: 110 }, low: { size: 0.35, every: 3, far: 80, plain: true } }[q.name]);
  await people.build((m, f) => ui.progress(m, f));
  player = new Player(scene, city, q);
  START = { x: player.x, z: player.z, dir: player.dir };
  // the character chosen on the title screen (in the outfit chosen there, or what you bought since)
  if (!settings.lookSpec && settings.char && characterById(settings.char)) settings.lookSpec = characterLook(settings.char, settings.outfit);
  if (settings.lookSpec && typeof settings.lookSpec === 'object') {
    try {
      player.setSpec(settings.lookSpec);
    } catch (e) {
      settings.lookSpec = null;
      player.setLook(settings.look);
    }
  } else player.setLook(settings.look);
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
  floors = new Floors(scene, city, interiors);
  interiors.onDoor = (d, opening) => sound.door(opening, Math.hypot(d.x - player.x, d.z - player.z) + Math.abs(d.y - player.y) * 3);
  rig = new CameraRig(camera, city);
  rig.yaw = params.get('yaw') ? parseFloat(params.get('yaw')) : player.dir;
  rig.pivotJump = true;
  cars.populate(player);
  planes = new Planes(scene, city, airport);
  planes.addFighters(base.fighterSpots);
  env.reflective.add(planes.mat);
  trains = new Trains(scene, city, railway, trainHooks);
  boats = new Boats(scene, city);
  env.reflective.add(trains.mat);
  env.reflective.add(trains.inMat);
  env.reflective.add(trains.glass);
  env.reflective.add(boats.mat);
  MARKS.push({ x: -580, z: 42, icon: '🚆' });
  MARKS.push({ x: 353, z: 1000, icon: '⚓' });
  MARKS.push({ x: -674, z: 0, icon: '✈️' });
  MARKS.push({ x: base.center.x, z: base.center.z, icon: '🛩️' });
  police = new Police(scene, city, cars, people, q);
  police.init(player);
  police.interiors = interiors;
  police.floors = floors;
  MARKS.push({ x: police.station.x, z: police.station.z, icon: '🚓' });
  fx = new FX(scene, { env, camera, q });
  // a bullet in a puddle: a splash and a ring
  const hit = fx.impact.bind(fx);
  fx.impact = (x, y, z, nx, ny, nz, kind) => {
    const pud = ny > 0.9 && kind !== 'water' && y < groundHeight(x, z) + 0.08 && x < BEACH_X && !interiors.inside && wetAt(x, z);
    if (pud) puddles.ring(x, z, 0.6);
    hit(x, y, z, nx, ny, nz, pud ? 'water' : kind);
  };
  fx.bloodOn = settings.blood !== false;
  arsenal = new Arsenal(scene, city, fx, q);
  env.shiny.add(arsenal.mat);
  env.lastEnvElev = 999; // (reflections for it too)
  rubies = new Rubies();
  arsenal.init({ cars, people, police, player, sound, rubies });
  police.arsenal = arsenal;
  arsenal.planes = planes;
  arsenal.onVesselHit = (dmg) => hurtPlayer(dmg * 0.8);
  // lamps, traffic lights, hydrants and bins that can be knocked over
  topple = new Topple(scene, city, fx);
  topple.sound = sound;
  physics = new Physics(scene, city, cars, fx, sound, q.low);
  topple.link(physics, people, () => player);
  // the driver gets out, unhurt but angry
  physics.onRest = (c, driver) => {
    if (c.police && c.cop && c.cop.mode === 'patrol') {
      if (police.stars > 0) police.startChase(c);
      else police.leave(c);
    } else if (driver && Math.hypot(c.x - player.x, c.z - player.z) < 70) people.carjacked(c);
  };
  arsenal.props = topple;
  city.onRam = (p, ram, pos) => topple.ram(p, ram, pos);
  topple.onFall = (p, why) => {
    if (why === 'blast' || why === 'nudge' || why === 'chain' || player.dead || Math.hypot(p.x - player.x, p.z - player.z) > 90) return;
    police.crime('vandal', p.x, p.z);
  };
  MARKS.push({ x: -168, z: -2752, icon: '🏎️' });
  MARKS.push({ x: arsenal.hospital.x, z: arsenal.hospital.z, icon: '🏥' });
  // the gun shops (buy guns there – or rob them)
  shops = new Shops({ arsenal, people, police, sound, ui, city, rubies });
  hookShops();
  speedway.makeRivals(cars);
  races = new Races(scene, { ui, sound, arsenal, speedway });
  for (const U of Shops.gunShops(city)) {
    const p = U.F.p(U.door.dc, -2);
    GUN_MARKS.push({ x: p[0], z: p[1], icon: '🔫', local: true });
  }
  // the jewellers (always on the map, at the edge when they are far away)
  for (const U of Shops.jewellers(city)) {
    const p = U.F.p(U.door.dc, -2);
    MARKS.push({ x: p[0], z: p[1], icon: '💎' });
  }
  // the air force (fighter jets that come after you) and the story
  airforce = new AirForce(scene, { planes, fx, sound, city, arsenal, camera });
  hookAirForce();
  story = new Story(scene, {
    ui, sound, people, police, cars, planes, airforce, arsenal, shops, city, floors, interiors, input, settings, touch,
    get player() {
      return player;
    },
    get car() {
      return car;
    },
    get plane() {
      return plane;
    },
    teleport,
    exitCar: (force) => car && exitCar(force),
    exitPlane: (force) => plane && exitPlane(force),
  });
  shops.story = story; // (what you carry for the mission is in your bag)
  // the houses for sale (not the one the story needs)
  homes = shops.homes = new Homes(scene, { city, arsenal, not: story.findHouse() });
  // the car dealers, and the sports cars you bought there
  dealer = shops.dealer = new Dealer({ city, cars, shops, arsenal, ui, sound, interiors });
  // every building can come down (it has to know them all: after everything is built)
  demolition = new Demolition(scene, city, fx, q);
  demolition.sound = sound;
  hookOnline();
  hookEvents();
  hookPolice();
  hookWeapons();
  hookPlanes();
  hookDemolition();
  hookBlood();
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
  uploadTextures();
  cars.draw(camera);
  // compile the shaders before the curtain goes up
  try {
    renderer.compile(scene, camera);
  } catch (e) {
    /* compile is only a speed-up */
  }
  await nextFrame();
  ui.hideLoading();
  if (params.get('physics') !== '0') setTimeout(() => physics.load(), 300); // (in the background: nobody waits for it)
  state = 'title';
  ui.show('title', true);
  setupTitle();
  trip = arrival();
  if (trip) {
    if (trip.hour != null) env.setHour(trip.hour);
    welcome(trip, () => landed(trip));
  } else if (params.has('auto')) startGame(params.get('mode') || settings.mode || 'free');
  requestAnimationFrame(frame);
}

// Put every texture in the world on the graphics chip now, so that each canvas it was painted on can
// give its memory back at once (instead of whenever that corner of the city first comes into view).
function uploadTextures() {
  const seen = new Set();
  scene.traverse((o) => {
    const ms = !o.material ? [] : Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms)
      for (const k in m) {
        const t = m[k];
        if (!t || !t.isTexture || t.isRenderTargetTexture || seen.has(t)) continue;
        seen.add(t);
        try {
          renderer.initTexture(t);
        } catch (e) {
          /* it is uploaded when it is first drawn instead */
        }
      }
  });
}

const _focus = new THREE.Vector3();
function focusVec() {
  if (plane) return _focus.set(plane.x, plane.mid, plane.z);
  if (vessel) return _focus.set(vessel.x, vessel.y, vessel.z);
  if (car) return _focus.set(car.x, car.y, car.z);
  return _focus.set(player.x, player.y, player.z);
}

function peopleCtx(initial) {
  return {
    focus: focusVec(), player, playerCar: car, hour: env.hour, threats: physics ? physics.threats : null, cars, inView, camPos: camera.position, beat: sound.beat, wave, initial,
    onBump: (n) => {
      sound.bump();
      if (rig) rig.shake = Math.max(rig.shake, 0.15);
      if (police) police.crime('shove', player.x, player.z);
    },
    onHit: (n) => {
      sound.bump();
      rig.shake = Math.max(rig.shake, 0.3);
      if (police && car) police.crime(n.kind === 'police' ? 'hitcop' : 'hit', car.x, car.z);
    },
  };
}

// ------------------------------------------------------------------ playing
function play() {
  if (state === 'play') return;
  state = 'play';
  sound.start();
  radio.unlock();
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
  if (vessel || (trip && trip.via !== 'menu')) return; // (you know the ropes)
  if (!store('palmera:seenHelp')) {
    ui.toast(touch ? 'Left thumb: walk · Right thumb: look around' : 'WASD to walk · Shift to run · Mouse to look', 5);
    store('palmera:seenHelp', 1);
  }
  if (!store('palmera:seenGunHelp')) {
    setTimeout(() => ui.toast(touch ? '💥 shoot · tap your weapon to switch' : 'Right mouse: aim · Left mouse: shoot · 1–8 or Q: weapons', 5), store('palmera:seenHelp') ? 5600 : 300);
    store('palmera:seenGunHelp', 1);
  }
  if (!store('palmera:seenShopHelp')) {
    setTimeout(() => ui.toast('💵 You have $' + arsenal.cash + '. Buy guns in the gun shops (🔫 on the map) – or rob them!', 6), store('palmera:seenGunHelp') ? 11000 : 6000);
    store('palmera:seenShopHelp', 1);
  }
}
function pause() {
  if (state !== 'play') return;
  state = 'pause';
  input.enabled = false;
  input.unlock();
  ui.show('pause', true);
  document.getElementById('quitMission').hidden = !(story && story.cur);
  syncSettingsUI();
}

// ------------------------------------------------------------------ the title screen: story or free roam, then who you are
const RANDOM = { id: 'random', name: 'Random', role: 'Anybody', emoji: '🎲', bio: 'Somebody new every time you roll the dice. (You can buy new clothes in the boutiques, too.)' };
let titleMode = 'story', charOpen = false;
const $id = (id) => document.getElementById(id);
function setupTitle() {
  const go = $id('cityBtn');
  go.textContent = `🧳 Go to ${OTHER.name}`;
  go.onclick = () => goAway({ via: 'menu' });
  $id('modeStory').onclick = () => openChar('story');
  $id('modeFree').onclick = () => openChar('free');
  $id('charBack').onclick = () => closeChar();
  $id('storyReset').onclick = () => {
    if (!confirm('Start the story over from the first mission? (You keep your cash and guns.)')) return;
    story.reset();
    refreshTitle();
  };
  const list = $id('charList');
  list.innerHTML = '';
  for (const c of [...CHARACTERS, RANDOM]) {
    const b = document.createElement('button');
    b.className = 'cchar';
    b.dataset.id = c.id;
    b.title = c.name;
    b.innerHTML = `<span class="ce">${c.emoji}</span>${c.name}`;
    b.onclick = () => pickChar(c.id, c.id === settings.char ? settings.outfit : 0, true);
    list.appendChild(b);
  }
  // the high score: whoever has the most rubies
  document.querySelector('#rich .rgem').style.backgroundImage = `url("${RUBY_ICON}")`;
  const name = $id('richName');
  name.value = rubies.name || '';
  name.onkeydown = (e) => e.stopPropagation(); // (the keys are for your name, not for the game)
  name.oninput = () => name.classList.remove('wrong');
  $id('richForm').onsubmit = (e) => {
    e.preventDefault();
    if (!rubies.setName(name.value)) {
      name.classList.add('wrong');
      return sound.nope();
    }
    name.value = rubies.name;
    name.blur();
    if (!settings.name) {
      // (the same name online, if you have not chosen another one there)
      $id('netName').value = rubies.name;
      online.send({ t: 'name', name: rubies.name });
    }
  };
  rubies.onChange = drawRichest;
  refreshTitle();
}
function drawRichest() {
  const R = rubies.richest(), gems = (n) => (n === 1 ? '1 ruby' : n.toLocaleString('en-US') + ' rubies');
  $id('richWho').textContent = R ? R.name : 'Nobody yet';
  $id('richN').textContent = R ? gems(R.n) : 'Find, buy or steal a ruby!';
  $id('rich').classList.toggle('me', !!(R && R.me));
  $id('richMe').textContent = R && R.me ? 'That\'s you! 👑' : rubies.n && !rubies.name ? `You have ${rubies.count()}. Write your name to join!` : `You have ${rubies.count()}`;
}
function refreshTitle() {
  rubies.sync();
  const P = story.progress();
  $id('storyInfo').textContent = P.done >= P.total ? 'Story complete! 🎉 Play it again any time' : P.done ? `${P.done} of ${P.total} missions done` : `${P.total} missions · a crime story`;
  $id('storyBar').style.width = Math.round((P.done / P.total) * 100) + '%';
  $id('storyNext').textContent = P.next ? (P.done ? `Next: Mission ${P.nextN} – ${P.next}` : 'Mission 1 – ' + P.next) : 'You finished the story! 🎉';
  $id('storyReset').hidden = P.done === 0;
}
function openChar(mode) {
  titleMode = mode;
  charOpen = true;
  $id('tMain').hidden = true;
  $id('tChar').hidden = false;
  $id('title').classList.add('char');
  $id('charMode').textContent = mode === 'story' ? '🦈 Story' : '🌴 Free roam';
  $id('storyOpts').hidden = mode !== 'story';
  $id('play').textContent = mode === 'story' ? (story.progress().done ? 'Continue the story ▶' : 'Start the story ▶') : 'Play ▶';
  refreshTitle();
  pickChar(settings.char && (characterById(settings.char) || settings.char === 'random') ? settings.char : 'rico', settings.outfit || 0, false);
  // face the camera, standing on the promenade
  player.dir = START ? START.dir : player.dir;
  rig.yaw = player.dir + Math.PI;
  rig.pivotJump = true;
  sound.click(0.5);
}
function closeChar() {
  charOpen = false;
  $id('tMain').hidden = false;
  $id('tChar').hidden = true;
  $id('title').classList.remove('char');
  sound.click(0.4);
}
// a character (and an outfit): straight onto you, so you see it
function pickChar(id, outfit, user) {
  const c = characterById(id) || RANDOM;
  const changed = id !== settings.char || outfit !== settings.outfit;
  settings.char = c.id;
  settings.outfit = outfit;
  if (c === RANDOM) {
    if (user || !settings.lookSpec || changed) {
      if (user) settings.look = Math.floor(Math.random() * 1e6);
      settings.lookSpec = null;
      player.setLook(settings.look);
    }
  } else if (changed || user || !settings.lookSpec) {
    settings.lookSpec = characterLook(c.id, outfit);
    player.setSpec(settings.lookSpec);
  }
  save();
  for (const b of $id('charList').children) b.classList.toggle('sel', b.dataset.id === c.id);
  $id('charEmoji').textContent = c.emoji;
  $id('charName').textContent = c.name;
  $id('charRole').textContent = c.role;
  $id('charBio').textContent = c.bio;
  const ol = $id('outfitList');
  ol.innerHTML = '';
  const outs = c === RANDOM ? [{ name: 'Roll again', emoji: '🎲' }] : c.outfits;
  outs.forEach((o, i) => {
    const b = document.createElement('button');
    b.innerHTML = `<span>${o.emoji}</span>${o.name}`;
    b.classList.toggle('sel', c !== RANDOM && i === outfit);
    b.onclick = () => {
      sound.click(0.5);
      pickChar(c.id, i, true);
    };
    ol.appendChild(b);
  });
  if (user) sound.click(0.6);
}
function startGame(mode) {
  // the story is set in Palmera Bay: go there first
  if (AWAY && mode === 'story') return goAway({ via: 'menu', mode });
  settings.mode = mode;
  save();
  closeChar();
  story.setMode(mode === 'story');
  // free roam: a new day starts at home, if you have one
  const home = mode === 'free' && homes.start();
  if (home) teleport(home.x, home.z, home.dir);
  dealer.bringAll(player);
  rig.yaw = player.dir;
  rig.pivotJump = true;
  play();
  online.shield(5);
  online.start();
  if (mode === 'story' && story.progress().next) {
    const P = story.progress();
    setTimeout(() => {
      if (state !== 'play' || story.cur) return;
      const who = ['🦩 Flamingo is waiting for you by the beach bar', '👻 Ghost is waiting for you in Palm Grove Park', '👻 Ghost is waiting for you in Palm Grove Park', '🦩 Flamingo is waiting at Flamingo Motors', '👻 Ghost is waiting for you in Palm Grove Park', '👻 Ghost is waiting for you in Palm Grove Park', '✈️ Ace is waiting at the gate of Fort Palmera', '🦩 Flamingo is waiting at Flamingo Motors'][P.done];
      if (who) ui.toast(who + ' (look for the beam and the icon on the map)', 5);
    }, P.done ? 600 : 6200);
  }
}
// back to the title screen (from the pause menu): the mission stops, you are back at the start
function toTitle() {
  story.abort();
  airforce.clear();
  if (player.dead) respawn();
  police.clearAll();
  teleport(START.x, START.z, START.dir);
  shops.closeMenu();
  if (shops.rob) shops.endRobbery(false);
  state = 'title';
  input.enabled = false;
  input.unlock();
  ui.show('pause', false);
  ui.show('hud', false);
  ui.show('touch', false);
  ui.show('title', true);
  closeChar();
  refreshTitle();
  sound.muffle(false);
}
// put you somewhere (out of any car or plane, down from any floor)
function teleport(x, z, dir) {
  if (car) exitCar(true);
  if (plane) exitPlane(true);
  if (vessel) exitVessel(true);
  offFloor();
  if (player.seat) player.standUp({ people });
  Object.assign(player, { x, z, dir, vx: 0, vz: 0, vy: 0, swimming: false, stumbleT: 0, unit: null, level: null });
  player.y = groundHeight(x, z);
  player.sync();
  rig.yaw = dir;
  rig.pitch = 0.15;
  rig.pivotJump = true;
}

// people and cars near the camera make rings in the puddles they go through, and fast wheels throw the water up
function makeRings() {
  const cx = camera.position.x, cz = camera.position.z;
  for (const n of people.active) if (n.speed > 0.3 && Math.abs(n.x - cx) < 22 && Math.abs(n.z - cz) < 22) puddles.through(n, n.x, n.z, 0.65, 0.25);
  for (const c of cars.cars) {
    const v = Math.abs(c.v);
    if (c.hidden || v < 0.6 || Math.abs(c.x - cx) > 38 || Math.abs(c.z - cz) > 38) continue;
    c.wet = c.wet || [{ a: 1, b: 1 }, { a: -1, b: 1 }, { a: 1, b: -1 }, { a: -1, b: -1 }]; // (its four wheels)
    const s = Math.sin(c.h), k = Math.cos(c.h), L = c.len * 0.31, W = c.m.W * 0.42;
    for (const w of c.wet) {
      const x = c.x + s * L * w.b + k * W * w.a, z = c.z + k * L * w.b - s * W * w.a;
      if (!puddles.through(w, x, z, 0.5 + v * 0.06, Math.min(0.7, 0.3 + v * 0.03)) || v < 5) continue;
      const y = groundHeight(x, z, c.y) + 0.05, p = Math.min(1, v / 18);
      for (let i = q.low ? 1 : 0; i < 3; i++) {
        const o = w.a * (0.8 + Math.random() * 2.2) * (0.5 + p);
        fx.puff(x, y, z, k * o + s * c.v * 0.25, 0.9 + Math.random() * 2 * p, -s * o + k * c.v * 0.25, 0.4 + Math.random() * 0.25, 0.09 + 0.1 * p, 0.95, 3, -8, 0.6, 0.38);
      }
      if (c === car && time - splashT > 0.25) {
        splashT = time;
        sound.footstep('water', 2 + v * 0.3);
      }
    }
  }
}
let splashT = 0;

function hookEvents() {
  input.onJoy = (on, x, y, dx, dy) => ui.joy(on, x, y, dx, dy);
  input.onUnlock = () => {
    if (state === 'play' && !touch && !menuMouse) pause();
  };
  input.bindButtons(document.getElementById('touch'));
  player.onStep = (side, s, p) => {
    let surf = 'stone';
    if (onPier(p.x, p.z)) surf = 'wood';
    else if (p.x >= BEACH_X) surf = WATER_Y - groundHeight(p.x, p.z) > 0.1 ? 'water' : 'sand';
    else if (city.zones.park && p.x > city.zones.park.x0 && p.x < city.zones.park.x1 && p.z > city.zones.park.z0 && p.z < city.zones.park.z1) surf = 'grass';
    const gy = groundHeight(p.x, p.z), fx1 = p.x + Math.cos(p.dir) * side * 0.1, fz1 = p.z - Math.sin(p.dir) * side * 0.1;
    if (surf === 'stone' && p.y < gy + 0.1 && !interiors.inside && wetAt(fx1, fz1)) {
      surf = 'water';
      puddles.ring(fx1, fz1, Math.min(0.5, 0.25 + Math.hypot(p.vx, p.vz) * 0.04));
    }
    sound.footstep(surf, Math.hypot(p.vx, p.vz));
  };
  player.onSplash = () => sound.splash();
  player.onLand = () => sound.footstep(onPier(player.x, player.z) ? 'wood' : player.x >= BEACH_X ? 'sand' : 'stone', 4);
  player.onNudge = (c) => {
    sound.bump();
    rig.shake = 0.2;
    if (c.net && c.peer) {
      if (!online.open) return;
      online.hurtBy(c.peer.id);
    }
    // a fast car really hurts
    if (Math.abs(c.v) > 5) hurtPlayer((Math.abs(c.v) - 4) * 5);
  };

  document.getElementById('play').onclick = () => startGame(titleMode);
  document.getElementById('resume').onclick = () => play();
  document.getElementById('toMenu').onclick = () => toTitle();
  document.getElementById('quitMission').onclick = () => {
    story.abort();
    airforce.clear();
    ui.toast('Mission cancelled. Talk to them again when you are ready.', 3);
    play();
  };
  const code = document.getElementById('cheatCode');
  code.oninput = () => code.classList.remove('wrong');
  document.getElementById('cheat').onsubmit = (e) => {
    e.preventDefault();
    const run = CHEATS[code.value.toUpperCase().replace(/[^A-Z0-9]/g, '')];
    if (!run) {
      code.classList.add('wrong');
      sound.nope();
      return;
    }
    code.value = '';
    code.blur();
    play();
    run();
  };
  document.getElementById('pauseBtn').onclick = (e) => {
    e.preventDefault();
    pause();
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
  bind('radio', 'radio', (e) => e.checked, () => (radio.auto = settings.radio));
  bind('netOn', 'online', (e) => e.checked, () => (settings.online && state !== 'title' ? online.start() : online.stop()));
  bind('blood', 'blood', (e) => e.checked, () => fx && (fx.bloodOn = settings.blood));
  bind('tspeed', 'timeSpeed', (e) => parseFloat(e.value), () => (env.speed = settings.timeSpeed));
  bind('weather', 'weather', (e) => e.value, () => weather.setMode(settings.weather));
  bind('fps', 'fps', (e) => parseInt(e.value, 10) || 0);
  bind('quality', 'quality', (e) => e.value, () => {
    document.getElementById('qnote').hidden = false;
  });
  syncSettingsUI();
  document.getElementById('reload').onclick = () => location.reload();
  addEventListener('keydown', (e) => {
    if ((e.code === 'Escape' || e.code === 'KeyP') && state === 'play') pause();
    else if ((e.code === 'Escape' || e.code === 'KeyP') && state === 'pause' && e.code === 'KeyP') play();
    else if (e.code === 'Enter' && state === 'title') {
      if (charOpen) startGame(titleMode);
      else openChar(settings.mode === 'free' ? 'free' : 'story');
    } else if (e.code === 'Escape' && state === 'title' && charOpen) closeChar();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
}
// ------------------------------------------------------------------ crime and the police
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const SHOP_YELL = ['Hey! You have to pay for that!', 'Thief! I\'m calling the police!', 'Stop! Come back here!', 'That\'s not free!'];
const HOME_WARN = ['Um... who are you?', 'Excuse me, this is MY house!', 'Hello?! You can\'t just walk in here!'];
let grabT = 0, sirenT = 0;
const visit = { U: null, t: 0, warned: false, called: false };

// time to pay your fines (you died or got busted): a line about what it cost, or '' if you owed nothing
function chargeFines() {
  const { paid, left } = arsenal.payFines(), $ = (n) => '$' + n.toLocaleString('en-US');
  if (!paid && !left) return '';
  return (paid ? `You paid ${$(paid)} in fines.` : 'You can\'t pay your fines.') + (left ? ` You still owe ${$(left)}!` : '');
}

function hookPolice() {
  police.onCrime = (kind, text, up, fine) => {
    if (player.dead) fine = 0; // (you have just paid)
    ui.crime(fine ? `${text} +$${fine} fine` : text);
    if (fine) {
      arsenal.addFine(fine);
      if (!store('palmera:seenFines')) {
        store('palmera:seenFines', 1);
        ui.toast('🧾 You got a fine! Fines add up, and you pay them when you die or get busted.', 5);
      }
    }
    if (up) sound.star();
  };
  // past five stars
  police.onLevel = (s) => {
    const say = { 6: 'Six stars! The police are not messing around any more.', 7: 'Seven stars! A sharpshooter in the helicopter! 🚁', 8: 'Eight stars! Every cruiser in town is after you!', 9: 'Nine stars! 🔥', 10: 'TEN STARS! You are the most wanted person in Palmera Bay! 🚨' };
    if (say[s]) ui.toast(say[s], 3.5);
  };
  police.onHeliHit = (H) => sound.boom(Math.hypot(H.x - camera.position.x, H.z - camera.position.z, H.y - camera.position.y) * 2 + 30);
  police.onHeliDown = (x, y, z) => {
    arsenal.blast(x, y, z, 1.4, { camera, rig });
    fx.explosion(x + (Math.random() - 0.5) * 4, y + 1.5, z + (Math.random() - 0.5) * 4, 1.2);
    ui.toast('You shot down the police helicopter! 🚁💥', 4);
  };
  police.onLost = () => {
    ui.toast('You lost the cops! 😎', 3);
    sound.lost();
  };
  police.onBusted = (phase) => {
    if (phase === 'start') {
      shops.closeMenu();
      if (shops.rob) shops.endRobbery(false);
      ui.busted(true, ['The police caught you.', chargeFines()].filter(Boolean).join(' '));
      sound.busted();
      if (car) car.siren = false;
      story.onBusted();
      return;
    }
    // you walk out of the police station
    offFloor();
    if (car) {
      Object.assign(car, { state: 'parked', v: 0, brake: 0, dirty: true, siren: false });
      car = null;
      player.hide(false);
    }
    if (plane) {
      planes.leave(plane);
      plane = null;
      player.hide(false);
    }
    if (vessel) exitVessel(true);
    if (player.seat) {
      people.taken.delete(player.seat);
      player.seat = null;
    }
    const s = police.station;
    player.x = s.x;
    player.z = s.z;
    player.y = groundHeight(s.x, s.z);
    player.dir = s.dir;
    player.vx = player.vz = player.vy = 0;
    player.sync();
    rig.yaw = s.dir;
    rig.pivotJump = true;
    ui.busted(false);
    // (in the middle of a mission: straight back to its start)
    if (!story.restart()) ui.toast('You\'re free to go. Stay out of trouble! 😇', 4);
  };
}

// ------------------------------------------------------------------ weapons, getting hurt and waking up in hospital
const _here = new THREE.Vector3(); // where the reflections are taken
let hurtT = 99, deadT = -1; // deadT: seconds since you went down (real time, not slowed down)
const DEATH = { slowAt: 0.12, black: 5.6, wake: 6.4 };
const ease = (x) => smoothstep(0, 1, x);
function hookWeapons() {
  arsenal.onCrime = (kind) => {
    // shots only count when somebody hears them
    if (kind === 'gunfire' && !people.active.some((n) => n.state !== 'off' && n.state !== 'ko' && Math.abs(n.x - player.x) + Math.abs(n.z - player.z) < 60) && police.sirenDist(player.x, player.z) > 70) return;
    police.crime(kind, player.x, player.z);
  };
  arsenal.onPlayerHit = (dmg) => {
    if (!car && !plane && !vessel && !player.dead) {
      const a = Math.random() * Math.PI * 2;
      fx.blood(player.x, player.y + 1.15, player.z, Math.cos(a), 0.2, Math.sin(a), 0.6);
    }
    hurtPlayer(dmg);
  };
  // killed by a blast: blood thrown all round
  arsenal.onKO = (n) => fx.bloodBurst(n.x, n.y + 0.9, n.z, 1.3);
  arsenal.onPickup = (msg) => ui.toast(msg, 2.4);
  // a grenade or a rocket of your own (too close and it gets you too)
  arsenal.onBlast = (x, y, z, power) => {
    if (Math.abs(y - player.y) < 6) blastHits(x, z, power);
    demolition.blast(x, y, z, power);
    online.boom(x, y, z, power);
  };
  cars.onExplode = (c) => {
    arsenal.explode(c, { camera, rig });
    demolition.blast(c.x, c.y + 0.8, c.z, 0.9);
    online.boom(c.x, c.y, c.z, 1);
    const d = Math.hypot(c.x - player.x, c.z - player.z);
    if (d < 120 && car !== c) police.crime('explosion', c.x, c.z); // (blown up in your own car: no crime of yours)
    if (car === c) {
      exitCar(true);
      hurtPlayer(500);
    } else blastHits(c.x, c.z, 1);
  };
  cars.onDoomed = (c) => {
    if (c === car) ui.toast('⚠️ The end of the map! The brakes have locked and you can\'t get out! 💥', 4);
  };
  cars.onDamage = (c, before) => {
    // whoever drives a burning car jumps out and runs
    if (c.hp < 30 && before >= 30) {
      if (c.police && (c.state === 'police' || c.state === 'traffic')) police.bail(c);
      else if (c.state === 'traffic') {
        cars.takeFromTraffic(c);
        Object.assign(c, { state: 'parked', v: 0, brake: 0, dirty: true, fromTraffic: true });
        people.bail(c);
      }
    }
    if (c === car && c.hp < 25 && before >= 25) ui.toast('Your car is on fire! Get out! 🔥', 3);
  };
}
// an explosion close to you: it throws you back and hurts (in a car, the car takes it)
function blastHits(x, z, power) {
  const d = Math.hypot(x - player.x, z - player.z);
  if (!car && !plane && !vessel && d < 14 * power && !player.seat && !player.dead) {
    const k = 1 - d / (14 * power), dx = (player.x - x) / (d || 1), dz = (player.z - z) / (d || 1);
    player.stumbleT = Math.max(player.stumbleT, 0.5 + k * 0.6);
    player.vx += dx * k * 12;
    player.vz += dz * k * 12;
    player.vy = Math.max(player.vy || 0, k * 4);
    if (d < 8.5 * power) hurtPlayer(130 * (1 - d / (8.5 * power)) + 10);
  } else if (car && d < 7 * power) cars.damage(car, 40 * (1 - d / (7 * power)));
}
function hurtPlayer(dmg) {
  if (player.dead || state === 'loading') return;
  const a = Math.min(player.armor, dmg * 0.66);
  player.armor -= a;
  player.hp -= dmg - a;
  hurtT = 0;
  ui.hurt(dmg);
  sound.hurt();
  rig.shake = Math.max(rig.shake, 0.18);
  if (player.hp <= 0) die();
}
function die() {
  if (!car && !plane && !vessel && !player.swimming && player.level == null && !player.unit) fx.bloodPool(player.x - Math.sin(player.dir) * 0.5, player.z - Math.cos(player.dir) * 0.5, 1.3, 1.1);
  shops.closeMenu();
  if (shops.rob) shops.endRobbery(false);
  player.hp = 0;
  player.dead = true;
  online.died();
  deadT = 0;
  if (car) exitCar(true);
  if (plane) exitPlane(true);
  if (vessel) exitVessel(true);
  if (player.seat) {
    people.taken.delete(player.seat);
    player.seat = null;
  }
  ui.dead(true);
  ui.busted(false);
  document.body.classList.add('dying');
  story.onWasted();
  document.querySelector('#dead p').textContent = [chargeFines(), story.restartAt >= 0 ? 'Back to the start of the mission…' : 'You\'ll wake up at the hospital…'].filter(Boolean).join(' ');
  sound.die();
  sound.muffle(true);
  grade.enabled = true;
}
// slow motion, the colour draining away, black bars, the title, then black
function deathScene(dt) {
  const t = (deadT += dt);
  const u = grade.u;
  u.uAmt.value = ease(t / 1.7);
  u.uFlash.value = Math.max(0, 1 - t / 0.35) * 0.55;
  u.uBar.value = ease((t - 0.2) / 1.4) * 0.115;
  u.uTime.value = t;
  ui.fade(ease((t - DEATH.black) / (DEATH.wake - DEATH.black - 0.15)));
  if (t >= DEATH.wake) respawn();
}
function timeScale() {
  if (!player.dead) return 1;
  const t = deadT;
  return t < DEATH.slowAt ? 1 : lerp(0.2, 0.55, ease((t - 2.6) / 3));
}
// you wake up outside the hospital – with everything you had (or, in a mission, back at its start)
function respawn() {
  offFloor();
  const h = arsenal.hospital;
  Object.assign(player, { dead: false, hp: 100, x: h.x, z: h.z, dir: h.dir, swimming: false, vx: 0, vz: 0, vy: 0, stumbleT: 0 });
  player.y = groundHeight(h.x, h.z);
  player.sync();
  rig.yaw = h.dir + Math.PI; // looking back at the hospital
  rig.pitch = 0.1;
  rig.pivotJump = true;
  police.clearAll();
  online.shield(6);
  ui.dead(false);
  document.body.classList.remove('dying');
  ui.fade(0, 0.9);
  sound.muffle(false);
  grade.enabled = false;
  deadT = -1;
  rig.endDeath();
  ui.clearCrime();
  if (!story.restart()) ui.toast('You woke up at the hospital. You kept your guns and your bag! 🎒', 4.5);
  sound.respawn();
}

// ------------------------------------------------------------------ shopping: new looks, a night in a hotel, paydays
let sleepT = -1;
// a menu on a computer: the mouse is let go so you can click in it (it is caught again afterwards)
let menuMouse = false;
function freeMouse(on) {
  if (touch) return;
  input.menu = on;
  if (on) {
    menuMouse = true;
    input.unlock();
  } else {
    menuMouse = false;
    if (state === 'play' && !document.pointerLockElement && canvas.requestPointerLock) {
      try {
        const p = canvas.requestPointerLock();
        if (p && p.catch) p.catch(() => {});
      } catch (e) {
        /* a click on the game catches it again */
      }
    }
  }
}
function hookShops() {
  // the action buttons go away while a menu is open: nothing may stay "held" behind it
  shops.onOpen = () => {
    input.release();
    freeMouse(true);
  };
  shops.onClose = () => freeMouse(false);
  shops.onStyle = (what) => {
    settings.lookSpec = player.restyle(what);
    save();
  };
  weather.onThunder = (d) => sound.thunder(d);
  weather.onChange = (kind, was) => {
    if (state !== 'play' || weather.mode !== 'auto') return;
    const say = { rain: 'It\'s starting to rain! ☔', storm: 'A thunderstorm is coming! ⛈️', cloudy: was === 'clear' ? 'Clouds are rolling in. ☁️' : null, clear: was === 'rain' || was === 'storm' ? 'The sun is back! ☀️' : null };
    if (say[kind]) ui.toast(say[kind], 3);
  };
  // a hold-up that worked (the story wants to know)
  shops.onDone = (U) => story && story.onRobbed(U);
  shops.onPayday = (n, count) => ui.toast(`💼 Payday! Your ${count === 1 ? 'business' : count + ' businesses'} made $${n.toLocaleString('en-US')}.`, 3.2);
  shops.onSleep = () => {
    sleepT = 0;
    ui.fade(1, 0.8);
  };
}
// a night in a hotel: black, the clock jumps to the morning, full health
function sleepStep(dt) {
  if (sleepT < 0) return;
  sleepT += dt;
  if (sleepT > 1.2 && sleepT - dt <= 1.2) {
    env.setHour(env.hour > 4 && env.hour < 8 ? 12 : 8.25);
    settings.hour = env.hour;
    player.hp = 100;
    sound.respawn();
  }
  if (sleepT > 2.2) {
    sleepT = -1;
    ui.fade(0, 1.2);
    ui.toast('Good morning, Palmera Bay! ☀️ You feel great.', 3.5);
  }
}

// ------------------------------------------------------------------ upstairs: the lift and the stairs
let travel = null; // on the way to another floor: { t, hold, bld, li, via, done }
let lift = null; // the lift's buttons are showing: { bld, list, sel, cur }
// the lift or the stairs you are standing at (in a lobby or in a corridor upstairs)
function vertical() {
  if (car || player.seat || travel) return null;
  const U = player.unit;
  let at, bld, li;
  if (floors.cur && player.level != null) {
    if (U !== floors.cur.corridor) return null;
    at = U;
    bld = floors.cur.bld;
    li = floors.cur.li;
  } else if (U && U.bld) {
    at = U;
    bld = U.bld;
    li = 0;
  } else return null;
  const near = (s, r) => s && Math.hypot(s.x - player.x, s.z - player.z) < r && Math.abs(s.y - player.y) < 1;
  if (near(at.lift, 1.25)) return { kind: 'lift', bld, li };
  if (near(at.up, 1.15)) return { kind: 'up', bld, li };
  if (li > 0 && near(at.down, 1.15)) return { kind: 'down', bld, li };
  return null;
}
function useVertical(v) {
  if (v.kind === 'lift') openLift(v.bld, v.li);
  else go(v.bld, v.kind === 'up' ? v.li + 1 : v.li - 1, v.kind);
}
function openLift(bld, cur) {
  const list = floors.floorsOf(bld);
  const want = cur === 0 ? Math.min(1, bld.levels.length) : 0;
  lift = { bld, list, sel: Math.max(0, list.indexOf(want)), cur };
  ui.lift(lift, (li) => go(bld, li, 'lift'), closeLift);
  freeMouse(true);
  sound.click(0.6);
}
function closeLift() {
  if (lift) freeMouse(false);
  lift = null;
  ui.lift(null);
}
function liftKeys() {
  const n = lift.list.length;
  if (input.hit('KeyW', 'ArrowUp')) lift.sel = (lift.sel + n - 1) % n;
  if (input.hit('KeyS', 'ArrowDown')) lift.sel = (lift.sel + 1) % n;
  ui.liftSel(lift.sel);
  for (let d = 0; d <= 9; d++)
    if (input.hit('Digit' + d, 'Numpad' + d) && lift.list.includes(d) && d !== lift.cur) return go(lift.bld, d, 'lift');
  if (input.hit('KeyE', 'Enter', 'Space', 'btn:act')) {
    const li = lift.list[lift.sel];
    if (li === lift.cur) closeLift();
    else go(lift.bld, li, 'lift');
    return;
  }
  if (input.hit('KeyQ', 'Backspace', 'btn:weap')) closeLift();
}
// off to another floor: black for a moment, and you come out there
function go(bld, li, via) {
  if (travel) return;
  closeLift();
  const from = floors.cur ? floors.cur.li : 0;
  travel = { t: 0, hold: via === 'lift' ? 0.75 + 0.1 * Math.abs(li - from) : 0.5, bld, li, via, done: false };
  ui.fade(1, via === 'lift' ? 0.4 : 0.3);
  if (via === 'lift') sound.ding();
  else sound.stairs();
}
function travelStep(dt) {
  if (!travel) return;
  travel.t += dt;
  if (!travel.done && travel.t > travel.hold) {
    travel.done = true;
    arrive(travel);
  }
  if (travel.done && travel.t > travel.hold + 0.2) {
    ui.fade(0, 0.45);
    if (travel.via === 'lift') sound.ding();
    travel = null;
  }
}
function arrive(tr) {
  const old = floors.cur && player.level != null ? floors.cur : null;
  // the police on your heels take the next lift (or run up the stairs after you)
  police.follow(player, tr.via);
  // anybody left on the floor you leave goes away with it
  if (old && (tr.li === 0 || tr.li !== old.li)) strand(old);
  const spot = floors.arrival(tr.bld, tr.li, tr.via);
  if (tr.li === 0) floors.leave();
  const lv = tr.li ? floors.cur.y : null;
  Object.assign(player, { x: spot.x, z: spot.z, y: spot.y, dir: spot.dir, level: lv, vx: 0, vz: 0, vy: 0, grounded: true, swimming: false });
  player.sync();
  rig.yaw = spot.dir;
  rig.pitch = 0.22;
  rig.cur = 1.2;
  rig.pivotJump = true;
  police.arrived(spot, lv, tr.bld, tr.li);
  if (tr.li) ui.toast(tr.li === tr.bld.levels.length ? `Floor ${tr.li} (top floor)` : `Floor ${tr.li}`, 1.6);
}
function strand(fl) {
  for (const n of people.all) if (n.active && n.level != null && Math.abs(n.level - fl.y) < 0.5 && !n.unit) people.despawn(n);
}
// back down in the street (busted, or waking up in hospital): the floor upstairs goes away
function offFloor() {
  closeLift();
  if (travel) {
    travel = null;
    ui.fade(0, 0.3);
  }
  if (floors.cur) {
    strand(floors.cur);
    floors.leave();
  }
  player.level = null;
}

// get into a parked car (it is not yours: sometimes the alarm goes off)
function takeParked(c) {
  const first = !c.mine;
  c.mine = true;
  enterCar(c);
  if (c.police && first) police.crime('copcar', c.x, c.z);
  else if (first && !c.police && Math.random() < 0.25) {
    c.alarmT = 4.5;
    sound.alarm(0);
    police.crime('alarm', c.x, c.z);
    for (const n of people.near(c.x, c.z, 18)) {
      n.lookT = 3;
      n.lookAt = c;
    }
  }
}
// take a car from somebody: the driver jumps out and shouts after you
function carjack(c) {
  const copCar = !!c.police;
  if (c.state === 'traffic') cars.takeFromTraffic(c);
  if (c.cop) {
    const empty = c.cop.mode === 'wait';
    c.cop.mode = 'stolen';
    c.siren = false;
    if (!empty) {
      const lx = Math.cos(c.h), lz = -Math.sin(c.h);
      const o = people.officer(c.x + lx * (c.m.W / 2 + 0.9), c.z + lz * (c.m.W / 2 + 0.9), c.h + Math.PI / 2);
      if (o) {
        o.state = 'angry';
        o.t = 1.6;
        o.copCar = null;
        police.loose.push(o);
        people.shout(o, 'cop', 2.6);
      }
    }
  } else {
    people.carjacked(c);
    c.fromTraffic = true;
  }
  c.mine = true;
  enterCar(c);
  police.crime(copCar ? 'copcar' : 'carjack', c.x, c.z);
}
// grab something in a shop
function grab(U) {
  if (grabT > 0) return;
  grabT = 1.2;
  const it = LOOT[U.sub] || ['something', '🛍️'];
  const kept = shops.bag.add('loot.' + U.sub);
  ui.toast(`You grabbed ${it[0]}! ${it[1]}${kept ? ' It\'s in your bag. 🎒' : ''}`, 2.4);
  sound.grab();
  const staff = people.active.find((n) => n.unit === U && n.state === 'vendor');
  if (staff) {
    people.say(staff, pick(SHOP_YELL), 3);
    staff.lookT = 3;
    staff.lookAt = player;
  }
  police.crime('shoplift', player.x, player.z);
  story.onGrab(U);
}
// walking into somebody's home: they ask you to leave, then call the police
function trespass(dt) {
  const U = !car && player.unit && player.unit.kind === 'home' ? player.unit : null;
  if (U !== visit.U) Object.assign(visit, { U, t: 0, warned: false, called: false });
  if (!U || visit.called) return;
  const res = people.active.find((n) => n.unit === U);
  if (!res) return;
  visit.t += dt;
  if (visit.t > 5 && !visit.warned) {
    visit.warned = true;
    people.say(res, pick(HOME_WARN), 3.2);
    res.lookT = 4;
    res.lookAt = player;
  } else if (visit.t > 13) {
    visit.called = true;
    people.say(res, 'That\'s it, I\'m calling the police!', 3.4);
    police.crime('trespass', player.x, player.z);
  }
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
  setv('netOn', settings.online !== false);
  setv('blood', settings.blood !== false);
  setv('tspeed', settings.timeSpeed);
  setv('weather', settings.weather);
  setv('quality', settings.quality);
  setv('fps', settings.fps || 0);
  for (const b of document.querySelectorAll('[data-hour]')) b.classList.toggle('sel', Math.abs(parseFloat(b.dataset.hour) - env.hour) < 2.5);
}

// ------------------------------------------------------------------ per frame
let last = performance.now();
let resT = 0, crashT = 0, fpsT = 0, fpsN = 0, resizeNext = false;
const carInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const NO_INPUT = { axis: () => ({ x: 0, y: 0 }), down: () => false, hit: () => false };

function enterCar(c) {
  car = c;
  car.state = 'player';
  car.v = 0;
  cars.settle(car);
  player.hide(true);
  rig.yaw = car.h;
  rig.pitch = 0.2;
  sound.bump();
  ui.toast(touch ? '▲ gas · ▼ brake and reverse · ◀ ▶ steer · 💥 shoot' + (c.police ? ' · 📯 siren' : '') + ' · 📻 radio' : 'W/S drive · A/D steer · Space handbrake · Left mouse: shoot · H ' + (c.police ? 'siren' : 'horn') + ' · R radio', 3.5);
  if (!store('palmera:seenRaceHelp')) {
    store('palmera:seenRaceHelp', 1);
    setTimeout(() => car && ui.toast('🏁 Street races! Drive into a pink beam (🏁 on the map) and stop to race for cash.', 5), 4000);
  }
}
function exitCar(force = false) {
  if (!force && car.doomed) return;
  if (!force && (Math.abs(car.v) > 2.5 || car.air)) {
    ui.toast(car.air ? 'Wait until you land!' : 'Slow down first!', 1.5);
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
  if (c.state !== 'wreck') c.state = 'parked';
  c.v = 0;
  c.brake = 0;
  c.siren = false;
  c.doomed = false;
  c.dirty = true;
  car = null;
  rig.pivotJump = true;
  sound.bump();
}

// ------------------------------------------------------------------ cheat codes (typed in the pause menu)
const CHEATS = { ROCKET500: rocketCar };
let rocket = null;
// a car that does 500 km/h and can't be broken: right beside you if there is room, or else at the nearest kerb
function rocketCar() {
  if (car && car === rocket) return ui.toast('You\'re already sitting in it! 🚀', 2.5);
  const at = car || plane || vessel || player;
  if (!rocket) {
    rocket = cars.makeCar(cars.modelNamed('hyper'), '#0c0d10');
    if (!rocket) return ui.toast('No room for another car right now.', 2.5);
    cars.paintCar(rocket, '#0c0d10', 3);
  }
  const c = rocket;
  cars.show(c);
  Object.assign(c, { state: 'parked', own: true, mine: true, tough: true, top: 500 / 3.6, pull: 26, v: 0, vy: 0, air: false, bump: 0, brake: 0, steer: 0, pitch: 0, roll: 0, x: 1e5, z: 1e5, dirty: true });
  let spot = null;
  if (!plane && !vessel && !player.unit && player.level == null && !player.swimming)
    for (let k = 0; k < 36 && !spot; k++) {
      const h = at === car ? car.h : player.dir, a = h + ((k % 12) * Math.PI) / 6, r = k < 12 ? 3.2 : k < 24 ? 4.5 : 6.5; // (close enough to get straight in, if it fits)
      const x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r;
      if (roomFor(c, x, z, h, at.y)) spot = { x, z, h };
    }
  if (!spot) {
    const s = dealer.kerb(at, c);
    if (!s) return cars.hide(c), ui.toast('No room for it here. Try again in the street!', 3);
    spot = { x: s.x, z: s.z, h: s.rot };
  }
  Object.assign(c, spot);
  c.y = groundHeight(c.x, c.z, at === plane || at === vessel ? undefined : at.y);
  sound.cash();
  const d = Math.hypot(c.x - at.x, c.z - at.z);
  ui.toast(`🚀 500 km/h, and nothing can break it. ${d < 8 ? 'It\'s right beside you!' : `It's ${Math.round(d)} m away.`}`, 4.5);
}
// is there room for a car here, on flat dry ground with no walls or other cars in the way?
function roomFor(c, x, z, h, y) {
  const fx = Math.sin(h), fz = Math.cos(h);
  if (cars.cars.some((o) => !o.hidden && o !== c && Math.hypot(o.x - x, o.z - z) < 3.6)) return false;
  for (const o of [-2, 0, 2]) {
    const p = { x: x + fx * o, z: z + fz * o }, g = groundHeight(p.x, p.z, y), px = p.x, pz = p.z;
    if (Math.abs(g - y) > 0.8 || g < WATER_Y + 0.2) return false;
    city.collide(p, 1.05, g + 0.3);
    if (Math.hypot(p.x - px, p.z - pz) > 0.02) return false;
  }
  return true;
}

// ------------------------------------------------------------------ planes
const planeInput = { throttle: 0, roll: 0, pitch: 0, brake: false };
function enterPlane(p) {
  const stolen = planes.takeOver(p);
  plane = p;
  player.hide(true);
  rig.yaw = p.h;
  rig.pitch = 0.16;
  rig.pivotJump = true;
  sound.bump();
  if (stolen) police.crime('plane', p.x, p.z);
  if (p.kind === 'fighter')
    ui.toast(touch ? '▲▼ throttle · joystick to steer · 🔫 cannon · 🚀 missile · ✨ flares · 💣 bomb · 📻 radio' : 'W/S throttle · A/D bank · ↓ climb · ↑ dive · Left click: cannon · Right click/R: missile · X: flares · B: bomb · T: radio', 6);
  else ui.toast(touch ? '▲▼ throttle · joystick to steer · pull it down to climb · 📻 radio' : 'W/S throttle · A/D steer and bank · ↓ climb · ↑ dive · Space brakes · R radio', 5);
}
function exitPlane(force = false) {
  const p = plane;
  if (!force && (p.air || p.v > 3)) {
    ui.toast(p.air ? 'Land first! 🛬' : 'Stop first!', 1.5);
    return;
  }
  const o = planes.exitPoint(p, new THREE.Vector3());
  if (p.state === 'off') o.set(p.x, p.y, p.z); // it blew up
  else planes.leave(p);
  player.x = o.x;
  player.z = o.z;
  player.y = groundHeight(o.x, o.z);
  player.vx = player.vz = player.vy = 0;
  player.dir = p.h;
  player.hide(false);
  player.sync();
  plane = null;
  rig.pivotJump = true;
  sound.bump();
}
function flyPlane(dt, caught) {
  const p = plane, inp = planeInput;
  if (caught) Object.assign(inp, { throttle: -1, roll: 0, pitch: 0, brake: true });
  else {
    const joy = input.joy && input.joy.id !== null ? input.joy : null;
    inp.throttle = (input.down('KeyW', 'btn:up') ? 1 : 0) - (input.down('KeyS', 'btn:down') ? 1 : 0);
    inp.roll = clamp((input.down('KeyD', 'ArrowRight') ? 1 : 0) - (input.down('KeyA', 'ArrowLeft') ? 1 : 0) + (joy ? joy.x : 0), -1, 1);
    inp.pitch = clamp((input.down('ArrowDown') ? 1 : 0) - (input.down('ArrowUp') ? 1 : 0) + (joy ? joy.y : 0), -1, 1);
    inp.brake = input.down('Space', 'btn:jump');
    // the radio (in a fighter R fires a missile, so there it is T)
    if (input.hit('KeyT', 'btn:radio') || (p.kind !== 'fighter' && input.hit('KeyR'))) radio.turn(input.down('ShiftLeft', 'ShiftRight') ? -1 : 1);
    // bombs away
    if (p.kind === 'fighter' && p.air && input.hit('KeyB', 'btn:bomb') && planes.drop(p)) {
      sound.bump();
      if (!p.warned) {
        p.warned = true;
        police.crime('plane', p.x, p.z);
      }
    }
  }
  // a fighter's cannon, missiles and flares (dogfight.js)
  if (p.kind === 'fighter') {
    const fire = !caught && !story.talking;
    airforce.weapons(dt, p, { gun: fire && input.down('Mouse0', 'btn:gun'), missile: fire && input.hit('Mouse2', 'KeyR', 'btn:missile'), flare: fire && input.hit('KeyX', 'btn:flare') });
  }
  planes.fly(p, dt, inp, {
    onLand: (q, vy) => {
      sound.bump();
      rig.shake = Math.max(rig.shake, Math.min(0.6, vy / 8));
      if (vy < 3.5) ui.toast('Nice landing! 🛬', 2);
    },
    onBump: () => {
      sound.crash(4);
      rig.shake = Math.max(rig.shake, 0.4);
    },
  });
}
// ------------------------------------------------------------------ trains and boats
const vesselInput = { thr: 0, steer: 0, brake: false };
let hitCD = 0, clackS = 0, edgeCD = 0;
const trainHooks = {
  toast: (text, t) => ui.toast(text, t, true),
  horn: (d) => sound.trainHorn(d),
  crash: (v) => {
    sound.crash(Math.min(14, v * 0.6));
    if (car || (vessel && !ticket)) rig.shake = Math.max(rig.shake, 0.5);
  },
  hitPlayer: (v) => {
    if (hitCD > 0) return;
    hitCD = 0.6;
    sound.bonk(true);
    rig.shake = 0.6;
    hurtPlayer(v * 9);
  },
  hitPerson: (n) => {
    sound.bump();
    police.crime(n.kind === 'police' ? 'hitcop' : 'hit', n.x, n.z);
  },
};
function enterVessel(v) {
  vessel = v;
  rig.pivotJump = true;
  sound.bump();
}
// a seat by the window
function boardTrain(t) {
  ticket = trains.sit(t);
  enterVessel(t);
  player.seat = ticket;
  player.vx = player.vz = player.vy = 0;
  player.swimming = false;
  cabin = true;
  rig.yaw = t.h + t.dir * 1.05;
  rig.pitch = 0.02;
  ui.toast(`🎫 Welcome aboard! Next stop: ${trains.nextName(t)}`, 4, true);
}
function stealTrain(t, crime = true) {
  t.state = 'player';
  t.dwell = 0;
  t.rider = false;
  trains.place();
  enterVessel(t);
  player.hide(true);
  rig.yaw = t.h;
  rig.pitch = 0.2;
  if (crime) police.crime('train', t.x, t.z);
  ui.toast(touch ? `▲ faster · ▼ brake, then backwards · 📯 horn. Drive through a tunnel to get to ${OTHER.name}!` : `W faster · S brake, then backwards · H horn · R radio. Drive through a tunnel to get to ${OTHER.name}!`, 6, true);
}
function takeBoat(b, crime = true) {
  const stolen = boats.take(b);
  enterVessel(b);
  player.hide(true);
  player.swimming = false;
  rig.yaw = b.h;
  rig.pitch = 0.2;
  if (stolen && crime) police.crime('boat', b.x, b.z);
  ui.toast(touch ? `▲ gas · ▼ brake and reverse · ◀ ▶ steer. Follow the buoys under the bridge and out to sea to get to ${OTHER.name}!` : `W/S gas and reverse · A/D steer · H horn · R radio. Follow the buoys under the bridge and out to sea to get to ${OTHER.name}!`, 7, true);
}
function exitVessel(force = false) {
  const v = vessel;
  if (!force && Math.abs(v.v) > (v.isBoat ? 3.5 : 0.6)) return ui.toast(ticket ? 'Wait until the train stops!' : 'Slow down first!', 1.5);
  if (!force && !v.isBoat && trains.inTunnel(v) && Math.abs(v.z) > 1300) return ui.toast('Not in the tunnel!', 1.5);
  const o = v.isBoat ? boats.exitPoint(v, {}) : trains.exitPoint(v, {});
  if (ticket) v.rider = false;
  else v.state = 'left';
  ticket = null;
  vessel = null;
  player.seat = null;
  player.x = o.x;
  player.z = o.z;
  player.y = o.swim ? WATER_Y - 1.28 : groundHeight(o.x, o.z, o.y);
  player.swimming = !!o.swim;
  player.vx = player.vz = player.vy = 0;
  player.dir = o.dir === undefined ? v.h : o.dir;
  rig.yaw = v.h;
  rig.pitch = 0.16;
  player.hide(false);
  player.sync();
  rig.pivotJump = true;
  if (o.swim) sound.splash();
  else sound.bump();
}
// at the controls, or in your seat; returns what the prompt says
function vesselStep(dt, caught) {
  const v = vessel, k = touch ? '' : '<b>E</b> ', f = touch ? '' : '<b>F</b> ', ok = !caught && !story.talking && !leaving();
  if (ticket) {
    player.update(dt, NO_INPUT, rig.yaw, { cars, people, wave, beat: sound.beat, lookAt: null, aim: null });
    if (ok && input.hit('Space', 'KeyV', 'btn:jump')) {
      cabin = !cabin;
      rig.pivotJump = true;
      rig.pitch = cabin ? 0.02 : 0.25;
    }
    if (trains.deep(v).d > 36) goAway({ via: 'train', end: trains.deep(v).end, driving: false });
    const stopped = Math.abs(v.v) < 0.6 && !trains.inTunnel(v), st = stopped && trains.at(v);
    if (ok && stopped && input.hit('KeyE', 'KeyF', 'btn:act', 'btn:car')) {
      exitVessel();
      return null;
    }
    const view = touch ? '⤒ view' : '<b>Space</b> ' + (cabin ? 'See the train' : 'Look out');
    return stopped ? k + 'Get off' + (st ? ' at ' + local(st.name) : '') + '&nbsp;&nbsp; ' + view : `Next stop: ${trains.nextName(v)}&nbsp;&nbsp; ${view}`;
  }
  const inp = vesselInput, a = input.axis();
  inp.thr = ok ? clamp(a.y + (input.down('btn:gas') ? 1 : 0) - (input.down('btn:back') ? 1 : 0), -1, 1) : caught ? -Math.sign(v.v) : 0;
  inp.steer = ok ? clamp(a.x + (input.down('btn:right') ? 1 : 0) - (input.down('btn:left') ? 1 : 0), -1, 1) : 0;
  inp.brake = caught || (ok && input.down('Space', 'btn:jump'));
  if (ok && input.hit('KeyR', 'btn:radio') && !(story.retryAt >= 0)) radio.turn(input.down('ShiftLeft', 'ShiftRight') ? -1 : 1);
  if (ok && input.hit('KeyH', 'btn:horn')) v.isBoat ? sound.boatHorn(v.kind === 'speed') : sound.trainHorn(0);
  if (v.isBoat) {
    boats.step(v, dt, inp, {
      crash: (hit) => {
        if (crashT > 0) return;
        crashT = 0.4;
        sound.crash(hit * 0.6);
        rig.shake = Math.min(0.8, hit / 14);
        if (hit > 11) hurtPlayer((hit - 9) * 2);
      },
    });
    edgeCD -= dt;
    if (v.x > SEA.go) goAway({ via: 'boat', boat: v.kind });
    else if (v.x > 700 && edgeCD < 0 && Math.sin(v.h) > 0.3) {
      edgeCD = 25;
      ui.toast(`⛵ ${OTHER.name} is straight ahead! Keep going east.`, 4, true);
    } else if ((v.z < SEA.z0 + 12 || v.z > SEA.z1 - 12) && edgeCD < 20) {
      edgeCD = 30;
      ui.toast('Dangerous rocks! Turn round.', 3);
    }
  } else {
    // (the brake is the same whichever way it rolls)
    trains.drive(v, dt, inp.brake ? (Math.abs(v.v) < 0.3 ? 0 : -Math.sign(v.v)) : inp.thr);
    if (trains.deep(v).d > 36) goAway({ via: 'train', end: trains.deep(v).end, driving: true });
  }
  const slow = Math.abs(v.v) < (v.isBoat ? 3.5 : 0.6);
  if (ok && slow && input.hit('KeyF', 'btn:car')) {
    exitVessel();
    return null;
  }
  return slow ? f + 'Get out' : null;
}
// off to the other city
function goAway(t) {
  if (leaving()) return;
  if (story.cur) story.abort();
  sound.whoosh();
  depart({ mode: (trip && AWAY && trip.mode) || settings.mode, hour: env.hour, hp: player.hp, armor: player.armor, ...t });
}
// and here you are, in what you left in
function landed(t) {
  startGame(AWAY ? 'free' : t.mode || 'free');
  if (t.hp > 0) player.hp = t.hp;
  if (t.armor > 0) player.armor = t.armor;
  if (t.via === 'train') {
    // (north out of one city is south into the other)
    const q = trains.arrive(t.end ? 0 : 1, t.driving);
    if (t.driving) stealTrain(q, false);
    else boardTrain(q);
  } else if (t.via === 'boat') takeBoat(boats.arrive(t.boat), false);
  setTimeout(() => ui.toast(`🌅 Welcome to ${CITY.name}!`, 4, true), 300);
}
// a big bang where a plane came down (or blew up on the ground)
function planeBoom(q, x, y, z) {
  arsenal.explode({ x, y, z, m: { L: 6 } }, { camera, rig });
  fx.explosion(x + (Math.random() - 0.5) * 6, y + 2, z + (Math.random() - 0.5) * 6, q.kind === 'jet' ? 1.8 : 1.2);
  if (q.kind === 'jet') fx.explosion(x, y + 4, z, 1.4);
  const d = Math.hypot(x - player.x, z - player.z);
  if (d < 160) police.crime('explosion', x, z);
  // anything else close to it goes up too
  for (const o of planes.list) if (o !== q && o.state !== 'off' && o.owner !== 'player' && Math.hypot(o.x - x, o.z - z) < 14) planes.damage(o, 200);
  if (!plane && !car && !vessel && d < 16 && !player.dead) hurtPlayer(150 * (1 - d / 16) + 20);
  // a plane flown into a building brings it down (an airliner full of fuel even a tower)
  online.boom(x, y, z, q.kind === 'jet' ? 2 : 1.5);
  demolition.blast(x, y, z, q.kind === 'jet' ? 3.4 : q.kind === 'fighter' ? 2.6 : 1.5);
}
// a bomb goes off: a huge fireball, a crater's worth of dust, everything round it hurt, and the
// buildings near it damaged or brought down (arsenal.blast calls demolition.blast via onBlast)
function bombHit(x, y, z, what) {
  // straight through the roof: the building it hits takes the worst of it (most come down to
  // one bomb, a tower to two or three)
  const B = what === 'building' ? demolition.at(x, y - 1, z, 1.5) : null;
  arsenal.blast(x, y + 0.5, z, 3.2, { camera, rig });
  if (B && (B.state === 'ok' || B.state === 'hurt')) demolition.hurt(B, 900, x, Math.min(y, B.top - 1), z);
  fx.explosion(x + (Math.random() - 0.5) * 6, y + 3, z + (Math.random() - 0.5) * 6, 2);
  if (what === 'sea') for (let i = 0; i < 6; i++) fx.impact(x + (Math.random() - 0.5) * 8, WATER_Y, z + (Math.random() - 0.5) * 8, 0, 1, 0, 'water');
  if (!plane) police.crime('explosion', x, z);
}
// the red ring: where a bomb let go now would hit the ground
const _ret = new THREE.Vector3();
let retEl = null;
function reticle() {
  retEl = retEl || document.getElementById('reticle');
  const p = plane;
  const hit = p && p.kind === 'fighter' && p.air && p.ammo > 0 ? planes.predict(p, _ret) : null;
  if (hit) _ret.project(camera);
  if (!hit || _ret.z > 1 || Math.abs(_ret.x) > 1.05 || Math.abs(_ret.y) > 1.05) {
    if (!retEl.hidden) retEl.hidden = true;
    return;
  }
  retEl.hidden = false;
  retEl.style.transform = `translate(${((_ret.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((-_ret.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px)`;
}
// ------------------------------------------------------------------ the other players
function hookOnline() {
  online = new Online({
    scene, city, cars, planes, trains, boats, arsenal, people, fx, sound, ui, rig, camera, demolition, topple, settings, q, inView, player,
    name: () => cleanName(settings.name || savedName()) || '',
    sample: () => ({ player, car, plane, vessel, ticket, state }),
    // somebody shot or punched you: a vehicle takes most of it
    shot: (dmg, dx, dz) => {
      if (car) {
        cars.damage(car, dmg * 0.35);
        sound.bonk(true);
        if (car) hurtPlayer(dmg * 0.12);
      } else if (plane) {
        plane.hp -= dmg * 0.22;
        sound.bonk(true);
        rig.shake = Math.max(rig.shake, 0.2);
      } else {
        if (!vessel) fx.blood(player.x, player.y + 1.15, player.z, dx, 0.2, dz, 0.6);
        hurtPlayer(dmg * (vessel ? 0.3 : 0.5));
      }
    },
    blast: (x, y, z, power) => {
      if (plane) {
        const d = Math.hypot(x - plane.x, y - plane.mid, z - plane.z), r = 14 * power;
        if (d < r) plane.hp -= 90 * (1 - d / r);
      } else if (Math.abs(y - player.y) < 6) blastHits(x, z, power);
    },
  });
  demolition.onGone = (B) => city.showBeacons(B, false);
  const nm = $id('netName');
  nm.value = online.g.name();
  nm.onchange = () => {
    settings.name = nm.value = cleanName(nm.value) || '';
    save();
    online.send({ t: 'name', name: settings.name });
  };
  nm.onkeydown = (e) => e.stopPropagation();
}
function hookDemolition() {
  demolition.onCollapse = (B) => {
    city.showBeacons(B, false);
    const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
    const inside = (x, z, pad) => x > B.x0 - pad && x < B.x1 + pad && z > B.z0 - pad && z < B.z1 + pad;
    // whoever was inside is buried; people close by are hit by the falling walls
    for (const n of people.near(cx, cz, Math.hypot(B.x1 - B.x0, B.z1 - B.z0) / 2 + 12)) {
      if (n.state === 'off') continue;
      if ((n.unit && B.units.includes(n.unit)) || inside(n.x, n.z, 0.3)) {
        people.despawn(n);
        continue;
      }
      if (n.state === 'ko' || !inside(n.x, n.z, 7)) continue;
      const d = Math.hypot(n.x - cx, n.z - cz) || 1;
      if (Math.random() < 0.6) {
        people.hurt(n, 300, (n.x - cx) / d, (n.z - cz) / d);
        fx.bloodBurst(n.x, n.y + 0.9, n.z, 1);
      } else people.knockDown(n, (n.x - cx) / d, (n.z - cz) / d);
    }
    people.panic(cx, cz, 90, null);
    for (const o of cars.cars) {
      if (o.hidden || o.state === 'wreck' || o === car) continue;
      if (inside(o.x, o.z, 1.5)) cars.damage(o, 500);
      else if (inside(o.x, o.z, 6)) cars.damage(o, 45);
    }
    if (player.dead) return;
    if (car && inside(car.x, car.z, 1)) cars.damage(car, 500);
    else if (!car && !plane && !vessel && ((player.unit && B.units.includes(player.unit)) || inside(player.x, player.z, 0.3) || (player.level != null && inside(player.x, player.z, 2)))) {
      ui.toast('The building came down on you!', 3);
      hurtPlayer(9999);
    } else if (!car && !plane && !vessel && inside(player.x, player.z, 6)) hurtPlayer(40);
  };
  demolition.onRestore = (B) => city.showBeacons(B, true);
}
// blood: a pool under everybody who goes down for good (once they lie still)
function hookBlood() {
  people.onKO = (n, dx, dz) => {
    if (n.hitBy === 'car') fx.blood(n.x, n.y + 0.9, n.z, dx, 0.35, dz, 1.6);
  };
  people.onPool = (n) => {
    if (n.unit || n.level != null || n.y < WATER_Y + 0.1) return;
    const tx = n.x - Math.sin(n.dir) * 0.85, tz = n.z - Math.cos(n.dir) * 0.85;
    fx.bloodPool(tx, tz, 0.9 + Math.random() * 0.5);
  };
}
function hookPlanes() {
  planes.onCrash = (q, x, y, z, why) => {
    planeBoom(q, x, y, z);
    if (plane === q) {
      exitPlane(true);
      player.y = Math.max(groundHeight(x, z), y - 3);
      hurtPlayer(9999);
      ui.toast(why === 'sea' ? 'Splash! You flew into the sea.' : why === 'plane' ? 'Mid-air collision!' : 'You crashed the plane!', 3);
    }
  };
  planes.onExplode = (q, x, y, z) => planeBoom(q, x, y, z);
  planes.onBomb = (x, y, z, what) => bombHit(x, y, z, what);
  // bullets that hit a jet of the air force (dogfight.js decides)
  planes.onEnemyHit = (q, dmg) => airforce.hitPlane(q, dmg);
}
// the air force: a jet shot down, one coming down somewhere, a hit on your jet
let scrambleCD = 0;
function hookAirForce() {
  airforce.onDown = (e, by) => {
    if (by !== 'player' && by !== 'crash') return;
    ui.toast(e.ace ? `🦅 ${e.name} is going down!` : `💥 ${e.name} is going down!`, 2.4);
    sound.star();
  };
  airforce.onBoom = (q, x, y, z, sea, k = 1) => {
    if (q) {
      planeBoom(q, x, y, z);
      if (sea) for (let i = 0; i < 6; i++) fx.impact(x + (Math.random() - 0.5) * 8, WATER_Y, z + (Math.random() - 0.5) * 8, 0, 1, 0, 'water');
      return;
    }
    // a missile that hit the ground or a building
    arsenal.blast(x, y + 0.5, z, 1.6 * k, { camera, rig });
    fx.explosion(x, y + 1.5, z, 1.1 * k);
  };
  airforce.onPlayerHit = (dmg) => {
    ui.hurt(dmg * 2);
    rig.shake = Math.max(rig.shake, Math.min(0.7, 0.12 + dmg / 60));
    sound.bonk();
  };
}
// in free roam: steal a fighter, get four stars, and the air force comes after you
function airDefence(dt) {
  scrambleCD -= dt;
  if (story.cur && story.cur.def.id === 'sky') return;
  const P = plane && plane.kind === 'fighter' && plane.air ? plane : null;
  if (airforce.busy) {
    if (!P || police.stars === 0) {
      if (airforce.alive && !airforce.leaving) {
        airforce.leaving = true;
        airforce.leave();
        if (P) ui.toast('The air force jets are turning back. 😎', 3);
      }
    }
    return;
  }
  airforce.leaving = false;
  if (!P || police.stars < 4 || scrambleCD > 0 || P.y < 60) return;
  scrambleCD = 120;
  airforce.scramble(police.stars >= 7 ? [{ name: 'Viper 1' }, { name: 'Viper 2' }, { name: 'Viper 3' }] : [{ name: 'Viper 1' }, { name: 'Viper 2' }], P);
  ui.toast('⚠️ The Air Force is coming for you! Shoot them down – or land and hide.', 4.5);
  sound.warnTone();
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

// The phone stays cool when it gets to rest: with a frame rate set, pictures in between are not drawn at all
// (a phone with a 120 Hz screen would otherwise draw four times as many as it needs). Paused: ten a second.
const frameRate = () => (settings.fps && state === 'pause' ? 10 : settings.fps || 0);
let drawnAt = 0, shadowTick = 1, stepT = 0;
// how it goes: pictures and late ones since the last look, the sharpest that works, and when to try a sharper one
const pace = { n: 0, late: 0, good: 0, top: 9, retry: 0, wait: 60 };
function frame(now) {
  requestAnimationFrame(frame);
  const cap = frameRate();
  if (cap && state !== 'loading') {
    // (always the same time between two pictures: one that came late is not caught up with, that looks jerky)
    if (now - drawnAt < 1000 / cap - 4) return;
    drawnAt = now;
  }
  // a new resolution is set before drawing (resizing after drawing would show one empty frame)
  if (resizeNext) {
    resizeNext = false;
    resize();
  }
  const raw = Math.min(0.1, (now - last) / 1000);
  last = now;
  // small differences between the pictures come from the clock: everything moves by the same step
  stepT = Math.abs(raw - stepT) < 0.004 ? lerp(stepT, raw, 0.1) : raw;
  const dt = Math.min(stepT, 0.05);
  const playing = state === 'play';
  const wdt = state === 'pause' ? 0 : dt * timeScale();
  time += wdt;

  let prompt = null;
  if (playing) tickPlayTime(dt);
  const caught = police.busting > 0;
  const live = playing && !caught && !player.dead;
  // the story: conversations, the mission and its steps (a conversation keeps you where you are)
  const wasTalking = story.talking;
  story.update(playing ? wdt : 0, live && !travel);
  grabT -= wdt;
  // on the way to another floor, or at the lift's buttons: you stand still
  travelStep(playing ? dt : 0);
  sleepStep(playing ? dt : 0);
  if (lift && (!live || car)) closeLift();
  if (lift) liftKeys();
  if (shops.menu && (car || plane || vessel)) shops.closeMenu();
  const hadMenu = !!shops.menu; // (the key that closes the menu does nothing else)
  if (shops.menu && live) shops.menuKeys(input);
  const free = live && !travel && !lift && !hadMenu && !shops.menu && sleepT < 0 && !story.talking && !wasTalking;
  if (vessel) {
    if (playing && !player.dead) prompt = vesselStep(wdt, caught);
  } else if (plane) {
    if (playing && !player.dead) {
      flyPlane(wdt, caught);
      if (plane && !plane.air && plane.v < 3) {
        prompt = touch ? 'Get out' : '<b>F</b> Get out';
        if (input.hit('KeyF', 'btn:car') && !caught) exitPlane();
      }
    }
  } else if (!car) {
    if (free) {
      // talk, sit, drive, the lift and the stairs
      const here = player.unit || null;
      const talkTo = nearest(people.active, player.x, player.z, TALK_R, (n) => n.state !== 'off' && (n.unit || null) === here && Math.abs(n.y - player.y) < 1.5);
      const vert = vertical();
      const door = player.seat ? null : interiors.doorNear(player);
      const doorFirst = door && (!talkTo || Math.hypot(door.x - player.x, door.z - player.z) < Math.hypot(talkTo.x - player.x, talkTo.z - player.z) - 0.3);
      let near = player.level == null ? cars.nearestCar(player.x, player.z, 2.4) : null;
      if (near && near.noSteal) near = null; // (Victor's car in the story)
      // the story first: talk to whoever has the next job, take what you came for
      const sAct = player.seat ? null : story.interact();
      const nearPlane = !near && player.level == null && !player.unit && !player.seat ? planes.nearest(player.x, player.z, player.y) : null;
      const nearTrain = !near && !player.unit && !player.seat ? trains.nearest(player) : null;
      const nearBoat = !near && !nearPlane && !player.unit && !player.seat && player.level == null ? boats.nearest(player) : null;
      const stealable = near && near.state !== 'parked' && Math.abs(near.v) < 7;
      const shop = player.unit && player.unit.kind === 'shop' && !player.seat ? player.unit : null;
      // the person behind the counter: you can buy from them (in shops, hotels, offices and at the food
      // trucks), and in any shop you can rob them
      const clerk = shop ? shops.clerkOf(shop) : null;
      // (the one behind the counter goes first, even when a customer stands closer)
      const U0 = player.unit && !player.seat && (player.unit.kind === 'hotel' || player.unit.kind === 'office') ? player.unit : shop;
      const desk = U0 === shop ? clerk : U0 ? shops.clerkOf(U0) : null;
      const cand = desk && Math.hypot(desk.x - player.x, desk.z - player.z) < TALK_R + 0.4 && Math.abs(desk.y - player.y) < 1.5 ? desk : talkTo;
      const sells = !shops.rob && cand ? shops.seller(cand, player) : null;
      const seller = sells ? cand : null;
      const robbable = !!(clerk && !shops.rob && shops.robbable(shop, clerk) && Math.hypot(clerk.x - player.x, clerk.z - player.z) < 7.5);
      // a house for sale, or your own
      const house = shops.rob ? null : homes.near(player);
      const k = touch ? '' : '<b>E</b> ';
      const f = touch ? '' : '<b>F</b> ';
      if (player.seat) prompt = k + 'Stand up';
      else if (sAct) prompt = k + sAct.text;
      else if (vert) prompt = k + (vert.kind === 'lift' ? 'Take the elevator' : vert.kind === 'up' ? 'Go upstairs' : 'Go downstairs');
      else if (doorFirst) prompt = k + (door.target > 0.5 ? 'Close the door' : 'Open the door');
      else if (house) prompt = k + homes.text(house);
      else if (nearTrain) prompt = k + `Take the train to ${trains.nextName(nearTrain.t)}`;
      else if (seller) prompt = k + Shops.promptFor(sells, seller.unit);
      else if (talkTo && !shops.rob) prompt = k + 'Talk';
      else if (city.benches.some((s) => Math.abs(s.x - player.x) + Math.abs(s.z - player.z) < 1.8 && Math.abs(s.y - player.y) < 1 && !people.taken.has(s))) prompt = k + 'Sit down';
      const add = (t) => (prompt = (prompt ? prompt + '&nbsp;&nbsp; ' : '') + t);
      if (near && !player.seat && (near.state === 'parked' || stealable)) add(f + (near.police ? 'Steal the police car' : near.state === 'parked' ? 'Drive' : 'Steal the car'));
      if (nearPlane) add(f + (nearPlane.owner === 'left' ? 'Fly the plane' : 'Steal the ' + nearPlane.spec.crew) + ' ✈️');
      if (nearTrain) add(f + (nearTrain.t.state === 'left' ? 'Drive the train' : 'Steal the train') + ' 🚆');
      if (nearBoat) add(f + (nearBoat.state === 'left' ? 'Drive the boat' : 'Steal the ' + nearBoat.m.name) + ' 🚤');
      if (shop && !shops.rob) add((touch ? '' : '<b>G</b> ') + (robbable ? 'Rob the shop 🔫' : 'Grab something'));
      // (✋ is also what you hold to crack the safe in the story)
      document.body.classList.toggle('cangrab', (!!shop && !shops.rob) || !!(sAct && sAct.hold));
      ui.grabIcon(robbable);
      if (shop && !shops.rob && input.hit('KeyG', 'btn:grab')) {
        if (robbable) {
          shops.startRobbery(shop, clerk, player);
          if (shops.rob) story.onGrab(shop);
        } else grab(shop);
      }
      if (input.hit('KeyE', 'btn:act')) {
        if (player.seat) player.standUp({ people });
        else if (sAct) {
          if (sAct.run) sAct.run();
        } else if (vert) useVertical(vert);
        else if (doorFirst) interiors.toggle(door);
        else if (house) shops.openHome(house, player);
        else if (nearTrain) {
          if (nearTrain.t.state === 'left') Object.assign(nearTrain.t, { state: 'service', served: null, dwell: 3 });
          boardTrain(nearTrain.t);
        } else if (seller) shops.openMenu(seller.unit || null, seller, player, sells);
        else if (shops.rob) {
          // (no chatting in the middle of a hold-up)
        } else if (!people.talk(player.x, player.z, player.dir, { hour: env.hour, player })) player.trySit(people);
      }
      if (input.hit('KeyF', 'btn:car') && !player.seat) {
        if (nearPlane) enterPlane(nearPlane);
        else if (nearTrain) stealTrain(nearTrain.t);
        else if (nearBoat) takeBoat(nearBoat);
        else if (!near) ui.toast('Find a car to drive', 1.6);
        else if (near.state === 'parked') takeParked(near);
        else if (stealable) carjack(near);
        else ui.toast('Too fast! Wait until it slows down.', 1.6);
      }
      if (input.hit('KeyI', 'Tab', 'btn:bag') && !shops.menu && !lift && !shops.rob && !car && !plane && !vessel) shops.openBag(player);
      if (!vessel) trespass(wdt);
      // weapons: switch
      if (input.hit('KeyQ', 'btn:weap')) arsenal.next(1);
      for (let i = 1; i <= 8; i++) if (input.hit('Digit' + i, 'Numpad' + i)) arsenal.slot(i);
    }
    const aim = vessel || plane || car ? null : arsenal.aim(wdt, {
      camera, player, touch, car, wantAim: free && input.down('Mouse2'), fireHit: free && input.hit('Mouse0', 'btn:fire'), fireHeld: free && input.down('Mouse0', 'btn:fire'),
    });
    if (!vessel) player.update(wdt, free ? input : NO_INPUT, rig.yaw, { cars, people, wave, beat: sound.beat, lookAt: aim ? null : talkingTo(), aim });
  } else if (car && playing && (caught || story.talking)) {
    Object.assign(carInput, { throttle: 0, brake: 1, steer: 0, handbrake: false });
    cars.playerDrive(car, wdt, carInput, {});
  } else if (car && playing) {
    const a = input.axis();
    carInput.throttle = Math.max(0, a.y);
    carInput.brake = Math.max(0, -a.y);
    carInput.steer = a.x;
    // on a touch screen: ▲ gas, ▼ brake (and reverse when stopped), ◀ ▶ steer
    if (input.down('btn:gas')) carInput.throttle = 1;
    if (input.down('btn:back')) carInput.brake = 1;
    const sb = (input.down('btn:right') ? 1 : 0) - (input.down('btn:left') ? 1 : 0);
    if (sb) carInput.steer = clamp(carInput.steer + sb, -1, 1);
    carInput.handbrake = input.down('Space', 'btn:jump');
    // a police car has a siren instead of a horn
    if (input.hit('KeyH', 'btn:horn')) {
      if (car.police) {
        car.siren = !car.siren;
        ui.toast(car.siren ? 'Siren on 🚨' : 'Siren off', 1.2);
      }
      people.honk(car);
    }
    // the radio: R for the next station, Shift R to go back (R is "try again" after a failed mission)
    if (input.hit('KeyR', 'btn:radio') && !(story.retryAt >= 0)) radio.turn(input.down('ShiftLeft', 'ShiftRight') ? -1 : 1);
    if (car.siren) {
      sirenT -= wdt;
      if (sirenT <= 0) {
        sirenT = 2.5;
        people.honk(car);
      }
    }
    cars.playerDrive(car, wdt, carInput, {
      onCrash: (v) => {
        if (crashT > 0) return;
        crashT = 0.4;
        sound.crash(v);
        rig.shake = Math.min(1, v / 14);
      },
      onLand: (v) => {
        sound.crash(v * 0.6);
        rig.shake = Math.max(rig.shake, Math.min(1, v / 16));
        if (v > 12 && !car.tough) hurtPlayer((v - 12) * 2);
      },
      onCarHit: (o, v) => {
        if (o.police && v > 4) police.crime('ram', car.x, car.z);
        story.onRam(o, v);
      },
    });
    // (a very hard landing can knock you out: then there is no car any more)
    prompt = car && Math.abs(car.v) < 2.5 && !car.doomed && !races.racing ? (touch ? 'Get out' : '<b>F</b> Get out') : null;
    if (car && input.hit('KeyF', 'btn:car')) exitCar();
    // weapons: switch (fists and the bat stay on the seat)
    if (car && free) {
      if (input.hit('KeyQ', 'btn:weap')) arsenal.nextGun();
      for (let i = 1; i <= 8; i++) if (input.hit('Digit' + i, 'Numpad' + i)) arsenal.slot(i);
      if (arsenal.gun.melee && input.hit('Mouse0', 'btn:fire') && !arsenal.nextGun()) ui.toast('You need a gun to shoot from the car. Find one or buy one 🔫', 2);
    }
  }
  // shooting out of the car window
  if (car && playing) {
    arsenal.aim(wdt, {
      camera, player, touch, car, wantAim: free && input.down('Mouse2'), fireHit: free && input.hit('Mouse0', 'btn:fire'), fireHeld: free && input.down('Mouse0', 'btn:fire'),
    });
  }
  if (state !== 'loading') {
    races.update(wdt, { car, camera, live: live && !travel, time });
    if (races.prompt) prompt = races.prompt;
  }
  if (state !== 'loading') homes.update(wdt);
  if (state !== 'loading') dealer.update();
  if (state !== 'loading') shops.update(wdt, { player, live: live && !travel, aiming: arsenal.aiming && free && !car && !plane && !vessel, aimTarget: arsenal.aimTarget });
  // in a conversation: you turn to them, and the camera looks past you at them
  const mate = story.talking && story.partner && !car && !plane && !vessel ? story.partner : null;
  if (mate) {
    const a = Math.atan2(mate.x - player.x, mate.z - player.z);
    player.dir = dampAngle(player.dir, a, 6, dt);
    rig.yaw = dampAngle(rig.yaw, a + 0.6, 2.5, dt);
    rig.pitch = lerp(rig.pitch, 0.12, 1 - Math.exp(-2.5 * dt));
  }
  if (state === 'title' && !charOpen) {
    // slow orbit around you on the title screen
    rig.yaw += dt * 0.08;
  }
  // the air force's jets (and their missiles)
  if (state !== 'loading') {
    if (playing) airDefence(wdt);
    airforce.update(wdt, plane && plane.kind === 'fighter' && !player.dead ? plane : null);
  }
  crashT -= dt;

  env.update(wdt, focusVec());
  const indoors = !car && !plane && !vessel && !!(interiors.inside || (floors.cur && player.level != null));
  weather.update(wdt, { camera, indoors, night: env.night });
  puddles.update(wdt, weather);
  if (!indoors && state !== 'loading') makeRings();
  city.update(wdt, env.night, time);
  airport.update(wdt, env.night);
  if (Math.abs(player.x + 674) < 160 && Math.abs(player.z) < 220) airport.doorsUpdate(wdt, [car ? null : player, ...people.near(-674, 0, 110)]);
  const night = env.night;
  if (state !== 'loading') police.update(wdt, { player, car: car || plane || vessel, inView, night, camera });
  physics.update(wdt, { cam: camera.position, inView, player: car || plane || vessel || indoors ? null : player, playerCar: car });
  cars.update(wdt, {
    camera, focus: focusVec(), player: car || plane || vessel ? null : player, playerCar: car, peds: (x, z, r) => people.near(x, z, r), inView, night,
    onHonk: (c) => sound.honk(Math.hypot(c.x - player.x, c.z - player.z)),
  });
  people.update(wdt, peopleCtx(false));
  planes.update(wdt, { hour: env.hour, camPos: camera.position, focus: focusVec(), night });
  hitCD -= dt;
  if (state !== 'loading') {
    const onFoot = !car && !plane && !vessel;
    trains.update(wdt, { player, onFoot, car, cars, people, night, hour: env.hour, cam: camera.position });
    boats.update(wdt, { player, onFoot, wave, cam: camera.position });
    port.update(wdt, night);
  }
  topple.update(wdt, camera.position, inView);
  interiors.update(wdt, player, !!(car || plane || vessel), !!plane || (!!car && Math.abs(car.v) > 12));
  // the sniper rifle's scope (right mouse button)
  const scoped = live && !car && !plane && !vessel && !touch && !shops.menu && arsenal.gun.scope && arsenal.aiming && input.down('Mouse2');
  const inScope = rig.scopeW > 0.5;
  if (player.h && player.h.pose) player.h.pose.visible = !inScope;
  arsenal.update(wdt, { player, car: car || plane || vessel, drive: car, camera, rig, inView, live, touch, scoped: inScope, wantAim: live && input.down('Mouse2'), fireHeld: live && !plane && !vessel && !shops.menu && input.down('Mouse0', 'btn:fire') });
  fx.update(wdt);
  demolition.update(wdt, { camera, rig, inView });
  // health comes back slowly when nothing has hit you for a while; knocked out: off to hospital
  hurtT += wdt;
  if (!player.dead && player.hp < 100 && hurtT > 7) player.hp = Math.min(100, player.hp + wdt * 5);
  if (player.dead && state !== 'pause') deathScene(dt);
  const ride = car || plane || vessel;
  if (ride) {
    player.x = ride.x;
    player.z = ride.z;
    player.y = ride.y;
  }
  if (ticket) {
    // your seat moves with the train
    trains.seat(vessel, ticket);
    Object.assign(player, { x: ticket.x, z: ticket.z, y: ticket.y, dir: ticket.rot });
    player.hide(cabin);
    player.sync();
  }
  rig.update(state === 'pause' ? 0 : dt, playing && !player.dead ? input : { lookX: 0, lookY: 0, wheel: 0 }, ticket && cabin ? { cabin: ticket, eye: 1.13 } : vessel ? { plane: vessel } : plane ? { plane } : car ? { car, aim: arsenal.aiming } : state === 'title' && charOpen ? { player, showcase: true } : { player, aim: arsenal.aiming && !player.dead, scope: scoped, deathT: deadT }, settings, time);
  // the windows near the camera are real ones
  if (demolition) city.facades.update(camera, city.blds, demolition.active, 1 - env.night, env.night * 1.15);
  // high up you see further, through less haze
  const camY = camera.position.y;
  if (camY > 30) scene.fog.density *= lerp(1, 0.4, clamp((camY - 30) / 500, 0, 1));
  const far = 1600 + clamp(camY - 40, 0, 600) * 4;
  if (Math.abs(camera.far - far) > 20) {
    camera.far = far;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();
  if (state !== 'loading') online.update(dt, camera.position);
  projM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(projM);
  // far parts of town are not drawn (higher up you see further)
  city.cull(camera.position.x, camera.position.z, CULL[q.name] + Math.max(0, camera.position.y - 20) * 2.5);

  // HUD
  if (state !== 'loading') {
    ui.clock(env.hour);
    const f = focusVec();
    ui.setPlace(!car && interiors.inside ? interiors.inside.name : placeName(f.x, f.z));
    ui.radar(city, f.x, f.z, ride ? ride.h : player.dir, rig.yaw, MARKS.concat(trains.marks(), gunMarks(f.x, f.z), shops.marks(), homes.marks(f.x, f.z), dealer.marks(f.x, f.z, car), arsenal.radarDots(f.x, f.z), police.blips(), races.marks(f.x, f.z), story.marks(), airforce.marks(), online.marks()), plane ? 110 + clamp(plane.y, 0, 600) * 1.3 : vessel ? 190 : 110);
    if (plane) ui.flight(plane);
    else ui.speed(car ? car.v : vessel ? vessel.v : null);
    reticle();
    airforce.hud(plane && plane.kind === 'fighter' && playing && !player.dead ? { camera, P: plane, W: innerWidth, H: innerHeight, touch, dt } : null);
    ui.prompt(live ? prompt : null);
    ui.health(player.hp, player.armor);
    ui.cash(arsenal.cash);
    ui.fines(arsenal.inv.fines);
    ui.scope(rig.scopeW > 0.85 && !car && !plane && !vessel);
    if (!shops.rob) ui.robbery(0);
    const G = arsenal.gun;
    ui.weapon(arsenal.cur, arsenal.icons[arsenal.cur]);
    const focal = innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const spread = (input.down('Mouse2') || touch || car ? G.spread : G.hip) || 0;
    ui.crosshair(live && !plane && !vessel && !G.melee && (!car || arsenal.aimW > 0.1) && !player.swimming && !player.seat, (spread + arsenal.spreadNow) * focal * (1 + Math.hypot(player.vx, player.vz) * 0.12), arsenal.hitT > 0, arsenal.aimW > 0.5);
    ui.wanted(police.stars, police.stars > 0 && !police.seen && police.unseenT > 0.6);
    ui.busted(police.busting > 0 && !player.dead); // (never left on the screen, however the arrest ended)
    ui.bust(police.stars > 0 ? police.bustT / 2.4 : 0);
    if (ride) document.body.classList.remove('cangrab');
    document.body.classList.toggle('driving', !!car || (!!vessel && !ticket));
    document.body.classList.toggle('vessel', !!vessel);
    document.body.classList.toggle('train', !!vessel && !vessel.isBoat);
    document.body.classList.toggle('riding', !!ticket);
    document.body.classList.toggle('unarmed', !!car && !!G.melee);
    input.setJoy(!car && !(vessel && !ticket)); // in a car the buttons steer
    document.body.classList.toggle('flying', !!plane);
    document.body.classList.toggle('fighter', !!(plane && plane.kind === 'fighter'));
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
    online.tags(dt, camera, innerWidth, innerHeight);
  }

  // sound
  const tuned = !!ride && !ticket;
  if (tuned !== radio.inCar) {
    if (tuned) radio.enter(plane && plane.kind === 'fighter' ? 'T' : 'R');
    else radio.leave();
  }
  // the wheels over the joints in the rails
  if (vessel && !vessel.isBoat && playing) {
    clackS += Math.abs(vessel.v) * dt;
    if (clackS > 12.5) {
      clackS = 0;
      sound.clack(ticket ? 1 : 0.7);
    }
  }
  radio.update(dt, { duck: story.talking ? 1 : story.radioOn ? 0.6 : 0, paused: state === 'pause' });
  let trafficDist = 99;
  for (const c of cars.cars) if (c.state === 'traffic') trafficDist = Math.min(trafficDist, Math.hypot(c.x - player.x, c.z - player.z));
  const bar = city.bar;
  sound.update(dt, {
    rain: weather.rain, storm: weather.storm, indoors,
    x: player.x, night, inCar: !!car, carMusic: radio.synth, carV: car ? car.v : 0, throttle: carInput.throttle * (car ? 1 : 0),
    prop: plane && plane.kind === 'light' ? plane.throttle : vessel && !ticket ? (vessel.isBoat ? (vessel.kind === 'speed' ? 0.25 : -0.25) + Math.abs(vessel.thr) * 0.6 + Math.abs(vessel.v) * 0.012 : -0.35 + vessel.thr * 0.25 + Math.abs(vessel.v) * 0.008) : null,
    jet: Math.max(planes.noise.jet, vessel && !vessel.isBoat ? Math.abs(vessel.v) * 0.004 : trains.noise * 0.22, vessel && vessel.isBoat ? Math.abs(vessel.v) * 0.004 : boats.noise * 0.12, plane && plane.kind === 'jet' ? 0.25 + plane.throttle * 0.45 : 0), jetPitch: plane ? plane.throttle : 0.6, skid: car && carInput.handbrake && Math.abs(car.v) > 5,
    horn: car && !car.police && input.down('KeyH', 'btn:horn') && playing, trafficDist, barDist: bar ? Math.hypot(bar.x - player.x, bar.z - player.z) : undefined,
    siren: state === 'play' ? police.sirenDist(player.x, player.z) : 999, heli: state === 'play' ? police.heliDist(player.x, player.z) : 999,
    party: smooth01((env.hour >= 12 ? env.hour - 19 : env.hour + 5) * 0.8) * (env.hour >= 12 || env.hour < 3.5 ? 1 : 0),
  });

  if (bloom) {
    bloom.strength = 0.05 + night * 0.75;
    bloom.threshold = lerp(6, 0.85, night); // HDR values before tone mapping: by day only real highlights glow
  }
  // on phones the shadows are drawn anew every other picture only: the eye does not notice, the battery does
  if (q.low) {
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = (shadowTick = (shadowTick + 1) % 2) === 0 || state !== 'play' || !env.sun.shadow.map;
  }
  cars.draw(camera);
  puddles.off();
  if (env.live && state !== 'pause' && !indoors)
    env.live.update(dt, _here.set(player.x, player.y, player.z), {
      flying: !!plane || !!vessel, sky: env.sky.material.uniforms, slow: pixelRatio < maxPr * 0.8,
      hide: () => [...cars.all, player.h && player.h.root, arsenal.held[arsenal.inv.cur], weather.drops, ride && ride.root],
    });
  if (!indoors && params.get('puddles') !== '0') {
    const f = focusVec();
    if (!plane && !vessel && f.x < BEACH_X + 30) puddles.draw(camera, groundHeight(f.x, f.z, car ? car.y : player.y), [weather.drops]);
  }
  if (grade.enabled) gradeChain().render();
  else if (composer) composer.render();
  else renderer.render(scene, camera);
  input.endFrame();

  // Keep the frame rate up by changing the resolution. Changing it is a small hitch in itself, so it goes
  // down as soon as too many pictures are late, and up again only after a good while without any trouble –
  // and not past what turned out to be too much, until much later.
  if (state === 'play') {
    const want = cap ? 1000 / cap : 16.7; // (milliseconds per picture)
    pace.n++;
    if (raw * 1000 > want * 1.35) pace.late++;
    resT += raw;
    if (resT > 2) {
      const minPr = Math.max(0.5, maxPr * 0.5), late = pace.late / pace.n;
      if (time > pace.retry) pace.top = 9;
      pace.good = late < 0.04 ? pace.good + resT : 0;
      if (late > 0.2 && pixelRatio > minPr) {
        pixelRatio = Math.max(minPr, pixelRatio * 0.88);
        pace.top = pixelRatio;
        pace.retry = time + pace.wait;
        pace.wait = Math.min(600, pace.wait * 2);
        resizeNext = true;
      } else if (pace.good > 8 && pixelRatio < Math.min(maxPr, pace.top)) {
        pixelRatio = Math.min(maxPr, pace.top, pixelRatio * 1.12);
        pace.good = 0;
        resizeNext = true;
      }
      resT = pace.n = pace.late = 0;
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
const CULL = { low: 460, medium: 720, high: 900 };
const MARKS = [
  { x: 296, z: 22, icon: '🍹' },
  { x: 410, z: 0, icon: '🎣' },
];
// the gun shops on the map: the nearest one always (at the edge when it is far away), the others when they are close
const GUN_MARKS = [];
function gunMarks(x, z) {
  let best = null, bd = 1e9;
  for (const m of GUN_MARKS) {
    const d = Math.hypot(m.x - x, m.z - z);
    if (d < bd) {
      bd = d;
      best = m;
    }
  }
  return GUN_MARKS.map((m) => (m === best ? { x: m.x, z: m.z, icon: m.icon } : m));
}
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
    travelStep(dt);
    env.update(dt, focusVec());
    city.update(dt, env.night, time);
    police.update(dt, { player, car, inView, night: env.night, camera });
    physics.update(dt, { cam: camera.position, inView, player: null, playerCar: car });
    cars.update(dt, { focus: focusVec(), player: car ? null : player, playerCar: car, peds: (x, z, r) => people.near(x, z, r), inView, night: env.night, camera });
    people.update(dt, peopleCtx(false));
    planes.update(dt, { hour: env.hour, camPos: camera.position, focus: focusVec(), night: env.night });
    trains.update(dt, { player, onFoot: !car && !plane && !vessel, car, cars, people, night: env.night, hour: env.hour, cam: camera.position });
    boats.update(dt, { player, onFoot: !car && !plane && !vessel, wave, cam: camera.position });
    topple.update(dt, camera.position, inView);
    interiors.update(dt, player, !!car);
    arsenal.update(dt, { player, car, camera, rig, inView, live: false, touch });
    fx.update(dt);
    demolition.update(dt, { camera, rig: null, inView });
  }
}
window.palmera = { get physics() { return physics; }, get puddles() { return puddles; }, get rubies() { return rubies; }, get online() { return online; }, get trains() { return trains; }, get boats() { return boats; }, get vessel() { return vessel; }, get ticket() { return ticket; }, boardTrain, stealTrain, takeBoat, exitVessel, goAway, railway, port, scene, radio, get story() { return story; }, get airforce() { return airforce; }, teleport, startGame, toTitle, get state() { return state; }, get shops() { return shops; }, get homes() { return homes; }, get dealer() { return dealer; }, get bloom() { return bloom; }, get composer() { return composer; }, sim, renderer, camera, input, hurtPlayer, respawn, get deadT() { return deadT; }, set deadT(v) { deadT = v; }, get arsenal() { return arsenal; }, get fx() { return fx; }, get interiors() { return interiors; }, get floors() { return floors; }, go, get travel() { return travel; }, vertical, useVertical, get police() { return police; }, get rig() { return rig; }, get player() { return player; }, get car() { return car; }, get plane() { return plane; }, get planes() { return planes; }, get topple() { return topple; }, get demolition() { return demolition; }, base, highway, speedway, bombHit, enterPlane, exitPlane, env, city, airport, people, get cars() { return cars; }, get weather() { return weather; }, get races() { return races; }, settings, play, enterCar, exitCar };
