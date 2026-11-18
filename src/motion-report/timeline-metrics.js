// @ts-check
// Timeline metrics from resolveTimeline + penPlacement. No video decode.

import { loadDefaultPen, penPlacement, penStrokes } from '../scene/pen.js';
import { FPS, TICKS_PER_FRAME, resolveTimeline, ticksToFrame } from '../scene/timeline.js';
import { timelineFromAuthored } from '../project/timing.js';
import { withTimelineReveals } from '../project/reveal.js';
import { JUMP_LIFT_FRAMES_MAX, JUMP_PX_MIN } from './targets.js';
import { percentile } from './ink-coverage.js';

/**
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {import('../scene/timeline.js').Timeline} Timeline
 * @typedef {import('../project/io.js').ProjectScene} ProjectScene
 */

/**
 * Path length / stroke duration in px/s for one pass.
 * @param {Timeline} timeline
 * @param {'ink' | 'fill' | 'shading'} pass
 */
export function passPathSpeedPxPerSec(timeline, pass) {
  let length = 0;
  let ticks = 0;
  for (const s of timeline.strokes) {
    if (s.pass !== pass) continue;
    length += s.lengthPx;
    ticks += s.endTicks - s.startTicks;
  }
  if (ticks <= 0) return 0;
  return (length * 600) / ticks;
}

/**
 * @param {Timeline} timeline
 * @param {{ rest: { x: number, y: number }, liftOffset: { x: number, y: number } }} pen
 */
export function penTipSpeedsPxPerSec(timeline, pen) {
  /** @type {number[]} */
  const speeds = [];
  let prev = null;
  for (let frame = 0; frame <= timeline.durationFrames; frame += 1) {
    const place = penPlacement(timeline, frame, pen);
    if (!place.visible || place.lifted) {
      prev = place.visible ? { x: place.x, y: place.y } : null;
      continue;
    }
    if (prev !== null) {
      const dx = place.x - prev.x;
      const dy = place.y - prev.y;
      speeds.push(Math.sqrt(dx * dx + dy * dy) * FPS);
    }
    prev = { x: place.x, y: place.y };
  }
  return speeds;
}

/**
 * Strokes whose duration is shorter than one frame.
 * @param {Timeline} timeline
 */
export function shortStrokeShare(timeline) {
  if (timeline.strokes.length === 0) return 0;
  let short = 0;
  for (const s of timeline.strokes) {
    if (s.endTicks - s.startTicks < TICKS_PER_FRAME) short += 1;
  }
  return short / timeline.strokes.length;
}

/**
 * @typedef {{
 *   fromPathId: string,
 *   toPathId: string,
 *   endFrame: number,
 *   startFrame: number,
 *   jumpPx: number,
 *   liftFrames: number,
 * }} PenJump
 */

/**
 * Lifts between consecutive strokes the pen draws, and jumps over JUMP_PX_MIN
 * with a short lift. Strokes come from `penStrokes`, the list the renderer
 * places the pen on, so zero-time strokes (a wiped layer's strokes, zero-time
 * fills, redundant paths) are never scored as pen moves (C046, decision 0030
 * addendum).
 * @param {Timeline} timeline
 * @returns {{
 *   lifts: Array<{ fromPathId: string, toPathId: string, liftFrames: number, jumpPx: number }>,
 *   shortLiftShare: number,
 *   jumps: PenJump[],
 * }}
 */
export function liftAndJumpMetrics(timeline) {
  /** @type {Array<{ fromPathId: string, toPathId: string, liftFrames: number, jumpPx: number }>} */
  const lifts = [];
  /** @type {PenJump[]} */
  const jumps = [];
  const strokes = penStrokes(timeline);
  for (let i = 0; i < strokes.length - 1; i += 1) {
    const a = strokes[i];
    const b = strokes[i + 1];
    const liftTicks = b.startTicks - a.endTicks;
    const liftFrames = liftTicks / TICKS_PER_FRAME;
    const ax = a.points[a.points.length - 1][0];
    const ay = a.points[a.points.length - 1][1];
    const bx = b.points[0][0];
    const by = b.points[0][1];
    const jumpPx = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2);
    lifts.push({
      fromPathId: a.pathId,
      toPathId: b.pathId,
      liftFrames,
      jumpPx,
    });
    if (jumpPx > JUMP_PX_MIN && liftFrames < JUMP_LIFT_FRAMES_MAX) {
      jumps.push({
        fromPathId: a.pathId,
        toPathId: b.pathId,
        endFrame: ticksToFrame(a.endTicks),
        startFrame: ticksToFrame(b.startTicks),
        jumpPx,
        liftFrames,
      });
    }
  }
  const shortLifts = lifts.filter((l) => l.liftFrames < JUMP_LIFT_FRAMES_MAX).length;
  return {
    lifts,
    shortLiftShare: lifts.length === 0 ? 0 : shortLifts / lifts.length,
    jumps,
  };
}

/**
 * Share of stroke drawing ticks spent on fill passes.
 * @param {Timeline} timeline
 */
export function fillDrawingShare(timeline) {
  let fill = 0;
  let total = 0;
  for (const s of timeline.strokes) {
    const d = s.endTicks - s.startTicks;
    total += d;
    if (s.pass === 'fill') fill += d;
  }
  return total === 0 ? 0 : fill / total;
}

/**
 * Half-open scene-local frame windows while the pen is drawing a stroke or
 * traveling toward it. A lift between objects belongs to the object the pen
 * is moving toward. Consecutive strokes of one object merge, including the
 * lifts between them. Wiped and zero-time strokes are absent (C048).
 * @param {Timeline} timeline
 * @returns {Array<{ layerId: string, startFrame: number, endFrame: number }>}
 */
export function objectPenWindows(timeline) {
  const strokes = penStrokes(timeline);
  /** @type {Array<{ layerId: string, startFrame: number, endFrame: number }>} */
  const windows = [];
  for (let i = 0; i < strokes.length; i += 1) {
    const stroke = strokes[i];
    const previous = i === 0 ? null : strokes[i - 1];
    const startFrame = previous === null
      ? ticksToFrame(stroke.startTicks)
      : ticksToFrame(previous.endTicks);
    const next = i + 1 < strokes.length ? strokes[i + 1] : null;
    const endFrame = next === null
      ? ticksToFrame(Math.max(stroke.endTicks, stroke.startTicks + 1) - 1) + 1
      : ticksToFrame(stroke.endTicks);
    if (endFrame <= startFrame) continue;
    const last = windows[windows.length - 1];
    if (last && last.layerId === stroke.layerId && last.endFrame >= startFrame) {
      last.endFrame = Math.max(last.endFrame, endFrame);
    } else {
      windows.push({ layerId: stroke.layerId, startFrame, endFrame });
    }
  }
  return windows;
}

/**
 * First frame each object changes on screen (decision 0030 addendum, C047).
 * A wipe, fade, or pop starts at its span in `timeline.reveals`. Its strokes
 * are stamped at the end of that span, so they are not the on-screen start.
 * A drawn object starts at its first stroke.
 * @param {Scene} scene
 * @param {Timeline} timeline
 */
export function objectStartFrames(scene, timeline) {
  /** @type {Map<string, number>} */
  const first = new Map();
  /** @type {Set<string>} */
  const revealed = new Set();
  for (const reveal of timeline.reveals ?? []) {
    if (reveal.mode !== 'wipe' && reveal.mode !== 'fade' && reveal.mode !== 'pop') continue;
    const frame = ticksToFrame(reveal.startTicks);
    const prev = first.get(reveal.layerId);
    if (prev === undefined || frame < prev) first.set(reveal.layerId, frame);
    revealed.add(reveal.layerId);
  }
  for (const s of timeline.strokes) {
    if (revealed.has(s.layerId)) continue;
    const frame = ticksToFrame(s.startTicks);
    const prev = first.get(s.layerId);
    if (prev === undefined || frame < prev) first.set(s.layerId, frame);
  }
  return scene.layers
    .filter((l) => first.has(l.id))
    .map((l) => ({
      layerId: l.id,
      name: l.name,
      startFrame: /** @type {number} */ (first.get(l.id)),
      isCharacter: isCharacterLayer(l),
    }));
}

/**
 * @param {{ id: string, name: string }} layer
 * @param {ReadonlyArray<string>} [characterLayerIds]
 */
export function isCharacterLayer(layer, characterLayerIds = []) {
  if (characterLayerIds.includes(layer.id)) return true;
  return /character/i.test(layer.name);
}

/**
 * True when the earliest-starting character object starts at or before every other object.
 * @param {ReadonlyArray<{ layerId: string, startFrame: number, isCharacter: boolean }>} objects
 * @returns {'pass' | 'fail' | 'na'}
 */
export function scoreCharacterFirst(objects) {
  const characters = objects.filter((o) => o.isCharacter);
  if (characters.length === 0) return 'na';
  const charStart = Math.min(...characters.map((o) => o.startFrame));
  const others = objects.filter((o) => !o.isCharacter);
  if (others.length === 0) return 'pass';
  const otherStart = Math.min(...others.map((o) => o.startFrame));
  return charStart <= otherStart ? 'pass' : 'fail';
}

/**
 * Full timeline report for one scene document.
 * @param {Scene} scene
 * @param {Timeline | null} [authoredTimeline]
 * @param {ReadonlyArray<string>} [characterLayerIds]
 */
export function analyzeSceneTimeline(scene, authoredTimeline = null, characterLayerIds = []) {
  const timeline = authoredTimeline ?? resolveTimeline(scene);
  const penLoaded = loadDefaultPen();
  const pen = penLoaded.ok
    ? penLoaded.pen
    : { rest: { x: 0, y: 0 }, liftOffset: { x: 0, y: -12 } };
  const tipSpeeds = penTipSpeedsPxPerSec(timeline, pen);
  const jumps = liftAndJumpMetrics(timeline);
  const objects = objectStartFrames(scene, timeline).map((o) => ({
    ...o,
    isCharacter: isCharacterLayer(
      { id: o.layerId, name: o.name },
      characterLayerIds,
    ),
  }));

  return {
    durationFrames: timeline.durationFrames,
    inkPathSpeedPxPerSec: passPathSpeedPxPerSec(timeline, 'ink'),
    fillPathSpeedPxPerSec: passPathSpeedPxPerSec(timeline, 'fill'),
    penTipSpeedSource: /** @type {const} */ ('penTip'),
    penTipSpeedP50: percentile(tipSpeeds, 50),
    penTipSpeedP90: percentile(tipSpeeds, 90),
    shortStrokeShare: shortStrokeShare(timeline),
    shortLiftShare: jumps.shortLiftShare,
    liftLessJumps: jumps.jumps.length,
    jumps: jumps.jumps,
    fillDrawingShare: fillDrawingShare(timeline),
    objects,
    penWindows: objectPenWindows(timeline),
    characterFirst: scoreCharacterFirst(objects),
  };
}

/**
 * The timeline the renderer composites for one project scene: the authored
 * timing with the scene's wipe, fade and pop spans attached.
 * @param {ProjectScene} entry
 * @returns {{ ok: true, timeline: Timeline } | { ok: false, error: string }}
 */
export function projectSceneTimeline(entry) {
  const built = timelineFromAuthored(entry.scene, entry.timing);
  if (!built.ok) {
    return { ok: false, error: built.errors.map((e) => e.message).join('; ') };
  }
  return { ok: true, timeline: withTimelineReveals(built.timeline, entry.objectCues ?? []) };
}

/**
 * @param {ProjectScene} entry
 * @param {ReadonlyArray<string>} [characterLayerIds]
 */
export function analyzeProjectScene(entry, characterLayerIds = []) {
  const built = projectSceneTimeline(entry);
  if (!built.ok) {
    return {
      error: built.error,
      characterFirst: /** @type {const} */ ('na'),
      jumps: /** @type {PenJump[]} */ ([]),
      liftLessJumps: 0,
      objects: [],
      penWindows: [],
    };
  }
  // The timeline carries the scene's wipe, fade and pop spans so the pen-path
  // metrics see the same timeline the renderer composites.
  return analyzeSceneTimeline(entry.scene, built.timeline, characterLayerIds);
}
