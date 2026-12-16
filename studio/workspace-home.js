// @ts-check
// Pilot workspace home: project cards and a rail of later destinations.
// Lists projects and proposals on the page. New project uses injectable hooks;
// this file does not call fetch itself.

import { editorModeHref } from './editor-mode.js';
import { composeSceneHref } from './compose-scenes.js';
import { formatClock } from './time.js';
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

/** @param {string | null | undefined} value */
export function homeDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** @param {any} document @param {any} list @param {ReadonlyArray<any>} projects */
export function renderProjectCards(document, list, projects) {
  list.replaceChildren();
  const sorted = [...(projects ?? [])].sort((a, b) =>
    String(b.modifiedAt ?? '').localeCompare(String(a.modifiedAt ?? '')) ||
    String(a.folderId).localeCompare(String(b.folderId)));
  for (const project of sorted) {
    const item = document.createElement('li');
    item.className = 'project-card';
    if (project?.error) {
      item.className += ' project-card-error';
      const title = document.createElement('h3');
      title.className = 'project-card-name';
      title.textContent = String(project.folderId);
      const reason = document.createElement('p');
      reason.textContent = project.error.message || 'Project could not be opened.';
      const link = document.createElement('a');
      link.className = 'project-card-link';
      link.href = projectCardHref(String(project.folderId));
      link.setAttribute('href', link.href);
      link.append(title, reason);
      item.append(link);
      list.append(item);
      continue;
    }
    const link = document.createElement('a');
    link.className = 'project-card-link';
    const href = projectCardHref(String(project.folderId));
    link.href = href;
    link.setAttribute('href', href);
    const picture = document.createElement('div');
    picture.className = 'project-card-picture';
    picture.setAttribute('aria-hidden', 'true');
    const fallback = document.createElement('span');
    fallback.className = 'project-picture-fallback';
    fallback.textContent = 'Picture unavailable';
    picture.append(fallback);
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.className = 'project-card-image';
    image.addEventListener('load', () => { fallback.hidden = true; });
    image.addEventListener('error', () => { image.hidden = true; fallback.hidden = false; });
    image.src = href.replace('/projects/', '/api/projects/') + '/thumbnail';
    picture.append(image);
    const name = document.createElement('h3');
    name.className = 'project-card-name';
    name.textContent = typeof project.name === 'string' && project.name ? project.name : String(project.folderId);
    const meta = document.createElement('p');
    meta.className = 'project-card-meta';
    const scenes = document.createElement('span');
    scenes.className = 'project-card-scenes';
    scenes.textContent = sceneCountLabel(project.sceneCount);
    const length = document.createElement('span');
    length.textContent = formatClock(project.durationTicks ?? 0);
    const date = document.createElement('span');
    date.textContent = 'Changed ' + homeDate(project.modifiedAt);
    meta.append(scenes, length, date);
    const chip = document.createElement('span');
    chip.className = 'status-chip' + (project.state === 'Ready to export' ? ' status-chip-present' : '');
    chip.textContent = project.state ?? (project.narration?.status === 'missing' ? 'Needs narration' : 'Needs matching');
    meta.append(chip);
    link.append(picture, name, meta);
    item.append(link);
    list.append(item);
  }
}

/** @param {number} bytes */
export function homeFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return 'Size unavailable';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

/** @param {any} document @param {any} list @param {ReadonlyArray<any>} exports */
export function renderRecentExports(document, list, exports) {
  list.replaceChildren();
  for (const entry of (exports ?? []).slice(0, 4)) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'recent-export-link';
    link.href = projectCardHref(String(entry.folderId));
    link.setAttribute('href', link.href);
    const name = document.createElement('strong');
    name.textContent = String(entry.name);
    const detail = document.createElement('span');
    detail.textContent = homeFileSize(entry.sizeBytes) + ' · ' + formatClock(entry.durationTicks) + ' · ' + homeDate(entry.exportedAt);
    link.append(name, detail);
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