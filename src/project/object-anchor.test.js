import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene, TICKS_PER_FRAME, TICKS_PER_SECOND } from '../scene/index.js';
import { PACE_CEILING_PX_PER_SECOND } from '../scene/timeline.js';
import { pacedLiftTicks, pacedStrokeMinimumTicks } from './draw-duration.js';
import {
  PROJECT_FILE, PROJECT_SCHEMA_VERSION, ProjectSession,
  createProject, fitSceneDrawWindow, loadProject, migrateProjectDocument,
  remasterScene, secondsToTicks, setObjectAnchor, setSceneCue,
} from './index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const ARCHIVED_V5 = join(ROOT, 'fixtures', 'archived-projects', 'v5');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @returns {import('../scene/import-prepared-scene.js').Scene} */
function scene() {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return remasterScene(imported.scene, 'scn_intro', 'Intro');
}

/**
 * @param {string} sha256
 * @param {ReadonlyArray<{ text: string, startSeconds: number, endSeconds: number }>} words
 */
function timingsFile(sha256, words) {
  return {
    narrationSha256: sha256,
    engine: 'fixture-aligner',
    model: 'hand-timed',
    words,
  };
}

/**
 * @param {import('./io.js').Project} project
 */
function picture(project) {
  return project.scenes.map((entry) => ({
    cueTicks: entry.cueTicks,
    holdTicks: entry.holdTicks,
    durationTicks: entry.timing.durationTicks,
    objectCues: entry.objectCues.map((cue) => ({
      layerId: cue.layerId,
      cueTicks: cue.cueTicks,
      drawDurationTicks: cue.drawDurationTicks,
      anchor: cue.anchor,
    })),
    strokes: entry.timing.strokes.map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]),
  }));
}

/**
 * @param {import('./io.js').ProjectScene} entry
 * @param {string} layerId
 */
function firstStrokeTicks(entry, layerId) {
  const ids = new Set(entry.scene.paths.filter((path) => path.layerId === layerId).map((path) => path.id));
  const starts = entry.timing.strokes.filter((stroke) => ids.has(stroke.pathId)).map((stroke) => stroke.startTicks);
  assert.ok(starts.length > 0, layerId);
  return Math.min(...starts);
}

/**
 * Open a prepared-scene project with a long narration and the given words.
 * @param {string} dir
 * @param {ReadonlyArray<{ text: string, startSeconds: number, endSeconds: number }>} words
 */
function sessionWithWords(dir, words) {
  const session = new ProjectSession();
  assert.equal(session.create('prj_anchor', 'Anchors', [{ scene: scene() }]).ok, true);
  const wav = join(dir, 'voice.wav');
  writeFileSync(wav, buildPcmWav({ durationTicks: 20 * TICKS_PER_SECOND, sampleRate: 44100, channels: 1 }));
  const audio = session.importNarration(wav);
  assert.equal(audio.ok, true, JSON.stringify(audio.errors));
  assert.ok(session.project?.narration);
  const path = join(dir, 'words.json');
  writeFileSync(path, `${JSON.stringify(timingsFile(session.project.narration.sha256, words))}\n`);
  const imported = session.importNarrationWords(path);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return session;
}

test('a scene with no anchors keeps the prepared-scene paced ticks', () => {
  const created = createProject('prj_plain', 'Plain', [{ scene: scene() }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  assert.ok(created.project.scenes[0].objectCues.every((cue) => cue.anchor === null));
  const windowTicks = 300 * TICKS_PER_FRAME;
  const fitted = fitSceneDrawWindow(created.project, 'scn_intro', windowTicks);
  assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
  assert.equal(fitted.mode, 'paced');
  assert.equal(fitted.drawingTicks, 1800);
  const entry = fitted.project.scenes[0];
  assert.equal(entry.timing.durationTicks, 6000);
  assert.deepEqual(
    entry.objectCues.map((cue) => ({
      layerId: cue.layerId,
      cueTicks: cue.cueTicks,
      drawDurationTicks: cue.drawDurationTicks,
      anchor: cue.anchor,
    })),
    [
      { layerId: 'lyr_desk', cueTicks: 0, drawDurationTicks: 373, anchor: null },
      { layerId: 'lyr_laptop', cueTicks: 413, drawDurationTicks: 953, anchor: null },
      { layerId: 'lyr_cards', cueTicks: 1386, drawDurationTicks: 414, anchor: null },
    ],
  );
  assert.deepEqual(
    entry.timing.strokes.map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]),
    [
      ['pth_desk_edge', 0, 373],
      ['pth_laptop_screen', 413, 904],
      ['pth_laptop_base', 924, 1366],
      ['pth_card_a_outline', 1386, 1588],
      ['pth_card_b_outline', 1608, 1800],
      ['pth_card_a_fill', 1800, 1800],
    ],
  );
});

test('an anchored object starts on its word, and a short run slows toward the next anchor', () => {
  const anchorTicks = 4000;
  assert.equal(secondsToTicks(anchorTicks / TICKS_PER_SECOND), anchorTicks);
  const dir = mkdtempSync(join(tmpdir(), 'anchor-place-'));
  try {
    const session = sessionWithWords(dir, [
      { text: 'desk', startSeconds: 0, endSeconds: 1 },
      { text: 'cards', startSeconds: anchorTicks / TICKS_PER_SECOND, endSeconds: 8 },
    ]);
    const placed = session.setObjectAnchor('scn_intro', 'lyr_cards', 1);
    assert.equal(placed.ok, true, JSON.stringify(placed.errors));
    assert.equal(session.project?.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_cards')?.anchor?.wordIndex, 1);
    assert.equal(session.save(dir).ok, true);
    session.close();
    assert.equal(session.open(dir).ok, true, JSON.stringify(session.project));
    assert.equal(session.project?.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_cards')?.anchor?.wordIndex, 1);

    const beforeFit = picture(/** @type {import('./io.js').Project} */ (session.project));
    const fitted = session.fitSceneDrawWindow('scn_intro', 300 * TICKS_PER_FRAME);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];
    const wordStart = /** @type {number} */ (session.project?.narration?.words?.[1].startTicks);
    const cardsStart = entry.cueTicks + firstStrokeTicks(entry, 'lyr_cards');
    assert.ok(Math.abs(cardsStart - wordStart) <= 60, `cards ${cardsStart} word ${wordStart}`);

    const order = ['lyr_desk', 'lyr_laptop', 'lyr_cards'].map((layerId) => firstStrokeTicks(entry, layerId));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.ok(order[2] >= order[1]);

    const desk = entry.scene.paths.find((path) => path.id === 'pth_desk_edge');
    assert.ok(desk);
    const deskStroke = entry.timing.strokes.find((stroke) => stroke.pathId === 'pth_desk_edge');
    assert.ok(deskStroke);
    const ceiling = pacedStrokeMinimumTicks(deskStroke.lengthPx);
    assert.ok(
      deskStroke.endTicks - deskStroke.startTicks > ceiling,
      `desk span ${deskStroke.endTicks - deskStroke.startTicks} ceiling ${ceiling}`,
    );

    assert.ok(fitted.pauses);
    const pause = fitted.pauses.find((item) => item.layerId === 'lyr_cards');
    assert.ok(pause, JSON.stringify(fitted.pauses));
    assert.ok(pause.pauseTicks > 1.5 * TICKS_PER_SECOND, `pause ${pause.pauseTicks}`);

    const live = entry.timeline.strokes.filter((stroke) => stroke.endTicks > stroke.startTicks);
    for (const stroke of live) {
      const span = stroke.endTicks - stroke.startTicks;
      const speed = stroke.lengthPx / (span / TICKS_PER_SECOND);
      assert.ok(speed <= PACE_CEILING_PX_PER_SECOND + 1e-6, `${stroke.pathId} ${speed}`);
    }
    for (let i = 1; i < live.length; i += 1) {
      const previous = live[i - 1];
      const next = live[i];
      const gap = next.startTicks - previous.endTicks;
      const floor = pacedLiftTicks(
        /** @type {readonly [number, number]} */ (previous.points[previous.points.length - 1]),
        /** @type {readonly [number, number]} */ (next.points[0]),
      );
      assert.ok(gap >= floor, `${previous.pathId} -> ${next.pathId} gap ${gap} floor ${floor}`);
    }

    assert.equal(session.save(dir).ok, true);
    const savedPicture = picture(/** @type {import('./io.js').Project} */ (session.project));
    session.close();
    assert.equal(session.open(dir).ok, true);
    assert.deepEqual(picture(/** @type {import('./io.js').Project} */ (session.project)), savedPicture);
    assert.notDeepEqual(savedPicture, beforeFit);
  } finally {
    cleanup(dir);
  }
});

test('an anchor on a word the pen is still busy at waits for the objects drawn before it (decision 0042)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchor-busy-'));
  try {
    // `lyr_desk` has no anchor and draws first, from tick 0. The laptop's word is
    // also tick 0, so the pen is busy at that word: the laptop starts when the
    // desk is done and the lift to it is made, instead of refusing the fit.
    const session = sessionWithWords(dir, [
      { text: 'now', startSeconds: 0, endSeconds: 0.5 },
    ]);
    const anchored = session.setObjectAnchor('scn_intro', 'lyr_laptop', 0);
    assert.equal(anchored.ok, true, JSON.stringify(anchored.errors));
    const fitted = session.fitSceneDrawWindow('scn_intro', 300 * TICKS_PER_FRAME);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];
    const deskStroke = entry.timing.strokes.find((stroke) => stroke.pathId === 'pth_desk_edge');
    const deskPath = entry.scene.paths.find((path) => path.id === 'pth_desk_edge');
    const laptopPath = entry.scene.paths.find((path) => path.id === 'pth_laptop_screen');
    assert.ok(deskStroke && deskPath && laptopPath);
    const lift = pacedLiftTicks(
      /** @type {readonly [number, number]} */ (deskPath.points[deskPath.points.length - 1]),
      /** @type {readonly [number, number]} */ (laptopPath.points[0]),
    );
    const laptopStart = firstStrokeTicks(entry, 'lyr_laptop');
    assert.equal(laptopStart, deskStroke.endTicks + lift);
    assert.equal(fitted.waits?.length, 1);
    assert.equal(fitted.waits?.[0].layerId, 'lyr_laptop');
    assert.equal(fitted.waits?.[0].heldBy, 'lyr_desk');
    assert.equal(fitted.waits?.[0].startTicks, laptopStart);
  } finally {
    cleanup(dir);
  }
});

test('an anchor too close to the end of the window for the object to finish is refused and the project stays unchanged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchor-short-'));
  try {
    // 0.1 s before the window ends: the laptop needs more than that at the pace
    // ceiling, and it starts on its word, so no wait is involved.
    const windowTicks = 300 * TICKS_PER_FRAME;
    const session = sessionWithWords(dir, [
      { text: 'late', startSeconds: (windowTicks - 60) / TICKS_PER_SECOND, endSeconds: 10 },
    ]);
    const anchored = session.setObjectAnchor('scn_intro', 'lyr_laptop', 0);
    assert.equal(anchored.ok, true, JSON.stringify(anchored.errors));
    const before = picture(/** @type {import('./io.js').Project} */ (session.project));
    const fitted = session.fitSceneDrawWindow('scn_intro', windowTicks);
    assert.equal(fitted.ok, false);
    assert.equal(fitted.errors[0].code, 'anchor.too-short');
    assert.match(fitted.errors[0].message, /end of this scene window/);
    assert.match(fitted.errors[0].message, /lyr_laptop needs/);
    assert.match(fitted.errors[0].message, /0\.10 s is available/);
    assert.deepEqual(picture(/** @type {import('./io.js').Project} */ (session.project)), before);
  } finally {
    cleanup(dir);
  }
});

test('an anchor that would start an object before an earlier one is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchor-order-'));
  try {
    const session = sessionWithWords(dir, [
      { text: 'early', startSeconds: 1, endSeconds: 1.5 },
      { text: 'late', startSeconds: 8, endSeconds: 8.5 },
    ]);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_desk', 1).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_laptop', 0).ok, true);
    const before = picture(/** @type {import('./io.js').Project} */ (session.project));
    const fitted = session.fitSceneDrawWindow('scn_intro', 300 * TICKS_PER_FRAME);
    assert.equal(fitted.ok, false);
    assert.equal(fitted.errors[0].code, 'anchor.order');
    assert.match(fitted.errors[0].message, /lyr_laptop/);
    assert.match(fitted.errors[0].message, /lyr_desk/);
    assert.deepEqual(picture(/** @type {import('./io.js').Project} */ (session.project)), before);
  } finally {
    cleanup(dir);
  }
});

test('an anchor before the scene cue, after the window, or with no words is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchor-bounds-'));
  try {
    const session = sessionWithWords(dir, [
      { text: 'open', startSeconds: 0, endSeconds: 0.4 },
      { text: 'late', startSeconds: 12, endSeconds: 12.4 },
    ]);
    const bare = new ProjectSession();
    assert.equal(bare.create('prj_bare', 'Bare', [{ scene: scene() }]).ok, true);
    const bareBefore = picture(/** @type {import('./io.js').Project} */ (bare.project));
    const noWords = bare.setObjectAnchor('scn_intro', 'lyr_desk', 0);
    assert.equal(noWords.ok, false);
    assert.equal(noWords.errors[0].code, 'anchor.no-words');
    assert.deepEqual(picture(/** @type {import('./io.js').Project} */ (bare.project)), bareBefore);

    assert.equal(session.setSceneCue('scn_intro', 2 * TICKS_PER_SECOND).ok, true);
    const cued = picture(/** @type {import('./io.js').Project} */ (session.project));
    const early = session.setObjectAnchor('scn_intro', 'lyr_desk', 0);
    assert.equal(early.ok, false);
    assert.equal(early.errors[0].code, 'anchor.before-cue');
    assert.deepEqual(picture(/** @type {import('./io.js').Project} */ (session.project)), cued);

    assert.equal(session.setSceneCue('scn_intro', 0).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 1).ok, true);
    const stored = picture(/** @type {import('./io.js').Project} */ (session.project));
    const late = session.fitSceneDrawWindow('scn_intro', 300 * TICKS_PER_FRAME);
    assert.equal(late.ok, false);
    assert.equal(late.errors[0].code, 'anchor.after-window');
    assert.match(late.errors[0].message, /lyr_cards/);
    assert.deepEqual(picture(/** @type {import('./io.js').Project} */ (session.project)), stored);
  } finally {
    cleanup(dir);
  }
});

test('importing new words clears anchors and names the objects that lost them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchor-clear-'));
  try {
    const session = sessionWithWords(dir, [
      { text: 'alpha', startSeconds: 0, endSeconds: 1 },
      { text: 'alpha', startSeconds: 2, endSeconds: 3 },
      { text: 'beta', startSeconds: 4, endSeconds: 5 },
    ]);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_desk', 0).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 2).ok, true);
    const before = picture(/** @type {import('./io.js').Project} */ (session.project));
    const sha256 = session.project?.narration?.sha256;
    assert.ok(sha256);
    const path = join(dir, 'next.json');
    writeFileSync(path, `${JSON.stringify(timingsFile(sha256, [
      { text: 'alpha', startSeconds: 0.2, endSeconds: 0.8 },
      { text: 'gamma', startSeconds: 1, endSeconds: 2 },
    ]))}\n`);
    const imported = session.importNarrationWords(path);
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    assert.deepEqual(
      imported.clearedAnchors.map((item) => item.layerId).sort(),
      ['lyr_cards', 'lyr_desk'],
    );
    assert.ok(session.project?.scenes[0].objectCues.every((cue) => cue.anchor === null));
    const after = picture(/** @type {import('./io.js').Project} */ (session.project));
    assert.deepEqual(
      after[0].strokes,
      before[0].strokes,
    );
    assert.equal(session.save(dir).ok, true);

    const run = spawnSync(process.execPath, [
      join(ROOT, 'scripts', 'anchor-object.mjs'),
      dir,
      '--list-words',
    ], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /^0\talpha\tframe 6/m);
    assert.match(run.stdout, /^1\tgamma\tframe /m);

    const tied = spawnSync(process.execPath, [
      join(ROOT, 'scripts', 'anchor-object.mjs'),
      dir,
      'scn_intro',
      'lyr_laptop',
      '--word',
      'alpha#1',
    ], { encoding: 'utf8' });
    assert.equal(tied.status, 0, tied.stderr);
    assert.match(tied.stdout, /Anchored lyr_laptop/);
    assert.equal(session.open(dir).ok, true);
    assert.equal(
      session.project?.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_laptop')?.anchor?.wordIndex,
      0,
    );
  } finally {
    cleanup(dir);
  }
});

test('schema 5 projects migrate with every anchor cleared', () => {
  const raw = JSON.parse(readFileSync(join(ARCHIVED_V5, PROJECT_FILE), 'utf8'));
  assert.equal(raw.schemaVersion, 5);
  assert.equal(raw.narration.words, null);
  for (const scene of raw.scenes) {
    for (const cue of scene.objectCues) {
      assert.equal(Object.prototype.hasOwnProperty.call(cue, 'anchor'), false);
    }
  }
  const migrated = migrateProjectDocument(raw);
  assert.equal(migrated.ok, true, JSON.stringify(migrated.errors));
  assert.equal(migrated.document.schemaVersion, PROJECT_SCHEMA_VERSION);
  assert.ok(migrated.document.scenes.every((scene) => scene.objectCues.every((cue) => cue.anchor === null)));

  const opened = loadProject(ARCHIVED_V5);
  assert.equal(opened.ok, true, JSON.stringify(opened.errors));
  assert.equal(opened.project.schemaVersion, PROJECT_SCHEMA_VERSION);
  assert.ok(opened.project.scenes[0].objectCues.every((cue) => cue.anchor === null));
  assert.equal(opened.project.narration?.sha256, raw.narration.sha256);
});

test('setObjectAnchor is exported for a direct call that clears a stored anchor', () => {
  const created = createProject('prj_clear', 'Clear', [{ scene: scene() }]);
  assert.equal(created.ok, true);
  const cleared = setObjectAnchor(created.project, 'scn_intro', 'lyr_desk', null);
  assert.equal(cleared.ok, true);
  assert.equal(cleared.project.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_desk')?.anchor, null);
  assert.equal(setSceneCue(created.project, 'scn_intro', 0).ok, true);
});

// ---- C154: the project records which words were picked (decision 0089) ----

test('a picked word is marked on the tie, survives a save and reopen, and a rule tie carries no mark', () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchor-picked-'));
  try {
    const session = sessionWithWords(dir, [
      { text: 'alpha', startSeconds: 0, endSeconds: 1 },
      { text: 'alpha', startSeconds: 2, endSeconds: 3 },
      { text: 'beta', startSeconds: 4, endSeconds: 5 },
    ]);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_desk', 0).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 2, { picked: true }).ok, true);
    const marks = () => Object.fromEntries(session.project.scenes[0].objectCues
      .map((cue) => [cue.layerId, cue.anchorPicked === true]));
    assert.deepEqual(marks(), { lyr_desk: false, lyr_laptop: false, lyr_cards: true });

    // Setting the same drawing by the rule drops the mark; clearing the tie drops it too.
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 2).ok, true);
    assert.equal(marks().lyr_cards, false);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 2, { picked: true }).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', null).ok, true);
    assert.equal(marks().lyr_cards, false);
    assert.equal(session.project.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_cards').anchor, null);

    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_desk', 1, { picked: true }).ok, true);
    // A later edit of another field keeps the pick.
    assert.equal(session.setObjectDrawDuration('scn_intro', 'lyr_desk', 400).ok, true);
    assert.equal(marks().lyr_desk, true);
    assert.equal(session.save(dir).ok, true);

    const raw = JSON.parse(readFileSync(join(dir, PROJECT_FILE), 'utf8'));
    assert.equal(raw.schemaVersion, PROJECT_SCHEMA_VERSION);
    const stored = Object.fromEntries(raw.scenes[0].objectCues.map((cue) => [cue.layerId, cue]));
    assert.equal(stored.lyr_desk.anchorPicked, true);
    assert.equal(Object.hasOwn(stored.lyr_laptop, 'anchorPicked'), false, 'a project with no pick stays unmarked');
    assert.equal(Object.hasOwn(stored.lyr_cards, 'anchorPicked'), false);

    const reopened = new ProjectSession();
    assert.equal(reopened.open(dir).ok, true);
    assert.equal(reopened.project.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_desk').anchorPicked, true);
  } finally {
    cleanup(dir);
  }
});

test('importing new words clears the picks along with the ties', () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchor-picked-clear-'));
  try {
    const session = sessionWithWords(dir, [
      { text: 'alpha', startSeconds: 0, endSeconds: 1 },
      { text: 'alpha', startSeconds: 2, endSeconds: 3 },
      { text: 'beta', startSeconds: 4, endSeconds: 5 },
    ]);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_desk', 0, { picked: true }).ok, true);
    const sha256 = session.project?.narration?.sha256;
    assert.ok(sha256);
    const path = join(dir, 'next.json');
    writeFileSync(path, `${JSON.stringify(timingsFile(sha256, [
      { text: 'alpha', startSeconds: 0.2, endSeconds: 0.8 },
    ]))}\n`);
    assert.equal(session.importNarrationWords(path).ok, true);
    assert.ok(session.project.scenes[0].objectCues.every((cue) => cue.anchor === null && !('anchorPicked' in cue)));
    assert.equal(session.save(dir).ok, true);
    assert.equal(readFileSync(join(dir, PROJECT_FILE), 'utf8').includes('anchorPicked'), false);
  } finally {
    cleanup(dir);
  }
});

test('a project document with a pick on an untied object, or a pick that is not true, is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchor-picked-invalid-'));
  try {
    const session = sessionWithWords(dir, [{ text: 'alpha', startSeconds: 0, endSeconds: 1 }]);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_desk', 0, { picked: true }).ok, true);
    assert.equal(session.save(dir).ok, true);
    const raw = JSON.parse(readFileSync(join(dir, PROJECT_FILE), 'utf8'));
    const cues = raw.scenes[0].objectCues;
    const tied = cues.find((cue) => cue.layerId === 'lyr_desk');
    const untied = cues.find((cue) => cue.layerId === 'lyr_laptop');

    untied.anchorPicked = true;
    writeFileSync(join(dir, PROJECT_FILE), JSON.stringify(raw));
    const onUntied = loadProject(dir);
    assert.equal(onUntied.ok, false);
    assert.ok(onUntied.errors.some((error) => error.code === 'anchor.invalid' && error.path.endsWith('/anchorPicked')));

    delete untied.anchorPicked;
    tied.anchorPicked = false;
    writeFileSync(join(dir, PROJECT_FILE), JSON.stringify(raw));
    const notTrue = loadProject(dir);
    assert.equal(notTrue.ok, false);
    assert.ok(notTrue.errors.some((error) => error.code === 'anchor.invalid'));
  } finally {
    cleanup(dir);
  }
});

test('schema 7 archives migrate to the current version keeping every tie, none marked picked', () => {
  const archived = join(ROOT, 'fixtures', 'archived-projects', 'anchored-v7');
  const raw = JSON.parse(readFileSync(join(archived, PROJECT_FILE), 'utf8'));
  assert.equal(raw.schemaVersion, 7);
  assert.deepEqual(raw.scenes[0].objectCues.map((cue) => cue.anchor?.wordIndex), [0, 2, 2]);
  const migrated = migrateProjectDocument(raw);
  assert.equal(migrated.ok, true, JSON.stringify(migrated.errors));
  assert.equal(migrated.migratedFrom, 7);
  assert.equal(migrated.document.schemaVersion, PROJECT_SCHEMA_VERSION);
  assert.deepEqual(migrated.document.scenes[0].objectCues, raw.scenes[0].objectCues);

  const opened = loadProject(archived);
  assert.equal(opened.ok, true, JSON.stringify(opened.errors));
  assert.equal(opened.project.schemaVersion, PROJECT_SCHEMA_VERSION);
  assert.deepEqual(opened.project.scenes[0].objectCues.map((cue) => cue.anchor?.wordIndex), [0, 2, 2]);
  assert.ok(opened.project.scenes[0].objectCues.every((cue) => cue.anchorPicked !== true));
});
