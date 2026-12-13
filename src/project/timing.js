// @ts-check
// Authored timing for a saved project scene (decision record 0008).
//
// The engine still derives a first timing from paths (decision 0005). Saving a
// project records that timing as authored data so a reopen keeps the same
// start and end ticks even if derivation constants later change. Playback of a
// reopened scene uses the authored ticks with geometry from the stroke plan.

import {
  FPS, PASS_PAINT_RANK, TICKS_PER_FRAME, TICKS_PER_SECOND, transformStrokePoints,
} from '../scene/timeline.js';

/**
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {import('../scene/timeline.js').Timeline} Timeline
 * @typedef {import('./project-schema.js').AuthoredTiming} AuthoredTiming
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 */

/**
 * Capture the timeline a scene currently resolves to as authored project timing.
 * @param {Timeline} timeline
 * @returns {AuthoredTiming}
 */
export function authorTiming(timeline) {
  return {
    strokes: timeline.strokes.map((s) => ({
      pathId: s.pathId,
      startTicks: s.startTicks,
      endTicks: s.endTicks,
      lengthPx: s.lengthPx,
    })),
    durationTicks: timeline.durationTicks,
  };
}

/**
 * Build a timeline from a scene's stroke plan and the project's authored ticks.
 * @param {Scene} scene
 * @param {AuthoredTiming} authored
 * @returns {{ ok: true, timeline: Timeline } | { ok: false, errors: ProjectError[] }}
 */
export function timelineFromAuthored(scene, authored) {
  /** @type {ProjectError[]} */
  const errors = [];
  const byPath = new Map(scene.paths.map((p) => [p.id, p]));
  const byAuthored = new Map(authored.strokes.map((s) => [s.pathId, s]));
  const stackIndex = new Map(scene.layers.map((l) => [l.id, l.stackIndex]));
  const layersById = new Map(scene.layers.map((l) => [l.id, l]));

  for (const id of scene.drawOrder) {
    if (!byAuthored.has(id)) {
      errors.push({
        code: 'timing.incomplete',
        path: '/timing/strokes',
        message: `Authored timing is missing path "${id}".`,
      });
    }
  }
  for (const id of byAuthored.keys()) {
    if (!byPath.has(id)) {
      errors.push({
        code: 'timing.unknown-path',
        path: '/timing/strokes',
        message: `Authored timing names path "${id}", which is not in the scene.`,
      });
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  /** @type {import('../scene/timeline.js').Stroke[]} */
  const strokes = [];
  for (const id of scene.drawOrder) {
    const path = /** @type {import('../scene/import-prepared-scene.js').ScenePath} */ (byPath.get(id));
    const timing = /** @type {import('./project-schema.js').AuthoredStrokeTiming} */ (byAuthored.get(id));
    // Saved paths are in the layer's own pixels; the pen goes where the art is shown.
    const points = transformStrokePoints(path.points, layersById.get(path.layerId));
    /** @type {number[]} */
    const cumulativePx = [0];
    for (let i = 1; i < points.length; i += 1) {
      const dx = points[i][0] - points[i - 1][0];
      const dy = points[i][1] - points[i - 1][1];
      cumulativePx.push(cumulativePx[i - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    const lengthPx = cumulativePx[cumulativePx.length - 1];
    strokes.push({
      pathId: path.id,
      layerId: path.layerId,
      pass: path.pass,
      color: path.color,
      drawIndex: path.drawIndex,
      stackIndex: /** @type {number} */ (stackIndex.get(path.layerId)),
      startTicks: timing.startTicks,
      endTicks: timing.endTicks,
      lengthPx,
      points,
      cumulativePx,
    });
  }

  const paintOrder = strokes
    .map((_, i) => i)
    .sort((a, b) => strokes[a].stackIndex - strokes[b].stackIndex
      || PASS_PAINT_RANK[strokes[a].pass] - PASS_PAINT_RANK[strokes[b].pass]
      || strokes[a].drawIndex - strokes[b].drawIndex);

  const durationTicks = authored.durationTicks;
  const lastEnd = strokes.length === 0 ? 0 : Math.max(...strokes.map((s) => s.endTicks));
  // A paced fit may end the last stroke between frames and still hold the
  // finished picture to a frame-aligned window (decision 0024). The scene
  // duration itself must land on a whole frame so preview and export keep an
  // integer frame count. The gap after a mid-frame stroke need not.
  if (durationTicks < lastEnd) {
    return {
      ok: false,
      errors: [{
        code: 'timing.invalid',
        path: '/timing/durationTicks',
        message: `durationTicks ${durationTicks} ends before the last stroke (${lastEnd}).`,
      }],
    };
  }
  if (durationTicks % TICKS_PER_FRAME !== 0) {
    return {
      ok: false,
      errors: [{
        code: 'timing.invalid',
        path: '/timing/durationTicks',
        message: `Scene duration (${durationTicks} ticks) must land on a whole frame.`,
      }],
    };
  }

  return {
    ok: true,
    timeline: deepFreeze({
      sceneId: scene.id,
      canvas: { width: scene.canvas.width, height: scene.canvas.height },
      fps: FPS,
      ticksPerSecond: TICKS_PER_SECOND,
      ticksPerFrame: TICKS_PER_FRAME,
      durationTicks,
      durationFrames: durationTicks / TICKS_PER_FRAME,
      strokes,
      paintOrder,
    }),
  };
}

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepFreeze(value) {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}
