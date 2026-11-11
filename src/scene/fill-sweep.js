// @ts-check
// Find solid/colored areas an ink brush never reaches and propose one back-and-
// forth fill scribble per area (decision 0020 addendum / C023). Pure: no I/O,
// no clock, no randomness. The same pixels and ink paths always yield the same
// sweeps.

/** Agreed not-drawn share ceiling after fill sweeps (card C023; no reviewer override). */
export const FILL_SWEEP_NOT_DRAWN_THRESHOLD = 0.01;
/** Ignore anti-aliased fringes smaller than this many pixels. */
export const FILL_SWEEP_MIN_AREA_PX = 16;
/** Round brush used to uncover a fill area along its scribble. */
export const FILL_SWEEP_BRUSH_DIAMETER_PX = 12;
/** Vertical spacing between scribble rows; less than the fill brush so rows overlap. */
export const FILL_SWEEP_SPACING_PX = 8;
/** Color role written onto proposed fill paths (reveal still uses the PNG). */
export const FILL_SWEEP_COLOR_ROLE = 'fill.sweep';
export const FILL_SWEEP_COLOR = '#1F2933';
export const FILL_SWEEP_METHOD = Object.freeze({ name: 'fill-sweep-scribble', version: 1 });

/**
 * @typedef {{ id: string, points: ReadonlyArray<readonly [number, number]>, areaPx: number, bounds: { x0: number, y0: number, x1: number, y1: number } }} FillSweep
 * @typedef {{
 *   ok: true,
 *   width: number,
 *   height: number,
 *   sweeps: FillSweep[],
 *   stats: { opaquePixels: number, inkCoveredPixels: number, uncoveredPixels: number, areasKept: number, areasDropped: number },
 * }} FillSweepAnalysis
 * @typedef {{ ok: false, code: string, message: string }} FillSweepRefusal
 */

/**
 * Analyse one layer bitmap against its ink polylines and propose fill sweeps.
 *
 * @param {{
 *   width: number,
 *   height: number,
 *   data: Uint8Array,
 *   channels?: 3 | 4,
 *   inkPaths: ReadonlyArray<{ points: ReadonlyArray<readonly [number, number]> }>,
 *   inkBrushDiameterPx?: number,
 *   minAreaPx?: number,
 *   fillBrushDiameterPx?: number,
 *   spacingPx?: number,
 * }} input
 * @returns {FillSweepAnalysis | FillSweepRefusal}
 */
export function analyzeFillSweeps(input) {
  const width = input.width;
  const height = input.height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    return refuse('input.corrupt', 'The layer image has an invalid size.');
  }
  const channels = input.channels ?? 4;
  if (channels !== 3 && channels !== 4) {
    return refuse('input.unsupported-format', 'Only 8-bit RGB or RGBA layer images are supported for fill sweeps.');
  }
  if (input.data.length !== width * height * channels) {
    return refuse('input.corrupt', 'The layer image pixel buffer does not match its size.');
  }

  const inkBrush = input.inkBrushDiameterPx ?? 6;
  const minArea = input.minAreaPx ?? FILL_SWEEP_MIN_AREA_PX;
  const fillBrush = input.fillBrushDiameterPx ?? FILL_SWEEP_BRUSH_DIAMETER_PX;
  const spacing = input.spacingPx ?? FILL_SWEEP_SPACING_PX;
  if (!Number.isInteger(inkBrush) || inkBrush < 1 || inkBrush > 64) {
    return refuse('field.invalid', 'inkBrushDiameterPx must be an integer from 1 to 64.');
  }
  if (!Number.isInteger(minArea) || minArea < 1) {
    return refuse('field.invalid', 'minAreaPx must be a positive integer.');
  }
  if (!Number.isInteger(fillBrush) || fillBrush < 1 || fillBrush > 64) {
    return refuse('field.invalid', 'fillBrushDiameterPx must be an integer from 1 to 64.');
  }
  if (!Number.isInteger(spacing) || spacing < 1 || spacing > fillBrush) {
    return refuse('field.invalid', 'spacingPx must be an integer from 1 to the fill brush diameter.');
  }

  const inkCovered = new Uint8Array(width * height);
  for (const path of input.inkPaths) {
    if (!path || !Array.isArray(path.points)) {
      return refuse('field.invalid', 'Each ink path must list points.');
    }
    stampBrushCoverage(inkCovered, width, height, path.points, inkBrush);
  }

  /** @type {Uint8Array} 1 = opaque and not reached by the ink brush */
  const uncovered = new Uint8Array(width * height);
  let opaquePixels = 0;
  let inkCoveredPixels = 0;
  let uncoveredPixels = 0;
  for (let i = 0; i < width * height; i += 1) {
    const a = channels === 4 ? input.data[i * 4 + 3] : 255;
    if (a === 0) continue;
    opaquePixels += 1;
    if (inkCovered[i] !== 0) {
      inkCoveredPixels += 1;
      continue;
    }
    uncovered[i] = 1;
    uncoveredPixels += 1;
  }

  const components = connectedComponents(uncovered, width, height);
  components.sort((a, b) => a.bounds.y0 - b.bounds.y0 || a.bounds.x0 - b.bounds.x0 || a.seed - b.seed);

  /** @type {FillSweep[]} */
  const sweeps = [];
  let areasDropped = 0;
  for (const comp of components) {
    if (comp.pixels.length < minArea) {
      areasDropped += 1;
      continue;
    }
    const points = scribblePolyline(comp, width, height, spacing);
    if (points.length < 2) {
      areasDropped += 1;
      continue;
    }
    sweeps.push({
      id: `pth_fill_${sweeps.length}`,
      points,
      areaPx: comp.pixels.length,
      bounds: { ...comp.bounds },
    });
  }

  return {
    ok: true,
    width,
    height,
    sweeps,
    stats: {
      opaquePixels,
      inkCoveredPixels,
      uncoveredPixels,
      areasKept: sweeps.length,
      areasDropped,
    },
  };
}

/**
 * Build a per-pixel clip mask for one fill path: the uncovered connected
 * component that the path is meant to sweep. Empty when the path does not meet
 * any uncovered pixel (caller should reveal nothing extra from it).
 *
 * @param {Uint8Array} uncovered 1 = candidate (opaque ∧ not ink-covered)
 * @param {number} width
 * @param {number} height
 * @param {ReadonlyArray<readonly [number, number]>} points
 * @returns {Uint8Array} 1 = inside the fill area
 */
export function fillAreaClipMask(uncovered, width, height, points) {
  const mask = new Uint8Array(width * height);
  let seed = -1;
  for (const [x, y] of points) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= width || iy >= height) continue;
    const i = iy * width + ix;
    if (uncovered[i] !== 0) {
      seed = i;
      break;
    }
    // Path centres may sit on ink; look at the four neighbours.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = ix + dx;
      const ny = iy + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = ny * width + nx;
      if (uncovered[ni] !== 0) {
        seed = ni;
        break;
      }
    }
    if (seed >= 0) break;
  }
  if (seed < 0) return mask;

  /** @type {number[]} */
  const stack = [seed];
  mask[seed] = 1;
  while (stack.length > 0) {
    const i = /** @type {number} */ (stack.pop());
    const x = i % width;
    const y = (i - x) / width;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = ny * width + nx;
      if (mask[ni] !== 0 || uncovered[ni] === 0) continue;
      mask[ni] = 1;
      stack.push(ni);
    }
  }
  return mask;
}

/**
 * Opaque ∧ not covered by any ink brush on this layer (same predicate used to
 * propose sweeps).
 *
 * @param {Uint8Array} data RGBA or RGB
 * @param {number} width
 * @param {number} height
 * @param {3 | 4} channels
 * @param {ReadonlyArray<ReadonlyArray<readonly [number, number]>>} inkPolylines
 * @param {number} inkBrushDiameterPx
 */
export function uncoveredMask(data, width, height, channels, inkPolylines, inkBrushDiameterPx) {
  const inkCovered = new Uint8Array(width * height);
  for (const points of inkPolylines) {
    stampBrushCoverage(inkCovered, width, height, points, inkBrushDiameterPx);
  }
  const uncovered = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const a = channels === 4 ? data[i * 4 + 3] : 255;
    if (a === 0) continue;
    if (inkCovered[i] === 0) uncovered[i] = 1;
  }
  return uncovered;
}

/** @param {string} code @param {string} message @returns {FillSweepRefusal} */
function refuse(code, message) {
  return { ok: false, code, message };
}

/**
 * Binary stamp: pixel centres within the brush radius are marked covered.
 * Matches the C022 "never reaches" idea for area finding (coverage === 0).
 *
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @param {ReadonlyArray<readonly [number, number]>} points
 * @param {number} diameter
 */
function stampBrushCoverage(mask, width, height, points, diameter) {
  if (points.length === 0) return;
  const radius = diameter / 2;
  const reach = radius + 1;
  const segments = points.length === 1
    ? [[points[0], points[0]]]
    : points.slice(1).map((p, i) => [points[i], p]);
  for (const [a, b] of segments) {
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - reach));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0]) + reach));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - reach));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(a[1], b[1]) + reach));
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    for (let y = y0; y <= y1; y += 1) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x += 1) {
        const px = x + 0.5;
        let t = lengthSquared === 0 ? 0 : ((px - a[0]) * dx + (py - a[1]) * dy) / lengthSquared;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const ex = px - (a[0] + t * dx);
        const ey = py - (a[1] + t * dy);
        if (radius + 0.5 - Math.sqrt(ex * ex + ey * ey) > 0) mask[y * width + x] = 1;
      }
    }
  }
}

/**
 * @param {Uint8Array} uncovered
 * @param {number} width
 * @param {number} height
 */
function connectedComponents(uncovered, width, height) {
  const seen = new Uint8Array(width * height);
  /** @type {Array<{ seed: number, pixels: number[], bounds: { x0: number, y0: number, x1: number, y1: number } }>} */
  const out = [];
  for (let i = 0; i < uncovered.length; i += 1) {
    if (uncovered[i] === 0 || seen[i] !== 0) continue;
    /** @type {number[]} */
    const pixels = [];
    /** @type {number[]} */
    const stack = [i];
    seen[i] = 1;
    let x0 = i % width;
    let y0 = (i - x0) / width;
    let x1 = x0;
    let y1 = y0;
    while (stack.length > 0) {
      const cur = /** @type {number} */ (stack.pop());
      pixels.push(cur);
      const x = cur % width;
      const y = (cur - x) / width;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const ni = ny * width + nx;
        if (seen[ni] !== 0 || uncovered[ni] === 0) continue;
        seen[ni] = 1;
        stack.push(ni);
      }
    }
    out.push({ seed: i, pixels, bounds: { x0, y0, x1, y1 } });
  }
  return out;
}

/**
 * Fixed-angle horizontal back-and-forth scribble through the component's rows.
 * Centres stay on pixel centres inside the area (or on the area's bbox edge when
 * a row has no uncovered pixel — reveal clipping still bounds the brush).
 *
 * @param {{ pixels: number[], bounds: { x0: number, y0: number, x1: number, y1: number } }} comp
 * @param {number} width
 * @param {number} height
 * @param {number} spacing
 * @returns {Array<[number, number]>}
 */
function scribblePolyline(comp, width, height, spacing) {
  const inArea = new Uint8Array(width * height);
  for (const i of comp.pixels) inArea[i] = 1;
  const { x0, y0, x1, y1 } = comp.bounds;
  /** @type {Array<[number, number]>} */
  const points = [];
  let rowIndex = 0;
  for (let y = y0; y <= y1; y += spacing) {
    /** @type {number[]} */
    const xs = [];
    for (let x = x0; x <= x1; x += 1) {
      if (inArea[y * width + x] !== 0) xs.push(x);
    }
    if (xs.length === 0) continue;
    const left = xs[0] + 0.5;
    const right = xs[xs.length - 1] + 0.5;
    const cy = y + 0.5;
    if (rowIndex % 2 === 0) {
      appendPoint(points, left, cy);
      appendPoint(points, right, cy);
    } else {
      appendPoint(points, right, cy);
      appendPoint(points, left, cy);
    }
    rowIndex += 1;
  }
  // A short area may have only one row — ensure at least two points.
  if (points.length === 1) {
    const [x, y] = points[0];
    points.push([Math.min(width - 0.5, x + 1), y]);
  }
  return points;
}

/** @param {Array<[number, number]>} points @param {number} x @param {number} y */
function appendPoint(points, x, y) {
  const last = points[points.length - 1];
  if (last && last[0] === x && last[1] === y) return;
  points.push([x, y]);
}
