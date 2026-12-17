// @ts-check
// Compose scene strip and shared single-item reordering controls.
import { composeScenesFromSummary, resolveComposeSceneId, composeSceneDeletePrompt, openComposeSceneDeleteDialog } from './compose-scenes.js';
import { TICKS_PER_SECOND } from './time.js';

/** @param {string[]} ids @param {string} source @param {string} destination */
export function reorderComposeItem(ids, source, destination) {
  const from = ids.indexOf(source);
  const to = ids.indexOf(destination);
  if (from < 0 || to < 0 || from === to) return null;
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, source);
  return next;
}

/** Seconds are shown even for long scenes. @param {unknown} ticks */
export function composeSeconds(ticks) {
  if (typeof ticks !== 'number' || !Number.isFinite(ticks) || ticks < 0) return '0 s';
  return (Math.round(ticks * 100 / TICKS_PER_SECOND) / 100) + ' s';
}

/** @type {WeakMap<object, Map<string, HTMLImageElement>>} */
const thumbnails = new WeakMap();

/** Reuse loaded pictures while selecting within the same saved summary.
 * @param {Document} doc @param {object} project @param {string} url @param {string} className */
export function composeThumbnailImage(doc, project, url, className) {
  let images = thumbnails.get(project);
  if (!images) { images = new Map(); thumbnails.set(project, images); }
  let image = images.get(url);
  if (!image) {
    image = doc.createElement('img');
    image.className = className;
    image.alt = '';
    image.loading = 'lazy';
    image.draggable = false;
    image.src = url;
    images.set(url, image);
  }
  return image;
}

/** @param {string} projectId @param {string} sceneId */
export function composeSceneThumbnail(projectId, sceneId) {
  return '/api/projects/' + encodeURIComponent(projectId) + '/thumbnail?scene=' + encodeURIComponent(sceneId);
}

/** @param {string} projectId @param {string} sceneId @param {string} layerId */
export function composeLayerThumbnail(projectId, sceneId, layerId) {
  return '/api/projects/' + encodeURIComponent(projectId) + '/layer-thumbnail?scene=' +
    encodeURIComponent(sceneId) + '&layer=' + encodeURIComponent(layerId);
}

/** @param {Document} doc @param {HTMLElement} item @param {string} id
 * @param {() => string[]} getIds @param {(ids: string[], source: string) => void} onReorder */
export function bindComposeReorder(doc, item, id, getIds, onReorder) {
  item.draggable = true;
  item.addEventListener('dragstart', (event) => {
    if (!event.dataTransfer) return;
    event.dataTransfer.setData('application/x-studio-compose-' + item.dataset.reorderKind, id);
    event.dataTransfer.effectAllowed = 'move';
  });
  item.addEventListener('dragover', (event) => {
    if (!event.dataTransfer?.types.includes('application/x-studio-compose-' + item.dataset.reorderKind)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  });
  item.addEventListener('drop', (event) => {
    const source = event.dataTransfer?.getData('application/x-studio-compose-' + item.dataset.reorderKind);
    if (!source) return;
    event.preventDefault();
    const next = reorderComposeItem(getIds(), source, id);
    if (next) onReorder(next, source);
  });
}

/** @param {Document} doc @param {string} text @param {() => void} action @param {boolean} [disabled] */
function menuButton(doc, text, action, disabled = false) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'compose-menu-action';
  button.textContent = text;
  button.disabled = disabled;
  button.addEventListener('click', action);
  return button;
}

/** @param {Document} doc @param {HTMLElement} list @param {HTMLElement | null} empty
 * @param {Record<string, any> | null} project @param {string | null} selectedId
 * @param {{projectId: string | null, onSelect: (id: string) => void,
 * onReorder: (ids: string[], source: string) => void, onDuplicate: (id: string) => void,
 * onDelete: (id: string) => void, onTrace: () => void, menuRoot: HTMLElement | null, traceDisabled?: boolean, traceReason?: string}} handlers */
export function renderComposeSceneStrip(doc, list, empty, project, selectedId, handlers) {
  const scenes = composeScenesFromSummary(project);
  const selected = resolveComposeSceneId(scenes, selectedId);
  if (empty) {
    empty.hidden = scenes.length > 0;
    empty.textContent = scenes.length ? '' : 'Add a scene to begin.';
  }
  handlers.menuRoot?.replaceChildren();
  const ids = scenes.map((scene) => scene.id);
  const items = scenes.map((scene, index) => {
    const li = doc.createElement('li');
    li.className = 'compose-scene-item';
    li.tabIndex = -1;
    li.dataset.sceneId = scene.id;
    li.dataset.reorderKind = 'scene';
    bindComposeReorder(doc, li, scene.id, () => ids, handlers.onReorder);
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'compose-scene-button';
    button.dataset.sceneId = scene.id;
    button.setAttribute('aria-label', 'Select scene ' + scene.name + ', ' + composeSeconds(project?.scenes?.[index]?.durationTicks));
    if (scene.id === selected) button.setAttribute('aria-current', 'true');
    if (handlers.projectId) {
      if (project) button.append(composeThumbnailImage(doc, project,
        composeSceneThumbnail(handlers.projectId, scene.id), 'compose-scene-thumbnail'));
    }
    const name = doc.createElement('span');
    name.className = 'compose-scene-name';
    name.textContent = scene.name;
    const length = doc.createElement('span');
    length.className = 'compose-scene-length';
    const row = project?.scenes?.find((/** @type {any} */ s) => s.id === scene.id);
    length.textContent = composeSeconds(row?.durationTicks);
    button.setAttribute('aria-label', 'Select scene ' + scene.name + ', ' + length.textContent);
    button.append(name, length);
    button.addEventListener('click', () => handlers.onSelect(scene.id));
    li.append(button);
    if (scene.id === selected) {
      const menu = doc.createElement('details');
      menu.className = 'compose-scene-menu';
      const summary = doc.createElement('summary');
      summary.textContent = 'Scene actions';
      menu.append(summary);
      const actions = doc.createElement('div');
      actions.className = 'compose-menu-actions';
      actions.append(
        menuButton(doc, 'Move earlier', () => { const next = reorderComposeItem(ids, scene.id, ids[index - 1]); if (next) handlers.onReorder(next, scene.id); }, index === 0),
        menuButton(doc, 'Move later', () => { const next = reorderComposeItem(ids, scene.id, ids[index + 1]); if (next) handlers.onReorder(next, scene.id); }, index === scenes.length - 1),
        menuButton(doc, 'Duplicate', () => handlers.onDuplicate(scene.id)),
        menuButton(doc, 'Trace', handlers.onTrace, handlers.traceDisabled === true),
        menuButton(doc, 'Delete', () => openComposeSceneDeleteDialog(doc, composeSceneDeletePrompt(project, scene), summary, () => handlers.onDelete(scene.id)), scenes.length < 2),
      );
      if (handlers.traceReason) {
        const reason = doc.createElement('p');
        reason.className = 'compose-menu-reason';
        reason.textContent = handlers.traceReason;
        actions.append(reason);
        actions.children[3]?.setAttribute('aria-describedby', 'compose-menu-trace-reason');
        reason.id = 'compose-menu-trace-reason';
      }
      menu.append(actions);
      handlers.menuRoot?.append(menu);
    }
    return li;
  });
  list.replaceChildren(...items);
  return selected;
}
