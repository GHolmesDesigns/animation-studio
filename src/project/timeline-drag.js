// @ts-check
// Atomic timing edits for the timeline. The stored project format is unchanged.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TICKS_PER_FRAME } from '../scene/timeline.js';
import { minimumLayerDrawTicks, setObjectCue, setObjectDrawDuration, setObjectReveal, setObjectVisibleFrom } from './cues.js';
import { withTimelineReveals } from './reveal.js';
import { authorTiming } from './timing.js';

/** @typedef {import('./io.js').Project} Project */
/** @typedef {import('./io.js').ProjectScene} ProjectScene */
/** @typedef {'scene-boundary' | 'scene-end' | 'layer-start' | 'layer-duration'} DragKind */
/** @typedef {{ kind: DragKind, sceneId: string, layerId?: string, value: number, min: number, max: number | null, offset: number, minName: string, maxName: string }} DragTarget */

const frameUp = (n) => Math.ceil(n / TICKS_PER_FRAME) * TICKS_PER_FRAME;
const frameDown = (n) => Math.floor(n / TICKS_PER_FRAME) * TICKS_PER_FRAME;
const frameNear = (n) => Math.round(n / TICKS_PER_FRAME) * TICKS_PER_FRAME;
/** The authored stroke end before the saved tail hold. @param {ProjectScene} scene */
const strokeEnd = (scene) => scene.timing.durationTicks - scene.holdTicks;
/** A pathless reveal or an instant appearance can extend into that hold.
 * @param {import('./project-schema.js').ObjectCue} cue */
function cueEnd(cue) {
  const mode = cue.reveal?.mode;
  const revealEnd = mode === 'fade' || mode === 'wipe' ? cue.cueTicks + cue.reveal.durationTicks
    : mode === 'pop' ? cue.cueTicks + TICKS_PER_FRAME : 0;
  return frameUp(Math.max(revealEnd, cue.visibleFromTicks == null ? 0 : cue.visibleFromTicks + TICKS_PER_FRAME));
}
/** Last frame that must remain in the scene. @param {ProjectScene} scene */
function drawingEnd(scene) {
  return Math.max(strokeEnd(scene), ...scene.objectCues.map(cueEnd));
}
/** @param {ProjectScene} scene */
function drawingName(scene) {
  const last = [...scene.timing.strokes].sort((a, b) => b.endTicks - a.endTicks)[0];
  let layer = last && scene.scene.paths.find((p) => p.id === last.pathId)?.layerId;
  let end = last ? frameUp(last.endTicks) : 0;
  for (const cue of scene.objectCues) {
    if (cueEnd(cue) > end) { end = cueEnd(cue); layer = cue.layerId; }
  }
  return scene.scene.layers.find((l) => l.id === layer)?.name ?? scene.scene.name;
}
/** Change only the tail hold. Stroke spans stay exactly as authored.
 * @param {ProjectScene} scene @param {number} durationTicks @returns {ProjectScene} */
function withDuration(scene, durationTicks) {
  const holdTicks = durationTicks - strokeEnd(scene);
  return { ...scene, holdTicks, timing: { ...scene.timing, durationTicks },
    timeline: { ...scene.timeline, durationTicks, durationFrames: durationTicks / TICKS_PER_FRAME } };
}

/** @type {WeakMap<object, Map<string, number>>} */
const minimums = new WeakMap();
// Saves reopen scenes, so object identity alone loses the expensive raster
// analysis on every timing request. Keep only the resulting numbers, bounded
// by the number of distinct scene contents.
/** @type {Map<string, Map<string, number>>} */
const minimumsByContent = new Map();
const MINIMUMS_CACHE_LIMIT = 128;

/** @param {ProjectScene['scene']} scene */
function minimumsKey(scene) {
  try {
    const hash = createHash('sha256');
    // In-memory scene edits can precede a handoff write. Include the actual
    // geometry and transforms as well as the layer files used for analysis.
    hash.update(JSON.stringify([scene.canvas, scene.layers, scene.paths, scene.drawOrder]));
    for (const layer of scene.layers) {
      hash.update(createHash('sha256').update(readFileSync(join(scene.source.directory, ...layer.file.split('/')))).digest());
    }
    return hash.digest('hex');
  } catch {
    // Preserve the existing fallback for missing or unreadable rasters.
    return null;
  }
}

/** @param {ProjectScene} scene */
function layerMinimums(scene) {
  let found = minimums.get(scene.scene);
  if (found) return found;
  const key = minimumsKey(scene.scene);
  if (key !== null) found = minimumsByContent.get(key);
  if (!found) {
    found = minimumLayerDrawTicks(scene.scene);
    if (key !== null) {
      if (minimumsByContent.size >= MINIMUMS_CACHE_LIMIT) {
        const oldest = minimumsByContent.keys().next().value;
        if (oldest !== undefined) minimumsByContent.delete(oldest);
      }
      minimumsByContent.set(key, found);
    }
  }
  minimums.set(scene.scene, found);
  return found;
}

/** Describe legal edits in project time for the read-only editor summary.
 * @param {Project} project @returns {DragTarget[]} */
export function timelineDragTargets(project) {
  /** @type {DragTarget[]} */
  const targets = [];
  project.scenes.forEach((entry, index) => {
    const previous = project.scenes[index - 1];
    const next = project.scenes[index + 1];
    const end = entry.cueTicks + entry.timing.durationTicks;
    if (previous) {
      const right = next ? next.cueTicks : end;
      const min = previous.cueTicks + Math.max(TICKS_PER_FRAME, drawingEnd(previous));
      const max = right - Math.max(TICKS_PER_FRAME, drawingEnd(entry));
      if (min <= max) targets.push({ kind: 'scene-boundary', sceneId: entry.scene.id,
        value: entry.cueTicks, min, max, offset: 0, minName: drawingName(previous), maxName: drawingName(entry) });
    }
    if (!next) {
      targets.push({ kind: 'scene-end', sceneId: entry.scene.id, value: end,
        min: entry.cueTicks + drawingEnd(entry), max: null,
        offset: entry.cueTicks + strokeEnd(entry), minName: drawingName(entry), maxName: '' });
    }
    const mins = layerMinimums(entry);
    for (const layer of entry.scene.layers) {
      const cue = entry.objectCues.find((c) => c.layerId === layer.id);
      const mode = cue?.reveal?.mode ?? 'draw';
      const pathIds = new Set(entry.scene.paths.filter((p) => p.layerId === layer.id).map((p) => p.id));
      const localStart = cue?.visibleFromTicks ?? (mode === 'draw' && pathIds.size === 0 ? 0 : cue?.cueTicks ?? 0);
      const strokes = entry.timing.strokes.filter((s) => pathIds.has(s.pathId));
      const strokeEnd = strokes.reduce((max, s) => Math.max(max, s.endTicks), localStart);
      const revealEnd = mode === 'draw' ? strokeEnd : mode === 'pop' ? localStart
        : (cue?.cueTicks ?? 0) + (cue?.reveal?.durationTicks ?? 0);
      const span = frameUp(Math.max(0, revealEnd - localStart));
      const value = frameNear(entry.cueTicks + localStart);
      const max = end - Math.max(TICKS_PER_FRAME, span);
      if (max >= entry.cueTicks) targets.push({ kind: 'layer-start', sceneId: entry.scene.id, layerId: layer.id,
        value, min: entry.cueTicks, max: frameDown(max), offset: 0, minName: entry.scene.name, maxName: layer.name });
      if (mode === 'pop' || (mode === 'draw' && pathIds.size === 0)) continue;
      const duration = mode === 'draw' ? frameNear(strokeEnd - localStart) : (cue?.reveal?.durationTicks ?? 0);
      const min = mode === 'draw' ? Math.max(TICKS_PER_FRAME, mins.get(layer.id) ?? 0) : TICKS_PER_FRAME;
      const maxDuration = frameDown(entry.timing.durationTicks - localStart);
      if (min <= maxDuration) targets.push({ kind: 'layer-duration', sceneId: entry.scene.id, layerId: layer.id,
        value: duration, min, max: maxDuration, offset: frameNear(entry.cueTicks + localStart),
        minName: layer.name, maxName: entry.scene.name });
    }
  });
  return targets;
}

/** @param {string} message */
function refused(message) {
  return { ok: /** @type {const} */ (false), errors: [{ code: 'timeline.limit', path: '/timeline', message }] };
}

/** Apply a single validated drag. No later scene is moved.
 * @param {Project} project @param {{ kind: DragKind, sceneId: string, layerId?: string, ticks: number }} request */
export function applyTimelineDrag(project, request) {
  const target = timelineDragTargets(project).find((t) => t.kind === request.kind
    && t.sceneId === request.sceneId && t.layerId === request.layerId);
  if (!target) return refused('This timeline item cannot be edited here.');
  const ticks = request.ticks;
  if (!Number.isSafeInteger(ticks) || ticks < target.min || (target.max !== null && ticks > target.max)
    || ticks % TICKS_PER_FRAME !== 0) {
    if ((request.kind === 'layer-start' || request.kind === 'layer-duration') && Number.isSafeInteger(ticks)
      && ticks % TICKS_PER_FRAME === 0) {
      const nearest = Math.max(target.min, Math.min(target.max ?? ticks, ticks));
      const duration = request.kind === 'layer-duration';
      const mode = project.scenes.find((entry) => entry.scene.id === request.sceneId)
        ?.objectCues.find((cue) => cue.layerId === request.layerId)?.reveal?.mode;
      const timingName = mode === 'fade' || mode === 'wipe' ? 'Reveal time' : 'Drawing time';
      const message = duration
        ? (ticks < target.min ? `${timingName} for ${target.minName} must be at least ${target.min} ticks.`
          : `${timingName} for ${target.minName} must be at most ${target.max} ticks.`)
        : ticks < target.min ? `The layer cannot start before tick ${target.min}.`
          : `The latest start for ${target.maxName} is tick ${target.max}.`;
      return { ok: /** @type {const} */ (false), errors: [{
        code: 'timeline.limit', path: '/timeline', message,
        suggestedTicks: nearest,
      }] };
    }
    return refused('The change would cut off a scene or layer. Its timing was left unchanged.');
  }
  if (ticks === target.value) return { ok: /** @type {const} */ (true), project };
  const index = project.scenes.findIndex((s) => s.scene.id === request.sceneId);
  const entry = project.scenes[index];
  const scenes = [...project.scenes];
  if (request.kind === 'scene-boundary') {
    const previous = scenes[index - 1];
    const next = scenes[index + 1];
    const right = next ? next.cueTicks : entry.cueTicks + entry.timing.durationTicks;
    scenes[index - 1] = withDuration(previous, ticks - previous.cueTicks);
    scenes[index] = { ...withDuration(entry, right - ticks), cueTicks: ticks };
    return { ok: /** @type {const} */ (true), project: { ...project, scenes } };
  }
  if (request.kind === 'scene-end') {
    scenes[index] = withDuration(entry, ticks - entry.cueTicks);
    return { ok: /** @type {const} */ (true), project: { ...project, scenes } };
  }
  const layerId = request.layerId;
  if (!layerId) return refused('Choose a layer to edit.');
  const cue = entry.objectCues.find((c) => c.layerId === layerId);
  const hasPaths = entry.scene.paths.some((p) => p.layerId === layerId);
  const local = ticks - entry.cueTicks;
  let edited;
  if (request.kind === 'layer-start') {
    edited = !hasPaths && (!cue || cue.reveal?.mode === 'draw')
      ? setObjectVisibleFrom(project, entry.scene.id, layerId, local || null)
      : setObjectCue(project, entry.scene.id, layerId, local);
  } else if (cue?.reveal && cue.reveal.mode !== 'draw') {
    edited = setObjectReveal(project, entry.scene.id, layerId, { ...cue.reveal, durationTicks: ticks });
  } else {
    edited = setObjectDrawDuration(project, entry.scene.id, layerId, ticks);
  }
  if (!edited.ok) return edited;
  const changed = edited.project.scenes[index];
  const paths = new Set(entry.scene.paths.filter((p) => p.layerId === layerId).map((p) => p.id));
  const changedStrokes = new Map(changed.timeline.strokes.filter((s) => paths.has(s.pathId)).map((s) => [s.pathId, s]));
  const shift = request.kind === 'layer-start' && hasPaths ? local - (cue?.cueTicks ?? 0) : 0;
  const strokes = entry.timeline.strokes.map((s) => {
    if (!paths.has(s.pathId)) return s;
    if (request.kind === 'layer-start') return { ...s, startTicks: s.startTicks + shift, endTicks: s.endTicks + shift };
    return changedStrokes.get(s.pathId) ?? s;
  });
  const drawn = frameUp(strokes.reduce((max, s) => Math.max(max, s.endTicks), 0));
  if (drawn > entry.timing.durationTicks) return refused('The layer would finish after the scene ends.');
  const timeline = withTimelineReveals({ ...entry.timeline, strokes }, changed.objectCues);
  scenes[index] = { ...entry, objectCues: changed.objectCues, timeline, timing: authorTiming(timeline),
    holdTicks: entry.timing.durationTicks - drawn };
  return { ok: /** @type {const} */ (true), project: { ...project, scenes } };
}
