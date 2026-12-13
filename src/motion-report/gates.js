// @ts-check
import {
  GATES, handHeightGate, scoreNumericGate, WHOLE_VIDEO_HAND_HEIGHT,
} from './targets.js';

/**
 * A scored row is `report-only` when its value is printed against its gate but
 * the gate cannot fail the scene (decision 0045).
 * @typedef {import('./targets.js').GateResult | 'report-only'} GateResult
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
 * The four pacing rows decision 0045 makes report-only in a scene that has a
 * word-anchored object. When the words are spoken sets how long the finished
 * picture holds, how long a quiet stretch lasts, how much of the scene is
 * drawing and how often the hand is up. Every other row keeps grading.
 */
export const REPORT_ONLY_GATE_IDS = Object.freeze([
  GATES.drawingShare.id,
  GATES.holdSeconds.id,
  GATES.longestStallSeconds.id,
  GATES.handOnScreenShare.id,
]);

/**
 * Score video + timeline metrics for one scene against Wave 3 gates.
 * Speed uses hand centroid when a hand was measured; otherwise pen tip when present.
 *
 * `anchoredScene` says the scene has at least one word-anchored object (decision
 * 0045). The four pacing rows in `REPORT_ONLY_GATE_IDS` then keep their value,
 * unit and card, read `report-only`, and say in the note what the Wave 3 gate
 * would have read. Without it every row is graded as before.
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
 *   anchoredScene?: boolean,
 *   handByObject?: ReadonlyArray<{
 *     layerId: string,
 *     name: string,
 *     handFrames: number,
 *     medianHandHeightShare: number | null,
 *   }>,
 *   wholeVideo?: boolean,
 *   handHeightBand?: { id: string, label: string, card: string, unit: string, min?: number, max?: number },
 *   handHeightReference?: number,
 *   handHeightReferenceRule?: 'closing' | 'below-floor',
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

  const heightBand = metrics.handHeightBand ?? handHeightGate(metrics.wholeVideo === true);
  const heightResult = !Number.isFinite(metrics.medianHandHeightShare)
    ? /** @type {const} */ ('na')
    : scoreNumericGate(metrics.medianHandHeightShare, heightBand);
  /** @type {ScoredGate} */
  const heightGate = {
    id: heightBand.id,
    label: heightBand.label,
    card: heightBand.card,
    value: Number.isFinite(metrics.medianHandHeightShare) ? metrics.medianHandHeightShare : null,
    unit: heightBand.unit,
    result: heightResult,
  };
  if (Number.isFinite(metrics.handHeightReference)) {
    /** @param {number} value */
    const formatPct = (value) => `${(value * 100).toFixed(1)}%`;
    const value = formatPct(/** @type {number} */ (metrics.handHeightReference));
    const band = `${formatPct(heightBand.min ?? 0)}–${formatPct(heightBand.max ?? 1)}`;
    heightGate.note = metrics.handHeightReferenceRule === 'below-floor'
      ? `approved reference ${value} is below the ${formatPct(WHOLE_VIDEO_HAND_HEIGHT.min)} floor; minimum lowered to 12 pp under it, band ${band}`
      : `approved closing reference ${value}; ±12 pp band ${band}`;
  }
  if (heightResult === 'fail') {
    const named = objectHoldingHand(
      metrics.handByObject ?? [],
      metrics.medianHandHeightShare,
      heightBand,
    );
    if (named && named.medianHandHeightShare !== null) {
      const pct = (named.medianHandHeightShare * 100).toFixed(1);
      const where = metrics.medianHandHeightShare > (heightBand.max ?? Infinity)
        ? 'high'
        : 'low';
      const heldBy = `${named.name} holds the hand ${where} (${pct}%, ${named.handFrames} frames)`;
      heightGate.note = heightGate.note ? `${heldBy}; ${heightGate.note}` : heldBy;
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

  return metrics.anchoredScene === true ? rows.map(asReportOnly) : rows;
}

/**
 * What a row's own Wave 3 gate reads for its value: the reading a report-only
 * row would have had if it were still graded. `asReportOnly` writes it into the
 * row's note, and the Markdown summary marks the values it calls Fail (C062), so
 * the two always agree. A row with no numeric gate reads `na`.
 * @param {{ id?: string, value: unknown }} row
 * @returns {import('./targets.js').GateResult}
 */
export function wave3Reading(row) {
  const gate = /** @type {Record<string, { min?: number, max?: number } | undefined>} */ (
    /** @type {unknown} */ (GATES)
  )[row.id ?? ''];
  if (!gate || (gate.min === undefined && gate.max === undefined)) return 'na';
  return scoreNumericGate(typeof row.value === 'number' ? row.value : Number.NaN, gate);
}

/**
 * The row with its result swapped for `report-only` when it is one of the four
 * pacing rows. The note keeps the Wave 3 reading next to the number.
 * @param {ScoredGate} row
 * @returns {ScoredGate}
 */
function asReportOnly(row) {
  if (!REPORT_ONLY_GATE_IDS.includes(row.id)) return row;
  const gate = /** @type {{ min?: number, max?: number, unit: string }} */ (
    /** @type {Record<string, unknown>} */ (GATES)[row.id]
  );
  const reading = wave3Reading(row);
  const wave3 = reading === 'pass' ? 'Pass' : reading === 'fail' ? 'Fail' : 'N/A';
  return {
    ...row,
    result: 'report-only',
    note: `Wave 3 gate: ${describeGate(gate)}, would read ${wave3}`,
  };
}

/**
 * A gate's limits in words: "at least 2.0 s", "at most 1.5 s", "30% to 80%".
 * @param {{ min?: number, max?: number, unit: string }} gate
 */
function describeGate(gate) {
  /** @param {number} v */
  const fmt = (v) => (gate.unit === 'share' ? `${Math.round(v * 100)}%` : `${v.toFixed(1)} s`);
  if (gate.min !== undefined && gate.max !== undefined) return `${fmt(gate.min)} to ${fmt(gate.max)}`;
  if (gate.min !== undefined) return `at least ${fmt(gate.min)}`;
  return `at most ${fmt(/** @type {number} */ (gate.max))}`;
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
