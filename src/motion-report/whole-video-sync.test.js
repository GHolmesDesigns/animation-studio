import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMotionReport, scoreObjectStarts } from './index.js';
import { readFixtureFlags, saveFixtureProject } from './testing/fixture-project.js';
import { resolveBinary } from '../project/export-ffmpeg.js';

// C075, decision 0052: --whole-video grades every word-anchored object and does
// not read the excerpt table. Without the flag the report is unchanged.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const INPUT = join(ROOT, 'fixtures', 'motion-report-baseline', 'input');
const BASELINE = join(ROOT, 'fixtures', 'motion-report-baseline', 'expected');

/**
 * @param {import('node:test').TestContext} t
 * @param {{
 *   anchors: { character: number | null, prop: number | null },
 *   characterCueTicks?: number,
 *   propGapTicks?: number,
 *   wholeVideo?: boolean,
 *   sceneId?: string,
 * }} options Scene id `001` is not in the excerpt table. `scene` is.
 */
async function runCut(t, options) {
  const {
    anchors, characterCueTicks = 0, propGapTicks = 40, wholeVideo = false, sceneId = '001',
  } = options;
  const dir = mkdtempSync(join(tmpdir(), 'whole-sync-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const projectPath = saveFixtureProject({
    inputDir: INPUT, workDir: dir, anchors, characterCueTicks, propGapTicks, sceneId,
  });
  const scenesPath = sceneId === 'scene' ? join(INPUT, 'scenes.json') : join(dir, 'scenes.json');
  const stillsDir = sceneId === 'scene' ? join(INPUT, 'stills') : join(dir, 'stills');
  if (sceneId !== 'scene') {
    mkdirSync(stillsDir);
    copyFileSync(join(INPUT, 'stills', 'scene.png'), join(stillsDir, `${sceneId}.png`));
    writeFileSync(scenesPath, `${JSON.stringify({
      scenes: [{ id: sceneId, startFrame: 0, characterLayerIds: ['lyr_character'] }],
    }, null, 2)}\n`);
  }
  const result = await runMotionReport({
    videoPath: join(INPUT, 'cut.mp4'),
    scenesPath,
    outDir: join(dir, 'out'),
    projectPath,
    stillsDir,
    wholeVideo,
  });
  assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
  const report = /** @type {any} */ (result.json);
  return {
    report,
    scene: report.scenes[0],
    markdown: readFileSync(join(dir, 'out', 'motion-report.md'), 'utf8'),
  };
}

const row = (scene, name) => scene.objectStarts.find((r) => r.name === name);

test('a 5:4 whole-video run compares native-size stills and keeps word-start grading; its reference stays read-only', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'whole-sync-5x4-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const width = 1350;
  const height = 1080;
  const ffmpeg = resolveBinary('ffmpeg');
  assert.ok(ffmpeg, 'ffmpeg is required for the 5:4 motion-report fixture');
  const videoPath = join(dir, 'cut-5x4.mp4');
  const scaled = spawnSync(ffmpeg, [
    '-y', '-v', 'error', '-i', join(INPUT, 'cut.mp4'), '-vf', `scale=${width}:${height}:flags=neighbor`,
    '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', videoPath,
  ], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  assert.equal(scaled.status, 0, scaled.stderr);

  const stillsDir = join(dir, 'stills');
  mkdirSync(stillsDir);
  const scaledStill = spawnSync(ffmpeg, [
    '-y', '-v', 'error', '-i', join(INPUT, 'stills', 'scene.png'),
    '-vf', `scale=${width}:${height}:flags=neighbor`, join(stillsDir, '001.png'),
  ], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  assert.equal(scaledStill.status, 0, scaledStill.stderr);
  const scenesPath = join(dir, 'scenes.json');
  writeFileSync(scenesPath, JSON.stringify({
    scenes: [{ id: '001', startFrame: 0, characterLayerIds: ['lyr_character'] }],
  }));
  const projectPath = saveFixtureProject({
    inputDir: INPUT,
    workDir: join(dir, 'project-work'),
    anchors: { character: null, prop: 1 },
    sceneId: '001',
    size: { width, height },
  });
  const base = {
    videoPath,
    scenesPath,
    projectPath,
    stillsDir,
    wholeVideo: true,
  };
  const first = await runMotionReport({ ...base, outDir: join(dir, 'out-1') });
  assert.equal(first.ok, true, JSON.stringify(first.ok ? null : first.errors));
  if (!first.ok) return;
  const prop = row(first.json.scenes[0], 'Prop');
  assert.equal(prop.result, 'fail');
  assert.equal(prop.wordDriftFrames, 16);
  assert.equal(first.json.video.width, width);
  assert.equal(first.json.video.height, height);
  assert.equal(first.json.scenes[0].video.finalSsim >= 0.95, true);
  assert.equal(first.json.wholeVideo.checks.find((c) => c.id === 'final-ink')?.result, 'pass');
  const second = await runMotionReport({ ...base, outDir: join(dir, 'out-2') });
  assert.equal(second.ok, true);
  for (const file of ['motion-report.json', 'motion-report.md']) {
    assert.equal(
      readFileSync(join(dir, 'out-1', file)).equals(readFileSync(join(dir, 'out-2', file))),
      true,
      file,
    );
  }

  // The report must name and fail a 5:4 scene when its approved still has the
  // fixture's original 16:9 dimensions; it must not stretch that still.
  writeFileSync(join(stillsDir, '001.png'), readFileSync(join(INPUT, 'stills', 'scene.png')));
  const wrongSize = await runMotionReport({ ...base, outDir: join(dir, 'wrong-size') });
  assert.equal(wrongSize.ok, true);
  if (!wrongSize.ok) return;
  const stillCheck = wrongSize.json.wholeVideo.checks.find((check) => check.id === 'stills');
  assert.equal(stillCheck.result, 'fail');
  assert.match(stillCheck.message, /Still size must match the 1350×1080 video: 001 \(320×180\)\./);
  assert.equal(wrongSize.json.wholeVideo.checks.find((check) => check.id === 'final-ink')?.detail?.scenes.length, 0);
});

/** @param {string} name @param {number | null} startFrame */
function video(name, startFrame) {
  return {
    layerId: 'lyr',
    name,
    measuredPixelCount: 500,
    tooSmall: false,
    startFrame,
    halfFrame: startFrame === null ? null : startFrame + 4,
    doneFrame: startFrame === null ? null : startFrame + 8,
    finalShare: 1,
  };
}

test('a whole video grades every word-anchored object', async (t) => {
  // Scene 001 is not in the excerpt table. Both objects are tied to a word
  // they start on: Character at frame 10, Prop exactly 15 frames after frame 40.
  const flags = readFixtureFlags(INPUT);
  const { scene, markdown, report } = await runCut(t, {
    anchors: { character: 0, prop: 2 }, wholeVideo: true,
  });
  const character = row(scene, 'Character');
  const prop = row(scene, 'Prop');
  assert.equal(character.result, 'pass');
  assert.equal(character.reason, 'within-gate');
  assert.equal(character.gated, true);
  assert.equal(character.wordDriftFrames, 0);
  assert.equal(character.approvedStartFrame, null);
  assert.equal(character.approvedDriftFrames, null);
  assert.equal(prop.result, 'pass');
  assert.equal(prop.reason, 'within-gate');
  assert.equal(prop.gated, true);
  assert.equal(prop.wordDriftFrames, flags.propWordDriftFrames);
  assert.equal(prop.approvedStartFrame, null);
  assert.equal(report.objectStartPolicy.decision, '0041');
  assert.equal(report.objectStartPolicy.gate.gateFrames, 15);
  assert.equal(report.objectStartPolicy.excerptTable, 'not used');
  assert.equal('reference' in report.objectStartPolicy, false);
  assert.match(markdown, /grades every object tied to a narration word/);
  assert.doesNotMatch(markdown, /Approved start \(reference\)/);

  // The table's "not gated" mark is ignored when the object has a word.
  const [graded] = scoreObjectStarts(
    [video('06-screen-windows', 143)],
    [{
      name: '06-screen-windows',
      approvedStartFrame: 42,
      gated: false,
      ungatedReason: 'Approved cut draws this before the head.',
    }],
    null,
    {
      sceneNarrationStart: 0,
      wholeVideo: true,
      wordAnchors: [{ layerId: 'lyr', wordIndex: 12, text: 'The', startFrame: 143 }],
    },
  );
  assert.equal(graded.result, 'pass');
  assert.equal(graded.gated, true);
  assert.equal(graded.approvedStartFrame, null);
  assert.equal(graded.approvedDriftFrames, null);

  const [small] = scoreObjectStarts(
    [{ ...video('30-whiteboard', null), tooSmall: true, measuredPixelCount: 10, startFrame: null }],
    [{ name: '30-whiteboard', approvedStartFrame: null, gated: false, ungatedReason: 'from the table' }],
    null,
    {
      sceneNarrationStart: 0,
      wholeVideo: true,
      wordAnchors: [{ layerId: 'lyr', wordIndex: 1, text: 'The', startFrame: 143 }],
    },
  );
  assert.equal(small.result, 'na');
  assert.equal(small.reason, 'too-small');
  assert.equal(small.note, 'too small to measure');
});

test('a pen wait in a whole video is listed, not graded', async (t) => {
  // Both objects are tied to "Character" (frame 10). The pen is on Character
  // at that word, so Prop, 45 frames later and outside the excerpt table, waited.
  const { scene, markdown } = await runCut(t, {
    anchors: { character: 0, prop: 0 },
    characterCueTicks: 180,
    wholeVideo: true,
  });
  const prop = row(scene, 'Prop');
  assert.equal(prop.result, 'na');
  assert.equal(prop.reason, 'pen-wait');
  assert.equal(prop.gated, true);
  assert.equal(prop.wordDriftFrames, 45);
  assert.equal(prop.approvedStartFrame, null);
  assert.equal(row(scene, 'Character').result, 'pass');
  assert.equal(scene.penWaits.length, 1);
  assert.equal(scene.penWaits[0].name, 'Prop');
  assert.equal(scene.penWaits[0].waitFrames, 45);
  assert.equal(scene.gates.some((g) => g.result === 'fail'), false);
  assert.match(markdown, /Pen waits \(decision 0045\)/);
  assert.match(markdown, /not graded and is listed under Pen waits/);
  assert.doesNotMatch(markdown, /Approved start \(reference\)/);
});

test('an untied object reads not tied to a word', async (t) => {
  const { scene, markdown } = await runCut(t, {
    anchors: { character: 0, prop: null }, wholeVideo: true,
  });
  const prop = row(scene, 'Prop');
  assert.equal(prop.result, 'na');
  assert.equal(prop.reason, 'not-tied');
  assert.equal(prop.note, 'not tied to a word');
  assert.equal(prop.gated, false);
  assert.equal(prop.selectedWord, null);
  assert.equal(prop.approvedStartFrame, null);
  assert.equal(row(scene, 'Character').result, 'pass');
  assert.match(markdown, /N\/A \(not tied to a word\)/);
  assert.equal(scene.gates.some((g) => g.result === 'fail'), false);

  // A table entry that would have failed for a missing word is not graded.
  const [untied] = scoreObjectStarts(
    [video('02-head', 104)],
    [{ name: '02-head', approvedStartFrame: 104, gated: true }],
    null,
    { sceneNarrationStart: 0, wholeVideo: true, wordAnchors: [] },
  );
  assert.equal(untied.result, 'na');
  assert.equal(untied.reason, 'not-tied');
  assert.equal(untied.note, 'not tied to a word');
  assert.equal(untied.approvedStartFrame, null);
});

test('a run without --whole-video is unchanged', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'whole-sync-plain-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const projectPath = saveFixtureProject({ inputDir: INPUT, workDir: dir, words: true });
  const out = join(dir, 'out');
  const result = await runMotionReport({
    videoPath: join(INPUT, 'cut.mp4'),
    scenesPath: join(INPUT, 'scenes.json'),
    outDir: out,
    projectPath,
    stillsDir: join(INPUT, 'stills'),
  });
  assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
  for (const file of ['motion-report.json', 'motion-report.md']) {
    const expected = readFileSync(join(BASELINE, 'words-no-anchors', file));
    const actual = readFileSync(join(out, file));
    assert.equal(actual.equals(expected), true, `${file} differs from the bytes a run without --whole-video writes`);
  }

  // Word anchors outside the excerpt table still read "no sync target".
  const outside = await runCut(t, {
    anchors: { character: 0, prop: 2 }, wholeVideo: false,
  });
  assert.equal('wholeVideo' in outside.report, false);
  assert.equal(outside.report.objectStartPolicy.reference.gated, false);
  assert.equal('excerptTable' in outside.report.objectStartPolicy, false);
  for (const name of ['Character', 'Prop']) {
    const object = row(outside.scene, name);
    assert.equal(object.result, 'na');
    assert.equal(object.reason, 'no-sync-target');
    assert.equal(object.note, 'no sync target');
    assert.equal(object.gated, false);
  }
  assert.match(outside.markdown, /Approved start \(reference\)/);
  assert.match(outside.markdown, /reference only and never set the result/);
  assert.doesNotMatch(outside.markdown, /not tied to a word/);

  // The excerpt table still supplies the approved starts it always did.
  const flags = readFixtureFlags(INPUT);
  const listed = await runCut(t, {
    anchors: { character: 0, prop: 2 }, wholeVideo: false, sceneId: 'scene',
  });
  const character = row(listed.scene, 'Character');
  const prop = row(listed.scene, 'Prop');
  assert.equal(character.result, 'pass');
  assert.equal(character.approvedStartFrame, 10);
  assert.equal(character.approvedDriftFrames, 0);
  assert.equal(prop.result, 'pass');
  assert.equal(prop.approvedStartFrame, flags.propApprovedStart);
  assert.equal(prop.approvedDriftFrames, flags.propApprovedDriftFrames);
  assert.match(listed.markdown, /Approved start \(reference\)/);
});
