// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { encodePng } from '../src/scene/testing/png-encode.js';
import { writeBlankSceneHandoff } from '../src/scene/blank-scene.js';
import { decodePng } from '../src/scene/png-decode.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSession, remasterScene } from '../src/project/index.js';
import { objectsScene } from '../src/project/testing/pen-wait-scenes.js';
import { createStudioServer } from '../src/studio/http.js';
import { bindComposeReorder, composeLayerThumbnail, composeSceneThumbnail, composeSeconds,
  renderComposeSceneStrip, reorderComposeItem } from './compose-scene-strip.js';
import { renderComposeLayerList } from './compose-layers.js';

/** Minimal DOM for testing the controls and their event handlers. */
function documentFixture() {
  function createElement(tag) {
    const node = { tag, dataset: {}, attrs: {}, children: [], events: {}, textContent: '',
      setAttribute(key, value) { this.attrs[key] = value; },
      addEventListener(key, fn) { this.events[key] = fn; },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      fire(key, event = {}) { this.events[key]?.(event); },
    };
    return node;
  }
  return { createElement, createTextNode: (text) => ({ textContent: text }) };
}

test('drag and scene menu use the same single-item order, including both ends', () => {
  const ids = ['a', 'b', 'c'];
  assert.deepEqual(reorderComposeItem(ids, 'b', 'a'), ['b', 'a', 'c']);
  assert.deepEqual(reorderComposeItem(ids, 'a', 'c'), ['b', 'c', 'a']);
  assert.equal(reorderComposeItem(ids, 'a', 'a'), null);
  assert.equal(reorderComposeItem(ids, 'missing', 'b'), null);
  assert.deepEqual(ids, ['a', 'b', 'c']);
  const doc = documentFixture();
  const list = doc.createElement('ul');
  const menu = doc.createElement('div');
  const results = [];
  renderComposeSceneStrip(doc, list, null, { scenes: ids.map((id) => ({ id, name: id, durationTicks: 3600 })) }, 'b', {
    projectId: null, menuRoot: menu, onSelect() {}, onReorder: (next, source) => results.push([next, source]),
    onDuplicate() {}, onDelete() {}, onTrace() {},
  });
  assert.equal(menu.children.length, 1);
  const actions = menu.children[0].children[1].children;
  assert.deepEqual(actions.map((item) => item.textContent), ['Move earlier', 'Move later', 'Duplicate', 'Trace', 'Delete']);
  actions[0].fire('click');
  let prevented = false;
  const transfer = { types: ['application/x-studio-compose-scene'], getData: () => 'b' };
  list.children[0].fire('drop', { dataTransfer: transfer, preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(results, [[['b', 'a', 'c'], 'b'], [['b', 'a', 'c'], 'b']]);
  assert.equal(list.children[1].children[0].attrs['aria-current'], 'true');
});

test('layer controls expose pictures, order and visibility and refuse crossing locked layers', () => {
  const doc = documentFixture();
  const list = doc.createElement('ul');
  const writes = [];
  const project = { scenes: [{ id: 's', layers: [
    { id: 'a', name: 'A', stackIndex: 0 }, { id: 'b', name: 'B', stackIndex: 1, locked: true },
    { id: 'c', name: 'C', stackIndex: 2 },
  ] }] };
  renderComposeLayerList(doc, list, null, project, 's', 'a', {
    projectId: 'p', onStackOrder: (ids) => writes.push(ids), onHidden() {}, onLocked() {},
  });
  const first = list.children[0];
  const select = first.children[0].children[0].children[0];
  assert.match(select.children[0].src, /layer-thumbnail\?scene=s&layer=a/);
  const transfer = { types: ['application/x-studio-compose-layer'], getData: () => 'a' };
  list.children[2].fire('drop', { dataTransfer: transfer, preventDefault() {} });
  assert.deepEqual(writes, []);
  assert.equal(list.children[1].draggable, undefined);
  assert.equal(first.children[0].children[1].children.length, 3);
});

test('labels and thumbnail links preserve seconds and encode IDs', () => {
  assert.equal(composeSeconds(600 * 120 + 120), '120.2 s');
  assert.equal(composeSeconds(20), '0.03 s');
  assert.equal(composeSceneThumbnail('p a', 's&'), '/api/projects/p%20a/thumbnail?scene=s%26');
  assert.equal(composeLayerThumbnail('p', 's', 'l&'), '/api/projects/p/layer-thumbnail?scene=s&layer=l%26');
});

test('scene and isolated layer pictures render without writing the saved project', async () => {
  const root = mkdtempSync(join(tmpdir(), 'compose-strip-test-'));
  let server;
  try {
    const scene = objectsScene(root, [{ id: 'lyr_a', name: 'A', ticks: 300 }, { id: 'lyr_b', name: 'B', ticks: 300 }]);
    // Give each layer a distinct finished raster as well as its drawing path.
    for (const [index, id] of ['lyr_a', 'lyr_b'].entries()) {
      const { width, height } = scene.canvas;
      const pixels = new Uint8Array(width * height * 4);
      for (let y = 15 + index * 80; y < 45 + index * 80; y++) {
        for (let x = 20; x < 120; x++) {
          const p = (y * width + x) * 4;
          pixels.set(index ? [35, 90, 210, 255] : [210, 55, 40, 255], p);
        }
      }
      writeFileSync(join(scene.source.directory, 'layers', id + '.png'), encodePng(pixels, width, height));
    }
    const session = new ProjectSession();
    assert.equal(session.create('cut', 'Synthetic cut', [
      { scene: remasterScene(scene, 'scn_a', 'A') }, { scene: remasterScene(scene, 'scn_b', 'B') },
    ]).ok, true);
    assert.equal(session.setLayerHidden('scn_a', 'lyr_b', true).ok, true);
    const dir = join(root, 'projects', 'cut');
    assert.equal(session.save(dir).ok, true);
    const blank = writeBlankSceneHandoff(join(root, 'blank-art'), 'scn_blank', 'Blank', scene.canvas);
    assert.equal(blank.ok, true);
    for (const [id, holdTicks] of [['blank', 3600], ['zero', 0]]) {
      const emptySession = new ProjectSession();
      assert.equal(emptySession.create(id, 'Empty scene', [{ scene: blank.scene, holdTicks }]).ok, true);
      assert.equal(emptySession.save(join(root, 'projects', id)).ok, true);
    }
    const before = readFileSync(join(dir, 'project.json'));
    server = createStudioServer({ projectsDir: join(root, 'projects'), proposalsDir: join(root, 'proposals'), port: 0 });
    const { port } = await server.listen({ port: 0 });
    const base = 'http://127.0.0.1:' + port;
    const picture = async (url) => {
      const response = await fetch(base + url);
      assert.equal(response.status, 200, url);
      assert.equal(response.headers.get('content-type'), 'image/png');
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
      return bytes;
    };
    await picture(composeSceneThumbnail('cut', 'scn_a'));
    await picture(composeSceneThumbnail('cut', 'scn_b'));
    await picture(composeSceneThumbnail('blank', 'scn_blank'));
    assert.equal((await fetch(base + composeSceneThumbnail('zero', 'scn_blank'))).status, 404);
    const a = await picture(composeLayerThumbnail('cut', 'scn_a', 'lyr_a'));
    const b = await picture(composeLayerThumbnail('cut', 'scn_a', 'lyr_b'));
    assert.notDeepEqual(a, b, 'Different finished layers have different pictures');
    const pixelsA = decodePng(a);
    const pixelsB = decodePng(b);
    assert.equal(pixelsA.width <= 144 && pixelsA.height <= 96, true);
    const contains = (bitmap, r, g, b) => {
      for (let i = 0; i < bitmap.data.length; i += bitmap.channels) {
        if (bitmap.data[i] === r && bitmap.data[i + 1] === g && bitmap.data[i + 2] === b) return true;
      }
      return false;
    };
    assert.equal(contains(pixelsA, 210, 55, 40), true);
    assert.equal(contains(pixelsA, 35, 90, 210), false);
    assert.equal(contains(pixelsB, 35, 90, 210), true);
    assert.equal(contains(pixelsB, 210, 55, 40), false);
    assert.equal((await fetch(base + composeSceneThumbnail('cut', 'missing'))).status, 404);
    assert.equal((await fetch(base + composeLayerThumbnail('cut', 'scn_a', '../missing'))).status, 404);
    assert.deepEqual(readFileSync(join(dir, 'project.json')), before);
  } finally {
    if (server) await server.close();
    rmSync(root, { recursive: true, force: true });
  }
});
