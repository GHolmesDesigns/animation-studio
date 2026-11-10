// @ts-check
// Audio mix plan for preview and later export (decision record 0009).
//
// This card ships a single project voiceover clip. Music, fades, ducking and
// multi-track mixing stay out of scope.

/**
 * @typedef {import('../project/project-schema.js').NarrationRef} NarrationRef
 * @typedef {{
 *   track: 'voice',
 *   file: string | null,
 *   startTicks: number,
 *   durationTicks: number,
 *   gain: number,
 *   sampleRate: number,
 *   channels: number,
 *   bitsPerSample: number,
 * }} MixClip
 * @typedef {{ clips: ReadonlyArray<MixClip> }} MixPlan
 */

/**
 * Build the mix plan for a project that may or may not have narration yet.
 * @param {{ narration: NarrationRef }} project
 * @returns {MixPlan}
 */
export function mixPlan(project) {
  const narration = project.narration;
  if (narration === null) {
    return Object.freeze({ clips: Object.freeze([]) });
  }
  return Object.freeze({
    clips: Object.freeze([
      Object.freeze({
        track: /** @type {const} */ ('voice'),
        file: narration.file,
        startTicks: 0,
        durationTicks: narration.durationTicks,
        gain: 1,
        sampleRate: narration.sampleRate,
        channels: narration.channels,
        bitsPerSample: narration.bitsPerSample,
      }),
    ]),
  });
}
