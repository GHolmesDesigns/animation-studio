import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderComposeFacts } from './compose-facts.js';
import { renderComposeLayerList } from './compose-layers.js';
import { renderComposeSceneList } from './compose-scenes.js';
import { renderPreflight } from './deliver-layout.js';
import { renderAnimateNarration } from './animate-narration.js';
import { renderSceneTimingList, sceneTimingView, TICKS_PER_FRAME } from './scene-timing.js';
import { renderTimeline } from './timeline.js';
import {
  HISTORY_STALE_MESSAGE,
  applyHistoryButtons,
  bindHistoryControls,
  historyControlName,
  historySceneHref,
  historySelectionAfterStep,
  historyShortcutDirection,
  isHistoryTextTarget,
} from './history-controls.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {any} node
 * @param {any[]} [out]
 */
function walk(node, out = []) {
  out.push(node);
  for (const child of node.children ?? []) walk(child, out);
  return out;
}

/**
 * @param {any} node
 */
function textOf(node) {
  const own = typeof node?.textContent === 'string' ? node.textContent : '';
  const kids = (node?.children ?? []).map((child) => textOf(child)).join('');
  return `${own}${kids}`;
}

/**
 * @returns {any}
 */
function fakeDocument() {
  /** @type {Map<string, any>} */
  const byId = new Map();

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
      htmlFor: '',
      type: '',
      min: '',
      max: '',
      step: '',
      title: '',
      checked: false,
      style: /** @type {Record<string, string>} */ ({}),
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
      /**
       * @param {string} name
       * @param {string} value
       */
      setAttribute(name, value) {
        el.attrs[name] = String(value);
        if (name === 'id') el.id = String(value);
        if (name === 'title') el.title = String(value);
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
        for (const node of nodes) {
          if (node && typeof node === 'object') node.parentElement = el;
          el.children.push(node);
        }
      },
      /**
       * @param {...any} nodes
       */
      replaceChildren(...nodes) {
        el.children = [];
        el.append(...nodes);
      },
      /**
       * @param {string} type
       * @param {(event: any) => void} fn
       */
      addEventListener(type, fn) {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push(fn);
      },
      click() {
        if (el.disabled) return;
        for (const fn of listeners.click ?? []) fn();
      },
      focus() {},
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
  };
}

/**
 * @returns {{ host: any, dispatch: (event: any) => void }}
 */
function fakeHost() {
  /** @type {Record<string, Array<(event: any) => void>>} */
  const listeners = {};
  return {
    host: {
      /**
       * @param {string} type
       * @param {(event: any) => void} fn
       */
      addEventListener(type, fn) {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push(fn);
      },
    },
    /**
     * @param {any} event
     */
    dispatch(event) {
      for (const fn of listeners.keydown ?? []) fn(event);
    },
  };
}

/**
 * @param {Record<string, unknown>} body
 * @param {number} [status]
 */
function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
  };
}

/**
 * @param {string} id
 * @param {string} name
 * @param {Record<string, unknown>} [extra]
 */
function scene(id, name, extra = {}) {
  const offsetX = typeof extra.offsetX === 'number' ? extra.offsetX : 0;
  return {
    id,
    name,
    order: typeof extra.order === 'number' ? extra.order : 0,
    cueTicks: typeof extra.cueTicks === 'number' ? extra.cueTicks : 0,
    holdTicks: TICKS_PER_FRAME,
    durationTicks: TICKS_PER_FRAME * 3,
    phrase: Object.prototype.hasOwnProperty.call(extra, 'phrase') ? extra.phrase : 'Hello there',
    layers: Array.isArray(extra.layers)
      ? extra.layers
      : [{ id: '01-head', name: '01-head', stackIndex: 0, offsetX, offsetY: 0 }],
    objectCues: [],
  };
}

/**
 * @param {any[]} scenes
 * @param {Record<string, unknown>} [extra]
 */
function project(scenes, extra = {}) {
  return {
    folderId: 'lesson',
    name: 'Lesson',
    sceneCount: scenes.length,
    durationFrames: 90,
    durationTicks: 90 * TICKS_PER_FRAME,
    narration: extra.narration ?? { status: 'missing' },
    scenes,
  };
}

/**
 * @param {any} doc
 * @returns {{ undo: any, redo: any, status: any, reload: any }}
 */
function historyButtons(doc) {
  const undo = doc.createElement('button');
  undo.id = 'history-undo';
  const redo = doc.createElement('button');
  redo.id = 'history-redo';
  const status = doc.createElement('p');
  status.id = 'history-status';
  status.hidden = true;
  const reload = doc.createElement('button');
  reload.id = 'history-reload';
  reload.hidden = true;
  reload.textContent = 'Reload';
  return { undo, redo, status, reload };
}

test('undo and redo buttons name the next step and disable when that stack is empty', () => {
  const doc = fakeDocument();
  const { undo, redo } = historyButtons(doc);
  applyHistoryButtons(undo, redo, {
    undoLabel: 'Move layer 01-head',
    redoLabel: null,
  });
  assert.equal(historyControlName('undo', 'Move layer 01-head'), 'Undo Move layer 01-head');
  assert.equal(undo.disabled, false);
  assert.equal(undo.textContent, 'Undo');
  assert.equal(undo.getAttribute('aria-label'), 'Undo Move layer 01-head');
  assert.equal(undo.getAttribute('title'), 'Undo Move layer 01-head (Ctrl+Z / Cmd+Z)');
  assert.equal(undo.title, 'Undo Move layer 01-head (Ctrl+Z / Cmd+Z)');
  assert.equal(redo.disabled, true);
  assert.equal(redo.textContent, 'Redo');
  assert.equal(redo.getAttribute('aria-label'), 'Redo');
  assert.equal(redo.getAttribute('disabled'), '');

  applyHistoryButtons(undo, redo, { undoLabel: null, redoLabel: 'Move layer 01-head' });
  assert.equal(redo.textContent, 'Redo');
  assert.equal(redo.getAttribute('aria-label'), 'Redo Move layer 01-head');
  assert.equal(redo.getAttribute('title'), 'Redo Move layer 01-head (Ctrl+Shift+Z / Cmd+Shift+Z / Ctrl+Y)');
  applyHistoryButtons(undo, redo, { undoLabel: null, redoLabel: '  ' });
  assert.equal(undo.disabled, true);
  assert.equal(undo.getAttribute('aria-label'), 'Undo');
  assert.equal(redo.disabled, true);
  assert.equal(redo.getAttribute('aria-label'), 'Redo');
});

test('keyboard undo and redo skip a phrase or cue field and run otherwise', () => {
  const phrase = { tagName: 'INPUT', type: 'text' };
  const cue = { tagName: 'INPUT', type: 'number' };
  const note = { tagName: 'TEXTAREA', type: '' };
  const scrub = { tagName: 'INPUT', type: 'range' };
  assert.equal(isHistoryTextTarget(phrase), true);
  assert.equal(isHistoryTextTarget(cue), true);
  assert.equal(isHistoryTextTarget(note), true);
  assert.equal(isHistoryTextTarget(scrub), false);
  assert.equal(historyShortcutDirection({
    key: 'z', code: 'KeyZ', ctrlKey: true, target: phrase,
  }), null);
  assert.equal(historyShortcutDirection({
    key: 'z', code: 'KeyZ', metaKey: true, target: cue,
  }), null);
  assert.equal(historyShortcutDirection({
    key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true, target: note,
  }), null);
  assert.equal(historyShortcutDirection({
    key: 'z', code: 'KeyZ', ctrlKey: true, target: scrub,
  }), 'undo');
  assert.equal(historyShortcutDirection({
    key: 'z', code: 'KeyZ', metaKey: true,
  }), 'undo');
  assert.equal(historyShortcutDirection({
    key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true,
  }), 'redo');
  assert.equal(historyShortcutDirection({
    key: 'z', code: 'KeyZ', metaKey: true, shiftKey: true,
  }), 'redo');
  assert.equal(historyShortcutDirection({
    key: 'y', code: 'KeyY', ctrlKey: true,
  }), 'redo');
  assert.equal(historyShortcutDirection({
    key: 'y', code: 'KeyY', metaKey: true,
  }), null);
  assert.equal(historyShortcutDirection({
    key: 'z', code: 'KeyZ', ctrlKey: true, altKey: true,
  }), null);
});

test('a history.stale refusal explains the outside change and offers reload', async () => {
  const doc = fakeDocument();
  const buttons = historyButtons(doc);
  const { host, dispatch } = fakeHost();
  /** @type {string[]} */
  const posts = [];
  let reloads = 0;
  let applied = 0;
  const controls = bindHistoryControls(doc, host, {
    fetchImpl: async (path, init) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') {
        return jsonResponse({ ok: true, undoLabel: 'Move layer 01-head', redoLabel: null });
      }
      posts.push(`${method} ${path}`);
      return jsonResponse({
        errors: [{
          code: 'history.stale',
          message: 'The project folder no longer matches the last recorded edit. It was left unchanged.',
        }],
      }, 400);
    },
    isActive: () => true,
    onApplied() {
      applied += 1;
    },
    onReload() {
      reloads += 1;
    },
  });
  await controls.load('lesson');
  assert.equal(buttons.undo.disabled, false);
  buttons.undo.click();
  await controls.request('undo');
  assert.equal(posts.length, 1);
  assert.equal(applied, 0);
  assert.equal(reloads, 0);
  assert.equal(buttons.status.hidden, false);
  assert.equal(buttons.status.textContent, HISTORY_STALE_MESSAGE);
  assert.match(buttons.status.textContent, /changed outside the studio/i);
  assert.equal(buttons.reload.hidden, false);
  assert.equal(buttons.reload.textContent, 'Reload');
  buttons.reload.click();
  assert.equal(reloads, 1);
  assert.equal(posts.length, 1);

  let prevented = false;
  dispatch({
    key: 'z',
    code: 'KeyZ',
    ctrlKey: true,
    target: { tagName: 'BODY' },
    preventDefault() {
      prevented = true;
    },
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(prevented, true);
  assert.equal(applied, 0);
});

test('rapid undo clicks send one history request at a time', async () => {
  const doc = fakeDocument();
  historyButtons(doc);
  const { host } = fakeHost();
  /** @type {string[]} */
  const events = [];
  /** @type {Array<() => void>} */
  const releases = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const restored = project([scene('scn_open', 'Open', { offsetX: 0 })]);
  const controls = bindHistoryControls(doc, host, {
    fetchImpl: async (path, init) => {
      if ((init?.method ?? 'GET') !== 'POST') {
        return jsonResponse({ ok: true, undoLabel: 'Move layer 01-head', redoLabel: null });
      }
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      events.push('start');
      await new Promise((resolve) => {
        releases.push(/** @type {() => void} */ (resolve));
      });
      inFlight -= 1;
      events.push('end');
      assert.equal(path, '/api/projects/lesson/history/undo');
      assert.equal(init?.method, 'POST');
      return jsonResponse({
        ok: true,
        label: 'Move layer 01-head',
        undoLabel: 'Move layer 01-head',
        redoLabel: 'Move layer 01-head',
        project: restored,
      });
    },
    isActive: () => true,
  });
  await controls.load('lesson');
  const undo = doc.getElementById('history-undo');
  const first = controls.request('undo');
  const second = controls.request('undo');
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  assert.equal(events.length, 1);
  assert.equal(events[0], 'start');
  assert.equal(maxInFlight, 1);
  const releaseFirst = releases[0];
  assert.equal(typeof releaseFirst, 'function');
  releaseFirst();
  await first;
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  assert.deepEqual(events, ['start', 'end', 'start']);
  assert.equal(maxInFlight, 1);
  const releaseSecond = releases[1];
  assert.equal(typeof releaseSecond, 'function');
  releaseSecond();
  await second;
  assert.deepEqual(events, ['start', 'end', 'start', 'end']);
  assert.equal(maxInFlight, 1);
});

test('undo refreshes the open view and restores a deleted scene selection', async () => {
  const moved = project([
    scene('scn_open', 'Open', { offsetX: 12, cueTicks: TICKS_PER_FRAME * 4 }),
  ], { narration: { status: 'present', durationTicks: 100 } });
  const restoredMove = project([
    scene('scn_open', 'Open', { offsetX: 0, cueTicks: 0 }),
  ]);
  const afterDelete = project([scene('scn_keep', 'Keep', { order: 0 })]);
  const afterUndoDelete = project([
    scene('scn_keep', 'Keep', { order: 0 }),
    scene('scn_draw', 'Draw', {
      order: 1,
      layers: [{ id: '02-hand', name: '02-hand', stackIndex: 0, offsetX: 0, offsetY: 0 }],
    }),
  ]);
  const kept = historySelectionAfterStep(moved, restoredMove, 'scn_open', '01-head');
  assert.equal(kept.sceneId, 'scn_open');
  assert.equal(kept.layerId, '01-head');
  assert.equal(kept.restoredSceneId, null);
  assert.equal(
    historySceneHref('/projects/lesson?mode=animate&scene=scn_open', kept.sceneId),
    '/projects/lesson?mode=animate&scene=scn_open',
  );

  const broughtBack = historySelectionAfterStep(afterDelete, afterUndoDelete, 'scn_keep', '01-head');
  assert.equal(broughtBack.sceneId, 'scn_draw');
  assert.equal(broughtBack.restoredSceneId, 'scn_draw');
  assert.equal(broughtBack.layerId, '02-hand');
  assert.equal(
    historySceneHref('/projects/lesson?mode=compose&scene=scn_keep', broughtBack.sceneId),
    '/projects/lesson?mode=compose&scene=scn_draw',
  );

  const gone = historySelectionAfterStep(
    project([scene('scn_added', 'Added', { order: 0 }), scene('scn_keep', 'Keep', { order: 1 })]),
    project([scene('scn_keep', 'Keep', { order: 0 })]),
    'scn_added',
    'missing-layer',
  );
  assert.equal(gone.sceneId, 'scn_keep');
  assert.equal(gone.layerId, '01-head');
  assert.equal(
    historySceneHref('/projects/lesson?mode=deliver&scene=scn_added', gone.sceneId),
    '/projects/lesson?mode=deliver&scene=scn_keep',
  );

  const doc = fakeDocument();
  historyButtons(doc);
  const { host } = fakeHost();
  let pageReloads = 0;
  /** @type {any} */
  let painted = null;
  const controls = bindHistoryControls(doc, host, {
    fetchImpl: async (path, init) => {
      if ((init?.method ?? 'GET') !== 'POST') {
        return jsonResponse({ ok: true, undoLabel: 'Delete scene Draw', redoLabel: null });
      }
      assert.equal(path, '/api/projects/lesson/history/undo');
      return jsonResponse({
        ok: true,
        label: 'Delete scene Draw',
        undoLabel: null,
        redoLabel: 'Delete scene Draw',
        project: afterUndoDelete,
      });
    },
    isActive: () => true,
    onApplied(result) {
      const selection = historySelectionAfterStep(
        afterDelete,
        result.project,
        'scn_keep',
        '01-head',
      );
      const sceneList = doc.createElement('ul');
      const sceneEmpty = doc.createElement('p');
      const layerList = doc.createElement('ul');
      const layerEmpty = doc.createElement('p');
      const facts = doc.createElement('div');
      const timing = doc.createElement('ul');
      const timeline = doc.createElement('div');
      const narration = doc.createElement('div');
      const preflight = doc.createElement('ul');
      const selectedScene = renderComposeSceneList(
        doc,
        sceneList,
        sceneEmpty,
        result.project,
        selection.sceneId,
      );
      const selectedLayer = renderComposeLayerList(
        doc,
        layerList,
        layerEmpty,
        result.project,
        selectedScene,
        selection.layerId,
      );
      const factView = renderComposeFacts(doc, facts, result.project, selectedScene, selectedLayer);
      const view = sceneTimingView(result.project);
      renderSceneTimingList(doc, timing, view, { onSave() {}, onJump() {} });
      renderTimeline(doc, timeline, view, selectedScene, 0, {
        onSeek() {},
        onSelectScene() {},
        onEdit() {},
        onReject() {},
      });
      renderAnimateNarration(doc, narration, result.project);
      renderPreflight(doc, preflight, result.project);
      painted = {
        selectedScene,
        selectedLayer,
        factView,
        sceneList,
        layerList,
        timing,
        timeline,
        narration,
        preflight,
        href: historySceneHref('/projects/lesson?mode=compose&scene=scn_keep', selectedScene),
        project: result.project,
      };
    },
    onReload() {
      pageReloads += 1;
    },
  });
  await controls.load('lesson');
  await controls.request('undo');
  assert.ok(painted);
  assert.equal(pageReloads, 0);
  assert.equal(painted.selectedScene, 'scn_draw');
  assert.equal(painted.selectedLayer, '02-hand');
  assert.equal(painted.href, '/projects/lesson?mode=compose&scene=scn_draw');
  const currentScene = walk(painted.sceneList).find((el) => el.getAttribute?.('aria-current') === 'true');
  assert.equal(currentScene?.getAttribute('data-scene-id'), 'scn_draw');
  const currentLayer = walk(painted.layerList).find((el) => el.getAttribute?.('aria-current') === 'true');
  assert.equal(currentLayer?.getAttribute('data-layer-id'), '02-hand');
  assert.equal(painted.factView.sceneName, 'Draw');
  assert.equal(painted.factView.layerName, '02-hand');
  assert.equal(doc.getElementById('scene-cue-scn_draw')?.value, '0:00.00');
  assert.match(textOf(painted.timeline), /Draw/);
  assert.match(textOf(painted.narration), /Add narration/);
  const narrationChip = walk(painted.preflight).find((el) => el.getAttribute?.('data-preflight') === 'narration');
  assert.equal(narrationChip?.getAttribute('data-state'), 'missing');
  assert.equal(doc.getElementById('history-redo').getAttribute('aria-label'), 'Redo Delete scene Draw');
  assert.equal(doc.getElementById('history-undo').disabled, true);

  const stillDoc = fakeDocument();
  const stillList = stillDoc.createElement('ul');
  const stillEmpty = stillDoc.createElement('p');
  const stillLayer = renderComposeLayerList(
    stillDoc,
    stillList,
    stillEmpty,
    restoredMove,
    'scn_open',
    '01-head',
  );
  assert.equal(stillLayer, '01-head');
  assert.equal(restoredMove.scenes[0].layers[0].offsetX, 0);
  assert.equal(moved.scenes[0].layers[0].offsetX, 12);
  const phrase = stillDoc.createElement('input');
  phrase.type = 'text';
  const cue = stillDoc.createElement('input');
  cue.type = 'number';
  assert.equal(historyShortcutDirection({
    key: 'z', ctrlKey: true, code: 'KeyZ', target: phrase,
  }), null);
  assert.equal(historyShortcutDirection({
    key: 'z', metaKey: true, code: 'KeyZ', target: cue,
  }), null);
});

test('shortcuts on the project page undo a step and ignore text fields', async () => {
  const doc = fakeDocument();
  historyButtons(doc);
  const { host, dispatch } = fakeHost();
  /** @type {string[]} */
  const posts = [];
  let active = true;
  const controls = bindHistoryControls(doc, host, {
    fetchImpl: async (path, init) => {
      if ((init?.method ?? 'GET') !== 'POST') {
        return jsonResponse({
          ok: true,
          undoLabel: 'Move layer 01-head',
          redoLabel: 'Hide layer 01-head',
        });
      }
      posts.push(path);
      const direction = path.endsWith('/redo') ? 'redo' : 'undo';
      return jsonResponse({
        ok: true,
        label: direction === 'undo' ? 'Move layer 01-head' : 'Hide layer 01-head',
        undoLabel: direction === 'undo' ? null : 'Move layer 01-head',
        redoLabel: direction === 'undo' ? 'Move layer 01-head' : null,
        project: project([scene('scn_open', 'Open')]),
      });
    },
    isActive: () => active,
  });
  await controls.load('lesson');

  const phrase = doc.createElement('input');
  phrase.type = 'text';
  let phrasePrevented = false;
  dispatch({
    key: 'z',
    code: 'KeyZ',
    ctrlKey: true,
    target: phrase,
    preventDefault() {
      phrasePrevented = true;
    },
  });
  const cue = doc.createElement('input');
  cue.type = 'number';
  dispatch({
    key: 'z',
    code: 'KeyZ',
    metaKey: true,
    target: cue,
    preventDefault() {
      phrasePrevented = true;
    },
  });
  for (let i = 0; i < 4; i += 1) await Promise.resolve();
  assert.equal(phrasePrevented, false);
  assert.deepEqual(posts, []);

  dispatch({
    key: 'z',
    code: 'KeyZ',
    metaKey: true,
    target: { tagName: 'BUTTON' },
    preventDefault() {},
  });
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  assert.deepEqual(posts, ['/api/projects/lesson/history/undo']);

  await controls.load('lesson');
  posts.length = 0;
  dispatch({
    key: 'Z',
    code: 'KeyZ',
    ctrlKey: true,
    shiftKey: true,
    target: { tagName: 'BUTTON' },
    preventDefault() {},
  });
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  assert.deepEqual(posts, ['/api/projects/lesson/history/redo']);

  await controls.load('lesson');
  posts.length = 0;
  dispatch({
    key: 'y',
    code: 'KeyY',
    ctrlKey: true,
    target: { tagName: 'BUTTON' },
    preventDefault() {},
  });
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  assert.deepEqual(posts, ['/api/projects/lesson/history/redo']);

  active = false;
  posts.length = 0;
  dispatch({
    key: 'z',
    code: 'KeyZ',
    ctrlKey: true,
    target: { tagName: 'BUTTON' },
    preventDefault() {},
  });
  for (let i = 0; i < 4; i += 1) await Promise.resolve();
  assert.deepEqual(posts, []);
});

test('the project top bar wires undo and redo without reloading the page', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const topbarStart = html.indexOf('class="project-topbar"');
  const topbarEnd = html.indexOf('</header>', topbarStart);
  const topbar = html.slice(topbarStart, topbarEnd);
  assert.match(topbar, /id="history-undo"/);
  assert.match(topbar, /id="history-redo"/);
  assert.match(topbar, /id="history-status"/);
  assert.match(topbar, /id="history-reload"/);
  assert.match(topbar, />Reload</);
  const proposalStart = html.indexOf('id="view-proposal"');
  const proposal = html.slice(proposalStart);
  assert.equal(/id="history-undo"/.test(proposal), false);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /from '\.\/history-controls\.js'/);
  assert.match(js, /bindHistoryControls/);
  assert.match(js, /historySelectionAfterStep/);
  assert.match(js, /historySceneHref/);
  const applyStart = js.indexOf('function applyHistoryProject');
  const applyEnd = js.indexOf('function applyProposalView');
  assert.ok(applyStart >= 0 && applyEnd > applyStart);
  const applyBody = js.slice(applyStart, applyEnd);
  assert.match(applyBody, /applyTimingView/);
  assert.match(applyBody, /applyComposeScenes/);
  assert.match(applyBody, /showComposeCuePreview/);
  assert.match(applyBody, /renderPreflight/);
  assert.match(applyBody, /history\.replaceState/);
  assert.match(applyBody, /void applyTimingView\(view\)/);
  assert.doesNotMatch(applyBody, /await .*picture/);
  assert.match(applyBody, /focusComposeSceneRow/);
  assert.equal(/location\.reload/.test(applyBody), false);
  assert.equal(/location\.assign/.test(applyBody), false);
  assert.match(js, /noteStudioHistory/);
});

test('a queued history step cannot run on a newly opened project', async () => {
  const doc = fakeDocument();
  historyButtons(doc);
  const { host } = fakeHost();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let waiting = false;
  const posts = [];
  const controls = bindHistoryControls(doc, host, {
    async beforeStep() { waiting = true; await gate; },
    async fetchImpl(path, init) {
      if (init?.method === 'POST') {
        posts.push(path);
        return jsonResponse({ ok: true, undoLabel: null, redoLabel: 'Edit', project: project([]) });
      }
      return jsonResponse({ ok: true, undoLabel: 'Edit', redoLabel: null });
    },
  });
  await controls.load('first');
  const undo = controls.request('undo');
  for (let i = 0; i < 5 && !waiting; i += 1) await Promise.resolve();
  assert.equal(waiting, true);
  controls.clear();
  await controls.load('second');
  release();
  const result = await undo;
  assert.equal(result.ok, false);
  assert.deepEqual(posts, []);
});

test('a saved edit during an undo refreshes the history buttons after the step', async () => {
  const doc = fakeDocument();
  const buttons = historyButtons(doc);
  const { host } = fakeHost();
  let release = () => {};
  let entered = () => {};
  const applying = new Promise((resolve) => { entered = () => resolve(undefined); });
  const gate = new Promise((resolve) => { release = () => resolve(undefined); });
  let labels = { undoLabel: 'Reorder scenes', redoLabel: null };
  const controls = bindHistoryControls(doc, host, {
    async fetchImpl(path, init) {
      if (init?.method === 'POST') {
        labels = { undoLabel: null, redoLabel: 'Reorder scenes' };
        return jsonResponse({ ok: true, ...labels, project: project([]) });
      }
      return jsonResponse({ ok: true, ...labels });
    },
    async onApplied() { entered(); await gate; },
  });
  await controls.load('lesson');
  const undo = controls.request('undo');
  await applying;
  labels = { undoLabel: 'Hide layer Play symbol', redoLabel: null };
  await controls.noteEdit();
  release();
  await undo;
  assert.equal(buttons.undo.disabled, false);
  assert.equal(buttons.undo.textContent, 'Undo');
  assert.equal(buttons.redo.disabled, true);
});

test('successful history steps announce their actual labels after each trigger, and empty history stays quiet', async () => {
  const doc = fakeDocument();
  const buttons = historyButtons(doc);
  const { host } = fakeHost();
  const labels = { undoLabel: 'Set opening word', redoLabel: null };
  const posts = [];
  const controls = bindHistoryControls(doc, host, {
    fetchImpl: async (path, init) => {
      if (init?.method !== 'POST') return jsonResponse({ ok: true, ...labels });
      posts.push(path);
      const undo = path.endsWith('/undo');
      return jsonResponse({ ok: true, label: 'Set opening word',
        undoLabel: undo ? null : 'Set opening word',
        redoLabel: undo ? 'Set opening word' : null,
        project: project([scene('scn_open', 'Open')]) });
    },
    isActive: () => true,
  });
  await controls.load('lesson');
  await controls.request('undo');
  assert.equal(buttons.status.textContent, 'Undone: Set opening word');
  assert.equal(buttons.status.hidden, false);
  await controls.request('redo');
  assert.equal(buttons.status.textContent, 'Redone: Set opening word');
  await controls.request('undo');
  await controls.request('undo');
  assert.equal(buttons.status.textContent, '');
  assert.equal(buttons.status.hidden, true);
  assert.equal(posts.length, 3, 'Empty history must not write');
});

test('an empty keyboard Undo clears the last notice without posting or announcing', async () => {
  const doc = fakeDocument();
  const buttons = historyButtons(doc);
  const announcement = doc.createElement('p');
  announcement.id = 'timing-announcement';
  const { host, dispatch } = fakeHost();
  const posts = [];
  const controls = bindHistoryControls(doc, host, {
    fetchImpl: async (path, init) => {
      if (init?.method !== 'POST') return jsonResponse({ ok: true, undoLabel: 'Set opening word', redoLabel: null });
      posts.push(path);
      return jsonResponse({ ok: true, label: 'Set opening word', undoLabel: null, redoLabel: 'Set opening word',
        project: project([scene('scn_open', 'Open')]) });
    },
    isActive: () => true,
  });
  await controls.load('lesson');
  await controls.request('undo');
  assert.equal(announcement.textContent, 'Undone: Set opening word');
  dispatch({ key: 'z', code: 'KeyZ', ctrlKey: true, target: { tagName: 'BUTTON' }, preventDefault() {} });
  assert.equal(buttons.status.hidden, true);
  assert.equal(announcement.textContent, '');
  assert.deepEqual(posts, ['/api/projects/lesson/history/undo']);
});
