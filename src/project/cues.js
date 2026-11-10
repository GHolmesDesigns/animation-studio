// @ts-check
// Scene and object cue placement against narration (decision record 0009).
//
// Cues and holds are the values the animator edits. Stroke start/end ticks are
// derived from the engine timeline plus those cues, then stored so reopen plays
// the same picture without re-deriving from constants alone.

import { objectPathIds } from '../scene/stroke-edit.js';
import { TICKS_PER_FRAME, frameToTicks, resolveTimeline, ticksToFrame } from '../scene/timeline.js';
import { authorTiming } from './timing.js';

/**
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {import('../scene/timeline.js').Timeline} Timeline
 * @typedef {import('./project-schema.js').AuthoredTiming} AuthoredTiming
 * @typedef {import('./project-schema.js').ObjectCue} ObjectCue
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 * @typedef {import('./io.js').Project} Project
 * @typedef {import('./io.js').ProjectScene} ProjectScene
 */

/**
 * True when ticks land on a whole project frame.
 * @param {number} ticks
 */
export function isFrameAligned(ticks) {
  return Number.isInteger(ticks) && ticks >= 0 && ticks % TICKS_PER_FRAME === 0;
}

/**
 * Derive one object cue per layer from authored (or resolved) stroke starts.
 * @param {Scene} scene
 * @param {AuthoredTiming | Timeline} timing
 * @returns {ObjectCue[]}
 */
export function deriveObjectCues(scene, timing) {
  const strokes = 'strokes' in timing ? timing.strokes : [];
  const byPath = new Map(strokes.map((s) => [s.pathId, s.startTicks]));
  /** @type {ObjectCue[]} */
  const cues = [];
  for (const layer of scene.layers) {
    const pathIds = objectPathIds(scene, layer.id);
    if (pathIds.length === 0) continue;
    const start = byPath.get(pathIds[0]);
    if (start === undefined) continue;
    cues.push({ layerId: layer.id, cueTicks: start });
  }
  return cues;
}

/**
 * Apply object cues and a hold to a scene: resolve natural stroke timing, shift
 * each object so its first stroke starts at its cue, then extend by holdTicks.
 * @param {Scene} scene
 * @param {ReadonlyArray<ObjectCue>} objectCues
 * @param {number} holdTicks
 * @returns {{ ok: true, timing: AuthoredTiming, timeline: Timeline } | { ok: false, errors: ProjectError[] }}
 */
export function applyCues(scene, objectCues, holdTicks) {
  /** @type {ProjectError[]} */
  const errors = [];
  if (!isFrameAligned(holdTicks)) {
    errors.push({
      code: 'cue.invalid',
      path: '/holdTicks',
      message: 'holdTicks must be a non-negative multiple of one frame (20 ticks).',
    });
  }
  /** @type {Map<string, number>} */
  const cueByLayer = new Map();
  for (const cue of objectCues) {
    if (typeof cue.layerId !== 'string' || !scene.layers.some((l) => l.id === cue.layerId)) {
      errors.push({
        code: 'cue.unknown-object',
        path: '/objectCues',
        message: `objectCues names unknown layer "${String(cue.layerId)}".`,
      });
      continue;
    }
    if (!isFrameAligned(cue.cueTicks)) {
      errors.push({
        code: 'cue.invalid',
        path: '/objectCues',
        message: `Object cue for "${cue.layerId}" must be a non-negative multiple of one frame.`,
      });
      continue;
    }
    if (cueByLayer.has(cue.layerId)) {
      errors.push({
        code: 'cue.duplicate',
        path: '/objectCues',
        message: `Object "${cue.layerId}" has more than one cue.`,
      });
      continue;
    }
    cueByLayer.set(cue.layerId, cue.cueTicks);
  }
  if (errors.length > 0) return { ok: false, errors };

  const base = resolveTimeline(scene);
  /** @type {Map<string, number>} */
  const naturalFirst = new Map();
  for (const stroke of base.strokes) {
    if (!naturalFirst.has(stroke.layerId)) naturalFirst.set(stroke.layerId, stroke.startTicks);
  }

  const shifted = base.strokes.map((stroke) => {
    const natural = /** @type {number} */ (naturalFirst.get(stroke.layerId));
    const cue = cueByLayer.has(stroke.layerId)
      ? /** @type {number} */ (cueByLayer.get(stroke.layerId))
      : natural;
    const delta = cue - natural;
    return {
      ...stroke,
      startTicks: stroke.startTicks + delta,
      endTicks: stroke.endTicks + delta,
    };
  });

  if (shifted.some((s) => s.startTicks < 0)) {
    return {
      ok: false,
      errors: [{
        code: 'cue.invalid',
        path: '/objectCues',
        message: 'An object cue placed a stroke before tick 0.',
      }],
    };
  }

  const lastEnd = shifted.length === 0 ? 0 : Math.max(...shifted.map((s) => s.endTicks));
  const durationTicks = lastEnd + holdTicks;
  if (durationTicks % TICKS_PER_FRAME !== 0) {
    return {
      ok: false,
      errors: [{
        code: 'cue.invalid',
        path: '/holdTicks',
        message: 'Scene duration must land on a whole frame.',
      }],
    };
  }

  /** @type {Timeline} */
  const timeline = {
    ...base,
    durationTicks,
    durationFrames: durationTicks / TICKS_PER_FRAME,
    strokes: shifted,
  };
  return { ok: true, timing: authorTiming(timeline), timeline };
}

/**
 * Project-absolute video duration from authored scene cues and scene lengths.
 * @param {Pick<Project, 'scenes'>} project
 */
export function videoDurationTicks(project) {
  let max = 0;
  for (const entry of project.scenes) {
    const end = entry.cueTicks + entry.timing.durationTicks;
    if (end > max) max = end;
  }
  return max;
}

/**
 * Absolute frame for a scene cue (project timeline).
 * @param {number} cueTicks
 */
export function absoluteFrameFromTicks(cueTicks) {
  return ticksToFrame(cueTicks);
}

/**
 * Absolute frame for an object cue inside a scene.
 * @param {number} sceneCueTicks
 * @param {number} objectCueTicks
 */
export function absoluteObjectFrame(sceneCueTicks, objectCueTicks) {
  return ticksToFrame(sceneCueTicks + objectCueTicks);
}

/**
 * Report when narration extends past the composed video.
 * @param {Pick<Project, 'narration' | 'scenes'>} project
 * @returns {null | {
 *   code: 'narration.overrun',
 *   path: '/narration',
 *   message: string,
 *   narrationTicks: number,
 *   videoTicks: number,
 *   narrationFrames: number,
 *   videoFrames: number,
 * }}
 */
export function narrationOverrun(project) {
  if (project.narration === null) return null;
  const videoTicks = videoDurationTicks(project);
  const narrationTicks = project.narration.durationTicks;
  if (narrationTicks <= videoTicks) return null;
  return {
    code: 'narration.overrun',
    path: '/narration',
    message: `Narration runs ${narrationTicks} ticks (${ticksToFrame(narrationTicks)} frames) but the video ends at ${videoTicks} ticks (${ticksToFrame(videoTicks)} frames).`,
    narrationTicks,
    videoTicks,
    narrationFrames: ticksToFrame(narrationTicks),
    videoFrames: ticksToFrame(videoTicks),
  };
}

/**
 * Set a scene's project-absolute start cue. Does not rewrite stroke timing.
 * @param {Project} project
 * @param {string} sceneId
 * @param {number} cueTicks
 * @returns {{ ok: true, project: Project } | { ok: false, errors: ProjectError[] }}
 */
export function setSceneCue(project, sceneId, cueTicks) {
  if (!isFrameAligned(cueTicks)) {
    return {
      ok: false,
      errors: [{
        code: 'cue.invalid',
        path: '/cueTicks',
        message: 'Scene cueTicks must be a non-negative multiple of one frame (20 ticks).',
      }],
    };
  }
  const index = project.scenes.findIndex((s) => s.scene.id === sceneId);
  if (index < 0) {
    return {
      ok: false,
      errors: [{ code: 'scene.unknown', path: '/scenes', message: `This project has no scene "${sceneId}".` }],
    };
  }
  const scenes = project.scenes.map((entry, i) => (i === index ? { ...entry, cueTicks } : entry));
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/**
 * Set the hold after the last stroke and rebuild authored timing.
 * @param {Project} project
 * @param {string} sceneId
 * @param {number} holdTicks
 */
export function setSceneHold(project, sceneId, holdTicks) {
  const index = project.scenes.findIndex((s) => s.scene.id === sceneId);
  if (index < 0) {
    return {
      ok: false,
      errors: [{ code: 'scene.unknown', path: '/scenes', message: `This project has no scene "${sceneId}".` }],
    };
  }
  const entry = project.scenes[index];
  const applied = applyCues(entry.scene, entry.objectCues, holdTicks);
  if (!applied.ok) return applied;
  const scenes = project.scenes.map((s, i) => (i === index
    ? {
      ...s,
      holdTicks,
      timing: applied.timing,
      timeline: applied.timeline,
    }
    : s));
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/**
 * Move one object's draw cue inside a scene and rebuild authored timing.
 * Source narration is untouched.
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {number} cueTicks
 */
export function setObjectCue(project, sceneId, layerId, cueTicks) {
  const index = project.scenes.findIndex((s) => s.scene.id === sceneId);
  if (index < 0) {
    return {
      ok: false,
      errors: [{ code: 'scene.unknown', path: '/scenes', message: `This project has no scene "${sceneId}".` }],
    };
  }
  const entry = project.scenes[index];
  if (!entry.scene.layers.some((l) => l.id === layerId)) {
    return {
      ok: false,
      errors: [{
        code: 'cue.unknown-object',
        path: '/objectCues',
        message: `Scene "${sceneId}" has no object "${layerId}".`,
      }],
    };
  }
  if (!isFrameAligned(cueTicks)) {
    return {
      ok: false,
      errors: [{
        code: 'cue.invalid',
        path: '/objectCues',
        message: 'Object cueTicks must be a non-negative multiple of one frame (20 ticks).',
      }],
    };
  }
  const objectCues = entry.objectCues.some((c) => c.layerId === layerId)
    ? entry.objectCues.map((c) => (c.layerId === layerId ? { layerId, cueTicks } : c))
    : [...entry.objectCues, { layerId, cueTicks }];
  const applied = applyCues(entry.scene, objectCues, entry.holdTicks);
  if (!applied.ok) return applied;
  const scenes = project.scenes.map((s, i) => (i === index
    ? {
      ...s,
      objectCues,
      timing: applied.timing,
      timeline: applied.timeline,
    }
    : s));
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/**
 * @template {Project} T
 * @param {T} project
 * @returns {T}
 */
function freezeProject(project) {
  return deepFreeze(project);
}

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepFreeze(value) {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)
    || ArrayBuffer.isView(value)) {
    return value;
  }
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

export { frameToTicks, ticksToFrame };
