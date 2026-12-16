// @ts-check
// Project playhead synced to authored cues and narration samples (decision 0009).
//
// Drawing still comes from the shared ScenePlayer / renderFrame path. This
// transport chooses the project-absolute tick and reports the matching PCM
// sample so preview and a later audio device stay locked to the same clock.

import { loadLayerRasters } from '../scene/layer-rasters.js';
import { DEFAULT_PEN_MANIFEST, loadDefaultPen, loadPenAsset } from '../scene/pen.js';
import { ScenePlayer } from '../scene/player.js';
import { frameToTicks, ticksToFrame } from '../scene/timeline.js';
import { ticksToSample } from '../scene/wav.js';
import {
  absoluteFrameFromTicks, absoluteObjectFrame, narrationOverrun, videoDurationTicks,
} from './cues.js';

export { loadPenAsset, loadDefaultPen, DEFAULT_PEN_MANIFEST };

/**
 * @typedef {import('./io.js').Project} Project
 * @typedef {import('./io.js').ProjectScene} ProjectScene
 */

/**
 * Session adapter that feeds ScenePlayer an authored project timeline.
 */
class AuthoredSceneSession {
  /** @type {ReadonlyMap<string, import('../scene/layer-rasters.js').LayerRaster> | null} */
  #layerRasters = null;
  /** @type {import('../scene/pen.js').PenSprite | null} */
  #pen;

  /**
   * @param {ProjectScene} entry
   * @param {import('../scene/pen.js').PenSprite | null} pen
   */
  constructor(entry, pen) {
    this.entry = entry;
    this.lineage = entry;
    this.#pen = pen;
  }

  get scene() {
    return this.entry.scene;
  }

  /**
   * Prefer the project's authored timeline over a fresh resolveTimeline.
   * @param {import('../scene/import-prepared-scene.js').Scene} _scene
   */
  timelineFor(_scene) {
    return this.entry.timeline;
  }

  /**
   * Prepared-art finals load layer PNGs once per preview session (decision 0015).
   * @param {import('../scene/import-prepared-scene.js').Scene} scene
   */
  layerRastersFor(scene) {
    if (this.#layerRasters === null) this.#layerRasters = loadLayerRasters(scene);
    return this.#layerRasters;
  }

  /**
   * Project preview uses the validated pen (decision 0021).
   * @param {import('../scene/import-prepared-scene.js').Scene} _scene
   */
  penFor(_scene) {
    return this.#pen;
  }
}

/**
 * Open a project preview after validating the default pen. On failure the
 * caller's open project is left unchanged (decision 0021).
 * @param {Project} project
 * @param {string} sceneId
 * @param {{ penPath?: string, pen?: import('../scene/pen.js').PenSprite | null }} [options] penPath selects a hand or pen asset;
 *   pen reuses one already loaded and validated; omitted uses the repository placeholder
 * @returns {{ ok: true, preview: ProjectPreview } | { ok: false, errors: import('../scene/pen.js').PenError[] }}
 */
export function openProjectPreview(project, sceneId, options = {}) {
  const pen = options.pen !== undefined
    ? { ok: /** @type {const} */ (true), pen: options.pen }
    : loadPenAsset(options.penPath ?? DEFAULT_PEN_MANIFEST, { frame: project.size });
  if (!pen.ok) return pen;
  try {
    return { ok: true, preview: new ProjectPreview(project, sceneId, pen.pen) };
  } catch (e) {
    return {
      ok: false,
      errors: [{
        code: 'preview.failed',
        path: '/scenes',
        message: /** @type {Error} */ (e).message,
      }],
    };
  }
}

/**
 * Preview one project scene against the project narration clock.
 */
export class ProjectPreview {
  /** @type {Project} */
  #project;
  /** @type {number} */
  #sceneIndex;
  /** @type {ScenePlayer} */
  #player;
  /** @type {number} project-absolute ticks while playing across scenes is future work; per-scene for now */
  #projectOriginTicks;

  /**
   * @param {Project} project
   * @param {string} sceneId
   * @param {import('../scene/pen.js').PenSprite | null} [pen] validated pen; default loads the repository marker
   */
  constructor(project, sceneId, pen = undefined) {
    const sceneIndex = project.scenes.findIndex((s) => s.scene.id === sceneId);
    if (sceneIndex < 0) {
      throw new RangeError(`This project has no scene "${sceneId}".`);
    }
    const resolvedPen = pen === undefined ? loadDefaultPen() : pen;
    this.#project = project;
    this.#sceneIndex = sceneIndex;
    const entry = project.scenes[sceneIndex];
    this.#projectOriginTicks = entry.cueTicks;
    this.#player = new ScenePlayer(new AuthoredSceneSession(entry, resolvedPen));
  }

  /** @returns {ProjectScene} */
  get entry() {
    return this.#project.scenes[this.#sceneIndex];
  }

  play() { return this.#player.play(); }
  pause() { this.#player.pause(); }

  /** @param {number} [delta] */
  step(delta = 1) { this.#player.step(delta); }

  /**
   * Seek to a scene-local frame (0 = scene cue).
   * @param {number} frame
   */
  seek(frame) { this.#player.seek(frame); }

  /**
   * Seek to the scene's authored project cue (frame 0 of the scene timeline).
   */
  seekSceneCue() {
    this.#player.seek(0);
  }

  /**
   * Seek so the playhead sits on an object's authored cue.
   * @param {string} layerId
   */
  seekObjectCue(layerId) {
    const cue = this.entry.objectCues.find((c) => c.layerId === layerId);
    if (!cue) {
      throw new RangeError(`Scene "${this.entry.scene.id}" has no object cue for "${layerId}".`);
    }
    this.#player.seek(ticksToFrame(cue.cueTicks));
  }

  /** @param {number} elapsedTicks */
  advance(elapsedTicks) { this.#player.advance(elapsedTicks); }

  /** Current frame bitmap from the shared renderer. */
  render() { return this.#player.render(); }

  view() {
    const base = this.#player.view();
    if (base.state === 'empty') return base;
    const projectTicks = this.#projectOriginTicks + base.ticks;
    const narration = this.#project.narration;
    const audioSample = narration === null
      ? null
      : ticksToSample(projectTicks, narration.sampleRate);
    const overrun = narrationOverrun(this.#project);
    return {
      ...base,
      projectTicks,
      projectFrame: ticksToFrame(projectTicks),
      sceneCueFrame: absoluteFrameFromTicks(this.entry.cueTicks),
      videoDurationTicks: videoDurationTicks(this.#project),
      videoDurationFrames: ticksToFrame(videoDurationTicks(this.#project)),
      audioSample,
      narrationDurationTicks: narration?.durationTicks ?? null,
      narrationOverrun: overrun,
      objectCues: this.entry.objectCues.map((c) => ({
        layerId: c.layerId,
        cueTicks: c.cueTicks,
        drawDurationTicks: c.drawDurationTicks ?? null,
        reveal: c.reveal ? { ...c.reveal } : undefined,
        anchor: c.anchor ? { wordIndex: c.anchor.wordIndex } : null,
        absoluteFrame: absoluteObjectFrame(this.entry.cueTicks, c.cueTicks),
      })),
    };
  }
}

export { frameToTicks, ticksToFrame };
