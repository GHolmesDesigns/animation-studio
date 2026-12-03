// @ts-check
// Compose scene list from the project summary on the page. Selecting a scene is
// local UI state. Add, duplicate, delete, and reorder use the studio scene API.

/**
 * @typedef {{ id: string, name: string, order?: number }} ComposeScene
 * @typedef {{
 *   createElement: (tag: string) => any,
 *   getElementById?: (id: string) => any,
 *   activeElement?: any,
 *   body?: { append?: (...nodes: any[]) => void },
 * }} ComposeDom
 * @typedef {'scene-add' | 'scene-duplicate' | 'scene-delete' | 'scene-reorder'} ComposeSceneAction
 * @typedef {{
 *   sceneId: string,
 *   name: string,
 *   title: string,
 *   detail: string,
 *   layerCount: number,
 *   hasWordAnchor: boolean,
 * }} ComposeSceneDeletePrompt
 */

/** @type {WeakMap<object, { onConfirm: () => void, returnFocus: any }>} */
const pendingSceneDelete = new WeakMap();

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
 * Scene ids after moving one row up or down in project order.
 * @param {ComposeScene[]} scenes
 * @param {string} sceneId
 * @param {'up' | 'down'} direction
 * @returns {string[] | null}
 */
export function composeSceneIdsAfterMove(scenes, sceneId, direction) {
  if (!Array.isArray(scenes) || scenes.length < 2) return null;
  const index = scenes.findIndex((scene) => scene.id === sceneId);
  if (index < 0) return null;
  const neighborIndex = direction === 'up' ? index - 1 : index + 1;
  if (neighborIndex < 0 || neighborIndex >= scenes.length) return null;
  const ids = scenes.map((row) => row.id);
  const next = [...ids];
  next[index] = ids[neighborIndex];
  next[neighborIndex] = ids[index];
  return next;
}

/**
 * Whether a scene row may move in the given direction.
 * @param {ComposeScene[]} scenes
 * @param {string} sceneId
 * @param {'up' | 'down'} direction
 */
export function composeSceneMoveAllowed(scenes, sceneId, direction) {
  return composeSceneIdsAfterMove(scenes, sceneId, direction) !== null;
}

/**
 * New scene id after add when only one scene was added.
 * @param {Record<string, any> | null | undefined} before
 * @param {Record<string, any> | null | undefined} after
 * @returns {string | null}
 */
export function composeSceneIdAfterAdd(before, after) {
  const beforeIds = new Set(composeScenesFromSummary(before).map((scene) => scene.id));
  const added = composeScenesFromSummary(after).filter((scene) => !beforeIds.has(scene.id));
  if (added.length === 0) return null;
  return added[added.length - 1]?.id ?? null;
}

/**
 * New scene id after duplicate when only one scene was added.
 * @param {Record<string, any> | null | undefined} before
 * @param {Record<string, any> | null | undefined} after
 * @param {string} sourceId
 * @returns {string | null}
 */
export function composeSceneIdAfterDuplicate(before, after, sourceId) {
  const beforeIds = new Set(composeScenesFromSummary(before).map((scene) => scene.id));
  const added = composeScenesFromSummary(after).filter((scene) => !beforeIds.has(scene.id));
  if (added.length === 1) return added[0].id;
  const afterScenes = composeScenesFromSummary(after);
  const sourceIndex = afterScenes.findIndex((scene) => scene.id === sourceId);
  if (sourceIndex >= 0 && sourceIndex + 1 < afterScenes.length) {
    const candidate = afterScenes[sourceIndex + 1].id;
    if (!beforeIds.has(candidate)) return candidate;
  }
  return added[0]?.id ?? null;
}

/**
 * @param {unknown} body
 */
export function composeSceneErrorMessage(body) {
  const record = /** @type {{ errors?: Array<{ message?: string }> }} */ (body);
  const message = record?.errors?.[0]?.message;
  return typeof message === 'string' && message.length > 0
    ? message
    : 'The scene change was refused.';
}

/**
 * POST one Compose scene write and return the updated project summary on success.
 * @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @param {string} projectId
 * @param {ComposeSceneAction} action
 * @param {Record<string, unknown>} body
 * @param {Record<string, any> | null | undefined} project
 */
export async function postComposeSceneWrite(fetchImpl, projectId, action, body, project) {
  /** @type {Response} */
  let response;
  /** @type {any} */
  let payload;
  try {
    response = await fetchImpl(
      `/api/projects/${encodeURIComponent(projectId)}/scenes/${action}`,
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
        message: 'The scene change was refused.',
        project,
      };
    }
    payload = await response.json();
  } catch (error) {
    return {
      ok: /** @type {const} */ (false),
      posted: true,
      message: error instanceof Error ? error.message : 'The scene change was refused.',
      project,
    };
  }
  if (!response.ok || payload?.ok !== true || !payload.project) {
    return {
      ok: /** @type {const} */ (false),
      posted: true,
      message: composeSceneErrorMessage(payload),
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
 * Visible status for the scene list. Empty clears it.
 * @param {{ textContent?: string, hidden?: boolean } | null | undefined} status
 * @param {string} text
 */
export function setComposeSceneStatus(status, text) {
  if (!status) return;
  const message = String(text ?? '');
  status.textContent = message;
  status.hidden = message === '';
}

/**
 * Facts the delete dialog shows before anything is removed.
 * Layer count comes from the scene summary. A word anchor is an object cue
 * whose anchor stores a narration word index.
 * @param {Record<string, any> | null | undefined} project
 * @param {{ id: string, name: string }} scene
 * @returns {ComposeSceneDeletePrompt}
 */
export function composeSceneDeletePrompt(project, scene) {
  const rows = Array.isArray(project?.scenes) ? project.scenes : [];
  const full = rows.find((row) => row && row.id === scene.id) ?? scene;
  const layerCount = Array.isArray(full.layers)
    ? full.layers.length
    : (Array.isArray(full.layerIds) ? full.layerIds.length : 0);
  const cues = Array.isArray(full.objectCues) ? full.objectCues : [];
  const hasWordAnchor = cues.some((cue) => Number.isInteger(cue?.anchor?.wordIndex));
  const name = typeof scene.name === 'string' && scene.name.trim() !== '' ? scene.name.trim() : scene.id;
  const layerLabel = layerCount === 1 ? '1 layer' : `${layerCount} layers`;
  const anchorLabel = hasWordAnchor
    ? 'An object in this scene holds a word anchor.'
    : 'No object in this scene holds a word anchor.';
  return {
    sceneId: scene.id,
    name,
    title: `Delete ${name}?`,
    detail: `${name} has ${layerLabel}. ${anchorLabel}`,
    layerCount,
    hasWordAnchor,
  };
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
 * Buttons and fields inside a dialog, in tree order.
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
 * @param {any} dialog
 */
function dialogIsOpen(dialog) {
  if (!dialog) return false;
  if (dialog.open === true) return true;
  return typeof dialog.getAttribute === 'function' && dialog.getAttribute('open') !== null;
}

/**
 * @param {any} dialog
 */
function closeSceneDeleteDialog(dialog) {
  if (!dialogIsOpen(dialog)) return;
  if (typeof dialog.close === 'function') {
    dialog.close();
    return;
  }
  if (typeof dialog.removeAttribute === 'function') dialog.removeAttribute('open');
  dialog.open = false;
}

/**
 * @param {ComposeDom} doc
 * @param {boolean} confirmed
 */
function finishSceneDeleteDialog(doc, confirmed) {
  const dialog = doc.getElementById?.('compose-scene-delete-dialog');
  if (!dialog) return;
  const pending = pendingSceneDelete.get(dialog);
  if (!pending) return;
  pendingSceneDelete.delete(dialog);
  closeSceneDeleteDialog(dialog);
  if (pending.returnFocus && typeof pending.returnFocus.focus === 'function') {
    pending.returnFocus.focus();
  }
  if (confirmed) pending.onConfirm();
}

/**
 * Build the confirm dialog once. The page copy in index.html is reused when present.
 * @param {ComposeDom} doc
 */
function ensureSceneDeleteDialog(doc) {
  let dialog = doc.getElementById?.('compose-scene-delete-dialog') ?? null;
  if (!dialog) {
    dialog = doc.createElement('dialog');
    dialog.id = 'compose-scene-delete-dialog';
    dialog.className = 'compose-scene-delete-dialog';
    dialog.setAttribute('aria-labelledby', 'compose-scene-delete-title');
    dialog.setAttribute('aria-describedby', 'compose-scene-delete-detail');
    dialog.setAttribute('aria-modal', 'true');
    const title = doc.createElement('h2');
    title.id = 'compose-scene-delete-title';
    title.className = 'type-heading';
    title.textContent = 'Delete scene?';
    const detail = doc.createElement('p');
    detail.id = 'compose-scene-delete-detail';
    detail.className = 'type-body';
    const actions = doc.createElement('div');
    actions.className = 'compose-scene-delete-actions';
    const cancel = doc.createElement('button');
    cancel.type = 'button';
    cancel.id = 'compose-scene-delete-cancel';
    cancel.className = 'control';
    cancel.textContent = 'Cancel';
    const confirm = doc.createElement('button');
    confirm.type = 'button';
    confirm.id = 'compose-scene-delete-confirm';
    confirm.className = 'control';
    confirm.textContent = 'Delete';
    actions.append(cancel, confirm);
    dialog.append(title, detail, actions);
    if (typeof doc.body?.append === 'function') doc.body.append(dialog);
  }
  if (dialog.getAttribute('data-scene-delete-bound') === 'true') return dialog;
  const cancelBtn = doc.getElementById?.('compose-scene-delete-cancel');
  const confirmBtn = doc.getElementById?.('compose-scene-delete-confirm');
  cancelBtn?.addEventListener('click', () => {
    finishSceneDeleteDialog(doc, false);
  });
  confirmBtn?.addEventListener('click', () => {
    finishSceneDeleteDialog(doc, true);
  });
  dialog.addEventListener('keydown', (event) => {
    if (!pendingSceneDelete.has(dialog)) return;
    const key = event?.key;
    if (key === 'Escape') {
      event.preventDefault?.();
      event.stopPropagation?.();
      finishSceneDeleteDialog(doc, false);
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
    finishSceneDeleteDialog(doc, false);
  });
  dialog.setAttribute('data-scene-delete-bound', 'true');
  return dialog;
}

/**
 * Ask before deleting. Cancel, Escape, and dismissing the dialog do not call onConfirm.
 * Focus starts on Cancel and returns to the scene row when the dialog closes.
 * @param {ComposeDom} doc
 * @param {ComposeSceneDeletePrompt} prompt
 * @param {any} returnFocus
 * @param {() => void} onConfirm
 */
export function openComposeSceneDeleteDialog(doc, prompt, returnFocus, onConfirm) {
  const dialog = ensureSceneDeleteDialog(doc);
  const title = doc.getElementById?.('compose-scene-delete-title');
  const detail = doc.getElementById?.('compose-scene-delete-detail');
  const cancelBtn = doc.getElementById?.('compose-scene-delete-cancel');
  if (title) title.textContent = prompt.title;
  if (detail) detail.textContent = prompt.detail;
  pendingSceneDelete.set(dialog, {
    onConfirm: typeof onConfirm === 'function' ? onConfirm : () => {},
    returnFocus,
  });
  if (typeof dialog.showModal === 'function' && dialog.open !== true) dialog.showModal();
  else if (typeof dialog.setAttribute === 'function') {
    dialog.setAttribute('open', '');
    dialog.open = true;
  }
  if (cancelBtn && typeof cancelBtn.focus === 'function') cancelBtn.focus();
  return dialog;
}

/**
 * Move focus to a scene row, or to the list when that row is gone.
 * @param {{ querySelector?: (selector: string) => any, focus?: () => void } | null | undefined} list
 * @param {string | null | undefined} sceneId
 */
export function focusComposeSceneRow(list, sceneId) {
  if (!list) return null;
  const id = typeof sceneId === 'string' ? sceneId.trim() : '';
  let row = null;
  if (id !== '' && typeof list.querySelector === 'function' && /^[A-Za-z0-9_-]+$/.test(id)) {
    row = list.querySelector(`:scope > .compose-scene-item[data-scene-id="${id}"]`);
  }
  const target = row ?? list;
  if (typeof target.focus === 'function') target.focus();
  return target;
}

/**
 * @param {ComposeDom} doc
 * @param {string} label
 * @param {string} className
 * @param {() => void} onClick
 * @param {{ disabled?: boolean }} [options]
 */
function sceneActionButton(doc, label, className, onClick, options = {}) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.setAttribute('aria-label', label);
  if (options.disabled === true) button.disabled = true;
  button.addEventListener('click', () => {
    onClick();
  });
  return button;
}

/**
 * Render the Compose scene list from the open project summary.
 * Choosing a scene calls onSelect only. Add, duplicate, and reorder call the
 * matching write handlers when present. Delete opens a confirm dialog first;
 * onDelete runs only after the animator confirms.
 * @param {ComposeDom} doc
 * @param {{ replaceChildren: (...nodes: any[]) => void }} list
 * @param {{ hidden?: boolean, textContent?: string } | null | undefined} empty
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} selectedSceneId
 * @param {{
 *   onSelect?: (sceneId: string) => void,
 *   onAdd?: () => void,
 *   onDuplicate?: (sceneId: string) => void,
 *   onDelete?: (sceneId: string) => void,
 *   onReorder?: (sceneIds: string[]) => void,
 * }} [handlers]
 * @returns {string | null} resolved selection
 */
export function renderComposeSceneList(doc, list, empty, project, selectedSceneId, handlers = {}) {
  const scenes = composeScenesFromSummary(project);
  const selected = resolveComposeSceneId(scenes, selectedSceneId);
  const canDelete = scenes.length > 1;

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
    li.className = 'compose-scene-item';
    li.tabIndex = -1;
    li.setAttribute('data-scene-id', scene.id);
    const row = doc.createElement('div');
    row.className = 'compose-scene-row';

    const select = doc.createElement('button');
    select.type = 'button';
    select.className = 'compose-scene-button';
    select.textContent = scene.name;
    select.setAttribute('data-scene-id', scene.id);
    select.setAttribute('aria-label', `Select scene ${scene.name}`);
    if (scene.id === selected) select.setAttribute('aria-current', 'true');
    select.addEventListener('click', () => {
      handlers.onSelect?.(scene.id);
    });

    const actions = doc.createElement('div');
    actions.className = 'compose-scene-actions';
    const moveUpAllowed = composeSceneMoveAllowed(scenes, scene.id, 'up');
    const moveDownAllowed = composeSceneMoveAllowed(scenes, scene.id, 'down');
    const deleteButton = sceneActionButton(
      doc,
      'Delete',
      'compose-scene-action',
      () => {
        if (deleteButton.disabled) return;
        openComposeSceneDeleteDialog(
          doc,
          composeSceneDeletePrompt(project, scene),
          li,
          () => {
            handlers.onDelete?.(scene.id);
          },
        );
      },
      { disabled: !canDelete },
    );
    actions.append(
      sceneActionButton(
        doc,
        'Up',
        'compose-scene-action',
        () => {
          const next = composeSceneIdsAfterMove(scenes, scene.id, 'up');
          if (next) handlers.onReorder?.(next);
        },
        { disabled: !moveUpAllowed },
      ),
      sceneActionButton(
        doc,
        'Down',
        'compose-scene-action',
        () => {
          const next = composeSceneIdsAfterMove(scenes, scene.id, 'down');
          if (next) handlers.onReorder?.(next);
        },
        { disabled: !moveDownAllowed },
      ),
      sceneActionButton(
        doc,
        'Duplicate',
        'compose-scene-action',
        () => handlers.onDuplicate?.(scene.id),
      ),
      deleteButton,
    );

    row.append(select, actions);
    li.append(row);
    return li;
  });
  list.replaceChildren(...items);
  return selected;
}