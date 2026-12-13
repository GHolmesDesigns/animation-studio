// @ts-check
// One reveal diameter for a drawn layer's finished contours (decision 0063).
//
// The pen follows ink and shading. The diameter is the layer's own line weight
// when that weight is wider than the stored reveal brush, so a thick contour
// is uncovered at its finished width instead of as a thin skeleton. Fill-pass
// polylines are not part of the measurement. The weight is measured in the
// layer's own pixels, so a flip, scale or rotation does not change it. Pure: no
// I/O, no clock, no randomness. Only +, -, *, / and sqrt.

import { normalizeLayerTransform, untransformPointsAboutBounds } from './layer-transform.js';

/** Evenly spaced samples kept per contour path. */
const MAX_SAMPLES = 64;
/** How far a perpendicular walk looks, matching the reveal brush cap. */
const MAX_SIDE_PX = 64;

/**
 * @param {import('./layer-rasters.js').LayerRaster} raster
 * @param {number} x canvas x
 * @param {number} y canvas y
 */
function rasterOpaque(raster, x, y) {
  const lx = Math.floor(x) - raster.bounds.x;
  const ly = Math.floor(y) - raster.bounds.y;
  if (lx < 0 || ly < 0 || lx >= raster.width || ly >= raster.height) return false;
  return raster.data[(ly * raster.width + lx) * 4 + 3] > 0;
}

/**
 * Opaque steps from the sample along one perpendicular, stopping at paper.
 * @param {import('./layer-rasters.js').LayerRaster} raster
 * @param {number} x
 * @param {number} y
 * @param {number} px
 * @param {number} py
 * @param {number} sign
 */
function sideSteps(raster, x, y, px, py, sign) {
  let steps = 0;
  for (let step = 1; step <= MAX_SIDE_PX; step += 1) {
    if (!rasterOpaque(raster, x + px * step * sign, y + py * step * sign)) break;
    steps = step;
  }
  return steps;
}

/**
 * Width of the finished contour at one point. The shorter side is doubled so
 * a solid sitting against the stroke does not count as line weight. The path
 * is a centerline, so both sides match on an isolated stroke.
 * @param {import('./layer-rasters.js').LayerRaster} raster
 * @param {number} x
 * @param {number} y
 * @param {number} px
 * @param {number} py
 */
function widthAt(raster, x, y, px, py) {
  if (!rasterOpaque(raster, x, y)) return 0;
  const left = sideSteps(raster, x, y, px, py, 1);
  const right = sideSteps(raster, x, y, px, py, -1);
  return 2 * Math.min(left, right) + 1;
}

/**
 * @param {import('./layer-rasters.js').LayerRaster} raster
 * @param {ReadonlyArray<readonly [number, number]>} points
 * @returns {number[]}
 */
function collectWidths(raster, points) {
  /** @type {number[]} */
  const widths = [];
  if (points.length === 0) return widths;
  if (points.length === 1) {
    const w = widthAt(raster, points[0][0], points[0][1], 1, 0);
    if (w > 0) widths.push(w);
    return widths;
  }
  /** @type {Array<{a: readonly [number, number], b: readonly [number, number], dx: number, dy: number, len: number, px: number, py: number}>} */
  const segments = [];
  let totalLength = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len === 0) continue;
    segments.push({ a, b, dx, dy, len, px: -dy / len, py: dx / len });
    totalLength += len;
  }
  if (segments.length === 0) return widths;
  const sampleCount = Math.min(MAX_SAMPLES, Math.max(2, Math.ceil(totalLength / 4) + 1));
  let segmentIndex = 0;
  let segmentStart = 0;
  for (let sample = 0; sample < sampleCount; sample += 1) {
    const distance = totalLength * sample / (sampleCount - 1);
    while (segmentIndex < segments.length - 1
      && distance > segmentStart + segments[segmentIndex].len) {
      segmentStart += segments[segmentIndex].len;
      segmentIndex += 1;
    }
    const segment = segments[segmentIndex];
    const t = Math.min(1, (distance - segmentStart) / segment.len);
    const w = widthAt(
      raster,
      segment.a[0] + segment.dx * t,
      segment.a[1] + segment.dy * t,
      segment.px,
      segment.py,
    );
    if (w > 0) widths.push(w);
  }
  return widths;
}

/**
 * Widest sampled finished-contour width in layer pixels, or 0 when no contour sample
 * hits the layer PNG. Each contour is sampled evenly so a thick contour later
 * in the layer cannot be hidden by the layer-wide brush. Fill strokes are ignored.
 * @param {import('./layer-rasters.js').LayerRaster} raster
 * @param {ReadonlyArray<{ layerId: string, pass: string, points: ReadonlyArray<readonly [number, number]> }>} strokes
 * canvas points, already placed by the layer's transform
 */
export function measureContourWeightPx(raster, strokes) {
  const transform = normalizeLayerTransform(raster.transform);
  let widest = 0;
  for (const stroke of strokes) {
    if (stroke.layerId !== raster.id || stroke.pass === 'fill') continue;
    const points = untransformPointsAboutBounds(stroke.points, raster.bounds, transform);
    for (const width of collectWidths(raster, points)) {
      if (width > widest) widest = width;
    }
  }
  return widest;
}

/**
 * Brush diameter for revealing this layer's contours. One integer for the
 * layer: the stored reveal brush, widened to the widest measured contour when the
 * finished line is thicker. Capped at 64, the existing reveal-brush limit.
 * @param {import('./layer-rasters.js').LayerRaster} raster
 * @param {ReadonlyArray<{ layerId: string, pass: string, points: ReadonlyArray<readonly [number, number]> }>} strokes
 */
export function contourRevealDiameterPx(raster, strokes) {
  const measured = measureContourWeightPx(raster, strokes);
  const stored = raster.revealBrushDiameterPx;
  const weight = measured > 0 ? Math.max(stored, measured) : stored;
  if (weight < 1) return 1;
  if (weight > 64) return 64;
  return weight;
}
