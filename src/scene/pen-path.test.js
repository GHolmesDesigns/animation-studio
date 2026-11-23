// @ts-check
// C046: the pen travels only between strokes it draws. Zero-time strokes (a
// wiped layer's strokes stamped at the wipe's end, zero-time fills, redundant
// paths) and strokes on a wipe/fade/pop object never set its position, and the
// motion report scores jumps on that same path.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { liftAndJumpMetrics, analyzeSceneTimeline } from '../motion-report/timeline-metrics.js';
import { importPreparedScene } from './import-prepared-scene.js';
import { penPlacement, penStrokes } from './pen.js';
import {
  PEN_LIFT_TICKS, TICKS_PER_FRAME, frameToTicks, resolveTimeline, ticksToFrame,
} from './timeline.js';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');

const PEN = Object.freeze({ rest: { x: 1800, y: 1000 }, liftOffset: { x: 0, y: -12 } });

/**
 * @param {string} pathId
 * @param {string} layerId
 * @param {Array<[number, number]>} points
 * @param {number} startTicks
 * @param {number} endTicks
 * @param {'ink' | 'fill'} [pass]
 * @returns {import('./timeline.js').Stroke}
 */
function stroke(pathId, layerId, points, startTicks, endTicks, pass = 'ink') {
  /** @type {number[]} */
  const cumulativePx = [0];
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = points[i][1] - points[i - 1][1];
    cumulativePx.push(cumulativePx[i - 1] + Math.sqrt(dx * dx + dy * dy));
  }
  return {
    pathId, layerId, pass, color: '#1A1B1C', drawIndex: 0, stackIndex: 0,
    startTicks, endTicks, lengthPx: cumulativePx[cumulativePx.length - 1], points, cumulativePx,
  };
}

/**
 * @param {ReadonlyArray<import('./timeline.js').Stroke>} strokes
 * @param {number} durationFrames
 * @param {ReadonlyArray<import('../project/reveal.js').TimelineReveal>} [reveals]
 * @returns {import('./timeline.js').Timeline}
 */
function timelineOf(strokes, durationFrames, reveals) {
  return {
    sceneId: 'scn_pen_path',
    canvas: { width: 1920, height: 1080 },
    fps: 30,
    ticksPerSecond: 600,
    ticksPerFrame: TICKS_PER_FRAME,
    durationTicks: durationFrames * TICKS_PER_FRAME,
    durationFrames,
    strokes,
    paintOrder: strokes.map((_, i) => i),
    ...(reveals ? { reveals } : {}),
  };
}

/** Two drawn strokes 300 px apart, a 3-frame lift, and zero-time fills between them. */
function zeroTimeFillsBetween() {
  const a = stroke('pth_a', 'lyr_char', [[100, 500], [200, 500]], 0, 5 * TICKS_PER_FRAME);
  // One fill at the end of A, one in the middle of the lift: neither is drawn.
  const f1 = stroke('pth_f1', 'lyr_char', [[900, 900], [950, 900]], a.endTicks, a.endTicks, 'fill');
  const f2 = stroke('pth_f2', 'lyr_char', [[1300, 150], [1350, 150]], a.endTicks + 2 * TICKS_PER_FRAME,
    a.endTicks + 2 * TICKS_PER_FRAME, 'fill');
  const b = stroke('pth_b', 'lyr_char', [[500, 500], [600, 500]], a.endTicks + 3 * TICKS_PER_FRAME,
    a.endTicks + 8 * TICKS_PER_FRAME);
  return { a, b, timeline: timelineOf([a, f1, f2, b], 20) };
}

test('a lift across zero-time fills travels straight from the last drawn end to the next drawn start', () => {
  const { a, b, timeline } = zeroTimeFillsBetween();
  const liftFrames = [];
  for (let frame = 0; frame < timeline.durationFrames; frame += 1) {
    const ticks = frameToTicks(frame);
    if (ticks < a.endTicks || ticks >= b.startTicks) continue;
    liftFrames.push(frame);
    const place = penPlacement(timeline, frame, PEN);
    assert.equal(place.visible, true);
    if (!place.visible) continue;
    assert.equal(place.lifted, true, `frame ${frame} should be a lift`);
    const t = (ticks - a.endTicks) / (b.startTicks - a.endTicks);
    const x = 200 + (500 - 200) * t + PEN.liftOffset.x;
    const y = 500 + (500 - 500) * t + PEN.liftOffset.y;
    assert.ok(
      Math.abs(place.x - x) < 1e-9 && Math.abs(place.y - y) < 1e-9,
      `frame ${frame}: pen at ${place.x},${place.y}, expected ${x},${y} (snapped to a fill it never drew)`,
    );
  }
  assert.deepEqual(liftFrames, [5, 6, 7]);
});

test('the report scores no jump across zero-time fills, and still sees the real lift', () => {
  const { timeline } = zeroTimeFillsBetween();
  const metrics = liftAndJumpMetrics(timeline);
  assert.equal(metrics.jumps.length, 0);
  assert.equal(metrics.lifts.length, 1);
  assert.equal(metrics.lifts[0].fromPathId, 'pth_a');
  assert.equal(metrics.lifts[0].toPathId, 'pth_b');
  assert.ok(Math.abs(metrics.lifts[0].jumpPx - 300) < 1e-9);
  assert.equal(metrics.lifts[0].liftFrames, 3);
});

test('a real 300 px move with a 1-frame lift between drawn strokes is still a jump', () => {
  const a = stroke('pth_a', 'lyr_char', [[100, 500], [200, 500]], 0, 5 * TICKS_PER_FRAME);
  const fill = stroke('pth_f', 'lyr_char', [[900, 900], [950, 900]], a.endTicks, a.endTicks, 'fill');
  const b = stroke('pth_b', 'lyr_char', [[500, 500], [600, 500]], a.endTicks + TICKS_PER_FRAME,
    a.endTicks + 6 * TICKS_PER_FRAME);
  const metrics = liftAndJumpMetrics(timelineOf([a, fill, b], 20));
  assert.equal(metrics.jumps.length, 1);
  assert.equal(metrics.jumps[0].fromPathId, 'pth_a');
  assert.equal(metrics.jumps[0].toPathId, 'pth_b');
  assert.ok(Math.abs(metrics.jumps[0].jumpPx - 300) < 1e-9);
  assert.equal(metrics.jumps[0].liftFrames, 1);
});

test('strokes on a wiped layer never set the pen position or add jumps, and entry heads to the first drawn stroke', () => {
  const wipeTicks = 15 * TICKS_PER_FRAME;
  // Wiped strokes: two stamped at the wipe's end (as the paced fit does), and
  // one with a duration that outlasts the wipe, so suppression alone would not
  // hide it. None of them is drawn by the pen.
  const w1 = stroke('pth_w1', 'lyr_bg', [[100, 100], [400, 100]], wipeTicks, wipeTicks);
  const w2 = stroke('pth_w2', 'lyr_bg', [[1500, 900], [1700, 900]], wipeTicks, wipeTicks);
  const w3 = stroke('pth_w3', 'lyr_bg', [[1000, 80], [1100, 80]], 0, wipeTicks + 2 * TICKS_PER_FRAME);
  const head = stroke('pth_head', 'lyr_char', [[960, 300], [1000, 320]],
    wipeTicks + 7 * TICKS_PER_FRAME, wipeTicks + 12 * TICKS_PER_FRAME);
  /** @type {import('../project/reveal.js').TimelineReveal} */
  const wipe = {
    layerId: 'lyr_bg', mode: 'wipe', direction: 'left-to-right', startTicks: 0, durationTicks: wipeTicks,
  };
  const timeline = timelineOf([w1, w2, w3, head], 40, [wipe]);

  assert.deepEqual(penStrokes(timeline).map((s) => s.pathId), ['pth_head']);

  const entryStart = head.startTicks - PEN_LIFT_TICKS;
  for (let frame = 0; frame < timeline.durationFrames; frame += 1) {
    const ticks = frameToTicks(frame);
    const place = penPlacement(timeline, frame, PEN);
    if (ticks < entryStart) {
      assert.equal(place.visible, false, `frame ${frame} shows the pen before its entry`);
      continue;
    }
    if (ticks >= head.startTicks) break;
    assert.equal(place.visible, true);
    if (!place.visible) continue;
    assert.equal(place.lifted, true);
    const t = (ticks - entryStart) / (head.startTicks - entryStart);
    assert.ok(Math.abs(place.x - (PEN.rest.x + (960 - PEN.rest.x) * t + PEN.liftOffset.x)) < 1e-9, `frame ${frame} x`);
    assert.ok(Math.abs(place.y - (PEN.rest.y + (300 - PEN.rest.y) * t + PEN.liftOffset.y)) < 1e-9, `frame ${frame} y`);
  }

  const metrics = liftAndJumpMetrics(timeline);
  assert.equal(metrics.jumps.length, 0);
  assert.equal(metrics.lifts.length, 0);
  assert.equal(analyzeSceneTimeline(
    /** @type {any} */ ({ id: 'scn_pen_path', layers: [] }),
    timeline,
  ).liftLessJumps, 0);
});

test('after the last drawn stroke the pen is hidden, even when zero-time strokes follow', () => {
  const a = stroke('pth_a', 'lyr_char', [[100, 500], [200, 500]], 0, 5 * TICKS_PER_FRAME);
  const late = stroke('pth_late', 'lyr_char', [[1600, 900], [1700, 900]], 10 * TICKS_PER_FRAME,
    10 * TICKS_PER_FRAME, 'fill');
  const timeline = timelineOf([a, late], 20);
  for (let frame = 5; frame <= timeline.durationFrames; frame += 1) {
    assert.equal(penPlacement(timeline, frame, PEN).visible, false, `frame ${frame} still shows the pen`);
  }
});

test('a fill sweep with duration is not on the pen route', () => {
  const a = stroke('pth_a', 'lyr_char', [[100, 500], [200, 500]], 0, 5 * TICKS_PER_FRAME);
  const fill = stroke(
    'pth_fill', 'lyr_char', [[900, 900], [1400, 900], [1400, 980], [900, 980]],
    a.endTicks, a.endTicks + 8 * TICKS_PER_FRAME, 'fill',
  );
  const b = stroke(
    'pth_b', 'lyr_char', [[500, 500], [600, 500]],
    fill.endTicks, fill.endTicks + 5 * TICKS_PER_FRAME,
  );
  const timeline = timelineOf([a, fill, b], 30);
  assert.deepEqual(penStrokes(timeline).map((s) => s.pathId), ['pth_a', 'pth_b']);
  const frame = ticksToFrame(a.endTicks + 4 * TICKS_PER_FRAME);
  const place = penPlacement(timeline, frame, PEN);
  assert.equal(place.visible, true);
  if (!place.visible) return;
  assert.equal(place.lifted, true);
  assert.ok(Math.abs(place.y - (500 + PEN.liftOffset.y)) < 1e-9, `pen followed the scribble to y=${place.y}`);
});

test('contour strokes stay on the pen path, in order, and a fill does not', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const timeline = resolveTimeline(imported.scene);
  assert.ok(timeline.strokes.every((s) => s.endTicks > s.startTicks));
  assert.ok(timeline.strokes.some((s) => s.pass === 'fill'));
  const contours = timeline.strokes.filter((s) => s.pass !== 'fill');
  const kept = penStrokes(timeline);
  assert.equal(kept.length, contours.length);
  kept.forEach((s, i) => assert.equal(s, contours[i]));
  assert.equal(kept.some((s) => s.pass === 'fill'), false);
});
