import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COMPOSE_NUDGE_IDLE_MS,
  COMPOSE_SHORTCUTS_TODAY,
  bindComposeKeyboardShortcuts,
  composeAnyDialogOpen,
  composeLayerTranslateState,
  composeNudgeDeltaFromEvent,
  composeNudgeOffsetAfterDelta,
  composeRestackDirectionFromEvent,
  composeSceneIdAfterPage,
  composeScenePageFromEvent,
  composeShortcutFromEvent,
  openComposeShortcutDialog,
} from './compose-keyboard.js';
import { composeLayerIdsAfterMove, composeLayersFromScene, resolveComposeLayerId } from './compose-layers.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @returns {any}
 */
function fakeDocument() {
  /** @type {Map<string, any>} */
  const byId = new Map();
  /** @type {any[]} */
  const dialogs = [];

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
      tagName: String(tag).toUpperCase(),
      children: /** @type {any[]} */ ([]),
      attrs: /** @type {Record<string, string>} */ ({}),
      className: '',
      value: '',
      hidden: false,
      disabled: false,
      open: false,
      type: '',
      title: '',
      parentElement: /** @type {any} */ (null),
      isContentEditable: false,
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
      setAttribute(name, value) {
        el.attrs[name] = String(value);
        if (name === 'id') el.id = String(value);
        if (name === 'open') el.open = true;
      },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(el.attrs, name) ? el.attrs[name] : null;
      },
      removeAttribute(name) {
        delete el.attrs[name];
        if (name === 'open') el.open = false;
      },
      append(...nodes) {
        for (const node of nodes) {
          if (node && typeof node === 'object') node.parentElement = el;
          el.children.push(node);
        }
      },
      replaceChildren(...nodes) {
        el.children = [];
        el.append(...nodes);
      },
      addEventListener(type, fn) {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push(fn);
      },
      focus() {
        doc.activeElement = el;
      },
      click() {
        if (el.disabled) return;
        for (const fn of listeners.click ?? []) fn();
      },
      showModal() {
        el.open = true;
        el.setAttribute('open', '');
      },
      close() {
        el.open = false;
        el.removeAttribute('open');
      },
      /**
       * @param {string} type
       * @param {any} event
       */
      dispatch(type, event) {
        for (const fn of listeners[type] ?? []) fn(event);
      },
    };
    if (String(tag).toLowerCase() === 'dialog') dialogs.push(el);
    return el;
  }

  /** @type {any} */
  const doc = {
    body: {
      children: /** @type {any[]} */ ([]),
      append(...nodes) {
        for (const node of nodes) doc.body.children.push(node);
      },
    },
    activeElement: /** @type {any} */ (null),
    createElement,
    getElementById(id) {
      return byId.get(id) ?? null;
    },
    querySelectorAll(sel) {
      if (sel === 'dialog') return dialogs;
      return [];
    },
  };
  return doc;
}

/**
 * @param {Record<string, unknown>} [extra]
 */
function keyEvent(extra = {}) {
  let prevented = false;
  return {
    key: '',
    code: '',
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    target: { tagName: 'DIV' },
    preventDefault() {
      prevented = true;
    },
    get defaultPrevented() {
      return prevented;
    },
    ...extra,
  };
}

/**
 * @returns {{
 *   project: any,
 *   host: { addEventListener: Function, dispatch: Function },
 *   translates: Array<{ layerId: string, offsetX: number, offsetY: number }>,
 *   restacks: string[][],
 *   scenes: string[],
 *   clears: number,
 *   locked: string[],
 *   timers: Map<any, () => void>,
 *   controls: ReturnType<typeof bindComposeKeyboardShortcuts>,
 *   advance: (ms: number) => void,
 * }}
 */
function bindHarness() {
  const doc = fakeDocument();
  /** @type {Record<string, Array<(event: any) => void>>} */
  const listeners = {};
  const host = {
    addEventListener(type, fn) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    dispatch(type, event) {
      for (const fn of listeners[type] ?? []) fn(event);
    },
  };
  /** @type {Array<{ layerId: string, offsetX: number, offsetY: number }>} */
  const translates = [];
  /** @type {string[][]} */
  const restacks = [];
  /** @type {string[]} */
  const scenes = [];
  let clears = 0;
  /** @type {string[]} */
  const locked = [];
  /** @type {Map<any, { fn: () => void, due: number }>} */
  const timers = new Map();
  let nextTimer = 1;
  let now = 0;
  let project = {
    scenes: [
      {
        id: 'scn_a',
        name: 'Alpha',
        layers: [
          { id: 'lyr_a', name: 'A', stackIndex: 0, locked: false, offsetX: 0, offsetY: 0 },
          { id: 'lyr_b', name: 'B', stackIndex: 1, locked: false, offsetX: 0, offsetY: 0 },
        ],
      },
      {
        id: 'scn_b',
        name: 'Beta',
        layers: [
          { id: 'lyr_c', name: 'C', stackIndex: 0, locked: false, offsetX: 0, offsetY: 0 },
        ],
      },
    ],
  };
  let sceneId = 'scn_a';
  let layerId = /** @type {string | null} */ ('lyr_a');

  const controls = bindComposeKeyboardShortcuts(doc, host, {
    isActive: () => true,
    getProject: () => project,
    getSceneId: () => sceneId,
    getLayerId: () => layerId,
    onNudgeTranslate(id, offsetX, offsetY) {
      translates.push({ layerId: id, offsetX, offsetY });
      const scene = project.scenes.find((row) => row.id === sceneId);
      const layer = scene?.layers.find((row) => row.id === id);
      if (layer) {
        layer.offsetX = offsetX;
        layer.offsetY = offsetY;
      }
    },
    onRestack(ids) {
      restacks.push(ids);
    },
    onSelectScene(id) {
      scenes.push(id);
      sceneId = id;
    },
    onClearSelection() {
      clears += 1;
      layerId = null;
    },
    onLockedMessage(message) {
      locked.push(message);
    },
    now: () => now,
    setTimeout(fn, ms) {
      const id = nextTimer;
      nextTimer += 1;
      timers.set(id, { fn, due: now + ms });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  });

  return {
    get project() {
      return project;
    },
    set project(value) {
      project = value;
    },
    get sceneId() {
      return sceneId;
    },
    set sceneId(value) {
      sceneId = value;
    },
    get layerId() {
      return layerId;
    },
    set layerId(value) {
      layerId = value;
    },
    doc,
    host,
    translates,
    restacks,
    scenes,
    get clears() {
      return clears;
    },
    locked,
    timers,
    controls,
    advance(ms) {
      now += ms;
      for (const [id, timer] of [...timers.entries()]) {
        if (timer.due <= now) {
          timers.delete(id);
          timer.fn();
        }
      }
    },
  };
}

test('arrow and shift-arrow produce 1 and 10 unit nudge deltas', () => {
  assert.deepEqual(composeNudgeDeltaFromEvent(keyEvent({ key: 'ArrowRight' })), { dx: 1, dy: 0 });
  assert.deepEqual(
    composeNudgeDeltaFromEvent(keyEvent({ key: 'ArrowUp', shiftKey: true })),
    { dx: 0, dy: -10 },
  );
  assert.equal(composeNudgeDeltaFromEvent(keyEvent({ key: 'ArrowLeft', ctrlKey: true })), null);
});

test('Ctrl/Cmd bracket chords map to restack directions', () => {
  assert.equal(composeRestackDirectionFromEvent(keyEvent({ key: ']', ctrlKey: true })), 'up');
  assert.equal(composeRestackDirectionFromEvent(keyEvent({ key: '[', metaKey: true })), 'down');
  assert.equal(composeRestackDirectionFromEvent(keyEvent({ key: ']', shiftKey: true, ctrlKey: true })), null);
});

test('PageUp and PageDown page scenes without wrapping', () => {
  assert.equal(composeScenePageFromEvent(keyEvent({ key: 'PageUp' })), 'previous');
  assert.equal(composeScenePageFromEvent(keyEvent({ key: 'PageDown' })), 'next');
  const scenes = [{ id: 'scn_a' }, { id: 'scn_b' }, { id: 'scn_c' }];
  assert.equal(composeSceneIdAfterPage(scenes, 'scn_b', 'previous'), 'scn_a');
  assert.equal(composeSceneIdAfterPage(scenes, 'scn_c', 'next'), null);
  assert.equal(composeSceneIdAfterPage(scenes, 'scn_a', 'previous'), null);
});

test('text fields and open dialogs ignore Compose shortcuts', () => {
  const input = { tagName: 'INPUT', type: 'number' };
  assert.equal(
    composeShortcutFromEvent(keyEvent({ key: 'ArrowRight', target: input })),
    null,
  );
  assert.equal(
    composeShortcutFromEvent(keyEvent({ key: 'ArrowRight' }), { dialogOpen: true }),
    null,
  );
  assert.deepEqual(
    composeShortcutFromEvent(keyEvent({ key: 'Escape' })),
    { kind: 'clear-selection' },
  );
  assert.deepEqual(
    composeShortcutFromEvent(keyEvent({ key: '?' })),
    { kind: 'shortcut-help' },
  );
});

test('five quick arrow presses coalesce into one translate of 5 units', async () => {
  const harness = bindHarness();
  for (let i = 0; i < 5; i += 1) {
    harness.host.dispatch('keydown', keyEvent({ key: 'ArrowRight' }));
  }
  assert.equal(harness.translates.length, 0);
  assert.deepEqual(harness.controls.pendingNudge(), {
    sceneId: 'scn_a',
    layerId: 'lyr_a',
    offsetX: 5,
    offsetY: 0,
  });
  harness.advance(COMPOSE_NUDGE_IDLE_MS);
  await Promise.resolve();
  assert.deepEqual(harness.translates, [
    { layerId: 'lyr_a', offsetX: 5, offsetY: 0 },
  ]);
  assert.equal(harness.controls.pendingNudge(), null);
});

test('Ctrl/Cmd+] on the top layer changes nothing and sends no request', () => {
  const harness = bindHarness();
  harness.layerId = 'lyr_b';
  harness.host.dispatch('keydown', keyEvent({ key: ']', ctrlKey: true }));
  assert.deepEqual(harness.restacks, []);
  const layers = composeLayersFromScene(harness.project.scenes[0]);
  assert.equal(composeLayerIdsAfterMove(layers, 'lyr_b', 'up'), null);
});

test('Ctrl/Cmd+] on a lower layer posts the restack order', () => {
  const harness = bindHarness();
  harness.layerId = 'lyr_a';
  harness.host.dispatch('keydown', keyEvent({ key: ']', ctrlKey: true }));
  assert.deepEqual(harness.restacks, [['lyr_b', 'lyr_a']]);
});

test('locked layers refuse nudge and restack with a status message', () => {
  const harness = bindHarness();
  harness.project.scenes[0].layers[0].locked = true;
  harness.host.dispatch('keydown', keyEvent({ key: 'ArrowRight' }));
  harness.advance(COMPOSE_NUDGE_IDLE_MS);
  assert.deepEqual(harness.translates, []);
  assert.match(harness.locked[0] ?? '', /locked.*translated/i);

  harness.locked.length = 0;
  harness.host.dispatch('keydown', keyEvent({ key: ']', ctrlKey: true }));
  assert.deepEqual(harness.restacks, []);
  assert.match(harness.locked[0] ?? '', /locked.*reordered/i);
});

test('PageDown selects the next scene and Escape clears selection', () => {
  const harness = bindHarness();
  harness.host.dispatch('keydown', keyEvent({ key: 'PageDown' }));
  assert.deepEqual(harness.scenes, ['scn_b']);
  harness.host.dispatch('keydown', keyEvent({ key: 'Escape' }));
  assert.equal(harness.clears, 1);
  assert.equal(harness.layerId, null);
});

test('allowEmpty selection leaves no aria-current layer', () => {
  const layers = composeLayersFromScene({
    layers: [
      { id: 'lyr_a', name: 'A', stackIndex: 0 },
      { id: 'lyr_b', name: 'B', stackIndex: 1 },
    ],
  });
  assert.equal(resolveComposeLayerId(layers, null), 'lyr_a');
  assert.equal(resolveComposeLayerId(layers, null, { allowEmpty: true }), null);
});

test('shortcut dialog lists today\'s shortcuts with accessible names', () => {
  const doc = fakeDocument();
  const dialog = openComposeShortcutDialog(doc);
  assert.equal(dialog.getAttribute('aria-labelledby'), 'compose-shortcuts-title');
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  assert.equal(composeAnyDialogOpen(doc), true);

  const title = doc.getElementById('compose-shortcuts-title');
  assert.equal(title.textContent, 'Keyboard shortcuts');
  const list = doc.getElementById('compose-shortcuts-list');
  assert.equal(list.getAttribute('aria-label'), 'Compose keyboard shortcuts');
  assert.equal(list.children.length, COMPOSE_SHORTCUTS_TODAY.length);

  const close = doc.getElementById('compose-shortcuts-close');
  assert.equal(close.getAttribute('aria-label'), 'Close keyboard shortcuts');
  assert.equal(doc.activeElement, close);

  const labels = list.children.map((item) => [
    item.children[0].textContent,
    item.children[1].textContent,
  ]);
  assert.deepEqual(
    labels,
    COMPOSE_SHORTCUTS_TODAY.map((row) => [row.action, row.shortcut]),
  );

  close.click();
  assert.equal(composeAnyDialogOpen(doc), false);
});

test('nudge offset math and layer translate state helpers', () => {
  assert.deepEqual(
    composeNudgeOffsetAfterDelta({ offsetX: 2, offsetY: 3 }, { dx: 1, dy: -1 }),
    { write: true, offsetX: 3, offsetY: 2 },
  );
  const state = composeLayerTranslateState({
    scenes: [{
      id: 'scn_a',
      layers: [{ id: 'lyr_a', name: 'Plate', locked: false, offsetX: 4, offsetY: 5 }],
    }],
  }, 'scn_a', 'lyr_a');
  assert.equal(state.ok, true);
  if (state.ok) {
    assert.deepEqual(
      { offsetX: state.offsetX, offsetY: state.offsetY, name: state.name },
      { offsetX: 4, offsetY: 5, name: 'Plate' },
    );
  }
});

test('studio wires Compose keyboard shortcuts and ships the dialog markup', () => {
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /from '\.\/compose-keyboard\.js'/);
  assert.match(js, /bindComposeKeyboardShortcuts\(document, window/);
  assert.match(js, /clearComposeLayerSelection/);
  assert.match(js, /onNudgeTranslate/);
  assert.match(js, /allowEmptySelection/);

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  assert.match(html, /id="compose-shortcuts-dialog"/);
  assert.match(html, /aria-labelledby="compose-shortcuts-title"/);
  assert.match(html, /id="compose-shortcuts-close"[^>]*aria-label="Close keyboard shortcuts"/);

  const css = readFileSync(join(ROOT, 'studio', 'studio.css'), 'utf8');
  assert.match(css, /\.compose-shortcuts-dialog/);
  assert.match(css, /\.compose-shortcuts-list/);

  const moduleSource = readFileSync(join(ROOT, 'studio', 'compose-keyboard.js'), 'utf8');
  assert.equal(/\bXMLHttpRequest\b|\bfetch\(/.test(moduleSource), false);
  assert.match(moduleSource, /COMPOSE_NUDGE_IDLE_MS = 400/);
  assert.match(moduleSource, /layer-translate/);
  assert.match(moduleSource, /stack-order/);
});
