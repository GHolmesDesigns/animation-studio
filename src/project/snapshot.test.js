import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene, reorderObjectPaths, TICKS_PER_FRAME } from '../scene/index.js';
import {
  DEFAULT_EXPORT_SETTINGS, PROJECT_FILE, RENDERS_DIR, SNAPSHOT_FILE,
  ProjectSession, createProject, engineIdentity, loadRenderSnapshot,
  remasterScene, migrateSnapshotDocument, validateSnapshotDocument,
} from './index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @returns {{ sceneA: import('../scene/import-prepared-scene.js').Scene, sceneB: import('../scene/import-prepared-scene.js').Scene }} */
function twoScenes() {
  const base = importPreparedScene(FIXTURE);
  assert.equal(base.ok, true, JSON.stringify(base.errors));
  return {
    sceneA: remasterScene(base.scene, 'scn_intro', 'Intro'),
    sceneB: remasterScene(base.scene, 'scn_middle', 'Middle'),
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

/** Build an approved two-scene project with narration, saved to disk. */
function savedApprovedProject() {
  const { sceneA, sceneB } = twoScenes();
  const created = createProject('prj_cut', 'Frozen cut fixture', [
    { scene: sceneA, approval: approve(sceneA) },
    { scene: sceneB, approval: approve(sceneB) },
  ]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));

  const dir = mkdtempSync(join(tmpdir(), 'snap-proj-'));
  const wavPath = join(dir, 'vo-source.wav');
  writeFileSync(wavPath, buildPcmWav({ durationTicks: 600 * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }));

  const session = new ProjectSession();
  assert.equal(session.create('prj_cut', 'Frozen cut fixture', [
    { scene: sceneA, approval: approve(sceneA) },
    { scene: sceneB, approval: approve(sceneB) },
  ]).ok, true);
  assert.equal(session.importNarration(wavPath).ok, true);
  assert.equal(session.setSceneCue('scn_intro', 0).ok, true);
  assert.equal(session.setSceneHold('scn_intro', 2 * TICKS_PER_FRAME).ok, true);
  assert.equal(session.setSceneCue('scn_middle', 200 * TICKS_PER_FRAME).ok, true);
  assert.equal(session.setObjectCue('scn_middle', 'lyr_cards', TICKS_PER_FRAME).ok, true);
  assert.equal(session.save(dir).ok, true);
  return { session, dir, project: session.project };
}

test('a frozen snapshot still resolves the same input identities after the working project is revised', () => {
  const { session, dir, project } = savedApprovedProject();
  assert.ok(project);

  const frozen = session.freeze('cut_v1');
  assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
  assert.equal(existsSync(join(dir, RENDERS_DIR, 'cut_v1', SNAPSHOT_FILE)), true);
  assert.equal(existsSync(join(dir, PROJECT_FILE)), true);

  const before = structuredClone(frozen.snapshot.document.inputIdentities);
  assert.equal(before.engine.name, engineIdentity().name);
  assert.equal(before.engine.version, engineIdentity().version);
  assert.deepEqual(before.export, DEFAULT_EXPORT_SETTINGS);
  assert.equal(before.fontsSha256.length, 64);
  assert.ok(before.narrationSha256);
  assert.equal(before.scenes.length, 2);

  // Editable project.json / scenes/ are unchanged by freeze.
  const projectBefore = readFileSync(join(dir, PROJECT_FILE), 'utf8');
  const sceneManifestBefore = readFileSync(join(dir, 'scenes', 'scn_middle', 'handoff.json'), 'utf8');

  // Revise cues and stroke order on the working project.
  assert.equal(session.setSceneHold('scn_intro', 10 * TICKS_PER_FRAME).ok, true);
  assert.equal(session.setObjectCue('scn_middle', 'lyr_cards', 5 * TICKS_PER_FRAME).ok, true);
  const middle = session.project?.scenes[1].scene;
  assert.ok(middle);
  const order = middle.drawOrder.filter((id) => middle.paths.find((p) => p.id === id)?.layerId === 'lyr_cards');
  assert.ok(order.length >= 2);
  const revised = reorderObjectPaths(middle, 'lyr_cards', [order[1], order[0], ...order.slice(2)]);
  assert.equal(revised.ok, true, JSON.stringify(revised.errors));
  const revisedApproval = approve(revised.scene);
  assert.equal(session.revise('scn_middle', revised.scene, {
    ...revisedApproval,
    revision: 2,
  }).ok, true);
  assert.equal(session.save(dir).ok, true);

  assert.notEqual(readFileSync(join(dir, 'scenes', 'scn_middle', 'handoff.json'), 'utf8'), sceneManifestBefore);
  assert.notEqual(readFileSync(join(dir, PROJECT_FILE), 'utf8'), projectBefore);

  // Frozen cut still loads and keeps the original input identities.
  const again = loadRenderSnapshot(join(dir, RENDERS_DIR, 'cut_v1'));
  assert.equal(again.ok, true, JSON.stringify(again.errors));
  assert.deepEqual(again.snapshot.document.inputIdentities, before);
  assert.deepEqual(
    again.snapshot.scenes.map((s) => s.scene.drawOrder),
    frozen.snapshot.scenes.map((s) => s.scene.drawOrder),
  );
  assert.deepEqual(
    again.snapshot.scenes.map((s) => ({ cue: s.cueTicks, hold: s.holdTicks, objects: s.objectCues })),
    frozen.snapshot.scenes.map((s) => ({ cue: s.cueTicks, hold: s.holdTicks, objects: s.objectCues })),
  );
  assert.deepEqual(again.snapshot.document.export, DEFAULT_EXPORT_SETTINGS);
  assert.equal(again.snapshot.document.engine.modules.renderFrame, engineIdentity().modules.renderFrame);
  assert.ok(again.snapshot.narrationBytes);
  assert.equal(
    createHash('sha256').update(again.snapshot.narrationBytes).digest('hex'),
    before.narrationSha256,
  );

  // Working project moved on; freeze stayed put.
  assert.notDeepEqual(
    session.project?.scenes[1].scene.drawOrder,
    again.snapshot.scenes[1].scene.drawOrder,
  );
  assert.notEqual(session.project?.scenes[0].holdTicks, again.snapshot.scenes[0].holdTicks);

  cleanup(dir);
});

test('missing assets and unapproved plans prevent a final snapshot with a clear reason', () => {
  const { sceneA, sceneB } = twoScenes();
  const dir = mkdtempSync(join(tmpdir(), 'snap-block-'));
  try {
    const session = new ProjectSession();
    assert.equal(session.create('prj_cut', 'Blocked cut', [
      { scene: sceneA, approval: approve(sceneA) },
      { scene: sceneB }, // unapproved
    ]).ok, true);
    assert.equal(session.save(dir).ok, true);

    const blocked = session.freeze('cut_blocked');
    assert.equal(blocked.ok, false);
    assert.ok(blocked.errors.some((e) => e.code === 'snapshot.unapproved'));
    assert.ok(blocked.errors.some((e) => e.message.includes('scn_middle')));
    assert.equal(existsSync(join(dir, RENDERS_DIR, 'cut_blocked')), false);
    assert.equal(session.project?.id, 'prj_cut');
    assert.equal(session.view().notice?.kind, 'error');

    // Approved project: delete a layer file after save, then freeze from the
    // still-open session whose scene source points at that incomplete folder.
    const session2 = new ProjectSession();
    assert.equal(session2.create('prj_cut', 'Missing asset', [
      { scene: sceneA, approval: approve(sceneA) },
    ]).ok, true);
    assert.equal(session2.save(dir).ok, true);
    rmSync(join(dir, 'scenes', 'scn_intro', 'layers', 'desk.png'));
    const missing = session2.freeze('cut_missing');
    assert.equal(missing.ok, false);
    assert.ok(missing.errors.some((e) => e.code === 'source.missing'));
    assert.ok(missing.errors.some((e) => e.message.includes('desk.png')));
    assert.equal(existsSync(join(dir, RENDERS_DIR, 'cut_missing')), false);
    assert.equal(session2.project?.id, 'prj_cut');
  } finally {
    cleanup(dir);
  }
});

test('creating a snapshot leaves the editable project intact', () => {
  const { session, dir, project } = savedApprovedProject();
  assert.ok(project);
  const beforeDoc = readFileSync(join(dir, PROJECT_FILE), 'utf8');
  const beforeScenes = {
    intro: readFileSync(join(dir, 'scenes', 'scn_intro', 'handoff.json'), 'utf8'),
    middle: readFileSync(join(dir, 'scenes', 'scn_middle', 'handoff.json'), 'utf8'),
  };
  const beforePtr = session.project;

  const frozen = session.freeze('cut_intact');
  assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
  assert.equal(session.project, beforePtr);
  assert.equal(readFileSync(join(dir, PROJECT_FILE), 'utf8'), beforeDoc);
  assert.equal(readFileSync(join(dir, 'scenes', 'scn_intro', 'handoff.json'), 'utf8'), beforeScenes.intro);
  assert.equal(readFileSync(join(dir, 'scenes', 'scn_middle', 'handoff.json'), 'utf8'), beforeScenes.middle);

  // Re-saving the editable project must not rewrite the frozen bundle.
  const snapPath = join(dir, RENDERS_DIR, 'cut_intact', SNAPSHOT_FILE);
  const snapBefore = readFileSync(snapPath, 'utf8');
  assert.equal(session.setSceneHold('scn_intro', 3 * TICKS_PER_FRAME).ok, true);
  assert.equal(session.save(dir).ok, true);
  assert.equal(readFileSync(snapPath, 'utf8'), snapBefore);

  // Duplicate freeze id is refused; original stays.
  const again = session.freeze('cut_intact');
  assert.equal(again.ok, false);
  assert.ok(again.errors.some((e) => e.code === 'snapshot.exists'));
  assert.equal(readFileSync(snapPath, 'utf8'), snapBefore);

  cleanup(dir);
});

test('unsaved projects and empty font pins report clear preflight blockers', () => {
  const { sceneA } = twoScenes();
  const session = new ProjectSession();
  assert.equal(session.create('prj_cut', 'Unsaved', [
    { scene: sceneA, approval: approve(sceneA) },
  ]).ok, true);

  const unsaved = session.preflightFreeze();
  assert.equal(unsaved.ok, false);
  assert.ok(unsaved.errors.some((e) => e.code === 'snapshot.unsaved'));

  const freezeUnsaved = session.freeze('cut_unsaved');
  assert.equal(freezeUnsaved.ok, false);
  assert.ok(freezeUnsaved.errors.some((e) => e.code === 'snapshot.unsaved'));
});

test('frozen snapshots preserve picked movement and validate and migrate its provenance', () => {
  const { session, dir } = savedApprovedProject();
  try {
    const words = join(dir, 'words.json');
    writeFileSync(words, JSON.stringify({
      narrationSha256: session.project.narration.sha256, engine: 'fixture', model: 'manual',
      words: [{ text: 'mark', startSeconds: 0, endSeconds: 0.2 }],
    }));
    assert.equal(session.importNarrationWords(words).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_desk', 0, { picked: true }).ok, true);
    assert.equal(session.setObjectCue('scn_intro', 'lyr_desk', 20).ok, true);
    assert.equal(session.save(dir).ok, true);
    const frozen = session.freeze('cut_provenance');
    assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
    const document = frozen.snapshot.document;
    const cue = document.scenes[0].objectCues.find((item) => item.layerId === 'lyr_desk');
    assert.equal(cue.anchorMoved, true);
    assert.deepEqual(validateSnapshotDocument(document), []);
    const loaded = loadRenderSnapshot(join(dir, RENDERS_DIR, 'cut_provenance'));
    assert.equal(loaded.ok, true);
    assert.equal(loaded.snapshot.scenes[0].objectCues.find((item) => item.layerId === 'lyr_desk').anchorMoved, true);
    const invalid = structuredClone(document);
    const bad = invalid.scenes[0].objectCues.find((item) => item.layerId === 'lyr_desk');
    delete bad.anchorPicked;
    bad.anchorMatchedTicks = -1;
    assert.ok(validateSnapshotDocument(invalid).some((error) => error.path.endsWith('/anchorMoved')));
    assert.ok(validateSnapshotDocument(invalid).some((error) => error.path.endsWith('/anchorMatchedTicks')));
    const old = structuredClone(document);
    old.schemaVersion = 5;
    const oldCue = old.scenes[0].objectCues.find((item) => item.layerId === 'lyr_desk');
    delete oldCue.anchorMoved;
    const identity = old.inputIdentities.scenes[0];
    identity.objectCuesSha256 = createHash('sha256').update(JSON.stringify(old.scenes[0].objectCues)).digest('hex');
    const migrated = migrateSnapshotDocument(old);
    assert.equal(migrated.ok, true);
    assert.deepEqual(migrated.document.scenes, old.scenes);
    assert.deepEqual(migrated.document.inputIdentities, old.inputIdentities);
    assert.deepEqual(validateSnapshotDocument(migrated.document), []);
  } finally { cleanup(dir); }
});
