// @ts-check
// Compose scene list from the project summary on the page. Selecting a scene is
// local UI state. Add, duplicate, delete, and reorder use the studio scene API.

/**
 * @typedef {{ id: string, name: string, order?: number }} ComposeScene
 * @typedef {{
 *   createElement: (tag: string) => any,
 * }} ComposeDom
 * @typedef {'scene-add' | 'scene-duplicate' | 'scene-delete' | 'scene-reorder'} ComposeSceneAction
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
 * Choosing a scene calls onSelect only. Add, duplicate, delete, and reorder
 * call the matching write handlers when present.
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
      sceneActionButton(
        doc,
        'Delete',
        'compose-scene-action',
        () => handlers.onDelete?.(scene.id),
        { disabled: !canDelete },
      ),
    );

    row.append(select, actions);
    li.append(row);
    return li;
  });
  list.replaceChildren(...items);
  return selected;
}