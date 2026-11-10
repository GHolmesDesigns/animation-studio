// @ts-check
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve, isAbsolute } from 'node:path';
import { importPreparedScene } from './import-prepared-scene.js';
import { decodePng } from './png-decode.js';
import { locateLayer } from './locate-layer.js';
import { PsdError, readPsdLayerTree } from './psd-layers.js';
import { SUPPORTED_SCHEMA_VERSION } from './handoff-schema.js';

/**
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {{ id: string, name: string, bounds: { x: number, y: number, width: number, height: number }, placedBy: 'psd-rect' | 'pixel-match' }} PreparedLayer
 * @typedef {{ ok: true, outDir: string, layers: PreparedLayer[] }} PrepareSuccess
 * @typedef {{ ok: false, errors: HandoffError[] }} PrepareFailure
 */

/**
 * Build a handoff folder for one scene of a layered PSD and its prepared
 * exports. Read-only with respect to the sources. Every disagreement between
 * the PSD and the exported files is reported and nothing is written; the
 * output is re-opened with the importer before it is kept.
 *
 * Paths and draw order are left empty: they come from a later stroke proposal.
 *
 * @param {{ psdPath: string, cellsDir: string, scene: string | number, outDir: string, name?: string }} options
 * @returns {PrepareSuccess | PrepareFailure}
 */
export function prepareHandoff({ psdPath, cellsDir, scene, outDir, name }) {
  /** @type {HandoffError[]} */
  const errors = [];
  /** @param {string} code @param {string} path @param {string} message */
  const fail = (code, path, message) => errors.push({ code, path, message });
  const sceneNo = String(scene).padStart(3, '0');
  if (!/^\d{3}$/.test(sceneNo)) return { ok: false, errors: [{ code: 'scene.invalid', path: '', message: `"${scene}" is not a scene number.` }] };

  // Output must be new and must not live inside the source folder.
  const out = resolve(outDir);
  let sourceRoot;
  try { sourceRoot = realpathSync(cellsDir); } catch {
    return { ok: false, errors: [{ code: 'source.unreadable', path: '', message: `The components folder "${cellsDir}" could not be opened.` }] };
  }
  const rel = relative(sourceRoot, out);
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
    return { ok: false, errors: [{ code: 'output.inside-source', path: '', message: 'The output folder must be outside the components folder so the sources are never touched.' }] };
  }
  if (existsSync(out) && readdirSync(out).length > 0) {
    return { ok: false, errors: [{ code: 'output.exists', path: '', message: `The output folder "${outDir}" already has files; choose a new or empty folder.` }] };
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

  // Exported files for this scene: <prefix>-NNN.png is the approved still, <prefix>-NNNx.png are components.
  const files = readdirSync(sourceRoot);
  const stillFile = files.find((f) => new RegExp(`-${sceneNo}\\.png$`).test(f));
  /** @type {Map<string, string>} */
  const componentFiles = new Map();
  for (const f of files) {
    const m = new RegExp(`-${sceneNo}([a-z])\\.png$`).exec(f);
    if (m) componentFiles.set(m[1], f);
  }
  if (!stillFile) fail('still.missing', '/reference', `No approved still named "*-${sceneNo}.png" in the components folder.`);

  const psdNames = psdLayers.map((l) => l.name.toLowerCase());
  const missingFiles = psdNames.filter((n) => !componentFiles.has(n));
  const extraFiles = [...componentFiles.keys()].filter((k) => !psdNames.includes(k));
  if (missingFiles.length > 0 || extraFiles.length > 0) {
    fail('components.mismatch', '/layers',
      `The PSD group "${group.name}" and the exported components disagree` +
      (missingFiles.length > 0 ? `; no export for layer ${missingFiles.map((n) => n.toUpperCase()).join(', ')}` : '') +
      (extraFiles.length > 0 ? `; no PSD layer for export ${extraFiles.map((n) => `${sceneNo}${n}`).join(', ')}` : '') + '.');
  }
  if (errors.length > 0 || !stillFile) return { ok: false, errors };

  /** @type {import('./png-decode.js').Bitmap} */
  let still;
  try { still = decodePng(readFileSync(join(sourceRoot, stillFile))); } catch (e) {
    return { ok: false, errors: [{ code: 'still.unreadable', path: '/reference', message: `The approved still "${stillFile}" could not be decoded: ${/** @type {Error} */ (e).message}.` }] };
  }
  if (still.width !== tree.width || still.height !== tree.height) {
    return { ok: false, errors: [{ code: 'still.size-mismatch', path: '/reference', message: `The approved still is ${still.width}×${still.height} but the PSD canvas is ${tree.width}×${tree.height}.` }] };
  }

  /** @type {PreparedLayer[]} */
  const layers = [];
  /** @type {{ id: string, name: string, source: string, bounds: PreparedLayer['bounds'] }[]} */
  const manifestLayers = [];
  psdLayers.forEach((layer, i) => {
    const letter = layer.name.toLowerCase();
    const file = /** @type {string} */ (componentFiles.get(letter));
    const id = `lyr_${sceneNo}${letter}`;
    /** @type {import('./png-decode.js').Bitmap} */
    let bitmap;
    try { bitmap = decodePng(readFileSync(join(sourceRoot, file))); } catch (e) {
      return fail('layer.png-unreadable', `/layers/${i}`, `Layer ${layer.name} export "${file}" could not be decoded: ${/** @type {Error} */ (e).message}.`);
    }
    const { rect } = layer;
    const rectFits = rect.right - rect.left === bitmap.width && rect.bottom - rect.top === bitmap.height &&
      rect.left >= 0 && rect.top >= 0 && rect.right <= tree.width && rect.bottom <= tree.height;
    /** @type {PreparedLayer['bounds']} */
    let bounds;
    /** @type {PreparedLayer['placedBy']} */
    let placedBy;
    if (rectFits) {
      bounds = { x: rect.left, y: rect.top, width: bitmap.width, height: bitmap.height };
      placedBy = 'psd-rect';
    } else {
      const found = locateLayer(bitmap, still);
      if (!found.ok) {
        return fail('layer.unplaceable', `/layers/${i}`,
          `Layer ${layer.name} ("${file}", ${bitmap.width}×${bitmap.height}) is trimmed differently from the PSD layer (${rect.right - rect.left}×${rect.bottom - rect.top}), and its position could not be confirmed: ${found.reason}.`);
      }
      bounds = { x: found.x, y: found.y, width: bitmap.width, height: bitmap.height };
      placedBy = 'pixel-match';
    }
    layers.push({ id, name: layer.name, bounds, placedBy });
    manifestLayers.push({ id, name: layer.name, source: file, bounds });
  });
  if (errors.length > 0) return { ok: false, errors };

  // Write the handoff, then prove the importer opens it.
  const createdOut = !existsSync(out);
  try {
    mkdirSync(join(out, 'layers'), { recursive: true });
    copyFileSync(join(sourceRoot, stillFile), join(out, 'reference.png'));
    for (const l of manifestLayers) copyFileSync(join(sourceRoot, l.source), join(out, 'layers', `${basename(l.source).replace(/^.*-/, '')}`));
    const manifest = {
      schemaVersion: SUPPORTED_SCHEMA_VERSION,
      sceneId: `scene-${sceneNo}`,
      name: name ?? `Scene ${sceneNo}`,
      canvas: { width: tree.width, height: tree.height },
      colorRoles: {},
      reference: { file: 'reference.png' },
      layers: manifestLayers.map((l) => ({ id: l.id, name: l.name, file: `layers/${basename(l.source).replace(/^.*-/, '')}`, bounds: l.bounds })),
      paths: [],
      drawOrder: [],
    };
    writeFileSync(join(out, 'handoff.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    const check = importPreparedScene(out);
    if (!check.ok) {
      rmSync(out, { recursive: true, force: true });
      return { ok: false, errors: check.errors };
    }
  } catch (e) {
    if (createdOut) rmSync(out, { recursive: true, force: true });
    else for (const f of readdirSync(out)) rmSync(join(out, f), { recursive: true, force: true });
    return { ok: false, errors: [{ code: 'output.write-failed', path: '', message: `The handoff could not be written: ${/** @type {Error} */ (e).message}` }] };
  }
  return { ok: true, outDir: out, layers };
}
