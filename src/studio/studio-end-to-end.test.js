// @ts-check
// C131 — New project to narrated MP4 through the studio HTTP API alone.
// Uses the C123 two-group PSD, the short narration-words WAV, and a mocked
// whisper filter. Never calls produce, never writes outside the temp root.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { meanSsim, bitmapToRgbOverWhite } from '../scene/ssim.js';
import { decodePng } from '../scene/png-decode.js';
import { TICKS_PER_FRAME } from '../scene/timeline.js';
import {
  composeExportFrame,
  cueProjectFrame,
  decodeMp4FrameRgb,
  loadProject,
  loadRenderSnapshot,
  ProjectSession,
  RENDERS_DIR,
} from '../project/index.js';
import { createStudioServer } from './http.js';
import { clearStudioProjectCache } from './projects.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const C123_PSD = join(ROOT, 'fixtures', 'psd', 'studio-two-groups.psd');
const FIXTURE_WAV = join(ROOT, 'fixtures', 'narration-words', 'voice.wav');

/** @param {string} dir */
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/**
 * Recorded whisper filter lines for the short fixture WAV (milliseconds).
 * Words finish by 1.0 s so a null-phrase closing scene still has time before
 * the 2.0 s narration ends (decision 0048).
 */
function recordedWordsJsonl() {
  return [
    { start: 0, end: 300, text: 'alpha' },
    { start: 300, end: 600, text: 'beta' },
    { start: 600, end: 1000, text: 'gamma' },
  ].map((row) => JSON.stringify(row)).join('\n');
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
 * @param {string} modelDir
 * @param {(port: number) => Promise<void>} run
 */
async function withStudio(projectsDir, modelDir, run) {
  clearStudioProjectCache();
  const modelPath = join(modelDir, 'ggml-base.en.bin');
  writeFileSync(modelPath, 'model');
  const studio = createStudioServer({
    host: '127.0.0.1',
    port: 0,
    projectsDir,
    speech: {
      env: { WHISPER_MODEL: modelPath },
      runFilter: () => ({ ok: true, output: recordedWordsJsonl() }),
    },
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
    body: JSON.stringify({ folderId, name: 'End to end' }),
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
 */
function traceScene(port, folderId, sceneId) {
  return fetchNdjson(port, `/api/projects/${folderId}/scenes/scene-trace`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sceneId }),
  });
}

/**
 * Names under `root` that are not the projects folder itself.
 * @param {string} root
 * @param {string} projectsName
 */
function outsideNames(root, projectsName) {
  return readdirSync(root).filter((name) => name !== projectsName).sort();
}

test('a new studio project reaches a narrated MP4 through the HTTP API alone', async () => {
  const started = Date.now();
  const root = mkdtempSync(join(tmpdir(), 'studio-e2e-'));
  const projectsName = 'projects';
  const projectsDir = join(root, projectsName);
  const modelDir = join(root, 'model');
  mkdirSync(projectsDir);
  mkdirSync(modelDir);
  const beforeOutside = outsideNames(root, projectsName);

  try {
    await withStudio(projectsDir, modelDir, async (port) => {
      const folderId = 'e2e_cut';
      const project = await createProject(port, folderId);
      assert.equal(project.scenes.length, 1);
      const sceneOneId = project.scenes[0].id;

      const added = await fetchJson(port, `/api/projects/${folderId}/scenes/scene-add`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Closing' }),
      });
      assert.equal(added.response.status, 200, JSON.stringify(added.body));
      assert.equal(added.body.project.scenes.length, 2);
      const sceneTwoId = added.body.project.scenes[1].id;

      const psdBytes = readFileSync(C123_PSD);
      const uploaded = await uploadPsd(port, folderId, psdBytes);
      assert.equal(uploaded.response.status, 201, JSON.stringify(uploaded.body));
      assert.deepEqual(
        uploaded.body.groups.map(/** @param {{ name: string }} g */ (g) => g.name),
        ['Opening', 'Closing'],
      );

      const importOne = await importGroup(port, folderId, {
        sceneId: sceneOneId,
        uploadId: uploaded.body.uploadId,
        group: 'Opening',
      });
      assert.equal(importOne.response.status, 200, JSON.stringify(importOne.body));

      const importTwo = await importGroup(port, folderId, {
        sceneId: sceneTwoId,
        uploadId: uploaded.body.uploadId,
        group: 'Closing',
      });
      assert.equal(importTwo.response.status, 200, JSON.stringify(importTwo.body));

      for (const sceneId of [sceneOneId, sceneTwoId]) {
        const traced = await traceScene(port, folderId, sceneId);
        assert.equal(traced.response.status, 200, traced.text);
        const done = traced.events.find((event) => event.type === 'done');
        assert.equal(done?.ok, true, JSON.stringify(traced.events));
      }

      const wav = readFileSync(FIXTURE_WAV);
      const narrated = await fetch(`http://127.0.0.1:${port}/api/projects/${folderId}/narration`, {
        method: 'POST',
        headers: {
          'content-type': 'audio/wav',
          'content-length': String(wav.length),
        },
        body: new Uint8Array(wav),
      });
      assert.equal(narrated.status, 200, await narrated.clone().text());
      const narrEvents = (await narrated.text())
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line) => JSON.parse(line));
      const narrDone = narrEvents.find((event) => event.type === 'done');
      assert.equal(narrDone?.ok, true, JSON.stringify(narrEvents));
      assert.equal(narrDone.transcription.ok, true);
      assert.equal(narrDone.transcription.wordCount, 3);
      assert.deepEqual(
        narrDone.project.narration.words.map(/** @param {{ text: string }} w */ (w) => w.text),
        ['alpha', 'beta', 'gamma'],
      );

      const timed = await fetchNdjson(port, `/api/projects/${folderId}/time-to-narration`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scenes: [
            { sceneId: sceneOneId, phrase: 'alpha beta gamma' },
            { sceneId: sceneTwoId, phrase: null },
          ],
        }),
      });
      assert.equal(timed.response.status, 200, timed.text);
      const timeDone = timed.events.find((event) => event.type === 'done');
      assert.equal(timeDone?.ok, true, JSON.stringify(timed.events));

      const exported = await fetchJson(port, `/api/projects/${folderId}/export`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ snapshotId: 'studio_e2e_cut' }),
      });
      assert.equal(exported.response.status, 200, JSON.stringify(exported.body));
      assert.equal(exported.body.ok, true);
      assert.equal(exported.body.artifact.fps, 30);
      assert.match(exported.body.artifact.path, /export\.mp4$/);

      const projectDir = join(projectsDir, folderId);
      const opened = loadProject(projectDir);
      assert.equal(opened.ok, true, JSON.stringify(opened.ok ? null : opened.errors));
      if (!opened.ok) return;

      const narrationTicks = opened.project.narration?.durationTicks;
      assert.ok(typeof narrationTicks === 'number' && narrationTicks > 0);
      const narrationFrames = narrationTicks / TICKS_PER_FRAME;
      assert.ok(
        Math.abs(exported.body.artifact.frameCount - narrationFrames) <= 1,
        `MP4 frames ${exported.body.artifact.frameCount} vs narration ${narrationFrames}`,
      );

      // Freeze is under renders/; reopen the snapshot the export just wrote.
      const snapshotDir = join(projectDir, RENDERS_DIR, 'studio_e2e_cut');
      const frozen = loadRenderSnapshot(snapshotDir);
      assert.equal(frozen.ok, true, JSON.stringify(frozen.ok ? null : frozen.errors));
      if (!frozen.ok) return;

      for (const scene of frozen.snapshot.scenes) {
        const lastFrame = cueProjectFrame(scene.cueTicks) + scene.timeline.durationFrames - 1;
        assert.ok(lastFrame >= 0, scene.scene.id);

        const composed = composeExportFrame(frozen.snapshot, lastFrame);
        assert.equal(composed.sceneId, scene.scene.id);

        const referencePath = join(projectDir, 'scenes', scene.scene.id, 'reference.png');
        const reference = decodePng(readFileSync(referencePath));
        const refRgb = bitmapToRgbOverWhite(reference);
        const out = composed.output;
        assert.equal(out.width, reference.width);
        assert.equal(out.height, reference.height);
        const outRgb = new Uint8Array(out.width * out.height * 3);
        for (let i = 0, p = 0; i < out.data.length; i += 4, p += 3) {
          outRgb[p] = out.data[i];
          outRgb[p + 1] = out.data[i + 1];
          outRgb[p + 2] = out.data[i + 2];
        }
        const ssim = meanSsim(outRgb, refRgb, out.width, out.height);
        assert.ok(
          ssim >= 0.95,
          `scene ${scene.scene.id} last frame SSIM ${ssim.toFixed(5)} is below 0.95`,
        );

        // Spot-check the MP4 itself at that frame (encode tolerance is separate).
        const decoded = await decodeMp4FrameRgb(exported.body.artifact.path, lastFrame, {
          width: out.width,
          height: out.height,
        });
        assert.equal(decoded.ok, true, JSON.stringify(decoded.ok ? null : decoded.errors));
      }

      // Reopen: paths, cues, and anchors stay intact.
      clearStudioProjectCache();
      const session = new ProjectSession();
      const reopened = session.open(projectDir);
      assert.equal(reopened.ok, true, JSON.stringify(reopened.ok ? null : reopened.errors));
      if (!reopened.ok || session.project === null) return;
      assert.equal(session.project.scenes.length, 2);
      for (let i = 0; i < session.project.scenes.length; i += 1) {
        const entry = session.project.scenes[i];
        const prior = opened.project.scenes[i];
        assert.deepEqual(
          entry.scene.paths.map((path) => path.id),
          prior.scene.paths.map((path) => path.id),
        );
        assert.equal(entry.cueTicks, prior.cueTicks);
        assert.equal(entry.phrase, prior.phrase);
        assert.deepEqual(
          entry.objectCues.map((cue) => ({
            layerId: cue.layerId,
            cueTicks: cue.cueTicks,
            wordIndex: cue.wordIndex ?? null,
            reveal: cue.reveal?.mode ?? null,
          })),
          prior.objectCues.map((cue) => ({
            layerId: cue.layerId,
            cueTicks: cue.cueTicks,
            wordIndex: cue.wordIndex ?? null,
            reveal: cue.reveal?.mode ?? null,
          })),
        );
      }
      assert.ok(session.project.narration?.words?.length === 3);
    });

    assert.deepEqual(
      outsideNames(root, projectsName),
      beforeOutside,
      'studio wrote outside the temporary projects folder',
    );
  } finally {
    cleanup(root);
  }

  const elapsedMs = Date.now() - started;
  // Keep visible in the test runner so the PR can record wall time.
  console.log(`C131 studio end-to-end elapsedMs=${elapsedMs}`);
  assert.ok(elapsedMs > 0);
});
