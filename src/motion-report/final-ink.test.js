import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { finalInkDiff, runMotionReport, wholeVideoChecks } from './index.js';
import { BOXES, buildSceneCut, saveWholeVideoProject } from './testing/whole-video-fixture.js';

// C167: a --whole-video run fails a scene whose finished picture is missing ink
// from its still, or has ink the still lacks. SSIM averages the whole picture,
// so it passes a mark that is missing or extra.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE_SCENE = join(ROOT, 'fixtures', 'motion-report', 'scene');
const W = 1920;
const H = 1080;

/** A white 1920×1080 picture with each `[x, y, width, height, grey]` filled. */
function picture(...rects) {
  const rgb = new Uint8Array(W * H * 3).fill(255);
  for (const [x0, y0, width, height, grey = 0] of rects) {
    for (let y = y0; y < y0 + height; y += 1) rgb.fill(grey, (y * W + x0) * 3, (y * W + x0 + width) * 3);
  }
  return rgb;
}

/** @param {Uint8Array} frame @param {Uint8Array} still */
const diff = (frame, still) => finalInkDiff(frame, W, H, still, W, H);

test('ink within 4 px of the still is the same ink; further away it is both missing and extra', () => {
  const line = [400, 500, 600, 6];
  assert.deepEqual(diff(picture(line), picture(line)), { missing: 0, extra: 0 });
  assert.deepEqual(diff(picture([400, 504, 600, 6]), picture(line)), { missing: 0, extra: 0 });
  // 5 px down, one 600 px row of each line has nothing of the other within 4 px.
  assert.deepEqual(diff(picture([400, 505, 600, 6]), picture(line)), { missing: 600, extra: 600 });
});

test('a mark only the still has is missing, and a mark only the frame has is extra', () => {
  const line = [400, 500, 600, 6];
  const mark = [1200, 200, 10, 12];
  assert.deepEqual(diff(picture(line), picture(line, mark)), { missing: 120, extra: 0 });
  assert.deepEqual(diff(picture(line, mark), picture(line)), { missing: 0, extra: 120 });
});

test('ink is a luma under 128', () => {
  const still = picture([100, 100, 20, 10, 0]);
  assert.deepEqual(diff(picture([100, 100, 20, 10, 127]), still), { missing: 0, extra: 0 });
  assert.deepEqual(diff(picture([100, 100, 20, 10, 128]), still), { missing: 200, extra: 0 });
});

test('5:4 final ink compares native 1350×1080 pixels and retains the 100-pixel limit', () => {
  const width = 1350;
  const height = 1080;
  const picture54 = (...rects) => {
    const rgb = new Uint8Array(width * height * 3).fill(255);
    for (const [x, y, w, h, grey = 0] of rects) {
      for (let row = y; row < y + h; row += 1) {
        rgb.fill(grey, (row * width + x) * 3, (row * width + x + w) * 3);
      }
    }
    return rgb;
  };
  const still = picture54([400, 500, 20, 6]);
  assert.deepEqual(finalInkDiff(still, width, height, still, width, height, { width, height }), {
    missing: 0, extra: 0,
  });
  // Even a 120-pixel mark is over the 100-pixel limit at the native size.
  const missing = picture54();
  assert.deepEqual(finalInkDiff(missing, width, height, still, width, height, { width, height }), {
    missing: 120, extra: 0,
  });
});

/** The final-ink check for one scene with these counts. @param {{ missing: number, extra: number } | null} ink */
function inkCheck(ink, missingStills = []) {
  return wholeVideoChecks({
    videoFrames: 180,
    scenes: [{ id: '001', startFrame: 0 }],
    projectSceneIds: ['scn_001'],
    narrationDurationTicks: 3600,
    missingStills,
    finalSsim: new Map([['001', 0.99]]),
    finalInk: new Map(ink === null ? [] : [['001', ink]]),
  }).checks.find((c) => c.id === 'final-ink');
}

test('a scene passes with 100 missing and 100 extra pixels and fails on one more of either', () => {
  assert.equal(inkCheck({ missing: 100, extra: 100 })?.result, 'pass');
  assert.deepEqual(inkCheck({ missing: 101, extra: 0 })?.scenes, ['001']);
  assert.deepEqual(inkCheck({ missing: 0, extra: 101 })?.scenes, ['001']);
  assert.equal(inkCheck({ missing: 101, extra: 7 })?.message, 'Ink differs from the still: 001 (101 missing, 7 extra).');
  assert.deepEqual(inkCheck({ missing: 3, extra: 7 })?.detail, {
    tolerancePx: 4, maxPixels: 100, scenes: [{ id: '001', missing: 3, extra: 7 }],
  });
});

test('a scene with a still but no reading fails, and a scene with no still is left to the stills check', () => {
  assert.equal(inkCheck(null)?.message, 'Ink differs from the still: 001 (not measured).');
  const noStill = inkCheck(null, ['001']);
  assert.equal(noStill?.result, 'pass');
  assert.deepEqual(noStill?.detail?.scenes, []);
});

test('a wrong-size still fails by name without being counted as stretched frame ink', () => {
  const result = wholeVideoChecks({
    videoFrames: 180,
    scenes: [{ id: '001', startFrame: 0 }],
    projectSceneIds: ['scn_001'],
    narrationDurationTicks: 3600,
    missingStills: [],
    wrongSizeStills: [{ id: '001', width: 1920, height: 1080 }],
    finalSsim: new Map([['001', null]]),
    finalInk: new Map(),
    videoWidth: 1350,
    videoHeight: 1080,
  });
  assert.equal(result.result, 'fail');
  assert.equal(result.checks.find((c) => c.id === 'stills')?.message,
    'Still size must match the 1350×1080 video: 001 (1920×1080).');
  assert.equal(result.checks.find((c) => c.id === 'final-frames')?.scenes?.includes('001'), false);
  assert.deepEqual(result.checks.find((c) => c.id === 'final-ink')?.detail?.scenes, []);
});

test('unsupported frame sizes produce a not-graded whole-video result with no Pass', () => {
  for (const [videoWidth, videoHeight] of [[1080, 1920], [1080, 1350], [1080, 1080]]) {
    const result = wholeVideoChecks({
      videoFrames: 180,
      scenes: [{ id: '001', startFrame: 0 }],
      projectSceneIds: ['scn_001'],
      narrationDurationTicks: 3600,
      missingStills: [],
      finalSsim: new Map([['001', 0.99]]),
      finalInk: new Map([['001', { missing: 0, extra: 0 }]]),
      videoWidth,
      videoHeight,
    });
    assert.equal(result.result, 'not-graded', `${videoWidth}×${videoHeight}`);
    assert.match(result.checks.at(-1)?.message ?? '', /not graded\. No Pass is assigned/);
  }
});

test('a 5:4 whole-video check names a scene whose native ink differs by more than 100 pixels', () => {
  const result = wholeVideoChecks({
    videoFrames: 180,
    scenes: [{ id: '001', startFrame: 0 }],
    projectSceneIds: ['scn_001'],
    narrationDurationTicks: 3600,
    missingStills: [],
    finalSsim: new Map([['001', 0.99]]),
    finalInk: new Map([['001', { missing: 120, extra: 0 }]]),
    videoWidth: 1350,
    videoHeight: 1080,
  });
  assert.equal(result.result, 'fail');
  assert.equal(result.checks.find((c) => c.id === 'final-ink')?.message,
    'Ink differs from the still: 001 (120 missing, 0 extra).');
});

/** A small mark, clear of the boxes, that is detectable at the video's native size. */
const MARK = { x0: 148, x1: 168, y0: 32, y1: 52 };

test('a whole-video run names missing or extra ink and writes the same bytes twice', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'final-ink-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // Scene 001's still has a mark its drawing lacks; scene 002 draws one its still lacks.
  const cut = buildSceneCut({
    dir,
    scenes: [
      { id: '001', boxes: [BOXES.a], stillBoxes: [BOXES.a, MARK] },
      { id: '002', boxes: [BOXES.b, MARK], stillBoxes: [BOXES.b] },
      { id: '003', boxes: [BOXES.c] },
    ],
  });
  const projectPath = saveWholeVideoProject({
    dir: join(dir, 'p'), fixtureScene: FIXTURE_SCENE, sceneIds: ['001', '002', '003'], narrationFrames: cut.frames,
  });
  const run = (/** @type {string} */ out) => runMotionReport({
    videoPath: cut.videoPath, scenesPath: cut.scenesPath, stillsDir: cut.stillsDir, projectPath, outDir: join(dir, out), wholeVideo: true,
  });

  const first = await run('first');
  assert.equal(first.ok, true, JSON.stringify(first.ok ? null : first.errors));
  if (!first.ok) return;
  const { wholeVideo } = /** @type {any} */ (first.json);
  const byId = (/** @type {string} */ id) => wholeVideo.checks.find((/** @type {{ id: string }} */ c) => c.id === id);
  assert.equal(byId('final-ink').result, 'fail');
  assert.equal(wholeVideo.result, 'fail');
  assert.deepEqual(byId('final-ink').scenes, ['001', '002']);
  const [a, b, c] = byId('final-ink').detail.scenes;
  assert.ok(a.missing > 100 && a.extra === 0, JSON.stringify(a));
  assert.ok(b.extra > 100 && b.missing === 0, JSON.stringify(b));
  assert.deepEqual(c, { id: '003', missing: 0, extra: 0 });
  const markdown = readFileSync(join(dir, 'first', 'motion-report.md'), 'utf8');
  assert.match(markdown, new RegExp(`001 \\(${a.missing} missing, 0 extra\\), 002 \\(0 missing, ${b.extra} extra\\)`));

  const second = await run('second');
  assert.equal(second.ok, true);
  for (const file of ['motion-report.json', 'motion-report.md']) {
    assert.equal(readFileSync(join(dir, 'second', file)).equals(readFileSync(join(dir, 'first', file))), true, file);
  }

  // A scene with no still is named by the stills check and not counted here.
  unlinkSync(join(cut.stillsDir, '002.png'));
  const third = await run('third');
  assert.equal(third.ok, true);
  if (!third.ok) return;
  const checks = /** @type {any} */ (third.json).wholeVideo.checks;
  const ink = checks.find((/** @type {{ id: string }} */ x) => x.id === 'final-ink');
  assert.deepEqual(ink.scenes, ['001']);
  assert.deepEqual(ink.detail.scenes.map((/** @type {{ id: string }} */ s) => s.id), ['001', '003']);
  assert.deepEqual(checks.find((/** @type {{ id: string }} */ x) => x.id === 'stills').scenes, ['002']);
});
