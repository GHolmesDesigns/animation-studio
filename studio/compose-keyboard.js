// @ts-check
// Compose keyboard shortcuts from PRD 8.4: nudge, restack, scene paging, clear
// selection, and the shortcut reference dialog. Writes reuse layer-translate and
// stack-order. Nudge bursts coalesce into one save after idle.

import {
  composeLayerIdsAfterMove,
  composeLayersFromScene,
  composeSceneRow,
} from './compose-layers.js';
import { composeScenesFromSummary } from './compose-scenes.js';
import { isHistoryTextTarget } from './history-controls.js';

/** Idle wait before a nudge burst is written as one layer-translate. */
export const COMPOSE_NUDGE_IDLE_MS = 400;

/** Arrow nudge without Shift. */
export const COMPOSE_NUDGE_STEP = 1;

/** Arrow nudge with Shift. */
export const COMPOSE_NUDGE_STEP_LARGE = 10;

/**
 * Shortcuts that work in Compose today (C135 undo/redo + this card).
 * Copy, paste, play, zoom, and the rest of PRD 8.4 stay out until later cards.
 * @type {ReadonlyArray<{ action: string, shortcut: string }>}
 */
export const COMPOSE_SHORTCUTS_TODAY = Object.freeze([
  { action: 'Undo', shortcut: 'Ctrl/Cmd+Z' },
  { action: 'Redo', shortcut: 'Shift+Ctrl/Cmd+Z or Ctrl+Y' },
  { action: 'Previous scene', shortcut: 'PageUp' },
  { action: 'Next scene', shortcut: 'PageDown' },
  { action: 'Bring forward', shortcut: 'Ctrl/Cmd+]' },
  { action: 'Send backward', shortcut: 'Ctrl/Cmd+[' },
  { action: 'Nudge 1 unit', shortcut: 'Arrow keys' },
  { action: 'Nudge 10 units', shortcut: 'Shift+Arrow keys' },
  { action: 'Clear layer selection', shortcut: 'Escape' },
  { action: 'Shortcut reference', shortcut: '?' },
]);

/**
 * @typedef {'nudge' | 'restack' | 'scene' | 'clear-selection' | 'shortcut-help' | null} ComposeShortcutKind
 * @typedef {{
 *   kind: 'nudge',
 *   dx: number,
 *   dy: number,
 * } | {
 *   kind: 'restack',
 *   direction: 'up' | 'down',
 * } | {
 *   kind: 'scene',
 *   direction: 'previous' | 'next',
 * } | {
 *   kind: 'clear-selection',
 * } | {
 *   kind: 'shortcut-help',
 * }} ComposeShortcutCommand
 */

/**
 * @param {any} dialog
 */
export function composeDialogIsOpen(dialog) {
  if (!dialog) return false;
  if (dialog.open === true) return true;
  return typeof dialog.getAttribute === 'function' && dialog.getAttribute('open') !== null;
}

/**
 * True when any dialog on the page is open (delete confirm, shortcuts, new project).
 * @param {{ querySelectorAll?: (sel: string) => Iterable<any>, getElementById?: (id: string) => any }} doc
 */
export function composeAnyDialogOpen(doc) {
  if (typeof doc?.querySelectorAll === 'function') {
    for (const dialog of doc.querySelectorAll('dialog')) {
      if (composeDialogIsOpen(dialog)) return true;
    }
    return false;
  }
  const known = [
    'compose-shortcuts-dialog',
    'compose-scene-delete-dialog',
    'new-project-dialog',
  ];
  for (const id of known) {
    if (composeDialogIsOpen(doc.getElementById?.(id))) return true;
  }
  return false;
}

/**
 * Pixel delta for one nudge key. Null when the key is not an arrow nudge.
 * @param {any} event
 * @returns {{ dx: number, dy: number } | null}
 */
export function composeNudgeDeltaFromEvent(event) {
  if (!event || event.altKey === true) return null;
  if (event.ctrlKey === true || event.metaKey === true) return null;
  const step = event.shiftKey === true ? COMPOSE_NUDGE_STEP_LARGE : COMPOSE_NUDGE_STEP;
  const key = String(event.key ?? '');
  if (key === 'ArrowLeft') return { dx: -step, dy: 0 };
  if (key === 'ArrowRight') return { dx: step, dy: 0 };
  if (key === 'ArrowUp') return { dx: 0, dy: -step };
  if (key === 'ArrowDown') return { dx: 0, dy: step };
  return null;
}

/**
 * Restack direction from Ctrl/Cmd+] (forward / up) or [ (backward / down).
 * @param {any} event
 * @returns {'up' | 'down' | null}
 */
export function composeRestackDirectionFromEvent(event) {
  if (!event || event.altKey === true || event.shiftKey === true) return null;
  const ctrl = event.ctrlKey === true;
  const meta = event.metaKey === true;
  if (!ctrl && !meta) return null;
  const key = String(event.key ?? '');
  const code = String(event.code ?? '');
  if (key === ']' || code === 'BracketRight') return 'up';
  if (key === '[' || code === 'BracketLeft') return 'down';
  return null;
}

/**
 * Scene page direction from PageUp (previous) or PageDown (next).
 * @param {any} event
 * @returns {'previous' | 'next' | null}
 */
export function composeScenePageFromEvent(event) {
  if (!event || event.altKey === true) return null;
  if (event.ctrlKey === true || event.metaKey === true || event.shiftKey === true) return null;
  const key = String(event.key ?? '');
  if (key === 'PageUp') return 'previous';
  if (key === 'PageDown') return 'next';
  return null;
}

/**
 * Parse a Compose shortcut when the event should be handled.
 * Returns null for text fields, open dialogs, or unrelated keys.
 * @param {any} event
 * @param {{ dialogOpen?: boolean }} [options]
 * @returns {ComposeShortcutCommand | null}
 */
export function composeShortcutFromEvent(event, options = {}) {
  if (!event) return null;
  if (isHistoryTextTarget(event.target)) return null;
  if (options.dialogOpen === true) return null;

  const nudge = composeNudgeDeltaFromEvent(event);
  if (nudge) return { kind: 'nudge', dx: nudge.dx, dy: nudge.dy };

  const restack = composeRestackDirectionFromEvent(event);
  if (restack) return { kind: 'restack', direction: restack };

  const scene = composeScenePageFromEvent(event);
  if (scene) return { kind: 'scene', direction: scene };

  const key = String(event.key ?? '');
  if (key === 'Escape' && event.ctrlKey !== true && event.metaKey !== true && event.altKey !== true) {
    return { kind: 'clear-selection' };
  }
  if (key === '?' && event.ctrlKey !== true && event.metaKey !== true && event.altKey !== true) {
    return { kind: 'shortcut-help' };
  }
  return null;
}

/**
 * Neighbor scene id for PageUp / PageDown. Ends do not wrap.
 * @param {Array<{ id: string }>} scenes
 * @param {string | null | undefined} sceneId
 * @param {'previous' | 'next'} direction
 * @returns {string | null}
 */
export function composeSceneIdAfterPage(scenes, sceneId, direction) {
  if (!Array.isArray(scenes) || scenes.length === 0) return null;
  const wanted = typeof sceneId === 'string' ? sceneId.trim() : '';
  const index = scenes.findIndex((scene) => scene.id === wanted);
  if (index < 0) return null;
  const nextIndex = direction === 'previous' ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= scenes.length) return null;
  return scenes[nextIndex]?.id ?? null;
}

/**
 * Current translation and lock state for one layer in the open summary.
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 * @param {string | null | undefined} layerId
 */
export function composeLayerTranslateState(project, sceneId, layerId) {
  const wanted = typeof layerId === 'string' ? layerId.trim() : '';
  if (wanted === '') {
    return { ok: /** @type {const} */ (false), reason: 'no-layer' };
  }
  const scene = composeSceneRow(project, sceneId);
  const rows = Array.isArray(scene?.layers) ? scene.layers : [];
  const layer = rows.find((row) => row && row.id === wanted) ?? null;
  if (!layer) {
    return { ok: /** @type {const} */ (false), reason: 'missing' };
  }
  const name = typeof layer.name === 'string' && layer.name.trim() !== ''
    ? layer.name.trim()
    : wanted;
  return {
    ok: /** @type {const} */ (true),
    layerId: wanted,
    name,
    locked: layer.locked === true,
    offsetX: Number.isInteger(layer.offsetX) ? layer.offsetX : 0,
    offsetY: Number.isInteger(layer.offsetY) ? layer.offsetY : 0,
  };
}

/**
 * Absolute offsets after applying a nudge delta to a base translation.
 * @param {{ offsetX: number, offsetY: number }} base
 * @param {{ dx: number, dy: number }} delta
 */
export function composeNudgeOffsetAfterDelta(base, delta) {
  if (!Number.isFinite(delta.dx) || !Number.isFinite(delta.dy)) {
    return { write: /** @type {const} */ (false), reason: 'invalid-delta' };
  }
  const offsetX = Math.round(base.offsetX + delta.dx);
  const offsetY = Math.round(base.offsetY + delta.dy);
  if (!Number.isInteger(offsetX) || !Number.isInteger(offsetY)) {
    return { write: /** @type {const} */ (false), reason: 'non-integer' };
  }
  if (offsetX === base.offsetX && offsetY === base.offsetY) {
    return { write: /** @type {const} */ (false), reason: 'unchanged', offsetX, offsetY };
  }
  return { write: /** @type {const} */ (true), offsetX, offsetY };
}

/**
 * @param {any} el
 */
function elementTag(el) {
  if (!el || typeof el !== 'object') return '';
  if (typeof el.tag === 'string') return el.tag.toLowerCase();
  if (typeof el.tagName === 'string') return el.tagName.toLowerCase();
  return '';
}

/**
 * @param {any} root
 */
function focusableControls(root) {
  /** @type {any[]} */
  const found = [];
  /** @type {any[]} */
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.shift();
    const children = node?.children;
    if (children && typeof children.length === 'number') {
      for (let index = 0; index < children.length; index += 1) stack.push(children[index]);
    }
    if (!node || node === root) continue;
    if (node.disabled === true || node.hidden === true) continue;
    const tag = elementTag(node);
    if (tag === 'button' || tag === 'a' || tag === 'input' || tag === 'select' || tag === 'textarea') {
      found.push(node);
    }
  }
  return found;
}

/**
 * @param {{
 *   createElement: (tag: string) => any,
 *   getElementById?: (id: string) => any,
 *   body?: { append?: (...nodes: any[]) => void },
 *   activeElement?: any,
 * }} doc
 * @param {any} list
 */
function fillShortcutList(doc, list) {
  if (!list) return;
  if (typeof list.replaceChildren === 'function') list.replaceChildren();
  else if (Array.isArray(list.children)) list.children.length = 0;
  for (const row of COMPOSE_SHORTCUTS_TODAY) {
    const item = doc.createElement('li');
    item.className = 'compose-shortcuts-item';
    const action = doc.createElement('span');
    action.className = 'compose-shortcuts-action';
    action.textContent = row.action;
    const keys = doc.createElement('kbd');
    keys.className = 'compose-shortcuts-keys';
    keys.textContent = row.shortcut;
    item.append(action, keys);
    if (typeof list.append === 'function') list.append(item);
    else if (Array.isArray(list.children)) list.children.push(item);
  }
}

/**
 * @param {{
 *   createElement: (tag: string) => any,
 *   getElementById?: (id: string) => any,
 *   body?: { append?: (...nodes: any[]) => void },
 *   activeElement?: any,
 * }} doc
 */
function ensureShortcutDialog(doc) {
  let dialog = doc.getElementById?.('compose-shortcuts-dialog') ?? null;
  if (!dialog) {
    dialog = doc.createElement('dialog');
    dialog.id = 'compose-shortcuts-dialog';
    dialog.className = 'compose-shortcuts-dialog';
    dialog.setAttribute('aria-labelledby', 'compose-shortcuts-title');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('role', 'dialog');

    const title = doc.createElement('h2');
    title.id = 'compose-shortcuts-title';
    title.className = 'type-heading';
    title.textContent = 'Keyboard shortcuts';

    const list = doc.createElement('ul');
    list.id = 'compose-shortcuts-list';
    list.className = 'compose-shortcuts-list';
    list.setAttribute('aria-label', 'Compose keyboard shortcuts');

    const actions = doc.createElement('div');
    actions.className = 'compose-shortcuts-actions';
    const close = doc.createElement('button');
    close.type = 'button';
    close.id = 'compose-shortcuts-close';
    close.className = 'control';
    close.textContent = 'Close';
    close.setAttribute('aria-label', 'Close keyboard shortcuts');
    actions.append(close);

    dialog.append(title, list, actions);
    if (typeof doc.body?.append === 'function') doc.body.append(dialog);
  }

  const list = doc.getElementById?.('compose-shortcuts-list') ?? null;
  if (list && list.getAttribute?.('data-compose-shortcuts-filled') !== 'true') {
    fillShortcutList(doc, list);
    list.setAttribute?.('data-compose-shortcuts-filled', 'true');
    if (typeof list.setAttribute === 'function') {
      list.setAttribute('aria-label', 'Compose keyboard shortcuts');
    }
  }

  if (dialog.getAttribute('data-compose-shortcuts-bound') === 'true') return dialog;

  const closeBtn = doc.getElementById?.('compose-shortcuts-close');
  const closeDialog = () => {
    if (!composeDialogIsOpen(dialog)) return;
    if (typeof dialog.close === 'function') dialog.close();
    else if (typeof dialog.removeAttribute === 'function') {
      dialog.removeAttribute('open');
      dialog.open = false;
    }
  };

  closeBtn?.addEventListener('click', () => {
    closeDialog();
  });
  dialog.addEventListener('keydown', (event) => {
    if (!composeDialogIsOpen(dialog)) return;
    const key = event?.key;
    if (key === 'Escape') {
      event.preventDefault?.();
      event.stopPropagation?.();
      closeDialog();
      return;
    }
    if (key !== 'Tab') return;
    const controls = focusableControls(dialog);
    event.preventDefault?.();
    event.stopPropagation?.();
    if (controls.length === 0) return;
    const current = doc.activeElement ?? null;
    let index = controls.indexOf(current);
    if (event.shiftKey === true) {
      index = index <= 0 ? controls.length - 1 : index - 1;
    } else if (index < 0 || index >= controls.length - 1) {
      index = 0;
    } else {
      index += 1;
    }
    controls[index]?.focus?.();
  });
  dialog.addEventListener('cancel', (event) => {
    event?.preventDefault?.();
    closeDialog();
  });
  dialog.setAttribute('data-compose-shortcuts-bound', 'true');
  return dialog;
}

/**
 * Open the accessible shortcut reference. Focus moves to Close.
 * @param {{
 *   createElement: (tag: string) => any,
 *   getElementById?: (id: string) => any,
 *   body?: { append?: (...nodes: any[]) => void },
 *   activeElement?: any,
 * }} doc
 */
export function openComposeShortcutDialog(doc) {
  const dialog = ensureShortcutDialog(doc);
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else {
    dialog.open = true;
    if (typeof dialog.setAttribute === 'function') dialog.setAttribute('open', '');
  }
  const closeBtn = doc.getElementById?.('compose-shortcuts-close');
  closeBtn?.focus?.();
  return dialog;
}

/**
 * Bind Compose shortcuts on the host. Only active while isActive() is true.
 * @param {{
 *   createElement: (tag: string) => any,
 *   getElementById?: (id: string) => any,
 *   querySelectorAll?: (sel: string) => Iterable<any>,
 *   body?: { append?: (...nodes: any[]) => void },
 *   activeElement?: any,
 * }} doc
 * @param {{ addEventListener: (type: string, fn: (event: any) => void) => void }} host
 * @param {{
 *   isActive?: () => boolean,
 *   getProject?: () => Record<string, any> | null | undefined,
 *   getSceneId?: () => string | null | undefined,
 *   getLayerId?: () => string | null | undefined,
 *   saveInFlight?: () => boolean,
 *   onNudgeTranslate?: (layerId: string, offsetX: number, offsetY: number) => void | Promise<void>,
 *   onRestack?: (layerIds: string[]) => void | Promise<void>,
 *   onSelectScene?: (sceneId: string) => void,
 *   onClearSelection?: () => void,
 *   onLockedMessage?: (message: string) => void,
 *   now?: () => number,
 *   setTimeout?: (fn: () => void, ms: number) => any,
 *   clearTimeout?: (id: any) => void,
 *   nudgeIdleMs?: number,
 * }} options
 */
export function bindComposeKeyboardShortcuts(doc, host, options = {}) {
  const schedule = options.setTimeout ?? setTimeout;
  const cancel = options.clearTimeout ?? clearTimeout;
  const idleMs = Number.isFinite(options.nudgeIdleMs) ? /** @type {number} */ (options.nudgeIdleMs) : COMPOSE_NUDGE_IDLE_MS;

  /**
   * @type {{
   *   sceneId: string,
   *   layerId: string,
   *   offsetX: number,
   *   offsetY: number,
   *   timer: any,
   * } | null}
   */
  let pendingNudge = null;
  let flushChain = Promise.resolve();

  function clearPendingTimer() {
    if (!pendingNudge) return;
    cancel(pendingNudge.timer);
  }

  /**
   * @returns {Promise<void>}
   */
  function flushPendingNudge() {
    if (!pendingNudge) return Promise.resolve();
    const snapshot = pendingNudge;
    pendingNudge = null;
    cancel(snapshot.timer);
    const write = options.onNudgeTranslate;
    if (typeof write !== 'function') return Promise.resolve();
    flushChain = flushChain.then(async () => {
      await write(snapshot.layerId, snapshot.offsetX, snapshot.offsetY);
    }, () => undefined).then(() => undefined, () => undefined);
    return flushChain;
  }

  /**
   * @param {{ dx: number, dy: number }} delta
   */
  function queueNudge(delta) {
    const project = options.getProject?.() ?? null;
    const sceneId = options.getSceneId?.() ?? null;
    const layerId = options.getLayerId?.() ?? null;
    const sceneToken = typeof sceneId === 'string' ? sceneId.trim() : '';
    if (sceneToken === '') return;

    if (pendingNudge && (pendingNudge.layerId !== layerId || pendingNudge.sceneId !== sceneToken)) {
      void flushPendingNudge();
    }

    if (pendingNudge && pendingNudge.layerId === layerId && pendingNudge.sceneId === sceneToken) {
      const next = composeNudgeOffsetAfterDelta(
        { offsetX: pendingNudge.offsetX, offsetY: pendingNudge.offsetY },
        delta,
      );
      if (!next.write) return;
      clearPendingTimer();
      pendingNudge = {
        sceneId: sceneToken,
        layerId: /** @type {string} */ (layerId),
        offsetX: next.offsetX,
        offsetY: next.offsetY,
        timer: schedule(() => {
          void flushPendingNudge();
        }, idleMs),
      };
      return;
    }

    const state = composeLayerTranslateState(project, sceneToken, layerId);
    if (!state.ok) return;
    if (state.locked) {
      options.onLockedMessage?.(
        `Layer "${state.name}" is locked and cannot be translated.`,
      );
      return;
    }
    const next = composeNudgeOffsetAfterDelta(
      { offsetX: state.offsetX, offsetY: state.offsetY },
      delta,
    );
    if (!next.write) return;
    pendingNudge = {
      sceneId: sceneToken,
      layerId: state.layerId,
      offsetX: next.offsetX,
      offsetY: next.offsetY,
      timer: schedule(() => {
        void flushPendingNudge();
      }, idleMs),
    };
  }

  /**
   * @param {'up' | 'down'} direction
   */
  function restack(direction) {
    const project = options.getProject?.() ?? null;
    const sceneId = options.getSceneId?.() ?? null;
    const layerId = options.getLayerId?.() ?? null;
    const wanted = typeof layerId === 'string' ? layerId.trim() : '';
    if (wanted === '') return;
    const layers = composeLayersFromScene(composeSceneRow(project, sceneId));
    const layer = layers.find((row) => row.id === wanted) ?? null;
    if (!layer) return;
    if (layer.locked === true) {
      options.onLockedMessage?.(
        `Layer "${layer.name}" is locked and cannot be reordered.`,
      );
      return;
    }
    const next = composeLayerIdsAfterMove(layers, wanted, direction);
    if (!next) return;
    void options.onRestack?.(next);
  }

  /**
   * @param {'previous' | 'next'} direction
   */
  function pageScene(direction) {
    const project = options.getProject?.() ?? null;
    const sceneId = options.getSceneId?.() ?? null;
    const scenes = composeScenesFromSummary(project);
    const nextId = composeSceneIdAfterPage(scenes, sceneId, direction);
    if (!nextId) return;
    options.onSelectScene?.(nextId);
  }

  if (host && typeof host.addEventListener === 'function') {
    host.addEventListener('keydown', (event) => {
      if (typeof options.isActive === 'function' && !options.isActive()) return;
      if (options.saveInFlight?.() === true && composeNudgeDeltaFromEvent(event)) {
        // Still coalesce while a prior write finishes; do not drop the key.
      }
      const command = composeShortcutFromEvent(event, {
        dialogOpen: composeAnyDialogOpen(doc),
      });
      if (!command) return;
      if (typeof event.preventDefault === 'function') event.preventDefault();

      if (command.kind === 'nudge') {
        queueNudge({ dx: command.dx, dy: command.dy });
        return;
      }
      if (command.kind === 'restack') {
        void flushPendingNudge();
        restack(command.direction);
        return;
      }
      if (command.kind === 'scene') {
        void flushPendingNudge();
        pageScene(command.direction);
        return;
      }
      if (command.kind === 'clear-selection') {
        void flushPendingNudge();
        options.onClearSelection?.();
        return;
      }
      if (command.kind === 'shortcut-help') {
        openComposeShortcutDialog(doc);
      }
    });
  }

  return {
    flushPendingNudge,
    /**
     * Test helper: current coalesced nudge, or null.
     */
    pendingNudge() {
      if (!pendingNudge) return null;
      return {
        sceneId: pendingNudge.sceneId,
        layerId: pendingNudge.layerId,
        offsetX: pendingNudge.offsetX,
        offsetY: pendingNudge.offsetY,
      };
    },
  };
}
