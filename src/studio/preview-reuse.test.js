import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { setImmediate as yieldToWork } from 'node:timers/promises';
import { ProjectSession, remasterScene } from '../project/index.js';
import { resolveSceneFrame } from '../project/export-compose.js';
import { videoDurationTicks } from '../project/cues.js';
import { objectsScene } from '../project/testing/pen-wait-scenes.js';
import { ticksToFrame } from '../scene/timeline.js';
import { completedRasterFrameInputs } from '../scene/render-frame.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { encodeStudioPreviewFrame } from './preview.js';
import { PreviewPreparationCache } from './preview-preparation.js';
import { createPreviewWorkerRenderer } from './preview-worker-renderer.js';

function fixture(root) {
  const art = objectsScene(root, [{ id: 'lyr_a', name: 'Line', ticks: 40 }]);
  const session = new ProjectSession();
  const ids = Array.from({ length: 6 }, (_, i) => 'scn_00' + (i + 1));
  const created = session.create('cut', 'Synthetic cut', ids.map((id) => ({ scene: remasterScene(art, id, id) })));
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  const span = Math.ceil((session.project.scenes[0].timing.durationTicks + 200) / 20) * 20;
  for (const [index, id] of ids.entries()) {
    assert.equal(session.setSceneHold(id, 200).ok, true);
    assert.equal(session.setSceneCue(id, index * span).ok, true);
  }
  return { session, ids, span };
}

async function complete(cache, project) {
  const total = ticksToFrame(videoDurationTicks(project));
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline && cache.status('cut', project).ready < total) await yieldToWork();
  assert.equal(cache.status('cut', project).ready, total, 'all missing ranges must be prepared');
}

function hashes(root) {
  const result = {};
  function walk(dir) {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      if (item.isDirectory()) walk(path);
      else result[relative(root, path)] = createHash('sha256').update(readFileSync(path)).digest('hex');
    }
  }
  walk(root);
  return result;
}

test('a later scrub still prepares the edited scene and retains the other five scenes', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-reuse-'));
  const calls = [];
  const cache = new PreviewPreparationCache({ render(project, frame) {
    const resolved = resolveSceneFrame(project.scenes, frame);
    calls.push(resolved.scene.scene.id);
    return { ok: true, contentType: 'image/png', body: Buffer.from(String(frame)), frame: {} };
  } });
  try {
    const { session, ids } = fixture(root);
    const before = session.project;
    cache.prepare('cut', before, 0);
    await complete(cache, before);
    calls.length = 0;
    assert.equal(session.setObjectCue(ids[1], 'lyr_a', 20).ok, true);
    const after = session.project;
    cache.prepare('cut', after, ticksToFrame(videoDurationTicks(after)) - 1);
    await complete(cache, after);
    const total = ticksToFrame(videoDurationTicks(after));
    const editedFrames = Array.from({ length: total }, (_, frame) => frame)
      .filter((frame) => resolveSceneFrame(after.scenes, frame)?.scene.scene.id === ids[1]).length;
    assert.equal(calls.length, editedFrames, 'each edited frame is prepared once');
    assert.ok(editedFrames > 0, 'the edited scene has frames');
    assert.deepEqual([...new Set(calls)], [ids[1]], 'the five unchanged scenes are never rendered again');
  } finally {
    cache.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('a canceled render cannot restore stale pixels after an edit resumes preparation', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-cancel-'));
  let firstStarted;
  let secondStarted;
  let releaseFirst;
  let releaseSecond;
  const first = new Promise((resolve) => { firstStarted = resolve; });
  const second = new Promise((resolve) => { secondStarted = resolve; });
  let calls = 0;
  const picture = (value) => ({ ok: true, contentType: 'image/png', body: Buffer.from(value), frame: {} });
  const cache = new PreviewPreparationCache({ render() {
    calls++;
    if (calls === 1) {
      firstStarted();
      return new Promise((resolve) => { releaseFirst = () => resolve(picture('stale')); });
    }
    if (calls === 2) {
      secondStarted();
      return new Promise((resolve) => { releaseSecond = () => resolve(picture('current')); });
    }
    return picture('current');
  } });
  try {
    const { session, ids } = fixture(root);
    cache.prepare('cut', session.project, 0);
    await first;
    cache.pause();
    assert.equal(session.setObjectCue(ids[0], 'lyr_a', 20).ok, true);
    const revised = session.project;
    cache.prepare('cut', revised, 0);
    releaseFirst();
    await second;
    assert.equal(cache.read('cut', revised, 0), null, 'the canceled picture was never stored');
    releaseSecond();
    await complete(cache, revised);
    assert.deepEqual(cache.read('cut', revised, 0), Buffer.from('current'));
  } finally {
    releaseFirst?.();
    releaseSecond?.();
    cache.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('retained pictures match fresh pixels and stay outside the saved project', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-pixels-'));
  const cache = new PreviewPreparationCache();
  try {
    const { session, ids, span } = fixture(root);
    const folder = join(root, 'project');
    assert.equal(session.save(folder).ok, true);
    const beforeFiles = hashes(folder);
    const before = session.project;
    const frames = ids.map((_, i) => ticksToFrame(i * span) + 1);
    for (const frame of frames) {
      const image = encodeStudioPreviewFrame(before, frame, 'png');
      assert.equal(image.ok, true);
      cache.store('cut', before, frame, image.body);
    }
    assert.equal(session.setObjectCue(ids[1], 'lyr_a', 20).ok, true);
    const after = session.project;
    for (const [index, frame] of frames.entries()) {
      const retained = cache.read('cut', after, frame);
      if (index === 1) { assert.equal(retained, null, 'changed scene cannot serve old pixels'); continue; }
      const fresh = encodeStudioPreviewFrame(after, frame, 'png');
      assert.ok(retained && fresh.ok, 'unchanged picture remains available');
      assert.deepEqual(retained, fresh.body, 'retained PNG equals a fresh render');
    }
    assert.equal(relative(folder, cache.directory).startsWith('..'), true, 'cache is outside the project');
    assert.equal(existsSync(cache.directory), true);
    assert.deepEqual(hashes(folder), beforeFiles, 'preview preparation writes nothing in the project');
  } finally {
    cache.close();
    rmSync(root, { recursive: true, force: true });
  }
});

function paintLayer(scene, color) {
  const { width, height } = scene.canvas;
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set(color, i);
  const path = join(scene.source.directory, ...scene.layers[0].file.split('/'));
  writeFileSync(path, encodePng(pixels, width, height));
  return path;
}

test('an unchanged outgoing endpoint retains incoming wipes while a changed endpoint invalidates only its wipe', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-endpoint-'));
  const cache = new PreviewPreparationCache();
  try {
    const { session, ids, span } = fixture(root);
    paintLayer(session.project.scenes[1].scene, [180, 20, 20, 255]);
    const before = session.project;
    const start = ticksToFrame(2 * span);
    const frames = Array.from({ length: 16 }, (_, i) => start + i);
    const pictures = frames.map((frame) => {
      const picture = encodeStudioPreviewFrame(before, frame, 'png');
      assert.equal(picture.ok, true);
      cache.store('cut', before, frame, picture.body);
      return picture.body;
    });
    assert.equal(session.setObjectCue(ids[1], 'lyr_a', 20).ok, true);
    const moved = session.project;
    for (const [i, frame] of frames.entries()) {
      const fresh = encodeStudioPreviewFrame(moved, frame, 'png');
      assert.deepEqual(fresh.body, pictures[i], 'moving the pen cue leaves the outgoing final picture unchanged');
      assert.deepEqual(cache.read('cut', moved, frame), fresh.body, 'the unchanged wipe remains ready');
    }
    assert.equal(session.setLayerHidden(ids[1], 'lyr_a', true).ok, true);
    const hidden = session.project;
    const changed = encodeStudioPreviewFrame(hidden, start, 'png');
    assert.notDeepEqual(changed.body, pictures[0], 'hiding the outgoing art changes the wipe');
    for (const [i, frame] of frames.entries()) {
      const fresh = encodeStudioPreviewFrame(hidden, frame, 'png');
      if (i < 15) assert.equal(cache.read('cut', hidden, frame), null, 'changed outgoing picture invalidates the wipe');
      else assert.deepEqual(cache.read('cut', hidden, frame), fresh.body, 'post-wipe pictures remain ready');
    }
    assert.equal(session.setSceneTransition(ids[2], 'cut').ok, true);
    const cut = session.project;
    const cutPicture = encodeStudioPreviewFrame(cut, start, 'png');
    cache.store('cut', cut, start, cutPicture.body);
    assert.equal(session.setLayerHidden(ids[1], 'lyr_a', false).ok, true);
    assert.deepEqual(cache.read('cut', session.project, start), encodeStudioPreviewFrame(session.project, start, 'png').body,
      'a cut has no outgoing dependency');
  } finally {
    cache.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('replaced source pixels invalidate an otherwise unchanged outgoing endpoint', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-source-'));
  const cache = new PreviewPreparationCache();
  try {
    const { session, ids, span } = fixture(root);
    const path = paintLayer(session.project.scenes[1].scene, [180, 20, 20, 255]);
    utimesSync(path, 1700000000, 1700000000);
    const frame = ticksToFrame(2 * span);
    const before = encodeStudioPreviewFrame(session.project, frame, 'png');
    cache.store('cut', session.project, frame, before.body);
    paintLayer(session.project.scenes[1].scene, [20, 20, 180, 255]);
    utimesSync(path, 1700000001, 1700000001);
    assert.equal(session.setObjectCue(ids[1], 'lyr_a', 20).ok, true);
    const fresh = encodeStudioPreviewFrame(session.project, frame, 'png');
    assert.notDeepEqual(fresh.body, before.body);
    assert.equal(cache.read('cut', session.project, frame), null, 'changed layer bytes cannot reuse the old wipe');
  } finally {
    cache.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('partial or unknown endpoint layers keep the full scene identity', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-partial-'));
  try {
    const { session } = fixture(root);
    const { timeline, scene } = session.project.scenes[0];
    assert.ok(completedRasterFrameInputs(timeline, scene.layers));
    const stroke = timeline.strokes[0];
    assert.equal(completedRasterFrameInputs({ ...timeline, strokes: [{ ...stroke, endTicks: timeline.durationTicks + 20 }] }, scene.layers), null);
    assert.equal(completedRasterFrameInputs({ ...timeline, strokes: [{ ...stroke, layerId: 'missing' }] }, scene.layers), null);
    assert.equal(completedRasterFrameInputs({ ...timeline, reveals: [{ layerId: scene.layers[0].id, mode: 'wipe',
      direction: 'left-to-right', startTicks: timeline.durationTicks, durationTicks: 20 }] }, scene.layers), null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('in-place source edits invalidate cached pictures on the same project object', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-same-source-'));
  const cache = new PreviewPreparationCache();
  try {
    const { session, span } = fixture(root);
    const project = session.project;
    const path = paintLayer(project.scenes[0].scene, [180, 20, 20, 255]);
    utimesSync(path, 1700000000, 1700000000);
    const frame = ticksToFrame(span) - 1;
    const wipe = ticksToFrame(span);
    const before = encodeStudioPreviewFrame(project, frame, 'png');
    const oldWipe = encodeStudioPreviewFrame(project, wipe, 'png');
    cache.store('cut', project, frame, before.body);
    cache.store('cut', project, wipe, oldWipe.body);
    paintLayer(project.scenes[0].scene, [20, 20, 180, 255]);
    utimesSync(path, 1700000001, 1700000001);
    const fresh = encodeStudioPreviewFrame(project, frame, 'png');
    assert.notDeepEqual(fresh.body, before.body, 'the source edit changes the picture');
    assert.equal(cache.read('cut', project, frame), null, 'the old picture is discarded');
    assert.equal(cache.read('cut', project, wipe), null, 'the outgoing wipe is discarded');
  } finally { cache.close(); rmSync(root, { recursive: true, force: true }); }
});

test('in-place source edits restart in-flight preparation', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-source-flight-'));
  let started, release;
  const first = new Promise((resolve) => { started = resolve; });
  let calls = 0;
  let cancels = 0;
  const picture = (value) => ({ ok: true, contentType: 'image/png', body: Buffer.from(value), frame: {} });
  const cache = new PreviewPreparationCache({ cancelRender() { cancels++; }, render() {
    calls++;
    if (calls === 1) { started(); return new Promise((resolve) => { release = () => resolve(picture('stale')); }); }
    return picture('current');
  } });
  try {
    const { session } = fixture(root);
    const project = session.project;
    const path = paintLayer(project.scenes[0].scene, [180, 20, 20, 255]);
    utimesSync(path, 1700000000, 1700000000);
    cache.prepare('cut', project, 0);
    await first;
    paintLayer(project.scenes[0].scene, [20, 20, 180, 255]);
    utimesSync(path, 1700000001, 1700000001);
    const before = cancels;
    cache.prepare('cut', project, 0);
    assert.equal(cancels, before + 1, 'the old render is canceled for the new source');
    release();
    await complete(cache, project);
    assert.deepEqual(cache.read('cut', project, 0), Buffer.from('current'), 'stale render cannot be stored');
  } finally { release?.(); cache.close(); rmSync(root, { recursive: true, force: true }); }
});

test('a source changed during rendering cannot store its old picture without a new prepare', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-source-during-render-'));
  let start, next, release;
  const first = new Promise((resolve) => { start = resolve; });
  const second = new Promise((resolve) => { next = resolve; });
  let calls = 0;
  const picture = (value) => ({ ok: true, contentType: 'image/png', body: Buffer.from(value), frame: {} });
  const cache = new PreviewPreparationCache({ render() {
    if (++calls === 1) { start(); return new Promise((resolve) => { release = () => resolve(picture('stale')); }); }
    next(); return picture('current');
  } });
  try {
    const { session } = fixture(root);
    const project = session.project;
    const path = paintLayer(project.scenes[0].scene, [180, 20, 20, 255]);
    utimesSync(path, 1700000000, 1700000000);
    cache.prepare('cut', project, 0); await first;
    paintLayer(project.scenes[0].scene, [20, 20, 180, 255]);
    utimesSync(path, 1700000001, 1700000001);
    release(); await second;
    assert.equal(cache.read('cut', project, 0), null, 'the stale render was never stored');
  } finally { release?.(); cache.close(); rmSync(root, { recursive: true, force: true }); }
});

test('an in-flight A to B to A source change cannot cache B pixels under A', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-source-aba-'));
  let started, release, calls = 0;
  const first = new Promise((resolve) => { started = resolve; });
  const cache = new PreviewPreparationCache({ render(project, frame) {
    if (++calls !== 1) return { ok: false, errors: [] };
    started();
    return new Promise((resolve) => { release = () => resolve(encodeStudioPreviewFrame(project, frame, 'png')); });
  } });
  try {
    const { session, span } = fixture(root);
    const project = session.project;
    const path = paintLayer(project.scenes[0].scene, [180, 20, 20, 255]);
    const original = readFileSync(path);
    const frame = ticksToFrame(span) - 1;
    const fresh = encodeStudioPreviewFrame(project, frame, 'png');
    assert.equal(fresh.ok, true);
    cache.prepare('cut', project, frame);
    await first;
    paintLayer(project.scenes[0].scene, [20, 20, 180, 255]);
    const changed = encodeStudioPreviewFrame(project, frame, 'png');
    assert.notDeepEqual(changed.body, fresh.body, 'the temporary source changes pixels');
    release();
    writeFileSync(path, original);
    const deadline = Date.now() + 5000;
    let retained;
    while (Date.now() < deadline && !(retained = cache.read('cut', project, frame))) await yieldToWork();
    assert.ok(retained, 'the unchanged source can still be prepared');
    assert.deepEqual(retained, fresh.body, 'the cached picture must match the original source');
  } finally { cache.close(); rmSync(root, { recursive: true, force: true }); }
});

test('a foreground picture is cached only from its captured source bytes', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-foreground-aba-'));
  const cache = new PreviewPreparationCache();
  try {
    const { session, span } = fixture(root);
    const project = session.project;
    const path = paintLayer(project.scenes[0].scene, [180, 20, 20, 255]);
    const original = readFileSync(path);
    const frame = ticksToFrame(span) - 1;
    const fresh = encodeStudioPreviewFrame(project, frame, 'png');
    const result = cache.renderAndStore('cut', project, frame, (snapshot, at) => {
      paintLayer(project.scenes[0].scene, [20, 20, 180, 255]);
      try { return encodeStudioPreviewFrame(snapshot, at, 'png'); }
      finally { writeFileSync(path, original); }
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.body, fresh.body);
    assert.deepEqual(cache.read('cut', project, frame), fresh.body);
  } finally { cache.close(); rmSync(root, { recursive: true, force: true }); }
});

test('the preview worker renders captured bytes after the source changes', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-worker-source-'));
  const worker = createPreviewWorkerRenderer({ resolve: () => ({ ok: true, hand: null }) });
  let project, path, original, finished, calls = 0;
  const done = new Promise((resolve) => { finished = resolve; });
  const cache = new PreviewPreparationCache({ render(snapshot, frame) {
    if (++calls !== 1) return { ok: false, errors: [] };
    paintLayer(project.scenes[0].scene, [20, 20, 180, 255]);
    return worker.render(snapshot, frame).then((result) => {
      writeFileSync(path, original);
      finished();
      return result;
    });
  } });
  try {
    const setup = fixture(root);
    project = setup.session.project;
    path = paintLayer(project.scenes[0].scene, [180, 20, 20, 255]);
    original = readFileSync(path);
    const frame = ticksToFrame(setup.span) - 1;
    const fresh = encodeStudioPreviewFrame(project, frame, 'png');
    cache.prepare('cut', project, frame);
    await done;
    const deadline = Date.now() + 5000;
    let retained;
    while (Date.now() < deadline && !(retained = cache.read('cut', project, frame))) await yieldToWork();
    assert.ok(retained, 'the worker result was cached');
    assert.deepEqual(retained, fresh.body, 'worker pixels match the captured original');
  } finally { cache.close(); worker.close(); rmSync(root, { recursive: true, force: true }); }
});

test('repeated playback misses do not scan an already running project', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-playback-scan-'));
  let started, release, scans = 0;
  const first = new Promise((resolve) => { started = resolve; });
  const cache = new PreviewPreparationCache({
    render() {
      started();
      return new Promise((resolve) => { release = () => resolve({ ok: false, errors: [] }); });
    },
  });
  try {
    const { session } = fixture(root);
    const project = new Proxy(session.project, { get(target, key, receiver) {
      if (key === 'scenes') scans++;
      return Reflect.get(target, key, receiver);
    } });
    const request = cache.prepareForPlayback.bind(cache);
    request('cut', project, 0);
    await first;
    scans = 0;
    for (let i = 0; i < 5; i++) request('cut', project, i);
    assert.equal(scans, 0, 'playback misses must not rescan all scene sources while the same job runs');
  } finally { cache.close(); release?.(); rmSync(root, { recursive: true, force: true }); }
});

test('a saved replacement starts a new playback preparation job', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-playback-replacement-'));
  let started, release, scans = 0, cancels = 0, renders = 0;
  const first = new Promise((resolve) => { started = resolve; });
  const picture = (project, frame) => ({ ok: true, contentType: 'image/png', frame: {},
    body: Buffer.from(JSON.stringify([frame, project.scenes[0].objectCues[0].cueTicks])) });
  const cache = new PreviewPreparationCache({
    identitySalt() { scans++; return ''; },
    cancelRender() { cancels++; },
    render(project, frame) {
      if (++renders === 1) {
        started();
        return new Promise((resolve) => { release = () => resolve(picture(project, frame)); });
      }
      return picture(project, frame);
    },
  });
  try {
    const { session, ids } = fixture(root);
    const folder = join(root, 'saved');
    assert.equal(session.save(folder).ok, true);
    cache.prepareForPlayback('cut', session.project, 0);
    await first;
    assert.equal(session.setObjectCue(ids[0], 'lyr_a', 20).ok, true);
    assert.equal(session.save(folder).ok, true);
    const reopened = new ProjectSession();
    assert.equal(reopened.open(folder).ok, true);
    const replacement = reopened.project;
    assert.notEqual(replacement, session.project, 'the saved project is reopened as a new object');
    const beforeScans = scans, beforeCancels = cancels;
    cache.prepareForPlayback('cut', replacement, 0);
    assert.ok(scans > beforeScans, 'the new project is scanned');
    assert.equal(cancels, beforeCancels + 1, 'the old job is canceled');
    const finish = release; release = null; finish();
    await complete(cache, replacement);
    assert.deepEqual(cache.read('cut', replacement, 0), picture(replacement, 0).body);
  } finally { cache.close(); release?.(); rmSync(root, { recursive: true, force: true }); }
});

test('a running playback job cannot serve a stale out-of-band source', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-playback-source-'));
  let started, release, renders = 0;
  const first = new Promise((resolve) => { started = resolve; });
  let target;
  const cache = new PreviewPreparationCache({ render(project, frame) {
    if (++renders === 1) {
      started();
      return new Promise((resolve) => { release = () => resolve(encodeStudioPreviewFrame(project, frame, 'png')); });
    }
    return frame === target ? encodeStudioPreviewFrame(project, frame, 'png')
      : { ok: true, contentType: 'image/png', body: Buffer.from(String(frame)), frame: {} };
  } });
  try {
    const { session, span } = fixture(root);
    const project = session.project;
    paintLayer(project.scenes[0].scene, [180, 20, 20, 255]);
    target = ticksToFrame(span) - 1;
    const old = encodeStudioPreviewFrame(project, target, 'png');
    cache.store('cut', project, target, old.body);
    cache.prepareForPlayback('cut', project, 0);
    await first;
    paintLayer(project.scenes[0].scene, [20, 20, 180, 255]);
    const fresh = encodeStudioPreviewFrame(project, target, 'png');
    assert.notDeepEqual(fresh.body, old.body, 'the changed source changes pixels');
    assert.equal(cache.read('cut', project, target), null, 'old pixels are rejected during the active job');
    cache.prepareForPlayback('cut', project, target);
    const finish = release; release = null; finish();
    const deadline = Date.now() + 5000;
    let retained;
    while (Date.now() < deadline && !(retained = cache.read('cut', project, target))) await yieldToWork();
    assert.deepEqual(retained, fresh.body, 'the prepared picture uses the new source');
  } finally { cache.close(); release?.(); rmSync(root, { recursive: true, force: true }); }
});

test('a changed hand replaces a slow playback job even for the same project', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-preview-playback-hand-'));
  let started, release, handId = 'A', resolves = 0, cancels = 0, renders = 0;
  const first = new Promise((resolve) => { started = resolve; });
  const picture = (hand) => ({ ok: true, contentType: 'image/png', frame: {}, body: Buffer.from(hand.hand.pen.sha256) });
  const cache = new PreviewPreparationCache({
    handStore: { resolve() {
      resolves++;
      return { ok: true, hand: { pen: { sha256: handId, width: 1, height: 1,
        tipAnchor: { x: 0, y: 0 }, rest: { x: 1, y: 1 }, liftOffset: { x: 0, y: 0 }, scale: 1, shadow: null } } };
    } },
    cancelRender() { cancels++; },
    render(project, frame, hand) {
      if (++renders === 1) {
        started();
        return new Promise((resolve) => { release = () => resolve(picture(hand)); });
      }
      return picture(hand);
    },
  });
  try {
    const { session } = fixture(root);
    const project = session.project;
    cache.prepareForPlayback('cut', project, 0, cache.captureHand(project));
    await first;
    handId = 'B';
    const context = cache.captureHand(project);
    const beforeResolves = resolves, beforeCancels = cancels;
    cache.prepareForPlayback('cut', project, 0, context);
    assert.equal(resolves, beforeResolves, 'the request uses its captured hand without another resolution');
    assert.equal(cancels, beforeCancels + 1, 'the old hand job is canceled immediately');
    const finish = release; release = null; finish();
    await complete(cache, project);
    assert.deepEqual(cache.read('cut', project, 0), Buffer.from('B'), 'only the replacement hand is cached');
  } finally { cache.close(); release?.(); rmSync(root, { recursive: true, force: true }); }
});
