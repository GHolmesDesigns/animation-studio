// @ts-check
import { createHash } from 'node:crypto';
import { openProjectPreview } from '../project/index.js';
import { renderIncomingWipe, resolveSceneFrame, scaleNearest } from '../project/export-compose.js';
import { videoDurationTicks } from '../project/cues.js';
import { ticksToFrame } from '../scene/timeline.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { studioError } from './paths.js';

/**
 * @typedef {import('../project/io.js').Project} Project
 * @typedef {import('./paths.js').StudioError} StudioError
 */

/** Largest preview edge before PNG encode (decision 0015). Full-res stays on export. */
export const STUDIO_PREVIEW_MAX_WIDTH = 960;
export const STUDIO_PREVIEW_MAX_HEIGHT = 540;
/** Documented bound for one studio preview frame request (decision 0015). */
export const STUDIO_PREVIEW_BUDGET_MS = 2000;

/**
 * Fit a bitmap into the studio preview budget with nearest-neighbour scale.
 * @param {{ width: number, height: number, data: Uint8Array }} bitmap
 */
export function fitStudioPreviewBitmap(bitmap) {
  const { width, height, data } = bitmap;
  if (width <= STUDIO_PREVIEW_MAX_WIDTH && height <= STUDIO_PREVIEW_MAX_HEIGHT) {
    return { width, height, data };
  }
  const scale = Math.min(STUDIO_PREVIEW_MAX_WIDTH / width, STUDIO_PREVIEW_MAX_HEIGHT / height);
  const dw = Math.max(1, Math.round(width * scale));
  const dh = Math.max(1, Math.round(height * scale));
  return { width: dw, height: dh, data: scaleNearest(data, width, height, dw, dh) };
}

/**
 * Render one project-absolute preview frame through ProjectPreview (same engine path).
 * @param {Project} project
 * @param {number} projectFrame
 * @param {{ omitPen?: boolean, sceneId?: string, hand?: { resolve: (size?: import('../scene/frame-sizes.js').FrameSize) => import('./hand.js').HandResolution } | null }} [options]
 *   hand is the studio's hand store; omitted draws the placeholder marker.
 * @returns {{
 *   ok: true,
 *   projectFrame: number,
 *   sceneId: string,
 *   localFrame: number,
 *   held: boolean,
 *   width: number,
 *   height: number,
 *   data: Uint8Array,
 *   sha256: string,
 *   durationFrames: number,
 *   elapsedMs: number,
 * } | { ok: false, errors: StudioError[] }}
 */
export function renderStudioPreviewFrame(project, projectFrame, options = {}) {
  const started = performance.now();
  if (!Number.isInteger(projectFrame) || projectFrame < 0) {
    return {
      ok: false,
      errors: [studioError('query.invalid', '/frame', 'Query "frame" must be a non-negative integer.')],
    };
  }
  const durationFrames = ticksToFrame(videoDurationTicks(project));
  if (durationFrames < 1) {
    return {
      ok: false,
      errors: [studioError('preview.empty', '/frame', 'This project has no preview frames.')],
    };
  }
  const inspectedScene = options?.sceneId === undefined ? null
    : project.scenes.find((entry) => entry.scene.id === options.sceneId) ?? null;
  const sceneStart = inspectedScene ? ticksToFrame(inspectedScene.cueTicks) : 0;
  // A read-only scene inspection may show its completed boundary picture.
  // Normal video frames and the export remain in the exclusive project range.
  const sceneBoundary = inspectedScene && inspectedScene.timeline.durationFrames > 0
    && projectFrame === sceneStart + inspectedScene.timeline.durationFrames;
  if (projectFrame >= durationFrames && !(sceneBoundary && projectFrame === durationFrames)) {
    return {
      ok: false,
      errors: [studioError(
        'preview.range',
        '/frame',
        `Frame ${projectFrame} is outside the project range [0, ${durationFrames}).`,
      )],
    };
  }

  // A scene inspection is confined to its own frame range and never changes
  // the normal video resolver or the exported frame.
  let resolved;
  if (options?.sceneId !== undefined) {
    const scene = inspectedScene;
    const start = sceneStart;
    if (!scene || projectFrame < start || (projectFrame >= start + scene.timeline.durationFrames && !sceneBoundary)) {
      return { ok: false, errors: [studioError('preview.scene', '/scene', 'The scene does not cover this frame.')] };
    }
    resolved = { scene, localFrame: projectFrame - start, held: false };
  } else {
    resolved = resolveSceneFrame(project.scenes, projectFrame);
  }
  if (resolved === null) {
    return {
      ok: false,
      errors: [studioError('preview.range', '/frame', `No scene covers frame ${projectFrame}.`)],
    };
  }

  // Scoped scene inspection shows the scene itself. The project clock shows
  // the stored transition, using the same compositor as export.
  const transition = options?.sceneId === undefined && !resolved.held
    ? renderIncomingWipe(project.scenes, project.scenes.indexOf(resolved.scene), resolved.localFrame) : null;

  // An arm too short for this size is still previewed; only export refuses it.
  const hand = options?.omitPen ? { ok: /** @type {const} */ (true), hand: null }
    : options?.hand?.resolve(project.size) ?? { ok: /** @type {const} */ (true), hand: null };
  if (!hand.ok) return hand;
  const opened = openProjectPreview(
    project,
    resolved.scene.scene.id,
    options?.omitPen ? { pen: null } : hand.hand === null ? {} : { pen: hand.hand.pen },
  );
  if (!opened.ok) {
    return {
      ok: false,
      errors: opened.errors.map((e) => studioError(e.code, e.path, e.message)),
    };
  }
  const preview = opened.preview;
  preview.seek(resolved.localFrame);
  const bitmap = transition ?? preview.render();
  if (bitmap === null) {
    return {
      ok: false,
      errors: [studioError('preview.failed', '/frame', 'The preview renderer returned no bitmap.')],
    };
  }
  const fitted = fitStudioPreviewBitmap(bitmap);
  const sha256 = createHash('sha256').update(fitted.data).digest('hex');
  return {
    ok: true,
    projectFrame,
    sceneId: resolved.scene.scene.id,
    localFrame: resolved.localFrame,
    held: resolved.held,
    width: fitted.width,
    height: fitted.height,
    data: fitted.data,
    sha256,
    durationFrames,
    elapsedMs: performance.now() - started,
  };
}

/**
 * @param {Project} project
 * @param {number} projectFrame
 * @param {'png' | 'rgba'} format
 * @param {{ omitPen?: boolean, sceneId?: string, hand?: { resolve: (size?: import('../scene/frame-sizes.js').FrameSize) => import('./hand.js').HandResolution } | null }} [options]
 */
export function encodeStudioPreviewFrame(project, projectFrame, format, options = {}) {
  const frame = renderStudioPreviewFrame(project, projectFrame, options);
  if (!frame.ok) return frame;
  if (format === 'rgba') {
    return {
      ok: /** @type {const} */ (true),
      contentType: 'application/octet-stream',
      body: Buffer.from(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength),
      frame,
    };
  }
  const png = encodePng(frame.data, frame.width, frame.height);
  return {
    ok: /** @type {const} */ (true),
    contentType: 'image/png',
    body: png,
    frame,
  };
}
