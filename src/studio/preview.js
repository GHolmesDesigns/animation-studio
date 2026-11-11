// @ts-check
import { createHash } from 'node:crypto';
import { ProjectPreview } from '../project/index.js';
import { resolveSceneFrame } from '../project/export-compose.js';
import { videoDurationTicks } from '../project/cues.js';
import { ticksToFrame } from '../scene/timeline.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { studioError } from './paths.js';

/**
 * @typedef {import('../project/io.js').Project} Project
 * @typedef {import('./paths.js').StudioError} StudioError
 */

/**
 * Render one project-absolute preview frame through ProjectPreview (same engine path).
 * @param {Project} project
 * @param {number} projectFrame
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
 * } | { ok: false, errors: StudioError[] }}
 */
export function renderStudioPreviewFrame(project, projectFrame) {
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
  if (projectFrame >= durationFrames) {
    return {
      ok: false,
      errors: [studioError(
        'preview.range',
        '/frame',
        `Frame ${projectFrame} is outside the project range [0, ${durationFrames}).`,
      )],
    };
  }

  const resolved = resolveSceneFrame(project.scenes, projectFrame);
  if (resolved === null) {
    return {
      ok: false,
      errors: [studioError('preview.range', '/frame', `No scene covers frame ${projectFrame}.`)],
    };
  }

  const preview = new ProjectPreview(project, resolved.scene.scene.id);
  preview.seek(resolved.localFrame);
  const bitmap = preview.render();
  if (bitmap === null) {
    return {
      ok: false,
      errors: [studioError('preview.failed', '/frame', 'The preview renderer returned no bitmap.')],
    };
  }
  const sha256 = createHash('sha256').update(bitmap.data).digest('hex');
  return {
    ok: true,
    projectFrame,
    sceneId: resolved.scene.scene.id,
    localFrame: resolved.localFrame,
    held: resolved.held,
    width: bitmap.width,
    height: bitmap.height,
    data: bitmap.data,
    sha256,
    durationFrames,
  };
}

/**
 * @param {Project} project
 * @param {number} projectFrame
 * @param {'png' | 'rgba'} format
 */
export function encodeStudioPreviewFrame(project, projectFrame, format) {
  const frame = renderStudioPreviewFrame(project, projectFrame);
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
