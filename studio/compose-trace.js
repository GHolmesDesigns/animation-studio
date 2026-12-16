// @ts-check
// Compose "Trace scene": run C125's NDJSON scene-trace route with progress and
// cancel, then mark layers in the dock (decision 0077 / C126).

import { composeSceneRow } from './compose-layers.js';

/**
 * @typedef {{
 *   createElement: (tag: string) => any,
 * }} ComposeTraceDom
 * @typedef {{
 *   type?: string,
 *   layer?: string,
 *   step?: string,
 *   done?: number,
 *   total?: number,
 * }} ComposeTraceProgressEvent
 * @typedef {{
 *   ok: true,
 *   project: Record<string, any>,
 *   tracedLayers: string[],
 *   skippedLayers: string[],
 *   sceneWipeLayers: string[],
 *   unchanged: boolean,
 *   regionsResolved: number,
 *   notice?: string,
 * } | {
 *   ok: false,
 *   message: string,
 *   cancelled?: boolean,
 *   projectUnchanged: true,
 * }} ComposeTraceResult
 */

export const COMPOSE_TRACE_WIPE_MARK = "pen can't draw — appears with the scene";
export const COMPOSE_TRACE_MARK_TRACED = 'traced';
export const COMPOSE_TRACE_MARK_UNTRACED = 'untraced';

/**
 * @param {unknown} body
 */
export function composeTraceErrorMessage(body) {
  const record = /** @type {{ errors?: Array<{ message?: string }> }} */ (body);
  const message = record?.errors?.[0]?.message;
  return typeof message === 'string' && message.length > 0
    ? message
    : 'Scene tracing was refused.';
}

/**
 * Reason shown when Trace scene must stay disabled. Empty means the button may run.
 * @param {Record<string, any> | null | undefined} project
 * @param {string | null | undefined} sceneId
 */
export function composeTraceDisabledReason(project, sceneId) {
  const wanted = typeof sceneId === 'string' ? sceneId.trim() : '';
  if (wanted === '') return 'Select a scene to trace.';
  const scene = composeSceneRow(project, wanted);
  if (!scene) return 'Select a scene to trace.';
  const layers = Array.isArray(scene.layers) ? scene.layers : [];
  if (layers.length === 0) return 'This scene has no layers to trace.';
  const allHavePaths = layers.every((layer) => layer && layer.hasPaths === true);
  if (allHavePaths) return 'Every layer already has paths.';
  return '';
}

/**
 * Dock mark for one layer after paths are known (and optional wipe names).
 * @param {{ name?: string, hasPaths?: boolean } | null | undefined} layer
 * @param {Iterable<string> | null | undefined} wipeLayerNames
 * @returns {typeof COMPOSE_TRACE_MARK_TRACED | typeof COMPOSE_TRACE_MARK_UNTRACED | typeof COMPOSE_TRACE_WIPE_MARK}
 */
export function composeLayerTraceMark(layer, wipeLayerNames = null) {
  const name = typeof layer?.name === 'string' ? layer.name : '';
  /** @type {Set<string>} */
  const wipes = wipeLayerNames instanceof Set
    ? wipeLayerNames
    : new Set(wipeLayerNames ? [...wipeLayerNames] : []);
  if (name !== '' && wipes.has(name)) return COMPOSE_TRACE_WIPE_MARK;
  if (layer?.hasPaths === true) return COMPOSE_TRACE_MARK_TRACED;
  return COMPOSE_TRACE_MARK_UNTRACED;
}

/**
 * Progress copy from one NDJSON progress line (layer name, n of total).
 * @param {ComposeTraceProgressEvent | null | undefined} event
 */
export function composeTraceProgressLabel(event) {
  if (!event || typeof event !== 'object') return 'Tracing scene…';
  const layer = typeof event.layer === 'string' && event.layer.trim() !== ''
    ? event.layer.trim()
    : '';
  const done = typeof event.done === 'number' && Number.isFinite(event.done)
    ? event.done
    : null;
  const total = typeof event.total === 'number' && Number.isFinite(event.total) && event.total > 0
    ? event.total
    : null;
  if (layer !== '' && done !== null && total !== null) {
    return `Tracing ${layer} (${done} of ${total})`;
  }
  if (layer !== '') return `Tracing ${layer}…`;
  if (done !== null && total !== null) return `Tracing scene (${done} of ${total})`;
  return 'Tracing scene…';
}

/**
 * Fraction 0–1 for the progress bar from done/total.
 * @param {ComposeTraceProgressEvent | null | undefined} event
 */
export function composeTraceProgressRatio(event) {
  const done = typeof event?.done === 'number' ? event.done : NaN;
  const total = typeof event?.total === 'number' ? event.total : NaN;
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.max(0, Math.min(1, done / total));
}

/**
 * Visible status for the Trace scene block. Empty clears it.
 * @param {{ textContent?: string, hidden?: boolean } | null | undefined} status
 * @param {string} text
 */
export function setComposeTraceStatus(status, text) {
  if (!status) return;
  const message = String(text ?? '');
  status.textContent = message;
  status.hidden = message === '';
}

/**
 * @param {ReadableStreamDefaultReader<Uint8Array>} reader
 * @param {(event: Record<string, unknown>) => void} onEvent
 */
async function readNdjson(reader, onEvent) {
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf('\n');
    while (newline !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf('\n');
      if (!line) continue;
      try {
        onEvent(/** @type {Record<string, unknown>} */ (JSON.parse(line)));
      } catch {
        // Skip malformed lines; the final event decides the outcome.
      }
    }
  }
  const trailing = buffer.trim();
  if (trailing !== '') {
    try {
      onEvent(/** @type {Record<string, unknown>} */ (JSON.parse(trailing)));
    } catch {
      // Ignore a truncated trailing line.
    }
  }
}

/**
 * POST scene-trace and stream NDJSON progress until done or error.
 * @param {(path: string, init?: RequestInit) => Promise<Response>} fetchImpl
 * @param {string} projectId
 * @param {string} sceneId
 * @param {{
 *   signal?: AbortSignal,
 *   onProgress?: (event: ComposeTraceProgressEvent) => void,
 * }} [options]
 * @returns {Promise<ComposeTraceResult>}
 */
export async function postComposeSceneTrace(fetchImpl, projectId, sceneId, options = {}) {
  /** @type {Response} */
  let response;
  try {
    response = await fetchImpl(
      `/api/projects/${encodeURIComponent(projectId)}/scenes/scene-trace`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/x-ndjson',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ sceneId }),
        signal: options.signal,
      },
    );
  } catch (error) {
    const err = /** @type {Error & { name?: string }} */ (error);
    if (err.name === 'AbortError' || options.signal?.aborted) {
      return {
        ok: false,
        cancelled: true,
        projectUnchanged: true,
        message: 'Scene tracing was cancelled.',
      };
    }
    return {
      ok: false,
      projectUnchanged: true,
      message: err instanceof Error ? err.message : 'Scene tracing was refused.',
    };
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok) {
    if (contentType.includes('application/json')) {
      try {
        const payload = await response.json();
        return {
          ok: false,
          projectUnchanged: true,
          message: composeTraceErrorMessage(payload),
        };
      } catch {
        return {
          ok: false,
          projectUnchanged: true,
          message: 'Scene tracing was refused.',
        };
      }
    }
    return {
      ok: false,
      projectUnchanged: true,
      message: `Scene tracing was refused (${response.status}).`,
    };
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    return {
      ok: false,
      projectUnchanged: true,
      message: 'Scene tracing was refused.',
    };
  }

  /** @type {ComposeTraceResult | null} */
  let finalEvent = null;
  try {
    await readNdjson(response.body.getReader(), (event) => {
      if (event.type === 'progress') {
        options.onProgress?.({
          type: 'progress',
          layer: typeof event.layer === 'string' ? event.layer : undefined,
          step: typeof event.step === 'string' ? event.step : undefined,
          done: typeof event.done === 'number' ? event.done : undefined,
          total: typeof event.total === 'number' ? event.total : undefined,
        });
        return;
      }
      if (event.type === 'done' && event.ok === true && event.project) {
        finalEvent = {
          ok: true,
          project: /** @type {Record<string, any>} */ (event.project),
          tracedLayers: Array.isArray(event.tracedLayers)
            ? event.tracedLayers.filter((name) => typeof name === 'string')
            : [],
          skippedLayers: Array.isArray(event.skippedLayers)
            ? event.skippedLayers.filter((name) => typeof name === 'string')
            : [],
          sceneWipeLayers: Array.isArray(event.sceneWipeLayers)
            ? event.sceneWipeLayers.filter((name) => typeof name === 'string')
            : [],
          ...(typeof event.notice === 'string' ? { notice: event.notice } : {}),
          unchanged: event.unchanged === true,
          regionsResolved: typeof event.regionsResolved === 'number' ? event.regionsResolved : 0,
        };
        return;
      }
      if (event.type === 'error') {
        const errors = /** @type {Array<{ code?: string, message?: string }> } */ (
          event.errors ?? []
        );
        const cancelled = errors.some((item) => item.code === 'trace.cancelled')
          || options.signal?.aborted === true;
        finalEvent = {
          ok: false,
          cancelled,
          projectUnchanged: true,
          message: cancelled
            ? 'Scene tracing was cancelled.'
            : composeTraceErrorMessage(event),
        };
      }
    });
  } catch (error) {
    const err = /** @type {Error & { name?: string }} */ (error);
    if (err.name === 'AbortError' || options.signal?.aborted) {
      return {
        ok: false,
        cancelled: true,
        projectUnchanged: true,
        message: 'Scene tracing was cancelled.',
      };
    }
    return {
      ok: false,
      projectUnchanged: true,
      message: err instanceof Error ? err.message : 'Scene tracing was refused.',
    };
  }

  if (finalEvent) return finalEvent;
  if (options.signal?.aborted) {
    return {
      ok: false,
      cancelled: true,
      projectUnchanged: true,
      message: 'Scene tracing was cancelled.',
    };
  }
  return {
    ok: false,
    projectUnchanged: true,
    message: 'Scene tracing was refused.',
  };
}

/**
 * Apply Trace scene button disabled state and optional reason text.
 * @param {HTMLButtonElement | null | undefined} button
 * @param {{ textContent?: string, hidden?: boolean } | null | undefined} reasonEl
 * @param {string} reason
 * @param {{ busy?: boolean }} [options]
 */
export function applyComposeTraceButtonState(button, reasonEl, reason, options = {}) {
  const disabled = options.busy === true || reason !== '';
  if (button) {
    button.disabled = disabled;
    if (reason !== '') button.setAttribute('aria-describedby', 'compose-trace-reason');
    else button.removeAttribute('aria-describedby');
  }
  if (reasonEl) {
    reasonEl.textContent = reason;
    reasonEl.hidden = reason === '';
  }
}
