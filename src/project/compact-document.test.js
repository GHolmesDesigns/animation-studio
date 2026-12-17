import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPreparedScene } from '../scene/index.js';
import {
  PROJECT_FILE, PROJECT_LIMITS, PROJECT_SCHEMA_VERSION, RENDERS_DIR,
  SNAPSHOT_FILE, SNAPSHOT_LIMITS, SNAPSHOT_SCHEMA_VERSION,
  createProject, freezeRenderSnapshot, loadProject, loadRenderSnapshot,
  saveProject,
} from './index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const ARCHIVED_V1 = join(ROOT, 'fixtures', 'archived-projects', 'v1');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

const BULK_POINTS = 80;
/** One scene: pretty-printed project.json exceeds 4 MiB; compact JSON and the handoff do not. */
const FITTING_PATHS = 800;
/** Five scenes: compact project.json itself exceeds 4 MiB; each handoff stays under 1 MiB. */
const OVERSIZED_SCENES = 5;
const OVERSIZED_PATHS = 1500;

/** @param {number} count */
function bulkPoints(count) {
  /** @type {Array<[number, number]>} */
  const points = [];
  for (let i = 0; i < count; i += 1) points.push([1, 1]);
  return points;
}

/**
 * Copy a fixture scene and append many short paths so the approved plan, not the
 * handoff encoding, is what pushes the project document toward the 4 MiB ceiling.
 * @param {import('../scene/import-prepared-scene.js').Scene} scene
 * @param {string} id
 * @param {string} name
 * @param {number} pathCount
 * @param {ReadonlyArray<readonly [number, number]>} points
 */
function withBulkPaths(scene, id, name, pathCount, points) {
  const layerId = scene.layers[0].id;
  const color = scene.colorRoles['ink.primary'];
  /** @type {import('../scene/import-prepared-scene.js').ScenePath[]} */
  const extra = [];
  for (let i = 0; i < pathCount; i += 1) {
    extra.push({
      id: `b${i}`,
      layerId,
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      color,
      points,
      drawIndex: scene.paths.length + i,
    });
  }
  return {
    ...scene,
    id,
    name,
    paths: [...scene.paths, ...extra],
    drawOrder: [...scene.drawOrder, ...extra.map((p) => p.id)],
  };
}

/** @param {import('../scene/import-prepared-scene.js').Scene} scene */
function approve(scene) {
  return /** @type {const} */ ({
    status: 'approved',
    sceneId: scene.id,
    sourceSha256: createHash('sha256').update('fixture-source').digest('hex'),
    paths: scene.paths.map((p) => ({
      ...p,
      points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
    })),
    drawOrder: [...scene.drawOrder],
    reviewedRegions: [{ id: 'reg_overlap', note: 'Checked the card junction.' }],
    revision: 1,
  });
}

/** @returns {import('../scene/import-prepared-scene.js').Scene} */
function fixtureScene() {
  const base = importPreparedScene(FIXTURE);
  assert.equal(base.ok, true, JSON.stringify(base.ok ? null : base.errors));
  if (!base.ok) throw new Error('fixture scene failed to import');
  return base.scene;
}

test('a filled project over 4 MiB when pretty-printed saves, reopens, and freezes as compact JSON', () => {
  const scene = withBulkPaths(fixtureScene(), 'scn_filled', 'Filled', FITTING_PATHS, bulkPoints(BULK_POINTS));
  const cueTicks = 2400;
  const created = createProject('prj_filled', 'Filled week 1', [
    { scene, approval: approve(scene), cueTicks },
  ]);
  assert.equal(created.ok, true, JSON.stringify(created.ok ? null : created.errors));
  if (!created.ok) return;

  const dir = mkdtempSync(join(tmpdir(), 'proj-compact-'));
  try {
    const saved = saveProject(dir, created.project);
    assert.equal(saved.ok, true, JSON.stringify(saved.ok ? null : saved.errors));
    if (!saved.ok) return;

    const projectBytes = readFileSync(join(dir, PROJECT_FILE));
    const prettyBytes = Buffer.byteLength(`${JSON.stringify(JSON.parse(projectBytes.toString('utf8')), null, 2)}\n`);
    assert.ok(prettyBytes > PROJECT_LIMITS.documentBytes, `pretty project.json was ${prettyBytes} bytes`);
    assert.ok(projectBytes.byteLength <= PROJECT_LIMITS.documentBytes);
    assert.equal(projectBytes.includes(Buffer.from('\n  ')), false, 'project.json should be compact JSON');
    assert.equal(JSON.parse(projectBytes.toString('utf8')).schemaVersion, PROJECT_SCHEMA_VERSION);

    const reopened = loadProject(dir);
    assert.equal(reopened.ok, true, JSON.stringify(reopened.ok ? null : reopened.errors));
    if (!reopened.ok) return;
    assert.deepEqual(reopened.project.scenes.map((s) => s.scene.id), ['scn_filled']);
    assert.deepEqual(reopened.project.scenes.map((s) => s.cueTicks), [cueTicks]);
    assert.deepEqual(
      reopened.project.scenes.map((s) => s.scene.paths.length),
      [scene.paths.length],
    );
    assert.equal(reopened.project.schemaVersion, PROJECT_SCHEMA_VERSION);

    // A file already saved pretty-printed, over the ceiling, still opens and
    // the next save rewrites it compact.
    writeFileSync(join(dir, PROJECT_FILE), `${JSON.stringify(JSON.parse(projectBytes.toString('utf8')), null, 2)}\n`);
    const prettyOnDisk = readFileSync(join(dir, PROJECT_FILE));
    assert.ok(prettyOnDisk.byteLength > PROJECT_LIMITS.documentBytes);
    const openedPretty = loadProject(dir);
    assert.equal(openedPretty.ok, true, JSON.stringify(openedPretty.ok ? null : openedPretty.errors));
    if (!openedPretty.ok) return;
    assert.deepEqual(openedPretty.project.scenes.map((s) => s.scene.id), ['scn_filled']);
    assert.deepEqual(openedPretty.project.scenes.map((s) => s.cueTicks), [cueTicks]);
    assert.deepEqual(openedPretty.project.scenes.map((s) => s.scene.paths.length), [scene.paths.length]);
    const rewritten = saveProject(dir, openedPretty.project);
    assert.equal(rewritten.ok, true, JSON.stringify(rewritten.ok ? null : rewritten.errors));
    const rewrittenBytes = readFileSync(join(dir, PROJECT_FILE));
    assert.ok(rewrittenBytes.byteLength <= PROJECT_LIMITS.documentBytes);
    assert.equal(rewrittenBytes.includes(Buffer.from('\n  ')), false);

    const frozen = freezeRenderSnapshot(reopened.project, 'cut_filled');
    assert.equal(frozen.ok, true, JSON.stringify(frozen.ok ? null : frozen.errors));
    if (!frozen.ok) return;
    const snapshotPath = join(dir, RENDERS_DIR, 'cut_filled', SNAPSHOT_FILE);
    const snapshotBytes = readFileSync(snapshotPath);
    assert.ok(snapshotBytes.byteLength <= SNAPSHOT_LIMITS.documentBytes, `snapshot.json was ${snapshotBytes.byteLength} bytes`);
    assert.equal(snapshotBytes.includes(Buffer.from('\n  ')), false, 'snapshot.json should be compact JSON');
    assert.equal(frozen.snapshot.document.schemaVersion, SNAPSHOT_SCHEMA_VERSION);

    const loaded = loadRenderSnapshot(join(dir, RENDERS_DIR, 'cut_filled'));
    assert.equal(loaded.ok, true, JSON.stringify(loaded.ok ? null : loaded.errors));
    if (!loaded.ok) return;
    assert.equal(loaded.snapshot.document.schemaVersion, SNAPSHOT_SCHEMA_VERSION);
    assert.deepEqual(loaded.snapshot.scenes.map((s) => s.scene.id), ['scn_filled']);
    assert.deepEqual(loaded.snapshot.scenes.map((s) => s.cueTicks), [cueTicks]);
    assert.deepEqual(loaded.snapshot.scenes.map((s) => s.scene.paths.length), [scene.paths.length]);
  } finally {
    cleanup(dir);
  }
});

test('a document that exceeds 4 MiB even when compact is refused and the ceilings stay 4 MiB', () => {
  assert.equal(PROJECT_LIMITS.documentBytes, 4 * 1024 * 1024);
  assert.equal(SNAPSHOT_LIMITS.documentBytes, 4 * 1024 * 1024);
  assert.equal(PROJECT_SCHEMA_VERSION, 11);
  assert.equal(SNAPSHOT_SCHEMA_VERSION, 5);

  const base = fixtureScene();
  const points = bulkPoints(BULK_POINTS);
  const entries = [];
  for (let i = 0; i < OVERSIZED_SCENES; i += 1) {
    const scene = withBulkPaths(base, `scn_over_${i}`, `Over ${i}`, OVERSIZED_PATHS, points);
    entries.push({ scene, approval: approve(scene), cueTicks: (i + 1) * 600 });
  }
  const created = createProject('prj_over', 'Still too large', entries);
  assert.equal(created.ok, true, JSON.stringify(created.ok ? null : created.errors));
  if (!created.ok) return;

  const dir = mkdtempSync(join(tmpdir(), 'proj-over-'));
  try {
    const saved = saveProject(dir, created.project);
    assert.equal(saved.ok, false, 'compact project.json over 4 MiB must be refused');
    if (saved.ok) return;
    assert.ok(
      saved.errors.some((e) => e.code === 'limit.exceeded' && e.path === `/${PROJECT_FILE}`),
      JSON.stringify(saved.errors),
    );
    const written = readFileSync(join(dir, PROJECT_FILE));
    assert.ok(written.byteLength > PROJECT_LIMITS.documentBytes);
    assert.equal(written.includes(Buffer.from('\n  ')), false, 'the refused document is already compact');
  } finally {
    cleanup(dir);
  }
});

test('a previously saved pretty-printed project still opens', () => {
  const archivedText = readFileSync(join(ARCHIVED_V1, PROJECT_FILE), 'utf8');
  assert.ok(archivedText.includes('\n  '), 'archived v1 project.json is pretty-printed');
  const archived = loadProject(ARCHIVED_V1);
  assert.equal(archived.ok, true, JSON.stringify(archived.ok ? null : archived.errors));
  if (!archived.ok) return;
  assert.equal(archived.project.schemaVersion, PROJECT_SCHEMA_VERSION);
  assert.deepEqual(archived.project.scenes.map((s) => s.scene.id), ['scn_intro', 'scn_middle', 'scn_end']);

  const scene = fixtureScene();
  const created = createProject('prj_pretty', 'Pretty legacy', [
    { scene: { ...scene, id: 'scn_pretty', name: 'Pretty' }, cueTicks: 600 },
  ]);
  assert.equal(created.ok, true, JSON.stringify(created.ok ? null : created.errors));
  if (!created.ok) return;
  const dir = mkdtempSync(join(tmpdir(), 'proj-pretty-'));
  try {
    const saved = saveProject(dir, created.project);
    assert.equal(saved.ok, true, JSON.stringify(saved.ok ? null : saved.errors));
    if (!saved.ok) return;
    const compact = JSON.parse(readFileSync(join(dir, PROJECT_FILE), 'utf8'));
    writeFileSync(join(dir, PROJECT_FILE), `${JSON.stringify(compact, null, 2)}\n`);
    const reopened = loadProject(dir);
    assert.equal(reopened.ok, true, JSON.stringify(reopened.ok ? null : reopened.errors));
    if (!reopened.ok) return;
    assert.equal(reopened.project.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.deepEqual(reopened.project.scenes.map((s) => s.scene.id), ['scn_pretty']);
    assert.deepEqual(reopened.project.scenes.map((s) => s.cueTicks), [600]);
    assert.deepEqual(reopened.project.scenes.map((s) => s.scene.paths.length), [scene.paths.length]);
  } finally {
    cleanup(dir);
  }
});

test('a paced hold still opens when the last stroke ends between frames', () => {
  const scene = fixtureScene();
  const created = createProject('prj_hold', 'Mid-frame hold', [
    { scene: { ...scene, id: 'scn_hold', name: 'Hold' } },
  ]);
  assert.equal(created.ok, true, JSON.stringify(created.ok ? null : created.errors));
  if (!created.ok) return;
  const dir = mkdtempSync(join(tmpdir(), 'proj-hold-'));
  try {
    const saved = saveProject(dir, created.project);
    assert.equal(saved.ok, true, JSON.stringify(saved.ok ? null : saved.errors));
    if (!saved.ok) return;
    const document = JSON.parse(readFileSync(join(dir, PROJECT_FILE), 'utf8'));
    const timing = document.scenes[0].timing;
    assert.equal(timing.durationTicks % 20, 0);
    const last = timing.strokes.reduce((best, stroke, index) => (
      stroke.endTicks > timing.strokes[best].endTicks ? index : best
    ), 0);
    timing.strokes[last].endTicks = timing.durationTicks - 3;
    assert.ok(timing.strokes[last].endTicks >= timing.strokes[last].startTicks);
    writeFileSync(join(dir, PROJECT_FILE), `${JSON.stringify(document)}\n`);

    const opened = loadProject(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.ok ? null : opened.errors));
    if (!opened.ok) return;
    assert.equal(opened.project.scenes[0].timeline.durationTicks, timing.durationTicks);
    assert.equal(opened.project.scenes[0].timeline.durationFrames, timing.durationTicks / 20);

    document.scenes[0].timing.durationTicks += 3;
    writeFileSync(join(dir, PROJECT_FILE), `${JSON.stringify(document)}\n`);
    const refused = loadProject(dir);
    assert.equal(refused.ok, false);
    if (refused.ok) return;
    assert.ok(refused.errors.some((e) => e.code === 'timing.invalid' && e.path.includes('durationTicks')));
  } finally {
    cleanup(dir);
  }
});
