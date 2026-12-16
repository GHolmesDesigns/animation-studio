import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimingWriteBarrier } from './timing-write-barrier.js';

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

test('matching waits for both panel and drag writes and blocks new timing edits until complete', async () => {
  const panel = deferred(), drag = deferred(), match = deferred();
  const events = [];
  const barrier = createTimingWriteBarrier({ panel: () => panel.promise, drag: () => drag.promise });
  const result = barrier.run(4, async () => { events.push('match'); await match.promise; });
  assert.equal(barrier.isActive(4), true);
  assert.equal(await barrier.run(4, async () => { events.push('duplicate'); }), false);
  panel.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events, []);
  drag.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events, ['match']);
  assert.equal(barrier.isActive(4), true);
  match.resolve();
  assert.equal(await result, true);
  assert.equal(barrier.isActive(4), false);
});

test('a failed match releases the timing barrier for the same project', async () => {
  const barrier = createTimingWriteBarrier({ panel: async () => {}, drag: async () => {} });
  await assert.rejects(barrier.run(2, async () => { throw Error('refused'); }), /refused/);
  assert.equal(barrier.isActive(2), false);
});
