// @ts-check
// Compose still hit-testing, drag-to-translate, and scale/rotate handles.
// Uses layer bounds from the project summary and writes through the studio
// layer-translate / layer-scale-rotate APIs. Preview stays on compose-preview.js;
// handle drags update only the overlay until release.

import { composeSceneRow } from './compose-layers.js';

/** Scale limits mirrored from the studio layer-scale-rotate route. */
export const COMPOSE_SCALE_MIN = 0.1;
export const COMPOSE_SCALE_MAX = 10;

/** Hit radius for handles in project pixels. */
export const COMPOSE_HANDLE_HIT_PX = 10;

/** Distance from the top edge midpoint to the rotation handle. */
export const COMPOSE_ROTATION_HANDLE_OFFSET = 28;

/** Shift+rotate snap increment in degrees. */
export const COMPOSE_ROTATION_SNAP_DEG = 15;

/**
 * @typedef {{
 *   id: string,
 *   name: string,
 *   stackIndex: number,
 *   hidden?: boolean,
 *   locked?: boolean,
 *   offsetX?: number,
 *   offsetY?: number,
 *   bounds?: { x: number, y: number, width: number, height: number },
 *   contentBounds?: { width: number, height: number },
 *   transform?: Record<string, unknown>,
 * }} ComposeHitLayer
 * @typedef {{ width: number, height: number }} ComposeCanvasSize
 * @typedef {{
 *   naturalWidth: number,
 *   naturalHeight: number,
 *   clientWidth: number,
 *   clientHeight: number,
 *   getBoundingClientRect: () => { left: number, top: number, width: number, height: number },
 * }} ComposePreviewImage
 * @typedef {{ a: number, b: number, c: number, d: number }} ComposeMatrix
 * @typedef {'nw' | 'ne' | 'sw' | 'se'} ComposeCornerId
 * @typedef {{
 *   layerId: string,
 *   locked: boolean,
 *   centre: { x: number, y: number },
 *   corners: Array<{ id: ComposeCornerId, x: number, y: number }>,
 *   rotationHandle: { x: number, y: number },
 *   scaleX: number,
 *   scaleY: number,
 *   rotationDeg: number,
 *   contentWidth: number,
 *   contentHeight: number,
 *   matrix: ComposeMatrix,
 * }} ComposeSelectionFrame
 */

/**
 * Scene canvas size from the summary row. Missing values are zero.
 * @param {Record<string, any> | null | undefined} scene
 * @returns {ComposeCanvasSize}
 */
export function composeSceneCanvasSize(scene) {
  const canvas = scene?.canvas;
  const width = Number.isInteger(canvas?.width) && canvas.width > 0 ? canvas.width : 0;
  const height = Number.isInteger(canvas?.height) && canvas.height > 0 ? canvas.height : 0;
  return { width, height };
}

/**
 * @param {unknown} bounds
 */
function validBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return null;
  const row = /** @type {{ x?: unknown, y?: unknown, width?: unknown, height?: unknown }} */ (bounds);
  if (!Number.isFinite(row.x) || !Number.isFinite(row.y)
    || !Number.isFinite(row.width) || !Number.isFinite(row.height)) {
    return null;
  }
  const width = /** @type {number} */ (row.width);
  const height = /** @type {number} */ (row.height);
  if (width <= 0 || height <= 0) return null;
  return {
    x: /** @type {number} */ (row.x),
    y: /** @type {number} */ (row.y),
    width,
    height,
  };
}

/**
 * @param {unknown} content
 * @returns {{ width: number, height: number } | null}
 */
function validContentSize(content) {
  if (!content || typeof content !== 'object') return null;
  const row = /** @type {{ width?: unknown, height?: unknown }} */ (content);
  if (!Number.isFinite(row.width) || !Number.isFinite(row.height)) return null;
  const width = /** @type {number} */ (row.width);
  const height = /** @type {number} */ (row.height);
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

/**
 * Visible layers with bounds for hit testing, top of stack first.
 * @param {Record<string, any> | null | undefined} scene
 * @returns {ComposeHitLayer[]}
 */
export function composeHitLayersFromScene(scene) {
  const rows = Array.isArray(scene?.layers) ? scene.layers : [];
  /** @type {ComposeHitLayer[]} */
  const layers = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    if (row.hidden === true) continue;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    if (id === '') continue;
    const bounds = validBounds(row.bounds);
    if (!bounds) continue;
    const content = validContentSize(row.contentBounds);
    const transform = row.transform && typeof row.transform === 'object'
      ? /** @type {Record<string, unknown>} */ (row.transform)
      : undefined;
    layers.push({
      id,
      name: typeof row.name === 'string' ? row.name : id,
      stackIndex: Number.isInteger(row.stackIndex) ? row.stackIndex : layers.length,
      hidden: false,
      locked: row.locked === true,
      offsetX: Number.isInteger(row.offsetX) ? row.offsetX : 0,
      offsetY: Number.isInteger(row.offsetY) ? row.offsetY : 0,
      bounds,
      contentBounds: content ?? { width: bounds.width, height: bounds.height },
      transform,
    });
  }
  layers.sort((a, b) => (b.stackIndex ?? 0) - (a.stackIndex ?? 0));
  return layers;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 */
export function composePointHitsBounds(x, y, bounds) {
  return x >= bounds.x && y >= bounds.y
    && x < bounds.x + bounds.width
    && y < bounds.y + bounds.height;
}

/**
 * Pick the topmost visible layer under a project-space point.
 * @param {ComposeHitLayer[]} layers
 * @param {number} x
 * @param {number} y
 * @returns {string | null}
 */
export function composePickLayerAtPoint(layers, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  for (const layer of layers) {
    const bounds = layer.bounds;
    if (!bounds) continue;
    if (composePointHitsBounds(x, y, bounds)) return layer.id;
  }
  return null;
}

/**
 * Map a pointer on the fitted preview PNG back to project canvas coordinates.
 * Pass allowOutside during an active handle drag so scale/rotate can continue
 * when the pointer leaves the image (full-bleed layers need outward drags).
 * @param {ComposePreviewImage} image
 * @param {{ clientX: number, clientY: number }} event
 * @param {ComposeCanvasSize} canvas
 * @param {{ allowOutside?: boolean }} [options]
 */
export function composeProjectPointFromPreview(image, event, canvas, options = {}) {
  if (canvas.width <= 0 || canvas.height <= 0) {
    return { ok: /** @type {const} */ (false), reason: 'no-canvas' };
  }
  const naturalWidth = image.naturalWidth;
  const naturalHeight = image.naturalHeight;
  const clientWidth = image.clientWidth;
  const clientHeight = image.clientHeight;
  if (naturalWidth <= 0 || naturalHeight <= 0 || clientWidth <= 0 || clientHeight <= 0) {
    return { ok: /** @type {const} */ (false), reason: 'no-image' };
  }
  const rect = image.getBoundingClientRect();
  const localX = event.clientX - rect.left;
  const localY = event.clientY - rect.top;
  if (options.allowOutside !== true) {
    if (localX < 0 || localY < 0 || localX > clientWidth || localY > clientHeight) {
      return { ok: /** @type {const} */ (false), reason: 'outside' };
    }
  }
  const nx = (localX / clientWidth) * naturalWidth;
  const ny = (localY / clientHeight) * naturalHeight;
  return {
    ok: /** @type {const} */ (true),
    x: Math.round((nx / naturalWidth) * canvas.width),
    y: Math.round((ny / naturalHeight) * canvas.height),
  };
}

/**
 * Map a project-space point onto the preview element's CSS pixels.
 * @param {ComposePreviewImage} image
 * @param {ComposeCanvasSize} canvas
 * @param {{ x: number, y: number }} point
 */
export function composeCssPointFromProject(image, canvas, point) {
  if (canvas.width <= 0 || canvas.height <= 0) return null;
  const clientWidth = image.clientWidth;
  const clientHeight = image.clientHeight;
  if (clientWidth <= 0 || clientHeight <= 0) return null;
  return {
    x: (point.x / canvas.width) * clientWidth,
    y: (point.y / canvas.height) * clientHeight,
  };
}

/**
 * Absolute translation after a drag in project pixels.
 * @param {{ offsetX: number, offsetY: number }} start
 * @param {{ dx: number, dy: number }} delta
 */
export function composeTranslateOffsetAfterDrag(start, delta) {
  if (!Number.isFinite(delta.dx) || !Number.isFinite(delta.dy)) {
    return { write: /** @type {const} */ (false), reason: 'invalid-delta' };
  }
  const offsetX = Math.round(start.offsetX + delta.dx);
  const offsetY = Math.round(start.offsetY + delta.dy);
  if (!Number.isInteger(offsetX) || !Number.isInteger(offsetY)) {
    return { write: /** @type {const} */ (false), reason: 'non-integer' };
  }
  if (offsetX === start.offsetX && offsetY === start.offsetY) {
    return { write: /** @type {const} */ (false), reason: 'unchanged', offsetX, offsetY };
  }
  return { write: /** @type {const} */ (true), offsetX, offsetY };
}

/**
 * Whether a canvas drag should call layer-translate.
 * @param {{ moved: boolean, locked: boolean }} drag
 */
export function resolveComposeCanvasDrag(drag) {
  if (!drag.moved) return { write: /** @type {const} */ (false), reason: 'click' };
  if (drag.locked) return { write: /** @type {const} */ (false), reason: 'locked' };
  return { write: /** @type {const} */ (true) };
}

/**
 * @param {ComposeHitLayer[]} layers
 * @param {string | null | undefined} layerId
 */
export function composeHitLayerById(layers, layerId) {
  const wanted = typeof layerId === 'string' ? layerId.trim() : '';
  if (wanted === '') return null;
  return layers.find((row) => row.id === wanted) ?? null;
}

/**
 * @param {number} scale
 */
export function clampComposeScale(scale) {
  if (!Number.isFinite(scale)) return COMPOSE_SCALE_MIN;
  if (scale < COMPOSE_SCALE_MIN) return COMPOSE_SCALE_MIN;
  if (scale > COMPOSE_SCALE_MAX) return COMPOSE_SCALE_MAX;
  return scale;
}

/**
 * Normalize rotation into (−180, 180].
 * @param {number} deg
 */
export function normalizeComposeRotationDeg(deg) {
  if (!Number.isFinite(deg)) return 0;
  let r = deg;
  while (r <= -180) r += 360;
  while (r > 180) r -= 360;
  return Math.round(r * 1e6) / 1e6;
}

/**
 * Snap rotation to the nearest multiple of step degrees.
 * @param {number} deg
 * @param {number} [step]
 */
export function snapComposeRotationDeg(deg, step = COMPOSE_ROTATION_SNAP_DEG) {
  if (!Number.isFinite(deg) || !Number.isFinite(step) || step <= 0) return deg;
  return Math.round(deg / step) * step;
}

/**
 * Build a 2×2 matrix from scale and rotation (edit-time trig only).
 * @param {number} scaleX
 * @param {number} scaleY
 * @param {number} rotationDeg
 * @returns {ComposeMatrix}
 */
export function composeMatrixFromScaleRotate(scaleX, scaleY, rotationDeg) {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    a: cos * scaleX,
    b: -sin * scaleY,
    c: sin * scaleX,
    d: cos * scaleY,
  };
}

/**
 * @param {Record<string, unknown> | null | undefined} transform
 * @returns {{
 *   scaleX: number,
 *   scaleY: number,
 *   rotationDeg: number,
 *   flipX: boolean,
 *   flipY: boolean,
 *   matrix: ComposeMatrix,
 * }}
 */
export function composeTransformFromSummary(transform) {
  const row = transform && typeof transform === 'object' ? transform : {};
  const scaleX = typeof row.scaleX === 'number' && Number.isFinite(row.scaleX) ? row.scaleX : 1;
  const scaleY = typeof row.scaleY === 'number' && Number.isFinite(row.scaleY) ? row.scaleY : 1;
  const rotationDeg = typeof row.rotationDeg === 'number' && Number.isFinite(row.rotationDeg)
    ? row.rotationDeg
    : 0;
  const flipX = row.flipX === true;
  const flipY = row.flipY === true;
  const stored = row.matrix && typeof row.matrix === 'object'
    ? /** @type {Record<string, unknown>} */ (row.matrix)
    : null;
  const matrix = stored
    && typeof stored.a === 'number' && Number.isFinite(stored.a)
    && typeof stored.b === 'number' && Number.isFinite(stored.b)
    && typeof stored.c === 'number' && Number.isFinite(stored.c)
    && typeof stored.d === 'number' && Number.isFinite(stored.d)
    ? {
      a: /** @type {number} */ (stored.a),
      b: /** @type {number} */ (stored.b),
      c: /** @type {number} */ (stored.c),
      d: /** @type {number} */ (stored.d),
    }
    : composeMatrixFromScaleRotate(scaleX, scaleY, rotationDeg);
  return { scaleX, scaleY, rotationDeg, flipX, flipY, matrix };
}

/**
 * Oriented selection frame for overlay handles from a summary layer row.
 * @param {ComposeHitLayer | Record<string, any> | null | undefined} layer
 * @param {{
 *   scaleX?: number,
 *   scaleY?: number,
 *   rotationDeg?: number,
 * } | null} [override]
 * @returns {ComposeSelectionFrame | null}
 */
export function composeSelectionFrame(layer, override = null) {
  if (!layer || typeof layer !== 'object') return null;
  const layerId = typeof layer.id === 'string' ? layer.id.trim() : '';
  if (layerId === '') return null;
  const bounds = validBounds(layer.bounds);
  if (!bounds) return null;
  const content = validContentSize(layer.contentBounds)
    ?? { width: bounds.width, height: bounds.height };
  const base = composeTransformFromSummary(
    layer.transform && typeof layer.transform === 'object'
      ? /** @type {Record<string, unknown>} */ (layer.transform)
      : undefined,
  );
  const scaleX = override && Number.isFinite(override.scaleX)
    ? /** @type {number} */ (override.scaleX)
    : base.scaleX;
  const scaleY = override && Number.isFinite(override.scaleY)
    ? /** @type {number} */ (override.scaleY)
    : base.scaleY;
  const rotationDeg = override && Number.isFinite(override.rotationDeg)
    ? /** @type {number} */ (override.rotationDeg)
    : base.rotationDeg;
  const matrix = override
    ? composeMatrixFromScaleRotate(scaleX, scaleY, rotationDeg)
    : base.matrix;
  const centre = {
    x: bounds.x + (bounds.width - 1) / 2,
    y: bounds.y + (bounds.height - 1) / 2,
  };
  const halfW = (content.width - 1) / 2;
  const halfH = (content.height - 1) / 2;
  /** @type {Array<{ id: ComposeCornerId, lx: number, ly: number }>} */
  const locals = [
    { id: 'nw', lx: -halfW, ly: -halfH },
    { id: 'ne', lx: halfW, ly: -halfH },
    { id: 'sw', lx: -halfW, ly: halfH },
    { id: 'se', lx: halfW, ly: halfH },
  ];
  if (base.flipX) {
    for (const corner of locals) corner.lx = -corner.lx;
  }
  if (base.flipY) {
    for (const corner of locals) corner.ly = -corner.ly;
  }
  const corners = locals.map((corner) => ({
    id: corner.id,
    x: matrix.a * corner.lx + matrix.b * corner.ly + centre.x,
    y: matrix.c * corner.lx + matrix.d * corner.ly + centre.y,
  }));
  const topMid = {
    x: (corners[0].x + corners[1].x) / 2,
    y: (corners[0].y + corners[1].y) / 2,
  };
  const outwardX = topMid.x - centre.x;
  const outwardY = topMid.y - centre.y;
  const len = Math.hypot(outwardX, outwardY);
  const ux = len > 0 ? outwardX / len : 0;
  const uy = len > 0 ? outwardY / len : -1;
  return {
    layerId,
    locked: layer.locked === true,
    centre,
    corners,
    rotationHandle: {
      x: topMid.x + ux * COMPOSE_ROTATION_HANDLE_OFFSET,
      y: topMid.y + uy * COMPOSE_ROTATION_HANDLE_OFFSET,
    },
    scaleX,
    scaleY,
    rotationDeg,
    contentWidth: content.width,
    contentHeight: content.height,
    matrix,
  };
}

/**
 * @param {number} x
 * @param {number} y
 * @param {{ x: number, y: number }} point
 * @param {number} radius
 */
function withinRadius(x, y, point, radius) {
  const dx = x - point.x;
  const dy = y - point.y;
  return (dx * dx) + (dy * dy) <= radius * radius;
}

/**
 * Project-space hit radius that keeps roughly COMPOSE_HANDLE_HIT_PX CSS pixels
 * under the pointer when the still is scaled down in the layout.
 * @param {ComposePreviewImage | null | undefined} image
 * @param {ComposeCanvasSize} canvas
 * @param {number} [cssRadius]
 */
export function composeHandleHitRadiusProject(image, canvas, cssRadius = COMPOSE_HANDLE_HIT_PX) {
  if (!image || canvas.width <= 0 || image.clientWidth <= 0) return cssRadius;
  const scale = canvas.width / image.clientWidth;
  if (!Number.isFinite(scale) || scale <= 0) return cssRadius;
  return Math.max(cssRadius, cssRadius * scale);
}

/**
 * Pick a handle under a project-space point. Locked frames have no handles.
 * @param {ComposeSelectionFrame | null | undefined} frame
 * @param {number} x
 * @param {number} y
 * @param {number} [radius]
 * @returns {{ kind: 'scale', corner: ComposeCornerId } | { kind: 'rotate' } | null}
 */
export function composePickHandleAtPoint(frame, x, y, radius = COMPOSE_HANDLE_HIT_PX) {
  if (!frame || frame.locked) return null;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius)) return null;
  if (withinRadius(x, y, frame.rotationHandle, radius)) {
    return { kind: 'rotate' };
  }
  for (const corner of frame.corners) {
    if (withinRadius(x, y, corner, radius)) {
      return { kind: 'scale', corner: corner.id };
    }
  }
  return null;
}

/**
 * Scale after a corner drag. Default is proportional; free=true (Shift) scales axes independently.
 * @param {{
 *   scaleX: number,
 *   scaleY: number,
 *   centre: { x: number, y: number },
 *   startPointer: { x: number, y: number },
 *   matrix: ComposeMatrix,
 * }} start
 * @param {{ x: number, y: number }} pointer
 * @param {{ free?: boolean }} [options]
 */
export function composeScaleAfterCornerDrag(start, pointer, options = {}) {
  const free = options.free === true;
  if (!Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) {
    return { write: /** @type {const} */ (false), reason: 'invalid-pointer' };
  }
  const startDx = start.startPointer.x - start.centre.x;
  const startDy = start.startPointer.y - start.centre.y;
  const startDist = Math.hypot(startDx, startDy);
  if (startDist <= 0) {
    return { write: /** @type {const} */ (false), reason: 'zero-start' };
  }

  if (!free) {
    const currDist = Math.hypot(pointer.x - start.centre.x, pointer.y - start.centre.y);
    const factor = currDist / startDist;
    const scaleX = clampComposeScale(start.scaleX * factor);
    const scaleY = clampComposeScale(start.scaleY * factor);
    if (scaleX === start.scaleX && scaleY === start.scaleY) {
      return { write: /** @type {const} */ (false), reason: 'unchanged', scaleX, scaleY };
    }
    return { write: /** @type {const} */ (true), scaleX, scaleY };
  }

  const det = start.matrix.a * start.matrix.d - start.matrix.b * start.matrix.c;
  if (det === 0) {
    return { write: /** @type {const} */ (false), reason: 'singular' };
  }
  const invA = start.matrix.d / det;
  const invB = -start.matrix.b / det;
  const invC = -start.matrix.c / det;
  const invD = start.matrix.a / det;
  const startLocalX = invA * startDx + invB * startDy;
  const startLocalY = invC * startDx + invD * startDy;
  const currDx = pointer.x - start.centre.x;
  const currDy = pointer.y - start.centre.y;
  const currLocalX = invA * currDx + invB * currDy;
  const currLocalY = invC * currDx + invD * currDy;
  if (Math.abs(startLocalX) < 1e-6 || Math.abs(startLocalY) < 1e-6) {
    return { write: /** @type {const} */ (false), reason: 'zero-axis' };
  }
  const scaleX = clampComposeScale(start.scaleX * (currLocalX / startLocalX));
  const scaleY = clampComposeScale(start.scaleY * (currLocalY / startLocalY));
  if (scaleX === start.scaleX && scaleY === start.scaleY) {
    return { write: /** @type {const} */ (false), reason: 'unchanged', scaleX, scaleY };
  }
  return { write: /** @type {const} */ (true), scaleX, scaleY };
}

/**
 * Rotation after a handle drag about the layer centre. snap=true (Shift) uses 15° steps.
 * @param {{
 *   rotationDeg: number,
 *   centre: { x: number, y: number },
 *   startPointer: { x: number, y: number },
 * }} start
 * @param {{ x: number, y: number }} pointer
 * @param {{ snap?: boolean }} [options]
 */
export function composeRotationAfterDrag(start, pointer, options = {}) {
  if (!Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) {
    return { write: /** @type {const} */ (false), reason: 'invalid-pointer' };
  }
  const startAngle = Math.atan2(
    start.startPointer.y - start.centre.y,
    start.startPointer.x - start.centre.x,
  );
  const currAngle = Math.atan2(pointer.y - start.centre.y, pointer.x - start.centre.x);
  let rotationDeg = start.rotationDeg + ((currAngle - startAngle) * 180) / Math.PI;
  if (options.snap === true) {
    rotationDeg = snapComposeRotationDeg(rotationDeg);
  }
  rotationDeg = normalizeComposeRotationDeg(rotationDeg);
  if (rotationDeg === normalizeComposeRotationDeg(start.rotationDeg) && options.snap !== true) {
    // Allow snap to change even when raw delta is tiny after normalization of start.
  }
  if (rotationDeg === normalizeComposeRotationDeg(start.rotationDeg)) {
    return {
      write: /** @type {const} */ (false),
      reason: 'unchanged',
      rotationDeg,
    };
  }
  return { write: /** @type {const} */ (true), rotationDeg };
}

/**
 * The overlay is an SVG element, which has no `hidden` property: only the
 * attribute shows or hides it.
 * @param {any} overlay
 * @param {boolean} show
 */
function showComposeOverlay(overlay, show) {
  if (show) overlay.removeAttribute?.('hidden');
  else overlay.setAttribute?.('hidden', '');
}

/**
 * Draw or clear the selection overlay SVG for the current frame.
 * @param {any} overlay
 * @param {ComposePreviewImage | null | undefined} image
 * @param {ComposeCanvasSize} canvas
 * @param {ComposeSelectionFrame | null} frame
 */
export function renderComposeSelectionOverlay(overlay, image, canvas, frame) {
  if (!overlay) return;
  if (typeof overlay.replaceChildren === 'function') overlay.replaceChildren();
  else overlay.innerHTML = '';
  if (!frame || !image) {
    showComposeOverlay(overlay, false);
    return;
  }
  const mappedCorners = frame.corners.map((corner) => composeCssPointFromProject(image, canvas, corner));
  if (mappedCorners.some((point) => point == null)) {
    showComposeOverlay(overlay, false);
    return;
  }
  const doc = overlay.ownerDocument ?? globalThis.document;
  if (!doc || typeof doc.createElementNS !== 'function') return;
  const ns = 'http://www.w3.org/2000/svg';
  /**
   * @param {string} tag
   * @param {Record<string, string>} attrs
   */
  function el(tag, attrs) {
    const node = doc.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }
  const points = /** @type {Array<{ x: number, y: number }>} */ (mappedCorners)
    .map((point) => `${point.x},${point.y}`)
    .join(' ');
  // Draw nw → ne → se → sw so the polygon follows the oriented box.
  const ordered = [
    mappedCorners[0],
    mappedCorners[1],
    mappedCorners[3],
    mappedCorners[2],
  ];
  const orderedPoints = /** @type {Array<{ x: number, y: number }>} */ (ordered)
    .map((point) => `${point.x},${point.y}`)
    .join(' ');
  overlay.append(el('polygon', {
    class: 'compose-selection-box',
    points: orderedPoints || points,
    fill: 'none',
  }));
  if (!frame.locked) {
    for (const corner of frame.corners) {
      const css = composeCssPointFromProject(image, canvas, corner);
      if (!css) continue;
      overlay.append(el('rect', {
        class: 'compose-selection-handle compose-selection-handle-scale',
        'data-handle': corner.id,
        x: String(css.x - 4),
        y: String(css.y - 4),
        width: '8',
        height: '8',
      }));
    }
    const rot = composeCssPointFromProject(image, canvas, frame.rotationHandle);
    const topMid = composeCssPointFromProject(image, canvas, {
      x: (frame.corners[0].x + frame.corners[1].x) / 2,
      y: (frame.corners[0].y + frame.corners[1].y) / 2,
    });
    if (rot && topMid) {
      overlay.append(el('line', {
        class: 'compose-selection-rotation-stem',
        x1: String(topMid.x),
        y1: String(topMid.y),
        x2: String(rot.x),
        y2: String(rot.y),
      }));
      overlay.append(el('circle', {
        class: 'compose-selection-handle compose-selection-handle-rotate',
        'data-handle': 'rotate',
        cx: String(rot.x),
        cy: String(rot.y),
        r: '5',
      }));
    }
  }
  showComposeOverlay(overlay, true);
}

/**
 * Bind pointer handlers on the Compose still. Refreshes the still through the
 * caller after a successful translate or scale/rotate write.
 * Pointer events bind to `pointerTarget` when provided (the preview stage) so
 * rotation handles that sit above the image still receive hits; coordinates
 * always map through `image`.
 * @param {ComposePreviewImage | null | undefined} image
 * @param {{
 *   project: Record<string, any> | null | undefined,
 *   sceneId: string | null | undefined,
 *   saveInFlight?: () => boolean,
 *   getSelectedLayerId?: () => string | null | undefined,
 *   overlay?: any,
 *   pointerTarget?: {
 *     addEventListener: (type: string, fn: (event: any) => void, options?: any) => void,
 *     setPointerCapture?: (id: number) => void,
 *     releasePointerCapture?: (id: number) => void,
 *   },
 *   host?: { addEventListener?: (type: string, fn: (event: any) => void, options?: any) => void },
 *   onSelect?: (layerId: string) => void,
 *   onTranslate?: (layerId: string, offsetX: number, offsetY: number) => void | Promise<void>,
 *   onScaleRotate?: (layerId: string, scaleX: number, scaleY: number, rotationDeg: number) => void | Promise<void>,
 * }} handlers
 */
export function bindComposeCanvasPointer(image, handlers) {
  if (!image) {
    return {
      syncOverlay() {},
      cancelDrag() { return false; },
    };
  }
  const pointerTarget = handlers.pointerTarget ?? image;

  /**
   * setPointerCapture/releasePointerCapture throw when the pointer id was not
   * captured (common with synthetic events in tests and some browsers).
   * @param {'set' | 'release'} kind
   * @param {number} pointerId
   */
  function safePointerCapture(kind, pointerId) {
    try {
      if (kind === 'set') pointerTarget.setPointerCapture?.(pointerId);
      else pointerTarget.releasePointerCapture?.(pointerId);
    } catch {
      // Ignore NotFoundError / InvalidStateError from an unmatched capture.
    }
  }

  /**
   * @type {{
   *   kind: 'translate',
   *   layerId: string,
   *   locked: boolean,
   *   startX: number,
   *   startY: number,
   *   offsetX: number,
   *   offsetY: number,
   *   moved: boolean,
   *   pointerId: number,
   *   cancelled: boolean,
   * } | {
   *   kind: 'scale',
   *   layerId: string,
   *   corner: ComposeCornerId,
   *   startX: number,
   *   startY: number,
   *   scaleX: number,
   *   scaleY: number,
   *   rotationDeg: number,
   *   centre: { x: number, y: number },
   *   matrix: ComposeMatrix,
   *   pointerId: number,
   *   cancelled: boolean,
   *   free: boolean,
   *   preview: { scaleX: number, scaleY: number } | null,
   * } | {
   *   kind: 'rotate',
   *   layerId: string,
   *   startX: number,
   *   startY: number,
   *   scaleX: number,
   *   scaleY: number,
   *   rotationDeg: number,
   *   centre: { x: number, y: number },
   *   pointerId: number,
   *   cancelled: boolean,
   *   snap: boolean,
   *   preview: { rotationDeg: number } | null,
   * } | null}
   */
  let drag = null;

  /**
   * @param {{ clientX: number, clientY: number }} event
   * @param {{ allowOutside?: boolean }} [options]
   */
  function projectPoint(event, options = {}) {
    const scene = composeSceneRow(handlers.project, handlers.sceneId);
    const canvas = composeSceneCanvasSize(scene);
    return composeProjectPointFromPreview(image, event, canvas, options);
  }

  function currentSceneLayers() {
    const scene = composeSceneRow(handlers.project, handlers.sceneId);
    return {
      scene,
      canvas: composeSceneCanvasSize(scene),
      layers: composeHitLayersFromScene(scene),
    };
  }

  /**
   * @param {{
   *   scaleX?: number,
   *   scaleY?: number,
   *   rotationDeg?: number,
   * } | null} [override]
   */
  function syncOverlay(override = null) {
    const overlay = handlers.overlay;
    if (!overlay) return;
    const selected = handlers.getSelectedLayerId?.() ?? null;
    const { canvas, layers } = currentSceneLayers();
    const layer = composeHitLayerById(layers, selected);
    const frame = composeSelectionFrame(layer, override);
    renderComposeSelectionOverlay(overlay, image, canvas, frame);
  }

  /**
   * @returns {boolean}
   */
  function cancelDrag() {
    if (!drag) return false;
    drag = null;
    syncOverlay(null);
    return true;
  }

  pointerTarget.addEventListener('pointerdown', (event) => {
    if (handlers.saveInFlight?.() === true) return;
    if (event.button !== 0) return;
    const { canvas, layers } = currentSceneLayers();
    // Handle hit-testing allows outside: the rotation handle sits above the box
    // and outward scale drags leave the image.
    const mappedForHandles = projectPoint(event, { allowOutside: true });
    const selectedId = handlers.getSelectedLayerId?.() ?? null;
    const selected = composeHitLayerById(layers, selectedId);
    const selectedFrame = mappedForHandles.ok
      ? composeSelectionFrame(selected)
      : null;
    const handleRadius = composeHandleHitRadiusProject(image, canvas);
    const handle = selectedFrame
      ? composePickHandleAtPoint(
        selectedFrame,
        mappedForHandles.x,
        mappedForHandles.y,
        handleRadius,
      )
      : null;
    if (handle && selectedFrame && selected && mappedForHandles.ok) {
      const mapped = mappedForHandles;
      if (handle.kind === 'scale') {
        drag = {
          kind: 'scale',
          layerId: selectedFrame.layerId,
          corner: handle.corner,
          startX: mapped.x,
          startY: mapped.y,
          scaleX: selectedFrame.scaleX,
          scaleY: selectedFrame.scaleY,
          rotationDeg: selectedFrame.rotationDeg,
          centre: selectedFrame.centre,
          matrix: selectedFrame.matrix,
          pointerId: event.pointerId,
          cancelled: false,
          free: event.shiftKey === true,
          preview: null,
        };
      } else {
        drag = {
          kind: 'rotate',
          layerId: selectedFrame.layerId,
          startX: mapped.x,
          startY: mapped.y,
          scaleX: selectedFrame.scaleX,
          scaleY: selectedFrame.scaleY,
          rotationDeg: selectedFrame.rotationDeg,
          centre: selectedFrame.centre,
          pointerId: event.pointerId,
          cancelled: false,
          snap: event.shiftKey === true,
          preview: null,
        };
      }
      safePointerCapture('set', event.pointerId);
      event.preventDefault();
      return;
    }

    const mapped = projectPoint(event);
    if (!mapped.ok) return;
    const layerId = composePickLayerAtPoint(layers, mapped.x, mapped.y);
    if (!layerId) return;
    const layer = composeHitLayerById(layers, layerId);
    if (!layer) return;
    handlers.onSelect?.(layerId);
    drag = {
      kind: 'translate',
      layerId,
      locked: layer.locked === true,
      startX: mapped.x,
      startY: mapped.y,
      offsetX: layer.offsetX ?? 0,
      offsetY: layer.offsetY ?? 0,
      moved: false,
      pointerId: event.pointerId,
      cancelled: false,
    };
    safePointerCapture('set', event.pointerId);
    event.preventDefault();
    // Selection changed — draw handles for the new layer.
    queueMicrotask(() => syncOverlay(null));
  });

  pointerTarget.addEventListener('pointermove', (event) => {
    if (!drag || drag.pointerId !== event.pointerId || drag.cancelled) return;
    const handleDrag = drag.kind === 'scale' || drag.kind === 'rotate';
    const mapped = projectPoint(event, { allowOutside: handleDrag });
    if (!mapped.ok) return;

    if (drag.kind === 'translate') {
      if (mapped.x !== drag.startX || mapped.y !== drag.startY) drag.moved = true;
      return;
    }

    if (drag.kind === 'scale') {
      drag.free = event.shiftKey === true;
      const next = composeScaleAfterCornerDrag(
        {
          scaleX: drag.scaleX,
          scaleY: drag.scaleY,
          centre: drag.centre,
          startPointer: { x: drag.startX, y: drag.startY },
          matrix: drag.matrix,
        },
        { x: mapped.x, y: mapped.y },
        { free: drag.free },
      );
      if (next.write === true || next.reason === 'unchanged') {
        drag.preview = { scaleX: next.scaleX, scaleY: next.scaleY };
        syncOverlay({
          scaleX: next.scaleX,
          scaleY: next.scaleY,
          rotationDeg: drag.rotationDeg,
        });
      }
      return;
    }

    drag.snap = event.shiftKey === true;
    const next = composeRotationAfterDrag(
      {
        rotationDeg: drag.rotationDeg,
        centre: drag.centre,
        startPointer: { x: drag.startX, y: drag.startY },
      },
      { x: mapped.x, y: mapped.y },
      { snap: drag.snap },
    );
    const rotationDeg = next.write === true || next.reason === 'unchanged'
      ? next.rotationDeg
      : drag.rotationDeg;
    drag.preview = { rotationDeg };
    syncOverlay({
      scaleX: drag.scaleX,
      scaleY: drag.scaleY,
      rotationDeg,
    });
  });

  /**
   * @param {PointerEvent} event
   */
  function finishDrag(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const current = drag;
    drag = null;
    safePointerCapture('release', event.pointerId);
    if (current.cancelled) {
      syncOverlay(null);
      return;
    }

    if (current.kind === 'translate') {
      const decision = resolveComposeCanvasDrag({
        moved: current.moved,
        locked: current.locked,
      });
      if (decision.write !== true) {
        syncOverlay(null);
        return;
      }
      const mapped = projectPoint(event);
      if (!mapped.ok) {
        syncOverlay(null);
        return;
      }
      const next = composeTranslateOffsetAfterDrag(
        { offsetX: current.offsetX, offsetY: current.offsetY },
        { dx: mapped.x - current.startX, dy: mapped.y - current.startY },
      );
      if (next.write !== true) {
        syncOverlay(null);
        return;
      }
      void handlers.onTranslate?.(current.layerId, next.offsetX, next.offsetY);
      return;
    }

    if (current.kind === 'scale' || current.kind === 'rotate') {
      const handleMapped = projectPoint(event, { allowOutside: true });
      if (!handleMapped.ok) {
        syncOverlay(null);
        return;
      }
      if (current.kind === 'scale') {
        const free = event.shiftKey === true || current.free;
        const next = composeScaleAfterCornerDrag(
          {
            scaleX: current.scaleX,
            scaleY: current.scaleY,
            centre: current.centre,
            startPointer: { x: current.startX, y: current.startY },
            matrix: current.matrix,
          },
          { x: handleMapped.x, y: handleMapped.y },
          { free },
        );
        syncOverlay(null);
        if (next.write !== true) return;
        void handlers.onScaleRotate?.(
          current.layerId,
          next.scaleX,
          next.scaleY,
          current.rotationDeg,
        );
        return;
      }

      const snap = event.shiftKey === true || current.snap;
      const next = composeRotationAfterDrag(
        {
          rotationDeg: current.rotationDeg,
          centre: current.centre,
          startPointer: { x: current.startX, y: current.startY },
        },
        { x: handleMapped.x, y: handleMapped.y },
        { snap },
      );
      syncOverlay(null);
      if (next.write !== true) return;
      void handlers.onScaleRotate?.(
        current.layerId,
        current.scaleX,
        current.scaleY,
        next.rotationDeg,
      );
      return;
    }
  }

  pointerTarget.addEventListener('pointerup', finishDrag);
  pointerTarget.addEventListener('pointercancel', (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag = null;
    safePointerCapture('release', event.pointerId);
    syncOverlay(null);
  });

  handlers.host?.addEventListener?.('keydown', (event) => {
    if (!drag) return;
    if (String(event.key ?? '') !== 'Escape') return;
    if (event.ctrlKey === true || event.metaKey === true || event.altKey === true) return;
    drag.cancelled = true;
    const pointerId = drag.pointerId;
    drag = null;
    safePointerCapture('release', pointerId);
    syncOverlay(null);
    event.preventDefault?.();
    event.stopImmediatePropagation?.();
  }, true);

  image.addEventListener?.('load', () => {
    if (drag && (drag.kind === 'scale' || drag.kind === 'rotate') && drag.preview) {
      if (drag.kind === 'scale') {
        syncOverlay({
          scaleX: drag.preview.scaleX,
          scaleY: drag.preview.scaleY,
          rotationDeg: drag.rotationDeg,
        });
        return;
      }
      syncOverlay({
        scaleX: drag.scaleX,
        scaleY: drag.scaleY,
        rotationDeg: drag.preview.rotationDeg,
      });
      return;
    }
    syncOverlay(null);
  });

  return {
    syncOverlay: () => {
      if (drag && (drag.kind === 'scale' || drag.kind === 'rotate') && drag.preview) {
        if (drag.kind === 'scale') {
          syncOverlay({
            scaleX: drag.preview.scaleX,
            scaleY: drag.preview.scaleY,
            rotationDeg: drag.rotationDeg,
          });
          return;
        }
        syncOverlay({
          scaleX: drag.scaleX,
          scaleY: drag.scaleY,
          rotationDeg: drag.preview.rotationDeg,
        });
        return;
      }
      syncOverlay(null);
    },
    cancelDrag,
  };
}
