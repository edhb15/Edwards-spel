// The small lines beside the map: who comes, who leaves and who took down whom.
const KEEP = 6, SHOW = 14; // lines kept, and seconds a line stays

export class Feed {
  constructor() {
    this.log = document.getElementById('feedLog');
  }
  add(text) {
    const el = document.createElement('div');
    el.className = 'fl';
    el.textContent = text;
    this.log.append(el);
    while (this.log.children.length > KEEP) this.log.firstChild.remove();
    setTimeout(() => el.classList.add('old'), SHOW * 1000);
    setTimeout(() => el.remove(), SHOW * 1000 + 700);
  }
}
