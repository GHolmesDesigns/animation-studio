import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TICKS_PER_FRAME as ENGINE_TICKS_PER_FRAME } from '../src/scene/timeline.js';
import {
  TICKS_PER_FRAME,
  clearSceneTimingError,
  cuePreviewFrame,
  projectMetaRows,
  renderSceneTimingList,
  saveSceneTiming,
  sceneTimingView,
  scrubMaxFrame,
  showSceneTimingError,
} from './scene-timing.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('the final pause field uses the timeline end edit to preserve the authored window', async () => {
  const view = sceneTimingView({ durationFrames: 300, scenes: [
    { id: 'scn_a', order: 0, cueTicks: 0, durationTicks: 6000, holdTicks: 0 },
    { id: 'scn_b', order: 1, cueTicks: 6000, durationTicks: 6000, holdTicks: 1200 },
  ], timelineDrag: [{ kind: 'scene-end', sceneId: 'scn_b', value: 12000, offset: 10800 }] });
  const calls = [];
  const request = async (path, init) => {
    calls.push({ path, body: JSON.parse(init.body) });
    return Response.json({ ok: true, project: view });
  };
  const saved = await saveSceneTiming(request, 'cut', 'hold', 'scn_b', '3 s', view);
  assert.equal(saved.ok, true);
  assert.deepEqual(calls, [{ path: '/api/projects/cut/timing/timeline-drag',
    body: { kind: 'scene-end', sceneId: 'scn_b', ticks: 12600 } }]);
  await saveSceneTiming(request, 'cut', 'hold', 'scn_b', '2 s', view);
  await saveSceneTiming(request, 'cut', 'hold', 'scn_b', 'invalid', view);
  assert.equal(calls.length, 1, 'Unchanged or invalid input never writes');
});

/**
 * A small document stand-in so the scene list can be rendered without a browser.
 * It records ids, click listeners, and which control received focus.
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
    /** @type {Record<string, Array<(event: { key?: string, preventDefault: () => void }) => void>>} */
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
      step: '',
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
       * @param {(event: { key?: string, preventDefault: () => void }) => void} fn
       */
      addEventListener(type, fn) {
        (listeners[type] ??= []).push(fn);
      },
      focus() {
        active = el;
      },
      click() {
        for (const fn of listeners.click ?? []) fn({ preventDefault() {} });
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
          });
        }
        return prevented;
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
 * @param {any} list
 * @param {string} action
 * @param {string} sceneId
 */
function findAction(list, action, sceneId) {
  const found = walk(list).find((el) => el.attrs?.['data-timing-action'] === action
    && el.attrs?.['data-scene-id'] === sceneId);
  assert.ok(found, `${action} for ${sceneId}`);
  return found;
}

function sampleView() {
  return sceneTimingView({
    folderId: 'page_cut',
    name: 'Studio fixture',
    sceneCount: 2,
    durationFrames: 40,
    durationTicks: 800,
    narration: { status: 'missing' },
    freeze: null,
    scenes: [
      { id: 'scn_b', name: 'B', order: 1, cueTicks: 15 * TICKS_PER_FRAME, holdTicks: 0 },
      { id: 'scn_a', name: 'A', order: 0, cueTicks: 0, holdTicks: TICKS_PER_FRAME },
    ],
  });
}

test('scene cue frames use the same tick length as the scene engine', () => {
  assert.equal(TICKS_PER_FRAME, ENGINE_TICKS_PER_FRAME);
  assert.equal(cuePreviewFrame(22), 22);
  assert.equal(scrubMaxFrame(40), 39);
  assert.equal(scrubMaxFrame(0), 0);
});

test('scene timing controls name each cue and hold, and a refusal leaves the other scene editable', () => {
  const doc = fakeDocument();
  const list = doc.createElement('ul');
  /** @type {Array<{ field: string, sceneId: string, raw: string }>} */
  const saves = [];
  /** @type {number[]} */
  const jumps = [];
  const view = sampleView();
  renderSceneTimingList(/** @type {any} */ (doc), list, view, {
    onSave: (detail) => saves.push({ field: detail.field, sceneId: detail.sceneId, raw: detail.raw }),
    onJump: (detail) => jumps.push(detail.cueFrames),
  });

  assert.deepEqual(view.scenes.map((scene) => scene.id), ['scn_a', 'scn_b']);
  const cueA = doc.getElementById('scene-cue-scn_a');
  const holdA = doc.getElementById('scene-hold-scn_a');
  const cueB = doc.getElementById('scene-cue-scn_b');
  const holdB = doc.getElementById('scene-hold-scn_b');
  assert.equal(cueA.value, '0:00.00');
  assert.equal(holdA.value, '0.03 s');
  assert.equal(cueB.value, '0:00.50');
  assert.equal(holdB.value, '0 s');
  assert.equal(cueA.type, 'text');

  const cueLabel = walk(list).find((el) => el.tag === 'label' && el.htmlFor === 'scene-cue-scn_a');
  const holdLabel = walk(list).find((el) => el.tag === 'label' && el.htmlFor === 'scene-hold-scn_b');
  assert.equal(cueLabel.textContent, 'Starts at for A');
  assert.equal(holdLabel.textContent, 'Pause at the end for B');
  assert.equal(findAction(list, 'save-cue', 'scn_b').getAttribute('aria-label'), 'Save start for B');
  assert.equal(findAction(list, 'jump-cue', 'scn_a').getAttribute('aria-label'), 'Go to the start of A');

  cueA.value = '9';
  cueB.value = '99';
  holdB.value = '6';
  findAction(list, 'save-cue', 'scn_b').click();
  assert.deepEqual(saves, [{ field: 'cue', sceneId: 'scn_b', raw: '99' }]);
  findAction(list, 'jump-cue', 'scn_b').click();
  assert.deepEqual(jumps, [15]);

  const entered = cueB.dispatchKey({ key: 'Enter' });
  assert.equal(entered, true);
  assert.equal(saves[1].raw, '99');
  assert.equal(cueA.value, '9');
  assert.equal(holdB.value, '6');

  showSceneTimingError(/** @type {any} */ (doc), 'scn_b', 'cue', 'This project has no scene "scn_b".');
  assert.equal(doc.getElementById('scene-timing-error-scn_b').textContent, 'This project has no scene "scn_b".');
  assert.equal(cueB.getAttribute('aria-invalid'), 'true');
  assert.equal(doc.activeElement, cueB);
  assert.equal(cueA.value, '9');
  assert.equal(holdA.value, '0.03 s');
  assert.equal(holdB.value, '6');
  assert.equal(cueB.value, '99');

  clearSceneTimingError(/** @type {any} */ (doc), 'scn_b');
  assert.equal(doc.getElementById('scene-timing-error-scn_b').textContent, '');
  assert.equal(cueB.getAttribute('aria-invalid'), null);
  assert.equal(cueA.value, '9');
});

test('the project page mounts the selected panel and applies only successful timing writes', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(html, /id="selected-item-heading"/);
  assert.match(html, /id="selected-item-panel"/);
  assert.match(html, /aria-labelledby="selected-item-heading"/);
  assert.doesNotMatch(html, /id="scene-list"|id="object-timing"/);
  assert.match(js, /saveSceneTiming\(/);
  assert.match(js, /if \(!result\.ok\) \{[\s\S]*?suggestedValue[\s\S]*?return \{ ok: false, message: result\.message[\s\S]*?suggestedValue \}/);
  assert.match(js, /if \(result\.posted && result\.view\) \{/);
  assert.match(js, /applyTimingView\(result\.view, \{ preservePanel: true \}\)/);
  assert.match(js, /scrubMaxFrame\(/);
  assert.match(js, /cuePreviewFrame\(/);
  const rows = projectMetaRows(sampleView());
  assert.equal(rows.Length, '0:01');
  assert.equal(Object.hasOwn(rows, 'Freeze'), false);
  assert.equal(rows.Scenes, '2');
});
