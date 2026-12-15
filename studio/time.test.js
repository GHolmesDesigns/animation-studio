import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICKS_PER_FRAME as engineFrame, TICKS_PER_SECOND as engineSecond } from '../src/scene/timeline.js';
import { formatClock, formatDifference, formatExportProgress, formatLength, formatMoment, formatPlayhead, parseTime, TICKS_PER_FRAME, TICKS_PER_SECOND } from './time.js';
import { saveSceneTiming, sceneTimingView } from './scene-timing.js';
import { saveObjectTiming } from './object-timing.js';

test('the shared clock displays moments, lengths and whole-second progress', () => {
  assert.equal(TICKS_PER_FRAME, engineFrame);
  assert.equal(TICKS_PER_SECOND, engineSecond);
  assert.equal(formatMoment(0), '0:00.00');
  assert.equal(formatMoment(20), '0:00.03');
  assert.equal(formatMoment(42), '0:00.07');
  assert.equal(formatMoment(35994), '0:59.99');
  assert.equal(formatMoment(36000), '1:00.00');
  assert.equal(formatMoment(3660 * 600), '61:00.00');
  assert.equal(formatLength(984), '1.64 s');
  assert.equal(formatClock(34480), '0:57');
  assert.equal(formatMoment(34460), '0:57.43');
  assert.equal(formatPlayhead(1723, 34480), '0:57.43 of 0:57');
  assert.equal(formatExportProgress(360, 1724), 'Exporting 0:12 of 0:57…');
  assert.equal(formatClock(72000), '2:00');
  assert.equal(formatDifference(1), '0.002 s');
});

test('typed times snap to frames while unchanged rounded values retain their ticks', () => {
  for (const raw of ['5.5', '5.5 s', '0:05.5']) assert.deepEqual(parseTime(raw), { ok: true, ticks: 3300 });
  assert.deepEqual(parseTime('0:00.03'), { ok: true, ticks: 20 });
  assert.deepEqual(parseTime('59.99'), { ok: true, ticks: 36000 });
  assert.deepEqual(parseTime('1:00'), { ok: true, ticks: 36000 });
  assert.deepEqual(parseTime('61:00.00'), { ok: true, ticks: 3660 * 600 });
  assert.deepEqual(parseTime('0:00.07', { originalTicks: 42 }), { ok: true, ticks: 42 });
  assert.deepEqual(parseTime('0.07 s', { originalTicks: 42, length: true }), { ok: true, ticks: 42 });
  for (const raw of ['abc', '-1', '0:75', '', '1:60', 'Infinity', '1e3']) {
    const result = parseTime(raw);
    assert.equal(result.ok, false, raw);
    assert.match(result.message, /5\.5 s/);
  }
  assert.deepEqual(parseTime('', { optional: true, length: true }), { ok: true, ticks: null });
  assert.equal(parseTime('0', { positive: true }).ok, false);
});

test('invalid starts and drawing times never post', async () => {
  const view = sceneTimingView({ scenes: [{ id: 's', cueTicks: 0, holdTicks: 0,
    objectCues: [{ layerId: 'l', cueTicks: 0, drawDurationTicks: null }] }] });
  let calls = 0;
  const fetch = async () => { calls++; throw new Error('unexpected write'); };
  for (const raw of ['abc', '-1', '0:75']) {
    for (const result of [await saveSceneTiming(fetch, 'p', 'cue', 's', raw, view),
      await saveObjectTiming(fetch, 'p', 'cue', 's', 'l', raw, view)]) {
      assert.equal(result.ok, false);
      assert.equal(result.posted, false);
      assert.equal(result.view, view);
      assert.match(result.message, /5\.5 s/);
    }
  }
  assert.equal(calls, 0);
});
