// Like the other games on the site, Palmera Bay tells the world map (Edwards och Johns spel)
// how much it is played: a row "u:time:palmera" every 2 minutes of active play.
// Settings come from js/config.js; without them (or offline) nothing is sent.
const GAME_ID = 'palmera';
const TIME_EVERY = 120;
let playT = 0;

export function savedName() {
  try {
    const raw = localStorage.getItem('eoj:name');
    if (!raw) return '';
    try {
      return JSON.parse(raw) || '';
    } catch (e) {
      return raw;
    }
  } catch (e) {
    return '';
  }
}
export function cleanName(raw) {
  const n = String(raw || '').replace(/[^\p{L}\p{N} _\-.]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12);
  return n || null;
}

function post(board, name, score) {
  const c = window.EOJ_CONFIG || {};
  if (!c.supabaseUrl || !c.supabaseKey || typeof fetch !== 'function') return;
  const headers = { apikey: c.supabaseKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
  if (/^eyJ/.test(c.supabaseKey)) headers.Authorization = 'Bearer ' + c.supabaseKey;
  try {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), 6000) : 0;
    fetch(c.supabaseUrl.replace(/\/$/, '') + '/rest/v1/scores', {
      method: 'POST',
      headers,
      body: JSON.stringify({ board, name, score: Math.round(score) }),
      signal: ctl ? ctl.signal : undefined,
    })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
  } catch (e) {
    /* offline or blocked: never mind */
  }
}

// call every frame while playing (not paused); dt in seconds
export function tickPlayTime(dt) {
  playT += Math.min(Math.max(dt, 0), 1);
  if (playT < TIME_EVERY) return;
  playT -= TIME_EVERY;
  post('u:time:' + GAME_ID, cleanName(savedName()) || 'Anonym', TIME_EVERY);
}
