// @ts-check
// Compose Arrange inspector: position, size, rotation, opacity and flip for the
// selected layer. Values come from the saved project summary; writes reuse the
// studio layer-translate, layer-scale-rotate, layer-opacity and layer-flip routes.

import { composeSceneRow } from './compose-layers.js';

/** Scale limits mirrored from the studio layer-scale-rotate route. */
export const ARRANGE_SCALE_MIN = 0.1;
export const ARRANGE_SCALE_MAX = 10;

/**
 * @typedef {{
 *   layerId: string,
 *   layerName: string,
 *   locked: boolean,
 *   offsetX: number,
 *   offsetY: number,
 *   x: number,
 *   y: number,
 *   width: number,
 *   height: number,
 *   contentWidth: number,
 *   contentHeight: number,
 *   scaleX: number,
 *   scaleY: number,
 *   rotationDeg: number,
 *   opacity: number,
 *   flipX: boolean,
 *   flipY: boolean,
 * }} ComposeArrangeValues
 * @typedef {{
 *   createElement: (tag: string) => any,
 *   getElementById?: (id: string) => any,
 * }} ComposeArrangeDom
 * @typedef {'x' | 'y' | 'w' | 'h' | 'rotation' | 'opacity'} ComposeArrangeNumberField
 * @typedef {{
 *   onTranslate?: (body: { sceneId: string, layerId: string, offsetX: number, offsetY: number }) => void | Promise<void>,
 *   onScaleRotate?: (body: {
 *     sceneId: string,
 *     layerId: string,
 *     scaleX: number,
 *     scaleY: number,
 *     rotationDeg: number,
 *   }) => void | Promise<void>,
 *   onOpacity?: (body: { sceneId: string, layerId: string, opacity: number }) => void | Promise<void>,
 *   onFlip?: (body: {
 *     sceneId: string,
 *     layerId: string,
 *     flipX: boolean,
 *     flipY: boolean,
 *   }) => void | Promise<void>,
 * }} ComposeArrangeHandlers
 */

/** Whether W/H edits keep the current scale ratio. Local UI state only. */
let proportionalLock = true;

/**
 * @returns {boolean}
 */
export function composeArrangeProportionalLock() {
  return proportionalLock;
}

/**
 * @param {boolean} next
 * @returns {boolean}
 */
export function setComposeArrangeProportionalLock(next) {
  proportionalLock = next === true;
  return proportionalLock;
}

/**
 * @param {number} scale
 * @returns {number}
 */
export function clampArrangeScale(scale) {
  if (!Number.isFinite(scale)) return ARRANGE_SCALE_MIN;
  if (scale < ARRANGE_SCALE_MIN) return ARRANGE_SCALE_MIN;
  if (scale > ARRANGE_SCALE_MAX) return ARRANGE_SCALE_MAX;
  return scale;
}

/**
 * @param {unknown} bounds
 * @returns {{ x: number, y: number, width: number, height: number } | null}
 */
function readBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return null;
  const row = /** @type {{ x?: unknown, y?: unknown, width?: unknown, height?: unknown }} */ (bounds);
  if (!Number.isFinite(row.width) || !Number.isFinite(row.height)) return null;
  const width = /** @type {number} */ (row.width);
  const height = /** @type {number} */ (row.height);
  if (width <= 0 || height <= 0) return null;
  return {
    x: Number.isFinite(row.x) ? /** @type {number} */ (row.x) : 0,
    y: Number.isFinite(row.y) ? /** @type {number} */ (row.y) : 0,
    width,
    height,
  };
}

/**
 * Arrange values for one layer summary row. Missing transform fields default to
 * identity so the inspector stays filled for untransformed layers.
 * @param {Record<string, any> | null | undefined} layer
 * @returns {ComposeArrangeValues | null}
 */
export function composeArrangeValues(layer) {
  if (!layer || typeof layer !== 'object') return null;
  const id = typeof layer.id === 'string' ? layer.id.trim() : '';
  if (id === '') return null;
  const bounds = readBounds(layer.bounds);
  const content = readBounds(layer.contentBounds) ?? bounds;
  if (!bounds || !content) return null;
  const transform = layer.transform && typeof layer.transform === 'object'
    ? /** @type {Record<string, unknown>} */ (layer.transform)
    : {};
  const scaleX = typeof transform.scaleX === 'number' && Number.isFinite(transform.scaleX)
    ? /** @type {number} */ (transform.scaleX)
    : 1;
  const scaleY = typeof transform.scaleY === 'number' && Number.isFinite(transform.scaleY)
    ? /** @type {number} */ (transform.scaleY)
    : 1;
  const rotationDeg = typeof transform.rotationDeg === 'number' && Number.isFinite(transform.rotationDeg)
    ? /** @type {number} */ (transform.rotationDeg)
    : 0;
  const opacity = Number.isInteger(transform.opacity)
    ? /** @type {number} */ (transform.opacity)
    : 100;
  const name = typeof layer.name === 'string' && layer.name.trim() !== ''
    ? layer.name.trim()
    : id;
  return {
    layerId: id,
    layerName: name,
    locked: layer.locked === true,
    offsetX: Number.isInteger(layer.offsetX) ? layer.offsetX : 0,
    offsetY: Number.isInteger(layer.offsetY) ? layer.offsetY : 0,
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.round(content.width * scaleX),
    height: Math.round(content.height * scaleY),
    contentWidth: content.width,
    contentHeight: content.height,
    scaleX,
    scaleY,
    rotationDeg,
    opacity: opacity < 0 ? 0 : opacity > 100 ? 100 : opacity,
    flipX: transform.flipX === true,
    flipY: transform.flipY === true,
  };
}

/**
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 * @param {string | null | undefined} layerId
 * @returns {ComposeArrangeValues | null}
 */
export function composeArrangeSelection(project, sceneId, layerId) {
  const scene = composeSceneRow(project, sceneId);
  if (!scene) return null;
  const wanted = typeof layerId === 'string' ? layerId.trim() : '';
  if (wanted === '') return null;
  const layers = Array.isArray(scene.layers) ? scene.layers : [];
  const layer = layers.find((row) => row && typeof row === 'object' && row.id === wanted) ?? null;
  if (!layer) return null;
  return composeArrangeValues(/** @type {Record<string, any>} */ (layer));
}

/**
 * Scale pair after a width edit. Proportional lock keeps the current scale ratio.
 * @param {ComposeArrangeValues} values
 * @param {number} nextWidth
 * @param {boolean} [lock]
 * @returns {{ scaleX: number, scaleY: number, width: number, height: number } | null}
 */
export function composeArrangeScaleAfterWidth(values, nextWidth, lock = proportionalLock) {
  if (!Number.isFinite(nextWidth) || nextWidth <= 0 || values.contentWidth <= 0) return null;
  const scaleX = clampArrangeScale(nextWidth / values.contentWidth);
  const scaleY = lock === true
    ? clampArrangeScale(scaleX * (values.scaleX === 0 ? 1 : values.scaleY / values.scaleX))
    : values.scaleY;
  return {
    scaleX,
    scaleY,
    width: Math.round(values.contentWidth * scaleX),
    height: Math.round(values.contentHeight * scaleY),
  };
}

/**
 * Scale pair after a height edit. Proportional lock keeps the current scale ratio.
 * @param {ComposeArrangeValues} values
 * @param {number} nextHeight
 * @param {boolean} [lock]
 * @returns {{ scaleX: number, scaleY: number, width: number, height: number } | null}
 */
export function composeArrangeScaleAfterHeight(values, nextHeight, lock = proportionalLock) {
  if (!Number.isFinite(nextHeight) || nextHeight <= 0 || values.contentHeight <= 0) return null;
  const scaleY = clampArrangeScale(nextHeight / values.contentHeight);
  const scaleX = lock === true
    ? clampArrangeScale(scaleY * (values.scaleY === 0 ? 1 : values.scaleX / values.scaleY))
    : values.scaleX;
  return {
    scaleX,
    scaleY,
    width: Math.round(values.contentWidth * scaleX),
    height: Math.round(values.contentHeight * scaleY),
  };
}

/**
 * layer-translate body for an X/Y edit against the current canvas position.
 * @param {ComposeArrangeValues} values
 * @param {number} nextX
 * @param {number} nextY
 * @returns {{ offsetX: number, offsetY: number } | null}
 */
export function composeArrangeTranslateAfterPosition(values, nextX, nextY) {
  if (!Number.isInteger(nextX) || !Number.isInteger(nextY)) return null;
  const offsetX = values.offsetX + (nextX - values.x);
  const offsetY = values.offsetY + (nextY - values.y);
  if (!Number.isInteger(offsetX) || !Number.isInteger(offsetY)) return null;
  return { offsetX, offsetY };
}

/**
 * @param {string} raw
 * @param {'integer' | 'number'} kind
 * @returns {{ ok: true, value: number } | { ok: false }}
 */
export function parseArrangeNumber(raw, kind) {
  const text = String(raw ?? '').trim();
  if (text === '') return { ok: false };
  const value = Number(text);
  if (!Number.isFinite(value)) return { ok: false };
  if (kind === 'integer' && !Number.isInteger(value)) return { ok: false };
  return { ok: true, value };
}

/**
 * @param {ComposeArrangeDom} doc
 * @param {string} text
 * @param {string} [className]
 */
function textEl(doc, tag, text, className) {
  const el = doc.createElement(tag);
  if (className) el.className = className;
  el.textContent = text;
  return el;
}

/**
 * @param {ComposeArrangeDom} doc
 * @param {{
 *   id: string,
 *   label: string,
 *   value: string,
 *   readOnly: boolean,
 *   describedBy: string,
 * }} spec
 */
function numberField(doc, spec) {
  const label = doc.createElement('label');
  label.className = 'type-label compose-arrange-field';
  label.htmlFor = spec.id;
  label.textContent = spec.label;
  const input = doc.createElement('input');
  input.id = spec.id;
  input.type = 'number';
  input.step = '1';
  input.value = spec.value;
  input.readOnly = spec.readOnly === true;
  input.disabled = spec.readOnly === true;
  input.setAttribute('inputmode', 'decimal');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('aria-label', spec.label);
  input.setAttribute('aria-describedby', spec.describedBy);
  if (spec.readOnly) input.setAttribute('aria-readonly', 'true');
  label.append(input);
  return { label, input };
}

/**
 * @param {any} input
 * @param {(raw: string) => void} commit
 */
function bindNumberCommit(input, commit) {
  input.addEventListener('keydown', (event) => {
    const key = event?.key;
    if (key === 'Enter') {
      event.preventDefault?.();
      commit(String(input.value ?? ''));
      return;
    }
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return;
    event.preventDefault?.();
    const parsed = parseArrangeNumber(String(input.value ?? ''), 'number');
    if (!parsed.ok) return;
    const step = event.shiftKey === true ? 10 : 1;
    const next = parsed.value + (key === 'ArrowUp' ? step : -step);
    input.value = String(next);
    commit(String(input.value ?? ''));
  });
  input.addEventListener('blur', () => {
    commit(String(input.value ?? ''));
  });
}

/**
 * Show or clear the Arrange validation message.
 * @param {ComposeArrangeDom} doc
 * @param {string} message
 */
export function showComposeArrangeError(doc, message) {
  const error = typeof doc.getElementById === 'function'
    ? doc.getElementById('compose-arrange-error')
    : null;
  if (!error) return;
  const text = String(message ?? '');
  error.textContent = text;
  error.hidden = text === '';
}

/**
 * Render the Arrange inspector into the Compose selection column.
 * Replaces any previous Arrange section; leaves Selection facts intact.
 * @param {ComposeArrangeDom} doc
 * @param {{ append: (...nodes: any[]) => void, querySelector?: (sel: string) => any, hidden?: boolean }} root
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 * @param {string | null | undefined} layerId
 * @param {ComposeArrangeHandlers} [handlers]
 * @returns {ComposeArrangeValues | null}
 */
export function renderComposeArrange(doc, root, project, sceneId, layerId, handlers = {}) {
  if (Array.isArray(root.children)) {
    root.children = root.children.filter((child) => child?.id !== 'compose-arrange');
  } else {
    const existing = typeof doc.getElementById === 'function'
      ? doc.getElementById('compose-arrange')
      : null;
    if (existing && typeof existing.remove === 'function') existing.remove();
  }

  const scene = composeSceneRow(project, sceneId);
  if (!scene || root.hidden === true) {
    return null;
  }

  const section = doc.createElement('section');
  section.id = 'compose-arrange';
  section.className = 'compose-arrange';
  section.setAttribute('aria-labelledby', 'compose-arrange-heading');

  const heading = textEl(doc, 'h3', 'Arrange', 'type-heading');
  heading.id = 'compose-arrange-heading';
  section.append(heading);

  const values = composeArrangeSelection(project, sceneId, layerId);
  const error = textEl(doc, 'p', '', 'type-body notice compose-arrange-error');
  error.id = 'compose-arrange-error';
  error.setAttribute('role', 'alert');
  error.hidden = true;

  if (!values) {
    const empty = textEl(doc, 'p', 'No layer selected.', 'type-body');
    empty.id = 'compose-arrange-empty';
    section.append(empty, error);
    root.append(section);
    return null;
  }

  const sceneKey = typeof sceneId === 'string' ? sceneId : '';
  const readOnly = values.locked === true;
  if (readOnly) {
    const lockNote = textEl(
      doc,
      'p',
      `Locked: ${values.layerName}. Unlock the layer to edit arrange values.`,
      'type-caption compose-arrange-lock',
    );
    lockNote.id = 'compose-arrange-lock';
    section.append(lockNote);
  }

  const grid = doc.createElement('div');
  grid.className = 'compose-arrange-grid';

  const xField = numberField(doc, {
    id: 'compose-arrange-x',
    label: 'X',
    value: String(values.x),
    readOnly,
    describedBy: 'compose-arrange-error',
  });
  const yField = numberField(doc, {
    id: 'compose-arrange-y',
    label: 'Y',
    value: String(values.y),
    readOnly,
    describedBy: 'compose-arrange-error',
  });
  const wField = numberField(doc, {
    id: 'compose-arrange-w',
    label: 'W',
    value: String(values.width),
    readOnly,
    describedBy: 'compose-arrange-error',
  });
  const hField = numberField(doc, {
    id: 'compose-arrange-h',
    label: 'H',
    value: String(values.height),
    readOnly,
    describedBy: 'compose-arrange-error',
  });
  const rotationField = numberField(doc, {
    id: 'compose-arrange-rotation',
    label: 'Rotation',
    value: String(values.rotationDeg),
    readOnly,
    describedBy: 'compose-arrange-error',
  });
  const opacityField = numberField(doc, {
    id: 'compose-arrange-opacity',
    label: 'Opacity',
    value: String(values.opacity),
    readOnly,
    describedBy: 'compose-arrange-error',
  });
  opacityField.input.min = '0';
  opacityField.input.max = '100';

  const lockButton = doc.createElement('button');
  lockButton.type = 'button';
  lockButton.id = 'compose-arrange-proportional';
  lockButton.className = 'compose-arrange-lock-toggle';
  lockButton.textContent = proportionalLock ? 'Proportional lock on' : 'Proportional lock off';
  lockButton.setAttribute(
    'aria-label',
    proportionalLock ? 'Proportional lock on' : 'Proportional lock off',
  );
  lockButton.setAttribute('aria-pressed', proportionalLock ? 'true' : 'false');
  lockButton.disabled = readOnly;
  lockButton.addEventListener('click', () => {
    setComposeArrangeProportionalLock(!proportionalLock);
    lockButton.textContent = proportionalLock ? 'Proportional lock on' : 'Proportional lock off';
    lockButton.setAttribute(
      'aria-label',
      proportionalLock ? 'Proportional lock on' : 'Proportional lock off',
    );
    lockButton.setAttribute('aria-pressed', proportionalLock ? 'true' : 'false');
  });

  const flipRow = doc.createElement('div');
  flipRow.className = 'compose-arrange-flips';
  flipRow.setAttribute('role', 'group');
  flipRow.setAttribute('aria-label', 'Flip');

  /**
   * @param {string} id
   * @param {string} label
   * @param {boolean} pressed
   * @param {'x' | 'y'} axis
   */
  function flipToggle(id, label, pressed, axis) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.id = id;
    button.className = 'compose-arrange-flip';
    button.textContent = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    button.disabled = readOnly;
    button.addEventListener('click', () => {
      if (readOnly) return;
      const flipX = axis === 'x' ? !values.flipX : values.flipX;
      const flipY = axis === 'y' ? !values.flipY : values.flipY;
      void handlers.onFlip?.({
        sceneId: sceneKey,
        layerId: values.layerId,
        flipX,
        flipY,
      });
    });
    return button;
  }

  flipRow.append(
    flipToggle('compose-arrange-flip-x', 'Flip horizontal', values.flipX, 'x'),
    flipToggle('compose-arrange-flip-y', 'Flip vertical', values.flipY, 'y'),
  );

  grid.append(
    xField.label,
    yField.label,
    wField.label,
    hField.label,
    lockButton,
    rotationField.label,
    opacityField.label,
    flipRow,
  );
  section.append(grid, error);

  if (!readOnly) {
    /**
     * @param {'x' | 'y'} axis
     * @param {string} raw
     */
    const commitPosition = (axis, raw) => {
      const parsed = parseArrangeNumber(raw, 'integer');
      if (!parsed.ok) {
        showComposeArrangeError(doc, axis === 'x' ? 'X must be an integer.' : 'Y must be an integer.');
        if (axis === 'x') xField.input.value = String(values.x);
        else yField.input.value = String(values.y);
        return;
      }
      const nextX = axis === 'x' ? parsed.value : values.x;
      const nextY = axis === 'y' ? parsed.value : values.y;
      if (nextX === values.x && nextY === values.y) {
        showComposeArrangeError(doc, '');
        return;
      }
      const next = composeArrangeTranslateAfterPosition(values, nextX, nextY);
      if (!next) {
        showComposeArrangeError(doc, 'Position must be integers.');
        xField.input.value = String(values.x);
        yField.input.value = String(values.y);
        return;
      }
      showComposeArrangeError(doc, '');
      void handlers.onTranslate?.({
        sceneId: sceneKey,
        layerId: values.layerId,
        offsetX: next.offsetX,
        offsetY: next.offsetY,
      });
    };

    bindNumberCommit(xField.input, (raw) => commitPosition('x', raw));
    bindNumberCommit(yField.input, (raw) => commitPosition('y', raw));

    bindNumberCommit(wField.input, (raw) => {
      const parsed = parseArrangeNumber(raw, 'number');
      if (!parsed.ok || parsed.value <= 0) {
        showComposeArrangeError(doc, 'W must be a positive number.');
        wField.input.value = String(values.width);
        return;
      }
      const next = composeArrangeScaleAfterWidth(values, parsed.value, proportionalLock);
      if (!next) {
        showComposeArrangeError(doc, 'W must be a positive number.');
        wField.input.value = String(values.width);
        return;
      }
      if (next.scaleX === values.scaleX && next.scaleY === values.scaleY) {
        wField.input.value = String(values.width);
        hField.input.value = String(values.height);
        showComposeArrangeError(doc, '');
        return;
      }
      if (proportionalLock) hField.input.value = String(next.height);
      showComposeArrangeError(doc, '');
      void handlers.onScaleRotate?.({
        sceneId: sceneKey,
        layerId: values.layerId,
        scaleX: next.scaleX,
        scaleY: next.scaleY,
        rotationDeg: values.rotationDeg,
      });
    });

    bindNumberCommit(hField.input, (raw) => {
      const parsed = parseArrangeNumber(raw, 'number');
      if (!parsed.ok || parsed.value <= 0) {
        showComposeArrangeError(doc, 'H must be a positive number.');
        hField.input.value = String(values.height);
        return;
      }
      const next = composeArrangeScaleAfterHeight(values, parsed.value, proportionalLock);
      if (!next) {
        showComposeArrangeError(doc, 'H must be a positive number.');
        hField.input.value = String(values.height);
        return;
      }
      if (next.scaleX === values.scaleX && next.scaleY === values.scaleY) {
        wField.input.value = String(values.width);
        hField.input.value = String(values.height);
        showComposeArrangeError(doc, '');
        return;
      }
      if (proportionalLock) wField.input.value = String(next.width);
      showComposeArrangeError(doc, '');
      void handlers.onScaleRotate?.({
        sceneId: sceneKey,
        layerId: values.layerId,
        scaleX: next.scaleX,
        scaleY: next.scaleY,
        rotationDeg: values.rotationDeg,
      });
    });

    bindNumberCommit(rotationField.input, (raw) => {
      const parsed = parseArrangeNumber(raw, 'number');
      if (!parsed.ok) {
        showComposeArrangeError(doc, 'Rotation must be a number.');
        rotationField.input.value = String(values.rotationDeg);
        return;
      }
      if (parsed.value === values.rotationDeg) {
        showComposeArrangeError(doc, '');
        return;
      }
      showComposeArrangeError(doc, '');
      void handlers.onScaleRotate?.({
        sceneId: sceneKey,
        layerId: values.layerId,
        scaleX: values.scaleX,
        scaleY: values.scaleY,
        rotationDeg: parsed.value,
      });
    });

    bindNumberCommit(opacityField.input, (raw) => {
      const parsed = parseArrangeNumber(raw, 'integer');
      if (!parsed.ok) {
        showComposeArrangeError(doc, 'Opacity must be an integer from 0 to 100.');
        opacityField.input.value = String(values.opacity);
        return;
      }
      if (parsed.value === values.opacity) {
        showComposeArrangeError(doc, '');
        return;
      }
      showComposeArrangeError(doc, '');
      void handlers.onOpacity?.({
        sceneId: sceneKey,
        layerId: values.layerId,
        opacity: parsed.value,
      });
    });
  }

  root.append(section);
  return values;
}
