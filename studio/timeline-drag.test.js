import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneTimingView } from './scene-timing.js';
import { buildTimelineModel } from './timeline.js';
import { bindTimelineDrag, dragLabel, dragValue } from './timeline-drag.js';

const target = { kind: 'layer-start', sceneId: 'scn_001', layerId: 'lyr_a', value: 1200,
  min: 0, max: 3600, offset: 0, minName: 'Scene', maxName: 'Outline' };
const context = { targets: [target], frame: 60, scenes: [{ id: 'scn_001', cueTicks: 1800, durationTicks: 1800 }],
  words: [{ startTicks: 2400 }] };

test('dragging snaps to playhead, scene lines and words unless Alt is held', () => {
  for (const point of [1200, 1800, 2400, 3600]) {
    assert.equal(dragValue(target, point + 30, 60, context, false), point);
    assert.equal(dragValue(target, point + 30, 60, context, true), point + 40 > target.max ? target.max : point + 40);
  }
  assert.equal(dragValue(target, 1391, 60, context, false), 1400);
  assert.equal(dragValue(target, -100, 60, context, true), 0);
  assert.equal(dragValue(target, 4000, 60, context, true), 3600);
});

test('labels show absolute starts, lengths and the named drawing limit', () => {
  assert.equal(dragLabel(target, 1200, 1200), '0:02.00');
  const duration = { ...target, kind: 'layer-duration', offset: 1200, min: 600, minName: 'Outline' };
  assert.equal(dragLabel(duration, 900, 900), '1.5 s');
  assert.match(dragLabel(duration, 600, 400), /Outline needs at least 1 s/);
  const end = { ...target, kind: 'scene-end', offset: 1200, min: 1200 };
  assert.equal(dragLabel(end, 2400, 2400), '2 s');
  assert.match(dragLabel(end, 1200, 1000), /Scene is still drawing until 0:02.00/);
});

test('a scene end snaps in absolute time and labels its saved pause', () => {
  const end = { ...target, kind: 'scene-end', value: 6000, min: 2400, max: null, offset: 2400 };
  const nearby = { ...context, frame: 0, scenes: [], words: [{ startTicks: 6080 }] };
  assert.equal(dragValue(end, 6020, 20, nearby, false), 6080);
  assert.equal(dragLabel({ ...end, offset: 0 }, 6600, 6600), '11 s');
});

test('the end-pause edge previews and commits one frame-snapped edit on release', () => {
  const elements = new Map();
  const make = () => {
    const listeners = {};
    return { style: { cssText: '' }, textContent: '', setAttribute() {}, getAttribute() { return null; }, focus() {}, setPointerCapture() {},
      addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
      fire(type, event) { for (const fn of listeners[type] ?? []) fn({ preventDefault() {}, stopImmediatePropagation() {}, ...event }); },
      remove() {} };
  };
  const track = { append(el) { elements.set(el.id, el); }, getBoundingClientRect: () => ({ width: 500 }) };
  const pause = make();
  pause.parentElement = track;
  pause.style.left = '270px'; pause.style.width = '132px'; pause.textContent = 'End pause 1 s';
  elements.set('timeline-end-pause-scn_a', pause);
  const doc = { getElementById: (id) => elements.get(id), createElement: make, body: { append() {} } };
  const root = { ownerDocument: doc, querySelector() {} };
  const end = { kind: 'scene-end', sceneId: 'scn_a', value: 6000, min: 5400, max: null,
    offset: 5400, minName: 'Outline', maxName: '' };
  const edits = [];
  bindTimelineDrag(root, { ...context, targets: [end], scenes: [] }, 30, (...args) => edits.push(args));
  const handle = elements.get('timeline-drag-scene-end-scn_a');
  assert.ok(handle, 'A keyboard and pointer resize handle exists');
  const pointer = { button: 0, pointerId: 4, clientX: 100, clientY: 100, altKey: true };
  handle.fire('pointerdown', pointer);
  handle.fire('pointermove', { ...pointer, clientX: 130 });
  assert.equal(pause.textContent, 'End pause 2 s');
  assert.deepEqual(edits, [], 'Dragging previews without saving');
  handle.fire('pointerup', { ...pointer, clientX: 130 });
  assert.deepEqual(edits, [[end, 6600]]);
  assert.equal(pause.textContent, 'End pause 1 s', 'The preview is restored until the save returns');
  handle.fire('pointerdown', pointer);
  handle.fire('pointermove', { ...pointer, clientX: 70 });
  handle.fire('pointercancel', pointer);
  assert.equal(edits.length, 1, 'Canceled drags do not save');
  handle.fire('keydown', { key: 'ArrowRight', shiftKey: true });
  assert.deepEqual(edits[1], [end, 6600], 'Shift+Right adds one second');
  handle.fire('pointerdown', pointer);
  handle.fire('pointerup', { ...pointer, clientX: 130 });
  assert.deepEqual(edits[2], [end, 6600], 'A release after a coalesced move still saves the drag');
});

test('a pathless draw layer is shown at its actual visibility time', () => {
  const view = sceneTimingView({ durationFrames: 300, scenes: [{
    id: 'scn_a', name: 'Scene', cueTicks: 0, durationTicks: 6000,
    layers: [{ id: 'lyr_a', name: 'Still', stackIndex: 0, hasPaths: false }],
    objectCues: [{ layerId: 'lyr_a', name: 'Still', cueTicks: 1200, drawEndTicks: 0,
      visibleFromTicks: null, reveal: 'draw', anchor: null }],
  }] });
  assert.deepEqual(buildTimelineModel(view, 'scn_a').layers.map(({ start, length }) => [start, length]), [[0, 0]]);
  view.scenes[0].objectCues[0].visibleFromTicks = 2400;
  view.scenes[0].objectCues[0].drawEndTicks = 2400;
  assert.deepEqual(buildTimelineModel(view, 'scn_a').layers.map(({ start, length }) => [start, length]), [[120, 0]]);
});
