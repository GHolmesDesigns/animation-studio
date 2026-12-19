// @ts-check
import { isSpokenNarrationWord, narrationWordRows } from './object-timing.js';
import { formatMoment, TICKS_PER_FRAME } from './time.js';
import { closingSceneId } from './opening-word-list.js';

/** @typedef {{ ok: boolean, phrase?: string, message?: string }} Choice */
/** @typedef {{ ok: boolean, afterIndex?: number, previousName?: string | null, savedWordIndex?: number | null, message?: string, blockedSceneId?: string }} Bounds */
/** @typedef {{ onSeek: (frame: number) => void, bounds: (sceneId: string) => Promise<Bounds>,
 * resolve: (sceneId: string, index: number) => Promise<Choice>,
 * onChoose: (sceneId: string, layerId: string | null, index: number, phrase?: string, focusNext?: boolean) => Promise<Choice>,
 * onClosing: (sceneId: string) => Promise<Choice>, onSelectScene?: (sceneId: string) => void }} WordPickerHandlers */

/** Find the first spoken word at or after the scene's current start.
 * @param {ReturnType<typeof narrationWordRows>} words @param {number} startTicks */
export function wordPickerPosition(words, startTicks) {
  return words.find((word) => word.startTicks >= startTicks)?.index ?? null;
}

/** Explain known ordering and minimum-phrase restrictions before a choice.
 * @param {number} index @param {number} position @param {number} count @param {Bounds | null} bounds */
export function wordPickerUnavailable(index, position, count, bounds) {
  if (!bounds) return 'Checking the previous scene’s opening word.';
  if (!bounds.ok) return bounds.message ?? 'Check the previous scene’s opening words first.';
  if (index <= (bounds.afterIndex ?? -1)) return 'This word is at or before the previous scene’s starting word' + (bounds.previousName ? ' (' + bounds.previousName + ')' : '') + '.';
  if (count - position < 3) return 'Too few spoken words remain. Choose an earlier word or mark the last scene as having no words.';
  return '';
}

/** Find the next scene without a saved opening, wrapping to earlier scenes when needed.
 * @param {Array<{id: string, name: string, phrase: string | null}>} scenes
 * @param {string | null} sceneId @param {string | null} closingId */
export function nextOpeningScene(scenes, sceneId, closingId = null) {
  const at = scenes.findIndex((scene) => scene.id === sceneId);
  if (at < 0) return null;
  const missing = (scene) => scene.id !== closingId && !scene.phrase?.trim();
  return scenes.slice(at + 1).find(missing) ?? scenes.slice(0, at).find(missing) ?? null;
}

/** A transcript lets keyboard and pointer users select any word. Selection alone never saves.
 * @param {Document} doc @param {HTMLElement} root @param {WordPickerHandlers} handlers */
export function createWordPicker(doc, root, handlers) {
  /** @type {{ sceneId: string | null, layerId: string | null, last: boolean }} */
  let context = { sceneId: null, layerId: null, last: false };
  /** @type {ReturnType<typeof narrationWordRows>} */
  let words = [];
  /** @type {Map<number, number>} */
  let positions = new Map();
  /** @type {number | null} */
  let selected = null, suggested = null;
  let signature = '', rulesKey = '', request = 0, boundsRequest = 0, saveRequest = 0, busy = false, startTicks = 0, hasSavedOpening = false;
  let activeSceneName = '', savedOpening = '', isClosingScene = false;
  let pendingFocus = '';
  /** @type {{id: string, name: string} | null} */
  let nextScene = null;
  /** @type {Map<string, string>} */
  let sceneNames = new Map();
  /** @type {Choice | null} */
  let choice = null;
  /** @type {Bounds | null} */
  let bounds = null;
  let notice = '';
  const saveRecovery = ' Check the saved opening before trying again. Reload the project if the save was uncertain.';
  /** @type {HTMLButtonElement[]} */
  let buttons = [];
  let action = doc.createElement('button'), closing = doc.createElement('button'), note = doc.createElement('p');
  let previousLink = doc.createElement('button'), summary = doc.createElement('summary');
  let list = doc.createElement('div'), availability = doc.createElement('p'), details = doc.createElement('details');

  /** @param {number} index */
  function reason(index) {
    if (context.layerId) return '';
    if (!context.sceneId) return 'Choose a scene first.';
    const position = positions.get(index) ?? -1;
    return wordPickerUnavailable(index, position, words.length, bounds);
  }

  function update() {
    if (!signature) return;
    summary.setAttribute('aria-label', 'Choose a narration word' + (activeSceneName && !context.layerId ? ' for ' + activeSceneName : ''));
    const savedIndex = !context.layerId && hasSavedOpening ? bounds?.savedWordIndex ?? null : null;
    const marked = !context.layerId && hasSavedOpening ? savedIndex : suggested;
    const tabIndex = selected ?? marked ?? words[0]?.index;
    for (const button of buttons) {
      const index = Number(button.dataset.wordIndex), active = index === selected, unavailable = reason(index);
      const word = words[positions.get(index) ?? -1];
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-disabled', String(Boolean(unavailable)));
      button.setAttribute('aria-label', word?.text + ', ' + formatMoment(word?.startTicks ?? 0)
        + (index === savedIndex ? ', Saved opening word' : '')
        + (unavailable ? ', unavailable. ' + unavailable : ''));
      if (unavailable) button.setAttribute('title', unavailable);
      else button.removeAttribute('title');
      if (index === marked) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
      button.tabIndex = index === tabIndex ? 0 : -1;
    }
    availability.textContent = context.layerId ? '' : !bounds ? 'Checking available words…'
      : !bounds.ok ? (bounds.message ?? 'Choose the previous scene’s opening words first.')
        : bounds.previousName ? 'Unavailable words are at or before ' + bounds.previousName + '’s opening word, or have too few words after them.'
          : 'Unavailable words have too few words after them.';
    if (!context.layerId) {
      const contextNote = activeSceneName + ' · ' + (isClosingScene ? 'Closing scene, no opening needed.'
        : savedOpening ? 'Saved opening: “' + savedOpening + '”.' : 'No opening saved.');
      availability.textContent = contextNote + ' ' + availability.textContent;
    }
    previousLink.hidden = !bounds?.blockedSceneId || Boolean(context.layerId);
    previousLink.textContent = bounds?.blockedSceneId ? 'Go to ' + (sceneNames.get(bounds.blockedSceneId) ?? 'earlier scene') : '';
    if (!previousLink.hidden) availability.append(previousLink);
    availability.hidden = Boolean(context.layerId);
    action.textContent = context.layerId ? 'Start this layer here' : nextScene
      ? 'Save & next: ' + nextScene.name : 'Save opening word';
    action.disabled = busy || !context.sceneId || selected === null || !choice?.ok;
    closing.hidden = !context.last || Boolean(context.layerId);
    closing.disabled = busy;
    const word = words.find((row) => row.index === selected);
    const savedWord = words.find((row) => row.index === savedIndex);
    const actionNote = notice || choice?.message || (word ? 'Selected “' + word.text + '” at ' + formatMoment(word.startTicks) + '.' : '');
    const savedNote = savedWord ? 'Opens on “' + savedWord.text + '” at ' + formatMoment(savedWord.startTicks)
      + '. The scene start is set from this word when you match to narration.' : '';
    note.textContent = [savedNote, actionNote].filter(Boolean).join(' ') || 'Choose a spoken word to see its actions.';
  }

  function reveal() {
    const button = buttons.find((item) => Number(item.dataset.wordIndex) === suggested);
    if (!button) { list.scrollTop = 0; return; }
    const itemTop = button.getBoundingClientRect().top, listTop = list.getBoundingClientRect().top;
    list.scrollTop += itemTop - listTop - 3;
  }

  function focusPicker() {
    details.open = true;
    reveal(); summary.focus();
  }

  /** Focus the next scene's picker before its words in keyboard order.
   * @param {string} sceneId */
  function focusScenePicker(sceneId) {
    if (context.sceneId !== sceneId || context.layerId) return;
    if (bounds) { focusPicker(); return; }
    pendingFocus = sceneId;
  }

  async function validate() {
    const token = ++request;
    choice = null;
    update();
    if (selected === null || !context.sceneId) return;
    if (context.layerId) { choice = { ok: true }; update(); return; }
    const sceneId = context.sceneId, index = selected;
    let result;
    try { result = await handlers.resolve(sceneId, index); }
    catch { result = { ok: false, message: 'The word choice could not be checked. Try again.' }; }
    if (token !== request) return;
    choice = result;
    update();
  }

  /** @param {number} index @param {boolean} [seek] */
  function select(index, seek = true) {
    const word = words.find((row) => row.index === index);
    if (!word) return;
    details.open = true;
    const unavailable = reason(index);
    if (unavailable) { selected = null; choice = null; ++request; notice = unavailable; update(); return; }
    notice = ''; selected = index;
    if (seek) handlers.onSeek(Math.round(word.startTicks / TICKS_PER_FRAME));
    void validate();
  }

  function mount() {
    root.replaceChildren();
    details = doc.createElement('details');
    details.className = 'word-picker'; details.open = true;
    summary = doc.createElement('summary'); summary.textContent = 'Choose a narration word';
    availability = doc.createElement('p'); availability.id = 'word-picker-availability';
    availability.className = 'type-caption word-picker-availability';
    list = doc.createElement('div'); list.className = 'word-picker-words';
    list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Narration words');
    list.setAttribute('aria-describedby', 'word-picker-availability');
    buttons = words.map((word) => {
      const button = doc.createElement('button'); button.type = 'button';
      button.dataset.wordIndex = String(word.index); button.textContent = word.text;
      button.addEventListener('click', () => select(word.index));
      button.addEventListener('focus', () => {
        const unavailable = reason(word.index);
        if (unavailable) { selected = null; choice = null; ++request; notice = unavailable; update(); }
      });
      button.addEventListener('keydown', (event) => {
        const i = buttons.indexOf(button);
        const next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? i + 1
          : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? i - 1
            : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : -1;
        if (next < 0 || next >= buttons.length) return;
        event.preventDefault();
        select(Number(buttons[next].dataset.wordIndex)); buttons[next].focus();
      });
      list.append(button); return button;
    });
    action = doc.createElement('button'); action.type = 'button'; action.className = 'control word-picker-action';
    action.addEventListener('click', async () => {
      if (busy || !context.sceneId || selected === null || !choice?.ok) return;
      const { sceneId, layerId } = context, index = selected, phrase = choice.phrase;
      const token = ++saveRequest, hadFocus = doc.activeElement === action;
      busy = true; update();
      let result;
      try { result = await handlers.onChoose(sceneId, layerId, index, phrase, hadFocus); }
      catch { result = { ok: false, message: 'The save could not be confirmed.' }; }
      if (token !== saveRequest) return;
      busy = false;
      if (selected === index && context.sceneId === sceneId && context.layerId === layerId) {
        if (result.ok) { selected = null; choice = null; ++request; }
        else { choice = result; if (!layerId) notice = (result.message ?? 'The word could not be saved.') + saveRecovery; }
      }
      update();
      if (hadFocus && (doc.activeElement === doc.body || doc.activeElement === action)) {
        buttons.find((button) => Number(button.dataset.wordIndex) === index)?.focus();
      }
    });
    previousLink = doc.createElement('button'); previousLink.type = 'button'; previousLink.className = 'word-picker-previous';
    previousLink.addEventListener('click', () => { if (bounds?.blockedSceneId) handlers.onSelectScene?.(bounds.blockedSceneId); });
    closing = doc.createElement('button'); closing.type = 'button'; closing.className = 'control word-picker-closing';
    closing.textContent = 'No words in closing scene';
    closing.addEventListener('click', async () => {
      if (!context.sceneId || busy) return;
      const index = selected, sceneId = context.sceneId, token = ++saveRequest;
      busy = true; update();
      let result;
      try { result = await handlers.onClosing(sceneId); }
      catch { result = { ok: false, message: 'The save could not be confirmed. Check the saved opening before trying again.' }; }
      if (token !== saveRequest) return;
      busy = false;
      if (selected === index && context.sceneId === sceneId) {
        selected = null; choice = result.ok ? null : result; ++request;
        if (!result.ok) notice = (result.message ?? 'The closing scene could not be saved.') + saveRecovery;
      }
      update();
    });
    note = doc.createElement('p'); note.className = 'type-caption word-picker-note'; note.setAttribute('aria-live', 'polite');
    details.append(summary, availability, list, note, action, closing); root.append(details);
  }

  function revealScene() {
    if (!signature) return;
    details.open = true;
    reveal();
  }

  async function refreshBounds() {
    const token = ++boundsRequest;
    bounds = null;
    if (context.layerId || !context.sceneId) { update(); return; }
    const sceneId = context.sceneId;
    let result;
    try { result = await handlers.bounds(sceneId); }
    catch { result = { ok: false, message: 'Available words could not be checked. Select the scene again to retry.' }; }
    if (token !== boundsRequest) return;
    bounds = result;
    suggested = wordPickerPosition(words, startTicks);
    update(); reveal();
    if (pendingFocus === sceneId && context.sceneId === sceneId) {
      pendingFocus = '';
      if (doc.activeElement === doc.body || doc.activeElement === action) focusPicker();
    }
  }

  /** @param {Record<string, any>} view @param {{ sceneId: string | null, layerId: string | null, closingId?: string | null }} selection */
  function render(view, selection) {
    const nextWords = narrationWordRows(view).filter((word) => isSpokenNarrationWord(word.text));
    const key = JSON.stringify([view.narration?.sha256 ?? '', nextWords]);
    if (!nextWords.length) { reset(); return; }
    const changed = signature !== key;
    if (changed) { signature = key; words = nextWords; positions = new Map(words.map((word, i) => [word.index, i])); selected = null; choice = null; ++request; mount(); }
    const last = view.scenes?.at(-1)?.id === selection.sceneId;
    const next = { ...selection, last };
    const nextRules = JSON.stringify(view.scenes.map((scene) => [scene.id, scene.phrase]));
    const sceneChanged = context.sceneId !== next.sceneId;
    const selectionChanged = sceneChanged || context.layerId !== next.layerId;
    const rulesChanged = rulesKey !== nextRules;
    const scene = view.scenes.find((scene) => scene.id === next.sceneId);
    const nextStart = scene?.cueTicks ?? 0;
    activeSceneName = scene?.name ?? '';
    savedOpening = typeof scene?.phrase === 'string' ? scene.phrase.trim().split(/\s+/u)[0] : '';
    sceneNames = new Map(view.scenes.map((row) => [row.id, row.name]));
    const closingId = closingSceneId(view, selection.closingId ?? null);
    isClosingScene = Boolean(closingId && closingId === next.sceneId);
    nextScene = next.layerId ? null : nextOpeningScene(view.scenes, next.sceneId, closingId);
    hasSavedOpening = Boolean(savedOpening);
    const startChanged = startTicks !== nextStart;
    rulesKey = nextRules; context = next; startTicks = nextStart;
    if (changed || selectionChanged || rulesChanged) bounds = null;
    if (selectionChanged || changed) { selected = null; choice = null; notice = ''; busy = false; pendingFocus = ''; ++request; ++saveRequest; }
    else if (rulesChanged) { choice = null; notice = ''; void validate(); }
    suggested = wordPickerPosition(words, startTicks);
    update();
    if (changed || selectionChanged || rulesChanged) void refreshBounds();
    if (sceneChanged) revealScene();
    else if (changed || startChanged) reveal();
  }
  function reset() {
    signature = ''; rulesKey = ''; hasSavedOpening = false; selected = null; suggested = null; choice = null; bounds = null; notice = '';
    words = []; positions.clear(); buttons = []; busy = false; nextScene = null; pendingFocus = ''; sceneNames.clear(); ++request; ++boundsRequest; ++saveRequest;
    context = { sceneId: null, layerId: null, last: false }; root.replaceChildren();
  }
  return { render, reset, select, revealScene, focusScenePicker };
}
