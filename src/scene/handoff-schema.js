// @ts-check
// Schema for the prepared-scene handoff (decision record 0003).
//
// The manifest is external input: nothing here trusts its shape. Validation
// collects every problem it can find so an animator can fix the handoff in one
// pass, and it never touches the file system.

// This module imports nothing from the project: the sandboxed line-art worker
// loads it, and the sandbox may read only the files propose-paths.js lists.

export const SUPPORTED_SCHEMA_VERSION = 6;
export const MANIFEST_FILE = 'handoff.json';
/** Largest accepted `layers[].drawNumber` (decision 0032). */
export const DRAW_NUMBER_MAX = 999999;

export const LIMITS = Object.freeze({
  manifestBytes: 1024 * 1024,
  componentBytes: 32 * 1024 * 1024,
  canvasMax: 8000,
  layers: 200,
  paths: 10000,
  pointsPerPath: 5000,
  errors: 50,
});

const ID = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
const HEX = /^#[0-9A-Fa-f]{6}$/;
const PASSES = new Set(['ink', 'fill', 'shading']);

/**
 * @typedef {{ code: string, path: string, message: string }} HandoffError
 */

/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * True when a manifest-relative file reference could not escape the handoff folder.
 * @param {string} file
 */
export function isSafeRelativeFile(file) {
  if (file.length === 0 || file.length > 260) return false;
  if (file.includes('\\') || file.includes('\0') || file.startsWith('/') || /^[A-Za-z]:/.test(file)) return false;
  return file.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

/**
 * Validate the structure of a parsed manifest. Pure: no I/O.
 * @param {unknown} manifest
 * @returns {HandoffError[]}
 */
export function validateManifest(manifest) {
  /** @type {HandoffError[]} */
  const errors = [];
  /** @param {string} code @param {string} path @param {string} message */
  const fail = (code, path, message) => {
    if (errors.length < LIMITS.errors) errors.push({ code, path, message });
  };

  if (!isObject(manifest)) {
    fail('manifest.invalid', '', 'The handoff must be a JSON object.');
    return errors;
  }
  if (manifest.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
    fail('schema.unsupported-version', '/schemaVersion',
      `Unsupported schemaVersion ${JSON.stringify(manifest.schemaVersion)}; this studio opens version ${SUPPORTED_SCHEMA_VERSION}.`);
    return errors;
  }

  if (typeof manifest.sceneId !== 'string' || !ID.test(manifest.sceneId)) {
    fail('field.invalid', '/sceneId', 'sceneId must be an identifier of letters, digits, ".", "_" or "-", starting with a letter.');
  }
  if (typeof manifest.name !== 'string' || manifest.name.trim() === '' || manifest.name.length > 200) {
    fail('field.invalid', '/name', 'name must be a non-empty string of at most 200 characters.');
  }

  // Canvas
  let width = 0;
  let height = 0;
  if (!isObject(manifest.canvas)) {
    fail('field.missing', '/canvas', 'canvas {width, height} is required.');
  } else {
    for (const key of /** @type {const} */ (['width', 'height'])) {
      const value = manifest.canvas[key];
      if (!Number.isInteger(value) || /** @type {number} */ (value) < 1 || /** @type {number} */ (value) > LIMITS.canvasMax) {
        fail('field.invalid', `/canvas/${key}`, `canvas.${key} must be an integer from 1 to ${LIMITS.canvasMax}.`);
      }
    }
    width = Number(manifest.canvas.width);
    height = Number(manifest.canvas.height);
  }

  // Color roles
  /** @type {Set<string>} */
  const roles = new Set();
  if (!isObject(manifest.colorRoles)) {
    fail('field.missing', '/colorRoles', 'colorRoles {roleId: "#RRGGBB"} is required.');
  } else {
    for (const [role, value] of Object.entries(manifest.colorRoles)) {
      if (!ID.test(role)) fail('field.invalid', `/colorRoles/${role}`, 'Color role names must be identifiers.');
      else if (typeof value !== 'string' || !HEX.test(value)) {
        fail('field.invalid', `/colorRoles/${role}`, `Color role "${role}" must be a #RRGGBB value.`);
      } else roles.add(role);
    }
  }

  // Reference
  if (!isObject(manifest.reference)) {
    fail('reference.missing', '/reference', 'The approved reference still {file} is required.');
  } else if (typeof manifest.reference.file !== 'string' || !isSafeRelativeFile(manifest.reference.file)) {
    fail('reference.missing', '/reference/file', 'reference.file must be a relative path inside the handoff folder.');
  }

  // Layers (array order is stacking order, bottom first)
  /** @type {Set<string>} */
  const layerIds = new Set();
  if (!Array.isArray(manifest.layers)) {
    fail('field.missing', '/layers', 'layers is required (it may be empty).');
  } else if (manifest.layers.length > 0) {
    if (manifest.layers.length > LIMITS.layers) fail('limit.exceeded', '/layers', `At most ${LIMITS.layers} layers are supported.`);
    manifest.layers.slice(0, LIMITS.layers).forEach((layer, i) => {
      const at = `/layers/${i}`;
      if (!isObject(layer)) return fail('field.invalid', at, 'A layer must be an object.');
      if (typeof layer.id !== 'string' || !ID.test(layer.id)) fail('field.invalid', `${at}/id`, 'Layer id must be a stable identifier.');
      else if (layerIds.has(layer.id)) fail('layer.duplicate-id', `${at}/id`, `Layer id "${layer.id}" is used more than once.`);
      else layerIds.add(layer.id);
      if (typeof layer.name !== 'string' || layer.name.trim() === '') fail('field.invalid', `${at}/name`, 'Layer name is required.');
      if (layer.kind !== undefined && layer.kind !== 'raster') {
        fail('component.unsupported', `${at}/kind`, `Layer kind ${JSON.stringify(layer.kind)} is not supported; only "raster" layers open.`);
      }
      if (typeof layer.file !== 'string' || !isSafeRelativeFile(layer.file)) {
        fail('layer.file-invalid', `${at}/file`, 'Layer file must be a relative path inside the handoff folder.');
      }
      if (layer.bounds !== undefined) validateBounds(layer.bounds, `${at}/bounds`, String(layer.id), width, height, fail);
      if (layer.drawNumber !== undefined) {
        const n = layer.drawNumber;
        if (!Number.isInteger(n) || /** @type {number} */ (n) < 0 || /** @type {number} */ (n) > DRAW_NUMBER_MAX) {
          fail('field.invalid', `${at}/drawNumber`, `drawNumber must be an integer from 0 to ${DRAW_NUMBER_MAX} when set.`);
        }
      }
      if (layer.revealBrushDiameterPx !== undefined) {
        const d = layer.revealBrushDiameterPx;
        if (!Number.isInteger(d) || /** @type {number} */ (d) < 1 || /** @type {number} */ (d) > 64) {
          fail(
            'field.invalid',
            `${at}/revealBrushDiameterPx`,
            'revealBrushDiameterPx must be an integer from 1 to 64 when set.',
          );
        }
      }
      if (layer.hidden !== undefined && typeof layer.hidden !== 'boolean') {
        fail('field.invalid', `${at}/hidden`, 'hidden must be a boolean when set.');
      }
      if (layer.locked !== undefined && typeof layer.locked !== 'boolean') {
        fail('field.invalid', `${at}/locked`, 'locked must be a boolean when set.');
      }
      if (layer.offsetX !== undefined && !Number.isInteger(layer.offsetX)) {
        fail('field.invalid', `${at}/offsetX`, 'offsetX must be an integer when set.');
      }
      if (layer.offsetY !== undefined && !Number.isInteger(layer.offsetY)) {
        fail('field.invalid', `${at}/offsetY`, 'offsetY must be an integer when set.');
      }
      if (layer.transform !== undefined) {
        validateLayerTransform(layer.transform, `${at}/transform`, fail);
      }
    });
    // A draw number says when an object draws, so two layers cannot share one.
    /** @type {Map<number, string[]>} */
    const namesByNumber = new Map();
    for (const layer of manifest.layers.slice(0, LIMITS.layers)) {
      if (!isObject(layer) || !Number.isInteger(layer.drawNumber) || typeof layer.name !== 'string') continue;
      const n = /** @type {number} */ (layer.drawNumber);
      namesByNumber.set(n, [...(namesByNumber.get(n) ?? []), layer.name]);
    }
    for (const [number, names] of namesByNumber) {
      if (names.length > 1) {
        fail('layer.duplicate-draw-number', '/layers',
          `Layers ${names.map((n) => `"${n}"`).join(' and ')} both carry draw number ${number}; each layer needs its own.`);
      }
    }
  }

  // Paths
  /** @type {Set<string>} */
  const pathIds = new Set();
  if (!Array.isArray(manifest.paths)) {
    fail('field.missing', '/paths', 'paths is required (it may be empty).');
  } else {
    if (manifest.paths.length > LIMITS.paths) fail('limit.exceeded', '/paths', `At most ${LIMITS.paths} paths are supported.`);
    manifest.paths.slice(0, LIMITS.paths).forEach((p, i) => {
      const at = `/paths/${i}`;
      if (!isObject(p)) return fail('field.invalid', at, 'A path must be an object.');
      if (typeof p.id !== 'string' || !ID.test(p.id)) fail('field.invalid', `${at}/id`, 'Path id must be a stable identifier.');
      else if (pathIds.has(p.id)) fail('path.duplicate-id', `${at}/id`, `Path id "${p.id}" is used more than once.`);
      else pathIds.add(p.id);
      if (typeof p.layerId !== 'string' || !layerIds.has(p.layerId)) {
        fail('path.unknown-layer', `${at}/layerId`, `Path "${String(p.id)}" refers to layer ${JSON.stringify(p.layerId)}, which is not in the handoff.`);
      }
      if (p.type !== 'polyline') {
        fail('component.unsupported', `${at}/type`, `Path type ${JSON.stringify(p.type)} is not supported; only "polyline" paths open.`);
      }
      if (typeof p.pass !== 'string' || !PASSES.has(p.pass)) {
        fail('field.invalid', `${at}/pass`, 'Path pass must be "ink", "fill" or "shading".');
      }
      if (typeof p.colorRole !== 'string' || !roles.has(p.colorRole)) {
        fail('path.unknown-color-role', `${at}/colorRole`, `Path "${String(p.id)}" uses color role ${JSON.stringify(p.colorRole)}, which is not defined in colorRoles.`);
      }
      validatePoints(p, at, width, height, fail);
    });
  }

  // Draw order: exactly one entry per path
  if (!Array.isArray(manifest.drawOrder)) {
    fail('field.missing', '/drawOrder', 'drawOrder (the ordered list of path ids) is required.');
  } else if (Array.isArray(manifest.paths)) {
    /** @type {Set<string>} */
    const seen = new Set();
    manifest.drawOrder.forEach((id, i) => {
      if (typeof id !== 'string' || !pathIds.has(id)) fail('order.unknown-id', `/drawOrder/${i}`, `drawOrder entry ${JSON.stringify(id)} is not a path in the handoff.`);
      else if (seen.has(id)) fail('order.duplicate', `/drawOrder/${i}`, `Path "${id}" appears more than once in drawOrder.`);
      else seen.add(id);
    });
    for (const id of pathIds) {
      if (!seen.has(id)) fail('order.incomplete', '/drawOrder', `Path "${id}" is missing from drawOrder.`);
    }
  }

  return errors;
}

/**
 * @param {Record<string, unknown>} p
 * @param {string} at
 * @param {number} width
 * @param {number} height
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validatePoints(p, at, width, height, fail) {
  const pts = p.points;
  const label = typeof p.id === 'string' ? p.id : String(at);
  if (!Array.isArray(pts) || pts.length < 2) {
    return fail('path.invalid-geometry', `${at}/points`, `Path "${label}" needs at least two points.`);
  }
  if (pts.length > LIMITS.pointsPerPath) {
    return fail('limit.exceeded', `${at}/points`, `Path "${label}" has more than ${LIMITS.pointsPerPath} points.`);
  }
  for (let i = 0; i < pts.length; i += 1) {
    const pt = pts[i];
    const finite = Array.isArray(pt) && pt.length === 2 && pt.every((n) => typeof n === 'number' && Number.isFinite(n));
    if (!finite) {
      return fail('path.invalid-geometry', `${at}/points/${i}`, `Path "${label}" point ${i} must be [x, y] with finite numbers.`);
    }
    if (width > 0 && height > 0 && (pt[0] < 0 || pt[0] > width || pt[1] < 0 || pt[1] > height)) {
      return fail('path.out-of-bounds', `${at}/points/${i}`, `Path "${label}" point ${i} lies outside the ${width}×${height} canvas.`);
    }
  }
}

/**
 * Optional opacity / flip / scale / rotation on a layer (decision 0079 / C137–C138).
 * @param {unknown} transform
 * @param {string} at
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateLayerTransform(transform, at, fail) {
  if (!isObject(transform)) {
    return fail('field.invalid', at, 'transform must be an object when set.');
  }
  const allowed = new Set(['opacity', 'flipX', 'flipY', 'scaleX', 'scaleY', 'rotationDeg', 'matrix']);
  for (const key of Object.keys(transform)) {
    if (!allowed.has(key)) {
      fail('field.invalid', `${at}/${key}`, `Unknown transform field "${key}".`);
    }
  }
  if (transform.opacity !== undefined) {
    const opacity = transform.opacity;
    if (!Number.isInteger(opacity) || /** @type {number} */ (opacity) < 0 || /** @type {number} */ (opacity) > 100) {
      fail('field.invalid', `${at}/opacity`, 'opacity must be an integer from 0 to 100 when set.');
    }
  }
  if (transform.flipX !== undefined && typeof transform.flipX !== 'boolean') {
    fail('field.invalid', `${at}/flipX`, 'flipX must be a boolean when set.');
  }
  if (transform.flipY !== undefined && typeof transform.flipY !== 'boolean') {
    fail('field.invalid', `${at}/flipY`, 'flipY must be a boolean when set.');
  }
  for (const key of /** @type {const} */ (['scaleX', 'scaleY'])) {
    if (transform[key] === undefined) continue;
    const scale = transform[key];
    if (typeof scale !== 'number' || !Number.isFinite(scale)
      || /** @type {number} */ (scale) < 0.1 || /** @type {number} */ (scale) > 10) {
      fail('field.invalid', `${at}/${key}`, `${key} must be a finite number from 0.1 to 10 when set.`);
    }
  }
  if (transform.rotationDeg !== undefined) {
    const rotation = transform.rotationDeg;
    if (typeof rotation !== 'number' || !Number.isFinite(rotation)
      || /** @type {number} */ (rotation) < -360 || /** @type {number} */ (rotation) > 360) {
      fail('field.invalid', `${at}/rotationDeg`, 'rotationDeg must be a finite number from -360 to 360 when set.');
    }
  }
  if (transform.matrix !== undefined) {
    if (!isObject(transform.matrix)) {
      fail('field.invalid', `${at}/matrix`, 'matrix must be {a, b, c, d} when set.');
    } else {
      for (const key of /** @type {const} */ (['a', 'b', 'c', 'd'])) {
        const entry = transform.matrix[key];
        if (typeof entry !== 'number' || !Number.isFinite(entry)) {
          fail('field.invalid', `${at}/matrix/${key}`, `matrix.${key} must be a finite number.`);
        }
      }
      for (const key of Object.keys(transform.matrix)) {
        if (key !== 'a' && key !== 'b' && key !== 'c' && key !== 'd') {
          fail('field.invalid', `${at}/matrix/${key}`, `Unknown matrix field "${key}".`);
        }
      }
    }
  }
}

/**
 * A layer's placement on the canvas. Optional: a layer without bounds covers the whole canvas.
 * @param {unknown} bounds
 * @param {string} at
 * @param {string} label
 * @param {number} width
 * @param {number} height
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateBounds(bounds, at, label, width, height, fail) {
  if (!isObject(bounds)) return fail('field.invalid', at, `Layer "${label}" bounds must be {x, y, width, height}.`);
  const { x, y, width: w, height: h } = bounds;
  if (![x, y, w, h].every((n) => Number.isInteger(n))) {
    return fail('field.invalid', at, `Layer "${label}" bounds x, y, width and height must be integers.`);
  }
  const [bx, by, bw, bh] = /** @type {number[]} */ ([x, y, w, h]);
  if (bw < 1 || bh < 1) return fail('field.invalid', at, `Layer "${label}" bounds must have a positive width and height.`);
  if (width > 0 && height > 0 && (bx < 0 || by < 0 || bx + bw > width || by + bh > height)) {
    fail('layer.out-of-bounds', at, `Layer "${label}" bounds (${bx}, ${by}, ${bw}×${bh}) do not fit inside the ${width}×${height} canvas.`);
  }
}
