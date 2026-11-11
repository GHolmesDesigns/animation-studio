// @ts-check
// Draws one frame of a prepared scene (decision records 0005 and 0015).
//
// A software rasterizer with no dependencies and no clock or randomness, so the
// same timeline, frame, and optional layer rasters give the same bytes
// everywhere. It only uses +, -, *, / and sqrt (all exactly rounded by IEEE 754),
// never trigonometry or Math.hypot. Preview and export both call renderFrame;
// there is no second renderer.

import { blitLayerRaster } from './layer-rasters.js';
import { assertFrame, drawnLength, frameToTicks, strokePortion } from './timeline.js';

/** Opaque white paper behind the strokes. */
export const BACKGROUND = Object.freeze([255, 255, 255, 255]);
/** Stroke diameter in canvas pixels for each pass. */
export const PASS_WIDTH = Object.freeze({ fill: 5, shading: 3, ink: 2 });

/**
 * @typedef {{ width: number, height: number, data: Uint8Array }} Target
 * @typedef {import('./layer-rasters.js').LayerRaster} LayerRaster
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
 * (decision 0005). With layer rasters (decision 0015), a layer whose strokes are
 * all complete is replaced by its PNG composited in stack order; incomplete
 * layers still use the stroke-only path.
 *
 * @param {Target} target RGBA, same size as the scene canvas
 * @param {import('./timeline.js').Timeline} timeline
 * @param {number} frame integer from 0 to timeline.durationFrames
 * @param {ReadonlyMap<string, LayerRaster> | null} [layerRasters]
 * @returns {Target}
 */
export function renderFrame(target, timeline, frame, layerRasters = null) {
  assertFrame(timeline, frame);
  const { width, height } = timeline.canvas;
  if (target.width !== width || target.height !== height || target.data.length !== width * height * 4) {
    throw new RangeError(`The target must be ${width}×${height} RGBA to render this scene.`);
  }
  const { data } = target;
  for (let i = 0; i < data.length; i += 4) data.set(BACKGROUND, i);

  const ticks = frameToTicks(frame);
  if (layerRasters === null || layerRasters.size === 0) {
    paintStrokeOnly(target, timeline, ticks);
    return target;
  }

  for (const layerId of orderedLayerIds(timeline, layerRasters)) {
    if (layerComplete(timeline, layerId, ticks)) {
      const raster = layerRasters.get(layerId);
      if (raster) blitLayerRaster(target, raster);
      else paintLayerStrokes(target, timeline, layerId, ticks);
    } else {
      paintLayerStrokes(target, timeline, layerId, ticks);
    }
  }
  return target;
}

/**
 * Convenience: render a frame into a new target.
 * @param {import('./timeline.js').Timeline} timeline
 * @param {number} frame
 * @param {ReadonlyMap<string, LayerRaster> | null} [layerRasters]
 */
export function renderFrameToBitmap(timeline, frame, layerRasters = null) {
  return renderFrame(
    createTarget(timeline.canvas.width, timeline.canvas.height),
    timeline,
    frame,
    layerRasters,
  );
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
 * @param {Target} target
 * @param {import('./timeline.js').Timeline} timeline
 * @param {number} ticks
 */
function paintStrokeOnly(target, timeline, ticks) {
  for (const index of timeline.paintOrder) {
    paintOneStroke(target, timeline.strokes[index], ticks);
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
