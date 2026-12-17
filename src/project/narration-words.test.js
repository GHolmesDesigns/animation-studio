import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene, TICKS_PER_FRAME } from '../scene/index.js';
import {
  PROJECT_FILE, PROJECT_SCHEMA_VERSION, ProjectPreview, ProjectSession,
  loadProject, migrateProjectDocument, remasterScene, saveProject, secondsToTicks,
} from './index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const WORDS_FIXTURE = join(ROOT, 'fixtures', 'narration-words');
const ARCHIVED = join(ROOT, 'fixtures', 'archived-projects');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @param {import('../scene/import-prepared-scene.js').Scene} scene */
function approve(scene) {
  return /** @type {const} */ ({
    status: 'approved',
    sceneId: scene.id,
    sourceSha256: createHash('sha256').update('word-timings').digest('hex'),
    paths: scene.paths.map((p) => ({
      ...p,
      points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
    })),
    drawOrder: [...scene.drawOrder],
    reviewedRegions: [{ id: 'reg_overlap', note: 'Checked.' }],
    revision: 1,
  });
}

/** @returns {import('../scene/import-prepared-scene.js').Scene} */
function scene() {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return remasterScene(imported.scene, 'scn_intro', 'Intro');
}

/**
 * @param {string} dir
 * @param {{ narration?: boolean, approveScene?: boolean }} [options]
 */
function openSession(dir, options = {}) {
  const session = new ProjectSession();
  const entry = scene();
  assert.equal(session.create('prj_words', 'Word timings', [{
    scene: entry,
    approval: options.approveScene ? approve(entry) : undefined,
  }]).ok, true);
  if (options.narration !== false) {
    const wav = join(dir, 'voice.wav');
    writeFileSync(wav, buildPcmWav({ durationTicks: 2 * 600, sampleRate: 44100, channels: 1 }));
    const imported = session.importNarration(wav);
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    assert.equal(imported.clearedWords, false);
  }
  assert.equal(session.save(dir).ok, true, JSON.stringify(session.project ? null : 'save failed'));
  return session;
}

/**
 * @param {string} sha256
 * @param {ReadonlyArray<{ text: string, startSeconds: number, endSeconds: number }>} words
 * @param {{ engine?: string, model?: string }} [source]
 */
function timingsFile(sha256, words, source = {}) {
  return {
    narrationSha256: sha256,
    engine: source.engine ?? 'fixture-aligner',
    model: source.model ?? 'hand-timed',
    words,
  };
}

/** @param {string} dir @param {string} name @param {unknown} body */
function writeTimings(dir, name, body) {
  const path = join(dir, name);
  writeFileSync(path, `${JSON.stringify(body, null, 2)}\n`);
  return path;
}

/** @param {import('./io.js').Project} project */
function timingSnapshot(project) {
  return project.scenes.map((entry) => ({
    cueTicks: entry.cueTicks,
    holdTicks: entry.holdTicks,
    objectCues: entry.objectCues.map((cue) => ({
      layerId: cue.layerId,
      cueTicks: cue.cueTicks,
      drawDurationTicks: cue.drawDurationTicks,
      reveal: { ...cue.reveal },
    })),
    strokes: entry.timing.strokes.map((stroke) => ({
      pathId: stroke.pathId,
      startTicks: stroke.startTicks,
      endTicks: stroke.endTicks,
    })),
  }));
}

/** @param {import('./io.js').Project} project */
function frameHash(project) {
  const preview = new ProjectPreview(project, 'scn_intro');
  preview.seek(3);
  const bitmap = preview.render();
  assert.ok(bitmap);
  return createHash('sha256').update(bitmap.data).digest('hex');
}

test('seconds round to the nearest tick', () => {
  assert.equal(secondsToTicks(0), 0);
  assert.equal(secondsToTicks(0.5), 300);
  assert.equal(secondsToTicks(0.501), 301);
  assert.equal(secondsToTicks(1), 600);
});

test('importing a valid file, saving and reopening keeps the words, ticks and source', () => {
  const dir = mkdtempSync(join(tmpdir(), 'words-round-'));
  try {
    const session = new ProjectSession();
    const entry = scene();
    assert.equal(session.create('prj_words', 'Word timings', [{ scene: entry }]).ok, true);
    const wavPath = join(WORDS_FIXTURE, 'voice.wav');
    const importedAudio = session.importNarration(wavPath);
    assert.equal(importedAudio.ok, true, JSON.stringify(importedAudio.errors));
    assert.equal(session.save(dir).ok, true);
    assert.ok(session.project?.narration);
    assert.equal(session.project.narration.words, null);
    assert.equal(session.project.narration.wordsSource, null);

    const timingsPath = join(WORDS_FIXTURE, 'words.json');
    const file = JSON.parse(readFileSync(timingsPath, 'utf8'));
    assert.equal(file.narrationSha256, session.project.narration.sha256);

    const imported = session.importNarrationWords(timingsPath);
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    assert.equal(imported.wordCount, 3);
    assert.equal(session.save(dir).ok, true);
    session.close();

    const reopened = session.open(dir);
    assert.equal(reopened.ok, true, JSON.stringify(reopened.errors));
    const narration = session.project?.narration;
    assert.ok(narration);
    assert.deepEqual(narration.words, [
      { text: 'alpha', startTicks: 0, endTicks: 300 },
      { text: 'beta', startTicks: 301, endTicks: 600 },
      { text: 'gamma', startTicks: 600, endTicks: 1200 },
    ]);
    assert.deepEqual(narration.wordsSource, {
      engine: 'fixture-aligner',
      model: 'hand-timed',
      narrationSha256: narration.sha256,
    });
    assert.equal(session.project?.schemaVersion, PROJECT_SCHEMA_VERSION);
  } finally {
    cleanup(dir);
  }
});

test('a narration hash mismatch is refused and the project on disk is unchanged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'words-sha-'));
  try {
    const session = openSession(dir);
    const open = session.project;
    assert.ok(open?.narration);
    const path = writeTimings(dir, 'mismatch.json', timingsFile('0'.repeat(64), [
      { text: 'alpha', startSeconds: 0, endSeconds: 0.5 },
    ]));
    const before = readFileSync(join(dir, PROJECT_FILE));
    const wavBefore = readFileSync(join(dir, ...open.narration.file.split('/')));

    const refused = session.importNarrationWords(path);
    assert.equal(refused.ok, false);
    assert.ok(refused.errors.some((error) => error.code === 'words.sha-mismatch'));
    assert.equal(session.project, open);

    const run = spawnSync(process.execPath, [
      join(ROOT, 'scripts', 'import-narration-words.mjs'),
      dir,
      path,
    ], { encoding: 'utf8' });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /\[words\.sha-mismatch\]/);
    assert.deepEqual(readFileSync(join(dir, PROJECT_FILE)), before);
    assert.deepEqual(readFileSync(join(dir, ...open.narration.file.split('/'))), wavBefore);
  } finally {
    cleanup(dir);
  }
});

test('overlapping, out-of-order, out-of-range and empty-text words are refused with the word index', () => {
  const dir = mkdtempSync(join(tmpdir(), 'words-refuse-'));
  try {
    const session = openSession(dir);
    const sha256 = session.project?.narration?.sha256;
    assert.ok(sha256);
    const open = session.project;

    /** @type {Array<[string, unknown, string]>} */
    const cases = [
      ['empty.json', timingsFile(sha256, [
        { text: 'alpha', startSeconds: 0, endSeconds: 0.4 },
        { text: '  ', startSeconds: 0.4, endSeconds: 0.8 },
      ]), 'words.empty-text.1'],
      ['order.json', timingsFile(sha256, [
        { text: 'later', startSeconds: 0.5, endSeconds: 1 },
        { text: 'earlier', startSeconds: 0, endSeconds: 0.4 },
      ]), 'words.out-of-order.1'],
      ['overlap.json', timingsFile(sha256, [
        { text: 'alpha', startSeconds: 0, endSeconds: 0.6 },
        { text: 'beta', startSeconds: 0.4, endSeconds: 1 },
      ]), 'words.overlap.1'],
      ['range.json', timingsFile(sha256, [
        { text: 'alpha', startSeconds: 0, endSeconds: 0.4 },
        { text: 'past', startSeconds: 1.2, endSeconds: 2.5 },
      ]), 'words.out-of-range.1'],
    ];

    for (const [name, body, code] of cases) {
      const path = writeTimings(dir, name, body);
      const refused = session.importNarrationWords(path);
      assert.equal(refused.ok, false, name);
      assert.ok(refused.errors.some((error) => error.code === code), `${name}: ${JSON.stringify(refused.errors)}`);
      assert.equal(session.project, open, name);
    }

    const bare = new ProjectSession();
    assert.equal(bare.create('prj_words', 'No narration', [{ scene: scene() }]).ok, true);
    const noNarration = bare.importNarrationWords(join(dir, 'empty.json'));
    assert.equal(noNarration.ok, false);
    assert.ok(noNarration.errors.some((error) => error.code === 'words.no-narration'));
    assert.equal(bare.project?.narration, null);
  } finally {
    cleanup(dir);
  }
});

test('archived projects preserve existing narration words and leave absent words null', () => {
  const versions = readdirSync(ARCHIVED).filter((name) => name.startsWith('v'));
  assert.ok(versions.includes('v1'));
  assert.ok(versions.includes('v4'));
  assert.ok(versions.includes('v11'));

  for (const version of versions) {
    const folder = join(ARCHIVED, version);
    const raw = JSON.parse(readFileSync(join(folder, PROJECT_FILE), 'utf8'));
    const words = raw.narration?.words ?? null;
    const wordsSource = raw.narration?.wordsSource ?? null;
    const migrated = migrateProjectDocument(raw);
    assert.equal(migrated.ok, true, version);
    assert.equal(migrated.document.schemaVersion, PROJECT_SCHEMA_VERSION);
    if (raw.narration == null) {
      assert.equal(migrated.document.narration, null, version);
    } else {
      assert.deepEqual(migrated.document.narration.words, words, version);
      assert.deepEqual(migrated.document.narration.wordsSource, wordsSource, version);
    }

    const opened = loadProject(folder);
    assert.equal(opened.ok, true, `${version}: ${JSON.stringify(opened.errors)}`);
    assert.equal(opened.project.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.deepEqual(opened.project.narration?.words ?? null, words, version);
    assert.deepEqual(opened.project.narration?.wordsSource ?? null, wordsSource, version);
    const roundTrip = mkdtempSync(join(tmpdir(), 'words-archive-'));
    try {
      const saved = saveProject(roundTrip, opened.project);
      assert.equal(saved.ok, true, `${version}: ${JSON.stringify(saved.errors)}`);
      const reopened = loadProject(roundTrip);
      assert.equal(reopened.ok, true, `${version}: ${JSON.stringify(reopened.errors)}`);
      assert.deepEqual(reopened.project.narration?.words ?? null, words, version);
      assert.deepEqual(reopened.project.narration?.wordsSource ?? null, wordsSource, version);
    } finally {
      cleanup(roundTrip);
    }
    assert.deepEqual(
      opened.project.scenes.map((entry) => entry.scene.id),
      raw.scenes.map((entry) => entry.id),
    );
    assert.deepEqual(
      opened.project.scenes.map((entry) => entry.cueTicks),
      raw.scenes.map((entry) => entry.cueTicks ?? 0),
    );
  }

  const rawV4 = JSON.parse(readFileSync(join(ARCHIVED, 'v4', PROJECT_FILE), 'utf8'));
  assert.equal(rawV4.schemaVersion, 4);
  assert.equal(Object.prototype.hasOwnProperty.call(rawV4.narration, 'words'), false);
  const openedV4 = loadProject(join(ARCHIVED, 'v4'));
  assert.equal(openedV4.ok, true, JSON.stringify(openedV4.errors));
  assert.equal(openedV4.project.narration?.words, null);
  assert.equal(openedV4.project.narration?.wordsSource, null);
  assert.equal(openedV4.project.narration?.sha256, rawV4.narration.sha256);
});

test('replacing the narration clears the words and reports it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'words-clear-'));
  try {
    const session = openSession(dir);
    const sha256 = session.project?.narration?.sha256;
    assert.ok(sha256);
    const path = writeTimings(dir, 'words.json', timingsFile(sha256, [
      { text: 'alpha', startSeconds: 0, endSeconds: 0.5 },
      { text: 'beta', startSeconds: 0.5, endSeconds: 1 },
    ]));
    assert.equal(session.importNarrationWords(path).ok, true);
    assert.equal(session.project?.narration?.words?.length, 2);

    const replacement = join(dir, 'other.wav');
    writeFileSync(replacement, buildPcmWav({ durationTicks: 3 * 600, sampleRate: 44100, channels: 1 }));
    const replaced = session.importNarration(replacement);
    assert.equal(replaced.ok, true, JSON.stringify(replaced.errors));
    assert.equal(replaced.clearedWords, true);
    assert.equal(session.project?.narration?.words, null);
    assert.equal(session.project?.narration?.wordsSource, null);
    assert.equal(session.save(dir).ok, true);
    session.close();
    assert.equal(session.open(dir).ok, true);
    assert.equal(session.project?.narration?.words, null);
    assert.equal(session.project?.narration?.wordsSource, null);

    const again = session.importNarration(replacement);
    assert.equal(again.ok, true, JSON.stringify(again.errors));
    assert.equal(again.clearedWords, false);
  } finally {
    cleanup(dir);
  }
});

test('freezing before and after importing words keeps the same render inputs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'words-freeze-'));
  try {
    const session = openSession(dir, { approveScene: true });
    assert.ok(session.project);
    const beforeTiming = timingSnapshot(session.project);
    const beforeFrame = frameHash(session.project);
    const frozenBefore = session.freeze('cut_before');
    assert.equal(frozenBefore.ok, true, JSON.stringify(frozenBefore.errors));

    const sha256 = session.project.narration?.sha256;
    assert.ok(sha256);
    const path = writeTimings(dir, 'words.json', timingsFile(sha256, [
      { text: 'alpha', startSeconds: 0, endSeconds: 0.5 },
      { text: 'beta', startSeconds: 0.5, endSeconds: 1.5 },
    ]));
    const run = spawnSync(process.execPath, [
      join(ROOT, 'scripts', 'import-narration-words.mjs'),
      dir,
      path,
    ], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /Imported 2 words\./);
    assert.match(run.stdout, /First: "alpha" 0-300 ticks/);
    assert.match(run.stdout, /Last: "beta" 300-900 ticks/);

    assert.equal(session.open(dir).ok, true);
    assert.ok(session.project);
    assert.deepEqual(timingSnapshot(session.project), beforeTiming);
    assert.equal(frameHash(session.project), beforeFrame);

    const frozenAfter = session.freeze('cut_after');
    assert.equal(frozenAfter.ok, true, JSON.stringify(frozenAfter.errors));
    const beforeDoc = structuredClone(frozenBefore.snapshot.document);
    const afterDoc = structuredClone(frozenAfter.snapshot.document);
    assert.notDeepEqual(beforeDoc.narration?.words, afterDoc.narration?.words);
    assert.deepEqual(afterDoc.narration?.words, [
      { text: 'alpha', startTicks: 0, endTicks: 300 },
      { text: 'beta', startTicks: 300, endTicks: 900 },
    ]);

    /** @param {Record<string, unknown>} document */
    const renderInputs = (document) => {
      const copy = structuredClone(document);
      delete copy.id;
      const narration = /** @type {Record<string, unknown> | null} */ (copy.narration);
      if (narration) {
        delete narration.words;
        delete narration.wordsSource;
      }
      return JSON.stringify(copy);
    };
    assert.equal(renderInputs(afterDoc), renderInputs(beforeDoc));
    assert.equal(
      createHash('sha256').update(readFileSync(join(dir, 'renders', 'cut_before', 'narration', 'voice.wav'))).digest('hex'),
      createHash('sha256').update(readFileSync(join(dir, 'renders', 'cut_after', 'narration', 'voice.wav'))).digest('hex'),
    );
  } finally {
    cleanup(dir);
  }
});
