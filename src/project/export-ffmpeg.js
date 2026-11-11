// @ts-check
// Locate and run system FFmpeg / ffprobe (decision record 0011).

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';

/**
 * @typedef {{
 *   code: string,
 *   path: string,
 *   message: string,
 * }} ExportError
 */

/**
 * Resolve an executable: explicit path, then PATH lookup (including common
 * Windows install locations already on PATH).
 * @param {'ffmpeg' | 'ffprobe'} name
 * @param {string | undefined} explicit
 * @returns {string | null}
 */
export function resolveBinary(name, explicit) {
  if (typeof explicit === 'string' && explicit.trim() !== '' && existsSync(explicit)) {
    return explicit;
  }
  const envKey = name === 'ffmpeg' ? 'FFMPEG_PATH' : 'FFPROBE_PATH';
  const fromEnv = process.env[envKey];
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '' && existsSync(fromEnv)) {
    return fromEnv;
  }
  const pathEnv = process.env.PATH ?? '';
  const extensions = process.platform === 'win32' ? ['.exe', ''] : [''];
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    for (const ext of extensions) {
      const candidate = join(dir, `${name}${ext}`);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * Kill a child if it is still running and resolve only after it has exited.
 * Waiting on `exit` (not only `close`) ensures file handles are released before
 * callers delete staging files — needed to avoid Windows EBUSY/EPERM races.
 * Callers must set their own settled flag before calling so the close handler
 * does not also deliver a result.
 * @param {import('node:child_process').ChildProcess} child
 * @returns {Promise<void>}
 */
function waitForExitAfterKill(child) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }
  return new Promise((done) => {
    child.once('exit', () => done());
    child.kill('SIGKILL');
  });
}

/** Keep only the tail of ffmpeg's stderr so a long encode cannot grow it without bound. */
const STDERR_TAIL_BYTES = 16_384;

/**
 * Shared spawn / timeout / kill-then-resolve / error-shaping path for both the
 * buffered (`runBinary`) and frame-fed (`runBinaryWithFrames`) entry points.
 *
 * @param {string} binary
 * @param {ReadonlyArray<string>} args
 * @param {{
 *   input?: Buffer | null,
 *   frames?: Iterator<Uint8Array>,
 *   timeoutMs: number,
 *   stallTimeout: boolean,
 *   collectStdout: boolean,
 *   signal?: AbortSignal | null,
 * }} options
 * @returns {Promise<
 *   | { ok: true, stdout?: Buffer, stderr?: string }
 *   | { ok: false, errors: ExportError[] }
 * >}
 */
function runSpawnedBinary(binary, args, options) {
  const { timeoutMs, stallTimeout, collectStdout } = options;
  const frames = options.frames ?? null;
  const input = options.input ?? null;
  const signal = options.signal ?? null;

  if (signal?.aborted) {
    return Promise.resolve({
      ok: /** @type {const} */ (false),
      errors: [{
        code: 'export.cancelled',
        path: '/export',
        message: 'Export was cancelled.',
      }],
    });
  }

  return new Promise((resolve) => {
    /** @type {Buffer[]} */
    const stdoutChunks = [];
    /** @type {Buffer[]} */
    const stderrTail = [];
    let stderrBytes = 0;
    let settled = false;
    let exited = false;
    /** @type {number | null} */
    let exitCode = null;
    let framesDelivered = 0;
    let framesExhausted = frames === null;
    let feedDone = frames === null;

    const stdio = /** @type {import('node:child_process').StdioOptions} */ ([
      frames !== null || input ? 'pipe' : 'ignore',
      collectStdout ? 'pipe' : 'ignore',
      'pipe',
    ]);
    const child = spawn(binary, [...args], {
      stdio,
      windowsHide: true,
    });

    const timeoutResult = () => ({
      ok: /** @type {const} */ (false),
      errors: [{
        code: 'encoder.timeout',
        path: '/export',
        message: `${binary} timed out after ${timeoutMs} ms.`,
      }],
    });

    /**
     * @param {{ ok: true, stdout?: Buffer, stderr?: string } | { ok: false, errors: ExportError[] }} result
     */
    const deliver = (result) => {
      resolve(result);
    };

    const clearAbort = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    /**
     * @param {{ ok: true, stdout?: Buffer, stderr?: string } | { ok: false, errors: ExportError[] }} result
     */
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearAbort();
      deliver(result);
    };

    /**
     * Kill if still running, then deliver only after the process has closed so
     * callers can delete staging files without Windows EBUSY/EPERM races.
     * @param {{ ok: true, stdout?: Buffer, stderr?: string } | { ok: false, errors: ExportError[] }} result
     */
    const killThenFinish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearAbort();
      waitForExitAfterKill(child).then(() => deliver(result));
    };

    let timer = setTimeout(() => {
      killThenFinish(timeoutResult());
    }, timeoutMs);

    const bumpStallTimer = () => {
      if (!stallTimeout || settled) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        killThenFinish(timeoutResult());
      }, timeoutMs);
    };

    function onAbort() {
      killThenFinish({
        ok: false,
        errors: [{
          code: 'export.cancelled',
          path: '/export',
          message: 'Export was cancelled.',
        }],
      });
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    if (collectStdout && child.stdout) {
      child.stdout.on('data', (/** @type {Buffer} */ chunk) => {
        stdoutChunks.push(chunk);
      });
    }

    child.stderr.on('data', (/** @type {Buffer} */ chunk) => {
      stderrTail.push(chunk);
      stderrBytes += chunk.length;
      // Frame-fed encodes can run a long time; keep only a tail. Buffered
      // probes stay small, so keep the full stderr for the success shape.
      if (!collectStdout) {
        while (stderrTail.length > 0 && stderrBytes - stderrTail[0].length >= STDERR_TAIL_BYTES) {
          stderrBytes -= /** @type {Buffer} */ (stderrTail.shift()).length;
        }
      }
    });

    const stderrText = () => Buffer.concat(stderrTail).toString('utf8');
    const stderrSnippet = () => stderrText().trim().slice(-800);

    /** Settle once both the child has closed and any frame feed has finished. */
    const settleIfReady = () => {
      if (settled || !exited || !feedDone) return;
      if (exitCode === 0) {
        if (frames !== null && !framesExhausted) {
          finish({
            ok: false,
            errors: [{
              code: 'encoder.failed',
              path: '/export',
              message: `${binary} exited with code 0 after only ${framesDelivered} frame${framesDelivered === 1 ? '' : 's'} were delivered.`,
            }],
          });
          return;
        }
        if (collectStdout) {
          finish({
            ok: true,
            stdout: Buffer.concat(stdoutChunks),
            stderr: stderrText(),
          });
          return;
        }
        finish({ ok: true });
        return;
      }
      finish({
        ok: false,
        errors: [{
          code: 'encoder.failed',
          path: '/export',
          message: `${binary} exited with code ${exitCode}: ${stderrSnippet() || 'no stderr'}`,
        }],
      });
    };

    child.on('error', (err) => {
      exited = true;
      exitCode = null;
      feedDone = true;
      finish({
        ok: false,
        errors: [{
          code: 'encoder.missing',
          path: '/export',
          message: `Could not start ${binary}: ${err.message}`,
        }],
      });
    });

    child.on('close', (code) => {
      exited = true;
      exitCode = code;
      settleIfReady();
    });

    if (child.stdin) {
      // The encoder may close stdin early; its exit code and stderr say why.
      child.stdin.on('error', () => {});
    }

    if (input && child.stdin) {
      child.stdin.end(input);
    }

    if (frames === null) {
      return;
    }

    /** Resolve when stdin can take more data, or the process is gone. */
    const drained = () => new Promise((done) => {
      const release = () => {
        child.stdin.off('drain', release);
        child.stdin.off('error', release);
        child.off('close', release);
        done(undefined);
      };
      child.stdin.once('drain', release);
      child.stdin.once('error', release);
      child.once('close', release);
    });

    (async () => {
      try {
        while (!settled) {
          const next = frames.next();
          if (next.done) {
            framesExhausted = true;
            if (!exited && !settled) child.stdin.end();
            break;
          }
          if (exited || settled) break;
          const frame = next.value;
          const chunk = Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength);
          if (!child.stdin.write(chunk)) await drained();
          if (exited || settled) break;
          framesDelivered += 1;
          // Frame bytes were accepted into the pipe (or drained after backpressure).
          bumpStallTimer();
        }
      } catch (e) {
        feedDone = true;
        killThenFinish({
          ok: false,
          errors: [{
            code: 'export.failed',
            path: '/export',
            message: /** @type {Error} */ (e).message,
          }],
        });
        return;
      }
      feedDone = true;
      settleIfReady();
    })();
  });
}

/**
 * @param {string} binary
 * @param {ReadonlyArray<string>} args
 * @param {{ input?: Buffer | null, timeoutMs?: number }} [options]
 * @returns {Promise<{ ok: true, stdout: Buffer, stderr: string } | { ok: false, errors: ExportError[] }>}
 */
export function runBinary(binary, args, options = {}) {
  const timeoutMs = options.timeoutMs ?? 120_000;
  return /** @type {Promise<{ ok: true, stdout: Buffer, stderr: string } | { ok: false, errors: ExportError[] }>} */ (
    runSpawnedBinary(binary, args, {
      input: options.input ?? null,
      timeoutMs,
      stallTimeout: false,
      collectStdout: true,
    })
  );
}

/**
 * Run a binary whose stdin is fed one frame at a time (for example
 * `ffmpeg -f rawvideo -i pipe:0`). Frames are pulled lazily and written with
 * backpressure, so memory stays at about one frame whatever the cut length
 * (decision 0011, addendum). Stops pulling frames as soon as the process exits.
 *
 * `frames` is a **single-pass** iterator. Do not iterate it twice; a second
 * pass is empty (and a type error if typed as `IterableIterator`).
 *
 * The timeout is a stall limit: it resets each time a frame is accepted into
 * the child's stdin (including after backpressure drains). Compose time between
 * accepts does not accumulate against the limit.
 *
 * If the child exits with code 0 before the iterator is exhausted, the result
 * is `{ ok: false }` with `encoder.failed` (not success).
 * @param {string} binary
 * @param {ReadonlyArray<string>} args
 * @param {Iterator<Uint8Array>} frames
 * @param {{ timeoutMs?: number, signal?: AbortSignal | null }} [options]
 * @returns {Promise<{ ok: true } | { ok: false, errors: ExportError[] }>}
 */
export function runBinaryWithFrames(binary, args, frames, options = {}) {
  const timeoutMs = options.timeoutMs ?? 120_000;
  return /** @type {Promise<{ ok: true } | { ok: false, errors: ExportError[] }>} */ (
    runSpawnedBinary(binary, args, {
      frames,
      timeoutMs,
      stallTimeout: true,
      collectStdout: false,
      signal: options.signal ?? null,
    })
  );
}

/**
 * Probe a finished media file for width, height, fps, duration, codecs.
 * @param {string} ffprobe
 * @param {string} file
 */
export async function probeMedia(ffprobe, file) {
  const result = await runBinary(ffprobe, [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames',
    '-of', 'json',
    file,
  ]);
  if (!result.ok) return result;
  let parsed;
  try {
    parsed = JSON.parse(result.stdout.toString('utf8'));
  } catch (e) {
    return {
      ok: /** @type {const} */ (false),
      errors: [{
        code: 'encoder.invalid-output',
        path: '/export',
        message: `ffprobe returned invalid JSON: ${/** @type {Error} */ (e).message}`,
      }],
    };
  }
  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const video = streams.find((s) => s.codec_type === 'video') ?? null;
  const audio = streams.find((s) => s.codec_type === 'audio') ?? null;
  if (video === null) {
    return {
      ok: /** @type {const} */ (false),
      errors: [{
        code: 'encoder.invalid-output',
        path: '/export',
        message: 'Encoded file has no video stream.',
      }],
    };
  }
  const rate = typeof video.r_frame_rate === 'string' ? video.r_frame_rate : '0/1';
  const [num, den] = rate.split('/').map((n) => Number(n));
  const fps = den > 0 ? num / den : 0;
  return {
    ok: /** @type {const} */ (true),
    probe: {
      durationSec: Number(parsed.format?.duration) || 0,
      width: Number(video.width) || 0,
      height: Number(video.height) || 0,
      fps,
      videoCodec: String(video.codec_name ?? ''),
      audioCodec: audio ? String(audio.codec_name ?? '') : null,
      nbFrames: video.nb_frames != null ? Number(video.nb_frames) : null,
    },
  };
}
