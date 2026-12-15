// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pacedLiftTicks } from './draw-duration.js';
import { objectsScene, sessionWithWords } from './testing/pen-wait-scenes.js';

test('a narration anchor fits on the last tick and reports a one-tick shortage without changing the saved scene', () => {
  const dir = mkdtempSync(join(tmpdir(), 'narration-boundary-'));
  try {
    const scene = objectsScene(dir, [{ id: 'lyr_24', name: '24', ticks: 1034 }]);
    const session = sessionWithWords(dir, [{ text: 'draw', startTicks: 5000 }], [{ scene }]);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_24', 0).ok, true);
    const saved = join(dir, 'saved');
    assert.equal(session.save(saved).ok, true);
    const diskBefore = readFileSync(join(saved, 'project.json'), 'utf8');
    const before = session.project;
    const refused = session.fitSceneDrawWindow('scn_wait', 6033);
    assert.equal(refused.ok, false);
    if (refused.ok) return;
    const error = refused.errors[0];
    assert.equal(error.code, 'anchor.too-short');
    assert.equal(error.minimumTicks, 1034);
    assert.equal(error.availableTicks, 1033);
    assert.match(error.message, /lyr_24 needs .*1034 ticks required, 1033 ticks available/);
    assert.equal(session.project, before);
    assert.equal(readFileSync(join(saved, 'project.json'), 'utf8'), diskBefore);
    assert.equal(session.project?.scenes[0].objectCues[0].reveal.mode, 'draw');

    const fitted = session.fitSceneDrawWindow('scn_wait', 6034);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const stroke = session.project?.scenes[0].timeline.strokes.find((s) => s.layerId === 'lyr_24');
    assert.ok(stroke);
    assert.equal(stroke.startTicks, 5000);
    assert.equal(stroke.endTicks, 6034);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a word arriving during the final lift waits until the pen can start the next drawing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'narration-lift-boundary-'));
  try {
    const scene = objectsScene(dir, [
      { id: 'lyr_a', name: 'A', ticks: 100 },
      { id: 'lyr_b', name: 'B', ticks: 100 },
    ]);
    const a = scene.paths.find((path) => path.layerId === 'lyr_a');
    const b = scene.paths.find((path) => path.layerId === 'lyr_b');
    assert.ok(a && b);
    const lift = pacedLiftTicks(a.points[a.points.length - 1], b.points[0]);
    assert.ok(lift > 0);
    const session = sessionWithWords(dir, [
      { text: 'first', startTicks: 0 },
      { text: 'second', startTicks: 100 + lift - 1 },
    ], [{ scene }]);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_a', 0).ok, true);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_b', 1).ok, true);
    const fitted = session.fitSceneDrawWindow('scn_wait', 6000);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const strokes = session.project?.scenes[0].timeline.strokes;
    const first = strokes?.find((stroke) => stroke.layerId === 'lyr_a');
    const second = strokes?.find((stroke) => stroke.layerId === 'lyr_b');
    assert.ok(first && second);
    assert.equal(first.endTicks, 100);
    assert.equal(second.startTicks, first.endTicks + lift);
    assert.equal(fitted.waits?.[0].waitTicks, 1);

    const exact = sessionWithWords(join(dir, 'exact'), [
      { text: 'first', startTicks: 0 },
      { text: 'second', startTicks: 100 + lift },
    ], [{ scene }]);
    assert.equal(exact.setObjectAnchor('scn_wait', 'lyr_a', 0).ok, true);
    assert.equal(exact.setObjectAnchor('scn_wait', 'lyr_b', 1).ok, true);
    const exactFit = exact.fitSceneDrawWindow('scn_wait', 6000);
    assert.equal(exactFit.ok, true, JSON.stringify(exactFit.errors));
    const exactStrokes = exact.project?.scenes[0].timeline.strokes;
    assert.equal(exactStrokes?.find((stroke) => stroke.layerId === 'lyr_a')?.endTicks, 100);
    assert.equal(exactStrokes?.find((stroke) => stroke.layerId === 'lyr_b')?.startTicks, 100 + lift);
    assert.deepEqual(exactFit.waits, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
