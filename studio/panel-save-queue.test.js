import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPanelSaveQueue } from './panel-save-queue.js';
import { createTimelineDragQueue } from './timeline-drag-queue.js';

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

test('a panel edit waits for the current drag and blocks further drags until it saves', async () => {
  const dragGate = deferred(), panelGate = deferred();
  const target = { kind: 'scene-boundary', sceneId: 'scn_a', value: 1000, min: 0, max: 2000 };
  const events = [], notices = [];
  const panel = createPanelSaveQueue(() => drag.settled());
  const drag = createTimelineDragQueue({
    current: () => ({ projectId: 'cut', generation: 1, targets: [target] }),
    busy: () => false, blocked: () => panel.pending(), status: (message) => notices.push(message),
    async save() { events.push('drag'); await dragGate.promise; return true; },
  });
  drag.enqueue(target, 1020);
  const saved = panel.enqueue(async () => { events.push('panel'); await panelGate.promise; return 'saved'; });
  assert.equal(panel.pending(), true);
  drag.enqueue(target, 1040);
  assert.deepEqual(events, ['drag']);
  assert.match(notices[0], /being saved/);
  dragGate.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events, ['drag', 'panel']);
  assert.equal(panel.pending(), true);
  drag.enqueue(target, 1060);
  panelGate.resolve();
  assert.equal(await saved, 'saved');
  await panel.settled();
  assert.equal(panel.pending(), false);
  drag.enqueue(target, 1080);
  await drag.settled();
  assert.deepEqual(events, ['drag', 'panel', 'drag']);
});

test('a failed panel write releases the queue and later edits still save in order', async () => {
  const panel = createPanelSaveQueue(async () => {});
  const events = [];
  const first = panel.enqueue(async () => { events.push('first'); throw Error('refused'); });
  const second = panel.enqueue(async () => { events.push('second'); return 'saved'; });
  await assert.rejects(first, /refused/);
  assert.equal(await second, 'saved');
  await panel.settled();
  assert.deepEqual(events, ['first', 'second']);
  assert.equal(panel.pending(), false);
});
