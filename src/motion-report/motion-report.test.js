import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { importPreparedScene } from '../scene/index.js';
import { createProject, remasterScene, saveProject } from '../project/index.js';
import {
  buildHandMask, countInkPixels, coverageCurve, frameStillSsim, isSkinRgb,
  liftAndJumpMetrics, parseSceneStarts, runMotionReport, scoreNumericGate,
  scoreSceneGates, stableStringify, summarizeCoverage, validateMotionReportInput,
  GATES, analyzeSceneTimeline, analyzeProjectScene, handHeightByObject,
} from './index.js';
import { DRAW_COVERAGE_END, FPS, STALL_COVERAGE_PP_PER_FRAME } from './targets.js';
import { resolveTimeline, TICKS_PER_FRAME } from '../scene/timeline.js';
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
    assert.equal(stall.durationFrames, 30);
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
