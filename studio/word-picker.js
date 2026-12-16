// @ts-check
import { narrationWordRows } from './object-timing.js';
import { formatMoment, TICKS_PER_FRAME } from './time.js';

/** @typedef {{ ok: boolean, phrase?: string, message?: string }} Choice */
/** @typedef {{ onSeek: (frame: number) => void, resolve: (sceneId: string, index: number) => Promise<Choice>,
 * onChoose: (sceneId: string, layerId: string | null, index: number, phrase?: string) => Promise<Choice>,
 * onClosing: (sceneId: string) => Promise<Choice> }} WordPickerHandlers */

/** A transcript lets keyboard and pointer users select any word, including words
 * omitted from the timeline at the current zoom. Selection alone never saves.
 * @param {Document} doc @param {HTMLElement} root @param {WordPickerHandlers} handlers */
export function createWordPicker(doc, root, handlers) {
  /** @type {{ sceneId: string | null, layerId: string | null, last: boolean }} */
  let context = { sceneId: null, layerId: null, last: false };
  /** @type {ReturnType<typeof narrationWordRows>} */
  let words = [];
  /** @type {number | null} */
  let selected = null;
  let signature = '', rulesKey = '', request = 0, busy = false;
  /** @type {Choice | null} */
  let choice = null;
  /** @type {HTMLButtonElement[]} */
  let buttons = [];
  let action = doc.createElement('button'), closing = doc.createElement('button'), note = doc.createElement('p');
  let details = doc.createElement('details');

  function update() {
    if (!signature) return;
    for (const button of buttons) {
      const active = Number(button.dataset.wordIndex) === selected;
      button.setAttribute('aria-pressed', String(active));
      button.tabIndex = active || (selected === null && button === buttons[0]) ? 0 : -1;
    }
    action.textContent = context.layerId ? 'Start this layer here' : 'Start this scene here';
    action.disabled = busy || !context.sceneId || selected === null || !choice?.ok;
    closing.hidden = !context.last || Boolean(context.layerId);
    closing.disabled = busy;
    const word = words.find((row) => row.index === selected);
    note.textContent = choice?.message ?? (word ? 'Selected “' + word.text + '” at ' + formatMoment(word.startTicks) + '.' : 'Choose a spoken word to see its actions.');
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
    selected = index;
    details.open = true;
    if (seek) handlers.onSeek(Math.round(word.startTicks / TICKS_PER_FRAME));
    void validate();
  }

  function mount() {
    root.replaceChildren();
    details = doc.createElement('details');
    details.className = 'word-picker'; details.open = true;
    const summary = doc.createElement('summary'); summary.textContent = 'Choose a narration word';
    const list = doc.createElement('div'); list.className = 'word-picker-words';
    list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Narration words');
    buttons = words.filter((word) => !/^\[[^\]]+\]$/.test(word.text.trim()) && /[\p{L}\p{N}]/u.test(word.text)).map((word) => {
      const button = doc.createElement('button'); button.type = 'button';
      button.dataset.wordIndex = String(word.index); button.textContent = word.text;
      button.setAttribute('aria-label', word.text + ', ' + formatMoment(word.startTicks));
      button.addEventListener('click', () => select(word.index));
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
      busy = true; update();
      let result;
      try { result = await handlers.onChoose(sceneId, layerId, index, phrase); }
      catch { result = { ok: false, message: 'The word choice could not be saved.' }; }
      busy = false;
      if (selected === index) {
        if (result.ok) { selected = null; choice = null; ++request; }
        else choice = result;
      }
      update();
    });
    closing = doc.createElement('button'); closing.type = 'button'; closing.className = 'control word-picker-closing';
    closing.textContent = 'No words in closing scene';
    closing.addEventListener('click', async () => {
      if (!context.sceneId || busy) return;
      const index = selected, sceneId = context.sceneId;
      busy = true; update();
      let result;
      try { result = await handlers.onClosing(sceneId); }
      catch { result = { ok: false, message: 'The closing scene could not be saved.' }; }
      busy = false;
      if (selected === index && context.sceneId === sceneId) {
        selected = null; choice = result.ok ? null : result; ++request;
      }
      update();
    });
    note = doc.createElement('p'); note.className = 'type-caption word-picker-note'; note.setAttribute('aria-live', 'polite');
    details.append(summary, list, note, action, closing); root.append(details);
  }

  /** @param {Record<string, any>} view @param {{ sceneId: string | null, layerId: string | null }} selection */
  function render(view, selection) {
    const nextWords = narrationWordRows(view);
    const key = (view.narration?.sha256 ?? '') + ':' + nextWords.length;
    if (!nextWords.length) { reset(); return; }
    const changed = signature !== key;
    if (changed) { signature = key; words = nextWords; selected = null; choice = null; ++request; mount(); }
    const last = view.scenes?.at(-1)?.id === selection.sceneId;
    const next = { ...selection, last };
    const nextRules = JSON.stringify(view.scenes.map((scene) => [scene.id, scene.phrase]));
    const contextChanged = context.sceneId !== next.sceneId || context.layerId !== next.layerId || rulesKey !== nextRules;
    rulesKey = nextRules;
    context = next;
    if (changed || contextChanged) void validate();
    else update();
  }
  function reset() {
    signature = ''; rulesKey = ''; selected = null; choice = null; words = []; buttons = []; ++request;
    context = { sceneId: null, layerId: null, last: false }; root.replaceChildren();
  }
  return { render, reset, select };
}
