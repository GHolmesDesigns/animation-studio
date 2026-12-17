import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyEditorTask } from './editor-task-results.mjs';

const known = new Set([2, 3]);
const classify = (id, visibilityFailures, error = null) =>
  classifyEditorTask({ id, visibilityFailures, error }, known);

test('a listed task with only clipped controls is a known failure', () => {
  assert.deepEqual(classify(2, 1), { pass: false, known: true, stale: false, unexpected: false });
});

test('a saved-value error is unexpected even when a listed task also has clipped controls', () => {
  assert.deepEqual(classify(2, 1, 'Saved value is wrong'), {
    pass: false, known: false, stale: false, unexpected: true,
  });
});

test('an action error in a listed task remains unexpected without clipped controls', () => {
  assert.deepEqual(classify(3, 0, 'Action failed'), {
    pass: false, known: false, stale: false, unexpected: true,
  });
  assert.equal(classify(3, 0, '').unexpected, true, 'An empty error message is still an error');
});

test('a listed task that passes must be removed from the known failures', () => {
  assert.deepEqual(classify(3, 0), { pass: true, known: false, stale: true, unexpected: false });
});

test('a new visibility failure is unexpected', () => {
  assert.deepEqual(classify(4, 1), { pass: false, known: false, stale: false, unexpected: true });
});
