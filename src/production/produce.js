// @ts-check
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assembleScene,
  checkArtworkIntake,
  importPreparedScene,
  ProposalSession,
  proposeFillSweeps,
  proposePaths,
} from '../scene/index.js';
import { prepareHandoff } from '../scene/prepare-handoff.js';
import { penStrokes } from '../scene/pen.js';
import { PEN_LIFT_TICKS, TICKS_PER_FRAME } from '../scene/timeline.js';
import { ProjectSession, remasterScene } from '../project/index.js';
import { DEFAULT_REVEAL_DURATION_TICKS } from '../project/reveal.js';
import { transcribeToFile } from '../providers/stt.js';
import { runMotionReport } from '../motion-report/index.js';
import { resolvePlan } from './plan.js';
import { planNonPenReveal } from './plan-path-skip.js';
import { CUE_LEAD_FRAMES, layersInDrawOrder, proposeTimings } from './propose.js';

/**
 * @typedef {import('./plan.js').PlanError} PlanError
 * @typedef {import('./plan.js').ProductionPlan} ProductionPlan
 * @typedef {{ code: string, path?: string, message: string }} ProduceError
 * @typedef {{
 *   step: string,
 *   scene: string | null,
 *   startedAt: string,
 *   endedAt: string,
 *   ms: number,
 *   ok: boolean,
 *   detail?: unknown,
 *   errors?: ReadonlyArray<ProduceError>,
 * }} StepEntry
 * @typedef {{
 *   planPath: string,
 *   outDir?: string,
 *   env?: NodeJS.ProcessEnv,
 *   runFilter?: (request: unknown) => unknown,
 *   now?: () => Date,
 *   onStep?: (entry: StepEntry) => void,
 *   onProposal?: (proposal: import('./propose.js').Proposal) => void,
 * }} ProduceInput
 * @typedef {{
 *   ok: boolean,
 *   outDir: string,
 *   runLogPath: string | null,
 *   projectDir?: string,
 *   proposalPath?: string,
 *   videoPath?: string,
 *   scenesPath?: string,
 *   reportDir?: string,
 *   handSetCues: string[],
 *   stoppedAt?: { step: string, scene: string | null },
 *   errors?: ReadonlyArray<ProduceError | PlanError>,
 * }} ProduceResult
 */

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Scene-change wipe: the default reveal, 15 frames, left to right (decision 0064). */
const SCENE_WIPE_TICKS = DEFAULT_REVEAL_DURATION_TICKS;
/**
 * The pen's entrance lift starts when the wipe ends, so the pen is off for
 * every frame of the wipe.
 */
const SCENE_WIPE_PEN_LEAD_TICKS = SCENE_WIPE_TICKS + PEN_LIFT_TICKS;
/** Decision 0069 cues a scene this far before its opening word: the same lead the pen already waits. */
const CUE_LEAD_TICKS = CUE_LEAD_FRAMES * TICKS_PER_FRAME;

/**
 * How far a fitted scene moves later so its pen stays off through the incoming wipe. A scene can only
 * move by whole frames and the pen must stay off for every frame of the wipe, so the delay rounds up.
 * @param {number} leadTicks
 * @param {number} firstPenStartTicks
 */
export function penDelayTicks(leadTicks, firstPenStartTicks) {
  return Math.ceil(Math.max(0, leadTicks - firstPenStartTicks) / TICKS_PER_FRAME) * TICKS_PER_FRAME;
}

/** Path-proposal refusals that mean the pen cannot draw the layer. */
const PEN_CANNOT_DRAW = new Set(['input.no-line-art', 'input.not-line-art', 'input.too-complex']);

/** @param {string} file */
const sha256File = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
/** @param {string} text */
const sha256Text = (text) => createHash('sha256').update(text).digest('hex');
/** @param {string} id */
const sceneIdOf = (id) => `scn_${id}`;

function repoCommit() {
  const r = spawnSync('git', ['-C', REPO, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

/**
 * The approval a produced scene carries: its assembled paths and draw order,
 * marked as approved by the produce command for this plan.
 * @param {import('../scene/import-prepared-scene.js').Scene} scene
 * @param {string} planSha256
 * @param {number} regionsResolved
 */
function approval(scene, planSha256, regionsResolved) {
  return /** @type {const} */ ({
    status: 'approved',
    sceneId: scene.id,
    sourceSha256: sha256Text(`produce:${planSha256}:${scene.id}:r1`),
    paths: scene.paths.map((p) => ({
      ...p,
      points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
    })),
    drawOrder: [...scene.drawOrder],
    reviewedRegions: [{
      id: 'reg_produce',
      note: `Produced from plan ${planSha256.slice(0, 12)}; ${regionsResolved} path regions resolved automatically.`,
    }],
    revision: 1,
  });
}

/**
 * Turn a production plan into an exported, scored cut: intake, handoffs,
 * path proposals, assembly, project with narration and words, the proposed
 * cues and object words (decision 0047, written to proposal.json), cues,
 * reveals, anchors, the paced fit for each scene, a left-to-right wipe
 * between scenes with the pen off (decision 0064), freeze, export and the
 * motion report.
 * Stops at the first refusal and leaves everything done so far in the output
 * folder, with the project saved at its last valid state.
 * @param {ProduceInput} input
 * @returns {Promise<ProduceResult>}
 */
export async function produce(input) {
  const now = input.now ?? (() => new Date());
  const planPath = resolve(input.planPath);
  /** @type {string[]} */
  const handSetCues = [];

  // The plan is checked before anything is written.
  let doc;
  try {
    doc = JSON.parse(readFileSync(planPath, 'utf8'));
  } catch (error) {
    return {
      ok: false, outDir: '', runLogPath: null, handSetCues,
      errors: [{ code: 'plan.unreadable', path: planPath, message: `The production plan could not be read as JSON: ${error instanceof Error ? error.message : String(error)}` }],
    };
  }
  const resolved = resolvePlan(doc, planPath);
  if (!resolved.ok) return { ok: false, outDir: '', runLogPath: null, handSetCues, errors: resolved.errors };
  const { plan, paths } = resolved;
  for (const [role, file] of /** @type {Array<[string, string | null]>} */ ([['psd', paths.psd], ['narration', paths.narration], ['words', paths.words], ['hand', paths.hand]])) {
    if (file !== null && !existsSync(file)) {
      return { ok: false, outDir: '', runLogPath: null, handSetCues, errors: [{ code: 'input.missing', path: `/${role}`, message: `The ${role} file "${file}" does not exist.` }] };
    }
  }
  for (const [role, dir] of /** @type {Array<[string, string | null]>} */ ([['cells', paths.cells], ['components', paths.components]])) {
    if (dir !== null && !existsSync(dir)) {
      return { ok: false, outDir: '', runLogPath: null, handSetCues, errors: [{ code: 'input.missing', path: `/${role}`, message: `The ${role} folder "${dir}" does not exist.` }] };
    }
  }

  const outDir = resolve(input.outDir ?? join(dirname(planPath), plan.id));
  if (existsSync(outDir) && readdirSync(outDir).length > 0) {
    return { ok: false, outDir, runLogPath: null, handSetCues, errors: [{ code: 'output.exists', path: outDir, message: `The output folder "${outDir}" already has files; choose a new or empty folder.` }] };
  }
  mkdirSync(outDir, { recursive: true });

  for (const scene of plan.scenes) if (scene.cueTicks !== undefined) handSetCues.push(scene.id);
  const planSha256 = sha256File(planPath);
  const runLogPath = join(outDir, 'run-log.json');
  /** @type {StepEntry[]} */
  const steps = [];
  const inputs = [
    { role: 'plan', path: planPath, sha256: planSha256 },
    { role: 'psd', path: paths.psd, sha256: sha256File(paths.psd) },
    { role: 'narration', path: paths.narration, sha256: sha256File(paths.narration) },
    ...(paths.words ? [{ role: 'words', path: paths.words, sha256: sha256File(paths.words) }] : []),
    ...(paths.hand ? [{ role: 'hand', path: paths.hand, sha256: sha256File(paths.hand) }] : []),
  ];
  const runLog = {
    kind: 'animation-studio.produce-run',
    schemaVersion: 1,
    planId: plan.id,
    planSha256,
    repoCommit: repoCommit(),
    inputs,
    folders: { cells: paths.cells, components: paths.components },
    cues: plan.scenes.map((s) => ({
      scene: s.id,
      form: s.cueTicks !== undefined ? 'cueTicks' : (s.cueWord !== undefined ? 'cueWord' : 'phrase'),
      value: s.cueTicks ?? s.cueWord ?? s.phrase,
      setByHand: s.cueTicks !== undefined,
    })),
    steps,
    result: /** @type {'running' | 'ok' | 'stopped'} */ ('running'),
  };
  const writeLog = () => writeFileSync(runLogPath, `${JSON.stringify(runLog, null, 2)}\n`);
  writeLog();

  /**
   * Run one step, log it, and return its value or the errors that stop the run.
   * @template T
   * @param {string} step
   * @param {string | null} scene
   * @param {() => Promise<{ ok: true, value: T, detail?: unknown } | { ok: false, errors: ReadonlyArray<ProduceError> }> | { ok: true, value: T, detail?: unknown } | { ok: false, errors: ReadonlyArray<ProduceError> }} fn
   * @returns {Promise<{ ok: true, value: T } | { ok: false, errors: ReadonlyArray<ProduceError> }>}
   */
  const run = async (step, scene, fn) => {
    const started = now();
    const t0 = performance.now();
    /** @type {{ ok: true, value: T, detail?: unknown } | { ok: false, errors: ReadonlyArray<ProduceError> }} */
    let result;
    try {
      result = await fn();
    } catch (error) {
      result = { ok: false, errors: [{ code: 'step.threw', message: error instanceof Error ? error.message : String(error) }] };
    }
    /** @type {StepEntry} */
    const entry = {
      step, scene, startedAt: started.toISOString(), endedAt: now().toISOString(),
      ms: Math.round(performance.now() - t0), ok: result.ok,
    };
    if (result.ok && result.detail !== undefined) entry.detail = result.detail;
    if (!result.ok) entry.errors = result.errors;
    steps.push(entry);
    writeLog();
    input.onStep?.(entry);
    return result.ok ? { ok: true, value: result.value } : { ok: false, errors: result.errors };
  };
  /**
   * @param {string} step
   * @param {string | null} scene
   * @param {ReadonlyArray<ProduceError | PlanError>} errors
   * @param {Partial<ProduceResult>} [extra]
   * @returns {ProduceResult}
   */
  const stop = (step, scene, errors, extra = {}) => {
    runLog.result = 'stopped';
    writeLog();
    return { ok: false, outDir, runLogPath, handSetCues, stoppedAt: { step, scene }, errors, ...extra };
  };

  // 1. Artwork intake.
  const ids = plan.scenes.map((s) => s.id);
  const intake = await run('intake', null, () => {
    const r = checkArtworkIntake({ psdPath: paths.psd, cellsDir: paths.cells, componentsDir: paths.components ?? undefined, scenes: ids });
    return r.ok
      ? { ok: true, value: r, detail: r.scenes.map((s) => ({ scene: s.scene, ssim: s.ssim })) }
      : { ok: false, errors: r.errors };
  });
  if (!intake.ok) return stop('intake', null, intake.errors);

  // 2-3. Handoff, proposals and assembly for each scene.
  /** @type {Array<{ id: string, scene: import('../scene/import-prepared-scene.js').Scene, regionsResolved: number }>} */
  const assembled = [];
  /** Layer names the pen cannot draw, by scene number. Decision 0069 holds these until the word. */
  /** @type {Map<string, string[]>} */
  const sceneWipeNames = new Map();
  for (const sceneNo of ids) {
    const handoffDir = join(outDir, 'handoffs', sceneNo);
    const prepared = await run('handoff', sceneNo, () => {
      const r = prepareHandoff({ psdPath: paths.psd, cellsDir: paths.cells, componentsDir: paths.components ?? undefined, scene: sceneNo, outDir: handoffDir, name: `Scene ${sceneNo}` });
      return r.ok ? { ok: true, value: r, detail: { layers: r.layers.length, drawOrder: r.drawOrder } } : { ok: false, errors: r.errors };
    });
    if (!prepared.ok) return stop('handoff', sceneNo, prepared.errors);

    const proposed = await run('paths', sceneNo, () => {
      const opened = importPreparedScene(handoffDir);
      if (!opened.ok) return { ok: false, errors: opened.errors };
      const planScene = plan.scenes.find((s) => s.id === sceneNo);
      /** @type {Array<{ layerId: string, planDir: string }>} */
      const plans = [];
      /** @type {Array<{ layer: string, ink: number, fill: number, regionsResolved: number }>} */
      const perLayer = [];
      /** @type {Array<{ layer: string, reveal: string }>} */
      const skipped = [];
      /** @type {Array<{ layer: string, code: string }>} */
      const sceneWipe = [];
      for (const layer of opened.scene.layers) {
        // C089 / decision 0060: a plan wipe, fade or pop skips path tracing.
        // The layer stays in the handoff and assembled scene; setObjectReveal
        // applies the reveal to the layer PNG with no pen strokes.
        const planReveal = planNonPenReveal(planScene?.objects, layer.name);
        if (planReveal) {
          skipped.push({ layer: layer.name, reveal: planReveal.mode });
          continue;
        }
        const inkDir = join(outDir, 'proposals', sceneNo, `${layer.id}-ink`);
        const planDir = join(outDir, 'proposals', sceneNo, layer.id);
        const ink = proposePaths({ sourcePath: join(handoffDir, layer.file), outDir: inkDir, name: layer.name });
        if (!ink.ok) {
          // Decision 0064: a layer the pen cannot draw rides the scene-change
          // wipe. It is not given an in-scene wipe while other layers draw.
          const code = ink.errors[0]?.code ?? '';
          if (PEN_CANNOT_DRAW.has(code)) {
            sceneWipe.push({ layer: layer.name, code });
            continue;
          }
          return { ok: false, errors: ink.errors.map((e) => ({ ...e, message: `${layer.name}: ${e.message}` })) };
        }
        const fill = proposeFillSweeps({ sceneDir: inkDir, outDir: planDir, name: layer.name });
        if (!fill.ok) return { ok: false, errors: fill.errors.map((e) => ({ ...e, message: `${layer.name}: ${e.message}` })) };
        const session = new ProposalSession();
        const open = session.open(planDir);
        if (!open.ok) return { ok: false, errors: open.errors };
        const unresolved = session.view().proposal.regions.filter((r) => !r.resolved);
        for (const region of unresolved) {
          const done = session.resolveRegion(region.id, 'Resolved automatically by the produce command.');
          if (!done.ok) return { ok: false, errors: done.errors };
        }
        const approved = session.approve();
        if (!approved.ok) return { ok: false, errors: approved.errors };
        plans.push({ layerId: layer.id, planDir });
        perLayer.push({
          layer: layer.name,
          ink: approved.plan.paths.filter((p) => p.pass === 'ink').length,
          fill: approved.plan.paths.filter((p) => p.pass === 'fill').length,
          regionsResolved: unresolved.length,
        });
      }
      const regionsResolved = perLayer.reduce((sum, l) => sum + l.regionsResolved, 0);
      return {
        ok: true,
        value: { plans, regionsResolved, sceneWipeLayers: sceneWipe.map((row) => row.layer) },
        detail: {
          regionsResolved,
          layers: perLayer,
          ...(skipped.length > 0 ? { skippedPathTracing: skipped } : {}),
          ...(sceneWipe.length > 0 ? { sceneWipeLayers: sceneWipe } : {}),
        },
      };
    });
    if (!proposed.ok) return stop('paths', sceneNo, proposed.errors);
    const { regionsResolved } = proposed.value;
    sceneWipeNames.set(sceneNo, proposed.value.sceneWipeLayers);

    const assembledDir = join(outDir, 'assembled', sceneNo);
    const built = await run('assemble', sceneNo, () => {
      const r = assembleScene({ handoffDir, plans: proposed.value.plans, outDir: assembledDir });
      if (!r.ok) return { ok: false, errors: r.errors };
      const opened = importPreparedScene(assembledDir);
      if (!opened.ok) return { ok: false, errors: opened.errors };
      const scene = remasterScene(opened.scene, sceneIdOf(sceneNo), plan.scenes.find((s) => s.id === sceneNo)?.name ?? `Scene ${sceneNo}`);
      return { ok: true, value: scene, detail: { paths: scene.paths.length, drawOrderLayers: r.drawOrderLayers } };
    });
    if (!built.ok) return stop('assemble', sceneNo, built.errors);
    assembled.push({ id: sceneNo, scene: built.value, regionsResolved });
  }

  // 4-5. Project, narration and words.
  const projectDir = join(outDir, 'project');
  const session = new ProjectSession();
  const created = await run('project', null, () => {
    const r = session.create(plan.id, plan.name, assembled.map((a) => ({ scene: a.scene, approval: approval(a.scene, planSha256, a.regionsResolved) })));
    if (!r.ok) return { ok: false, errors: r.errors };
    const n = session.importNarration(paths.narration);
    if (!n.ok) return { ok: false, errors: n.errors };
    return { ok: true, value: null };
  });
  if (!created.ok) return stop('project', null, created.errors);

  const words = await run('words', null, () => {
    let wordsPath = paths.words;
    let source = 'plan';
    if (wordsPath === null) {
      const narration = session.project?.narration;
      if (!narration) return { ok: false, errors: [{ code: 'narration.missing', message: 'The project has no narration to transcribe.' }] };
      wordsPath = join(outDir, 'words.json');
      const t = transcribeToFile({
        audio: paths.narration,
        outPath: wordsPath,
        env: input.env,
        runFilter: /** @type {any} */ (input.runFilter),
        narrationSha256: narration.sha256,
        durationTicks: narration.durationTicks,
      });
      if (!t.ok) return { ok: false, errors: t.errors };
      source = 'transcribed';
    }
    const r = session.importNarrationWords(wordsPath);
    if (!r.ok) return { ok: false, errors: r.errors };
    const sha256 = sha256File(wordsPath);
    return { ok: true, value: { sha256 }, detail: { source, words: session.project?.narration?.words?.length ?? 0, sha256 } };
  });
  if (!words.ok) return stop('words', null, words.errors);

  // Decision 0047: each scene's cue and each object's word, proposed from the
  // narration before anything is set. A value in the plan is used as written.
  const proposalPath = join(outDir, 'proposal.json');
  const proposal = await run('propose', null, () => {
    const r = proposeTimings({
      plan,
      words: session.project?.narration?.words ?? [],
      scenes: plan.scenes.map((s) => {
        const entry = session.project?.scenes.find((e) => e.scene.id === sceneIdOf(s.id));
        return { id: s.id, layers: entry ? layersInDrawOrder(entry.scene) : [] };
      }),
      wordsSha256: words.value.sha256,
      narrationTicks: session.project?.narration?.durationTicks ?? null,
    });
    if (!r.ok) return { ok: false, errors: r.errors };
    const text = `${JSON.stringify(r.proposal, null, 2)}\n`;
    writeFileSync(proposalPath, text);
    input.onProposal?.(r.proposal);
    const objects = r.proposal.scenes.flatMap((s) => s.objects);
    return {
      ok: true,
      value: r.proposal,
      detail: {
        sha256: sha256Text(text),
        cuesByRule: r.proposal.scenes.filter((s) => s.cue.set === 'rule').length,
        objectsByRule: objects.filter((o) => o.set === 'rule').length,
        objectsInPlan: objects.filter((o) => o.set === 'plan').length,
      },
    };
  });
  if (!proposal.ok) return stop('propose', null, proposal.errors);
  const proposedScenes = proposal.value.scenes;

  // Scene cues, in plan order.
  const cues = await run('cues', null, () => {
    /** @type {Array<{ scene: string, cueTicks: number, cueFrame: number, set: string, step: string, setByHand: boolean }>} */
    const set = [];
    for (const p of proposedScenes) {
      const r = session.setSceneCue(sceneIdOf(p.id), p.cue.ticks);
      if (!r.ok) return { ok: false, errors: r.errors.map((e) => ({ ...e, message: `Scene ${p.id}: ${e.message}` })) };
      set.push({ scene: p.id, cueTicks: p.cue.ticks, cueFrame: p.cue.frame, set: p.cue.set, step: p.cue.step, setByHand: p.cue.setByHand });
    }
    return { ok: true, value: set, detail: set };
  });
  if (!cues.ok) return stop('cues', null, cues.errors);

  // Object reveals and anchors, by layer name: the plan's objects in the plan's
  // order (as before decision 0047), then the scene's other layers in draw
  // order. Each takes the plan's word when it gives one, else the proposal's.
  const objects = await run('objects', null, () => {
    /** @type {Array<{ scene: string, layer: string, reveal?: string, word?: number, wordSet?: 'rule' | 'plan', character?: boolean }>} */
    const applied = [];
    for (const s of plan.scenes) {
      const entry = session.project?.scenes.find((e) => e.scene.id === sceneIdOf(s.id));
      if (!entry) return { ok: false, errors: [{ code: 'scene.missing', message: `Scene ${s.id} is not in the project.` }] };
      const proposed = new Map((proposedScenes.find((p) => p.id === s.id)?.objects ?? []).map((o) => [o.layer, o]));
      const planned = s.objects ?? {};
      for (const [name, settings] of Object.entries(planned)) {
        if (!entry.scene.layers.some((l) => l.name === name)) {
          return { ok: false, errors: [{ code: 'object.unknown-layer', path: `/scenes/${s.id}/objects/${name}`, message: `Scene ${s.id} has no layer named "${name}". Its layers are: ${entry.scene.layers.map((l) => l.name).join(', ')}.` }] };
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
        // A pathless layer is already draw by default. Setting draw again is
        // refused, and decision 0064 leaves it on the scene wipe instead.
        if (settings.reveal && !(settings.reveal.mode === 'draw' && !hasStrokes)) {
          const r = session.setObjectReveal(entry.scene.id, layer.id, settings.reveal);
          if (!r.ok) return { ok: false, errors: r.errors.map((e) => ({ ...e, message: `Scene ${s.id} "${name}": ${e.message}` })) };
        }
        const word = proposed.get(name);
        if (word && word.word !== null) {
          const r = session.setObjectAnchor(entry.scene.id, layer.id, word.word);
          if (!r.ok) return { ok: false, errors: r.errors.map((e) => ({ ...e, message: `Scene ${s.id} "${name}" (word ${word.word}, set by the ${word.set}): ${e.message}` })) };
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
    return { ok: true, value: applied, detail: { objects: applied.length, anchored: applied.filter((a) => a.word !== undefined).length } };
  });
  if (!objects.ok) return stop('objects', null, objects.errors);

  const firstSave = await run('save', null, () => {
    const r = session.save(projectDir);
    return r.ok ? { ok: true, value: null } : { ok: false, errors: r.errors };
  });
  if (!firstSave.ok) return stop('save', null, firstSave.errors);

  // The paced fit, scene by scene, into the narration window (decisions 0047 and 0069).
  // Each window runs from this scene's cue to the next cue, so the first scene's
  // window is 21 frames shorter and the last scene's 21 frames longer than when
  // a later scene started on its word. Decision 0064: do not add an in-scene wipe
  // to buy time. A scene that cannot finish its pen draws and still hold for the
  // scene wipe stops by name.
  const narrationTicks = session.project?.narration?.durationTicks ?? 0;
  for (let i = 0; i < cues.value.length; i++) {
    const cue = cues.value[i];
    const proposed = proposedScenes[i];
    const end = i + 1 < cues.value.length ? cues.value[i + 1].cueTicks : narrationTicks;
    const windowTicks = end - cue.cueTicks;
    const fitted = await run('fit', cue.scene, () => {
      const sceneId = sceneIdOf(cue.scene);
      const lead = i === 0 ? 0 : SCENE_WIPE_PEN_LEAD_TICKS;
      const tail = i + 1 < cues.value.length ? SCENE_WIPE_TICKS : 0;
      // Decision 0069: fit a rule-cued scene with its cue on the opening word, using
      // the window the earlier cue gives it. The cue then moves back by the lead, so
      // the one pen delay lands the first stroke on the word. No second delay is added.
      const ruled = proposed?.cue.step === 'lead';
      if (ruled) {
        const atWord = session.setSceneCue(sceneId, cue.cueTicks + CUE_LEAD_TICKS);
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
      // Decision 0067: a scene the fit would refuse as too dense finishes by tracing its longest
      // contours, faster. A scene that fits is fitted as before, and no in-scene wipe is added.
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
      if (!entry) return { ok: false, errors: [{ code: 'scene.missing', message: `Scene ${cue.scene} is not in the project.` }] };
      const pen = penStrokes(entry.timeline);
      let delay = 0;
      if (pen.length > 0 && lead > 0) {
        const first = Math.min(...pen.map((stroke) => stroke.startTicks));
        delay = penDelayTicks(lead, first);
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
        const names = sceneWipeNames.get(cue.scene) ?? [];
        const current = session.project?.scenes.find((scene) => scene.scene.id === sceneId);
        if (!current) return { ok: false, errors: [{ code: 'scene.missing', message: `Scene ${cue.scene} is not in the project.` }] };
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
          const held = session.setObjectVisibleFrom(sceneId, layer.id, CUE_LEAD_TICKS);
          if (!held.ok) {
            return {
              ok: false,
              errors: held.errors.map((error) => ({
                ...error,
                message: `Scene ${cue.scene} "${name}": ${error.message} No wipe, fade or pop was added.`,
              })),
            };
          }
          heldUntilWord.push(name);
        }
      }
      const saved = session.save(projectDir);
      if (!saved.ok) return { ok: false, errors: saved.errors };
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
    if (!fitted.ok) return stop('fit', cue.scene, fitted.errors, { projectDir });
  }

  // Freeze and export.
  const videoPath = join(outDir, `${plan.id}.mp4`);
  const frozen = await run('freeze', null, () => {
    const r = session.freeze(plan.id, { penManifest: paths.hand });
    return r.ok ? { ok: true, value: null } : { ok: false, errors: r.errors };
  });
  if (!frozen.ok) return stop('freeze', null, frozen.errors, { projectDir });
  const exported = await run('export', null, async () => {
    const r = await session.exportSnapshot(plan.id, videoPath);
    if (!r.ok) return { ok: false, errors: r.errors };
    return { ok: true, value: null, detail: { frames: r.artifact?.frameCount ?? null, sha256: sha256File(videoPath) } };
  });
  if (!exported.ok) return stop('export', null, exported.errors, { projectDir });

  // Scene starts for the report come from the project's own cues and the plan's character flags.
  const scenesPath = join(outDir, 'scenes.json');
  const starts = await run('scene-starts', null, () => {
    const scenes = plan.scenes.map((s) => {
      const entry = session.project?.scenes.find((e) => e.scene.id === sceneIdOf(s.id));
      const character = new Set(Object.entries(s.objects ?? {}).filter(([, o]) => o.character === true).map(([n]) => n));
      return {
        id: s.id,
        startFrame: (entry?.cueTicks ?? 0) / TICKS_PER_FRAME,
        characterLayerIds: (entry?.scene.layers ?? []).filter((l) => character.has(l.name)).map((l) => l.id),
      };
    });
    writeFileSync(scenesPath, `${JSON.stringify({ scenes }, null, 2)}\n`);
    return { ok: true, value: null };
  });
  if (!starts.ok) return stop('scene-starts', null, starts.errors, { projectDir, videoPath });

  const reportDir = join(outDir, 'report');
  const report = await run('report', null, async () => {
    const r = await runMotionReport({ videoPath, scenesPath, outDir: reportDir, projectPath: projectDir, stillsDir: paths.cells });
    if (!r.ok) return { ok: false, errors: r.errors };
    return { ok: true, value: null, detail: { sha256: sha256File(join(reportDir, 'motion-report.json')) } };
  });
  if (!report.ok) return stop('report', null, report.errors, { projectDir, videoPath, scenesPath });

  runLog.result = 'ok';
  writeLog();
  return { ok: true, outDir, runLogPath, projectDir, proposalPath, videoPath, scenesPath, reportDir, handSetCues };
}
