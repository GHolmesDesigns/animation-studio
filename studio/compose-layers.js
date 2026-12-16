// @ts-check
import { bindComposeReorder, composeLayerThumbnail, composeThumbnailImage, reorderComposeItem } from './compose-scene-strip.js';
// Compose layer dock from the project summary on the page. Selecting a layer is
// local UI state only. Reorder, hide, and lock use the studio layer write API.

/**
 * @typedef {{
 *   id: string,
 *   name: string,
 *   stackIndex?: number,
 *   hidden?: boolean,
 *   locked?: boolean,
 *   hasPaths?: boolean,
 * }} ComposeLayer
 * @typedef {{
 *   createElement: (tag: string) => any,
 * }} ComposeDom
 * @typedef {'stack-order' | 'layer-hidden' | 'layer-lock' | 'layer-translate' | 'layer-opacity' | 'layer-flip' | 'layer-scale-rotate'} ComposeLayerAction
 */

/** Dock tabs that are reserved for a later stage. Uploads is live (C124). */
export const COMPOSE_LATER_TAB_IDS = Object.freeze([
  'compose-tab-assets',
  'compose-tab-text',
  'compose-tab-ai',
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
    layers.push({
      id,
      name,
      stackIndex,
      hidden: row.hidden === true,
      locked: row.locked === true,
      hasPaths: row.hasPaths === true,
    });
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
 * layer unless allowEmpty is set. An empty list yields null.
 * @param {ComposeLayer[]} layers
 * @param {string | null | undefined} layerId
 * @param {{ allowEmpty?: boolean }} [options]
 * @returns {string | null}
 */
export function resolveComposeLayerId(layers, layerId, options = {}) {
  if (!Array.isArray(layers) || layers.length === 0) return null;
  const wanted = typeof layerId === 'string' ? layerId.trim() : '';
  if (wanted !== '' && layers.some((layer) => layer.id === wanted)) return wanted;
  if (options.allowEmpty === true) return null;
  return layers[0]?.id ?? null;
}

/**
 * Stack ids after moving one unlocked layer up or down. Returns null when the
 * move is blocked, including when the layer or its neighbor is locked.
 * @param {ComposeLayer[]} layers
 * @param {string} layerId
 * @param {'up' | 'down'} direction
 * @returns {string[] | null}
 */
export function composeLayerIdsAfterMove(layers, layerId, direction) {
  if (!Array.isArray(layers) || layers.length < 2) return null;
  const index = layers.findIndex((layer) => layer.id === layerId);
  if (index < 0) return null;
  const layer = layers[index];
  if (layer.locked === true) return null;
  const neighborIndex = direction === 'up' ? index + 1 : index - 1;
  if (neighborIndex < 0 || neighborIndex >= layers.length) return null;
  const neighbor = layers[neighborIndex];
  if (neighbor.locked === true) return null;
  const ids = layers.map((row) => row.id);
  const next = [...ids];
  next[index] = ids[neighborIndex];
  next[neighborIndex] = ids[index];
  return next;
}

/**
 * Whether a layer row may move in the given direction.
 * @param {ComposeLayer[]} layers
 * @param {string} layerId
 * @param {'up' | 'down'} direction
 */
export function composeLayerMoveAllowed(layers, layerId, direction) {
  return composeLayerIdsAfterMove(layers, layerId, direction) !== null;
}

/**
 * @param {unknown} body
 */
export function composeLayerErrorMessage(body) {
  const record = /** @type {{ errors?: Array<{ message?: string }> }} */ (body);
  const message = record?.errors?.[0]?.message;
  return typeof message === 'string' && message.length > 0
    ? message
    : 'The layer change was refused.';
}

/**
 * POST one Compose layer write and return the updated project summary on success.
 * @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @param {string} projectId
 * @param {ComposeLayerAction} action
 * @param {Record<string, unknown>} body
 * @param {Record<string, any> | null | undefined} project
 */
export async function postComposeLayerWrite(fetchImpl, projectId, action, body, project) {
  /** @type {Response} */
  let response;
  /** @type {any} */
  let payload;
  try {
    response = await fetchImpl(
      `/api/projects/${encodeURIComponent(projectId)}/layers/${action}`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
    );
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        ok: /** @type {const} */ (false),
        posted: true,
        message: 'The layer change was refused.',
        project,
      };
    }
    payload = await response.json();
  } catch (error) {
    return {
      ok: /** @type {const} */ (false),
      posted: true,
      message: error instanceof Error ? error.message : 'The layer change was refused.',
      project,
    };
  }
  if (!response.ok || payload?.ok !== true || !payload.project) {
    return {
      ok: /** @type {const} */ (false),
      posted: true,
      message: composeLayerErrorMessage(payload),
      project,
    };
  }
  return {
    ok: /** @type {const} */ (true),
    posted: true,
    message: '',
    project: payload.project,
  };
}

/**
 * Visible status for the layer dock. Empty clears it.
 * @param {{ textContent?: string, hidden?: boolean } | null | undefined} status
 * @param {string} text
 */
export function setComposeLayerStatus(status, text) {
  if (!status) return;
  const message = String(text ?? '');
  status.textContent = message;
  status.hidden = message === '';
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
 * @param {ComposeDom} doc
 * @param {string} label
 * @param {string} className
 * @param {() => void} onClick
 * @param {{ pressed?: boolean, disabled?: boolean, describedBy?: string, label?: string }} [options]
 */
function dockControl(doc, label, className, onClick, options = {}) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.setAttribute('aria-label', options.label ?? label);
  if (options.pressed === true) button.setAttribute('aria-pressed', 'true');
  else if (options.pressed === false) button.setAttribute('aria-pressed', 'false');
  if (options.disabled === true) button.disabled = true;
  if (options.describedBy) button.setAttribute('aria-describedby', options.describedBy);
  button.addEventListener('click', () => {
    onClick();
  });
  return button;
}

/**
 * Render the Compose layer list for the selected scene summary.
 * Choosing a layer calls onSelect only. Reorder, hide, and lock call the
 * matching write handlers when present.
 * @param {ComposeDom} doc
 * @param {{ replaceChildren: (...nodes: any[]) => void }} list
 * @param {{ hidden?: boolean, textContent?: string } | null | undefined} empty
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 * @param {string | null | undefined} selectedLayerId
 * @param {{
 *   onSelect?: (layerId: string) => void,
 *   onStackOrder?: (layerIds: string[]) => void,
 *   onHidden?: (layerId: string, hidden: boolean) => void,
 *   onLocked?: (layerId: string, locked: boolean) => void,
 *   wipeLayerNames?: Iterable<string> | null,
 *   layerTraceMark?: (layer: ComposeLayer, wipeLayerNames: Iterable<string> | null | undefined) => string,
 *   projectId?: string | null,
 *   allowEmptySelection?: boolean,
 * }} [handlers]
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
  const selected = resolveComposeLayerId(layers, selectedLayerId, {
    allowEmpty: handlers.allowEmptySelection === true,
  });
  const wipeNames = handlers.wipeLayerNames ?? null;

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
    li.className = 'compose-layer-item';
    li.setAttribute('data-layer-id', layer.id);
    if (handlers.projectId) {
      li.dataset.reorderKind = 'layer';
      if (!layer.locked) bindComposeReorder(doc, li, layer.id, () => layers.map((entry) => entry.id), (ids, source) => {
        const from = layers.findIndex((entry) => entry.id === source);
        const to = ids.indexOf(source);
        if (from < 0 || to < 0 || layers.slice(Math.min(from, to), Math.max(from, to) + 1).some((entry) => entry.locked)) return;
        handlers.onStackOrder?.(ids);
      });
    }
    const row = doc.createElement('div');
    row.className = 'compose-layer-row';

    const identity = doc.createElement('div');
    identity.className = 'compose-layer-identity';

    const select = doc.createElement('button');
    select.type = 'button';
    select.className = 'compose-layer-button';
    select.textContent = layer.name;
    select.setAttribute('data-layer-id', layer.id);
    select.setAttribute('aria-label', `Select layer ${layer.name}`);
    if (layer.id === selected) select.setAttribute('aria-current', 'true');
    select.addEventListener('click', () => {
      handlers.onSelect?.(layer.id);
    });
    if (handlers.projectId && project && sceneId) {
      const image = composeThumbnailImage(doc, project, composeLayerThumbnail(handlers.projectId, sceneId, layer.id), 'compose-layer-thumbnail');
      select.textContent = '';
      select.append(image, doc.createTextNode(layer.name));
    }
    identity.append(select);

    if (typeof handlers.layerTraceMark === 'function') {
      const markText = handlers.layerTraceMark(layer, wipeNames);
      if (markText) {
        const mark = doc.createElement('p');
        mark.className = 'type-caption compose-layer-trace-mark';
        mark.textContent = markText;
        mark.setAttribute('data-trace-mark', markText);
        identity.append(mark);
      }
    }

    const actions = doc.createElement('div');
    actions.className = 'compose-layer-actions';

    const moveUpAllowed = composeLayerMoveAllowed(layers, layer.id, 'up');
    const moveDownAllowed = composeLayerMoveAllowed(layers, layer.id, 'down');
    const orderActions = handlers.projectId ? doc.createElement('details') : null;
    if (orderActions) {
      orderActions.className = 'compose-layer-menu';
      const summary = doc.createElement('summary');
      summary.textContent = 'Order';
      summary.setAttribute('aria-label', 'Order ' + layer.name);
      orderActions.append(summary);
      const moves = doc.createElement('div');
      moves.className = 'compose-menu-actions';
      moves.append(
        dockControl(doc, 'Move earlier', 'compose-layer-action', () => {
          const next = composeLayerIdsAfterMove(layers, layer.id, 'down');
          if (next) handlers.onStackOrder?.(next);
        }, { disabled: !moveDownAllowed }),
        dockControl(doc, 'Move later', 'compose-layer-action', () => {
          const next = composeLayerIdsAfterMove(layers, layer.id, 'up');
          if (next) handlers.onStackOrder?.(next);
        }, { disabled: !moveUpAllowed }),
      );
      orderActions.append(moves);
      actions.append(orderActions);
    } else actions.append(
      dockControl(
        doc,
        'Up',
        'compose-layer-action',
        () => {
          const next = composeLayerIdsAfterMove(layers, layer.id, 'up');
          if (next) handlers.onStackOrder?.(next);
        },
        { disabled: !moveUpAllowed },
      ),
      dockControl(
        doc,
        'Down',
        'compose-layer-action',
        () => {
          const next = composeLayerIdsAfterMove(layers, layer.id, 'down');
          if (next) handlers.onStackOrder?.(next);
        },
        { disabled: !moveDownAllowed },
      ),
    );
    actions.append(
      dockControl(
        doc,
        layer.hidden === true ? 'Show' : 'Hide',
        'compose-layer-action',
        () => handlers.onHidden?.(layer.id, layer.hidden !== true),
        { pressed: layer.hidden === true, ...(handlers.projectId ? { label: (layer.hidden ? 'Show ' : 'Hide ') + layer.name } : {}) },
      ),
      dockControl(
        doc,
        layer.locked === true ? 'Unlock' : 'Lock',
        'compose-layer-action',
        () => handlers.onLocked?.(layer.id, layer.locked !== true),
        { pressed: layer.locked === true, ...(handlers.projectId ? { label: (layer.locked ? 'Unlock ' : 'Lock ') + layer.name } : {}) },
      ),
    );

    row.append(identity, actions);
    li.append(row);
    return li;
  });
  list.replaceChildren(...items);
  return selected;
}