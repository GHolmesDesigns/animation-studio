// @ts-check
// Compose layer stack, visibility, lock, and transform edits (decisions 0076, 0079).

import { SUPPORTED_SCHEMA_VERSION } from '../scene/handoff-schema.js';
import {
  computeTransformMatrix,
  isIdentityTransform,
  normalizeLayerTransform,
  normalizeRotationDeg,
} from '../scene/layer-transform.js';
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
 * @param {import('./project-schema.js').SceneApproval} approval
 * @param {Scene} scene
 */
function syncApprovedPaths(approval, scene) {
  if (approval.status !== 'approved') return approval;
  const byId = new Map(scene.paths.map((path) => [path.id, path]));
  return {
    ...approval,
    paths: approval.paths.map((path) => {
      const current = byId.get(path.id);
      if (!current) return path;
      return {
        ...path,
        points: current.points.map((pt) => /** @type {const} */ ([pt[0], pt[1]])),
      };
    }),
  };
}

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

/**
 * @param {Scene} scene
 * @param {{ x: number, y: number, width: number, height: number }} bounds
 * @param {ReadonlyArray<import('../scene/import-prepared-scene.js').ScenePath>} paths
 * @returns {ProjectError[]}
 */
function translationErrors(scene, bounds, paths) {
  const { width, height } = scene.canvas;
  /** @type {ProjectError[]} */
  const errors = [];
  if (bounds.x < 0 || bounds.y < 0 || bounds.x + bounds.width > width || bounds.y + bounds.height > height) {
    errors.push({
      code: 'layer.out-of-bounds',
      path: '/offset',
      message: 'Translated layer bounds do not fit inside the scene canvas.',
    });
  }
  for (const path of paths) {
    for (let i = 0; i < path.points.length; i += 1) {
      const [x, y] = path.points[i];
      if (x < 0 || x > width || y < 0 || y > height) {
        errors.push({
          code: 'path.out-of-bounds',
          path: '/offset',
          message: `Path "${path.id}" point ${i} lies outside the ${width}×${height} canvas after translation.`,
        });
        return errors;
      }
    }
  }
  return errors;
}

/**
 * Move one layer by an absolute pixel offset. Bounds and that layer's paths shift
 * together; locked layers refuse.
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {number} offsetX
 * @param {number} offsetY
 */
export function setLayerTranslate(project, sceneId, layerId, offsetX, offsetY) {
  if (!Number.isInteger(offsetX) || !Number.isInteger(offsetY)) {
    return failed([{
      code: 'body.invalid',
      path: '/offset',
      message: 'offsetX and offsetY must be integers.',
    }]);
  }
  const entry = sceneEntry(project, sceneId);
  if (!entry.ok) return entry;
  const found = findLayer(entry.scene.layers, layerId);
  if (!found.ok) return found;
  const { layer } = found;
  if (layer.locked === true) {
    return failed([{
      code: 'layer.locked',
      path: '/layerId',
      message: `Layer "${layer.name}" is locked and cannot be translated.`,
    }]);
  }
  const prevX = layer.offsetX ?? 0;
  const prevY = layer.offsetY ?? 0;
  const dx = offsetX - prevX;
  const dy = offsetY - prevY;
  if (dx === 0 && dy === 0) {
    return reviseProjectScene(project, sceneId, entry.scene);
  }
  const bounds = {
    ...layer.bounds,
    x: layer.bounds.x + dx,
    y: layer.bounds.y + dy,
  };
  const paths = entry.scene.paths.map((path) => (
    path.layerId === layerId
      ? { ...path, points: path.points.map((pt) => /** @type {const} */ ([pt[0] + dx, pt[1] + dy])) }
      : path
  ));
  const placementErrors = translationErrors(entry.scene, bounds, paths.filter((p) => p.layerId === layerId));
  if (placementErrors.length > 0) return failed(placementErrors);
  const layers = entry.scene.layers.map((row) => (
    row.id === layerId ? { ...row, bounds, offsetX, offsetY } : row
  ));
  const nextScene = withLayers({ ...entry.scene, paths }, layers);
  const row = project.scenes[entry.index];
  const approval = syncApprovedPaths(row.approval, nextScene);
  return reviseProjectScene(project, sceneId, nextScene, approval);
}

/**
 * @param {SceneLayer} layer
 * @param {Partial<import('../scene/layer-transform.js').LayerTransform>} patch
 * @returns {SceneLayer}
 */
function withLayerTransform(layer, patch) {
  const current = normalizeLayerTransform(layer.transform);
  const scaleX = patch.scaleX ?? current.scaleX;
  const scaleY = patch.scaleY ?? current.scaleY;
  const rotationDeg = patch.rotationDeg ?? current.rotationDeg;
  const next = normalizeLayerTransform({
    opacity: patch.opacity ?? current.opacity,
    flipX: patch.flipX ?? current.flipX,
    flipY: patch.flipY ?? current.flipY,
    scaleX,
    scaleY,
    rotationDeg,
    matrix: computeTransformMatrix(scaleX, scaleY, rotationDeg),
  });
  if (isIdentityTransform(next)) {
    if (layer.transform === undefined) return layer;
    const { transform: _drop, ...rest } = layer;
    return /** @type {SceneLayer} */ (rest);
  }
  return { ...layer, transform: next };
}

/**
 * Set a layer's opacity percent (0–100). Locked layers refuse.
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {number} opacity
 */
export function setLayerOpacity(project, sceneId, layerId, opacity) {
  if (!Number.isInteger(opacity) || opacity < 0 || opacity > 100) {
    return failed([{
      code: 'body.invalid',
      path: '/opacity',
      message: 'opacity must be an integer from 0 to 100.',
    }]);
  }
  const entry = sceneEntry(project, sceneId);
  if (!entry.ok) return entry;
  const found = findLayer(entry.scene.layers, layerId);
  if (!found.ok) return found;
  if (found.layer.locked === true) {
    return failed([{
      code: 'layer.locked',
      path: '/layerId',
      message: `Layer "${found.layer.name}" is locked and cannot change opacity.`,
    }]);
  }
  const layers = entry.scene.layers.map((row) => (
    row.id === layerId ? withLayerTransform(row, { opacity }) : row
  ));
  return reviseProjectScene(project, sceneId, withLayers(entry.scene, layers));
}

/**
 * Set a layer's horizontal and vertical flip. Locked layers refuse.
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {boolean} flipX
 * @param {boolean} flipY
 */
export function setLayerFlip(project, sceneId, layerId, flipX, flipY) {
  if (typeof flipX !== 'boolean' || typeof flipY !== 'boolean') {
    return failed([{
      code: 'body.invalid',
      path: '/flip',
      message: 'flipX and flipY must be booleans.',
    }]);
  }
  const entry = sceneEntry(project, sceneId);
  if (!entry.ok) return entry;
  const found = findLayer(entry.scene.layers, layerId);
  if (!found.ok) return found;
  if (found.layer.locked === true) {
    return failed([{
      code: 'layer.locked',
      path: '/layerId',
      message: `Layer "${found.layer.name}" is locked and cannot be flipped.`,
    }]);
  }
  const layers = entry.scene.layers.map((row) => (
    row.id === layerId ? withLayerTransform(row, { flipX, flipY }) : row
  ));
  return reviseProjectScene(project, sceneId, withLayers(entry.scene, layers));
}

/**
 * Set a layer's scale and rotation about its centre. Locked layers refuse.
 * Scale is 0.1–10. Rotation input is −360–360 and is stored normalized to
 * (−180, 180]; the 2×2 matrix is computed here so renderFrame never uses trig.
 * @param {Project} project
 * @param {string} sceneId
 * @param {string} layerId
 * @param {number} scaleX
 * @param {number} scaleY
 * @param {number} rotationDeg
 */
export function setLayerScaleRotate(project, sceneId, layerId, scaleX, scaleY, rotationDeg) {
  if (typeof scaleX !== 'number' || !Number.isFinite(scaleX) || scaleX < 0.1 || scaleX > 10) {
    return failed([{
      code: 'body.invalid',
      path: '/scaleX',
      message: 'scaleX must be a finite number from 0.1 to 10.',
    }]);
  }
  if (typeof scaleY !== 'number' || !Number.isFinite(scaleY) || scaleY < 0.1 || scaleY > 10) {
    return failed([{
      code: 'body.invalid',
      path: '/scaleY',
      message: 'scaleY must be a finite number from 0.1 to 10.',
    }]);
  }
  if (typeof rotationDeg !== 'number' || !Number.isFinite(rotationDeg)
    || rotationDeg < -360 || rotationDeg > 360) {
    return failed([{
      code: 'body.invalid',
      path: '/rotationDeg',
      message: 'rotationDeg must be a finite number from -360 to 360.',
    }]);
  }
  const entry = sceneEntry(project, sceneId);
  if (!entry.ok) return entry;
  const found = findLayer(entry.scene.layers, layerId);
  if (!found.ok) return found;
  if (found.layer.locked === true) {
    return failed([{
      code: 'layer.locked',
      path: '/layerId',
      message: `Layer "${found.layer.name}" is locked and cannot be scaled or rotated.`,
    }]);
  }
  const layers = entry.scene.layers.map((row) => (
    row.id === layerId
      ? withLayerTransform(row, {
        scaleX,
        scaleY,
        rotationDeg: normalizeRotationDeg(rotationDeg),
      })
      : row
  ));
  return reviseProjectScene(project, sceneId, withLayers(entry.scene, layers));
}