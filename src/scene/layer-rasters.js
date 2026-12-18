// @ts-check
// Load prepared layer PNGs for mask-reveal finals (decisions 0015 and 0020).
//
// Rasters are runtime-only: they are never written into authored timelines or
// project JSON. Preview and export load them from the scene's handoff folder.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng } from './png-decode.js';
import { normalizeLayerTransform } from './layer-transform.js';
import { DEFAULT_REVEAL_BRUSH_DIAMETER_PX } from './render-frame.js';

/**
 * @typedef {import('./layer-transform.js').LayerTransform} LayerTransform
 * @typedef {{
 *   id: string,
 *   stackIndex: number,
 *   bounds: { x: number, y: number, width: number, height: number },
 *   width: number,
 *   height: number,
 *   data: Uint8Array,
 *   revealBrushDiameterPx: number,
 *   transform: LayerTransform,
 * }} LayerRaster
 */

/**
 * Convert a decoded PNG into tightly packed RGBA.
 * @param {import('./png-decode.js').Bitmap} bitmap
 * @returns {Uint8Array}
 */
function toRgba(bitmap) {
  if (bitmap.channels === 4) return bitmap.data;
  const out = new Uint8Array(bitmap.width * bitmap.height * 4);
  for (let i = 0, p = 0; i < bitmap.data.length; i += 3, p += 4) {
    out[p] = bitmap.data[i];
    out[p + 1] = bitmap.data[i + 1];
    out[p + 2] = bitmap.data[i + 2];
    out[p + 3] = 255;
  }
  return out;
}

/**
 * Read every layer PNG named by the scene. Insertion order follows stacking
 * (bottom first). Failures throw — callers only load trusted, already-validated
 * handoff folders.
 * @param {import('./import-prepared-scene.js').Scene} scene
 * @returns {ReadonlyMap<string, LayerRaster>}
 */
export function loadLayerRasters(scene) {
  /** @type {Map<string, LayerRaster>} */
  const rasters = new Map();
  for (const layer of scene.layers) {
    // Preview preparation may supply captured bytes so the renderer never
    // reopens a source file that can change while a frame is in flight.
    const captured = scene.source.layerBytes;
    const data = captured?.[layer.file];
    if (captured && !data) throw new Error('A captured layer is missing: ' + layer.file);
    const bytes = captured ? Buffer.from(data) : readFileSync(join(scene.source.directory, ...layer.file.split('/')));
    const bitmap = decodePng(bytes);
    if (bitmap.width !== layer.bounds.width || bitmap.height !== layer.bounds.height) {
      throw new RangeError(
        `Layer "${layer.id}" image is ${bitmap.width}×${bitmap.height} but bounds are ${layer.bounds.width}×${layer.bounds.height}.`,
      );
    }
    rasters.set(layer.id, {
      id: layer.id,
      stackIndex: layer.stackIndex,
      bounds: { ...layer.bounds },
      width: bitmap.width,
      height: bitmap.height,
      data: toRgba(bitmap),
      revealBrushDiameterPx: layer.revealBrushDiameterPx ?? DEFAULT_REVEAL_BRUSH_DIAMETER_PX,
      transform: normalizeLayerTransform(layer.transform),
    });
  }
  return rasters;
}

/**
 * Alpha-composite one layer raster onto a target at its bounds.
 * @param {{ width: number, height: number, data: Uint8Array }} target
 * @param {LayerRaster} raster
 */
export function blitLayerRaster(target, raster) {
  const { x: ox, y: oy, width: bw, height: bh } = raster.bounds;
  const { data: src } = raster;
  const { data: dst, width: tw, height: th } = target;
  for (let y = 0; y < bh; y += 1) {
    const ty = oy + y;
    if (ty < 0 || ty >= th) continue;
    for (let x = 0; x < bw; x += 1) {
      const tx = ox + x;
      if (tx < 0 || tx >= tw) continue;
      const si = (y * bw + x) * 4;
      const a = src[si + 3];
      if (a === 0) continue;
      const di = (ty * tw + tx) * 4;
      if (a === 255) {
        dst[di] = src[si];
        dst[di + 1] = src[si + 1];
        dst[di + 2] = src[si + 2];
        dst[di + 3] = 255;
        continue;
      }
      const alpha = a / 255;
      const inv = 1 - alpha;
      dst[di] = Math.round(src[si] * alpha + dst[di] * inv);
      dst[di + 1] = Math.round(src[si + 1] * alpha + dst[di + 1] * inv);
      dst[di + 2] = Math.round(src[si + 2] * alpha + dst[di + 2] * inv);
      dst[di + 3] = 255;
    }
  }
}
