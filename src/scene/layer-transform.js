// @ts-check
// Layer opacity, flip, scale and rotation helpers for handoff schema 6
// (decision 0079 / C137–C138).
//
// Transforms live on the layer. Rotation degrees are for editing; the 2×2
// matrix is computed when the transform is saved. renderFrame applies the
// stored matrix with only +, -, *, / and √ — no trigonometry. An omitted
// transform, or opacity 100 with no flip and identity scale/rotation, must
// keep the pre-transform pixel path.

/** Fixed decimal places for stored matrix entries (computed at edit time). */
export const MATRIX_DECIMALS = 9;

/**
 * @typedef {{ a: number, b: number, c: number, d: number }} TransformMatrix
 * @typedef {{
 *   opacity: number,
 *   flipX: boolean,
 *   flipY: boolean,
 *   scaleX: number,
 *   scaleY: number,
 *   rotationDeg: number,
 *   matrix: TransformMatrix,
 * }} LayerTransform
 */

const IDENTITY_MATRIX = Object.freeze({ a: 1, b: 0, c: 0, d: 1 });

/**
 * @param {number} value
 * @param {number} [decimals]
 */
export function roundMatrixEntry(value, decimals = MATRIX_DECIMALS) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Normalize rotation degrees into (−180, 180].
 * @param {number} deg
 */
export function normalizeRotationDeg(deg) {
  if (!Number.isFinite(deg)) return 0;
  let r = deg;
  while (r <= -180) r += 360;
  while (r > 180) r -= 360;
  return roundMatrixEntry(r, 6);
}

/**
 * Build the 2×2 matrix from scale and rotation (trig only at edit time).
 * Column-vector form: [x'] = [a b; c d] [x; y] after scale then rotate.
 * @param {number} scaleX
 * @param {number} scaleY
 * @param {number} rotationDeg
 * @returns {TransformMatrix}
 */
export function computeTransformMatrix(scaleX, scaleY, rotationDeg) {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    a: roundMatrixEntry(cos * scaleX),
    b: roundMatrixEntry(-sin * scaleY),
    c: roundMatrixEntry(sin * scaleX),
    d: roundMatrixEntry(cos * scaleY),
  };
}

/**
 * @param {unknown} value
 * @returns {TransformMatrix}
 */
function readMatrix(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ...IDENTITY_MATRIX };
  }
  const row = /** @type {Record<string, unknown>} */ (value);
  const a = typeof row.a === 'number' && Number.isFinite(row.a) ? row.a : 1;
  const b = typeof row.b === 'number' && Number.isFinite(row.b) ? row.b : 0;
  const c = typeof row.c === 'number' && Number.isFinite(row.c) ? row.c : 0;
  const d = typeof row.d === 'number' && Number.isFinite(row.d) ? row.d : 1;
  return {
    a: roundMatrixEntry(a),
    b: roundMatrixEntry(b),
    c: roundMatrixEntry(c),
    d: roundMatrixEntry(d),
  };
}

/**
 * @param {unknown} value
 * @returns {LayerTransform}
 */
export function normalizeLayerTransform(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {
      opacity: 100,
      flipX: false,
      flipY: false,
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 0,
      matrix: { ...IDENTITY_MATRIX },
    };
  }
  const row = /** @type {Record<string, unknown>} */ (value);
  const opacity = Number.isInteger(row.opacity) ? /** @type {number} */ (row.opacity) : 100;
  const scaleX = typeof row.scaleX === 'number' && Number.isFinite(row.scaleX) ? row.scaleX : 1;
  const scaleY = typeof row.scaleY === 'number' && Number.isFinite(row.scaleY) ? row.scaleY : 1;
  const rotationDeg = typeof row.rotationDeg === 'number' && Number.isFinite(row.rotationDeg)
    ? normalizeRotationDeg(row.rotationDeg)
    : 0;
  const hasStoredMatrix = row.matrix !== undefined;
  const matrix = hasStoredMatrix
    ? readMatrix(row.matrix)
    : computeTransformMatrix(scaleX, scaleY, rotationDeg);
  return {
    opacity: opacity < 0 ? 0 : opacity > 100 ? 100 : opacity,
    flipX: row.flipX === true,
    flipY: row.flipY === true,
    scaleX,
    scaleY,
    rotationDeg,
    matrix,
  };
}

/**
 * @param {LayerTransform} transform
 */
export function hasAffineTransform(transform) {
  return transform.scaleX !== 1
    || transform.scaleY !== 1
    || transform.rotationDeg !== 0
    || transform.matrix.a !== 1
    || transform.matrix.b !== 0
    || transform.matrix.c !== 0
    || transform.matrix.d !== 1;
}

/**
 * @param {LayerTransform} transform
 */
export function isIdentityTransform(transform) {
  return transform.opacity === 100
    && transform.flipX !== true
    && transform.flipY !== true
    && !hasAffineTransform(transform);
}

/**
 * Persistable transform fields (omit identity scale/rotation/matrix).
 * @param {LayerTransform} transform
 * @returns {Record<string, unknown>}
 */
export function serializeLayerTransform(transform) {
  /** @type {Record<string, unknown>} */
  const out = {
    opacity: transform.opacity,
    flipX: transform.flipX === true,
    flipY: transform.flipY === true,
  };
  if (hasAffineTransform(transform)) {
    out.scaleX = transform.scaleX;
    out.scaleY = transform.scaleY;
    out.rotationDeg = transform.rotationDeg;
    out.matrix = {
      a: transform.matrix.a,
      b: transform.matrix.b,
      c: transform.matrix.c,
      d: transform.matrix.d,
    };
  }
  return out;
}

/**
 * Coverage multiplier for compositing (0..1).
 * @param {LayerTransform} transform
 */
export function transformOpacityCoverage(transform) {
  return transform.opacity / 100;
}

/**
 * Pixel-grid centre of a layer's bounds (matches discrete flip).
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @returns {[number, number]}
 */
export function layerBoundsCentre(bounds) {
  return [
    bounds.x + (bounds.width - 1) / 2,
    bounds.y + (bounds.height - 1) / 2,
  ];
}

/**
 * Inverse of a 2×2 matrix. Returns null when the determinant is zero.
 * @param {TransformMatrix} matrix
 * @returns {TransformMatrix | null}
 */
export function invertMatrix(matrix) {
  const det = matrix.a * matrix.d - matrix.b * matrix.c;
  if (det === 0) return null;
  return {
    a: matrix.d / det,
    b: -matrix.b / det,
    c: -matrix.c / det,
    d: matrix.a / det,
  };
}

/**
 * Apply a 2×2 matrix about the layer centre (canvas space).
 * @param {number} x
 * @param {number} y
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @param {TransformMatrix} matrix
 * @returns {[number, number]}
 */
export function applyMatrixAboutCentre(x, y, bounds, matrix) {
  const [cx, cy] = layerBoundsCentre(bounds);
  const dx = x - cx;
  const dy = y - cy;
  return [
    matrix.a * dx + matrix.b * dy + cx,
    matrix.c * dx + matrix.d * dy + cy,
  ];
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

/**
 * Flip then apply the stored matrix about the layer centre (pen / hand path).
 * @param {number} x
 * @param {number} y
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @param {LayerTransform} transform
 * @returns {[number, number]}
 */
export function transformPointAboutBounds(x, y, bounds, transform) {
  const [mx, my] = mirrorPointAboutBounds(x, y, bounds, transform);
  if (!hasAffineTransform(transform)) return [mx, my];
  return applyMatrixAboutCentre(mx, my, bounds, transform.matrix);
}

/**
 * @param {ReadonlyArray<readonly [number, number]>} points
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @param {LayerTransform} transform
 * @returns {ReadonlyArray<readonly [number, number]>}
 */
export function transformPointsAboutBounds(points, bounds, transform) {
  if (isIdentityTransform(transform)) return points;
  if (!hasAffineTransform(transform) && !transform.flipX && !transform.flipY) return points;
  return points.map((pt) => transformPointAboutBounds(pt[0], pt[1], bounds, transform));
}

/**
 * A canvas point back where it was before the layer's flip and matrix: the
 * inverse of transformPointAboutBounds. The flip is undone here, so the layer
 * PNG is read at this point as it is, without flipping again.
 * @param {number} x
 * @param {number} y
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @param {LayerTransform} transform
 * @param {TransformMatrix | null} inverse of the stored matrix; null when the
 * layer is only flipped, so no matrix arithmetic touches the point
 * @returns {[number, number]}
 */
export function untransformPointAboutBounds(x, y, bounds, transform, inverse) {
  const [mx, my] = inverse === null ? [x, y] : applyMatrixAboutCentre(x, y, bounds, inverse);
  return mirrorPointAboutBounds(mx, my, bounds, transform);
}

/**
 * @param {ReadonlyArray<readonly [number, number]>} points canvas points
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @param {LayerTransform} transform
 * @returns {ReadonlyArray<readonly [number, number]>} the same array for a layer
 * with no flip, scale or rotation
 */
export function untransformPointsAboutBounds(points, bounds, transform) {
  const affine = hasAffineTransform(transform);
  if (!affine && !transform.flipX && !transform.flipY) return points;
  const inverse = affine ? invertMatrix(transform.matrix) : null;
  return points.map((pt) => untransformPointAboutBounds(pt[0], pt[1], bounds, transform, inverse));
}

/**
 * Strokes placed on the canvas, back in their layer's own pixels, so they can be
 * measured against the layer PNG. A layer with no flip, scale or rotation gets
 * its strokes back as they are.
 * @template {{ points: ReadonlyArray<readonly [number, number]> }} T
 * @param {ReadonlyArray<T>} strokes strokes of this layer only
 * @param {{ bounds: { x: number, y: number, width: number, height: number }, transform?: unknown }} layer
 * @returns {T[]}
 */
export function strokesInLayerPixels(strokes, layer) {
  const transform = normalizeLayerTransform(layer.transform);
  return strokes.map((stroke) => {
    const points = untransformPointsAboutBounds(stroke.points, layer.bounds, transform);
    return points === stroke.points ? stroke : { ...stroke, points };
  });
}

/**
 * Axis-aligned bounding box of the layer after flip + matrix about centre.
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @param {LayerTransform} transform
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function transformedLayerBounds(bounds, transform) {
  if (!hasAffineTransform(transform) && !transform.flipX && !transform.flipY) {
    return { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
  }
  const corners = /** @type {const} */ ([
    [bounds.x, bounds.y],
    [bounds.x + bounds.width - 1, bounds.y],
    [bounds.x, bounds.y + bounds.height - 1],
    [bounds.x + bounds.width - 1, bounds.y + bounds.height - 1],
  ]);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of corners) {
    const [tx, ty] = transformPointAboutBounds(x, y, bounds, transform);
    if (tx < minX) minX = tx;
    if (ty < minY) minY = ty;
    if (tx > maxX) maxX = tx;
    if (ty > maxY) maxY = ty;
  }
  const x0 = Math.floor(minX);
  const y0 = Math.floor(minY);
  const x1 = Math.ceil(maxX);
  const y1 = Math.ceil(maxY);
  return {
    x: x0,
    y: y0,
    width: Math.max(1, x1 - x0 + 1),
    height: Math.max(1, y1 - y0 + 1),
  };
}

/**
 * Deterministic bilinear sample of an RGBA buffer (arithmetic only).
 * Out-of-range samples contribute zero alpha.
 * @param {Uint8Array} data
 * @param {number} width
 * @param {number} height
 * @param {number} x
 * @param {number} y
 * @returns {[number, number, number, number]}
 */
export function sampleBilinearRgba(data, width, height, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return [0, 0, 0, 0];
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  const fx = x - x0;
  const fy = y - y0;
  /** @type {[number, number, number, number]} */
  const acc = [0, 0, 0, 0];
  /** @type {Array<[number, number, number]>} */
  const taps = [
    [x0, y0, (1 - fx) * (1 - fy)],
    [x1, y0, fx * (1 - fy)],
    [x0, y1, (1 - fx) * fy],
    [x1, y1, fx * fy],
  ];
  for (const [sx, sy, w] of taps) {
    if (w === 0) continue;
    if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
    const i = (sy * width + sx) * 4;
    acc[0] += data[i] * w;
    acc[1] += data[i + 1] * w;
    acc[2] += data[i + 2] * w;
    acc[3] += data[i + 3] * w;
  }
  return [
    Math.round(acc[0]),
    Math.round(acc[1]),
    Math.round(acc[2]),
    Math.round(acc[3]),
  ];
}
