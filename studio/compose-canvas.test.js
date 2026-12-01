import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bindComposeCanvasPointer,
  composeHitLayersFromScene,
  composePickLayerAtPoint,
  composePointHitsBounds,
  composeProjectPointFromPreview,
  composeSceneCanvasSize,
  composeTranslateOffsetAfterDrag,
  resolveComposeCanvasDrag,
} from './compose-canvas.js';
import { composePreviewPath } from './compose-preview.js';
import { postComposeLayerWrite, renderComposeLayerList } from './compose-layers.js';
import { studioProjectSummary } from '../src/studio/projects.js';
import { ProjectSession } from '../src/project/index.js';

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
    /** @type {any} */
    const el = {
      tag,
      children: /** @type {any[]} */ ([]),
      attrs: /** @type {Record<string, string>} */ ({}),
      listeners: /** @type {Record<string, ((...args: any[]) => void)[]>} */ ({}),
      className: '',
      hidden: false,
      naturalWidth: 320,
      naturalHeight: 180,
      clientWidth: 320,
      clientHeight: 180,
      get id() {
        return id;
      },
      set id(value) {
        if (id) byId.delete(id);
        id = String(value);
        if (id) byId.set(id, el);
      },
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
      getBoundingClientRect() {
        return { left: 0, top: 0, width: el.clientWidth, height: el.clientHeight };
      },
      setPointerCapture() {},
      releasePointerCapture() {},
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
      disabled: false,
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
       * @param {any} event
       */
      dispatch(type, event) {
        for (const fn of el.listeners[type] ?? []) fn(event);
      },
    };
    return el;
  }

  const list = createElement('ul');
  list.id = 'compose-layer-list';
  const empty = createElement('p');
  const frame = createElement('img');
  frame.id = 'compose-preview-frame';

  return {
    createElement,
    list,
    empty,
    frame,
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

const sceneWithLayers = {
  id: 'scn_a',
  name: 'Alpha',
  canvas: { width: 320, height: 180 },
  layers: [
    {
      id: 'lyr_back',
      name: 'Back',
      stackIndex: 0,
      bounds: { x: 0, y: 0, width: 320, height: 180 },
      offsetX: 0,
      offsetY: 0,
    },
    {
      id: 'lyr_front',
      name: 'Front',
      stackIndex: 1,
      bounds: { x: 80, y: 60, width: 80, height: 40 },
      offsetX: 0,
      offsetY: 0,
    },
    {
      id: 'lyr_hidden',
      name: 'Hidden',
      stackIndex: 2,
      hidden: true,
      bounds: { x: 70, y: 50, width: 100, height: 60 },
    },
  ],
};

test('clicking the still picks the top layer and syncs the dock', () => {
  const layers = composeHitLayersFromScene(sceneWithLayers);
  assert.equal(layers.length, 2);
  assert.equal(composePickLayerAtPoint(layers, 100, 70), 'lyr_front');
  assert.equal(composePickLayerAtPoint(layers, 10, 10), 'lyr_back');

  const doc = composeDocument();
  const project = { scenes: [sceneWithLayers] };
  /** @type {string | null} */
  let selected = null;
  renderComposeLayerList(doc, doc.list, doc.empty, project, 'scn_a', 'lyr_back', {
    onSelect(layerId) {
      selected = layerId;
    },
  });

  bindComposeCanvasPointer(doc.frame, {
    project,
    sceneId: 'scn_a',
    onSelect(layerId) {
      selected = layerId;
      renderComposeLayerList(doc, doc.list, doc.empty, project, 'scn_a', layerId);
    },
  });

  doc.frame.dispatch('pointerdown', {
    button: 0,
    pointerId: 1,
    clientX: 100,
    clientY: 70,
    preventDefault() {},
  });
  doc.frame.dispatch('pointerup', {
    button: 0,
    pointerId: 1,
    clientX: 100,
    clientY: 70,
  });

  assert.equal(selected, 'lyr_front');
  const buttons = walk(doc.list).filter((el) => el.className === 'compose-layer-button');
  const front = buttons.find((el) => el.getAttribute('data-layer-id') === 'lyr_front');
  assert.equal(front?.getAttribute('aria-current'), 'true');
});

test('dragging persists translation through layer-translate', async () => {
  const project = { folderId: 'canvas_cut', scenes: [{ ...sceneWithLayers }] };
  const before = project.scenes[0].layers.find((l) => l.id === 'lyr_front');
  assert.ok(before);
  const updated = {
    ...project,
    scenes: [{
      ...sceneWithLayers,
      layers: sceneWithLayers.layers.map((layer) => (
        layer.id === 'lyr_front'
          ? {
            ...layer,
            offsetX: 4,
            offsetY: 2,
            bounds: { x: 84, y: 62, width: 80, height: 40 },
          }
          : layer
      )),
    }],
  };
  /** @type {Array<Record<string, unknown>>} */
  const bodies = [];
  const fetchImpl = async (path, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ ok: true, project: updated }),
    };
  };
  const result = await postComposeLayerWrite(fetchImpl, 'canvas_cut', 'layer-translate', {
    sceneId: 'scn_a',
    layerId: 'lyr_front',
    offsetX: 4,
    offsetY: 2,
  }, project);
  assert.equal(result.ok, true);
  assert.deepEqual(bodies[0], {
    sceneId: 'scn_a',
    layerId: 'lyr_front',
    offsetX: 4,
    offsetY: 2,
  });
  assert.equal(updated.scenes[0].layers.find((l) => l.id === 'lyr_front').offsetX, 4);

  const next = composeTranslateOffsetAfterDrag({ offsetX: 0, offsetY: 0 }, { dx: 4, dy: 2 });
  assert.equal(next.write, true);
  if (next.write) {
    assert.deepEqual({ offsetX: next.offsetX, offsetY: next.offsetY }, { offsetX: 4, offsetY: 2 });
  }
  assert.equal(before.bounds.x, 80);
});

test('a locked layer selects and refuses canvas drag writes', () => {
  const lockedScene = {
    ...sceneWithLayers,
    layers: [
      {
        id: 'lyr_lock',
        name: 'Locked',
        stackIndex: 1,
        locked: true,
        bounds: { x: 80, y: 60, width: 80, height: 40 },
        offsetX: 0,
        offsetY: 0,
      },
      sceneWithLayers.layers[0],
    ],
  };
  const layers = composeHitLayersFromScene(lockedScene);
  assert.equal(composePickLayerAtPoint(layers, 100, 70), 'lyr_lock');
  assert.equal(resolveComposeCanvasDrag({ moved: true, locked: true }).write, false);

  /** @type {Array<{ layerId: string, offsetX: number, offsetY: number }>} */
  const writes = [];
  const doc = composeDocument();
  bindComposeCanvasPointer(doc.frame, {
    project: { scenes: [lockedScene] },
    sceneId: 'scn_a',
    onSelect() {},
    onTranslate(layerId, offsetX, offsetY) {
      writes.push({ layerId, offsetX, offsetY });
    },
  });

  doc.frame.dispatch('pointerdown', {
    button: 0,
    pointerId: 2,
    clientX: 100,
    clientY: 70,
    preventDefault() {},
  });
  doc.frame.dispatch('pointermove', {
    pointerId: 2,
    clientX: 140,
    clientY: 90,
  });
  doc.frame.dispatch('pointerup', {
    pointerId: 2,
    clientX: 140,
    clientY: 90,
  });
  assert.deepEqual(writes, []);
});

test('Compose still reuses the studio preview path only', () => {
  assert.equal(
    composePreviewPath('lesson', 12),
    '/api/projects/lesson/preview?frame=12&format=png',
  );
  const canvasSource = readFileSync(join(ROOT, 'studio', 'compose-canvas.js'), 'utf8');
  assert.equal(/renderStudioPreviewFrame|createRenderer|second renderer|fetchComposePreviewPng/.test(canvasSource), false);
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(js, /bindComposeCanvasPointer/);
  assert.match(js, /onComposeLayerWrite\('layer-translate'/);
  assert.match(js, /fetchComposePreviewPng/);
  assert.equal(/renderStudioPreviewFrame/.test(js), false);
});

test('project summary exposes canvas and layer bounds for hit testing', () => {
  const dir = join(ROOT, 'fixtures', 'archived-projects', 'v5');
  const session = new ProjectSession();
  assert.equal(session.open(dir).ok, true);
  const summary = studioProjectSummary(/** @type {any} */ (session.project), 'v5_fixture');
  const scene = summary.scenes[0];
  assert.equal(scene.canvas.width, 320);
  assert.equal(scene.canvas.height, 180);
  const desk = scene.layers.find((layer) => layer.id === 'lyr_desk');
  assert.ok(desk?.bounds);
  assert.ok(composePointHitsBounds(desk.bounds.x + 1, desk.bounds.y + 1, desk.bounds));

  const mapped = composeProjectPointFromPreview(
    {
      naturalWidth: 320,
      naturalHeight: 180,
      clientWidth: 320,
      clientHeight: 180,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 180 }),
    },
    { clientX: 160, clientY: 90 },
    composeSceneCanvasSize(scene),
  );
  assert.equal(mapped.ok, true);
  if (mapped.ok) {
    assert.equal(mapped.x, 160);
    assert.equal(mapped.y, 90);
  }
});