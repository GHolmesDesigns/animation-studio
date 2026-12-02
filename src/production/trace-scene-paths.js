// @ts-check
/**
 * Shared per-layer path steps used by `produce` and the studio scene-trace
 * route (C125 / decision 0077): proposePaths → proposeFillSweeps → auto-resolve
 * every region → approve → assembleScene.
 */
import { join } from 'node:path';
import {
  assembleScene,
  importPreparedScene,
  ProposalSession,
  proposeFillSweeps,
  proposePaths,
} from '../scene/index.js';

/**
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {import('../scene/import-prepared-scene.js').SceneLayer} SceneLayer
 * @typedef {{ code: string, path?: string, message: string }} TraceError
 * @typedef {{
 *   layer: string,
 *   step: 'proposePaths' | 'proposeFillSweeps' | 'resolve' | 'approve' | 'assemble' | 'skipped' | 'pen-cannot-draw',
 *   done: number,
 *   total: number,
 * }} TraceProgress
 * @typedef {{
 *   layer: string,
 *   ink: number,
 *   fill: number,
 *   regionsResolved: number,
 * }} TracedLayerDetail
 */

/** Path-proposal refusals that mean the pen cannot draw the layer (decision 0064). */
export const PEN_CANNOT_DRAW = new Set(['input.no-line-art', 'input.not-line-art', 'input.too-complex']);

/** Let a cancelled HTTP request's abort land between heavy sync steps. */
function yieldForAbort() {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * Propose ink and fill paths for one layer PNG, resolve every region with
 * `resolveNote`, and approve the plan folder.
 *
 * @param {{
 *   sourcePath: string,
 *   inkDir: string,
 *   planDir: string,
 *   name: string,
 *   resolveNote: string,
 *   signal?: AbortSignal | null,
 * }} options
 * @returns {Promise<{
 *   ok: true,
 *   status: 'approved',
 *   planDir: string,
 *   regionsResolved: number,
 *   ink: number,
 *   fill: number,
 * } | {
 *   ok: true,
 *   status: 'pen-cannot-draw',
 *   code: string,
 * } | {
 *   ok: false,
 *   errors: ReadonlyArray<TraceError>,
 * }>}
 */
export async function approveLayerPaths(options) {
  if (options.signal?.aborted) {
    return {
      ok: false,
      errors: [{ code: 'trace.cancelled', message: 'Scene tracing was cancelled.' }],
    };
  }
  await yieldForAbort();
  if (options.signal?.aborted) {
    return {
      ok: false,
      errors: [{ code: 'trace.cancelled', message: 'Scene tracing was cancelled.' }],
    };
  }
  const ink = proposePaths({
    sourcePath: options.sourcePath,
    outDir: options.inkDir,
    name: options.name,
  });
  if (!ink.ok) {
    const code = ink.errors[0]?.code ?? '';
    if (PEN_CANNOT_DRAW.has(code)) {
      return { ok: true, status: 'pen-cannot-draw', code };
    }
    return {
      ok: false,
      errors: ink.errors.map((e) => ({ ...e, message: `${options.name}: ${e.message}` })),
    };
  }
  if (options.signal?.aborted) {
    return {
      ok: false,
      errors: [{ code: 'trace.cancelled', message: 'Scene tracing was cancelled.' }],
    };
  }
  const fill = proposeFillSweeps({
    sceneDir: options.inkDir,
    outDir: options.planDir,
    name: options.name,
  });
  if (!fill.ok) {
    return {
      ok: false,
      errors: fill.errors.map((e) => ({ ...e, message: `${options.name}: ${e.message}` })),
    };
  }
  const session = new ProposalSession();
  const open = session.open(options.planDir);
  if (!open.ok) return { ok: false, errors: open.errors };
  const unresolved = session.view().proposal.regions.filter((r) => !r.resolved);
  for (const region of unresolved) {
    if (options.signal?.aborted) {
      return {
        ok: false,
        errors: [{ code: 'trace.cancelled', message: 'Scene tracing was cancelled.' }],
      };
    }
    const done = session.resolveRegion(region.id, options.resolveNote);
    if (!done.ok) return { ok: false, errors: done.errors };
  }
  const approved = session.approve();
  if (!approved.ok) return { ok: false, errors: approved.errors };
  return {
    ok: true,
    status: 'approved',
    planDir: options.planDir,
    regionsResolved: unresolved.length,
    ink: approved.plan.paths.filter((p) => p.pass === 'ink').length,
    fill: approved.plan.paths.filter((p) => p.pass === 'fill').length,
  };
}

/**
 * Trace selected layers of a prepared handoff into approved plans and assemble
 * one scene folder. Layers that return a pen-cannot-draw code stay unplanned
 * and are named in `sceneWipeLayers`.
 *
 * @param {{
 *   handoffDir: string,
 *   proposalsDir: string,
 *   assembledDir: string,
 *   resolveNote: string,
 *   shouldTrace?: (layer: SceneLayer) => boolean,
 *   skipAsPlanReveal?: (layer: SceneLayer) => string | null,
 *   onProgress?: (progress: TraceProgress) => void,
 *   signal?: AbortSignal | null,
 * }} options
 * @returns {Promise<{
 *   ok: true,
 *   scene: Scene,
 *   regionsResolved: number,
 *   sceneWipeLayers: string[],
 *   plans: Array<{ layerId: string, planDir: string }>,
 *   detail: {
 *     regionsResolved: number,
 *     layers: TracedLayerDetail[],
 *     skippedPathTracing?: Array<{ layer: string, reveal: string }>,
 *     sceneWipeLayers?: Array<{ layer: string, code: string }>,
 *   },
 *   drawOrderLayers: string[],
 * } | {
 *   ok: false,
 *   errors: ReadonlyArray<TraceError>,
 * }>}
 */
export async function proposeApproveAndAssembleScene(options) {
  const opened = importPreparedScene(options.handoffDir);
  if (!opened.ok) return { ok: false, errors: opened.errors };

  /** @type {Array<{ layerId: string, planDir: string }>} */
  const plans = [];
  /** @type {TracedLayerDetail[]} */
  const perLayer = [];
  /** @type {Array<{ layer: string, reveal: string }>} */
  const skipped = [];
  /** @type {Array<{ layer: string, code: string }>} */
  const sceneWipe = [];

  const candidates = opened.scene.layers.filter((layer) => {
    if (options.skipAsPlanReveal) {
      const reveal = options.skipAsPlanReveal(layer);
      if (reveal) {
        skipped.push({ layer: layer.name, reveal });
        return false;
      }
    }
    if (options.shouldTrace && !options.shouldTrace(layer)) return false;
    return true;
  });
  const total = candidates.length + 1; // + assemble
  let done = 0;

  for (const layer of candidates) {
    if (options.signal?.aborted) {
      return {
        ok: false,
        errors: [{ code: 'trace.cancelled', message: 'Scene tracing was cancelled.' }],
      };
    }
    const inkDir = join(options.proposalsDir, `${layer.id}-ink`);
    const planDir = join(options.proposalsDir, layer.id);
    options.onProgress?.({
      layer: layer.name,
      step: 'proposePaths',
      done,
      total,
    });
    await yieldForAbort();
    if (options.signal?.aborted) {
      return {
        ok: false,
        errors: [{ code: 'trace.cancelled', message: 'Scene tracing was cancelled.' }],
      };
    }
    const traced = await approveLayerPaths({
      sourcePath: join(options.handoffDir, layer.file),
      inkDir,
      planDir,
      name: layer.name,
      resolveNote: options.resolveNote,
      signal: options.signal,
    });
    if (!traced.ok) return { ok: false, errors: traced.errors };
    if (traced.status === 'pen-cannot-draw') {
      sceneWipe.push({ layer: layer.name, code: traced.code });
      options.onProgress?.({
        layer: layer.name,
        step: 'pen-cannot-draw',
        done: done + 1,
        total,
      });
      done += 1;
      continue;
    }
    options.onProgress?.({
      layer: layer.name,
      step: 'approve',
      done: done + 1,
      total,
    });
    plans.push({ layerId: layer.id, planDir: traced.planDir });
    perLayer.push({
      layer: layer.name,
      ink: traced.ink,
      fill: traced.fill,
      regionsResolved: traced.regionsResolved,
    });
    done += 1;
  }

  if (options.signal?.aborted) {
    return {
      ok: false,
      errors: [{ code: 'trace.cancelled', message: 'Scene tracing was cancelled.' }],
    };
  }
  options.onProgress?.({
    layer: '',
    step: 'assemble',
    done,
    total,
  });
  const assembled = assembleScene({
    handoffDir: options.handoffDir,
    plans,
    outDir: options.assembledDir,
  });
  if (!assembled.ok) return { ok: false, errors: assembled.errors };
  const imported = importPreparedScene(assembled.outDir);
  if (!imported.ok) return { ok: false, errors: imported.errors };

  const regionsResolved = perLayer.reduce((sum, row) => sum + row.regionsResolved, 0);
  return {
    ok: true,
    scene: imported.scene,
    regionsResolved,
    sceneWipeLayers: sceneWipe.map((row) => row.layer),
    plans,
    detail: {
      regionsResolved,
      layers: perLayer,
      ...(skipped.length > 0 ? { skippedPathTracing: skipped } : {}),
      ...(sceneWipe.length > 0 ? { sceneWipeLayers: sceneWipe } : {}),
    },
    drawOrderLayers: assembled.drawOrderLayers,
  };
}
