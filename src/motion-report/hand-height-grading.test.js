import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreSceneGates } from './gates.js';
import { handHeightGradingForScene } from './hand-height-grading.js';
import { GATES, WHOLE_VIDEO_HAND_HEIGHT } from './targets.js';

const REFERENCE_CLOSING_HEIGHT = 0.580556;

test('only a whole-video closing scene uses the matched approved hand-height band', () => {
  const finalScene = handHeightGradingForScene({
    wholeVideo: true,
    sceneIndex: 7,
    sceneCount: 8,
    referenceHandHeight: REFERENCE_CLOSING_HEIGHT,
  });
  assert.equal(finalScene.referenceHandHeight, REFERENCE_CLOSING_HEIGHT);
  assert.equal(finalScene.band.min, REFERENCE_CLOSING_HEIGHT - 0.12);
  assert.equal(finalScene.band.max, REFERENCE_CLOSING_HEIGHT + 0.12);

  const earlierScene = handHeightGradingForScene({
    wholeVideo: true,
    sceneIndex: 6,
    sceneCount: 8,
    referenceHandHeight: REFERENCE_CLOSING_HEIGHT,
  });
  assert.equal(earlierScene.referenceHandHeight, null);
  assert.equal(earlierScene.band, WHOLE_VIDEO_HAND_HEIGHT);
});

test('the selected closing band includes C099 69.4444% and fails outside either inclusive edge', () => {
  const grading = handHeightGradingForScene({
    wholeVideo: true,
    sceneIndex: 7,
    sceneCount: 8,
    referenceHandHeight: REFERENCE_CLOSING_HEIGHT,
  });
  const rowsFor = (height) => scoreSceneGates({
    drawingShare: 0.5,
    holdSeconds: 3,
    longestStallSeconds: 0.2,
    handOnScreenShare: 0.9,
    medianHandHeightShare: height,
    handCentroidSpeedP50: 2000,
    handCentroidSpeedP90: 4000,
    handHeightBand: grading.band,
    handHeightReference: grading.referenceHandHeight ?? undefined,
  });
  const result = (height) => rowsFor(height)
    .find((row) => row.id === GATES.medianHandHeightShare.id)?.result;

  assert.equal(result(grading.band.min), 'pass');
  assert.equal(result(0.694444), 'pass');
  assert.equal(result(grading.band.max), 'pass');
  assert.equal(result(grading.band.min - 0.000001), 'fail');
  assert.equal(result(grading.band.max + 0.000001), 'fail');
  const row = rowsFor(0.694444).find((item) => item.id === GATES.medianHandHeightShare.id);
  assert.match(row?.note ?? '', /approved closing reference 58\.1%; ±12 pp band 46\.1%–70\.1%/);
});

test('unmatched or missing reference readings use established gates', () => {
  const wholeVideo = (referenceHandHeight) => handHeightGradingForScene({
    wholeVideo: true,
    sceneIndex: 7,
    sceneCount: 8,
    referenceHandHeight,
  });
  assert.equal(wholeVideo(null).band, WHOLE_VIDEO_HAND_HEIGHT);
  assert.equal(wholeVideo(Number.NaN).band, WHOLE_VIDEO_HAND_HEIGHT);
  assert.equal(wholeVideo(undefined).band, WHOLE_VIDEO_HAND_HEIGHT);

  const excerpt = handHeightGradingForScene({
    wholeVideo: false,
    sceneIndex: 0,
    sceneCount: 1,
    referenceHandHeight: REFERENCE_CLOSING_HEIGHT,
  });
  assert.equal(excerpt.referenceHandHeight, null);
  assert.equal(excerpt.band, GATES.medianHandHeightShare);
});

test('a reference band is bounded to the possible hand-height share', () => {
  const low = handHeightGradingForScene({
    wholeVideo: true, sceneIndex: 0, sceneCount: 1, referenceHandHeight: 0.04,
  });
  const high = handHeightGradingForScene({
    wholeVideo: true, sceneIndex: 0, sceneCount: 1, referenceHandHeight: 0.96,
  });
  assert.equal(low.band.min, 0);
  assert.equal(high.band.max, 1);
});
