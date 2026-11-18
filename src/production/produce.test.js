import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { produce } from './index.js';
import { loadProject } from '../project/index.js';
import { buildPcmWav } from '../scene/wav.js';

// C065: one command turns a production plan into an exported, scored cut.
// These tests run it on the synthetic numbered-layers fixture (one scene, three
// numbered layers) with a generated narration WAV and recorded word timings.
// No transcription runs here.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'numbered-layers');
const SCRIPT = join(ROOT, 'scripts', 'produce.mjs');
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** A temp folder removed after the test. */
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'produce-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * Copy the fixture art, write a narration of `seconds` with word timings, and
 * write a plan whose single scene is `scene`. Returns the plan path.
 * @param {string} dir
 * @param {number} seconds
 * @param {Record<string, unknown>} scene
 * @param {Record<string, unknown>} [extra]
 */
function setUp(dir, seconds, scene, extra = {}) {
  cpSync(FIXTURE, join(dir, 'src'), { recursive: true });
  // The motion report finds a scene's still as <stills>/<scene>.png.
  cpSync(join(dir, 'src', 'cells', 'numbered-001.png'), join(dir, 'src', 'cells', '001.png'));
  const wav = buildPcmWav({ durationTicks: Math.round(seconds * 600), sampleRate: 44100, channels: 1 });
  writeFileSync(join(dir, 'vo.wav'), wav);
  writeFileSync(join(dir, 'words.json'), JSON.stringify({
    narrationSha256: createHash('sha256').update(wav).digest('hex'),
    engine: 'fixture-aligner',
    model: 'hand-timed',
    words: [
      { text: '[MUSIC]', startSeconds: 0, endSeconds: 0.4 },
      { text: 'alpha', startSeconds: 0.5, endSeconds: 0.9 },
      { text: 'beta', startSeconds: 1.5, endSeconds: 1.9 },
    ],
  }));
  const plan = {
    schemaVersion: 1,
    id: 'fixture_cut',
    name: 'Fixture cut',
    psd: 'src/numbered-layers.psd',
    cells: 'src/cells',
    narration: 'vo.wav',
    words: 'words.json',
    scenes: [{ id: '001', ...scene }],
    ...extra,
  };
  const planPath = join(dir, 'plan.json');
  writeFileSync(planPath, JSON.stringify(plan, null, 2));
  return planPath;
}

const OBJECTS = {
  '01-head': { word: 1, character: true },
  '02-torso': { character: true },
  '10-desk': { reveal: { mode: 'wipe', direction: 'left-to-right' } },
};

test('a plan the schema refuses stops before any step runs and writes nothing', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { cueTicks: 0 }, { approvedCut: 'week1.mp4' });
  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors?.map((e) => e.code), ['plan.unknown-field']);
  assert.equal(result.runLogPath, null);
  assert.equal(existsSync(out), false, 'no output folder is created');
});

test('an opening phrase is refused before any step runs, naming the card that builds it', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { phrase: 'alpha beta' });
  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors?.map((e) => e.code), ['plan.phrase-not-built']);
  assert.match(result.errors?.[0].message ?? '', /not built yet \(C067\)/);
  assert.equal(existsSync(out), false);
});

test('a refused fit stops at that scene, keeps what earlier steps wrote, and leaves the last valid project; a cueTicks cue is marked set by hand', async (t) => {
  // Two seconds cannot hold the 2 s end hold plus any drawing, so the fit refuses.
  const dir = temp(t);
  const planPath = setUp(dir, 2, { cueTicks: 0, objects: OBJECTS });
  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.equal(result.ok, false);
  assert.deepEqual(result.stoppedAt, { step: 'fit', scene: '001' });
  assert.equal(result.errors?.[0].code, 'duration.too-dense');
  assert.deepEqual(result.handSetCues, ['001']);

  for (const kept of ['handoffs/001/handoff.json', 'assembled/001', 'proposals/001', 'project/project.json']) {
    assert.equal(existsSync(join(out, kept)), true, kept);
  }
  // The saved project is the one before the refused fit: valid, with its words and anchor.
  const loaded = loadProject(join(out, 'project'));
  assert.equal(loaded.ok, true, JSON.stringify(loaded.ok ? null : loaded.errors));
  const scene = loaded.ok ? loaded.project.scenes[0] : null;
  assert.equal(scene?.cueTicks, 0);
  assert.equal(loaded.ok && loaded.project.narration?.words?.length, 3);
  assert.deepEqual(scene?.objectCues.find((c) => c.layerId === 'lyr_001_01-head')?.anchor, { wordIndex: 1 });

  const log = JSON.parse(readFileSync(join(out, 'run-log.json'), 'utf8'));
  assert.equal(log.result, 'stopped');
  assert.deepEqual(log.cues, [{ scene: '001', form: 'cueTicks', value: 0, setByHand: true }]);
  const last = log.steps.at(-1);
  assert.equal(last.step, 'fit');
  assert.equal(last.ok, false);
  assert.equal(last.errors[0].code, 'duration.too-dense');
  assert.equal(log.steps.some((s) => s.step === 'export'), false, 'nothing runs after the stop');
});

test('a layer name the scene does not have stops at the object step and lists the layers it has', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { cueTicks: 0, objects: { '09-lamp': { word: 1 } } });
  const result = await produce({ planPath, outDir: join(dir, 'out') });
  assert.deepEqual(result.stoppedAt, { step: 'objects', scene: null });
  assert.equal(result.errors?.[0].code, 'object.unknown-layer');
  assert.match(result.errors?.[0].message ?? '', /no layer named "09-lamp"\. Its layers are: .*01-head/);
});

test('a scene cue on a transcriber marker is refused at the cue step', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { cueWord: 0 });
  const result = await produce({ planPath, outDir: join(dir, 'out') });
  assert.deepEqual(result.stoppedAt, { step: 'cues', scene: null });
  assert.equal(result.errors?.[0].code, 'cue.word-marker');
});

test('an output folder that already has files is refused', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { cueTicks: 0 });
  writeFileSync(join(dir, 'keep.txt'), 'x');
  const result = await produce({ planPath, outDir: dir });
  assert.deepEqual(result.errors?.map((e) => e.code), ['output.exists']);
  assert.equal(readFileSync(join(dir, 'keep.txt'), 'utf8'), 'x');
});

/**
 * Run the CLI and collect its output.
 * @param {string[]} args
 * @returns {Promise<{ code: number | null, stdout: string, stderr: string }>}
 */
function cli(args) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], { cwd: ROOT });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => done({ code, stdout, stderr }));
  });
}

test('a plan runs end to end from the command line, logs every step and input, and gives the same bytes twice', async (t) => {
  // The scene cue is word 1 ("alpha", 0.5 s), so it is not set by hand.
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { cueWord: 1, objects: OBJECTS });
  const [a, b] = await Promise.all([
    cli([planPath, '--out', join(dir, 'run1')]),
    cli([planPath, '--out', join(dir, 'run2')]),
  ]);
  assert.equal(a.code, 0, a.stderr + a.stdout);
  assert.equal(b.code, 0, b.stderr + b.stdout);
  assert.doesNotMatch(a.stdout, /set by hand/);

  for (const file of ['project/project.json', 'scenes.json', 'report/motion-report.json']) {
    assert.equal(sha(join(dir, 'run1', file)), sha(join(dir, 'run2', file)), `${file} is byte-identical across runs`);
  }
  assert.equal(existsSync(join(dir, 'run1', 'fixture_cut.mp4')), true);

  const log = JSON.parse(readFileSync(join(dir, 'run1', 'run-log.json'), 'utf8'));
  assert.equal(log.result, 'ok');
  assert.deepEqual(log.cues, [{ scene: '001', form: 'cueWord', value: 1, setByHand: false }]);
  assert.deepEqual(log.steps.map((s) => s.step), [
    'intake', 'handoff', 'paths', 'assemble', 'project', 'words', 'cues', 'objects', 'save', 'fit',
    'freeze', 'export', 'scene-starts', 'report',
  ]);
  for (const s of log.steps) {
    assert.equal(s.ok, true, s.step);
    assert.ok(Number.isInteger(s.ms) && s.ms >= 0, `${s.step} has a wall-clock`);
    assert.ok(Date.parse(s.endedAt) >= Date.parse(s.startedAt), `${s.step} ends after it starts`);
  }
  assert.deepEqual(log.inputs.map((i) => i.role), ['plan', 'psd', 'narration', 'words']);
  for (const i of log.inputs) assert.equal(i.sha256, sha(i.path), i.role);
  assert.equal(log.inputs[0].sha256, log.planSha256);

  // Scene starts come from the project's cue and the plan's character flags,
  // listed in the scene's stacking order (as C055's scene-starts file listed them).
  const starts = JSON.parse(readFileSync(join(dir, 'run1', 'scenes.json'), 'utf8'));
  assert.deepEqual(starts, { scenes: [{ id: '001', startFrame: 15, characterLayerIds: ['lyr_001_02-torso', 'lyr_001_01-head'] }] });
  const report = JSON.parse(readFileSync(join(dir, 'run1', 'report', 'motion-report.json'), 'utf8'));
  assert.deepEqual(report.scenes.map((s) => s.id), ['001']);
});
