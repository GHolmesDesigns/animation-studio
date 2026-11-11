import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DECODED_FRAME_MAX_CHANNEL_DELTA, DECODED_FRAME_MAX_MEAN_ABS_ERROR,
} from '../project/export-compose.js';
import { decodePng } from './png-decode.js';
import { loadLayerRasters } from './layer-rasters.js';
import {
  BACKGROUND, DEFAULT_REVEAL_BRUSH_DIAMETER_PX, createTarget, importPreparedScene,
  layerNotDrawnShare, renderFrameToBitmap, resolveTimeline,
} from './index.js';
import { blitLayerRaster } from './layer-rasters.js';
import { reorderObjectPaths } from './stroke-edit.js';
import { encodePng } from './testing/png-encode.js';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const CAPTURES = join(ROOT, 'fixtures', 'prepared-scene-captures');

const sha = (bitmap) => createHash('sha256').update(bitmap.data).digest('hex');

const at = (bitmap, x, y) => {
  const i = (y * bitmap.width + x) * 4;
  return [bitmap.data[i], bitmap.data[i + 1], bitmap.data[i + 2], bitmap.data[i + 3]];
};

const isPaper = (pixel) => pixel[0] === BACKGROUND[0] && pixel[1] === BACKGROUND[1]
  && pixel[2] === BACKGROUND[2];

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
    revealBrushDiameterPx: DEFAULT_REVEAL_BRUSH_DIAMETER_PX,
  });
  return target;
}

/**
 * Synthetic two-layer handoff: a horizontal lower ink bar and an opaque upper
 * square that covers part of it. Used for brush-reveal and occlusion ACs.
 * @param {string} dir
 */
function writeTwoLayerFixture(dir) {
  const W = 64;
  const H = 48;
  const lower = new Uint8Array(W * H * 4);
  const upper = new Uint8Array(W * H * 4);
  // Lower: solid red horizontal bar (y=20..24, x=4..59)
  for (let y = 20; y <= 24; y += 1) {
    for (let x = 4; x <= 59; x += 1) {
      lower[(y * W + x) * 4] = 200;
      lower[(y * W + x) * 4 + 1] = 40;
      lower[(y * W + x) * 4 + 2] = 40;
      lower[(y * W + x) * 4 + 3] = 255;
    }
  }
  // Upper: opaque blue square covering x=24..39 of the bar
  for (let y = 16; y <= 28; y += 1) {
    for (let x = 24; x <= 39; x += 1) {
      upper[(y * W + x) * 4] = 40;
      upper[(y * W + x) * 4 + 1] = 40;
      upper[(y * W + x) * 4 + 2] = 200;
      upper[(y * W + x) * 4 + 3] = 255;
    }
  }
  const reference = new Uint8Array(W * H * 4);
  for (const layer of [lower, upper]) {
    for (let i = 0; i < reference.length; i += 4) {
      if (layer[i + 3] > 0) reference.set(layer.subarray(i, i + 4), i);
    }
  }
  mkdirSync(join(dir, 'layers'), { recursive: true });
  writeFileSync(join(dir, 'layers', 'lower.png'), encodePng(lower, W, H));
  writeFileSync(join(dir, 'layers', 'upper.png'), encodePng(upper, W, H));
  writeFileSync(join(dir, 'reference.png'), encodePng(reference, W, H));
  writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify({
    schemaVersion: 1,
    sceneId: 'fixture-brush-reveal',
    name: 'Two-layer brush reveal',
    canvas: { width: W, height: H },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: [
      { id: 'lyr_lower', name: 'Lower', file: 'layers/lower.png' },
      { id: 'lyr_upper', name: 'Upper', file: 'layers/upper.png' },
    ],
    paths: [
      {
        id: 'pth_lower',
        layerId: 'lyr_lower',
        type: 'polyline',
        pass: 'ink',
        colorRole: 'ink.primary',
        points: [[4, 22], [59, 22]],
      },
      {
        id: 'pth_upper',
        layerId: 'lyr_upper',
        type: 'polyline',
        pass: 'ink',
        colorRole: 'ink.primary',
        points: [[24, 22], [39, 22]],
      },
    ],
    drawOrder: ['pth_lower', 'pth_upper'],
  }, null, 2)}\n`);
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

test('mid-draw reveals PNG pixels along the brush and paper where the brush has not been', () => {
  const dir = mkdtempSync(join(tmpdir(), 'brush-reveal-'));
  try {
    writeTwoLayerFixture(dir);
    const { scene } = importPreparedScene(dir);
    const timeline = resolveTimeline(scene);
    const rasters = loadLayerRasters(scene);
    const lower = timeline.strokes.find((s) => s.pathId === 'pth_lower');
    assert.ok(lower);
    const mid = Math.max(1, Math.floor((lower.startTicks + lower.endTicks) / 2 / timeline.ticksPerFrame));
    const during = renderFrameToBitmap(timeline, mid, rasters);

    // Near the start of the lower path: brush has been; PNG red shows.
    const drawn = at(during, 8, 22);
    assert.equal(drawn[0], 200);
    assert.equal(drawn[1], 40);
    assert.equal(drawn[2], 40);
    // Far along the lower path, past the pen: still paper.
    const ahead = at(during, 54, 22);
    assert.ok(isPaper(ahead), `expected paper ahead of pen, got ${ahead.join(',')}`);
    // Off the bar entirely: paper.
    assert.ok(isPaper(at(during, 8, 10)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sampled mid-draw frames never mark a pixel where the final frame is paper', () => {
  const dir = mkdtempSync(join(tmpdir(), 'brush-subset-'));
  try {
    writeTwoLayerFixture(dir);
    const { scene } = importPreparedScene(dir);
    const timeline = resolveTimeline(scene);
    const rasters = loadLayerRasters(scene);
    const final = renderFrameToBitmap(timeline, timeline.durationFrames, rasters);
    const samples = [0, 1, Math.floor(timeline.durationFrames / 3), Math.floor((2 * timeline.durationFrames) / 3), timeline.durationFrames];
    for (const frame of samples) {
      const mid = renderFrameToBitmap(timeline, frame, rasters);
      for (let i = 0; i < mid.data.length; i += 4) {
        const midPaper = mid.data[i] === BACKGROUND[0] && mid.data[i + 1] === BACKGROUND[1]
          && mid.data[i + 2] === BACKGROUND[2];
        const finalPaper = final.data[i] === BACKGROUND[0] && final.data[i + 1] === BACKGROUND[1]
          && final.data[i + 2] === BACKGROUND[2];
        if (!midPaper) {
          assert.equal(finalPaper, false, `frame ${frame} pixel ${i / 4} differs from paper where final is paper`);
        }
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('drawing the lower layer first never shows lower ink under an opaque upper layer', () => {
  const dir = mkdtempSync(join(tmpdir(), 'brush-occlude-'));
  try {
    writeTwoLayerFixture(dir);
    const { scene } = importPreparedScene(dir);
    const timeline = resolveTimeline(scene);
    const rasters = loadLayerRasters(scene);
    const lower = timeline.strokes.find((s) => s.pathId === 'pth_lower');
    assert.ok(lower);
    // After the lower stroke finishes, before the upper starts.
    const afterLower = lower.endTicks / timeline.ticksPerFrame;
    const midLower = Math.max(1, Math.floor((lower.startTicks + lower.endTicks) / 2 / timeline.ticksPerFrame));
    for (const frame of [midLower, afterLower]) {
      const bitmap = renderFrameToBitmap(timeline, frame, rasters);
      // Under the upper square (x=30,y=22) lower must not show as red.
      const covered = at(bitmap, 30, 22);
      assert.ok(
        isPaper(covered) || (covered[0] === 40 && covered[2] === 200),
        `frame ${frame}: covered pixel must be paper or upper blue, got ${covered.join(',')}`,
      );
      assert.notEqual(covered[0], 200, `frame ${frame}: lower red must stay hidden under upper`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('final frame with rasters is byte-identical before and after brush-reveal change (stacking blit)', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const timeline = resolveTimeline(scene);
  const rasters = loadLayerRasters(scene);
  const final = renderFrameToBitmap(timeline, timeline.durationFrames, rasters);
  // Reconstruct the pre-occlusion full composite: paper + each raster in order.
  const stacked = createTarget(timeline.canvas.width, timeline.canvas.height);
  for (let i = 0; i < stacked.data.length; i += 4) stacked.data.set(BACKGROUND, i);
  for (const layer of scene.layers) {
    const raster = rasters.get(layer.id);
    assert.ok(raster);
    blitLayerRaster(stacked, raster);
  }
  assert.equal(sha(final), sha(stacked), 'completed reveal must match plain stacking composite');
});

test('without layer rasters, stroke-only mechanics captures stay byte-identical', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const timeline = resolveTimeline(scene);
  const withNull = renderFrameToBitmap(timeline, timeline.durationFrames, null);
  const omitted = renderFrameToBitmap(timeline, timeline.durationFrames);
  assert.equal(sha(withNull), sha(omitted));

  const samples = JSON.parse(readFileSync(join(CAPTURES, 'frame-samples.json'), 'utf8'));
  for (const s of samples.samples) {
    const rendered = renderFrameToBitmap(timeline, s.frame);
    const captured = decodePng(readFileSync(join(CAPTURES, s.file)));
    assert.equal(captured.channels, 4);
    assert.ok(Buffer.from(rendered.data).equals(Buffer.from(captured.data)), `${s.name} capture drifted`);
  }
});

test('rendering the same frame twice matches, and seeking equals stepping from frame 0', () => {
  const dir = mkdtempSync(join(tmpdir(), 'brush-det-'));
  try {
    writeTwoLayerFixture(dir);
    const { scene } = importPreparedScene(dir);
    const timeline = resolveTimeline(scene);
    const rasters = loadLayerRasters(scene);
    const target = Math.floor(timeline.durationFrames / 2);
    const a = renderFrameToBitmap(timeline, target, rasters);
    const b = renderFrameToBitmap(timeline, target, rasters);
    assert.equal(sha(a), sha(b));

    let stepped = null;
    for (let f = 0; f <= target; f += 1) stepped = renderFrameToBitmap(timeline, f, rasters);
    assert.ok(stepped);
    assert.equal(sha(stepped), sha(a));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('layerNotDrawnShare is pinned for the prepared-scene fixture', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const timeline = resolveTimeline(scene);
  const rasters = loadLayerRasters(scene);
  /** @type {Record<string, number>} */
  const expected = {
    lyr_desk: 0.925,
    lyr_laptop: 0,
    // Fill paths use FILL_SWEEP_BRUSH_DIAMETER_PX (C023), so the card fill covers more.
    lyr_cards: 0.2514395393474088,
  };
  for (const layer of scene.layers) {
    const raster = rasters.get(layer.id);
    assert.ok(raster);
    const share = layerNotDrawnShare(timeline, raster);
    assert.equal(
      share,
      expected[layer.id],
      `${layer.id}: got ${share}, expected ${expected[layer.id]}`,
    );
  }
});

test('draw-order revise does not change the final-frame hash when stacking is unchanged', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const rasters = loadLayerRasters(scene);
  const baseline = resolveTimeline(scene);
  const baselineFinal = sha(renderFrameToBitmap(baseline, baseline.durationFrames, rasters));

  const cards = scene.paths.filter((p) => p.layerId === 'lyr_cards').map((p) => p.id);
  const laptop = scene.paths.filter((p) => p.layerId === 'lyr_laptop').map((p) => p.id);
  const withoutCards = scene.drawOrder.filter((id) => !cards.includes(id));
  const laptopAt = withoutCards.indexOf(laptop[0]);
  const newOrder = [
    ...withoutCards.slice(0, laptopAt),
    ...cards,
    ...withoutCards.slice(laptopAt),
  ];
  const mutated = {
    ...scene,
    drawOrder: newOrder,
    paths: scene.paths.map((p) => ({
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

test('1920×1080 four-layer mid-draw frame stays within the 2-second preview bound', () => {
  const W = 1920;
  const H = 1080;
  const dir = mkdtempSync(join(tmpdir(), 'brush-perf-'));
  try {
    mkdirSync(join(dir, 'layers'), { recursive: true });
    /** @type {string[]} */
    const layerIds = [];
    /** @type {object[]} */
    const paths = [];
    /** @type {string[]} */
    const drawOrder = [];
    for (let i = 0; i < 4; i += 1) {
      const id = `lyr_${i}`;
      layerIds.push(id);
      const px = new Uint8Array(W * H * 4);
      const y0 = 200 + i * 150;
      for (let x = 100; x < 1800; x += 1) {
        for (let t = -2; t <= 2; t += 1) {
          const y = y0 + t;
          const o = (y * W + x) * 4;
          px[o] = 30 + i * 40;
          px[o + 1] = 30;
          px[o + 2] = 30;
          px[o + 3] = 255;
        }
      }
      writeFileSync(join(dir, 'layers', `${id}.png`), encodePng(px, W, H));
      const pathId = `pth_${i}`;
      paths.push({
        id: pathId,
        layerId: id,
        type: 'polyline',
        pass: 'ink',
        colorRole: 'ink.primary',
        points: [[100, y0], [1800, y0]],
      });
      drawOrder.push(pathId);
    }
    const reference = new Uint8Array(W * H * 4);
    writeFileSync(join(dir, 'reference.png'), encodePng(reference, W, H));
    writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify({
      schemaVersion: 1,
      sceneId: 'fixture-perf-reveal',
      name: 'Perf reveal',
      canvas: { width: W, height: H },
      colorRoles: { 'ink.primary': '#1F2933' },
      reference: { file: 'reference.png' },
      layers: layerIds.map((id, i) => ({ id, name: id, file: `layers/${id}.png` })),
      paths,
      drawOrder,
    })}\n`);

    const { scene } = importPreparedScene(dir);
    const timeline = resolveTimeline(scene);
    const rasters = loadLayerRasters(scene);
    const mid = Math.floor(timeline.durationFrames / 2);
    // Warm once so decode/setup is not charged to the bound.
    renderFrameToBitmap(timeline, mid, rasters);
    const started = performance.now();
    renderFrameToBitmap(timeline, mid, rasters);
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 2000, `mid-draw 1080p frame took ${elapsed.toFixed(1)} ms`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
