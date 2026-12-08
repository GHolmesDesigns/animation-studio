import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHandMask } from './skin.js';
import {
  frameObjectShares, objectHandMask, summarizeObjectCurves,
} from './object-starts.js';
import { OBJECT_HAND_MARGIN_PX, OBJECT_MIN_MEASURED_PIXELS } from './targets.js';

// Analysis-size frames (480 x 270). A hand is at least 1% of the frame.
const W = 480;
const H = 270;
const MARK = { x0: 100, y0: 100, size: 12 };
const PALE = [224, 208, 128]; // pale yellow; the skin range accepts it
const DEEP = [240, 200, 0]; // saturated yellow; the skin range rejects it
const HAND = [226, 200, 120];
const OLIVE = [200, 200, 100]; // close to the hand colour but not skin (red not above green)

function paper() {
  return new Uint8Array(W * H * 3).fill(255);
}
function put(rgb, x, y, c) {
  const p = (y * W + x) * 3;
  rgb[p] = c[0]; rgb[p + 1] = c[1]; rgb[p + 2] = c[2];
}
/** Soft-edged mark: a deep core inside a 3px pale ring. Columns < `cols` drawn. */
function markFrame(cols, core, ring = PALE) {
  const rgb = paper();
  for (let dx = 0; dx < cols; dx += 1) {
    for (let dy = 0; dy < MARK.size; dy += 1) {
      const edge = dx < 3 || dy < 3 || dx >= MARK.size - 3 || dy >= MARK.size - 3;
      put(rgb, MARK.x0 + dx, MARK.y0 + dy, edge ? ring : core);
    }
  }
  return rgb;
}
function paintHand(rgb) {
  for (let y = 90; y < 141; y += 1) for (let x = 90; x < 141; x += 1) put(rgb, x, y, HAND);
}
function markSet() {
  const pixels = [];
  for (let dy = 0; dy < MARK.size; dy += 1) {
    for (let dx = 0; dx < MARK.size; dx += 1) pixels.push((MARK.y0 + dy) * W + MARK.x0 + dx);
  }
  return [{ layerId: 'mark', name: 'mark', pixels, measuredPixelCount: pixels.length }];
}
function startFrame(frames, ref, maskFor) {
  const sets = markSet();
  const curve = frames.map((f) => frameObjectShares(f, ref, W, H, sets, maskFor(f))[0]);
  return summarizeObjectCurves(sets, [curve], 0, { minPixels: 100 })[0];
}

test('a small yellow drawing with soft edges and no hand gets a video start', () => {
  assert.ok(OBJECT_MIN_MEASURED_PIXELS <= 144);
  const ref = markFrame(MARK.size, DEEP);
  // Blank to frame 19, drawn left to right over frames 20-31, then held.
  const frames = [];
  for (let f = 0; f < 60; f += 1) frames.push(markFrame(Math.max(0, Math.min(12, f - 19)), DEEP));
  const row = startFrame(frames, ref, (f) => objectHandMask(f, W, H));
  assert.equal(row.tooSmall, false);
  assert.notEqual(row.startFrame, null, 'pale edge pixels must not hide the whole mark');
  assert.ok(Math.abs(row.startFrame - 20) <= 2, `start ${row.startFrame}`);
});

test('a hand-sized area over a drawing gets the same start as before and hides its own pixels', () => {
  const ref = markFrame(MARK.size, OLIVE, OLIVE);
  // Hand covers the mark in frames 0-39; mark is drawn from frame 45.
  const frames = [];
  for (let f = 0; f < 80; f += 1) {
    const rgb = markFrame(Math.max(0, Math.min(12, f - 44)), OLIVE, OLIVE);
    if (f < 40) paintHand(rgb);
    frames.push(rgb);
  }
  const fixed = startFrame(frames, ref, (f) => objectHandMask(f, W, H));
  const today = startFrame(frames, ref, (f) => buildHandMask(f, W, H, OBJECT_HAND_MARGIN_PX));
  const unmasked = startFrame(frames, ref, () => new Uint8Array(W * H));
  assert.deepEqual(fixed, today);
  assert.ok(Math.abs(fixed.startFrame - 45) <= 2, `start ${fixed.startFrame}`);
  assert.ok(unmasked.startFrame < 40, 'without masking the hand would fake an early start');
  for (const f of [frames[10], frames[39]]) {
    assert.deepEqual(objectHandMask(f, W, H), buildHandMask(f, W, H, OBJECT_HAND_MARGIN_PX));
  }
});
