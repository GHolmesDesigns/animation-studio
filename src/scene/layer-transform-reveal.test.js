// C165: a flipped layer stays flipped when it is also scaled or rotated, and a
// flipped, scaled or rotated layer is revealed at its own line weight.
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
import { drawnLength, frameToTicks } from './timeline.js';
import { encodePng } from './testing/png-encode.js';

/** The canvas and the layer share a centre, so mirroring one mirrors the other. */
const SIZE = 128;
const LAYER = { x: 32, y: 32, width: 64, height: 64 };
const INK = [20, 20, 20, 255];

/**
 * An "L" of 9 px lines in the top left of the layer, in layer pixels, so that
 * neither mirror of its path crosses any art.
 */
const BAR = { x0: 4, x1: 28, y0: 4, y1: 12 };
const LEG = { x0: 4, x1: 12, y0: 13, y1: 28 };
/** A "+" with no path, so it appears as the pen passes (decision 0096). */
const PLUS = [{ x0: 34, x1: 42, y0: 37, y1: 39 }, { x0: 37, x1: 39, y0: 34, y1: 42 }];
/** Along the middle of the bar, right to left, then down the middle of the leg. */
const PATH = [[28, 8.5], [8.5, 8.5], [8.5, 28]];
const PATH_LENGTH = 39;

const scaledBy = (scale, rotationDeg = 0, flips = {}) => ({
  ...flips,
  scaleX: scale,
  scaleY: scale,
  rotationDeg,
  matrix: computeTransformMatrix(scale, scale, rotationDeg),
});

/**
 * The fixture scene with `transform` on its layer.
 * @param {object} [transform]
 */
function openScene(transform) {
  const pixels = new Uint8Array(LAYER.width * LAYER.height * 4);
  for (const box of [BAR, LEG, ...PLUS]) {
    for (let y = box.y0; y <= box.y1; y += 1) {
      for (let x = box.x0; x <= box.x1; x += 1) pixels.set(INK, (y * LAYER.width + x) * 4);
    }
  }
  const dir = mkdtempSync(join(tmpdir(), 'layer-transform-reveal-'));
  writeFileSync(join(dir, 'layer.png'), encodePng(pixels, LAYER.width, LAYER.height));
  writeFileSync(join(dir, 'reference.png'), encodePng(new Uint8Array(SIZE * SIZE * 4).fill(255), SIZE, SIZE));
  writeFileSync(join(dir, 'handoff.json'), JSON.stringify({
    schemaVersion: 1,
    sceneId: 'fixture-layer-transform-reveal',
    name: 'Transformed layer reveal',
    canvas: { width: SIZE, height: SIZE },
    colorRoles: { 'ink.primary': '#141414' },
    reference: { file: 'reference.png' },
    layers: [{ id: 'lyr_art', name: 'Art', file: 'layer.png', bounds: LAYER }],
    paths: [{
      id: 'pth_l', layerId: 'lyr_art', type: 'polyline', pass: 'ink', colorRole: 'ink.primary',
      points: PATH.map(([x, y]) => [LAYER.x + x, LAYER.y + y]),
    }],
    drawOrder: ['pth_l'],
  }));
  const imported = importPreparedScene(dir);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  if (!imported.ok) throw new Error('fixture scene did not open');
  const scene = transform === undefined
    ? imported.scene
    : { ...imported.scene, layers: imported.scene.layers.map((layer) => ({ ...layer, transform })) };
  const timeline = resolveTimeline(scene);
  const rasters = loadLayerRasters(scene);
  return {
    timeline,
    rasters,
    /** @param {number} n @param {ReadonlyArray<object>} [reveals] */
    frame: (n, reveals) => renderFrameToBitmap(reveals ? { ...timeline, reveals } : timeline, n, rasters),
  };
}

/** A copy of `bitmap` with each pixel taken from `source(x, y)`. */
function remap(bitmap, source) {
  const data = new Uint8Array(bitmap.data.length);
  for (let y = 0; y < bitmap.height; y += 1) {
    for (let x = 0; x < bitmap.width; x += 1) {
      const [sx, sy] = source(x, y);
      const si = (sy * bitmap.width + sx) * 4;
      data.set(bitmap.data.subarray(si, si + 4), (y * bitmap.width + x) * 4);
    }
  }
  return { ...bitmap, data };
}

const MIRRORS = {
  'left to right': [{ flipX: true }, (x, y) => [SIZE - 1 - x, y]],
  'top to bottom': [{ flipY: true }, (x, y) => [x, SIZE - 1 - y]],
  'both ways': [{ flipX: true, flipY: true }, (x, y) => [SIZE - 1 - x, SIZE - 1 - y]],
};

/**
 * Pixels that differ, so a failure reports a count and not two whole frames. One
 * grey level is allowed: at three quarters some samples are exact halves, which
 * the mirrored arithmetic can round the other way.
 */
function differing(actual, expected) {
  let count = 0;
  for (let i = 0; i < actual.data.length; i += 4) {
    if ([0, 1, 2].some((channel) => Math.abs(actual.data[i + channel] - expected.data[i + channel]) > 1)) count += 1;
  }
  return count;
}

test('a flipped layer stays flipped when it is also scaled, on every frame', () => {
  const scaled = openScene(scaledBy(0.75));
  for (const [name, [flips, mirrored]] of Object.entries(MIRRORS)) {
    const both = openScene(scaledBy(0.75, 0, flips));
    assert.equal(both.timeline.durationFrames, scaled.timeline.durationFrames);
    const wrong = [];
    for (let n = 0; n <= scaled.timeline.durationFrames; n += 1) {
      const count = differing(both.frame(n), remap(scaled.frame(n), mirrored));
      if (count > 0) wrong.push(`frame ${n}: ${count}`);
    }
    assert.deepEqual(wrong, [], `flipped ${name}, pixels that are not the mirror of the scaled layer`);
  }
});

test('a flipped layer stays flipped when it is also rotated', () => {
  const flipped = openScene({ flipX: true });
  const turned = openScene(scaledBy(1, 90, { flipX: true }));
  // A quarter turn takes (dx, dy) about the centre to (-dy, dx).
  const expected = remap(flipped.frame(flipped.timeline.durationFrames), (x, y) => [y, SIZE - 1 - x]);
  assert.equal(differing(turned.frame(turned.timeline.durationFrames), expected), 0);
});

test('a wipe and a fade keep the flip on a scaled layer', () => {
  const scaled = openScene(scaledBy(0.75));
  const flipped = openScene(scaledBy(0.75, 0, { flipX: true }));
  const [, mirrored] = MIRRORS['left to right'];
  // A top-down wipe cuts across the mirror line, so it mirrors with the art.
  for (const [mode, direction] of [['wipe', 'top-down'], ['fade', null]]) {
    const reveals = [{ layerId: 'lyr_art', mode, direction, startTicks: 0, durationTicks: 200 }];
    const count = differing(flipped.frame(5, reveals), remap(scaled.frame(5, reveals), mirrored));
    assert.equal(count, 0, `${mode}: ${count} pixels are not the mirror of the scaled layer`);
  }
});

test('a flipped, scaled or rotated layer keeps its own line weight', () => {
  const plain = openScene();
  assert.equal(contourRevealDiameterPx(plain.rasters.get('lyr_art'), plain.timeline.strokes), 9);
  const transforms = {
    'flipped left to right': { flipX: true },
    'flipped top to bottom': { flipY: true },
    'scaled to three quarters': scaledBy(0.75),
    'scaled to twice the size': scaledBy(2),
    'rotated 30 degrees': scaledBy(1, 30),
    'flipped, scaled and rotated': scaledBy(1.5, -45, { flipX: true }),
  };
  const widths = Object.fromEntries(Object.entries(transforms).map(([name, transform]) => {
    const { rasters, timeline } = openScene(transform);
    return [name, contourRevealDiameterPx(rasters.get('lyr_art'), timeline.strokes)];
  }));
  assert.deepEqual(widths, Object.fromEntries(Object.keys(transforms).map((name) => [name, 9])));
});

test('the ink leads the pen across the whole line on a flipped, scaled or rotated layer', () => {
  // Where the bar's top row lands on the canvas, for a layer pixel column.
  const cases = {
    'no transform': [undefined, (column) => [LAYER.x + column, LAYER.y + BAR.y0]],
    flipped: [{ flipX: true }, (column) => [SIZE - 1 - LAYER.x - column, LAYER.y + BAR.y0]],
    'scaled to twice the size': [scaledBy(2), (column) => [2 * column + 1, 9]],
    'rotated a quarter turn': [scaledBy(1, 90), (column) => [SIZE - 1 - LAYER.y - BAR.y0, LAYER.x + column]],
  };
  const paper = [];
  for (const [name, [transform, onCanvas]] of Object.entries(cases)) {
    const { timeline, frame } = openScene(transform);
    const [stroke] = timeline.strokes;
    const n = Math.round(timeline.durationFrames / 4);
    // The pen is on the bar, moving toward column 0, this far along the layer.
    const along = PATH[0][0] - (drawnLength(stroke, frameToTicks(n)) / stroke.lengthPx) * PATH_LENGTH;
    const [x, y] = onCanvas(Math.floor(along) - 1);
    if (frame(n).data[(y * SIZE + x) * 4] === BACKGROUND[0]) paper.push(name);
  }
  assert.deepEqual(paper, [], 'the top of the line is still paper just ahead of the pen');
});
