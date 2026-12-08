// @ts-check
import { coverageCurve, median, percentile, summarizeCoverage } from './ink-coverage.js';
import { countInkPixels } from './ink-coverage.js';
import { buildHandMask, handGeometry } from './skin.js';
import { FPS, HAND_MASK_MARGIN_PX } from './targets.js';

/**
 * @typedef {{
 *   hasHand: boolean,
 *   centroidX: number | null,
 *   centroidY: number | null,
 *   heightShare: number | null,
 * }} HandFrame
 */

/**
 * Per-frame ink and hand stats for one RGB frame.
 * @param {Uint8Array | Buffer} rgb
 * @param {number} width
 * @param {number} height
 * @param {number} [marginPx]
 */
export function analyzeFrame(rgb, width, height, marginPx = HAND_MASK_MARGIN_PX, inkLumaMax) {
  // Dilated mask hides the hand from ink coverage; geometry uses the core skin
  // mask so height is the hand itself, not the margin halo.
  const mask = buildHandMask(rgb, width, height, marginPx);
  const core = buildHandMask(rgb, width, height, 0);
  const ink = countInkPixels(rgb, mask, width, height, inkLumaMax);
  const geo = handGeometry(core, width, height);
  /** @type {HandFrame} */
  const hand = geo === null
    ? { hasHand: false, centroidX: null, centroidY: null, heightShare: null }
    : {
      hasHand: true,
      centroidX: geo.centroidX,
      centroidY: geo.centroidY,
      heightShare: geo.heightPx / height,
    };
  return { ink, hand };
}

/**
 * Scale hand centroid speeds from analysis resolution to 1080p vertical.
 * @param {number} speedAtAnalysis
 * @param {number} analysisHeight
 */
export function scaleSpeedTo1080(speedAtAnalysis, analysisHeight) {
  if (analysisHeight <= 0) return speedAtAnalysis;
  return speedAtAnalysis * (1080 / analysisHeight);
}

/**
 * @param {ReadonlyArray<HandFrame>} hands one entry per scene frame
 * @param {number} drawStartFrame scene-local
 * @param {number} drawEndFrame scene-local
 * @param {number} height
 */
export function summarizeHand(hands, drawStartFrame, drawEndFrame, height) {
  /** @type {HandFrame[]} */
  const drawing = [];
  for (let i = drawStartFrame; i <= drawEndFrame && i < hands.length; i += 1) {
    drawing.push(hands[i]);
  }
  const withHand = drawing.filter((h) => h.hasHand);
  const handOnScreenShare = drawing.length === 0 ? 0 : withHand.length / drawing.length;
  const heights = withHand
    .map((h) => h.heightShare)
    .filter((v) => typeof v === 'number' && Number.isFinite(v));
  /** @type {number[]} */
  const speeds = [];
  let prev = null;
  for (const h of withHand) {
    if (h.centroidX === null || h.centroidY === null) {
      prev = null;
      continue;
    }
    if (prev !== null) {
      const dx = h.centroidX - prev.x;
      const dy = h.centroidY - prev.y;
      const raw = Math.sqrt(dx * dx + dy * dy) * FPS;
      speeds.push(scaleSpeedTo1080(raw, height));
    }
    prev = { x: h.centroidX, y: h.centroidY };
  }
  return {
    handOnScreenShare,
    medianHandHeightShare: median(heights),
    handCentroidSpeedSource: /** @type {const} */ ('handCentroid'),
    handCentroidSpeedP50: percentile(speeds, 50),
    handCentroidSpeedP90: percentile(speeds, 90),
  };
}

/**
 * Hand frames and median height for each object, from scene-local hand stats
 * and the pen windows on the project timeline. Frames in a window with no
 * skin blob are not counted. Objects with no pen window stay at zero frames.
 * @param {ReadonlyArray<HandFrame>} hands index is the scene-local frame
 * @param {ReadonlyArray<{ layerId: string, startFrame: number, endFrame: number }>} windows
 * @param {ReadonlyArray<{ layerId: string, name: string }>} objects listing order
 */
export function handHeightByObject(hands, windows, objects) {
  /** @type {Map<string, { name: string, heights: number[] }>} */
  const stats = new Map();
  for (const object of objects) {
    if (!stats.has(object.layerId)) {
      stats.set(object.layerId, { name: object.name, heights: [] });
    }
  }
  for (const window of windows) {
    if (!stats.has(window.layerId)) {
      stats.set(window.layerId, { name: window.layerId, heights: [] });
    }
    const row = /** @type {{ name: string, heights: number[] }} */ (stats.get(window.layerId));
    const end = Math.min(window.endFrame, hands.length);
    for (let frame = Math.max(0, window.startFrame); frame < end; frame += 1) {
      const hand = hands[frame];
      if (!hand?.hasHand || hand.heightShare === null || !Number.isFinite(hand.heightShare)) continue;
      row.heights.push(hand.heightShare);
    }
  }
  /** @type {string[]} */
  const order = [];
  for (const object of objects) {
    if (!order.includes(object.layerId)) order.push(object.layerId);
  }
  for (const layerId of stats.keys()) {
    if (!order.includes(layerId)) order.push(layerId);
  }
  return order.map((layerId) => {
    const row = /** @type {{ name: string, heights: number[] }} */ (stats.get(layerId));
    return {
      layerId,
      name: row.name,
      handFrames: row.heights.length,
      medianHandHeightShare: row.heights.length === 0 ? null : median(row.heights),
    };
  });
}

/**
 * @param {ReadonlyArray<number>} inkPerFrame
 * @param {ReadonlyArray<HandFrame>} hands
 * @param {number} width
 * @param {number} height
 * @param {{ incomingWipeFrames?: number }} [options]
 *   `incomingWipeFrames` is the export's scene-wipe length for this scene
 *   (decision 0064). Those frames set neither the fullest frame nor drawing
 *   start/end (C100). Omit or 0 for the first scene and for a video with no wipe.
 */
export function summarizeSceneVideo(inkPerFrame, hands, width, height, options = {}) {
  const excludeLeadingFrames = Math.max(0, options.incomingWipeFrames ?? 0);
  const handFree = hands.map((h) => !h.hasHand);
  const coverage = coverageCurve(inkPerFrame, handFree, { excludeLeadingFrames });
  const ink = summarizeCoverage(coverage, { excludeLeadingFrames });
  const hand = summarizeHand(hands, ink.drawStartFrame, ink.drawEndFrame, height);
  return {
    frameCount: inkPerFrame.length,
    width,
    height,
    coverage,
    ...ink,
    ...hand,
  };
}
