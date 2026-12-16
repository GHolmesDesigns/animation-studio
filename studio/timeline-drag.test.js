import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneTimingView } from './scene-timing.js';
import { buildTimelineModel } from './timeline.js';
import { dragLabel, dragValue } from './timeline-drag.js';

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
