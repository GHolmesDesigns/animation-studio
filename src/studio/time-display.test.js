import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { objectsScene, sessionWithWords } from '../project/testing/pen-wait-scenes.js';
import { saveObjectTiming } from '../../studio/object-timing.js';
import { sceneTimingView } from '../../studio/scene-timing.js';
import { studioProjectSummary } from './projects.js';
import { timeStudioToNarration } from './time-to-narration.js';
import { studioTimeMessage } from './time-messages.js';

test('an untouched off-frame duration leaves the saved project byte-identical', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-time-display-'));
  try {
    const scene = objectsScene(root, [{ id: 'lyr_24', name: 'Blue line', ticks: 10 }]);
    const session = sessionWithWords(join(root, 'audio'), [{ text: 'draw', startTicks: 0 }], [{ scene }]);
    const changed = session.setObjectDrawDuration('scn_wait', 'lyr_24', 42);
    assert.equal(changed.ok, true, JSON.stringify(changed));
    const folder = join(root, 'projects', 'cut');
    assert.equal(session.save(folder).ok, true);
    const file = join(folder, 'project.json');
    const before = readFileSync(file);
    const view = sceneTimingView(studioProjectSummary(session.project, 'cut'));
    const result = await saveObjectTiming(async () => { throw new Error('unexpected write'); },
      'cut', 'duration', 'scn_wait', 'lyr_24', '0.07 s', view);
    assert.equal(result.ok, true);
    assert.equal(result.posted, false);
    assert.equal(result.view.scenes[0].objectCues[0].drawDurationTicks, 42);
    assert.deepEqual(readFileSync(file), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a refused match names the scene and layer and reports the missing seconds', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-match-display-'));
  try {
    const scene = objectsScene(root, [{ id: 'lyr_24', name: 'Blue line', ticks: 1034 }], { name: 'Opening' });
    const session = sessionWithWords(join(root, 'audio'), [
      { text: 'one', startTicks: 0 }, { text: 'two', startTicks: 600 }, { text: 'three', startTicks: 11700 },
    ], [{ scene }]);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_24', 2, { picked: true }).ok, true);
    const folder = join(root, 'projects', 'cut');
    assert.equal(session.save(folder).ok, true);
    const before = readFileSync(join(folder, 'project.json'));
    const result = await timeStudioToNarration(join(root, 'projects'), 'cut', {
      scenes: [{ sceneId: 'scn_wait', phrase: 'one two three' }],
    });
    assert.equal(result.ok, false, JSON.stringify(result));
    assert.equal(result.errors[0].code, 'anchor.too-short');
    assert.match(result.errors[0].message, /Opening/);
    assert.match(result.errors[0].message, /Blue line/);
    assert.match(result.errors[0].message, /1\.22 s more/);
    assert.doesNotMatch(result.errors[0].message, /scn_|lyr_|\b(?:ticks|frames)\b/);
    assert.deepEqual(readFileSync(join(folder, 'project.json')), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a shortage below one hundredth remains visible in the studio message', () => {
  const message = studioTimeMessage({ code: 'anchor.too-short', message: 'lyr_24 needs 1.72 s.',
    minimumTicks: 1034, availableTicks: 1033 }, [{ id: 'scn_wait', name: 'Opening',
    layers: [{ id: 'lyr_24', name: 'Blue line' }] }], 'scn_wait');
  assert.match(message, /Opening/);
  assert.match(message, /Blue line/);
  assert.match(message, /0\.002 s more/);
});
