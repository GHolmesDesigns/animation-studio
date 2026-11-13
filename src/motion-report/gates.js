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
 *   handByObject?: ReadonlyArray<{
 *     layerId: string,
 *     name: string,
 *     handFrames: number,
 *     medianHandHeightShare: number | null,
 *   }>,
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

  const heightResult = !Number.isFinite(metrics.medianHandHeightShare)
    ? /** @type {const} */ ('na')
    : scoreNumericGate(metrics.medianHandHeightShare, GATES.medianHandHeightShare);
  /** @type {ScoredGate} */
  const heightGate = {
    id: GATES.medianHandHeightShare.id,
    label: GATES.medianHandHeightShare.label,
    card: GATES.medianHandHeightShare.card,
    value: Number.isFinite(metrics.medianHandHeightShare) ? metrics.medianHandHeightShare : null,
    unit: GATES.medianHandHeightShare.unit,
    result: heightResult,
  };
  if (heightResult === 'fail') {
    const named = objectHoldingHand(
      metrics.handByObject ?? [],
      metrics.medianHandHeightShare,
      GATES.medianHandHeightShare,
    );
    if (named && named.medianHandHeightShare !== null) {
      const pct = (named.medianHandHeightShare * 100).toFixed(1);
      const where = metrics.medianHandHeightShare > (GATES.medianHandHeightShare.max ?? Infinity)
        ? 'high'
        : 'low';
      heightGate.note = `${named.name} holds the hand ${where} (${pct}%, ${named.handFrames} frames)`;
    }
  }
  rows.push(heightGate);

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

/**
 * The object a hand-height Fail should name. Among objects whose own median
 * sits on the failing side of the band, pick the one with the most hand frames.
 * @param {ReadonlyArray<{
 *   layerId: string,
 *   name: string,
 *   handFrames: number,
 *   medianHandHeightShare: number | null,
 * }>} rows
 * @param {number} sceneMedian
 * @param {{ min?: number, max?: number }} gate
 */
function objectHoldingHand(rows, sceneMedian, gate) {
  const measured = rows.filter((row) => (
    row.handFrames > 0 && row.medianHandHeightShare !== null
    && Number.isFinite(row.medianHandHeightShare)
  ));
  if (measured.length === 0 || !Number.isFinite(sceneMedian)) return null;
  const low = gate.min !== undefined && sceneMedian < gate.min;
  const outside = measured.filter((row) => {
    const height = /** @type {number} */ (row.medianHandHeightShare);
    if (low) return gate.min !== undefined && height < gate.min;
    return gate.max !== undefined && height > gate.max;
  });
  const pool = outside.length > 0 ? outside : measured;
  const ranked = [...pool].sort((a, b) => {
    if (b.handFrames !== a.handFrames) return b.handFrames - a.handFrames;
    const aHeight = /** @type {number} */ (a.medianHandHeightShare);
    const bHeight = /** @type {number} */ (b.medianHandHeightShare);
    const height = low ? aHeight - bHeight : bHeight - aHeight;
    if (height !== 0) return height;
    return a.name.localeCompare(b.name) || a.layerId.localeCompare(b.layerId);
  });
  return ranked[0] ?? null;
}
