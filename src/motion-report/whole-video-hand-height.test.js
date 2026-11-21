import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HAND_HEIGHT_SHARE_MAX, HAND_HEIGHT_SHARE_MIN } from '../scene/hand-asset.js';
import { scoreSceneGates } from './gates.js';

/** A scene that passes every other graded row, so only hand height can fail it. */
const PASSING = {
  drawingShare: 0.50,
  holdSeconds: 3,
  longestStallSeconds: 0.2,
  handOnScreenShare: 0.90,
  handCentroidSpeedP50: 2000,
  handCentroidSpeedP90: 4000,
  liftLessJumps: 0,
  characterFirst: /** @type {const} */ ('pass'),
  finalSsim: 0.99,
  speedSource: /** @type {const} */ ('handCentroid'),
};

/**
 * @param {number} height
 * @param {boolean | undefined} wholeVideo
 */
function heightResult(height, wholeVideo) {
  const rows = scoreSceneGates({
    ...PASSING,
    medianHandHeightShare: height,
    wholeVideo,
  });
  return rows.find((row) => row.id === 'medianHandHeightShare')?.result;
}

test('a whole video passes hand height from 43% to 66%', () => {
  assert.equal(heightResult(0.43, true), 'pass');
  assert.equal(heightResult(0.66, true), 'pass');
  assert.equal(heightResult(0.429, true), 'fail');
  assert.equal(heightResult(0.661, true), 'fail');
  // The approved full cut's own ends, 43.6% and 65.1%, sit inside the band.
  assert.equal(heightResult(0.436, true), 'pass');
  assert.equal(heightResult(0.651, true), 'pass');
});

test('a report that is not a whole video keeps 45–65%', () => {
  assert.equal(heightResult(0.449, false), 'fail');
  assert.equal(heightResult(0.45, false), 'pass');
  assert.equal(heightResult(0.65, false), 'pass');
  assert.equal(heightResult(0.651, false), 'fail');
  // Omitting the flag is the same band.
  assert.equal(heightResult(0.449, undefined), 'fail');
  assert.equal(heightResult(0.66, undefined), 'fail');
});

test('the hand-file intake check stays 45–65%', () => {
  assert.equal(HAND_HEIGHT_SHARE_MIN, 0.45);
  assert.equal(HAND_HEIGHT_SHARE_MAX, 0.65);
});
