// @ts-check
// Scene and object cue placement against narration (decision records 0009 and 0024).
//
// Cues, holds, and object draw durations are the values the animator edits.
// Stroke start/end ticks are derived from those values, then stored so reopen
// plays the same picture without re-deriving from constants alone.

import { loadLayerRasters } from '../scene/layer-rasters.js';
import { penStrokes } from '../scene/pen.js';
import { objectPathIds } from '../scene/stroke-edit.js';
import {
  PACE_CEILING_PX_PER_SECOND, PACED_DRAWING_SHARE_MAX, PACED_MIN_LIFT_TICKS, TICKS_PER_FRAME, TICKS_PER_SECOND,
  frameToTicks, resolveTimeline, ticksToFrame,
} from '../scene/timeline.js';
import {
  DENSE_FAST_CEILING_PX_PER_SECOND, DENSE_LONG_CONTOUR_PX, pacedCappedBudget,
  minimumObjectTicks, pacedDrawingBudget, pacedLiftTicks, pacedObjectNeeds,
  pacedSequenceMinimums, scheduleObjectDrawing, schedulePacedDrawing, shareDrawWindow,
} from './draw-duration.js';
import { nearWhiteFillPathIds } from './near-white-fills.js';
import { redundantPathIds } from './new-pixel-paths.js';
import { withTimelineComposeHidden } from './layers.js';
import {
  cloneObjectCue, defaultObjectReveal, isNonPenReveal, normalizeObjectReveal,
  withTimelineReveals,
} from './reveal.js';
import { authorTiming, timelineFromAuthored } from './timing.js';
import { objectStartTicks, withWordMovement } from './word-movement.js';

/** An explicit cut can begin just after an off-grid word, within TL-04's tolerance.
 * @param {import('./io.js').ProjectScene} entry
 * @param {import('./project-schema.js').NarrationWord} word */
function wordOffset(entry, word) {
  const offset = word.startTicks - entry.cueTicks;
  return entry.transitionIn === 'cut' && offset >= -TICKS_PER_SECOND / 10 ? Math.max(0, offset) : offset;
}

/**
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {import('../scene/timeline.js').Timeline} Timeline
 * @typedef {import('./project-schema.js').AuthoredTiming} AuthoredTiming
 * @typedef {import('./project-schema.js').ObjectCue} ObjectCue
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 * @typedef {ProjectError & { minimumTicks?: number, availableTicks?: number, missingTicks?: number, layerId?: string }} CueError
 * @typedef {import('./io.js').Project} Project
 * @typedef {import('./io.js').ProjectScene} ProjectScene
 * @typedef {'paced' | 'compressed'} FitMode
 * @typedef {{ leadTicks: number, tailTicks: number }} DenseFinish
 * @typedef {{ penCapTicks: number, reserveTicks: number }} PenCap
 * @typedef {{
 *   availableTicks: number,
 *   needTicks: number,
 *   neededAfterTicks: number,
 *   contoursOffPen: number,
 *   contoursOnPen: number,
 *   lineShareTraced: number,
 *   ceilingPxPerSecond: number,
 * }} DenseReport
 * @typedef {{ layerId: string, pauseTicks: number, pauseSeconds: number }} AnchorPause
 * @typedef {{ cueTicks: number, drawDurationTicks: number, revealDurationTicks?: number }} PlacedCue
 * @typedef {{
 *   layerId: string,
 *   mode: 'draw' | 'wipe' | 'fade' | 'pop',
 *   startTicks: number,
 *   delayTicks: number,
 * }} CoStartObject
 * @typedef {{
 *   wordIndex: number,
 *   word: string,
 *   startTicks: number,
 *   objects: CoStartObject[],
 * }} CoStart
 * A drawn object that first appears after its word because the single pen was
 * still busy (decision 0042). Ticks are scene-relative. `waitTicks` is how long
 * after the word the object's first stroke starts, and `heldBy` is the object
 * the pen was drawing, or lifting from, just before. The list covers a wait
 * behind an earlier word and the delay of a later object on the same word (C058).
 * @typedef {{
 *   layerId: string,
 *   wordIndex: number,
 *   word: string,
 *   wordStartTicks: number,
 *   startTicks: number,
 *   waitTicks: number,
 *   waitSeconds: number,
 *   waitFrames: number,
 *   heldBy: string,
 * }} PenWait
 * @typedef {import('./reveal.js').ObjectReveal} ObjectReveal
 * @typedef {import('./reveal.js').WipeDirection} WipeDirection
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
    cues.push({
      layerId: layer.id,
      cueTicks: start,
      drawDurationTicks: null,
      reveal: defaultObjectReveal(),
      anchor: null,
    });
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
  /** @type {Map<string, ObjectReveal>} */
  const revealByLayer = new Map();
  for (const cue of objectCues) {
    if (typeof cue.layerId !== 'string' || !scene.layers.some((l) => l.id === cue.layerId)) {
      errors.push({
        code: 'cue.unknown-object',
        path: '/objectCues',
        message: `objectCues names unknown layer "${String(cue.layerId)}".`,
      });
      continue;
    }
    if (!Number.isInteger(cue.cueTicks) || cue.cueTicks < 0) {
      errors.push({
        code: 'cue.invalid',
        path: '/objectCues',
        message: `Object cue for "${cue.layerId}" must be a non-negative integer number of ticks.`,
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
    if (duration !== null && (!Number.isInteger(duration) || duration <= 0)) {
      errors.push({
        code: 'duration.invalid',
        path: '/objectCues',
        message: `Object "${cue.layerId}" duration must be a positive integer number of ticks, or null for the fixed pen speed.`,
      });
      continue;
    }
    const revealChecked = normalizeObjectReveal(cue.reveal ?? defaultObjectReveal());
    if (!revealChecked.ok) {
      errors.push({
        code: 'reveal.invalid',
        path: '/objectCues',
        message: `Object "${cue.layerId}": ${revealChecked.message}`,
      });
      continue;
    }
    cueByLayer.set(cue.layerId, cue.cueTicks);
    durationByLayer.set(cue.layerId, duration);
    revealByLayer.set(cue.layerId, revealChecked.reveal);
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

  const rasters = tryLoadLayerRasters(scene);

  /** @type {Map<string, Map<string, { startTicks: number, endTicks: number }>>} */
  const relative = new Map();
  for (const [layerId, duration] of durationByLayer) {
    const reveal = revealByLayer.get(layerId) ?? defaultObjectReveal();
    const group = grouped.get(layerId) ?? [];
    if (isNonPenReveal(reveal)) {
      // Pathless non-pen reveals (C089): the layer PNG is wiped/faded/popped with
      // no strokes to collapse. With strokes, collapse them to the end of the
      // reveal window so the brush never paints them.
      const end = reveal.durationTicks;
      relative.set(layerId, new Map(group.map((stroke) => [stroke.pathId, {
        startTicks: end,
        endTicks: end,
      }])));
      continue;
    }
    if (duration === null) continue;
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
    const inputs = strokeShareInputs(group, base.canvas, rasters?.get(layerId) ?? null, rasters);
    const scheduled = scheduleObjectDrawing(inputs, duration);
    if (!scheduled.ok) {
      return {
        ok: false,
        errors: [{
          code: 'duration.too-short',
          path: '/objectCues',
          message: `Object "${layerId}" needs at least ${scheduled.minimumTicks} ticks so every stroke that draws lasts at least one tick. ${duration} ticks is too short, so the timing was left unchanged.`,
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
  // Stroke ends may land between frames when a duration is tight. Pad to the
  // next whole frame so preview and export keep an integer frame count.
  const drawnTicks = Math.ceil(lastEnd / TICKS_PER_FRAME) * TICKS_PER_FRAME;
  const durationTicks = drawnTicks + holdTicks;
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
  const timeline = withTimelineComposeHidden(withTimelineReveals({
    ...base,
    durationTicks,
    durationFrames: durationTicks / TICKS_PER_FRAME,
    strokes: shifted,
  }, objectCues.map((cue) => cloneObjectCue(cue))), scene);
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
 * Save a scene's narration opening phrase (or null for a closing scene with no
 * words of its own). Used by time-to-narration so a later run can re-time
 * without retyping (decision 0077 / C129).
 * @param {Project} project
 * @param {string} sceneId
 * @param {string | null} phrase
 * @returns {{ ok: true, project: Project } | { ok: false, errors: ProjectError[] }}
 */
export function setScenePhrase(project, sceneId, phrase) {
  if (phrase !== null && (typeof phrase !== 'string' || phrase.trim() === '')) {
    return {
      ok: false,
      errors: [{
        code: 'phrase.invalid',
        path: '/phrase',
        message: 'phrase must be null or a non-empty string.',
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
  const scenes = project.scenes.map((entry, i) => (
    i === index ? { ...entry, phrase: phrase === null ? null : phrase } : entry
  ));
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/** Set the incoming transition on a scene.
 * @param {Project} project @param {string} sceneId @param {'wipe' | 'cut'} transitionIn */
export function setSceneTransition(project, sceneId, transitionIn) {
  if (transitionIn !== 'wipe' && transitionIn !== 'cut') {
    return { ok: /** @type {const} */ (false), errors: [{ code: 'transition.invalid', path: '/transitionIn', message: 'Choose wipe or cut.' }] };
  }
  if (!project.scenes.some((entry) => entry.scene.id === sceneId)) {
    return { ok: /** @type {const} */ (false), errors: [{ code: 'scene.unknown', path: '/scenes', message: `This project has no scene "${sceneId}".` }] };
  }
  const scenes = project.scenes.map((entry) => entry.scene.id === sceneId ? { ...entry, transitionIn } : entry);
  return { ok: /** @type {const} */ (true), project: freezeProject({ ...project, scenes }) };
}

/** Align the first visible pen drawing of a cut to its own word. Hidden layers
 * may have occupied the pen schedule during fitting. Moving this drawing earlier
 * preserves its stroke durations and leaves all later visible drawings in place.
 * @param {Project} project @param {string} sceneId */
export function alignCutOpeningDrawing(project, sceneId) {
  const index = project.scenes.findIndex((entry) => entry.scene.id === sceneId);
  const entry = project.scenes[index];
  if (!entry || entry.transitionIn !== 'cut') {
    return { ok: /** @type {const} */ (false), errors: [{ code: 'transition.invalid', path: '/scenes', message: 'A cut scene is required.' }] };
  }
  const visibleTimeline = withTimelineComposeHidden(entry.timeline, entry.scene);
  const unchanged = () => {
    if (visibleTimeline === entry.timeline) return { ok: /** @type {const} */ (true), project };
    const scenes = project.scenes.map((item, i) => i === index ? { ...entry, timeline: visibleTimeline } : item);
    return { ok: /** @type {const} */ (true), project: freezeProject({ ...project, scenes }) };
  };
  const pen = penStrokes(visibleTimeline);
  const first = [...pen].sort((a, b) => a.startTicks - b.startTicks)[0];
  const cue = first && entry.objectCues.find((item) => item.layerId === first.layerId);
  const word = cue?.anchor ? project.narration?.words?.[cue.anchor.wordIndex] : undefined;
  if (!first || !cue || !word) return unchanged();
  const target = Math.max(0, word.startTicks - entry.cueTicks);
  const shift = first.startTicks - target;
  if (shift < -TICKS_PER_SECOND / 10) {
    return { ok: /** @type {const} */ (false), errors: [{ code: 'anchor.pen-wait', path: '/objectCues',
      message: 'The first visible drawing starts too far before its word. The timing was left unchanged.' }] };
  }
  if (shift <= TICKS_PER_SECOND / 10) return unchanged();
  const layer = entry.timeline.strokes.filter((stroke) => stroke.layerId === first.layerId);
  const end = Math.max(...layer.map((stroke) => stroke.endTicks)) - shift;
  const start = first.startTicks - shift;
  if (pen.some((stroke) => stroke.layerId !== first.layerId && stroke.startTicks < end && stroke.endTicks > start)) {
    return { ok: /** @type {const} */ (false), errors: [{ code: 'anchor.pen-wait', path: '/objectCues',
      message: 'The first visible drawing cannot start on its word without overlapping another drawing. The timing was left unchanged.' }] };
  }
  const ids = new Set(layer.map((stroke) => stroke.pathId));
  const timing = { ...entry.timing, strokes: entry.timing.strokes.map((stroke) => {
    if (!ids.has(stroke.pathId)) return stroke;
    // Off-pen contours may precede the first pen stroke. Move each by at
    // most its start so their duration remains intact at the scene boundary.
    const offset = Math.min(shift, stroke.startTicks);
    return { ...stroke, startTicks: stroke.startTicks - offset, endTicks: stroke.endTicks - offset };
  }) };
  const rebuilt = timelineFromAuthored(entry.scene, timing);
  if (!rebuilt.ok) return { ok: /** @type {const} */ (false), errors: rebuilt.errors };
  const objectCues = entry.objectCues.map((item) => item.layerId === first.layerId
    ? { ...item, cueTicks: Math.max(0, item.cueTicks - shift) } : item);
  const timeline = withTimelineComposeHidden(withTimelineReveals(rebuilt.timeline, objectCues), entry.scene);
  const scenes = project.scenes.map((item, i) => i === index ? { ...entry, timing, objectCues, timeline } : item);
  return { ok: /** @type {const} */ (true), project: freezeProject({ ...project, scenes }) };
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
 * @param {{ source?: 'user' | 'rule' }} [options]
 */
export function setObjectCue(project, sceneId, layerId, cueTicks, options = {}) {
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
    ? entry.objectCues.map((c) => {
      const cloned = cloneObjectCue(c);
      if (c.layerId !== layerId) return cloned;
      const next = { ...cloned, cueTicks };
      const marked = withWordMovement(cloned, entry, project.narration?.words, objectStartTicks(entry, next), options.source ?? 'user');
      return { ...marked, cueTicks };
    })
    : [...entry.objectCues.map((c) => cloneObjectCue(c)), {
      layerId,
      cueTicks,
      drawDurationTicks: null,
      reveal: defaultObjectReveal(),
      anchor: null,
    }];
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
 * Hold a pathless draw layer off screen until `visibleFromTicks`, then show it
 * at once (decision 0069). This is not a wipe, fade or pop, and it does not
 * add a reveal mode. `null` or 0 clears the hold. Stroke timing is left as it is.
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {number | null} visibleFromTicks
 * @param {{ source?: 'user' | 'rule' }} [options]
 * @returns {{ ok: true, project: Project } | { ok: false, errors: CueError[] }}
 */
export function setObjectVisibleFrom(project, sceneId, layerId, visibleFromTicks, options = {}) {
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
  if (visibleFromTicks !== null && !isFrameAligned(visibleFromTicks)) {
    return {
      ok: false,
      errors: [{
        code: 'cue.invalid',
        path: '/objectCues',
        message: 'visibleFromTicks must be a non-negative multiple of one frame (20 ticks). The timing was left unchanged.',
      }],
    };
  }
  const existing = entry.objectCues.find((c) => c.layerId === layerId);
  if (existing && isNonPenReveal(existing.reveal ?? defaultObjectReveal())) {
    return {
      ok: false,
      errors: [{
        code: 'reveal.not-draw',
        path: '/objectCues',
        message: `Object "${layerId}" uses a ${existing.reveal.mode}. Holding it back would need that reveal, which this does not add. The timing was left unchanged.`,
      }],
    };
  }
  const hold = visibleFromTicks === null || visibleFromTicks === 0 ? null : visibleFromTicks;
  if (hold !== null && hold >= entry.timeline.durationTicks) {
    return {
      ok: false,
      errors: [{
        code: 'cue.invalid',
        path: '/objectCues',
        message: `Object "${layerId}" would first show at tick ${hold}, at or after this scene ends (${entry.timeline.durationTicks} ticks), so the final frame would miss it. No wipe, fade or pop was added. The timing was left unchanged.`,
      }],
    };
  }
  const objectCues = existing
    ? entry.objectCues.map((c) => {
      const cloned = cloneObjectCue(c);
      if (c.layerId !== layerId) return cloned;
      const next = { ...cloned, visibleFromTicks: hold ?? undefined };
      const marked = withWordMovement(cloned, entry, project.narration?.words, objectStartTicks(entry, next), options.source ?? 'user');
      return cloneObjectCue({ ...marked, visibleFromTicks: hold });
    })
    : [...entry.objectCues.map((c) => cloneObjectCue(c)), cloneObjectCue({
      layerId,
      cueTicks: 0,
      drawDurationTicks: null,
      reveal: defaultObjectReveal(),
      anchor: null,
      visibleFromTicks: hold,
    })];
  const timeline = withTimelineReveals(entry.timeline, objectCues);
  const scenes = project.scenes.map((s, i) => (i === index ? { ...s, objectCues, timeline } : s));
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/** Minimum frame-aligned drawing time using the same rules as the duration editor.
 * @param {Scene} scene @returns {Map<string, number>} */
export function minimumLayerDrawTicks(scene) {
  const base = resolveTimeline(scene);
  const rasters = tryLoadLayerRasters(scene);
  const groups = new Map();
  for (const stroke of base.strokes) {
    const group = groups.get(stroke.layerId) ?? [];
    group.push(stroke);
    groups.set(stroke.layerId, group);
  }
  const result = new Map();
  for (const [id, group] of groups) {
    const inputs = strokeShareInputs(group, base.canvas, rasters?.get(id) ?? null, rasters);
    result.set(id, Math.ceil(minimumObjectTicks(inputs) / TICKS_PER_FRAME) * TICKS_PER_FRAME);
  }
  return result;
}

/**
 * Give one object a draw duration. Other objects keep their timing.
 * A duration that cannot give every stroke and lift one frame is refused.
 * Pass `null` to clear a duration and restore the fixed pen speed.
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {number | null} durationTicks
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
  const existing = entry.objectCues.find((c) => c.layerId === layerId);
  if (existing && isNonPenReveal(existing.reveal ?? defaultObjectReveal())) {
    return {
      ok: false,
      errors: [{
        code: 'reveal.not-draw',
        path: '/objectCues',
        message: `Object "${layerId}" uses a non-pen reveal. Set its reveal duration with setObjectReveal instead. The timing was left unchanged.`,
      }],
    };
  }
  if (durationTicks === null) {
    const objectCues = entry.objectCues.some((c) => c.layerId === layerId)
      ? entry.objectCues.map((c) => {
        const cloned = cloneObjectCue(c);
        if (c.layerId !== layerId) return cloned;
        return { ...cloned, drawDurationTicks: null };
      })
      : [...entry.objectCues.map((c) => cloneObjectCue(c)), {
        layerId,
        cueTicks: deriveObjectCues(entry.scene, entry.timing).find((c) => c.layerId === layerId)?.cueTicks ?? 0,
        drawDurationTicks: null,
        reveal: defaultObjectReveal(),
        anchor: null,
      }];
    const applied = applyCues(entry.scene, objectCues, entry.holdTicks);
    if (!applied.ok) return applied;
    const scenes = project.scenes.map((s, i) => (i === index
      ? { ...s, objectCues, timing: applied.timing, timeline: applied.timeline }
      : s));
    return { ok: true, project: freezeProject({ ...project, scenes }) };
  }

  const pathIds = objectPathIds(entry.scene, layerId);
  const strokeCount = pathIds.length;
  const base = resolveTimeline(entry.scene);
  const group = base.strokes.filter((stroke) => stroke.layerId === layerId);
  const rasters = tryLoadLayerRasters(entry.scene);
  const inputs = strokeShareInputs(group, base.canvas, rasters?.get(layerId) ?? null, rasters);
  const minimumTicks = minimumObjectTicks(inputs);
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
    const shortest = strokeCount === 0 ? 1 : minimumTicks;
    return {
      ok: false,
      errors: [{
        code: 'duration.too-short',
        path: '/objectCues',
        message: strokeCount === 0
          ? `Object "${layerId}" has no strokes to time. The timing was left unchanged.`
          : `Object "${layerId}" needs at least ${shortest} ticks so every stroke that draws lasts at least one tick. ${durationTicks} ticks is too short, so the timing was left unchanged.`,
        minimumTicks: shortest,
      }],
    };
  }

  const objectCues = entry.objectCues.some((c) => c.layerId === layerId)
    ? entry.objectCues.map((c) => {
      const cloned = cloneObjectCue(c);
      if (c.layerId !== layerId) return cloned;
      return { ...cloned, drawDurationTicks: durationTicks };
    })
    : [...entry.objectCues.map((c) => cloneObjectCue(c)), {
      layerId,
      cueTicks: deriveObjectCues(entry.scene, entry.timing).find((c) => c.layerId === layerId)?.cueTicks ?? 0,
      drawDurationTicks: durationTicks,
      reveal: defaultObjectReveal(),
      anchor: null,
    }];
  const applied = applyCues(entry.scene, objectCues, entry.holdTicks);
  if (!applied.ok) return applied;
  const scenes = project.scenes.map((s, i) => (i === index
    ? { ...s, objectCues, timing: applied.timing, timeline: applied.timeline }
    : s));
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/**
 * Set how an object appears: draw (pen), wipe, fade, or pop.
 * An invalid mode or duration leaves the open project unchanged.
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {{
 *   mode: import('./reveal.js').RevealMode,
 *   direction?: WipeDirection | null,
 *   durationTicks?: number,
 * }} reveal
 * @returns {{ ok: true, project: Project } | { ok: false, errors: CueError[] }}
 */
export function setObjectReveal(project, sceneId, layerId, reveal) {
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
        code: 'reveal.unknown-object',
        path: '/objectCues',
        message: `Scene "${sceneId}" has no object "${layerId}".`,
      }],
    };
  }
  const prior = entry.objectCues.find((c) => c.layerId === layerId);
  const durationTicks = reveal.durationTicks
    ?? prior?.reveal?.durationTicks
    ?? defaultObjectReveal().durationTicks;
  const direction = reveal.mode === 'wipe'
    ? (reveal.direction ?? prior?.reveal?.direction ?? 'left-to-right')
    : null;
  const checked = normalizeObjectReveal({
    mode: reveal.mode,
    direction,
    durationTicks,
  });
  if (!checked.ok) {
    return {
      ok: false,
      errors: [{
        code: 'reveal.invalid',
        path: '/objectCues',
        message: checked.message + ' The timing was left unchanged.',
      }],
    };
  }
  const nextReveal = checked.reveal;
  const pathIds = objectPathIds(entry.scene, layerId);
  // Draw still needs strokes. Wipe, fade and pop may run on a pathless layer
  // (C089: plan-skipped path tracing); renderFrame paints the layer PNG.
  if (pathIds.length === 0 && !isNonPenReveal(nextReveal)) {
    return {
      ok: false,
      errors: [{
        code: 'reveal.unknown-object',
        path: '/objectCues',
        message: `Object "${layerId}" has no strokes to reveal. The timing was left unchanged.`,
      }],
    };
  }

  const objectCues = entry.objectCues.some((c) => c.layerId === layerId)
    ? entry.objectCues.map((c) => {
      const cloned = cloneObjectCue(c);
      if (c.layerId !== layerId) return cloned;
      return {
        ...cloned,
        reveal: nextReveal,
        // Non-pen reveals own the object's window; draw keeps any prior duration.
        drawDurationTicks: isNonPenReveal(nextReveal)
          ? nextReveal.durationTicks
          : (c.drawDurationTicks ?? null),
      };
    })
    : [...entry.objectCues.map((c) => cloneObjectCue(c)), {
      layerId,
      cueTicks: deriveObjectCues(entry.scene, entry.timing).find((c) => c.layerId === layerId)?.cueTicks ?? 0,
      drawDurationTicks: isNonPenReveal(nextReveal) ? nextReveal.durationTicks : null,
      reveal: nextReveal,
      anchor: null,
    }];

  const applied = applyCues(entry.scene, objectCues, entry.holdTicks);
  if (!applied.ok) return applied;
  const scenes = project.scenes.map((s, i) => (i === index
    ? { ...s, objectCues, timing: applied.timing, timeline: applied.timeline }
    : s));
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/**
 * Tie an object to a narration word, or clear that tie when `wordIndex` is
 * null. Drawn objects and wipe, fade, and pop objects can take the tie.
 * Stroke ticks stay as they are; the paced fit is what moves them.
 * `picked` records that a person chose the word, so Time to narration keeps it
 * (decision 0089); a tie set by the rule carries no mark.
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {number | null} wordIndex
 * @param {{ picked?: boolean }} [options]
 * @returns {{ ok: true, project: Project } | { ok: false, errors: CueError[] }}
 */
export function setObjectAnchor(project, sceneId, layerId, wordIndex, options = {}) {
  const index = project.scenes.findIndex((s) => s.scene.id === sceneId);
  if (index < 0) {
    return {
      ok: false,
      errors: [{ code: 'scene.unknown', path: '/scenes', message: `This project has no scene "${sceneId}".` }],
    };
  }
  const entry = project.scenes[index];
  if (!entry.scene.layers.some((layer) => layer.id === layerId)) {
    return {
      ok: false,
      errors: [{
        code: 'anchor.unknown-object',
        path: '/objectCues',
        message: `Scene "${sceneId}" has no object "${layerId}".`,
      }],
    };
  }

  /** @type {import('./project-schema.js').ObjectAnchor} */
  let anchor = null;
  if (wordIndex !== null) {
    const words = project.narration?.words ?? null;
    if (!words || words.length === 0) {
      return {
        ok: false,
        errors: [{
          code: 'anchor.no-words',
          path: '/narration/words',
          message: 'This project has no narration words. The timing was left unchanged.',
        }],
      };
    }
    if (!Number.isInteger(wordIndex) || wordIndex < 0 || wordIndex >= words.length) {
      return {
        ok: false,
        errors: [{
          code: 'anchor.unknown-word',
          path: '/objectCues',
          message: `Word index ${String(wordIndex)} is outside this narration's ${words.length} words. The timing was left unchanged.`,
        }],
      };
    }
    const existing = entry.objectCues.find((cue) => cue.layerId === layerId);
    const reveal = existing?.reveal ?? defaultObjectReveal();
    const word = words[wordIndex];
    if (wordOffset(entry, word) < 0) {
      return {
        ok: false,
        errors: [{
          code: 'anchor.before-cue',
          path: '/objectCues',
          message: `The anchor for "${layerId}" is word ${wordIndex} ("${word.text}"), which starts before this scene's cue. The timing was left unchanged.`,
        }],
      };
    }
    const next = project.scenes[index + 1];
    if (next) {
      const window = next.cueTicks - entry.cueTicks - entry.holdTicks;
      if (word.startTicks > entry.cueTicks + window) {
        return {
          ok: false,
          errors: [{
            code: 'anchor.after-window',
            path: '/objectCues',
            message: `The anchor for "${layerId}" is word ${wordIndex} ("${word.text}"), which starts after this scene's window. The timing was left unchanged.`,
          }],
        };
      }
      if (isNonPenReveal(reveal)) {
        // Decision 0041 option 3A: a reveal that overruns the window is shortened
        // by the paced fit, so the anchor is refused only when no whole-frame
        // reveal can fit between the word and the window end.
        const fit = fitRevealToWindow(reveal.durationTicks, word.startTicks - entry.cueTicks, window);
        if (!fit.ok) {
          return {
            ok: false,
            errors: [revealWindowError(layerId, reveal, wordIndex, word.text, window, fit)],
          };
        }
      }
    }
    anchor = { wordIndex };
  }
  const picked = anchor !== null && options.picked === true;

  const objectCues = entry.objectCues.some((cue) => cue.layerId === layerId)
    ? entry.objectCues.map((cue) => {
      const cloned = cloneObjectCue(cue);
      if (cue.layerId !== layerId) return cloned;
      const { anchorPicked: _before, anchorMoved: _moved, anchorMatchedTicks: _matched, ...unmarked } = cloned;
      return { ...unmarked, anchor, ...(picked ? { anchorPicked: /** @type {const} */ (true) } : {}) };
    })
    : [...entry.objectCues.map((cue) => cloneObjectCue(cue)), {
      layerId,
      cueTicks: deriveObjectCues(entry.scene, entry.timing).find((cue) => cue.layerId === layerId)?.cueTicks ?? 0,
      drawDurationTicks: null,
      reveal: defaultObjectReveal(),
      anchor,
      ...(picked ? { anchorPicked: /** @type {const} */ (true) } : {}),
    }];
  const scenes = project.scenes.map((scene, sceneIndex) => (
    sceneIndex === index ? { ...scene, objectCues } : scene
  ));
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/** Record the start chosen by the completed fit for each picked word. This
 * changes provenance only and leaves the fitted timing untouched.
 * @param {Project} project @param {string} sceneId
 * @returns {{ ok: true, project: Project } | { ok: false, errors: CueError[] }} */
export function recordMatchedObjectAnchors(project, sceneId) {
  const index = project.scenes.findIndex((entry) => entry.scene.id === sceneId);
  if (index < 0) return { ok: false, errors: [{ code: 'scene.unknown', path: '/scenes', message: `This project has no scene "${sceneId}".` }] };
  const entry = project.scenes[index];
  const objectCues = entry.objectCues.map((cue) => {
    if (!cue.anchorPicked || !cue.anchor) return cloneObjectCue(cue);
    const { anchorMoved: _moved, ...rest } = cloneObjectCue(cue);
    return { ...rest, anchorMatchedTicks: objectStartTicks(entry, cue) };
  });
  const scenes = project.scenes.map((scene, i) => i === index ? { ...scene, objectCues } : scene);
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/**
 * Pack a scene's objects into a drawing window.
 * - `paced` (default): tip-speed ceiling on ink, real lifts between contours,
 *   fills only from spare time, one shared wipe interval, a 30–80% pen band,
 *   then hold the finished picture (decisions 0024 C036 and 0031 C043).
 * - `compressed`: decision 0024 §3 pack that fills the whole window.
 * Omitting the window uses the gap from this scene's cue to the next scene's
 * cue, minus this scene's end hold.
 * @param {Project} project
 * @param {string} sceneId
 * @param {number} [windowTicks]
 * @param {{ mode?: FitMode, finishDense?: DenseFinish }} [options] `finishDense` (decision 0067) lets a paced
 *   fit that would refuse a scene as too dense finish it by leaving its shortest contours off the pen
 *   and drawing long contours faster. A scene that fits is fitted as before.
 * @returns {{
 *   ok: true,
 *   project: Project,
 *   windowTicks: number,
 *   mode: FitMode,
 *   drawingTicks?: number,
 *   pauses?: AnchorPause[],
 *   coStarts?: CoStart[],
 *   durationFits?: DurationFit[],
 *   waits?: PenWait[],
 * } | { ok: false, errors: CueError[] }}
 */
export function fitSceneDrawWindow(project, sceneId, windowTicks, options = {}) {
  const mode = options.mode === 'compressed' ? /** @type {const} */ ('compressed') : /** @type {const} */ ('paced');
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

  if (mode === 'paced') {
    return fitSceneDrawWindowPaced(project, index, entry, window, options.finishDense ?? null);
  }
  return fitSceneDrawWindowCompressed(project, index, entry, window);
}

/**
 * @param {Project} project
 * @param {number} index
 * @param {ProjectScene} entry
 * @param {number} window
 * @returns {{ ok: true, project: Project, windowTicks: number, mode: 'compressed' } | { ok: false, errors: CueError[] }}
 */
function fitSceneDrawWindowCompressed(project, index, entry, window) {
  const stats = objectStats(entry.scene);
  const cueOf = new Map(entry.objectCues.map((c) => [c.layerId, c]));
  const objects = [...stats.values()].sort((a, b) => {
    const cueA = cueOf.get(a.layerId)?.cueTicks ?? 0;
    const cueB = cueOf.get(b.layerId)?.cueTicks ?? 0;
    if (cueA !== cueB) return cueA - cueB;
    return a.firstDraw - b.firstDraw;
  });
  const revealByLayer = new Map(entry.objectCues.map((c) => [
    c.layerId,
    c.reveal ?? defaultObjectReveal(),
  ]));
  const drawObjects = objects.filter((o) => !isNonPenReveal(revealByLayer.get(o.layerId)));
  const revealObjects = objects.filter((o) => isNonPenReveal(revealByLayer.get(o.layerId)));
  // Pathless non-pen reveals are not in objectStats; they still spend their duration.
  const pathlessRevealTicks = entry.objectCues.reduce((sum, cue) => {
    if (stats.has(cue.layerId)) return sum;
    const reveal = cue.reveal ?? defaultObjectReveal();
    return isNonPenReveal(reveal) ? sum + reveal.durationTicks : sum;
  }, 0);
  const revealTicks = revealObjects.reduce(
    (sum, o) => sum + (revealByLayer.get(o.layerId)?.durationTicks ?? 0),
    0,
  ) + pathlessRevealTicks;
  const drawMinimum = drawObjects.reduce((sum, object) => sum + minimumObjectTicks(object.strokeCount), 0);
  const minimumTicks = drawMinimum + revealTicks;
  if (window <= 0 || window < minimumTicks) {
    return {
      ok: false,
      errors: [{
        code: 'duration.too-short',
        path: '/scenes',
        message: `A drawing window of ${window} ticks is too short. The shortest window for this scene is ${minimumTicks} ticks so every stroke that draws lasts at least one tick. The timing was left unchanged.`,
        minimumTicks,
      }],
    };
  }

  const drawWindow = window - revealTicks;
  const shared = drawObjects.length === 0
    ? { ok: /** @type {const} */ (true), durations: new Map() }
    : shareDrawWindow(drawObjects, drawWindow);
  if (!shared.ok) {
    return {
      ok: false,
      errors: [{
        code: 'duration.too-short',
        path: '/scenes',
        message: `A drawing window of ${window} ticks is too short. The shortest window for this scene is ${shared.minimumTicks + revealTicks} ticks so every stroke that draws lasts at least one tick. The timing was left unchanged.`,
        minimumTicks: shared.minimumTicks + revealTicks,
      }],
    };
  }

  let cursor = 0;
  /** @type {Map<string, PlacedCue>} */
  const placed = new Map();
  for (const object of objects) {
    const reveal = revealByLayer.get(object.layerId) ?? defaultObjectReveal();
    if (isNonPenReveal(reveal)) {
      placed.set(object.layerId, {
        cueTicks: cursor,
        drawDurationTicks: reveal.durationTicks,
      });
      cursor += reveal.durationTicks;
      continue;
    }
    const duration = /** @type {number} */ (shared.durations.get(object.layerId));
    placed.set(object.layerId, { cueTicks: cursor, drawDurationTicks: duration });
    cursor += duration;
  }
  for (const cue of entry.objectCues) {
    if (placed.has(cue.layerId)) continue;
    const reveal = cue.reveal ?? defaultObjectReveal();
    if (!isNonPenReveal(reveal)) continue;
    placed.set(cue.layerId, {
      cueTicks: cursor,
      drawDurationTicks: reveal.durationTicks,
    });
    cursor += reveal.durationTicks;
  }

  const layerIds = [
    ...objects.map((o) => o.layerId),
    ...entry.objectCues.map((c) => c.layerId).filter((id) => !stats.has(id)),
  ];
  const objectCues = mergePlacedCues(entry.objectCues, layerIds, placed);
  const applied = applyCues(entry.scene, objectCues, entry.holdTicks);
  if (!applied.ok) return applied;
  const scenes = project.scenes.map((s, i) => (i === index
    ? { ...s, objectCues, timing: applied.timing, timeline: applied.timeline }
    : s));
  return {
    ok: true,
    project: freezeProject({ ...project, scenes }),
    windowTicks: window,
    mode: /** @type {const} */ ('compressed'),
  };
}

/**
 * Finish a scene the paced fit would refuse as too dense (decision 0067). Returns null when the scene
 * needs no help: it fits at the base ceiling, has no strokes, or has a reveal other than the pen (the
 * wipes decision 0064 refuses are not made here, and a plan's own reveals are fitted as before).
 * Otherwise contours leave the pen shortest first until the scene fits the pen time it has, never
 * taking a layer's longest contour, and contours over 150 px draw at the faster ceiling. A contour
 * that leaves the pen appears when its layer finishes, at no duration, as fills do (decision 0063).
 * @param {Project} project
 * @param {number} index
 * @param {ProjectScene} entry
 * @param {number} window
 * @param {DenseFinish} finish
 */
function fitDenseFinish(project, index, entry, window, finish) {
  if (hasAnchoredReveal(entry)) return null;
  const slots = orderedPacedSlots(entry);
  if (slots.length === 0 || slots.some((slot) => slot.kind !== 'draw')) return null;
  const strokes = slots.flatMap((slot) => (slot.kind === 'draw' ? slot.strokes : []));
  if (strokes.length === 0) return null;
  const availableTicks = Math.min(
    Math.floor(PACED_DRAWING_SHARE_MAX * window),
    window - finish.leadTicks - finish.tailTicks,
  );
  const base = pacedShareInputsAtCeiling(strokes, entry.scene);
  const needTicks = pacedSequenceMinimums(base).minimumTicks;
  if (needTicks <= availableTicks) return null;

  const fast = base.map(fastenLongContour);
  const longest = new Map();
  base.forEach((input, i) => {
    if (!isContourInput(input)) return;
    const best = longest.get(input.layerId);
    if (best === undefined || input.lengthPx > base[best].lengthPx) longest.set(input.layerId, i);
  });
  const removable = base
    .map((input, i) => i)
    .filter((i) => isContourInput(base[i]) && longest.get(base[i].layerId) !== i)
    .sort((a, b) => base[a].lengthPx - base[b].lengthPx || a - b);
  const off = new Set();
  const kept = () => fast.filter((_, i) => !off.has(i));
  let neededAfterTicks = pacedSequenceMinimums(kept()).minimumTicks;
  for (const i of removable) {
    if (neededAfterTicks <= availableTicks) break;
    off.add(i);
    neededAfterTicks = pacedSequenceMinimums(kept()).minimumTicks;
  }
  if (neededAfterTicks > availableTicks) {
    return {
      ok: /** @type {const} */ (false),
      errors: /** @type {CueError[]} */ ([{
        code: 'duration.too-dense',
        path: '/scenes',
        message: `Too dense to finish even with only each layer's longest contour, drawn at up to ${DENSE_FAST_CEILING_PX_PER_SECOND} px/s (${(availableTicks / TICKS_PER_SECOND).toFixed(2)} s available for the pen, ${(neededAfterTicks / TICKS_PER_SECOND).toFixed(2)} s needed). The timing was left unchanged.`,
        minimumTicks: neededAfterTicks,
        availableTicks,
      }]),
    };
  }

  const droppedIds = new Set([...off].map((i) => strokes[i].pathId));
  const scene = {
    ...entry.scene,
    paths: entry.scene.paths.filter((path) => !droppedIds.has(path.id)),
    drawOrder: entry.scene.drawOrder.filter((id) => !droppedIds.has(id)),
  };
  FAST_CONTOUR_SCENES.add(scene);
  const reduced = { ...entry, scene };
  const reducedProject = {
    ...project,
    scenes: project.scenes.map((s, i) => (i === index ? reduced : s)),
  };
  const inner = fitSceneDrawWindowPaced(reducedProject, index, reduced, window, null, {
    penCapTicks: availableTicks,
    reserveTicks: finish.leadTicks + finish.tailTicks,
  });
  if (!inner.ok) return inner;
  const fitted = inner.project.scenes[index];

  // Put the left-off contours back at the end of their layer's drawing, with no duration.
  /** @type {Map<string, number>} */
  const layerEnd = new Map();
  for (const stroke of fitted.timeline.strokes) {
    layerEnd.set(stroke.layerId, Math.max(layerEnd.get(stroke.layerId) ?? 0, stroke.endTicks));
  }
  const byPath = new Map(fitted.timing.strokes.map((s) => [s.pathId, s]));
  const layerOf = new Map(entry.scene.paths.map((path) => [path.id, path.layerId]));
  const lengthOf = new Map(entry.timeline.strokes.map((s) => [s.pathId, s.lengthPx]));
  const authored = {
    durationTicks: fitted.timing.durationTicks,
    strokes: entry.scene.drawOrder.map((pathId) => {
      const timed = byPath.get(pathId);
      if (timed) return timed;
      const at = layerEnd.get(/** @type {string} */ (layerOf.get(pathId))) ?? 0;
      return { pathId, startTicks: at, endTicks: at, lengthPx: /** @type {number} */ (lengthOf.get(pathId)) };
    }),
  };
  const rebuilt = timelineFromAuthored(entry.scene, authored);
  if (!rebuilt.ok) {
    return {
      ok: /** @type {const} */ (false),
      errors: /** @type {CueError[]} */ (rebuilt.errors.map((e) => ({ code: e.code, path: e.path, message: e.message }))),
    };
  }
  const timeline = withTimelineReveals(rebuilt.timeline, fitted.objectCues);
  const scenes = project.scenes.map((s, i) => (i === index
    ? { ...entry, objectCues: fitted.objectCues, timing: authorTiming(timeline), timeline }
    : s));
  const total = base.reduce((sum, input) => sum + (isContourInput(input) ? input.lengthPx : 0), 0);
  const traced = base.reduce((sum, input, i) => sum + (isContourInput(input) && !off.has(i) ? input.lengthPx : 0), 0);
  /** @type {DenseReport} */
  const dense = {
    availableTicks,
    needTicks,
    neededAfterTicks,
    contoursOffPen: off.size,
    contoursOnPen: base.filter((input, i) => isContourInput(input) && !off.has(i)).length,
    lineShareTraced: total === 0 ? 1 : traced / total,
    ceilingPxPerSecond: DENSE_FAST_CEILING_PX_PER_SECOND,
  };
  return { ...inner, project: freezeProject({ ...project, scenes }), dense };
}

/** Hold left after pen-down plus one shared wipe interval (motion-targets hold gate). */
const PACED_WIPE_HOLD_TICKS = 2 * TICKS_PER_SECOND;
/** Pauses longer than the stall gate are listed, by the object that follows them. */
const STALL_PAUSE_TICKS = Math.round(1.5 * TICKS_PER_SECOND);

/**
 * @param {Project} project
 * @param {number} index
 * @param {ProjectScene} entry
 * @param {number} window
 * @param {DenseFinish | null} [finish]
 * @param {PenCap | null} [cap] set only by `fitDenseFinish`, for the reduced scene
 * @returns {{
 *   ok: true,
 *   project: Project,
 *   windowTicks: number,
 *   mode: 'paced',
 *   drawingTicks: number,
 *   dense?: DenseReport,
 *   coStarts?: CoStart[],
 *   durationFits?: DurationFit[],
 *   waits?: PenWait[],
 * } | { ok: false, errors: CueError[] }}
 */
function fitSceneDrawWindowPaced(project, index, entry, window, finish = null, cap = null) {
  if (finish && !cap && window > 0) {
    const dense = fitDenseFinish(project, index, entry, window, finish);
    if (dense) return dense;
  }
  /** @type {AnchoredRevealPlacement[]} */
  let anchoredPlacements = [];
  /** @type {DurationFit[]} */
  let durationFits = [];
  if (window > 0 && hasAnchoredReveal(entry)) {
    const resolved = resolveAnchoredReveals(project, entry, window);
    if (!resolved.ok) return resolved;
    anchoredPlacements = resolved.placements;
    durationFits = resolved.fits;
  }
  if (hasDrawnAnchor(entry)) {
    return fitAnchoredPaced(project, index, entry, window, anchoredPlacements, durationFits, cap);
  }
  if (window <= 0) {
    return {
      ok: false,
      errors: [{
        code: 'duration.too-short',
        path: '/scenes',
        message: `A drawing window of ${window} ticks is too short for a paced fit. The timing was left unchanged.`,
        minimumTicks: 1,
      }],
    };
  }

  const slots = orderedPacedSlots(entry, anchoredLayerIds(anchoredPlacements));
  const wallSlots = collapseWipeSlots(slots);
  const drawStrokes = slots.flatMap((slot) => (slot.kind === 'draw' ? slot.strokes : []));
  const drawInputs = pacedShareInputs(drawStrokes, entry.scene);
  const drawMins = pacedSequenceMinimums(drawInputs);
  const wipeInterval = wallSlots.reduce((max, slot) => (
    slot.kind === 'wipe-block' ? Math.max(max, slot.durationTicks) : max
  ), 0);
  const otherRevealTicks = wallSlots.reduce((sum, slot) => (
    slot.kind === 'reveal' ? sum + slot.durationTicks : sum
  ), 0);
  const revealArrivalLifts = arrivalLiftsFromWall(wallSlots);
  const penFloor = drawMins.minimumTicks;
  const shareMinimum = penFloor + revealArrivalLifts + otherRevealTicks;
  const budget = cap
    ? pacedCappedBudget(window, shareMinimum, cap.penCapTicks)
    : pacedDrawingBudget(window, shareMinimum);
  if (!budget.ok) {
    return pacedTooDense(
      drawInputs,
      wallSlots,
      budget.maxDrawingTicks,
      shareMinimum,
      'share',
    );
  }

  let penBudget = Math.max(penFloor, budget.drawingTicks - revealArrivalLifts - otherRevealTicks);
  if (wipeInterval > 0) {
    const maxPen = window - PACED_WIPE_HOLD_TICKS - revealArrivalLifts - otherRevealTicks - wipeInterval;
    if (maxPen < penFloor) {
      const available = Math.max(0, window - PACED_WIPE_HOLD_TICKS - wipeInterval);
      return pacedTooDense(
        drawInputs,
        wallSlots,
        available,
        penFloor + revealArrivalLifts + otherRevealTicks,
        'hold',
      );
    }
    if (penBudget > maxPen) penBudget = maxPen;
  }

  const scheduled = drawInputs.length === 0
    ? { ok: /** @type {const} */ (true), spans: /** @type {{ startTicks: number, endTicks: number }[]} */ ([]) }
    : schedulePacedDrawing(drawInputs, penBudget);
  if (!scheduled.ok) {
    return pacedTooDense(
      drawInputs,
      wallSlots,
      Math.floor(PACED_DRAWING_SHARE_MAX * window),
      scheduled.minimumTicks,
      'share',
    );
  }

  /** @type {Map<string, PlacedCue>} */
  const placed = new Map();
  /** @type {Map<string, Map<string, { startTicks: number, endTicks: number }>>} */
  const relative = new Map();
  let wall = 0;
  let drawIndex = 0;
  let prevKind = /** @type {'draw' | 'reveal' | null} */ (null);
  let prevScheduledEnd = 0;
  for (const slot of wallSlots) {
    if (slot.kind === 'wipe-block') {
      for (const wipe of slot.wipes) {
        placed.set(wipe.layerId, {
          cueTicks: wall,
          drawDurationTicks: wipe.durationTicks,
        });
        /** @type {Map<string, { startTicks: number, endTicks: number }>} */
        const spans = new Map();
        for (const stroke of wipe.strokes) {
          spans.set(stroke.pathId, {
            startTicks: wipe.durationTicks,
            endTicks: wipe.durationTicks,
          });
        }
        relative.set(wipe.layerId, spans);
      }
      wall += slot.durationTicks;
      prevKind = 'reveal';
      continue;
    }
    if (slot.kind === 'reveal') {
      placed.set(slot.layerId, {
        cueTicks: wall,
        drawDurationTicks: slot.durationTicks,
      });
      /** @type {Map<string, { startTicks: number, endTicks: number }>} */
      const spans = new Map();
      for (const stroke of slot.strokes) {
        spans.set(stroke.pathId, {
          startTicks: slot.durationTicks,
          endTicks: slot.durationTicks,
        });
      }
      relative.set(slot.layerId, spans);
      wall += slot.durationTicks;
      prevKind = 'reveal';
      continue;
    }
    if (slot.kind !== 'draw' || slot.strokes.length === 0) continue;
    const first = scheduled.spans[drawIndex];
    if (prevKind === 'reveal') {
      wall += PACED_MIN_LIFT_TICKS;
    } else if (prevKind === 'draw') {
      wall += Math.max(0, first.startTicks - prevScheduledEnd);
    }
    const base = first.startTicks;
    /** @type {Map<string, { startTicks: number, endTicks: number }>} */
    const spans = new Map();
    let lastEnd = first.endTicks;
    for (const stroke of slot.strokes) {
      const span = scheduled.spans[drawIndex];
      drawIndex += 1;
      spans.set(stroke.pathId, {
        startTicks: span.startTicks - base,
        endTicks: span.endTicks - base,
      });
      lastEnd = span.endTicks;
    }
    const duration = Math.max(0, lastEnd - base);
    placed.set(slot.layerId, { cueTicks: wall, drawDurationTicks: duration });
    relative.set(slot.layerId, spans);
    wall += duration;
    prevScheduledEnd = lastEnd;
    prevKind = 'draw';
  }

  placeAnchoredReveals(anchoredPlacements, placed, relative);
  const layerIds = [...placed.keys()];
  const objectCues = mergePlacedCues(entry.objectCues, layerIds, placed);

  const applied = applyCuesWithRelativeSpans(entry.scene, objectCues, entry.holdTicks, relative);
  if (!applied.ok) return applied;

  const targetDuration = window + entry.holdTicks;
  const padded = padTimelineDuration(applied.timing, applied.timeline, targetDuration);
  const scenes = project.scenes.map((s, i) => (i === index
    ? {
      ...s,
      objectCues,
      timing: padded.timing,
      timeline: withTimelineReveals(padded.timeline, objectCues),
    }
    : s));
  const result = {
    ok: /** @type {const} */ (true),
    project: freezeProject({ ...project, scenes }),
    windowTicks: window,
    mode: /** @type {const} */ ('paced'),
    drawingTicks: penBudget + revealArrivalLifts + otherRevealTicks,
    // Need and available at the share ceiling, for density-wipe proposals (decision 0058).
    minimumTicks: shareMinimum,
    availableTicks: Math.floor(PACED_DRAWING_SHARE_MAX * window),
  };
  if (anchoredPlacements.length === 0) return result;
  return {
    ...result,
    coStarts: coStartsFor(project, entry, new Map(), anchoredPlacements, placed),
    durationFits,
    // Anchored reveals never take a turn at the pen, so nothing here can wait.
    waits: [],
  };
}

/**
 * @param {ReadonlyArray<import('./draw-duration.js').StrokeShareInput>} drawInputs
 * @param {ReadonlyArray<PacedWallSlot>} wallSlots
 * @param {number} availableTicks
 * @param {number} minimumTicks
 * @param {'share' | 'hold'} reason
 * @returns {{ ok: false, errors: CueError[] }}
 */
function pacedTooDense(drawInputs, wallSlots, availableTicks, minimumTicks, reason) {
  const needs = pacedObjectNeeds(drawInputs).filter((need) => need.minimumTicks > 0);
  for (const slot of wallSlots) {
    if (slot.kind !== 'reveal') continue;
    needs.push({
      layerId: slot.layerId,
      lengthPx: 0,
      minimumTicks: slot.durationTicks,
      minimumSeconds: slot.durationTicks / TICKS_PER_SECOND,
    });
  }
  const availableSeconds = availableTicks / TICKS_PER_SECOND;
  const detail = needs
    .map((need) => (need.lengthPx > 0
      ? `${need.layerId}: ${need.lengthPx.toFixed(1)} px needs ${need.minimumSeconds.toFixed(2)} s`
      : `${need.layerId}: reveal needs ${need.minimumSeconds.toFixed(2)} s`))
    .join('; ');
  const lead = reason === 'hold'
    ? `Too dense to leave 2 s of hold after the pen and one wipe interval (${availableSeconds.toFixed(2)} s available for the pen)`
    : `Too dense to fit at the pace ceiling within ${Math.round(PACED_DRAWING_SHARE_MAX * 100)}% of the window (${availableSeconds.toFixed(2)} s available for drawing)`;
  return {
    ok: false,
    errors: [{
      code: 'duration.too-dense',
      path: '/scenes',
      message: detail
        ? `${lead}. ${detail}. The timing was left unchanged.`
        : `${lead}. The timing was left unchanged.`,
      minimumTicks,
      availableTicks,
    }],
  };
}

/**
 * @typedef {import('../scene/timeline.js').Stroke} SceneStroke
 * @typedef {{
 *   kind: 'reveal',
 *   layerId: string,
 *   durationTicks: number,
 *   revealMode: 'wipe' | 'fade' | 'pop',
 *   strokes: SceneStroke[],
 * }} PacedRevealSlot
 * @typedef {{
 *   kind: 'draw',
 *   layerId: string,
 *   strokes: SceneStroke[],
 * }} PacedDrawSlot
 * @typedef {PacedRevealSlot | PacedDrawSlot} PacedSlot
 * @typedef {{
 *   kind: 'wipe-block',
 *   durationTicks: number,
 *   wipes: PacedRevealSlot[],
 * }} PacedWipeBlock
 * @typedef {PacedWipeBlock | PacedRevealSlot | PacedDrawSlot} PacedWallSlot
 */

/**
 * @param {ProjectScene} entry
 * @param {ReadonlySet<string> | null} [skipLayerIds]
 * @returns {PacedSlot[]}
 */
function orderedPacedSlots(entry, skipLayerIds = null) {
  const ordered = orderedSceneStrokes(entry);
  /** @type {Map<string, import('../scene/timeline.js').Stroke[]>} */
  const grouped = new Map();
  for (const stroke of ordered) {
    const list = grouped.get(stroke.layerId);
    if (list) list.push(stroke);
    else grouped.set(stroke.layerId, [stroke]);
  }
  const cueOf = new Map(entry.objectCues.map((c) => [c.layerId, c]));
  /** @type {ReturnType<typeof orderedPacedSlots>} */
  const slots = [];
  /** @type {Set<string>} */
  const seen = new Set();
  for (const layerId of grouped.keys()) {
    if (skipLayerIds && skipLayerIds.has(layerId)) continue;
    seen.add(layerId);
    const cue = cueOf.get(layerId);
    const reveal = cue?.reveal ?? defaultObjectReveal();
    const strokes = grouped.get(layerId) ?? [];
    if (isNonPenReveal(reveal)) {
      slots.push({
        kind: 'reveal',
        layerId,
        durationTicks: reveal.durationTicks,
        revealMode: /** @type {'wipe' | 'fade' | 'pop'} */ (reveal.mode),
        strokes,
      });
    } else {
      slots.push({ kind: 'draw', layerId, strokes });
    }
  }
  // Pathless non-pen reveals (C089): the plan skipped path tracing, but the
  // wipe/fade/pop still takes its interval in the paced fit.
  for (const cue of entry.objectCues) {
    if (seen.has(cue.layerId)) continue;
    if (skipLayerIds && skipLayerIds.has(cue.layerId)) continue;
    const reveal = cue.reveal ?? defaultObjectReveal();
    if (!isNonPenReveal(reveal)) continue;
    slots.push({
      kind: 'reveal',
      layerId: cue.layerId,
      durationTicks: reveal.durationTicks,
      revealMode: /** @type {'wipe' | 'fade' | 'pop'} */ (reveal.mode),
      strokes: [],
    });
  }
  return slots;
}

/**
 * Wipes in one paced fit share a single interval of the longest wipe.
 * Fade and pop stay where they are and keep their own durations.
 * @param {ReadonlyArray<PacedSlot>} slots
 * @returns {PacedWallSlot[]}
 */
function collapseWipeSlots(slots) {
  /** @type {PacedWallSlot[]} */
  const wall = [];
  /** @type {PacedWipeBlock | null} */
  let wipeBlock = null;
  for (const slot of slots) {
    if (slot.kind === 'reveal' && slot.revealMode === 'wipe') {
      if (!wipeBlock) {
        wipeBlock = { kind: 'wipe-block', durationTicks: slot.durationTicks, wipes: [slot] };
        wall.push(wipeBlock);
      } else {
        if (slot.durationTicks > wipeBlock.durationTicks) {
          wipeBlock.durationTicks = slot.durationTicks;
        }
        wipeBlock.wipes.push(slot);
      }
      continue;
    }
    wall.push(slot);
  }
  return wall;
}

/**
 * One arrival lift each time the pen returns after a wipe block or a fade/pop.
 * @param {ReadonlyArray<PacedWallSlot>} slots
 */
function arrivalLiftsFromWall(slots) {
  let lifts = 0;
  let prevReveal = false;
  for (const slot of slots) {
    if (slot.kind === 'wipe-block' || slot.kind === 'reveal') {
      prevReveal = true;
      continue;
    }
    if (prevReveal && slot.strokes.length > 0) lifts += PACED_MIN_LIFT_TICKS;
    prevReveal = false;
  }
  return lifts;
}

/**
 * @param {number} ticks
 */
function secondsText(ticks) {
  return (ticks / TICKS_PER_SECOND).toFixed(2);
}

/**
 * Shorten a reveal that would run past its scene window, by the least that a
 * whole-frame duration allows (decision 0041 option 3A). A reveal that already
 * ends inside the window, or exactly on its boundary, is returned unchanged.
 * The reveal constraint is the stored rule that a duration is a positive
 * multiple of one frame, so a word that leaves less than one frame before the
 * window end cannot take the reveal at any duration.
 * @param {number} durationTicks The reveal's stored duration.
 * @param {number} startTicks Scene-relative start: the anchored word.
 * @param {number} window Scene drawing window in ticks.
 * @returns {{ ok: true, durationTicks: number, overrunTicks: number }
 *   | { ok: false, availableTicks: number, overrunTicks: number }}
 */
function fitRevealToWindow(durationTicks, startTicks, window) {
  const overrunTicks = startTicks + durationTicks - window;
  if (overrunTicks <= 0) return { ok: true, durationTicks, overrunTicks: 0 };
  const availableTicks = window - startTicks;
  const fitted = Math.floor(availableTicks / TICKS_PER_FRAME) * TICKS_PER_FRAME;
  if (fitted < TICKS_PER_FRAME) return { ok: false, availableTicks, overrunTicks };
  return { ok: true, durationTicks: fitted, overrunTicks };
}

/**
 * The refusal for an anchored reveal that no whole-frame duration can fit.
 * Names the limiting constraint: the one-frame minimum.
 * @param {string} layerId
 * @param {{ mode: string, durationTicks: number }} reveal
 * @param {number} wordIndex
 * @param {string} wordText
 * @param {number} window
 * @param {{ availableTicks: number, overrunTicks: number }} fit
 * @returns {CueError}
 */
function revealWindowError(layerId, reveal, wordIndex, wordText, window, fit) {
  const runsTo = window - fit.availableTicks + reveal.durationTicks;
  return {
    code: 'anchor.past-window',
    path: '/objectCues',
    missingTicks: Math.max(0, TICKS_PER_FRAME - fit.availableTicks),
    message: `The ${reveal.mode} on "${layerId}" is anchored to word ${wordIndex} ("${wordText}") and runs to ${secondsText(runsTo)} s, past this scene's ${secondsText(window)} s window. It cannot be shortened to fit: a reveal lasts at least one frame (${secondsText(TICKS_PER_FRAME)} s) and the word leaves ${secondsText(Math.max(0, fit.availableTicks))} s before the window ends. The timing was left unchanged.`,
  };
}

/**
 * @param {ProjectScene} entry
 */
function hasDrawnAnchor(entry) {
  return entry.objectCues.some((cue) => (
    cue.anchor != null && !isNonPenReveal(cue.reveal ?? defaultObjectReveal())
  ));
}

/**
 * @param {ProjectScene} entry
 */
function hasAnchoredReveal(entry) {
  return entry.objectCues.some((cue) => (
    cue.anchor != null && isNonPenReveal(cue.reveal ?? defaultObjectReveal())
  ));
}

/**
 * An anchored wipe, fade, or pop, placed on its word and kept out of the pen sequence.
 * `durationTicks` is the duration it plays for: the stored duration, or the
 * shortened one when the stored duration would run past the scene window.
 * @typedef {{
 *   layerId: string,
 *   mode: 'wipe' | 'fade' | 'pop',
 *   wordIndex: number,
 *   startTicks: number,
 *   durationTicks: number,
 *   strokes: SceneStroke[],
 * }} AnchoredRevealPlacement
 * A reveal whose stored duration was shortened to end inside the scene window.
 * All ticks are scene-relative or durations; nothing here moves an anchor.
 * @typedef {{
 *   layerId: string,
 *   mode: 'wipe' | 'fade' | 'pop',
 *   wordIndex: number,
 *   startTicks: number,
 *   windowTicks: number,
 *   overrunTicks: number,
 *   fromDurationTicks: number,
 *   toDurationTicks: number,
 * }} DurationFit
 */

/**
 * @param {ReadonlyArray<AnchoredRevealPlacement>} placements
 * @returns {ReadonlySet<string> | null}
 */
function anchoredLayerIds(placements) {
  if (placements.length === 0) return null;
  return new Set(placements.map((placement) => placement.layerId));
}

/**
 * Anchored reveals start at their word and last their own duration. A reveal
 * that would run past the window is shortened by the least a whole frame
 * allows (decision 0041 option 3A). It is refused when its span starts before
 * the scene cue, or when not even one frame fits between the word and the
 * window end. No anchor, scene cue, or window boundary moves.
 * @param {Project} project
 * @param {ProjectScene} entry
 * @param {number} window
 * @returns {{
 *   ok: true,
 *   placements: AnchoredRevealPlacement[],
 *   fits: DurationFit[],
 * } | { ok: false, errors: CueError[] }}
 */
function resolveAnchoredReveals(project, entry, window) {
  const cues = entry.objectCues.filter((cue) => (
    cue.anchor != null && isNonPenReveal(cue.reveal ?? defaultObjectReveal())
  ));
  if (cues.length === 0) return { ok: true, placements: [], fits: [] };
  const words = project.narration?.words ?? null;
  if (!words || words.length === 0) {
    return {
      ok: false,
      errors: [{
        code: 'anchor.no-words',
        path: '/narration/words',
        message: 'This project has no narration words. The timing was left unchanged.',
      }],
    };
  }
  /** @type {Map<string, SceneStroke[]>} */
  const strokesByLayer = new Map();
  for (const stroke of orderedSceneStrokes(entry)) {
    const list = strokesByLayer.get(stroke.layerId);
    if (list) list.push(stroke);
    else strokesByLayer.set(stroke.layerId, [stroke]);
  }
  /** @type {AnchoredRevealPlacement[]} */
  const placements = [];
  /** @type {DurationFit[]} */
  const fits = [];
  /** @type {CueError[]} */
  const errors = [];
  for (const cue of cues) {
    const wordIndex = /** @type {number} */ (cue.anchor?.wordIndex);
    const word = words[wordIndex];
    const reveal = cue.reveal ?? defaultObjectReveal();
    if (!word) {
      errors.push({
        code: 'anchor.unknown-word',
        path: '/objectCues',
        message: `The anchor on "${cue.layerId}" points at word ${wordIndex}, which this narration does not have. The timing was left unchanged.`,
      });
      continue;
    }
    const relative = wordOffset(entry, word);
    if (relative < 0) {
      errors.push({
        code: 'anchor.before-cue',
        path: '/objectCues',
        message: `The anchor for "${cue.layerId}" is word ${wordIndex} ("${word.text}"), which starts before this scene's cue. The timing was left unchanged.`,
      });
      continue;
    }
    if (relative > window) {
      errors.push({
        code: 'anchor.after-window',
        path: '/objectCues',
        message: `The anchor for "${cue.layerId}" is word ${wordIndex} ("${word.text}"), which starts after this scene's window. The timing was left unchanged.`,
      });
      continue;
    }
    const fit = fitRevealToWindow(reveal.durationTicks, relative, window);
    if (!fit.ok) {
      errors.push(revealWindowError(cue.layerId, reveal, wordIndex, word.text, window, fit));
      continue;
    }
    const mode = /** @type {'wipe' | 'fade' | 'pop'} */ (reveal.mode);
    if (fit.overrunTicks > 0) {
      fits.push({
        layerId: cue.layerId,
        mode,
        wordIndex,
        startTicks: relative,
        windowTicks: window,
        overrunTicks: fit.overrunTicks,
        fromDurationTicks: reveal.durationTicks,
        toDurationTicks: fit.durationTicks,
      });
    }
    placements.push({
      layerId: cue.layerId,
      mode,
      wordIndex,
      startTicks: relative,
      durationTicks: fit.durationTicks,
      strokes: strokesByLayer.get(cue.layerId) ?? [],
    });
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, placements, fits };
}

/**
 * @param {ReadonlyArray<AnchoredRevealPlacement>} placements
 * @param {Map<string, PlacedCue>} placed
 * @param {Map<string, Map<string, { startTicks: number, endTicks: number }>>} relative
 */
function placeAnchoredReveals(placements, placed, relative) {
  for (const placement of placements) {
    placed.set(placement.layerId, {
      cueTicks: placement.startTicks,
      drawDurationTicks: placement.durationTicks,
      revealDurationTicks: placement.durationTicks,
    });
    /** @type {Map<string, { startTicks: number, endTicks: number }>} */
    const spans = new Map();
    for (const stroke of placement.strokes) {
      spans.set(stroke.pathId, {
        startTicks: placement.durationTicks,
        endTicks: placement.durationTicks,
      });
    }
    relative.set(placement.layerId, spans);
  }
}

/**
 * @param {import('./draw-duration.js').StrokeShareInput} input
 */
function isContourInput(input) {
  return input.zeroTime !== true && input.pass !== 'fill';
}

/**
 * Paced fit with at least one drawn object tied to a narration word.
 * Objects stay in cue order. An anchored object's first stroke starts at its
 * word, unless the single pen is still drawing earlier objects then: it starts
 * when the pen is free instead (decision 0042). A run that ends before the next
 * word slows the way the 30% band does, and any gap that remains is a pause.
 * No anchors never reach this function, so an unanchored scene keeps today's
 * ticks.
 * @param {Project} project
 * @param {number} index
 * @param {ProjectScene} entry
 * @param {number} window
 * @param {ReadonlyArray<AnchoredRevealPlacement>} [anchoredPlacements]
 * @param {ReadonlyArray<DurationFit>} [durationFits]
 * @param {PenCap | null} [cap]
 * @returns {{
 *   ok: true,
 *   project: Project,
 *   windowTicks: number,
 *   mode: 'paced',
 *   drawingTicks: number,
 *   pauses: AnchorPause[],
 *   coStarts: CoStart[],
 *   durationFits: DurationFit[],
 *   waits: PenWait[],
 * } | { ok: false, errors: CueError[] }}
 */
function fitAnchoredPaced(project, index, entry, window, anchoredPlacements = [], durationFits = [], cap = null) {
  if (window <= 0) {
    return {
      ok: false,
      errors: [{
        code: 'duration.too-short',
        path: '/scenes',
        message: `A drawing window of ${window} ticks is too short for a paced fit. The timing was left unchanged.`,
        minimumTicks: 1,
      }],
    };
  }

  const resolved = resolveDrawnAnchors(project, entry, window);
  if (!resolved.ok) return resolved;

  const slots = orderedPacedSlots(entry, anchoredLayerIds(anchoredPlacements));
  const wallSlots = collapseWipeSlots(slots);
  const runs = splitAnchorRuns(wallSlots, resolved.anchors);
  const layouts = runs.map((run) => runLayout(run.slots, entry.scene));

  const drawStrokes = slots.flatMap((slot) => (slot.kind === 'draw' ? slot.strokes : []));
  const drawInputs = pacedShareInputs(drawStrokes, entry.scene);
  const drawMins = pacedSequenceMinimums(drawInputs);
  const wipeInterval = wallSlots.reduce((max, slot) => (
    slot.kind === 'wipe-block' ? Math.max(max, slot.durationTicks) : max
  ), 0);
  const otherRevealTicks = wallSlots.reduce((sum, slot) => (
    slot.kind === 'reveal' ? sum + slot.durationTicks : sum
  ), 0);
  const revealArrivalLifts = arrivalLiftsFromWall(wallSlots);
  const penFloor = drawMins.minimumTicks;
  const shareMinimum = penFloor + revealArrivalLifts + otherRevealTicks;
  const budget = cap
    ? pacedCappedBudget(window, shareMinimum, cap.penCapTicks)
    : pacedDrawingBudget(window, shareMinimum);
  if (!budget.ok) {
    return pacedTooDense(drawInputs, wallSlots, budget.maxDrawingTicks, shareMinimum, 'share');
  }

  let penBudget = Math.max(penFloor, budget.drawingTicks - revealArrivalLifts - otherRevealTicks);
  if (wipeInterval > 0) {
    const maxPen = window - PACED_WIPE_HOLD_TICKS - revealArrivalLifts - otherRevealTicks - wipeInterval;
    if (maxPen < penFloor) {
      const available = Math.max(0, window - PACED_WIPE_HOLD_TICKS - wipeInterval);
      return pacedTooDense(
        drawInputs,
        wallSlots,
        available,
        penFloor + revealArrivalLifts + otherRevealTicks,
        'hold',
      );
    }
    if (penBudget > maxPen) penBudget = maxPen;
  }

  const holdReserve = (wipeInterval > 0 ? PACED_WIPE_HOLD_TICKS : 0) + (cap ? cap.reserveTicks : 0);
  const deadline = window - holdReserve;
  const words = project.narration?.words ?? [];
  const timed = placeRunStarts(runs, layouts, deadline, holdReserve, resolved.anchors, words);
  if (!timed.ok) return timed;
  const { starts } = timed;

  // The pen minimum holds the lift between two runs; no run's own minimum does.
  // A budget that is only that minimum has no spare time, so the lifts must not
  // be counted as spare time and handed to fill sweeps (decision 0043). Fills then
  // take no ticks, as in the unanchored fit. Above the minimum nothing changes.
  let extras = penBudget > penFloor
    ? penBudget - layouts.reduce((sum, layout) => sum + layout.drawMin, 0)
    : 0;
  if (extras < 0) extras = 0;
  /** @type {number[]} */
  const drawDurations = layouts.map((layout) => layout.drawMin);
  /** @type {number[]} */
  const pauseTicks = new Array(runs.length).fill(0);
  for (let i = 0; i < runs.length; i += 1) {
    const layout = layouts[i];
    const fixed = layout.revealTime + layout.arrival;
    if (i < runs.length - 1) {
      // Slowing a run only fills the time before the next word. A next run that
      // already waits for the pen gets none: slower drawing here would push it
      // later still, and a wait is never made longer to fill the 30% band.
      const nextWaits = starts[i + 1] > runs[i + 1].start;
      const room = nextWaits
        ? 0
        : Math.max(0, runs[i + 1].start - starts[i] - fixed - layout.drawMin
          - pickupLiftTicks(layout, layouts[i + 1]));
      const give = Math.min(room, extras);
      drawDurations[i] = layout.drawMin + give;
      extras -= give;
      pauseTicks[i] = starts[i + 1] - starts[i] - (drawDurations[i] + fixed);
    } else {
      const room = Math.max(0, deadline - starts[i] - fixed - layout.drawMin);
      const give = Math.min(room, extras);
      drawDurations[i] = layout.drawMin + give;
      extras -= give;
    }
  }

  /** @type {Map<string, PlacedCue>} */
  const placed = new Map();
  /** @type {Map<string, Map<string, { startTicks: number, endTicks: number }>>} */
  const relative = new Map();
  for (let i = 0; i < runs.length; i += 1) {
    const scheduled = layouts[i].inputs.length === 0
      ? { ok: /** @type {const} */ (true), spans: /** @type {{ startTicks: number, endTicks: number }[]} */ ([]) }
      : schedulePacedDrawing(layouts[i].inputs, drawDurations[i]);
    if (!scheduled.ok) {
      return pacedTooDense(
        drawInputs,
        wallSlots,
        Math.floor(PACED_DRAWING_SHARE_MAX * window),
        scheduled.minimumTicks,
        'share',
      );
    }
    placeRun(runs[i].slots, scheduled.spans, starts[i], placed, relative);
  }

  /** @type {AnchorPause[]} */
  const pauses = [];
  if (runs.length > 0 && runs[0].anchorLayerId && runs[0].start > STALL_PAUSE_TICKS) {
    pauses.push(pauseFor(runs[0].anchorLayerId, runs[0].start));
  }
  for (let i = 0; i < runs.length - 1; i += 1) {
    const layerId = runs[i + 1].anchorLayerId;
    if (layerId && pauseTicks[i] > STALL_PAUSE_TICKS) {
      pauses.push(pauseFor(layerId, pauseTicks[i]));
    }
  }

  placeAnchoredReveals(anchoredPlacements, placed, relative);
  const layerIds = [...placed.keys()];
  const objectCues = mergePlacedCues(entry.objectCues, layerIds, placed);
  const applied = applyCuesWithRelativeSpans(entry.scene, objectCues, entry.holdTicks, relative);
  if (!applied.ok) return applied;

  const targetDuration = window + entry.holdTicks;
  const padded = padTimelineDuration(applied.timing, applied.timeline, targetDuration);
  const drawingTicks = drawDurations.reduce((sum, ticks) => sum + ticks, 0)
    + layouts.reduce((sum, layout) => sum + layout.arrival, 0)
    + otherRevealTicks;
  const scenes = project.scenes.map((scene, sceneIndex) => (sceneIndex === index
    ? {
      ...scene,
      objectCues,
      timing: padded.timing,
      timeline: withTimelineReveals(padded.timeline, objectCues),
    }
    : scene));
  return {
    ok: true,
    project: freezeProject({ ...project, scenes }),
    windowTicks: window,
    mode: /** @type {const} */ ('paced'),
    drawingTicks,
    minimumTicks: shareMinimum,
    availableTicks: Math.floor(PACED_DRAWING_SHARE_MAX * window),
    pauses,
    coStarts: coStartsFor(project, entry, resolved.anchors, anchoredPlacements, placed),
    durationFits: [...durationFits],
    waits: penWaitsFor(runs, resolved.anchors, words, placed),
  };
}

/**
 * Every anchored drawn object whose first stroke starts after its word, in the
 * order the pen draws them: a wait behind an earlier word, and the delay of a
 * later object on the same word. Each lists the object the pen was on just
 * before it. Ticks are scene-relative. An object that starts on its word is not
 * listed.
 * @param {ReadonlyArray<AnchorRun>} runs
 * @param {Map<string, { wordIndex: number, startTicks: number }>} anchors
 * @param {ReadonlyArray<{ text: string }>} words
 * @param {Map<string, PlacedCue>} placed
 * @returns {PenWait[]}
 */
function penWaitsFor(runs, anchors, words, placed) {
  const sequence = runs.flatMap((run) => run.slots);
  /** @type {PenWait[]} */
  const waits = [];
  sequence.forEach((slot, position) => {
    if (slot.kind !== 'draw') return;
    const anchor = anchors.get(slot.layerId);
    const place = placed.get(slot.layerId);
    if (!anchor || !place || place.cueTicks <= anchor.startTicks) return;
    const waitTicks = place.cueTicks - anchor.startTicks;
    waits.push({
      layerId: slot.layerId,
      wordIndex: anchor.wordIndex,
      word: words[anchor.wordIndex]?.text ?? '',
      wordStartTicks: anchor.startTicks,
      startTicks: place.cueTicks,
      waitTicks,
      waitSeconds: waitTicks / TICKS_PER_SECOND,
      waitFrames: waitTicks / TICKS_PER_FRAME,
      heldBy: position > 0 ? slotName(sequence[position - 1]) : '',
    });
  });
  return waits;
}

/**
 * The object or objects a slot stands for, in the words an error or a report uses.
 * @param {PacedWallSlot} slot
 */
function slotName(slot) {
  if (slot.kind === 'wipe-block') return slot.wipes.map((wipe) => wipe.layerId).join(', ');
  return slot.layerId;
}

/**
 * Objects tied to the same word frame, in the order the fit sequences them
 * (path order). A group lists every anchored object on that word, drawn or
 * revealed, with the scene-relative tick it first appears and how far that is
 * after the word. A drawn object that follows another on the same word starts
 * when the pen reaches it, so its delay is the earlier objects' drawing time.
 * Nothing here moves an anchor; the delay is what a word-start score reads.
 * @param {Project} project
 * @param {ProjectScene} entry
 * @param {Map<string, { wordIndex: number, startTicks: number }>} drawnAnchors
 * @param {ReadonlyArray<AnchoredRevealPlacement>} revealPlacements
 * @param {Map<string, PlacedCue>} placed
 * @returns {CoStart[]}
 */
function coStartsFor(project, entry, drawnAnchors, revealPlacements, placed) {
  const words = project.narration?.words ?? [];
  /** @type {Map<string, number>} */
  const rank = new Map();
  orderedSceneStrokes(entry).forEach((stroke, position) => {
    if (!rank.has(stroke.layerId)) rank.set(stroke.layerId, position);
  });
  /** @type {Map<number, Array<{ layerId: string, mode: CoStartObject['mode'], wordIndex: number, startTicks: number }>>} */
  const byWord = new Map();
  /**
   * @param {number} wordStart
   * @param {{ layerId: string, mode: CoStartObject['mode'], wordIndex: number, startTicks: number }} member
   */
  const add = (wordStart, member) => {
    const list = byWord.get(wordStart);
    if (list) list.push(member);
    else byWord.set(wordStart, [member]);
  };
  for (const [layerId, anchor] of drawnAnchors) {
    const place = placed.get(layerId);
    if (!place) continue;
    add(anchor.startTicks, { layerId, mode: 'draw', wordIndex: anchor.wordIndex, startTicks: place.cueTicks });
  }
  for (const placement of revealPlacements) {
    add(placement.startTicks, {
      layerId: placement.layerId,
      mode: placement.mode,
      wordIndex: placement.wordIndex,
      startTicks: placement.startTicks,
    });
  }
  /** @type {CoStart[]} */
  const groups = [];
  for (const [wordStart, members] of byWord) {
    if (members.length < 2) continue;
    members.sort((a, b) => (rank.get(a.layerId) ?? 0) - (rank.get(b.layerId) ?? 0)
      || a.layerId.localeCompare(b.layerId));
    const wordIndex = Math.min(...members.map((member) => member.wordIndex));
    groups.push({
      wordIndex,
      word: words[wordIndex]?.text ?? '',
      startTicks: wordStart,
      objects: members.map((member) => ({
        layerId: member.layerId,
        mode: member.mode,
        startTicks: member.startTicks,
        delayTicks: member.startTicks - wordStart,
      })),
    });
  }
  return groups.sort((a, b) => a.startTicks - b.startTicks || a.wordIndex - b.wordIndex);
}

/**
 * @param {string} layerId
 * @param {number} ticks
 * @returns {AnchorPause}
 */
function pauseFor(layerId, ticks) {
  return {
    layerId,
    pauseTicks: ticks,
    pauseSeconds: ticks / TICKS_PER_SECOND,
  };
}

/**
 * @param {Project} project
 * @param {ProjectScene} entry
 * @param {number} window
 * @returns {{
 *   ok: true,
 *   anchors: Map<string, { wordIndex: number, startTicks: number }>,
 * } | { ok: false, errors: CueError[] }}
 */
function resolveDrawnAnchors(project, entry, window) {
  const words = project.narration?.words ?? null;
  if (!words || words.length === 0) {
    return {
      ok: false,
      errors: [{
        code: 'anchor.no-words',
        path: '/narration/words',
        message: 'This project has no narration words. The timing was left unchanged.',
      }],
    };
  }
  /** @type {Map<string, { wordIndex: number, startTicks: number }>} */
  const anchors = new Map();
  /** @type {CueError[]} */
  const errors = [];
  for (const cue of entry.objectCues) {
    if (!cue.anchor || isNonPenReveal(cue.reveal ?? defaultObjectReveal())) continue;
    const word = words[cue.anchor.wordIndex];
    if (!word) {
      errors.push({
        code: 'anchor.unknown-word',
        path: '/objectCues',
        message: `The anchor on "${cue.layerId}" points at word ${cue.anchor.wordIndex}, which this narration does not have. The timing was left unchanged.`,
      });
      continue;
    }
    const relative = wordOffset(entry, word);
    if (relative < 0) {
      errors.push({
        code: 'anchor.before-cue',
        path: '/objectCues',
        message: `The anchor for "${cue.layerId}" is word ${cue.anchor.wordIndex} ("${word.text}"), which starts before this scene's cue. The timing was left unchanged.`,
      });
      continue;
    }
    if (relative > window) {
      errors.push({
        code: 'anchor.after-window',
        path: '/objectCues',
        message: `The anchor for "${cue.layerId}" is word ${cue.anchor.wordIndex} ("${word.text}"), which starts after this scene's window. The timing was left unchanged.`,
      });
      continue;
    }
    anchors.set(cue.layerId, { wordIndex: cue.anchor.wordIndex, startTicks: relative });
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, anchors };
}

/**
 * A run starts on a word and holds the objects the pen draws from there, in
 * path order. `anchorLayerId` is the first object tied to that word; every
 * drawn object tied to the same word frame is in `anchoredLayerIds`.
 * @typedef {{
 *   start: number,
 *   anchorLayerId: string | null,
 *   anchoredLayerIds: string[],
 *   slots: PacedWallSlot[],
 * }} AnchorRun
 */

/**
 * Split the wall sequence into runs at each anchored drawn object. Drawn
 * objects tied to the same word frame share one run and its start (decision
 * 0041 option 2A): the pen draws them back to back in path order, so the first
 * starts on the word and none has to finish before another's anchor. An
 * unanchored run at the scene start is not merged into an anchor that follows
 * it, so objects that precede an anchor still have to finish before it.
 * @param {ReadonlyArray<PacedWallSlot>} wallSlots
 * @param {Map<string, { startTicks: number }>} anchors
 * @returns {AnchorRun[]}
 */
function splitAnchorRuns(wallSlots, anchors) {
  /** @type {AnchorRun[]} */
  const runs = [];
  /** @type {AnchorRun | null} */
  let current = null;
  for (const slot of wallSlots) {
    const layerId = slot.kind === 'draw' ? slot.layerId : null;
    const anchor = layerId ? anchors.get(layerId) : undefined;
    if (anchor && slot.kind === 'draw') {
      if (current && current.anchorLayerId !== null && current.start === anchor.startTicks) {
        current.anchoredLayerIds.push(/** @type {string} */ (layerId));
        current.slots.push(slot);
        continue;
      }
      if (current && current.slots.length > 0) runs.push(current);
      current = {
        start: anchor.startTicks,
        anchorLayerId: layerId,
        anchoredLayerIds: [/** @type {string} */ (layerId)],
        slots: [slot],
      };
      continue;
    }
    if (!current) current = { start: 0, anchorLayerId: null, anchoredLayerIds: [], slots: [] };
    current.slots.push(slot);
  }
  if (current && current.slots.length > 0) runs.push(current);
  return runs;
}

/**
 * @param {ReadonlyArray<PacedWallSlot>} slots
 * @param {Scene} scene
 */
function runLayout(slots, scene) {
  const drawStrokes = slots.flatMap((slot) => (slot.kind === 'draw' ? slot.strokes : []));
  const inputs = drawStrokes.length === 0 ? [] : pacedShareInputs(drawStrokes, scene);
  const drawMin = inputs.length === 0 ? 0 : pacedSequenceMinimums(inputs).minimumTicks;
  let revealTime = 0;
  for (const slot of slots) {
    if (slot.kind === 'wipe-block' || slot.kind === 'reveal') revealTime += slot.durationTicks;
  }
  const arrival = arrivalLiftsFromWall(slots);
  return { inputs, drawMin, revealTime, arrival, ...runObjectNeeds(slots, scene) };
}

/**
 * Per-object pace-ceiling cost inside one run, including the lift that
 * precedes a drawn object. The sum is what the run needs from its start to its
 * last stroke. `entryStart` is where the pen first touches down in the run, and
 * `exitKind` and `exitEnd` say how the run leaves the pen: after a stroke that
 * ends at `exitEnd`, or after a reveal that takes a turn, which has no position.
 * @param {ReadonlyArray<PacedWallSlot>} slots
 * @param {Scene} scene
 * @returns {{
 *   needs: { layerId: string, minimumTicks: number }[],
 *   entryStart: readonly [number, number] | undefined,
 *   exitKind: 'draw' | 'reveal' | null,
 *   exitEnd: readonly [number, number] | undefined,
 * }}
 */
function runObjectNeeds(slots, scene) {
  /** @type {{ layerId: string, minimumTicks: number }[]} */
  const needs = [];
  let prevKind = /** @type {'draw' | 'reveal' | null} */ (null);
  /** @type {readonly [number, number] | undefined} */
  let prevEnd;
  /** @type {readonly [number, number] | undefined} */
  let entryStart;
  let exitKind = /** @type {'draw' | 'reveal' | null} */ (null);
  /** @type {readonly [number, number] | undefined} */
  let exitEnd;
  for (const slot of slots) {
    if (slot.kind === 'wipe-block') {
      needs.push({
        layerId: slot.wipes.map((wipe) => wipe.layerId).join(', '),
        minimumTicks: slot.durationTicks,
      });
      prevKind = 'reveal';
      prevEnd = undefined;
      exitKind = 'reveal';
      exitEnd = undefined;
      continue;
    }
    if (slot.kind === 'reveal') {
      needs.push({ layerId: slot.layerId, minimumTicks: slot.durationTicks });
      prevKind = 'reveal';
      prevEnd = undefined;
      exitKind = 'reveal';
      exitEnd = undefined;
      continue;
    }
    if (slot.kind !== 'draw' || slot.strokes.length === 0) continue;
    const inputs = pacedShareInputs(slot.strokes, scene);
    let ticks = pacedSequenceMinimums(inputs).minimumTicks;
    const first = inputs.find((input) => isContourInput(input));
    const last = [...inputs].reverse().find((input) => isContourInput(input));
    if (prevKind === 'reveal' && first) ticks += PACED_MIN_LIFT_TICKS;
    else if (prevKind === 'draw' && prevEnd && first) ticks += pacedLiftTicks(prevEnd, first.start);
    needs.push({ layerId: slot.layerId, minimumTicks: ticks });
    prevKind = 'draw';
    prevEnd = last?.end;
    if (!entryStart && first) entryStart = first.start;
    // An object with no contour never moves the pen: it stays where it was.
    if (last) {
      exitKind = 'draw';
      exitEnd = last.end;
    }
  }
  return { needs, entryStart, exitKind, exitEnd };
}

/**
 * The lift between the end of one run and the first stroke of the next, under
 * the same floors the paced fit uses inside a run: the real travel after a
 * stroke, and `PACED_MIN_LIFT_TICKS` after a reveal that takes a turn. A run
 * with no contour needs none.
 * @param {ReturnType<typeof runLayout>} from
 * @param {ReturnType<typeof runLayout>} to
 */
function pickupLiftTicks(from, to) {
  if (!to.entryStart) return 0;
  if (from.exitKind === 'reveal') return PACED_MIN_LIFT_TICKS;
  if (from.exitKind === 'draw' && from.exitEnd) return pacedLiftTicks(from.exitEnd, to.entryStart);
  return 0;
}

/**
 * Decide when each run starts (decision 0042). A run starts on its word. When
 * the single pen is still drawing the earlier runs at that word, the run starts
 * when the pen is free instead: the end of the earlier run's last stroke plus
 * the lift to this run's first stroke. It never starts before its word, cue
 * order never changes, and a later run is pushed later by every wait before it.
 * The pen is busy only while it draws, so a word that arrives after the last
 * stroke ends starts its run on the word, exactly as before.
 *
 * Nothing speeds up to catch up: a run needs the same time at the pace ceiling
 * wherever it starts. The fit is refused, and nothing moves, when the words are
 * out of order, or when the starts this leaves cannot finish by `deadline`: the
 * end of the scene window, or the 2 s hold when a wipe interval is in play.
 *
 * @param {ReadonlyArray<AnchorRun>} runs
 * @param {ReadonlyArray<ReturnType<typeof runLayout>>} layouts
 * @param {number} deadline
 * @param {number} holdReserve
 * @param {Map<string, { wordIndex: number, startTicks: number }>} anchors
 * @param {ReadonlyArray<{ text: string }>} words
 * @returns {{ ok: true, starts: number[] } | { ok: false, errors: CueError[] }}
 */
function placeRunStarts(runs, layouts, deadline, holdReserve, anchors, words) {
  for (let i = 0; i + 1 < runs.length; i += 1) {
    const nextLayer = runs[i + 1].anchorLayerId;
    const first = layouts[i].needs[0];
    if (nextLayer && first && runs[i + 1].start < runs[i].start) {
      return {
        ok: false,
        errors: [{
          code: 'anchor.order',
          path: '/objectCues',
          message: `Anchoring "${nextLayer}" would start it before "${first.layerId}". The timing was left unchanged.`,
        }],
      };
    }
  }

  /** @type {number[]} */
  const starts = [];
  let penFreeAt = 0;
  for (let i = 0; i < runs.length; i += 1) {
    const start = i > 0
      ? Math.max(runs[i].start, penFreeAt + pickupLiftTicks(layouts[i - 1], layouts[i]))
      : runs[i].start;
    starts.push(start);
    penFreeAt = start + layouts[i].needs.reduce((sum, need) => sum + need.minimumTicks, 0);
  }

  for (let i = 0; i < runs.length; i += 1) {
    let cursor = starts[i];
    for (const need of layouts[i].needs) {
      if (cursor + need.minimumTicks > deadline) {
        if (starts[i] === runs[i].start) {
          return { ok: false, errors: [outOfWindowError(layouts[i], starts[i], deadline)] };
        }
        const leader = /** @type {string} */ (runs[i].anchorLayerId);
        const anchor = /** @type {{ wordIndex: number, startTicks: number }} */ (anchors.get(leader));
        return {
          ok: false,
          errors: [waitTooLateError({
            leader,
            holder: slotName(runs[i - 1].slots[runs[i - 1].slots.length - 1]),
            offender: need.layerId,
            wordIndex: anchor.wordIndex,
            wordText: words[anchor.wordIndex]?.text ?? '',
            wordStart: anchor.startTicks,
            start: starts[i],
            cursor,
            needTicks: need.minimumTicks,
            deadline,
            holdReserve,
          })],
        };
      }
      cursor += need.minimumTicks;
    }
  }
  return { ok: true, starts };
}

/**
 * An object that cannot finish by the end of the window even when it starts on
 * its word, so no wait is involved.
 * @param {ReturnType<typeof runLayout>} layout
 * @param {number} start
 * @param {number} deadline
 * @returns {CueError}
 */
function outOfWindowError(layout, start, deadline) {
  /** @type {{ layerId: string, minimumTicks: number, availableTicks: number }[]} */
  const late = [];
  let cursor = start;
  for (const need of layout.needs) {
    const availableTicks = deadline - cursor;
    if (need.minimumTicks > availableTicks) {
      late.push({
        layerId: need.layerId,
        minimumTicks: need.minimumTicks,
        availableTicks: Math.max(0, availableTicks),
      });
    }
    cursor += need.minimumTicks;
  }
  const detail = late
    .map((need) => `${need.layerId} needs ${secondsText(need.minimumTicks)} s and ${secondsText(need.availableTicks)} s is available (${need.minimumTicks} ticks required, ${need.availableTicks} ticks available)`)
    .join('; ');
  return {
    code: 'anchor.too-short',
    path: '/objectCues',
    message: `Can't finish by the end of this scene window. ${detail}. The timing was left unchanged.`,
    minimumTicks: late[0]?.minimumTicks ?? 0,
    availableTicks: late[0]?.availableTicks ?? 0,
    layerId: late[0]?.layerId,
  };
}

/**
 * A wait that leaves no room to finish: the object named, how late it would
 * start, and the limit it hits.
 * @param {{
 *   leader: string,
 *   holder: string,
 *   offender: string,
 *   wordIndex: number,
 *   wordText: string,
 *   wordStart: number,
 *   start: number,
 *   cursor: number,
 *   needTicks: number,
 *   deadline: number,
 *   holdReserve: number,
 * }} info
 * @returns {CueError}
 */
function waitTooLateError(info) {
  const wait = info.start - info.wordStart;
  const endTicks = info.cursor + info.needTicks;
  const limit = info.holdReserve > 0
    ? `past ${secondsText(info.deadline)} s, where the 2 s hold on the finished picture has to begin`
    : `past the end of the scene window at ${secondsText(info.deadline)} s`;
  const lead = `"${info.leader}" is tied to word ${info.wordIndex} ("${info.wordText}", ${secondsText(info.wordStart)} s), but the pen is held by "${info.holder}" until ${secondsText(info.start)} s, so it would start ${secondsText(wait)} s late.`;
  const tail = info.offender === info.leader
    ? `It needs ${secondsText(info.needTicks)} s, so it would end at ${secondsText(endTicks)} s, ${limit}.`
    : `"${info.offender}" would then start at ${secondsText(info.cursor)} s and need ${secondsText(info.needTicks)} s, ending at ${secondsText(endTicks)} s, ${limit}.`;
  return {
    code: 'anchor.wait-too-late',
    path: '/objectCues',
    missingTicks: Math.max(0, endTicks - info.deadline),
    availableTicks: Math.max(0, info.deadline - info.cursor),
    layerId: info.offender,
    message: `${lead} ${tail} The timing was left unchanged.`,
    minimumTicks: info.needTicks,
  };
}

/**
 * Place one run's slots on the scene timeline, starting at `start`.
 * Draw spans come from a paced schedule of this run only.
 * @param {ReadonlyArray<PacedWallSlot>} slots
 * @param {ReadonlyArray<{ startTicks: number, endTicks: number }>} spans
 * @param {number} start
 * @param {Map<string, PlacedCue>} placed
 * @param {Map<string, Map<string, { startTicks: number, endTicks: number }>>} relative
 */
function placeRun(slots, spans, start, placed, relative) {
  let wall = start;
  let drawIndex = 0;
  let prevKind = /** @type {'draw' | 'reveal' | null} */ (null);
  let prevScheduledEnd = 0;
  for (const slot of slots) {
    if (slot.kind === 'wipe-block') {
      for (const wipe of slot.wipes) {
        placed.set(wipe.layerId, { cueTicks: wall, drawDurationTicks: wipe.durationTicks });
        /** @type {Map<string, { startTicks: number, endTicks: number }>} */
        const wipeSpans = new Map();
        for (const stroke of wipe.strokes) {
          wipeSpans.set(stroke.pathId, {
            startTicks: wipe.durationTicks,
            endTicks: wipe.durationTicks,
          });
        }
        relative.set(wipe.layerId, wipeSpans);
      }
      wall += slot.durationTicks;
      prevKind = 'reveal';
      continue;
    }
    if (slot.kind === 'reveal') {
      placed.set(slot.layerId, { cueTicks: wall, drawDurationTicks: slot.durationTicks });
      /** @type {Map<string, { startTicks: number, endTicks: number }>} */
      const revealSpans = new Map();
      for (const stroke of slot.strokes) {
        revealSpans.set(stroke.pathId, {
          startTicks: slot.durationTicks,
          endTicks: slot.durationTicks,
        });
      }
      relative.set(slot.layerId, revealSpans);
      wall += slot.durationTicks;
      prevKind = 'reveal';
      continue;
    }
    if (slot.kind !== 'draw' || slot.strokes.length === 0) continue;
    const first = spans[drawIndex];
    if (!first) continue;
    if (prevKind === 'reveal') wall += PACED_MIN_LIFT_TICKS;
    else if (prevKind === 'draw') wall += Math.max(0, first.startTicks - prevScheduledEnd);
    const base = first.startTicks;
    /** @type {Map<string, { startTicks: number, endTicks: number }>} */
    const objectSpans = new Map();
    let lastEnd = first.endTicks;
    for (const stroke of slot.strokes) {
      const span = spans[drawIndex];
      drawIndex += 1;
      if (!span) continue;
      objectSpans.set(stroke.pathId, {
        startTicks: span.startTicks - base,
        endTicks: span.endTicks - base,
      });
      lastEnd = span.endTicks;
    }
    placed.set(slot.layerId, { cueTicks: wall, drawDurationTicks: Math.max(0, lastEnd - base) });
    relative.set(slot.layerId, objectSpans);
    wall += Math.max(0, lastEnd - base);
    prevScheduledEnd = lastEnd;
    prevKind = 'draw';
  }
}

/**
 * @param {ReadonlyArray<ObjectCue>} existing
 * @param {ReadonlyArray<string>} layerIds
 * @param {Map<string, PlacedCue>} placed
 */
function mergePlacedCues(existing, layerIds, placed) {
  const seen = new Set(existing.map((c) => c.layerId));
  const objectCues = existing.map((cue) => {
    const cloned = cloneObjectCue(cue);
    const place = placed.get(cue.layerId);
    if (!place) return cloned;
    return {
      ...cloned,
      cueTicks: place.cueTicks,
      drawDurationTicks: place.drawDurationTicks,
      // A shortened anchored reveal is stored shortened, so preview, export,
      // and a reopened project all play the duration the fit settled on.
      reveal: place.revealDurationTicks === undefined
        ? cloned.reveal
        : { ...cloned.reveal, durationTicks: place.revealDurationTicks },
    };
  });
  for (const layerId of layerIds) {
    if (seen.has(layerId)) continue;
    const place = /** @type {{ cueTicks: number, drawDurationTicks: number }} */ (placed.get(layerId));
    objectCues.push({
      layerId,
      cueTicks: place.cueTicks,
      drawDurationTicks: place.drawDurationTicks,
      reveal: defaultObjectReveal(),
      anchor: null,
    });
  }
  return objectCues;
}

/**
 * Apply object cues using precomputed relative spans (paced fit), skipping the
 * compressed per-object scheduler.
 * @param {Scene} scene
 * @param {ReadonlyArray<ObjectCue>} objectCues
 * @param {number} holdTicks
 * @param {Map<string, Map<string, { startTicks: number, endTicks: number }>>} relative
 */
function applyCuesWithRelativeSpans(scene, objectCues, holdTicks, relative) {
  if (!Number.isInteger(holdTicks) || holdTicks < 0 || holdTicks % TICKS_PER_FRAME !== 0) {
    return {
      ok: /** @type {const} */ (false),
      errors: /** @type {CueError[]} */ ([{
        code: 'cue.invalid',
        path: '/holdTicks',
        message: 'holdTicks must be a non-negative multiple of one frame (20 ticks).',
      }]),
    };
  }
  const base = resolveTimeline(scene);
  /** @type {Map<string, number>} */
  const cueByLayer = new Map();
  for (const cue of objectCues) {
    cueByLayer.set(cue.layerId, cue.cueTicks);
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
      ok: /** @type {const} */ (false),
      errors: /** @type {CueError[]} */ ([{
        code: 'cue.invalid',
        path: '/objectCues',
        message: 'An object cue placed a stroke before tick 0.',
      }]),
    };
  }
  const lastEnd = shifted.length === 0 ? 0 : Math.max(...shifted.map((s) => s.endTicks));
  const drawnTicks = Math.ceil(lastEnd / TICKS_PER_FRAME) * TICKS_PER_FRAME;
  const durationTicks = drawnTicks + holdTicks;
  /** @type {Timeline} */
  const timeline = withTimelineReveals({
    ...base,
    durationTicks,
    durationFrames: durationTicks / TICKS_PER_FRAME,
    strokes: shifted,
  }, objectCues.map((cue) => cloneObjectCue(cue)));
  return { ok: /** @type {const} */ (true), timing: authorTiming(timeline), timeline };
}

/**
 * Extend a scene's timeline so the finished picture holds through `targetDurationTicks`.
 * @param {AuthoredTiming} timing
 * @param {Timeline} timeline
 * @param {number} targetDurationTicks
 */
function padTimelineDuration(timing, timeline, targetDurationTicks) {
  if (!Number.isInteger(targetDurationTicks) || targetDurationTicks <= timeline.durationTicks) {
    return { timing, timeline };
  }
  if (targetDurationTicks % TICKS_PER_FRAME !== 0) {
    return { timing, timeline };
  }
  const nextTimeline = {
    ...timeline,
    durationTicks: targetDurationTicks,
    durationFrames: targetDurationTicks / TICKS_PER_FRAME,
    reveals: timeline.reveals,
  };
  return { timing: authorTiming(nextTimeline), timeline: nextTimeline };
}

/**
 * Strokes in the scene's cue / draw order (objects by current cues, then draw index).
 * @param {ProjectScene} entry
 */
function orderedSceneStrokes(entry) {
  const base = resolveTimeline(entry.scene);
  const cueOf = new Map(entry.objectCues.map((c) => [c.layerId, c.cueTicks]));
  /** @type {Map<string, number>} */
  const firstDraw = new Map();
  base.strokes.forEach((stroke, index) => {
    if (!firstDraw.has(stroke.layerId)) firstDraw.set(stroke.layerId, index);
  });
  const layerOrder = [...new Set(base.strokes.map((s) => s.layerId))].sort((a, b) => {
    const cueA = cueOf.get(a) ?? 0;
    const cueB = cueOf.get(b) ?? 0;
    if (cueA !== cueB) return cueA - cueB;
    return (firstDraw.get(a) ?? 0) - (firstDraw.get(b) ?? 0);
  });
  /** @type {typeof base.strokes[number][]} */
  const ordered = [];
  for (const layerId of layerOrder) {
    for (const stroke of base.strokes) {
      if (stroke.layerId === layerId) ordered.push(stroke);
    }
  }
  return ordered;
}

/**
 * @param {ReadonlyArray<import('../scene/timeline.js').Stroke>} strokes
 * @param {Scene} scene
 */
function pacedShareInputs(strokes, scene) {
  const inputs = pacedShareInputsAtCeiling(strokes, scene);
  if (!FAST_CONTOUR_SCENES.has(scene)) return inputs;
  return inputs.map(fastenLongContour);
}

/**
 * A dense scene's long contours draw at the faster ceiling (decision 0067). The paced
 * math reads a stroke's length at one ceiling, so a long contour is given the length
 * it would have at the base ceiling if it ran at the faster one. Only the reduced
 * scene `fitDenseFinish` builds is listed here; no other scene reads its strokes this way.
 * @type {WeakSet<Scene>}
 */
const FAST_CONTOUR_SCENES = new WeakSet();

/**
 * @template {{ lengthPx: number, pass: string, zeroTime?: boolean }} T
 * @param {T} input
 * @returns {T}
 */
function fastenLongContour(input) {
  if (input.zeroTime === true || input.pass === 'fill' || !(input.lengthPx > DENSE_LONG_CONTOUR_PX)) return input;
  return { ...input, lengthPx: (input.lengthPx * PACE_CEILING_PX_PER_SECOND) / DENSE_FAST_CEILING_PX_PER_SECOND };
}

/**
 * @param {ReadonlyArray<import('../scene/timeline.js').Stroke>} strokes
 * @param {Scene} scene
 */
function pacedShareInputsAtCeiling(strokes, scene) {
  const rasters = tryLoadLayerRasters(scene);
  /** @type {Map<string, import('../scene/timeline.js').Stroke[]>} */
  const grouped = new Map();
  for (const stroke of strokes) {
    const list = grouped.get(stroke.layerId);
    if (list) list.push(stroke);
    else grouped.set(stroke.layerId, [stroke]);
  }
  const canvas = { width: scene.canvas.width, height: scene.canvas.height };
  /** @type {Map<string, Set<string>>} */
  const zeroByLayer = new Map();
  for (const [layerId, group] of grouped) {
    const inputs = strokeShareInputs(group, canvas, rasters?.get(layerId) ?? null, rasters);
    zeroByLayer.set(
      layerId,
      new Set(group.filter((_, i) => inputs[i].zeroTime).map((s) => s.pathId)),
    );
  }
  return strokes.map((stroke) => {
    const zero = zeroByLayer.get(stroke.layerId)?.has(stroke.pathId) === true;
    const start = stroke.points[0];
    const end = stroke.points[stroke.points.length - 1];
    return {
      lengthPx: stroke.lengthPx,
      pass: stroke.pass,
      zeroTime: zero,
      layerId: stroke.layerId,
      start: /** @type {readonly [number, number]} */ ([start[0], start[1]]),
      end: /** @type {readonly [number, number]} */ ([end[0], end[1]]),
    };
  });
}

/**
 * @param {Scene} scene
 */
function objectStats(scene) {
  const timeline = resolveTimeline(scene);
  const rasters = tryLoadLayerRasters(scene);
  /** @type {Map<string, import('../scene/timeline.js').Stroke[]>} */
  const grouped = new Map();
  timeline.strokes.forEach((stroke) => {
    const list = grouped.get(stroke.layerId);
    if (list) list.push(stroke);
    else grouped.set(stroke.layerId, [stroke]);
  });

  /** @type {Map<string, { layerId: string, lengthPx: number, strokeCount: number, firstDraw: number }>} */
  const stats = new Map();
  timeline.strokes.forEach((stroke, index) => {
    const current = stats.get(stroke.layerId);
    if (!current) {
      const group = grouped.get(stroke.layerId) ?? [];
      const inputs = strokeShareInputs(group, timeline.canvas, rasters?.get(stroke.layerId) ?? null, rasters);
      stats.set(stroke.layerId, {
        layerId: stroke.layerId,
        lengthPx: group.reduce((sum, s) => sum + s.lengthPx, 0),
        strokeCount: minimumObjectTicks(inputs),
        firstDraw: index,
      });
    }
  });
  return stats;
}

/**
 * @param {ReadonlyArray<import('../scene/timeline.js').Stroke>} strokes
 * @param {{ width: number, height: number }} canvas
 * @param {import('../scene/layer-rasters.js').LayerRaster | null} raster
 * @param {ReadonlyMap<string, import('../scene/layer-rasters.js').LayerRaster> | null} [allRasters]
 */
function strokeShareInputs(strokes, canvas, raster, allRasters = null) {
  const nearWhite = nearWhiteFillPathIds(strokes, canvas, raster);
  const redundant = redundantPathIds(strokes, canvas, raster, allRasters);
  return strokes.map((stroke) => ({
    lengthPx: stroke.lengthPx,
    pass: stroke.pass,
    zeroTime: nearWhite.has(stroke.pathId) || redundant.has(stroke.pathId),
  }));
}

/**
 * @param {Scene} scene
 * @returns {ReadonlyMap<string, import('../scene/layer-rasters.js').LayerRaster> | null}
 */
function tryLoadLayerRasters(scene) {
  try {
    return loadLayerRasters(scene);
  } catch {
    return null;
  }
}

/**
 * Move a fitted scene later by `delayTicks` and keep its duration.
 * The scene-change wipe uses this so the pen stays off while the next
 * picture wipes in (decision 0064). Cues, strokes and reveals move together.
 * @param {Project} project
 * @param {string} sceneId
 * @param {number} delayTicks
 * @param {number} durationTicks
 * @returns {{ ok: true, project: Project } | { ok: false, errors: CueError[] }}
 */
export function delayScenePlayback(project, sceneId, delayTicks, durationTicks) {
  if (!isFrameAligned(delayTicks) || !isFrameAligned(durationTicks) || durationTicks <= 0) {
    return {
      ok: false,
      errors: [{
        code: 'cue.invalid',
        path: '/scenes',
        message: 'Scene playback delay and duration must land on a whole frame, and the duration must be at least one frame.',
      }],
    };
  }
  const index = project.scenes.findIndex((entry) => entry.scene.id === sceneId);
  if (index < 0) {
    return {
      ok: false,
      errors: [{ code: 'scene.missing', path: '/scenes', message: `This project has no scene "${sceneId}".` }],
    };
  }
  const entry = project.scenes[index];
  const objectCues = entry.objectCues.map((cue) => cloneObjectCue({
    ...cue,
    cueTicks: cue.cueTicks + delayTicks,
    visibleFromTicks: Number.isInteger(cue.visibleFromTicks)
      ? /** @type {number} */ (cue.visibleFromTicks) + delayTicks
      : null,
  }));
  const strokes = entry.timeline.strokes.map((stroke) => ({
    ...stroke,
    startTicks: stroke.startTicks + delayTicks,
    endTicks: stroke.endTicks + delayTicks,
  }));
  if (strokes.some((stroke) => stroke.endTicks > durationTicks)) {
    return {
      ok: false,
      errors: [{
        code: 'hold.too-short',
        path: '/scenes',
        message: 'Delaying the pen until the scene wipe has finished runs past the scene.',
      }],
    };
  }
  const timeline = withTimelineReveals({
    ...entry.timeline,
    strokes,
    durationTicks,
    durationFrames: durationTicks / TICKS_PER_FRAME,
  }, objectCues);
  const scenes = project.scenes.map((scene, i) => (i === index
    ? { ...scene, objectCues, timing: authorTiming(timeline), timeline }
    : scene));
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
