// @ts-check
import { spawn } from 'node:child_process';
import { probeMedia, resolveBinary } from '../project/export-ffmpeg.js';

/**
 * @typedef {{ code: string, message: string }} MotionError
 */

/**
 * @param {string} [ffmpegPath]
 * @param {string} [ffprobePath]
 * @returns {{ ok: true, ffmpeg: string, ffprobe: string } | { ok: false, errors: MotionError[] }}
 */
export function resolveTools(ffmpegPath, ffprobePath) {
  const ffmpeg = resolveBinary('ffmpeg', ffmpegPath);
  const ffprobe = resolveBinary('ffprobe', ffprobePath);
  /** @type {MotionError[]} */
  const errors = [];
  if (ffmpeg === null) {
    errors.push({ code: 'tools.ffmpeg-missing', message: 'ffmpeg was not found on PATH.' });
  }
  if (ffprobe === null) {
    errors.push({ code: 'tools.ffprobe-missing', message: 'ffprobe was not found on PATH.' });
  }
  if (errors.length > 0 || ffmpeg === null || ffprobe === null) {
    return { ok: false, errors };
  }
  return { ok: true, ffmpeg, ffprobe };
}

/**
 * @param {string} ffprobe
 * @param {string} videoPath
 * @returns {Promise<
 *   | { ok: true, width: number, height: number, fps: number, frameCount: number, durationSec: number }
 *   | { ok: false, errors: MotionError[] }
 * >}
 */
export async function probeVideo(ffprobe, videoPath) {
  const probed = await probeMedia(ffprobe, videoPath);
  if (!probed.ok) {
    return {
      ok: false,
      errors: [{
        code: 'video.unreadable',
        message: probed.errors[0]?.message ?? 'The MP4 could not be probed.',
      }],
    };
  }
  const { width, height, fps, durationSec, nbFrames } = probed.probe;
  const frameCount = nbFrames != null && Number.isFinite(nbFrames) && nbFrames > 0
    ? nbFrames
    : Math.round(durationSec * fps);
  if (!width || !height || !fps || !frameCount) {
    return {
      ok: false,
      errors: [{
        code: 'video.unreadable',
        message: 'The MP4 is missing width, height, fps, or frame count.',
      }],
    };
  }
  return {
    ok: true,
    width,
    height,
    fps,
    frameCount,
    durationSec,
  };
}

/**
 * Stream every RGB24 frame from an MP4. Calls `onFrame` with a reusable buffer
 * (copy it if you need to keep pixels). Returns once the stream ends.
 * @param {string} ffmpeg
 * @param {string} videoPath
 * @param {number} width
 * @param {number} height
 * @param {(frameIndex: number, rgb: Buffer) => void | Promise<void>} onFrame
 * @returns {Promise<{ ok: true, frameCount: number } | { ok: false, errors: MotionError[] }>}
 */
export function streamRgbFrames(ffmpeg, videoPath, width, height, onFrame) {
  const frameBytes = width * height * 3;
  return new Promise((resolve) => {
    const child = spawn(ffmpeg, [
      '-v', 'error',
      '-i', videoPath,
      '-f', 'rawvideo',
      '-pix_fmt', 'rgb24',
      'pipe:1',
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    /** @type {Buffer[]} */
    const stderrChunks = [];
    let pending = Buffer.alloc(0);
    let frameIndex = 0;
    let settled = false;
    let reading = Promise.resolve();

    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    child.stderr.on('data', (chunk) => {
      stderrChunks.push(Buffer.from(chunk));
    });

    child.stdout.on('data', (chunk) => {
      reading = reading.then(async () => {
        if (settled) return;
        pending = Buffer.concat([pending, chunk]);
        while (pending.length >= frameBytes) {
          const frame = pending.subarray(0, frameBytes);
          pending = pending.subarray(frameBytes);
          try {
            await onFrame(frameIndex, frame);
          } catch (e) {
            child.kill('SIGKILL');
            finish({
              ok: false,
              errors: [{
                code: 'video.decode-failed',
                message: /** @type {Error} */ (e).message,
              }],
            });
            return;
          }
          frameIndex += 1;
        }
      });
    });

    child.on('error', (err) => {
      finish({
        ok: false,
        errors: [{
          code: 'video.unreadable',
          message: `Could not start ffmpeg: ${err.message}`,
        }],
      });
    });

    child.on('close', (code) => {
      reading.then(() => {
        if (settled) return;
        if (code !== 0) {
          const stderr = Buffer.concat(stderrChunks).toString('utf8').trim();
          finish({
            ok: false,
            errors: [{
              code: 'video.unreadable',
              message: stderr || `ffmpeg exited with code ${code}.`,
            }],
          });
          return;
        }
        if (pending.length !== 0) {
          finish({
            ok: false,
            errors: [{
              code: 'video.unreadable',
              message: `Decoded stream ended with a partial frame (${pending.length} leftover bytes).`,
            }],
          });
          return;
        }
        finish({ ok: true, frameCount: frameIndex });
      });
    });
  });
}
