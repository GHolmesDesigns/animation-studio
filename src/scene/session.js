// @ts-check
import { importPreparedScene, summarizeScene } from './import-prepared-scene.js';

export const EMPTY_MESSAGE = 'No scene is open. Open a prepared scene folder to see its layers, paths, and approved reference.';

/**
 * @typedef {import('./import-prepared-scene.js').Scene} Scene
 * @typedef {import('./import-prepared-scene.js').ImportResult} ImportResult
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 */

/**
 * Holds the scene an animator currently has open. Opening another handoff
 * replaces it only when the import succeeds; a failed import leaves the open
 * scene exactly as it was and reports what needs correcting.
 */
export class SceneSession {
  /** @type {Scene | null} */
  #scene = null;
  /** @type {{ directory: string, errors: HandoffError[] } | null} */
  #lastFailure = null;

  /** @param {string} directory @returns {ImportResult} */
  open(directory) {
    const result = importPreparedScene(directory);
    if (result.ok) {
      this.#scene = result.scene;
      this.#lastFailure = null;
    } else {
      this.#lastFailure = { directory, errors: result.errors };
    }
    return result;
  }

  /** @returns {Scene | null} */
  get scene() {
    return this.#scene;
  }

  /**
   * What the interface shows. With nothing open it is an explicit empty state
   * (carrying the validation error when the first open failed); otherwise the
   * open scene's inspection summary, plus a notice if the latest open failed.
   */
  view() {
    const notice = this.#lastFailure
      ? { kind: /** @type {const} */ ('error'), directory: this.#lastFailure.directory, errors: this.#lastFailure.errors }
      : null;
    if (this.#scene === null) {
      return { state: /** @type {const} */ ('empty'), message: EMPTY_MESSAGE, notice };
    }
    return { state: /** @type {const} */ ('open'), scene: summarizeScene(this.#scene), notice };
  }
}
