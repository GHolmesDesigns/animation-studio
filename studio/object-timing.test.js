import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICKS_PER_FRAME as ENGINE_TICKS_PER_FRAME } from '../src/scene/timeline.js';
import { sceneTimingView } from './scene-timing.js';
import {
  TICKS_PER_FRAME,
  clearObjectTimingError,
  narrationWordRows,
  objectTimingSavedMessage,
  objectRowsForScene,
  parseOptionalTime,
  parseWordIndex,
  renderObjectTiming,
  showObjectTimingError,
} from './object-timing.js';

/**
 * A small document stand-in so the object table can be rendered without a browser.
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
      dispatchChange() {
        for (const fn of listeners.change ?? []) fn({ preventDefault() {} });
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
 * @param {any} root
 * @param {string} action
 * @param {string} layerId
 */
function findAction(root, action, layerId) {
  const found = walk(root).find((el) => el.attrs?.['data-timing-action'] === action
    && el.attrs?.['data-layer-id'] === layerId);
  assert.ok(found, `${action} for ${layerId}`);
  return found;
}

function sampleView() {
  return sceneTimingView({
    folderId: 'object_cut',
    name: 'Studio fixture',
    sceneCount: 2,
    durationFrames: 40,
    durationTicks: 800,
    narration: {
      status: 'present',
      words: [
        { index: 0, text: 'mark', startTicks: 0 },
        { index: 1, text: 'late', startTicks: 270 },
      ],
    },
    scenes: [
      {
        id: 'scn_b',
        name: 'B',
        order: 1,
        cueTicks: 15 * TICKS_PER_FRAME,
        holdTicks: 0,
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
        objectCues: [
          {
            layerId: 'lyr_mark',
            name: 'Mark',
            cueTicks: 0,
            drawDurationTicks: 7,
            reveal: 'draw',
            anchor: { wordIndex: 0 },
          },
          {
            layerId: 'lyr_wipe',
            name: 'Backdrop',
            cueTicks: 0,
            drawDurationTicks: 300,
            reveal: 'wipe',
            anchor: null,
          },
        ],
      },
    ],
  });
}

test('layer starts use scene-local time and a blank duration or word start clears', () => {
  assert.equal(TICKS_PER_FRAME, ENGINE_TICKS_PER_FRAME);
  assert.deepEqual(parseOptionalTime(''), { ok: true, ticks: null });
  assert.deepEqual(parseOptionalTime(' 1.5 s '), { ok: true, ticks: 900 });
  assert.equal(parseOptionalTime('0').ok, false);
  assert.equal(parseOptionalTime('abc').ok, false);
  assert.deepEqual(parseWordIndex(''), { ok: true, wordIndex: null });
  assert.deepEqual(parseWordIndex('0'), { ok: true, wordIndex: 0 });
  assert.equal(parseWordIndex('nope').ok, false);
  const view = sampleView();
  assert.equal(view.scenes[0].id, 'scn_a');
  assert.equal(view.scenes[0].objectCues[0].layerId, 'lyr_mark');
  assert.deepEqual(narrationWordRows(view).map((word) => word.text), ['mark', 'late']);
  const rows = objectRowsForScene(view.scenes[0]);
  assert.equal(rows[0].cueFrames, 0);
  assert.equal(rows[0].drawDurationTicks, 7);
  assert.deepEqual(rows[0].anchor, { wordIndex: 0 });
  assert.equal(rows[1].reveal, 'wipe');
});

test('the object table edits the selected scene and a refusal leaves the other field editable', () => {
  const doc = fakeDocument();
  const root = doc.createElement('div');
  /** @type {Array<{ field: string, sceneId: string, layerId: string, raw: string }>} */
  const saves = [];
  /** @type {string[]} */
  const selections = [];
  const view = sampleView();
  renderObjectTiming(/** @type {any} */ (doc), root, view, 'scn_a', {
    onSave: (detail) => saves.push({
      field: detail.field,
      sceneId: detail.sceneId,
      layerId: detail.layerId,
      raw: detail.raw,
    }),
    onSelectScene: (sceneId) => selections.push(sceneId),
  });

  assert.equal(doc.getElementById('object-scene').value, 'scn_a');
  const heading = walk(root).find((el) => el.tag === 'h3');
  assert.equal(heading.textContent, 'Layers in A');
  const cue = doc.getElementById('object-cue-scn_a-lyr_mark');
  const duration = doc.getElementById('object-duration-scn_a-lyr_mark');
  const anchor = doc.getElementById('object-anchor-scn_a-lyr_mark');
  const wipeAnchor = doc.getElementById('object-anchor-scn_a-lyr_wipe');
  assert.equal(cue.value, '0:00.00');
  assert.equal(cue.getAttribute('aria-label'), 'Starts at for Mark');
  assert.equal(duration.value, '0.01 s');
  assert.equal(duration.getAttribute('aria-label'), 'Drawing time for Mark');
  assert.equal(anchor.value, '0');
  assert.equal(anchor.getAttribute('aria-label'), 'Starts on word for Mark');
  assert.equal(wipeAnchor.value, '');
  assert.equal(wipeAnchor.getAttribute('aria-label'), 'Starts on word for Backdrop');
  const wordOptions = walk(anchor).filter((el) => el.tag === 'option').map((el) => el.textContent);
  assert.deepEqual(wordOptions, ['None', '0 · mark', '1 · late']);
  assert.equal(findAction(root, 'save-cue', 'lyr_mark').getAttribute('aria-label'), 'Save start for Mark');
  assert.equal(findAction(root, 'clear-duration', 'lyr_mark').getAttribute('aria-label'), 'Clear drawing time for Mark');
  assert.equal(findAction(root, 'clear-anchor', 'lyr_mark').getAttribute('aria-label'), 'Clear word start for Mark');
  assert.equal(walk(root).some((el) => el.attrs?.['data-timing-action'] === 'clear-anchor'
    && el.attrs?.['data-layer-id'] === 'lyr_wipe'), false);

  cue.value = '4';
  duration.value = '40';
  findAction(root, 'save-cue', 'lyr_wipe').click();
  assert.deepEqual(saves, [{ field: 'cue', sceneId: 'scn_a', layerId: 'lyr_wipe', raw: '0:00.00' }]);
  const entered = duration.dispatchKey({ key: 'Enter' });
  assert.equal(entered, true);
  assert.equal(saves[1].raw, '40');
  assert.equal(cue.value, '4');

  findAction(root, 'clear-duration', 'lyr_mark').click();
  assert.deepEqual(saves[2], { field: 'duration', sceneId: 'scn_a', layerId: 'lyr_mark', raw: '' });
  assert.equal(duration.value, '');
  duration.value = '40';
  anchor.value = '1';
  findAction(root, 'save-anchor', 'lyr_wipe').click();
  assert.equal(saves[3].raw, '');
  assert.equal(duration.value, '40');
  assert.equal(anchor.value, '1');
  assert.equal(cue.value, '4');

  showObjectTimingError(
    /** @type {any} */ (doc),
    'scn_a',
    'lyr_wipe',
    'anchor',
    'anchor.past-window: The wipe on "lyr_wipe" was left unchanged.',
  );
  assert.equal(
    doc.getElementById('object-timing-error-scn_a-lyr_wipe').textContent,
    'anchor.past-window: The wipe on "lyr_wipe" was left unchanged.',
  );
  assert.equal(wipeAnchor.getAttribute('aria-invalid'), 'true');
  assert.equal(doc.activeElement, wipeAnchor);
  assert.equal(cue.value, '4');
  assert.equal(duration.value, '40');
  assert.equal(anchor.value, '1');

  clearObjectTimingError(/** @type {any} */ (doc), 'scn_a', 'lyr_wipe');
  assert.equal(doc.getElementById('object-timing-error-scn_a-lyr_wipe').textContent, '');
  assert.equal(wipeAnchor.getAttribute('aria-invalid'), null);

  const sceneSelect = doc.getElementById('object-scene');
  sceneSelect.value = 'scn_b';
  sceneSelect.dispatchChange();
  assert.deepEqual(selections, ['scn_b']);
});

test('a project with no narration words cannot choose an anchor', () => {
  const doc = fakeDocument();
  const root = doc.createElement('div');
  const view = sampleView();
  view.narration = { status: 'present', words: [] };
  renderObjectTiming(/** @type {any} */ (doc), root, view, 'scn_a', {
    onSave: () => {},
    onSelectScene: () => {},
  });
  assert.equal(
    doc.getElementById('object-timing-words-note').textContent,
    'This project has no narration words.',
  );
  assert.equal(doc.getElementById('object-anchor-scn_a-lyr_mark'), null);
  assert.equal(walk(root).some((el) => el.attrs?.['data-timing-action'] === 'save-anchor'), false);
  assert.ok(findAction(root, 'clear-anchor', 'lyr_mark'));
  assert.equal(doc.getElementById('object-cue-scn_a-lyr_mark').value, '0:00.00');
  assert.equal(doc.getElementById('object-duration-scn_a-lyr_mark').value, '0.01 s');
});

test('saving or clearing a word anchor says the drawing moves the next time the project is timed (C154)', () => {
  assert.equal(
    objectTimingSavedMessage('anchor', 'Mark', false),
    'Saved the word start for Mark. The drawing moves the next time the project is timed to narration.',
  );
  assert.equal(
    objectTimingSavedMessage('anchor', 'Mark', true),
    "Cleared the word start for Mark. The drawing returns to its scene's opening word the next time the project is timed to narration.",
  );
  assert.equal(objectTimingSavedMessage('cue', 'Mark', false), 'Saved the start for Mark.');
  assert.equal(objectTimingSavedMessage('duration', 'Mark', true), 'Cleared the drawing time for Mark.');
});
