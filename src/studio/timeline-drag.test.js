import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSession, loadProject, remasterScene } from '../project/index.js';
import { objectsScene } from '../project/testing/pen-wait-scenes.js';
import { timelineDragTargets } from '../project/timeline-drag.js';
import { createStudioServer } from './http.js';
import { studioProjectSummary, clearStudioProjectCache } from './projects.js';
import { hashStudioProjectState } from './history.js';
import { parseTimelineDragBody } from './validate.js';

test('drag releases save one reversible edit, while refused and unchanged requests do not write', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-drag-'));
  const projectsDir = join(dir, 'projects');
  let studio;
  try {
    const art = objectsScene(dir, [{ id: 'lyr_a', name: 'Outline', ticks: 100 }, { id: 'lyr_b', name: 'Details', ticks: 100 }]);
    const session = new ProjectSession();
    assert.equal(session.create('cut', 'Cut', Array.from({ length: 3 }, (_, i) => ({
      scene: remasterScene(art, 'scn_00' + (i + 1), 'Scene ' + (i + 1)), cueTicks: i * 12000,
    }))).ok, true);
    for (const scene of session.project.scenes) {
      assert.equal(session.setSceneHold(scene.scene.id, 12000 - scene.timing.durationTicks).ok, true);
    }
    const folder = join(projectsDir, 'cut');
    assert.equal(session.save(folder).ok, true);
    clearStudioProjectCache();
    studio = createStudioServer({ host: '127.0.0.1', port: 0, projectsDir, nowTicks: () => 20 });
    const { port } = await studio.listen({ port: 0 });
    const base = 'http://127.0.0.1:' + port + '/api/projects/cut';
    async function post(path, body) {
      const response = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: await response.json() };
    }
    async function history() { return (await fetch(base + '/history')).json(); }
    let project = loadProject(folder).project;
    for (const [kind, sceneId, layerId] of [
      ['scene-boundary', 'scn_002'], ['scene-end', 'scn_003'],
      ['layer-start', 'scn_002', 'lyr_a'], ['layer-duration', 'scn_002', 'lyr_a'],
    ]) {
      const t = timelineDragTargets(project).find((row) => row.kind === kind && row.sceneId === sceneId && row.layerId === layerId);
      assert.ok(t, kind);
      const body = { kind, sceneId, ...(layerId ? { layerId } : {}), ticks: t.value };
      const before = hashStudioProjectState(folder);
      assert.equal((await post('/timing/timeline-drag', body)).status, 200);
      assert.equal(hashStudioProjectState(folder), before, 'unchanged ' + kind);
      assert.equal((await history()).undoCount, 0);
      const invalid = await post('/timing/timeline-drag', { ...body, ticks: t.min - 20 });
      assert.equal(invalid.status, 400, kind);
      assert.equal(hashStudioProjectState(folder), before, 'refused ' + kind);
      assert.equal((await history()).undoCount, 0);
      const changed = await post('/timing/timeline-drag', { ...body, ticks: t.value + 20 });
      assert.equal(changed.status, 200, JSON.stringify(changed.body));
      const after = hashStudioProjectState(folder);
      assert.notEqual(after, before, kind);
      const reopened = loadProject(folder);
      assert.equal(reopened.ok, true, JSON.stringify(reopened.errors));
      const actual = timelineDragTargets(reopened.project).find((row) => row.kind === kind && row.sceneId === sceneId && row.layerId === layerId);
      assert.equal(actual.value, t.value + 20, kind + ' persisted value');
      assert.equal((await history()).undoCount, 1);
      assert.equal((await post('/history/undo')).status, 200);
      assert.equal(hashStudioProjectState(folder), before, kind + ' undo');
      assert.equal((await history()).undoCount, 0);
      assert.equal((await post('/history/redo')).status, 200);
      assert.equal(hashStudioProjectState(folder), after, kind + ' redo');
      assert.equal((await post('/history/undo')).status, 200);
      project = loadProject(folder).project;
    }
    for (const body of [null, {}, { kind: 'layer-start', sceneId: 'scn_001', ticks: 20 },
      { kind: 'scene-end', sceneId: 'scn_001', ticks: 21 },
      { kind: 'scene-end', sceneId: 'scn_001', ticks: 20, extra: true }]) {
      assert.equal(parseTimelineDragBody(body).ok, false);
    }
  } finally {
    if (studio) await studio.close();
    clearStudioProjectCache();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('summary reports actual pathless draw visibility after a stale cue', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-still-'));
  try {
    const art = objectsScene(dir, [{ id: 'lyr_a', name: 'Still', ticks: 100 }]);
    const session = new ProjectSession();
    assert.equal(session.create('still', 'Still', [{ scene: { ...art, id: 'scn_a', paths: [], drawOrder: [] }, holdTicks: 6000 }]).ok, true);
    assert.equal(session.setObjectCue('scn_a', 'lyr_a', 1200).ok, true);
    const summary = studioProjectSummary(session.project, 'still');
    assert.equal(summary.scenes[0].layers[0].hasPaths, false);
    assert.equal(summary.scenes[0].objectCues[0].drawEndTicks, 0);
    assert.equal(summary.timelineDrag.find((t) => t.kind === 'layer-start').value, 0);
    assert.equal(session.applyTimelineDrag({ kind: 'layer-start', sceneId: 'scn_a', layerId: 'lyr_a', ticks: 1200 }).ok, true);
    assert.equal(studioProjectSummary(session.project, 'still').scenes[0].objectCues[0].drawEndTicks, 1200);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
