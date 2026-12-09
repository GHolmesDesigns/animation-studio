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
    ['{"start":10,"end":5,"text":"a"}', 'ends before it starts'],
    ['{"start":-5,"end":5,"text":"a"}', 'ends before it starts'],
  ];
  for (const [output, reason] of cases) {
    const parsed = parseWhisperFilterOutput(output);
    assert.equal(parsed.ok, false, output);
    assert.equal(parsed.errors[0].code, 'transcription.malformed', output);
    assert.match(parsed.errors[0].message, new RegExp(reason), output);
  }
});

/** @param {Array<[string, number, number]>} rows */
const lines = (rows) => rows.map(([text, start, end]) => JSON.stringify({ start, end, text })).join('\n');

test('one zero-length word after a pause takes half of the next word span', () => {
  const parsed = parseWhisperFilterOutput(lines([
    ['Hello', 1000, 1400],
    ['Send', 12840, 12840],
    ['me', 12840, 13240],
    ['now', 13240, 13500],
  ]));
  assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
  assert.deepEqual(parsed.words, [
    { text: 'Hello', startSeconds: 1, endSeconds: 1.4 },
    { text: 'Send', startSeconds: 12.84, endSeconds: 13.04 },
    { text: 'me', startSeconds: 13.04, endSeconds: 13.24 },
    { text: 'now', startSeconds: 13.24, endSeconds: 13.5 },
  ]);
});

test('three zero-length words in a row share the next span evenly and in order', () => {
  const parsed = parseWhisperFilterOutput(lines([
    ['Send', 12000, 12000],
    ['me', 12000, 12000],
    ['your', 12000, 12000],
    ['plan', 12000, 12400],
  ]));
  assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
  assert.deepEqual(parsed.words.map((w) => w.text), ['Send', 'me', 'your', 'plan']);
  assert.equal(parsed.words[0].startSeconds, 12);
  assert.equal(parsed.words[3].endSeconds, 12.4);
  for (let i = 0; i < 4; i += 1) {
    assert.ok(Math.abs((parsed.words[i].endSeconds - parsed.words[i].startSeconds) - 0.1) < 1e-9);
    if (i > 0) assert.equal(parsed.words[i].startSeconds, parsed.words[i - 1].endSeconds);
  }
});

test('a zero-length word keeps its own start when the next word starts later', () => {
  const parsed = parseWhisperFilterOutput(lines([['Every', 43160, 43160], ['step', 43360, 43760]]));
  assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
  assert.equal(parsed.words[0].startSeconds, 43.16);
  assert.equal(parsed.words[1].endSeconds, 43.76);
  assert.equal(parsed.words[0].endSeconds, parsed.words[1].startSeconds);
});

test('a transcript with no zero-length word parses exactly as before', () => {
  const recorded = readFileSync(RECORDED, 'utf8');
  const parsed = parseWhisperFilterOutput(recorded);
  assert.equal(parsed.ok, true);
  const expected = recorded.split(/\r?\n/).filter((l) => l.trim() !== '').map((l) => {
    const o = JSON.parse(l);
    return { text: o.text.trim(), startSeconds: o.start / 1000, endSeconds: o.end / 1000 };
  });
  assert.deepEqual(parsed.words, expected);
  assert.equal(
    formatWordsFile({ narrationSha256: 'a'.repeat(64), model: 'm.bin', words: parsed.words }),
    formatWordsFile({ narrationSha256: 'a'.repeat(64), model: 'm.bin', words: expected }),
  );
});

test('zero-length words with nothing after them, or too little span, are still refused', () => {
  /** @type {Array<[string, string]>} */
  const cases = [
    [lines([['a', 0, 100], ['b', 500, 500]]), 'no later word'],
    [lines([['a', 0, 100], ['b', 500, 500], ['c', 500, 500]]), 'no later word'],
    [lines([['a', 500, 500], ['b', 500, 501]]), 'too short for one tick'],
    [lines([['a', 0, 100], ['b', 50, 50], ['c', 60, 200]]), 'overlaps'],
    [lines([['a', 0, 100], ['b', 500, 400]]), 'ends before it starts'],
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
