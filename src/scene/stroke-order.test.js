import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ProposalSession, SceneSession, ScenePlayer, StrokeEditor, frameState, importPreparedScene, renderFrameToBitmap,
  replacePath, resolveTimeline, validateScene,
} from './index.js';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const PREPARED = join(repo, 'fixtures', 'prepared-scene');
const LINE_ART = join(repo, 'fixtures', 'flattened-line-art', 'source.png');
const sha = (bitmap) => createHash('sha256').update(bitmap.data).digest('hex');
const frame = (scene, n) => renderFrameToBitmap(resolveTimeline(scene), n);
const inked = (bitmap, x, y) => {
  const i = (Math.round(y) * bitmap.width + Math.round(x)) * 4;
  return bitmap.data[i] !== 255 || bitmap.data[i + 1] !== 255 || bitmap.data[i + 2] !== 255;
};
const ids = (errors) => errors.map((e) => e.code);

/** The prepared pilot fixture (three objects, stacked desk < laptop < cards) in an editor. */
function preparedEditor() {
  const session = new SceneSession();
  assert.equal(session.open(PREPARED).ok, true);
  return new StrokeEditor(session.scene);
}

/** A fresh path proposal for the flattened pilot fixture, removed when the test ends. */
function proposal(t) {
  const dir = mkdtempSync(join(tmpdir(), 'strokes-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const out = join(dir, 'proposal');
  const session = new ProposalSession();
  const result = session.propose({ sourcePath: LINE_ART, outDir: out });
  assert.equal(result.ok, true);
  return { session, dir, out };
}
const resolveAll = (session, note = 'checked') => {
  for (const r of session.view().proposal.regions) assert.equal(session.resolveRegion(r.id, note).ok, true);
};

// ---- Acceptance 1: reordering changes appearance order, never the object's position or stacking ----

test('reordering two paths swaps when they appear, and leaves their object and the stacking as they were', () => {
  const editor = preparedEditor();
  const before = editor.scene;
  const timelineBefore = resolveTimeline(before);
  assert.deepEqual(before.drawOrder, ['pth_desk_edge', 'pth_laptop_screen', 'pth_laptop_base', 'pth_card_a_outline', 'pth_card_b_outline', 'pth_card_a_fill']);

  assert.equal(editor.select('lyr_laptop').ok, true);
  const moved = editor.movePath('pth_laptop_base', 0);
  assert.equal(moved.ok, true);
  assert.equal(moved.changed, true);
  const after = editor.scene;

  // The two laptop paths trade places; every other object's paths stay exactly where they were.
  assert.deepEqual(after.drawOrder, ['pth_desk_edge', 'pth_laptop_base', 'pth_laptop_screen', 'pth_card_a_outline', 'pth_card_b_outline', 'pth_card_a_fill']);
  const timeline = resolveTimeline(after);
  const start = (tl, id) => tl.strokes.find((s) => s.pathId === id).startTicks;
  assert.ok(start(timelineBefore, 'pth_laptop_screen') < start(timelineBefore, 'pth_laptop_base'));
  assert.ok(start(timeline, 'pth_laptop_base') < start(timeline, 'pth_laptop_screen'), 'the base now appears before the screen');

  // The object's position and stacking are untouched, field for field.
  assert.deepEqual(after.layers, before.layers);
  assert.equal(after.layers, before.layers, 'the layer list is carried over, not rebuilt');
  assert.deepEqual(after.layers.map((l) => [l.id, l.stackIndex, l.bounds]), before.layers.map((l) => [l.id, l.stackIndex, l.bounds]));
  // Neither the paths' geometry nor which object they belong to changed.
  for (const p of before.paths) {
    const now = after.paths.find((x) => x.id === p.id);
    assert.deepEqual([now.layerId, now.pass, now.colorRole, now.points], [p.layerId, p.pass, p.colorRole, p.points]);
  }
  // The scene as opened is untouched, and both scenes are immutable values.
  assert.deepEqual(editor.original.drawOrder, before.drawOrder);
  assert.ok(Object.isFrozen(after) && Object.isFrozen(after.paths) && Object.isFrozen(after.drawOrder));
  assert.deepEqual(validateScene(after), []);

  // Before-and-after frames: just after the desk edge, the laptop mark being drawn is a different one.
  const drawing = (scene, n) => frameState(resolveTimeline(scene), n).pen.pathId;
  const nStart = timeline.strokes.find((s) => s.pathId === 'pth_laptop_base').startTicks / 20 + 4;
  assert.equal(drawing(after, nStart), 'pth_laptop_base');
  assert.notEqual(drawing(before, nStart), 'pth_laptop_base');
  assert.notEqual(sha(frame(before, nStart)), sha(frame(after, nStart)), 'the frames differ while the order differs');
});

test('stroke order is independent of stacking: moving a fill to be drawn first does not move it above the ink', () => {
  const editor = preparedEditor();
  editor.select('lyr_cards');
  const layerSequence = (scene) => {
    const tl = resolveTimeline(scene);
    return tl.paintOrder.map((i) => scene.paths.find((p) => p.id === tl.strokes[i].pathId).layerId);
  };
  const passSequence = (scene) => {
    const tl = resolveTimeline(scene);
    return tl.paintOrder.filter((i) => tl.strokes[i].layerId === 'lyr_cards').map((i) => tl.strokes[i].pass);
  };
  const before = editor.scene;
  assert.equal(editor.movePath('pth_card_a_fill', 0).ok, true);
  assert.equal(editor.scene.drawOrder.indexOf('pth_card_a_fill') < editor.scene.drawOrder.indexOf('pth_card_a_outline'), true, 'the fill is now drawn first');
  assert.deepEqual(layerSequence(editor.scene), layerSequence(before), 'objects paint in the same stacking order');
  assert.deepEqual(passSequence(editor.scene), passSequence(before), 'inside the object, fills still paint under ink');
  assert.equal(editor.scene.drawOrder.indexOf('pth_desk_edge'), 0);
  assert.equal(editor.scene.drawOrder.indexOf('pth_laptop_screen'), 1, 'other objects keep their slots');
});

test('reorder() takes the whole order of the selected object, and an order that is already in place changes nothing', () => {
  const editor = preparedEditor();
  editor.select('lyr_cards');
  const before = editor.scene;
  const same = editor.reorder(['pth_card_a_outline', 'pth_card_b_outline', 'pth_card_a_fill']);
  assert.deepEqual([same.ok, same.changed, same.revision], [true, false, 0]);
  assert.equal(editor.scene, before, 'no new scene for an edit that changes nothing');
  const swapped = editor.reorder(['pth_card_b_outline', 'pth_card_a_fill', 'pth_card_a_outline']);
  assert.deepEqual([swapped.ok, swapped.changed, swapped.revision], [true, true, 1]);
  assert.deepEqual(editor.scene.drawOrder.slice(3), ['pth_card_b_outline', 'pth_card_a_fill', 'pth_card_a_outline']);
  assert.deepEqual(editor.scene.paths.map((p) => p.drawIndex), editor.scene.paths.map((p) => editor.scene.drawOrder.indexOf(p.id)), 'every path knows its draw position');
});

// ---- Acceptance 2: reversing starts from the opposite end, and a replacement previews where it belongs ----

test('reversing a path starts it from its opposite endpoint and nothing else about it changes', () => {
  const editor = preparedEditor();
  editor.select('lyr_desk');
  const before = editor.scene;
  const original = before.paths.find((p) => p.id === 'pth_desk_edge').points;
  assert.deepEqual([original[0], original[original.length - 1]], [[0, 140], [319, 140]]);

  const done = editor.reversePath('pth_desk_edge');
  assert.equal(done.ok, true);
  const after = editor.scene;
  const reversed = after.paths.find((p) => p.id === 'pth_desk_edge');
  assert.deepEqual(reversed.points, [[319, 140], [0, 140]]);
  assert.equal(reversed.drawIndex, 0, 'its place in the draw order is unchanged');
  assert.deepEqual(after.drawOrder, before.drawOrder);
  assert.deepEqual(after.layers, before.layers);

  // In motion: a few frames into the stroke the pen is at the opposite end.
  const penAt = (scene) => frameState(resolveTimeline(scene), 4).pen;
  assert.ok(penAt(before).x < 40, 'before: the pen starts at the left');
  assert.ok(penAt(after).x > 280, 'after: the pen starts at the right');
  assert.notEqual(sha(frame(before, 20)), sha(frame(after, 20)));
  // Reversing again restores the original path.
  editor.reversePath('pth_desk_edge');
  assert.deepEqual(editor.scene.paths.find((p) => p.id === 'pth_desk_edge').points, original);
  assert.equal(editor.revision, 2);
});

test('reversing a closed outline draws it the other way round from the same corner', () => {
  const editor = preparedEditor();
  editor.select('lyr_laptop');
  const screen = (scene) => scene.paths.find((p) => p.id === 'pth_laptop_screen').points;
  const before = screen(editor.scene);
  editor.reversePath('pth_laptop_screen');
  assert.deepEqual(screen(editor.scene)[0], before[0]);
  assert.deepEqual(screen(editor.scene)[1], before[before.length - 2], 'it now runs the other way round');
});

test('a compatible authored path replaces a proposed one where the old one was drawn', (t) => {
  const { session } = proposal(t);
  session.selectObject('lyr_source');
  const before = session.scene;
  const timelineBefore = resolveTimeline(before);
  const old = before.paths.find((p) => p.id === 'pth_006');
  assert.deepEqual(old.points, [[1.5, 160.5], [317.5, 160.5]], 'the desk edge as the proposal traced it');

  // The animator authors a shorter desk edge, lower on the page.
  const authored = [[20, 170], [200, 170]];
  const done = session.replacePath('pth_006', { points: authored });
  assert.equal(done.ok, true);
  assert.equal(done.changed, true);
  const after = session.scene;
  const stroke = resolveTimeline(after).strokes.find((s) => s.pathId === 'pth_006');
  assert.deepEqual(after.drawOrder, before.drawOrder, 'it keeps its place in the draw order');
  assert.deepEqual(after.paths.find((p) => p.id === 'pth_006').points, authored);
  for (const k of ['layerId', 'pass', 'colorRole', 'color']) assert.equal(after.paths.find((p) => p.id === 'pth_006')[k], old[k]);
  assert.equal(stroke.startTicks, timelineBefore.strokes.find((s) => s.pathId === 'pth_006').startTicks, 'it starts when the old one did');

  // Previewed: the pen begins at the new first point, and the finished frame inks the new line, not the old one.
  const player = new ScenePlayer(session);
  player.seek(stroke.startTicks / 20 + 2);
  const pen = player.view().drawing.pen;
  assert.equal(pen.pathId, 'pth_006');
  assert.ok(Math.abs(pen.x - 20) < 12 && Math.abs(pen.y - 170) < 1, `the pen starts at the authored point (${pen.x}, ${pen.y})`);
  player.seek(player.timeline.durationFrames);
  const end = player.render();
  assert.equal(inked(end, 110, 170), true, 'the authored line is drawn');
  assert.equal(inked(end, 250, 160), false, 'the old line is gone');
  assert.equal(inked(frame(before, timelineBefore.durationFrames), 250, 160), true, 'and it was drawn before the replacement');
  assert.deepEqual(validateScene(after), []);
});

// ---- Acceptance 3: an invalid replacement or unresolved flag prevents approval and keeps the last valid state ----

test('an invalid replacement is refused with a reason that says what to change, and the prior path stays', (t) => {
  const { session } = proposal(t);
  session.selectObject('lyr_source');
  const before = session.scene;
  const attempts = [
    ['edit.invalid-path', 'not a path', /list of points/],
    ['edit.invalid-path', { points: [[10, 10]] }, /at least two/],
    ['edit.invalid-path', { points: [[10, 10], [Number.NaN, 20]] }, /finite numbers/],
    ['edit.invalid-path', { points: [[10, 10], [900, 20]] }, /inside the 320×180 canvas/],
    ['edit.invalid-path', { points: Array.from({ length: 5001 }, (_, i) => [i % 300, 10]) }, /at most 5000/],
    ['edit.degenerate-path', { points: [[10, 10], [10.5, 10.5]] }, /at least 2 px/],
    ['edit.incompatible-pass', { points: [[10, 10], [90, 10]], pass: 'fill' }, /ink path.*ink too/],
    ['edit.incompatible-color', { points: [[10, 10], [90, 10]], colorRole: 'fill.card' }, /color role "ink.primary"/],
    ['edit.incompatible-type', { points: [[10, 10], [90, 10]], type: 'bezier' }, /polyline/],
  ];
  for (const [code, candidate, message] of attempts) {
    const result = session.replacePath('pth_006', candidate);
    assert.equal(result.ok, false, JSON.stringify(candidate).slice(0, 60));
    assert.equal(result.errors[0].code, code);
    assert.match(result.errors[0].message, message);
    assert.match(result.errors[0].message, /The existing path "pth_006" was kept\./, 'it says the old path stayed');
    assert.equal(session.scene, before, 'the scene is the very same value as before');
  }
  assert.deepEqual(session.scene.paths.find((p) => p.id === 'pth_006').points, [[1.5, 160.5], [317.5, 160.5]]);
  const view = session.view();
  assert.equal(view.notice.kind, 'error');
  assert.equal(view.notice.errors[0].code, 'edit.incompatible-type', 'the latest reason is on screen');
  assert.equal(view.proposal.paths.find((p) => p.id === 'pth_006').replacementRefused, view.notice.errors[0].message);
});

test('a replacement must stay inside the object it belongs to', () => {
  const { scene } = importPreparedScene(PREPARED);
  // The same scene with the desk object trimmed to its bottom strip (bounds are part of the object, not the path).
  const trimmed = { ...scene, layers: scene.layers.map((l) => (l.id === 'lyr_desk' ? { ...l, bounds: { x: 0, y: 120, width: 320, height: 60 } } : l)) };
  const inside = replacePath(trimmed, 'pth_desk_edge', { points: [[0, 150], [300, 150]] });
  assert.equal(inside.ok, true);
  const outside = replacePath(trimmed, 'pth_desk_edge', { points: [[0, 150], [300, 40]] });
  assert.equal(outside.ok, false);
  assert.equal(outside.errors[0].code, 'edit.outside-object');
  assert.match(outside.errors[0].message, /Point 1 \(300, 40\) is outside "Desk".*y 120–180/);
});

test('unresolved review flags are listed, block approval, and the approved plan is the corrected one', (t) => {
  const { session, out } = proposal(t);
  const proposalBytes = readFileSync(join(out, 'proposal.json'));
  const view = session.view().proposal;

  // The flags are visible: on the regions, on each path they touch, and as the reason approval is blocked.
  assert.equal(view.unresolved, 2);
  assert.deepEqual(view.paths.filter((p) => p.unresolvedRegionIds.length > 0).map((p) => p.id).sort(), ['pth_002', 'pth_004', 'pth_005']);
  assert.equal(view.approval.allowed, false);
  assert.deepEqual(ids(view.approval.blockers), ['approve.unresolved-review', 'approve.unresolved-review']);
  assert.match(view.approval.blockers[0].message, /Review required at \(260\.5, 112\.5\)/);

  // Corrections do not clear a flag; only the animator's review does.
  session.selectObject('lyr_source');
  assert.equal(session.movePath('pth_006', 0).ok, true);
  assert.equal(session.reversePath('pth_001').ok, true);
  assert.equal(session.view().proposal.unresolved, 2);
  const refused = session.approve();
  assert.equal(refused.ok, false);
  assert.equal(session.approvedPlan, null);
  const corrected = session.scene;

  // Resolving the flags one by one allows approval, and the plan holds the corrected order and paths.
  session.resolveRegion('rev_001', 'card A is in front');
  assert.equal(session.approve().ok, false, 'one flag is still open');
  session.resolveRegion('rev_002', 'same card');
  assert.equal(session.view().proposal.approval.allowed, true);
  const approved = session.approve();
  assert.equal(approved.ok, true);
  assert.deepEqual(approved.plan.drawOrder, ['pth_006', 'pth_001', 'pth_002', 'pth_004', 'pth_005', 'pth_003']);
  assert.deepEqual(approved.plan.drawOrder, corrected.drawOrder);
  assert.equal(approved.plan.revision, 2);
  assert.deepEqual(approved.plan.paths.find((p) => p.id === 'pth_001').points, [...corrected.paths.find((p) => p.id === 'pth_001').points]);
  assert.deepEqual(approved.plan.paths.find((p) => p.id === 'pth_001').points.slice(0, 2), [[60.5, 40.5], [60.5, 105.5]], 'the reversed outline now runs the other way round');
  assert.ok(Object.isFrozen(approved.plan) && Object.isFrozen(approved.plan.drawOrder) && Object.isFrozen(approved.plan.paths[0].points[0]));
  // The stored proposal is never rewritten, and still is not approved.
  assert.ok(readFileSync(join(out, 'proposal.json')).equals(proposalBytes));
  assert.equal(JSON.parse(proposalBytes).approved, false);
  assert.deepEqual(session.original.drawOrder, ['pth_001', 'pth_002', 'pth_004', 'pth_005', 'pth_003', 'pth_006'], 'the proposal as drawn is still available to compare');
});

test('a refused replacement blocks approval until the path is replaced properly or the animator keeps the old one', (t) => {
  const { session } = proposal(t);
  session.selectObject('lyr_source');
  resolveAll(session);
  assert.equal(session.view().proposal.approval.allowed, true);
  const last = session.scene;

  const bad = session.replacePath('pth_002', { points: [[5, 5], [5, 5]] });
  assert.equal(bad.ok, false);
  assert.equal(session.scene, last, 'the last valid state is kept');
  const blocked = session.approve();
  assert.equal(blocked.ok, false);
  assert.deepEqual(ids(blocked.errors), ['approve.replacement-refused']);
  assert.match(blocked.errors[0].message, /"pth_002" was refused.*still in place.*keep the existing path/);
  assert.equal(session.approvedPlan, null);

  // A good replacement settles it...
  assert.equal(session.replacePath('pth_002', { points: [[260.5, 112.5], [260.5, 100.5], [200.5, 100.5], [200.5, 138.5], [225.5, 138.5]] }).ok, true);
  assert.equal(session.view().proposal.paths.find((p) => p.id === 'pth_002').replacementRefused, null);

  // ...and so does an explicit choice to keep the proposal's path.
  assert.equal(session.replacePath('pth_003', { points: [[1, 1]] }).ok, false);
  assert.equal(session.keepExistingPath('pth_003').ok, true);
  assert.equal(session.keepExistingPath('pth_003').errors[0].code, 'edit.nothing-to-keep');
  assert.equal(session.view().proposal.paths.find((p) => p.id === 'pth_003').replacementRefused, null);
  resolveAll(session); // the replacement of pth_002 reopened its flags
  assert.equal(session.approve().ok, true);
});

test('replacing a path a review flag touches reopens that flag: what was reviewed was the old shape', (t) => {
  const { session } = proposal(t);
  session.selectObject('lyr_source');
  resolveAll(session);
  assert.equal(session.view().proposal.unresolved, 0);

  const done = session.replacePath('pth_005', { points: [[260.5, 112.5], [285.5, 112.5], [285.5, 147.5], [225.5, 147.5], [225.5, 138.5]] });
  assert.equal(done.ok, true);
  assert.deepEqual(done.reopenedRegions, ['rev_001', 'rev_002']);
  assert.equal(session.view().proposal.unresolved, 2);
  assert.equal(session.approve().ok, false);

  // Reverse reopens regions that path touches (decision 0025); move does not.
  resolveAll(session);
  const reversed = session.reversePath('pth_005');
  assert.deepEqual(reversed.reopenedRegions, ['rev_001', 'rev_002']);
  assert.equal(session.view().proposal.unresolved, 2);
  resolveAll(session);
  session.movePath('pth_005', 0);
  assert.equal(session.view().proposal.unresolved, 0);
  assert.equal(session.approve().ok, true);
});

test('every edit works on the selected object only, and a refused edit leaves the scene as it was', () => {
  const editor = preparedEditor();
  const start = editor.scene;
  const refuse = (result, code, message) => {
    assert.equal(result.ok, false);
    assert.equal(result.errors[0].code, code);
    assert.match(result.errors[0].message, message);
    assert.equal(editor.scene, start, 'unchanged');
    assert.equal(editor.revision, 0);
  };

  refuse(editor.reorder(['pth_laptop_base', 'pth_laptop_screen']), 'edit.no-selection', /Select an object.*lyr_desk, lyr_laptop, lyr_cards/);
  refuse(editor.select('lyr_nothing'), 'edit.unknown-object', /no object "lyr_nothing"/);
  assert.equal(editor.select('lyr_laptop').ok, true);
  refuse(editor.reversePath('pth_desk_edge'), 'edit.outside-selection', /belongs to "Desk".*Select "lyr_desk"/);
  refuse(editor.replacePath('pth_card_a_fill', { points: [[1, 1], [9, 9]] }), 'edit.outside-selection', /belongs to "Loose cards"/);
  refuse(editor.movePath('pth_nothing', 0), 'edit.unknown-path', /no path "pth_nothing"/);
  refuse(editor.movePath('pth_laptop_base', 2), 'edit.position-out-of-range', /has 2 paths.*0 \(drawn first\) to 1/);
  refuse(editor.movePath('pth_laptop_base', 0.5), 'edit.position-out-of-range', /whole number/);
  refuse(editor.reorder(['pth_laptop_base']), 'edit.missing-path', /"pth_laptop_screen" is missing/);
  refuse(editor.reorder(['pth_laptop_base', 'pth_laptop_base', 'pth_laptop_screen']), 'edit.duplicate-path', /more than once/);
  refuse(editor.reorder(['pth_laptop_base', 'pth_laptop_screen', 'pth_desk_edge']), 'edit.outside-object', /belongs to "Desk", not "Laptop"/);
  refuse(editor.reorder(['pth_laptop_base', 'pth_made_up', 'pth_laptop_screen']), 'edit.unknown-path', /not a path in this scene/);
  refuse(editor.reorder('pth_laptop_base'), 'edit.invalid-order', /list of the path ids/);
  assert.equal(editor.view().notice.errors[0].code, 'edit.invalid-order');
  // The next accepted edit clears the notice.
  assert.equal(editor.reversePath('pth_laptop_base').ok, true);
  assert.equal(editor.view().notice, null);
});

test('an edit with no proposal open says so and changes nothing', () => {
  const session = new ProposalSession();
  for (const result of [session.selectObject('lyr_source'), session.reorder([]), session.movePath('a', 0), session.reversePath('a'), session.replacePath('a', { points: [] })]) {
    assert.equal(result.ok, false);
    assert.equal(result.errors[0].code, 'edit.no-proposal');
  }
  assert.equal(session.scene, null);
  assert.equal(session.keepExistingPath('a').ok, false);
  assert.equal(session.approve().errors[0].code, 'approve.no-proposal');
});

test('opening a different proposal clears pending edit state, and a failed open keeps the corrections', (t) => {
  const { session, dir, out } = proposal(t);
  session.selectObject('lyr_source');
  session.movePath('pth_006', 0);
  session.replacePath('pth_001', { points: [[1, 1]] });
  const scene = session.scene;
  assert.equal(session.open(join(dir, 'missing')).ok, false);
  assert.equal(session.scene, scene, 'a failed open leaves the corrected scene alone');
  assert.equal(session.view().proposal.paths.find((p) => p.id === 'pth_001').replacementRefused !== null, true);

  // Reopening the same folder restores saved corrections (decision 0025).
  assert.equal(session.open(out).ok, true);
  assert.deepEqual(session.scene.drawOrder[0], 'pth_006', 'saved move comes back');
  assert.equal(session.view().proposal.paths.find((p) => p.id === 'pth_001').replacementRefused, null, 'refused replacements are session-only');

  // A different proposal folder starts clean.
  const other = join(dir, 'other');
  assert.equal(session.propose({ sourcePath: LINE_ART, outDir: other }).ok, true);
  assert.deepEqual(session.scene.drawOrder, session.original.drawOrder);
  assert.equal(session.view().proposal.approval.blockers.every((b) => b.code === 'approve.unresolved-review'), true);
});

// ---- The preview follows the corrections ----

test('the preview shows each accepted edit at the frame the animator is looking at, and a refused edit leaves it alone', () => {
  const editor = preparedEditor();
  const player = new ScenePlayer(editor);
  player.seek(100);
  const timelineBefore = player.timeline;
  const shotBefore = sha(player.render());

  editor.select('lyr_laptop');
  editor.movePath('pth_laptop_base', 0);
  assert.notEqual(player.timeline, timelineBefore, 'the preview is re-timed for the new order');
  assert.equal(player.frame, 100, 'the playhead stays where it was');
  assert.deepEqual(player.timeline.strokes.map((s) => s.pathId), editor.scene.drawOrder);
  const shotAfter = sha(player.render());
  assert.notEqual(shotAfter, shotBefore);

  // A refused edit changes neither the drawing nor the playhead.
  assert.equal(editor.replacePath('pth_laptop_base', { points: [[900, 1], [1, 1]] }).ok, false);
  assert.equal(player.frame, 100);
  assert.equal(sha(player.render()), shotAfter);

  // A correction that shortens the scene holds the playhead at the new last frame.
  editor.select('lyr_desk');
  player.seek(player.timeline.durationFrames);
  editor.replacePath('pth_desk_edge', { points: [[10, 140], [14, 140]] });
  assert.equal(player.frame, player.timeline.durationFrames);
  assert.ok(player.timeline.durationFrames < timelineBefore.durationFrames);
  assert.equal(player.playing, false);
});

test('a correction that is as long as the original keeps playing, and a different scene still resets the player', () => {
  const editor = preparedEditor();
  const player = new ScenePlayer(editor);
  player.play();
  player.advance(600);
  editor.select('lyr_laptop');
  editor.reversePath('pth_laptop_base');
  assert.equal(player.playing, true, 'playback carries on through an edit');
  assert.equal(player.view().ticks, 600);

  const session = new SceneSession();
  session.open(PREPARED);
  const other = new ScenePlayer(session);
  other.seek(50);
  session.open(PREPARED);
  assert.equal(other.frame, 0, 'opening a scene afresh still starts at its first frame');
});

// ---- Command line ----

test('the command line applies a script, shows before and after, and stops at the first refused edit', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'strokes-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = join(dir, 'edits.json');
  const run = (folder, edits, ...extra) => {
    writeFileSync(script, JSON.stringify(edits));
    return spawnSync(process.execPath, [join(repo, 'scripts', 'edit-strokes.mjs'), folder, '--edits', script, ...extra], { encoding: 'utf8' });
  };

  const good = run(PREPARED, { object: 'lyr_laptop', ops: [{ op: 'move', path: 'pth_laptop_base', to: 0 }, { op: 'reverse', path: 'pth_laptop_screen' }] }, '--frame', '174', '--out-dir', join(dir, 'frames'));
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /Draw order after: {2}pth_desk_edge, pth_laptop_base, pth_laptop_screen/);
  assert.match(good.stdout, /unchanged by stroke-order edits: confirmed/);
  assert.ok(existsSync(join(dir, 'frames', 'before-frame-174.png')) && existsSync(join(dir, 'frames', 'after-frame-174.png')));
  assert.notDeepEqual(readFileSync(join(dir, 'frames', 'before-frame-174.png')), readFileSync(join(dir, 'frames', 'after-frame-174.png')));

  const refused = run(PREPARED, { object: 'lyr_laptop', ops: [{ op: 'reverse', path: 'pth_laptop_base' }, { op: 'reverse', path: 'pth_desk_edge' }, { op: 'reverse', path: 'pth_laptop_screen' }] });
  assert.equal(refused.status, 1);
  assert.match(refused.stdout, /Step 1 \(reverse\): ok/);
  assert.match(refused.stdout, /Step 2 \(reverse\) was refused; the scene stays as it was after step 1/);
  assert.doesNotMatch(refused.stdout, /Step 3/);
  assert.match(refused.stderr, /\[edit\.outside-selection\].*belongs to "Desk"/);

  const unknown = run(PREPARED, { object: 'lyr_laptop', ops: [{ op: 'explode' }] });
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /Unknown operation "explode"/);
  assert.equal(run(PREPARED, { object: 'lyr_laptop', ops: [{ op: 'approve' }] }).status, 1, 'a prepared scene has nothing to approve');
});

test('the command line corrects a path proposal, lists open flags, and approves once they are resolved', (t) => {
  const { out, dir } = proposal(t);
  const script = join(dir, 'edits.json');
  const run = (edits) => {
    writeFileSync(script, JSON.stringify(edits));
    return spawnSync(process.execPath, [join(repo, 'scripts', 'edit-strokes.mjs'), out, '--edits', script], { encoding: 'utf8' });
  };
  const blocked = run({ object: 'lyr_source', ops: [{ op: 'move', path: 'pth_006', to: 0 }, { op: 'approve' }] });
  assert.equal(blocked.status, 1);
  assert.match(blocked.stdout, /Unresolved review flags: 2/);
  assert.match(blocked.stderr, /\[approve\.unresolved-review\]/);

  const approved = run({ object: 'lyr_source', ops: [{ op: 'move', path: 'pth_006', to: 0 }, { op: 'resolve', region: 'rev_001', note: 'ok' }, { op: 'resolve', region: 'rev_002', note: 'ok' }, { op: 'approve' }] });
  assert.equal(approved.status, 0, approved.stderr);
  assert.match(approved.stdout, /Approval: APPROVED/);
  assert.match(approved.stdout, /Draw order after: {2}pth_006, pth_001/);
  assert.equal(JSON.parse(readFileSync(join(out, 'proposal.json'), 'utf8')).approved, false, 'the folder is only read');
});
