import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPreparedScene } from './import-prepared-scene.js';
import { writeBlankSceneHandoff } from './blank-scene.js';
import { SUPPORTED_SCHEMA_VERSION } from './handoff-schema.js';
import { hasAffineTransform, normalizeLayerTransform } from './layer-transform.js';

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
      assert.equal(layer.offsetX, 0);
      assert.equal(layer.offsetY, 0);
    }
  } finally {
    cleanup(dir);
  }
});

test('schema 3 handoffs migrate forward with compose layer offsets', () => {
  const dir = mkdtempSync(join(tmpdir(), 'handoff-migrate-v4-'));
  try {
    cpSync(ARCHIVED_HANDOFF, dir, { recursive: true });
    const manifest = JSON.parse(readFileSync(join(dir, 'handoff.json'), 'utf8'));
    manifest.schemaVersion = 3;
    writeFileSync(join(dir, 'handoff.json'), JSON.stringify(manifest));
    const opened = importPreparedScene(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    assert.equal(opened.scene.schemaVersion, SUPPORTED_SCHEMA_VERSION);
    for (const layer of opened.scene.layers) {
      assert.equal(layer.offsetX, 0);
      assert.equal(layer.offsetY, 0);
      assert.equal(layer.transform, undefined);
    }
  } finally {
    cleanup(dir);
  }
});

test('schema 4 handoffs migrate forward to schema 6 without inventing transforms', () => {
  const dir = mkdtempSync(join(tmpdir(), 'handoff-migrate-v5-'));
  try {
    cpSync(ARCHIVED_HANDOFF, dir, { recursive: true });
    const manifest = JSON.parse(readFileSync(join(dir, 'handoff.json'), 'utf8'));
    manifest.schemaVersion = 4;
    manifest.layers = manifest.layers.map((layer) => ({ ...layer, offsetX: 0, offsetY: 0 }));
    writeFileSync(join(dir, 'handoff.json'), JSON.stringify(manifest));
    const opened = importPreparedScene(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    assert.equal(opened.scene.schemaVersion, SUPPORTED_SCHEMA_VERSION);
    for (const layer of opened.scene.layers) {
      assert.equal(layer.transform, undefined);
      assert.equal(layer.offsetX, 0);
      assert.equal(layer.offsetY, 0);
    }
  } finally {
    cleanup(dir);
  }
});

test('schema 5 handoffs migrate forward to schema 6 without inventing scale or rotation', () => {
  const dir = mkdtempSync(join(tmpdir(), 'handoff-migrate-v6-'));
  try {
    cpSync(ARCHIVED_HANDOFF, dir, { recursive: true });
    const manifest = JSON.parse(readFileSync(join(dir, 'handoff.json'), 'utf8'));
    manifest.schemaVersion = 5;
    manifest.layers = manifest.layers.map((layer) => ({
      ...layer,
      offsetX: 0,
      offsetY: 0,
      transform: { opacity: 80, flipX: true, flipY: false },
    }));
    writeFileSync(join(dir, 'handoff.json'), JSON.stringify(manifest));
    const opened = importPreparedScene(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    assert.equal(opened.scene.schemaVersion, 6);
    assert.equal(opened.scene.schemaVersion, SUPPORTED_SCHEMA_VERSION);
    for (const layer of opened.scene.layers) {
      assert.equal(layer.transform?.opacity, 80);
      assert.equal(layer.transform?.flipX, true);
      assert.equal(layer.transform?.flipY, false);
      assert.equal(hasAffineTransform(normalizeLayerTransform(layer.transform)), false);
    }
  } finally {
    cleanup(dir);
  }
});

test('schema 2 handoffs migrate forward to allow empty compose scenes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'handoff-migrate-blank-'));
  try {
    writeBlankSceneHandoff(dir, 'scn_blank', 'Blank');
    const opened = importPreparedScene(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    assert.equal(opened.scene.schemaVersion, SUPPORTED_SCHEMA_VERSION);
    assert.equal(opened.scene.layers.length, 0);
    assert.equal(opened.scene.paths.length, 0);
  } finally {
    cleanup(dir);
  }
});