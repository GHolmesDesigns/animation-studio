import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPreparedScene } from '../scene/import-prepared-scene.js';
import { loadLayerRasters } from '../scene/layer-rasters.js';
import { loadDefaultPen, penPlacement } from '../scene/pen.js';
import { renderFrameToBitmap } from '../scene/render-frame.js';
import { resolveTimeline } from '../scene/timeline.js';
import { SUPPORTED_SCHEMA_VERSION } from '../scene/handoff-schema.js';
import {
  ProjectSession, composeExportFrame, openProjectPreview, rawFrameSha256, remasterScene,
} from './index.js';
import { encodePng } from '../scene/testing/png-encode.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @param {import('../scene/import-prepared-scene.js').Scene} scene */
function approve(scene) {
  return /** @type {const} */ ({
    status: 'approved',
    sceneId: scene.id,
    sourceSha256: createHash('sha256').update('fixture-source').digest('hex'),
    paths: scene.paths.map((p) => ({
      ...p,
      points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
    })),
    drawOrder: [...scene.drawOrder],
    reviewedRegions: [{ id: 'reg_overlap', note: 'Checked the card junction.' }],
    revision: 1,
  });
}

/**
 * Asymmetric opaque mark so horizontal flip is observable in pixels and pen tip.
 * @param {string} directory
 */
function writeTransformHandoff(directory) {
  const w = 40;
  const h = 30;
  const layerW = 20;
  const layerH = 16;
  const layerX = 8;
  const layerY = 6;
  mkdirSync(join(directory, 'layers'), { recursive: true });
  const ref = new Uint8Array(w * h * 4);
  for (let i = 0; i < ref.length; i += 4) {
    ref[i] = 255;
    ref[i + 1] = 255;
    ref[i + 2] = 255;
    ref[i + 3] = 255;
  }
  writeFileSync(join(directory, 'reference.png'), encodePng(ref, w, h));
  const layer = new Uint8Array(layerW * layerH * 4);
  // Opaque red at local (2,4); opaque blue at local (17,4) — flipX swaps them.
  const put = (x, y, r, g, b, a = 255) => {
    const i = (y * layerW + x) * 4;
    layer[i] = r;
    layer[i + 1] = g;
    layer[i + 2] = b;
    layer[i + 3] = a;
  };
  put(2, 4, 200, 0, 0);
  put(17, 4, 0, 0, 200);
  writeFileSync(join(directory, 'layers', 'mark.png'), encodePng(layer, layerW, layerH));
  writeFileSync(join(directory, 'handoff.json'), JSON.stringify({
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    sceneId: 'scn_transform_src',
    name: 'Transform',
    canvas: { width: w, height: h },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: [{
      id: 'lyr_mark',
      name: 'Mark',
      kind: 'raster',
      file: 'layers/mark.png',
      bounds: { x: layerX, y: layerY, width: layerW, height: layerH },
      offsetX: 0,
      offsetY: 0,
    }],
    paths: [{
      id: 'pth_mark',
      layerId: 'lyr_mark',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: [[layerX + 2, layerY + 4], [layerX + 10, layerY + 4]],
    }],
    drawOrder: ['pth_mark'],
  }));
  return importPreparedScene(directory);
}

/**
 * @param {Uint8Array} data
 * @param {number} width
 * @param {number} x
 * @param {number} y
 */
function pixel(data, width, x, y) {
  const i = (y * width + x) * 4;
  return [data[i], data[i + 1], data[i + 2], data[i + 3]];
}

/**
 * Mirror a finished frame about one layer's bounds (discrete pixel flip).
 * @param {{ width: number, height: number, data: Uint8Array }} frame
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @param {'x' | 'y'} axis
 */
function mirrorFrameAboutBounds(frame, bounds, axis) {
  const out = new Uint8Array(frame.data);
  const { x: ox, y: oy, width: bw, height: bh } = bounds;
  for (let y = 0; y < bh; y += 1) {
    for (let x = 0; x < bw; x += 1) {
      const sx = axis === 'x' ? bw - 1 - x : x;
      const sy = axis === 'y' ? bh - 1 - y : y;
      const si = ((oy + sy) * frame.width + (ox + sx)) * 4;
      const di = ((oy + y) * frame.width + (ox + x)) * 4;
      out[di] = frame.data[si];
      out[di + 1] = frame.data[si + 1];
      out[di + 2] = frame.data[si + 2];
      out[di + 3] = frame.data[si + 3];
    }
  }
  // Outside the bounds keep the original (paper / other layers).
  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      if (x >= ox && x < ox + bw && y >= oy && y < oy + bh) continue;
      const i = (y * frame.width + x) * 4;
      out[i] = frame.data[i];
      out[i + 1] = frame.data[i + 1];
      out[i + 2] = frame.data[i + 2];
      out[i + 3] = frame.data[i + 3];
    }
  }
  return { width: frame.width, height: frame.height, data: out };
}

test('opacity 50 halves layer alpha in preview and export frames', () => {
  const src = mkdtempSync(join(tmpdir(), 'layer-opacity-src-'));
  try {
    const opened = writeTransformHandoff(src);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    const scene = remasterScene(opened.scene, 'scn_opacity', 'Opacity');
    const session = new ProjectSession();
    assert.equal(session.create('prj_opacity', 'Opacity', [{ scene, approval: approve(scene) }]).ok, true);
    const layer = scene.layers[0];
    const full = renderFrameToBitmap(
      resolveTimeline(session.project.scenes[0].scene),
      resolveTimeline(session.project.scenes[0].scene).durationFrames,
      loadLayerRasters(session.project.scenes[0].scene),
    );
    const fullPx = pixel(full.data, full.width, layer.bounds.x + 2, layer.bounds.y + 4);
    assert.deepEqual(fullPx.slice(0, 3), [200, 0, 0]);

    assert.equal(session.setLayerOpacity('scn_opacity', 'lyr_mark', 50).ok, true);
    const fadedScene = session.project.scenes[0].scene;
    const timeline = resolveTimeline(fadedScene);
    const still = renderFrameToBitmap(timeline, timeline.durationFrames, loadLayerRasters(fadedScene));
    const stillPx = pixel(still.data, still.width, layer.bounds.x + 2, layer.bounds.y + 4);
    // Red 200 over white 255 at 50% → round(200*0.5 + 255*0.5) = 228
    assert.deepEqual(stillPx, [228, 128, 128, 255]);

    const frame = timeline.durationFrames;
    const preview = openProjectPreview(session.project, 'scn_opacity');
    assert.equal(preview.ok, true);
    preview.preview.seek(frame);
    const previewBitmap = preview.preview.render();
    assert.ok(previewBitmap);
    assert.equal(rawFrameSha256(previewBitmap), rawFrameSha256(still));

    const dir = mkdtempSync(join(tmpdir(), 'layer-opacity-'));
    try {
      assert.equal(session.save(dir).ok, true);
      const frozen = session.freeze('opacity');
      assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
      const exported = composeExportFrame(frozen.snapshot, frame);
      assert.equal(rawFrameSha256(previewBitmap), rawFrameSha256(exported.source));
      const handoff = JSON.parse(readFileSync(join(dir, 'scenes', 'scn_opacity', 'handoff.json'), 'utf8'));
      assert.equal(handoff.schemaVersion, SUPPORTED_SCHEMA_VERSION);
      assert.equal(handoff.layers[0].transform.opacity, 50);
    } finally {
      cleanup(dir);
    }
  } finally {
    cleanup(src);
  }
});

test('flipX final frame equals mirroring the unflipped final frame, and the pen tip mirrors', () => {
  const src = mkdtempSync(join(tmpdir(), 'layer-flip-src-'));
  try {
    const opened = writeTransformHandoff(src);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    const scene = remasterScene(opened.scene, 'scn_flip', 'Flip');
    const session = new ProjectSession();
    assert.equal(session.create('prj_flip', 'Flip', [{ scene, approval: approve(scene) }]).ok, true);
    const beforeScene = session.project.scenes[0].scene;
    const beforeTl = resolveTimeline(beforeScene);
    const before = renderFrameToBitmap(beforeTl, beforeTl.durationFrames, loadLayerRasters(beforeScene));
    const bounds = beforeScene.layers[0].bounds;
    const expected = mirrorFrameAboutBounds(before, bounds, 'x');

    const pen = loadDefaultPen();
    const tipBefore = penPlacement(beforeTl, 0, pen);
    assert.equal(tipBefore.visible, true);

    assert.equal(session.setLayerFlip('scn_flip', 'lyr_mark', true, false).ok, true);
    const afterScene = session.project.scenes[0].scene;
    const afterTl = resolveTimeline(afterScene);
    const after = renderFrameToBitmap(afterTl, afterTl.durationFrames, loadLayerRasters(afterScene));
    assert.equal(rawFrameSha256(after), rawFrameSha256(expected));

    const tipAfter = penPlacement(afterTl, 0, pen);
    assert.equal(tipAfter.visible, true);
    assert.equal(tipAfter.x, 2 * bounds.x + bounds.width - 1 - tipBefore.x);
    assert.equal(tipAfter.y, tipBefore.y);
  } finally {
    cleanup(src);
  }
});

test('setLayerOpacity and setLayerFlip refuse locked layers and invalid values without writing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'layer-transform-refuse-'));
  try {
    const handoffDir = join(dir, 'handoff');
    const opened = writeTransformHandoff(handoffDir);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    const scene = remasterScene(opened.scene, 'scn_refuse', 'Refuse');
    const session = new ProjectSession();
    assert.equal(session.create('prj_refuse', 'Refuse', [{ scene, approval: approve(scene) }]).ok, true);
    assert.equal(session.save(dir).ok, true);
    const before = readFileSync(join(dir, 'project.json'));

    assert.equal(session.setLayerLocked('scn_refuse', 'lyr_mark', true).ok, true);
    const lockedOpacity = session.setLayerOpacity('scn_refuse', 'lyr_mark', 40);
    assert.equal(lockedOpacity.ok, false);
    assert.equal(lockedOpacity.errors[0].code, 'layer.locked');
    const lockedFlip = session.setLayerFlip('scn_refuse', 'lyr_mark', true, false);
    assert.equal(lockedFlip.ok, false);
    assert.equal(lockedFlip.errors[0].code, 'layer.locked');

    assert.equal(session.setLayerLocked('scn_refuse', 'lyr_mark', false).ok, true);
    const badOpacity = session.setLayerOpacity('scn_refuse', 'lyr_mark', 150);
    assert.equal(badOpacity.ok, false);
    assert.equal(badOpacity.errors[0].code, 'body.invalid');
    const badFlip = session.setLayerFlip('scn_refuse', 'lyr_mark', /** @type {any} */ ('yes'), false);
    assert.equal(badFlip.ok, false);
    assert.equal(badFlip.errors[0].code, 'body.invalid');

    assert.equal(readFileSync(join(dir, 'project.json')).compare(before), 0);
  } finally {
    cleanup(dir);
  }
});

test('committed fixtures without transforms keep main frame hashes', () => {
  const cases = [
    {
      rel: join('fixtures', 'prepared-scene'),
      final: '4a958baa47f30540e8647522fb6e8a4bb79bc4be4ca1a2f3acd3a7b6c961795d',
      mid: '119ebea7d7baf9b9f755375bb221413d1b020da5319471fbd49a0a52bd91a71e',
    },
    {
      rel: join('fixtures', 'archived-projects', 'v1', 'scenes', 'scn_intro'),
      final: '4a958baa47f30540e8647522fb6e8a4bb79bc4be4ca1a2f3acd3a7b6c961795d',
      mid: '119ebea7d7baf9b9f755375bb221413d1b020da5319471fbd49a0a52bd91a71e',
    },
    {
      rel: join('fixtures', 'fill-sweep'),
      final: '556d0cf6e51719c4170bd0797e5684e913ed2c572d97a40e350f59391d416022',
      mid: 'a3c6a40410422d0705b10878eb14d6d08a2ac3387b1d4082b6022abb72cc0d81',
    },
  ];
  for (const row of cases) {
    const opened = importPreparedScene(join(ROOT, row.rel));
    assert.equal(opened.ok, true, `${row.rel}: ${JSON.stringify(opened.errors)}`);
    for (const layer of opened.scene.layers) {
      assert.equal(layer.transform, undefined, `${row.rel} ${layer.id}`);
    }
    const timeline = resolveTimeline(opened.scene);
    const rasters = loadLayerRasters(opened.scene);
    const finalHash = createHash('sha256')
      .update(renderFrameToBitmap(timeline, timeline.durationFrames, rasters).data)
      .digest('hex');
    const midHash = createHash('sha256')
      .update(renderFrameToBitmap(timeline, Math.floor(timeline.durationFrames / 2), rasters).data)
      .digest('hex');
    assert.equal(finalHash, row.final, `${row.rel} final`);
    assert.equal(midHash, row.mid, `${row.rel} mid`);
  }
});

test('identity transform (opacity 100, no flip) matches a layer with no transform field', () => {
  const src = mkdtempSync(join(tmpdir(), 'layer-identity-src-'));
  try {
    const opened = writeTransformHandoff(src);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    const scene = remasterScene(opened.scene, 'scn_id', 'Identity');
    const session = new ProjectSession();
    assert.equal(session.create('prj_id', 'Identity', [{ scene, approval: approve(scene) }]).ok, true);
    const plain = session.project.scenes[0].scene;
    const plainTl = resolveTimeline(plain);
    const plainFrame = renderFrameToBitmap(plainTl, plainTl.durationFrames, loadLayerRasters(plain));

    assert.equal(session.setLayerOpacity('scn_id', 'lyr_mark', 40).ok, true);
    assert.equal(session.setLayerOpacity('scn_id', 'lyr_mark', 100).ok, true);
    assert.equal(session.setLayerFlip('scn_id', 'lyr_mark', true, false).ok, true);
    assert.equal(session.setLayerFlip('scn_id', 'lyr_mark', false, false).ok, true);
    const again = session.project.scenes[0].scene;
    assert.equal(again.layers[0].transform, undefined);
    const againTl = resolveTimeline(again);
    const againFrame = renderFrameToBitmap(againTl, againTl.durationFrames, loadLayerRasters(again));
    assert.equal(rawFrameSha256(againFrame), rawFrameSha256(plainFrame));
  } finally {
    cleanup(src);
  }
});
