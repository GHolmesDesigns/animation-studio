// @ts-check
import { createHash } from 'node:crypto';
import { closeSync, fstatSync, openSync, readSync, realpathSync } from 'node:fs';
import { join, relative, isAbsolute, sep } from 'node:path';
import { LIMITS, MANIFEST_FILE, SUPPORTED_SCHEMA_VERSION, validateManifest } from './handoff-schema.js';
import { migrateHandoffManifest } from './handoff-migrate.js';
import { isIdentityTransform, normalizeLayerTransform } from './layer-transform.js';
import { readPngHeader } from './png.js';

/**
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {import('./layer-transform.js').LayerTransform} LayerTransform
 * @typedef {{ id: string, name: string, file: string, width: number, height: number, bounds: { x: number, y: number, width: number, height: number }, stackIndex: number, offsetX: number, offsetY: number, hidden?: boolean, locked?: boolean, revealBrushDiameterPx?: number, drawNumber?: number, transform?: LayerTransform }} SceneLayer
 * @typedef {{ id: string, layerId: string, type: 'polyline', pass: 'ink'|'fill'|'shading', colorRole: string, color: string, points: ReadonlyArray<readonly [number, number]>, drawIndex: number }} ScenePath
 * @typedef {{
 *   schemaVersion: number, id: string, name: string,
 *   canvas: { width: number, height: number },
 *   colorRoles: Readonly<Record<string, string>>,
 *   source: { directory: string, manifest: string, manifestSha256: string, layerBytes?: Readonly<Record<string, Uint8Array>> },
 *   reference: { file: string, width: number, height: number },
 *   layers: ReadonlyArray<SceneLayer>,
 *   paths: ReadonlyArray<ScenePath>,
 *   drawOrder: ReadonlyArray<string>,
 * }} Scene
 * @typedef {{ ok: true, scene: Scene } | { ok: false, errors: HandoffError[] }} ImportResult
 */

/**
 * Read a file inside the handoff folder. Read-only: the importer never opens a
 * handoff file for writing. Rejects anything that resolves outside the folder
 * (symlinks included) or exceeds the size limit.
 * @param {string} root real path of the handoff folder
 * @param {string} file manifest-relative reference
 * @param {number} maxBytes
 * @returns {{ ok: true, data: Buffer } | { ok: false, code: 'missing' | 'outside' | 'too-large' | 'unreadable' }}
 */
function readInside(root, file, maxBytes) {
  let real;
  try {
    real = realpathSync(join(root, ...file.split('/')));
  } catch (e) {
    return { ok: false, code: /** @type {NodeJS.ErrnoException} */ (e).code === 'ENOENT' ? 'missing' : 'unreadable' };
  }
  const rel = relative(root, real);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel) || rel.split(sep)[0] === '..') return { ok: false, code: 'outside' };
  let fd;
  try {
    fd = openSync(real, 'r');
    const size = fstatSync(fd).size;
    if (size > maxBytes) return { ok: false, code: 'too-large' };
    const data = Buffer.alloc(size);
    let offset = 0;
    while (offset < size) {
      const n = readSync(fd, data, offset, size - offset, offset);
      if (n === 0) break;
      offset += n;
    }
    return { ok: true, data: data.subarray(0, offset) };
  } catch {
    return { ok: false, code: 'unreadable' };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** @param {HandoffError[]} errors @returns {{ ok: false, errors: HandoffError[] }} */
const failed = (errors) => ({ ok: false, errors });

/**
 * Open a prepared scene from a handoff folder. Never modifies the source files;
 * on any problem it returns every error found and no scene.
 * @param {string} directory
 * @returns {ImportResult}
 */
export function importPreparedScene(directory) {
  let root;
  try {
    root = realpathSync(directory);
  } catch {
    return failed([{ code: 'handoff.unreadable', path: '', message: `The handoff folder "${directory}" could not be opened.` }]);
  }

  const manifestFile = readInside(root, MANIFEST_FILE, LIMITS.manifestBytes);
  if (!manifestFile.ok) {
    const message = manifestFile.code === 'missing'
      ? `The folder has no ${MANIFEST_FILE}; it is not a prepared scene handoff.`
      : manifestFile.code === 'too-large'
        ? `${MANIFEST_FILE} is larger than ${LIMITS.manifestBytes} bytes.`
        : `${MANIFEST_FILE} could not be read.`;
    return failed([{ code: 'manifest.unreadable', path: `/${MANIFEST_FILE}`, message }]);
  }

  /** @type {any} */
  let manifest;
  try {
    manifest = JSON.parse(manifestFile.data.toString('utf8'));
  } catch (e) {
    return failed([{ code: 'manifest.invalid-json', path: `/${MANIFEST_FILE}`, message: `${MANIFEST_FILE} is not valid JSON: ${/** @type {Error} */ (e).message}` }]);
  }

  const migrated = migrateHandoffManifest(manifest);
  if (!migrated.ok) return failed(migrated.errors);
  manifest = migrated.manifest;

  const errors = validateManifest(manifest);
  if (errors.length > 0) return failed(errors);

  const { width, height } = manifest.canvas;

  /**
   * @param {string} file @param {string} at @param {string} what
   * @param {number} expectedWidth @param {number} expectedHeight
   * @returns {{ width: number, height: number } | null}
   */
  const checkImage = (file, at, what, expectedWidth, expectedHeight) => {
    const read = readInside(root, file, LIMITS.componentBytes);
    if (!read.ok) {
      const reason = { missing: 'is missing from the handoff folder', outside: 'resolves outside the handoff folder', 'too-large': `is larger than ${LIMITS.componentBytes} bytes`, unreadable: 'could not be read' }[read.code];
      errors.push({ code: read.code === 'missing' ? 'layer.file-missing' : 'layer.file-unreadable', path: at, message: `${what} "${file}" ${reason}.` });
      return null;
    }
    const png = readPngHeader(read.data);
    if (!png.ok) {
      errors.push({ code: 'layer.file-invalid', path: at, message: `${what} "${file}" is not a usable PNG: ${png.reason}.` });
      return null;
    }
    if (png.width !== expectedWidth || png.height !== expectedHeight) {
      errors.push({ code: 'layer.size-mismatch', path: at, message: `${what} "${file}" is ${png.width}×${png.height} but ${expectedWidth === width && expectedHeight === height ? 'the canvas' : 'its bounds'} is ${expectedWidth}×${expectedHeight}.` });
      return null;
    }
    return { width: png.width, height: png.height };
  };

  const reference = checkImage(manifest.reference.file, '/reference/file', 'Approved reference still', width, height);
  /** @type {SceneLayer[]} */
  const layers = [];
  manifest.layers.forEach((/** @type {any} */ layer, /** @type {number} */ i) => {
    const bounds = layer.bounds ?? { x: 0, y: 0, width, height };
    const size = checkImage(layer.file, `/layers/${i}/file`, `Layer "${layer.id}" image`, bounds.width, bounds.height);
    if (size) {
      /** @type {SceneLayer} */
      const entry = {
        id: layer.id,
        name: layer.name,
        file: layer.file,
        width: size.width,
        height: size.height,
        bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
        stackIndex: i,
        offsetX: Number.isInteger(layer.offsetX) ? layer.offsetX : 0,
        offsetY: Number.isInteger(layer.offsetY) ? layer.offsetY : 0,
      };
      if (layer.revealBrushDiameterPx !== undefined) {
        entry.revealBrushDiameterPx = layer.revealBrushDiameterPx;
      }
      if (layer.drawNumber !== undefined) entry.drawNumber = layer.drawNumber;
      if (layer.hidden === true) entry.hidden = true;
      if (layer.locked === true) entry.locked = true;
      if (layer.transform !== undefined) {
        const transform = normalizeLayerTransform(layer.transform);
        if (!isIdentityTransform(transform)) entry.transform = transform;
      }
      layers.push(entry);
    }
  });
  if (errors.length > 0 || reference === null) return failed(errors);

  /** @type {Map<string, number>} */
  const drawIndex = new Map(manifest.drawOrder.map((/** @type {string} */ id, /** @type {number} */ i) => [id, i]));
  /** @type {ScenePath[]} */
  const paths = manifest.paths.map((/** @type {any} */ p) => ({
    id: p.id,
    layerId: p.layerId,
    type: p.type,
    pass: p.pass,
    colorRole: p.colorRole,
    color: manifest.colorRoles[p.colorRole],
    points: p.points.map((/** @type {[number, number]} */ pt) => /** @type {const} */ ([pt[0], pt[1]])),
    drawIndex: /** @type {number} */ (drawIndex.get(p.id)),
  }));

  /** @type {Scene} */
  const scene = {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    id: manifest.sceneId,
    name: manifest.name,
    canvas: { width, height },
    colorRoles: { ...manifest.colorRoles },
    source: { directory: root, manifest: MANIFEST_FILE, manifestSha256: createHash('sha256').update(manifestFile.data).digest('hex') },
    reference: { file: manifest.reference.file, width: reference.width, height: reference.height },
    layers,
    paths,
    drawOrder: [...manifest.drawOrder],
  };
  return { ok: true, scene: deepFreeze(scene) };
}

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepFreeze(value) {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/**
 * Plain inspection view of a scene: what an animator sees in the layer and
 * path lists. Layers are bottom-to-top (stacking order); paths are listed in
 * draw order.
 * @param {Scene} scene
 */
export function summarizeScene(scene) {
  const byId = new Map(scene.paths.map((p) => [p.id, p]));
  return {
    id: scene.id,
    name: scene.name,
    canvas: scene.canvas,
    reference: scene.reference,
    layers: scene.layers.map((l) => ({ id: l.id, name: l.name, stackIndex: l.stackIndex, file: l.file, bounds: l.bounds })),
    paths: scene.drawOrder.map((id) => {
      const p = /** @type {ScenePath} */ (byId.get(id));
      return { id: p.id, layerId: p.layerId, pass: p.pass, colorRole: p.colorRole, color: p.color, drawIndex: p.drawIndex, points: p.points.length };
    }),
  };
}
