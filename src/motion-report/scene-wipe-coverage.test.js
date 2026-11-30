// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_REVEAL_DURATION_FRAMES } from '../project/reveal.js';
import { coverageCurve, summarizeCoverage } from './ink-coverage.js';
import { summarizeSceneVideo } from './video-metrics.js';
import { incomingWipeFramesForScene } from './scene-wipe.js';

/** @param {number} n */
function noHands(n) {
  return Array.from({ length: n }, () => ({
    hasHand: false,
    centroidX: null,
    centroidY: null,
    heightShare: null,
  }));
}

/**
 * Rising ink that finishes at `peak`, then holds. Hand-free throughout.
 * @param {number} frames
 * @param {number} peak
 */
function risingInk(frames, peak) {
  return Array.from({ length: frames }, (_, i) => {
    if (i < frames - 10) return Math.round((peak * (i + 1)) / (frames - 10));
    return peak;
  });
}

test('failing first: a fuller outgoing picture at wipe makes drawing share 0% before the fix', () => {
  // Reproduces C097's 0% rows: wipe frames show the previous finished picture,
  // which has more ink than any hand-free frame of the new scene.
  const wipe = DEFAULT_REVEAL_DURATION_FRAMES;
  const peak = 1_000;
  const outgoing = 2_000;
  const own = risingInk(60, peak);
  const contaminated = [...Array.from({ length: wipe }, () => outgoing), ...own];
  const hands = noHands(contaminated.length);

  // Without excluding the wipe, coverage is 100% at frame 0 and drawing collapses.
  const broken = summarizeSceneVideo(contaminated, hands, 64, 36);
  assert.equal(broken.drawStartFrame, 0);
  assert.equal(broken.drawEndFrame, 0);
  assert.equal(broken.drawingShare, 0);
  assert.equal(broken.handOnScreenShare, 0);
});

test('after an incoming wipe, drawing starts after the wipe and the share matches the scene alone', () => {
  const wipe = DEFAULT_REVEAL_DURATION_FRAMES;
  const peak = 1_000;
  const outgoing = 2_000;
  const own = risingInk(60, peak);
  // Solo scene of the same total length: empty wipe-length prefix, then the same drawing.
  const solo = [...Array.from({ length: wipe }, () => 0), ...own];
  const contaminated = [...Array.from({ length: wipe }, () => outgoing), ...own];
  const hands = noHands(contaminated.length);

  const alone = summarizeSceneVideo(solo, hands, 64, 36, { incomingWipeFrames: 0 });
  const afterWipe = summarizeSceneVideo(contaminated, hands, 64, 36, {
    incomingWipeFrames: wipe,
  });

  assert.ok(afterWipe.drawStartFrame >= wipe, `drawStart ${afterWipe.drawStartFrame}`);
  assert.equal(afterWipe.drawingShare, alone.drawingShare);
  assert.equal(afterWipe.drawStartFrame, alone.drawStartFrame);
  assert.equal(afterWipe.drawEndFrame, alone.drawEndFrame);
  assert.ok(afterWipe.drawingShare > 0);
});

test('an incoming picture fuller than the outgoing one still starts drawing after the wipe', () => {
  const wipe = DEFAULT_REVEAL_DURATION_FRAMES;
  const peak = 2_000;
  const outgoing = 500;
  const own = risingInk(60, peak);
  const contaminated = [...Array.from({ length: wipe }, () => outgoing), ...own];
  const afterWipe = summarizeSceneVideo(contaminated, noHands(contaminated.length), 64, 36, {
    incomingWipeFrames: wipe,
  });
  assert.ok(afterWipe.drawStartFrame >= wipe);
  assert.ok(afterWipe.drawingShare > 0);
  // Wipe frames must not set the fullest frame (max is the scene's own peak).
  const curve = coverageCurve(contaminated, noHands(contaminated.length).map((h) => !h.hasHand), {
    excludeLeadingFrames: wipe,
  });
  assert.ok(curve[wipe - 1] < 1, `wipe coverage ${curve[wipe - 1]} should be below full`);
  assert.ok(curve[curve.length - 1] >= 0.95);
});

test('a first scene, and a video with no wipe, keep the previous coverage numbers', () => {
  const peak = 800;
  const ink = risingInk(40, peak);
  const hands = noHands(ink.length);
  const before = summarizeCoverage(coverageCurve(ink, hands.map((h) => !h.hasHand)));
  const first = summarizeSceneVideo(ink, hands, 64, 36, { incomingWipeFrames: 0 });
  const noWipe = summarizeSceneVideo(ink, hands, 64, 36);
  assert.equal(first.drawingShare, before.drawingShare);
  assert.equal(first.drawStartFrame, before.drawStartFrame);
  assert.equal(first.drawEndFrame, before.drawEndFrame);
  assert.equal(noWipe.drawingShare, before.drawingShare);
  assert.equal(noWipe.drawStartFrame, before.drawStartFrame);
  assert.equal(noWipe.drawEndFrame, before.drawEndFrame);
});

test('incoming wipe frames follow the export: every scene after the first, never the first', () => {
  assert.equal(incomingWipeFramesForScene(0, 1), 0);
  assert.equal(incomingWipeFramesForScene(0, 8), 0);
  assert.equal(incomingWipeFramesForScene(1, 8), DEFAULT_REVEAL_DURATION_FRAMES);
  assert.equal(incomingWipeFramesForScene(7, 8), DEFAULT_REVEAL_DURATION_FRAMES);
  assert.equal(incomingWipeFramesForScene(1, 1), 0);
});
