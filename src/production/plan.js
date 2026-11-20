// @ts-check
import { dirname, isAbsolute, resolve } from 'node:path';
import { PHRASE_MIN_WORDS, phraseTokens } from './phrase.js';

/**
 * A production plan names a layered PSD, its stills and components, a
 * narration WAV and, for each scene, its cue and its object settings. The
 * produce command (C065) turns it into an exported, scored cut.
 *
 * Paths are relative to the plan file's folder unless absolute. Every field is
 * checked here before anything runs; an unknown field is refused.
 *
 * @typedef {{ code: string, path: string, message: string }} PlanError
 * @typedef {'draw' | 'wipe' | 'fade' | 'pop'} RevealMode
 * @typedef {{ mode: RevealMode, direction?: string }} PlanReveal
 * @typedef {{ word?: number | null, reveal?: PlanReveal, character?: boolean }} PlanObject
 * @typedef {{
 *   id: string,
 *   name?: string,
 *   cueWord?: number,
 *   cueTicks?: number,
 *   phrase?: string | null,
 *   objects?: Record<string, PlanObject>,
 * }} PlanScene
 * @typedef {{
 *   schemaVersion: 1,
 *   id: string,
 *   name: string,
 *   psd: string,
 *   cells: string,
 *   components?: string,
 *   narration: string,
 *   words?: string,
 *   hand?: string,
 *   scenes: PlanScene[],
 * }} ProductionPlan
 * @typedef {{
 *   plan: ProductionPlan,
 *   paths: { psd: string, cells: string, components: string | null, narration: string, words: string | null, hand: string | null },
 * }} ResolvedPlan
 */

export const PLAN_SCHEMA_VERSION = 1;

const TOP_FIELDS = ['schemaVersion', 'id', 'name', 'psd', 'cells', 'components', 'narration', 'words', 'hand', 'scenes'];
const SCENE_FIELDS = ['id', 'name', 'cueWord', 'cueTicks', 'phrase', 'objects'];
const OBJECT_FIELDS = ['word', 'reveal', 'character'];
const REVEAL_FIELDS = ['mode', 'direction'];
const REVEAL_MODES = ['draw', 'wipe', 'fade', 'pop'];
const CUE_FORMS = ['cueWord', 'cueTicks', 'phrase'];

/** @param {unknown} v */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
/** @param {unknown} v */
const isText = (v) => typeof v === 'string' && v.trim() !== '';
/** @param {unknown} v */
const isCount = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0;
/** JSON Pointer segment. @param {string} s */
const seg = (s) => s.replace(/~/g, '~0').replace(/\//g, '~1');

/**
 * Check a parsed plan. Returns every problem found, or the plan.
 * @param {unknown} doc
 * @returns {{ ok: true, plan: ProductionPlan } | { ok: false, errors: PlanError[] }}
 */
export function validatePlan(doc) {
  /** @type {PlanError[]} */
  const errors = [];
  /** @param {string} code @param {string} path @param {string} message */
  const fail = (code, path, message) => { errors.push({ code, path, message }); };
  /** @param {Record<string, unknown>} obj @param {string[]} allowed @param {string} at */
  const unknown = (obj, allowed, at) => {
    for (const key of Object.keys(obj)) {
      if (!allowed.includes(key)) {
        fail('plan.unknown-field', `${at}/${seg(key)}`, `"${key}" is not a production plan field${at === '' ? '' : ` at ${at}`}.`);
      }
    }
  };

  if (!isObject(doc)) {
    return { ok: false, errors: [{ code: 'plan.not-object', path: '', message: 'The production plan must be a JSON object.' }] };
  }
  unknown(doc, TOP_FIELDS, '');
  if (doc.schemaVersion !== PLAN_SCHEMA_VERSION) {
    fail('plan.schema-version', '/schemaVersion', `schemaVersion must be ${PLAN_SCHEMA_VERSION}.`);
  }
  if (!isText(doc.id) || !/^[a-z0-9_]+$/.test(/** @type {string} */ (doc.id))) {
    fail('plan.id', '/id', 'id must be lower-case letters, digits and underscores, for example "week1_full".');
  }
  if (!isText(doc.name)) fail('plan.name', '/name', 'name must be a non-empty string.');
  for (const key of ['psd', 'cells', 'narration']) {
    if (!isText(doc[key])) fail('plan.path-missing', `/${key}`, `${key} must be a path.`);
  }
  for (const key of ['components', 'words', 'hand']) {
    if (doc[key] !== undefined && !isText(doc[key])) fail('plan.path-invalid', `/${key}`, `${key} must be a path when given.`);
  }

  if (!Array.isArray(doc.scenes) || doc.scenes.length === 0) {
    fail('plan.scenes', '/scenes', 'scenes must list at least one scene.');
  } else {
    /** @type {Set<string>} */
    const seen = new Set();
    doc.scenes.forEach((scene, i) => {
      const at = `/scenes/${i}`;
      if (!isObject(scene)) { fail('plan.scene', at, `Scene ${i} must be an object.`); return; }
      unknown(scene, SCENE_FIELDS, at);
      const id = scene.id;
      if (typeof id !== 'string' || !/^\d{3}$/.test(id)) {
        fail('plan.scene-id', `${at}/id`, `Scene ${i} needs a three-digit id, for example "003".`);
      } else if (seen.has(id)) {
        fail('plan.scene-duplicate', `${at}/id`, `Scene ${id} is listed twice.`);
      } else {
        seen.add(id);
      }
      if (scene.name !== undefined && !isText(scene.name)) fail('plan.scene-name', `${at}/name`, 'A scene name must be a non-empty string.');
      const forms = CUE_FORMS.filter((k) => scene[k] !== undefined);
      if (forms.length !== 1) {
        fail('plan.cue-form', at, `Scene ${typeof id === 'string' ? id : i} needs exactly one of cueWord, cueTicks or phrase${forms.length > 1 ? `; it has ${forms.join(' and ')}` : ''}.`);
      }
      if (scene.cueWord !== undefined && !isCount(scene.cueWord)) fail('plan.cue-word', `${at}/cueWord`, 'cueWord must be a word index (a whole number, 0 or more).');
      if (scene.cueTicks !== undefined && !isCount(scene.cueTicks)) fail('plan.cue-ticks', `${at}/cueTicks`, 'cueTicks must be a whole number of ticks, 0 or more.');
      if (scene.phrase === null) {
        // Decision 0048: a closing scene with no narration of its own starts
        // when the narration's last spoken word ends. So it can only be the
        // plan's last scene, and never its first, which starts at 0.
        const last = doc.scenes.length - 1;
        if (i !== last || i === 0) {
          const name = typeof id === 'string' ? id : String(i);
          fail('plan.no-words-position', `${at}/phrase`, i !== last
            ? `Scene ${name} has "phrase": null, but only the plan's last scene can have no words of its own (decision 0048).`
            : `Scene ${name} has "phrase": null, but it is the plan's first scene. A scene with no words of its own starts when the narration's last spoken word ends, so it must follow another scene (decision 0048).`);
        }
      } else if (scene.phrase !== undefined && !isText(scene.phrase)) {
        fail('plan.phrase', `${at}/phrase`, 'phrase must be the scene\'s opening words, or null for a closing scene with no words of its own.');
      } else if (scene.phrase !== undefined && phraseTokens(/** @type {string} */ (scene.phrase)).length < PHRASE_MIN_WORDS) {
        fail('plan.phrase-short', `${at}/phrase`, `A phrase needs at least ${PHRASE_MIN_WORDS} words (decision 0047); a shorter one is too easy to match in the wrong place.`);
      }
      if (scene.objects !== undefined) {
        if (!isObject(scene.objects)) {
          fail('plan.objects', `${at}/objects`, 'objects must map layer names to settings.');
        } else {
          for (const [layer, settings] of Object.entries(scene.objects)) {
            const oat = `${at}/objects/${seg(layer)}`;
            if (!isObject(settings)) { fail('plan.object', oat, `"${layer}" must map to an object of settings.`); continue; }
            unknown(settings, OBJECT_FIELDS, oat);
            if (settings.word !== undefined && settings.word !== null && !isCount(settings.word)) fail('plan.object-word', `${oat}/word`, 'word must be a word index (a whole number, 0 or more), or null to keep the object untied.');
            if (settings.character !== undefined && typeof settings.character !== 'boolean') fail('plan.object-character', `${oat}/character`, 'character must be true or false.');
            if (settings.reveal !== undefined) {
              const r = settings.reveal;
              if (!isObject(r)) {
                fail('plan.reveal', `${oat}/reveal`, 'reveal must be an object with a mode.');
              } else {
                unknown(r, REVEAL_FIELDS, `${oat}/reveal`);
                if (!REVEAL_MODES.includes(/** @type {string} */ (r.mode))) fail('plan.reveal-mode', `${oat}/reveal/mode`, `reveal mode must be one of ${REVEAL_MODES.join(', ')}.`);
                if (r.direction !== undefined && !isText(r.direction)) fail('plan.reveal-direction', `${oat}/reveal/direction`, 'reveal direction must be a string, for example "left-to-right".');
              }
            }
          }
        }
      }
    });
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, plan: /** @type {ProductionPlan} */ (/** @type {unknown} */ (doc)) };
}

/**
 * Check a plan and resolve its paths against the plan file's folder.
 * @param {unknown} doc
 * @param {string} planPath
 * @returns {{ ok: true } & ResolvedPlan | { ok: false, errors: PlanError[] }}
 */
export function resolvePlan(doc, planPath) {
  const checked = validatePlan(doc);
  if (!checked.ok) return checked;
  const base = dirname(resolve(planPath));
  /** @param {string | undefined} p */
  const at = (p) => (p === undefined ? null : (isAbsolute(p) ? p : resolve(base, p)));
  const plan = checked.plan;
  return {
    ok: true,
    plan,
    paths: {
      psd: /** @type {string} */ (at(plan.psd)),
      cells: /** @type {string} */ (at(plan.cells)),
      components: at(plan.components),
      narration: /** @type {string} */ (at(plan.narration)),
      words: at(plan.words),
      hand: at(plan.hand),
    },
  };
}
