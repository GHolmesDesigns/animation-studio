import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWaveformLoader, layoutVoiceWords, musicTrackTiming, sceneWordOverlaps, waveformPath } from './timeline-audio.js';

const words = [
  { index: 0, text: 'First', startTicks: 0 },
  { index: 1, text: 'small', startTicks: 60 },
  { index: 2, text: 'word', startTicks: 600 },
  { index: 3, text: 'ends', startTicks: 1200 },
];
const scenes = [{ cueTicks: 0, phrase: 'First small' }, { cueTicks: 600, phrase: 'word ends' }];
const measure = (text) => text.length * 6;

test('spoken labels retain their audio times and omit overlapping neighbors at both zoom levels', () => {
  const close = layoutVoiceWords(words, scenes, 'scene', 100, 500, measure);
  assert.deepEqual(close.map((w) => [w.index, w.ticks, w.x]), [[0, 0, 0], [2, 600, 100], [3, 1200, 200]]);
  const wide = layoutVoiceWords(words, scenes, 'custom', 24, 100, measure);
  assert.deepEqual(wide.map((w) => w.index), [0, 3]);
  for (const labels of [close, wide]) for (let i = 1; i < labels.length; i += 1) {
    assert.ok(labels[i].x >= labels[i - 1].x + labels[i - 1].width + 4);
  }
  const whole = layoutVoiceWords(words, scenes, 'whole', 100, 500, measure);
  assert.deepEqual(whole.map((w) => [w.text, w.ticks]), [['First small', 0], ['word ends', 600]]);
});

test('a five-second music source repeats to the video end and fades over the mix duration', () => {
  assert.deepEqual(musicTrackTiming(3000, 12600, 900), { repeats: 5, fadeStartTicks: 11700, fadeTicks: 900 });
  assert.deepEqual(musicTrackTiming(3000, 600, 900), { repeats: 1, fadeStartTicks: 0, fadeTicks: 600 });
  assert.equal(waveformPath([0, 32768, 0, 16384], 600, 4, 4, 28),
    'M0 13.5v1.0M1 1.0v26.0M2 13.5v1.0M3 7.5v13.0');
});

test('waveforms are cached by saved content and stale replacements are refused', async () => {
  const requests = [];
  const loader = createWaveformLoader(async (path) => {
    requests.push(path);
    return new Response(JSON.stringify({ ok: true, sha256: 'new', durationTicks: 600, peaks: [0, 100] }));
  });
  await assert.rejects(loader.load('cut', 'voice', 'old'), /could not be loaded/);
  const fresh = await loader.load('cut', 'voice', 'new');
  assert.deepEqual(fresh.peaks, [0, 100]);
  assert.equal(await loader.load('cut', 'voice', 'new'), fresh);
  assert.deepEqual(requests, ['/api/projects/cut/audio-waveform/voice', '/api/projects/cut/audio-waveform/voice']);
});


test('transcriber markers and punctuation are never offered as spoken timeline words', () => {
  const marked = [
    { index: 0, text: '[MUSIC]', startTicks: 0 },
    { index: 1, text: '—', startTicks: 120 },
    { index: 2, text: 'Hello', startTicks: 600 },
    { index: 3, text: 'world', startTicks: 1200 },
  ];
  for (const mode of ['scene', 'custom', 'whole']) {
    const labels = layoutVoiceWords(marked, [{ cueTicks: 0, phrase: null }], mode, 100, 500, measure);
    assert.ok(labels.every((label) => label.index === null || label.index >= 2), mode + ' must exclude markers');
    assert.ok(labels.every((label) => !label.text.includes('[MUSIC]') && !label.text.includes('—')));
  }
});

test('saved scene starts strictly inside speech are marked on Voice without changing any times', () => {
  const words = [
    { index: 0, text: 'hello', startTicks: 100, endTicks: 300 },
    { index: 1, text: '[MUSIC]', startTicks: 300, endTicks: 500 },
    { index: 2, text: 'world', startTicks: 500, endTicks: 700 },
  ];
  const scenes = [
    { id: 'a', name: 'A', cueTicks: 100 },
    { id: 'b', name: 'B', cueTicks: 200 },
    { id: 'c', name: 'C', cueTicks: 400 },
    { id: 'd', name: 'D', cueTicks: 700 },
  ];
  const original = JSON.stringify({ words, scenes });
  assert.deepEqual(sceneWordOverlaps(words, scenes), [{ sceneId: 'b', sceneName: 'B', ticks: 200, word: 'hello' }]);
  assert.equal(JSON.stringify({ words, scenes }), original);
});
