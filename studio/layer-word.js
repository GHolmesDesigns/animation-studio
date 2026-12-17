// Compare the visible layer start with the word recorded on its cue.
import { TICKS_PER_FRAME } from './time.js';

/** @param {import('./scene-timing.js').SceneTimingView} view
 * @param {import('./scene-timing.js').SceneTimingRow} scene
 * @param {Record<string, any> | undefined} cue */
export function layerWordState(view, scene, cue) {
  const word = Number.isInteger(cue?.anchor?.wordIndex)
    ? view.narration?.words?.find((row) => row.index === cue.anchor.wordIndex) ?? null : null;
  const pathless = cue?.reveal === 'draw' && scene.layers.find((layer) => layer.id === cue.layerId)?.hasPaths === false;
  const local = typeof cue?.visibleFromTicks === 'number' ? cue.visibleFromTicks : pathless ? 0 : cue?.cueTicks ?? 0;
  const start = scene.cueTicks + local;
  const wordFrame = typeof word?.startTicks === 'number' ? Math.round(word.startTicks / TICKS_PER_FRAME) : null;
  const moved = cue?.anchorPicked === true && cue.anchorMoved === true && wordFrame !== null && Math.round(start / TICKS_PER_FRAME) !== wordFrame;
  return { word, moved, wordTicks: wordFrame === null ? null : wordFrame * TICKS_PER_FRAME };
}
