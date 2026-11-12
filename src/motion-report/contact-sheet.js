// @ts-check
import { encodePng } from '../scene/testing/png-encode.js';
import { scaleRgbNearest } from './ssim.js';

/**
 * Build a contact sheet: thumbnails laid out left-to-right, wrapping by `columns`.
 * @param {ReadonlyArray<{ rgb: Uint8Array | Buffer, width: number, height: number }>} frames
 * @param {{ thumbWidth?: number, thumbHeight?: number, columns?: number, channels?: 3 | 4 }} [opts]
 * @returns {{ png: Buffer, width: number, height: number }}
 */
export function buildContactSheet(frames, opts = {}) {
  const thumbW = opts.thumbWidth ?? 320;
  const thumbH = opts.thumbHeight ?? 180;
  const columns = Math.max(1, opts.columns ?? Math.min(12, Math.max(1, frames.length)));
  const rows = Math.max(1, Math.ceil(frames.length / columns));
  const width = columns * thumbW;
  const height = rows * thumbH;
  const rgba = new Uint8Array(width * height * 4);
  // White background.
  rgba.fill(255);

  frames.forEach((frame, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const scaled = scaleRgbNearest(frame.rgb, frame.width, frame.height, thumbW, thumbH);
    const ox = col * thumbW;
    const oy = row * thumbH;
    for (let y = 0; y < thumbH; y += 1) {
      for (let x = 0; x < thumbW; x += 1) {
        const si = (y * thumbW + x) * 3;
        const di = ((oy + y) * width + (ox + x)) * 4;
        rgba[di] = scaled[si];
        rgba[di + 1] = scaled[si + 1];
        rgba[di + 2] = scaled[si + 2];
        rgba[di + 3] = 255;
      }
    }
  });

  return {
    png: encodePng(rgba, width, height, { channels: 4 }),
    width,
    height,
  };
}

/**
 * Encode a single RGB frame as PNG.
 * @param {Uint8Array | Buffer} rgb
 * @param {number} width
 * @param {number} height
 */
export function rgbToPng(rgb, width, height) {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, p = 0, q = 0; i < width * height; i += 1, p += 3, q += 4) {
    rgba[q] = rgb[p];
    rgba[q + 1] = rgb[p + 1];
    rgba[q + 2] = rgb[p + 2];
    rgba[q + 3] = 255;
  }
  return encodePng(rgba, width, height, { channels: 4 });
}
