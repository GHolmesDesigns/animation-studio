// @ts-check
/**
 * Combine a prepared-scene handoff with approved per-layer plans into one scene
 * the studio opens (decision 0026 / C028). Inputs are read only; output is a new
 * handoff folder.
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { MANIFEST_FILE, SUPPORTED_SCHEMA_VERSION, validateManifest } from './handoff-schema.js';
import { importPreparedScene } from './import-prepared-scene.js';
import { APPROVED_PLAN_FILE, readApprovedPlanFile } from './proposal-session.js';

/**
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {import('./import-prepared-scene.js').Scene} Scene
 * @typedef {{ layerId: string, planDir: string }} PlanBinding
 * @typedef {'explicit' | 'layer-names' | 'plan-arguments'} OrderSource
 * @typedef {{
 *   ok: true,
 *   outDir: string,
 *   pathCountByLayer: Record<string, number>,
 *   unplannedLayers: Array<{ id: string, name: string }>,
 *   colorRoleWarnings: string[],
 *   drawOrderLayers: string[],
 *   orderSource: OrderSource,
 *   unnumberedPlannedLayers: Array<{ id: string, name: string }>,
 * }} AssembleSuccess
 * @typedef {{ ok: false, errors: HandoffError[] }} AssembleFailure
 */

/** @param {string} code @param {string} path @param {string} message @returns {HandoffError} */
const problem = (code, path, message) => ({ code, path, message });

/**
 * Objects draw in the order given by `order` when it is supplied; otherwise in
 * the order of the layers' draw numbers (a leading number in the PSD layer
 * name, decision 0032), with unnumbered layers after the numbered ones in the
 * order their plans were named; otherwise, when no planned layer has a number,
 * in the order the plans were named (decision 0026). Stacking is never touched.
 *
 * @param {{
 *   handoffDir: string,
 *   plans: ReadonlyArray<PlanBinding>,
 *   outDir: string,
 *   order?: ReadonlyArray<string>,
 * }} options
 * @returns {AssembleSuccess | AssembleFailure}
 */
export function assembleScene({ handoffDir, plans, outDir, order }) {
  /** @type {HandoffError[]} */
  const errors = [];
  /** @param {string} code @param {string} path @param {string} message */
  const fail = (code, path, message) => errors.push(problem(code, path, message));

  if (!Array.isArray(plans)) {
    return { ok: false, errors: [problem('assemble.no-plans', '', 'plans must be a list of { layerId, planDir } bindings (empty when every layer is unplanned).')] };
  }

  const out = resolve(outDir);
  if (existsSync(out) && readdirSync(out).length > 0) {
    return { ok: false, errors: [problem('output.exists', '', `The output folder "${outDir}" already has files; choose a new or empty folder.`)] };
  }

  const imported = importPreparedScene(handoffDir);
  if (!imported.ok) return { ok: false, errors: imported.errors };
  const { scene } = imported;
  /** @type {Map<string, import('./import-prepared-scene.js').SceneLayer>} */
  const layersById = new Map(scene.layers.map((l) => [l.id, l]));

  /** @type {Set<string>} */
  const seenLayerIds = new Set();
  for (let i = 0; i < plans.length; i += 1) {
    const binding = plans[i];
    const at = `/plans/${i}`;
    if (typeof binding?.layerId !== 'string' || binding.layerId.trim() === '') {
      fail('assemble.invalid-plan', `${at}/layerId`, 'Each plan needs a layer id.');
      continue;
    }
    if (seenLayerIds.has(binding.layerId)) {
      fail('assemble.duplicate-layer', at, `Layer "${binding.layerId}" is named more than once.`);
      continue;
    }
    seenLayerIds.add(binding.layerId);
    if (!layersById.has(binding.layerId)) {
      fail('assemble.unknown-layer', at, `Layer "${binding.layerId}" is not in the prepared scene handoff.`);
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  // Which plan goes first. `sequence` holds indexes into `plans`.
  /** @type {number[]} */
  let sequence = plans.map((_, i) => i);
  /** @type {OrderSource} */
  let orderSource = 'plan-arguments';
  /** @type {Array<{ id: string, name: string }>} */
  let unnumberedPlannedLayers = [];
  if (order !== undefined) {
    const planned = new Set(plans.map((p) => p.layerId));
    /** @type {Set<string>} */
    const named = new Set();
    if (!Array.isArray(order)) fail('assemble.invalid-order', '/order', 'order must be a list of layer ids.');
    else {
      order.forEach((id, i) => {
        if (typeof id !== 'string' || !planned.has(id)) {
          fail('assemble.order-unknown-layer', `/order/${i}`, `Layer ${JSON.stringify(id)} is in the explicit order but has no plan.`);
        } else if (named.has(id)) {
          fail('assemble.order-duplicate', `/order/${i}`, `Layer "${id}" is named more than once in the explicit order.`);
        } else named.add(id);
      });
      const missing = [...planned].filter((id) => !named.has(id));
      if (missing.length > 0) {
        fail('assemble.order-incomplete', '/order', `The explicit order must name every planned layer; missing ${missing.map((id) => `"${id}"`).join(', ')}.`);
      }
    }
    if (errors.length > 0) return { ok: false, errors };
    sequence = /** @type {string[]} */ (order).map((id) => plans.findIndex((p) => p.layerId === id));
    orderSource = 'explicit';
  } else if (plans.some((p) => typeof layersById.get(p.layerId)?.drawNumber === 'number')) {
    const drawNumberOf = (/** @type {number} */ i) => layersById.get(plans[i].layerId)?.drawNumber;
    const numbered = sequence.filter((i) => typeof drawNumberOf(i) === 'number')
      .sort((a, b) => /** @type {number} */ (drawNumberOf(a)) - /** @type {number} */ (drawNumberOf(b)));
    const rest = sequence.filter((i) => typeof drawNumberOf(i) !== 'number');
    sequence = [...numbered, ...rest];
    orderSource = 'layer-names';
    unnumberedPlannedLayers = rest.map((i) => {
      const layer = /** @type {import('./import-prepared-scene.js').SceneLayer} */ (layersById.get(plans[i].layerId));
      return { id: layer.id, name: layer.name };
    });
  }

  /** @type {Record<string, string>} */
  const colorRoles = {};
  /** @type {string[]} */
  const colorRoleWarnings = [];
  /** @type {Array<{ id: string, layerId: string, type: string, pass: string, colorRole: string, points: Array<[number, number]> }>} */
  const assembledPaths = [];
  /** @type {string[]} */
  const drawOrder = [];
  /** @type {Record<string, number>} */
  const pathCountByLayer = {};
  /** @type {Set<string>} */
  const usedPathIds = new Set();

  for (const i of sequence) {
    const { layerId, planDir } = plans[i];
    const layer = /** @type {import('./import-prepared-scene.js').SceneLayer} */ (layersById.get(layerId));
    const at = `/plans/${i}`;
    const planFolder = resolve(planDir);
    const planFile = join(planFolder, APPROVED_PLAN_FILE);

    if (!existsSync(planFile)) {
      fail(
        'assemble.unapproved-plan',
        at,
        `No ${APPROVED_PLAN_FILE} in "${planDir}". Only an approved plan from a completed review is accepted.`,
      );
      continue;
    }

    const loaded = readApprovedPlanFile(planFile);
    if (!loaded.ok) {
      for (const e of loaded.errors) fail(e.code, e.path || at, e.message);
      continue;
    }

    const layerPngPath = join(scene.source.directory, layer.file);
    let layerBytes;
    try { layerBytes = readFileSync(layerPngPath); } catch {
      fail('assemble.layer-unreadable', `${at}/layer`, `Layer "${layerId}" image "${layer.file}" could not be read.`);
      continue;
    }
    const layerSha = createHash('sha256').update(layerBytes).digest('hex');
    if (loaded.plan.sourceSha256 !== layerSha) {
      fail(
        'assemble.source-mismatch',
        `${at}/sourceSha256`,
        `Approved plan for layer "${layerId}" (${layer.name}) was made from a different PNG than the handoff layer image.`,
      );
      continue;
    }

    const planHandoffPath = join(planFolder, MANIFEST_FILE);
    if (!existsSync(planHandoffPath)) {
      fail('assemble.plan-handoff-missing', at, `Plan folder for layer "${layerId}" needs its ${MANIFEST_FILE} for color roles.`);
      continue;
    }
    /** @type {any} */
    let planManifest;
    try { planManifest = JSON.parse(readFileSync(planHandoffPath, 'utf8')); } catch {
      fail('assemble.plan-handoff-invalid', at, `Plan folder for layer "${layerId}" has an unreadable ${MANIFEST_FILE}.`);
      continue;
    }
    if (typeof planManifest?.colorRoles !== 'object' || planManifest.colorRoles === null || Array.isArray(planManifest.colorRoles)) {
      fail('assemble.plan-handoff-invalid', `${at}/colorRoles`, `Plan folder for layer "${layerId}" needs a colorRoles object.`);
      continue;
    }
    for (const [role, hex] of Object.entries(planManifest.colorRoles)) {
      if (typeof hex !== 'string') {
        fail('assemble.plan-handoff-invalid', `${at}/colorRoles/${role}`, `Color role "${role}" must be a hex color.`);
        continue;
      }
      // Layer proposals measure ink independently; keep the first hex and warn (decision 0026).
      if (colorRoles[role] !== undefined && colorRoles[role] !== hex) {
        colorRoleWarnings.push(
          `Color role "${role}" kept ${colorRoles[role]}; layer "${layerId}" measured ${hex}.`,
        );
      } else if (colorRoles[role] === undefined) {
        colorRoles[role] = hex;
      }
    }

    const { x: ox, y: oy } = layer.bounds;
    /** @type {Map<string, string>} */
    const idMap = new Map();
    const planPathIds = new Set(loaded.plan.paths.map((p) => p.id));

    for (const path of loaded.plan.paths) {
      if (typeof path.id !== 'string' || typeof path.pass !== 'string' || typeof path.colorRole !== 'string' || path.type !== 'polyline') {
        fail('approve.plan-invalid', `${at}/paths`, `Approved plan for layer "${layerId}" has a path that is not a polyline with id, pass and colorRole.`);
        break;
      }
      if (!Array.isArray(path.points) || path.points.length < 2) {
        fail('approve.plan-invalid', `${at}/paths/${path.id}`, `Path "${path.id}" needs at least two points.`);
        break;
      }
      const newId = uniquePathId(layerId, path.id, usedPathIds);
      if (!newId.ok) {
        fail(newId.error.code, `${at}/paths/${path.id}`, newId.error.message);
        break;
      }
      idMap.set(path.id, newId.id);
      usedPathIds.add(newId.id);

      /** @type {Array<[number, number]>} */
      const points = [];
      let outOfBounds = false;
      for (let pi = 0; pi < path.points.length; pi += 1) {
        const pt = path.points[pi];
        if (!Array.isArray(pt) || pt.length !== 2 || typeof pt[0] !== 'number' || typeof pt[1] !== 'number'
          || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
          fail('approve.plan-invalid', `${at}/paths/${path.id}/points/${pi}`, `Path "${path.id}" point ${pi} must be [x, y].`);
          outOfBounds = true;
          break;
        }
        const x = pt[0] + ox;
        const y = pt[1] + oy;
        if (x < 0 || y < 0 || x > scene.canvas.width || y > scene.canvas.height) {
          fail(
            'path.out-of-bounds',
            `${at}/paths/${path.id}/points/${pi}`,
            `Path "${path.id}" for layer "${layerId}" lands outside the ${scene.canvas.width}×${scene.canvas.height} canvas after placement.`,
          );
          outOfBounds = true;
          break;
        }
        points.push([x, y]);
      }
      if (outOfBounds || errors.length > 0) break;

      assembledPaths.push({
        id: newId.id,
        layerId,
        type: 'polyline',
        pass: path.pass,
        colorRole: path.colorRole,
        points,
      });
    }
    if (errors.length > 0) continue;

    for (let di = 0; di < loaded.plan.drawOrder.length; di += 1) {
      const id = loaded.plan.drawOrder[di];
      if (!planPathIds.has(id) || !idMap.has(id)) {
        fail('approve.plan-invalid', `${at}/drawOrder/${di}`, `drawOrder entry ${JSON.stringify(id)} is not a path in the approved plan for layer "${layerId}".`);
        break;
      }
      drawOrder.push(/** @type {string} */ (idMap.get(id)));
    }
    pathCountByLayer[layerId] = loaded.plan.paths.length;
  }

  if (errors.length > 0) return { ok: false, errors };

  const unplannedLayers = scene.layers
    .filter((l) => !seenLayerIds.has(l.id))
    .map((l) => ({ id: l.id, name: l.name }));

  const manifest = {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    sceneId: scene.id,
    name: scene.name,
    canvas: { width: scene.canvas.width, height: scene.canvas.height },
    colorRoles,
    reference: { file: scene.reference.file },
    layers: scene.layers.map((l) => {
      /** @type {Record<string, unknown>} */
      const entry = {
        id: l.id,
        name: l.name,
        file: l.file,
        bounds: { x: l.bounds.x, y: l.bounds.y, width: l.bounds.width, height: l.bounds.height },
      };
      if (l.revealBrushDiameterPx !== undefined) entry.revealBrushDiameterPx = l.revealBrushDiameterPx;
      if (l.drawNumber !== undefined) entry.drawNumber = l.drawNumber;
      return entry;
    }),
    paths: assembledPaths,
    drawOrder,
  };

  const schemaProblems = validateManifest(manifest);
  if (schemaProblems.length > 0) return { ok: false, errors: schemaProblems };

  const createdOut = !existsSync(out);
  try {
    mkdirSync(join(out, 'layers'), { recursive: true });
    copyFileSync(join(scene.source.directory, scene.reference.file), join(out, basename(scene.reference.file)));
    for (const layer of scene.layers) {
      const dest = join(out, layer.file);
      mkdirSync(join(dest, '..'), { recursive: true });
      copyFileSync(join(scene.source.directory, layer.file), dest);
    }
    // Compact JSON: pretty-indent pushes a filled scene 005 (~880 paths) over the
    // 1 MiB manifest limit; the importer accepts either form.
    writeFileSync(join(out, MANIFEST_FILE), `${JSON.stringify(manifest)}\n`);
    const check = importPreparedScene(out);
    if (!check.ok) {
      cleanUp(out, createdOut);
      return { ok: false, errors: check.errors };
    }
  } catch (e) {
    cleanUp(out, createdOut);
    return {
      ok: false,
      errors: [problem('output.write-failed', '', `The assembled scene could not be written: ${/** @type {Error} */ (e).message}`)],
    };
  }

  return {
    ok: true,
    outDir: out,
    pathCountByLayer,
    unplannedLayers,
    colorRoleWarnings,
    drawOrderLayers: sequence.map((i) => plans[i].layerId),
    orderSource,
    unnumberedPlannedLayers,
  };
}

/**
 * @param {string} layerId
 * @param {string} pathId
 * @param {Set<string>} used
 * @returns {{ ok: true, id: string } | { ok: false, error: HandoffError }}
 */
function uniquePathId(layerId, pathId, used) {
  const candidate = `${layerId}_${pathId}`;
  if (candidate.length > 64 || !/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(candidate)) {
    return {
      ok: false,
      error: problem(
        'assemble.path-id-invalid',
        '',
        `Could not form a unique path id from layer "${layerId}" and path "${pathId}".`,
      ),
    };
  }
  if (used.has(candidate)) {
    return {
      ok: false,
      error: problem('assemble.path-id-conflict', '', `Path id "${candidate}" collides with another assembled path.`),
    };
  }
  return { ok: true, id: candidate };
}

/** @param {string} out @param {boolean} created */
function cleanUp(out, created) {
  if (created) rmSync(out, { recursive: true, force: true });
  else for (const f of readdirSync(out)) rmSync(join(out, f), { recursive: true, force: true });
}
