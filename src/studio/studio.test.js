import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  createServer,
} from 'node:http';
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildPcmWav, importPreparedScene, ProposalSession, TICKS_PER_FRAME,
} from '../scene/index.js';
import { APPROVED_PLAN_FILE } from '../scene/proposal-session.js';
import { encodePng } from '../scene/testing/png-encode.js';
import {
  loadProject, ProjectPreview, ProjectSession, remasterScene, summarizeProject, videoDurationTicks,
} from '../project/index.js';
import { SUPPORTED_SCHEMA_VERSION } from '../scene/handoff-schema.js';
import { ticksToFrame } from '../scene/timeline.js';
import { createStudioServer } from './http.js';
import {
  encodeStudioPreviewFrame, fitStudioPreviewBitmap, renderStudioPreviewFrame, STUDIO_PREVIEW_BUDGET_MS,
} from './preview.js';
import { clearStudioProjectCache } from './projects.js';
import {
  projectMetaRows, saveSceneTiming, sceneTimingView, scrubMaxFrame,
} from '../../studio/scene-timing.js';
import { saveObjectTiming } from '../../studio/object-timing.js';
import { clearStudioProposalCache } from './proposals.js';
import { DEFAULT_PORT, resolveStudioConfig } from './config.js';
import { composeExportFrame, fitToExportSize, rawFrameSha256 } from '../project/export-compose.js';
import { exportStudioProject } from './export.js';
import { createHandStore } from './hand.js';
import { PreviewPreparationCache } from './preview-preparation.js';
import { loadPenAsset } from '../scene/pen.js';
import { writeSyntheticHand } from '../scene/testing/hand-fixture.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** @param {any} project @param {string} sceneId @param {string} layerId */
function expectedDrawingLimits(project, sceneId, layerId) {
  const targets = project.timelineDrag.filter((target) => target.sceneId === sceneId && target.layerId === layerId);
  const start = targets.find((target) => target.kind === 'layer-start');
  const duration = targets.find((target) => target.kind === 'layer-duration');
  return { earliestStartTicks: start?.min ?? null, latestStartTicks: start?.max ?? null,
    minimumDrawDurationTicks: duration?.min ?? null, maximumDrawDurationTicks: duration?.max ?? null };
}
const LOGO = join(ROOT, 'studio', 'logo.svg');
const CSS = join(ROOT, 'studio', 'studio.css');
const SUPPLIED_LOGO = join(
  dirname(ROOT),
  'Assets',
  'animation-studio-logo',
  'animation-studio-logo',
  'logo.svg',
);

const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @param {import('../scene/import-prepared-scene.js').Scene} scene */
function approve(scene) {
  return /** @type {const} */ ({
    status: 'approved',
    sceneId: scene.id,
    sourceSha256: createHash('sha256').update('fixture-source').digest('hex'),
    paths: scene.paths.map((p) => ({
      ...p,
      points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
    })),
    drawOrder: [...scene.drawOrder],
    reviewedRegions: [{ id: 'reg_overlap', note: 'Checked the card junction.' }],
    revision: 1,
  });
}

/**
 * @param {string} parent
 * @param {string} sceneId
 */
function writeShortScene(parent, sceneId) {
  const dir = join(parent, sceneId);
  mkdirSync(join(dir, 'layers'), { recursive: true });
  const w = 320;
  const h = 180;
  const ink = new Uint8Array(w * h * 4);
  writeFileSync(join(dir, 'reference.png'), encodePng(ink, w, h));
  writeFileSync(join(dir, 'layers', 'mark.png'), encodePng(ink, w, h));
  const handoff = {
    schemaVersion: 1,
    sceneId,
    name: 'Short mark',
    canvas: { width: w, height: h },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: [{ id: 'lyr_mark', name: 'Mark', file: 'layers/mark.png' }],
    paths: [{
      id: 'pth_mark',
      layerId: 'lyr_mark',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: [[40, 90], [90, 90]],
    }],
    drawOrder: ['pth_mark'],
  };
  writeFileSync(join(dir, 'handoff.json'), JSON.stringify(handoff, null, 2));
  const imported = importPreparedScene(dir);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return imported.scene;
}

/**
 * @param {string} projectsDir
 * @param {string} folderId
 * @param {number} [narrationFrames]
 * @param {boolean} [withNarration]
 */
function savePilotProject(projectsDir, folderId, narrationFrames = 40, withNarration = true) {
  const root = mkdtempSync(join(tmpdir(), 'studio-src-'));
  try {
    const sceneA = remasterScene(writeShortScene(root, 'src_a'), 'scn_a', 'A');
    const sceneB = remasterScene(writeShortScene(root, 'src_b'), 'scn_b', 'B');
    const projectDir = join(projectsDir, folderId);
    mkdirSync(projectDir, { recursive: true });
    const session = new ProjectSession();
    assert.equal(session.create('prj_studio', 'Studio fixture', [
      { scene: sceneA, approval: approve(sceneA) },
      { scene: sceneB, approval: approve(sceneB) },
    ]).ok, true);
    if (withNarration) {
      const wavPath = join(root, 'vo.wav');
      writeFileSync(
        wavPath,
        buildPcmWav({ durationTicks: narrationFrames * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }),
      );
      assert.equal(session.importNarration(wavPath).ok, true);
    }
    assert.equal(session.setSceneCue('scn_a', 0).ok, true);
    assert.equal(session.setSceneHold('scn_a', TICKS_PER_FRAME).ok, true);
    assert.equal(session.setSceneCue('scn_b', 15 * TICKS_PER_FRAME).ok, true);
    assert.equal(session.setObjectCue('scn_b', 'lyr_mark', 0).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    return projectDir;
  } finally {
    cleanup(root);
  }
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
 * @param {{
 *   projectsDir: string,
 *   proposalsDir?: string,
 *   handDir?: string,
 *   exportOptions?: import('../project/export-mp4.js').ExportOptions,
 * }} options
 */
async function withStudio(options, run) {
  const studio = createStudioServer({
    host: '127.0.0.1',
    port: 0,
    projectsDir: options.projectsDir,
    proposalsDir: options.proposalsDir,
    handDir: options.handDir ?? join(options.projectsDir, '..', 'no-studio-hand-folder'),
    exportOptions: options.exportOptions,
  });
  const { port } = await studio.listen({ port: 0 });
  try {
    await run(port, studio);
  } finally {
    await studio.close();
  }
}

test('GET /api/status reports app name, version and projects folder', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-status-'));
  const proposalsDir = mkdtempSync(join(tmpdir(), 'studio-proposals-status-'));
  try {
    await withStudio({ projectsDir, proposalsDir }, async (port, studio) => {
      const { response, body } = await fetchJson(port, '/api/status');
      assert.equal(response.status, 200);
      assert.equal(body.app, 'animation-studio');
      assert.equal(typeof body.version, 'string');
      assert.match(body.version, /^\d+\.\d+\.\d+$/);
      assert.equal(body.projectsDir, projectsDir);
      assert.equal(body.proposalsDir, proposalsDir);
      assert.equal(studio.config.host, '127.0.0.1');
      assert.equal(DEFAULT_PORT, 3847);
    });
  } finally {
    cleanup(projectsDir);
    cleanup(proposalsDir);
  }
});

test('project list and open match summarizeProject name, scene count and duration', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-list-'));
  try {
    savePilotProject(projectsDir, 'demo_cut');
    await withStudio({ projectsDir }, async (port) => {
      const listed = await fetchJson(port, '/api/projects');
      assert.equal(listed.response.status, 200);
      assert.equal(listed.body.exists, true);
      assert.equal(listed.body.projects.length, 1);
      assert.equal(listed.body.projects[0].folderId, 'demo_cut');
      assert.equal(listed.body.projects[0].name, 'Studio fixture');

      const opened = await fetchJson(port, '/api/projects/demo_cut');
      assert.equal(opened.response.status, 200);
      const session = new ProjectSession();
      assert.equal(session.open(join(projectsDir, 'demo_cut')).ok, true);
      const summary = summarizeProject(/** @type {any} */ (session.project));
      assert.equal(opened.body.project.name, summary.name);
      assert.equal(opened.body.project.sceneCount, summary.scenes.length);
      assert.equal(opened.body.project.durationTicks, videoDurationTicks(/** @type {any} */ (session.project)));
      assert.equal(
        opened.body.project.durationFrames,
        ticksToFrame(videoDurationTicks(/** @type {any} */ (session.project))),
      );
      assert.equal(opened.body.project.narration.status, 'present');
      assert.equal(listed.body.projects[0].error, null);
      assert.equal(listed.body.projects[0].sceneCount, opened.body.project.sceneCount);
      assert.equal(listed.body.projects[0].narration.status, opened.body.project.narration.status);
      assert.equal(listed.body.projects[0].sceneCount, summary.scenes.length);
      for (const scene of opened.body.project.scenes) {
        assert.ok(Array.isArray(scene.layers));
        assert.deepEqual(
          scene.layers.map((layer) => [layer.id, layer.name, layer.stackIndex, layer.hidden, layer.locked]),
          [['lyr_mark', 'Mark', 0, false, false]],
        );
      }
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('studio project summary lists every layer by id and name, including one with no object cue', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-layers-'));
  clearStudioProjectCache();
  const root = mkdtempSync(join(tmpdir(), 'studio-layers-src-'));
  try {
    const dir = join(root, 'src_layers');
    mkdirSync(join(dir, 'layers'), { recursive: true });
    const w = 320;
    const h = 180;
    const ink = new Uint8Array(w * h * 4);
    writeFileSync(join(dir, 'reference.png'), encodePng(ink, w, h));
    writeFileSync(join(dir, 'layers', 'mark.png'), encodePng(ink, w, h));
    writeFileSync(join(dir, 'layers', 'spare.png'), encodePng(ink, w, h));
    writeFileSync(join(dir, 'handoff.json'), JSON.stringify({
      schemaVersion: 1,
      sceneId: 'src_layers',
      name: 'Layer stack',
      canvas: { width: w, height: h },
      colorRoles: { 'ink.primary': '#1F2933' },
      reference: { file: 'reference.png' },
      layers: [
        { id: 'lyr_mark', name: 'Mark', file: 'layers/mark.png' },
        { id: 'lyr_spare', name: 'Spare plate', file: 'layers/spare.png' },
      ],
      paths: [{
        id: 'pth_mark',
        layerId: 'lyr_mark',
        type: 'polyline',
        pass: 'ink',
        colorRole: 'ink.primary',
        points: [[40, 90], [90, 90]],
      }],
      drawOrder: ['pth_mark'],
    }, null, 2));
    const imported = importPreparedScene(dir);
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    const scene = remasterScene(imported.scene, 'scn_layers', 'Layers');
    const projectDir = join(projectsDir, 'layers_cut');
    mkdirSync(projectDir, { recursive: true });
    const session = new ProjectSession();
    assert.equal(session.create('prj_layers', 'Layer summary', [
      { scene, approval: approve(scene) },
    ]).ok, true);
    assert.equal(session.save(projectDir).ok, true);

    await withStudio({ projectsDir }, async (port) => {
      const opened = await fetchJson(port, '/api/projects/layers_cut');
      assert.equal(opened.response.status, 200, JSON.stringify(opened.body));
      const row = opened.body.project.scenes.find((item) => item.id === 'scn_layers');
      assert.ok(row);
      assert.deepEqual(
        row.layers.map((layer) => [layer.id, layer.name, layer.stackIndex, layer.hidden, layer.locked]),
        [
          ['lyr_mark', 'Mark', 0, false, false],
          ['lyr_spare', 'Spare plate', 1, false, false],
        ],
      );
      assert.deepEqual(
        row.objectCues.map((cue) => cue.layerId),
        ['lyr_mark'],
      );
      assert.equal(row.objectCues.some((cue) => cue.layerId === 'lyr_spare'), false);
    });
  } finally {
    clearStudioProjectCache();
    cleanup(root);
    cleanup(projectsDir);
  }
});

test('project list rows keep scene count and narration status, and a broken folder stays an error', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-list-rows-'));
  clearStudioProjectCache();
  try {
    savePilotProject(projectsDir, 'ready_cut');
    savePilotProject(projectsDir, 'quiet_cut', 40, false);
    mkdirSync(join(projectsDir, 'broken_cut'));
    await withStudio({ projectsDir }, async (port) => {
      const listed = await fetchJson(port, '/api/projects');
      assert.equal(listed.response.status, 200);
      assert.deepEqual(listed.body.projects.map((row) => row.folderId).sort(),
        ['broken_cut', 'quiet_cut', 'ready_cut']);
      const broken = listed.body.projects.find((row) => row.folderId === 'broken_cut');
      assert.equal(broken.name, null);
      assert.equal(Object.hasOwn(broken, 'sceneCount'), false);
      assert.equal(Object.hasOwn(broken, 'narration'), false);
      assert.equal(broken.error.code, 'project.missing');
      assert.match(broken.error.message, /project\.json/);
      const quiet = listed.body.projects.find((row) => row.folderId === 'quiet_cut');
      const ready = listed.body.projects.find((row) => row.folderId === 'ready_cut');
      assert.equal(quiet.error, null);
      assert.equal(ready.error, null);
      assert.equal(quiet.name, 'Studio fixture');
      assert.equal(ready.name, quiet.name);
      assert.notEqual(quiet.folderId, ready.folderId);

      const quietOpen = await fetchJson(port, '/api/projects/quiet_cut');
      const readyOpen = await fetchJson(port, '/api/projects/ready_cut');
      assert.equal(quietOpen.response.status, 200);
      assert.equal(readyOpen.response.status, 200);
      assert.equal(quiet.sceneCount, quietOpen.body.project.sceneCount);
      assert.equal(quiet.narration.status, quietOpen.body.project.narration.status);
      assert.equal(quiet.narration.status, 'missing');
      assert.equal(ready.sceneCount, readyOpen.body.project.sceneCount);
      assert.equal(ready.narration.status, readyOpen.body.project.narration.status);
      assert.equal(ready.narration.status, 'present');
      assert.equal(ready.sceneCount, 2);
      assert.equal(quiet.sceneCount, 2);
    });
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
  }
});

test('scene inspection matches ProjectPreview and the project clock matches the frozen wipe', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-preview-'));
  clearStudioProjectCache();
  try {
    savePilotProject(projectsDir, 'preview_cut');
    const session = new ProjectSession();
    assert.equal(session.open(join(projectsDir, 'preview_cut')).ok, true);
    const project = /** @type {any} */ (session.project);
    const frozen = session.freeze('preview_parity', { penManifest: null });
    assert.equal(frozen.ok, true, JSON.stringify(frozen.ok ? null : frozen.errors));
    if (!frozen.ok) return;
    const sampleFrames = [0, 5, 15, 20];
    for (const frame of sampleFrames) {
      const studioFrame = renderStudioPreviewFrame(project, frame);
      assert.equal(studioFrame.ok, true, JSON.stringify(studioFrame));
      const preview = new ProjectPreview(project, studioFrame.sceneId);
      preview.seek(studioFrame.localFrame);
      const bitmap = preview.render();
      assert.ok(bitmap);
      const fitted = fitStudioPreviewBitmap(bitmap);
      const expected = createHash('sha256').update(fitted.data).digest('hex');
      const inspected = renderStudioPreviewFrame(project, frame, { sceneId: studioFrame.sceneId });
      assert.equal(inspected.ok, true);
      assert.equal(inspected.sha256, expected, `scene inspection at frame ${frame}`);
      const exported = composeExportFrame(frozen.snapshot, frame);
      const fittedExport = fitStudioPreviewBitmap(exported.source);
      const exportHash = rawFrameSha256(fittedExport);
      const penlessClock = renderStudioPreviewFrame(project, frame, { omitPen: true });
      assert.equal(penlessClock.ok, true);
      assert.equal(penlessClock.sha256, exportHash, `project clock at frame ${frame}`);
      if (frame === 15) assert.equal(studioFrame.sceneId, 'scn_b');
    }

    await withStudio({ projectsDir }, async (port) => {
      const opened = await fetchJson(port, '/api/projects/preview_cut');
      assert.equal(opened.response.status, 200);
      const preparation = await fetchJson(port, '/api/projects/preview_cut/preview-status');
      assert.equal(preparation.response.status, 200);
      assert.ok(preparation.body.total > 0, 'the transport can read its preparation progress');
      let ready = preparation.body.ready;
      for (let attempt = 0; attempt < 200 && ready < preparation.body.total; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        ready = (await fetchJson(port, '/api/projects/preview_cut/preview-status')).body.ready;
      }
      assert.equal(ready, preparation.body.total, 'the worker prepares every frame in this short fixture');
      const preparedResponse = await fetch(
        `http://127.0.0.1:${port}/api/projects/preview_cut/preview?frame=5&format=png&priority=playback`,
      );
      assert.equal(preparedResponse.status, 200, 'playback serves the prepared picture');
      const preparedPng = Buffer.from(await preparedResponse.arrayBuffer());
      const directPng = encodeStudioPreviewFrame(project, 5, 'png');
      assert.ok(directPng.ok);
      assert.equal(createHash('sha256').update(preparedPng).digest('hex'), createHash('sha256').update(directPng.body).digest('hex'));
      const response = await fetch(
        `http://127.0.0.1:${port}/api/projects/preview_cut/preview?frame=5&format=rgba`,
      );
      assert.equal(response.status, 200);
      const sha = response.headers.get('x-frame-sha256');
      const studioFrame = renderStudioPreviewFrame(project, 5);
      assert.equal(studioFrame.ok, true);
      assert.equal(sha, studioFrame.sha256);
      const bytes = new Uint8Array(await response.arrayBuffer());
      assert.equal(createHash('sha256').update(bytes).digest('hex'), studioFrame.sha256);
      const closed = await fetchJson(port, '/api/projects/preview_cut/preview/close', { method: 'POST' });
      assert.equal(closed.response.status, 200, 'closing a project stops its active preparation job');
    });
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
  }
});

test('prepared pictures match direct preview, invalidate only changed scenes, stay bounded, and clean up', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-preview-preparation-'));
  clearStudioProjectCache();
  const rendered = { first: 0, second: 0 };
  const cache = new PreviewPreparationCache({ render: (project, frame) => {
    rendered[frame < 15 ? 'first' : 'second']++;
    return encodeStudioPreviewFrame(project, frame, 'png');
  } });
  const limited = new PreviewPreparationCache({ limitBytes: 128, render: (_project, frame) => ({
    ok: true, contentType: 'image/png', body: Buffer.alloc(64, frame % 255),
    frame: /** @type {any} */ ({}),
  }) });
  try {
    savePilotProject(projectsDir, 'prepared_cut', 24);
    const session = new ProjectSession();
    assert.equal(session.open(join(projectsDir, 'prepared_cut')).ok, true);
    const project = /** @type {any} */ (session.project);
    const total = ticksToFrame(videoDurationTicks(project));

    cache.prepare('prepared_cut', project, 0);
    cache.pause();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(cache.status('prepared_cut', project).ready, 0, 'scrub priority pauses queued work');
    cache.prepare('prepared_cut', project, 0);
    for (let attempt = 0; attempt < 500 && cache.status('prepared_cut', project).ready < total; attempt++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(cache.status('prepared_cut', project).ready, total, 'background work prepares every fixture frame');

    const prepared = cache.read('prepared_cut', project, 5);
    const direct = encodeStudioPreviewFrame(project, 5, 'png');
    assert.ok(prepared && direct.ok);
    assert.equal(createHash('sha256').update(prepared).digest('hex'), createHash('sha256').update(direct.body).digest('hex'));

    const revisedSession = new ProjectSession();
    assert.equal(revisedSession.open(join(projectsDir, 'prepared_cut')).ok, true);
    assert.equal(revisedSession.setObjectCue('scn_b', 'lyr_mark', TICKS_PER_FRAME).ok, true);
    const revised = /** @type {any} */ (revisedSession.project);
    const firstSceneRenders = rendered.first;
    cache.prepare('prepared_cut', revised, 15);
    assert.ok(cache.read('prepared_cut', revised, 0), 'the unchanged scene keeps its prepared frames');
    assert.equal(cache.read('prepared_cut', revised, 20), null, 'a changed layer start cannot serve its old picture');
    for (let attempt = 0; attempt < 500 && cache.status('prepared_cut', revised).ready < total; attempt++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(rendered.first, firstSceneRenders, 'the unchanged scene is not drawn again');
    assert.ok(rendered.second > 0, 'the edited scene is prepared again');

    limited.prepare('limited_cut', project, 0);
    for (let attempt = 0; attempt < 500 && limited.status('limited_cut', project).ready < 2; attempt++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    const fileBytes = readdirSync(limited.directory).reduce((sum, name) => sum + statSync(join(limited.directory, name)).size, 0);
    assert.ok(fileBytes <= 128, `temporary pictures use ${fileBytes} bytes under a 128-byte limit`);
    assert.ok(readdirSync(limited.directory).length <= 2, 'eviction keeps the cache within its byte cap');
  } finally {
    const cacheDirectory = cache.directory;
    const limitedDirectory = limited.directory;
    cache.close();
    limited.close();
    assert.equal(existsSync(cacheDirectory), false, 'closing the studio cache removes its temporary folder');
    assert.equal(existsSync(limitedDirectory), false);
    clearStudioProjectCache();
    cleanup(projectsDir);
  }
});

test('a 1080p preview frame returns within the documented studio budget', () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-1080-'));
  const src = mkdtempSync(join(tmpdir(), 'studio-1080-src-'));
  clearStudioProjectCache();
  try {
    const sceneDir = join(src, 'hd');
    mkdirSync(join(sceneDir, 'layers'), { recursive: true });
    const w = 1920;
    const h = 1080;
    const ink = new Uint8Array(w * h * 4);
    for (let x = 100; x < 400; x += 1) {
      for (let t = -1; t <= 1; t += 1) {
        const y = 200 + t;
        const o = (y * w + x) * 4;
        ink[o] = 0x1f;
        ink[o + 1] = 0x29;
        ink[o + 2] = 0x33;
        ink[o + 3] = 255;
      }
    }
    writeFileSync(join(sceneDir, 'reference.png'), encodePng(ink, w, h));
    writeFileSync(join(sceneDir, 'layers', 'mark.png'), encodePng(ink, w, h));
    writeFileSync(join(sceneDir, 'handoff.json'), `${JSON.stringify({
      schemaVersion: 1,
      sceneId: 'fixture-hd',
      name: '1080p preview fixture',
      canvas: { width: w, height: h },
      colorRoles: { 'ink.primary': '#1F2933' },
      reference: { file: 'reference.png' },
      layers: [{ id: 'lyr_mark', name: 'Mark', file: 'layers/mark.png' }],
      paths: [{
        id: 'pth_mark',
        layerId: 'lyr_mark',
        type: 'polyline',
        pass: 'ink',
        colorRole: 'ink.primary',
        points: [[100, 200], [400, 200]],
      }],
      drawOrder: ['pth_mark'],
    }, null, 2)}\n`);
    const imported = importPreparedScene(sceneDir);
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    const scene = remasterScene(imported.scene, 'scn_hd', 'HD');
    const projectDir = join(projectsDir, 'hd_cut');
    mkdirSync(projectDir, { recursive: true });
    const session = new ProjectSession();
    assert.equal(session.create('prj_hd', 'HD preview', [{ scene, approval: approve(scene) }]).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    assert.equal(session.open(projectDir).ok, true);
    const project = /** @type {any} */ (session.project);
    const frame = renderStudioPreviewFrame(project, project.scenes[0].timeline.durationFrames - 1);
    assert.equal(frame.ok, true, JSON.stringify(frame));
    assert.ok(frame.width <= 960 && frame.height <= 540, 'preview is scaled for the studio');
    assert.ok(
      frame.elapsedMs < STUDIO_PREVIEW_BUDGET_MS,
      `1080p preview took ${frame.elapsedMs}ms (budget ${STUDIO_PREVIEW_BUDGET_MS}ms)`,
    );
  } finally {
    clearStudioProjectCache();
    cleanup(src);
    cleanup(projectsDir);
  }
});

test('export from the page freezes, encodes, shows real path, and leaves project.json unchanged', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-export-'));
  try {
    const projectDir = savePilotProject(projectsDir, 'export_cut', 40);
    const before = createHash('sha256').update(readFileSync(join(projectDir, 'project.json'))).digest('hex');
    await withStudio({ projectsDir }, async (port) => {
      const { response, body } = await fetchJson(port, '/api/projects/export_cut/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshotId: 'studio_test_cut' }),
      });
      assert.equal(response.status, 200, JSON.stringify(body));
      assert.equal(body.ok, true);
      assert.equal(body.snapshotId, 'studio_test_cut');
      assert.equal(existsSync(body.artifact.path), true);
      assert.equal(body.artifact.frameCount > 0, true);
      assert.equal(typeof body.artifact.durationSec, 'number');
      assert.equal(typeof body.artifact.fileSize, 'number');
      assert.match(body.artifact.path, /export\.mp4$/);
      assert.equal(
        createHash('sha256').update(readFileSync(join(projectDir, 'project.json'))).digest('hex'),
        before,
      );
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('streamed export emits advancing progress then a done event with the artifact', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-stream-'));
  try {
    const projectDir = savePilotProject(projectsDir, 'stream_cut', 40);
    const before = createHash('sha256').update(readFileSync(join(projectDir, 'project.json'))).digest('hex');
    await withStudio({ projectsDir }, async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/api/projects/stream_cut/export`, {
        method: 'POST',
        headers: {
          Accept: 'application/x-ndjson',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ snapshotId: 'studio_stream_cut', stream: true }),
      });
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type') ?? '', /ndjson/);
      const text = await response.text();
      const events = text.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
      const progress = events.filter((event) => event.type === 'progress');
      const done = events.filter((event) => event.type === 'done');
      assert.ok(progress.length >= 2, JSON.stringify(events));
      assert.ok(progress.some((event) => event.percent > 0));
      assert.equal(done.length, 1);
      assert.equal(done[0].ok, true);
      assert.equal(done[0].snapshotId, 'studio_stream_cut');
      assert.equal(existsSync(done[0].artifact.path), true);
      assert.equal(typeof done[0].artifact.folderUrl, 'string');
      assert.equal(
        createHash('sha256').update(readFileSync(join(projectDir, 'project.json'))).digest('hex'),
        before,
      );
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('aborting a streamed export returns cancelled and does not publish success', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-cancel-'));
  try {
    const projectDir = savePilotProject(projectsDir, 'cancel_cut', 80);
    const before = createHash('sha256').update(readFileSync(join(projectDir, 'project.json'))).digest('hex');
    let framesPulled = 0;
    await withStudio({
      projectsDir,
      exportOptions: {
        ffmpegPath: process.execPath,
        ffprobePath: process.execPath,
        runEncoder: async ({ frames, signal }) => {
          for (const _frame of frames) {
            framesPulled += 1;
            await new Promise((resolve) => setTimeout(resolve, 30));
            if (signal?.aborted) {
              return {
                ok: false,
                errors: [{
                  code: 'export.cancelled',
                  path: '/export',
                  message: 'Export was cancelled.',
                }],
              };
            }
          }
          return {
            ok: false,
            errors: [{
              code: 'encoder.failed',
              path: '/export',
              message: 'Encoder should have been aborted.',
            }],
          };
        },
      },
    }, async (port) => {
      const ac = new AbortController();
      // Headers arrive immediately; cancel after encode progress is visible.
      const response = await fetch(`http://127.0.0.1:${port}/api/projects/cancel_cut/export`, {
        method: 'POST',
        headers: {
          Accept: 'application/x-ndjson',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ snapshotId: 'studio_cancel_cut', stream: true }),
        signal: ac.signal,
      });
      assert.equal(response.status, 200);
      assert.ok(response.body);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let sawEncodeProgress = false;
      while (!sawEncodeProgress) {
        const { done, value } = await reader.read();
        assert.equal(done, false, 'stream ended before encode progress');
        buffer += decoder.decode(value, { stream: true });
        for (const line of buffer.split('\n')) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line);
            if (event.type === 'progress' && event.phase === 'encode') {
              sawEncodeProgress = true;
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
      const published = join(projectDir, 'renders', 'studio_cancel_cut', 'export.mp4');
      assert.equal(existsSync(published), false);
      assert.ok(framesPulled > 0 && framesPulled < 80, `pulled ${framesPulled} frames`);
      assert.equal(
        createHash('sha256').update(readFileSync(join(projectDir, 'project.json'))).digest('hex'),
        before,
      );
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('missing FFmpeg returns encoder.missing and leaves the project unchanged', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-nofmpg-'));
  try {
    const projectDir = savePilotProject(projectsDir, 'nofmpg_cut', 20);
    const before = createHash('sha256').update(readFileSync(join(projectDir, 'project.json'))).digest('hex');
    const previousPath = process.env.PATH;
    const previousFfmpeg = process.env.FFMPEG_PATH;
    const previousFfprobe = process.env.FFPROBE_PATH;
    process.env.PATH = '';
    process.env.FFMPEG_PATH = join(projectsDir, 'no-such-ffmpeg');
    process.env.FFPROBE_PATH = join(projectsDir, 'no-such-ffprobe');
    try {
      await withStudio({ projectsDir }, async (port) => {
        const { response, body } = await fetchJson(port, '/api/projects/nofmpg_cut/export', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        assert.equal(response.status, 503, JSON.stringify(body));
        assert.equal(body.ok, false);
        assert.equal(body.errors[0].code, 'encoder.missing');
        assert.match(body.errors[0].message, /ffmpeg|ffprobe/i);
        assert.equal(
          createHash('sha256').update(readFileSync(join(projectDir, 'project.json'))).digest('hex'),
          before,
        );
      });
    } finally {
      process.env.PATH = previousPath;
      if (previousFfmpeg === undefined) delete process.env.FFMPEG_PATH;
      else process.env.FFMPEG_PATH = previousFfmpeg;
      if (previousFfprobe === undefined) delete process.env.FFPROBE_PATH;
      else process.env.FFPROBE_PATH = previousFfprobe;
    }
  } finally {
    cleanup(projectsDir);
  }
});

test('traversal and malformed project ids return not found and read nothing outside projects', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-trav-'));
  const outside = mkdtempSync(join(tmpdir(), 'studio-outside-'));
  try {
    writeFileSync(join(outside, 'secret.txt'), 'do-not-read');
    savePilotProject(projectsDir, 'safe_cut');
    // Sibling outside the projects folder that must stay unread.
    writeFileSync(join(dirname(projectsDir), 'outside-project.json'), '{"no":true}');

    await withStudio({ projectsDir }, async (port) => {
      const cases = [
        '/api/projects/../safe_cut',
        `/api/projects/${encodeURIComponent('../safe_cut')}`,
        `/api/projects/${encodeURIComponent('..\\safe_cut')}`,
        `/api/projects/${encodeURIComponent(outside)}`,
        `/api/projects/${encodeURIComponent(join(projectsDir, 'safe_cut'))}`,
        '/api/projects/%2e%2e%2fsafe_cut',
        '/api/projects/safe_cut%2f..%2fsafe_cut',
      ];
      for (const path of cases) {
        const { response, body } = await fetchJson(port, path);
        assert.equal(response.status, 404, `${path} → ${JSON.stringify(body)}`);
        assert.ok(
          body.errors?.[0]?.code === 'project.not-found'
            || body.errors?.[0]?.code === 'route.not-found',
          `${path} → ${JSON.stringify(body)}`,
        );
      }
      // Encoded traversal for preview must not leak bytes.
      const preview = await fetch(
        `http://127.0.0.1:${port}/api/projects/${encodeURIComponent('../safe_cut')}/preview?frame=0`,
      );
      assert.equal(preview.status, 404);
    });
  } finally {
    cleanup(projectsDir);
    cleanup(outside);
  }
});

test('server binds to 127.0.0.1 only', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-bind-'));
  try {
    await withStudio({ projectsDir }, async (port, studio) => {
      const address = studio.server.address();
      assert.ok(address && typeof address === 'object');
      assert.equal(address.address, '127.0.0.1');
      // Connecting via the reported port on localhost works.
      const ok = await fetchJson(port, '/api/status');
      assert.equal(ok.response.status, 200);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('port already in use exits with a clear reason', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-port-'));
  const blocker = createServer(() => {});
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  const address = blocker.address();
  assert.ok(address && typeof address === 'object');
  const busyPort = address.port;
  try {
    const studio = createStudioServer({ host: '127.0.0.1', port: busyPort, projectsDir });
    await assert.rejects(() => studio.listen({ port: busyPort }), (error) => {
      assert.equal(/** @type {Error & { code?: string }} */ (error).code, 'EADDRINUSE');
      assert.match(error.message, /already in use/i);
      return true;
    });
  } finally {
    await new Promise((resolve) => blocker.close(resolve));
    cleanup(projectsDir);
  }
});

test('missing projects folder and empty folder report plain messages', async () => {
  const missing = join(tmpdir(), `studio-missing-${Date.now()}`);
  const empty = mkdtempSync(join(tmpdir(), 'studio-empty-'));
  try {
    await withStudio({ projectsDir: missing }, async (port) => {
      const { response, body } = await fetchJson(port, '/api/projects');
      assert.equal(response.status, 200);
      assert.equal(body.exists, false);
      assert.match(body.message, /does not exist/i);
    });
    await withStudio({ projectsDir: empty }, async (port) => {
      const { response, body } = await fetchJson(port, '/api/projects');
      assert.equal(response.status, 200);
      assert.equal(body.exists, true);
      assert.equal(body.projects.length, 0);
      assert.match(body.message, /No saved projects/i);
    });
  } finally {
    cleanup(empty);
  }
});

test('project deep link HTML and stylesheet stay local with design-system colors only', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const css = readFileSync(CSS, 'utf8');
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.equal(/https?:\/\//i.test(html), false);
  assert.equal(/https?:\/\//i.test(css), false);
  assert.equal(/https?:\/\//i.test(js), false);
  assert.equal(/fonts\.google|cdn\.|unpkg|jsdelivr/i.test(html + css + js), false);

  const allowed = new Set(['#6C3BFF', '#141820', '#FFFFFF']);
  const hexes = css.match(/#[0-9A-Fa-f]{6}/g) ?? [];
  for (const hex of hexes) {
    assert.ok(allowed.has(hex.toUpperCase()), `unexpected color ${hex}`);
  }
  assert.match(css, /--canvas:\s*#FFFFFF/i);
  assert.match(css, /--ink:\s*#141820/i);
  assert.match(css, /--brand:\s*#6C3BFF/i);
  assert.match(css, /--on-brand:\s*#FFFFFF/i);
  assert.match(css, /--rule:\s*#141820/i);
  assert.match(css, /Provisional page-local spacing/);
  // Brand violet is not used as body text color (fills / focus only).
  assert.equal(/(?:^|[^-])color:\s*var\(--brand\)/m.test(css), false);
  assert.match(css, /(?:^|[^-])color:\s*var\(--ink\)/m);

  assert.equal(existsSync(LOGO), true);
  if (existsSync(SUPPLIED_LOGO)) {
    assert.equal(
      createHash('sha256').update(readFileSync(LOGO)).digest('hex'),
      createHash('sha256').update(readFileSync(SUPPLIED_LOGO)).digest('hex'),
    );
  }
});

test('opening a project does not change project.json', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-open-'));
  try {
    const projectDir = savePilotProject(projectsDir, 'open_cut');
    const before = createHash('sha256').update(readFileSync(join(projectDir, 'project.json'))).digest('hex');
    await withStudio({ projectsDir }, async (port) => {
      const { response } = await fetchJson(port, '/api/projects/open_cut');
      assert.equal(response.status, 200);
      const page = await fetch(`http://127.0.0.1:${port}/projects/open_cut`);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /Animation Studio/);
    });
    assert.equal(
      createHash('sha256').update(readFileSync(join(projectDir, 'project.json'))).digest('hex'),
      before,
    );
  } finally {
    cleanup(projectsDir);
  }
});

const LINE_ART = join(ROOT, 'fixtures', 'flattened-line-art', 'source.png');

/**
 * @param {string} proposalsDir
 * @param {string} folderId
 */
function saveFixtureProposal(proposalsDir, folderId) {
  const out = join(proposalsDir, folderId);
  const session = new ProposalSession();
  assert.equal(session.propose({ sourcePath: LINE_ART, outDir: out }).ok, true);
  return out;
}

test('studio lists and opens a fixture proposal with two regions', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-proj-'));
  const proposalsDir = mkdtempSync(join(tmpdir(), 'studio-prop-'));
  clearStudioProposalCache();
  try {
    saveFixtureProposal(proposalsDir, 'fixture_cards');
    await withStudio({ projectsDir, proposalsDir }, async (port) => {
      const listed = await fetchJson(port, '/api/proposals');
      assert.equal(listed.response.status, 200);
      assert.equal(listed.body.proposals.length, 1);
      assert.equal(listed.body.proposals[0].folderId, 'fixture_cards');
      assert.equal(listed.body.proposals[0].regionCount, 2);

      const opened = await fetchJson(port, '/api/proposals/fixture_cards');
      assert.equal(opened.response.status, 200);
      assert.equal(opened.body.view.state, 'open');
      assert.equal(opened.body.view.proposal.regions.length, 2);
      assert.equal(opened.body.view.proposal.unresolved, 2);
      const page = await fetch(`http://127.0.0.1:${port}/proposals/fixture_cards`);
      assert.equal(page.status, 200);
      const html = await page.text();
      assert.match(html, /Selected region/);
      assert.match(html, /id="view-home"[\s\S]*class="studio-rail"[\s\S]*id="project-list"[\s\S]*id="proposal-list"/);
      assert.match(html, /<a href="\/" id="proposal-home-link" class="home-link">/);
      assert.match(html, /<a href="\/" id="proposal-back-link">All proposals<\/a>/);
      const home = await fetch(`http://127.0.0.1:${port}/`);
      assert.equal(home.status, 200);
      assert.match(await home.text(), /id="rail-projects" class="rail-current" href="\/" aria-current="page"/);
    });
  } finally {
    cleanup(projectsDir);
    cleanup(proposalsDir);
    clearStudioProposalCache();
  }
});

test('studio resolve, reverse, approve refusal and approved-plan file', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-proj-review-'));
  const proposalsDir = mkdtempSync(join(tmpdir(), 'studio-prop-review-'));
  clearStudioProposalCache();
  try {
    const out = saveFixtureProposal(proposalsDir, 'review_cut');
    const proposalBefore = readFileSync(join(out, 'proposal.json'));
    await withStudio({ projectsDir, proposalsDir }, async (port) => {
      const opened = await fetchJson(port, '/api/proposals/review_cut');
      assert.equal(opened.response.status, 200);
      const regionId = opened.body.view.proposal.regions[0].id;
      const pathId = opened.body.view.proposal.regions[0].pathIds[0];

      const refused = await fetchJson(port, '/api/proposals/review_cut/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(refused.response.status, 400);
      assert.ok(refused.body.errors.some((e) => e.code === 'approve.unresolved-review'));

      const resolved = await fetchJson(port, '/api/proposals/review_cut/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regionId, note: 'looks right' }),
      });
      assert.equal(resolved.response.status, 200);
      assert.equal(resolved.body.view.proposal.unresolved, 1);

      const reversed = await fetchJson(port, '/api/proposals/review_cut/reverse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pathId }),
      });
      assert.equal(reversed.response.status, 200);
      assert.ok(reversed.body.reopenedRegions.includes(regionId));
      assert.equal(reversed.body.view.proposal.unresolved, 2);

      for (const region of reversed.body.view.proposal.regions) {
        const step = await fetchJson(port, '/api/proposals/review_cut/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ regionId: region.id, note: region.id }),
        });
        assert.equal(step.response.status, 200);
      }

      const approved = await fetchJson(port, '/api/proposals/review_cut/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(approved.response.status, 200);
      assert.equal(approved.body.plan.sourceSha256.length, 64);
      assert.equal(existsSync(join(out, APPROVED_PLAN_FILE)), true);
      assert.equal(JSON.parse(proposalBefore).approved, false);
      assert.ok(readFileSync(join(out, 'proposal.json')).equals(proposalBefore));
    });
  } finally {
    cleanup(projectsDir);
    cleanup(proposalsDir);
    clearStudioProposalCache();
  }
});

test('tampered proposal source is refused and the open proposal stays put', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-proj-tamper-'));
  const proposalsDir = mkdtempSync(join(tmpdir(), 'studio-prop-tamper-'));
  clearStudioProposalCache();
  try {
    const good = saveFixtureProposal(proposalsDir, 'keep_open');
    const bad = saveFixtureProposal(proposalsDir, 'tampered');
    writeFileSync(join(bad, 'source.png'), encodePng(new Uint8Array(320 * 180 * 4), 320, 180));
    await withStudio({ projectsDir, proposalsDir }, async (port) => {
      const first = await fetchJson(port, '/api/proposals/keep_open');
      assert.equal(first.response.status, 200);
      assert.equal(first.body.view.proposal.directory, good);

      const resolve = await fetchJson(port, '/api/proposals/keep_open/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regionId: 'rev_001', note: 'still here' }),
      });
      assert.equal(resolve.response.status, 200);

      const refused = await fetchJson(port, '/api/proposals/tampered');
      assert.equal(refused.response.status, 400);
      assert.ok(refused.body.errors.some((e) => e.code === 'proposal.source-changed'));

      const still = await fetchJson(port, '/api/proposals/keep_open');
      assert.equal(still.response.status, 200);
      assert.equal(still.body.view.proposal.regions.find((r) => r.id === 'rev_001').note, 'still here');
      assert.equal(still.body.view.proposal.unresolved, 1);
    });
  } finally {
    cleanup(projectsDir);
    cleanup(proposalsDir);
    clearStudioProposalCache();
  }
});

test('proposal review request bodies are validated', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-proj-body-'));
  const proposalsDir = mkdtempSync(join(tmpdir(), 'studio-prop-body-'));
  clearStudioProposalCache();
  try {
    saveFixtureProposal(proposalsDir, 'body_cut');
    await withStudio({ projectsDir, proposalsDir }, async (port) => {
      const badResolve = await fetchJson(port, '/api/proposals/body_cut/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ regionId: 'rev_001', extra: true }),
      });
      assert.equal(badResolve.response.status, 400);
      assert.equal(badResolve.body.errors[0].code, 'body.invalid');

      const badReverse = await fetchJson(port, '/api/proposals/body_cut/reverse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pathId: 12 }),
      });
      assert.equal(badReverse.response.status, 400);
      assert.equal(badReverse.body.errors[0].code, 'body.invalid');
    });
  } finally {
    cleanup(projectsDir);
    cleanup(proposalsDir);
    clearStudioProposalCache();
  }
});

/**
 * @param {string} path
 */
function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

/**
 * @param {number} port
 * @param {string} folderId
 * @param {string} action
 * @param {unknown} body
 */
function postTiming(port, folderId, action, body) {
  return fetchJson(port, `/api/projects/${folderId}/timing/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * @param {number} port
 * @param {string} folderId
 * @param {string} action
 * @param {unknown} body
 */
function postLayer(port, folderId, action, body) {
  return fetchJson(port, `/api/projects/${folderId}/layers/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * @param {number} port
 * @param {string} folderId
 * @param {string} action
 * @param {unknown} body
 */
function postScene(port, folderId, action, body) {
  return fetchJson(port, `/api/projects/${folderId}/scenes/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * @param {string} projectDir
 * @param {ReadonlyArray<{ text: string, startSeconds: number, endSeconds: number }>} words
 */
function attachNarrationWords(projectDir, words) {
  const session = new ProjectSession();
  const opened = session.open(projectDir);
  assert.equal(opened.ok, true, JSON.stringify(opened));
  const sha = session.project?.narration?.sha256;
  assert.equal(typeof sha, 'string');
  const wordsPath = join(dirname(projectDir), 'words.json');
  writeFileSync(wordsPath, JSON.stringify({
    narrationSha256: sha,
    engine: 'fixture-aligner',
    model: 'hand-timed',
    words,
  }));
  const imported = session.importNarrationWords(wordsPath);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  assert.equal(session.save(projectDir).ok, true);
  return session;
}

/**
 * @param {{ response: { status: number }, body: { ok?: boolean, errors?: Array<{ code?: string }> } }} result
 * @param {number} status
 * @param {string} code
 */
function assertNamedError(result, status, code) {
  assert.equal(result.response.status, status, JSON.stringify(result.body));
  assert.equal(result.body.ok, false);
  assert.equal(result.body.errors?.[0]?.code, code, JSON.stringify(result.body));
}

test('studio timing edits persist across reopen and show on the project summary', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-timing-'));
  clearStudioProjectCache();
  try {
    const projectDir = savePilotProject(projectsDir, 'timing_cut');
    attachNarrationWords(projectDir, [
      { text: 'mark', startSeconds: 0, endSeconds: 0.2 },
    ]);
    await withStudio({ projectsDir }, async (port) => {
      const before = await fetchJson(port, '/api/projects/timing_cut');
      assert.equal(before.response.status, 200);
      const sceneA = before.body.project.scenes.find((scene) => scene.id === 'scn_a');
      const sceneB = before.body.project.scenes.find((scene) => scene.id === 'scn_b');
      assert.equal(sceneA.cueTicks, 0);
      assert.equal(sceneA.holdTicks, TICKS_PER_FRAME);
      assert.equal(sceneB.cueTicks, 15 * TICKS_PER_FRAME);
      assert.deepEqual(sceneA.objectCues[0], {
        layerId: 'lyr_mark',
        name: 'Mark',
        cueTicks: sceneA.objectCues[0].cueTicks,
        drawDurationTicks: null,
        ...expectedDrawingLimits(before.body.project, 'scn_a', 'lyr_mark'),
        visibleFromTicks: null,
        drawEndTicks: 200,
        reveal: 'draw',
        anchor: null,
      });
      assert.deepEqual(before.body.project.narration.words, [
        { index: 0, text: 'mark', startTicks: 0, endTicks: 120 },
      ]);

      const sceneCue = await postTiming(port, 'timing_cut', 'scene-cue', {
        sceneId: 'scn_b',
        cueTicks: 20 * TICKS_PER_FRAME,
      });
      assert.equal(sceneCue.response.status, 200, JSON.stringify(sceneCue.body));
      assert.equal(sceneCue.body.project.scenes.find((scene) => scene.id === 'scn_b').cueTicks, 20 * TICKS_PER_FRAME);

      const sceneHold = await postTiming(port, 'timing_cut', 'scene-hold', {
        sceneId: 'scn_a',
        holdTicks: 2 * TICKS_PER_FRAME,
      });
      assert.equal(sceneHold.response.status, 200, JSON.stringify(sceneHold.body));
      assert.equal(sceneHold.body.project.scenes.find((scene) => scene.id === 'scn_a').holdTicks, 2 * TICKS_PER_FRAME);

      const objectCue = await postTiming(port, 'timing_cut', 'object-cue', {
        sceneId: 'scn_b',
        layerId: 'lyr_mark',
        cueTicks: TICKS_PER_FRAME,
      });
      assert.equal(objectCue.response.status, 200, JSON.stringify(objectCue.body));

      const duration = await postTiming(port, 'timing_cut', 'object-duration', {
        sceneId: 'scn_a',
        layerId: 'lyr_mark',
        durationTicks: 7,
      });
      assert.equal(duration.response.status, 200, JSON.stringify(duration.body));

      const anchor = await postTiming(port, 'timing_cut', 'object-anchor', {
        sceneId: 'scn_a',
        layerId: 'lyr_mark',
        wordIndex: 0,
      });
      assert.equal(anchor.response.status, 200, JSON.stringify(anchor.body));
      const savedMark = anchor.body.project.scenes.find((scene) => scene.id === 'scn_a').objectCues[0];
      assert.deepEqual(savedMark, {
        layerId: 'lyr_mark',
        name: 'Mark',
        cueTicks: sceneA.objectCues[0].cueTicks,
        drawDurationTicks: 7,
        ...expectedDrawingLimits(anchor.body.project, 'scn_a', 'lyr_mark'),
        visibleFromTicks: null,
        drawEndTicks: 7,
        reveal: 'draw',
        anchor: { wordIndex: 0 },
        anchorPicked: true,
      });

      const again = await fetchJson(port, '/api/projects/timing_cut');
      assert.equal(again.response.status, 200);
      assert.equal(again.body.project.scenes.find((scene) => scene.id === 'scn_b').cueTicks, 20 * TICKS_PER_FRAME);
      assert.equal(
        again.body.project.scenes.find((scene) => scene.id === 'scn_b').objectCues[0].cueTicks,
        TICKS_PER_FRAME,
      );
      assert.deepEqual(again.body.project.scenes.find((scene) => scene.id === 'scn_a').objectCues[0], savedMark);
    });

    const reopened = new ProjectSession();
    assert.equal(reopened.open(projectDir).ok, true);
    const project = /** @type {NonNullable<ProjectSession['project']>} */ (reopened.project);
    const keptA = project.scenes.find((scene) => scene.scene.id === 'scn_a');
    const keptB = project.scenes.find((scene) => scene.scene.id === 'scn_b');
    assert.ok(keptA && keptB);
    assert.equal(keptA.holdTicks, 2 * TICKS_PER_FRAME);
    assert.equal(keptB.cueTicks, 20 * TICKS_PER_FRAME);
    assert.equal(keptB.objectCues.find((cue) => cue.layerId === 'lyr_mark')?.cueTicks, TICKS_PER_FRAME);
    assert.equal(keptA.objectCues.find((cue) => cue.layerId === 'lyr_mark')?.drawDurationTicks, 7);
    assert.equal(keptA.objectCues.find((cue) => cue.layerId === 'lyr_mark')?.anchor?.wordIndex, 0);
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
  }
});

test('invalid timing bodies and session refusals leave the project unchanged', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-timing-refuse-'));
  clearStudioProjectCache();
  try {
    const projectDir = savePilotProject(projectsDir, 'refuse_cut');
    const before = sha256File(join(projectDir, 'project.json'));
    const session = new ProjectSession();
    assert.equal(session.open(projectDir).ok, true);
    const preview = renderStudioPreviewFrame(/** @type {any} */ (session.project), 5);
    assert.equal(preview.ok, true);
    await withStudio({ projectsDir }, async (port) => {
      const cases = [
        ['scene-cue', { sceneId: 'scn_a', cueTicks: 10 }, 'body.invalid'],
        ['scene-cue', { cueTicks: 0 }, 'body.invalid'],
        ['scene-hold', { sceneId: 'scn_a', holdTicks: '20' }, 'body.invalid'],
        ['object-cue', { sceneId: 'scn_b', layerId: 'lyr_mark', cueTicks: 20.5 }, 'body.invalid'],
        ['object-duration', { sceneId: 'scn_a', layerId: 'lyr_mark', durationTicks: 0 }, 'body.invalid'],
        ['object-anchor', { sceneId: 'scn_a', layerId: 'lyr_mark', wordIndex: -1 }, 'body.invalid'],
        ['object-anchor', { sceneId: 'scn_a', layerId: 'lyr_mark', wordIndex: 0, extra: true }, 'body.invalid'],
        ['scene-cue', { sceneId: 'scn_missing', cueTicks: 0 }, 'scene.unknown'],
        ['scene-hold', { sceneId: 'scn_missing', holdTicks: 0 }, 'scene.unknown'],
        ['object-cue', { sceneId: 'scn_b', layerId: 'lyr_missing', cueTicks: 0 }, 'cue.unknown-object'],
        ['object-duration', { sceneId: 'scn_a', layerId: 'lyr_missing', durationTicks: 40 }, 'duration.unknown-object'],
        ['object-anchor', { sceneId: 'scn_a', layerId: 'lyr_missing', wordIndex: null }, 'anchor.unknown-object'],
        ['object-anchor', { sceneId: 'scn_a', layerId: 'lyr_mark', wordIndex: 0 }, 'anchor.no-words'],
      ];
      for (const [action, body, code] of cases) {
        const result = await postTiming(port, 'refuse_cut', action, body);
        assertNamedError(result, 400, code);
      }
      const junk = await fetchJson(port, '/api/projects/refuse_cut/timing/scene-cue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{',
      });
      assertNamedError(junk, 400, 'body.invalid');
      const wrongMethod = await fetchJson(port, '/api/projects/refuse_cut/timing/scene-cue');
      assertNamedError(wrongMethod, 404, 'route.not-found');

      const frame = await fetch(`http://127.0.0.1:${port}/api/projects/refuse_cut/preview?frame=5&format=rgba`);
      assert.equal(frame.status, 200);
      assert.equal(frame.headers.get('x-frame-sha256'), preview.sha256);
    });
    assert.equal(sha256File(join(projectDir, 'project.json')), before);
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
  }
});

test('a timing request for another project folder does not change this project', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-timing-scope-'));
  const outside = mkdtempSync(join(tmpdir(), 'studio-timing-outside-'));
  clearStudioProjectCache();
  try {
    const projectA = savePilotProject(projectsDir, 'cut_a');
    const projectB = savePilotProject(projectsDir, 'cut_b');
    const hashA = sha256File(join(projectA, 'project.json'));
    const hashB = sha256File(join(projectB, 'project.json'));
    await withStudio({ projectsDir }, async (port) => {
      const paths = [
        `/api/projects/${encodeURIComponent('../cut_b')}/timing/scene-cue`,
        `/api/projects/${encodeURIComponent('..\\cut_b')}/timing/scene-cue`,
        `/api/projects/${encodeURIComponent(outside)}/timing/scene-cue`,
        `/api/projects/${encodeURIComponent(join(projectsDir, 'cut_b'))}/timing/scene-cue`,
      ];
      for (const path of paths) {
        const result = await fetchJson(port, path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sceneId: 'scn_b', cueTicks: 20 * TICKS_PER_FRAME }),
        });
        assertNamedError(result, 404, 'project.not-found');
      }
      assert.equal(sha256File(join(projectA, 'project.json')), hashA);
      assert.equal(sha256File(join(projectB, 'project.json')), hashB);

      const edited = await postTiming(port, 'cut_b', 'scene-cue', {
        sceneId: 'scn_b',
        cueTicks: 20 * TICKS_PER_FRAME,
      });
      assert.equal(edited.response.status, 200, JSON.stringify(edited.body));
      assert.equal(sha256File(join(projectA, 'project.json')), hashA);
      assert.notEqual(sha256File(join(projectB, 'project.json')), hashB);
    });
    const other = new ProjectSession();
    assert.equal(other.open(projectA).ok, true);
    assert.equal(other.project?.scenes.find((scene) => scene.scene.id === 'scn_b')?.cueTicks, 15 * TICKS_PER_FRAME);
    const target = new ProjectSession();
    assert.equal(target.open(projectB).ok, true);
    assert.equal(target.project?.scenes.find((scene) => scene.scene.id === 'scn_b')?.cueTicks, 20 * TICKS_PER_FRAME);
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
    cleanup(outside);
  }
});

test('studio layer edits persist across reopen and change preview when a layer is hidden', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-layers-write-'));
  clearStudioProjectCache();
  const root = mkdtempSync(join(tmpdir(), 'studio-layers-write-src-'));
  try {
    const dir = join(root, 'src_layers');
    mkdirSync(join(dir, 'layers'), { recursive: true });
    const w = 320;
    const h = 180;
    const markW = 120;
    const markH = 60;
    const ref = new Uint8Array(w * h * 4);
    ref.fill(0);
    ref[3] = 255;
    const mark = new Uint8Array(markW * markH * 4);
    mark.fill(0);
    mark[3] = 255;
    const spare = new Uint8Array(w * h * 4);
    spare.fill(0);
    spare[3] = 255;
    writeFileSync(join(dir, 'reference.png'), encodePng(ref, w, h));
    writeFileSync(join(dir, 'layers', 'mark.png'), encodePng(mark, markW, markH));
    writeFileSync(join(dir, 'layers', 'spare.png'), encodePng(spare, w, h));
    writeFileSync(join(dir, 'handoff.json'), JSON.stringify({
      schemaVersion: 1,
      sceneId: 'src_layers',
      name: 'Layer stack',
      canvas: { width: w, height: h },
      colorRoles: { 'ink.primary': '#1F2933' },
      reference: { file: 'reference.png' },
      layers: [
        {
          id: 'lyr_mark',
          name: 'Mark',
          file: 'layers/mark.png',
          bounds: { x: 40, y: 40, width: markW, height: markH },
        },
        { id: 'lyr_spare', name: 'Spare plate', file: 'layers/spare.png' },
      ],
      paths: [{
        id: 'pth_mark',
        layerId: 'lyr_mark',
        type: 'polyline',
        pass: 'ink',
        colorRole: 'ink.primary',
        points: [[40, 90], [90, 90]],
      }],
      drawOrder: ['pth_mark'],
    }, null, 2));
    const imported = importPreparedScene(dir);
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    const scene = remasterScene(imported.scene, 'scn_layers', 'Layers');
    const projectDir = join(projectsDir, 'layers_write');
    mkdirSync(projectDir, { recursive: true });
    const session = new ProjectSession();
    assert.equal(session.create('prj_layers', 'Layer writes', [{ scene, approval: approve(scene) }]).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    const beforeSha = renderStudioPreviewFrame(/** @type {any} */ (session.project), 0).sha256;

    await withStudio({ projectsDir }, async (port) => {
      const reordered = await postLayer(port, 'layers_write', 'stack-order', {
        sceneId: 'scn_layers',
        layerIds: ['lyr_spare', 'lyr_mark'],
      });
      assert.equal(reordered.response.status, 200, JSON.stringify(reordered.body));
      assert.deepEqual(
        reordered.body.project.scenes[0].layers.map((layer) => layer.id),
        ['lyr_spare', 'lyr_mark'],
      );

      const locked = await postLayer(port, 'layers_write', 'layer-lock', {
        sceneId: 'scn_layers',
        layerId: 'lyr_mark',
        locked: true,
      });
      assert.equal(locked.response.status, 200, JSON.stringify(locked.body));
      assert.equal(locked.body.project.scenes[0].layers.find((l) => l.id === 'lyr_mark').locked, true);

      const blocked = await postLayer(port, 'layers_write', 'stack-order', {
        sceneId: 'scn_layers',
        layerIds: ['lyr_mark', 'lyr_spare'],
      });
      assertNamedError(blocked, 400, 'layer.locked');

      const hidden = await postLayer(port, 'layers_write', 'layer-hidden', {
        sceneId: 'scn_layers',
        layerId: 'lyr_mark',
        hidden: true,
      });
      assert.equal(hidden.response.status, 200, JSON.stringify(hidden.body));
      assert.equal(hidden.body.project.scenes[0].layers.find((l) => l.id === 'lyr_mark').hidden, true);

      const unlocked = await postLayer(port, 'layers_write', 'layer-lock', {
        sceneId: 'scn_layers',
        layerId: 'lyr_mark',
        locked: false,
      });
      assert.equal(unlocked.response.status, 200, JSON.stringify(unlocked.body));

      const translated = await postLayer(port, 'layers_write', 'layer-translate', {
        sceneId: 'scn_layers',
        layerId: 'lyr_mark',
        offsetX: 6,
        offsetY: 3,
      });
      assert.equal(translated.response.status, 200, JSON.stringify(translated.body));
      assert.deepEqual(
        translated.body.project.scenes[0].layers.find((l) => l.id === 'lyr_mark'),
        {
          id: 'lyr_mark',
          name: 'Mark',
          stackIndex: 1,
          hidden: true,
          locked: false,
          hasPaths: true,
          offsetX: 6,
          offsetY: 3,
          drawNumber: null,
          transform: { opacity: 100, flipX: false, flipY: false },
          contentBounds: { width: 120, height: 60 },
          bounds: { x: 46, y: 43, width: 120, height: 60 },
        },
      );

      const faded = await postLayer(port, 'layers_write', 'layer-opacity', {
        sceneId: 'scn_layers',
        layerId: 'lyr_mark',
        opacity: 50,
      });
      assert.equal(faded.response.status, 200, JSON.stringify(faded.body));
      assert.equal(faded.body.project.scenes[0].layers.find((l) => l.id === 'lyr_mark').transform.opacity, 50);

      const flipped = await postLayer(port, 'layers_write', 'layer-flip', {
        sceneId: 'scn_layers',
        layerId: 'lyr_mark',
        flipX: true,
        flipY: false,
      });
      assert.equal(flipped.response.status, 200, JSON.stringify(flipped.body));
      assert.deepEqual(
        flipped.body.project.scenes[0].layers.find((l) => l.id === 'lyr_mark').transform,
        { opacity: 50, flipX: true, flipY: false },
      );

      const scaled = await postLayer(port, 'layers_write', 'layer-scale-rotate', {
        sceneId: 'scn_layers',
        layerId: 'lyr_mark',
        scaleX: 1.5,
        scaleY: 1.5,
        rotationDeg: 270,
      });
      assert.equal(scaled.response.status, 200, JSON.stringify(scaled.body));
      const scaledLayer = scaled.body.project.scenes[0].layers.find((l) => l.id === 'lyr_mark');
      assert.equal(scaledLayer.transform.scaleX, 1.5);
      assert.equal(scaledLayer.transform.scaleY, 1.5);
      assert.equal(scaledLayer.transform.rotationDeg, -90);
      assert.ok(scaledLayer.transform.matrix);
      // 120×60 at 1.5× then −90° → AABB about 90×180.
      assert.ok(scaledLayer.bounds.height > 120);

      const frame = await fetch(`http://127.0.0.1:${port}/api/projects/layers_write/preview?frame=0&format=rgba`);
      assert.equal(frame.status, 200);
      const hiddenSha = frame.headers.get('x-frame-sha256');
      clearStudioProjectCache();
      const after = new ProjectSession();
      assert.equal(after.open(projectDir).ok, true);
      const expectedSha = renderStudioPreviewFrame(/** @type {any} */ (after.project), 0).sha256;
      assert.equal(hiddenSha, expectedSha);
      assert.notEqual(hiddenSha, beforeSha);
    });

    const reopened = new ProjectSession();
    assert.equal(reopened.open(projectDir).ok, true);
    const row = reopened.project?.scenes[0];
    assert.ok(row);
    assert.deepEqual(row.scene.layers.map((l) => [l.id, l.stackIndex, l.hidden === true, l.locked === true]), [
      ['lyr_spare', 0, false, false],
      ['lyr_mark', 1, true, false],
    ]);
    const handoff = JSON.parse(readFileSync(join(projectDir, 'scenes', 'scn_layers', 'handoff.json'), 'utf8'));
    assert.equal(handoff.schemaVersion, SUPPORTED_SCHEMA_VERSION);
    assert.equal(handoff.layers.find((l) => l.id === 'lyr_mark').hidden, true);
    assert.notEqual(handoff.layers.find((l) => l.id === 'lyr_mark').locked, true);
    assert.equal(handoff.layers.find((l) => l.id === 'lyr_mark').offsetX, 6);
    assert.equal(handoff.layers.find((l) => l.id === 'lyr_mark').offsetY, 3);
    const markTransform = handoff.layers.find((l) => l.id === 'lyr_mark').transform;
    assert.equal(markTransform.opacity, 50);
    assert.equal(markTransform.flipX, true);
    assert.equal(markTransform.flipY, false);
    assert.equal(markTransform.scaleX, 1.5);
    assert.equal(markTransform.rotationDeg, -90);
    assert.ok(markTransform.matrix);
  } finally {
    clearStudioProjectCache();
    cleanup(root);
    cleanup(projectsDir);
  }
});

test('invalid layer bodies and session refusals leave the project unchanged', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-layers-refuse-'));
  clearStudioProjectCache();
  try {
    const projectDir = savePilotProject(projectsDir, 'layer_refuse');
    const before = sha256File(join(projectDir, 'project.json'));
    await withStudio({ projectsDir }, async (port) => {
      const cases = [
        ['stack-order', { sceneId: 'scn_a', layerIds: ['lyr_missing'] }, 'layer.unknown'],
        ['stack-order', { sceneId: 'scn_missing', layerIds: ['lyr_mark'] }, 'scene.unknown'],
        ['layer-hidden', { sceneId: 'scn_a', layerId: 'lyr_missing', hidden: true }, 'layer.unknown'],
        ['layer-lock', { sceneId: 'scn_a', layerId: 'lyr_mark', locked: 'yes' }, 'body.invalid'],
        ['layer-hidden', { sceneId: 'scn_a', layerId: 'lyr_mark', hidden: true, extra: true }, 'body.invalid'],
        ['layer-translate', { sceneId: 'scn_a', layerId: 'lyr_mark', offsetX: 1.5, offsetY: 0 }, 'body.invalid'],
        ['layer-translate', { sceneId: 'scn_a', layerId: 'lyr_missing', offsetX: 1, offsetY: 0 }, 'layer.unknown'],
        ['layer-opacity', { sceneId: 'scn_a', layerId: 'lyr_mark', opacity: 120 }, 'body.invalid'],
        ['layer-flip', { sceneId: 'scn_a', layerId: 'lyr_mark', flipX: 'yes', flipY: false }, 'body.invalid'],
        ['layer-opacity', { sceneId: 'scn_a', layerId: 'lyr_missing', opacity: 50 }, 'layer.unknown'],
        ['layer-scale-rotate', { sceneId: 'scn_a', layerId: 'lyr_mark', scaleX: 0.01, scaleY: 1, rotationDeg: 0 }, 'body.invalid'],
        ['layer-scale-rotate', { sceneId: 'scn_a', layerId: 'lyr_mark', scaleX: 1, scaleY: 1, rotationDeg: 400 }, 'body.invalid'],
        ['layer-scale-rotate', { sceneId: 'scn_a', layerId: 'lyr_missing', scaleX: 1, scaleY: 1, rotationDeg: 0 }, 'layer.unknown'],
      ];
      for (const [action, body, code] of cases) {
        const result = await postLayer(port, 'layer_refuse', action, body);
        assertNamedError(result, 400, code);
      }
    });
    assert.equal(sha256File(join(projectDir, 'project.json')), before);
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
  }
});

test('a layer request for another project folder does not change this project', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-layers-scope-'));
  const outside = mkdtempSync(join(tmpdir(), 'studio-layers-outside-'));
  clearStudioProjectCache();
  try {
    const projectA = savePilotProject(projectsDir, 'layer_a');
    const projectB = savePilotProject(projectsDir, 'layer_b');
    const hashA = sha256File(join(projectA, 'project.json'));
    await withStudio({ projectsDir }, async (port) => {
      const paths = [
        `/api/projects/${encodeURIComponent('../layer_b')}/layers/layer-hidden`,
        `/api/projects/${encodeURIComponent(outside)}/layers/layer-hidden`,
      ];
      for (const path of paths) {
        const result = await fetchJson(port, path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sceneId: 'scn_a', layerId: 'lyr_mark', hidden: true }),
        });
        assertNamedError(result, 404, 'project.not-found');
      }
      assert.equal(sha256File(join(projectA, 'project.json')), hashA);
      const edited = await postLayer(port, 'layer_b', 'layer-hidden', {
        sceneId: 'scn_a',
        layerId: 'lyr_mark',
        hidden: true,
      });
      assert.equal(edited.response.status, 200, JSON.stringify(edited.body));
      assert.equal(sha256File(join(projectA, 'project.json')), hashA);
    });
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
    cleanup(outside);
  }
});

test('wipe, fade, and pop anchors follow the session: a late word is refused and an early word is saved', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-timing-reveal-'));
  clearStudioProjectCache();
  try {
    for (const mode of /** @type {const} */ (['wipe', 'fade', 'pop'])) {
      const folderId = `reveal_${mode}`;
      const projectDir = savePilotProject(projectsDir, folderId);
      const session = new ProjectSession();
      assert.equal(session.open(projectDir).ok, true);
      const revealed = session.setObjectReveal('scn_a', 'lyr_mark', mode === 'wipe'
        ? { mode, direction: 'left-to-right' }
        : { mode });
      assert.equal(revealed.ok, true, JSON.stringify(revealed.errors));
      assert.equal(session.save(projectDir).ok, true);
      attachNarrationWords(projectDir, [
        { text: 'early', startSeconds: 0, endSeconds: 0.2 },
        { text: 'late', startSeconds: 0.45, endSeconds: 0.6 },
      ]);
      const before = sha256File(join(projectDir, 'project.json'));
      await withStudio({ projectsDir }, async (port) => {
        const duration = await postTiming(port, folderId, 'object-duration', {
          sceneId: 'scn_a',
          layerId: 'lyr_mark',
          durationTicks: 40,
        });
        assertNamedError(duration, 400, 'reveal.not-draw');
        assert.equal(sha256File(join(projectDir, 'project.json')), before);

        const late = await postTiming(port, folderId, 'object-anchor', {
          sceneId: 'scn_a',
          layerId: 'lyr_mark',
          wordIndex: 1,
        });
        assertNamedError(late, 400, 'anchor.past-window');
        assert.match(late.body.errors[0].message, new RegExp(mode));
        assert.equal(sha256File(join(projectDir, 'project.json')), before);

        const early = await postTiming(port, folderId, 'object-anchor', {
          sceneId: 'scn_a',
          layerId: 'lyr_mark',
          wordIndex: 0,
        });
        assert.equal(early.response.status, 200, JSON.stringify(early.body));
        assert.equal(
          early.body.project.scenes.find((scene) => scene.id === 'scn_a').objectCues[0].anchor.wordIndex,
          0,
        );
      });
      const reopened = new ProjectSession();
      assert.equal(reopened.open(projectDir).ok, true);
      const cue = reopened.project?.scenes.find((scene) => scene.scene.id === 'scn_a')
        ?.objectCues.find((item) => item.layerId === 'lyr_mark');
      assert.equal(cue?.reveal.mode, mode);
      assert.equal(cue?.anchor?.wordIndex, 0);
    }
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
  }
});

test('project page scene cue and hold survive reload, and a refusal writes nothing', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-scene-page-'));
  clearStudioProjectCache();
  try {
    const projectDir = savePilotProject(projectsDir, 'page_cut');
    await withStudio({ projectsDir }, async (port) => {
      /** @type {(path: string, init?: RequestInit) => Promise<Response>} */
      const clientFetch = (path, init) => fetch(`http://127.0.0.1:${port}${path}`, init);
      const before = await fetchJson(port, '/api/projects/page_cut');
      assert.equal(before.response.status, 200);
      const view = sceneTimingView(before.body.project);
      const sceneA = view.scenes.find((scene) => scene.id === 'scn_a');
      const sceneB = view.scenes.find((scene) => scene.id === 'scn_b');
      assert.ok(sceneA && sceneB);
      assert.equal(sceneA.cueFrames, 0);
      assert.equal(sceneA.holdFrames, 1);
      assert.equal(sceneB.cueFrames, 15);

      const savedCue = await saveSceneTiming(clientFetch, 'page_cut', 'cue', 'scn_b', '0:00.73', view);
      assert.equal(savedCue.ok, true, savedCue.message);
      assert.equal(savedCue.posted, true);
      assert.notEqual(savedCue.view, view);
      const cueA = savedCue.view?.scenes.find((scene) => scene.id === 'scn_a');
      const cueB = savedCue.view?.scenes.find((scene) => scene.id === 'scn_b');
      assert.equal(cueA?.cueFrames, sceneA.cueFrames);
      assert.equal(cueA?.holdFrames, sceneA.holdFrames);
      assert.equal(cueB?.cueFrames, 22);
      assert.equal(cueB?.holdFrames, sceneB.holdFrames);
      assert.equal(savedCue.view?.durationTicks, view.durationTicks + 7 * TICKS_PER_FRAME);
      assert.equal(
        projectMetaRows(/** @type {Record<string, any>} */ (savedCue.view)).Length,
        `0:01`,
      );
      assert.ok(scrubMaxFrame(/** @type {number} */ (savedCue.view?.durationFrames)) >= 22);

      const savedHold = await saveSceneTiming(
        clientFetch,
        'page_cut',
        'hold',
        'scn_a',
        '0.13 s',
        /** @type {any} */ (savedCue.view),
      );
      assert.equal(savedHold.ok, true, savedHold.message);
      const holdA = savedHold.view?.scenes.find((scene) => scene.id === 'scn_a');
      const holdB = savedHold.view?.scenes.find((scene) => scene.id === 'scn_b');
      assert.equal(holdA?.holdFrames, 4);
      assert.equal(holdA?.cueFrames, 0);
      assert.equal(holdB?.cueFrames, 22);
      assert.equal(holdB?.holdFrames, sceneB.holdFrames);

      const again = await fetchJson(port, '/api/projects/page_cut');
      const reloaded = sceneTimingView(again.body.project);
      assert.equal(reloaded.scenes.find((scene) => scene.id === 'scn_a')?.holdFrames, 4);
      assert.equal(reloaded.scenes.find((scene) => scene.id === 'scn_a')?.cueFrames, 0);
      assert.equal(reloaded.scenes.find((scene) => scene.id === 'scn_b')?.cueFrames, 22);
      assert.equal(reloaded.scenes.find((scene) => scene.id === 'scn_b')?.holdFrames, sceneB.holdFrames);

      const page = await fetch(`http://127.0.0.1:${port}/projects/page_cut`);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /id="selected-item-panel"/);
      const module = await fetch(`http://127.0.0.1:${port}/scene-timing.js`);
      assert.equal(module.status, 200);
      assert.match(module.headers.get('content-type') ?? '', /javascript/);

      const hash = sha256File(join(projectDir, 'project.json'));
      const refused = await saveSceneTiming(clientFetch, 'page_cut', 'cue', 'scn_missing', '0.10', reloaded);
      assert.equal(refused.ok, false);
      assert.equal(refused.posted, true);
      assert.match(refused.message, /no scene "scn_missing"/);
      assert.equal(refused.view, reloaded);
      assert.equal(sha256File(join(projectDir, 'project.json')), hash);

      const typed = await saveSceneTiming(clientFetch, 'page_cut', 'hold', 'scn_b', 'abc', reloaded);
      assert.equal(typed.ok, false);
      assert.equal(typed.posted, false);
      assert.match(typed.message, /5\.5 s/);
      assert.equal(typed.view, reloaded);
      assert.equal(sha256File(join(projectDir, 'project.json')), hash);
    });

    const opened = new ProjectSession();
    assert.equal(opened.open(projectDir).ok, true);
    const keptA = opened.project?.scenes.find((scene) => scene.scene.id === 'scn_a');
    const keptB = opened.project?.scenes.find((scene) => scene.scene.id === 'scn_b');
    assert.equal(keptA?.cueTicks, 0);
    assert.equal(keptA?.holdTicks, 4 * TICKS_PER_FRAME);
    assert.equal(keptB?.cueTicks, 22 * TICKS_PER_FRAME);
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
  }
});

test('the project page mounts the selected panel and refreshes preview only after a successful write', () => {
  const html = readFileSync(join(ROOT, 'studio', 'index.html'), 'utf8');
  const js = readFileSync(join(ROOT, 'studio', 'studio.js'), 'utf8');
  assert.match(html, /id="selected-item-heading"/);
  assert.match(html, /id="selected-item-panel"/);
  assert.match(html, /aria-labelledby="selected-item-heading"/);
  assert.doesNotMatch(html, /id="object-timing"/);
  assert.match(js, /from '\.\/object-timing\.js'/);
  assert.match(js, /saveObjectTiming\(/);
  assert.match(js, /if \(!result\.ok\) \{[\s\S]*?suggestedValue[\s\S]*?return \{ ok: false, message: result\.message/);
  assert.match(js, /if \(result\.posted && result\.view\) \{[\s\S]*?applyTimingView\(result\.view, \{ preservePanel: true \}\)/);
  assert.match(js, /function applyTimingView\([\s\S]*?frameQueue\.invalidate\(\)[\s\S]*?return showFrame\(currentFrame\)/);
});

/**
 * @param {string} projectDir
 * @param {string} sceneId
 */
function sceneStrokeTicks(projectDir, sceneId) {
  const session = new ProjectSession();
  assert.equal(session.open(projectDir).ok, true);
  const entry = session.project?.scenes.find((scene) => scene.scene.id === sceneId);
  assert.ok(entry);
  return entry.timing.strokes.map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]);
}

test('object cue, duration and anchor persist across reopen, and a refusal writes nothing', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-object-page-'));
  clearStudioProjectCache();
  try {
    const projectDir = savePilotProject(projectsDir, 'object_cut');
    attachNarrationWords(projectDir, [
      { text: 'mark', startSeconds: 0, endSeconds: 0.2 },
    ]);
    const noWordsDir = savePilotProject(projectsDir, 'no_words');
    const noWordsHash = sha256File(join(noWordsDir, 'project.json'));
    for (const mode of /** @type {const} */ (['wipe', 'fade', 'pop'])) {
      const folderId = `reveal_${mode}`;
      const revealDir = savePilotProject(projectsDir, folderId);
      const session = new ProjectSession();
      assert.equal(session.open(revealDir).ok, true);
      const revealed = session.setObjectReveal('scn_a', 'lyr_mark', mode === 'wipe'
        ? { mode, direction: 'left-to-right' }
        : { mode });
      assert.equal(revealed.ok, true, JSON.stringify(revealed.errors));
      assert.equal(session.save(revealDir).ok, true);
      attachNarrationWords(revealDir, [
        { text: 'early', startSeconds: 0, endSeconds: 0.2 },
        { text: 'late', startSeconds: 0.45, endSeconds: 0.6 },
      ]);
    }

    await withStudio({ projectsDir }, async (port) => {
      /** @type {(path: string, init?: RequestInit) => Promise<Response>} */
      const clientFetch = (path, init) => fetch(`http://127.0.0.1:${port}${path}`, init);
      const before = await fetchJson(port, '/api/projects/object_cut');
      assert.equal(before.response.status, 200);
      const view = sceneTimingView(before.body.project);
      const sceneA = view.scenes.find((scene) => scene.id === 'scn_a');
      const sceneB = view.scenes.find((scene) => scene.id === 'scn_b');
      assert.ok(sceneA && sceneB);
      const mark = sceneA.objectCues.find((cue) => cue.layerId === 'lyr_mark');
      const other = sceneB.objectCues.find((cue) => cue.layerId === 'lyr_mark');
      assert.ok(mark && other);
      assert.equal(mark.name, 'Mark');
      assert.equal(mark.reveal, 'draw');
      assert.equal(mark.anchor, null);
      assert.equal(mark.drawDurationTicks, null);
      assert.deepEqual(before.body.project.narration.words, [
        { index: 0, text: 'mark', startTicks: 0, endTicks: 120 },
      ]);

      const beforePreview = await fetch(
        'http://127.0.0.1:' + port + '/api/projects/object_cut/preview?frame=0&format=rgba',
      );
      assert.equal(beforePreview.status, 200);
      const beforeSha = beforePreview.headers.get('x-frame-sha256');
      assert.equal(typeof beforeSha, 'string');

      const savedCue = await saveObjectTiming(
        clientFetch, 'object_cut', 'cue', 'scn_a', 'lyr_mark', '0:00.07', view,
      );
      assert.equal(savedCue.ok, true, savedCue.message);
      assert.equal(savedCue.posted, true);
      assert.notEqual(savedCue.view, view);
      const cued = savedCue.view?.scenes.find((scene) => scene.id === 'scn_a')
        ?.objectCues.find((cue) => cue.layerId === 'lyr_mark');
      assert.equal(cued?.cueTicks, 2 * TICKS_PER_FRAME);
      assert.equal(
        savedCue.view?.scenes.find((scene) => scene.id === 'scn_b')
          ?.objectCues.find((cue) => cue.layerId === 'lyr_mark')?.cueTicks,
        other.cueTicks,
      );
      const afterPreview = await fetch(
        'http://127.0.0.1:' + port + '/api/projects/object_cut/preview?frame=0&format=rgba',
      );
      assert.equal(afterPreview.status, 200);
      assert.notEqual(afterPreview.headers.get('x-frame-sha256'), beforeSha);

      const paced = sceneStrokeTicks(projectDir, 'scn_a');
      const savedDuration = await saveObjectTiming(
        clientFetch, 'object_cut', 'duration', 'scn_a', 'lyr_mark', '0.1 s', /** @type {any} */ (savedCue.view),
      );
      assert.equal(savedDuration.ok, true, savedDuration.message);
      assert.equal(
        savedDuration.view?.scenes.find((scene) => scene.id === 'scn_a')
          ?.objectCues.find((cue) => cue.layerId === 'lyr_mark')?.drawDurationTicks,
        60,
      );
      assert.notDeepEqual(sceneStrokeTicks(projectDir, 'scn_a'), paced);

      const savedAnchor = await saveObjectTiming(
        clientFetch, 'object_cut', 'anchor', 'scn_a', 'lyr_mark', '0', /** @type {any} */ (savedDuration.view),
      );
      assert.equal(savedAnchor.ok, true, savedAnchor.message);
      assert.deepEqual(
        savedAnchor.view?.scenes.find((scene) => scene.id === 'scn_a')
          ?.objectCues.find((cue) => cue.layerId === 'lyr_mark')?.anchor,
        { wordIndex: 0 },
      );

      const clearedDuration = await saveObjectTiming(
        clientFetch, 'object_cut', 'duration', 'scn_a', 'lyr_mark', '', /** @type {any} */ (savedAnchor.view),
      );
      assert.equal(clearedDuration.ok, true, clearedDuration.message);
      assert.equal(
        clearedDuration.view?.scenes.find((scene) => scene.id === 'scn_a')
          ?.objectCues.find((cue) => cue.layerId === 'lyr_mark')?.drawDurationTicks,
        null,
      );
      assert.deepEqual(sceneStrokeTicks(projectDir, 'scn_a'), paced);
      assert.deepEqual(
        clearedDuration.view?.scenes.find((scene) => scene.id === 'scn_a')
          ?.objectCues.find((cue) => cue.layerId === 'lyr_mark')?.anchor,
        { wordIndex: 0 },
      );

      const clearedAnchor = await saveObjectTiming(
        clientFetch, 'object_cut', 'anchor', 'scn_a', 'lyr_mark', '', /** @type {any} */ (clearedDuration.view),
      );
      assert.equal(clearedAnchor.ok, true, clearedAnchor.message);
      const clearedMark = clearedAnchor.view?.scenes.find((scene) => scene.id === 'scn_a')
        ?.objectCues.find((cue) => cue.layerId === 'lyr_mark');
      assert.equal(clearedMark?.cueTicks, 2 * TICKS_PER_FRAME);
      assert.equal(clearedMark?.drawDurationTicks, null);
      assert.equal(clearedMark?.anchor, null);

      const again = await fetchJson(port, '/api/projects/object_cut');
      const reloaded = sceneTimingView(again.body.project);
      const kept = reloaded.scenes.find((scene) => scene.id === 'scn_a')
        ?.objectCues.find((cue) => cue.layerId === 'lyr_mark');
      assert.equal(kept?.cueTicks, 2 * TICKS_PER_FRAME);
      assert.equal(kept?.drawDurationTicks, null);
      assert.equal(kept?.anchor, null);

      const page = await fetch('http://127.0.0.1:' + port + '/projects/object_cut');
      assert.equal(page.status, 200);
      assert.match(await page.text(), /id="selected-item-panel"/);
      const module = await fetch('http://127.0.0.1:' + port + '/object-timing.js');
      assert.equal(module.status, 200);
      assert.match(module.headers.get('content-type') ?? '', /javascript/);

      const hash = sha256File(join(projectDir, 'project.json'));
      const typed = await saveObjectTiming(
        clientFetch, 'object_cut', 'duration', 'scn_a', 'lyr_mark', 'abc', reloaded,
      );
      assert.equal(typed.ok, false);
      assert.equal(typed.posted, false);
      assert.match(typed.message, /5\.5 s/);
      assert.equal(typed.view, reloaded);
      assert.equal(sha256File(join(projectDir, 'project.json')), hash);

      const noWords = await fetchJson(port, '/api/projects/no_words');
      const noWordsView = sceneTimingView(noWords.body.project);
      assert.deepEqual(noWords.body.project.narration.words, []);
      const refusedWords = await saveObjectTiming(
        clientFetch, 'no_words', 'anchor', 'scn_a', 'lyr_mark', '0', noWordsView,
      );
      assert.equal(refusedWords.ok, false);
      assert.equal(refusedWords.posted, true);
      assert.match(refusedWords.message, /anchor\.no-words/);
      assert.match(refusedWords.message, /no narration words/);
      assert.equal(refusedWords.view, noWordsView);
      assert.equal(sha256File(join(noWordsDir, 'project.json')), noWordsHash);

      for (const mode of /** @type {const} */ (['wipe', 'fade', 'pop'])) {
        const folderId = `reveal_${mode}`;
        const revealDir = join(projectsDir, folderId);
        const revealHash = sha256File(join(revealDir, 'project.json'));
        const opened = await fetchJson(port, `/api/projects/${folderId}`);
        const revealView = sceneTimingView(opened.body.project);
        const revealCue = revealView.scenes.find((scene) => scene.id === 'scn_a')
          ?.objectCues.find((cue) => cue.layerId === 'lyr_mark');
        assert.equal(revealCue?.reveal, mode);
        const refused = await saveObjectTiming(
          clientFetch, folderId, 'anchor', 'scn_a', 'lyr_mark', '1', revealView,
        );
        assert.equal(refused.ok, false);
        assert.equal(refused.posted, true);
        assert.match(refused.message, /anchor\.past-window/);
        assert.match(refused.message, new RegExp(mode));
        assert.match(refused.message, /left unchanged/);
        assert.equal(refused.view, revealView);
        assert.equal(sha256File(join(revealDir, 'project.json')), revealHash);
      }
    });

    const opened = new ProjectSession();
    assert.equal(opened.open(projectDir).ok, true);
    const kept = opened.project?.scenes.find((scene) => scene.scene.id === 'scn_a')
      ?.objectCues.find((cue) => cue.layerId === 'lyr_mark');
    assert.equal(kept?.cueTicks, 2 * TICKS_PER_FRAME);
    assert.equal(kept?.drawDurationTicks, null);
    assert.equal(kept?.anchor, null);
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
  }
});

test('create project API refuses unsafe and duplicate folder ids without touching existing projects', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-create-guard-'));
  clearStudioProjectCache();
  try {
    savePilotProject(projectsDir, 'existing_cut');
    const existingHash = sha256File(join(projectsDir, 'existing_cut', 'project.json'));
    await withStudio({ projectsDir }, async (port) => {
      const unsafePath = await fetchJson(port, '/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderId: '../escape', name: 'Escape' }),
      });
      assertNamedError(unsafePath, 400, 'body.invalid');

      const unsafeLead = await fetchJson(port, '/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderId: '-bad', name: 'Bad' }),
      });
      assertNamedError(unsafeLead, 400, 'body.invalid');

      const duplicate = await fetchJson(port, '/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderId: 'existing_cut', name: 'Duplicate' }),
      });
      assertNamedError(duplicate, 409, 'project.exists');
      assert.equal(existsSync(join(projectsDir, 'escape')), false);
      assert.equal(existsSync(join(projectsDir, 'Duplicate')), false);

      const listed = await fetchJson(port, '/api/projects');
      assert.equal(listed.response.status, 200);
      assert.equal(listed.body.projects.length, 1);
      assert.equal(listed.body.projects[0].folderId, 'existing_cut');
      assert.equal(sha256File(join(projectsDir, 'existing_cut', 'project.json')), existingHash);

      const created = await fetchJson(port, '/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderId: 'fresh_home', name: 'Fresh home' }),
      });
      assert.equal(created.response.status, 201, JSON.stringify(created.body));
      assert.equal(created.body.project.sceneCount, 1);
      assert.equal(created.body.project.scenes[0].layers.length, 0);
      const reopened = loadProject(join(projectsDir, 'fresh_home'));
      assert.equal(reopened.ok, true);
      assert.equal(reopened.project.scenes.length, 1);
    });
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
  }
});

test('studio scene writes and blank project create persist across reopen', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-scenes-write-'));
  clearStudioProjectCache();
  try {
    await withStudio({ projectsDir }, async (port) => {
      const created = await fetchJson(port, '/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderId: 'blank_cut', name: 'Blank cut' }),
      });
      assert.equal(created.response.status, 201, JSON.stringify(created.body));
      assert.equal(created.body.project.sceneCount, 1);
      assert.equal(created.body.project.scenes[0].layers.length, 0);
      assert.equal(created.body.project.scenes[0].order, 0);

      const added = await postScene(port, 'blank_cut', 'scene-add', { name: 'Second' });
      assert.equal(added.response.status, 200, JSON.stringify(added.body));
      assert.equal(added.body.project.sceneCount, 2);

      const firstId = created.body.project.scenes[0].id;
      const dup = await postScene(port, 'blank_cut', 'scene-duplicate', { sceneId: firstId });
      assert.equal(dup.response.status, 200, JSON.stringify(dup.body));
      assert.equal(dup.body.project.sceneCount, 3);

      const ids = dup.body.project.scenes.map((scene) => scene.id);
      const reordered = await postScene(port, 'blank_cut', 'scene-reorder', { sceneIds: [ids[2], ids[0], ids[1]] });
      assert.equal(reordered.response.status, 200, JSON.stringify(reordered.body));
      assert.deepEqual(reordered.body.project.scenes.map((s) => s.id), [ids[2], ids[0], ids[1]]);

      const ordered = reordered.body.project.scenes.map((scene) => scene.id);
      assert.equal(await postScene(port, 'blank_cut', 'scene-delete', { sceneId: ordered[0] }).then((r) => r.response.status), 200);
      assert.equal(await postScene(port, 'blank_cut', 'scene-delete', { sceneId: ordered[2] }).then((r) => r.response.status), 200);
      const refused = await postScene(port, 'blank_cut', 'scene-delete', { sceneId: ordered[1] });
      assertNamedError(refused, 400, 'scene.last');
      assert.equal((await fetchJson(port, '/api/projects/blank_cut')).body.project.sceneCount, 1);
    });

    clearStudioProjectCache();
    const reopened = loadProject(join(projectsDir, 'blank_cut'));
    assert.equal(reopened.ok, true);
    assert.deepEqual(reopened.project.scenes.map((s) => s.scene.id), ['scn_001']);
    assert.deepEqual(reopened.project.scenes.map((_, i) => i), [0]);
    const handoff = JSON.parse(readFileSync(join(projectsDir, 'blank_cut', 'scenes', 'scn_002', 'handoff.json'), 'utf8'));
    assert.equal(handoff.schemaVersion, SUPPORTED_SCHEMA_VERSION);
    assert.equal(handoff.layers.length, 0);
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
  }
});

test('a scene request for another project folder does not change this project', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-scenes-scope-'));
  const outside = mkdtempSync(join(tmpdir(), 'studio-scenes-outside-'));
  clearStudioProjectCache();
  try {
    const projectA = savePilotProject(projectsDir, 'scene_a');
    savePilotProject(projectsDir, 'scene_b');
    const hashA = sha256File(join(projectA, 'project.json'));
    await withStudio({ projectsDir }, async (port) => {
      const paths = [
        `/api/projects/${encodeURIComponent('../scene_b')}/scenes/scene-add`,
        `/api/projects/${encodeURIComponent(outside)}/scenes/scene-add`,
      ];
      for (const path of paths) {
        const result = await fetchJson(port, path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        assertNamedError(result, 404, 'project.not-found');
      }
      assert.equal(sha256File(join(projectA, 'project.json')), hashA);
      const edited = await postScene(port, 'scene_b', 'scene-add', {});
      assert.equal(edited.response.status, 200, JSON.stringify(edited.body));
      assert.equal(sha256File(join(projectA, 'project.json')), hashA);
    });
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
    cleanup(outside);
  }
});

// Decision 0086: the studio draws with one hand.

/** Hash every file under a folder so "byte-identical" is checked on content and names. */
function folderDigest(dir) {
  const hash = createHash('sha256');
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const full = join(current, entry.name);
      hash.update(full.slice(dir.length));
      if (entry.isDirectory()) walk(full);
      else hash.update(readFileSync(full));
    }
  };
  walk(dir);
  return hash.digest('hex');
}

/** Encoder stand-in that keeps chosen export frames so they can be compared with preview frames. */
function frameCapture(wanted) {
  /** @type {Map<number, Uint8Array>} */
  const frames = new Map();
  return {
    frames,
    options: {
      ffmpegPath: process.execPath,
      ffprobePath: process.execPath,
      runEncoder: async ({ frames: iterator }) => {
        let index = 0;
        for (const frame of iterator) {
          if (wanted.includes(index)) frames.set(index, Uint8Array.from(frame));
          index += 1;
        }
        // The frames are all this test needs. Stopping here leaves the frozen snapshot to inspect.
        return { ok: false, errors: [{ code: 'test.captured', path: '/export', message: 'Frames captured.' }] };
      },
    },
  };
}

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const WANTED_FRAMES = [0, 1, 2, 3, 4, 6, 8, 10];

function handFolder() {
  const root = mkdtempSync(join(tmpdir(), 'studio-hand-'));
  const handDir = join(root, 'hand');
  mkdirSync(handDir);
  const hand = writeSyntheticHand(handDir);
  return { root, handDir, hand };
}

async function exportWith(projectsDir, projectId, hand) {
  const capture = frameCapture(WANTED_FRAMES);
  const result = await exportStudioProject(projectsDir, projectId, {
    snapshotId: 'studio_hand_cut',
    exportOptions: capture.options,
    hand,
  });
  return { result, frames: capture.frames };
}

test('a hand set in the studio hand folder is pinned in the export snapshot and drawn in it', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-hand-set-'));
  const { root, handDir, hand } = handFolder();
  clearStudioProjectCache();
  try {
    const projectDir = savePilotProject(projectsDir, 'hand_cut');
    const none = await exportWith(projectsDir, 'hand_cut', createHandStore({ handDir: join(root, 'absent') }));
    assert.equal(none.frames.size, WANTED_FRAMES.length);
    rmSync(join(projectDir, 'renders'), { recursive: true, force: true });
    const before = sha256File(join(projectDir, 'project.json'));

    const drawn = await exportWith(projectsDir, 'hand_cut', createHandStore({ handDir }));
    assert.equal(drawn.frames.size, WANTED_FRAMES.length);
    const snapshot = JSON.parse(readFileSync(join(projectDir, 'renders', 'studio_hand_cut', 'snapshot.json'), 'utf8'));
    assert.equal(snapshot.pen.id, hand.id);
    assert.equal(snapshot.pen.scale, 0.5);
    assert.equal(typeof snapshot.pen.shadowFile, 'string');
    assert.match(snapshot.pen.shadowSha256, /^[0-9a-f]{64}$/);
    assert.equal(sha256File(join(projectDir, 'project.json')), before, 'a hand never changes project.json');

    const differing = WANTED_FRAMES.filter((f) => sha(drawn.frames.get(f)) !== sha(none.frames.get(f)));
    assert.ok(differing.length > 0, 'the hand must change at least one drawing frame');
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
    cleanup(root);
  }
});

test('a preview frame shows the hand in the same place as that frame of the export', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-hand-same-'));
  const { root, handDir } = handFolder();
  clearStudioProjectCache();
  try {
    const projectDir = savePilotProject(projectsDir, 'hand_same');
    const store = createHandStore({ handDir });
    const project = loadProject(projectDir);
    assert.equal(project.ok, true);
    const exported = await exportWith(projectsDir, 'hand_same', store);
    assert.equal(exported.frames.size, WANTED_FRAMES.length);
    let withHand = 0;
    for (const frame of WANTED_FRAMES) {
      const preview = renderStudioPreviewFrame(/** @type {any} */ (project).project, frame, { hand: store });
      assert.equal(preview.ok, true);
      const full = exported.frames.get(frame);
      const shown = /** @type {any} */ (preview);
      const scaled = fitToExportSize({ width: shown.width, height: shown.height, data: shown.data }, 1920, 1080);
      assert.equal(sha(scaled.data), sha(full), `frame ${frame}`);
      const placeholder = renderStudioPreviewFrame(/** @type {any} */ (project).project, frame);
      if (/** @type {any} */ (preview).sha256 !== /** @type {any} */ (placeholder).sha256) withHand += 1;
    }
    assert.ok(withHand > 0, 'at least one previewed frame must differ from the placeholder marker');
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
    cleanup(root);
  }
});

test('with no hand set, preview and export frames match the placeholder output', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-hand-none-'));
  const empty = mkdtempSync(join(tmpdir(), 'studio-hand-empty-'));
  clearStudioProjectCache();
  try {
    const projectDir = savePilotProject(projectsDir, 'hand_none');
    const project = /** @type {any} */ (loadProject(projectDir)).project;
    const store = createHandStore({ handDir: empty });
    assert.deepEqual(store.describe().status, 'none');
    assert.match(store.describe().message, /No hand is set.*placeholder marker/);
    for (const frame of WANTED_FRAMES) {
      assert.equal(
        /** @type {any} */ (renderStudioPreviewFrame(project, frame, { hand: store })).sha256,
        /** @type {any} */ (renderStudioPreviewFrame(project, frame)).sha256,
      );
    }
    const viaStore = await exportWith(projectsDir, 'hand_none', store);
    rmSync(join(projectDir, 'renders'), { recursive: true, force: true });
    const plain = await exportWith(projectsDir, 'hand_none', null);
    for (const frame of WANTED_FRAMES) {
      assert.equal(sha(viaStore.frames.get(frame)), sha(plain.frames.get(frame)));
    }
    const snapshot = JSON.parse(readFileSync(join(projectDir, 'renders', 'studio_hand_cut', 'snapshot.json'), 'utf8'));
    assert.equal(snapshot.pen.id, 'placeholder-marker');
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
    cleanup(empty);
  }
});

test('a refused hand stops the export before it starts, shows the reason and changes nothing', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-hand-refused-'));
  const { root, handDir, hand } = handFolder();
  clearStudioProjectCache();
  try {
    // A tip layer with no red dot fails decision 0034's intake.
    writeFileSync(join(handDir, `${hand.id}-tip.png`), encodePng(new Uint8Array(hand.width * hand.height * 4), hand.width, hand.height));
    const projectDir = savePilotProject(projectsDir, 'hand_refused');
    const before = folderDigest(projectDir);
    const store = createHandStore({ handDir });
    assert.equal(store.describe().status, 'refused');

    const exported = await exportWith(projectsDir, 'hand_refused', store);
    assert.equal(exported.result.ok, false);
    assert.match(exported.result.errors[0].message, /synthetic-hand.*refused/);
    assert.match(exported.result.errors[0].message, /tip/i);
    assert.equal(existsSync(join(projectDir, 'renders')), false);
    assert.equal(folderDigest(projectDir), before);

    const preview = renderStudioPreviewFrame(/** @type {any} */ (loadProject(projectDir)).project, 2, { hand: store });
    assert.equal(preview.ok, false);

    await withStudio({ projectsDir, handDir }, async (port) => {
      const opened = await fetchJson(port, '/api/projects/hand_refused');
      assert.equal(opened.body.project.hand.status, 'refused');
      const result = await fetchJson(port, '/api/projects/hand_refused/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(result.response.status, 400);
      assert.match(result.body.errors[0].message, /refused/);
    });
    assert.equal(folderDigest(projectDir), before);
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
    cleanup(root);
  }
});

test('two hands in the folder are refused and the files are listed', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-hand-two-'));
  const { root, handDir, hand } = handFolder();
  clearStudioProjectCache();
  try {
    for (const role of ['arm', 'tip', 'shadow']) {
      writeFileSync(join(handDir, `other-hand-${role}.png`), readFileSync(join(handDir, `${hand.id}-${role}.png`)));
    }
    const projectDir = savePilotProject(projectsDir, 'hand_two');
    const before = folderDigest(projectDir);
    const store = createHandStore({ handDir });
    const resolved = store.resolve();
    assert.equal(resolved.ok, false);
    assert.equal(resolved.errors[0].code, 'hand.multiple');
    for (const name of ['other-hand-arm.png', `${hand.id}-arm.png`]) {
      assert.ok(resolved.errors[0].message.includes(name), resolved.errors[0].message);
    }
    const exported = await exportWith(projectsDir, 'hand_two', store);
    assert.equal(exported.result.ok, false);
    assert.equal(folderDigest(projectDir), before);
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
    cleanup(root);
  }
});

test('the hand is loaded once and reused across preview frames, and reloaded when its files change', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-hand-load-'));
  const { root, handDir, hand } = handFolder();
  clearStudioProjectCache();
  try {
    const project = /** @type {any} */ (loadProject(savePilotProject(projectsDir, 'hand_load'))).project;
    let loads = 0;
    const store = createHandStore({
      handDir,
      load: (path) => {
        loads += 1;
        return loadPenAsset(path);
      },
    });
    for (const frame of [0, 2, 4, 6, 8, 10]) {
      assert.equal(renderStudioPreviewFrame(project, frame, { hand: store }).ok, true);
    }
    assert.equal(loads, 1);
    const armPath = join(handDir, `${hand.id}-arm.png`);
    utimesSync(armPath, new Date(), new Date(Date.now() + 60000));
    assert.equal(renderStudioPreviewFrame(project, 0, { hand: store }).ok, true);
    assert.equal(loads, 1, 'a timestamp change alone keeps the loaded pixels');
    const pixels = Uint8Array.from(hand.arm);
    const pixel = (40 * hand.width + 20) * 4;
    pixels[pixel] = 30;
    writeFileSync(armPath, encodePng(pixels, hand.width, hand.height));
    assert.equal(renderStudioPreviewFrame(project, 0, { hand: store }).ok, true);
    assert.equal(loads, 2, 'changed pixels reload the hand');
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
    cleanup(root);
  }
});

test('STUDIO_HAND names a hand file the way STUDIO_PROJECTS_DIR names projects', () => {
  const named = resolveStudioConfig({ env: { STUDIO_HAND: '/somewhere/hand-right-marker-arm.png' } });
  assert.equal(named.handPath, '/somewhere/hand-right-marker-arm.png');
  assert.match(named.handDir.replace(/\\/g, '/'), /\/hand$/);
  assert.equal(resolveStudioConfig({ env: {} }).handPath, null);
  const missing = createHandStore({ handPath: join(tmpdir(), 'no-such-hand-arm.png'), handDir: tmpdir() }).resolve();
  assert.equal(missing.ok, false);
  assert.equal(missing.errors[0].code, 'hand.missing');
});

test('Deliver names the hand in use or says none is set', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-hand-deliver-'));
  const { root, handDir, hand } = handFolder();
  clearStudioProjectCache();
  try {
    savePilotProject(projectsDir, 'hand_deliver');
    await withStudio({ projectsDir, handDir }, async (port) => {
      const opened = await fetchJson(port, '/api/projects/hand_deliver');
      assert.deepEqual(
        { status: opened.body.project.hand.status, id: opened.body.project.hand.id },
        { status: 'set', id: hand.id },
      );
    });
    await withStudio({ projectsDir, handDir: join(root, 'absent') }, async (port) => {
      const opened = await fetchJson(port, '/api/projects/hand_deliver');
      assert.equal(opened.body.project.hand.status, 'none');
    });
  } finally {
    clearStudioProjectCache();
    cleanup(projectsDir);
    cleanup(root);
  }
});

test('a preview request resolves the hand once for pixels and progress', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-preview-hand-count-'));
  const base = createHandStore({ handDir: join(projectsDir, 'absent-hand') });
  let resolves = 0;
  const handStore = { ...base, resolve(size) { resolves++; return base.resolve(size); } };
  const studio = createStudioServer({ host: '127.0.0.1', port: 0, projectsDir, handStore });
  try {
    savePilotProject(projectsDir, 'count_cut', 40, false);
    const { port } = await studio.listen({ port: 0 });
    const miss = await fetch(`http://127.0.0.1:${port}/api/projects/count_cut/preview?frame=5&format=png&priority=playback`);
    assert.equal(miss.status, 204, 'an unprepared playback frame requests background work');
    assert.equal(miss.headers.get('X-Preview-Ready'), null);
    await fetch(`http://127.0.0.1:${port}/api/projects/count_cut/preview/close`, { method: 'POST' });
    const opened = await fetchJson(port, '/api/projects/count_cut');
    assert.equal(opened.response.status, 200);
    const deadline = Date.now() + 15000;
    let status;
    do {
      status = (await fetchJson(port, '/api/projects/count_cut/preview-status')).body;
      if (status.ready === status.total) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    } while (Date.now() < deadline);
    assert.equal(status.ready, status.total, 'all pictures are ready before measuring');
    resolves = 0;
    const hit = await fetch(`http://127.0.0.1:${port}/api/projects/count_cut/preview?frame=5&format=png&priority=playback`);
    assert.equal(hit.status, 200);
    assert.ok((await hit.arrayBuffer()).byteLength > 0);
    assert.equal(hit.headers.get('X-Preview-Ready'), null, 'playback does not scan global progress');
    assert.equal(hit.headers.get('X-Preview-Total'), null);
    assert.equal(resolves, 1, 'cached pixels use one hand resolution');
    resolves = 0;
    const polled = (await fetchJson(port, '/api/projects/count_cut/preview-status')).body;
    assert.equal(polled.ready, status.total, 'the status poll remains authoritative');
    assert.equal(polled.total, status.total);
    assert.equal(resolves, 1, 'a status poll resolves the hand once');
    resolves = 0;
    const inspected = await fetch(`http://127.0.0.1:${port}/api/projects/count_cut/preview?frame=5&format=rgba&scene=scn_a`);
    assert.equal(inspected.status, 200);
    await inspected.arrayBuffer();
    assert.equal(resolves, 1, 'foreground pixels and progress share one hand resolution');
    assert.equal(inspected.headers.get('X-Preview-Ready'), String(polled.ready));
    assert.equal(inspected.headers.get('X-Preview-Total'), String(polled.total));
  } finally { await studio.close(); clearStudioProjectCache(); cleanup(projectsDir); }
});
