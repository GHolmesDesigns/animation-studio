// @ts-check
import {
  approvedClosingHandHeightGate,
  handHeightGate,
} from './targets.js';

/**
 * Resolve the hand-height band for one production scene. The approved reference
 * can affect only the final scene of a whole-video report.
 * @param {{
 *   wholeVideo: boolean,
 *   sceneIndex: number,
 *   sceneCount: number,
 *   referenceHandHeight?: number | null,
 * }} input
 * @returns {{
 *   band: { id: string, label: string, card: string, unit: string, min?: number, max?: number },
 *   referenceHandHeight: number | null,
 * }}
 */
export function handHeightGradingForScene(input) {
  const fallback = handHeightGate(input.wholeVideo);
  const isClosingScene = input.sceneCount > 0 && input.sceneIndex === input.sceneCount - 1;
  if (!input.wholeVideo || !isClosingScene || !Number.isFinite(input.referenceHandHeight)) {
    return { band: fallback, referenceHandHeight: null };
  }
  const band = approvedClosingHandHeightGate(/** @type {number} */ (input.referenceHandHeight));
  return band
    ? { band, referenceHandHeight: /** @type {number} */ (input.referenceHandHeight) }
    : { band: fallback, referenceHandHeight: null };
}
