// @ts-check
// Compose, Animate, and Deliver on the local studio project page.
// The choice lives in the query string so a reload or a direct link opens
// the same mode. This file does not fetch and does not build a second renderer.

/** @typedef {'compose' | 'animate' | 'deliver'} EditorMode */

/** @type {readonly EditorMode[]} */
export const EDITOR_MODES = ['compose', 'animate', 'deliver'];

/** @type {EditorMode} */
export const DEFAULT_EDITOR_MODE = 'animate';

/**
 * @param {string} value
 * @returns {value is EditorMode}
 */
export function isEditorMode(value) {
  return EDITOR_MODES.includes(/** @type {EditorMode} */ (value));
}

/**
 * Mode token from a path, search string, or bare name.
 * A path with no query contributes nothing.
 * @param {string} input
 */
function modeToken(input) {
  const trimmed = input.trim();
  if (trimmed === '') return '';
  const hashless = trimmed.split('#')[0] ?? '';
  const queryIndex = hashless.indexOf('?');
  const query = queryIndex === -1 ? hashless : hashless.slice(queryIndex + 1);
  if (query.includes('=')) {
    return new URLSearchParams(query).get('mode')?.trim().toLowerCase() ?? '';
  }
  if (query.includes('/')) return '';
  return query.toLowerCase();
}

/**
 * Read the editor mode from a URL, search string, or mode token.
 * Missing and unknown values are Animate.
 * @param {string} input
 * @returns {EditorMode}
 */
export function parseEditorMode(input) {
  const token = modeToken(String(input ?? ''));
  return isEditorMode(token) ? token : DEFAULT_EDITOR_MODE;
}

/**
 * Path and search that reopen this mode. Other query parameters stay.
 * @param {string} href
 * @param {string} mode
 */
export function editorModeHref(href, mode) {
  const selected = isEditorMode(mode) ? mode : DEFAULT_EDITOR_MODE;
  const raw = String(href ?? '');
  const hashIndex = raw.indexOf('#');
  const withoutHash = hashIndex === -1 ? raw : raw.slice(0, hashIndex);
  const queryIndex = withoutHash.indexOf('?');
  const path = queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
  const params = new URLSearchParams(queryIndex === -1 ? '' : withoutHash.slice(queryIndex + 1));
  params.set('mode', selected);
  const search = params.toString();
  return `${path}?${search}`;
}

/**
 * Show one mode panel and mark its tab as current. Other panels stay in the
 * document, so timing fields and an in-flight export are left as they are.
 * @param {{ getElementById: (id: string) => ({ hidden?: boolean, setAttribute: (name: string, value: string) => void, removeAttribute: (name: string) => void } | null) }} doc
 * @param {string} mode
 * @returns {EditorMode}
 */
export function applyEditorMode(doc, mode) {
  const selected = parseEditorMode(mode);
  for (const name of EDITOR_MODES) {
    const panel = doc.getElementById(`mode-panel-${name}`);
    const tab = doc.getElementById(`mode-${name}`);
    if (panel) panel.hidden = name !== selected;
    if (tab) {
      if (name === selected) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
  }
  return selected;
}
