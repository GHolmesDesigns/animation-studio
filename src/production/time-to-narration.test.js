// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene, TICKS_PER_SECOND } from '../scene/index.js';
import { ProjectSession, remasterScene, secondsToTicks } from '../project/index.js';
import { applyTimeToNarration, discoverWipeLayerNames, penDelayTicks } from './time-to-narration.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORDS_DOC = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'excerpt-words', 'words.json'), 'utf8'));
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const PHRASES = /** @type {const} */ ({
  '003': 'The work outgrew the tools',
  '004': 'So, I built my way out',
  '005': 'The problem was neither one',
});
const cleanup = (/** @type {string} */ dir) => rmSync(dir, { recursive: true, force: true });

test('penDelayTicks rounds up to whole frames', () => {
  assert.equal(penDelayTicks(420, 400), 20);
  assert.equal(penDelayTicks(420, 420), 0);
  assert.equal(penDelayTicks(0, 100), 0);
});

test('discoverWipeLayerNames lists pathless draw layers only', () => {
  const entry = {
    scene: {
      layers: [
        { id: 'lyr_a', name: 'ink' },
        { id: 'lyr_b', name: 'mark' },
        { id: 'lyr_c', name: 'wipe-plan' },
      ],
      paths: [{ layerId: 'lyr_a' }],
    },
    objectCues: [
      { layerId: 'lyr_b', reveal: { mode: 'draw' } },
      { layerId: 'lyr_c', reveal: { mode: 'wipe' } },
    ],
  };
  assert.deepEqual(discoverWipeLayerNames(entry), ['mark']);
});

/**
 * @param {string} dir
 */
function sessionWithExcerpt(dir) {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.ok ? null : imported.errors));
  if (!imported.ok) throw new Error('fixture');
  const session = new ProjectSession();
  assert.equal(session.create('prj_excerpt', 'Excerpt', [
    { scene: remasterScene(imported.scene, 'scn_003', 'Scene 003') },
    { scene: remasterScene(imported.scene, 'scn_004', 'Scene 004') },
    { scene: remasterScene(imported.scene, 'scn_005', 'Scene 005') },
  ]).ok, true);
  const lastEnd = Math.max(...WORDS_DOC.words.map(/** @param {{ endSeconds: number }} w */ (w) => w.endSeconds));
  const wav = join(dir, 'voice.wav');
  writeFileSync(wav, buildPcmWav({
    durationTicks: Math.ceil(lastEnd + 1) * TICKS_PER_SECOND,
    sampleRate: 44100,
    channels: 1,
  }));
  assert.equal(session.importNarration(wav).ok, true);
  assert.ok(session.project?.narration);
  const wordsPath = join(dir, 'words.json');
  writeFileSync(wordsPath, `${JSON.stringify({
    narrationSha256: session.project.narration.sha256,
    engine: WORDS_DOC.engine,
    model: WORDS_DOC.model,
    words: WORDS_DOC.words,
  })}\n`);
  assert.equal(session.importNarrationWords(wordsPath).ok, true);
  return session;
}

test('applyTimeToNarration sets scene cues and object words from excerpt phrases', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'time-to-narration-'));
  try {
    const session = sessionWithExcerpt(dir);
    /** @type {string[]} */
    const steps = [];
    const timed = await applyTimeToNarration(session, {
      plan: /** @type {any} */ ({
        schemaVersion: 1,
        id: 'excerpt',
        name: 'Excerpt',
        psd: 'a.psd',
        cells: 'cells',
        narration: 'vo.wav',
        scenes: Object.entries(PHRASES).map(([id, phrase]) => ({ id, phrase })),
      }),
      wordsSha256: WORDS_DOC.narrationSha256,
      projectSceneId: (id) => `scn_${id}`,
      onStep: (event) => {
        if (event.ok) steps.push(event.step);
      },
    });
    assert.equal(timed.ok, true, JSON.stringify(timed.ok ? null : timed.errors));
    if (!timed.ok) return;
    assert.deepEqual(steps.filter((s) => s === 'fit').length, 3);
    assert.deepEqual(timed.proposal.scenes.map((s) => s.cue.step), ['first-scene', 'lead', 'lead']);
    assert.deepEqual(timed.proposal.scenes.map((s) => s.cue.frame), [0, 396, 732]);
    assert.deepEqual(
      session.project?.scenes.map((entry) => entry.cueTicks),
      timed.proposal.scenes.map((s) => s.cue.ticks),
    );
    for (const proposed of timed.proposal.scenes) {
      const entry = session.project?.scenes.find((item) => item.scene.id === `scn_${proposed.id}`);
      assert.ok(entry);
      for (const object of proposed.objects) {
        if (object.word === null) continue;
        const layer = entry.scene.layers.find((item) => item.name === object.layer);
        assert.ok(layer, object.layer);
        const cue = entry.objectCues.find((item) => item.layerId === layer.id);
        assert.equal(cue?.anchor?.wordIndex, object.word, `${proposed.id}/${object.layer}`);
      }
    }
  } finally {
    cleanup(dir);
  }
});

test('a missing phrase refuses and leaves the open project cues unchanged', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'time-to-narration-miss-'));
  try {
    const session = sessionWithExcerpt(dir);
    const before = session.project?.scenes.map((entry) => entry.cueTicks);
    const timed = await applyTimeToNarration(session, {
      plan: /** @type {any} */ ({
        schemaVersion: 1,
        id: 'excerpt',
        name: 'Excerpt',
        psd: 'a.psd',
        cells: 'cells',
        narration: 'vo.wav',
        scenes: [
          { id: '003', phrase: PHRASES['003'] },
          { id: '004', phrase: 'So we bought our way out' },
          { id: '005', phrase: PHRASES['005'] },
        ],
      }),
      projectSceneId: (id) => `scn_${id}`,
    });
    assert.equal(timed.ok, false);
    if (timed.ok) return;
    assert.equal(timed.errors[0]?.code, 'phrase.not-found');
    assert.deepEqual(session.project?.scenes.map((entry) => entry.cueTicks), before);
  } finally {
    cleanup(dir);
  }
});

/**
 * Time scene 004 with its three drawings tied to the given words, and read
 * back where each one starts on the whole-video clock.
 * @param {Record<string, number>} words layer name to word index
 */
async function timeSceneWithWords(words) {
  const dir = mkdtempSync(join(tmpdir(), 'time-to-narration-words-'));
  try {
    const session = sessionWithExcerpt(dir);
    const plan = /** @type {any} */ ({
      schemaVersion: 1,
      id: 'excerpt',
      name: 'Excerpt',
      psd: 'a.psd',
      cells: 'cells',
      narration: 'vo.wav',
      scenes: Object.entries(PHRASES).map(([id, phrase]) => ({
        id,
        phrase,
        ...(id === '004'
          ? { objects: Object.fromEntries(Object.entries(words).map(([name, word]) => [name, { word }])) }
          : {}),
      })),
    });
    const timed = await applyTimeToNarration(session, {
      plan,
      wordsSha256: WORDS_DOC.narrationSha256,
      projectSceneId: (id) => `scn_${id}`,
    });
    const entry = session.project?.scenes.find((item) => item.scene.id === 'scn_004');
    return { timed, entry, session, project: session.project };
  } finally {
    cleanup(dir);
  }
}

const SCENE_LEAD_TICKS = 21 * 20;
const wordTicks = (/** @type {number} */ index) => Math.round(WORDS_DOC.words[index].startSeconds * 600);

/**
 * Where each drawing starts relative to its word, on the whole-video clock.
 * @param {NonNullable<Awaited<ReturnType<typeof timeSceneWithWords>>['entry']>} entry
 * @param {Record<string, number>} words
 */
function startErrors(entry, words) {
  return Object.fromEntries(Object.entries(words).map(([name, word]) => {
    const layer = entry.scene.layers.find((item) => item.name === name);
    const cue = entry.objectCues.find((item) => item.layerId === layer?.id);
    assert.ok(cue, name);
    return [name, entry.cueTicks + cue.cueTicks - wordTicks(word)];
  }));
}

test('a scene whose first drawing is tied to a later word starts every drawing on its word', async () => {
  // Regression: the 21-frame scene lead was only made up when the first stroke
  // fell inside the scene wipe, so a first drawing tied to a later word left
  // every drawing in the scene 21 frames early (C146 trial, scene 004).
  const words = { Desk: 19, Laptop: 21, 'Loose cards': 23 };
  const { timed, entry } = await timeSceneWithWords(words);
  assert.equal(timed.ok, true, JSON.stringify(timed.ok ? null : timed.errors));
  assert.ok(timed.ok && entry);
  assert.deepEqual(startErrors(entry, words), { Desk: 0, Laptop: 0, 'Loose cards': 0 });
  // The scene still starts 21 frames before its opening word (word 17).
  assert.equal(entry.cueTicks, Math.floor(wordTicks(17) / 20) * 20 - SCENE_LEAD_TICKS);
  // No pen stroke falls inside the 15-frame wipe or the 6-frame lift after it.
  const firstStroke = Math.min(...entry.timeline.strokes.map((stroke) => stroke.startTicks));
  assert.ok(firstStroke >= SCENE_LEAD_TICKS, `first stroke at ${firstStroke}`);
});

test('a scene whose first drawing is tied to the opening word keeps its timing', async () => {
  const words = { Desk: 17, Laptop: 21, 'Loose cards': 23 };
  const { timed, entry } = await timeSceneWithWords(words);
  assert.equal(timed.ok, true, JSON.stringify(timed.ok ? null : timed.errors));
  assert.ok(timed.ok && entry);
  assert.deepEqual(startErrors(entry, words), { Desk: 0, Laptop: 0, 'Loose cards': 0 });
  assert.equal(entry.cueTicks, Math.floor(wordTicks(17) / 20) * 20 - SCENE_LEAD_TICKS);
  assert.equal(Math.min(...entry.timeline.strokes.map((stroke) => stroke.startTicks)), wordTicks(17) - entry.cueTicks);
});

test('a scene too full to fit after a later first word is still refused and writes nothing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'time-to-narration-full-'));
  try {
    const session = sessionWithExcerpt(dir);
    const projectDir = join(dir, 'project');
    assert.equal(session.save(projectDir).ok, true);
    const onDisk = () => readFileSync(join(projectDir, 'project.json'), 'utf8');
    const before = onDisk();
    // Scene 004's window is about 11 s. Tying its drawings to words 38 to 40, in the
    // last seconds of the window, leaves too little time to draw them.
    const timed = await applyTimeToNarration(session, {
      plan: /** @type {any} */ ({
        schemaVersion: 1,
        id: 'excerpt',
        name: 'Excerpt',
        psd: 'a.psd',
        cells: 'cells',
        narration: 'vo.wav',
        scenes: [
          { id: '003', phrase: PHRASES['003'] },
          { id: '004', phrase: PHRASES['004'], objects: { Desk: { word: 38 }, Laptop: { word: 39 }, 'Loose cards': { word: 40 } } },
          { id: '005', phrase: PHRASES['005'] },
        ],
      }),
      wordsSha256: WORDS_DOC.narrationSha256,
      projectSceneId: (id) => `scn_${id}`,
    });
    assert.equal(timed.ok, false);
    if (timed.ok) return;
    assert.equal(timed.stoppedAt.step, 'fit');
    assert.equal(timed.stoppedAt.scene, '004');
    assert.equal(timed.errors[0]?.code, 'hold.too-short');
    assert.equal(onDisk(), before);
  } finally {
    cleanup(dir);
  }
});
