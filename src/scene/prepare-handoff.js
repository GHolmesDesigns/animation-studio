// @ts-check
import { copyFileSync, existsSync, mkdirSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, isAbsolute } from 'node:path';
import { importPreparedScene } from './import-prepared-scene.js';
import { resolveSceneComponents } from './scene-components.js';
import { splitByDrawNumber } from './draw-order.js';
import { SUPPORTED_SCHEMA_VERSION } from './handoff-schema.js';

/**
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {{ id: string, name: string, drawNumber: number | null, bounds: { x: number, y: number, width: number, height: number }, placedBy: 'psd-rect' | 'pixel-match' }} PreparedLayer
 * @typedef {{
 *   ok: true,
 *   outDir: string,
 *   layers: PreparedLayer[],
 *   drawOrder: string[],
 *   unnumberedLayers: Array<{ id: string, name: string }>,
 * }} PrepareSuccess
 * @typedef {{ ok: false, errors: HandoffError[] }} PrepareFailure
 */

/** @param {string} out @param {string} root */
function isInside(out, root) {
  const rel = relative(root, out);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/**
 * Build a handoff folder for one scene of a layered PSD and its prepared
 * exports. Read-only with respect to the sources. Every disagreement between
 * the PSD and the exported files is reported and nothing is written; the
 * output is re-opened with the importer before it is kept.
 *
 * Layers are matched to PNGs by full name in `<components>/<scene>/` (or, for a
 * single-letter layer, by the older `<prefix>-<scene><letter>.png` suffix). A
 * leading number in a layer name sets its draw order (decision 0032); stacking
 * is always the PSD order. `components` defaults to `cellsDir`.
 *
 * Paths are left empty: they come from a later stroke proposal.
 *
 * @param {{ psdPath: string, cellsDir: string, componentsDir?: string, scene: string | number, outDir: string, name?: string }} options
 * @returns {PrepareSuccess | PrepareFailure}
 */
export function prepareHandoff({ psdPath, cellsDir, componentsDir, scene, outDir, name }) {
  const sceneNo = String(scene).padStart(3, '0');
  if (!/^\d{3}$/.test(sceneNo)) return { ok: false, errors: [{ code: 'scene.invalid', path: '', message: `"${scene}" is not a scene number.` }] };

  // Output must be new and must not live inside a source folder.
  const out = resolve(outDir);
  /** @type {string[]} */
  const sourceRoots = [];
  for (const dir of componentsDir === undefined ? [cellsDir] : [cellsDir, componentsDir]) {
    try { sourceRoots.push(realpathSync(dir)); } catch {
      return { ok: false, errors: [{ code: 'source.unreadable', path: '', message: `The components folder "${dir}" could not be opened.` }] };
    }
  }
  if (sourceRoots.some((root) => isInside(out, root))) {
    return { ok: false, errors: [{ code: 'output.inside-source', path: '', message: 'The output folder must be outside the components folder so the sources are never touched.' }] };
  }
  if (existsSync(out) && readdirSync(out).length > 0) {
    return { ok: false, errors: [{ code: 'output.exists', path: '', message: `The output folder "${outDir}" already has files; choose a new or empty folder.` }] };
  }

  const resolved = resolveSceneComponents({ psdPath, cellsDir, componentsDir, scene: sceneNo });
  if (!resolved.ok) return resolved;

  /** @type {PreparedLayer[]} */
  const layers = resolved.layers.map((l) => ({ id: l.id, name: l.name, drawNumber: l.drawNumber, bounds: l.bounds, placedBy: l.placedBy }));
  const { numbered, unnumbered } = splitByDrawNumber(layers);

  // Write the handoff, then prove the importer opens it.
  const createdOut = !existsSync(out);
  try {
    mkdirSync(join(out, 'layers'), { recursive: true });
    copyFileSync(resolved.stillPath, join(out, 'reference.png'));
    for (const l of resolved.layers) copyFileSync(l.source, join(out, l.handoffFile));
    const manifest = {
      schemaVersion: SUPPORTED_SCHEMA_VERSION,
      sceneId: `scene-${sceneNo}`,
      name: name ?? `Scene ${sceneNo}`,
      canvas: resolved.canvas,
      colorRoles: {},
      reference: { file: 'reference.png' },
      // Array order is stacking order, bottom first, exactly as in the PSD.
      layers: resolved.layers.map((l) => ({
        id: l.id,
        name: l.name,
        file: l.handoffFile,
        bounds: l.bounds,
        offsetX: 0,
        offsetY: 0,
        ...(l.drawNumber === null ? {} : { drawNumber: l.drawNumber }),
      })),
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
  return {
    ok: true,
    outDir: out,
    layers,
    drawOrder: numbered.map((l) => l.id),
    unnumberedLayers: unnumbered.map((l) => ({ id: l.id, name: l.name })),
  };
}
