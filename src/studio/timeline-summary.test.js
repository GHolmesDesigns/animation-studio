import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSession } from '../project/index.js';
import { objectsScene } from '../project/testing/pen-wait-scenes.js';
import { studioProjectSummary } from './projects.js';
import { sceneTimingView } from '../../studio/scene-timing.js';
import { buildTimelineModel } from '../../studio/timeline.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { renderStudioPreviewFrame } from './preview.js';

test('the timeline uses actual stroke ends and drawing order in the studio summary', () => {
  const dir = mkdtempSync(join(tmpdir(), 'timeline-summary-'));
  try {
    const original = objectsScene(dir, [
      { id: 'lyr_a', name: 'Outline', ticks: 300 },
      { id: 'lyr_b', name: 'Title', ticks: 600 },
    ]);
    const scene = { ...original, drawOrder: [...original.drawOrder].reverse() };
    const session = new ProjectSession();
    assert.equal(session.create('cut', 'Cut', [{ scene }]).ok, true);
    const entry = session.project.scenes[0];
    const view = sceneTimingView(studioProjectSummary(session.project, 'cut'));
    const model = buildTimelineModel(view, scene.id);
    assert.deepEqual(model.layers.map((layer) => layer.id), ['lyr_b', 'lyr_a']);
    for (const layer of model.layers) {
      const paths = new Set(scene.paths.filter((path) => path.layerId === layer.id).map((path) => path.id));
      const strokes = entry.timing.strokes.filter((stroke) => paths.has(stroke.pathId));
      const end = Math.max(...strokes.map((stroke) => stroke.endTicks));
      const cue = entry.objectCues.find((object) => object.layerId === layer.id);
      assert.equal(layer.start * 20, cue.cueTicks);
      assert.equal(layer.end * 20, end);
      assert.ok(layer.length > 0);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('static raster layers appear at once and pop layers have an instant mark', () => {
  const dir = mkdtempSync(join(tmpdir(), 'timeline-static-'));
  try {
    const original = objectsScene(dir, [{ id: 'lyr_a', name: 'Mark', ticks: 300 }]);
    const layer = { ...original.layers[0], id: 'lyr_static', name: 'Static art', file: 'layers/lyr_static.png', stackIndex: 1 };
    const pixels = new Uint8Array(original.canvas.width * original.canvas.height * 4);
    pixels.set([210, 25, 25, 255], (3 * original.canvas.width + 3) * 4);
    writeFileSync(join(dir, 'src_objects', 'layers', 'lyr_static.png'), encodePng(pixels, original.canvas.width, original.canvas.height));
    const scene = { ...original, layers: [...original.layers, layer] };
    const session = new ProjectSession();
    assert.equal(session.create('static', 'Static', [{ scene }]).ok, true);
    const model = buildTimelineModel(sceneTimingView(studioProjectSummary(session.project, 'static')), scene.id);
    assert.deepEqual(model.layers.map((layer) => layer.id), ['lyr_a', 'lyr_static']);
    assert.equal(model.layers[1].start, 0);
    assert.equal(model.layers[1].length, 0);
    const frame = renderStudioPreviewFrame(session.project, 0, { omitPen: true });
    assert.equal(frame.ok, true);
    assert.deepEqual([...frame.data.slice((3 * frame.width + 3) * 4, (3 * frame.width + 3) * 4 + 4)], [210, 25, 25, 255]);
    assert.equal(session.setObjectVisibleFrom(scene.id, 'lyr_static', 40).ok, true);
    const held = buildTimelineModel(sceneTimingView(studioProjectSummary(session.project, 'static')), scene.id).layers.find((layer) => layer.id === 'lyr_static');
    assert.equal(held.start, 2);
    assert.equal(held.length, 0);
    assert.equal(session.setObjectReveal(scene.id, 'lyr_static', { mode: 'fade', durationTicks: 200 }).ok, true);
    const fade = buildTimelineModel(sceneTimingView(studioProjectSummary(session.project, 'static')), scene.id).layers.find((layer) => layer.id === 'lyr_static');
    assert.equal(fade.start, 2);
    assert.equal(fade.length, 8);
    assert.equal(session.setObjectReveal(scene.id, 'lyr_static', { mode: 'pop', durationTicks: 200 }).ok, true);
    const pop = buildTimelineModel(sceneTimingView(studioProjectSummary(session.project, 'static')), scene.id).layers.find((layer) => layer.id === 'lyr_static');
    assert.equal(pop.length, 0);
    assert.equal(pop.start, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
