// @ts-check
// Scene-change wipe length for motion-report coverage (decision 0064 / C100).
// Export always wipes the first DEFAULT_REVEAL_DURATION_FRAMES of every scene
// after the first (`composeExportFrame`). The report uses that same rule so a
// scene's drawing is not measured from the previous picture.

import { DEFAULT_REVEAL_DURATION_FRAMES } from '../project/reveal.js';

/**
 * How many leading scene-local frames the export spent on the incoming wipe.
 * Decided from what the export did (scene order), not from how full a frame looks.
 * @param {number} sceneIndex 0-based index in the scene-starts list
 * @param {number} sceneCount number of scenes in that list
 */
export function incomingWipeFramesForScene(sceneIndex, sceneCount) {
  if (sceneCount < 2 || sceneIndex <= 0) return 0;
  return DEFAULT_REVEAL_DURATION_FRAMES;
}
