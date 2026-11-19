// @ts-check
// Whole-video checks (C069, `--whole-video`). They sit beside the scene results
// and change none of them: the video starts at frame 0, runs as long as the
// narration, and every scene is in the starts, the project and the stills, with
// its final frame at the existing SSIM gate.

import { TICKS_PER_FRAME } from '../scene/timeline.js';
import { GATES, WHOLE_VIDEO_DURATION_TOLERANCE_FRAMES } from './targets.js';

/**
 * @typedef {{
 *   id: 'starts-at-zero' | 'duration' | 'scenes-in-starts' | 'scenes-in-project' | 'stills' | 'final-frames',
 *   label: string,
 *   result: 'pass' | 'fail',
 *   message: string,
 *   scenes?: string[],
 *   detail?: Record<string, unknown>,
 * }} WholeVideoCheck
 */

/**
 * The same scene: equal ids, or one ends with the other ("scn_003" and "003"),
 * as the report already pairs project scenes with scene starts.
 * @param {string} a
 * @param {string} b
 */
export function sameSceneId(a, b) {
  return a === b || a.endsWith(b) || b.endsWith(a);
}

/** @param {string[]} ids */
const list = (ids) => ids.join(', ');

/**
 * @param {{
 *   videoFrames: number,
 *   scenes: ReadonlyArray<{ id: string, startFrame: number }>,
 *   projectSceneIds: ReadonlyArray<string>,
 *   narrationDurationTicks: number | null,
 *   missingStills: ReadonlyArray<string>,
 *   finalSsim: ReadonlyMap<string, number | null>,
 * }} args
 * @returns {{ result: 'pass' | 'fail', checks: WholeVideoCheck[] }}
 */
export function wholeVideoChecks(args) {
  /** @type {WholeVideoCheck[]} */
  const checks = [];
  const first = Math.min(...args.scenes.map((s) => s.startFrame));
  checks.push({
    id: 'starts-at-zero',
    label: 'The first scene starts at frame 0',
    result: first === 0 ? 'pass' : 'fail',
    message: first === 0 ? 'The first scene starts at frame 0.' : `The first scene starts at frame ${first}, not 0.`,
    detail: { firstSceneStartFrame: first },
  });

  if (args.narrationDurationTicks === null) {
    checks.push({
      id: 'duration',
      label: 'The video runs as long as the narration',
      result: 'fail',
      message: 'The project has no narration to compare the video with.',
      detail: { videoFrames: args.videoFrames, narrationFrames: null, toleranceFrames: WHOLE_VIDEO_DURATION_TOLERANCE_FRAMES },
    });
  } else {
    const narrationFrames = args.narrationDurationTicks / TICKS_PER_FRAME;
    const off = args.videoFrames - narrationFrames;
    const ok = Math.abs(off) <= WHOLE_VIDEO_DURATION_TOLERANCE_FRAMES;
    checks.push({
      id: 'duration',
      label: 'The video runs as long as the narration',
      result: ok ? 'pass' : 'fail',
      message: ok
        ? `The video's ${args.videoFrames} frames match the narration's ${narrationFrames} to within ${WHOLE_VIDEO_DURATION_TOLERANCE_FRAMES} frame.`
        : `The video has ${args.videoFrames} frames and the narration ${narrationFrames}: ${Math.abs(off)} frames ${off > 0 ? 'longer' : 'shorter'}, more than the ${WHOLE_VIDEO_DURATION_TOLERANCE_FRAMES} allowed.`,
      detail: { videoFrames: args.videoFrames, narrationFrames, toleranceFrames: WHOLE_VIDEO_DURATION_TOLERANCE_FRAMES },
    });
  }

  const notInStarts = args.projectSceneIds.filter((p) => !args.scenes.some((s) => sameSceneId(p, s.id)));
  checks.push({
    id: 'scenes-in-starts',
    label: 'Every project scene is in the scene starts',
    result: notInStarts.length === 0 ? 'pass' : 'fail',
    message: notInStarts.length === 0
      ? `All ${args.projectSceneIds.length} project scenes are in the scene starts.`
      : `Missing from the scene starts: ${list(notInStarts)}.`,
    scenes: notInStarts,
  });

  const notInProject = args.scenes.map((s) => s.id).filter((id) => !args.projectSceneIds.some((p) => sameSceneId(p, id)));
  checks.push({
    id: 'scenes-in-project',
    label: 'Every scene in the starts is in the project',
    result: notInProject.length === 0 ? 'pass' : 'fail',
    message: notInProject.length === 0
      ? `All ${args.scenes.length} scenes in the starts are in the project.`
      : `Missing from the project: ${list(notInProject)}.`,
    scenes: notInProject,
  });

  checks.push({
    id: 'stills',
    label: 'Every scene has its still',
    result: args.missingStills.length === 0 ? 'pass' : 'fail',
    message: args.missingStills.length === 0
      ? 'Every scene has its still.'
      : `No still for: ${list([...args.missingStills])}.`,
    scenes: [...args.missingStills],
  });

  const gate = /** @type {number} */ (GATES.finalSsim.min);
  const below = args.scenes
    .filter((s) => !args.missingStills.includes(s.id))
    .filter((s) => { const v = args.finalSsim.get(s.id); return v === null || v === undefined || v < gate; })
    .map((s) => s.id);
  checks.push({
    id: 'final-frames',
    label: `Every scene's final frame matches its still (SSIM ≥ ${gate})`,
    result: below.length === 0 ? 'pass' : 'fail',
    message: below.length === 0
      ? `Every scene with a still ends at SSIM ${gate} or more.`
      : `Final frame below SSIM ${gate}: ${below.map((id) => { const v = args.finalSsim.get(id); return `${id} (${typeof v === 'number' ? v.toFixed(3) : 'not measured'})`; }).join(', ')}.`,
    scenes: below,
  });

  return { result: checks.every((c) => c.result === 'pass') ? 'pass' : 'fail', checks };
}
