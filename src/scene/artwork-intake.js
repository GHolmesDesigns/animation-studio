// @ts-check
// Intake check for owner-supplied split artwork (decision 0032 / C038).
//
// A layered PSD split into character and prop layers is accepted only if
//   1. every layer is found, placed and unambiguous (decision 0004),
//   2. every layer carries a draw-order number in its name, and
//   3. the layers stack back to each approved still at SSIM >= 0.99.
// Read-only and writes nothing. Every failure is collected and names the scene
// and, where it applies, the layer.

import { resolveSceneComponents } from './scene-components.js';
import { splitByDrawNumber } from './draw-order.js';
import { bitmapToRgbOverWhite, compositeOverWhite, differingPixelShare, meanSsim } from './ssim.js';

/** Lowest grayscale SSIM between the recomposited layers and the approved still. */
export const INTAKE_SSIM_MIN = 0.99;

/**
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {{
 *   scene: string,
 *   layerCount: number,
 *   ssim: number,
 *   differingShare: number,
 *   drawOrder: string[],
 *   unnumbered: string[],
 *   passed: boolean,
 * }} IntakeSceneReport
 * @typedef {{ ok: boolean, scenes: IntakeSceneReport[], errors: HandoffError[] }} IntakeResult
 */

/**
 * @param {{ psdPath: string, cellsDir: string, componentsDir?: string, scenes: ReadonlyArray<string | number> }} options
 * @returns {IntakeResult}
 */
export function checkArtworkIntake({ psdPath, cellsDir, componentsDir, scenes }) {
  /** @type {HandoffError[]} */
  const errors = [];
  /** @type {IntakeSceneReport[]} */
  const reports = [];
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return { ok: false, scenes: [], errors: [{ code: 'intake.no-scenes', path: '', message: 'Name at least one scene to check.' }] };
  }

  for (const scene of scenes) {
    const sceneNo = String(scene).padStart(3, '0');
    const at = `/scenes/${sceneNo}`;
    const resolved = resolveSceneComponents({ psdPath, cellsDir, componentsDir, scene: sceneNo });
    if (!resolved.ok) {
      for (const e of resolved.errors) errors.push({ code: e.code, path: `${at}${e.path}`, message: `Scene ${sceneNo}: ${e.message}` });
      continue;
    }

    const { numbered, unnumbered } = splitByDrawNumber(resolved.layers);
    for (const layer of unnumbered) {
      errors.push({
        code: 'intake.unnumbered-layer',
        path: `${at}/layers/${layer.id}`,
        message: `Scene ${sceneNo}: layer "${layer.name}" carries no draw-order number; start its name with one, for example "01-${layer.name}".`,
      });
    }

    const { width, height } = resolved.canvas;
    const stacked = compositeOverWhite(resolved.canvas, resolved.layers);
    const approved = bitmapToRgbOverWhite(resolved.still);
    const ssim = meanSsim(stacked, approved, width, height);
    const differingShare = differingPixelShare(stacked, approved);
    const passed = ssim >= INTAKE_SSIM_MIN;
    if (!passed) {
      errors.push({
        code: 'intake.ssim-too-low',
        path: `${at}/reference`,
        message: `Scene ${sceneNo}: the layers do not stack back to the approved still. SSIM ${ssim.toFixed(5)} is below ${INTAKE_SSIM_MIN} (${(differingShare * 100).toFixed(3)}% of pixels differ by more than 24).`,
      });
    }
    reports.push({
      scene: sceneNo,
      layerCount: resolved.layers.length,
      ssim,
      differingShare,
      drawOrder: numbered.map((l) => l.name),
      unnumbered: unnumbered.map((l) => l.name),
      passed,
    });
  }
  return { ok: errors.length === 0, scenes: reports, errors };
}
