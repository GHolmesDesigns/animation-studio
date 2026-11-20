// @ts-check
// C060: an anchored fit does not turn the pen's trips between runs into spare
// time (decision 0043).
//
// The scenes come from `testing/fill-sweep-scenes.js`: two objects that become
// two runs when they are tied to two words, the second one carrying 24 short
// fill sweeps. C059's small scenes put the spare ticks on ink; here they have
// fill sweeps to land on, which is the shape of C055's scenes 003 and 004.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { liftAndJumpMetrics } from '../motion-report/timeline-metrics.js';
import {
  PACE_CEILING_PX_PER_SECOND,
  PACED_DRAWING_SHARE_MIN,
  TICKS_PER_FRAME,
  TICKS_PER_SECOND,
} from '../scene/timeline.js';
import { pacedLiftTicks } from './draw-duration.js';
import {
  FILL_COUNT,
  FIRST_OBJECT_TICKS,
  SECOND_OBJECT_TICKS,
  fillSweepScene,
} from './testing/fill-sweep-scenes.js';
import { sessionWithWords } from './testing/pen-wait-scenes.js';
import {
  SPARE_TIME_FIXTURE,
  SPARE_TIME_WORDS,
  spareTimeCases,
} from './testing/spare-time-snapshot.js';

const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/**
 * A session with the fill-sweep scene, both objects tied to a word.
 * @param {string} dir
 * @param {import('./testing/fill-sweep-scenes.js').HopKind} hop
 * @param {import('./testing/fill-sweep-scenes.js').SweepKind} [sweeps]
 */
function anchoredSession(dir, hop, sweeps = 'near') {
  const session = sessionWithWords(dir, SPARE_TIME_WORDS, [{ scene: fillSweepScene(dir, { hop, sweeps }) }]);
  assert.equal(session.setObjectAnchor('scn_wait', 'lyr_first', 0).ok, true);
  assert.equal(session.setObjectAnchor('scn_wait', 'lyr_second', 1).ok, true);
  return session;
}

/** @param {import('./io.js').ProjectScene} entry */
const fillsOf = (entry) => entry.timeline.strokes.filter((stroke) => stroke.pass === 'fill');
/** @param {{ startTicks: number, endTicks: number }} stroke */
const ticksOf = (stroke) => stroke.endTicks - stroke.startTicks;
/** @param {import('./io.js').ProjectScene} entry @param {string} pathId */
const strokeOf = (entry, pathId) => {
  const found = entry.timeline.strokes.find((stroke) => stroke.pathId === pathId);
  assert.ok(found, pathId);
  return found;
};

/**
 * The three things the motion report would flag, counted on the fitted timeline.
 * @param {import('./io.js').ProjectScene} entry
 */
function symptoms(entry) {
  const live = entry.timeline.strokes.filter((stroke) => ticksOf(stroke) > 0);
  return {
    fillStrokesOfOneTick: fillsOf(entry).filter((stroke) => ticksOf(stroke) === 1).length,
    strokesOverPaceCeiling: live.filter((stroke) => (
      stroke.lengthPx / (ticksOf(stroke) / TICKS_PER_SECOND) > PACE_CEILING_PX_PER_SECOND + 1e-6
    )).length,
    liftLessJumps: liftAndJumpMetrics(entry.timeline).jumps.length,
    fillTicks: fillsOf(entry).reduce((sum, stroke) => sum + ticksOf(stroke), 0),
  };
}

/**
 * Where the fit left both runs, for the numbers decision 0043 says do not move.
 * @param {import('./io.js').ProjectScene} entry
 * @param {Record<string, any>} fitted
 * @param {{ secondStart: number }} shape
 */
function assertStartsAndWaitsUnchanged(entry, fitted, shape) {
  assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
  assert.equal(fitted.mode, 'paced');
  // The first object starts on its word and draws at the pace ceiling.
  assert.deepEqual(
    [strokeOf(entry, 'pth_first_ink').startTicks, strokeOf(entry, 'pth_first_ink').endTicks],
    [SPARE_TIME_WORDS[0].startTicks, SPARE_TIME_WORDS[0].startTicks + FIRST_OBJECT_TICKS],
  );
  // The second object waits for the pen, exactly where it did before the change.
  assert.deepEqual(
    fitted.waits.map((wait) => [wait.layerId, wait.wordStartTicks, wait.startTicks, wait.heldBy]),
    [['lyr_second', SPARE_TIME_WORDS[1].startTicks, shape.secondStart, 'lyr_first']],
  );
  assert.deepEqual(
    [strokeOf(entry, 'pth_second_ink').startTicks, strokeOf(entry, 'pth_second_ink').endTicks],
    [shape.secondStart, shape.secondStart + SECOND_OBJECT_TICKS],
    'the ink is not drawn faster or slower',
  );
  assert.deepEqual(
    fitted.pauses.map((pause) => [pause.layerId, pause.pauseTicks]),
    [['lyr_first', SPARE_TIME_WORDS[0].startTicks]],
    'the pause before the first word is the same',
  );
  assert.equal(entry.cueTicks, 0, 'the scene cue does not move');
}

for (const shape of [
  // Scene 003: the pen travels over 150 px between the runs, so the lift is 40
  // ticks, and the fit used to count those 40 ticks as spare time.
  { name: 'scene 003 shape, 40 ticks of lift between the runs', hop: /** @type {const} */ ('far'), lift: 40, secondStart: 2040 },
  // Scene 004: a short hop between the runs, a 20-tick lift.
  { name: 'scene 004 shape, 20 ticks of lift between the runs', hop: /** @type {const} */ ('short'), lift: 20, secondStart: 2020 },
]) {
  test(`${shape.name}: with the pen minimum above the 30% band no fill sweep takes a tick and nothing jumps`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'spare-time-symptom-'));
    try {
      const window = 200 * TICKS_PER_FRAME;
      const session = anchoredSession(dir, shape.hop);
      const entry0 = /** @type {import('./io.js').Project} */ (session.project).scenes[0];

      // The scene is the shape decision 0043 describes: the lift between the
      // two runs is the only thing the pen minimum has that the runs do not, and
      // the pen minimum sits above the band.
      const lift = pacedLiftTicks(
        /** @type {readonly [number, number]} */ (entry0.scene.paths.find((path) => path.id === 'pth_first_ink')?.points.at(-1)),
        /** @type {readonly [number, number]} */ (entry0.scene.paths.find((path) => path.id === 'pth_second_ink')?.points[0]),
      );
      assert.equal(lift, shape.lift);
      const penMinimum = FIRST_OBJECT_TICKS + lift + SECOND_OBJECT_TICKS;
      assert.ok(penMinimum > Math.ceil(PACED_DRAWING_SHARE_MIN * window), 'the pen minimum is above the band');

      const fitted = session.fitSceneDrawWindow('scn_wait', window);
      const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];
      assertStartsAndWaitsUnchanged(entry, fitted, shape);

      // The fill sweeps are there, in the run that receives the spare time.
      assert.equal(fillsOf(entry).length, FILL_COUNT);
      assert.ok(fillsOf(entry).every((stroke) => stroke.layerId === 'lyr_second'));

      // Nothing is spare, so no sweep takes pen time: none of one tick, none past
      // the pace ceiling, and no pen jump left with no lift.
      assert.deepEqual(symptoms(entry), {
        fillStrokesOfOneTick: 0,
        strokesOverPaceCeiling: 0,
        liftLessJumps: 0,
        fillTicks: 0,
      });
      // The whole scene's pen time is the sum of the two runs: the lift between
      // them is travel, not drawing.
      assert.equal(fitted.drawingTicks, FIRST_OBJECT_TICKS + SECOND_OBJECT_TICKS);
      assert.equal(entry.objectCues.find((cue) => cue.layerId === 'lyr_second')?.drawDurationTicks, SECOND_OBJECT_TICKS);
    } finally {
      cleanup(dir);
    }
  });
}

test('a band exactly at the pen minimum is no spare time either: no fill sweep takes a tick', () => {
  const dir = mkdtempSync(join(tmpdir(), 'spare-time-boundary-'));
  try {
    // 20 + 1,000 + 600 = 1,620 ticks of pen, and 30% of a 270-frame window is 1,620.
    const window = 270 * TICKS_PER_FRAME;
    assert.equal(Math.ceil(PACED_DRAWING_SHARE_MIN * window), FIRST_OBJECT_TICKS + 20 + SECOND_OBJECT_TICKS);
    const session = anchoredSession(dir, 'short');
    const fitted = session.fitSceneDrawWindow('scn_wait', window);
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];
    assertStartsAndWaitsUnchanged(entry, fitted, { secondStart: 2020 });
    assert.deepEqual(symptoms(entry), {
      fillStrokesOfOneTick: 0,
      strokesOverPaceCeiling: 0,
      liftLessJumps: 0,
      fillTicks: 0,
    });
  } finally {
    cleanup(dir);
  }
});

test('a pen-free scene whose pen minimum is above the band no longer slows its first object by the lift to the second', () => {
  const dir = mkdtempSync(join(tmpdir(), 'spare-time-free-pen-'));
  try {
    // The second word arrives long after the pen finished the first object, so
    // nothing waits. The pen minimum (1,640) is above the 30% band (1,500 of 5,000).
    // The 40 ticks of lift to the second object used to be handed to the first
    // object's ink, which then drew in 1,040 ticks instead of 1,000.
    const words = [
      { text: 'first', startTicks: 1000 },
      { text: 'second', startTicks: 3500 },
    ];
    const session = sessionWithWords(dir, words, [{ scene: fillSweepScene(dir) }]);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_first', 0).ok, true);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_second', 1).ok, true);
    const fitted = session.fitSceneDrawWindow('scn_wait', 5000);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    assert.deepEqual(fitted.waits, [], 'the pen is free at both words');
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];

    const first = strokeOf(entry, 'pth_first_ink');
    assert.deepEqual([first.startTicks, first.endTicks], [1000, 1000 + FIRST_OBJECT_TICKS]);
    const second = strokeOf(entry, 'pth_second_ink');
    assert.deepEqual([second.startTicks, second.endTicks], [3500, 3500 + SECOND_OBJECT_TICKS]);
    assert.deepEqual(
      entry.objectCues.map((cue) => [cue.layerId, cue.cueTicks, cue.drawDurationTicks]),
      [['lyr_first', 1000, FIRST_OBJECT_TICKS], ['lyr_second', 3500, SECOND_OBJECT_TICKS]],
    );
    assert.equal(fitted.drawingTicks, FIRST_OBJECT_TICKS + SECOND_OBJECT_TICKS);
    // Ink only moves toward the ceiling here, never past it.
    assert.equal(symptoms(entry).strokesOverPaceCeiling, 0);
  } finally {
    cleanup(dir);
  }
});

test('the anchored fit of a pen-minimum-above-band scene draws the fills the way the unanchored fit does: none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'spare-time-plain-'));
  try {
    const fresh = spareTimeCases();
    const plain = fresh.noAnchorsPenMinimumAbove.snapshot;
    assert.equal(plain.drawingTicks, FIRST_OBJECT_TICKS + 40 + SECOND_OBJECT_TICKS, 'the unanchored fit draws the pen minimum, lift included');
    const fills = plain.timing.strokes.filter(([pathId]) => pathId.includes('_fill_'));
    assert.equal(fills.length, FILL_COUNT);
    assert.ok(fills.every(([, start, end]) => end === start), 'the unanchored fit gives every fill zero ticks');

    const session = anchoredSession(dir, 'far');
    assert.equal(session.fitSceneDrawWindow('scn_wait', 200 * TICKS_PER_FRAME).ok, true);
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];
    assert.ok(fillsOf(entry).every((stroke) => ticksOf(stroke) === 0), 'so does the anchored fit');
  } finally {
    cleanup(dir);
  }
});

test('with the band above the pen minimum, two anchored runs, an unanchored scene and a plain fit keep the ticks origin/main produced', () => {
  const fresh = spareTimeCases();
  const golden = JSON.parse(readFileSync(SPARE_TIME_FIXTURE, 'utf8'));
  assert.deepEqual(Object.keys(fresh).sort(), Object.keys(golden).sort());
  const snapshots = Object.fromEntries(Object.entries(fresh).map(([name, found]) => [name, found.snapshot]));
  assert.equal(JSON.stringify(snapshots), JSON.stringify(golden));

  // These fits have spare time, and the fill sweeps do take pen time: a fix that
  // zeroed the fills here would have been the wider variant of decision 0043.
  for (const name of ['bandAboveFarHop', 'bandAboveShortHop']) {
    const strokes = fresh[name].snapshot.timing.strokes;
    const fills = strokes.filter(([pathId]) => pathId.includes('_fill_'));
    assert.equal(fills.length, FILL_COUNT, name);
    assert.ok(fills.every(([, start, end]) => end > start), `${name}: every fill sweep takes pen time`);
    assert.equal(fresh[name].result.drawingTicks, Math.ceil(PACED_DRAWING_SHARE_MIN * 6000), `${name}: the 30% band is spent`);
  }
});

test('an anchored fit with a few spare ticks does not jump the pen into or between distant sweeps (C074)', () => {
  // The pen minimum (1,640) sits just below the band (1,656 of 5,520). The
  // 16 ticks above it, and the 40-tick lift between the runs that decision 0043
  // leaves counted as spare in this range, reached the sweeps about 200 px
  // apart. Each got two or three ticks with no lift before it. Now the first
  // sweep pays the 40-tick lift out of that time, and the sweeps it cannot pay
  // for take none. The starts and waits stay where they were.
  const dir = mkdtempSync(join(tmpdir(), 'spare-time-distant-'));
  try {
    const session = anchoredSession(dir, 'far', 'distant');
    const fitted = session.fitSceneDrawWindow('scn_wait', 5520);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];
    assert.equal(fillsOf(entry).length, FILL_COUNT);
    assert.equal(liftAndJumpMetrics(entry.timeline).jumps.length, 0);
    const drawn = fillsOf(entry).filter((stroke) => ticksOf(stroke) > 0);
    assert.equal(drawn.length, 1);
    assert.equal(drawn[0].startTicks - strokeOf(entry, 'pth_second_ink').endTicks, 2 * TICKS_PER_FRAME);
    assert.equal(symptoms(entry).strokesOverPaceCeiling, 0);
    assert.deepEqual(
      fitted.waits.map((wait) => [wait.layerId, wait.startTicks]),
      [['lyr_second', 2040]],
    );
    assert.equal(fitted.drawingTicks, 1656, 'the pen time is unchanged');
  } finally {
    cleanup(dir);
  }
});
