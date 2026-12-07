// @ts-check
// C143: the motion report finds a scene's still by its scene number, whatever
// prefix the file name uses. NNN.png still wins. One file ending in -NNN.png
// or _NNN.png is accepted. Two or more is still.ambiguous. None stays
// still.missing. An explicit still file wins, and a Week 1 report stays the
// bytes main recorded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMotionReport } from './index.js';
import { resolveStill } from './run-report.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASELINE = join(ROOT, 'fixtures', 'motion-report-baseline');
const INPUT = join(BASELINE, 'input');

/** @param {import('node:test').TestContext} t */
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'still-lookup-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * @param {string} dir
 * @param {readonly string[]} names
 */
function writeStills(dir, names) {
  const folder = join(dir, 'stills');
  mkdirSync(folder);
  for (const name of names) writeFileSync(join(folder, name), 'png');
  return folder;
}

test('a Brightwell stills folder resolves scenes 001 through 008', (t) => {
  const names = Array.from({ length: 8 }, (_, i) => `brightwell-${String(i + 1).padStart(3, '0')}.png`);
  const folder = writeStills(temp(t), names);
  for (const name of names) {
    const sceneId = name.slice('brightwell-'.length, -'.png'.length);
    const found = resolveStill(folder, sceneId);
    assert.equal(found.ok && found.path, join(folder, name), sceneId);
  }
});

test('a Week 2 file name ending in -NNN.png resolves that scene', (t) => {
  const folder = writeStills(temp(t), ['1920x1080_The_Spine_Week_02-004.png']);
  const found = resolveStill(folder, '004');
  assert.equal(found.ok && found.path, join(folder, '1920x1080_The_Spine_Week_02-004.png'));
});

test('the one PNG whose name ends in _NNN.png resolves that scene', (t) => {
  const folder = writeStills(temp(t), ['take_005.png']);
  const found = resolveStill(folder, '005');
  assert.equal(found.ok && found.path, join(folder, 'take_005.png'));
});

test('the Week 1 prefixed name still resolves when NNN.png is absent', (t) => {
  const folder = writeStills(temp(t), ['1920x1080_The_Spine_Week_01-003.png']);
  const found = resolveStill(folder, '003');
  assert.equal(found.ok && found.path, join(folder, '1920x1080_The_Spine_Week_01-003.png'));
});

test('NNN.png wins even when other files also end in that scene number', (t) => {
  const folder = writeStills(temp(t), [
    'x-003.png',
    '003.png',
    'y-003.png',
    '1920x1080_The_Spine_Week_01-003.png',
  ]);
  const found = resolveStill(folder, '003');
  assert.equal(found.ok && found.path, join(folder, '003.png'));
});

test('a name that only shares digits with the scene number does not resolve it', (t) => {
  const folder = writeStills(temp(t), ['brightwell-001.png', 'brightwell001.png', 'x-0010.png']);
  for (const sceneId of ['01', '1']) {
    const found = resolveStill(folder, sceneId);
    assert.equal(found.ok, false, sceneId);
    assert.deepEqual(found.ok ? [] : found.errors.map((e) => e.code), ['still.missing']);
  }
  const scene = resolveStill(folder, '001');
  assert.equal(scene.ok && scene.path, join(folder, 'brightwell-001.png'));
  const longer = resolveStill(folder, '0010');
  assert.equal(longer.ok && longer.path, join(folder, 'x-0010.png'));
});

test('a directory whose name ends in the scene number is not a still', (t) => {
  const dir = temp(t);
  const folder = join(dir, 'stills');
  mkdirSync(join(folder, 'x-003.png'), { recursive: true });
  const missing = resolveStill(folder, '003');
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.ok ? [] : missing.errors.map((e) => e.code), ['still.missing']);
  writeFileSync(join(folder, 'y-003.png'), 'png');
  const found = resolveStill(folder, '003');
  assert.equal(found.ok && found.path, join(folder, 'y-003.png'));
});

test('two stills ending in the same scene number refuse with still.ambiguous and name both', (t) => {
  const folder = writeStills(temp(t), ['y-003.png', 'notes.txt', 'x-003.png', 'other-004.png']);
  const found = resolveStill(folder, '003');
  assert.equal(found.ok, false);
  assert.deepEqual(found.ok ? null : found.errors, [{
    code: 'still.ambiguous',
    message: `More than one approved still matches scene "003" in ${folder}: x-003.png, y-003.png.`,
  }]);
});

test('a dash match and an underscore match for the same scene are ambiguous', (t) => {
  const folder = writeStills(temp(t), ['clip_003.png', 'x-003.png']);
  const found = resolveStill(folder, '003');
  assert.equal(found.ok, false);
  assert.deepEqual(found.ok ? null : found.errors, [{
    code: 'still.ambiguous',
    message: `More than one approved still matches scene "003" in ${folder}: clip_003.png, x-003.png.`,
  }]);
});

test('a folder with no still for the scene keeps still.missing', (t) => {
  const folder = writeStills(temp(t), ['notes.txt', 'brightwell-999.png']);
  const found = resolveStill(folder, '003');
  assert.equal(found.ok, false);
  assert.deepEqual(found.ok ? null : found.errors, [{
    code: 'still.missing',
    message: `No approved still found for scene "003" in ${folder}.`,
  }]);
});

test('an empty stills folder keeps still.missing', (t) => {
  const folder = writeStills(temp(t), []);
  const found = resolveStill(folder, '003');
  assert.equal(found.ok, false);
  assert.deepEqual(found.ok ? null : found.errors, [{
    code: 'still.missing',
    message: `No approved still found for scene "003" in ${folder}.`,
  }]);
});

test('an explicit still file wins over every other name in the folder', (t) => {
  const folder = writeStills(temp(t), ['003.png', 'x-003.png', 'y-003.png', 'chosen.png']);
  const found = resolveStill(folder, '003', 'chosen.png');
  assert.equal(found.ok && found.path, join(folder, 'chosen.png'));
});

test('a missing explicit still file stays still.missing and does not search the folder', (t) => {
  const folder = writeStills(temp(t), ['003.png', 'brightwell-003.png']);
  const found = resolveStill(folder, '003', 'chosen.png');
  assert.equal(found.ok, false);
  assert.deepEqual(found.ok ? null : found.errors, [{
    code: 'still.missing',
    message: `No approved still found for scene "003" in ${folder}.`,
  }]);
});

test('no stills folder leaves the scene without a still', () => {
  const found = resolveStill(undefined, '001');
  assert.deepEqual(found, { ok: true, path: null });
});

test('Week 1 still names write the report bytes main recorded for scene.png', async () => {
  // The frozen baseline scene id is "scene", so Week 1's two names are
  // scene.png and 1920x1080_The_Spine_Week_01-scene.png. expected/no-project
  // is the report origin/main writes for that cut with scene.png and no project.
  const still = readFileSync(join(INPUT, 'stills', 'scene.png'));
  const dirs = ['scene.png', '1920x1080_The_Spine_Week_01-scene.png'].map((fileName) => {
    const dir = mkdtempSync(join(tmpdir(), 'still-week1-'));
    const folder = join(dir, 'stills');
    mkdirSync(folder);
    writeFileSync(join(folder, fileName), still);
    return { dir, folder, fileName };
  });
  try {
    /** @type {string[]} */
    const outs = [];
    for (const { folder, fileName, dir } of dirs) {
      const out = join(dir, 'out');
      const result = await runMotionReport({
        videoPath: join(INPUT, 'cut.mp4'),
        scenesPath: join(INPUT, 'scenes.json'),
        outDir: out,
        stillsDir: folder,
      });
      assert.equal(result.ok, true, `${fileName}: ${JSON.stringify(result.ok ? null : result.errors)}`);
      for (const file of ['motion-report.json', 'motion-report.md']) {
        const expected = readFileSync(join(BASELINE, 'expected', 'no-project', file));
        const actual = readFileSync(join(out, file));
        assert.equal(actual.equals(expected), true, `${fileName} ${file} differs from the bytes main recorded`);
      }
      outs.push(out);
    }
    for (const file of ['contact-sheet.png', 'flagged-frames.png', 'flagged-frames.json']) {
      const exact = readFileSync(join(outs[0], file));
      const prefixed = readFileSync(join(outs[1], file));
      assert.equal(exact.equals(prefixed), true, `${file} differs between scene.png and the Week 1 prefixed name`);
    }
  } finally {
    for (const { dir } of dirs) rmSync(dir, { recursive: true, force: true });
  }
});
