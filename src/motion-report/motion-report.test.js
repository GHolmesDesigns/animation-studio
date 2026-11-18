import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildPcmWav, importPreparedScene } from '../scene/index.js';
import {
  ProjectSession, createProject, remasterScene, saveProject,
} from '../project/index.js';
import {
  buildHandMask, countInkPixels, coverageCurve, frameStillSsim, isSkinRgb,
  liftAndJumpMetrics, parseSceneStarts, runMotionReport, scoreNumericGate,
  scoreSceneGates, stableStringify, summarizeCoverage, validateMotionReportInput,
  GATES, analyzeSceneTimeline, analyzeProjectScene, handHeightByObject,
  buildObjectPixelSets, detectBlankRuns, frameObjectShares,
  measureWindowsFromBlanks, scoreObjectStarts, summarizeObjectCurves,
  OBJECT_MIN_MEASURED_PIXELS,
} from './index.js';
import {
  DRAW_COVERAGE_END, FPS, OBJECT_EDGE_BAND_PX, STALL_COVERAGE_PP_PER_FRAME,
} from './targets.js';
import { resolveTimeline, TICKS_PER_FRAME, TICKS_PER_SECOND } from '../scene/timeline.js';
import { timelineFromAuthored } from '../project/timing.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE_DIR = join(ROOT, 'fixtures', 'motion-report');
const BUILD = join(ROOT, 'scripts', 'build-motion-report-fixture.mjs');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

function ensureFixture() {
  if (existsSync(join(FIXTURE_DIR, 'cut.mp4'))) return;
  const built = spawnSync(process.execPath, [BUILD, FIXTURE_DIR], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr || built.stdout);
}

test('coverage curve, stall detection, hand masking and hand height on generated frames', () => {
  const w = 40;
  const h = 30;
  /** @type {number[]} */
  const ink = [];
  for (let f = 0; f < 20; f += 1) {
    const rgb = Buffer.alloc(w * h * 3, 255);
    // Growing dark bar.
    const width = f < 5 ? f * 4 : f < 15 ? 20 : 20 + (f - 15) * 4;
    for (let y = 5; y < 25; y += 1) {
      for (let x = 2; x < 2 + width; x += 1) {
        const i = (y * w + x) * 3;
        rgb[i] = 10;
        rgb[i + 1] = 10;
        rgb[i + 2] = 10;
      }
    }
    // Large skin patch on later frames (≥ 2% of the 40×30 frame).
    if (f >= 8) {
      for (let y = 0; y < 12; y += 1) {
        for (let x = 0; x < 12; x += 1) {
          const i = (y * w + x) * 3;
          rgb[i] = 210;
          rgb[i + 1] = 150;
          rgb[i + 2] = 120;
        }
      }
    }
    assert.equal(isSkinRgb(210, 150, 120), true);
    assert.equal(isSkinRgb(80, 80, 80), false);
    const mask = buildHandMask(rgb, w, h, 2);
    assert.ok(mask[0] === 1 || f < 8);
    ink.push(countInkPixels(rgb, mask, w, h));
  }
  // Inject a flat stall in the middle of the curve by repeating a value.
  for (let i = 6; i < 12; i += 1) ink[i] = ink[5];

  const curve = coverageCurve(ink);
  const summary = summarizeCoverage(curve);
  assert.ok(summary.longestStallFrames >= 5, `stall frames ${summary.longestStallFrames}`);
  assert.ok(summary.drawingShare > 0 && summary.drawingShare < 1);
});

/**
 * Previous window start (5%). Used only to show a curve that clears 5% on its
 * first ink frame keeps the same window the 5% bound produced.
 * @param {ReadonlyArray<number>} coverage
 * @param {number} startAt
 */
function summarizeCoverageAt(coverage, startAt) {
  const n = coverage.length;
  let drawStart = 0;
  while (drawStart < n && coverage[drawStart] < startAt) drawStart += 1;
  let drawEnd = drawStart;
  while (drawEnd < n && coverage[drawEnd] < DRAW_COVERAGE_END) drawEnd += 1;
  if (drawEnd >= n) drawEnd = n - 1;
  const drawingFrames = Math.max(0, drawEnd - drawStart);
  const holdFrames = Math.max(0, n - 1 - drawEnd);
  let longest = 0;
  let run = 0;
  const stallRise = STALL_COVERAGE_PP_PER_FRAME / 100;
  for (let i = drawStart + 1; i <= drawEnd; i += 1) {
    const rise = coverage[i] - coverage[i - 1];
    if (rise < stallRise) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 0;
    }
  }
  return {
    drawStartFrame: drawStart,
    drawEndFrame: drawEnd,
    drawingShare: n > 0 ? drawingFrames / n : 0,
    holdFrames,
    holdSeconds: holdFrames / FPS,
    longestStallFrames: longest,
  };
}

test('a first object between 1% and 5% coverage for 20 frames starts the drawing window at 1%', () => {
  const plateau = Array.from({ length: 20 }, () => 0.02);
  const curve = [...plateau, 0.08, 0.2, 0.45, 0.7, 0.9, 0.97];
  const summary = summarizeCoverage(curve);
  const firstAtOne = curve.findIndex((value) => value >= 0.01);
  const firstAtFive = curve.findIndex((value) => value >= 0.05);
  assert.equal(firstAtOne, 0);
  assert.equal(firstAtFive, 20);
  assert.equal(summary.drawStartFrame, firstAtOne);
  assert.notEqual(summary.drawStartFrame, firstAtFive);
});

test('coverage that stays under 1% does not start the drawing window', () => {
  const noise = Array.from({ length: 15 }, () => 0.004);
  const curve = [...noise, 0.01, 0.08, 0.4, 0.7, 0.96];
  const summary = summarizeCoverage(curve);
  assert.equal(summary.drawStartFrame, noise.length);
  assert.ok(curve.slice(0, noise.length).every((value) => value < 0.01));
});

test('a first drawing frame that clears 5% keeps the same window, share, hold and stall', () => {
  const curve = [0, 0.003, 0.006, 0.12, 0.12, 0.12, 0.12, 0.12, 0.4, 0.7, 0.96, 0.99];
  const now = summarizeCoverage(curve);
  const before = summarizeCoverageAt(curve, 0.05);
  assert.equal(now.drawStartFrame, 3);
  assert.equal(before.drawStartFrame, 3);
  assert.equal(now.drawEndFrame, before.drawEndFrame);
  assert.equal(now.drawingShare, before.drawingShare);
  assert.equal(now.holdFrames, before.holdFrames);
  assert.equal(now.holdSeconds, before.holdSeconds);
  assert.equal(now.longestStallFrames, before.longestStallFrames);
  assert.ok(now.longestStallFrames > 0);
});

test('SSIM of identical stills is 1; a blank vs ink fails the gate', () => {
  const w = 64;
  const h = 64;
  const ink = Buffer.alloc(w * h * 3, 255);
  for (let i = 0; i < ink.length; i += 3) {
    ink[i] = 30;
    ink[i + 1] = 30;
    ink[i + 2] = 30;
  }
  const blank = Buffer.alloc(w * h * 3, 255);
  const same = frameStillSsim(ink, w, h, ink, w, h, { width: 64, height: 64 });
  const diff = frameStillSsim(blank, w, h, ink, w, h, { width: 64, height: 64 });
  assert.ok(same > 0.99, `identical SSIM ${same}`);
  assert.equal(scoreNumericGate(same, GATES.finalSsim), 'pass');
  assert.ok(diff < 0.95, `blank vs ink SSIM ${diff}`);
  assert.equal(scoreNumericGate(diff, GATES.finalSsim), 'fail');
});

test('pen-jump and short-lift detection on fixtures/motion-report scene', () => {
  ensureFixture();
  const imported = importPreparedScene(join(FIXTURE_DIR, 'scene'));
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  const natural = resolveTimeline(imported.scene);
  const a = natural.strokes.find((s) => s.pathId === 'pth_a');
  const b = natural.strokes.find((s) => s.pathId === 'pth_b');
  assert.ok(a && b);
  const authored = {
    durationTicks: a.endTicks + (b.endTicks - b.startTicks),
    strokes: [
      {
        pathId: a.pathId, startTicks: 0, endTicks: a.endTicks - a.startTicks, lengthPx: a.lengthPx,
      },
      {
        pathId: b.pathId,
        startTicks: a.endTicks - a.startTicks,
        endTicks: (a.endTicks - a.startTicks) + (b.endTicks - b.startTicks),
        lengthPx: b.lengthPx,
      },
    ],
  };
  const built = timelineFromAuthored(imported.scene, authored);
  assert.equal(built.ok, true, JSON.stringify(built.errors));
  const jumps = liftAndJumpMetrics(built.timeline);
  assert.equal(jumps.jumps.length, 1);
  assert.ok(Math.abs(jumps.jumps[0].jumpPx - 300) < 1);
  assert.ok(jumps.jumps[0].liftFrames < 2);

  // C046: a project scene scores the pen path the renderer draws. With the
  // second object set to wipe, the pen never visits pth_b, so there is no jump.
  const drawn = analyzeProjectScene({ scene: imported.scene, timing: authored, objectCues: [] });
  assert.equal(drawn.liftLessJumps, 1);
  const wiped = analyzeProjectScene({
    scene: imported.scene,
    timing: authored,
    objectCues: [{
      layerId: b.layerId,
      cueTicks: 0,
      drawDurationTicks: null,
      reveal: { mode: 'wipe', direction: 'left-to-right', durationTicks: 300 },
    }],
  });
  assert.equal(wiped.liftLessJumps, 0);
});
test('refusals leave inputs unchanged and write no report', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'motion-refuse-'));
  try {
    const video = join(dir, 'missing.mp4');
    const scenes = join(dir, 'scenes.json');
    const out = join(dir, 'out');
    writeFileSync(scenes, JSON.stringify({ scenes: [{ id: 'a', startFrame: 0 }] }));
    const before = readFileSync(scenes);

    const missingVideo = validateMotionReportInput({
      videoPath: video,
      scenesPath: scenes,
      outDir: out,
    });
    assert.ok(missingVideo.some((e) => e.code === 'video.missing'));

    ensureFixture();
    const badStillDir = join(dir, 'stills');
    mkdirSync(badStillDir);
    // scenes reference a still that is absent when --stills is set.
    const result = await runMotionReport({
      videoPath: join(FIXTURE_DIR, 'cut.mp4'),
      scenesPath: join(FIXTURE_DIR, 'scenes.json'),
      outDir: out,
      stillsDir: badStillDir,
    });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.code === 'still.missing'));
    assert.equal(existsSync(join(out, 'motion-report.json')), false);
    assert.deepEqual(readFileSync(scenes), before);

    // Out-of-range scene times.
    const far = join(dir, 'far.json');
    writeFileSync(far, JSON.stringify({ scenes: [{ id: 'a', startFrame: 99999 }] }));
    const ranged = await runMotionReport({
      videoPath: join(FIXTURE_DIR, 'cut.mp4'),
      scenesPath: far,
      outDir: out,
    });
    assert.equal(ranged.ok, false);
    assert.ok(ranged.errors.some((e) => e.code === 'scenes.out-of-range'));
    assert.equal(existsSync(join(out, 'motion-report.json')), false);
  } finally {
    cleanup(dir);
  }
});

test('fixture cut flags the injected stall and lift-less jump only; JSON is deterministic', async () => {
  ensureFixture();
  const dir = mkdtempSync(join(tmpdir(), 'motion-fixture-'));
  try {
    const imported = importPreparedScene(join(FIXTURE_DIR, 'scene'));
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    const scene = remasterScene(imported.scene, 'scene', 'Scene');
    // Cue the prop so it starts the instant the character stroke ends → 0-frame lift.
    const natural = resolveTimeline(scene);
    const charEnd = natural.strokes.find((s) => s.pathId === 'pth_a')?.endTicks ?? 20;
    const created = createProject('prj_motion', 'Motion fixture', [{
      scene,
      objectCues: [
        { layerId: 'lyr_character', cueTicks: 0, drawDurationTicks: null },
        { layerId: 'lyr_prop', cueTicks: charEnd, drawDurationTicks: null },
      ],
    }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const projectDir = join(dir, 'project');
    const saved = saveProject(projectDir, created.project);
    assert.equal(saved.ok, true, JSON.stringify(saved.errors));

    const out1 = join(dir, 'out1');
    const out2 = join(dir, 'out2');
    const input = {
      videoPath: join(FIXTURE_DIR, 'cut.mp4'),
      scenesPath: join(FIXTURE_DIR, 'scenes.json'),
      outDir: out1,
      projectPath: projectDir,
      stillsDir: join(FIXTURE_DIR, 'stills'),
    };
    const first = await runMotionReport(input);
    assert.equal(first.ok, true, JSON.stringify(first.errors));
    const second = await runMotionReport({ ...input, outDir: out2 });
    assert.equal(second.ok, true, JSON.stringify(second.errors));

    const json1 = readFileSync(join(out1, 'motion-report.json'));
    const json2 = readFileSync(join(out2, 'motion-report.json'));
    assert.equal(json1.equals(json2), true, 'JSON must be byte-identical across runs');

    const report = JSON.parse(json1.toString('utf8'));
    assert.ok(Array.isArray(report.flaggedEvents));
    const types = report.flaggedEvents.map((e) => e.type).sort();
    assert.deepEqual(types, ['liftLessJump', 'stall']);
    const stall = report.flaggedEvents.find((e) => e.type === 'stall');
    // The fixture holds ink for 30 frames; H.264 on the two-object cut can
    // shave one frame off the measured flat run.
    assert.ok(stall.durationFrames >= 28 && stall.durationFrames <= 30, `stall ${stall.durationFrames}`);
    const jump = report.flaggedEvents.find((e) => e.type === 'liftLessJump');
    assert.ok(Math.abs(jump.jumpPx - 300) < 1, `jumpPx ${jump.jumpPx}`);
    assert.ok(jump.liftFrames < 2);

    assert.ok(existsSync(join(out1, 'motion-report.md')));
    assert.ok(existsSync(join(out1, 'contact-sheet.png')));
    assert.ok(existsSync(join(out1, 'flagged-frames.png')));

    const hands = report.scenes[0].handByObject;
    assert.ok(Array.isArray(hands));
    assert.deepEqual(hands.map((row) => row.name).sort(), ['Character', 'Prop']);
    for (const row of hands) {
      assert.equal(row.handFrames, 0);
      assert.equal(row.medianHandHeightShare, null);
    }
    const markdown = readFileSync(join(out1, 'motion-report.md'), 'utf8');
    assert.match(markdown, /\| Object \| Hand frames \| Median hand height \|/);
    assert.match(markdown, /\| Character \| 0 \| — \|/);
    assert.match(markdown, /\| Prop \| 0 \| — \|/);

    // Stable stringify itself is deterministic.
    assert.equal(stableStringify({ b: 1, a: 2 }), stableStringify({ a: 2, b: 1 }));
  } finally {
    cleanup(dir);
  }
});

test('parseSceneStarts rejects overlapping starts and builds exclusive end frames', () => {
  const ok = parseSceneStarts({
    scenes: [
      { id: '003', startFrame: 0 },
      { id: '004', startFrame: 10 },
    ],
  }, 20);
  assert.equal(ok.ok, true);
  assert.equal(ok.scenes[0].endFrame, 10);
  assert.equal(ok.scenes[1].endFrame, 20);

  const bad = parseSceneStarts({
    scenes: [
      { id: 'a', startFrame: 5 },
      { id: 'b', startFrame: 5 },
    ],
  }, 20);
  assert.equal(bad.ok, false);
});

test('character-first scoring uses layer names', () => {
  ensureFixture();
  const imported = importPreparedScene(join(FIXTURE_DIR, 'scene'));
  assert.equal(imported.ok, true);
  const report = analyzeSceneTimeline(imported.scene);
  assert.equal(report.characterFirst, 'pass');
});

/**
 * A small scene whose stroke times are set explicitly. Reveal objects are
 * stamped at `stampFrame` the way a paced fit stamps a wipe at its end.
 * @param {import('../scene/import-prepared-scene.js').Scene} base
 * @param {Array<{
 *   id: string,
 *   name: string,
 *   startFrame: number,
 *   endFrame: number,
 * }>} specs
 */
function sceneAtFrames(base, specs) {
  const layer0 = base.layers[0];
  const path0 = base.paths[0];
  const layers = specs.map((spec, i) => ({
    ...layer0,
    id: spec.id,
    name: spec.name,
    stackIndex: i,
  }));
  const paths = specs.map((spec, i) => ({
    ...path0,
    id: `pth_${spec.id}`,
    layerId: spec.id,
    drawIndex: i,
    points: /** @type {Array<[number, number]>} */ ([[10 + i * 30, 40], [24 + i * 30, 40]]),
  }));
  const lastEnd = Math.max(...specs.map((spec) => spec.endFrame));
  return {
    scene: {
      ...base,
      layers,
      paths,
      drawOrder: paths.map((path) => path.id),
    },
    timing: {
      durationTicks: (lastEnd + 10) * TICKS_PER_FRAME,
      strokes: specs.map((spec) => ({
        pathId: `pth_${spec.id}`,
        startTicks: spec.startFrame * TICKS_PER_FRAME,
        endTicks: spec.endFrame * TICKS_PER_FRAME,
        lengthPx: 14,
      })),
    },
  };
}

test('a wipe that appears at frame 0 fails character-first when the character starts at frame 15', () => {
  ensureFixture();
  const imported = importPreparedScene(join(FIXTURE_DIR, 'scene'));
  assert.equal(imported.ok, true);
  // The wipe's stroke is stamped at frame 15, which is also the character's
  // first stroke. Scoring strokes would call this a tie and pass.
  const built = sceneAtFrames(imported.scene, [
    { id: 'lyr_character', name: 'Character', startFrame: 15, endFrame: 25 },
    { id: 'lyr_windows', name: 'Screen', startFrame: 15, endFrame: 15 },
  ]);
  const report = analyzeProjectScene({
    scene: built.scene,
    timing: built.timing,
    objectCues: [{
      layerId: 'lyr_windows',
      cueTicks: 0,
      drawDurationTicks: 15 * TICKS_PER_FRAME,
      reveal: { mode: 'wipe', direction: 'left-to-right', durationTicks: 15 * TICKS_PER_FRAME },
    }],
  }, ['lyr_character']);
  assert.equal(report.characterFirst, 'fail');
  const wipe = report.objects.find((object) => object.layerId === 'lyr_windows');
  const character = report.objects.find((object) => object.layerId === 'lyr_character');
  assert.equal(wipe?.startFrame, 0);
  assert.equal(character?.startFrame, 15);
});

test('character-first passes when the character starts at frame 0 and the wipe starts after it', () => {
  ensureFixture();
  const imported = importPreparedScene(join(FIXTURE_DIR, 'scene'));
  assert.equal(imported.ok, true);
  const built = sceneAtFrames(imported.scene, [
    { id: 'lyr_character', name: 'Character', startFrame: 0, endFrame: 12 },
    { id: 'lyr_windows', name: 'Screen', startFrame: 30, endFrame: 30 },
  ]);
  const report = analyzeProjectScene({
    scene: built.scene,
    timing: built.timing,
    objectCues: [{
      layerId: 'lyr_windows',
      cueTicks: 15 * TICKS_PER_FRAME,
      drawDurationTicks: 15 * TICKS_PER_FRAME,
      reveal: { mode: 'wipe', direction: 'left-to-right', durationTicks: 15 * TICKS_PER_FRAME },
    }],
  }, ['lyr_character']);
  assert.equal(report.characterFirst, 'pass');
  const wipe = report.objects.find((object) => object.layerId === 'lyr_windows');
  const character = report.objects.find((object) => object.layerId === 'lyr_character');
  assert.equal(character?.startFrame, 0);
  assert.equal(wipe?.startFrame, 15);
});

test('drawn objects keep their stroke start frames; only wipe, fade, and pop move to the reveal', () => {
  ensureFixture();
  const imported = importPreparedScene(join(FIXTURE_DIR, 'scene'));
  assert.equal(imported.ok, true);
  const built = sceneAtFrames(imported.scene, [
    { id: 'lyr_character', name: 'Character', startFrame: 6, endFrame: 10 },
    { id: 'lyr_desk', name: 'Desk', startFrame: 9, endFrame: 14 },
    { id: 'lyr_wipe', name: 'Windows', startFrame: 40, endFrame: 40 },
    { id: 'lyr_fade', name: 'Laptop', startFrame: 50, endFrame: 50 },
    { id: 'lyr_pop', name: 'Board', startFrame: 55, endFrame: 55 },
  ]);
  const drawnOnly = analyzeProjectScene({
    scene: built.scene,
    timing: built.timing,
    objectCues: [],
  }, ['lyr_character']);
  const withReveals = analyzeProjectScene({
    scene: built.scene,
    timing: built.timing,
    objectCues: [
      {
        layerId: 'lyr_wipe',
        cueTicks: 2 * TICKS_PER_FRAME,
        drawDurationTicks: 15 * TICKS_PER_FRAME,
        reveal: { mode: 'wipe', direction: 'left-to-right', durationTicks: 15 * TICKS_PER_FRAME },
      },
      {
        layerId: 'lyr_fade',
        cueTicks: 12 * TICKS_PER_FRAME,
        drawDurationTicks: 10 * TICKS_PER_FRAME,
        reveal: { mode: 'fade', direction: null, durationTicks: 10 * TICKS_PER_FRAME },
      },
      {
        layerId: 'lyr_pop',
        cueTicks: 14 * TICKS_PER_FRAME,
        drawDurationTicks: TICKS_PER_FRAME,
        reveal: { mode: 'pop', direction: null, durationTicks: TICKS_PER_FRAME },
      },
    ],
  }, ['lyr_character']);
  const start = (report, id) => report.objects.find((object) => object.layerId === id)?.startFrame;
  assert.equal(start(drawnOnly, 'lyr_character'), 6);
  assert.equal(start(drawnOnly, 'lyr_desk'), 9);
  assert.equal(start(drawnOnly, 'lyr_wipe'), 40);
  assert.equal(start(drawnOnly, 'lyr_fade'), 50);
  assert.equal(start(drawnOnly, 'lyr_pop'), 55);
  assert.equal(start(withReveals, 'lyr_character'), 6);
  assert.equal(start(withReveals, 'lyr_desk'), 9);
  assert.equal(start(withReveals, 'lyr_wipe'), 2);
  assert.equal(start(withReveals, 'lyr_fade'), 12);
  assert.equal(start(withReveals, 'lyr_pop'), 14);
});

test('fixture scene lists hand frames and median height per object, and a low Fail names that object', () => {
  ensureFixture();
  const imported = importPreparedScene(join(FIXTURE_DIR, 'scene'));
  assert.equal(imported.ok, true);
  const built = sceneAtFrames(imported.scene, [
    { id: 'lyr_character', name: 'Character', startFrame: 0, endFrame: 10 },
    { id: 'lyr_prop', name: 'Prop', startFrame: 12, endFrame: 20 },
  ]);
  const timeline = analyzeProjectScene({
    scene: built.scene,
    timing: built.timing,
    objectCues: [],
  });
  const hands = Array.from({ length: 24 }, (_, frame) => ({
    hasHand: frame < 20,
    centroidX: 10,
    centroidY: frame < 10 ? 20 : 140,
    heightShare: frame < 10 ? 0.8 : frame < 20 ? 0.2 : null,
  }));
  const rows = handHeightByObject(hands, timeline.penWindows, timeline.objects);
  assert.deepEqual(rows.map((row) => row.layerId), ['lyr_character', 'lyr_prop']);
  const character = rows[0];
  const prop = rows[1];
  assert.equal(character.handFrames, 10);
  assert.equal(character.medianHandHeightShare, 0.8);
  assert.equal(prop.handFrames, 10);
  assert.equal(prop.medianHandHeightShare, 0.2);
  assert.equal(stableStringify(rows), stableStringify(handHeightByObject(
    hands,
    timeline.penWindows,
    timeline.objects,
  )));

  const low = scoreSceneGates({
    drawingShare: 0.5,
    holdSeconds: 3,
    longestStallSeconds: 0.2,
    handOnScreenShare: 0.9,
    medianHandHeightShare: 0.3,
    handCentroidSpeedP50: 1000,
    handCentroidSpeedP90: 2000,
    liftLessJumps: 0,
    characterFirst: 'pass',
    finalSsim: 0.99,
    speedSource: 'handCentroid',
    handByObject: [
      { layerId: 'lyr_character', name: 'Character', handFrames: 40, medianHandHeightShare: 0.7 },
      { layerId: 'lyr_prop', name: 'Prop', handFrames: 12, medianHandHeightShare: 0.2 },
    ],
  });
  const height = low.find((gate) => gate.id === 'medianHandHeightShare');
  assert.equal(height?.result, 'fail');
  assert.match(height?.note ?? '', /Prop holds the hand low \(20\.0%, 12 frames\)/);
});

test('measured pixels drop shared ink and an edge band around the neighbour', () => {
  const W = 20;
  const H = 10;
  const ref = new Uint8Array(W * H * 3).fill(255);
  // Two adjacent dark blocks in the still.
  for (let y = 2; y < 8; y += 1) {
    for (let x = 2; x < 9; x += 1) {
      const i = (y * W + x) * 3;
      ref[i] = 20; ref[i + 1] = 20; ref[i + 2] = 20;
    }
    for (let x = 9; x < 16; x += 1) {
      const i = (y * W + x) * 3;
      ref[i] = 20; ref[i + 1] = 20; ref[i + 2] = 20;
    }
  }
  const leftRgba = new Uint8Array(7 * 6 * 4);
  const rightRgba = new Uint8Array(7 * 6 * 4);
  for (let i = 0; i < 7 * 6; i += 1) {
    leftRgba[i * 4] = 20; leftRgba[i * 4 + 1] = 20; leftRgba[i * 4 + 2] = 20; leftRgba[i * 4 + 3] = 255;
    rightRgba[i * 4] = 20; rightRgba[i * 4 + 1] = 20; rightRgba[i * 4 + 2] = 20; rightRgba[i * 4 + 3] = 255;
  }
  const sets = buildObjectPixelSets(
    [
      {
        layerId: 'a', name: 'Left', rgba: leftRgba, width: 7, height: 6,
        bounds: { x: 2, y: 2, width: 7, height: 6 },
      },
      {
        layerId: 'b', name: 'Right', rgba: rightRgba, width: 7, height: 6,
        bounds: { x: 9, y: 2, width: 7, height: 6 },
      },
    ],
    { width: W, height: H, rgb: ref },
    { canvasWidth: W, canvasHeight: H, edgeBandPx: OBJECT_EDGE_BAND_PX },
  );
  const withoutBand = buildObjectPixelSets(
    [
      {
        layerId: 'a', name: 'Left', rgba: leftRgba, width: 7, height: 6,
        bounds: { x: 2, y: 2, width: 7, height: 6 },
      },
      {
        layerId: 'b', name: 'Right', rgba: rightRgba, width: 7, height: 6,
        bounds: { x: 9, y: 2, width: 7, height: 6 },
      },
    ],
    { width: W, height: H, rgb: ref },
    { canvasWidth: W, canvasHeight: H, edgeBandPx: 0 },
  );
  assert.ok(sets[0].measuredPixelCount < withoutBand[0].measuredPixelCount);
  assert.ok(sets[1].measuredPixelCount < withoutBand[1].measuredPixelCount);
  assert.ok(sets[0].measuredPixelCount > 0);
  assert.ok(sets[1].measuredPixelCount > 0);
  // Shared column x=9 is not uniquely owned once both claim it.
  const leftXs = new Set(sets[0].pixels.map((gi) => gi % W));
  assert.equal(leftXs.has(9), false);
});

test('start detection ignores hand-masked pixels', () => {
  const W = 8;
  const H = 4;
  const ref = Buffer.alloc(W * H * 3, 20);
  const frame = Buffer.alloc(W * H * 3, 255);
  // Reveal the left half only.
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      const i = (y * W + x) * 3;
      frame[i] = 20; frame[i + 1] = 20; frame[i + 2] = 20;
    }
  }
  const pixels = [];
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) pixels.push(y * W + x);
  }
  const sets = [{ layerId: 'o', name: 'Obj', pixels, measuredPixelCount: pixels.length }];
  const clearMask = new Uint8Array(W * H);
  const handMask = new Uint8Array(W * H);
  // Mask the revealed half so the object looks unfinished under the hand.
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < 4; x += 1) handMask[y * W + x] = 1;
  }
  const withHand = frameObjectShares(frame, ref, W, H, sets, handMask);
  const without = frameObjectShares(frame, ref, W, H, sets, clearMask);
  assert.ok(without[0] > 0.4);
  assert.ok(withHand[0] < 0.01 || Number.isNaN(withHand[0]));
});

test('blank-run detection finds inclusive page clears', () => {
  const dark = [
    100, 100, 0, 0, 0, 0, 0, 0, 80, 90,
    0, 0, 0, 0, 0, 50, 50, 0, 0, 0, 0, 0, 0, 0,
  ];
  const runs = detectBlankRuns(dark, { maxInk: 15, minRunFrames: 5 });
  assert.deepEqual(runs, [
    { startFrame: 2, endFrame: 7 },
    { startFrame: 10, endFrame: 14 },
    { startFrame: 17, endFrame: 23 },
  ]);
  const windows = measureWindowsFromBlanks(
    [
      { id: '003', startFrame: 0, endFrame: 10 },
      { id: '004', startFrame: 10, endFrame: 24 },
    ],
    runs,
    24,
  );
  assert.equal(windows[0].blankStartFrame, 2);
  assert.equal(windows[0].measureStartFrame, 2);
  assert.equal(windows[1].measureStartFrame, 10);
});

test('too-small objects are excluded from gating and drift scoring', () => {
  const videoStarts = [
    {
      layerId: 'tiny',
      name: 'Speck',
      measuredPixelCount: Math.max(1, OBJECT_MIN_MEASURED_PIXELS - 1),
      tooSmall: true,
      startFrame: null,
      halfFrame: null,
      doneFrame: null,
      finalShare: 0,
    },
    {
      layerId: 'big',
      name: 'Desk',
      measuredPixelCount: OBJECT_MIN_MEASURED_PIXELS + 10,
      tooSmall: false,
      startFrame: 40,
      halfFrame: 50,
      doneFrame: 60,
      finalShare: 1,
    },
  ];
  const rows = scoreObjectStarts(
    videoStarts,
    [
      { name: 'Speck', approvedStartFrame: 10, gated: true },
      { name: 'Desk', approvedStartFrame: 40, gated: true },
    ],
    null,
    {
      sceneNarrationStart: 0,
      wordAnchors: [
        { layerId: 'tiny', wordIndex: 0, text: 'speck', startFrame: 10 },
        { layerId: 'big', wordIndex: 1, text: 'desk', startFrame: 40 },
      ],
    },
  );
  const speck = rows.find((r) => r.name === 'Speck');
  const desk = rows.find((r) => r.name === 'Desk');
  assert.equal(speck?.result, 'na');
  assert.equal(speck?.reason, 'too-small');
  assert.match(speck?.note ?? '', /too small/);
  assert.equal(speck?.gated, false);
  assert.equal(speck?.wordDriftFrames, null);
  assert.equal(desk?.result, 'pass');
  assert.equal(desk?.wordDriftFrames, 0);
});

test('word-start scoring fails only the object that starts late on its word, by the recorded frame count', () => {
  const rows = scoreObjectStarts(
    [
      {
        layerId: 'a', name: 'Character', measuredPixelCount: 200, tooSmall: false,
        startFrame: 10, halfFrame: 12, doneFrame: 14, finalShare: 1,
      },
      {
        layerId: 'b', name: 'Prop', measuredPixelCount: 200, tooSmall: false,
        startFrame: 40, halfFrame: 42, doneFrame: 44, finalShare: 1,
      },
    ],
    [
      { name: 'Character', approvedStartFrame: 10, gated: true },
      { name: 'Prop', approvedStartFrame: 20, gated: true },
    ],
    null,
    {
      sceneNarrationStart: 0,
      wordAnchors: [
        { layerId: 'a', wordIndex: 0, text: 'Character', startFrame: 10 },
        { layerId: 'b', wordIndex: 1, text: 'Prop', startFrame: 20 },
      ],
    },
  );
  assert.equal(rows.find((r) => r.name === 'Character')?.result, 'pass');
  const prop = rows.find((r) => r.name === 'Prop');
  assert.equal(prop?.result, 'fail');
  assert.equal(prop?.reason, 'late');
  assert.equal(prop?.wordDriftFrames, 20);
  assert.match(prop?.note ?? '', /late by 20 frames/);
});

/** The frames the fixture builder measured and documented for the cut. */
function fixtureFlags() {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, 'expected-flags.json'), 'utf8'));
}

/**
 * Save the fixture scene as a project whose narration has three timed words
 * and whose objects are tied to the words named in `anchors` (word indexes).
 * The cut's video starts are fixed: Character at frame 10, Prop at frame 55.
 * The approved starts in sync-targets are Character 10 and Prop 35.
 *
 * Words (frames from fixtures/motion-report/expected-flags.json): 0 "Character"
 * at 10, 1 "early" at 39, 2 "Prop" at 40.
 *
 * @param {string} dir
 * @param {{ character: number | null, prop: number | null }} anchors
 */
function saveWordAnchoredFixtureProject(dir, anchors) {
  const imported = importPreparedScene(join(FIXTURE_DIR, 'scene'));
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  const scene = remasterScene(imported.scene, 'scene', 'Scene');
  const natural = resolveTimeline(scene);
  const charEnd = natural.strokes.find((s) => s.pathId === 'pth_a')?.endTicks ?? 20;
  const session = new ProjectSession();
  const created = session.create('prj_motion_words', 'Motion words', [{
    scene,
    objectCues: [
      { layerId: 'lyr_character', cueTicks: 0, drawDurationTicks: null },
      { layerId: 'lyr_prop', cueTicks: charEnd, drawDurationTicks: null },
    ],
  }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  const wav = join(dir, 'voice.wav');
  writeFileSync(wav, buildPcmWav({ durationTicks: 5 * TICKS_PER_SECOND, sampleRate: 44100, channels: 1 }));
  const audio = session.importNarration(wav);
  assert.equal(audio.ok, true, JSON.stringify(audio.errors));
  const flags = fixtureFlags();
  const secondsOfFrame = (frame) => (frame * TICKS_PER_FRAME) / TICKS_PER_SECOND;
  const timings = join(dir, 'words.json');
  writeFileSync(timings, `${JSON.stringify({
    narrationSha256: session.project?.narration?.sha256,
    engine: 'fixture-aligner',
    model: 'hand-timed',
    words: [
      {
        text: 'Character',
        startSeconds: secondsOfFrame(flags.characterWordFrame),
        endSeconds: secondsOfFrame(flags.characterWordFrame + 10),
      },
      {
        text: 'early',
        startSeconds: secondsOfFrame(flags.propEarlyWordFrame),
        endSeconds: secondsOfFrame(flags.propEarlyWordFrame + 0.5),
      },
      {
        text: 'Prop',
        startSeconds: secondsOfFrame(flags.propWordFrame),
        endSeconds: secondsOfFrame(flags.propWordFrame + 10),
      },
    ],
  })}\n`);
  const words = session.importNarrationWords(timings);
  assert.equal(words.ok, true, JSON.stringify(words.errors));
  for (const [layerId, wordIndex] of [
    ['lyr_character', anchors.character],
    ['lyr_prop', anchors.prop],
  ]) {
    if (wordIndex === null) continue;
    const tied = session.setObjectAnchor('scene', layerId, wordIndex);
    assert.equal(tied.ok, true, JSON.stringify(tied.errors));
  }
  const projectDir = join(dir, 'project');
  const saved = session.save(projectDir);
  assert.equal(saved.ok, true, JSON.stringify(saved.errors));
  return projectDir;
}

/** @param {string} dir @param {string} projectDir */
async function reportFixtureCut(dir, projectDir) {
  const out = join(dir, 'out');
  const result = await runMotionReport({
    videoPath: join(FIXTURE_DIR, 'cut.mp4'),
    scenesPath: join(FIXTURE_DIR, 'scenes.json'),
    outDir: out,
    projectPath: projectDir,
    stillsDir: join(FIXTURE_DIR, 'stills'),
  });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return { out, report: /** @type {any} */ (result.json) };
}

test('fixture cut: Prop passes exactly 15 frames after its word although it is 20 frames past its approved start', async () => {
  // Force a rebuild so the two-object video is present.
  const built = spawnSync(process.execPath, [BUILD, FIXTURE_DIR], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr || built.stdout);

  const dir = mkdtempSync(join(tmpdir(), 'motion-objects-'));
  try {
    const projectDir = saveWordAnchoredFixtureProject(dir, { character: 0, prop: 2 });
    const { out, report } = await reportFixtureCut(dir, projectDir);
    const rows = report.scenes[0].objectStarts;
    assert.ok(Array.isArray(rows));
    const character = rows.find((r) => r.name === 'Character');
    const prop = rows.find((r) => r.name === 'Prop');

    // The word gate decides: Character is on its word, Prop is on the 15-frame edge.
    assert.equal(character?.result, 'pass');
    assert.deepEqual(character?.selectedWord, { index: 0, text: 'Character' });
    const flags = fixtureFlags();
    assert.equal(character?.wordStartFrame, flags.characterWordFrame);
    assert.equal(character?.videoStartFrame, flags.characterVideoStart);
    assert.equal(character?.wordDriftFrames, 0);
    assert.equal(prop?.result, 'pass');
    assert.equal(prop?.reason, 'within-gate');
    assert.deepEqual(prop?.selectedWord, { index: 2, text: 'Prop' });
    assert.equal(prop?.wordStartFrame, flags.propWordFrame);
    assert.equal(prop?.videoStartFrame, flags.propVideoStart);
    assert.equal(prop?.wordDriftFrames, flags.propWordDriftFrames);
    assert.equal(prop?.wordDriftFrames, 15);

    // The approved-start drift is shown on the same row and did not fail it.
    assert.equal(prop?.approvedStartFrame, flags.propApprovedStart);
    assert.equal(prop?.approvedDriftFrames, flags.propApprovedDriftFrames);
    assert.equal(prop?.approvedDriftFrames, 20);
    assert.equal(character?.approvedDriftFrames, 0);

    assert.equal(report.objectStartPolicy.gate.gateFrames, 15);
    assert.equal(report.objectStartPolicy.reference.gated, false);

    const markdown = readFileSync(join(out, 'motion-report.md'), 'utf8');
    const lines = markdown.split('\n');
    const header = lines.find((line) => line.startsWith('| Object | Selected word'));
    // The hand table also has a Prop row; the object-start row follows its own header.
    const propLine = lines.slice(lines.indexOf(header ?? '')).find((line) => line.startsWith('| Prop |'));
    assert.ok(header && propLine, markdown);
    const column = (name) => header.split(' | ').findIndex((c) => c.includes(name));
    const propCells = propLine.split(' | ');
    assert.equal(propCells[column('Word drift')], '+15');
    assert.equal(propCells[column('Approved drift')], '+20');
    assert.match(propCells[column('Result')], /^Pass/);
    assert.ok(report.flaggedFrames.some((f) => /latest-object/.test(f.label)));
  } finally {
    cleanup(dir);
  }
});

test('fixture cut: Prop 16 frames after its word fails, and an unanchored Character fails without using its approved start', async () => {
  const built = spawnSync(process.execPath, [BUILD, FIXTURE_DIR], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr || built.stdout);

  const dir = mkdtempSync(join(tmpdir(), 'motion-objects-off-'));
  try {
    // Prop is tied to "early" at frame 39, one frame earlier than the boundary case.
    const projectDir = saveWordAnchoredFixtureProject(dir, { character: null, prop: 1 });
    const { out, report } = await reportFixtureCut(dir, projectDir);
    const rows = report.scenes[0].objectStarts;
    const character = rows.find((r) => r.name === 'Character');
    const prop = rows.find((r) => r.name === 'Prop');

    assert.equal(prop?.result, 'fail');
    assert.equal(prop?.reason, 'late');
    assert.equal(prop?.wordStartFrame, fixtureFlags().propEarlyWordFrame);
    assert.equal(prop?.wordDriftFrames, fixtureFlags().propEarlyWordDriftFrames);
    assert.equal(prop?.wordDriftFrames, 16);
    assert.equal(prop?.approvedDriftFrames, 20);
    assert.match(prop?.note ?? '', /late by 16 frames/);

    // Character starts on its approved frame, but with no word it still fails.
    assert.equal(character?.videoStartFrame, 10);
    assert.equal(character?.approvedDriftFrames, 0);
    assert.equal(character?.result, 'fail');
    assert.equal(character?.reason, 'word-anchor.missing');
    assert.equal(character?.selectedWord, null);
    assert.equal(character?.wordStartFrame, null);
    assert.equal(character?.wordDriftFrames, null);
    assert.match(character?.note ?? '', /approved start is not used/);

    const markdown = readFileSync(join(out, 'motion-report.md'), 'utf8');
    assert.match(markdown, /\| Scene \| .*\n.*\n\| scene \| .*\| Fail, 4 report only \(2 would fail\) \|/);
  } finally {
    cleanup(dir);
  }
});

test('a project with no narration words fails every gated object and says why', async () => {
  ensureFixture();
  const dir = mkdtempSync(join(tmpdir(), 'motion-no-words-'));
  try {
    const imported = importPreparedScene(join(FIXTURE_DIR, 'scene'));
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    const scene = remasterScene(imported.scene, 'scene', 'Scene');
    const created = createProject('prj_no_words', 'No words', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const projectDir = join(dir, 'project');
    assert.equal(saveProject(projectDir, created.project).ok, true);
    const { report } = await reportFixtureCut(dir, projectDir);
    for (const row of report.scenes[0].objectStarts) {
      assert.equal(row.result, 'fail', row.name);
      assert.equal(row.reason, 'word-anchor.missing', row.name);
      assert.match(row.note, /no narration words/, row.name);
      assert.equal(row.wordDriftFrames, null, row.name);
    }
  } finally {
    cleanup(dir);
  }
});

test('missing layer PNG refuses before writing a report', async () => {
  ensureFixture();
  const dir = mkdtempSync(join(tmpdir(), 'motion-missing-layer-'));
  try {
    const imported = importPreparedScene(join(FIXTURE_DIR, 'scene'));
    assert.equal(imported.ok, true);
    const scene = remasterScene(imported.scene, 'scene', 'Scene');
    const created = createProject('prj_missing', 'Missing', [{ scene }]);
    assert.equal(created.ok, true);
    const projectDir = join(dir, 'project');
    const saved = saveProject(projectDir, created.project);
    assert.equal(saved.ok, true);
    const layerPath = join(projectDir, 'scenes', 'scene', 'layers', 'character.png');
    rmSync(layerPath, { force: true });
    const before = readFileSync(join(projectDir, 'project.json'));
    const out = join(dir, 'out');
    const result = await runMotionReport({
      videoPath: join(FIXTURE_DIR, 'cut.mp4'),
      scenesPath: join(FIXTURE_DIR, 'scenes.json'),
      outDir: out,
      projectPath: projectDir,
    });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.code === 'layer.png-missing'));
    assert.equal(existsSync(join(out, 'motion-report.json')), false);
    assert.deepEqual(readFileSync(join(projectDir, 'project.json')), before);
  } finally {
    cleanup(dir);
  }
});

test('summarizeObjectCurves marks undersized sets as too small', () => {
  const sets = [
    { layerId: 't', name: 'Tiny', pixels: [1, 2, 3], measuredPixelCount: 3 },
    { layerId: 'b', name: 'Big', pixels: Array.from({ length: 200 }, (_, i) => i), measuredPixelCount: 200 },
  ];
  const curves = [
    [0, 0.2, 0.8],
    [0, 0.1, 0.6, 1],
  ];
  const rows = summarizeObjectCurves(sets, curves, 100, { minPixels: 80 });
  assert.equal(rows[0].tooSmall, true);
  assert.equal(rows[0].startFrame, null);
  assert.equal(rows[1].tooSmall, false);
  // 5% of peak is crossed on curve index 1 (share 0.1).
  assert.equal(rows[1].startFrame, 101);
});
