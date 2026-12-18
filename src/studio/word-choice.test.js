import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchPhrase, phraseTokens, spokenWords } from '../production/phrase.js';
import { sceneWordBounds, sceneWordChoice, savedSceneWordIndex } from './word-choice.js';

function project(text, phrases = [null, null, null]) {
  const words = text.split(' ').map((word, i) => ({ text: word, startTicks: i * 60, endTicks: i * 60 + 40 }));
  return { narration: { words }, scenes: phrases.map((phrase, i) => ({ scene: { id: 'scn_' + i, name: 'Scene ' + (i + 1) }, phrase })) };
}

test('a repeated starting word grows into the shortest phrase that identifies its occurrence', () => {
  const p = project('Open the blue door now Open the green window today Finish with a smile');
  const choice = sceneWordChoice(p, 'scn_0', 5);
  assert.equal(choice.ok, true);
  const spoken = spokenWords(p.narration.words), tokens = phraseTokens(choice.phrase);
  assert.equal(matchPhrase(spoken, tokens, -1).start, 5);
  assert.equal(matchPhrase(spoken, tokens, 5).ok, false);
  assert.equal(choice.phrase, 'Open the green window');
});

test('out-of-order, marker and short tail choices explain why they cannot be used', () => {
  const p = project('First scene begins here [MUSIC] Next scene starts here last two', ['Next scene starts', null, null]);
  assert.match(sceneWordChoice(p, 'scn_1', 1).message, /previous scene/);
  assert.match(sceneWordChoice(p, 'scn_1', 4).message, /spoken/);
  assert.match(sceneWordChoice(p, 'scn_1', 10).message, /Too few/);
  assert.match(sceneWordChoice(p, 'scn_2', 7).message, /Scene 2 first/);
});

test('a repeated passage that cannot be distinguished within the saved field limit is refused', () => {
  const passage = Array.from({ length: 45 }, (_, i) => 'word' + i).join(' ');
  const p = project(passage + ' ' + passage + ' ending differs here', ['Previously saved opening', null, null]);
  const before = structuredClone(p);
  const choice = sceneWordChoice(p, 'scn_0', 45);
  assert.equal(choice.ok, false);
  assert.match(choice.message, /uniquely within 200 characters/);
  assert.deepEqual(p, before, 'Refusing the occurrence must preserve the saved project');
});

test('picked phrases agree with the timing matcher across repeated and punctuated words', () => {
  let seed = 17;
  const vocabulary = ['Go', 'go,', 'north', 'south', 'today', '[MUSIC]'];
  for (let trial = 0; trial < 24; trial += 1) {
    const line = Array.from({ length: 18 }, () => {
      seed = (seed * 48271) % 2147483647;
      return vocabulary[seed % vocabulary.length];
    }).join(' ');
    const p = project(line), spoken = spokenWords(p.narration.words);
    for (let at = 0; at < spoken.length; at += 1) {
      let expected = null;
      for (let length = 3; at + length <= spoken.length; length += 1) {
        const phrase = spoken.slice(at, at + length).map((word) => word.text).join(' ');
        if (phrase.length > 200) break;
        const tokens = phraseTokens(phrase), first = matchPhrase(spoken, tokens, -1);
        if (first.ok && first.start === spoken[at].index && !matchPhrase(spoken, tokens, spoken[at].index).ok) {
          expected = phrase; break;
        }
      }
      const actual = sceneWordChoice(p, 'scn_0', spoken[at].index);
      assert.equal(actual.ok ? actual.phrase : null, expected, 'Occurrence ' + spoken[at].index + ' in ' + line);
    }
  }
});

test('scene boundaries follow the matcher through markers and repeated words without changing the project', () => {
  const p = project('Open the blue door now [MUSIC] Open the green window today Finish with a smile',
    ['Open the blue door', 'Open the green window', null]);
  const before = structuredClone(p);
  assert.deepEqual(sceneWordBounds(p, 'scn_0'), { ok: true, afterIndex: -1, previousName: null });
  assert.deepEqual(sceneWordBounds(p, 'scn_1'), { ok: true, afterIndex: 0, previousName: 'Scene 1' });
  assert.deepEqual(sceneWordBounds(p, 'scn_2'), { ok: true, afterIndex: 6, previousName: 'Scene 2' });
  assert.match(sceneWordChoice(p, 'scn_2', 6).message, /previous scene/);
  assert.deepEqual(p, before, 'Reading bounds must leave all saved fields unchanged');
  p.scenes[0].phrase = null;
  assert.match(sceneWordBounds(p, 'scn_1').message, /Scene 1 first/);
  assert.match(sceneWordBounds(p, 'missing').message, /no longer exists/);
});

test('the saved opening resolves repeated words in scene order without changing the project', () => {
  const p = project('Open the blue door now [MUSIC] Open the green window today Finish with a smile',
    ['Open the blue door', 'Open the green window', null]);
  const before = structuredClone(p);
  assert.equal(savedSceneWordIndex(p, 'scn_1', 0), 6);
  assert.equal(savedSceneWordIndex(p, 'scn_2', 6), null);
  assert.equal(savedSceneWordIndex(p, 'scn_1', 100), null);
  assert.deepEqual(p, before);
});
