// npm test: starts the server with a pretend OpenRouter and plays with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { once } from 'node:events';
import WebSocket from 'ws';

const PORT = 18787, AI = 18788;
let asked = [];
const ai = http.createServer(async (req, res) => {
  let b = '';
  for await (const c of req) b += c;
  const text = JSON.parse(b).messages[1].content;
  asked.push(text);
  const now = text.split('NEW message')[1];
  if (/down/.test(now)) return res.writeHead(429).end('{}');
  res.end(JSON.stringify({ choices: [{ message: { content: /odd/.test(now) ? 'I think that is fine' : /stupid/.test(now) ? 'RUDE' : 'OK' } }] }));
}).listen(AI);
const dir = mkdtempSync(path(tmpdir(), 'palmera-'));
const vars = { OPENROUTER_URL: `http://127.0.0.1:${AI}`, OPENROUTER_API_KEY: ' test ', MUTE_MS: 1500, REBUILD_MS: 1200 };
let srv;
async function up() {
  srv = spawn('node_modules/.bin/wrangler', ['dev', '--port', PORT, '--persist-to', dir, '--show-interactive-dev-session=false', ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { cwd: import.meta.dirname, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'ignore', 'inherit'], detached: true });
  for (let i = 0; i < 150 && !(await fetch(`http://127.0.0.1:${PORT}/health`).catch(() => null)); i++) await new Promise((r) => setTimeout(r, 200));
}
await up();
test.after(() => {
  process.kill(-srv.pid);
  rmSync(dir, { recursive: true, force: true });
  ai.close();
});

const S = (x, z = 0, flags = 0) => [x, 0, z, 0, 0, 0, 2, 0, 0, 0, 100, 0, flags];
async function join(key, x = 0, o = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { origin: 'http://localhost:8000', headers: { 'cf-connecting-ip': o.ip || key } });
  const got = [];
  ws.on('message', (d) => got.push(JSON.parse(d)));
  await once(ws, 'open');
  const c = {
    ws, got,
    send: (m) => ws.send(JSON.stringify(m)),
    async wait(t, f = () => true, ms = 2500) {
      for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 10))) {
        const i = got.findIndex((m) => m.t === t && f(m));
        if (i >= 0) return got.splice(i, 1)[0];
      }
      throw new Error('no ' + t + ' came');
    },
    async none(t, ms = 300) {
      await new Promise((r) => setTimeout(r, ms));
      assert.ok(!got.some((m) => m.t === t), 'unexpected ' + t);
    },
  };
  c.send({ t: 'hello', key, room: o.room || 'r1', name: o.name || '', look: { top: 1 } });
  c.w = await c.wait('welcome');
  c.id = c.w.id;
  c.send({ t: 's', s: S(x) });
  return c;
}

test('players see each other, shoot each other and go away', async () => {
  const a = await join('aaaaaaaa1', 0, { room: 'p', name: 'Kalle' }), b = await join('bbbbbbbb1', 10, { room: 'p' }), other = await join('oooooooo1', 0, { room: 'q' });
  assert.equal(b.w.players[0].id, a.id);
  await a.wait('join', (m) => m.id === b.id);
  assert.equal((await b.wait('w')).l[0][1], 0);
  assert.equal((await a.wait('w')).l[0][1], 10);
  await a.wait('name', (m) => m.name === 'Kalle');
  a.send({ t: 's', s: S(1), sh: [[2, 0, 1, 0, 10, 1, 0, 1]], pr: [] });
  assert.equal((await b.wait('shots')).id, a.id);
  a.send({ t: 'hit', to: b.id, d: 9999, x: 1, z: 0 });
  assert.equal((await b.wait('hit')).d, 150);
  a.send({ t: 'boom', b: [5, 0, 0, 1, 0] });
  await b.wait('boom');
  b.send({ t: 'dead', by: a.id });
  assert.equal((await a.wait('dead')).by, a.id);
  // nobody is hit while paused, and rubbish is ignored
  b.send({ t: 's', s: S(10, 0, 1) });
  await new Promise((r) => setTimeout(r, 50));
  a.send({ t: 'hit', to: b.id, d: 10, x: 1, z: 0 });
  a.send({ t: 's', s: ['x', null] });
  a.ws.send('{nonsense');
  a.send({ t: 'constructor' });
  await b.none('hit');
  await other.none('w', 1200);
  b.ws.close();
  await a.wait('leave');
  if (b.ws.readyState !== WebSocket.CLOSED) await once(b.ws, 'close', { signal: AbortSignal.timeout(2000) }); // (the server hangs up too)
  a.ws.close();
  other.ws.close();
});

test('a building is down for everybody, also for those who come later, and is built up again', async () => {
  const a = await join('aaaaaaaa2', 0, { room: 'h' }), b = await join('bbbbbbbb2', 0, { room: 'h' });
  a.send({ t: 'bld', l: [[7, 500, 0, 1, 0], [8, -4, 0, 0, 0]] });
  b.send({ t: 'bld', l: [[7, 300, 0, 1, 0]] });
  await b.wait('bld', (m) => m.l[0][1] === 800 || m.l[0][1] === 500);
  await a.wait('bld', (m) => m.l[0][1] === 800);
  const c = await join('cccccccc2', 0, { room: 'h' });
  assert.deepEqual(c.w.blds, [[7, 800]]);
  await a.none('fix', 1800); // (somebody is standing there)
  for (const p of [a, b, c]) p.send({ t: 's', s: S(2000) });
  assert.deepEqual((await a.wait('fix', () => true, 4000)).l, [7]);
  for (const p of [a, b, c]) p.ws.close();
});

test('every message is checked, and rude ones mute you', async () => {
  const a = await join('aaaaaaaa3', 0, { room: 'c', ip: 'home' }), b = await join('bbbbbbbb3', 0, { room: 'c', ip: 'home' });
  asked = [];
  a.send({ t: 'chat', text: '  hello \n there ' });
  assert.equal((await b.wait('chat')).text, 'hello there');
  assert.equal(asked.length, 1);
  // the checker is down or says something odd: the message is not sent
  for (const text of ['down', 'odd']) {
    a.send({ t: 'chat', text });
    assert.equal((await a.wait('chatno')).why, 'error');
    assert.match((await (await fetch(`http://127.0.0.1:${PORT}/health`)).json()).problem, text === 'down' ? /429/ : /strange/);
  }
  a.send({ t: 'chat', text: 'you are stupid' });
  assert.ok((await a.wait('muted')).ms > 1000);
  await b.none('chat');
  const n = asked.length;
  a.send({ t: 'chat', text: 'sorry' });
  await a.wait('muted');
  assert.equal(asked.length, n);
  // a new window does not help, with the same id or a new one – but whoever else is at home can write
  a.ws.close();
  const again = await join('aaaaaaaa3', 0, { room: 'c', ip: 'home' }), fresh = await join('ffffffff3', 0, { room: 'c', ip: 'home' });
  assert.ok(again.w.muted > 0);
  assert.ok(fresh.w.muted > 0);
  b.send({ t: 'chat', text: 'hi' });
  await fresh.wait('chat');
  await new Promise((r) => setTimeout(r, 1500));
  again.send({ t: 'chat', text: 'back' });
  await b.wait('chat', (m) => m.text === 'back');
  for (const p of [b, again, fresh]) p.ws.close();
});

test('other websites can not use the server', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { origin: 'https://example.com' });
  await assert.rejects(once(ws, 'open'));
});

test('buildings that are down, and mutes, are still there after the server has been away', async () => {
  const a = await join('aaaaaaaa5', 0, { room: 'k', ip: 'away' });
  a.send({ t: 'bld', l: [[9, 700, 0, 1, 0]] });
  await a.wait('bld');
  a.ws.close();
  await new Promise((r) => setTimeout(r, 300));
  process.kill(-srv.pid);
  await once(srv, 'exit');
  Object.assign(vars, { MUTE_MS: 60000, REBUILD_MS: 60000 });
  await up();
  const b = await join('bbbbbbbb5', 0, { room: 'k' });
  assert.deepEqual(b.w.blds, [[9, 700]]);
  b.send({ t: 'chat', text: 'you are stupid' });
  await b.wait('muted');
  b.ws.close();
  await new Promise((r) => setTimeout(r, 300));
  process.kill(-srv.pid);
  await once(srv, 'exit');
  await up();
  const c = await join('bbbbbbbb5', 0, { room: 'k' });
  assert.ok(c.w.muted > 30000);
  c.ws.close();
});
