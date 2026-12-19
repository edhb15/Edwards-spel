// Keyboard, mouse (pointer lock or drag; buttons count as keys 'Mouse0' and 'Mouse2') and touch
// (virtual joystick, look area, buttons).
export class Input {
  constructor(canvas, touchRoot) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.wheel = 0;
    this.joy = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
    this.noJoy = false; // (in a car the buttons steer: see setJoy)
    this.lookTouch = null;
    this.held = new Set();
    this.locked = false;
    this.dragging = false;
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.enabled = false;
    this.lastLook = 0;

    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => {
      this.keys.clear();
      this.held.clear();
    });

    // mouse
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.touch || this.menu) return; // (a menu is open: the mouse is for clicking in it)
      // mouse buttons shoot and aim (not the click that grabs the mouse)
      if (this.locked || this.noLock) {
        const k = 'Mouse' + e.button;
        if (!this.keys.has(k)) this.pressed.add(k);
        this.keys.add(k);
      }
      if (!this.locked && canvas.requestPointerLock) {
        try {
          const p = canvas.requestPointerLock();
          if (p && p.catch) p.catch(() => (this.noLock = true));
        } catch (err) {
          this.noLock = true; // not allowed here: fall back to dragging
        }
      } else if (!canvas.requestPointerLock) this.noLock = true;
      this.dragging = true;
      e.preventDefault();
    });
    addEventListener('mouseup', (e) => {
      this.dragging = false;
      this.keys.delete('Mouse' + e.button);
    });
    addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked || this.dragging) {
        this.lookX += e.movementX || 0;
        this.lookY += e.movementY || 0;
        this.lastLook = performance.now();
      }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) for (const k of ['Mouse0', 'Mouse1', 'Mouse2']) this.keys.delete(k);
      if (!this.locked && this.onUnlock) this.onUnlock();
    });
    canvas.addEventListener('wheel', (e) => {
      this.wheel += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // touch: left half moves, right half looks
    const area = touchRoot || canvas;
    area.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        if (t.target.closest && t.target.closest('[data-btn]')) continue;
        if (t.clientX < innerWidth * 0.45 && this.joy.id === null && !this.noJoy) {
          this.joy.id = t.identifier;
          this.joy.ox = t.clientX;
          this.joy.oy = t.clientY;
          this.joy.x = this.joy.y = 0;
          if (this.onJoy) this.onJoy(true, t.clientX, t.clientY, 0, 0);
        } else if (this.lookTouch === null) {
          this.lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
        }
      }
      e.preventDefault();
    }, { passive: false });
    area.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) {
          const R = 55;
          let dx = (t.clientX - this.joy.ox) / R, dy = (t.clientY - this.joy.oy) / R;
          const l = Math.hypot(dx, dy);
          if (l > 1) {
            dx /= l;
            dy /= l;
          }
          this.joy.x = dx;
          this.joy.y = dy;
          if (this.onJoy) this.onJoy(true, this.joy.ox, this.joy.oy, dx, dy);
        } else if (this.lookTouch && t.identifier === this.lookTouch.id) {
          this.lookX += (t.clientX - this.lookTouch.x) * 2.2;
          this.lookY += (t.clientY - this.lookTouch.y) * 2.2;
          this.lookTouch.x = t.clientX;
          this.lookTouch.y = t.clientY;
          this.lastLook = performance.now();
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.joy.id) {
          this.joy.id = null;
          this.joy.x = this.joy.y = 0;
          if (this.onJoy) this.onJoy(false);
        } else if (this.lookTouch && t.identifier === this.lookTouch.id) this.lookTouch = null;
      }
    };
    area.addEventListener('touchend', end);
    area.addEventListener('touchcancel', end);
  }

  // the joystick on or off (off in a car, where ◀ ▶ ▲ ▼ buttons drive instead)
  setJoy(on) {
    if (this.noJoy === !on) return;
    this.noJoy = !on;
    if (!on && this.joy.id !== null) {
      this.joy.id = null;
      this.joy.x = this.joy.y = 0;
      if (this.onJoy) this.onJoy(false);
    }
  }

  // on-screen buttons: <button data-btn="jump">
  bindButtons(root) {
    this.btnRoot = root;
    for (const b of root.querySelectorAll('[data-btn]')) {
      const name = b.dataset.btn;
      const down = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.held.has(name)) this.pressed.add('btn:' + name);
        this.held.add(name);
        b.classList.add('on');
      };
      const up = (e) => {
        e.preventDefault();
        this.held.delete(name);
        b.classList.remove('on');
      };
      b.addEventListener('touchstart', down, { passive: false });
      b.addEventListener('touchend', up);
      b.addEventListener('touchcancel', up);
      b.addEventListener('mousedown', down);
      b.addEventListener('mouseup', up);
      b.addEventListener('mouseleave', up);
    }
  }

  // let go of every on-screen button (when they are hidden under a menu their finger-up can get lost)
  release() {
    this.held.clear();
    if (this.btnRoot) for (const b of this.btnRoot.querySelectorAll('[data-btn].on')) b.classList.remove('on');
  }

  down(...codes) {
    return codes.some((c) => (c.startsWith('btn:') ? this.held.has(c.slice(4)) : this.keys.has(c)));
  }
  hit(...codes) {
    let any = false;
    for (const c of codes) if (this.pressed.has(c)) any = true;
    return any;
  }
  // movement: x right, y forward (-1..1)
  axis() {
    let x = 0, y = 0;
    if (this.down('KeyW', 'ArrowUp')) y += 1;
    if (this.down('KeyS', 'ArrowDown')) y -= 1;
    if (this.down('KeyD', 'ArrowRight')) x += 1;
    if (this.down('KeyA', 'ArrowLeft')) x -= 1;
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    if (this.joy.id !== null) {
      x += this.joy.x;
      y -= this.joy.y;
    }
    return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)), analog: this.joy.id !== null };
  }
  endFrame() {
    this.pressed.clear();
    this.lookX = this.lookY = 0;
    this.wheel = 0;
  }
  unlock() {
    try {
      if (document.pointerLockElement) document.exitPointerLock();
    } catch (e) {
      /* ignore */
    }
  }
}
