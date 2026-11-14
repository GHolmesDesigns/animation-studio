// @ts-check
// Second-pass video measure: blank runs → per-object 5%/50%/90% starts.

import { scaleRgbNearest } from './ssim.js';
import { countDarkPixels, detectBlankRuns, measureWindowsFromBlanks } from './blank-runs.js';
import {
  frameObjectShares, objectHandMask, summarizeObjectCurves,
} from './object-starts.js';
import {
  BLANK_ANALYSIS_HEIGHT,
  BLANK_ANALYSIS_WIDTH,
  OBJECT_ANALYSIS_WIDTH,
} from './targets.js';

/**
 * @typedef {{ code: string, message: string }} MotionError
 * @typedef {import('./object-pixels.js').ObjectPixelSet} ObjectPixelSet
 * @typedef {import('./object-starts.js').ObjectVideoStart} ObjectVideoStart
 * @typedef {import('./blank-runs.js').BlankRun} BlankRun
 */

/**
 * Collect blank-run dark counts while streaming full-resolution RGB frames.
 * Call from the primary decode pass.
 * @param {Uint8Array | Buffer} rgb
 * @param {number} width
 * @param {number} height
 * @param {number[]} darkPerFrame
 */
export function pushBlankSample(rgb, width, height, darkPerFrame) {
  const small = scaleRgbNearest(
    rgb,
    width,
    height,
    BLANK_ANALYSIS_WIDTH,
    BLANK_ANALYSIS_HEIGHT,
  );
  darkPerFrame.push(countDarkPixels(small, BLANK_ANALYSIS_WIDTH, BLANK_ANALYSIS_HEIGHT, 'rgb'));
}

/**
 * @param {ReadonlyArray<number>} darkPerFrame
 * @returns {BlankRun[]}
 */
export function blanksFromSamples(darkPerFrame) {
  return detectBlankRuns(darkPerFrame);
}

/**
 * Measure object starts for every scene from a second RGB decode.
 *
 * @param {{
 *   ffmpeg: string,
 *   videoPath: string,
 *   videoWidth: number,
 *   videoHeight: number,
 *   frameCount: number,
 *   scenes: ReadonlyArray<{ id: string, startFrame: number, endFrame: number }>,
 *   blanks: ReadonlyArray<BlankRun>,
 *   assetsByScene: Map<string, {
 *     analysisWidth: number,
 *     analysisHeight: number,
 *     referenceRgb: Uint8Array,
 *     pixelSets: ObjectPixelSet[],
 *   }>,
 *   streamRgbFrames: (
 *     ffmpeg: string,
 *     videoPath: string,
 *     width: number,
 *     height: number,
 *     onFrame: (frameIndex: number, rgb: Buffer) => void,
 *   ) => Promise<{ ok: true, frameCount: number } | { ok: false, errors: MotionError[] }>,
 * }} args
 * @returns {Promise<
 *   | {
 *     ok: true,
 *     blanks: BlankRun[],
 *     windows: ReturnType<typeof measureWindowsFromBlanks>,
 *     byScene: Map<string, ObjectVideoStart[]>,
 *   }
 *   | { ok: false, errors: MotionError[] }
 * >}
 */
export async function measureObjectStartsFromVideo(args) {
  const windows = measureWindowsFromBlanks(args.scenes, args.blanks, args.frameCount);
  /** @type {Map<string, { sets: ObjectPixelSet[], curves: number[][], ref: Uint8Array, w: number, h: number, measureStart: number }>} */
  const live = new Map();
  for (const win of windows) {
    const assets = args.assetsByScene.get(win.id);
    if (!assets) continue;
    live.set(win.id, {
      sets: assets.pixelSets,
      curves: assets.pixelSets.map(() => []),
      ref: assets.referenceRgb,
      w: assets.analysisWidth,
      h: assets.analysisHeight,
      measureStart: win.measureStartFrame,
    });
  }

  const decoded = await args.streamRgbFrames(
    args.ffmpeg,
    args.videoPath,
    args.videoWidth,
    args.videoHeight,
    (frameIndex, rgb) => {
      const win = windows.find(
        (w) => frameIndex >= w.measureStartFrame && frameIndex < w.measureEndFrame,
      );
      if (!win) return;
      const bucket = live.get(win.id);
      if (!bucket) return;
      const small = scaleRgbNearest(
        rgb,
        args.videoWidth,
        args.videoHeight,
        bucket.w,
        bucket.h,
      );
      const hand = objectHandMask(small, bucket.w, bucket.h);
      const shares = frameObjectShares(small, bucket.ref, bucket.w, bucket.h, bucket.sets, hand);
      for (let i = 0; i < shares.length; i += 1) {
        bucket.curves[i].push(shares[i]);
      }
    },
  );
  if (!decoded.ok) return decoded;

  /** @type {Map<string, ObjectVideoStart[]>} */
  const byScene = new Map();
  for (const win of windows) {
    const bucket = live.get(win.id);
    if (!bucket) {
      byScene.set(win.id, []);
      continue;
    }
    byScene.set(
      win.id,
      summarizeObjectCurves(bucket.sets, bucket.curves, bucket.measureStart),
    );
  }

  return {
    ok: true,
    blanks: [...args.blanks],
    windows,
    byScene,
  };
}

export { measureWindowsFromBlanks };
