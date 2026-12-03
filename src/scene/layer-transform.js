// @ts-check
// Layer opacity and flip helpers for handoff schema 5 (decision 0079 / C137).
//
// Transforms live on the layer. renderFrame applies them with only +, -, *, /
// and √ — no trigonometry. An omitted transform, or opacity 100 with no flip,
// must keep the pre-transform pixel path.

/**
 * @typedef {{
 *   opacity: number,
 *   flipX: boolean,
 *   flipY: boolean,
 * }} LayerTransform
 */

/**
 * @param {unknown} value
 * @returns {LayerTransform}
 */
export function normalizeLayerTransform(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { opacity: 100, flipX: false, flipY: false };
  }
  const row = /** @type {Record<string, unknown>} */ (value);
  const opacity = Number.isInteger(row.opacity) ? /** @type {number} */ (row.opacity) : 100;
  return {
    opacity: opacity < 0 ? 0 : opacity > 100 ? 100 : opacity,
    flipX: row.flipX === true,
    flipY: row.flipY === true,
  };
}

/**
 * @param {LayerTransform} transform
 */
export function isIdentityTransform(transform) {
  return transform.opacity === 100 && transform.flipX !== true && transform.flipY !== true;
}

/**
 * Coverage multiplier for compositing (0..1).
 * @param {LayerTransform} transform
 */
export function transformOpacityCoverage(transform) {
  return transform.opacity / 100;
}

/**
 * Sample local coordinates inside a layer raster after flip.
 * @param {number} lx
 * @param {number} ly
 * @param {number} width
 * @param {number} height
 * @param {LayerTransform} transform
 * @returns {[number, number]}
 */
export function flippedLocal(lx, ly, width, height, transform) {
  return [
    transform.flipX ? width - 1 - lx : lx,
    transform.flipY ? height - 1 - ly : ly,
  ];
}

/**
 * Mirror a canvas point about a layer's bounds centre (discrete pixel flip).
 * @param {number} x
 * @param {number} y
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @param {LayerTransform} transform
 * @returns {[number, number]}
 */
export function mirrorPointAboutBounds(x, y, bounds, transform) {
  let nx = x;
  let ny = y;
  if (transform.flipX) nx = 2 * bounds.x + bounds.width - 1 - x;
  if (transform.flipY) ny = 2 * bounds.y + bounds.height - 1 - y;
  return [nx, ny];
}

/**
 * @param {ReadonlyArray<readonly [number, number]>} points
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @param {LayerTransform} transform
 * @returns {ReadonlyArray<readonly [number, number]>}
 */
export function mirrorPointsAboutBounds(points, bounds, transform) {
  if (!transform.flipX && !transform.flipY) return points;
  return points.map((pt) => mirrorPointAboutBounds(pt[0], pt[1], bounds, transform));
}
