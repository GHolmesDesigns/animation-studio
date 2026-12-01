// @ts-check
// Read-only Compose scene list from the project summary already on the page.
// Selection lives in the query string next to mode. This file does not fetch
// and does not write the project.

/**
 * @typedef {{ id: string, name: string, order?: number }} ComposeScene
 * @typedef {{
 *   createElement: (tag: string) => any,
 * }} ComposeDom
 */

/**
 * Scene token from a path, search string, or bare id.
 * A path with no query contributes nothing.
 * @param {string} input
 */
function sceneToken(input) {
  const trimmed = String(input ?? '').trim();
  if (trimmed === '') return '';
  const hashless = trimmed.split('#')[0] ?? '';
  const queryIndex = hashless.indexOf('?');
  if (queryIndex === -1) {
    if (hashless.includes('/') || hashless.includes('=')) return '';
    return hashless;
  }
  const query = hashless.slice(queryIndex + 1);
  return new URLSearchParams(query).get('scene')?.trim() ?? '';
}

/**
 * Read the scene id from a URL, search string, or bare token.
 * Missing values are null.
 * @param {string} input
 * @returns {string | null}
 */
export function parseComposeScene(input) {
  const token = sceneToken(input);
  return token === '' ? null : token;
}

/**
 * Scenes from a studio project summary, in project order.
 * @param {Record<string, any> | null | undefined} project
 * @returns {ComposeScene[]}
 */
export function composeScenesFromSummary(project) {
  const rows = Array.isArray(project?.scenes) ? project.scenes : [];
  /** @type {ComposeScene[]} */
  const scenes = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    if (id === '') continue;
    const name = typeof row.name === 'string' && row.name.trim() !== ''
      ? row.name.trim()
      : id;
    const order = Number.isInteger(row.order) ? row.order : scenes.length;
    scenes.push({ id, name, order });
  }
  return scenes;
}

/**
 * Chosen scene for Compose. Unknown or missing ids fall back to the first
 * scene. An empty list yields null.
 * @param {ComposeScene[]} scenes
 * @param {string | null | undefined} sceneId
 * @returns {string | null}
 */
export function resolveComposeSceneId(scenes, sceneId) {
  if (!Array.isArray(scenes) || scenes.length === 0) return null;
  const wanted = typeof sceneId === 'string' ? sceneId.trim() : '';
  if (wanted !== '' && scenes.some((scene) => scene.id === wanted)) return wanted;
  return scenes[0]?.id ?? null;
}

/**
 * Path and search that reopen this mode and scene. Other query parameters stay.
 * Pass null or "" for sceneId to drop the scene query.
 * @param {string} href
 * @param {string} mode
 * @param {string | null | undefined} sceneId
 */
export function composeSceneHref(href, mode, sceneId) {
  const raw = String(href ?? '');
  const hashIndex = raw.indexOf('#');
  const withoutHash = hashIndex === -1 ? raw : raw.slice(0, hashIndex);
  const queryIndex = withoutHash.indexOf('?');
  const path = queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
  const params = new URLSearchParams(queryIndex === -1 ? '' : withoutHash.slice(queryIndex + 1));
  const selectedMode = String(mode ?? '').trim().toLowerCase();
  if (selectedMode !== '') params.set('mode', selectedMode);
  const selectedScene = typeof sceneId === 'string' ? sceneId.trim() : '';
  if (selectedScene === '') params.delete('scene');
  else params.set('scene', selectedScene);
  const search = params.toString();
  return search === '' ? path : `${path}?${search}`;
}

/**
 * Render the Compose scene list from the open project summary.
 * Choosing a scene calls onSelect only. This never posts or saves.
 * @param {ComposeDom} doc
 * @param {{ replaceChildren: (...nodes: any[]) => void }} list
 * @param {{ hidden?: boolean, textContent?: string } | null | undefined} empty
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} selectedSceneId
 * @param {{ onSelect?: (sceneId: string) => void }} [handlers]
 * @returns {string | null} resolved selection
 */
export function renderComposeSceneList(doc, list, empty, project, selectedSceneId, handlers = {}) {
  const scenes = composeScenesFromSummary(project);
  const selected = resolveComposeSceneId(scenes, selectedSceneId);

  if (scenes.length === 0) {
    list.replaceChildren();
    if (empty) {
      empty.hidden = false;
      empty.textContent = 'This project has no scenes.';
    }
    return null;
  }

  if (empty) {
    empty.hidden = true;
    empty.textContent = '';
  }

  const items = scenes.map((scene) => {
    const li = doc.createElement('li');
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'compose-scene-button';
    button.textContent = scene.name;
    button.setAttribute('data-scene-id', scene.id);
    button.setAttribute('aria-label', `Select scene ${scene.name}`);
    if (scene.id === selected) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => {
      handlers.onSelect?.(scene.id);
    });
    li.append(button);
    return li;
  });
  list.replaceChildren(...items);
  return selected;
}
