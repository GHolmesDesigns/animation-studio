// @ts-check
// Grayscale SSIM at a fixed analysis size (pilot: 1920×1080).

const C1 = (0.01 * 255) ** 2;
const C2 = (0.03 * 255) ** 2;
const WINDOW = 8;

/**
 * @param {Uint8Array | Buffer} rgb
 * @param {number} width
 * @param {number} height
 * @returns {Float64Array} luma
 */
export function rgbToLuma(rgb, width, height) {
  const out = new Float64Array(width * height);
  for (let i = 0, p = 0; i < out.length; i += 1, p += 3) {
    out[i] = (77 * rgb[p] + 150 * rgb[p + 1] + 29 * rgb[p + 2]) / 256;
  }
  return out;
}

/**
 * Nearest-neighbor scale of RGB24 to target size.
 * @param {Uint8Array | Buffer} rgb
 * @param {number} srcW
 * @param {number} srcH
 * @param {number} dstW
 * @param {number} dstH
 */
export function scaleRgbNearest(rgb, srcW, srcH, dstW, dstH) {
  if (srcW === dstW && srcH === dstH) {
    return rgb instanceof Uint8Array ? rgb : new Uint8Array(rgb);
  }
  const out = new Uint8Array(dstW * dstH * 3);
  for (let y = 0; y < dstH; y += 1) {
    const sy = Math.min(srcH - 1, Math.floor((y * srcH) / dstH));
    for (let x = 0; x < dstW; x += 1) {
      const sx = Math.min(srcW - 1, Math.floor((x * srcW) / dstW));
      const si = (sy * srcW + sx) * 3;
      const di = (y * dstW + x) * 3;
      out[di] = rgb[si];
      out[di + 1] = rgb[si + 1];
      out[di + 2] = rgb[si + 2];
    }
  }
  return out;
}

/**
 * Mean SSIM over non-overlapping WINDOW×WINDOW blocks on grayscale images.
 * @param {Float64Array} a
 * @param {Float64Array} b
 * @param {number} width
 * @param {number} height
 */
export function meanSsim(a, b, width, height) {
  let sum = 0;
  let count = 0;
  const maxY = height - (height % WINDOW);
  const maxX = width - (width % WINDOW);
  for (let y = 0; y < maxY; y += WINDOW) {
    for (let x = 0; x < maxX; x += WINDOW) {
      let muA = 0;
      let muB = 0;
      const n = WINDOW * WINDOW;
      for (let yy = 0; yy < WINDOW; yy += 1) {
        for (let xx = 0; xx < WINDOW; xx += 1) {
          const i = (y + yy) * width + (x + xx);
          muA += a[i];
          muB += b[i];
        }
      }
      muA /= n;
      muB /= n;
      let varA = 0;
      let varB = 0;
      let cov = 0;
      for (let yy = 0; yy < WINDOW; yy += 1) {
        for (let xx = 0; xx < WINDOW; xx += 1) {
          const i = (y + yy) * width + (x + xx);
          const da = a[i] - muA;
          const db = b[i] - muB;
          varA += da * da;
          varB += db * db;
          cov += da * db;
        }
      }
      varA /= n - 1;
      varB /= n - 1;
      cov /= n - 1;
      const num = (2 * muA * muB + C1) * (2 * cov + C2);
      const den = (muA * muA + muB * muB + C1) * (varA + varB + C2);
      sum += num / den;
      count += 1;
    }
  }
  return count === 0 ? 0 : sum / count;
}

/**
 * SSIM of two RGB frames after scaling both to analysisWidth×analysisHeight grayscale.
 * @param {Uint8Array | Buffer} frameRgb
 * @param {number} frameW
 * @param {number} frameH
 * @param {Uint8Array | Buffer} stillRgb
 * @param {number} stillW
 * @param {number} stillH
 * @param {{ width?: number, height?: number }} [size]
 */
export function frameStillSsim(frameRgb, frameW, frameH, stillRgb, stillW, stillH, size = {}) {
  const width = size.width ?? 1920;
  const height = size.height ?? 1080;
  const a = scaleRgbNearest(frameRgb, frameW, frameH, width, height);
  const b = scaleRgbNearest(stillRgb, stillW, stillH, width, height);
  return meanSsim(rgbToLuma(a, width, height), rgbToLuma(b, width, height), width, height);
}
