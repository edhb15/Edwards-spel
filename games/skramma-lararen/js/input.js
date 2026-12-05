// Keyboard + mouse on computers, joystick + buttons on phones. Switches automatically.
export const input = {
  moveX: 0,
  moveY: 0,
  sneakHeld: false,
  sneakToggle: false,
  lookDX: 0,
  lookDY: 0,
  jump: false,
  action: false,
  actionHeld: false, // E / mouse button / BU! still held down (charging a shot in the matches)
  touchMode: false,
  sensitivity: 1,
  enabled: false,
  onPause: null,
  onMap: null,
  onModeChange: null,
};

const keys = new Set();
let canvas = null;
let mouseHeld = false;
let lastTouchAt = 0;

function setTouchMode(on) {
  if (input.touchMode === on) return;
  input.touchMode = on;
  document.body.classList.toggle('touch', on);
  if (input.onModeChange) input.onModeChange(on);
}

function updateKeys() {
  let x = 0;
  let y = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (!joy.active) {
    input.moveX = x;
    input.moveY = y;
  }
  input.sneakHeld = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyC');
}

export function pointerLocked() {
  return document.pointerLockElement === canvas;
}

export function requestLock() {
  if (input.touchMode || !canvas || !canvas.requestPointerLock) return;
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch (e) {}
}

export function releaseLock() {
  if (document.pointerLockElement) document.exitPointerLock();
}

// ------------------------------------------------------------------ touch
const joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
let lookTouch = null;
let joyBase;
let joyKnob;

function joyRadius() {
  return Math.max(46, Math.min(70, Math.min(window.innerWidth, window.innerHeight) * 0.13));
}

function onTouchStart(e) {
  lastTouchAt = performance.now();
  setTouchMode(true);
  if (!input.enabled) return;
  for (const t of e.changedTouches) {
    const target = t.target;
    if (target.closest && target.closest('.tbtn')) continue;
    if (t.clientX < window.innerWidth * 0.42 && !joy.active) {
      joy.active = true;
      joy.id = t.identifier;
      joy.ox = t.clientX;
      joy.oy = t.clientY;
      joy.x = 0;
      joy.y = 0;
      joyBase.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
      joyKnob.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
      joyBase.classList.add('on');
      joyKnob.classList.add('on');
    } else if (!lookTouch) {
      lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
    }
  }
  if (e.cancelable) e.preventDefault();
}

function onTouchMove(e) {
  lastTouchAt = performance.now();
  if (!input.enabled) return;
  for (const t of e.changedTouches) {
    if (joy.active && t.identifier === joy.id) {
      const R = joyRadius();
      let dx = t.clientX - joy.ox;
      let dy = t.clientY - joy.oy;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        // drag the base along so the stick never gets "stuck"
        joy.ox += (dx / d) * (d - R);
        joy.oy += (dy / d) * (d - R);
        dx = t.clientX - joy.ox;
        dy = t.clientY - joy.oy;
        joyBase.style.transform = `translate(${joy.ox}px, ${joy.oy}px)`;
      }
      joy.x = dx / R;
      joy.y = -dy / R;
      const m = Math.hypot(joy.x, joy.y);
      const dead = 0.12;
      const k = m < dead ? 0 : (m - dead) / (1 - dead) / m;
      input.moveX = joy.x * k;
      input.moveY = joy.y * k;
      joyKnob.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
    } else if (lookTouch && t.identifier === lookTouch.id) {
      const s = 0.0062 * input.sensitivity;
      input.lookDX += (t.clientX - lookTouch.x) * s;
      input.lookDY += (t.clientY - lookTouch.y) * s;
      lookTouch.x = t.clientX;
      lookTouch.y = t.clientY;
    }
  }
  if (e.cancelable) e.preventDefault();
}

function onTouchEnd(e) {
  lastTouchAt = performance.now();
  for (const t of e.changedTouches) {
    if (joy.active && t.identifier === joy.id) {
      joy.active = false;
      input.moveX = 0;
      input.moveY = 0;
      joyBase.classList.remove('on');
      joyKnob.classList.remove('on');
    } else if (lookTouch && t.identifier === lookTouch.id) {
      lookTouch = null;
    }
  }
}

function bindButton(el, down, up) {
  if (!el) return;
  el.addEventListener(
    'touchstart',
    (e) => {
      lastTouchAt = performance.now();
      setTouchMode(true);
      el.classList.add('down');
      down();
      e.preventDefault();
      e.stopPropagation();
    },
    { passive: false },
  );
  el.addEventListener('touchend', (e) => {
    el.classList.remove('down');
    if (up) up();
    e.preventDefault();
  });
  el.addEventListener('touchcancel', () => {
    el.classList.remove('down');
    if (up) up();
  });
  // also clickable with a mouse
  el.addEventListener('mousedown', (e) => {
    if (performance.now() - lastTouchAt < 800) return;
    down();
    e.preventDefault();
  });
  el.addEventListener('mouseup', () => {
    if (up) up();
  });
}

export function initInput(cv) {
  canvas = cv;
  joyBase = document.getElementById('joy-base');
  joyKnob = document.getElementById('joy-knob');
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    setTouchMode(false);
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (input.onPause) input.onPause();
      return;
    }
    if (!input.enabled) return;
    if (e.repeat) {
      e.preventDefault();
      return;
    }
    keys.add(e.code);
    if (e.code === 'Space') input.jump = true;
    if (e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'Enter') {
      input.action = true;
      input.actionHeld = true;
    }
    if (e.code === 'KeyM' && input.onMap) input.onMap();
    updateKeys();
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (!keys.has('KeyE') && !keys.has('KeyF') && !keys.has('Enter') && !mouseHeld) input.actionHeld = false;
    updateKeys();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    mouseHeld = false;
    input.actionHeld = false;
    updateKeys();
  });
  // mouse look
  let dragging = false;
  let lx = 0;
  let ly = 0;
  document.addEventListener('mousemove', (e) => {
    if (performance.now() - lastTouchAt < 1000) return;
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 0) setTouchMode(false);
    if (!input.enabled) return;
    const s = 0.0024 * input.sensitivity;
    if (pointerLocked()) {
      input.lookDX += e.movementX * s;
      input.lookDY += e.movementY * s;
    } else if (dragging) {
      input.lookDX += (e.clientX - lx) * s;
      input.lookDY += (e.clientY - ly) * s;
      lx = e.clientX;
      ly = e.clientY;
    }
  });
  cv.addEventListener('mousedown', (e) => {
    if (performance.now() - lastTouchAt < 1000) return;
    if (!input.enabled) return;
    if (!pointerLocked()) {
      requestLock();
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
    } else if (e.button === 0) {
      input.action = true;
      input.actionHeld = true;
      mouseHeld = true;
    }
  });
  window.addEventListener('mouseup', () => {
    dragging = false;
    if (mouseHeld) {
      mouseHeld = false;
      if (!keys.has('KeyE') && !keys.has('KeyF') && !keys.has('Enter')) input.actionHeld = false;
    }
  });
  // touch
  const opts = { passive: false };
  document.addEventListener('touchstart', onTouchStart, opts);
  document.addEventListener('touchmove', onTouchMove, opts);
  document.addEventListener('touchend', onTouchEnd, opts);
  document.addEventListener('touchcancel', onTouchEnd, opts);
  // no pinch zoom / double tap zoom in Safari
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  bindButton(
    document.getElementById('btn-action'),
    () => {
      input.action = true;
      input.actionHeld = true;
    },
    () => (input.actionHeld = false),
  );
  bindButton(document.getElementById('btn-jump'), () => (input.jump = true));
  bindButton(document.getElementById('btn-sneak'), () => {
    input.sneakToggle = !input.sneakToggle;
    document.getElementById('btn-sneak').classList.toggle('active', input.sneakToggle);
  });
  if ('ontouchstart' in window && matchMedia('(pointer: coarse)').matches) setTouchMode(true);
}

export function resetInput() {
  keys.clear();
  input.moveX = input.moveY = 0;
  input.lookDX = input.lookDY = 0;
  input.jump = input.action = false;
  input.actionHeld = false;
  mouseHeld = false;
  joy.active = false;
  lookTouch = null;
  if (joyBase) {
    joyBase.classList.remove('on');
    joyKnob.classList.remove('on');
  }
}

// Read and clear the one-shot buttons.
export function consume() {
  const out = { jump: input.jump, action: input.action, dx: input.lookDX, dy: input.lookDY };
  input.jump = false;
  input.action = false;
  input.lookDX = 0;
  input.lookDY = 0;
  return out;
}
