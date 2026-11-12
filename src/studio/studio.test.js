import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  createServer,
} from 'node:http';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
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
  ProjectPreview, ProjectSession, remasterScene, summarizeProject, videoDurationTicks,
} from '../project/index.js';
import { ticksToFrame } from '../scene/timeline.js';
import { createStudioServer } from './http.js';
import {
  fitStudioPreviewBitmap, renderStudioPreviewFrame, STUDIO_PREVIEW_BUDGET_MS,
} from './preview.js';
import { clearStudioProjectCache } from './projects.js';
import { clearStudioProposalCache } from './proposals.js';
import { DEFAULT_PORT } from './config.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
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
 */
function savePilotProject(projectsDir, folderId, narrationFrames = 40) {
  const root = mkdtempSync(join(tmpdir(), 'studio-src-'));
  try {
    const sceneA = remasterScene(writeShortScene(root, 'src_a'), 'scn_a', 'A');
    const sceneB = remasterScene(writeShortScene(root, 'src_b'), 'scn_b', 'B');
    const projectDir = join(projectsDir, folderId);
    mkdirSync(projectDir, { recursive: true });
    const wavPath = join(root, 'vo.wav');
    writeFileSync(
      wavPath,
      buildPcmWav({ durationTicks: narrationFrames * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }),
    );
    const session = new ProjectSession();
    assert.equal(session.create('prj_studio', 'Studio fixture', [
      { scene: sceneA, approval: approve(sceneA) },
      { scene: sceneB, approval: approve(sceneB) },
    ]).ok, true);
    assert.equal(session.importNarration(wavPath).ok, true);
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
 *   exportOptions?: import('../project/export-mp4.js').ExportOptions,
 * }} options
 */
async function withStudio(options, run) {
  const studio = createStudioServer({
    host: '127.0.0.1',
    port: 0,
    projectsDir: options.projectsDir,
    proposalsDir: options.proposalsDir,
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
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('preview frame pixels hash-match ProjectPreview for the same project frame', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-preview-'));
  clearStudioProjectCache();
  try {
    savePilotProject(projectsDir, 'preview_cut');
    const session = new ProjectSession();
    assert.equal(session.open(join(projectsDir, 'preview_cut')).ok, true);
    const project = /** @type {any} */ (session.project);
    const sampleFrames = [0, 5, 15];
    for (const frame of sampleFrames) {
      const studioFrame = renderStudioPreviewFrame(project, frame);
      assert.equal(studioFrame.ok, true, JSON.stringify(studioFrame));
      const preview = new ProjectPreview(project, studioFrame.sceneId);
      preview.seek(studioFrame.localFrame);
      const bitmap = preview.render();
      assert.ok(bitmap);
      const fitted = fitStudioPreviewBitmap(bitmap);
      const expected = createHash('sha256').update(fitted.data).digest('hex');
      assert.equal(studioFrame.sha256, expected);
    }

    await withStudio({ projectsDir }, async (port) => {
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
    });
  } finally {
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
      assert.match(await page.text(), /Selected region/);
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
