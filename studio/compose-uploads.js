// @ts-check
// Compose Uploads tab: choose a layered PSD, list its scene groups, and import
// one group into the selected empty scene (decision 0077 / C124). The session
// keeps the uploaded PSD so a second group does not upload again.

import {
  composeLayersFromScene,
  composeSceneRow,
} from './compose-layers.js';

/**
 * @typedef {{
 *   name: string,
 *   layerCount: number,
 *   numberedLayers: number,
 * }} ComposePsdGroup
 * @typedef {{
 *   uploadId: string,
 *   fileName: string,
 *   bytes: number,
 *   groups: ComposePsdGroup[],
 *   duplicate?: boolean,
 * }} ComposePsdSession
 * @typedef {{
 *   createElement: (tag: string) => any,
 * }} ComposeUploadsDom
 * @typedef {'layers' | 'uploads'} ComposeDockTab
 * @typedef {{
 *   url: string,
 *   headers: Record<string, string>,
 *   body: Blob | ArrayBuffer | Uint8Array,
 *   signal?: AbortSignal,
 *   onProgress?: (ratio: number) => void,
 * }} ComposePsdUploadRequest
 * @typedef {{
 *   ok: boolean,
 *   status: number,
 *   json: () => Promise<any>,
 * }} ComposePsdUploadResponse
 */

export const COMPOSE_DOCK_TAB_LAYERS = 'compose-tab-layers';
export const COMPOSE_DOCK_TAB_UPLOADS = 'compose-tab-uploads';

/**
 * Whether the selected scene has no layers yet.
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 */
export function composeSceneIsEmpty(project, sceneId) {
  const scene = composeSceneRow(project, sceneId);
  return composeLayersFromScene(scene).length === 0;
}

/**
 * Why Import stays disabled for the selected scene. Empty when import is allowed.
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 */
export function composeImportDisabledReason(project, sceneId) {
  const wanted = typeof sceneId === 'string' ? sceneId.trim() : '';
  if (wanted === '') return 'Select a scene before importing a PSD group.';
  if (!composeSceneRow(project, sceneId)) {
    return 'Select a scene before importing a PSD group.';
  }
  if (!composeSceneIsEmpty(project, sceneId)) {
    return 'Import a PSD group into an empty scene. This scene already has layers.';
  }
  return '';
}

/**
 * @param {unknown} body
 * @param {string} fallback
 */
export function composeUploadErrorMessage(body, fallback = 'The PSD upload was refused.') {
  const record = /** @type {{ errors?: Array<{ message?: string }> }} */ (body);
  const message = record?.errors?.[0]?.message;
  return typeof message === 'string' && message.length > 0 ? message : fallback;
}

/**
 * Visible status for the Uploads panel. Empty clears it.
 * @param {{ textContent?: string, hidden?: boolean } | null | undefined} status
 * @param {string} text
 */
export function setComposeUploadStatus(status, text) {
  if (!status) return;
  const message = String(text ?? '');
  status.textContent = message;
  status.hidden = message === '';
}

/**
 * Progress label for a 0–1 upload ratio.
 * @param {number} ratio
 */
export function composeUploadProgressLabel(ratio) {
  if (!Number.isFinite(ratio) || ratio <= 0) return 'Uploading PSD…';
  const percent = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  return `Uploading PSD… ${percent}%`;
}

/**
 * One-line summary for a PSD group row.
 * @param {ComposePsdGroup} group
 */
export function composeGroupSummaryLabel(group) {
  const name = typeof group?.name === 'string' ? group.name : '';
  const layers = Number.isInteger(group?.layerCount) ? group.layerCount : 0;
  const numbered = Number.isInteger(group?.numberedLayers) ? group.numberedLayers : 0;
  const layerWord = layers === 1 ? 'layer' : 'layers';
  const numberedWord = numbered === 1 ? 'numbered layer' : 'numbered layers';
  return `${name} · ${layers} ${layerWord} · ${numbered} ${numberedWord}`;
}

/**
 * Normalize groups from an upload response.
 * @param {unknown} groups
 * @returns {ComposePsdGroup[]}
 */
export function normalizeComposePsdGroups(groups) {
  if (!Array.isArray(groups)) return [];
  /** @type {ComposePsdGroup[]} */
  const rows = [];
  for (const row of groups) {
    if (!row || typeof row !== 'object') continue;
    const name = typeof row.name === 'string' ? row.name : '';
    if (name === '') continue;
    rows.push({
      name,
      layerCount: Number.isInteger(row.layerCount) ? row.layerCount : 0,
      numberedLayers: Number.isInteger(row.numberedLayers) ? row.numberedLayers : 0,
    });
  }
  return rows;
}

/**
 * Build a session record from a successful upload response.
 * @param {Record<string, any>} body
 * @param {string} fileName
 * @returns {ComposePsdSession | null}
 */
export function composePsdSessionFromUpload(body, fileName) {
  const uploadId = typeof body?.uploadId === 'string' ? body.uploadId.trim() : '';
  if (uploadId === '' || body?.ok !== true) return null;
  const groups = normalizeComposePsdGroups(body.groups);
  return {
    uploadId,
    fileName: String(fileName ?? '').trim() || 'upload.psd',
    bytes: Number.isFinite(body.bytes) ? Number(body.bytes) : 0,
    groups,
    duplicate: body.duplicate === true,
  };
}

/**
 * Default browser upload that reports progress and honors abort.
 * @param {ComposePsdUploadRequest} request
 * @returns {Promise<ComposePsdUploadResponse>}
 */
export function xhrComposePsdUpload(request) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', request.url);
    for (const [name, value] of Object.entries(request.headers)) {
      xhr.setRequestHeader(name, value);
    }
    xhr.responseType = 'text';
    xhr.upload.onprogress = (event) => {
      if (!request.onProgress) return;
      if (event.lengthComputable && event.total > 0) {
        request.onProgress(event.loaded / event.total);
      } else if (event.loaded > 0) {
        request.onProgress(0);
      }
    };
    xhr.onload = () => {
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        async json() {
          try {
            return JSON.parse(String(xhr.responseText ?? ''));
          } catch {
            return null;
          }
        },
      });
    };
    xhr.onerror = () => {
      reject(new Error('The PSD upload could not reach the studio.'));
    };
    xhr.onabort = () => {
      const error = /** @type {Error & { code?: string }} */ (new Error('Upload cancelled.'));
      error.code = 'upload.cancelled';
      reject(error);
    };
    if (request.signal) {
      if (request.signal.aborted) {
        xhr.abort();
        return;
      }
      request.signal.addEventListener(
        'abort',
        () => {
          xhr.abort();
        },
        { once: true },
      );
    }
    xhr.send(/** @type {any} */ (request.body));
  });
}

/**
 * POST a PSD as application/octet-stream and return the group list.
 * @param {(request: ComposePsdUploadRequest) => Promise<ComposePsdUploadResponse>} uploadImpl
 * @param {string} projectId
 * @param {Blob | ArrayBuffer | Uint8Array} body
 * @param {string} fileName
 * @param {{
 *   signal?: AbortSignal,
 *   onProgress?: (ratio: number) => void,
 * }} [options]
 * @returns {Promise<
 *   | { ok: true, session: ComposePsdSession, status: number }
 *   | { ok: false, message: string, cancelled?: boolean, projectUnchanged: true }
 * >}
 */
export async function uploadComposePsd(uploadImpl, projectId, body, fileName, options = {}) {
  /** @type {ComposePsdUploadResponse} */
  let response;
  try {
    response = await uploadImpl({
      url: `/api/projects/${encodeURIComponent(projectId)}/uploads/psd`,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/octet-stream',
      },
      body,
      signal: options.signal,
      onProgress: options.onProgress,
    });
  } catch (error) {
    const err = /** @type {Error & { code?: string }} */ (error);
    if (err.code === 'upload.cancelled' || options.signal?.aborted) {
      return {
        ok: false,
        cancelled: true,
        projectUnchanged: true,
        message: 'Upload cancelled.',
      };
    }
    return {
      ok: false,
      projectUnchanged: true,
      message: err instanceof Error ? err.message : 'The PSD upload was refused.',
    };
  }

  /** @type {any} */
  let payload;
  try {
    payload = await response.json();
  } catch {
    return {
      ok: false,
      projectUnchanged: true,
      message: 'The PSD upload was refused.',
    };
  }

  if (!response.ok || payload?.ok !== true) {
    return {
      ok: false,
      projectUnchanged: true,
      message: composeUploadErrorMessage(payload),
    };
  }

  const session = composePsdSessionFromUpload(payload, fileName);
  if (!session) {
    return {
      ok: false,
      projectUnchanged: true,
      message: 'The PSD upload was refused.',
    };
  }
  return { ok: true, session, status: response.status };
}

/**
 * POST one PSD group import and return the updated project summary on success.
 * @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @param {string} projectId
 * @param {{ sceneId: string, uploadId: string, group: string }} body
 * @param {Record<string, any> | null | undefined} project
 */
export async function postComposePsdImport(fetchImpl, projectId, body, project) {
  /** @type {Response} */
  let response;
  /** @type {any} */
  let payload;
  try {
    response = await fetchImpl(
      `/api/projects/${encodeURIComponent(projectId)}/scenes/scene-import-psd`,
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
        message: 'The PSD import was refused.',
        project,
      };
    }
    payload = await response.json();
  } catch (error) {
    return {
      ok: /** @type {const} */ (false),
      posted: true,
      message: error instanceof Error ? error.message : 'The PSD import was refused.',
      project,
    };
  }
  if (!response.ok || payload?.ok !== true || !payload.project) {
    return {
      ok: /** @type {const} */ (false),
      posted: true,
      message: composeUploadErrorMessage(payload, 'The PSD import was refused.'),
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
 * Show Layers or Uploads and mark the matching dock tab.
 * @param {any} document
 * @param {ComposeDockTab} tab
 */
export function activateComposeDockTab(document, tab) {
  const layersTab = document.getElementById(COMPOSE_DOCK_TAB_LAYERS);
  const uploadsTab = document.getElementById(COMPOSE_DOCK_TAB_UPLOADS);
  const layersPanel = document.getElementById('compose-layers-panel');
  const uploadsPanel = document.getElementById('compose-uploads-panel');
  const showUploads = tab === 'uploads';

  if (layersTab) {
    if (showUploads) layersTab.removeAttribute('aria-current');
    else layersTab.setAttribute('aria-current', 'true');
  }
  if (uploadsTab) {
    if (showUploads) uploadsTab.setAttribute('aria-current', 'true');
    else uploadsTab.removeAttribute('aria-current');
  }
  if (layersPanel) layersPanel.hidden = showUploads;
  if (uploadsPanel) uploadsPanel.hidden = !showUploads;
  return { tab, navigated: /** @type {const} */ (false) };
}

/**
 * Bind Layers and Uploads dock tabs. Assets, Text, and AI stay on the Later binder.
 * @param {any} document
 * @param {(tab: ComposeDockTab) => void} [onChange]
 */
export function bindComposeDockTabs(document, onChange) {
  const layers = document.getElementById(COMPOSE_DOCK_TAB_LAYERS);
  const uploads = document.getElementById(COMPOSE_DOCK_TAB_UPLOADS);
  layers?.addEventListener('click', (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    activateComposeDockTab(document, 'layers');
    onChange?.('layers');
  });
  uploads?.addEventListener('click', (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    activateComposeDockTab(document, 'uploads');
    onChange?.('uploads');
  });
}

/**
 * @param {ComposeUploadsDom} doc
 * @param {string} label
 * @param {string} className
 * @param {() => void} onClick
 * @param {{ disabled?: boolean, describedBy?: string, id?: string }} [options]
 */
function actionButton(doc, label, className, onClick, options = {}) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.setAttribute('aria-label', label);
  if (options.id) button.id = options.id;
  if (options.disabled === true) button.disabled = true;
  if (options.describedBy) button.setAttribute('aria-describedby', options.describedBy);
  button.addEventListener('click', () => {
    if (button.disabled) return;
    onClick();
  });
  return button;
}

/**
 * Render the uploaded PSD session and its importable groups.
 * @param {ComposeUploadsDom} doc
 * @param {{ replaceChildren: (...nodes: any[]) => void }} list
 * @param {{ hidden?: boolean, textContent?: string } | null | undefined} sessionLabel
 * @param {ComposePsdSession | null | undefined} session
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 * @param {{
 *   busy?: boolean,
 *   onImport?: (groupName: string) => void,
 * }} [handlers]
 */
export function renderComposeUploadGroups(
  doc,
  list,
  sessionLabel,
  session,
  project,
  sceneId,
  handlers = {},
) {
  if (!session || !Array.isArray(session.groups) || session.groups.length === 0) {
    list.replaceChildren();
    if (sessionLabel) {
      sessionLabel.hidden = true;
      sessionLabel.textContent = '';
    }
    return;
  }

  if (sessionLabel) {
    sessionLabel.hidden = false;
    sessionLabel.textContent = `Uploaded ${session.fileName} (${session.groups.length} groups). Import another scene without uploading again.`;
  }

  const disabledReason = composeImportDisabledReason(project, sceneId);
  const reasonId = 'compose-uploads-import-reason';
  const busy = handlers.busy === true;

  /** @type {any[]} */
  const items = session.groups.map((group, index) => {
    const li = doc.createElement('li');
    li.className = 'compose-uploads-group-item';
    const row = doc.createElement('div');
    row.className = 'compose-uploads-group-row';

    const summary = doc.createElement('p');
    summary.className = 'compose-uploads-group-summary type-body';
    summary.textContent = composeGroupSummaryLabel(group);

    const actions = doc.createElement('div');
    actions.className = 'compose-uploads-group-actions';
    actions.append(
      actionButton(
        doc,
        `Import ${group.name}`,
        'compose-uploads-import',
        () => handlers.onImport?.(group.name),
        {
          disabled: busy || disabledReason !== '',
          describedBy: disabledReason !== '' ? reasonId : undefined,
          id: index === 0 ? 'compose-uploads-import-first' : undefined,
        },
      ),
    );

    row.append(summary, actions);
    li.append(row);
    return li;
  });

  if (disabledReason !== '') {
    const reason = doc.createElement('li');
    reason.className = 'compose-uploads-import-reason-item';
    const note = doc.createElement('p');
    note.id = reasonId;
    note.className = 'type-caption compose-uploads-import-reason';
    note.textContent = disabledReason;
    reason.append(note);
    items.push(reason);
  }

  list.replaceChildren(...items);
}
