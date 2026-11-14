// @ts-check
// Per-object reveal starts from video frames and gap scoring vs targets.

import { buildHandMask } from './skin.js';
import { pixelRevealed } from './object-pixels.js';
import {
  FPS,
  OBJECT_HAND_MARGIN_PX,
  OBJECT_MIN_MEASURED_PIXELS,
  OBJECT_START_GATE_FRAMES,
  OBJECT_START_SHARE,
} from './targets.js';

/**
 * @typedef {{
 *   layerId: string,
 *   name: string,
 *   pixels: number[],
 *   measuredPixelCount: number,
 * }} ObjectPixelSet
 *
 * @typedef {{
 *   layerId: string,
 *   name: string,
 *   measuredPixelCount: number,
 *   tooSmall: boolean,
 *   startFrame: number | null,
 *   halfFrame: number | null,
 *   doneFrame: number | null,
 *   finalShare: number,
 * }} ObjectVideoStart
 *
 * @typedef {{
 *   layerId: string,
 *   name: string,
 *   targetStartFrame: number | null,
 *   videoStartFrame: number | null,
 *   timelineStartFrame: number | null,
 *   gapFrames: number | null,
 *   result: 'pass' | 'fail' | 'na',
 *   note?: string,
 *   tooSmall?: boolean,
 *   gated: boolean,
 * }} ObjectStartRow
 */

/**
 * Accumulate per-object reveal shares for one analysis frame.
 * @param {Uint8Array | Buffer} frameRgb
 * @param {Uint8Array | Buffer} refRgb
 * @param {number} width
 * @param {number} height
 * @param {ReadonlyArray<ObjectPixelSet>} sets
 * @param {Uint8Array} handMask
 * @returns {number[]} reveal share 0–1 per set (NaN when no measurable pixels)
 */
export function frameObjectShares(frameRgb, refRgb, width, height, sets, handMask) {
  return sets.map((set) => {
    let seen = 0;
    let hit = 0;
    for (const gi of set.pixels) {
      if (handMask[gi]) continue;
      seen += 1;
      const p = gi * 3;
      if (pixelRevealed(frameRgb, p, refRgb, p)) hit += 1;
    }
    return seen > 0 ? hit / seen : Number.NaN;
  });
}

/**
 * Replace each sample with the min of itself and the next four frames so brief
 * compression spikes cannot lock the 5% start.
 * @param {ReadonlyArray<number>} curve
 * @param {number} [span]
 * @returns {number[]}
 */
export function sustainRevealCurve(curve, span = 5) {
  const out = curve.map((v) => (Number.isFinite(v) ? v : 0));
  for (let i = 0; i < out.length; i += 1) {
    let min = out[i];
    for (let k = 1; k < span; k += 1) {
      const v = i + k < out.length ? out[i + k] : min;
      if (v < min) min = v;
    }
    out[i] = min;
  }
  return out;
}

/**
 * 5%/50%/90% frames from a reveal curve. Half and done use a forward cumulative
 * max. Start walks back from half on the sustained curve so an early spike that
 * never reaches half cannot set the onset.
 *
 * @param {ReadonlyArray<number>} raw
 * @param {number} peak
 * @returns {{ start: number | null, half: number | null, done: number | null }}
 */
export function onsetFramesFromCurve(raw, peak) {
  if (peak <= 0) return { start: null, half: null, done: null };
  const sustained = sustainRevealCurve(raw);
  let run = 0;
  let half = null;
  let done = null;
  for (let i = 0; i < raw.length; i += 1) {
    const v = Number.isFinite(raw[i]) ? raw[i] : 0;
    run = Math.max(run, v);
    const rel = run / peak;
    if (half === null && rel >= 0.5) half = i;
    if (done === null && rel >= 0.9) done = i;
  }
  if (half === null) return { start: null, half: null, done };
  const thr = OBJECT_START_SHARE * peak;
  let start = half;
  while (start > 0 && sustained[start - 1] >= thr) start -= 1;
  // If the sustained walk never rose above the threshold, fall back to forward
  // cumulative max on the sustained curve.
  if (sustained[start] < thr) {
    let sRun = 0;
    start = null;
    for (let i = 0; i < sustained.length; i += 1) {
      sRun = Math.max(sRun, sustained[i]);
      if (sRun >= thr) {
        start = i;
        break;
      }
    }
  }
  return { start, half, done };
}

/**
 * Turn per-frame reveal shares into 5% / 50% / 90% absolute start frames.
 * Shares are scene-local in `curves`; `measureStartFrame` converts to absolute.
 *
 * @param {ReadonlyArray<ObjectPixelSet>} sets
 * @param {ReadonlyArray<ReadonlyArray<number>>} curves
 * @param {number} measureStartFrame
 * @param {{ minPixels?: number }} [opts]
 * @returns {ObjectVideoStart[]}
 */
export function summarizeObjectCurves(sets, curves, measureStartFrame, opts = {}) {
  const minPixels = opts.minPixels ?? OBJECT_MIN_MEASURED_PIXELS;
  return sets.map((set, li) => {
    const raw = curves[li] ?? [];
    let peak = 0;
    for (const v of raw) {
      if (Number.isFinite(v) && v > peak) peak = v;
    }
    if (set.measuredPixelCount < minPixels) {
      return {
        layerId: set.layerId,
        name: set.name,
        measuredPixelCount: set.measuredPixelCount,
        tooSmall: true,
        startFrame: null,
        halfFrame: null,
        doneFrame: null,
        finalShare: peak,
      };
    }
    const { start, half, done } = onsetFramesFromCurve(raw, peak);
    const abs = (f) => (f === null ? null : f + measureStartFrame);
    return {
      layerId: set.layerId,
      name: set.name,
      measuredPixelCount: set.measuredPixelCount,
      tooSmall: false,
      startFrame: abs(start),
      halfFrame: abs(half),
      doneFrame: abs(done),
      finalShare: peak,
    };
  });
}

/**
 * Build a hand mask for object-start analysis.
 * @param {Uint8Array | Buffer} rgb
 * @param {number} width
 * @param {number} height
 */
export function objectHandMask(rgb, width, height) {
  return buildHandMask(rgb, width, height, OBJECT_HAND_MARGIN_PX);
}

/**
 * Score each object against the approved start and optional timeline start.
 *
 * @param {ReadonlyArray<ObjectVideoStart>} videoStarts
 * @param {ReadonlyArray<{
 *   layerId?: string,
 *   name: string,
 *   approvedStartFrame: number | null,
 *   gated: boolean,
 *   ungatedReason?: string,
 * }>} targets
 * @param {ReadonlyArray<{ layerId: string, name: string, startFrame: number }> | null} timelineObjects
 * @param {{
 *   sceneNarrationStart: number,
 *   gateFrames?: number,
 * }} opts
 * @returns {ObjectStartRow[]}
 */
export function scoreObjectStarts(videoStarts, targets, timelineObjects, opts) {
  const gateFrames = opts.gateFrames ?? OBJECT_START_GATE_FRAMES;
  const timelineByName = new Map(
    (timelineObjects ?? []).map((o) => [o.name, o]),
  );
  const timelineById = new Map(
    (timelineObjects ?? []).map((o) => [o.layerId, o]),
  );
  const targetByName = new Map(targets.map((t) => [t.name, t]));

  /** @type {ObjectStartRow[]} */
  const rows = [];
  for (const video of videoStarts) {
    const target = targetByName.get(video.name);
    const timeline = timelineById.get(video.layerId) ?? timelineByName.get(video.name);
    const timelineAbs = timeline
      ? opts.sceneNarrationStart + timeline.startFrame
      : null;
    const approved = target?.approvedStartFrame ?? null;

    if (video.tooSmall) {
      rows.push({
        layerId: video.layerId,
        name: video.name,
        targetStartFrame: approved,
        videoStartFrame: null,
        timelineStartFrame: timelineAbs,
        gapFrames: null,
        result: 'na',
        note: target?.ungatedReason ?? 'too small to measure',
        tooSmall: true,
        gated: false,
      });
      continue;
    }

    const gated = target?.gated === true;
    const videoStart = video.startFrame;
    let gapFrames = null;
    /** @type {'pass' | 'fail' | 'na'} */
    let result = 'na';
    /** @type {string | undefined} */
    let note;

    if (!gated) {
      note = target?.ungatedReason ?? (target ? 'not gated' : 'no sync target');
      if (approved !== null && videoStart !== null) {
        gapFrames = videoStart - approved;
        result = Math.abs(gapFrames) <= gateFrames ? 'pass' : 'fail';
        if (result === 'fail') {
          const seconds = (Math.abs(gapFrames) / FPS).toFixed(1);
          const lag = gapFrames > 0
            ? `late by ${gapFrames} frames (${seconds} s)`
            : `early by ${-gapFrames} frames (${seconds} s)`;
          note = `${note} ${lag}`;
        }
      } else {
        result = 'na';
      }
    } else if (approved === null || videoStart === null) {
      result = 'fail';
      note = videoStart === null ? 'no video start' : 'missing approved start';
      gapFrames = null;
    } else {
      gapFrames = videoStart - approved;
      result = Math.abs(gapFrames) <= gateFrames ? 'pass' : 'fail';
      if (result === 'fail') {
        const seconds = (Math.abs(gapFrames) / FPS).toFixed(1);
        note = gapFrames > 0
          ? `late by ${gapFrames} frames (${seconds} s)`
          : `early by ${-gapFrames} frames (${seconds} s)`;
      }
    }

    rows.push({
      layerId: video.layerId,
      name: video.name,
      targetStartFrame: approved,
      videoStartFrame: videoStart,
      timelineStartFrame: timelineAbs,
      gapFrames,
      result,
      note,
      tooSmall: false,
      gated,
    });
  }

  // Stable order: by video start, then name.
  rows.sort((a, b) => {
    const af = a.videoStartFrame ?? a.timelineStartFrame ?? 1e9;
    const bf = b.videoStartFrame ?? b.timelineStartFrame ?? 1e9;
    if (af !== bf) return af - bf;
    return a.name.localeCompare(b.name) || a.layerId.localeCompare(b.layerId);
  });
  return rows;
}

/**
 * Latest absolute start among measured (not too-small) objects.
 * @param {ReadonlyArray<ObjectStartRow>} rows
 * @returns {number | null}
 */
export function latestObjectStartFrame(rows) {
  let latest = null;
  for (const row of rows) {
    if (row.tooSmall) continue;
    const f = row.videoStartFrame;
    if (f === null || f === undefined) continue;
    if (latest === null || f > latest) latest = f;
  }
  return latest;
}
