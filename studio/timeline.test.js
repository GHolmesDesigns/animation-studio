import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sceneTimingView } from './scene-timing.js';
import {
  barGeometry, buildTimelineModel, clampScale, fitScale, frameToPosition, positionToFrame,
  renderTimeline, resetTimeline, rulerMarks, setTimelinePlayhead, revealTimelineFrame, TIMELINE_LABEL_WIDTH,
} from './timeline.js';

const FRAME = 20;
const SECOND = 600;
function project(seconds = 57, count = 6) {
  return sceneTimingView({
    durationFrames: seconds * 30, durationTicks: seconds * SECOND,
    scenes: Array.from({ length: count }, (_, i) => ({
      id: 'scn_' + (i + 1), name: 'Scene ' + (i + 1), order: i,
      cueTicks: Math.round(seconds * SECOND / count / FRAME) * FRAME * i,
      durationTicks: Math.round(seconds * SECOND / count / FRAME) * FRAME,
      holdTicks: 0,
      drawingOrder: ['lyr_b', 'lyr_a'],
      objectCues: [
        { layerId: 'lyr_a', name: 'Outline', cueTicks: SECOND, drawEndTicks: 3 * SECOND },
        { layerId: 'lyr_b', name: 'Title', cueTicks: 0, drawEndTicks: 0 },
      ],
    })),
  });
}
function fakeDocument() {
  const ids = new Map();
  const docListeners = {};
  function createElement(tag) {
    const attrs = {};
    const listeners = {};
    const style = { setProperty(k, v) { this[k] = v; } };
    let id = '';
    const el = {
      tag, style, children: [], attrs, scrollLeft: 0, clientWidth: 914,
      get id() { return id; },
      set id(v) { id = v; ids.set(v, el); },
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return attrs[k] ?? null; },
      append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = nodes; },
      addEventListener(k, fn) { (listeners[k] ??= []).push(fn); },
      getBoundingClientRect() { return { left: 0, width: 800 }; },
      setPointerCapture() {},
      closest() { return null; },
      focus() { doc.activeElement = el; },
      fire(k, data = {}) { for (const fn of listeners[k] ?? []) fn({ target: el, preventDefault() {}, ...data }); },
    };
    return el;
  }
  const doc = { createElement, getElementById: (id) => ids.get(id) ?? null,
    addEventListener(k, fn) { docListeners[k] = fn; }, docListeners, activeElement: null };
  const root = createElement('div');
  root.id = 'timeline';
  return { doc, root };
}
function walk(el) { return [el, ...el.children.flatMap(walk)]; }
function mount(view, selection = 'scn_1') {
  const { doc, root } = fakeDocument();
  const seeks = [];
  const scenes = [];
  renderTimeline(doc, root, view, selection, 0, {
    onSeek: (frame) => seeks.push(frame), onSelectScene: (id) => scenes.push(id),
  });
  return { doc, root, seeks, scenes };
}

test('the whole video fits the viewport for short, ordinary and long projects', () => {
  for (const duration of [6, 57, 1440]) {
    const { root } = mount(project(duration));
    const content = walk(root).find((el) => el.className === 'timeline-content');
    assert.equal(content.style.width, '912px');
    assert.equal(fitScale(duration * 30, 800) * duration, 800);
    assert.equal(TIMELINE_LABEL_WIDTH, 112);
  }
});

test('ruler marks use clock times and stay separated across the zoom range', () => {
  for (const duration of [6, 57, 1440]) {
    const fit = fitScale(duration * 30, 800);
    for (const scale of [fit, Math.max(fit, 10), Math.max(fit, 80), Math.max(fit, 160)]) {
      const marks = rulerMarks(duration * 30, scale);
      assert.ok(marks.length > 0);
      for (let i = 0; i < marks.length; i += 1) {
        assert.match(marks[i].label, /^\d+:\d{2}$/);
        if (i) assert.ok(marks[i].x - marks[i - 1].x >= marks[i - 1].label.length * 8 + 8);
      }
    }
  }
});

test('time and position round trip at frame boundaries and zoom stays bounded', () => {
  for (const scale of [0.5, 12, 160]) {
    for (const frame of [0, 1, 29, 30, 1723]) {
      assert.equal(positionToFrame(frameToPosition(frame, scale), scale, 1724), frame);
    }
    assert.equal(positionToFrame(-100, scale, 1724), 0);
    assert.equal(positionToFrame(1e6, scale, 1724), 1723);
  }
  assert.equal(clampScale(0, 4), 4);
  assert.equal(clampScale(1000, 4, 160), 160);
  assert.deepEqual(barGeometry(30, 0, 2, 100), { x: 2, width: 6 });
});

test('scene blocks end at the next start and overlaps are identified without altering saved time', () => {
  const view = project();
  view.scenes[1].cueFrames = 100;
  view.scenes[1].cueTicks = 100 * FRAME;
  const before = structuredClone(view);
  const model = buildTimelineModel(view, 'scn_4');
  assert.equal(model.scenes[0].end, 100);
  assert.equal(model.scenes[1].end, view.scenes[2].cueFrames);
  assert.equal(model.scenes[0].overlap, true);
  assert.equal(model.scenes[1].overlap, true);
  assert.equal(model.scenes[3].selected, true);
  assert.deepEqual(model.layers.map((l) => l.id), ['lyr_b', 'lyr_a']);
  assert.equal(model.layers[1].start, view.scenes[3].cueFrames + 30);
  assert.equal(model.layers[1].length, 60);
  assert.deepEqual(view, before);
});

test('selecting a scene or layer and zooming do not write or move the playhead', () => {
  const view = project();
  const before = structuredClone(view);
  const { doc, root, seeks, scenes } = mount(view, 'scn_4');
  const scene = doc.getElementById('timeline-scene-scn_4');
  assert.equal(scene.getAttribute('aria-pressed'), 'true');
  assert.match(scene.getAttribute('aria-label'), /Scene 4, starts .*length/);
  scene.fire('click');
  assert.deepEqual(scenes, ['scn_4']);
  const layer = doc.getElementById('timeline-layer-lyr_a');
  assert.match(layer.getAttribute('aria-label'), /Outline, starts .*length/);
  layer.fire('click');
  assert.equal(doc.getElementById('timeline-layer-lyr_a').getAttribute('aria-pressed'), 'true');
  doc.getElementById('timeline-zoom-in').fire('click');
  doc.getElementById('timeline-scene-zoom').fire('click');
  doc.docListeners.keydown({ key: '!', shiftKey: true, preventDefault() {} });
  doc.getElementById('timeline-whole').fire('click');
  assert.deepEqual(seeks, []);
  assert.deepEqual(view, before);
  assert.equal(walk(root).some((el) => el.className === 'timeline-handle'), false);
});

test('ruler and empty rows scrub while playback updates and follows the one playhead', () => {
  const { doc, root, seeks } = mount(project());
  const ruler = doc.getElementById('timeline-playhead');
  ruler.fire('pointerdown', { button: 0, pointerId: 3, clientX: 400 });
  ruler.fire('pointermove', { pointerId: 3, clientX: 200 });
  ruler.fire('pointerup', { pointerId: 3, clientX: 200 });
  ruler.fire('keydown', { key: 'End' });
  assert.equal(seeks.length, 4);
  assert.equal(seeks[3], 57 * 30 - 1);
  doc.getElementById('timeline-zoom-in').fire('click');
  const scroll = walk(root).find((el) => el.className === 'timeline-scroll');
  setTimelinePlayhead(doc, 1600, true);
  assert.ok(scroll.scrollLeft > 0);
  assert.equal(doc.getElementById('timeline-playhead').getAttribute('aria-valuetext'), '0:53.33');
  revealTimelineFrame(root, 0);
  assert.equal(scroll.scrollLeft, 0);
});

test('empty projects and scenes explain the next action', () => {
  const empty = mount(sceneTimingView({ durationFrames: 0, scenes: [] }));
  assert.match(walk(empty.root).map((el) => el.textContent).join(' '), /Add a scene in Compose/);
  const view = project(6, 1);
  view.scenes[0].objectCues = [];
  const scene = mount(view);
  assert.match(walk(scene.root).map((el) => el.textContent).join(' '), /Add artwork or text/);
});

test('Animate routes scene choice to the picture and leaves edits in number fields', () => {
  const js = readFileSync(new URL('./studio.js', import.meta.url), 'utf8');
  const timeline = readFileSync(new URL('./timeline.js', import.meta.url), 'utf8');
  assert.match(js, /function chooseAnimateScene[\s\S]*?void showFrame\(frame\)/);
  assert.match(js, /setTimelinePlayhead\(document, frame, playing\)/);
  assert.doesNotMatch(timeline, /\bfetch\s*\(/);
});

test('opening another project starts at whole-video zoom and clears layer selection', () => {
  const view = project();
  const { doc, root } = mount(view);
  doc.getElementById('timeline-layer-lyr_a').fire('click');
  doc.getElementById('timeline-zoom-in').fire('click');
  resetTimeline(root);
  assert.equal(root.children.length, 0);
  renderTimeline(doc, root, view, 'scn_1', 0, { onSeek() {}, onSelectScene() {} });
  assert.equal(walk(root).find((el) => el.className === 'timeline-content').style.width, '912px');
  assert.equal(doc.getElementById('timeline-layer-lyr_a').getAttribute('aria-pressed'), 'false');
});
