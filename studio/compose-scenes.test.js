import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  composeSceneHref,
  composeScenesFromSummary,
  parseComposeScene,
  renderComposeSceneList,
  resolveComposeSceneId,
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
  const buttons = walk(doc.list).filter((el) => el.tag === 'button');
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
  const selectBody = js.slice(
    js.indexOf('function selectComposeScene'),
    js.indexOf('function selectComposeLayer'),
  );
  assert.match(selectBody, /history\.pushState/);
  assert.equal(/\bfetch\b|\bapi\(/.test(selectBody), false);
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

test('choosing a scene does not write the project', () => {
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
  const buttons = walk(doc.list).filter((el) => el.tag === 'button');
  buttons[1].click();
  assert.deepEqual(selected, ['scn_b']);

  const moduleSource = readFileSync(join(ROOT, 'studio', 'compose-scenes.js'), 'utf8');
  assert.equal(/\bXMLHttpRequest\b|\bapi\(/.test(moduleSource), false);
  assert.equal(/project\.json|writeFileSync|method:\s*['"]POST['"]/.test(moduleSource), false);
  assert.match(moduleSource, /This file does not fetch/);
  assert.match(moduleSource, /does not write the project/);
  assert.equal(/await\s+api\(/.test(moduleSource), false);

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
