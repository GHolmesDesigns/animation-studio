import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSession, loadProject, saveProject } from './index.js';
import { writeBlankSceneHandoff } from '../scene/blank-scene.js';
import { BLANK_SCENE_HEIGHT, BLANK_SCENE_WIDTH } from '../scene/blank-scene.js';

const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

test('blank scene add, duplicate, delete and reorder persist across save and reopen', () => {
  const root = mkdtempSync(join(tmpdir(), 'scenes-write-'));
  const staging = mkdtempSync(join(tmpdir(), 'scenes-staging-'));
  const projectDir = join(root, 'project');
  try {
    const built = writeBlankSceneHandoff(staging, 'scn_001', 'Scene 1');
    assert.equal(built.ok, true, JSON.stringify(built.errors));
    const session = new ProjectSession();
    assert.equal(session.create('prj_scenes', 'Scenes', [{ scene: built.scene }]).ok, true);
    const added = session.addBlankScene({ name: 'Blank two' });
    assert.equal(added.ok, true, JSON.stringify(added.errors));
    assert.equal(session.project?.scenes.length, 2);
    const second = session.project?.scenes[1];
    assert.ok(second);
    assert.equal(second.scene.layers.length, 0);
    assert.equal(second.scene.canvas.width, BLANK_SCENE_WIDTH);
    assert.equal(second.scene.canvas.height, BLANK_SCENE_HEIGHT);
    assert.equal(second.approval.status, 'unapproved');
    assert.equal(second.cueTicks, 0);
    assert.equal(second.objectCues.length, 0);

    const dup = session.duplicateScene('scn_001');
    assert.equal(dup.ok, true, JSON.stringify(dup.errors));
    assert.equal(session.project?.scenes.length, 3);
    const copy = session.project?.scenes.find((s) => s.scene.name === 'Scene 1 copy');
    assert.ok(copy);
    assert.deepEqual(copy.objectCues, session.project?.scenes[0].objectCues);

    const reordered = session.reorderScenes([
      copy.scene.id,
      second.scene.id,
      'scn_001',
    ]);
    assert.equal(reordered.ok, true, JSON.stringify(reordered.errors));
    assert.deepEqual(session.project?.scenes.map((s) => s.scene.id), [
      copy.scene.id,
      second.scene.id,
      'scn_001',
    ]);

    assert.equal(session.deleteScene(second.scene.id).ok, true);
    assert.equal(session.deleteScene(/** @type {typeof copy} */ (copy).scene.id).ok, true);
    const refused = session.deleteScene('scn_001');
    assert.equal(refused.ok, false);
    assert.equal(refused.errors[0]?.code, 'scene.last');
    assert.equal(session.save(projectDir).ok, true);

    const reopened = loadProject(projectDir);
    assert.equal(reopened.ok, true);
    assert.deepEqual(reopened.project.scenes.map((s) => s.scene.id), ['scn_001']);
    assert.deepEqual(reopened.project.scenes.map((_, i) => i), [0]);
  } finally {
    cleanup(root);
    cleanup(staging);
  }
});

test('createProject refuses an empty scene list', () => {
  const session = new ProjectSession();
  const refused = session.create('prj_empty', 'Empty', []);
  assert.equal(refused.ok, false);
  assert.equal(refused.errors[0]?.code, 'field.missing');
});