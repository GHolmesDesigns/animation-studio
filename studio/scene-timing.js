// @ts-check
// Scene cue and hold controls for the local studio project page.
// Stored values remain in ticks. Time fields use the shared time formatter.

import { frameSizeText } from './frame-size.js';
import { formatClock, formatLength, formatMoment, parseTime, TICKS_PER_FRAME } from './time.js';

export { TICKS_PER_FRAME };

/**
 * @typedef {'cue' | 'hold'} SceneTimingField
 * @typedef {{
 *   id: string,
 *   name: string,
 *   order: number,
 *   cueTicks: number,
 *   holdTicks: number,
 *   cueFrames: number,
 *   holdFrames: number,
 *   durationTicks: number | null,
 *   phrase: string | null,
 *   drawingOrder: string[],
 *   layers: Array<{ id: string, name: string, stackIndex: number, hasPaths?: boolean }>,
 *   objectCues: Array<Record<string, any>>,
 * }} SceneTimingRow
 * @typedef {Record<string, any> & { scenes: SceneTimingRow[] }} SceneTimingView
 * @typedef {{
 *   field: SceneTimingField,
 *   sceneId: string,
 *   raw: string,
 *   input: { focus: () => void, value: string },
 * }} SceneTimingSaveDetail
 * @typedef {{ sceneId: string, cueFrames: number }} SceneTimingJumpDetail
 * @typedef {{ sceneId: string, phrase: string | null }} ScenePhraseChangeDetail
 */

/**
 * @param {number} durationFrames
 */
export function scrubMaxFrame(durationFrames) {
  if (!Number.isInteger(durationFrames) || durationFrames < 1) return 0;
  return durationFrames - 1;
}

/**
 * Project-absolute preview frame for a saved scene cue.
 * @param {number} cueFrames
 */
export function cuePreviewFrame(cueFrames) {
  if (!Number.isInteger(cueFrames) || cueFrames < 0) return 0;
  return cueFrames;
}

/** The scene's completed picture at its exclusive end, for read-only inspection.
 * @param {SceneTimingRow} scene */
export function sceneFinishedBoundaryFrame(scene) {
  if (!Number.isInteger(scene.cueTicks) || !Number.isInteger(scene.durationTicks) || !scene.durationTicks || scene.durationTicks < 1) return null;
  return Math.ceil((scene.cueTicks + scene.durationTicks) / TICKS_PER_FRAME);
}

/** The first project frame showing the completed layer, within its scene.
 * @param {SceneTimingRow} scene @param {string} layerId */
export function layerFinishedFrame(scene, layerId) {
  if (!scene.layers.some((layer) => layer.id === layerId) || !scene.durationTicks || scene.durationTicks < 1) return null;
  const cue = scene.objectCues.find((row) => row.layerId === layerId);
  const end = Number.isFinite(cue?.drawEndTicks) ? cue.drawEndTicks
    : (cue?.visibleFromTicks ?? cue?.cueTicks ?? 0) + (cue?.drawDurationTicks ?? cue?.normalDrawDurationTicks ?? 0);
  const boundary = sceneFinishedBoundaryFrame(scene);
  return boundary === null ? null : Math.min(boundary, Math.max(scene.cueFrames, Math.ceil((scene.cueTicks + end) / TICKS_PER_FRAME)));
}

/** Whether a later scene covers the selected scene at this video frame.
 * @param {SceneTimingView} view @param {string} sceneId @param {number} frame */
export function sceneIsCovered(view, sceneId, frame) {
  const index = view.scenes.findIndex((scene) => scene.id === sceneId);
  return index >= 0 && view.scenes.slice(index + 1).some((scene) =>
    scene.cueFrames <= frame && frame < scene.cueFrames + (scene.durationTicks ?? 0) / TICKS_PER_FRAME);
}

/**
 * @param {Record<string, any>} project
 * @returns {Record<string, string>}
 */
export function projectMetaRows(project) {
  const narration = project.narration?.status === 'present'
    ? `Present (${formatLength(project.narration.durationTicks)})`
    : 'Missing';
  const sceneCount = typeof project.sceneCount === 'number'
    ? project.sceneCount
    : (project.scenes?.length ?? 0);
  return {
    Size: frameSizeText(project.size),
    Scenes: String(sceneCount),
    Length: formatClock(project.durationTicks),
    Narration: narration,
  };
}

/**
 * @param {Record<string, any>} scene
 * @returns {SceneTimingRow}
 */
function sceneRow(scene) {
  const cueTicks = typeof scene.cueTicks === 'number' ? scene.cueTicks : 0;
  const holdTicks = typeof scene.holdTicks === 'number' ? scene.holdTicks : 0;
  const name = typeof scene.name === 'string' && scene.name.length > 0 ? scene.name : String(scene.id);
  const phrase = Object.prototype.hasOwnProperty.call(scene, 'phrase')
    ? (scene.phrase === null ? null : (typeof scene.phrase === 'string' ? scene.phrase : null))
    : null;
  return {
    id: String(scene.id),
    name,
    order: typeof scene.order === 'number' ? scene.order : 0,
    cueTicks,
    holdTicks,
    cueFrames: cueTicks / TICKS_PER_FRAME,
    holdFrames: holdTicks / TICKS_PER_FRAME,
    durationTicks: typeof scene.durationTicks === 'number' ? scene.durationTicks : null,
    phrase,
    drawingOrder: Array.isArray(scene.drawingOrder) ? [...scene.drawingOrder] : [],
    layers: Array.isArray(scene.layers) ? scene.layers.flatMap((layer) => {
      if (typeof layer?.id !== 'string') return [];
      return [{ id: layer.id, name: typeof layer.name === 'string' ? layer.name : layer.id,
        stackIndex: typeof layer.stackIndex === 'number' ? layer.stackIndex : 0,
        ...(typeof layer.hasPaths === 'boolean' ? { hasPaths: layer.hasPaths } : {}) }];
    }) : [],
    objectCues: Array.isArray(scene.objectCues)
      ? scene.objectCues.map((cue) => ({ .../** @type {Record<string, any>} */ (cue) }))
      : [],
  };
}

/**
 * @param {Record<string, any>} project
 * @returns {SceneTimingView}
 */
export function sceneTimingView(project) {
  const scenes = (Array.isArray(project.scenes) ? project.scenes : [])
    .map((scene) => sceneRow(/** @type {Record<string, any>} */ (scene)))
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return { ...project, scenes };
}

/**
 * @param {unknown} body
 */
export function timingErrorMessage(body) {
  const record = /** @type {{ errors?: Array<{ message?: string }> }} */ (body);
  const message = record?.errors?.[0]?.message;
  return typeof message === 'string' && message.length > 0
    ? message
    : 'The timing change was refused.';
}

/**
 * Save one scene cue or one scene hold. A refusal returns the same view
 * the caller passed in, so a failed write cannot replace another field.
 * @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @param {string} projectId
 * @param {SceneTimingField} field
 * @param {string} sceneId
 * @param {string} raw
 * @param {SceneTimingView | null} view
 */
export async function saveSceneTiming(fetchImpl, projectId, field, sceneId, raw, view) {
  const scene = view?.scenes.find((row) => row.id === sceneId);
  const originalTicks = field === 'cue' ? scene?.cueTicks : scene?.holdTicks;
  const parsed = parseTime(raw, { originalTicks, length: field === 'hold' });
  if (!parsed.ok) {
    return { ok: /** @type {const} */ (false), posted: false, message: parsed.message, view };
  }
  if (parsed.ticks === originalTicks) {
    return { ok: /** @type {const} */ (true), posted: false, message: '', view };
  }
  // The last scene can have an authored, padded drawing window. Use the
  // same end edit as the timeline so changing its pause preserves that window.
  const end = field === 'hold' && view?.scenes.at(-1)?.id === sceneId
    ? view.timelineDrag?.find((row) => row.kind === 'scene-end' && row.sceneId === sceneId) : null;
  const action = end ? 'timeline-drag' : field === 'cue' ? 'scene-cue' : 'scene-hold';
  const body = end && typeof parsed.ticks === 'number' && typeof originalTicks === 'number'
    ? { kind: 'scene-end', sceneId, ticks: end.value + parsed.ticks - originalTicks }
    : field === 'cue'
    ? { sceneId, cueTicks: parsed.ticks }
    : { sceneId, holdTicks: parsed.ticks };
  /** @type {Response} */
  let response;
  /** @type {any} */
  let payload;
  try {
    response = await fetchImpl(
      `/api/projects/${encodeURIComponent(projectId)}/timing/${action}`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
    );
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        ok: /** @type {const} */ (false),
        posted: true,
        uncertain: /** @type {const} */ (true),
        message: 'The timing save could not be confirmed.',
        view,
      };
    }
    payload = await response.json();
  } catch (error) {
    return {
      ok: /** @type {const} */ (false),
      posted: true,
      uncertain: /** @type {const} */ (true),
      message: error instanceof Error ? error.message : 'The timing save could not be confirmed.',
      view,
    };
  }
  if (!response.ok || payload?.ok !== true || !payload.project) {
    return {
      ok: /** @type {const} */ (false),
      posted: true,
      ...(response.status >= 500 || (response.ok && payload?.ok !== false) ? { uncertain: /** @type {const} */ (true) } : {}),
      message: timingErrorMessage(payload),
      view,
    };
  }
  return {
    ok: /** @type {const} */ (true),
    posted: true,
    message: '',
    view: sceneTimingView(payload.project),
  };
}

/**
 * @param {Document} document
 * @param {HTMLElement} parent
 * @param {{ id: string, label: string, value: string, describedBy: string }} spec
 */
function appendFrameField(document, parent, spec) {
  const label = document.createElement('label');
  label.className = 'type-label frame-field';
  label.htmlFor = spec.id;
  label.textContent = spec.label;
  const input = document.createElement('input');
  input.id = spec.id;
  input.type = 'text';
  input.value = spec.value;
  input.setAttribute('inputmode', 'text');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('aria-describedby', spec.describedBy);
  label.append(input);
  parent.append(label);
  return input;
}

/**
 * @param {Document} document
 * @param {string} text
 * @param {string} accessibleName
 * @param {string} action
 * @param {string} sceneId
 */
function actionButton(document, text, accessibleName, action, sceneId) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'control';
  button.textContent = text;
  button.setAttribute('aria-label', accessibleName);
  button.setAttribute('data-timing-action', action);
  button.setAttribute('data-scene-id', sceneId);
  return button;
}

/**
 * @param {Document} document
 * @param {HTMLElement} parent
 * @param {{
 *   scene: SceneTimingRow,
 *   isLast: boolean,
 *   errorId: string,
 *   onPhraseChange?: (detail: ScenePhraseChangeDetail) => void,
 * }} spec
 */
function appendOpeningPhraseField(document, parent, spec) {
  const { scene, isLast, errorId, onPhraseChange } = spec;
  const phraseId = `scene-phrase-${scene.id}`;
  const closingId = `scene-phrase-closing-${scene.id}`;
  const wrap = document.createElement('div');
  wrap.className = 'scene-phrase-field';

  const label = document.createElement('label');
  label.className = 'type-label frame-field';
  label.htmlFor = phraseId;
  label.textContent = `Opening phrase for ${scene.name}`;
  const input = document.createElement('input');
  input.id = phraseId;
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = true;
  input.setAttribute('aria-describedby', errorId);
  const closing = scene.phrase === null && isLast;
  input.value = closing || scene.phrase === null ? '' : String(scene.phrase ?? '');
  input.disabled = closing;
  label.append(input);
  wrap.append(label);

  if (isLast) {
    const closingLabel = document.createElement('label');
    closingLabel.className = 'type-label scene-phrase-closing';
    closingLabel.htmlFor = closingId;
    const checkbox = document.createElement('input');
    checkbox.id = closingId;
    checkbox.type = 'checkbox';
    checkbox.checked = closing;
    checkbox.setAttribute('aria-describedby', errorId);
    const closingText = document.createElement('span');
    closingText.textContent = ' no words (closing scene)';
    closingLabel.append(checkbox, closingText);
    wrap.append(closingLabel);
    checkbox.addEventListener('change', () => {
      input.disabled = checkbox.checked === true;
      if (checkbox.checked) input.value = '';
      onPhraseChange?.({
        sceneId: scene.id,
        phrase: checkbox.checked ? null : input.value,
      });
    });
  }

  input.addEventListener('input', () => {
    if (isLast) {
      const box = /** @type {HTMLInputElement | null} */ (document.getElementById(closingId));
      if (box?.checked) return;
    }
    onPhraseChange?.({ sceneId: scene.id, phrase: input.value });
  });

  parent.append(wrap);
  return input;
}

/**
 * @param {Document} document
 * @param {HTMLElement} list
 * @param {SceneTimingView} view
 * @param {{
 *   onSave: (detail: SceneTimingSaveDetail) => void,
 *   onJump: (detail: SceneTimingJumpDetail) => void,
 *   onPhraseChange?: (detail: ScenePhraseChangeDetail) => void,
 * }} handlers
 */
export function renderSceneTimingList(document, list, view, handlers) {
  list.replaceChildren();
  const lastIndex = view.scenes.length - 1;
  for (let index = 0; index < view.scenes.length; index += 1) {
    const scene = view.scenes[index];
    const isLast = index === lastIndex;
    const item = document.createElement('li');
    item.id = 'scene-timing-item-' + scene.id;
    const fields = document.createElement('fieldset');
    fields.className = 'scene-timing-fields';
    const legend = document.createElement('legend');
    legend.className = 'type-heading';
    legend.textContent = scene.name;
    fields.append(legend);

    const grid = document.createElement('div');
    grid.className = 'scene-timing-grid';
    const cueId = `scene-cue-${scene.id}`;
    const holdId = `scene-hold-${scene.id}`;
    const errorId = `scene-timing-error-${scene.id}`;
    const cueInput = appendFrameField(document, grid, {
      id: cueId,
      label: `Starts at for ${scene.name}`,
      value: formatMoment(scene.cueTicks),
      describedBy: errorId,
    });
    const holdInput = appendFrameField(document, grid, {
      id: holdId,
      label: `Pause at the end for ${scene.name}`,
      value: formatLength(scene.holdTicks),
      describedBy: errorId,
    });
    fields.append(grid);

    appendOpeningPhraseField(document, fields, {
      scene,
      isLast,
      errorId,
      onPhraseChange: handlers.onPhraseChange,
    });

    const actions = document.createElement('div');
    actions.className = 'scene-timing-actions';
    const saveCue = actionButton(
      document,
      'Save start',
      `Save start for ${scene.name}`,
      'save-cue',
      scene.id,
    );
    const saveHold = actionButton(
      document,
      'Save pause',
      `Save pause at the end for ${scene.name}`,
      'save-hold',
      scene.id,
    );
    const jump = actionButton(
      document,
      'Go to start',
      `Go to the start of ${scene.name}`,
      'jump-cue',
      scene.id,
    );
    /**
     * @param {SceneTimingField} field
     * @param {HTMLInputElement} input
     */
    const save = (field, input) => {
      handlers.onSave({ field, sceneId: scene.id, raw: input.value, input });
    };
    saveCue.addEventListener('click', () => save('cue', /** @type {HTMLInputElement} */ (cueInput)));
    saveHold.addEventListener('click', () => save('hold', /** @type {HTMLInputElement} */ (holdInput)));
    cueInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      save('cue', /** @type {HTMLInputElement} */ (cueInput));
    });
    holdInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      save('hold', /** @type {HTMLInputElement} */ (holdInput));
    });
    jump.addEventListener('click', () => {
      handlers.onJump({ sceneId: scene.id, cueFrames: scene.cueFrames });
    });
    actions.append(saveCue, saveHold, jump);
    fields.append(actions);

    const error = document.createElement('p');
    error.id = errorId;
    error.className = 'type-body notice scene-timing-error';
    error.setAttribute('role', 'alert');
    fields.append(error);
    item.append(fields);
    list.append(item);
  }
}

/**
 * @param {Document} document
 * @param {string} sceneId
 * @param {SceneTimingField} field
 * @param {string} message
 */
export function showSceneTimingError(document, sceneId, field, message) {
  const error = document.getElementById(`scene-timing-error-${sceneId}`);
  if (error) error.textContent = message;
  const input = document.getElementById(field === 'cue' ? `scene-cue-${sceneId}` : `scene-hold-${sceneId}`);
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    if (typeof input.focus === 'function') input.focus();
  }
}

/**
 * @param {Document} document
 * @param {string} sceneId
 */
export function clearSceneTimingError(document, sceneId) {
  const error = document.getElementById(`scene-timing-error-${sceneId}`);
  if (error) error.textContent = '';
  for (const id of [`scene-cue-${sceneId}`, `scene-hold-${sceneId}`]) {
    document.getElementById(id)?.removeAttribute('aria-invalid');
  }
}

/**
 * @param {Document} document
 * @param {string} sceneId
 * @param {SceneTimingField} field
 */
export function focusSceneTimingField(document, sceneId, field) {
  const input = document.getElementById(field === 'cue' ? `scene-cue-${sceneId}` : `scene-hold-${sceneId}`);
  if (input && typeof input.focus === 'function') input.focus();
}
