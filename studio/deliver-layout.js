// @ts-check
import { formatLength, TICKS_PER_SECOND } from './time.js';
// Deliver preflight, output matrix, and export-queue result.
// This file does not fetch. Later rows are text. The existing export
// button is the only control that can start an export, and it is passed in.

/**
 * @typedef {'present' | 'missing' | 'ready' | 'later'} PreflightState
 * @typedef {{
 *   id: string,
 *   label: string,
 *   state: PreflightState,
 *   detail: string,
 * }} PreflightItem
 * @typedef {'today' | 'later'} OutputState
 * @typedef {{
 *   format: string,
 *   resolution: string,
 *   language: string,
 *   state: OutputState,
 * }} OutputRow
 * @typedef {{
 *   path: string,
 *   durationSec: number,
 *   frameCount: number,
 *   fileSize: number,
 *   folder: string,
 *   folderUrl: string,
 * }} ExportArtifact
 * @typedef {{
 *   createElement: (tag: string) => any,
 *   createTextNode: (text: string) => any,
 * }} DeliverDom
 * @typedef {{ onOpenFolder?: (folder: string) => void }} ExportResultActions
 */

/** Every export is 30 frames a second. */
export const EXPORT_FPS = 30;

/** An OutputRow resolution that is shown as the open project's size and frame rate. */
export const PROJECT_RESOLUTION = 'project';

/**
 * The open project's size and frame rate, for example "1350×1080, 30 fps".
 * Before a project is open there is no size to name.
 * @param {{ width?: unknown, height?: unknown } | null | undefined} size
 */
export function outputResolutionText(size) {
  const width = Number(size?.width);
  const height = Number(size?.height);
  return width > 0 && height > 0
    ? `${width}×${height}, ${EXPORT_FPS} fps`
    : `Project size, ${EXPORT_FPS} fps`;
}

/** Pilot output matrix. Language stays English. Only MP4 at the project's size is today. */
export const OUTPUT_ROWS = /** @type {readonly OutputRow[]} */ ([
  { format: 'MP4', resolution: PROJECT_RESOLUTION, language: 'English', state: 'today' },
  { format: 'MP4', resolution: '4K', language: 'English', state: 'later' },
  { format: 'Other', resolution: PROJECT_RESOLUTION, language: 'English', state: 'later' },
  { format: 'MP4', resolution: 'Multi-aspect', language: 'English', state: 'later' },
]);

/**
 * Narration chip from a studio project summary. Anything other than
 * status "present" is missing, including a summary that has no narration.
 * @param {Record<string, any> | null | undefined} project
 * @returns {'present' | 'missing'}
 */
export function narrationPreflightState(project) {
  return project?.narration?.status === 'present' ? 'present' : 'missing';
}

/**
 * Preflight lines the pilot can already know. The project's own size is ready
 * because that is what this page encodes. 4K and multi-aspect are Later.
 * @param {Record<string, any> | null | undefined} project
 * @returns {PreflightItem[]}
 */
export function preflightItems(project) {
  const narration = narrationPreflightState(project);
  const music = project?.music?.status === 'present' ? project.music : null;
  const hand = project?.hand;
  const handItem = hand?.status === 'set'
    ? { id: 'hand', label: 'Hand', state: /** @type {const} */ ('present'), detail: `In use: ${hand.id}` }
    : hand?.status === 'refused'
      ? { id: 'hand', label: 'Hand', state: /** @type {const} */ ('missing'), detail: `Refused. ${hand.message}` }
      : {
        id: 'hand',
        label: 'Hand',
        state: /** @type {const} */ ('missing'),
        detail: 'None set; the placeholder marker will be used',
      };
  return [
    {
      id: 'narration',
      label: 'Narration',
      state: narration,
      detail: narration === 'present' ? 'Present' : 'Missing',
    },
    {
      id: 'music',
      label: 'Music',
      state: music ? 'present' : 'missing',
      detail: music ? `${music.file.split('/').pop() ?? 'Music track'} · ${music.gainDb} dB` : 'Missing',
    },
    handItem,
    {
      id: 'frame-project',
      label: `${outputResolutionText(project?.size)} frame`,
      state: 'ready',
      detail: 'Ready',
    },
    {
      id: 'frame-4k',
      label: '4K frame',
      state: 'later',
      detail: 'Later',
    },
    {
      id: 'multi-aspect',
      label: 'Multi-aspect',
      state: 'later',
      detail: 'Later',
    },
  ];
}

/**
 * @param {DeliverDom} doc
 * @param {{ replaceChildren: (...nodes: any[]) => void }} list
 * @param {Record<string, any> | null | undefined} project
 */
export function renderPreflight(doc, list, project) {
  const items = preflightItems(project).map((item) => {
    const li = doc.createElement('li');
    li.className = 'preflight-item';
    const name = doc.createElement('span');
    name.textContent = item.label;
    const chip = doc.createElement('span');
    chip.className = item.state === 'present' || item.state === 'ready'
      ? 'chip chip-ready'
      : 'chip';
    chip.textContent = item.detail;
    chip.setAttribute('data-preflight', item.id);
    chip.setAttribute('data-state', item.state);
    li.append(name, chip);
    return li;
  });
  list.replaceChildren(...items);
}

/**
 * Fill the output table. The passed export control is placed only on the
 * MP4 row at the project's size. Later rows are text and get no control.
 * @param {DeliverDom} doc
 * @param {{ replaceChildren: (...nodes: any[]) => void }} tbody
 * @param {any} [exportControl]
 * @param {{ width?: unknown, height?: unknown } | null} [size] the open project's size
 */
export function renderOutputMatrix(doc, tbody, exportControl, size) {
  const rows = OUTPUT_ROWS.map((row) => {
    const tr = doc.createElement('tr');
    tr.setAttribute('data-format', row.format);
    tr.setAttribute('data-resolution', row.resolution);
    tr.setAttribute('data-state', row.state);
    const resolution = row.resolution === PROJECT_RESOLUTION ? outputResolutionText(size) : row.resolution;
    for (const text of [row.format, resolution, row.language]) {
      const cell = doc.createElement('td');
      cell.textContent = text;
      tr.append(cell);
    }
    const state = doc.createElement('td');
    if (row.state === 'today') {
      const wrap = doc.createElement('span');
      wrap.className = 'output-state';
      const label = doc.createElement('span');
      label.className = 'type-label';
      label.textContent = 'Today';
      wrap.append(label);
      if (exportControl) wrap.append(exportControl);
      state.append(wrap);
    } else {
      state.textContent = 'Later';
    }
    tr.append(state);
    return tr;
  });
  tbody.replaceChildren(...rows);
}

/**
 * Queue artifact for a finished export. A result that is not ok, including
 * a cancel, leaves the container empty so no artifact path is invented.
 * @param {DeliverDom} doc
 * @param {{ hidden: boolean, replaceChildren: (...nodes: any[]) => void, append: (...nodes: any[]) => void }} container
 * @param {{ ok?: boolean, cancelled?: boolean, artifact?: Partial<ExportArtifact> | null }} result
 * @param {ExportResultActions} [actions]
 */
export function renderExportQueueResult(doc, container, result, actions = {}) {
  container.replaceChildren();
  const artifact = result?.ok === true ? result.artifact : null;
  if (!artifact || typeof artifact.path !== 'string' || artifact.path.length === 0) {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  const durationSec = typeof artifact.durationSec === 'number' ? artifact.durationSec : 0;
  const lines = [
    `Output: ${artifact.path}`,
    `Length: ${formatLength(durationSec * TICKS_PER_SECOND)}`,
    `File size: ${artifact.fileSize} bytes`,
  ];
  for (const line of lines) {
    const p = doc.createElement('p');
    p.textContent = line;
    container.append(p);
  }
  const open = doc.createElement('button');
  open.type = 'button';
  open.className = 'control';
  open.textContent = 'Open folder';
  const folder = typeof artifact.folder === 'string' ? artifact.folder : '';
  open.addEventListener('click', () => {
    actions.onOpenFolder?.(folder);
  });
  const fileLink = doc.createElement('a');
  fileLink.href = typeof artifact.folderUrl === 'string' ? artifact.folderUrl : '';
  fileLink.textContent = 'Folder link';
  fileLink.className = 'type-label';
  const linkWrap = doc.createElement('p');
  linkWrap.append(open, doc.createTextNode(' '), fileLink);
  container.append(linkWrap);
}
