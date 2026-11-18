import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as motion from './index.js';

// C062: the summary table at the top of a motion report says what a
// narration-timed scene's Pass leaves ungraded. In a scene with
// `anchoredGrading` (decision 0045) the Result cell counts the report-only rows,
// how many would fail the Wave 3 gate and the pen waits, and each pacing value
// that would fail is marked. A scene with no anchors prints as before.

const { formatMarkdown, scoreSceneGates } = motion;
const RAN = { decision: '0045', penWaitTest: { ran: /** @type {const} */ (true) } };
const NOT_RUN = {
  decision: '0045',
  penWaitTest: { ran: /** @type {const} */ (false), reason: 'the project has no timeline for this scene' },
};

/** Every pacing row inside its Wave 3 gate, and every graded row passing. */
const INSIDE = {
  drawingShare: 0.621,
  holdSeconds: 4.17,
  longestStallSeconds: 0.2,
  handOnScreenShare: 0.982,
  medianHandHeightShare: 0.522,
  handCentroidSpeedP50: 2545,
  handCentroidSpeedP90: 5531,
  liftLessJumps: 0,
  characterFirst: /** @type {const} */ ('pass'),
  finalSsim: 0.9977,
  speedSource: /** @type {const} */ ('handCentroid'),
};

/** Scene 004 of the C055 first cut: all four pacing rows outside their gates. */
const C055_004 = {
  ...INSIDE,
  drawingShare: 0.925,
  holdSeconds: 0.13,
  longestStallSeconds: 3.0,
  handOnScreenShare: 0.498,
};

/**
 * A scene as `runMotionReport` hands it to the formatter: the summary columns
 * and the gate rows read the same measured values.
 * @param {string} id
 * @param {typeof INSIDE} metrics
 * @param {{ anchored?: boolean, grading?: typeof RAN | typeof NOT_RUN, waits?: number[] }} [options]
 */
function scene(id, metrics, { anchored = true, grading = RAN, waits = [] } = {}) {
  return {
    id,
    gates: scoreSceneGates({ ...metrics, anchoredScene: anchored }),
    drawingShare: metrics.drawingShare,
    holdSeconds: metrics.holdSeconds,
    longestStallSeconds: metrics.longestStallSeconds,
    handOnScreenShare: metrics.handOnScreenShare,
    speedSource: metrics.speedSource,
    ...(anchored
      ? {
        anchoredGrading: grading,
        penWaits: waits.map((seconds, i) => ({
          name: `object-${i}`,
          selectedWord: { index: i, text: 'The' },
          wordStartFrame: 100,
          videoStartFrame: 100 + Math.round(seconds * 30),
          waitFrames: Math.round(seconds * 30),
          waitSeconds: seconds,
          heldBy: { name: 'held' },
          drawingAtWord: { name: 'drawing' },
        })),
      }
      : {}),
  };
}

/** @param {ReturnType<typeof scene>[]} scenes */
const markdownOf = (scenes) => formatMarkdown({ videoPath: 'cut.mp4', scenes });

/** @param {string} markdown @param {string} id */
function summaryRow(markdown, id) {
  const line = markdown.split('\n').find((l) => l.startsWith(`| ${id} |`));
  assert.ok(line, markdown);
  return line;
}

/** @param {string} markdown @param {string} id */
const resultCell = (markdown, id) => summaryRow(markdown, id).split(' | ').at(-1).replace(/ \|$/, '');

const LEGEND = /^Report only \(decision 0045\): in a scene tied to narration words, the drawing share, hold, stall and hand-on-screen columns are shown but cannot fail the scene\. \*would fail\* marks a value outside its Wave 3 gate\. \*pen waits\* counts the drawings that waited for the single pen; they are not graded\. Each scene's section has the full rows and the Pen waits table\.$/m;

test("the summary marks an anchored scene's report-only rows", () => {
  const markdown = markdownOf([scene('005', INSIDE)]);
  assert.equal(
    summaryRow(markdown, '005'),
    '| 005 | 62.1% | 4.17 | 0.20 | 98.2% | handCentroid | Pass, 4 report only |',
  );
  // The legend sits once, between the summary table and the first scene.
  assert.match(markdown, LEGEND);
  assert.equal(markdown.match(/^Report only \(decision 0045\): in a scene tied/gm)?.length, 1);
  const lines = markdown.split('\n');
  const legend = lines.findIndex((l) => LEGEND.test(l));
  assert.equal(lines[legend - 2], summaryRow(markdown, '005'));
  assert.equal(lines[legend + 2], '## Scene 005');
});

test('the summary counts the report-only rows that would fail', () => {
  // Scene 003 of the C055 first cut: only the hold (0.33 s) misses its gate.
  const markdown = markdownOf([scene('003', { ...INSIDE, holdSeconds: 0.33 })]);
  assert.equal(resultCell(markdown, '003'), 'Pass, 4 report only (1 would fail)');
  assert.equal(
    summaryRow(markdown, '003'),
    '| 003 | 62.1% | 0.33 (would fail) | 0.20 | 98.2% | handCentroid | Pass, 4 report only (1 would fail) |',
  );
});

test('a summary value outside its Wave 3 gate reads would fail', () => {
  const markdown = markdownOf([scene('004', C055_004)]);
  assert.equal(
    summaryRow(markdown, '004'),
    '| 004 | 92.5% (would fail) | 0.13 (would fail) | 3.00 (would fail) | 49.8% (would fail) | handCentroid | Pass, 4 report only (4 would fail) |',
  );
  // On the gate boundary is inside: 80% share, 2.0 s hold, 1.5 s stall, 55% hand.
  const edge = markdownOf([scene('004', {
    ...INSIDE, drawingShare: 0.8, holdSeconds: 2.0, longestStallSeconds: 1.5, handOnScreenShare: 0.55,
  })]);
  assert.equal(summaryRow(edge, '004'), '| 004 | 80.0% | 2.00 | 1.50 | 55.0% | handCentroid | Pass, 4 report only |');
});

test('a graded failure still reads Fail in the summary of an anchored scene', () => {
  const failing = markdownOf([scene('004', { ...C055_004, handCentroidSpeedP90: 13000 })]);
  assert.equal(resultCell(failing, '004'), 'Fail, 4 report only (4 would fail)');
  const failingInside = markdownOf([scene('004', { ...INSIDE, finalSsim: 0.949 })]);
  assert.equal(resultCell(failingInside, '004'), 'Fail, 4 report only');
  // A late object start with a free pen fails the scene too; the marking follows it.
  const late = scene('004', INSIDE);
  const withLate = markdownOf([{ ...late, objectStarts: [{
    name: '01-head', selectedWord: { index: 1, text: 'The' }, wordStartFrame: 100, videoStartFrame: 140,
    timelineStartFrame: 100, wordDriftFrames: 40, approvedStartFrame: 90, approvedDriftFrames: 50,
    result: 'fail', gated: true,
  }] }]);
  assert.equal(resultCell(withLate, '004'), 'Fail, 4 report only');
});

test("the summary count agrees with the scene's would-read notes", () => {
  const cases = [
    INSIDE,
    C055_004,
    { ...INSIDE, holdSeconds: 0.33 },
    { ...INSIDE, drawingShare: 0.29 },
    { ...INSIDE, drawingShare: 0.81, handOnScreenShare: 0.2 },
    { ...INSIDE, longestStallSeconds: 1.51 },
    { ...INSIDE, holdSeconds: Number.NaN },
  ];
  const columns = ['drawingShare', 'holdSeconds', 'longestStallSeconds', 'handOnScreenShare'];
  for (const metrics of cases) {
    const s = scene('003', metrics);
    const notes = s.gates.filter((g) => g.result === 'report-only' && /would read Fail/.test(g.note ?? ''));
    const markdown = markdownOf([s]);
    const cells = summaryRow(markdown, '003').split(' | ');
    const marked = columns.filter((_, i) => cells[i + 1].endsWith(' (would fail)'));
    const label = JSON.stringify(metrics);
    assert.deepEqual(marked, notes.map((g) => g.id), label);
    const expected = notes.length > 0 ? `Pass, 4 report only (${notes.length} would fail)` : 'Pass, 4 report only';
    assert.equal(resultCell(markdown, '003'), expected, label);
  }
});

test('a report-only row with no Wave 3 reading is not counted', () => {
  // No pacing row reads N/A today; a row whose gate has no limits must not count.
  assert.equal(motion.wave3Reading({ id: 'characterFirst', value: false }), 'na');
  assert.equal(motion.wave3Reading({ id: 'not-a-gate', value: 0 }), 'na');
  const s = scene('003', INSIDE);
  const markdown = markdownOf([{
    ...s,
    gates: [...s.gates, { id: 'characterFirst', label: 'x', card: 'x', value: false, unit: 'boolean', result: 'report-only' }],
  }]);
  assert.equal(resultCell(markdown, '003'), 'Pass, 5 report only');
});

test('the summary counts pen waits and gives the longest', () => {
  // Scene 004 of the C055 first cut: 20, 55 and 86 frames.
  const markdown = markdownOf([scene('004', C055_004, { waits: [0.666667, 1.833333, 2.866667] })]);
  assert.equal(resultCell(markdown, '004'), 'Pass, 4 report only (4 would fail), 3 pen waits (longest 2.87 s)');
  // The longest is the largest wait wherever it sits in the list, printed like
  // the scene's Pen waits table.
  const unordered = markdownOf([scene('003', INSIDE, { waits: [1.766667, 1.166667] })]);
  assert.equal(resultCell(unordered, '003'), 'Pass, 4 report only, 2 pen waits (longest 1.77 s)');
  assert.match(unordered, /\| \+53 frames \(1\.77 s\) \|/);
});

test('a single pen wait reads 1 pen wait', () => {
  const markdown = markdownOf([scene('005', INSIDE, { waits: [0.666667] })]);
  assert.equal(resultCell(markdown, '005'), 'Pass, 4 report only, 1 pen wait (longest 0.67 s)');
});

test('no pen-wait text when the scene has none or the busy test did not run', () => {
  const none = markdownOf([scene('003', INSIDE)]);
  assert.doesNotMatch(summaryRow(none, '003'), /pen wait/);
  // Nothing is exempted when the test did not run, so there is nothing to count,
  // even if a caller passes a list.
  const notRun = markdownOf([scene('003', INSIDE, { grading: NOT_RUN, waits: [1.5] })]);
  assert.equal(resultCell(notRun, '003'), 'Pass, 4 report only');
  assert.match(notRun, /Pen waits \(decision 0045\): not decided\./);
});

test("[unchanged] an unanchored scene's summary row is unchanged", () => {
  const plain = scene('004', C055_004, { anchored: false });
  const alone = markdownOf([plain]);
  // The four pacing rows still grade here and fail the scene; nothing is marked.
  assert.equal(
    summaryRow(alone, '004'),
    '| 004 | 92.5% | 0.13 | 3.00 | 49.8% | handCentroid | Fail |',
  );
  assert.doesNotMatch(alone, /would fail|in a scene tied to narration words/);
  // Beside an anchored scene its row is the same, byte for byte.
  const mixed = markdownOf([scene('003', INSIDE, { waits: [1.5] }), plain]);
  assert.equal(summaryRow(mixed, '004'), summaryRow(alone, '004'));
});
