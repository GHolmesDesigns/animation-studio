// Single project soundtrack import and level edits (decision 0103).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { readWavHeader } from '../scene/wav.js';
import {
  DEFAULT_MUSIC_GAIN_DB, MUSIC_DIR, MUSIC_GAIN_MAX_DB, MUSIC_GAIN_MIN_DB, PROJECT_LIMITS,
} from './project-schema.js';

/** @typedef {import('./io.js').Project} Project */

/** @param {Project} project @param {string} sourcePath */
export function importMusic(project, sourcePath) {
  let bytes;
  try { bytes = readFileSync(sourcePath); } catch {
    return { ok: false, errors: [{ code: 'music.unreadable', path: '/music', message: 'Could not read the music file.' }] };
  }
  if (bytes.byteLength > PROJECT_LIMITS.musicBytes) {
    return { ok: false, errors: [{ code: 'limit.exceeded', path: '/music', message: `Music is larger than ${PROJECT_LIMITS.musicBytes} bytes.` }] };
  }
  const wav = readWavHeader(bytes);
  if (!wav.ok) return { ok: false, errors: [{ code: 'music.unsupported', path: '/music', message: `Unsupported music: ${wav.reason}.` }] };
  const fileName = basename(sourcePath).replace(/[^A-Za-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'music.wav';
  const file = `${MUSIC_DIR}/${fileName.toLowerCase().endsWith('.wav') ? fileName : `${fileName}.wav`}`;
  const info = wav.info;
  return {
    ok: true,
    project: deepFreeze({
      ...project,
      music: {
        file,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        durationTicks: info.durationTicks,
        durationSamples: info.durationSamples,
        sampleRate: info.sampleRate,
        channels: info.channels,
        bitsPerSample: info.bitsPerSample,
        gainDb: project.music?.gainDb ?? DEFAULT_MUSIC_GAIN_DB,
      },
      musicBytes: bytes,
    }),
  };
}

/** @param {Project} project @param {number} gainDb */
export function setMusicGain(project, gainDb) {
  if (!Number.isFinite(gainDb) || gainDb < MUSIC_GAIN_MIN_DB || gainDb > MUSIC_GAIN_MAX_DB) {
    return { ok: false, errors: [{ code: 'music.gain-invalid', path: '/music/gainDb', message: `Music level must be from ${MUSIC_GAIN_MIN_DB} to ${MUSIC_GAIN_MAX_DB} dB.` }] };
  }
  if (project.music === null) return { ok: false, errors: [{ code: 'music.missing', path: '/music', message: 'Add a music track before changing its level.' }] };
  return { ok: true, project: deepFreeze({ ...project, music: { ...project.music, gainDb } }) };
}

/** @param {Project} project */
export function removeMusic(project) {
  if (project.music === null) return { ok: false, errors: [{ code: 'music.missing', path: '/music', message: 'This project has no music track.' }] };
  return { ok: true, project: deepFreeze({ ...project, music: null, musicBytes: null }) };
}

/** @template T @param {T} value */
function deepFreeze(value) {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value) || ArrayBuffer.isView(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}
