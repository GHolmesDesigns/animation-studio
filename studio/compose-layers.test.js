import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  activateComposeLaterTab,
  bindComposeLaterTabs,
  COMPOSE_LATER_TAB_IDS,
  composeLayersFromScene,
  composeSceneRow,
  renderComposeLayerList,
  resolveComposeLayerId,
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
       * @param {string} [type]
       */
      click(type = 'click') {
        /** @type {{ prevented: boolean, preventDefault(): void }} */
        const event = {
          prevented: false,
          preventDefault() {
            event.prevented = true;
          },
        };
        for (const fn of el.listeners[type] ?? []) fn(event);
        return event;
      },
    };
    return el;
  }

  const list = createElement('ul');
  list.id = 'compose-layer-list';
  const empty = createElement('p');
  empty.id = 'compose-layer-empty';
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

test('Compose lists the selected scene layers by stored name and order, including a layer with no object cue', () => {
  const project = {
    folderId: 'lesson',
    name: 'Week one',
    scenes: [
      {
        id: 'scn_open',
        name: 'Open',
        layers: [
          { id: 'lyr_frame', name: 'Frame', stackIndex: 0 },
          { id: 'lyr_title', name: 'Title card', stackIndex: 1 },
          { id: 'lyr_spare', name: 'Spare plate', stackIndex: 2 },
        ],
        objectCues: [
          { layerId: 'lyr_frame', name: 'Frame', cueTicks: 0 },
          { layerId: 'lyr_title', name: 'Title card', cueTicks: 20 },
        ],
      },
    ],
  };

  const scene = composeSceneRow(project, 'scn_open');
  assert.deepEqual(
    composeLayersFromScene(scene).map((layer) => [layer.id, layer.name, layer.stackIndex]),
    [
      ['lyr_frame', 'Frame', 0],
      ['lyr_title', 'Title card', 1],
      ['lyr_spare', 'Spare plate', 2],
    ],
  );
  assert.equal(
    project.scenes[0].objectCues.some((cue) => cue.layerId === 'lyr_spare'),
    false,
  );

  const doc = composeDocument();
  const selected = renderComposeLayerList(doc, doc.list, doc.empty, project, 'scn_open', 'lyr_title');
  assert.equal(selected, 'lyr_title');
  assert.equal(doc.empty.hidden, true);
  const buttons = walk(doc.list).filter((el) => el.tag === 'button');
  assert.deepEqual(
    buttons.map((button) => [button.getAttribute('data-layer-id'), button.textContent]),
    [
      ['lyr_frame', 'Frame'],
      ['lyr_title', 'Title card'],
      ['lyr_spare', 'Spare plate'],
    ],
  );
  assert.equal(buttons[1].getAttribute('aria-current'), 'true');
  assert.equal(buttons[0].getAttribute('aria-current'), null);
  assert.equal(resolveComposeLayerId(composeLayersFromScene(scene), 'missing'), 'lyr_frame');

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  assert.match(html, /id="compose-dock"/);
  assert.match(html, /id="compose-layer-list"/);
  assert.match(html, /id="compose-layer-empty"/);
  assert.match(html, /id="compose-tab-layers"[^>]*aria-current="true"/);
});

test('selecting a Compose layer does not write the project', () => {
  const doc = composeDocument();
  /** @type {string[]} */
  const selected = [];
  const project = {
    scenes: [{
      id: 'scn_a',
      name: 'Alpha',
      layers: [
        { id: 'lyr_a', name: 'A', stackIndex: 0 },
        { id: 'lyr_b', name: 'B', stackIndex: 1 },
      ],
    }],
  };
  renderComposeLayerList(doc, doc.list, doc.empty, project, 'scn_a', 'lyr_a', {
    onSelect(layerId) {
      selected.push(layerId);
    },
  });
  const buttons = walk(doc.list).filter((el) => el.tag === 'button');
  buttons[1].click();
  assert.deepEqual(selected, ['lyr_b']);

  const moduleSource = readFileSync(join(ROOT, 'studio', 'compose-layers.js'), 'utf8');
  assert.equal(/\bXMLHttpRequest\b|\bapi\(/.test(moduleSource), false);
  assert.equal(/project\.json|writeFileSync|method:\s*['"]POST['"]/.test(moduleSource), false);
  assert.match(moduleSource, /This file does not fetch/);
  assert.match(moduleSource, /does not\s+write the project/);
  assert.equal(/await\s+api\(/.test(moduleSource), false);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /from '\.\/compose-layers\.js'/);
  assert.match(js, /bindComposeLaterTabs\(document, window\.location\)/);
  const selectBody = js.slice(
    js.indexOf('function selectComposeLayer'),
    js.indexOf('function selectEditorMode'),
  );
  assert.match(selectBody, /applyComposeLayers/);
  assert.equal(/\bapi\(/.test(selectBody), false);
  assert.equal(/\bloadProject\b/.test(selectBody), false);
  assert.equal(/history\.(pushState|replaceState)/.test(selectBody), false);
  assert.equal(/timing\/(scene-cue|scene-hold|object)/.test(selectBody), false);
  assert.equal(/method:\s*['"]POST['"]/.test(selectBody), false);
});

test('a scene with no layers shows an empty list and does not error', () => {
  const doc = composeDocument();
  const project = {
    scenes: [{ id: 'scn_empty', name: 'Empty', layers: [], objectCues: [] }],
  };
  assert.doesNotThrow(() => {
    const selected = renderComposeLayerList(doc, doc.list, doc.empty, project, 'scn_empty', 'lyr_x');
    assert.equal(selected, null);
  });
  assert.equal(doc.list.children.length, 0);
  assert.equal(doc.empty.hidden, false);
  assert.equal(doc.empty.textContent, 'This scene has no layers.');

  assert.doesNotThrow(() => {
    renderComposeLayerList(doc, doc.list, doc.empty, null, null, null);
  });
  assert.equal(doc.list.children.length, 0);
  assert.equal(doc.empty.hidden, false);

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const composeStart = html.indexOf('id="mode-panel-compose"');
  const composeEnd = html.indexOf('id="mode-panel-animate"');
  const compose = html.slice(composeStart, composeEnd);
  assert.match(compose, /id="compose-layer-empty"/);
  assert.match(compose, /This scene has no layers\./);
  assert.equal(/canvas/i.test(compose), false);
  assert.equal(/inspector/i.test(compose), false);
  assert.equal(/Arrange|Style/.test(compose), false);
  assert.equal(/\breorder\b/i.test(compose), false);
  assert.equal(/\bhide\b/i.test(compose), false);
  assert.equal(/\block\b/i.test(compose), false);
  assert.equal(/\brename\b/i.test(compose), false);
  assert.equal(/\bduplicate\b/i.test(compose), false);
  assert.equal(/\bdelete\b/i.test(compose), false);
});

test('Assets, Text, AI, and Uploads stay Later and do not navigate or request data', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const compose = html.slice(
    html.indexOf('id="mode-panel-compose"'),
    html.indexOf('id="mode-panel-animate"'),
  );
  for (const id of COMPOSE_LATER_TAB_IDS) {
    const button = compose.match(new RegExp(`<button type="button" id="${id}" class="compose-dock-tab">([\\s\\S]*?)<\\/button>`));
    assert.ok(button, id);
    assert.equal(/href\s*=/.test(button[0]), false);
    assert.match(button[1], /Later/);
  }
  assert.equal(/<a[^>]+id="compose-tab-(assets|text|ai|uploads)"/.test(compose), false);

  const doc = composeDocument();
  for (const id of COMPOSE_LATER_TAB_IDS) {
    const button = doc.createElement('button');
    button.id = id;
  }
  const location = { pathname: '/projects/lesson', href: 'http://127.0.0.1:3856/projects/lesson?mode=compose' };
  bindComposeLaterTabs(doc, location);
  for (const id of COMPOSE_LATER_TAB_IDS) {
    const button = doc.getElementById(id);
    assert.equal(button.getAttribute('href'), null);
    const event = button.click();
    assert.equal(event.prevented, true);
    assert.equal(location.pathname, '/projects/lesson');
    assert.equal(location.href, 'http://127.0.0.1:3856/projects/lesson?mode=compose');
  }

  const result = activateComposeLaterTab(location);
  assert.equal(result.navigated, false);
  assert.equal(result.requested, false);

  const source = readFileSync(join(ROOT, 'studio', 'compose-layers.js'), 'utf8');
  const binder = source.slice(
    source.indexOf('export function bindComposeLaterTabs'),
    source.indexOf('export function renderComposeLayerList'),
  );
  assert.equal(/location\.(href|assign|replace)\s*=/.test(binder), false);
  assert.equal(/history\.(pushState|replaceState)/.test(binder), false);
  assert.equal(/fetch\(/.test(source), false);
  assert.equal(/\bapi\(/.test(source), false);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /bindComposeLaterTabs\(document, window\.location\)/);
});
