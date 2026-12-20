// @ts-check
import { displayedObjectDurationTicks, narrationWordRows } from './object-timing.js';
import { layerWordState } from './layer-word.js';
import { formatLength, formatMoment, parseTime } from './time.js';

export const MAX_SCENE_PHRASE_LENGTH = 200;

const TIMING_FIELDS = new Set(['scene-cue', 'scene-hold', 'layer-cue', 'layer-duration']);
const UNCERTAIN_TIMING = 'The save could not be confirmed. Reload the project to check the saved timing before trying again.';
const UNCERTAIN_OPENING = 'The opening save could not be confirmed. Reload the project to check what was saved before matching.';

/** @typedef {'scene-cue' | 'scene-hold' | 'phrase' | 'layer-cue' | 'layer-duration' | 'layer-anchor'} PanelField */
/** @typedef {{ field: PanelField, sceneId: string, layerId?: string, raw: string }} PanelEdit */
/** @typedef {{ sceneId: string | null, layerId: string | null }} PanelSelection */
/** @typedef {{ ok: boolean, value?: string, message?: string, suggestedValue?: string, uncertain?: boolean }} PanelResult */
/** @typedef {{ onSelectScene: (id: string) => void, onSelectLayer: (id: string) => void, onSave: (edit: PanelEdit) => Promise<PanelResult>, onPhraseChange?: () => void }} PanelHandlers */

/** @param {PanelEdit} edit */
export function panelFieldKey(edit) {
  return [edit.field, edit.sceneId, edit.layerId ?? ''].join(':');
}

/** @param {import('./scene-timing.js').SceneTimingRow} scene @param {string | undefined} layerId */
export function isPathlessDrawLayer(scene, layerId) {
  const layer = scene.layers.find((row) => row.id === layerId);
  const cue = scene.objectCues.find((row) => row.layerId === layerId);
  return layer?.hasPaths === false && (cue?.reveal ?? 'draw') === 'draw';
}

/** @param {import('./scene-timing.js').SceneTimingRow} scene @param {string | undefined} layerId */
export function panelLayerStart(scene, layerId) {
  const cue = scene.objectCues.find((row) => row.layerId === layerId);
  return isPathlessDrawLayer(scene, layerId) ? (cue?.visibleFromTicks ?? 0) : (cue?.cueTicks ?? 0);
}

/** @param {import('./scene-timing.js').SceneTimingView} view @param {PanelEdit} edit */
export function panelFieldValue(view, edit) {
  const scene = view.scenes.find((row) => row.id === edit.sceneId);
  if (!scene) return '';
  if (edit.field === 'scene-cue') return formatMoment(scene.cueTicks);
  if (edit.field === 'scene-hold') return formatLength(scene.holdTicks);
  if (edit.field === 'phrase') return scene.phrase ?? '';
  const cue = scene.objectCues.find((row) => row.layerId === edit.layerId);
  if (edit.field === 'layer-cue') return formatMoment(scene.cueTicks + panelLayerStart(scene, edit.layerId));
  if (edit.field === 'layer-duration') {
    const duration = displayedObjectDurationTicks(cue);
    return typeof duration === 'number' ? formatLength(duration) : '';
  }
  const { word, moved } = layerWordState(view, scene, cue);
  if (moved && word) return 'was:' + word.index;
  return Number.isInteger(cue?.anchor?.wordIndex) ? String(cue.anchor.wordIndex) : '';
}

/** @param {import('./scene-timing.js').SceneTimingView} view
 * @param {import('./scene-timing.js').SceneTimingRow} scene @param {string} layerId */
function layerWordOptions(view, scene, layerId) {
  const cue = scene.objectCues.find((row) => row.layerId === layerId);
  const { word, moved } = layerWordState(view, scene, cue);
  return [{ value: '', label: 'None' },
    ...(word && moved ? [{ value: 'was:' + word.index, label: 'None, was “' + word.text + '”' }] : []),
    ...(word ? [{ value: String(word.index), label: word.text + ' · ' + formatMoment(word.startTicks) }] : [])];
}

/**
 * The editor and playhead use project time. The project stores a layer cue
 * relative to its scene, on a whole frame.
 * @param {string} raw @param {number} sceneTicks @param {number} originalCueTicks
 * @returns {{ ok: true, raw: string } | { ok: false, message: string }}
 */
export function layerCueToSceneTime(raw, sceneTicks, originalCueTicks) {
  const parsed = parseTime(raw, { originalTicks: sceneTicks + originalCueTicks });
  if (!parsed.ok) return parsed;
  if (parsed.ticks === null || parsed.ticks < sceneTicks) {
    return { ok: false, message: 'The layer cannot start before its scene.' };
  }
  return { ok: true, raw: formatMoment(parsed.ticks - sceneTicks) };
}

/** @param {import('./scene-timing.js').SceneTimingRow} scene */
export function panelLayers(scene) {
  const rank = new Map(scene.drawingOrder.map((id, index) => [id, index]));
  return [...scene.layers].sort((a, b) =>
    (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER)
    || a.stackIndex - b.stackIndex);
}

/**
 * Keep drafts across selection changes and asynchronous saves. Rendering the
 * panel never writes a project. A failed edit stays beside its explanation.
 * @param {Document} doc @param {HTMLElement} root @param {PanelHandlers} handlers
 */
export function createSelectedItemPanel(doc, root, handlers) {
  /** @type {Map<string, { edit: PanelEdit, saved: string, value: string, error: string, pending: string | null, suggestion?: string, uncertain?: boolean }>} */
  const drafts = new Map();
  /** @type {PanelSelection} */
  let selected = { sceneId: null, layerId: null };
  /** @type {import('./scene-timing.js').SceneTimingView | null} */
  let currentView = null;

  /** Show draft state on the controls that can hide timing fields. */
  function syncTimingIndicators() {
    /** @param {string | null} layerId */
    function label(layerId) {
      let saving = false, unsaved = false;
      for (const draft of drafts.values()) {
        if (!TIMING_FIELDS.has(draft.edit.field)) continue;
        if (layerId !== null && (draft.edit.sceneId !== selected.sceneId || draft.edit.layerId !== layerId)) continue;
        if (draft.error) return 'Timing needs attention';
        if (draft.pending !== null && draft.value === draft.pending) saving = true;
        else if (draft.value !== draft.saved || draft.pending !== null) unsaved = true;
      }
      return unsaved ? 'Unsaved timing' : saving ? 'Saving timing' : '';
    }
    /** @param {HTMLElement | null} marker @param {string} text */
    function show(marker, text) {
      if (!marker) return;
      marker.textContent = text ? ' · ' + text : '';
      marker.hidden = !text;
    }
    show(doc.getElementById('animate-controls-draft'), label(null));
    show(doc.getElementById('selected-layer-timing-draft'), selected.layerId ? label(selected.layerId) : '');
  }

  /** @param {string} key */
  function liveField(key) {
    return [...root.querySelectorAll('input, select')].find((node) => node.getAttribute('data-panel-key') === key);
  }
  /** @param {{ saved: string, value: string, error: string, pending: string | null }} draft */
  function pendingMessage(draft) {
    if (draft.error) return '';
    if (draft.pending !== null) return draft.value === draft.pending ? 'Saving timing…'
      : 'Saving the earlier value. Current timing is unsaved. Press Enter or leave this field to save.';
    return draft.value === draft.saved ? ''
      : 'Unsaved timing. Press Enter or leave this field to save. Press Escape to restore the saved value.';
  }

  /** @param {string} key @param {{ saved: string, value: string, pending: string | null, error: string, suggestion?: string }} draft */
  function showError(key, draft) {
    syncTimingIndicators();
    const input = liveField(key);
    if (!input) return;
    const error = doc.getElementById(input.id + '-error');
    if (error) error.textContent = draft.error;
    if (draft.error) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    const status = doc.getElementById(input.id + '-pending');
    if (status) {
      const message = pendingMessage(draft);
      if (status.textContent !== message) status.textContent = message;
    }
    const button = doc.getElementById(input.id + '-suggestion');
    if (button) {
      button.hidden = !draft.suggestion;
      button.textContent = draft.suggestion ? 'Use ' + draft.suggestion : '';
    }
  }

  /** @param {PanelEdit} edit @param {{ saved: string, value: string, error: string, pending: string | null, suggestion?: string, uncertain?: boolean }} draft */
  async function submit(edit, draft) {
    const key = panelFieldKey(edit);
    const raw = draft.value;
    if (draft.uncertain) return { ok: false, uncertain: true, message: UNCERTAIN_OPENING };
    if (edit.field === 'phrase' && draft.pending !== null) {
      return { ok: false, message: 'An opening save is already in progress.' };
    }
    if ((raw === draft.saved && draft.pending === null) || raw === draft.pending) return { ok: true, value: draft.saved };
    if (draft.error) return { ok: false, message: draft.error };
    draft.pending = raw;
    draft.error = '';
    draft.suggestion = undefined;
    showError(key, draft);
    if (edit.field === 'phrase') handlers.onPhraseChange?.();
    let result;
    try {
      result = await handlers.onSave({ ...edit, raw });
    } catch (error) {
      result = edit.field === 'phrase' ? { ok: false, uncertain: true, message: UNCERTAIN_OPENING }
        : { ok: false, message: TIMING_FIELDS.has(edit.field) ? UNCERTAIN_TIMING
          : error instanceof Error ? error.message : 'The change could not be saved.' };
    }
    if (result.ok) {
      const value = result.value ?? raw;
      draft.saved = value;
      if (draft.value === raw) {
        draft.value = value;
        const input = liveField(key);
        if (input && 'value' in input) /** @type {HTMLInputElement} */ (input).value = value;
      }
      if (draft.pending === raw) draft.pending = null;
      draft.error = '';
    } else if (draft.pending === raw) {
      draft.pending = null;
      draft.uncertain = edit.field === 'phrase' && result.uncertain === true;
      draft.error = draft.uncertain ? UNCERTAIN_OPENING : result.message ?? 'The change could not be saved.';
      draft.suggestion = result.suggestedValue;
    }
    showError(key, draft);
    if (edit.field === 'phrase') handlers.onPhraseChange?.();
    return result;
  }

  /**
   * @param {HTMLElement} parent @param {string} labelText @param {PanelEdit} edit
   * @param {{ options?: Array<{ value: string, label: string }>, hint?: string, placeholder?: string, readOnly?: boolean }} [spec]
   */
  function field(parent, labelText, edit, spec = {}) {
    const key = panelFieldKey(edit);
    const id = 'selected-' + key.replaceAll(':', '-');
    let draft = drafts.get(key);
    if (!draft) {
      const value = currentView ? panelFieldValue(currentView, edit) : '';
      draft = { edit, saved: value, value, error: '', pending: null };
      drafts.set(key, draft);
    }
    const state = draft;
    const wrap = doc.createElement('div');
    wrap.className = 'selected-item-field';
    wrap.id = id + '-field';
    const label = doc.createElement('label');
    label.className = 'type-label';
    label.htmlFor = id;
    label.textContent = labelText;
    const input = spec.options ? doc.createElement('select') : doc.createElement('input');
    input.id = id;
    input.setAttribute('data-panel-key', key);
    input.setAttribute('autocomplete', 'off');
    if (!spec.options) {
      const textInput = /** @type {HTMLInputElement} */ (input);
      textInput.type = 'text';
      if (edit.field !== 'phrase') textInput.title = 'Ctrl+Z / Cmd+Z edits this field. Use the project Undo button to undo a saved step.';
      if (spec.placeholder) textInput.placeholder = spec.placeholder;
      if (edit.field === 'phrase') textInput.maxLength = MAX_SCENE_PHRASE_LENGTH;
      textInput.readOnly = spec.readOnly === true;
    } else {
      for (const item of spec.options ?? []) {
        const option = doc.createElement('option');
        option.value = item.value;
        option.textContent = item.label;
        input.append(option);
      }
    }
    input.value = state.value;
    const error = doc.createElement('p');
    error.id = id + '-error';
    error.className = 'selected-item-error type-body';
    error.setAttribute('role', 'alert');
    error.textContent = state.error;
    if (state.error) input.setAttribute('aria-invalid', 'true');
    const description = [error.id];
    const controls = doc.createElement('div');
    controls.className = 'selected-item-inputs';
    wrap.append(label, controls);
    if (TIMING_FIELDS.has(edit.field)) {
      const status = doc.createElement('p');
      status.id = id + '-pending';
      status.className = 'selected-item-pending type-caption';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      status.textContent = pendingMessage(state);
      wrap.append(status);
      description.unshift(status.id);
    }
    const suggestion = doc.createElement('button');
    suggestion.type = 'button';
    suggestion.id = id + '-suggestion';
    suggestion.className = 'control selected-item-suggestion';
    suggestion.hidden = !state.suggestion;
    suggestion.textContent = state.suggestion ? 'Use ' + state.suggestion : '';
    suggestion.addEventListener('click', () => {
      if (!state.suggestion) return;
      state.value = state.suggestion;
      state.error = '';
      state.suggestion = undefined;
      input.value = state.value;
      void submit(edit, state);
    });
    controls.append(input, suggestion);
    if (spec.hint) {
      const hint = doc.createElement('p');
      hint.id = id + '-hint';
      hint.className = 'type-caption';
      hint.textContent = spec.hint;
      wrap.append(hint);
      description.unshift(hint.id);
    }
    input.setAttribute('aria-describedby', description.join(' '));
    wrap.append(error);
    parent.append(wrap);
    const save = () => { void submit(edit, state); };
    input.addEventListener('input', () => {
      state.value = input.value;
      if (state.error && !state.uncertain) { state.error = ''; state.suggestion = undefined; }
      if (edit.field === 'phrase') handlers.onPhraseChange?.();
      showError(key, state);
    });
    input.addEventListener('change', () => {
      state.value = input.value;
      if (spec.options) save();
    });
    input.addEventListener('blur', (event) => {
      // Layout changes can hide a focused field or move focus to a disclosure.
      // Preserve its draft until the user saves or leaves for another field.
      const next = /** @type {Element | null} */ (event.relatedTarget);
      if (!input.getClientRects().length || next?.matches?.('#animate-controls-toggle, .selected-layer-timing > summary, .typed-opening-words > summary')) return;
      save();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !spec.options) {
        event.preventDefault();
        save();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        if (state.uncertain) {
          showError(key, state);
          return;
        }
        state.value = state.pending ?? state.saved;
        state.error = '';
        state.suggestion = undefined;
        input.value = state.value;
        showError(key, state);
        if (edit.field === 'phrase') handlers.onPhraseChange?.();
      }
    });
  }

  /** @param {import('./scene-timing.js').SceneTimingView} view @param {PanelSelection} selection */
  function render(view, selection) {
    currentView = view;
    selected = selection;
    root.replaceChildren();
    const scene = view.scenes.find((row) => row.id === selection.sceneId);
    if (!scene) {
      const empty = doc.createElement('p');
      empty.textContent = 'This project has no scenes.';
      root.append(empty);
      return;
    }
    const title = doc.createElement('button');
    title.type = 'button';
    title.id = 'selected-scene-' + scene.id;
    title.className = 'selected-scene-title control';
    title.textContent = scene.name;
    title.setAttribute('aria-pressed', String(!selection.layerId));
    title.addEventListener('click', () => handlers.onSelectScene(scene.id));
    root.append(title);
    const facts = doc.createElement('dl');
    facts.className = 'selected-scene-facts';
    for (const [label, value] of [
      ['Start', formatMoment(scene.cueTicks)],
      ['End', formatMoment(scene.cueTicks + (scene.durationTicks ?? 0))],
      ['Length', formatLength(scene.durationTicks ?? 0)],
    ]) {
      const term = doc.createElement('dt');
      const detail = doc.createElement('dd');
      term.textContent = label;
      detail.textContent = value;
      facts.append(term, detail);
    }
    root.append(facts);
    const heading = doc.createElement('h3');
    heading.className = 'type-heading';
    heading.textContent = 'Layers in drawing order';
    const list = doc.createElement('ul');
    list.className = 'selected-layer-list';
    root.append(heading, list);
    for (const layer of panelLayers(scene)) {
      const item = doc.createElement('li');
      const button = doc.createElement('button');
      button.type = 'button';
      button.id = 'selected-layer-' + layer.id;
      button.className = 'control selected-layer-button';
      const start = scene.cueTicks + panelLayerStart(scene, layer.id);
      button.textContent = layer.name + ' · ' + formatMoment(start);
      button.setAttribute('aria-pressed', String(selection.layerId === layer.id));
      button.addEventListener('click', () => handlers.onSelectLayer(layer.id));
      item.append(button);
      list.append(item);
    }
    const layer = scene.layers.find((row) => row.id === selection.layerId);
    const fields = doc.createElement('div');
    fields.className = 'selected-item-fields';
    root.append(fields);
    if (layer) {
      const cue = scene.objectCues.find((row) => row.layerId === layer.id);
      const details = doc.createElement('details');
      details.className = 'selected-layer-timing';
      details.open = true;
      const summary = doc.createElement('summary');
      summary.textContent = 'Advanced timing for ' + layer.name;
      const marker = doc.createElement('span');
      marker.id = 'selected-layer-timing-draft';
      marker.hidden = true;
      summary.append(marker);
      const timing = doc.createElement('div');
      timing.className = 'selected-item-fields';
      details.append(summary, timing);
      fields.append(details);
      const edit = (/** @type {PanelField} */ field) => ({ field, sceneId: scene.id, layerId: layer.id, raw: '' });
      field(timing, 'Starts at', edit('layer-cue'), {
        hint: typeof cue?.latestStartTicks === 'number' ? 'Latest start: ' + formatMoment(cue.latestStartTicks) + '.' : undefined,
      });
      const nonPen = cue?.reveal === 'fade' || cue?.reveal === 'wipe';
      if (cue?.reveal !== 'pop') field(timing, nonPen ? 'Reveal time' : 'Drawing time', edit('layer-duration'), {
        readOnly: isPathlessDrawLayer(scene, layer.id),
        hint: isPathlessDrawLayer(scene, layer.id) ? 'This layer has no drawing strokes.'
          : typeof cue?.minimumDrawDurationTicks === 'number'
            ? (nonPen ? 'Shortest reveal time: ' : 'Shortest drawing time: ') + formatLength(cue.minimumDrawDurationTicks) + '.' : undefined,
      });
      const words = narrationWordRows(view);
      field(timing, 'Starts on word', edit('layer-anchor'), {
        options: layerWordOptions(view, scene, layer.id),
        hint: words.length ? 'Choose a word in the narration transcript below.' : 'This project has no narration words.',
      });
    } else {
      const edit = (/** @type {PanelField} */ field) => ({ field, sceneId: scene.id, raw: '' });
      field(fields, 'Starts at', edit('scene-cue'));
      field(fields, 'Pause at the end', edit('scene-hold'));
      const typed = doc.createElement('details');
      typed.className = 'typed-opening-words';
      const summary = doc.createElement('summary');
      summary.textContent = 'Type opening words';
      typed.append(summary);
      fields.append(typed);
      field(typed, 'Opening words', edit('phrase'), {
        hint: view.scenes.at(-1)?.id === scene.id ? 'Leave blank for a closing scene without words.' : 'Used when matching to narration.',
      });
    }
    syncTimingIndicators();
  }
  /** Save a word choice through the same fields and write queue as typing.
   * @param {PanelEdit} edit @returns {Promise<PanelResult>} */
  async function pick(edit) {
    if (!currentView) return { ok: false, message: 'No project is open.' };
    const key = panelFieldKey(edit);
    let draft = drafts.get(key);
    if (!draft) {
      const value = panelFieldValue(currentView, edit);
      draft = { edit, saved: value, value, error: '', pending: null };
      drafts.set(key, draft);
    }
    if (draft.uncertain) return { ok: false, uncertain: true, message: UNCERTAIN_OPENING };
    if (edit.field === 'phrase' && draft.pending !== null) return { ok: false, message: 'An opening save is already in progress.' };
    draft.value = edit.raw;
    draft.error = '';
    draft.suggestion = undefined;
    const input = liveField(key);
    if (input && 'value' in input) /** @type {HTMLInputElement} */ (input).value = edit.raw;
    if (edit.field === 'phrase') handlers.onPhraseChange?.();
    return await submit(edit, draft);
  }
  /** @param {import('./scene-timing.js').SceneTimingView} view */
  function phrases(view) {
    return view.scenes.map((scene, index) => {
      const key = panelFieldKey({ field: 'phrase', sceneId: scene.id, raw: '' });
      const value = drafts.get(key)?.value ?? scene.phrase ?? '';
      return { sceneId: scene.id, phrase: index === view.scenes.length - 1 && value.trim() === '' ? null : value };
    });
  }
  function openingDraft() {
    // An unconfirmed save takes priority over ordinary drafts until the
    // project is reloaded or another authoritative project is applied.
    for (const draft of drafts.values()) {
      if (draft.edit.field === 'phrase' && draft.uncertain) {
        return { sceneId: draft.edit.sceneId, saving: false, uncertain: true };
      }
    }
    for (const draft of drafts.values()) {
      if (draft.edit.field === 'phrase' && (draft.pending !== null || draft.value !== draft.saved || draft.error)) {
        return { sceneId: draft.edit.sceneId, saving: draft.pending !== null };
      }
    }
    return null;
  }
  /** @param {{ authoritative?: boolean }} [options] */
  function reset(options = {}) {
    if (options.authoritative) drafts.clear();
    else {
      for (const [key, draft] of drafts) {
        if (!draft.uncertain && !(draft.edit.field === 'phrase' && draft.pending !== null)) drafts.delete(key);
      }
    }
    selected = { sceneId: null, layerId: null };
    currentView = null;
    root.replaceChildren();
    syncTimingIndicators();
  }
  /** Update display-only facts without replacing a focused field. @param {import('./scene-timing.js').SceneTimingView} view */
  function refresh(view) {
    currentView = view;
    for (const [key, draft] of drafts) {
      if (draft.pending !== null) continue;
      const clean = draft.value === draft.saved && !draft.error;
      const saved = panelFieldValue(view, draft.edit);
      draft.saved = saved;
      if (clean) {
        draft.value = saved;
        const input = liveField(key);
        if (input && 'value' in input) /** @type {HTMLInputElement} */ (input).value = saved;
      }
    }
    syncTimingIndicators();
    const scene = view.scenes.find((row) => row.id === selected.sceneId);
    if (!scene) return;
    const anchor = doc.getElementById('selected-layer-anchor-' + scene.id + '-' + selected.layerId);
    if (selected.layerId && anchor && 'options' in anchor) {
      const select = /** @type {HTMLSelectElement} */ (anchor);
      select.replaceChildren(...layerWordOptions(view, scene, selected.layerId).map((item) => {
        const option = doc.createElement('option');
        option.value = item.value;
        option.textContent = item.label;
        return option;
      }));
      const draft = drafts.get(panelFieldKey({ field: 'layer-anchor', sceneId: scene.id, layerId: selected.layerId, raw: '' }));
      select.value = draft?.value ?? panelFieldValue(view, { field: 'layer-anchor', sceneId: scene.id, layerId: selected.layerId, raw: '' });
    }
    const facts = root.querySelector('.selected-scene-facts');
    const values = [formatMoment(scene.cueTicks), formatMoment(scene.cueTicks + (scene.durationTicks ?? 0)), formatLength(scene.durationTicks ?? 0)];
    facts?.querySelectorAll('dd').forEach((node, index) => { node.textContent = values[index]; });
    for (const layer of scene.layers) {
      const button = doc.getElementById('selected-layer-' + layer.id);
      if (button) button.textContent = layer.name + ' · ' + formatMoment(scene.cueTicks + panelLayerStart(scene, layer.id));
    }
    const cue = scene.objectCues.find((row) => row.layerId === selected.layerId);
    const startHint = doc.getElementById('selected-layer-cue-' + scene.id + '-' + selected.layerId + '-hint');
    const durationHint = doc.getElementById('selected-layer-duration-' + scene.id + '-' + selected.layerId + '-hint');
    if (startHint && typeof cue?.latestStartTicks === 'number') startHint.textContent = 'Latest start: ' + formatMoment(cue.latestStartTicks) + '.';
    if (durationHint && typeof cue?.minimumDrawDurationTicks === 'number') {
      durationHint.textContent = (cue.reveal === 'fade' || cue.reveal === 'wipe' ? 'Shortest reveal time: ' : 'Shortest drawing time: ')
        + formatLength(cue.minimumDrawDurationTicks) + '.';
    }
  }
  return { render, reset, refresh, phrases, pick, openingDraft };
}

/** @param {number} started @param {number} current */
export function shouldSelectDraggedScene(started, current) {
  return started === current;
}
