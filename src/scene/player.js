// @ts-check
import { renderFrameToBitmap } from './render-frame.js';
import { frameState, frameToTicks, resolveTimeline, ticksToFrame } from './timeline.js';

export const PREVIEW_EMPTY_MESSAGE = 'No scene is open to preview. Open a prepared scene folder to play it.';

/**
 * Transport controls for the open scene: play, pause, step and scrub.
 *
 * The player only decides which frame to show. What a frame looks like comes
 * from the shared timeline and renderer, so stepping and seeking cannot disagree
 * and no control writes to the scene's paths or timing. Opening a different
 * scene (through the session) resets the playhead; a failed open leaves both the
 * scene and the playhead where they were.
 *
 * Layer-raster reveal (decision 0015) is opt-in via `session.layerRastersFor(scene)`.
 * Mechanics tests that omit it keep the stroke-only path from decision 0005.
 * Pen compositing (decision 0021) is opt-in via `session.penFor(scene)`.
 */
export class ScenePlayer {
  #session;
  /** @type {import('./import-prepared-scene.js').Scene | null} */
  #scene = null;
  /** @type {import('./timeline.js').Timeline | null} */
  #timeline = null;
  /** @type {ReadonlyMap<string, import('./layer-rasters.js').LayerRaster> | null} */
  #layerRasters = null;
  /** @type {import('./pen.js').PenSprite | null} */
  #pen = null;
  /** @type {object | null} */
  #lineage = null;
  #ticks = 0;
  #playing = false;

  /** @param {{ scene: import('./import-prepared-scene.js').Scene | null, lineage?: object, layerRastersFor?: (scene: import('./import-prepared-scene.js').Scene) => ReadonlyMap<string, import('./layer-rasters.js').LayerRaster> | null, penFor?: (scene: import('./import-prepared-scene.js').Scene) => import('./pen.js').PenSprite | null, timelineFor?: (scene: import('./import-prepared-scene.js').Scene) => import('./timeline.js').Timeline }} session a SceneSession, or an editor whose scene changes while the work stays the same */
  constructor(session) {
    this.#session = session;
  }

  /**
   * Follow the session: a newly opened scene gets a fresh timeline and a playhead at 0.
   * A session that edits the open scene (a stroke editor) keeps one `lineage` across
   * its edits, so the playhead stays where the animator left it and only the drawing
   * changes; the playhead is held at the end if the edit made the scene shorter.
   */
  #sync() {
    const scene = this.#session.scene;
    if (scene === this.#scene) return;
    const lineage = scene === null ? null : (this.#session.lineage ?? scene);
    const sameWork = lineage !== null && lineage === this.#lineage;
    this.#scene = scene;
    this.#lineage = lineage;
    // A project preview may supply authored ticks via timelineFor; otherwise
    // derive from the open scene (decision 0005).
    this.#timeline = scene === null
      ? null
      : (typeof this.#session.timelineFor === 'function'
        ? this.#session.timelineFor(scene)
        : resolveTimeline(scene));
    this.#layerRasters = scene === null || typeof this.#session.layerRastersFor !== 'function'
      ? null
      : this.#session.layerRastersFor(scene);
    this.#pen = scene === null || typeof this.#session.penFor !== 'function'
      ? null
      : this.#session.penFor(scene);
    if (sameWork && this.#timeline !== null) {
      this.#ticks = Math.min(this.#ticks, this.#timeline.durationTicks);
      if (this.#ticks >= this.#timeline.durationTicks) this.#playing = false;
      return;
    }
    this.#ticks = 0;
    this.#playing = false;
  }

  /** @returns {import('./timeline.js').Timeline | null} */
  get timeline() {
    this.#sync();
    return this.#timeline;
  }

  /** @returns {number} */
  get frame() {
    this.#sync();
    return ticksToFrame(this.#ticks);
  }

  get playing() {
    this.#sync();
    return this.#playing;
  }

  /**
   * Start playing from the playhead; from the end it restarts at frame 0.
   * Returns false when there is nothing to play.
   */
  play() {
    this.#sync();
    const timeline = this.#timeline;
    if (timeline === null || timeline.durationTicks === 0) return false;
    if (this.#ticks >= timeline.durationTicks) this.#ticks = 0;
    this.#playing = true;
    return true;
  }

  pause() {
    this.#sync();
    this.#playing = false;
  }

  /**
   * Move the playhead by whole frames (negative steps back) and pause.
   * Stops at the first and last frame.
   * @param {number} [delta]
   */
  step(delta = 1) {
    this.#sync();
    if (!Number.isInteger(delta)) throw new TypeError(`A step must be a whole number of frames, got ${String(delta)}.`);
    this.#playing = false;
    if (this.#timeline === null) return;
    const target = Math.min(this.#timeline.durationFrames, Math.max(0, ticksToFrame(this.#ticks) + delta));
    this.#ticks = frameToTicks(target);
  }

  /**
   * Jump straight to a frame (scrubbing). Frames past either end are held at the
   * end; a fractional frame is refused. Reaching the last frame pauses playback.
   * @param {number} frame
   */
  seek(frame) {
    this.#sync();
    if (!Number.isInteger(frame)) throw new TypeError(`A frame must be an integer, got ${String(frame)}.`);
    if (this.#timeline === null) return;
    const target = Math.min(this.#timeline.durationFrames, Math.max(0, frame));
    this.#ticks = frameToTicks(target);
    if (this.#ticks >= this.#timeline.durationTicks) this.#playing = false;
  }

  /**
   * Advance the playback clock by `elapsedTicks` (600 per second) while playing.
   * Reaching the end pauses on the last frame.
   * @param {number} elapsedTicks a non-negative integer
   */
  advance(elapsedTicks) {
    this.#sync();
    if (!Number.isInteger(elapsedTicks) || elapsedTicks < 0) {
      throw new RangeError(`Elapsed time must be a non-negative whole number of ticks, got ${String(elapsedTicks)}.`);
    }
    const timeline = this.#timeline;
    if (!this.#playing || timeline === null) return;
    this.#ticks = Math.min(timeline.durationTicks, this.#ticks + elapsedTicks);
    if (this.#ticks >= timeline.durationTicks) this.#playing = false;
  }

  /** What the transport shows: an explicit empty state, or the playhead and drawing state. */
  view() {
    this.#sync();
    const timeline = this.#timeline;
    if (timeline === null) return { state: /** @type {const} */ ('empty'), message: PREVIEW_EMPTY_MESSAGE };
    const frame = ticksToFrame(this.#ticks);
    return {
      state: /** @type {const} */ ('open'),
      sceneId: timeline.sceneId,
      playing: this.#playing,
      frame,
      ticks: this.#ticks,
      fps: timeline.fps,
      durationFrames: timeline.durationFrames,
      durationTicks: timeline.durationTicks,
      hasStrokes: timeline.strokes.length > 0,
      drawing: frameState(timeline, frame),
    };
  }

  /** The current frame as an RGBA bitmap, or null when no scene is open. */
  render() {
    this.#sync();
    if (this.#timeline === null) return null;
    return renderFrameToBitmap(this.#timeline, ticksToFrame(this.#ticks), this.#layerRasters, this.#pen);
  }
}
