// @ts-check
// Read-only Compose selection facts from the project summary already on the page.
// Scene name and length, and the selected layer name, are text only.
// This file does not fetch and does not write the project.

import { composeLayersFromScene, composeSceneRow } from './compose-layers.js';
import { TICKS_PER_FRAME } from './scene-timing.js';

/** Ticks per second at 30 fps with 20 ticks per frame. */
const TICKS_PER_SECOND = TICKS_PER_FRAME * 30;

/**
 * @typedef {{
 *   sceneName: string | null,
 *   length: string | null,
 *   layerName: string | null,
 *   layerSize: string | null,
 * }} ComposeSelectionFacts
 * @typedef {{
 *   createElement: (tag: string) => any,
 * }} ComposeDom
 */

/**
 * Length label from the scene's stored durationTicks.
 * Prefer whole seconds when ticks divide evenly, otherwise whole frames,
 * matching how the summary already stores length. Never invents a second duration.
 * @param {unknown} durationTicks
 * @returns {string | null}
 */
export function formatComposeSceneLength(durationTicks) {
  if (!Number.isInteger(durationTicks) || /** @type {number} */ (durationTicks) < 0) {
    return null;
  }
  const ticks = /** @type {number} */ (durationTicks);
  if (ticks % TICKS_PER_SECOND === 0) {
    return `${ticks / TICKS_PER_SECOND} s`;
  }
  if (ticks % TICKS_PER_FRAME === 0) {
    return `${ticks / TICKS_PER_FRAME} frames`;
  }
  return `${ticks} ticks`;
}

/**
 * Read-only facts for the Compose selection from the open project summary.
 * A layer id that is missing or belongs to another scene yields no layer name.
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 * @param {string | null | undefined} layerId
 * @returns {ComposeSelectionFacts}
 */
/**
 * @param {unknown} bounds
 * @returns {string | null}
 */
function formatLayerSize(bounds) {
  if (!bounds || typeof bounds !== 'object') return null;
  const row = /** @type {{ width?: unknown, height?: unknown }} */ (bounds);
  if (!Number.isFinite(row.width) || !Number.isFinite(row.height)) return null;
  const width = /** @type {number} */ (row.width);
  const height = /** @type {number} */ (row.height);
  if (width <= 0 || height <= 0) return null;
  return `${Math.round(width)} × ${Math.round(height)} px`;
}

export function composeSelectionFacts(project, sceneId, layerId) {
  const scene = composeSceneRow(project, sceneId);
  if (!scene) {
    return { sceneName: null, length: null, layerName: null, layerSize: null };
  }
  const sceneName = typeof scene.name === 'string' && scene.name.trim() !== ''
    ? scene.name.trim()
    : (typeof scene.id === 'string' ? scene.id : null);
  const length = formatComposeSceneLength(scene.durationTicks);
  const layers = composeLayersFromScene(scene);
  const wanted = typeof layerId === 'string' ? layerId.trim() : '';
  const layer = wanted === ''
    ? null
    : layers.find((row) => row.id === wanted) ?? null;
  const rawLayers = Array.isArray(scene.layers) ? scene.layers : [];
  const rawLayer = wanted === ''
    ? null
    : rawLayers.find((row) => row && typeof row === 'object' && row.id === wanted) ?? null;
  return {
    sceneName,
    length,
    layerName: layer ? layer.name : null,
    layerSize: layer ? formatLayerSize(rawLayer?.bounds) : null,
  };
}

/**
 * @param {ComposeDom} doc
 * @param {string} label
 * @param {string} value
 * @param {string} valueId
 */
function factRow(doc, label, value, valueId) {
  const row = doc.createElement('p');
  row.className = 'compose-fact';
  const name = doc.createElement('span');
  name.className = 'compose-fact-label';
  name.textContent = label;
  const text = doc.createElement('span');
  text.className = 'compose-fact-value';
  text.id = valueId;
  text.textContent = value;
  row.append(name, text);
  return row;
}

/**
 * Render read-only selection facts. Never creates editable form controls.
 * @param {ComposeDom} doc
 * @param {{ replaceChildren: (...nodes: any[]) => void, hidden?: boolean }} root
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 * @param {string | null | undefined} layerId
 * @returns {ComposeSelectionFacts}
 */
export function renderComposeFacts(doc, root, project, sceneId, layerId) {
  const facts = composeSelectionFacts(project, sceneId, layerId);

  if (facts.sceneName === null) {
    root.replaceChildren();
    root.hidden = true;
    return facts;
  }

  root.hidden = false;
  const heading = doc.createElement('h2');
  heading.id = 'compose-facts-heading';
  heading.className = 'type-heading';
  heading.textContent = 'Selection';

  const sceneBlock = doc.createElement('section');
  sceneBlock.setAttribute('aria-label', 'Scene facts');
  sceneBlock.append(
    factRow(doc, 'Name', facts.sceneName, 'compose-fact-scene-name'),
    factRow(
      doc,
      'Length',
      facts.length ?? '',
      'compose-fact-scene-length',
    ),
  );

  const layerBlock = doc.createElement('section');
  layerBlock.setAttribute('aria-label', 'Layer facts');
  if (facts.layerName !== null) {
    layerBlock.append(
      factRow(doc, 'Layer', facts.layerName, 'compose-fact-layer-name'),
    );
    if (facts.layerSize !== null) {
      layerBlock.append(
        factRow(doc, 'Size', facts.layerSize, 'compose-fact-layer-size'),
      );
    }
  }

  root.replaceChildren(heading, sceneBlock, layerBlock);
  return facts;
}
