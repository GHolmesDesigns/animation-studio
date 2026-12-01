// @ts-check
// Compose still hit-testing and drag-to-translate. Uses layer bounds from the
// project summary on the page and writes through the studio layer-translate API.
// Does not render frames; preview stays on compose-preview.js.

import { composeSceneRow } from './compose-layers.js';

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
 * }} ComposeHitLayer
 * @typedef {{ width: number, height: number }} ComposeCanvasSize
 * @typedef {{
 *   naturalWidth: number,
 *   naturalHeight: number,
 *   clientWidth: number,
 *   clientHeight: number,
 *   getBoundingClientRect: () => { left: number, top: number, width: number, height: number },
 * }} ComposePreviewImage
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
    layers.push({
      id,
      name: typeof row.name === 'string' ? row.name : id,
      stackIndex: Number.isInteger(row.stackIndex) ? row.stackIndex : layers.length,
      hidden: false,
      locked: row.locked === true,
      offsetX: Number.isInteger(row.offsetX) ? row.offsetX : 0,
      offsetY: Number.isInteger(row.offsetY) ? row.offsetY : 0,
      bounds,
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
 * @param {ComposePreviewImage} image
 * @param {{ clientX: number, clientY: number }} event
 * @param {ComposeCanvasSize} canvas
 */
export function composeProjectPointFromPreview(image, event, canvas) {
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
  if (localX < 0 || localY < 0 || localX > clientWidth || localY > clientHeight) {
    return { ok: /** @type {const} */ (false), reason: 'outside' };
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
 * Bind pointer handlers on the Compose still. Refreshes the still through the
 * caller after a successful translate.
 * @param {ComposePreviewImage | null | undefined} image
 * @param {{
 *   project: Record<string, any> | null | undefined,
 *   sceneId: string | null | undefined,
 *   saveInFlight?: () => boolean,
 *   onSelect?: (layerId: string) => void,
 *   onTranslate?: (layerId: string, offsetX: number, offsetY: number) => void | Promise<void>,
 * }} handlers
 */
export function bindComposeCanvasPointer(image, handlers) {
  if (!image) return;
  /** @type {{
   *   layerId: string,
   *   locked: boolean,
   *   startX: number,
   *   startY: number,
   *   offsetX: number,
   *   offsetY: number,
   *   moved: boolean,
   *   pointerId: number,
   * } | null} */
  let drag = null;

  /**
   * @param {{ clientX: number, clientY: number }} event
   */
  function projectPoint(event) {
    const scene = composeSceneRow(handlers.project, handlers.sceneId);
    const canvas = composeSceneCanvasSize(scene);
    return composeProjectPointFromPreview(image, event, canvas);
  }

  image.addEventListener('pointerdown', (event) => {
    if (handlers.saveInFlight?.() === true) return;
    if (event.button !== 0) return;
    const scene = composeSceneRow(handlers.project, handlers.sceneId);
    if (!scene) return;
    const layers = composeHitLayersFromScene(scene);
    const mapped = projectPoint(event);
    if (!mapped.ok) return;
    const layerId = composePickLayerAtPoint(layers, mapped.x, mapped.y);
    if (!layerId) return;
    const layer = composeHitLayerById(layers, layerId);
    if (!layer) return;
    handlers.onSelect?.(layerId);
    drag = {
      layerId,
      locked: layer.locked === true,
      startX: mapped.x,
      startY: mapped.y,
      offsetX: layer.offsetX ?? 0,
      offsetY: layer.offsetY ?? 0,
      moved: false,
      pointerId: event.pointerId,
    };
    image.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });

  image.addEventListener('pointermove', (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const mapped = projectPoint(event);
    if (!mapped.ok) return;
    if (mapped.x !== drag.startX || mapped.y !== drag.startY) drag.moved = true;
  });

  /**
   * @param {PointerEvent} event
   */
  function finishDrag(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const current = drag;
    drag = null;
    image.releasePointerCapture?.(event.pointerId);
    const decision = resolveComposeCanvasDrag({ moved: current.moved, locked: current.locked });
    if (decision.write !== true) return;
    const mapped = projectPoint(event);
    if (!mapped.ok) return;
    const next = composeTranslateOffsetAfterDrag(
      { offsetX: current.offsetX, offsetY: current.offsetY },
      { dx: mapped.x - current.startX, dy: mapped.y - current.startY },
    );
    if (next.write !== true) return;
    void handlers.onTranslate?.(current.layerId, next.offsetX, next.offsetY);
  }

  image.addEventListener('pointerup', finishDrag);
  image.addEventListener('pointercancel', (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag = null;
    image.releasePointerCapture?.(event.pointerId);
  });
}