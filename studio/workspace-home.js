// @ts-check
// Pilot workspace home: project cards and a rail of later destinations.
// This file does not fetch. The page lists projects and proposals, then renders them.

/** Rail controls that are not pages. */
export const LATER_RAIL_IDS = Object.freeze([
  'rail-templates',
  'rail-library',
  'rail-brand-kits',
  'rail-settings',
]);

/** Shown beside the disabled New control. Creating a project is a later card. */
export const NEW_PROJECT_UNAVAILABLE = 'Creating a project is not available here yet.';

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
 * @param {{ pathname: string, href: string }} location
 */
export function activateLaterRail(location) {
  return {
    pathname: String(location.pathname),
    href: String(location.href),
    navigated: /** @type {const} */ (false),
  };
}

/** New project does not navigate and does not request a project. */
export function refuseNewProject() {
  return { navigated: /** @type {const} */ (false), requested: /** @type {const} */ (false) };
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
 * Keep New project from navigating or creating anything.
 * @param {any} document
 */
export function bindNewProject(document) {
  const control = document.getElementById('new-project');
  if (!control) return;
  control.disabled = true;
  control.addEventListener('click', (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    refuseNewProject();
  });
}
