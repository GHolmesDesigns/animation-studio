// @ts-check
// Studio time-to-narration (C129).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene, TICKS_PER_SECOND } from '../scene/index.js';
import {
  loadProject, PROJECT_FILE, PROJECT_SCHEMA_VERSION, ProjectSession, remasterScene,
} from '../project/index.js';
import { createStudioServer } from './http.js';
import { clearStudioProjectCache } from './projects.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const WORDS_DOC = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'excerpt-words', 'words.json'), 'utf8'));
const ARCHIVED_V6 = join(ROOT, 'fixtures', 'archived-projects', 'v6');
const PHRASES = /** @type {const} */ ({
  scn_003: 'The work outgrew the tools',
  scn_004: 'So, I built my way out',
  scn_005: 'The problem was neither one',
});
const cleanup = (/** @type {string} */ dir) => rmSync(dir, { recursive: true, force: true });

/** @param {string} dir */
function fingerprint(dir) {
  /** @type {string[]} */
  const rows = [];
  /**
   * @param {string} current
   * @param {string} prefix
   */
  const walk = (current, prefix) => {
    for (const name of readdirSync(current).sort()) {
      const full = join(current, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (statSync(full).isDirectory()) walk(full, rel);
      else {
        const digest = createHash('sha256').update(readFileSync(full)).digest('hex');
        rows.push(`${rel}:${digest}`);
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
 * @param {string} projectsDir
 * @param {string} folderId
 */
function saveTimedProject(projectsDir, folderId) {
  const projectDir = join(projectsDir, folderId);
  const staging = mkdtempSync(join(tmpdir(), 'studio-time-stage-'));
  try {
    const imported = importPreparedScene(FIXTURE);
    assert.equal(imported.ok, true, JSON.stringify(imported.ok ? null : imported.errors));
    if (!imported.ok) throw new Error('fixture');
    const session = new ProjectSession();
    assert.equal(session.create('prj_time', 'Time', [
      { scene: remasterScene(imported.scene, 'scn_003', 'Scene 003') },
      { scene: remasterScene(imported.scene, 'scn_004', 'Scene 004') },
      { scene: remasterScene(imported.scene, 'scn_005', 'Scene 005') },
    ]).ok, true);
    const lastEnd = Math.max(...WORDS_DOC.words.map(/** @param {{ endSeconds: number }} w */ (w) => w.endSeconds));
    const wav = join(staging, 'voice.wav');
    writeFileSync(wav, buildPcmWav({
      durationTicks: Math.ceil(lastEnd + 1) * TICKS_PER_SECOND,
      sampleRate: 44100,
      channels: 1,
    }));
    assert.equal(session.importNarration(wav).ok, true);
    assert.ok(session.project?.narration);
    const wordsPath = join(staging, 'words.json');
    writeFileSync(wordsPath, `${JSON.stringify({
      narrationSha256: session.project.narration.sha256,
      engine: WORDS_DOC.engine,
      model: WORDS_DOC.model,
      words: WORDS_DOC.words,
    })}\n`);
    assert.equal(session.importNarrationWords(wordsPath).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    return projectDir;
  } finally {
    cleanup(staging);
  }
}

test('time-to-narration succeeds, saves phrases, and reopens with the same phrases', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-'));
  try {
    saveTimedProject(projectsDir, 'timed');
    await withStudio(projectsDir, async (port) => {
      const body = {
        scenes: Object.entries(PHRASES).map(([sceneId, phrase]) => ({ sceneId, phrase })),
      };
      const { response, events } = await fetchNdjson(port, '/api/projects/timed/time-to-narration', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 200, JSON.stringify(events));
      assert.ok(events.some((e) => e.type === 'progress' && e.step === 'propose'));
      assert.ok(events.some((e) => e.type === 'progress' && e.step === 'fit'));
      const done = events.at(-1);
      assert.equal(done?.type, 'done');
      assert.equal(done?.ok, true);
      assert.deepEqual(done?.proposal?.scenes?.map(/** @param {{ cue: { frame: number } }} s */ (s) => s.cue.frame), [0, 396, 732]);
      assert.deepEqual(
        done?.project?.scenes?.map(/** @param {{ phrase: string | null }} s */ (s) => s.phrase),
        Object.values(PHRASES),
      );

      const reopened = loadProject(join(projectsDir, 'timed'));
      assert.equal(reopened.ok, true, JSON.stringify(reopened.ok ? null : reopened.errors));
      if (!reopened.ok) return;
      assert.equal(reopened.project.schemaVersion, PROJECT_SCHEMA_VERSION);
      assert.deepEqual(reopened.project.scenes.map((s) => s.phrase), Object.values(PHRASES));

      const again = await fetchNdjson(port, '/api/projects/timed/time-to-narration', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scenes: reopened.project.scenes.map((s) => ({ sceneId: s.scene.id, phrase: s.phrase })),
        }),
      });
      assert.equal(again.response.status, 200);
      assert.equal(again.events.at(-1)?.type, 'done');
      assert.deepEqual(
        again.events.at(-1)?.proposal?.scenes?.map(/** @param {{ cue: { ticks: number } }} s */ (s) => s.cue.ticks),
        done?.proposal?.scenes?.map(/** @param {{ cue: { ticks: number } }} s */ (s) => s.cue.ticks),
      );
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('a missing phrase refuses and leaves the project folder byte-identical', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-miss-'));
  try {
    const projectDir = saveTimedProject(projectsDir, 'miss');
    const before = fingerprint(projectDir);
    await withStudio(projectsDir, async (port) => {
      const { response, events } = await fetchNdjson(port, '/api/projects/miss/time-to-narration', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scenes: [
            { sceneId: 'scn_003', phrase: PHRASES.scn_003 },
            { sceneId: 'scn_004', phrase: 'So we bought our way out' },
            { sceneId: 'scn_005', phrase: PHRASES.scn_005 },
          ],
        }),
      });
      assert.equal(response.status, 200);
      const err = events.at(-1);
      assert.equal(err?.type, 'error');
      assert.equal(err?.ok, false);
      assert.equal(err?.errors?.[0]?.code, 'phrase.not-found');
      assert.ok(Array.isArray(err?.errors?.[0]?.candidates));
      assert.ok((err?.errors?.[0]?.candidates?.length ?? 0) > 0);
      assert.match(err?.errors?.[0]?.message ?? '', /Best positions:/);
    });
    assert.equal(fingerprint(projectDir), before);
  } finally {
    cleanup(projectsDir);
  }
});

test('a short phrase is refused with plan.phrase-short and writes nothing', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-short-'));
  try {
    const projectDir = saveTimedProject(projectsDir, 'short');
    const before = fingerprint(projectDir);
    await withStudio(projectsDir, async (port) => {
      const { events } = await fetchNdjson(port, '/api/projects/short/time-to-narration', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scenes: [
            { sceneId: 'scn_003', phrase: 'Too short' },
            { sceneId: 'scn_004', phrase: PHRASES.scn_004 },
            { sceneId: 'scn_005', phrase: PHRASES.scn_005 },
          ],
        }),
      });
      assert.equal(events.at(-1)?.errors?.[0]?.code, 'plan.phrase-short');
    });
    assert.equal(fingerprint(projectDir), before);
  } finally {
    cleanup(projectsDir);
  }
});

test('an out-of-order phrase is refused and writes nothing', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-order-'));
  try {
    const projectDir = saveTimedProject(projectsDir, 'order');
    const before = fingerprint(projectDir);
    await withStudio(projectsDir, async (port) => {
      const { events } = await fetchNdjson(port, '/api/projects/order/time-to-narration', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scenes: [
            { sceneId: 'scn_003', phrase: PHRASES.scn_004 },
            { sceneId: 'scn_004', phrase: PHRASES.scn_003 },
            { sceneId: 'scn_005', phrase: PHRASES.scn_005 },
          ],
        }),
      });
      const code = events.at(-1)?.errors?.[0]?.code;
      assert.ok(code === 'phrase.out-of-order' || code === 'phrase.not-found', code);
    });
    assert.equal(fingerprint(projectDir), before);
  } finally {
    cleanup(projectsDir);
  }
});

test('a scene too dense to fit is refused and writes nothing', async () => {
  // Same contour lengths that refuse even with finishDense (dense-finish.test.js).
  const { denseScene } = await import('../project/testing/dense-scenes.js');
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-dense-'));
  const staging = mkdtempSync(join(tmpdir(), 'dense-stage-'));
  try {
    const projectDir = join(projectsDir, 'dense');
    const session = new ProjectSession();
    assert.equal(session.create('prj_dense', 'Dense', [
      { scene: denseScene(staging, [
        { id: 'lyr_a', name: '01-a', lengths: [24000] },
        { id: 'lyr_b', name: '02-b', lengths: [24000, 50] },
      ], 'scn_dense') },
    ]).ok, true);
    // 5 s narration → 3000-tick window, the same size dense-finish refuses.
    const wav = join(staging, 'voice.wav');
    writeFileSync(wav, buildPcmWav({ durationTicks: 5 * TICKS_PER_SECOND, sampleRate: 44100, channels: 1 }));
    assert.equal(session.importNarration(wav).ok, true);
    assert.ok(session.project?.narration);
    const wordsPath = join(staging, 'words.json');
    writeFileSync(wordsPath, `${JSON.stringify({
      narrationSha256: session.project.narration.sha256,
      engine: 'fixture',
      model: 'dense',
      words: [
        { text: 'Long', startSeconds: 0.1, endSeconds: 0.3 },
        { text: 'enough', startSeconds: 0.3, endSeconds: 0.5 },
        { text: 'phrase', startSeconds: 0.5, endSeconds: 0.8 },
        { text: 'here', startSeconds: 0.8, endSeconds: 1.0 },
      ],
    })}\n`);
    assert.equal(session.importNarrationWords(wordsPath).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    const before = fingerprint(projectDir);
    await withStudio(projectsDir, async (port) => {
      const { events } = await fetchNdjson(port, '/api/projects/dense/time-to-narration', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scenes: [{ sceneId: 'scn_dense', phrase: 'Long enough phrase here' }],
        }),
      });
      const err = events.at(-1);
      assert.equal(err?.type, 'error', JSON.stringify(err));
      assert.equal(err?.errors?.[0]?.code, 'duration.too-dense', JSON.stringify(err?.errors));
    });
    assert.equal(fingerprint(projectDir), before);
  } finally {
    cleanup(projectsDir);
    cleanup(staging);
  }
});

test('schema 6 archives migrate to the current version with null phrases', () => {
  assert.equal(statSync(join(ARCHIVED_V6, PROJECT_FILE)).isFile(), true);
  const dir = mkdtempSync(join(tmpdir(), 'archive-v6-'));
  try {
    cpSync(ARCHIVED_V6, dir, { recursive: true });
    const opened = loadProject(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.ok ? null : opened.errors));
    if (!opened.ok) return;
    assert.equal(opened.project.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.ok(opened.project.scenes.every((scene) => scene.phrase === null));
  } finally {
    cleanup(dir);
  }
});

test('overwriting a hand-set object cue is listed in the response', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-hand-'));
  try {
    const projectDir = saveTimedProject(projectsDir, 'hand');
    const session = new ProjectSession();
    assert.equal(session.open(projectDir).ok, true);
    const entry = session.project?.scenes[0];
    assert.ok(entry);
    const layer = entry.scene.layers[0];
    assert.ok(layer);
    assert.equal(session.setObjectCue(entry.scene.id, layer.id, 40).ok, true);
    assert.equal(session.save(projectDir).ok, true);

    await withStudio(projectsDir, async (port) => {
      const { events } = await fetchNdjson(port, '/api/projects/hand/time-to-narration', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scenes: Object.entries(PHRASES).map(([sceneId, phrase]) => ({ sceneId, phrase })),
        }),
      });
      const done = events.at(-1);
      assert.equal(done?.type, 'done');
      assert.ok(Array.isArray(done?.overwrittenHandSet));
      assert.ok(done.overwrittenHandSet.some(
        /** @param {{ layerId: string, before: { cueTicks: number } }} row */ (row) => (
          row.layerId === layer.id && row.before.cueTicks === 40
        ),
      ));
    });
  } finally {
    cleanup(projectsDir);
  }
});
