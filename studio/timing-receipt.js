// @ts-check
import { panelFieldKey, panelFieldValue } from './selected-item-panel.js';
import { displayedObjectDurationTicks, narrationWordRows } from './object-timing.js';
import { formatLength, formatMoment } from './time.js';

/** @param {import('./scene-timing.js').SceneTimingView} view @param {import('./selected-item-panel.js').PanelEdit} edit */
export function timingChangeMessage(view, edit) {
  const scene = view.scenes.find((row) => row.id === edit.sceneId);
  if (!scene || edit.field === 'phrase') return '';
  const layer = scene.layers.find((row) => row.id === edit.layerId);
  const value = panelFieldValue(view, edit);
  if (edit.field === 'scene-cue') return scene.name + ' now starts at ' + value + '.';
  if (edit.field === 'scene-hold') return scene.name + ' now pauses for ' + value + ' at the end.';
  if (!layer) return '';
  if (edit.field === 'layer-cue') return layer.name + ' now starts at ' + value + '.';
  if (edit.field === 'layer-duration') {
    const cue = scene.objectCues.find((row) => row.layerId === edit.layerId);
    const kind = cue?.reveal === 'fade' || cue?.reveal === 'wipe' ? 'reveal' : 'drawing';
    const measured = typeof cue?.drawEndTicks === 'number' && typeof cue?.cueTicks === 'number' && cue.drawEndTicks > cue.cueTicks
      ? formatLength(cue.drawEndTicks - cue.cueTicks) : '';
    const duration = value || measured;
    return duration ? layer.name + ' ' + kind + ' time is ' + duration + '.' : layer.name + ' ' + kind + ' time changed.';
  }
  const cue = scene.objectCues.find((row) => row.layerId === edit.layerId);
  const word = narrationWordRows(view).find((row) => row.index === cue?.anchor?.wordIndex);
  return word
    ? layer.name + ' is now linked to ' + word.text + ' at ' + formatMoment(word.startTicks) + '.'
    : layer.name + ' is no longer linked to a word.';
}

/** @param {import('./selected-item-panel.js').PanelEdit} edit */
export function timingFieldId(edit) {
  return 'selected-' + panelFieldKey(edit).replaceAll(':', '-') + '-field';
}

/**
 * A single receipt follows the most recent saved timing edit. The live region
 * remains mounted so assistive technology can announce each new message.
 * @param {Document} doc
 * @param {(isCurrent: () => boolean) => void | Promise<void>} onUndo
 */
export function createTimingReceipt(doc, onUndo) {
  /** @type {HTMLElement | null} */
  let receipt = null;
  let anchorId = '';
  const announcement = doc.getElementById('timing-announcement');
  function clear() {
    receipt?.remove();
    receipt = null;
    anchorId = '';
    if (announcement) announcement.textContent = '';
  }
  /**
   * @param {Element | null} target Field wrapper or status element.
   * @param {string} message
   */
  function show(target, message) {
    clear();
    if (!target || !message) return;
    const container = doc.createElement('div');
    container.className = 'timing-receipt';
    const text = doc.createElement('span');
    text.textContent = message;
    const undo = doc.createElement('button');
    undo.type = 'button';
    undo.className = 'control timing-receipt-undo';
    undo.textContent = 'Undo';
    undo.setAttribute('aria-label', 'Undo: ' + message);
    undo.title = 'Undo this timing change (Ctrl+Z / Cmd+Z)';
    undo.addEventListener('click', async () => {
      if (undo.disabled || receipt !== container) return;
      undo.disabled = true;
      try {
        await onUndo(() => receipt === container);
      } finally {
        if (receipt === container) undo.disabled = false;
      }
    });
    container.append(text, undo);
    if (target.classList.contains('selected-item-field')) {
      target.insertBefore(container, target.children[1] ?? null);
    } else {
      target.after(container);
    }
    receipt = container;
    anchorId = target.id || '';
    if (announcement) announcement.textContent = message + ' Undo available.';
  }
  /** @param {Element | null} target @param {string} message */
  function showNotice(target, message) {
    clear();
    if (!target || !message) return;
    const container = doc.createElement('div');
    container.className = 'history-receipt';
    container.textContent = message;
    if (target.classList.contains('selected-item-field')) target.insertBefore(container, target.children[1] ?? null);
    else target.after(container);
    receipt = container;
    if (announcement) announcement.textContent = message;
  }
  function clearNotice() {
    if (receipt?.classList.contains('history-receipt')) clear();
  }
  function savedTargetId() { return anchorId; }
  return { clear, clearNotice, savedTargetId, show, showNotice };
}

/** Compare the saved timing values changed by Match, including layer-only changes.
 * @param {import('./scene-timing.js').SceneTimingView} before
 * @param {import('./scene-timing.js').SceneTimingView} after
 * @returns {import('./selected-item-panel.js').PanelEdit[]}
 */
export function matchedTimingChanges(before, after) {
  /** @type {import('./selected-item-panel.js').PanelEdit[]} */
  const changes = [];
  for (const scene of after.scenes) {
    const prior = before.scenes.find((row) => row.id === scene.id);
    if (!prior) continue;
    if (prior.cueTicks !== scene.cueTicks) changes.push({ field: 'scene-cue', sceneId: scene.id, raw: '' });
    else if (prior.holdTicks !== scene.holdTicks) changes.push({ field: 'scene-hold', sceneId: scene.id, raw: '' });
    for (const cue of scene.objectCues) {
      const old = prior.objectCues.find((row) => row.layerId === cue.layerId);
      if (!old || !scene.layers.some((layer) => layer.id === cue.layerId)) continue;
      const item = { sceneId: scene.id, layerId: cue.layerId, raw: '' };
      if (old.cueTicks !== cue.cueTicks || old.visibleFromTicks !== cue.visibleFromTicks) {
        changes.push({ ...item, field: 'layer-cue' });
      } else if (displayedObjectDurationTicks(old) !== displayedObjectDurationTicks(cue)
        || old.drawEndTicks !== cue.drawEndTicks || old.reveal !== cue.reveal) {
        changes.push({ ...item, field: 'layer-duration' });
      } else if ((old.anchor?.wordIndex ?? null) !== (cue.anchor?.wordIndex ?? null)) {
        changes.push({ ...item, field: 'layer-anchor' });
      }
    }
  }
  return changes;
}
