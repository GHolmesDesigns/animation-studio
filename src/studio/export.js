// @ts-check
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ProjectSession, RENDERS_DIR } from '../project/index.js';
import { openStudioProject } from './projects.js';
import { studioError } from './paths.js';

/**
 * @typedef {import('./paths.js').StudioError} StudioError
 * @typedef {import('../project/export-mp4.js').ExportOptions} ExportOptions
 */

/**
 * Freeze a render snapshot and export a narrated MP4 without changing project.json.
 * @param {string} projectsDir
 * @param {string} projectId
 * @param {{
 *   snapshotId?: string,
 *   exportOptions?: ExportOptions,
 *   signal?: AbortSignal | null,
 *   onProgress?: (progress: import('../project/export-mp4.js').ExportProgress) => void,
 *   nowTicks?: number,
 *   hand?: { resolve: (size?: import('../scene/frame-sizes.js').FrameSize) => import('./hand.js').HandResolution } | null,
 * }} [options]
 */
export async function exportStudioProject(projectsDir, projectId, options = {}) {
  const opened = openStudioProject(projectsDir, projectId, {
    nowTicks: options.nowTicks,
  });
  if (!opened.ok) return opened;

  // A refused hand stops the export before anything is written (decision 0086),
  // and so does an arm too short for the project's size (decision 0101).
  const hand = options.hand?.resolve(opened.project.size)
    ?? { ok: /** @type {const} */ (true), hand: null };
  if (!hand.ok) return hand;
  if (hand.hand?.shortArm) return { ok: /** @type {const} */ (false), errors: [hand.hand.shortArm] };

  const projectDir = opened.project.directory;
  if (projectDir === null) {
    return {
      ok: false,
      errors: [studioError(
        'snapshot.unsaved',
        '',
        'Save the project before exporting from the studio page.',
      )],
    };
  }

  const projectJsonPath = join(projectDir, 'project.json');
  const beforeHash = existsSync(projectJsonPath)
    ? createHash('sha256').update(readFileSync(projectJsonPath)).digest('hex')
    : null;

  const snapshotId = options.snapshotId
    ?? `studio_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;

  const session = new ProjectSession();
  const reopened = session.open(projectDir);
  if (!reopened.ok) {
    return {
      ok: false,
      errors: reopened.errors.map((error) => ({
        code: error.code,
        path: error.path,
        message: error.message,
      })),
    };
  }

  if (options.signal?.aborted) {
    return {
      ok: false,
      errors: [studioError('export.cancelled', '/export', 'Export was cancelled.')],
    };
  }
  options.onProgress?.({ phase: 'freeze', percent: 0 });

  const frozen = session.freeze(
    snapshotId,
    hand.hand === null ? {} : { penManifest: hand.hand.path },
  );
  if (!frozen.ok) {
    return {
      ok: false,
      errors: frozen.errors.map((error) => ({
        code: error.code,
        path: error.path,
        message: error.message,
      })),
    };
  }

  if (options.signal?.aborted) {
    return {
      ok: false,
      errors: [studioError('export.cancelled', '/export', 'Export was cancelled.')],
    };
  }
  options.onProgress?.({ phase: 'encode', percent: 0, frame: 0 });

  const outputPath = join(projectDir, RENDERS_DIR, snapshotId, 'export.mp4');
  const exported = await session.exportSnapshot(snapshotId, outputPath, {
    ...(options.exportOptions ?? {}),
    signal: options.signal ?? options.exportOptions?.signal ?? null,
    onProgress: options.onProgress ?? options.exportOptions?.onProgress,
  });
  if (!exported.ok) {
    return {
      ok: false,
      errors: exported.errors.map((error) => ({
        code: error.code,
        path: error.path,
        message: error.message,
      })),
    };
  }

  const afterHash = existsSync(projectJsonPath)
    ? createHash('sha256').update(readFileSync(projectJsonPath)).digest('hex')
    : null;
  if (beforeHash !== null && afterHash !== beforeHash) {
    return {
      ok: false,
      errors: [studioError(
        'project.mutated',
        '/project.json',
        'Export unexpectedly changed project.json; the editable project must stay untouched.',
      )],
    };
  }

  const fileSize = statSync(exported.artifact.path).size;
  return {
    ok: /** @type {const} */ (true),
    snapshotId,
    artifact: {
      path: exported.artifact.path,
      folder: dirname(exported.artifact.path),
      frameCount: exported.artifact.frameCount,
      durationSec: exported.artifact.durationSec,
      width: exported.artifact.width,
      height: exported.artifact.height,
      fps: exported.artifact.fps,
      fileSize,
      sha256: exported.artifact.sha256,
    },
  };
}
