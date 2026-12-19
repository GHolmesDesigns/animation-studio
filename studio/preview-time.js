// @ts-check
import { formatMoment, TICKS_PER_FRAME } from './time.js';

/** Update the quiet transport readouts from the current saved timing view.
 * @param {HTMLElement | null} currentTime
 * @param {HTMLElement | null} videoLength
 * @param {number | null} frame
 * @param {number | null | undefined} durationTicks
 */
export function renderPreviewTime(currentTime, videoLength, frame, durationTicks) {
  const moment = Number.isSafeInteger(frame) && frame !== null && frame >= 0 ? formatMoment(frame * TICKS_PER_FRAME) : 'Unavailable';
  const length = Number.isSafeInteger(durationTicks) && typeof durationTicks === 'number' && durationTicks >= 0
    ? formatMoment(durationTicks) : 'Unavailable';
  if (currentTime && currentTime.textContent !== moment) currentTime.textContent = moment;
  if (videoLength && videoLength.textContent !== length) videoLength.textContent = length;
}
