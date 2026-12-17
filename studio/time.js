// @ts-check
// Shared by the studio page and its server. Project time remains integer ticks.
export const TICKS_PER_SECOND = 600;
export const TICKS_PER_FRAME = 20;

/** @param {number} ticks */
function hundredths(ticks) {
  return Math.round(Math.max(0, ticks) * 100 / TICKS_PER_SECOND);
}

/** A moment on the project clock, including hundredths of a second.
 * @param {number} ticks
 */
export function formatMoment(ticks) {
  const value = hundredths(Number.isFinite(ticks) ? ticks : 0);
  const minutes = Math.floor(value / 6000);
  const seconds = Math.floor(value / 100) % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(value % 100).padStart(2, '0')}`;
}

/** Whole seconds for the project length, ruler and export progress.
 * @param {number} ticks
 */
export function formatClock(ticks) {
  const seconds = Math.floor(Math.max(0, Number.isFinite(ticks) ? ticks : 0) / TICKS_PER_SECOND);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** @param {number} frame @param {number} durationTicks */
export function formatPlayhead(frame, durationTicks) {
  return `${formatMoment(frame * TICKS_PER_FRAME)} of ${formatClock(durationTicks)}`;
}

/** @param {number} frame @param {number} frameCount */
export function formatExportProgress(frame, frameCount) {
  return `Exporting ${formatClock(Math.min(frame, frameCount) * TICKS_PER_FRAME)} of ${formatClock(frameCount * TICKS_PER_FRAME)}…`;
}

/** Preview preparation counts frames internally and displays video time.
 * @param {number} ready @param {number} total @returns {string | null}
 */
export function formatPreviewPreparation(ready, total) {
  if (!Number.isSafeInteger(ready) || !Number.isSafeInteger(total) || ready < 0 || total < 0) return null;
  return ready < total
    ? `Preview ready to ${formatClock(ready * TICKS_PER_FRAME)} of ${formatClock(total * TICKS_PER_FRAME)}.`
    : '';
}

/** Lengths under a minute are written in seconds.
 * @param {number} ticks
 */
export function formatLength(ticks) {
  if (ticks >= 60 * TICKS_PER_SECOND) return formatMoment(ticks).replace(/\.00$/, '');
  return `${(hundredths(ticks) / 100).toString()} s`;
}

/** A difference must remain visible even when two moments round alike.
 * @param {number} ticks
 */
export function formatDifference(ticks) {
  const seconds = Math.max(0, ticks) / TICKS_PER_SECOND;
  const precision = seconds > 0 && seconds < 0.01 ? 3 : 2;
  return `${seconds.toFixed(precision)} s`;
}

/** Parse seconds or minutes:seconds and snap edits to the nearest frame.
 * An unchanged displayed value can retain its original, possibly off-grid ticks.
 * @param {unknown} raw
 * @param {{ originalTicks?: number | null, length?: boolean, optional?: boolean, positive?: boolean }} [options]
 * @returns {{ ok: true, ticks: number | null } | { ok: false, message: string }}
 */
export function parseTime(raw, options = {}) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (options.optional && text === '') return { ok: true, ticks: null };
  const original = options.originalTicks;
  if (typeof original === 'number' && text === (options.length ? formatLength(original) : formatMoment(original))) {
    return { ok: true, ticks: original };
  }
  const match = /^(?:(\d+):([0-5]?\d(?:\.\d+)?)|(\d+(?:\.\d+)?))(?:\s*s)?$/i.exec(text);
  const invalid = { ok: /** @type {const} */ (false), message: 'Enter a time such as 5.5 s or 0:05.50.' };
  if (!match) return invalid;
  const seconds = match[1] === undefined ? Number(match[3]) : Number(match[1]) * 60 + Number(match[2]);
  if (match[1] !== undefined && Number(match[2]) >= 60) return invalid;
  const ticks = Math.round(seconds * TICKS_PER_SECOND / TICKS_PER_FRAME) * TICKS_PER_FRAME;
  if (!Number.isSafeInteger(ticks) || ticks < 0 || (options.positive && ticks === 0)) return invalid;
  return { ok: true, ticks };
}
