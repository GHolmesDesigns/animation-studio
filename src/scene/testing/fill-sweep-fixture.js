// @ts-check
// Original synthetic art for fill-sweep tests (C023): a dark outline ring, a
// solid black blob wider than the ink brush, and a yellow accent square. No
// studio or client artwork.

export const FILL_FIXTURE_SIZE = Object.freeze({ width: 96, height: 72 });
export const FILL_FIXTURE_INK = '#1F2933';
export const FILL_FIXTURE_BLOB = '#111111';
export const FILL_FIXTURE_ACCENT = '#E8B923';

/** Geometry used by the builder and by tests that assert area placement. */
export const FILL_FIXTURE_SHAPES = Object.freeze({
  outline: { x0: 8, y0: 8, x1: 40, y1: 40 },
  blob: { x0: 52, y0: 10, x1: 86, y1: 44 },
  accent: { x0: 58, y0: 50, x1: 78, y1: 64 },
});

/** Ink centreline that traces the outline only (never the blob or accent). */
export const FILL_FIXTURE_INK_PATH = Object.freeze([
  [8, 8], [40, 8], [40, 40], [8, 40], [8, 8],
]);

const hex = (h) => /** @type {[number, number, number]} */ (
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
);

/**
 * @returns {{ width: number, height: number, pixels: Uint8Array }}
 */
export function buildFillSweepFixture() {
  const { width, height } = FILL_FIXTURE_SIZE;
  const pixels = new Uint8Array(width * height * 4);
  const put = (x, y, rgb) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    pixels[i] = rgb[0];
    pixels[i + 1] = rgb[1];
    pixels[i + 2] = rgb[2];
    pixels[i + 3] = 255;
  };
  const stroke = hex(FILL_FIXTURE_INK);
  const blob = hex(FILL_FIXTURE_BLOB);
  const accent = hex(FILL_FIXTURE_ACCENT);

  // Outline ring, 3 px thick (ink brush of 6 px covers it).
  const o = FILL_FIXTURE_SHAPES.outline;
  for (let t = -1; t <= 1; t += 1) {
    for (let x = o.x0; x <= o.x1; x += 1) {
      put(x, o.y0 + t, stroke);
      put(x, o.y1 + t, stroke);
    }
    for (let y = o.y0; y <= o.y1; y += 1) {
      put(o.x0 + t, y, stroke);
      put(o.x1 + t, y, stroke);
    }
  }

  // Solid dark blob wider than the ink brush.
  const b = FILL_FIXTURE_SHAPES.blob;
  for (let y = b.y0; y <= b.y1; y += 1) {
    for (let x = b.x0; x <= b.x1; x += 1) put(x, y, blob);
  }

  // Colored accent.
  const a = FILL_FIXTURE_SHAPES.accent;
  for (let y = a.y0; y <= a.y1; y += 1) {
    for (let x = a.x0; x <= a.x1; x += 1) put(x, y, accent);
  }

  return { width, height, pixels };
}
