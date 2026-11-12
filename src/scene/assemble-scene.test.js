import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProject, ProjectSession, saveProject } from '../project/index.js';
import { assembleScene } from './assemble-scene.js';
import {
  importPreparedScene, loadLayerRasters, renderFrameToBitmap, resolveTimeline,
} from './index.js';
import { APPROVED_PLAN_FILE } from './proposal-session.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'assemble-scene');
const HANDOFF = join(FIXTURE, 'handoff');
const PLAN_LOWER = join(FIXTURE, 'plans', 'lyr_lower');
const PLAN_UPPER = join(FIXTURE, 'plans', 'lyr_upper');

const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @returns {string} */
function tempOut() {
  return join(mkdtempSync(join(tmpdir(), 'assemble-')), 'out');
}

/** Snapshot every file under a folder for byte-identity checks. */
function snapshotTree(root) {
  /** @type {Map<string, Buffer>} */
  const files = new Map();
  const walk = (dir, rel = '') => {
    for (const name of readdirSync(dir, { withFileTypes: true })) {
      const next = join(dir, name.name);
      const key = rel ? `${rel}/${name.name}` : name.name;
      if (name.isDirectory()) walk(next, key);
      else files.set(key, readFileSync(next));
    }
  };
  walk(root);
  return files;
}

/** @param {Map<string, Buffer>} before @param {string} root */
function assertUnchanged(before, root) {
  const after = snapshotTree(root);
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
  for (const [key, bytes] of before) {
    assert.ok(after.get(key)?.equals(bytes), `${key} changed`);
  }
}

test('assembled path points equal plan points plus layer bounds, with handoff layer ids', () => {
  const out = tempOut();
  try {
    const result = assembleScene({
      handoffDir: HANDOFF,
      plans: [
        { layerId: 'lyr_lower', planDir: PLAN_LOWER },
        { layerId: 'lyr_upper', planDir: PLAN_UPPER },
      ],
      outDir: out,
    });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
    const opened = importPreparedScene(out);
    assert.equal(opened.ok, true, JSON.stringify(opened.ok ? null : opened.errors));
    const lower = opened.scene.layers.find((l) => l.id === 'lyr_lower');
    const upper = opened.scene.layers.find((l) => l.id === 'lyr_upper');
    assert.ok(lower && upper);

    const lowerPlan = JSON.parse(readFileSync(join(PLAN_LOWER, APPROVED_PLAN_FILE), 'utf8'));
    const upperPlan = JSON.parse(readFileSync(join(PLAN_UPPER, APPROVED_PLAN_FILE), 'utf8'));

    const lowerPath = opened.scene.paths.find((p) => p.id === 'lyr_lower_pth_001');
    assert.ok(lowerPath);
    assert.equal(lowerPath.layerId, 'lyr_lower');
    assert.deepEqual(
      lowerPath.points.map((pt) => [pt[0], pt[1]]),
      lowerPlan.paths[0].points.map((/** @type {number[]} */ pt) => [pt[0] + lower.bounds.x, pt[1] + lower.bounds.y]),
    );

    for (const planPath of upperPlan.paths) {
      const placed = opened.scene.paths.find((p) => p.id === `lyr_upper_${planPath.id}`);
      assert.ok(placed, planPath.id);
      assert.equal(placed.layerId, 'lyr_upper');
      assert.deepEqual(
        placed.points.map((pt) => [pt[0], pt[1]]),
        planPath.points.map((/** @type {number[]} */ pt) => [pt[0] + upper.bounds.x, pt[1] + upper.bounds.y]),
      );
    }
  } finally {
    cleanup(dirname(out));
  }
});

test('rendering with layer rasters keeps artwork under its own placed paths', () => {
  const out = tempOut();
  try {
    assert.equal(assembleScene({
      handoffDir: HANDOFF,
      plans: [
        { layerId: 'lyr_lower', planDir: PLAN_LOWER },
        { layerId: 'lyr_upper', planDir: PLAN_UPPER },
      ],
      outDir: out,
    }).ok, true);
    const opened = importPreparedScene(out);
    assert.equal(opened.ok, true);
    const rasters = loadLayerRasters(opened.scene);
    const timeline = resolveTimeline(opened.scene);
    const withRasters = renderFrameToBitmap(timeline, timeline.durationFrames, rasters);

    // Sample a pixel on the lower path (canvas 15,30) and upper outline (63,21).
    const at = (x, y) => {
      const i = (y * withRasters.width + x) * 4;
      return [withRasters.data[i], withRasters.data[i + 1], withRasters.data[i + 2], withRasters.data[i + 3]];
    };
    // Layer artwork ink is #1F2933; completed rasters must show it (not empty paper).
    assert.deepEqual(at(15, 30).slice(0, 3), [0x1f, 0x29, 0x33]);
    assert.deepEqual(at(63, 21).slice(0, 3), [0x1f, 0x29, 0x33]);
    // A canvas point that is not on either layer stays paper-white from the background.
    assert.deepEqual(at(2, 2).slice(0, 3), [255, 255, 255]);
  } finally {
    cleanup(dirname(out));
  }
});

test('draw order follows --plan argument order; stacking stays the handoff order', () => {
  const out = tempOut();
  try {
    const result = assembleScene({
      handoffDir: HANDOFF,
      plans: [
        { layerId: 'lyr_lower', planDir: PLAN_LOWER },
        { layerId: 'lyr_upper', planDir: PLAN_UPPER },
      ],
      outDir: out,
    });
    assert.equal(result.ok, true);
    const opened = importPreparedScene(out);
    assert.equal(opened.ok, true);
    assert.deepEqual([...opened.scene.drawOrder], [
      'lyr_lower_pth_001',
      'lyr_upper_pth_001',
      'lyr_upper_pth_002',
    ]);
    assert.deepEqual(opened.scene.layers.map((l) => l.id), ['lyr_lower', 'lyr_upper']);
    assert.equal(opened.scene.layers[0].stackIndex, 0);
    assert.equal(opened.scene.layers[1].stackIndex, 1);

    const reversedOut = join(dirname(out), 'reversed');
    assert.equal(assembleScene({
      handoffDir: HANDOFF,
      plans: [
        { layerId: 'lyr_upper', planDir: PLAN_UPPER },
        { layerId: 'lyr_lower', planDir: PLAN_LOWER },
      ],
      outDir: reversedOut,
    }).ok, true);
    const reversed = importPreparedScene(reversedOut);
    assert.equal(reversed.ok, true);
    assert.deepEqual([...reversed.scene.drawOrder], [
      'lyr_upper_pth_001',
      'lyr_upper_pth_002',
      'lyr_lower_pth_001',
    ]);
    assert.deepEqual(reversed.scene.layers.map((l) => l.id), ['lyr_lower', 'lyr_upper']);
  } finally {
    cleanup(dirname(out));
  }
});

test('an unapproved proposal is refused and nothing is written', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'assemble-unapproved-'));
  try {
    const proposalDir = join(scratch, 'proposal');
    cpSync(PLAN_LOWER, proposalDir, { recursive: true });
    rmSync(join(proposalDir, APPROVED_PLAN_FILE));
    writeFileSync(join(proposalDir, 'proposal.json'), JSON.stringify({
      proposalVersion: 1,
      status: 'review-required',
      approved: false,
      source: { file: 'source.png', sha256: '0'.repeat(64), bytes: 1, width: 1, height: 1 },
      method: { name: 'test', version: 1 },
      stats: {},
      paths: [],
      regions: [],
    }));

    const out = join(scratch, 'out');
    const refused = assembleScene({
      handoffDir: HANDOFF,
      plans: [{ layerId: 'lyr_lower', planDir: proposalDir }],
      outDir: out,
    });
    assert.equal(refused.ok, false);
    assert.ok(refused.errors.some((e) => e.code === 'assemble.unapproved-plan'));
    assert.equal(existsSync(out), false);
  } finally {
    cleanup(scratch);
  }
});

test('a plan whose source hash differs from the layer PNG is refused with the layer named', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'assemble-hash-'));
  try {
    const planDir = join(scratch, 'plan');
    cpSync(PLAN_LOWER, planDir, { recursive: true });
    const plan = JSON.parse(readFileSync(join(planDir, APPROVED_PLAN_FILE), 'utf8'));
    plan.sourceSha256 = 'a'.repeat(64);
    writeFileSync(join(planDir, APPROVED_PLAN_FILE), `${JSON.stringify(plan, null, 2)}\n`);

    const out = join(scratch, 'out');
    const refused = assembleScene({
      handoffDir: HANDOFF,
      plans: [{ layerId: 'lyr_lower', planDir: planDir }],
      outDir: out,
    });
    assert.equal(refused.ok, false);
    const mismatch = refused.errors.find((e) => e.code === 'assemble.source-mismatch');
    assert.ok(mismatch);
    assert.match(mismatch.message, /lyr_lower/);
    assert.equal(existsSync(out), false);
  } finally {
    cleanup(scratch);
  }
});

test('a layer left without a plan is listed and appears on frame 0 with rasters', () => {
  const out = tempOut();
  try {
    const result = assembleScene({
      handoffDir: HANDOFF,
      plans: [{ layerId: 'lyr_lower', planDir: PLAN_LOWER }],
      outDir: out,
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.unplannedLayers, [{ id: 'lyr_upper', name: 'Upper card' }]);

    const opened = importPreparedScene(out);
    assert.equal(opened.ok, true);
    assert.equal(opened.scene.paths.every((p) => p.layerId === 'lyr_lower'), true);
    const rasters = loadLayerRasters(opened.scene);
    const timeline = resolveTimeline(opened.scene);
    const frame0 = renderFrameToBitmap(timeline, 0, rasters);
    const i = (21 * frame0.width + 63) * 4; // opaque pixel inside upper layer bounds
    assert.deepEqual(
      [frame0.data[i], frame0.data[i + 1], frame0.data[i + 2]],
      [0x1f, 0x29, 0x33],
      'static upper layer artwork must be visible on frame 0',
    );
  } finally {
    cleanup(dirname(out));
  }
});

test('assembled scene opens through the importer and survives project save and reopen', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'assemble-project-'));
  try {
    const sceneOut = join(scratch, 'scene');
    assert.equal(assembleScene({
      handoffDir: HANDOFF,
      plans: [
        { layerId: 'lyr_lower', planDir: PLAN_LOWER },
        { layerId: 'lyr_upper', planDir: PLAN_UPPER },
      ],
      outDir: sceneOut,
    }).ok, true);
    const opened = importPreparedScene(sceneOut);
    assert.equal(opened.ok, true);
    const before = {
      paths: opened.scene.paths.map((p) => [p.id, p.layerId, p.points.map((pt) => [pt[0], pt[1]])]),
      drawOrder: [...opened.scene.drawOrder],
      layers: opened.scene.layers.map((l) => [l.id, l.stackIndex, l.bounds]),
    };

    const created = createProject('prj_assemble', 'Assemble round trip', [{ scene: opened.scene }]);
    assert.equal(created.ok, true, JSON.stringify(created.ok ? null : created.errors));
    const projectDir = join(scratch, 'project');
    assert.equal(saveProject(projectDir, created.project).ok, true);

    const session = new ProjectSession();
    assert.equal(session.open(projectDir).ok, true);
    const again = session.project?.scenes[0]?.scene;
    assert.ok(again);
    assert.deepEqual(again.paths.map((p) => [p.id, p.layerId, p.points.map((pt) => [pt[0], pt[1]])]), before.paths);
    assert.deepEqual([...again.drawOrder], before.drawOrder);
    assert.deepEqual(again.layers.map((l) => [l.id, l.stackIndex, l.bounds]), before.layers);
  } finally {
    cleanup(scratch);
  }
});

test('handoff and plan folders stay byte-identical after a successful assemble', () => {
  const beforeHandoff = snapshotTree(HANDOFF);
  const beforeLower = snapshotTree(PLAN_LOWER);
  const beforeUpper = snapshotTree(PLAN_UPPER);
  const out = tempOut();
  try {
    assert.equal(assembleScene({
      handoffDir: HANDOFF,
      plans: [
        { layerId: 'lyr_lower', planDir: PLAN_LOWER },
        { layerId: 'lyr_upper', planDir: PLAN_UPPER },
      ],
      outDir: out,
    }).ok, true);
    assertUnchanged(beforeHandoff, HANDOFF);
    assertUnchanged(beforeLower, PLAN_LOWER);
    assertUnchanged(beforeUpper, PLAN_UPPER);
  } finally {
    cleanup(dirname(out));
  }
});

test('existing non-empty --out is refused without writing', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'assemble-exists-'));
  try {
    const outDir = join(scratch, 'out');
    mkdirSync(outDir);
    writeFileSync(join(outDir, 'keep.txt'), 'keep');
    const before = readFileSync(join(outDir, 'keep.txt'));
    const refused = assembleScene({
      handoffDir: HANDOFF,
      plans: [{ layerId: 'lyr_lower', planDir: PLAN_LOWER }],
      outDir,
    });
    assert.equal(refused.ok, false);
    assert.ok(refused.errors.some((e) => e.code === 'output.exists'));
    assert.ok(readFileSync(join(outDir, 'keep.txt')).equals(before));
    assert.deepEqual(readdirSync(outDir), ['keep.txt']);
  } finally {
    cleanup(scratch);
  }
});

test('unknown layer, duplicate layer, and out-of-bounds path are refused', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'assemble-refuse-'));
  try {
    const unknown = assembleScene({
      handoffDir: HANDOFF,
      plans: [{ layerId: 'lyr_missing', planDir: PLAN_LOWER }],
      outDir: join(scratch, 'a'),
    });
    assert.equal(unknown.ok, false);
    assert.ok(unknown.errors.some((e) => e.code === 'assemble.unknown-layer'));

    const dup = assembleScene({
      handoffDir: HANDOFF,
      plans: [
        { layerId: 'lyr_lower', planDir: PLAN_LOWER },
        { layerId: 'lyr_lower', planDir: PLAN_UPPER },
      ],
      outDir: join(scratch, 'b'),
    });
    assert.equal(dup.ok, false);
    assert.ok(dup.errors.some((e) => e.code === 'assemble.duplicate-layer'));

    const badPlan = join(scratch, 'oob');
    cpSync(PLAN_LOWER, badPlan, { recursive: true });
    const plan = JSON.parse(readFileSync(join(badPlan, APPROVED_PLAN_FILE), 'utf8'));
    plan.paths[0].points = [[5, 10], [500, 10]];
    writeFileSync(join(badPlan, APPROVED_PLAN_FILE), `${JSON.stringify(plan, null, 2)}\n`);
    // Keep hash matching the layer PNG so only bounds fail.
    const oob = assembleScene({
      handoffDir: HANDOFF,
      plans: [{ layerId: 'lyr_lower', planDir: badPlan }],
      outDir: join(scratch, 'c'),
    });
    assert.equal(oob.ok, false);
    assert.ok(oob.errors.some((e) => e.code === 'path.out-of-bounds'));
    assert.equal(existsSync(join(scratch, 'c')), false);
  } finally {
    cleanup(scratch);
  }
});

test('assembled handoff.json is compact so large scenes stay under the size limit', () => {
  const out = tempOut();
  try {
    assert.equal(assembleScene({
      handoffDir: HANDOFF,
      plans: [
        { layerId: 'lyr_lower', planDir: PLAN_LOWER },
        { layerId: 'lyr_upper', planDir: PLAN_UPPER },
      ],
      outDir: out,
    }).ok, true);
    const raw = readFileSync(join(out, 'handoff.json'), 'utf8');
    assert.equal(raw.includes('\n  '), false, 'manifest should not be pretty-indented');
    assert.equal(importPreparedScene(out).ok, true);
  } finally {
    cleanup(dirname(out));
  }
});

test('plans that disagree on ink.primary keep the first hex and warn', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'assemble-ink-'));
  try {
    const planDir = join(scratch, 'plan');
    cpSync(PLAN_UPPER, planDir, { recursive: true });
    const manifest = JSON.parse(readFileSync(join(planDir, 'handoff.json'), 'utf8'));
    manifest.colorRoles['ink.primary'] = '#ABCDEF';
    writeFileSync(join(planDir, 'handoff.json'), `${JSON.stringify(manifest, null, 2)}\n`);

    const out = join(scratch, 'out');
    const result = assembleScene({
      handoffDir: HANDOFF,
      plans: [
        { layerId: 'lyr_lower', planDir: PLAN_LOWER },
        { layerId: 'lyr_upper', planDir },
      ],
      outDir: out,
    });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
    assert.ok(result.colorRoleWarnings.some((w) => w.includes('lyr_upper') && w.includes('#ABCDEF')));
    const opened = importPreparedScene(out);
    assert.equal(opened.ok, true);
    assert.equal(opened.scene.colorRoles['ink.primary'], '#1F2933');
  } finally {
    cleanup(scratch);
  }
});

test('fixture layer PNGs match the approved plan source hashes', () => {
  for (const [layerFile, planDir] of [
    [join(HANDOFF, 'layers', 'lower.png'), PLAN_LOWER],
    [join(HANDOFF, 'layers', 'upper.png'), PLAN_UPPER],
  ]) {
    const sha = createHash('sha256').update(readFileSync(layerFile)).digest('hex');
    const plan = JSON.parse(readFileSync(join(planDir, APPROVED_PLAN_FILE), 'utf8'));
    assert.equal(plan.sourceSha256, sha);
    assert.ok(readFileSync(join(planDir, 'source.png')).equals(readFileSync(layerFile)));
  }
});
