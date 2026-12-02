// @ts-check
// Import word timings onto the project's narration (decision record 0038).
//
// The timings file stores seconds. The project stores integer ticks at 600 per
// second, rounded to the nearest tick. A refusal leaves the open project as it
// was. Replacing the narration itself is importNarration's job; that path
// clears words because they describe the previous audio.

import { readFileSync } from 'node:fs';
import { TICKS_PER_SECOND } from '../scene/timeline.js';
import { withoutObjectAnchors } from './object-anchor.js';

/** Words-file ceiling. The project document has its own 4 MiB ceiling on save. */
export const WORDS_FILE_BYTES = 2 * 1024 * 1024;
const ERROR_LIMIT = 50;
const TEXT_MAX = 200;
const LABEL_MAX = 120;
const WORD_KEYS = new Set(['text', 'startSeconds', 'endSeconds']);
const SOURCE_KEYS = new Set(['engine', 'model', 'narrationSha256']);
const STORED_WORD_KEYS = new Set(['text', 'startTicks', 'endTicks']);

/**
 * @typedef {import('./project-schema.js').NarrationWord} NarrationWord
 * @typedef {import('./project-schema.js').NarrationWordsSource} NarrationWordsSource
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 * @typedef {import('./io.js').Project} Project
 */

/**
 * @param {number} seconds
 * @returns {number | null}
 */
export function secondsToTicks(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  const ticks = Math.round(seconds * TICKS_PER_SECOND);
  if (!Number.isSafeInteger(ticks)) return null;
  return ticks;
}

/**
 * Validate stored word timings against a narration clip.
 * Codes for a bad word include that word's index (`words.overlap.2`).
 * @param {unknown} words
 * @param {unknown} wordsSource
 * @param {number} durationTicks
 * @param {string} narrationSha256
 * @returns {ProjectError[]}
 */
export function narrationWordErrors(words, wordsSource, durationTicks, narrationSha256) {
  /** @type {ProjectError[]} */
  const errors = [];
  /** @param {string} code @param {string} path @param {string} message */
  const fail = (code, path, message) => {
    if (errors.length < ERROR_LIMIT) errors.push({ code, path, message });
  };

  if (words === null && wordsSource === null) return errors;
  if (words === null || wordsSource === null) {
    fail('words.invalid', '/narration/words', 'narration.words and narration.wordsSource must both be null or both be set.');
    return errors;
  }
  if (!isObject(wordsSource)) {
    fail('words.invalid', '/narration/wordsSource', 'narration.wordsSource must be an object.');
    return errors;
  }
  const sourceKeys = Object.keys(wordsSource);
  if (sourceKeys.some((key) => !SOURCE_KEYS.has(key))) {
    fail('words.invalid', '/narration/wordsSource', 'wordsSource stores only engine, model, and narrationSha256.');
  }
  if (typeof wordsSource.engine !== 'string' || wordsSource.engine.trim() === '' || wordsSource.engine.length > LABEL_MAX) {
    fail('words.invalid', '/narration/wordsSource/engine', `engine must be a non-empty string of at most ${LABEL_MAX} characters.`);
  }
  if (typeof wordsSource.model !== 'string' || wordsSource.model.trim() === '' || wordsSource.model.length > LABEL_MAX) {
    fail('words.invalid', '/narration/wordsSource/model', `model must be a non-empty string of at most ${LABEL_MAX} characters.`);
  }
  if (wordsSource.narrationSha256 !== narrationSha256) {
    fail('words.sha-mismatch', '/narration/wordsSource/narrationSha256', 'wordsSource.narrationSha256 does not match this narration.');
  }
  if (!Array.isArray(words)) {
    fail('words.invalid', '/narration/words', 'narration.words must be null or an ordered list.');
    return errors;
  }

  /** @type {number | null} */
  let previousStart = null;
  /** @type {number | null} */
  let previousEnd = null;
  words.forEach((word, index) => {
    const at = `/words/${index}`;
    if (!isObject(word)) {
      fail(`words.invalid.${index}`, at, `Word ${index} must be an object.`);
      return;
    }
    if (Object.keys(word).some((key) => !STORED_WORD_KEYS.has(key))) {
      fail(`words.invalid.${index}`, at, `Word ${index} stores only text, startTicks, and endTicks.`);
    }
    if (typeof word.text !== 'string' || word.text.trim() === '') {
      fail(`words.empty-text.${index}`, `${at}/text`, `Word ${index} has empty text.`);
    } else if (word.text.length > TEXT_MAX) {
      fail(`words.invalid.${index}`, `${at}/text`, `Word ${index} text is longer than ${TEXT_MAX} characters.`);
    }
    const startTicks = word.startTicks;
    const endTicks = word.endTicks;
    if (!Number.isInteger(startTicks) || !Number.isInteger(endTicks)) {
      fail(`words.invalid.${index}`, at, `Word ${index} startTicks and endTicks must be integers.`);
      return;
    }
    if (/** @type {number} */ (endTicks) <= /** @type {number} */ (startTicks)) {
      fail(`words.out-of-order.${index}`, at, `Word ${index} ends before it starts.`);
    }
    if (/** @type {number} */ (startTicks) < 0 || /** @type {number} */ (endTicks) > durationTicks) {
      fail(`words.out-of-range.${index}`, at, `Word ${index} is outside the narration duration.`);
    }
    if (previousStart !== null && /** @type {number} */ (startTicks) < previousStart) {
      fail(`words.out-of-order.${index}`, at, `Word ${index} is out of order.`);
    } else if (previousEnd !== null && /** @type {number} */ (startTicks) < previousEnd) {
      fail(`words.overlap.${index}`, at, `Word ${index} overlaps the previous word.`);
    }
    previousStart = /** @type {number} */ (startTicks);
    previousEnd = /** @type {number} */ (endTicks);
  });
  return errors;
}

/**
 * Load a word-timings file onto the project's narration.
 * Seconds become ticks, rounded to the nearest tick. Nothing else on the
 * project changes. A refusal returns the project untouched.
 * @param {Project} project
 * @param {string} sourcePath
 * @returns {{
 *   ok: true,
 *   project: Project,
 *   wordCount: number,
 *   first: NarrationWord | null,
 *   last: NarrationWord | null,
 *   clearedAnchors: import('./object-anchor.js').ClearedAnchor[],
 * } | { ok: false, errors: ProjectError[] }}
 */
export function importNarrationWords(project, sourcePath) {
  if (project.narration === null) {
    return {
      ok: false,
      errors: [{
        code: 'words.no-narration',
        path: '/narration',
        message: 'This project has no narration to attach words to.',
      }],
    };
  }

  /** @type {Buffer} */
  let bytes;
  try {
    bytes = readFileSync(sourcePath);
  } catch {
    return {
      ok: false,
      errors: [{
        code: 'words.unreadable',
        path: '',
        message: `Could not read word-timings file "${sourcePath}".`,
      }],
    };
  }
  if (bytes.byteLength > WORDS_FILE_BYTES) {
    return {
      ok: false,
      errors: [{
        code: 'limit.exceeded',
        path: '',
        message: `The word-timings file is larger than ${WORDS_FILE_BYTES} bytes.`,
      }],
    };
  }

  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(bytes.toString('utf8'));
  } catch (e) {
    return {
      ok: false,
      errors: [{
        code: 'words.invalid-json',
        path: '',
        message: `The word-timings file is not valid JSON: ${/** @type {Error} */ (e).message}`,
      }],
    };
  }

  const file = parseTimingsFile(parsed);
  if (!file.ok) return file;

  if (file.narrationSha256 !== project.narration.sha256) {
    return {
      ok: false,
      errors: [{
        code: 'words.sha-mismatch',
        path: '/narrationSha256',
        message: 'The word-timings file does not match this narration.',
      }],
    };
  }

  /** @type {NarrationWord[]} */
  const words = [];
  /** @type {ProjectError[]} */
  const convertErrors = [];
  file.words.forEach((word, index) => {
    const startTicks = secondsToTicks(word.startSeconds);
    const endTicks = secondsToTicks(word.endSeconds);
    if (startTicks === null || endTicks === null) {
      if (convertErrors.length < ERROR_LIMIT) {
        convertErrors.push({
          code: `words.invalid.${index}`,
          path: `/words/${index}`,
          message: `Word ${index} startSeconds and endSeconds must be finite numbers.`,
        });
      }
      return;
    }
    words.push({ text: word.text, startTicks, endTicks });
  });
  if (convertErrors.length > 0) return { ok: false, errors: convertErrors };

  /** @type {NarrationWordsSource} */
  const wordsSource = {
    engine: file.engine,
    model: file.model,
    narrationSha256: file.narrationSha256,
  };
  const errors = narrationWordErrors(
    words,
    wordsSource,
    project.narration.durationTicks,
    project.narration.sha256,
  );
  if (errors.length > 0) return { ok: false, errors };

  const narration = {
    file: project.narration.file,
    sha256: project.narration.sha256,
    sampleRate: project.narration.sampleRate,
    channels: project.narration.channels,
    bitsPerSample: project.narration.bitsPerSample,
    durationTicks: project.narration.durationTicks,
    durationSamples: project.narration.durationSamples,
    words,
    wordsSource,
  };
  const stripped = withoutObjectAnchors(project);
  const next = deepFreeze({
    ...stripped.project,
    narration,
  });
  return {
    ok: true,
    project: next,
    wordCount: words.length,
    first: words[0] ?? null,
    last: words.length > 0 ? words[words.length - 1] : null,
    clearedAnchors: stripped.clearedAnchors,
  };
}

/**
 * @param {unknown} parsed
 * @returns {{
 *   ok: true,
 *   narrationSha256: string,
 *   engine: string,
 *   model: string,
 *   words: ReadonlyArray<{ text: string, startSeconds: number, endSeconds: number }>,
 * } | { ok: false, errors: ProjectError[] }}
 */
function parseTimingsFile(parsed) {
  if (!isObject(parsed)) {
    return { ok: false, errors: [{ code: 'words.invalid', path: '', message: 'The word-timings file must be a JSON object.' }] };
  }
  const keys = Object.keys(parsed);
  for (const key of keys) {
    if (key !== 'narrationSha256' && key !== 'engine' && key !== 'model' && key !== 'words') {
      return {
        ok: false,
        errors: [{
          code: 'words.invalid',
          path: `/${key}`,
          message: 'The word-timings file stores narrationSha256, engine, model, and words only.',
        }],
      };
    }
  }
  if (typeof parsed.narrationSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(parsed.narrationSha256)) {
    return {
      ok: false,
      errors: [{
        code: 'words.invalid',
        path: '/narrationSha256',
        message: 'narrationSha256 must be a lowercase SHA-256 hex digest.',
      }],
    };
  }
  if (typeof parsed.engine !== 'string' || parsed.engine.trim() === '' || parsed.engine.length > LABEL_MAX) {
    return {
      ok: false,
      errors: [{
        code: 'words.invalid',
        path: '/engine',
        message: `engine must be a non-empty string of at most ${LABEL_MAX} characters.`,
      }],
    };
  }
  if (typeof parsed.model !== 'string' || parsed.model.trim() === '' || parsed.model.length > LABEL_MAX) {
    return {
      ok: false,
      errors: [{
        code: 'words.invalid',
        path: '/model',
        message: `model must be a non-empty string of at most ${LABEL_MAX} characters.`,
      }],
    };
  }
  if (!Array.isArray(parsed.words)) {
    return {
      ok: false,
      errors: [{ code: 'words.invalid', path: '/words', message: 'words must be a list.' }],
    };
  }

  /** @type {{ text: string, startSeconds: number, endSeconds: number }[]} */
  const words = [];
  /** @type {ProjectError[]} */
  const errors = [];
  parsed.words.forEach((word, index) => {
    const at = `/words/${index}`;
    if (!isObject(word)) {
      push(errors, { code: `words.invalid.${index}`, path: at, message: `Word ${index} must be an object.` });
      return;
    }
    if (Object.keys(word).some((key) => !WORD_KEYS.has(key))) {
      push(errors, {
        code: `words.invalid.${index}`,
        path: at,
        message: `Word ${index} stores only text, startSeconds, and endSeconds.`,
      });
    }
    if (typeof word.text !== 'string') {
      push(errors, { code: `words.invalid.${index}`, path: `${at}/text`, message: `Word ${index} text must be a string.` });
    }
    if (typeof word.startSeconds !== 'number' || typeof word.endSeconds !== 'number') {
      push(errors, {
        code: `words.invalid.${index}`,
        path: at,
        message: `Word ${index} startSeconds and endSeconds must be numbers.`,
      });
    }
    if (typeof word.text === 'string' && typeof word.startSeconds === 'number' && typeof word.endSeconds === 'number') {
      words.push({ text: word.text, startSeconds: word.startSeconds, endSeconds: word.endSeconds });
    }
  });
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    narrationSha256: parsed.narrationSha256,
    engine: parsed.engine,
    model: parsed.model,
    words,
  };
}

/**
 * @param {ProjectError[]} errors
 * @param {ProjectError} error
 */
function push(errors, error) {
  if (errors.length < ERROR_LIMIT) errors.push(error);
}

/** @param {unknown} v @returns {v is Record<string, unknown>} */
function isObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepFreeze(value) {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)
    || ArrayBuffer.isView(value)) {
    return value;
  }
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}
