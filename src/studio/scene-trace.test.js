import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProjectSession } from '../project/index.js';
import { decodePng } from '../scene/png-decode.js';
import { solidRgba, buildRgbaPsd } from '../scene/testing/psd-rgba-build.js';
import { createStudioServer } from './http.js';
import { clearStudioProjectCache } from './projects.js';
import { mergeTracedScene } from './scene-trace.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LINE_ART = join(ROOT, 'fixtures', 'numbered-layers', 'cells', '001');
const C123_FIXTURE = join(ROOT, 'fixtures', 'psd', 'studio-two-groups.psd');

/** @param {string} dir */
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/**
 * @param {string} dir
 */
function fingerprint(dir) {
  const hash = createHash('sha256');
  const walk = (/** @type {string} */ current) => {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      const rel = relative(dir, path).replaceAll('\\', '/');
      const st = statSync(path);
      if (st.isDirectory()) {
        hash.update(`dir ${rel}\n`);
        walk(path);
      } else {
        hash.update(`file ${rel} ${st.size}\n`);
        hash.update(readFileSync(path));
      }
    }
  };
  if (existsSync(dir)) walk(dir);
  return hash.digest('hex');
}

/**
 * @param {number} port
 * @param {string} path
 * @param {RequestInit} [init]
 */
async function fetchJson(port, path, init) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, init);
  const body = await response.json();
  return { response, body };
}

/**
 * @param {number} port
 * @param {string} path
 * @param {RequestInit} [init]
 */
async function fetchNdjson(port, path, init) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, init);
  const text = await response.text();
  const events = text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line));
  return { response, events, text };
}

/**
 * @param {string} projectsDir
 * @param {(port: number) => Promise<void>} run
 */
async function withStudio(projectsDir, run) {
  clearStudioProjectCache();
  const studio = createStudioServer({
    host: '127.0.0.1',
    port: 0,
    projectsDir,
  });
  const { port } = await studio.listen({ port: 0 });
  try {
    await run(port);
  } finally {
    await studio.close();
    clearStudioProjectCache();
  }
}

/**
 * @param {number} port
 * @param {string} folderId
 */
async function createProject(port, folderId) {
  const created = await fetchJson(port, '/api/projects', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ folderId, name: folderId }),
  });
  assert.equal(created.response.status, 201, JSON.stringify(created.body));
  return created.body.project;
}

/**
 * @param {number} port
 * @param {string} folderId
 * @param {Buffer} bytes
 */
async function uploadPsd(port, folderId, bytes) {
  const response = await fetch(`http://127.0.0.1:${port}/api/projects/${folderId}/uploads/psd`, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'content-length': String(bytes.length),
    },
    body: new Uint8Array(bytes),
  });
  const body = await response.json();
  return { response, body };
}

/**
 * @param {number} port
 * @param {string} folderId
 * @param {Record<string, unknown>} payload
 */
function importGroup(port, folderId, payload) {
  return fetchJson(port, `/api/projects/${folderId}/scenes/scene-import-psd`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

/**
 * @param {number} port
 * @param {string} folderId
 * @param {string} sceneId
 * @param {AbortSignal} [signal]
 */
function traceScene(port, folderId, sceneId, signal) {
  return fetchNdjson(port, `/api/projects/${folderId}/scenes/scene-trace`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sceneId }),
    signal,
  });
}

/** Drawable line-art layers plus one solid the pen cannot draw. */
function drawableTracePsd() {
  const place = (/** @type {string} */ file, x, y) => {
    const png = decodePng(readFileSync(join(LINE_ART, file)));
    return {
      rect: { top: y, left: x, bottom: y + png.height, right: x + png.width },
      rgba: png.data,
    };
  };
  return buildRgbaPsd({
    nodes: [{
      name: 'Scene',
      children: [
        { name: '01-head', ...place('01-head.png', 40, 40) },
        { name: '02-torso', ...place('02-torso.png', 80, 40) },
        { name: '10-desk', ...place('10-desk.png', 120, 40) },
        {
          name: '30-mark',
          rect: { top: 200, left: 40, bottom: 220, right: 60 },
          rgba: solidRgba(20, 20, 0x7a, 0x1f, 0x2b),
        },
      ],
    }],
  });
}

test('mergeTracedScene keeps hidden, locked, translation and prior paths', () => {
  /** @type {import('../scene/import-prepared-scene.js').Scene} */
  const original = {
    id: 'scn_001',
    name: 'One',
    canvas: { width: 100, height: 100 },
    colorRoles: { 'ink.primary': '#111111' },
    reference: { file: 'reference.png' },
    source: { directory: '/tmp', manifest: 'handoff.json', manifestSha256: 'a'.repeat(64) },
    layers: [
      {
        id: 'lyr_a', name: '01-a', file: 'layers/a.png', width: 10, height: 10,
        bounds: { x: 0, y: 0, width: 10, height: 10 }, stackIndex: 0, offsetX: 3, offsetY: 4,
        locked: true, drawNumber: 1,
      },
      {
        id: 'lyr_b', name: '02-b', file: 'layers/b.png', width: 10, height: 10,
        bounds: { x: 10, y: 0, width: 10, height: 10 }, stackIndex: 1, offsetX: 0, offsetY: 0,
        hidden: true, drawNumber: 2,
      },
    ],
    paths: [{
      id: 'lyr_a_pth_1', layerId: 'lyr_a', type: 'polyline', pass: 'ink', colorRole: 'ink.primary',
      points: [[1, 1], [2, 2]],
    }],
    drawOrder: ['lyr_a_pth_1'],
  };
  /** @type {import('../scene/import-prepared-scene.js').Scene} */
  const assembled = {
    ...original,
    colorRoles: { 'ink.primary': '#222222', 'fill.paper': '#eeeeee' },
    layers: original.layers.map((layer) => ({
      ...layer,
      offsetX: 0,
      offsetY: 0,
      hidden: undefined,
      locked: undefined,
    })),
    paths: [{
      id: 'lyr_b_pth_1', layerId: 'lyr_b', type: 'polyline', pass: 'ink', colorRole: 'ink.primary',
      points: [[5, 5], [6, 6]],
    }],
    drawOrder: ['lyr_b_pth_1'],
  };
  const merged = mergeTracedScene(original, assembled, new Set(['lyr_b']));
  assert.equal(merged.layers[0].locked, true);
  assert.equal(merged.layers[0].offsetX, 3);
  assert.equal(merged.layers[0].offsetY, 4);
  assert.equal(merged.layers[1].hidden, true);
  assert.deepEqual(
    merged.paths.map((path) => [path.id, path.layerId]),
    [['lyr_a_pth_1', 'lyr_a'], ['lyr_b_pth_1', 'lyr_b']],
  );
  assert.deepEqual(merged.drawOrder, ['lyr_a_pth_1', 'lyr_b_pth_1']);
  assert.equal(merged.colorRoles['ink.primary'], '#222222');
});

test('tracing the C123 fixture names every solid layer as pen-cannot-draw and approves once', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'trace-c123-'));
  try {
    await withStudio(projectsDir, async (port) => {
      await createProject(port, 'cut');
      const uploaded = await uploadPsd(port, 'cut', readFileSync(C123_FIXTURE));
      assert.equal(uploaded.response.status, 201, JSON.stringify(uploaded.body));
      const imported = await importGroup(port, 'cut', {
        sceneId: 'scn_001',
        uploadId: uploaded.body.uploadId,
        group: 'Opening',
      });
      assert.equal(imported.response.status, 200, JSON.stringify(imported.body));
      const traced = await traceScene(port, 'cut', 'scn_001');
      assert.equal(traced.response.status, 200);
      const done = traced.events.find((event) => event.type === 'done');
      assert.equal(done?.ok, true, JSON.stringify(traced.events));
      assert.equal(done.unchanged, false);
      assert.deepEqual(done.sceneWipeLayers.sort(), ['01-mark', '02-title', 'note']);
      assert.deepEqual(done.tracedLayers, []);
      assert.ok(traced.events.some((event) => event.type === 'progress' && event.step === 'pen-cannot-draw'));

      clearStudioProjectCache();
      const session = new ProjectSession();
      const opened = session.open(join(projectsDir, 'cut'));
      assert.equal(opened.ok, true, JSON.stringify(opened.ok ? null : opened.errors));
      assert.equal(opened.project.scenes[0].approval.status, 'approved');
      assert.deepEqual(opened.project.scenes[0].scene.paths, []);

      const before = fingerprint(join(projectsDir, 'cut'));
      const again = await traceScene(port, 'cut', 'scn_001');
      assert.equal(again.response.status, 200);
      const againDone = again.events.find((event) => event.type === 'done');
      assert.equal(againDone?.ok, true, JSON.stringify(again.events));
      assert.equal(againDone.unchanged, true);
      assert.equal(fingerprint(join(projectsDir, 'cut')), before);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('tracing drawable layers streams progress, saves paths, re-trace is a no-op, cancel writes nothing', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'trace-draw-'));
  try {
    await withStudio(projectsDir, async (port) => {
      await createProject(port, 'cut');
      const bytes = drawableTracePsd();
      const uploaded = await uploadPsd(port, 'cut', bytes);
      assert.equal(uploaded.response.status, 201, JSON.stringify(uploaded.body));
      const imported = await importGroup(port, 'cut', {
        sceneId: 'scn_001',
        uploadId: uploaded.body.uploadId,
        group: 'Scene',
      });
      assert.equal(imported.response.status, 200, JSON.stringify(imported.body));

      // Lock one drawable layer: locking must not block tracing.
      const locked = await fetchJson(port, '/api/projects/cut/layers/layer-lock', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sceneId: 'scn_001',
          layerId: imported.body.project.scenes[0].layers.find((layer) => layer.name === '02-torso').id,
          locked: true,
        }),
      });
      assert.equal(locked.response.status, 200, JSON.stringify(locked.body));
      const translated = await fetchJson(port, '/api/projects/cut/layers/layer-translate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sceneId: 'scn_001',
          layerId: imported.body.project.scenes[0].layers.find((layer) => layer.name === '01-head').id,
          offsetX: 5,
          offsetY: -2,
        }),
      });
      assert.equal(translated.response.status, 200, JSON.stringify(translated.body));

      const traced = await traceScene(port, 'cut', 'scn_001');
      assert.equal(traced.response.status, 200);
      const progress = traced.events.filter((event) => event.type === 'progress');
      assert.ok(progress.length >= 3, JSON.stringify(progress));
      assert.ok(progress.every((event) => typeof event.done === 'number' && typeof event.total === 'number'));
      const done = traced.events.find((event) => event.type === 'done');
      assert.equal(done?.ok, true, JSON.stringify(traced.events));
      assert.equal(done.unchanged, false);
      assert.deepEqual(done.sceneWipeLayers, ['30-mark']);
      assert.deepEqual(done.tracedLayers.sort(), ['01-head', '02-torso', '10-desk']);
      assert.ok(done.regionsResolved >= 0);
      const summaryLayers = done.project.scenes[0].layers;
      assert.equal(
        summaryLayers.find((layer) => layer.name === '01-head')?.hasPaths,
        true,
      );
      assert.equal(
        summaryLayers.find((layer) => layer.name === '30-mark')?.hasPaths,
        false,
      );

      clearStudioProjectCache();
      const session = new ProjectSession();
      const opened = session.open(join(projectsDir, 'cut'));
      assert.equal(opened.ok, true, JSON.stringify(opened.errors));
      const scene = opened.project.scenes[0].scene;
      assert.ok(scene.paths.length > 0);
      const byLayer = Object.fromEntries(
        scene.layers.map((layer) => [layer.name, scene.paths.filter((path) => path.layerId === layer.id).length]),
      );
      assert.ok(byLayer['01-head'] > 0);
      assert.ok(byLayer['02-torso'] > 0);
      assert.ok(byLayer['10-desk'] > 0);
      assert.equal(byLayer['30-mark'], 0);
      const torso = scene.layers.find((layer) => layer.name === '02-torso');
      const head = scene.layers.find((layer) => layer.name === '01-head');
      assert.equal(torso?.locked, true);
      assert.equal(head?.offsetX, 5);
      assert.equal(head?.offsetY, -2);
      assert.match(
        opened.project.scenes[0].approval.status === 'approved'
          ? opened.project.scenes[0].approval.reviewedRegions[0].note
          : '',
        /resolved automatically/i,
      );

      const pathBytes = Buffer.from(JSON.stringify(scene.paths));
      const afterFirst = fingerprint(join(projectsDir, 'cut'));
      const again = await traceScene(port, 'cut', 'scn_001');
      assert.equal(again.response.status, 200);
      const againDone = again.events.find((event) => event.type === 'done');
      assert.equal(againDone?.ok, true, JSON.stringify(again.events));
      assert.equal(againDone.unchanged, true);
      assert.deepEqual(againDone.tracedLayers, []);
      assert.equal(fingerprint(join(projectsDir, 'cut')), afterFirst);

      clearStudioProjectCache();
      const reopened = session.open(join(projectsDir, 'cut'));
      assert.equal(reopened.ok, true);
      assert.deepEqual(
        Buffer.from(JSON.stringify(reopened.project.scenes[0].scene.paths)),
        pathBytes,
      );

      // Cancel before any progress can commit: abort the request mid-flight.
      // Seed a second empty scene, import drawable art, then abort early.
      const added = await fetchJson(port, '/api/projects/cut/scenes/scene-add', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Second' }),
      });
      assert.equal(added.response.status, 200, JSON.stringify(added.body));
      const secondId = added.body.project.scenes[1].id;
      const uploaded2 = await uploadPsd(port, 'cut', bytes);
      const imported2 = await importGroup(port, 'cut', {
        sceneId: secondId,
        uploadId: uploaded2.body.uploadId,
        group: 'Scene',
      });
      assert.equal(imported2.response.status, 200, JSON.stringify(imported2.body));
      const beforeCancel = fingerprint(join(projectsDir, 'cut'));
      const ac = new AbortController();
      const response = await fetch(`http://127.0.0.1:${port}/api/projects/cut/scenes/scene-trace`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sceneId: secondId }),
        signal: ac.signal,
      });
      assert.equal(response.status, 200);
      assert.ok(response.body);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let sawProgress = false;
      while (!sawProgress) {
        const { done, value } = await reader.read();
        assert.equal(done, false, 'stream ended before progress');
        buffer += decoder.decode(value, { stream: true });
        for (const line of buffer.split('\n')) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line);
            if (event.type === 'progress') {
              sawProgress = true;
              break;
            }
          } catch {
            // Wait for a complete NDJSON line.
          }
        }
      }
      ac.abort();
      let aborted = false;
      try {
        while (true) {
          const { done } = await reader.read();
          if (done) break;
        }
      } catch (error) {
        aborted = error instanceof Error && error.name === 'AbortError';
      }
      assert.equal(aborted, true);
      await new Promise((resolve) => setTimeout(resolve, 250));
      assert.equal(fingerprint(join(projectsDir, 'cut')), beforeCancel);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('a failed layer leaves the project folder byte-identical', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'trace-fail-'));
  try {
    await withStudio(projectsDir, async (port) => {
      await createProject(port, 'cut');
      // Corrupt a drawable layer PNG after import so proposePaths fails with a
      // non-pen-cannot-draw error (unreadable / invalid PNG).
      const bytes = drawableTracePsd();
      const uploaded = await uploadPsd(port, 'cut', bytes);
      const imported = await importGroup(port, 'cut', {
        sceneId: 'scn_001',
        uploadId: uploaded.body.uploadId,
        group: 'Scene',
      });
      assert.equal(imported.response.status, 200, JSON.stringify(imported.body));
      clearStudioProjectCache();
      const session = new ProjectSession();
      const opened = session.open(join(projectsDir, 'cut'));
      assert.equal(opened.ok, true, JSON.stringify(opened.errors));
      const head = opened.project.scenes[0].scene.layers.find((layer) => layer.name === '01-head');
      assert.ok(head);
      writeFileSync(join(opened.project.scenes[0].scene.source.directory, head.file), Buffer.from('not-a-png'));
      const before = fingerprint(join(projectsDir, 'cut'));
      const traced = await traceScene(port, 'cut', 'scn_001');
      assert.equal(traced.response.status, 200);
      const err = traced.events.find((event) => event.type === 'error');
      assert.equal(err?.ok, false, JSON.stringify(traced.events));
      assert.ok(err.errors[0].code);
      assert.notEqual(err.errors[0].code, 'trace.cancelled');
      assert.equal(fingerprint(join(projectsDir, 'cut')), before);
    });
  } finally {
    cleanup(projectsDir);
  }
});
