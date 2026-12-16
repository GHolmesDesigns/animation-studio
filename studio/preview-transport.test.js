import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isPlaybackShortcut, previewAudioUrl, PreviewAudioClock, PreviewFrameQueue, PreviewPlayback,
} from './preview-transport.js';

const flush = () => new Promise((resolve) => setImmediate(resolve));

function media() {
  return {
    src: '', currentTime: 0, paused: true, ended: false, loop: false, plays: 0, seeks: [],
    listeners: new Map(),
    addEventListener(type, fn) { this.listeners.set(type, fn); },
    removeEventListener(type) { this.listeners.delete(type); },
    play() { this.plays++; this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
  };
}

test('narration clocks real time through slow pictures without seeking or restarting sound', async () => {
  let ms = 0;
  const voice = media();
  const writes = [];
  let position = 0;
  Object.defineProperty(voice, 'currentTime', {
    get: () => position,
    set: (value) => { writes.push(value); position = value; },
  });
  const clock = new PreviewAudioClock({ now: () => ms, onStatus() {} });
  const frames = [];
  let scheduled;
  const player = new PreviewPlayback({
    clock, schedule(fn) { scheduled = fn; return 1; }, cancel() { scheduled = null; },
    onFrame(frame, playing) { frames.push({ frame, playing }); },
  });
  player.play(0, 1710, { voice: { element: voice, src: 'voice', duration: 57 } });
  await flush();
  for (let i = 1; i <= 100; i++) {
    ms = i * 100;
    position = i / 10;
    scheduled();
  }
  assert.equal(frames.at(-1).frame, 300);
  assert.equal(voice.plays, 1);
  assert.deepEqual(writes, [0]);
  player.pause();
  assert.deepEqual(frames.at(-1), { frame: 300, playing: false });
  assert.equal(voice.paused, true);
  assert.deepEqual(writes, [0], 'pausing does not rewind the audio');
});

test('playback skips a frame that is still being prepared and continues at the next frame', async () => {
  const displayed = [];
  const errors = [];
  const queue = new PreviewFrameQueue({
    async load(frame) { return frame === 4 ? null : `frame-${frame}`; },
    display(image, frame) { displayed.push([image, frame]); },
    onError() { errors.push(true); },
  });
  queue.request(4);
  await flush();
  assert.deepEqual(displayed, []);
  assert.deepEqual(errors, []);
  queue.request(5);
  await flush();
  assert.deepEqual(displayed, [['frame-5', 5]]);
});

test('music clocks playback across a loop and unavailable sound falls back to elapsed time', async () => {
  let ms = 0;
  const statuses = [];
  const music = media();
  const clock = new PreviewAudioClock({ now: () => ms, onStatus: (s) => statuses.push(s) });
  clock.start(2.5, { music: { element: music, src: 'music', duration: 3, loop: true } });
  await flush();
  assert.equal(music.currentTime, 2.5);
  ms = 400; music.currentTime = 2.9;
  assert.equal(clock.read(), 2.9);
  ms = 700; music.currentTime = 0.2;
  assert.equal(clock.read(), 3.2);
  clock.stop();
  const blocked = media();
  blocked.play = () => Promise.reject(new Error('Blocked'));
  clock.start(5, { voice: { element: blocked, src: 'voice', duration: 57 } });
  await flush();
  ms += 2000;
  assert.equal(clock.read(), 7);
  assert.match(statuses.at(-1), /sound is unavailable/i);
  clock.stop();
});

test('a background tab accounts for multiple music loops and a finished narration', async () => {
  let ms = 0;
  const clock = new PreviewAudioClock({ now: () => ms, onStatus() {} });
  const music = media();
  clock.start(0, { music: { element: music, src: 'music', duration: 3, loop: true } });
  await flush();
  ms = 10200; music.currentTime = 1.2;
  assert.ok(Math.abs(clock.read() - 10.2) < 0.001);
  clock.stop();
  const voice = media();
  clock.start(0, { voice: { element: voice, src: 'voice', duration: 3 } });
  await flush();
  ms += 1000; voice.currentTime = 1;
  assert.equal(clock.read(), 1);
  ms += 4000; voice.currentTime = 3; voice.ended = true; voice.paused = true;
  assert.equal(clock.read(), 5);
  clock.stop();
});

test('one slow request stays open and playback skips ahead to the latest frame', async () => {
  const pending = [];
  const shown = [];
  let open = 0;
  let peak = 0;
  const queue = new PreviewFrameQueue({
    load(frame) {
      open++; peak = Math.max(peak, open);
      return new Promise((resolve) => pending.push(() => { open--; resolve(frame); }));
    },
    display(image, frame) { shown.push([image, frame]); },
  });
  queue.request(0);
  await flush();
  for (let frame = 1; frame <= 60; frame++) queue.request(frame);
  pending.shift()();
  await flush();
  assert.deepEqual(shown, [[0, 0]]);
  assert.equal(pending.length, 1);
  pending.shift()();
  await flush();
  assert.deepEqual(shown, [[0, 0], [60, 60]]);
  assert.equal(peak, 1);
});

test('a late or failed response cannot replace the exact paused or stepped picture', async () => {
  const pending = [];
  const shown = [];
  let errors = 0;
  const queue = new PreviewFrameQueue({
    load(frame) { return new Promise((resolve, reject) => pending.push({ frame, resolve, reject })); },
    display(image) { shown.push(image); },
    onError() { errors++; },
  });
  queue.request(10);
  await flush();
  const paused = queue.seek(25);
  const stepped = queue.seek(26);
  assert.equal(await paused, false);
  pending.shift().resolve('old frame');
  await flush();
  assert.equal(pending[0].frame, 26);
  pending.shift().reject(new Error('Network failed'));
  assert.equal(await stepped, false);
  await flush();
  assert.deepEqual(shown, []);
  assert.equal(errors, 1);
  const retry = queue.seek(26);
  await flush();
  pending.shift().resolve('exact frame');
  assert.equal(await retry, true);
  assert.deepEqual(shown, ['exact frame']);
});

test('play restarts at the end and stops on the last exact frame without saving', () => {
  let ms = 0;
  let scheduled;
  const frames = [];
  const player = new PreviewPlayback({
    clock: new PreviewAudioClock({ now: () => ms, onStatus() {} }),
    schedule(fn) { scheduled = fn; return 1; }, cancel() { scheduled = null; },
    onFrame(frame, playing) { frames.push({ frame, playing }); },
  });
  player.play(29, 30, {});
  assert.deepEqual(frames[0], { frame: 0, playing: true });
  ms = 1000;
  scheduled();
  assert.deepEqual(frames.at(-1), { frame: 29, playing: false });
  assert.equal(player.playing, false);
});

test('Space leaves text fields and dialogs alone and ignores modified shortcuts', () => {
  const event = { code: 'Space', target: { closest: () => null } };
  assert.equal(isPlaybackShortcut(event), true);
  assert.equal(isPlaybackShortcut({ ...event, target: { closest: () => ({}) } }), false);
  assert.equal(isPlaybackShortcut({ ...event, ctrlKey: true }), false);
});

test('a delayed voice seek holds the playhead at the requested word until media starts', async () => {
  let ms = 0, start;
  const voice = media();
  voice.play = () => new Promise((resolve) => { start = () => { voice.paused = false; resolve(); }; });
  const clock = new PreviewAudioClock({ now: () => ms, onStatus() {} });
  clock.start(0.7, { voice: { element: voice, src: 'voice', duration: 60 } });
  ms = 700;
  assert.equal(clock.read(), 0.7, 'Loading audio must not advance the word clock');
  start();
  await flush();
  voice.currentTime = 0.9;
  ms = 900;
  assert.equal(clock.read(), 0.9, 'The playhead follows the spoken audio without adding load time');
  clock.stop();
});

test('a fresh audio source waits for metadata and its seek before playing a linked word', async () => {
  const voice = media();
  voice.readyState = 0;
  voice.seeking = false;
  let position = 0;
  Object.defineProperty(voice, 'currentTime', {
    get: () => position,
    set(value) { if (voice.readyState >= 1) { position = value; voice.seeking = true; } },
  });
  const clock = new PreviewAudioClock({ now: () => 0, onStatus() {} });
  clock.start(0.7, { voice: { element: voice, src: 'voice', duration: 60 } });
  assert.equal(voice.plays, 0, 'Sound must not play from zero while metadata is loading');
  voice.readyState = 1;
  voice.listeners.get('loadedmetadata')?.();
  assert.equal(voice.currentTime, 0.7, 'The requested word is sought after metadata');
  assert.equal(voice.plays, 0, 'Sound must wait for the seek to finish');
  voice.seeking = false;
  voice.listeners.get('seeked')?.();
  await flush();
  assert.equal(voice.plays, 1);
  assert.equal(clock.read(), 0.7);
  clock.stop();
});


test('replacing either saved sound changes its preview source without changing the project path', () => {
  for (const track of ['narration', 'music']) {
    const source = (hash) => previewAudioUrl('/api/projects/cut', track, hash, 'http://localhost:3847/studio');
    assert.equal(new URL(source('old')).pathname, '/api/projects/cut/' + track + '/audio');
    assert.equal(new URL(source('new')).searchParams.get('sha256'), 'new');
    assert.notEqual(source('old'), source('new'));
    assert.equal(source('new'), source('new'));
  }
});


test('Space activates focused controls instead of toggling playback', () => {
  for (const control of ['button', 'summary', '[role="button"]', 'a[href]']) {
    const target = { closest: (selector) => selector.split(',').some((part) => part.trim() === control) ? {} : null };
    assert.equal(isPlaybackShortcut({ code: 'Space', target }), false, control + ' must keep Space');
  }
  assert.equal(isPlaybackShortcut({ code: 'Space', target: { closest: () => null } }), true, 'Space on the page still plays');
});
