// @ts-check
// Undo and redo for the open project. Buttons and shortcuts call the history
// routes from C134. This file does not store history and does not render a
// history list.

import { composeLayersFromScene, composeSceneRow, resolveComposeLayerId } from './compose-layers.js';
import { composeSceneHref, composeScenesFromSummary, resolveComposeSceneId } from './compose-scenes.js';
import { parseEditorMode } from './editor-mode.js';

/** Shown when the server refuses with history.stale. */
export const HISTORY_STALE_MESSAGE = 'The project changed outside the studio. This step was not applied. Reload to see the project as it is now.';

/** @typedef {'undo' | 'redo'} HistoryDirection */

/** @param {HistoryDirection} direction @param {string} label */
export function historyResultMessage(direction, label) {
  return label ? (direction === 'undo' ? 'Undone: ' : 'Redone: ') + label : '';
}

/**
 * @typedef {{
 *   ok: true,
 *   label: string,
 *   undoLabel: string | null,
 *   redoLabel: string | null,
 *   project: Record<string, any> | null,
 * }} HistoryStepOk
 * @typedef {{
 *   ok: false,
 *   stale: boolean,
 *   skipped?: boolean,
 *   code: string,
 *   message: string,
 *   project?: null,
 * }} HistoryStepFail
 * @typedef {HistoryStepOk | HistoryStepFail} HistoryStepResult
 */

const TEXT_INPUT_TYPES = new Set([
  '',
  'text',
  'search',
  'url',
  'tel',
  'email',
  'password',
  'number',
]);

/**
 * Accessible name and tooltip for one history button.
 * An empty step leaves the bare verb, which is the disabled label.
 * @param {HistoryDirection} direction
 * @param {string | null | undefined} stepLabel
 */
export function historyControlName(direction, stepLabel) {
  const verb = direction === 'redo' ? 'Redo' : 'Undo';
  const step = typeof stepLabel === 'string' ? stepLabel.trim() : '';
  return step === '' ? verb : `${verb} ${step}`;
}

/**
 * @param {unknown} value
 * @returns {string | null}
 */
function cleanStepLabel(value) {
  if (typeof value !== 'string') return null;
  const step = value.trim();
  return step === '' ? null : step;
}

/**
 * @param {any} button
 * @param {HistoryDirection} direction
 * @param {string | null} stepLabel
 */
function paintHistoryButton(button, direction, stepLabel) {
  if (!button) return;
  const name = historyControlName(direction, stepLabel);
  const enabled = stepLabel !== null;
  button.disabled = !enabled;
  button.textContent = direction === 'redo' ? 'Redo' : 'Undo';
  const tooltip = name + (direction === 'redo' ? ' (Ctrl+Shift+Z / Cmd+Shift+Z / Ctrl+Y)' : ' (Ctrl+Z / Cmd+Z)');
  if (typeof button.setAttribute === 'function') {
    button.setAttribute('aria-label', name);
    button.setAttribute('title', tooltip);
    button.setAttribute(
      'aria-keyshortcuts',
      direction === 'redo'
        ? 'Control+Shift+Z Meta+Shift+Z Control+Y'
        : 'Control+Z Meta+Z',
    );
    if (enabled) button.removeAttribute('disabled');
    else button.setAttribute('disabled', '');
  }
  button.title = tooltip;
}

/**
 * @param {any} undoButton
 * @param {any} redoButton
 * @param {{ undoLabel?: string | null, redoLabel?: string | null } | null | undefined} view
 */
export function applyHistoryButtons(undoButton, redoButton, view) {
  paintHistoryButton(undoButton, 'undo', cleanStepLabel(view?.undoLabel));
  paintHistoryButton(redoButton, 'redo', cleanStepLabel(view?.redoLabel));
}

/**
 * True when the event target is editing text, including a phrase or cue field.
 * Checkbox, range, and button controls are not text fields.
 * @param {any} target
 */
export function isHistoryTextTarget(target) {
  let node = target;
  while (node && typeof node === 'object') {
    const tag = String(node.tagName ?? '').toUpperCase();
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
      const type = String(node.type ?? 'text').toLowerCase();
      return TEXT_INPUT_TYPES.has(type);
    }
    if (node.isContentEditable === true) return true;
    node = node.parentElement ?? null;
  }
  return false;
}

/**
 * Undo or redo chord, or null when the shortcut does not apply.
 * Ctrl+Y is the Windows redo chord. A text field keeps its own undo.
 * @param {any} event
 * @returns {HistoryDirection | null}
 */
export function historyShortcutDirection(event) {
  if (!event || event.altKey === true) return null;
  if (isHistoryTextTarget(event.target)) return null;
  const key = String(event.key ?? '').toLowerCase();
  const code = String(event.code ?? '');
  const ctrl = event.ctrlKey === true;
  const meta = event.metaKey === true;
  if (!ctrl && !meta) return null;
  const undoKey = key === 'z' || code === 'KeyZ';
  const redoKey = key === 'y' || code === 'KeyY';
  if (undoKey && event.shiftKey !== true) return 'undo';
  if (undoKey && event.shiftKey === true) return 'redo';
  if (redoKey && ctrl && !meta && event.shiftKey !== true) return 'redo';
  return null;
}

/**
 * Scene and layer to keep after a history step.
 * A scene that comes back (undo of a delete) is selected.
 * A scene or layer that is gone falls back to the first scene, then that
 * scene's first layer when the previous layer is gone.
 * @param {Record<string, any> | null | undefined} before
 * @param {Record<string, any> | null | undefined} after
 * @param {string | null | undefined} sceneId
 * @param {string | null | undefined} layerId
 */
export function historySelectionAfterStep(before, after, sceneId, layerId) {
  const beforeIds = new Set(composeScenesFromSummary(before).map((scene) => scene.id));
  const afterScenes = composeScenesFromSummary(after);
  const restored = afterScenes.filter((scene) => !beforeIds.has(scene.id));
  const restoredSceneId = restored.length === 1 ? restored[0].id : null;
  const nextSceneId = resolveComposeSceneId(afterScenes, restoredSceneId ?? sceneId);
  const layers = composeLayersFromScene(composeSceneRow(after, nextSceneId));
  return {
    sceneId: nextSceneId,
    layerId: resolveComposeLayerId(layers, layerId),
    restoredSceneId,
  };
}

/**
 * Current URL with the scene query set to the selection. The editor mode stays.
 * @param {string} href
 * @param {string | null | undefined} sceneId
 */
export function historySceneHref(href, sceneId) {
  return composeSceneHref(href, parseEditorMode(href), sceneId);
}

/**
 * @param {any} response
 * @returns {Promise<HistoryStepResult>}
 */
async function parseHistoryResponse(response) {
  /** @type {any} */
  let payload = null;
  try {
    const contentType = response?.headers?.get?.('content-type') ?? '';
    if (contentType.includes('application/json') && typeof response?.json === 'function') {
      payload = await response.json();
    }
  } catch {
    payload = null;
  }
  if (!response || response.ok !== true || payload?.ok !== true) {
    const error = Array.isArray(payload?.errors) ? payload.errors[0] : null;
    const code = typeof error?.code === 'string' ? error.code : '';
    if (code === 'history.stale') {
      return {
        ok: false,
        stale: true,
        code,
        message: HISTORY_STALE_MESSAGE,
      };
    }
    const message = typeof error?.message === 'string' && error.message.trim() !== ''
      ? error.message.trim()
      : 'The history step was refused.';
    return { ok: false, stale: false, code, message };
  }
  return {
    ok: true,
    label: typeof payload.label === 'string' ? payload.label : '',
    undoLabel: cleanStepLabel(payload.undoLabel),
    redoLabel: cleanStepLabel(payload.redoLabel),
    project: payload.project && typeof payload.project === 'object' ? payload.project : null,
  };
}

/**
 * @param {string} projectId
 * @param {HistoryDirection | null} [direction]
 */
function historyUrl(projectId, direction = null) {
  const base = `/api/projects/${encodeURIComponent(projectId)}/history`;
  return direction === null ? base : `${base}/${direction}`;
}

/**
 * @param {(path: string, init?: RequestInit) => Promise<any>} fetchImpl
 * @param {string} projectId
 */
export async function readProjectHistory(fetchImpl, projectId) {
  /** @type {any} */
  let response;
  try {
    response = await fetchImpl(historyUrl(projectId), {
      headers: { Accept: 'application/json' },
    });
  } catch (error) {
    return {
      ok: /** @type {const} */ (false),
      stale: false,
      code: '',
      message: error instanceof Error ? error.message : 'The history step was refused.',
    };
  }
  return parseHistoryResponse(response);
}

/**
 * @param {(path: string, init?: RequestInit) => Promise<any>} fetchImpl
 * @param {string} projectId
 * @param {HistoryDirection} direction
 */
export async function postHistoryStep(fetchImpl, projectId, direction) {
  /** @type {any} */
  let response;
  try {
    response = await fetchImpl(historyUrl(projectId, direction), {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
  } catch (error) {
    return {
      ok: /** @type {const} */ (false),
      stale: false,
      code: '',
      message: error instanceof Error ? error.message : 'The history step was refused.',
    };
  }
  return parseHistoryResponse(response);
}

/**
 * @param {{ getElementById: (id: string) => any }} doc
 * @param {{ addEventListener: (type: string, fn: (event: any) => void) => void }} host
 * @param {{
 *   fetchImpl: (path: string, init?: RequestInit) => Promise<any>,
 *   isActive?: () => boolean,
 *   beforeStep?: () => void | Promise<void>,
 *   afterStep?: () => void,
 *   canRequest?: (direction: HistoryDirection) => boolean,
 *   onApplied?: (result: HistoryStepOk) => void | Promise<void>,
 *   showApplied?: (message: string) => boolean,
 *   clearApplied?: () => void,
 *   onReload?: () => void,
 * }} options
 */
export function bindHistoryControls(doc, host, options) {
  const undoButton = doc.getElementById('history-undo');
  const redoButton = doc.getElementById('history-redo');
  const statusEl = doc.getElementById('history-status');
  const announcement = doc.getElementById('timing-announcement');
  const reloadButton = doc.getElementById('history-reload');
  /** @type {{ undoLabel: string | null, redoLabel: string | null }} */
  let labels = { undoLabel: null, redoLabel: null };
  /** @type {string | null} */
  let projectId = null;
  let projectEpoch = 0;
  let labelEpoch = 0;
  let halted = false;
  let depth = 0;
  let editDuringStep = false;
  let chain = Promise.resolve();

  /**
   * @param {string} message
   * @param {boolean} offerReload
   */
  function showStatus(message, offerReload) {
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.textContent = message;
    }
    if (announcement) announcement.textContent = message;
    if (reloadButton) reloadButton.hidden = !offerReload;
  }

  function hideNotice() {
    options.clearApplied?.();
    if (statusEl) {
      if (announcement && announcement.textContent === statusEl.textContent) announcement.textContent = '';
      statusEl.hidden = true;
      statusEl.textContent = '';
    }
    if (reloadButton) reloadButton.hidden = true;
  }

  function paint() {
    applyHistoryButtons(undoButton, redoButton, labels);
  }

  /**
   * @param {HistoryDirection} direction
   */
  function labelFor(direction) {
    return direction === 'redo' ? labels.redoLabel : labels.undoLabel;
  }

  /**
   * @param {{ undoLabel?: string | null, redoLabel?: string | null }} view
   */
  function setLabels(view) {
    labels = {
      undoLabel: cleanStepLabel(view.undoLabel),
      redoLabel: cleanStepLabel(view.redoLabel),
    };
    paint();
  }

  /**
   * @param {HistoryDirection} direction
   * @returns {Promise<HistoryStepResult>}
   */
  async function perform(direction) {
    if (halted) {
      return {
        ok: false,
        stale: true,
        skipped: true,
        code: 'history.stale',
        message: HISTORY_STALE_MESSAGE,
      };
    }
    const id = projectId;
    if (!id || labelFor(direction) === null) {
      hideNotice();
      return {
        ok: false,
        stale: false,
        skipped: true,
        code: 'history.empty',
        message: direction === 'redo' ? 'There is no edit to redo.' : 'There is no edit to undo.',
      };
    }
    const token = ++labelEpoch;
    const result = await postHistoryStep(options.fetchImpl, id, direction);
    if (token !== labelEpoch || projectId !== id) return result;
    if (!result.ok && result.stale) {
      halted = true;
      showStatus(result.message, true);
      return result;
    }
    if (!result.ok) {
      showStatus(result.message, false);
      const fresh = await readProjectHistory(options.fetchImpl, id);
      if (token !== labelEpoch || projectId !== id) return result;
      if (fresh.ok) setLabels(fresh);
      return result;
    }
    if (!result.project) {
      showStatus('The history step was refused.', false);
      return {
        ok: false,
        stale: false,
        code: '',
        message: 'The history step was refused.',
      };
    }
    const message = historyResultMessage(direction, cleanStepLabel(result.label) ?? labelFor(direction) ?? '');
    halted = false;
    setLabels(result);
    hideNotice();
    if (typeof options.onApplied === 'function') await options.onApplied(result);
    if (message && !options.showApplied?.(message)) showStatus(message, false);
    return result;
  }

  /**
   * @param {HistoryDirection} direction
   */
  function enqueue(direction) {
    const requestedProject = projectId;
    const epoch = projectEpoch;
    const closed = () => projectId !== requestedProject || projectEpoch !== epoch;
    const cancelled = () => ({ ok: /** @type {const} */ (false), stale: false, skipped: true,
      code: 'history.closed', message: 'The open project changed before this history step.' });
    depth += 1;
    const run = chain.then(async () => {
      let started = false;
      try {
        if (closed()) return cancelled();
        started = true;
        if (options.beforeStep) await options.beforeStep();
        if (closed()) return cancelled();
        return await perform(direction);
      } finally {
        if (started) options.afterStep?.();
        depth -= 1;
        if (depth === 0 && editDuringStep) {
          editDuringStep = false;
          await noteEdit();
        }
      }
    });
    chain = run.then(() => undefined, () => undefined);
    return run;
  }

  /**
   * @param {HistoryDirection} direction
   */
  function request(direction) {
    if (depth === 0) halted = false;
    return enqueue(direction);
  }

  /**
   * @param {any} button
   * @param {HistoryDirection} direction
   */
  function bindClick(button, direction) {
    if (!button || typeof button.addEventListener !== 'function') return;
    button.addEventListener('click', () => {
      if (button.disabled) return;
      void request(direction);
    });
  }

  bindClick(undoButton, 'undo');
  bindClick(redoButton, 'redo');
  if (reloadButton && typeof reloadButton.addEventListener === 'function') {
    reloadButton.addEventListener('click', () => {
      if (reloadButton.hidden) return;
      if (typeof options.onReload === 'function') options.onReload();
    });
  }
  if (host && typeof host.addEventListener === 'function') {
    host.addEventListener('keydown', (event) => {
      if (typeof options.isActive === 'function' && !options.isActive()) return;
      const direction = historyShortcutDirection(event);
      if (!direction) return;
      if (typeof event.preventDefault === 'function') event.preventDefault();
      if (labelFor(direction) === null && !options.canRequest?.(direction)) {
        hideNotice();
        return;
      }
      void request(direction);
    });
  }
  paint();

  // A save may finish while a history step is applying its preview. Refresh
  // after the entire step queue settles so the buttons reflect the saved edit.
  async function noteEdit() {
    const id = projectId;
    if (!id) return;
    if (depth > 0) {
      editDuringStep = true;
      return;
    }
    const token = ++labelEpoch;
    const result = await readProjectHistory(options.fetchImpl, id);
    if (token !== labelEpoch || projectId !== id || depth > 0 || !result.ok) return;
    halted = false;
    setLabels(result);
    hideNotice();
  }

  return {
    /**
     * @param {string} id
     */
    async load(id) {
      if (projectId !== id) projectEpoch += 1;
      projectId = id;
      halted = false;
      const token = ++labelEpoch;
      hideNotice();
      const result = await readProjectHistory(options.fetchImpl, id);
      if (token !== labelEpoch || projectId !== id) return result;
      if (!result.ok) {
        setLabels({ undoLabel: null, redoLabel: null });
        showStatus(result.message, false);
        return result;
      }
      setLabels(result);
      return result;
    },
    clear() {
      projectEpoch += 1;
      editDuringStep = false;
      projectId = null;
      halted = false;
      labelEpoch += 1;
      setLabels({ undoLabel: null, redoLabel: null });
      hideNotice();
    },
    noteEdit,
    /**
     * @param {HistoryDirection} direction
     */
    request,
  };
}
