// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { objectsScene, sessionWithWords } from '../project/testing/pen-wait-scenes.js';
import { animateTimeToNarrationErrorMessage } from '../../studio/animate-time-to-narration.js';
import { timeStudioToNarration } from './time-to-narration.js';

test('studio names the scene and layer and preserves the saved project on a one-tick refusal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-narration-boundary-'));
  try {
    const first = objectsScene(join(dir, 'first'), [{ id: 'lyr_24', name: '24', ticks: 1034 }]);
    const second = objectsScene(join(dir, 'second'), [{ id: 'lyr_next', name: 'Next', ticks: 100 }], {
      sceneId: 'scn_next',
    });
    const session = sessionWithWords(dir, [
      { text: 'First', startTicks: 0 },
      { text: 'scene', startTicks: 100 },
      { text: 'starts', startTicks: 200 },
      { text: 'draw', startTicks: 5007 },
      { text: 'Next', startTicks: 6460 },
      { text: 'scene', startTicks: 6600 },
      { text: 'starts', startTicks: 6800 },
    ], [{ scene: first }, { scene: second }]);
    assert.equal(session.setSceneCue('scn_next', 6040).ok, true);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_24', 3, { picked: true }).ok, true);
    const projectDir = join(dir, 'cut');
    assert.equal(session.save(projectDir).ok, true);
    const before = readFileSync(join(projectDir, 'project.json'), 'utf8');
    const result = await timeStudioToNarration(dir, 'cut', { scenes: [
      { sceneId: 'scn_wait', phrase: 'First scene starts' },
      { sceneId: 'scn_next', phrase: 'Next scene starts' },
    ] });
    assert.equal(result.ok, false);
    if (result.ok) return;
    const message = animateTimeToNarrationErrorMessage(result);
    assert.match(message, /Scene Wait:.*24 needs .*0\.002 s more/);
    assert.doesNotMatch(message, /scn_wait|lyr_24|ticks|frames/);
    assert.match(message, /No layer was wiped inside the scene/);
    assert.equal(readFileSync(join(projectDir, 'project.json'), 'utf8'), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
