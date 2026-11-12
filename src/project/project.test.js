import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  importPreparedScene, objectPathIds, renderFrameToBitmap, reorderObjectPaths,
  resolveTimeline,
} from '../scene/index.js';
import {
  PROJECT_EMPTY_MESSAGE, PROJECT_FILE, PROJECT_SCHEMA_VERSION, RENDERS_DIR,
  ProjectSession, authorTiming, createProject, deriveObjectCues, loadProject,
  migrateProjectDocument, rawFrameSha256, remasterScene, saveProject,
  validateProjectDocument,
} from './index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const ARCHIVED_V1 = join(ROOT, 'fixtures', 'archived-projects', 'v1');

const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @returns {{ sceneA: import('../scene/import-prepared-scene.js').Scene, sceneB: import('../scene/import-prepared-scene.js').Scene, sceneC: import('../scene/import-prepared-scene.js').Scene }} */
function threeScenes() {
  const base = importPreparedScene(FIXTURE);
  assert.equal(base.ok, true, JSON.stringify(base.errors));
  return {
    sceneA: remasterScene(base.scene, 'scn_intro', 'Intro'),
    sceneB: remasterScene(base.scene, 'scn_middle', 'Middle'),
    sceneC: remasterScene(base.scene, 'scn_end', 'End'),
  };
}

/** Build a three-scene approved pilot project in memory. */
function pilotProject() {
  const { sceneA, sceneB, sceneC } = threeScenes();
  const approve = (scene) => /** @type {const} */ ({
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
  const created = createProject('prj_pilot', 'Pilot fixture', [
    { scene: sceneA, approval: approve(sceneA) },
    { scene: sceneB, approval: approve(sceneB) },
    { scene: sceneC, approval: approve(sceneC) },
  ]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  return created.project;
}

test('after closing and reopening, a three-scene project retains scene order, approved paths and authored timing', () => {
  const project = pilotProject();
  const before = {
    order: project.scenes.map((s) => s.scene.id),
    drawOrders: project.scenes.map((s) => [...s.scene.drawOrder]),
    pathPoints: project.scenes.map((s) => s.scene.paths.map((p) => [p.id, p.points])),
    approvals: project.scenes.map((s) => s.approval.status),
    timing: project.scenes.map((s) => s.timing),
    layers: project.scenes.map((s) => s.scene.layers.map((l) => [l.id, l.stackIndex, l.bounds])),
  };

  const dir = mkdtempSync(join(tmpdir(), 'proj-'));
  try {
    const saved = saveProject(dir, project);
    assert.equal(saved.ok, true, JSON.stringify(saved.errors));
    const sceneHandoff = readFileSync(join(dir, 'scenes', before.order[0], 'handoff.json'), 'utf8');
    assert.equal(sceneHandoff.includes('\n  '), false, 'scene handoffs are compact JSON');

    const session = new ProjectSession();
    session.open(dir);
    session.close();
    assert.equal(session.view().state, 'empty');

    const reopened = session.open(dir);
    assert.equal(reopened.ok, true, JSON.stringify(reopened.errors));
    const again = session.project;
    assert.ok(again);

    assert.deepEqual(again.scenes.map((s) => s.scene.id), before.order);
    assert.deepEqual(again.scenes.map((s) => [...s.scene.drawOrder]), before.drawOrders);
    assert.deepEqual(again.scenes.map((s) => s.scene.paths.map((p) => [p.id, p.points])), before.pathPoints);
    assert.deepEqual(again.scenes.map((s) => s.approval.status), before.approvals);
    assert.deepEqual(again.scenes.map((s) => s.timing), before.timing);
    assert.deepEqual(again.scenes.map((s) => s.scene.layers.map((l) => [l.id, l.stackIndex, l.bounds])), before.layers);

    // Authored timing drives the reopened timeline, not a fresh derivation alone.
    for (const entry of again.scenes) {
      assert.deepEqual(
        entry.timeline.strokes.map((s) => [s.pathId, s.startTicks, s.endTicks]),
        entry.timing.strokes.map((s) => [s.pathId, s.startTicks, s.endTicks]),
      );
      assert.equal(entry.timeline.durationTicks, entry.timing.durationTicks);
      assert.equal(entry.approval.status, 'approved');
      assert.deepEqual(entry.approval.drawOrder, entry.scene.drawOrder);
    }
  } finally {
    cleanup(dir);
  }
});

test('the animator can revise and save the reopened project', () => {
  const dir = mkdtempSync(join(tmpdir(), 'proj-'));
  try {
    const session = new ProjectSession();
    assert.equal(session.create('prj_pilot', 'Pilot fixture', Object.values(threeScenes()).map((scene) => ({ scene }))).ok, true);
    assert.equal(session.save(dir).ok, true);

    session.close();
    assert.equal(session.open(dir).ok, true);
    const open = session.project;
    assert.ok(open);
    const target = open.scenes[1].scene;
    const objectId = 'lyr_cards';
    const order = target.drawOrder.filter((id) => target.paths.find((p) => p.id === id)?.layerId === objectId);
    assert.ok(order.length >= 2);
    const revisedOrder = [order[1], order[0], ...order.slice(2)];
    const edited = reorderObjectPaths(target, objectId, revisedOrder);
    assert.equal(edited.ok, true, JSON.stringify(edited.errors));

    const revise = session.revise(target.id, edited.scene);
    assert.equal(revise.ok, true, JSON.stringify(revise.errors));
    assert.notDeepEqual(
      session.project.scenes[1].scene.drawOrder,
      open.scenes[1].scene.drawOrder,
    );

    const saved = session.save(dir);
    assert.equal(saved.ok, true, JSON.stringify(saved.errors));

    const again = loadProject(dir);
    assert.equal(again.ok, true, JSON.stringify(again.errors));
    assert.deepEqual(again.project.scenes[1].scene.drawOrder, edited.scene.drawOrder);
    assert.deepEqual(
      again.project.scenes[1].timing.strokes.map((s) => s.pathId),
      authorTiming(resolveTimeline(edited.scene)).strokes.map((s) => s.pathId),
    );
    assert.deepEqual(
      again.project.scenes[1].timing,
      authorTiming(resolveTimeline(edited.scene)),
    );
  } finally {
    cleanup(dir);
  }
});

test('prepared-art revision: cards-before-laptop draw order starts cards first and keeps the final frame', () => {
  // Detects a regression where revise() keeps prior object cues and the new
  // inter-object draw order never changes when strokes actually start (C018).
  const dir = mkdtempSync(join(tmpdir(), 'proj-prepared-art-'));
  try {
    const base = importPreparedScene(FIXTURE);
    assert.equal(base.ok, true, JSON.stringify(base.errors));
    const scene = remasterScene(base.scene, 'scn_005', 'Scene 005');
    const laptopIds = objectPathIds(scene, 'lyr_laptop');
    const cardIds = objectPathIds(scene, 'lyr_cards');
    assert.ok(laptopIds.length >= 1 && cardIds.length >= 1);

    const laptopFirstOrder = [...laptopIds, ...cardIds, ...scene.drawOrder.filter((id) => !laptopIds.includes(id) && !cardIds.includes(id))];
    const cardsFirstOrder = [...cardIds, ...laptopIds, ...scene.drawOrder.filter((id) => !laptopIds.includes(id) && !cardIds.includes(id))];
    assert.ok(laptopFirstOrder.indexOf(laptopIds[0]) < laptopFirstOrder.indexOf(cardIds[0]));
    assert.ok(cardsFirstOrder.indexOf(cardIds[0]) < cardsFirstOrder.indexOf(laptopIds[0]));

    const withOrder = (order) => {
      const next = {
        ...scene,
        drawOrder: order,
        paths: scene.paths.map((p) => ({ ...p, drawIndex: order.indexOf(p.id) })),
      };
      return next;
    };

    const approve = (s, revision) => /** @type {const} */ ({
      status: 'approved',
      sceneId: s.id,
      sourceSha256: createHash('sha256').update('fixture-source').digest('hex'),
      paths: s.paths.map((p) => ({
        ...p,
        points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
      })),
      drawOrder: [...s.drawOrder],
      reviewedRegions: [{ id: 'reg_overlap', note: 'Prepared-art path groups.' }],
      revision,
    });

    const first = withOrder(laptopFirstOrder);
    const session = new ProjectSession();
    assert.equal(session.create('prj_prepared', 'Prepared-art revision', [
      { scene: first, approval: approve(first, 1) },
    ]).ok, true);
    assert.equal(session.save(dir).ok, true);

    const firstStart = session.project.scenes[0].timeline.strokes.find((s) => s.pathId === laptopIds[0])?.startTicks;
    const firstCardStart = session.project.scenes[0].timeline.strokes.find((s) => s.pathId === cardIds[0])?.startTicks;
    assert.ok(firstStart !== undefined && firstCardStart !== undefined);
    assert.ok(firstStart < firstCardStart, 'baseline draws laptop before cards');
    const firstLast = rawFrameSha256(renderFrameToBitmap(
      session.project.scenes[0].timeline,
      session.project.scenes[0].timeline.durationFrames,
    ));

    const revised = withOrder(cardsFirstOrder);
    assert.equal(session.revise('scn_005', revised, approve(revised, 2)).ok, true);
    // Object cues from the baseline survive revise(); re-derive so the new order wins.
    for (const cue of deriveObjectCues(revised, authorTiming(resolveTimeline(revised)))) {
      assert.equal(session.setObjectCue('scn_005', cue.layerId, cue.cueTicks).ok, true);
    }

    const strokes = session.project.scenes[0].timeline.strokes;
    const cardStart = strokes.find((s) => s.pathId === cardIds[0])?.startTicks;
    const laptopStart = strokes.find((s) => s.pathId === laptopIds[0])?.startTicks;
    assert.ok(cardStart !== undefined && laptopStart !== undefined);
    assert.ok(cardStart < laptopStart, 'revised cut must start cards before laptop');
    assert.deepEqual(session.project.scenes[0].scene.drawOrder.slice(0, cardIds.length + laptopIds.length),
      [...cardIds, ...laptopIds]);

    const revisedLast = rawFrameSha256(renderFrameToBitmap(
      session.project.scenes[0].timeline,
      session.project.scenes[0].timeline.durationFrames,
    ));
    assert.equal(revisedLast, firstLast, 'final stacking/appearance stays the same');

    // Mid-draw frames must differ while the order change is visible.
    const mid = Math.max(1, Math.min(
      Math.floor(cardStart / 20) + 1,
      Math.floor(laptopStart / 20) + 1,
      session.project.scenes[0].timeline.durationFrames - 1,
    ));
    const midRevised = rawFrameSha256(renderFrameToBitmap(session.project.scenes[0].timeline, mid));
    const midBaseline = rawFrameSha256(renderFrameToBitmap(resolveTimeline(first), mid));
    assert.notEqual(midRevised, midBaseline, 'mid-draw frames must show the order change');
  } finally {
    cleanup(dir);
  }
});

test('an invalid or incomplete project does not replace the open valid project', () => {
  const dir = mkdtempSync(join(tmpdir(), 'proj-'));
  const badDir = mkdtempSync(join(tmpdir(), 'proj-bad-'));
  try {
    const session = new ProjectSession();
    assert.equal(session.create('prj_pilot', 'Pilot fixture', Object.values(threeScenes()).map((scene) => ({ scene }))).ok, true);
    assert.equal(session.save(dir).ok, true);
    const valid = session.project;
    assert.ok(valid);

    // Missing required scene file.
    cpSync(dir, badDir, { recursive: true });
    rmSync(join(badDir, 'scenes', 'scn_middle', 'reference.png'));
    const missing = session.open(badDir);
    assert.equal(missing.ok, false);
    assert.ok(missing.errors.some((e) => e.code === 'layer.file-missing' || e.code === 'source.missing'));
    assert.equal(session.project, valid);
    assert.equal(session.view().state, 'open');
    assert.equal(session.view().notice?.kind, 'error');

    // Unsupported project format.
    writeFileSync(join(badDir, PROJECT_FILE), `${JSON.stringify({
      schemaVersion: 99,
      kind: 'animation-studio-project',
      id: 'prj_future',
      name: 'Future',
      fps: 30,
      ticksPerSecond: 600,
      scenes: [{ id: 'scn_x', name: 'X', order: 0 }],
    }, null, 2)}\n`);
    const unsupported = session.open(badDir);
    assert.equal(unsupported.ok, false);
    assert.ok(unsupported.errors.some((e) => e.code === 'schema.unsupported-version'));
    assert.equal(session.project, valid);

    // Renders folder alone is not editable.
    const rendersOnly = mkdtempSync(join(tmpdir(), 'proj-renders-'));
    try {
      mkdirSync(join(rendersOnly, RENDERS_DIR));
      writeFileSync(join(rendersOnly, RENDERS_DIR, 'snapshot.json'), '{"frozen":true}\n');
      const refused = session.open(rendersOnly);
      assert.equal(refused.ok, false);
      assert.ok(refused.errors.some((e) => e.code === 'project.not-editable'));
      assert.equal(session.project, valid);
    } finally {
      cleanup(rendersOnly);
    }
  } finally {
    cleanup(dir);
    cleanup(badDir);
  }
});

test('schemaVersion is validated on read and the archived v1 fixture opens', () => {
  assert.equal(existsSync(join(ARCHIVED_V1, PROJECT_FILE)), true, 'archived v1 fixture must be committed');
  const archived = loadProject(ARCHIVED_V1);
  assert.equal(archived.ok, true, JSON.stringify(archived.errors));
  assert.equal(archived.project.schemaVersion, PROJECT_SCHEMA_VERSION);
  assert.deepEqual(archived.project.scenes.map((s) => s.scene.id), ['scn_intro', 'scn_middle', 'scn_end']);

  const migrated = migrateProjectDocument(JSON.parse(readFileSync(join(ARCHIVED_V1, PROJECT_FILE), 'utf8')));
  assert.equal(migrated.ok, true);
  assert.equal(migrated.migratedFrom, 1);
  assert.equal(migrated.document.schemaVersion, PROJECT_SCHEMA_VERSION);
  assert.equal(migrated.document.narration, null);
  assert.equal(migrated.document.scenes[0].cueTicks, 0);
  assert.equal(migrated.document.scenes[0].holdTicks, 0);
  assert.equal(archived.project.narration, null);
  assert.equal(archived.project.scenes[0].cueTicks, 0);
  assert.ok(archived.project.scenes[0].objectCues.length > 0);
  assert.ok(archived.project.scenes[0].objectCues.every((c) => c.drawDurationTicks === null));
  assert.ok(migrated.document.scenes.every((scene) => scene.objectCues.every((c) => c.drawDurationTicks === null)));

  const invalid = validateProjectDocument({
    schemaVersion: '1',
    kind: 'animation-studio-project',
    id: 'prj_x',
    name: 'X',
    fps: 30,
    ticksPerSecond: 600,
    scenes: [],
  });
  assert.ok(invalid.some((e) => e.code === 'schema.invalid' || e.code === 'field.missing'));
});

test('ProjectSession empty state and a refused revise leave the open project untouched', () => {
  const session = new ProjectSession();
  assert.equal(session.view().state, 'empty');
  assert.equal(session.view().message, PROJECT_EMPTY_MESSAGE);
  assert.equal(session.save(join(tmpdir(), 'nowhere')).ok, false);
  assert.equal(session.project, null);

  const created = session.create('prj_pilot', 'Pilot', Object.values(threeScenes()).map((scene) => ({ scene })));
  assert.equal(created.ok, true);
  const open = session.project;
  assert.ok(open);

  const bad = session.revise('scn_intro', open.scenes[0].scene, {
    status: 'approved',
    sceneId: 'scn_other',
    sourceSha256: '0'.repeat(64),
    paths: open.scenes[0].scene.paths,
    drawOrder: open.scenes[0].scene.drawOrder,
    reviewedRegions: [],
    revision: 1,
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.code === 'approval.invalid'));
  assert.equal(session.project, open);
  assert.equal(session.view().notice?.kind, 'error');
});

test('save keeps editable project files separate from frozen renders', () => {
  const dir = mkdtempSync(join(tmpdir(), 'proj-'));
  try {
    const project = pilotProject();
    assert.equal(saveProject(dir, project).ok, true);
    mkdirSync(join(dir, RENDERS_DIR), { recursive: true });
    writeFileSync(join(dir, RENDERS_DIR, 'cut-v1.json'), JSON.stringify({ frozen: true, note: 'not editable' }));

    const loaded = loadProject(dir);
    assert.equal(loaded.ok, true, JSON.stringify(loaded.errors));
    assert.equal(existsSync(join(dir, RENDERS_DIR, 'cut-v1.json')), true);
    // Re-saving must not delete or rewrite the frozen snapshot.
    assert.equal(saveProject(dir, loaded.project).ok, true);
    assert.equal(readFileSync(join(dir, RENDERS_DIR, 'cut-v1.json'), 'utf8'), JSON.stringify({ frozen: true, note: 'not editable' }));
  } finally {
    cleanup(dir);
  }
});
