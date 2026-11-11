// @ts-check
// Object draw durations (decision record 0024).
//
// A duration is an integer tick count. Strokes of one object share it in
// proportion to path length. Pen lifts scale by the same ratio and may shrink
// to zero ticks when the window is tight. Nothing here reads a clock.

import {
  PEN_LIFT_TICKS, PEN_SPEED_PX_PER_SECOND, TICKS_PER_FRAME, TICKS_PER_SECOND,
} from '../scene/timeline.js';

/**
 * @param {number} strokeCount
 * @returns {number} shortest duration, in ticks: one tick per stroke (lifts may
 *   be zero when the window is that tight)
 */
export function minimumObjectTicks(strokeCount) {
  if (strokeCount <= 0) return 0;
  return strokeCount;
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
 * @param {ReadonlyArray<number>} lengthsPx stroke lengths in draw order
 * @param {number} durationTicks
 * @returns {{
 *   ok: true,
 *   spans: Array<{ startTicks: number, endTicks: number }>,
 *   liftTicks: number,
 * } | { ok: false, minimumTicks: number }}
 */
export function scheduleObjectDrawing(lengthsPx, durationTicks) {
  const n = lengthsPx.length;
  const minimumTicks = minimumObjectTicks(n);
  if (!Number.isInteger(durationTicks) || durationTicks < minimumTicks) {
    return { ok: false, minimumTicks };
  }
  if (n === 1) {
    return {
      ok: true,
      spans: [{ startTicks: 0, endTicks: durationTicks }],
      liftTicks: 0,
    };
  }

  const naturalStrokeTicks = lengthsPx.map((length) => (
    Math.max(TICKS_PER_FRAME, Math.round((length * TICKS_PER_SECOND) / PEN_SPEED_PX_PER_SECOND))
  ));
  const naturalTicks = naturalStrokeTicks.reduce((acc, ticks) => acc + ticks, 0)
    + (n - 1) * PEN_LIFT_TICKS;
  const scale = durationTicks / naturalTicks;
  const maxLift = Math.floor((durationTicks - n) / (n - 1));
  let liftTicks = Math.max(0, Math.round(PEN_LIFT_TICKS * scale));
  if (liftTicks > maxLift) liftTicks = maxLift;
  const strokeTicks = apportionAtLeast(
    lengthsPx,
    durationTicks - (n - 1) * liftTicks,
    lengthsPx.map(() => 1),
  );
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
