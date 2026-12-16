import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSession, loadProject, remasterScene, saveProject } from './index.js';
import { objectsScene } from './testing/pen-wait-scenes.js';
import { setObjectCue, setObjectReveal } from './cues.js';
import { applyTimelineDrag, timelineDragTargets } from './timeline-drag.js';

function fixture(run) {
  const dir = mkdtempSync(join(tmpdir(), 'timeline-drag-'));
  try {
    const art = objectsScene(dir, [{ id: 'lyr_a', name: 'Outline', ticks: 100 }, { id: 'lyr_b', name: 'Details', ticks: 100 }]);
    const session = new ProjectSession();
    const entries = Array.from({ length: 4 }, (_, i) => ({
      scene: remasterScene(art, 'scn_00' + (i + 1), 'Scene ' + (i + 1)), cueTicks: i * 12000,
    }));
    assert.equal(session.create('cut', 'Cut', entries).ok, true);
    for (const entry of session.project.scenes) {
      const hold = 12000 - entry.timing.durationTicks;
      assert.ok(hold > 0);
      assert.equal(session.setSceneHold(entry.scene.id, hold).ok, true);
    }
    run(session, dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
function target(project, kind, sceneId, layerId) {
  const t = timelineDragTargets(project).find((row) => row.kind === kind && row.sceneId === sceneId && row.layerId === layerId);
  assert.ok(t, 'Expected an editable ' + kind);
  return t;
}
function request(t, ticks) {
  return { kind: t.kind, sceneId: t.sceneId, ...(t.layerId ? { layerId: t.layerId } : {}), ticks };
}

test('moving a scene boundary changes only its two neighbors and survives reopening', () => fixture((session, dir) => {
  const before = session.project;
  const t = target(before, 'scene-boundary', 'scn_003');
  const result = session.applyTimelineDrag(request(t, t.value + 120));
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const after = session.project;
  assert.deepEqual(after.scenes.map((s) => s.cueTicks), [0, 12000, 24120, 36000]);
  assert.deepEqual(after.scenes.map((s) => s.timing.durationTicks), [12000, 12120, 11880, 12000]);
  assert.deepEqual(after.scenes[0], before.scenes[0]);
  assert.deepEqual(after.scenes[3], before.scenes[3]);
  assert.deepEqual(after.scenes[1].timing.strokes, before.scenes[1].timing.strokes);
  assert.deepEqual(after.scenes[2].timing.strokes, before.scenes[2].timing.strokes);
  assert.equal(session.save(join(dir, 'saved')).ok, true);
  const reopened = loadProject(join(dir, 'saved'));
  assert.equal(reopened.ok, true, JSON.stringify(reopened.errors));
  assert.deepEqual(reopened.project.scenes.map((s) => [s.cueTicks, s.timing.durationTicks]),
    after.scenes.map((s) => [s.cueTicks, s.timing.durationTicks]));
}));

test('the scene edge stops at the last drawing and the final edge changes only the tail', () => fixture((session) => {
  const before = session.project;
  const boundary = target(before, 'scene-boundary', 'scn_003');
  assert.match(boundary.minName, /Outline|Details/);
  const refused = applyTimelineDrag(before, request(boundary, boundary.min - 20));
  assert.equal(refused.ok, false);
  assert.match(refused.errors[0].message, /cut off/);
  const end = target(before, 'scene-end', 'scn_004');
  assert.equal(session.applyTimelineDrag(request(end, end.value + 600)).ok, true);
  assert.deepEqual(session.project.scenes.slice(0, 3), before.scenes.slice(0, 3));
  assert.equal(session.project.scenes[3].timing.durationTicks, 12600);
  assert.deepEqual(session.project.scenes[3].timing.strokes, before.scenes[3].timing.strokes);
}));

test('layer start and drawing length retain other layers and the scene end after saving', () => fixture((session, dir) => {
  const before = session.project;
  const start = target(before, 'layer-start', 'scn_002', 'lyr_a');
  assert.equal(session.applyTimelineDrag(request(start, start.value + 120)).ok, true);
  const middle = session.project;
  assert.equal(middle.scenes[1].objectCues.find((c) => c.layerId === 'lyr_a').cueTicks,
    before.scenes[1].objectCues.find((c) => c.layerId === 'lyr_a').cueTicks + 120);
  const other = (s) => s.timing.strokes.filter((p) => p.pathId === 'pth_lyr_b');
  assert.deepEqual(other(middle.scenes[1]), other(before.scenes[1]));
  assert.equal(middle.scenes[1].timing.durationTicks, 12000);
  const duration = target(middle, 'layer-duration', 'scn_002', 'lyr_a');
  const value = Math.max(duration.min, duration.value) + 120;
  assert.ok(value <= duration.max);
  assert.equal(session.applyTimelineDrag(request(duration, value)).ok, true);
  assert.deepEqual(other(session.project.scenes[1]), other(before.scenes[1]));
  assert.equal(session.project.scenes[1].timing.durationTicks, 12000);
  assert.equal(session.save(join(dir, 'saved')).ok, true);
  const reopened = loadProject(join(dir, 'saved'));
  assert.equal(reopened.ok, true, JSON.stringify(reopened.errors));
  const saved = reopened.project.scenes[1].objectCues.find((c) => c.layerId === 'lyr_a');
  assert.equal(saved.drawDurationTicks, value);
  assert.equal(saved.cueTicks, middle.scenes[1].objectCues.find((c) => c.layerId === 'lyr_a').cueTicks);
}));

test('unchanged and invalid drags leave the project untouched', () => fixture((session) => {
  const before = session.project;
  const t = target(before, 'layer-duration', 'scn_001', 'lyr_a');
  const same = applyTimelineDrag(before, request(t, t.value));
  assert.equal(same.ok, true);
  assert.equal(same.project, before);
  for (const ticks of [t.min - 20, t.max + 20, t.min + 1]) {
    assert.equal(applyTimelineDrag(before, request(t, ticks)).ok, false);
  }
  assert.equal(session.project, before);
}));


test('instant artwork can start on the last visible frame but never beyond the scene', () => fixture((session, dir) => {
  const art = session.project.scenes[0].scene;
  const staticArt = { ...art, id: 'scn_static', paths: [], drawOrder: [] };
  const still = new ProjectSession();
  assert.equal(still.create('still', 'Still', [{ scene: staticArt, holdTicks: 6000 }]).ok, true);
  const t = target(still.project, 'layer-start', 'scn_static', 'lyr_a');
  assert.equal(t.max, 5980);
  assert.equal(still.applyTimelineDrag(request(t, t.max)).ok, true);
  assert.equal(still.project.scenes[0].objectCues.find((c) => c.layerId === 'lyr_a').visibleFromTicks, 5980);
  assert.equal(applyTimelineDrag(still.project, request(t, 6000)).ok, false);
  assert.equal(still.save(join(dir, 'still')).ok, true);
  assert.equal(loadProject(join(dir, 'still')).project.scenes[0].objectCues.find((c) => c.layerId === 'lyr_a').visibleFromTicks, 5980);
}));

test('scene edges preserve pathless reveals and name the layer still appearing', () => fixture((session, dir) => {
  const art = session.project.scenes[0].scene;
  const still = new ProjectSession();
  assert.equal(still.create('still', 'Still', [
    { scene: { ...art, id: 'scn_a', paths: [], drawOrder: [] }, holdTicks: 6000 },
    { scene: { ...art, id: 'scn_b', paths: [], drawOrder: [] }, cueTicks: 6000, holdTicks: 6000 },
  ]).ok, true);
  let project = still.project;
  for (const id of ['scn_a', 'scn_b']) {
    const faded = setObjectReveal(project, id, 'lyr_a', { mode: 'fade', durationTicks: 2400 });
    assert.equal(faded.ok, true);
    project = faded.project;
  }
  const boundary = target(project, 'scene-boundary', 'scn_b');
  assert.equal(boundary.min, 2400);
  assert.equal(boundary.minName, 'Outline');
  assert.equal(boundary.max, 9600);
  assert.equal(applyTimelineDrag(project, request(boundary, 2380)).ok, false);
  const moved = applyTimelineDrag(project, request(boundary, 2400));
  assert.equal(moved.ok, true);
  assert.deepEqual(moved.project.scenes.map((s) => [s.cueTicks, s.timing.durationTicks]), [[0, 2400], [2400, 9600]]);
  const end = target(moved.project, 'scene-end', 'scn_b');
  assert.equal(end.min, 4800);
  assert.equal(end.offset, 2400, 'pause is measured from the authored stroke end');
  assert.equal(end.minName, 'Outline');
  const shortened = applyTimelineDrag(moved.project, request(end, end.min));
  assert.equal(shortened.ok, true);
  assert.equal(saveProject(join(dir, 'saved'), shortened.project).ok, true);
  const reopened = loadProject(join(dir, 'saved'));
  assert.equal(reopened.ok, true, JSON.stringify(reopened.errors));
  assert.deepEqual(reopened.project.scenes.map((s) => [s.cueTicks, s.timing.durationTicks]), [[0, 2400], [2400, 2400]]);
}));

test('a pathless draw layer follows its visible time even with an older cue', () => fixture((session, dir) => {
  const art = session.project.scenes[0].scene;
  const still = new ProjectSession();
  assert.equal(still.create('still', 'Still', [{ scene: { ...art, id: 'scn_a', paths: [], drawOrder: [] }, holdTicks: 6000 }]).ok, true);
  const cued = setObjectCue(still.project, 'scn_a', 'lyr_a', 1200);
  assert.equal(cued.ok, true);
  const initial = target(cued.project, 'layer-start', 'scn_a', 'lyr_a');
  assert.equal(initial.value, 0);
  const moved = applyTimelineDrag(cued.project, request(initial, 1200));
  assert.equal(moved.ok, true);
  const back = target(moved.project, 'layer-start', 'scn_a', 'lyr_a');
  assert.equal(back.value, 1200);
  const restored = applyTimelineDrag(moved.project, request(back, 0));
  assert.equal(restored.ok, true);
  assert.equal(target(restored.project, 'layer-start', 'scn_a', 'lyr_a').value, 0);
  assert.equal(saveProject(join(dir, 'saved'), restored.project).ok, true);
  assert.equal(target(loadProject(join(dir, 'saved')).project, 'layer-start', 'scn_a', 'lyr_a').value, 0);
}));
