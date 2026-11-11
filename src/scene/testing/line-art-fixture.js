// Test and fixture support: original synthetic flattened line art.
// A flattened sheet has no layers: a desk edge, a laptop outline and two loose
// cards share one transparent PNG. With `overlap`, card A sits on top of card B,
// so the part of B's outline that is behind A is simply not drawn, which is the
// shape of the pilot's flattened-art draw-order challenge. Contains no studio or
// client artwork.

export const FIXTURE_SIZE = Object.freeze({ width: 320, height: 180 });
export const INK = '#1F2933';
export const STROKE = 3;

/**
 * Geometry (outline centerlines) of the drawn shapes, in pixels.
 * The two T-junctions of the overlap are at (260, 112) and (225, 138).
 */
export const SHAPES = Object.freeze({
  desk: { y: 160 },
  screen: { x0: 60, y0: 40, x1: 180, y1: 105 },
  base: { x0: 45, y0: 112, x1: 195, y1: 124 },
  cardA: { x0: 200, y0: 100, x1: 260, y1: 138 },
  cardB: { x0: 225, y0: 112, x1: 285, y1: 148 },
});

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/**
 * @param {{ overlap?: boolean }} [options] `overlap: false` puts card B clear of card A.
 * @returns {{ width: number, height: number, pixels: Uint8Array }} RGBA, transparent background
 */
export function buildFlattenedLineArt({ overlap = true } = {}) {
  const { width, height } = FIXTURE_SIZE;
  const pixels = new Uint8Array(width * height * 4);
  const [r, g, b] = hex(INK);
  const dot = (x, y) => {
    if (x >= 0 && y >= 0 && x < width && y < height) pixels.set([r, g, b, 255], (y * width + x) * 4);
  };
  const half = Math.floor(STROKE / 2);
  /** Axis-aligned stroke between two points, STROKE pixels thick. */
  const line = (x0, y0, x1, y1, skip) => {
    for (let y = Math.min(y0, y1) - half; y <= Math.max(y0, y1) + half; y += 1) {
      for (let x = Math.min(x0, x1) - half; x <= Math.max(x0, x1) + half; x += 1) {
        if (!skip || !skip(x, y)) dot(x, y);
      }
    }
  };
  const outline = (s, skip) => {
    line(s.x0, s.y0, s.x1, s.y0, skip);
    line(s.x1, s.y0, s.x1, s.y1, skip);
    line(s.x1, s.y1, s.x0, s.y1, skip);
    line(s.x0, s.y1, s.x0, s.y0, skip);
  };

  line(0, SHAPES.desk.y, width - 1, SHAPES.desk.y);
  outline(SHAPES.screen);
  outline(SHAPES.base);

  const a = SHAPES.cardA;
  const bShape = overlap ? SHAPES.cardB : { x0: 268, y0: 112, x1: 316, y1: 148 };
  // Card A is in front: B's outline is not drawn where it would pass under A's body.
  const underA = overlap ? (x, y) => x > a.x0 + half && x < a.x1 - half && y > a.y0 + half && y < a.y1 - half : undefined;
  outline(bShape, underA);
  outline(a);
  return { width, height, pixels };
}

/** Size of the junction-stress fixture (original synthetic art). */
export const STRESS_SIZE = Object.freeze({ width: 240, height: 160 });

/**
 * Synthetic stress sheet for review-region cleanup (C019): one genuine isolated
 * T-junction, a dense cluster of stubs on a thick bar (many skeleton junctions
 * under legacy tuning), and a diagonal crossing. Contains no studio artwork.
 * @returns {{ width: number, height: number, pixels: Uint8Array }}
 */
export function buildJunctionStressLineArt() {
  const { width, height } = STRESS_SIZE;
  const pixels = new Uint8Array(width * height * 4);
  const [r, g, b] = hex(INK);
  const ink = (x, y, thick = STROKE) => {
    const half = Math.floor(thick / 2);
    for (let dy = -half; dy <= half; dy += 1) {
      for (let dx = -half; dx <= half; dx += 1) {
        const xx = Math.round(x + dx);
        const yy = Math.round(y + dy);
        if (xx >= 0 && yy >= 0 && xx < width && yy < height) pixels.set([r, g, b, 255], (yy * width + xx) * 4);
      }
    }
  };
  // Genuine T: horizontal with a vertical ending against it (must stay as review).
  for (let x = 20; x <= 90; x += 1) ink(x, 40);
  for (let y = 40; y <= 80; y += 1) ink(55, y);
  // Dense stub cluster: thick bar with many short verticals (legacy: many regions).
  for (let x = 110; x <= 210; x += 1) ink(x, 90, 4);
  for (let x = 120; x <= 200; x += 6) {
    for (let y = 70; y <= 110; y += 1) ink(x, y);
  }
  // Diagonal crossing of two strokes.
  for (let i = -22; i <= 22; i += 1) {
    ink(60 + i, 120 + i);
    ink(60 + i, 120 - i);
  }
  return { width, height, pixels };
}
