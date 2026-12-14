// @ts-check
// Timing for a prepared scene (decision record 0005).
//
// The handoff supplies paths and their draw order but no timing, so preview and
// export derive it here, from one place. Time is integer ticks (600 per second);
// the pilot timebase is 30 fps, so one frame is exactly 20 ticks. Nothing in this
// module reads a clock or a random source, and nothing mutates the scene.

import {
  isIdentityTransform,
  normalizeLayerTransform,
  transformPointsAboutBounds,
} from './layer-transform.js';

export const TICKS_PER_SECOND = 600;
export const FPS = 30;
export const TICKS_PER_FRAME = TICKS_PER_SECOND / FPS;

/** Constant pen speed along a path, in canvas pixels per second. */
export const PEN_SPEED_PX_PER_SECOND = 150;
/** Pause between one stroke ending and the next beginning (the pen is lifted). */
export const PEN_LIFT_FRAMES = 6;
export const PEN_LIFT_TICKS = PEN_LIFT_FRAMES * TICKS_PER_FRAME;

/**
 * Paced fit (decision 0024 C036 addendum): tip speed ceiling from the C034
 * pen-speed gate (p50 ≤ 5,700 px/s in docs/pilot/motion-targets.md).
 */
export const PACE_CEILING_PX_PER_SECOND = 5700;
/** Drawing must fill at least this share of the narration window. */
export const PACED_DRAWING_SHARE_MIN = 0.30;
/** Drawing must finish by this share; denser art is refused. Decision 0051. */
export const PACED_DRAWING_SHARE_MAX = 0.80;
/** Strokes that start within this distance continue without a lift. */
export const PACED_CHAIN_DISTANCE_PX = 8;
/**
 * Hops at most this far lift for their travel time at the pace ceiling, with a
 * 1-frame floor (C048). Longer moves keep the 2-frame floor the jump gate uses.
 */
export const PACED_SHORT_HOP_PX = 150;
export const PACED_SHORT_HOP_MIN_LIFT_FRAMES = 1;
export const PACED_SHORT_HOP_MIN_LIFT_TICKS = PACED_SHORT_HOP_MIN_LIFT_FRAMES * TICKS_PER_FRAME;
/** Minimum lift when the next stroke starts farther than PACED_SHORT_HOP_PX. */
export const PACED_MIN_LIFT_FRAMES = 2;
export const PACED_MIN_LIFT_TICKS = PACED_MIN_LIFT_FRAMES * TICKS_PER_FRAME;

/** Compositing order inside a layer: fills, then shading, then ink (PRD 10.5). */
export const PASS_PAINT_RANK = Object.freeze({ fill: 0, shading: 1, ink: 2 });

/**
 * @typedef {import('./import-prepared-scene.js').Scene} Scene
 * @typedef {{
 *   pathId: string, layerId: string, pass: 'ink'|'fill'|'shading', color: string,
 *   drawIndex: number, stackIndex: number,
 *   startTicks: number, endTicks: number, lengthPx: number,
 *   points: ReadonlyArray<readonly [number, number]>,
 *   cumulativePx: ReadonlyArray<number>,
 * }} Stroke
 * @typedef {import('../project/reveal.js').TimelineReveal} TimelineReveal
 * @typedef {{
 *   sceneId: string, canvas: { width: number, height: number },
 *   fps: number, ticksPerSecond: number, ticksPerFrame: number,
 *   durationTicks: number, durationFrames: number,
 *   strokes: ReadonlyArray<Stroke>,
 *   paintOrder: ReadonlyArray<number>,
 *   reveals?: ReadonlyArray<TimelineReveal>,
 *   speechWaits?: ReadonlyArray<{ startTicks: number, endTicks: number }>,
 *   appears?: ReadonlyArray<{ layerId: string, ticks: number }>,
 *   composeHidden?: ReadonlyArray<string>,
 * }} Timeline
 */

/** @param {number} frame */
export const frameToTicks = (frame) => frame * TICKS_PER_FRAME;
/** @param {number} ticks */
export const ticksToFrame = (ticks) => Math.floor(ticks / TICKS_PER_FRAME);

/**
 * Resolve absolute start and end ticks for every stroke of a scene.
 *
 * Strokes run in the scene's draw order, one at a time, each at the pen speed
 * and rounded to a whole number of frames (at least one). The pen lifts for
 * PEN_LIFT_FRAMES between strokes. The first stroke starts at tick 0 and the
 * scene ends when the last stroke does. Stacking order is not consulted here:
 * `paintOrder` lists stroke indexes in the order they are painted, which follows
 * layer stacking, never draw order (AN-05).
 * @param {Scene} scene
 * @returns {Timeline}
 */
export function resolveTimeline(scene) {
  const stackIndex = new Map(scene.layers.map((l) => [l.id, l.stackIndex]));
  /** @type {Map<string, import('./import-prepared-scene.js').SceneLayer>} */
  const layersById = new Map(scene.layers.map((l) => [l.id, l]));
  const byId = new Map(scene.paths.map((p) => [p.id, p]));

  /** @type {Stroke[]} */
  const strokes = [];
  let cursor = 0;
  for (const id of scene.drawOrder) {
    const path = /** @type {import('./import-prepared-scene.js').ScenePath} */ (byId.get(id));
    const layer = layersById.get(path.layerId);
    const points = transformStrokePoints(path.points, layer);
    /** @type {number[]} */
    const cumulativePx = [0];
    for (let i = 1; i < points.length; i += 1) {
      const dx = points[i][0] - points[i - 1][0];
      const dy = points[i][1] - points[i - 1][1];
      cumulativePx.push(cumulativePx[i - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    const lengthPx = cumulativePx[cumulativePx.length - 1];
    const frames = Math.max(1, Math.round((lengthPx * FPS) / PEN_SPEED_PX_PER_SECOND));
    const startTicks = strokes.length === 0 ? 0 : cursor + PEN_LIFT_TICKS;
    const endTicks = startTicks + frames * TICKS_PER_FRAME;
    strokes.push({
      pathId: path.id,
      layerId: path.layerId,
      pass: path.pass,
      color: path.color,
      drawIndex: path.drawIndex,
      stackIndex: /** @type {number} */ (stackIndex.get(path.layerId)),
      startTicks,
      endTicks,
      lengthPx,
      points,
      cumulativePx,
    });
    cursor = endTicks;
  }

  const paintOrder = strokes
    .map((_, i) => i)
    .sort((a, b) => strokes[a].stackIndex - strokes[b].stackIndex
      || PASS_PAINT_RANK[strokes[a].pass] - PASS_PAINT_RANK[strokes[b].pass]
      || strokes[a].drawIndex - strokes[b].drawIndex);

  const durationTicks = strokes.length === 0 ? 0 : strokes[strokes.length - 1].endTicks;
  return deepFreeze({
    sceneId: scene.id,
    canvas: { width: scene.canvas.width, height: scene.canvas.height },
    fps: FPS,
    ticksPerSecond: TICKS_PER_SECOND,
    ticksPerFrame: TICKS_PER_FRAME,
    durationTicks,
    durationFrames: durationTicks / TICKS_PER_FRAME,
    strokes,
    paintOrder,
  });
}

/**
 * Arc length of a stroke already drawn at a time, or -1 while it has not started.
 * @param {Stroke} stroke
 * @param {number} ticks
 */
export function drawnLength(stroke, ticks) {
  if (ticks < stroke.startTicks) return -1;
  if (ticks >= stroke.endTicks) return stroke.lengthPx;
  return (stroke.lengthPx * (ticks - stroke.startTicks)) / (stroke.endTicks - stroke.startTicks);
}

/**
 * The points of a stroke from its start up to an arc length along it.
 * @param {Stroke} stroke
 * @param {number} length
 * @returns {Array<[number, number]>}
 */
export function strokePortion(stroke, length) {
  const { points, cumulativePx } = stroke;
  if (length >= stroke.lengthPx) return points.map((p) => [p[0], p[1]]);
  // First segment whose end lies beyond `length`.
  let lo = 1;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumulativePx[mid] > length) hi = mid;
    else lo = mid + 1;
  }
  const segment = cumulativePx[lo] - cumulativePx[lo - 1];
  const t = segment === 0 ? 0 : (length - cumulativePx[lo - 1]) / segment;
  const a = points[lo - 1];
  const b = points[lo];
  const out = points.slice(0, lo).map((p) => /** @type {[number, number]} */ ([p[0], p[1]]));
  out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  return out;
}

/**
 * What the drawing looks like at a frame, as data: which strokes are pending,
 * being drawn or complete, and where the pen is. Rendering uses the same time
 * rules, so this is what a test or an inspector reads instead of pixels.
 * @param {Timeline} timeline
 * @param {number} frame
 */
export function frameState(timeline, frame) {
  assertFrame(timeline, frame);
  const ticks = frameToTicks(frame);
  const strokes = timeline.strokes.map((s) => {
    const length = drawnLength(s, ticks);
    const state = length < 0 ? /** @type {const} */ ('pending') : ticks >= s.endTicks ? /** @type {const} */ ('done') : /** @type {const} */ ('drawing');
    return { pathId: s.pathId, state, drawnPx: Math.max(0, length), lengthPx: s.lengthPx };
  });

  /** @type {{ state: 'idle' | 'down' | 'lifted' | 'done', pathId?: string, x?: number, y?: number }} */
  let pen = { state: 'idle' };
  const active = timeline.strokes.findIndex((s) => ticks >= s.startTicks && ticks < s.endTicks);
  if (active >= 0) {
    const s = timeline.strokes[active];
    const portion = strokePortion(s, drawnLength(s, ticks));
    const tip = portion[portion.length - 1];
    pen = { state: 'down', pathId: s.pathId, x: tip[0], y: tip[1] };
  } else if (timeline.strokes.length > 0) {
    pen = { state: ticks >= timeline.durationTicks ? 'done' : 'lifted' };
  }
  return { frame, ticks, strokes, pen };
}

/**
 * @param {Timeline} timeline
 * @param {number} frame
 */
export function assertFrame(timeline, frame) {
  if (!Number.isInteger(frame)) throw new TypeError(`A frame must be an integer, got ${String(frame)}.`);
  if (frame < 0 || frame > timeline.durationFrames) {
    throw new RangeError(`Frame ${frame} is outside this scene (0 to ${timeline.durationFrames}).`);
  }
}

/**
 * Pen and hand follow flipped / scaled / rotated path points. A saved
 * project's timing is rebuilt through this too, so a reopen places them alike.
 * Brush reveal with an affine transform still samples in layer pixels
 * (see render-frame.js); these points are the canvas-space tip route.
 * @param {ReadonlyArray<readonly [number, number]>} points
 * @param {import('./import-prepared-scene.js').SceneLayer | undefined} layer
 */
export function transformStrokePoints(points, layer) {
  if (!layer) return points;
  const transform = normalizeLayerTransform(layer.transform);
  if (isIdentityTransform(transform)) return points;
  return transformPointsAboutBounds(points, layer.bounds, transform);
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
