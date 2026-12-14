// @ts-check
// Shared preview/export audio plan (decisions 0009 and 0103).

/**
 * @typedef {{ track: 'voice' | 'music', file: string | null, startTicks: number,
 *   durationTicks: number, gain: number, sampleRate: number, channels: number,
 *   bitsPerSample: number, loop?: boolean, fadeOutTicks?: number }} MixClip
 * @typedef {{ clips: ReadonlyArray<MixClip> }} MixPlan
 */

/** @param {{ narration: import('../project/project-schema.js').NarrationRef | null,
 * music?: import('../project/project-schema.js').MusicRef | null }} project */
export function mixPlan(project) {
  /** @type {MixClip[]} */
  const clips = [];
  const narration = project.narration;
  if (narration !== null) clips.push(Object.freeze({
    track: 'voice', file: narration.file, startTicks: 0,
    durationTicks: narration.durationTicks, gain: 1,
    sampleRate: narration.sampleRate, channels: narration.channels,
    bitsPerSample: narration.bitsPerSample,
  }));
  const music = project.music ?? null;
  if (music !== null) clips.push(Object.freeze({
    track: 'music', file: music.file, startTicks: 0,
    durationTicks: music.durationTicks, gain: 10 ** (music.gainDb / 20),
    sampleRate: music.sampleRate, channels: music.channels,
    bitsPerSample: music.bitsPerSample, loop: true, fadeOutTicks: 900,
  }));
  return Object.freeze({ clips: Object.freeze(clips) });
}
