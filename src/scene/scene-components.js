// @ts-check
// Match the layers of one PSD scene group to their exported component PNGs and
// place each on the canvas (decision 0004, extended by decision 0032 / C038).
// Read-only: shared by the handoff preparation and the artwork intake check.
//
// A PSD layer finds its PNG one of two ways:
//   1. by its full name in a per-scene folder: <components>/003/01-head.png
//   2. a single-letter layer by the old suffix: <cells>/<prefix>-003a.png
// Everything that disagrees is reported together and nothing is guessed.

import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng } from './png-decode.js';
import { locateLayer } from './locate-layer.js';
import { PsdError, readPsdLayerTree } from './psd-layers.js';
import { displayLayerName, findDuplicateDrawNumbers, parseDrawNumber } from './draw-order.js';

/**
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {import('./png-decode.js').Bitmap} Bitmap
 * @typedef {{ x: number, y: number, width: number, height: number }} Bounds
 * @typedef {{
 *   id: string,
 *   name: string,
 *   drawNumber: number | null,
 *   source: string,
 *   handoffFile: string,
 *   bitmap: Bitmap,
 *   bounds: Bounds,
 *   placedBy: 'psd-rect' | 'pixel-match',
 * }} ResolvedLayer
 * @typedef {{
 *   ok: true,
 *   sceneNo: string,
 *   groupName: string,
 *   canvas: { width: number, height: number },
 *   stillFile: string,
 *   stillPath: string,
 *   still: Bitmap,
 *   layers: ResolvedLayer[],
 * }} ResolvedScene
 */

const ID_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;

/**
 * Letters, digits, ".", "_" and "-" only, so the result is a safe file name and
 * a valid layer id fragment.
 * @param {string} name
 */
function slugOf(name) {
  return name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
}

/**
 * @param {{ psdPath: string, cellsDir: string, componentsDir?: string, scene: string | number }} options
 * @returns {ResolvedScene | { ok: false, errors: HandoffError[] }}
 */
export function resolveSceneComponents({ psdPath, cellsDir, componentsDir, scene }) {
  /** @type {HandoffError[]} */
  const errors = [];
  /** @param {string} code @param {string} path @param {string} message */
  const fail = (code, path, message) => errors.push({ code, path, message });
  const sceneNo = String(scene).padStart(3, '0');
  if (!/^\d{3}$/.test(sceneNo)) return { ok: false, errors: [{ code: 'scene.invalid', path: '', message: `"${scene}" is not a scene number.` }] };

  let sourceRoot;
  try { sourceRoot = realpathSync(cellsDir); } catch {
    return { ok: false, errors: [{ code: 'source.unreadable', path: '', message: `The components folder "${cellsDir}" could not be opened.` }] };
  }
  let componentsRoot = sourceRoot;
  if (componentsDir !== undefined) {
    try { componentsRoot = realpathSync(componentsDir); } catch {
      return { ok: false, errors: [{ code: 'source.unreadable', path: '', message: `The components folder "${componentsDir}" could not be opened.` }] };
    }
  }

  // The PSD says which layers belong to the scene and how they stack.
  let tree;
  try { tree = readPsdLayerTree(readFileSync(psdPath)); } catch (e) {
    const message = e instanceof PsdError ? e.message : `The PSD "${psdPath}" could not be read.`;
    return { ok: false, errors: [{ code: 'psd.unreadable', path: '', message }] };
  }
  const groups = tree.nodes.filter((n) => n.kind === 'group').reverse(); // top of the stack = scene 001
  const group = groups[Number(sceneNo) - 1];
  if (!group || group.kind !== 'group') {
    return { ok: false, errors: [{ code: 'scene.not-found', path: '', message: `The PSD has ${groups.length} scene groups; scene ${sceneNo} is not one of them.` }] };
  }
  const psdLayers = group.children.filter((c) => c.kind === 'layer');

  // <prefix>-NNN.png is the approved still; <prefix>-NNNx.png are single-letter components.
  const files = readdirSync(sourceRoot);
  const stillFile = files.find((f) => new RegExp(`-${sceneNo}\\.png$`).test(f));
  /** @type {Map<string, string>} */
  const letterFiles = new Map();
  for (const f of files) {
    const m = new RegExp(`-${sceneNo}([a-z])\\.png$`).exec(f);
    if (m) letterFiles.set(m[1], join(sourceRoot, f));
  }

  // <components>/NNN/<layer name>.png. `Scene NNN.png` is the scene's own
  // composite export, not a layer; subfolders (for example _superseded) are not read.
  const sceneFolder = join(componentsRoot, sceneNo);
  /** @type {Map<string, { file: string, path: string }>} */
  const namedFiles = new Map();
  if (existsSync(sceneFolder) && statSync(sceneFolder).isDirectory()) {
    for (const entry of readdirSync(sceneFolder, { withFileTypes: true })) {
      if (!entry.isFile() || !/\.png$/i.test(entry.name)) continue;
      const stem = entry.name.replace(/\.png$/i, '');
      if (stem.toLowerCase() === `scene ${sceneNo}`) continue;
      const key = stem.toLowerCase();
      if (namedFiles.has(key)) {
        fail('components.ambiguous', '/layers', `The folder "${sceneNo}" has two exports whose names differ only by case: "${/** @type {{ file: string }} */ (namedFiles.get(key)).file}" and "${entry.name}".`);
      }
      namedFiles.set(key, { file: entry.name, path: join(sceneFolder, entry.name) });
    }
  }

  if (!stillFile) fail('still.missing', '/reference', `No approved still named "*-${sceneNo}.png" in the components folder.`);

  // Pair every PSD layer with its export.
  /** @type {Map<string, string>} */
  const sourceOf = new Map(); // layer index -> file path
  const usedNamed = new Set();
  const usedLetters = new Set();
  /** @type {string[]} */
  const missingFiles = [];
  psdLayers.forEach((layer, i) => {
    const named = namedFiles.get(layer.name.toLowerCase());
    if (named) {
      sourceOf.set(String(i), named.path);
      usedNamed.add(layer.name.toLowerCase());
      return;
    }
    const letter = layer.name.toLowerCase();
    const legacy = /^[a-z]$/.test(letter) ? letterFiles.get(letter) : undefined;
    if (legacy) {
      sourceOf.set(String(i), legacy);
      usedLetters.add(letter);
      return;
    }
    missingFiles.push(displayLayerName(layer.name));
  });
  const extraFiles = [
    ...[...letterFiles.keys()].filter((k) => !usedLetters.has(k)).map((k) => `${sceneNo}${k}`),
    ...[...namedFiles].filter(([k]) => !usedNamed.has(k)).map(([, v]) => `${sceneNo}/${v.file}`),
  ];
  if (missingFiles.length > 0 || extraFiles.length > 0) {
    fail('components.mismatch', '/layers',
      `The PSD group "${group.name}" and the exported components disagree` +
      (missingFiles.length > 0 ? `; no export for layer ${missingFiles.join(', ')}` : '') +
      (extraFiles.length > 0 ? `; no PSD layer for export ${extraFiles.join(', ')}` : '') + '.');
  }

  // A draw number belongs to one layer.
  const numbers = psdLayers.map((l) => ({ name: l.name, drawNumber: parseDrawNumber(l.name) }));
  for (const dup of findDuplicateDrawNumbers(numbers)) {
    fail('layer.duplicate-draw-number', '/layers',
      `Layers ${dup.names.map((n) => `"${n}"`).join(' and ')} both carry draw number ${dup.drawNumber} in the PSD group "${group.name}"; give each layer its own number.`);
  }

  // Ids and handoff file names come from the layer name.
  /** @type {Map<string, string>} */
  const idOwner = new Map();
  /** @type {Array<{ id: string, handoffFile: string }>} */
  const naming = psdLayers.map((layer, i) => {
    const single = /^[A-Za-z]$/.test(layer.name);
    const slug = single ? '' : slugOf(layer.name);
    const id = single ? `lyr_${sceneNo}${layer.name.toLowerCase()}` : `lyr_${sceneNo}_${slug}`;
    const handoffFile = single ? `layers/${sceneNo}${layer.name.toLowerCase()}.png` : `layers/${slug}.png`;
    if (!single && (slug === '' || !ID_PATTERN.test(id))) {
      fail('layer.name-unusable', `/layers/${i}`, `Layer "${layer.name}" cannot become a layer id (use letters, digits, "-" or "_", at most 55 characters).`);
    } else if (idOwner.has(id)) {
      fail('layer.name-collision', `/layers/${i}`, `Layers "${idOwner.get(id)}" and "${layer.name}" would share the id "${id}".`);
    } else idOwner.set(id, layer.name);
    return { id, handoffFile };
  });
  if (errors.length > 0 || !stillFile) return { ok: false, errors };

  const stillPath = join(sourceRoot, stillFile);
  /** @type {Bitmap} */
  let still;
  try { still = decodePng(readFileSync(stillPath)); } catch (e) {
    return { ok: false, errors: [{ code: 'still.unreadable', path: '/reference', message: `The approved still "${stillFile}" could not be decoded: ${/** @type {Error} */ (e).message}.` }] };
  }
  if (still.width !== tree.width || still.height !== tree.height) {
    return { ok: false, errors: [{ code: 'still.size-mismatch', path: '/reference', message: `The approved still is ${still.width}×${still.height} but the PSD canvas is ${tree.width}×${tree.height}.` }] };
  }

  /** @type {ResolvedLayer[]} */
  const layers = [];
  psdLayers.forEach((layer, i) => {
    const source = /** @type {string} */ (sourceOf.get(String(i)));
    const label = displayLayerName(layer.name);
    /** @type {Bitmap} */
    let bitmap;
    try { bitmap = decodePng(readFileSync(source)); } catch (e) {
      return fail('layer.png-unreadable', `/layers/${i}`, `Layer ${label} export "${source}" could not be decoded: ${/** @type {Error} */ (e).message}.`);
    }
    const { rect } = layer;
    const rectFits = rect.right - rect.left === bitmap.width && rect.bottom - rect.top === bitmap.height &&
      rect.left >= 0 && rect.top >= 0 && rect.right <= tree.width && rect.bottom <= tree.height;
    /** @type {Bounds} */
    let bounds;
    /** @type {ResolvedLayer['placedBy']} */
    let placedBy;
    if (rectFits) {
      bounds = { x: rect.left, y: rect.top, width: bitmap.width, height: bitmap.height };
      placedBy = 'psd-rect';
    } else {
      const found = locateLayer(bitmap, still);
      if (!found.ok) {
        return fail('layer.unplaceable', `/layers/${i}`,
          `Layer ${label} ("${source}", ${bitmap.width}×${bitmap.height}) is trimmed differently from the PSD layer (${rect.right - rect.left}×${rect.bottom - rect.top}), and its position could not be confirmed: ${found.reason}.`);
      }
      bounds = { x: found.x, y: found.y, width: bitmap.width, height: bitmap.height };
      placedBy = 'pixel-match';
    }
    layers.push({
      id: naming[i].id,
      name: layer.name,
      drawNumber: numbers[i].drawNumber,
      source,
      handoffFile: naming[i].handoffFile,
      bitmap,
      bounds,
      placedBy,
    });
  });
  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    sceneNo,
    groupName: group.name,
    canvas: { width: tree.width, height: tree.height },
    stillFile,
    stillPath,
    still,
    layers,
  };
}
