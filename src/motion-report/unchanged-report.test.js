import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMotionReport } from './index.js';
import { saveFixtureProject } from './testing/fixture-project.js';

// C061 changes how an anchored scene is graded and nothing else. A scene with
// no word-anchored object, and a run without a project or without narration
// words, must write the same bytes `origin/main` wrote before the change.
// fixtures/motion-report-baseline/expected holds those bytes (see its README).

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASELINE = join(ROOT, 'fixtures', 'motion-report-baseline');
const INPUT = join(BASELINE, 'input');

/**
 * Run the report on the frozen cut with `project`, and compare both files with
 * the bytes main wrote for `name`.
 * @param {string} name
 * @param {{ words: boolean } | null} project `null` runs without `--project`.
 */
async function assertUnchanged(name, project) {
  const dir = mkdtempSync(join(tmpdir(), `unchanged-${name}-`));
  try {
    const projectPath = project === null
      ? undefined
      : saveFixtureProject({ inputDir: INPUT, workDir: dir, ...project });
    const out = join(dir, 'out');
    const result = await runMotionReport({
      videoPath: join(INPUT, 'cut.mp4'),
      scenesPath: join(INPUT, 'scenes.json'),
      outDir: out,
      projectPath,
      stillsDir: join(INPUT, 'stills'),
    });
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    for (const file of ['motion-report.json', 'motion-report.md']) {
      const expected = readFileSync(join(BASELINE, 'expected', name, file));
      const actual = readFileSync(join(out, file));
      assert.equal(actual.equals(expected), true, `${name}/${file} differs from the bytes origin/main wrote`);
    }
    return JSON.parse(readFileSync(join(out, 'motion-report.json'), 'utf8'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("an unanchored scene's report is unchanged: narration words, no anchors", async () => {
  const report = await assertUnchanged('words-no-anchors', { words: true });
  const [scene] = report.scenes;
  // Nothing C061 adds appears, and the four pacing rows still grade (the hold
  // is 0.67 s against a 2.0 s gate, and the hand is never on screen).
  assert.equal('penWaits' in scene, false);
  assert.equal('anchoredGrading' in scene, false);
  assert.equal(report.objectStartPolicy.decision, '0041');
  assert.equal(report.schemaVersion, 1);
  const result = (id) => scene.gates.find((g) => g.id === id).result;
  assert.equal(result('holdSeconds'), 'fail');
  assert.equal(result('handOnScreenShare'), 'fail');
  assert.equal(scene.gates.some((g) => g.result === 'report-only'), false);
  assert.equal(scene.objectStarts.some((r) => r.reason === 'pen-wait'), false);
});

test("an unanchored scene's report is unchanged: a project with no narration words", async () => {
  await assertUnchanged('no-narration-words', { words: false });
});

test("an unanchored scene's report is unchanged: no project at all", async () => {
  const report = await assertUnchanged('no-project', null);
  assert.equal('objectStarts' in report.scenes[0] && report.scenes[0].objectStarts !== null, false);
  assert.equal('objectStartPolicy' in report, false);
});
