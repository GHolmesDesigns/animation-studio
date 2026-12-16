// @ts-check
// Attach a narration WAV on the studio API and transcribe its words on this
// machine (decision 0077).
//
// POST /api/projects/:id/narration streams a raw WAV to a temporary file, then
// ProjectSession.importNarration. The upload cap is NARRATION_UPLOAD_BYTES
// (64 MiB), the same ceiling PROJECT_LIMITS.narrationBytes already enforces.
// A larger body is refused before the project folder is touched.
//
// Transcription then runs through transcribeToFile (whisper.cpp through
// FFmpeg, no cloud call) and importNarrationWords. Progress is NDJSON. A
// missing ggml model or a missing FFmpeg whisper filter is a named refusal:
// the narration stays saved, words stay empty, and the response names why.
//
// POST /api/projects/:id/narration/words attaches a words JSON file through
// ProjectSession.importNarrationWords, the same rules as
// scripts/import-narration-words.mjs, and does not transcribe.
//
// Replacing the narration is refused while any object holds a word anchor
// (narration.anchored, listing those objects). It is allowed when nothing is
// anchored. Every refusal leaves the project folder byte-identical.

import { createWriteStream, readFileSync, statSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WORDS_FILE_BYTES } from '../project/narration-words.js';
import { PROJECT_LIMITS } from '../project/project-schema.js';
import { ProjectSession } from '../project/session.js';
import { transcribeToFile } from '../providers/stt.js';
import { runBinary, resolveBinary } from '../project/export-ffmpeg.js';
import { readWavHeader } from '../scene/wav.js';
import { resolveProjectPath, studioError } from './paths.js';
import { snapshotStudioTree } from './history.js';
import { applyStudioProjectEdit, clearStudioProjectCache, saveStudioSession, studioProjectSummary } from './projects.js';

/** HTTP WAV upload cap. 64 MiB, same ceiling as importNarration. */
export const NARRATION_UPLOAD_BYTES = PROJECT_LIMITS.narrationBytes;
const MP3_PROBE_TIMEOUT_MS = 10_000;
const MP3_CONVERT_TIMEOUT_MS = 120_000;

/**
 * Check the uploaded content and prepare a WAV for the existing import path.
 * WAV bytes are passed through untouched. MP3 metadata is read from the
 * decoded stream, and conversion is bounded by both time and the project file
 * limit before it can replace saved narration.
 * @param {string} uploadPath
 * @param {string} convertedPath
 * @param {number} maxBytes
 * @returns {Promise<{ ok: true, wavPath: string } | { ok: false, errors: NarrationError[] }>}
 */
async function prepareUploadedNarration(uploadPath, convertedPath, maxBytes) {
  const bytes = readFileSync(uploadPath);
  if (bytes.subarray(0, 4).toString('ascii') === 'RIFF'
    && bytes.subarray(8, 12).toString('ascii') === 'WAVE') {
    return { ok: true, wavPath: uploadPath };
  }

  const ffprobe = resolveBinary('ffprobe');
  const ffmpeg = resolveBinary('ffmpeg');
  if (!ffprobe || !ffmpeg) {
    return {
      ok: false,
      errors: [studioError('narration.ffmpeg-missing', '/narration', 'FFmpeg and ffprobe are required to import MP3 narration.')],
    };
  }

  const probed = await runBinary(ffprobe, [
    '-v', 'error', '-select_streams', 'a:0',
    '-show_entries', 'stream=codec_name,sample_rate,channels:format=duration',
    '-of', 'json', uploadPath,
  ], { timeoutMs: MP3_PROBE_TIMEOUT_MS });
  if (!probed.ok) {
    return {
      ok: false,
      errors: [studioError('narration.unsupported', '/narration', 'The upload is not a readable MP3 or PCM WAV file.')],
    };
  }

  /** @type {{ streams?: Array<{ codec_name?: string, sample_rate?: string, channels?: number }>, format?: { duration?: string } }} */
  let metadata;
  try {
    metadata = JSON.parse(probed.stdout.toString('utf8'));
  } catch {
    return {
      ok: false,
      errors: [studioError('narration.unsupported', '/narration', 'The upload is not a readable MP3 or PCM WAV file.')],
    };
  }
  const stream = metadata.streams?.[0];
  const sampleRate = Number(stream?.sample_rate);
  const channels = stream?.channels;
  const duration = Number(metadata.format?.duration);
  if (stream?.codec_name !== 'mp3' || !Number.isInteger(sampleRate) || sampleRate < 8_000
    || sampleRate > 192_000 || !Number.isInteger(channels) || channels < 1 || channels > 2
    || !Number.isFinite(duration) || duration <= 0) {
    return {
      ok: false,
      errors: [studioError('narration.unsupported', '/narration', 'The upload is not a readable MP3 or PCM WAV file.')],
    };
  }

  const expectedBytes = Math.ceil(duration * sampleRate * channels * 2) + 44;
  if (expectedBytes > maxBytes) {
    return {
      ok: false,
      errors: [studioError('limit.exceeded', '/narration', `The converted WAV would be larger than ${maxBytes} bytes.`)],
    };
  }

  const converted = await runBinary(ffmpeg, [
    '-nostdin', '-v', 'error', '-i', uploadPath,
    '-map', '0:a:0', '-vn', '-sn', '-dn',
    '-c:a', 'pcm_s16le', '-ar', String(sampleRate), '-ac', String(channels),
    '-f', 'wav', '-fs', String(maxBytes), convertedPath,
  ], { timeoutMs: MP3_CONVERT_TIMEOUT_MS });
  if (!converted.ok) {
    return {
      ok: false,
      errors: [studioError('narration.conversion-failed', '/narration', 'FFmpeg could not convert this MP3 to PCM WAV.')],
    };
  }
  let convertedBytes;
  try {
    if (statSync(convertedPath).size > maxBytes) {
      return {
        ok: false,
        errors: [studioError('limit.exceeded', '/narration', `The converted WAV is larger than ${maxBytes} bytes.`)],
      };
    }
    convertedBytes = readFileSync(convertedPath);
  } catch {
    return {
      ok: false,
      errors: [studioError('narration.conversion-failed', '/narration', 'FFmpeg did not produce a PCM WAV file.')],
    };
  }
  const header = readWavHeader(convertedBytes);
  if (!header.ok) {
    return {
      ok: false,
      errors: [studioError('narration.conversion-failed', '/narration', `FFmpeg did not produce a valid PCM WAV file: ${header.reason}.`)],
    };
  }
  return { ok: true, wavPath: convertedPath };
}

/**
 * @typedef {import('./paths.js').StudioError} StudioError
 * @typedef {import('../project/io.js').Project} Project
 * @typedef {import('node:http').IncomingMessage} IncomingMessage
 * @typedef {import('node:http').ServerResponse} ServerResponse
 * @typedef {StudioError & {
 *   anchors?: ReadonlyArray<{ sceneId: string, layerId: string, name: string, wordIndex: number }>,
 * }} NarrationError
 * @typedef {{
 *   sha256: string,
 *   file: string,
 *   durationTicks: number,
 *   durationSamples: number,
 *   sampleRate: number,
 *   durationSeconds: number,
 * }} SavedNarration
 * @typedef {{
 *   env?: NodeJS.ProcessEnv,
 *   runFilter?: (request: {
 *     audioPath: string,
 *     modelPath: string,
 *     destination: string,
 *     graph: string,
 *     audioSeconds: number,
 *   }) => { ok: true, output: string } | { ok: false, errors: StudioError[] },
 * }} SpeechOptions
 * @typedef {(res: ServerResponse, status: number, errors: ReadonlyArray<NarrationError>) => void} SendErrors
 * @typedef {(res: ServerResponse, status: number, body: unknown) => void} SendJson
 */

/**
 * Audio length in seconds, six decimal places, matching ffprobe's duration text.
 * @param {number} durationSamples
 * @param {number} sampleRate
 */
export function narrationDurationSeconds(durationSamples, sampleRate) {
  return Number((durationSamples / sampleRate).toFixed(6));
}

/**
 * Stream a request body to `dest`, refusing anything over `maxBytes`.
 * Resolves only after the write stream is closed, so the caller can delete
 * the temp file on Windows.
 * @param {IncomingMessage} req
 * @param {string} dest
 * @param {number} maxBytes
 * @param {string} errorPath
 * @param {string} limitMessage
 * @returns {Promise<{ ok: true, bytes: number } | { ok: false, errors: NarrationError[] }>}
 */
export function receiveBoundedUpload(req, dest, maxBytes, errorPath, limitMessage) {
  const rawLength = req.headers['content-length'];
  const declared = Array.isArray(rawLength) ? rawLength[0] : rawLength;
  if (declared !== undefined) {
    if (!/^\d+$/.test(declared)) {
      return Promise.resolve({
        ok: false,
        errors: [studioError('body.invalid', errorPath, 'Content-Length must be a non-negative integer.')],
      });
    }
    if (Number(declared) > maxBytes) {
      return Promise.resolve({
        ok: false,
        errors: [studioError('limit.exceeded', errorPath, limitMessage)],
      });
    }
  }

  return new Promise((resolve) => {
    const out = createWriteStream(dest);
    let size = 0;
    /** @type {boolean} */
    let settled = false;

    /**
     * @param {{ ok: true, bytes: number } | { ok: false, errors: NarrationError[] }} result
     * @param {boolean} destroyWriter
     */
    const finish = (result, destroyWriter) => {
      if (settled) return;
      settled = true;
      if (!destroyWriter) {
        resolve(result);
        return;
      }
      if (out.closed) {
        resolve(result);
        return;
      }
      out.once('close', () => resolve(result));
      out.destroy();
    };

    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (size + buf.length > maxBytes) {
        req.pause();
        finish({
          ok: false,
          errors: [studioError('limit.exceeded', errorPath, limitMessage)],
        }, true);
        return;
      }
      size += buf.length;
      if (!out.write(buf)) req.pause();
    });
    out.on('drain', () => {
      if (!settled) req.resume();
    });
    req.on('end', () => {
      if (settled) return;
      out.end(() => finish({ ok: true, bytes: size }, false));
    });
    req.on('error', (error) => {
      finish({
        ok: false,
        errors: [studioError(
          'narration.unreadable',
          errorPath,
          `Could not read the upload: ${error.message}`,
        )],
      }, true);
    });
    out.on('error', (error) => {
      finish({
        ok: false,
        errors: [studioError(
          'narration.unreadable',
          errorPath,
          `Could not store the upload: ${error.message}`,
        )],
      }, true);
    });
  });
}

/** @param {string} projectsDir @param {string} projectId @param {{ nowTicks?: number }} [options] */
export function removeStudioNarration(projectsDir, projectId, options = {}) {
  const result = applyStudioProjectEdit(projectsDir, projectId, (session) => session.removeNarration(), {
    label: 'Remove narration', nowTicks: options.nowTicks,
  });
  if (result.ok) clearStudioProjectCache();
  return result;
}

/**
 * @param {Project} project
 */
function anchoredObjects(project) {
  /** @type {Array<{ sceneId: string, layerId: string, name: string, wordIndex: number }>} */
  const anchors = [];
  for (const entry of project.scenes) {
    for (const cue of entry.objectCues) {
      if (!cue.anchor) continue;
      const layer = entry.scene.layers.find((item) => item.id === cue.layerId);
      anchors.push({
        sceneId: entry.scene.id,
        layerId: cue.layerId,
        name: layer?.name ?? cue.layerId,
        wordIndex: cue.anchor.wordIndex,
      });
    }
  }
  return anchors;
}

/**
 * @param {ReadonlyArray<{ sceneId: string, layerId: string, name: string, wordIndex: number }>} anchors
 */
function anchoredMessage(anchors) {
  const listed = anchors
    .map((anchor) => `${anchor.sceneId} ${anchor.name} (${anchor.layerId}, word ${anchor.wordIndex})`)
    .join('; ');
  const noun = anchors.length === 1 ? 'object is' : 'objects are';
  return `Cannot replace the narration while ${anchors.length} ${noun} anchored to words: ${listed}.`;
}

/**
 * @param {string} projectsDir
 * @param {string} projectId
 * @returns {{
 *   ok: true,
 *   session: ProjectSession,
 *   directory: string,
 *   id: string,
 * } | { ok: false, errors: NarrationError[] }}
 */
function openSession(projectsDir, projectId) {
  const resolved = resolveProjectPath(projectsDir, projectId);
  if (!resolved.ok) return resolved;
  const session = new ProjectSession();
  const opened = session.open(resolved.directory);
  if (!opened.ok) {
    return {
      ok: false,
      errors: opened.errors.map((error) => ({
        code: error.code,
        path: error.path,
        message: error.message,
      })),
    };
  }
  if (session.project === null) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
  return { ok: true, session, directory: resolved.directory, id: resolved.id };
}

/**
 * Import a WAV that is already on disk. Refuses anchored projects before
 * importNarration, so a refusal does not save.
 * @param {string} projectsDir
 * @param {string} projectId
 * @param {string} wavPath
 * @param {{ nowTicks?: number }} [options]
 * @returns {{
 *   ok: true,
 *   saved: SavedNarration,
 *   summary: ReturnType<typeof studioProjectSummary>,
 * } | { ok: false, errors: NarrationError[] }}
 */
export function importStudioNarration(projectsDir, projectId, wavPath, options = {}) {
  const opened = openSession(projectsDir, projectId);
  if (!opened.ok) return opened;
  const current = opened.session.project;
  if (current === null) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
  const anchors = anchoredObjects(current);
  if (anchors.length > 0) {
    return {
      ok: false,
      errors: [{
        code: 'narration.anchored',
        path: '/narration',
        message: anchoredMessage(anchors),
        anchors,
      }],
    };
  }

  const before = snapshotStudioTree(opened.directory);
  const imported = opened.session.importNarration(wavPath);
  if (!imported.ok) {
    return {
      ok: false,
      errors: imported.errors.map((error) => ({
        code: error.code,
        path: error.path,
        message: error.message,
      })),
    };
  }
  const saved = saveStudioSession(opened.session, opened.directory, before, {
    label: 'Import narration',
    nowTicks: options.nowTicks,
  });
  if (!saved.ok) {
    return {
      ok: false,
      errors: saved.errors.map((error) => ({
        code: error.code,
        path: error.path,
        message: error.message,
      })),
    };
  }
  clearStudioProjectCache();
  const project = opened.session.project;
  if (project === null || project.narration === null) {
    return {
      ok: false,
      errors: [studioError('narration.missing', '/narration', 'The narration did not save.')],
    };
  }
  return {
    ok: true,
    saved: {
      sha256: project.narration.sha256,
      file: project.narration.file,
      durationTicks: project.narration.durationTicks,
      durationSamples: project.narration.durationSamples,
      sampleRate: project.narration.sampleRate,
      durationSeconds: narrationDurationSeconds(
        project.narration.durationSamples,
        project.narration.sampleRate,
      ),
    },
    summary: studioProjectSummary(project, opened.id),
  };
}

/**
 * Transcribe the saved narration and attach the words. A transcription refusal
 * leaves the saved narration in place with empty words.
 * @param {string} projectsDir
 * @param {string} projectId
 * @param {SpeechOptions} speech
 * @param {{ nowTicks?: number }} [options]
 */
export function transcribeStudioNarration(projectsDir, projectId, speech, options = {}) {
  const opened = openSession(projectsDir, projectId);
  if (!opened.ok) return opened;
  const project = opened.session.project;
  if (project === null || project.narration === null || project.directory === null) {
    return {
      ok: /** @type {const} */ (false),
      errors: [studioError('narration.missing', '/narration', 'This project has no narration to transcribe.')],
    };
  }
  const audioPath = join(project.directory, ...project.narration.file.split('/'));
  const dir = mkdtempSync(join(tmpdir(), 'studio-words-'));
  const outPath = join(dir, 'words.json');
  try {
    const transcribed = transcribeToFile({
      audio: audioPath,
      outPath,
      env: speech.env ?? process.env,
      runFilter: speech.runFilter,
      narrationSha256: project.narration.sha256,
      durationTicks: project.narration.durationTicks,
    });
    if (!transcribed.ok) {
      return {
        ok: /** @type {const} */ (true),
        transcription: { ok: /** @type {const} */ (false), errors: transcribed.errors },
        project: studioProjectSummary(project, opened.id),
      };
    }
    const beforeWords = snapshotStudioTree(opened.directory);
    const words = opened.session.importNarrationWords(outPath);
    if (!words.ok) {
      return {
        ok: /** @type {const} */ (true),
        transcription: {
          ok: /** @type {const} */ (true),
          wordCount: transcribed.wordCount,
          cost: transcribed.cost,
        },
        words: { ok: /** @type {const} */ (false), errors: words.errors },
        project: studioProjectSummary(project, opened.id),
      };
    }
    const saved = saveStudioSession(opened.session, opened.directory, beforeWords, {
      label: 'Add narration words',
      nowTicks: options.nowTicks,
    });
    if (!saved.ok) {
      return {
        ok: /** @type {const} */ (true),
        transcription: {
          ok: /** @type {const} */ (true),
          wordCount: transcribed.wordCount,
          cost: transcribed.cost,
        },
        words: { ok: /** @type {const} */ (false), errors: saved.errors },
        project: studioProjectSummary(project, opened.id),
      };
    }
    clearStudioProjectCache();
    const next = opened.session.project ?? project;
    return {
      ok: /** @type {const} */ (true),
      transcription: {
        ok: /** @type {const} */ (true),
        wordCount: transcribed.wordCount,
        cost: transcribed.cost,
      },
      project: studioProjectSummary(next, opened.id),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Attach a words file that is already on disk. A refusal does not save.
 * @param {string} projectsDir
 * @param {string} projectId
 * @param {string} wordsPath
 * @param {{ nowTicks?: number }} [options]
 */
export function importStudioNarrationWords(projectsDir, projectId, wordsPath, options = {}) {
  const opened = openSession(projectsDir, projectId);
  if (!opened.ok) return opened;
  const before = snapshotStudioTree(opened.directory);
  const imported = opened.session.importNarrationWords(wordsPath);
  if (!imported.ok) {
    return {
      ok: /** @type {const} */ (false),
      errors: imported.errors.map((error) => ({
        code: error.code,
        path: error.path,
        message: error.message,
      })),
    };
  }
  const saved = saveStudioSession(opened.session, opened.directory, before, {
    label: 'Add narration words',
    nowTicks: options.nowTicks,
  });
  if (!saved.ok) {
    return {
      ok: /** @type {const} */ (false),
      errors: saved.errors.map((error) => ({
        code: error.code,
        path: error.path,
        message: error.message,
      })),
    };
  }
  clearStudioProjectCache();
  const project = opened.session.project;
  if (project === null) {
    return {
      ok: /** @type {const} */ (false),
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
  return {
    ok: /** @type {const} */ (true),
    wordCount: imported.wordCount,
    first: imported.first,
    last: imported.last,
    clearedAnchors: imported.clearedAnchors,
    project: studioProjectSummary(project, opened.id),
  };
}

/**
 * @param {ReadonlyArray<NarrationError>} errors
 */
function notFound(errors) {
  return errors.some((error) => error.code === 'project.not-found' || error.code === 'projects.missing');
}

/**
 * @param {IncomingMessage} req
 * @param {ServerResponse} res
 * @param {{
 *   projectsDir: string,
 *   projectId: string,
 *   uploadBytes: number,
 *   speech: SpeechOptions,
 *   sendErrors: SendErrors,
 *   nowTicks?: number,
 * }} ctx
 */
export async function postStudioNarration(req, res, ctx) {
  const dir = mkdtempSync(join(tmpdir(), 'studio-narration-'));
  const uploadPath = join(dir, 'narration.wav');
  const convertedPath = join(dir, 'converted.wav');
  try {
    const received = await receiveBoundedUpload(
      req,
      uploadPath,
      ctx.uploadBytes,
      '/narration',
      `Narration is larger than ${ctx.uploadBytes} bytes.`,
    );
    if (!received.ok) {
      ctx.sendErrors(res, 400, received.errors);
      req.resume();
      return;
    }
    const prepared = await prepareUploadedNarration(uploadPath, convertedPath, ctx.uploadBytes);
    if (!prepared.ok) {
      ctx.sendErrors(res, 400, prepared.errors);
      return;
    }
    const imported = importStudioNarration(ctx.projectsDir, ctx.projectId, prepared.wavPath, {
      nowTicks: ctx.nowTicks,
    });
    if (!imported.ok) {
      ctx.sendErrors(res, notFound(imported.errors) ? 404 : 400, imported.errors);
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    /** @param {unknown} event */
    const writeEvent = (event) => {
      if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
    };
    writeEvent({ type: 'progress', step: 'saved', ...imported.saved });
    // Flush before the synchronous transcription so the progress line leaves
    // the process, and so a long whisper run is not still buffering headers.
    await new Promise((resolve) => {
      res.write(`${JSON.stringify({ type: 'progress', step: 'transcribing' })}\n`, () => resolve());
    });
    const finished = transcribeStudioNarration(ctx.projectsDir, ctx.projectId, ctx.speech, {
      nowTicks: ctx.nowTicks,
    });
    if (!finished.ok) {
      writeEvent({ type: 'error', ok: false, errors: finished.errors });
      res.end();
      return;
    }
    writeEvent({
      type: 'done',
      ok: true,
      transcription: finished.transcription,
      ...('words' in finished ? { words: finished.words } : {}),
      project: finished.project,
    });
    res.end();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * @param {IncomingMessage} req
 * @param {ServerResponse} res
 * @param {{
 *   projectsDir: string,
 *   projectId: string,
 *   sendErrors: SendErrors,
 *   sendJson: SendJson,
 *   nowTicks?: number,
 * }} ctx
 */
export async function postStudioNarrationWords(req, res, ctx) {
  const dir = mkdtempSync(join(tmpdir(), 'studio-words-upload-'));
  const wordsPath = join(dir, 'words.json');
  try {
    const received = await receiveBoundedUpload(
      req,
      wordsPath,
      WORDS_FILE_BYTES,
      '/narration/words',
      `The word-timings file is larger than ${WORDS_FILE_BYTES} bytes.`,
    );
    if (!received.ok) {
      ctx.sendErrors(res, 400, received.errors);
      req.resume();
      return;
    }
    const imported = importStudioNarrationWords(ctx.projectsDir, ctx.projectId, wordsPath, {
      nowTicks: ctx.nowTicks,
    });
    if (!imported.ok) {
      ctx.sendErrors(res, notFound(imported.errors) ? 404 : 400, imported.errors);
      return;
    }
    ctx.sendJson(res, 200, {
      ok: true,
      wordCount: imported.wordCount,
      first: imported.first,
      last: imported.last,
      clearedAnchors: imported.clearedAnchors,
      project: imported.project,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
