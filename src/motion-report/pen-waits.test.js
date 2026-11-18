import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as motion from './index.js';
import { OBJECT_START_GATE_FRAMES } from './targets.js';

// Decision 0045 (C061): a drawn object is graded against the 15-frame word gate
// only when the pen was free at its word. An object that waited for the pen is
// listed and not graded. In a scene with a word-anchored object the four pacing
// rows are report-only. Everything else grades as before.

const { formatMarkdown, scoreObjectStarts, scoreSceneGates } = motion;
const GATE = OBJECT_START_GATE_FRAMES;
/** What a scene carries when the pen-busy test ran (a literal, so no new function is called). */
const RAN = { decision: '0045', penWaitTest: { ran: /** @type {const} */ (true) } };

/** @param {string} layerId @param {string} name @param {number | null} startFrame */
function video(layerId, name, startFrame) {
  return {
    layerId,
    name,
    measuredPixelCount: 500,
    tooSmall: false,
    startFrame,
    halfFrame: startFrame === null ? null : startFrame + 4,
    doneFrame: startFrame === null ? null : startFrame + 8,
    finalShare: 1,
  };
}

/** @param {string} layerId @param {number} wordIndex @param {string} text @param {number} startFrame */
const anchor = (layerId, wordIndex, text, startFrame) => ({
  layerId, wordIndex, text, startFrame,
});

/** @param {string} layerId @param {string} name */
const ref = (layerId, name) => ({ layerId, name });

/**
 * What the pen-busy test says about one object.
 * @param {string} layerId
 * @param {number} wordIndex
 * @param {boolean} busy
 * @param {{ heldBy?: [string, string], drawingAtWord?: [string, string] }} [who]
 */
function pen(layerId, wordIndex, busy, who = {}) {
  return {
    layerId,
    wordIndex,
    wordTicks: 0,
    busy,
    heldBy: who.heldBy ? ref(...who.heldBy) : null,
    drawingAtWord: who.drawingAtWord ? ref(...who.drawingAtWord) : null,
  };
}

/**
 * Score gated objects named by `specs` ({ id, name, start, word }).
 * @param {Array<{ id: string, name: string, start: number | null, word: [number, string, number] | null }>} specs
 * @param {Array<ReturnType<typeof pen>> | null} penBusy
 */
function score(specs, penBusy) {
  return scoreObjectStarts(
    specs.map((s) => video(s.id, s.name, s.start)),
    specs.map((s) => ({ name: s.name, approvedStartFrame: 100, gated: true })),
    null,
    {
      sceneNarrationStart: 0,
      wordAnchors: specs.flatMap((s) => (s.word ? [anchor(s.id, ...s.word)] : [])),
      penBusy: penBusy === null ? null : new Map(penBusy.map((p) => [p.layerId, p])),
    },
  );
}

/** One drawn object on word 12 "The" at frame 143. */
const onThe = (start, id = 'torso', name = '04-torso') => ({
  id, name, start, word: /** @type {[number, string, number]} */ ([12, 'The', 143]),
});

test('[unchanged] a free-pen late start still fails the word gate', () => {
  const free = [pen('torso', 12, false)];
  const [late] = score([onThe(143 + GATE + 1)], free);
  assert.equal(late.result, 'fail');
  assert.equal(late.reason, 'late');
  assert.equal(late.wordDriftFrames, 16);
  assert.match(late.note ?? '', /late by 16 frames/);

  // Exactly 15 frames late is still on the gate.
  const [onEdge] = score([onThe(143 + GATE)], free);
  assert.equal(onEdge.result, 'pass');
  assert.equal(onEdge.reason, 'within-gate');

  // The test not running, or saying nothing about this object, exempts nothing.
  assert.equal(score([onThe(143 + 47)], null)[0].reason, 'late');
  assert.equal(score([onThe(143 + 47)], [pen('someone-else', 12, true)])[0].reason, 'late');
});

test('a pen wait is listed and does not fail the scene', () => {
  // 47 frames late, the length of scene 003 `05-arms-hands` in the C055 re-run.
  const specs = [
    onThe(143 + 47, 'arms', '05-arms-hands'),
    onThe(143 + 8, 'mug', '20-shelf-plant-mug'),
  ];
  const penBusy = [
    pen('arms', 12, true, { heldBy: ['torso', '04-torso'], drawingAtWord: ['head', '02-head'] }),
    pen('mug', 12, true, { heldBy: ['head', '02-head'], drawingAtWord: ['head', '02-head'] }),
  ];
  const rows = score(specs, penBusy);
  const arms = rows.find((r) => r.name === '05-arms-hands');
  assert.equal(arms?.result, 'na');
  assert.equal(arms?.reason, 'pen-wait');
  assert.equal(arms?.gated, true);
  assert.equal(arms?.wordDriftFrames, 47);
  assert.match(arms?.note ?? '', /waited for the pen, held by 04-torso, 02-head drawing at the word; started \+47 frames \(1\.6 s\)/);
  // A wait inside 15 frames is a wait too: it is listed and not graded.
  const mug = rows.find((r) => r.name === '20-shelf-plant-mug');
  assert.equal(mug?.result, 'na');
  assert.equal(mug?.reason, 'pen-wait');

  const waits = motion.penWaitsFromRows(rows, new Map(penBusy.map((p) => [p.layerId, p])));
  assert.deepEqual(waits.map((w) => w.name), ['20-shelf-plant-mug', '05-arms-hands']);
  const wait = waits[1];
  assert.deepEqual(wait.selectedWord, { index: 12, text: 'The' });
  assert.equal(wait.wordStartFrame, 143);
  assert.equal(wait.videoStartFrame, 190);
  assert.equal(wait.waitFrames, 47);
  assert.ok(Math.abs(wait.waitSeconds - 47 / 30) < 1e-9);
  assert.deepEqual(wait.heldBy, ref('torso', '04-torso'));
  assert.deepEqual(wait.drawingAtWord, ref('head', '02-head'));

  const markdown = formatMarkdown({
    videoPath: 'cut.mp4',
    scenes: [{
      id: '003',
      gates: [],
      drawingShare: 0.5,
      holdSeconds: 2,
      longestStallSeconds: 0,
      handOnScreenShare: 0.6,
      speedSource: 'penTip',
      objectStarts: rows,
      anchoredGrading: RAN,
      penWaits: waits,
    }],
  });
  // Only a graded Fail can fail the scene; the summary counts the two waits (C062).
  assert.match(markdown, /\| 003 \| .*\| Pass, 2 pen waits \(longest 1\.57 s\) \|\n/);
  assert.match(markdown, /Pen waits \(decision 0045\)/);
  const row = markdown.split('\n').find((line) => line.startsWith('| 05-arms-hands | The (word 12) | 143 | 190 | +47 frames (1.57 s) |'));
  assert.ok(row, markdown);
  assert.match(row, /\| 04-torso \| 02-head \|$/);
});

test('the first drawing on a word is graded and the later ones are listed', () => {
  // Head, torso and legs share one word. The pen draws them in turn, so the
  // pen is free for the head and busy for the other two.
  const tiles = [
    { layerId: 'head', startTicks: 0, endTicks: 600 },
    { layerId: 'torso', startTicks: 600, endTicks: 1000 },
    { layerId: 'legs', startTicks: 1000, endTicks: 1400 },
  ];
  const names = { head: '02-head', torso: '04-torso', legs: '10-legs' };
  const busy = motion.penBusyFromTiles(
    tiles,
    ['head', 'torso', 'legs'].map((layerId) => ({ layerId, wordIndex: 12, wordTicks: 0 })),
    (id) => names[id],
  );
  assert.equal(busy.get('head')?.busy, false);
  assert.equal(busy.get('torso')?.busy, true);
  assert.deepEqual(busy.get('torso')?.heldBy, ref('head', '02-head'));
  assert.deepEqual(busy.get('torso')?.drawingAtWord, ref('head', '02-head'));
  assert.equal(busy.get('legs')?.busy, true);
  assert.deepEqual(busy.get('legs')?.heldBy, ref('torso', '04-torso'));
  assert.deepEqual(busy.get('legs')?.drawingAtWord, ref('head', '02-head'));

  const rows = score([
    onThe(143 + 15, 'head', '02-head'),
    onThe(143 + 35, 'torso', '04-torso'),
    onThe(143 + 80, 'legs', '10-legs'),
  ], [...busy.values()]);
  const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.equal(byName['02-head'].result, 'pass');
  assert.equal(byName['04-torso'].reason, 'pen-wait');
  assert.equal(byName['10-legs'].reason, 'pen-wait');
  assert.deepEqual(motion.penWaitsFromRows(rows, busy).map((w) => w.name), ['04-torso', '10-legs']);
});

test('a wait behind an earlier word is a wait, held by the object before it', () => {
  // Scene 003 `05-arms-hands` on `work`: the pen was behind a chain. The head
  // was drawing when `work` was spoken, but the torso was the object drawn just
  // before the arms.
  const tiles = [
    { layerId: 'head', startTicks: 0, endTicks: 600 },
    { layerId: 'torso', startTicks: 600, endTicks: 900 },
    { layerId: 'arms', startTicks: 900, endTicks: 1100 },
  ];
  const names = { head: '02-head', torso: '04-torso', arms: '05-arms-hands' };
  const busy = motion.penBusyFromTiles(tiles, [
    { layerId: 'head', wordIndex: 12, wordTicks: 0 },
    { layerId: 'arms', wordIndex: 14, wordTicks: 360 },
  ], (id) => names[id]);
  const arms = busy.get('arms');
  assert.equal(arms?.busy, true);
  assert.deepEqual(arms?.heldBy, ref('torso', '04-torso'));
  assert.deepEqual(arms?.drawingAtWord, ref('head', '02-head'));

  const [row] = score([{ id: 'arms', name: '05-arms-hands', start: 143 + 53, word: [14, 'work', 143] }], [arms]);
  assert.equal(row.result, 'na');
  assert.equal(row.reason, 'pen-wait');
  assert.match(row.note ?? '', /held by 04-torso, 02-head drawing at the word/);
});

test('the busy test reads the pen as the lift toward an object belonging to that object', () => {
  const tiles = [
    { layerId: 'a', startTicks: 100, endTicks: 300 },
    { layerId: 'b', startTicks: 300, endTicks: 500 },
  ];
  const at = (layerId, wordTicks) => motion.penBusyFromTiles(
    tiles,
    [{ layerId, wordIndex: 1, wordTicks }],
    (id) => id,
  ).get(layerId);

  // The word lands the moment the previous object's last stroke ends: free.
  assert.equal(at('b', 300)?.busy, false);
  // One tick earlier the pen is still on the previous object: busy.
  assert.equal(at('b', 299)?.busy, true);
  // The pen is already travelling to the object at its word: free.
  // (The lift toward `b` starts where `a`'s last stroke ends, so b's stretch is [300, 500).)
  assert.equal(at('b', 400)?.busy, false);
  // A word before any stroke, or after the last one, finds the pen free.
  assert.equal(at('a', 0)?.busy, false);
  assert.equal(at('a', 99)?.busy, false);
  assert.equal(at('a', 100)?.busy, false);
  // An object drawn before its word is not a wait, even with another object
  // drawing at the word.
  assert.equal(at('a', 450)?.busy, false);
  assert.equal(at('a', 450)?.heldBy, null);
  // An object with no pen time (a wipe, fade or pop) has no pen state at all.
  assert.equal(at('wiped', 200), undefined);
});

test('[unchanged] a wipe late on its word still fails; one on its word still passes', () => {
  // A wipe takes no pen turn, so it is absent from the pen-busy answer even
  // when another object was busy at its word.
  const penBusy = [pen('torso', 12, true, { heldBy: ['head', '02-head'], drawingAtWord: ['head', '02-head'] })];
  const rows = score([
    onThe(143 + 16, 'plant', '30-plant-wipe'),
    onThe(143, 'shelf', '20-shelf-wipe'),
  ], penBusy);
  const plant = rows.find((r) => r.name === '30-plant-wipe');
  assert.equal(plant?.result, 'fail');
  assert.equal(plant?.reason, 'late');
  const shelf = rows.find((r) => r.name === '20-shelf-wipe');
  assert.equal(shelf?.result, 'pass');
});

test('[unchanged] a missing or ambiguous word anchor and a missing video start still fail while the pen was busy', () => {
  const busy = [
    pen('a', 12, true, { heldBy: ['x', 'x'], drawingAtWord: ['x', 'x'] }),
    pen('b', 12, true, { heldBy: ['x', 'x'], drawingAtWord: ['x', 'x'] }),
    pen('c', 12, true, { heldBy: ['x', 'x'], drawingAtWord: ['x', 'x'] }),
  ];
  const [missing] = scoreObjectStarts(
    [video('a', 'a', 200)],
    [{ name: 'a', approvedStartFrame: 100, gated: true }],
    null,
    { sceneNarrationStart: 0, wordAnchors: [], penBusy: new Map(busy.map((p) => [p.layerId, p])) },
  );
  assert.equal(missing.result, 'fail');
  assert.equal(missing.reason, 'word-anchor.missing');

  const [ambiguous] = scoreObjectStarts(
    [video('b', 'b', 200)],
    [{ name: 'b', approvedStartFrame: 100, gated: true }],
    null,
    {
      sceneNarrationStart: 0,
      wordAnchors: [anchor('b', 12, 'The', 143), anchor('b', 14, 'work', 161)],
      penBusy: new Map(busy.map((p) => [p.layerId, p])),
    },
  );
  assert.equal(ambiguous.result, 'fail');
  assert.equal(ambiguous.reason, 'word-anchor.ambiguous');

  const [noStart] = score([{ ...onThe(null, 'c', 'c') }], busy);
  assert.equal(noStart.result, 'fail');
  assert.equal(noStart.reason, 'video-start.missing');
});

/** The four pacing rows, far outside their Wave 3 gates. */
const FAR_OUTSIDE = {
  drawingShare: 0.925,
  holdSeconds: 0.13,
  longestStallSeconds: 3.0,
  handOnScreenShare: 0.498,
  medianHandHeightShare: 0.55,
  handCentroidSpeedP50: 3000,
  handCentroidSpeedP90: 9000,
  liftLessJumps: 0,
  characterFirst: /** @type {const} */ ('pass'),
  finalSsim: 0.998,
  speedSource: /** @type {const} */ ('handCentroid'),
};
const PACING = ['drawingShare', 'holdSeconds', 'longestStallSeconds', 'handOnScreenShare'];

test('a pacing row in an anchored scene is report-only', () => {
  const plain = scoreSceneGates(FAR_OUTSIDE);
  const anchored = scoreSceneGates({ ...FAR_OUTSIDE, anchoredScene: true });
  assert.equal(anchored.length, plain.length);

  for (const id of PACING) {
    const before = plain.find((g) => g.id === id);
    const after = anchored.find((g) => g.id === id);
    // Drawing share is 92.5% (gate 30-80%), hold 0.13 s, stall 3.0 s, hand 49.8%.
    assert.equal(before?.result, 'fail', `${id} misses its Wave 3 gate`);
    assert.equal(after?.result, 'report-only', id);
    for (const key of ['id', 'label', 'card', 'value', 'unit']) {
      assert.equal(after?.[key], before?.[key], `${id} keeps its ${key}`);
    }
    assert.match(after?.note ?? '', /would read Fail/, id);
  }
  assert.match(anchored.find((g) => g.id === 'holdSeconds')?.note ?? '', /Wave 3 gate: at least 2\.0 s, would read Fail/);
  assert.match(anchored.find((g) => g.id === 'longestStallSeconds')?.note ?? '', /at most 1\.5 s/);
  assert.match(anchored.find((g) => g.id === 'drawingShare')?.note ?? '', /30% to 80%/);
  assert.match(anchored.find((g) => g.id === 'handOnScreenShare')?.note ?? '', /at least 55%/);
  assert.deepEqual([...motion.anchoredGrading({ ran: true }).reportOnlyRows], PACING);

  // No row fails, so the scene reads Pass; Markdown prints "Report only".
  assert.equal(anchored.some((g) => g.result === 'fail'), false);
  const markdown = formatMarkdown({
    videoPath: 'cut.mp4',
    scenes: [{
      id: '004',
      gates: anchored,
      drawingShare: FAR_OUTSIDE.drawingShare,
      holdSeconds: FAR_OUTSIDE.holdSeconds,
      longestStallSeconds: FAR_OUTSIDE.longestStallSeconds,
      handOnScreenShare: FAR_OUTSIDE.handOnScreenShare,
      speedSource: 'handCentroid',
      anchoredGrading: RAN,
      penWaits: [],
    }],
  });
  assert.match(markdown, /\| 004 \| .*\| Pass, 4 report only \(4 would fail\) \|\n/);
  assert.match(markdown, /\| Hold on the finished picture \| 0\.13 \(Wave 3 gate: at least 2\.0 s, would read Fail\) \| Report only \| C036 \|/);
  assert.equal((markdown.match(/\| Report only \|/g) ?? []).length, 4);
});

test('[unchanged] other Wave 3 rows still fail an anchored scene', () => {
  const miss = (patch, id) => {
    const rows = scoreSceneGates({ ...FAR_OUTSIDE, ...patch, anchoredScene: true });
    assert.equal(rows.find((g) => g.id === id)?.result, 'fail', id);
    assert.equal(rows.some((g) => g.result === 'fail'), true);
  };
  miss({ handCentroidSpeedP90: 12601 }, 'speedP90');
  miss({ handCentroidSpeedP50: 5701 }, 'speedP50');
  miss({ liftLessJumps: 1 }, 'liftLessJumps');
  miss({ medianHandHeightShare: 0.44 }, 'medianHandHeightShare');
  miss({ medianHandHeightShare: 0.66 }, 'medianHandHeightShare');
  miss({ characterFirst: 'fail' }, 'characterFirst');
  miss({ finalSsim: 0.949 }, 'finalSsim');

  const markdown = formatMarkdown({
    videoPath: 'cut.mp4',
    scenes: [{
      id: '004',
      gates: scoreSceneGates({ ...FAR_OUTSIDE, handCentroidSpeedP90: 13000, anchoredScene: true }),
      drawingShare: FAR_OUTSIDE.drawingShare,
      holdSeconds: FAR_OUTSIDE.holdSeconds,
      longestStallSeconds: FAR_OUTSIDE.longestStallSeconds,
      handOnScreenShare: FAR_OUTSIDE.handOnScreenShare,
      speedSource: 'handCentroid',
      anchoredGrading: RAN,
      penWaits: [],
    }],
  });
  // The summary marking (C062) follows the Fail; it never turns it into a Pass.
  assert.match(markdown, /\| 004 \| .*\| Fail, 4 report only \(4 would fail\) \|\n/);
});

test('[unchanged] the four pacing rows still fail in a scene with no anchors', () => {
  const rows = scoreSceneGates(FAR_OUTSIDE);
  for (const id of PACING) assert.equal(rows.find((g) => g.id === id)?.result, 'fail', id);
  assert.equal(rows.find((g) => g.id === 'holdSeconds')?.note, undefined);
  assert.equal(scoreSceneGates({ ...FAR_OUTSIDE, anchoredScene: false }).some((g) => g.result === 'report-only'), false);
});

test('[unchanged] a scene with no anchors prints as before beside an anchored one', () => {
  const unanchored = {
    id: '004',
    gates: scoreSceneGates(FAR_OUTSIDE),
    drawingShare: FAR_OUTSIDE.drawingShare,
    holdSeconds: FAR_OUTSIDE.holdSeconds,
    longestStallSeconds: FAR_OUTSIDE.longestStallSeconds,
    handOnScreenShare: FAR_OUTSIDE.handOnScreenShare,
    speedSource: 'handCentroid',
  };
  const anchored = {
    ...unanchored,
    id: '003',
    gates: scoreSceneGates({ ...FAR_OUTSIDE, anchoredScene: true }),
    anchoredGrading: RAN,
    penWaits: [],
  };
  const section = (markdown, id) => markdown.split('## Scene ').find((s) => s.startsWith(`${id}\n`));
  const alone = formatMarkdown({ videoPath: 'cut.mp4', scenes: [unanchored] });
  const mixed = formatMarkdown({ videoPath: 'cut.mp4', scenes: [anchored, unanchored] });
  assert.equal(section(mixed, '004'), section(alone, '004'));
  assert.doesNotMatch(section(mixed, '004'), /Report only|Pen waits/);
});

test('a scene where the busy test did not run says why and exempts nothing', () => {
  const grading = {
    decision: '0045',
    penWaitTest: { ran: /** @type {const} */ (false), reason: 'the scene starts at frame 396 in the scene-starts file but the project cues it at tick 7900' },
  };
  const markdown = formatMarkdown({
    videoPath: 'cut.mp4',
    scenes: [{
      id: '004',
      gates: [],
      drawingShare: 0.5,
      holdSeconds: 2,
      longestStallSeconds: 0,
      handOnScreenShare: 0.6,
      speedSource: 'penTip',
      anchoredGrading: grading,
      penWaits: [],
    }],
  });
  assert.match(markdown, /Pen waits \(decision 0045\): not decided\. The pen-busy test did not run for this scene: the scene starts at frame 396.*No object was exempted from the word gate\./);
});
