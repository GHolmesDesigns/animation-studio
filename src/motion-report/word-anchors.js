// @ts-check
// Selected-word targets for the object-start gate (decision 0041, option 1B).
//
// An object's selected word is the narration word its cue is anchored to on
// the project (C053). The gate compares the object's actual start with that
// word's start. The approved visual start is never a stand-in for it.

import { ticksToFrame } from '../scene/timeline.js';

/**
 * One object's tie to a narration word, resolved to a frame on the cut's
 * clock. `text` and `startFrame` are null when the stored index does not
 * reach a word; the scorer then reports the object as missing its word.
 *
 * @typedef {{
 *   layerId: string,
 *   wordIndex: number,
 *   text: string | null,
 *   startFrame: number | null,
 * }} WordAnchor
 */

/**
 * Resolve every anchored cue in a scene to its word. Cues with no anchor
 * produce nothing: an unanchored object has no selected word.
 *
 * Word starts are on the narration clock, which is the cut's clock (frame 0
 * of the export is tick 0), so the frame is `ticksToFrame(startTicks)` — the
 * same frame `scripts/anchor-object.mjs --list-words` prints.
 *
 * @param {ReadonlyArray<{ layerId: string, anchor: null | { wordIndex: number } }>} objectCues
 * @param {ReadonlyArray<{ text: string, startTicks: number }> | null | undefined} words
 * @returns {WordAnchor[]}
 */
export function wordAnchorsFromCues(objectCues, words) {
  /** @type {WordAnchor[]} */
  const anchors = [];
  for (const cue of objectCues) {
    if (!cue.anchor) continue;
    const word = words?.[cue.anchor.wordIndex];
    anchors.push({
      layerId: cue.layerId,
      wordIndex: cue.anchor.wordIndex,
      text: word ? word.text : null,
      startFrame: word ? ticksToFrame(word.startTicks) : null,
    });
  }
  return anchors;
}
