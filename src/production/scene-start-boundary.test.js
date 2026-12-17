// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposeTimings } from './propose.js';

/** @param {number} previousEnd @param {number} nextStart */
function boundary(previousEnd, nextStart) {
  const words = [
    { text: 'First', startTicks: 0, endTicks: 100 },
    { text: 'scene', startTicks: 100, endTicks: 200 },
    { text: 'ends', startTicks: 200, endTicks: previousEnd },
    { text: '[PAUSE]', startTicks: previousEnd, endTicks: nextStart },
    { text: 'Next', startTicks: nextStart, endTicks: nextStart + 100 },
    { text: 'scene', startTicks: nextStart + 100, endTicks: nextStart + 200 },
    { text: 'starts', startTicks: nextStart + 200, endTicks: nextStart + 300 },
  ];
  const plan = /** @type {any} */ ({
    schemaVersion: 1, id: 'boundary', name: 'Boundary', psd: 'a.psd', cells: 'cells',
    narration: 'voice.wav', scenes: [
      { id: '001', phrase: 'First scene ends' },
      { id: '002', phrase: 'Next scene starts' },
    ],
  });
  return proposeTimings({ plan, words, scenes: [{ id: '001', layers: [] }, { id: '002', layers: [] }] });
}

test('a 0.35 s gap keeps the previous sentence audible in its own scene', () => {
  const result = boundary(600, 810);
  assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
  if (!result.ok) return;
  assert.equal(result.proposal.scenes[1].cue.ticks, 600);
});

test('a boundary with enough silence retains the original 21-frame lead', () => {
  const result = boundary(600, 1200);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.proposal.scenes[1].cue.ticks, 780);
});

test('no frame between overlapping words refuses the scene and reports the gap', () => {
  const result = boundary(815, 810);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.errors[0].message, /Scene 002/);
  assert.match(result.errors[0].message, /gap.*-0\.008 s/i);
});

test('a gap too narrow for a frame refuses instead of rounding into speech', () => {
  const result = boundary(605, 610);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.errors[0].message, /gap.*0\.008 s/i);
});
