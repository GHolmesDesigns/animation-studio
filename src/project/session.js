// @ts-check
import { createProject, loadProject, reviseProjectScene, saveProject } from './io.js';

export const PROJECT_EMPTY_MESSAGE = 'No project is open. Open a saved project folder, or create one from prepared scenes.';

/**
 * @typedef {import('./io.js').Project} Project
 * @typedef {import('./io.js').ProjectScene} ProjectScene
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 * @typedef {import('./project-schema.js').SceneApproval} SceneApproval
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 */

/**
 * Holds the project an animator currently has open. Opening or saving replaces
 * it only when the operation succeeds; a failed open or save leaves the open
 * project exactly as it was and reports what needs correcting.
 */
export class ProjectSession {
  /** @type {Project | null} */
  #project = null;
  /** @type {{ directory?: string, errors: ProjectError[] } | null} */
  #lastFailure = null;

  /**
   * Create an in-memory project from prepared scenes. Does not write disk.
   * @param {string} id
   * @param {string} name
   * @param {ReadonlyArray<{ scene: Scene, approval?: SceneApproval }>} entries
   */
  create(id, name, entries) {
    const result = createProject(id, name, entries);
    if (result.ok) {
      this.#project = result.project;
      this.#lastFailure = null;
    } else {
      this.#lastFailure = { errors: result.errors };
    }
    return result;
  }

  /**
   * Open a project folder. A failed open leaves the current project untouched.
   * @param {string} directory
   */
  open(directory) {
    const result = loadProject(directory);
    if (result.ok) {
      this.#project = result.project;
      this.#lastFailure = null;
    } else {
      this.#lastFailure = { directory, errors: result.errors };
    }
    return result;
  }

  /**
   * Save the open project to a folder, then reload from that folder.
   * @param {string} directory
   */
  save(directory) {
    if (this.#project === null) {
      const errors = [{ code: 'project.none', path: '', message: 'No project is open to save.' }];
      this.#lastFailure = { directory, errors };
      return { ok: /** @type {const} */ (false), errors };
    }
    const result = saveProject(directory, this.#project);
    if (result.ok) {
      this.#project = result.project;
      this.#lastFailure = null;
    } else {
      this.#lastFailure = { directory, errors: result.errors };
    }
    return result;
  }

  /**
   * Replace one scene after a revision and re-author its timing.
   * @param {string} sceneId
   * @param {Scene} scene
   * @param {SceneApproval} [approval]
   */
  revise(sceneId, scene, approval) {
    if (this.#project === null) {
      const errors = [{ code: 'project.none', path: '', message: 'No project is open to revise.' }];
      this.#lastFailure = { errors };
      return { ok: /** @type {const} */ (false), errors };
    }
    const result = reviseProjectScene(this.#project, sceneId, scene, approval);
    if (result.ok) {
      this.#project = result.project;
      this.#lastFailure = null;
    } else {
      this.#lastFailure = { errors: result.errors };
    }
    return result;
  }

  /** Clear the open project (close without saving). */
  close() {
    this.#project = null;
    this.#lastFailure = null;
  }

  /** @returns {Project | null} */
  get project() {
    return this.#project;
  }

  /**
   * What the interface shows. With nothing open it is an explicit empty state;
   * otherwise the open project's scene order, approval and timing summary.
   */
  view() {
    const notice = this.#lastFailure
      ? {
        kind: /** @type {const} */ ('error'),
        directory: this.#lastFailure.directory,
        errors: this.#lastFailure.errors,
      }
      : null;
    if (this.#project === null) {
      return { state: /** @type {const} */ ('empty'), message: PROJECT_EMPTY_MESSAGE, notice };
    }
    return {
      state: /** @type {const} */ ('open'),
      project: summarizeProject(this.#project),
      notice,
    };
  }
}

/**
 * @param {Project} project
 */
export function summarizeProject(project) {
  return {
    id: project.id,
    name: project.name,
    schemaVersion: project.schemaVersion,
    directory: project.directory,
    scenes: project.scenes.map((entry, order) => ({
      id: entry.scene.id,
      name: entry.scene.name,
      order,
      approval: entry.approval.status,
      revision: entry.approval.status === 'approved' ? entry.approval.revision : null,
      durationTicks: entry.timing.durationTicks,
      pathCount: entry.scene.paths.length,
      drawOrder: [...entry.scene.drawOrder],
      layerIds: entry.scene.layers.map((l) => l.id),
      timing: entry.timing.strokes.map((s) => ({
        pathId: s.pathId,
        startTicks: s.startTicks,
        endTicks: s.endTicks,
      })),
    })),
  };
}
