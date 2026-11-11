import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DECODED_FRAME_MAX_CHANNEL_DELTA, DECODED_FRAME_MAX_MEAN_ABS_ERROR,
} from '../project/export-compose.js';
import { decodePng } from './png-decode.js';
import { loadLayerRasters } from './layer-rasters.js';
import {
  createTarget, importPreparedScene, renderFrameToBitmap, resolveTimeline,
} from './index.js';
import { blitLayerRaster } from './layer-rasters.js';
import { reorderObjectPaths } from './stroke-edit.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');

const sha = (bitmap) => createHash('sha256').update(bitmap.data).digest('hex');

/**
 * Same tolerance family as export decode checks (decision 0011 / 0015).
 * @param {{ width: number, height: number, data: Uint8Array }} a
 * @param {{ width: number, height: number, data: Uint8Array }} b
 */
function withinTolerance(a, b) {
  assert.equal(a.width, b.width);
  assert.equal(a.height, b.height);
  let sum = 0;
  let max = 0;
  const pixels = b.width * b.height;
  for (let i = 0; i < pixels; i += 1) {
    for (let c = 0; c < 3; c += 1) {
      const delta = Math.abs(a.data[i * 4 + c] - b.data[i * 4 + c]);
      sum += delta;
      if (delta > max) max = delta;
    }
  }
  const meanAbsError = sum / (pixels * 3);
  return {
    ok: meanAbsError <= DECODED_FRAME_MAX_MEAN_ABS_ERROR && max <= DECODED_FRAME_MAX_CHANNEL_DELTA,
    meanAbsError,
    maxChannelDelta: max,
  };
}

/** Approved stills sit on transparent black; preview/export sit on white paper. */
function referenceOnWhite(file) {
  const png = decodePng(readFileSync(file));
  assert.equal(png.channels, 4);
  const target = createTarget(png.width, png.height);
  for (let i = 0; i < target.data.length; i += 4) target.data.set([255, 255, 255, 255], i);
  blitLayerRaster(target, {
    id: 'reference',
    stackIndex: 0,
    bounds: { x: 0, y: 0, width: png.width, height: png.height },
    width: png.width,
    height: png.height,
    data: png.data,
  });
  return target;
}

test('final frame with layer rasters matches the approved reference within visual tolerance', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const timeline = resolveTimeline(scene);
  const rasters = loadLayerRasters(scene);
  const final = renderFrameToBitmap(timeline, timeline.durationFrames, rasters);
  const reference = referenceOnWhite(join(FIXTURE, 'reference.png'));
  const cmp = withinTolerance(reference, final);
  assert.equal(
    cmp.ok,
    true,
    `final vs reference: mean=${cmp.meanAbsError} max=${cmp.maxChannelDelta}`,
  );
});

test('mid-draw keeps incomplete strokes as strokes; completed objects show layer content', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const timeline = resolveTimeline(scene);
  const rasters = loadLayerRasters(scene);

  // First stroke is the desk edge; after it ends the desk layer is complete.
  const desk = timeline.strokes.find((s) => s.layerId === 'lyr_desk');
  assert.ok(desk);
  const afterDesk = desk.endTicks / timeline.ticksPerFrame;
  const midDesk = Math.max(1, Math.floor((desk.startTicks + desk.endTicks) / 2 / timeline.ticksPerFrame));

  const during = renderFrameToBitmap(timeline, midDesk, rasters);
  const strokeOnlyDuring = renderFrameToBitmap(timeline, midDesk, null);
  assert.equal(sha(during), sha(strokeOnlyDuring), 'incomplete desk still draws as strokes');

  const after = renderFrameToBitmap(timeline, afterDesk, rasters);
  const strokeOnlyAfter = renderFrameToBitmap(timeline, afterDesk, null);
  assert.notEqual(sha(after), sha(strokeOnlyAfter), 'completed desk reveals its layer raster');

  // Desk paper fill from the raster is present; stroke-only would only have the edge ink.
  const paper = (bitmap) => {
    const i = (150 * bitmap.width + 160) * 4;
    return [bitmap.data[i], bitmap.data[i + 1], bitmap.data[i + 2]];
  };
  assert.deepEqual(paper(after), [0xf5, 0xf0, 0xe6]);
  assert.deepEqual(paper(strokeOnlyAfter), [255, 255, 255]);
});

test('draw-order revise does not change the final-frame hash when stacking is unchanged', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const rasters = loadLayerRasters(scene);
  const baseline = resolveTimeline(scene);
  const baselineFinal = sha(renderFrameToBitmap(baseline, baseline.durationFrames, rasters));

  const cards = scene.paths.filter((p) => p.layerId === 'lyr_cards').map((p) => p.id);
  const laptop = scene.paths.filter((p) => p.layerId === 'lyr_laptop').map((p) => p.id);
  // Move cards before laptop in draw order without touching stack indexes.
  let revised = scene;
  const withoutCards = revised.drawOrder.filter((id) => !cards.includes(id));
  const laptopAt = withoutCards.indexOf(laptop[0]);
  const newOrder = [
    ...withoutCards.slice(0, laptopAt),
    ...cards,
    ...withoutCards.slice(laptopAt),
  ];
  // Rebuild draw indexes through reorder helpers for the cards object alone
  // (inter-object order is already set via a fresh timeline from a mutated scene).
  const mutated = {
    ...revised,
    drawOrder: newOrder,
    paths: revised.paths.map((p) => ({
      ...p,
      drawIndex: newOrder.indexOf(p.id),
      points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
    })),
  };
  const reordered = resolveTimeline(mutated);
  assert.notDeepEqual(
    reordered.strokes.map((s) => s.pathId),
    baseline.strokes.map((s) => s.pathId),
  );
  const revisedFinal = sha(renderFrameToBitmap(reordered, reordered.durationFrames, rasters));
  assert.equal(revisedFinal, baselineFinal, 'final stacking/appearance stays the same');

  // Mid-draw still differs while one cut is on cards and the other is still on the laptop.
  const baselineLaptop = baseline.strokes.find((s) => s.pathId === laptop[0]);
  const revisedCards = reordered.strokes.find((s) => s.pathId === cards[0]);
  assert.ok(baselineLaptop && revisedCards);
  const mid = Math.floor(
    (Math.min(baselineLaptop.endTicks, revisedCards.endTicks) + Math.max(baselineLaptop.startTicks, revisedCards.startTicks))
      / 2
      / baseline.ticksPerFrame,
  );
  assert.ok(mid > 0 && mid < baseline.durationFrames);
  assert.notEqual(
    sha(renderFrameToBitmap(reordered, mid, rasters)),
    sha(renderFrameToBitmap(baseline, mid, rasters)),
  );
});

test('without layer rasters, stroke-only mechanics captures stay byte-identical', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const timeline = resolveTimeline(scene);
  const withNull = renderFrameToBitmap(timeline, timeline.durationFrames, null);
  const omitted = renderFrameToBitmap(timeline, timeline.durationFrames);
  assert.equal(sha(withNull), sha(omitted));
});

test('reordering paths inside one object keeps final reveal identical', () => {
  const dir = mkdtempSync(join(tmpdir(), 'reveal-reorder-'));
  try {
    cpSync(FIXTURE, dir, { recursive: true });
    const { scene } = importPreparedScene(dir);
    const rasters = loadLayerRasters(scene);
    const before = resolveTimeline(scene);
    const beforeSha = sha(renderFrameToBitmap(before, before.durationFrames, rasters));

    const cardsOrder = scene.drawOrder.filter((id) => scene.paths.find((p) => p.id === id)?.layerId === 'lyr_cards');
    const reversed = [...cardsOrder].reverse();
    const result = reorderObjectPaths(scene, 'lyr_cards', reversed);
    assert.equal(result.ok, true);
    const after = resolveTimeline(result.scene);
    assert.equal(sha(renderFrameToBitmap(after, after.durationFrames, rasters)), beforeSha);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
