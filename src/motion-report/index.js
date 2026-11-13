// @ts-check
export { GATES, FPS, scoreNumericGate } from './targets.js';
export {
  isSkinRgb, buildHandMask, handGeometry, dilateChebyshev, HAND_MIN_AREA_SHARE,
} from './skin.js';
export {
  countInkPixels, coverageCurve, summarizeCoverage, median, percentile,
} from './ink-coverage.js';
export { frameStillSsim, meanSsim, rgbToLuma, scaleRgbNearest } from './ssim.js';
export {
  analyzeSceneTimeline, analyzeProjectScene, liftAndJumpMetrics, scoreCharacterFirst,
  isCharacterLayer, objectPenWindows, penTipSpeedsPxPerSec,
} from './timeline-metrics.js';
export {
  analyzeFrame, handHeightByObject, summarizeSceneVideo, summarizeHand,
} from './video-metrics.js';
export { parseSceneStarts } from './scenes.js';
export { scoreSceneGates } from './gates.js';
export { stableStringify, formatMarkdown } from './format.js';
export { buildContactSheet, rgbToPng } from './contact-sheet.js';
export { runMotionReport, validateMotionReportInput } from './run-report.js';
export { resolveTools, probeVideo, streamRgbFrames } from './decode-video.js';
