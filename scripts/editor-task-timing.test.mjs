import test from 'node:test';
import assert from 'node:assert/strict';
import { checkMatchedSceneTiming, playbackAdvanced } from './editor-task-timing.mjs';

const starts = [0, 3180, 6780];
const holds = [0, 0, 0];
const narration = 10800;
function project() {
  return { narration: { durationTicks: narration }, scenes: starts.map((cueTicks, i) => ({
    cueTicks, holdTicks: holds[i], timing: { durationTicks: (starts[i + 1] ?? narration) - cueTicks },
  })) };
}
const check = (value) => checkMatchedSceneTiming(value, starts, narration, holds);

test('matched windows and pauses cover the narration through its end', () => {
  const result = check(project());
  assert.equal(result.videoEndTicks, narration);
  assert.equal(result.sceneTiming[2].durationTicks, 4020);
  assert.deepEqual(result.sceneTiming.map((scene) => scene.holdTicks), holds);
});

test('correct starts cannot hide a wrong saved scene length or pause', () => {
  const wrongLength = project();
  wrongLength.scenes[1].timing.durationTicks -= 20;
  assert.throws(() => check(wrongLength), /starts, lengths or pauses/);
  const wrongPause = project();
  wrongPause.scenes[1].holdTicks = 600;
  assert.throws(() => check(wrongPause), /starts, lengths or pauses/);
});

test('a short final scene or changed narration end is rejected', () => {
  const short = project();
  short.scenes[2].timing.durationTicks -= 20;
  assert.throws(() => check(short), /starts, lengths or pauses/);
  const changed = project();
  changed.narration.durationTicks -= 20;
  assert.throws(() => check(changed), /narration length changed/);
});

test('playback must advance while Pause is active before the walkthrough pauses it', () => {
  assert.equal(playbackAdvanced(300, { playing: true, frame: 300 }), false);
  assert.equal(playbackAdvanced(300, { playing: false, frame: 301 }), false);
  assert.equal(playbackAdvanced(300, { playing: true, frame: NaN }), false);
  assert.equal(playbackAdvanced(300, { playing: true, frame: 301 }), true);
});
