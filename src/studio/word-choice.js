// @ts-check
// Choose an existing phrase that resolves to the selected narration word.
import { matchPhrase, PHRASE_MIN_WORDS, phraseTokens, spokenWords } from '../production/phrase.js';
import { PROJECT_LIMITS } from '../project/project-schema.js';

export const MAX_PICKED_PHRASE_LENGTH = PROJECT_LIMITS.nameLength;

/** Find the last opening word that this scene must follow.
 * @param {import('../project/io.js').Project} project @param {string} sceneId */
export function sceneWordBounds(project, sceneId) {
  const index = project.scenes.findIndex((entry) => entry.scene.id === sceneId);
  const reject = (/** @type {string} */ message) => ({ ok: /** @type {const} */ (false), message });
  if (index < 0) return reject('This scene no longer exists.');
  const spoken = spokenWords(project.narration?.words ?? []);
  let afterIndex = -1;
  for (let i = 0; i < index; i += 1) {
    const previous = project.scenes[i];
    if (!previous.phrase) return { ...reject('Choose a starting word for ' + previous.scene.name + ' first.'), blockedSceneId: previous.scene.id };
    const tokens = phraseTokens(previous.phrase);
    if (tokens.length < PHRASE_MIN_WORDS) return { ...reject('Complete the opening words for ' + previous.scene.name + ' first.'), blockedSceneId: previous.scene.id };
    const match = matchPhrase(spoken, tokens, afterIndex);
    if (!match.ok) return { ...reject('Check the opening words for ' + previous.scene.name + ' first.'), blockedSceneId: previous.scene.id };
    afterIndex = match.start;
  }
  return { ok: /** @type {const} */ (true), afterIndex,
    previousName: index > 0 ? project.scenes[index - 1].scene.name : null };
}

/** Resolve a click using the same ordered, tolerant phrase matcher as timing.
 * @param {import('../project/io.js').Project} project @param {string} sceneId @param {number} wordIndex */
export function sceneWordChoice(project, sceneId, wordIndex) {
  const reject = (/** @type {string} */ message) => ({ ok: /** @type {const} */ (false), message });
  const bounds = sceneWordBounds(project, sceneId);
  if (!bounds.ok) return bounds;
  const after = bounds.afterIndex;
  const spoken = spokenWords(project.narration?.words ?? []);
  const position = spoken.findIndex((word) => word.index === wordIndex);
  if (position < 0) return reject('Choose a spoken narration word.');
  if (wordIndex <= after) return reject('This word is at or before the previous scene’s starting word.');
  if (spoken.length - position < PHRASE_MIN_WORDS) {
    return reject('Too few spoken words remain. Choose an earlier word or mark the last scene as having no words.');
  }
  // Score candidates incrementally with the same first-word and two-thirds
  // rule as matchPhrase. Confirm the result with that matcher before returning.
  const candidates = spoken.flatMap((word, at) => word.index > after && word.norm === spoken[position].norm
    ? [{ at, matches: 0 }] : []);
  for (let length = 1; position + length <= spoken.length; length += 1) {
    const phrase = spoken.slice(position, position + length).map((word) => word.text).join(' ');
    if (phrase.length > MAX_PICKED_PHRASE_LENGTH) break;
    const tokens = phraseTokens(phrase);
    if (tokens.length !== length) continue;
    for (const candidate of candidates) {
      if (spoken[candidate.at + length - 1]?.norm === tokens[length - 1]) candidate.matches += 1;
    }
    if (length < PHRASE_MIN_WORDS) continue;
    const need = Math.ceil(2 * length / 3);
    const matches = candidates.filter((candidate) => candidate.matches >= need);
    if (matches.length !== 1 || matches[0].at !== position) continue;
    const match = matchPhrase(spoken, tokens, after);
    if (match.ok && match.start === wordIndex) return { ok: /** @type {const} */ (true), phrase };
  }
  return reject('This occurrence cannot be identified uniquely within 200 characters. Choose a word with more distinctive words after it.');
}

/** Resolve the saved phrase using the timing matcher.
 * @param {import('../project/io.js').Project} project @param {string} sceneId @param {number} afterIndex */
export function savedSceneWordIndex(project, sceneId, afterIndex) {
  const phrase = project.scenes.find((entry) => entry.scene.id === sceneId)?.phrase;
  if (!phrase) return null;
  const match = matchPhrase(spokenWords(project.narration?.words ?? []), phraseTokens(phrase), afterIndex);
  return match.ok ? match.start : null;
}
