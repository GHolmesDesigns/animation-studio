// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { objectsScene, sessionWithWords } from '../project/testing/pen-wait-scenes.js';
import { ProjectSession } from '../project/session.js';
import { penStrokes } from '../scene/pen.js';
import { readStudioHistory, undoStudioEdit, redoStudioEdit } from './history.js';
import { timeStudioToNarration } from './time-to-narration.js';
import { parseTimeToNarrationBody } from './validate.js';

const scenes = [{ sceneId: 'scn_wait', phrase: 'First scene starts' }, { sceneId: 'scn_next', phrase: 'Next scene starts' }];
function fixture(root, wordTick) {
  const first = objectsScene(join(root, 'first'), [{ id: 'lyr_first', name: 'First drawing', ticks: 1000 }]);
  const second = objectsScene(join(root, 'next'), [{ id: 'lyr_next', name: 'Next drawing', ticks: 100 }],
    { sceneId: 'scn_next', name: 'Next scene' });
  const session = sessionWithWords(root, [
    { text: 'First', startTicks: 0 }, { text: 'scene', startTicks: 20 }, { text: 'starts', startTicks: 40 },
    { text: 'drawing', startTicks: wordTick }, { text: 'Next', startTicks: 1620 },
    { text: 'scene', startTicks: 1760 }, { text: 'starts', startTicks: 1960 },
  ], [{ scene: first }, { scene: second }]);
  assert.equal(session.setSceneCue('scn_next', 1200).ok, true);
  assert.equal(session.setObjectAnchor('scn_wait', 'lyr_first', 3, { picked: true }).ok, true);
  const directory = join(root, 'project');
  assert.equal(session.save(directory).ok, true);
  return directory;
}

test('a one-tick short drawing offers a verified next start, accepted as one undoable match', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-near-miss-'));
  try {
    const directory = fixture(root, 401);
    const file = join(directory, 'project.json');
    const before = readFileSync(file);
    const history = readStudioHistory(directory, 100);
    const offered = /** @type {any} */ (await timeStudioToNarration(root, 'project', { scenes }, { nowTicks: 100 }));
    assert.equal(offered.ok, false);
    assert.deepEqual(offered.nearMissProposal, { kind: 'scene-start', sceneId: 'scn_wait', layerId: 'lyr_first',
      nextSceneId: 'scn_next', beforeTicks: 1200, afterTicks: 1220, neededTicks: 500, availableTicks: 499 }, JSON.stringify(offered));
    assert.match(offered.nearMissId, /^[a-f0-9]{64}$/);
    assert.deepEqual(readFileSync(file), before, 'offering does not save');
    assert.deepEqual(readStudioHistory(directory, 100), history, 'offering does not add history');
    const stale = await timeStudioToNarration(root, 'project', { scenes, nearMissId: '0'.repeat(64) }, { nowTicks: 100 });
    assert.equal(stale.ok, false);
    assert.deepEqual(readFileSync(file), before, 'stale acceptance does not save');
    assert.deepEqual(readStudioHistory(directory, 100), history, 'stale acceptance has no history');
    const accepted = await timeStudioToNarration(root, 'project', { scenes, nearMissId: offered.nearMissId }, { nowTicks: 100 });
    assert.equal(accepted.ok, true, JSON.stringify(accepted.ok ? null : accepted.errors));
    const saved = new ProjectSession();
    assert.equal(saved.open(directory).ok, true);
    const next = saved.project.scenes[1];
    assert.equal(next.cueTicks, 1220);
    assert.equal(next.transitionIn, 'wipe');
    const first = Math.min(...penStrokes(next.timeline).map((stroke) => stroke.startTicks)) + next.cueTicks;
    assert.ok(first >= next.cueTicks + 420, 'the wipe and pen lift remain reserved');
    assert.ok(Math.abs(first - 1620) <= 60, 'the opening drawing stays within 100 ms');
    const after = readFileSync(file);
    const steps = readStudioHistory(directory, 100);
    assert.equal(steps.undoCount, 1);
    assert.equal(undoStudioEdit(directory, 100).ok, true);
    assert.deepEqual(readFileSync(file), before, 'one Undo restores the original project bytes');
    assert.equal(redoStudioEdit(directory, 100).ok, true);
    assert.deepEqual(readFileSync(file), after);
    const reopened = new ProjectSession();
    assert.equal(reopened.open(directory).ok, true);
    assert.equal(reopened.project.scenes[1].cueTicks, 1220);
    const repeated = /** @type {any} */ (await timeStudioToNarration(root, 'project', { scenes }, { nowTicks: 100 }));
    assert.equal(repeated.ok, true, JSON.stringify(repeated));
    assert.equal(repeated.nearMissProposal, undefined);
    assert.deepEqual(readFileSync(file), after, 'repeating Match retains the accepted timing');
    assert.deepEqual(readStudioHistory(directory, 100), steps, 'repeating Match adds no Undo step');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('an exact fit uses the normal match and a frame short has no offer or write', async () => {
  for (const [tick, succeeds] of [[400, true], [420, false]]) {
    const root = mkdtempSync(join(tmpdir(), 'studio-near-boundary-'));
    try {
      const directory = fixture(root, tick);
      const file = join(directory, 'project.json');
      const before = readFileSync(file);
      const history = readStudioHistory(directory, 100);
      const result = /** @type {any} */ (await timeStudioToNarration(root, 'project', { scenes }, { nowTicks: 100 }));
      assert.equal(result.ok, succeeds, JSON.stringify(result.ok ? null : result.errors));
      assert.equal(result.nearMissProposal, undefined);
      assert.equal(result.nearMissId, undefined);
      if (!succeeds) {
        assert.deepEqual(readFileSync(file), before);
        assert.deepEqual(readStudioHistory(directory, 100), history);
      } else {
        const session = new ProjectSession();
        assert.equal(session.open(directory).ok, true);
        assert.equal(session.project.scenes[1].cueTicks, 1200);
      }
    } finally { rmSync(root, { recursive: true, force: true }); }
  }
});

test('a changed project invalidates a reviewed offer without writing or adding history', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-near-stale-'));
  try {
    const directory = fixture(root, 419);
    const offered = /** @type {any} */ (await timeStudioToNarration(root, 'project', { scenes }, { nowTicks: 100 }));
    assert.equal(offered.ok, false);
    assert.equal(offered.nearMissProposal.neededTicks - offered.nearMissProposal.availableTicks, 19);
    const edited = new ProjectSession();
    assert.equal(edited.open(directory).ok, true);
    assert.equal(edited.setSceneHold('scn_wait', 20).ok, true);
    assert.equal(edited.save(directory).ok, true);
    const file = join(directory, 'project.json');
    const before = readFileSync(file);
    const history = readStudioHistory(directory, 100);
    const stale = await timeStudioToNarration(root, 'project', { scenes, nearMissId: offered.nearMissId }, { nowTicks: 100 });
    assert.equal(stale.ok, false);
    assert.deepEqual(readFileSync(file), before);
    assert.deepEqual(readStudioHistory(directory, 100), history);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('an invalid full-match trial never offers a change', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-near-invalid-'));
  try {
    const first = objectsScene(join(root, 'first'), [{ id: 'lyr_first', name: 'First drawing', ticks: 1000 }]);
    const second = objectsScene(join(root, 'next'), [{ id: 'lyr_next', name: 'Next drawing', ticks: 600 }],
      { sceneId: 'scn_next', name: 'Next scene' });
    const session = sessionWithWords(root, [
      { text: 'First', startTicks: 0 }, { text: 'scene', startTicks: 20 }, { text: 'starts', startTicks: 40 },
      { text: 'drawing', startTicks: 401 }, { text: 'Next', startTicks: 1620 },
      { text: 'scene', startTicks: 1760 }, { text: 'starts', startTicks: 1960 },
      { text: 'late', startTicks: 11500 }, { text: 'end', startTicks: 11700 },
    ], [{ scene: first }, { scene: second }]);
    assert.equal(session.setSceneCue('scn_next', 1200).ok, true);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_first', 3, { picked: true }).ok, true);
    assert.equal(session.setObjectAnchor('scn_next', 'lyr_next', 7, { picked: true }).ok, true);
    const dir = join(root, 'project');
    assert.equal(session.save(dir).ok, true);
    const file = join(dir, 'project.json'), before = readFileSync(file), history = readStudioHistory(dir, 100);
    const result = /** @type {any} */ (await timeStudioToNarration(root, 'project', { scenes }, { nowTicks: 100 }));
    assert.equal(result.ok, false);
    assert.equal(result.nearMissProposal, undefined);
    assert.equal(result.nearMissId, undefined);
    assert.deepEqual(readFileSync(file), before);
    assert.deepEqual(readStudioHistory(dir, 100), history);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the request accepts only a reviewed near-miss identifier without cuts', () => {
  const id = 'a'.repeat(64);
  assert.deepEqual(parseTimeToNarrationBody({ scenes, nearMissId: id }), { ok: true, body: { scenes, nearMissId: id } });
  for (const body of [
    { scenes, nearMissId: 'invalid' }, { scenes, nearMissId: 42 },
    { scenes, nearMissId: id, cutSceneIds: ['scn_next'], cutProposalId: id },
  ]) assert.equal(parseTimeToNarrationBody(body).ok, false);
});

test('a manually matching scene start cannot authorize other unsaved timing changes', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-near-unreviewed-'));
  try {
    const directory = fixture(root, 401);
    const session = new ProjectSession();
    assert.equal(session.open(directory).ok, true);
    assert.equal(session.setSceneCue('scn_next', 1220).ok, true);
    for (const scene of scenes) assert.equal(session.setScenePhrase(scene.sceneId, scene.phrase).ok, true);
    assert.equal(session.save(directory).ok, true);
    const file = join(directory, 'project.json'), before = readFileSync(file);
    const history = readStudioHistory(directory, 100);
    const result = /** @type {any} */ (await timeStudioToNarration(root, 'project', { scenes }, { nowTicks: 100 }));
    assert.equal(result.ok, false, 'a saved boundary alone does not authorize the remaining edits');
    assert.ok(result.nearMissProposal);
    assert.deepEqual(readFileSync(file), before);
    assert.deepEqual(readStudioHistory(directory, 100), history);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
