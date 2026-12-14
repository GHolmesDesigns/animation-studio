import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bindComposeCanvasPointer,
  composeHandleHitRadiusProject,
  composeHitLayersFromScene,
  composeMatrixFromScaleRotate,
  composePickHandleAtPoint,
  composePickLayerAtPoint,
  composePointHitsBounds,
  composeProjectPointFromPreview,
  composeRotationAfterDrag,
  composeScaleAfterCornerDrag,
  composeSceneCanvasSize,
  composeSelectionFrame,
  composeTranslateOffsetAfterDrag,
  normalizeComposeRotationDeg,
  renderComposeSelectionOverlay,
  resolveComposeCanvasDrag,
  snapComposeRotationDeg,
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
       * @param {any} [_options]
       */
      addEventListener(type, fn, _options) {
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

  /**
   * @param {string} _ns
   * @param {string} tag
   */
  function createElementNS(_ns, tag) {
    return createElement(tag);
  }

  const list = createElement('ul');
  list.id = 'compose-layer-list';
  const empty = createElement('p');
  const frame = createElement('img');
  frame.id = 'compose-preview-frame';
  const overlay = createElement('svg');
  overlay.id = 'compose-selection-overlay';
  overlay.ownerDocument = { createElementNS };
  const host = createElement('document');

  return {
    createElement,
    createElementNS,
    list,
    empty,
    frame,
    overlay,
    host,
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
      contentBounds: { width: 320, height: 180 },
      offsetX: 0,
      offsetY: 0,
    },
    {
      id: 'lyr_front',
      name: 'Front',
      stackIndex: 1,
      bounds: { x: 80, y: 60, width: 80, height: 40 },
      contentBounds: { width: 80, height: 40 },
      offsetX: 0,
      offsetY: 0,
      transform: { opacity: 100, flipX: false, flipY: false },
    },
    {
      id: 'lyr_hidden',
      name: 'Hidden',
      stackIndex: 2,
      hidden: true,
      bounds: { x: 70, y: 50, width: 100, height: 60 },
      contentBounds: { width: 100, height: 60 },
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

test('on a 1080×1920 scene a drag moves the layer by what the pointer moved', () => {
  // A tall frame is shown narrowed to fit the window (decision 0100): the
  // element is 360×640 CSS pixels for a 1080×1920 canvas, so 1 px is 3.
  const scene = {
    id: 'scn_tall',
    canvas: { width: 1080, height: 1920 },
    layers: [{
      id: 'lyr_low', name: 'Low', stackIndex: 0, offsetX: 0, offsetY: 0,
      bounds: { x: 600, y: 1500, width: 120, height: 90 },
    }],
  };
  const doc = composeDocument();
  Object.assign(doc.frame, { naturalWidth: 304, naturalHeight: 540, clientWidth: 360, clientHeight: 640 });
  /** @type {any[]} */
  const writes = [];
  bindComposeCanvasPointer(doc.frame, {
    project: { scenes: [scene] },
    sceneId: 'scn_tall',
    onSelect() {},
    onTranslate(layerId, offsetX, offsetY) {
      writes.push([layerId, offsetX, offsetY]);
    },
  });
  // Press on the drawing (project 660, 1545), then move 20 px right and 40 px up.
  const at = (/** @type {number} */ clientX, /** @type {number} */ clientY) => ({
    button: 0, pointerId: 1, clientX, clientY, preventDefault() {},
  });
  doc.frame.dispatch('pointerdown', at(220, 515));
  doc.frame.dispatch('pointermove', at(240, 475));
  doc.frame.dispatch('pointerup', at(240, 475));
  assert.deepEqual(writes, [['lyr_low', 60, -120]]);
});

test('the selection outline is shown by its attribute, as an SVG element needs', () => {
  // A real <svg> has no `hidden` property, so setting one shows nothing.
  const attrs = new Set(['hidden']);
  const overlay = {
    ownerDocument: {
      createElementNS: () => ({ setAttribute() {}, append() {} }),
    },
    replaceChildren() {},
    append() {},
    setAttribute(name) { attrs.add(name); },
    removeAttribute(name) { attrs.delete(name); },
  };
  const image = { naturalWidth: 320, naturalHeight: 180, clientWidth: 320, clientHeight: 180 };
  const canvas = { width: 1920, height: 1080 };
  const frame = composeSelectionFrame({
    id: 'lyr_a', offsetX: 0, offsetY: 0, bounds: { x: 100, y: 100, width: 300, height: 200 },
  });
  renderComposeSelectionOverlay(overlay, image, canvas, frame);
  assert.equal(attrs.has('hidden'), false);
  renderComposeSelectionOverlay(overlay, image, canvas, null);
  assert.equal(attrs.has('hidden'), true);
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
  assert.match(js, /onComposeLayerWrite\('layer-scale-rotate'/);
  assert.match(js, /fetchComposePreviewPng/);
  assert.equal(/renderStudioPreviewFrame/.test(js), false);
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  assert.match(html, /id="compose-selection-overlay"/);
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

test('handle hit radius grows when the still is displayed small', () => {
  const radius = composeHandleHitRadiusProject(
    {
      naturalWidth: 320,
      naturalHeight: 180,
      clientWidth: 32,
      clientHeight: 18,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 32, height: 18 }),
    },
    { width: 320, height: 180 },
  );
  assert.equal(radius, 100);
});

test('handle drags map pointers outside the preview image', () => {
  const image = {
    naturalWidth: 320,
    naturalHeight: 180,
    clientWidth: 320,
    clientHeight: 180,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 180 }),
  };
  const canvas = { width: 320, height: 180 };
  const clipped = composeProjectPointFromPreview(image, { clientX: 400, clientY: 90 }, canvas);
  assert.equal(clipped.ok, false);
  const extended = composeProjectPointFromPreview(
    image,
    { clientX: 400, clientY: 90 },
    canvas,
    { allowOutside: true },
  );
  assert.equal(extended.ok, true);
  if (extended.ok) {
    assert.equal(extended.x, 400);
    assert.equal(extended.y, 90);
  }
});

test('handle hit-test finds corners and the rotation handle', () => {
  const layer = sceneWithLayers.layers.find((row) => row.id === 'lyr_front');
  const frame = composeSelectionFrame(layer);
  assert.ok(frame);
  const se = frame.corners.find((corner) => corner.id === 'se');
  assert.ok(se);
  assert.deepEqual(composePickHandleAtPoint(frame, se.x, se.y), { kind: 'scale', corner: 'se' });
  assert.deepEqual(
    composePickHandleAtPoint(frame, frame.rotationHandle.x, frame.rotationHandle.y),
    { kind: 'rotate' },
  );
  assert.equal(composePickHandleAtPoint(frame, frame.centre.x, frame.centre.y), null);

  const locked = composeSelectionFrame({ ...layer, locked: true });
  assert.ok(locked);
  assert.equal(composePickHandleAtPoint(locked, se.x, se.y), null);
});

test('corner drag scales proportionally and Shift scales freely', () => {
  const layer = sceneWithLayers.layers.find((row) => row.id === 'lyr_front');
  const frame = composeSelectionFrame(layer);
  assert.ok(frame);
  const se = frame.corners.find((corner) => corner.id === 'se');
  assert.ok(se);
  const start = {
    scaleX: 1,
    scaleY: 1,
    centre: frame.centre,
    startPointer: { x: se.x, y: se.y },
    matrix: frame.matrix,
  };
  const far = {
    x: frame.centre.x + (se.x - frame.centre.x) * 2,
    y: frame.centre.y + (se.y - frame.centre.y) * 2,
  };
  const proportional = composeScaleAfterCornerDrag(start, far, { free: false });
  assert.equal(proportional.write, true);
  if (proportional.write) {
    assert.ok(Math.abs(proportional.scaleX - 2) < 1e-6);
    assert.ok(Math.abs(proportional.scaleY - 2) < 1e-6);
  }

  const freePointer = {
    x: frame.centre.x + (se.x - frame.centre.x) * 2,
    y: frame.centre.y + (se.y - frame.centre.y) * 1.5,
  };
  const free = composeScaleAfterCornerDrag(start, freePointer, { free: true });
  assert.equal(free.write, true);
  if (free.write) {
    assert.ok(Math.abs(free.scaleX - 2) < 1e-6);
    assert.ok(Math.abs(free.scaleY - 1.5) < 1e-6);
    assert.notEqual(free.scaleX, free.scaleY);
  }
});

test('rotation drag turns about the centre and Shift snaps to 15°', () => {
  assert.equal(snapComposeRotationDeg(22), 15);
  assert.equal(snapComposeRotationDeg(23), 30);
  assert.equal(normalizeComposeRotationDeg(190), -170);

  const centre = { x: 100, y: 100 };
  const start = {
    rotationDeg: 0,
    centre,
    startPointer: { x: 100, y: 60 },
  };
  const quarter = composeRotationAfterDrag(start, { x: 140, y: 100 }, { snap: false });
  assert.equal(quarter.write, true);
  if (quarter.write) {
    assert.ok(Math.abs(quarter.rotationDeg - 90) < 1e-6);
  }

  const snapped = composeRotationAfterDrag(start, { x: 120, y: 65 }, { snap: true });
  assert.equal(snapped.write, true);
  if (snapped.write) {
    assert.equal(snapped.rotationDeg % 15, 0);
  }
});

test('releasing a corner handle writes layer-scale-rotate once', () => {
  /** @type {Array<{ layerId: string, scaleX: number, scaleY: number, rotationDeg: number }>} */
  const writes = [];
  const doc = composeDocument();
  /** @type {string | null} */
  let selected = 'lyr_front';
  const controller = bindComposeCanvasPointer(doc.frame, {
    project: { scenes: [sceneWithLayers] },
    sceneId: 'scn_a',
    overlay: doc.overlay,
    host: doc.host,
    getSelectedLayerId() {
      return selected;
    },
    onSelect(layerId) {
      selected = layerId;
    },
    onScaleRotate(layerId, scaleX, scaleY, rotationDeg) {
      writes.push({ layerId, scaleX, scaleY, rotationDeg });
    },
  });

  const frame = composeSelectionFrame(sceneWithLayers.layers.find((row) => row.id === 'lyr_front'));
  assert.ok(frame);
  const se = frame.corners.find((corner) => corner.id === 'se');
  assert.ok(se);
  controller.syncOverlay();

  doc.frame.dispatch('pointerdown', {
    button: 0,
    pointerId: 7,
    clientX: se.x,
    clientY: se.y,
    shiftKey: false,
    preventDefault() {},
  });
  const farX = frame.centre.x + (se.x - frame.centre.x) * 2;
  const farY = frame.centre.y + (se.y - frame.centre.y) * 2;
  doc.frame.dispatch('pointermove', {
    pointerId: 7,
    clientX: farX,
    clientY: farY,
    shiftKey: false,
  });
  doc.frame.dispatch('pointermove', {
    pointerId: 7,
    clientX: farX + 1,
    clientY: farY + 1,
    shiftKey: false,
  });
  assert.deepEqual(writes, []);
  doc.frame.dispatch('pointerup', {
    pointerId: 7,
    clientX: farX,
    clientY: farY,
    shiftKey: false,
  });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].layerId, 'lyr_front');
  assert.ok(Math.abs(writes[0].scaleX - 2) < 0.05);
  assert.ok(Math.abs(writes[0].scaleY - 2) < 0.05);
  assert.equal(writes[0].rotationDeg, 0);
});

test('Escape mid-handle-drag cancels with no write', () => {
  /** @type {Array<unknown>} */
  const writes = [];
  const doc = composeDocument();
  const controller = bindComposeCanvasPointer(doc.frame, {
    project: { scenes: [sceneWithLayers] },
    sceneId: 'scn_a',
    overlay: doc.overlay,
    host: doc.host,
    getSelectedLayerId: () => 'lyr_front',
    onScaleRotate(...args) {
      writes.push(args);
    },
  });
  const frame = composeSelectionFrame(sceneWithLayers.layers.find((row) => row.id === 'lyr_front'));
  assert.ok(frame);
  const se = frame.corners.find((corner) => corner.id === 'se');
  assert.ok(se);
  controller.syncOverlay();

  doc.frame.dispatch('pointerdown', {
    button: 0,
    pointerId: 8,
    clientX: se.x,
    clientY: se.y,
    shiftKey: false,
    preventDefault() {},
  });
  doc.frame.dispatch('pointermove', {
    pointerId: 8,
    clientX: se.x + 40,
    clientY: se.y + 20,
    shiftKey: false,
  });
  doc.host.dispatch('keydown', {
    key: 'Escape',
    preventDefault() {},
    stopImmediatePropagation() {},
  });
  doc.frame.dispatch('pointerup', {
    pointerId: 8,
    clientX: se.x + 40,
    clientY: se.y + 20,
    shiftKey: false,
  });
  assert.deepEqual(writes, []);
});

test('a locked layer cannot be scaled or rotated from the canvas', () => {
  const lockedScene = {
    ...sceneWithLayers,
    layers: [
      {
        id: 'lyr_lock',
        name: 'Locked',
        stackIndex: 1,
        locked: true,
        bounds: { x: 80, y: 60, width: 80, height: 40 },
        contentBounds: { width: 80, height: 40 },
        offsetX: 0,
        offsetY: 0,
        transform: { opacity: 100, flipX: false, flipY: false },
      },
      sceneWithLayers.layers[0],
    ],
  };
  /** @type {Array<unknown>} */
  const writes = [];
  const doc = composeDocument();
  const controller = bindComposeCanvasPointer(doc.frame, {
    project: { scenes: [lockedScene] },
    sceneId: 'scn_a',
    overlay: doc.overlay,
    host: doc.host,
    getSelectedLayerId: () => 'lyr_lock',
    onScaleRotate(...args) {
      writes.push(args);
    },
  });
  const frame = composeSelectionFrame(lockedScene.layers[0]);
  assert.ok(frame);
  assert.equal(frame.locked, true);
  const se = frame.corners.find((corner) => corner.id === 'se');
  assert.ok(se);
  assert.equal(composePickHandleAtPoint(frame, se.x, se.y), null);
  controller.syncOverlay();

  doc.frame.dispatch('pointerdown', {
    button: 0,
    pointerId: 9,
    clientX: se.x,
    clientY: se.y,
    shiftKey: false,
    preventDefault() {},
  });
  doc.frame.dispatch('pointermove', {
    pointerId: 9,
    clientX: se.x + 30,
    clientY: se.y + 20,
    shiftKey: false,
  });
  doc.frame.dispatch('pointerup', {
    pointerId: 9,
    clientX: se.x + 30,
    clientY: se.y + 20,
    shiftKey: false,
  });
  assert.deepEqual(writes, []);
  assert.ok(composeMatrixFromScaleRotate(2, 1, 90));
});