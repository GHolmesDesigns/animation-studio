import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  composeSceneHref,
  composeSceneIdAfterAdd,
  composeSceneIdAfterDuplicate,
  composeSceneIdsAfterMove,
  composeSceneMoveAllowed,
  composeScenesFromSummary,
  parseComposeScene,
  postComposeSceneWrite,
  renderComposeSceneList,
  resolveComposeSceneId,
  setComposeSceneStatus,
} from './compose-scenes.js';
import { editorModeHref, parseEditorMode } from './editor-mode.js';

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
      /**
       * @param {string} type
       */
      click(type = 'click') {
        for (const fn of el.listeners[type] ?? []) fn();
      },
    };
    return el;
  }

  const list = createElement('ul');
  list.id = 'compose-scene-list';
  const empty = createElement('p');
  empty.id = 'compose-scene-empty';
  empty.hidden = true;

  return {
    createElement,
    list,
    empty,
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

test('Compose lists scenes in project summary order by name', () => {
  const project = {
    folderId: 'lesson',
    name: 'Week one',
    scenes: [
      { id: 'scn_open', name: 'Open', order: 0 },
      { id: 'scn_draw', name: 'Draw', order: 1 },
      { id: 'scn_hold', name: 'Hold', order: 2 },
    ],
  };
  assert.deepEqual(
    composeScenesFromSummary(project).map((scene) => [scene.id, scene.name]),
    [
      ['scn_open', 'Open'],
      ['scn_draw', 'Draw'],
      ['scn_hold', 'Hold'],
    ],
  );

  const doc = composeDocument();
  const selected = renderComposeSceneList(doc, doc.list, doc.empty, project, 'scn_draw');
  assert.equal(selected, 'scn_draw');
  assert.equal(doc.empty.hidden, true);
  const buttons = walk(doc.list).filter((el) => el.className === 'compose-scene-button');
  assert.deepEqual(
    buttons.map((button) => [button.getAttribute('data-scene-id'), button.textContent]),
    [
      ['scn_open', 'Open'],
      ['scn_draw', 'Draw'],
      ['scn_hold', 'Hold'],
    ],
  );
  assert.equal(buttons[1].getAttribute('aria-current'), 'true');
  assert.equal(buttons[0].getAttribute('aria-current'), null);

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  assert.match(html, /id="compose-scene-list"/);
  assert.match(html, /id="compose-scene-empty"/);
  assert.match(html, /id="compose-scene-add"/);
  assert.match(html, /id="compose-scene-status"/);
  assert.equal(/Compose comes later/.test(html), false);
});

test('reloading or opening a direct link restores Compose and the selected scene', () => {
  assert.equal(parseComposeScene('/projects/lesson?mode=compose&scene=scn_draw'), 'scn_draw');
  assert.equal(parseComposeScene('/projects/lesson?scene=scn_hold&mode=compose'), 'scn_hold');
  assert.equal(parseComposeScene('/projects/lesson?mode=compose'), null);
  assert.equal(parseComposeScene('/projects/lesson?mode=compose&scene='), null);
  assert.equal(parseComposeScene('?mode=compose&scene=scn_open#main'), 'scn_open');
  assert.equal(parseComposeScene('scn_open'), 'scn_open');

  const href = composeSceneHref('/projects/lesson', 'compose', 'scn_draw');
  assert.equal(href, '/projects/lesson?mode=compose&scene=scn_draw');
  assert.equal(parseEditorMode(href), 'compose');
  assert.equal(parseComposeScene(href), 'scn_draw');

  assert.equal(
    composeSceneHref('/projects/lesson?mode=animate&x=1', 'compose', 'scn_hold'),
    '/projects/lesson?mode=compose&x=1&scene=scn_hold',
  );
  assert.equal(
    composeSceneHref('/projects/lesson?mode=compose&scene=scn_draw', 'animate', 'scn_draw'),
    '/projects/lesson?mode=animate&scene=scn_draw',
  );
  assert.equal(
    composeSceneHref(editorModeHref('/projects/lesson', 'compose'), 'compose', null),
    '/projects/lesson?mode=compose',
  );

  const scenes = composeScenesFromSummary({
    scenes: [
      { id: 'scn_open', name: 'Open' },
      { id: 'scn_draw', name: 'Draw' },
    ],
  });
  assert.equal(resolveComposeSceneId(scenes, 'scn_draw'), 'scn_draw');
  assert.equal(resolveComposeSceneId(scenes, 'missing'), 'scn_open');
  assert.equal(resolveComposeSceneId(scenes, null), 'scn_open');
  assert.equal(resolveComposeSceneId([], 'scn_draw'), null);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /from '\.\/compose-scenes\.js'/);
  assert.match(js, /parseComposeScene\(window\.location\.search\)/);
  assert.match(js, /composeSceneHref/);
  assert.match(js, /history\.pushState/);
  assert.match(js, /postComposeSceneWrite/);
  const selectBody = js.slice(
    js.indexOf('function selectComposeScene'),
    js.indexOf('function selectComposeLayer'),
  );
  assert.match(selectBody, /history\.pushState/);
  assert.equal(/\bapi\(/.test(selectBody), false);
});

test('a project summary with no scenes shows an empty state and does not error', () => {
  const doc = composeDocument();
  assert.doesNotThrow(() => {
    const selected = renderComposeSceneList(doc, doc.list, doc.empty, { scenes: [] }, 'scn_x');
    assert.equal(selected, null);
  });
  assert.equal(doc.list.children.length, 0);
  assert.equal(doc.empty.hidden, false);
  assert.equal(doc.empty.textContent, 'This project has no scenes.');

  assert.doesNotThrow(() => {
    renderComposeSceneList(doc, doc.list, doc.empty, null, null);
  });
  assert.equal(doc.list.children.length, 0);
  assert.equal(doc.empty.hidden, false);

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const composeStart = html.indexOf('id="mode-panel-compose"');
  const composeEnd = html.indexOf('id="mode-panel-animate"');
  const compose = html.slice(composeStart, composeEnd);
  assert.match(compose, /id="compose-scene-empty"/);
  assert.match(compose, /This project has no scenes\./);
  assert.equal(/canvas/i.test(compose), false);
  assert.equal(/inspector/i.test(compose), false);
  assert.equal(/Arrange|Style/.test(compose), false);
  assert.equal(/\bundo\b/i.test(compose), false);
  assert.equal(/\bredo\b/i.test(compose), false);
});

test('selecting a scene does not write the project', () => {
  const doc = composeDocument();
  /** @type {string[]} */
  const selected = [];
  const project = {
    scenes: [
      { id: 'scn_a', name: 'Alpha' },
      { id: 'scn_b', name: 'Beta' },
    ],
  };
  renderComposeSceneList(doc, doc.list, doc.empty, project, 'scn_a', {
    onSelect(sceneId) {
      selected.push(sceneId);
    },
  });
  const buttons = walk(doc.list).filter((el) => el.className === 'compose-scene-button');
  buttons[1].click();
  assert.deepEqual(selected, ['scn_b']);

  const moduleSource = readFileSync(join(ROOT, 'studio', 'compose-scenes.js'), 'utf8');
  assert.match(moduleSource, /postComposeSceneWrite/);
  assert.equal(/renderComposeSceneList[\s\S]*\bfetch\(/.test(moduleSource), false);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  const selectBody = js.slice(
    js.indexOf('function selectComposeScene'),
    js.indexOf('function selectComposeLayer'),
  );
  assert.match(selectBody, /applyComposeScenes/);
  assert.match(selectBody, /history\.pushState/);
  assert.match(selectBody, /showComposeCuePreview/);
  assert.equal(/\bapi\(/.test(selectBody), false);
  assert.equal(/\bloadProject\b/.test(selectBody), false);
  assert.equal(/timing\/(scene-cue|scene-hold|object)/.test(selectBody), false);
  assert.equal(/method:\s*['"]POST['"]/.test(selectBody), false);
});

test('the scene list posts add, duplicate, delete, and reorder through the scene API helpers', async () => {
  const project = {
    folderId: 'lesson',
    scenes: [
      { id: 'scn_a', name: 'Alpha' },
      { id: 'scn_b', name: 'Beta' },
      { id: 'scn_c', name: 'Gamma' },
    ],
  };
  /** @type {Array<{ action: string, body: Record<string, unknown> }>} */
  const writes = [];
  const doc = composeDocument();
  renderComposeSceneList(doc, doc.list, doc.empty, project, 'scn_b', {
    onDuplicate(sceneId) {
      writes.push({ action: 'scene-duplicate', body: { sceneId } });
    },
    onDelete(sceneId) {
      writes.push({ action: 'scene-delete', body: { sceneId } });
    },
    onReorder(sceneIds) {
      writes.push({ action: 'scene-reorder', body: { sceneIds } });
    },
  });

  const rows = walk(doc.list).filter((el) => el.className === 'compose-scene-item');
  const midActions = walk(rows[1]).filter((el) => el.className === 'compose-scene-action');
  midActions[0].click();
  midActions[2].click();
  midActions[3].click();
  assert.deepEqual(writes, [
    { action: 'scene-reorder', body: { sceneIds: ['scn_b', 'scn_a', 'scn_c'] } },
    { action: 'scene-duplicate', body: { sceneId: 'scn_b' } },
    { action: 'scene-delete', body: { sceneId: 'scn_b' } },
  ]);

  assert.equal(composeSceneMoveAllowed(composeScenesFromSummary(project), 'scn_a', 'up'), false);
  assert.equal(composeSceneMoveAllowed(composeScenesFromSummary(project), 'scn_c', 'down'), false);
  assert.deepEqual(
    composeSceneIdsAfterMove(composeScenesFromSummary(project), 'scn_b', 'up'),
    ['scn_b', 'scn_a', 'scn_c'],
  );

  const updated = {
    ...project,
    scenes: [
      { id: 'scn_a', name: 'Alpha' },
      { id: 'scn_d', name: 'Beta copy' },
    ],
  };
  let posted = 0;
  const fetchImpl = async (path, init) => {
    posted += 1;
    assert.equal(path, '/api/projects/lesson/scenes/scene-duplicate');
    assert.equal(init?.method, 'POST');
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ ok: true, project: updated }),
    };
  };
  const ok = await postComposeSceneWrite(fetchImpl, 'lesson', 'scene-duplicate', {
    sceneId: 'scn_b',
  }, project);
  assert.equal(posted, 1);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.project, updated);
  assert.equal(composeSceneIdAfterDuplicate(project, updated, 'scn_b'), 'scn_d');
  assert.equal(composeSceneIdAfterAdd(project, {
    ...project,
    scenes: [...project.scenes, { id: 'scn_e', name: 'Scene 4' }],
  }), 'scn_e');

  const refused = await postComposeSceneWrite(async () => ({
    ok: false,
    status: 400,
    headers: { get: () => 'application/json' },
    json: async () => ({
      errors: [{ message: 'The last scene cannot be deleted.' }],
    }),
  }), 'lesson', 'scene-delete', { sceneId: 'scn_a' }, updated);
  assert.equal(refused.ok, false);
  assert.match(refused.message, /last scene/i);
  assert.deepEqual(refused.project, updated);

  const onlyScene = { folderId: 'one', scenes: [{ id: 'scn_only', name: 'Only' }] };
  renderComposeSceneList(doc, doc.list, doc.empty, onlyScene, 'scn_only');
  const deleteButton = walk(doc.list.children[0]).find((el) => el.textContent === 'Delete');
  assert.equal(deleteButton?.disabled, true);
});

test('compose scene status clears on the next good write message', () => {
  const status = composeDocument().createElement('p');
  setComposeSceneStatus(status, 'The last scene cannot be deleted.');
  assert.equal(status.hidden, false);
  setComposeSceneStatus(status, '');
  assert.equal(status.hidden, true);
  assert.equal(status.textContent, '');
});

test('the project page wires scene writes without reloading the whole project', () => {
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /function onComposeSceneWrite/);
  assert.match(js, /compose-scene-add/);
  assert.match(js, /syncComposeSceneInUrl/);
  assert.match(js, /resolveComposeSceneId/);
  const writeBody = js.slice(
    js.indexOf('async function onComposeSceneWrite'),
    js.indexOf('async function onComposeLayerWrite'),
  );
  assert.match(writeBody, /applyTimingView/);
  assert.match(writeBody, /applyComposeScenes/);
  assert.equal(/\bloadProject\b/.test(writeBody), false);
});