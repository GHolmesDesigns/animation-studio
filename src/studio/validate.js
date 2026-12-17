// @ts-check
import { DEFAULT_FRAME_SIZE, frameSizeChoices, isFrameSize } from '../scene/frame-sizes.js';
import { TICKS_PER_FRAME } from '../scene/timeline.js';
import { PROJECT_LIMITS } from '../project/project-schema.js';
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
 * @typedef {{ action: 'scene-phrase', body: { sceneId: string, phrase: string | null } }} ScenePhraseRequest
 * @typedef {{ action: 'scene-cue', body: { sceneId: string, cueTicks: number } }} SceneCueRequest
 * @typedef {{ action: 'scene-hold', body: { sceneId: string, holdTicks: number } }} SceneHoldRequest
 * @typedef {{ action: 'object-visible-from', body: { sceneId: string, layerId: string, visibleFromTicks: number } }} ObjectVisibleFromRequest
 * @typedef {{ action: 'object-cue', body: { sceneId: string, layerId: string, cueTicks: number } }} ObjectCueRequest
 * @typedef {{ action: 'object-duration', body: { sceneId: string, layerId: string, durationTicks: number | null } }} ObjectDurationRequest
 * @typedef {{ action: 'object-anchor', body: { sceneId: string, layerId: string, wordIndex: number | null } }} ObjectAnchorRequest
 * @typedef {ScenePhraseRequest | SceneCueRequest | SceneHoldRequest | ObjectCueRequest | ObjectVisibleFromRequest | ObjectDurationRequest | ObjectAnchorRequest} TimingRequest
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

/** Validate a timeline drag before passing it to the project editor.
 * @param {unknown} body */
export function parseTimelineDragBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: /** @type {const} */ (false), errors: [studioError('body.invalid', '/', 'Body must be a JSON object.')] };
  }
  const kind = /** @type {Record<string, unknown>} */ (body).kind;
  if (kind !== 'scene-boundary' && kind !== 'scene-end' && kind !== 'layer-start' && kind !== 'layer-duration') {
    return { ok: /** @type {const} */ (false), errors: [studioError('body.invalid', '/kind', 'Choose a timeline edit.')] };
  }
  const layer = kind === 'layer-start' || kind === 'layer-duration';
  const parsed = parseTimingRecord(body, layer ? ['kind', 'sceneId', 'layerId', 'ticks'] : ['kind', 'sceneId', 'ticks']);
  if (!parsed.ok) return parsed;
  const scene = parseTimingId(parsed.record.sceneId, 'sceneId');
  if (!scene.ok) return scene;
  const layerId = layer ? parseTimingId(parsed.record.layerId, 'layerId') : null;
  if (layerId && !layerId.ok) return layerId;
  const ticks = parseTimingTicks(parsed.record.ticks, 'ticks', 'frame');
  if (!ticks.ok) return ticks;
  return { ok: /** @type {const} */ (true), request: { kind, sceneId: scene.id,
    ...(layerId?.ok ? { layerId: layerId.id } : {}), ticks: ticks.ticks } };
}

/**
 * @param {string} action
 * @param {unknown} body
 * @returns {{ ok: true, request: TimingRequest } | { ok: false, errors: StudioError[] }}
 */
export function parseTimingBody(action, body) {
  if (action === 'scene-phrase') {
    const parsed = parseTimingRecord(body, ['sceneId', 'phrase']);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    const phrase = parsed.record.phrase;
    if (phrase !== null && (typeof phrase !== 'string' || phrase.trim() === '' || phrase.length > PROJECT_LIMITS.nameLength)) {
      return { ok: false, errors: [studioError('body.invalid', '/phrase', `phrase must be a non-empty string of at most ${PROJECT_LIMITS.nameLength} characters, or null.`)] };
    }
    return { ok: true, request: { action, body: { sceneId: sceneId.id, phrase: /** @type {string | null} */ (phrase) } } };
  }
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

  if (action === 'object-visible-from') {
    const parsed = parseTimingRecord(body, ['sceneId', 'layerId', 'visibleFromTicks']);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    const layerId = parseTimingId(parsed.record.layerId, 'layerId');
    if (!layerId.ok) return layerId;
    const ticks = parseTimingTicks(parsed.record.visibleFromTicks, 'visibleFromTicks', 'frame');
    if (!ticks.ok) return ticks;
    return { ok: true, request: { action, body: { sceneId: sceneId.id, layerId: layerId.id, visibleFromTicks: ticks.ticks } } };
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
 * @typedef {{ action: 'layer-translate', body: { sceneId: string, layerId: string, offsetX: number, offsetY: number } }} LayerTranslateRequest
 * @typedef {{ action: 'layer-opacity', body: { sceneId: string, layerId: string, opacity: number } }} LayerOpacityRequest
 * @typedef {{ action: 'layer-flip', body: { sceneId: string, layerId: string, flipX: boolean, flipY: boolean } }} LayerFlipRequest
 * @typedef {{ action: 'layer-scale-rotate', body: { sceneId: string, layerId: string, scaleX: number, scaleY: number, rotationDeg: number } }} LayerScaleRotateRequest
 * @typedef {StackOrderRequest | LayerHiddenRequest | LayerLockRequest | LayerTranslateRequest | LayerOpacityRequest | LayerFlipRequest | LayerScaleRotateRequest} LayerRequest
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

  if (action === 'layer-translate') {
    const parsed = parseTimingRecord(body, ['sceneId', 'layerId', 'offsetX', 'offsetY']);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    const layerId = parseTimingId(parsed.record.layerId, 'layerId');
    if (!layerId.ok) return layerId;
    const offsetX = parsed.record.offsetX;
    const offsetY = parsed.record.offsetY;
    if (!Number.isInteger(offsetX)) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/offsetX', 'offsetX must be an integer.')],
      };
    }
    if (!Number.isInteger(offsetY)) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/offsetY', 'offsetY must be an integer.')],
      };
    }
    return {
      ok: true,
      request: {
        action,
        body: {
          sceneId: sceneId.id,
          layerId: layerId.id,
          offsetX,
          offsetY,
        },
      },
    };
  }

  if (action === 'layer-opacity') {
    const parsed = parseTimingRecord(body, ['sceneId', 'layerId', 'opacity']);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    const layerId = parseTimingId(parsed.record.layerId, 'layerId');
    if (!layerId.ok) return layerId;
    const opacity = parsed.record.opacity;
    if (!Number.isInteger(opacity) || /** @type {number} */ (opacity) < 0 || /** @type {number} */ (opacity) > 100) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/opacity', 'opacity must be an integer from 0 to 100.')],
      };
    }
    return {
      ok: true,
      request: {
        action,
        body: {
          sceneId: sceneId.id,
          layerId: layerId.id,
          opacity: /** @type {number} */ (opacity),
        },
      },
    };
  }

  if (action === 'layer-flip') {
    const parsed = parseTimingRecord(body, ['sceneId', 'layerId', 'flipX', 'flipY']);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    const layerId = parseTimingId(parsed.record.layerId, 'layerId');
    if (!layerId.ok) return layerId;
    const flipX = parsed.record.flipX;
    const flipY = parsed.record.flipY;
    if (typeof flipX !== 'boolean') {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/flipX', 'flipX must be a boolean.')],
      };
    }
    if (typeof flipY !== 'boolean') {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/flipY', 'flipY must be a boolean.')],
      };
    }
    return {
      ok: true,
      request: {
        action,
        body: {
          sceneId: sceneId.id,
          layerId: layerId.id,
          flipX,
          flipY,
        },
      },
    };
  }

  if (action === 'layer-scale-rotate') {
    const parsed = parseTimingRecord(body, ['sceneId', 'layerId', 'scaleX', 'scaleY', 'rotationDeg']);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    const layerId = parseTimingId(parsed.record.layerId, 'layerId');
    if (!layerId.ok) return layerId;
    const scaleX = parsed.record.scaleX;
    const scaleY = parsed.record.scaleY;
    const rotationDeg = parsed.record.rotationDeg;
    if (typeof scaleX !== 'number' || !Number.isFinite(scaleX) || scaleX < 0.1 || scaleX > 10) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/scaleX', 'scaleX must be a finite number from 0.1 to 10.')],
      };
    }
    if (typeof scaleY !== 'number' || !Number.isFinite(scaleY) || scaleY < 0.1 || scaleY > 10) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/scaleY', 'scaleY must be a finite number from 0.1 to 10.')],
      };
    }
    if (typeof rotationDeg !== 'number' || !Number.isFinite(rotationDeg)
      || rotationDeg < -360 || rotationDeg > 360) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/rotationDeg', 'rotationDeg must be a finite number from -360 to 360.')],
      };
    }
    return {
      ok: true,
      request: {
        action,
        body: {
          sceneId: sceneId.id,
          layerId: layerId.id,
          scaleX,
          scaleY,
          rotationDeg,
        },
      },
    };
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

/**
 * @typedef {{ action: 'scene-add', body: { name?: string } }} SceneAddRequest
 * @typedef {{ action: 'scene-duplicate', body: { sceneId: string, name?: string, newSceneId?: string } }} SceneDuplicateRequest
 * @typedef {{ action: 'scene-delete', body: { sceneId: string } }} SceneDeleteRequest
 * @typedef {{ action: 'scene-reorder', body: { sceneIds: ReadonlyArray<string> } }} SceneReorderRequest
 * @typedef {{ action: 'scene-place', body: Record<string, never> }} ScenePlaceRequest
 * @typedef {SceneAddRequest | SceneDuplicateRequest | SceneDeleteRequest | SceneReorderRequest | ScenePlaceRequest} SceneRequest
 */

/**
 * @param {string} action
 * @param {unknown} body
 * @returns {{ ok: true, request: SceneRequest } | { ok: false, errors: StudioError[] }}
 */
export function parseSceneBody(action, body) {
  if (action === 'scene-place') {
    const parsed = parseTimingRecord(body, []);
    if (!parsed.ok) return parsed;
    return { ok: true, request: { action, body: {} } };
  }
  if (action === 'scene-add') {
    if (body === undefined || body === null) {
      return { ok: true, request: { action, body: {} } };
    }
    if (typeof body !== 'object' || Array.isArray(body)) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/', 'Body must be a JSON object.')],
      };
    }
    /** @type {Record<string, unknown>} */
    const record = /** @type {Record<string, unknown>} */ (body);
    for (const key of Object.keys(record)) {
      if (key !== 'name') {
        return {
          ok: false,
          errors: [studioError('body.invalid', `/${key}`, `Unknown field "${key}".`)],
        };
      }
    }
    if (record.name !== undefined && (typeof record.name !== 'string' || record.name.trim() === '')) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/name', 'name must be a non-empty string when set.')],
      };
    }
    /** @type {{ name?: string }} */
    const out = {};
    if (typeof record.name === 'string') out.name = record.name.trim();
    return { ok: true, request: { action, body: out } };
  }

  if (action === 'scene-duplicate') {
    if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/', 'Body must be a JSON object with sceneId.')],
      };
    }
    /** @type {Record<string, unknown>} */
    const record = /** @type {Record<string, unknown>} */ (body);
    for (const key of Object.keys(record)) {
      if (key !== 'sceneId' && key !== 'name' && key !== 'newSceneId') {
        return {
          ok: false,
          errors: [studioError('body.invalid', `/${key}`, `Unknown field "${key}".`)],
        };
      }
    }
    const sceneId = parseTimingId(record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    /** @type {{ sceneId: string, name?: string, newSceneId?: string }} */
    const out = { sceneId: sceneId.id };
    if (record.name !== undefined) {
      if (typeof record.name !== 'string' || record.name.trim() === '') {
        return {
          ok: false,
          errors: [studioError('body.invalid', '/name', 'name must be a non-empty string when set.')],
        };
      }
      out.name = record.name.trim();
    }
    if (record.newSceneId !== undefined) {
      const nextId = parseTimingId(record.newSceneId, 'newSceneId');
      if (!nextId.ok) return nextId;
      out.newSceneId = nextId.id;
    }
    return { ok: true, request: { action, body: out } };
  }

  if (action === 'scene-delete') {
    const parsed = parseTimingRecord(body, ['sceneId']);
    if (!parsed.ok) return parsed;
    const sceneId = parseTimingId(parsed.record.sceneId, 'sceneId');
    if (!sceneId.ok) return sceneId;
    return { ok: true, request: { action, body: { sceneId: sceneId.id } } };
  }

  if (action === 'scene-reorder') {
    const parsed = parseTimingRecord(body, ['sceneIds']);
    if (!parsed.ok) return parsed;
    const sceneIds = parsed.record.sceneIds;
    if (!Array.isArray(sceneIds) || sceneIds.length === 0) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/sceneIds', 'sceneIds must be a non-empty array of scene ids.')],
      };
    }
    /** @type {string[]} */
    const ids = [];
    for (let i = 0; i < sceneIds.length; i += 1) {
      const id = sceneIds[i];
      if (typeof id !== 'string' || !TIMING_ID.test(id)) {
        return {
          ok: false,
          errors: [studioError('body.invalid', `/sceneIds/${i}`, 'Each scene id must be a short id.')],
        };
      }
      ids.push(id);
    }
    return { ok: true, request: { action, body: { sceneIds: ids } } };
  }

  return {
    ok: false,
    errors: [studioError('route.not-found', '/scenes', 'Not found.')],
  };
}

/**
 * @param {unknown} body
 * @returns {{ ok: true, body: { sceneId: string } } | { ok: false, errors: StudioError[] }}
 */
export function parseSceneTraceBody(body) {
  if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/', 'Body must be a JSON object with sceneId.')],
    };
  }
  /** @type {Record<string, unknown>} */
  const record = /** @type {Record<string, unknown>} */ (body);
  for (const key of Object.keys(record)) {
    if (key !== 'sceneId') {
      return {
        ok: false,
        errors: [studioError('body.invalid', `/${key}`, `Unknown field "${key}".`)],
      };
    }
  }
  const sceneId = parseTimingId(record.sceneId, 'sceneId');
  if (!sceneId.ok) return sceneId;
  return { ok: true, body: { sceneId: sceneId.id } };
}

/**
 * @param {unknown} body
 * @returns {{
 *   ok: true,
 *   body: { scenes: Array<{ sceneId: string, phrase: string | null }>, cutSceneIds?: string[], cutProposalId?: string, nearMissId?: string },
 * } | { ok: false, errors: StudioError[] }}
 */
export function parseTimeToNarrationBody(body) {
  if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/', 'Body must be a JSON object with scenes.')],
    };
  }
  /** @type {Record<string, unknown>} */
  const record = /** @type {Record<string, unknown>} */ (body);
  for (const key of Object.keys(record)) {
    if (key !== 'scenes' && key !== 'cutSceneIds' && key !== 'cutProposalId' && key !== 'nearMissId') {
      return {
        ok: false,
        errors: [studioError('body.invalid', `/${key}`, `Unknown field "${key}".`)],
      };
    }
  }
  if (record.cutSceneIds !== undefined && (!Array.isArray(record.cutSceneIds)
    || record.cutSceneIds.length === 0 || record.cutSceneIds.some((id) => typeof id !== 'string' || !TIMING_ID.test(id))
    || new Set(record.cutSceneIds).size !== record.cutSceneIds.length)) {
    return { ok: false, errors: [studioError('body.invalid', '/cutSceneIds', 'cutSceneIds must contain distinct scene identifiers.')] };
  }
  if ((record.cutSceneIds !== undefined || record.cutProposalId !== undefined)
    && (record.cutSceneIds === undefined || typeof record.cutProposalId !== 'string' || !/^[0-9a-f]{64}$/.test(record.cutProposalId))) {
    return { ok: false, errors: [studioError('body.invalid', '/cutProposalId', 'Accepting cuts requires the reviewed proposal identifier.')] };
  }
  if (record.nearMissId !== undefined && (typeof record.nearMissId !== 'string'
    || !/^[0-9a-f]{64}$/.test(record.nearMissId) || record.cutSceneIds !== undefined)) {
    return { ok: false, errors: [studioError('body.invalid', '/nearMissId',
      'Accepting a near-miss change requires its reviewed proposal identifier and cannot include cuts.')] };
  }
  if (!Array.isArray(record.scenes) || record.scenes.length === 0) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/scenes', 'scenes must list at least one scene.')],
    };
  }
  /** @type {Array<{ sceneId: string, phrase: string | null }>} */
  const scenes = [];
  /** @type {Set<string>} */
  const seen = new Set();
  for (let i = 0; i < record.scenes.length; i += 1) {
    const row = record.scenes[i];
    const at = `/scenes/${i}`;
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      return {
        ok: false,
        errors: [studioError('body.invalid', at, 'Each scene must be { sceneId, phrase }.')],
      };
    }
    /** @type {Record<string, unknown>} */
    const item = /** @type {Record<string, unknown>} */ (row);
    for (const key of Object.keys(item)) {
      if (key !== 'sceneId' && key !== 'phrase') {
        return {
          ok: false,
          errors: [studioError('body.invalid', `${at}/${key}`, `Unknown field "${key}".`)],
        };
      }
    }
    const sceneId = parseTimingId(item.sceneId, 'sceneId');
    if (!sceneId.ok) {
      return {
        ok: false,
        errors: sceneId.errors.map((error) => ({
          ...error,
          path: error.path === '/sceneId' ? `${at}/sceneId` : error.path,
        })),
      };
    }
    if (seen.has(sceneId.id)) {
      return {
        ok: false,
        errors: [studioError('body.invalid', `${at}/sceneId`, `Scene "${sceneId.id}" is listed more than once.`)],
      };
    }
    seen.add(sceneId.id);
    if (!Object.prototype.hasOwnProperty.call(item, 'phrase')) {
      return {
        ok: false,
        errors: [studioError('body.invalid', `${at}/phrase`, 'phrase is required (string or null).')],
      };
    }
    if (item.phrase !== null && (typeof item.phrase !== 'string' || item.phrase.trim() === '')) {
      return {
        ok: false,
        errors: [studioError('body.invalid', `${at}/phrase`, 'phrase must be a non-empty string or null.')],
      };
    }
    if (item.phrase === null && i !== record.scenes.length - 1) {
      return {
        ok: false,
        errors: [studioError(
          'body.invalid',
          `${at}/phrase`,
          'null phrase is allowed only on the last scene after a narrated scene.',
        )],
      };
    }
    scenes.push({
      sceneId: sceneId.id,
      phrase: item.phrase === null ? null : /** @type {string} */ (item.phrase),
    });
  }
  if (scenes.length > 1 && scenes[scenes.length - 1].phrase === null) {
    const prior = scenes.slice(0, -1);
    if (!prior.some((scene) => scene.phrase !== null)) {
      return {
        ok: false,
        errors: [studioError(
          'body.invalid',
          `/scenes/${scenes.length - 1}/phrase`,
          'null phrase is allowed only on the last scene after a narrated scene.',
        )],
      };
    }
  }
  return { ok: true, body: { scenes, ...(Array.isArray(record.cutSceneIds) ? {
    cutSceneIds: /** @type {string[]} */ (record.cutSceneIds), cutProposalId: /** @type {string} */ (record.cutProposalId),
  } : {}), ...(typeof record.nearMissId === 'string' ? { nearMissId: record.nearMissId } : {}) } };
}

/**
 * @param {unknown} body
 * @returns {{ ok: true, body: { sceneId: string, uploadId: string, group: string } } | { ok: false, errors: StudioError[] }}
 */
export function parsePsdImportBody(body) {
  if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/', 'Body must be a JSON object with sceneId, uploadId and group.')],
    };
  }
  /** @type {Record<string, unknown>} */
  const record = /** @type {Record<string, unknown>} */ (body);
  for (const key of Object.keys(record)) {
    if (key !== 'sceneId' && key !== 'uploadId' && key !== 'group') {
      return {
        ok: false,
        errors: [studioError('body.invalid', `/${key}`, `Unknown field "${key}".`)],
      };
    }
  }
  const sceneId = parseTimingId(record.sceneId, 'sceneId');
  if (!sceneId.ok) return sceneId;
  if (typeof record.uploadId !== 'string' || !/^[a-f0-9]{64}$/.test(record.uploadId)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/uploadId', 'uploadId must be the SHA-256 of an uploaded PSD.')],
    };
  }
  if (typeof record.group !== 'string' || record.group.length === 0 || record.group.length > 200
    || record.group.trim() === '') {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/group', 'group must be the name of a top-level PSD group.')],
    };
  }
  return {
    ok: true,
    body: { sceneId: sceneId.id, uploadId: record.uploadId, group: record.group },
  };
}

/**
 * @param {unknown} body
 * @returns {{ ok: true, body: { folderId: string, name: string, id: string } } | { ok: false, errors: StudioError[] }}
 */
export function parseCreateProjectBody(body) {
  if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/', 'Body must be a JSON object with folderId.')],
    };
  }
  /** @type {Record<string, unknown>} */
  const record = /** @type {Record<string, unknown>} */ (body);
  for (const key of Object.keys(record)) {
    if (key !== 'folderId' && key !== 'name' && key !== 'id' && key !== 'size') {
      return {
        ok: false,
        errors: [studioError('body.invalid', `/${key}`, `Unknown field "${key}".`)],
      };
    }
  }
  const folderId = record.folderId;
  if (typeof folderId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(folderId)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/folderId', 'folderId must be a short folder-safe id.')],
    };
  }
  let name = folderId;
  if (record.name !== undefined) {
    if (typeof record.name !== 'string' || record.name.trim() === '' || record.name.length > 200) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/name', 'name must be a non-empty string of at most 200 characters.')],
      };
    }
    name = record.name.trim();
  }
  let id = `prj_${folderId}`;
  if (record.id !== undefined) {
    const projectId = parseTimingId(record.id, 'id');
    if (!projectId.ok) return projectId;
    if (!/^prj_/.test(projectId.id)) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/id', 'id must start with "prj_".')],
      };
    }
    id = projectId.id;
  }
  let size = { ...DEFAULT_FRAME_SIZE };
  if (record.size !== undefined) {
    if (!isFrameSize(record.size)) {
      return {
        ok: false,
        errors: [studioError('body.invalid', '/size', `size must be {width, height} for one of ${frameSizeChoices()}.`)],
      };
    }
    size = { width: record.size.width, height: record.size.height };
  }
  return { ok: true, body: { folderId, name, id, size } };
}
