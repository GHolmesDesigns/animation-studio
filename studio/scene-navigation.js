// @ts-check

/** Derive adjacent scenes from the current selection. No timing or project edits occur.
 * @param {Array<{id: string}>} scenes @param {string | null} selectedId
 */
export function sceneNavigationState(scenes, selectedId) {
  const index = scenes.findIndex((scene) => scene.id === selectedId);
  return { index, count: scenes.length,
    previousId: index > 0 ? scenes[index - 1].id : null,
    nextId: index >= 0 && index < scenes.length - 1 ? scenes[index + 1].id : null };
}

/** @param {Document} doc @param {(id: string) => void} onSelect */
export function createSceneNavigation(doc, onSelect) {
  const previous = doc.getElementById('previous-scene');
  const next = doc.getElementById('next-scene');
  const position = doc.getElementById('scene-navigation-position');
  let state = sceneNavigationState([], null);
  previous?.addEventListener('click', () => { if (state.previousId) onSelect(state.previousId); });
  next?.addEventListener('click', () => { if (state.nextId) onSelect(state.nextId); });
  /** @param {Array<{id: string}>} scenes @param {string | null} selectedId */
  function render(scenes, selectedId) {
    state = sceneNavigationState(scenes, selectedId);
    previous?.setAttribute('aria-disabled', String(!state.previousId));
    next?.setAttribute('aria-disabled', String(!state.nextId));
    if (previous) previous.title = state.index === 0 ? 'First scene' : '';
    if (next) next.title = state.index >= 0 && state.index === state.count - 1 ? 'Last scene' : '';
    const label = state.index < 0 ? 'No scene selected' : 'Scene ' + (state.index + 1) + ' · ' + state.count + (state.count === 1 ? ' scene' : ' scenes')
      + (state.count === 1 ? ' · only scene' : state.index === 0 ? ' · first scene' : state.index === state.count - 1 ? ' · last scene' : '');
    if (position && position.textContent !== label) position.textContent = label;
  }
  return { render };
}
