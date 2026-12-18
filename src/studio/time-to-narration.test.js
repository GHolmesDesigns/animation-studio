// @ts-check
// Studio time-to-narration (C129).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync,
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
function saveTimedProject(projectsDir, folderId, words = WORDS_DOC.words) {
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
      words,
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

// ---- C154: Time to narration keeps the words a person picked (decision 0089) ----

const ALL_SCENES = Object.entries(PHRASES).map(([sceneId, phrase]) => ({ sceneId, phrase }));
/** scn_004 is cued at frame 396; word 17 ("So") opens it and words 19, 21, 22 follow it. */
const OPENING_WORD = 17;
const PICKS = /** @type {const} */ ({ lyr_desk: 19, lyr_laptop: 21, lyr_cards: 22 });

/**
 * @param {number} port
 * @param {string} folderId
 * @param {string} layerId
 * @param {number | null} wordIndex
 */
async function pickWord(port, folderId, layerId, wordIndex) {
  const response = await fetch(`http://127.0.0.1:${port}/api/projects/${folderId}/timing/object-anchor`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sceneId: 'scn_004', layerId, wordIndex }),
  });
  return { response, body: await response.json() };
}

/**
 * @param {number} port
 * @param {string} folderId
 */
function timeProject(port, folderId) {
  return fetchNdjson(port, `/api/projects/${folderId}/time-to-narration`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ scenes: ALL_SCENES }),
  });
}

/**
 * Each scene's drawings as saved: word, mark and the scene-relative start.
 * @param {string} projectDir
 */
function savedTies(projectDir) {
  const opened = loadProject(projectDir);
  assert.equal(opened.ok, true, JSON.stringify(opened.ok ? null : opened.errors));
  if (!opened.ok) throw new Error('project');
  return opened.project.scenes.map((entry) => ({
    sceneId: entry.scene.id,
    cueTicks: entry.cueTicks,
    objects: entry.objectCues.map((cue) => ({
      layerId: cue.layerId,
      wordIndex: cue.anchor?.wordIndex ?? null,
      picked: cue.anchorPicked === true,
      cueTicks: cue.cueTicks,
    })),
  }));
}

/** @param {string} projectDir @param {string} sceneId */
function sceneTies(projectDir, sceneId) {
  const scene = savedTies(projectDir).find((row) => row.sceneId === sceneId);
  assert.ok(scene);
  return scene.objects;
}

test('Time to narration keeps each picked word, and the picks and starts survive a re-time and a reopen', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-keep-'));
  try {
    const projectDir = saveTimedProject(projectsDir, 'keep');
    await withStudio(projectsDir, async (port) => {
      // Animate times the project first; a pick is made against those cues.
      assert.equal((await timeProject(port, 'keep')).events.at(-1)?.type, 'done');
      for (const [layerId, word] of Object.entries(PICKS)) {
        const picked = await pickWord(port, 'keep', layerId, word);
        assert.equal(picked.response.status, 200, JSON.stringify(picked.body));
      }
      assert.deepEqual(
        sceneTies(projectDir, 'scn_004').map((o) => [o.layerId, o.wordIndex, o.picked]),
        [['lyr_desk', 19, true], ['lyr_laptop', 21, true], ['lyr_cards', 22, true]],
        'a pick is saved as a picked tie',
      );

      const first = await timeProject(port, 'keep');
      assert.equal(first.response.status, 200, JSON.stringify(first.events));
      const done = first.events.at(-1);
      assert.equal(done?.type, 'done', JSON.stringify(done));

      const timed = sceneTies(projectDir, 'scn_004');
      assert.deepEqual(
        timed.map((o) => [o.layerId, o.wordIndex, o.picked]),
        [['lyr_desk', 19, true], ['lyr_laptop', 21, true], ['lyr_cards', 22, true]],
        'timing keeps the pick on every drawing',
      );
      // The picked drawings are not all on the opening word, which is what C146 did.
      assert.equal(new Set(timed.map((o) => o.cueTicks)).size, 3);
      const opened = loadProject(projectDir);
      assert.ok(opened.ok);
      const scene004 = opened.project.scenes.find((s) => s.scene.id === 'scn_004');
      const words = opened.project.narration?.words ?? [];
      assert.ok(scene004);
      for (const cue of scene004.objectCues) {
        const wordStart = words[/** @type {number} */ (cue.anchor?.wordIndex)].startTicks - scene004.cueTicks;
        assert.ok(cue.cueTicks + 0 >= 0);
        const first = scene004.timeline.strokes
          .filter((stroke) => scene004.scene.paths.find((p) => p.id === stroke.pathId)?.layerId === cue.layerId)
          .map((stroke) => stroke.startTicks);
        if (first.length > 0) {
          assert.ok(Math.min(...first) >= wordStart, `${cue.layerId} starts on its word or waits for the pen`);
        }
      }
      // The proposal says which words were picked and which came from the rule.
      const proposed = done.proposal.scenes.find(/** @param {{ id: string }} s */ (s) => s.id === 'scn_004');
      assert.deepEqual(
        proposed.objects.map(/** @param {{ layer: string, set: string }} o */ (o) => [o.layer, o.set]),
        [['Desk', 'plan'], ['Laptop', 'plan'], ['Loose cards', 'plan']],
      );
      const ruled = done.proposal.scenes.find(/** @param {{ id: string }} s */ (s) => s.id === 'scn_003');
      assert.ok(ruled.objects.every(/** @param {{ set: string }} o */ (o) => o.set === 'rule'));
      // A pick is not a hand-set value that was replaced.
      assert.ok(done.overwrittenHandSet.every(
        /** @param {{ sceneId: string, before: { wordIndex: number | null }, after: { wordIndex: number | null } }} row */
        (row) => row.sceneId !== 'scn_004' || row.before.wordIndex === row.after.wordIndex,
      ), 'no picked word is listed as overwritten');

      const savedBytes = readFileSync(join(projectDir, PROJECT_FILE), 'utf8');
      const again = await timeProject(port, 'keep');
      assert.equal(again.events.at(-1)?.type, 'done');
      assert.equal(readFileSync(join(projectDir, PROJECT_FILE), 'utf8'), savedBytes, 'timing again changes nothing');

      clearStudioProjectCache();
      assert.deepEqual(sceneTies(projectDir, 'scn_004'), timed, 'the picks and starts survive a reopen');
      const afterReopen = await timeProject(port, 'keep');
      assert.equal(afterReopen.events.at(-1)?.type, 'done');
      assert.equal(readFileSync(join(projectDir, PROJECT_FILE), 'utf8'), savedBytes);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('clearing one pick returns that drawing to the opening word and keeps the other picks', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-clear-'));
  try {
    const projectDir = saveTimedProject(projectsDir, 'clear');
    await withStudio(projectsDir, async (port) => {
      assert.equal((await timeProject(port, 'clear')).events.at(-1)?.type, 'done');
      for (const [layerId, word] of Object.entries(PICKS)) {
        assert.equal((await pickWord(port, 'clear', layerId, word)).response.status, 200);
      }
      const retimed = await timeProject(port, 'clear');
      assert.equal(retimed.events.at(-1)?.type, 'done', JSON.stringify(retimed.events.at(-1)));
      const cleared = await pickWord(port, 'clear', 'lyr_desk', null);
      assert.equal(cleared.response.status, 200, JSON.stringify(cleared.body));
      const last = await timeProject(port, 'clear');
      assert.equal(last.events.at(-1)?.type, 'done', JSON.stringify(last.events.at(-1)));
      assert.deepEqual(
        sceneTies(projectDir, 'scn_004').map((o) => [o.layerId, o.wordIndex, o.picked]),
        [['lyr_desk', OPENING_WORD, false], ['lyr_laptop', 21, true], ['lyr_cards', 22, true]],
      );
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('a project with no picks is timed as before: every drawing on its scene opening word, none marked', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-nopick-'));
  try {
    const projectDir = saveTimedProject(projectsDir, 'nopick');
    await withStudio(projectsDir, async (port) => {
      const timed = await timeProject(port, 'nopick');
      const done = timed.events.at(-1);
      assert.equal(done?.type, 'done');
      assert.deepEqual(done.proposal.scenes.map(/** @param {{ cue: { frame: number } }} s */ (s) => s.cue.frame), [0, 396, 732]);
      for (const scene of savedTies(projectDir)) {
        assert.ok(scene.objects.every((o) => !o.picked), `${scene.sceneId} has no picked tie`);
        assert.equal(new Set(scene.objects.map((o) => o.wordIndex)).size, 1, `${scene.sceneId} is on one opening word`);
      }
      assert.deepEqual(sceneTies(projectDir, 'scn_004').map((o) => o.wordIndex), [OPENING_WORD, OPENING_WORD, OPENING_WORD]);
      assert.ok(done.proposal.scenes.every(
        /** @param {{ objects: Array<{ set: string }> }} s */ (s) => s.objects.every((o) => o.set === 'rule'),
      ));
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('a pick that no longer fits its scene is refused by name and the project folder is byte-identical', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-refuse-pick-'));
  try {
    // Leave a whole frame before the next word so this exercises the picked-word refusal.
    const words = WORDS_DOC.words.map((/** @type {{ endSeconds: number }} */ word, /** @type {number} */ index) => (
      index === 22 ? { ...word, endSeconds: 16.0 } : word
    ));
    const projectDir = saveTimedProject(projectsDir, 'refuse', words);
    await withStudio(projectsDir, async (port) => {
      assert.equal((await timeProject(port, 'refuse')).events.at(-1)?.type, 'done');
      assert.equal((await pickWord(port, 'refuse', 'lyr_laptop', 19)).response.status, 200);
      const before = fingerprint(projectDir);
      // Moving scene 004's opening phrase later leaves word 19 before the scene's new cue.
      const refused = await fetchNdjson(port, '/api/projects/refuse/time-to-narration', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scenes: ALL_SCENES.map((scene) => (
            scene.sceneId === 'scn_004' ? { ...scene, phrase: 'Two tools, one planned' } : scene
          )),
        }),
      });
      const last = refused.events.at(-1);
      assert.equal(last?.type, 'error', JSON.stringify(last));
      assert.equal(last.errors[0].code, 'anchor.before-cue');
      assert.match(last.errors[0].message, /Scene 004 "Laptop"/);
      assert.match(last.errors[0].message, /picked word 19/);
      assert.equal(fingerprint(projectDir), before, 'a refusal writes nothing');
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('undo and redo cover picks and the timing that kept them', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-undo-'));
  try {
    const projectDir = saveTimedProject(projectsDir, 'undo');
    await withStudio(projectsDir, async (port) => {
      assert.equal((await timeProject(port, 'undo')).events.at(-1)?.type, 'done');
      const untouched = readFileSync(join(projectDir, PROJECT_FILE), 'utf8');
      assert.equal((await pickWord(port, 'undo', 'lyr_cards', 22)).response.status, 200);
      const picked = readFileSync(join(projectDir, PROJECT_FILE), 'utf8');
      const retimed = await timeProject(port, 'undo');
      assert.equal(retimed.events.at(-1)?.type, 'done', JSON.stringify(retimed.events.at(-1)));
      const timed = readFileSync(join(projectDir, PROJECT_FILE), 'utf8');

      /** @param {'undo' | 'redo'} direction */
      const stepHistory = async (direction) => {
        const response = await fetch(`http://127.0.0.1:${port}/api/projects/undo/history/${direction}`, { method: 'POST' });
        assert.equal(response.status, 200, await response.text());
      };
      await stepHistory('undo');
      assert.equal(readFileSync(join(projectDir, PROJECT_FILE), 'utf8'), picked, 'undo timing keeps the pick');
      assert.equal(sceneTies(projectDir, 'scn_004')[2].picked, true);
      await stepHistory('undo');
      assert.equal(readFileSync(join(projectDir, PROJECT_FILE), 'utf8'), untouched, 'undo the pick');
      assert.equal(sceneTies(projectDir, 'scn_004')[2].picked, false);
      await stepHistory('redo');
      assert.equal(readFileSync(join(projectDir, PROJECT_FILE), 'utf8'), picked, 'redo the pick');
      assert.equal(sceneTies(projectDir, 'scn_004')[2].picked, true);
      await stepHistory('redo');
      assert.equal(readFileSync(join(projectDir, PROJECT_FILE), 'utf8'), timed, 'redo the timing');
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('schema 7 archives open at the current version with every tie set by the rule, and time as before', async () => {
  const archived = join(ROOT, 'fixtures', 'archived-projects', 'anchored-v7');
  assert.equal(statSync(join(archived, PROJECT_FILE)).isFile(), true);
  assert.equal(JSON.parse(readFileSync(join(archived, PROJECT_FILE), 'utf8')).schemaVersion, 7);
  const dir = mkdtempSync(join(tmpdir(), 'archive-v7-'));
  try {
    cpSync(archived, dir, { recursive: true });
    const opened = loadProject(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.ok ? null : opened.errors));
    if (!opened.ok) return;
    assert.equal(opened.project.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.equal(PROJECT_SCHEMA_VERSION, 12);
    const cues = opened.project.scenes.flatMap((scene) => scene.objectCues);
    assert.deepEqual(cues.map((cue) => cue.anchor?.wordIndex), [0, 2, 2], 'the archived ties are kept');
    assert.ok(cues.every((cue) => cue.anchorPicked !== true), 'a migrated tie counts as set by the rule');

    // Timing the migrated project re-ties every drawing to the scene opening word, as it did before.
    const projectsDir = mkdtempSync(join(tmpdir(), 'archive-v7-studio-'));
    try {
      cpSync(archived, join(projectsDir, 'old'), { recursive: true });
      await withStudio(projectsDir, async (port) => {
        const timed = await fetchNdjson(port, '/api/projects/old/time-to-narration', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ scenes: [{ sceneId: 'scn_intro', phrase: 'Choose your desk' }] }),
        });
        assert.equal(timed.events.at(-1)?.type, 'done', JSON.stringify(timed.events.at(-1)));
        const after = savedTies(join(projectsDir, 'old'));
        assert.deepEqual(after[0].objects.map((o) => [o.wordIndex, o.picked]), [[0, false], [0, false], [0, false]]);
      });
    } finally {
      cleanup(projectsDir);
    }
  } finally {
    cleanup(dir);
  }
});

test('a history failure after the match write reports an uncertain save', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-time-history-failure-'));
  try {
    const projectDir = saveTimedProject(projectsDir, 'history-failure');
    const projectFile = join(projectDir, PROJECT_FILE);
    const before = readFileSync(projectFile);
    mkdirSync(join(projectDir, 'history'));
    writeFileSync(join(projectDir, 'history', 'log.json'), '{invalid');
    await withStudio(projectsDir, async (port) => {
      const { events } = await fetchNdjson(port, '/api/projects/history-failure/time-to-narration', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ scenes: Object.entries(PHRASES).map(([sceneId, phrase]) => ({ sceneId, phrase })) }),
      });
      const failure = events.at(-1);
      assert.equal(failure?.type, 'error');
      assert.equal(failure?.errors?.[0]?.code, 'history.unreadable');
      assert.equal(failure?.uncertain, true, 'A failed history write cannot promise the project stayed unchanged');
      assert.notDeepEqual(readFileSync(projectFile), before, 'The project may have been saved before history failed');
    });
  } finally {
    cleanup(projectsDir);
  }
});
