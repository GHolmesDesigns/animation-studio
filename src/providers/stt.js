// @ts-check
// Local speech-to-text (decision 0039).
//
// STT.transcribe reads a narration WAV through FFmpeg's whisper filter and
// returns word timings. The model file stays outside the repository
// (WHISPER_MODEL). Tests pass a recorded transcript and never start FFmpeg.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  accessSync, constants, existsSync, mkdtempSync, readFileSync,
  renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { resolveBinary } from '../project/export-ffmpeg.js';
import { loadProject } from '../project/io.js';
import { secondsToTicks } from '../project/narration-words.js';
import { readWavHeader } from '../scene/wav.js';

/** Engine name stored on the timings file. Neutral: no path, no handle. */
export const SPEECH_ENGINE = 'whisper.cpp';
const LABEL_MAX = 120;
const TEXT_MAX = 200;
const FILTER_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * @typedef {{
 *   provider: string,
 *   model: string,
 *   units: number,
 *   unitCost: number,
 *   total: number,
 * }} SpeechCost
 * @typedef {{ text: string, startSeconds: number, endSeconds: number }} TimedWord
 * @typedef {{ code: string, path: string, message: string }} SpeechError
 * @typedef {{
 *   audioPath: string,
 *   modelPath: string,
 *   destination: string,
 *   graph: string,
 *   audioSeconds: number,
 * }} FilterRequest
 * @typedef {(
 *   request: FilterRequest,
 * ) => { ok: true, output: string } | { ok: false, errors: SpeechError[] }} RunFilter
 */

/**
 * Cost of one local transcription. The model runs on this machine, so the
 * unit cost is 0. `units` is the WAV's audio length in seconds.
 * @param {string} model
 * @param {number} audioSeconds
 * @returns {SpeechCost}
 */
export function speechCostRecord(model, audioSeconds) {
  return {
    provider: SPEECH_ENGINE,
    model,
    units: audioSeconds,
    unitCost: 0,
    total: 0,
  };
}

/**
 * Name a missing FFmpeg whisper filter. Any other filter failure stays
 * `transcription.failed`.
 * @param {string} detail
 * @returns {SpeechError | null}
 */
export function missingWhisperFilter(detail) {
  if (typeof detail !== 'string') return null;
  if (/no such filter:\s*['"]?whisper\b/i.test(detail)) {
    return {
      code: 'whisper.missing',
      path: '/ffmpeg',
      message: 'FFmpeg has no whisper filter, so the narration cannot be transcribed on this machine.',
    };
  }
  return null;
}

/**
 * FFmpeg filter graph for one word-level pass. `queue` is longer than the
 * file so the filter transcribes every sample in a single run.
 * @param {{ modelPath: string, destination: string, audioSeconds: number }} input
 * @returns {string}
 */
export function whisperFilterGraph(input) {
  const queue = Math.max(1, Math.ceil(input.audioSeconds + 5));
  const options = [
    `model=${escapeFilterValue(input.modelPath)}`,
    'language=en',
    'use_gpu=0',
    `destination=${escapeFilterValue(input.destination)}`,
    'format=json',
    'max_len=1',
    `queue=${queue}`,
  ].join(':');
  return `whisper=${options}`;
}

/**
 * Turn recorded `format=json` filter output into word timings.
 * One JSON object per line: `{ "start", "end", "text" }` with milliseconds.
 * Zero-length words are spread over the next word with a length (decision 0088).
 * @param {string} output
 * @returns {{ ok: true, words: TimedWord[] } | { ok: false, errors: SpeechError[] }}
 */
export function parseWhisperFilterOutput(output) {
  if (typeof output !== 'string' || output.trim() === '') {
    return failure('transcription.malformed', '', 'Whisper returned no word segments.');
  }
  /** @type {Array<{ text: string, start: number, end: number, index: number }>} */
  const segments = [];
  /** @type {number | null} */
  let previousEndMs = null;
  const lines = output.split(/\r?\n/);
  let index = 0;
  for (const line of lines) {
    if (line.trim() === '') continue;
    /** @type {unknown} */
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch (e) {
      return failure(
        'transcription.malformed',
        `/words/${index}`,
        `Word ${index} is not a JSON object: ${/** @type {Error} */ (e).message}`,
      );
    }
    if (!isObject(parsed)) {
      return failure('transcription.malformed', `/words/${index}`, `Word ${index} is not a JSON object.`);
    }
    const keys = Object.keys(parsed);
    if (keys.some((key) => key !== 'start' && key !== 'end' && key !== 'text')) {
      return failure(
        'transcription.malformed',
        `/words/${index}`,
        `Word ${index} must have only start, end, and text.`,
      );
    }
    if (typeof parsed.text !== 'string' || parsed.text.trim() === '') {
      return failure('transcription.malformed', `/words/${index}/text`, `Word ${index} has empty text.`);
    }
    if (parsed.text.trim().length > TEXT_MAX) {
      return failure(
        'transcription.malformed',
        `/words/${index}/text`,
        `Word ${index} text is longer than ${TEXT_MAX} characters.`,
      );
    }
    if (!isFiniteNumber(parsed.start) || !isFiniteNumber(parsed.end)) {
      return failure(
        'transcription.malformed',
        `/words/${index}`,
        `Word ${index} start and end must be millisecond numbers.`,
      );
    }
    if (parsed.start < 0 || parsed.end < parsed.start) {
      return failure(
        'transcription.malformed',
        `/words/${index}`,
        `Word ${index} ends before it starts.`,
      );
    }
    if (previousEndMs !== null && parsed.start < previousEndMs) {
      return failure(
        'transcription.malformed',
        `/words/${index}`,
        `Word ${index} overlaps the previous word.`,
      );
    }
    segments.push({ text: parsed.text.trim(), start: parsed.start, end: parsed.end, index });
    previousEndMs = parsed.end;
    index += 1;
  }
  if (segments.length === 0) {
    return failure('transcription.malformed', '', 'Whisper returned no word segments.');
  }
  /** @type {TimedWord[]} */
  const words = [];
  let i = 0;
  while (i < segments.length) {
    const first = segments[i];
    if (first.end > first.start) {
      words.push({ text: first.text, startSeconds: first.start / 1000, endSeconds: first.end / 1000 });
      i += 1;
      continue;
    }
    // Decision 0088: a run of zero-length words shares the span of the next
    // word that has a length, split evenly and in order.
    let j = i;
    while (j < segments.length && segments[j].end === segments[j].start) j += 1;
    if (j === segments.length) {
      return failure(
        'transcription.malformed',
        `/words/${first.index}`,
        `Word ${first.index} has no length and no later word to share a span with.`,
      );
    }
    const group = segments.slice(i, j + 1);
    const spanMs = segments[j].end - first.start;
    const partMs = spanMs / group.length;
    // One tick is 1/600 s; each word in the group needs at least one.
    if (partMs * 0.6 < 1) {
      return failure(
        'transcription.malformed',
        `/words/${first.index}`,
        `Word ${first.index} and the ${group.length - 1} after it share a span too short for one tick each.`,
      );
    }
    group.forEach((member, k) => {
      const startMs = k === 0 ? first.start : first.start + partMs * k;
      const endMs = k === group.length - 1 ? segments[j].end : first.start + partMs * (k + 1);
      words.push({ text: member.text, startSeconds: startMs / 1000, endSeconds: endMs / 1000 });
    });
    i = j + 1;
  }
  return { ok: true, words };
}

/**
 * Build the timings document C051 imports. Seconds stay seconds; import
 * converts them to ticks.
 * @param {{ narrationSha256: string, model: string, words: ReadonlyArray<TimedWord> }} input
 * @returns {string}
 */
export function formatWordsFile(input) {
  return `${JSON.stringify({
    narrationSha256: input.narrationSha256,
    engine: SPEECH_ENGINE,
    model: input.model,
    words: input.words.map((word) => ({
      text: word.text,
      startSeconds: word.startSeconds,
      endSeconds: word.endSeconds,
    })),
  }, null, 2)}\n`;
}

/**
 * STT.transcribe({ audio }) → words, plus the cost record for the call.
 * `audio` is a filesystem path. A refusal happens before FFmpeg when the
 * model or the WAV is unusable.
 * @param {{
 *   audio: string,
 *   env?: Record<string, string | undefined>,
 *   modelPath?: string,
 *   runFilter?: RunFilter,
 * }} request
 * @returns {{
 *   ok: true,
 *   words: TimedWord[],
 *   engine: string,
 *   model: string,
 *   narrationSha256: string,
 *   durationTicks: number,
 *   cost: SpeechCost,
 * } | { ok: false, errors: SpeechError[], cost?: SpeechCost }}
 */
export function transcribe(request) {
  const env = request.env ?? process.env;
  const modelPath = (request.modelPath ?? env.WHISPER_MODEL ?? '').trim();
  if (modelPath === '') {
    return failure(
      'model.missing',
      '/WHISPER_MODEL',
      'WHISPER_MODEL is not set. Set it to the whisper.cpp model file, outside the repository.',
    );
  }
  const modelError = readableModel(modelPath);
  if (modelError) return modelError;
  const model = basename(modelPath);
  if (model === '' || model.length > LABEL_MAX) {
    return failure(
      'model.invalid',
      '/WHISPER_MODEL',
      `The model file name must be 1 to ${LABEL_MAX} characters.`,
    );
  }

  /** @type {Buffer} */
  let bytes;
  try {
    bytes = readFileSync(request.audio);
  } catch {
    return failure(
      'narration.unreadable',
      '/narration',
      `Could not read narration file "${request.audio}".`,
    );
  }
  const header = readWavHeader(bytes);
  if (!header.ok) {
    return failure('narration.unsupported', '/narration', `Unsupported WAV: ${header.reason}.`);
  }
  const audioSeconds = header.info.durationSamples / header.info.sampleRate;
  const narrationSha256 = createHash('sha256').update(bytes).digest('hex');

  const dir = mkdtempSync(join(tmpdir(), 'stt-'));
  try {
    const destination = join(dir, 'segments.jsonl');
    const graph = whisperFilterGraph({
      modelPath,
      destination,
      audioSeconds,
    });
    const run = request.runFilter ?? runWhisperFilter;
    const filtered = run({
      audioPath: request.audio,
      modelPath,
      destination,
      graph,
      audioSeconds,
    });
    const cost = speechCostRecord(model, audioSeconds);
    if (!filtered.ok) return { ok: false, errors: filtered.errors, cost };
    const parsed = parseWhisperFilterOutput(filtered.output);
    if (!parsed.ok) return { ok: false, errors: parsed.errors, cost };
    const fit = wordsFitNarration(parsed.words, header.info.durationTicks);
    if (!fit.ok) return { ok: false, errors: fit.errors, cost };
    return {
      ok: true,
      words: parsed.words,
      engine: SPEECH_ENGINE,
      model,
      narrationSha256,
      durationTicks: header.info.durationTicks,
      cost,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const STT = { transcribe };

/**
 * Transcribe one WAV and write a timings file. A refusal leaves `outPath` untouched.
 * Pass `narrationSha256` and `durationTicks` to require the WAV match a saved project.
 * @param {{
 *   audio: string,
 *   outPath: string,
 *   env?: Record<string, string | undefined>,
 *   runFilter?: RunFilter,
 *   narrationSha256?: string,
 *   durationTicks?: number,
 * }} input
 * @returns {{
 *   ok: true,
 *   wordCount: number,
 *   cost: SpeechCost,
 *   outPath: string,
 * } | { ok: false, errors: SpeechError[] }}
 */
export function transcribeToFile(input) {
  const parent = dirname(input.outPath);
  if (parent === '' || !existsSync(parent) || !statSync(parent).isDirectory()) {
    return failure(
      'words.unwritable',
      input.outPath,
      `Cannot write word timings to "${input.outPath}".`,
    );
  }
  const transcribed = transcribe({
    audio: input.audio,
    env: input.env,
    runFilter: input.runFilter,
  });
  if (!transcribed.ok) return { ok: false, errors: transcribed.errors };
  if (input.narrationSha256 !== undefined && transcribed.narrationSha256 !== input.narrationSha256) {
    return failure(
      'narration.changed',
      '/narration/sha256',
      'Narration file no longer matches the saved project (hash mismatch).',
    );
  }
  if (input.durationTicks !== undefined && transcribed.durationTicks !== input.durationTicks) {
    return failure(
      'narration.changed',
      '/narration/durationTicks',
      'Narration duration no longer matches the saved project.',
    );
  }
  const body = formatWordsFile({
    narrationSha256: transcribed.narrationSha256,
    model: transcribed.model,
    words: transcribed.words,
  });
  const written = writeAtomically(input.outPath, body);
  if (!written.ok) return written;
  return {
    ok: true,
    wordCount: transcribed.words.length,
    cost: transcribed.cost,
    outPath: input.outPath,
  };
}

/**
 * Transcribe the project's narration and write a timings file.
 * A refusal leaves `outPath` untouched.
 * @param {{
 *   projectDir: string,
 *   outPath: string,
 *   env?: Record<string, string | undefined>,
 *   runFilter?: RunFilter,
 * }} input
 * @returns {{
 *   ok: true,
 *   wordCount: number,
 *   cost: SpeechCost,
 *   outPath: string,
 * } | { ok: false, errors: SpeechError[] }}
 */
export function transcribeProjectFolder(input) {
  const loaded = loadProject(input.projectDir);
  if (!loaded.ok) return { ok: false, errors: loaded.errors };
  if (loaded.project.narration === null) {
    return failure('narration.missing', '/narration', 'This project has no narration to transcribe.');
  }
  const audioPath = join(loaded.project.directory, ...loaded.project.narration.file.split('/'));
  return transcribeToFile({
    audio: audioPath,
    outPath: input.outPath,
    env: input.env,
    runFilter: input.runFilter,
    narrationSha256: loaded.project.narration.sha256,
    durationTicks: loaded.project.narration.durationTicks,
  });
}

/**
 * @param {FilterRequest} request
 * @returns {{ ok: true, output: string } | { ok: false, errors: SpeechError[] }}
 */
function runWhisperFilter(request) {
  const ffmpeg = resolveBinary('ffmpeg');
  if (!ffmpeg) {
    return failure('ffmpeg.missing', '/ffmpeg', 'ffmpeg is not on PATH, so the narration cannot be transcribed.');
  }
  /** @type {ReturnType<typeof spawnSync>} */
  let child;
  try {
    child = spawnSync(ffmpeg, [
      '-hide_banner',
      '-loglevel', 'error',
      '-y',
      '-i', request.audioPath,
      '-af', request.graph,
      '-f', 'null',
      '-',
    ], {
      encoding: 'utf8',
      timeout: FILTER_TIMEOUT_MS,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
  } catch (e) {
    return failure(
      'transcription.failed',
      '/ffmpeg',
      `Whisper failed: ${/** @type {Error} */ (e).message}`,
    );
  }
  if (child.error) {
    const code = /** @type {NodeJS.ErrnoException} */ (child.error).code;
    if (code === 'ENOENT') {
      return failure('ffmpeg.missing', '/ffmpeg', 'ffmpeg is not on PATH, so the narration cannot be transcribed.');
    }
    return failure('transcription.failed', '/ffmpeg', `Whisper failed: ${child.error.message}`);
  }
  if (child.status !== 0) {
    const detail = `${child.stderr ?? ''}`.trim().slice(-400) || `exit ${child.status}`;
    const missing = missingWhisperFilter(detail);
    if (missing) return { ok: false, errors: [missing] };
    return failure('transcription.failed', '/ffmpeg', `Whisper failed: ${detail}`);
  }
  if (!existsSync(request.destination)) {
    return failure('transcription.malformed', '', 'Whisper returned no word segments.');
  }
  try {
    return { ok: true, output: readFileSync(request.destination, 'utf8') };
  } catch {
    return failure('transcription.failed', request.destination, 'Whisper finished without a readable transcript.');
  }
}

/**
 * @param {string} modelPath
 * @returns {{ ok: false, errors: SpeechError[] } | null}
 */
function readableModel(modelPath) {
  try {
    if (!statSync(modelPath).isFile()) {
      return failure(
        'model.unreadable',
        '/WHISPER_MODEL',
        `WHISPER_MODEL "${modelPath}" is not a readable model file.`,
      );
    }
    accessSync(modelPath, constants.R_OK);
  } catch {
    return failure(
      'model.unreadable',
      '/WHISPER_MODEL',
      `WHISPER_MODEL "${modelPath}" is not a readable model file.`,
    );
  }
  return null;
}

/**
 * Words must import through C051: ordered, not overlapping, inside the narration.
 * @param {ReadonlyArray<TimedWord>} words
 * @param {number} durationTicks
 * @returns {{ ok: true } | { ok: false, errors: SpeechError[] }}
 */
function wordsFitNarration(words, durationTicks) {
  /** @type {number | null} */
  let previousEnd = null;
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    const startTicks = secondsToTicks(word.startSeconds);
    const endTicks = secondsToTicks(word.endSeconds);
    if (startTicks === null || endTicks === null || endTicks <= startTicks) {
      return failure(
        'transcription.malformed',
        `/words/${index}`,
        `Word ${index} has a time this project cannot store.`,
      );
    }
    if (startTicks < 0 || endTicks > durationTicks) {
      return failure(
        'words.out-of-range',
        `/words/${index}`,
        `Word ${index} is outside the narration duration.`,
      );
    }
    if (previousEnd !== null && startTicks < previousEnd) {
      return failure(
        'words.overlap',
        `/words/${index}`,
        `Word ${index} overlaps the previous word.`,
      );
    }
    previousEnd = endTicks;
  }
  return { ok: true };
}

/**
 * @param {string} outPath
 * @param {string} body
 * @returns {{ ok: true } | { ok: false, errors: SpeechError[] }}
 */
function writeAtomically(outPath, body) {
  const tempPath = join(dirname(outPath), `.${basename(outPath)}.${process.pid}.tmp`);
  try {
    writeFileSync(tempPath, body);
    try {
      renameSync(tempPath, outPath);
    } catch {
      if (existsSync(outPath)) rmSync(outPath);
      renameSync(tempPath, outPath);
    }
  } catch (e) {
    rmSync(tempPath, { force: true });
    return failure(
      'words.unwritable',
      outPath,
      `Cannot write word timings to "${outPath}": ${/** @type {Error} */ (e).message}`,
    );
  }
  return { ok: true };
}

/**
 * Escape a filter option value. FFmpeg parses the graph, then parses each
 * option, so a special character needs two backslashes (`C:` → `C\\:`).
 * @param {string} value
 */
function escapeFilterValue(value) {
  return value.replace(/\\/g, '/').replace(/[\\':,;[\]= ]/g, (ch) => `\\\\${ch}`);
}

/**
 * @param {string} code
 * @param {string} path
 * @param {string} message
 * @returns {{ ok: false, errors: SpeechError[] }}
 */
function failure(code, path, message) {
  return { ok: false, errors: [{ code, path, message }] };
}

/** @param {unknown} value @returns {value is number} */
function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
