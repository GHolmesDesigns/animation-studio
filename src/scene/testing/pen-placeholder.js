// @ts-check
// Original placeholder marker sprite for tests and the repository default pen.
// Not copied from any reference product.

/** Tip sits near the bottom centre of a small angled marker. */
export const PLACEHOLDER_PEN = Object.freeze({
  id: 'placeholder-marker',
  file: 'placeholder-marker.png',
  width: 16,
  height: 32,
  tipAnchor: Object.freeze({ x: 8, y: 30 }),
  rest: Object.freeze({ x: -40, y: -40 }),
  liftOffset: Object.freeze({ x: 0, y: -12 }),
});

/**
 * Build RGBA pixels for the placeholder marker (opaque navy body, light tip).
 * @returns {Uint8Array}
 */
export function buildPlaceholderPenPixels() {
  const { width, height } = PLACEHOLDER_PEN;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const cx = 8;
      // Tapered capsule: wider near the top (cap), narrow toward the tip.
      const half = 2.2 + (1 - y / (height - 1)) * 3.5;
      const dx = x + 0.5 - cx;
      if (dx * dx > half * half) continue;
      const i = (y * width + x) * 4;
      const nearTip = y >= height - 4;
      pixels[i] = nearTip ? 220 : 32;
      pixels[i + 1] = nearTip ? 80 : 64;
      pixels[i + 2] = nearTip ? 40 : 140;
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}
