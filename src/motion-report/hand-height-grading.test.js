import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreSceneGates } from './gates.js';
import { handHeightGradingForScene } from './hand-height-grading.js';
import { runMotionReport } from './index.js';
import { GATES, WHOLE_VIDEO_HAND_HEIGHT } from './targets.js';
import {
  BOXES, BLANK_FRAMES, DRAW_FRAMES, H, HOLD_FRAMES, W, buildSceneCut, drawFrames,
  encodeFrames, holdFrames, pictureRgb, saveWholeVideoProject,
} from './testing/whole-video-fixture.js';

const REFERENCE_CLOSING_HEIGHT = 0.580556;
/** The approved Flagship cut's Scene 005, which it draws below the 43% floor. */
const REFERENCE_LOW_HEIGHT = 0.336111;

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

/** @param {{ band: any, referenceHandHeight: number | null, referenceRule: any }} grading */
const heightRowFor = (grading) => (height) => scoreSceneGates({
  drawingShare: 0.5,
  holdSeconds: 3,
  longestStallSeconds: 0.2,
  handOnScreenShare: 0.9,
  medianHandHeightShare: height,
  handCentroidSpeedP50: 2000,
  handCentroidSpeedP90: 4000,
  wholeVideo: true,
  handHeightBand: grading.band,
  handHeightReference: grading.referenceHandHeight ?? undefined,
  handHeightReferenceRule: grading.referenceRule ?? undefined,
}).find((row) => row.id === GATES.medianHandHeightShare.id);

test('a scene the approved cut draws below the floor has its minimum lowered 12 points under that scene', () => {
  const grading = handHeightGradingForScene({
    wholeVideo: true,
    sceneIndex: 4,
    sceneCount: 6,
    referenceHandHeight: REFERENCE_LOW_HEIGHT,
  });
  assert.equal(grading.referenceHandHeight, REFERENCE_LOW_HEIGHT);
  assert.equal(grading.band.min, REFERENCE_LOW_HEIGHT - 0.12);
  assert.equal(grading.band.max, WHOLE_VIDEO_HAND_HEIGHT.max);

  const row = heightRowFor(grading);
  assert.equal(row(grading.band.min)?.result, 'pass');
  assert.equal(row(grading.band.min - 0.000001)?.result, 'fail');
  assert.equal(row(0.66)?.result, 'pass');
  assert.equal(row(0.660001)?.result, 'fail');
  // Scene 005 with its approved layout, as C155 measured it.
  assert.equal(row(0.411111)?.result, 'pass');
  assert.equal(
    row(0.411111)?.note,
    'approved reference 33.6% is below the 43.0% floor; minimum lowered to 12 pp under it, band 21.6%–66.0%',
  );
});

test('a low approved scene never fails a hand height that 43–66% passes', () => {
  // The accepted Brightwell cut: approved scene 002 reads 37.5%, the cut 51.8%.
  const brightwell = handHeightGradingForScene({
    wholeVideo: true, sceneIndex: 1, sceneCount: 8, referenceHandHeight: 0.375,
  });
  assert.equal(heightRowFor(brightwell)(0.518056)?.result, 'pass');
  for (const reference of [0, 0.1, REFERENCE_LOW_HEIGHT, 0.429999]) {
    const { band } = handHeightGradingForScene({
      wholeVideo: true, sceneIndex: 1, sceneCount: 8, referenceHandHeight: reference,
    });
    assert.ok((band.min ?? 1) <= WHOLE_VIDEO_HAND_HEIGHT.min, `min for ${reference}`);
    assert.ok((band.min ?? -1) >= 0, `bounded for ${reference}`);
    assert.equal(band.max, WHOLE_VIDEO_HAND_HEIGHT.max);
  }
});

test('only a reference below the floor moves a scene that is not the closing one', () => {
  const inner = (referenceHandHeight, wholeVideo = true) => handHeightGradingForScene({
    wholeVideo, sceneIndex: 4, sceneCount: 6, referenceHandHeight,
  });
  assert.equal(inner(0.429999).band.min, 0.429999 - 0.12);
  for (const atOrAbove of [0.43, 0.595833, 0.7]) {
    assert.equal(inner(atOrAbove).band, WHOLE_VIDEO_HAND_HEIGHT);
    assert.equal(inner(atOrAbove).referenceHandHeight, null);
  }
  for (const unusable of [null, undefined, Number.NaN]) {
    assert.equal(inner(unusable).band, WHOLE_VIDEO_HAND_HEIGHT);
  }
  assert.equal(inner(REFERENCE_LOW_HEIGHT, false).band, GATES.medianHandHeightShare);
  assert.equal(inner(REFERENCE_LOW_HEIGHT, false).referenceHandHeight, null);
});

test('a closing scene below the floor keeps the closing-scene rule and its note', () => {
  const grading = handHeightGradingForScene({
    wholeVideo: true, sceneIndex: 5, sceneCount: 6, referenceHandHeight: REFERENCE_LOW_HEIGHT,
  });
  assert.equal(grading.band.min, REFERENCE_LOW_HEIGHT - 0.12);
  assert.equal(grading.band.max, REFERENCE_LOW_HEIGHT + 0.12);
  assert.equal(heightRowFor(grading)(0.6)?.result, 'fail');
  assert.equal(
    heightRowFor(grading)(0.4)?.note,
    'approved closing reference 33.6%; ±12 pp band 21.6%–45.6%',
  );
});

/**
 * A 180-row frame with a skin-colored hand rising `heightPx` rows from the
 * bottom edge, left of nothing the segment draws.
 */
function withHand(rgb, x0, heightPx) {
  for (let y = H - heightPx; y < H; y += 1) {
    for (let x = x0; x < x0 + 40; x += 1) rgb.set([220, 170, 140], (y * W + x) * 3);
  }
  return rgb;
}

/** Each scene draws its box with a hand of its own height, then holds without one. */
function encodeHandCut(path, scenes) {
  const frames = [];
  for (const { box, handX, handPx } of scenes) {
    frames.push(...holdFrames(pictureRgb([], 0), BLANK_FRAMES));
    frames.push(...drawFrames([box], DRAW_FRAMES).map((frame) => withHand(frame, handX, handPx)));
    frames.push(...holdFrames(pictureRgb([box], 1), HOLD_FRAMES));
  }
  encodeFrames(path, frames);
}

test('a whole-video report grades only the low approved scene and the closing scene against the reference', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hand-height-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const scenes = [
    { id: '001', boxes: [BOXES.a] }, { id: '002', boxes: [BOXES.b] }, { id: '003', boxes: [BOXES.c] },
  ];
  const cut = buildSceneCut({ dir, scenes });
  const hands = (heights) => scenes.map((scene, index) => (
    { box: scene.boxes[0], handX: [140, 240, 40][index], handPx: heights[index] }
  ));
  // Production: 40%, 40% and 56% of the frame. Approved: 33%, 56% and 56%.
  encodeHandCut(cut.videoPath, hands([72, 72, 100]));
  const referencePath = join(dir, 'approved.mp4');
  encodeHandCut(referencePath, hands([60, 100, 100]));
  const projectPath = saveWholeVideoProject({
    dir: join(dir, 'p'),
    fixtureScene: join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'motion-report', 'scene'),
    sceneIds: ['001', '002', '003'],
    narrationFrames: cut.frames,
  });
  const run = await runMotionReport({
    videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir,
    projectPath, referencePath, outDir: join(dir, 'out'), wholeVideo: true,
  });
  assert.equal(run.ok, true, JSON.stringify(run.ok ? null : run.errors));
  if (!run.ok) return;
  const report = /** @type {any} */ (run.json);
  assert.deepEqual(
    report.reference.scenes.map((row) => Math.round(row.referenceMeasures.medianHandHeightShare * 100)),
    [33, 56, 56],
  );
  const rows = report.scenes.map((scene) => scene.gates.find((g) => g.id === 'medianHandHeightShare'));
  assert.deepEqual(rows.map((row) => row.result), ['pass', 'fail', 'pass']);
  assert.match(rows[0].note, /^approved reference 33\.\d% is below the 43\.0% floor; minimum lowered to 12 pp under it, band 21\.\d%–66\.0%$/);
  assert.doesNotMatch(rows[1].note ?? '', /approved/);
  assert.match(rows[2].note, /^approved closing reference 55\.\d%; ±12 pp band 43\.\d%–67\.\d%$/);
});
