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
