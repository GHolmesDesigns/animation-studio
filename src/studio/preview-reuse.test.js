import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { setImmediate as yieldToWork } from 'node:timers/promises';
import { ProjectSession, remasterScene } from '../project/index.js';
import { resolveSceneFrame } from '../project/export-compose.js';
import { videoDurationTicks } from '../project/cues.js';
import { objectsScene } from '../project/testing/pen-wait-scenes.js';
import { ticksToFrame } from '../scene/timeline.js';
import { encodeStudioPreviewFrame } from './preview.js';
import { PreviewPreparationCache } from './preview-preparation.js';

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
