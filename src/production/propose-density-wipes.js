// @ts-check
// Propose the fewest left-to-right wipes a too-dense paced fit needs (decision 0058).

import { fitSceneDrawWindow, setObjectReveal } from '../project/index.js';
import { defaultObjectReveal, isNonPenReveal } from '../project/reveal.js';
import { TICKS_PER_SECOND } from '../scene/timeline.js';
import { layersInDrawOrder } from './propose.js';

/**
 * @typedef {import('../project/session.js').ProjectSession} ProjectSession
 */
/** Exhaustive search stops above this many candidates in one scene. */
export const DENSITY_WIPE_CANDIDATE_LIMIT = 12;

/** Default wipe applied to each proposed layer. */
export const DEFAULT_DENSITY_WIPE = Object.freeze(/** @type {const} */ ({
  mode: 'wipe',
  direction: 'left-to-right',
}));

/**
 * @typedef {import('./plan.js').PlanScene} PlanScene
 * @typedef {import('../project/io.js').Project} Project
 * @typedef {{ code: string, path?: string, message: string, minimumTicks?: number, availableTicks?: number }} DensityError
 * @typedef {{
 *   layer: string,
 *   setBy: 'rule',
 *   reveal: { mode: 'wipe', direction: 'left-to-right' },
 * }} ProposedDensityWipe
 * @typedef {{
 *   layers: string[],
 *   needSecondsBefore: number,
 *   availableSecondsBefore: number,
 *   needSecondsAfter: number,
 *   availableSecondsAfter: number,
 *   wipes: ProposedDensityWipe[],
 * }} DensityWipeProposal
 */

/**
 * Layer names the plan leaves on the pen with no `reveal` set. An explicit
 * `"reveal": { "mode": "draw" }` is not a candidate.
 * @param {{
 *   layers: ReadonlyArray<{ id: string, name: string }>,
 *   paths: ReadonlyArray<{ id: string, layerId: string }>,
 *   drawOrder: ReadonlyArray<string>,
 * }} scene
 * @param {Readonly<Record<string, { reveal?: unknown }>>} [planObjects]
 * @returns {string[]}
 */
export function densityWipeCandidates(scene, planObjects = {}) {
  return layersInDrawOrder(scene)
    .map((layer) => layer.name)
    .filter((name) => planObjects[name]?.reveal === undefined);
}

/**
 * Numeric draw prefix of a layer name such as `10-desk-front`, or Infinity.
 * @param {string} name
 */
export function drawNumberOf(name) {
  const n = Number.parseInt(name, 10);
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}

/**
 * Every k-subset of `items`, in lexicographic index order.
 * @template T
 * @param {ReadonlyArray<T>} items
 * @param {number} k
 * @returns {T[][]}
 */
export function combinations(items, k) {
  /** @type {T[][]} */
  const out = [];
  /** @param {number} start @param {T[]} chosen */
  const walk = (start, chosen) => {
    if (chosen.length === k) {
      out.push([...chosen]);
      return;
    }
    for (let i = start; i < items.length; i += 1) {
      chosen.push(items[i]);
      walk(i + 1, chosen);
      chosen.pop();
    }
  };
  walk(0, []);
  return out;
}

/**
 * Contour line still on the pen after wiping `wipedNames` (fill sweeps omitted).
 * @param {Project} project
 * @param {string} sceneId
 * @param {ReadonlyArray<string>} wipedNames
 */
export function lineLeftOnPen(project, sceneId, wipedNames) {
  const entry = project.scenes.find((s) => s.scene.id === sceneId);
  if (!entry) return 0;
  const wiped = new Set(wipedNames);
  const nameById = new Map(entry.scene.layers.map((l) => [l.id, l.name]));
  const cueOf = new Map(entry.objectCues.map((c) => [c.layerId, c]));
  let total = 0;
  for (const stroke of entry.timing.strokes) {
    const name = nameById.get(stroke.layerId);
    if (name === undefined || wiped.has(name)) continue;
    const reveal = cueOf.get(stroke.layerId)?.reveal ?? defaultObjectReveal();
    if (isNonPenReveal(reveal)) continue;
    if (stroke.pass === 'fill') continue;
    total += stroke.lengthPx;
  }
  return total;
}

/**
 * @param {string[]} a
 * @param {string[]} b
 * @param {ReadonlySet<string>} characterNames
 * @param {Project} project
 * @param {string} sceneId
 */
function compareWipeSets(a, b, characterNames, project, sceneId) {
  const aKeepsCharacters = a.every((name) => !characterNames.has(name)) ? 1 : 0;
  const bKeepsCharacters = b.every((name) => !characterNames.has(name)) ? 1 : 0;
  if (aKeepsCharacters !== bKeepsCharacters) return bKeepsCharacters - aKeepsCharacters;

  const aLine = lineLeftOnPen(project, sceneId, a);
  const bLine = lineLeftOnPen(project, sceneId, b);
  if (aLine !== bLine) return bLine - aLine;

  const aNums = a.map(drawNumberOf).sort((x, y) => x - y);
  const bNums = b.map(drawNumberOf).sort((x, y) => x - y);
  for (let i = 0; i < aNums.length; i += 1) {
    if (aNums[i] !== bNums[i]) return aNums[i] - bNums[i];
  }
  const aKey = [...a].sort().join('\0');
  const bKey = [...b].sort().join('\0');
  return aKey < bKey ? -1 : aKey > bKey ? 1 : 0;
}

/**
 * @param {Project} project
 * @param {string} sceneId
 * @param {ReadonlyArray<string>} layerNames
 * @param {ReadonlyMap<string, string>} layerIdByName
 * @returns {{ ok: true, project: Project } | { ok: false, errors: DensityError[] }}
 */
function applyDefaultWipes(project, sceneId, layerNames, layerIdByName) {
  let next = project;
  for (const name of layerNames) {
    const layerId = layerIdByName.get(name);
    if (layerId === undefined) {
      return {
        ok: false,
        errors: [{
          code: 'density.unknown-layer',
          message: `Scene has no layer named "${name}" for a density wipe.`,
        }],
      };
    }
    const applied = setObjectReveal(next, sceneId, layerId, { ...DEFAULT_DENSITY_WIPE });
    if (!applied.ok) {
      return {
        ok: false,
        errors: applied.errors.map((e) => ({ code: e.code, path: e.path, message: e.message })),
      };
    }
    next = applied.project;
  }
  return { ok: true, project: next };
}

/**
 * @param {number | undefined} ticks
 */
const secondsOf = (ticks) => (ticks ?? 0) / TICKS_PER_SECOND;

/**
 * When the paced fit refuses a scene as `duration.too-dense`, find the fewest
 * candidate layers to wipe so the scene fits. Call only after a too-dense
 * refusal; a scene that already fits returns `{ ok: true, proposal: null }`.
 *
 * @param {{
 *   project: Project,
 *   sceneId: string,
 *   planScene: PlanScene,
 *   windowTicks: number,
 * }} input
 * @returns {{
 *   ok: true,
 *   proposal: DensityWipeProposal | null,
 *   project?: Project,
 * } | {
 *   ok: false,
 *   errors: DensityError[],
 * }}
 */
export function proposeDensityWipes(input) {
  const { project, sceneId, planScene, windowTicks } = input;
  const entry = project.scenes.find((s) => s.scene.id === sceneId);
  if (!entry) {
    return {
      ok: false,
      errors: [{ code: 'scene.missing', message: `Scene ${planScene.id} is not in the project.` }],
    };
  }

  const planObjects = planScene.objects ?? {};
  const candidates = densityWipeCandidates(entry.scene, planObjects);
  if (candidates.length > DENSITY_WIPE_CANDIDATE_LIMIT) {
    return {
      ok: false,
      errors: [{
        code: 'density.too-many-candidates',
        path: `/scenes/${planScene.id}`,
        message: `Scene ${planScene.id} has ${candidates.length} density-wipe candidates; the search limit is ${DENSITY_WIPE_CANDIDATE_LIMIT}. Nothing was exported.`,
      }],
    };
  }

  const baseline = fitSceneDrawWindow(project, sceneId, windowTicks, { mode: 'paced' });
  if (baseline.ok) {
    return { ok: true, proposal: null };
  }
  const baselineError = baseline.errors[0];
  if (baselineError?.code !== 'duration.too-dense') {
    return {
      ok: false,
      errors: baseline.errors.map((e) => ({
        code: e.code,
        path: e.path,
        message: e.message,
        minimumTicks: e.minimumTicks,
        availableTicks: e.availableTicks,
      })),
    };
  }

  const needSecondsBefore = secondsOf(baselineError.minimumTicks);
  const availableSecondsBefore = secondsOf(baselineError.availableTicks);
  const characterNames = new Set(
    Object.entries(planObjects).filter(([, o]) => o.character === true).map(([name]) => name),
  );
  const layerIdByName = new Map(entry.scene.layers.map((l) => [l.name, l.id]));

  /** @type {string[] | null} */
  let best = null;
  for (let k = 1; k <= candidates.length; k += 1) {
    /** @type {string[][]} */
    const fitting = [];
    for (const subset of combinations(candidates, k)) {
      const wiped = applyDefaultWipes(project, sceneId, subset, layerIdByName);
      if (!wiped.ok) continue;
      const fitted = fitSceneDrawWindow(wiped.project, sceneId, windowTicks, { mode: 'paced' });
      if (fitted.ok) fitting.push(subset);
    }
    if (fitting.length > 0) {
      fitting.sort((a, b) => compareWipeSets(a, b, characterNames, project, sceneId));
      best = fitting[0];
      break;
    }
  }

  if (best === null) {
    return {
      ok: false,
      errors: [{
        code: 'density.still-too-dense',
        path: `/scenes/${planScene.id}`,
        message: `Scene ${planScene.id}: wiping every candidate does not fit. Nothing was exported.`,
        minimumTicks: baselineError.minimumTicks,
        availableTicks: baselineError.availableTicks,
      }],
    };
  }

  const applied = applyDefaultWipes(project, sceneId, best, layerIdByName);
  if (!applied.ok) return applied;
  const after = fitSceneDrawWindow(applied.project, sceneId, windowTicks, { mode: 'paced' });
  if (!after.ok) {
    return {
      ok: false,
      errors: [{
        code: 'density.still-too-dense',
        path: `/scenes/${planScene.id}`,
        message: `Scene ${planScene.id}: wiping every candidate does not fit. Nothing was exported.`,
      }],
    };
  }

  /** @type {ProposedDensityWipe[]} */
  const wipes = best.map((layer) => ({
    layer,
    setBy: /** @type {const} */ ('rule'),
    reveal: { mode: /** @type {const} */ ('wipe'), direction: /** @type {const} */ ('left-to-right') },
  }));

  return {
    ok: true,
    project: applied.project,
    proposal: {
      layers: [...best],
      needSecondsBefore,
      availableSecondsBefore,
      needSecondsAfter: secondsOf(after.minimumTicks),
      availableSecondsAfter: secondsOf(after.availableTicks),
      wipes,
    },
  };
}

/**
 * Apply a density-wipe proposal on an open session (the produce fit step).
 * @param {ProjectSession} session
 * @param {string} sceneId
 * @param {DensityWipeProposal} density
 * @returns {{ ok: true } | { ok: false, errors: DensityError[] }}
 */
export function applyDensityWipes(session, sceneId, density) {
  const entry = session.project?.scenes.find((e) => e.scene.id === sceneId);
  if (!entry) {
    return {
      ok: false,
      errors: [{ code: 'scene.missing', message: `Scene ${sceneId} is not in the project.` }],
    };
  }
  for (const wipe of density.wipes) {
    const layer = entry.scene.layers.find((l) => l.name === wipe.layer);
    if (!layer) {
      return {
        ok: false,
        errors: [{
          code: 'density.unknown-layer',
          message: `Scene has no layer named "${wipe.layer}" for a density wipe.`,
        }],
      };
    }
    const set = session.setObjectReveal(sceneId, layer.id, wipe.reveal);
    if (!set.ok) {
      return {
        ok: false,
        errors: set.errors.map((e) => ({ code: e.code, path: e.path, message: e.message })),
      };
    }
  }
  return { ok: true };
}
