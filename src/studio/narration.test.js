// @ts-check
// Studio narration upload (C127).
// A short fixture WAV, a generated MP3, and a recorded whisper transcript.
// The transcription step is mocked and never calls a cloud transcriber.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { connect as connectTcp } from 'node:net';
import {
  mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene } from '../scene/index.js';
import { loadProject, ProjectSession, remasterScene, secondsToTicks } from '../project/index.js';
import { createStudioServer } from './http.js';
import { NARRATION_UPLOAD_BYTES } from './narration.js';
import { clearStudioProjectCache } from './projects.js';
import { resolveBinary } from '../project/export-ffmpeg.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const RECORDED = join(ROOT, 'fixtures', 'speech', 'whisper-filter.jsonl');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** A filter run here would load a model. Tests must not reach FFmpeg. */
function forbidFilter() {
  throw new Error('FFmpeg ran in a unit test');
}

/**
 * @param {string} dir
 */
function modelFile(dir) {
  const path = join(dir, 'ggml-base.en.bin');
  writeFileSync(path, 'model');
  return path;
}

/**
 * @param {string} projectsDir
 * @param {string} folderId
 */
function saveSceneProject(projectsDir, folderId) {
  const projectDir = join(projectsDir, folderId);
  const session = new ProjectSession();
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  const scene = remasterScene(imported.scene, 'scn_intro', 'Intro');
  assert.equal(session.create('prj_narr', 'Narration', [{ scene }]).ok, true);
  assert.equal(session.setSceneCue('scn_intro', 0).ok, true);
  assert.equal(session.save(projectDir).ok, true);
  return projectDir;
}

/**
 * File contents only, so a refusal can be compared byte for byte.
 * @param {string} dir
 */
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
      headers: {
        'Content-Length': String(payload.length),
        ...headers,
      },
    }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode ?? 0,
          type: String(res.headers['content-type'] ?? ''),
          raw: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

/**
 * Chunked body, so the server cannot trust Content-Length.
 * @param {number} port
 * @param {string} path
 * @param {Buffer[]} chunks
 */
function postChunked(port, path, chunks) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({
      hostname: '127.0.0.1',
      port,
      path,
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
    }, (res) => {
      /** @type {Buffer[]} */
      const received = [];
      res.on('data', (chunk) => received.push(chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode ?? 0,
          raw: Buffer.concat(received).toString('utf8'),
        });
      });
    });
    req.on('error', reject);
    for (const chunk of chunks) req.write(chunk);
    req.end();
  });
}

/**
 * @param {string} raw
 */
function eventsOf(raw) {
  return raw.split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line));
}

/**
 * @param {string} raw
 */
function jsonOf(raw) {
  return JSON.parse(raw);
}

/**
 * @param {{
 *   projectsDir: string,
 *   narrationUploadBytes?: number,
 *   speech?: { env?: NodeJS.ProcessEnv, runFilter?: (request: unknown) => { ok: true, output: string } | { ok: false, errors: { code: string, path: string, message: string }[] } },
 * }} options
 * @param {(port: number) => Promise<void>} run
 */
async function withStudio(options, run) {
  const studio = createStudioServer({
    host: '127.0.0.1',
    port: 0,
    projectsDir: options.projectsDir,
    narrationUploadBytes: options.narrationUploadBytes,
    speech: options.speech,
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
 * @param {number} durationTicks
 */
function pcmWav(durationTicks) {
  return buildPcmWav({ durationTicks, sampleRate: 44100, channels: 1 });
}

/** Create a short synthetic MP3 with the installed local FFmpeg binary. */
function makeMp3(path, durationSeconds = 2) {
  const ffmpeg = resolveBinary('ffmpeg');
  assert.ok(ffmpeg, 'ffmpeg must be on PATH for MP3 upload tests');
  const result = spawnSync(ffmpeg, [
    '-nostdin', '-v', 'error', '-f', 'lavfi', '-i',
    `sine=frequency=440:sample_rate=44100:duration=${durationSeconds}`,
    '-c:a', 'libmp3lame', '-q:a', '5', '-y', path,
  ], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || 'could not create synthetic MP3');
}

function decodedMp3Duration(path) {
  const ffprobe = resolveBinary('ffprobe');
  assert.ok(ffprobe, 'ffprobe must be on PATH for MP3 upload tests');
  const result = spawnSync(ffprobe, [
    '-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', path,
  ], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || 'could not probe synthetic MP3');
  return Number(result.stdout.trim());
}

test('the narration upload cap is 64 MiB, the same ceiling importNarration already uses', () => {
  assert.equal(NARRATION_UPLOAD_BYTES, 64 * 1024 * 1024);
});

test('uploading a PCM WAV transcribes its words and reopening the project shows them', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-narr-ok-'));
  const scratch = mkdtempSync(join(tmpdir(), 'studio-narr-model-'));
  try {
    const projectDir = saveSceneProject(projectsDir, 'take');
    const wav = pcmWav(9 * 600);
    /** @type {string | undefined} */
    let seenGraph;
    await withStudio({
      projectsDir,
      speech: {
        env: { WHISPER_MODEL: modelFile(scratch) },
        runFilter: (request) => {
          const call = /** @type {{ graph?: string }} */ (request);
          seenGraph = call.graph;
          return { ok: true, output: readFileSync(RECORDED, 'utf8') };
        },
      },
    }, async (port) => {
      const posted = await postRaw(port, '/api/projects/take/narration', wav, {
        'Content-Type': 'audio/wav',
      });
      assert.equal(posted.status, 200, posted.raw);
      assert.match(posted.type, /ndjson/);
      const events = eventsOf(posted.raw);
      assert.equal(events[0].type, 'progress');
      assert.equal(events[0].step, 'saved');
      assert.equal(events[0].durationTicks, 9 * 600);
      assert.equal(events[0].durationSeconds, 9);
      assert.equal(events[0].file, 'narration/narration.wav');
      assert.equal(events[1].step, 'transcribing');
      assert.equal(events[2].type, 'done');
      assert.equal(events[2].ok, true);
      assert.equal(events[2].transcription.ok, true);
      assert.equal(events[2].transcription.wordCount, 8);
      assert.deepEqual(events[2].transcription.cost, {
        provider: 'whisper.cpp',
        model: 'ggml-base.en.bin',
        units: 9,
        unitCost: 0,
        total: 0,
      });
      assert.equal(events[2].project.narration.words[0].text, '[MUSIC]');
      assert.equal(events[2].project.narration.words[0].startTicks, secondsToTicks(0.62));
      assert.match(seenGraph ?? '', /whisper=/);
      assert.match(seenGraph ?? '', /use_gpu=0/);

      const onDisk = readFileSync(join(projectDir, 'narration', 'narration.wav'));
      assert.equal(createHash('sha256').update(onDisk).digest('hex'), events[0].sha256);
      assert.equal(createHash('sha256').update(wav).digest('hex'), events[0].sha256);

      clearStudioProjectCache();
      const reopened = new ProjectSession();
      assert.equal(reopened.open(projectDir).ok, true);
      assert.equal(reopened.project?.narration?.durationTicks, 9 * 600);
      assert.equal(reopened.project?.narration?.words?.[0]?.text, '[MUSIC]');
      assert.equal(reopened.project?.narration?.words?.[0]?.startTicks, secondsToTicks(0.62));
      assert.equal(reopened.project?.narration?.wordsSource?.engine, 'whisper.cpp');

      const listed = await fetch(`http://127.0.0.1:${port}/api/projects/take`);
      const body = await listed.json();
      assert.equal(listed.status, 200);
      assert.equal(body.project.narration.status, 'present');
      assert.equal(body.project.narration.words.length, 8);
      assert.equal(body.project.narration.words[1].text, 'The');
    });
  } finally {
    cleanup(projectsDir);
    cleanup(scratch);
  }
});

test('uploading an MP3 stores bounded PCM WAV narration and transcribes the converted file', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-narr-mp3-'));
  const scratch = mkdtempSync(join(tmpdir(), 'studio-narr-mp3-input-'));
  try {
    const projectDir = saveSceneProject(projectsDir, 'take');
    const mp3Path = join(scratch, 'voice.mp3');
    makeMp3(mp3Path);
    const mp3 = readFileSync(mp3Path);
    const expectedDuration = decodedMp3Duration(mp3Path);
    const tempBefore = readdirSync(tmpdir()).filter((name) => name.startsWith('studio-narration-')).sort();
    /** @type {string | null} */
    let transcribedPath = null;

    await withStudio({
      projectsDir,
      speech: {
        env: { WHISPER_MODEL: modelFile(scratch) },
        runFilter: (request) => {
          const call = /** @type {{ audioPath: string }} */ (request);
          transcribedPath = call.audioPath;
          const wav = readFileSync(call.audioPath);
          assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF');
          assert.equal(wav.subarray(8, 12).toString('ascii'), 'WAVE');
          return { ok: true, output: '{"start":0,"end":500,"text":"hello"}\n' };
        },
      },
    }, async (port) => {
      const posted = await postRaw(port, '/api/projects/take/narration', mp3, {
        'Content-Type': 'audio/mpeg',
      });
      assert.equal(posted.status, 200, posted.raw);
      const events = eventsOf(posted.raw);
      assert.equal(events[0].step, 'saved');
      assert.ok(Math.abs(events[0].durationTicks / 600 - expectedDuration) <= 1 / 30);
      assert.equal(events[2].transcription.ok, true);
      assert.equal(events[2].project.narration.words[0].text, 'hello');
      assert.equal(transcribedPath, join(projectDir, 'narration', events[0].file.split('/').at(-1)));
      const stored = readFileSync(transcribedPath);
      assert.equal(stored.readUInt16LE(22), 1, 'converted audio must preserve its channel count');
      assert.equal(stored.readUInt32LE(24), 44100, 'converted audio must preserve its sample rate');
      assert.equal(stored.readUInt16LE(34), 16, 'converted audio must use 16-bit PCM samples');
      assert.ok(stored.length <= NARRATION_UPLOAD_BYTES);
    });

    assert.deepEqual(
      readdirSync(tmpdir()).filter((name) => name.startsWith('studio-narration-')).sort(),
      tempBefore,
      'the upload and conversion staging directory must be removed after success',
    );
  } finally {
    cleanup(projectsDir);
    cleanup(scratch);
  }
});

test('non-audio named MP3 and an over-limit converted WAV leave prior narration intact and clean temporary files', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-narr-refuse-mp3-'));
  const scratch = mkdtempSync(join(tmpdir(), 'studio-narr-refuse-mp3-input-'));
  try {
    const projectDir = saveSceneProject(projectsDir, 'take');
    const initial = pcmWav(2 * 600);
    const voice = join(scratch, 'voice.wav');
    writeFileSync(voice, initial);
    const session = new ProjectSession();
    assert.equal(session.open(projectDir).ok, true);
    assert.equal(session.importNarration(voice).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    const before = fingerprint(projectDir);

    const mp3Path = join(scratch, 'voice.mp3');
    makeMp3(mp3Path);
    const mp3 = readFileSync(mp3Path);
    const mp3Limit = mp3.length + 128;
    assert.ok(mp3Limit < 44_100 * 2 * 2, 'synthetic MP3 must fit while its PCM WAV exceeds the injected limit');
    const tempBefore = readdirSync(tmpdir()).filter((name) => name.startsWith('studio-narration-')).sort();

    await withStudio({ projectsDir, narrationUploadBytes: mp3Limit, speech: { env: {}, runFilter: forbidFilter } }, async (port) => {
      const fake = await postRaw(port, '/api/projects/take/narration', Buffer.from('not audio, despite the .mp3 name'), {
        'Content-Type': 'audio/mpeg',
      });
      assert.equal(fake.status, 400, fake.raw);
      assert.equal(jsonOf(fake.raw).errors[0].code, 'narration.unsupported');
      assert.equal(fingerprint(projectDir), before);

      const oversized = await postRaw(port, '/api/projects/take/narration', mp3, {
        'Content-Type': 'audio/mpeg',
      });
      assert.equal(oversized.status, 400, oversized.raw);
      assert.equal(jsonOf(oversized.raw).errors[0].code, 'limit.exceeded');
      assert.match(jsonOf(oversized.raw).errors[0].message, /converted WAV/);
      assert.equal(fingerprint(projectDir), before);
    });

    assert.deepEqual(
      readdirSync(tmpdir()).filter((name) => name.startsWith('studio-narration-')).sort(),
      tempBefore,
      'the upload and conversion staging directory must be removed after refusals',
    );
    clearStudioProjectCache();
    const reopened = loadProject(projectDir);
    assert.equal(reopened.ok, true);
    assert.equal(reopened.project.narration?.durationTicks, 2 * 600);
    assert.equal(createHash('sha256').update(reopened.project.narrationBytes).digest('hex'), createHash('sha256').update(initial).digest('hex'));
  } finally {
    cleanup(projectsDir);
    cleanup(scratch);
  }
});

test('without a model on disk the narration saves, words stay empty, and the response names why', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-narr-nomodel-'));
  try {
    const projectDir = saveSceneProject(projectsDir, 'take');
    const wav = pcmWav(2 * 600);
    /** @type {Array<[NodeJS.ProcessEnv, string]>} */
    const cases = [
      [{}, 'model.missing'],
      [{ WHISPER_MODEL: join(projectsDir, 'missing-ggml.bin') }, 'model.unreadable'],
    ];
    for (const [env, code] of cases) {
      const folderId = code === 'model.missing' ? 'unset' : 'absent';
      saveSceneProject(projectsDir, folderId);
      await withStudio({
        projectsDir,
        speech: { env, runFilter: forbidFilter },
      }, async (port) => {
        const posted = await postRaw(port, `/api/projects/${folderId}/narration`, wav, {
          'Content-Type': 'audio/wav',
        });
        assert.equal(posted.status, 200, posted.raw);
        const events = eventsOf(posted.raw);
        const done = events.find((event) => event.type === 'done');
        assert.ok(done);
        assert.equal(done.transcription.ok, false);
        assert.equal(done.transcription.errors[0].code, code);
        assert.match(done.transcription.errors[0].message, /WHISPER_MODEL/);
        assert.deepEqual(done.project.narration.words, []);
        const loaded = loadProject(join(projectsDir, folderId));
        assert.equal(loaded.ok, true, JSON.stringify(loaded.errors));
        assert.equal(loaded.project.narration?.words, null);
        assert.equal(loaded.project.narration?.wordsSource, null);
        assert.equal(loaded.project.narration?.durationTicks, 2 * 600);
        assert.ok(loaded.project.narrationBytes);
      });
    }
    assert.equal(loadProject(projectDir).project.narration, null);
  } finally {
    cleanup(projectsDir);
  }
});

/** Recorded filter lines: a pause leaves "Send" and "me" with no length. */
const AFTER_PAUSE = [
  { start: 620, end: 1000, text: 'Hello' },
  { start: 4000, end: 4000, text: 'Send' },
  { start: 4000, end: 4000, text: 'me' },
  { start: 4000, end: 4600, text: 'yours' },
].map((row) => JSON.stringify(row)).join('\n');

test('a narration that pauses between scenes saves every word with no words file', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-narr-pause-'));
  const scratch = mkdtempSync(join(tmpdir(), 'studio-narr-pause-model-'));
  try {
    const projectDir = saveSceneProject(projectsDir, 'take');
    await withStudio({
      projectsDir,
      speech: {
        env: { WHISPER_MODEL: modelFile(scratch) },
        runFilter: () => ({ ok: true, output: AFTER_PAUSE }),
      },
    }, async (port) => {
      const posted = await postRaw(port, '/api/projects/take/narration', pcmWav(6 * 600), {
        'Content-Type': 'audio/wav',
      });
      assert.equal(posted.status, 200, posted.raw);
      const done = eventsOf(posted.raw).find((event) => event.type === 'done');
      assert.ok(done);
      assert.equal(done.transcription.ok, true, JSON.stringify(done.transcription));
      assert.equal(done.transcription.wordCount, 4);
      clearStudioProjectCache();
      const loaded = loadProject(projectDir);
      assert.equal(loaded.ok, true, JSON.stringify(loaded.errors));
      const words = loaded.project.narration?.words ?? [];
      assert.deepEqual(words.map((w) => w.text), ['Hello', 'Send', 'me', 'yours']);
      assert.equal(words[1].startTicks, secondsToTicks(4));
      assert.ok(words.every((w) => w.endTicks > w.startTicks));
    });
  } finally {
    cleanup(projectsDir);
    cleanup(scratch);
  }
});

test('a word that ends before it starts keeps the narration saved and its words empty', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-narr-impossible-'));
  const scratch = mkdtempSync(join(tmpdir(), 'studio-narr-impossible-model-'));
  try {
    const projectDir = saveSceneProject(projectsDir, 'take');
    await withStudio({
      projectsDir,
      speech: {
        env: { WHISPER_MODEL: modelFile(scratch) },
        runFilter: () => ({
          ok: true,
          output: [{ start: 620, end: 1000, text: 'Hello' }, { start: 4000, end: 3000, text: 'bad' }]
            .map((row) => JSON.stringify(row)).join('\n'),
        }),
      },
    }, async (port) => {
      const posted = await postRaw(port, '/api/projects/take/narration', pcmWav(6 * 600), {
        'Content-Type': 'audio/wav',
      });
      assert.equal(posted.status, 200, posted.raw);
      const done = eventsOf(posted.raw).find((event) => event.type === 'done');
      assert.ok(done);
      assert.equal(done.transcription.ok, false);
      assert.equal(done.transcription.errors[0].code, 'transcription.malformed');
      assert.deepEqual(done.project.narration.words, []);
      clearStudioProjectCache();
      const loaded = loadProject(projectDir);
      assert.equal(loaded.ok, true);
      assert.equal(loaded.project.narration?.words, null);
      assert.equal(loaded.project.narration?.durationTicks, 6 * 600);
    });
  } finally {
    cleanup(projectsDir);
    cleanup(scratch);
  }
});

test('a missing whisper filter saves the narration and names the refusal', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-narr-filter-'));
  const scratch = mkdtempSync(join(tmpdir(), 'studio-narr-filter-model-'));
  try {
    const projectDir = saveSceneProject(projectsDir, 'take');
    await withStudio({
      projectsDir,
      speech: {
        env: { WHISPER_MODEL: modelFile(scratch) },
        runFilter: () => ({
          ok: false,
          errors: [{
            code: 'whisper.missing',
            path: '/ffmpeg',
            message: 'FFmpeg has no whisper filter, so the narration cannot be transcribed on this machine.',
          }],
        }),
      },
    }, async (port) => {
      const posted = await postRaw(port, '/api/projects/take/narration', pcmWav(2 * 600), {
        'Content-Type': 'audio/wav',
      });
      assert.equal(posted.status, 200, posted.raw);
      const done = eventsOf(posted.raw).find((event) => event.type === 'done');
      assert.ok(done);
      assert.equal(done.transcription.ok, false);
      assert.equal(done.transcription.errors[0].code, 'whisper.missing');
      assert.deepEqual(done.project.narration.words, []);
      const loaded = loadProject(projectDir);
      assert.equal(loaded.ok, true);
      assert.equal(loaded.project.narration?.words, null);
      assert.equal(loaded.project.narration?.durationTicks, 2 * 600);
    });
  } finally {
    cleanup(projectsDir);
    cleanup(scratch);
  }
});

test('a words file attaches timings without transcribing, and a mismatched file changes nothing', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-narr-words-'));
  try {
    const projectDir = saveSceneProject(projectsDir, 'take');
    let filterCalls = 0;
    await withStudio({
      projectsDir,
      speech: {
        env: {},
        runFilter: () => {
          filterCalls += 1;
          return { ok: false, errors: [{ code: 'whisper.missing', path: '/ffmpeg', message: 'no' }] };
        },
      },
    }, async (port) => {
      const uploaded = await postRaw(port, '/api/projects/take/narration', pcmWav(2 * 600), {
        'Content-Type': 'audio/wav',
      });
      assert.equal(uploaded.status, 200, uploaded.raw);
      const saved = eventsOf(uploaded.raw)[0];
      assert.equal(saved.step, 'saved');
      assert.equal(filterCalls, 0, 'a missing model must not run the filter');

      const words = JSON.stringify({
        narrationSha256: saved.sha256,
        engine: 'whisper.cpp',
        model: 'recorded',
        words: [
          { text: 'alpha', startSeconds: 0, endSeconds: 0.5 },
          { text: 'beta', startSeconds: 0.5, endSeconds: 1 },
        ],
      });
      const attached = await postRaw(port, '/api/projects/take/narration/words', words, {
        'Content-Type': 'application/json',
      });
      assert.equal(attached.status, 200, attached.raw);
      const body = jsonOf(attached.raw);
      assert.equal(body.ok, true);
      assert.equal(body.wordCount, 2);
      assert.equal(body.first.text, 'alpha');
      assert.equal(body.first.startTicks, 0);
      assert.equal(body.last.text, 'beta');
      assert.equal(body.last.endTicks, 600);
      assert.equal(filterCalls, 0);

      const before = fingerprint(projectDir);
      const mismatched = await postRaw(port, '/api/projects/take/narration/words', JSON.stringify({
        narrationSha256: 'a'.repeat(64),
        engine: 'whisper.cpp',
        model: 'recorded',
        words: [{ text: 'nope', startSeconds: 0, endSeconds: 0.2 }],
      }), { 'Content-Type': 'application/json' });
      assert.equal(mismatched.status, 400, mismatched.raw);
      const refused = jsonOf(mismatched.raw);
      assert.equal(refused.ok, false);
      assert.equal(refused.errors[0].code, 'words.sha-mismatch');
      assert.equal(fingerprint(projectDir), before);

      clearStudioProjectCache();
      const reopened = loadProject(projectDir);
      assert.equal(reopened.ok, true);
      assert.deepEqual(reopened.project.narration?.words, [
        { text: 'alpha', startTicks: 0, endTicks: 300 },
        { text: 'beta', startTicks: 300, endTicks: 600 },
      ]);
      const listed = await fetch(`http://127.0.0.1:${port}/api/projects/take`);
      const listedBody = await listed.json();
      assert.equal(listedBody.project.narration.words[0].text, 'alpha');
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('a non-WAV, a non-PCM WAV, or an oversize body is refused and the project is unchanged', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-narr-refuse-'));
  try {
    const projectDir = saveSceneProject(projectsDir, 'take');
    const before = fingerprint(projectDir);
    const floatWav = Buffer.from(pcmWav(600));
    floatWav.writeUInt16LE(3, 20);

    await withStudio({
      projectsDir,
      speech: { env: {}, runFilter: forbidFilter },
    }, async (port) => {
      const text = await postRaw(port, '/api/projects/take/narration', Buffer.from('not a wav file at all'), {
        'Content-Type': 'text/plain',
      });
      assert.equal(text.status, 400, text.raw);
      assert.equal(jsonOf(text.raw).errors[0].code, 'narration.unsupported');

      const nonPcm = await postRaw(port, '/api/projects/take/narration', floatWav, {
        'Content-Type': 'audio/wav',
      });
      assert.equal(nonPcm.status, 400, nonPcm.raw);
      assert.equal(jsonOf(nonPcm.raw).errors[0].code, 'narration.unsupported');
      assert.match(jsonOf(nonPcm.raw).errors[0].message, /PCM/);
      assert.equal(fingerprint(projectDir), before);
    });

    await withStudio({
      projectsDir,
      narrationUploadBytes: 32,
      speech: { env: {}, runFilter: forbidFilter },
    }, async (port) => {
      const declared = await postRaw(port, '/api/projects/take/narration', Buffer.alloc(40, 1), {
        'Content-Type': 'audio/wav',
      });
      assert.equal(declared.status, 400, declared.raw);
      assert.equal(jsonOf(declared.raw).errors[0].code, 'limit.exceeded');
      assert.match(jsonOf(declared.raw).errors[0].message, /32 bytes/);

      const chunked = await postChunked(port, '/api/projects/take/narration', [
        Buffer.alloc(20, 1),
        Buffer.alloc(20, 2),
      ]);
      assert.equal(chunked.status, 400, chunked.raw);
      assert.equal(jsonOf(chunked.raw).errors[0].code, 'limit.exceeded');
      assert.equal(fingerprint(projectDir), before);
    });

    await new Promise((resolve, reject) => {
      const studio = createStudioServer({
        host: '127.0.0.1',
        port: 0,
        projectsDir,
        speech: { env: {}, runFilter: forbidFilter },
      });
      studio.listen({ port: 0 }).then(({ port }) => {
        const socket = connectTcp(port, '127.0.0.1', () => {
          socket.write(
            'POST /api/projects/take/narration HTTP/1.1\r\n'
            + 'Host: 127.0.0.1\r\n'
            + 'Content-Type: audio/wav\r\n'
            + `Content-Length: ${NARRATION_UPLOAD_BYTES + 1}\r\n`
            + '\r\n'
            + 'RIFF',
          );
        });
        let raw = '';
        socket.on('data', (chunk) => {
          raw += chunk.toString('utf8');
          if (!raw.includes('limit.exceeded')) return;
          socket.destroy();
          studio.close().then(() => {
            assert.match(raw, /HTTP\/1\.1 400/);
            assert.match(raw, new RegExp(String(NARRATION_UPLOAD_BYTES)));
            assert.equal(fingerprint(projectDir), before);
            resolve(undefined);
          }).catch(reject);
        });
        socket.on('error', (error) => {
          if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ECONNRESET') reject(error);
        });
      }).catch(reject);
    });
  } finally {
    cleanup(projectsDir);
  }
});

test('replacing narration while an object is anchored is refused and nothing changes', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-narr-anchor-'));
  const scratch = mkdtempSync(join(tmpdir(), 'studio-narr-anchor-model-'));
  try {
    const projectDir = saveSceneProject(projectsDir, 'take');
    let calls = 0;
    await withStudio({
      projectsDir,
      speech: {
        env: { WHISPER_MODEL: modelFile(scratch) },
        runFilter: () => {
          calls += 1;
          return { ok: true, output: '{"start":0,"end":400,"text":"alpha"}\n' };
        },
      },
    }, async (port) => {
      const first = await postRaw(port, '/api/projects/take/narration', pcmWav(2 * 600), {
        'Content-Type': 'audio/wav',
      });
      assert.equal(first.status, 200, first.raw);
      assert.equal(calls, 1);
      const session = new ProjectSession();
      assert.equal(session.open(projectDir).ok, true);
      const anchored = session.setObjectAnchor('scn_intro', 'lyr_desk', 0);
      assert.equal(anchored.ok, true, JSON.stringify(anchored.errors));
      assert.equal(session.save(projectDir).ok, true);
      const before = fingerprint(projectDir);

      const replacement = await postRaw(port, '/api/projects/take/narration', pcmWav(3 * 600), {
        'Content-Type': 'audio/wav',
      });
      assert.equal(replacement.status, 400, replacement.raw);
      const body = jsonOf(replacement.raw);
      assert.equal(body.ok, false);
      assert.equal(body.errors[0].code, 'narration.anchored');
      assert.equal(body.errors[0].anchors.length, 1);
      assert.equal(body.errors[0].anchors[0].sceneId, 'scn_intro');
      assert.equal(body.errors[0].anchors[0].layerId, 'lyr_desk');
      assert.equal(body.errors[0].anchors[0].name, 'Desk');
      assert.equal(body.errors[0].anchors[0].wordIndex, 0);
      assert.match(body.errors[0].message, /scn_intro Desk \(lyr_desk, word 0\)/);
      assert.equal(calls, 1, 'transcription must not run when replacement is refused');
      assert.equal(fingerprint(projectDir), before);

      clearStudioProjectCache();
      const reopened = loadProject(projectDir);
      assert.equal(reopened.ok, true);
      assert.equal(reopened.project.narration?.durationTicks, 2 * 600);
      assert.equal(reopened.project.narration?.words?.[0]?.text, 'alpha');
      assert.equal(reopened.project.scenes[0]?.objectCues.find((cue) => cue.layerId === 'lyr_desk')?.anchor?.wordIndex, 0);
    });
  } finally {
    cleanup(projectsDir);
    cleanup(scratch);
  }
});

test('replacing narration is allowed when nothing is anchored', async () => {
  const projectsDir = mkdtempSync(join(tmpdir(), 'studio-narr-replace-'));
  const scratch = mkdtempSync(join(tmpdir(), 'studio-narr-replace-model-'));
  try {
    const projectDir = saveSceneProject(projectsDir, 'take');
    let calls = 0;
    await withStudio({
      projectsDir,
      speech: {
        env: { WHISPER_MODEL: modelFile(scratch) },
        runFilter: () => {
          calls += 1;
          const text = calls === 1 ? 'alpha' : 'beta';
          return { ok: true, output: `{"start":0,"end":400,"text":"${text}"}\n` };
        },
      },
    }, async (port) => {
      const first = await postRaw(port, '/api/projects/take/narration', pcmWav(2 * 600), {
        'Content-Type': 'audio/wav',
      });
      assert.equal(first.status, 200, first.raw);
      const second = await postRaw(port, '/api/projects/take/narration', pcmWav(3 * 600), {
        'Content-Type': 'audio/wav',
      });
      assert.equal(second.status, 200, second.raw);
      const done = eventsOf(second.raw).find((event) => event.type === 'done');
      assert.ok(done);
      assert.equal(done.transcription.ok, true);
      assert.equal(done.project.narration.durationTicks, 3 * 600);
      assert.equal(done.project.narration.words.length, 1);
      assert.equal(done.project.narration.words[0].text, 'beta');
      const loaded = loadProject(projectDir);
      assert.equal(loaded.ok, true);
      assert.equal(loaded.project.narration?.durationTicks, 3 * 600);
      assert.equal(loaded.project.narration?.words?.[0]?.text, 'beta');
      assert.equal(loaded.project.scenes.every((entry) => entry.objectCues.every((cue) => cue.anchor == null)), true);
    });
  } finally {
    cleanup(projectsDir);
    cleanup(scratch);
  }
});
