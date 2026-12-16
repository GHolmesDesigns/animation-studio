// @ts-check
/**
 * Studio scene-trace API (C125): trace every pathless layer of one scene into
 * pen paths with the same steps `produce` uses, then revise and save.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { proposeApproveAndAssembleScene } from '../production/trace-scene-paths.js';
import { ProjectSession } from '../project/index.js';
import { resolveProjectPath, studioError } from './paths.js';
import { snapshotStudioTree } from './history.js';
import { clearStudioProjectCache, saveStudioSession, studioProjectSummary } from './projects.js';

/**
 * @typedef {import('./paths.js').StudioError} StudioError
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {import('../scene/import-prepared-scene.js').ScenePath} ScenePath
 * @typedef {import('../project/project-schema.js').SceneApproval} SceneApproval
 * @typedef {{
 *   type: 'progress',
 *   layer: string,
 *   step: string,
 *   done: number,
 *   total: number,
 * }} TraceProgressEvent
 */

/**
 * @param {string} text
 */
function sha256Text(text) {
  return createHash('sha256').update(text).digest('hex');
}

/**
 * @param {Scene} scene
 * @param {number} regionsResolved
 * @param {number} [revision]
 * @returns {Extract<SceneApproval, { status: 'approved' }>}
 */
function studioTraceApproval(scene, regionsResolved, revision = 1) {
  return {
    status: 'approved',
    sceneId: scene.id,
    sourceSha256: sha256Text(`studio-trace:${scene.id}:r${revision}:${regionsResolved}`),
    paths: scene.paths.map((p) => ({
      ...p,
      points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
    })),
    drawOrder: [...scene.drawOrder],
    reviewedRegions: [{
      id: 'reg_studio_trace',
      note: `Traced in the studio; ${regionsResolved} path regions resolved automatically.`,
    }],
    revision,
  };
}

/**
 * Keep hidden / locked / translation from the live scene, and keep paths for
 * layers that were not re-traced (already had ink).
 *
 * @param {Scene} original
 * @param {Scene} assembled
 * @param {ReadonlySet<string>} tracedLayerIds
 * @returns {Scene}
 */
export function mergeTracedScene(original, assembled, tracedLayerIds) {
  /** @type {Map<string, import('../scene/import-prepared-scene.js').SceneLayer>} */
  const prior = new Map(original.layers.map((layer) => [layer.id, layer]));
  const layers = assembled.layers.map((layer) => {
    const prev = prior.get(layer.id);
    if (!prev) return layer;
    return {
      ...layer,
      offsetX: prev.offsetX ?? 0,
      offsetY: prev.offsetY ?? 0,
      ...(prev.hidden === true ? { hidden: true } : {}),
      ...(prev.locked === true ? { locked: true } : {}),
      ...(typeof prev.drawNumber === 'number' ? { drawNumber: prev.drawNumber } : {}),
      ...(typeof prev.revealBrushDiameterPx === 'number'
        ? { revealBrushDiameterPx: prev.revealBrushDiameterPx }
        : {}),
      ...(prev.transform ? { transform: { ...prev.transform } } : {}),
    };
  });

  const keptPaths = original.paths.filter((path) => !tracedLayerIds.has(path.layerId));
  const newPaths = assembled.paths.filter((path) => tracedLayerIds.has(path.layerId));
  /** @type {ScenePath[]} */
  const paths = [];
  /** @type {string[]} */
  const drawOrder = [];

  // Same layer order assemble uses: numbered draw order, then the rest in stack order.
  const ordered = [...layers].sort((a, b) => {
    const an = typeof a.drawNumber === 'number';
    const bn = typeof b.drawNumber === 'number';
    if (an && bn) return /** @type {number} */ (a.drawNumber) - /** @type {number} */ (b.drawNumber);
    if (an !== bn) return an ? -1 : 1;
    return a.stackIndex - b.stackIndex;
  });

  for (const layer of ordered) {
    const layerPaths = tracedLayerIds.has(layer.id)
      ? newPaths.filter((path) => path.layerId === layer.id)
      : keptPaths.filter((path) => path.layerId === layer.id);
    if (layerPaths.length === 0) continue;
    const orderSource = tracedLayerIds.has(layer.id)
      ? assembled.drawOrder.filter((id) => layerPaths.some((path) => path.id === id))
      : original.drawOrder.filter((id) => layerPaths.some((path) => path.id === id));
    for (const path of layerPaths) paths.push({
      ...path,
      points: path.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
    });
    for (const id of orderSource) drawOrder.push(id);
  }

  /** @type {Record<string, string>} */
  const colorRoles = { ...original.colorRoles, ...assembled.colorRoles };

  return {
    ...assembled,
    id: original.id,
    name: original.name,
    layers,
    paths,
    drawOrder,
    colorRoles,
  };
}

/**
 * Trace every pathless layer of a scene into pen paths and save through revise.
 *
 * @param {string} projectsDir
 * @param {string} projectId
 * @param {{ sceneId: string }} body
 * @param {{
 *   signal?: AbortSignal | null,
 *   onProgress?: (event: TraceProgressEvent) => void,
 *   nowTicks?: number,
 * }} [options]
 * @returns {Promise<{
 *   ok: true,
 *   summary: ReturnType<typeof studioProjectSummary>,
 *   regionsResolved: number,
 *   tracedLayers: string[],
 *   skippedLayers: string[],
 *   sceneWipeLayers: string[],
 *   unchanged: boolean,
 * } | {
 *   ok: false,
 *   errors: StudioError[],
 * }>}
 */
export async function traceStudioScene(projectsDir, projectId, body, options = {}) {
  const resolved = resolveProjectPath(projectsDir, projectId);
  if (!resolved.ok) return resolved;

  const session = new ProjectSession();
  const opened = session.open(resolved.directory);
  if (!opened.ok) {
    return {
      ok: false,
      errors: opened.errors.map((error) => studioError(error.code, error.path ?? '/', error.message)),
    };
  }
  const project = session.project;
  if (project === null || project.directory === null) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
  const entry = project.scenes.find((item) => item.scene.id === body.sceneId);
  if (!entry) {
    return {
      ok: false,
      errors: [studioError('scene.unknown', '/sceneId', `This project has no scene "${body.sceneId}".`)],
    };
  }
  if (entry.scene.layers.length === 0) {
    return {
      ok: false,
      errors: [studioError('scene.empty', '/sceneId', 'This scene has no layers to trace.')],
    };
  }

  /** @type {Set<string>} */
  const layersWithPaths = new Set();
  for (const path of entry.scene.paths) layersWithPaths.add(path.layerId);

  const toTrace = entry.scene.layers.filter((layer) => !layersWithPaths.has(layer.id));
  if (toTrace.length === 0) {
    return {
      ok: true,
      summary: studioProjectSummary(project, resolved.id),
      regionsResolved: 0,
      tracedLayers: [],
      skippedLayers: entry.scene.layers.map((layer) => layer.name),
      sceneWipeLayers: [],
      unchanged: true,
    };
  }

  if (options.signal?.aborted) {
    return {
      ok: false,
      errors: [studioError('trace.cancelled', '/trace', 'Scene tracing was cancelled.')],
    };
  }

  const staging = mkdtempSync(join(tmpdir(), 'studio-scene-trace-'));
  try {
    const tracedIds = new Set(toTrace.map((layer) => layer.id));
    const traced = await proposeApproveAndAssembleScene({
      handoffDir: entry.scene.source.directory,
      proposalsDir: join(staging, 'proposals'),
      assembledDir: join(staging, 'assembled'),
      resolveNote: 'Resolved automatically by the studio.',
      shouldTrace: (layer) => tracedIds.has(layer.id),
      signal: options.signal ?? null,
      onProgress: (progress) => {
        options.onProgress?.({
          type: 'progress',
          layer: progress.layer,
          step: progress.step,
          done: progress.done,
          total: progress.total,
        });
      },
    });
    if (!traced.ok) {
      const cancelled = traced.errors.some((error) => error.code === 'trace.cancelled');
      return {
        ok: false,
        errors: traced.errors.map((error) => studioError(
          cancelled ? 'trace.cancelled' : error.code,
          error.path ?? '/trace',
          error.message,
        )),
      };
    }

    if (options.signal?.aborted) {
      return {
        ok: false,
        errors: [studioError('trace.cancelled', '/trace', 'Scene tracing was cancelled.')],
      };
    }

    // No drawable layer gained paths: name the wipe layers. Approve once so
    // Deliver can freeze (produce marks wipe-only scenes approved the same way).
    if (traced.plans.length === 0) {
      const skipped = entry.scene.layers
        .filter((layer) => layersWithPaths.has(layer.id))
        .map((layer) => layer.name);
      if (entry.approval.status === 'approved') {
        return {
          ok: true,
          summary: studioProjectSummary(project, resolved.id),
          regionsResolved: 0,
          tracedLayers: [],
          skippedLayers: skipped,
          sceneWipeLayers: traced.sceneWipeLayers,
          unchanged: true,
        };
      }
      const wipeBefore = snapshotStudioTree(resolved.directory);
      const wipeApproved = session.revise(
        entry.scene.id,
        entry.scene,
        studioTraceApproval(entry.scene, 0, 1),
      );
      if (!wipeApproved.ok) {
        return {
          ok: false,
          errors: wipeApproved.errors.map((error) => studioError(error.code, error.path ?? '/trace', error.message)),
        };
      }
      const sequenced = session.sequenceAfterTrace(entry);
      if (!sequenced.ok) {
        return { ok: false, errors: sequenced.errors.map((error) => studioError(error.code, error.path ?? '/trace', error.message)) };
      }
      const wipeSaved = saveStudioSession(session, resolved.directory, wipeBefore, {
        label: `Trace scene ${entry.scene.name}`,
        nowTicks: options.nowTicks,
      });
      if (!wipeSaved.ok) {
        return {
          ok: false,
          errors: wipeSaved.errors.map((error) => studioError(error.code, error.path ?? '/trace', error.message)),
        };
      }
      clearStudioProjectCache();
      const wipeNext = session.project;
      if (wipeNext === null) {
        return {
          ok: false,
          errors: [studioError('project.not-found', '/project', 'Project not found.')],
        };
      }
      return {
        ok: true,
        summary: studioProjectSummary(wipeNext, resolved.id),
        regionsResolved: 0,
        tracedLayers: [],
        skippedLayers: skipped,
        sceneWipeLayers: traced.sceneWipeLayers,
        unchanged: false,
      };
    }

    const merged = mergeTracedScene(entry.scene, traced.scene, tracedIds);
    const priorRevision = entry.approval.status === 'approved' ? entry.approval.revision : 0;
    const traceBefore = snapshotStudioTree(resolved.directory);
    const revised = session.revise(
      entry.scene.id,
      merged,
      studioTraceApproval(merged, traced.regionsResolved, priorRevision + 1),
    );
    if (!revised.ok) {
      return {
        ok: false,
        errors: revised.errors.map((error) => studioError(error.code, error.path ?? '/trace', error.message)),
      };
    }
    const sequenced = session.sequenceAfterTrace(entry);
    if (!sequenced.ok) {
      return { ok: false, errors: sequenced.errors.map((error) => studioError(error.code, error.path ?? '/trace', error.message)) };
    }
    const saved = saveStudioSession(session, resolved.directory, traceBefore, {
      label: `Trace scene ${entry.scene.name}`,
      nowTicks: options.nowTicks,
    });
    if (!saved.ok) {
      return {
        ok: false,
        errors: saved.errors.map((error) => studioError(error.code, error.path ?? '/trace', error.message)),
      };
    }
    clearStudioProjectCache();
    const next = session.project;
    if (next === null) {
      return {
        ok: false,
        errors: [studioError('project.not-found', '/project', 'Project not found.')],
      };
    }
    return {
      ok: true,
      summary: studioProjectSummary(next, resolved.id),
      regionsResolved: traced.regionsResolved,
      tracedLayers: traced.detail.layers.map((row) => row.layer),
      skippedLayers: entry.scene.layers
        .filter((layer) => layersWithPaths.has(layer.id))
        .map((layer) => layer.name),
      sceneWipeLayers: traced.sceneWipeLayers,
      ...('warning' in sequenced && typeof sequenced.warning === 'string' ? { notice: sequenced.warning } : {}),
      unchanged: false,
    };
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
