import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PACE_CEILING_PX_PER_SECOND, PACED_CHAIN_DISTANCE_PX, PACED_DRAWING_SHARE_MAX,
  PACED_DRAWING_SHARE_MIN, PACED_MIN_LIFT_FRAMES, PACED_MIN_LIFT_TICKS, PACED_SHORT_HOP_PX,
  TICKS_PER_FRAME, TICKS_PER_SECOND,
  importPreparedScene, objectPathIds, renderFrameToBitmap, resolveTimeline,
} from '../scene/index.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { buildPcmWav } from '../scene/wav.js';
import { liftAndJumpMetrics, penTipSpeedsPxPerSec } from '../motion-report/timeline-metrics.js';
import { loadDefaultPen } from '../scene/pen.js';
import {
  PROJECT_FILE, PROJECT_SCHEMA_VERSION, ProjectPreview, ProjectSession,
  composeExportFrame, createProject, fitSceneDrawWindow, loadProject,
  migrateProjectDocument, openProjectPreview, penSuppressedAt, rawFrameSha256, remasterScene,
  saveProject, setObjectDrawDuration, setObjectReveal, setSceneCue, setSceneHold,
} from './index.js';
import {
  FILL_TIME_CAP, pacedLiftTicks, pacedSequenceMinimums, pacedStrokeMinimumTicks, pointDistance,
  scheduleObjectDrawing, schedulePacedDrawing,
} from './draw-duration.js';
import {
  NEW_PIXEL_ABS_MAX, NEW_PIXEL_SHARE_MAX, belowNewPixelThreshold,
} from './new-pixel-paths.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @returns {import('../scene/import-prepared-scene.js').Scene} */
function fixtureScene(id = 'scn_intro', name = 'Intro') {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return remasterScene(imported.scene, id, name);
}

/** @param {import('../scene/import-prepared-scene.js').Scene} scene */
function approve(scene) {
  return /** @type {const} */ ({
    status: 'approved',
    sceneId: scene.id,
    sourceSha256: createHash('sha256').update('fixture-source').digest('hex'),
    paths: scene.paths.map((p) => ({
      ...p,
      points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
    })),
    drawOrder: [...scene.drawOrder],
    reviewedRegions: [{ id: 'reg_overlap', note: 'Checked the card junction.' }],
    revision: 1,
  });
}

/**
 * @param {import('./project-schema.js').AuthoredTiming} timing
 * @param {ReadonlyArray<string>} pathIds
 */
function spanOf(timing, pathIds) {
  const ids = new Set(pathIds);
  const strokes = timing.strokes.filter((stroke) => ids.has(stroke.pathId));
  const start = Math.min(...strokes.map((stroke) => stroke.startTicks));
  const end = Math.max(...strokes.map((stroke) => stroke.endTicks));
  return { strokes, start, end, ticks: end - start };
}

test('a short object duration can place stroke ends between frames', () => {
  const scene = fixtureScene();
  const created = createProject('prj_fit', 'Fit', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  const timed = setObjectDrawDuration(created.project, 'scn_intro', 'lyr_cards', 5);
  assert.equal(timed.ok, true, JSON.stringify(timed.errors));
  const cards = objectPathIds(scene, 'lyr_cards');
  const span = spanOf(timed.project.scenes[0].timing, cards);
  assert.equal(span.ticks, 5);
  assert.ok(span.strokes.some((stroke) => stroke.endTicks - stroke.startTicks < TICKS_PER_FRAME));
  assert.equal(timed.project.scenes[0].timing.durationTicks % TICKS_PER_FRAME, 0);
});

test('an object given N frames finishes its last stroke within one frame of that duration', () => {
  const scene = fixtureScene();
  const created = createProject('prj_fit', 'Fit', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  const cards = objectPathIds(scene, 'lyr_cards');
  const others = created.project.scenes[0].timing.strokes
    .filter((stroke) => !cards.includes(stroke.pathId))
    .map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]);

  const frames = 40;
  const durationTicks = frames * TICKS_PER_FRAME;
  const timed = setObjectDrawDuration(created.project, 'scn_intro', 'lyr_cards', durationTicks);
  assert.equal(timed.ok, true, JSON.stringify(timed.errors));
  const span = spanOf(timed.project.scenes[0].timing, cards);
  assert.ok(
    Math.abs(span.ticks - durationTicks) <= TICKS_PER_FRAME,
    `cards finished ${span.ticks} ticks after they started; asked for ${durationTicks}`,
  );
  assert.equal(timed.project.scenes[0].objectCues.find((c) => c.layerId === 'lyr_cards')?.drawDurationTicks, durationTicks);
  assert.deepEqual(
    timed.project.scenes[0].timing.strokes
      .filter((stroke) => !cards.includes(stroke.pathId))
      .map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]),
    others,
  );

  const laptopIds = objectPathIds(scene, 'lyr_laptop');
  const natural = spanOf(created.project.scenes[0].timing, laptopIds);
  const halfFrames = Math.max(3, Math.round(natural.ticks / TICKS_PER_FRAME / 2));
  const shortened = setObjectDrawDuration(timed.project, 'scn_intro', 'lyr_laptop', halfFrames * TICKS_PER_FRAME);
  assert.equal(shortened.ok, true, JSON.stringify(shortened.errors));
  const laptop = spanOf(shortened.project.scenes[0].timing, laptopIds);
  const ordered = laptopIds.map((id) => laptop.strokes.find((stroke) => stroke.pathId === id));
  assert.equal(ordered.length, 2);
  const lift = /** @type {number} */ (ordered[1]?.startTicks) - /** @type {number} */ (ordered[0]?.endTicks);
  assert.ok(lift >= TICKS_PER_FRAME && lift < 6 * TICKS_PER_FRAME, `pen lift was ${lift} ticks`);
  assert.equal(lift % TICKS_PER_FRAME, 0);
});

test('fitting three objects ends the last stroke at or before the window and keeps their order', () => {
  const scene = fixtureScene();
  const created = createProject('prj_fit', 'Fit', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  const beforeOrder = created.project.scenes[0].objectCues
    .slice()
    .sort((a, b) => a.cueTicks - b.cueTicks)
    .map((cue) => cue.layerId);
  assert.equal(beforeOrder.length, 3);

  const windowTicks = 120 * TICKS_PER_FRAME;
  const fitted = fitSceneDrawWindow(created.project, 'scn_intro', windowTicks, { mode: 'compressed' });
  assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
  assert.equal(fitted.mode, 'compressed');
  const entry = fitted.project.scenes[0];
  const afterOrder = entry.objectCues
    .slice()
    .sort((a, b) => a.cueTicks - b.cueTicks)
    .map((cue) => cue.layerId);
  assert.deepEqual(afterOrder, beforeOrder);

  for (const stroke of entry.timing.strokes) {
    assert.equal(Number.isInteger(stroke.startTicks), true);
    assert.equal(Number.isInteger(stroke.endTicks), true);
    assert.ok(stroke.endTicks >= stroke.startTicks);
  }
  assert.ok(
    entry.timing.strokes.some((stroke) => stroke.endTicks === stroke.startTicks),
    'expected at least one zero-time path (cards fill reveals no new PNG pixels)',
  );
  assert.ok(
    entry.timing.strokes.some((stroke) => stroke.endTicks > stroke.startTicks),
    'expected at least one stroke that still draws',
  );
  const last = Math.max(...entry.timing.strokes.map((stroke) => stroke.endTicks));
  assert.ok(last <= windowTicks, `last stroke ended at ${last}, window was ${windowTicks}`);
  assert.equal(
    entry.objectCues.reduce((sum, cue) => sum + (cue.drawDurationTicks ?? 0), 0),
    windowTicks,
  );

  const lengths = new Map(beforeOrder.map((layerId) => {
    const ids = new Set(objectPathIds(scene, layerId));
    const length = entry.timing.strokes
      .filter((stroke) => ids.has(stroke.pathId))
      .reduce((sum, stroke) => sum + stroke.lengthPx, 0);
    return [layerId, length];
  }));
  const total = [...lengths.values()].reduce((sum, length) => sum + length, 0);
  for (const cue of entry.objectCues) {
    const length = /** @type {number} */ (lengths.get(cue.layerId));
    const ticks = cue.drawDurationTicks ?? 0;
    const ideal = windowTicks * (length / total);
    assert.ok(Math.abs(ticks - ideal) < TICKS_PER_FRAME, `${cue.layerId} got ${ticks} ticks, share was ${ideal}`);
  }
});

test('the default fit window is the gap before the next cue, minus the end hold', () => {
  const created = createProject('prj_fit', 'Fit', [
    { scene: fixtureScene('scn_intro', 'Intro') },
    { scene: fixtureScene('scn_next', 'Next') },
  ]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  const cued = setSceneCue(created.project, 'scn_next', 200 * TICKS_PER_FRAME);
  assert.equal(cued.ok, true, JSON.stringify(cued.errors));
  const held = setSceneHold(cued.project, 'scn_intro', 10 * TICKS_PER_FRAME);
  assert.equal(held.ok, true, JSON.stringify(held.errors));
  const fitted = fitSceneDrawWindow(held.project, 'scn_intro', undefined, { mode: 'compressed' });
  assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
  assert.equal(fitted.windowTicks, 190 * TICKS_PER_FRAME);
  const last = Math.max(...fitted.project.scenes[0].timing.strokes.map((stroke) => stroke.endTicks));
  assert.equal(last, fitted.windowTicks);
  assert.equal(fitted.project.scenes[0].holdTicks, 10 * TICKS_PER_FRAME);
  assert.equal(fitted.project.scenes[0].timing.durationTicks, last + 10 * TICKS_PER_FRAME);
});

test('a duration or window that is too short is refused and the timing stays', () => {
  const session = new ProjectSession();
  assert.equal(session.create('prj_fit', 'Fit', [{ scene: fixtureScene() }]).ok, true);
  const before = session.project;
  assert.ok(before);

  // Cards has three paths; the fill uncovers no new PNG pixels after the
  // outlines, so only two strokes need a tick.
  const short = session.setObjectDrawDuration('scn_intro', 'lyr_cards', 1);
  assert.equal(short.ok, false);
  assert.equal(short.errors[0].code, 'duration.too-short');
  assert.equal(short.errors[0].minimumTicks, 2);
  assert.match(short.errors[0].message, /2 ticks/);
  assert.equal(session.project, before);

  const zero = session.fitSceneDrawWindow('scn_intro', 0, { mode: 'compressed' });
  assert.equal(zero.ok, false);
  assert.equal(zero.errors[0].code, 'duration.too-short');
  assert.equal(zero.errors[0].minimumTicks, 5);
  assert.match(zero.errors[0].message, /5 ticks/);
  assert.equal(session.project, before);

  const negative = session.fitSceneDrawWindow('scn_intro', -TICKS_PER_FRAME, { mode: 'compressed' });
  assert.equal(negative.ok, false);
  assert.equal(negative.errors[0].code, 'duration.too-short');
  assert.match(negative.errors[0].message, /5 ticks/);
  assert.equal(session.project, before);
});

test('a project with no durations set renders the same frames as the fixed pen speed', () => {
  const scene = fixtureScene();
  const natural = resolveTimeline(scene);
  const created = createProject('prj_fit', 'Fit', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  assert.ok(created.project.scenes[0].objectCues.every((cue) => cue.drawDurationTicks === null));
  assert.deepEqual(
    created.project.scenes[0].timing.strokes.map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]),
    natural.strokes.map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]),
  );
  for (const frame of [0, 4, 11, natural.durationFrames]) {
    assert.equal(
      rawFrameSha256(renderFrameToBitmap(created.project.scenes[0].timeline, frame)),
      rawFrameSha256(renderFrameToBitmap(natural, frame)),
      `frame ${frame} changed while no duration was set`,
    );
  }
});

test('fitted durations survive save and reopen, and a schema 2 project still opens', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-save-'));
  try {
    const session = new ProjectSession();
    assert.equal(session.create('prj_fit', 'Fit', [{ scene: fixtureScene() }]).ok, true);
    assert.equal(session.setObjectDrawDuration('scn_intro', 'lyr_desk', 15 * TICKS_PER_FRAME).ok, true);
    const before = session.project?.scenes[0];
    assert.ok(before);
    assert.equal(session.save(dir).ok, true);
    const savedText = readFileSync(join(dir, PROJECT_FILE), 'utf8');
    const saved = JSON.parse(savedText);
    assert.equal(saved.schemaVersion, PROJECT_SCHEMA_VERSION);
    session.close();
    assert.equal(session.open(dir).ok, true);
    assert.deepEqual(session.project?.scenes[0].objectCues, before.objectCues);
    assert.deepEqual(session.project?.scenes[0].timing, before.timing);

    saved.schemaVersion = 2;
    for (const scene of saved.scenes) {
      for (const cue of scene.objectCues) delete cue.drawDurationTicks;
    }
    writeFileSync(join(dir, PROJECT_FILE), `${JSON.stringify(saved, null, 2)}\n`);
    const opened = loadProject(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    assert.equal(opened.project.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.ok(opened.project.scenes[0].objectCues.every((cue) => cue.drawDurationTicks === null));
    assert.ok(opened.project.scenes[0].objectCues.every((cue) => cue.reveal.mode === 'draw'));
    assert.deepEqual(opened.project.scenes[0].timing.strokes, saved.scenes[0].timing.strokes);

    const legacy = migrateProjectDocument({
      schemaVersion: 2,
      kind: 'animation-studio-project',
      id: 'prj_legacy',
      name: 'Legacy',
      fps: 30,
      ticksPerSecond: 600,
      narration: null,
      scenes: [{
        id: 'scn_intro',
        name: 'Intro',
        order: 0,
        source: { directory: 'scenes/scn_intro', manifest: 'handoff.json', manifestSha256: 'a'.repeat(64) },
        timing: { strokes: [], durationTicks: 0 },
        approval: { status: 'unapproved' },
        cueTicks: 0,
        holdTicks: 0,
        objectCues: [{ layerId: 'lyr_desk', cueTicks: 40 }],
      }],
    });
    assert.equal(legacy.ok, true);
    assert.equal(legacy.document.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.equal(legacy.document.scenes[0].objectCues[0].drawDurationTicks, null);
    assert.equal(legacy.document.scenes[0].objectCues[0].reveal.mode, 'draw');
    assert.equal(legacy.document.scenes[0].objectCues[0].cueTicks, 40);
  } finally {
    cleanup(dir);
  }
});

test('preview frame N and export frame N of a fitted scene share one raw frame hash', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-frame-'));
  try {
    const scene = fixtureScene();
    const session = new ProjectSession();
    assert.equal(session.create('prj_fit', 'Fit', [{ scene, approval: approve(scene) }]).ok, true);
    const wav = join(dir, 'voice.wav');
    writeFileSync(wav, buildPcmWav({ durationTicks: 400 * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }));
    assert.equal(session.importNarration(wav).ok, true);
    assert.equal(session.fitSceneDrawWindow('scn_intro', 90 * TICKS_PER_FRAME, { mode: 'compressed' }).ok, true);
    assert.equal(session.save(dir).ok, true);
    const project = session.project;
    assert.ok(project);
    const frozen = session.freeze('cut_fit');
    assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));

    const frame = 12;
    const opened = openProjectPreview(project, 'scn_intro');
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    const preview = opened.ok ? opened.preview : new ProjectPreview(project, 'scn_intro');
    preview.seek(frame);
    const previewBitmap = preview.render();
    assert.ok(previewBitmap);
    const exported = composeExportFrame(frozen.snapshot, frame);
    assert.equal(exported.localFrame, frame);
    assert.equal(exported.sceneId, 'scn_intro');
    assert.equal(rawFrameSha256(previewBitmap), rawFrameSha256(exported.source));
    assert.deepEqual(
      frozen.snapshot.scenes[0].timing.strokes.map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]),
      project.scenes[0].timing.strokes.map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]),
    );
    assert.ok(frozen.snapshot.scenes[0].objectCues.some((cue) => cue.drawDurationTicks !== null));
  } finally {
    cleanup(dir);
  }
});

test('saveProject writes a current-schema document that validates after a round trip', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-schema-'));
  try {
    const created = createProject('prj_fit', 'Fit', [{ scene: fixtureScene() }]);
    assert.equal(created.ok, true);
    const saved = saveProject(dir, created.project);
    assert.equal(saved.ok, true, JSON.stringify(saved.errors));
    assert.equal(saved.project.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.ok(saved.project.scenes[0].objectCues.every((cue) => cue.drawDurationTicks === null));
    assert.ok(saved.project.scenes[0].objectCues.every((cue) => cue.reveal.mode === 'draw'));
  } finally {
    cleanup(dir);
  }
});

test('fitting 1000 px ink and 9000 px fill to 60 frames caps fill at 25% and still ends on time', () => {
  const durationTicks = 60 * TICKS_PER_FRAME;
  const scheduled = scheduleObjectDrawing([
    { lengthPx: 1000, pass: 'ink' },
    { lengthPx: 9000, pass: 'fill' },
  ], durationTicks);
  assert.equal(scheduled.ok, true);
  if (!scheduled.ok) return;
  const inkTicks = scheduled.spans[0].endTicks - scheduled.spans[0].startTicks;
  const fillTicks = scheduled.spans[1].endTicks - scheduled.spans[1].startTicks;
  const drawingTicks = inkTicks + fillTicks;
  assert.ok(drawingTicks > 0);
  assert.ok(
    fillTicks / drawingTicks <= FILL_TIME_CAP + 1e-9,
    `fill share was ${fillTicks / drawingTicks}, cap is ${FILL_TIME_CAP}`,
  );
  assert.equal(scheduled.spans[1].endTicks, durationTicks);
  assert.ok(Math.abs(durationTicks - durationTicks) <= TICKS_PER_FRAME);

  const dir = mkdtempSync(join(tmpdir(), 'fit-cap-'));
  try {
    const scene = writeInkFillScene(dir, {
      inkPoints: pathOfLength(1000, 8),
      fillPoints: pathOfLength(9000, 40),
      fillColor: '#111111',
      canvas: { width: 320, height: 200 },
    });
    const created = createProject('prj_cap', 'Cap', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const timed = setObjectDrawDuration(created.project, scene.id, 'lyr_obj', durationTicks);
    assert.equal(timed.ok, true, JSON.stringify(timed.errors));
    const entry = timed.project.scenes[0];
    const byPass = new Map(entry.scene.paths.map((p) => [p.id, p.pass]));
    let ink = 0;
    let fill = 0;
    for (const stroke of entry.timing.strokes) {
      const ticks = stroke.endTicks - stroke.startTicks;
      if (byPass.get(stroke.pathId) === 'fill') fill += ticks;
      else ink += ticks;
    }
    assert.ok(fill / (ink + fill) <= FILL_TIME_CAP + 1e-9);
    const span = spanOf(entry.timing, entry.scene.drawOrder);
    assert.ok(Math.abs(span.ticks - durationTicks) <= TICKS_PER_FRAME);
  } finally {
    cleanup(dir);
  }
});

test('an exact retrace path gets zero draw ticks; the object still ends on time and the final hash is unchanged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-retrace-'));
  try {
    const line = /** @type {Array<[number, number]>} */ ([[20, 40], [220, 40]]);
    const scene = writeInkPathsScene(dir, {
      paths: [
        { id: 'pth_ink', points: line },
        { id: 'pth_retrace', points: line.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])) },
      ],
      paintInkOnPng: true,
    });
    const created = createProject('prj_retrace', 'Retrace', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const natural = created.project.scenes[0];
    const finalNatural = rawFrameSha256(
      renderFrameToBitmap(natural.timeline, natural.timeline.durationFrames),
    );

    const durationTicks = 30 * TICKS_PER_FRAME;
    const timed = setObjectDrawDuration(created.project, scene.id, 'lyr_obj', durationTicks);
    assert.equal(timed.ok, true, JSON.stringify(timed.errors));
    const entry = timed.project.scenes[0];
    const retrace = entry.timing.strokes.find((s) => s.pathId === 'pth_retrace');
    const first = entry.timing.strokes.find((s) => s.pathId === 'pth_ink');
    assert.ok(retrace && first);
    assert.equal(retrace.endTicks - retrace.startTicks, 0);
    assert.ok(first.endTicks - first.startTicks > 0);
    const span = spanOf(entry.timing, ['pth_ink', 'pth_retrace']);
    assert.ok(
      Math.abs(span.ticks - durationTicks) <= TICKS_PER_FRAME,
      `object span ${span.ticks} vs duration ${durationTicks}`,
    );
    const finalTimed = rawFrameSha256(
      renderFrameToBitmap(entry.timeline, entry.timeline.durationFrames),
    );
    assert.equal(finalTimed, finalNatural);
  } finally {
    cleanup(dir);
  }
});

test('a fixture with no redundant paths keeps the same stroke ticks as length × pass weight alone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-noreund-'));
  try {
    const scene = writeInkPathsScene(dir, {
      paths: [
        { id: 'pth_a', points: [[10, 20], [210, 20]] },
        { id: 'pth_b', points: [[10, 80], [210, 80]] },
      ],
      paintInkOnPng: true,
    });
    const created = createProject('prj_noreund', 'No redundant', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const durationTicks = 40 * TICKS_PER_FRAME;
    const base = resolveTimeline(scene);
    const group = base.strokes.filter((s) => s.layerId === 'lyr_obj');
    const expected = scheduleObjectDrawing(
      group.map((s) => ({ lengthPx: s.lengthPx, pass: /** @type {'ink'} */ ('ink'), zeroTime: false })),
      durationTicks,
    );
    assert.equal(expected.ok, true);
    if (!expected.ok) return;

    const timed = setObjectDrawDuration(created.project, scene.id, 'lyr_obj', durationTicks);
    assert.equal(timed.ok, true, JSON.stringify(timed.errors));
    const entry = timed.project.scenes[0];
    const byId = new Map(entry.timing.strokes.map((s) => [s.pathId, s]));
    for (let i = 0; i < group.length; i += 1) {
      const stroke = byId.get(group[i].pathId);
      assert.ok(stroke);
      const cue = entry.objectCues.find((c) => c.layerId === 'lyr_obj')?.cueTicks ?? 0;
      assert.equal(stroke.startTicks - cue, expected.spans[i].startTicks);
      assert.equal(stroke.endTicks - cue, expected.spans[i].endTicks);
    }
  } finally {
    cleanup(dir);
  }
});

test('preview and export frame hashes match after freezing a fitted scene that has a zero-time path', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-zero-freeze-'));
  try {
    const line = /** @type {Array<[number, number]>} */ ([[30, 50], [230, 50]]);
    const scene = writeInkPathsScene(dir, {
      paths: [
        { id: 'pth_ink', points: line },
        { id: 'pth_retrace', points: line.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])) },
      ],
      paintInkOnPng: true,
    });
    const session = new ProjectSession();
    assert.equal(session.create('prj_zero_freeze', 'Zero freeze', [{
      scene,
      approval: approve(scene),
    }]).ok, true);
    const wav = join(dir, 'voice.wav');
    writeFileSync(wav, buildPcmWav({ durationTicks: 200 * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }));
    assert.equal(session.importNarration(wav).ok, true);
    assert.equal(session.setObjectDrawDuration(scene.id, 'lyr_obj', 24 * TICKS_PER_FRAME).ok, true);
    const project = session.project;
    assert.ok(project);
    const zero = project.scenes[0].timing.strokes.find((s) => s.pathId === 'pth_retrace');
    assert.equal(zero?.endTicks - (zero?.startTicks ?? 0), 0);
    assert.equal(session.save(dir).ok, true);
    const frozen = session.freeze('cut_zero');
    assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));

    const frame = 8;
    const opened = openProjectPreview(project, scene.id);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    const preview = opened.ok ? opened.preview : new ProjectPreview(project, scene.id);
    preview.seek(frame);
    const previewBitmap = preview.render();
    assert.ok(previewBitmap);
    const exported = composeExportFrame(frozen.snapshot, frame);
    assert.equal(rawFrameSha256(previewBitmap), rawFrameSha256(exported.source));
  } finally {
    cleanup(dir);
  }
});

test('fitting a dense object of 880 paths completes in under 10 seconds', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-dense-'));
  try {
    /** @type {Array<{ id: string, points: Array<[number, number]> }>} */
    const paths = [];
    for (let i = 0; i < 880; i += 1) {
      const y = 10 + (i % 160);
      const x0 = 10 + Math.floor(i / 160) * 20;
      paths.push({ id: `pth_${i}`, points: [[x0, y], [x0 + 12, y]] });
    }
    const scene = writeInkPathsScene(dir, {
      paths,
      paintInkOnPng: true,
      canvas: { width: 320, height: 200 },
    });
    const created = createProject('prj_dense', 'Dense', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const started = performance.now();
    const timed = setObjectDrawDuration(created.project, scene.id, 'lyr_obj', 120 * TICKS_PER_FRAME);
    const elapsedMs = performance.now() - started;
    assert.equal(timed.ok, true, JSON.stringify(timed.errors));
    assert.ok(elapsedMs < 10_000, `fit took ${elapsedMs.toFixed(0)} ms`);
  } finally {
    cleanup(dir);
  }
});

test('new-pixel threshold constants match the decision record', () => {
  assert.equal(NEW_PIXEL_ABS_MAX, 50);
  assert.equal(NEW_PIXEL_SHARE_MAX, 0.02);
  assert.equal(belowNewPixelThreshold(0, 100), true);
  assert.equal(belowNewPixelThreshold(49, 100), true);
  assert.equal(belowNewPixelThreshold(1, 1000), true);
  assert.equal(belowNewPixelThreshold(50, 100), false);
});

test('a near-white fill gets zero draw time and the final frame hash is unchanged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-white-'));
  try {
    const scene = writeInkFillScene(dir, {
      inkPoints: [[10, 10], [110, 10]],
      fillPoints: [[10, 40], [210, 40]],
      fillColor: '#FAFAFA',
    });
    const created = createProject('prj_white', 'White', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const natural = created.project.scenes[0];
    const finalNatural = rawFrameSha256(
      renderFrameToBitmap(natural.timeline, natural.timeline.durationFrames),
    );

    const durationTicks = 30 * TICKS_PER_FRAME;
    const timed = setObjectDrawDuration(created.project, scene.id, 'lyr_obj', durationTicks);
    assert.equal(timed.ok, true, JSON.stringify(timed.errors));
    const entry = timed.project.scenes[0];
    const fillId = entry.scene.paths.find((p) => p.pass === 'fill')?.id;
    assert.ok(fillId);
    const fillStroke = entry.timing.strokes.find((s) => s.pathId === fillId);
    assert.ok(fillStroke);
    assert.equal(fillStroke.endTicks - fillStroke.startTicks, 0);

    const finalTimed = rawFrameSha256(
      renderFrameToBitmap(entry.timeline, entry.timeline.durationFrames),
    );
    assert.equal(finalTimed, finalNatural);

    const projectDir = join(dir, 'project');
    mkdirSync(projectDir);
    const saved = saveProject(projectDir, timed.project);
    assert.equal(saved.ok, true, JSON.stringify(saved.errors));
    const reopened = loadProject(projectDir);
    assert.equal(reopened.ok, true, JSON.stringify(reopened.errors));
    const fillAgain = reopened.project.scenes[0].timing.strokes.find((s) => s.pathId === fillId);
    assert.equal(fillAgain?.endTicks - fillAgain?.startTicks, 0);
  } finally {
    cleanup(dir);
  }
});

test('re-fitting changes only stroke ticks; draw order and path geometry stay the same', () => {
  const scene = fixtureScene();
  const created = createProject('prj_fit', 'Fit', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  const before = created.project.scenes[0];
  const beforePaths = before.scene.paths.map((p) => ({
    id: p.id,
    layerId: p.layerId,
    pass: p.pass,
    points: p.points.map((pt) => [pt[0], pt[1]]),
  }));
  const beforeOrder = [...before.scene.drawOrder];
  const beforeStack = before.scene.layers.map((l) => [l.id, l.stackIndex]);

  const fitted = fitSceneDrawWindow(created.project, 'scn_intro', 90 * TICKS_PER_FRAME, { mode: 'compressed' });
  assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
  const after = fitted.project.scenes[0];
  assert.deepEqual(after.scene.drawOrder, beforeOrder);
  assert.deepEqual(after.scene.layers.map((l) => [l.id, l.stackIndex]), beforeStack);
  assert.deepEqual(
    after.scene.paths.map((p) => ({
      id: p.id,
      layerId: p.layerId,
      pass: p.pass,
      points: p.points.map((pt) => [pt[0], pt[1]]),
    })),
    beforePaths,
  );
  assert.notDeepEqual(
    after.timing.strokes.map((s) => [s.pathId, s.startTicks, s.endTicks]),
    before.timing.strokes.map((s) => [s.pathId, s.startTicks, s.endTicks]),
  );
});

/**
 * Zig-zag polyline of approximately `lengthPx` inside a 300-wide strip.
 * @param {number} lengthPx
 * @param {number} y0
 * @returns {Array<[number, number]>}
 */
function pathOfLength(lengthPx, y0) {
  /** @type {Array<[number, number]>} */
  const points = [[10, y0]];
  let left = lengthPx;
  let x = 10;
  let y = y0;
  let dir = 1;
  const xMin = 10;
  const xMax = 310;
  while (left > 1e-6) {
    const room = dir > 0 ? xMax - x : x - xMin;
    const step = Math.min(left, Math.max(room, 0));
    if (step <= 0) {
      y += 2;
      points.push([x, y]);
      left -= 2;
      dir *= -1;
      continue;
    }
    x += dir * step;
    left -= step;
    points.push([x, y]);
    if (left > 1e-6) {
      y += 2;
      points.push([x, y]);
      left -= 2;
      dir *= -1;
    }
  }
  return points;
}

/**
 * Synthetic single-layer ink scene. Optionally paints opaque ink onto the
 * layer PNG along each path so the new-pixel measure has something to count.
 * @param {string} parent
 * @param {{
 *   paths: Array<{ id: string, points: Array<[number, number]> }>,
 *   paintInkOnPng?: boolean,
 *   canvas?: { width: number, height: number },
 * }} opts
 */
function writeInkPathsScene(parent, opts) {
  const dir = join(parent, 'src_ink');
  mkdirSync(join(dir, 'layers'), { recursive: true });
  const w = opts.canvas?.width ?? 320;
  const h = opts.canvas?.height ?? 180;
  const pixels = new Uint8Array(w * h * 4);
  if (opts.paintInkOnPng) {
    for (const path of opts.paths) {
      stampPolyline(pixels, w, h, path.points, 3, [31, 41, 51, 255]);
    }
  }
  writeFileSync(join(dir, 'reference.png'), encodePng(pixels, w, h));
  writeFileSync(join(dir, 'layers', 'obj.png'), encodePng(pixels, w, h));
  const handoff = {
    schemaVersion: 1,
    sceneId: 'fixture-ink-paths',
    name: 'Ink paths',
    canvas: { width: w, height: h },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: [{ id: 'lyr_obj', name: 'Object', file: 'layers/obj.png' }],
    paths: opts.paths.map((path) => ({
      id: path.id,
      layerId: 'lyr_obj',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: path.points,
    })),
    drawOrder: opts.paths.map((path) => path.id),
  };
  writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify(handoff, null, 2)}\n`);
  const imported = importPreparedScene(dir);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return remasterScene(imported.scene, 'scn_obj', 'Object');
}

/**
 * @param {Uint8Array} pixels
 * @param {number} width
 * @param {number} height
 * @param {ReadonlyArray<readonly [number, number]>} points
 * @param {number} radius
 * @param {ReadonlyArray<number>} rgba
 */
function stampPolyline(pixels, width, height, points, radius, rgba) {
  const segments = points.length === 1
    ? [[points[0], points[0]]]
    : points.slice(1).map((p, i) => [points[i], p]);
  for (const [a, b] of segments) {
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - radius - 1));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0]) + radius + 1));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - radius - 1));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(a[1], b[1]) + radius + 1));
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const px = x + 0.5;
        const py = y + 0.5;
        let t = len2 === 0 ? 0 : ((px - a[0]) * dx + (py - a[1]) * dy) / len2;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const ex = px - (a[0] + t * dx);
        const ey = py - (a[1] + t * dy);
        if (ex * ex + ey * ey > radius * radius) continue;
        const i = (y * width + x) * 4;
        pixels[i] = rgba[0];
        pixels[i + 1] = rgba[1];
        pixels[i + 2] = rgba[2];
        pixels[i + 3] = rgba[3];
      }
    }
  }
}

/**
 * @param {string} parent
 * @param {{
 *   inkPoints: Array<[number, number]>,
 *   fillPoints: Array<[number, number]>,
 *   fillColor: string,
 *   canvas?: { width: number, height: number },
 * }} opts
 */
function writeInkFillScene(parent, opts) {
  const dir = join(parent, 'src_obj');
  mkdirSync(join(dir, 'layers'), { recursive: true });
  const w = opts.canvas?.width ?? 320;
  const h = opts.canvas?.height ?? 180;
  const blank = new Uint8Array(w * h * 4);
  writeFileSync(join(dir, 'reference.png'), encodePng(blank, w, h));
  writeFileSync(join(dir, 'layers', 'obj.png'), encodePng(blank, w, h));
  const handoff = {
    schemaVersion: 1,
    sceneId: 'fixture-ink-fill',
    name: 'Ink and fill',
    canvas: { width: w, height: h },
    colorRoles: {
      'ink.primary': '#1F2933',
      'fill.area': opts.fillColor,
    },
    reference: { file: 'reference.png' },
    layers: [{ id: 'lyr_obj', name: 'Object', file: 'layers/obj.png' }],
    paths: [
      {
        id: 'pth_ink',
        layerId: 'lyr_obj',
        type: 'polyline',
        pass: 'ink',
        colorRole: 'ink.primary',
        points: opts.inkPoints,
      },
      {
        id: 'pth_fill',
        layerId: 'lyr_obj',
        type: 'polyline',
        pass: 'fill',
        colorRole: 'fill.area',
        points: opts.fillPoints,
      },
    ],
    drawOrder: ['pth_ink', 'pth_fill'],
  };
  writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify(handoff, null, 2)}\n`);
  const imported = importPreparedScene(dir);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return remasterScene(imported.scene, 'scn_obj', 'Object');
}

test('paced fit finishes inside the 30–80% band and holds the finished picture', () => {
  const scene = fixtureScene();
  const created = createProject('prj_paced', 'Paced', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  const windowTicks = 300 * TICKS_PER_FRAME;
  const fitted = fitSceneDrawWindow(created.project, 'scn_intro', windowTicks);
  assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
  assert.equal(fitted.mode, 'paced');
  assert.ok(fitted.drawingTicks !== undefined);
  const drawingTicks = /** @type {number} */ (fitted.drawingTicks);
  const share = drawingTicks / windowTicks;
  assert.ok(share >= PACED_DRAWING_SHARE_MIN - 1e-9, `drawing share ${share}`);
  assert.ok(share <= PACED_DRAWING_SHARE_MAX + 1e-9, `drawing share ${share}`);

  const entry = fitted.project.scenes[0];
  const last = Math.max(...entry.timing.strokes.map((s) => s.endTicks));
  assert.ok(last <= drawingTicks + TICKS_PER_FRAME, `last ${last} drawing ${drawingTicks}`);
  assert.equal(entry.timing.durationTicks, windowTicks);
  assert.ok(entry.timing.durationTicks - last >= windowTicks - drawingTicks - TICKS_PER_FRAME);
  assert.ok(
    entry.timing.durationTicks - last >= 2 * TICKS_PER_SECOND,
    `hold ticks ${entry.timing.durationTicks - last}`,
  );
});

test('paced fit keeps tip speed at or under the pace ceiling and lifts distant strokes for 2+ frames', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paced-lift-'));
  try {
    const near = pathOfLength(400, 40);
    const far = pathOfLength(200, 200).map((pt) => /** @type {[number, number]} */ ([pt[0] + 400, pt[1]]));
    const scene = writeInkPathsScene(dir, {
      paths: [
        { id: 'pth_ink', points: near },
        { id: 'pth_ink2', points: far },
      ],
      canvas: { width: 800, height: 400 },
    });
    const created = createProject('prj_paced', 'Paced', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const windowTicks = 240 * TICKS_PER_FRAME;
    const fitted = fitSceneDrawWindow(created.project, 'scn_obj', windowTicks);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const timeline = fitted.project.scenes[0].timeline;
    const pen = loadDefaultPen();
    const tipPen = pen.ok ? pen.pen : { rest: { x: 0, y: 0 }, liftOffset: { x: 0, y: -12 } };
    const speeds = penTipSpeedsPxPerSec(timeline, tipPen);
    assert.ok(speeds.length > 0);
    assert.ok(
      Math.max(...speeds) <= PACE_CEILING_PX_PER_SECOND + 1e-6,
      `peak tip speed ${Math.max(...speeds)}`,
    );
    const jumps = liftAndJumpMetrics(timeline);
    assert.equal(jumps.jumps.length, 0);
    const longGap = jumps.lifts.find((lift) => lift.jumpPx > PACED_SHORT_HOP_PX);
    assert.ok(longGap, 'the fixture move should be longer than a short hop');
    assert.ok(longGap.liftFrames >= PACED_MIN_LIFT_FRAMES, `lift ${longGap.liftFrames}`);
  } finally {
    cleanup(dir);
  }
});

test('a 100 px hop lifts for one frame, a 200 px move lifts for at least two, and 8 px still chains', () => {
  assert.equal(pacedLiftTicks([0, 0], [PACED_CHAIN_DISTANCE_PX, 0]), 0);
  const travel100 = Math.ceil((100 * TICKS_PER_SECOND) / PACE_CEILING_PX_PER_SECOND);
  assert.ok(travel100 < TICKS_PER_FRAME, `100 px travel ${travel100} ticks`);
  assert.equal(pacedLiftTicks([0, 0], [100, 0]), Math.max(TICKS_PER_FRAME, travel100));
  assert.equal(pacedLiftTicks([0, 0], [100, 0]), TICKS_PER_FRAME);
  assert.equal(pacedLiftTicks([0, 0], [PACED_SHORT_HOP_PX, 0]), TICKS_PER_FRAME);
  assert.ok(pacedLiftTicks([0, 0], [200, 0]) >= PACED_MIN_LIFT_FRAMES * TICKS_PER_FRAME);
  assert.ok(pacedLiftTicks([0, 0], [PACED_SHORT_HOP_PX + 0.1, 0]) >= PACED_MIN_LIFT_FRAMES * TICKS_PER_FRAME);

  const hop = schedulePacedDrawing([
    { lengthPx: 10, pass: 'ink', start: [0, 0], end: [10, 0] },
    { lengthPx: 10, pass: 'ink', start: [110, 0], end: [120, 0] },
  ], 200);
  assert.equal(hop.ok, true);
  if (hop.ok) assert.equal(hop.liftTicks[0], TICKS_PER_FRAME);

  const far = schedulePacedDrawing([
    { lengthPx: 10, pass: 'ink', start: [0, 0], end: [10, 0] },
    { lengthPx: 10, pass: 'ink', start: [210, 0], end: [220, 0] },
  ], 400);
  assert.equal(far.ok, true);
  if (far.ok) assert.ok(far.liftTicks[0] >= PACED_MIN_LIFT_FRAMES * TICKS_PER_FRAME);
});

test('nearby stroke starts chain with no lift under the paced rule', () => {
  assert.equal(pacedLiftTicks([0, 0], [PACED_CHAIN_DISTANCE_PX, 0]), 0);
  assert.equal(
    pacedLiftTicks([0, 0], [PACED_CHAIN_DISTANCE_PX + 0.1, 0]),
    TICKS_PER_FRAME,
  );
  const scheduled = schedulePacedDrawing([
    {
      lengthPx: 100,
      pass: 'ink',
      start: [0, 0],
      end: [100, 0],
    },
    {
      lengthPx: 100,
      pass: 'ink',
      start: [105, 0],
      end: [205, 0],
    },
  ], 80);
  assert.equal(scheduled.ok, true);
  if (!scheduled.ok) return;
  assert.equal(scheduled.liftTicks[0], 0);
  assert.equal(scheduled.spans[1].startTicks, scheduled.spans[0].endTicks);
});

test('a scene too dense for the paced ceiling is refused with named objects and unchanged ticks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paced-dense-'));
  try {
    // Zig-zag stays in x∈[10,310]; 80k px needs ~530 px of height at y0=40.
    const scene = writeInkPathsScene(dir, {
      paths: [{ id: 'pth_ink', points: pathOfLength(80_000, 40) }],
      canvas: { width: 320, height: 600 },
    });
    const created = createProject('prj_dense', 'Dense', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const before = created.project.scenes[0].timing.strokes
      .map((s) => [s.pathId, s.startTicks, s.endTicks]);
    const windowTicks = 30 * TICKS_PER_FRAME;
    const fitted = fitSceneDrawWindow(created.project, 'scn_obj', windowTicks);
    assert.equal(fitted.ok, false);
    assert.equal(fitted.errors[0].code, 'duration.too-dense');
    assert.match(fitted.errors[0].message, /lyr_obj/);
    assert.match(fitted.errors[0].message, /px needs/);
    assert.match(fitted.errors[0].message, /s/);
    assert.deepEqual(
      created.project.scenes[0].timing.strokes.map((s) => [s.pathId, s.startTicks, s.endTicks]),
      before,
    );
  } finally {
    cleanup(dir);
  }
});

test('compressed fit still matches decision 0024 on the prepared-scene fixture', () => {
  const scene = fixtureScene();
  const created = createProject('prj_fit', 'Fit', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  const windowTicks = 90 * TICKS_PER_FRAME;
  const a = fitSceneDrawWindow(created.project, 'scn_intro', windowTicks, { mode: 'compressed' });
  const b = fitSceneDrawWindow(created.project, 'scn_intro', windowTicks, { mode: 'compressed' });
  assert.equal(a.ok, true, JSON.stringify(a.errors));
  assert.equal(b.ok, true, JSON.stringify(b.errors));
  assert.deepEqual(
    a.project.scenes[0].timing.strokes.map((s) => [s.pathId, s.startTicks, s.endTicks]),
    b.project.scenes[0].timing.strokes.map((s) => [s.pathId, s.startTicks, s.endTicks]),
  );
  assert.equal(
    a.project.scenes[0].objectCues.reduce((sum, cue) => sum + (cue.drawDurationTicks ?? 0), 0),
    windowTicks,
  );
});

test('null-duration objects keep the same frame hashes after the paced fit lands in the tree', () => {
  const scene = fixtureScene();
  const natural = resolveTimeline(scene);
  const created = createProject('prj_null', 'Null', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  assert.ok(created.project.scenes[0].objectCues.every((cue) => cue.drawDurationTicks === null));
  for (const frame of [0, 5, 12, natural.durationFrames]) {
    assert.equal(
      rawFrameSha256(renderFrameToBitmap(created.project.scenes[0].timeline, frame)),
      rawFrameSha256(renderFrameToBitmap(natural, frame)),
      `frame ${frame}`,
    );
  }
});

test('preview and export share one raw frame hash on a paced fixture scene', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paced-parity-'));
  try {
    const scene = fixtureScene();
    const session = new ProjectSession();
    assert.equal(session.create('prj_paced', 'Paced', [{ scene, approval: approve(scene) }]).ok, true);
    const wav = join(dir, 'voice.wav');
    writeFileSync(wav, buildPcmWav({ durationTicks: 400 * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }));
    assert.equal(session.importNarration(wav).ok, true);
    assert.equal(session.fitSceneDrawWindow('scn_intro', 180 * TICKS_PER_FRAME).ok, true);
    assert.equal(session.save(dir).ok, true);
    const project = session.project;
    assert.ok(project);
    const frozen = session.freeze('cut_paced');
    assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
    const frame = 8;
    const opened = openProjectPreview(project, 'scn_intro');
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    const preview = opened.ok ? opened.preview : new ProjectPreview(project, 'scn_intro');
    preview.seek(frame);
    const previewBitmap = preview.render();
    assert.ok(previewBitmap);
    const exported = composeExportFrame(frozen.snapshot, frame);
    assert.equal(rawFrameSha256(previewBitmap), rawFrameSha256(exported.source));
  } finally {
    cleanup(dir);
  }
});

test('pacedDrawingBudget refuses above the 80% ceiling and slows to the 30% floor', async () => {
  const { pacedDrawingBudget } = await import('./draw-duration.js');
  const window = 1000;
  const floor = pacedDrawingBudget(window, 100);
  assert.equal(floor.ok, true);
  if (floor.ok) assert.equal(floor.drawingTicks, Math.ceil(PACED_DRAWING_SHARE_MIN * window));
  const refuse = pacedDrawingBudget(window, Math.floor(PACED_DRAWING_SHARE_MAX * window) + 1);
  assert.equal(refuse.ok, false);
});

test('a fit between 65% and 80% of the window succeeds', async () => {
  const { pacedDrawingBudget } = await import('./draw-duration.js');
  const window = 10_000;
  const minimum = Math.floor(0.65 * window) + 1;
  assert.ok(minimum < Math.floor(0.80 * window));
  const result = pacedDrawingBudget(window, minimum);
  assert.equal(result.ok, true, JSON.stringify(result));
  if (result.ok) assert.equal(result.drawingTicks, minimum);
});

test('a fit over 80% of the window is refused', async () => {
  const { pacedDrawingBudget } = await import('./draw-duration.js');
  const window = 10_000;
  const result = pacedDrawingBudget(window, Math.floor(0.80 * window) + 1);
  assert.equal(result.ok, false);
});

/**
 * Pre-C043 minimum: every live stroke travels, and every neighbour gets a lift.
 * @param {ReadonlyArray<{ lengthPx: number, pass: 'ink' | 'fill', zeroTime?: boolean, start: readonly [number, number], end: readonly [number, number] }>} strokes
 */
function dabByDabMinimum(strokes) {
  let ticks = 0;
  for (let i = 0; i < strokes.length; i += 1) {
    if (!strokes[i].zeroTime) ticks += pacedStrokeMinimumTicks(strokes[i].lengthPx);
    if (i > 0) ticks += pacedLiftTicks(strokes[i - 1].end, strokes[i].start);
  }
  return ticks;
}

/**
 * @param {string} parent
 * @param {{ inkPoints: Array<[number, number]>, fills: Array<Array<[number, number]>>, canvas: { width: number, height: number } }} opts
 */
function writeInkDabsScene(parent, opts) {
  const dir = join(parent, 'src_dabs');
  mkdirSync(join(dir, 'layers'), { recursive: true });
  const { width, height } = opts.canvas;
  const blank = new Uint8Array(width * height * 4);
  writeFileSync(join(dir, 'reference.png'), encodePng(blank, width, height));
  writeFileSync(join(dir, 'layers', 'obj.png'), encodePng(blank, width, height));
  const paths = [
    {
      id: 'pth_ink',
      layerId: 'lyr_obj',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: opts.inkPoints,
    },
    ...opts.fills.map((points, index) => ({
      id: `pth_fill_${index}`,
      layerId: 'lyr_obj',
      type: 'polyline',
      pass: 'fill',
      colorRole: 'fill.area',
      points,
    })),
  ];
  const handoff = {
    schemaVersion: 1,
    sceneId: 'fixture-dabs',
    name: 'Ink and dabs',
    canvas: { width, height },
    colorRoles: { 'ink.primary': '#1F2933', 'fill.area': '#111111' },
    reference: { file: 'reference.png' },
    layers: [{ id: 'lyr_obj', name: 'Object', file: 'layers/obj.png' }],
    paths,
    drawOrder: paths.map((path) => path.id),
  };
  writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify(handoff, null, 2)}\n`);
  const imported = importPreparedScene(dir);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return remasterScene(imported.scene, 'scn_dabs', 'Dabs');
}

/**
 * @param {string} parent
 * @param {Array<{ id: string, name: string, points: Array<[number, number]> }>} objects
 */
function writeSeparateObjectsScene(parent, objects) {
  const dir = join(parent, 'src_objs');
  mkdirSync(join(dir, 'layers'), { recursive: true });
  const width = 320;
  const height = 240;
  const blank = new Uint8Array(width * height * 4);
  writeFileSync(join(dir, 'reference.png'), encodePng(blank, width, height));
  /** @type {Array<Record<string, unknown>>} */
  const paths = [];
  for (const object of objects) {
    writeFileSync(join(dir, 'layers', `${object.id}.png`), encodePng(blank, width, height));
    paths.push({
      id: `pth_${object.id}`,
      layerId: object.id,
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: object.points,
    });
  }
  const handoff = {
    schemaVersion: 1,
    sceneId: 'fixture-objects',
    name: 'Objects',
    canvas: { width, height },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: objects.map((object) => ({
      id: object.id,
      name: object.name,
      file: `layers/${object.id}.png`,
    })),
    paths,
    drawOrder: paths.map((path) => path.id),
  };
  writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify(handoff, null, 2)}\n`);
  const imported = importPreparedScene(dir);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return remasterScene(imported.scene, 'scn_objs', 'Objects');
}

/**
 * Draw-mode pen time, including lifts between pen strokes and excluding a
 * reveal that occupies part of a gap.
 * @param {import('./io.js').ProjectScene} entry
 */
function penDownTicks(entry) {
  const drawLayers = new Set(
    entry.objectCues
      .filter((cue) => (cue.reveal?.mode ?? 'draw') === 'draw')
      .map((cue) => cue.layerId),
  );
  const strokes = entry.timing.strokes
    .filter((stroke) => drawLayers.has(stroke.layerId))
    .slice()
    .sort((a, b) => a.startTicks - b.startTicks || a.pathId.localeCompare(b.pathId));
  if (strokes.length === 0) return 0;
  const reveals = entry.timeline.reveals ?? [];
  let ticks = 0;
  for (let i = 0; i < strokes.length; i += 1) {
    ticks += strokes[i].endTicks - strokes[i].startTicks;
    if (i === 0) continue;
    const gapStart = strokes[i - 1].endTicks;
    const gapEnd = strokes[i].startTicks;
    let gap = Math.max(0, gapEnd - gapStart);
    for (const reveal of reveals) {
      const overlap = Math.min(gapEnd, reveal.startTicks + reveal.durationTicks)
        - Math.max(gapStart, reveal.startTicks);
      if (overlap > 0) gap -= overlap;
    }
    ticks += Math.max(0, gap);
  }
  return ticks;
}

test('fill dabs do not raise the paced minimum, so a window the old dab minimum would refuse still fits', () => {
  const inkA = {
    lengthPx: 1000, pass: /** @type {const} */ ('ink'), start: /** @type {const} */ ([0, 0]), end: /** @type {const} */ ([200, 0]),
  };
  const inkB = {
    lengthPx: 400, pass: /** @type {const} */ ('ink'), start: /** @type {const} */ ([0, 90]), end: /** @type {const} */ ([200, 90]),
  };
  const fills = Array.from({ length: 12 }, (_, index) => ({
    lengthPx: 150,
    pass: /** @type {const} */ ('fill'),
    start: /** @type {const} */ ([0, 20 + index * 16]),
    end: /** @type {const} */ ([150, 20 + index * 16]),
  }));
  const withFills = [inkA, ...fills, inkB];
  const contours = pacedSequenceMinimums([inkA, inkB]);
  const fittedMin = pacedSequenceMinimums(withFills);
  assert.equal(fittedMin.minimumTicks, contours.minimumTicks);
  const oldMinimum = dabByDabMinimum(withFills);
  assert.ok(oldMinimum > fittedMin.minimumTicks);

  const dir = mkdtempSync(join(tmpdir(), 'paced-dabs-'));
  try {
    const scene = writeInkDabsScene(dir, {
      inkPoints: pathOfLength(1000, 8),
      fills: Array.from({ length: 12 }, (_, index) => /** @type {Array<[number, number]>} */ ([
        [10, 160 + index * 14],
        [160, 160 + index * 14],
      ])),
      canvas: { width: 340, height: 360 },
    });
    const created = createProject('prj_dabs', 'Dabs', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const windowTicks = 40 * TICKS_PER_FRAME;
    const oldBudget = Math.floor(PACED_DRAWING_SHARE_MAX * windowTicks);
    assert.ok(oldMinimum > oldBudget, `old minimum ${oldMinimum} should exceed ${oldBudget}`);
    assert.ok(fittedMin.minimumTicks <= oldBudget);
    const fitted = fitSceneDrawWindow(created.project, 'scn_dabs', windowTicks);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = fitted.project.scenes[0];
    const byPass = new Map(entry.scene.paths.map((path) => [path.id, path.pass]));
    let ink = 0;
    let fill = 0;
    for (const stroke of entry.timing.strokes) {
      const ticks = stroke.endTicks - stroke.startTicks;
      if (byPass.get(stroke.pathId) === 'fill') fill += ticks;
      else ink += ticks;
    }
    assert.ok(fill > 0, 'spare time should still draw the fills');
    assert.ok(fill / (ink + fill) <= FILL_TIME_CAP + 1e-9, `fill share ${fill / (ink + fill)}`);
  } finally {
    cleanup(dir);
  }
});

/**
 * Fill sweeps alternating between a left strip and a right strip, so every move
 * between them is over 150 px.
 * @param {number} count
 * @param {number} top
 * @returns {Array<Array<[number, number]>>}
 */
function distantSweeps(count, top) {
  return Array.from({ length: count }, (_, index) => /** @type {Array<[number, number]>} */ (
    index % 2 === 0
      ? [[10, top + index * 10], [60, top + index * 10]]
      : [[330, top + index * 10], [280, top + index * 10]]
  ));
}

test('a distant fill sweep after a tight fit lifts for two frames', () => {
  // Plausible regression (C070 run 3, scene 006): a few spare ticks reached
  // sweeps over 150 px apart, and the pen "drew" each of them in a tick or two
  // straight after the last stroke: a jump with no lift, over the jump gate.
  const dir = mkdtempSync(join(tmpdir(), 'paced-distant-fill-'));
  try {
    const scene = writeInkDabsScene(dir, {
      inkPoints: pathOfLength(7600, 8),
      fills: distantSweeps(3, 200),
      canvas: { width: 380, height: 280 },
    });
    const created = createProject('prj_distant', 'Distant', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    // The ink needs 800 ticks. The 30% band of this window is 831, so 31 ticks
    // are spare, and the fills' share of them goes to three sweeps.
    const windowTicks = 2770;
    const fitted = fitSceneDrawWindow(created.project, 'scn_dabs', windowTicks);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = fitted.project.scenes[0];
    assert.deepEqual(liftAndJumpMetrics(entry.timeline).jumps, []);
    assertNoShortLiftOnLongMove(entry);
    assert.equal(fitted.drawingTicks, Math.ceil(PACED_DRAWING_SHARE_MIN * windowTicks), 'the pen time is unchanged');
  } finally {
    cleanup(dir);
  }
});

/**
 * Every move over 150 px between two strokes that take pen time has at least
 * two frames of lift.
 * @param {import('./io.js').ProjectScene} entry
 */
function assertNoShortLiftOnLongMove(entry) {
  const byId = new Map(entry.scene.paths.map((path) => [path.id, path]));
  const strokes = entry.timing.strokes
    .filter((stroke) => stroke.endTicks > stroke.startTicks)
    .sort((a, b) => a.startTicks - b.startTicks);
  for (let i = 1; i < strokes.length; i += 1) {
    const from = byId.get(strokes[i - 1].pathId)?.points.at(-1);
    const to = byId.get(strokes[i].pathId)?.points[0];
    assert.ok(from && to);
    if (pointDistance(from, to) <= PACED_SHORT_HOP_PX) continue;
    const lift = strokes[i].startTicks - strokes[i - 1].endTicks;
    assert.ok(lift >= PACED_MIN_LIFT_TICKS, `${strokes[i].pathId}: lift ${lift} ticks`);
  }
}

test('fills between distant sweeps lift for two frames', () => {
  // Plausible regression: lifts were only counted between contour strokes, so a
  // contour, two distant sweeps and a second contour got no lift at the sweeps.
  const ink = (start, end) => ({
    lengthPx: 400, pass: /** @type {const} */ ('ink'), start, end,
  });
  const sweep = (start, end) => ({
    lengthPx: 50, pass: /** @type {const} */ ('fill'), start, end,
  });
  const strokes = [
    ink([0, 0], [100, 0]),
    sweep([300, 0], [350, 0]), // 200 px from the ink end
    sweep([20, 10], [70, 10]), // 330 px from the first sweep
    sweep([90, 10], [140, 10]), // 20 px: no lift
    ink([140, 20], [240, 20]), // 10 px from the last sweep
  ];
  const { minimumTicks } = pacedSequenceMinimums(strokes);
  const spare = 400;
  const scheduled = schedulePacedDrawing(strokes, minimumTicks + spare);
  assert.equal(scheduled.ok, true);
  if (!scheduled.ok) return;
  const ticks = scheduled.spans.map((span) => span.endTicks - span.startTicks);
  assert.ok(ticks[1] > 0 && ticks[2] > 0 && ticks[3] > 0, `the sweeps take time: ${ticks}`);
  for (const i of [0, 1]) {
    assert.ok(
      scheduled.spans[i + 1].startTicks - scheduled.spans[i].endTicks >= PACED_MIN_LIFT_TICKS,
      `lift before stroke ${i + 1}`,
    );
  }
  assert.equal(scheduled.spans[3].startTicks, scheduled.spans[2].endTicks, 'a 20 px move needs no lift');
  assert.equal(scheduled.spans.at(-1)?.endTicks, minimumTicks + spare, 'the lifts come out of the spare time');
  assert.equal(scheduled.liftTicks[0], PACED_MIN_LIFT_TICKS);
  assert.equal(scheduled.liftTicks[1], PACED_MIN_LIFT_TICKS);
  assert.equal(scheduled.liftTicks[2], 0);

  // With too little spare for the lifts, the sweeps take no time and add no lift.
  const tight = schedulePacedDrawing(strokes, minimumTicks + 30);
  assert.equal(tight.ok, true);
  if (!tight.ok) return;
  assert.deepEqual(
    tight.spans.slice(1, 4).map((span) => span.endTicks - span.startTicks),
    [0, 0, 0],
  );
  assert.deepEqual(tight.liftTicks, pacedSequenceMinimums(strokes).liftMins);
  assert.equal(tight.spans.at(-1)?.endTicks, minimumTicks + 30);
});

test('with no spare time the paced fit still accepts and the final frame is unchanged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paced-tight-'));
  try {
    const scene = writeInkDabsScene(dir, {
      inkPoints: pathOfLength(7600, 8),
      fills: Array.from({ length: 8 }, (_, index) => /** @type {Array<[number, number]>} */ ([
        [10, 200 + index * 12],
        [160, 200 + index * 12],
      ])),
      canvas: { width: 340, height: 320 },
    });
    const created = createProject('prj_tight', 'Tight', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const natural = created.project.scenes[0];
    const finalNatural = rawFrameSha256(
      renderFrameToBitmap(natural.timeline, natural.timeline.durationFrames),
    );
    const windowTicks = 100 * TICKS_PER_FRAME;
    const fitted = fitSceneDrawWindow(created.project, 'scn_dabs', windowTicks);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = fitted.project.scenes[0];
    const byPass = new Map(entry.scene.paths.map((path) => [path.id, path.pass]));
    let ink = 0;
    let fill = 0;
    for (const stroke of entry.timing.strokes) {
      const ticks = stroke.endTicks - stroke.startTicks;
      if (byPass.get(stroke.pathId) === 'fill') fill += ticks;
      else ink += ticks;
    }
    assert.equal(fill, 0);
    assert.ok(ink > 0);
    const finalFitted = rawFrameSha256(
      renderFrameToBitmap(entry.timeline, entry.timeline.durationFrames),
    );
    assert.equal(finalFitted, finalNatural);
  } finally {
    cleanup(dir);
  }
});

test('four 15-frame wipes share one interval, and one wipe alone keeps 15 frames', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paced-wipes-'));
  try {
    const line = (y) => /** @type {Array<[number, number]>} */ ([[20, y], [120, y]]);
    const four = writeSeparateObjectsScene(dir, [
      { id: 'lyr_a', name: 'A', points: line(20) },
      { id: 'lyr_b', name: 'B', points: line(40) },
      { id: 'lyr_c', name: 'C', points: line(60) },
      { id: 'lyr_d', name: 'D', points: line(80) },
      { id: 'lyr_pen', name: 'Pen', points: line(120) },
    ]);
    let project = createProject('prj_wipes', 'Wipes', [{ scene: four }]);
    assert.equal(project.ok, true, JSON.stringify(project.errors));
    for (const layerId of ['lyr_a', 'lyr_b', 'lyr_c', 'lyr_d']) {
      const set = setObjectReveal(project.project, 'scn_objs', layerId, {
        mode: 'wipe',
        direction: 'left-to-right',
        durationTicks: 15 * TICKS_PER_FRAME,
      });
      assert.equal(set.ok, true, JSON.stringify(set.errors));
      project = set;
    }
    const windowTicks = 100 * TICKS_PER_FRAME;
    const fitted = fitSceneDrawWindow(project.project, 'scn_objs', windowTicks);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = fitted.project.scenes[0];
    const wipes = (entry.timeline.reveals ?? []).filter((reveal) => reveal.mode === 'wipe');
    assert.equal(wipes.length, 4);
    const start = Math.min(...wipes.map((reveal) => reveal.startTicks));
    const end = Math.max(...wipes.map((reveal) => reveal.startTicks + reveal.durationTicks));
    assert.ok(wipes.every((reveal) => reveal.startTicks === start));
    assert.equal(end - start, 15 * TICKS_PER_FRAME);
    assert.equal(penSuppressedAt(entry.timeline, start + 5 * TICKS_PER_FRAME), true);
    const penDown = penDownTicks(entry);
    assert.ok(penDown <= Math.floor(PACED_DRAWING_SHARE_MAX * windowTicks), `pen-down ${penDown}`);
    assert.ok(
      windowTicks - (penDown + (end - start)) >= 2 * TICKS_PER_SECOND,
      `hold shortfall pen ${penDown} wipe ${end - start} window ${windowTicks}`,
    );

    const aloneScene = writeSeparateObjectsScene(join(dir, 'alone'), [
      { id: 'lyr_only', name: 'Only', points: line(30) },
    ]);
    let alone = createProject('prj_one', 'One', [{ scene: aloneScene }]);
    assert.equal(alone.ok, true, JSON.stringify(alone.errors));
    const wiped = setObjectReveal(alone.project, 'scn_objs', 'lyr_only', {
      mode: 'wipe',
      direction: 'left-to-right',
      durationTicks: 15 * TICKS_PER_FRAME,
    });
    assert.equal(wiped.ok, true, JSON.stringify(wiped.errors));
    const one = fitSceneDrawWindow(wiped.project, 'scn_objs', 90 * TICKS_PER_FRAME);
    assert.equal(one.ok, true, JSON.stringify(one.errors));
    const only = one.project.scenes[0].timeline.reveals ?? [];
    assert.equal(only.length, 1);
    assert.equal(only[0].durationTicks, 15 * TICKS_PER_FRAME);
    assert.equal(
      one.project.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_only')?.drawDurationTicks,
      15 * TICKS_PER_FRAME,
    );
  } finally {
    cleanup(dir);
  }
});

test('the shared wipe interval is the longest wipe, and each object keeps its own duration', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paced-longest-'));
  try {
    const scene = writeSeparateObjectsScene(dir, [
      { id: 'lyr_short', name: 'Short', points: [[20, 20], [100, 20]] },
      { id: 'lyr_long', name: 'Long', points: [[20, 50], [100, 50]] },
    ]);
    let project = createProject('prj_long', 'Long', [{ scene }]);
    assert.equal(project.ok, true);
    for (const [layerId, frames] of /** @type {const} */ ([['lyr_short', 10], ['lyr_long', 15]])) {
      const set = setObjectReveal(project.project, 'scn_objs', layerId, {
        mode: 'wipe',
        direction: 'left-to-right',
        durationTicks: frames * TICKS_PER_FRAME,
      });
      assert.equal(set.ok, true, JSON.stringify(set.errors));
      project = set;
    }
    const fitted = fitSceneDrawWindow(project.project, 'scn_objs', 90 * TICKS_PER_FRAME);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = fitted.project.scenes[0];
    const reveals = entry.timeline.reveals ?? [];
    assert.equal(reveals.length, 2);
    assert.equal(reveals[0].startTicks, reveals[1].startTicks);
    const span = Math.max(...reveals.map((reveal) => reveal.startTicks + reveal.durationTicks))
      - Math.min(...reveals.map((reveal) => reveal.startTicks));
    assert.equal(span, 15 * TICKS_PER_FRAME);
    assert.equal(
      entry.objectCues.find((cue) => cue.layerId === 'lyr_short')?.drawDurationTicks,
      10 * TICKS_PER_FRAME,
    );
    assert.equal(
      entry.objectCues.find((cue) => cue.layerId === 'lyr_long')?.drawDurationTicks,
      15 * TICKS_PER_FRAME,
    );
  } finally {
    cleanup(dir);
  }
});

test('ink longer than 80% of the window is refused and fill dabs are not what the message names', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paced-ink-refuse-'));
  try {
    const scene = writeInkDabsScene(dir, {
      inkPoints: pathOfLength(20_000, 10),
      fills: [[[10, 220], [200, 220]]],
      canvas: { width: 340, height: 280 },
    });
    const created = createProject('prj_ink', 'Ink', [{ scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.errors));
    const before = created.project.scenes[0].timing.strokes
      .map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]);
    const fitted = fitSceneDrawWindow(created.project, 'scn_dabs', 60 * TICKS_PER_FRAME);
    assert.equal(fitted.ok, false);
    assert.equal(fitted.errors[0].code, 'duration.too-dense');
    assert.match(fitted.errors[0].message, /within 80% of the window/);
    assert.match(fitted.errors[0].message, /lyr_obj/);
    const named = /([\d.]+) px needs/.exec(fitted.errors[0].message);
    assert.ok(named);
    const namedPx = Number(named[1]);
    const inkPx = created.project.scenes[0].timing.strokes
      .find((stroke) => stroke.pathId === 'pth_ink')?.lengthPx ?? 0;
    assert.ok(Math.abs(namedPx - inkPx) < 1, `named ${namedPx} ink ${inkPx}`);
    assert.deepEqual(
      created.project.scenes[0].timing.strokes.map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]),
      before,
    );
  } finally {
    cleanup(dir);
  }
});

test('a paced fit keeps draw order, path geometry, and stacking', () => {
  const scene = fixtureScene();
  const created = createProject('prj_order', 'Order', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  const before = created.project.scenes[0];
  const fitted = fitSceneDrawWindow(created.project, 'scn_intro', 300 * TICKS_PER_FRAME);
  assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
  const after = fitted.project.scenes[0];
  assert.deepEqual(after.scene.drawOrder, before.scene.drawOrder);
  assert.deepEqual(
    after.scene.layers.map((layer) => [layer.id, layer.stackIndex]),
    before.scene.layers.map((layer) => [layer.id, layer.stackIndex]),
  );
  assert.deepEqual(
    after.scene.paths.map((path) => [path.id, path.layerId, path.pass, path.points]),
    before.scene.paths.map((path) => [path.id, path.layerId, path.pass, path.points]),
  );
  assert.deepEqual(
    after.timing.strokes.map((stroke) => stroke.pathId),
    before.timing.strokes.map((stroke) => stroke.pathId),
  );
  assert.notDeepEqual(
    after.timing.strokes.map((stroke) => [stroke.startTicks, stroke.endTicks]),
    before.timing.strokes.map((stroke) => [stroke.startTicks, stroke.endTicks]),
  );
});
