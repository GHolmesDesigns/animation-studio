// @ts-check
// Find a scene's opening phrase in the narration words (decision 0047, rule 1).

/**
 * @typedef {{ text: string, startTicks: number, endTicks: number }} NarrationWord
 * @typedef {{ index: number, text: string, norm: string }} SpokenWord
 * @typedef {{
 *   index: number,
 *   text: string,
 *   matchedWords: number,
 *   of: number,
 *   firstWordMatches: boolean,
 *   beforeSearch: boolean,
 * }} PhraseCandidate
 * @typedef {{
 *   ok: true,
 *   start: number,
 *   wordIndexes: number[],
 *   matchedWords: number,
 *   of: number,
 * } | {
 *   ok: false,
 *   code: 'phrase.not-found' | 'phrase.out-of-order',
 *   candidates: PhraseCandidate[],
 * }} PhraseMatch
 */

/** A phrase must have at least this many words (decision 0047). */
export const PHRASE_MIN_WORDS = 3;

/** How many best-scoring positions a refusal lists. */
const CANDIDATES_LISTED = 3;

/** @param {string} text */
export const isMarker = (text) => /^\[[^\]]+\]$/.test(text.trim());

/**
 * Normalised text: lower case, with every character other than a letter, a
 * digit or an apostrophe removed. A typographic apostrophe counts as one.
 * @param {string} text
 */
export function normaliseWord(text) {
  return text.toLowerCase().replace(/[‘’ʼ]/g, "'").replace(/[^\p{L}\p{N}']/gu, '');
}

/** @param {string} norm */
const hasLetterOrDigit = (norm) => /[\p{L}\p{N}]/u.test(norm);

/**
 * The phrase's words, normalised. A word left with no letter or digit (a dash,
 * say) is dropped.
 * @param {string} phrase
 */
export function phraseTokens(phrase) {
  return phrase.split(/\s+/).map(normaliseWord).filter(hasLetterOrDigit);
}

/**
 * The narration's spoken words, in order, with their indexes into the full
 * list. Transcriber markers such as [MUSIC] are skipped, and so is a word with
 * no letter or digit.
 * @param {ReadonlyArray<{ text: string }>} words
 * @returns {SpokenWord[]}
 */
export function spokenWords(words) {
  /** @type {SpokenWord[]} */
  const out = [];
  words.forEach((w, index) => {
    if (isMarker(w.text)) return;
    const norm = normaliseWord(w.text);
    if (!hasLetterOrDigit(norm)) return;
    out.push({ index, text: w.text, norm });
  });
  return out;
}

/**
 * Match a phrase of n words against the spoken words. It matches at spoken
 * word i when its first word equals word i exactly and at least ⌈2n/3⌉ of its
 * words equal words i … i+n−1, position by position. Only positions after word
 * index `afterIndex` count; the earliest match there wins. With no match, the
 * three best-scoring positions are returned, and a phrase that matches only at
 * or before `afterIndex` is reported as out of order.
 * @param {ReadonlyArray<SpokenWord>} spoken
 * @param {ReadonlyArray<string>} tokens normalised phrase words
 * @param {number} afterIndex word index the search starts after (−1 for the start)
 * @returns {PhraseMatch}
 */
export function matchPhrase(spoken, tokens, afterIndex) {
  const n = tokens.length;
  const need = Math.ceil((2 * n) / 3);
  const scored = spoken.map((s, p) => {
    let matchedWords = 0;
    for (let k = 0; k < n; k++) if (spoken[p + k]?.norm === tokens[k]) matchedWords++;
    return { p, index: s.index, matchedWords, firstWordMatches: s.norm === tokens[0] };
  });
  /** @param {{ matchedWords: number, firstWordMatches: boolean }} c */
  const isMatch = (c) => c.firstWordMatches && c.matchedWords >= need;
  /** @param {number} p */
  const span = (p) => spoken.slice(p, p + n);

  const match = scored.find((c) => c.index > afterIndex && isMatch(c));
  if (match) {
    return { ok: true, start: match.index, wordIndexes: span(match.p).map((s) => s.index), matchedWords: match.matchedWords, of: n };
  }
  const early = scored.some((c) => c.index <= afterIndex && isMatch(c));
  const candidates = scored
    .filter((c) => c.matchedWords > 0)
    .sort((a, b) => b.matchedWords - a.matchedWords || Number(b.firstWordMatches) - Number(a.firstWordMatches) || a.index - b.index)
    .slice(0, CANDIDATES_LISTED)
    .map((c) => ({
      index: c.index,
      text: span(c.p).map((s) => s.text).join(' '),
      matchedWords: c.matchedWords,
      of: n,
      firstWordMatches: c.firstWordMatches,
      beforeSearch: c.index <= afterIndex,
    }));
  return { ok: false, code: early ? 'phrase.out-of-order' : 'phrase.not-found', candidates };
}
