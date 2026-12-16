// @ts-check
// Import and attach one project narration WAV (decision record 0009).
//
// Moving cues never rewrites the source samples. Unsupported audio is refused
// without replacing the open project. Narration that runs past the video is
// reported separately (see narrationOverrun in cues.js).

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { readWavHeader } from '../scene/wav.js';
import { NARRATION_DIR, PROJECT_LIMITS } from './project-schema.js';
import { narrationOverrun } from './cues.js';
import { withoutObjectAnchors } from './object-anchor.js';

/**
 * @typedef {import('./project-schema.js').NarrationRef} NarrationRef
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 * @typedef {import('./io.js').Project} Project
 */

/**
 * Import a PCM WAV as the project's single narration track.
 * Copies bytes into memory; saveProject writes them under narration/.
 * @param {Project} project
 * @param {string} sourcePath
 * @returns {{
 *   ok: true,
 *   project: Project,
 *   overrun: ReturnType<typeof narrationOverrun>,
 *   clearedWords: boolean,
 *   clearedAnchors: import('./object-anchor.js').ClearedAnchor[],
 * } | { ok: false, errors: ProjectError[] }}
 */
export function importNarration(project, sourcePath) {
  /** @type {Buffer} */
  let bytes;
  try {
    bytes = readFileSync(sourcePath);
  } catch {
    return {
      ok: false,
      errors: [{
        code: 'narration.unreadable',
        path: '/narration',
        message: `Could not read narration file "${sourcePath}".`,
      }],
    };
  }
  if (bytes.byteLength > PROJECT_LIMITS.narrationBytes) {
    return {
      ok: false,
      errors: [{
        code: 'limit.exceeded',
        path: '/narration',
        message: `Narration is larger than ${PROJECT_LIMITS.narrationBytes} bytes.`,
      }],
    };
  }

  const header = readWavHeader(bytes);
  if (!header.ok) {
    return {
      ok: false,
      errors: [{
        code: 'narration.unsupported',
        path: '/narration',
        message: `Unsupported audio: ${header.reason}.`,
      }],
    };
  }

  const base = sanitizeWavName(basename(sourcePath));
  const previous = project.narration;
  const clearedWords = previous !== null && (previous.words !== null || previous.wordsSource !== null);
  /** @type {NarrationRef} */
  const narration = {
    file: `${NARRATION_DIR}/${base}`,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    sampleRate: header.info.sampleRate,
    channels: header.info.channels,
    bitsPerSample: header.info.bitsPerSample,
    durationTicks: header.info.durationTicks,
    durationSamples: header.info.durationSamples,
    words: null,
    wordsSource: null,
  };

  const stripped = withoutObjectAnchors(project);
  const next = deepFreeze({
    ...stripped.project,
    narration,
    narrationBytes: bytes,
  });
  return {
    ok: true,
    project: next,
    overrun: narrationOverrun(next),
    clearedWords,
    clearedAnchors: stripped.clearedAnchors,
  };
}

/** Remove narration only when no layer depends on its word timings.
 * @param {Project} project */
export function removeNarration(project) {
  if (project.narration === null) return { ok: false, errors: [{
    code: 'narration.missing', path: '/narration', message: 'This project has no narration.',
  }] };
  const anchored = project.scenes.flatMap((entry) => entry.objectCues.filter((cue) => cue.anchor));
  if (anchored.length) return { ok: false, errors: [{
    code: 'narration.anchored', path: '/narration',
    message: 'Remove the layer word links before removing narration.',
  }] };
  return { ok: true, project: deepFreeze({ ...project, narration: null, narrationBytes: null }) };
}

/**
 * @param {string} name
 */
function sanitizeWavName(name) {
  const cleaned = name.replace(/[^A-Za-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '');
  const withExt = cleaned.toLowerCase().endsWith('.wav') ? cleaned : `${cleaned || 'narration'}.wav`;
  if (!/^[A-Za-z]/.test(withExt)) return `n-${withExt}`;
  return withExt.slice(0, 120);
}

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepFreeze(value) {
  // Node Buffers (and other ArrayBuffer views) cannot be frozen.
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)
    || ArrayBuffer.isView(value)) {
    return value;
  }
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

export { narrationOverrun };
