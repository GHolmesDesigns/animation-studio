// @ts-check
// Minimal PCM WAV structure check and duration in ticks (decision record 0009).
//
// The importer only needs a complete PCM header and a sample count that converts
// cleanly to the project tick base. It never decodes or rewrites samples.

import { TICKS_PER_FRAME, TICKS_PER_SECOND } from './timeline.js';

const RIFF = Buffer.from('RIFF');
const WAVE = Buffer.from('WAVE');
const FMT = Buffer.from('fmt ');
const DATA = Buffer.from('data');

/** PCM (uncompressed) format tag in a WAV fmt chunk. */
export const WAV_FORMAT_PCM = 1;

/**
 * @typedef {{
 *   sampleRate: number,
 *   channels: number,
 *   bitsPerSample: number,
 *   durationSamples: number,
 *   durationTicks: number,
 *   dataOffset: number,
 *   dataBytes: number,
 * }} WavInfo
 */

/**
 * Read a PCM WAV header and report duration in integer ticks at 600 / s,
 * snapped down to a whole number of frames.
 * @param {Buffer} buffer
 * @returns {{ ok: true, info: WavInfo } | { ok: false, reason: string }}
 */
export function readWavHeader(buffer) {
  if (buffer.length < 44) return { ok: false, reason: 'file is too short to be a WAV' };
  if (!buffer.subarray(0, 4).equals(RIFF) || !buffer.subarray(8, 12).equals(WAVE)) {
    return { ok: false, reason: 'file is not a RIFF/WAVE container' };
  }

  let offset = 12;
  /** @type {{ audioFormat: number, channels: number, sampleRate: number, bitsPerSample: number, blockAlign: number } | null} */
  let fmt = null;
  /** @type {{ offset: number, size: number } | null} */
  let data = null;

  while (offset + 8 <= buffer.length) {
    const id = buffer.subarray(offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (body + size > buffer.length) {
      return { ok: false, reason: 'WAV is truncated (chunk extends past end of file)' };
    }
    if (id.equals(FMT)) {
      if (size < 16) return { ok: false, reason: 'fmt chunk is too short' };
      const audioFormat = buffer.readUInt16LE(body);
      const channels = buffer.readUInt16LE(body + 2);
      const sampleRate = buffer.readUInt32LE(body + 4);
      const bitsPerSample = buffer.readUInt16LE(body + 14);
      const blockAlign = buffer.readUInt16LE(body + 12);
      fmt = { audioFormat, channels, sampleRate, bitsPerSample, blockAlign };
    } else if (id.equals(DATA)) {
      data = { offset: body, size };
    }
    // Chunks are word-aligned.
    offset = body + size + (size % 2);
  }

  if (fmt === null) return { ok: false, reason: 'WAV has no fmt chunk' };
  if (data === null) return { ok: false, reason: 'WAV has no data chunk' };
  if (fmt.audioFormat !== WAV_FORMAT_PCM) {
    return { ok: false, reason: `unsupported WAV format tag ${fmt.audioFormat}; only PCM (1) is accepted` };
  }
  if (fmt.bitsPerSample !== 16) {
    return { ok: false, reason: `unsupported bitsPerSample ${fmt.bitsPerSample}; only 16-bit PCM is accepted` };
  }
  if (fmt.channels !== 1 && fmt.channels !== 2) {
    return { ok: false, reason: `unsupported channel count ${fmt.channels}; only mono or stereo is accepted` };
  }
  if (fmt.sampleRate < 8000 || fmt.sampleRate > 192000) {
    return { ok: false, reason: `unsupported sample rate ${fmt.sampleRate}` };
  }
  const expectedAlign = fmt.channels * (fmt.bitsPerSample / 8);
  if (fmt.blockAlign !== expectedAlign) {
    return { ok: false, reason: 'WAV blockAlign does not match channels and sample width' };
  }
  if (data.size % fmt.blockAlign !== 0) {
    return { ok: false, reason: 'WAV data size is not a whole number of frames' };
  }

  const durationSamples = data.size / fmt.blockAlign;
  if (durationSamples === 0) return { ok: false, reason: 'WAV has no samples' };

  // Exact tick conversion when samples × 600 is divisible by sampleRate; otherwise
  // snap down to the last whole project frame so preview never invents partial frames.
  const exactNumerator = durationSamples * TICKS_PER_SECOND;
  let durationTicks;
  if (exactNumerator % fmt.sampleRate === 0) {
    durationTicks = exactNumerator / fmt.sampleRate;
  } else {
    durationTicks = Math.floor(exactNumerator / fmt.sampleRate);
  }
  durationTicks = Math.floor(durationTicks / TICKS_PER_FRAME) * TICKS_PER_FRAME;
  if (durationTicks < TICKS_PER_FRAME) {
    return { ok: false, reason: 'WAV is shorter than one project frame' };
  }

  return {
    ok: true,
    info: {
      sampleRate: fmt.sampleRate,
      channels: fmt.channels,
      bitsPerSample: fmt.bitsPerSample,
      durationSamples,
      durationTicks,
      dataOffset: data.offset,
      dataBytes: data.size,
    },
  };
}

/**
 * Project tick → PCM sample index for synced preview.
 * @param {number} ticks
 * @param {number} sampleRate
 */
export function ticksToSample(ticks, sampleRate) {
  if (!Number.isInteger(ticks) || ticks < 0) {
    throw new RangeError(`ticks must be a non-negative integer, got ${String(ticks)}`);
  }
  if (!Number.isInteger(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`sampleRate must be a positive integer, got ${String(sampleRate)}`);
  }
  return Math.floor((ticks * sampleRate) / TICKS_PER_SECOND);
}

/**
 * Build a tiny PCM WAV for fixtures and tests.
 * @param {{ sampleRate?: number, channels?: number, durationTicks: number }} options
 * @returns {Buffer}
 */
export function buildPcmWav(options) {
  const sampleRate = options.sampleRate ?? 44100;
  const channels = options.channels ?? 1;
  const bitsPerSample = 16;
  const durationTicks = options.durationTicks;
  if (!Number.isInteger(durationTicks) || durationTicks <= 0 || durationTicks % TICKS_PER_FRAME !== 0) {
    throw new RangeError('durationTicks must be a positive multiple of one frame');
  }
  if ((durationTicks * sampleRate) % TICKS_PER_SECOND !== 0) {
    throw new RangeError(`durationTicks ${durationTicks} does not convert to a whole sample count at ${sampleRate} Hz`);
  }
  const durationSamples = (durationTicks * sampleRate) / TICKS_PER_SECOND;
  const blockAlign = channels * (bitsPerSample / 8);
  const dataBytes = durationSamples * blockAlign;
  const buffer = Buffer.alloc(44 + dataBytes);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(WAV_FORMAT_PCM, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * blockAlign, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataBytes, 40);
  // Silent PCM; amplitude is irrelevant for timing tests.
  return buffer;
}
