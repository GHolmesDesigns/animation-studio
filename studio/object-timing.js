// @ts-check
// Object cue, draw duration, and word anchor controls for one selected scene.
// Cue values are scene-local whole frames. A draw duration is a positive
// integer tick count, and a blank duration clears it. This file is served
// to the browser, so it does not import from src/.

import {
  parseWholeFrames,
  sceneTimingView,
  TICKS_PER_FRAME,
} from './scene-timing.js';

/**
 * @typedef {'cue' | 'duration' | 'anchor'} ObjectTimingField
 * @typedef {{
 *   index: number,
 *   text: string,
 *   startTicks: number,
 * }} NarrationWordRow
 * @typedef {{
 *   layerId: string,
 *   name: string,
 *   cueTicks: number,
 *   cueFrames: number,
 *   drawDurationTicks: number | null,
 *   reveal: string,
 *   anchor: { wordIndex: number } | null,
 * }} ObjectTimingRow
 * @typedef {{
 *   field: ObjectTimingField,
 *   sceneId: string,
 *   layerId: string,
 *   raw: string,
 *   input: { focus: () => void, value: string },
 *   fromTimeline?: boolean,
 * }} ObjectTimingSaveDetail
 * @typedef {{
 *   onSave: (detail: ObjectTimingSaveDetail) => void,
 *   onSelectScene: (sceneId: string) => void,
 * }} ObjectTimingHandlers
 */

export { TICKS_PER_FRAME };

/**
 * Blank restores the fixed pen speed. Any other value must be a positive
 * integer tick count. Zero is not a duration.
 * @param {unknown} raw
 * @returns {{ ok: true, ticks: number | null } | { ok: false, message: string }}
 */
export function parseOptionalTicks(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text === '') return { ok: true, ticks: null };
  if (!/^[1-9]\d*$/.test(text)) {
    return {
      ok: false,
      message: 'Enter a positive whole number of ticks, or leave the duration blank to clear it.',
    };
  }
  const ticks = Number(text);
  if (!Number.isSafeInteger(ticks)) {
    return {
      ok: false,
      message: 'Enter a positive whole number of ticks, or leave the duration blank to clear it.',
    };
  }
  return { ok: true, ticks };
}

/**
 * Blank clears the anchor. A selected word is its index in narration.words.
 * @param {unknown} raw
 * @returns {{ ok: true, wordIndex: number | null } | { ok: false, message: string }}
 */
export function parseWordIndex(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text === '') return { ok: true, wordIndex: null };
  if (!/^\d+$/.test(text)) {
    return { ok: false, message: 'Choose a narration word, or clear the anchor.' };
  }
  const wordIndex = Number(text);
  if (!Number.isSafeInteger(wordIndex)) {
    return { ok: false, message: 'Choose a narration word, or clear the anchor.' };
  }
  return { ok: true, wordIndex };
}

/**
 * @param {Record<string, any>} project
 * @returns {NarrationWordRow[]}
 */
export function narrationWordRows(project) {
  const words = project.narration?.words;
  if (!Array.isArray(words)) return [];
  return words.flatMap((word) => {
    const row = /** @type {Record<string, any>} */ (word);
    if (!Number.isInteger(row.index) || typeof row.text !== 'string' || !Number.isInteger(row.startTicks)) {
      return [];
    }
    return [{ index: row.index, text: row.text, startTicks: row.startTicks }];
  });
}

/**
 * @param {Record<string, any>} scene
 * @returns {ObjectTimingRow[]}
 */
export function objectRowsForScene(scene) {
  const cues = Array.isArray(scene.objectCues) ? scene.objectCues : [];
  return cues.map((cue) => {
    const row = /** @type {Record<string, any>} */ (cue);
    const cueTicks = typeof row.cueTicks === 'number' ? row.cueTicks : 0;
    const layerId = String(row.layerId);
    const name = typeof row.name === 'string' && row.name.length > 0 ? row.name : layerId;
    const duration = row.drawDurationTicks;
    const wordIndex = row.anchor?.wordIndex;
    return {
      layerId,
      name,
      cueTicks,
      cueFrames: cueTicks / TICKS_PER_FRAME,
      drawDurationTicks: typeof duration === 'number' ? duration : null,
      reveal: typeof row.reveal === 'string' ? row.reveal : 'draw',
      anchor: Number.isInteger(wordIndex) ? { wordIndex } : null,
    };
  });
}

/**
 * @param {unknown} body
 */
export function objectTimingErrorMessage(body) {
  const record = /** @type {{ errors?: Array<{ code?: string, message?: string }> }} */ (body);
  const error = record?.errors?.[0];
  const code = typeof error?.code === 'string' ? error.code : '';
  const message = typeof error?.message === 'string' ? error.message : '';
  if (code && message) return `${code}: ${message}`;
  if (message) return message;
  if (code) return code;
  return 'The timing change was refused.';
}

/**
 * Save one object cue, draw duration, or word anchor. A refusal returns the
 * same view the caller passed in, so a failed write cannot replace another field.
 * @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @param {string} projectId
 * @param {ObjectTimingField} field
 * @param {string} sceneId
 * @param {string} layerId
 * @param {string} raw
 * @param {import('./scene-timing.js').SceneTimingView | null} view
 */
export async function saveObjectTiming(fetchImpl, projectId, field, sceneId, layerId, raw, view) {
  /** @type {Record<string, unknown>} */
  let body;
  /** @type {string} */
  let action;
  if (field === 'cue') {
    const parsed = parseWholeFrames(raw);
    if (!parsed.ok) {
      return { ok: /** @type {const} */ (false), posted: false, message: parsed.message, view };
    }
    action = 'object-cue';
    body = { sceneId, layerId, cueTicks: parsed.ticks };
  } else if (field === 'duration') {
    const parsed = parseOptionalTicks(raw);
    if (!parsed.ok) {
      return { ok: /** @type {const} */ (false), posted: false, message: parsed.message, view };
    }
    action = 'object-duration';
    body = { sceneId, layerId, durationTicks: parsed.ticks };
  } else {
    const parsed = parseWordIndex(raw);
    if (!parsed.ok) {
      return { ok: /** @type {const} */ (false), posted: false, message: parsed.message, view };
    }
    action = 'object-anchor';
    body = { sceneId, layerId, wordIndex: parsed.wordIndex };
  }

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
        message: 'The timing change was refused.',
        view,
      };
    }
    payload = await response.json();
  } catch (error) {
    return {
      ok: /** @type {const} */ (false),
      posted: true,
      message: error instanceof Error ? error.message : 'The timing change was refused.',
      view,
    };
  }
  if (!response.ok || payload?.ok !== true || !payload.project) {
    return {
      ok: /** @type {const} */ (false),
      posted: true,
      message: objectTimingErrorMessage(payload),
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
 * What Animate says after a saved edit. A picked word does not move the drawing
 * until the project is timed again (decision 0089), so a saved or cleared word
 * anchor says so. Other fields keep the plain message.
 * @param {ObjectTimingField} field
 * @param {string} name
 * @param {boolean} cleared
 */
export function objectTimingSavedMessage(field, name, cleared) {
  const label = field === 'cue' ? 'cue' : field === 'duration' ? 'draw duration' : 'word anchor';
  const base = `${cleared ? 'Cleared' : 'Saved'} the ${label} for ${name}.`;
  if (field !== 'anchor') return base;
  return cleared
    ? `${base} The drawing returns to its scene's opening word the next time the project is timed to narration.`
    : `${base} The drawing moves the next time the project is timed to narration.`;
}

/**
 * @param {number | null} ticks
 */
function formatTicks(ticks) {
  return typeof ticks === 'number' ? String(ticks) : '';
}

/**
 * @param {number} frames
 */
function formatFrames(frames) {
  return Number.isFinite(frames) ? String(frames) : '';
}

/**
 * @param {Document} document
 * @param {HTMLElement} parent
 * @param {{ id: string, label: string, value: string, describedBy: string, min: string }} spec
 */
function appendNumberField(document, parent, spec) {
  const label = document.createElement('label');
  label.className = 'type-label frame-field';
  label.htmlFor = spec.id;
  label.textContent = spec.label;
  const input = document.createElement('input');
  input.id = spec.id;
  input.type = 'number';
  input.min = spec.min;
  input.step = '1';
  input.value = spec.value;
  input.setAttribute('inputmode', 'numeric');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('aria-label', spec.label);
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
 * @param {string} layerId
 */
function actionButton(document, text, accessibleName, action, sceneId, layerId) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'control';
  button.textContent = text;
  button.setAttribute('aria-label', accessibleName);
  button.setAttribute('data-timing-action', action);
  button.setAttribute('data-scene-id', sceneId);
  button.setAttribute('data-layer-id', layerId);
  return button;
}

/**
 * @param {Document} document
 * @param {HTMLElement} root
 * @param {import('./scene-timing.js').SceneTimingView} view
 * @param {string | null} selectedSceneId
 * @param {ObjectTimingHandlers} handlers
 */
export function renderObjectTiming(document, root, view, selectedSceneId, handlers) {
  root.replaceChildren();
  const scenes = view.scenes;
  if (scenes.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'type-body';
    empty.textContent = 'This project has no scenes.';
    root.append(empty);
    return;
  }

  const scene = scenes.find((row) => row.id === selectedSceneId) ?? scenes[0];
  const picker = document.createElement('div');
  picker.className = 'object-timing-scene';
  const pickerLabel = document.createElement('label');
  pickerLabel.className = 'type-label';
  pickerLabel.htmlFor = 'object-scene';
  pickerLabel.textContent = 'Scene';
  const select = document.createElement('select');
  select.id = 'object-scene';
  for (const row of scenes) {
    const option = document.createElement('option');
    option.value = row.id;
    option.textContent = row.name;
    select.append(option);
  }
  select.value = scene.id;
  select.addEventListener('change', () => {
    handlers.onSelectScene(select.value);
  });
  picker.append(pickerLabel, select);
  root.append(picker);
  const hint = document.createElement('p');
  hint.className = 'type-caption object-timing-note';
  hint.textContent = 'Cues are frames from the start of this scene. Leave a duration blank to use the fixed pen speed.';
  root.append(hint);

  const words = narrationWordRows(view);
  if (words.length === 0) {
    const note = document.createElement('p');
    note.id = 'object-timing-words-note';
    note.className = 'type-body notice object-timing-note';
    note.textContent = 'This project has no narration words.';
    root.append(note);
  }

  const objects = objectRowsForScene(scene);
  if (objects.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'type-body';
    empty.textContent = 'This scene has no objects.';
    root.append(empty);
    return;
  }

  const heading = document.createElement('h3');
  heading.id = `object-list-heading-${scene.id}`;
  heading.className = 'type-heading';
  heading.textContent = `Objects in ${scene.name}`;
  const list = document.createElement('ul');
  list.className = 'object-list';
  list.setAttribute('aria-labelledby', heading.id);
  root.append(heading, list);

  for (const object of objects) {
    const item = document.createElement('li');
    const fields = document.createElement('fieldset');
    fields.className = 'object-fields';
    const legend = document.createElement('legend');
    legend.className = 'type-heading';
    legend.textContent = object.name;
    fields.append(legend);

    const errorId = `object-timing-error-${scene.id}-${object.layerId}`;
    const grid = document.createElement('div');
    grid.className = 'object-timing-grid';
    const cueInput = appendNumberField(document, grid, {
      id: `object-cue-${scene.id}-${object.layerId}`,
      label: `Cue for ${object.name} (frames)`,
      value: formatFrames(object.cueFrames),
      describedBy: errorId,
      min: '0',
    });
    const durationInput = appendNumberField(document, grid, {
      id: `object-duration-${scene.id}-${object.layerId}`,
      label: `Draw duration for ${object.name} (ticks)`,
      value: formatTicks(object.drawDurationTicks),
      describedBy: errorId,
      min: '1',
    });
    /** @type {{ focus: () => void, value: string } | null} */
    let anchorSelect = null;
    if (words.length > 0) {
      const anchorWrap = document.createElement('div');
      anchorWrap.className = 'frame-field';
      const anchorLabel = document.createElement('label');
      anchorLabel.className = 'type-label';
      anchorLabel.htmlFor = `object-anchor-${scene.id}-${object.layerId}`;
      anchorLabel.textContent = `Word anchor for ${object.name}`;
      const anchor = document.createElement('select');
      anchor.id = `object-anchor-${scene.id}-${object.layerId}`;
      anchor.setAttribute('aria-label', `Word anchor for ${object.name}`);
      anchor.setAttribute('aria-describedby', errorId);
      const none = document.createElement('option');
      none.value = '';
      none.textContent = 'None';
      anchor.append(none);
      for (const word of words) {
        const option = document.createElement('option');
        option.value = String(word.index);
        option.textContent = `${word.index} · ${word.text}`;
        anchor.append(option);
      }
      anchor.value = object.anchor ? String(object.anchor.wordIndex) : '';
      anchorWrap.append(anchorLabel, anchor);
      grid.append(anchorWrap);
      anchorSelect = anchor;
    }
    fields.append(grid);

    const actions = document.createElement('div');
    actions.className = 'object-timing-actions';
    /**
     * @param {ObjectTimingField} field
     * @param {{ focus: () => void, value: string }} input
     */
    const save = (field, input) => {
      handlers.onSave({
        field,
        sceneId: scene.id,
        layerId: object.layerId,
        raw: input.value,
        input,
      });
    };
    const saveCue = actionButton(
      document,
      'Save cue',
      `Save cue for ${object.name}`,
      'save-cue',
      scene.id,
      object.layerId,
    );
    saveCue.addEventListener('click', () => save('cue', cueInput));
    cueInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      save('cue', cueInput);
    });
    const saveDuration = actionButton(
      document,
      'Save duration',
      `Save draw duration for ${object.name}`,
      'save-duration',
      scene.id,
      object.layerId,
    );
    saveDuration.addEventListener('click', () => save('duration', durationInput));
    durationInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      save('duration', durationInput);
    });
    actions.append(saveCue, saveDuration);
    if (object.drawDurationTicks !== null) {
      const clearDuration = actionButton(
        document,
        'Clear duration',
        `Clear draw duration for ${object.name}`,
        'clear-duration',
        scene.id,
        object.layerId,
      );
      clearDuration.addEventListener('click', () => {
        durationInput.value = '';
        save('duration', durationInput);
      });
      actions.append(clearDuration);
    }
    if (anchorSelect) {
      const saveAnchor = actionButton(
        document,
        'Save anchor',
        `Save word anchor for ${object.name}`,
        'save-anchor',
        scene.id,
        object.layerId,
      );
      const chosen = anchorSelect;
      saveAnchor.addEventListener('click', () => save('anchor', chosen));
      actions.append(saveAnchor);
    }
    if (object.anchor) {
      const clearAnchor = actionButton(
        document,
        'Clear anchor',
        `Clear word anchor for ${object.name}`,
        'clear-anchor',
        scene.id,
        object.layerId,
      );
      clearAnchor.addEventListener('click', () => {
        const anchor = document.getElementById(`object-anchor-${scene.id}-${object.layerId}`);
        if (anchor) anchor.value = '';
        handlers.onSave({
          field: 'anchor',
          sceneId: scene.id,
          layerId: object.layerId,
          raw: '',
          input: anchor ?? { focus() {}, value: '' },
        });
      });
      actions.append(clearAnchor);
    }
    fields.append(actions);

    const error = document.createElement('p');
    error.id = errorId;
    error.className = 'type-body notice object-timing-error';
    error.setAttribute('role', 'alert');
    fields.append(error);
    item.append(fields);
    list.append(item);
  }
}

/**
 * @param {ObjectTimingField} field
 * @param {string} sceneId
 * @param {string} layerId
 */
function fieldElementId(field, sceneId, layerId) {
  if (field === 'cue') return `object-cue-${sceneId}-${layerId}`;
  if (field === 'duration') return `object-duration-${sceneId}-${layerId}`;
  return `object-anchor-${sceneId}-${layerId}`;
}

/**
 * @param {Document} document
 * @param {string} sceneId
 * @param {string} layerId
 * @param {ObjectTimingField} field
 * @param {string} message
 */
export function showObjectTimingError(document, sceneId, layerId, field, message) {
  const error = document.getElementById(`object-timing-error-${sceneId}-${layerId}`);
  if (error) error.textContent = message;
  const input = document.getElementById(fieldElementId(field, sceneId, layerId));
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    if (typeof input.focus === 'function') input.focus();
  }
}

/**
 * @param {Document} document
 * @param {string} sceneId
 * @param {string} layerId
 */
export function clearObjectTimingError(document, sceneId, layerId) {
  const error = document.getElementById(`object-timing-error-${sceneId}-${layerId}`);
  if (error) error.textContent = '';
  for (const field of /** @type {const} */ (['cue', 'duration', 'anchor'])) {
    document.getElementById(fieldElementId(field, sceneId, layerId))?.removeAttribute('aria-invalid');
  }
}

/**
 * @param {Document} document
 * @param {string} sceneId
 * @param {string} layerId
 * @param {ObjectTimingField} field
 */
export function focusObjectTimingField(document, sceneId, layerId, field) {
  const input = document.getElementById(fieldElementId(field, sceneId, layerId));
  if (input && typeof input.focus === 'function') input.focus();
}
