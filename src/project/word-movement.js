// @ts-check
// A pick stays pending until timing places it or the user moves it onto its word.
import { TICKS_PER_FRAME } from '../scene/timeline.js';

/** @typedef {import('./project-schema.js').ObjectCue} ObjectCue */
/** @typedef {import('./io.js').ProjectScene} ProjectScene */

/** The start displayed for a pathless layer is its visibility time.
 * @param {ProjectScene} scene @param {ObjectCue} cue */
export function objectStartTicks(scene, cue) {
  if (typeof cue.visibleFromTicks === 'number') return cue.visibleFromTicks;
  const hasPaths = scene.scene.paths.some((path) => path.layerId === cue.layerId);
  return cue.reveal.mode === 'draw' && !hasPaths ? 0 : cue.cueTicks;
}

/** @param {ObjectCue} cue @param {ProjectScene} scene
 * @param {ReadonlyArray<import('./project-schema.js').NarrationWord> | null | undefined} words
 * @param {number} nextStart @param {'user' | 'rule'} source
 * @returns {ObjectCue} */
export function withWordMovement(cue, scene, words, nextStart, source) {
  const { anchorMoved: _moved, anchorMatchedTicks: _matched, ...unmarked } = cue;
  if (!cue.anchorPicked || !cue.anchor) return unmarked;
  if (source === 'rule') return unmarked;
  const before = objectStartTicks(scene, cue);
  if (before === nextStart) return cue;
  const word = words?.[cue.anchor.wordIndex];
  if (!word) return cue;
  const onWord = (/** @type {number} */ local) =>
    Math.round((scene.cueTicks + local) / TICKS_PER_FRAME) === Math.round(word.startTicks / TICKS_PER_FRAME);
  const onMatch = (/** @type {number} */ local) => cue.anchorMatchedTicks !== undefined
    && Math.round(local / TICKS_PER_FRAME) === Math.round(cue.anchorMatchedTicks / TICKS_PER_FRAME);
  if (onWord(nextStart) || onMatch(nextStart)) return { ...unmarked,
    ...(cue.anchorMatchedTicks !== undefined ? { anchorMatchedTicks: cue.anchorMatchedTicks } : {}) };
  if (cue.anchorMoved || onWord(before) || onMatch(before)) return { ...cue, anchorMoved: true };
  return cue;
}
