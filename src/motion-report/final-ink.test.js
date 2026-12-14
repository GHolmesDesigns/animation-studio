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

/** A 12×12 px mark at 1920×1080, clear of the boxes. */
const MARK = { x0: 148, x1: 150, y0: 32, y1: 34 };

test('a whole-video run names a small missing or extra mark that the SSIM check passes, and writes the same bytes twice', async (t) => {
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
  assert.equal(byId('final-frames').result, 'pass', 'SSIM alone does not see either mark');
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
