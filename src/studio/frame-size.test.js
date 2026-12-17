// The five project frame sizes (decision 0100): creation, the saved format,
// scenes, PSD import and the size a freeze exports at.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createProject, loadProject, migrateProjectDocument, ProjectSession, PROJECT_FILE,
  PROJECT_SCHEMA_VERSION, validateProjectDocument,
} from '../project/index.js';
import { FRAME_SIZES } from '../scene/frame-sizes.js';
import { importPreparedScene } from '../scene/import-prepared-scene.js';
import { loadLayerRasters } from '../scene/layer-rasters.js';
import { decodePng } from '../scene/png-decode.js';
import { createTarget, renderFrame } from '../scene/render-frame.js';
import { differingPixelShare, meanSsim } from '../scene/ssim.js';
import { buildRgbaPsd } from '../scene/testing/psd-rgba-build.js';
import { FRAME_SIZE_OPTIONS, frameSizeValue } from '../../studio/frame-size.js';
import { projectMetaRows, sceneTimingView } from '../../studio/scene-timing.js';
import { createStudioServer } from './http.js';
import { renderStudioPreviewFrame } from './preview.js';
import { clearStudioProjectCache, createStudioProject } from './projects.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ARCHIVED = join(ROOT, 'fixtures', 'archived-projects');

/** @param {string} dir */
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @param {{ width: number, height: number }} size */
const pick = ({ width, height }) => ({ width, height });

/** @param {string} dir */
function fingerprint(dir) {
  const hash = createHash('sha256');
  const walk = (/** @type {string} */ current) => {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      const rel = relative(dir, path).replaceAll('\\', '/');
      if (statSync(path).isDirectory()) {
        hash.update(`dir ${rel}\n`);
        walk(path);
      } else {
        hash.update(`file ${rel}\n`);
        hash.update(readFileSync(path));
      }
    }
  };
  walk(dir);
  return hash.digest('hex');
}

/** @param {string} projectsDir @param {(api: ReturnType<typeof client>) => Promise<void>} run */
async function withStudio(projectsDir, run) {
  clearStudioProjectCache();
  const studio = createStudioServer({ host: '127.0.0.1', port: 0, projectsDir });
  const { port } = await studio.listen({ port: 0 });
  try {
    await run(client(port));
  } finally {
    await studio.close();
    clearStudioProjectCache();
  }
}

/** @param {number} port */
function client(port) {
  const base = `http://127.0.0.1:${port}/api/projects`;
  const send = async (/** @type {string} */ path, /** @type {RequestInit} */ init) => {
    const response = await fetch(`${base}${path}`, init);
    return { status: response.status, body: await response.json() };
  };
  const post = (/** @type {string} */ path, /** @type {unknown} */ body) => send(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return {
    post,
    get: (/** @type {string} */ path) => send(path, {}),
    upload: (/** @type {string} */ folderId, /** @type {Buffer} */ bytes) => send(`/${folderId}/uploads/psd`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', 'content-length': String(bytes.length) },
      body: new Uint8Array(bytes),
    }),
  };
}

/**
 * RGBA for a rectangle, coloured by position so a moved, scaled or cropped
 * layer changes the picture.
 * @param {number} width @param {number} height @param {number} alpha @param {number} seed
 */
function patterned(width, height, alpha, seed) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dark = ((Math.floor(x / 37) + Math.floor(y / 53)) % 2) === 0;
      data.set([
        (dark ? 40 : 220) - seed,
        (x + seed * 11) % 251,
        (y + seed * 7) % 241,
        alpha,
      ], (y * width + x) * 4);
    }
  }
  return data;
}

/**
 * A one-group PSD at `size`: a full-frame layer, a half-transparent block, a
 * mark touching the bottom-right corner, and one hidden layer.
 * @param {{ width: number, height: number }} size
 */
function groupPsd({ width, height }) {
  const rect = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });
  const layers = [
    { name: '01-ground', rect: rect(0, 0, width, height), rgba: patterned(width, height, 255, 0) },
    { name: '02-veil', rect: rect(100, 140, 600, 500), rgba: patterned(600, 500, 128, 3) },
    { name: '03-corner', rect: rect(width - 48, height - 32, 48, 32), rgba: patterned(48, 32, 255, 9) },
  ];
  const hidden = { name: '04-hidden', hidden: true, rect: rect(0, 0, 300, 300), rgba: patterned(300, 300, 255, 20) };
  return {
    layers,
    bytes: buildRgbaPsd({ width, height, nodes: [{ name: 'Scene', children: [...layers, hidden] }] }),
  };
}

/**
 * Source-over onto white, bottom first: what the PSD group looks like.
 * @param {{ width: number, height: number }} size
 * @param {Array<{ left: number, top: number, width: number, height: number, rgba: Uint8Array }>} layers
 */
function composite({ width, height }, layers) {
  const out = new Uint8Array(width * height * 3).fill(255);
  for (const layer of layers) {
    for (let y = 0; y < layer.height; y += 1) {
      for (let x = 0; x < layer.width; x += 1) {
        const s = (y * layer.width + x) * 4;
        const a = layer.rgba[s + 3];
        const d = ((layer.top + y) * width + layer.left + x) * 3;
        for (let c = 0; c < 3; c += 1) out[d + c] = Math.round((layer.rgba[s + c] * a + out[d + c] * (255 - a)) / 255);
      }
    }
  }
  return out;
}

/** @param {Uint8Array | Uint8ClampedArray} rgba */
function dropAlpha(rgba) {
  const out = new Uint8Array((rgba.length / 4) * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) out.set(rgba.subarray(i, i + 3), j);
  return out;
}

/** @param {string} projectDir @param {string} sceneId */
function referenceSize(projectDir, sceneId) {
  const png = decodePng(readFileSync(join(projectDir, 'scenes', sceneId, 'reference.png')));
  return { width: png.width, height: png.height };
}

test('the page offers the same five sizes as the server, with 16:9 selected', () => {
  assert.deepEqual(FRAME_SIZE_OPTIONS, FRAME_SIZES);
  assert.deepEqual(FRAME_SIZES.map((size) => [size.label, size.width, size.height]), [
    ['Presentation (16:9)', 1920, 1080],
    ['Instagram Story (9:16)', 1080, 1920],
    ['Instagram Post (4:5)', 1080, 1350],
    ['Instagram Feed (5:4)', 1350, 1080],
    ['Square (1:1)', 1080, 1080],
  ]);
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const select = html.slice(html.indexOf('<select id="new-project-size"'), html.indexOf('</select>'));
  const options = [...select.matchAll(/<option value="([^"]+)"( selected)?>([^<]+)<\/option>/g)];
  assert.deepEqual(
    options.map((match) => [match[1], Boolean(match[2]), match[3]]),
    FRAME_SIZES.map((size, i) => [frameSizeValue(size), i === 0, `${size.label}, ${size.width}×${size.height}`]),
  );
});

test('a project is created at each size, keeps it after a reload, and shows it', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'frame-create-'));
  try {
    await withStudio(projectsDir, async (api) => {
      for (const [i, size] of FRAME_SIZES.entries()) {
        const folderId = `size_${i}`;
        const created = await api.post('', { folderId, name: folderId, size: pick(size) });
        assert.equal(created.status, 201, JSON.stringify(created.body));
        assert.deepEqual(created.body.project.size, pick(size));
        assert.deepEqual(created.body.project.scenes[0].canvas, pick(size));

        clearStudioProjectCache();
        const reopened = await api.get(`/${folderId}`);
        assert.deepEqual(reopened.body.project.size, pick(size));
        assert.equal(
          projectMetaRows(sceneTimingView(reopened.body.project)).Size,
          `${size.label}, ${size.width}×${size.height}`,
        );
        const saved = JSON.parse(readFileSync(join(projectsDir, folderId, PROJECT_FILE), 'utf8'));
        assert.deepEqual(saved.size, pick(size));
        assert.deepEqual(referenceSize(join(projectsDir, folderId), 'scn_001'), pick(size));
      }

      const plain = await api.post('', { folderId: 'plain', name: 'plain' });
      assert.deepEqual(plain.body.project.size, { width: 1920, height: 1080 });
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('any other size is refused and no project is created', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'frame-refuse-'));
  try {
    await withStudio(projectsDir, async (api) => {
      const wrong = [
        { width: 1280, height: 720 },
        { width: 3840, height: 2160 },
        { width: 1920, height: 1920 },
        { width: '1080', height: '1920' },
        { width: 1080, height: 1920, scale: 2 },
        { width: 1080 },
        [1080, 1920],
        '1080x1920',
        null,
      ];
      for (const size of wrong) {
        const refused = await api.post('', { folderId: 'odd', name: 'odd', size });
        assert.equal(refused.status, 400, JSON.stringify(size));
        assert.equal(refused.body.errors[0].path, '/size', JSON.stringify(size));
        assert.equal(existsSync(join(projectsDir, 'odd')), false, JSON.stringify(size));
      }
    });
    const direct = createStudioProject(projectsDir, 'odd', 'prj_odd', 'odd', { width: 640, height: 480 });
    assert.equal(direct.ok, false);
    assert.equal(existsSync(join(projectsDir, 'odd')), false);
    const scene = importPreparedScene(join(ROOT, 'fixtures', 'prepared-scene'));
    assert.equal(scene.ok, true);
    const project = createProject('prj_odd', 'odd', [{ scene: scene.scene }], { size: { width: 640, height: 480 } });
    assert.equal(project.ok, false);
    assert.equal(project.errors[0].path, '/size');
  } finally {
    cleanup(projectsDir);
  }
});

test('a saved project document without one of the five sizes is refused', () => {
  const raw = JSON.parse(readFileSync(join(ARCHIVED, 'v8', PROJECT_FILE), 'utf8'));
  const migrated = migrateProjectDocument(raw);
  assert.equal(migrated.ok, true);
  assert.deepEqual(validateProjectDocument(migrated.document), []);
  for (const size of [undefined, null, { width: 1920, height: 1081 }]) {
    const errors = validateProjectDocument({ ...migrated.document, size });
    assert.deepEqual(errors.map((error) => error.path), ['/size']);
  }
});

test('a project saved before frame sizes opens as 1920×1080 with the same preview frames', () => {
  const raw = JSON.parse(readFileSync(join(ARCHIVED, 'v8', PROJECT_FILE), 'utf8'));
  assert.equal(raw.schemaVersion, 8);
  assert.equal('size' in raw, false);
  const migrated = migrateProjectDocument(raw);
  assert.equal(migrated.ok, true, JSON.stringify(migrated.errors));
  assert.equal(migrated.migratedFrom, 8);
  assert.equal(migrated.document.schemaVersion, PROJECT_SCHEMA_VERSION);
  assert.deepEqual(migrated.document.size, { width: 1920, height: 1080 });
  assert.deepEqual(migrated.document.scenes, raw.scenes.map((scene) => ({ ...scene, transitionIn: 'wipe' })));

  const dir = mkdtempSync(join(tmpdir(), 'frame-v8-'));
  try {
    cpSync(join(ARCHIVED, 'v8'), dir, { recursive: true });
    const opened = loadProject(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    assert.deepEqual(opened.project.size, { width: 1920, height: 1080 });
    // These hashes were taken from this fixture by the code before frame sizes.
    const before = [
      [0, 'ababc8ddc508b963e4b77149071e2f41b6f68cf65bdb3cb3a3b415d755340c39'],
      [124, '4e27a6fbbd9e1a607908250dfd49afbaf0488c5ad099eaa0671e1ad9241c4993'],
      [248, 'fcf8dbee86e1252214be0137ae7b9165b6b0ace6b4237c56e0173ca60e0acaf1'],
    ];
    for (const [frame, sha256] of before) {
      const rendered = renderStudioPreviewFrame(opened.project, frame);
      assert.equal(rendered.ok, true, JSON.stringify(rendered.errors));
      assert.equal(rendered.sha256, sha256, `frame ${frame}`);
    }
  } finally {
    cleanup(dir);
  }

  for (const version of readdirSync(ARCHIVED)) {
    const opened = loadProject(join(ARCHIVED, version));
    assert.equal(opened.ok, true, `${version}: ${JSON.stringify(opened.errors)}`);
    assert.deepEqual(opened.project.size, { width: 1920, height: 1080 }, version);
  }
});

test('at each size a PSD of that size imports and its layers recomposite to the group', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'frame-psd-'));
  try {
    await withStudio(projectsDir, async (api) => {
      for (const [i, size] of FRAME_SIZES.entries()) {
        const folderId = `psd_${i}`;
        const name = `${size.width}×${size.height}`;
        await api.post('', { folderId, name: folderId, size: pick(size) });
        const psd = groupPsd(size);
        const uploaded = await api.upload(folderId, psd.bytes);
        assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
        const imported = await api.post(`/${folderId}/scenes/scene-import-psd`, {
          sceneId: 'scn_001', uploadId: uploaded.body.uploadId, group: 'Scene',
        });
        assert.equal(imported.status, 200, `${name} ${JSON.stringify(imported.body)}`);
        assert.deepEqual(imported.body.project.scenes[0].canvas, pick(size));

        const expected = composite(size, psd.layers.map((layer) => ({
          left: layer.rect.left,
          top: layer.rect.top,
          width: layer.rect.right - layer.rect.left,
          height: layer.rect.bottom - layer.rect.top,
          rgba: layer.rgba,
        })));
        const session = new ProjectSession();
        const opened = session.open(join(projectsDir, folderId));
        assert.equal(opened.ok, true, JSON.stringify(opened.errors));
        const { scene, timeline } = opened.project.scenes[0];
        const rasters = loadLayerRasters(scene);
        const saved = composite(size, [...rasters.values()]
          .filter((raster) => scene.layers.find((layer) => layer.id === raster.id)?.hidden !== true)
          .sort((a, b) => a.stackIndex - b.stackIndex)
          .map((raster) => ({
            left: raster.bounds.x,
            top: raster.bounds.y,
            width: raster.width,
            height: raster.height,
            rgba: raster.data,
          })));
        assert.ok(meanSsim(saved, expected, size.width, size.height) >= 0.99, `${name} saved layers`);
        assert.equal(differingPixelShare(saved, expected), 0, `${name} saved layers`);

        const target = createTarget(size.width, size.height);
        renderFrame(target, timeline, 0, rasters);
        const painted = meanSsim(dropAlpha(target.data), expected, size.width, size.height);
        assert.ok(painted >= 0.99, `${name} rendered frame: ${painted}`);
      }
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('a PSD of another size is refused with both sizes and the project is unchanged', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'frame-psd-other-'));
  try {
    await withStudio(projectsDir, async (api) => {
      for (const [i, size] of FRAME_SIZES.entries()) {
        const folderId = `other_${i}`;
        await api.post('', { folderId, name: folderId, size: pick(size) });
        // The next size in the list, and one a single row short.
        for (const wrong of [FRAME_SIZES[(i + 1) % FRAME_SIZES.length], { width: size.width, height: size.height - 1 }]) {
          const psd = buildRgbaPsd({
            width: wrong.width,
            height: wrong.height,
            nodes: [{
              name: 'Scene',
              children: [{ name: '01-dot', rect: { left: 0, top: 0, right: 4, bottom: 4 }, rgba: patterned(4, 4, 255, 0) }],
            }],
          });
          const uploaded = await api.upload(folderId, psd);
          const before = fingerprint(join(projectsDir, folderId));
          const refused = await api.post(`/${folderId}/scenes/scene-import-psd`, {
            sceneId: 'scn_001', uploadId: uploaded.body.uploadId, group: 'Scene',
          });
          assert.equal(refused.status, 400);
          assert.equal(refused.body.errors[0].code, 'psd.canvas');
          assert.equal(
            refused.body.errors[0].message,
            `The PSD canvas is ${wrong.width}×${wrong.height}. The project canvas is ${size.width}×${size.height}.`,
          );
          assert.equal(fingerprint(join(projectsDir, folderId)), before);
        }
      }
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('added and duplicated scenes have the project size', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'frame-scenes-'));
  try {
    await withStudio(projectsDir, async (api) => {
      for (const [i, size] of FRAME_SIZES.entries()) {
        const folderId = `scenes_${i}`;
        await api.post('', { folderId, name: folderId, size: pick(size) });
        const psd = groupPsd(size);
        const uploaded = await api.upload(folderId, psd.bytes);
        await api.post(`/${folderId}/scenes/scene-import-psd`, {
          sceneId: 'scn_001', uploadId: uploaded.body.uploadId, group: 'Scene',
        });
        const added = await api.post(`/${folderId}/scenes/scene-add`, { name: 'Blank' });
        assert.equal(added.status, 200, JSON.stringify(added.body));
        const copied = await api.post(`/${folderId}/scenes/scene-duplicate`, { sceneId: 'scn_001' });
        assert.equal(copied.status, 200, JSON.stringify(copied.body));
        const { scenes } = copied.body.project;
        assert.equal(scenes.length, 3);
        for (const scene of scenes) {
          assert.deepEqual(scene.canvas, pick(size), scene.name);
          assert.deepEqual(referenceSize(join(projectsDir, folderId), scene.id), pick(size), scene.name);
        }
        assert.deepEqual(copied.body.project.size, pick(size));
      }
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('a freeze takes the export size from the project and refuses any other', () => {
  const imported = importPreparedScene(join(ROOT, 'fixtures', 'prepared-scene'));
  assert.equal(imported.ok, true);
  const { scene } = imported;
  const approval = {
    status: /** @type {const} */ ('approved'),
    sceneId: scene.id,
    sourceSha256: 'a'.repeat(64),
    paths: scene.paths.map((path) => ({ ...path, points: path.points.map((pt) => [pt[0], pt[1]]) })),
    drawOrder: [...scene.drawOrder],
    reviewedRegions: [],
    revision: 1,
  };
  for (const size of FRAME_SIZES) {
    const dir = mkdtempSync(join(tmpdir(), 'frame-export-'));
    try {
      const session = new ProjectSession();
      assert.equal(session.create('prj_tall', 'Tall', [{ scene, approval }], { size: pick(size) }).ok, true);
      assert.equal(session.save(dir).ok, true);
      writeFileSync(join(dir, 'marker.txt'), 'kept');

      const other = FRAME_SIZES.find((candidate) => candidate !== size);
      const before = fingerprint(dir);
      const refused = session.freeze('cut1', { export: pick(other) });
      assert.equal(refused.ok, false);
      assert.equal(refused.errors[0].code, 'export.invalid', JSON.stringify(refused.errors));
      assert.match(refused.errors[0].message, new RegExp(`${size.width}×${size.height}.*30 fps`));
      assert.equal(fingerprint(dir), before);

      const frozen = session.freeze('cut1');
      assert.equal(frozen.ok, true, JSON.stringify(frozen.ok ? '' : frozen.errors));
      if (!frozen.ok) continue;
      assert.equal(frozen.snapshot.document.export.width, size.width);
      assert.equal(frozen.snapshot.document.export.height, size.height);
      assert.equal(frozen.snapshot.document.export.fps, 30);
    } finally {
      cleanup(dir);
    }
  }
});
