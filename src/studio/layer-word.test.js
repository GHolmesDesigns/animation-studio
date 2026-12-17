// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { objectsScene, sessionWithWords } from '../project/testing/pen-wait-scenes.js';
import { createStudioServer } from './http.js';
import { clearStudioProjectCache } from './projects.js';
import { sceneTimingView } from '../../studio/scene-timing.js';
import { buildTimelineModel } from '../../studio/timeline.js';
import { panelFieldValue } from '../../studio/selected-item-panel.js';

/** @param {string} root */
function fingerprint(root) {
  const hash = createHash('sha256');
  /** @param {string} dir */
  function visit(dir) {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) visit(path);
      else {
        hash.update(relative(root, path) + '\\0');
        hash.update(readFileSync(path));
        hash.update('\\0');
      }
    }
  }
  visit(root);
  return hash.digest('hex');
}

test('opening and restoring a moved picked word keeps links and records one Undo', async () => {
  const root = mkdtempSync(join(tmpdir(), 'layer-word-'));
  let studio;
  try {
    const scene = objectsScene(join(root, 'art'), [
      { id: 'lyr_a', name: 'A', ticks: 40 }, { id: 'lyr_b', name: 'B', ticks: 40 },
    ], { sceneId: 'scn_a' });
    const session = sessionWithWords(join(root, 'source'), [
      { text: 'First', startTicks: 0, endTicks: 400 },
      { text: 'second', startTicks: 600, endTicks: 800 },
    ], [{ scene }]);
    assert.equal(session.setSceneHold('scn_a', 1800).ok, true);
    assert.equal(session.setObjectCue('scn_a', 'lyr_a', 600).ok, true);
    assert.equal(session.setObjectAnchor('scn_a', 'lyr_a', 1, { picked: true }).ok, true);
    assert.equal(session.setObjectAnchor('scn_a', 'lyr_b', 1).ok, true);
    const directory = join(root, 'projects', 'cut');
    assert.equal(session.save(directory).ok, true);
    const read = () => readFileSync(join(directory, 'project.json'));
    const original = read();
    const originalTree = fingerprint(directory);
    studio = createStudioServer({ host: '127.0.0.1', port: 0, projectsDir: join(root, 'projects'),
      handPath: null, handDir: join(root, 'no-hand') });
    const { port } = await studio.listen({ port: 0 });
    const base = 'http://127.0.0.1:' + port + '/api/projects/cut';
    const getView = async () => sceneTimingView((await (await fetch(base)).json()).project);
    const history = async () => (await (await fetch(base + '/history')).json()).undoCount;
    const post = (path, body) => fetch(base + path, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const opened = await getView();
    assert.deepEqual(buildTimelineModel(opened, 'scn_a').layers.map((layer) => layer.warning), [null, null]);
    assert.deepEqual(read(), original);
    assert.equal(await history(), 0);
    assert.equal(fingerprint(directory), originalTree, 'Opening must leave every project file unchanged');
    const move = await post('/timing/timeline-drag', { kind: 'layer-start', sceneId: 'scn_a', layerId: 'lyr_a', ticks: 900 });
    assert.equal(move.status, 200, await move.clone().text());
    const moved = await getView();
    const warnings = buildTimelineModel(moved, 'scn_a').layers.filter((layer) => layer.warning);
    assert.deepEqual(warnings.map((layer) => layer.id), ['lyr_a']);
    assert.equal(panelFieldValue(moved, { field: 'layer-anchor', sceneId: 'scn_a', layerId: 'lyr_a', raw: '' }), 'was:1');
    const beforeRestore = read();
    const restore = await post('/timing/timeline-drag', { kind: 'layer-start', sceneId: 'scn_a', layerId: 'lyr_a', ticks: warnings[0].wordTicks });
    assert.equal(restore.status, 200, await restore.clone().text());
    const restored = await getView();
    assert.deepEqual(buildTimelineModel(restored, 'scn_a').layers.map((layer) => layer.warning), [null, null]);
    assert.equal(panelFieldValue(restored, { field: 'layer-anchor', sceneId: 'scn_a', layerId: 'lyr_a', raw: '' }), '1');
    assert.equal(JSON.parse(read()).scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_a').anchorPicked, true);
    assert.equal(await history(), 2);
    assert.equal((await post('/history/undo', {})).status, 200);
    assert.deepEqual(read(), beforeRestore);
    assert.equal(await history(), 1);
  } finally {
    if (studio) await studio.close();
    clearStudioProjectCache();
    rmSync(root, { recursive: true, force: true });
  }
});
