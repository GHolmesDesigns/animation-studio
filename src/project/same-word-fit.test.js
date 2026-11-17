// @ts-check
// C058: objects tied to one word start together, and an anchored reveal that
// would overrun its scene window is shortened when a whole-frame reveal still
// fits (decision 0041 options 2A and 3A).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene, TICKS_PER_FRAME, TICKS_PER_SECOND } from '../scene/index.js';
import { liftAndJumpMetrics } from '../motion-report/timeline-metrics.js';
import { PACE_CEILING_PX_PER_SECOND } from '../scene/timeline.js';
import { pacedLiftTicks } from './draw-duration.js';
import { ProjectSession, remasterScene, secondsToTicks } from './index.js';
import { NO_ANCHOR_FIXTURE, noAnchorSnapshots } from './testing/no-anchor-snapshot.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const WINDOW = 300 * TICKS_PER_FRAME;
const WIPE = /** @type {const} */ ({
  mode: 'wipe',
  direction: 'left-to-right',
  durationTicks: 15 * TICKS_PER_FRAME,
});
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/**
 * @param {string} id
 * @param {string} name
 * @returns {import('../scene/import-prepared-scene.js').Scene}
 */
function scene(id = 'scn_intro', name = 'Intro') {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return remasterScene(imported.scene, id, name);
}

/**
 * Words are given in ticks so a test can place one on the exact tick it needs.
 * @param {ReadonlyArray<{ text: string, startTicks: number }>} words
 */
function wordList(words) {
  return words.map((word, index) => {
    const next = words[index + 1]?.startTicks ?? word.startTicks + 240;
    return {
      text: word.text,
      startSeconds: word.startTicks / TICKS_PER_SECOND,
      endSeconds: Math.min(next, word.startTicks + 240) / TICKS_PER_SECOND,
    };
  });
}

/**
 * @param {string} dir
 * @param {ReadonlyArray<{ text: string, startTicks: number }>} words
 * @param {ReadonlyArray<{ scene: import('../scene/import-prepared-scene.js').Scene, cueTicks?: number }>} [entries]
 */
function sessionWithWords(dir, words, entries = [{ scene: scene() }]) {
  const session = new ProjectSession();
  assert.equal(session.create('prj_same_word', 'Same word', entries).ok, true);
  const wav = join(dir, 'voice.wav');
  writeFileSync(wav, buildPcmWav({ durationTicks: 20 * TICKS_PER_SECOND, sampleRate: 44100, channels: 1 }));
  const audio = session.importNarration(wav);
  assert.equal(audio.ok, true, JSON.stringify(audio.errors));
  assert.ok(session.project?.narration);
  const path = join(dir, 'words.json');
  writeFileSync(path, `${JSON.stringify({
    narrationSha256: session.project.narration.sha256,
    engine: 'fixture-aligner',
    model: 'hand-timed',
    words: wordList(words),
  })}\n`);
  const imported = session.importNarrationWords(path);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  for (const [index, word] of words.entries()) {
    assert.equal(session.project.narration.words?.[index].startTicks, word.startTicks, word.text);
  }
  return session;
}

/** @param {import('./io.js').Project | null | undefined} project */
function picture(project) {
  assert.ok(project);
  return project.scenes.map((entry) => ({
    cueTicks: entry.cueTicks,
    holdTicks: entry.holdTicks,
    durationTicks: entry.timing.durationTicks,
    objectCues: entry.objectCues.map((cue) => ({
      layerId: cue.layerId,
      cueTicks: cue.cueTicks,
      drawDurationTicks: cue.drawDurationTicks,
      reveal: { ...cue.reveal },
      anchor: cue.anchor,
    })),
    strokes: entry.timing.strokes.map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]),
  }));
}

/**
 * @param {import('./io.js').ProjectScene} entry
 * @param {string} layerId
 */
function strokesOf(entry, layerId) {
  const ids = new Set(entry.scene.paths.filter((path) => path.layerId === layerId).map((path) => path.id));
  return entry.timing.strokes.filter((stroke) => ids.has(stroke.pathId));
}

/**
 * @param {import('./io.js').ProjectScene} entry
 * @param {string} layerId
 */
function firstStart(entry, layerId) {
  return Math.min(...strokesOf(entry, layerId).map((stroke) => stroke.startTicks));
}

/**
 * @param {import('./io.js').ProjectScene} entry
 * @param {string} layerId
 */
function lastEnd(entry, layerId) {
  return Math.max(...strokesOf(entry, layerId).map((stroke) => stroke.endTicks));
}

const THE_AT_2S = { text: 'the', startTicks: 1200 };
const LATER_AT_7S = { text: 'later', startTicks: 4200 };

test('objects tied to one word start on it and the pen draws them back to back in path order', () => {
  const dir = mkdtempSync(join(tmpdir(), 'same-word-'));
  try {
    const session = sessionWithWords(dir, [THE_AT_2S, LATER_AT_7S]);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_desk', 0).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_laptop', 0).ok, true);
    const fitted = session.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];

    // The first object starts on the word; the second follows it through a real lift.
    assert.equal(firstStart(entry, 'lyr_desk'), THE_AT_2S.startTicks);
    const deskEnd = lastEnd(entry, 'lyr_desk');
    const laptopStart = firstStart(entry, 'lyr_laptop');
    const deskTail = entry.scene.paths.find((path) => path.id === 'pth_desk_edge');
    const laptopHead = entry.scene.paths.find((path) => path.id === 'pth_laptop_screen');
    assert.ok(deskTail && laptopHead);
    const lift = pacedLiftTicks(
      /** @type {readonly [number, number]} */ (deskTail.points[deskTail.points.length - 1]),
      /** @type {readonly [number, number]} */ (laptopHead.points[0]),
    );
    assert.ok(laptopStart - deskEnd >= lift, `lift ${laptopStart - deskEnd} floor ${lift}`);

    // No two strokes are ever drawn at once, and they run in the scene's draw order.
    const byDrawOrder = entry.scene.drawOrder.map((id) => entry.timing.strokes.find((stroke) => stroke.pathId === id));
    for (let i = 1; i < byDrawOrder.length; i += 1) {
      assert.ok(
        /** @type {any} */ (byDrawOrder[i]).startTicks >= /** @type {any} */ (byDrawOrder[i - 1]).endTicks,
        `${/** @type {any} */ (byDrawOrder[i]).pathId} overlaps the stroke before it`,
      );
    }

    // The pen path gates hold for the shared start: no jump without a lift, and
    // every live stroke stays at or under the pace ceiling.
    assert.deepEqual(liftAndJumpMetrics(entry.timeline).jumps, []);
    for (const stroke of entry.timeline.strokes.filter((item) => item.endTicks > item.startTicks)) {
      const speed = stroke.lengthPx / ((stroke.endTicks - stroke.startTicks) / TICKS_PER_SECOND);
      assert.ok(speed <= PACE_CEILING_PX_PER_SECOND + 1e-6, `${stroke.pathId} ${speed}`);
    }

    assert.ok(fitted.coStarts);
    assert.deepEqual(fitted.coStarts, [{
      wordIndex: 0,
      word: 'the',
      startTicks: THE_AT_2S.startTicks,
      objects: [
        { layerId: 'lyr_desk', mode: 'draw', startTicks: THE_AT_2S.startTicks, delayTicks: 0 },
        { layerId: 'lyr_laptop', mode: 'draw', startTicks: laptopStart, delayTicks: laptopStart - THE_AT_2S.startTicks },
      ],
    }]);
    assert.deepEqual(fitted.durationFits, []);
  } finally {
    cleanup(dir);
  }
});

test('the order objects are tied in does not change the schedule or the report', () => {
  const dir = mkdtempSync(join(tmpdir(), 'same-word-order-'));
  try {
    const forward = sessionWithWords(dir, [THE_AT_2S, LATER_AT_7S]);
    assert.equal(forward.setObjectAnchor('scn_intro', 'lyr_desk', 0).ok, true);
    assert.equal(forward.setObjectAnchor('scn_intro', 'lyr_laptop', 0).ok, true);
    const first = forward.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(first.ok, true, JSON.stringify(first.errors));

    const backward = sessionWithWords(dir, [THE_AT_2S, LATER_AT_7S]);
    assert.equal(backward.setObjectAnchor('scn_intro', 'lyr_laptop', 0).ok, true);
    assert.equal(backward.setObjectAnchor('scn_intro', 'lyr_desk', 0).ok, true);
    const second = backward.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(second.ok, true, JSON.stringify(second.errors));

    assert.deepEqual(picture(backward.project), picture(forward.project));
    assert.deepEqual(second.coStarts, first.coStarts);
    assert.deepEqual(
      first.coStarts?.[0].objects.map((object) => object.layerId),
      ['lyr_desk', 'lyr_laptop'],
    );
  } finally {
    cleanup(dir);
  }
});

test('a drawn object and a wipe tied to the same word are reported together in path order', () => {
  const dir = mkdtempSync(join(tmpdir(), 'same-word-mixed-'));
  try {
    const session = sessionWithWords(dir, [THE_AT_2S, LATER_AT_7S]);
    assert.equal(session.setObjectReveal('scn_intro', 'lyr_cards', WIPE).ok, true);
    for (const layerId of ['lyr_cards', 'lyr_laptop', 'lyr_desk']) {
      assert.equal(session.setObjectAnchor('scn_intro', layerId, 0).ok, true);
    }
    const fitted = session.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];
    assert.ok(fitted.coStarts);
    assert.equal(fitted.coStarts.length, 1);
    assert.deepEqual(
      fitted.coStarts[0].objects.map((object) => [object.layerId, object.mode, object.delayTicks > 0]),
      [['lyr_desk', 'draw', false], ['lyr_laptop', 'draw', true], ['lyr_cards', 'wipe', false]],
    );
    // The wipe starts on the word exactly and the pen keeps drawing the other two.
    const reveal = entry.timeline.reveals?.find((span) => span.layerId === 'lyr_cards');
    assert.equal(reveal?.startTicks, THE_AT_2S.startTicks);
    assert.equal(firstStart(entry, 'lyr_desk'), THE_AT_2S.startTicks);
  } finally {
    cleanup(dir);
  }
});

test('a lone anchor is not a co-start, a word 0.1 s later waits for the pen, and out-of-order ties still refuse', () => {
  const dir = mkdtempSync(join(tmpdir(), 'same-word-lone-'));
  try {
    const lone = sessionWithWords(dir, [THE_AT_2S, LATER_AT_7S]);
    assert.equal(lone.setObjectAnchor('scn_intro', 'lyr_desk', 0).ok, true);
    const fitted = lone.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    assert.deepEqual(fitted.coStarts, []);
    assert.deepEqual(fitted.durationFits, []);

    // Two tied objects then a word 0.1 s later. Option 2A only shares a word frame,
    // so the next word is a different anchor. C058 refused here; decision 0042
    // (C059) has the cards wait for the pen, and the laptop that follows the desk
    // on the same word is a late start in the same list.
    const tight = sessionWithWords(dir, [THE_AT_2S, { text: 'then', startTicks: 1260 }]);
    assert.equal(tight.setObjectAnchor('scn_intro', 'lyr_desk', 0).ok, true);
    assert.equal(tight.setObjectAnchor('scn_intro', 'lyr_laptop', 0).ok, true);
    assert.equal(tight.setObjectAnchor('scn_intro', 'lyr_cards', 1).ok, true);
    const waited = tight.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(waited.ok, true, JSON.stringify(waited.errors));
    const waitedEntry = /** @type {import('./io.js').Project} */ (tight.project).scenes[0];
    assert.equal(firstStart(waitedEntry, 'lyr_desk'), THE_AT_2S.startTicks);
    assert.ok(firstStart(waitedEntry, 'lyr_cards') >= lastEnd(waitedEntry, 'lyr_laptop'));
    assert.deepEqual(
      waited.waits?.map((wait) => [wait.layerId, wait.heldBy, wait.word]),
      [['lyr_laptop', 'lyr_desk', 'the'], ['lyr_cards', 'lyr_laptop', 'then']],
    );
    assert.ok(waited.waits?.every((wait) => wait.startTicks > wait.wordStartTicks));

    // Ties that are not neighbours in path order still cannot start out of order.
    const split = sessionWithWords(dir, [THE_AT_2S, LATER_AT_7S]);
    assert.equal(split.setObjectAnchor('scn_intro', 'lyr_desk', 0).ok, true);
    assert.equal(split.setObjectAnchor('scn_intro', 'lyr_laptop', 1).ok, true);
    assert.equal(split.setObjectAnchor('scn_intro', 'lyr_cards', 0).ok, true);
    const outOfOrder = split.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(outOfOrder.ok, false);
    assert.equal(outOfOrder.errors[0].code, 'anchor.order');
    assert.match(outOfOrder.errors[0].message, /lyr_cards/);
    assert.match(outOfOrder.errors[0].message, /lyr_laptop/);
  } finally {
    cleanup(dir);
  }
});

test('a reveal that ends exactly on the window boundary is kept as it is', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-exact-'));
  try {
    // 5700 + 300 = 6000 ticks, the whole 300-frame window.
    const session = sessionWithWords(dir, [
      { text: 'open', startTicks: 0 },
      { text: 'edge', startTicks: WINDOW - WIPE.durationTicks },
    ]);
    assert.equal(session.setObjectReveal('scn_intro', 'lyr_cards', WIPE).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 1).ok, true);
    const fitted = session.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    assert.deepEqual(fitted.durationFits, []);
    const cue = /** @type {import('./io.js').Project} */ (session.project).scenes[0].objectCues
      .find((item) => item.layerId === 'lyr_cards');
    assert.equal(cue?.cueTicks, WINDOW - WIPE.durationTicks);
    assert.equal(cue?.drawDurationTicks, WIPE.durationTicks);
    assert.deepEqual(cue?.reveal, WIPE);
  } finally {
    cleanup(dir);
  }
});

test('an overrunning reveal is shortened by the least a whole frame allows, and nothing else moves', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-minimum-'));
  try {
    // A conflict-free baseline: the same wipe tied to an early word.
    const baseline = sessionWithWords(dir, [
      { text: 'open', startTicks: 0 },
      { text: 'edge', startTicks: 600 },
    ]);
    assert.equal(baseline.setObjectReveal('scn_intro', 'lyr_cards', WIPE).ok, true);
    assert.equal(baseline.setObjectAnchor('scn_intro', 'lyr_cards', 1).ok, true);
    const base = baseline.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(base.ok, true, JSON.stringify(base.errors));
    assert.deepEqual(base.durationFits, []);
    const baseEntry = /** @type {import('./io.js').Project} */ (baseline.project).scenes[0];

    // An overrun of one whole frame multiple ends exactly on the window; a
    // part-frame overrun needs the next whole frame off, no more.
    for (const [wordTicks, expectedDuration] of [[5760, 240], [5770, 220], [5701, 280]]) {
      const session = sessionWithWords(dir, [
        { text: 'open', startTicks: 0 },
        { text: 'late', startTicks: wordTicks },
      ]);
      assert.equal(session.setObjectReveal('scn_intro', 'lyr_cards', WIPE).ok, true);
      assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 1).ok, true);
      const fitted = session.fitSceneDrawWindow('scn_intro', WINDOW);
      assert.equal(fitted.ok, true, `${wordTicks}: ${JSON.stringify(fitted.errors)}`);

      const overrun = wordTicks + WIPE.durationTicks - WINDOW;
      assert.deepEqual(fitted.durationFits, [{
        layerId: 'lyr_cards',
        mode: 'wipe',
        wordIndex: 1,
        startTicks: wordTicks,
        windowTicks: WINDOW,
        overrunTicks: overrun,
        fromDurationTicks: WIPE.durationTicks,
        toDurationTicks: expectedDuration,
      }]);

      const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];
      const cue = entry.objectCues.find((item) => item.layerId === 'lyr_cards');
      assert.equal(cue?.cueTicks, wordTicks, 'the anchor does not move');
      assert.equal(cue?.drawDurationTicks, expectedDuration);
      assert.deepEqual(cue?.reveal, { ...WIPE, durationTicks: expectedDuration }, 'only the duration changes');
      assert.ok(wordTicks + expectedDuration <= WINDOW, 'ends inside the window');
      assert.ok(wordTicks + expectedDuration + TICKS_PER_FRAME > WINDOW, 'one frame longer would overrun');
      const span = entry.timeline.reveals?.find((item) => item.layerId === 'lyr_cards');
      assert.equal(span?.startTicks, wordTicks);
      assert.equal(span?.durationTicks, expectedDuration);
      assert.equal(entry.timing.durationTicks, WINDOW);
      assert.deepEqual(liftAndJumpMetrics(entry.timeline).jumps, [], 'the pen path gate still holds');

      // The objects the overrun did not touch keep their starts, durations, and geometry.
      for (const layerId of ['lyr_desk', 'lyr_laptop']) {
        assert.deepEqual(strokesOf(entry, layerId), strokesOf(baseEntry, layerId), layerId);
        const cueOf = (project) => project.objectCues.find((item) => item.layerId === layerId);
        assert.deepEqual(cueOf(entry), cueOf(baseEntry), layerId);
      }
      assert.deepEqual(
        strokesOf(entry, 'lyr_cards').map((stroke) => stroke.pathId),
        strokesOf(baseEntry, 'lyr_cards').map((stroke) => stroke.pathId),
      );
    }
  } finally {
    cleanup(dir);
  }
});

test('the 0.04 s overrun C055 recorded for scene 004 shortens the wipe by two frames', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-c055-'));
  try {
    // C055 scene 004, `20-whiteboard`: the wipe ended at 9.84 s in a 9.80 s window.
    const windowTicks = 294 * TICKS_PER_FRAME;
    const wordTicks = 5904 - WIPE.durationTicks;
    const session = sessionWithWords(dir, [
      { text: 'open', startTicks: 0 },
      { text: 'worked.', startTicks: wordTicks },
    ]);
    assert.equal(session.setObjectReveal('scn_intro', 'lyr_cards', WIPE).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 1).ok, true);
    const fitted = session.fitSceneDrawWindow('scn_intro', windowTicks);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    assert.equal(fitted.durationFits?.length, 1);
    assert.equal(fitted.durationFits?.[0].overrunTicks, 24);
    assert.equal(fitted.durationFits?.[0].fromDurationTicks - fitted.durationFits?.[0].toDurationTicks, 2 * TICKS_PER_FRAME);
    const cue = session.project?.scenes[0].objectCues.find((item) => item.layerId === 'lyr_cards');
    assert.equal(cue?.cueTicks, wordTicks);
    assert.ok(/** @type {number} */ (cue?.cueTicks) + /** @type {number} */ (cue?.reveal.durationTicks) <= windowTicks);
  } finally {
    cleanup(dir);
  }
});

test('a fitted reveal reopens with its shortened duration and a second fit changes nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-reopen-'));
  try {
    const session = sessionWithWords(dir, [
      { text: 'open', startTicks: 0 },
      { text: 'late', startTicks: 5770 },
    ]);
    assert.equal(session.setObjectReveal('scn_intro', 'lyr_cards', WIPE).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 1).ok, true);
    const first = session.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(first.ok, true, JSON.stringify(first.errors));
    assert.equal(first.durationFits?.length, 1);
    const fitted = picture(session.project);
    assert.equal(session.save(dir).ok, true);
    session.close();
    assert.equal(session.open(dir).ok, true);
    assert.deepEqual(picture(session.project), fitted);

    const again = session.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(again.ok, true, JSON.stringify(again.errors));
    assert.deepEqual(again.durationFits, []);
    assert.deepEqual(picture(session.project), fitted);
  } finally {
    cleanup(dir);
  }
});

test('a reveal that no whole frame can fit stays refused with the limiting constraint, and nothing moves', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-impossible-'));
  try {
    // 6 ticks before the window ends: less than the one-frame minimum.
    const wordTicks = WINDOW - 6;
    const session = sessionWithWords(dir, [
      { text: 'open', startTicks: 0 },
      { text: 'last', startTicks: wordTicks },
    ]);
    assert.equal(session.setObjectReveal('scn_intro', 'lyr_cards', WIPE).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 1).ok, true);
    const before = picture(session.project);
    const refused = session.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(refused.ok, false);
    assert.equal(refused.errors.length, 1);
    assert.equal(refused.errors[0].code, 'anchor.past-window');
    assert.match(refused.errors[0].message, /lyr_cards/);
    assert.match(refused.errors[0].message, /at least one frame/);
    assert.match(refused.errors[0].message, /cannot be shortened/);
    assert.deepEqual(picture(session.project), before);
    const cue = session.project?.scenes[0].objectCues.find((item) => item.layerId === 'lyr_cards');
    assert.equal(cue?.anchor?.wordIndex, 1, 'the anchor is still on its word');
    assert.deepEqual(cue?.reveal, WIPE, 'the reveal keeps its stored duration');

    // One frame is the smallest reveal, and it fits when exactly one frame remains.
    const edge = sessionWithWords(dir, [
      { text: 'open', startTicks: 0 },
      { text: 'last', startTicks: WINDOW - TICKS_PER_FRAME },
    ]);
    assert.equal(edge.setObjectReveal('scn_intro', 'lyr_cards', WIPE).ok, true);
    assert.equal(edge.setObjectAnchor('scn_intro', 'lyr_cards', 1).ok, true);
    const fitted = edge.fitSceneDrawWindow('scn_intro', WINDOW);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    assert.equal(fitted.durationFits?.[0].toDurationTicks, TICKS_PER_FRAME);
  } finally {
    cleanup(dir);
  }
});

test('setting an anchor accepts a reveal the fit can shorten and refuses one it cannot', () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchor-window-'));
  try {
    // Two scenes: the first scene's window is the 6000 ticks before the next cue.
    const entries = [
      { scene: scene('scn_intro', 'Intro'), cueTicks: 0 },
      { scene: scene('scn_next', 'Next'), cueTicks: WINDOW },
    ];
    const session = sessionWithWords(dir, [
      { text: 'open', startTicks: 0 },
      { text: 'late', startTicks: 5770 },
      { text: 'last', startTicks: WINDOW - 6 },
    ], entries);
    assert.equal(session.setObjectReveal('scn_intro', 'lyr_cards', WIPE).ok, true);
    const before = picture(session.project);

    const refused = session.setObjectAnchor('scn_intro', 'lyr_cards', 2);
    assert.equal(refused.ok, false);
    assert.equal(refused.errors[0].code, 'anchor.past-window');
    assert.match(refused.errors[0].message, /at least one frame/);
    assert.deepEqual(picture(session.project), before);

    // Accepting the anchor stores the tie only; the fit is what shortens the reveal.
    const accepted = session.setObjectAnchor('scn_intro', 'lyr_cards', 1);
    assert.equal(accepted.ok, true, JSON.stringify(accepted.errors));
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];
    const cue = entry.objectCues.find((item) => item.layerId === 'lyr_cards');
    assert.equal(cue?.anchor?.wordIndex, 1);
    assert.deepEqual(cue?.reveal, WIPE);
    assert.deepEqual(entry.timing.strokes, JSON.parse(JSON.stringify(
      /** @type {any} */ (before)[0].strokes.map(([pathId, startTicks, endTicks]) => ({
        pathId,
        startTicks,
        endTicks,
        lengthPx: entry.timing.strokes.find((stroke) => stroke.pathId === pathId)?.lengthPx,
      })),
    )));
    const fitted = session.fitSceneDrawWindow('scn_intro');
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    assert.equal(fitted.windowTicks, WINDOW);
    assert.equal(fitted.durationFits?.[0].toDurationTicks, 220);
  } finally {
    cleanup(dir);
  }
});

test('scenes with no anchors keep byte-identical timing', () => {
  const fresh = noAnchorSnapshots();
  const golden = JSON.parse(readFileSync(NO_ANCHOR_FIXTURE, 'utf8'));
  assert.deepEqual(Object.keys(fresh).sort(), Object.keys(golden).sort());
  assert.equal(JSON.stringify(fresh), JSON.stringify(golden));
});

test('the fit script lists same-word starts and shortened reveals', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-script-same-word-'));
  try {
    const session = sessionWithWords(dir, [
      THE_AT_2S,
      { text: 'late', startTicks: 5770 },
    ]);
    assert.equal(session.setObjectReveal('scn_intro', 'lyr_cards', WIPE).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_desk', 0).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_laptop', 0).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 1).ok, true);
    assert.equal(session.save(dir).ok, true);
    const run = spawnSync(process.execPath, [
      join(ROOT, 'scripts', 'fit-draw-duration.mjs'),
      dir,
      '--scene',
      'scn_intro',
      '--window-frames',
      '300',
      '--dry-run',
    ], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /Same-word start: word 0 "the" at 1200 ticks: lyr_desk \(draw\) starts at 1200 ticks, 0 after the word; lyr_laptop \(draw\)/);
    assert.match(run.stdout, /Shortened lyr_cards \(wipe\) from 300 to 220 ticks/);
  } finally {
    cleanup(dir);
  }
});

test('secondsToTicks places a test word on the exact tick it names', () => {
  assert.equal(secondsToTicks(5770 / TICKS_PER_SECOND), 5770);
  assert.equal(secondsToTicks((WINDOW - 6) / TICKS_PER_SECOND), WINDOW - 6);
});
