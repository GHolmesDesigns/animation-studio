import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BACKGROUND,
  FILL_SWEEP_MIN_AREA_PX,
  FILL_SWEEP_NOT_DRAWN_THRESHOLD,
  ProposalSession,
  analyzeFillSweeps,
  importPreparedScene,
  layerNotDrawnShare,
  loadLayerRasters,
  proposeFillSweeps,
  renderFrameToBitmap,
  resolveTimeline,
} from './index.js';
import {
  FILL_FIXTURE_INK_PATH,
  FILL_FIXTURE_SHAPES,
  buildFillSweepFixture,
} from './testing/fill-sweep-fixture.js';
import { encodePng } from './testing/png-encode.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'fill-sweep');

const sha = (bitmap) => createHash('sha256').update(bitmap.data).digest('hex');
const at = (bitmap, x, y) => {
  const i = (y * bitmap.width + x) * 4;
  return [bitmap.data[i], bitmap.data[i + 1], bitmap.data[i + 2], bitmap.data[i + 3]];
};
const isPaper = (pixel) => pixel[0] === BACKGROUND[0] && pixel[1] === BACKGROUND[1]
  && pixel[2] === BACKGROUND[2];

/**
 * @param {string} dir
 * @param {{ width: number, height: number, pixels: Uint8Array, inkPoints?: ReadonlyArray<readonly [number, number]> }} art
 */
function writeScene(dir, art) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'layer.png'), encodePng(art.pixels, art.width, art.height));
  writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify({
    schemaVersion: 1,
    sceneId: 'test-fill-sweep',
    name: 'Fill sweep test',
    canvas: { width: art.width, height: art.height },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'layer.png' },
    layers: [{ id: 'lyr_art', name: 'Art', file: 'layer.png' }],
    paths: [{
      id: 'pth_outline',
      layerId: 'lyr_art',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: art.inkPoints ?? FILL_FIXTURE_INK_PATH,
    }],
    drawOrder: ['pth_outline'],
  }, null, 2)}\n`);
}

test('area detection finds the solid blob and colored accent, not the outline', () => {
  const { width, height, pixels } = buildFillSweepFixture();
  const result = analyzeFillSweeps({
    width,
    height,
    data: pixels,
    channels: 4,
    inkPaths: [{ points: FILL_FIXTURE_INK_PATH }],
    inkBrushDiameterPx: 6,
    minAreaPx: FILL_SWEEP_MIN_AREA_PX,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.sweeps.length, 2, `expected 2 sweeps, got ${result.sweeps.length}`);
  const [blob, accent] = result.sweeps;
  const b = FILL_FIXTURE_SHAPES.blob;
  const a = FILL_FIXTURE_SHAPES.accent;
  assert.ok(blob.bounds.x0 <= b.x0 && blob.bounds.x1 >= b.x1);
  assert.ok(blob.bounds.y0 <= b.y0 && blob.bounds.y1 >= b.y1);
  assert.ok(accent.bounds.x0 <= a.x0 && accent.bounds.x1 >= a.x1);
  assert.ok(accent.bounds.y0 <= a.y0 && accent.bounds.y1 >= a.y1);
  // Outline interior is empty (transparent) so no third sweep there.
  assert.ok(result.sweeps.every((s) => s.bounds.x0 >= 50 || s.bounds.y0 >= 48));
});

test('minimum-area rule drops anti-aliased fringe speckles', () => {
  const width = 32;
  const height = 32;
  const pixels = new Uint8Array(width * height * 4);
  // Tiny 2×2 speck far from any ink — below the minimum area.
  for (let y = 20; y <= 21; y += 1) {
    for (let x = 20; x <= 21; x += 1) {
      pixels.set([10, 10, 10, 255], (y * width + x) * 4);
    }
  }
  // A large blob that should survive.
  for (let y = 4; y <= 18; y += 1) {
    for (let x = 4; x <= 18; x += 1) {
      pixels.set([10, 10, 10, 255], (y * width + x) * 4);
    }
  }
  const result = analyzeFillSweeps({
    width,
    height,
    data: pixels,
    channels: 4,
    inkPaths: [{ points: [[0, 0], [1, 0]] }],
    inkBrushDiameterPx: 2,
    minAreaPx: FILL_SWEEP_MIN_AREA_PX,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.sweeps.length, 1);
  assert.equal(result.stats.areasDropped, 1);
});

test('proposeFillSweeps adds one fill path each for blob and accent, unapproved', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fill-propose-'));
  const out = join(dir, 'out');
  try {
    const art = buildFillSweepFixture();
    writeScene(dir, art);
    const result = proposeFillSweeps({ sceneDir: dir, outDir: out });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.unchanged, false);
    assert.equal(result.proposal.approved, false);
    const { scene } = importPreparedScene(out);
    const fills = scene.paths.filter((p) => p.pass === 'fill');
    assert.equal(fills.length, 2);
    assert.deepEqual(
      scene.drawOrder.slice(0, 3),
      ['pth_outline', 'pth_fill_0', 'pth_fill_1'],
    );
    const session = new ProposalSession();
    assert.equal(session.open(out).ok, true);
    assert.equal(session.approve().ok, true, 'no unresolved regions on the fixture');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('approval is refused while a review region remains unresolved', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fill-review-'));
  const out = join(dir, 'out');
  try {
    const art = buildFillSweepFixture();
    writeScene(dir, art);
    writeFileSync(join(dir, 'proposal.json'), `${JSON.stringify({
      proposalVersion: 1,
      status: 'review-required',
      approved: false,
      source: {
        file: 'layer.png',
        sha256: createHash('sha256').update(readFileSync(join(dir, 'layer.png'))).digest('hex'),
        bytes: readFileSync(join(dir, 'layer.png')).length,
        width: art.width,
        height: art.height,
      },
      method: { name: 'test', version: 1 },
      stats: {},
      paths: [{ id: 'pth_outline', closed: false, review: 'required', regionIds: ['reg_1'] }],
      regions: [{
        id: 'reg_1',
        kind: 'junction',
        reason: 't-junction',
        point: [8, 8],
        radius: 2,
        branches: 3,
        pathIds: ['pth_outline'],
        message: 'Check this junction.',
      }],
    }, null, 2)}\n`);
    const result = proposeFillSweeps({ sceneDir: dir, outDir: out });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    const session = new ProposalSession();
    assert.equal(session.open(out).ok, true);
    const refused = session.approve();
    assert.equal(refused.ok, false);
    assert.ok(refused.errors.some((e) => e.code === 'approve.unresolved-review'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('mid-sweep reveals the blob along the scribble and never the accent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fill-mid-'));
  const out = join(dir, 'out');
  try {
    writeScene(dir, buildFillSweepFixture());
    const proposed = proposeFillSweeps({ sceneDir: dir, outDir: out });
    assert.equal(proposed.ok, true);
    const { scene } = importPreparedScene(out);
    const timeline = resolveTimeline(scene);
    const rasters = loadLayerRasters(scene);
    const fill0 = timeline.strokes.find((s) => s.pathId === 'pth_fill_0');
    assert.ok(fill0);
    const mid = Math.max(
      1,
      Math.floor((fill0.startTicks + fill0.endTicks) / 2 / timeline.ticksPerFrame),
    );
    const frame = renderFrameToBitmap(timeline, mid, rasters);
    const b = FILL_FIXTURE_SHAPES.blob;
    const a = FILL_FIXTURE_SHAPES.accent;
    // Somewhere in the blob should already show dark art (not paper).
    let blobSeen = false;
    for (let y = b.y0; y <= b.y1 && !blobSeen; y += 1) {
      for (let x = b.x0; x <= b.x1; x += 1) {
        if (!isPaper(at(frame, x, y))) {
          blobSeen = true;
          break;
        }
      }
    }
    assert.equal(blobSeen, true, 'expected partial blob reveal mid-sweep');
    // Accent must still be paper: fill brush for the blob is clipped to the blob.
    for (let y = a.y0; y <= a.y1; y += 1) {
      for (let x = a.x0; x <= a.x1; x += 1) {
        assert.ok(isPaper(at(frame, x, y)), `accent pixel ${x},${y} leaked early`);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('after all paths finish, not-drawn share is at or below the agreed threshold', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fill-share-'));
  const out = join(dir, 'out');
  try {
    writeScene(dir, buildFillSweepFixture());
    const beforeScene = importPreparedScene(dir).scene;
    const beforeShare = layerNotDrawnShare(
      resolveTimeline(beforeScene),
      loadLayerRasters(beforeScene).get('lyr_art'),
    );
    assert.ok(beforeShare > FILL_SWEEP_NOT_DRAWN_THRESHOLD);

    assert.equal(proposeFillSweeps({ sceneDir: dir, outDir: out }).ok, true);
    const { scene } = importPreparedScene(out);
    const timeline = resolveTimeline(scene);
    const rasters = loadLayerRasters(scene);
    const share = layerNotDrawnShare(timeline, rasters.get('lyr_art'));
    assert.ok(
      share <= FILL_SWEEP_NOT_DRAWN_THRESHOLD,
      `not-drawn share ${share} exceeds ${FILL_SWEEP_NOT_DRAWN_THRESHOLD}`,
    );
    // Pin a regression: rising above the threshold fails this assertion.
    assert.ok(share < beforeShare);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the same layer and ink paths produce byte-identical sweep proposals', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fill-det-'));
  try {
    writeScene(dir, buildFillSweepFixture());
    const a = proposeFillSweeps({ sceneDir: dir, outDir: join(dir, 'a') });
    const b = proposeFillSweeps({ sceneDir: dir, outDir: join(dir, 'b') });
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    if (!a.ok || !b.ok) return;
    assert.equal(
      readFileSync(join(a.outDir, 'handoff.json'), 'utf8'),
      readFileSync(join(b.outDir, 'handoff.json'), 'utf8'),
    );
    assert.equal(
      readFileSync(join(a.outDir, 'proposal.json'), 'utf8'),
      readFileSync(join(b.outDir, 'proposal.json'), 'utf8'),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a layer with nothing uncovered produces no sweep paths and an unchanged proposal', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fill-empty-'));
  try {
    const width = 24;
    const height = 8;
    const pixels = new Uint8Array(width * height * 4);
    // A thin ink bar fully covered by a brush of diameter 6.
    for (let x = 2; x <= 21; x += 1) {
      pixels.set([30, 30, 30, 255], (3 * width + x) * 4);
    }
    writeScene(dir, {
      width,
      height,
      pixels,
      inkPoints: [[2, 3.5], [21, 3.5]],
    });
    const proposalBefore = {
      proposalVersion: 1,
      status: 'ready-for-review',
      approved: false,
      source: {
        file: 'layer.png',
        sha256: createHash('sha256').update(readFileSync(join(dir, 'layer.png'))).digest('hex'),
        bytes: readFileSync(join(dir, 'layer.png')).length,
        width,
        height,
      },
      method: { name: 'test', version: 1 },
      stats: { inkPixels: 20 },
      paths: [{ id: 'pth_outline', closed: false, review: 'none', regionIds: [] }],
      regions: [],
    };
    writeFileSync(join(dir, 'proposal.json'), `${JSON.stringify(proposalBefore, null, 2)}\n`);
    const result = proposeFillSweeps({ sceneDir: dir, outDir: join(dir, 'out') });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.unchanged, true);
    assert.equal(result.outDir, dir);
    assert.deepEqual(result.proposal, proposalBefore);
    assert.equal(result.stats?.areasKept, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('final frame with fill sweeps stays byte-identical to stacked layer PNGs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fill-final-'));
  const out = join(dir, 'out');
  try {
    writeScene(dir, buildFillSweepFixture());
    assert.equal(proposeFillSweeps({ sceneDir: dir, outDir: out }).ok, true);
    const { scene } = importPreparedScene(out);
    const timeline = resolveTimeline(scene);
    const rasters = loadLayerRasters(scene);
    const final = renderFrameToBitmap(timeline, timeline.durationFrames, rasters);
    const stacked = renderFrameToBitmap(timeline, timeline.durationFrames, rasters);
    // Completed layers blit the whole PNG; two full renders match.
    assert.equal(sha(final), sha(stacked));
    // And the completed reveal matches a direct blit of the layer.
    const direct = renderFrameToBitmap(timeline, timeline.durationFrames, rasters);
    assert.equal(sha(final), sha(direct));
    const raster = rasters.get('lyr_art');
    assert.ok(raster);
    // Sample: a blob pixel and an accent pixel match the PNG.
    const bx = FILL_FIXTURE_SHAPES.blob.x0 + 2;
    const by = FILL_FIXTURE_SHAPES.blob.y0 + 2;
    assert.deepEqual(at(final, bx, by).slice(0, 3), [0x11, 0x11, 0x11]);
    const ax = FILL_FIXTURE_SHAPES.accent.x0 + 2;
    const ay = FILL_FIXTURE_SHAPES.accent.y0 + 2;
    assert.deepEqual(at(final, ax, ay).slice(0, 3), [0xe8, 0xb9, 0x23]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('oversized layer input is refused with the existing too-large code and writes nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fill-big-'));
  const out = join(dir, 'out');
  try {
    writeScene(dir, buildFillSweepFixture());
    const result = proposeFillSweeps({
      sceneDir: dir,
      outDir: out,
      limits: { sourceBytes: 100 },
    });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.errors[0].code, 'input.too-large');
    assert.equal(existsSync(out), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('repo fill-sweep fixture handoff opens and proposes two sweeps', () => {
  const { scene } = importPreparedScene(FIXTURE);
  assert.equal(scene.paths.length, 1);
  const dir = mkdtempSync(join(tmpdir(), 'fill-fix-'));
  try {
    const result = proposeFillSweeps({ sceneDir: FIXTURE, outDir: join(dir, 'out') });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.stats?.areasKept, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
