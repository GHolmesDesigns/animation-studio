// @ts-check
// Shared narration timing: propose cues and object words, set them, then fit
// each scene into its narration window (decisions 0047, 0048, 0051, 0064,
// 0067, and 0069). Used by `produce` and by POST /time-to-narration.

import { penStrokes } from '../scene/pen.js';
import { PEN_LIFT_TICKS, TICKS_PER_FRAME, TICKS_PER_SECOND } from '../scene/timeline.js';
import { DEFAULT_REVEAL_DURATION_TICKS } from '../project/reveal.js';
import { setObjectReveal } from '../project/cues.js';
import { layersInDrawOrder, proposeTimings } from './propose.js';

/**
 * @typedef {import('./plan.js').ProductionPlan} ProductionPlan
 * @typedef {import('./propose.js').Proposal} Proposal
 * @typedef {import('../project/session.js').ProjectSession} ProjectSession
 * @typedef {{ code: string, path?: string, message: string, minimumTicks?: number, availableTicks?: number, missingTicks?: number, layerId?: string }} TimingError
 * @typedef {{
 *   step: string,
 *   scene: string | null,
 *   ok: boolean,
 *   detail?: unknown,
 *   errors?: ReadonlyArray<TimingError>,
 * }} TimingStepEvent
 * @typedef {{
 *   sceneId: string,
 *   layerId: string,
 *   name: string,
 *   before: { cueTicks: number, wordIndex: number | null, drawDurationTicks: number | null },
 *   after: { cueTicks: number, wordIndex: number | null, drawDurationTicks: number | null },
 * }} OverwrittenObject
 * @typedef {{
 *   plan: ProductionPlan,
 *   wordsSha256?: string | null,
 *   sceneWipeNames?: Map<string, string[]>,
 *   projectSceneId?: (planSceneId: string) => string,
 *   projectDir?: string | null,
 *   keepPicks?: boolean,
 *   cutSceneIds?: ReadonlySet<string>,
 *   sceneStartOverride?: { sceneId: string, ticks: number },
 *   onStep?: (event: TimingStepEvent) => void,
 *   runStep?: (
 *     step: string,
 *     scene: string | null,
 *     fn: () => unknown,
 *   ) => Promise<{ ok: true, value: any } | { ok: false, errors: ReadonlyArray<TimingError> }>,
 *   onProposal?: (proposal: Proposal) => { detail?: Record<string, unknown> } | void,
 * }} ApplyTimingsInput
 */

/** Scene-change wipe: the default reveal, 15 frames, left to right (decision 0064). */
const SCENE_WIPE_TICKS = DEFAULT_REVEAL_DURATION_TICKS;
/**
 * The pen's entrance lift starts when the wipe ends, so the pen is off for
 * every frame of the wipe.
 */
const SCENE_WIPE_PEN_LEAD_TICKS = SCENE_WIPE_TICKS + PEN_LIFT_TICKS;
/** Word-level drawing starts must remain within 100 ms of the word (TL-04). */
const MAX_WORD_START_ERROR_TICKS = TICKS_PER_SECOND / 10;

/** @param {string} id */
const defaultProjectSceneId = (id) => `scn_${id}`;

/**
 * How far a fitted scene moves later so its pen stays off through the incoming wipe. A scene can only
 * move by whole frames and the pen must stay off for every frame of the wipe, so the delay rounds up.
 * @param {number} leadTicks
 * @param {number} firstPenStartTicks
 */
export function penDelayTicks(leadTicks, firstPenStartTicks) {
  return Math.ceil(Math.max(0, leadTicks - firstPenStartTicks) / TICKS_PER_FRAME) * TICKS_PER_FRAME;
}

/**
 * Pathless draw layers are the scene-wipe hold set (decision 0069): the pen
 * cannot draw them, and a non-pen reveal already owns its own entrance.
 * @param {{
 *   scene: {
 *     layers: ReadonlyArray<{ id: string, name: string }>,
 *     paths: ReadonlyArray<{ layerId: string }>,
 *   },
 *   objectCues: ReadonlyArray<{ layerId: string, reveal?: { mode: string } }>,
 * }} entry
 * @returns {string[]}
 */
export function discoverWipeLayerNames(entry) {
  /** @type {Set<string>} */
  const withPaths = new Set(entry.scene.paths.map((path) => path.layerId));
  /** @type {string[]} */
  const names = [];
  for (const layer of entry.scene.layers) {
    if (withPaths.has(layer.id)) continue;
    const cue = entry.objectCues.find((item) => item.layerId === layer.id);
    const mode = cue?.reveal?.mode ?? 'draw';
    if (mode === 'draw') names.push(layer.name);
  }
  return names;
}

/**
 * Snapshot object cues so a later apply can name every hand-set value it overwrote.
 * @param {NonNullable<ProjectSession['project']>} project
 */
function snapshotObjectTimings(project) {
  /** @type {Map<string, { cueTicks: number, wordIndex: number | null, drawDurationTicks: number | null, name: string }>} */
  const map = new Map();
  for (const entry of project.scenes) {
    for (const cue of entry.objectCues) {
      const layer = entry.scene.layers.find((item) => item.id === cue.layerId);
      map.set(`${entry.scene.id}\0${cue.layerId}`, {
        cueTicks: cue.cueTicks,
        wordIndex: cue.anchor?.wordIndex ?? null,
        drawDurationTicks: cue.drawDurationTicks,
        name: layer?.name ?? cue.layerId,
      });
    }
  }
  return map;
}

/**
 * @param {NonNullable<ProjectSession['project']>} project
 * @param {ReturnType<typeof snapshotObjectTimings>} before
 * @returns {OverwrittenObject[]}
 */
function overwrittenObjects(project, before) {
  /** @type {OverwrittenObject[]} */
  const changed = [];
  for (const entry of project.scenes) {
    for (const cue of entry.objectCues) {
      const key = `${entry.scene.id}\0${cue.layerId}`;
      const prior = before.get(key);
      if (!prior) continue;
      const after = {
        cueTicks: cue.cueTicks,
        wordIndex: cue.anchor?.wordIndex ?? null,
        drawDurationTicks: cue.drawDurationTicks,
      };
      if (
        prior.cueTicks === after.cueTicks
        && prior.wordIndex === after.wordIndex
        && prior.drawDurationTicks === after.drawDurationTicks
      ) {
        continue;
      }
      changed.push({
        sceneId: entry.scene.id,
        layerId: cue.layerId,
        name: prior.name,
        before: {
          cueTicks: prior.cueTicks,
          wordIndex: prior.wordIndex,
          drawDurationTicks: prior.drawDurationTicks,
        },
        after,
      });
    }
  }
  return changed;
}

/**
 * Propose scene cues and object words from the narration, set them on the
 * open session, and fit each scene into its narration window. Writes nothing
 * unless `projectDir` is set (produce saves after objects and after each fit).
 * A refusal leaves the in-memory session at the failed step; the caller that
 * opened from disk without saving keeps the project folder unchanged.
 * @param {ProjectSession} session
 * @param {ApplyTimingsInput} input
 * @returns {Promise<{
 *   ok: true,
 *   proposal: Proposal,
 *   cues: Array<{ scene: string, cueTicks: number, cueFrame: number, set: string, step: string, setByHand: boolean }>,
 *   objects: Array<{ scene: string, layer: string, reveal?: string, word?: number, wordSet?: 'rule' | 'plan', character?: boolean }>,
 *   overwrittenHandSet: OverwrittenObject[],
 * } | {
 *   ok: false,
 *   errors: ReadonlyArray<TimingError>,
 *   stoppedAt: { step: string, scene: string | null },
 * }>}
 */
export async function applyTimeToNarration(session, input) {
  const plan = input.plan;
  const projectSceneId = input.projectSceneId ?? defaultProjectSceneId;
  const projectDir = input.projectDir ?? null;
  const wordsSha256 = input.wordsSha256 ?? null;
  const keepPicks = input.keepPicks === true;
  const cutSceneIds = new Set(input.cutSceneIds ?? []);
  for (const entry of session.project?.scenes ?? []) {
    if (entry.transitionIn === 'cut') cutSceneIds.add(entry.scene.id);
  }
  /** @type {Map<string, string[]>} */
  const sceneWipeNames = input.sceneWipeNames ?? new Map();

  /**
   * @template T
   * @param {string} step
   * @param {string | null} scene
   * @param {() => Promise<{ ok: true, value: T, detail?: unknown } | { ok: false, errors: ReadonlyArray<TimingError> }> | { ok: true, value: T, detail?: unknown } | { ok: false, errors: ReadonlyArray<TimingError> }} fn
   * @returns {Promise<{ ok: true, value: T } | { ok: false, errors: ReadonlyArray<TimingError> }>}
   */
  const run = async (step, scene, fn) => {
    if (input.runStep) return input.runStep(step, scene, fn);
    /** @type {{ ok: true, value: T, detail?: unknown } | { ok: false, errors: ReadonlyArray<TimingError> }} */
    let result;
    try {
      result = await fn();
    } catch (error) {
      result = {
        ok: false,
        errors: [{ code: 'step.threw', message: error instanceof Error ? error.message : String(error) }],
      };
    }
    input.onStep?.({
      step,
      scene,
      ok: result.ok,
      ...(result.ok && result.detail !== undefined ? { detail: result.detail } : {}),
      ...(!result.ok ? { errors: result.errors } : {}),
    });
    return result.ok ? { ok: true, value: result.value } : { ok: false, errors: result.errors };
  };

  const project = session.project;
  if (project === null) {
    return {
      ok: false,
      errors: [{ code: 'project.missing', message: 'No project is open.' }],
      stoppedAt: { step: 'propose', scene: null },
    };
  }
  const before = snapshotObjectTimings(project);

  const proposal = await run('propose', null, () => {
    const r = proposeTimings({
      plan,
      words: session.project?.narration?.words ?? [],
      scenes: plan.scenes.map((s) => {
        const entry = session.project?.scenes.find((e) => e.scene.id === projectSceneId(s.id));
        return { id: s.id, layers: entry ? layersInDrawOrder(entry.scene) : [] };
      }),
      wordsSha256,
      narrationTicks: session.project?.narration?.durationTicks ?? null,
      cutSceneIds: new Set(plan.scenes.filter((s) => cutSceneIds.has(projectSceneId(s.id))).map((s) => s.id)),
    });
    if (!r.ok) return { ok: false, errors: r.errors };
    // An explicit one-frame exception is validated again before the full fit.
    const override = input.sceneStartOverride;
    if (override) {
      const i = r.proposal.scenes.findIndex((scene) => projectSceneId(scene.id) === override.sceneId);
      const scene = r.proposal.scenes[i];
      const previous = r.proposal.scenes[i - 1];
      const next = r.proposal.scenes[i + 1];
      const cue = scene?.cue;
      const opening = cue?.openingStartFrame;
      const previousEnd = cue?.previousEndFrame;
      if (!scene || !previous || !cue || cue.set !== 'rule' || opening === undefined || previousEnd === undefined
        || override.ticks !== cue.ticks + TICKS_PER_FRAME
        || override.ticks < Math.ceil(previousEnd) * TICKS_PER_FRAME
        || override.ticks > Math.floor(opening) * TICKS_PER_FRAME
        || override.ticks <= previous.cue.ticks
        || override.ticks >= (next?.cue.ticks ?? project.narration?.durationTicks ?? 0)) {
        return { ok: false, errors: [{ code: 'cue.exception-invalid', path: '/scenes',
          message: 'The proposed one-frame scene start no longer fits the opening word and preceding speech.' }] };
      }
      r.proposal.scenes[i] = { ...scene, cue: { ...cue, ticks: override.ticks, frame: override.ticks / TICKS_PER_FRAME } };
    }
    // A shortened lead can leave an anchored drawing inside the wipe and lift.
    // Refuse before changing the session or writing any part of the project.
    const words = project.narration?.words ?? [];
    const conflicts = r.proposal.scenes.flatMap((scene, i) => {
      if (scene.cue.step !== 'previous-end' || cutSceneIds.has(projectSceneId(scene.id))) return [];
      const entry = project.scenes.find((item) => item.scene.id === projectSceneId(scene.id));
      const planned = plan.scenes.find((item) => item.id === scene.id);
      if (!entry) return [];
      // Let the normal anchor validation name a pick before this cue.
      if (scene.objects.some((object) => object.set === 'plan' && object.word !== null
        && words[object.word]?.startTicks < scene.cue.ticks)) return [];
      const earliest = scene.cue.ticks + SCENE_WIPE_PEN_LEAD_TICKS;
      const gap = ((scene.cue.openingStartFrame ?? 0) - (scene.cue.previousEndFrame ?? 0))
        * TICKS_PER_FRAME / TICKS_PER_SECOND;
      // Resolve planned reveals first. A wipe collapses its strokes, so merely
      // removing the reveal marker would still hide a planned draw.
      let effective = project;
      for (const [name, settings] of Object.entries(planned?.objects ?? {})) {
        const layer = entry.scene.layers.find((item) => item.name === name);
        if (!settings.reveal || !layer) continue;
        const hasStrokes = entry.scene.paths.some((path) => path.layerId === layer.id);
        if (settings.reveal.mode === 'draw' && !hasStrokes) continue;
        const changed = setObjectReveal(effective, entry.scene.id, layer.id, settings.reveal);
        // The normal object validation will report an invalid planned reveal.
        if (!changed.ok) return [];
        effective = changed.project;
      }
      const timeline = effective.scenes.find((item) => item.scene.id === entry.scene.id)?.timeline;
      if (!timeline) return [];
      const penLayers = new Set(penStrokes(timeline).map((stroke) => stroke.layerId));
      return scene.objects.flatMap((object) => {
        if (object.word === null) return [];
        const word = words[object.word];
        const layer = entry.scene.layers.find((item) => item.name === object.layer);
        if (!word || !layer || earliest - word.startTicks <= MAX_WORD_START_ERROR_TICKS) return [];
        const reveal = planned?.objects?.[object.layer]?.reveal?.mode
          ?? entry.objectCues.find((cue) => cue.layerId === layer.id)?.reveal?.mode ?? 'draw';
        const hasPenPath = penLayers.has(layer.id);
        if (reveal !== 'draw' || !hasPenPath) return [];
        return [{ code: 'cue.drawing-no-gap', path: `/scenes/${i}/phrase`,
          message: `Scene ${scene.id}: the gap before the opening word is ${gap.toFixed(3)} s. The wipe and pen lift leave no time for "${object.layer}" to start within 0.10 s of its word. The timing was left unchanged.` }];
      });
    });
    if (conflicts.length > 0) return { ok: false, errors: conflicts };
    const fromHook = input.onProposal?.(r.proposal);
    const objects = r.proposal.scenes.flatMap((s) => s.objects);
    return {
      ok: true,
      value: r.proposal,
      detail: {
        ...(fromHook?.detail ?? {}),
        cuesByRule: r.proposal.scenes.filter((s) => s.cue.set === 'rule').length,
        objectsByRule: objects.filter((o) => o.set === 'rule').length,
        objectsInPlan: objects.filter((o) => o.set === 'plan').length,
      },
    };
  });
  if (!proposal.ok) {
    return { ok: false, errors: proposal.errors, stoppedAt: { step: 'propose', scene: null } };
  }
  const proposedScenes = proposal.value.scenes;

  const cues = await run('cues', null, () => {
    /** @type {Array<{ scene: string, cueTicks: number, cueFrame: number, set: string, step: string, setByHand: boolean }>} */
    const set = [];
    for (const p of proposedScenes) {
      if (cutSceneIds.has(projectSceneId(p.id))) {
        const transition = session.setSceneTransition(projectSceneId(p.id), 'cut');
        if (!transition.ok) return { ok: false, errors: transition.errors };
      }
      const r = session.setSceneCue(projectSceneId(p.id), p.cue.ticks);
      if (!r.ok) {
        return {
          ok: false,
          errors: r.errors.map((e) => ({ ...e, message: `Scene ${p.id}: ${e.message}` })),
        };
      }
      set.push({
        scene: p.id,
        cueTicks: p.cue.ticks,
        cueFrame: p.cue.frame,
        set: p.cue.set,
        step: p.cue.step,
        setByHand: p.cue.setByHand,
      });
    }
    return { ok: true, value: set, detail: set };
  });
  if (!cues.ok) {
    return { ok: false, errors: cues.errors, stoppedAt: { step: 'cues', scene: null } };
  }

  const objects = await run('objects', null, () => {
    /** @type {Array<{ scene: string, layer: string, reveal?: string, word?: number, wordSet?: 'rule' | 'plan', character?: boolean }>} */
    const applied = [];
    for (const s of plan.scenes) {
      const entry = session.project?.scenes.find((e) => e.scene.id === projectSceneId(s.id));
      if (!entry) {
        return {
          ok: false,
          errors: [{ code: 'scene.missing', message: `Scene ${s.id} is not in the project.` }],
        };
      }
      const proposed = new Map((proposedScenes.find((p) => p.id === s.id)?.objects ?? []).map((o) => [o.layer, o]));
      const planned = s.objects ?? {};
      for (const [name] of Object.entries(planned)) {
        if (!entry.scene.layers.some((l) => l.name === name)) {
          return {
            ok: false,
            errors: [{
              code: 'object.unknown-layer',
              path: `/scenes/${s.id}/objects/${name}`,
              message: `Scene ${s.id} has no layer named "${name}". Its layers are: ${entry.scene.layers.map((l) => l.name).join(', ')}.`,
            }],
          };
        }
      }
      const names = [
        ...Object.keys(planned),
        ...layersInDrawOrder(entry.scene).map((l) => l.name).filter((n) => !Object.hasOwn(planned, n)),
      ];
      for (const name of names) {
        const layer = /** @type {{ id: string }} */ (entry.scene.layers.find((l) => l.name === name));
        const settings = planned[name] ?? {};
        const hasStrokes = entry.scene.paths.some((path) => path.layerId === layer.id);
        if (settings.reveal && !(settings.reveal.mode === 'draw' && !hasStrokes)) {
          const r = session.setObjectReveal(entry.scene.id, layer.id, settings.reveal);
          if (!r.ok) {
            return {
              ok: false,
              errors: r.errors.map((e) => ({ ...e, message: `Scene ${s.id} "${name}": ${e.message}` })),
            };
          }
        }
        const word = proposed.get(name);
        if (word && word.word !== null) {
          // The studio passes a picked word as a plan word and keeps the mark on it
          // (decision 0089). `produce` plan words stay unmarked, as before.
          const picked = keepPicks && word.set === 'plan';
          const r = session.setObjectAnchor(entry.scene.id, layer.id, word.word, { picked });
          if (!r.ok) {
            return {
              ok: false,
              errors: r.errors.map((e) => ({
                ...e,
                message: picked
                  ? `Scene ${s.id} "${name}" (picked word ${word.word}): ${e.message} Clear the pick to time this drawing from the scene's opening word. Nothing was saved.`
                  : `Scene ${s.id} "${name}" (word ${word.word}, set by the ${word.set}): ${e.message}`,
              })),
            };
          }
        }
        applied.push({
          scene: s.id,
          layer: name,
          ...(settings.reveal ? { reveal: settings.reveal.mode } : {}),
          ...(word && word.word !== null ? { word: word.word, wordSet: word.set } : {}),
          ...(settings.character ? { character: true } : {}),
        });
      }
    }
    return {
      ok: true,
      value: applied,
      detail: { objects: applied.length, anchored: applied.filter((a) => a.word !== undefined).length },
    };
  });
  if (!objects.ok) {
    return { ok: false, errors: objects.errors, stoppedAt: { step: 'objects', scene: null } };
  }

  if (projectDir !== null) {
    const firstSave = await run('save', null, () => {
      const r = session.save(projectDir);
      return r.ok ? { ok: true, value: null } : { ok: false, errors: r.errors };
    });
    if (!firstSave.ok) {
      return { ok: false, errors: firstSave.errors, stoppedAt: { step: 'save', scene: null } };
    }
  }

  const narrationTicks = session.project?.narration?.durationTicks ?? 0;
  for (let i = 0; i < cues.value.length; i++) {
    const cue = cues.value[i];
    const proposed = proposedScenes[i];
    const end = i + 1 < cues.value.length ? cues.value[i + 1].cueTicks : narrationTicks;
    const windowTicks = end - cue.cueTicks;
    const fitted = await run('fit', cue.scene, () => {
      const sceneId = projectSceneId(cue.scene);
      const lead = i === 0 || cutSceneIds.has(sceneId) ? 0 : SCENE_WIPE_PEN_LEAD_TICKS;
      const tail = i + 1 < cues.value.length ? SCENE_WIPE_TICKS : 0;
      const ruled = proposed?.cue.step === 'lead' || proposed?.cue.step === 'previous-end';
      const wordLead = ruled && proposed?.cue.openingStartFrame !== undefined
        ? Math.max(0, Math.floor(proposed.cue.openingStartFrame) * TICKS_PER_FRAME - cue.cueTicks) : 0;
      if (ruled) {
        const atWord = session.setSceneCue(sceneId, cue.cueTicks + wordLead);
        if (!atWord.ok) {
          return {
            ok: false,
            errors: atWord.errors.map((error) => ({
              ...error,
              message: `Scene ${cue.scene}: ${error.message} No layer was wiped inside the scene.`,
            })),
          };
        }
      }
      const restoreCue = () => {
        if (ruled) session.setSceneCue(sceneId, cue.cueTicks);
      };
      const r = session.fitSceneDrawWindow(sceneId, windowTicks, {
        mode: 'paced',
        finishDense: { leadTicks: lead, tailTicks: tail },
      });
      if (!r.ok) {
        restoreCue();
        return {
          ok: false,
          errors: r.errors.map((error) => ({
            ...error,
            message: `Scene ${cue.scene}: ${error.message} No layer was wiped inside the scene.`,
          })),
        };
      }
      const entry = session.project?.scenes.find((scene) => scene.scene.id === sceneId);
      if (!entry) {
        return {
          ok: false,
          errors: [{ code: 'scene.missing', message: `Scene ${cue.scene} is not in the project.` }],
        };
      }
      const pen = penStrokes(entry.timeline);
      let delay = 0;
      if (pen.length > 0 && lead > 0) {
        const first = Math.min(...pen.map((stroke) => stroke.startTicks));
        delay = penDelayTicks(lead, first);
        // Fit at the opening word, then account for the actual scene lead.
        // The pen stays off during the wipe and lift when the gap is short.
        if (ruled) delay = Math.max(delay, wordLead);
      }
      if (pen.length > 0) {
        const last = Math.max(...pen.map((stroke) => stroke.endTicks)) + delay;
        if (last > windowTicks - tail) {
          restoreCue();
          const why = tail > 0
            ? `cannot finish its pen draws and still leave a 15-frame hold before the wipe`
            : `cannot keep the pen off during the scene wipe and still finish its draws`;
          return {
            ok: false,
            errors: [{
              code: 'hold.too-short',
              message: `Scene ${cue.scene} ${why}. No layer was wiped inside the scene.`,
            }],
          };
        }
      }
      if (delay > 0) {
        const delayed = session.delayScenePlayback(sceneId, delay, windowTicks);
        if (!delayed.ok) {
          restoreCue();
          return {
            ok: false,
            errors: delayed.errors.map((error) => ({
              ...error,
              message: `Scene ${cue.scene}: ${error.message} No layer was wiped inside the scene.`,
            })),
          };
        }
      }
      if (ruled) {
        const back = session.setSceneCue(sceneId, cue.cueTicks);
        if (!back.ok) {
          return {
            ok: false,
            errors: back.errors.map((error) => ({
              ...error,
              message: `Scene ${cue.scene}: ${error.message} No layer was wiped inside the scene.`,
            })),
          };
        }
      }
      /** @type {string[]} */
      const heldUntilWord = [];
      if (ruled) {
        const current = session.project?.scenes.find((scene) => scene.scene.id === sceneId);
        if (!current) {
          return {
            ok: false,
            errors: [{ code: 'scene.missing', message: `Scene ${cue.scene} is not in the project.` }],
          };
        }
        const names = sceneWipeNames.has(cue.scene)
          ? (sceneWipeNames.get(cue.scene) ?? [])
          : discoverWipeLayerNames(current);
        for (const name of names) {
          const layer = current.scene.layers.find((item) => item.name === name);
          if (!layer) {
            return {
              ok: false,
              errors: [{
                code: 'object.unknown-layer',
                message: `Scene ${cue.scene} has no scene-wipe layer named "${name}". No layer was wiped inside the scene.`,
              }],
            };
          }
          const held = session.setObjectVisibleFrom(sceneId, layer.id, wordLead, { source: 'rule' });
          if (!held.ok) {
            return {
              ok: false,
              errors: held.errors.map((error) => ({
                ...error,
                message: `Scene ${cue.scene} "${name}": ${error.message} No wipe, fade or pop was added.`,
              })),
            };
          }
          if (wordLead > 0) heldUntilWord.push(name);
        }
      }
      if (cutSceneIds.has(sceneId)) {
        const aligned = session.alignCutOpeningDrawing(sceneId);
        if (!aligned.ok) return { ok: false, errors: aligned.errors };
      }
      const recorded = session.recordMatchedObjectAnchors(sceneId);
      if (!recorded.ok) return { ok: false, errors: recorded.errors };
      if (projectDir !== null) {
        const saved = session.save(projectDir);
        if (!saved.ok) return { ok: false, errors: saved.errors };
      }
      const fit = /** @type {{ waits?: unknown[], pauses?: unknown[], dense?: { contoursOffPen: number, contoursOnPen: number, lineShareTraced: number, ceilingPxPerSecond: number } }} */ (r);
      return {
        ok: true,
        value: null,
        detail: {
          cueTicks: cue.cueTicks,
          cueFrame: cue.cueFrame,
          cueStep: proposed?.cue.step ?? cue.step,
          windowTicks,
          waits: fit.waits?.length ?? 0,
          pauses: fit.pauses?.length ?? 0,
          holdTicks: tail,
          penLeadTicks: delay,
          heldUntilWord,
          ...(fit.dense ? {
            dense: {
              contoursOffPen: fit.dense.contoursOffPen,
              contoursOnPen: fit.dense.contoursOnPen,
              lineShareTraced: Math.round(fit.dense.lineShareTraced * 1000) / 1000,
              ceilingPxPerSecond: fit.dense.ceilingPxPerSecond,
            },
          } : {}),
        },
      };
    });
    if (!fitted.ok) {
      return { ok: false, errors: fitted.errors, stoppedAt: { step: 'fit', scene: cue.scene }, proposal: proposal.value };
    }
  }

  const finalProject = session.project;
  if (finalProject === null) {
    return {
      ok: false,
      errors: [{ code: 'project.missing', message: 'No project is open.' }],
      stoppedAt: { step: 'fit', scene: null },
    };
  }

  return {
    ok: true,
    proposal: proposal.value,
    cues: cues.value,
    objects: objects.value,
    overwrittenHandSet: overwrittenObjects(finalProject, before),
  };
}
