// @ts-check
import { GATES, scoreNumericGate } from './targets.js';

/**
 * @typedef {import('./targets.js').GateResult} GateResult
 * @typedef {{
 *   id: string,
 *   label: string,
 *   card: string,
 *   value: number | boolean | null,
 *   unit: string,
 *   result: GateResult,
 *   note?: string,
 * }} ScoredGate
 */

/**
 * Score video + timeline metrics for one scene against Wave 3 gates.
 * Speed uses hand centroid when a hand was measured; otherwise pen tip when present.
 * @param {{
 *   drawingShare: number,
 *   holdSeconds: number,
 *   longestStallSeconds: number,
 *   handOnScreenShare: number,
 *   medianHandHeightShare: number,
 *   handCentroidSpeedP50?: number,
 *   handCentroidSpeedP90?: number,
 *   penTipSpeedP50?: number,
 *   penTipSpeedP90?: number,
 *   liftLessJumps?: number,
 *   characterFirst?: GateResult,
 *   finalSsim?: number | null,
 *   speedSource?: 'handCentroid' | 'penTip' | 'none',
 * }} metrics
 * @returns {ScoredGate[]}
 */
export function scoreSceneGates(metrics) {
  /** @type {ScoredGate[]} */
  const rows = [];

  rows.push({
    id: GATES.drawingShare.id,
    label: GATES.drawingShare.label,
    card: GATES.drawingShare.card,
    value: metrics.drawingShare,
    unit: GATES.drawingShare.unit,
    result: scoreNumericGate(metrics.drawingShare, GATES.drawingShare),
  });

  rows.push({
    id: GATES.holdSeconds.id,
    label: GATES.holdSeconds.label,
    card: GATES.holdSeconds.card,
    value: metrics.holdSeconds,
    unit: GATES.holdSeconds.unit,
    result: scoreNumericGate(metrics.holdSeconds, GATES.holdSeconds),
  });

  rows.push({
    id: GATES.longestStallSeconds.id,
    label: GATES.longestStallSeconds.label,
    card: GATES.longestStallSeconds.card,
    value: metrics.longestStallSeconds,
    unit: GATES.longestStallSeconds.unit,
    result: scoreNumericGate(metrics.longestStallSeconds, GATES.longestStallSeconds),
  });

  const source = metrics.speedSource ?? 'none';
  const p50 = source === 'handCentroid'
    ? metrics.handCentroidSpeedP50
    : source === 'penTip'
      ? metrics.penTipSpeedP50
      : Number.NaN;
  const p90 = source === 'handCentroid'
    ? metrics.handCentroidSpeedP90
    : source === 'penTip'
      ? metrics.penTipSpeedP90
      : Number.NaN;

  rows.push({
    id: GATES.speedP50.id,
    label: GATES.speedP50.label,
    card: GATES.speedP50.card,
    value: Number.isFinite(p50) ? /** @type {number} */ (p50) : null,
    unit: GATES.speedP50.unit,
    result: source === 'none' || !Number.isFinite(p50)
      ? 'na'
      : scoreNumericGate(/** @type {number} */ (p50), GATES.speedP50),
    note: `measured as ${source}`,
  });

  rows.push({
    id: GATES.speedP90.id,
    label: GATES.speedP90.label,
    card: GATES.speedP90.card,
    value: Number.isFinite(p90) ? /** @type {number} */ (p90) : null,
    unit: GATES.speedP90.unit,
    result: source === 'none' || !Number.isFinite(p90)
      ? 'na'
      : scoreNumericGate(/** @type {number} */ (p90), GATES.speedP90),
    note: `measured as ${source}`,
  });

  const jumps = metrics.liftLessJumps;
  rows.push({
    id: GATES.liftLessJumps.id,
    label: GATES.liftLessJumps.label,
    card: GATES.liftLessJumps.card,
    value: jumps === undefined ? null : jumps,
    unit: GATES.liftLessJumps.unit,
    result: jumps === undefined ? 'na' : scoreNumericGate(jumps, GATES.liftLessJumps),
  });

  rows.push({
    id: GATES.handOnScreenShare.id,
    label: GATES.handOnScreenShare.label,
    card: GATES.handOnScreenShare.card,
    value: metrics.handOnScreenShare,
    unit: GATES.handOnScreenShare.unit,
    result: scoreNumericGate(metrics.handOnScreenShare, GATES.handOnScreenShare),
  });

  rows.push({
    id: GATES.medianHandHeightShare.id,
    label: GATES.medianHandHeightShare.label,
    card: GATES.medianHandHeightShare.card,
    value: Number.isFinite(metrics.medianHandHeightShare) ? metrics.medianHandHeightShare : null,
    unit: GATES.medianHandHeightShare.unit,
    result: !Number.isFinite(metrics.medianHandHeightShare)
      ? 'na'
      : scoreNumericGate(metrics.medianHandHeightShare, GATES.medianHandHeightShare),
  });

  const characterFirst = metrics.characterFirst ?? 'na';
  rows.push({
    id: GATES.characterFirst.id,
    label: GATES.characterFirst.label,
    card: GATES.characterFirst.card,
    value: characterFirst === 'na' ? null : characterFirst === 'pass',
    unit: GATES.characterFirst.unit,
    result: characterFirst,
  });

  const ssim = metrics.finalSsim;
  rows.push({
    id: GATES.finalSsim.id,
    label: GATES.finalSsim.label,
    card: GATES.finalSsim.card,
    value: ssim === undefined || ssim === null ? null : ssim,
    unit: GATES.finalSsim.unit,
    result: ssim === undefined || ssim === null
      ? 'na'
      : scoreNumericGate(ssim, GATES.finalSsim),
  });

  return rows;
}
