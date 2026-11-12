import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { importPreparedScene } from '../src/scene/index.js';
import { ProjectSession } from '../src/project/session.js';
import { TICKS_PER_FRAME } from '../src/scene/timeline.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const SCRIPT = join(ROOT, 'scripts', 'set-object-reveal.mjs');

test('the reveal script prints mode and timing and refuses an invalid mode without saving', () => {
  const dir = mkdtempSync(join(tmpdir(), 'set-reveal-'));
  try {
    const imported = importPreparedScene(FIXTURE);
    assert.ok(imported.ok);
    const session = new ProjectSession();
    const created = session.create('proj_reveal_cli', 'Reveal CLI', [{ scene: imported.scene }]);
    assert.ok(created.ok);
    const saved = session.save(dir);
    assert.ok(saved.ok);
    const layerId = created.project.scenes[0].objectCues[0].layerId;

    const bad = spawnSync(process.execPath, [
      SCRIPT, dir,
      '--scene', created.project.scenes[0].scene.id,
      '--object', layerId,
      '--mode', 'slide',
    ], { encoding: 'utf8' });
    assert.notEqual(bad.status, 0);

    const ok = spawnSync(process.execPath, [
      SCRIPT, dir,
      '--scene', created.project.scenes[0].scene.id,
      '--object', layerId,
      '--mode', 'wipe',
      '--direction', 'left-to-right',
      '--duration-frames', '15',
    ], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /mode wipe left-to-right/);
    assert.match(ok.stdout, /reveal 15 frames/);

    const reopened = session.open(dir);
    assert.ok(reopened.ok);
    const cue = reopened.project.scenes[0].objectCues.find((c) => c.layerId === layerId);
    assert.equal(cue?.reveal.mode, 'wipe');
    assert.equal(cue?.reveal.direction, 'left-to-right');
    assert.equal(cue?.reveal.durationTicks, 15 * TICKS_PER_FRAME);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
