import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  composePreviewPath,
  composeSceneCueFrame,
  composeSceneCueTicks,
  fetchComposePreviewPng,
  setComposePreviewStatus,
} from './compose-preview.js';
import { renderComposeSceneList } from './compose-scenes.js';
import { cuePreviewFrame, TICKS_PER_FRAME } from './scene-timing.js';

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
    return el;
  }

  const list = createElement('ul');
  list.id = 'compose-scene-list';
  const empty = createElement('p');
  empty.id = 'compose-scene-empty';
  empty.hidden = true;
  const status = createElement('p');
  status.id = 'compose-preview-status';
  status.hidden = true;

  return {
    createElement,
    list,
    empty,
    status,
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
 * @param {string} source
 * @param {string} start
 * @param {string} end
 */
function sliceBetween(source, start, end) {
  const from = source.indexOf(start);
  assert.ok(from !== -1, `missing ${start}`);
  const to = source.indexOf(end, from);
  assert.ok(to !== -1, `missing ${end}`);
  return source.slice(from, to);
}

test('Compose requests the preview still at the selected scene cue', async () => {
  const project = {
    scenes: [
      { id: 'scn_open', name: 'Open', order: 0, cueTicks: 0 },
      { id: 'scn_draw', name: 'Draw', order: 1, cueTicks: 15 * TICKS_PER_FRAME },
    ],
  };
  assert.equal(composeSceneCueTicks(project, 'scn_draw'), 15 * TICKS_PER_FRAME);
  assert.equal(composeSceneCueFrame(project, 'scn_draw'), cuePreviewFrame(15));
  assert.equal(
    composePreviewPath('lesson', 15),
    '/api/projects/lesson/preview?frame=15&format=png',
  );

  /** @type {{ url: string, init?: RequestInit }[]} */
  const calls = [];
  const result = await fetchComposePreviewPng({
    projectId: 'lesson',
    frame: composeSceneCueFrame(project, 'scn_draw'),
    fetch: async (url, init) => {
      calls.push({ url: String(url), init });
      return {
        ok: true,
        status: 200,
        async blob() {
          return new Blob(['png-bytes'], { type: 'image/png' });
        },
      };
    },
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.frame, 15);
    assert.equal(result.url, '/api/projects/lesson/preview?frame=15&format=png');
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, '/api/projects/lesson/preview?frame=15&format=png');
  assert.equal(/** @type {any} */ (calls[0]?.init?.headers)?.Accept, 'image/png');

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /from '\.\/compose-preview\.js'/);
  assert.match(js, /showComposeCuePreview/);
  assert.match(js, /composeSceneFinishedFrame/);
  assert.match(js, /fetchComposePreviewPng/);
  assert.equal(/renderStudioPreviewFrame|createRenderer|second renderer/.test(js), false);

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const compose = sliceBetween(html, 'id="mode-panel-compose"', 'id="mode-panel-animate"');
  assert.match(compose, /id="compose-preview-frame"/);
  assert.match(compose, /id="compose-preview-status"/);
  assert.equal(/btn-play|btn-pause|id="scrub"|transport/i.test(compose), false);
});

test('a Compose preview error is visible and the scene list remains', async () => {
  const doc = composeDocument();
  const project = {
    scenes: [
      { id: 'scn_a', name: 'Alpha', order: 0, cueTicks: 0 },
      { id: 'scn_b', name: 'Beta', order: 1, cueTicks: 10 * TICKS_PER_FRAME },
    ],
  };
  const selected = renderComposeSceneList(doc, doc.list, doc.empty, project, 'scn_b');
  assert.equal(selected, 'scn_b');
  const buttonsBefore = walk(doc.list).filter((el) => el.className === 'compose-scene-button');
  assert.equal(buttonsBefore.length, 2);

  const result = await fetchComposePreviewPng({
    projectId: 'lesson',
    frame: composeSceneCueFrame(project, 'scn_b'),
    fetch: async () => ({
      ok: false,
      status: 500,
      async blob() {
        throw new Error('no body');
      },
    }),
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    setComposePreviewStatus(doc.status, result.message);
    assert.match(result.message, /scene preview at 0:00\.33/);
  }
  assert.equal(doc.status.hidden, false);
  assert.match(doc.status.textContent, /Could not load the scene preview at 0:00\.33/);

  const buttonsAfter = walk(doc.list).filter((el) => el.className === 'compose-scene-button');
  assert.equal(buttonsAfter.length, 2);
  assert.equal(buttonsAfter[0].getAttribute('data-scene-id'), 'scn_a');
  assert.equal(buttonsAfter[1].getAttribute('data-scene-id'), 'scn_b');
  assert.equal(buttonsAfter[1].getAttribute('aria-current'), 'true');
  assert.equal(doc.empty.hidden, true);
});

test('returning to Animate keeps the frame Compose did not change', () => {
  const animate = { currentFrame: 42, scrub: '42' };
  const project = {
    scenes: [
      { id: 'scn_open', cueTicks: 0 },
      { id: 'scn_hold', cueTicks: 22 * TICKS_PER_FRAME },
    ],
  };
  const composeFrame = composeSceneCueFrame(project, 'scn_hold');
  assert.equal(composeFrame, 22);
  assert.equal(animate.currentFrame, 42);
  assert.equal(animate.scrub, '42');

  const moduleSource = readFileSync(join(ROOT, 'studio', 'compose-preview.js'), 'utf8');
  assert.equal(/currentFrame|scrub\.value|setTimelinePlayhead/.test(moduleSource), false);
  assert.match(moduleSource, /never owns Animate's playhead/);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  const previewFn = sliceBetween(js, 'async function showComposeCuePreview', 'function applyComposeScenes');
  assert.match(previewFn, /fetchComposePreviewPng/);
  assert.equal(/currentFrame\s*=/.test(previewFn), false);
  assert.equal(/scrub\.value/.test(previewFn), false);
  assert.equal(/setTimelinePlayhead/.test(previewFn), false);
  assert.equal(/\bshowFrame\(/.test(previewFn), false);

  const selectMode = sliceBetween(js, 'function selectEditorMode', 'async function loadHome');
  assert.match(selectMode, /stopPlayback/);
  assert.match(selectMode, /showComposeCuePreview/);
  assert.equal(/currentFrame\s*=/.test(selectMode), false);
  assert.equal(/\bshowFrame\(/.test(selectMode), false);
});

test('opening Compose does not write timing and does not start an export', () => {
  const moduleSource = readFileSync(join(ROOT, 'studio', 'compose-preview.js'), 'utf8');
  assert.match(moduleSource, /does not write timing and does not start an export/);
  assert.equal(/method:\s*['"]POST['"]/.test(moduleSource), false);
  assert.equal(/timing\/(scene-cue|scene-hold|object)/.test(moduleSource), false);
  assert.equal(/\/api\/projects\/[^'"]+\/export/.test(moduleSource), false);
  assert.equal(/from '\.\.\/src\//.test(moduleSource), false);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  const selectMode = sliceBetween(js, 'function selectEditorMode', 'async function loadHome');
  assert.equal(/method:\s*['"]POST['"]/.test(selectMode), false);
  assert.equal(/timing\/(scene-cue|scene-hold|object)/.test(selectMode), false);
  assert.equal(/\bloadProject\b/.test(selectMode), false);
  assert.equal(/startExport|btnExport\.click|\/export\b/.test(selectMode), false);

  const selectScene = sliceBetween(js, 'function selectComposeScene', 'function selectEditorMode');
  assert.equal(/method:\s*['"]POST['"]/.test(selectScene), false);
  assert.equal(/timing\/(scene-cue|scene-hold|object)/.test(selectScene), false);
  assert.equal(/\bloadProject\b/.test(selectScene), false);
  assert.equal(/startExport|btnExport\.click|\/export\b/.test(selectScene), false);
  assert.match(selectScene, /showComposeCuePreview/);
});
