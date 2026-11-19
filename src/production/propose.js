// @ts-check
// Propose each scene's cue and each object's narration word (decision 0047).
// A value written in the plan always wins and is marked "plan".

import { TICKS_PER_FRAME } from '../scene/timeline.js';
import { isMarker, matchPhrase, PHRASE_MIN_WORDS, phraseTokens, spokenWords } from './phrase.js';

/**
 * @typedef {import('./plan.js').ProductionPlan} ProductionPlan
 * @typedef {import('./phrase.js').NarrationWord} NarrationWord
 * @typedef {import('./phrase.js').PhraseCandidate} PhraseCandidate
 * @typedef {{ code: string, path: string, message: string, candidates?: PhraseCandidate[] }} ProposeError
 * @typedef {'first-scene' | 'lead' | 'previous-end' | 'cueWord' | 'cueTicks'} CueStep
 * @typedef {{
 *   ticks: number,
 *   frame: number,
 *   set: 'rule' | 'plan',
 *   step: CueStep,
 *   setByHand: boolean,
 *   openingStartFrame?: number,
 *   previousEndFrame?: number,
 * }} ProposedCue
 * @typedef {{
 *   layer: string,
 *   word: number | null,
 *   text: string | null,
 *   startFrame: number | null,
 *   set: 'rule' | 'plan',
 *   note?: string,
 * }} ProposedObject
 * @typedef {{
 *   id: string,
 *   cue: ProposedCue,
 *   phrase: null | { text: string, wordIndexes: number[], matchedWords: number, of: number },
 *   openingWord: null | { index: number, text: string, startFrame: number },
 *   objects: ProposedObject[],
 * }} ProposedScene
 * @typedef {{
 *   kind: 'animation-studio.produce-proposal',
 *   schemaVersion: 1,
 *   decision: '0047',
 *   planId: string,
 *   wordsSha256: string | null,
 *   scenes: ProposedScene[],
 * }} Proposal
 * @typedef {{ id: string, name: string }} LayerRef
 */

/** A later scene starts this many frames (0.5 s) before its opening word. */
export const CUE_LEAD_FRAMES = 15;
export const PROPOSAL_SCHEMA_VERSION = 1;
export { PHRASE_MIN_WORDS };

/** @param {number} ticks */
const frameOf = (ticks) => ticks / TICKS_PER_FRAME;

/**
 * A scene's layers in draw order: each layer where its first path falls in the
 * scene's draw order, then any layer without paths, in stacking order.
 * @param {{
 *   layers: ReadonlyArray<LayerRef>,
 *   paths: ReadonlyArray<{ id: string, layerId: string }>,
 *   drawOrder: ReadonlyArray<string>,
 * }} scene
 * @returns {LayerRef[]}
 */
export function layersInDrawOrder(scene) {
  const layerOf = new Map(scene.paths.map((p) => [p.id, p.layerId]));
  /** @type {string[]} */
  const order = [];
  for (const pathId of scene.drawOrder) {
    const layerId = layerOf.get(pathId);
    if (layerId !== undefined && !order.includes(layerId)) order.push(layerId);
  }
  for (const layer of scene.layers) if (!order.includes(layer.id)) order.push(layer.id);
  const byId = new Map(scene.layers.map((l) => [l.id, l]));
  return order.map((id) => /** @type {LayerRef} */ (byId.get(id)));
}

/**
 * Cue E: 15 frames before the opening word, never before the end of the last
 * spoken word before it, rounded down to a whole frame.
 * @param {ReadonlyArray<NarrationWord>} words
 * @param {ReadonlyArray<import('./phrase.js').SpokenWord>} spoken
 * @param {number} opening
 * @returns {Omit<ProposedCue, 'frame' | 'setByHand'>}
 */
function leadCue(words, spoken, opening) {
  const openingStartFrame = frameOf(words[opening].startTicks);
  const previous = spoken.filter((w) => w.index < opening).at(-1);
  const previousEndFrame = previous === undefined ? 0 : frameOf(words[previous.index].endTicks);
  const lead = openingStartFrame - CUE_LEAD_FRAMES;
  const frame = Math.floor(Math.max(previousEndFrame, lead));
  return {
    ticks: frame * TICKS_PER_FRAME,
    set: 'rule',
    step: previousEndFrame > lead ? 'previous-end' : 'lead',
    openingStartFrame,
    previousEndFrame,
  };
}

/**
 * @param {import('./plan.js').PlanScene} scene
 * @param {string} path
 * @param {Extract<import('./phrase.js').PhraseMatch, { ok: false }>} match
 * @param {number} of
 * @param {string | null} after what the search started after, for the message
 * @returns {ProposeError}
 */
function phraseError(scene, path, match, of, after) {
  const need = Math.ceil((2 * of) / 3);
  const list = match.candidates.length === 0
    ? 'No word of the phrase is in the narration.'
    : `Best positions: ${match.candidates.map((c) => `word ${c.index} "${c.text}" (${c.matchedWords} of ${c.of} words in place${c.firstWordMatches ? '' : ', first word differs'}${c.beforeSearch ? `, at or before ${after}` : ''})`).join('; ')}.`;
  const message = match.code === 'phrase.out-of-order'
    ? `Scene ${scene.id}: the phrase "${scene.phrase}" matches only at or before ${after}, so it is out of order. ${list}`
    : `Scene ${scene.id}: the phrase "${scene.phrase}" is not in the narration${after === null ? '' : ` after ${after}`}. A match needs its first word exact and ${need} of its ${of} words in place. ${list}`;
  return { code: match.code, path, message, candidates: match.candidates };
}

/**
 * Propose each scene's cue and each object's word by decision 0047:
 * 1. a `phrase` is matched after the previous scene's opening word;
 * 2. the first scene starts at tick 0, a later one 15 frames before its opening
 *    word but never before the previous spoken word ends;
 * 3. every object without a `word` in the plan takes the scene's opening word.
 * A `cueWord`, `cueTicks` or `word` (null included) in the plan is used as written.
 * Every phrase refusal is returned, not only the first.
 * @param {{
 *   plan: ProductionPlan,
 *   words: ReadonlyArray<NarrationWord>,
 *   scenes: ReadonlyArray<{ id: string, layers: ReadonlyArray<LayerRef> }>,
 *   wordsSha256?: string | null,
 * }} input layers in draw order, by plan scene id
 * @returns {{ ok: true, proposal: Proposal } | { ok: false, errors: ProposeError[] }}
 */
export function proposeTimings({ plan, words, scenes, wordsSha256 = null }) {
  const spoken = spokenWords(words);
  /** @type {ProposeError[]} */
  const errors = [];
  /** @type {ProposedScene[]} */
  const proposed = [];
  let searchAfter = -1;
  /** @type {string | null} */
  let after = null;

  plan.scenes.forEach((s, i) => {
    const at = `/scenes/${i}`;
    /** @type {number | null} */
    let opening = null;
    /** @type {Omit<ProposedCue, 'frame' | 'setByHand'>} */
    let cue;
    /** @type {ProposedScene['phrase']} */
    let phrase = null;
    if (s.phrase !== undefined) {
      const tokens = phraseTokens(s.phrase);
      const match = matchPhrase(spoken, tokens, searchAfter);
      if (!match.ok) {
        errors.push(phraseError(s, `${at}/phrase`, match, tokens.length, after));
        return;
      }
      opening = match.start;
      phrase = { text: s.phrase, wordIndexes: match.wordIndexes, matchedWords: match.matchedWords, of: match.of };
      cue = i === 0 ? { ticks: 0, set: 'rule', step: 'first-scene' } : leadCue(words, spoken, opening);
    } else if (s.cueWord !== undefined) {
      const w = words[s.cueWord];
      if (!w) {
        errors.push({ code: 'cue.word-missing', path: `${at}/cueWord`, message: `Scene ${s.id}: word ${s.cueWord} is not in the narration's ${words.length} words.` });
        return;
      }
      if (isMarker(w.text)) {
        errors.push({ code: 'cue.word-marker', path: `${at}/cueWord`, message: `Scene ${s.id}: word ${s.cueWord} is "${w.text}", a transcriber marker, not a spoken word.` });
        return;
      }
      opening = s.cueWord;
      cue = { ticks: w.startTicks, set: 'plan', step: 'cueWord' };
    } else {
      const ticks = /** @type {number} */ (s.cueTicks);
      opening = spoken.find((w) => words[w.index].startTicks >= ticks)?.index ?? null;
      cue = { ticks, set: 'plan', step: 'cueTicks' };
    }

    searchAfter = opening ?? words.length - 1;
    after = opening === null
      ? `scene ${s.id}'s cue (no spoken word follows it)`
      : `scene ${s.id}'s opening word ${opening} ("${words[opening].text}")`;

    const layers = scenes.find((x) => x.id === s.id)?.layers ?? [];
    /** @type {ProposedObject[]} */
    const objects = layers.map((layer) => {
      const inPlan = s.objects?.[layer.name];
      const fromPlan = inPlan !== undefined && inPlan.word !== undefined;
      const word = fromPlan ? /** @type {number | null} */ (inPlan.word) : opening;
      const w = word === null ? undefined : words[word];
      return {
        layer: layer.name,
        word,
        text: w ? w.text : null,
        startFrame: w ? frameOf(w.startTicks) : null,
        set: fromPlan ? 'plan' : 'rule',
        ...(word === null ? { note: fromPlan ? 'untied in the plan' : 'untied: no spoken word at or after the scene cue' } : {}),
      };
    });

    proposed.push({
      id: s.id,
      cue: {
        ticks: cue.ticks,
        frame: frameOf(cue.ticks),
        set: cue.set,
        step: cue.step,
        setByHand: cue.step === 'cueTicks',
        ...(cue.openingStartFrame !== undefined ? { openingStartFrame: cue.openingStartFrame, previousEndFrame: cue.previousEndFrame } : {}),
      },
      phrase,
      openingWord: opening === null ? null : { index: opening, text: words[opening].text, startFrame: frameOf(words[opening].startTicks) },
      objects,
    });
  });

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    proposal: {
      kind: 'animation-studio.produce-proposal',
      schemaVersion: PROPOSAL_SCHEMA_VERSION,
      decision: '0047',
      planId: plan.id,
      wordsSha256,
      scenes: proposed,
    },
  };
}

/** @param {number} v */
const f1 = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** @type {Record<CueStep, string>} */
const CUE_SET_BY = {
  'first-scene': 'rule: first scene, at 0',
  lead: `rule: ${CUE_LEAD_FRAMES} frames before the opening word`,
  'previous-end': 'rule: where the previous spoken word ends',
  cueWord: 'plan: cueWord',
  cueTicks: 'plan: cueTicks, set by hand',
};

/**
 * The proposal as a short table, for the command's output.
 * @param {Proposal} proposal
 * @returns {string[]}
 */
export function formatProposal(proposal) {
  const head = ['scene', 'cue frame', 'cue set by', 'opening word', 'phrase', 'objects by the rule'];
  const rows = proposal.scenes.map((s) => {
    const ruled = s.objects.filter((o) => o.set === 'rule');
    const ruledText = ruled.length === 0
      ? 'none'
      : (ruled[0].word === null ? `${ruled.length} untied (no opening word)` : `${ruled.length} on word ${ruled[0].word}`);
    return [
      s.id,
      f1(s.cue.frame),
      CUE_SET_BY[s.cue.step],
      s.openingWord ? `${s.openingWord.index} "${s.openingWord.text}" (frame ${f1(s.openingWord.startFrame)})` : 'none',
      s.phrase ? `${s.phrase.matchedWords} of ${s.phrase.of} words` : '',
      ruledText,
    ];
  });
  const widths = head.map((h, c) => Math.max(h.length, ...rows.map((r) => r[c].length)));
  /** @param {string[]} r */
  const line = (r) => `  ${r.map((cell, c) => cell.padEnd(widths[c])).join('  ')}`.trimEnd();
  const lines = [`Proposed cues and object words (decision ${proposal.decision}; values in the plan win):`, line(head), ...rows.map(line)];
  for (const s of proposal.scenes) {
    const planned = s.objects.filter((o) => o.set === 'plan');
    if (planned.length > 0) {
      lines.push(`  ${s.id} objects set in the plan: ${planned.map((o) => `${o.layer} ${o.word === null ? 'untied' : `word ${o.word}`}`).join(', ')}`);
    }
  }
  return lines;
}
