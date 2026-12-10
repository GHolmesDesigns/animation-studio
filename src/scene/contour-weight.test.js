// C090: a drawn layer reveals its finished contour at one line weight. A solid
// area is not uncovered by a horizontal fill-sweep scribble. The final frame
// is still the layer PNG. Wipe, fade and pop do not gain a contour pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILL_SWEEP_SPACING_PX } from './fill-sweep.js';
import { contourRevealDiameterPx, measureContourWeightPx } from './contour-weight.js';
import {
  BACKGROUND,
  importPreparedScene,
  loadLayerRasters,
  renderFrameToBitmap,
  resolveTimeline,
} from './index.js';
import { frameToTicks, TICKS_PER_FRAME } from './timeline.js';
import { encodePng } from './testing/png-encode.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONTOUR = [180, 30, 30, 255];
const SOLID = [20, 40, 180, 255];
const W = 80;
const H = 64;
/** Finished contour: 9 px tall, wider than the default 6 px reveal brush. */
const BAR = Object.freeze({ x0: 4, x1: 74, y0: 10, y1: 18 });
/** Pixel-centre of the 9 px bar, so the brush sits on the finished stroke. */
const BAR_Y = 14.5;
const BLOB = Object.freeze({ x0: 8, x1: 60, y0: 28, y1: 52 });

const at = (bitmap, x, y) => {
  const i = (y * bitmap.width + x) * 4;
  return [bitmap.data[i], bitmap.data[i + 1], bitmap.data[i + 2], bitmap.data[i + 3]];
};
const isPaper = (pixel) => pixel[0] === BACKGROUND[0] && pixel[1] === BACKGROUND[1]
  && pixel[2] === BACKGROUND[2];
const sameRgb = (pixel, rgba) => pixel[0] === rgba[0] && pixel[1] === rgba[1] && pixel[2] === rgba[2];

/**
 * Horizontal back-and-forth at the fill-sweep spacing, across the solid only.
 * @returns {Array<[number, number]>}
 */
function fillScribble() {
  /** @type {Array<[number, number]>} */
  const points = [];
  let row = 0;
  for (let y = BLOB.y0; y <= BLOB.y1; y += FILL_SWEEP_SPACING_PX) {
    const left = BLOB.x0 + 0.5;
    const right = BLOB.x1 + 0.5;
    const cy = y + 0.5;
    if (row % 2 === 0) points.push([left, cy], [right, cy]);
    else points.push([right, cy], [left, cy]);
    row += 1;
  }
  return points;
}

/**
 * @param {string} dir
 */
function writeContourFillScene(dir, contourHeight = BAR.y1 - BAR.y0 + 1) {
  const bar = { ...BAR, y1: BAR.y0 + contourHeight - 1 };
  const barY = (bar.y0 + bar.y1 + 1) / 2;
  const pixels = new Uint8Array(W * H * 4);
  const put = (x, y, rgba) => {
    const i = (y * W + x) * 4;
    pixels.set(rgba, i);
  };
  for (let y = bar.y0; y <= bar.y1; y += 1) {
    for (let x = bar.x0; x <= bar.x1; x += 1) put(x, y, CONTOUR);
  }
  for (let y = BLOB.y0; y <= BLOB.y1; y += 1) {
    for (let x = BLOB.x0; x <= BLOB.x1; x += 1) put(x, y, SOLID);
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'layer.png'), encodePng(pixels, W, H));
  writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify({
    schemaVersion: 1,
    sceneId: 'fixture-contour-weight',
    name: 'Contour and solid',
    canvas: { width: W, height: H },
    colorRoles: { 'ink.primary': '#1F2933', 'fill.sweep': '#1F2933' },
    reference: { file: 'layer.png' },
    layers: [{ id: 'lyr_art', name: 'Art', file: 'layer.png' }],
    paths: [
      {
        id: 'pth_contour',
        layerId: 'lyr_art',
        type: 'polyline',
        pass: 'ink',
        colorRole: 'ink.primary',
        points: [[bar.x0, barY], [bar.x1, barY]],
      },
      {
        id: 'pth_fill',
        layerId: 'lyr_art',
        type: 'polyline',
        pass: 'fill',
        colorRole: 'fill.sweep',
        points: fillScribble(),
      },
    ],
    drawOrder: ['pth_contour', 'pth_fill'],
  }, null, 2)}\n`);
}

/**
 * @returns {{ scene: import('./import-prepared-scene.js').Scene, timeline: import('./timeline.js').Timeline, rasters: ReturnType<typeof loadLayerRasters> }}
 */
function openScene(contourHeight) {
  const dir = mkdtempSync(join(tmpdir(), 'contour-weight-'));
  writeContourFillScene(dir, contourHeight);
  const imported = importPreparedScene(dir);
  assert.equal(imported.ok, true);
  if (!imported.ok) throw new Error('fixture scene did not open');
  const timeline = resolveTimeline(imported.scene);
  const rasters = loadLayerRasters(imported.scene);
  return { scene: imported.scene, timeline, rasters };
}

test('a layer brush covers thin, typical, and thick contour locations throughout each reveal', () => {
  for (const height of [5, 9, 17]) {
    const { timeline, rasters } = openScene(height);
    const raster = rasters.get('lyr_art');
    const ink = timeline.strokes.find((stroke) => stroke.pathId === 'pth_contour');
    const fill = timeline.strokes.find((stroke) => stroke.pathId === 'pth_fill');
    assert.ok(raster && ink && fill);
    assert.equal(contourRevealDiameterPx(raster, timeline.strokes), Math.max(6, height));

    for (const progress of [0.2, 0.5, 0.8]) {
      const ticks = Math.floor(ink.startTicks + (ink.endTicks - ink.startTicks) * progress);
      const frame = Math.max(0, Math.ceil(ticks / timeline.ticksPerFrame));
      assert.ok(frame < fill.startTicks / timeline.ticksPerFrame, 'the layer is still incomplete');
      const x = Math.floor(BAR.x0 + (BAR.x1 - BAR.x0) * progress);
      const bitmap = renderFrameToBitmap(timeline, frame, rasters);
      const visibleRows = [];
      for (let y = 0; y < H; y += 1) {
        const pixel = at(bitmap, x, y);
        if (!isPaper(pixel)) visibleRows.push(y);
      }
      assert.ok(visibleRows.length > 0, `height=${height}, progress=${progress}: contour is visible`);
      assert.ok(visibleRows[0] >= BAR.y0 - 1 && visibleRows[0] <= BAR.y0 + 1,
        `height=${height}, progress=${progress}: top edge at ${visibleRows[0]}`);
      const bottom = visibleRows.at(-1);
      assert.ok(bottom >= BAR.y0 + height - 2 && bottom <= BAR.y0 + height,
        `height=${height}, progress=${progress}: bottom edge at ${bottom}`);
      assert.ok(Math.abs(visibleRows.length - height) <= 1,
        `height=${height}, progress=${progress}: measured ${visibleRows.length} pixels`);
    }
  }
});

test('the layer brush is sized to the widest contour, even when it is not first', () => {
  const width = 80;
  const height = 70;
  const data = new Uint8Array(width * height * 4);
  const bands = [
    { y0: 4, rows: 5 },
    { y0: 24, rows: 9 },
    { y0: 44, rows: 17 },
  ];
  for (const band of bands) {
    for (let y = band.y0; y < band.y0 + band.rows; y += 1) {
      for (let x = 4; x < 75; x += 1) data[(y * width + x) * 4 + 3] = 255;
    }
  }
  const raster = {
    id: 'lyr_varied',
    bounds: { x: 0, y: 0, width, height },
    width,
    height,
    data,
    revealBrushDiameterPx: 6,
  };
  const strokes = bands.map((band) => ({
    layerId: 'lyr_varied',
    pass: 'ink',
    points: [[4.5, band.y0 + band.rows / 2], [74.5, band.y0 + band.rows / 2]],
  }));
  strokes.push({ layerId: 'lyr_varied', pass: 'fill', points: [[4, 10], [74, 10]] });
  strokes.push({ layerId: 'lyr_other', pass: 'ink', points: [[4.5, 52], [74.5, 52]] });
  assert.equal(measureContourWeightPx(raster, strokes), 17);
  assert.equal(contourRevealDiameterPx(raster, strokes), 17);
});

test('a mid-draw frame reveals the contour at one width and does not paint the fill-sweep scribble', () => {
  const { timeline, rasters } = openScene();
  const raster = rasters.get('lyr_art');
  assert.ok(raster);
  const weight = measureContourWeightPx(raster, timeline.strokes);
  assert.equal(weight, BAR.y1 - BAR.y0 + 1, 'the layer has one measured contour width');
  assert.equal(contourRevealDiameterPx(raster, timeline.strokes), weight);

  const fill = timeline.strokes.find((s) => s.pathId === 'pth_fill');
  const ink = timeline.strokes.find((s) => s.pathId === 'pth_contour');
  assert.ok(fill && ink);
  const mid = Math.floor((fill.startTicks + fill.endTicks) / 2 / timeline.ticksPerFrame);
  assert.ok(frameToTicks(mid) >= ink.endTicks, 'the contour has finished by the sample');
  assert.ok(mid < timeline.durationFrames, 'the layer is still drawing');
  const frame = renderFrameToBitmap(timeline, mid, rasters);

  const x = 12;
  let covered = 0;
  for (let y = 0; y < H; y += 1) {
    const pixel = at(frame, x, y);
    if (y >= BAR.y0 && y <= BAR.y1) {
      assert.ok(sameRgb(pixel, CONTOUR), `y=${y} expected the finished contour, got ${pixel.join(',')}`);
      covered += 1;
    } else {
      assert.ok(isPaper(pixel), `y=${y} is outside the one contour width`);
    }
  }
  assert.equal(covered, weight);

  for (let y = BLOB.y0; y <= BLOB.y1; y += FILL_SWEEP_SPACING_PX) {
    assert.ok(isPaper(at(frame, 24, y)), `fill-sweep row y=${y} was painted`);
  }
  for (let y = BLOB.y0; y <= BLOB.y1; y += 1) {
    for (let sx = BLOB.x0; sx <= BLOB.x1; sx += 1) {
      assert.ok(isPaper(at(frame, sx, y)), `solid pixel ${sx},${y} was uncovered mid-draw`);
    }
  }
});

test('the same layer\'s final frame matches its PNG', () => {
  const { timeline, rasters } = openScene();
  const raster = rasters.get('lyr_art');
  assert.ok(raster);
  const final = renderFrameToBitmap(timeline, timeline.durationFrames, rasters);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const src = raster.data[(y * W + x) * 4 + 3] === 0
        ? BACKGROUND
        : [raster.data[(y * W + x) * 4], raster.data[(y * W + x) * 4 + 1], raster.data[(y * W + x) * 4 + 2], 255];
      assert.deepEqual(at(final, x, y), src, `final pixel ${x},${y}`);
    }
  }
});

test('wipe, fade and pop reveal as they do today, with no contour pass added', () => {
  const { scene, timeline, rasters } = openScene();
  assert.deepEqual(scene.paths.map((p) => p.id), ['pth_contour', 'pth_fill']);
  const ink = timeline.strokes.find((s) => s.pathId === 'pth_contour');
  assert.ok(ink);
  const ticks = ink.endTicks + 5 * TICKS_PER_FRAME;
  const frame = ticks / TICKS_PER_FRAME;
  assert.ok(frame < timeline.durationFrames);
  const drawn = renderFrameToBitmap(timeline, frame, rasters);
  assert.ok(sameRgb(at(drawn, 70, 14), CONTOUR), 'the finished contour is revealed on the right');
  assert.ok(isPaper(at(drawn, 20, 40)), 'the solid is still paper while the layer draws');

  const wipe = {
    ...timeline,
    reveals: [{
      layerId: 'lyr_art',
      mode: /** @type {const} */ ('wipe'),
      direction: /** @type {const} */ ('left-to-right'),
      startTicks: ink.endTicks,
      durationTicks: 10 * TICKS_PER_FRAME,
    }],
  };
  const wiped = renderFrameToBitmap(wipe, frame, rasters);
  const front = Math.floor((W * (ticks - ink.endTicks)) / (10 * TICKS_PER_FRAME));
  assert.ok(20 < front && 70 >= front);
  assert.deepEqual(at(wiped, 20, 40), [SOLID[0], SOLID[1], SOLID[2], 255], 'wipe uncovers the solid without a contour pass');
  assert.ok(isPaper(at(wiped, 70, 14)), 'wipe has not reached the right-hand contour');

  const fade = {
    ...timeline,
    reveals: [{
      layerId: 'lyr_art',
      mode: /** @type {const} */ ('fade'),
      direction: null,
      startTicks: ink.endTicks,
      durationTicks: 10 * TICKS_PER_FRAME,
    }],
  };
  const faded = renderFrameToBitmap(fade, frame, rasters);
  const coverage = (ticks - ink.endTicks) / (10 * TICKS_PER_FRAME);
  const blend = (channel) => Math.round(channel * coverage + BACKGROUND[0] * (1 - coverage));
  assert.deepEqual(at(faded, 20, 40), [blend(SOLID[0]), blend(SOLID[1]), blend(SOLID[2]), 255]);
  assert.deepEqual(at(faded, 70, 14), [blend(CONTOUR[0]), blend(CONTOUR[1]), blend(CONTOUR[2]), 255]);

  const before = ink.endTicks / TICKS_PER_FRAME - 1;
  const pop = {
    ...timeline,
    reveals: [{
      layerId: 'lyr_art',
      mode: /** @type {const} */ ('pop'),
      direction: null,
      startTicks: ink.endTicks,
      durationTicks: 5 * TICKS_PER_FRAME,
    }],
  };
  const poppedEarly = renderFrameToBitmap(pop, before, rasters);
  assert.ok(isPaper(at(poppedEarly, 12, 14)), 'pop does not draw the contour early');
  assert.ok(isPaper(at(poppedEarly, 20, 40)));
  const popped = renderFrameToBitmap(pop, ink.endTicks / TICKS_PER_FRAME, rasters);
  assert.deepEqual(at(popped, 12, 14).slice(0, 3), CONTOUR.slice(0, 3));
  assert.deepEqual(at(popped, 20, 40).slice(0, 3), SOLID.slice(0, 3));
  assert.deepEqual(scene.paths.map((p) => p.id), ['pth_contour', 'pth_fill']);
});

test('a contour-only proposal fixture keeps its bytes, and decision 0020 is unchanged', () => {
  const torso = readFileSync(join(
    ROOT, 'fixtures', 'numbered-layers', 'plans', 'lyr_001_02-torso', 'handoff.json',
  ));
  assert.equal(torso.includes('"pass": "fill"'), false);
  assert.equal(
    createHash('sha256').update(torso).digest('hex'),
    '64586d061375d504a7e3f70223cb6b83cf0f4b49afcfcb1815a6ea87f5423391',
  );
  const decision = readFileSync(join(ROOT, 'docs', 'decisions', '0020-brush-mask-reveal.md'));
  assert.equal(
    createHash('sha256').update(decision).digest('hex'),
    '6c88f6cbe5d9203ca934490473b725de81f8cec3c209f8216f04a9a86c5ca2f0',
  );
});
