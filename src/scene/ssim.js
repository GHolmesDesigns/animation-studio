// @ts-check
// Grayscale structural similarity for the artwork intake check (decision 0032).
//
// Uniform 7×7 window, sample covariance, K1 = 0.01, K2 = 0.03: the common
// "mean SSIM" defaults, so a score here is comparable with one from an image
// library. Pixels are scaled luma integers (299R + 587G + 114B), so every window
// sum is an exact integer and the score is identical on every machine.

/** @typedef {import('./png-decode.js').Bitmap} Bitmap */

export const SSIM_WINDOW = 7;
const LUMA_RANGE = 255 * 1000;
/** A channel must differ by more than this for a pixel to count as "differing". */
export const DIFFERING_CHANNEL_DELTA = 24;

/**
 * Blend layers over opaque white, bottom first, at their bounds.
 * @param {{ width: number, height: number }} canvas
 * @param {ReadonlyArray<{ bitmap: Bitmap, bounds: { x: number, y: number } }>} layers
 * @returns {Uint8Array} RGB, three bytes per pixel
 */
export function compositeOverWhite(canvas, layers) {
  const out = new Uint8Array(canvas.width * canvas.height * 3).fill(255);
  for (const { bitmap, bounds } of layers) {
    for (let y = 0; y < bitmap.height; y += 1) {
      const cy = bounds.y + y;
      if (cy < 0 || cy >= canvas.height) continue;
      for (let x = 0; x < bitmap.width; x += 1) {
        const cx = bounds.x + x;
        if (cx < 0 || cx >= canvas.width) continue;
        const s = (y * bitmap.width + x) * bitmap.channels;
        const a = bitmap.channels === 4 ? bitmap.data[s + 3] : 255;
        if (a === 0) continue;
        const d = (cy * canvas.width + cx) * 3;
        if (a === 255) {
          out[d] = bitmap.data[s];
          out[d + 1] = bitmap.data[s + 1];
          out[d + 2] = bitmap.data[s + 2];
        } else {
          for (let c = 0; c < 3; c += 1) out[d + c] = Math.round((bitmap.data[s + c] * a + out[d + c] * (255 - a)) / 255);
        }
      }
    }
  }
  return out;
}

/**
 * An approved still as opaque RGB (an alpha channel is blended over white).
 * @param {Bitmap} bitmap
 * @returns {Uint8Array}
 */
export function bitmapToRgbOverWhite(bitmap) {
  return compositeOverWhite({ width: bitmap.width, height: bitmap.height }, [{ bitmap, bounds: { x: 0, y: 0 } }]);
}

/** @param {Uint8Array} rgb @returns {Int32Array} */
function luma(rgb) {
  const out = new Int32Array(rgb.length / 3);
  for (let i = 0; i < out.length; i += 1) out[i] = 299 * rgb[i * 3] + 587 * rgb[i * 3 + 1] + 114 * rgb[i * 3 + 2];
  return out;
}

/**
 * Mean SSIM of two same-size RGB images, compared in grayscale.
 * @param {Uint8Array} rgbA
 * @param {Uint8Array} rgbB
 * @param {number} width
 * @param {number} height
 * @returns {number} 1 means identical
 */
export function meanSsim(rgbA, rgbB, width, height) {
  const w = Math.min(SSIM_WINDOW, (Math.min(width, height) % 2 === 0 ? Math.min(width, height) - 1 : Math.min(width, height)));
  if (w < 3) throw new RangeError('Images must be at least 3×3 pixels to be compared.');
  const a = luma(rgbA);
  const b = luma(rgbB);
  const outW = width - w + 1;
  const outH = height - w + 1;
  const np = w * w;
  const covNorm = np / (np - 1);
  const c1 = (0.01 * LUMA_RANGE) ** 2;
  const c2 = (0.03 * LUMA_RANGE) ** 2;

  // Five running quantities: x, y, x², y², xy. `rows` keeps the last `w` rows of
  // horizontal window sums; `cols` is their sum, i.e. the full w×w window sum.
  const QUANTITIES = 5;
  const cols = Array.from({ length: QUANTITIES }, () => new Float64Array(outW));
  const rows = Array.from({ length: w }, () => Array.from({ length: QUANTITIES }, () => new Float64Array(outW)));
  let total = 0;

  for (let y = 0; y < height; y += 1) {
    const slot = rows[y % w];
    if (y >= w) for (let q = 0; q < QUANTITIES; q += 1) for (let x = 0; x < outW; x += 1) cols[q][x] -= slot[q][x];
    const base = y * width;
    for (let q = 0; q < QUANTITIES; q += 1) {
      const dst = slot[q];
      /** @param {number} i */
      const value = (i) => {
        const p = a[base + i];
        const r = b[base + i];
        switch (q) {
          case 0: return p;
          case 1: return r;
          case 2: return p * p;
          case 3: return r * r;
          default: return p * r;
        }
      };
      let sum = 0;
      for (let i = 0; i < w; i += 1) sum += value(i);
      dst[0] = sum;
      for (let x = 1; x < outW; x += 1) {
        sum += value(x + w - 1) - value(x - 1);
        dst[x] = sum;
      }
      for (let x = 0; x < outW; x += 1) cols[q][x] += dst[x];
    }
    if (y < w - 1) continue;
    for (let x = 0; x < outW; x += 1) {
      const ux = cols[0][x] / np;
      const uy = cols[1][x] / np;
      const vx = covNorm * (cols[2][x] / np - ux * ux);
      const vy = covNorm * (cols[3][x] / np - uy * uy);
      const vxy = covNorm * (cols[4][x] / np - ux * uy);
      total += ((2 * ux * uy + c1) * (2 * vxy + c2)) / ((ux * ux + uy * uy + c1) * (vx + vy + c2));
    }
  }
  return total / (outW * outH);
}

/**
 * Share of pixels where any channel differs by more than `DIFFERING_CHANNEL_DELTA`.
 * @param {Uint8Array} rgbA
 * @param {Uint8Array} rgbB
 * @returns {number} 0 to 1
 */
export function differingPixelShare(rgbA, rgbB) {
  const pixels = rgbA.length / 3;
  let differing = 0;
  for (let i = 0; i < pixels; i += 1) {
    const o = i * 3;
    if (
      Math.abs(rgbA[o] - rgbB[o]) > DIFFERING_CHANNEL_DELTA ||
      Math.abs(rgbA[o + 1] - rgbB[o + 1]) > DIFFERING_CHANNEL_DELTA ||
      Math.abs(rgbA[o + 2] - rgbB[o + 2]) > DIFFERING_CHANNEL_DELTA
    ) differing += 1;
  }
  return pixels === 0 ? 0 : differing / pixels;
}
