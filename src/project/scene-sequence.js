// @ts-check
// Scene placement uses the same paced drawing rules as narration matching.
import { resolveTimeline, TICKS_PER_SECOND } from '../scene/timeline.js';
import { deriveObjectCues, fitSceneDrawWindow, setSceneHold } from './cues.js';

export const EMPTY_SCENE_TICKS = 6 * TICKS_PER_SECOND;
export const MAX_WATCHABLE_SCENE_TICKS = 30 * TICKS_PER_SECOND;

/** @typedef {import('./io.js').Project} Project */
/** @typedef {import('./io.js').ProjectScene} ProjectScene */

/** @param {Project} project */
export function sceneSequenceIssue(project) {
  for (let i = 1; i < project.scenes.length; i += 1) {
    const previous = project.scenes[i - 1];
    const current = project.scenes[i];
    if (current.cueTicks < previous.cueTicks) {
      return { message: 'Scenes play in a different order from the scene list.' };
    }
    if (current.cueTicks < previous.cueTicks + previous.timing.durationTicks
      || current.cueTicks === previous.cueTicks) {
      return { message: 'Scenes overlap in the video.' };
    }
  }
  return null;
}

/** Preserve phrases, pauses and layer edits when placing a scene.
 * @param {ProjectScene} entry
 */
function hasAuthoredTiming(entry) {
  if (entry.phrase !== null || (entry.holdTicks !== 0 && entry.holdTicks !== EMPTY_SCENE_TICKS)) return true;
  if (entry.objectCues.some((cue) => (
    cue.anchor != null || cue.drawDurationTicks != null || cue.visibleFromTicks != null
    || (cue.reveal != null && cue.reveal.mode !== 'draw')
  ))) return true;
  if (entry.objectCues.length === 0) return false;
  const natural = new Map(deriveObjectCues(entry.scene, resolveTimeline(entry.scene))
    .map((cue) => [cue.layerId, cue.cueTicks]));
  return entry.objectCues.some((cue) => cue.cueTicks !== (natural.get(cue.layerId) ?? 0));
}

/** Try whole-second windows using the existing drawing rules.
 * @param {Project} project
 * @param {string} sceneId
 */
export function fitSceneToWatchableLength(project, sceneId) {
  const cleared = setSceneHold(project, sceneId, 0);
  if (!cleared.ok) return cleared;
  const entry = cleared.project.scenes.find((s) => s.scene.id === sceneId);
  if (!entry) throw new Error('Scene was not found after setting its hold.');
  if (entry.scene.paths.length === 0) {
    if (entry.scene.layers.length === 0) return setSceneHold(cleared.project, sceneId, EMPTY_SCENE_TICKS);
    return fitSceneDrawWindow(cleared.project, sceneId, EMPTY_SCENE_TICKS);
  }
  const fitAt = (seconds) => fitSceneDrawWindow(cleared.project, sceneId, seconds * TICKS_PER_SECOND);
  const max = fitAt(MAX_WATCHABLE_SCENE_TICKS / TICKS_PER_SECOND);
  if (!max.ok) {
    if (max.errors.every((e) => e.code === 'duration.too-dense')) {
      return { ok: true, project: cleared.project, warning: 'Scene "' + entry.scene.name + '" cannot be drawn in 30 s. Its drawing time was kept.' };
    }
    return max;
  }
  let low = 6;
  let high = MAX_WATCHABLE_SCENE_TICKS / TICKS_PER_SECOND;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const result = fitAt(mid);
    if (result.ok) high = mid;
    else if (result.errors.every((e) => e.code === 'duration.too-dense')) low = mid + 1;
    else return result;
  }
  return fitAt(low);
}

/** Apply once after tracing a previously untimed scene. Preserve later offsets.
 * @param {Project} project Project after the trace revision
 * @param {ProjectScene} previous Scene before tracing
 */
export function sequenceAfterTrace(project, previous) {
  if (previous.scene.paths.length > 0 || hasAuthoredTiming(previous)
    || previous.timing.durationTicks > EMPTY_SCENE_TICKS) return { ok: /** @type {const} */ (true), project };
  const fitted = fitSceneToWatchableLength(project, previous.scene.id);
  if (!fitted.ok) return fitted;
  const index = fitted.project.scenes.findIndex((s) => s.scene.id === previous.scene.id);
  const delta = fitted.project.scenes[index].timing.durationTicks - previous.timing.durationTicks;
  const scenes = fitted.project.scenes.map((s, i) => i > index ? { ...s, cueTicks: s.cueTicks + delta } : s);
  return { ...fitted, project: { ...fitted.project, scenes } };
}

/** Explicit placement leaves already timed scene lengths alone.
 * @param {Project} project
 */
export function placeScenesOneAfterAnother(project) {
  if (!sceneSequenceIssue(project)) return { ok: /** @type {const} */ (true), project, warnings: [] };
  let next = project;
  /** @type {string[]} */
  const warnings = [];
  for (const entry of project.scenes) {
    if (hasAuthoredTiming(entry)) continue;
    const fitted = fitSceneToWatchableLength(next, entry.scene.id);
    if (!fitted.ok) return fitted;
    next = fitted.project;
    if ('warning' in fitted && typeof fitted.warning === 'string') warnings.push(fitted.warning);
  }
  let cursor = 0;
  const scenes = next.scenes.map((entry) => {
    const placed = { ...entry, cueTicks: cursor };
    cursor += entry.timing.durationTicks;
    return placed;
  });
  return { ok: /** @type {const} */ (true), project: { ...next, scenes }, warnings };
}
