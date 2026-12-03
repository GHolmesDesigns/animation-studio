import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyComposeTraceButtonState,
  COMPOSE_TRACE_MARK_TRACED,
  COMPOSE_TRACE_MARK_UNTRACED,
  COMPOSE_TRACE_WIPE_MARK,
  composeLayerTraceMark,
  composeTraceDisabledReason,
  composeTraceErrorMessage,
  composeTraceProgressLabel,
  composeTraceProgressRatio,
  postComposeSceneTrace,
  setComposeTraceStatus,
} from './compose-trace.js';
import {
  composeLayersFromScene,
  renderComposeLayerList,
} from './compose-layers.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @returns {any}
 */
function composeDocument() {
  /** @type {Map<string, any>} */
  const byId = new Map();

  /**
   * @param {string} tag
   */
  function createElement(tag) {
    let id = '';
    let textContent = '';
    /** @type {any} */
    const el = {
      tag,
      children: /** @type {any[]} */ ([]),
      attrs: /** @type {Record<string, string>} */ ({}),
      listeners: /** @type {Record<string, ((...args: any[]) => void)[]>} */ ({}),
      className: '',
      hidden: false,
      disabled: false,
      type: '',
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
       * @param {(...args: any[]) => void} fn
       */
      addEventListener(type, fn) {
        if (!el.listeners[type]) el.listeners[type] = [];
        el.listeners[type].push(fn);
      },
    };
    if (tag === 'button') el.type = 'button';
    return el;
  }

  return {
    createElement,
    getElementById(id) {
      return byId.get(id) ?? null;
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
 * @param {string[]} lines
 * @param {number} [status]
 */
function ndjsonResponse(lines, status = 200) {
  const text = `${lines.join('\n')}\n`;
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        if (String(name).toLowerCase() === 'content-type') {
          return 'application/x-ndjson; charset=utf-8';
        }
        return null;
      },
    },
    body: {
      getReader() {
        return {
          async read() {
            if (offset >= bytes.length) return { done: true, value: undefined };
            const value = bytes.slice(offset);
            offset = bytes.length;
            return { done: false, value };
          },
        };
      },
    },
    async json() {
      throw new Error('NDJSON responses are not JSON');
    },
  };
}

/**
 * @param {unknown} body
 * @param {number} [status]
 */
function jsonResponse(body, status = 400) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        if (String(name).toLowerCase() === 'content-type') return 'application/json';
        return null;
      },
    },
    body: null,
    async json() {
      return body;
    },
  };
}

function sampleImportedProject() {
  return {
    folderId: 'cut',
    name: 'Cut',
    scenes: [
      {
        id: 'scn_001',
        name: 'Scene',
        layers: [
          { id: 'lyr_head', name: '01-head', stackIndex: 0, hasPaths: false },
          { id: 'lyr_desk', name: '10-desk', stackIndex: 1, hasPaths: false },
          { id: 'lyr_mark', name: '30-mark', stackIndex: 2, hasPaths: false },
        ],
      },
    ],
  };
}

function sampleTracedProject() {
  return {
    folderId: 'cut',
    name: 'Cut',
    scenes: [
      {
        id: 'scn_001',
        name: 'Scene',
        layers: [
          { id: 'lyr_head', name: '01-head', stackIndex: 0, hasPaths: true },
          { id: 'lyr_desk', name: '10-desk', stackIndex: 1, hasPaths: true },
          { id: 'lyr_mark', name: '30-mark', stackIndex: 2, hasPaths: false },
        ],
      },
    ],
  };
}

function sampleFullyTracedProject() {
  return {
    folderId: 'cut',
    name: 'Cut',
    scenes: [
      {
        id: 'scn_001',
        name: 'Scene',
        layers: [
          { id: 'lyr_head', name: '01-head', stackIndex: 0, hasPaths: true },
          { id: 'lyr_desk', name: '10-desk', stackIndex: 1, hasPaths: true },
        ],
      },
    ],
  };
}

test('Compose markup exposes Trace scene progress, cancel, and reason', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const compose = html.slice(
    html.indexOf('id="mode-panel-compose"'),
    html.indexOf('id="mode-panel-animate"'),
  );
  assert.match(compose, /id="compose-scene-trace"/);
  assert.match(compose, />Trace scene</);
  assert.match(compose, /id="compose-trace-progress"/);
  assert.match(compose, /id="compose-trace-progress-label"[^>]*aria-live="polite"/);
  assert.match(compose, /id="compose-trace-progress-bar"/);
  assert.match(compose, /id="compose-trace-cancel"/);
  assert.match(compose, /id="compose-trace-reason"/);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /from '\.\/compose-trace\.js'/);
  assert.match(js, /postComposeSceneTrace/);
  assert.match(js, /compose-scene-trace/);
});

test('disabled reason covers empty scene, pathless layers, and every layer already traced', () => {
  assert.equal(composeTraceDisabledReason(null, null), 'Select a scene to trace.');
  assert.equal(
    composeTraceDisabledReason({ scenes: [{ id: 'scn_001', layers: [] }] }, 'scn_001'),
    'This scene has no layers to trace.',
  );
  assert.equal(composeTraceDisabledReason(sampleImportedProject(), 'scn_001'), '');
  assert.equal(
    composeTraceDisabledReason(sampleFullyTracedProject(), 'scn_001'),
    'Every layer already has paths.',
  );
  // Wipe layers without paths keep the button enabled.
  assert.equal(composeTraceDisabledReason(sampleTracedProject(), 'scn_001'), '');
});

test('layer marks are traced, untraced, or pen cannot draw', () => {
  assert.equal(
    composeLayerTraceMark({ name: '01-head', hasPaths: true }),
    COMPOSE_TRACE_MARK_TRACED,
  );
  assert.equal(
    composeLayerTraceMark({ name: '01-head', hasPaths: false }),
    COMPOSE_TRACE_MARK_UNTRACED,
  );
  assert.equal(
    composeLayerTraceMark({ name: '30-mark', hasPaths: false }, ['30-mark']),
    COMPOSE_TRACE_WIPE_MARK,
  );
});

test('progress label and ratio follow NDJSON done/total', () => {
  assert.equal(
    composeTraceProgressLabel({ layer: '01-head', done: 1, total: 3 }),
    'Tracing 01-head (1 of 3)',
  );
  assert.equal(composeTraceProgressRatio({ done: 1, total: 4 }), 0.25);
  assert.equal(composeTraceProgressRatio({}), 0);
});

test('stubbed NDJSON stream reports progress then refreshes the project', async () => {
  const before = sampleImportedProject();
  const after = sampleTracedProject();
  /** @type {string[]} */
  const labels = [];
  const fetchImpl = async (path, init) => {
    assert.match(String(path), /\/scenes\/scene-trace$/);
    assert.equal(init?.method, 'POST');
    assert.equal(JSON.parse(String(init?.body)).sceneId, 'scn_001');
    return ndjsonResponse([
      JSON.stringify({ type: 'progress', layer: '01-head', step: 'proposePaths', done: 1, total: 3 }),
      JSON.stringify({ type: 'progress', layer: '10-desk', step: 'approve', done: 2, total: 3 }),
      JSON.stringify({
        type: 'done',
        ok: true,
        unchanged: false,
        regionsResolved: 2,
        tracedLayers: ['01-head', '10-desk'],
        skippedLayers: [],
        sceneWipeLayers: ['30-mark'],
        project: after,
      }),
    ]);
  };

  const result = await postComposeSceneTrace(fetchImpl, 'cut', 'scn_001', {
    onProgress(event) {
      labels.push(composeTraceProgressLabel(event));
    },
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(labels, [
    'Tracing 01-head (1 of 3)',
    'Tracing 10-desk (2 of 3)',
  ]);
  assert.deepEqual(result.project, after);
  assert.deepEqual(result.tracedLayers, ['01-head', '10-desk']);
  assert.deepEqual(result.sceneWipeLayers, ['30-mark']);
  assert.notDeepEqual(result.project, before);
});

test('cancel mid-stream leaves the project unchanged', async () => {
  const controller = new AbortController();
  const fetchImpl = async (_path, init) => {
    init?.signal?.addEventListener('abort', () => {}, { once: true });
    controller.abort();
    const err = new Error('aborted');
    err.name = 'AbortError';
    throw err;
  };
  const result = await postComposeSceneTrace(fetchImpl, 'cut', 'scn_001', {
    signal: controller.signal,
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.cancelled, true);
  assert.equal(result.projectUnchanged, true);
  assert.match(result.message, /cancelled/i);
});

test('refusal keeps the server message and does not invent a project', async () => {
  const fetchImpl = async () => jsonResponse({
    ok: false,
    errors: [{ code: 'scene.empty', message: 'This scene has no layers to trace.' }],
  }, 400);
  const result = await postComposeSceneTrace(fetchImpl, 'cut', 'scn_001');
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.message, 'This scene has no layers to trace.');
  assert.equal(result.projectUnchanged, true);
  assert.equal(composeTraceErrorMessage({
    errors: [{ message: 'This scene has no layers to trace.' }],
  }), 'This scene has no layers to trace.');
});

test('stream error event with trace.cancelled is treated as cancel', async () => {
  const fetchImpl = async () => ndjsonResponse([
    JSON.stringify({ type: 'progress', layer: '01-head', step: 'proposePaths', done: 1, total: 2 }),
    JSON.stringify({
      type: 'error',
      ok: false,
      errors: [{ code: 'trace.cancelled', message: 'Scene tracing was cancelled.' }],
    }),
  ]);
  const result = await postComposeSceneTrace(fetchImpl, 'cut', 'scn_001');
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.cancelled, true);
  assert.equal(result.projectUnchanged, true);
});

test('dock refresh marks drawable layers traced and wipe layers as pen cannot draw', () => {
  const doc = composeDocument();
  const list = doc.createElement('ul');
  const empty = doc.createElement('p');
  empty.hidden = true;
  const project = sampleTracedProject();
  renderComposeLayerList(doc, list, empty, project, 'scn_001', null, {
    wipeLayerNames: ['30-mark'],
    layerTraceMark: composeLayerTraceMark,
  });
  const marks = walk(list)
    .filter((el) => el.className === 'type-caption compose-layer-trace-mark')
    .map((el) => el.textContent);
  assert.deepEqual(marks, [
    COMPOSE_TRACE_MARK_TRACED,
    COMPOSE_TRACE_MARK_TRACED,
    COMPOSE_TRACE_WIPE_MARK,
  ]);
  assert.deepEqual(
    composeLayersFromScene(project.scenes[0]).map((layer) => layer.hasPaths),
    [true, true, false],
  );
});

test('Trace scene button is disabled with a reason when every layer has paths', () => {
  const button = {
    disabled: false,
    attrs: /** @type {Record<string, string>} */ ({}),
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
  };
  const reasonEl = { textContent: '', hidden: true };
  const reason = composeTraceDisabledReason(sampleFullyTracedProject(), 'scn_001');
  applyComposeTraceButtonState(
    /** @type {any} */ (button),
    reasonEl,
    reason,
  );
  assert.equal(button.disabled, true);
  assert.equal(reasonEl.hidden, false);
  assert.equal(reasonEl.textContent, 'Every layer already has paths.');
  assert.equal(button.attrs['aria-describedby'], 'compose-trace-reason');

  setComposeTraceStatus(reasonEl, '');
  assert.equal(reasonEl.hidden, true);
  assert.equal(reasonEl.textContent, '');
});
