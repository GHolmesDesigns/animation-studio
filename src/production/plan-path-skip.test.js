import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NON_PEN_REVEAL_MODES, planNonPenReveal } from './plan-path-skip.js';

test('planNonPenReveal returns wipe, fade or pop and ignores draw or a missing reveal', () => {
  assert.deepEqual(planNonPenReveal({
    desk: { reveal: { mode: 'wipe', direction: 'left-to-right' } },
  }, 'desk'), { mode: 'wipe', direction: 'left-to-right' });
  assert.deepEqual(planNonPenReveal({
    logo: { reveal: { mode: 'fade' } },
  }, 'logo'), { mode: 'fade' });
  assert.deepEqual(planNonPenReveal({
    title: { reveal: { mode: 'pop' } },
  }, 'title'), { mode: 'pop' });
  assert.equal(planNonPenReveal({
    head: { reveal: { mode: 'draw' } },
  }, 'head'), null);
  assert.equal(planNonPenReveal({ head: { character: true } }, 'head'), null);
  assert.equal(planNonPenReveal(undefined, 'head'), null);
  assert.deepEqual([...NON_PEN_REVEAL_MODES], ['wipe', 'fade', 'pop']);
});
