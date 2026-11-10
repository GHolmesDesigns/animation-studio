// @ts-check
// Pure stroke-order edits on an opened scene (decision record 0007).
//
// Each function takes a scene and returns either a new frozen scene or the
// reasons the edit was refused. The input scene is never changed, and a refused
// edit produces no scene at all, so a caller can only ever hold a valid one.
// Draw order and stacking order stay separate: an "object" is a layer, its
// position and stacking come from the layer, and every edit here changes only
// paths and the order they are drawn in.

import { LIMITS, validateManifest } from './handoff-schema.js';

/** A replacement shorter than this (in canvas pixels) would draw as a dot, not a stroke. */
export const MIN_PATH_LENGTH_PX = 2;

/**
 * @typedef {import('./import-prepared-scene.js').Scene} Scene
 * @typedef {import('./import-prepared-scene.js').ScenePath} ScenePath
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {{ ok: true, scene: Scene, changed: boolean } | { ok: false, errors: HandoffError[] }} EditResult
 */

/** @param {string} code @param {string} path @param {string} message @returns {HandoffError} */
const problem = (code, path, message) => ({ code, path, message });
/** @param {HandoffError[]} errors @returns {{ ok: false, errors: HandoffError[] }} */
const refused = (errors) => ({ ok: false, errors: errors.slice(0, 10) });

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepFreeze(value) {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/**
 * Check a scene against the same schema a handoff folder is opened with. An edit
 * can only produce a scene that this accepts.
 * @param {Scene} scene
 * @returns {HandoffError[]}
 */
export function validateScene(scene) {
  return validateManifest({
    schemaVersion: scene.schemaVersion,
    sceneId: scene.id,
    name: scene.name,
    canvas: { width: scene.canvas.width, height: scene.canvas.height },
    colorRoles: { ...scene.colorRoles },
    reference: { file: scene.reference.file },
    layers: scene.layers.map((l) => ({ id: l.id, name: l.name, kind: 'raster', file: l.file, bounds: { ...l.bounds } })),
    paths: scene.paths.map((p) => ({ id: p.id, layerId: p.layerId, type: p.type, pass: p.pass, colorRole: p.colorRole, points: p.points.map((pt) => [pt[0], pt[1]]) })),
    drawOrder: [...scene.drawOrder],
  });
}

/**
 * A new scene with different paths and draw order. Layers, their bounds and
 * stacking, and everything else are carried over unchanged.
 * @param {Scene} scene
 * @param {ReadonlyArray<ScenePath>} paths
 * @param {ReadonlyArray<string>} drawOrder
 * @returns {Scene}
 */
function rebuild(scene, paths, drawOrder) {
  const index = new Map(drawOrder.map((id, i) => [id, i]));
  return deepFreeze({
    ...scene,
    paths: paths.map((p) => ({ ...p, drawIndex: /** @type {number} */ (index.get(p.id)) })),
    drawOrder: [...drawOrder],
  });
}

/** @param {Scene} scene @param {string} layerId @returns {string[]} the object's path ids in draw order */
export function objectPathIds(scene, layerId) {
  const own = new Set(scene.paths.filter((p) => p.layerId === layerId).map((p) => p.id));
  return scene.drawOrder.filter((id) => own.has(id));
}

/** @param {Scene} scene @param {string} layerId */
const objectName = (scene, layerId) => scene.layers.find((l) => l.id === layerId)?.name ?? layerId;

/**
 * Give the paths of one object a new draw order. The paths of other objects keep
 * their places in the scene's draw order; only this object's paths trade slots
 * among themselves, so no other object's drawing is displaced.
 * @param {Scene} scene
 * @param {string} layerId the object (layer) being edited
 * @param {ReadonlyArray<string>} order every path id of that object, in the new draw order
 * @returns {EditResult}
 */
export function reorderObjectPaths(scene, layerId, order) {
  const layer = scene.layers.find((l) => l.id === layerId);
  if (!layer) {
    return refused([problem('edit.unknown-object', '', `This scene has no object "${layerId}". Choose one of: ${scene.layers.map((l) => l.id).join(', ')}.`)]);
  }
  const own = objectPathIds(scene, layerId);
  if (!Array.isArray(order) || order.some((id) => typeof id !== 'string')) {
    return refused([problem('edit.invalid-order', '', `The new order must be a list of the path ids of "${layer.name}": ${own.join(', ')}.`)]);
  }
  const layerOf = new Map(scene.paths.map((p) => [p.id, p.layerId]));
  /** @type {HandoffError[]} */
  const errors = [];
  const given = new Set();
  order.forEach((id, i) => {
    if (!layerOf.has(id)) errors.push(problem('edit.unknown-path', `/${i}`, `"${id}" is not a path in this scene. Use ids from "${layer.name}": ${own.join(', ')}.`));
    else if (layerOf.get(id) !== layerId) errors.push(problem('edit.outside-object', `/${i}`, `"${id}" belongs to "${objectName(scene, /** @type {string} */ (layerOf.get(id)))}", not "${layer.name}". Select that object to reorder its paths; stroke order is edited one object at a time.`));
    else if (given.has(id)) errors.push(problem('edit.duplicate-path', `/${i}`, `"${id}" is listed more than once. List each path of "${layer.name}" exactly once.`));
    given.add(id);
  });
  for (const id of own) {
    if (!given.has(id)) errors.push(problem('edit.missing-path', '', `"${id}" is missing from the new order. List every path of "${layer.name}" exactly once.`));
  }
  if (errors.length > 0) return refused(errors);

  if (order.every((id, i) => id === own[i])) return { ok: true, scene, changed: false };
  const ownSet = new Set(own);
  const next = [...scene.drawOrder];
  let k = 0;
  for (let i = 0; i < next.length; i += 1) if (ownSet.has(next[i])) next[i] = order[k++];
  return finish(scene, scene.paths, next);
}

/**
 * Move one path to a position among the paths of its object (0 is drawn first).
 * @param {Scene} scene
 * @param {string} pathId
 * @param {number} toIndex
 * @returns {EditResult}
 */
export function movePath(scene, pathId, toIndex) {
  const path = scene.paths.find((p) => p.id === pathId);
  if (!path) return refused([unknownPath(scene, pathId)]);
  const own = objectPathIds(scene, path.layerId);
  if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= own.length) {
    return refused([problem('edit.position-out-of-range', '', `Position ${String(toIndex)} is not available: "${objectName(scene, path.layerId)}" has ${own.length} paths, so choose a whole number from 0 (drawn first) to ${own.length - 1} (drawn last).`)]);
  }
  const order = own.filter((id) => id !== pathId);
  order.splice(toIndex, 0, pathId);
  return reorderObjectPaths(scene, path.layerId, order);
}

/**
 * Make a path start from its opposite endpoint. Its place in the draw order,
 * object, pass and color do not change.
 * @param {Scene} scene
 * @param {string} pathId
 * @returns {EditResult}
 */
export function reversePath(scene, pathId) {
  const path = scene.paths.find((p) => p.id === pathId);
  if (!path) return refused([unknownPath(scene, pathId)]);
  const reversed = path.points.map((pt) => /** @type {const} */ ([pt[0], pt[1]])).reverse();
  return finish(scene, scene.paths.map((p) => (p.id === pathId ? { ...p, points: reversed } : p)), scene.drawOrder);
}

/**
 * Substitute an authored path for one the proposal got wrong. The new path takes
 * over the old one's id, object, pass, color and place in the draw order, so it
 * previews exactly where the old one did. It is accepted only when it is a
 * polyline of the same pass and color that stays inside its object's bounds and
 * is long enough to draw; otherwise the existing path is kept untouched.
 * @param {Scene} scene
 * @param {string} pathId the path being replaced
 * @param {unknown} candidate `{ points: [[x, y], ...] }`, optionally with `type`, `pass` and `colorRole` that must match the path being replaced
 * @returns {EditResult}
 */
export function replacePath(scene, pathId, candidate) {
  const path = scene.paths.find((p) => p.id === pathId);
  if (!path) return refused([unknownPath(scene, pathId)]);
  const keep = `The existing path "${pathId}" was kept.`;
  /** @param {string} code @param {string} message */
  const no = (code, message) => refused([problem(code, `/paths/${pathId}`, `${message} ${keep}`)]);

  const c = /** @type {any} */ (candidate);
  if (typeof c !== 'object' || c === null || Array.isArray(c) || !Array.isArray(c.points)) {
    return no('edit.invalid-path', 'A replacement must be an object with a list of points: { points: [[x, y], [x, y], ...] }.');
  }
  if (c.type !== undefined && c.type !== 'polyline') return no('edit.incompatible-type', `A replacement must be a polyline path; "${String(c.type)}" paths cannot be drawn yet. Send straight segments between points.`);
  if (c.pass !== undefined && c.pass !== path.pass) return no('edit.incompatible-pass', `"${pathId}" is an ${path.pass} path, so its replacement must be ${path.pass} too (it was ${JSON.stringify(c.pass)}). Leave the pass out to keep ${path.pass}.`);
  if (c.colorRole !== undefined && c.colorRole !== path.colorRole) return no('edit.incompatible-color', `"${pathId}" uses the color role "${path.colorRole}", so its replacement must use it too (it was ${JSON.stringify(c.colorRole)}). Leave the color role out to keep "${path.colorRole}".`);
  if (c.points.length > LIMITS.pointsPerPath) return no('edit.invalid-path', `The replacement has ${c.points.length} points; at most ${LIMITS.pointsPerPath} are supported. Simplify it.`);

  // Shape and canvas rules come from the same schema a handoff is opened with.
  const points = c.points.map((/** @type {any} */ pt) => (Array.isArray(pt) ? [pt[0], pt[1]] : pt));
  const probe = scene.paths.map((p) => (p.id === pathId ? { ...p, points } : p));
  const geometry = validateScene(/** @type {Scene} */ ({ ...scene, paths: /** @type {any} */ (probe) }));
  if (geometry.length > 0) {
    return no('edit.invalid-path', `${geometry[0].message.replace(/\.$/, '')}. Send at least two [x, y] points with finite numbers, inside the ${scene.canvas.width}×${scene.canvas.height} canvas.`);
  }

  const layer = /** @type {import('./import-prepared-scene.js').SceneLayer} */ (scene.layers.find((l) => l.id === path.layerId));
  const { x, y, width, height } = layer.bounds;
  const outside = points.findIndex((/** @type {number[]} */ pt) => pt[0] < x || pt[0] > x + width || pt[1] < y || pt[1] > y + height);
  if (outside >= 0) {
    return no('edit.outside-object', `Point ${outside} (${points[outside][0]}, ${points[outside][1]}) is outside "${layer.name}", which covers x ${x}–${x + width} and y ${y}–${y + height}. Keep the replacement inside its object.`);
  }

  let length = 0;
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = points[i][1] - points[i - 1][1];
    length += Math.sqrt(dx * dx + dy * dy);
  }
  if (length < MIN_PATH_LENGTH_PX) {
    return no('edit.degenerate-path', `The replacement is only ${length.toFixed(1)} px long, which would draw as a dot. Make it at least ${MIN_PATH_LENGTH_PX} px.`);
  }

  const same = points.length === path.points.length && points.every((/** @type {number[]} */ pt, /** @type {number} */ i) => pt[0] === path.points[i][0] && pt[1] === path.points[i][1]);
  if (same) return { ok: true, scene, changed: false };
  return finish(scene, scene.paths.map((p) => (p.id === pathId ? { ...p, points: points.map((/** @type {number[]} */ pt) => [pt[0], pt[1]]) } : p)), scene.drawOrder);
}

/** @param {Scene} scene @param {string} pathId @returns {HandoffError} */
function unknownPath(scene, pathId) {
  return problem('edit.unknown-path', '', `This scene has no path "${String(pathId)}". Choose one of: ${scene.drawOrder.join(', ')}.`);
}

/**
 * Build the edited scene and prove the schema accepts it before handing it back.
 * @param {Scene} scene @param {ReadonlyArray<ScenePath>} paths @param {ReadonlyArray<string>} drawOrder
 * @returns {EditResult}
 */
function finish(scene, paths, drawOrder) {
  const next = rebuild(scene, paths, drawOrder);
  const errors = validateScene(next);
  if (errors.length > 0) return refused(errors.map((e) => problem('edit.invalid-scene', e.path, `The edit would leave the scene invalid: ${e.message} Nothing was changed.`)));
  return { ok: true, scene: next, changed: true };
}
