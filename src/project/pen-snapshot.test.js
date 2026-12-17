// @ts-check
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene, TICKS_PER_FRAME } from '../scene/index.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { PLACEHOLDER_PEN, buildPlaceholderPenPixels } from '../scene/testing/pen-placeholder.js';
import {
  ProjectSession, SNAPSHOT_SCHEMA_VERSION, composeExportFrame, loadRenderSnapshot,
  migrateSnapshotDocument, rawFrameSha256, remasterScene,
} from './index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const DEFAULT_PEN_PNG = join(ROOT, 'assets', 'pen', PLACEHOLDER_PEN.file);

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
    reviewedRegions: [{ id: 'reg_overlap', note: 'Checked.' }],
    revision: 1,
  });
}

test('frozen cut re-exports identical raw hashes after the default pen file is replaced', () => {
  const base = importPreparedScene(FIXTURE);
  assert.equal(base.ok, true);
  if (!base.ok) return;
  const scene = remasterScene(base.scene, 'scn_pen', 'Pen cut');
  const dir = mkdtempSync(join(tmpdir(), 'pen-snap-'));
  const backup = readFileSync(DEFAULT_PEN_PNG);
  try {
    const wavPath = join(dir, 'vo.wav');
    writeFileSync(wavPath, buildPcmWav({ durationTicks: 120 * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }));
    const session = new ProjectSession();
    assert.equal(session.create('prj_pen', 'Pen freeze', [{ scene, approval: approve(scene) }]).ok, true);
    assert.equal(session.importNarration(wavPath).ok, true);
    assert.equal(session.save(dir).ok, true);

    const frozen = session.freeze('cut_pen');
    assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
    if (!frozen.ok) return;
    assert.equal(frozen.snapshot.document.schemaVersion, SNAPSHOT_SCHEMA_VERSION);
    assert.ok(frozen.snapshot.document.pen);
    assert.equal(frozen.snapshot.document.inputIdentities.penSha256, frozen.snapshot.document.pen?.sha256);

    const samples = [0, 10, 30, frozen.snapshot.scenes[0].timeline.durationFrames];
    const before = samples.map((f) => rawFrameSha256(composeExportFrame(frozen.snapshot, f).output));

    // Replace the repository default pen bytes; the frozen PNG must still win.
    const alt = buildPlaceholderPenPixels();
    alt[0] = (alt[0] + 40) & 0xff;
    writeFileSync(DEFAULT_PEN_PNG, encodePng(alt, PLACEHOLDER_PEN.width, PLACEHOLDER_PEN.height));

    const again = loadRenderSnapshot(join(dir, 'renders', 'cut_pen'));
    assert.equal(again.ok, true);
    if (!again.ok) return;
    const after = samples.map((f) => rawFrameSha256(composeExportFrame(again.snapshot, f).output));
    assert.deepEqual(after, before);
  } finally {
    writeFileSync(DEFAULT_PEN_PNG, backup);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('snapshot schema v1 migrates with pen null', () => {
  const migrated = migrateSnapshotDocument({
    schemaVersion: 1,
    kind: 'animation-studio-render-snapshot',
    id: 'cut_old',
    projectId: 'prj_old',
    projectName: 'Old',
    projectSchemaVersion: 2,
    engine: {
      name: 'animation-studio',
      version: '0.16.0',
      modules: {
        resolveTimeline: 'a'.repeat(64),
        renderFrame: 'b'.repeat(64),
        mixPlan: 'c'.repeat(64),
      },
    },
    fonts: [],
    export: {
      width: 1920, height: 1080, fps: 30, format: 'mp4',
      videoCodec: 'h264', audioCodec: 'aac', ticksPerSecond: 600,
    },
    narration: null,
    scenes: [],
    inputIdentities: {
      scenes: [],
      narrationSha256: null,
      fontsSha256: 'd'.repeat(64),
      engine: {
        name: 'animation-studio',
        version: '0.16.0',
        modules: {
          resolveTimeline: 'a'.repeat(64),
          renderFrame: 'b'.repeat(64),
          mixPlan: 'c'.repeat(64),
        },
      },
      export: {
        width: 1920, height: 1080, fps: 30, format: 'mp4',
        videoCodec: 'h264', audioCodec: 'aac', ticksPerSecond: 600,
      },
    },
  });
  assert.equal(migrated.ok, true);
  if (!migrated.ok) return;
  assert.equal(migrated.document.schemaVersion, SNAPSHOT_SCHEMA_VERSION);
  assert.equal(migrated.document.pen, null);
  assert.equal(migrated.document.inputIdentities.penSha256, null);
});

test('snapshot schema v2 migrates with scale 1 and exports the same bytes', () => {
  const base = importPreparedScene(FIXTURE);
  assert.equal(base.ok, true);
  if (!base.ok) return;
  const scene = remasterScene(base.scene, 'scn_oldpen', 'Old pen');
  const dir = mkdtempSync(join(tmpdir(), 'pen-mig-'));
  try {
    const session = new ProjectSession();
    assert.equal(session.create('prj_oldpen', 'Old pen', [{ scene, approval: approve(scene) }]).ok, true);
    assert.equal(session.save(dir).ok, true);
    const frozen = session.freeze('cut_oldpen');
    assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
    if (!frozen.ok) return;
    const samples = [0, 8, frozen.snapshot.scenes[0].timeline.durationFrames];
    const before = samples.map((f) => rawFrameSha256(composeExportFrame(frozen.snapshot, f).output));

    const snapshotPath = join(dir, 'renders', 'cut_oldpen', 'snapshot.json');
    const document = JSON.parse(readFileSync(snapshotPath, 'utf8'));
    document.schemaVersion = 2;
    delete document.pen.scale;
    delete document.pen.shadowFile;
    delete document.pen.shadowSha256;
    writeFileSync(snapshotPath, `${JSON.stringify(document, null, 2)}\n`);

    const migrated = migrateSnapshotDocument(JSON.parse(readFileSync(snapshotPath, 'utf8')));
    assert.equal(migrated.ok, true);
    if (!migrated.ok) return;
    assert.equal(migrated.document.schemaVersion, SNAPSHOT_SCHEMA_VERSION);
    assert.equal(migrated.document.pen?.scale, 1);
    assert.equal(migrated.document.pen?.shadowFile, null);
    assert.equal(migrated.document.pen?.shadowSha256, null);

    const again = loadRenderSnapshot(join(dir, 'renders', 'cut_oldpen'));
    assert.equal(again.ok, true, JSON.stringify(again.errors));
    if (!again.ok) return;
    assert.equal(again.snapshot.document.pen?.scale, 1);
    const after = samples.map((f) => rawFrameSha256(composeExportFrame(again.snapshot, f).output));
    assert.deepEqual(after, before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
