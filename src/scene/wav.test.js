import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPcmWav, readWavHeader, ticksToSample } from './wav.js';
import { TICKS_PER_FRAME, TICKS_PER_SECOND } from './timeline.js';

test('PCM WAV fixture reports duration in whole project frames', () => {
  const durationTicks = 60 * TICKS_PER_FRAME; // 2 seconds at 30 fps
  const wav = buildPcmWav({ durationTicks, sampleRate: 44100, channels: 2 });
  const header = readWavHeader(wav);
  assert.equal(header.ok, true, header.ok ? '' : header.reason);
  assert.equal(header.info.sampleRate, 44100);
  assert.equal(header.info.channels, 2);
  assert.equal(header.info.bitsPerSample, 16);
  assert.equal(header.info.durationTicks, durationTicks);
  assert.equal(header.info.durationSamples, (durationTicks * 44100) / TICKS_PER_SECOND);
});

test('unsupported and truncated audio is refused with a clear reason', () => {
  assert.equal(readWavHeader(Buffer.from('not a wav')).ok, false);

  const pcm = buildPcmWav({ durationTicks: 20 * TICKS_PER_FRAME });
  const truncated = pcm.subarray(0, 40);
  assert.equal(readWavHeader(truncated).ok, false);

  const floatTag = Buffer.from(pcm);
  floatTag.writeUInt16LE(3, 20); // IEEE float
  const refused = readWavHeader(floatTag);
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /PCM/);
});

test('ticksToSample locks the playhead to the narration clock', () => {
  assert.equal(ticksToSample(0, 44100), 0);
  assert.equal(ticksToSample(600, 44100), 44100);
  assert.equal(ticksToSample(20, 44100), Math.floor((20 * 44100) / 600));
});
