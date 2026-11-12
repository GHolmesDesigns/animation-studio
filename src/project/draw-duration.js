// @ts-check
// Object draw durations (decision record 0024, C035, C041 and C036 addenda).
//
// A duration is an integer tick count. Strokes of one object share it by
// path length × pass weight. Fill weight is capped so fills take at most 25%
// of the object's drawing ticks; near-white fills and paths that uncover no
// new visible pixels take none. The compressed fit scales lifts with the
// window and may shrink them to zero. The paced fit keeps a tip-speed ceiling,
// real lifts, a 30–65% drawing band, and a finished-picture hold. Nothing here
// reads a clock.

import {
  PACE_CEILING_PX_PER_SECOND, PACED_CHAIN_DISTANCE_PX, PACED_DRAWING_SHARE_MAX,
  PACED_DRAWING_SHARE_MIN, PACED_MIN_LIFT_TICKS,
  PEN_LIFT_TICKS, PEN_SPEED_PX_PER_SECOND, TICKS_PER_FRAME, TICKS_PER_SECOND,
} from '../scene/timeline.js';

export {
  PACE_CEILING_PX_PER_SECOND, PACED_CHAIN_DISTANCE_PX, PACED_DRAWING_SHARE_MAX,
  PACED_DRAWING_SHARE_MIN, PACED_MIN_LIFT_TICKS,
};

/** Ink (and shading) pass weight when a duration is set (PRD §10.5). */
export const INK_PASS_WEIGHT = 1;

/** Fill passes take at most this share of an object's stroke drawing ticks. */
export const FILL_TIME_CAP = 0.25;

/** Near-paper-white luma floor (0–255) for zero-time fill areas. */
export const NEAR_WHITE_LUMA_MIN = 245;

/** Max channel spread for a near-white fill pixel (max−min of R,G,B). */
export const NEAR_WHITE_CHANNEL_SPREAD_MAX = 10;

/**
 * @typedef {{
 *   lengthPx: number,
 *   pass: 'ink' | 'fill' | 'shading',
 *   zeroTime?: boolean,
 *   start?: readonly [number, number],
 *   end?: readonly [number, number],
 *   layerId?: string,
 * }} StrokeShareInput
 */

/**
 * @typedef {{
 *   layerId: string,
 *   lengthPx: number,
 *   minimumTicks: number,
 *   minimumSeconds: number,
 * }} PacedObjectNeed
 */

/**
 * Shortest duration, in ticks: one tick per stroke that still draws (lifts may
 * be zero when the window is that tight). Zero-time white fills are exempt.
 * @param {number | ReadonlyArray<StrokeShareInput | boolean>} strokeCountOrInputs
 * @returns {number}
 */
export function minimumObjectTicks(strokeCountOrInputs) {
  if (typeof strokeCountOrInputs === 'number') {
    return strokeCountOrInputs <= 0 ? 0 : strokeCountOrInputs;
  }
  let count = 0;
  for (const entry of strokeCountOrInputs) {
    if (typeof entry === 'boolean') {
      if (!entry) count += 1;
    } else if (!entry.zeroTime) {
      count += 1;
    }
  }
  return count;
}

/**
 * Rec.601 luma in 0–255, matching line-art measurement.
 * @param {number} r
 * @param {number} g
 * @param {number} b
 */
export function rgbLuminance(r, g, b) {
  return Math.floor((r * 299 + g * 587 + b * 114) / 1000);
}

/**
 * True when a pixel is near paper white (decision 0024 C035 addendum).
 * @param {number} r
 * @param {number} g
 * @param {number} b
 */
export function isNearWhiteRgb(r, g, b) {
  const spread = Math.max(r, g, b) - Math.min(r, g, b);
  return rgbLuminance(r, g, b) >= NEAR_WHITE_LUMA_MIN
    && spread <= NEAR_WHITE_CHANNEL_SPREAD_MAX;
}

/**
 * @param {string} color `#RRGGBB` or `#RGB`
 * @returns {boolean}
 */
export function isNearWhiteHex(color) {
  if (typeof color !== 'string') return false;
  const hex = color.trim();
  let r;
  let g;
  let b;
  if (/^#[0-9A-Fa-f]{6}$/.test(hex)) {
    r = parseInt(hex.slice(1, 3), 16);
    g = parseInt(hex.slice(3, 5), 16);
    b = parseInt(hex.slice(5, 7), 16);
  } else if (/^#[0-9A-Fa-f]{3}$/.test(hex)) {
    r = parseInt(hex[1] + hex[1], 16);
    g = parseInt(hex[2] + hex[2], 16);
    b = parseInt(hex[3] + hex[3], 16);
  } else {
    return false;
  }
  return isNearWhiteRgb(r, g, b);
}

/**
 * Fill pass weight so fillLength × w / (inkLength + fillLength × w) ≤ FILL_TIME_CAP.
 * Spare share goes to ink (weight 1). When there is no ink, fills keep weight 1.
 * @param {number} inkLengthPx
 * @param {number} fillLengthPx
 */
export function fillPassWeight(inkLengthPx, fillLengthPx) {
  if (!(fillLengthPx > 0)) return 0;
  if (!(inkLengthPx > 0)) return INK_PASS_WEIGHT;
  const cap = FILL_TIME_CAP;
  // fillLen * w <= cap * (inkLen + fillLen * w)  →  w <= (cap/(1-cap)) * inkLen / fillLen
  return ((cap / (1 - cap)) * inkLengthPx) / fillLengthPx;
}

/**
 * Length × pass weight for each stroke. Zero-time fills contribute weight 0.
 * @param {ReadonlyArray<StrokeShareInput>} strokes
 * @returns {number[]}
 */
export function strokeShareWeights(strokes) {
  let inkLength = 0;
  let fillLength = 0;
  for (const stroke of strokes) {
    if (stroke.zeroTime) continue;
    if (stroke.pass === 'fill') fillLength += stroke.lengthPx;
    else inkLength += stroke.lengthPx;
  }
  const fillWeight = fillPassWeight(inkLength, fillLength);
  return strokes.map((stroke) => {
    if (stroke.zeroTime) return 0;
    const weight = stroke.pass === 'fill' ? fillWeight : INK_PASS_WEIGHT;
    return stroke.lengthPx * weight;
  });
}

/**
 * Largest-remainder split of `total` across weights.
 * The returned numbers are non-negative integers and sum to `total`.
 * @param {ReadonlyArray<number>} weights
 * @param {number} total
 * @returns {number[]}
 */
function apportion(weights, total) {
  const n = weights.length;
  if (n === 0) return [];
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  const usable = sum > 0 ? weights : weights.map(() => 1);
  const usableSum = usable.reduce((acc, weight) => acc + weight, 0);
  /** @type {number[]} */
  const parts = new Array(n);
  /** @type {{ index: number, frac: number }[]} */
  const rank = [];
  let used = 0;
  for (let i = 0; i < n; i += 1) {
    const quota = (total * usable[i]) / usableSum;
    const whole = Math.floor(quota + 1e-9);
    parts[i] = whole;
    used += whole;
    rank.push({ index: i, frac: quota - whole });
  }
  let left = total - used;
  rank.sort((a, b) => b.frac - a.frac || a.index - b.index);
  if (left > 0) {
    for (let k = 0; k < left; k += 1) parts[rank[k % n].index] += 1;
  } else if (left < 0) {
    const ascending = rank.slice().reverse();
    for (let k = 0; k < -left; k += 1) {
      const index = ascending[k % n].index;
      if (parts[index] > 0) parts[index] -= 1;
    }
  }
  return parts;
}

/**
 * Split `total` so each part is at least `minimums[i]`.
 * @param {ReadonlyArray<number>} weights
 * @param {number} total
 * @param {ReadonlyArray<number>} minimums
 * @returns {number[] | null}
 */
function apportionAtLeast(weights, total, minimums) {
  const minSum = minimums.reduce((acc, value) => acc + value, 0);
  if (total < minSum) return null;
  const extra = apportion(weights, total - minSum);
  return minimums.map((value, i) => value + extra[i]);
}

/**
 * Place one object's strokes inside `durationTicks`, relative to its cue.
 * The last span ends on `durationTicks`. Boundaries are integer ticks; they may
 * fall between frames when the duration is short.
 *
 * Accepts either path lengths (legacy equal weight) or stroke share inputs with
 * pass and optional zeroTime (C035).
 *
 * @param {ReadonlyArray<number> | ReadonlyArray<StrokeShareInput>} lengthsOrStrokes
 * @param {number} durationTicks
 * @returns {{
 *   ok: true,
 *   spans: Array<{ startTicks: number, endTicks: number }>,
 *   liftTicks: number,
 * } | { ok: false, minimumTicks: number }}
 */
export function scheduleObjectDrawing(lengthsOrStrokes, durationTicks) {
  /** @type {StrokeShareInput[]} */
  const strokes = lengthsOrStrokes.map((entry) => (
    typeof entry === 'number'
      ? { lengthPx: entry, pass: /** @type {const} */ ('ink'), zeroTime: false }
      : {
        lengthPx: entry.lengthPx,
        pass: entry.pass,
        zeroTime: entry.zeroTime === true,
      }
  ));
  const n = strokes.length;
  const minimumTicks = minimumObjectTicks(strokes);
  if (!Number.isInteger(durationTicks) || durationTicks < minimumTicks) {
    return { ok: false, minimumTicks };
  }
  if (n === 0) {
    return { ok: true, spans: [], liftTicks: 0 };
  }
  if (n === 1) {
    const only = strokes[0];
    if (only.zeroTime) {
      return {
        ok: true,
        spans: [{ startTicks: 0, endTicks: 0 }],
        liftTicks: 0,
      };
    }
    return {
      ok: true,
      spans: [{ startTicks: 0, endTicks: durationTicks }],
      liftTicks: 0,
    };
  }

  const naturalStrokeTicks = strokes.map((stroke) => (
    stroke.zeroTime
      ? 0
      : Math.max(TICKS_PER_FRAME, Math.round((stroke.lengthPx * TICKS_PER_SECOND) / PEN_SPEED_PX_PER_SECOND))
  ));
  const naturalTicks = naturalStrokeTicks.reduce((acc, ticks) => acc + ticks, 0)
    + (n - 1) * PEN_LIFT_TICKS;
  const scale = naturalTicks > 0 ? durationTicks / naturalTicks : 0;
  const maxLift = n > 1 ? Math.floor((durationTicks - minimumTicks) / (n - 1)) : 0;
  let liftTicks = Math.max(0, Math.round(PEN_LIFT_TICKS * scale));
  if (liftTicks > maxLift) liftTicks = Math.max(0, maxLift);
  const strokeBudget = durationTicks - (n - 1) * liftTicks;
  const strokeTicks = apportionByPassCap(strokes, strokeBudget);
  if (strokeTicks === null) return { ok: false, minimumTicks };

  /** @type {Array<{ startTicks: number, endTicks: number }>} */
  const spans = [];
  let cursor = 0;
  for (let i = 0; i < n; i += 1) {
    const startTicks = cursor;
    const endTicks = cursor + strokeTicks[i];
    spans.push({ startTicks, endTicks });
    cursor = endTicks + (i < n - 1 ? liftTicks : 0);
  }
  return { ok: true, spans, liftTicks };
}

/**
 * Split stroke ticks so live fills take at most FILL_TIME_CAP of the budget
 * (when one-tick minimums allow), with the rest on ink/shading by length.
 * @param {ReadonlyArray<StrokeShareInput>} strokes
 * @param {number} strokeBudget
 * @returns {number[] | null}
 */
function apportionByPassCap(strokes, strokeBudget) {
  const n = strokes.length;
  /** @type {number[]} */
  const parts = new Array(n).fill(0);
  /** @type {number[]} */
  const inkIdx = [];
  /** @type {number[]} */
  const fillIdx = [];
  for (let i = 0; i < n; i += 1) {
    if (strokes[i].zeroTime) continue;
    if (strokes[i].pass === 'fill') fillIdx.push(i);
    else inkIdx.push(i);
  }
  const inkMin = inkIdx.length;
  const fillMin = fillIdx.length;
  if (strokeBudget < inkMin + fillMin) return null;

  // No live fills → every stroke tick goes to ink/shading (zero-time fills
  // already took nothing and must not reserve a phantom fill pool).
  let fillBudget = 0;
  if (fillIdx.length > 0) {
    fillBudget = Math.floor(FILL_TIME_CAP * strokeBudget);
    if (fillBudget < fillMin) fillBudget = fillMin;
    if (fillBudget > strokeBudget - inkMin) fillBudget = strokeBudget - inkMin;
  }
  const inkBudget = strokeBudget - fillBudget;

  const inkWeights = inkIdx.map((i) => strokes[i].lengthPx * INK_PASS_WEIGHT);
  const fillWeights = fillIdx.map((i) => strokes[i].lengthPx);
  const inkParts = apportionAtLeast(inkWeights, inkBudget, inkIdx.map(() => 1));
  const fillParts = fillIdx.length === 0
    ? []
    : apportionAtLeast(fillWeights, fillBudget, fillIdx.map(() => 1));
  if (inkParts === null || fillParts === null) return null;
  inkIdx.forEach((i, k) => { parts[i] = inkParts[k]; });
  fillIdx.forEach((i, k) => { parts[i] = fillParts[k]; });
  return parts;
}

/**
 * Share a scene window across objects in proportion to path length.
 * Each object receives at least its own minimum. The durations sum to the window.
 * @param {ReadonlyArray<{ layerId: string, lengthPx: number, strokeCount: number }>} objects
 * @param {number} windowTicks
 * @returns {{ ok: true, durations: Map<string, number> } | { ok: false, minimumTicks: number }}
 */
export function shareDrawWindow(objects, windowTicks) {
  const minimums = objects.map((object) => minimumObjectTicks(object.strokeCount));
  const minimumTicks = minimums.reduce((sum, ticks) => sum + ticks, 0);
  if (!Number.isInteger(windowTicks) || windowTicks < minimumTicks || windowTicks <= 0) {
    return { ok: false, minimumTicks };
  }
  if (objects.length === 0) return { ok: true, durations: new Map() };

  // Share the whole window by path length. A share that falls under an object's
  // minimum is raised to that minimum, and the remainder is shared again.
  const ticks = new Array(objects.length).fill(0);
  let pending = objects.map((_, index) => index);
  let budget = windowTicks;
  while (pending.length > 0) {
    const split = apportion(pending.map((index) => objects[index].lengthPx), budget);
    const short = pending.filter((index, k) => split[k] < minimums[index]);
    if (short.length === 0) {
      pending.forEach((index, k) => { ticks[index] = split[k]; });
      break;
    }
    for (const index of short) {
      ticks[index] = minimums[index];
      budget -= minimums[index];
    }
    pending = pending.filter((index) => !short.includes(index));
    if (budget < 0) return { ok: false, minimumTicks };
  }
  return {
    ok: true,
    durations: new Map(objects.map((object, i) => [object.layerId, ticks[i]])),
  };
}

/**
 * Euclidean distance between two canvas points.
 * @param {readonly [number, number]} a
 * @param {readonly [number, number]} b
 */
export function pointDistance(a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Lift ticks between two strokes for the paced fit. Nearby starts chain with
 * no lift; farther starts get at least two frames and travel at the pace ceiling.
 * @param {readonly [number, number] | undefined} fromEnd
 * @param {readonly [number, number] | undefined} toStart
 */
export function pacedLiftTicks(fromEnd, toStart) {
  if (!fromEnd || !toStart) return PACED_MIN_LIFT_TICKS;
  const dist = pointDistance(fromEnd, toStart);
  if (dist <= PACED_CHAIN_DISTANCE_PX) return 0;
  const travel = Math.ceil((dist * TICKS_PER_SECOND) / PACE_CEILING_PX_PER_SECOND);
  return Math.max(PACED_MIN_LIFT_TICKS, travel);
}

/**
 * Shortest drawing ticks for one live stroke at the pace ceiling (one-tick floor).
 * @param {number} lengthPx
 */
export function pacedStrokeMinimumTicks(lengthPx) {
  if (!(lengthPx > 0)) return 1;
  return Math.max(1, Math.ceil((lengthPx * TICKS_PER_SECOND) / PACE_CEILING_PX_PER_SECOND));
}

/**
 * Per-stroke and per-gap minimums for a paced sequence.
 * @param {ReadonlyArray<StrokeShareInput>} strokes
 * @returns {{
 *   strokeMins: number[],
 *   liftMins: number[],
 *   minimumTicks: number,
 * }}
 */
export function pacedSequenceMinimums(strokes) {
  const n = strokes.length;
  /** @type {number[]} */
  const strokeMins = strokes.map((stroke) => (
    stroke.zeroTime ? 0 : pacedStrokeMinimumTicks(stroke.lengthPx)
  ));
  /** @type {number[]} */
  const liftMins = [];
  for (let i = 0; i < n - 1; i += 1) {
    const from = strokes[i];
    const to = strokes[i + 1];
    // Skip lifts into or out of a zero-time stroke that shares a point with its
    // neighbour only when both ends are known; otherwise keep the geometry rule.
    liftMins.push(pacedLiftTicks(from.end, to.start));
  }
  const minimumTicks = strokeMins.reduce((sum, ticks) => sum + ticks, 0)
    + liftMins.reduce((sum, ticks) => sum + ticks, 0);
  return { strokeMins, liftMins, minimumTicks };
}

/**
 * Per-object ink length and seconds needed at the pace ceiling (including the
 * lift that precedes the object's first stroke when it follows another object).
 * @param {ReadonlyArray<StrokeShareInput>} strokes
 * @returns {PacedObjectNeed[]}
 */
export function pacedObjectNeeds(strokes) {
  const { strokeMins, liftMins } = pacedSequenceMinimums(strokes);
  /** @type {Map<string, { lengthPx: number, minimumTicks: number }>} */
  const byLayer = new Map();
  for (let i = 0; i < strokes.length; i += 1) {
    const stroke = strokes[i];
    const layerId = stroke.layerId ?? `stroke_${i}`;
    let entry = byLayer.get(layerId);
    if (!entry) {
      entry = { lengthPx: 0, minimumTicks: 0 };
      byLayer.set(layerId, entry);
    }
    if (!stroke.zeroTime) entry.lengthPx += stroke.lengthPx;
    entry.minimumTicks += strokeMins[i];
    // Attribute the preceding lift to the stroke that starts after it (internal
    // or between objects).
    if (i > 0) entry.minimumTicks += liftMins[i - 1];
  }
  return [...byLayer.entries()].map(([layerId, entry]) => ({
    layerId,
    lengthPx: entry.lengthPx,
    minimumTicks: entry.minimumTicks,
    minimumSeconds: entry.minimumTicks / TICKS_PER_SECOND,
  }));
}

/**
 * Place strokes inside `durationTicks` at or under the pace ceiling with real lifts.
 * Extra time beyond the minimum slows live strokes (length × pass weight); lifts
 * stay at their travel minimums.
 *
 * @param {ReadonlyArray<StrokeShareInput>} strokes
 * @param {number} durationTicks
 * @returns {{
 *   ok: true,
 *   spans: Array<{ startTicks: number, endTicks: number }>,
 *   liftTicks: number[],
 * } | { ok: false, minimumTicks: number }}
 */
export function schedulePacedDrawing(strokes, durationTicks) {
  const n = strokes.length;
  const { strokeMins, liftMins, minimumTicks } = pacedSequenceMinimums(strokes);
  if (!Number.isInteger(durationTicks) || durationTicks < minimumTicks) {
    return { ok: false, minimumTicks };
  }
  if (n === 0) {
    return { ok: true, spans: [], liftTicks: [] };
  }

  const extra = durationTicks - minimumTicks;
  const weights = strokeShareWeights(strokes);
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  /** @type {number[]} */
  let extras;
  if (extra === 0) {
    extras = new Array(n).fill(0);
  } else if (weightSum > 0) {
    extras = apportion(weights, extra);
  } else {
    // No live strokes to slow: keep zero-time spans and pad after the last lift
    // by stretching the final lift (or a trailing gap encoded as a zero span).
    extras = new Array(n).fill(0);
  }
  const strokeTicks = strokeMins.map((min, i) => min + extras[i]);
  // When there were no live weights, put leftover ticks after the sequence by
  // extending the last stroke's end without drawing (zero-time already ended).
  let leftover = weightSum > 0 ? 0 : extra;

  /** @type {Array<{ startTicks: number, endTicks: number }>} */
  const spans = [];
  let cursor = 0;
  for (let i = 0; i < n; i += 1) {
    const startTicks = cursor;
    const endTicks = cursor + strokeTicks[i];
    spans.push({ startTicks, endTicks });
    cursor = endTicks;
    if (i < n - 1) cursor += liftMins[i];
  }
  if (leftover > 0 && spans.length > 0) {
    const last = spans[spans.length - 1];
    last.endTicks += leftover;
    cursor += leftover;
  }
  return { ok: true, spans, liftTicks: liftMins };
}

/**
 * Choose the paced drawing duration inside a narration window.
 * @param {number} windowTicks
 * @param {number} minimumTicks
 * @returns {{ ok: true, drawingTicks: number } | { ok: false, maxDrawingTicks: number }}
 */
export function pacedDrawingBudget(windowTicks, minimumTicks) {
  if (!Number.isInteger(windowTicks) || windowTicks <= 0) {
    return { ok: false, maxDrawingTicks: 0 };
  }
  const maxDrawingTicks = Math.floor(PACED_DRAWING_SHARE_MAX * windowTicks);
  if (minimumTicks > maxDrawingTicks) {
    return { ok: false, maxDrawingTicks };
  }
  const minBand = Math.ceil(PACED_DRAWING_SHARE_MIN * windowTicks);
  const drawingTicks = Math.max(minimumTicks, minBand);
  return { ok: true, drawingTicks: Math.min(drawingTicks, maxDrawingTicks) };
}
