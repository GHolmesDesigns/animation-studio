import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPreparedScene } from '../src/scene/import-prepared-scene.js';
import { remasterScene } from '../src/project/io.js';
import { ProjectSession } from '../src/project/session.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'scripts', 'fit-draw-duration.mjs');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @param {string[]} args */
function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

test('the fit script prints each object duration before and after', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-script-'));
  try {
    const imported = importPreparedScene(FIXTURE);
    assert.equal(imported.ok, true);
    const session = new ProjectSession();
    assert.equal(session.create('prj_fit', 'Fit', [{
      scene: remasterScene(imported.scene, 'scn_intro', 'Intro'),
    }]).ok, true);
    assert.equal(session.save(dir).ok, true);
    const before = readFileSync(join(dir, 'project.json'), 'utf8');

    const fitted = run([dir, '--scene', 'scn_intro', '--window-frames', '90', '--fit', 'compressed']);
    assert.equal(fitted.status, 0, fitted.stderr);
    assert.match(fitted.stdout, /before/);
    assert.match(fitted.stdout, /after/);
    assert.match(fitted.stdout, /lyr_desk/);
    assert.match(fitted.stdout, /lyr_laptop/);
    assert.match(fitted.stdout, /lyr_cards/);
    assert.match(fitted.stdout, /ink /);
    assert.match(fitted.stdout, /fill /);
    assert.match(fitted.stdout, /px\/s/);
    assert.match(fitted.stdout, /zero-time \d+ paths/);
    assert.match(fitted.stdout, /\bdrew\b/);
    assert.match(fitted.stdout, /scene {2}drawing /);
    assert.match(fitted.stdout, /peak /);
    assert.match(fitted.stdout, /lifts /);
    assert.notEqual(readFileSync(join(dir, 'project.json'), 'utf8'), before);

    const refused = run([dir, '--scene', 'scn_intro', '--window-frames', '0', '--fit', 'compressed']);
    assert.equal(refused.status, 1);
    assert.match(`${refused.stdout}\n${refused.stderr}`, /before/);
    assert.match(`${refused.stdout}\n${refused.stderr}`, /5 ticks/);
    assert.match(refused.stdout, /unchanged/);
  } finally {
    cleanup(dir);
  }
});

test('the paced fit script reports drawing, hold, peak speed and lifts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-paced-script-'));
  try {
    const imported = importPreparedScene(FIXTURE);
    assert.equal(imported.ok, true);
    const session = new ProjectSession();
    assert.equal(session.create('prj_fit', 'Fit', [{
      scene: remasterScene(imported.scene, 'scn_intro', 'Intro'),
    }]).ok, true);
    assert.equal(session.save(dir).ok, true);

    const fitted = run([dir, '--scene', 'scn_intro', '--window-frames', '180']);
    assert.equal(fitted.status, 0, fitted.stderr);
    assert.match(fitted.stdout, /scene {2}drawing /);
    assert.match(fitted.stdout, /hold /);
    assert.match(fitted.stdout, /peak /);
    assert.match(fitted.stdout, /lifts /);
    assert.match(fitted.stdout, /\bdrew\b/);
    assert.match(fitted.stdout, /ink /);
    assert.match(fitted.stdout, /fill /);
  } finally {
    cleanup(dir);
  }
});
