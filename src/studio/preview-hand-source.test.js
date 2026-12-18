import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as yieldToWork } from 'node:timers/promises';
import { ProjectSession } from '../project/session.js';
import { objectsScene } from '../project/testing/pen-wait-scenes.js';
import { buildSyntheticHand } from '../scene/testing/hand-fixture.js';
import { loadPenAsset } from '../scene/pen.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { createHandStore } from './hand.js';
import { encodeStudioPreviewFrame } from './preview.js';
import { PreviewPreparationCache } from './preview-preparation.js';
import { createPreviewWorkerRenderer } from './preview-worker-renderer.js';

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'studio-hand-source-'));
  const dir = join(root, 'hand'); mkdirSync(dir);
  const hand = buildSyntheticHand();
  const files = Object.fromEntries(['arm', 'tip', 'shadow'].map((role) => [role, join(dir, hand.id + '-' + role + '.png')]));
  const original = {
    arm: encodePng(hand.arm, hand.width, hand.height),
    tip: encodePng(hand.tipLayer, hand.width, hand.height),
    shadow: encodePng(hand.shadow, hand.width, hand.height),
  };
  for (const role of ['arm', 'tip', 'shadow']) {
    writeFileSync(files[role], original[role]); utimesSync(files[role], 1700000000, 1700000000);
  }
  const scene = objectsScene(join(root, 'art'), [{ id: 'lyr_a', name: 'Line', ticks: 100 }]);
  const session = new ProjectSession();
  assert.equal(session.create('cut', 'Synthetic', [{ scene }]).ok, true);
  const store = createHandStore({ handDir: dir });
  function change(role, stamp = 1700000001) {
    const pixels = Uint8Array.from(role === 'arm' ? hand.arm : hand.shadow);
    for (let i = 0; i < pixels.length; i += 4) {
      if (!pixels[i + 3]) continue;
      if (role === 'arm' && pixels[i] === 190) pixels.set([30, 90, 210, 255], i);
      if (role === 'shadow') pixels[i + 3] = 210;
    }
    writeFileSync(files[role], encodePng(pixels, hand.width, hand.height));
    utimesSync(files[role], stamp, stamp);
  }
  function restore(role, stamp = 1700000002) {
    writeFileSync(files[role], original[role]); utimesSync(files[role], stamp, stamp);
  }
  return { root, dir, files, store, change, restore, project: session.project };
}
function makeCache(store, options = {}) {
  return new PreviewPreparationCache({
    handStore: store, ...options,
  });
}
for (const role of ['arm', 'shadow']) {
  test('same-ID ' + role + ' replacement invalidates a cached preview', () => {
    const f = setup(), cache = makeCache(f.store);
    try {
      const before = encodeStudioPreviewFrame(f.project, 1, 'png', { hand: f.store });
      assert.equal(before.ok, true);
      cache.store('cut', f.project, 1, before.body);
      f.change(role);
      const after = encodeStudioPreviewFrame(f.project, 1, 'png', { hand: f.store });
      assert.equal(after.ok, true);
      assert.notDeepEqual(after.body, before.body, 'replacement changes visible pixels');
      assert.equal(cache.read('cut', f.project, 1), null, 'the old hand cannot be reused');
    } finally { cache.close(); rmSync(f.root, { recursive: true, force: true }); }
  });
}
test('an in-flight hand A to B to A cannot poison the cache', async () => {
  const f = setup();
  let started, release, calls = 0;
  const first = new Promise((resolve) => { started = resolve; });
  const cache = makeCache(f.store, { render(project, frame, hand) {
    if (++calls !== 1) return { ok: false, errors: [] };
    started();
    return new Promise((resolve) => { release = () => resolve(encodeStudioPreviewFrame(project, frame, 'png',
      { hand: { resolve: () => hand ?? f.store.resolve(project.size) } })); });
  } });
  try {
    const fresh = encodeStudioPreviewFrame(f.project, 1, 'png', { hand: f.store });
    cache.prepare('cut', f.project, 1); await first;
    f.change('arm'); f.store.resolve(f.project.size);
    release();
    f.restore('arm'); f.store.resolve(f.project.size);
    const deadline = Date.now() + 5000;
    let retained;
    while (Date.now() < deadline && !(retained = cache.read('cut', f.project, 1))) await yieldToWork();
    assert.ok(retained);
    assert.deepEqual(retained, fresh.body, 'the cached frame uses the original hand');
  } finally { cache.close(); rmSync(f.root, { recursive: true, force: true }); }
});

test('foreground caching uses the captured hand even if the source changes during rendering', () => {
  const f = setup(), cache = makeCache(f.store);
  try {
    const fresh = encodeStudioPreviewFrame(f.project, 1, 'png', { hand: f.store });
    const result = cache.renderAndStore('cut', f.project, 1, (project, frame, hand) => {
      f.change('shadow'); f.store.resolve(project.size);
      try { return encodeStudioPreviewFrame(project, frame, 'png', { hand: { resolve: () => hand ?? f.store.resolve(project.size) } }); }
      finally { f.restore('shadow'); f.store.resolve(project.size); }
    });
    assert.deepEqual(result.body, fresh.body);
    assert.deepEqual(cache.read('cut', f.project, 1), fresh.body);
  } finally { cache.close(); rmSync(f.root, { recursive: true, force: true }); }
});

test('the preview worker renders the captured hand after an external replacement', async () => {
  const f = setup(), worker = createPreviewWorkerRenderer(f.store);
  let finished, calls = 0;
  const done = new Promise((resolve) => { finished = resolve; });
  const cache = makeCache(f.store, { render(project, frame, hand) {
    if (++calls !== 1) return { ok: false, errors: [] };
    f.change('arm'); f.store.resolve(project.size);
    return worker.render(project, frame, undefined, undefined, hand).then((result) => {
      f.restore('arm'); f.store.resolve(project.size); finished(); return result;
    });
  } });
  try {
    const fresh = encodeStudioPreviewFrame(f.project, 1, 'png', { hand: f.store });
    cache.prepare('cut', f.project, 1); await done;
    const deadline = Date.now() + 5000;
    let retained;
    while (Date.now() < deadline && !(retained = cache.read('cut', f.project, 1))) await yieldToWork();
    assert.ok(retained, 'worker result is cached');
    assert.deepEqual(retained, fresh.body, 'worker pixels use the captured hand');
  } finally { cache.close(); worker.close(); rmSync(f.root, { recursive: true, force: true }); }
});

test('hand content changes are detected when file size and modification time match', () => {
  const f = setup(), cache = makeCache(f.store);
  try {
    const pad = (bytes) => Buffer.concat([bytes, Buffer.alloc(16384 - bytes.length)]);
    const original = pad(readFileSync(f.files.arm));
    writeFileSync(f.files.arm, original); utimesSync(f.files.arm, 1700000000, 1700000000);
    const before = encodeStudioPreviewFrame(f.project, 1, 'png', { hand: f.store });
    cache.store('cut', f.project, 1, before.body);
    f.change('arm', 1700000000);
    writeFileSync(f.files.arm, pad(readFileSync(f.files.arm))); utimesSync(f.files.arm, 1700000000, 1700000000);
    const after = encodeStudioPreviewFrame(f.project, 1, 'png', { hand: f.store });
    assert.notDeepEqual(after.body, before.body);
    assert.equal(cache.read('cut', f.project, 1), null);
  } finally { cache.close(); rmSync(f.root, { recursive: true, force: true }); }
});

test('hand loading uses the same captured bytes that identify the hand', () => {
  const f = setup();
  try {
    const original = f.store.resolve(f.project.size);
    assert.equal(original.ok, true);
    let loads = 0;
    const store = createHandStore({ handDir: f.dir, load(path, options) {
      loads++; f.change('arm');
      return loadPenAsset(path, options);
    } });
    const captured = store.resolve(f.project.size);
    assert.equal(captured.ok, true);
    assert.equal(captured.hand.pen.sha256, original.hand.pen.sha256, 'load cannot read the replacement');
    f.restore('arm');
    assert.equal(store.resolve(f.project.size).hand.pen.sha256, original.hand.pen.sha256);
    assert.equal(loads, 1);
  } finally { rmSync(f.root, { recursive: true, force: true }); }
});

test('a request uses one captured hand for foreground pixels and cache identity', () => {
  const f = setup();
  let resolves = 0;
  const cache = makeCache({ resolve(size) { resolves++; return f.store.resolve(size); } });
  try {
    const fresh = encodeStudioPreviewFrame(f.project, 1, 'png', { hand: f.store });
    const context = cache.captureHand(f.project);
    assert.equal(Object.isFrozen(context), true);
    const result = cache.renderAndStore('cut', f.project, 1, (project, frame, hand) => {
      f.change('arm');
      return encodeStudioPreviewFrame(project, frame, 'png', { hand: { resolve: () => hand } });
    }, context);
    assert.equal(resolves, 1, 'the request resolves only once');
    assert.deepEqual(result.body, fresh.body, 'foreground pixels use the captured hand');
    f.restore('arm');
    assert.deepEqual(cache.read('cut', f.project, 1), fresh.body, 'restored source agrees with the stored pixels');
    f.change('arm');
    assert.equal(cache.read('cut', f.project, 1), null, 'the next request detects the replacement');
  } finally { cache.close(); rmSync(f.root, { recursive: true, force: true }); }
});
