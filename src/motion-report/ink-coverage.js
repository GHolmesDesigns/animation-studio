// @ts-check
import {
  DRAW_COVERAGE_END, DRAW_COVERAGE_START, FPS, INK_LUMA_MAX, STALL_COVERAGE_PP_PER_FRAME,
} from './targets.js';

/**
 * Count ink pixels: not hand-masked, and darker than near-white.
 * @param {Uint8Array | Buffer} rgb
 * @param {Uint8Array} handMask
 * @param {number} width
 * @param {number} height
 */
export function countInkPixels(rgb, handMask, width, height, inkLumaMax = INK_LUMA_MAX) {
  const n = width * height;
  let ink = 0;
  for (let i = 0, p = 0; i < n; i += 1, p += 3) {
    if (handMask[i]) continue;
    const y = (77 * rgb[p] + 150 * rgb[p + 1] + 29 * rgb[p + 2]) >> 8;
    if (y < inkLumaMax) ink += 1;
  }
  return ink;
}

/**
 * Coverage curve as share of the scene's fullest unmasked ink frame.
 * When `handFree` is provided, the denominator is the max ink among frames
 * with no hand (the card's "fullest frame without a hand").
 * Frames in an incoming scene wipe (decision 0064) set neither the fullest
 * frame nor the start or end of drawing (C100).
 * @param {ReadonlyArray<number>} inkPerFrame
 * @param {ReadonlyArray<boolean>} [handFree] true when that frame has no hand
 * @param {{ excludeLeadingFrames?: number }} [options]
 * @returns {number[]}
 */
export function coverageCurve(inkPerFrame, handFree, options = {}) {
  const exclude = Math.max(0, Math.min(
    options.excludeLeadingFrames ?? 0,
    inkPerFrame.length,
  ));
  let max = 0;
  for (let i = exclude; i < inkPerFrame.length; i += 1) {
    if (handFree && !handFree[i]) continue;
    if (inkPerFrame[i] > max) max = inkPerFrame[i];
  }
  if (max <= 0) {
    for (let i = exclude; i < inkPerFrame.length; i += 1) {
      if (inkPerFrame[i] > max) max = inkPerFrame[i];
    }
  }
  if (max <= 0) return inkPerFrame.map(() => 0);
  return inkPerFrame.map((v) => v / max);
}

/**
 * @param {ReadonlyArray<number>} coverage 0–1 per scene frame
 * @param {{ excludeLeadingFrames?: number }} [options]
 * @returns {{
 *   drawStartFrame: number,
 *   drawEndFrame: number,
 *   drawingFrames: number,
 *   holdFrames: number,
 *   drawingShare: number,
 *   holdSeconds: number,
 *   longestStallFrames: number,
 *   longestStallSeconds: number,
 *   stallStartFrame: number | null,
 *   stallEndFrame: number | null,
 * }}
 */
export function summarizeCoverage(coverage, options = {}) {
  const n = coverage.length;
  const exclude = Math.max(0, Math.min(options.excludeLeadingFrames ?? 0, n));
  if (n === 0) {
    return {
      drawStartFrame: 0,
      drawEndFrame: 0,
      drawingFrames: 0,
      holdFrames: 0,
      drawingShare: 0,
      holdSeconds: 0,
      longestStallFrames: 0,
      longestStallSeconds: 0,
      stallStartFrame: null,
      stallEndFrame: null,
    };
  }

  let drawStart = exclude;
  while (drawStart < n && coverage[drawStart] < DRAW_COVERAGE_START) drawStart += 1;
  let drawEnd = drawStart;
  while (drawEnd < n && coverage[drawEnd] < DRAW_COVERAGE_END) drawEnd += 1;
  if (drawEnd >= n) drawEnd = n - 1;

  const drawingFrames = Math.max(0, drawEnd - drawStart);
  const holdFrames = Math.max(0, n - 1 - drawEnd);
  const drawingShare = n > 0 ? drawingFrames / n : 0;

  let longest = 0;
  let longestStart = null;
  let longestEnd = null;
  let run = 0;
  let runStart = drawStart;
  const stallRise = STALL_COVERAGE_PP_PER_FRAME / 100;
  for (let i = drawStart + 1; i <= drawEnd; i += 1) {
    const rise = coverage[i] - coverage[i - 1];
    if (rise < stallRise) {
      if (run === 0) runStart = i - 1;
      run += 1;
      if (run > longest) {
        longest = run;
        longestStart = runStart;
        longestEnd = i;
      }
    } else {
      run = 0;
    }
  }

  return {
    drawStartFrame: drawStart,
    drawEndFrame: drawEnd,
    drawingFrames,
    holdFrames,
    drawingShare,
    holdSeconds: holdFrames / FPS,
    longestStallFrames: longest,
    longestStallSeconds: longest / FPS,
    stallStartFrame: longestStart,
    stallEndFrame: longestEnd,
  };
}

/**
 * Median of a numeric array. Empty → NaN.
 * @param {ReadonlyArray<number>} values
 */
export function median(values) {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Percentile with linear interpolation, p in 0–100.
 * @param {ReadonlyArray<number>} values
 * @param {number} p
 */
export function percentile(values, p) {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  if (lo === hi) return sorted[lo];
  const t = rank - lo;
  return sorted[lo] * (1 - t) + sorted[hi] * t;
}
