// @ts-check
// Paths that uncover no new visible pixels take no draw time (decision 0024
// C041 addendum). Measure matches renderFrame brush, fill clip, and occlusion.

import {
  FILL_SWEEP_BRUSH_DIAMETER_PX,
  fillAreaClipMask,
  uncoveredMask,
} from '../scene/fill-sweep.js';
import {
  DEFAULT_REVEAL_BRUSH_DIAMETER_PX,
  PASS_WIDTH,
  accumulateStrokeCoverage,
} from '../scene/render-frame.js';
import {
  flippedLocal,
  hasAffineTransform,
  isIdentityTransform,
  normalizeLayerTransform,
  strokesInLayerPixels,
  transformPointAboutBounds,
} from '../scene/layer-transform.js';

/** Absolute new-pixel floor: fewer than this → zero draw time. */
export const NEW_PIXEL_ABS_MAX = 50;

/** Relative floor: under this share of the path's brush footprint → zero time. */
export const NEW_PIXEL_SHARE_MAX = 0.02;

/** Sentinel in the top-opaque stack map: no fully opaque upper layer. */
const NO_OPAQUE_STACK = 255;

/**
 * @typedef {import('../scene/timeline.js').Stroke} Stroke
 * @typedef {import('../scene/layer-rasters.js').LayerRaster} LayerRaster
 */

/**
 * True when a path's first-time visible pixels are below the redundancy gate.
 * @param {number} newPixels
 * @param {number} footprintPx brush pixels this path covers (coverage > 0)
 */
export function belowNewPixelThreshold(newPixels, footprintPx) {
  if (!(footprintPx > 0)) return true;
  return newPixels < NEW_PIXEL_ABS_MAX
    || (newPixels / footprintPx) < NEW_PIXEL_SHARE_MAX;
}

/**
 * Path ids that uncover too few new visible pixels and should get zero draw
 * ticks. Walks `strokes` in the given order (draw order for one object).
 *
 * With a layer PNG that has opaque pixels: counts non-transparent PNG pixels
 * newly uncovered under the reveal brush, excluding pixels hidden by an upper
 * opaque layer. Fill sweeps use the fill brush and area clip. Paths and pixels
 * are compared in the layer's own pixels, so a flip, scale or rotation does not
 * change the answer; what hides a pixel is looked up where the pixel is shown.
 *
 * Without opaque PNG content (blank or missing raster): counts newly covered
 * canvas pixels under the stroke-only brush widths, so exact retraces still
 * register as redundant in fixtures.
 *
 * @param {ReadonlyArray<Stroke>} strokes
 * @param {{ width: number, height: number }} canvas
 * @param {LayerRaster | null | undefined} raster
 * @param {ReadonlyMap<string, LayerRaster> | null | undefined} [allRasters]
 * @returns {Set<string>}
 */
export function redundantPathIds(strokes, canvas, raster, allRasters = null) {
  /** @type {Set<string>} */
  const zero = new Set();
  if (strokes.length === 0) return zero;

  const { width, height } = canvas;
  const useRaster = rasterHasOpaque(raster);
  const topOpaque = useRaster
    ? buildTopOpaqueStack(width, height, allRasters ?? (raster ? new Map([[raster.id, raster]]) : new Map()))
    : null;
  const brush = useRaster
    ? (raster?.revealBrushDiameterPx ?? DEFAULT_REVEAL_BRUSH_DIAMETER_PX)
    : null;

  /** @type {Map<string, Uint8Array> | null} */
  let fillClips = null;
  // The paths arrive placed on the canvas; the PNG is read in the layer's own pixels.
  const measured = useRaster && raster ? strokesInLayerPixels(strokes, raster) : strokes;
  const transform = useRaster && raster ? normalizeLayerTransform(raster.transform) : null;
  const moved = transform !== null && !isIdentityTransform(transform);
  if (useRaster && raster) {
    fillClips = fillClipsFor(measured, canvas, raster, brush ?? DEFAULT_REVEAL_BRUSH_DIAMETER_PX);
  }

  const revealed = new Uint8Array(width * height);
  const coverage = new Float64Array(width * height);

  for (const stroke of measured) {
    coverage.fill(0);
    const diameter = useRaster
      ? (stroke.pass === 'fill' ? FILL_SWEEP_BRUSH_DIAMETER_PX : /** @type {number} */ (brush))
      : (PASS_WIDTH[stroke.pass] ?? PASS_WIDTH.ink);
    const clip = stroke.pass === 'fill' && fillClips ? (fillClips.get(stroke.pathId) ?? null) : null;
    if (clip) {
      accumulateStrokeCoverageClipped(coverage, width, height, stroke.points, diameter, clip);
    } else {
      accumulateStrokeCoverage(coverage, width, height, stroke.points, diameter);
    }

    let footprint = 0;
    for (let k = 0; k < coverage.length; k += 1) {
      if (coverage[k] !== 0) footprint += 1;
    }

    let newPixels = 0;
    if (useRaster && raster && topOpaque) {
      const { x: ox, y: oy, width: bw, height: bh } = raster.bounds;
      const { data: src, stackIndex } = raster;
      for (let y = 0; y < bh; y += 1) {
        const ty = oy + y;
        if (ty < 0 || ty >= height) continue;
        for (let x = 0; x < bw; x += 1) {
          const tx = ox + x;
          if (tx < 0 || tx >= width) continue;
          const k = ty * width + tx;
          if (coverage[k] === 0) continue;
          let shown = k;
          if (moved) {
            const [px, py] = transformPointAboutBounds(tx, ty, raster.bounds, transform);
            const cx = Math.round(px);
            const cy = Math.round(py);
            // Shown off the canvas: the pen uncovers nothing anyone sees.
            if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
            shown = cy * width + cx;
          }
          const cover = topOpaque[shown];
          if (cover !== NO_OPAQUE_STACK && cover > stackIndex) continue;
          if (src[(y * bw + x) * 4 + 3] === 0) continue;
          if (revealed[k] === 0) {
            newPixels += 1;
            revealed[k] = 1;
          }
        }
      }
    } else {
      for (let k = 0; k < coverage.length; k += 1) {
        if (coverage[k] === 0) continue;
        if (revealed[k] === 0) {
          newPixels += 1;
          revealed[k] = 1;
        }
      }
    }

    if (belowNewPixelThreshold(newPixels, footprint)) zero.add(stroke.pathId);
  }
  return zero;
}

/**
 * @param {LayerRaster | null | undefined} raster
 */
function rasterHasOpaque(raster) {
  if (!raster) return false;
  const { data } = raster;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0) return true;
  }
  return false;
}

/**
 * @param {number} width
 * @param {number} height
 * @param {ReadonlyMap<string, LayerRaster>} layerRasters
 */
function buildTopOpaqueStack(width, height, layerRasters) {
  const top = new Uint8Array(width * height);
  top.fill(NO_OPAQUE_STACK);
  const order = [...layerRasters.values()]
    .sort((a, b) => a.stackIndex - b.stackIndex || a.id.localeCompare(b.id));
  for (const raster of order) {
    // As in renderFrame: a flipped layer hides what is under its flipped art,
    // and a scaled or rotated one never fully hides anything.
    const transform = normalizeLayerTransform(raster.transform);
    if (hasAffineTransform(transform)) continue;
    const { x: ox, y: oy, width: bw, height: bh } = raster.bounds;
    const { data: src, stackIndex } = raster;
    for (let y = 0; y < bh; y += 1) {
      const ty = oy + y;
      if (ty < 0 || ty >= height) continue;
      for (let x = 0; x < bw; x += 1) {
        const tx = ox + x;
        if (tx < 0 || tx >= width) continue;
        const [sx, sy] = flippedLocal(x, y, bw, bh, transform);
        if (src[(sy * bw + sx) * 4 + 3] !== 255) continue;
        top[ty * width + tx] = stackIndex;
      }
    }
  }
  return top;
}

/**
 * @param {ReadonlyArray<Stroke>} strokes
 * @param {{ width: number, height: number }} canvas
 * @param {LayerRaster} raster
 * @param {number} inkBrush
 */
function fillClipsFor(strokes, canvas, raster, inkBrush) {
  const { width, height } = canvas;
  const canvasRgba = new Uint8Array(width * height * 4);
  const { x: ox, y: oy, width: bw, height: bh } = raster.bounds;
  const { data: src } = raster;
  for (let y = 0; y < bh; y += 1) {
    const ty = oy + y;
    if (ty < 0 || ty >= height) continue;
    for (let x = 0; x < bw; x += 1) {
      const tx = ox + x;
      if (tx < 0 || tx >= width) continue;
      const si = (y * bw + x) * 4;
      if (src[si + 3] === 0) continue;
      canvasRgba.set(src.subarray(si, si + 4), (ty * width + tx) * 4);
    }
  }
  const inkPolylines = strokes
    .filter((stroke) => stroke.pass === 'ink')
    .map((stroke) => stroke.points);
  const uncovered = uncoveredMask(canvasRgba, width, height, 4, inkPolylines, inkBrush);
  /** @type {Map<string, Uint8Array>} */
  const clips = new Map();
  for (const stroke of strokes) {
    if (stroke.pass !== 'fill') continue;
    clips.set(stroke.pathId, fillAreaClipMask(uncovered, width, height, stroke.points));
  }
  return clips;
}

/**
 * Like accumulateStrokeCoverage, but only pixels marked in `clip` receive coverage.
 * @param {Float64Array} coverage
 * @param {number} width
 * @param {number} height
 * @param {ReadonlyArray<readonly [number, number]>} points
 * @param {number} diameter
 * @param {Uint8Array} clip
 */
function accumulateStrokeCoverageClipped(coverage, width, height, points, diameter, clip) {
  if (points.length === 0) return;
  const radius = diameter / 2;
  const reach = radius + 1;
  const segments = points.length === 1
    ? [[points[0], points[0]]]
    : points.slice(1).map((p, i) => [points[i], p]);
  for (const [a, b] of segments) {
    const sx0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - reach));
    const sx1 = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0]) + reach));
    const sy0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - reach));
    const sy1 = Math.min(height - 1, Math.ceil(Math.max(a[1], b[1]) + reach));
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    for (let y = sy0; y <= sy1; y += 1) {
      const py = y + 0.5;
      for (let x = sx0; x <= sx1; x += 1) {
        if (clip[y * width + x] === 0) continue;
        const px = x + 0.5;
        let t = lengthSquared === 0 ? 0 : ((px - a[0]) * dx + (py - a[1]) * dy) / lengthSquared;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const ex = px - (a[0] + t * dx);
        const ey = py - (a[1] + t * dy);
        let c = radius + 0.5 - Math.sqrt(ex * ex + ey * ey);
        if (c <= 0) continue;
        if (c > 1) c = 1;
        const k = y * width + x;
        if (c > coverage[k]) coverage[k] = c;
      }
    }
  }
}
