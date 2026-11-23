// @ts-check
// C089 / decision 0060: skip path tracing for layers the plan already reveals
// without the pen (wipe, fade, pop).

/**
 * @typedef {import('./plan.js').PlanReveal} PlanReveal
 * @typedef {import('./plan.js').PlanObject} PlanObject
 */

/** Reveal modes that do not use the pen (decision 0031). */
export const NON_PEN_REVEAL_MODES = Object.freeze(/** @type {const} */ (['wipe', 'fade', 'pop']));

/**
 * When the plan sets a wipe, fade or pop on this layer, path tracing is skipped.
 * Mode `draw` and a missing reveal still run proposePaths.
 * @param {Readonly<Record<string, PlanObject>> | undefined} planObjects
 * @param {string} layerName
 * @returns {PlanReveal | null}
 */
export function planNonPenReveal(planObjects, layerName) {
  const reveal = planObjects?.[layerName]?.reveal;
  if (!reveal) return null;
  if (reveal.mode === 'wipe' || reveal.mode === 'fade' || reveal.mode === 'pop') return reveal;
  return null;
}
