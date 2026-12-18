import assert from 'node:assert/strict';

// The matched scene windows must fill the timeline through the end of narration.
// Matching preserves the existing end pauses in this synthetic fixture.
export function checkMatchedSceneTiming(project, expectedStarts, narrationTicks, previousHolds) {
  assert.equal(project.narration?.durationTicks, narrationTicks, 'Saved narration length changed');
  assert.equal(project.scenes.length, expectedStarts.length, 'Saved scene count changed');
  const sceneTiming = project.scenes.map((scene) => ({
    startTicks: scene.cueTicks, durationTicks: scene.timing.durationTicks, holdTicks: scene.holdTicks,
  }));
  const expected = expectedStarts.map((startTicks, i) => ({
    startTicks, durationTicks: (expectedStarts[i + 1] ?? narrationTicks) - startTicks, holdTicks: previousHolds[i],
  }));
  assert.deepEqual(sceneTiming, expected, 'Saved scene starts, lengths or pauses differ from the narration match');
  const videoEndTicks = Math.max(...sceneTiming.map((scene) => scene.startTicks + scene.durationTicks));
  assert.equal(videoEndTicks, narrationTicks, 'The matched video must end with the narration');
  return { sceneTiming, narrationEndTicks: narrationTicks, videoEndTicks };
}

/** Only a playing preview whose scrubber has moved can be paused for task 4. */
export function playbackAdvanced(startFrame, state) {
  return state?.playing === true && Number.isSafeInteger(state.frame) && state.frame > startFrame;
}
