import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene } from '../scene/index.js';
import { ProjectSession, remasterScene, secondsToTicks } from '../project/index.js';
import {
  formatWordsFile, missingWhisperFilter, parseWhisperFilterOutput, transcribe, transcribeProjectFolder,
  transcribeToFile, whisperFilterGraph,
} from './stt.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const RECORDED = join(ROOT, 'fixtures', 'speech', 'whisper-filter.jsonl');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** A filter run here would load a model. Tests must not reach it. */
function forbidFilter() {
  throw new Error('FFmpeg ran in a unit test');
}

/**
 * @param {string} dir
 * @param {string} [name]
 */
function modelFile(dir, name = 'ggml-base.en.bin') {
  const path = join(dir, name);
  writeFileSync(path, 'model');
  return path;
}

/** @param {string} dir @param {Buffer} wav */
function saveNarrationProject(dir, wav) {
  const session = new ProjectSession();
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  const entry = remasterScene(imported.scene, 'scn_intro', 'Intro');
  assert.equal(session.create('prj_stt', 'Transcribe', [{ scene: entry }]).ok, true);
  const wavPath = join(dir, 'voice.wav');
  writeFileSync(wavPath, wav);
  const audio = session.importNarration(wavPath);
  assert.equal(audio.ok, true, JSON.stringify(audio.errors));
  assert.equal(session.save(dir).ok, true);
  return session;
}

test('a missing whisper filter is a named refusal and other filter failures are not', () => {
  const named = missingWhisperFilter("[AVFilterGraph] No such filter: 'whisper'\nError opening output files: Filter not found");
  assert.ok(named);
  assert.equal(named.code, 'whisper.missing');
  assert.match(named.message, /whisper filter/);
  assert.equal(missingWhisperFilter('Error while filtering: Invalid argument'), null);
  assert.equal(missingWhisperFilter(''), null);
});

test('the whisper filter graph asks for one word per segment on the CPU', () => {
  const graph = whisperFilterGraph({
    modelPath: 'C:\\Users\\garni\\whisper-models\\ggml-base.en.bin',
    destination: 'C:\\Users\\garni\\AppData\\Local\\Temp\\out.json',
    audioSeconds: 32.87,
  });
  assert.equal(
    graph,
    'whisper=model=C\\\\:/Users/garni/whisper-models/ggml-base.en.bin:language=en:use_gpu=0:destination=C\\\\:/Users/garni/AppData/Local/Temp/out.json:format=json:max_len=1:queue=38',
  );
  assert.equal(
    whisperFilterGraph({
      modelPath: 'C:/Animation Studio/model.bin',
      destination: 'C:/Temp/out.json',
      audioSeconds: 1,
    }),
    'whisper=model=C\\\\:/Animation\\\\ Studio/model.bin:language=en:use_gpu=0:destination=C\\\\:/Temp/out.json:format=json:max_len=1:queue=6',
  );
});

test('recorded whisper filter output becomes ordered word timings', () => {
  const parsed = parseWhisperFilterOutput(readFileSync(RECORDED, 'utf8'));
  assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
  assert.deepEqual(parsed.words, [
    { text: '[MUSIC]', startSeconds: 0.62, endSeconds: 4.76 },
    { text: 'The', startSeconds: 4.76, endSeconds: 5.38 },
    { text: 'work', startSeconds: 5.38, endSeconds: 5.45 },
    { text: 'outgrew', startSeconds: 5.45, endSeconds: 6.09 },
    { text: 'the', startSeconds: 6.09, endSeconds: 6.38 },
    { text: 'tools,', startSeconds: 6.38, endSeconds: 7.08 },
    { text: 'tasks,', startSeconds: 7.08, endSeconds: 7.92 },
    { text: 'briefs,', startSeconds: 7.92, endSeconds: 8.64 },
  ]);
});

test('malformed whisper output is refused with a named reason', () => {
  /** @type {Array<[string, string]>} */
  const cases = [
    ['', 'no word segments'],
    ['not-json', 'not a JSON object'],
    ['{"start":0,"end":10,"text":"hi","extra":true}', 'only start, end, and text'],
    ['{"start":0,"end":10,"text":"  "}', 'empty text'],
    ['{"start":0,"end":10,"text":"a"}\n{"start":5,"end":20,"text":"b"}', 'overlaps'],
    ['{"start":10,"end":10,"text":"a"}', 'ends before it starts'],
  ];
  for (const [output, reason] of cases) {
    const parsed = parseWhisperFilterOutput(output);
    assert.equal(parsed.ok, false, output);
    assert.equal(parsed.errors[0].code, 'transcription.malformed', output);
    assert.match(parsed.errors[0].message, new RegExp(reason), output);
  }
});

test('a missing model, an unreadable model, and an unsupported WAV write no words file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stt-refuse-'));
  try {
    const wav = join(dir, 'voice.wav');
    const bad = join(dir, 'notes.txt');
    const outPath = join(dir, 'words.json');
    writeFileSync(wav, buildPcmWav({ durationTicks: 600 }));
    writeFileSync(bad, 'not a wav');
    writeFileSync(outPath, 'keep');
    const before = readFileSync(outPath);
    const model = modelFile(dir);

    /** @type {Array<[Record<string, string | undefined>, string, string]>} */
    const cases = [
      [{}, wav, 'model.missing'],
      [{ WHISPER_MODEL: '   ' }, wav, 'model.missing'],
      [{ WHISPER_MODEL: join(dir, 'missing.bin') }, wav, 'model.unreadable'],
      [{ WHISPER_MODEL: model }, bad, 'narration.unsupported'],
    ];
    for (const [env, audio, code] of cases) {
      const result = transcribeToFile({
        audio,
        outPath,
        env,
        runFilter: forbidFilter,
      });
      assert.equal(result.ok, false, code);
      assert.equal(result.errors[0].code, code);
      assert.deepEqual(readFileSync(outPath), before);
    }
  } finally {
    cleanup(dir);
  }
});

test('a transcription records provider, model, audio seconds, and a zero unit cost', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stt-cost-'));
  try {
    const wav = join(dir, 'voice.wav');
    writeFileSync(wav, buildPcmWav({ durationTicks: 600 }));
    const result = transcribe({
      audio: wav,
      env: { WHISPER_MODEL: modelFile(dir) },
      runFilter: () => ({ ok: true, output: '{"start":0,"end":400,"text":"alpha"}\n' }),
    });
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.deepEqual(result.cost, {
      provider: 'whisper.cpp',
      model: 'ggml-base.en.bin',
      units: 1,
      unitCost: 0,
      total: 0,
    });

    const malformed = transcribe({
      audio: wav,
      env: { WHISPER_MODEL: modelFile(dir) },
      runFilter: () => ({ ok: true, output: 'not-json' }),
    });
    assert.equal(malformed.ok, false);
    assert.equal(malformed.errors[0].code, 'transcription.malformed');
    assert.deepEqual(malformed.cost, result.cost);

    const refused = transcribe({ audio: wav, env: {}, runFilter: forbidFilter });
    assert.equal(refused.ok, false);
    assert.equal(refused.cost, undefined);
  } finally {
    cleanup(dir);
  }
});

test('words that sit outside the narration are refused and no file is written', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stt-range-'));
  try {
    const wav = join(dir, 'voice.wav');
    const outPath = join(dir, 'words.json');
    writeFileSync(wav, buildPcmWav({ durationTicks: 600 }));
    writeFileSync(outPath, 'keep');
    const result = transcribeToFile({
      audio: wav,
      outPath,
      env: { WHISPER_MODEL: modelFile(dir) },
      runFilter: () => ({ ok: true, output: readFileSync(RECORDED, 'utf8') }),
    });
    assert.equal(result.ok, false);
    assert.equal(result.errors[0].code, 'words.out-of-range');
    assert.equal(readFileSync(outPath, 'utf8'), 'keep');
  } finally {
    cleanup(dir);
  }
});

test('a timings file from the recorded transcript imports onto the project narration', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stt-import-'));
  try {
    const wav = buildPcmWav({ durationTicks: 9 * 600 });
    const session = saveNarrationProject(dir, wav);
    const narration = session.project?.narration;
    assert.ok(narration);
    const outPath = join(dir, 'words.json');
    /** @type {string | undefined} */
    let seenGraph;
    const first = transcribeProjectFolder({
      projectDir: dir,
      outPath,
      env: { WHISPER_MODEL: modelFile(dir) },
      runFilter: (request) => {
        seenGraph = request.graph;
        return { ok: true, output: readFileSync(RECORDED, 'utf8') };
      },
    });
    assert.equal(first.ok, true, JSON.stringify(first.errors));
    assert.match(seenGraph ?? '', /use_gpu=0/);
    assert.match(seenGraph ?? '', /max_len=1/);
    assert.match(seenGraph ?? '', /format=json/);
    const bytes = readFileSync(outPath);

    const second = transcribeProjectFolder({
      projectDir: dir,
      outPath,
      env: { WHISPER_MODEL: modelFile(dir) },
      runFilter: () => ({ ok: true, output: readFileSync(RECORDED, 'utf8') }),
    });
    assert.equal(second.ok, true, JSON.stringify(second.errors));
    assert.deepEqual(readFileSync(outPath), bytes);

    const file = JSON.parse(bytes.toString('utf8'));
    assert.equal(file.narrationSha256, narration.sha256);
    assert.equal(file.engine, 'whisper.cpp');
    assert.equal(file.model, 'ggml-base.en.bin');
    assert.equal(formatWordsFile(file), bytes.toString('utf8'));

    const imported = session.importNarrationWords(outPath);
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    assert.equal(imported.wordCount, 8);
    assert.deepEqual(session.project?.narration?.words?.[0], {
      text: '[MUSIC]',
      startTicks: secondsToTicks(0.62),
      endTicks: secondsToTicks(4.76),
    });
    assert.equal(session.project?.narration?.words?.[1]?.text, 'The');
    assert.equal(session.project?.narration?.wordsSource?.engine, 'whisper.cpp');
    assert.equal(session.project?.narration?.wordsSource?.narrationSha256, narration.sha256);
  } finally {
    cleanup(dir);
  }
});

test('the transcribe command refuses a missing model and leaves the words file unwritten', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stt-cli-'));
  try {
    saveNarrationProject(dir, buildPcmWav({ durationTicks: 600 }));
    const outPath = join(dir, 'words.json');
    writeFileSync(outPath, 'keep');
    const run = spawnSync(process.execPath, [
      join(ROOT, 'scripts', 'transcribe-narration.mjs'),
      dir,
      '--out',
      outPath,
    ], {
      encoding: 'utf8',
      env: { ...process.env, WHISPER_MODEL: '' },
    });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /\[model\.missing\]/);
    assert.equal(readFileSync(outPath, 'utf8'), 'keep');

    const usage = spawnSync(process.execPath, [
      join(ROOT, 'scripts', 'transcribe-narration.mjs'),
    ], { encoding: 'utf8' });
    assert.equal(usage.status, 2);
    assert.match(usage.stderr, /--out/);
  } finally {
    cleanup(dir);
  }
});
