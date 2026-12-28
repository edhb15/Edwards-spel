// The chat: what people write, when somebody comes or goes, and the field you write in. The server lets an AI
// read every message before anybody else gets it (server/palmera-bay). Whoever is rude can't write for five
// minutes; the server keeps the time, the clock here only shows it.
const $ = (id) => document.getElementById(id);
const KEEP = 40, SHOW = 14; // lines kept, and seconds a line stays when the chat is closed

export class Chat {
  constructor({ onSend, onOpen, onClose }) {
    Object.assign(this, { onSend, onOpen, onClose, isOpen: false, muted: 0, waiting: false, lines: [] });
    this.root = $('chat');
    this.log = $('chatLog');
    this.form = $('chatForm');
    this.input = $('chatText');
    this.note = $('chatNote');
    // (what you type here must not drive the car)
    for (const ev of ['keydown', 'keyup', 'keypress']) this.input.addEventListener(ev, (e) => e.stopPropagation());
    this.input.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') this.close(true);
    });
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submit();
    });
    $('chatClose').onclick = () => this.close();
    // (no typing while the game holds the mouse: take the field again as soon as it lets go)
    document.addEventListener('pointerlockchange', () => this.focus());
    setInterval(() => this.tick(), 500);
  }
  focus() {
    if (this.isOpen && document.activeElement !== this.input) this.input.focus();
  }
  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.root.classList.add('open');
    this.form.hidden = false;
    this.say('');
    this.tick();
    this.onOpen();
    this.focus();
    setTimeout(() => this.focus(), 60);
    this.log.scrollTop = 1e6;
  }
  // esc: closed with Escape (the browser lets go of the mouse then: a click in the game catches it again)
  close(esc = false) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.remove('open');
    this.form.hidden = true;
    this.input.blur();
    this.onClose(esc);
  }
  submit() {
    const text = this.input.value.trim();
    if (!text) return this.close();
    if (this.muted > Date.now() || this.waiting) return;
    if (!this.onSend(text)) return this.say('You are not online right now.');
    this.waiting = true;
    this.waitT = Date.now();
    this.say('Checking your message…');
  }
  // the server's answer: your own message came back, or it did not go out
  sent() {
    this.waiting = false;
    this.input.value = '';
    this.say('');
    if (this.isOpen) this.close();
  }
  failed(why) {
    this.waiting = false;
    this.say(why === 'slow' ? 'Not so fast! Wait a moment and try again.' : why === 'off' ? 'The chat is not switched on yet.' : 'Your message could not be checked, so it was not sent. Try again in a moment.');
  }
  mute(ms) {
    const was = this.muted > Date.now();
    this.waiting = false;
    this.muted = Date.now() + ms;
    this.input.value = '';
    if (!was) this.add(null, '🔇 That was rude. You can\'t write in the chat for five minutes.', 'bad');
    this.tick();
  }
  reset() {
    this.waiting = false;
  }
  say(text) {
    this.note.textContent = text;
    this.note.hidden = !text;
  }
  add(name, text, kind = '') {
    const el = document.createElement('div');
    el.className = 'cl ' + kind;
    if (name) {
      const b = document.createElement('b');
      b.textContent = name + ' ';
      el.append(b);
    }
    el.append(text);
    this.log.append(el);
    this.lines.push({ el, t: Date.now() });
    while (this.lines.length > KEEP) this.lines.shift().el.remove();
    this.log.scrollTop = 1e6;
  }
  tick() {
    const now = Date.now(), left = Math.ceil((this.muted - now) / 1000);
    for (const l of this.lines) l.el.classList.toggle('old', now - l.t > SHOW * 1000);
    if (this.waiting && now - this.waitT > 50000) this.failed('error');
    this.input.disabled = left > 0;
    if (left <= 0 && this.isOpen && !document.body.classList.contains('touch')) this.focus(); // (never lose what is typed)
    if (left > 0) this.say(`🔇 You were rude. You can write again in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    else if (this.wasMuted) {
      this.say('');
      if (this.isOpen) this.input.focus();
    }
    this.wasMuted = left > 0;
  }
}
