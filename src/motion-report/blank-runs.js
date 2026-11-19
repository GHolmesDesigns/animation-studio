// @ts-check
// Blank-page runs: stretches of near-empty frames that mark a page clear.

import {
  BLANK_INK_LUMA_MAX,
  BLANK_MAX_INK_PIXELS,
  BLANK_MIN_RUN_FRAMES,
  BLANK_SCENE_MAX_DISTANCE_FRAMES,
} from './targets.js';

/**
 * @typedef {{ startFrame: number, endFrame: number }} BlankRun
 */

/**
 * Count dark (ink-like) pixels in a grayscale or RGB frame at analysis size.
 * @param {Uint8Array | Buffer} pixels
 * @param {number} width
 * @param {number} height
 * @param {'gray' | 'rgb'} format
 */
export function countDarkPixels(pixels, width, height, format = 'rgb') {
  const n = width * height;
  let count = 0;
  if (format === 'gray') {
    for (let i = 0; i < n; i += 1) {
      if (pixels[i] < BLANK_INK_LUMA_MAX) count += 1;
    }
    return count;
  }
  for (let i = 0, p = 0; i < n; i += 1, p += 3) {
    const y = (77 * pixels[p] + 150 * pixels[p + 1] + 29 * pixels[p + 2]) >> 8;
    if (y < BLANK_INK_LUMA_MAX) count += 1;
  }
  return count;
}

/**
 * Find inclusive blank runs where dark-pixel count stays under the cap.
 * @param {ReadonlyArray<number>} darkPerFrame
 * @param {{ maxInk?: number, minRunFrames?: number }} [opts]
 * @returns {BlankRun[]}
 */
export function detectBlankRuns(darkPerFrame, opts = {}) {
  const maxInk = opts.maxInk ?? BLANK_MAX_INK_PIXELS;
  const minRun = opts.minRunFrames ?? BLANK_MIN_RUN_FRAMES;
  /** @type {BlankRun[]} */
  const runs = [];
  let start = null;
  for (let i = 0; i < darkPerFrame.length; i += 1) {
    if (darkPerFrame[i] < maxInk) {
      if (start === null) start = i;
    } else if (start !== null) {
      const end = i - 1;
      if (end - start + 1 >= minRun) runs.push({ startFrame: start, endFrame: end });
      start = null;
    }
  }
  if (start !== null) {
    const end = darkPerFrame.length - 1;
    if (end - start + 1 >= minRun) runs.push({ startFrame: start, endFrame: end });
  }
  return runs;
}

/**
 * Assign each scene a measurement window that starts on its page-clear blank.
 * Window start is the blank run whose start is nearest the scene's narration
 * start, when it is within `maxDistance` frames of it (C069); otherwise the
 * scene has no page clear of its own and its window starts at its own start.
 * Window end is the next blank's start (exclusive) or the next scene's start
 * or the video length, and never past the next scene's window start.
 *
 * @param {ReadonlyArray<{ id: string, startFrame: number, endFrame: number }>} scenes
 * @param {ReadonlyArray<BlankRun>} blanks
 * @param {number} frameCount
 * @param {number} [maxDistance]
 * @returns {Array<{
 *   id: string,
 *   narrationStartFrame: number,
 *   narrationEndFrame: number,
 *   measureStartFrame: number,
 *   measureEndFrame: number,
 *   blankStartFrame: number | null,
 *   blankEndFrame: number | null,
 * }>}
 */
export function measureWindowsFromBlanks(scenes, blanks, frameCount, maxDistance = BLANK_SCENE_MAX_DISTANCE_FRAMES) {
  const ordered = [...scenes].sort((a, b) => a.startFrame - b.startFrame);
  // Each scene's own page clear: the nearest blank run, if it is close enough.
  const paired = ordered.map((scene) => {
    let best = null;
    let bestDist = Infinity;
    for (const blank of blanks) {
      const dist = Math.abs(blank.startFrame - scene.startFrame);
      if (dist < bestDist) {
        bestDist = dist;
        best = blank;
      }
    }
    return bestDist <= maxDistance ? best : null;
  });
  const starts = ordered.map((scene, index) => paired[index]?.startFrame ?? scene.startFrame);
  return ordered.map((scene, index) => {
    const best = paired[index];
    const measureStart = starts[index];
    const nextBlank = blanks.find((b) => b.startFrame > measureStart);
    let measureEnd = nextBlank
      ? nextBlank.startFrame
      : (index + 1 < ordered.length ? ordered[index + 1].startFrame : frameCount);
    // A later scene with no page clear of its own starts a window of its own,
    // so this window stops there. With every scene on its own blank this never
    // moves the end: the next window starts on a later blank.
    const nextStart = starts.slice(index + 1).find((s) => s > measureStart);
    if (nextStart !== undefined) measureEnd = Math.min(measureEnd, nextStart);
    return {
      id: scene.id,
      narrationStartFrame: scene.startFrame,
      narrationEndFrame: scene.endFrame,
      measureStartFrame: measureStart,
      measureEndFrame: Math.max(measureStart + 1, measureEnd),
      blankStartFrame: best ? best.startFrame : null,
      blankEndFrame: best ? best.endFrame : null,
    };
  });
}
