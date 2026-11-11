// @ts-check
// Scene and object cue placement against narration (decision records 0009 and 0024).
//
// Cues, holds, and object draw durations are the values the animator edits.
// Stroke start/end ticks are derived from those values, then stored so reopen
// plays the same picture without re-deriving from constants alone.

import { objectPathIds } from '../scene/stroke-edit.js';
import { TICKS_PER_FRAME, frameToTicks, resolveTimeline, ticksToFrame } from '../scene/timeline.js';
import { minimumObjectTicks, scheduleObjectDrawing, shareDrawWindow } from './draw-duration.js';
import { authorTiming } from './timing.js';

/**
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {import('../scene/timeline.js').Timeline} Timeline
 * @typedef {import('./project-schema.js').AuthoredTiming} AuthoredTiming
 * @typedef {import('./project-schema.js').ObjectCue} ObjectCue
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 * @typedef {ProjectError & { minimumTicks?: number }} CueError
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
    cues.push({ layerId: layer.id, cueTicks: start, drawDurationTicks: null });
  }
  return cues;
}

/**
 * Apply object cues and a hold to a scene: resolve natural stroke timing, shift
 * each object so its first stroke starts at its cue, then extend by holdTicks.
 * @param {Scene} scene
 * @param {ReadonlyArray<ObjectCue>} objectCues
 * @param {number} holdTicks
 * @returns {{ ok: true, timing: AuthoredTiming, timeline: Timeline } | { ok: false, errors: CueError[] }}
 */
export function applyCues(scene, objectCues, holdTicks) {
  /** @type {CueError[]} */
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
  /** @type {Map<string, number | null>} */
  const durationByLayer = new Map();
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
    const duration = cue.drawDurationTicks ?? null;
    if (duration !== null && (!Number.isInteger(duration) || duration % TICKS_PER_FRAME !== 0 || duration <= 0)) {
      errors.push({
        code: 'duration.invalid',
        path: '/objectCues',
        message: `Object "${cue.layerId}" duration must be a positive multiple of one frame, or null for the fixed pen speed.`,
      });
      continue;
    }
    cueByLayer.set(cue.layerId, cue.cueTicks);
    durationByLayer.set(cue.layerId, duration);
  }
  if (errors.length > 0) return { ok: false, errors };

  const base = resolveTimeline(scene);
  /** @type {Map<string, import('../scene/timeline.js').Stroke[]>} */
  const grouped = new Map();
  for (const stroke of base.strokes) {
    const list = grouped.get(stroke.layerId);
    if (list) list.push(stroke);
    else grouped.set(stroke.layerId, [stroke]);
  }

  /** @type {Map<string, Map<string, { startTicks: number, endTicks: number }>>} */
  const relative = new Map();
  for (const [layerId, duration] of durationByLayer) {
    if (duration === null) continue;
    const group = grouped.get(layerId) ?? [];
    if (group.length === 0) {
      return {
        ok: false,
        errors: [{
          code: 'duration.unknown-object',
          path: '/objectCues',
          message: `Object "${layerId}" has no strokes to time.`,
        }],
      };
    }
    const scheduled = scheduleObjectDrawing(group.map((stroke) => stroke.lengthPx), duration);
    if (!scheduled.ok) {
      return {
        ok: false,
        errors: [{
          code: 'duration.too-short',
          path: '/objectCues',
          message: `Object "${layerId}" needs at least ${scheduled.minimumTicks} ticks (${scheduled.minimumTicks / TICKS_PER_FRAME} frames) so every stroke lasts one frame and every pen lift lasts one frame. ${duration} ticks is too short, so the timing was left unchanged.`,
          minimumTicks: scheduled.minimumTicks,
        }],
      };
    }
    relative.set(layerId, new Map(group.map((stroke, i) => [stroke.pathId, scheduled.spans[i]])));
  }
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
    const span = relative.get(stroke.layerId)?.get(stroke.pathId);
    if (span) {
      return {
        ...stroke,
        startTicks: cue + span.startTicks,
        endTicks: cue + span.endTicks,
      };
    }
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
    ? entry.objectCues.map((c) => (c.layerId === layerId
      ? { layerId, cueTicks, drawDurationTicks: c.drawDurationTicks ?? null }
      : { layerId: c.layerId, cueTicks: c.cueTicks, drawDurationTicks: c.drawDurationTicks ?? null }))
    : [...entry.objectCues.map((c) => ({
      layerId: c.layerId,
      cueTicks: c.cueTicks,
      drawDurationTicks: c.drawDurationTicks ?? null,
    })), { layerId, cueTicks, drawDurationTicks: null }];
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
 * Give one object a draw duration. Other objects keep their timing.
 * A duration that cannot give every stroke and lift one frame is refused.
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {number} durationTicks
 * @returns {{ ok: true, project: Project } | { ok: false, errors: CueError[] }}
 */
export function setObjectDrawDuration(project, sceneId, layerId, durationTicks) {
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
        code: 'duration.unknown-object',
        path: '/objectCues',
        message: `Scene "${sceneId}" has no object "${layerId}".`,
      }],
    };
  }
  const strokeCount = objectPathIds(entry.scene, layerId).length;
  const minimumTicks = minimumObjectTicks(strokeCount);
  if (!Number.isInteger(durationTicks)) {
    return {
      ok: false,
      errors: [{
        code: 'duration.invalid',
        path: '/objectCues',
        message: 'An object duration must be an integer number of ticks.',
      }],
    };
  }
  if (strokeCount === 0 || durationTicks < minimumTicks) {
    const shortest = strokeCount === 0 ? TICKS_PER_FRAME : minimumTicks;
    return {
      ok: false,
      errors: [{
        code: 'duration.too-short',
        path: '/objectCues',
        message: strokeCount === 0
          ? `Object "${layerId}" has no strokes to time. The timing was left unchanged.`
          : `Object "${layerId}" needs at least ${shortest} ticks (${shortest / TICKS_PER_FRAME} frames) so every stroke lasts one frame and every pen lift lasts one frame. ${durationTicks} ticks is too short, so the timing was left unchanged.`,
        minimumTicks: shortest,
      }],
    };
  }
  if (durationTicks % TICKS_PER_FRAME !== 0) {
    return {
      ok: false,
      errors: [{
        code: 'duration.invalid',
        path: '/objectCues',
        message: 'An object duration must be a positive multiple of one frame (20 ticks).',
      }],
    };
  }

  const objectCues = entry.objectCues.some((c) => c.layerId === layerId)
    ? entry.objectCues.map((c) => ({
      layerId: c.layerId,
      cueTicks: c.cueTicks,
      drawDurationTicks: c.layerId === layerId ? durationTicks : (c.drawDurationTicks ?? null),
    }))
    : [...entry.objectCues.map((c) => ({
      layerId: c.layerId,
      cueTicks: c.cueTicks,
      drawDurationTicks: c.drawDurationTicks ?? null,
    })), {
      layerId,
      cueTicks: deriveObjectCues(entry.scene, entry.timing).find((c) => c.layerId === layerId)?.cueTicks ?? 0,
      drawDurationTicks: durationTicks,
    }];
  const applied = applyCues(entry.scene, objectCues, entry.holdTicks);
  if (!applied.ok) return applied;
  const scenes = project.scenes.map((s, i) => (i === index
    ? { ...s, objectCues, timing: applied.timing, timeline: applied.timeline }
    : s));
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/**
 * Pack a scene's objects into a drawing window, sharing it by path length.
 * Omitting the window uses the gap from this scene's cue to the next scene's
 * cue, minus this scene's end hold.
 * @param {Project} project
 * @param {string} sceneId
 * @param {number} [windowTicks]
 * @returns {{ ok: true, project: Project, windowTicks: number } | { ok: false, errors: CueError[] }}
 */
export function fitSceneDrawWindow(project, sceneId, windowTicks) {
  const index = project.scenes.findIndex((s) => s.scene.id === sceneId);
  if (index < 0) {
    return {
      ok: false,
      errors: [{ code: 'scene.unknown', path: '/scenes', message: `This project has no scene "${sceneId}".` }],
    };
  }
  const entry = project.scenes[index];
  /** @type {number} */
  let window;
  if (windowTicks === undefined) {
    const next = project.scenes[index + 1];
    if (!next) {
      return {
        ok: false,
        errors: [{
          code: 'duration.no-window',
          path: '/scenes',
          message: `Scene "${sceneId}" has no following scene cue. Pass the drawing window in ticks.`,
        }],
      };
    }
    window = next.cueTicks - entry.cueTicks - entry.holdTicks;
  } else {
    window = windowTicks;
  }
  if (!Number.isInteger(window)) {
    return {
      ok: false,
      errors: [{
        code: 'duration.invalid',
        path: '/scenes',
        message: 'The drawing window must be an integer number of ticks.',
      }],
    };
  }

  const stats = objectStats(entry.scene);
  const cueOf = new Map(entry.objectCues.map((c) => [c.layerId, c.cueTicks]));
  const objects = [...stats.values()].sort((a, b) => {
    const cueA = cueOf.get(a.layerId) ?? 0;
    const cueB = cueOf.get(b.layerId) ?? 0;
    if (cueA !== cueB) return cueA - cueB;
    return a.firstDraw - b.firstDraw;
  });
  const minimumTicks = objects.reduce((sum, object) => sum + minimumObjectTicks(object.strokeCount), 0);
  if (window <= 0 || window < minimumTicks) {
    return {
      ok: false,
      errors: [{
        code: 'duration.too-short',
        path: '/scenes',
        message: `A drawing window of ${window} ticks is too short. The shortest window for this scene is ${minimumTicks} ticks (${minimumTicks / TICKS_PER_FRAME} frames). The timing was left unchanged.`,
        minimumTicks,
      }],
    };
  }
  if (window % TICKS_PER_FRAME !== 0) {
    return {
      ok: false,
      errors: [{
        code: 'duration.invalid',
        path: '/scenes',
        message: 'The drawing window must be a whole number of frames (a multiple of 20 ticks).',
      }],
    };
  }

  const shared = shareDrawWindow(objects, window);
  if (!shared.ok) {
    return {
      ok: false,
      errors: [{
        code: 'duration.too-short',
        path: '/scenes',
        message: `A drawing window of ${window} ticks is too short. The shortest window for this scene is ${shared.minimumTicks} ticks (${shared.minimumTicks / TICKS_PER_FRAME} frames). The timing was left unchanged.`,
        minimumTicks: shared.minimumTicks,
      }],
    };
  }

  let cursor = 0;
  /** @type {Map<string, { cueTicks: number, drawDurationTicks: number }>} */
  const placed = new Map();
  for (const object of objects) {
    const duration = /** @type {number} */ (shared.durations.get(object.layerId));
    placed.set(object.layerId, { cueTicks: cursor, drawDurationTicks: duration });
    cursor += duration;
  }

  const seen = new Set(entry.objectCues.map((c) => c.layerId));
  const objectCues = entry.objectCues.map((cue) => {
    const place = placed.get(cue.layerId);
    if (!place) {
      return {
        layerId: cue.layerId,
        cueTicks: cue.cueTicks,
        drawDurationTicks: cue.drawDurationTicks ?? null,
      };
    }
    return { layerId: cue.layerId, cueTicks: place.cueTicks, drawDurationTicks: place.drawDurationTicks };
  });
  for (const object of objects) {
    if (seen.has(object.layerId)) continue;
    const place = /** @type {{ cueTicks: number, drawDurationTicks: number }} */ (placed.get(object.layerId));
    objectCues.push({ layerId: object.layerId, cueTicks: place.cueTicks, drawDurationTicks: place.drawDurationTicks });
  }

  const applied = applyCues(entry.scene, objectCues, entry.holdTicks);
  if (!applied.ok) return applied;
  const scenes = project.scenes.map((s, i) => (i === index
    ? { ...s, objectCues, timing: applied.timing, timeline: applied.timeline }
    : s));
  return { ok: true, project: freezeProject({ ...project, scenes }), windowTicks: window };
}

/**
 * @param {Scene} scene
 */
function objectStats(scene) {
  const timeline = resolveTimeline(scene);
  /** @type {Map<string, { layerId: string, lengthPx: number, strokeCount: number, firstDraw: number }>} */
  const stats = new Map();
  timeline.strokes.forEach((stroke, index) => {
    const current = stats.get(stroke.layerId);
    if (!current) {
      stats.set(stroke.layerId, {
        layerId: stroke.layerId,
        lengthPx: stroke.lengthPx,
        strokeCount: 1,
        firstDraw: index,
      });
      return;
    }
    current.lengthPx += stroke.lengthPx;
    current.strokeCount += 1;
  });
  return stats;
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
