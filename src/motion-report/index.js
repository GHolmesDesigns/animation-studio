// @ts-check
export { GATES, FPS, scoreNumericGate } from './targets.js';
export {
  isSkinRgb, buildHandMask, handGeometry, dilateChebyshev, HAND_MIN_AREA_SHARE,
} from './skin.js';
export {
  countInkPixels, coverageCurve, summarizeCoverage, median, percentile,
} from './ink-coverage.js';
export { frameStillSsim, meanSsim, rgbToLuma, scaleRgbNearest } from './ssim.js';
export { finalInkDiff } from './final-ink.js';
export {
  analyzeSceneTimeline, analyzeProjectScene, liftAndJumpMetrics, scoreCharacterFirst,
  isCharacterLayer, objectPenWindows, penTipSpeedsPxPerSec,
} from './timeline-metrics.js';
export {
  analyzeFrame, handHeightByObject, summarizeSceneVideo, summarizeHand,
} from './video-metrics.js';
export { incomingWipeFramesForScene } from './scene-wipe.js';
export { parseSceneStarts } from './scenes.js';
export { scoreSceneGates, wave3Reading } from './gates.js';
export { stableStringify, formatMarkdown } from './format.js';
export { buildContactSheet, rgbToPng } from './contact-sheet.js';
export { runMotionReport, validateMotionReportInput } from './run-report.js';
export { resolveTools, probeVideo, streamRgbFrames } from './decode-video.js';
export {
  buildObjectPixelSets, colorDist, lumaRgb, pixelRevealed,
} from './object-pixels.js';
export {
  countDarkPixels, detectBlankRuns, measureWindowsFromBlanks,
} from './blank-runs.js';
export {
  frameObjectShares, latestObjectStartFrame, objectHandMask,
  onsetFramesFromCurve, scoreObjectStarts, summarizeObjectCurves,
  sustainRevealCurve,
} from './object-starts.js';
export {
  syncTargetsForScene, SYNC_POLICY, SYNC_TARGETS_BY_SCENE, SYNC_GATE_FRAMES,
  WHOLE_VIDEO_SYNC_POLICY,
} from './sync-targets.js';
export { wordAnchorsFromCues } from './word-anchors.js';
export {
  analyzePenBusy, anchoredGrading, penBusyFromTiles, penTiles, penWaitsFromRows,
} from './pen-waits.js';
export {
  OBJECT_EDGE_BAND_PX, OBJECT_MIN_MEASURED_PIXELS, OBJECT_START_GATE_FRAMES,
} from './targets.js';
export {
  createReferenceTracker, decideMatch, isSteadyFrame, matchGridLuma, referenceSegments, summarizeReference,
} from './reference.js';
export { sameSceneId, wholeVideoChecks } from './whole-video.js';
export {
  BLANK_SCENE_MAX_DISTANCE_FRAMES, REFERENCE_MATCH_HEIGHT, REFERENCE_MATCH_MARGIN, REFERENCE_MATCH_WIDTH, REFERENCE_STEADY_FRAMES,
  REFERENCE_MATCH_OVERLAP_MARGIN, REFERENCE_MATCH_SCALE_MIN, REFERENCE_MATCH_SCALE_MAX,
  REFERENCE_MATCH_SCALE_STEP, REFERENCE_MATCH_OFFSET_MAX, REFERENCE_MATCH_OFFSET_STEP,
  REFERENCE_MATCH_MIN_OVERLAP, REFERENCE_MATCH_COARSE_WIDTH, REFERENCE_MATCH_COARSE_HEIGHT,
  REFERENCE_MATCH_INK_LUMA, REFERENCE_STEADY_TOLERANCE, WHOLE_VIDEO_DURATION_TOLERANCE_FRAMES,
  FINAL_INK_LUMA_MAX, FINAL_INK_TOLERANCE_PX, FINAL_INK_MAX_PIXELS,
} from './targets.js';
