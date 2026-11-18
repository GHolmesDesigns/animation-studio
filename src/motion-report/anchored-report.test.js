import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMotionReport } from './index.js';
import { readFixtureFlags, saveFixtureProject } from './testing/fixture-project.js';

// Decision 0045 (C061), end to end on the frozen fixture cut
// (fixtures/motion-report-baseline/input). The cut's video never changes:
// Character starts at frame 10 and Prop at frame 55. The words are 0 "Character"
// (frame 10, tick 200), 1 "early" (frame 39, tick 780) and 2 "Prop" (frame 40,
// tick 800). What changes between tests is the project: which object is tied to
// which word, and where the pen is on the project's timeline.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const INPUT = join(ROOT, 'fixtures', 'motion-report-baseline', 'input');
const PACING = ['drawingShare', 'holdSeconds', 'longestStallSeconds', 'handOnScreenShare'];

/**
 * Save a project from `options`, run the report on the frozen cut, and return
 * what it wrote. Every project here leaves a two-frame lift between Character
 * and Prop unless `propGapTicks` says otherwise, so the fixture's own 300 px
 * jump with no lift does not fail the scene by itself. `twice` runs the report
 * a second time and checks the JSON and Markdown are byte-identical.
 * @param {Omit<Parameters<typeof saveFixtureProject>[0], 'inputDir' | 'workDir'>} options
 * @param {{ twice?: boolean }} [extra]
 */
async function report(options, { twice = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'anchored-report-'));
  try {
    const projectPath = saveFixtureProject({
      inputDir: INPUT, workDir: dir, propGapTicks: 40, ...options,
    });
    const run = async (name) => {
      const out = join(dir, name);
      const result = await runMotionReport({
        videoPath: join(INPUT, 'cut.mp4'),
        scenesPath: join(INPUT, 'scenes.json'),
        outDir: out,
        projectPath,
        stillsDir: join(INPUT, 'stills'),
      });
      assert.equal(result.ok, true, JSON.stringify(result.errors));
      return {
        json: readFileSync(join(out, 'motion-report.json')),
        markdown: readFileSync(join(out, 'motion-report.md'), 'utf8'),
        scene: /** @type {any} */ (result.json).scenes[0],
      };
    };
    const first = await run('out1');
    if (twice) {
      const second = await run('out2');
      assert.equal(first.json.equals(second.json), true, 'JSON is byte-identical across two runs');
      assert.equal(first.markdown, second.markdown, 'Markdown is byte-identical across two runs');
    }
    return first;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const row = (scene, name) => scene.objectStarts.find((r) => r.name === name);
const gate = (scene, id) => scene.gates.find((g) => g.id === id);

// Tests marked [unchanged] assert behaviour C061 must not move, with no field C061
// adds, so they pass on origin/main as well. The others need the change.

test('[unchanged] a free-pen late start still fails the word gate', async () => {
  // Prop is tied to "early" (frame 39), 16 frames before it starts. The pen
  // drew Character during ticks 0-40 and Prop during 40-120, so at tick 780
  // it was free.
  const { scene, markdown } = await report({ anchors: { character: 0, prop: 1 } });
  const prop = row(scene, 'Prop');
  assert.equal(prop.result, 'fail');
  assert.equal(prop.reason, 'late');
  assert.equal(prop.wordDriftFrames, readFixtureFlags(INPUT).propEarlyWordDriftFrames);
  assert.equal(row(scene, 'Character').result, 'pass');
  // The hold (0.67 s) and hand on screen (0%) would fail their Wave 3 gates (C062).
  assert.match(markdown, /\| scene \| .*\| Fail, 4 report only \(2 would fail\) \|\n/);
});

test('[unchanged] a free pen at the word keeps the 15-frame grade, exactly 15 frames late passes', async () => {
  // Prop is tied to "Prop" (frame 40) and starts at frame 55. The pen was free.
  const { scene } = await report({ anchors: { character: 0, prop: 2 } });
  const prop = row(scene, 'Prop');
  assert.equal(prop.result, 'pass');
  assert.equal(prop.reason, 'within-gate');
  assert.equal(prop.wordDriftFrames, 15);
});

test('a pacing row in an anchored scene is report-only, on the report', async () => {
  // Same project as the free-pen late start. The hold is 0.67 s (gate 2.0 s)
  // and the hand is never on screen (gate 55%): both read report-only, so the
  // scene's Fail is the late start alone.
  const { scene } = await report({ anchors: { character: 0, prop: 1 } });
  for (const id of PACING) assert.equal(gate(scene, id).result, 'report-only', id);
  assert.ok(Math.abs(gate(scene, 'holdSeconds').value - 2 / 3) < 1e-6, 'the hold keeps its value');
  assert.match(gate(scene, 'holdSeconds').note, /Wave 3 gate: at least 2\.0 s, would read Fail/);
  assert.equal(gate(scene, 'handOnScreenShare').value, 0);
  assert.equal(scene.gates.filter((g) => g.result === 'fail').length, 0);
  assert.deepEqual(scene.penWaits, []);
  assert.deepEqual(scene.anchoredGrading.penWaitTest, { ran: true });
  assert.equal(scene.anchoredGrading.decision, '0045');
});

test('a pen wait is listed and does not fail the scene', async () => {
  // Both objects are tied to "Character" (frame 10, tick 200). The pen is on
  // Character during ticks 180-220, so Prop (which starts at frame 55, 45 frames
  // late) waited for the pen.
  const { scene, markdown } = await report({
    anchors: { character: 0, prop: 0 }, characterCueTicks: 180,
  }, { twice: true });
  const prop = row(scene, 'Prop');
  assert.equal(prop.result, 'na');
  assert.equal(prop.reason, 'pen-wait');
  assert.equal(prop.wordDriftFrames, 45);
  assert.equal(prop.gated, true);
  assert.equal(row(scene, 'Character').result, 'pass');

  assert.equal(scene.penWaits.length, 1);
  const [wait] = scene.penWaits;
  assert.equal(wait.name, 'Prop');
  assert.deepEqual(wait.selectedWord, { index: 0, text: 'Character' });
  assert.equal(wait.wordStartFrame, 10);
  assert.equal(wait.videoStartFrame, 55);
  assert.equal(wait.waitFrames, 45);
  assert.equal(wait.waitSeconds, 1.5);
  assert.deepEqual(wait.heldBy, { layerId: 'lyr_character', name: 'Character' });
  assert.deepEqual(wait.drawingAtWord, { layerId: 'lyr_character', name: 'Character' });

  assert.equal(scene.gates.some((g) => g.result === 'fail'), false);
  assert.match(markdown, /\| scene \| .*\| Pass, 4 report only \(2 would fail\), 1 pen wait \(longest 1\.50 s\) \|\n/);
  assert.match(markdown, /Pen waits \(decision 0045\)/);
  assert.match(markdown, /\| Prop \| Character \(word 0\) \| 10 \| 55 \| \+45 frames \(1\.50 s\) \| Character \| Character \|/);
});

test('the first drawing on a word is graded and the later ones are listed', async () => {
  // Same project as above, read for the grading split: Character (pen free at
  // its word) is graded, Prop (pen busy with Character) is listed.
  const { scene } = await report({
    anchors: { character: 0, prop: 0 }, characterCueTicks: 180,
  });
  const graded = scene.objectStarts.filter((r) => r.result === 'pass' || r.result === 'fail');
  const listed = scene.objectStarts.filter((r) => r.reason === 'pen-wait');
  assert.deepEqual(graded.map((r) => r.name), ['Character']);
  assert.deepEqual(listed.map((r) => r.name), ['Prop']);
  assert.deepEqual(scene.penWaits.map((w) => w.name), ['Prop']);
});

test('a wait behind an earlier word is a wait, held by the object before it', async () => {
  // Character is tied to word 0 and Prop to word 2 ("Prop", frame 40). The pen
  // is on Character during ticks 770-810, which holds tick 800, so Prop's word
  // arrived while the pen was busy with the object of an earlier word. Prop is
  // 15 frames late, inside the gate, and is still a wait.
  const { scene } = await report({
    anchors: { character: 0, prop: 2 }, characterCueTicks: 770,
  });
  assert.equal(row(scene, 'Character').result, 'pass', 'Character: pen free at tick 200');
  const prop = row(scene, 'Prop');
  assert.equal(prop.result, 'na');
  assert.equal(prop.reason, 'pen-wait');
  assert.equal(prop.wordDriftFrames, readFixtureFlags(INPUT).propWordDriftFrames);
  const [wait] = scene.penWaits;
  assert.equal(wait.waitFrames, 15);
  assert.equal(wait.heldBy.name, 'Character');
  assert.equal(wait.drawingAtWord.name, 'Character');
});

test('[unchanged] other rows still fail an anchored scene: a lift-less jump fails it', async () => {
  // Character ends and Prop begins in the same tick: a 300 px jump with no lift.
  const { scene, markdown } = await report({
    anchors: { character: 0, prop: 2 }, propGapTicks: 0,
  });
  assert.equal(gate(scene, 'liftLessJumps').result, 'fail');
  assert.match(markdown, /\| scene \| .*\| Fail, 4 report only \(2 would fail\) \|\n/);
});

// The project cues the scene 5 frames (100 ticks) after the start the starts
// file gives it, so the project's ticks are not on the report's clock. Prop is
// tied to "Character" and starts 45 frames after it.
const DISAGREE = {
  anchors: { character: 0, prop: 0 }, characterCueTicks: 180, sceneCueTicks: 100,
};

test('[unchanged] the busy test is not run when the scene start and the project disagree: nothing is exempted', async () => {
  const { scene } = await report(DISAGREE);
  const prop = row(scene, 'Prop');
  assert.equal(prop.result, 'fail');
  assert.equal(prop.reason, 'late');
  assert.equal(prop.wordDriftFrames, 45);
  assert.equal(scene.objectStarts.some((r) => r.reason === 'pen-wait'), false);
});

test('the busy test is not run when the scene start and the project disagree: the report says why', async () => {
  const { scene, markdown } = await report(DISAGREE);
  assert.deepEqual(scene.penWaits, []);
  assert.equal(scene.anchoredGrading.penWaitTest.ran, false);
  assert.match(scene.anchoredGrading.penWaitTest.reason, /starts at frame 0 in the scene-starts file but the project cues it at tick 100 \(frame 5\)/);
  assert.match(markdown, /Pen waits \(decision 0045\): not decided\. The pen-busy test did not run for this scene: the scene starts at frame 0/);
  assert.match(markdown, /No object was exempted from the word gate\./);
  // The pacing rows are report-only whether or not the test ran.
  for (const id of PACING) assert.equal(gate(scene, id).result, 'report-only', id);
});
