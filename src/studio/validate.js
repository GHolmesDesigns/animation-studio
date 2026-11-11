// @ts-check
import { studioError } from './paths.js';

/**
 * @typedef {import('./paths.js').StudioError} StudioError
 */

/**
 * @param {unknown} value
 * @returns {{ ok: true, frame: number } | { ok: false, errors: StudioError[] }}
 */
export function parseFrameQuery(value) {
  if (value === undefined || value === null || value === '') {
    return {
      ok: false,
      errors: [studioError('query.invalid', '/frame', 'Query "frame" must be a non-negative integer.')],
    };
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    return {
      ok: false,
      errors: [studioError('query.invalid', '/frame', 'Query "frame" must be a non-negative integer.')],
    };
  }
  const text = String(value);
  if (!/^(0|[1-9][0-9]{0,8})$/.test(text)) {
    return {
      ok: false,
      errors: [studioError('query.invalid', '/frame', 'Query "frame" must be a non-negative integer.')],
    };
  }
  const frame = Number(text);
  if (!Number.isInteger(frame) || frame < 0) {
    return {
      ok: false,
      errors: [studioError('query.invalid', '/frame', 'Query "frame" must be a non-negative integer.')],
    };
  }
  return { ok: true, frame };
}

/**
 * @param {unknown} value
 * @returns {{ ok: true, format: 'png' | 'rgba' } | { ok: false, errors: StudioError[] }}
 */
export function parsePreviewFormat(value) {
  if (value === undefined || value === null || value === '') {
    return { ok: true, format: 'png' };
  }
  if (value === 'png' || value === 'rgba') {
    return { ok: true, format: value };
  }
  return {
    ok: false,
    errors: [studioError('query.invalid', '/format', 'Query "format" must be "png" or "rgba".')],
  };
}

/**
 * @param {unknown} body
 * @returns {{ ok: true, body: { snapshotId?: string, stream?: boolean } } | { ok: false, errors: StudioError[] }}
 */
export function parseExportBody(body) {
  if (body === undefined || body === null) {
    return { ok: true, body: {} };
  }
  if (typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/', 'Export body must be a JSON object.')],
    };
  }
  /** @type {Record<string, unknown>} */
  const record = /** @type {Record<string, unknown>} */ (body);
  const keys = Object.keys(record);
  for (const key of keys) {
    if (key !== 'snapshotId' && key !== 'stream') {
      return {
        ok: false,
        errors: [studioError('body.invalid', `/${key}`, `Unknown field "${key}".`)],
      };
    }
  }
  if (record.snapshotId !== undefined) {
    if (typeof record.snapshotId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(record.snapshotId)) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/snapshotId', 'snapshotId must be a short folder-safe id.')],
      };
    }
  }
  if (record.stream !== undefined && typeof record.stream !== 'boolean') {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/stream', 'stream must be a boolean when set.')],
    };
  }
  /** @type {{ snapshotId?: string, stream?: boolean }} */
  const out = {};
  if (record.snapshotId !== undefined) out.snapshotId = /** @type {string} */ (record.snapshotId);
  if (record.stream !== undefined) out.stream = /** @type {boolean} */ (record.stream);
  return { ok: true, body: out };
}

/**
 * Decode a URL path segment; malformed encoding is not found.
 * @param {string} segment
 * @returns {{ ok: true, value: string } | { ok: false, errors: StudioError[] }}
 */
export function decodePathSegment(segment) {
  try {
    return { ok: true, value: decodeURIComponent(segment) };
  } catch {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
}
