import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ProjectSession, remasterScene } from '../src/project/index.js';
import { denseScene } from '../src/project/testing/dense-scenes.js';
import { commitStudioHistory, snapshotStudioTree, undoStudioEdit } from '../src/studio/history.js';
import { walkthroughSaved } from './walkthrough-saved.mjs';

const cli = fileURLToPath(new URL('./walkthrough-saved.mjs', import.meta.url));

function hashes(root) {
  const files = {};
  function visit(dir, prefix) {
    for (const name of readdirSync(dir).sort()) {
      const file = join(dir, name);
      const path = prefix + name;
      if (statSync(file).isDirectory()) visit(file, path + '/');
      else files[path] = createHash('sha256').update(readFileSync(file)).digest('hex');
    }
  }
  visit(root, '');
  return files;
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'walkthrough-saved-'));
  const scene = denseScene(root, [{ id: 'lyr_line', name: 'Line', lengths: [90] }]);
  const session = new ProjectSession();
  assert.equal(session.create('test', 'Timing test', [
    { scene: remasterScene(scene, 'scn_one', 'One'), cueTicks: 0 },
    { scene: remasterScene(scene, 'scn_two', 'Two'), cueTicks: 3600 },
  ]).ok, true);
  const directory = join(root, 'project');
  assert.equal(session.save(directory).ok, true);
  const path = join(directory, 'project.json');
  function save(label, atTicks, change) {
    const before = snapshotStudioTree(directory);
    const doc = JSON.parse(readFileSync(path, 'utf8'));
    change(doc);
    writeFileSync(path, JSON.stringify(doc, null, 2) + '\n');
    assert.equal(commitStudioHistory(directory, before, { label, nowTicks: atTicks }).ok, true);
  }
  return { root, directory, save };
}

test('reports saved opening words, matching and Undo with actual timing differences', () => {
  const { root, directory, save } = fixture();
  try {
    const base = 1_700_000_000 * 600;
    save('Set opening word', base, doc => { doc.scenes[1].phrase = 'Violet marks the'; });
    save('Time scenes to narration', base + 600, doc => {
      doc.scenes[1].cueTicks = 3000;
      doc.scenes[1].objectCues[0].cueTicks = 300;
      doc.scenes[1].holdTicks = 600;
    });
    assert.equal(undoStudioEdit(directory, base + 1200).ok, true);
    const before = hashes(directory);
    const report = walkthroughSaved(directory);
    assert.deepEqual(report.saves.map(s => s.label), ['Set opening word', 'Time scenes to narration']);
    assert.match(report.saves[0].changes.join('\n'), /opening words: .*Violet marks the/);
    assert.deepEqual(report.saves[1].changes, [
      'scn_two start: 0:06.00 → 0:05.00',
      'scn_two end pause: 0 s → 1 s',
      'scn_two / lyr_line start: 0:00.00 → 0:00.50',
    ]);
    assert.equal(report.undos[0].originalSaveTime, report.saves[1].time);
    assert.deepEqual(report.undos[0].changes, [
      'scn_two start: 0:05.00 → 0:06.00',
      'scn_two end pause: 1 s → 0 s',
      'scn_two / lyr_line start: 0:00.50 → 0:00.00',
    ]);
    const result = spawnSync(process.execPath, [cli, directory, '--since', '2030-01-01T00:00:00Z'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Nothing was saved/);
    assert.match(result.stdout, /Undo time is unavailable/);
    assert.match(result.stdout, /original save/);
    assert.deepEqual(hashes(directory), before, 'The report must not modify any project or history file');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('rejects invalid timestamps and corrupt history without writing', () => {
  const { root, directory } = fixture();
  try {
    const bad = spawnSync(process.execPath, [cli, directory, '--since', 'yesterday'], { encoding: 'utf8' });
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /ISO timestamp/);
    const logDir = join(directory, 'history');
    mkdirSync(logDir);
    writeFileSync(join(logDir, 'log.json'), '{"schemaVersion":1,"undo":[{}],"redo":[]}');
    const before = hashes(directory);
    assert.throws(() => walkthroughSaved(directory), /Invalid history entry/);
    assert.deepEqual(hashes(directory), before);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a whole-second boundary includes saves in that second and fractional boundaries are rejected', () => {
  const { root, directory, save } = fixture();
  try {
    const base = 1_700_000_000 * 600;
    save('Set opening word', base, doc => { doc.scenes[1].phrase = 'Violet marks the'; });
    const before = hashes(directory);
    const whole = spawnSync(process.execPath, [cli, directory, '--since', '2023-11-14T22:13:20Z'], { encoding: 'utf8' });
    assert.equal(whole.status, 0, whole.stderr);
    assert.match(whole.stdout, /Saved .*Set opening word/);
    const fractional = spawnSync(process.execPath, [cli, directory, '--since', '2023-11-14T22:13:20.700Z'], { encoding: 'utf8' });
    assert.notEqual(fractional.status, 0);
    assert.match(fractional.stderr, /whole.second/);
    assert.deepEqual(hashes(directory), before);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
