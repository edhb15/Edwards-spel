// Spelfabriken's robot. GitHub Actions runs it every 5 minutes (.github/workflows/ai-games.yml).
//
// 1. Reads new game ideas and admin decisions from the Supabase table "scores" (the same table as the leaderboards).
// 2. Asks an AI (through OpenRouter) to build each new idea as a one-file HTML game -> ai-games/games/<id>.html
// 3. Keeps the list of all games in ai-games/games.json (the site reads it). The workflow commits the changes.
//
// Rows in "scores" (board is at most 60 characters, so long texts are split into several rows):
//   u:aq:<id>:<part>:<text>               an idea, part 0..n-1 (base 36), score = n. Text = title + "\n" + description
//   u:ab:<id>                             the robot has started building the game
//   u:av:<id>:<action>:<time>:<token>     an admin decision: 1 approve, 2 reject, 3 remove from the world, 4 build again,
//                                         5 remove an idea before it is built, 6 OK an idea (build it),
//                                         7/8 (id "config") build new ideas directly / wait for the admin's OK first
//
// The token proves that the admin code was used: PBKDF2-SHA256(code, "eoj-ai|<id>|<action>|<time>").
// The code itself is only in the GitHub secret ADMIN_CODE, never in the repository.
//
// Settings (GitHub → Settings → Secrets and variables → Actions):
//   secrets:   OPENROUTER_API_KEY, ADMIN_CODE
//   variables: AI_DAILY_LIMIT (10), AI_PER_PERSON_LIMIT (3), AI_MODEL, AI_FALLBACK_MODEL ("none" = no fallback),
//              AI_EFFORT (high). The default models are set below.
// For testing without an AI: AI_MOCK=1 builds a small placeholder game instead.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SYSTEM_PROMPT, userPrompt } from './prompt.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = path.join(ROOT, 'ai-games');
const GAMES_FILE = path.join(DIR, 'games.json');
const STATE_FILE = path.join(DIR, 'state.json');
const GAME_DIR = path.join(DIR, 'games');

const env = process.env;
const num = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);
const MODEL = env.AI_MODEL || 'meta/muse-ember-1.1:free';
const FALLBACK = env.AI_FALLBACK_MODEL === 'none' ? '' : env.AI_FALLBACK_MODEL || 'recursive/flint-v1.1:free';
const EFFORT = env.AI_EFFORT || 'high';
const DAILY_LIMIT = num(env.AI_DAILY_LIMIT, 10);
const PER_PERSON = num(env.AI_PER_PERSON_LIMIT, 3);
const PER_RUN = num(env.AI_PER_RUN, 2);
const MOCK = env.AI_MOCK === '1';
const ADMIN_CODE = env.ADMIN_CODE || '';
const ITERATIONS = 150000;
const MAX_TRIES = 4;
const LOOKBACK_DAYS = 7;
const API_URL = env.OPENROUTER_URL || 'https://openrouter.ai/api/v1/chat/completions'; // OPENROUTER_URL is only for tests
const TIMEOUT_MS = 15 * 60 * 1000;
const REFUSED = 'AI:n ville inte bygga det här spelet. Försök beskriva ett snällare spel!';

const ID = /^[a-z0-9]{6}$/;
const ACTIONS = { 1: 'approve', 2: 'reject', 3: 'remove', 4: 'rebuild', 5: 'drop', 6: 'build', 7: 'auto', 8: 'review' };
// the same list as player names in js/core.js (without "sex", which is also the number six)
const BAD = ['fitta', 'kuk', 'hora', 'jävla', 'javla', 'neger', 'nigg', 'fuck', 'shit', 'cunt', 'dick', 'bitch', 'whore', 'slut', 'cock', 'pussy', 'hitler', 'nazi', 'rape', 'våldt', 'bög', 'fag', 'retard', 'mongo', 'porr', 'porn'];

const log = (...a) => console.log('[spelfabriken]', ...a);
const done = []; // for the commit message

// ------------------------------------------------------------------ helpers
function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return fallback;
  }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = JSON.stringify(data, null, 1) + '\n';
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return;
  fs.writeFileSync(file, text);
}
export function token(code, msg) {
  return crypto.pbkdf2Sync(String(code), 'eoj-ai|' + msg, ITERATIONS, 24, 'sha256').toString('base64url');
}
function sameToken(a, b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
const swedishDay = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d || new Date());
// the site's name filter, one word at a time (a whole text squashed together gives false hits, like "och orange")
const isBad = (s) => String(s).split(/\s+/).some((w) => {
  const flat = w.toLowerCase().replace(/[^a-zåäö0-9]/g, '').replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's');
  return flat && BAD.some((b) => flat.includes(b));
});
const clip = (s, n) => Array.from(String(s || '').replace(/[\u0000-\u0009\u000b-\u001f]/g, '').trim()).slice(0, n).join('');

// ------------------------------------------------------------------ Supabase (same settings as the site, js/config.js)
function dbConfig() {
  let url = env.SUPABASE_URL, key = env.SUPABASE_KEY;
  if (!url || !key) {
    const src = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
    url = url || (src.match(/supabaseUrl:\s*'([^']*)'/) || [])[1];
    key = key || (src.match(/supabaseKey:\s*'([^']*)'/) || [])[1];
  }
  if (!url || !key) throw new Error('Supabase is not configured in js/config.js');
  const headers = { apikey: key };
  if (/^eyJ/.test(key)) headers.Authorization = 'Bearer ' + key;
  return { base: url.replace(/\/$/, '') + '/rest/v1/scores', headers };
}
// Supabase answers with at most 1000 rows per request (its "max rows" setting): read in pages, or the newest ideas
// would be cut off once a week has more than 1000 rows.
const PAGE = 1000;
async function dbRows(db, prefix, since) {
  const q = ['select=id,board,name,score,created_at', 'board=like.' + encodeURIComponent(prefix + '*'), 'created_at=gte.' + encodeURIComponent(since), 'order=created_at.asc,id.asc'];
  const out = [];
  for (let offset = 0; offset < 50000; offset += PAGE) {
    const r = await fetch(db.base + '?' + q.join('&') + '&limit=' + PAGE + '&offset=' + offset, { headers: db.headers });
    if (!r.ok) throw new Error('Supabase ' + r.status + ': ' + (await r.text()).slice(0, 200));
    const page = await r.json();
    out.push(...page);
    if (page.length < PAGE) break;
  }
  return out;
}
async function dbInsert(db, board, score) {
  try {
    await fetch(db.base, { method: 'POST', headers: { ...db.headers, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ board, name: 'Världen', score }) });
  } catch (e) {
    log('could not save', board, e.message);
  }
}

// ------------------------------------------------------------------ reading the rows
// a player's name, cleaned like the site's cleanName (js/core.js): letters, digits, spaces, _ - and . (it goes into the game's HTML and code)
const cleanBy = (s) => String(s || '').replace(/[^\p{L}\p{N} _\-.]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Anonym';
export const fillName = (html, by) => html.split('{{NAMN}}').join(cleanBy(by));

export function parseRequests(rows) {
  const by = {};
  for (const r of rows) {
    const m = /^u:aq:([a-z0-9]{6}):([0-9a-z]):([\s\S]*)$/.exec(r.board);
    if (!m) continue;
    const [, id, part, text] = m;
    const q = by[id] || (by[id] = { id, rows: [] });
    q.rows.push({ i: parseInt(part, 36), text, name: r.name, n: r.score, at: r.created_at });
  }
  const out = [];
  for (const q of Object.values(by)) {
    const first = q.rows.find((x) => x.i === 0);
    if (!first || !(first.n >= 1 && first.n <= 36)) continue;
    // only parts from the same person (first row wins if someone sends a part twice)
    const parts = [];
    for (const x of q.rows) if (x.name === first.name && x.n === first.n && parts[x.i] === undefined) parts[x.i] = x.text;
    let complete = true;
    for (let i = 0; i < first.n; i++) if (parts[i] === undefined) complete = false;
    if (!complete) continue;
    const all = parts.join('');
    const nl = all.indexOf('\n');
    out.push({
      id: q.id,
      by: cleanBy(first.name),
      at: q.rows.reduce((a, x) => (x.at < a ? x.at : a), first.at),
      title: clip(nl < 0 ? '' : all.slice(0, nl), 40),
      text: clip(nl < 0 ? all : all.slice(nl + 1), 1200),
    });
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : 1));
}
export function parseAdmin(rows) {
  const out = [];
  for (const r of rows) {
    const m = /^u:av:([a-z0-9]{6}):([1-8]):([0-9a-z]{1,10}):([A-Za-z0-9_-]{32})$/.exec(r.board);
    if (!m) continue;
    out.push({ id: m[1], action: ACTIONS[m[2]], a: m[2], ts: m[3], token: m[4], at: r.created_at });
  }
  return out;
}

// ------------------------------------------------------------------ the game file
const CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');
// Games run in a sandboxed iframe where localStorage throws. This keeps games that use it anyway from crashing.
const STORAGE_SHIM = "<script>(function(){function m(){var d={};return{getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[String(k)]=String(v)},removeItem:function(k){delete d[String(k)]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}['localStorage','sessionStorage'].forEach(function(n){try{window[n].getItem('x')}catch(e){try{Object.defineProperty(window,n,{value:m(),configurable:true})}catch(e2){}}})})();</script>";

export function prepareHtml(html) {
  html = String(html).trim().replace(/^```(?:html)?\s*/i, '').replace(/\s*```$/, '').trim();
  if (!/<!doctype html|<html[\s>]/i.test(html) || !/<script[\s>]/i.test(html)) throw new Error('Svaret var inte en HTML-sida med ett spel.');
  // nothing that navigates away or overrides the rules below
  html = html.replace(/<meta[^>]*http-equiv\s*=\s*["']?\s*(refresh|content-security-policy)[^>]*>/gi, '').replace(/<base\b[^>]*>/gi, '');
  const head = `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">\n<meta name="robots" content="noindex">\n${STORAGE_SHIM}`;
  if (/<head(\s[^>]*)?>/i.test(html)) html = html.replace(/<head(\s[^>]*)?>/i, (m) => m + '\n' + head);
  else if (/<html(\s[^>]*)?>/i.test(html)) html = html.replace(/<html(\s[^>]*)?>/i, (m) => m + '\n<head>\n' + head + '\n</head>');
  else html = head + '\n' + html;
  if (!/^<!doctype html>/i.test(html)) html = '<!DOCTYPE html>\n' + html;
  return html;
}

export function parseAnswer(text) {
  const no = /<refusal>([\s\S]*?)<\/refusal>/i.exec(text);
  const g = /<game_html>([\s\S]*?)(<\/game_html>|$)/i.exec(text);
  if (no && !g) return { refusal: clip(no[1], 400) || 'Det gick inte att bygga det här spelet.' };
  if (!g) throw new Error('Svaret saknade ett spel.');
  let info = {};
  const i = /<game_info>([\s\S]*?)<\/game_info>/i.exec(text);
  if (i) {
    try {
      info = JSON.parse(i[1].trim().replace(/^```(?:json)?|```$/g, ''));
    } catch (e) {
      info = {};
    }
  }
  return { info, html: prepareHtml(g[1]) };
}

const COLORS = ['#ff7a3d', '#3dff8a', '#5ee7ff', '#a970ff', '#ffd23d', '#ff79c6', '#ff3d6e', '#3d9bff'];
function cleanInfo(info, req) {
  const color = /^#[0-9a-f]{6}$/i.test(info.color || '') ? info.color : COLORS[parseInt(req.id, 36) % COLORS.length];
  let title = req.title && !isBad(req.title) ? req.title : clip(info.title, 30);
  if (!title || isBad(title)) title = 'Spel ' + req.id.toUpperCase();
  const emoji = (String(info.emoji || '').match(/\p{Extended_Pictographic}(️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*/u) || ['🎮'])[0];
  return { title: clip(title, 40), emoji, color, tag: clip(info.tag, 24) || 'Spelfabriken', desc: clip(info.desc, 220), how: clip(info.how, 140) };
}

// ------------------------------------------------------------------ building a game with the AI (OpenRouter)
class AiError extends Error {
  constructor(message, status, type) { super(message); this.status = status; this.type = type; }
}
const aiError = (e, status) => new AiError(
  (e && e.message) || 'OpenRouter error ' + status,
  typeof (e && e.code) === 'number' ? e.code : status,
  (e && e.metadata && (e.metadata.error_type || (e.metadata.reasons ? 'moderation' : ''))) || '',
);

async function build(req) {
  if (MOCK) return mockAnswer(req);
  const body = {
    model: MODEL,
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: userPrompt(req) }],
    max_tokens: 64000,
    reasoning: { effort: EFFORT, exclude: true }, // the AI thinks first, but we only need the answer
    stream: true, // a game takes minutes to write; streaming keeps the connection alive
  };
  // OpenRouter tries the fallback model if the first one is down or declines the request
  if (FALLBACK && FALLBACK !== MODEL) body.models = [FALLBACK];
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.OPENROUTER_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw aiError((await res.json().catch(() => null) || {}).error, res.status);

  let text = '', finish = null, model = MODEL, usage = null, err = null;
  const take = (ev) => {
    if (ev.error) err = ev.error;
    if (ev.model) model = ev.model;
    if (ev.usage) usage = ev.usage;
    const c = ev.choices && ev.choices[0];
    if (!c) return;
    const part = c.delta || c.message;
    if (part && part.content) text += part.content;
    if (c.finish_reason) finish = c.finish_reason;
    if (c.error) err = c.error;
  };
  if (!/event-stream/.test(res.headers.get('content-type') || '')) take(await res.json());
  else {
    // Server-sent events: "data: {...}" lines, ": OPENROUTER PROCESSING" keep-alive comments, and "data: [DONE]" at the end
    const decoder = new TextDecoder();
    let buf = '';
    const line = (l) => {
      l = l.trim();
      if (!l.startsWith('data:')) return;
      const data = l.slice(5).trim();
      if (!data || data === '[DONE]') return;
      try { take(JSON.parse(data)); } catch { /* not JSON: ignore */ }
    };
    for await (const chunk of res.body) {
      buf += decoder.decode(chunk, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) { line(buf.slice(0, nl)); buf = buf.slice(nl + 1); }
    }
    line(buf + decoder.decode());
  }

  const u = usage || {};
  const thinking = (u.completion_tokens_details && u.completion_tokens_details.reasoning_tokens) || 0;
  log(`  ${model}: ${u.prompt_tokens || '?'} in, ${u.completion_tokens || '?'} out (${thinking} thinking)${u.cost != null ? `, $${Number(u.cost).toFixed(3)}` : ''}, stop: ${finish}`);
  if (err) throw aiError(err, 502);
  if (finish === 'content_filter') return { refusal: REFUSED };
  if (finish === 'length') throw new Error('Spelet blev för stort.');
  if (!finish) throw new AiError('The answer stopped too early.', 0);
  return parseAnswer(text);
}

function mockAnswer(req) {
  const title = req.title || 'Testspel';
  const html = `<!DOCTYPE html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.replace(/[<&]/g, '')}</title>
<style>html,body{margin:0;height:100%;background:#12122a;color:#fff;font-family:system-ui;overflow:hidden;touch-action:none}#s{position:fixed;top:10px;left:12px;font-weight:800;font-size:22px}#m{position:fixed;inset:0;display:grid;place-items:center;text-align:center}button{font:800 22px system-ui;padding:14px 26px;border:0;border-radius:14px;background:#5ee7ff}</style></head>
<body><canvas id="c"></canvas><div id="s">Poäng: 0</div><div id="m"><div><h1>⭐ ${title.replace(/[<&]/g, '')}</h1><p>Testspel (AI_MOCK). Fånga stjärnorna med musen eller fingret!</p><small>Idé: ${req.by}</small><br><br><button id="b">Starta</button></div></div>
<script>const c=document.getElementById('c'),x=c.getContext('2d');let W,H,p={x:200},stars=[],score=0,run=false,last=0;function rs(){W=c.width=innerWidth;H=c.height=innerHeight}addEventListener('resize',rs);rs();
addEventListener('pointermove',e=>p.x=e.clientX);document.getElementById('b').onclick=()=>{run=true;score=0;stars=[];document.getElementById('m').style.display='none'};
function loop(t){const dt=Math.min(.05,(t-last)/1000);last=t;x.clearRect(0,0,W,H);if(run){if(Math.random()<.04)stars.push({x:Math.random()*W,y:-20});stars.forEach(s=>s.y+=200*dt);stars=stars.filter(s=>{if(s.y>H-60&&Math.abs(s.x-p.x)<50){score++;return false}return s.y<H+30});
x.font='30px serif';stars.forEach(s=>x.fillText('⭐',s.x-15,s.y));x.fillText('🧺',p.x-15,H-30);document.getElementById('s').textContent='Poäng: '+score}requestAnimationFrame(loop)}requestAnimationFrame(loop);</script></body></html>`;
  return { info: { title, emoji: '⭐', color: '#ffd23d', tag: '2D • Testspel', desc: 'Ett testspel som roboten byggde utan AI.', how: 'Styr korgen med musen eller fingret.' }, html: prepareHtml(html) };
}

// ------------------------------------------------------------------ main
async function main() {
  const data = readJson(GAMES_FILE, {});
  data.games = data.games || [];
  const state = readJson(STATE_FILE, {});
  state.seen = state.seen || {};
  state.tries = state.tries || {};
  state.usedTokens = state.usedTokens || [];
  state.rebuilds = state.rebuilds || []; // games the admin asked to build (rebuilds and OK'd ideas): they don't count against the person's limit
  const byId = Object.fromEntries(data.games.map((g) => [g.id, g]));
  const fileOf = (id) => path.join(GAME_DIR, id + '.html');
  const removeFile = (id) => { try { fs.unlinkSync(fileOf(id)); } catch (e) {} };

  if (ADMIN_CODE) data.adminCheck = token(ADMIN_CODE, 'check');
  else log('ADMIN_CODE is not set: admin decisions are ignored until it is.');

  const db = dbConfig();
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400e3).toISOString();
  const [reqRows, adminRows] = await Promise.all([dbRows(db, 'u:aq:', since), dbRows(db, 'u:av:', since)]);
  const requests = parseRequests(reqRows);

  // 1) admin decisions (cheap, always first)
  for (const a of parseAdmin(adminRows)) {
    if (!ADMIN_CODE || state.usedTokens.includes(a.token)) continue;
    // the time in the row must match when it was saved: an old row copied again later does nothing
    if (Math.abs(Date.parse(a.at) - parseInt(a.ts, 36)) > 15 * 60e3) continue;
    if (!sameToken(a.token, token(ADMIN_CODE, `${a.id}|${a.a}|${a.ts}`))) { log('wrong admin code in a decision for', a.id); continue; }
    state.usedTokens.push(a.token);
    const g = byId[a.id];
    const now = new Date().toISOString();
    if (a.action === 'auto' || a.action === 'review') {
      data.reviewIdeas = a.action === 'review';
      done.push(data.reviewIdeas ? 'nya idéer väntar på admin' : 'nya idéer byggs direkt');
      continue;
    }
    if (a.action === 'drop') {
      // the idea is never built; its text is not saved (it may be the reason it was removed)
      const req = requests.find((r) => r.id === a.id);
      if (g || req) {
        const entry = { id: a.id, by: (g && g.by) || req.by, requested: (g && g.requested) || req.at, title: 'Borttagen idé', emoji: '🗑️', status: 'dropped', decided: now };
        if (g) data.games[data.games.indexOf(g)] = entry;
        else data.games.push(entry);
        byId[a.id] = entry;
      }
      removeFile(a.id);
      state.seen[a.id] = 'dropped';
      delete state.tries[a.id];
      state.rebuilds = state.rebuilds.filter((id) => id !== a.id);
      done.push('tog bort idén ' + a.id);
      continue;
    }
    if (a.action === 'build') {
      // the admin said OK to an idea: it gets an entry with status "queued", and queued games are built
      const req = requests.find((r) => r.id === a.id);
      if (!g && req && !state.seen[a.id]) {
        const title = isBad(req.title) ? '' : req.title;
        const entry = { id: a.id, by: req.by, requested: req.at, idea: { title, text: req.text }, title: title || 'Nytt spel', status: 'queued' };
        data.games.push(entry);
        byId[a.id] = entry;
        if (!state.rebuilds.includes(a.id)) state.rebuilds.push(a.id);
        done.push('godkände idén ' + a.id);
      }
      continue;
    }
    if (a.action === 'rebuild') {
      if (g) { removeFile(a.id); g.status = 'queued'; g.note = 'Byggs om'; delete g.approved; }
      delete state.seen[a.id];
      delete state.tries[a.id];
      if (!state.rebuilds.includes(a.id)) state.rebuilds.push(a.id);
      done.push('bygger om ' + a.id);
      continue;
    }
    if (!g) continue;
    if (a.action === 'approve' && fs.existsSync(fileOf(a.id))) { g.status = 'approved'; g.approved = now; delete g.note; done.push('godkände ' + g.title); }
    if (a.action === 'reject') { g.status = 'rejected'; g.decided = now; removeFile(a.id); done.push('nekade ' + g.title); }
    if (a.action === 'remove') { g.status = 'removed'; g.decided = now; removeFile(a.id); done.push('tog bort ' + g.title); }
  }
  state.usedTokens = state.usedTokens.slice(-400);

  // games the admin asked to build again (their idea is saved in games.json, even when the rows are old).
  // After the decisions above, so a "build again" from this run is built now and not 5 minutes later.
  for (const g of data.games) {
    if (g.status === 'queued' && g.idea && !state.seen[g.id] && !requests.some((r) => r.id === g.id)) {
      requests.push({ id: g.id, by: g.by, at: g.requested, title: g.idea.title, text: g.idea.text });
    }
  }

  // 2) new ideas
  const today = swedishDay();
  const daily = state.daily && state.daily.date === today ? state.daily : { date: today, count: 0, names: {} };
  daily.games = daily.games || []; // the games that count against someone's limit today (a retry after an error counts once)
  const canBuild = MOCK || !!env.OPENROUTER_API_KEY;
  if (!canBuild) log('OPENROUTER_API_KEY is not set: no games are built.');
  // new ideas wait for the admin's OK (on admin.html) unless the admin turned that off
  const reviewIdeas = data.reviewIdeas !== false;
  let builtNow = 0;
  for (const req of requests) {
    if (state.seen[req.id]) continue;
    if (reviewIdeas && !(byId[req.id] && byId[req.id].status === 'queued')) continue;
    if (!canBuild || builtNow >= PER_RUN || daily.count >= DAILY_LIMIT) break;
    const who = req.by.toLowerCase();
    // a rude title is dropped (the AI names the game instead); the description is checked by the AI's content rules and the admin
    if (isBad(req.title)) req.title = '';
    const entry = byId[req.id] || (byId[req.id] = { id: req.id });
    if (!data.games.includes(entry)) data.games.push(entry);
    Object.assign(entry, { by: req.by, requested: req.at, idea: { title: req.title, text: req.text } });
    if (!entry.title) entry.title = req.title || 'Nytt spel';

    const isNew = !daily.games.includes(req.id) && !state.rebuilds.includes(req.id);
    if (isNew && (daily.names[who] || 0) >= PER_PERSON) {
      Object.assign(entry, { status: 'failed', note: `Du kan beställa ${PER_PERSON} spel per dag. Försök igen i morgon!` });
      state.seen[req.id] = 'limit';
      continue;
    }

    log(`building ${req.id} "${req.title}" by ${req.by}`);
    await dbInsert(db, 'u:ab:' + req.id, 1);
    builtNow++;
    daily.count++;
    if (isNew) { daily.names[who] = (daily.names[who] || 0) + 1; daily.games.push(req.id); }
    state.daily = daily;
    try {
      const res = await build(req);
      if (res.refusal) {
        Object.assign(entry, { status: 'failed', note: res.refusal, built: new Date().toISOString() });
        state.seen[req.id] = 'refused';
        done.push('kunde inte bygga ' + req.id);
        continue;
      }
      fs.mkdirSync(GAME_DIR, { recursive: true });
      fs.writeFileSync(fileOf(req.id), fillName(res.html, req.by));
      Object.assign(entry, cleanInfo(res.info, req), { status: 'review', built: new Date().toISOString() });
      delete entry.note;
      state.seen[req.id] = 'built';
      delete state.tries[req.id];
      done.push(`byggde "${entry.title}" (${req.id})`);
      log(`  done: ${entry.title} (${Math.round(res.html.length / 1024)} KB)`);
    } catch (e) {
      const status = e && e.status, type = (e && e.type) || '';
      log('  failed:', status || '', type, e && e.message);
      if (status === 403 && ['refusal', 'content_policy_violation', 'moderation'].includes(type)) {
        Object.assign(entry, { status: 'failed', note: REFUSED, built: new Date().toISOString() });
        state.seen[req.id] = 'refused';
        done.push('kunde inte bygga ' + req.id);
        continue;
      }
      if ([401, 402, 403, 404, 429].includes(status)) { // a problem with the account or a limit: try again later, don't count it
        daily.count--;
        if (isNew) { daily.names[who]--; daily.games.pop(); }
        Object.assign(entry, { status: 'queued' });
        log({
          401: 'The OPENROUTER_API_KEY secret does not work.',
          402: 'The OpenRouter account has no credits left (or a negative balance): see openrouter.ai/credits.',
          403: 'OpenRouter blocked the request (key limit or guardrail?).',
          404: 'OpenRouter found no model for the request: check AI_MODEL, and that openrouter.ai/settings/privacy allows the free models.',
          429: 'OpenRouter rate limit (free models: 20 requests a minute, 50 a day). The games wait until the next run.',
        }[status]);
        break;
      }
      state.tries[req.id] = (state.tries[req.id] || 0) + 1;
      if (state.tries[req.id] >= MAX_TRIES) {
        Object.assign(entry, { status: 'failed', note: 'Det blev tekniskt fel när spelet skulle byggas. Försök igen!' });
        state.seen[req.id] = 'error';
      } else Object.assign(entry, { status: 'queued' });
      // OpenRouter or the model is busy or down: wait for the next run instead of trying the next game now
      if (!status || status === 408 || status >= 500) break;
    } finally {
      if (state.seen[req.id]) state.rebuilds = state.rebuilds.filter((id) => id !== req.id);
    }
  }

  data.stats = { date: daily.date, built: daily.count, limit: DAILY_LIMIT };
  data.games.sort((a, b) => ((a.requested || '') < (b.requested || '') ? 1 : -1));
  // games.json changes only when something happened (so the robot doesn't commit every 5 minutes)
  const old = readJson(GAMES_FILE, {});
  if (!done.length && old.adminCheck === data.adminCheck && JSON.stringify(old.games) === JSON.stringify(data.games) && JSON.stringify(readJson(STATE_FILE, {})) === JSON.stringify(state)) {
    log('nothing new');
    return;
  }
  writeJson(GAMES_FILE, data);
  writeJson(STATE_FILE, state);
  const msgFile = path.join(env.RUNNER_TEMP || path.join(ROOT, 'tools/ai-games'), 'ai-commit-msg.txt');
  fs.writeFileSync(msgFile, 'Spelfabriken: ' + (done.join(', ') || 'uppdatering').slice(0, 200));
  log(done.join('\n') || 'updated');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
