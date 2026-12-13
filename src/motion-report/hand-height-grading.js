// @ts-check
import {
  approvedClosingHandHeightGate,
  handHeightGate,
  lowApprovedHandHeightGate,
  WHOLE_VIDEO_HAND_HEIGHT,
} from './targets.js';

/**
 * Resolve the hand-height band for one production scene. In a whole-video
 * report the uniquely matched approved scene sets the band of the final scene
 * (decision 0084). For any other scene the approved cut itself draws below the
 * 43% floor, it lowers that floor only (decision 0095).
 * @param {{
 *   wholeVideo: boolean,
 *   sceneIndex: number,
 *   sceneCount: number,
 *   referenceHandHeight?: number | null,
 * }} input
 * @returns {{
 *   band: { id: string, label: string, card: string, unit: string, min?: number, max?: number },
 *   referenceHandHeight: number | null,
 *   referenceRule: 'closing' | 'below-floor' | null,
 * }}
 */
export function handHeightGradingForScene(input) {
  const fallback = { band: handHeightGate(input.wholeVideo), referenceHandHeight: null, referenceRule: null };
  if (!input.wholeVideo || !Number.isFinite(input.referenceHandHeight)) return fallback;
  const referenceHandHeight = /** @type {number} */ (input.referenceHandHeight);
  const isClosingScene = input.sceneCount > 0 && input.sceneIndex === input.sceneCount - 1;
  if (isClosingScene) {
    const band = approvedClosingHandHeightGate(referenceHandHeight);
    return band ? { band, referenceHandHeight, referenceRule: 'closing' } : fallback;
  }
  if (referenceHandHeight >= WHOLE_VIDEO_HAND_HEIGHT.min) return fallback;
  return {
    band: lowApprovedHandHeightGate(referenceHandHeight),
    referenceHandHeight,
    referenceRule: 'below-floor',
  };
}
