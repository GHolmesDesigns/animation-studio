// @ts-check
// Wave 3 motion gates. Measured baseline values live in docs/pilot/motion-targets.md.
// The owner approves this table once in the C034 pull request (decision 0030).

/** @typedef {'pass' | 'fail' | 'na'} GateResult */

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   card: string,
 *   unit: string,
 * }} GateMeta
 */

export const FPS = 30;

/** Stall: coverage rise below this many percentage points per frame. */
export const STALL_COVERAGE_PP_PER_FRAME = 0.2;

/**
 * Drawing window on the ink-coverage curve: the first frame at or above 1%
 * of the fullest hand-free frame, through the first frame at or above 95%.
 * Frames under 1% are encoder noise or a blank page. Gate thresholds are separate.
 */
export const DRAW_COVERAGE_START = 0.01;
export const DRAW_COVERAGE_END = 0.95;

/** Hand skin mask dilation radius in pixels at analysis resolution. */
export const HAND_MASK_MARGIN_PX = 24;

/** Near-white luma threshold (0–255): darker pixels count as ink when unmasked. */
export const INK_LUMA_MAX = 245;

/**
 * Object-start analysis size (matches the Wave 4 probe's 480×270 downscale from
 * 1920×1080). Edge band and minimum pixel count are calibrated at this size.
 */
export const OBJECT_ANALYSIS_WIDTH = 480;

/** Chebyshev band around every other layer's candidates (analysis pixels). */
export const OBJECT_EDGE_BAND_PX = 4;

/**
 * Objects with fewer owned measured pixels are reported as too small and are
 * not gated. Calibrated so C048 video starts stay within 3 frames of timeline.
 */
export const OBJECT_MIN_MEASURED_PIXELS = 100;

/** Hand-mask dilation at object-analysis resolution. */
export const OBJECT_HAND_MARGIN_PX = 6;

/** Layer ink must match the still within this Manhattan RGB distance. */
export const OBJECT_COLOR_MATCH_MAX = 40;

/** Still pixel must be this many channels below white (765 − r − g − b). */
export const OBJECT_MIN_DARKNESS = 90;

/** Still luma at or above this is treated as paper. */
export const OBJECT_PAPER_LUMA_MIN = 245;

/** Cumulative reveal share that counts as the object's video start. */
export const OBJECT_START_SHARE = 0.05;

/** Pass when |video start − approved start| ≤ this many frames (0.5 s at 30 fps). */
export const OBJECT_START_GATE_FRAMES = 15;

/** Blank-page detection grid (probe size). */
export const BLANK_ANALYSIS_WIDTH = 240;
export const BLANK_ANALYSIS_HEIGHT = 135;

/** Gray/luma below this counts as dark ink for blank detection. */
export const BLANK_INK_LUMA_MAX = 200;

/** A frame with fewer dark pixels than this is blank (at blank analysis size). */
export const BLANK_MAX_INK_PIXELS = 15;

/** Ignore speck blank flashes shorter than this. */
export const BLANK_MIN_RUN_FRAMES = 5;

/**
 * A blank run is a scene's page clear only when its start is within this many
 * frames (1.5 s) of the scene's start (C069). Farther away, the scene's object
 * starts are measured from its own start instead of another scene's blank page.
 * Every pairing on the 31 reports measured before C069 is 0–27 frames, and the
 * approved cut's erases take 31–34 frames to reach a blank page.
 */
export const BLANK_SCENE_MAX_DISTANCE_FRAMES = 45;

/** Whole-video runs (C069): the video may differ from the narration by this many frames. */
export const WHOLE_VIDEO_DURATION_TOLERANCE_FRAMES = 1;

/**
 * Approved-cut reference (C069). A segment's finished picture is the last frame
 * before its page clear whose blank-detector dark count has stayed within
 * REFERENCE_STEADY_TOLERANCE of its own for REFERENCE_STEADY_FRAMES frames. The
 * approved cut's held pictures vary by 0.36% at most, and its erases take out
 * more than that in their first frames.
 */
export const REFERENCE_STEADY_FRAMES = 10;
export const REFERENCE_STEADY_TOLERANCE = 0.005;

/**
 * Matching compares the finished picture with each still on the blank
 * detector's 240×135 grid, each cell the average of the pixels it covers. A
 * hand-drawn cut never lines up with a digital still pixel for pixel, so the
 * full-size SSIM of the final-frame gate cannot tell its pictures apart.
 */
export const REFERENCE_MATCH_WIDTH = BLANK_ANALYSIS_WIDTH;
export const REFERENCE_MATCH_HEIGHT = BLANK_ANALYSIS_HEIGHT;

/**
 * A reference segment matches a still when that still's gain (the SSIM against
 * the still minus the SSIM a blank page scores against it) beats every other
 * still's by at least this much. Below it the segment is listed as unmatched.
 */
export const REFERENCE_MATCH_MARGIN = 0.05;

/** Jump gate: tip travel in canvas pixels. */
export const JUMP_PX_MIN = 150;

/** Jump gate: lift shorter than this many frames. */
export const JUMP_LIFT_FRAMES_MAX = 2;

/**
 * Proposed pass/fail thresholds (owner-approved with the baseline table).
 * Speed gates use whichever source the report measured (hand centroid or pen tip).
 */
export const GATES = Object.freeze({
  drawingShare: Object.freeze({
    id: 'drawingShare',
    label: 'Drawing share',
    card: 'C036',
    unit: 'share',
    min: 0.30,
    max: 0.80,
  }),
  holdSeconds: Object.freeze({
    id: 'holdSeconds',
    label: 'Hold on the finished picture',
    card: 'C036',
    unit: 'seconds',
    min: 2.0,
  }),
  longestStallSeconds: Object.freeze({
    id: 'longestStallSeconds',
    label: 'Longest stall while drawing',
    card: 'C035',
    unit: 'seconds',
    max: 1.5,
  }),
  speedP50: Object.freeze({
    id: 'speedP50',
    label: 'Pen or hand speed p50',
    card: 'C036',
    unit: 'px/s',
    max: 5700,
  }),
  speedP90: Object.freeze({
    id: 'speedP90',
    label: 'Pen or hand speed p90',
    card: 'C036',
    unit: 'px/s',
    max: 12600,
  }),
  liftLessJumps: Object.freeze({
    id: 'liftLessJumps',
    label: 'Jumps > 150 px with a lift < 2 frames',
    card: 'C036',
    unit: 'count',
    max: 0,
  }),
  handOnScreenShare: Object.freeze({
    id: 'handOnScreenShare',
    label: 'Hand on screen while drawing',
    card: 'C039',
    unit: 'share',
    min: 0.55,
  }),
  medianHandHeightShare: Object.freeze({
    id: 'medianHandHeightShare',
    label: 'Median hand height',
    card: 'C039',
    unit: 'share',
    min: 0.45,
    max: 0.65,
  }),
  characterFirst: Object.freeze({
    id: 'characterFirst',
    label: "Character's first part starts first",
    card: 'C038',
    unit: 'boolean',
  }),
  finalSsim: Object.freeze({
    id: 'finalSsim',
    label: 'Final frame vs approved still (SSIM)',
    card: 'all',
    unit: 'ssim',
    min: 0.95,
  }),
});

/**
 * Median hand height on a `--whole-video` report (decision 0053).
 * Inclusive: 43.0% and 66.0% pass. A report that is not a whole video
 * keeps `GATES.medianHandHeightShare` (45–65%).
 */
export const WHOLE_VIDEO_HAND_HEIGHT = Object.freeze({
  id: 'medianHandHeightShare',
  label: 'Median hand height',
  card: 'C039',
  unit: 'share',
  min: 0.43,
  max: 0.66,
});

/**
 * @param {boolean} wholeVideo
 * @returns {typeof WHOLE_VIDEO_HAND_HEIGHT}
 */
export function handHeightGate(wholeVideo) {
  return wholeVideo ? WHOLE_VIDEO_HAND_HEIGHT : GATES.medianHandHeightShare;
}

/**
 * @param {number} value
 * @param {{ min?: number, max?: number }} gate
 * @returns {GateResult}
 */
export function scoreNumericGate(value, gate) {
  if (!Number.isFinite(value)) return 'fail';
  if (gate.min !== undefined && value < gate.min) return 'fail';
  if (gate.max !== undefined && value > gate.max) return 'fail';
  return 'pass';
}
