// @ts-check
// Near-white fill areas take no draw time (decision 0024 C035 addendum).
//
// Decision 0020 §3 already occludes lower layers with upper opaque pixels from
// the first frame, so sweeping a paper-white fill changes nothing visible.

import { fillAreaClipMask, uncoveredMask } from '../scene/fill-sweep.js';
import { DEFAULT_REVEAL_BRUSH_DIAMETER_PX } from '../scene/render-frame.js';
import { strokesInLayerPixels } from '../scene/layer-transform.js';
import { isNearWhiteHex, isNearWhiteRgb } from './draw-duration.js';

/**
 * @typedef {import('../scene/timeline.js').Stroke} Stroke
 * @typedef {import('../scene/layer-rasters.js').LayerRaster} LayerRaster
 */

/**
 * True when every opaque pixel in `clip` is near paper white.
 * An empty clip is not treated as near-white (the stroke keeps normal weight).
 * @param {Uint8Array} canvasRgba full-canvas RGBA
 * @param {Uint8Array} clip 1 = in fill area
 */
export function clipIsNearWhite(canvasRgba, clip) {
  let seen = 0;
  for (let i = 0; i < clip.length; i += 1) {
    if (clip[i] === 0) continue;
    const p = i * 4;
    if (canvasRgba[p + 3] === 0) continue;
    seen += 1;
    if (!isNearWhiteRgb(canvasRgba[p], canvasRgba[p + 1], canvasRgba[p + 2])) {
      return false;
    }
  }
  return seen > 0;
}

/**
 * Expand a bounds-local layer raster onto a full-canvas RGBA buffer.
 * @param {LayerRaster} raster
 * @param {number} width
 * @param {number} height
 */
function rasterToCanvasRgba(raster, width, height) {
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
  return canvasRgba;
}

/**
 * Path ids of fill strokes whose area is near paper white (zero draw time).
 * When a layer raster is present, the fill clip from the PNG decides. Otherwise
 * the stroke's resolved color is used (fixtures without rasters).
 *
 * @param {ReadonlyArray<Stroke>} strokes one object's strokes in draw order
 * @param {{ width: number, height: number }} canvas
 * @param {LayerRaster | null | undefined} raster
 * @returns {Set<string>}
 */
export function nearWhiteFillPathIds(strokes, canvas, raster) {
  /** @type {Set<string>} */
  const zero = new Set();
  const fills = strokes.filter((stroke) => stroke.pass === 'fill');
  if (fills.length === 0) return zero;

  if (!raster) {
    for (const stroke of fills) {
      if (isNearWhiteHex(stroke.color)) zero.add(stroke.pathId);
    }
    return zero;
  }

  const { width, height } = canvas;
  const canvasRgba = rasterToCanvasRgba(raster, width, height);
  // The PNG is read in the layer's own pixels, so the paths are measured there.
  const local = strokesInLayerPixels(strokes, raster);
  const inkPolylines = local
    .filter((stroke) => stroke.pass === 'ink')
    .map((stroke) => stroke.points);
  const brush = raster.revealBrushDiameterPx ?? DEFAULT_REVEAL_BRUSH_DIAMETER_PX;
  const uncovered = uncoveredMask(canvasRgba, width, height, 4, inkPolylines, brush);

  for (const stroke of local.filter((s) => s.pass === 'fill')) {
    const clip = fillAreaClipMask(uncovered, width, height, stroke.points);
    if (clipHasOpaquePixels(clip)) {
      if (clipIsNearWhite(canvasRgba, clip)) zero.add(stroke.pathId);
    } else if (isNearWhiteHex(stroke.color)) {
      // No uncovered area under the path (stroke-only fixture): use resolved color.
      zero.add(stroke.pathId);
    }
  }
  return zero;
}

/** @param {Uint8Array} clip */
function clipHasOpaquePixels(clip) {
  for (let i = 0; i < clip.length; i += 1) {
    if (clip[i] !== 0) return true;
  }
  return false;
}
