import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sceneIsCovered, sceneTimingView } from './scene-timing.js';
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

test('only a picked word that no longer matches the layer start warns', () => {
  const view = project(6, 1);
  const scene = view.scenes[0];
  view.narration = { words: [{ index: 0, text: 'First', startTicks: scene.cueTicks }] };
  const cue = scene.objectCues[0];
  cue.anchor = { wordIndex: 0 };
  assert.equal(buildTimelineModel(view, scene.id).layers.find((layer) => layer.id === cue.layerId).warning, null);
  cue.anchorPicked = true;
  cue.anchorMoved = true;
  assert.match(buildTimelineModel(view, scene.id).layers.find((layer) => layer.id === cue.layerId).warning, /no longer starts on “First”/);
  cue.cueTicks = 0;
  assert.equal(buildTimelineModel(view, scene.id).layers.find((layer) => layer.id === cue.layerId).warning, null);
});

test('the warning offers a named keyboard button and announces a refused restore', async () => {
  const view = project(6, 1);
  const scene = view.scenes[0];
  view.narration = { words: [{ index: 0, text: 'First', startTicks: 0 }] };
  Object.assign(scene.objectCues[0], { anchor: { wordIndex: 0 }, anchorPicked: true, anchorMoved: true });
  const { doc, root } = fakeDocument();
  const calls = [];
  renderTimeline(doc, root, view, scene.id, 0, {
    onSeek() {}, onSelectScene() {},
    async onRestoreWord(...args) { calls.push(args); return { ok: false, message: 'The layer cannot move there.' }; },
  });
  const button = walk(root).find((el) => el.className === 'control timeline-word-restore');
  assert.equal(button.tag, 'button');
  assert.equal(button.getAttribute('aria-label'), 'Put Outline back on its word');
  button.fire('click');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [[scene.id, 'lyr_a', 0]]);
  const alert = walk(root).find((el) => el.getAttribute('role') === 'alert');
  assert.equal(alert.textContent, 'The layer cannot move there.');
});

test('the playhead can show a completed boundary and returns to the normal frame range', () => {
  const view = project(6, 1);
  const { doc } = mount(view);
  setTimelinePlayhead(doc, view.durationFrames, false, true);
  const ruler = doc.getElementById('timeline-playhead');
  assert.equal(ruler.getAttribute('aria-valuetext'), '0:06.00');
  assert.equal(ruler.getAttribute('aria-valuemax'), '6');
  setTimelinePlayhead(doc, view.durationFrames);
  assert.equal(ruler.getAttribute('aria-valuetext'), '0:05.97');
  assert.notEqual(ruler.getAttribute('aria-valuemax'), '6');
});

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

test('a scene block states its own length when scene starts overlap', () => {
  const view = project(600, 3);
  for (const scene of view.scenes) { scene.cueFrames = 0; scene.cueTicks = 0; }
  view.scenes[0].durationTicks = 450 * 600 + 560;
  const { doc } = mount(view);
  const block = doc.getElementById('timeline-scene-scn_1');
  assert.match(block.textContent, / · 7:30\.93$/);
  assert.match(block.getAttribute('aria-label'), /length 7:30\.93, overlaps/);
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
  assert.match(js, /function chooseAnimateScene[\s\S]*?void showFrame\(frame, sceneIsCovered\(currentTimingView, sceneId, frame\) \? sceneId : null\)/);
  assert.match(js, /setTimelinePlayhead\(document, frame, playing, previewSceneBoundary && frame === durationFrames\)/);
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

test('a short video can zoom in from its fitted width on a wide screen', () => {
  const { doc, root } = fakeDocument();
  root.clientWidth = 1512;
  renderTimeline(doc, root, project(6, 1), 'scn_1', 0, { onSeek() {}, onSelectScene() {} });
  const zoom = doc.getElementById('timeline-zoom-in');
  assert.equal(zoom.disabled, false);
  zoom.fire('click');
  const content = walk(root).find((el) => el.className === 'timeline-content');
  assert.ok(parseFloat(content.style.width) > root.clientWidth);
});

test('same-start scenes have distinct pointer targets within the Scenes track', () => {
  const view = project(6, 3);
  for (const scene of view.scenes) { scene.cueFrames = 0; scene.cueTicks = 0; }
  const { doc, root } = mount(view);
  const bars = view.scenes.map((scene) => doc.getElementById('timeline-scene-' + scene.id));
  const targets = bars.map((bar) => [parseFloat(bar.style.left), parseFloat(bar.style.top) || 4]);
  assert.equal(new Set(targets.map(String)).size, bars.length);
  assert.ok(walk(root).some((element) => element.className === 'timeline-row timeline-scenes'));
});

test('only scenes covered by a later scene need isolated inspection', () => {
  const view = project(6, 3);
  view.scenes[1].cueFrames = 0;
  assert.equal(sceneIsCovered(view, 'scn_1', 0), true);
  assert.equal(sceneIsCovered(view, 'scn_2', 0), false);
  assert.equal(sceneIsCovered(view, 'scn_1', 60), false);
  assert.equal(sceneIsCovered(view, 'missing', 0), false);
});

test('a short scene remains zoomable after choosing This scene in a long video', () => {
  const view = project(1440, 2);
  view.scenes[0].durationTicks = 6 * SECOND;
  const { doc, root } = fakeDocument();
  root.clientWidth = 1512;
  renderTimeline(doc, root, view, 'scn_1', 0, { onSeek() {}, onSelectScene() {} });
  doc.getElementById('timeline-scene-zoom').fire('click');
  assert.equal(doc.getElementById('timeline-zoom-in').disabled, false);
});

test('adjacent scene blocks stay in one row despite fractional pixel positions', () => {
  for (let width = 800; width <= 1600; width += 1) {
    const { doc, root } = fakeDocument();
    root.clientWidth = width;
    const view = project(72, 8);
    renderTimeline(doc, root, view, 'scn_1', 0, { onSeek() {}, onSelectScene() {} });
    for (const scene of view.scenes) assert.equal(doc.getElementById('timeline-scene-' + scene.id).style.top, '4px', 'width ' + width);
  }
});

test('equal cues mark both scenes even when either has no duration', () => {
  for (const durations of [[0, 600], [600, 0], [0, 0], [600, 600]]) {
    const view = project(6, 2);
    view.scenes[0].cueTicks = view.scenes[1].cueTicks = 0;
    view.scenes[0].cueFrames = view.scenes[1].cueFrames = 0;
    view.scenes[0].durationTicks = durations[0];
    view.scenes[1].durationTicks = durations[1];
    const before = structuredClone(view);
    assert.deepEqual(buildTimelineModel(view, 'scn_1').scenes.map((scene) => scene.overlap), [true, true]);
    assert.deepEqual(view, before);
  }
  const touching = project(6, 2);
  assert.deepEqual(buildTimelineModel(touching, 'scn_1').scenes.map((scene) => scene.overlap), [false, false]);
  touching.scenes[1].cueFrames -= 1;
  assert.deepEqual(buildTimelineModel(touching, 'scn_1').scenes.map((scene) => scene.overlap), [true, true]);
});

test('a controlled layer selection follows the panel and reports timeline choices', () => {
  const view = project();
  const { doc, root } = fakeDocument();
  const selected = [];
  const handlers = { onSeek() {}, onSelectScene() {}, onSelectLayer: (id) => selected.push(id), selectedLayerId: 'lyr_b' };
  renderTimeline(doc, root, view, 'scn_1', 0, handlers);
  assert.equal(doc.getElementById('timeline-layer-lyr_b').getAttribute('aria-pressed'), 'true');
  doc.getElementById('timeline-layer-lyr_a').fire('click');
  assert.deepEqual(selected, ['lyr_a']);
  renderTimeline(doc, root, view, 'scn_1', 0, { ...handlers, selectedLayerId: 'lyr_a' });
  assert.equal(doc.getElementById('timeline-layer-lyr_a').getAttribute('aria-pressed'), 'true');
  assert.equal(doc.getElementById('timeline-layer-lyr_b').getAttribute('aria-pressed'), 'false');
});

test('the end pause has a visible label at zero and selects the last scene without editing', () => {
  const view = project(57, 6);
  const before = structuredClone(view);
  const { doc, root } = fakeDocument();
  const selected = [];
  const edits = [];
  renderTimeline(doc, root, view, 'scn_1', 0, {
    onSeek() {}, onSelectScene() {}, onSelectEndPause: (id) => selected.push(id),
    onDrag: (...args) => edits.push(args),
  });
  const pause = doc.getElementById('timeline-end-pause-scn_6');
  assert.ok(pause, 'The end pause is available even when it is zero');
  assert.equal(pause.textContent, 'End pause 0 s');
  pause.fire('click');
  assert.deepEqual(selected, ['scn_6']);
  assert.deepEqual(edits, []);
  assert.deepEqual(view, before);
});
test('fresh picks and automatic pen waits do not warn without a recorded user move', () => {
  const view = project(6, 1);
  const scene = view.scenes[0];
  view.narration = { words: [{ index: 0, text: 'First', startTicks: 0 }] };
  const cue = scene.objectCues[0];
  Object.assign(cue, { anchor: { wordIndex: 0 }, anchorPicked: true });
  const warning = () => buildTimelineModel(view, scene.id).layers.find((layer) => layer.id === cue.layerId).warning;
  assert.equal(warning(), null, 'a pending pick is not a move');
  cue.anchorMatchedTicks = cue.cueTicks;
  assert.equal(warning(), null, 'a matched pen wait is not a move');
  cue.anchorMoved = true;
  assert.match(warning(), /no longer starts on “First”/);
  delete cue.anchorMoved;
  assert.equal(warning(), null, 'returning to the matched start clears the warning');
});
