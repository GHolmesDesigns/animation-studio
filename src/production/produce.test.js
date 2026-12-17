import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { produce } from './index.js';
import { penDelayTicks } from './produce.js';
import {
  RENDERS_DIR, composeExportFrame, exportFrameCount, loadProject, loadRenderSnapshot, penForSnapshot,
} from '../project/index.js';
import { DEFAULT_REVEAL_DURATION_TICKS, wipePixelVisible } from '../project/reveal.js';
import { penPlacement, penStrokes } from '../scene/pen.js';
import { decodePng } from '../scene/png-decode.js';
import { createTarget, renderFrame } from '../scene/render-frame.js';
import { loadLayerRasters } from '../scene/layer-rasters.js';
import { compositeOverWhite } from '../scene/ssim.js';
import { TICKS_PER_FRAME } from '../scene/timeline.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { buildPsd } from '../scene/testing/psd-build.js';
import { buildPcmWav } from '../scene/wav.js';

// C065: one command turns a production plan into an exported, scored cut.
// These tests run it on the synthetic numbered-layers fixture (one scene, three
// numbered layers) with a generated narration WAV and recorded word timings.
// No transcription runs here. C067 adds the proposal (decision 0047).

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

const FIXTURE_WORDS = [
  { text: '[MUSIC]', startSeconds: 0, endSeconds: 0.4 },
  { text: 'alpha', startSeconds: 0.5, endSeconds: 0.9 },
  { text: 'beta', startSeconds: 1.5, endSeconds: 1.9 },
];

/**
 * Copy the fixture art, write a narration of `seconds` with word timings, and
 * write a plan whose single scene is `scene`. Returns the plan path.
 * @param {string} dir
 * @param {number} seconds
 * @param {Record<string, unknown>} scene
 * @param {Record<string, unknown>} [extra]
 * @param {Array<{ text: string, startSeconds: number, endSeconds: number }>} [words]
 */
function setUp(dir, seconds, scene, extra = {}, words = FIXTURE_WORDS) {
  cpSync(FIXTURE, join(dir, 'src'), { recursive: true });
  // The motion report finds a scene's still as <stills>/<scene>.png, or the one
  // PNG in that folder whose name ends in -<scene>.png or _<scene>.png.
  cpSync(join(dir, 'src', 'cells', 'numbered-001.png'), join(dir, 'src', 'cells', '001.png'));
  const wav = buildPcmWav({ durationTicks: Math.round(seconds * 600), sampleRate: 44100, channels: 1 });
  writeFileSync(join(dir, 'vo.wav'), wav);
  writeFileSync(join(dir, 'words.json'), JSON.stringify({
    narrationSha256: createHash('sha256').update(wav).digest('hex'),
    engine: 'fixture-aligner',
    model: 'hand-timed',
    words,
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

/** @param {string} dir */
const projectScene = (dir) => {
  const loaded = loadProject(join(dir, 'project'));
  assert.equal(loaded.ok, true, JSON.stringify(loaded.ok ? null : loaded.errors));
  return loaded.ok ? loaded.project.scenes[0] : null;
};

test('a scene given only its phrase gets its cue and object words from the proposal, written before any fit', async (t) => {
  // Two seconds is too short to fit, so the run stops at the fit with the
  // proposal applied and saved. Words 1-3 are "alpha beta gamma".
  const dir = temp(t);
  const words = [...FIXTURE_WORDS, { text: 'gamma', startSeconds: 1.9, endSeconds: 1.95 }];
  const planPath = setUp(dir, 2, { phrase: 'Alpha, beta gamma', objects: { '02-torso': { word: 2 }, '10-desk': { reveal: { mode: 'wipe', direction: 'left-to-right' }, word: null } } }, {}, words);
  const out = join(dir, 'out');
  /** @type {unknown[]} */
  const seen = [];
  const result = await produce({ planPath, outDir: out, onProposal: (p) => seen.push(p) });
  assert.deepEqual(result.stoppedAt, { step: 'fit', scene: '001' });
  assert.deepEqual(result.handSetCues, []);

  const proposal = JSON.parse(readFileSync(join(out, 'proposal.json'), 'utf8'));
  assert.deepEqual(seen, [proposal]);
  assert.equal(proposal.decision, '0047');
  const [scene] = proposal.scenes;
  assert.deepEqual(scene.cue, { ticks: 0, frame: 0, set: 'rule', step: 'first-scene', setByHand: false });
  assert.deepEqual(scene.phrase, { text: 'Alpha, beta gamma', wordIndexes: [1, 2, 3], matchedWords: 3, of: 3 });
  assert.deepEqual(scene.openingWord, { index: 1, text: 'alpha', startFrame: 15 });
  assert.deepEqual(scene.objects.map((o) => [o.layer, o.word, o.set]).sort(), [
    ['01-head', 1, 'rule'], ['02-torso', 2, 'plan'], ['10-desk', null, 'plan'],
  ]);

  const saved = projectScene(out);
  assert.equal(saved?.cueTicks, 0);
  const anchor = (/** @type {string} */ name) => saved?.objectCues.find((c) => c.layerId === `lyr_001_${name}`)?.anchor ?? null;
  assert.deepEqual([anchor('01-head'), anchor('02-torso'), anchor('10-desk')], [{ wordIndex: 1 }, { wordIndex: 2 }, null]);

  const log = JSON.parse(readFileSync(join(out, 'run-log.json'), 'utf8'));
  assert.deepEqual(log.cues, [{ scene: '001', form: 'phrase', value: 'Alpha, beta gamma', setByHand: false }]);
  const step = log.steps.find((s) => s.step === 'propose');
  assert.deepEqual({ ...step.detail, sha256: undefined }, { sha256: undefined, cuesByRule: 1, objectsByRule: 1, objectsInPlan: 2 });
  assert.equal(step.detail.sha256, sha(join(out, 'proposal.json')));
});

test('a phrase that is not in the narration is refused at the proposal, before any fit, with its candidates', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { phrase: 'alpha gamma delta' });
  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.deepEqual(result.stoppedAt, { step: 'propose', scene: null });
  assert.equal(result.errors?.[0].code, 'phrase.not-found');
  assert.match(result.errors?.[0].message ?? '', /Best positions: word 1 "alpha beta" \(1 of 3 words in place\)/);
  assert.equal(existsSync(join(out, 'proposal.json')), false);
  const log = JSON.parse(readFileSync(join(out, 'run-log.json'), 'utf8'));
  assert.equal(log.steps.some((s) => s.step === 'cues' || s.step === 'fit'), false);
});

test('a phrase shorter than three words is refused before any step runs', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { phrase: 'alpha beta' });
  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.deepEqual(result.errors?.map((e) => e.code), ['plan.phrase-short']);
  assert.equal(existsSync(out), false);
});

test('a plan whose only scene has no words of its own is refused before any step runs (decision 0048)', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { phrase: null });
  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors?.map((e) => e.code), ['plan.no-words-position']);
  assert.equal(existsSync(out), false, 'no output folder is created');
});

test('a fully specified plan is unchanged: every cue and word is the plan\'s, and nothing else is anchored', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 2, {
    cueTicks: 0,
    objects: { '10-desk': { reveal: { mode: 'wipe', direction: 'left-to-right' }, word: 2 }, '01-head': { word: 1, character: true }, '02-torso': { word: null } },
  });
  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const proposal = JSON.parse(readFileSync(join(out, 'proposal.json'), 'utf8'));
  assert.equal(proposal.scenes[0].cue.set, 'plan');
  assert.ok(proposal.scenes[0].objects.every((/** @type {{ set: string }} */ o) => o.set === 'plan'));
  // The project's anchors are exactly the plan's: the desk on word 2, the head
  // on word 1, and the torso untied.
  const saved = projectScene(out);
  assert.deepEqual(saved?.objectCues.map((c) => [c.layerId, c.anchor, c.reveal.mode]).sort(), [
    ['lyr_001_01-head', { wordIndex: 1 }, 'draw'],
    ['lyr_001_02-torso', null, 'draw'],
    ['lyr_001_10-desk', { wordIndex: 2 }, 'wipe'],
  ]);
});

test('a scene that cannot leave its hold stops at fit without wiping a pen layer, keeps earlier work, and exports nothing; cueTicks is marked set by hand', async (t) => {
  // Two seconds cannot hold the 2 s wipe hold plus a wipe interval. Decision
  // 0064 stops there and does not wipe a layer the plan left on the pen.
  const dir = temp(t);
  // The torso and the desk are untied in the plan, so only the head waits for its word.
  const untied = { ...OBJECTS, '02-torso': { character: true, word: null }, '10-desk': { ...OBJECTS['10-desk'], word: null } };
  const planPath = setUp(dir, 2, { cueTicks: 0, objects: untied });
  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.equal(result.ok, false);
  assert.deepEqual(result.stoppedAt, { step: 'fit', scene: '001' });
  assert.equal(result.errors?.[0].code, 'duration.too-dense');
  assert.match(result.errors?.[0].message ?? '', /Scene 001:/);
  assert.match(result.errors?.[0].message ?? '', /No layer was wiped inside the scene/);
  assert.deepEqual(result.handSetCues, ['001']);
  assert.equal(existsSync(join(out, 'fixture_cut.mp4')), false, 'nothing is exported');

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
  assert.equal(scene?.objectCues.find((c) => c.layerId === 'lyr_001_02-torso')?.anchor ?? null, null);

  const log = JSON.parse(readFileSync(join(out, 'run-log.json'), 'utf8'));
  assert.equal(log.result, 'stopped');
  assert.deepEqual(log.cues, [{ scene: '001', form: 'cueTicks', value: 0, setByHand: true }]);
  const last = log.steps.at(-1);
  assert.equal(last.step, 'fit');
  assert.equal(last.ok, false);
  assert.equal(last.errors[0].code, 'duration.too-dense');
  assert.equal(scene?.objectCues.find((c) => c.layerId === 'lyr_001_01-head')?.reveal.mode, 'draw');
  assert.equal(scene?.objectCues.find((c) => c.layerId === 'lyr_001_02-torso')?.reveal.mode, 'draw');
  assert.equal(log.steps.some((s) => s.step === 'export'), false, 'nothing runs after the stop');
});

test('a fitting plan writes no densityWipes block and stays byte-identical across runs', async (t) => {
  // The numbered-layers fixture is not dense in a 3.5 s window, so decision
  // 0058 must leave proposal.json unchanged (C065 / C067 regression shape).
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { cueWord: 1, objects: OBJECTS });
  const [a, b] = await Promise.all([
    produce({ planPath, outDir: join(dir, 'run1') }),
    produce({ planPath, outDir: join(dir, 'run2') }),
  ]);
  assert.equal(a.ok, true, JSON.stringify(a.errors));
  assert.equal(b.ok, true, JSON.stringify(b.errors));
  const proposalPath = join(dir, 'run1', 'proposal.json');
  const proposal = JSON.parse(readFileSync(proposalPath, 'utf8'));
  assert.equal(proposal.scenes[0].densityWipes, undefined);
  assert.equal(
    readFileSync(proposalPath, 'utf8'),
    readFileSync(join(dir, 'run2', 'proposal.json'), 'utf8'),
  );
  const fit = JSON.parse(readFileSync(join(dir, 'run1', 'run-log.json'), 'utf8'))
    .steps.find((/** @type {{ step: string }} */ s) => s.step === 'fit');
  assert.equal(fit.detail.densityWipes, undefined);
});

test('a layer name the scene does not have stops at the object step and lists the layers it has', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { cueTicks: 0, objects: { '09-lamp': { word: 1 } } });
  const result = await produce({ planPath, outDir: join(dir, 'out') });
  assert.deepEqual(result.stoppedAt, { step: 'objects', scene: null });
  assert.equal(result.errors?.[0].code, 'object.unknown-layer');
  assert.match(result.errors?.[0].message ?? '', /no layer named "09-lamp"\. Its layers are: .*01-head/);
});

test('a scene cue on a transcriber marker is refused at the proposal step', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { cueWord: 0 });
  const result = await produce({ planPath, outDir: join(dir, 'out') });
  assert.deepEqual(result.stoppedAt, { step: 'propose', scene: null });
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
  assert.match(a.stdout, /Proposed cues and object words \(decision 0047; values in the plan win\):\n {2}scene .*\n {2}001 +15 +plan: cueWord +1 "alpha" \(frame 15\) +2 on word 1\n/);
  assert.match(a.stdout, /Proposal: .*proposal\.json/);

  for (const file of ['proposal.json', 'project/project.json', 'scenes.json', 'report/motion-report.json']) {
    assert.equal(sha(join(dir, 'run1', file)), sha(join(dir, 'run2', file)), `${file} is byte-identical across runs`);
  }
  assert.equal(existsSync(join(dir, 'run1', 'fixture_cut.mp4')), true);

  const log = JSON.parse(readFileSync(join(dir, 'run1', 'run-log.json'), 'utf8'));
  assert.equal(log.result, 'ok');
  assert.deepEqual(log.cues, [{ scene: '001', form: 'cueWord', value: 1, setByHand: false }]);
  assert.deepEqual(log.steps.map((s) => s.step), [
    'intake', 'handoff', 'paths', 'assemble', 'project', 'words', 'propose', 'cues', 'objects', 'save', 'fit',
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

/** Replace a PNG with a fully transparent sheet of the same size (refuses proposePaths). */
function blankPngLike(file) {
  const bmp = decodePng(readFileSync(file));
  writeFileSync(file, encodePng(new Uint8Array(bmp.width * bmp.height * 4), bmp.width, bmp.height));
}

test('a plan wipe skips path tracing: a blank layer that would refuse proposePaths still clears paths', async (t) => {
  // C089 / decision 0060. Blank every layer PNG and the still so intake still
  // passes (transparent on transparent) while proposePaths would refuse each
  // sheet. With plan wipes, paths skips them and names them in the run log.
  const dir = temp(t);
  const wiped = {
    '01-head': { reveal: { mode: 'wipe', direction: 'left-to-right' }, word: 1 },
    '02-torso': { reveal: { mode: 'fade' }, word: null },
    '10-desk': { reveal: { mode: 'pop' }, word: null },
  };
  const planPath = setUp(dir, 3.5, { cueTicks: 0, objects: wiped });
  for (const name of ['01-head', '02-torso', '10-desk']) {
    blankPngLike(join(dir, 'src', 'cells', '001', `${name}.png`));
  }
  blankPngLike(join(dir, 'src', 'cells', 'numbered-001.png'));
  blankPngLike(join(dir, 'src', 'cells', '001.png'));

  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.equal(result.ok, true, JSON.stringify(result.errors));

  const log = JSON.parse(readFileSync(join(out, 'run-log.json'), 'utf8'));
  const pathsStep = log.steps.find((/** @type {{ step: string }} */ s) => s.step === 'paths');
  assert.equal(pathsStep.ok, true);
  assert.deepEqual(
    [...pathsStep.detail.skippedPathTracing].sort((a, b) => a.layer.localeCompare(b.layer)),
    [
      { layer: '01-head', reveal: 'wipe' },
      { layer: '02-torso', reveal: 'fade' },
      { layer: '10-desk', reveal: 'pop' },
    ],
  );
  assert.deepEqual(pathsStep.detail.layers, []);
  assert.equal(existsSync(join(out, 'proposals', '001')), false);

  const saved = projectScene(out);
  assert.deepEqual(
    saved?.objectCues.map((c) => [c.layerId, c.reveal.mode]).sort(),
    [
      ['lyr_001_01-head', 'wipe'],
      ['lyr_001_02-torso', 'fade'],
      ['lyr_001_10-desk', 'pop'],
    ],
  );
  assert.equal(saved?.scene.paths.length, 0);
});

test('a blank layer the pen cannot draw rides the scene wipe instead of taking an in-scene wipe', async (t) => {
  // Decision 0064. Blank sheets refuse proposePaths. With no plan wipe they
  // stay in the picture and are not given wipe, fade or pop.
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, { cueTicks: 0, objects: { '01-head': { character: true } } });
  for (const name of ['01-head', '02-torso', '10-desk']) {
    blankPngLike(join(dir, 'src', 'cells', '001', `${name}.png`));
  }
  blankPngLike(join(dir, 'src', 'cells', 'numbered-001.png'));
  blankPngLike(join(dir, 'src', 'cells', '001.png'));

  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.notEqual(result.stoppedAt?.step, 'paths');
  const log = JSON.parse(readFileSync(join(out, 'run-log.json'), 'utf8'));
  const pathsStep = log.steps.find((/** @type {{ step: string }} */ s) => s.step === 'paths');
  assert.equal(pathsStep.ok, true);
  assert.deepEqual(
    [...pathsStep.detail.sceneWipeLayers].map((/** @type {{ layer: string }} */ row) => row.layer).sort(),
    ['01-head', '02-torso', '10-desk'],
  );
  assert.equal(pathsStep.detail.skippedPathTracing, undefined);
  const saved = projectScene(out);
  assert.ok(saved?.objectCues.every((cue) => cue.reveal.mode === 'draw'));
  // A hand-set first scene keeps today's scene-wipe layers: visible from frame 0.
  assert.ok(saved?.objectCues.every((cue) => cue.visibleFromTicks === undefined));
  assert.equal(result.ok, true, JSON.stringify(result.errors));
});

test('a plan draw reveal does not skip path tracing', async (t) => {
  const dir = temp(t);
  const planPath = setUp(dir, 3.5, {
    cueTicks: 0,
    objects: { '10-desk': { reveal: { mode: 'draw' } }, '01-head': { character: true } },
  });
  for (const name of ['01-head', '02-torso', '10-desk']) {
    blankPngLike(join(dir, 'src', 'cells', '001', `${name}.png`));
  }
  blankPngLike(join(dir, 'src', 'cells', 'numbered-001.png'));
  blankPngLike(join(dir, 'src', 'cells', '001.png'));

  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.notEqual(result.stoppedAt?.step, 'paths');
  const log = JSON.parse(readFileSync(join(out, 'run-log.json'), 'utf8'));
  const pathsStep = log.steps.find((/** @type {{ step: string }} */ s) => s.step === 'paths');
  assert.equal(pathsStep.detail.skippedPathTracing, undefined);
  assert.ok(pathsStep.detail.sceneWipeLayers.some((/** @type {{ layer: string }} */ row) => row.layer === '10-desk'));
  assert.equal(result.ok, true, JSON.stringify({ stopped: result.stoppedAt, errors: result.errors }));
  const saved = projectScene(out);
  assert.equal(saved?.objectCues.find((c) => c.layerId === 'lyr_001_10-desk')?.reveal.mode, 'draw');
});

test('a drawn layer keeps a byte-identical proposal when another layer is plan-wiped', async (t) => {
  // Decision 0060: skipping path tracing on wiped layers must not change the
  // proposals of layers that are still drawn.
  const dir = temp(t);
  const baseObjects = { '01-head': { character: true }, '02-torso': { character: true } };
  const plain = setUp(dir, 3.5, { cueTicks: 0, objects: baseObjects });
  const withWipe = join(dir, 'plan-wipe.json');
  writeFileSync(withWipe, JSON.stringify({
    ...JSON.parse(readFileSync(plain, 'utf8')),
    scenes: [{
      id: '001',
      cueTicks: 0,
      objects: {
        ...baseObjects,
        '10-desk': { reveal: { mode: 'wipe', direction: 'left-to-right' } },
      },
    }],
  }, null, 2));

  const a = await produce({ planPath: plain, outDir: join(dir, 'plain') });
  const b = await produce({ planPath: withWipe, outDir: join(dir, 'wiped') });
  assert.equal(a.ok, true, JSON.stringify(a.errors));
  assert.equal(b.ok, true, JSON.stringify(b.errors));

  for (const layer of ['lyr_001_01-head', 'lyr_001_02-torso']) {
    const plainDir = join(dir, 'plain', 'proposals', '001', layer);
    const wipedDir = join(dir, 'wiped', 'proposals', '001', layer);
    for (const file of readdirSync(plainDir)) {
      assert.equal(
        sha(join(plainDir, file)),
        sha(join(wipedDir, file)),
        `${layer}/${file} stays byte-identical when the desk is wiped`,
      );
    }
  }
  assert.equal(existsSync(join(dir, 'wiped', 'proposals', '001', 'lyr_001_10-desk')), false);
  const pathsStep = JSON.parse(readFileSync(join(dir, 'wiped', 'run-log.json'), 'utf8'))
    .steps.find((/** @type {{ step: string }} */ s) => s.step === 'paths');
  assert.deepEqual(pathsStep.detail.skippedPathTracing, [{ layer: '10-desk', reveal: 'wipe' }]);
});

const CANVAS = { width: 96, height: 64 };
const LINE_LAYERS = [
  { name: '02-torso', bounds: { x: 36, y: 26, width: 24, height: 26 } },
  { name: '01-head', bounds: { x: 40, y: 8, width: 16, height: 16 } },
  { name: '10-desk', bounds: { x: 8, y: 40, width: 80, height: 14 } },
];

/** A solid block. Path proposal refuses it; it has no thin stroke. */
function solidMark() {
  const width = 20;
  const height = 20;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([0x7a, 0x1f, 0x2b, 255], i);
  return {
    name: '30-mark',
    bounds: { x: 4, y: 4, width, height },
    bitmap: { width, height, channels: 4, data },
  };
}

/**
 * Two scenes from the numbered-layers art. Scene 002 can carry a solid mark
 * the pen cannot draw. Scene cues come from the phrases, not from cueTicks.
 * @param {string} dir
 * @param {number} seconds
 * @param {Array<{ text: string, startSeconds: number, endSeconds: number }>} words
 * @param {boolean} markOnSecond
 */
function twoScenePlan(dir, seconds, words, markOnSecond) {
  cpSync(FIXTURE, join(dir, 'src'), { recursive: true });
  cpSync(join(dir, 'src', 'cells', '001'), join(dir, 'src', 'cells', '002'), { recursive: true });
  const fromPng = (scene, spec) => ({
    ...spec,
    bitmap: decodePng(readFileSync(join(dir, 'src', 'cells', scene, `${spec.name}.png`))),
  });
  const scene1 = LINE_LAYERS.map((spec) => fromPng('001', spec));
  const scene2 = LINE_LAYERS.map((spec) => fromPng('002', spec));
  if (markOnSecond) {
    const mark = solidMark();
    writeFileSync(
      join(dir, 'src', 'cells', '002', '30-mark.png'),
      encodePng(mark.bitmap.data, mark.bounds.width, mark.bounds.height),
    );
    scene2.push(mark);
  }
  const still = (sceneNo, layers) => {
    const rgb = compositeOverWhite(CANVAS, layers);
    const png = encodePng(rgb, CANVAS.width, CANVAS.height, { channels: 3 });
    writeFileSync(join(dir, 'src', 'cells', `numbered-${sceneNo}.png`), png);
    writeFileSync(join(dir, 'src', 'cells', `${sceneNo}.png`), png);
  };
  still('001', scene1);
  still('002', scene2);
  const rect = (bounds) => ({
    left: bounds.x, top: bounds.y, right: bounds.x + bounds.width, bottom: bounds.y + bounds.height,
  });
  const group = (name, layers) => ({
    name,
    rect: { left: 0, top: 0, right: CANVAS.width, bottom: CANVAS.height },
    children: layers.map((layer) => ({ name: layer.name, rect: rect(layer.bounds) })),
  });
  writeFileSync(join(dir, 'src', 'numbered-layers.psd'), buildPsd({
    width: CANVAS.width,
    height: CANVAS.height,
    nodes: [
      { name: 'Background', rect: { left: 0, top: 0, right: CANVAS.width, bottom: CANVAS.height } },
      group('Scene 002', scene2),
      group('Scene 001', scene1),
    ],
  }));
  const wav = buildPcmWav({ durationTicks: Math.round(seconds * 600), sampleRate: 44100, channels: 1 });
  writeFileSync(join(dir, 'vo.wav'), wav);
  writeFileSync(join(dir, 'words.json'), JSON.stringify({
    narrationSha256: createHash('sha256').update(wav).digest('hex'),
    engine: 'fixture-aligner',
    model: 'hand-timed',
    words,
  }));
  const planPath = join(dir, 'plan.json');
  writeFileSync(planPath, JSON.stringify({
    schemaVersion: 1,
    id: 'fixture_cut',
    name: 'Fixture cut',
    psd: 'src/numbered-layers.psd',
    cells: 'src/cells',
    narration: 'vo.wav',
    words: 'words.json',
    scenes: [
      { id: '001', phrase: 'alpha beta gamma' },
      { id: '002', phrase: 'delta epsilon zeta' },
    ],
  }, null, 2));
  return planPath;
}

/** @param {Uint8Array} data */
const frameSha = (data) => createHash('sha256').update(data).digest('hex');

/**
 * @param {import('../project/snapshot.js').RenderSnapshot} snapshot
 * @param {import('../project/io.js').ProjectScene} entry
 * @param {number} frame
 * @param {import('../scene/pen.js').PenSprite | null} pen
 */
function sceneFrame(snapshot, entry, frame, pen) {
  return renderFrame(
    createTarget(entry.timeline.canvas.width, entry.timeline.canvas.height),
    entry.timeline,
    Math.min(frame, entry.timeline.durationFrames),
    loadLayerRasters(entry.scene),
    pen,
  );
}

test('two scenes wipe left to right for 15 frames with the pen off, after a hold, and the video matches the narration', async (t) => {
  const dir = temp(t);
  const words = [
    { text: '[MUSIC]', startSeconds: 0, endSeconds: 0.4 },
    { text: 'alpha', startSeconds: 0.5, endSeconds: 0.9 },
    { text: 'beta', startSeconds: 1.0, endSeconds: 1.3 },
    { text: 'gamma', startSeconds: 1.4, endSeconds: 1.7 },
    { text: 'delta', startSeconds: 4.0, endSeconds: 4.3 },
    { text: 'epsilon', startSeconds: 4.4, endSeconds: 4.7 },
    { text: 'zeta', startSeconds: 4.8, endSeconds: 5.1 },
  ];
  const planPath = twoScenePlan(dir, 8, words, true);
  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.equal(result.ok, true, JSON.stringify(result.errors));

  const loaded = loadRenderSnapshot(join(out, 'project', RENDERS_DIR, 'fixture_cut'));
  assert.equal(loaded.ok, true, JSON.stringify(loaded.ok ? null : loaded.errors));
  if (!loaded.ok) return;
  const snapshot = loaded.snapshot;
  const narrationFrames = (snapshot.document.narration?.durationTicks ?? 0) / TICKS_PER_FRAME;
  assert.equal(exportFrameCount(snapshot), narrationFrames);
  const log = JSON.parse(readFileSync(join(out, 'run-log.json'), 'utf8'));
  assert.equal(log.steps.find((/** @type {{ step: string }} */ s) => s.step === 'export').detail.frames, narrationFrames);
  const paths2 = log.steps.find((/** @type {{ step: string, scene: string }} */ s) => s.step === 'paths' && s.scene === '002');
  assert.deepEqual(paths2.detail.sceneWipeLayers, [{ layer: '30-mark', code: 'input.not-line-art' }]);

  const [first, second] = snapshot.scenes;
  const frozenPen = penForSnapshot(snapshot);
  const placementPen = frozenPen ?? { rest: { x: 0, y: 0 }, liftOffset: { x: 0, y: 0 } };
  for (const entry of snapshot.scenes) {
    for (const cue of entry.objectCues) {
      const name = entry.scene.layers.find((layer) => layer.id === cue.layerId)?.name;
      assert.equal(cue.reveal.mode, 'draw', name);
      if (name === '30-mark') {
        assert.equal((entry.timeline.reveals ?? []).some((reveal) => reveal.layerId === cue.layerId), false);
        continue;
      }
      const stroke = penStrokes(entry.timeline).find((item) => item.layerId === cue.layerId);
      assert.ok(stroke, `${name} is drawn`);
      const frame = Math.floor(stroke.startTicks / TICKS_PER_FRAME);
      assert.equal(penPlacement(entry.timeline, frame, placementPen).visible, true, `${name} appears under the hand`);
    }
  }

  const last = Math.max(...penStrokes(first.timeline).map((stroke) => stroke.endTicks));
  assert.ok(second.cueTicks - (first.cueTicks + last) >= DEFAULT_REVEAL_DURATION_TICKS);
  const cueFrame = second.cueTicks / TICKS_PER_FRAME;
  const before = composeExportFrame(snapshot, cueFrame - 1);
  const finished = sceneFrame(snapshot, first, first.timeline.durationFrames, frozenPen);
  assert.equal(frameSha(before.source.data), frameSha(finished.data));
  assert.equal(penPlacement(first.timeline, first.timeline.durationFrames, placementPen).visible, false);

  for (let into = 0; into < 15; into += 1) {
    const composed = composeExportFrame(snapshot, cueFrame + into);
    const outgoing = sceneFrame(snapshot, first, first.timeline.durationFrames, null);
    const incoming = sceneFrame(snapshot, second, into, null);
    const elapsed = into * TICKS_PER_FRAME;
    const blended = new Uint8Array(outgoing.data.length);
    for (let y = 0; y < outgoing.height; y += 1) {
      for (let x = 0; x < outgoing.width; x += 1) {
        const src = wipePixelVisible('left-to-right', x, y, outgoing.width, outgoing.height, elapsed, DEFAULT_REVEAL_DURATION_TICKS)
          ? incoming.data
          : outgoing.data;
        const i = (y * outgoing.width + x) * 4;
        blended[i] = src[i];
        blended[i + 1] = src[i + 1];
        blended[i + 2] = src[i + 2];
        blended[i + 3] = src[i + 3];
      }
    }
    assert.equal(frameSha(composed.source.data), frameSha(blended), `wipe frame ${into} is the left-to-right blend, pen off`);
  }

  const markStrokeFrame = Math.floor(
    penStrokes(second.timeline).find((stroke) => stroke.layerId === 'lyr_002_01-head').startTicks / TICKS_PER_FRAME,
  );
  const drawing = composeExportFrame(snapshot, cueFrame + markStrokeFrame);
  const pixel = (14 * drawing.source.width + 14) * 4;
  assert.deepEqual(
    [drawing.source.data[pixel], drawing.source.data[pixel + 1], drawing.source.data[pixel + 2]],
    [0x7a, 0x1f, 0x2b],
  );
  assert.equal(penPlacement(second.timeline, markStrokeFrame, placementPen).visible, true);
});

test('a scene that cannot finish its pen draws and still hold 15 frames stops and does not wipe a layer', async (t) => {
  const dir = temp(t);
  // Scene 002 starts at frame 21, leaving too little time for the first scene and its hold.
  const words = [
    { text: '[MUSIC]', startSeconds: 0, endSeconds: 0.2 },
    { text: 'alpha', startSeconds: 0.3, endSeconds: 0.4 },
    { text: 'beta', startSeconds: 0.4, endSeconds: 0.5 },
    { text: 'gamma', startSeconds: 0.5, endSeconds: 2 / 3 },
    { text: 'delta', startSeconds: 1.4, endSeconds: 1.5 },
    { text: 'epsilon', startSeconds: 1.5, endSeconds: 1.6 },
    { text: 'zeta', startSeconds: 1.6, endSeconds: 1.7 },
  ];
  const planPath = twoScenePlan(dir, 3, words, false);
  const out = join(dir, 'out');
  const result = await produce({ planPath, outDir: out });
  assert.equal(result.ok, false);
  assert.deepEqual(result.stoppedAt, { step: 'fit', scene: '001' });
  assert.ok(
    result.errors?.[0].code === 'hold.too-short' || result.errors?.[0].code === 'duration.too-dense',
    JSON.stringify(result.errors),
  );
  assert.match(result.errors?.[0].message ?? '', /Scene 001/);
  assert.match(result.errors?.[0].message ?? '', /No layer was wiped inside the scene/);
  assert.equal(existsSync(join(out, 'fixture_cut.mp4')), false);
  const saved = projectScene(out);
  assert.ok(saved?.objectCues.every((cue) => cue.reveal.mode === 'draw'));
});

test('the pen delay is whole frames: a first stroke at tick 8 still keeps the pen off through the wipe (C095)', () => {
  assert.equal(penDelayTicks(420, 0), 420);
  assert.equal(penDelayTicks(420, 8), 420, '412 rounds up to 21 frames');
  assert.equal(penDelayTicks(420, 20), 400);
  assert.equal(penDelayTicks(420, 500), 0);
  assert.equal(penDelayTicks(0, 8), 0);
  for (const first of [0, 1, 8, 19, 20, 33, 419]) assert.equal(penDelayTicks(420, first) % 20, 0);
});
