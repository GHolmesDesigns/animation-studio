// @ts-check
// Draws one frame of a prepared scene (decision records 0005, 0015, 0020, 0021, 0063).
//
// A software rasterizer with no dependencies and no clock or randomness, so the
// same timeline, frame, and optional layer rasters give the same bytes
// everywhere. It only uses +, -, *, / and sqrt (all exactly rounded by IEEE 754),
// never trigonometry or Math.hypot. Preview and export both call renderFrame;
// there is no second renderer.

import {
  fadeCoverage,
  penSuppressedAt,
  revealProgress,
  wipePixelVisible,
} from '../project/reveal.js';
import { contourRevealDiameterPx } from './contour-weight.js';
import { FILL_SWEEP_BRUSH_DIAMETER_PX } from './fill-sweep.js';
import {
  applyMatrixAboutCentre,
  flippedLocal,
  hasAffineTransform,
  invertMatrix,
  isIdentityTransform,
  mirrorPointAboutBounds,
  normalizeLayerTransform,
  sampleBilinearRgba,
  transformOpacityCoverage,
  transformedLayerBounds,
} from './layer-transform.js';
import { compositePen, penPlacement } from './pen.js';
import { assertFrame, drawnLength, frameToTicks, strokePortion } from './timeline.js';
import { unreachedParts } from './unreached-parts.js';

/** Opaque white paper behind the strokes. */
export const BACKGROUND = Object.freeze([255, 255, 255, 255]);
/** Stroke diameter in canvas pixels for each pass (stroke-only path). */
export const PASS_WIDTH = Object.freeze({ fill: 5, shading: 3, ink: 2 });
/**
 * Default round-brush diameter for mask-revealing a layer PNG along drawn paths
 * (decision 0020). Covers the measured ~4.6 px ink width on scene 005.
 */
export const DEFAULT_REVEAL_BRUSH_DIAMETER_PX = 6;
/** Sentinel in the top-opaque stack map: no fully opaque layer covers the pixel. */
const NO_OPAQUE_STACK = 255;

/**
 * @typedef {{ width: number, height: number, data: Uint8Array }} Target
 * @typedef {import('./layer-rasters.js').LayerRaster} LayerRaster
 * @typedef {import('./pen.js').PenSprite} PenSprite
 */

/**
 * @param {number} width
 * @param {number} height
 * @returns {Target}
 */
export function createTarget(width, height) {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

/**
 * Draw `frame` of `timeline` into `target`, replacing whatever it held.
 *
 * Without layer rasters, strokes paint in layer stacking order (fills, shading,
 * ink inside a layer); each shows only the part the pen has drawn by that frame
 * (decision 0005). With layer rasters (decision 0015 / 0020 / 0063), completed
 * layers show their whole PNG. Incomplete layers reveal the PNG under one round
 * brush swept along the drawn portion of their contour paths (ink and shading)
 * at that layer's line weight. A part of a line that brush never reaches appears
 * when the pen is nearest to it (decision 0096). Fill-pass polylines are not
 * painted while the layer is incomplete, so a solid is not uncovered by a
 * construction scribble.
 * Lower-layer pixels are omitted wherever an upper layer is fully opaque in the
 * final still. When a pen sprite is supplied it composites last (decision 0021);
 * omitting it keeps bytes identical to the pre-pen engine.
 *
 * @param {Target} target RGBA, same size as the scene canvas
 * @param {import('./timeline.js').Timeline} timeline
 * @param {number} frame integer from 0 to timeline.durationFrames
 * @param {ReadonlyMap<string, LayerRaster> | null} [layerRasters]
 * @param {PenSprite | null} [pen]
 * @returns {Target}
 */
export function renderFrame(target, timeline, frame, layerRasters = null, pen = null) {
  assertFrame(timeline, frame);
  const { width, height } = timeline.canvas;
  if (target.width !== width || target.height !== height || target.data.length !== width * height * 4) {
    throw new RangeError(`The target must be ${width}×${height} RGBA to render this scene.`);
  }
  const { data } = target;
  for (let i = 0; i < data.length; i += 4) data.set(BACKGROUND, i);

  const ticks = frameToTicks(frame);
  const hidden = hiddenLayerIds(timeline, ticks);
  /** @type {Map<string, import('../project/reveal.js').TimelineReveal>} */
  const revealByLayer = new Map((timeline.reveals ?? []).map((r) => [r.layerId, r]));
  if (layerRasters === null || layerRasters.size === 0) {
    paintStrokeOnly(target, timeline, ticks);
  } else {
    const rastersNow = hidden.size === 0 ? layerRasters : rastersExcept(layerRasters, hidden);
    const order = orderedLayerIds(timeline, rastersNow);
    const occlusion = occlusionMapsFor(width, height, order, rastersNow);
    for (const layerId of order) {
      if (hidden.has(layerId)) continue;
      const raster = rastersNow.get(layerId);
      if (!raster) {
        paintLayerStrokes(target, timeline, layerId, ticks);
        continue;
      }
      const reveal = revealByLayer.get(layerId);
      if (reveal) {
        paintLayerReveal(target, raster, reveal, ticks, occlusion);
        continue;
      }
      if (layerComplete(timeline, layerId, ticks)) {
        blitLayerRasterVisible(target, raster, occlusion.visible.get(layerId), occlusion.top);
      } else {
        revealLayerUnderBrush(target, timeline, layerId, ticks, raster, occlusion.top);
      }
    }
  }

  if (pen !== null && !penSuppressedAt(timeline, ticks)) {
    compositePen(target, pen, penPlacement(timeline, frame, pen));
  }
  return target;
}

/**
 * @typedef {{
 *   width: number,
 *   height: number,
 *   orderKey: string,
 *   top: Uint8Array,
 *   visible: Map<string, Int32Array>,
 * }} OcclusionMaps
 */

/** @type {WeakMap<object, OcclusionMaps>} */
const OCCLUSION_CACHE = new WeakMap();
/** @type {WeakMap<object, Map<string, ReadonlyMap<string, LayerRaster>>>} */
const RASTER_FILTERS = new WeakMap();

/**
 * Layers held until a later tick (decision 0069). Empty when none are waiting.
 * @param {import('./timeline.js').Timeline} timeline
 * @param {number} ticks
 * @returns {Set<string>}
 */
function hiddenLayerIds(timeline, ticks) {
  /** @type {Set<string>} */
  const hidden = new Set(timeline.composeHidden ?? []);
  for (const row of timeline.appears ?? []) {
    if (ticks < row.ticks) hidden.add(row.layerId);
  }
  return hidden;
}

/**
 * The same raster map without layers that are still held. Cached so occlusion
 * for a given hold set is built once.
 * @param {ReadonlyMap<string, LayerRaster>} layerRasters
 * @param {Set<string>} hidden
 * @returns {ReadonlyMap<string, LayerRaster>}
 */
function rastersExcept(layerRasters, hidden) {
  const key = [...hidden].sort().join('\0');
  let cache = RASTER_FILTERS.get(layerRasters);
  if (!cache) {
    cache = new Map();
    RASTER_FILTERS.set(layerRasters, cache);
  }
  let filtered = cache.get(key);
  if (!filtered) {
    /** @type {Map<string, LayerRaster>} */
    const next = new Map();
    for (const [id, raster] of layerRasters) {
      if (!hidden.has(id)) next.set(id, raster);
    }
    filtered = next;
    cache.set(key, filtered);
  }
  return filtered;
}

/**
 * Cached final-opaque stack map and per-layer visible src/dst index pairs.
 * @param {number} width
 * @param {number} height
 * @param {string[]} order
 * @param {ReadonlyMap<string, LayerRaster>} layerRasters
 * @returns {OcclusionMaps}
 */
function occlusionMapsFor(width, height, order, layerRasters) {
  const orderKey = order.join('\0');
  const cached = OCCLUSION_CACHE.get(layerRasters);
  if (cached && cached.width === width && cached.height === height && cached.orderKey === orderKey) {
    return cached;
  }
  const top = buildTopOpaqueStack(width, height, order, layerRasters);
  /** @type {Map<string, Int32Array>} */
  const visible = new Map();
  for (const layerId of order) {
    const raster = layerRasters.get(layerId);
    if (!raster) continue;
    visible.set(layerId, buildVisiblePairs(width, height, raster, top));
  }
  const maps = { width, height, orderKey, top, visible };
  OCCLUSION_CACHE.set(layerRasters, maps);
  return maps;
}

/**
 * Pack [srcIndex, dstIndex] pairs for opaque-or-semi pixels not covered by an
 * upper fully-opaque layer. Completed layers blit only these pairs.
 * @param {number} width
 * @param {number} height
 * @param {LayerRaster} raster
 * @param {Uint8Array} topOpaque
 */
function buildVisiblePairs(width, height, raster, topOpaque) {
  const transform = normalizeLayerTransform(raster.transform);
  // Affine layers are resampled at blit time; pairs stay empty.
  if (hasAffineTransform(transform)) return new Int32Array(0);
  const { x: ox, y: oy, width: bw, height: bh } = raster.bounds;
  const { data: src, stackIndex } = raster;
  /** @type {number[]} */
  const pairs = [];
  for (let y = 0; y < bh; y += 1) {
    const ty = oy + y;
    if (ty < 0 || ty >= height) continue;
    for (let x = 0; x < bw; x += 1) {
      const tx = ox + x;
      if (tx < 0 || tx >= width) continue;
      const cover = topOpaque[ty * width + tx];
      if (cover !== NO_OPAQUE_STACK && cover > stackIndex) continue;
      const [sx, sy] = flippedLocal(x, y, bw, bh, transform);
      const si = (sy * bw + sx) * 4;
      if (src[si + 3] === 0) continue;
      pairs.push(si, (ty * width + tx) * 4);
    }
  }
  return Int32Array.from(pairs);
}

/**
 * Convenience: render a frame into a new target.
 * @param {import('./timeline.js').Timeline} timeline
 * @param {number} frame
 * @param {ReadonlyMap<string, LayerRaster> | null} [layerRasters]
 * @param {PenSprite | null} [pen]
 */
export function renderFrameToBitmap(timeline, frame, layerRasters = null, pen = null) {
  return renderFrame(
    createTarget(timeline.canvas.width, timeline.canvas.height),
    timeline,
    frame,
    layerRasters,
    pen,
  );
}

/**
 * Share of a layer's non-transparent pixels that a full brush sweep along every
 * path on that layer never reaches (decision 0020). Those pixels appear only
 * when the layer completes. Returns 0 when the layer has no non-transparent
 * pixels.
 * @param {import('./timeline.js').Timeline} timeline
 * @param {LayerRaster} raster
 * @param {number} [brushDiameterPx]
 */
export function layerNotDrawnShare(timeline, raster, brushDiameterPx = raster.revealBrushDiameterPx) {
  const { width, height } = timeline.canvas;
  const coverage = new Float64Array(width * height);
  for (const stroke of timeline.strokes) {
    if (stroke.layerId !== raster.id) continue;
    const diameter = stroke.pass === 'fill' ? FILL_SWEEP_BRUSH_DIAMETER_PX : brushDiameterPx;
    accumulateStrokeCoverage(coverage, width, height, stroke.points, diameter);
  }
  let opaque = 0;
  let missed = 0;
  const { x: ox, y: oy, width: bw, height: bh } = raster.bounds;
  const { data: src } = raster;
  for (let y = 0; y < bh; y += 1) {
    const ty = oy + y;
    if (ty < 0 || ty >= height) continue;
    for (let x = 0; x < bw; x += 1) {
      const tx = ox + x;
      if (tx < 0 || tx >= width) continue;
      if (src[(y * bw + x) * 4 + 3] === 0) continue;
      opaque += 1;
      if (coverage[ty * width + tx] === 0) missed += 1;
    }
  }
  return opaque === 0 ? 0 : missed / opaque;
}

/**
 * @param {import('./timeline.js').Timeline} timeline
 * @param {ReadonlyMap<string, LayerRaster>} layerRasters
 * @returns {string[]}
 */
function orderedLayerIds(timeline, layerRasters) {
  /** @type {Map<string, number>} */
  const stack = new Map();
  for (const stroke of timeline.strokes) {
    if (!stack.has(stroke.layerId)) stack.set(stroke.layerId, stroke.stackIndex);
  }
  for (const raster of layerRasters.values()) {
    if (!stack.has(raster.id)) stack.set(raster.id, raster.stackIndex);
  }
  return [...stack.entries()]
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .map(([id]) => id);
}

/**
 * A layer is complete when every one of its strokes has finished. Layers with
 * no strokes (static art) are complete immediately so their rasters appear.
 * @param {import('./timeline.js').Timeline} timeline
 * @param {string} layerId
 * @param {number} ticks
 */
function layerComplete(timeline, layerId, ticks) {
  for (const stroke of timeline.strokes) {
    if (stroke.layerId !== layerId) continue;
    if (ticks < stroke.endTicks) return false;
  }
  return true;
}

/**
 * Paint a non-pen reveal (wipe / fade / pop) for one layer. Occlusion against
 * the final still still applies (decision 0020 §3 / 0031).
 * @param {Target} target
 * @param {LayerRaster} raster
 * @param {import('../project/reveal.js').TimelineReveal} reveal
 * @param {number} ticks
 * @param {OcclusionMaps} occlusion
 */
function paintLayerReveal(target, raster, reveal, ticks, occlusion) {
  const progress = revealProgress(reveal, ticks);
  if (progress.kind === 'before') return;
  if (progress.kind === 'complete' || reveal.mode === 'pop') {
    blitLayerRasterVisible(target, raster, occlusion.visible.get(raster.id), occlusion.top);
    return;
  }
  if (reveal.mode === 'fade') {
    const coverage = fadeCoverage(progress.elapsed, progress.duration);
    if (coverage <= 0) return;
    blitLayerRasterFaded(target, raster, occlusion.visible.get(raster.id), coverage, occlusion.top);
    return;
  }
  // wipe
  const direction = reveal.direction ?? 'left-to-right';
  blitLayerRasterWiped(
    target,
    raster,
    occlusion.top,
    direction,
    progress.elapsed,
    progress.duration,
  );
}

/**
 * @param {Target} target
 * @param {LayerRaster} raster
 * @param {Int32Array | undefined} pairs
 * @param {number} coverage 0..1
 */
function blitLayerRasterFaded(target, raster, pairs, coverage, topOpaque = null) {
  if (coverage <= 0) return;
  const transform = normalizeLayerTransform(raster.transform);
  const opacity = transformOpacityCoverage(transform);
  const combined = coverage * opacity;
  if (combined <= 0) return;
  if (hasAffineTransform(transform)) {
    resampleAffineToCanvas(target, raster, null, topOpaque, combined);
    return;
  }
  if (!pairs || pairs.length === 0) return;
  const { data: src } = raster;
  const { data: dst } = target;
  for (let i = 0; i < pairs.length; i += 2) {
    const si = pairs[i];
    const di = pairs[i + 1];
    const srcA = src[si + 3];
    if (srcA === 0) continue;
    const a = (srcA / 255) * combined;
    blendSample(dst, di, src[si], src[si + 1], src[si + 2], a);
  }
}

/**
 * @param {Target} target
 * @param {LayerRaster} raster
 * @param {Uint8Array} topOpaque
 * @param {import('../project/reveal.js').WipeDirection} direction
 * @param {number} elapsed
 * @param {number} duration
 */
function blitLayerRasterWiped(target, raster, topOpaque, direction, elapsed, duration) {
  const { width, height, data: dst } = target;
  const transform = normalizeLayerTransform(raster.transform);
  const opacity = transformOpacityCoverage(transform);
  if (opacity <= 0) return;
  if (hasAffineTransform(transform)) {
    const inverse = invertMatrix(transform.matrix);
    if (!inverse) return;
    const { width: bw, height: bh, data: src, stackIndex } = raster;
    const box = transformedLayerBounds(raster.bounds, transform);
    const x0 = Math.max(0, box.x);
    const y0 = Math.max(0, box.y);
    const x1 = Math.min(width - 1, box.x + box.width - 1);
    const y1 = Math.min(height - 1, box.y + box.height - 1);
    for (let ty = y0; ty <= y1; ty += 1) {
      for (let tx = x0; tx <= x1; tx += 1) {
        if (!wipePixelVisible(direction, tx, ty, width, height, elapsed, duration)) continue;
        const cover = topOpaque[ty * width + tx];
        if (cover !== NO_OPAQUE_STACK && cover > stackIndex) continue;
        const [lx, ly] = canvasToLayerLocal(tx, ty, raster.bounds, transform, inverse);
        const [sx, sy] = flippedLocalContinuous(lx, ly, bw, bh, transform);
        const [r, g, b, srcA] = sampleBilinearRgba(src, bw, bh, sx, sy);
        if (srcA === 0) continue;
        blendSample(dst, (ty * width + tx) * 4, r, g, b, (srcA / 255) * opacity);
      }
    }
    return;
  }
  const { x: ox, y: oy, width: bw, height: bh } = raster.bounds;
  const { data: src, stackIndex } = raster;
  for (let y = 0; y < bh; y += 1) {
    const ty = oy + y;
    if (ty < 0 || ty >= height) continue;
    for (let x = 0; x < bw; x += 1) {
      const tx = ox + x;
      if (tx < 0 || tx >= width) continue;
      if (!wipePixelVisible(direction, tx, ty, width, height, elapsed, duration)) continue;
      const cover = topOpaque[ty * width + tx];
      if (cover !== NO_OPAQUE_STACK && cover > stackIndex) continue;
      const [sx, sy] = flippedLocal(x, y, bw, bh, transform);
      const si = (sy * bw + sx) * 4;
      const srcA = src[si + 3];
      if (srcA === 0) continue;
      blendSample(dst, (ty * width + tx) * 4, src[si], src[si + 1], src[si + 2], (srcA / 255) * opacity);
    }
  }
}

/**
 * For each canvas pixel, the stackIndex of the topmost fully opaque layer PNG
 * pixel, or NO_OPAQUE_STACK when none. Used to hide lower ink under undrawn
 * upper layers (decision 0020).
 * @param {number} width
 * @param {number} height
 * @param {string[]} order
 * @param {ReadonlyMap<string, LayerRaster>} layerRasters
 */
function buildTopOpaqueStack(width, height, order, layerRasters) {
  const top = new Uint8Array(width * height);
  top.fill(NO_OPAQUE_STACK);
  for (const layerId of order) {
    const raster = layerRasters.get(layerId);
    if (!raster) continue;
    const transform = normalizeLayerTransform(raster.transform);
    // Semi-transparent or affinely transformed layers never fully occlude.
    if (transform.opacity < 100 || hasAffineTransform(transform)) continue;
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
 * Map a canvas point back to continuous layer-local coordinates (inverse of
 * flip + stored matrix about the bounds centre). Arithmetic only.
 * @param {number} x
 * @param {number} y
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @param {import('./layer-transform.js').LayerTransform} transform
 * @param {import('./layer-transform.js').TransformMatrix} inverse
 * @returns {[number, number]}
 */
function canvasToLayerLocal(x, y, bounds, transform, inverse) {
  const [mx, my] = applyMatrixAboutCentre(x, y, bounds, inverse);
  const [ux, uy] = mirrorPointAboutBounds(mx, my, bounds, transform);
  return [ux - bounds.x, uy - bounds.y];
}

/**
 * Composite one RGBA sample over a destination pixel with coverage.
 * @param {Uint8Array} dst
 * @param {number} di
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @param {number} a 0..1
 */
function blendSample(dst, di, r, g, b, a) {
  if (a <= 0) return;
  if (a >= 1) {
    dst[di] = r;
    dst[di + 1] = g;
    dst[di + 2] = b;
    dst[di + 3] = 255;
    return;
  }
  const inv = 1 - a;
  dst[di] = Math.round(r * a + dst[di] * inv);
  dst[di + 1] = Math.round(g * a + dst[di + 1] * inv);
  dst[di + 2] = Math.round(b * a + dst[di + 2] * inv);
  dst[di + 3] = 255;
}

/**
 * Continuous flip of layer-local coordinates (matches discrete flippedLocal).
 * @param {number} lx
 * @param {number} ly
 * @param {number} width
 * @param {number} height
 * @param {import('./layer-transform.js').LayerTransform} transform
 * @returns {[number, number]}
 */
function flippedLocalContinuous(lx, ly, width, height, transform) {
  return [
    transform.flipX ? (width - 1) - lx : lx,
    transform.flipY ? (height - 1) - ly : ly,
  ];
}

/**
 * Resample a layer onto the canvas through the stored matrix (and flip).
 * When `localRgba` is set it is already in unflipped layer-local space and is
 * sampled directly; otherwise the layer PNG is sampled with flip applied.
 * @param {Target} target
 * @param {LayerRaster} raster
 * @param {Uint8Array | null} localRgba
 * @param {Uint8Array | null} topOpaque
 * @param {number} opacity
 * @param {((lx: number, ly: number) => number) | null} [coverageAt]
 */
function resampleAffineToCanvas(target, raster, localRgba, topOpaque, opacity, coverageAt = null) {
  if (opacity <= 0) return;
  const transform = normalizeLayerTransform(raster.transform);
  const inverse = invertMatrix(transform.matrix);
  if (!inverse) return;
  const { width, height, data: dst } = target;
  const { width: bw, height: bh, data: src } = raster;
  const source = localRgba ?? src;
  const box = transformedLayerBounds(raster.bounds, transform);
  const x0 = Math.max(0, box.x);
  const y0 = Math.max(0, box.y);
  const x1 = Math.min(width - 1, box.x + box.width - 1);
  const y1 = Math.min(height - 1, box.y + box.height - 1);
  if (x1 < x0 || y1 < y0) return;
  const { stackIndex } = raster;
  for (let ty = y0; ty <= y1; ty += 1) {
    for (let tx = x0; tx <= x1; tx += 1) {
      if (topOpaque) {
        const cover = topOpaque[ty * width + tx];
        if (cover !== NO_OPAQUE_STACK && cover > stackIndex) continue;
      }
      const [lx, ly] = canvasToLayerLocal(tx, ty, raster.bounds, transform, inverse);
      const coverage = coverageAt ? coverageAt(lx, ly) : 1;
      if (coverage <= 0) continue;
      const [sx, sy] = localRgba
        ? [lx, ly]
        : flippedLocalContinuous(lx, ly, bw, bh, transform);
      const [r, g, b, srcA] = sampleBilinearRgba(source, bw, bh, sx, sy);
      if (srcA === 0) continue;
      blendSample(dst, (ty * width + tx) * 4, r, g, b, (srcA / 255) * opacity * coverage);
    }
  }
}

/**
 * @param {Target} target
 * @param {LayerRaster} raster
 * @param {Int32Array | undefined} pairs
 */
function blitLayerRasterVisible(target, raster, pairs, topOpaque = null) {
  const transform = normalizeLayerTransform(raster.transform);
  const opacity = transformOpacityCoverage(transform);
  if (opacity <= 0) return;
  if (hasAffineTransform(transform)) {
    resampleAffineToCanvas(target, raster, null, topOpaque, opacity);
    return;
  }
  if (!pairs || pairs.length === 0) return;
  const { data: src } = raster;
  const { data: dst } = target;
  const identity = isIdentityTransform(transform);
  for (let i = 0; i < pairs.length; i += 2) {
    const si = pairs[i];
    const di = pairs[i + 1];
    const srcA = src[si + 3];
    if (srcA === 0) continue;
    if (identity && srcA === 255) {
      dst[di] = src[si];
      dst[di + 1] = src[si + 1];
      dst[di + 2] = src[si + 2];
      dst[di + 3] = 255;
      continue;
    }
    blendSample(dst, di, src[si], src[si + 1], src[si + 2], (srcA / 255) * opacity);
  }
}

/** @type {WeakMap<object, Map<string, number>>} */
const CONTOUR_DIAMETER = new WeakMap();

/**
 * One contour-brush diameter per layer, cached on the timeline.
 * @param {import('./timeline.js').Timeline} timeline
 * @param {LayerRaster} raster
 */
function contourDiameterFor(timeline, raster) {
  let byLayer = CONTOUR_DIAMETER.get(timeline);
  if (!byLayer) {
    byLayer = new Map();
    CONTOUR_DIAMETER.set(timeline, byLayer);
  }
  const cached = byLayer.get(raster.id);
  if (cached !== undefined) return cached;
  const diameter = contourRevealDiameterPx(raster, timeline.strokes);
  byLayer.set(raster.id, diameter);
  return diameter;
}

/** @type {WeakMap<object, WeakMap<object, import('./unreached-parts.js').UnreachedParts>>} */
const UNREACHED_PARTS = new WeakMap();

/**
 * The parts of `raster` the full contour brush never reaches, and when each
 * appears (decision 0096), worked out once per layer and timeline. A scaled or
 * rotated layer is measured in layer pixels, where its brush paints.
 * @param {import('./timeline.js').Timeline} timeline
 * @param {LayerRaster} raster
 * @param {import('./layer-transform.js').LayerTransform} transform
 * @param {number} diameter
 */
function unreachedPartsFor(timeline, raster, transform, diameter) {
  let byTimeline = UNREACHED_PARTS.get(raster);
  if (!byTimeline) {
    byTimeline = new WeakMap();
    UNREACHED_PARTS.set(raster, byTimeline);
  }
  const cached = byTimeline.get(timeline);
  if (cached !== undefined) return cached;

  const affine = hasAffineTransform(transform);
  const inverse = affine ? invertMatrix(transform.matrix) : null;
  const originX = affine ? 0 : raster.bounds.x;
  const originY = affine ? 0 : raster.bounds.y;
  const { width, height, data } = raster;
  const contour = timeline.strokes
    .filter((s) => s.layerId === raster.id && s.pass !== 'fill')
    .map((s) => ({
      layerId: s.layerId,
      pass: s.pass,
      points: inverse === null
        ? s.points
        : s.points.map(([x, y]) => canvasToLayerLocal(x, y, raster.bounds, transform, inverse)),
      startTicks: s.startTicks,
      endTicks: s.endTicks,
    }));

  const art = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const tx = originX + x;
      const ty = originY + y;
      if (!affine && (tx < 0 || ty < 0 || tx >= timeline.canvas.width || ty >= timeline.canvas.height)) continue;
      const [sx, sy] = flippedLocal(x, y, width, height, transform);
      if (data[(sy * width + sx) * 4 + 3] > 0) art[y * width + x] = 1;
    }
  }
  const coverage = new Float64Array(width * height);
  for (const stroke of contour) {
    accumulateStrokeCoverageLocal(coverage, originX, originY, originX + width - 1, originY + height - 1, width, stroke.points, diameter);
  }
  // The line weight is measured where the brush paints, so it still holds for a
  // flipped or scaled layer.
  const painted = new Uint8Array(width * height * 4);
  for (let i = 0; i < art.length; i += 1) painted[i * 4 + 3] = art[i] * 255;
  const lineWeight = contourRevealDiameterPx({
    id: raster.id,
    stackIndex: raster.stackIndex,
    bounds: { x: originX, y: originY, width, height },
    width,
    height,
    data: painted,
    revealBrushDiameterPx: raster.revealBrushDiameterPx,
    transform: raster.transform,
  }, contour);

  const parts = unreachedParts({
    width,
    height,
    originX,
    originY,
    art,
    coverage,
    // Contours left off the pen (decision 0067) still wait for the layer.
    strokes: contour.filter((s) => s.endTicks > s.startTicks),
    lineWeight,
  });
  byTimeline.set(timeline, parts);
  return parts;
}

/**
 * Reveal `raster` where the contour brush has swept along drawn ink and shading
 * of this layer, at one diameter for the layer (decision 0063), and wherever
 * the pen has passed a part that brush never reaches (decision 0096). Fill-pass
 * polylines are not painted here; a solid appears when the layer completes.
 * @param {Target} target
 * @param {import('./timeline.js').Timeline} timeline
 * @param {string} layerId
 * @param {number} ticks
 * @param {LayerRaster} raster
 * @param {Uint8Array} topOpaque
 */
function revealLayerUnderBrush(target, timeline, layerId, ticks, raster, topOpaque) {
  const transform = normalizeLayerTransform(raster.transform);
  const opacity = transformOpacityCoverage(transform);
  if (opacity <= 0) return;

  const inkDiameter = contourDiameterFor(timeline, raster);
  /** @type {Array<{ points: Array<[number, number]>, diameter: number }>} */
  const portions = [];
  for (const index of timeline.paintOrder) {
    const stroke = timeline.strokes[index];
    if (stroke.layerId !== layerId || stroke.pass === 'fill') continue;
    const length = drawnLength(stroke, ticks);
    if (length < 0 || (length === 0 && stroke.lengthPx > 0)) continue;
    portions.push({ points: strokePortion(stroke, length), diameter: inkDiameter });
  }
  if (portions.length === 0) return;

  const parts = unreachedPartsFor(timeline, raster, transform, inkDiameter);
  let due = 0;
  while (due < parts.ticks.length && parts.ticks[due] <= ticks) due += 1;
  const reached = parts.pixels.subarray(0, due);

  if (hasAffineTransform(transform)) {
    revealAffineLayerUnderBrush(target, raster, transform, portions, reached, topOpaque, opacity);
    return;
  }

  const { width, height } = target;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const maxReach = inkDiameter / 2 + 1;
  for (const portion of portions) {
    for (const [x, y] of portion.points) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  const { x: ox, y: oy, width: bw, height: bh } = raster.bounds;
  for (const k of reached) {
    const x = ox + (k % bw);
    const y = oy + Math.floor(k / bw);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const x0 = Math.max(0, Math.floor(minX - maxReach));
  const y0 = Math.max(0, Math.floor(minY - maxReach));
  const x1 = Math.min(width - 1, Math.ceil(maxX + maxReach));
  const y1 = Math.min(height - 1, Math.ceil(maxY + maxReach));
  if (x1 < x0 || y1 < y0) return;
  const bwCover = x1 - x0 + 1;
  const coverage = new Float64Array(bwCover * (y1 - y0 + 1));
  for (const portion of portions) {
    accumulateStrokeCoverageLocal(coverage, x0, y0, x1, y1, bwCover, portion.points, portion.diameter);
  }
  // A reached part pixel is canvas-clipped already, so it lies inside the box.
  for (const k of reached) {
    coverage[(oy + Math.floor(k / bw) - y0) * bwCover + (ox + (k % bw) - x0)] = 1;
  }

  const { data: src, stackIndex } = raster;
  const { data: dst } = target;
  const ix0 = Math.max(x0, ox);
  const iy0 = Math.max(y0, oy);
  const ix1 = Math.min(x1, ox + bw - 1);
  const iy1 = Math.min(y1, oy + bh - 1);
  for (let ty = iy0; ty <= iy1; ty += 1) {
    for (let tx = ix0; tx <= ix1; tx += 1) {
      const c = coverage[(ty - y0) * bwCover + (tx - x0)];
      if (c === 0) continue;
      const cover = topOpaque[ty * width + tx];
      if (cover !== NO_OPAQUE_STACK && cover > stackIndex) continue;
      const lx = tx - ox;
      const ly = ty - oy;
      const [sx, sy] = flippedLocal(lx, ly, bw, bh, transform);
      const si = (sy * bw + sx) * 4;
      const srcA = src[si + 3];
      if (srcA === 0) continue;
      blendSample(dst, (ty * width + tx) * 4, src[si], src[si + 1], src[si + 2], (srcA / 255) * c * opacity);
    }
  }
}

/**
 * Reveal in layer pixels, then resample through the stored matrix so brush
 * weight scales with the art.
 * @param {Target} target
 * @param {LayerRaster} raster
 * @param {import('./layer-transform.js').LayerTransform} transform
 * @param {Array<{ points: Array<[number, number]>, diameter: number }>} portions
 * @param {Int32Array} reached layer pixels of the parts that have appeared
 * @param {Uint8Array} topOpaque
 * @param {number} opacity
 */
function revealAffineLayerUnderBrush(target, raster, transform, portions, reached, topOpaque, opacity) {
  const inverse = invertMatrix(transform.matrix);
  if (!inverse) return;
  const { width: bw, height: bh } = raster;
  const maxReach = Math.max(...portions.map((p) => p.diameter / 2 + 1));
  /** @type {Array<{ points: Array<[number, number]>, diameter: number }>} */
  const localPortions = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const portion of portions) {
    /** @type {Array<[number, number]>} */
    const localPoints = [];
    for (const [x, y] of portion.points) {
      const [lx, ly] = canvasToLayerLocal(x, y, raster.bounds, transform, inverse);
      localPoints.push([lx, ly]);
      if (lx < minX) minX = lx;
      if (ly < minY) minY = ly;
      if (lx > maxX) maxX = lx;
      if (ly > maxY) maxY = ly;
    }
    localPortions.push({ points: localPoints, diameter: portion.diameter });
  }
  for (const k of reached) {
    const x = k % bw;
    const y = Math.floor(k / bw);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const x0 = Math.max(0, Math.floor(minX - maxReach));
  const y0 = Math.max(0, Math.floor(minY - maxReach));
  const x1 = Math.min(bw - 1, Math.ceil(maxX + maxReach));
  const y1 = Math.min(bh - 1, Math.ceil(maxY + maxReach));
  if (x1 < x0 || y1 < y0) return;
  const bwCover = x1 - x0 + 1;
  const coverage = new Float64Array(bwCover * (y1 - y0 + 1));
  for (const portion of localPortions) {
    accumulateStrokeCoverageLocal(coverage, x0, y0, x1, y1, bwCover, portion.points, portion.diameter);
  }
  for (const k of reached) coverage[(Math.floor(k / bw) - y0) * bwCover + ((k % bw) - x0)] = 1;
  resampleAffineToCanvas(
    target,
    raster,
    null,
    topOpaque,
    opacity,
    (lx, ly) => {
      const ix = Math.round(lx);
      const iy = Math.round(ly);
      if (ix < x0 || iy < y0 || ix > x1 || iy > y1) return 0;
      return coverage[(iy - y0) * bwCover + (ix - x0)];
    },
  );
}

/**
 * @param {Target} target
 * @param {import('./timeline.js').Timeline} timeline
 * @param {number} ticks
 */
function paintStrokeOnly(target, timeline, ticks) {
  const hidden = hiddenLayerIds(timeline, ticks);
  for (const index of timeline.paintOrder) {
    const stroke = timeline.strokes[index];
    if (hidden.has(stroke.layerId)) continue;
    paintOneStroke(target, stroke, ticks);
  }
}

/**
 * @param {Target} target
 * @param {import('./timeline.js').Timeline} timeline
 * @param {string} layerId
 * @param {number} ticks
 */
function paintLayerStrokes(target, timeline, layerId, ticks) {
  for (const index of timeline.paintOrder) {
    const stroke = timeline.strokes[index];
    if (stroke.layerId !== layerId) continue;
    paintOneStroke(target, stroke, ticks);
  }
}

/**
 * @param {Target} target
 * @param {import('./timeline.js').Stroke} stroke
 * @param {number} ticks
 */
function paintOneStroke(target, stroke, ticks) {
  const length = drawnLength(stroke, ticks);
  // Not started, or started this very frame with nothing drawn yet.
  if (length < 0 || (length === 0 && stroke.lengthPx > 0)) return;
  paintStroke(target, strokePortion(stroke, length), PASS_WIDTH[stroke.pass], stroke.color);
}

/**
 * Anti-aliased round-capped polyline. Coverage is the maximum over the
 * polyline's segments so a join is never blended twice.
 * @param {Target} target
 * @param {Array<[number, number]>} points
 * @param {number} diameter
 * @param {string} color #RRGGBB
 */
function paintStroke(target, points, diameter, color) {
  const radius = diameter / 2;
  const reach = radius + 1;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const x0 = Math.max(0, Math.floor(minX - reach));
  const y0 = Math.max(0, Math.floor(minY - reach));
  const x1 = Math.min(target.width - 1, Math.ceil(maxX + reach));
  const y1 = Math.min(target.height - 1, Math.ceil(maxY + reach));
  if (x1 < x0 || y1 < y0) return;
  const w = x1 - x0 + 1;
  const coverage = new Float64Array(w * (y1 - y0 + 1));

  const segments = points.length === 1 ? [[points[0], points[0]]] : points.slice(1).map((p, i) => [points[i], p]);
  for (const [a, b] of segments) {
    const sx0 = Math.max(x0, Math.floor(Math.min(a[0], b[0]) - reach));
    const sx1 = Math.min(x1, Math.ceil(Math.max(a[0], b[0]) + reach));
    const sy0 = Math.max(y0, Math.floor(Math.min(a[1], b[1]) - reach));
    const sy1 = Math.min(y1, Math.ceil(Math.max(a[1], b[1]) + reach));
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    for (let y = sy0; y <= sy1; y += 1) {
      const py = y + 0.5;
      for (let x = sx0; x <= sx1; x += 1) {
        const px = x + 0.5;
        let t = lengthSquared === 0 ? 0 : ((px - a[0]) * dx + (py - a[1]) * dy) / lengthSquared;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const ex = px - (a[0] + t * dx);
        const ey = py - (a[1] + t * dy);
        let c = radius + 0.5 - Math.sqrt(ex * ex + ey * ey);
        if (c <= 0) continue;
        if (c > 1) c = 1;
        const k = (y - y0) * w + (x - x0);
        if (c > coverage[k]) coverage[k] = c;
      }
    }
  }

  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const { data } = target;
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const c = coverage[(y - y0) * w + (x - x0)];
      if (c === 0) continue;
      const o = (y * target.width + x) * 4;
      for (let ch = 0; ch < 3; ch += 1) data[o + ch] = Math.round(data[o + ch] + (rgb[ch] - data[o + ch]) * c);
    }
  }
}

/**
 * Raise a full-canvas `coverage` buffer for not-drawn measurement and for the
 * new-pixel share used when fitting durations (decision 0024 C041 addendum).
 * @param {Float64Array} coverage
 * @param {number} width
 * @param {number} height
 * @param {ReadonlyArray<readonly [number, number]>} points
 * @param {number} diameter
 */
export function accumulateStrokeCoverage(coverage, width, height, points, diameter) {
  if (points.length === 0) return;
  const radius = diameter / 2;
  const reach = radius + 1;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const x0 = Math.max(0, Math.floor(minX - reach));
  const y0 = Math.max(0, Math.floor(minY - reach));
  const x1 = Math.min(width - 1, Math.ceil(maxX + reach));
  const y1 = Math.min(height - 1, Math.ceil(maxY + reach));
  if (x1 < x0 || y1 < y0) return;
  const bw = x1 - x0 + 1;
  const local = new Float64Array(bw * (y1 - y0 + 1));
  accumulateStrokeCoverageLocal(local, x0, y0, x1, y1, bw, points, diameter);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const c = local[(y - y0) * bw + (x - x0)];
      if (c === 0) continue;
      const k = y * width + x;
      if (c > coverage[k]) coverage[k] = c;
    }
  }
}

/**
 * Raise a bbox-local coverage buffer (origin at canvas `x0,y0`).
 * @param {Float64Array} coverage
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 * @param {number} bw
 * @param {ReadonlyArray<readonly [number, number]>} points
 * @param {number} diameter
 */
function accumulateStrokeCoverageLocal(coverage, x0, y0, x1, y1, bw, points, diameter) {
  accumulateStrokeCoverageLocalClipped(coverage, x0, y0, x1, y1, bw, points, diameter, null, 0);
}

/**
 * Like accumulateStrokeCoverageLocal, but when `clip` is set only pixels marked
 * in that full-canvas mask receive coverage (fill-sweep area clip).
 * @param {Float64Array} coverage
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 * @param {number} bw
 * @param {ReadonlyArray<readonly [number, number]>} points
 * @param {number} diameter
 * @param {Uint8Array | null} clip
 * @param {number} canvasWidth
 */
function accumulateStrokeCoverageLocalClipped(coverage, x0, y0, x1, y1, bw, points, diameter, clip, canvasWidth) {
  if (points.length === 0) return;
  const radius = diameter / 2;
  const reach = radius + 1;
  const segments = points.length === 1
    ? [[points[0], points[0]]]
    : points.slice(1).map((p, i) => [points[i], p]);
  for (const [a, b] of segments) {
    const sx0 = Math.max(x0, Math.floor(Math.min(a[0], b[0]) - reach));
    const sx1 = Math.min(x1, Math.ceil(Math.max(a[0], b[0]) + reach));
    const sy0 = Math.max(y0, Math.floor(Math.min(a[1], b[1]) - reach));
    const sy1 = Math.min(y1, Math.ceil(Math.max(a[1], b[1]) + reach));
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    for (let y = sy0; y <= sy1; y += 1) {
      const py = y + 0.5;
      for (let x = sx0; x <= sx1; x += 1) {
        if (clip && clip[y * canvasWidth + x] === 0) continue;
        const px = x + 0.5;
        let t = lengthSquared === 0 ? 0 : ((px - a[0]) * dx + (py - a[1]) * dy) / lengthSquared;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const ex = px - (a[0] + t * dx);
        const ey = py - (a[1] + t * dy);
        let c = radius + 0.5 - Math.sqrt(ex * ex + ey * ey);
        if (c <= 0) continue;
        if (c > 1) c = 1;
        const k = (y - y0) * bw + (x - x0);
        if (c > coverage[k]) coverage[k] = c;
      }
    }
  }
}
