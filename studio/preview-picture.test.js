import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PreviewFrameQueue } from './preview-transport.js';
import { layerFinishedFrame, sceneFinishedBoundaryFrame } from './scene-timing.js';
import { hidePreviewPicture, previewClockMaximum, previewPreparationProgress, updatePreviewPictureStatus } from './preview-picture.js';

const flush = () => new Promise((resolve) => setImmediate(resolve));

test('a seek or save marks the previous picture until the exact replacement is displayed', async () => {
  const pending = [];
  const states = [];
  const shown = [];
  const queue = new PreviewFrameQueue({
    load(frame) { return new Promise((resolve) => pending.push({ frame, resolve })); },
    display(image, frame) { shown.push([image, frame]); },
    onPictureState(state) { states.push(state); },
  });
  const first = queue.seek(2);
  await flush();
  pending.shift().resolve('first');
  await first;
  assert.deepEqual(states.at(-1), { desired: 2, displayed: 2, updating: false });
  const oldSeek = queue.seek(9);
  assert.deepEqual(states.at(-1), { desired: 9, displayed: 2, updating: true });
  await flush();
  const newest = queue.seek(12);
  assert.equal(await oldSeek, false);
  pending.shift().resolve('late');
  await flush();
  assert.deepEqual(shown, [['first', 2]]);
  assert.deepEqual(states.at(-1), { desired: 12, displayed: 2, updating: true });
  assert.equal(pending[0].frame, 12);
  pending.shift().resolve('newest');
  assert.equal(await newest, true);
  assert.deepEqual(states.at(-1), { desired: 12, displayed: 12, updating: false });
  const saved = queue.seek(12, true);
  assert.equal(states.at(-1).updating, true, 'Saving invalidates the same time as well');
  await flush();
  pending.shift().resolve('saved');
  assert.equal(await saved, true);
  assert.deepEqual(shown.at(-1), ['saved', 12]);
});

test('a seek during image decoding cannot display or clear the mark for the older picture', async () => {
  const decoding = [];
  const shown = [];
  const states = [];
  const queue = new PreviewFrameQueue({
    async load(frame) { return frame; },
    async display(image, frame, valid) {
      await new Promise((resolve) => decoding.push(resolve));
      if (!valid()) return false;
      shown.push([image, frame]);
      return true;
    },
    onPictureState(state) { states.push(state); },
  });
  const first = queue.seek(5);
  await flush();
  const second = queue.seek(20);
  assert.equal(await first, false);
  decoding.shift()();
  await flush();
  assert.deepEqual(shown, []);
  assert.equal(states.at(-1).updating, true);
  decoding.shift()();
  assert.equal(await second, true);
  assert.deepEqual(shown, [[20, 20]]);
  assert.deepEqual(states.at(-1), { desired: 20, displayed: 20, updating: false });
});

test('a newer seek can finish before an uncooperative older renderer', async () => {
  const pending = [];
  const shown = [];
  const states = [];
  const queue = new PreviewFrameQueue({
    load(frame, signal) { return new Promise((resolve) => pending.push({ frame, signal, resolve })); },
    display(image, frame) { shown.push([image, frame]); },
    onPictureState(state) { states.push(state); },
  });
  const first = queue.seek(3);
  await flush();
  const second = queue.seek(14);
  await flush();
  assert.equal(await first, false);
  assert.equal(pending[0].signal.aborted, true, 'Cancel superseded work when possible');
  assert.deepEqual(pending.map((request) => request.frame), [3, 14]);
  pending[1].resolve('new');
  assert.equal(await second, true);
  pending[0].resolve('late');
  await flush();
  assert.deepEqual(shown, [['new', 14]]);
  assert.deepEqual(states.at(-1), { desired: 14, displayed: 14, updating: false });
});

test('a save immediately marks the same time stale and ignores pre-save pictures', async () => {
  const pending = [];
  const states = [];
  const shown = [];
  const queue = new PreviewFrameQueue({
    load(frame) { return new Promise((resolve) => pending.push({ frame, resolve })); },
    display(image) { shown.push(image); },
    onPictureState(state) { states.push(state); },
  });
  const initial = queue.seek(8);
  await flush();
  pending.shift().resolve('before save');
  await initial;
  queue.request(9);
  await flush();
  queue.invalidate();
  assert.equal(states.at(-1).updating, true, 'Invalidate synchronously when the save is applied');
  const saved = queue.seek(8);
  await flush();
  pending[0].resolve('old in-flight frame');
  await flush();
  assert.deepEqual(shown, ['before save']);
  assert.equal(states.at(-1).updating, true);
  pending[1].resolve('after save');
  assert.equal(await saved, true);
  assert.deepEqual(shown, ['before save', 'after save']);
  assert.equal(states.at(-1).updating, false);
});

test('repeated playback updates leave the accessible indicator unchanged', () => {
  let updating = false;
  let writes = 0;
  const stage = { classList: {
    contains: () => updating,
    toggle(_, value) { updating = value; writes++; },
  } };
  let hidden = true, text = '', live = null;
  const indicator = {
    get hidden() { return hidden; }, set hidden(value) { hidden = value; writes++; },
    get textContent() { return text; }, set textContent(value) { text = value; writes++; },
    getAttribute() { return live; }, setAttribute(_, value) { live = value; writes++; },
  };
  updatePreviewPictureStatus(stage, indicator, true, true);
  const before = writes;
  for (let i = 0; i < 100; i++) updatePreviewPictureStatus(stage, indicator, true, true);
  assert.equal(writes, before);
  assert.equal(live, 'off');
  updatePreviewPictureStatus(stage, indicator, false, false);
  assert.equal(hidden, true);
  assert.equal(updating, false);
  assert.equal(live, 'polite');
});

test('clearing an empty project cancels pending pictures and clears the displayed state', async () => {
  const pending = [];
  const states = [];
  const shown = [];
  const queue = new PreviewFrameQueue({
    load(frame) { return new Promise((resolve) => pending.push({ frame, resolve })); },
    display(image) { shown.push(image); },
    onPictureState(state) { states.push(state); },
  });
  const first = queue.seek(1);
  await flush();
  queue.clear();
  assert.equal(await first, false);
  pending[0].resolve('old picture');
  await flush();
  assert.deepEqual(shown, []);
  assert.deepEqual(states.at(-1), { desired: null, displayed: null, updating: false });
  const image = { hidden: false, src: 'old', removeAttribute(name) { delete this[name]; } };
  hidePreviewPicture(image);
  assert.equal(image.hidden, true);
  assert.equal(image.src, undefined, 'An empty project cannot keep the old picture');
});

test('layer selection seeks to the first complete drawing frame within the scene', () => {
  const scene = {
    cueTicks: 200, cueFrames: 10, durationTicks: 400,
    layers: [{ id: 'ink' }, { id: 'still' }, { id: 'end' }],
    objectCues: [
      { layerId: 'ink', cueTicks: 40, drawEndTicks: 125 },
      { layerId: 'still', visibleFromTicks: 60 },
      { layerId: 'end', drawEndTicks: 400 },
    ],
  };
  assert.equal(layerFinishedFrame(scene, 'ink'), 17);
  assert.equal(layerFinishedFrame(scene, 'still'), 13);
  assert.equal(sceneFinishedBoundaryFrame(scene), 30, 'The finished picture is at the exclusive boundary');
  assert.equal(layerFinishedFrame(scene, 'end'), 30, 'The final drawing uses the completed boundary');
  assert.equal(layerFinishedFrame(scene, 'missing'), null);
  assert.equal(layerFinishedFrame({ ...scene, durationTicks: 0 }, 'ink'), null);
  assert.equal(sceneFinishedBoundaryFrame({ ...scene, durationTicks: 0 }), null);
});

test('an intermediate scene boundary does not extend the project clock range', () => {
  assert.equal(previewClockMaximum(180, 60, true), 179);
  assert.equal(previewClockMaximum(180, 180, true), 180);
  assert.equal(previewClockMaximum(180, 180, false), 179);
  assert.equal(previewClockMaximum(0, 0, false), 0);
});

test('playback without progress headers leaves the last polled progress intact', () => {
  let progress = { ready: 7, total: 12 };
  for (const headers of [new Headers(), new Headers({ 'X-Preview-Ready': '8' }),
    new Headers({ 'X-Preview-Ready': 'bad', 'X-Preview-Total': '12' })]) {
    const update = previewPreparationProgress(headers);
    if (update) progress = update;
    assert.deepEqual(progress, { ready: 7, total: 12 });
  }
  const scrub = previewPreparationProgress(new Headers({ 'X-Preview-Ready': '0', 'X-Preview-Total': '12' }));
  assert.deepEqual(scrub, { ready: 0, total: 12 }, 'scrub headers still update progress');
});
