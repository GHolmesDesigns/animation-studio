// @ts-check
// Timing saves must reuse unchanged raster analysis across project reloads,
// while keeping the saved document and history identical to a full save.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { syncBuiltinESMExports } from 'node:module';
import zlib from 'node:zlib';
import {
  cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSession, loadProject } from '../project/index.js';
import { objectsScene } from '../project/testing/pen-wait-scenes.js';
import { timelineDragTargets } from '../project/timeline-drag.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { commitStudioHistory, snapshotStudioTree } from './history.js';
import { applyStudioProjectEdit } from './projects.js';

/** @param {(root: string) => void} run */
function fixture(run) {
  const root = mkdtempSync(join(tmpdir(), 'timing-save-'));
  try {
    const scene = objectsScene(root, [{ id: 'lyr_a', name: 'Outline', ticks: 100 }]);
    const session = new ProjectSession();
    assert.equal(session.create('prj_test', 'Timing test', [{ scene }]).ok, true);
    assert.equal(session.save(join(root, 'original')).ok, true);
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** @param {string} directory */
function opened(directory) {
  const result = loadProject(directory);
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error('Project did not open');
  return result.project;
}

test('reopening a timing-only edit reuses raster analysis and changed pixels invalidate it', () => fixture((root) => {
  const directory = join(root, 'original');
  const first = opened(directory);
  const inflate = mock.method(zlib, 'inflateSync');
  syncBuiltinESMExports();
  try {
    const targets = timelineDragTargets(first);
    const initialDecodes = inflate.mock.callCount();
    assert.ok(initialDecodes > 0, 'The initial scene must be analyzed');
    assert.deepEqual(timelineDragTargets(opened(directory)), targets);
    assert.equal(inflate.mock.callCount(), initialDecodes, 'Reopening unchanged scenes must reuse their analysis');

    const scene = first.scenes[0].scene;
    const changedGeometry = {
      ...first,
      scenes: [{ ...first.scenes[0], scene: {
        ...scene,
        paths: scene.paths.map((path) => ({ ...path, points: path.points.map(([x, y]) => [x + 1, y]) })),
      } }],
    };
    timelineDragTargets(changedGeometry);
    const geometryDecodes = inflate.mock.callCount();
    assert.ok(geometryDecodes > initialDecodes, 'Changed geometry must invalidate analysis');

    const layer = scene.layers[0];
    const pixels = new Uint8Array(layer.width * layer.height * 4);
    pixels.fill(255);
    writeFileSync(join(directory, 'scenes', scene.id, ...layer.file.split('/')), encodePng(pixels, layer.width, layer.height));
    timelineDragTargets(opened(directory));
    assert.ok(inflate.mock.callCount() > geometryDecodes, 'Changed raster bytes must invalidate analysis');
  } finally {
    inflate.mock.restore();
    syncBuiltinESMExports();
  }
}));

/** @param {string} directory @returns {string[]} */
function files(directory) {
  const found = [];
  const walk = (/** @type {string} */ path, /** @type {string} */ prefix) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const relative = prefix ? prefix + '/' + entry.name : entry.name;
      if (entry.isDirectory()) walk(join(path, entry.name), relative);
      else found.push(relative);
    }
  };
  walk(directory, '');
  return found.sort();
}

test('timing saves match full saves byte for byte and refusals leave no history', () => fixture((root) => {
  const fast = join(root, 'fast'), full = join(root, 'full');
  cpSync(join(root, 'original'), fast, { recursive: true });
  cpSync(join(root, 'original'), full, { recursive: true });
  const options = { label: 'Set start for Outline', nowTicks: 10 };
  const session = new ProjectSession();
  assert.equal(session.open(full).ok, true);
  const before = snapshotStudioTree(full);
  assert.equal(session.setObjectCue('scn_wait', 'lyr_a', 20).ok, true);
  assert.equal(session.save(full).ok, true);
  assert.equal(commitStudioHistory(full, before, options).ok, true);

  const result = applyStudioProjectEdit(root, 'fast', (s) => s.setObjectCue('scn_wait', 'lyr_a', 20), options);
  assert.equal(result.ok, true);

  const phraseOptions = { label: 'Set opening words for Wait', nowTicks: 11 };
  const phraseBefore = snapshotStudioTree(full);
  assert.equal(session.setScenePhrase('scn_wait', 'A synthetic opening').ok, true);
  assert.equal(session.save(full).ok, true);
  assert.equal(commitStudioHistory(full, phraseBefore, phraseOptions).ok, true);
  assert.equal(applyStudioProjectEdit(root, 'fast', (s) => s.setScenePhrase('scn_wait', 'A synthetic opening'),
    phraseOptions).ok, true);

  const expected = files(full);
  assert.deepEqual(files(fast), expected);
  for (const file of expected) assert.deepEqual(readFileSync(join(fast, file)), readFileSync(join(full, file)), file);

  const refused = applyStudioProjectEdit(root, 'fast', (s) => s.setObjectCue('scn_wait', 'missing', 20), options);
  assert.equal(refused.ok, false);
  assert.deepEqual(files(fast), expected);
  for (const file of expected) assert.deepEqual(readFileSync(join(fast, file)), readFileSync(join(full, file)), file);
  const log = JSON.parse(readFileSync(join(fast, 'history', 'log.json'), 'utf8'));
  assert.equal(log.undo.length, 2, 'Each successful edit produces one Undo step');
}));
