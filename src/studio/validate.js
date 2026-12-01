// @ts-check
import { TICKS_PER_FRAME } from '../scene/timeline.js';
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
 * @param {'project' | 'proposal'} [kind]
 * @returns {{ ok: true, value: string } | { ok: false, errors: StudioError[] }}
 */
export function decodePathSegment(segment, kind = 'project') {
  try {
    return { ok: true, value: decodeURIComponent(segment) };
  } catch {
    if (kind === 'proposal') {
      return {
        ok: false,
        errors: [studioError('proposal.not-found', '/proposal', 'Proposal not found.')],
      };
    }
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
}

/**
 * @param {unknown} body
 * @returns {{ ok: true, body: { regionId: string, note: string } } | { ok: false, errors: StudioError[] }}
 */
export function parseResolveRegionBody(body) {
  if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/', 'Body must be a JSON object with regionId.')],
    };
  }
  /** @type {Record<string, unknown>} */
  const record = /** @type {Record<string, unknown>} */ (body);
  for (const key of Object.keys(record)) {
    if (key !== 'regionId' && key !== 'note') {
      return {
        ok: false,
        errors: [studioError('body.invalid', `/${key}`, `Unknown field "${key}".`)],
      };
    }
  }
  if (typeof record.regionId !== 'string' || !/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(record.regionId)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/regionId', 'regionId must be a short id.')],
    };
  }
  if (record.note !== undefined && typeof record.note !== 'string') {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/note', 'note must be a string when set.')],
    };
  }
  return {
    ok: true,
    body: {
      regionId: record.regionId,
      note: typeof record.note === 'string' ? record.note.slice(0, 500) : '',
    },
  };
}

/**
 * @param {unknown} body
 * @returns {{ ok: true, body: { pathId: string } } | { ok: false, errors: StudioError[] }}
 */
export function parsePathActionBody(body) {
  if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/', 'Body must be a JSON object with pathId.')],
    };
  }
  /** @type {Record<string, unknown>} */
  const record = /** @type {Record<string, unknown>} */ (body);
  for (const key of Object.keys(record)) {
    if (key !== 'pathId') {
      return {
        ok: false,
        errors: [studioError('body.invalid', `/${key}`, `Unknown field "${key}".`)],
      };
    }
  }
  if (typeof record.pathId !== 'string' || !/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(record.pathId)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/pathId', 'pathId must be a short id.')],
    };
  }
  return { ok: true, body: { pathId: record.pathId } };
}

const TIMING_ID = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;

/**
 * @typedef {{ action: 'scene-cue', body: { sceneId: string, cueTicks: number } }} SceneCueRequest
 * @typedef {{ action: 'scene-hold', body: { sceneId: string, holdTicks: number } }} SceneHoldRequest
 * @typedef {{ action: 'object-cue', body: { sceneId: string, layerId: string, cueTicks: number } }} ObjectCueRequest
 * @typedef {{ action: 'object-duration', body: { sceneId: string, layerId: string, durationTicks: number | null } }} ObjectDurationRequest
 * @typedef {{ action: 'object-anchor', body: { sceneId: string, layerId: string, wordIndex: number | null } }} ObjectAnchorRequest
 * @typedef {SceneCueRequest | SceneHoldRequest | ObjectCueRequest | ObjectDurationRequest | ObjectAnchorRequest} TimingRequest
 */

/**
 * @param {unknown} body
 * @param {ReadonlyArray<string>} allowed
 * @returns {{ ok: true, record: Record<string, unknown> } | { ok: false, errors: StudioError[] }}
 */
function parseTimingRecord(body, allowed) {
  if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/', 'Body must be a JSON object.')],
    };
  }
  /** @type {Record<string, unknown>} */
  const record = /** @type {Record<string, unknown>} */ (body);
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      return {
        ok: false,
        errors: [studioError('body.invalid', `/${key}`, `Unknown field "${key}".`)],
      };
    }
  }
  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      return {
        ok: false,
        errors: [studioError('body.invalid', `/${key}`, `Field "${key}" is required.`)],
      };
    }
  }
  return { ok: true, record };
}

/**
 * @param {unknown} value
 * @param {string} field
 * @returns {{ ok: true, id: string } | { ok: false, errors: StudioError[] }}
 */
function parseTimingId(value, field) {
  if (typeof value !== 'string' || !TIMING_ID.test(value)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', `/${field}`, `${field} must be a short id.`)],
    };
  }
  return { ok: true, id: value };
}

/**
 * Scene cues, holds, and object cues land on a whole frame.
 * Draw durations are a positive integer tick count, which may fall between frames.
 * @param {unknown} value
 * @param {string} field
 * @param {'frame' | 'duration'} kind
 * @returns {{ ok: true, ticks: number } | { ok: false, errors: StudioError[] }}
 */
function parseTimingTicks(value, field, kind) {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    const message = kind === 'frame'
      ? `${field} must be a non-negative multiple of one frame (${TICKS_PER_FRAME} ticks).`
      : `${field} must be a positive integer number of ticks.`;
    return { ok: false, errors: [studioError('body.invalid', `/${field}`, message)] };
  }
  if (kind === 'frame') {
    if (value < 0 || value % TICKS_PER_FRAME !== 0) {
      return {
        ok: false,
        errors: [studioError(
          'body.invalid',
          `/${field}`,
          `${field} must be a non-negative multiple of one frame (${TICKS_PER_FRAME} ticks).`,
        )],
      };
    }
    return { ok: true, ticks: value };
  }
  if (value <= 0) {
    return {
      ok: false,
      errors: [studioError(
        'body.invalid',
        `/${field}`,
        `${field} must be a positive integer number of ticks.`,
      )],
    };
  }
  return { ok: true, ticks: value };
}

/**
 * @param {string} action
 * @param {unknown} body
 * @returns {{ ok: true, request: TimingRequest } | { ok: false, errors: StudioError[] }}
 */
export function parseTimingBody(action, body) {
  if (action === 'scene-cue' || action === 'scene-hold') {
    const field = action === 'scene-cue' ? 'cueTicks' : 'holdTicks';
    const parsed = parseTimingRecord(body, ['sceneId', field]);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    const ticks = parseTimingTicks(parsed.record[field], field, 'frame');
    if (!ticks.ok) return ticks;
    if (action === 'scene-cue') {
      return { ok: true, request: { action, body: { sceneId: sceneId.id, cueTicks: ticks.ticks } } };
    }
    return { ok: true, request: { action, body: { sceneId: sceneId.id, holdTicks: ticks.ticks } } };
  }

  if (action === 'object-cue' || action === 'object-duration') {
    const field = action === 'object-cue' ? 'cueTicks' : 'durationTicks';
    const parsed = parseTimingRecord(body, ['sceneId', 'layerId', field]);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    const layerId = parseTimingId(parsed.record.layerId, 'layerId');
    if (!layerId.ok) return layerId;
    if (action === 'object-duration' && parsed.record.durationTicks === null) {
      return {
        ok: true,
        request: {
          action,
          body: { sceneId: sceneId.id, layerId: layerId.id, durationTicks: null },
        },
      };
    }
    const ticks = parseTimingTicks(parsed.record[field], field, action === 'object-cue' ? 'frame' : 'duration');
    if (!ticks.ok) return ticks;
    if (action === 'object-cue') {
      return {
        ok: true,
        request: { action, body: { sceneId: sceneId.id, layerId: layerId.id, cueTicks: ticks.ticks } },
      };
    }
    return {
      ok: true,
      request: { action, body: { sceneId: sceneId.id, layerId: layerId.id, durationTicks: ticks.ticks } },
    };
  }

  if (action === 'object-anchor') {
    const parsed = parseTimingRecord(body, ['sceneId', 'layerId', 'wordIndex']);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    const layerId = parseTimingId(parsed.record.layerId, 'layerId');
    if (!layerId.ok) return layerId;
    const wordIndex = parsed.record.wordIndex;
    if (wordIndex !== null && (typeof wordIndex !== 'number' || !Number.isInteger(wordIndex) || wordIndex < 0)) {
      return {
        ok: false,
        errors: [studioError(
          'body.invalid',
          '/wordIndex',
          'wordIndex must be a non-negative integer, or null to clear the anchor.',
        )],
      };
    }
    return {
      ok: true,
      request: {
        action,
        body: { sceneId: sceneId.id, layerId: layerId.id, wordIndex: /** @type {number | null} */ (wordIndex) },
      },
    };
  }

  return {
    ok: false,
    errors: [studioError('route.not-found', '/timing', 'Not found.')],
  };
}

/**
 * @typedef {{ action: 'stack-order', body: { sceneId: string, layerIds: ReadonlyArray<string> } }} StackOrderRequest
 * @typedef {{ action: 'layer-hidden', body: { sceneId: string, layerId: string, hidden: boolean } }} LayerHiddenRequest
 * @typedef {{ action: 'layer-lock', body: { sceneId: string, layerId: string, locked: boolean } }} LayerLockRequest
 * @typedef {StackOrderRequest | LayerHiddenRequest | LayerLockRequest} LayerRequest
 */

/**
 * @param {string} action
 * @param {unknown} body
 * @returns {{ ok: true, request: LayerRequest } | { ok: false, errors: StudioError[] }}
 */
export function parseLayerBody(action, body) {
  if (action === 'stack-order') {
    const parsed = parseTimingRecord(body, ['sceneId', 'layerIds']);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    const layerIds = parsed.record.layerIds;
    if (!Array.isArray(layerIds) || layerIds.length === 0) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/layerIds', 'layerIds must be a non-empty array of layer ids.')],
      };
    }
    /** @type {string[]} */
    const ids = [];
    for (let i = 0; i < layerIds.length; i += 1) {
      const id = layerIds[i];
      if (typeof id !== 'string' || !TIMING_ID.test(id)) {
        return {
          ok: false,
          errors: [studioError('body.invalid', `/layerIds/${i}`, 'Each layer id must be a short id.')],
        };
      }
      ids.push(id);
    }
    return { ok: true, request: { action, body: { sceneId: sceneId.id, layerIds: ids } } };
  }

  if (action === 'layer-hidden' || action === 'layer-lock') {
    const field = action === 'layer-hidden' ? 'hidden' : 'locked';
    const parsed = parseTimingRecord(body, ['sceneId', 'layerId', field]);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    const layerId = parseTimingId(parsed.record.layerId, 'layerId');
    if (!layerId.ok) return layerId;
    const value = parsed.record[field];
    if (typeof value !== 'boolean') {
      return {
        ok: false,
        errors: [studioError('body.invalid', `/${field}`, `${field} must be a boolean.`)],
      };
    }
    if (action === 'layer-hidden') {
      return {
        ok: true,
        request: {
          action,
          body: { sceneId: sceneId.id, layerId: layerId.id, hidden: value },
        },
      };
    }
    return {
      ok: true,
      request: {
        action,
        body: { sceneId: sceneId.id, layerId: layerId.id, locked: value },
      },
    };
  }

  return {
    ok: false,
    errors: [studioError('route.not-found', '/layers', 'Not found.')],
  };
}
