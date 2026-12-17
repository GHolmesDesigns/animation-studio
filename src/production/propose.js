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
 * @typedef {'first-scene' | 'lead' | 'previous-end' | 'after-narration' | 'cueWord' | 'cueTicks'} CueStep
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
 *   layer: string,
 *   setBy: 'rule',
 *   reveal: { mode: 'wipe', direction: 'left-to-right' },
 * }} ProposedDensityWipe
 * @typedef {{
 *   layers: string[],
 *   needSecondsBefore: number,
 *   availableSecondsBefore: number,
 *   needSecondsAfter: number,
 *   availableSecondsAfter: number,
 *   wipes: ProposedDensityWipe[],
 * }} ProposedDensityWipes
 * @typedef {{
 *   id: string,
 *   cue: ProposedCue,
 *   phrase: null | { text: string, wordIndexes: number[], matchedWords: number, of: number },
 *   openingWord: null | { index: number, text: string, startFrame: number },
 *   objects: ProposedObject[],
 *   densityWipes?: ProposedDensityWipes,
 * }} ProposedScene
 * @typedef {{
 *   kind: 'animation-studio.produce-proposal',
 *   schemaVersion: 2,
 *   decision: '0047',
 *   cueRule: '0112',
 *   planId: string,
 *   wordsSha256: string | null,
 *   scenes: ProposedScene[],
 * }} Proposal
 * @typedef {{ id: string, name: string }} LayerRef
 */

/**
 * A later scene starts this many frames before its opening word (decision 0069):
 * the 15-frame scene wipe plus the 6-frame pen lift, so the pen's first stroke
 * lands on the word. Cue E's 15-frame lead is no longer used for a proposed cue.
 */
export const CUE_LEAD_FRAMES = 21;
export const PROPOSAL_SCHEMA_VERSION = 2;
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
 * Keep the usual lead where silence permits it. Otherwise start on the first
 * frame at or after the end of all earlier spoken words (decision 0112).
 * The caller refuses a gap with no frame between the words.
 * @param {ReadonlyArray<NarrationWord>} words
 * @param {ReadonlyArray<import('./phrase.js').SpokenWord>} spoken
 * @param {number} opening
 * @param {boolean} [cut]
 * @returns {Omit<ProposedCue, 'frame' | 'setByHand'>}
 */
function leadCue(words, spoken, opening, cut = false) {
  const openingStartFrame = frameOf(words[opening].startTicks);
  const previousEndFrame = Math.max(0, ...spoken.filter((w) => w.index < opening)
    .map((w) => frameOf(words[w.index].endTicks)));
  const leadFrame = Math.floor(openingStartFrame - CUE_LEAD_FRAMES);
  const frame = cut ? Math.ceil(previousEndFrame) : Math.max(leadFrame, Math.ceil(previousEndFrame));
  return {
    ticks: frame * TICKS_PER_FRAME,
    set: 'rule',
    step: frame === leadFrame ? 'lead' : 'previous-end',
    openingStartFrame,
    previousEndFrame,
  };
}

/**
 * A closing scene with no words of its own starts at the first whole frame
 * at or after the end of the spoken narration.
 * @param {ReadonlyArray<NarrationWord>} words
 * @param {ReadonlyArray<import('./phrase.js').SpokenWord>} spoken
 * @returns {Omit<ProposedCue, 'frame' | 'setByHand'> | null} null when nothing is spoken
 */
function afterNarrationCue(words, spoken) {
  const last = spoken.at(-1);
  if (last === undefined) return null;
  const previousEndFrame = Math.max(...spoken.map((word) => frameOf(words[word.index].endTicks)));
  return { ticks: Math.ceil(previousEndFrame) * TICKS_PER_FRAME, set: 'rule', step: 'after-narration', previousEndFrame };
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
 * Propose each scene's cue and each object's word by decisions 0047 and 0069:
 * 1. a `phrase` is matched after the previous scene's opening word;
 * 2. the first scene starts at tick 0. Later scenes lead their opening word by
 *    21 frames when possible, and never start before earlier speech ends.
 *    A gap without an available frame or an unordered cue is refused;
 * 3. every object without a `word` in the plan takes the scene's opening word.
 * A last scene with `phrase: null` has no words of its own: it starts where the
 * narration's last spoken word ends, and its objects are untied (decision 0048).
 * A `cueWord`, `cueTicks` or `word` (null included) in the plan is used as written.
 * Every phrase refusal is returned, not only the first.
 * @param {{
 *   plan: ProductionPlan,
 *   words: ReadonlyArray<NarrationWord>,
 *   scenes: ReadonlyArray<{ id: string, layers: ReadonlyArray<LayerRef> }>,
 *   wordsSha256?: string | null,
 *   narrationTicks?: number | null,
 *   cutSceneIds?: ReadonlySet<string>,
 * }} input layers in draw order, by plan scene id; the narration's length,
 *   which a scene with no words must start before
 * @returns {{ ok: true, proposal: Proposal } | { ok: false, errors: ProposeError[] }}
 */
export function proposeTimings({ plan, words, scenes, wordsSha256 = null, narrationTicks = null, cutSceneIds = new Set() }) {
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
    if (s.phrase === null) {
      const rule = afterNarrationCue(words, spoken);
      if (rule === null) {
        errors.push({ code: 'cue.no-words-no-speech', path: `${at}/phrase`, message: `Scene ${s.id} has no words of its own and starts where the narration's last spoken word ends, but the narration has no spoken word (decision 0048).` });
        return;
      }
      const previous = proposed.at(-1);
      if (previous !== undefined && previous.id === plan.scenes[i - 1]?.id && rule.ticks <= previous.cue.ticks) {
        errors.push({ code: 'cue.no-words-order', path: `${at}/phrase`, message: `Scene ${s.id} has no words of its own and would start at frame ${frameOf(rule.ticks)}, where the narration's last spoken word ends. That is not after scene ${previous.id}'s cue (frame ${previous.cue.frame}), so it is refused (decision 0048).` });
        return;
      }
      if (narrationTicks !== null && rule.ticks >= narrationTicks) {
        errors.push({ code: 'cue.no-words-no-time', path: `${at}/phrase`, message: `Scene ${s.id} has no words of its own and would start at frame ${frameOf(rule.ticks)}, where the narration's last spoken word ends, but the narration ends at frame ${frameOf(narrationTicks)}: no time is left to draw it (decision 0048).` });
        return;
      }
      cue = rule;
    } else if (s.phrase !== undefined) {
      const tokens = phraseTokens(s.phrase);
      const match = matchPhrase(spoken, tokens, searchAfter);
      if (!match.ok) {
        errors.push(phraseError(s, `${at}/phrase`, match, tokens.length, after));
        return;
      }
      opening = match.start;
      phrase = { text: s.phrase, wordIndexes: match.wordIndexes, matchedWords: match.matchedWords, of: match.of };
      cue = i === 0 ? { ticks: 0, set: 'rule', step: 'first-scene' } : leadCue(words, spoken, opening, cutSceneIds.has(s.id));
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

    if (s.phrase !== undefined && s.phrase !== null && i > 0) {
      const previous = proposed.at(-1);
      if (cue.openingStartFrame !== undefined && cue.previousEndFrame !== undefined
        && cue.ticks > Math.floor(cue.openingStartFrame) * TICKS_PER_FRAME
        && !(cutSceneIds.has(s.id) && cue.ticks - cue.openingStartFrame * TICKS_PER_FRAME <= 60)) {
        const gap = (cue.openingStartFrame - cue.previousEndFrame) * TICKS_PER_FRAME / 600;
        errors.push({
          code: 'cue.no-word-gap', path: `${at}/phrase`,
          message: `Scene ${s.id}: the gap between the previous spoken word and the opening word is ${gap.toFixed(3)} s. No frame fits between them, so the scene timing was left unchanged.`,
        });
        return;
      }
      if (cue.ticks < 0 || (previous !== undefined && cue.ticks <= previous.cue.ticks)) {
        const afterCue = previous === undefined
          ? 'frame 0'
          : `scene ${previous.id}'s cue (frame ${previous.cue.frame})`;
        errors.push({
          code: 'cue.not-after-previous',
          path: `${at}/phrase`,
          message: `Scene ${s.id} would start at frame ${frameOf(cue.ticks)} before its opening word. That is not after ${afterCue}, so it is refused (decision 0112).`,
        });
        return;
      }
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
        ...(word === null ? { note: fromPlan ? 'untied in the plan' : (s.phrase === null ? 'untied: the scene has no words of its own' : 'untied: no spoken word at or after the scene cue') } : {}),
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
        ...(cue.openingStartFrame !== undefined
          ? { openingStartFrame: cue.openingStartFrame, previousEndFrame: cue.previousEndFrame }
          : (cue.previousEndFrame !== undefined ? { previousEndFrame: cue.previousEndFrame } : {})),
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
      cueRule: '0112',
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
  lead: `rule: ${CUE_LEAD_FRAMES} frames before the opening word when silence permits (decision 0112)`,
  'previous-end': 'rule: at or after the previous spoken word ends',
  'after-narration': 'rule: after the last spoken word (no words)',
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
  const density = proposal.scenes.filter((s) => s.densityWipes && s.densityWipes.layers.length > 0);
  if (density.length > 0) {
    lines.push('Proposed density wipes (decision 0058; plan reveals win):');
    for (const s of density) {
      const d = /** @type {ProposedDensityWipes} */ (s.densityWipes);
      lines.push(`  ${s.id}  ${d.layers.join(', ')}  (need ${d.needSecondsBefore.toFixed(2)} s → ${d.needSecondsAfter.toFixed(2)} s; ${d.availableSecondsBefore.toFixed(2)} s available)`);
    }
  }
  return lines;
}
