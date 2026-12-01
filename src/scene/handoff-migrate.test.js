import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPreparedScene } from './import-prepared-scene.js';
import { SUPPORTED_SCHEMA_VERSION } from './handoff-schema.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ARCHIVED_HANDOFF = join(ROOT, 'fixtures', 'archived-projects', 'v1', 'scenes', 'scn_intro');

const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

test('schema 1 handoffs migrate forward and open with compose defaults', () => {
  const dir = mkdtempSync(join(tmpdir(), 'handoff-migrate-'));
  try {
    cpSync(ARCHIVED_HANDOFF, dir, { recursive: true });
    const before = JSON.parse(readFileSync(join(dir, 'handoff.json'), 'utf8'));
    assert.equal(before.schemaVersion, 1);
    const opened = importPreparedScene(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    assert.equal(opened.scene.schemaVersion, SUPPORTED_SCHEMA_VERSION);
    for (const layer of opened.scene.layers) {
      assert.notEqual(layer.hidden, true);
      assert.notEqual(layer.locked, true);
    }
  } finally {
    cleanup(dir);
  }
});