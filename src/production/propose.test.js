import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CUE_LEAD_FRAMES,
  formatProposal,
  layersInDrawOrder,
  matchPhrase,
  phraseTokens,
  proposeTimings,
  spokenWords,
} from './index.js';

// C067: scene cues and object words proposed from the narration by decision
// 0047. These tests use the excerpt's 60 transcribed words (scenes 003-005),
// the same words C055 and C066 used.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const EXCERPT = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'excerpt-words', 'words.json'), 'utf8'));
/** The project stores word times as ticks at 600 per second. */
const WORDS = EXCERPT.words.map((/** @type {{ text: string, startSeconds: number, endSeconds: number }} */ w) => ({
  text: w.text,
  startTicks: Math.round(w.startSeconds * 600),
  endTicks: Math.round(w.endSeconds * 600),
}));

const PHRASES = {
  '003': 'The work outgrew the tools',
  '004': 'So, I built my way out',
  '005': 'The problem was neither one',
};
// Layer names per scene, in draw order (as the assembled scenes give them).
const LAYERS = {
  '003': ['30-whiteboard', '20-shelf-plant-mug', '10-chair-desk', '07-laptop', '06-screen-windows', '05-arms-hands', '04-torso', '02-head'],
  '004': ['31-window-plant-stack', '30-calendar-plant-files', '20-whiteboard', '10-chair-desk-laptop', '04-legs', '03-torso', '02-arm-mug', '01-head'],
  '005': ['40-whiteboard', '30-calendar-plant-files', '20-window-stacks', '13-desk-cards', '12-desk', '11-laptop', '10-chair', '03-torso', '02-arms-mug', '01-head'],
};
const WIPE = { reveal: { mode: 'wipe', direction: 'left-to-right' } };

/** @param {Record<string, Record<string, unknown>>} [extra] per-scene overrides */
function phrasePlan(extra = {}) {
  return {
    schemaVersion: 1,
    id: 'excerpt',
    name: 'Excerpt',
    psd: 'a.psd',
    cells: 'cells',
    narration: 'vo.wav',
    scenes: Object.entries(PHRASES).map(([id, phrase]) => ({
      id,
      phrase,
      objects: { [LAYERS[/** @type {'003'} */ (id)][0]]: WIPE },
      ...(extra[id] ?? {}),
    })),
  };
}
const SCENES = Object.entries(LAYERS).map(([id, names]) => ({ id, layers: names.map((name) => ({ id: `lyr_${id}_${name}`, name })) }));

/** @param {ReturnType<typeof phrasePlan>} plan */
function propose(plan) {
  return proposeTimings({ plan: /** @type {any} */ (plan), words: WORDS, scenes: SCENES, wordsSha256: 'w'.repeat(64) });
}

/** JSON paths at which two values differ. @param {unknown} a @param {unknown} b @returns {string[]} */
function diffPaths(a, b, at = '') {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return [at];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].flatMap((k) => diffPaths(/** @type {any} */ (a)[k], /** @type {any} */ (b)[k], `${at}/${k}`));
}

test('a phrase sets its scene cue by decision 0047', () => {
  // Computed here from the words alone: the phrase's first word by plain
  // search, then 21 frames before it, rounded down; the first scene at 0.
  // Decision 0069 does not pull the cue forward to the previous word's end.
  const clean = (/** @type {string} */ t) => t.toLowerCase().replace(/[^a-z0-9']/g, '');
  let after = -1;
  const expected = Object.values(PHRASES).map((phrase, sceneIndex) => {
    const want = phrase.split(' ').map(clean);
    let start = -1;
    for (let i = after + 1; i < WORDS.length && start < 0; i++) {
      if (want.every((t, k) => clean(WORDS[i + k]?.text ?? '') === t)) start = i;
    }
    after = start;
    const frame = sceneIndex === 0 ? 0 : Math.floor(WORDS[start].startTicks / 20 - CUE_LEAD_FRAMES);
    return { start, frame };
  });

  const r = propose(phrasePlan());
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  if (!r.ok) return;
  const scenes = r.proposal.scenes;
  assert.deepEqual(scenes.map((s) => s.openingWord?.index), expected.map((e) => e.start));
  assert.deepEqual(scenes.map((s) => s.cue.frame), expected.map((e) => e.frame));
  // Cue E recorded 0 / 402 / 738 (15 frames before). Decision 0069 moves the
  // later cues six frames earlier, to 21 frames before the same words.
  assert.equal(r.proposal.schemaVersion, 2);
  assert.equal(r.proposal.cueRule, '0069');
  assert.deepEqual(scenes.map((s) => s.openingWord?.index), [1, 17, 41]);
  assert.deepEqual(scenes.map((s) => s.cue.frame), [0, 396, 732]);
  assert.deepEqual(scenes.map((s) => s.cue.ticks), [0, 396 * 20, 732 * 20]);
  assert.deepEqual(scenes.map((s) => s.cue.step), ['first-scene', 'lead', 'lead']);
  assert.ok(scenes.every((s) => s.cue.set === 'rule' && s.cue.setByHand === false));
  assert.equal(CUE_LEAD_FRAMES, 21);

  assert.deepEqual(scenes[1].phrase, { text: PHRASES['004'], wordIndexes: [17, 18, 19, 20, 21, 22], matchedWords: 6, of: 6 });
  assert.deepEqual(scenes[1].openingWord, { index: 17, text: 'So', startFrame: 417.6 });
  assert.equal(scenes[1].cue.openingStartFrame, 417.6);
  assert.equal(scenes[1].cue.previousEndFrame, WORDS[15].endTicks / 20);
});

test('objects without a word get one by decision 0047 in draw order', () => {
  const r = propose(phrasePlan());
  assert.equal(r.ok, true);
  if (!r.ok) return;
  for (const s of r.proposal.scenes) {
    // Every layer is listed, in draw order, on the scene's opening word; the wipe too.
    assert.deepEqual(s.objects.map((o) => o.layer), LAYERS[/** @type {'003'} */ (s.id)]);
    for (const o of s.objects) {
      assert.equal(o.set, 'rule', `${s.id} ${o.layer}`);
      assert.equal(o.word, s.openingWord?.index);
      assert.equal(o.text, s.openingWord?.text);
      assert.equal(o.startFrame, s.openingWord?.startFrame);
    }
  }

  // Draw order: each layer at its first path in the scene's draw order, then
  // layers without paths in stacking order.
  const order = layersInDrawOrder({
    layers: [{ id: 'a', name: '01-a' }, { id: 'b', name: '02-b' }, { id: 'c', name: '03-c' }],
    paths: [{ id: 'p1', layerId: 'c' }, { id: 'p2', layerId: 'a' }, { id: 'p3', layerId: 'c' }],
    drawOrder: ['p1', 'p2', 'p3'],
  });
  assert.deepEqual(order.map((l) => l.name), ['03-c', '01-a', '02-b']);

  // A scene whose hand-set cue has no spoken word after it leaves its objects untied.
  const late = proposeTimings({
    plan: /** @type {any} */ ({ ...phrasePlan(), scenes: [{ id: '003', cueTicks: WORDS.at(-1).endTicks + 20 }] }),
    words: WORDS,
    scenes: SCENES,
  });
  assert.equal(late.ok, true);
  if (late.ok) {
    assert.equal(late.proposal.scenes[0].openingWord, null);
    assert.ok(late.proposal.scenes[0].objects.every((o) => o.word === null && o.set === 'rule' && /no spoken word/.test(o.note ?? '')));
  }
});

test('a missing or ambiguous phrase is refused with candidates', () => {
  // Missing: the first word matches but only 3 of 6 words are in place (4 needed).
  const missing = propose(phrasePlan({ '004': { phrase: 'So we bought our way out' } }));
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.deepEqual(missing.errors.map((e) => [e.code, e.path]), [['phrase.not-found', '/scenes/1/phrase']]);
    assert.equal(missing.errors[0].candidates?.[0].index, 17);
    assert.match(missing.errors[0].message, /Scene 004: the phrase "So we bought our way out" is not in the narration after scene 003's opening word 1 \("The"\)\. A match needs its first word exact and 4 of its 6 words in place\. Best positions: word 17 "So I built my way out\." \(3 of 6 words in place\)/);
  }

  // A transcription error is tolerated (5 of 6), but a different first word is not.
  const typo = propose(phrasePlan({ '004': { phrase: 'So I bilt my way out' } }));
  assert.equal(typo.ok && typo.proposal.scenes[1].openingWord?.index, 17);
  assert.equal(typo.ok && typo.proposal.scenes[1].phrase?.matchedWords, 5);
  const first = propose(phrasePlan({ '004': { phrase: 'Then I built my way out' } }));
  assert.equal(first.ok, false);
  if (!first.ok) assert.match(first.errors[0].message, /word 17 "So I built my way out\." \(5 of 6 words in place, first word differs\)/);

  // Out of order: a phrase that matches only before the previous scene's opening word.
  const plan = phrasePlan({ '003': { phrase: 'So I built my way' }, '004': { phrase: 'The work outgrew the tools' } });
  const order = propose(plan);
  assert.equal(order.ok, false);
  if (!order.ok) {
    assert.deepEqual(order.errors.map((e) => e.code), ['phrase.out-of-order']);
    assert.match(order.errors[0].message, /Scene 004: the phrase "The work outgrew the tools" matches only at or before scene 003's opening word 17 \("So"\), so it is out of order\. Best positions: word 1 "The work outgrew the tools," \(5 of 5 words in place, at or before scene 003's opening word 17 \("So"\)\)/);
  }

  // Every refused scene is reported together.
  const both = propose(phrasePlan({ '004': { phrase: 'Nobody said this here' }, '005': { phrase: 'Nor this either then' } }));
  assert.deepEqual(both.ok ? [] : both.errors.map((e) => e.path), ['/scenes/1/phrase', '/scenes/2/phrase']);

  // Decision 0047 never calls a phrase ambiguous: the earliest match after the
  // previous scene's opening word wins. "the tab and" matches at word 48
  // ("the other, and", 2 of 3) and again at 54 ("the tab. Great", 2 of 3).
  const spoken = spokenWords(WORDS);
  const tokens = phraseTokens('the tab and');
  const at48 = matchPhrase(spoken, tokens, 41);
  assert.equal(at48.ok && at48.start, 48);
  const at54 = matchPhrase(spoken, tokens, 48);
  assert.equal(at54.ok && at54.start, 54);
  const four = proposeTimings({
    plan: /** @type {any} */ ({ ...phrasePlan(), scenes: [...phrasePlan().scenes, { id: '006', phrase: 'the tab and' }] }),
    words: WORDS,
    scenes: SCENES,
  });
  assert.equal(four.ok && four.proposal.scenes[3].openingWord?.index, 48);
});

test('a plan value overrides the proposal for that item only', () => {
  const base = propose(phrasePlan());
  assert.equal(base.ok, true);
  if (!base.ok) return;
  // The same plan and words give the same bytes.
  const again = propose(phrasePlan());
  assert.equal(JSON.stringify(again.ok && again.proposal, null, 2), JSON.stringify(base.proposal, null, 2));

  // A word, or "untied", on one object changes only that object.
  const words = propose(phrasePlan({ '004': { objects: { '20-whiteboard': { ...WIPE, word: 39 }, '01-head': { word: null } } } }));
  assert.equal(words.ok, true);
  if (!words.ok) return;
  assert.deepEqual(diffPaths(base.proposal, words.proposal).sort(), [
    // 31-window-plant-stack lost its wipe in this plan, which the proposal does not record.
    '/scenes/1/objects/2/set', '/scenes/1/objects/2/startFrame', '/scenes/1/objects/2/text', '/scenes/1/objects/2/word',
    '/scenes/1/objects/7/note', '/scenes/1/objects/7/set', '/scenes/1/objects/7/startFrame', '/scenes/1/objects/7/text', '/scenes/1/objects/7/word',
  ]);
  assert.deepEqual(words.proposal.scenes[1].objects[2], { layer: '20-whiteboard', word: 39, text: 'worked.', startFrame: WORDS[39].startTicks / 20, set: 'plan' });
  assert.deepEqual(words.proposal.scenes[1].objects[7], { layer: '01-head', word: null, text: null, startFrame: null, set: 'plan', note: 'untied in the plan' });

  // A cueWord changes that scene's cue, its opening word and its rule-set
  // objects, and nothing in the other scenes.
  const cueWord = propose(phrasePlan({ '004': { phrase: undefined, cueWord: 18 } }));
  assert.equal(cueWord.ok, true);
  if (!cueWord.ok) return;
  const changed = diffPaths(base.proposal, cueWord.proposal);
  assert.ok(changed.length > 0 && changed.every((p) => p.startsWith('/scenes/1/')), changed.join(', '));
  const s004 = cueWord.proposal.scenes[1];
  assert.deepEqual(s004.cue, { ticks: WORDS[18].startTicks, frame: WORDS[18].startTicks / 20, set: 'plan', step: 'cueWord', setByHand: false });
  assert.equal(s004.phrase, null);
  assert.ok(s004.objects.every((o) => o.word === 18 && o.set === 'rule'));

  // A cueTicks is set by hand; the opening word is the first spoken word at or
  // after it (still "So" here), so only the cue and the phrase change.
  const ticks = propose(phrasePlan({ '004': { phrase: undefined, cueTicks: 405 * 20 } }));
  assert.equal(ticks.ok, true);
  if (!ticks.ok) return;
  assert.deepEqual(diffPaths(base.proposal, ticks.proposal).sort(), [
    '/scenes/1/cue/frame', '/scenes/1/cue/openingStartFrame', '/scenes/1/cue/previousEndFrame', '/scenes/1/cue/setByHand',
    '/scenes/1/cue/step', '/scenes/1/cue/set', '/scenes/1/cue/ticks', '/scenes/1/phrase',
  ].sort());
  assert.deepEqual(ticks.proposal.scenes[1].cue, { ticks: 8100, frame: 405, set: 'plan', step: 'cueTicks', setByHand: true });
});

test('the proposal prints as a short table naming what set each cue', () => {
  const r = propose(phrasePlan({ '004': { cueTicks: 8100, phrase: undefined, objects: { '01-head': { word: null }, '03-torso': { word: 17 } } } }));
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const lines = formatProposal(r.proposal);
  assert.match(lines[0], /decision 0047; values in the plan win/);
  assert.match(lines[1], /^ {2}scene +cue frame +cue set by +opening word +phrase +objects by the rule$/);
  assert.match(lines[2], /^ {2}003 +0 +rule: first scene, at 0 +1 "The" \(frame 142\.8\) +5 of 5 words +8 on word 1$/);
  assert.match(lines[3], /^ {2}004 +405 +plan: cueTicks, set by hand +17 "So" \(frame 417\.6\) +6 on word 17$/);
  assert.match(lines[4], /^ {2}005 +732 +rule: 21 frames before the opening word \(decision 0069\) +41 "The" \(frame 753\.6\) +5 of 5 words +10 on word 41$/);
  assert.equal(lines[5], '  004 objects set in the plan: 03-torso word 17, 01-head untied');
});

// C071: a closing scene with no words of its own (decision 0048). The excerpt's
// last spoken word is "tasks.", ending at 32.68 s.
const CLOSING_LAYERS = ['30-whiteboard-chair', '20-circles'];
const CLOSING_SCENES = [...SCENES, { id: '007', layers: CLOSING_LAYERS.map((name) => ({ id: `lyr_007_${name}`, name })) }];

/**
 * The phrase plan with a closing scene 007 after 005.
 * @param {Record<string, unknown>} [closing] the closing scene's fields
 * @param {Record<string, Record<string, unknown>>} [extra] per-scene overrides
 */
function closingPlan(closing = {}, extra = {}) {
  const plan = phrasePlan(extra);
  return { ...plan, scenes: [...plan.scenes, { id: '007', phrase: null, ...closing }] };
}
/**
 * @param {ReturnType<typeof closingPlan>} plan
 * @param {{ words?: typeof WORDS, narrationTicks?: number | null }} [opts]
 */
function proposeClosing(plan, opts = {}) {
  return proposeTimings({
    plan: /** @type {any} */ (plan),
    words: opts.words ?? WORDS,
    scenes: CLOSING_SCENES,
    wordsSha256: 'w'.repeat(64),
    narrationTicks: opts.narrationTicks === undefined ? 19722 : opts.narrationTicks,
  });
}

test('a last scene with phrase null starts when the last spoken word ends, by the rule and not by hand (decision 0048)', () => {
  // Regression caught: a wordless closing scene taking a hand-set cue, a cue
  // inside the last word, or tying its objects to the previous scene's words.
  // Computed here from the words alone: the end of the last word that is not
  // a [marker], in frames, rounded down.
  const lastSpoken = WORDS.filter((w) => !/^\[.*\]$/.test(w.text)).at(-1);
  const endFrame = /** @type {{ endTicks: number }} */ (lastSpoken).endTicks / 20;
  assert.equal(endFrame, 980.4, 'the excerpt ends on "tasks." at 32.68 s');

  const r = proposeClosing(closingPlan());
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  if (!r.ok) return;
  const closing = r.proposal.scenes[3];
  assert.deepEqual(closing.cue, {
    ticks: Math.floor(endFrame) * 20, frame: Math.floor(endFrame), set: 'rule', step: 'after-narration', setByHand: false, previousEndFrame: endFrame,
  });
  assert.equal(closing.phrase, null);
  assert.equal(closing.openingWord, null);
  assert.deepEqual(closing.objects, CLOSING_LAYERS.map((layer) => ({
    layer, word: null, text: null, startFrame: null, set: 'rule', note: 'untied: the scene has no words of its own',
  })));

  // The narrated scenes are exactly what they are without the closing scene.
  const base = propose(phrasePlan());
  assert.equal(base.ok, true);
  assert.deepEqual(r.proposal.scenes.slice(0, 3), base.ok ? base.proposal.scenes : null);

  // A word set in the plan for one of its objects is used as written.
  const tied = proposeClosing(closingPlan({ objects: { '20-circles': { word: 59 } } }));
  assert.equal(tied.ok, true);
  assert.deepEqual(tied.ok && tied.proposal.scenes[3].objects[1], { layer: '20-circles', word: 59, text: 'tasks.', startFrame: WORDS[59].startTicks / 20, set: 'plan' });

  // The table says what set the cue, in words.
  const lines = formatProposal(r.proposal);
  assert.match(lines[5], /^ {2}007 +980 +rule: after the last spoken word \(no words\) +none +2 untied \(no opening word\)$/);
});

test('markers after the last spoken word are skipped by the closing scene rule', () => {
  const withMusic = [...WORDS, { text: '[MUSIC]', startTicks: WORDS.at(-1).endTicks, endTicks: 19700 }];
  const plain = proposeClosing(closingPlan());
  const music = proposeClosing(closingPlan(), { words: withMusic });
  assert.equal(music.ok, true, JSON.stringify(music.ok ? null : music.errors));
  assert.deepEqual(music.ok && music.proposal.scenes[3].cue, plain.ok && plain.proposal.scenes[3].cue);
});

test('a closing scene with no time left, starting at or before the previous cue, or after no speech is refused', () => {
  // No time left: the narration ends where the closing scene would start.
  const noTime = proposeClosing(closingPlan(), { narrationTicks: 980 * 20 });
  assert.equal(noTime.ok, false);
  assert.deepEqual(!noTime.ok && noTime.errors.map((e) => [e.code, e.path]), [['cue.no-words-no-time', '/scenes/3/phrase']]);
  assert.match(!noTime.ok ? noTime.errors[0].message : '', /Scene 007 .*frame 980.*narration ends at frame 980/);
  // One frame left is allowed: the fit decides whether it is enough.
  assert.equal(proposeClosing(closingPlan(), { narrationTicks: 981 * 20 }).ok, true);

  // The previous scene's hand-set cue is at the closing scene's start.
  const order = proposeClosing(closingPlan({}, { '005': { phrase: undefined, cueTicks: 980 * 20 } }));
  assert.equal(order.ok, false);
  assert.deepEqual(!order.ok && order.errors.map((e) => e.code), ['cue.no-words-order']);
  assert.match(!order.ok ? order.errors[0].message : '', /Scene 007 .*not after scene 005's cue \(frame 980\)/);
  // One frame earlier, it is after the previous cue.
  assert.equal(proposeClosing(closingPlan({}, { '005': { phrase: undefined, cueTicks: 979 * 20 } })).ok, true);

  // A narration of markers only has no last spoken word.
  const markers = [{ text: '[MUSIC]', startTicks: 0, endTicks: 19000 }];
  const silent = proposeTimings({
    plan: /** @type {any} */ ({ ...closingPlan(), scenes: [{ id: '005', cueTicks: 0 }, { id: '007', phrase: null }] }),
    words: markers,
    scenes: CLOSING_SCENES,
    narrationTicks: 19722,
  });
  assert.equal(silent.ok, false);
  assert.deepEqual(!silent.ok && silent.errors.map((e) => e.code), ['cue.no-words-no-speech']);
});

// Decision 0069. Cue E held a cue at the previous spoken word's end. The new
// rule does not: it is 21 frames before the opening word, or it is refused.
test('a later scene is cued 21 frames before its word even when the previous word ends later', () => {
  const words = [
    { text: 'one', startTicks: 0, endTicks: 10 * 20 },
    { text: 'two', startTicks: 10 * 20, endTicks: 30 * 20 },
    { text: 'three', startTicks: 30 * 20, endTicks: 32 * 20 },
    { text: 'four', startTicks: 40 * 20, endTicks: 42 * 20 },
    { text: 'five', startTicks: 42 * 20, endTicks: 44 * 20 },
    { text: 'six', startTicks: 44 * 20, endTicks: 46 * 20 },
  ];
  const r = proposeTimings({
    plan: /** @type {any} */ ({
      schemaVersion: 1,
      id: 'lead',
      name: 'Lead',
      psd: 'a.psd',
      cells: 'cells',
      narration: 'vo.wav',
      scenes: [
        { id: '001', phrase: 'one two three' },
        { id: '002', phrase: 'four five six' },
      ],
    }),
    words,
    scenes: [
      { id: '001', layers: [] },
      { id: '002', layers: [] },
    ],
  });
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  if (!r.ok) return;
  assert.deepEqual(r.proposal.scenes[0].cue, {
    ticks: 0, frame: 0, set: 'rule', step: 'first-scene', setByHand: false,
  });
  // Cue E would have used frame 32, where "three" ends, because that is after
  // frame 19. The new rule stays at frame 19.
  assert.equal(r.proposal.scenes[1].cue.frame, 19);
  assert.equal(r.proposal.scenes[1].cue.step, 'lead');
  assert.equal(r.proposal.scenes[1].cue.setByHand, false);
  assert.equal(r.proposal.scenes[1].cue.previousEndFrame, 32);
  assert.equal(r.proposal.scenes[1].cue.openingStartFrame, 40);
});

test('a hand-set cue is kept and a cue that would not clear the previous scene is refused', () => {
  const words = [
    { text: 'early', startTicks: 10 * 20, endTicks: 12 * 20 },
    { text: 'words', startTicks: 12 * 20, endTicks: 14 * 20 },
    { text: 'here', startTicks: 14 * 20, endTicks: 16 * 20 },
    { text: 'mid', startTicks: 105 * 20, endTicks: 107 * 20 },
    { text: 'late', startTicks: 115 * 20, endTicks: 117 * 20 },
    { text: 'one', startTicks: 117 * 20, endTicks: 119 * 20 },
    { text: 'two', startTicks: 119 * 20, endTicks: 121 * 20 },
  ];
  const hand = proposeTimings({
    plan: /** @type {any} */ ({
      schemaVersion: 1,
      id: 'hand',
      name: 'Hand',
      psd: 'a.psd',
      cells: 'cells',
      narration: 'vo.wav',
      scenes: [{ id: '001', cueTicks: 100 * 20 }, { id: '002', cueWord: 4 }],
    }),
    words,
    scenes: [{ id: '001', layers: [] }, { id: '002', layers: [] }],
  });
  assert.equal(hand.ok, true, JSON.stringify(hand.ok ? null : hand.errors));
  if (!hand.ok) return;
  assert.equal(hand.proposal.scenes[0].cue.frame, 100);
  assert.equal(hand.proposal.scenes[0].cue.step, 'cueTicks');
  assert.equal(hand.proposal.scenes[0].cue.setByHand, true);
  assert.equal(hand.proposal.scenes[1].cue.step, 'cueWord');
  assert.equal(hand.proposal.scenes[1].cue.setByHand, false);
  assert.equal(hand.proposal.scenes[1].cue.ticks, words[4].startTicks);

  // Opening word at frame 115, so the 21-frame lead is frame 94, which is not
  // after the previous scene's cue at frame 100.
  const refused = proposeTimings({
    plan: /** @type {any} */ ({
      schemaVersion: 1,
      id: 'overlap',
      name: 'Overlap',
      psd: 'a.psd',
      cells: 'cells',
      narration: 'vo.wav',
      scenes: [{ id: '001', cueTicks: 100 * 20 }, { id: '002', phrase: 'late one two' }],
    }),
    words,
    scenes: [{ id: '001', layers: [] }, { id: '002', layers: [] }],
  });
  assert.equal(refused.ok, false);
  if (refused.ok) return;
  assert.deepEqual(refused.errors.map((e) => e.code), ['cue.not-after-previous']);
  assert.equal(refused.errors[0].path, '/scenes/1/phrase');
  assert.match(refused.errors[0].message, /Scene 002 would start at frame 94/);
  assert.match(refused.errors[0].message, /not after scene 001's cue \(frame 100\)/);

  // The opening word itself is within 21 frames of the previous cue.
  const close = proposeTimings({
    plan: /** @type {any} */ ({
      schemaVersion: 1,
      id: 'close',
      name: 'Close',
      psd: 'a.psd',
      cells: 'cells',
      narration: 'vo.wav',
      scenes: [
        { id: '001', phrase: 'one two three' },
        { id: '002', phrase: 'four five six' },
      ],
    }),
    words: [
      { text: 'one', startTicks: 0, endTicks: 40 },
      { text: 'two', startTicks: 40, endTicks: 80 },
      { text: 'three', startTicks: 80, endTicks: 120 },
      { text: 'four', startTicks: 10 * 20, endTicks: 12 * 20 },
      { text: 'five', startTicks: 12 * 20, endTicks: 14 * 20 },
      { text: 'six', startTicks: 14 * 20, endTicks: 16 * 20 },
    ],
    scenes: [{ id: '001', layers: [] }, { id: '002', layers: [] }],
  });
  assert.equal(close.ok, false);
  if (close.ok) return;
  assert.equal(close.errors[0].code, 'cue.not-after-previous');
  assert.match(close.errors[0].message, /Scene 002 would start at frame -11/);
});

test('Brightwell windows: the first scene loses 21 frames and the last gains them', () => {
  // Probe option A, from the opening-word frames of C096. Cue E sat on the word.
  const wordFrames = [2, 187, 328, 458, 585, 745, 947, 1068];
  const narrationFrames = 1173;
  const onTheWord = wordFrames.map((frame, i) => (i === 0 ? 0 : frame));
  const ruled = wordFrames.map((frame, i) => (i === 0 ? 0 : frame - CUE_LEAD_FRAMES));
  /** @param {number[]} cues @param {number} i */
  const window = (cues, i) => (i + 1 < cues.length ? cues[i + 1] : narrationFrames) - cues[i];
  assert.deepEqual(ruled, [0, 166, 307, 437, 564, 724, 926, 1047]);
  assert.equal(window(ruled, 0), window(onTheWord, 0) - CUE_LEAD_FRAMES);
  assert.equal(window(ruled, ruled.length - 1), window(onTheWord, onTheWord.length - 1) + CUE_LEAD_FRAMES);
  for (let i = 1; i < ruled.length - 1; i += 1) assert.equal(window(ruled, i), window(onTheWord, i));
});
