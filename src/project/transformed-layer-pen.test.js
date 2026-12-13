// The pen on flipped, scaled and rotated layers (card C166): a reopened project
// keeps the pen where the art is, and draw time is decided in the layer's own
// pixels. All art is synthetic.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importPreparedScene } from '../scene/import-prepared-scene.js';
import { loadLayerRasters } from '../scene/layer-rasters.js';
import { layerNotDrawnShare, renderFrameToBitmap } from '../scene/render-frame.js';
import { normalizeLayerTransform, transformPointsAboutBounds } from '../scene/layer-transform.js';
import { loadDefaultPen, penPlacement } from '../scene/pen.js';
import { SUPPORTED_SCHEMA_VERSION } from '../scene/handoff-schema.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { ProjectSession, loadProject, rawFrameSha256, remasterScene } from './index.js';
import { redundantPathIds } from './new-pixel-paths.js';
import { nearWhiteFillPathIds } from './near-white-fills.js';

const CANVAS = { width: 320, height: 200 };
const BOUNDS = { x: 100, y: 70, width: 120, height: 60 };

// A bar along the top left, a post down the left side and a white square: none of
// them sits where its mirror image would.
const ART = [
  { x: 4, y: 6, width: 40, height: 6, rgb: [31, 41, 51] },
  { x: 6, y: 20, width: 6, height: 30, rgb: [31, 41, 51] },
  { x: 22, y: 26, width: 16, height: 16, rgb: [255, 255, 255] },
];
const PATHS = [
  { id: 'pth_bar', pass: 'ink', points: [[4, 9], [43, 9]] },
  { id: 'pth_post', pass: 'ink', points: [[9, 20], [9, 49]] },
  { id: 'pth_white', pass: 'fill', points: [[24, 30], [35, 30], [35, 38], [24, 38]] },
].map((path) => ({ ...path, points: path.points.map(([x, y]) => [BOUNDS.x + x, BOUNDS.y + y]) }));

const TRANSFORMS = [
  ['flipped', { flipX: true }],
  ['scaled 2x', { scaleX: 2, scaleY: 2 }],
  ['rotated', { rotationDeg: 90 }],
  ['flipped and scaled', { flipX: true, scaleX: 1.5, scaleY: 1.5 }],
];

const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @param {ReadonlyArray<{ x: number, y: number, width: number, height: number, rgb: number[] }>} blocks */
function paint(blocks) {
  const data = new Uint8Array(BOUNDS.width * BOUNDS.height * 4);
  for (const block of blocks) {
    for (let y = block.y; y < block.y + block.height; y += 1) {
      for (let x = block.x; x < block.x + block.width; x += 1) {
        data.set([...block.rgb, 255], (y * BOUNDS.width + x) * 4);
      }
    }
  }
  return data;
}

/** @param {string} directory */
function writeHandoff(directory) {
  mkdirSync(join(directory, 'layers'), { recursive: true });
  const white = new Uint8Array(CANVAS.width * CANVAS.height * 4).fill(255);
  writeFileSync(join(directory, 'reference.png'), encodePng(white, CANVAS.width, CANVAS.height));
  writeFileSync(join(directory, 'layers', 'art.png'), encodePng(paint(ART), BOUNDS.width, BOUNDS.height));
  writeFileSync(join(directory, 'handoff.json'), JSON.stringify({
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    sceneId: 'scn_pen_src',
    name: 'Pen',
    canvas: CANVAS,
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: [{
      id: 'lyr_art', name: 'Art', kind: 'raster', file: 'layers/art.png', bounds: BOUNDS, offsetX: 0, offsetY: 0,
    }],
    paths: PATHS.map((path) => ({ ...path, layerId: 'lyr_art', type: 'polyline', colorRole: 'ink.primary' })),
    drawOrder: PATHS.map((path) => path.id),
  }));
}

/** A new project holding the one synthetic scene. @param {string} source */
function openSession(source) {
  writeHandoff(source);
  const opened = importPreparedScene(source);
  assert.equal(opened.ok, true, JSON.stringify(opened.errors));
  const scene = remasterScene(opened.scene, 'scn_pen', 'Pen');
  const approval = /** @type {const} */ ({
    status: 'approved',
    sceneId: scene.id,
    sourceSha256: createHash('sha256').update('fixture-source').digest('hex'),
    paths: scene.paths.map((p) => ({
      ...p,
      points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
    })),
    drawOrder: [...scene.drawOrder],
    reviewedRegions: [],
    revision: 1,
  });
  const session = new ProjectSession();
  const created = session.create('prj_pen', 'Pen', [{ scene, approval }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  return session;
}

/**
 * @param {ProjectSession} session
 * @param {{ flipX?: boolean, scaleX?: number, scaleY?: number, rotationDeg?: number }} transform
 */
function apply(session, transform) {
  if (transform.scaleX !== undefined || transform.rotationDeg !== undefined) {
    const sized = session.setLayerScaleRotate(
      'scn_pen', 'lyr_art', transform.scaleX ?? 1, transform.scaleY ?? 1, transform.rotationDeg ?? 0,
    );
    assert.equal(sized.ok, true, JSON.stringify(sized.errors));
  }
  if (transform.flipX) {
    const flipped = session.setLayerFlip('scn_pen', 'lyr_art', true, false);
    assert.equal(flipped.ok, true, JSON.stringify(flipped.errors));
  }
}

/** @param {import('../scene/timeline.js').Timeline} timeline */
const pens = (timeline) => timeline.strokes.map((s) => ({
  pathId: s.pathId,
  startTicks: s.startTicks,
  endTicks: s.endTicks,
  lengthPx: s.lengthPx,
  points: s.points.map((pt) => [pt[0], pt[1]]),
}));

/** @param {import('../scene/timeline.js').Timeline} timeline */
const timed = (timeline) => timeline.strokes
  .filter((s) => s.endTicks > s.startTicks)
  .map((s) => s.pathId)
  .sort();

/** Saves the session and opens it again from disk. @param {ProjectSession} session @param {string} directory */
function reopen(session, directory) {
  const saved = session.save(directory);
  assert.equal(saved.ok, true, JSON.stringify(saved.errors));
  const loaded = loadProject(directory);
  assert.equal(loaded.ok, true, JSON.stringify(loaded.errors));
  return loaded.project.scenes[0];
}

for (const [name, transform] of TRANSFORMS) {
  test(`a reopened ${name} layer keeps the pen paths it had`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'pen-reopen-'));
    try {
      const session = openSession(join(dir, 'handoff'));
      const plain = pens(session.project.scenes[0].timeline);
      apply(session, transform);
      const live = pens(session.project.scenes[0].timeline);
      assert.notDeepEqual(live.map((s) => s.points), plain.map((s) => s.points));
      assert.deepEqual(pens(reopen(session, join(dir, 'project')).timeline), live);
    } finally {
      cleanup(dir);
    }
  });
}

test('a reopened flipped layer draws the mirror of the unflipped layer, pen included', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pen-mirror-'));
  try {
    const session = openSession(join(dir, 'handoff'));
    const plain = reopen(session, join(dir, 'plain'));
    apply(session, { flipX: true });
    const flipped = reopen(session, join(dir, 'flipped'));
    // Half way along the first line.
    const frame = 4;
    const inked = (entry) => {
      const shot = renderFrameToBitmap(entry.timeline, frame, loadLayerRasters(entry.scene));
      return (x, y) => shot.data[(y * shot.width + x) * 4] < 128;
    };
    const source = inked(plain);
    const got = inked(flipped);
    let total = 0;
    let apart = 0;
    for (let y = 0; y < CANVAS.height; y += 1) {
      for (let x = 0; x < CANVAS.width; x += 1) {
        const within = x >= BOUNDS.x && x < BOUNDS.x + BOUNDS.width && y >= BOUNDS.y && y < BOUNDS.y + BOUNDS.height;
        const expected = within ? source(2 * BOUNDS.x + BOUNDS.width - 1 - x, y) : source(x, y);
        if (expected) total += 1;
        if (got(x, y) !== expected) apart += 1;
      }
    }
    assert.ok(total > 60, `only ${total} pixels inked`);
    // The brush's round end may sit one column differently once mirrored.
    assert.ok(apart <= 7, `${apart} inked pixels are not mirrored`);

    const pen = loadDefaultPen();
    const tip = penPlacement(plain.timeline, frame, pen);
    const mirrored = penPlacement(flipped.timeline, frame, pen);
    assert.equal(tip.visible, true);
    assert.equal(mirrored.x, 2 * BOUNDS.x + BOUNDS.width - 1 - tip.x);
    assert.equal(mirrored.y, tip.y);
  } finally {
    cleanup(dir);
  }
});

for (const [name, transform] of TRANSFORMS) {
  test(`a ${name} layer with a draw duration gives time to the same paths`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'pen-duration-'));
    try {
      const session = openSession(join(dir, 'handoff'));
      const set = session.setObjectDrawDuration('scn_pen', 'lyr_art', 1200);
      assert.equal(set.ok, true, JSON.stringify(set.errors));
      const plain = timed(session.project.scenes[0].timeline);
      assert.deepEqual(plain, ['pth_bar', 'pth_post']);
      apply(session, transform);
      assert.deepEqual(timed(session.project.scenes[0].timeline), plain);
    } finally {
      cleanup(dir);
    }
  });
}

/**
 * A layer raster as the loader gives it.
 * @param {string} id
 * @param {number} stackIndex
 * @param {Parameters<typeof paint>[0]} blocks
 * @param {object} [transform]
 */
const rasterOf = (id, stackIndex, blocks, transform) => ({
  id,
  stackIndex,
  bounds: BOUNDS,
  width: BOUNDS.width,
  height: BOUNDS.height,
  data: paint(blocks),
  revealBrushDiameterPx: 6,
  transform,
});

/** The fixture's paths as a timeline would place them for `transform`. */
const placed = (transform) => PATHS.map((path, drawIndex) => ({
  pathId: path.id,
  layerId: 'lyr_art',
  pass: path.pass,
  color: '#1F2933',
  drawIndex,
  stackIndex: 0,
  points: transformPointsAboutBounds(path.points, BOUNDS, normalizeLayerTransform(transform)),
}));

test('near-white fills and the not-drawn share do not change with a transform', () => {
  const measure = (transform) => {
    const raster = rasterOf('lyr_art', 0, ART, transform);
    const strokes = placed(transform);
    return {
      nearWhite: [...nearWhiteFillPathIds(strokes, CANVAS, raster)],
      share: layerNotDrawnShare({ canvas: CANVAS, strokes }, raster),
    };
  };
  const plain = measure(undefined);
  assert.deepEqual(plain.nearWhite, ['pth_white']);
  for (const [name, transform] of TRANSFORMS) assert.deepEqual(measure(transform), plain, name);
});

test('what an upper layer hides is looked up where each layer is shown', () => {
  const zeroBar = (lower, upper) => {
    const rasters = new Map([['lyr_art', lower], ['lyr_top', upper]]);
    const strokes = placed(lower.transform).filter((s) => s.pathId === 'pth_bar');
    return redundantPathIds(strokes, CANVAS, lower, rasters).has('pth_bar');
  };
  const flippedLower = rasterOf('lyr_art', 0, ART, { flipX: true });
  const leftCover = rasterOf('lyr_top', 1, [{ x: 0, y: 0, width: 60, height: 20, rgb: [0, 0, 0] }]);
  const rightCover = rasterOf('lyr_top', 1, [{ x: 60, y: 0, width: 60, height: 20, rgb: [0, 0, 0] }]);
  // Flipped, the bar is shown on the right: only a cover there hides it.
  assert.equal(zeroBar(flippedLower, rightCover), true);
  assert.equal(zeroBar(flippedLower, leftCover), false);
  // A flipped cover hides where its flipped art is.
  const plainLower = rasterOf('lyr_art', 0, ART);
  const flippedRightCover = rasterOf('lyr_top', 1, [{ x: 60, y: 0, width: 60, height: 20, rgb: [0, 0, 0] }], { flipX: true });
  assert.equal(zeroBar(plainLower, flippedRightCover), true);
  // The renderer lets a scaled or rotated layer hide nothing.
  const scaledCover = rasterOf('lyr_top', 1, [{ x: 0, y: 0, width: 60, height: 20, rgb: [0, 0, 0] }], { scaleX: 2, scaleY: 2 });
  assert.equal(zeroBar(plainLower, scaledCover), false);
});
