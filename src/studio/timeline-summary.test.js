import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSession } from '../project/index.js';
import { objectsScene } from '../project/testing/pen-wait-scenes.js';
import { studioProjectSummary } from './projects.js';
import { sceneTimingView } from '../../studio/scene-timing.js';
import { buildTimelineModel } from '../../studio/timeline.js';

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
