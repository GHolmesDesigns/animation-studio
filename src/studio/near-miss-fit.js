// @ts-check
// A near miss is offered only after the normal match refuses and a complete
// one-frame trial passes (decision 0115).
import { penStrokes } from '../scene/pen.js';
import { PEN_LIFT_TICKS, TICKS_PER_FRAME, TICKS_PER_SECOND } from '../scene/timeline.js';
import { DEFAULT_REVEAL_DURATION_TICKS } from '../project/reveal.js';
import { withTimelineComposeHidden } from '../project/layers.js';

/** @typedef {import('../project/io.js').Project} Project */
/** @typedef {import('../production/propose.js').Proposal} Proposal */
/** @typedef {{ kind: 'scene-start', sceneId: string, layerId: string, nextSceneId: string,
 * beforeTicks: number, afterTicks: number, neededTicks: number, availableTicks: number }} NearMissProposal */

/** Find the single short drawing and the next proposed start.
 * @param {Project} project
 * @param {{ stoppedAt: { step: string, scene: string | null }, errors: ReadonlyArray<import('../production/time-to-narration.js').TimingError>, proposal?: Proposal }} failure
 * @returns {NearMissProposal | null} */
export function nearMissCandidate(project, failure) {
  if (failure.stoppedAt.step !== 'fit' || failure.errors.length !== 1 || !failure.proposal) return null;
  const error = failure.errors[0];
  if (error.code !== 'anchor.too-short' && error.code !== 'anchor.wait-too-late') return null;
  const needed = error.minimumTicks;
  const available = error.availableTicks;
  if (!Number.isSafeInteger(needed) || !Number.isSafeInteger(available) || !error.layerId) return null;
  const need = /** @type {number} */ (needed);
  const have = /** @type {number} */ (available);
  if (need - have <= 0 || need - have >= TICKS_PER_FRAME) return null;
  const index = project.scenes.findIndex((entry) => entry.scene.id === failure.stoppedAt.scene);
  const entry = project.scenes[index];
  const next = project.scenes[index + 1];
  const proposed = failure.proposal.scenes[index + 1];
  if (!entry || !next || !proposed || !entry.scene.layers.some((layer) => layer.id === error.layerId)) return null;
  return { kind: 'scene-start', sceneId: entry.scene.id, layerId: error.layerId, nextSceneId: next.scene.id,
    beforeTicks: proposed.cue.ticks, afterTicks: proposed.cue.ticks + TICKS_PER_FRAME,
    neededTicks: need, availableTicks: have };
}

/** Check the actual fitted picture and every scene's remaining holds.
 * @param {Project} project @param {Project} fitted @param {Proposal} normal @param {Proposal} trial
 * @param {NearMissProposal} candidate */
export function nearMissFitIsSafe(project, fitted, normal, trial, candidate) {
  if (fitted.scenes.length !== project.scenes.length || normal.scenes.length !== trial.scenes.length) return false;
  for (let i = 0; i < fitted.scenes.length; i += 1) {
    const entry = fitted.scenes[i], original = project.scenes[i];
    const expected = normal.scenes[i]?.cue.ticks + (entry.scene.id === candidate.nextSceneId ? TICKS_PER_FRAME : 0);
    if (entry.scene.id !== original.scene.id || entry.cueTicks !== expected
      || trial.scenes[i]?.cue.ticks !== expected || entry.transitionIn !== original.transitionIn) return false;
    const pen = penStrokes(withTimelineComposeHidden(entry.timeline, entry.scene));
    const window = (fitted.scenes[i + 1]?.cueTicks ?? fitted.narration?.durationTicks ?? 0) - entry.cueTicks;
    const tail = i + 1 < fitted.scenes.length ? DEFAULT_REVEAL_DURATION_TICKS : 0;
    const wipeEnds = entry.objectCues.filter((cue) => cue.reveal.mode === 'wipe'
      && !entry.scene.layers.find((layer) => layer.id === cue.layerId)?.hidden)
      .map((cue) => cue.cueTicks + cue.reveal.durationTicks);
    const last = Math.max(0, ...pen.map((stroke) => stroke.endTicks), ...wipeEnds);
    const hold = wipeEnds.length ? 2 * TICKS_PER_SECOND : 0;
    if (last + hold + tail > window) return false;
    if (entry.scene.id === candidate.nextSceneId) {
      const first = [...pen].sort((a, b) => a.startTicks - b.startTicks)[0];
      const cue = first && entry.objectCues.find((item) => item.layerId === first.layerId);
      const word = cue?.anchor ? fitted.narration?.words?.[cue.anchor.wordIndex] : undefined;
      const lead = entry.transitionIn === 'wipe' ? DEFAULT_REVEAL_DURATION_TICKS + PEN_LIFT_TICKS : 0;
      if (!first || !word || first.startTicks < lead
        || Math.abs(entry.cueTicks + first.startTicks - word.startTicks) > TICKS_PER_SECOND / 10) return false;
    }
  }
  return true;
}

/** @param {Project} project @param {NearMissProposal} candidate */
export function nearMissMessage(project, candidate) {
  const scene = project.scenes.find((entry) => entry.scene.id === candidate.sceneId);
  const layer = scene?.scene.layers.find((item) => item.id === candidate.layerId);
  const seconds = (/** @type {number} */ ticks) => (ticks / TICKS_PER_SECOND).toFixed(3);
  return `${scene?.scene.name ?? 'Scene'}: ${layer?.name ?? 'Drawing'} needs ${seconds(candidate.neededTicks)} s and ${seconds(candidate.availableTicks)} s is available. The timing was left unchanged.`;
}
