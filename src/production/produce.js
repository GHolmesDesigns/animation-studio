// @ts-check
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkArtworkIntake } from '../scene/index.js';
import { prepareHandoff } from '../scene/prepare-handoff.js';
import { TICKS_PER_FRAME } from '../scene/timeline.js';
import { ProjectSession, remasterScene } from '../project/index.js';
import { transcribeToFile } from '../providers/stt.js';
import { runMotionReport } from '../motion-report/index.js';
import { resolvePlan } from './plan.js';
import { planNonPenReveal } from './plan-path-skip.js';
import { proposeApproveAndAssembleScene } from './trace-scene-paths.js';
import { applyTimeToNarration, penDelayTicks } from './time-to-narration.js';

export { penDelayTicks };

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

    const proposed = await run('paths', sceneNo, async () => {
      const planScene = plan.scenes.find((s) => s.id === sceneNo);
      const assembledDir = join(outDir, 'assembled', sceneNo);
      const traced = await proposeApproveAndAssembleScene({
        handoffDir,
        proposalsDir: join(outDir, 'proposals', sceneNo),
        assembledDir,
        resolveNote: 'Resolved automatically by the produce command.',
        // C089 / decision 0060: a plan wipe, fade or pop skips path tracing.
        skipAsPlanReveal: (layer) => {
          const planReveal = planNonPenReveal(planScene?.objects, layer.name);
          return planReveal ? planReveal.mode : null;
        },
      });
      if (!traced.ok) return { ok: false, errors: traced.errors };
      return {
        ok: true,
        value: {
          plans: traced.plans,
          regionsResolved: traced.regionsResolved,
          sceneWipeLayers: traced.sceneWipeLayers,
          assembledDir,
          scene: traced.scene,
          drawOrderLayers: traced.drawOrderLayers,
        },
        detail: traced.detail,
      };
    });
    if (!proposed.ok) return stop('paths', sceneNo, proposed.errors);
    const { regionsResolved } = proposed.value;
    sceneWipeNames.set(sceneNo, proposed.value.sceneWipeLayers);

    const built = await run('assemble', sceneNo, () => {
      const scene = remasterScene(
        proposed.value.scene,
        sceneIdOf(sceneNo),
        plan.scenes.find((s) => s.id === sceneNo)?.name ?? `Scene ${sceneNo}`,
      );
      return {
        ok: true,
        value: scene,
        detail: { paths: scene.paths.length, drawOrderLayers: proposed.value.drawOrderLayers },
      };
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

  // Decision 0047 / 0069: propose, set cues and object words, then fit each
  // scene into its narration window. Shared with the studio time-to-narration route.
  const proposalPath = join(outDir, 'proposal.json');
  const timed = await applyTimeToNarration(session, {
    plan,
    wordsSha256: words.value.sha256,
    sceneWipeNames,
    projectDir,
    runStep: run,
    onProposal: (proposalDoc) => {
      const text = `${JSON.stringify(proposalDoc, null, 2)}\n`;
      writeFileSync(proposalPath, text);
      input.onProposal?.(proposalDoc);
      return { detail: { sha256: sha256Text(text) } };
    },
  });
  if (!timed.ok) {
    return stop(timed.stoppedAt.step, timed.stoppedAt.scene, timed.errors, { projectDir });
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
