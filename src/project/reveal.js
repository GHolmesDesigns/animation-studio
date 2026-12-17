// @ts-check
// Non-pen object reveals: wipe, fade, and pop (decision 0031 / C037).
//
// Draw remains the default. Reveal settings live on object cues; the resolved
// timeline carries only non-draw spans so preview and export share one path.

import { penStrokes } from '../scene/pen.js';
import { PACED_MIN_LIFT_TICKS, PEN_LIFT_TICKS, TICKS_PER_FRAME } from '../scene/timeline.js';

/** Default reveal length: 15 frames = 0.5 s at 30 fps (decision 0031). */
export const DEFAULT_REVEAL_DURATION_FRAMES = 15;
export const DEFAULT_REVEAL_DURATION_TICKS = DEFAULT_REVEAL_DURATION_FRAMES * TICKS_PER_FRAME;

/** @typedef {'draw' | 'wipe' | 'fade' | 'pop'} RevealMode */
/** @typedef {'left-to-right' | 'right-to-left' | 'top-down' | 'bottom-up'} WipeDirection */
/**
 * @typedef {{
 *   mode: RevealMode,
 *   direction: WipeDirection | null,
 *   durationTicks: number,
 * }} ObjectReveal
 */
/**
 * Non-draw span attached to a resolved timeline for renderFrame.
 * @typedef {{
 *   layerId: string,
 *   mode: 'wipe' | 'fade' | 'pop',
 *   direction: WipeDirection | null,
 *   startTicks: number,
 *   durationTicks: number,
 *   anchored?: boolean,
 * }} TimelineReveal
 */

export const REVEAL_MODES = Object.freeze(/** @type {const} */ (['draw', 'wipe', 'fade', 'pop']));
export const WIPE_DIRECTIONS = Object.freeze(/** @type {const} */ ([
  'left-to-right', 'right-to-left', 'top-down', 'bottom-up',
]));

/**
 * Default reveal for a newly derived or migrated object cue (draw, unused duration).
 * @returns {ObjectReveal}
 */
export function defaultObjectReveal() {
  return {
    mode: 'draw',
    direction: null,
    durationTicks: DEFAULT_REVEAL_DURATION_TICKS,
  };
}

/**
 * Normalize a stored or partial reveal into a full ObjectReveal, or null when invalid.
 * @param {unknown} value
 * @returns {{ ok: true, reveal: ObjectReveal } | { ok: false, message: string }}
 */
export function normalizeObjectReveal(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, message: 'reveal must be an object with mode, direction, and durationTicks.' };
  }
  const record = /** @type {Record<string, unknown>} */ (value);
  const mode = record.mode;
  if (mode !== 'draw' && mode !== 'wipe' && mode !== 'fade' && mode !== 'pop') {
    return { ok: false, message: 'reveal.mode must be draw, wipe, fade, or pop.' };
  }
  if (!Number.isInteger(record.durationTicks)
    || /** @type {number} */ (record.durationTicks) <= 0
    || /** @type {number} */ (record.durationTicks) % TICKS_PER_FRAME !== 0) {
    return {
      ok: false,
      message: 'reveal.durationTicks must be a positive multiple of one frame (20 ticks).',
    };
  }
  const durationTicks = /** @type {number} */ (record.durationTicks);
  const direction = record.direction === undefined ? null : record.direction;
  if (mode === 'wipe') {
    if (direction !== 'left-to-right' && direction !== 'right-to-left'
      && direction !== 'top-down' && direction !== 'bottom-up') {
      return {
        ok: false,
        message: 'reveal.direction must be left-to-right, right-to-left, top-down, or bottom-up for wipe.',
      };
    }
    return {
      ok: true,
      reveal: { mode, direction, durationTicks },
    };
  }
  if (direction !== null) {
    return { ok: false, message: `reveal.direction must be null when mode is ${mode}.` };
  }
  return {
    ok: true,
    reveal: { mode, direction: null, durationTicks },
  };
}

/**
 * True when the object is revealed without the pen.
 * @param {ObjectReveal | TimelineReveal | { mode: string } | null | undefined} reveal
 */
export function isNonPenReveal(reveal) {
  return reveal != null && reveal.mode !== 'draw';
}

/**
 * Build timeline reveal spans from object cues (non-draw only).
 * @param {ReadonlyArray<{
 *   layerId: string,
 *   cueTicks: number,
 *   reveal?: ObjectReveal,
 *   anchor?: { wordIndex: number } | null,
 * }>} objectCues
 * @returns {ReadonlyArray<TimelineReveal>}
 */
export function timelineRevealsFromCues(objectCues) {
  /** @type {TimelineReveal[]} */
  const reveals = [];
  for (const cue of objectCues) {
    const reveal = cue.reveal ?? defaultObjectReveal();
    if (!isNonPenReveal(reveal)) continue;
    /** @type {TimelineReveal} */
    const span = {
      layerId: cue.layerId,
      mode: /** @type {'wipe' | 'fade' | 'pop'} */ (reveal.mode),
      direction: reveal.mode === 'wipe' ? reveal.direction : null,
      startTicks: cue.cueTicks,
      durationTicks: reveal.durationTicks,
    };
    if (cue.anchor != null) span.anchored = true;
    reveals.push(span);
  }
  return Object.freeze(reveals);
}

/**
 * Attach reveal spans to a timeline. Draw-only cues yield an empty list.
 * @param {ReadonlyArray<{ layerId: string, visibleFromTicks?: number | null }>} objectCues
 * @returns {ReadonlyArray<{ layerId: string, ticks: number }>}
 */
function timelineAppearsFromCues(objectCues) {
  /** @type {Array<{ layerId: string, ticks: number }>} */
  const appears = [];
  for (const cue of objectCues) {
    const at = cue.visibleFromTicks;
    if (Number.isInteger(at) && /** @type {number} */ (at) > 0) {
      appears.push({ layerId: cue.layerId, ticks: /** @type {number} */ (at) });
    }
  }
  return Object.freeze(appears);
}

/**
 * Attach reveal spans to a timeline. Draw-only cues yield an empty reveal list.
 * A pathless layer held until a tick (decision 0069) is listed on `appears`
 * and is not a reveal. An empty hold list is omitted so older timelines stay
 * the same shape.
 * @template {import('../scene/timeline.js').Timeline} T
 * @param {T} timeline
 * @param {ReadonlyArray<{
 *   layerId: string,
 *   cueTicks: number,
 *   reveal?: ObjectReveal,
 *   anchor?: { wordIndex: number } | null,
 *   visibleFromTicks?: number | null,
 * }>} objectCues
 * @returns {T & { reveals: ReadonlyArray<TimelineReveal> }}
 */
export function withTimelineReveals(timeline, objectCues) {
  const reveals = timelineRevealsFromCues(objectCues);
  const appears = timelineAppearsFromCues(objectCues);
  const speechWaits = speechWaitsFromCues(timeline, objectCues);
  const { speechWaits: _previousWaits, ...timelineWithoutPreviousWaits } = timeline;
  const withWaits = speechWaits.length === 0
    ? timelineWithoutPreviousWaits
    : { ...timelineWithoutPreviousWaits, speechWaits };
  if (appears.length === 0) {
    if (withWaits.appears === undefined) {
      return /** @type {T & { reveals: ReadonlyArray<TimelineReveal> }} */ ({ ...withWaits, reveals });
    }
    const { appears: _drop, ...rest } = withWaits;
    return /** @type {T & { reveals: ReadonlyArray<TimelineReveal> }} */ ({ ...rest, reveals });
  }
  return /** @type {T & { reveals: ReadonlyArray<TimelineReveal> }} */ ({
    ...withWaits,
    reveals,
    appears,
  });
}

/**
 * Long gaps before the first stroke of a word-anchored drawing are speech waits.
 * Unanchored sequencing gaps keep the ordinary pen travel behavior.
 * @param {import('../scene/timeline.js').Timeline} timeline
 * @param {ReadonlyArray<{
 *   layerId: string,
 *   cueTicks: number,
 *   reveal?: ObjectReveal,
 *   anchor?: { wordIndex: number } | null,
 *   visibleFromTicks?: number | null,
 * }>} objectCues
 * @returns {Array<{ startTicks: number, endTicks: number }>}
 */
function speechWaitsFromCues(timeline, objectCues) {
  const anchoredDrawLayers = new Set(objectCues
    .filter((cue) => cue.reveal?.mode === 'draw'
      && cue.anchor !== null
      && cue.anchor !== undefined
      && Number.isInteger(cue.anchor.wordIndex))
    .map((cue) => cue.layerId));
  if (anchoredDrawLayers.size === 0) return [];

  const waits = [];
  let previousEndTicks = 0;
  const seenLayers = new Set();
  for (const stroke of penStrokes(timeline)) {
    if (anchoredDrawLayers.has(stroke.layerId) && !seenLayers.has(stroke.layerId)) {
      if (stroke.startTicks - previousEndTicks > PEN_LIFT_TICKS) {
        waits.push({ startTicks: previousEndTicks, endTicks: stroke.startTicks });
      }
      seenLayers.add(stroke.layerId);
    }
    previousEndTicks = stroke.endTicks;
  }
  return waits;
}

/**
 * Reveals whose span covers `ticks`.
 * @param {{ reveals?: ReadonlyArray<TimelineReveal>, strokes?: ReadonlyArray<import('../scene/timeline.js').Stroke> } | null | undefined} timeline
 * @param {number} ticks
 * @returns {TimelineReveal[]}
 */
function activeRevealsAt(timeline, ticks) {
  const reveals = timeline?.reveals;
  if (!reveals || reveals.length === 0) return [];
  return reveals.filter((reveal) => (
    ticks >= reveal.startTicks && ticks < reveal.startTicks + reveal.durationTicks
  ));
}

/**
 * True when a pen stroke is drawing at `ticks`.
 * @param {import('../scene/timeline.js').Timeline} timeline
 * @param {number} ticks
 */
function penOnStroke(timeline, ticks) {
  return penStrokes(timeline).some((stroke) => (
    ticks >= stroke.startTicks && ticks < stroke.endTicks
  ));
}

/**
 * A sequenced reveal owns the pen gap when it starts as the gap starts and
 * leaves at most the arrival lift before the next pen stroke. An anchored
 * reveal sitting in a longer pause does not.
 * @param {import('../scene/timeline.js').Timeline} timeline
 * @param {number} gapStart
 * @param {number} gapEnd
 */
function revealOwnsPenGap(timeline, gapStart, gapEnd) {
  const inside = (timeline.reveals ?? []).filter((reveal) => (
    reveal.startTicks >= gapStart
    && reveal.startTicks + reveal.durationTicks <= gapEnd
  ));
  if (inside.length === 0) return false;
  const coverStart = Math.min(...inside.map((reveal) => reveal.startTicks));
  const coverEnd = Math.max(...inside.map((reveal) => (
    reveal.startTicks + reveal.durationTicks
  )));
  return coverStart === gapStart && gapEnd - coverEnd <= PACED_MIN_LIFT_TICKS;
}

/**
 * An anchored reveal is overlapping a pen lift that would exist without it.
 * @param {import('../scene/timeline.js').Timeline} timeline
 * @param {number} ticks
 */
function anchoredLiftActive(timeline, ticks) {
  const strokes = penStrokes(timeline);
  if (strokes.length === 0) return false;
  for (let i = 0; i < strokes.length - 1; i += 1) {
    const previous = strokes[i];
    const next = strokes[i + 1];
    if (ticks < previous.endTicks || ticks >= next.startTicks) continue;
    return !revealOwnsPenGap(timeline, previous.endTicks, next.startTicks);
  }
  const first = strokes[0];
  if (ticks < first.startTicks) {
    const windowStart = Math.max(0, first.startTicks - PEN_LIFT_TICKS);
    if (ticks < windowStart || first.startTicks === 0) return false;
    return !revealOwnsPenGap(timeline, 0, first.startTicks);
  }
  return false;
}

/**
 * Whether the pen must stay hidden at these ticks.
 * A reveal with no anchor hides the pen for its whole span (decision 0031 §3).
 * An anchored reveal hides the pen only while no pen stroke or lift is active.
 * @param {import('../scene/timeline.js').Timeline | { reveals?: ReadonlyArray<TimelineReveal> } | null | undefined} timeline
 * @param {number} ticks
 */
export function penSuppressedAt(timeline, ticks) {
  const active = activeRevealsAt(timeline, ticks);
  if (active.length === 0) return false;
  if (!active.some((reveal) => reveal.anchored === true)) return true;
  const timed = /** @type {import('../scene/timeline.js').Timeline} */ (timeline);
  if (penOnStroke(timed, ticks)) return false;
  if (active.every((reveal) => reveal.anchored === true) && anchoredLiftActive(timed, ticks)) {
    return false;
  }
  return true;
}

/**
 * Progress of a reveal at `ticks`, or null when the layer is not mid-reveal.
 * Complete when elapsed >= duration (caller blits the full layer).
 * @param {TimelineReveal} reveal
 * @param {number} ticks
 * @returns {{ kind: 'before' } | { kind: 'complete' } | { kind: 'active', elapsed: number, duration: number }}
 */
export function revealProgress(reveal, ticks) {
  if (ticks < reveal.startTicks) return { kind: 'before' };
  const elapsed = ticks - reveal.startTicks;
  if (elapsed >= reveal.durationTicks) return { kind: 'complete' };
  return { kind: 'active', elapsed, duration: reveal.durationTicks };
}

/**
 * Whether a canvas pixel is on the revealed side of a wipe front.
 * Integer / fixed-rational math only (decision 0031).
 * @param {WipeDirection} direction
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @param {number} elapsed
 * @param {number} duration
 */
export function wipePixelVisible(direction, x, y, width, height, elapsed, duration) {
  if (duration <= 0) return true;
  if (direction === 'left-to-right') {
    const front = Math.floor((width * elapsed) / duration);
    return x < front;
  }
  if (direction === 'right-to-left') {
    const front = Math.ceil((width * (duration - elapsed)) / duration);
    return x >= front;
  }
  if (direction === 'top-down') {
    const front = Math.floor((height * elapsed) / duration);
    return y < front;
  }
  // bottom-up
  const front = Math.ceil((height * (duration - elapsed)) / duration);
  return y >= front;
}

/**
 * Fade coverage in [0, 1] as a rational elapsed/duration (exact at the end frame).
 * @param {number} elapsed
 * @param {number} duration
 */
export function fadeCoverage(elapsed, duration) {
  if (duration <= 0) return 1;
  if (elapsed <= 0) return 0;
  if (elapsed >= duration) return 1;
  return elapsed / duration;
}

/**
 * Clone an object cue preserving reveal (defaulting when absent).
 * @param {{
 *   layerId: string,
 *   cueTicks: number,
 *   drawDurationTicks?: number | null,
 *   reveal?: ObjectReveal,
 *   anchor?: { wordIndex: number } | null,
 *   anchorPicked?: boolean,
 *   anchorMoved?: boolean,
 *   anchorMatchedTicks?: number,
 *   visibleFromTicks?: number | null,
 * }} cue
 */
export function cloneObjectCue(cue) {
  const reveal = cue.reveal ? { ...cue.reveal } : defaultObjectReveal();
  const wordIndex = cue.anchor?.wordIndex;
  /** @type {import('./project-schema.js').ObjectCue} */
  const cloned = {
    layerId: cue.layerId,
    cueTicks: cue.cueTicks,
    drawDurationTicks: cue.drawDurationTicks ?? null,
    reveal: {
      mode: reveal.mode,
      direction: reveal.direction,
      durationTicks: reveal.durationTicks,
    },
    anchor: Number.isInteger(wordIndex) ? { wordIndex: /** @type {number} */ (wordIndex) } : null,
  };
  // Omitted when unset, so a project that holds nothing stays byte-identical.
  // A tie set by the rule carries no mark; only a picked word does (decision 0089).
  if (cloned.anchor !== null && cue.anchorPicked === true) {
    cloned.anchorPicked = true;
    if (cue.anchorMoved === true) cloned.anchorMoved = true;
    if (Number.isSafeInteger(cue.anchorMatchedTicks) && /** @type {number} */ (cue.anchorMatchedTicks) >= 0) {
      cloned.anchorMatchedTicks = /** @type {number} */ (cue.anchorMatchedTicks);
    }
  }
  if (Number.isInteger(cue.visibleFromTicks) && /** @type {number} */ (cue.visibleFromTicks) > 0) {
    cloned.visibleFromTicks = /** @type {number} */ (cue.visibleFromTicks);
  }
  return cloned;
}
