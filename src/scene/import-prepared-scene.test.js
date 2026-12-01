import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPreparedScene, summarizeScene, SceneSession, EMPTY_MESSAGE, LIMITS } from './index.js';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'prepared-scene');

/** Copy the committed fixture to a temp folder, let `edit` damage it, and return the folder. */
function variant(edit) {
  const dir = mkdtempSync(join(tmpdir(), 'scene-'));
  cpSync(FIXTURE, dir, { recursive: true });
  const manifestPath = join(dir, 'handoff.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  edit?.({ dir, manifest });
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return dir;
}
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** SHA-256 and size of every file under a folder, keyed by relative path. */
function snapshot(dir, prefix = '') {
  const out = {};
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    const rel = prefix + name;
    if (statSync(full).isDirectory()) Object.assign(out, snapshot(full, `${rel}/`));
    else out[rel] = createHash('sha256').update(readFileSync(full)).digest('hex');
  }
  return out;
}

const codes = (result) => result.errors.map((e) => e.code);

test('opens the supported fixture with its source, layers, paths and draw order inspectable', () => {
  const result = importPreparedScene(FIXTURE);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const source = JSON.parse(readFileSync(join(FIXTURE, 'handoff.json'), 'utf8'));
  const { scene } = result;

  // Identity and stacking order survive: layers come back bottom-to-top, ids verbatim.
  assert.deepEqual(scene.layers.map((l) => [l.id, l.name, l.stackIndex]), source.layers.map((l, i) => [l.id, l.name, i]));
  // Paths keep their authored ids, layers, passes and color roles.
  assert.deepEqual(scene.paths.map((p) => [p.id, p.layerId, p.pass, p.colorRole]), source.paths.map((p) => [p.id, p.layerId, p.pass, p.colorRole]));
  assert.deepEqual(scene.paths.map((p) => p.points), source.paths.map((p) => p.points));
  // Roles resolve to the handoff's colors; the reference still is loaded.
  assert.equal(scene.paths.find((p) => p.id === 'pth_card_a_fill').color, source.colorRoles['fill.card']);
  assert.deepEqual(scene.reference, { file: 'reference.png', width: 320, height: 180 });
  assert.equal(scene.source.manifestSha256, createHash('sha256').update(readFileSync(join(FIXTURE, 'handoff.json'))).digest('hex'));
});

test('draw order is kept separate from stacking order', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const laptop = scene.paths.find((p) => p.id === 'pth_laptop_screen');
  const card = scene.paths.find((p) => p.id === 'pth_card_a_outline');
  // The laptop is drawn first and sits lower in the stack than the cards.
  assert.ok(laptop.drawIndex < card.drawIndex);
  assert.ok(scene.layers.find((l) => l.id === laptop.layerId).stackIndex < scene.layers.find((l) => l.id === card.layerId).stackIndex);

  // Reordering the draw order in the handoff must not change stacking.
  const dir = variant(({ manifest }) => { manifest.drawOrder.reverse(); });
  try {
    const reordered = importPreparedScene(dir).scene;
    assert.deepEqual(reordered.layers.map((l) => l.id), scene.layers.map((l) => l.id));
    assert.equal(reordered.paths.find((p) => p.id === 'pth_card_a_outline').drawIndex < reordered.paths.find((p) => p.id === 'pth_laptop_screen').drawIndex, true);
  } finally { cleanup(dir); }
});

test('the imported summary matches the source handoff layer and path lists', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const source = JSON.parse(readFileSync(join(FIXTURE, 'handoff.json'), 'utf8'));
  const summary = summarizeScene(scene);
  assert.deepEqual(summary.layers.map((l) => l.id), source.layers.map((l) => l.id));
  assert.deepEqual(summary.paths.map((p) => p.id), source.drawOrder);
  assert.deepEqual(summary.paths.map((p) => p.drawIndex), source.drawOrder.map((_, i) => i));
});

test('importing leaves every source file unchanged', () => {
  const dir = variant();
  try {
    const before = snapshot(dir);
    const mtimes = Object.keys(before).map((f) => statSync(join(dir, f)).mtimeMs);
    assert.equal(importPreparedScene(dir).ok, true);
    assert.equal(importPreparedScene(join(dir, 'layers')).ok, false); // a failed import writes nothing either
    assert.deepEqual(snapshot(dir), before);
    assert.deepEqual(Object.keys(before).map((f) => statSync(join(dir, f)).mtimeMs), mtimes);
    assert.deepEqual(Object.keys(snapshot(dir)), Object.keys(before)); // no new files
  } finally { cleanup(dir); }
});

test('a missing layer image is reported by layer, and no scene opens', () => {
  const dir = variant(({ dir: d }) => rmSync(join(d, 'layers', 'laptop.png')));
  try {
    const result = importPreparedScene(dir);
    assert.equal(result.ok, false);
    assert.deepEqual(codes(result), ['layer.file-missing']);
    assert.equal(result.errors[0].path, '/layers/1/file');
    assert.match(result.errors[0].message, /lyr_laptop/);
    assert.match(result.errors[0].message, /layers\/laptop\.png/);
  } finally { cleanup(dir); }
});

test('a missing reference still is reported', () => {
  const dir = variant(({ dir: d }) => rmSync(join(d, 'reference.png')));
  try {
    const result = importPreparedScene(dir);
    assert.equal(result.ok, false);
    assert.deepEqual(codes(result), ['layer.file-missing']);
    assert.equal(result.errors[0].path, '/reference/file');
  } finally { cleanup(dir); }
});

test('invalid paths are identified with what to correct', () => {
  const dir = variant(({ manifest }) => {
    manifest.paths[0].points = [[0, 140]]; // too few points
    manifest.paths[1].points[1] = [9999, 60]; // outside the canvas
    manifest.paths[2].points[0] = ['x', 130]; // not a number
    manifest.paths[3].layerId = 'lyr_ghost'; // unknown layer
    manifest.paths[4].colorRole = 'ink.missing'; // undefined role
  });
  try {
    const result = importPreparedScene(dir);
    assert.equal(result.ok, false);
    assert.deepEqual(codes(result).sort(), ['path.invalid-geometry', 'path.invalid-geometry', 'path.out-of-bounds', 'path.unknown-color-role', 'path.unknown-layer']);
    const byPath = Object.fromEntries(result.errors.map((e) => [e.path, e.message]));
    assert.match(byPath['/paths/0/points'], /pth_desk_edge.*at least two points/);
    assert.match(byPath['/paths/1/points/1'], /pth_laptop_screen.*outside/);
    assert.match(byPath['/paths/2/points/0'], /pth_laptop_base.*finite/);
    assert.match(byPath['/paths/3/layerId'], /lyr_ghost/);
  } finally { cleanup(dir); }
});

test('draw order must name every path exactly once', () => {
  const dir = variant(({ manifest }) => {
    manifest.drawOrder = ['pth_desk_edge', 'pth_desk_edge', 'pth_nope'];
  });
  try {
    const result = importPreparedScene(dir);
    assert.ok(codes(result).includes('order.duplicate'));
    assert.ok(codes(result).includes('order.unknown-id'));
    assert.ok(codes(result).includes('order.incomplete'));
  } finally { cleanup(dir); }
});

test('unsupported components and versions are rejected explicitly', () => {
  let dir = variant(({ manifest }) => {
    manifest.layers[0].kind = 'smartObject';
    manifest.paths[0].type = 'bezier';
  });
  try {
    const result = importPreparedScene(dir);
    assert.deepEqual(codes(result), ['component.unsupported', 'component.unsupported']);
  } finally { cleanup(dir); }
  dir = variant(({ manifest }) => { manifest.schemaVersion = 5; });
  try {
    assert.deepEqual(codes(importPreparedScene(dir)), ['schema.unsupported-version']);
  } finally { cleanup(dir); }
});

test('malformed external input fails cleanly: bad JSON, no manifest, not a PNG, wrong size, truncated PNG', () => {
  let dir = variant();
  try {
    writeFileSync(join(dir, 'handoff.json'), '{ not json');
    assert.deepEqual(codes(importPreparedScene(dir)), ['manifest.invalid-json']);
    rmSync(join(dir, 'handoff.json'));
    assert.deepEqual(codes(importPreparedScene(dir)), ['manifest.unreadable']);
  } finally { cleanup(dir); }

  dir = variant(({ dir: d }) => writeFileSync(join(d, 'layers', 'desk.png'), 'plain text, not an image'));
  try {
    assert.deepEqual(codes(importPreparedScene(dir)), ['layer.file-invalid']);
  } finally { cleanup(dir); }

  dir = variant(({ manifest }) => { manifest.canvas = { width: 640, height: 360 }; });
  try {
    const result = importPreparedScene(dir);
    assert.equal(result.ok, false);
    assert.ok(codes(result).includes('layer.size-mismatch'));
  } finally { cleanup(dir); }

  dir = variant(({ dir: d }) => {
    const p = join(d, 'layers', 'cards.png');
    writeFileSync(p, readFileSync(p).subarray(0, 120));
  });
  try {
    assert.deepEqual(codes(importPreparedScene(dir)), ['layer.file-invalid']);
  } finally { cleanup(dir); }
});

test('file references cannot escape the handoff folder', () => {
  for (const bad of ['../outside.png', '/etc/passwd', 'C:/Windows/win.ini', 'layers\\desk.png']) {
    const dir = variant(({ manifest }) => { manifest.layers[0].file = bad; });
    try {
      const result = importPreparedScene(dir);
      assert.deepEqual(codes(result), ['layer.file-invalid'], bad);
    } finally { cleanup(dir); }
  }
  // A symlink that points out of the folder is refused too (skipped where symlinks are unavailable).
  const dir = variant();
  const secret = mkdtempSync(join(tmpdir(), 'secret-'));
  try {
    writeFileSync(join(secret, 'secret.png'), readFileSync(join(FIXTURE, 'layers', 'desk.png')));
    rmSync(join(dir, 'layers', 'desk.png'));
    try { symlinkSync(join(secret, 'secret.png'), join(dir, 'layers', 'desk.png')); } catch { return; }
    assert.deepEqual(codes(importPreparedScene(dir)), ['layer.file-unreadable']);
  } finally { cleanup(dir); cleanup(secret); }
});

test('an oversized manifest is refused before parsing', () => {
  const dir = variant();
  try {
    writeFileSync(join(dir, 'handoff.json'), ' '.repeat(LIMITS.manifestBytes + 1));
    assert.deepEqual(codes(importPreparedScene(dir)), ['manifest.unreadable']);
  } finally { cleanup(dir); }
});

test('an imported scene is immutable so the editor cannot corrupt the source model by accident', () => {
  const { scene } = importPreparedScene(FIXTURE);
  assert.throws(() => { scene.layers[0].id = 'x'; }, TypeError);
  assert.throws(() => { scene.paths[0].points[0][0] = 1; }, TypeError);
});

test('SceneSession shows an empty state, then the scene, and a failed open leaves the scene intact', () => {
  const session = new SceneSession();
  assert.deepEqual(session.view(), { state: 'empty', message: EMPTY_MESSAGE, notice: null });

  // A failed first open stays empty and says why.
  const bad = variant(({ dir }) => rmSync(join(dir, 'layers', 'cards.png')));
  try {
    assert.equal(session.open(bad).ok, false);
    const view = session.view();
    assert.equal(view.state, 'empty');
    assert.equal(view.notice.errors[0].code, 'layer.file-missing');
  } finally { cleanup(bad); }

  assert.equal(session.open(FIXTURE).ok, true);
  const opened = session.view();
  assert.equal(opened.state, 'open');
  assert.equal(opened.notice, null);
  const sceneBefore = session.scene;

  // An invalid import after a good one: the open scene is the same object, with an error notice.
  const invalid = variant(({ manifest }) => { manifest.paths[0].points = []; });
  try {
    const result = session.open(invalid);
    assert.equal(result.ok, false);
    assert.equal(session.scene, sceneBefore);
    const after = session.view();
    assert.equal(after.state, 'open');
    assert.deepEqual(after.scene, opened.scene);
    assert.equal(after.notice.kind, 'error');
    assert.equal(after.notice.errors[0].code, 'path.invalid-geometry');
  } finally { cleanup(invalid); }

  // Opening a good handoff afterwards clears the notice.
  assert.equal(session.open(FIXTURE).ok, true);
  assert.equal(session.view().notice, null);
});
