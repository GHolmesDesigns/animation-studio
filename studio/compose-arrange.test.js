import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  composeArrangeProportionalLock,
  composeArrangeScaleAfterHeight,
  composeArrangeScaleAfterWidth,
  composeArrangeSelection,
  composeArrangeTranslateAfterPosition,
  composeArrangeValues,
  parseArrangeNumber,
  renderComposeArrange,
  setComposeArrangeProportionalLock,
  showComposeArrangeError,
} from './compose-arrange.js';
import { renderComposeFacts } from './compose-facts.js';
import { postComposeLayerWrite } from './compose-layers.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @returns {any}
 */
function arrangeDocument() {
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
      tag,
      children: /** @type {any[]} */ ([]),
      attrs: /** @type {Record<string, string>} */ ({}),
      className: '',
      hidden: false,
      value: '',
      type: '',
      min: '',
      max: '',
      step: '',
      htmlFor: '',
      disabled: false,
      readOnly: false,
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
      },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(el.attrs, name) ? el.attrs[name] : null;
      },
      removeAttribute(name) {
        delete el.attrs[name];
      },
      append(...nodes) {
        el.children.push(...nodes);
      },
      replaceChildren(...nodes) {
        el.children = [...nodes];
      },
      remove() {
        byId.delete(el.id);
      },
      addEventListener(type, fn) {
        (listeners[type] ??= []).push(fn);
      },
      click() {
        for (const fn of listeners.click ?? []) fn({ preventDefault() {} });
      },
      blur() {
        for (const fn of listeners.blur ?? []) fn({ preventDefault() {} });
      },
      /**
       * @param {{ key: string, shiftKey?: boolean }} event
       */
      dispatchKey(event) {
        let prevented = false;
        for (const fn of listeners.keydown ?? []) {
          fn({
            key: event.key,
            shiftKey: event.shiftKey === true,
            preventDefault() {
              prevented = true;
            },
          });
        }
        return prevented;
      },
    };
    return el;
  }

  const root = createElement('aside');
  root.id = 'compose-facts';

  return {
    createElement,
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
  function visit(current) {
    if (!current || typeof current !== 'object') return;
    out.push(current);
    for (const child of current.children ?? []) visit(child);
  }
  visit(node);
  return out;
}

/**
 * @param {Partial<Record<string, unknown>>} [extra]
 */
function sampleLayer(extra = {}) {
  return {
    id: 'lyr_title',
    name: 'Title',
    stackIndex: 0,
    locked: false,
    offsetX: 4,
    offsetY: 2,
    contentBounds: { width: 100, height: 50 },
    bounds: { x: 40, y: 20, width: 100, height: 50 },
    transform: { opacity: 100, flipX: false, flipY: false },
    ...extra,
  };
}

/**
 * @param {ReturnType<typeof sampleLayer>[]} [layers]
 */
function sampleProject(layers = [sampleLayer()]) {
  return {
    scenes: [
      {
        id: 'scn_open',
        name: 'Open',
        durationTicks: 600 * 30 * 6,
        layers,
      },
    ],
  };
}

test('arrange values map summary fields and default identity transform', () => {
  const values = composeArrangeValues(sampleLayer());
  assert.ok(values);
  assert.equal(values.x, 40);
  assert.equal(values.y, 20);
  assert.equal(values.width, 100);
  assert.equal(values.height, 50);
  assert.equal(values.scaleX, 1);
  assert.equal(values.scaleY, 1);
  assert.equal(values.rotationDeg, 0);
  assert.equal(values.opacity, 100);
  assert.equal(values.flipX, false);
  assert.equal(values.offsetX, 4);

  const scaled = composeArrangeValues(sampleLayer({
    transform: { opacity: 80, flipX: true, flipY: false, scaleX: 2, scaleY: 1.5, rotationDeg: 15 },
    contentBounds: { width: 100, height: 50 },
    bounds: { x: 10, y: 5, width: 200, height: 80 },
  }));
  assert.ok(scaled);
  assert.equal(scaled.width, 200);
  assert.equal(scaled.height, 75);
  assert.equal(scaled.rotationDeg, 15);
  assert.equal(scaled.opacity, 80);
  assert.equal(scaled.flipX, true);
});

test('proportional width edit changes height and builds layer-scale-rotate body', () => {
  setComposeArrangeProportionalLock(true);
  assert.equal(composeArrangeProportionalLock(), true);
  const values = composeArrangeValues(sampleLayer({
    transform: { opacity: 100, flipX: false, flipY: false, scaleX: 1, scaleY: 1, rotationDeg: 0 },
  }));
  assert.ok(values);
  const next = composeArrangeScaleAfterWidth(values, 200, true);
  assert.ok(next);
  assert.equal(next.scaleX, 2);
  assert.equal(next.scaleY, 2);
  assert.equal(next.width, 200);
  assert.equal(next.height, 100);

  const unlocked = composeArrangeScaleAfterWidth(values, 200, false);
  assert.ok(unlocked);
  assert.equal(unlocked.scaleX, 2);
  assert.equal(unlocked.scaleY, 1);
  assert.equal(unlocked.height, 50);

  const fromHeight = composeArrangeScaleAfterHeight(values, 100, true);
  assert.ok(fromHeight);
  assert.equal(fromHeight.scaleY, 2);
  assert.equal(fromHeight.scaleX, 2);
});

test('position edit writes through layer-translate offsets', () => {
  const values = composeArrangeValues(sampleLayer());
  assert.ok(values);
  assert.deepEqual(
    composeArrangeTranslateAfterPosition(values, 50, 25),
    { offsetX: 14, offsetY: 7 },
  );
  assert.equal(composeArrangeTranslateAfterPosition(values, 40.5, 25), null);
});

test('render maps fields to routes, locks read-only, and refreshes after undo', async () => {
  const doc = arrangeDocument();
  const project = sampleProject([
    sampleLayer({
      transform: { opacity: 100, flipX: false, flipY: false, scaleX: 1, scaleY: 1, rotationDeg: 0 },
    }),
  ]);
  renderComposeFacts(doc, doc.root, project, 'scn_open', 'lyr_title');

  /** @type {Array<{ action: string, body: Record<string, unknown> }>} */
  const writes = [];
  const handlers = {
    onTranslate(body) {
      writes.push({ action: 'layer-translate', body });
    },
    onScaleRotate(body) {
      writes.push({ action: 'layer-scale-rotate', body });
    },
    onOpacity(body) {
      writes.push({ action: 'layer-opacity', body });
    },
    onFlip(body) {
      writes.push({ action: 'layer-flip', body });
    },
  };

  setComposeArrangeProportionalLock(true);
  const rendered = renderComposeArrange(doc, doc.root, project, 'scn_open', 'lyr_title', handlers);
  assert.ok(rendered);
  assert.equal(doc.getElementById('compose-arrange-heading').textContent, 'Arrange');
  assert.equal(doc.getElementById('compose-arrange-w').value, '100');
  assert.equal(doc.getElementById('compose-arrange-h').value, '50');
  assert.equal(doc.getElementById('compose-arrange-proportional').getAttribute('aria-pressed'), 'true');
  assert.match(doc.getElementById('compose-arrange-x').getAttribute('aria-label'), /^X$/);
  assert.match(doc.getElementById('compose-arrange-flip-x').getAttribute('aria-label'), /Flip horizontal/);

  doc.getElementById('compose-arrange-w').value = '200';
  doc.getElementById('compose-arrange-w').blur();
  assert.equal(doc.getElementById('compose-arrange-h').value, '100');
  assert.deepEqual(writes.at(-1), {
    action: 'layer-scale-rotate',
    body: {
      sceneId: 'scn_open',
      layerId: 'lyr_title',
      scaleX: 2,
      scaleY: 2,
      rotationDeg: 0,
    },
  });

  doc.getElementById('compose-arrange-x').value = '50';
  doc.getElementById('compose-arrange-x').dispatchKey({ key: 'Enter' });
  assert.deepEqual(writes.at(-1), {
    action: 'layer-translate',
    body: {
      sceneId: 'scn_open',
      layerId: 'lyr_title',
      offsetX: 14,
      offsetY: 2,
    },
  });

  doc.getElementById('compose-arrange-opacity').value = '40';
  doc.getElementById('compose-arrange-opacity').blur();
  assert.deepEqual(writes.at(-1), {
    action: 'layer-opacity',
    body: { sceneId: 'scn_open', layerId: 'lyr_title', opacity: 40 },
  });

  doc.getElementById('compose-arrange-flip-x').click();
  assert.deepEqual(writes.at(-1), {
    action: 'layer-flip',
    body: {
      sceneId: 'scn_open',
      layerId: 'lyr_title',
      flipX: true,
      flipY: false,
    },
  });

  doc.getElementById('compose-arrange-rotation').value = '10';
  doc.getElementById('compose-arrange-rotation').dispatchKey({ key: 'ArrowUp', shiftKey: true });
  assert.deepEqual(writes.at(-1), {
    action: 'layer-scale-rotate',
    body: {
      sceneId: 'scn_open',
      layerId: 'lyr_title',
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 20,
    },
  });

  // Locked layer: fields cannot be edited.
  const lockedProject = sampleProject([sampleLayer({ locked: true })]);
  renderComposeFacts(doc, doc.root, lockedProject, 'scn_open', 'lyr_title');
  const beforeLockWrites = writes.length;
  renderComposeArrange(doc, doc.root, lockedProject, 'scn_open', 'lyr_title', handlers);
  assert.match(doc.getElementById('compose-arrange-lock').textContent, /Locked: Title/);
  assert.equal(doc.getElementById('compose-arrange-w').disabled, true);
  assert.equal(doc.getElementById('compose-arrange-w').readOnly, true);
  doc.getElementById('compose-arrange-w').value = '999';
  doc.getElementById('compose-arrange-w').blur();
  assert.equal(writes.length, beforeLockWrites);

  // After undo, inspector shows restored values without reselecting.
  const restored = sampleProject([
    sampleLayer({
      offsetX: 0,
      offsetY: 0,
      bounds: { x: 36, y: 18, width: 100, height: 50 },
      transform: { opacity: 100, flipX: false, flipY: false },
    }),
  ]);
  renderComposeFacts(doc, doc.root, restored, 'scn_open', 'lyr_title');
  const afterUndo = renderComposeArrange(doc, doc.root, restored, 'scn_open', 'lyr_title', handlers);
  assert.ok(afterUndo);
  assert.equal(afterUndo.x, 36);
  assert.equal(afterUndo.offsetX, 0);
  assert.equal(doc.getElementById('compose-arrange-x').value, '36');
  assert.equal(doc.getElementById('compose-arrange-opacity').value, '100');
  assert.equal(composeArrangeSelection(restored, 'scn_open', 'lyr_title')?.offsetX, 0);

  // No layer selected.
  renderComposeFacts(doc, doc.root, restored, 'scn_open', null);
  renderComposeArrange(doc, doc.root, restored, 'scn_open', null, handlers);
  assert.equal(doc.getElementById('compose-arrange-empty').textContent, 'No layer selected.');
});

test('invalid arrange value is refused, project unchanged, and field reverts', async () => {
  const project = sampleProject();
  /** @type {Record<string, any>} */
  let current = project;
  const fetchImpl = async (path, init) => {
    assert.match(String(path), /layer-opacity$/);
    const body = JSON.parse(String(init?.body ?? '{}'));
    assert.equal(body.opacity, 120);
    return {
      ok: false,
      headers: { get: () => 'application/json' },
      async json() {
        return {
          ok: false,
          errors: [{ message: 'opacity must be an integer from 0 to 100.' }],
        };
      },
    };
  };
  const refused = await postComposeLayerWrite(
    fetchImpl,
    'arrange_cut',
    'layer-opacity',
    { sceneId: 'scn_open', layerId: 'lyr_title', opacity: 120 },
    current,
  );
  assert.equal(refused.ok, false);
  assert.match(refused.message, /opacity must be an integer from 0 to 100/);
  assert.equal(refused.project, current);
  assert.equal(current.scenes[0].layers[0].transform.opacity, 100);

  const doc = arrangeDocument();
  renderComposeFacts(doc, doc.root, current, 'scn_open', 'lyr_title');
  renderComposeArrange(doc, doc.root, current, 'scn_open', 'lyr_title', {
    onOpacity() {
      throw new Error('should not write after local parse failure');
    },
  });
  const opacity = doc.getElementById('compose-arrange-opacity');
  opacity.value = 'nope';
  opacity.blur();
  assert.equal(opacity.value, '100');
  showComposeArrangeError(doc, refused.message);
  assert.equal(doc.getElementById('compose-arrange-error').textContent, refused.message);
  assert.equal(doc.getElementById('compose-arrange-error').hidden, false);
  assert.equal(parseArrangeNumber('1.5', 'integer').ok, false);
  assert.equal(parseArrangeNumber('12', 'integer').ok, true);
});

test('studio wires Arrange into Compose and keeps Style/Animate out of scope', () => {
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /renderComposeArrange/);
  assert.match(js, /from '\.\/compose-arrange\.js'/);
  assert.match(js, /layer-scale-rotate/);
  assert.match(js, /layer-opacity/);
  assert.match(js, /layer-flip/);
  assert.match(js, /showComposeArrangeError/);

  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const compose = html.slice(
    html.indexOf('id="mode-panel-compose"'),
    html.indexOf('id="mode-panel-animate"'),
  );
  assert.match(compose, /id="compose-facts"/);
  assert.equal(/Style|\bAnimate\b/.test(compose), false);

  const css = readFileSync(join(ROOT, 'studio', 'studio.css'), 'utf8');
  assert.match(css, /\.compose-arrange-field input:focus-visible/);
  assert.match(css, /\.compose-arrange-lock-toggle:focus-visible/);

  const moduleSource = readFileSync(join(ROOT, 'studio', 'compose-arrange.js'), 'utf8');
  assert.equal(/from ['"]\.\.\/src\//.test(moduleSource), false);
  assert.match(moduleSource, /aria-label/);
  assert.match(moduleSource, /Proportional lock/);
});
