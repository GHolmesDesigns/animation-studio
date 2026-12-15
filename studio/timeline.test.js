import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSceneTimingList, sceneTimingView, TICKS_PER_FRAME } from './scene-timing.js';
import { renderObjectTiming, saveObjectTiming } from './object-timing.js';
import { saveSceneTiming } from './scene-timing.js';
import {
  buildTimelineModel,
  playheadFrame,
  renderTimeline,
  resolveTimelineDrag,
  setTimelinePlayhead,
  snapFrame,
  timelineEditAtFrame,
  timelinePixelsPerFrame,
  timelineSpanFrames,
  TIMELINE_MAX_PX_PER_FRAME,
  TIMELINE_MIN_PX_PER_FRAME,
} from './timeline.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * A small document stand-in so the timeline can be rendered without a browser.
 * @returns {any}
 */
function fakeDocument() {
  /** @type {Map<string, any>} */
  const byId = new Map();
  /** @type {any} */
  let active = null;

  /**
   * @param {string} tag
   */
  function createElement(tag) {
    /** @type {Record<string, Array<(event: any) => void>>} */
    const listeners = {};
    let id = '';
    let textContent = '';
    /** @type {any} */
    const el = {
      tag,
      children: /** @type {any[]} */ ([]),
      attrs: /** @type {Record<string, string>} */ ({}),
      className: '',
      value: '',
      hidden: false,
      htmlFor: '',
      type: '',
      min: '',
      max: '',
      step: '',
      style: /** @type {Record<string, string>} */ ({}),
      get id() {
        return id;
      },
      set id(value) {
        if (id) byId.delete(id);
        id = String(value);
        el.attrs.id = id;
        if (id) byId.set(id, el);
      },
      get textContent() {
        return textContent;
      },
      set textContent(value) {
        textContent = String(value);
      },
      /**
       * @param {string} name
       * @param {string} value
       */
      setAttribute(name, value) {
        el.attrs[name] = String(value);
        if (name === 'id') el.id = String(value);
      },
      /**
       * @param {string} name
       */
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(el.attrs, name) ? el.attrs[name] : null;
      },
      /**
       * @param {string} name
       */
      removeAttribute(name) {
        delete el.attrs[name];
      },
      /**
       * @param {...any} nodes
       */
      append(...nodes) {
        el.children.push(...nodes);
      },
      /**
       * @param {...any} nodes
       */
      replaceChildren(...nodes) {
        el.children = [...nodes];
      },
      /**
       * @param {string} type
       * @param {(event: any) => void} fn
       */
      addEventListener(type, fn) {
        (listeners[type] ??= []).push(fn);
      },
      focus() {
        active = el;
      },
      /**
       * @param {string} type
       * @param {Record<string, unknown>} [event]
       */
      dispatchPointer(type, event = {}) {
        for (const fn of listeners[type] ?? []) {
          fn({
            preventDefault() {},
            stopPropagation() {},
            ...event,
          });
        }
      },
      /**
       * @param {{ key: string }} event
       */
      dispatchKey(event) {
        let prevented = false;
        for (const fn of listeners.keydown ?? []) {
          fn({
            key: event.key,
            preventDefault() {
              prevented = true;
            },
            stopPropagation() {},
          });
        }
        return prevented;
      },
      dispatchInput() {
        for (const fn of listeners.input ?? []) fn({ preventDefault() {} });
      },
    };
    return el;
  }

  return {
    createElement,
    /**
     * @param {string} id
     */
    getElementById(id) {
      return byId.get(id) ?? null;
    },
    get activeElement() {
      return active;
    },
  };
}

/**
 * @param {any} el
 * @param {any[]} [acc]
 */
function walk(el, acc = []) {
  acc.push(el);
  for (const child of el.children ?? []) walk(child, acc);
  return acc;
}

/**
 * @param {number} frame
 * @param {number} spanFrames
 * @param {number} width
 */
function offsetForFrame(frame, spanFrames, width) {
  const max = Math.max(spanFrames - 1, 0);
  return (frame / max) * width;
}

function sampleProject() {
  return {
    folderId: 'page_cut',
    name: 'Studio fixture',
    sceneCount: 2,
    durationFrames: 40,
    durationTicks: 800,
    narration: { status: 'missing', words: /** @type {any[]} */ ([]) },
    freeze: null,
    scenes: [
      {
        id: 'scn_b',
        name: 'B',
        order: 1,
        cueTicks: 15 * TICKS_PER_FRAME,
        holdTicks: 0,
        durationTicks: 4 * TICKS_PER_FRAME,
        objectCues: [{
          layerId: 'lyr_mark',
          name: 'Mark',
          cueTicks: TICKS_PER_FRAME,
          drawDurationTicks: null,
          reveal: 'draw',
          anchor: null,
        }],
      },
      {
        id: 'scn_a',
        name: 'A',
        order: 0,
        cueTicks: 0,
        holdTicks: TICKS_PER_FRAME,
        durationTicks: 5 * TICKS_PER_FRAME,
        objectCues: [
          {
            layerId: 'lyr_mark',
            name: 'Mark',
            cueTicks: 0,
            drawDurationTicks: 7,
            reveal: 'draw',
            anchor: null,
          },
          {
            layerId: 'lyr_card',
            name: 'Card',
            cueTicks: 2 * TICKS_PER_FRAME,
            drawDurationTicks: null,
            reveal: 'draw',
            anchor: null,
          },
        ],
      },
    ],
  };
}

test('the playhead stays on the preview frame while the preview scrubs or plays', () => {
  const view = sceneTimingView(sampleProject());
  assert.equal(playheadFrame(12, view.durationFrames), 12);
  assert.equal(playheadFrame(80, view.durationFrames), 39);

  const doc = fakeDocument();
  const root = doc.createElement('div');
  /** @type {number[]} */
  const seeks = [];
  renderTimeline(doc, root, view, 'scn_a', 12, {
    onSeek: (frame) => seeks.push(frame),
    onSelectScene() {},
    onEdit() {},
    onReject() {},
  });
  const playhead = doc.getElementById('timeline-playhead');
  assert.equal(playhead.value, '12');
  assert.equal(playhead.getAttribute('aria-valuenow'), String(12 / 30));
  assert.equal(playhead.step, '1');

  setTimelinePlayhead(doc, 15);
  assert.equal(playhead.value, '15');
  assert.equal(playhead.getAttribute('aria-valuenow'), String(15 / 30));
  assert.equal(playhead.getAttribute('aria-valuetext'), '0:00.50');
  assert.equal(playheadFrame(15, view.durationFrames), 15);

  playhead.value = '18';
  playhead.dispatchInput();
  assert.deepEqual(seeks, [18]);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(
    js,
    /currentFrame = frame;\s*scrub\.value = String\(frame\);\s*scrub\.setAttribute\('aria-valuetext'.*\);\s*setTimelinePlayhead\(document, frame\);/,
  );
  assert.match(js, /onFrame\(frame, playing\) \{\s*updatePlayhead\(frame, playing\)/);
  assert.match(js, /async function showFrame\(frame\)[\s\S]*?updatePlayhead\(clamped, false\)/);
});

test('a timeline drag snaps to a whole frame and matches the scene and object forms after save', async () => {
  const project = sampleProject();
  const view = sceneTimingView(project);
  const doc = fakeDocument();
  const root = doc.createElement('div');
  /** @type {Array<{ kind: string, sceneId: string, layerId: string | null, raw: string }>} */
  const edits = [];
  renderTimeline(doc, root, view, 'scn_a', 0, {
    onSeek() {},
    onSelectScene() {},
    onEdit: (detail) => edits.push({
      kind: detail.kind,
      sceneId: detail.sceneId,
      layerId: detail.layerId,
      raw: detail.raw,
    }),
    onReject() {},
  });

  const span = timelineSpanFrames(view);
  const scale = doc.getElementById('timeline-scale');
  assert.equal(scale.getAttribute('data-px'), String(timelinePixelsPerFrame(span)));
  assert.ok(timelinePixelsPerFrame(span) >= TIMELINE_MIN_PX_PER_FRAME);
  assert.ok(timelinePixelsPerFrame(span) <= TIMELINE_MAX_PX_PER_FRAME);
  const cue = doc.getElementById('timeline-scene-cue-scn_a');
  assert.equal(cue.tag, 'button');
  assert.equal(cue.getAttribute('role'), 'slider');
  const offset = offsetForFrame(10, span, scale.trackWidth);
  const snapped = snapFrame(offset, scale.trackWidth, span);
  assert.deepEqual(snapped, { ok: true, frame: 10 });

  cue.dispatchPointer('pointerdown');
  cue.dispatchPointer('pointerup', { offsetX: offset });
  assert.equal(edits.length, 1);
  assert.equal(edits[0].kind, 'scene-cue');
  assert.equal(edits[0].raw, '0:00.33');

  const duration = doc.getElementById('timeline-object-duration-scn_a-lyr_mark');
  assert.equal(duration.getAttribute('aria-valuenow'), String(7 / 600));
  const moved = duration.dispatchKey({ key: 'ArrowRight' });
  assert.equal(moved, true);
  assert.equal(edits[1].kind, 'object-duration');
  assert.equal(edits[1].raw, '0.03 s');

  const savedCue = await saveSceneTiming(
    async (_path, init) => ({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({
        ok: true,
        project: {
          ...project,
          scenes: project.scenes.map((scene) => (scene.id === 'scn_a'
            ? { ...scene, cueTicks: 10 * TICKS_PER_FRAME }
            : scene)),
        },
      }),
    }),
    'page_cut',
    'cue',
    'scn_a',
    edits[0].raw,
    view,
  );
  assert.equal(savedCue.ok, true);
  const list = doc.createElement('ul');
  renderSceneTimingList(doc, list, /** @type {any} */ (savedCue.view), {
    onSave() {},
    onJump() {},
  });
  renderTimeline(doc, root, /** @type {any} */ (savedCue.view), 'scn_a', 0, {
    onSeek() {},
    onSelectScene() {},
    onEdit() {},
    onReject() {},
  });
  assert.equal(doc.getElementById('scene-cue-scn_a').value, '0:00.33');
  assert.equal(doc.getElementById('timeline-scene-cue-scn_a').getAttribute('aria-valuenow'), String(10 / 30));

  const savedDuration = await saveObjectTiming(
    async () => ({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({
        ok: true,
        project: {
          ...project,
          scenes: project.scenes.map((scene) => (scene.id === 'scn_a'
            ? {
              ...scene,
              objectCues: scene.objectCues.map((object) => (object.layerId === 'lyr_mark'
                ? { ...object, drawDurationTicks: TICKS_PER_FRAME }
                : object)),
            }
            : scene)),
        },
      }),
    }),
    'page_cut',
    'duration',
    'scn_a',
    'lyr_mark',
    edits[1].raw,
    /** @type {any} */ (savedCue.view),
  );
  assert.equal(savedDuration.ok, true);
  const objects = doc.createElement('div');
  renderObjectTiming(doc, objects, /** @type {any} */ (savedDuration.view), 'scn_a', {
    onSave() {},
    onSelectScene() {},
  });
  renderTimeline(doc, root, /** @type {any} */ (savedDuration.view), 'scn_a', 0, {
    onSeek() {},
    onSelectScene() {},
    onEdit() {},
    onReject() {},
  });
  assert.equal(doc.getElementById('object-duration-scn_a-lyr_mark').value, '0.03 s');
  assert.equal(
    doc.getElementById('timeline-object-duration-scn_a-lyr_mark').getAttribute('aria-valuenow'),
    String(TICKS_PER_FRAME / 600),
  );

  const model = buildTimelineModel(view, 'scn_a');
  const scene = model.scenes.find((row) => row.id === 'scn_a');
  assert.ok(scene);
  const hold = timelineEditAtFrame(
    model,
    { kind: 'scene-hold', sceneId: 'scn_a', layerId: null, raw: '1' },
    scene.endFrame + 2,
  );
  assert.equal(hold.ok, true);
  if (hold.ok) assert.equal(hold.raw, '0.1 s');
  const beforeHold = resolveTimelineDrag(
    { cancelled: false, kind: 'scene-hold', sceneId: 'scn_a', layerId: null, raw: '1' },
    model,
    { ok: true, frame: scene.holdStart - 1 },
  );
  assert.deepEqual(beforeHold, { write: false, reason: 'invalid' });
});

test('a cancelled or invalid drag does not write', () => {
  const view = sceneTimingView(sampleProject());
  const doc = fakeDocument();
  const root = doc.createElement('div');
  /** @type {string[]} */
  const writes = [];
  /** @type {string[]} */
  const rejects = [];
  renderTimeline(doc, root, view, 'scn_a', 0, {
    onSeek() {},
    onSelectScene() {},
    onEdit: (detail) => writes.push(detail.raw),
    onReject: (message) => rejects.push(message),
  });
  const span = timelineSpanFrames(view);
  const scale = doc.getElementById('timeline-scale');
  const cue = doc.getElementById('timeline-scene-cue-scn_a');
  const offset = offsetForFrame(10, span, scale.trackWidth);

  cue.dispatchPointer('pointerdown');
  assert.equal(cue.dispatchKey({ key: 'Escape' }), true);
  cue.dispatchPointer('pointerup', { offsetX: offset });
  assert.deepEqual(writes, []);
  assert.deepEqual(rejects, []);
  assert.equal(cue.getAttribute('aria-valuenow'), '0');

  cue.dispatchPointer('pointerdown');
  cue.dispatchPointer('pointerup', { offsetX: Number.NaN });
  assert.deepEqual(writes, []);
  assert.equal(rejects.length, 1);

  cue.dispatchPointer('pointerdown');
  cue.dispatchPointer('pointercancel');
  cue.dispatchPointer('pointerup', { offsetX: offset });
  assert.deepEqual(writes, []);

  const model = buildTimelineModel(view, 'scn_a');
  assert.equal(resolveTimelineDrag(
    { cancelled: true, kind: 'scene-cue', sceneId: 'scn_a', layerId: null, raw: '0' },
    model,
    { ok: true, frame: 10 },
  ).write, false);
  assert.equal(snapFrame(Number.NaN, scale.trackWidth, span).ok, false);
});

test('a project with one scene or no objects still shows a timeline', () => {
  const alone = sceneTimingView({
    folderId: 'solo',
    name: 'Solo',
    sceneCount: 1,
    durationFrames: 12,
    durationTicks: 240,
    narration: { status: 'missing' },
    scenes: [{
      id: 'scn_a',
      name: 'Opening',
      order: 0,
      cueTicks: 0,
      holdTicks: 0,
      durationTicks: 12 * TICKS_PER_FRAME,
      objectCues: [],
    }],
  });
  const doc = fakeDocument();
  const root = doc.createElement('div');
  renderTimeline(doc, root, alone, null, 0, {
    onSeek() {},
    onSelectScene() {},
    onEdit() {},
    onReject() {},
  });
  const text = walk(root).map((el) => el.textContent).join('\n');
  assert.match(text, /This scene has no layers/);
  assert.equal(doc.getElementById('timeline-scene-cue-scn_a').getAttribute('aria-valuenow'), '0');
  assert.equal(doc.getElementById('timeline-playhead').value, '0');

  const empty = sceneTimingView({
    folderId: 'empty',
    name: 'Empty',
    sceneCount: 0,
    durationFrames: 0,
    durationTicks: 0,
    narration: { status: 'missing' },
    scenes: [],
  });
  renderTimeline(doc, root, empty, null, 0, {
    onSeek() {},
    onSelectScene() {},
    onEdit() {},
    onReject() {},
  });
  assert.match(walk(root).map((el) => el.textContent).join('\n'), /This project has no scenes/);
  assert.equal(doc.getElementById('timeline-playhead').value, '0');
});

test('the project page mounts one timeline and saves it through the existing timing controls', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  const timeline = readFileSync(join(ROOT, 'studio', 'timeline.js'), 'utf8');
  assert.match(html, /id="timeline-heading"/);
  assert.match(html, /id="timeline"/);
  assert.match(js, /from '\.\/timeline\.js'/);
  assert.match(js, /renderTimeline\(/);
  assert.match(js, /fromTimeline: true/);
  assert.equal(/\bfetch\s*\(/.test(timeline), false);
  assert.equal(/\/api\/projects\//.test(timeline), false);
});
