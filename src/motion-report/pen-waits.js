// @ts-check
// Pen waits in a cut timed to the narration (decision 0045, C061).
//
// There is one pen. When objects are tied to narration words, a drawn object
// whose word arrives while the pen is busy with another object can only start
// when the pen is free. That is a wait, not a miss: the object-start gate does
// not grade it, and the report lists it.
//
// "Busy" is decided from the project's timeline alone, in integer project ticks,
// with no video:
//  - Take the strokes the renderer puts the pen on (`penStrokes`: wiped, faded,
//    popped and zero-time strokes are absent). Each stroke owns the stretch of
//    time from the end of the stroke before it (the pen lifting toward it; for
//    the first stroke, its own start) to its own end. These stretches tile the
//    pen's time with no gap, and an object's pen span is the stretches of its
//    strokes. The lift toward an object belongs to that object, and a span ends
//    at the object's last stroke.
//  - The word's tick in the scene is the word's `startTicks` minus the scene's
//    `cueTicks`.
//  - The pen was busy at the word when the stretch holding that tick belongs to
//    another object that comes before this one. Free otherwise: no stretch holds
//    the tick, the tick is in this object's own span (the pen is drawing it or
//    travelling to it), or the other object is drawn after this one (that is an
//    object drawn before its word, which is not a wait).
//
// Nothing here reads a threshold, moves an anchor or changes the fit.

import { penStrokes } from '../scene/pen.js';
import { TICKS_PER_FRAME, ticksToFrame } from '../scene/timeline.js';
import { FPS } from './targets.js';
import { REPORT_ONLY_GATE_IDS } from './gates.js';
import { projectSceneTimeline } from './timeline-metrics.js';

/** The decision these rules come from. */
export const ANCHORED_GRADING_DECISION = '0045';

/**
 * @typedef {{ layerId: string, name: string }} LayerRef
 *
 * One drawn, word-anchored object's pen state at its word.
 * @typedef {{
 *   layerId: string,
 *   wordIndex: number,
 *   wordTicks: number,
 *   busy: boolean,
 *   heldBy: LayerRef | null,
 *   drawingAtWord: LayerRef | null,
 * }} PenBusyAtWord
 *
 * One stretch of the pen's time, in scene ticks, and the object that owns it.
 * @typedef {{ layerId: string, startTicks: number, endTicks: number }} PenTile
 *
 * @typedef {{
 *   layerId: string,
 *   name: string,
 *   selectedWord: { index: number, text: string },
 *   wordStartFrame: number,
 *   videoStartFrame: number,
 *   waitFrames: number,
 *   waitSeconds: number,
 *   heldBy: LayerRef | null,
 *   drawingAtWord: LayerRef | null,
 * }} PenWait
 *
 * @typedef {{
 *   decision: string,
 *   reportOnlyRows: readonly string[],
 *   penWaitTest: { ran: true } | { ran: false, reason: string },
 * }} AnchoredGrading
 */

/**
 * The pen's time as a list of stretches, one per stroke the pen draws.
 * @param {import('../scene/timeline.js').Timeline} timeline
 * @returns {PenTile[]}
 */
export function penTiles(timeline) {
  const strokes = penStrokes(timeline);
  return strokes.map((stroke, i) => ({
    layerId: stroke.layerId,
    startTicks: i === 0 ? stroke.startTicks : Math.min(strokes[i - 1].endTicks, stroke.endTicks),
    endTicks: stroke.endTicks,
  }));
}

/**
 * Decide, for each anchored object, whether the pen was busy with another
 * object at its word. An object with no stretch of pen time (a wipe, fade or
 * pop, or only zero-time strokes) is left out: it takes no pen turn.
 *
 * @param {ReadonlyArray<PenTile>} tiles
 * @param {ReadonlyArray<{ layerId: string, wordIndex: number, wordTicks: number }>} anchors
 *   Each object's word, with the word's tick in the scene.
 * @param {(layerId: string) => string} nameOf
 * @returns {Map<string, PenBusyAtWord>}
 */
export function penBusyFromTiles(tiles, anchors, nameOf) {
  /** @type {Map<string, PenBusyAtWord>} */
  const byLayer = new Map();
  /** @param {number} index @returns {LayerRef | null} */
  const refAt = (index) => {
    const tile = tiles[index];
    return tile ? { layerId: tile.layerId, name: nameOf(tile.layerId) } : null;
  };
  for (const anchor of anchors) {
    const first = tiles.findIndex((tile) => tile.layerId === anchor.layerId);
    if (first < 0) continue;
    const at = tiles.findIndex(
      (tile) => tile.startTicks <= anchor.wordTicks && anchor.wordTicks < tile.endTicks,
    );
    const busy = at >= 0 && at < first && tiles[at].layerId !== anchor.layerId;
    byLayer.set(anchor.layerId, {
      layerId: anchor.layerId,
      wordIndex: anchor.wordIndex,
      wordTicks: anchor.wordTicks,
      busy,
      heldBy: busy ? refAt(first - 1) : null,
      drawingAtWord: busy ? refAt(at) : null,
    });
  }
  return byLayer;
}

/**
 * Run the pen-busy test for one project scene.
 *
 * It cannot run, and the result says why, when the scene is not on the starts
 * file's clock (its start there and the project's `cueTicks` differ by a frame
 * or more) or when the project has no timeline for it. The report then
 * exempts nothing.
 *
 * @param {{
 *   entry: import('../project/io.js').ProjectScene,
 *   words: ReadonlyArray<{ text: string, startTicks: number }>,
 *   sceneStartFrame: number | null,
 * }} input
 * @returns {{ ok: true, byLayer: Map<string, PenBusyAtWord> } | { ok: false, reason: string }}
 */
export function analyzePenBusy({ entry, words, sceneStartFrame }) {
  if (sceneStartFrame === null) {
    return {
      ok: false,
      reason: 'the scene is not in the scene-starts file, so its start on the narration clock is unknown',
    };
  }
  const startTicks = sceneStartFrame * TICKS_PER_FRAME;
  if (Math.abs(startTicks - entry.cueTicks) >= TICKS_PER_FRAME) {
    return {
      ok: false,
      reason: `the scene starts at frame ${sceneStartFrame} in the scene-starts file but the project cues it at tick ${entry.cueTicks} (frame ${ticksToFrame(entry.cueTicks)}), a difference of a frame or more`,
    };
  }
  const built = projectSceneTimeline(entry);
  if (!built.ok) {
    return { ok: false, reason: `the project timeline for the scene could not be built (${built.error})` };
  }
  const names = new Map(entry.scene.layers.map((layer) => [layer.id, layer.name]));
  const anchors = [];
  for (const cue of entry.objectCues ?? []) {
    if (!cue.anchor) continue;
    const word = words[cue.anchor.wordIndex];
    if (!word) continue;
    anchors.push({
      layerId: cue.layerId,
      wordIndex: cue.anchor.wordIndex,
      wordTicks: word.startTicks - entry.cueTicks,
    });
  }
  return {
    ok: true,
    byLayer: penBusyFromTiles(penTiles(built.timeline), anchors, (id) => names.get(id) ?? id),
  };
}

/**
 * The pen waits among scored object rows, in row order.
 * @param {ReadonlyArray<import('./object-starts.js').ObjectStartRow>} rows
 * @param {ReadonlyMap<string, PenBusyAtWord> | null | undefined} penBusy
 * @returns {PenWait[]}
 */
export function penWaitsFromRows(rows, penBusy) {
  /** @type {PenWait[]} */
  const waits = [];
  for (const row of rows) {
    if (row.reason !== 'pen-wait' || !row.selectedWord) continue;
    const busy = penBusy?.get(row.layerId);
    const wordStart = /** @type {number} */ (row.wordStartFrame);
    const videoStart = /** @type {number} */ (row.videoStartFrame);
    const waitFrames = videoStart - wordStart;
    waits.push({
      layerId: row.layerId,
      name: row.name,
      selectedWord: row.selectedWord,
      wordStartFrame: wordStart,
      videoStartFrame: videoStart,
      waitFrames,
      waitSeconds: waitFrames / FPS,
      heldBy: busy?.heldBy ?? null,
      drawingAtWord: busy?.drawingAtWord ?? null,
    });
  }
  return waits;
}

/**
 * The block an anchored scene carries to say which rules applied.
 * @param {{ ran: true } | { ran: false, reason: string }} penWaitTest
 * @returns {AnchoredGrading}
 */
export function anchoredGrading(penWaitTest) {
  return {
    decision: ANCHORED_GRADING_DECISION,
    reportOnlyRows: REPORT_ONLY_GATE_IDS,
    penWaitTest,
  };
}
