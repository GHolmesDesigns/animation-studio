// @ts-check
// Approved-cut reference (C069, C092). Read only: it never sets a result.
//
// A segment runs from one scene break to the next. A break is a blank-page run
// (C069) or the first frame where a finished picture starts to go and a different
// picture replaces it (C092): a wipe, a cut, or a fade. The first segment starts
// at frame 0 when the video does not open on a blank page. A hold that only adds
// ink does not split a scene. A segment's finished picture is the last steady
// frame before its break, matched to the scene stills by gain: the SSIM against
// a still minus the SSIM a blank page scores against that still, both on the
// 240×135 grid with each cell averaged. The best gain must beat the runner-up
// by REFERENCE_MATCH_MARGIN; otherwise, and when two segments match one still,
// the segment is listed and not used. Each segment also gets the Wave 3 motion
// measures, as a baseline beside the production's.

import { countDarkPixels, detectBlankRuns } from './blank-runs.js';
import { meanSsim, scaleRgbNearest } from './ssim.js';
import {
  BLANK_ANALYSIS_HEIGHT,
  BLANK_ANALYSIS_WIDTH,
  BLANK_MAX_INK_PIXELS,
  BLANK_MIN_RUN_FRAMES,
  REFERENCE_CONTENT_STEADY_SSIM,
  REFERENCE_DEPARTURE_COLUMN_LUMA,
  REFERENCE_FADE_LUMA,
  REFERENCE_GLOBAL_DARKEN_SHARE,
  REFERENCE_LIGHTER_SHARE_MAX,
  REFERENCE_MATCH_HEIGHT,
  REFERENCE_MATCH_MARGIN,
  REFERENCE_MATCH_WIDTH,
  REFERENCE_PICTURE_NOISE_LUMA,
  REFERENCE_SAME_PICTURE_SSIM,
  REFERENCE_STEADY_FRAMES,
  REFERENCE_STEADY_TOLERANCE,
} from './targets.js';
import { analyzeFrame, summarizeSceneVideo } from './video-metrics.js';

/**
 * @typedef {import('./blank-runs.js').BlankRun} BlankRun
 * @typedef {import('./video-metrics.js').HandFrame} HandFrame
 * @typedef {{ frame: number, rgb: Buffer }} SteadyFrame
 * @typedef {{ sceneId: string, width: number, height: number, rgb: Uint8Array }} CandidateStill
 * @typedef {{
 *   drawingShare: number,
 *   holdSeconds: number,
 *   longestStallSeconds: number,
 *   handOnScreenShare: number,
 *   medianHandHeightShare: number | null,
 *   handCentroidSpeedP50: number | null,
 *   handCentroidSpeedP90: number | null,
 * }} BaselineMeasures
 * @typedef {'matched' | 'no-clear-match' | 'no-steady-picture' | 'too-few-stills' | 'still-matched-more-than-once'} SegmentReason
 * @typedef {'video-start' | 'blank-run' | 'picture-change'} SegmentBegan
 * @typedef {{
 *   index: number,
 *   began: SegmentBegan,
 *   startFrame: number,
 *   endFrame: number,
 *   blankStartFrame: number | null,
 *   blankEndFrame: number | null,
 *   finalFrame: number | null,
 *   match: string | null,
 *   reason: SegmentReason,
 *   margin: number | null,
 *   candidates: Array<{ scene: string, ssim: number, gain: number }>,
 *   measures: BaselineMeasures,
 * }} ReferenceSegment
 * @typedef {{
 *   id: string,
 *   segment: number | null,
 *   referenceStartFrame: number | null,
 *   productionStartFrame: number,
 *   differenceFrames: number | null,
 *   note: string | null,
 *   referenceMeasures: BaselineMeasures | null,
 * }} ReferenceSceneRow
 */

/** How many candidates each segment lists. */
const CANDIDATES_LISTED = 3;

/** @param {number} v */
const finiteOrNull = (v) => (Number.isFinite(v) ? v : null);

/**
 * Grayscale on the matching grid, each cell the mean luma of the source pixels
 * it covers (at least one).
 * @param {Uint8Array | Buffer} rgb
 * @param {number} width
 * @param {number} height
 * @returns {Float64Array}
 */
export function matchGridLuma(rgb, width, height) {
  const w = REFERENCE_MATCH_WIDTH;
  const h = REFERENCE_MATCH_HEIGHT;
  const out = new Float64Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.floor((y * height) / h);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / h));
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.floor((x * width) / w);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / w));
      let sum = 0;
      for (let yy = y0; yy < y1; yy += 1) {
        for (let xx = x0; xx < x1; xx += 1) {
          const i = (yy * width + xx) * 3;
          sum += 0.299 * rgb[i] + 0.587 * rgb[i + 1] + 0.114 * rgb[i + 2];
        }
      }
      out[y * w + x] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

/** @param {Float64Array} a @param {Float64Array} b */
const gridSsim = (a, b) => meanSsim(a, b, REFERENCE_MATCH_WIDTH, REFERENCE_MATCH_HEIGHT);

/**
 * True when frame `f` is a steady, non-blank picture: its dark count is at
 * least the blank cap and the counts of the REFERENCE_STEADY_FRAMES frames
 * ending at `f` all lie within REFERENCE_STEADY_TOLERANCE of it.
 * @param {ReadonlyArray<number>} dark
 * @param {number} f
 */
export function isSteadyFrame(dark, f) {
  const d = dark[f];
  if (d === undefined || d < BLANK_MAX_INK_PIXELS) return false;
  const first = f - REFERENCE_STEADY_FRAMES + 1;
  if (first < 0) return false;
  const tol = REFERENCE_STEADY_TOLERANCE * d;
  for (let j = first; j <= f; j += 1) {
    if (Math.abs(dark[j] - d) > tol) return false;
  }
  return true;
}

/**
 * @param {number} startFrame
 * @param {BlankRun | null} blank
 * @returns {SegmentBegan}
 */
function segmentBegan(startFrame, blank) {
  if (blank) return 'blank-run';
  if (startFrame === 0) return 'video-start';
  return 'picture-change';
}

/**
 * @param {Float64Array} earlier
 * @param {Float64Array} later
 */
function pictureDelta(earlier, later) {
  const w = REFERENCE_MATCH_WIDTH;
  const h = REFERENCE_MATCH_HEIGHT;
  const n = w * h;
  let lighter = 0;
  let darker = 0;
  let sumEarlier = 0;
  let sumLater = 0;
  const columnLighten = new Float64Array(w);
  for (let i = 0; i < n; i += 1) {
    const d = later[i] - earlier[i];
    sumEarlier += earlier[i];
    sumLater += later[i];
    if (d > REFERENCE_PICTURE_NOISE_LUMA) {
      lighter += 1;
      columnLighten[i % w] += d;
    } else if (-d > REFERENCE_PICTURE_NOISE_LUMA) {
      darker += 1;
    }
  }
  let maxColumnLighten = 0;
  for (let x = 0; x < w; x += 1) {
    const mean = columnLighten[x] / h;
    if (mean > maxColumnLighten) maxColumnLighten = mean;
  }
  return {
    lighterShare: lighter / n,
    darkerShare: darker / n,
    meanDrop: (sumEarlier - sumLater) / n,
    maxColumnLighten,
    ssim: gridSsim(earlier, later),
  };
}

/** @param {ReturnType<typeof pictureDelta>} delta */
function hasDeparted(delta) {
  if (delta.maxColumnLighten >= REFERENCE_DEPARTURE_COLUMN_LUMA) return true;
  return delta.meanDrop >= REFERENCE_FADE_LUMA && delta.darkerShare >= REFERENCE_GLOBAL_DARKEN_SHARE;
}

/** @param {ReturnType<typeof pictureDelta>} delta */
function sameFinishedPicture(delta) {
  const faded = delta.meanDrop >= REFERENCE_FADE_LUMA
    && delta.darkerShare >= REFERENCE_GLOBAL_DARKEN_SHARE
    && delta.ssim < REFERENCE_SAME_PICTURE_SSIM;
  if (faded) return false;
  if (delta.lighterShare <= REFERENCE_LIGHTER_SHARE_MAX && delta.maxColumnLighten < REFERENCE_DEPARTURE_COLUMN_LUMA) {
    return true;
  }
  return delta.ssim >= REFERENCE_SAME_PICTURE_SSIM;
}

/**
 * Segments between blank-run starts. The first runs from frame 0 when the
 * video does not open on a blank page.
 * @param {ReadonlyArray<BlankRun>} blanks
 * @param {number} frameCount
 * @returns {Array<{ startFrame: number, endFrame: number, blank: BlankRun | null }>}
 */
export function referenceSegments(blanks, frameCount) {
  /** @type {Array<{ startFrame: number, endFrame: number, blank: BlankRun | null }>} */
  const segments = [];
  if (blanks.length === 0 || blanks[0].startFrame > 0) {
    segments.push({ startFrame: 0, endFrame: blanks.length > 0 ? blanks[0].startFrame : frameCount, blank: null });
  }
  blanks.forEach((blank, k) => {
    segments.push({
      startFrame: blank.startFrame,
      endFrame: k + 1 < blanks.length ? blanks[k + 1].startFrame : frameCount,
      blank,
    });
  });
  return segments.filter((s) => s.endFrame > s.startFrame);
}

/**
 * Collect, frame by frame, what the reference needs: blank-detector dark
 * counts, the Wave 3 ink and hand readings, and the finished picture before
 * each break. One decode pass.
 * @param {{ width: number, height: number, analysisWidth: number, analysisHeight: number, analysisMargin: number }} size
 */
export function createReferenceTracker(size) {
  /** @type {number[]} */
  const dark = [];
  /** @type {number[]} */
  const ink = [];
  /** @type {HandFrame[]} */
  const hands = [];
  /** @type {SteadyFrame | null} */
  let lastSteady = null;
  let blankStreak = 0;
  /** The latest steady frame at the first frame of each blank stretch. @type {Map<number, SteadyFrame | null>} */
  const steadyAtBlankStart = new Map();
  /** Match grids of the latest REFERENCE_STEADY_FRAMES frames, oldest first. @type {Float64Array[]} */
  const recent = [];
  /** The settled picture of the scene now on screen. @type {{ frame: number, rgb: Buffer, grid: Float64Array } | null} */
  let anchor = null;
  /** First frame the anchor picture started to go, until the next picture settles or the scene continues. */
  let departureFrame = /** @type {number | null} */ (null);
  /** A blank run has cleared the anchor, so the next picture is the next blank segment, not a picture-change. */
  let blankSinceAnchor = false;
  /** Confirmed picture-change starts. @type {Array<{ frame: number, finalFrame: number, finalRgb: Buffer }>} */
  const pictureChanges = [];
  return {
    /** @param {number} frameIndex @param {Buffer} rgb */
    push(frameIndex, rgb) {
      const blankSmall = scaleRgbNearest(rgb, size.width, size.height, BLANK_ANALYSIS_WIDTH, BLANK_ANALYSIS_HEIGHT);
      const d = countDarkPixels(blankSmall, BLANK_ANALYSIS_WIDTH, BLANK_ANALYSIS_HEIGHT, 'rgb');
      dark.push(d);
      const small = scaleRgbNearest(rgb, size.width, size.height, size.analysisWidth, size.analysisHeight);
      const local = analyzeFrame(small, size.analysisWidth, size.analysisHeight, size.analysisMargin);
      ink.push(local.ink);
      hands.push(local.hand);
      const grid = matchGridLuma(rgb, size.width, size.height);
      recent.push(grid);
      if (recent.length > REFERENCE_STEADY_FRAMES) recent.shift();
      if (d < BLANK_MAX_INK_PIXELS) {
        if (blankStreak === 0) steadyAtBlankStart.set(frameIndex, lastSteady);
        blankStreak += 1;
        if (blankStreak >= BLANK_MIN_RUN_FRAMES) blankSinceAnchor = true;
        return;
      }
      // A flash too short to be a blank run keeps nothing.
      if (blankStreak > 0 && blankStreak < BLANK_MIN_RUN_FRAMES) steadyAtBlankStart.delete(frameIndex - blankStreak);
      blankStreak = 0;
      const steady = isSteadyFrame(dark, frameIndex);
      if (steady) lastSteady = { frame: frameIndex, rgb: Buffer.from(rgb) };
      const stable = steady
        && recent.length >= REFERENCE_STEADY_FRAMES
        && gridSsim(grid, /** @type {Float64Array} */ (recent[0])) >= REFERENCE_CONTENT_STEADY_SSIM;
      if (!anchor) {
        if (steady) anchor = { frame: frameIndex, rgb: Buffer.from(rgb), grid };
        return;
      }
      const delta = pictureDelta(anchor.grid, grid);
      if (hasDeparted(delta) && departureFrame === null) departureFrame = frameIndex;
      if (!stable) return;
      if (blankSinceAnchor) {
        anchor = { frame: frameIndex, rgb: Buffer.from(rgb), grid };
        departureFrame = null;
        blankSinceAnchor = false;
        return;
      }
      // A hold that only adds ink, or the same picture after a one-frame spike, stays one scene.
      if (sameFinishedPicture(delta) && !hasDeparted(delta)) {
        anchor = { frame: frameIndex, rgb: Buffer.from(rgb), grid };
        departureFrame = null;
        return;
      }
      if (departureFrame !== null && !sameFinishedPicture(delta)) {
        pictureChanges.push({ frame: departureFrame, finalFrame: anchor.frame, finalRgb: anchor.rgb });
        anchor = { frame: frameIndex, rgb: Buffer.from(rgb), grid };
        departureFrame = null;
      }
    },
    finish() {
      return { dark, ink, hands, steadyAtBlankStart, lastSteady, pictureChanges };
    },
  };
}

/**
 * Rank the candidate stills for one finished picture and decide the match.
 * @param {ReadonlyArray<{ scene: string, ssim: number, gain: number }>} scored in scene order
 * @returns {{ match: string | null, reason: SegmentReason, margin: number | null, candidates: Array<{ scene: string, ssim: number, gain: number }> }}
 */
export function decideMatch(scored) {
  const ranked = [...scored].sort((a, b) => b.gain - a.gain);
  const candidates = ranked.slice(0, CANDIDATES_LISTED);
  if (ranked.length < 2) return { match: null, reason: 'too-few-stills', margin: null, candidates };
  const margin = ranked[0].gain - ranked[1].gain;
  return margin >= REFERENCE_MATCH_MARGIN
    ? { match: ranked[0].scene, reason: 'matched', margin, candidates }
    : { match: null, reason: 'no-clear-match', margin, candidates };
}

/**
 * Build the reference block from a finished tracker.
 * @param {{
 *   tracked: ReturnType<ReturnType<typeof createReferenceTracker>['finish']>,
 *   width: number,
 *   height: number,
 *   analysisWidth: number,
 *   analysisHeight: number,
 *   stills: ReadonlyArray<CandidateStill>,
 *   scenes: ReadonlyArray<{ id: string, startFrame: number }>,
 * }} args
 */
export function summarizeReference(args) {
  const { tracked } = args;
  const frameCount = tracked.dark.length;
  const blankRuns = detectBlankRuns(tracked.dark);
  const white = matchGridLuma(Buffer.alloc(args.width * args.height * 3, 255), args.width, args.height);
  const stillGrids = new Map(args.stills.map((s) => [s.sceneId, matchGridLuma(s.rgb, s.width, s.height)]));
  // What an empty page already scores against each still.
  const blankScore = new Map(args.stills.map((s) => [s.sceneId, gridSsim(white, /** @type {Float64Array} */ (stillGrids.get(s.sceneId)))]));

  /** @type {Array<{ startFrame: number, endFrame: number, blank: BlankRun | null, closedBy: { frame: number, finalFrame: number, finalRgb: Buffer } | null }>} */
  const pieces = [];
  for (const seg of referenceSegments(blankRuns, frameCount)) {
    const cuts = tracked.pictureChanges.filter((c) => c.frame > seg.startFrame && c.frame < seg.endFrame);
    const bounds = [seg.startFrame, ...cuts.map((c) => c.frame), seg.endFrame];
    for (let i = 0; i < bounds.length - 1; i += 1) {
      pieces.push({
        startFrame: bounds[i],
        endFrame: bounds[i + 1],
        blank: i === 0 ? seg.blank : null,
        closedBy: i < cuts.length ? cuts[i] : null,
      });
    }
  }

  /** @type {ReferenceSegment[]} */
  const segments = pieces.map((seg, index) => {
    const looked = seg.closedBy && seg.closedBy.finalFrame >= seg.startFrame && seg.closedBy.finalFrame < seg.endFrame
      ? { frame: seg.closedBy.finalFrame, rgb: seg.closedBy.finalRgb }
      : (seg.endFrame < frameCount ? tracked.steadyAtBlankStart.get(seg.endFrame) ?? null : tracked.lastSteady);
    const final = looked && looked.frame >= seg.startFrame && looked.frame < seg.endFrame ? looked : null;
    const video = summarizeSceneVideo(
      tracked.ink.slice(seg.startFrame, seg.endFrame),
      tracked.hands.slice(seg.startFrame, seg.endFrame),
      args.analysisWidth,
      args.analysisHeight,
    );
    /** @type {BaselineMeasures} */
    const measures = {
      drawingShare: video.drawingShare,
      holdSeconds: video.holdSeconds,
      longestStallSeconds: video.longestStallSeconds,
      handOnScreenShare: video.handOnScreenShare,
      medianHandHeightShare: finiteOrNull(video.medianHandHeightShare),
      handCentroidSpeedP50: finiteOrNull(video.handCentroidSpeedP50),
      handCentroidSpeedP90: finiteOrNull(video.handCentroidSpeedP90),
    };
    const base = {
      index,
      began: segmentBegan(seg.startFrame, seg.blank),
      startFrame: seg.startFrame,
      endFrame: seg.endFrame,
      blankStartFrame: seg.blank ? seg.blank.startFrame : null,
      blankEndFrame: seg.blank ? seg.blank.endFrame : null,
      finalFrame: final ? final.frame : null,
      measures,
    };
    if (!final) return { ...base, match: null, reason: /** @type {SegmentReason} */ ('no-steady-picture'), margin: null, candidates: [] };
    const grid = matchGridLuma(final.rgb, args.width, args.height);
    const scored = args.stills.map((s) => {
      const ssim = gridSsim(grid, /** @type {Float64Array} */ (stillGrids.get(s.sceneId)));
      return { scene: s.sceneId, ssim, gain: ssim - /** @type {number} */ (blankScore.get(s.sceneId)) };
    });
    return { ...base, ...decideMatch(scored) };
  });

  // A still that two segments match is listed, and neither segment is used.
  /** @type {Map<string, number[]>} */
  const bySceneId = new Map();
  for (const seg of segments) {
    if (seg.match === null) continue;
    bySceneId.set(seg.match, [...(bySceneId.get(seg.match) ?? []), seg.index]);
  }
  const stillsMatchedMoreThanOnce = [...bySceneId.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([scene, list]) => ({ scene, segments: list }));
  for (const { segments: list } of stillsMatchedMoreThanOnce) {
    for (const i of list) segments[i].reason = 'still-matched-more-than-once';
  }

  /** @type {ReferenceSceneRow[]} */
  const scenes = args.scenes.map((scene) => {
    const list = bySceneId.get(scene.id) ?? [];
    const hasStill = args.stills.some((s) => s.sceneId === scene.id);
    if (list.length === 1) {
      const seg = segments[list[0]];
      return {
        id: scene.id,
        segment: seg.index,
        referenceStartFrame: seg.startFrame,
        productionStartFrame: scene.startFrame,
        differenceFrames: scene.startFrame - seg.startFrame,
        note: null,
        referenceMeasures: seg.measures,
      };
    }
    return {
      id: scene.id,
      segment: null,
      referenceStartFrame: null,
      productionStartFrame: scene.startFrame,
      differenceFrames: null,
      note: !hasStill
        ? 'this scene has no still to match'
        : (list.length === 0 ? 'no reference segment matched this scene\'s still' : `segments ${list.join(' and ')} both matched this scene's still`),
      referenceMeasures: null,
    };
  });

  return {
    frameCount,
    blankRuns,
    rule: {
      steadyFrames: REFERENCE_STEADY_FRAMES,
      steadyTolerance: REFERENCE_STEADY_TOLERANCE,
      matchWidth: REFERENCE_MATCH_WIDTH,
      matchHeight: REFERENCE_MATCH_HEIGHT,
      matchMargin: REFERENCE_MATCH_MARGIN,
      pictureNoiseLuma: REFERENCE_PICTURE_NOISE_LUMA,
      departureColumnLuma: REFERENCE_DEPARTURE_COLUMN_LUMA,
      lighterShareMax: REFERENCE_LIGHTER_SHARE_MAX,
      fadeLuma: REFERENCE_FADE_LUMA,
      globalDarkenShare: REFERENCE_GLOBAL_DARKEN_SHARE,
      samePictureSsim: REFERENCE_SAME_PICTURE_SSIM,
      contentSteadySsim: REFERENCE_CONTENT_STEADY_SSIM,
    },
    segments,
    unmatchedSegments: segments.filter((s) => s.match === null).map((s) => s.index),
    stillsMatchedMoreThanOnce,
    unmatchedScenes: scenes.filter((s) => s.segment === null).map((s) => s.id),
    scenes,
  };
}
