// @ts-check
// Read-only Compose layer dock from the project summary already on the page.
// Selection is local UI state only. This file does not fetch and does not write the project.
// Assets, Text, AI, and Uploads stay Later.

/**
 * @typedef {{ id: string, name: string, stackIndex?: number }} ComposeLayer
 * @typedef {{
 *   createElement: (tag: string) => any,
 * }} ComposeDom
 */

/** Dock tabs that are reserved for a later stage. */
export const COMPOSE_LATER_TAB_IDS = Object.freeze([
  'compose-tab-assets',
  'compose-tab-text',
  'compose-tab-ai',
  'compose-tab-uploads',
]);

/**
 * Layers for one scene summary row, in stored stack order.
 * @param {Record<string, any> | null | undefined} scene
 * @returns {ComposeLayer[]}
 */
export function composeLayersFromScene(scene) {
  const rows = Array.isArray(scene?.layers) ? scene.layers : [];
  /** @type {ComposeLayer[]} */
  const layers = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    if (id === '') continue;
    const name = typeof row.name === 'string' && row.name.trim() !== ''
      ? row.name.trim()
      : id;
    const stackIndex = Number.isInteger(row.stackIndex) ? row.stackIndex : layers.length;
    layers.push({ id, name, stackIndex });
  }
  layers.sort((a, b) => (a.stackIndex ?? 0) - (b.stackIndex ?? 0));
  return layers;
}

/**
 * Scene row for the Compose layer dock. Missing ids yield null.
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 * @returns {Record<string, any> | null}
 */
export function composeSceneRow(project, sceneId) {
  const scenes = Array.isArray(project?.scenes) ? project.scenes : [];
  const wanted = typeof sceneId === 'string' ? sceneId.trim() : '';
  if (wanted === '') return null;
  const match = scenes.find((scene) => scene && typeof scene === 'object' && scene.id === wanted);
  return match && typeof match === 'object' ? match : null;
}

/**
 * Chosen layer for Compose. Unknown or missing ids fall back to the first
 * layer. An empty list yields null.
 * @param {ComposeLayer[]} layers
 * @param {string | null | undefined} layerId
 * @returns {string | null}
 */
export function resolveComposeLayerId(layers, layerId) {
  if (!Array.isArray(layers) || layers.length === 0) return null;
  const wanted = typeof layerId === 'string' ? layerId.trim() : '';
  if (wanted !== '' && layers.some((layer) => layer.id === wanted)) return wanted;
  return layers[0]?.id ?? null;
}

/**
 * Later dock tabs do not change the page address and do not request data.
 * @param {{ pathname?: string, href?: string }} [location]
 */
export function activateComposeLaterTab(location = {}) {
  return {
    pathname: String(location.pathname ?? ''),
    href: String(location.href ?? ''),
    navigated: /** @type {const} */ (false),
    requested: /** @type {const} */ (false),
  };
}

/**
 * Later dock destinations stay focusable and do nothing.
 * @param {any} document
 * @param {{ pathname?: string, href?: string }} location
 */
export function bindComposeLaterTabs(document, location) {
  for (const id of COMPOSE_LATER_TAB_IDS) {
    const control = document.getElementById(id);
    if (!control) continue;
    control.addEventListener('click', (event) => {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      activateComposeLaterTab(location);
    });
  }
}

/**
 * Render the Compose layer list for the selected scene summary.
 * Choosing a layer calls onSelect only. This never posts or saves.
 * @param {ComposeDom} doc
 * @param {{ replaceChildren: (...nodes: any[]) => void }} list
 * @param {{ hidden?: boolean, textContent?: string } | null | undefined} empty
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 * @param {string | null | undefined} selectedLayerId
 * @param {{ onSelect?: (layerId: string) => void }} [handlers]
 * @returns {string | null} resolved selection
 */
export function renderComposeLayerList(
  doc,
  list,
  empty,
  project,
  sceneId,
  selectedLayerId,
  handlers = {},
) {
  const scene = composeSceneRow(project, sceneId);
  const layers = composeLayersFromScene(scene);
  const selected = resolveComposeLayerId(layers, selectedLayerId);

  if (layers.length === 0) {
    list.replaceChildren();
    if (empty) {
      empty.hidden = false;
      empty.textContent = 'This scene has no layers.';
    }
    return null;
  }

  if (empty) {
    empty.hidden = true;
    empty.textContent = '';
  }

  const items = layers.map((layer) => {
    const li = doc.createElement('li');
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'compose-layer-button';
    button.textContent = layer.name;
    button.setAttribute('data-layer-id', layer.id);
    button.setAttribute('aria-label', `Select layer ${layer.name}`);
    if (layer.id === selected) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => {
      handlers.onSelect?.(layer.id);
    });
    li.append(button);
    return li;
  });
  list.replaceChildren(...items);
  return selected;
}
