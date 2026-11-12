// @ts-check
// Skin-colored hand pixels for whiteboard cuts. Deterministic; no randomness.

/**
 * True when an sRGB pixel looks like skin (YCbCr range for light marker hands).
 * @param {number} r
 * @param {number} g
 * @param {number} b
 */
export function isSkinRgb(r, g, b) {
  // ITU-R BT.601 luma / chroma, integer form.
  const y = (77 * r + 150 * g + 29 * b) >> 8;
  const cb = ((-43 * r - 85 * g + 128 * b) >> 8) + 128;
  const cr = ((128 * r - 107 * g - 21 * b) >> 8) + 128;
  if (y < 50 || y > 230) return false;
  if (cb < 77 || cb > 135) return false;
  if (cr < 133 || cr > 180) return false;
  // Hands are warmer than gray fills: need red above green and blue.
  if (r <= g || r <= b) return false;
  return true;
}

/** Minimum largest-blob share of the frame before a hand is counted present. */
export const HAND_MIN_AREA_SHARE = 0.01;

/**
 * Build a boolean mask of skin pixels, then dilate by `marginPx` (Chebyshev)
 * via separable horizontal then vertical max filters.
 * @param {Uint8Array | Buffer} rgb RGB24
 * @param {number} width
 * @param {number} height
 * @param {number} marginPx
 * @returns {Uint8Array} 1 = skin or margin, 0 = paper/ink
 */
export function buildHandMask(rgb, width, height, marginPx) {
  const n = width * height;
  const skin = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i += 1, p += 3) {
    if (isSkinRgb(rgb[p], rgb[p + 1], rgb[p + 2])) skin[i] = 1;
  }
  if (marginPx <= 0) return skin;
  return dilateChebyshev(skin, width, height, marginPx | 0);
}

/**
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @param {number} radius
 */
export function dilateChebyshev(mask, width, height, radius) {
  const n = width * height;
  const horiz = new Uint8Array(n);
  const out = new Uint8Array(n);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      let hit = 0;
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      for (let xx = x0; xx <= x1; xx += 1) {
        if (mask[row + xx]) {
          hit = 1;
          break;
        }
      }
      horiz[row + x] = hit;
    }
  }
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      let hit = 0;
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height - 1, y + radius);
      for (let yy = y0; yy <= y1; yy += 1) {
        if (horiz[yy * width + x]) {
          hit = 1;
          break;
        }
      }
      out[y * width + x] = hit;
    }
  }
  return out;
}

/**
 * Geometry of the largest connected skin blob. Null when that blob is below
 * HAND_MIN_AREA_SHARE of the frame (rejects scattered art false hits).
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @returns {{ centroidX: number, centroidY: number, heightPx: number } | null}
 */
export function handGeometry(mask, width, height) {
  const n = width * height;
  const seen = new Uint8Array(n);
  const minCount = Math.ceil(n * HAND_MIN_AREA_SHARE);
  let bestCount = 0;
  let bestSumX = 0;
  let bestSumY = 0;
  let bestMinY = 0;
  let bestMaxY = 0;

  for (let start = 0; start < n; start += 1) {
    if (!mask[start] || seen[start]) continue;
    /** @type {number[]} */
    const stack = [start];
    seen[start] = 1;
    let count = 0;
    let sumX = 0;
    let sumY = 0;
    let minY = height;
    let maxY = -1;
    while (stack.length > 0) {
      const i = /** @type {number} */ (stack.pop());
      const x = i % width;
      const y = (i - x) / width;
      count += 1;
      sumX += x;
      sumY += y;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > 0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x + 1 < width && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && mask[i - width] && !seen[i - width]) { seen[i - width] = 1; stack.push(i - width); }
      if (y + 1 < height && mask[i + width] && !seen[i + width]) { seen[i + width] = 1; stack.push(i + width); }
    }
    if (count > bestCount) {
      bestCount = count;
      bestSumX = sumX;
      bestSumY = sumY;
      bestMinY = minY;
      bestMaxY = maxY;
    }
  }

  if (bestCount < minCount) return null;
  return {
    centroidX: bestSumX / bestCount,
    centroidY: bestSumY / bestCount,
    heightPx: bestMaxY - bestMinY + 1,
  };
}
