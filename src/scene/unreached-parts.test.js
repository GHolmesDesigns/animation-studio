// C163: art the reveal brush never reaches (a mark with no path, a line that
// runs past its path) appears while its layer is drawing, as the pen passes it,
// instead of all at once when the layer completes. A solid thicker than the
// brush still finishes with the layer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { contourRevealDiameterPx } from './contour-weight.js';
import {
  BACKGROUND,
  importPreparedScene,
  loadLayerRasters,
  renderFrameToBitmap,
  resolveTimeline,
} from './index.js';
import { computeTransformMatrix } from './layer-transform.js';
import { TICKS_PER_FRAME } from './timeline.js';
import { encodePng } from './testing/png-encode.js';

const W = 160;
const H = 64;
const INK = [20, 20, 20, 255];

/** A 9 px line drawn from x=4 to x=70, whose path stops at x=44. */
const OVERRUN_LINE = { x0: 4, x1: 70, y0: 10, y1: 18 };
/** The part of that line beyond the round end of the brush. */
const OVERRUN = { x0: 50, x1: 70, y0: 10, y1: 18 };
/** A "+" with no path of its own, between the two drawn lines. */
const PLUS = [{ x0: 84, x1: 96, y0: 12, y1: 16 }, { x0: 88, x1: 92, y0: 8, y1: 20 }];
/** The second drawn line. */
const SECOND_LINE = { x0: 110, x1: 150, y0: 10, y1: 18 };
/** A solid, much thicker than the 9 px brush, with no path. */
const SOLID = { x0: 20, x1: 43, y0: 32, y1: 55 };
const ART = [OVERRUN_LINE, ...PLUS, SECOND_LINE, SOLID];
const LINES = [[[4, 14.5], [44, 14.5]], [[110, 14.5], [150, 14.5]]];

/** Two long lines, and between them a mark that neither brush reaches. */
const TOP_LINE = { x0: 4, x1: 150, y0: 4, y1: 12 };
const BOTTOM_LINE = { x0: 4, x1: 150, y0: 40, y1: 48 };
/** Nearer the top line, but near the bottom one too. */
const MARK = { x0: 70, x1: 74, y0: 20, y1: 30 };

const isPaper = (bitmap, x, y) => {
  const i = (y * bitmap.width + x) * 4;
  return bitmap.data[i] === BACKGROUND[0] && bitmap.data[i + 1] === BACKGROUND[1]
    && bitmap.data[i + 2] === BACKGROUND[2];
};

/** Every pixel inside the boxes, once. */
function pixelsIn(boxes) {
  const seen = new Set();
  for (const box of boxes) {
    for (let y = box.y0; y <= box.y1; y += 1) {
      for (let x = box.x0; x <= box.x1; x += 1) seen.add(`${x},${y}`);
    }
  }
  return [...seen].map((key) => key.split(',').map(Number));
}

const paperPixels = (bitmap, boxes) => pixelsIn(boxes).filter(([x, y]) => isPaper(bitmap, x, y));
const names = (pixels) => pixels.map(([x, y]) => `${x},${y}`);

/**
 * Art made of boxes of ink, and one path for each of two lines, drawn in order.
 * @param {{ transform?: object, art?: typeof ART, lines?: number[][][] }} [options]
 */
function openScene({ transform, art = ART, lines = LINES } = {}) {
  const pixels = new Uint8Array(W * H * 4);
  for (const [x, y] of pixelsIn(art)) {
    pixels.set(INK, (y * W + x) * 4);
  }
  const dir = mkdtempSync(join(tmpdir(), 'unreached-parts-'));
  writeFileSync(join(dir, 'layer.png'), encodePng(pixels, W, H));
  writeFileSync(join(dir, 'handoff.json'), JSON.stringify({
    schemaVersion: 1,
    sceneId: 'fixture-unreached-parts',
    name: 'Unreached parts',
    canvas: { width: W, height: H },
    colorRoles: { 'ink.primary': '#141414' },
    reference: { file: 'layer.png' },
    layers: [{ id: 'lyr_art', name: 'Art', file: 'layer.png' }],
    paths: ['pth_first', 'pth_second'].map((id, i) => ({
      id, layerId: 'lyr_art', type: 'polyline', pass: 'ink', colorRole: 'ink.primary', points: lines[i],
    })),
    drawOrder: ['pth_first', 'pth_second'],
  }));
  const imported = importPreparedScene(dir);
  assert.equal(imported.ok, true);
  if (!imported.ok) throw new Error('fixture scene did not open');
  const scene = transform === undefined
    ? imported.scene
    : { ...imported.scene, layers: imported.scene.layers.map((layer) => ({ ...layer, transform })) };
  const timeline = resolveTimeline(scene);
  const rasters = loadLayerRasters(scene);
  const [first, second] = timeline.strokes;
  return {
    timeline,
    rasters,
    first,
    second,
    /** The last frame on which the layer is still drawing. */
    lastDrawing: timeline.durationFrames - 1,
    frame: (n) => renderFrameToBitmap(timeline, n, rasters),
  };
}

test('a mark with no path and a line that runs past its path are drawn before the layer completes', () => {
  const { timeline, rasters, frame, lastDrawing } = openScene();
  assert.equal(contourRevealDiameterPx(rasters.get('lyr_art'), timeline.strokes), 9);

  const unrevealed = paperPixels(frame(lastDrawing), [OVERRUN, ...PLUS]);
  assert.deepEqual(
    names(unrevealed),
    [],
    `${unrevealed.length} pixels are still paper on frame ${lastDrawing}, the last before the layer completes`,
  );
});

test('a part appears as the pen reaches it, not before', () => {
  const { frame, first, second } = openScene();
  const firstStart = first.startTicks / TICKS_PER_FRAME;
  const firstEnd = first.endTicks / TICKS_PER_FRAME;
  const secondStart = second.startTicks / TICKS_PER_FRAME;
  const all = (box) => pixelsIn([box]).length;

  const early = frame(Math.floor((firstStart + firstEnd) / 2));
  assert.equal(paperPixels(early, [OVERRUN]).length, all(OVERRUN), 'the pen has not reached the end of the line');

  const lineEnd = frame(firstEnd);
  assert.deepEqual(names(paperPixels(lineEnd, [OVERRUN])), [], 'the pen is at the end of the line');
  assert.equal(paperPixels(lineEnd, PLUS).length, pixelsIn(PLUS).length, 'the "+" is nearer the second line');

  const beforeSecond = frame(secondStart - 1);
  assert.equal(paperPixels(beforeSecond, PLUS).length, pixelsIn(PLUS).length, 'the pen has not reached the "+"');

  const atSecond = frame(secondStart + 1);
  assert.deepEqual(names(paperPixels(atSecond, PLUS)), [], 'the pen has passed the "+"');
});

test('a mark near an early line and a later one waits, so nothing shows ahead of the pen', () => {
  const { frame, first, lastDrawing } = openScene({
    art: [TOP_LINE, BOTTOM_LINE, MARK],
    lines: [[[4, 8.5], [150, 8.5]], [[4, 44.5], [150, 44.5]]],
  });

  const early = paperPixels(frame(first.endTicks / TICKS_PER_FRAME), [MARK]);
  assert.equal(early.length, pixelsIn([MARK]).length, `${pixelsIn([MARK]).length - early.length} pixels of the mark show while the pen is still on the top line`);
  assert.deepEqual(names(paperPixels(frame(lastDrawing), [MARK])), []);
});

test('a solid thicker than the brush still finishes with the layer', () => {
  const { frame, lastDrawing, timeline } = openScene();
  assert.equal(paperPixels(frame(lastDrawing), [SOLID]).length, pixelsIn([SOLID]).length);
  assert.deepEqual(names(paperPixels(frame(timeline.durationFrames), [SOLID])), []);
});

test('the completed frame is the layer PNG, whatever was drawn or seeked before it', () => {
  const { timeline, rasters, frame } = openScene();
  const { data } = rasters.get('lyr_art');
  const wanted = new Uint8Array(W * H * 4).fill(255);
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] === 255) wanted.set(data.subarray(i, i + 4), i);
  assert.deepEqual(frame(timeline.durationFrames).data, wanted);

  const fresh = openScene().frame(18);
  frame(timeline.durationFrames - 1);
  assert.deepEqual(frame(18).data, fresh.data, 'a frame does not depend on the frames rendered before it');
});

test('a flipped or scaled layer draws its unreached parts too', () => {
  const flipped = openScene({ transform: { flipX: true } });
  const mirror = (box) => ({ ...box, x0: W - 1 - box.x1, x1: W - 1 - box.x0 });
  assert.deepEqual(
    names(paperPixels(flipped.frame(flipped.lastDrawing), [OVERRUN, ...PLUS].map(mirror))),
    [],
    'flipped left to right',
  );

  const scaled = openScene({
    transform: { scaleX: 0.75, scaleY: 0.75, matrix: computeTransformMatrix(0.75, 0.75, 0) },
  });
  const finished = scaled.frame(scaled.timeline.durationFrames);
  const drawing = scaled.frame(scaled.lastDrawing);
  // Everything left of the second line, above the solid, in the shrunk picture.
  // Only full ink: resampling leaves a half-strength rim on the outline.
  const missing = [];
  for (let y = 8; y < 28; y += 1) {
    for (let x = 20; x < 100; x += 1) {
      const full = finished.data[(y * W + x) * 4] === INK[0];
      if (full && isPaper(drawing, x, y)) missing.push(`${x},${y}`);
    }
  }
  assert.deepEqual(missing, [], 'scaled to three quarters');
});
