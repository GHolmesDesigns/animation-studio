// @ts-check
// Compose layer stack, visibility, and lock edits (decision 0076).

import { SUPPORTED_SCHEMA_VERSION } from '../scene/handoff-schema.js';
import { reviseProjectScene } from './io.js';

/**
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {import('../scene/import-prepared-scene.js').SceneLayer} SceneLayer
 * @typedef {import('../scene/timeline.js').Timeline} Timeline
 * @typedef {import('./io.js').Project} Project
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 */

/** @param {ProjectError[]} errors @returns {{ ok: false, errors: ProjectError[] }} */
const failed = (errors) => ({ ok: false, errors });

/**
 * @param {Project} project
 * @param {string} sceneId
 * @returns {{ ok: true, scene: Scene, index: number } | { ok: false, errors: ProjectError[] }}
 */
function sceneEntry(project, sceneId) {
  const index = project.scenes.findIndex((s) => s.scene.id === sceneId);
  if (index < 0) {
    return failed([{ code: 'scene.unknown', path: '/scenes', message: `This project has no scene "${sceneId}".` }]);
  }
  return { ok: true, scene: project.scenes[index].scene, index };
}

/**
 * @param {ReadonlyArray<SceneLayer>} layers
 * @param {string} layerId
 * @returns {{ ok: true, layer: SceneLayer } | { ok: false, errors: ProjectError[] }}
 */
function findLayer(layers, layerId) {
  const layer = layers.find((l) => l.id === layerId);
  if (!layer) {
    return failed([{ code: 'layer.unknown', path: '/layerId', message: `This scene has no layer "${layerId}".` }]);
  }
  return { ok: true, layer };
}

/**
 * Layer ids suppressed in preview and export because the animator hid them.
 * @param {Scene} scene
 * @returns {ReadonlyArray<string>}
 */
export function composeHiddenLayerIds(scene) {
  return scene.layers.filter((l) => l.hidden === true).map((l) => l.id);
}

/**
 * @param {Timeline} timeline
 * @param {Scene} scene
 * @returns {Timeline}
 */
export function withTimelineComposeHidden(timeline, scene) {
  const composeHidden = composeHiddenLayerIds(scene);
  if (composeHidden.length === 0) {
    if (timeline.composeHidden === undefined) return timeline;
    const { composeHidden: _drop, ...rest } = timeline;
    return /** @type {Timeline} */ (rest);
  }
  return { ...timeline, composeHidden: Object.freeze(composeHidden) };
}

/**
 * @param {Scene} scene
 * @param {ReadonlyArray<SceneLayer>} layers
 * @returns {Scene}
 */
function withLayers(scene, layers) {
  return {
    ...scene,
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    layers: Object.freeze(layers.map((layer, stackIndex) => Object.freeze({ ...layer, stackIndex }))),
  };
}

/**
 * Reorder the scene layer stack. Locked layers must keep their stack index.
 * @param {Project} project
 * @param {string} sceneId
 * @param {ReadonlyArray<string>} layerIds bottom-to-top stack order
 */
export function setSceneLayerStack(project, sceneId, layerIds) {
  const entry = sceneEntry(project, sceneId);
  if (!entry.ok) return entry;
  const { scene } = entry;
  const byId = new Map(scene.layers.map((l) => [l.id, l]));
  if (layerIds.length !== scene.layers.length) {
    return failed([{
      code: 'layer.invalid-order',
      path: '/layerIds',
      message: `layerIds must list every layer once (${scene.layers.length} expected).`,
    }]);
  }
  /** @type {Set<string>} */
  const seen = new Set();
  for (let i = 0; i < layerIds.length; i += 1) {
    const id = layerIds[i];
    if (typeof id !== 'string' || !byId.has(id)) {
      return failed([{
        code: 'layer.unknown',
        path: `/layerIds/${i}`,
        message: `layerIds[${i}] is not a layer in this scene.`,
      }]);
    }
    if (seen.has(id)) {
      return failed([{
        code: 'layer.invalid-order',
        path: `/layerIds/${i}`,
        message: `Layer "${id}" appears more than once in layerIds.`,
      }]);
    }
    seen.add(id);
  }
  for (const layer of scene.layers) {
    const nextIndex = layerIds.indexOf(layer.id);
    if (layer.locked === true && nextIndex !== layer.stackIndex) {
      return failed([{
        code: 'layer.locked',
        path: '/layerIds',
        message: `Layer "${layer.name}" is locked and cannot be reordered.`,
      }]);
    }
  }
  /** @type {SceneLayer[]} */
  const layers = layerIds.map((id) => /** @type {SceneLayer} */ (byId.get(id)));
  return reviseProjectScene(project, sceneId, withLayers(scene, layers));
}

/**
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {boolean} hidden
 */
export function setLayerHidden(project, sceneId, layerId, hidden) {
  const entry = sceneEntry(project, sceneId);
  if (!entry.ok) return entry;
  const found = findLayer(entry.scene.layers, layerId);
  if (!found.ok) return found;
  const layers = entry.scene.layers.map((layer) => (
    layer.id === layerId ? { ...layer, hidden } : layer
  ));
  return reviseProjectScene(project, sceneId, withLayers(entry.scene, layers));
}

/**
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {boolean} locked
 */
export function setLayerLocked(project, sceneId, layerId, locked) {
  const entry = sceneEntry(project, sceneId);
  if (!entry.ok) return entry;
  const found = findLayer(entry.scene.layers, layerId);
  if (!found.ok) return found;
  const layers = entry.scene.layers.map((layer) => (
    layer.id === layerId ? { ...layer, locked } : layer
  ));
  return reviseProjectScene(project, sceneId, withLayers(entry.scene, layers));
}