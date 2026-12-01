import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPreparedScene } from '../scene/import-prepared-scene.js';
import { loadLayerRasters } from '../scene/layer-rasters.js';
import { renderFrameToBitmap } from '../scene/render-frame.js';
import { resolveTimeline } from '../scene/timeline.js';
import { SUPPORTED_SCHEMA_VERSION } from '../scene/handoff-schema.js';
import {
  ProjectSession, composeExportFrame, rawFrameSha256, remasterScene,
} from './index.js';
import { openProjectPreview } from './preview.js';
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
 * @param {string} directory
 * @returns {import('../scene/import-prepared-scene.js').ImportResult}
 */
function writeTranslateHandoff(directory) {
  const w = 320;
  const h = 180;
  const layerW = 120;
  const layerH = 80;
  const layerX = 50;
  const layerY = 40;
  mkdirSync(join(directory, 'layers'), { recursive: true });
  const ref = new Uint8Array(w * h * 4);
  ref.fill(255);
  ref[3] = 255;
  writeFileSync(join(directory, 'reference.png'), encodePng(ref, w, h));
  const layer = new Uint8Array(layerW * layerH * 4);
  layer.fill(0);
  layer[3] = 255;
  writeFileSync(join(directory, 'layers', 'cards.png'), encodePng(layer, layerW, layerH));
  writeFileSync(join(directory, 'handoff.json'), JSON.stringify({
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    sceneId: 'scn_translate_src',
    name: 'Translate',
    canvas: { width: w, height: h },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: [{
      id: 'lyr_cards',
      name: 'Cards',
      kind: 'raster',
      file: 'layers/cards.png',
      bounds: { x: layerX, y: layerY, width: layerW, height: layerH },
      offsetX: 0,
      offsetY: 0,
    }],
    paths: [{
      id: 'pth_card_a_outline',
      layerId: 'lyr_cards',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: [[70, 60], [110, 60]],
    }],
    drawOrder: ['pth_card_a_outline'],
  }));
  return importPreparedScene(directory);
}

test('setLayerTranslate moves bounds and paths, persists offset, and refuses locked layers', () => {
  const src = mkdtempSync(join(tmpdir(), 'layer-translate-src-'));
  try {
    const opened = writeTranslateHandoff(src);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    const scene = remasterScene(opened.scene, 'scn_translate', 'Translate');
    const mark = scene.layers.find((l) => l.id === 'lyr_cards');
    assert.ok(mark);
    const pathBefore = scene.paths.find((p) => p.id === 'pth_card_a_outline');
    assert.ok(pathBefore);
    const session = new ProjectSession();
    assert.equal(session.create('prj_translate', 'Translate', [{ scene, approval: approve(scene) }]).ok, true);
    assert.equal(session.setLayerLocked('scn_translate', 'lyr_cards', true).ok, true);
    const blocked = session.setLayerTranslate('scn_translate', 'lyr_cards', -4, 0);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.errors[0].code, 'layer.locked');
    assert.equal(session.setLayerLocked('scn_translate', 'lyr_cards', false).ok, true);
    const moved = session.setLayerTranslate('scn_translate', 'lyr_cards', -8, -4);
    assert.equal(moved.ok, true, JSON.stringify(moved.errors));
    const row = session.project?.scenes[0];
    assert.ok(row);
    const layer = row.scene.layers.find((l) => l.id === 'lyr_cards');
    assert.ok(layer);
    assert.equal(layer.offsetX, -8);
    assert.equal(layer.offsetY, -4);
    assert.equal(layer.bounds.x, mark.bounds.x - 8);
    assert.equal(layer.bounds.y, mark.bounds.y - 4);
    const pathAfter = row.scene.paths.find((p) => p.id === pathBefore.id);
    assert.ok(pathAfter);
    assert.equal(pathAfter.points[0][0] - pathBefore.points[0][0], -8);
    assert.equal(pathAfter.points[0][1] - pathBefore.points[0][1], -4);

    const dir = mkdtempSync(join(tmpdir(), 'layer-translate-'));
    try {
      assert.equal(session.save(dir).ok, true);
      const handoff = JSON.parse(readFileSync(join(dir, 'scenes', 'scn_translate', 'handoff.json'), 'utf8'));
      assert.equal(handoff.schemaVersion, SUPPORTED_SCHEMA_VERSION);
      const saved = handoff.layers.find((l) => l.id === 'lyr_cards');
      assert.equal(saved.offsetX, -8);
      assert.equal(saved.offsetY, -4);
      const reopened = new ProjectSession();
      assert.equal(reopened.open(dir).ok, true);
      const again = reopened.project?.scenes[0].scene.layers.find((l) => l.id === 'lyr_cards');
      assert.ok(again);
      assert.equal(again.offsetX, -8);
      assert.equal(again.offsetY, -4);
    } finally {
      cleanup(dir);
    }
  } finally {
    cleanup(src);
  }
});

test('preview frame N and export frame N match after translating a layer', () => {
  const src = mkdtempSync(join(tmpdir(), 'layer-translate-shift-'));
  try {
    const opened = writeTranslateHandoff(src);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    const scene = remasterScene(opened.scene, 'scn_shift', 'Shift');
    const timeline = resolveTimeline(scene);
    const beforeStill = renderFrameToBitmap(timeline, timeline.durationFrames, loadLayerRasters(scene));
    const session = new ProjectSession();
    assert.equal(session.create('prj_shift', 'Shift', [{ scene, approval: approve(scene) }]).ok, true);
    assert.equal(session.setLayerTranslate('scn_shift', 'lyr_cards', -12, -6).ok, true);
    const project = session.project;
    assert.ok(project);
    const frame = 0;
    const preview = openProjectPreview(project, 'scn_shift');
    assert.equal(preview.ok, true);
    preview.preview.seek(frame);
    const previewBitmap = preview.preview.render();
    assert.ok(previewBitmap);
    const savedDir = mkdtempSync(join(tmpdir(), 'layer-translate-freeze-'));
    assert.equal(session.save(savedDir).ok, true);
    const frozen = session.freeze('shift');
    assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
    const exported = composeExportFrame(frozen.snapshot, frame);
    assert.equal(rawFrameSha256(previewBitmap), rawFrameSha256(exported.source));
    const afterScene = project.scenes[0].scene;
    const afterStill = renderFrameToBitmap(resolveTimeline(afterScene), frame, loadLayerRasters(afterScene));
    assert.notEqual(Buffer.from(beforeStill.data).compare(Buffer.from(afterStill.data)), 0);
    cleanup(savedDir);
  } finally {
    cleanup(src);
  }
});

test('invalid translate requests leave saved project bytes unchanged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'layer-translate-refuse-'));
  try {
    const w = 64;
    const h = 64;
    const handoffDir = join(dir, 'handoff');
    mkdirSync(join(handoffDir, 'layers'), { recursive: true });
    const png = new Uint8Array(w * h * 4);
    png.fill(0);
    png[3] = 255;
    writeFileSync(join(handoffDir, 'reference.png'), encodePng(png, w, h));
    writeFileSync(join(handoffDir, 'layers', 'mark.png'), encodePng(png, w, h));
    writeFileSync(join(handoffDir, 'handoff.json'), JSON.stringify({
      schemaVersion: 4,
      sceneId: 'scn_mini',
      name: 'Mini',
      canvas: { width: w, height: h },
      colorRoles: { 'ink.primary': '#111111' },
      reference: { file: 'reference.png' },
      layers: [{
        id: 'lyr_mark',
        name: 'Mark',
        file: 'layers/mark.png',
        bounds: { x: 0, y: 0, width: w, height: h },
        offsetX: 0,
        offsetY: 0,
      }],
      paths: [{
        id: 'pth_mark',
        layerId: 'lyr_mark',
        type: 'polyline',
        pass: 'ink',
        colorRole: 'ink.primary',
        points: [[4, 4], [20, 20]],
      }],
      drawOrder: ['pth_mark'],
    }));
    const imported = importPreparedScene(handoffDir);
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    const scene = remasterScene(imported.scene, 'scn_mini', 'Mini');
    const session = new ProjectSession();
    assert.equal(session.create('prj_mini', 'Mini', [{ scene, approval: approve(scene) }]).ok, true);
    assert.equal(session.save(dir).ok, true);
    const before = readFileSync(join(dir, 'project.json'));
    const bad = session.setLayerTranslate('scn_mini', 'lyr_missing', 1, 0);
    assert.equal(bad.ok, false);
    assert.equal(bad.errors[0].code, 'layer.unknown');
    assert.equal(readFileSync(join(dir, 'project.json')).compare(before), 0);
    const out = session.setLayerTranslate('scn_mini', 'lyr_mark', -10, 0);
    assert.equal(out.ok, false);
    assert.equal(out.errors[0].code, 'layer.out-of-bounds');
    assert.equal(readFileSync(join(dir, 'project.json')).compare(before), 0);
  } finally {
    cleanup(dir);
  }
});