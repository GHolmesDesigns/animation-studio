// @ts-check
// Compose project-absolute export frames from a frozen snapshot (decision 0011).
//
// Drawing always comes from renderFrame. This module only chooses the scene,
// local frame, and export size so preview and export stay on one frame source.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadLayerRasters } from '../scene/layer-rasters.js';
import { decodePng } from '../scene/png-decode.js';
import { BACKGROUND, createTarget, renderFrame } from '../scene/render-frame.js';
import { mixPlan } from '../scene/mix-plan.js';
import { TICKS_PER_FRAME, ticksToFrame } from '../scene/timeline.js';
import { videoDurationTicks } from './cues.js';
import { DEFAULT_REVEAL_DURATION_TICKS, wipePixelVisible } from './reveal.js';

/** Agreed visual tolerance for decoded MP4 samples vs raw export frames. */
export const DECODED_FRAME_MAX_MEAN_ABS_ERROR = 8;
export const DECODED_FRAME_MAX_CHANNEL_DELTA = 48;

/** @type {WeakMap<object, ReadonlyMap<string, import('../scene/layer-rasters.js').LayerRaster>>} */
const LAYER_RASTER_CACHE = new WeakMap();
/** @type {WeakMap<object, import('../scene/pen.js').PenSprite | null>} */
const PEN_CACHE = new WeakMap();

/**
 * @param {import('../scene/png-decode.js').Bitmap} bitmap
 */
function rgbaOf(bitmap) {
  if (bitmap.channels === 4) return bitmap.data;
  const out = new Uint8Array(bitmap.width * bitmap.height * 4);
  for (let i = 0, p = 0; i < bitmap.data.length; i += 3, p += 4) {
    out[p] = bitmap.data[i];
    out[p + 1] = bitmap.data[i + 1];
    out[p + 2] = bitmap.data[i + 2];
    out[p + 3] = 255;
  }
  return out;
}

/**
 * Load (and cache) layer rasters for a project scene entry.
 * @param {ProjectScene} entry
 */
function layerRastersForScene(entry) {
  const cached = LAYER_RASTER_CACHE.get(entry);
  if (cached) return cached;
  const rasters = loadLayerRasters(entry.scene);
  LAYER_RASTER_CACHE.set(entry, rasters);
  return rasters;
}

/**
 * Load the frozen pen sprite for a snapshot (null when the cut has no pen).
 * Reads the pinned PNG under the snapshot folder — never the repository default.
 * @param {RenderSnapshot} snapshot
 * @returns {import('../scene/pen.js').PenSprite | null}
 */
export function penForSnapshot(snapshot) {
  if (PEN_CACHE.has(snapshot)) {
    return /** @type {import('../scene/pen.js').PenSprite | null} */ (PEN_CACHE.get(snapshot));
  }
  const pin = snapshot.document.pen;
  if (pin === null) {
    PEN_CACHE.set(snapshot, null);
    return null;
  }
  const bytes = readFileSync(join(snapshot.directory, ...pin.file.split('/')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== pin.sha256) {
    throw new Error(`Frozen pen "${pin.id}" digest mismatch.`);
  }
  const bitmap = decodePng(bytes);
  if (pin.tipAnchor.x < 0 || pin.tipAnchor.y < 0
    || pin.tipAnchor.x >= bitmap.width || pin.tipAnchor.y >= bitmap.height) {
    throw new Error(`Frozen pen "${pin.id}" tip anchor lies outside the sprite.`);
  }
  /** @type {import('../scene/pen.js').PenSprite['shadow']} */
  let shadow = null;
  if (pin.shadowFile !== null && pin.shadowSha256 !== null) {
    const shadowBytes = readFileSync(join(snapshot.directory, ...pin.shadowFile.split('/')));
    const shadowDigest = createHash('sha256').update(shadowBytes).digest('hex');
    if (shadowDigest !== pin.shadowSha256) {
      throw new Error(`Frozen pen "${pin.id}" shadow digest mismatch.`);
    }
    const shadowBitmap = decodePng(shadowBytes);
    shadow = Object.freeze({
      file: pin.shadowFile,
      sha256: shadowDigest,
      width: shadowBitmap.width,
      height: shadowBitmap.height,
      data: rgbaOf(shadowBitmap),
      pngBytes: shadowBytes,
    });
  }
  /** @type {import('../scene/pen.js').PenSprite} */
  const pen = Object.freeze({
    id: pin.id,
    file: pin.file,
    sha256: digest,
    width: bitmap.width,
    height: bitmap.height,
    data: rgbaOf(bitmap),
    pngBytes: bytes,
    tipAnchor: Object.freeze({ ...pin.tipAnchor }),
    rest: Object.freeze({ ...pin.rest }),
    liftOffset: Object.freeze({ ...pin.liftOffset }),
    scale: pin.scale,
    shadow,
  });
  PEN_CACHE.set(snapshot, pen);
  return pen;
}

/**
 * @typedef {import('./snapshot.js').RenderSnapshot} RenderSnapshot
 * @typedef {import('./io.js').ProjectScene} ProjectScene
 * @typedef {{ width: number, height: number, data: Uint8Array }} Bitmap
 * @typedef {{
 *   projectFrame: number,
 *   sceneId: string | null,
 *   localFrame: number | null,
 *   held: boolean,
 *   source: Bitmap,
 *   output: Bitmap,
 * }} ComposedFrame
 */

/**
 * Project-absolute frame count for the exported file (half-open end).
 * @param {Pick<RenderSnapshot, 'scenes' | 'document'>} snapshot
 */
export function exportFrameCount(snapshot) {
  const videoFrames = ticksToFrame(videoDurationTicks({ scenes: snapshot.scenes }));
  const narration = snapshot.document.narration;
  const narrationFrames = narration === null ? 0 : ticksToFrame(narration.durationTicks);
  return Math.max(videoFrames, narrationFrames);
}

/**
 * Mix plan for the frozen narration (same contract as preview).
 * @param {Pick<RenderSnapshot, 'document'>} snapshot
 */
export function snapshotMixPlan(snapshot) {
  return mixPlan({ narration: snapshot.document.narration, music: snapshot.document.music });
}

/**
 * Pick the scene and local frame for a project-absolute frame.
 * Later overlapping scenes win. After the last drawn frame, the last scene's
 * final local frame is held until the export ends.
 * @param {ReadonlyArray<ProjectScene>} scenes
 * @param {number} projectFrame
 * @returns {{ scene: ProjectScene, localFrame: number, held: boolean } | null}
 */
export function resolveSceneFrame(scenes, projectFrame) {
  if (!Number.isInteger(projectFrame) || projectFrame < 0 || scenes.length === 0) return null;

  /** @type {{ scene: ProjectScene, localFrame: number, held: boolean } | null} */
  let covering = null;
  /** @type {{ scene: ProjectScene, endFrame: number } | null} */
  let lastEnded = null;

  for (const scene of scenes) {
    const cueFrame = ticksToFrame(scene.cueTicks);
    const durationFrames = scene.timeline.durationFrames;
    const endExclusive = cueFrame + durationFrames;
    if (projectFrame >= cueFrame && projectFrame < endExclusive) {
      covering = {
        scene,
        localFrame: projectFrame - cueFrame,
        held: false,
      };
    }
    if (projectFrame >= endExclusive) {
      if (lastEnded === null || endExclusive >= lastEnded.endFrame) {
        lastEnded = { scene, endFrame: endExclusive };
      }
    }
  }

  if (covering !== null) return covering;
  if (lastEnded !== null) {
    return {
      scene: lastEnded.scene,
      localFrame: lastEnded.scene.timeline.durationFrames,
      held: true,
    };
  }
  return null;
}

/**
 * Nearest-neighbour scale. Used for exact integer multiples (320×180 → 1920×1080).
 * @param {Uint8Array} src
 * @param {number} sw
 * @param {number} sh
 * @param {number} dw
 * @param {number} dh
 */
export function scaleNearest(src, sw, sh, dw, dh) {
  if (src.length !== sw * sh * 4) {
    throw new RangeError(`Source buffer must be ${sw}×${sh} RGBA.`);
  }
  const out = new Uint8Array(dw * dh * 4);
  for (let y = 0; y < dh; y += 1) {
    const sy = Math.min(sh - 1, Math.floor((y * sh) / dh));
    for (let x = 0; x < dw; x += 1) {
      const sx = Math.min(sw - 1, Math.floor((x * sw) / dw));
      const si = (sy * sw + sx) * 4;
      const di = (y * dw + x) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }
  return out;
}

/**
 * Fit a source bitmap into the export frame. Exact integer scale uses
 * nearest-neighbour fill; otherwise letterbox on white with nearest-neighbour.
 * @param {Bitmap} source
 * @param {number} width
 * @param {number} height
 * @returns {Bitmap}
 */
export function fitToExportSize(source, width, height) {
  const { width: sw, height: sh, data } = source;
  if (sw === width && sh === height) {
    return { width, height, data: new Uint8Array(data) };
  }
  if (width % sw === 0 && height % sh === 0 && width / sw === height / sh) {
    return { width, height, data: scaleNearest(data, sw, sh, width, height) };
  }

  const scale = Math.max(1, Math.min(Math.floor(width / sw), Math.floor(height / sh)));
  const dw = sw * scale;
  const dh = sh * scale;
  const scaled = scaleNearest(data, sw, sh, dw, dh);
  const out = new Uint8Array(width * height * 4);
  for (let i = 0; i < out.length; i += 4) out.set(BACKGROUND, i);
  const ox = Math.floor((width - dw) / 2);
  const oy = Math.floor((height - dh) / 2);
  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const si = (y * dw + x) * 4;
      const di = ((oy + y) * width + (ox + x)) * 4;
      out[di] = scaled[si];
      out[di + 1] = scaled[si + 1];
      out[di + 2] = scaled[si + 2];
      out[di + 3] = scaled[si + 3];
    }
  }
  return { width, height, data: out };
}

/**
 * Left-to-right wipe from the finished picture into the next one.
 * Same front as an object wipe (decision 0031): a pixel is the incoming
 * picture when `wipePixelVisible` says so. The pen is not in either bitmap.
 * @param {Bitmap} outgoing
 * @param {Bitmap} incoming
 * @param {number} elapsed
 * @param {number} duration
 * @returns {Bitmap}
 */
function blendSceneWipe(outgoing, incoming, elapsed, duration) {
  const { width, height } = incoming;
  const data = new Uint8Array(width * height * 4);
  const from = outgoing.data;
  const to = incoming.data;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const src = wipePixelVisible('left-to-right', x, y, width, height, elapsed, duration) ? to : from;
      const i = (y * width + x) * 4;
      data[i] = src[i];
      data[i + 1] = src[i + 1];
      data[i + 2] = src[i + 2];
      data[i + 3] = src[i + 3];
    }
  }
  return { width, height, data };
}

/** Find the outgoing picture needed by an active incoming wipe.
 * @param {ReadonlyArray<ProjectScene>} scenes @param {number} sceneIndex @param {number} localFrame */
export function incomingWipeSource(scenes, sceneIndex, localFrame) {
  const scene = scenes[sceneIndex];
  const previous = scenes[sceneIndex - 1];
  if (!scene || !previous || scene.transitionIn === 'cut' || localFrame < 0
    || localFrame >= DEFAULT_REVEAL_DURATION_TICKS / TICKS_PER_FRAME
    || previous.timeline.canvas.width !== scene.timeline.canvas.width
    || previous.timeline.canvas.height !== scene.timeline.canvas.height) return null;
  return previous;
}

/** Render the same incoming transition for the studio and frozen export.
 * @param {ReadonlyArray<ProjectScene>} scenes @param {number} sceneIndex @param {number} localFrame */
export function renderIncomingWipe(scenes, sceneIndex, localFrame) {
  const previous = incomingWipeSource(scenes, sceneIndex, localFrame);
  const scene = scenes[sceneIndex];
  if (!previous || !scene) return null;
  const outgoing = renderFrame(createTarget(previous.timeline.canvas.width, previous.timeline.canvas.height),
    previous.timeline, previous.timeline.durationFrames, layerRastersForScene(previous), null);
  const incoming = renderFrame(createTarget(scene.timeline.canvas.width, scene.timeline.canvas.height),
    scene.timeline, localFrame, layerRastersForScene(scene), null);
  return blendSceneWipe(outgoing, incoming, localFrame * TICKS_PER_FRAME, DEFAULT_REVEAL_DURATION_TICKS);
}

/**
 * Render one project-absolute frame at the snapshot's export size.
 * The first 15 frames of a scene with an incoming wipe are a left-to-right
 * wipe from the previous scene's finished picture, with the pen off
 * (decision 0064).
 * @param {RenderSnapshot} snapshot
 * @param {number} projectFrame
 * @returns {ComposedFrame}
 */
export function composeExportFrame(snapshot, projectFrame) {
  const { width, height } = snapshot.document.export;
  const resolved = resolveSceneFrame(snapshot.scenes, projectFrame);
  if (resolved === null) {
    const blank = createTarget(
      snapshot.scenes[0]?.timeline.canvas.width ?? width,
      snapshot.scenes[0]?.timeline.canvas.height ?? height,
    );
    for (let i = 0; i < blank.data.length; i += 4) blank.data.set(BACKGROUND, i);
    return {
      projectFrame,
      sceneId: null,
      localFrame: null,
      held: true,
      source: blank,
      output: fitToExportSize(blank, width, height),
    };
  }

  const local = Math.min(resolved.localFrame, resolved.scene.timeline.durationFrames);
  const sceneIndex = snapshot.scenes.indexOf(resolved.scene);
  if (sceneIndex > 0 && !resolved.held) {
    const source = renderIncomingWipe(snapshot.scenes, sceneIndex, projectFrame - ticksToFrame(resolved.scene.cueTicks));
    if (source) {
      return {
        projectFrame,
        sceneId: resolved.scene.scene.id,
        localFrame: local,
        held: false,
        source,
        output: fitToExportSize(source, width, height),
      };
    }
  }

  const source = renderFrame(
    createTarget(resolved.scene.timeline.canvas.width, resolved.scene.timeline.canvas.height),
    resolved.scene.timeline,
    local,
    layerRastersForScene(resolved.scene),
    penForSnapshot(snapshot),
  );
  return {
    projectFrame,
    sceneId: resolved.scene.scene.id,
    localFrame: local,
    held: resolved.held,
    source,
    output: fitToExportSize(source, width, height),
  };
}

/**
 * SHA-256 of a raw export-sized RGBA frame (exact, fixed-environment).
 * @param {Bitmap} bitmap
 */
export function rawFrameSha256(bitmap) {
  return createHash('sha256').update(bitmap.data).digest('hex');
}

/**
 * Compare a decoded RGB/RGBA buffer to a raw export frame.
 * @param {Uint8Array} decoded
 * @param {Bitmap} raw
 * @param {{ channels?: number }} [options]
 */
export function measureDecodedTolerance(decoded, raw, options = {}) {
  const channels = options.channels ?? 3;
  const expected = raw.width * raw.height * channels;
  if (decoded.length < expected) {
    return {
      ok: false,
      meanAbsError: Infinity,
      maxChannelDelta: Infinity,
      message: `Decoded buffer is shorter than ${raw.width}×${raw.height}×${channels}.`,
    };
  }
  let sum = 0;
  let max = 0;
  const pixels = raw.width * raw.height;
  for (let i = 0; i < pixels; i += 1) {
    for (let c = 0; c < 3; c += 1) {
      const delta = Math.abs(decoded[i * channels + c] - raw.data[i * 4 + c]);
      sum += delta;
      if (delta > max) max = delta;
    }
  }
  const meanAbsError = sum / (pixels * 3);
  const ok = meanAbsError <= DECODED_FRAME_MAX_MEAN_ABS_ERROR
    && max <= DECODED_FRAME_MAX_CHANNEL_DELTA;
  return { ok, meanAbsError, maxChannelDelta: max };
}

/**
 * Absolute project frame for a scene or object cue (same helpers preview uses).
 * @param {number} cueTicks
 */
export function cueProjectFrame(cueTicks) {
  if (cueTicks % TICKS_PER_FRAME !== 0) {
    throw new RangeError('Cue ticks must land on a whole frame.');
  }
  return ticksToFrame(cueTicks);
}
