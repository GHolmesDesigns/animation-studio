// @ts-check
// C059: a drawn object tied to a narration word starts when the single pen is
// free instead of making the fit refuse (decision 0042).
//
// The scenes come from `testing/pen-wait-scenes.js`: each object is one
// polyline that needs an exact number of ticks at the 5,700 px/s pace ceiling,
// so the C055 shapes can be built with their recorded numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { liftAndJumpMetrics } from '../motion-report/timeline-metrics.js';
import { scoreObjectStarts, wordAnchorsFromCues } from '../motion-report/index.js';
import { TICKS_PER_FRAME, TICKS_PER_SECOND, ticksToFrame } from '../scene/timeline.js';
import { PACE_CEILING_PX_PER_SECOND } from '../scene/timeline.js';
import { pacedLiftTicks, pacedStrokeMinimumTicks } from './draw-duration.js';
import { FREE_PEN_FIXTURE, freePenCases } from './testing/free-pen-snapshot.js';
import { objectsScene, sessionWithWords } from './testing/pen-wait-scenes.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WINDOW = 300 * TICKS_PER_FRAME;
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });
const WIPE = /** @type {const} */ ({
  mode: 'wipe',
  direction: 'left-to-right',
  durationTicks: 15 * TICKS_PER_FRAME,
});
const FADE = /** @type {const} */ ({
  mode: 'fade',
  direction: null,
  durationTicks: 10 * TICKS_PER_FRAME,
});

/**
 * @param {string} dir
 * @param {ReadonlyArray<{ id: string, name: string, ticks: number }>} objects
 * @param {ReadonlyArray<{ text: string, startTicks: number }>} words
 * @param {ReadonlyArray<readonly [string, number]>} anchors layer id and word index
 * @param {Record<string, any>} [reveals] layer id to reveal settings
 */
function build(dir, objects, words, anchors, reveals = {}) {
  const session = sessionWithWords(dir, words, [{ scene: objectsScene(dir, objects) }]);
  for (const [layerId, reveal] of Object.entries(reveals)) {
    assert.equal(session.setObjectReveal('scn_wait', layerId, reveal).ok, true, layerId);
  }
  for (const [layerId, wordIndex] of anchors) {
    assert.equal(session.setObjectAnchor('scn_wait', layerId, wordIndex).ok, true, layerId);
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

/** @param {import('./io.js').ProjectScene} entry @param {string} layerId */
const firstStart = (entry, layerId) => Math.min(...strokesOf(entry, layerId).map((s) => s.startTicks));
/** @param {import('./io.js').ProjectScene} entry @param {string} layerId */
const lastEnd = (entry, layerId) => Math.max(...strokesOf(entry, layerId).map((s) => s.endTicks));

/**
 * The lift the paced rule needs between the end of one object's last path and
 * the start of another object's first path.
 * @param {import('./io.js').ProjectScene} entry
 * @param {string} fromLayerId
 * @param {string} toLayerId
 */
function liftBetween(entry, fromLayerId, toLayerId) {
  const from = entry.scene.paths.filter((path) => path.layerId === fromLayerId).at(-1);
  const to = entry.scene.paths.find((path) => path.layerId === toLayerId);
  assert.ok(from && to);
  return pacedLiftTicks(
    /** @type {readonly [number, number]} */ (from.points.at(-1)),
    /** @type {readonly [number, number]} */ (to.points[0]),
  );
}

/**
 * The pen rules a wait must not bend: nothing faster than the pace ceiling, no
 * two strokes at once, every lift at its floor, and no jump the motion gate sees.
 * @param {import('./io.js').ProjectScene} entry
 */
function assertPenRulesHold(entry) {
  const live = entry.timeline.strokes
    .filter((stroke) => stroke.endTicks > stroke.startTicks)
    .slice()
    .sort((a, b) => a.startTicks - b.startTicks);
  for (const stroke of live) {
    const speed = stroke.lengthPx / ((stroke.endTicks - stroke.startTicks) / TICKS_PER_SECOND);
    assert.ok(speed <= PACE_CEILING_PX_PER_SECOND + 1e-6, `${stroke.pathId} runs at ${speed} px/s`);
  }
  for (let i = 1; i < live.length; i += 1) {
    const previous = live[i - 1];
    const next = live[i];
    const gap = next.startTicks - previous.endTicks;
    const floor = pacedLiftTicks(
      /** @type {readonly [number, number]} */ (previous.points.at(-1)),
      /** @type {readonly [number, number]} */ (next.points[0]),
    );
    assert.ok(gap >= floor, `${previous.pathId} -> ${next.pathId}: gap ${gap}, lift floor ${floor}`);
  }
  assert.deepEqual(liftAndJumpMetrics(entry.timeline).jumps, [], 'the pen path gate still holds');
}

/**
 * @param {number} ticks
 * @param {number} wordStart
 * @param {number} start
 */
function expectedWait(ticks, wordStart, start) {
  assert.equal(ticks, start - wordStart);
  return { waitTicks: ticks, waitSeconds: ticks / TICKS_PER_SECOND, waitFrames: ticks / TICKS_PER_FRAME };
}

const HEAD_1_01_S = { id: 'lyr_head', name: '02-head', ticks: 606 };

test('scene 003 shape: a head that needs 1.01 s no longer stops the fit when the arms word is 18 frames after its own', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pen-wait-003-'));
  try {
    // C055 scene 003: `The` at frame 143 and `work` at frame 161, 18 frames later.
    const the = { text: 'The', startTicks: 143 * TICKS_PER_FRAME };
    const work = { text: 'work', startTicks: 161 * TICKS_PER_FRAME };
    assert.equal(work.startTicks - the.startTicks, 18 * TICKS_PER_FRAME);
    const session = build(dir, [
      HEAD_1_01_S,
      { id: 'lyr_arms', name: '05-arms-hands', ticks: 300 },
    ], [the, work], [['lyr_head', 0], ['lyr_arms', 1]]);

    const fitted = session.fitSceneDrawWindow('scn_wait', WINDOW);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];

    // The head needs 606 ticks at the ceiling and starts on its word.
    const headStroke = entry.timing.strokes.find((stroke) => stroke.pathId === 'pth_lyr_head');
    assert.ok(headStroke);
    assert.equal(pacedStrokeMinimumTicks(headStroke.lengthPx), 606);
    assert.equal(firstStart(entry, 'lyr_head'), the.startTicks);
    assert.equal(lastEnd(entry, 'lyr_head'), the.startTicks + 606, 'the head is not drawn faster or slower to make room');

    // The arms start when the pen is free: the end of the head plus the real lift.
    const armsStart = lastEnd(entry, 'lyr_head') + liftBetween(entry, 'lyr_head', 'lyr_arms');
    assert.equal(firstStart(entry, 'lyr_arms'), armsStart);
    assert.ok(armsStart > work.startTicks, 'the arms start after their word');
    const cue = entry.objectCues.find((item) => item.layerId === 'lyr_arms');
    assert.equal(cue?.cueTicks, armsStart, 'the stored cue is the waited start');
    assert.equal(cue?.anchor?.wordIndex, 1, 'the anchor stays on its word');

    assert.deepEqual(fitted.waits, [{
      layerId: 'lyr_arms',
      wordIndex: 1,
      word: 'work',
      wordStartTicks: work.startTicks,
      startTicks: armsStart,
      ...expectedWait(armsStart - work.startTicks, work.startTicks, armsStart),
      heldBy: 'lyr_head',
    }]);
    // At least the 12 frames the head leaves after the word (606 ticks less 18 frames).
    assert.ok(fitted.waits[0].waitTicks >= 606 - 18 * TICKS_PER_FRAME);

    assert.equal(fitted.windowTicks, WINDOW);
    assert.equal(entry.cueTicks, 0, 'the scene cue does not move');
    assertPenRulesHold(entry);

    // Preview, export and reopen play the stored ticks.
    const fittedPicture = picture(session.project);
    assert.equal(session.save(dir).ok, true);
    session.close();
    assert.equal(session.open(dir).ok, true);
    assert.deepEqual(picture(session.project), fittedPicture);
  } finally {
    cleanup(dir);
  }
});

test('scene 004 shape: legs 20 frames after So wait behind three objects, and every late start is in one list', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pen-wait-004-'));
  try {
    // C055 scene 004: three drawn objects on `So`, `04-legs` on `built` 20 frames later.
    const so = { text: 'So', startTicks: 100 * TICKS_PER_FRAME };
    const built = { text: 'built', startTicks: 120 * TICKS_PER_FRAME };
    const session = build(dir, [
      { id: 'lyr_head', name: '01-head', ticks: 250 },
      { id: 'lyr_arm', name: '02-arm-mug', ticks: 120 },
      { id: 'lyr_torso', name: '03-torso', ticks: 150 },
      { id: 'lyr_legs', name: '04-legs', ticks: 300 },
    ], [so, built], [['lyr_head', 0], ['lyr_arm', 0], ['lyr_torso', 0], ['lyr_legs', 1]]);

    const fitted = session.fitSceneDrawWindow('scn_wait', WINDOW);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];

    // The pen works through head, arm and torso back to back; the legs follow the torso.
    assert.equal(firstStart(entry, 'lyr_head'), so.startTicks);
    const legsStart = lastEnd(entry, 'lyr_torso') + liftBetween(entry, 'lyr_torso', 'lyr_legs');
    assert.equal(firstStart(entry, 'lyr_legs'), legsStart);
    assert.ok(legsStart > built.startTicks + 120, `legs wait ${legsStart - built.startTicks} ticks`);

    // C058's same-word delays and the pen wait are one list, in path order.
    assert.deepEqual(
      fitted.waits.map((wait) => [wait.layerId, wait.heldBy, wait.wordIndex, wait.word]),
      [
        ['lyr_arm', 'lyr_head', 0, 'So'],
        ['lyr_torso', 'lyr_arm', 0, 'So'],
        ['lyr_legs', 'lyr_torso', 1, 'built'],
      ],
    );
    for (const wait of fitted.waits) {
      assert.equal(wait.startTicks, firstStart(entry, wait.layerId));
      assert.equal(wait.waitTicks, wait.startTicks - wait.wordStartTicks);
      assert.equal(wait.waitSeconds, wait.waitTicks / TICKS_PER_SECOND);
      assert.equal(wait.waitFrames, wait.waitTicks / TICKS_PER_FRAME);
    }
    const [soGroup] = fitted.coStarts;
    assert.deepEqual(
      soGroup.objects.map((object) => [object.layerId, object.delayTicks]),
      [
        ['lyr_head', 0],
        ['lyr_arm', fitted.waits[0].waitTicks],
        ['lyr_torso', fitted.waits[1].waitTicks],
      ],
      'the same-word report and the wait list carry the same numbers',
    );
    assertPenRulesHold(entry);
  } finally {
    cleanup(dir);
  }
});

test('a chain of two waits pushes each later object later, keeps cue order, and reports each against its own word', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pen-wait-chain-'));
  try {
    const words = [
      { text: 'one', startTicks: 1000 },
      { text: 'two', startTicks: 1200 },
      { text: 'three', startTicks: 1300 },
    ];
    const session = build(dir, [
      HEAD_1_01_S,
      { id: 'lyr_b', name: 'B', ticks: 200 },
      { id: 'lyr_c', name: 'C', ticks: 200 },
    ], words, [['lyr_head', 0], ['lyr_b', 1], ['lyr_c', 2]]);

    const fitted = session.fitSceneDrawWindow('scn_wait', WINDOW);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];

    const bStart = lastEnd(entry, 'lyr_head') + liftBetween(entry, 'lyr_head', 'lyr_b');
    const cStart = lastEnd(entry, 'lyr_b') + liftBetween(entry, 'lyr_b', 'lyr_c');
    assert.equal(firstStart(entry, 'lyr_head'), 1000);
    assert.equal(firstStart(entry, 'lyr_b'), bStart);
    assert.equal(firstStart(entry, 'lyr_c'), cStart);
    assert.ok(bStart > 1200 && cStart > 1300);
    assert.ok(cStart - 1300 > bStart - 1200, 'the second wait carries the first one with it');

    assert.deepEqual(fitted.waits.map((wait) => [wait.layerId, wait.word, wait.wordStartTicks, wait.heldBy]), [
      ['lyr_b', 'two', 1200, 'lyr_head'],
      ['lyr_c', 'three', 1300, 'lyr_b'],
    ]);
    assert.deepEqual(fitted.waits.map((wait) => wait.startTicks), [bStart, cStart]);

    // Cue order is the order the objects were in before the fit.
    const order = ['lyr_head', 'lyr_b', 'lyr_c'].map((layerId) => firstStart(entry, layerId));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assertPenRulesHold(entry);
  } finally {
    cleanup(dir);
  }
});

test('a wait that cannot finish inside the scene window is refused with the object, its lateness and the limit, and nothing changes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pen-wait-refused-'));
  try {
    // Both objects fit the 65% pen band (3,040 of 3,900 ticks). The second word
    // arrives 0.17 s after the first, while the pen has 1,500 ticks left to draw.
    const session = build(dir, [
      { id: 'lyr_a', name: 'A', ticks: 1500 },
      { id: 'lyr_b', name: 'B', ticks: 1500 },
    ], [{ text: 'one', startTicks: 4000 }, { text: 'two', startTicks: 4100 }], [['lyr_a', 0], ['lyr_b', 1]]);
    const before = picture(session.project);
    const refused = session.fitSceneDrawWindow('scn_wait', WINDOW);
    assert.equal(refused.ok, false);
    assert.equal(refused.errors.length, 1);
    assert.equal(refused.errors[0].code, 'anchor.wait-too-late');
    const message = refused.errors[0].message;
    // The pen is free when `lyr_a` ends at 5,500 ticks and the lift to `lyr_b` is done.
    const freeAt = 4000 + 1500 + liftBetween(
      /** @type {import('./io.js').Project} */ (session.project).scenes[0],
      'lyr_a',
      'lyr_b',
    );
    const seconds = (ticks) => (ticks / TICKS_PER_SECOND).toFixed(2);
    assert.ok(message.includes('"lyr_b" is tied to word 1 ("two", 6.83 s)'), message);
    assert.ok(message.includes(`held by "lyr_a" until ${seconds(freeAt)} s`), message);
    assert.ok(message.includes(`would start ${seconds(freeAt - 4100)} s late`), message);
    assert.ok(message.includes(`It needs 2.50 s, so it would end at ${seconds(freeAt + 1500)} s`), message);
    assert.ok(message.includes('past the end of the scene window at 10.00 s'), message);
    assert.match(message, /timing was left unchanged/);
    assert.deepEqual(picture(session.project), before);
    assert.equal(session.project?.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_b')?.anchor?.wordIndex, 1);
  } finally {
    cleanup(dir);
  }
});

test('a wait that would eat the 2 s hold is refused naming the hold, and a late word that needs no wait keeps its own refusal', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pen-wait-hold-'));
  try {
    // An unanchored wipe takes the first turn, so the pen and the wipe interval
    // must end 2 s before the window does (4,800 ticks).
    const hold = build(join(dir, 'hold'), [
      { id: 'lyr_wipe', name: 'Wipe', ticks: 200 },
      { id: 'lyr_a', name: 'A', ticks: 600 },
      { id: 'lyr_b', name: 'B', ticks: 300 },
    ], [{ text: 'one', startTicks: 4000 }, { text: 'two', startTicks: 4100 }], [['lyr_a', 0], ['lyr_b', 1]], {
      lyr_wipe: WIPE,
    });
    const before = picture(hold.project);
    const refused = hold.fitSceneDrawWindow('scn_wait', WINDOW);
    assert.equal(refused.ok, false);
    assert.equal(refused.errors[0].code, 'anchor.wait-too-late');
    assert.match(refused.errors[0].message, /"lyr_b" is tied to word 1 \("two"/);
    assert.match(refused.errors[0].message, /2 s hold/);
    assert.match(refused.errors[0].message, /8\.00 s/);
    assert.deepEqual(picture(hold.project), before);

    // No earlier object holds the pen here, so there is nothing to wait for: the
    // object itself cannot finish, and the old refusal still says so.
    const late = build(join(dir, 'late'), [
      { id: 'lyr_a', name: 'A', ticks: 300 },
    ], [{ text: 'last', startTicks: WINDOW - 100 }], [['lyr_a', 0]]);
    const lateBefore = picture(late.project);
    const tooShort = late.fitSceneDrawWindow('scn_wait', WINDOW);
    assert.equal(tooShort.ok, false);
    assert.equal(tooShort.errors[0].code, 'anchor.too-short');
    assert.match(tooShort.errors[0].message, /end of this scene window/);
    assert.match(tooShort.errors[0].message, /lyr_a needs 0\.5\d s and 0\.17 s is available/);
    assert.deepEqual(picture(late.project), lateBefore);
  } finally {
    cleanup(dir);
  }
});

test('anchored reveals start on their words while a drawn object waits, and the pen never notices them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pen-wait-reveal-'));
  try {
    const words = [{ text: 'The', startTicks: 1000 }, { text: 'work', startTicks: 1200 }];
    const objects = [HEAD_1_01_S, { id: 'lyr_arms', name: '05-arms-hands', ticks: 300 }];
    const baseline = build(join(dir, 'base'), objects, words, [['lyr_head', 0], ['lyr_arms', 1]]);
    assert.equal(baseline.fitSceneDrawWindow('scn_wait', WINDOW).ok, true);

    const session = build(join(dir, 'with'), [
      ...objects,
      { id: 'lyr_bg', name: '30-whiteboard', ticks: 200 },
      { id: 'lyr_haze', name: '31-haze', ticks: 200 },
    ], words, [['lyr_head', 0], ['lyr_arms', 1], ['lyr_bg', 1], ['lyr_haze', 0]], {
      lyr_bg: WIPE,
      lyr_haze: FADE,
    });
    const fitted = session.fitSceneDrawWindow('scn_wait', WINDOW);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];
    const baseEntry = /** @type {import('./io.js').Project} */ (baseline.project).scenes[0];

    // The arms wait for the head; the wipe on the same word does not.
    assert.ok(firstStart(entry, 'lyr_arms') > 1200);
    const spans = entry.timeline.reveals ?? [];
    assert.equal(spans.find((span) => span.layerId === 'lyr_bg')?.startTicks, 1200, 'the wipe starts on its word');
    assert.equal(spans.find((span) => span.layerId === 'lyr_haze')?.startTicks, 1000, 'the fade starts on its word');
    assert.deepEqual(fitted.waits.map((wait) => wait.layerId), ['lyr_arms'], 'a reveal is never a wait');
    const group = fitted.coStarts.find((item) => item.wordIndex === 1);
    assert.deepEqual(
      group?.objects.map((object) => [object.layerId, object.mode, object.delayTicks > 0]),
      [['lyr_arms', 'draw', true], ['lyr_bg', 'wipe', false]],
    );

    // The pen draws exactly what it would without the two reveals.
    for (const layerId of ['lyr_head', 'lyr_arms']) {
      assert.deepEqual(strokesOf(entry, layerId), strokesOf(baseEntry, layerId), layerId);
    }
    assertPenRulesHold(entry);
  } finally {
    cleanup(dir);
  }
});

test('free-pen fits preserve their timing with a lift before the next word', () => {
  const fresh = freePenCases();
  const golden = JSON.parse(readFileSync(FREE_PEN_FIXTURE, 'utf8'));
  assert.deepEqual(Object.keys(fresh).sort(), Object.keys(golden).sort());
  const snapshots = Object.fromEntries(Object.entries(fresh).map(([name, found]) => [name, found.snapshot]));
  assert.equal(JSON.stringify(snapshots), JSON.stringify(golden));

  // The wait list exists only for a scene with an anchor, and is empty when the
  // pen was free at every word.
  assert.equal(fresh.noAnchorsPaced.result.waits, undefined);
  assert.equal(fresh.wordsWithNoAnchors.result.waits, undefined);
  for (const name of ['anchorsFarApart', 'runSlowedToNextWord', 'anchoredWipeWhileDrawing', 'preparedSceneTwoAnchors']) {
    assert.deepEqual(fresh[name].result.waits, [], name);
  }
  const slowed = fresh.runSlowedToNextWord.snapshot.timing.strokes;
  assert.equal(slowed[1][2], 880, 'the torso ends before the lift to the arms');
  assert.equal(slowed[2][1], 900, 'the arms start on their word');
  // A same-word follower is the one late start C058 already produced.
  assert.deepEqual(
    fresh.sameWordThenFreeAnchor.result.waits.map((wait) => [wait.layerId, wait.heldBy, wait.waitTicks]),
    [['lyr_torso', 'lyr_head', 1059]],
  );
});

test('a waited start within 15 frames reads Pass in the object-start report and one past 15 reads Fail', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pen-wait-score-'));
  try {
    /**
     * @param {string} sub
     * @param {ReadonlyArray<{ text: string, startTicks: number }>} words
     * @param {ReadonlyArray<{ id: string, name: string, ticks: number }>} objects
     * @param {ReadonlyArray<readonly [string, number]>} anchors
     * @param {string} layerId
     */
    const scored = (sub, words, objects, anchors, layerId) => {
      const session = build(join(dir, sub), objects, words, anchors);
      const fitted = session.fitSceneDrawWindow('scn_wait', WINDOW);
      assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
      const project = /** @type {import('./io.js').Project} */ (session.project);
      const wait = fitted.waits.find((item) => item.layerId === layerId);
      assert.ok(wait, layerId);
      const [row] = scoreObjectStarts(
        [{
          layerId,
          name: layerId,
          measuredPixelCount: 500,
          tooSmall: false,
          startFrame: ticksToFrame(wait.startTicks),
          halfFrame: null,
          doneFrame: null,
          finalShare: 1,
        }],
        [{ name: layerId, approvedStartFrame: null, gated: true }],
        null,
        {
          sceneNarrationStart: 0,
          wordAnchors: wordAnchorsFromCues(project.scenes[0].objectCues, project.narration?.words),
        },
      );
      return { wait, row };
    };

    // The scene 003 shape waits about 14 frames: inside the gate.
    const near = scored('near', [
      { text: 'The', startTicks: 143 * TICKS_PER_FRAME },
      { text: 'work', startTicks: 161 * TICKS_PER_FRAME },
    ], [HEAD_1_01_S, { id: 'lyr_arms', name: 'arms', ticks: 300 }], [['lyr_head', 0], ['lyr_arms', 1]], 'lyr_arms');
    assert.ok(near.wait.waitFrames <= 15, `waits ${near.wait.waitFrames} frames`);
    assert.equal(near.row.result, 'pass');
    assert.equal(near.row.reason, 'within-gate');

    // Two words 10 frames apart behind the same head wait about 21 frames: outside it.
    const far = scored('far', [
      { text: 'The', startTicks: 143 * TICKS_PER_FRAME },
      { text: 'work', startTicks: 153 * TICKS_PER_FRAME },
    ], [HEAD_1_01_S, { id: 'lyr_arms', name: 'arms', ticks: 300 }], [['lyr_head', 0], ['lyr_arms', 1]], 'lyr_arms');
    assert.ok(far.wait.waitFrames > 15, `waits ${far.wait.waitFrames} frames`);
    assert.equal(far.row.result, 'fail');
    assert.equal(far.row.reason, 'late');
  } finally {
    cleanup(dir);
  }
});

test('the fit script prints each wait in seconds and frames and marks any over 15 frames', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pen-wait-script-'));
  try {
    const objects = [
      HEAD_1_01_S,
      { id: 'lyr_b', name: 'B', ticks: 200 },
      { id: 'lyr_c', name: 'C', ticks: 200 },
    ];
    const words = [
      { text: 'one', startTicks: 1000 },
      { text: 'two', startTicks: 1500 },
      { text: 'three', startTicks: 1520 },
    ];
    const anchors = /** @type {const} */ ([['lyr_head', 0], ['lyr_b', 1], ['lyr_c', 2]]);

    // The numbers the fit reports, read from an in-memory fit.
    const expected = build(join(dir, 'expected'), objects, words, anchors).fitSceneDrawWindow('scn_wait', WINDOW);
    assert.equal(expected.ok, true, JSON.stringify(expected.errors));
    const [b, c] = expected.waits;
    assert.ok(b.waitFrames < 15 && c.waitFrames > 15, `${b.waitFrames} and ${c.waitFrames} frames`);

    // The script fits a saved project that has not been fitted yet.
    const saved = build(join(dir, 'saved'), objects, words, anchors);
    assert.equal(saved.save(join(dir, 'saved')).ok, true);
    const run = spawnSync(process.execPath, [
      join(ROOT, 'scripts', 'fit-draw-duration.mjs'),
      join(dir, 'saved'),
      '--scene',
      'scn_wait',
      '--window-frames',
      '300',
      '--dry-run',
    ], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const lines = run.stdout.split('\n').filter((line) => line.startsWith('Late start:'));
    assert.equal(lines.length, 2, run.stdout);
    assert.ok(lines[0].includes('lyr_b on word 1 "two" (1500 ticks)'), lines[0]);
    assert.ok(lines[0].includes(`starts at ${b.startTicks} ticks`), lines[0]);
    assert.ok(
      lines[0].includes(`${b.waitTicks} ticks = ${b.waitSeconds.toFixed(2)} s = ${b.waitFrames.toFixed(1)} frames late`),
      lines[0],
    );
    assert.ok(lines[0].includes('pen held by lyr_head'), lines[0]);
    assert.doesNotMatch(lines[0], /OVER/);
    assert.ok(lines[1].includes('lyr_c on word 2 "three" (1520 ticks)'), lines[1]);
    assert.ok(
      lines[1].includes(`${c.waitTicks} ticks = ${c.waitSeconds.toFixed(2)} s = ${c.waitFrames.toFixed(1)} frames late`),
      lines[1],
    );
    assert.ok(lines[1].includes('pen held by lyr_b'), lines[1]);
    assert.match(lines[1], /OVER the 15-frame word gate/);
  } finally {
    cleanup(dir);
  }
});
