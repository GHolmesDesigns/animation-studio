// @ts-check
// Scene selection and saved opening words for Animate.
/** A saved null phrase denotes a closing scene once its start follows speech.
 * @param {import('./scene-timing.js').SceneTimingView} view @param {string | null} [chosenClosing] */
export function closingSceneId(view, chosenClosing = null) {
  const last = view.scenes.at(-1);
  if (!last || last.phrase) return null;
  if (chosenClosing === last.id) return last.id;
  const words = Array.isArray(view.narration?.words) ? view.narration.words : [];
  const spoken = words.filter((word) => typeof word.text === 'string' && !/^\[[^\]]+\]$/.test(word.text.trim())
    && /[\p{L}\p{N}]/u.test(word.text) && Number.isInteger(word.endTicks));
  const end = spoken.reduce((end, word) => Math.max(end, word.endTicks), 0);
  return spoken.length && last.cueTicks + 19 >= end ? last.id : null;
}

/** @param {Array<{id: string, name: string, phrase: string | null}>} scenes @param {string | null} [closingId] */
export function openingWordRows(scenes, closingId = null) {
  const firstMissing = scenes.findIndex((scene) => !scene.phrase?.trim() && scene.id !== closingId);
  return scenes.map((scene, index) => {
    const word = typeof scene.phrase === 'string' ? (scene.phrase.trim().split(/\s+/u)[0] ?? '') : '';
    const closing = !word && index === scenes.length - 1 && scene.id === closingId;
    const blocked = firstMissing >= 0 && index > firstMissing ? scenes[firstMissing].name : null;
    return {
      id: scene.id, name: scene.name, number: index + 1,
      word: word || (closing ? 'No words (closing scene)' : 'Choose a word'),
      next: index === firstMissing,
      blocked: blocked ? 'Choose ' + blocked + ' first' : '',
    };
  });
}

/** @param {Document} doc @param {HTMLElement} root
 * @param {(id: string) => void} onSelect */
export function createOpeningWordList(doc, root, onSelect) {
  let key = '';
  /** @param {Array<{id: string, name: string, phrase: string | null}>} scenes
   * @param {string | null} selectedId @param {string | null} [closingId] */
  function render(scenes, selectedId, closingId = null) {
    const rows = openingWordRows(scenes, closingId);
    const nextKey = JSON.stringify([rows, selectedId]);
    if (key === nextKey) return;
    key = nextKey;
    const focusedId = root.contains?.(doc.activeElement) ? doc.activeElement?.getAttribute('data-scene-id') : null;
    const buttons = [];
    const list = doc.createElement('ol');
    list.className = 'opening-word-list';
    list.setAttribute('aria-label', 'Scene opening words');
    for (const row of rows) {
      const item = doc.createElement('li');
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'opening-word-row';
      button.dataset.sceneId = row.id;
      button.setAttribute('aria-pressed', String(row.id === selectedId));
      if (row.next) button.setAttribute('aria-current', 'step');
      const name = doc.createElement('span');
      const number = 'Scene ' + row.number;
      const sameName = row.name.trim().toLowerCase() === number.toLowerCase();
      name.className = 'opening-word-name'; name.textContent = sameName ? number : row.number + '. ' + row.name;
      button.setAttribute('aria-label', number + (sameName ? '' : ', ' + row.name) + ', ' + row.word
        + (row.next ? ', next opening word' : row.blocked ? ', ' + row.blocked : ''));
      const word = doc.createElement('span');
      word.className = 'opening-word-value'; word.textContent = row.word;
      button.append(name, word);
      if (row.next || row.blocked) {
        const status = doc.createElement('span');
        status.className = 'opening-word-state';
        status.textContent = row.next ? 'Next' : row.blocked;
        button.append(status);
      }
      button.addEventListener('click', () => onSelect(row.id));
      buttons.push(button);
      item.append(button); list.append(item);
    }
    root.replaceChildren(list);
    if (focusedId) buttons.find((button) => button.dataset.sceneId === focusedId)?.focus({ preventScroll: true });
    const selected = buttons.find((button) => button.dataset.sceneId === selectedId);
    if (selected && typeof root.getBoundingClientRect === 'function') {
      const bounds = root.getBoundingClientRect(), row = selected.getBoundingClientRect();
      if (row.top < bounds.top) root.scrollTop += row.top - bounds.top;
      else if (row.bottom > bounds.bottom) root.scrollTop += row.bottom - bounds.bottom;
    }
  }
  function reset() { key = ''; root.replaceChildren(); }
  return { render, reset };
}
