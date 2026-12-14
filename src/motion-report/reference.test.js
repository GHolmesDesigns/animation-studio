import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  decideMatch, isSteadyFrame, measureWindowsFromBlanks, referenceSegments, runMotionReport,
  BLANK_SCENE_MAX_DISTANCE_FRAMES, REFERENCE_MATCH_MARGIN, REFERENCE_MATCH_OVERLAP_MARGIN,
} from './index.js';
import {
  BOXES, buildSceneCut, drawFrames, encodeCut, encodeFrames, holdFrames, H, HOLD_FRAMES, pictureRgb,
  solidRgb, W, WIPE_FRAMES, wipeFrames, DRAW_FRAMES, SEGMENT_FRAMES,
} from './testing/whole-video-fixture.js';
import { resolveBinary } from '../project/export-ffmpeg.js';

// C069: --reference puts an approved cut beside the video. It is read only:
// it never sets a result. The production here is a three-scene cut (scenes
// 001-003 drawing boxes a, b, c), run without a project.

const SCENES = [{ id: '001', boxes: [BOXES.a] }, { id: '002', boxes: [BOXES.b] }, { id: '003', boxes: [BOXES.c] }];

/** A temp folder removed after the test. */
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'reference-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('the reference finds its blank runs, matches each segment to its still, prints the start differences and baselines, and sets no result', async (t) => {
  const dir = temp(t);
  const cut = buildSceneCut({ dir, scenes: SCENES });
  // The reference opens on an empty segment, so its blank page runs 66 frames
  // and scenes 002 and 003 start 60 frames later than in the production.
  const referencePath = join(dir, 'approved.mp4');
  encodeCut(referencePath, [[], [BOXES.a], [BOXES.b], [BOXES.c]]);
  const base = { videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir };
  const withRef = await runMotionReport({ ...base, outDir: join(dir, 'with'), referencePath });
  assert.equal(withRef.ok, true, JSON.stringify(withRef.ok ? null : withRef.errors));
  if (!withRef.ok) return;
  const reference = /** @type {any} */ (withRef.json).reference;
  assert.equal(reference.path, 'approved.mp4');
  assert.equal(reference.frameCount, 4 * SEGMENT_FRAMES);
  assert.deepEqual(reference.blankRuns, [{ startFrame: 0, endFrame: 65 }, { startFrame: 120, endFrame: 125 }, { startFrame: 180, endFrame: 185 }]);
  assert.deepEqual(reference.segments.map((/** @type {any} */ s) => [s.index, s.startFrame, s.endFrame, s.finalFrame, s.match, s.reason]), [
    [0, 0, 120, 119, '001', 'matched'],
    [1, 120, 180, 179, '002', 'matched'],
    [2, 180, 240, 239, '003', 'matched'],
  ]);
  assert.ok(reference.segments.every((/** @type {any} */ s) => s.margin >= REFERENCE_MATCH_MARGIN));
  assert.deepEqual(reference.scenes.map((/** @type {any} */ s) => [s.id, s.segment, s.referenceStartFrame, s.productionStartFrame, s.differenceFrames]), [
    ['001', 0, 0, 0, 0], ['002', 1, 120, 60, -60], ['003', 2, 180, 120, -60],
  ]);
  // The baseline is the same measures on the reference segment.
  assert.deepEqual(Object.keys(reference.scenes[0].referenceMeasures).sort(), [
    'drawingShare', 'handCentroidSpeedP50', 'handCentroidSpeedP90', 'handOnScreenShare', 'holdSeconds', 'longestStallSeconds', 'medianHandHeightShare',
  ]);
  assert.equal(reference.scenes[1].referenceMeasures.holdSeconds, /** @type {any} */ (withRef.json).scenes[1].video.holdSeconds);
  assert.deepEqual([reference.unmatchedSegments, reference.stillsMatchedMoreThanOnce, reference.unmatchedScenes], [[], [], []]);

  // Every result field is the same as without --reference.
  const without = await runMotionReport({ ...base, outDir: join(dir, 'without') });
  assert.equal(without.ok, true);
  const plain = JSON.parse(readFileSync(join(dir, 'without', 'motion-report.json'), 'utf8'));
  const { reference: kept, ...rest } = JSON.parse(readFileSync(join(dir, 'with', 'motion-report.json'), 'utf8'));
  assert.ok(kept);
  assert.deepEqual(rest, plain);
  const md = readFileSync(join(dir, 'with', 'motion-report.md'), 'utf8');
  const plainMd = readFileSync(join(dir, 'without', 'motion-report.md'), 'utf8');
  assert.equal(md.startsWith(plainMd.slice(0, -1)), true, 'the reference section is added after the report');
  const section = md.slice(plainMd.length - 1);
  assert.match(section, /## Approved-cut reference\n\nReference: `approved\.mp4`, 240 frames\. It is read only and sets no result/);
  assert.match(section, /\| 002 \| 120 \| 60 \| -60 \|  \|/);
  assert.match(section, /\| 002 \| reference \(segment 1\) \|/);
});

test('a 5:4 approved-video reference matches at native size and remains read-only', async (t) => {
  const dir = temp(t);
  const cut = buildSceneCut({ dir, scenes: SCENES });
  const width = 1350;
  const height = 1080;
  const ffmpeg = resolveBinary('ffmpeg');
  assert.ok(ffmpeg, 'ffmpeg is required for the 5:4 reference fixture');
  const videoPath = join(dir, 'approved-5x4.mp4');
  const scaledVideo = spawnSync(ffmpeg, [
    '-y', '-v', 'error', '-i', cut.videoPath, '-vf', `scale=${width}:${height}:flags=neighbor`,
    '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', videoPath,
  ], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  assert.equal(scaledVideo.status, 0, scaledVideo.stderr);
  const stillsDir = join(dir, 'stills-5x4');
  mkdirSync(stillsDir);
  for (const scene of SCENES) {
    const scaledStill = spawnSync(ffmpeg, [
      '-y', '-v', 'error', '-i', join(cut.stillsDir, `${scene.id}.png`),
      '-vf', `scale=${width}:${height}:flags=neighbor`, join(stillsDir, `${scene.id}.png`),
    ], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    assert.equal(scaledStill.status, 0, scaledStill.stderr);
  }
  const before = createHash('sha256').update(readFileSync(videoPath)).digest('hex');
  const report = await runMotionReport({
    videoPath,
    scenesPath: cut.scenesPath,
    stillsDir,
    outDir: join(dir, 'report'),
    referencePath: videoPath,
  });
  assert.equal(report.ok, true, JSON.stringify(report.ok ? null : report.errors));
  if (!report.ok) return;
  assert.deepEqual([report.json.reference.width, report.json.reference.height], [width, height]);
  assert.deepEqual(
    report.json.reference.segments.map((segment) => [segment.match, segment.reason]),
    [['001', 'matched'], ['002', 'matched'], ['003', 'matched']],
  );
  const after = createHash('sha256').update(readFileSync(videoPath)).digest('hex');
  assert.equal(after, before, 'the approved reference must not be modified');
});

test('a segment that matches no still, and a still that two segments match, are listed, not guessed', async (t) => {
  const dir = temp(t);
  const cut = buildSceneCut({ dir, scenes: SCENES });
  // Segments: a, a again, b and c together (no clear match), c.
  const referencePath = join(dir, 'approved.mp4');
  encodeCut(referencePath, [[BOXES.a], [BOXES.a], [BOXES.b, BOXES.c], [BOXES.c]]);
  const r = await runMotionReport({ videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir, outDir: join(dir, 'out'), referencePath });
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  if (!r.ok) return;
  const reference = /** @type {any} */ (r.json).reference;
  assert.deepEqual(reference.segments.map((/** @type {any} */ s) => [s.index, s.match, s.reason]), [
    [0, '001', 'still-matched-more-than-once'],
    [1, '001', 'still-matched-more-than-once'],
    [2, null, 'no-clear-match'],
    [3, '003', 'matched'],
  ]);
  assert.ok(reference.segments[2].margin < REFERENCE_MATCH_MARGIN);
  assert.deepEqual(reference.stillsMatchedMoreThanOnce, [{ scene: '001', segments: [0, 1] }]);
  assert.deepEqual(reference.unmatchedSegments, [2]);
  assert.deepEqual(reference.unmatchedScenes, ['001', '002']);
  assert.deepEqual(reference.scenes.map((/** @type {any} */ s) => [s.id, s.segment, s.differenceFrames, s.note]), [
    ['001', null, null, "segments 0 and 1 both matched this scene's still"],
    ['002', null, null, "no reference segment matched this scene's still"],
    ['003', 3, 120 - 180, null],
  ]);
  const md = readFileSync(join(dir, 'out', 'motion-report.md'), 'utf8');
  assert.match(md, /Listed, not guessed: segments with no match: 2; still 001 matched by segments 0 and 1; scenes with no reference segment: 001, 002\./);
  assert.match(md, /\| 2 \| 120–179 \| 179 \| .* \| —, no clear match \(margin 0\.0\d\d\) \|/);
});

test('reference rules: segments start at blank runs, the finished picture is the last steady frame, and a match needs a margin', () => {
  assert.deepEqual(referenceSegments([{ startFrame: 133, endFrame: 140 }, { startFrame: 403, endFrame: 415 }], 600), [
    { startFrame: 0, endFrame: 133, blank: null },
    { startFrame: 133, endFrame: 403, blank: { startFrame: 133, endFrame: 140 } },
    { startFrame: 403, endFrame: 600, blank: { startFrame: 403, endFrame: 415 } },
  ]);
  assert.deepEqual(referenceSegments([], 50), [{ startFrame: 0, endFrame: 50, blank: null }]);

  // Ten frames within 0.5% of the last one, and not a blank page.
  const dark = [0, 0, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1003, 1004, 1000, 990, 500, 0];
  assert.equal(isSteadyFrame(dark, 11), true);
  assert.equal(isSteadyFrame(dark, 10), false, 'only nine frames since the page was blank');
  assert.equal(isSteadyFrame(dark, 12), false, 'a 1% drop: the erase has started');
  assert.equal(isSteadyFrame(dark, 13), false);
  assert.equal(isSteadyFrame(new Array(12).fill(0), 11), false, 'a blank page is not a picture');

  const scored = (/** @type {number[]} */ gains) => gains.map((gain, i) => ({ scene: `00${i}`, ssim: 0.5, gain }));
  assert.deepEqual(decideMatch(scored([0.08, -0.2, 0.02])).match, '000');
  assert.equal(decideMatch(scored([0.08, -0.2, 0.04])).reason, 'no-clear-match');
  assert.equal(decideMatch(scored([0.3])).reason, 'too-few-stills');
});

test("a blank run counts as a scene's page clear only within 45 frames of its start (C069)", () => {
  assert.equal(BLANK_SCENE_MAX_DISTANCE_FRAMES, 45);
  const scenes = (/** @type {Array<[string, number, number]>} */ list) => list.map(([id, startFrame, endFrame]) => ({ id, startFrame, endFrame }));
  // C066's cue D probe: only frame 0 has a blank page. Scenes 004 and 005 used
  // to borrow it; now each is measured from its own start.
  const cueD = measureWindowsFromBlanks(scenes([['003', 0, 417], ['004', 417, 753], ['005', 753, 986]]), [{ startFrame: 0, endFrame: 9 }], 986);
  assert.deepEqual(cueD.map((w) => [w.id, w.measureStartFrame, w.measureEndFrame, w.blankStartFrame]), [
    ['003', 0, 417, 0], ['004', 417, 753, null], ['005', 753, 986, null],
  ]);
  // The approved excerpt keeps every pairing: 27, 15 and 12 frames away.
  const excerpt = measureWindowsFromBlanks(
    scenes([['003', 0, 396], ['004', 396, 690], ['005', 690, 986]]),
    [{ startFrame: 27, endFrame: 39 }, { startFrame: 381, endFrame: 394 }, { startFrame: 702, endFrame: 719 }, { startFrame: 971, endFrame: 985 }],
    986,
  );
  assert.deepEqual(excerpt.map((w) => [w.measureStartFrame, w.measureEndFrame, w.blankStartFrame]), [[27, 381, 27], [381, 702, 381], [702, 971, 702]]);
  // 45 frames away still counts; 46 does not.
  const at = (/** @type {number} */ blank) => measureWindowsFromBlanks(scenes([['001', 100, 300]]), [{ startFrame: blank, endFrame: blank + 6 }], 300)[0].blankStartFrame;
  assert.deepEqual([at(55), at(145), at(54), at(146)], [55, 145, null, null]);
  // A scene with no page clear of its own ends the window before it.
  const mixed = measureWindowsFromBlanks(scenes([['001', 0, 200], ['002', 200, 400], ['003', 400, 600]]), [{ startFrame: 0, endFrame: 6 }, { startFrame: 395, endFrame: 401 }], 600);
  assert.deepEqual(mixed.map((w) => [w.id, w.measureStartFrame, w.measureEndFrame]), [['001', 0, 200], ['002', 200, 395], ['003', 395, 600]]);
});

/** A finished picture plus a left-edge mark, so a left-to-right wipe changes pixels on its first frame. */
function marked(boxes, y0) {
  const rgb = pictureRgb(boxes, 1);
  for (let y = y0; y < y0 + 36 && y < 180; y += 1) {
    for (let x = 0; x < 24 && x < W; x += 1) {
      const i = (y * W + x) * 3;
      rgb[i] = 20;
      rgb[i + 1] = 20;
      rgb[i + 2] = 20;
    }
  }
  return rgb;
}

/** Reference-only gray paper, uniform resize and translation, plus a stationary corner logo. */
function movedOnGrayPaper(rgb, { scale = 1.15, dx = 0.08, dy = -0.05 } = {}) {
  const out = Buffer.alloc(W * H * 3, 220);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const sx = Math.round(((x - W / 2 - dx * W) / scale) + W / 2);
      const sy = Math.round(((y - H / 2 - dy * H) / scale) + H / 2);
      if (sx < 0 || sx >= W || sy < 0 || sy >= H) continue;
      const si = (sy * W + sx) * 3;
      const di = (y * W + x) * 3;
      if (rgb[si] < 240) out.set(rgb.subarray(si, si + 3), di);
    }
  }
  // Small logo remains at the same screen location while the drawing moves.
  for (let y = 4; y < 18; y += 1) {
    for (let x = W - 25; x < W - 5; x += 1) {
      const i = (y * W + x) * 3;
      out[i] = 25;
      out[i + 1] = 25;
      out[i + 2] = 25;
    }
  }
  return out;
}

function onGrayPaper(rgb) {
  const out = Buffer.from(rgb);
  for (let p = 0; p < out.length; p += 3) {
    if (out[p] === 255 && out[p + 1] === 255 && out[p + 2] === 255) {
      out[p] = 220;
      out[p + 1] = 220;
      out[p + 2] = 220;
    }
  }
  return out;
}

function unrelatedPicture() {
  const out = solidRgb();
  for (let i = 0; i < 120; i += 1) {
    for (const [x, y] of [[80 + i, 40 + Math.floor(i / 2)], [80 + i, 130 - Math.floor(i / 2)]]) {
      const p = (y * W + x) * 3;
      out[p] = 10; out[p + 1] = 10; out[p + 2] = 10;
    }
  }
  return out;
}

test('the reference matches a moved, resized drawing on gray paper with a fixed corner logo', async (t) => {
  const dir = temp(t);
  const cut = buildSceneCut({ dir, scenes: SCENES });
  const finished = movedOnGrayPaper(pictureRgb([BOXES.b], 1));
  const referencePath = join(dir, 'moved-gray.mp4');
  encodeFrames(referencePath, [
    ...holdFrames(solidRgb(220), 6),
    ...drawFrames([BOXES.b]).map(onGrayPaper),
    ...holdFrames(finished, HOLD_FRAMES),
  ]);
  const r = await runMotionReport({
    videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir,
    outDir: join(dir, 'out'), referencePath,
  });
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  if (!r.ok) return;
  const reference = /** @type {any} */ (r.json).reference;
  assert.deepEqual(reference.segments.map((/** @type {any} */ s) => s.match), ['002'], JSON.stringify(reference.segments[0]));
  assert.ok(reference.segments[0].candidates[0].overlap >= 0.12);
  assert.ok(reference.segments[0].measures.drawingShare > 0);
  assert.equal(reference.rule.paperInkMarginLuma, 12);
  assert.equal(reference.rule.matchMinOverlap, 0.12);
});

test('registered overlap selects the moved still when raw gain favors a similar picture', () => {
  const result = decideMatch([
    { scene: '001', gain: 0.8, ssim: 0.9, overlap: 0.18 },
    { scene: '002', gain: 0.75, ssim: 0.85, overlap: 0.5 },
    { scene: '003', gain: 0.2, ssim: 0.3, overlap: 0.3 },
  ]);
  assert.equal(result.match, '002');
  assert.equal(result.reason, 'matched');
  assert.ok((result.margin ?? 0) >= REFERENCE_MATCH_OVERLAP_MARGIN);
});

test('an unrelated picture stays listed and unmatched after reference registration', async (t) => {
  const dir = temp(t);
  const cut = buildSceneCut({ dir, scenes: SCENES });
  const referencePath = join(dir, 'unrelated.mp4');
  encodeFrames(referencePath, [
    ...holdFrames(solidRgb(), 6),
    ...holdFrames(unrelatedPicture(), HOLD_FRAMES),
  ]);
  const r = await runMotionReport({
    videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir,
    outDir: join(dir, 'out'), referencePath,
  });
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  if (!r.ok) return;
  const reference = /** @type {any} */ (r.json).reference;
  assert.equal(reference.segments[0].match, null);
  assert.equal(reference.segments[0].reason, 'no-clear-match');
  assert.deepEqual(reference.unmatchedSegments, [0]);
});

test('a wipe between scenes, with no blank page, starts the next scene at the wipe\'s first frame (C092)', async (t) => {
  const dir = temp(t);
  const cut = buildSceneCut({ dir, scenes: SCENES });
  // The mark sits on the left edge, where the wipe arrives first. Each scene's mark
  // is at a different height so the first wipe frame replaces one picture with the next.
  const a = marked([BOXES.a], 0);
  const b = marked([BOXES.b], 72);
  const c = marked([BOXES.c], 144);
  const referencePath = join(dir, 'approved.mp4');
  const startB = DRAW_FRAMES + HOLD_FRAMES;
  const startC = startB + WIPE_FRAMES + HOLD_FRAMES;
  encodeFrames(referencePath, [
    ...drawFrames([BOXES.a]),
    ...holdFrames(a, HOLD_FRAMES),
    ...wipeFrames(a, b),
    ...holdFrames(b, HOLD_FRAMES),
    ...wipeFrames(b, c),
    ...holdFrames(c, HOLD_FRAMES),
  ]);
  const r = await runMotionReport({
    videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir, outDir: join(dir, 'out'), referencePath,
  });
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  if (!r.ok) return;
  const reference = /** @type {any} */ (r.json).reference;
  assert.deepEqual(reference.blankRuns, []);
  assert.deepEqual(reference.segments.map((/** @type {any} */ s) => [s.match, s.began, s.startFrame, s.reason]), [
    ['001', 'video-start', 0, 'matched'],
    ['002', 'picture-change', startB, 'matched'],
    ['003', 'picture-change', startC, 'matched'],
  ]);
  assert.deepEqual(reference.scenes.map((/** @type {any} */ s) => [s.id, s.referenceStartFrame]), [
    ['001', 0], ['002', startB], ['003', startC],
  ]);
  const md = readFileSync(join(dir, 'out', 'motion-report.md'), 'utf8');
  assert.match(md, /\| 1 \| .* \| picture-change \|/);
  assert.match(md, /\| 2 \| .* \| picture-change \|/);
});

test('a hard cut between scenes, with no blank page, starts the next scene on the cut frame (C092)', async (t) => {
  const dir = temp(t);
  const cut = buildSceneCut({ dir, scenes: SCENES });
  const a = pictureRgb([BOXES.a], 1);
  const b = pictureRgb([BOXES.b], 1);
  const c = pictureRgb([BOXES.c], 1);
  const referencePath = join(dir, 'approved.mp4');
  const startB = DRAW_FRAMES + HOLD_FRAMES;
  const startC = startB + HOLD_FRAMES;
  encodeFrames(referencePath, [
    ...drawFrames([BOXES.a]),
    ...holdFrames(a, HOLD_FRAMES),
    ...holdFrames(b, HOLD_FRAMES),
    ...holdFrames(c, HOLD_FRAMES),
  ]);
  const r = await runMotionReport({
    videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir, outDir: join(dir, 'out'), referencePath,
  });
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  if (!r.ok) return;
  const reference = /** @type {any} */ (r.json).reference;
  assert.deepEqual(reference.blankRuns, []);
  assert.deepEqual(reference.segments.map((/** @type {any} */ s) => [s.match, s.began, s.startFrame, s.reason]), [
    ['001', 'video-start', 0, 'matched'],
    ['002', 'picture-change', startB, 'matched'],
    ['003', 'picture-change', startC, 'matched'],
  ]);
});

test('an opening picture that matches no still is listed, and scene 001 starts where it starts to go (C092)', async (t) => {
  const dir = temp(t);
  const cut = buildSceneCut({ dir, scenes: SCENES });
  const splash = solidRgb(30);
  const a = pictureRgb([BOXES.a], 1);
  const referencePath = join(dir, 'approved.mp4');
  encodeFrames(referencePath, [
    ...holdFrames(splash, HOLD_FRAMES),
    ...wipeFrames(splash, a),
    ...holdFrames(a, HOLD_FRAMES),
  ]);
  const r = await runMotionReport({
    videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir, outDir: join(dir, 'out'), referencePath,
  });
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  if (!r.ok) return;
  const reference = /** @type {any} */ (r.json).reference;
  assert.equal(reference.segments[0].match, null);
  assert.equal(reference.segments[0].began, 'video-start');
  assert.equal(reference.segments[0].reason, 'no-clear-match');
  assert.deepEqual(reference.unmatchedSegments, [0]);
  assert.deepEqual(reference.scenes.map((/** @type {any} */ s) => [s.id, s.referenceStartFrame, s.segment]), [
    ['001', HOLD_FRAMES, 1],
    ['002', null, null],
    ['003', null, null],
  ]);
  assert.equal(reference.segments[1].began, 'picture-change');
  assert.equal(reference.segments[1].startFrame, HOLD_FRAMES);
});

test('a hold partway through a drawing does not split the scene or move its reference start (C092)', async (t) => {
  const dir = temp(t);
  const cut = buildSceneCut({ dir, scenes: SCENES });
  const partial = pictureRgb([BOXES.a], 0.5);
  const full = pictureRgb([BOXES.a], 1);
  /** @type {Buffer[]} */
  const resumed = [];
  for (let f = 1; f <= 15; f += 1) resumed.push(pictureRgb([BOXES.a], 0.5 + (0.5 * f) / 15));
  const referencePath = join(dir, 'approved.mp4');
  encodeFrames(referencePath, [
    ...drawFrames([BOXES.a], 15),
    ...holdFrames(partial, HOLD_FRAMES),
    ...resumed,
    ...holdFrames(full, HOLD_FRAMES),
  ]);
  const steadyPath = join(dir, 'steady.mp4');
  encodeFrames(steadyPath, [
    ...drawFrames([BOXES.a]),
    ...holdFrames(full, HOLD_FRAMES),
  ]);
  const paused = await runMotionReport({
    videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir, outDir: join(dir, 'paused'), referencePath,
  });
  const continuous = await runMotionReport({
    videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir, outDir: join(dir, 'continuous'), referencePath: steadyPath,
  });
  assert.equal(paused.ok, true, JSON.stringify(paused.ok ? null : paused.errors));
  assert.equal(continuous.ok, true, JSON.stringify(continuous.ok ? null : continuous.errors));
  if (!paused.ok || !continuous.ok) return;
  const held = /** @type {any} */ (paused.json).reference;
  const plain = /** @type {any} */ (continuous.json).reference;
  assert.deepEqual(held.segments.map((/** @type {any} */ s) => [s.match, s.began, s.startFrame]), [['001', 'video-start', 0]]);
  assert.equal(held.scenes[0].referenceStartFrame, plain.scenes[0].referenceStartFrame);
  assert.equal(held.scenes[0].referenceStartFrame, 0);
});

test('a blank page between scenes still breaks at the blank run, and each segment says blank-run (C092)', async (t) => {
  const dir = temp(t);
  const cut = buildSceneCut({ dir, scenes: SCENES });
  const referencePath = join(dir, 'approved.mp4');
  encodeCut(referencePath, [[], [BOXES.a], [BOXES.b], [BOXES.c]]);
  const r = await runMotionReport({
    videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir, outDir: join(dir, 'out'), referencePath,
  });
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  if (!r.ok) return;
  const reference = /** @type {any} */ (r.json).reference;
  assert.deepEqual(reference.segments.map((/** @type {any} */ s) => [s.index, s.began, s.startFrame, s.endFrame, s.match]), [
    [0, 'blank-run', 0, 120, '001'],
    [1, 'blank-run', 120, 180, '002'],
    [2, 'blank-run', 180, 240, '003'],
  ]);
  assert.deepEqual(reference.scenes.map((/** @type {any} */ s) => [s.id, s.referenceStartFrame, s.differenceFrames]), [
    ['001', 0, 0], ['002', 120, -60], ['003', 180, -60],
  ]);
  const md = readFileSync(join(dir, 'out', 'motion-report.md'), 'utf8');
  assert.match(md, /\| 0 \| 0–119 \| .* \| blank-run \|/);
});

test('the reference must run at the video\'s frame rate', async (t) => {
  const dir = temp(t);
  const cut = buildSceneCut({ dir, scenes: SCENES });
  mkdirSync(join(dir, 'ref'), { recursive: true });
  // A reference re-encoded at 25 fps is refused before anything is written.
  const { spawnSync } = await import('node:child_process');
  const { resolveBinary } = await import('../project/export-ffmpeg.js');
  const ffmpeg = /** @type {string} */ (resolveBinary('ffmpeg'));
  const ref25 = join(dir, 'ref', 'approved-25.mp4');
  const enc = spawnSync(ffmpeg, ['-y', '-v', 'error', '-i', cut.videoPath, '-r', '25', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ref25]);
  assert.equal(enc.status, 0, enc.stderr?.toString());
  const out = join(dir, 'out');
  const r = await runMotionReport({ videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir, outDir: out, referencePath: ref25 });
  assert.deepEqual(r.ok ? [] : r.errors.map((e) => e.code), ['reference.fps-mismatch']);
  assert.throws(() => readFileSync(join(out, 'motion-report.json')), /ENOENT/);
});
