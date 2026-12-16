import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import {
  existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitByDrawNumber } from '../scene/draw-order.js';
import { loadLayerRasters } from '../scene/layer-rasters.js';
import { decodePng } from '../scene/png-decode.js';
import { PSD_LIMITS } from '../scene/psd-layers.js';
import { createTarget, renderFrame } from '../scene/render-frame.js';
import { psdDecoderSandboxArgs } from './psd-import.js';
import {
  buildRgbaPsd, solidRgba, studioTwoGroupPsd,
} from '../scene/testing/psd-rgba-build.js';
import { ProjectSession } from '../project/index.js';
import { createStudioServer } from './http.js';
import { clearStudioProjectCache } from './projects.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'psd', 'studio-two-groups.psd');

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
 * @param {Uint8ClampedArray | Uint8Array} data
 * @param {number} width
 * @param {number} x
 * @param {number} y
 * @param {number} [channels]
 */
function pixel(data, width, x, y, channels = 4) {
  const i = (y * width + x) * channels;
  return [data[i], data[i + 1], data[i + 2], channels === 4 ? data[i + 3] : 255];
}

/** A generated PSD group with one independently colored pixel per named layer. */
function namedGroupPsd(group, names) {
  return buildRgbaPsd({
    width: 1920,
    height: 1080,
    nodes: [{
      name: group,
      children: names.map((name, index) => ({
        name,
        rect: { top: index, left: index, bottom: index + 1, right: index + 1 },
        rgba: solidRgba(1, 1, 24 + index, 40 + index, 56 + index),
      })),
    }],
  });
}

test('the committed fixture is the two-group PSD the studio import tests upload', () => {
  const bytes = readFileSync(FIXTURE);
  assert.deepEqual(bytes, studioTwoGroupPsd());
  assert.equal(bytes.length < 8192, true);
});

test('the decoder child can read the uploaded PSD and cannot read or write anything else', () => {
  const dir = mkdtempSync(join(tmpdir(), 'psd-sandbox-'));
  try {
    const psdPath = join(dir, 'upload.psd');
    const secret = join(dir, 'secret.txt');
    writeFileSync(psdPath, studioTwoGroupPsd());
    writeFileSync(secret, 'private');
    const probe = `
      const fs = require('node:fs');
      const code = (fn) => { try { fn(); return 'allowed'; } catch (e) { return e.code; } };
      console.log(JSON.stringify({
        psd: code(() => fs.readFileSync(${JSON.stringify(psdPath)})),
        secret: code(() => fs.readFileSync(${JSON.stringify(secret)})),
        write: code(() => fs.writeFileSync(${JSON.stringify(join(dir, 'nope.txt'))}, 'x')),
      }));
    `;
    const run = spawnSync(process.execPath, [...psdDecoderSandboxArgs(psdPath), '-e', probe], {
      encoding: 'utf8',
      windowsHide: true,
    });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), {
      psd: 'allowed',
      secret: 'ERR_ACCESS_DENIED',
      write: 'ERR_ACCESS_DENIED',
    });
    assert.equal(existsSync(join(dir, 'nope.txt')), false);
  } finally {
    cleanup(dir);
  }
});

test('uploading a layered PSD lists top-level groups, stores the file once, and refusals leave the project untouched', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'psd-upload-'));
  try {
    await withStudio(projectsDir, async (port) => {
      await createProject(port, 'cut');
      const projectDir = join(projectsDir, 'cut');
      const before = fingerprint(projectDir);
      const fixture = readFileSync(FIXTURE);

      const listed = await uploadPsd(port, 'cut', fixture);
      assert.equal(listed.response.status, 201, JSON.stringify(listed.body));
      assert.equal(listed.body.duplicate, false);
      assert.equal(listed.body.bytes, fixture.length);
      assert.equal(listed.body.uploadId, createHash('sha256').update(fixture).digest('hex'));
      assert.deepEqual(listed.body.groups, [
        { name: 'Opening', layerCount: 3, numberedLayers: 2 },
        { name: 'Closing', layerCount: 1, numberedLayers: 1 },
      ]);
      const stored = join(projectDir, 'uploads', `${listed.body.uploadId}.psd`);
      assert.deepEqual(readFileSync(stored), fixture);

      const again = await uploadPsd(port, 'cut', fixture);
      assert.equal(again.response.status, 200, JSON.stringify(again.body));
      assert.equal(again.body.duplicate, true);
      assert.equal(again.body.uploadId, listed.body.uploadId);
      assert.deepEqual(readdirSync(join(projectDir, 'uploads')), [`${listed.body.uploadId}.psd`]);

      const kept = fingerprint(projectDir);
      /** @type {Array<[string, Buffer, string]>} */
      const refusals = [
        ['psd.signature', Buffer.from('not a photoshop file!!!!'), 'signature'],
        ['psd.psb', buildRgbaPsd({ version: 2, nodes: [{ name: 'x', rect: { top: 0, left: 0, bottom: 1, right: 1 }, rgba: solidRgba(1, 1, 0, 0, 0) }] }), 'psb'],
        ['psd.not-rgb', buildRgbaPsd({ depth: 16, nodes: [{ name: 'x', rect: { top: 0, left: 0, bottom: 1, right: 1 }, rgba: solidRgba(1, 1, 0, 0, 0) }] }), 'depth'],
        ['psd.not-rgb', buildRgbaPsd({ colorMode: 4, nodes: [{ name: 'x', rect: { top: 0, left: 0, bottom: 1, right: 1 }, rgba: solidRgba(1, 1, 0, 0, 0) }] }), 'cmyk'],
      ];
      const wrongType = await fetchJson(port, '/api/projects/cut/uploads/psd', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nope: true }),
      });
      assert.equal(wrongType.response.status, 400, JSON.stringify(wrongType.body));
      assert.equal(wrongType.body.errors[0].code, 'psd.content-type');
      assert.equal(fingerprint(projectDir), kept);

      for (const [code, bytes] of refusals) {
        const refused = await uploadPsd(port, 'cut', bytes);
        assert.equal(refused.response.status, 400, JSON.stringify(refused.body));
        assert.equal(refused.body.errors[0].code, code);
        assert.equal(fingerprint(projectDir), kept, code);
      }

      const missingLengthRaw = await new Promise((resolve, reject) => {
        const socket = net.connect({ host: '127.0.0.1', port }, () => {
          socket.end([
            'POST /api/projects/cut/uploads/psd HTTP/1.1',
            `Host: 127.0.0.1:${port}`,
            'Content-Type: application/octet-stream',
            'Transfer-Encoding: chunked',
            '',
            '4',
            '8BPS',
            '0',
            '',
            '',
          ].join('\r\n'));
        });
        const chunks = [];
        socket.on('data', (chunk) => chunks.push(chunk));
        socket.on('error', reject);
        socket.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      });
      const missingLengthStatus = Number(/^HTTP\/1\.1 (\d+)/.exec(missingLengthRaw)?.[1]);
      const missingLengthBody = JSON.parse(missingLengthRaw.slice(missingLengthRaw.indexOf('\r\n\r\n') + 4));
      const missingLength = { status: missingLengthStatus, body: missingLengthBody };
      assert.equal(missingLength.status, 400);
      assert.equal(missingLength.body.errors[0].code, 'psd.content-length');
      assert.equal(fingerprint(projectDir), kept);

      const tooLarge = await new Promise((resolve, reject) => {
        const req = http.request({
          method: 'POST',
          hostname: '127.0.0.1',
          port,
          path: '/api/projects/cut/uploads/psd',
          headers: {
            'content-type': 'application/octet-stream',
            'content-length': String(PSD_LIMITS.fileBytes + 1),
          },
        }, (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => {
            resolve({
              status: res.statusCode,
              body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
            });
          });
        });
        req.on('error', (error) => resolve({ error }));
        req.end(Buffer.from('8BPS'));
      });
      if (tooLarge.body) {
        assert.equal(tooLarge.status, 400);
        assert.equal(tooLarge.body.errors[0].code, 'psd.too-large');
      }
      assert.equal(fingerprint(projectDir), kept);

      const disconnected = await new Promise((resolve) => {
        const req = http.request({
          method: 'POST',
          hostname: '127.0.0.1',
          port,
          path: '/api/projects/cut/uploads/psd',
          headers: {
            'content-type': 'application/octet-stream',
            'content-length': '100000',
          },
        }, (res) => {
          res.resume();
          res.on('end', () => resolve({ status: res.statusCode }));
        });
        req.on('error', () => resolve({ error: true }));
        req.write(Buffer.from('8BPS'));
        req.destroy();
      });
      assert.ok(disconnected.error === true || disconnected.status === 400);
      const unchanged = await new Promise((resolve) => {
        const start = Date.now();
        const tick = () => {
          if (fingerprint(projectDir) === kept || Date.now() - start > 2000) {
            resolve(fingerprint(projectDir) === kept);
            return;
          }
          setTimeout(tick, 20);
        };
        tick();
      });
      assert.equal(unchanged, true);
      assert.notEqual(kept, before);
      assert.equal(existsSync(join(projectDir, 'uploads', 'partial.psd')), false);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('importing a group into an empty scene saves names, stacking, draw numbers and a white still, and shows the visible layers in full', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'psd-import-'));
  try {
    await withStudio(projectsDir, async (port) => {
      await createProject(port, 'cut');
      const fixture = readFileSync(FIXTURE);
      const uploaded = await uploadPsd(port, 'cut', fixture);
      assert.equal(uploaded.response.status, 201, JSON.stringify(uploaded.body));

      const imported = await importGroup(port, 'cut', {
        sceneId: 'scn_001',
        uploadId: uploaded.body.uploadId,
        group: 'Opening',
      });
      assert.equal(imported.response.status, 200, JSON.stringify(imported.body));
      const scene = imported.body.project.scenes[0];
      assert.deepEqual(
        scene.layers.map((layer) => [layer.name, layer.stackIndex, layer.hidden, layer.drawNumber, layer.bounds]),
        [
          ['02-title', 0, false, 2, { x: 10, y: 12, width: 4, height: 4 }],
          ['note', 1, false, null, { x: 20, y: 12, width: 4, height: 4 }],
          ['01-mark', 2, true, 1, { x: 30, y: 12, width: 4, height: 4 }],
        ],
      );
      assert.deepEqual(
        splitByDrawNumber(scene.layers).numbered.map((layer) => layer.name),
        ['01-mark', '02-title'],
      );
      assert.deepEqual(
        splitByDrawNumber(scene.layers).unnumbered.map((layer) => layer.name),
        ['note'],
      );

      clearStudioProjectCache();
      const session = new ProjectSession();
      const opened = session.open(join(projectsDir, 'cut'));
      assert.equal(opened.ok, true, JSON.stringify(opened.errors));
      const saved = opened.project.scenes[0];
      assert.equal(saved.scene.paths.length, 0);
      assert.deepEqual(saved.scene.drawOrder, []);
      assert.deepEqual(
        saved.scene.layers.map((layer) => [layer.name, layer.stackIndex, layer.hidden === true, layer.drawNumber ?? null]),
        [
          ['02-title', 0, false, 2],
          ['note', 1, false, null],
          ['01-mark', 2, true, 1],
        ],
      );
      const handoff = JSON.parse(readFileSync(join(projectsDir, 'cut', 'scenes', 'scn_001', 'handoff.json'), 'utf8'));
      assert.deepEqual(handoff.paths, []);
      assert.equal(handoff.layers.find((layer) => layer.name === '01-mark').hidden, true);
      assert.equal(handoff.layers.find((layer) => layer.name === '02-title').drawNumber, 2);
      assert.equal(handoff.layers.find((layer) => layer.name === 'note').drawNumber, undefined);

      const reference = decodePng(readFileSync(join(projectsDir, 'cut', 'scenes', 'scn_001', 'reference.png')));
      assert.deepEqual(pixel(reference.data, reference.width, 10, 12, reference.channels).slice(0, 3), [200, 16, 16]);
      assert.deepEqual(pixel(reference.data, reference.width, 20, 12, reference.channels).slice(0, 3), [16, 16, 200]);
      // reference.png is every layer in the group on white, including one the PSD hid.
      // The playing frame below leaves that layer out.
      assert.deepEqual(pixel(reference.data, reference.width, 30, 12, reference.channels).slice(0, 3), [16, 180, 16]);

      const rasters = loadLayerRasters(saved.scene);
      const target = createTarget(saved.scene.canvas.width, saved.scene.canvas.height);
      renderFrame(target, saved.timeline, 0, rasters);
      assert.deepEqual(pixel(target.data, target.width, 10, 12), [200, 16, 16, 255]);
      assert.deepEqual(pixel(target.data, target.width, 20, 12), [16, 16, 200, 255]);
      assert.deepEqual(pixel(target.data, target.width, 30, 12), [255, 255, 255, 255]);

      // The new six-second scene shows imported pathless layers before tracing.
      const preview = await fetch(`http://127.0.0.1:${port}/api/projects/cut/preview?frame=0&format=png`);
      assert.equal(preview.status, 200);
      const previewPng = decodePng(Buffer.from(await preview.arrayBuffer()));
      const scale = previewPng.width / saved.scene.canvas.width;
      assert.deepEqual(pixel(previewPng.data, previewPng.width, Math.floor(10 * scale), Math.floor(12 * scale), previewPng.channels).slice(0, 3), [200, 16, 16]);
      assert.deepEqual(pixel(previewPng.data, previewPng.width, Math.floor(30 * scale), Math.floor(12 * scale), previewPng.channels).slice(0, 3), [255, 255, 255]);

      const again = fingerprint(join(projectsDir, 'cut'));
      const second = await importGroup(port, 'cut', {
        sceneId: 'scn_001',
        uploadId: uploaded.body.uploadId,
        group: 'Closing',
      });
      assert.equal(second.response.status, 400);
      assert.equal(second.body.errors[0].code, 'scene.not-empty');
      assert.equal(fingerprint(join(projectsDir, 'cut')), again);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('lettered PSD groups draw A to Z while preserving names and PSD stacking', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'psd-letter-order-'));
  try {
    await withStudio(projectsDir, async (port) => {
      await createProject(port, 'cut');
      const names = ['F', 'e', 'D', 'c', 'B', 'a'];
      const uploaded = await uploadPsd(port, 'cut', namedGroupPsd('Letters', names));
      assert.equal(uploaded.response.status, 201, JSON.stringify(uploaded.body));
      const imported = await importGroup(port, 'cut', {
        sceneId: 'scn_001', uploadId: uploaded.body.uploadId, group: 'Letters',
      });
      assert.equal(imported.response.status, 200, JSON.stringify(imported.body));
      const layers = imported.body.project.scenes[0].layers;
      assert.deepEqual(layers.map((layer) => [layer.name, layer.stackIndex]), names.map((name, index) => [name, index]));
      assert.deepEqual(
        splitByDrawNumber(layers).numbered.map((layer) => [layer.name, layer.drawNumber]),
        [['a', 1], ['B', 2], ['c', 3], ['D', 4], ['e', 5], ['F', 6]],
      );
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('a non-letter in a PSD group keeps numeric-name ordering behavior', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'psd-mixed-order-'));
  try {
    await withStudio(projectsDir, async (port) => {
      await createProject(port, 'cut');
      const names = ['B', '02-title', 'A-head'];
      const uploaded = await uploadPsd(port, 'cut', namedGroupPsd('Mixed', names));
      assert.equal(uploaded.response.status, 201, JSON.stringify(uploaded.body));
      const imported = await importGroup(port, 'cut', {
        sceneId: 'scn_001', uploadId: uploaded.body.uploadId, group: 'Mixed',
      });
      assert.equal(imported.response.status, 200, JSON.stringify(imported.body));
      const layers = imported.body.project.scenes[0].layers;
      assert.deepEqual(layers.map((layer) => [layer.name, layer.drawNumber]), [
        ['B', null], ['02-title', 2], ['A-head', null],
      ]);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('duplicate lettered names refuse PSD import without changing the project', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'psd-duplicate-letter-'));
  try {
    await withStudio(projectsDir, async (port) => {
      await createProject(port, 'cut');
      const uploaded = await uploadPsd(port, 'cut', namedGroupPsd('Duplicates', ['A', 'a']));
      assert.equal(uploaded.response.status, 201, JSON.stringify(uploaded.body));
      const projectDir = join(projectsDir, 'cut');
      const before = fingerprint(projectDir);
      const refused = await importGroup(port, 'cut', {
        sceneId: 'scn_001', uploadId: uploaded.body.uploadId, group: 'Duplicates',
      });
      assert.equal(refused.response.status, 400, JSON.stringify(refused.body));
      assert.equal(refused.body.errors[0].code, 'layer.duplicate-draw-number');
      assert.match(refused.body.errors[0].message, /"A" and "a".*draw number 1/);
      assert.equal(fingerprint(projectDir), before);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('import refusals return a named error and leave every project folder byte-identical', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'psd-refuse-'));
  try {
    await withStudio(projectsDir, async (port) => {
      await createProject(port, 'cut');
      await createProject(port, 'other');
      const dot = solidRgba(4, 4, 9, 9, 9);
      const rect = { top: 8, left: 8, bottom: 12, right: 12 };
      const nested = buildRgbaPsd({
        nodes: [{
          name: 'Outer',
          children: [
            { name: '01-ink', rect, rgba: dot },
            { name: 'Inner', children: [{ name: '02-inside', rect: { top: 16, left: 16, bottom: 20, right: 20 }, rgba: solidRgba(4, 4, 1, 2, 3) }] },
          ],
        }],
      });
      const hiddenOnly = buildRgbaPsd({
        nodes: [{
          name: 'Ghost',
          children: [{ name: '01-ghost', hidden: true, rect, rgba: dot }],
        }],
      });
      const blank = buildRgbaPsd({
        nodes: [{
          name: 'Empty',
          children: [{ name: '01-clear', rect, rgba: solidRgba(4, 4, 9, 9, 9, 0) }],
        }],
      });
      const zipped = buildRgbaPsd({
        nodes: [{
          name: 'Zipped',
          children: [{ name: '01-zip', compression: 2, rect, rgba: dot }],
        }],
      });
      const small = buildRgbaPsd({
        width: 320,
        height: 180,
        nodes: [{
          name: 'Small',
          children: [{ name: '01-small', rect: { top: 0, left: 0, bottom: 2, right: 2 }, rgba: solidRgba(2, 2, 4, 5, 6) }],
        }],
      });

      const nestedUp = await uploadPsd(port, 'cut', nested);
      const hiddenUp = await uploadPsd(port, 'cut', hiddenOnly);
      const blankUp = await uploadPsd(port, 'cut', blank);
      const zipUp = await uploadPsd(port, 'cut', zipped);
      const smallUp = await uploadPsd(port, 'cut', small);
      assert.equal(nestedUp.response.status, 201, JSON.stringify(nestedUp.body));
      assert.deepEqual(nestedUp.body.groups, [{ name: 'Outer', layerCount: 2, numberedLayers: 2 }]);
      assert.equal(hiddenUp.response.status, 201);
      assert.equal(blankUp.response.status, 201);
      assert.equal(zipUp.response.status, 201);
      assert.equal(smallUp.response.status, 201);

      const cutDir = join(projectsDir, 'cut');
      const otherDir = join(projectsDir, 'other');
      const cutBefore = fingerprint(cutDir);
      const otherBefore = fingerprint(otherDir);

      const cases = [
        [{ sceneId: 'scn_001', uploadId: nestedUp.body.uploadId, group: 'Missing' }, 'psd.group-unknown'],
        [{ sceneId: 'scn_001', uploadId: nestedUp.body.uploadId, group: 'Inner' }, 'psd.group-unknown'],
        [{ sceneId: 'scn_001', uploadId: blankUp.body.uploadId, group: 'Empty' }, 'psd.no-pixels'],
        [{ sceneId: 'scn_001', uploadId: smallUp.body.uploadId, group: 'Small' }, 'psd.canvas'],
        [{ sceneId: 'scn_001', uploadId: zipUp.body.uploadId, group: 'Zipped' }, 'psd.compression'],
        [{ sceneId: 'scn_001', uploadId: 'a'.repeat(64), group: 'Outer' }, 'psd.unknown'],
        [{ sceneId: 'scn_missing', uploadId: nestedUp.body.uploadId, group: 'Outer' }, 'scene.unknown'],
      ];
      for (const [payload, code] of cases) {
        const refused = await importGroup(port, 'cut', payload);
        assert.equal(refused.response.status, 400, `${code} ${JSON.stringify(refused.body)}`);
        assert.equal(refused.body.errors[0].code, code);
        assert.equal(fingerprint(cutDir), cutBefore, code);
        assert.equal(fingerprint(otherDir), otherBefore, code);
      }

      const otherUpload = await uploadPsd(port, 'other', readFileSync(FIXTURE));
      assert.equal(otherUpload.response.status, 201);
      const cutAfterOtherUpload = fingerprint(cutDir);
      const stolen = await importGroup(port, 'cut', {
        sceneId: 'scn_001',
        uploadId: otherUpload.body.uploadId,
        group: 'Opening',
      });
      assert.equal(stolen.response.status, 400);
      assert.equal(stolen.body.errors[0].code, 'psd.unknown');
      assert.equal(fingerprint(cutDir), cutAfterOtherUpload);
      const otherAfter = fingerprint(otherDir);
      const aimed = await fetch(`http://127.0.0.1:${port}/api/projects/${encodeURIComponent(`../${'other'}`)}/uploads/psd`, {
        method: 'POST',
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': '4',
        },
        body: new Uint8Array(Buffer.from('8BPS')),
      });
      const aimedBody = await aimed.json();
      assert.equal(aimed.status, 404);
      assert.equal(aimedBody.errors[0].code, 'project.not-found');
      assert.equal(fingerprint(otherDir), otherAfter);
      assert.equal(fingerprint(cutDir), cutAfterOtherUpload);

      const brought = await importGroup(port, 'cut', {
        sceneId: 'scn_001',
        uploadId: nestedUp.body.uploadId,
        group: 'Outer',
      });
      assert.equal(brought.response.status, 200, JSON.stringify(brought.body));
      assert.deepEqual(
        brought.body.project.scenes[0].layers.map((layer) => layer.name),
        ['01-ink', '02-inside'],
      );

      const added = await fetchJson(port, '/api/projects/cut/scenes/scene-add', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Ghost scene' }),
      });
      assert.equal(added.response.status, 200, JSON.stringify(added.body));
      const ghostScene = added.body.project.scenes.find((scene) => scene.name === 'Ghost scene');
      const ghosted = await importGroup(port, 'cut', {
        sceneId: ghostScene.id,
        uploadId: hiddenUp.body.uploadId,
        group: 'Ghost',
      });
      assert.equal(ghosted.response.status, 200, JSON.stringify(ghosted.body));
      const ghostLayer = ghosted.body.project.scenes
        .find((scene) => scene.id === ghostScene.id)
        .layers[0];
      assert.equal(ghostLayer.name, '01-ghost');
      assert.equal(ghostLayer.hidden, true);
      const ghostStill = decodePng(readFileSync(join(cutDir, 'scenes', ghostScene.id, 'reference.png')));
      assert.deepEqual(pixel(ghostStill.data, ghostStill.width, 8, 8, ghostStill.channels).slice(0, 3), [9, 9, 9]);
    });
  } finally {
    cleanup(projectsDir);
  }
});
