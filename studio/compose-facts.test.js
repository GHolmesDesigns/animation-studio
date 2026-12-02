import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  composeSelectionFacts,
  formatComposeSceneLength,
  renderComposeFacts,
} from './compose-facts.js';
import { TICKS_PER_FRAME } from './scene-timing.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TICKS_PER_SECOND = TICKS_PER_FRAME * 30;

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
    };
    return el;
  }

  const root = createElement('aside');
  root.id = 'compose-facts';

  return {
    createElement,
    /**
     * @param {string} id
     */
    getElementById(id) {
      return byId.get(id) ?? null;
    },
    root,
  };
}

/**
 * @param {any} node
 * @returns {any[]}
 */
function walk(node) {
  /** @type {any[]} */
  const out = [];
  /**
   * @param {any} current
   */
  function visit(current) {
    if (!current || typeof current !== 'object') return;
    out.push(current);
    for (const child of current.children ?? []) visit(child);
  }
  visit(node);
  return out;
}

/**
 * @returns {Record<string, any>}
 */
function sampleProject() {
  return {
    scenes: [
      {
        id: 'scn_open',
        name: 'Open',
        order: 0,
        durationTicks: 6 * TICKS_PER_SECOND,
        layers: [
          { id: 'lyr_title', name: 'Title', stackIndex: 0 },
          { id: 'lyr_mark', name: 'Mark', stackIndex: 1 },
        ],
      },
      {
        id: 'scn_draw',
        name: 'Draw',
        order: 1,
        durationTicks: 8 * TICKS_PER_SECOND,
        layers: [
          { id: 'lyr_pen', name: 'Pen', stackIndex: 0 },
        ],
      },
    ],
  };
}

test('scene name and length match the project summary durationTicks', () => {
  const project = sampleProject();
  const facts = composeSelectionFacts(project, 'scn_open', 'lyr_title');
  assert.equal(facts.sceneName, 'Open');
  assert.equal(facts.length, '6 s');
  assert.equal(facts.length, formatComposeSceneLength(project.scenes[0].durationTicks));

  const framesOnly = {
    scenes: [{
      id: 'scn_short',
      name: 'Short',
      durationTicks: 45 * TICKS_PER_FRAME,
      layers: [],
    }],
  };
  assert.equal(composeSelectionFacts(framesOnly, 'scn_short', null).length, '45 frames');
});

test('selected layer name matches that layer and clears when selection is absent', () => {
  const project = sampleProject();
  assert.equal(composeSelectionFacts(project, 'scn_open', 'lyr_mark').layerName, 'Mark');
  assert.equal(composeSelectionFacts(project, 'scn_open', null).layerName, null);
  assert.equal(composeSelectionFacts(project, 'scn_open', '').layerName, null);
  assert.equal(composeSelectionFacts(project, 'scn_open', 'lyr_missing').layerName, null);
  // A layer from another scene must not appear for the current scene.
  assert.equal(composeSelectionFacts(project, 'scn_open', 'lyr_pen').layerName, null);
  assert.equal(composeSelectionFacts(project, 'scn_draw', 'lyr_title').layerName, null);
});

test('facts render as text without editable controls and without writing', () => {
  const doc = composeDocument();
  const project = sampleProject();
  const rendered = renderComposeFacts(doc, doc.root, project, 'scn_open', 'lyr_title');
  assert.equal(rendered.sceneName, 'Open');
  assert.equal(rendered.length, '6 s');
  assert.equal(rendered.layerName, 'Title');
  assert.equal(doc.root.hidden, false);
  assert.equal(doc.getElementById('compose-fact-scene-name').textContent, 'Open');
  assert.equal(doc.getElementById('compose-fact-scene-length').textContent, '6 s');
  assert.equal(doc.getElementById('compose-fact-layer-name').textContent, 'Title');

  const nodes = walk(doc.root);
  assert.equal(nodes.some((el) => el.tag === 'input' || el.tag === 'textarea' || el.tag === 'select'), false);
  assert.equal(nodes.some((el) => el.getAttribute?.('contenteditable') === 'true'), false);
  assert.equal(nodes.some((el) => typeof el.value === 'string' && el.tag === 'input'), false);

  renderComposeFacts(doc, doc.root, project, 'scn_open', null);
  assert.equal(
    walk(doc.root).find((el) => el.id === 'compose-fact-scene-name')?.textContent,
    'Open',
  );
  assert.equal(
    walk(doc.root).some((el) => el.id === 'compose-fact-layer-name'),
    false,
  );
  assert.equal(
    walk(doc.root).some((el) => el.textContent === 'Pen' || el.textContent === 'Title'),
    false,
  );

  renderComposeFacts(doc, doc.root, project, 'scn_draw', null);
  assert.equal(
    walk(doc.root).find((el) => el.id === 'compose-fact-scene-name')?.textContent,
    'Draw',
  );
  assert.equal(
    walk(doc.root).find((el) => el.id === 'compose-fact-scene-length')?.textContent,
    '8 s',
  );
  assert.equal(
    walk(doc.root).some((el) => el.id === 'compose-fact-layer-name'),
    false,
  );
  assert.equal(
    walk(doc.root).some((el) => el.textContent === 'Title' || el.textContent === 'Mark'),
    false,
  );

  renderComposeFacts(doc, doc.root, project, null, 'lyr_title');
  assert.equal(doc.root.hidden, true);
  assert.equal(doc.root.children.length, 0);

  const moduleSource = readFileSync(join(ROOT, 'studio', 'compose-facts.js'), 'utf8');
  assert.equal(/\bXMLHttpRequest\b|\bfetch\(|\bapi\(/.test(moduleSource), false);
  assert.equal(/method:\s*['"]POST['"]/.test(moduleSource), false);
  assert.equal(/createElement\(['"]input['"]\)/.test(moduleSource), false);
  assert.equal(/setAttribute\(\s*['"]contenteditable['"]/.test(moduleSource), false);
  assert.equal(/from ['"]\.\.\/src\//.test(moduleSource), false);

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const compose = html.slice(
    html.indexOf('id="mode-panel-compose"'),
    html.indexOf('id="mode-panel-animate"'),
  );
  assert.match(compose, /id="compose-facts"/);
  const composeInputs = [...compose.matchAll(/<input\b[^>]*>/gi)].map((match) => match[0]);
  assert.equal(composeInputs.length, 1);
  assert.match(composeInputs[0], /id="compose-uploads-psd-input"/);
  assert.match(composeInputs[0], /type="file"/);
  assert.equal(/Arrange|Style|\bAnimate\b/.test(compose), false);
  assert.equal(/canvas/i.test(compose), false);
  assert.equal(/\bundo\b/i.test(compose), false);
  assert.equal(/\bredo\b/i.test(compose), false);

  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /renderComposeFacts/);
  assert.match(js, /from '\.\/compose-facts\.js'/);
});
