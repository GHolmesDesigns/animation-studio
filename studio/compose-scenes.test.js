import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  composeSceneDeletePrompt,
  composeSceneHref,
  composeSceneIdAfterAdd,
  composeSceneIdAfterDuplicate,
  composeSceneIdsAfterMove,
  composeSceneMoveAllowed,
  composeScenesFromSummary,
  focusComposeSceneRow,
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
  /** @type {any} */
  let activeElement = null;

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
      focus() {
        activeElement = el;
      },
      /**
       * @param {any} event
       */
      dispatchKey(event) {
        for (const fn of el.listeners.keydown ?? []) fn(event);
      },
      /**
       * @param {string} selector
       */
      querySelector(selector) {
        const idMatch = /data-scene-id="([^"]+)"/.exec(selector);
        if (!idMatch) return null;
        const wanted = idMatch[1];
        const direct = (el.children ?? []).find((child) => (
          child.className === 'compose-scene-item'
          && child.getAttribute?.('data-scene-id') === wanted
        ));
        return direct ?? null;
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
    get activeElement() {
      return activeElement;
    },
    getElementById(id) {
      return byId.get(id) ?? null;
    },
  };
}

/**
 * @param {any} el
 * @param {string} key
 * @param {boolean} [shiftKey]
 */
function pressKey(el, key, shiftKey = false) {
  const event = {
    key,
    shiftKey,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {},
  };
  el.dispatchKey(event);
  return event;
}

/**
 * @param {any} doc
 */
function sceneNames(doc) {
  return walk(doc.list)
    .filter((el) => el.className === 'compose-scene-button')
    .map((button) => button.textContent);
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
  assert.equal(writes.some((write) => write.action === 'scene-delete'), false);
  doc.getElementById('compose-scene-delete-confirm').click();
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
  assert.match(writeBody, /focusComposeSceneRow/);
  assert.equal(/\bloadProject\b/.test(writeBody), false);
});

/**
 * @returns {Record<string, any>}
 */
function anchoredSceneProject() {
  return {
    folderId: 'lesson',
    scenes: [
      {
        id: 'scn_a',
        name: 'Alpha',
        layers: [{ id: 'lyr_mark' }, { id: 'lyr_wipe' }],
        objectCues: [
          { layerId: 'lyr_mark', anchor: { wordIndex: 0 } },
          { layerId: 'lyr_wipe', anchor: null },
        ],
      },
      {
        id: 'scn_b',
        name: 'Beta',
        layers: [{ id: 'lyr_bg' }],
        objectCues: [{ layerId: 'lyr_bg', anchor: null }],
      },
    ],
  };
}

test('cancel or Escape leaves the scene list unchanged and sends no scene-delete request', () => {
  const project = anchoredSceneProject();
  const before = JSON.parse(JSON.stringify(project));
  const doc = composeDocument();
  /** @type {string[]} */
  const deleted = [];
  renderComposeSceneList(doc, doc.list, doc.empty, project, 'scn_a', {
    onDelete(sceneId) {
      deleted.push(sceneId);
    },
  });
  const alpha = doc.list.children[0];
  const deleteAlpha = walk(alpha).find((el) => el.textContent === 'Delete');
  deleteAlpha.click();

  const dialog = doc.getElementById('compose-scene-delete-dialog');
  const title = doc.getElementById('compose-scene-delete-title');
  const detail = doc.getElementById('compose-scene-delete-detail');
  assert.equal(dialog.getAttribute('open'), '');
  assert.equal(title.textContent, 'Delete Alpha?');
  assert.equal(
    detail.textContent,
    'Alpha has 2 layers. An object in this scene holds a word anchor.',
  );
  assert.equal(doc.activeElement, doc.getElementById('compose-scene-delete-cancel'));
  assert.deepEqual(deleted, []);

  doc.getElementById('compose-scene-delete-cancel').click();
  assert.equal(dialog.getAttribute('open'), null);
  assert.equal(doc.activeElement, alpha);
  assert.deepEqual(deleted, []);
  assert.deepEqual(sceneNames(doc), ['Alpha', 'Beta']);
  assert.deepEqual(project, before);

  const deleteBeta = walk(doc.list.children[1]).find((el) => el.textContent === 'Delete');
  deleteBeta.click();
  assert.equal(title.textContent, 'Delete Beta?');
  assert.equal(
    detail.textContent,
    'Beta has 1 layer. No object in this scene holds a word anchor.',
  );
  const escape = pressKey(dialog, 'Escape');
  assert.equal(escape.defaultPrevented, true);
  assert.equal(dialog.getAttribute('open'), null);
  assert.equal(doc.activeElement, doc.list.children[1]);
  assert.deepEqual(deleted, []);
  assert.deepEqual(sceneNames(doc), ['Alpha', 'Beta']);
  assert.deepEqual(project, before);

  const only = { folderId: 'one', scenes: [{ id: 'scn_only', name: 'Only', layers: [], objectCues: [] }] };
  const onlyDoc = composeDocument();
  /** @type {string[]} */
  const onlyDeleted = [];
  renderComposeSceneList(onlyDoc, onlyDoc.list, onlyDoc.empty, only, 'scn_only', {
    onDelete(sceneId) {
      onlyDeleted.push(sceneId);
    },
  });
  const onlyDelete = walk(onlyDoc.list.children[0]).find((el) => el.textContent === 'Delete');
  assert.equal(onlyDelete.disabled, true);
  onlyDelete.click();
  assert.equal(onlyDoc.getElementById('compose-scene-delete-dialog'), null);
  assert.deepEqual(onlyDeleted, []);
  assert.deepEqual(sceneNames(onlyDoc), ['Only']);
});

test('confirming scene delete sends one scene-delete request and the list refreshes from the saved project', async () => {
  const project = anchoredSceneProject();
  const before = JSON.parse(JSON.stringify(project));
  const doc = composeDocument();
  /** @type {Array<{ path: string, body: { sceneId: string } }>} */
  const requests = [];
  const saved = {
    ...project,
    scenes: project.scenes.filter((scene) => scene.id !== 'scn_b'),
  };
  /** @type {Promise<any> | null} */
  let pending = null;
  renderComposeSceneList(doc, doc.list, doc.empty, project, 'scn_b', {
    onDelete(sceneId) {
      pending = postComposeSceneWrite(async (path, init) => {
        requests.push({ path, body: JSON.parse(init.body) });
        return {
          ok: true,
          headers: { get: () => 'application/json' },
          json: async () => ({ ok: true, project: saved }),
        };
      }, project.folderId, 'scene-delete', { sceneId }, project);
    },
  });

  const beta = doc.list.children[1];
  walk(beta).find((el) => el.textContent === 'Delete').click();
  assert.equal(requests.length, 0);
  assert.equal(pending, null);
  doc.getElementById('compose-scene-delete-confirm').click();
  assert.equal(doc.getElementById('compose-scene-delete-dialog').getAttribute('open'), null);
  assert.ok(pending);
  const result = await pending;
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, '/api/projects/lesson/scenes/scene-delete');
  assert.deepEqual(requests[0].body, { sceneId: 'scn_b' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.project.scenes.map((scene) => scene.id), ['scn_a']);
  assert.deepEqual(project, before);

  const selected = renderComposeSceneList(doc, doc.list, doc.empty, result.project, 'scn_b');
  assert.equal(selected, 'scn_a');
  assert.deepEqual(sceneNames(doc), ['Alpha']);
  const focused = focusComposeSceneRow(doc.list, selected);
  assert.equal(focused, doc.list.children[0]);
  assert.equal(doc.activeElement, doc.list.children[0]);
  assert.equal(doc.activeElement.getAttribute('data-scene-id'), 'scn_a');
});

test('the scene delete dialog is labelled, traps focus, and returns focus to the scene row', () => {
  const project = anchoredSceneProject();
  const doc = composeDocument();
  renderComposeSceneList(doc, doc.list, doc.empty, project, 'scn_a');
  const alpha = doc.list.children[0];
  walk(alpha).find((el) => el.textContent === 'Delete').click();

  const dialog = doc.getElementById('compose-scene-delete-dialog');
  const title = doc.getElementById('compose-scene-delete-title');
  const detail = doc.getElementById('compose-scene-delete-detail');
  const cancel = doc.getElementById('compose-scene-delete-cancel');
  const confirm = doc.getElementById('compose-scene-delete-confirm');
  assert.equal(dialog.tag, 'dialog');
  assert.equal(dialog.getAttribute('aria-labelledby'), 'compose-scene-delete-title');
  assert.equal(dialog.getAttribute('aria-describedby'), 'compose-scene-delete-detail');
  assert.equal(dialog.getAttribute('aria-modal'), 'true');
  assert.equal(title.id, 'compose-scene-delete-title');
  assert.equal(title.textContent, composeSceneDeletePrompt(project, project.scenes[0]).title);
  assert.equal(detail.textContent, composeSceneDeletePrompt(project, project.scenes[0]).detail);
  assert.equal(doc.activeElement, cancel);
  assert.equal(cancel.textContent, 'Cancel');
  assert.equal(confirm.textContent, 'Delete');

  pressKey(dialog, 'Tab');
  assert.equal(doc.activeElement, confirm);
  pressKey(dialog, 'Tab');
  assert.equal(doc.activeElement, cancel);
  pressKey(dialog, 'Tab', true);
  assert.equal(doc.activeElement, confirm);
  pressKey(dialog, 'Tab', true);
  assert.equal(doc.activeElement, cancel);

  pressKey(dialog, 'Escape');
  assert.equal(dialog.getAttribute('open'), null);
  assert.equal(doc.activeElement, alpha);
  assert.equal(alpha.className, 'compose-scene-item');
  assert.equal(alpha.getAttribute('data-scene-id'), 'scn_a');

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  const moduleSource = readFileSync(join(ROOT, 'studio', 'compose-scenes.js'), 'utf8');
  assert.match(html, /<dialog id="compose-scene-delete-dialog"/);
  assert.match(html, /aria-labelledby="compose-scene-delete-title"/);
  assert.match(html, /aria-describedby="compose-scene-delete-detail"/);
  assert.equal(/window\.confirm/.test(html), false);
  assert.equal(/window\.confirm/.test(js), false);
  assert.equal(/window\.confirm/.test(moduleSource), false);
  const composeStart = html.indexOf('id="mode-panel-compose"');
  const composeEnd = html.indexOf('id="mode-panel-animate"');
  assert.equal(html.slice(composeStart, composeEnd).includes('compose-scene-delete-dialog'), false);
  const applyBody = js.slice(
    js.indexOf('function applyComposeScenes'),
    js.indexOf('function setComposeTraceProgress'),
  );
  assert.match(applyBody, /onComposeSceneWrite\('scene-delete'/);
  const writeBody = js.slice(
    js.indexOf('async function onComposeSceneWrite'),
    js.indexOf('async function onComposeLayerWrite'),
  );
  assert.match(writeBody, /postComposeSceneWrite/);
  assert.match(writeBody, /action === 'scene-delete'/);
  assert.match(writeBody, /focusComposeSceneRow/);
});