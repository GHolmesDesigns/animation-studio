import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMotionReport, validateMotionReportInput, wholeVideoChecks } from './index.js';
import { BOXES, buildSceneCut, saveWholeVideoProject, SEGMENT_FRAMES, writeSceneStarts } from './testing/whole-video-fixture.js';

// C069: --whole-video checks a video of any number of scenes as a whole. The
// fixture is a three-scene cut (scenes 001-003, 60 frames each, 180 in all) with
// a still per scene and a project whose narration runs 180 frames.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE_SCENE = join(ROOT, 'fixtures', 'motion-report', 'scene');
const SCENES = [{ id: '001', boxes: [BOXES.a] }, { id: '002', boxes: [BOXES.b] }, { id: '003', boxes: [BOXES.c] }];

/** A temp folder removed after the test. */
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'whole-video-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * @param {string} dir
 * @param {{ projectScenes?: string[], narrationFrames?: number, stills?: string[] }} [opts]
 */
function setUp(dir, opts = {}) {
  const cut = buildSceneCut({ dir, scenes: SCENES, stills: opts.stills });
  const projectPath = saveWholeVideoProject({
    dir: join(dir, 'p'),
    fixtureScene: FIXTURE_SCENE,
    sceneIds: opts.projectScenes ?? ['001', '002', '003'],
    narrationFrames: opts.narrationFrames ?? cut.frames,
  });
  return { ...cut, projectPath };
}

/** @param {any} report @param {string} id */
const check = (report, id) => report.wholeVideo.checks.find((/** @type {{ id: string }} */ c) => c.id === id);

test('a whole three-scene video passes when every scene is in the starts, the project and the stills, and it runs as long as the narration; the scene results do not change', async (t) => {
  const dir = temp(t);
  const cut = setUp(dir);
  assert.equal(cut.frames, 3 * SEGMENT_FRAMES);
  const base = { videoPath: cut.videoPath, scenesPath: cut.scenesPath, projectPath: cut.projectPath, stillsDir: cut.stillsDir };
  const whole = await runMotionReport({ ...base, outDir: join(dir, 'whole'), wholeVideo: true });
  assert.equal(whole.ok, true, JSON.stringify(whole.ok ? null : whole.errors));
  if (!whole.ok) return;
  const report = /** @type {any} */ (whole.json);
  assert.equal(report.wholeVideo.result, 'pass');
  assert.deepEqual(report.wholeVideo.checks.map((/** @type {{ id: string, result: string }} */ c) => [c.id, c.result]), [
    ['starts-at-zero', 'pass'], ['duration', 'pass'], ['scenes-in-starts', 'pass'],
    ['scenes-in-project', 'pass'], ['stills', 'pass'], ['final-frames', 'pass'], ['final-ink', 'pass'],
  ]);
  assert.deepEqual(check(report, 'duration').detail, { videoFrames: 180, narrationFrames: 180, toleranceFrames: 1 });
  assert.ok(report.scenes.every((/** @type {any} */ s) => s.video.finalSsim >= 0.95));
  assert.ok(whole.stats.wallClockMs > 0 && whole.stats.peakRssBytes > 0);
  assert.ok(readFileSync(join(dir, 'whole', 'run-stats.json'), 'utf8').includes('peakRssBytes'));

  // The seven checks add a block and do not change scene gates or measurements.
  // Object-start rows do change (decision 0052): this project ties no object
  // to a word, so each one reads "not tied to a word" and the excerpt's
  // approved-start columns are absent. Without the flag those rows stay
  // "no sync target" and the columns stay.
  const plain = await runMotionReport({ ...base, outDir: join(dir, 'plain') });
  assert.equal(plain.ok, true);
  const plainJson = JSON.parse(readFileSync(join(dir, 'plain', 'motion-report.json'), 'utf8'));
  assert.equal('wholeVideo' in plainJson, false);
  const { wholeVideo, objectStartPolicy, scenes, ...rest } = JSON.parse(readFileSync(join(dir, 'whole', 'motion-report.json'), 'utf8'));
  const { objectStartPolicy: plainPolicy, scenes: plainScenes, ...plainRest } = plainJson;
  assert.ok(wholeVideo);
  assert.equal(objectStartPolicy.excerptTable, 'not used');
  assert.equal(objectStartPolicy.gate.gateFrames, 15);
  assert.equal(plainPolicy.reference.gated, false);
  assert.deepEqual(rest, plainRest);
  const dropStarts = (/** @type {any[]} */ list) => list.map(({ objectStarts, ...scene }) => scene);
  assert.deepEqual(dropStarts(scenes), dropStarts(plainScenes));
  for (const scene of scenes) {
    assert.ok(scene.objectStarts.length > 0, scene.id);
    for (const row of scene.objectStarts) {
      assert.equal(row.reason, 'not-tied', `${scene.id} ${row.name}`);
      assert.equal(row.note, 'not tied to a word');
      assert.equal(row.result, 'na');
      assert.equal(row.approvedStartFrame, null);
    }
  }
  for (const scene of plainScenes) {
    for (const row of scene.objectStarts) assert.equal(row.reason, 'no-sync-target', `${scene.id} ${row.name}`);
  }
  const md = readFileSync(join(dir, 'whole', 'motion-report.md'), 'utf8');
  const plainMd = readFileSync(join(dir, 'plain', 'motion-report.md'), 'utf8');
  const section = md.slice(md.indexOf('## Whole video'), md.indexOf('## Scene 001'));
  assert.match(section, /^## Whole video\n\nResult: Pass\./);
  assert.match(md, /not tied to a word/);
  assert.doesNotMatch(md, /Approved start \(reference\)/);
  assert.match(plainMd, /Approved start \(reference\)/);
  assert.doesNotMatch(plainMd, /not tied to a word/);
  assert.throws(() => readFileSync(join(dir, 'plain', 'run-stats.json')), /ENOENT/);
});

test('a scene missing from the starts, the project or the stills fails, with its id named', async (t) => {
  const dir = temp(t);
  const cut = setUp(join(dir, 'full'));

  // Missing from the starts.
  const starts = writeSceneStarts(join(dir, 'two-starts.json'), ['001', '003']);
  const a = await runMotionReport({ videoPath: cut.videoPath, scenesPath: starts, projectPath: cut.projectPath, stillsDir: cut.stillsDir, outDir: join(dir, 'a'), wholeVideo: true });
  assert.equal(a.ok, true, JSON.stringify(a.ok ? null : a.errors));
  if (!a.ok) return;
  assert.equal(/** @type {any} */ (a.json).wholeVideo.result, 'fail');
  assert.deepEqual(check(a.json, 'scenes-in-starts'), {
    id: 'scenes-in-starts', label: 'Every project scene is in the scene starts', result: 'fail',
    message: 'Missing from the scene starts: scn_002.', scenes: ['scn_002'],
  });

  // Missing from the project.
  const shortProject = saveWholeVideoProject({ dir: join(dir, 'p2'), fixtureScene: FIXTURE_SCENE, sceneIds: ['001', '002'], narrationFrames: cut.frames });
  const b = await runMotionReport({ videoPath: cut.videoPath, scenesPath: cut.scenesPath, projectPath: shortProject, stillsDir: cut.stillsDir, outDir: join(dir, 'b'), wholeVideo: true });
  assert.equal(b.ok, true);
  if (!b.ok) return;
  assert.equal(check(b.json, 'scenes-in-project').result, 'fail');
  assert.deepEqual(check(b.json, 'scenes-in-project').scenes, ['003']);
  assert.equal(check(b.json, 'scenes-in-project').message, 'Missing from the project: 003.');

  // Missing a still: named, not refused. Without --whole-video the same run is refused.
  unlinkSync(join(cut.stillsDir, '002.png'));
  const c = await runMotionReport({ videoPath: cut.videoPath, scenesPath: cut.scenesPath, projectPath: cut.projectPath, stillsDir: cut.stillsDir, outDir: join(dir, 'c'), wholeVideo: true });
  assert.equal(c.ok, true, JSON.stringify(c.ok ? null : c.errors));
  if (!c.ok) return;
  assert.deepEqual(check(c.json, 'stills').scenes, ['002']);
  assert.equal(check(c.json, 'stills').message, 'No still for: 002.');
  assert.equal(check(c.json, 'final-frames').result, 'pass', 'the scenes with stills still match them');
  const scene002 = /** @type {any} */ (c.json).scenes.find((/** @type {{ id: string }} */ s) => s.id === '002');
  assert.equal(scene002.gates.find((/** @type {{ id: string }} */ g) => g.id === 'finalSsim').result, 'na');
  const refused = await runMotionReport({ videoPath: cut.videoPath, scenesPath: cut.scenesPath, projectPath: cut.projectPath, stillsDir: cut.stillsDir, outDir: join(dir, 'd') });
  assert.equal(refused.ok, false);
  assert.deepEqual(refused.ok ? [] : refused.errors.map((e) => e.code), ['still.missing']);
});

test('a video more than one frame off the narration fails the duration check', async (t) => {
  const dir = temp(t);
  const cut = setUp(dir, { narrationFrames: 182 });
  const r = await runMotionReport({ videoPath: cut.videoPath, scenesPath: cut.scenesPath, projectPath: cut.projectPath, stillsDir: cut.stillsDir, outDir: join(dir, 'out'), wholeVideo: true });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(/** @type {any} */ (r.json).wholeVideo.result, 'fail');
  assert.equal(check(r.json, 'duration').message, 'The video has 180 frames and the narration 182: 2 frames shorter, more than the 1 allowed.');
  assert.match(readFileSync(join(dir, 'out', 'motion-report.md'), 'utf8'), /\| The video runs as long as the narration \| Fail \| The video has 180 frames/);

  // One frame either way is within the tolerance.
  const scenes = [{ id: '001', startFrame: 0 }];
  const at = (/** @type {number} */ narrationFrames) => wholeVideoChecks({
    videoFrames: 180, scenes, projectSceneIds: ['scn_001'], narrationDurationTicks: narrationFrames * 20, missingStills: [], finalSsim: new Map([['001', 0.99]]), finalInk: new Map(),
  }).checks.find((c) => c.id === 'duration')?.result;
  assert.deepEqual([at(179), at(181), at(178), at(182)], ['pass', 'pass', 'fail', 'fail']);
  const noNarration = wholeVideoChecks({ videoFrames: 180, scenes, projectSceneIds: ['scn_001'], narrationDurationTicks: null, missingStills: [], finalSsim: new Map(), finalInk: new Map() });
  assert.equal(noNarration.checks.find((c) => c.id === 'duration')?.message, 'The project has no narration to compare the video with.');
  const late = wholeVideoChecks({ videoFrames: 180, scenes: [{ id: '001', startFrame: 12 }], projectSceneIds: ['scn_001'], narrationDurationTicks: 3600, missingStills: [], finalSsim: new Map([['001', 0.99]]), finalInk: new Map() });
  assert.equal(late.checks[0].message, 'The first scene starts at frame 12, not 0.');
});

test('a whole-video run needs a project and stills, and a reference run needs stills and a reference that exists', () => {
  const base = { videoPath: join(ROOT, 'fixtures', 'motion-report', 'cut.mp4'), scenesPath: join(ROOT, 'fixtures', 'motion-report', 'scenes.json'), outDir: join(tmpdir(), 'never-written') };
  const codes = (/** @type {object} */ extra) => validateMotionReportInput({ ...base, ...extra }).map((e) => e.code);
  assert.deepEqual(codes({ wholeVideo: true }), ['whole-video.needs-project', 'whole-video.needs-stills']);
  assert.deepEqual(codes({ referencePath: join(ROOT, 'no-such.mp4') }), ['reference.missing', 'reference.needs-stills']);
  assert.deepEqual(codes({ referencePath: base.videoPath, stillsDir: join(ROOT, 'fixtures', 'motion-report', 'stills') }), []);
  assert.deepEqual(codes({}), []);
});
