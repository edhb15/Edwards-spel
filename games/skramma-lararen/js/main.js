// Starts everything: renderer, school, people, menus and the game loop.
import * as THREE from '../lib/three.min.js';
import { buildWorld, world, setVisibleLevels, updateDoors, levelOfY, roomName } from './world.js';
import { furnish, buildPropMeshes, props, validateReachability } from './props.js';
import { buildNav } from './nav.js';
import { initPhysics, stepPhysics } from './physics.js';
import { initPlayer, player, animatePlayer, updateCamera } from './player.js';
import { initStaff, animateStaff, setVisibleByLevel, staff, updateStaff } from './staff.js';
import { initInput, input, requestLock, pointerLocked } from './input.js';
import * as ui from './ui.js';
import { initAudio, sfx, setMuted, setMusic, audioState, setChase, setAmbience, resumeAudio } from './audio.js';
import { game, newGame, update, hudInfo, gameHooks, pause, resume, saveScore, staffForMap, debug, START_COINS } from './game.js';
import { initFx, updateFx } from './fx.js';
import { topScores } from './leaderboard.js';

const canvas = document.getElementById('game');
const isMobile = matchMedia('(pointer: coarse)').matches || /iPhone|iPad|Android/i.test(navigator.userAgent);
let renderer;
let scene;
let camera;
const settings = loadSettings();

function loadSettings() {
  const def = { sound: true, music: true, voices: true, sens: 1, quality: 'auto' };
  try {
    return Object.assign(def, JSON.parse(localStorage.getItem('skramma-lararen:settings')) || {});
  } catch (e) {
    return def;
  }
}
function saveSettings() {
  try {
    localStorage.setItem('skramma-lararen:settings', JSON.stringify(settings));
  } catch (e) {}
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

async function boot() {
  ui.setLoading(0.05, 'Startar grafiken …');
  await nextFrame();
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance', stencil: false });
  } catch (e) {
    ui.setLoading(0, 'Din webbläsare kan tyvärr inte visa 3D-grafik (WebGL). Prova Safari, Chrome, Edge eller Firefox.');
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  applyQuality();
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#bfe3ff');
  scene.fog = new THREE.Fog('#e8e2d4', 30, 75);
  camera = new THREE.PerspectiveCamera(70, 1, 0.08, 90);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8f8270, 2.1));
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.1);
  sun.position.set(0.5, 1, 0.3);
  scene.add(sun);
  scene.add(sun.target);
  scene.add(new THREE.AmbientLight(0xffffff, 0.45));
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  ui.setLoading(0.15, 'Bygger skolan efter ritningarna …');
  await nextFrame();
  buildWorld(scene);
  ui.setLoading(0.4, 'Ställer in bänkar, stolar och krukväxter …');
  await nextFrame();
  furnish();
  buildPropMeshes();
  ui.setLoading(0.6, 'Ritar vägar för lärarna …');
  await nextFrame();
  buildNav();
  validateReachability();
  initPhysics();
  ui.setLoading(0.75, 'Väcker lärarna …');
  await nextFrame();
  initPlayer(scene);
  initStaff(scene, gameHooks);
  initFx(scene);
  initInput(canvas);
  input.sensitivity = settings.sens;
  input.onPause = onPauseKey;
  input.onMap = () => openMap();
  setupUI();
  ui.setLoading(0.9, 'Värmer upp grafikkortet …');
  await nextFrame();
  // compile shaders for every level once, so the first seconds of play do not stutter
  for (const lv of world.levels) lv.group.visible = true;
  renderer.compile(scene, camera);
  ui.setLoading(1, 'Klart!');
  player.ch.root.visible = false;
  menuMode = true;
  ui.showScreen('menu');
  requestAnimationFrame(frame);
  window.__skramma = { game, player, staff, props, world, debug, scene, camera, renderer, input, settings, simulate };
}

// ------------------------------------------------------------------------- quality
let pixelRatio = 1;
function maxRatio() {
  const dpr = window.devicePixelRatio || 1;
  if (settings.quality === 'low') return Math.min(dpr, isMobile ? 1 : 1);
  if (settings.quality === 'high') return Math.min(dpr, 2);
  return Math.min(dpr, isMobile ? 1.6 : 2);
}
function applyQuality() {
  pixelRatio = settings.quality === 'low' ? Math.min(window.devicePixelRatio || 1, 0.85) : maxRatio();
  renderer.setPixelRatio(pixelRatio);
  if (camera) resize();
}
let perfT = 0;
let perfFrames = 0;
let perfSum = 0;
function adaptQuality(realDt) {
  if (settings.quality !== 'auto') return;
  perfT += realDt;
  perfFrames++;
  perfSum += realDt;
  if (perfT < 2) return;
  const avg = perfSum / perfFrames;
  perfT = perfFrames = perfSum = 0;
  const minR = isMobile ? 0.7 : 0.9;
  if (avg > 1 / 40 && pixelRatio > minR) {
    pixelRatio = Math.max(minR, pixelRatio - 0.2);
    renderer.setPixelRatio(pixelRatio);
    resize();
  } else if (avg < 1 / 57 && pixelRatio < maxRatio()) {
    pixelRatio = Math.min(maxRatio(), pixelRatio + 0.1);
    renderer.setPixelRatio(pixelRatio);
    resize();
  }
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  if (camera) {
    camera.aspect = w / h;
    camera.fov = w < h ? 82 : 68;
    camera.updateProjectionMatrix();
  }
}

// ------------------------------------------------------------------------- menus
function startGame() {
  initAudio();
  setMuted(!settings.sound);
  setMusic(settings.music);
  audioState.voices = settings.voices;
  setAmbience(true);
  newGame();
  menuMode = false;
  ui.hideScreens();
  ui.showHUD(true);
  ui.setVignette('');
  requestLock();
  ui.toast('Skräm lärarna och nå <b>5 ★</b>! Välter du något vet alla var du är …', 'info', 4200);
  if (input.touchMode) ui.toast('Vänster tumme: gå · höger: titta · <b>BU!</b> skrämmer', 'info', 5000);
}

function toMenu() {
  if (game.state === 'playing' || game.state === 'caught' || game.state === 'paused') game.state = 'menu';
  game.state = 'menu';
  input.enabled = false;
  setChase(0);
  setAmbience(false);
  ui.showHUD(false);
  ui.showCaught(false);
  ui.setVignette('');
  menuMode = true;
  player.ch.root.visible = false;
  ui.showScreen('menu');
}

function onPauseKey() {
  const scr = ui.currentScreen();
  if (game.state === 'playing' || game.state === 'caught') {
    if (pause()) ui.showScreen('pause');
  } else if (game.state === 'paused' && scr === 'pause') {
    doResume();
  } else if (scr === 'map' || scr === 'howto' || scr === 'board') {
    ui.back();
  }
}

function doResume() {
  ui.hideScreens();
  ui.showHUD(true);
  resumeAudio();
  resume();
}

function openMap() {
  const playing = game.state === 'playing' || game.state === 'caught';
  if (playing) pause();
  const L = playing || game.state === 'paused' ? levelOfY(player.y + 0.2) : 2;
  ui.openBigMap(L, playing || game.state === 'paused' ? player : null, playing || game.state === 'paused' ? staffForMap() : []);
  ui.showScreen('map', true);
}

function setupUI() {
  ui.initUI({
    click: () => sfx.click(),
    play: startGame,
    restart: startGame,
    menu: toMenu,
    resume: doResume,
    howto: () => ui.showScreen('howto', true),
    board: async () => {
      ui.showScreen('board', true);
      ui.boardNote('Laddar …');
      const d = await topScores(15);
      ui.renderBoard('board-list', d);
      ui.boardNote(d.online ? 'Bästa resultaten från alla som spelat.' : 'Resultat sparade på den här enheten.');
    },
    bigmap: openMap,
    closemap: () => ui.back(),
    backTo: (prev) => {
      if (prev === 'none' && game.state === 'paused') doResume();
    },
    sound: () => {
      settings.sound = !settings.sound;
      saveSettings();
      initAudio();
      setMuted(!settings.sound);
      ui.setSoundLabel(settings.sound);
      document.getElementById('set-sound').checked = settings.sound;
    },
    save: (name) => saveScore(name),
  });
  document.getElementById('howto-start').textContent = START_COINS.toLocaleString('sv-SE').replace(/ /g, ' ');
  ui.setSoundLabel(settings.sound);
  const $ = (id) => document.getElementById(id);
  $('set-sound').checked = settings.sound;
  $('set-music').checked = settings.music;
  $('set-voices').checked = settings.voices;
  $('set-sens').value = settings.sens;
  $('set-quality').value = settings.quality;
  $('set-sound').addEventListener('change', (e) => {
    settings.sound = e.target.checked;
    setMuted(!settings.sound);
    ui.setSoundLabel(settings.sound);
    saveSettings();
  });
  $('set-music').addEventListener('change', (e) => {
    settings.music = e.target.checked;
    setMusic(settings.music);
    saveSettings();
  });
  $('set-voices').addEventListener('change', (e) => {
    settings.voices = e.target.checked;
    audioState.voices = settings.voices;
    saveSettings();
  });
  $('set-sens').addEventListener('input', (e) => {
    settings.sens = parseFloat(e.target.value);
    input.sensitivity = settings.sens;
    saveSettings();
  });
  $('set-quality').addEventListener('change', (e) => {
    settings.quality = e.target.value;
    saveSettings();
    applyQuality();
  });
  // HUD buttons work with both taps and clicks
  const tap = (el, fn) => {
    el.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      fn();
    }, { passive: false });
    el.addEventListener('click', fn);
  };
  tap($('btn-pause'), () => {
    if (pause()) ui.showScreen('pause');
  });
  tap($('minimap'), openMap);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (game.state === 'playing' || game.state === 'caught')) {
      if (pause()) ui.showScreen('pause');
    }
  });
  // losing the mouse lock (Esc in the browser) pauses the game
  document.addEventListener('pointerlockchange', () => {
    if (!pointerLocked() && game.state === 'playing' && !input.touchMode && ui.currentScreen() === 'none') {
      if (pause()) ui.showScreen('pause');
    }
  });
}

// ------------------------------------------------------------------------- loop
let last = performance.now();
let menuMode = true;
let menuT = 0;
let frameNo = 0;
const menuPath = [
  [14, 2, 20, 30, 2, 20],
  [30, 2, 20, 50, 2, 16],
  [50, 2, 16, 40, 3, 15],
  [40, 3, 15, 20, 3, 18],
  [20, 3, 18, 14, 2, 20],
];
const lookTmp = new THREE.Vector3();
const offPlayer = { x: -100, y: -100, z: -100, vx: 0, vy: 0, vz: 0, hidden: { L: 9 }, sneaking: true, speed: 0 };

function menuCamera(dt) {
  menuT += dt * 0.06;
  const seg = Math.floor(menuT) % menuPath.length;
  const f = menuT - Math.floor(menuT);
  const [x0, l0, z0, x1, l1, z1] = menuPath[seg];
  const s = f * f * (3 - 2 * f);
  const x = x0 + (x1 - x0) * s;
  const z = z0 + (z1 - z0) * s;
  const L = s < 0.5 ? l0 : l1;
  camera.position.set(x, L * 3.6 + 2.3 + Math.sin(menuT * 3) * 0.2, z);
  lookTmp.set(x + (x1 - x0) * 0.2 + Math.sin(menuT * 2) * 4, L * 3.6 + 1.3, z + 6 * Math.cos(menuT * 1.3));
  camera.lookAt(lookTmp);
  return L;
}

const actors = [];
function frame(t) {
  requestAnimationFrame(frame);
  const realDt = Math.max(0, (t - last) / 1000);
  last = t;
  const dt = Math.min(0.05, realDt);
  frameNo++;
  let viewL;
  if (menuMode) {
    viewL = menuCamera(dt);
    updateStaff(dt, offPlayer, performance.now(), true);
    animateStaff(dt, camera);
  } else {
    const running = game.state === 'playing' || game.state === 'caught';
    if (running) {
      update(dt, realDt, scene);
      stepPhysics(dt, player);
    }
    if (running || game.state === 'won' || game.state === 'lost') {
      animatePlayer(dt);
      animateStaff(dt, camera);
      updateFx(dt);
    }
    if (game.state !== 'paused') updateCamera(camera, dt);
    viewL = levelOfY(player.y + 0.4);
    if (running) {
      ui.updateHUD(game);
      if (frameNo % 6 === 0) {
        ui.setWhere(viewL, player.hidden ? player.hidden.name : roomName(viewL, player.x, player.z));
        const info = hudInfo();
        ui.setChasers(info.chasers);
        setChase(info.chase);
        ui.setVignette(player.hidden ? 'hidden-view' : info.chase >= 1 ? 'chase' : '');
        ui.setActionLabel(player.hidden ? 'Ut!' : 'BU!');
      }
      if (frameNo % 3 === 0) ui.drawMinimap(viewL, player, staffForMap());
    }
  }
  // doors open for everyone walking by
  actors.length = 0;
  if (!menuMode) actors.push(player);
  for (const s of staff) actors.push(s);
  updateDoors(dt, actors, (d, open, dx, dz) => {
    if (menuMode) return;
    const dist = Math.hypot(dx - player.x, dz - player.z) + Math.abs(d.L * 3.6 - player.y) * 5;
    if (dist < 14) sfx.door(open, 1 - dist / 14);
  });
  setVisibleLevels(viewL);
  setVisibleByLevel(viewL);
  renderer.render(scene, camera);
  adaptQuality(realDt);
}

// Testing aid: run the game logic for a number of seconds without drawing anything.
function simulate(seconds, dt) {
  dt = dt || 1 / 30;
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    if (game.state !== 'playing' && game.state !== 'caught') break;
    update(dt, dt, scene);
    stepPhysics(dt, player);
    animatePlayer(dt);
    animateStaff(dt, camera);
  }
  return game.state;
}

boot().catch((e) => {
  console.error(e);
  ui.setLoading(0, 'Något gick fel när spelet startade: ' + e.message);
});
