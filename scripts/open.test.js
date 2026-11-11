import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { probe, run } from './open.js';

/** Starts a stub HTTP server on a random port. `kind` is 'studio', 'other', or 'plain'. */
async function stub(t, kind) {
  const server = createServer((req, res) => {
    if (kind === 'studio' && req.url === '/api/status') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ app: 'animation-studio', version: '0.0.0' }));
      return;
    }
    if (kind === 'other' && req.url === '/api/status') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ app: 'something-else', running: true }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((done) => server.close(done)));
  return server.address().port;
}

test('when the studio answers, nothing is spawned and the page opens', async (t) => {
  const port = await stub(t, 'studio');
  const calls = { spawn: 0, open: [], notify: [] };
  const result = await run({
    port,
    startServer: () => { calls.spawn++; },
    openPage: (url) => { calls.open.push(url); },
    notify: (msg) => { calls.notify.push(msg); },
  });
  assert.equal(result, 'opened');
  assert.equal(calls.spawn, 0);
  assert.deepEqual(calls.open, [`http://localhost:${port}/`]);
  assert.deepEqual(calls.notify, []);
});

test('when another program answers on /api/status without the studio app id, the run is refused', async (t) => {
  const port = await stub(t, 'other');
  const calls = { spawn: 0, open: [], notify: [] };
  const result = await run({
    port,
    startServer: () => { calls.spawn++; },
    openPage: (url) => { calls.open.push(url); },
    notify: (msg) => { calls.notify.push(msg); },
  });
  assert.equal(result, 'refused');
  assert.equal(calls.spawn, 0);
  assert.deepEqual(calls.open, []);
  assert.equal(calls.notify.length, 1);
  assert.match(calls.notify[0], new RegExp(`Port ${port} is in use`));
  assert.match(calls.notify[0], /PORT/);
});

test('a plain Node server on the port is refused and starts nothing', async (t) => {
  const port = await stub(t, 'plain');
  assert.equal(await probe(port), 'other');
  const calls = { spawn: 0, open: [], notify: [] };
  const result = await run({
    port,
    startServer: () => { calls.spawn++; },
    openPage: (url) => { calls.open.push(url); },
    notify: (msg) => { calls.notify.push(msg); },
  });
  assert.equal(result, 'refused');
  assert.equal(calls.spawn, 0);
  assert.deepEqual(calls.open, []);
  assert.match(calls.notify[0], new RegExp(`Port ${port} is in use`));
});

test('when nothing answers, the server is spawned once and the page opens after it answers', async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  let up = false;
  const calls = { spawn: 0, open: [], notify: [] };
  const result = await run({
    port,
    probePort: async () => (up ? 'studio' : 'none'),
    startServer: () => { calls.spawn++; up = true; },
    openPage: (url) => { calls.open.push(url); },
    notify: (msg) => { calls.notify.push(msg); },
    waitMs: 2000,
    pollMs: 50,
  });
  assert.equal(result, 'opened');
  assert.equal(calls.spawn, 1);
  assert.deepEqual(calls.open, [`http://localhost:${port}/`]);
  assert.deepEqual(calls.notify, []);
});

test('when the server never answers, the run times out and names npm run serve', async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const calls = { spawn: 0, open: [], notify: [] };
  const result = await run({
    port,
    probePort: async () => 'none',
    startServer: () => { calls.spawn++; },
    openPage: (url) => { calls.open.push(url); },
    notify: (msg) => { calls.notify.push(msg); },
    waitMs: 150,
    pollMs: 40,
  });
  assert.equal(result, 'timeout');
  assert.equal(calls.spawn, 1);
  assert.deepEqual(calls.open, []);
  assert.equal(calls.notify.length, 1);
  assert.match(calls.notify[0], /npm run serve/);
});

test('an unreachable status endpoint is treated as nothing answering until timeout', async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  assert.equal(await probe(port), 'none');
  const calls = { spawn: 0, open: [], notify: [] };
  const result = await run({
    port,
    startServer: () => { calls.spawn++; },
    openPage: (url) => { calls.open.push(url); },
    notify: (msg) => { calls.notify.push(msg); },
    waitMs: 150,
    pollMs: 40,
  });
  assert.equal(result, 'timeout');
  assert.equal(calls.spawn, 1);
  assert.deepEqual(calls.open, []);
  assert.match(calls.notify[0], /npm run serve/);
});
