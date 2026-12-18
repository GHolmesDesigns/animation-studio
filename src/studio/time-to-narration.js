// @ts-check
// Time every scene and object to the narration on the studio API (decision
// 0077 / C129). Calls the same applyTimeToNarration path `produce` uses.
// Progress is NDJSON. A refusal writes nothing.

import { createHash } from 'node:crypto';
import { PHRASE_MIN_WORDS, phraseTokens, spokenWords } from '../production/phrase.js';
import { applyTimeToNarration } from '../production/time-to-narration.js';
import { ProjectSession } from '../project/session.js';
import { penStrokes } from '../scene/pen.js';
import { DEFAULT_REVEAL_DURATION_TICKS } from '../project/reveal.js';
import { resolveProjectPath, studioError } from './paths.js';
import { snapshotStudioTree } from './history.js';
import { clearStudioProjectCache, saveStudioSession, studioProjectSummary } from './projects.js';
import { studioTimeMessage } from './time-messages.js';
import { nearMissCandidate, nearMissFitIsSafe, nearMissMessage } from './near-miss-fit.js';

/**
 * @typedef {import('./paths.js').StudioError} StudioError
 * @typedef {import('node:http').IncomingMessage} IncomingMessage
 * @typedef {import('node:http').ServerResponse} ServerResponse
 * @typedef {{ sceneId: string, phrase: string | null }} TimeSceneInput
 * @typedef {(event: {
 *   type: 'progress',
 *   step: string,
 *   scene: string | null,
 *   detail?: unknown,
 * }) => void} ProgressWriter
 */

/**
 * @param {string} projectsDir
 * @param {string} projectId
 */
function openSession(projectsDir, projectId) {
  const resolved = resolveProjectPath(projectsDir, projectId);
  if (!resolved.ok) return resolved;
  const session = new ProjectSession();
  const opened = session.open(resolved.directory);
  if (!opened.ok) {
    return {
      ok: /** @type {const} */ (false),
      errors: opened.errors.map((error) => studioError(error.code, error.path ?? '/', error.message)),
    };
  }
  if (session.project === null) {
    return {
      ok: /** @type {const} */ (false),
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
  return { ok: /** @type {const} */ (true), session, directory: resolved.directory, id: resolved.id };
}

/**
 * @param {import('../project/io.js').Project} project
 * @param {ReadonlyArray<TimeSceneInput>} scenes
 * @returns {StudioError[]}
 */
function validateSceneList(project, scenes) {
  /** @type {StudioError[]} */
  const errors = [];
  if (scenes.length !== project.scenes.length) {
    errors.push(studioError(
      'body.invalid',
      '/scenes',
      `scenes must list every project scene once (expected ${project.scenes.length}, got ${scenes.length}).`,
    ));
    return errors;
  }
  for (let i = 0; i < scenes.length; i += 1) {
    const want = project.scenes[i].scene.id;
    const got = scenes[i].sceneId;
    if (got !== want) {
      errors.push(studioError(
        'body.invalid',
        `/scenes/${i}/sceneId`,
        `Scenes must follow project order. Expected ${project.scenes[i].scene.name} in position ${i + 1}.`,
      ));
    }
  }
  return errors;
}

/**
 * @param {ReadonlyArray<TimeSceneInput>} scenes
 * @param {import('../project/io.js').Project} project
 * @returns {StudioError[]}
 */
function validatePhrases(scenes, project) {
  /** @type {StudioError[]} */
  const errors = [];
  for (let i = 0; i < scenes.length; i += 1) {
    const phrase = scenes[i].phrase;
    if (phrase === null) continue;
    const tokens = phraseTokens(phrase);
    if (tokens.length < PHRASE_MIN_WORDS) {
      errors.push(studioError(
        'plan.phrase-short',
        `/scenes/${i}/phrase`,
        `Scene ${project.scenes[i].scene.name}: the phrase "${phrase}" has ${tokens.length} word${tokens.length === 1 ? '' : 's'}, and needs at least ${PHRASE_MIN_WORDS}.`,
      ));
    }
  }
  return errors;
}

/**
 * The words a person picked for this scene's drawings, by layer name, written
 * the way a `produce` plan writes an object's `word` (decision 0089). A tie set
 * by the rule is not here: those drawings take the scene's opening word again.
 * @param {import('../project/io.js').Project['scenes'][number]} entry
 * @returns {Record<string, { word: number }>}
 */
function pickedWords(entry) {
  /** @type {Record<string, { word: number }>} */
  const picked = {};
  for (const cue of entry.objectCues) {
    if (cue.anchor === null || cue.anchorPicked !== true) continue;
    const layer = entry.scene.layers.find((item) => item.id === cue.layerId);
    if (layer && !Object.hasOwn(picked, layer.name)) picked[layer.name] = { word: cue.anchor.wordIndex };
  }
  return picked;
}

/**
 * The persisted scene state that a match can change. The rendered timeline is
 * derived from these fields and is deliberately excluded.
 * @param {NonNullable<ProjectSession['project']>} value
 */
function matchStateIdentity(value) {
  return value.scenes.map((entry) => ({
    id: entry.scene.id, name: entry.scene.name, layers: entry.scene.layers, paths: entry.scene.paths,
    drawOrder: entry.scene.drawOrder, cueTicks: entry.cueTicks, holdTicks: entry.holdTicks,
    transitionIn: entry.transitionIn, timing: entry.timing, objectCues: entry.objectCues,
    approval: entry.approval, phrase: entry.phrase,
  }));
}

/**
 * Time the open project to the narration. Saves only on success.
 * @param {string} projectsDir
 * @param {string} projectId
 * @param {{ scenes: ReadonlyArray<TimeSceneInput>, cutSceneIds?: string[], cutProposalId?: string, nearMissId?: string }} body
 * @param {{ onProgress?: ProgressWriter, nowTicks?: number }} [options]
 */
export async function timeStudioToNarration(projectsDir, projectId, body, options = {}) {
  let opened = openSession(projectsDir, projectId);
  if (!opened.ok) return opened;
  const project = opened.session.project;
  if (project === null) {
    return {
      ok: /** @type {const} */ (false),
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }

  if (project.narration === null) {
    return {
      ok: /** @type {const} */ (false),
      errors: [studioError('narration.missing', '/narration', 'This project has no narration to time to.')],
    };
  }
  const words = project.narration.words;
  if (!words || words.length === 0) {
    return {
      ok: /** @type {const} */ (false),
      errors: [studioError(
        'anchor.no-words',
        '/narration/words',
        'This project has no narration words. Transcribe or import words before timing.',
      )],
    };
  }

  const sceneErrors = validateSceneList(project, body.scenes);
  if (sceneErrors.length > 0) return { ok: /** @type {const} */ (false), errors: sceneErrors };
  const phraseErrors = validatePhrases(body.scenes, project);
  if (phraseErrors.length > 0) return { ok: /** @type {const} */ (false), errors: phraseErrors };

  const wordsSha256 = project.narration.wordsSource?.narrationSha256
    ?? createHash('sha256').update(JSON.stringify(words)).digest('hex');

  /** @type {import('../production/plan.js').ProductionPlan} */
  const plan = {
    schemaVersion: 1,
    id: project.id,
    name: project.name,
    psd: 'studio',
    cells: 'studio',
    narration: 'studio',
    scenes: body.scenes.map((scene, index) => {
      const picked = pickedWords(project.scenes[index]);
      return {
        id: scene.sceneId,
        phrase: scene.phrase,
        ...(Object.keys(picked).length > 0 ? { objects: picked } : {}),
      };
    }),
  };

  /** @param {ProjectSession} session @param {ReadonlySet<string>} cutSceneIds @param {boolean} report
   * @param {{ sceneId: string, ticks: number }} [sceneStartOverride] */
  const match = (session, cutSceneIds, report, sceneStartOverride) => applyTimeToNarration(session, {
    plan, wordsSha256, projectSceneId: (id) => id, projectDir: null, keepPicks: true, cutSceneIds, sceneStartOverride,
    onStep: (event) => {
      if (!report) return;
      if (!event.ok) return;
      options.onProgress?.({
        type: 'progress',
        step: event.step,
        scene: event.scene,
        ...(event.detail !== undefined ? { detail: event.detail } : {}),
      });
    },
  });
  let timed = await match(opened.session, new Set(), true);
  /** @type {Array<{ sceneId: string, cueTicks: number, firstDrawTicks: number | null, wordStartTicks: number, previousEndTicks: number }>} */
  let cutProposal = [];
  let cutProposalId;
  if (!timed.ok) {
    // A trial uses a freshly opened session. Nothing is saved until the user accepts
    // the complete, currently valid proposal in a subsequent request.
    const cuts = new Set();
    let failure = timed;
    for (let attempt = 0; attempt < project.scenes.length; attempt += 1) {
      let added = false;
      for (const error of failure.errors) {
        const gapRefusal = error.code === 'cue.drawing-no-gap' || error.code === 'cue.no-word-gap';
        const fitRefusal = error.code === 'duration.too-dense' && failure.stoppedAt.step === 'fit';
        if (!gapRefusal && !fitRefusal) continue;
        const index = /^\/scenes\/(\d+)\//.exec(error.path ?? '');
        const entry = fitRefusal
          ? project.scenes.find((item) => item.scene.id === failure.stoppedAt.scene)
          : index ? project.scenes[Number(index[1])] : undefined;
        if (entry && entry !== project.scenes[0] && entry.transitionIn === 'wipe' && !cuts.has(entry.scene.id)) {
          cuts.add(entry.scene.id);
          added = true;
        }
      }
      if (!added) break;
      const trial = openSession(projectsDir, projectId);
      if (!trial.ok) break;
      const result = await match(trial.session, cuts, false);
      if (!result.ok) { failure = result; continue; }
      const candidate = trial.session.project;
      if (!candidate) break;
      const spoken = spokenWords(words);
      cutProposal = [...cuts].flatMap((sceneId) => {
        const entry = candidate.scenes.find((s) => s.scene.id === sceneId);
        const proposed = result.proposal.scenes.find((s) => s.id === sceneId);
        const opening = proposed?.openingWord;
        if (!entry || !opening) return [];
        const pen = [...penStrokes(entry.timeline)].sort((a, b) => a.startTicks - b.startTicks);
        const firstCue = pen.length ? entry.objectCues.find((cue) => cue.layerId === pen[0].layerId) : undefined;
        const firstWord = firstCue?.anchor ? words[firstCue.anchor.wordIndex] : undefined;
        return [{ sceneId, cueTicks: entry.cueTicks, wipeTicks: DEFAULT_REVEAL_DURATION_TICKS,
          firstDrawTicks: pen.length ? entry.cueTicks + pen[0].startTicks : null,
          wordStartTicks: firstWord?.startTicks ?? words[opening.index].startTicks,
          previousEndTicks: Math.max(0, ...spoken.filter((w) => w.index < opening.index).map((w) => words[w.index].endTicks)),
        }];
      });
      const timingIdentity = (/** @type {NonNullable<ProjectSession['project']>} */ value) => value.scenes.map((entry) => ({
        id: entry.scene.id, layers: entry.scene.layers, paths: entry.scene.paths, drawOrder: entry.scene.drawOrder,
        cueTicks: entry.cueTicks, holdTicks: entry.holdTicks, transitionIn: entry.transitionIn,
        timing: entry.timing, objectCues: entry.objectCues,
      }));
      cutProposalId = createHash('sha256').update(JSON.stringify({
        projectId: project.id, words, scenes: body.scenes, before: timingIdentity(project),
        after: timingIdentity(candidate), cutProposal,
      })).digest('hex');
      const requested = body.cutSceneIds;
      if (requested && requested.length === cuts.size && cutProposal.length === cuts.size
        && requested.every((id) => cuts.has(id)) && body.cutProposalId === cutProposalId) {
        opened = trial;
        timed = result;
      }
      break;
    }
  }
  // An offered change is a complete match on a fresh session. Nothing is
  // written until its current identity is explicitly accepted.
  let nearMissProposal;
  let nearMissId;
  let acceptedNearMiss = false;
  if (!timed.ok && !body.cutSceneIds) {
    const candidate = nearMissCandidate(project, timed);
    if (candidate && timed.proposal) {
      const trial = openSession(projectsDir, projectId);
      if (trial.ok) {
        const result = await match(trial.session, new Set(), false, {
          sceneId: candidate.nextSceneId, ticks: candidate.afterTicks,
        });
        const fitted = trial.session.project;
        if (result.ok && fitted && nearMissFitIsSafe(project, fitted, timed.proposal, result.proposal, candidate)) {
          nearMissProposal = candidate;
          // A previously accepted exception can be recognized without a schema
          // marker only when the validated trial is already the saved state.
          // Never use this path to change a cue, phrase, or any other timing.
          const savedNext = project.scenes.find((entry) => entry.scene.id === candidate.nextSceneId);
          const samePhrases = body.scenes.every((scene, i) => project.scenes[i]?.phrase === scene.phrase);
          if (!body.nearMissId && savedNext?.cueTicks === candidate.afterTicks && samePhrases
            && JSON.stringify(matchStateIdentity(project)) === JSON.stringify(matchStateIdentity(fitted))) {
            return {
              ok: /** @type {const} */ (true), proposal: result.proposal,
              overwrittenHandSet: result.overwrittenHandSet, project: studioProjectSummary(project, opened.id),
            };
          }
          nearMissId = createHash('sha256').update(JSON.stringify({
            projectId: project.id, words, scenes: body.scenes, before: matchStateIdentity(project), after: matchStateIdentity(fitted), candidate,
          })).digest('hex');
          if (body.nearMissId === nearMissId) {
            opened = trial;
            timed = result;
            acceptedNearMiss = true;
          }
        }
      }
    }
  }
  if (body.nearMissId && !acceptedNearMiss) {
    return {
      ok: /** @type {const} */ (false),
      errors: [studioError('near-miss.not-available', '/nearMissId',
        'The proposed change is no longer available. Match again to review the current timing.')],
      ...(nearMissProposal ? { nearMissProposal, nearMissId } : {}),
    };
  }
  if (body.cutSceneIds && !timed.ok && cutProposal.length === 0) {
    return { ok: /** @type {const} */ (false), errors: [studioError('transition.not-available', '/cutSceneIds', 'The requested cut is no longer available. Match again to review the current timing.')] };
  }
  if (body.cutSceneIds && !timed.ok && cutProposal.length > 0) {
    return { ok: /** @type {const} */ (false), errors: [studioError('transition.not-available', '/cutSceneIds', 'The cut proposal changed. Review the current timing before accepting.')], cutProposal, cutProposalId };
  }
  if (body.cutSceneIds && timed.ok && cutProposal.length === 0) {
    return { ok: /** @type {const} */ (false), errors: [studioError('transition.not-available', '/cutSceneIds', 'The current lead fits without a cut. The project was left unchanged.')] };
  }
  if (!timed.ok) {
    return {
      ok: /** @type {const} */ (false),
      errors: timed.errors.map((error) => {
        const mapped = studioError(
          error.code,
          error.path ?? '/',
          nearMissProposal ? nearMissMessage(project, nearMissProposal)
            : studioTimeMessage(error, project.scenes.map((entry) => entry.scene), timed.stoppedAt.scene),
        );
        // Preserve nearest phrase positions for Animate (C130).
        if (Array.isArray(/** @type {{ candidates?: unknown }} */ (error).candidates)) {
          return {
            ...mapped,
            candidates: /** @type {{ candidates: unknown[] }} */ (error).candidates,
          };
        }
        return mapped;
      }),
      stoppedAt: timed.stoppedAt,
      ...(cutProposal.length ? { cutProposal, cutProposalId } : {}),
      ...(nearMissProposal ? { nearMissProposal, nearMissId } : {}),
    };
  }

  for (const scene of body.scenes) {
    const savedPhrase = opened.session.setScenePhrase(scene.sceneId, scene.phrase);
    if (!savedPhrase.ok) {
      return {
        ok: /** @type {const} */ (false),
        errors: savedPhrase.errors.map((error) => studioError(error.code, error.path ?? '/', error.message)),
      };
    }
  }

  const before = snapshotStudioTree(opened.directory);
  const saved = saveStudioSession(opened.session, opened.directory, before, {
    label: 'Time scenes to narration',
    nowTicks: options.nowTicks,
  });
  if (!saved.ok) {
    return {
      ok: /** @type {const} */ (false),
      uncertain: true,
      errors: saved.errors.map((error) => studioError(error.code, error.path ?? '/', error.message)),
    };
  }
  clearStudioProjectCache();
  const next = opened.session.project;
  if (next === null) {
    return {
      ok: /** @type {const} */ (false),
      uncertain: true,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }

  return {
    ok: /** @type {const} */ (true),
    proposal: timed.proposal,
    overwrittenHandSet: timed.overwrittenHandSet,
    project: studioProjectSummary(next, opened.id),
  };
}

/**
 * @param {IncomingMessage} req
 * @param {ServerResponse} res
 * @param {{
 *   projectsDir: string,
 *   projectId: string,
 *   body: { scenes: ReadonlyArray<TimeSceneInput>, cutSceneIds?: string[], cutProposalId?: string, nearMissId?: string },
 *   sendErrors: (res: ServerResponse, status: number, errors: ReadonlyArray<StudioError>) => void,
 *   nowTicks?: number,
 * }} ctx
 */
export async function postStudioTimeToNarration(req, res, ctx) {
  void req;
  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  /** @param {unknown} event */
  const writeEvent = (event) => {
    if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
  };
  try {
    const result = await timeStudioToNarration(ctx.projectsDir, ctx.projectId, ctx.body, {
      onProgress: (progress) => writeEvent(progress),
      nowTicks: ctx.nowTicks,
    });
    if (!result.ok) {
      const notFound = result.errors.some((error) => (
        error.code === 'project.not-found' || error.code === 'projects.missing'
      ));
      if (notFound) {
        // Headers already sent as NDJSON; surface as an error event.
        writeEvent({ type: 'error', ok: false, errors: result.errors,
          ...('uncertain' in result ? { uncertain: result.uncertain } : {}) });
        res.end();
        return;
      }
      writeEvent({
        type: 'error',
        ok: false,
        errors: result.errors,
        ...('uncertain' in result ? { uncertain: result.uncertain } : {}),
        ...('stoppedAt' in result ? { stoppedAt: result.stoppedAt } : {}),
        ...('cutProposal' in result ? { cutProposal: result.cutProposal } : {}),
        ...('cutProposalId' in result ? { cutProposalId: result.cutProposalId } : {}),
        ...('nearMissProposal' in result ? { nearMissProposal: result.nearMissProposal, nearMissId: result.nearMissId } : {}),
      });
      res.end();
      return;
    }
    writeEvent({
      type: 'done',
      ok: true,
      proposal: result.proposal,
      overwrittenHandSet: result.overwrittenHandSet,
      project: result.project,
    });
    res.end();
  } catch (error) {
    writeEvent({
      type: 'error',
      ok: false,
      errors: [studioError(
        'time.failed',
        '/time-to-narration',
        error instanceof Error ? error.message : String(error),
      )],
    });
    res.end();
  }
}
