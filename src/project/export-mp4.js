// @ts-check
// Export a narrated 30 fps MP4 at the project's frame size from a frozen render
// snapshot (decisions 0011, 0101).

import { createHash } from 'node:crypto';
import {
  createReadStream, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { frameSizeChoices, isFrameSize } from '../scene/frame-sizes.js';
import { composeExportFrame, exportFrameCount, snapshotMixPlan } from './export-compose.js';
import { videoDurationTicks } from './cues.js';
import {
  probeMedia, resolveBinary, runBinary, runBinaryWithFrames,
} from './export-ffmpeg.js';
import { loadRenderSnapshot } from './snapshot.js';

/**
 * @typedef {import('./snapshot.js').RenderSnapshot} RenderSnapshot
 * @typedef {import('./export-ffmpeg.js').ExportError} ExportError
 * @typedef {{
 *  path: string,
 *  width: number,
 *  height: number,
 *  fps: number,
 *  frameCount: number,
 *  sha256: string,
 *  videoCodec: string,
 *  audioCodec: string | null,
 *  durationSec: number,
 * }} ExportArtifact
 * @typedef {{
 *   phase: 'freeze' | 'encode',
 *   frame?: number,
 *   frameCount?: number,
 *   percent: number,
 * }} ExportProgress
 * @typedef {{
 *   ffmpegPath?: string,
 *   ffprobePath?: string,
 *   signal?: AbortSignal | null,
 *   onProgress?: (progress: ExportProgress) => void,
 *   runEncoder?: (args: {
 *     ffmpeg: string,
 *     stagingPath: string,
 *     width: number,
 *     height: number,
 *     fps: number,
 *     frameCount: number,
 *     frames: IterableIterator<Uint8Array>,
 *     audioPath: string | null,
 *     signal?: AbortSignal | null,
 *   }) => Promise<{ ok: true } | { ok: false, errors: ExportError[] }>,
 * }} ExportOptions
 */

/** @returns {{ ok: false, errors: ExportError[] }} */
function cancelled() {
  return {
    ok: false,
    errors: [{
      code: 'export.cancelled',
      path: '/export',
      message: 'Export was cancelled.',
    }],
  };
}

/**
 * SHA-256 of a file read in chunks so peak memory does not grow with file size.
 * @param {string} filePath
 * @returns {Promise<string>}
 */
async function sha256FileStream(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

/**
 * Stall limit between accepted frames (decision 0011 addendum, C013).
 * A 986-frame cut encodes in about 15 s; 300 s leaves a wide margin for a single stall.
 */
const ENCODE_TIMEOUT_MS = 300_000;

/**
 * Lazily compose each export frame in order. One frame is alive at a time.
 * Single-pass: the encoder hook must not iterate `frames` twice.
 * @param {RenderSnapshot} snapshot
 * @param {number} frameCount
 * @param {number} frameBytes
 * @param {{
 *   signal?: AbortSignal | null,
 *   onProgress?: (progress: ExportProgress) => void,
 * }} [hooks]
 * @returns {Generator<Uint8Array, void, void>}
 */
function* composedFrames(snapshot, frameCount, frameBytes, hooks = {}) {
  for (let frame = 0; frame < frameCount; frame += 1) {
    if (hooks.signal?.aborted) {
      throw Object.assign(new Error('Export was cancelled.'), { code: 'export.cancelled' });
    }
    hooks.onProgress?.({
      phase: 'encode',
      frame,
      frameCount,
      percent: Math.min(99, Math.floor((frame / frameCount) * 100)),
    });
    const { data } = composeExportFrame(snapshot, frame).output;
    if (data.byteLength !== frameBytes) {
      throw new Error(`Composed frame ${frame} is ${data.byteLength} bytes, expected ${frameBytes}.`);
    }
    yield data;
  }
  hooks.onProgress?.({
    phase: 'encode',
    frame: frameCount,
    frameCount,
    percent: 100,
  });
}

/**
 * @param {ExportError[]} errors
 * @returns {{ ok: false, errors: ExportError[] }}
 */
function failed(errors) {
  return { ok: false, errors };
}

/**
 * Load a snapshot folder and export it.
 * @param {string} snapshotDirectory
 * @param {string} outputPath
 * @param {ExportOptions} [options]
 */
export async function exportSnapshotDirectory(snapshotDirectory, outputPath, options = {}) {
  const loaded = loadRenderSnapshot(snapshotDirectory);
  if (!loaded.ok) {
    return failed(loaded.errors.map((e) => ({
      code: e.code,
      path: e.path,
      message: e.message,
    })));
  }
  return exportNarratedMp4(loaded.snapshot, outputPath, options);
}

/**
 * Encode a narrated MP4 from an already-loaded render snapshot.
 * The destination file appears only after encode + probe succeed.
 * @param {RenderSnapshot} snapshot
 * @param {string} outputPath
 * @param {ExportOptions} [options]
 */
export async function exportNarratedMp4(snapshot, outputPath, options = {}) {
  /** @type {ExportError[]} */
  const errors = [];
  const settings = snapshot.document.export;
  if (!isFrameSize({ width: settings.width, height: settings.height }) || settings.fps !== 30
    || settings.format !== 'mp4' || settings.videoCodec !== 'h264' || settings.audioCodec !== 'aac') {
    return failed([{
      code: 'export.invalid',
      path: '/export',
      message: `Export settings must be one of ${frameSizeChoices()}, 30 fps, mp4/h264/aac.`,
    }]);
  }

  const frameCount = exportFrameCount(snapshot);
  if (frameCount < 1) {
    return failed([{
      code: 'export.empty',
      path: '/export',
      message: 'The snapshot has no frames to export.',
    }]);
  }

  const ffmpeg = resolveBinary('ffmpeg', options.ffmpegPath);
  const ffprobe = resolveBinary('ffprobe', options.ffprobePath);
  if (ffmpeg === null) {
    return failed([{
      code: 'encoder.missing',
      path: '/export',
      message: 'ffmpeg was not found on PATH. Install FFmpeg or set FFMPEG_PATH.',
    }]);
  }
  if (ffprobe === null) {
    return failed([{
      code: 'encoder.missing',
      path: '/export',
      message: 'ffprobe was not found on PATH. Install FFmpeg or set FFPROBE_PATH.',
    }]);
  }

  const outDir = dirname(outputPath);
  try {
    mkdirSync(outDir, { recursive: true });
  } catch (e) {
    return failed([{
      code: 'export.unwritable',
      path: outputPath,
      message: `Could not create the export folder: ${/** @type {Error} */ (e).message}`,
    }]);
  }

  if (options.signal?.aborted) return cancelled();

  const stagingRoot = mkdtempSync(join(tmpdir(), 'as-export-'));
  const stagingPath = join(stagingRoot, 'export.partial.mp4');
  /** @type {string | null} */
  let audioPath = null;

  try {
    // Raw RGBA frames are composed one at a time and piped to ffmpeg, so memory
    // and disk use do not grow with the length of the cut.
    const frames = composedFrames(
      snapshot,
      frameCount,
      settings.width * settings.height * 4,
      { signal: options.signal ?? null, onProgress: options.onProgress },
    );

    const mix = snapshotMixPlan(snapshot);
    const music = snapshot.document.music;
    if (music !== null) {
      if (snapshot.musicBytes === null) return failed([{ code: 'music.missing', path: '/music', message: 'Snapshot music bytes are missing; cannot mix the soundtrack.' }]);
      const musicPath = join(stagingRoot, 'music.wav');
      writeFileSync(musicPath, snapshot.musicBytes);
      audioPath = join(stagingRoot, 'mix.wav');
      const mixed = await buildMusicMix(ffmpeg, musicPath, snapshot.narrationBytes, audioPath,
        videoDurationTicks({ scenes: snapshot.scenes }) / 600, frameCount / settings.fps,
        mix.clips.find((clip) => clip.track === 'music')?.gain ?? 10 ** (-18 / 20), options.signal ?? null);
      if (!mixed.ok) return failed(mixed.errors);
    } else if (mix.clips.length > 0 && snapshot.narrationBytes !== null) {
      audioPath = join(stagingRoot, 'voice.wav');
      writeFileSync(audioPath, snapshot.narrationBytes);
    } else if (snapshot.document.narration !== null && snapshot.narrationBytes === null) {
      return failed([{
        code: 'narration.missing',
        path: '/narration',
        message: 'Snapshot narration bytes are missing; cannot mux voiceover.',
      }]);
    }

    if (options.signal?.aborted) return cancelled();

    const encode = options.runEncoder
      ? await options.runEncoder({
        ffmpeg,
        stagingPath,
        width: settings.width,
        height: settings.height,
        fps: settings.fps,
        frameCount,
        frames,
        audioPath,
        signal: options.signal ?? null,
      })
      : await encodeWithFfmpeg({
        ffmpeg,
        stagingPath,
        width: settings.width,
        height: settings.height,
        fps: settings.fps,
        frameCount,
        frames,
        audioPath,
        signal: options.signal ?? null,
      });

    if (!encode.ok) {
      return failed(encode.errors);
    }
    if (!existsSync(stagingPath)) {
      return failed([{
        code: 'encoder.failed',
        path: '/export',
        message: 'Encoder reported success but wrote no staging file.',
      }]);
    }

    const probed = await probeMedia(ffprobe, stagingPath);
    if (!probed.ok) return failed(probed.errors);
    const { probe } = probed;
    if (probe.width !== settings.width || probe.height !== settings.height) {
      return failed([{
        code: 'encoder.invalid-output',
        path: '/export',
        message: `Encoded size ${probe.width}×${probe.height} does not match ${settings.width}×${settings.height}.`,
      }]);
    }
    if (Math.abs(probe.fps - settings.fps) > 0.01) {
      return failed([{
        code: 'encoder.invalid-output',
        path: '/export',
        message: `Encoded frame rate ${probe.fps} does not match ${settings.fps}.`,
      }]);
    }
    if (probe.videoCodec !== 'h264') {
      return failed([{
        code: 'encoder.invalid-output',
        path: '/export',
        message: `Expected h264 video, got ${probe.videoCodec}.`,
      }]);
    }
    if (audioPath !== null && probe.audioCodec !== 'aac') {
      return failed([{
        code: 'encoder.invalid-output',
        path: '/export',
        message: `Expected aac audio, got ${String(probe.audioCodec)}.`,
      }]);
    }

    const expectedSec = frameCount / settings.fps;
    if (Math.abs(probe.durationSec - expectedSec) > (2 / settings.fps)) {
      return failed([{
        code: 'encoder.invalid-output',
        path: '/export',
        message: `Encoded duration ${probe.durationSec.toFixed(3)}s is not within two frames of ${expectedSec.toFixed(3)}s.`,
      }]);
    }

    // Publish only after validation. Replace any prior finished file atomically.
    const publishTmp = `${outputPath}.publishing-${process.pid}`;
    try {
      if (existsSync(publishTmp)) rmSync(publishTmp, { force: true });
      renameSync(stagingPath, publishTmp);
      if (existsSync(outputPath)) rmSync(outputPath, { force: true });
      renameSync(publishTmp, outputPath);
    } catch (e) {
      try { if (existsSync(publishTmp)) rmSync(publishTmp, { force: true }); } catch { /* ignore */ }
      return failed([{
        code: 'export.unwritable',
        path: outputPath,
        message: `Could not publish the finished video: ${/** @type {Error} */ (e).message}`,
      }]);
    }

    /** @type {ExportArtifact} */
    const artifact = {
      path: outputPath,
      width: settings.width,
      height: settings.height,
      fps: settings.fps,
      frameCount,
      sha256: await sha256FileStream(outputPath),
      videoCodec: probe.videoCodec,
      audioCodec: probe.audioCodec,
      durationSec: probe.durationSec,
    };
    return { ok: /** @type {const} */ (true), artifact };
  } catch (e) {
    const err = /** @type {Error & { code?: string }} */ (e);
    if (err.code === 'export.cancelled' || options.signal?.aborted) return cancelled();
    errors.push({
      code: 'export.failed',
      path: '/export',
      message: err.message,
    });
    return failed(errors);
  } finally {
    rmSync(stagingRoot, { recursive: true, force: true });
  }
}

/** Create the shared music+voice mix at the exact video duration. */
async function buildMusicMix(ffmpeg, musicPath, voiceBytes, outputPath, musicDuration, outputDuration, gain, signal) {
  const voicePath = voiceBytes === null ? null : `${outputPath}.voice.wav`;
  if (voicePath !== null) writeFileSync(voicePath, voiceBytes);
  const fadeStart = Math.max(0, musicDuration - 1.5);
  const fadeDuration = Math.min(1.5, musicDuration);
  const musicFilter = `volume=${gain},afade=t=out:st=${fadeStart}:d=${fadeDuration},atrim=duration=${musicDuration}[music]`;
  const filters = voicePath === null
    ? `[0:a]${musicFilter};[music]atrim=duration=${outputDuration},asetpts=PTS-STARTPTS[out]`
    : `[0:a]${musicFilter};[1:a]aformat=sample_rates=44100:channel_layouts=stereo[voice];[music][voice]amix=inputs=2:duration=longest:normalize=0,atrim=duration=${outputDuration},asetpts=PTS-STARTPTS[out]`;
  const args = ['-nostdin', '-y', '-v', 'error', '-stream_loop', '-1', '-i', musicPath];
  if (voicePath !== null) args.push('-i', voicePath);
  args.push('-filter_complex', filters, '-map', '[out]', '-t', String(outputDuration), '-ar', '44100', '-ac', '2', '-c:a', 'pcm_s16le', outputPath);
  return runBinary(ffmpeg, args, { timeoutMs: ENCODE_TIMEOUT_MS, signal });
}

/**
 * @param {{
 *   ffmpeg: string,
 *   stagingPath: string,
 *   width: number,
 *   height: number,
 *   fps: number,
 *   frameCount: number,
 *   frames: IterableIterator<Uint8Array>,
 *   audioPath: string | null,
 *   signal?: AbortSignal | null,
 * }} args
 */
async function encodeWithFfmpeg(args) {
  /** @type {string[]} */
  const cmd = [
    '-y',
    '-f', 'rawvideo',
    '-pix_fmt', 'rgba',
    '-s', `${args.width}x${args.height}`,
    '-r', String(args.fps),
    '-i', 'pipe:0',
  ];
  if (args.audioPath !== null) {
    cmd.push('-i', args.audioPath);
  }
  cmd.push(
    '-frames:v', String(args.frameCount),
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-preset', 'medium',
    '-crf', '18',
    '-bf', '0',
    '-g', String(args.fps),
    '-keyint_min', String(args.fps),
    '-sc_threshold', '0',
    '-movflags', '+faststart',
  );
  if (args.audioPath !== null) {
    // Duration follows the composed frame count (which already covers narration).
    cmd.push('-c:a', 'aac', '-b:a', '192k', '-t', String(args.frameCount / args.fps));
  } else {
    cmd.push('-an');
  }
  cmd.push(args.stagingPath);

  const result = await runBinaryWithFrames(args.ffmpeg, cmd, args.frames, {
    timeoutMs: ENCODE_TIMEOUT_MS,
    signal: args.signal ?? null,
  });
  if (!result.ok) return result;
  return { ok: /** @type {const} */ (true) };
}

/**
 * Decode one RGB24 frame from an MP4 at a zero-based frame index.
 * @param {string} videoPath
 * @param {number} frameIndex
 * @param {{ width: number, height: number, ffmpegPath?: string }} size
 */
export async function decodeMp4FrameRgb(videoPath, frameIndex, size) {
  const ffmpeg = resolveBinary('ffmpeg', size.ffmpegPath);
  if (ffmpeg === null) {
    return failed([{
      code: 'encoder.missing',
      path: '/export',
      message: 'ffmpeg was not found on PATH.',
    }]);
  }
  const startSec = frameIndex / 30;
  const result = await runBinary(ffmpeg, [
    '-v', 'error',
    '-ss', startSec.toFixed(6),
    '-i', videoPath,
    '-frames:v', '1',
    '-f', 'rawvideo',
    '-pix_fmt', 'rgb24',
    'pipe:1',
  ], { timeoutMs: 60_000 });
  if (!result.ok) return result;
  const expected = size.width * size.height * 3;
  if (result.stdout.length < expected) {
    return failed([{
      code: 'encoder.invalid-output',
      path: '/export',
      message: `Decoded frame ${frameIndex} is truncated (${result.stdout.length} < ${expected} bytes).`,
    }]);
  }
  return {
    ok: /** @type {const} */ (true),
    rgb: result.stdout.subarray(0, expected),
  };
}
