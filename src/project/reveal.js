// @ts-check
// Non-pen object reveals: wipe, fade, and pop (decision 0031 / C037).
//
// Draw remains the default. Reveal settings live on object cues; the resolved
// timeline carries only non-draw spans so preview and export share one path.

import { TICKS_PER_FRAME } from '../scene/timeline.js';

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
 * @param {ReadonlyArray<{ layerId: string, cueTicks: number, reveal?: ObjectReveal }>} objectCues
 * @returns {ReadonlyArray<TimelineReveal>}
 */
export function timelineRevealsFromCues(objectCues) {
  /** @type {TimelineReveal[]} */
  const reveals = [];
  for (const cue of objectCues) {
    const reveal = cue.reveal ?? defaultObjectReveal();
    if (!isNonPenReveal(reveal)) continue;
    reveals.push({
      layerId: cue.layerId,
      mode: /** @type {'wipe' | 'fade' | 'pop'} */ (reveal.mode),
      direction: reveal.mode === 'wipe' ? reveal.direction : null,
      startTicks: cue.cueTicks,
      durationTicks: reveal.durationTicks,
    });
  }
  return Object.freeze(reveals);
}

/**
 * Attach reveal spans to a timeline. Draw-only cues yield an empty list.
 * @template {import('../scene/timeline.js').Timeline} T
 * @param {T} timeline
 * @param {ReadonlyArray<{ layerId: string, cueTicks: number, reveal?: ObjectReveal }>} objectCues
 * @returns {T & { reveals: ReadonlyArray<TimelineReveal> }}
 */
export function withTimelineReveals(timeline, objectCues) {
  return /** @type {T & { reveals: ReadonlyArray<TimelineReveal> }} */ ({
    ...timeline,
    reveals: timelineRevealsFromCues(objectCues),
  });
}

/**
 * Whether the pen must stay hidden at these ticks.
 * @param {{ reveals?: ReadonlyArray<TimelineReveal> } | null | undefined} timeline
 * @param {number} ticks
 */
export function penSuppressedAt(timeline, ticks) {
  const reveals = timeline?.reveals;
  if (!reveals || reveals.length === 0) return false;
  for (const reveal of reveals) {
    if (ticks >= reveal.startTicks && ticks < reveal.startTicks + reveal.durationTicks) {
      return true;
    }
  }
  return false;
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
 * }} cue
 */
export function cloneObjectCue(cue) {
  const reveal = cue.reveal ? { ...cue.reveal } : defaultObjectReveal();
  const wordIndex = cue.anchor?.wordIndex;
  return {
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
}
