import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { resolvePlan, validatePlan } from './index.js';

// C065: a production plan is checked in full before the produce command runs
// any step. An unknown field is refused, each scene has exactly one cue form,
// and object settings are typed.

const valid = () => ({
  schemaVersion: 1,
  id: 'week1_full',
  name: 'Week 1, full video',
  psd: 'art/week1.psd',
  cells: 'art/cells',
  components: 'art/components',
  narration: 'audio/narration.wav',
  words: 'audio/words.json',
  hand: 'art/hand-right-marker-arm.png',
  scenes: [
    { id: '003', cueTicks: 0, objects: { '02-head': { word: 1, character: true }, '07-laptop': { reveal: { mode: 'wipe', direction: 'left-to-right' } } } },
    { id: '004', cueWord: 17 },
  ],
});

/** @param {ReturnType<typeof validatePlan>} r */
const codes = (r) => (r.ok ? [] : r.errors.map((e) => e.code));
/** @param {ReturnType<typeof validatePlan>} r */
const paths = (r) => (r.ok ? [] : r.errors.map((e) => e.path));

test('a complete plan is accepted as written', () => {
  const r = validatePlan(valid());
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.ok && r.plan.scenes.map((s) => s.id), ['003', '004']);
});

test('an unknown field is refused at any level, and the error names it', () => {
  const top = validatePlan({ ...valid(), approvedCut: 'week1.mp4' });
  assert.deepEqual(codes(top), ['plan.unknown-field']);
  assert.deepEqual(paths(top), ['/approvedCut']);
  assert.match(!top.ok ? top.errors[0].message : '', /"approvedCut" is not a production plan field/);

  const plan = valid();
  plan.scenes[0] = { ...plan.scenes[0], approvedStartFrame: 104 };
  assert.deepEqual(paths(validatePlan(plan)), ['/scenes/0/approvedStartFrame']);

  const obj = valid();
  obj.scenes[0].objects['02-head'] = { word: 1, startFrame: 104 };
  assert.deepEqual(paths(validatePlan(obj)), ['/scenes/0/objects/02-head/startFrame']);

  const rev = valid();
  rev.scenes[0].objects['07-laptop'] = { reveal: { mode: 'wipe', durationTicks: 300 } };
  assert.deepEqual(paths(validatePlan(rev)), ['/scenes/0/objects/07-laptop/reveal/durationTicks']);
});

test('each scene takes exactly one of the three cue forms', () => {
  for (const form of [{ cueTicks: 0 }, { cueWord: 3 }, { phrase: 'The work outgrew the tools' }]) {
    const plan = valid();
    plan.scenes = [{ id: '003', ...form }];
    assert.equal(validatePlan(plan).ok, true, JSON.stringify(form));
  }
  const none = valid();
  none.scenes = [{ id: '003' }];
  assert.deepEqual(codes(validatePlan(none)), ['plan.cue-form']);
  const two = valid();
  two.scenes = [{ id: '003', cueTicks: 0, cueWord: 1 }];
  const r = validatePlan(two);
  assert.deepEqual(codes(r), ['plan.cue-form']);
  assert.match(!r.ok ? r.errors[0].message : '', /it has cueWord and cueTicks/);
});

test('a phrase needs at least three words, and a null word keeps an object untied (decision 0047)', () => {
  const short = valid();
  short.scenes = [{ id: '003', phrase: 'The — work' }];
  const r = validatePlan(short);
  assert.deepEqual(codes(r), ['plan.phrase-short']);
  assert.deepEqual(paths(r), ['/scenes/0/phrase']);
  const three = valid();
  three.scenes = [{ id: '003', phrase: 'The work, outgrew' }];
  assert.equal(validatePlan(three).ok, true);

  const untied = valid();
  untied.scenes[0].objects['30-whiteboard'] = { word: null };
  assert.equal(validatePlan(untied).ok, true);
});

test('a closing scene with "phrase": null is accepted only as the last scene, never the first (decision 0048)', () => {
  // Regression caught: a wordless scene placed where the after-narration rule
  // cannot hold (first, only, or between narrated scenes) slipping through.
  const plan = valid();
  plan.scenes = [{ id: '006', phrase: 'A prototype proves the idea works' }, { id: '007', phrase: null, objects: { '20-circles': { reveal: { mode: 'fade' } } } }];
  assert.equal(validatePlan(plan).ok, true);

  const notLast = valid();
  notLast.scenes = [{ id: '005', phrase: 'On first run, every new task' }, { id: '007', phrase: null }, { id: '006', phrase: 'A prototype proves the idea works' }];
  const r = validatePlan(notLast);
  assert.deepEqual(codes(r), ['plan.no-words-position']);
  assert.deepEqual(paths(r), ['/scenes/1/phrase']);
  assert.match(!r.ok ? r.errors[0].message : '', /Scene 007 .*only the plan's last scene/);

  const twoInARow = valid();
  twoInARow.scenes = [{ id: '005', phrase: 'On first run, every new task' }, { id: '006', phrase: null }, { id: '007', phrase: null }];
  assert.deepEqual(paths(validatePlan(twoInARow)), ['/scenes/1/phrase']);

  const only = valid();
  only.scenes = [{ id: '007', phrase: null }];
  const o = validatePlan(only);
  assert.deepEqual(codes(o), ['plan.no-words-position']);
  assert.match(!o.ok ? o.errors[0].message : '', /first scene/);

  // Unchanged: a scene with no cue form, or null beside another form, is still a cue-form refusal.
  const none = valid();
  none.scenes = [{ id: '006', phrase: 'A prototype proves the idea works' }, { id: '007' }];
  assert.deepEqual(codes(validatePlan(none)), ['plan.cue-form']);
  const both = valid();
  both.scenes = [{ id: '006', phrase: 'A prototype proves the idea works' }, { id: '007', phrase: null, cueTicks: 37980 }];
  assert.deepEqual(codes(validatePlan(both)), ['plan.cue-form']);
});

test('cue values, scene ids and object settings are typed', () => {
  const bad = valid();
  bad.scenes = [
    { id: '3', cueTicks: -1 },
    { id: '004', cueWord: 1.5 },
    { id: '004', cueTicks: 0 },
    { id: '005', cueTicks: 0, objects: { '01-head': { word: 'The', character: 'yes', reveal: { mode: 'slide' } } } },
  ];
  assert.deepEqual(codes(validatePlan(bad)).sort(), [
    'plan.cue-ticks', 'plan.cue-word', 'plan.object-character', 'plan.object-word', 'plan.reveal-mode', 'plan.scene-duplicate', 'plan.scene-id',
  ]);
  assert.deepEqual(codes(validatePlan({ ...valid(), scenes: [] })), ['plan.scenes']);
  assert.deepEqual(codes(validatePlan({ ...valid(), schemaVersion: 2 })), ['plan.schema-version']);
  assert.deepEqual(codes(validatePlan({ ...valid(), id: 'Week 1' })), ['plan.id']);
  const noNarration = valid();
  delete noNarration.narration;
  assert.deepEqual(codes(validatePlan(noNarration)), ['plan.path-missing']);
  assert.deepEqual(codes(validatePlan([])), ['plan.not-object']);
});

test('relative paths resolve against the plan file\'s folder, and absolute paths are kept', () => {
  const planPath = join('projects', 'week1', 'plan.json');
  const plan = valid();
  plan.hand = resolve('elsewhere', 'hand.png');
  const r = resolvePlan(plan, planPath);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.paths.psd, resolve('projects', 'week1', 'art', 'week1.psd'));
  assert.equal(r.paths.narration, resolve('projects', 'week1', 'audio', 'narration.wav'));
  assert.equal(r.paths.hand, resolve('elsewhere', 'hand.png'));
  const bare = valid();
  delete bare.components;
  delete bare.words;
  delete bare.hand;
  const b = resolvePlan(bare, planPath);
  assert.equal(b.ok && b.paths.components, null);
  assert.equal(b.ok && b.paths.words, null);
  assert.equal(b.ok && b.paths.hand, null);
});
