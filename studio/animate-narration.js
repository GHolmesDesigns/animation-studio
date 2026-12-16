// @ts-check
// Add or replace the project narration from Animate. Upload uses the studio
// narration API (decision 0077 / C127). Progress is NDJSON. A missing model
// keeps the narration and offers a words file instead.

/**
 * @typedef {{
 *   createElement: (tag: string) => any,
 * }} AnimateNarrationDom
 * @typedef {{
 *   sceneId: string,
 *   layerId: string,
 *   name: string,
 *   wordIndex: number,
 * }} AnchoredObjectRow
 * @typedef {{
 *   ok: true,
 *   project: Record<string, any>,
 *   transcription: {
 *     ok: boolean,
 *     wordCount?: number,
 *     errors?: Array<{ code?: string, message?: string }>,
 *   },
 *   words?: { ok: boolean, errors?: Array<{ code?: string, message?: string }> },
 * } | {
 *   ok: false,
 *   message: string,
 *   code?: string,
 *   project?: Record<string, any> | null,
 *   refused: true,
 * }} AnimateNarrationResult
 * @typedef {{
 *   ok: true,
 *   project: Record<string, any>,
 *   wordCount: number,
 * } | {
 *   ok: false,
 *   message: string,
 *   project?: Record<string, any> | null,
 * }} AnimateNarrationWordsResult
 */

/**
 * Whether the studio summary already has a narration WAV.
 * @param {Record<string, any> | null | undefined} project
 */
export function projectHasNarration(project) {
  return project?.narration?.status === 'present';
}

/**
 * Objects that hold a word anchor on the open project summary.
 * @param {Record<string, any> | null | undefined} project
 * @returns {AnchoredObjectRow[]}
 */
export function anchoredObjectRows(project) {
  /** @type {AnchoredObjectRow[]} */
  const rows = [];
  const scenes = Array.isArray(project?.scenes) ? project.scenes : [];
  for (const scene of scenes) {
    if (!scene || typeof scene !== 'object') continue;
    const sceneId = typeof scene.id === 'string' ? scene.id : '';
    const cues = Array.isArray(scene.objectCues) ? scene.objectCues : [];
    for (const cue of cues) {
      if (!cue || typeof cue !== 'object' || !cue.anchor) continue;
      const wordIndex = Number(cue.anchor.wordIndex);
      if (!Number.isInteger(wordIndex) || wordIndex < 0) continue;
      const layerId = typeof cue.layerId === 'string' ? cue.layerId : '';
      const layer = Array.isArray(scene.layers)
        ? scene.layers.find((item) => item && item.id === layerId)
        : null;
      const name = typeof layer?.name === 'string' && layer.name.trim() !== ''
        ? layer.name.trim()
        : (typeof cue.name === 'string' && cue.name.trim() !== ''
          ? cue.name.trim()
          : layerId);
      rows.push({ sceneId, layerId, name, wordIndex });
    }
  }
  return rows;
}

/**
 * Reason shown when Replace narration must stay disabled.
 * @param {AnchoredObjectRow[]} anchors
 */
export function replaceNarrationDisabledReason(anchors) {
  if (!Array.isArray(anchors) || anchors.length === 0) return '';
  const listed = anchors
    .map((anchor) => `${anchor.name} (word ${anchor.wordIndex})`)
    .join('; ');
  const noun = anchors.length === 1 ? 'layer starts' : 'layers start';
  return `Cannot replace the narration while ${anchors.length} ${noun} on words: ${listed}.`;
}

/**
 * @param {unknown} body
 */
export function animateNarrationErrorMessage(body) {
  const record = /** @type {{ errors?: Array<{ message?: string }> }} */ (body);
  const message = record?.errors?.[0]?.message;
  return typeof message === 'string' && message.length > 0
    ? message
    : 'The narration change was refused.';
}

/**
 * Visible status for the narration block. Empty clears it.
 * @param {{ textContent?: string, hidden?: boolean } | null | undefined} status
 * @param {string} text
 */
export function setAnimateNarrationStatus(status, text) {
  if (!status) return;
  const message = String(text ?? '');
  status.textContent = message;
  status.hidden = message === '';
}

/**
 * Progress copy for NDJSON steps from the narration route.
 * @param {string | undefined} step
 */
export function narrationProgressLabel(step) {
  if (step === 'saved') return 'Narration saved. Transcribing…';
  if (step === 'transcribing') return 'Transcribing words…';
  return 'Uploading narration…';
}

/**
 * Word count from a studio project summary.
 * @param {Record<string, any> | null | undefined} project
 */
export function narrationWordCount(project) {
  const words = project?.narration?.words;
  return Array.isArray(words) ? words.length : 0;
}

/**
 * Success copy after a WAV upload finishes.
 * @param {Record<string, any>} project
 * @param {{ ok: boolean, wordCount?: number, errors?: Array<{ code?: string, message?: string }> }} transcription
 */
export function narrationDoneStatus(project, transcription) {
  if (transcription.ok === true) {
    const count = typeof transcription.wordCount === 'number'
      ? transcription.wordCount
      : narrationWordCount(project);
    return count === 1 ? 'Added 1 word.' : `Added ${count} words.`;
  }
  const message = transcription.errors?.[0]?.message;
  if (typeof message === 'string' && message.length > 0) {
    return `${message} Load a words file instead.`;
  }
  return 'Narration saved, but words could not be transcribed. Load a words file instead.';
}

/**
 * Whether the done event names a missing model (or whisper filter).
 * @param {{ ok: boolean, errors?: Array<{ code?: string }> }} transcription
 */
export function transcriptionNeedsWordsFile(transcription) {
  if (transcription.ok === true) return false;
  const codes = (transcription.errors ?? []).map((error) => error.code);
  return codes.some((code) => (
    code === 'model.missing'
    || code === 'model.unreadable'
    || code === 'whisper.missing'
  ));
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
 * POST a WAV to the studio narration route and stream NDJSON progress.
 * @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @param {string} projectId
 * @param {Blob | ArrayBuffer | Uint8Array} wavBody
 * @param {(progress: { step?: string }) => void} [onProgress]
 * @returns {Promise<AnimateNarrationResult>}
 */
export async function postAnimateNarration(fetchImpl, projectId, wavBody, onProgress) {
  /** @type {Response} */
  let response;
  try {
    response = await fetchImpl(
      `/api/projects/${encodeURIComponent(projectId)}/narration`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/x-ndjson',
          'Content-Type': 'audio/wav',
        },
        body: /** @type {BodyInit} */ (wavBody),
      },
    );
  } catch (error) {
    return {
      ok: false,
      refused: true,
      message: error instanceof Error ? error.message : 'The narration change was refused.',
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
          message: animateNarrationErrorMessage(payload),
          code: payload?.errors?.[0]?.code,
        };
      } catch {
        return {
          ok: false,
          refused: true,
          message: 'The narration change was refused.',
        };
      }
    }
    return {
      ok: false,
      refused: true,
      message: `The narration change was refused (${response.status}).`,
    };
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    return {
      ok: false,
      refused: true,
      message: 'The narration change was refused.',
    };
  }

  /** @type {AnimateNarrationResult | null} */
  let finalEvent = null;
  await readNdjson(response.body.getReader(), (event) => {
    if (event.type === 'progress') {
      onProgress?.({ step: typeof event.step === 'string' ? event.step : undefined });
      return;
    }
    if (event.type === 'done' && event.ok === true && event.project) {
      finalEvent = {
        ok: true,
        project: /** @type {Record<string, any>} */ (event.project),
        transcription: /** @type {{ ok: boolean, wordCount?: number, errors?: Array<{ code?: string, message?: string }> }} */ (
          event.transcription ?? { ok: false }
        ),
        ...('words' in event
          ? { words: /** @type {{ ok: boolean, errors?: Array<{ code?: string, message?: string }> }} */ (event.words) }
          : {}),
      };
      return;
    }
    if (event.type === 'error') {
      finalEvent = {
        ok: false,
        refused: true,
        message: animateNarrationErrorMessage(event),
        code: /** @type {Array<{ code?: string }> | undefined} */ (event.errors)?.[0]?.code,
      };
    }
  });

  if (finalEvent) return finalEvent;
  return {
    ok: false,
    refused: true,
    message: 'The narration change was refused.',
  };
}

/**
 * POST a words JSON file for a project that already has narration.
 * @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @param {string} projectId
 * @param {Blob | ArrayBuffer | Uint8Array | string} wordsBody
 * @returns {Promise<AnimateNarrationWordsResult>}
 */
export async function postAnimateNarrationWords(fetchImpl, projectId, wordsBody) {
  /** @type {Response} */
  let response;
  /** @type {any} */
  let payload;
  try {
    response = await fetchImpl(
      `/api/projects/${encodeURIComponent(projectId)}/narration/words`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: /** @type {BodyInit} */ (wordsBody),
      },
    );
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        message: 'The words file was refused.',
      };
    }
    payload = await response.json();
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'The words file was refused.',
    };
  }
  if (!response.ok || payload?.ok !== true || !payload.project) {
    return {
      ok: false,
      message: animateNarrationErrorMessage(payload),
    };
  }
  return {
    ok: true,
    project: payload.project,
    wordCount: typeof payload.wordCount === 'number'
      ? payload.wordCount
      : narrationWordCount(payload.project),
  };
}

/**
 * @param {AnimateNarrationDom} doc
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
 * Render Add / Replace narration controls for the open project.
 * @param {AnimateNarrationDom} doc
 * @param {{ replaceChildren: (...nodes: any[]) => void }} root
 * @param {Record<string, any> | null | undefined} project
 * @param {{
 *   busy?: boolean,
 *   offerWordsFile?: boolean,
 *   onPickWav?: () => void,
 *   onPickWords?: () => void,
 *   onRemove?: () => void,
 * }} [handlers]
 */
export function renderAnimateNarration(doc, root, project, handlers = {}) {
  const hasNarration = projectHasNarration(project);
  const anchors = anchoredObjectRows(project);
  const replaceDisabled = hasNarration && anchors.length > 0;
  const busy = handlers.busy === true;
  const reasonId = 'animate-narration-replace-reason';

  /** @type {any[]} */
  const nodes = [];

  const actions = doc.createElement('div');
  actions.className = 'animate-narration-actions';

  if (!hasNarration) {
    actions.append(
      actionButton(
        doc,
        'Add narration',
        'animate-narration-action',
        () => handlers.onPickWav?.(),
        { disabled: busy, id: 'animate-narration-add' },
      ),
    );
  } else {
    actions.append(
      actionButton(
        doc,
        'Replace narration',
        'animate-narration-action',
        () => handlers.onPickWav?.(),
        {
          disabled: busy || replaceDisabled,
          describedBy: replaceDisabled ? reasonId : undefined,
          id: 'animate-narration-replace',
        },
      ),
    );
  }
  if (hasNarration && handlers.onRemove) {
    actions.append(actionButton(doc, 'Remove narration', 'animate-narration-action', handlers.onRemove, {
      disabled: busy || replaceDisabled, describedBy: replaceDisabled ? 'animate-narration-remove-reason' : undefined,
      id: 'animate-narration-remove',
    }));
  }
  nodes.push(actions);

  if (replaceDisabled) {
    const reason = doc.createElement('p');
    reason.id = reasonId;
    reason.className = 'type-caption animate-narration-reason';
    reason.textContent = replaceNarrationDisabledReason(anchors);
    nodes.push(reason);
  }

  if (hasNarration && handlers.onRemove && replaceDisabled) {
    const reason = doc.createElement('p');
    reason.id = 'animate-narration-remove-reason';
    reason.className = 'type-caption animate-narration-reason';
    reason.textContent = 'Remove the layer word links before removing narration.';
    nodes.push(reason);
  }

  if (handlers.offerWordsFile === true) {
    const wordsActions = doc.createElement('div');
    wordsActions.className = 'animate-narration-actions';
    wordsActions.append(
      actionButton(
        doc,
        'Load words file',
        'animate-narration-action',
        () => handlers.onPickWords?.(),
        { disabled: busy, id: 'animate-narration-words' },
      ),
    );
    nodes.push(wordsActions);
  }

  root.replaceChildren(...nodes);
}
