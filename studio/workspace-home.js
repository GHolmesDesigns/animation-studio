// @ts-check
// Pilot workspace home: project cards and a rail of later destinations.
// Lists projects and proposals on the page. New project uses injectable hooks;
// this file does not call fetch itself.

import { editorModeHref } from './editor-mode.js';
import { composeSceneHref } from './compose-scenes.js';
import { FRAME_SIZE_OPTIONS, frameSizeValue, parseFrameSizeValue } from './frame-size.js';

/** Rail controls that are not pages. */
export const LATER_RAIL_IDS = Object.freeze([
  'rail-templates',
  'rail-library',
  'rail-brand-kits',
  'rail-settings',
]);

/** Shown beside the New control on home. */
export const NEW_PROJECT_HELPER = 'Creates a blank local project with one empty scene.';

/** Same rule as POST /api/projects folderId validation. */
export const FOLDER_SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;

/**
 * @param {number} sceneCount
 */
export function sceneCountLabel(sceneCount) {
  const count = Number.isInteger(sceneCount) && sceneCount >= 0 ? sceneCount : 0;
  return count === 1 ? '1 scene' : `${count} scenes`;
}

/**
 * Honest chip from narration status. Unknown states get no chip.
 * @param {string | null | undefined} status
 * @returns {string | null}
 */
export function narrationChipLabel(status) {
  if (status === 'present') return 'narration ready';
  if (status === 'missing') return 'narration missing';
  return null;
}

/**
 * @param {string} folderId
 */
export function projectCardHref(folderId) {
  return `/projects/${encodeURIComponent(folderId)}`;
}

/**
 * @param {string} folderId
 */
export function proposalLinkHref(folderId) {
  return `/proposals/${encodeURIComponent(folderId)}`;
}

/**
 * @param {string} folderId
 * @returns {boolean}
 */
export function isFolderSafeId(folderId) {
  return typeof folderId === 'string' && FOLDER_SAFE_ID.test(folderId);
}

/**
 * Derive a folder-safe id from a display name. Returns "" when no safe token remains.
 * @param {string} name
 */
export function slugFolderIdFromName(name) {
  const trimmed = String(name ?? '').trim().toLowerCase();
  if (trimmed === '') return '';
  let slug = trimmed
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
  if (slug === '') return '';
  if (!/^[a-z0-9]/.test(slug)) slug = `p_${slug}`;
  return slug.slice(0, 128);
}

/**
 * @param {string} name
 * @param {string} folderId
 * @param {string} [sizeValue] the frame size choice; the server uses 16:9 without one
 * @returns {{ ok: true, body: { folderId: string, name: string, size?: { width: number, height: number } } } | { ok: false, message: string }}
 */
export function validateNewProjectInput(name, folderId, sizeValue) {
  const trimmedName = String(name ?? '').trim();
  if (trimmedName === '' || trimmedName.length > 200) {
    return { ok: false, message: 'Enter a project name of at most 200 characters.' };
  }
  const id = String(folderId ?? '').trim();
  if (!isFolderSafeId(id)) {
    return {
      ok: false,
      message: 'Project id must start with a letter or number and use only letters, numbers, underscore, dot, or hyphen.',
    };
  }
  if (sizeValue === undefined) return { ok: true, body: { name: trimmedName, folderId: id } };
  const size = parseFrameSizeValue(sizeValue);
  if (size === null) return { ok: false, message: 'Choose one of the five frame sizes.' };
  return { ok: true, body: { name: trimmedName, folderId: id, size } };
}

/**
 * Path and search that open a new project in Compose on its first scene.
 * @param {string} folderId
 * @param {string | null | undefined} sceneId
 */
export function newProjectComposeHref(folderId, sceneId) {
  const path = projectCardHref(folderId);
  const withMode = editorModeHref(path, 'compose');
  return composeSceneHref(withMode, 'compose', sceneId);
}

/**
 * @param {{ pathname: string, href: string }} location
 */
export function activateLaterRail(location) {
  return {
    pathname: String(location.pathname),
    href: String(location.href),
    navigated: /** @type {const} */ (false),
  };
}

/**
 * @param {any} element
 * @param {string | null | undefined} message
 */
export function showHomeNotice(element, message) {
  if (!element) return;
  const text = typeof message === 'string' ? message : '';
  if (text.length === 0) {
    element.hidden = true;
    element.textContent = '';
    return;
  }
  element.hidden = false;
  element.textContent = text;
}

/**
 * @param {any} element
 * @param {string | null | undefined} message
 */
function showInlineError(element, message) {
  if (!element) return;
  const text = typeof message === 'string' ? message : '';
  if (text.length === 0) {
    element.hidden = true;
    element.textContent = '';
    return;
  }
  element.hidden = false;
  element.textContent = text;
}

/**
 * @param {any} document
 * @param {any} list
 * @param {ReadonlyArray<any>} projects
 */
export function renderProjectCards(document, list, projects) {
  list.replaceChildren();
  for (const project of projects ?? []) {
    const item = document.createElement('li');
    if (project?.error) {
      item.className = 'project-card project-card-error';
      const message = typeof project.error.message === 'string'
        ? project.error.message
        : 'Project could not be opened.';
      item.textContent = `${project.folderId}: ${message}`;
      list.append(item);
      continue;
    }
    item.className = 'project-card';
    const href = projectCardHref(String(project.folderId));
    const link = document.createElement('a');
    link.className = 'project-card-link';
    link.href = href;
    if (typeof link.setAttribute === 'function') link.setAttribute('href', href);

    const name = document.createElement('h3');
    name.className = 'project-card-name';
    const label = typeof project.name === 'string' && project.name.length > 0
      ? project.name
      : String(project.folderId);
    name.textContent = label;

    const meta = document.createElement('p');
    meta.className = 'project-card-meta';
    const scenes = document.createElement('span');
    scenes.className = 'project-card-scenes';
    scenes.textContent = sceneCountLabel(project.sceneCount);
    meta.append(scenes);
    const chipLabel = narrationChipLabel(project.narration?.status);
    if (chipLabel) {
      const chip = document.createElement('span');
      chip.className = project.narration.status === 'present'
        ? 'status-chip status-chip-present'
        : 'status-chip';
      chip.textContent = chipLabel;
      meta.append(chip);
    }
    link.append(name, meta);
    item.append(link);
    list.append(item);
  }
}

/**
 * @param {any} document
 * @param {any} list
 * @param {ReadonlyArray<any>} proposals
 */
export function renderProposalLinks(document, list, proposals) {
  list.replaceChildren();
  for (const proposal of proposals ?? []) {
    const item = document.createElement('li');
    if (proposal?.error) {
      item.className = 'error type-body';
      item.textContent = `${proposal.folderId}: ${proposal.error.message}`;
    } else {
      const href = proposalLinkHref(String(proposal.folderId));
      const link = document.createElement('a');
      link.className = 'type-body';
      link.href = href;
      if (typeof link.setAttribute === 'function') link.setAttribute('href', href);
      const status = proposal.approved
        ? 'approved'
        : `${proposal.resolvedCount}/${proposal.regionCount} resolved`;
      link.textContent = `${proposal.folderId} (${status})`;
      item.append(link);
    }
    list.append(item);
  }
}

/**
 * Later destinations do not change the page address.
 * @param {any} document
 * @param {{ pathname: string, href: string }} location
 */
export function bindLaterRail(document, location) {
  for (const id of LATER_RAIL_IDS) {
    const control = document.getElementById(id);
    if (!control) continue;
    control.addEventListener('click', (event) => {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      activateLaterRail(location);
    });
  }
}

/**
 * @typedef {{
 *   createProject: (body: { folderId: string, name: string, size?: { width: number, height: number } }) => Promise<{
 *     ok: boolean,
 *     folderId?: string,
 *     sceneId?: string | null,
 *     message?: string,
 *   }>,
 *   navigateToCompose: (folderId: string, sceneId: string | null | undefined) => void,
 * }} NewProjectHooks
 */

/**
 * Open the new-project dialog, post to create-project, and navigate to Compose.
 * @param {any} document
 * @param {NewProjectHooks} hooks
 */
export function bindNewProject(document, hooks) {
  const control = document.getElementById('new-project');
  const dialog = document.getElementById('new-project-dialog');
  const form = document.getElementById('new-project-form');
  const nameInput = document.getElementById('new-project-name');
  const folderInput = document.getElementById('new-project-folder');
  const sizeInput = document.getElementById('new-project-size');
  const errorBox = document.getElementById('new-project-error');
  const cancelBtn = document.getElementById('new-project-cancel');
  if (!control || !dialog || !form || !nameInput || !folderInput) return;

  /** @type {boolean} */
  let folderEdited = false;
  /** @type {boolean} */
  let saving = false;

  if (typeof control.removeAttribute === 'function') control.removeAttribute('disabled');
  control.disabled = false;

  /** @type {boolean} */
  let syncingFolder = false;

  nameInput.addEventListener('input', () => {
    if (folderEdited) return;
    syncingFolder = true;
    folderInput.value = slugFolderIdFromName(nameInput.value);
    syncingFolder = false;
  });

  folderInput.addEventListener('input', () => {
    if (syncingFolder) return;
    folderEdited = true;
  });

  const openDialog = () => {
    folderEdited = false;
    nameInput.value = '';
    folderInput.value = '';
    if (sizeInput) sizeInput.value = frameSizeValue(FRAME_SIZE_OPTIONS[0]);
    showInlineError(errorBox, '');
    if (typeof dialog.showModal === 'function') dialog.showModal();
  };

  control.addEventListener('click', (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    openDialog();
  });

  cancelBtn?.addEventListener('click', () => {
    if (typeof dialog.close === 'function') dialog.close();
  });

  dialog.addEventListener('cancel', () => {
    showInlineError(errorBox, '');
  });

  form.addEventListener('submit', async (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    if (saving) return;
    const parsed = validateNewProjectInput(nameInput.value, folderInput.value, sizeInput?.value);
    if (!parsed.ok) {
      showInlineError(errorBox, parsed.message);
      return;
    }
    saving = true;
    showInlineError(errorBox, '');
    control.disabled = true;
    const submitBtn = document.getElementById('new-project-submit');
    if (submitBtn) submitBtn.disabled = true;
    try {
      const result = await hooks.createProject(parsed.body);
      if (!result.ok) {
        showInlineError(errorBox, result.message ?? 'Could not create the project.');
        return;
      }
      const folderId = result.folderId ?? parsed.body.folderId;
      const sceneId = result.sceneId ?? null;
      if (typeof dialog.close === 'function') dialog.close();
      hooks.navigateToCompose(folderId, sceneId);
    } finally {
      saving = false;
      control.disabled = false;
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}