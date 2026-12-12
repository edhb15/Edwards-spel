// Starts everything: renderer, school, people, menus and the game loop.
import * as THREE from '../lib/three.min.js';
import { buildWorld, world, updateDoors, levelOfY, roomName, bakeLighting, updateVisibility, tileVisible, showEverything } from './world.js';
import { furnish, buildPropMeshes, props, validateReachability, refreshKnockVisibility } from './props.js';
import { buildNav } from './nav.js';
import { initPhysics, stepPhysics } from './physics.js';
import { initPlayer, player, animatePlayer, updateCamera, setPlayerLook } from './player.js';
import { initStaff, animateStaff, staff, updateStaff, level as staffLevel } from './staff.js';
import { initStudents, updateStudents, animateStudents, cullStudents, students } from './students.js';
import { initInput, input, requestLock, pointerLocked } from './input.js';
import * as ui from './ui.js';
import { initAudio, sfx, setMuted, setMusic, audioState, setChase, setAmbience, resumeAudio } from './audio.js';
import { game, newGame, update, hudInfo, gameHooks, matchHooks, pause, resume, saveScore, staffForMap, debug, START_COINS, addCoins, addScore, view, quitRound, pendingBank } from './game.js';
import { makeCharacter, animate, disposeCharacter, PLAYER_LOOK } from './characters.js';
import { initShop, openShop } from './shop.js';
import { initFun, updateFun, juice } from './fun.js';
import * as P from './progress.js';
import { initFx, updateFx } from './fx.js';
import { topScores, tickPlayTime } from './leaderboard.js';
import { buildOutside, updateOutside, outside } from './yard.js';
import { initMatch, inMatch, matchCamera, startMatch, forfeit, abortMatch, cancelOffer, matchDebug } from './match.js';
import { initBags, animateBags, disguisedLook, bags } from './disguise.js';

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
  // filmic colours: bright lamps and windows roll off softly instead of clipping
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  applyQuality();
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d2026');
  scene.fog = new THREE.Fog('#d6d0c4', 26, 70);
  camera = new THREE.PerspectiveCamera(70, 1, 0.08, 80);
  // reflections and soft fill light from a generated "room" environment
  // (set on each material, so every material can choose how strongly it reflects)
  const pmrem = new THREE.PMREMGenerator(renderer);
  envMap = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x5e564c, 0.9));
  const sun = new THREE.DirectionalLight(0xfff4e8, 1.3);
  sun.position.set(0.35, 1, 0.25);
  scene.add(sun);
  scene.add(sun.target);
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
  buildOutside(scene);
  ui.setLoading(0.5, 'Tänder lamporna …');
  await nextFrame();
  bakeLighting();
  ui.setLoading(0.6, 'Ritar vägar för lärarna …');
  await nextFrame();
  buildNav();
  validateReachability();
  initPhysics();
  ui.setLoading(0.75, 'Väcker lärarna …');
  await nextFrame();
  initPlayer(scene);
  initStaff(scene, gameHooks);
  initStudents(scene, gameHooks);
  initFx(scene);
  initFun({ game, player, scene, addCoins, addScore });
  initMatch(scene, Object.assign({ newMesh: (o) => applyEnvMap(o) }, matchHooks));
  initBags(scene);
  setPlayerLook(scene, P.lookFor());
  // gym clothes on (outfit) or off (null)
  view.dress = (outfit) => {
    setPlayerLook(scene, outfit ? disguisedLook(P.lookFor(), outfit) : P.lookFor());
    applyEnvMap(player.ch.root);
  };
  const projV = new THREE.Vector3();
  view.project = (x, y, z) => {
    projV.set(x, y, z).project(camera);
    if (projV.z > 1) return null;
    return { x: (projV.x * 0.5 + 0.5) * window.innerWidth, y: (-projV.y * 0.5 + 0.5) * window.innerHeight };
  };
  initInput(canvas);
  input.sensitivity = settings.sens;
  input.onPause = onPauseKey;
  input.onMap = () => openMap();
  setupUI();
  ui.setLoading(0.9, 'Värmer upp grafikkortet …');
  await nextFrame();
  // compile shaders for every level once, so the first seconds of play do not stutter
  applyEnvMap(scene);
  showEverything(true);
  for (const g of props.groups) g.mesh.visible = true;
  outside.facade.visible = outside.sky.visible = true;
  renderer.compile(scene, camera);
  ui.setLoading(1, 'Klart!');
  player.ch.root.visible = false;
  menuMode = true;
  showMenu();
  requestAnimationFrame(frame);
  window.__skramma = { game, player, staff, students, props, world, debug, scene, camera, renderer, input, settings, simulate, match: matchDebug, ui, bags };
}

let envMap = null;
function applyEnvMap(root) {
  root.traverse((o) => {
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      if (m.isMeshStandardMaterial && !m.envMap) {
        m.envMap = envMap;
        m.needsUpdate = true;
      }
    }
  });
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
  // one long frame (back from another tab, a menu, loading) says nothing about how fast the game runs
  if (realDt > 0.25) return;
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
    if (!inMatch()) camera.fov = w < h ? 82 : 68; // in a match the match camera decides
    camera.updateProjectionMatrix();
  }
}

// ------------------------------------------------------------------------- menus
function showMenu(justBanked) {
  const prog = P.progress();
  const st = prog.stats;
  const bits = [];
  document.getElementById('menu-bank').textContent = P.bank().toLocaleString('sv-SE').replace(/\s/g, ' ');
  if (justBanked) bits.push(`🐷 <b>+${justBanked.toLocaleString('sv-SE')}</b> till spargrisen`);
  if (st.bestScore !== null) bits.push(`Ditt bästa: <b>${st.bestScore.toLocaleString('sv-SE')}</b> poäng`);
  bits.push(`🖍️ ${P.crayonsFound()}/${P.CRAYON_COUNT}`);
  bits.push(`🏅 ${Object.keys(prog.achievements).length}/${P.ACHIEVEMENTS.length}`);
  ui.setMenuInfo(bits.join(' · '));
  ui.showScreen('menu');
}

function startGame() {
  const banked = quitRound(); // "start over" from the pause menu: keep what you earned
  setPlayerLook(scene, P.lookFor());
  applyEnvMap(player.ch.root);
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
  if (banked) ui.toast(`🐷 <b>+${banked}</b> från förra rundan till spargrisen`, 'good', 3500);
  const pk = P.currentPerson();
  if (pk.perk) ui.toast(`${pk.name}s specialförmåga: <b>${pk.perk.text}</b>`, 'info', 4200);
}

function toMenu() {
  abortMatch();
  const banked = quitRound();
  game.state = 'menu';
  input.enabled = false;
  setChase(0);
  setAmbience(false);
  ui.showHUD(false);
  ui.showCaught(false);
  ui.setVignette('');
  menuMode = true;
  player.ch.root.visible = false;
  showMenu(banked);
}

function showPause() {
  document.getElementById('btn-forfeit').hidden = !inMatch();
  const n = pendingBank();
  ui.setPausePiggy(n ? `🐷 Slutar du nu får du <b>+${n.toLocaleString('sv-SE')}</b> i spargrisen – vinner du blir det dubbelt.` : '');
  ui.showScreen('pause');
}

function onPauseKey() {
  const scr = ui.currentScreen();
  if (game.state === 'playing' || game.state === 'caught') {
    if (pause()) showPause();
  } else if (game.state === 'paused' && scr === 'pause') {
    doResume();
  } else if (game.state === 'paused' && scr === 'challenge') {
    cancelOffer();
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
    unlocks: () => {
      ui.renderUnlocks(P);
      ui.showScreen('unlocks', true);
    },
    shop: () => {
      ui.showScreen('shop', true);
      openShop();
    },
    closemap: () => ui.back(),
    backTo: (prev) => {
      if (prev === 'none' && game.state === 'paused') doResume();
      if (prev === 'menu') showMenu();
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
    // the challenge screen (a match against the students)
    matchgo: () => {
      ui.hideScreens();
      ui.showHUD(true);
      resumeAudio();
      resume();
      if (!startMatch()) ui.toast('Eleverna hann springa iväg – försök igen!', 'info');
    },
    matchno: () => {
      cancelOffer();
      doResume();
    },
    forfeit: () => {
      doResume();
      forfeit();
    },
  });
  initShop({
    thumb: shopThumb,
    showcase: shopShowcase,
    changed: () => {
      // new person or clothes: dress the player right away
      setPlayerLook(scene, P.lookFor());
      applyEnvMap(player.ch.root);
      thumbJobs.length = 0;
    },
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
    if (pause()) showPause();
  });
  tap($('minimap'), openMap);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (game.state === 'playing' || game.state === 'caught')) {
      if (pause()) showPause();
    }
  });
  // losing the mouse lock (Esc in the browser) pauses the game
  document.addEventListener('pointerlockchange', () => {
    if (!pointerLocked() && game.state === 'playing' && !input.touchMode && ui.currentScreen() === 'none') {
      if (pause()) showPause();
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
let visT = 0;
let wasMatch = false;
let lastVisL = -1;
let lastVisX = 0;
let lastVisZ = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const realDt = Math.max(0, (t - last) / 1000);
  last = t;
  // a short slow motion after a good scare (the money/score clock still uses real time)
  let timeScale = 1;
  if (juice.slow > 0) {
    juice.slow -= realDt;
    timeScale = 0.35;
  }
  const dt = Math.min(0.05, realDt) * timeScale;
  frameNo++;
  let viewL;
  if (menuMode) {
    viewL = menuCamera(dt);
    updateStaff(dt, offPlayer, performance.now(), true);
    updateStudents(dt, offPlayer, performance.now(), true);
    animateStaff(dt, camera);
    animateStudents(dt, camera);
    updateFun(dt, false);
  } else {
    const running = game.state === 'playing' || game.state === 'caught';
    if (running) {
      update(dt, realDt, scene);
      stepPhysics(dt, player);
      tickPlayTime(realDt);
    }
    if (running || game.state === 'won' || game.state === 'lost') {
      animatePlayer(dt);
      animateStaff(dt, camera);
      animateStudents(dt, camera);
      updateFx(dt);
    }
    if (!running) updateFun(dt, false);
    if (game.state !== 'paused') {
      if (inMatch()) matchCamera(camera, dt);
      else updateCamera(camera, dt);
      if (juice.shake > 0) {
        camera.position.x += (Math.random() - 0.5) * juice.shake * 0.35;
        camera.position.y += (Math.random() - 0.5) * juice.shake * 0.35;
      }
    }
    viewL = levelOfY(player.y + 0.4);
    if (running) {
      ui.updateHUD(game);
      if (frameNo % 6 === 0) {
        ui.setWhere(viewL, player.hidden ? player.hidden.name : roomName(viewL, player.x, player.z));
        const info = hudInfo();
        ui.setChasers(info.chasers);
        setChase(inMatch() ? 0 : info.chase);
        ui.setVignette(player.hidden ? 'hidden-view' : info.chase >= 1 && !inMatch() ? 'chase' : '');
        if (!inMatch()) ui.setActionLabel(player.hidden ? 'Ut!' : 'BU!');
      }
      if (frameNo % 3 === 0) ui.drawMinimap(viewL, player, staffForMap());
    }
  }
  // doors open for everyone walking by
  actors.length = 0;
  if (!menuMode) actors.push(player);
  for (const s of staff) actors.push(s);
  for (const s of students) actors.push(s);
  updateDoors(dt, actors, (d, open, dx, dz) => {
    if (menuMode) return;
    const dist = Math.hypot(dx - player.x, dz - player.z) + Math.abs(d.L * 3.6 - player.y) * 5;
    if (dist < 14) sfx.door(open, 1 - dist / 14);
  });
  // a match started or ended: look again at what can be seen, and give the camera back its view
  const matchOn = inMatch();
  if (matchOn !== wasMatch) {
    wasMatch = matchOn;
    visT = 0;
    if (!matchOn) resize();
  }
  // draw only what can be seen: tiles in view on this floor (other floors only near stairs)
  visT -= dt;
  const ex = menuMode ? camera.position.x : player.x;
  const ez = menuMode ? camera.position.z : player.z;
  if (visT <= 0 || viewL !== lastVisL || Math.hypot(ex - lastVisX, ez - lastVisZ) > 0.75) {
    visT = 0.15;
    lastVisL = viewL;
    lastVisX = ex;
    lastVisZ = ez;
    updateVisibility(viewL, [{ x: camera.position.x, z: camera.position.z }, { x: ex, z: ez }], { x: ex, z: ez });
    refreshKnockVisibility(tileVisible);
  }
  for (const s of staff) {
    const v = tileVisible(staffLevel(s), s.x, s.z);
    s.ch.root.visible = v;
    if (!v) {
      s.bubble.visible = false;
      s.icon.visible = false;
    }
  }
  cullStudents(tileVisible, camera);
  animateBags();
  updateOutside(camera, scene, world.yardVisible);
  renderShopPictures(realDt);
  renderer.render(scene, camera);
  adaptQuality(realDt);
}

// ------------------------------------------------------------------------- shop pictures
// People and clothes in the shop are drawn by the game's own renderer (same reflections and
// tone mapping) into a corner of the screen and copied to the shop's canvases – right before
// the normal picture is drawn over that corner again, so it is never seen there.
const shopScene = new THREE.Scene();
shopScene.background = new THREE.Color('#2c2452');
shopScene.add(new THREE.HemisphereLight(0xfff4ea, 0x3c3a5a, 1.7));
const shopKey = new THREE.DirectionalLight(0xffffff, 2.0);
shopKey.position.set(-1.4, 2.4, -2.8);
shopScene.add(shopKey);
const shopRim = new THREE.DirectionalLight(0xbfd8ff, 1.1);
shopRim.position.set(2, 1.5, 2.5);
shopScene.add(shopRim);
const shopCam = new THREE.PerspectiveCamera(24, 0.8, 0.1, 40);
const thumbCache = new Map(); // key -> canvas with the finished picture
const thumbJobs = [];
let showcase = null; // { canvas, key, look, ch, t }
const sizeTmp = new THREE.Vector2();

function copyCanvas(from, to) {
  const g = to.getContext('2d');
  g.clearRect(0, 0, to.width, to.height);
  g.drawImage(from, 0, 0, to.width, to.height);
}
function shopThumb(canvas, look, key) {
  const c = thumbCache.get(key);
  if (c) {
    copyCanvas(c, canvas);
    return;
  }
  for (let i = thumbJobs.length - 1; i >= 0; i--) if (thumbJobs[i].canvas === canvas) thumbJobs.splice(i, 1);
  thumbJobs.push({ canvas, look, key });
}
function shopShowcase(canvas, look, key) {
  if (showcase && showcase.key === key && showcase.canvas === canvas) return;
  const t = showcase ? showcase.t : 0;
  if (showcase && showcase.ch) disposeCharacter(showcase.ch);
  showcase = { canvas, key, look, ch: null, t };
}
function shopCharacter(look) {
  const ch = makeCharacter(Object.assign({}, PLAYER_LOOK, look));
  applyEnvMap(ch.root);
  animate(ch, 0.016, { speed: 0, pose: 'idle', t: 1 });
  return ch;
}
function drawShopCharacter(ch, canvas, yaw) {
  const w = canvas.width;
  const h = canvas.height;
  const gl = renderer.domElement;
  if (w < 2 || h < 2) return false;
  // the game may be drawing at a lower resolution right now: then draw smaller and scale up
  const fit = Math.min(1, gl.width / w, gl.height / h);
  const rw = Math.floor(w * fit);
  const rh = Math.floor(h * fit);
  const pr = renderer.getPixelRatio();
  ch.root.rotation.y = yaw;
  ch.root.updateMatrixWorld(true);
  shopScene.add(ch.root);
  // frame the whole person (hats included), a bit from the side
  const top = ch.H + 0.16;
  const midY = top * 0.5;
  shopCam.aspect = w / h;
  const halfV = Math.tan((shopCam.fov / 2) * (Math.PI / 180));
  const need = Math.max((top * 0.53) / halfV, 0.5 / (halfV * shopCam.aspect));
  shopCam.position.set(Math.sin(0.38) * need, midY + 0.12, -Math.cos(0.38) * need);
  shopCam.lookAt(0, midY, 0);
  shopCam.updateProjectionMatrix();
  renderer.setScissorTest(true);
  renderer.setViewport(0, 0, rw / pr, rh / pr);
  renderer.setScissor(0, 0, rw / pr, rh / pr);
  renderer.render(shopScene, shopCam);
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);
  g.drawImage(gl, 0, gl.height - rh, rw, rh, 0, 0, w, h);
  shopScene.remove(ch.root);
  return true;
}
function renderShopPictures(dt) {
  if (ui.currentScreen() !== 'shop') return;
  let drew = false;
  if (showcase && showcase.canvas.isConnected) {
    if (!showcase.ch) showcase.ch = shopCharacter(showcase.look);
    showcase.t += dt;
    animate(showcase.ch, dt, { speed: 0, pose: 'idle', t: showcase.t });
    drawShopCharacter(showcase.ch, showcase.canvas, Math.sin(showcase.t * 0.5) * 1.15);
    drew = true;
  }
  for (let n = 0; n < 4 && thumbJobs.length; n++) {
    const j = thumbJobs.shift();
    if (!j.canvas.isConnected) continue;
    const ch = shopCharacter(j.look);
    if (drawShopCharacter(ch, j.canvas, 0)) {
      const c = document.createElement('canvas');
      c.width = j.canvas.width;
      c.height = j.canvas.height;
      c.getContext('2d').drawImage(j.canvas, 0, 0);
      thumbCache.set(j.key, c);
    }
    disposeCharacter(ch);
    drew = true;
  }
  if (drew) {
    renderer.setScissorTest(false);
    renderer.getSize(sizeTmp);
    renderer.setViewport(0, 0, sizeTmp.x, sizeTmp.y);
  }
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
