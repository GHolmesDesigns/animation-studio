// @ts-check
// C095: a scene the paced fit refuses as too dense finishes by tracing its longest contours,
// faster, and leaving its shortest contours to appear when their layer finishes (decision 0067).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { penStrokes } from '../scene/pen.js';
import { PACE_CEILING_PX_PER_SECOND, TICKS_PER_SECOND } from '../scene/timeline.js';
import { DENSE_FAST_CEILING_PX_PER_SECOND, DENSE_LONG_CONTOUR_PX } from './draw-duration.js';
import { denseScene } from './testing/dense-scenes.js';
import { sessionWithWords } from './testing/pen-wait-scenes.js';

const WINDOW = 3000;
const FINISH = { leadTicks: 420, tailTicks: 300 };
const AVAILABLE = Math.min(Math.floor(0.8 * WINDOW), WINDOW - FINISH.leadTicks - FINISH.tailTicks);

/** @param {import('node:test').TestContext} t @param {ReadonlyArray<{ id: string, name: string, lengths: number[] }>} layers */
function setUp(t, layers) {
  const dir = mkdtempSync(join(tmpdir(), 'dense-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return sessionWithWords(dir, [{ text: 'one', startTicks: 0 }], [{ scene: denseScene(dir, layers) }]);
}
const entryOf = (/** @type {any} */ session) => session.project.scenes[0];
const ticks = (/** @type {{ startTicks: number, endTicks: number }} */ s) => s.endTicks - s.startTicks;
const rate = (/** @type {{ lengthPx: number, startTicks: number, endTicks: number }} */ s) => s.lengthPx / (ticks(s) / TICKS_PER_SECOND);

// Two layers of one long contour and sixty short ones: too dense even at the faster ceiling,
// since short contours and the lifts between them stay at the base ceiling. 2.28 s is available.
const DENSE = [
  { id: 'lyr_a', name: '01-a', lengths: [9000, ...new Array(60).fill(140)] },
  { id: 'lyr_b', name: '02-b', lengths: [8000, ...new Array(60).fill(120)] },
];

test('without finishDense the paced fit still refuses a dense scene', (t) => {
  const session = setUp(t, DENSE);
  const r = session.fitSceneDrawWindow('scn_dense', WINDOW, { mode: 'paced' });
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'duration.too-dense');
});

test('a refused scene finishes: shortest contours leave the pen, each layer keeps its longest, and the pen time fits', (t) => {
  const session = setUp(t, DENSE);
  const before = entryOf(session);
  const r = session.fitSceneDrawWindow('scn_dense', WINDOW, { mode: 'paced', finishDense: FINISH });
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  assert.ok(r.dense && r.dense.neededAfterTicks <= AVAILABLE, JSON.stringify(r.dense));
  assert.ok(r.dense.needTicks > AVAILABLE);
  assert.ok(r.dense.contoursOffPen > 0);
  assert.ok(r.dense.lineShareTraced < 1 && r.dense.lineShareTraced > 0.5);

  const entry = entryOf(session);
  assert.equal(entry.timeline.strokes.length, before.timeline.strokes.length, 'every path keeps its timing');
  const pen = penStrokes(entry.timeline);
  assert.equal(pen.length, r.dense.contoursOnPen);
  for (const layer of ['lyr_a', 'lyr_b']) {
    const longest = Math.max(...entry.timeline.strokes.filter((s) => s.layerId === layer).map((s) => s.lengthPx));
    assert.ok(pen.some((s) => s.layerId === layer && Math.abs(s.lengthPx - longest) < 1e-6), `${layer} keeps its longest`);
  }
  // The shortest leave first: every contour left off is no longer than every one kept in its layer,
  // and it appears, at no duration, when its layer finishes. (The fixture's blank layer pictures also
  // make some paths redundant. Those keep the zero time they always had, elsewhere in the sequence.)
  let leftOff = 0;
  for (const layer of ['lyr_a', 'lyr_b']) {
    const all = entry.timeline.strokes.filter((s) => s.layerId === layer);
    const kept = all.filter((s) => ticks(s) > 0);
    const end = Math.max(...all.map((s) => s.endTicks));
    const off = all.filter((s) => ticks(s) === 0 && s.startTicks === end);
    leftOff += off.length;
    assert.equal(end, Math.max(...kept.map((s) => s.endTicks)));
    if (off.length > 0) {
      assert.ok(Math.max(...off.map((s) => s.lengthPx)) <= Math.min(...kept.map((s) => s.lengthPx)) + 1e-6);
    }
  }
  assert.ok(leftOff >= r.dense.contoursOffPen, `${leftOff} at the end, ${r.dense.contoursOffPen} left off`);
  const lastPenEnd = Math.max(...pen.map((s) => s.endTicks));
  assert.ok(lastPenEnd <= WINDOW - FINISH.leadTicks - FINISH.tailTicks, `pen ends ${lastPenEnd}`);
  assert.equal(entry.timeline.durationTicks, WINDOW);
});

test('only a contour over 150 px may draw above the pace ceiling, and none above the faster ceiling', (t) => {
  const session = setUp(t, DENSE);
  const r = session.fitSceneDrawWindow('scn_dense', WINDOW, { mode: 'paced', finishDense: FINISH });
  assert.equal(r.ok, true);
  for (const stroke of penStrokes(entryOf(session).timeline)) {
    const limit = stroke.lengthPx > DENSE_LONG_CONTOUR_PX ? DENSE_FAST_CEILING_PX_PER_SECOND : PACE_CEILING_PX_PER_SECOND;
    assert.ok(rate(stroke) <= limit + 1e-6, `${stroke.pathId} draws at ${rate(stroke).toFixed(0)} px/s`);
  }
  assert.ok(penStrokes(entryOf(session).timeline).some((s) => rate(s) > PACE_CEILING_PX_PER_SECOND), 'a long contour does use the faster ceiling');
});

test('a scene that cannot fit even with only longest contours at the faster ceiling stops by name and changes nothing', (t) => {
  const session = setUp(t, [
    { id: 'lyr_a', name: '01-a', lengths: [24000] },
    { id: 'lyr_b', name: '02-b', lengths: [24000, 50] },
  ]);
  const before = session.project;
  const r = session.fitSceneDrawWindow('scn_dense', WINDOW, { mode: 'paced', finishDense: FINISH });
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'duration.too-dense');
  assert.ok(r.errors[0].minimumTicks > r.errors[0].availableTicks);
  assert.equal(session.project, before, 'the project is the one before the refused fit');
});

test('a scene that fits is fitted exactly as before when finishDense is given', (t) => {
  const layers = [{ id: 'lyr_a', name: '01-a', lengths: [300, 200] }, { id: 'lyr_b', name: '02-b', lengths: [250] }];
  const plain = setUp(t, layers);
  const asked = setUp(t, layers);
  const a = plain.fitSceneDrawWindow('scn_dense', WINDOW, { mode: 'paced' });
  const b = asked.fitSceneDrawWindow('scn_dense', WINDOW, { mode: 'paced', finishDense: FINISH });
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(b.dense, undefined);
  assert.deepEqual(entryOf(asked).timing, entryOf(plain).timing);
  assert.deepEqual(entryOf(asked).objectCues, entryOf(plain).objectCues);
});

test('a contour of exactly 150 px is never given the faster ceiling', (t) => {
  const session = setUp(t, [
    { id: 'lyr_a', name: '01-a', lengths: [9000, ...new Array(60).fill(150)] },
    { id: 'lyr_b', name: '02-b', lengths: [8000, ...new Array(60).fill(150)] },
  ]);
  const r = session.fitSceneDrawWindow('scn_dense', WINDOW, { mode: 'paced', finishDense: FINISH });
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  for (const stroke of penStrokes(entryOf(session).timeline)) {
    if (stroke.lengthPx <= DENSE_LONG_CONTOUR_PX + 1e-6) assert.ok(rate(stroke) <= PACE_CEILING_PX_PER_SECOND + 1e-6);
  }
});

test('the dense finish is deterministic and survives a save and reopen', (t) => {
  const first = setUp(t, DENSE);
  const second = setUp(t, DENSE);
  first.fitSceneDrawWindow('scn_dense', WINDOW, { mode: 'paced', finishDense: FINISH });
  second.fitSceneDrawWindow('scn_dense', WINDOW, { mode: 'paced', finishDense: FINISH });
  assert.deepEqual(entryOf(first).timing, entryOf(second).timing);
  const dir = mkdtempSync(join(tmpdir(), 'dense-save-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(first.save(dir).ok, true);
  const reopened = /** @type {any} */ (new (first.constructor)());
  assert.equal(reopened.open(dir).ok, true);
  assert.deepEqual(entryOf(reopened).timing, entryOf(first).timing);
});
