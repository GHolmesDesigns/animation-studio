// @ts-check
import {
  movePath, objectPathIds, reorderObjectPaths, replacePath, reversePath, validateScene,
} from './stroke-edit.js';

/**
 * @typedef {import('./import-prepared-scene.js').Scene} Scene
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {{ ok: true, scene: Scene, revision: number, changed: boolean } | { ok: false, errors: HandoffError[] }} EditOutcome
 */

/**
 * Holds the scene being corrected, the object (layer) the animator has selected,
 * and the last edit that was refused. Stroke order is edited one selected object
 * at a time. Every accepted edit swaps in a new, fully validated scene; a refused
 * edit changes nothing, so `scene` is always the last valid state.
 *
 * `scene` and `lineage` are what a `ScenePlayer` needs, so the preview of an
 * edited scene is simply `new ScenePlayer(editor)`.
 */
export class StrokeEditor {
  /** @type {Scene} */
  #original;
  /** @type {Scene} */
  #scene;
  /** @type {string | null} */
  #selected = null;
  #revision = 0;
  /** @type {{ operation: string, errors: HandoffError[] } | null} */
  #notice = null;

  /** @param {Scene} scene */
  constructor(scene) {
    this.#original = scene;
    this.#scene = scene;
  }

  /** The scene as opened, for before-and-after comparison. */
  get original() {
    return this.#original;
  }

  /** The scene with every accepted edit applied: the last valid state. */
  get scene() {
    return this.#scene;
  }

  /** Stays the same across edits, so a player keeps its playhead through them. */
  get lineage() {
    return this.#original;
  }

  /** Number of accepted edits that changed something. */
  get revision() {
    return this.#revision;
  }

  get selectedObject() {
    return this.#selected;
  }

  /**
   * Choose the object whose stroke order is being edited.
   * @param {string} layerId
   * @returns {{ ok: true } | { ok: false, errors: HandoffError[] }}
   */
  select(layerId) {
    if (!this.#scene.layers.some((l) => l.id === layerId)) {
      return this.#refuse('select', [{ code: 'edit.unknown-object', path: '', message: `This scene has no object "${String(layerId)}". Choose one of: ${this.#scene.layers.map((l) => l.id).join(', ')}.` }]);
    }
    this.#selected = layerId;
    this.#notice = null;
    return { ok: true };
  }

  /**
   * Give the selected object's paths a new draw order.
   * @param {ReadonlyArray<string>} order every path id of the selected object
   * @returns {EditOutcome}
   */
  reorder(order) {
    const layerId = this.#requireSelection('reorder');
    if (typeof layerId !== 'string') return layerId;
    return this.#apply('reorder', reorderObjectPaths(this.#scene, layerId, order));
  }

  /**
   * Move one path of the selected object to a position among its paths (0 is drawn first).
   * @param {string} pathId @param {number} toIndex
   * @returns {EditOutcome}
   */
  movePath(pathId, toIndex) {
    const guard = this.#requirePath('move', pathId);
    if (guard) return guard;
    return this.#apply('move', movePath(this.#scene, pathId, toIndex));
  }

  /**
   * Start a path of the selected object from its opposite endpoint.
   * @param {string} pathId
   * @returns {EditOutcome}
   */
  reversePath(pathId) {
    const guard = this.#requirePath('reverse', pathId);
    if (guard) return guard;
    return this.#apply('reverse', reversePath(this.#scene, pathId));
  }

  /**
   * Substitute an authored path for one of the selected object's paths. A refused
   * replacement keeps the existing path and says what to change.
   * @param {string} pathId @param {unknown} candidate `{ points: [[x, y], ...] }`
   * @returns {EditOutcome}
   */
  replacePath(pathId, candidate) {
    const guard = this.#requirePath('replace', pathId);
    if (guard) return guard;
    return this.#apply('replace', replacePath(this.#scene, pathId, candidate));
  }

  /**
   * Restore a previously validated corrected scene from review progress on disk.
   * Does not count as a new edit beyond the stored revision.
   * @param {Scene} scene
   * @param {number} revision
   * @returns {{ ok: true } | { ok: false, errors: HandoffError[] }}
   */
  hydrate(scene, revision) {
    if (!Number.isInteger(revision) || revision < 0) {
      return this.#refuse('hydrate', [{
        code: 'edit.invalid-scene',
        path: '/revision',
        message: 'Review progress revision must be a non-negative integer.',
      }]);
    }
    const invalid = validateScene(scene);
    if (invalid.length > 0) return this.#refuse('hydrate', invalid);
    this.#scene = scene;
    this.#revision = revision;
    this.#notice = null;
    return { ok: true };
  }

  /** What the interface shows: the objects with their paths in draw order, the selection and the last refusal. */
  view() {
    const scene = this.#scene;
    return {
      sceneId: scene.id,
      revision: this.#revision,
      selectedObject: this.#selected,
      objects: scene.layers.map((l) => ({ id: l.id, name: l.name, stackIndex: l.stackIndex, bounds: l.bounds, paths: objectPathIds(scene, l.id) })),
      notice: this.#notice ? { kind: /** @type {const} */ ('error'), operation: this.#notice.operation, errors: this.#notice.errors } : null,
    };
  }

  /** @param {string} operation @returns {string | { ok: false, errors: HandoffError[] }} the selected object id, or the refusal */
  #requireSelection(operation) {
    if (this.#selected === null) {
      return this.#refuse(operation, [{ code: 'edit.no-selection', path: '', message: `Select an object before editing its stroke order. Objects: ${this.#scene.layers.map((l) => l.id).join(', ')}.` }]);
    }
    return this.#selected;
  }

  /** @param {string} operation @param {string} pathId @returns {{ ok: false, errors: HandoffError[] } | null} */
  #requirePath(operation, pathId) {
    const selected = this.#requireSelection(operation);
    if (typeof selected !== 'string') return selected;
    const path = this.#scene.paths.find((p) => p.id === pathId);
    if (path && path.layerId !== selected) {
      const owner = this.#scene.layers.find((l) => l.id === path.layerId);
      return this.#refuse(operation, [{ code: 'edit.outside-selection', path: '', message: `"${pathId}" belongs to "${owner?.name ?? path.layerId}", not the selected object. Select "${path.layerId}" to edit it.` }]);
    }
    return null;
  }

  /**
   * @param {string} operation
   * @param {import('./stroke-edit.js').EditResult} result
   * @returns {EditOutcome}
   */
  #apply(operation, result) {
    if (!result.ok) return this.#refuse(operation, result.errors);
    this.#notice = null;
    if (result.changed) {
      this.#scene = result.scene;
      this.#revision += 1;
    }
    return { ok: true, scene: this.#scene, revision: this.#revision, changed: result.changed };
  }

  /** @param {string} operation @param {HandoffError[]} errors @returns {{ ok: false, errors: HandoffError[] }} */
  #refuse(operation, errors) {
    this.#notice = { operation, errors };
    return { ok: false, errors };
  }
}
