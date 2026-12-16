// @ts-check
// Read-only Compose still of the selected scene's cue through the existing
// preview path. This file does not write timing and does not start an export.
// It never owns Animate's playhead, scrub, or timing fields.

import { cuePreviewFrame, TICKS_PER_FRAME } from './scene-timing.js';
import { formatMoment } from './time.js';

/**
 * @typedef {{
 *   ok: true,
 *   blob: Blob,
 *   frame: number,
 *   url: string,
 * } | {
 *   ok: false,
 *   message: string,
 *   status?: number,
 * }} ComposePreviewResult
 */

/**
 * Cue ticks for one scene on the project summary. Missing scenes are 0.
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 */
export function composeSceneCueTicks(project, sceneId) {
  const wanted = typeof sceneId === 'string' ? sceneId.trim() : '';
  if (wanted === '') return 0;
  const rows = Array.isArray(project?.scenes) ? project.scenes : [];
  const scene = rows.find((row) => row && typeof row === 'object' && row.id === wanted);
  if (!scene || typeof scene.cueTicks !== 'number' || !Number.isInteger(scene.cueTicks) || scene.cueTicks < 0) {
    return 0;
  }
  return scene.cueTicks;
}

/**
 * Project-absolute preview frame for the selected Compose scene's cue.
 * Uses the same cuePreviewFrame helper Animate jumps with.
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 */
export function composeSceneCueFrame(project, sceneId) {
  const cueTicks = composeSceneCueTicks(project, sceneId);
  const cueFrames = cueTicks / TICKS_PER_FRAME;
  return cuePreviewFrame(Number.isInteger(cueFrames) ? cueFrames : 0);
}

/** A completed scene frame, scoped to that scene even if another overlaps it.
 * @param {Record<string, any> | null | undefined} project @param {string} sceneId */
export function composeSceneFinishedFrame(project, sceneId) {
  const scene = Array.isArray(project?.scenes) ? project.scenes.find((row) => row?.id === sceneId) : null;
  if (!scene || !Number.isInteger(scene.cueTicks) || !Number.isInteger(scene.durationTicks) || scene.durationTicks <= 0) return null;
  const frame = Math.ceil((scene.cueTicks + scene.durationTicks) / TICKS_PER_FRAME) - 1;
  return frame >= 0 && frame * TICKS_PER_FRAME >= scene.cueTicks ? frame : null;
}

/**
 * Existing studio preview path for one PNG frame. No second renderer.
 * @param {string} projectId
 * @param {number} frame
 */
export function composePreviewPath(projectId, frame) {
  const id = String(projectId ?? '');
  const clamped = Number.isInteger(frame) && frame >= 0 ? frame : 0;
  return `/api/projects/${encodeURIComponent(id)}/preview?frame=${clamped}&format=png`;
}

/**
 * Visible status under the Compose still. Empty clears it.
 * @param {{ textContent?: string, hidden?: boolean } | null | undefined} status
 * @param {string} text
 */
export function setComposePreviewStatus(status, text) {
  if (!status) return;
  const message = String(text ?? '');
  status.textContent = message;
  status.hidden = message === '';
}

/**
 * Fetch one Compose still. Callers keep Animate playhead state separate.
 * @param {{
 *   projectId: string,
 *   frame: number,
 *   sceneId?: string,
 *   signal?: AbortSignal,
 *   fetch?: typeof fetch,
 * }} options
 * @returns {Promise<ComposePreviewResult>}
 */
export async function fetchComposePreviewPng(options) {
  const projectId = String(options.projectId ?? '').trim();
  const frame = Number.isInteger(options.frame) && options.frame >= 0 ? options.frame : 0;
  if (projectId === '') {
    return { ok: false, message: 'No project is open for preview.' };
  }
  const url = composePreviewPath(projectId, frame) + (options.sceneId ? '&scene=' + encodeURIComponent(options.sceneId) : '');
  const fetchImpl = options.fetch ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return { ok: false, message: 'Preview is unavailable in this environment.' };
  }
  try {
    const response = await fetchImpl(url, {
      signal: options.signal,
      headers: { Accept: 'image/png' },
    });
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        message: `Could not load the scene preview at ${formatMoment(frame * TICKS_PER_FRAME)}.`,
      };
    }
    const blob = await response.blob();
    return { ok: true, blob, frame, url };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    const message = error instanceof Error && error.message
      ? error.message
      : `Could not load the scene preview at ${formatMoment(frame * TICKS_PER_FRAME)}.`;
    return { ok: false, message };
  }
}
