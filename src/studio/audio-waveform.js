// @ts-check
// Peak envelopes are derived from the saved PCM audio and never written to a project.
import { readWavHeader } from '../scene/wav.js';

export const WAVEFORM_BINS = 4096;
/** @param {Buffer} bytes */
export function pcmWaveform(bytes) {
  const wav = readWavHeader(bytes);
  if (!wav.ok) return { ok: /** @type {const} */ (false), reason: wav.reason };
  const { durationSamples, durationTicks, channels, dataOffset } = wav.info;
  const count = Math.min(WAVEFORM_BINS, durationSamples);
  const peaks = new Array(count).fill(0);
  for (let frame = 0; frame < durationSamples; frame += 1) {
    const bin = Math.min(count - 1, Math.floor(frame * count / durationSamples));
    const offset = dataOffset + frame * channels * 2;
    for (let channel = 0; channel < channels; channel += 1) {
      peaks[bin] = Math.max(peaks[bin], Math.abs(bytes.readInt16LE(offset + channel * 2)));
    }
  }
  return { ok: /** @type {const} */ (true), durationTicks, peaks };
}

/** Bound the in-memory cache by content hash. */
export function createWaveformCache() {
  /** @type {Map<string, ReturnType<typeof pcmWaveform>>} */
  const cache = new Map();
  /** @param {string} sha256 @param {Buffer} bytes */
  function get(sha256, bytes) {
    const hit = cache.get(sha256);
    if (hit) { cache.delete(sha256); cache.set(sha256, hit); return hit; }
    const value = pcmWaveform(bytes);
    if (cache.size >= 16) cache.delete(/** @type {string} */ (cache.keys().next().value));
    cache.set(sha256, value);
    return value;
  }
  return { get };
}
