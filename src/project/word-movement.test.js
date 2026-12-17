import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROJECT_FILE, PROJECT_SCHEMA_VERSION, ProjectSession, migrateProjectDocument, validateProjectDocument } from './index.js';
import { objectsScene, sessionWithWords } from './testing/pen-wait-scenes.js';
import { applyStudioProjectEdit } from '../studio/projects.js';
import { redoStudioEdit, undoStudioEdit } from '../studio/history.js';
import { applyTimeToNarration } from '../production/time-to-narration.js';

function fixture(root) {
  const scene = objectsScene(root, [{ id: 'lyr_a', name: 'A', ticks: 100 }]);
  const session = sessionWithWords(join(root, 'source'), [
    { text: 'one', startTicks: 0 }, { text: 'two', startTicks: 600 }, { text: 'three', startTicks: 1200 },
  ], [{ scene }]);
  assert.equal(session.setSceneHold('scn_wait', 4000).ok, true);
  return session;
}
function cue(session) {
  return session.project.scenes[0].objectCues.find((item) => item.layerId === 'lyr_a');
}
function clean(root) { rmSync(root, { recursive: true, force: true }); }

test('a pending pick becomes a move only when the user leaves an aligned start', () => {
  const root = mkdtempSync(join(tmpdir(), 'word-move-'));
  try {
    const session = fixture(root);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_a', 1, { picked: true }).ok, true);
    assert.equal(cue(session).anchorMoved, undefined, 'a new pick is pending');
    assert.equal(session.setObjectCue('scn_wait', 'lyr_a', 20).ok, true);
    assert.equal(cue(session).anchorMoved, undefined, 'a pending off-word start was never aligned');
    assert.equal(session.setObjectCue('scn_wait', 'lyr_a', 20).ok, true);
    assert.equal(cue(session).anchorMoved, undefined, 'a no-op cannot mark a move');
    assert.equal(session.setObjectCue('scn_wait', 'lyr_a', 600).ok, true);
    assert.equal(cue(session).anchorMoved, undefined, 'moving onto the word clears movement');
    assert.equal(session.setObjectCue('scn_wait', 'lyr_a', 620).ok, true);
    assert.equal(cue(session).anchorMoved, true, 'leaving the word records a user move');
    assert.equal(session.setObjectCue('scn_wait', 'lyr_a', 640).ok, true);
    assert.equal(cue(session).anchorMoved, true, 'a later move preserves the mark');
    assert.equal(session.setObjectCue('scn_wait', 'lyr_a', 600).ok, true);
    assert.equal(cue(session).anchorMoved, undefined, 'returning to the word clears the mark');
    assert.equal(session.setObjectCue('scn_wait', 'lyr_a', 620).ok, true);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_a', 2, { picked: true }).ok, true);
    assert.equal(cue(session).anchorMoved, undefined, 'replacing the pick starts pending');
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_a', null).ok, true);
    assert.equal(cue(session).anchorMoved, undefined, 'clearing the pick clears movement');
    assert.equal(cue(session).anchorMatchedTicks, undefined);
  } finally { clean(root); }
});

test('movement survives reopening and Undo and Redo restore the timing and provenance together', () => {
  const root = mkdtempSync(join(tmpdir(), 'word-move-history-'));
  try {
    const session = fixture(root);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_a', 1, { picked: true }).ok, true);
    assert.equal(session.setObjectCue('scn_wait', 'lyr_a', 600).ok, true);
    const dir = join(root, 'projects', 'sample');
    mkdirSync(dir, { recursive: true });
    assert.equal(session.save(dir).ok, true);
    const path = join(dir, PROJECT_FILE);
    const before = readFileSync(path);
    const edit = applyStudioProjectEdit(join(root, 'projects'), 'sample', (s) => s.setObjectCue('scn_wait', 'lyr_a', 620),
      { label: 'Move layer A', nowTicks: 100 });
    assert.equal(edit.ok, true, JSON.stringify(edit.errors));
    const moved = readFileSync(path);
    const reopened = new ProjectSession();
    assert.equal(reopened.open(dir).ok, true);
    assert.equal(cue(reopened).anchorMoved, true);
    assert.deepEqual(readFileSync(path), moved, 'opening writes nothing');
    assert.equal(undoStudioEdit(dir, 101).ok, true);
    assert.deepEqual(readFileSync(path), before);
    assert.equal(redoStudioEdit(dir, 102).ok, true);
    assert.deepEqual(readFileSync(path), moved);
    assert.equal(reopened.open(dir).ok, true);
    assert.equal(cue(reopened).anchorMoved, true);
  } finally { clean(root); }
});

test('old indistinguishable picks migrate without inventing movement and invalid provenance is refused', () => {
  const root = mkdtempSync(join(tmpdir(), 'word-move-migrate-'));
  try {
    const session = fixture(root);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_a', 1, { picked: true }).ok, true);
    const dir = join(root, 'project');
    mkdirSync(dir);
    assert.equal(session.save(dir).ok, true);
    const old = JSON.parse(readFileSync(join(dir, PROJECT_FILE), 'utf8'));
    old.schemaVersion = PROJECT_SCHEMA_VERSION - 1;
    const pending = structuredClone(old);
    const moved = structuredClone(old);
    assert.deepEqual(pending, moved, 'the old document cannot reveal the history');
    const migrated = migrateProjectDocument(pending);
    assert.equal(migrated.ok, true, JSON.stringify(migrated.errors));
    assert.deepEqual(migrated.document.scenes, old.scenes);
    const invalid = structuredClone(migrated.document);
    invalid.scenes[0].objectCues[0].anchorMoved = true;
    invalid.scenes[0].objectCues[0].anchorPicked = undefined;
    assert.ok(validateProjectDocument(invalid).some((error) => error.path.endsWith('/anchorMoved')));
    const invalidTime = structuredClone(migrated.document);
    invalidTime.scenes[0].objectCues[0].anchorMatchedTicks = 21.5;
    assert.ok(validateProjectDocument(invalidTime).some((error) => error.path.endsWith('/anchorMatchedTicks')));
  } finally { clean(root); }
});

test('a matched pen wait records its start without a user move, then clears on return or rematch', async () => {
  const root = mkdtempSync(join(tmpdir(), 'word-move-pen-wait-'));
  try {
    const scene = objectsScene(root, [
      { id: 'lyr_head', name: 'Head', ticks: 606 },
      { id: 'lyr_arms', name: 'Arms', ticks: 200 },
    ]);
    const session = sessionWithWords(join(root, 'source'), [{ text: 'one', startTicks: 1000 }], [{ scene }]);
    const plan = { schemaVersion: 1, id: 'test', name: 'Test', psd: 'studio', cells: 'studio', narration: 'studio',
      scenes: [{ id: 'scn_wait', phrase: 'one', objects: { Head: { word: 0 }, Arms: { word: 0 } } }] };
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_head', 0, { picked: true }).ok, true);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_arms', 0, { picked: true }).ok, true);
    const input = { plan, projectSceneId: (id) => id, keepPicks: true };
    const matched = await applyTimeToNarration(session, input);
    assert.equal(matched.ok, true, JSON.stringify(matched));
    const arms = () => session.project.scenes[0].objectCues.find((item) => item.layerId === 'lyr_arms');
    const waited = arms().cueTicks;
    assert.ok(waited > 1000, 'the pen waits behind the head');
    assert.equal(arms().anchorMatchedTicks, waited);
    assert.equal(arms().anchorMoved, undefined, 'the automatic wait is not a user move');
    const frame = Math.round(waited / 20) * 20;
    assert.equal(session.setObjectCue('scn_wait', 'lyr_arms', frame + 40).ok, true);
    assert.equal(arms().anchorMoved, true, 'leaving the matched wait records a move');
    assert.equal(session.setObjectCue('scn_wait', 'lyr_arms', frame).ok, true);
    assert.equal(arms().anchorMoved, undefined, 'returning to the matched frame clears movement');
    assert.equal(session.setObjectCue('scn_wait', 'lyr_arms', frame + 40).ok, true);
    assert.equal(arms().anchorMoved, true);
    assert.equal((await applyTimeToNarration(session, input)).ok, true);
    assert.equal(arms().anchorMoved, undefined, 'matching clears a prior move');
    assert.equal(arms().anchorMatchedTicks, arms().cueTicks);
    assert.equal((await applyTimeToNarration(session, { ...input, keepPicks: false })).ok, true);
    assert.equal(arms().anchorPicked, undefined, 'rule-assigned words are unmarked');
    assert.equal(arms().anchorMatchedTicks, undefined);
    assert.equal(arms().anchorMoved, undefined);
  } finally { clean(root); }
});

test('the archived project opens with its timing and picked words intact without writing', () => {
  const archive = join(process.cwd(), 'fixtures', 'archived-projects', 'v11');
  function files(directory, prefix = '') {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name);
      const name = prefix + entry.name;
      return entry.isDirectory() ? files(path, name + '/') : [[name, readFileSync(path)]];
    });
  }
  const before = files(archive);
  const raw = JSON.parse(readFileSync(join(archive, PROJECT_FILE), 'utf8'));
  assert.equal(raw.schemaVersion, 11);
  assert.ok(raw.scenes[0].objectCues.some((cue) => cue.anchorPicked === true));
  const session = new ProjectSession();
  assert.equal(session.open(archive).ok, true);
  assert.deepEqual(session.project.scenes[0].objectCues, raw.scenes[0].objectCues);
  assert.deepEqual(session.project.scenes[0].timing, raw.scenes[0].timing);
  assert.deepEqual(files(archive), before, 'opening an archived project writes nothing');
  const contaminated = structuredClone(raw);
  contaminated.scenes[0].objectCues[0].anchorMoved = true;
  contaminated.scenes[0].objectCues[0].anchorMatchedTicks = 20;
  const migrated = migrateProjectDocument(contaminated);
  assert.equal(migrated.ok, true);
  assert.equal(migrated.document.scenes[0].objectCues[0].anchorMoved, undefined);
  assert.equal(migrated.document.scenes[0].objectCues[0].anchorMatchedTicks, undefined);
});

test('visibility edits follow the same picked-word rules and rule changes never mark a move', () => {
  const root = mkdtempSync(join(tmpdir(), 'word-move-visibility-'));
  try {
    const session = fixture(root);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_a', 1, { picked: true }).ok, true);
    assert.equal(session.setObjectVisibleFrom('scn_wait', 'lyr_a', 20).ok, true);
    assert.equal(cue(session).anchorMoved, undefined, 'a pending visibility edit is not a departure');
    assert.equal(session.setObjectVisibleFrom('scn_wait', 'lyr_a', 600).ok, true);
    assert.equal(session.setObjectVisibleFrom('scn_wait', 'lyr_a', 620).ok, true);
    assert.equal(cue(session).anchorMoved, true);
    assert.equal(session.setObjectVisibleFrom('scn_wait', 'lyr_a', 600).ok, true);
    assert.equal(cue(session).anchorMoved, undefined, 'returning to the word clears movement');
    assert.equal(session.setObjectVisibleFrom('scn_wait', 'lyr_a', 640, { source: 'rule' }).ok, true);
    assert.equal(cue(session).anchorMoved, undefined, 'a rule may hold the layer without marking movement');
    assert.equal(session.recordMatchedObjectAnchors('scn_wait').ok, true);
    assert.equal(cue(session).anchorMatchedTicks, 640);
    assert.equal(session.setObjectVisibleFrom('scn_wait', 'lyr_a', 660).ok, true);
    assert.equal(cue(session).anchorMoved, true, 'leaving the matched hold records movement');
    assert.equal(session.setObjectVisibleFrom('scn_wait', 'lyr_a', 640).ok, true);
    assert.equal(cue(session).anchorMoved, undefined);
  } finally { clean(root); }
});

test('scene revision keeps a pathless picked layer and its visibility while adding and removing layers', () => {
  const root = mkdtempSync(join(tmpdir(), 'word-move-revise-'));
  try {
    const full = objectsScene(root, [
      { id: 'lyr_a', name: 'A', ticks: 100 },
      { id: 'lyr_b', name: 'B', ticks: 100 },
      { id: 'lyr_c', name: 'C', ticks: 100 },
    ]);
    const initial = { ...full, layers: full.layers.filter((layer) => layer.id !== 'lyr_c'),
      paths: full.paths.filter((path) => path.layerId === 'lyr_a'), drawOrder: ['pth_lyr_a'] };
    const session = sessionWithWords(join(root, 'source'), [
      { text: 'one', startTicks: 0 }, { text: 'two', startTicks: 600 },
    ], [{ scene: initial }]);
    assert.equal(session.setSceneHold('scn_wait', 4000).ok, true);
    assert.equal(session.setObjectAnchor('scn_wait', 'lyr_b', 1, { picked: true }).ok, true);
    assert.equal(session.setObjectVisibleFrom('scn_wait', 'lyr_b', 600).ok, true);
    assert.equal(session.setObjectVisibleFrom('scn_wait', 'lyr_b', 620).ok, true);
    const find = (id) => session.project.scenes[0].objectCues.find((cue) => cue.layerId === id);
    const before = structuredClone(find('lyr_b'));
    assert.equal(before.anchorMoved, true);
    const hidden = { ...initial, layers: initial.layers.map((layer) => layer.id === 'lyr_a' ? { ...layer, hidden: true } : layer) };
    assert.equal(session.revise('scn_wait', hidden).ok, true);
    assert.deepEqual(find('lyr_b'), before, 'hiding another layer preserves the pathless cue');
    const replaced = { ...full, layers: full.layers.filter((layer) => layer.id !== 'lyr_a'),
      paths: full.paths.filter((path) => path.layerId === 'lyr_c'), drawOrder: ['pth_lyr_c'] };
    assert.equal(session.revise('scn_wait', replaced).ok, true);
    assert.equal(find('lyr_a'), undefined, 'removed layers lose their cues');
    assert.ok(find('lyr_c'), 'new drawn layers receive their natural cue');
    assert.deepEqual(find('lyr_b'), before, 'the retained pathless cue survives a structural revision');
    const dir = join(root, 'saved');
    mkdirSync(dir);
    assert.equal(session.save(dir).ok, true);
    const reopened = new ProjectSession();
    assert.equal(reopened.open(dir).ok, true);
    assert.deepEqual(reopened.project.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_b'), before);
  } finally { clean(root); }
});
