// @ts-check
// Time every scene and object to the narration on the studio API (decision
// 0077 / C129). Calls the same applyTimeToNarration path `produce` uses.
// Progress is NDJSON. A refusal writes nothing.

import { createHash } from 'node:crypto';
import { PHRASE_MIN_WORDS, phraseTokens } from '../production/phrase.js';
import { applyTimeToNarration } from '../production/time-to-narration.js';
import { ProjectSession } from '../project/session.js';
import { resolveProjectPath, studioError } from './paths.js';
import { snapshotStudioTree } from './history.js';
import { clearStudioProjectCache, saveStudioSession, studioProjectSummary } from './projects.js';
import { studioTimeMessage } from './time-messages.js';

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
 * Time the open project to the narration. Saves only on success.
 * @param {string} projectsDir
 * @param {string} projectId
 * @param {{ scenes: ReadonlyArray<TimeSceneInput> }} body
 * @param {{ onProgress?: ProgressWriter, nowTicks?: number }} [options]
 */
export async function timeStudioToNarration(projectsDir, projectId, body, options = {}) {
  const opened = openSession(projectsDir, projectId);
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

  const timed = await applyTimeToNarration(opened.session, {
    plan,
    wordsSha256,
    projectSceneId: (id) => id,
    projectDir: null,
    keepPicks: true,
    onStep: (event) => {
      if (!event.ok) return;
      options.onProgress?.({
        type: 'progress',
        step: event.step,
        scene: event.scene,
        ...(event.detail !== undefined ? { detail: event.detail } : {}),
      });
    },
  });
  if (!timed.ok) {
    return {
      ok: /** @type {const} */ (false),
      errors: timed.errors.map((error) => {
        const mapped = studioError(
          error.code,
          error.path ?? '/',
          studioTimeMessage(error, project.scenes.map((entry) => entry.scene), timed.stoppedAt.scene),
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
      errors: saved.errors.map((error) => studioError(error.code, error.path ?? '/', error.message)),
    };
  }
  clearStudioProjectCache();
  const next = opened.session.project;
  if (next === null) {
    return {
      ok: /** @type {const} */ (false),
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
 *   body: { scenes: ReadonlyArray<TimeSceneInput> },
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
        writeEvent({ type: 'error', ok: false, errors: result.errors });
        res.end();
        return;
      }
      writeEvent({
        type: 'error',
        ok: false,
        errors: result.errors,
        ...('stoppedAt' in result ? { stoppedAt: result.stoppedAt } : {}),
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
