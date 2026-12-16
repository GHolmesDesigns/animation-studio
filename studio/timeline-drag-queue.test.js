import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimelineDragQueue } from './timeline-drag-queue.js';

const target = { kind: 'scene-boundary', sceneId: 'scn_a', value: 1000, min: 0, max: 2000,
  offset: 0, minName: 'A', maxName: 'B' };

test('rapid gestures accumulate against the latest saved target in order', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let current = { projectId: 'cut', generation: 1, targets: [target] };
  const saved = [];
  const queue = createTimelineDragQueue({
    current: () => current, busy: () => false, blocked: () => false, status: () => {},
    async save(t, ticks) {
      saved.push(ticks);
      if (saved.length === 1) await gate;
      current = { ...current, targets: [{ ...t, value: ticks }] };
      return true;
    },
  });
  queue.enqueue(target, 1020);
  queue.enqueue(target, 1020);
  assert.deepEqual(saved, [1020]);
  release();
  await queue.settled();
  assert.deepEqual(saved, [1020, 1040]);
});

test('a refusal discards later gestures and history blocks new edits', async () => {
  let blocked = false;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const saved = [], status = [];
  const queue = createTimelineDragQueue({
    current: () => ({ projectId: 'cut', generation: 1, targets: [target] }),
    busy: () => false, blocked: () => blocked, status: (message) => status.push(message),
    async save(t, ticks) { saved.push(ticks); await gate; return false; },
  });
  queue.enqueue(target, 1020);
  queue.enqueue(target, 1020);
  blocked = true;
  queue.enqueue(target, 1020);
  release();
  await queue.settled();
  assert.deepEqual(saved, [1020]);
  assert.match(status[0], /being saved/);
});
