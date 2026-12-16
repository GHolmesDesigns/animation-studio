import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { ProjectSession, loadProject, remasterScene, fitSceneDrawWindow } from './index.js';
import { writeBlankSceneHandoff } from '../scene/blank-scene.js';
import { importPreparedScene } from '../scene/import-prepared-scene.js';
import { sceneSequenceIssue, placeScenesOneAfterAnother } from './scene-sequence.js';
import { frameState } from '../scene/timeline.js';

const SECOND = 600;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
function fixture(run) {
  const dir = mkdtempSync(join(tmpdir(), 'scene-sequence-'));
  try {
    const blank = writeBlankSceneHandoff(join(dir, 'source'), 'scn_001', 'Scene 1');
    assert.equal(blank.ok, true);
    const session = new ProjectSession();
    assert.equal(session.create('sequence', 'Sequence', [{ scene: blank.scene, holdTicks: 6 * SECOND }]).ok, true);
    run(session, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
function artwork() {
  const imported = importPreparedScene(join(root, 'fixtures', 'prepared-scene'));
  assert.equal(imported.ok, true);
  return remasterScene(imported.scene, 'scn_001', 'Scene 1');
}

test('new scenes follow the video and duplication shifts only following scenes', () => fixture((session, dir) => {
  for (let i = 0; i < 3; i += 1) assert.equal(session.addBlankScene().ok, true);
  assert.deepEqual(session.project.scenes.map(s => s.cueTicks), [0, 6, 12, 18].map(n => n * SECOND));
  assert.deepEqual(session.project.scenes.map(s => s.timing.durationTicks), Array(4).fill(6 * SECOND));
  assert.equal(session.duplicateScene('scn_002').ok, true);
  assert.deepEqual(session.project.scenes.map(s => s.cueTicks), [0, 6, 12, 18, 24].map(n => n * SECOND));
  assert.equal(sceneSequenceIssue(session.project), null);
  assert.equal(session.save(join(dir, 'saved')).ok, true);
  const opened = loadProject(join(dir, 'saved'));
  assert.equal(opened.ok, true);
  assert.deepEqual(opened.project.scenes.map(s => s.cueTicks), [0, 6, 12, 18, 24].map(n => n * SECOND));
}));

test('overlap and reordered scenes are offered without changing the input', () => fixture((session, dir) => {
  session.addBlankScene();
  session.addBlankScene();
  session.setSceneCue('scn_002', 0);
  assert.equal(session.save(join(dir, 'saved')).ok, true);
  const before = loadProject(join(dir, 'saved')).project;
  assert.ok(sceneSequenceIssue(before));
  const placed = placeScenesOneAfterAnother(before);
  assert.equal(placed.ok, true);
  assert.deepEqual(placed.project.scenes.map(s => s.cueTicks), [0, 6, 12].map(n => n * SECOND));
  assert.deepEqual(before.scenes.map(s => s.cueTicks), [0, 0, 12 * SECOND]);
  assert.equal(sceneSequenceIssue(placed.project), null);
  session.reorderScenes(['scn_003', 'scn_001', 'scn_002']);
  assert.ok(sceneSequenceIssue(session.project));
}));

test('tracing an untimed scene fits the shortest accepted window and moves later scenes', () => fixture((session, dir) => {
  session.addBlankScene();
  const previous = session.project.scenes[0];
  assert.equal(session.revise('scn_001', artwork()).ok, true);
  const result = session.sequenceAfterTrace(previous);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const duration = session.project.scenes[0].timing.durationTicks;
  assert.ok(duration >= 6 * SECOND && duration <= 30 * SECOND && duration % SECOND === 0);
  assert.equal(session.project.scenes[1].cueTicks, duration);
  if (duration > 6 * SECOND) {
    const prior = fitSceneDrawWindow(session.project, 'scn_001', duration - SECOND);
    assert.equal(prior.ok, false);
    assert.equal(prior.errors[0].code, 'duration.too-dense');
  }
  assert.equal(session.save(join(dir, 'saved')).ok, true);
  const reopened = loadProject(join(dir, 'saved'));
  assert.equal(reopened.project.scenes[0].timing.durationTicks, duration);
  assert.equal(reopened.project.scenes[1].cueTicks, duration);
}));

test('a scene too dense for thirty seconds retains its drawing time and names the refusal', (t) => fixture((session) => {
  session.addBlankScene();
  const previous = session.project.scenes[0];
  const scene = artwork();
  const path = scene.paths[0];
  const points = Array.from({ length: 1000 }, (_, i) => i % 2 ? [500, 250] : [1, 1]);
  const dense = { ...scene, paths: scene.paths.map(p => p.id === path.id ? { ...p, points } : p) };
  assert.equal(session.revise('scn_001', dense).ok, true);
  const start = performance.now();
  const result = session.sequenceAfterTrace(previous);
  t.diagnostic('Dense trace placement: ' + (performance.now() - start).toFixed(1) + ' ms');
  assert.equal(result.ok, true);
  assert.match(result.warning, /Scene 1.*30 s/);
  assert.ok(session.project.scenes[0].timing.durationTicks > 30 * SECOND);
  assert.equal(session.project.scenes[1].cueTicks, session.project.scenes[0].timing.durationTicks);
}));

test('matched scenes keep their timing and preview frames and have no placement offer', () => fixture((session) => {
  assert.equal(session.revise('scn_001', artwork()).ok, true);
  assert.equal(session.setScenePhrase('scn_001', 'First words').ok, true);
  assert.equal(session.addBlankScene().ok, true);
  assert.equal(session.setScenePhrase('scn_002', 'Next words').ok, true);
  const before = session.project;
  assert.equal(sceneSequenceIssue(before), null);
  const placed = placeScenesOneAfterAnother(before);
  assert.equal(placed.ok, true);
  assert.equal(placed.project, before);
  for (const frame of [0, 15, 30]) {
    assert.deepEqual(frameState(placed.project.scenes[0].timeline, frame), frameState(before.scenes[0].timeline, frame));
  }
  assert.equal(session.setSceneCue('scn_002', 0).ok, true);
  const overlapping = session.project;
  const repaired = placeScenesOneAfterAnother(overlapping);
  assert.equal(repaired.ok, true);
  assert.deepEqual(repaired.project.scenes.map(s => s.timing), overlapping.scenes.map(s => s.timing));
  assert.equal(repaired.project.scenes[1].cueTicks, overlapping.scenes[0].timing.durationTicks);
}));

test('placing overlapping scenes preserves hand-set layer starts and the timed scene duration', () => fixture((session) => {
  assert.equal(session.revise('scn_001', artwork()).ok, true);
  assert.equal(session.setSceneHold('scn_001', 0).ok, true);
  const layerId = session.project.scenes[0].objectCues[0].layerId;
  assert.equal(session.setObjectCue('scn_001', layerId, 1200).ok, true);
  assert.equal(session.addBlankScene().ok, true);
  assert.equal(session.setSceneCue('scn_002', 0).ok, true);
  const before = session.project;
  const original = before.scenes[0];
  assert.equal(original.holdTicks, 0);
  assert.equal(original.phrase, null);
  assert.ok(sceneSequenceIssue(before));
  const placed = placeScenesOneAfterAnother(before);
  assert.equal(placed.ok, true);
  assert.deepEqual(placed.project.scenes[0].objectCues, original.objectCues);
  assert.deepEqual(placed.project.scenes[0].timing, original.timing);
  assert.equal(placed.project.scenes[1].cueTicks, original.timing.durationTicks);
}));
