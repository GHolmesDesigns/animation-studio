// @ts-check
// Studio edit history (C134). Every successful studio write can be undone and
// redone. The clock is injected. These tests never call a real model.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene, TICKS_PER_FRAME, TICKS_PER_SECOND } from '../scene/index.js';
import { decodePng } from '../scene/png-decode.js';
import { solidRgba, buildRgbaPsd } from '../scene/testing/psd-rgba-build.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { loadProject, ProjectSession, remasterScene } from '../project/index.js';
import { resolveBinary, runBinary } from '../project/export-ffmpeg.js';
import { createStudioServer } from './http.js';
import { hashStudioProjectState, HISTORY_KEEP_TICKS, HISTORY_STEP_CAP } from './history.js';
import { clearStudioProjectCache } from './projects.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LINE_ART = join(ROOT, 'fixtures', 'numbered-layers', 'cells', '001');
const PREPARED = join(ROOT, 'fixtures', 'prepared-scene');
const PSD_FIXTURE = join(ROOT, 'fixtures', 'psd', 'studio-two-groups.psd');
const WORDS_DOC = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'excerpt-words', 'words.json'), 'utf8'));
const RECORDED = join(ROOT, 'fixtures', 'speech', 'whisper-filter.jsonl');
const PHRASES = /** @type {const} */ ({
  scn_003: 'The work outgrew the tools',
  scn_004: 'So, I built my way out',
  scn_005: 'The problem was neither one',
});

const cleanup = (/** @type {string} */ dir) => rmSync(dir, { recursive: true, force: true });

test('history measures age with an injected clock and does not read the wall clock', () => {
  const source = readFileSync(fileURLToPath(new URL('./history.js', import.meta.url)), 'utf8');
  assert.equal(source.includes('Date.now'), false);
  assert.equal(source.includes('new Date'), false);
  assert.equal(HISTORY_STEP_CAP, 100);
  assert.equal(HISTORY_KEEP_TICKS, 24 * 60 * 60 * TICKS_PER_SECOND);
});

/**
 * Every file except the history log, so undo and redo can be compared
 * byte for byte with the project as it was before and after a write.
 * @param {string} dir
 */
function hashProjectFolder(dir) {
  /** @type {string[]} */
  const files = [];
  const walk = (/** @type {string} */ current) => {
    for (const name of readdirSync(current).sort()) {
      const abs = join(current, name);
      const rel = relative(dir, abs).replaceAll('\\', '/');
      if (rel === 'history' || rel.startsWith('history/')) continue;
      if (statSync(abs).isDirectory()) walk(abs);
      else files.push(rel);
    }
  };
  if (existsSync(dir)) walk(dir);
  const hash = createHash('sha256');
  for (const rel of files.sort()) {
    hash.update(rel);
    hash.update('\0');
    hash.update(readFileSync(join(dir, ...rel.split('/'))));
    hash.update('\0');
  }
  return hash.digest('hex');
}

/**
 * @param {string} dir
 */
function fingerprintAll(dir) {
  /** @type {string[]} */
  const rows = [];
  const walk = (/** @type {string} */ current, /** @type {string} */ prefix) => {
    for (const name of readdirSync(current).sort()) {
      const abs = join(current, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (statSync(abs).isDirectory()) {
        rows.push(`dir ${rel}`);
        walk(abs, rel);
      } else {
        rows.push(`file ${rel} ${createHash('sha256').update(readFileSync(abs)).digest('hex')}`);
      }
    }
  };
  walk(dir, '');
  return rows.join('\n');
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
 * @param {unknown} [body]
 */
function postJson(port, path, body) {
  return fetchJson(port, path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/**
 * @param {number} port
 * @param {string} path
 * @param {Buffer | string} body
 * @param {Record<string, string>} [headers]
 */
function postRaw(port, path, body, headers = {}) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(body);
  return new Promise((resolve, reject) => {
    const req = httpRequest({
      hostname: '127.0.0.1',
      port,
      path,
      method: 'POST',
      headers: { 'Content-Length': String(payload.length), ...headers },
    }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode ?? 0,
          raw: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

/**
 * @param {number} port
 * @param {string} folderId
 */
function historyOf(port, folderId) {
  return fetchJson(port, `/api/projects/${folderId}/history`);
}

/**
 * @param {number} port
 * @param {string} folderId
 * @param {'undo' | 'redo'} direction
 */
function step(port, folderId, direction) {
  return postJson(port, `/api/projects/${folderId}/history/${direction}`);
}

/**
 * @param {string} projectsDir
 * @param {() => number} nowTicks
 * @param {import('./narration.js').SpeechOptions['runFilter']} [runFilter]
 * @param {(port: number) => Promise<void>} run
 */
async function withStudio(projectsDir, nowTicks, run, runFilter) {
  clearStudioProjectCache();
  const scratch = mkdtempSync(join(tmpdir(), 'studio-history-model-'));
  const model = join(scratch, 'ggml-base.en.bin');
  writeFileSync(model, 'not-a-real-model');
  const studio = createStudioServer({
    host: '127.0.0.1',
    port: 0,
    projectsDir,
    nowTicks,
    speech: {
      env: { WHISPER_MODEL: model },
      runFilter: runFilter ?? ((request) => {
        void request;
        return { ok: true, output: readFileSync(RECORDED, 'utf8') };
      }),
    },
  });
  const { port } = await studio.listen({ port: 0 });
  try {
    await run(port);
  } finally {
    await studio.close();
    clearStudioProjectCache();
    cleanup(scratch);
  }
}

/**
 * @param {string} parent
 * @param {string} sceneId
 * @param {string} name
 */
function writeMarkedScene(parent, sceneId, name) {
  const dir = join(parent, sceneId);
  mkdirSync(join(dir, 'layers'), { recursive: true });
  const w = 320;
  const h = 180;
  const layerW = 80;
  const layerH = 60;
  const ink = new Uint8Array(w * h * 4);
  const layerInk = new Uint8Array(layerW * layerH * 4);
  writeFileSync(join(dir, 'reference.png'), encodePng(ink, w, h));
  writeFileSync(join(dir, 'layers', 'head.png'), encodePng(layerInk, layerW, layerH));
  writeFileSync(join(dir, 'layers', 'torso.png'), encodePng(layerInk, layerW, layerH));
  const handoff = {
    schemaVersion: 1,
    sceneId,
    name,
    canvas: { width: w, height: h },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: [
      {
        id: 'lyr_head',
        name: '01-head',
        file: 'layers/head.png',
        bounds: { x: 40, y: 40, width: layerW, height: layerH },
      },
      {
        id: 'lyr_torso',
        name: '02-torso',
        file: 'layers/torso.png',
        bounds: { x: 140, y: 50, width: layerW, height: layerH },
      },
    ],
    paths: [{
      id: 'pth_head',
      layerId: 'lyr_head',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: [[50, 50], [90, 70]],
    }],
    drawOrder: ['pth_head'],
  };
  writeFileSync(join(dir, 'handoff.json'), JSON.stringify(handoff));
  const imported = importPreparedScene(dir);
  assert.equal(imported.ok, true, JSON.stringify(imported.ok ? null : imported.errors));
  if (!imported.ok) throw new Error('scene');
  return imported.scene;
}

/**
 * @param {import('../scene/import-prepared-scene.js').Scene} scene
 */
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
    reviewedRegions: [{ id: 'reg_checked', note: 'Checked.' }],
    revision: 1,
  });
}

/**
 * Two approved scenes, narration, and one word. Not written through the studio API,
 * so the folder starts with an empty history.
 * @param {string} projectsDir
 * @param {string} folderId
 */
function savePilot(projectsDir, folderId) {
  const root = mkdtempSync(join(tmpdir(), 'studio-history-src-'));
  try {
    const sceneA = remasterScene(writeMarkedScene(root, 'src_a', 'Scene 1'), 'scn_a', 'Scene 1');
    const sceneB = remasterScene(writeMarkedScene(root, 'src_b', 'Scene 2'), 'scn_b', 'Scene 2');
    const projectDir = join(projectsDir, folderId);
    mkdirSync(projectDir, { recursive: true });
    const session = new ProjectSession();
    assert.equal(session.create('prj_history', folderId, [
      { scene: sceneA, approval: approve(sceneA) },
      { scene: sceneB, approval: approve(sceneB) },
    ]).ok, true);
    const wav = join(root, 'vo.wav');
    writeFileSync(wav, buildPcmWav({ durationTicks: 40 * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }));
    assert.equal(session.importNarration(wav).ok, true);
    const words = join(root, 'words.json');
    writeFileSync(words, JSON.stringify({
      narrationSha256: session.project?.narration?.sha256,
      engine: 'fixture-aligner',
      model: 'hand-timed',
      words: [{ text: 'mark', startSeconds: 0, endSeconds: 0.2 }],
    }));
    assert.equal(session.importNarrationWords(words).ok, true);
    assert.equal(session.setSceneCue('scn_a', 0).ok, true);
    assert.equal(session.setSceneHold('scn_a', TICKS_PER_FRAME).ok, true);
    assert.equal(session.setSceneCue('scn_b', 15 * TICKS_PER_FRAME).ok, true);
    assert.equal(session.setObjectCue('scn_b', 'lyr_head', 0).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    return projectDir;
  } finally {
    cleanup(root);
  }
}

/**
 * @param {string} projectsDir
 * @param {string} folderId
 */
function saveReuseProject(projectsDir, folderId) {
  const root = mkdtempSync(join(tmpdir(), 'studio-history-reuse-'));
  try {
    const first = remasterScene(writeMarkedScene(root, 'src_1', 'Scene 1'), 'scn_001', 'Scene 1');
    const second = remasterScene(writeMarkedScene(root, 'src_2', 'Scene 2'), 'scn_002', 'Scene 2');
    const projectDir = join(projectsDir, folderId);
    mkdirSync(projectDir, { recursive: true });
    const session = new ProjectSession();
    assert.equal(session.create('prj_reuse', 'Reuse', [
      { scene: first, approval: approve(first) },
      { scene: second, approval: approve(second) },
    ]).ok, true);
    assert.equal(session.setObjectCue('scn_002', 'lyr_head', TICKS_PER_FRAME).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    return projectDir;
  } finally {
    cleanup(root);
  }
}

/**
 * @param {number} port
 * @param {string} folderId
 */
async function createBlank(port, folderId) {
  const created = await postJson(port, '/api/projects', { folderId, name: folderId });
  assert.equal(created.response.status, 201, JSON.stringify(created.body));
  return created.body.project;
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
 * @param {string} dir
 * @param {() => Promise<unknown>} write
 * @param {{ label: string, added: number }} expected
 */
async function roundTrip(port, folderId, dir, write, expected) {
  const before = hashProjectFolder(dir);
  const prior = await historyOf(port, folderId);
  assert.equal(prior.response.status, 200, JSON.stringify(prior.body));
  await write();
  const listed = await historyOf(port, folderId);
  assert.equal(listed.response.status, 200, JSON.stringify(listed.body));
  assert.equal(listed.body.undoCount, prior.body.undoCount + expected.added, expected.label);
  assert.equal(listed.body.undoLabel, expected.label);
  assert.equal(listed.body.redoCount, 0, 'a new write clears redo');
  const after = hashProjectFolder(dir);
  assert.notEqual(after, before, `${expected.label} changed the project`);

  for (let i = 0; i < expected.added; i += 1) {
    const undone = await step(port, folderId, 'undo');
    assert.equal(undone.response.status, 200, JSON.stringify(undone.body));
    if (i === 0) assert.equal(undone.body.label, expected.label);
  }
  assert.equal(hashProjectFolder(dir), before, `undo ${expected.label}`);

  for (let i = 0; i < expected.added; i += 1) {
    const redone = await step(port, folderId, 'redo');
    assert.equal(redone.response.status, 200, JSON.stringify(redone.body));
  }
  assert.equal(hashProjectFolder(dir), after, `redo ${expected.label}`);
}

test('each studio write route undoes and redoes to the same project bytes', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-routes-'));
  const ticks = { value: 10 };
  try {
    await withStudio(projectsDir, () => ticks.value, async (port) => {
      /** @type {Array<{ name: string, label: string, added: number, run: () => Promise<void> }>} */
      const cases = [
        {
          name: 'timing pathless layer visibility',
          label: 'Set start for 02-torso',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'timing_visible');
            await roundTrip(port, 'timing_visible', dir, async () => {
              const result = await postJson(port, '/api/projects/timing_visible/timing/object-visible-from', {
                sceneId: 'scn_a', layerId: 'lyr_torso', visibleFromTicks: TICKS_PER_FRAME,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
              const cue = result.body.project.scenes[0].objectCues.find((row) => row.layerId === 'lyr_torso');
              assert.equal(cue.visibleFromTicks, TICKS_PER_FRAME);
            }, { label: 'Set start for 02-torso', added: 1 });
          },
        },
        {
          name: 'timing scene-phrase',
          label: 'Set opening words for Scene 2',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'timing_phrase');
            await roundTrip(port, 'timing_phrase', dir, async () => {
              const result = await postJson(port, '/api/projects/timing_phrase/timing/scene-phrase', {
                sceneId: 'scn_b', phrase: 'A synthetic opening',
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
              assert.equal(result.body.project.scenes[1].phrase, 'A synthetic opening');
            }, { label: 'Set opening words for Scene 2', added: 1 });
          },
        },
        {
          name: 'timing scene-cue',
          label: 'Set start for Scene 2',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'timing_cue');
            await roundTrip(port, 'timing_cue', dir, async () => {
              const result = await postJson(port, '/api/projects/timing_cue/timing/scene-cue', {
                sceneId: 'scn_b',
                cueTicks: 20 * TICKS_PER_FRAME,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Set start for Scene 2', added: 1 });
          },
        },
        {
          name: 'timing scene-hold',
          label: 'Set pause at the end for Scene 1',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'timing_hold');
            await roundTrip(port, 'timing_hold', dir, async () => {
              const result = await postJson(port, '/api/projects/timing_hold/timing/scene-hold', {
                sceneId: 'scn_a',
                holdTicks: 2 * TICKS_PER_FRAME,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Set pause at the end for Scene 1', added: 1 });
          },
        },
        {
          name: 'timing object-cue',
          label: 'Set start for 01-head',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'timing_object');
            await roundTrip(port, 'timing_object', dir, async () => {
              const result = await postJson(port, '/api/projects/timing_object/timing/object-cue', {
                sceneId: 'scn_b',
                layerId: 'lyr_head',
                cueTicks: TICKS_PER_FRAME,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Set start for 01-head', added: 1 });
          },
        },
        {
          name: 'timing object-duration',
          label: 'Set drawing time for 01-head',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'timing_duration');
            await roundTrip(port, 'timing_duration', dir, async () => {
              const result = await postJson(port, '/api/projects/timing_duration/timing/object-duration', {
                sceneId: 'scn_a',
                layerId: 'lyr_head',
                durationTicks: 40,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Set drawing time for 01-head', added: 1 });
          },
        },
        {
          name: 'timing object-anchor',
          label: 'Set start on word for 01-head',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'timing_anchor');
            await roundTrip(port, 'timing_anchor', dir, async () => {
              const result = await postJson(port, '/api/projects/timing_anchor/timing/object-anchor', {
                sceneId: 'scn_a',
                layerId: 'lyr_head',
                wordIndex: 0,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Set start on word for 01-head', added: 1 });
          },
        },
        {
          name: 'layer stack-order',
          label: 'Reorder layers in Scene 1',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'layer_stack');
            await roundTrip(port, 'layer_stack', dir, async () => {
              const result = await postJson(port, '/api/projects/layer_stack/layers/stack-order', {
                sceneId: 'scn_a',
                layerIds: ['lyr_torso', 'lyr_head'],
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Reorder layers in Scene 1', added: 1 });
          },
        },
        {
          name: 'layer hidden',
          label: 'Hide layer 01-head',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'layer_hide');
            await roundTrip(port, 'layer_hide', dir, async () => {
              const result = await postJson(port, '/api/projects/layer_hide/layers/layer-hidden', {
                sceneId: 'scn_a',
                layerId: 'lyr_head',
                hidden: true,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Hide layer 01-head', added: 1 });
          },
        },
        {
          name: 'layer lock',
          label: 'Lock layer 01-head',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'layer_lock');
            await roundTrip(port, 'layer_lock', dir, async () => {
              const result = await postJson(port, '/api/projects/layer_lock/layers/layer-lock', {
                sceneId: 'scn_a',
                layerId: 'lyr_head',
                locked: true,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Lock layer 01-head', added: 1 });
          },
        },
        {
          name: 'translate',
          label: 'Move layer 01-head',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'translate');
            await roundTrip(port, 'translate', dir, async () => {
              const result = await postJson(port, '/api/projects/translate/layers/layer-translate', {
                sceneId: 'scn_a',
                layerId: 'lyr_head',
                offsetX: 12,
                offsetY: -4,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Move layer 01-head', added: 1 });
          },
        },
        {
          name: 'layer opacity',
          label: 'Set opacity for 01-head',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'layer_opacity');
            await roundTrip(port, 'layer_opacity', dir, async () => {
              const result = await postJson(port, '/api/projects/layer_opacity/layers/layer-opacity', {
                sceneId: 'scn_a',
                layerId: 'lyr_head',
                opacity: 50,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Set opacity for 01-head', added: 1 });
          },
        },
        {
          name: 'layer flip',
          label: 'Flip layer 01-head',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'layer_flip');
            await roundTrip(port, 'layer_flip', dir, async () => {
              const result = await postJson(port, '/api/projects/layer_flip/layers/layer-flip', {
                sceneId: 'scn_a',
                layerId: 'lyr_head',
                flipX: true,
                flipY: false,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Flip layer 01-head', added: 1 });
          },
        },
        {
          name: 'layer scale rotate',
          label: 'Scale and rotate 01-head',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'layer_scale');
            await roundTrip(port, 'layer_scale', dir, async () => {
              const result = await postJson(port, '/api/projects/layer_scale/layers/layer-scale-rotate', {
                sceneId: 'scn_a',
                layerId: 'lyr_head',
                scaleX: 1.25,
                scaleY: 1.25,
                rotationDeg: 15,
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Scale and rotate 01-head', added: 1 });
          },
        },
        {
          name: 'scene add',
          label: 'Add scene Scene 3',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'scene_add');
            await roundTrip(port, 'scene_add', dir, async () => {
              const result = await postJson(port, '/api/projects/scene_add/scenes/scene-add', {
                name: 'Scene 3',
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Add scene Scene 3', added: 1 });
          },
        },
        {
          name: 'scene duplicate',
          label: 'Duplicate scene Scene 1',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'scene_dup');
            await roundTrip(port, 'scene_dup', dir, async () => {
              const result = await postJson(port, '/api/projects/scene_dup/scenes/scene-duplicate', {
                sceneId: 'scn_a',
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Duplicate scene Scene 1', added: 1 });
          },
        },
        {
          name: 'scene delete',
          label: 'Delete scene Scene 2',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'scene_del');
            await roundTrip(port, 'scene_del', dir, async () => {
              const result = await postJson(port, '/api/projects/scene_del/scenes/scene-delete', {
                sceneId: 'scn_b',
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Delete scene Scene 2', added: 1 });
          },
        },
        {
          name: 'scene reorder',
          label: 'Reorder scenes',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'scene_order');
            await roundTrip(port, 'scene_order', dir, async () => {
              const result = await postJson(port, '/api/projects/scene_order/scenes/scene-reorder', {
                sceneIds: ['scn_b', 'scn_a'],
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Reorder scenes', added: 1 });
          },
        },
        {
          name: 'place scenes',
          label: 'Place scenes one after another',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'scene_place');
            const overlap = await postJson(port, '/api/projects/scene_place/timing/scene-cue', {
              sceneId: 'scn_b', cueTicks: 0,
            });
            assert.equal(overlap.response.status, 200, JSON.stringify(overlap.body));
            await roundTrip(port, 'scene_place', dir, async () => {
              const result = await postJson(port, '/api/projects/scene_place/scenes/scene-place', {});
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
              assert.equal(result.body.project.sceneSequenceIssue, null);
              assert.equal(result.body.project.scenes[1].cueTicks, result.body.project.scenes[0].durationTicks);
            }, { label: 'Place scenes one after another', added: 1 });
          },
        },
        {
          name: 'PSD import',
          label: 'Import PSD into Scene 1',
          added: 1,
          run: async () => {
            await createBlank(port, 'psd_cut');
            const uploaded = await uploadPsd(port, 'psd_cut', readFileSync(PSD_FIXTURE));
            assert.equal(uploaded.response.status, 201, JSON.stringify(uploaded.body));
            const dir = join(projectsDir, 'psd_cut');
            await roundTrip(port, 'psd_cut', dir, async () => {
              const result = await postJson(port, '/api/projects/psd_cut/scenes/scene-import-psd', {
                sceneId: 'scn_001',
                uploadId: uploaded.body.uploadId,
                group: 'Opening',
              });
              assert.equal(result.response.status, 200, JSON.stringify(result.body));
            }, { label: 'Import PSD into Scene 1', added: 1 });
          },
        },
        {
          name: 'trace',
          label: 'Trace scene Scene 1',
          added: 1,
          run: async () => {
            await createBlank(port, 'trace_cut');
            const uploaded = await uploadPsd(port, 'trace_cut', drawableTracePsd());
            assert.equal(uploaded.response.status, 201, JSON.stringify(uploaded.body));
            const imported = await postJson(port, '/api/projects/trace_cut/scenes/scene-import-psd', {
              sceneId: 'scn_001',
              uploadId: uploaded.body.uploadId,
              group: 'Scene',
            });
            assert.equal(imported.response.status, 200, JSON.stringify(imported.body));
            const dir = join(projectsDir, 'trace_cut');
            await roundTrip(port, 'trace_cut', dir, async () => {
              const response = await fetch(`http://127.0.0.1:${port}/api/projects/trace_cut/scenes/scene-trace`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ sceneId: 'scn_001' }),
              });
              const text = await response.text();
              const events = text.split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line));
              const done = events.find((event) => event.type === 'done');
              assert.equal(response.status, 200, text);
              assert.equal(done?.ok, true, text);
              assert.equal(done?.unchanged, false, text);
            }, { label: 'Trace scene Scene 1', added: 1 });
          },
        },
        {
          name: 'narration',
          label: 'Add narration words',
          added: 2,
          run: async () => {
            const dir = savePilot(projectsDir, 'narr_cut');
            const session = new ProjectSession();
            assert.equal(session.open(dir).ok, true);
            session.project && assert.ok(session.project);
            const cleared = new ProjectSession();
            const scene = session.project?.scenes[0]?.scene;
            assert.ok(scene);
            assert.equal(cleared.create('prj_narr', 'Narration', [{ scene, approval: approve(scene) }]).ok, true);
            assert.equal(cleared.save(dir).ok, true);
            const wav = buildPcmWav({ durationTicks: 9 * TICKS_PER_SECOND, sampleRate: 44100, channels: 1 });
            await roundTrip(port, 'narr_cut', dir, async () => {
              const posted = await postRaw(port, '/api/projects/narr_cut/narration', wav, {
                'Content-Type': 'audio/wav',
              });
              assert.equal(posted.status, 200, posted.raw);
              const events = posted.raw.split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line));
              assert.equal(events.at(-1)?.transcription?.ok, true, posted.raw);
            }, { label: 'Add narration words', added: 2 });
          },
        },
        {
          name: 'narration words',
          label: 'Add narration words',
          added: 1,
          run: async () => {
            const dir = savePilot(projectsDir, 'words_cut');
            await roundTrip(port, 'words_cut', dir, async () => {
              const session = new ProjectSession();
              assert.equal(session.open(dir).ok, true);
              const sha = session.project?.narration?.sha256;
              const posted = await postRaw(
                port,
                '/api/projects/words_cut/narration/words',
                JSON.stringify({
                  narrationSha256: sha,
                  engine: 'fixture-aligner',
                  model: 'hand-timed',
                  words: [{ text: 'later', startSeconds: 0.4, endSeconds: 0.6 }],
                }),
                { 'Content-Type': 'application/json' },
              );
              assert.equal(posted.status, 200, posted.raw);
            }, { label: 'Add narration words', added: 1 });
          },
        },
        {
          name: 'time to narration',
          label: 'Time scenes to narration',
          added: 1,
          run: async () => {
            const dir = saveTimedProject(projectsDir, 'time_cut');
            await roundTrip(port, 'time_cut', dir, async () => {
              const response = await fetch(`http://127.0.0.1:${port}/api/projects/time_cut/time-to-narration`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  scenes: Object.entries(PHRASES).map(([sceneId, phrase]) => ({ sceneId, phrase })),
                }),
              });
              const text = await response.text();
              const events = text.split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line));
              assert.equal(response.status, 200, text);
              assert.equal(events.at(-1)?.ok, true, text);
            }, { label: 'Time scenes to narration', added: 1 });
          },
        },
      ];

      for (const entry of cases) {
        await entry.run();
      }
    });
  } finally {
    cleanup(projectsDir);
  }
});

/**
 * @param {string} projectsDir
 * @param {string} folderId
 */
function saveTimedProject(projectsDir, folderId) {
  const projectDir = join(projectsDir, folderId);
  const staging = mkdtempSync(join(tmpdir(), 'studio-history-time-'));
  try {
    const imported = importPreparedScene(PREPARED);
    assert.equal(imported.ok, true, JSON.stringify(imported.ok ? null : imported.errors));
    if (!imported.ok) throw new Error('fixture');
    const session = new ProjectSession();
    assert.equal(session.create('prj_time', 'Time', [
      { scene: remasterScene(imported.scene, 'scn_003', 'Scene 003') },
      { scene: remasterScene(imported.scene, 'scn_004', 'Scene 004') },
      { scene: remasterScene(imported.scene, 'scn_005', 'Scene 005') },
    ]).ok, true);
    const lastEnd = Math.max(...WORDS_DOC.words.map((/** @type {{ endSeconds: number }} */ word) => word.endSeconds));
    const wav = join(staging, 'voice.wav');
    writeFileSync(wav, buildPcmWav({
      durationTicks: Math.ceil(lastEnd + 1) * TICKS_PER_SECOND,
      sampleRate: 44100,
      channels: 1,
    }));
    assert.equal(session.importNarration(wav).ok, true);
    assert.ok(session.project?.narration);
    writeFileSync(join(staging, 'words.json'), `${JSON.stringify({
      narrationSha256: session.project.narration.sha256,
      engine: WORDS_DOC.engine,
      model: WORDS_DOC.model,
      words: WORDS_DOC.words,
    })}\n`);
    assert.equal(session.importNarrationWords(join(staging, 'words.json')).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    return projectDir;
  } finally {
    cleanup(staging);
  }
}

test('undo of a scene delete restores layers, paths and cues after a later add reuses the scene id', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-reuse-'));
  try {
    const dir = saveReuseProject(projectsDir, 'reuse');
    const handoffPath = join(dir, 'scenes', 'scn_002', 'handoff.json');
    const originalHandoff = readFileSync(handoffPath);
    const originalHash = createHash('sha256').update(originalHandoff).digest('hex');
    const opened = loadProject(dir);
    assert.equal(opened.ok, true);
    if (!opened.ok) return;
    const scene = opened.project.scenes.find((entry) => entry.scene.id === 'scn_002');
    assert.ok(scene);
    const expected = {
      layers: scene.scene.layers.map((layer) => layer.id),
      paths: scene.scene.paths.map((path) => ({
        id: path.id,
        points: path.points.map((pt) => [pt[0], pt[1]]),
      })),
      cues: scene.objectCues.map((cue) => ({ layerId: cue.layerId, cueTicks: cue.cueTicks })),
    };
    assert.ok(expected.layers.includes('lyr_head'));
    assert.ok(expected.paths.length > 0);
    assert.equal(expected.cues[0]?.cueTicks, TICKS_PER_FRAME);

    await withStudio(projectsDir, () => 50, async (port) => {
      const deleted = await postJson(port, '/api/projects/reuse/scenes/scene-delete', { sceneId: 'scn_002' });
      assert.equal(deleted.response.status, 200, JSON.stringify(deleted.body));
      const added = await postJson(port, '/api/projects/reuse/scenes/scene-add', { name: 'Replacement' });
      assert.equal(added.response.status, 200, JSON.stringify(added.body));
      const replacement = added.body.project.scenes.find((/** @type {{ name: string }} */ item) => item.name === 'Replacement');
      assert.equal(replacement?.id, 'scn_002');
      const overwritten = createHash('sha256').update(readFileSync(handoffPath)).digest('hex');
      assert.notEqual(overwritten, originalHash);
      const blobs = readdirSync(join(dir, 'history', 'blobs'));
      assert.ok(blobs.includes(originalHash), 'the deleted scene handoff is kept by SHA-256');
      assert.equal(
        createHash('sha256').update(readFileSync(join(dir, 'history', 'blobs', originalHash))).digest('hex'),
        originalHash,
      );

      const undoAdd = await step(port, 'reuse', 'undo');
      assert.equal(undoAdd.response.status, 200, JSON.stringify(undoAdd.body));
      assert.equal(undoAdd.body.label, 'Add scene Replacement');
      const undoDelete = await step(port, 'reuse', 'undo');
      assert.equal(undoDelete.response.status, 200, JSON.stringify(undoDelete.body));
      assert.equal(undoDelete.body.label, 'Delete scene Scene 2');
    });

    clearStudioProjectCache();
    const restored = loadProject(dir);
    assert.equal(restored.ok, true, JSON.stringify(restored.ok ? null : restored.errors));
    if (!restored.ok) return;
    const back = restored.project.scenes.find((entry) => entry.scene.id === 'scn_002');
    assert.ok(back);
    assert.deepEqual(back.scene.layers.map((layer) => layer.id), expected.layers);
    assert.deepEqual(back.scene.paths.map((path) => ({
      id: path.id,
      points: path.points.map((pt) => [pt[0], pt[1]]),
    })), expected.paths);
    assert.deepEqual(back.objectCues.map((cue) => ({
      layerId: cue.layerId,
      cueTicks: cue.cueTicks,
    })), expected.cues);
    assert.equal(createHash('sha256').update(readFileSync(handoffPath)).digest('hex'), originalHash);
  } finally {
    cleanup(projectsDir);
  }
});

test('music upload, level, removal, reload, and history restore the project soundtrack', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-music-'));
  try {
    const dir = savePilot(projectsDir, 'music');
    const before = hashProjectFolder(dir);
    const track = buildPcmWav({ durationTicks: 5 * TICKS_PER_SECOND, sampleRate: 44100, channels: 2 });
    await withStudio(projectsDir, () => 80, async (port) => {
      const invalid = await postRaw(port, '/api/projects/music/music', Buffer.from('not audio'), {
        'content-type': 'audio/wav', 'x-file-name': 'music.wav',
      });
      assert.equal(invalid.status, 400);
      assert.equal(hashProjectFolder(dir), before, 'refusing a bad upload must leave the project byte-identical');

      const added = await postRaw(port, '/api/projects/music/music', track, {
        'content-type': 'audio/wav', 'x-file-name': 'brightwell-theme.wav',
      });
      assert.equal(added.status, 200, added.raw);
      const addedBody = JSON.parse(added.raw);
      assert.equal(addedBody.project.music.status, 'present');
      assert.equal(addedBody.project.music.gainDb, -18);
      assert.equal(existsSync(join(dir, 'music', 'brightwell-theme.wav')), true);
      const audio = await fetch(`http://127.0.0.1:${port}/api/projects/music/music/audio`);
      assert.equal(audio.status, 200);
      assert.deepEqual(Buffer.from(await audio.arrayBuffer()), track);

      const sourceWav = join(projectsDir, 'music-source.wav');
      const mp3Path = join(projectsDir, 'music-source.mp3');
      writeFileSync(sourceWav, track);
      const ffmpeg = resolveBinary('ffmpeg');
      assert.ok(ffmpeg);
      const encoded = await runBinary(ffmpeg, ['-nostdin', '-y', '-v', 'error', '-i', sourceWav, '-codec:a', 'libmp3lame', '-q:a', '9', mp3Path]);
      assert.equal(encoded.ok, true, JSON.stringify(encoded.errors));
      const replaced = await postRaw(port, '/api/projects/music/music', readFileSync(mp3Path), {
        'content-type': 'audio/mpeg', 'x-file-name': 'brightwell-theme.mp3',
      });
      assert.equal(replaced.status, 200, replaced.raw);
      assert.equal(JSON.parse(replaced.raw).project.music.file, 'music/brightwell-theme.wav');
      assert.equal(readFileSync(join(dir, 'music', 'brightwell-theme.wav')).subarray(0, 4).toString(), 'RIFF');

      const level = await postJson(port, '/api/projects/music/music/level', { gainDb: -24 });
      assert.equal(level.response.status, 200, JSON.stringify(level.body));
      assert.equal(level.body.project.music.gainDb, -24);
      const undoneLevel = await step(port, 'music', 'undo');
      assert.equal(undoneLevel.response.status, 200, JSON.stringify(undoneLevel.body));
      assert.equal(undoneLevel.body.project.music.gainDb, -18);
      const redoneLevel = await step(port, 'music', 'redo');
      assert.equal(redoneLevel.response.status, 200, JSON.stringify(redoneLevel.body));
      assert.equal(redoneLevel.body.project.music.gainDb, -24);

      const removed = await fetchJson(port, '/api/projects/music/music', { method: 'DELETE' });
      assert.equal(removed.response.status, 200, JSON.stringify(removed.body));
      assert.equal(removed.body.project.music.status, 'missing');
      assert.equal(existsSync(join(dir, 'music')), false);
      const undoneRemove = await step(port, 'music', 'undo');
      assert.equal(undoneRemove.response.status, 200, JSON.stringify(undoneRemove.body));
      assert.equal(undoneRemove.body.project.music.gainDb, -24);
      assert.equal(existsSync(join(dir, 'music', 'brightwell-theme.wav')), true);
      const redoneRemove = await step(port, 'music', 'redo');
      assert.equal(redoneRemove.response.status, 200, JSON.stringify(redoneRemove.body));
      assert.equal(redoneRemove.body.project.music.status, 'missing');
    });
    const reopened = loadProject(dir);
    assert.equal(reopened.ok, true, JSON.stringify(reopened.ok ? null : reopened.errors));
    if (reopened.ok) assert.equal(reopened.project.music, null);
  } finally { cleanup(projectsDir); }
});

test('undo still works after a restart for a step younger than 24 hours', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-restart-'));
  const ticks = { value: 424242 };
  try {
    const dir = savePilot(projectsDir, 'restart');
    const before = hashProjectFolder(dir);
    await withStudio(projectsDir, () => ticks.value, async (port) => {
      const wrote = await postJson(port, '/api/projects/restart/timing/scene-cue', {
        sceneId: 'scn_b',
        cueTicks: 20 * TICKS_PER_FRAME,
      });
      assert.equal(wrote.response.status, 200, JSON.stringify(wrote.body));
    });
    const log = JSON.parse(readFileSync(join(dir, 'history', 'log.json'), 'utf8'));
    assert.equal(log.undo[0].atTicks, 424242);
    clearStudioProjectCache();
    await withStudio(projectsDir, () => ticks.value, async (port) => {
      const listed = await historyOf(port, 'restart');
      assert.equal(listed.body.undoCount, 1);
      assert.equal(listed.body.undoLabel, 'Set start for Scene 2');
      const undone = await step(port, 'restart', 'undo');
      assert.equal(undone.response.status, 200, JSON.stringify(undone.body));
      assert.equal(hashProjectFolder(dir), before);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('history keeps 100 steps and hides expired steps on read without writing', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-limits-'));
  const ticks = { value: 0 };
  try {
    const dir = savePilot(projectsDir, 'limits');
    await withStudio(projectsDir, () => ticks.value, async (port) => {
      for (let i = 0; i < HISTORY_STEP_CAP + 1; i += 1) {
        ticks.value = i;
        const result = await postJson(port, '/api/projects/limits/timing/scene-hold', {
          sceneId: 'scn_a',
          holdTicks: (i % 2 === 0 ? 2 : 3) * TICKS_PER_FRAME,
        });
        assert.equal(result.response.status, 200, JSON.stringify(result.body));
      }
      const capped = JSON.parse(readFileSync(join(dir, 'history', 'log.json'), 'utf8'));
      assert.equal(capped.undo.length, HISTORY_STEP_CAP);
      assert.equal(capped.undo[0].atTicks, 1);
      assert.equal(capped.undo.at(-1).atTicks, HISTORY_STEP_CAP);

      ticks.value = HISTORY_KEEP_TICKS - 1;
      const still = await fetchJson(port, '/api/projects/limits');
      assert.equal(still.response.status, 200);
      const kept = await historyOf(port, 'limits');
      assert.equal(kept.body.undoCount, HISTORY_STEP_CAP);

      ticks.value = HISTORY_KEEP_TICKS + HISTORY_STEP_CAP;
      const opened = await fetchJson(port, '/api/projects/limits');
      assert.equal(opened.response.status, 200);
      const beforeRead = fingerprintAll(dir);
      const pruned = await historyOf(port, 'limits');
      assert.equal(fingerprintAll(dir), beforeRead);
      assert.equal(pruned.body.undoCount, 0);
      assert.equal(pruned.body.undoLabel, null);
      const refused = await step(port, 'limits', 'undo');
      assert.equal(refused.response.status, 400);
      assert.equal(refused.body.errors[0].code, 'history.empty');
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('a refused write adds no history entry and an empty history refuses undo', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-refuse-'));
  try {
    await withStudio(projectsDir, () => 7, async (port) => {
      await createBlank(port, 'one');
      const dir = join(projectsDir, 'one');
      const before = fingerprintAll(dir);
      const empty = await step(port, 'one', 'undo');
      assert.equal(empty.response.status, 400);
      assert.equal(empty.body.ok, false);
      assert.equal(empty.body.errors[0].code, 'history.empty');
      assert.equal(fingerprintAll(dir), before);

      const refused = await postJson(port, '/api/projects/one/scenes/scene-delete', { sceneId: 'scn_001' });
      assert.equal(refused.response.status, 400);
      assert.equal(refused.body.errors[0].code, 'scene.last');
      assert.equal(fingerprintAll(dir), before);
      const listed = await historyOf(port, 'one');
      assert.equal(listed.body.undoCount, 0);
      assert.equal(listed.body.redoCount, 0);
      assert.equal(existsSync(join(dir, 'history')), false);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('a project changed outside the studio refuses undo with history.stale and is not modified', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-stale-'));
  try {
    const dir = savePilot(projectsDir, 'stale');
    await withStudio(projectsDir, () => 9, async (port) => {
      const wrote = await postJson(port, '/api/projects/stale/layers/layer-translate', {
        sceneId: 'scn_a',
        layerId: 'lyr_head',
        offsetX: 3,
        offsetY: 4,
      });
      assert.equal(wrote.response.status, 200, JSON.stringify(wrote.body));
      const projectJson = join(dir, 'project.json');
      writeFileSync(projectJson, `${readFileSync(projectJson, 'utf8')}\n`);
      const before = fingerprintAll(dir);
      const undone = await step(port, 'stale', 'undo');
      assert.equal(undone.response.status, 400);
      assert.equal(undone.body.errors[0].code, 'history.stale');
      assert.equal(fingerprintAll(dir), before);

      const redoDir = savePilot(projectsDir, 'stale_redo');
      const redoWrite = await postJson(port, '/api/projects/stale_redo/layers/layer-translate', {
        sceneId: 'scn_a',
        layerId: 'lyr_head',
        offsetX: 3,
        offsetY: 4,
      });
      assert.equal(redoWrite.response.status, 200, JSON.stringify(redoWrite.body));
      const undoneClean = await step(port, 'stale_redo', 'undo');
      assert.equal(undoneClean.response.status, 200, JSON.stringify(undoneClean.body));
      const redoJson = join(redoDir, 'project.json');
      writeFileSync(redoJson, `${readFileSync(redoJson, 'utf8')}\n`);
      const beforeRedo = fingerprintAll(redoDir);
      const redone = await step(port, 'stale_redo', 'redo');
      assert.equal(redone.response.status, 400);
      assert.equal(redone.body.errors[0].code, 'history.stale');
      assert.equal(fingerprintAll(redoDir), beforeRedo);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('saving the current scene cue preserves the undo label, count and project', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-unchanged-'));
  try {
    const dir = savePilot(projectsDir, 'unchanged');
    await withStudio(projectsDir, () => 3, async (port) => {
      const changed = await postJson(port, '/api/projects/unchanged/timing/scene-cue', {
        sceneId: 'scn_b', cueTicks: 20 * TICKS_PER_FRAME,
      });
      assert.equal(changed.response.status, 200, JSON.stringify(changed.body));
      const history = (await historyOf(port, 'unchanged')).body;
      assert.equal(history.undoCount, 1);
      assert.equal(history.undoLabel, 'Set start for Scene 2');
      const before = hashStudioProjectState(dir);
      const saved = await postJson(port, '/api/projects/unchanged/timing/scene-cue', {
        sceneId: 'scn_b', cueTicks: 20 * TICKS_PER_FRAME,
      });
      assert.equal(saved.response.status, 200, JSON.stringify(saved.body));
      assert.equal(hashStudioProjectState(dir), before);
      const after = (await historyOf(port, 'unchanged')).body;
      assert.equal(after.undoCount, history.undoCount);
      assert.equal(after.undoLabel, history.undoLabel);
      const undone = await step(port, 'unchanged', 'undo');
      assert.equal(undone.body.label, history.undoLabel);
      assert.notEqual(hashStudioProjectState(dir), before);
    });
  } finally { cleanup(projectsDir); }
});

test('saving an unchanged cue after undo preserves redo', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-unchanged-redo-'));
  try {
    const dir = savePilot(projectsDir, 'unchanged');
    const initial = hashStudioProjectState(dir);
    await withStudio(projectsDir, () => 3, async (port) => {
      const changed = await postJson(port, '/api/projects/unchanged/timing/scene-cue', {
        sceneId: 'scn_b', cueTicks: 20 * TICKS_PER_FRAME,
      });
      assert.equal(changed.response.status, 200, JSON.stringify(changed.body));
      const changedState = hashStudioProjectState(dir);
      assert.notEqual(changedState, initial);
      assert.equal((await step(port, 'unchanged', 'undo')).response.status, 200);
      assert.equal(hashStudioProjectState(dir), initial);
      const saved = await postJson(port, '/api/projects/unchanged/timing/scene-cue', {
        sceneId: 'scn_b', cueTicks: 15 * TICKS_PER_FRAME,
      });
      assert.equal(saved.response.status, 200, JSON.stringify(saved.body));
      const history = (await historyOf(port, 'unchanged')).body;
      assert.equal(history.undoCount, 0);
      assert.equal(history.redoCount, 1);
      assert.equal(history.redoLabel, 'Set start for Scene 2');
      assert.equal((await step(port, 'unchanged', 'redo')).response.status, 200);
      assert.equal(hashStudioProjectState(dir), changedState);
    });
  } finally { cleanup(projectsDir); }
});

test('undo and redo pass over existing empty history steps', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-legacy-empty-'));
  try {
    const dir = savePilot(projectsDir, 'legacy');
    const initial = hashStudioProjectState(dir);
    await withStudio(projectsDir, () => 3, async (port) => {
      const changed = await postJson(port, '/api/projects/legacy/timing/scene-cue', {
        sceneId: 'scn_b', cueTicks: 20 * TICKS_PER_FRAME,
      });
      assert.equal(changed.response.status, 200, JSON.stringify(changed.body));
      const changedState = hashStudioProjectState(dir);
      const logPath = join(dir, 'history', 'log.json');
      const log = JSON.parse(readFileSync(logPath, 'utf8'));
      const real = log.undo[0];
      const empty = (/** @type {string} */ hash) => ({
        label: 'Empty save', atTicks: 3, fromSha256: hash, stateSha256: hash,
        restore: { files: [], remove: [] }, forward: { files: [], remove: [] },
      });
      log.undo.push(empty(real.stateSha256), empty(real.stateSha256), empty(real.stateSha256));
      writeFileSync(logPath, JSON.stringify(log));
      const undone = await step(port, 'legacy', 'undo');
      assert.equal(undone.response.status, 200, JSON.stringify(undone.body));
      assert.equal(undone.body.label, 'Set start for Scene 2');
      assert.equal(hashStudioProjectState(dir), initial);
      const afterUndo = JSON.parse(readFileSync(logPath, 'utf8'));
      afterUndo.redo.unshift(empty(real.fromSha256), empty(real.fromSha256), empty(real.fromSha256));
      writeFileSync(logPath, JSON.stringify(afterUndo));
      const redone = await step(port, 'legacy', 'redo');
      assert.equal(redone.response.status, 200, JSON.stringify(redone.body));
      assert.equal(redone.body.label, 'Set start for Scene 2');
      assert.equal(hashStudioProjectState(dir), changedState);
      assert.equal(redone.body.redoCount, 0);
    });
  } finally { cleanup(projectsDir); }
});

test('a new write clears redo', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-redo-'));
  try {
    savePilot(projectsDir, 'redo');
    await withStudio(projectsDir, () => 3, async (port) => {
      const first = await postJson(port, '/api/projects/redo/timing/scene-cue', {
        sceneId: 'scn_b',
        cueTicks: 20 * TICKS_PER_FRAME,
      });
      assert.equal(first.response.status, 200, JSON.stringify(first.body));
      const undone = await step(port, 'redo', 'undo');
      assert.equal(undone.body.redoCount, 1);
      const second = await postJson(port, '/api/projects/redo/timing/scene-hold', {
        sceneId: 'scn_a',
        holdTicks: 2 * TICKS_PER_FRAME,
      });
      assert.equal(second.response.status, 200, JSON.stringify(second.body));
      const listed = await historyOf(port, 'redo');
      assert.equal(listed.body.redoCount, 0);
      assert.equal(listed.body.undoLabel, 'Set pause at the end for Scene 1');
      const refused = await step(port, 'redo', 'redo');
      assert.equal(refused.response.status, 400);
      assert.equal(refused.body.errors[0].code, 'history.empty');
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('freeze snapshots and export files are not recorded and survive undo', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-history-freeze-'));
  try {
    const dir = savePilot(projectsDir, 'freeze');
    const hashStudioProjectStateBefore = hashStudioProjectState(dir);
    await withStudio(projectsDir, () => 4, async (port) => {
      const wrote = await postJson(port, '/api/projects/freeze/timing/scene-cue', {
        sceneId: 'scn_b',
        cueTicks: 20 * TICKS_PER_FRAME,
      });
      assert.equal(wrote.response.status, 200, JSON.stringify(wrote.body));
      const session = new ProjectSession();
      assert.equal(session.open(dir).ok, true);
      const frozen = session.freeze('snap_hist');
      assert.equal(frozen.ok, true, JSON.stringify(frozen.ok ? null : frozen.errors));
      const sentinel = join(dir, 'renders', 'snap_hist', 'export-sentinel.bin');
      writeFileSync(sentinel, Buffer.from('export-artifact'));
      const listed = await historyOf(port, 'freeze');
      assert.equal(listed.body.undoCount, 1);
      const log = readFileSync(join(dir, 'history', 'log.json'), 'utf8');
      assert.equal(log.includes('renders/'), false);
      const undone = await step(port, 'freeze', 'undo');
      assert.equal(undone.response.status, 200, JSON.stringify(undone.body));
      assert.equal(hashStudioProjectState(dir), hashStudioProjectStateBefore);
      assert.equal(readFileSync(sentinel).toString(), 'export-artifact');
      assert.equal(existsSync(join(dir, 'renders', 'snap_hist', 'snapshot.json')), true);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('invalid opening words leave the project and history untouched', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-phrase-refusal-'));
  try {
    await withStudio(projectsDir, () => 7, async (port) => {
      await createBlank(port, 'phrase_refusal');
      const dir = join(projectsDir, 'phrase_refusal');
      const before = fingerprintAll(dir);
      for (const body of [
        { sceneId: 'scn_001', phrase: '' },
        { sceneId: 'scn_001', phrase: 'x'.repeat(201) },
        { sceneId: '../outside', phrase: 'Opening' },
        { sceneId: 'scn_001', phrase: 'Opening', extra: true },
      ]) {
        const result = await postJson(port, '/api/projects/phrase_refusal/timing/scene-phrase', body);
        assert.equal(result.response.status, 400);
        assert.equal(fingerprintAll(dir), before);
      }
      assert.equal((await historyOf(port, 'phrase_refusal')).body.undoCount, 0);
    });
  } finally {
    cleanup(projectsDir);
  }
});
