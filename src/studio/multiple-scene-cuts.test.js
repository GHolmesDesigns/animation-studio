// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { objectsScene, sessionWithWords } from '../project/testing/pen-wait-scenes.js';
import { ProjectSession } from '../project/session.js';
import { timeStudioToNarration } from './time-to-narration.js';
import { undoStudioEdit } from './history.js';

test('a short gap and a dense preceding drawing offer both cuts only after a complete trial', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-multiple-cuts-'));
  try {
    const first = objectsScene(join(root, 'a'), [{ id: 'lyr_a', name: 'A', ticks: 40 }]);
    const middle = objectsScene(join(root, 'b'), [{ id: 'lyr_b', name: 'B', ticks: 500 }],
      { sceneId: 'scn_middle', name: 'Middle' });
    const last = objectsScene(join(root, 'c'), [{ id: 'lyr_c', name: 'C', ticks: 40 }],
      { sceneId: 'scn_last', name: 'Last' });
    const words = [
      ['First', 0, 100], ['scene', 100, 200], ['ends', 200, 780],
      ['Middle', 780, 880], ['scene', 880, 980], ['ends', 980, 1600],
      ['Last', 1610, 1710], ['scene', 1710, 1810], ['starts', 1810, 1910],
    ];
    const session = sessionWithWords(root, words.map(([text, startTicks, endTicks]) => ({
      text: String(text), startTicks: Number(startTicks), endTicks: Number(endTicks),
    })), [{ scene: first }, { scene: middle }, { scene: last }]);
    assert.ok(session.project?.narration);
    assert.equal(session.setLayerHidden('scn_middle', 'lyr_b', true).ok, true);
    const doc = join(root, 'words.json');
    writeFileSync(doc, JSON.stringify({ narrationSha256: session.project.narration.sha256,
      engine: 'fixture', model: 'synthetic',
      words: words.map(([text, start, end]) => ({ text, startSeconds: Number(start) / 600, endSeconds: Number(end) / 600 })) }));
    assert.equal(session.importNarrationWords(doc).ok, true);
    const directory = join(root, 'cut');
    assert.equal(session.save(directory).ok, true);
    const before = readFileSync(join(directory, 'project.json'));
    const scenes = [{ sceneId: 'scn_wait', phrase: 'First scene ends' },
      { sceneId: 'scn_middle', phrase: 'Middle scene ends' }, { sceneId: 'scn_last', phrase: 'Last scene starts' }];
    const offer = await timeStudioToNarration(root, 'cut', { scenes });
    assert.equal(offer.ok, false);
    if (offer.ok) return;
    assert.deepEqual(offer.cutProposal?.map((cut) => cut.sceneId).sort(), ['scn_last', 'scn_middle'], JSON.stringify(offer));
    assert.ok(offer.cutProposalId);
    assert.deepEqual(readFileSync(join(directory, 'project.json')), before);
    const result = await timeStudioToNarration(root, 'cut', { scenes,
      cutSceneIds: ['scn_last', 'scn_middle'], cutProposalId: offer.cutProposalId });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
    const reopened = new ProjectSession();
    assert.equal(reopened.open(directory).ok, true);
    assert.deepEqual(reopened.project?.scenes.map((entry) => entry.transitionIn), ['wipe', 'cut', 'cut']);
    assert.equal(undoStudioEdit(directory, 0).ok, true);
    const undone = new ProjectSession();
    assert.equal(undone.open(directory).ok, true);
    assert.deepEqual(undone.project?.scenes.map((entry) => entry.transitionIn), ['wipe', 'wipe', 'wipe']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
