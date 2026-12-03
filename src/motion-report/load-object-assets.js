// @ts-check
// Load layer PNGs, bounds and the scene reference still for object-start measure.

import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import {
  normalizeLayerTransform,
  transformedLayerBounds,
} from '../scene/layer-transform.js';
import { decodePng } from '../scene/png-decode.js';
import { scaleRgbNearest } from './ssim.js';
import { buildObjectPixelSets } from './object-pixels.js';
import { OBJECT_ANALYSIS_WIDTH, OBJECT_EDGE_BAND_PX } from './targets.js';

/**
 * @typedef {{ code: string, message: string }} MotionError
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {import('./object-pixels.js').ObjectPixelSet} ObjectPixelSet
 */

/**
 * @param {Scene} scene
 * @param {string} projectRoot
 * @returns {{
 *   ok: true,
 *   canvasWidth: number,
 *   canvasHeight: number,
 *   analysisWidth: number,
 *   analysisHeight: number,
 *   referenceRgb: Uint8Array,
 *   pixelSets: ObjectPixelSet[],
 * } | { ok: false, errors: MotionError[] }}
 */
export function loadSceneObjectAssets(scene, projectRoot) {
  /** @type {MotionError[]} */
  const errors = [];
  const sceneDir = isAbsolute(scene.source.directory)
    ? scene.source.directory
    : join(projectRoot, ...scene.source.directory.split('/'));
  if (!existsSync(sceneDir)) {
    return {
      ok: false,
      errors: [{
        code: 'scene.directory-missing',
        message: `Scene folder "${scene.source.directory}" is missing.`,
      }],
    };
  }

  const refPath = join(sceneDir, scene.reference.file);
  if (!existsSync(refPath)) {
    errors.push({
      code: 'reference.missing',
      message: `Reference still "${scene.reference.file}" is missing for scene "${scene.id}".`,
    });
  }

  /** @type {import('./object-pixels.js').LayerBitmap[]} */
  const layerBitmaps = [];
  for (const layer of scene.layers) {
    if (!layer.bounds) {
      errors.push({
        code: 'layer.bounds-missing',
        message: `Layer "${layer.name}" (${layer.id}) has no bounds.`,
      });
      continue;
    }
    const filePath = join(sceneDir, ...layer.file.split('/'));
    if (!existsSync(filePath)) {
      errors.push({
        code: 'layer.png-missing',
        message: `Layer PNG "${layer.file}" is missing for "${layer.name}".`,
      });
      continue;
    }
    try {
      const png = decodePng(readFileSync(filePath));
      const rgba = png.channels === 4
        ? png.data
        : rgbToRgba(png.data, png.width, png.height);
      layerBitmaps.push({
        layerId: layer.id,
        name: layer.name,
        rgba,
        width: png.width,
        height: png.height,
        bounds: transformedLayerBounds(
          layer.bounds,
          normalizeLayerTransform(layer.transform),
        ),
      });
    } catch (e) {
      errors.push({
        code: 'layer.png-unreadable',
        message: `Layer PNG "${layer.file}" could not be decoded: ${/** @type {Error} */ (e).message}`,
      });
    }
  }

  if (errors.length > 0) return { ok: false, errors };

  let refPng;
  try {
    refPng = decodePng(readFileSync(refPath));
  } catch (e) {
    return {
      ok: false,
      errors: [{
        code: 'reference.unreadable',
        message: `Reference still for scene "${scene.id}" could not be decoded: ${/** @type {Error} */ (e).message}`,
      }],
    };
  }
  const refRgbFull = refPng.channels === 3
    ? refPng.data
    : rgbFromRgba(refPng.data, refPng.width, refPng.height);

  const analysisWidth = OBJECT_ANALYSIS_WIDTH;
  const analysisHeight = Math.max(
    1,
    Math.round((scene.canvas.height * analysisWidth) / scene.canvas.width),
  );
  const referenceRgb = scaleRgbNearest(
    refRgbFull,
    refPng.width,
    refPng.height,
    analysisWidth,
    analysisHeight,
  );
  const pixelSets = buildObjectPixelSets(
    layerBitmaps,
    { width: analysisWidth, height: analysisHeight, rgb: referenceRgb },
    {
      canvasWidth: scene.canvas.width,
      canvasHeight: scene.canvas.height,
      edgeBandPx: OBJECT_EDGE_BAND_PX,
    },
  );

  return {
    ok: true,
    canvasWidth: scene.canvas.width,
    canvasHeight: scene.canvas.height,
    analysisWidth,
    analysisHeight,
    referenceRgb,
    pixelSets,
  };
}

/**
 * @param {Uint8Array} rgb
 * @param {number} width
 * @param {number} height
 */
function rgbToRgba(rgb, width, height) {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, p = 0, q = 0; i < width * height; i += 1, p += 3, q += 4) {
    rgba[q] = rgb[p];
    rgba[q + 1] = rgb[p + 1];
    rgba[q + 2] = rgb[p + 2];
    rgba[q + 3] = 255;
  }
  return rgba;
}

/**
 * @param {Uint8Array} rgba
 * @param {number} width
 * @param {number} height
 */
function rgbFromRgba(rgba, width, height) {
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, p = 0, q = 0; i < width * height; i += 1, p += 4, q += 3) {
    rgb[q] = rgba[p];
    rgb[q + 1] = rgba[p + 1];
    rgb[q + 2] = rgba[p + 2];
  }
  return rgb;
}
