// @ts-check
import { formatLength, formatMoment } from './time.js';
// Time the open project to its narration from Animate (decision 0077 / C130).
// Calls POST /api/projects/:id/time-to-narration. Progress is NDJSON. A refusal
// leaves the timing surface as it was.

/**
 * @typedef {{
 *   createElement: (tag: string) => any,
 * }} AnimateTimeDom
 * @typedef {{
 *   sceneId: string,
 *   phrase: string | null,
 * }} TimeScenePhrase
 * @typedef {{
 *   index: number,
 *   text: string,
 *   matchedWords?: number,
 *   of?: number,
 *   firstWordMatches?: boolean,
 *   beforeSearch?: boolean,
 * }} PhraseCandidate
 * @typedef {{
 *   ok: true,
 *   project: Record<string, any>,
 *   proposal: Record<string, any>,
 *   overwrittenHandSet: Array<Record<string, any>>,
 * } | {
 *   ok: false,
 *   message: string,
 *   code?: string,
 *   sceneId?: string | null,
 *   candidates?: PhraseCandidate[],
 *   cutProposal?: Array<{ sceneId: string, cueTicks: number, firstDrawTicks: number | null, wordStartTicks: number, previousEndTicks: number, wipeTicks?: number }>,
 *   cutProposalId?: string,
 *   nearMissProposal?: import('../src/studio/near-miss-fit.js').NearMissProposal,
 *   nearMissId?: string,
 *   stoppedAt?: { step?: string, scene?: string | null },
 *   uncertain?: boolean,
 *   refused: true,
 * }} AnimateTimeToNarrationResult
 */

/**
 * Word count from a studio project summary.
 * @param {Record<string, any> | null | undefined} project
 */
export function projectNarrationWordCount(project) {
  const words = project?.narration?.words;
  return Array.isArray(words) ? words.length : 0;
}

/**
 * Whether every scene has a usable opening phrase for Time to narration.
 * The last scene may be null (closing / no words).
 * @param {ReadonlyArray<TimeScenePhrase>} scenes
 */
export function phrasesReadyForTiming(scenes) {
  if (!Array.isArray(scenes) || scenes.length === 0) return false;
  for (let i = 0; i < scenes.length; i += 1) {
    const phrase = scenes[i]?.phrase;
    const isLast = i === scenes.length - 1;
    if (phrase === null) {
      if (!isLast) return false;
      continue;
    }
    if (typeof phrase !== 'string' || phrase.trim() === '') return false;
  }
  return true;
}

/**
 * Reason shown when Time to narration must stay disabled. Empty means enabled.
 * @param {Record<string, any> | null | undefined} project
 * @param {ReadonlyArray<TimeScenePhrase>} scenes
 */
export function timeToNarrationDisabledReason(project, scenes) {
  const wordCount = projectNarrationWordCount(project);
  if (wordCount === 0) {
    return 'Add narration words before timing the project to its narration.';
  }
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return 'This project has no scenes to time.';
  }
  const missing = [];
  for (let i = 0; i < scenes.length; i += 1) {
    const phrase = scenes[i]?.phrase;
    if (i === scenes.length - 1 && phrase === null) continue;
    if (typeof phrase === 'string' && phrase.trim() !== '') continue;
    const scene = project?.scenes?.find((row) => row.id === scenes[i]?.sceneId);
    missing.push(typeof scene?.name === 'string' ? scene.name : 'Scene ' + (i + 1));
  }
  if (missing.length) {
    const names = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(missing);
    return 'Choose a starting word for ' + names + '.';
  }
  return '';
}

/**
 * Explain readiness using the same rules as the match action. Opening drafts
 * must be saved before matching, even when their text already looks usable.
 * @param {Record<string, any> | null | undefined} project
 * @param {ReadonlyArray<TimeScenePhrase>} scenes
 * @param {{ sceneId: string, saving: boolean, uncertain?: boolean } | null} [draft]
 */
export function timeToNarrationReadiness(project, scenes, draft = null) {
  const reason = timeToNarrationDisabledReason(project, scenes);
  if (projectNarrationWordCount(project) === 0 || scenes.length === 0) {
    return { reason, sceneId: null };
  }
  /** @param {string} id */
  const sceneName = (id) => project?.scenes?.find((scene) => scene.id === id)?.name ?? 'this scene';
  if (draft) {
    const name = sceneName(draft.sceneId);
    return {
      reason: draft.uncertain ? 'The opening save for ' + name + ' could not be confirmed. Reload the project before matching. Unsaved edits will be discarded.'
        : draft.saving ? 'Wait for the opening for ' + name + ' to finish saving.'
          : 'Save or discard the opening for ' + name + ' before matching.',
      sceneId: draft.sceneId,
    };
  }
  const missing = scenes.find((row, index) => !(index === scenes.length - 1 && row.phrase === null)
    && !(typeof row.phrase === 'string' && row.phrase.trim() !== ''));
  return { reason, sceneId: missing?.sceneId ?? null };
}

/**
 * Scene id named by a refusal, when the server or path carries one.
 * @param {unknown} body
 * @param {ReadonlyArray<TimeScenePhrase>} [scenes]
 * @returns {string | null}
 */
export function refusedTimingSceneId(body, scenes = []) {
  const record = /** @type {{
 *   errors?: Array<{ message?: string, path?: string }>,
 *   stoppedAt?: { scene?: string | null },
 * }} */ (body);
  const stopped = record?.stoppedAt?.scene;
  if (typeof stopped === 'string' && stopped.length > 0) return stopped;
  const path = record?.errors?.[0]?.path;
  const index = typeof path === 'string' ? /^\/scenes\/(\d+)(?:\/|$)/.exec(path) : null;
  if (index && scenes[Number(index[1])]) return scenes[Number(index[1])].sceneId;
  const message = record?.errors?.[0]?.message;
  if (typeof message === 'string') {
    const named = message.match(/^Scene\s+(\S+):/);
    if (named) return named[1];
  }
  return null;
}

/**
 * @param {unknown} body
 */
export function animateTimeToNarrationErrorMessage(body) {
  const record = /** @type {{
 *   errors?: Array<{
 *     message?: string,
 *     code?: string,
 *     path?: string,
 *     candidates?: PhraseCandidate[],
 *   }>,
 *   stoppedAt?: { scene?: string | null },
 * }} */ (body);
  const error = record?.errors?.[0];
  const message = error?.message;
  if (typeof message === 'string' && message.length > 0) return message;
  const scene = refusedTimingSceneId(record);
  if (typeof scene === 'string' && scene.length > 0) {
    return `Timing was refused for scene ${scene}.`;
  }
  return 'Timing to narration was refused.';
}

/**
 * Progress copy for NDJSON steps from the time-to-narration route.
 * @param {string | undefined} step
 * @param {string | null | undefined} scene
 */
export function timeToNarrationProgressLabel(step, scene) {
  const sceneLabel = typeof scene === 'string' && scene.length > 0 ? ` (${scene})` : '';
  if (step === 'waiting-for-edits') return 'Waiting for timing edits to finish before matching…';
  if (step === 'propose') return 'Proposing starts and layer words…';
  if (step === 'cues') return 'Setting scene starts…';
  if (step === 'objects') return 'Setting layer words…';
  if (step === 'fit') return `Fitting scene drawing into its narration window${sceneLabel}…`;
  if (step === 'save') return 'Saving timed project…';
  return 'Matching to narration…';
}

/** @param {ReadonlyArray<import("./selected-item-panel.js").PanelEdit>} changes */
export function timeToNarrationChangedStatus(changes) {
  if (!changes.length) return "No timing changed.";
  const scenes = changes.filter(change => change.field === "scene-cue" || change.field === "scene-hold").length;
  const layers = changes.length - scenes;
  const sceneText = scenes + (scenes === 1 ? " scene" : " scenes");
  const layerText = layers + (layers === 1 ? " layer" : " layers");
  return (scenes && layers ? sceneText + " and " + layerText : scenes ? sceneText : layerText) + " updated.";
}

/**
 * Explain the refusal beside Match while leaving the full result below.
 * @param {{ code?: string, message?: string, uncertain?: boolean, cutProposal?: unknown, cutProposalId?: string, nearMissProposal?: { kind?: string }, nearMissId?: string }} result
 * @param {string | undefined} [sceneName]
 */
export function timeToNarrationRefusalStatus(result, sceneName) {
  if (result.uncertain) return 'Could not confirm the match result. Reload the project to check what was saved.';
  let reason;
  if (Array.isArray(result.cutProposal) && result.cutProposal.length && result.cutProposalId) {
    reason = 'The wipe and pen lift cannot fit. Select the proposed cuts, then choose Use cuts and match.';
  } else if (result.nearMissProposal?.kind === 'scene-start' && result.nearMissId) {
    reason = 'The next scene needs to start one frame later. Review and accept the proposed delay to match.';
  } else if (result.code === 'phrase.not-found') {
    reason = (sceneName ? 'The opening phrase for ' + sceneName : 'The opening phrase') + ' was not found. Choose a phrase from the narration and match again.';
  } else if (result.code === 'phrase.out-of-order') {
    reason = (sceneName ? 'The opening phrase for ' + sceneName : 'The opening phrase') + ' is out of order. Choose phrases in narration order and match again.';
  } else if (result.code === 'transition.not-available') {
    reason = result.message?.includes('changed') ? 'The cut proposal changed. Match again to review current timing.'
      : 'The cut is no longer available. Match again to review current timing.';
  } else if (result.code === 'near-miss.not-available') {
    reason = 'The proposed delay is no longer available. Match again to review current timing.';
  } else if (result.code === 'plan.phrase-short') {
    reason = 'An opening phrase is too short. Add words to the phrase and match again.';
  } else if (result.code === 'hold.too-short') {
    reason = 'A scene cannot finish drawing in its window. Review scene timing and match again.';
  } else if (result.code === 'cue.not-after-previous' || result.code === 'cue.no-words-order') {
    reason = 'A scene would start before the previous scene. Review the opening phrases and match again.';
  } else if (result.code === 'cue.no-words-no-time' || result.code === 'cue.no-words-no-speech') {
    reason = 'The closing scene has no spoken word or time to draw. Choose an opening phrase and match again.';
  } else if (result.code === 'cue.no-word-gap') {
    reason = 'No frame fits between the spoken words. Review the scene opening and match again.';
  } else if (result.code === 'cue.drawing-no-gap') {
    reason = 'The wipe and pen lift leave too little time. Review the scene timing and match again.';
  } else {
    reason = (result.message ? result.message + ' ' : 'The current scene timing could not be matched. ') + 'Review the timing and match again.';
  }
  return 'Timing refused. ' + reason + ' Nothing has been saved.';
}

/**
 * Visible status helper. Empty clears it.
 * @param {{ textContent?: string } | null | undefined} status
 * @param {string} text
 */
export function setAnimateTimeToNarrationStatus(status, text) {
  if (!status) return;
  const message = String(text ?? '');
  status.textContent = message;
}

/**
 * Read opening phrases from the scene timing panel inputs.
 * @param {{ getElementById: (id: string) => any }} doc
 * @param {ReadonlyArray<{ id: string }>} scenes
 * @returns {TimeScenePhrase[]}
 */
export function readScenePhrasesFromDom(doc, scenes) {
  return scenes.map((scene, index) => {
    const isLast = index === scenes.length - 1;
    if (isLast) {
      const closing = doc.getElementById(`scene-phrase-closing-${scene.id}`);
      if (closing && closing.checked === true) {
        return { sceneId: scene.id, phrase: null };
      }
    }
    const input = doc.getElementById(`scene-phrase-${scene.id}`);
    const raw = typeof input?.value === 'string' ? input.value : '';
    return { sceneId: scene.id, phrase: raw };
  });
}

/**
 * Format one proposal scene row for the results table.
 * @param {Record<string, any>} scene
 * @param {string} [fallbackId]
 */
export function formatProposalSceneCue(scene, fallbackId = '') {
  const id = typeof scene?.id === 'string' ? scene.id : fallbackId;
  const cue = scene?.cue ?? {};
  const time = typeof cue.ticks === 'number' ? formatMoment(cue.ticks) : '—';
  const step = typeof cue.step === 'string'
    ? cue.step
    : (typeof cue.set === 'string' ? cue.set : '—');
  const setBy = ({ 'first-scene': 'First scene', lead: 'Before opening word',
    'after-narration': 'After narration', cueWord: 'Word', cueTicks: 'Manual' })[step] ?? step;
  const opening = scene?.openingWord;
  const openingText = opening && typeof opening.index === 'number'
    ? `word ${opening.index}${typeof opening.text === 'string' ? ` “${opening.text}”` : ''}`
    : 'none';
  return { id, time, setBy, openingText };
}

/**
 * Format one proposal object row.
 * @param {Record<string, any>} object
 * @param {string} sceneId
 */
export function formatProposalObjectRow(object, sceneId) {
  const name = typeof object?.layer === 'string' ? object.layer : String(object?.layerId ?? '');
  // The server calls a word taken from the plan "plan"; in the studio that is a pick (decision 0089).
  const setBy = object?.set === 'plan' ? 'picked' : (typeof object?.set === 'string' ? object.set : '—');
  const word = object?.word === null || object?.word === undefined
    ? 'untied'
    : `word ${object.word}${typeof object.text === 'string' ? ` “${object.text}”` : ''}`;
  return { sceneId, name, word, setBy };
}

/**
 * Hand-set values the server reported as overwritten, by object name.
 * @param {ReadonlyArray<Record<string, any>> | null | undefined} rows
 */
export function overwrittenHandSetNames(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    const name = typeof row?.name === 'string' && row.name.trim() !== ''
      ? row.name.trim()
      : (typeof row?.layerId === 'string' ? row.layerId : 'object');
    const scene = typeof row?.sceneId === 'string' ? row.sceneId : '';
    return scene === '' ? name : `${name} (${scene})`;
  });
}

/**
 * Three nearest phrase positions from a refusal, when the server sent them.
 * @param {ReadonlyArray<PhraseCandidate> | null | undefined} candidates
 */
export function nearestPhrasePositions(candidates) {
  if (!Array.isArray(candidates)) return [];
  return candidates.slice(0, 3).map((candidate) => {
    const index = typeof candidate?.index === 'number' ? candidate.index : '?';
    const text = typeof candidate?.text === 'string' ? candidate.text : '';
    const matched = typeof candidate?.matchedWords === 'number' && typeof candidate?.of === 'number'
      ? ` (${candidate.matchedWords} of ${candidate.of} words)`
      : '';
    return `word ${index}${text ? ` “${text}”` : ''}${matched}`;
  });
}

/**
 * @param {ReadableStreamDefaultReader<Uint8Array>} reader
 * @param {(event: Record<string, unknown>) => void} onEvent
 */
async function readNdjson(reader, onEvent) {
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf('\n');
    while (newline !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf('\n');
      if (!line) continue;
      try {
        onEvent(/** @type {Record<string, unknown>} */ (JSON.parse(line)));
      } catch {
        // Skip malformed lines; the final event decides the outcome.
      }
    }
  }
  const trailing = buffer.trim();
  if (trailing !== '') {
    try {
      onEvent(/** @type {Record<string, unknown>} */ (JSON.parse(trailing)));
    } catch {
      // Ignore a truncated trailing line.
    }
  }
}

/**
 * POST phrases to the studio time-to-narration route and stream NDJSON progress.
 * @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @param {string} projectId
 * @param {ReadonlyArray<TimeScenePhrase>} scenes
 * @param {(progress: { step?: string, scene?: string | null }) => void} [onProgress]
 * @param {string[]} [cutSceneIds]
 * @param {string} [cutProposalId]
 * @param {string} [nearMissId]
 * @returns {Promise<AnimateTimeToNarrationResult>}
 */
export async function postAnimateTimeToNarration(fetchImpl, projectId, scenes, onProgress, cutSceneIds, cutProposalId, nearMissId) {
  /** @type {Response} */
  let response;
  try {
    response = await fetchImpl(
      `/api/projects/${encodeURIComponent(projectId)}/time-to-narration`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/x-ndjson',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ scenes, ...(cutSceneIds ? { cutSceneIds, cutProposalId } : {}), ...(nearMissId ? { nearMissId } : {}) }),
      },
    );
  } catch (error) {
    return {
      ok: false,
      refused: true,
      uncertain: true,
      message: error instanceof Error ? error.message : 'Timing to narration was refused.',
    };
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok) {
    if (contentType.includes('application/json')) {
      try {
        const payload = await response.json();
        return {
          ok: false,
          refused: true,
          message: animateTimeToNarrationErrorMessage(payload),
          code: payload?.errors?.[0]?.code,
          uncertain: response.status >= 500 || payload?.uncertain === true,
          candidates: payload?.errors?.[0]?.candidates,
          sceneId: refusedTimingSceneId(payload, scenes),
        };
      } catch {
        return {
          ok: false,
          refused: true,
          uncertain: true,
          message: 'The match response could not be read.',
        };
      }
    }
    return {
      ok: false,
      refused: true,
      uncertain: response.status >= 500,
      message: `Timing to narration was refused (${response.status}).`,
    };
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    return {
      ok: false,
      refused: true,
      uncertain: true,
      message: 'The match response could not be read.',
    };
  }

  /** @type {AnimateTimeToNarrationResult | null} */
  let finalEvent = null;
  await readNdjson(response.body.getReader(), (event) => {
    if (event.type === 'progress') {
      onProgress?.({
        step: typeof event.step === 'string' ? event.step : undefined,
        scene: typeof event.scene === 'string' ? event.scene : null,
      });
      return;
    }
    if (event.type === 'done' && event.ok === true && event.project) {
      finalEvent = {
        ok: true,
        project: /** @type {Record<string, any>} */ (event.project),
        proposal: /** @type {Record<string, any>} */ (event.proposal ?? { scenes: [] }),
        overwrittenHandSet: Array.isArray(event.overwrittenHandSet)
          ? /** @type {Array<Record<string, any>>} */ (event.overwrittenHandSet)
          : [],
      };
      return;
    }
    if (event.type === 'error') {
      const errors = /** @type {Array<{ code?: string, message?: string, candidates?: PhraseCandidate[] }> | undefined} */ (
        event.errors
      );
      const stoppedAt = /** @type {{ step?: string, scene?: string | null } | undefined} */ (event.stoppedAt);
      finalEvent = {
        ok: false,
        refused: true,
        message: animateTimeToNarrationErrorMessage(event),
        code: errors?.[0]?.code,
        uncertain: event.uncertain === true || Boolean(errors?.some(error =>
          error.code === 'time.failed' || error.code === 'step.threw' || error.code?.startsWith('history.')
          || error.code === 'project.unwritable' || error.code === 'scene.write-mismatch')),
        candidates: errors?.[0]?.candidates,
        cutProposal: Array.isArray(event.cutProposal) ? event.cutProposal : undefined,
        cutProposalId: typeof event.cutProposalId === 'string' ? event.cutProposalId : undefined,
        nearMissProposal: /** @type {import('../src/studio/near-miss-fit.js').NearMissProposal | undefined} */ (event.nearMissProposal),
        nearMissId: typeof event.nearMissId === 'string' ? event.nearMissId : undefined,
        sceneId: refusedTimingSceneId(event, scenes),
        stoppedAt,
      };
    }
  });

  if (finalEvent) return finalEvent;
  return {
    ok: false,
    refused: true,
    uncertain: true,
    message: 'Timing to narration was refused.',
  };
}

/**
 * @param {AnimateTimeDom} doc
 * @param {string} label
 * @param {string} className
 * @param {() => void} onClick
 * @param {{ disabled?: boolean, describedBy?: string, id?: string }} [options]
 */
function actionButton(doc, label, className, onClick, options = {}) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.setAttribute('aria-label', label);
  if (options.id) button.id = options.id;
  if (options.disabled === true) button.disabled = true;
  if (options.describedBy) button.setAttribute('aria-describedby', options.describedBy);
  button.addEventListener('click', () => {
    if (button.disabled) return;
    onClick();
  });
  return button;
}

/**
 * Render the Time to narration control and its disabled reason.
 * @param {AnimateTimeDom} doc
 * @param {{ replaceChildren: (...nodes: any[]) => void }} root
 * @param {Record<string, any> | null | undefined} project
 * @param {ReadonlyArray<TimeScenePhrase>} scenes
 * @param {{
 *   busy?: boolean,
 *   onTime?: () => void,
 *   draft?: { sceneId: string, saving: boolean, uncertain?: boolean } | null,
 *   onSelectScene?: (id: string) => void,
 *   onReload?: () => void,
 * }} [handlers]
 */
export function renderAnimateTimeToNarration(doc, root, project, scenes, handlers = {}) {
  const busy = handlers.busy === true;
  const readiness = timeToNarrationReadiness(project, scenes, handlers.draft);
  const reason = busy ? 'Matching to narration is in progress.' : readiness.reason;
  const disabled = busy || reason !== '';
  const reasonId = 'animate-time-to-narration-reason';

  /** @type {any[]} */
  const nodes = [];
  const actions = doc.createElement('div');
  actions.className = 'animate-time-to-narration-actions';
  actions.append(
    actionButton(
      doc,
      'Match to narration',
      'animate-time-to-narration-action',
      () => handlers.onTime?.(),
      {
        disabled,
        describedBy: reason !== '' ? reasonId : 'animate-time-to-narration-next',
        id: 'animate-time-to-narration',
      },
    ),
  );
  nodes.push(actions);

  if (reason !== '') {
    const note = doc.createElement('p');
    note.id = reasonId;
    note.tabIndex = -1;
    note.setAttribute('role', 'status');
    note.className = 'type-caption animate-time-to-narration-reason';
    note.textContent = reason;
    nodes.push(note);
    if (!busy && readiness.sceneId && handlers.onSelectScene) {
      const sceneId = readiness.sceneId;
      const scene = project?.scenes?.find((row) => row.id === sceneId);
      const link = actionButton(doc, 'Go to ' + (scene?.name ?? 'scene'),
        'control animate-time-to-narration-scene', () => {
          const id = link.getAttribute('data-scene-id');
          if (id) handlers.onSelectScene?.(id);
        }, {
          id: 'animate-time-to-narration-scene',
          describedBy: reasonId,
        });
      link.setAttribute('data-scene-id', sceneId);
      actions.append(link);
    }
    if (!busy && handlers.draft?.uncertain && handlers.onReload) {
      actions.append(actionButton(doc, 'Reload project', 'control', () => handlers.onReload?.(), {
        id: 'animate-time-to-narration-reload', describedBy: reasonId,
      }));
    }
  } else {
    const prompt = doc.createElement('p');
    prompt.id = 'animate-time-to-narration-next';
    prompt.className = 'type-caption animate-time-to-narration-reason';
    prompt.textContent = 'Next, match scene starts and layer words to narration. This can change saved timing.';
    nodes.push(prompt);
  }

  root.replaceChildren(...nodes);
}

/**
 * Render the proposal table, nearest-position refusal detail, and overwritten list.
 * @param {AnimateTimeDom} doc
 * @param {{ replaceChildren: (...nodes: any[]) => void }} root
 * @param {{
 *   project?: Record<string, any> | null,
 *   proposal?: Record<string, any> | null,
 *   overwrittenHandSet?: ReadonlyArray<Record<string, any>> | null,
 *   refusal?: {
 *     message: string,
 *     code?: string,
 *     sceneId?: string | null,
 *     candidates?: PhraseCandidate[],
 *     cutProposal?: Array<{ sceneId: string, cueTicks: number, firstDrawTicks: number | null, wordStartTicks: number, previousEndTicks: number, wipeTicks?: number }>,
 *     cutProposalId?: string,
 *     nearMissProposal?: import('../src/studio/near-miss-fit.js').NearMissProposal,
 *     nearMissId?: string,
 *   } | null,
 * } | null | undefined} result
 * @param {(sceneIds: string[], proposalId: string) => void} [onAcceptCuts]
 * @param {(proposalId: string) => void} [onAcceptNearMiss]
 */
export function renderAnimateTimeToNarrationResult(doc, root, result, onAcceptCuts, onAcceptNearMiss) {
  if (!result) {
    root.replaceChildren();
    return;
  }

  /** @type {any[]} */
  const nodes = [];
  /** @param {string | null | undefined} id */
  const sceneName = (id) => result.project?.scenes?.find((scene) => scene.id === id)?.name ?? 'Scene';

  if (result.refusal) {
    const refusal = doc.createElement('div');
    refusal.className = 'animate-time-to-narration-refusal';
    refusal.setAttribute('role', 'alert');
    const heading = doc.createElement('h3');
    heading.className = 'type-heading';
    heading.id = 'animate-time-to-narration-refusal-heading';
    heading.textContent = 'Timing refused';
    const message = doc.createElement('p');
    message.className = 'type-body';
    const cuts = result.refusal.cutProposal ?? [];
    message.textContent = cuts.length
      ? 'The incoming wipe and pen lift cannot fit. Select each proposed cut to match the complete project. Nothing has been saved.'
      : result.refusal.message;
    refusal.append(heading, message);
    const near = result.refusal.nearMissProposal;
    if (near?.kind === 'scene-start' && result.refusal.nearMissId && onAcceptNearMiss) {
      const id = result.refusal.nearMissId;
      const detail = doc.createElement('p');
      detail.className = 'type-body';
      detail.textContent = sceneName(near.nextSceneId) + ' would start one frame later, at '
        + formatMoment(near.afterTicks) + ' instead of ' + formatMoment(near.beforeTicks) + '.';
      const accept = actionButton(doc, 'Start ' + sceneName(near.nextSceneId) + ' one frame later and match',
        'animate-time-to-narration-action', () => onAcceptNearMiss(id), { id: 'animate-near-miss-accept' });
      refusal.append(detail, accept);
    }
    if (cuts.length && onAcceptCuts && result.refusal.cutProposalId) {
      const proposalId = result.refusal.cutProposalId;
      const selected = new Set();
      const accept = actionButton(doc, 'Use cuts and match', 'animate-time-to-narration-action',
        () => onAcceptCuts(cuts.map((cut) => cut.sceneId), proposalId), { disabled: true });
      const list = doc.createElement('ul');
      list.setAttribute('aria-label', 'Proposed cuts');
      for (const cut of cuts) {
        const item = doc.createElement('li');
        const label = doc.createElement('label');
        const checkbox = doc.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) selected.add(cut.sceneId);
          else selected.delete(cut.sceneId);
          accept.disabled = selected.size !== cuts.length;
        });
        const description = doc.createElement('span');
        const drawing = cut.firstDrawTicks === null ? 'No pen drawing is visible in this scene.'
          : `First drawing starts at ${formatMoment(cut.firstDrawTicks)} for the word at ${formatMoment(cut.wordStartTicks)}.`;
        description.textContent = `${sceneName(cut.sceneId)} cuts in at ${formatMoment(cut.cueTicks)} after speech ends at ${formatMoment(cut.previousEndTicks)}. ${drawing} ${cut.wipeTicks === undefined ? 'The incoming wipe is removed.' : formatLength(cut.wipeTicks) + ' of incoming wipe is removed.'}`;
        label.append(checkbox, description);
        item.append(label);
        list.append(item);
      }
      refusal.append(list, accept);
    }

    const positions = nearestPhrasePositions(result.refusal.candidates);
    if (result.refusal.code === 'phrase.not-found' || positions.length > 0) {
      const listHeading = doc.createElement('p');
      listHeading.className = 'type-caption';
      const sceneLabel = typeof result.refusal.sceneId === 'string' && result.refusal.sceneId.length > 0
        ? ` for ${sceneName(result.refusal.sceneId)}`
        : '';
      listHeading.textContent = positions.length > 0
        ? `Nearest positions${sceneLabel}:`
        : `No nearby phrase positions were returned${sceneLabel}.`;
      refusal.append(listHeading);
      if (positions.length > 0) {
        const list = doc.createElement('ol');
        list.className = 'animate-time-to-narration-candidates';
        list.setAttribute('aria-label', `Nearest phrase positions${sceneLabel}`);
        for (const position of positions) {
          const item = doc.createElement('li');
          item.textContent = position;
          list.append(item);
        }
        refusal.append(list);
      }
    }
    nodes.push(refusal);
    root.replaceChildren(...nodes);
    return;
  }

  const proposalScenes = Array.isArray(result.proposal?.scenes) ? result.proposal.scenes : [];
  if (proposalScenes.length > 0) {
    const block = doc.createElement('details');
    block.className = 'animate-time-to-narration-proposal';
    const heading = doc.createElement('summary');
    heading.id = 'animate-time-to-narration-proposal-heading';
    heading.textContent = 'Show details';
    block.append(heading);

    const table = doc.createElement('table');
    table.className = 'animate-time-to-narration-table';
    table.setAttribute('aria-labelledby', 'animate-time-to-narration-proposal-heading');
    const thead = doc.createElement('thead');
    const headRow = doc.createElement('tr');
    for (const label of ['Scene', 'Starts at', 'Start set by', 'Opening word', 'Layer', 'Layer word', 'Layer set by']) {
      const th = doc.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      headRow.append(th);
    }
    thead.append(headRow);
    table.append(thead);
    const tbody = doc.createElement('tbody');
    for (const scene of proposalScenes) {
      const cue = formatProposalSceneCue(/** @type {Record<string, any>} */ (scene));
      const objects = Array.isArray(scene.objects) ? scene.objects : [];
      if (objects.length === 0) {
        const row = doc.createElement('tr');
        for (const value of [sceneName(cue.id), cue.time, cue.setBy, cue.openingText, '—', '—', '—']) {
          const td = doc.createElement('td');
          td.textContent = value;
          row.append(td);
        }
        tbody.append(row);
        continue;
      }
      objects.forEach((object, index) => {
        const props = formatProposalObjectRow(/** @type {Record<string, any>} */ (object), cue.id);
        const row = doc.createElement('tr');
        const cells = index === 0
          ? [sceneName(cue.id), cue.time, cue.setBy, cue.openingText, props.name, props.word, props.setBy]
          : ['', '', '', '', props.name, props.word, props.setBy];
        for (const value of cells) {
          const td = doc.createElement('td');
          td.textContent = value;
          row.append(td);
        }
        tbody.append(row);
      });
    }
    table.append(tbody);
    block.append(table);
    nodes.push(block);
  }

  if (proposalScenes.length > 0) {
    const replaced = overwrittenHandSetNames(result.overwrittenHandSet).map((name) => {
      let label = name;
      for (const scene of result.project?.scenes ?? []) label = label.replace('(' + scene.id + ')', '(' + scene.name + ')');
      return label;
    });
    const summary = doc.createElement('p');
    summary.className = 'type-body animate-time-to-narration-summary';
    summary.textContent = proposalScenes.length + (proposalScenes.length === 1 ? ' scene matched.' : ' scenes matched.')
      + (replaced.length ? ' Hand-set timing replaced for ' + replaced.join(', ') + '.' : '');
    nodes.unshift(summary);
  }

  root.replaceChildren(...nodes);
}
