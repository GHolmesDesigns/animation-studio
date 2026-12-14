// @ts-check
// Ink in a scene's final frame against its still (C167, decision 0098). SSIM
// averages the whole picture, so art drawn over other art can pass it. This
// counts the ink one picture has with none of the other's near it.

import { dilateChebyshev } from './skin.js';
import { rgbToLuma, scaleRgbNearest } from './ssim.js';
import { FINAL_INK_LUMA_MAX, FINAL_INK_TOLERANCE_PX } from './targets.js';

/**
 * 1 where the picture, scaled to the comparison size, has ink.
 * @param {Uint8Array | Buffer} rgb
 * @param {number} width
 * @param {number} height
 * @param {number} comparisonWidth
 * @param {number} comparisonHeight
 */
function inkMask(rgb, width, height, comparisonWidth, comparisonHeight) {
  const luma = rgbToLuma(
    scaleRgbNearest(rgb, width, height, comparisonWidth, comparisonHeight),
    comparisonWidth,
    comparisonHeight,
  );
  const mask = new Uint8Array(luma.length);
  for (let i = 0; i < luma.length; i += 1) mask[i] = luma[i] < FINAL_INK_LUMA_MAX ? 1 : 0;
  return mask;
}

/**
 * `missing` counts the still's ink pixels with no frame ink within the
 * tolerance; `extra` counts the frame's with no still ink within it.
 * @param {Uint8Array | Buffer} frameRgb
 * @param {number} frameW
 * @param {number} frameH
 * @param {Uint8Array | Buffer} stillRgb
 * @param {number} stillW
 * @param {number} stillH
 * @param {{ width?: number, height?: number }} [size]
 * @returns {{ missing: number, extra: number }}
 */
export function finalInkDiff(frameRgb, frameW, frameH, stillRgb, stillW, stillH, size = {}) {
  const width = size.width ?? 1920;
  const height = size.height ?? 1080;
  const frame = inkMask(frameRgb, frameW, frameH, width, height);
  const still = inkMask(stillRgb, stillW, stillH, width, height);
  const nearFrame = dilateChebyshev(frame, width, height, FINAL_INK_TOLERANCE_PX);
  const nearStill = dilateChebyshev(still, width, height, FINAL_INK_TOLERANCE_PX);
  let missing = 0;
  let extra = 0;
  for (let i = 0; i < frame.length; i += 1) {
    if (still[i] && !nearFrame[i]) missing += 1;
    if (frame[i] && !nearStill[i]) extra += 1;
  }
  return { missing, extra };
}
