// @ts-check
import { join } from 'node:path';
import {
  alignCutOpeningDrawing, delayScenePlayback, fitSceneDrawWindow, recordMatchedObjectAnchors, setObjectAnchor, setObjectCue, setObjectDrawDuration, setObjectReveal,
  setObjectVisibleFrom, setSceneCue, setSceneHold, setScenePhrase, setSceneTransition,
} from './cues.js';
import { exportNarratedMp4 } from './export-mp4.js';
import { createProject, loadProject, reviseProjectScene, saveProject } from './io.js';
import {
  setLayerFlip, setLayerHidden, setLayerLocked, setLayerOpacity, setLayerScaleRotate,
  setLayerTranslate, setSceneLayerStack,
} from './layers.js';
import { importNarration, narrationOverrun, removeNarration } from './narration.js';
import { importMusic, removeMusic, setMusicGain } from './music.js';
import { importNarrationWords } from './narration-words.js';
import { RENDERS_DIR } from './project-schema.js';
import { placeScenesOneAfterAnother, sequenceAfterTrace } from './scene-sequence.js';
import { applyTimelineDrag } from './timeline-drag.js';
import { freezeRenderSnapshot, loadRenderSnapshot, preflightFreeze } from './snapshot.js';
import {
  addBlankScene as addBlankSceneToProject,
  deleteScene as deleteSceneFromProject,
  duplicateScene as duplicateSceneInProject,
  reorderScenes as reorderScenesInProject,
} from './scenes.js';

export const PROJECT_EMPTY_MESSAGE = 'No project is open. Open a saved project folder, or create one from prepared scenes.';

/**
 * @typedef {import('./io.js').Project} Project
 * @typedef {import('./io.js').ProjectScene} ProjectScene
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 * @typedef {import('./project-schema.js').SceneApproval} SceneApproval
 * @typedef {import('./snapshot-schema.js').ExportSettings} ExportSettings
 * @typedef {import('./snapshot-schema.js').FontPin} FontPin
 * @typedef {import('./snapshot-schema.js').SnapshotError} SnapshotError
 * @typedef {import('./export-ffmpeg.js').ExportError} ExportError
 * @typedef {import('./export-mp4.js').ExportOptions} ExportOptions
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
  /** @type {{ directory?: string, errors: ReadonlyArray<ProjectError | SnapshotError | ExportError> } | null} */
  #lastFailure = null;

  /**
   * Create an in-memory project from prepared scenes. Does not write disk.
   * @param {string} id
   * @param {string} name
   * @param {ReadonlyArray<{ scene: Scene, approval?: SceneApproval }>} entries
   * @param {{ size?: import('../scene/frame-sizes.js').FrameSize }} [options]
   */
  create(id, name, entries, options = {}) {
    const result = createProject(id, name, entries, options);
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
   * Replace one scene after a revision and re-apply its cues and hold.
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

  /**
   * Import a PCM WAV as the project narration. A failed import leaves the project as it was.
   * @param {string} sourcePath
   */
  importNarration(sourcePath) {
    if (this.#project === null) {
      const errors = [{ code: 'project.none', path: '', message: 'No project is open to receive narration.' }];
      this.#lastFailure = { errors };
      return { ok: /** @type {const} */ (false), errors };
    }
    const result = importNarration(this.#project, sourcePath);
    if (result.ok) {
      this.#project = result.project;
      this.#lastFailure = null;
    } else {
      this.#lastFailure = { errors: result.errors };
    }
    return result;
  }

  removeNarration() {
    return this.#editProject(removeNarration);
  }

  /** @param {string} sourcePath */
  importMusic(sourcePath) {
    if (this.#project === null) return { ok: false, errors: [{ code: 'project.none', path: '', message: 'No project is open to receive music.' }] };
    const result = importMusic(this.#project, sourcePath);
    if (result.ok) { this.#project = result.project; this.#lastFailure = null; }
    else this.#lastFailure = { errors: result.errors };
    return result;
  }

  /** @param {number} gainDb */
  setMusicGain(gainDb) {
    return this.#editProject((project) => setMusicGain(project, gainDb));
  }

  removeMusic() {
    return this.#editProject(removeMusic);
  }

  /**
   * Attach word timings to the open narration. A refusal leaves the project as it was.
   * @param {string} sourcePath
   */
  importNarrationWords(sourcePath) {
    if (this.#project === null) {
      const errors = [{ code: 'project.none', path: '', message: 'No project is open to receive word timings.' }];
      this.#lastFailure = { errors };
      return { ok: /** @type {const} */ (false), errors };
    }
    const result = importNarrationWords(this.#project, sourcePath);
    if (result.ok) {
      this.#project = result.project;
      this.#lastFailure = null;
    } else {
      this.#lastFailure = { errors: result.errors };
    }
    return result;
  }

  /**
   * @param {string} sceneId
   * @param {number} cueTicks
   */
  setSceneCue(sceneId, cueTicks) {
    return this.#editProject((project) => setSceneCue(project, sceneId, cueTicks));
  }

  /** @param {string} sceneId @param {'wipe' | 'cut'} transitionIn */
  setSceneTransition(sceneId, transitionIn) {
    return this.#editProject((project) => setSceneTransition(project, sceneId, transitionIn));
  }

  /** @param {string} sceneId */
  alignCutOpeningDrawing(sceneId) {
    return this.#editProject((project) => alignCutOpeningDrawing(project, sceneId));
  }

  /** Apply one timeline drag as one project edit.
   * @param {Parameters<typeof applyTimelineDrag>[1]} request */
  applyTimelineDrag(request) {
    return this.#editProject((project) => applyTimelineDrag(project, request));
  }

  /**
   * Save a scene's narration opening phrase, or null for a no-words closing scene.
   * @param {string} sceneId
   * @param {string | null} phrase
   */
  setScenePhrase(sceneId, phrase) {
    return this.#editProject((project) => setScenePhrase(project, sceneId, phrase));
  }

  /**
   * @param {string} sceneId
   * @param {number} holdTicks
   */
  setSceneHold(sceneId, holdTicks) {
    return this.#editProject((project) => setSceneHold(project, sceneId, holdTicks));
  }

  /**
   * @param {string} sceneId
   * @param {string} layerId
   * @param {number} cueTicks
   * @param {{ source?: 'user' | 'rule' }} [options]
   */
  setObjectCue(sceneId, layerId, cueTicks, options = {}) {
    return this.#editProject((project) => setObjectCue(project, sceneId, layerId, cueTicks, options));
  }

  /**
   * Hold a pathless draw layer until `visibleFromTicks`. Null clears the hold.
   * Not a reveal mode.
   * @param {string} sceneId
   * @param {string} layerId
   * @param {number | null} visibleFromTicks
   * @param {{ source?: 'user' | 'rule' }} [options]
   */
  setObjectVisibleFrom(sceneId, layerId, visibleFromTicks, options = {}) {
    return this.#editProject((project) => setObjectVisibleFrom(project, sceneId, layerId, visibleFromTicks, options));
  }

  /**
   * Set how long one object takes to draw, in integer ticks.
   * Null clears the duration and restores the fixed pen speed.
   * @param {string} sceneId
   * @param {string} layerId
   * @param {number | null} durationTicks
   */
  setObjectDrawDuration(sceneId, layerId, durationTicks) {
    return this.#editProject((project) => setObjectDrawDuration(project, sceneId, layerId, durationTicks));
  }

  /**
   * Set an object's reveal mode (draw, wipe, fade, or pop).
   * @param {string} sceneId
   * @param {string} layerId
   * @param {{
   *   mode: import('./reveal.js').RevealMode,
   *   direction?: import('./reveal.js').WipeDirection | null,
   *   durationTicks?: number,
   * }} reveal
   */
  setObjectReveal(sceneId, layerId, reveal) {
    return this.#editProject((project) => setObjectReveal(project, sceneId, layerId, reveal));
  }

  /** @param {string} sceneId */
  recordMatchedObjectAnchors(sceneId) {
    return this.#editProject((project) => recordMatchedObjectAnchors(project, sceneId));
  }

  /**
   * Tie an object to a narration word, or clear the tie when `wordIndex` is null.
   * Stroke ticks stay put until a fit. Wipe, fade, and pop objects can take the tie.
   * @param {string} sceneId
   * @param {string} layerId
   * @param {number | null} wordIndex
   * @param {{ picked?: boolean }} [options] `picked` marks the word as chosen by hand (decision 0089)
   */
  setObjectAnchor(sceneId, layerId, wordIndex, options = {}) {
    return this.#editProject((project) => setObjectAnchor(project, sceneId, layerId, wordIndex, options));
  }

  /**
   * @param {string} sceneId
   * @param {ReadonlyArray<string>} layerIds
   */
  setSceneLayerStack(sceneId, layerIds) {
    return this.#editProject((project) => setSceneLayerStack(project, sceneId, layerIds));
  }

  /**
   * @param {string} sceneId
   * @param {string} layerId
   * @param {boolean} hidden
   */
  setLayerHidden(sceneId, layerId, hidden) {
    return this.#editProject((project) => setLayerHidden(project, sceneId, layerId, hidden));
  }

  /**
   * @param {string} sceneId
   * @param {string} layerId
   * @param {boolean} locked
   */
  setLayerLocked(sceneId, layerId, locked) {
    return this.#editProject((project) => setLayerLocked(project, sceneId, layerId, locked));
  }

  /**
   * @param {string} sceneId
   * @param {string} layerId
   * @param {number} offsetX
   * @param {number} offsetY
   */
  setLayerTranslate(sceneId, layerId, offsetX, offsetY) {
    return this.#editProject((project) => setLayerTranslate(project, sceneId, layerId, offsetX, offsetY));
  }

  /**
   * @param {string} sceneId
   * @param {string} layerId
   * @param {number} opacity
   */
  setLayerOpacity(sceneId, layerId, opacity) {
    return this.#editProject((project) => setLayerOpacity(project, sceneId, layerId, opacity));
  }

  /**
   * @param {string} sceneId
   * @param {string} layerId
   * @param {boolean} flipX
   * @param {boolean} flipY
   */
  setLayerFlip(sceneId, layerId, flipX, flipY) {
    return this.#editProject((project) => setLayerFlip(project, sceneId, layerId, flipX, flipY));
  }

  /**
   * @param {string} sceneId
   * @param {string} layerId
   * @param {number} scaleX
   * @param {number} scaleY
   * @param {number} rotationDeg
   */
  setLayerScaleRotate(sceneId, layerId, scaleX, scaleY, rotationDeg) {
    return this.#editProject((project) => (
      setLayerScaleRotate(project, sceneId, layerId, scaleX, scaleY, rotationDeg)
    ));
  }

  /** @param {{ name?: string }} [options] */
  addBlankScene(options = {}) {
    return this.#editProject((project) => addBlankSceneToProject(project, options));
  }

  /**
   * @param {string} sceneId
   * @param {{ name?: string, newSceneId?: string }} [options]
   */
  duplicateScene(sceneId, options = {}) {
    return this.#editProject((project) => duplicateSceneInProject(project, sceneId, options));
  }

  /** @param {import('./io.js').ProjectScene} previous */
  sequenceAfterTrace(previous) {
    return this.#editProject((project) => sequenceAfterTrace(project, previous));
  }

  placeScenesOneAfterAnother() {
    return this.#editProject(placeScenesOneAfterAnother);
  }

  /** @param {string} sceneId */
  deleteScene(sceneId) {
    return this.#editProject((project) => deleteSceneFromProject(project, sceneId));
  }

  /** @param {ReadonlyArray<string>} sceneIds */
  reorderScenes(sceneIds) {
    return this.#editProject((project) => reorderScenesInProject(project, sceneIds));
  }

  /**
   * Fit a scene's objects into a drawing window. Omit the window to use the
   * gap before the next scene cue, minus this scene's end hold.
   * Default mode is paced (readable pace, then hold); pass `{ mode: 'compressed' }`
   * for the decision 0024 whole-window pack.
   * @param {string} sceneId
   * @param {number} [windowTicks]
   * @param {{ mode?: 'paced' | 'compressed', finishDense?: { leadTicks: number, tailTicks: number } }} [options]
   */
  fitSceneDrawWindow(sceneId, windowTicks, options = {}) {
    return this.#editProject((project) => fitSceneDrawWindow(project, sceneId, windowTicks, options));
  }

  /**
   * Shift a fitted scene later so the pen stays off through a scene wipe,
   * keeping the scene's duration (decision 0064).
   * @param {string} sceneId
   * @param {number} delayTicks
   * @param {number} durationTicks
   */
  delayScenePlayback(sceneId, delayTicks, durationTicks) {
    return this.#editProject((project) => delayScenePlayback(project, sceneId, delayTicks, durationTicks));
  }

  /**
   * List blockers that would prevent freezing a final snapshot. Does not write.
   * @param {ReadonlyArray<FontPin>} [fonts]
   */
  preflightFreeze(fonts = []) {
    if (this.#project === null) {
      const errors = [{ code: 'project.none', path: '', message: 'No project is open to freeze.' }];
      this.#lastFailure = { errors };
      return { ok: /** @type {const} */ (false), errors };
    }
    const errors = preflightFreeze(this.#project, fonts);
    if (errors.length > 0) {
      this.#lastFailure = { errors };
      return { ok: /** @type {const} */ (false), errors };
    }
    this.#lastFailure = null;
    return { ok: /** @type {const} */ (true), errors: /** @type {SnapshotError[]} */ ([]) };
  }

  /**
   * Freeze a self-contained read-only snapshot beside the project. The editable
   * project is left exactly as it was; a failed freeze reports named blockers.
   * @param {string} snapshotId
   * @param {{ fonts?: ReadonlyArray<FontPin>, export?: Partial<ExportSettings>, penManifest?: string | null }} [options]
   */
  freeze(snapshotId, options = {}) {
    if (this.#project === null) {
      const errors = [{ code: 'project.none', path: '', message: 'No project is open to freeze.' }];
      this.#lastFailure = { errors };
      return { ok: /** @type {const} */ (false), errors };
    }
    const before = this.#project;
    const result = freezeRenderSnapshot(this.#project, snapshotId, options);
    if (!result.ok) {
      this.#lastFailure = { errors: result.errors };
      // Freeze never replaces the open project, success or failure.
      this.#project = before;
      return result;
    }
    this.#lastFailure = null;
    this.#project = before;
    return result;
  }

  /**
   * Export a narrated MP4 from a frozen snapshot beside the open project.
   * The editable project is never read for pixels or audio; only the snapshot is.
   * @param {string} snapshotId
   * @param {string} [outputPath] defaults to renders/<id>/export.mp4
   * @param {ExportOptions} [options]
   */
  async exportSnapshot(snapshotId, outputPath, options = {}) {
    if (this.#project === null || this.#project.directory === null) {
      const errors = [{
        code: 'snapshot.unsaved',
        path: '',
        message: 'Save the project and freeze a snapshot before exporting.',
      }];
      this.#lastFailure = { errors };
      return { ok: /** @type {const} */ (false), errors };
    }
    const snapshotDir = join(this.#project.directory, RENDERS_DIR, snapshotId);
    const loaded = loadRenderSnapshot(snapshotDir);
    if (!loaded.ok) {
      this.#lastFailure = { errors: loaded.errors };
      return loaded;
    }
    const destination = outputPath
      ?? join(snapshotDir, 'export.mp4');
    const result = await exportNarratedMp4(loaded.snapshot, destination, options);
    if (!result.ok) {
      this.#lastFailure = { errors: result.errors };
      return result;
    }
    this.#lastFailure = null;
    return result;
  }

  /**
   * @param {(project: Project) => { ok: true, project: Project } | { ok: false, errors: ProjectError[] }} edit
   */
  #editProject(edit) {
    if (this.#project === null) {
      const errors = [{ code: 'project.none', path: '', message: 'No project is open.' }];
      this.#lastFailure = { errors };
      return { ok: /** @type {const} */ (false), errors };
    }
    const result = edit(this.#project);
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
    size: { ...project.size },
    directory: project.directory,
    narration: project.narration === null
      ? null
      : {
        file: project.narration.file,
        durationTicks: project.narration.durationTicks,
        sampleRate: project.narration.sampleRate,
      },
    music: project.music === null ? null : { ...project.music },
    narrationOverrun: narrationOverrun(project),
    scenes: project.scenes.map((entry, order) => ({
      id: entry.scene.id,
      name: entry.scene.name,
      order,
      approval: entry.approval.status,
      revision: entry.approval.status === 'approved' ? entry.approval.revision : null,
      cueTicks: entry.cueTicks,
      holdTicks: entry.holdTicks,
      phrase: entry.phrase,
      objectCues: entry.objectCues.map((c) => ({ ...c })),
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
