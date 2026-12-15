// @ts-check
// Frame-snapped timing timeline for the local studio project page.
// One scale fits a short project and scrolls when a longer one needs it.
// Cue, hold, and draw-duration edits are reported to the caller. This file
// does not fetch: the page saves them through the existing timing API.

import { objectRowsForScene } from './object-timing.js';
import { scrubMaxFrame, TICKS_PER_FRAME } from './scene-timing.js';
import { formatClock, formatLength, formatMoment, TICKS_PER_SECOND } from './time.js';

/** At least this many pixels per frame, so a cue stays grabbable. */
export const TIMELINE_MIN_PX_PER_FRAME = 8;
/** Cap so a one-scene project does not stretch across the page. */
export const TIMELINE_MAX_PX_PER_FRAME = 32;
/** Width a short project aims to fill before the minimum pixel size takes over. */
export const TIMELINE_FIT_PX = 720;
/** Extra frames after the project so a cue or hold can move past the current end. */
export const TIMELINE_TAIL_FRAMES = 60;

/**
 * @typedef {'scene-cue' | 'scene-hold' | 'object-cue' | 'object-duration'} TimelineEditKind
 * @typedef {{
 *   kind: TimelineEditKind,
 *   sceneId: string,
 *   layerId: string | null,
 *   raw: string,
 * }} TimelineTarget
 * @typedef {{
 *   id: string,
 *   name: string,
 *   cueFrames: number,
 *   holdFrames: number,
 *   durationFrames: number,
 *   holdStart: number,
 *   endFrame: number,
 *   selected: boolean,
 * }} TimelineScene
 * @typedef {{
 *   layerId: string,
 *   name: string,
 *   sceneId: string,
 *   cueFrames: number,
 *   startFrame: number,
 *   endFrame: number,
 *   drawDurationTicks: number | null,
 * }} TimelineObject
 * @typedef {{
 *   spanFrames: number,
 *   durationFrames: number,
 *   pixelsPerFrame: number,
 *   scenes: TimelineScene[],
 *   objects: TimelineObject[],
 *   selectedSceneId: string | null,
 *   emptyScenes: boolean,
 *   emptyObjects: boolean,
 * }} TimelineModel
 * @typedef {{
 *   onSeek: (frame: number) => void,
 *   onSelectScene: (sceneId: string) => void,
 *   onEdit: (detail: TimelineTarget & { input: { focus: () => void, value: string } }) => void,
 *   onReject: (message: string) => void,
 * }} TimelineHandlers
 */

/**
 * @param {number} spanFrames
 */
export function timelinePixelsPerFrame(spanFrames) {
  const span = Number.isFinite(spanFrames) && spanFrames > 0 ? spanFrames : 1;
  const fit = TIMELINE_FIT_PX / span;
  return Math.max(TIMELINE_MIN_PX_PER_FRAME, Math.min(TIMELINE_MAX_PX_PER_FRAME, fit));
}

/**
 * @param {import('./scene-timing.js').SceneTimingRow} scene
 */
function sceneDurationFrames(scene) {
  const ticks = scene.durationTicks;
  if (typeof ticks === 'number' && ticks >= 0 && ticks % TICKS_PER_FRAME === 0) {
    return ticks / TICKS_PER_FRAME;
  }
  return Number.isFinite(scene.holdFrames) && scene.holdFrames > 0 ? scene.holdFrames : 0;
}

/**
 * @param {import('./scene-timing.js').SceneTimingView} view
 */
export function timelineSpanFrames(view) {
  const duration = Number.isInteger(view.durationFrames) && view.durationFrames > 0
    ? view.durationFrames
    : 1;
  let end = duration;
  for (const scene of view.scenes) {
    const sceneEnd = scene.cueFrames + sceneDurationFrames(scene);
    if (Number.isFinite(sceneEnd) && sceneEnd > end) end = sceneEnd;
  }
  return Math.ceil(end) + TIMELINE_TAIL_FRAMES;
}

/**
 * The playhead shows the same frame the preview is on.
 * @param {number} previewFrame
 * @param {number} durationFrames
 */
export function playheadFrame(previewFrame, durationFrames) {
  const max = scrubMaxFrame(durationFrames);
  if (!Number.isInteger(previewFrame)) return 0;
  return Math.min(max, Math.max(0, previewFrame));
}

/**
 * @param {number} offsetX
 * @param {number} trackWidth
 * @param {number} spanFrames
 * @returns {{ ok: true, frame: number } | { ok: false, message: string }}
 */
export function snapFrame(offsetX, trackWidth, spanFrames) {
  if (!Number.isFinite(offsetX) || !Number.isFinite(trackWidth) || trackWidth <= 0
    || !Number.isInteger(spanFrames) || spanFrames < 1) {
    return { ok: false, message: 'That time is outside the timeline.' };
  }
  if (offsetX < 0 || offsetX > trackWidth) {
    return { ok: false, message: 'That time is outside the timeline.' };
  }
  const max = Math.max(spanFrames - 1, 0);
  const frame = Math.round((offsetX / trackWidth) * max);
  if (!Number.isInteger(frame) || frame < 0 || frame > max) {
    return { ok: false, message: 'That time is outside the timeline.' };
  }
  return { ok: true, frame };
}

/**
 * @param {import('./scene-timing.js').SceneTimingView} view
 * @param {string | null} selectedSceneId
 * @returns {TimelineModel}
 */
export function buildTimelineModel(view, selectedSceneId) {
  const spanFrames = timelineSpanFrames(view);
  const durationFrames = Number.isInteger(view.durationFrames) ? view.durationFrames : 0;
  const selected = view.scenes.some((scene) => scene.id === selectedSceneId)
    ? selectedSceneId
    : (view.scenes[0]?.id ?? null);
  const scenes = view.scenes.map((scene) => {
    const duration = sceneDurationFrames(scene);
    const endFrame = scene.cueFrames + duration;
    return {
      id: scene.id,
      name: scene.name,
      cueFrames: scene.cueFrames,
      holdFrames: scene.holdFrames,
      durationFrames: duration,
      holdStart: endFrame - scene.holdFrames,
      endFrame,
      selected: scene.id === selected,
    };
  });
  const scene = scenes.find((row) => row.id === selected) ?? null;
  const source = view.scenes.find((row) => row.id === selected) ?? null;
  const objects = source === null ? [] : objectRowsForScene(source).map((object) => {
    const startFrame = (scene?.cueFrames ?? 0) + object.cueFrames;
    const duration = object.drawDurationTicks === null ? 0 : object.drawDurationTicks / TICKS_PER_FRAME;
    return {
      layerId: object.layerId,
      name: object.name,
      sceneId: source.id,
      cueFrames: object.cueFrames,
      startFrame,
      endFrame: startFrame + duration,
      drawDurationTicks: object.drawDurationTicks,
    };
  });
  return {
    spanFrames,
    durationFrames,
    pixelsPerFrame: timelinePixelsPerFrame(spanFrames),
    scenes,
    objects,
    selectedSceneId: selected,
    emptyScenes: scenes.length === 0,
    emptyObjects: selected !== null && objects.length === 0,
  };
}

/**
 * @param {TimelineEditKind} kind
 * @param {string} sceneId
 * @param {string | null} layerId
 */
export function timelineHandleId(kind, sceneId, layerId) {
  if (kind === 'scene-cue') return `timeline-scene-cue-${sceneId}`;
  if (kind === 'scene-hold') return `timeline-scene-hold-${sceneId}`;
  if (kind === 'object-cue') return `timeline-object-cue-${sceneId}-${layerId}`;
  return `timeline-object-duration-${sceneId}-${layerId}`;
}

/**
 * @param {TimelineModel} model
 * @param {TimelineTarget} target
 * @param {number} frame
 * @returns {{ ok: true, raw: string } | { ok: false, message: string }}
 */
export function timelineEditAtFrame(model, target, frame) {
  const max = Math.max(model.spanFrames - 1, 0);
  if (!Number.isInteger(frame) || frame < 0 || frame > max) {
    return { ok: false, message: 'That time is outside the timeline.' };
  }
  const scene = model.scenes.find((row) => row.id === target.sceneId);
  if (!scene) return { ok: false, message: 'That time is outside the timeline.' };
  if (target.kind === 'scene-cue') return { ok: true, raw: formatMoment(frame * TICKS_PER_FRAME) };
  if (target.kind === 'scene-hold') {
    const holdFrames = frame - scene.holdStart;
    if (!Number.isInteger(holdFrames) || holdFrames < 0) {
      return { ok: false, message: 'That time is outside the timeline.' };
    }
    return { ok: true, raw: formatLength(holdFrames * TICKS_PER_FRAME) };
  }
  const object = model.objects.find((row) => row.sceneId === target.sceneId && row.layerId === target.layerId);
  if (!object) return { ok: false, message: 'That time is outside the timeline.' };
  if (target.kind === 'object-cue') {
    const local = frame - scene.cueFrames;
    if (!Number.isInteger(local) || local < 0) {
      return { ok: false, message: 'That time is outside the timeline.' };
    }
    return { ok: true, raw: formatMoment(local * TICKS_PER_FRAME) };
  }
  const frames = frame - object.startFrame;
  const ticks = frames * TICKS_PER_FRAME;
  if (!Number.isInteger(frames) || !Number.isInteger(ticks) || ticks < 1) {
    return { ok: false, message: 'That time is outside the timeline.' };
  }
  return { ok: true, raw: formatLength(ticks) };
}

/**
 * A cancelled drag, a drag that misses the track, or a value the timing
 * fields would refuse does not write. An unchanged value does not write.
 * @param {{ cancelled?: boolean, kind: TimelineEditKind, sceneId: string, layerId: string | null, raw: string }} drag
 * @param {TimelineModel} model
 * @param {{ ok: true, frame: number } | { ok: false, message?: string } | null} snapped
 * @returns {{ write: false, reason: 'cancelled' | 'invalid' | 'unchanged' }
 *   | { write: true, reason: 'snap', edit: { ok: true, raw: string } }}
 */
export function resolveTimelineDrag(drag, model, snapped) {
  if (!drag || drag.cancelled) return { write: false, reason: 'cancelled' };
  if (!snapped || snapped.ok !== true) return { write: false, reason: 'invalid' };
  const edit = timelineEditAtFrame(model, drag, snapped.frame);
  if (!edit.ok) return { write: false, reason: 'invalid' };
  if (edit.raw === drag.raw) return { write: false, reason: 'unchanged' };
  return { write: true, reason: 'snap', edit };
}

/**
 * @param {number} frame
 * @param {number} spanFrames
 */
function leftPercent(frame, spanFrames) {
  const max = Math.max(spanFrames - 1, 1);
  if (!Number.isFinite(frame)) return 0;
  return (frame / max) * 100;
}

/**
 * @param {TimelineModel} model
 * @param {TimelineTarget} target
 * @param {number} delta
 * @returns {{ ok: true, raw: string } | { ok: false, message: string }}
 */
function nudgeEdit(model, target, delta) {
  const scene = model.scenes.find((row) => row.id === target.sceneId);
  if (!scene) return { ok: false, message: 'That time is outside the timeline.' };
  const nextFrame = (/** @type {number} */ frame) => delta > 0 ? Math.floor(frame) + delta : Math.ceil(frame) + delta;
  if (target.kind === 'scene-cue') return timelineEditAtFrame(model, target, nextFrame(scene.cueFrames));
  if (target.kind === 'scene-hold') return timelineEditAtFrame(model, target, nextFrame(scene.endFrame));
  const object = model.objects.find((row) => row.sceneId === target.sceneId && row.layerId === target.layerId);
  if (!object) return { ok: false, message: 'That time is outside the timeline.' };
  if (target.kind === 'object-cue') return timelineEditAtFrame(model, target, nextFrame(object.startFrame));
  if (object.drawDurationTicks === null) {
    return { ok: false, message: 'That time is outside the timeline.' };
  }
  const end = object.startFrame + object.drawDurationTicks / TICKS_PER_FRAME;
  const next = delta > 0 ? Math.floor(end) + delta : Math.ceil(end) + delta;
  return timelineEditAtFrame(model, target, next);
}

/**
 * Move the playhead to the preview frame. Duration and span fall back to the
 * values rendered on the playhead, so playback can update it without rebuilding.
 * @param {Document} document
 * @param {number} previewFrame
 * @param {number} [durationFrames]
 * @param {number} [spanFrames]
 */
export function setTimelinePlayhead(document, previewFrame, durationFrames, spanFrames) {
  const input = document.getElementById('timeline-playhead');
  const duration = Number.isInteger(durationFrames)
    ? durationFrames
    : Number(input?.getAttribute('data-duration'));
  const span = Number.isInteger(spanFrames) && spanFrames > 0
    ? spanFrames
    : Number(input?.getAttribute('data-span'));
  const frame = playheadFrame(previewFrame, duration);
  if (input) {
    input.value = String(frame);
    input.setAttribute('aria-valuenow', String(frame / 30));
    input.setAttribute('aria-valuetext', formatMoment(frame * TICKS_PER_FRAME));
  }
  const line = document.getElementById('timeline-playhead-line');
  const percent = `${leftPercent(frame, span)}%`;
  if (line) line.style.left = percent;
  const host = document.getElementById('timeline');
  host?.style?.setProperty?.('--playhead', percent);
}

/**
 * @param {HTMLElement} scale
 * @param {{ clientX?: number, offsetX?: number }} event
 * @param {number} spanFrames
 */
function pointerFrame(scale, event, spanFrames) {
  if (typeof scale.getBoundingClientRect === 'function' && Number.isFinite(event.clientX)) {
    const rect = scale.getBoundingClientRect();
    if (rect && Number.isFinite(rect.width) && rect.width > 0) {
      return snapFrame(/** @type {number} */ (event.clientX) - rect.left, rect.width, spanFrames);
    }
  }
  return snapFrame(
    /** @type {number} */ (event.offsetX),
    Number(/** @type {any} */ (scale).trackWidth),
    spanFrames,
  );
}

/**
 * @param {Document} document
 * @param {HTMLElement} root
 * @param {import('./scene-timing.js').SceneTimingView} view
 * @param {string | null} selectedSceneId
 * @param {number} previewFrame
 * @param {TimelineHandlers} handlers
 */
export function renderTimeline(document, root, view, selectedSceneId, previewFrame, handlers) {
  const model = buildTimelineModel(view, selectedSceneId);
  root.replaceChildren();
  const frame = playheadFrame(previewFrame, model.durationFrames);
  const maxFrame = Math.max(model.spanFrames - 1, 0);
  const width = Math.max(maxFrame, 1) * model.pixelsPerFrame;

  if (model.emptyScenes) {
    const empty = document.createElement('p');
    empty.className = 'type-body';
    empty.textContent = 'This project has no scenes.';
    root.append(empty);
  }

  const scroll = document.createElement('div');
  scroll.className = 'timeline-scroll';
  const percent = `${leftPercent(frame, model.spanFrames)}%`;
  root.style?.setProperty?.('--playhead', percent);

  /**
   * Labels sit outside the frame scale, so every track shares one width.
   * @param {HTMLElement} track
   */
  function sizeTrack(track) {
    track.style.width = `${width}px`;
    /** @type {any} */ (track).trackWidth = width;
    return track;
  }

  const rulerRow = document.createElement('div');
  rulerRow.className = 'timeline-lane';
  const rulerLabel = document.createElement('p');
  rulerLabel.className = 'type-label timeline-lane-label';
  rulerLabel.textContent = 'Playhead';
  const ruler = document.createElement('div');
  ruler.id = 'timeline-scale';
  ruler.className = 'timeline-ruler';
  sizeTrack(ruler);
  ruler.setAttribute('data-px', String(model.pixelsPerFrame));
  const playhead = document.createElement('input');
  playhead.id = 'timeline-playhead';
  playhead.className = 'timeline-playhead';
  playhead.type = 'range';
  playhead.min = '0';
  playhead.max = String(maxFrame);
  playhead.step = '1';
  playhead.value = String(frame);
  playhead.setAttribute('aria-label', 'Playhead');
  playhead.setAttribute('aria-valuemin', '0');
  playhead.setAttribute('aria-valuemax', String(maxFrame / 30));
  playhead.setAttribute('aria-valuenow', String(frame / 30));
  playhead.setAttribute('aria-valuetext', formatMoment(frame * TICKS_PER_FRAME));
  playhead.setAttribute('data-span', String(model.spanFrames));
  playhead.setAttribute('data-duration', String(model.durationFrames));
  playhead.addEventListener('input', () => {
    const next = Number(playhead.value);
    if (!Number.isInteger(next)) {
      handlers.onReject('That time is outside the timeline.');
      return;
    }
    handlers.onSeek(next);
  });
  playhead.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') event.preventDefault();
  });
  ruler.append(playhead);
  const secondsPerMark = model.spanFrames / 30 > 120 ? 10 : model.spanFrames / 30 > 30 ? 5 : 1;
  for (let tick = 0; tick < model.spanFrames * TICKS_PER_FRAME; tick += secondsPerMark * TICKS_PER_SECOND) {
    const mark = document.createElement('span');
    mark.className = 'timeline-mark';
    mark.style.left = `${leftPercent(tick / TICKS_PER_FRAME, model.spanFrames)}%`;
    mark.textContent = formatClock(tick);
    mark.setAttribute('aria-hidden', 'true');
    ruler.append(mark);
  }
  const line = document.createElement('div');
  line.id = 'timeline-playhead-line';
  line.className = 'timeline-playhead-line';
  line.style.left = percent;
  line.setAttribute('aria-hidden', 'true');
  ruler.append(line);
  rulerRow.append(rulerLabel, ruler);
  scroll.append(rulerRow);

  /** @type {{ cancelled: boolean, kind: TimelineEditKind, sceneId: string, layerId: string | null, raw: string, handle: any, originLeft: string } | null} */
  let drag = null;

  /**
   * @param {any} handle
   */
  function restore(handle) {
    if (handle) handle.style.left = handle.originLeft ?? handle.style.left;
  }

  /**
   * @param {TimelineEditKind} kind
   * @param {string} sceneId
   * @param {string | null} layerId
   * @param {string} raw
   * @param {string} label
   * @param {number} atFrame
   */
  function addHandle(parent, kind, sceneId, layerId, raw, label, atFrame) {
    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'timeline-handle';
    handle.id = timelineHandleId(kind, sceneId, layerId);
    handle.style.left = `${leftPercent(atFrame, model.spanFrames)}%`;
    /** @type {any} */ (handle).originLeft = handle.style.left;
    handle.setAttribute('role', 'slider');
    handle.setAttribute('aria-orientation', 'horizontal');
    handle.setAttribute('aria-label', label);
    handle.setAttribute('aria-valuemin', '0');
    handle.setAttribute('aria-valuemax', String(maxFrame / 30));
    handle.setAttribute('aria-valuenow', String(atFrame * TICKS_PER_FRAME / TICKS_PER_SECOND));
    handle.setAttribute('aria-valuetext', label);
    handle.setAttribute('data-timeline-kind', kind);
    handle.setAttribute('data-scene-id', sceneId);
    if (layerId) handle.setAttribute('data-layer-id', layerId);
    const target = { kind, sceneId, layerId, raw };
    handle.addEventListener('pointerdown', (event) => {
      event.stopPropagation?.();
      if (typeof handle.focus === 'function') handle.focus();
      drag = { cancelled: false, ...target, handle, originLeft: /** @type {any} */ (handle).originLeft };
      if (typeof handle.setPointerCapture === 'function' && event.pointerId != null) {
        handle.setPointerCapture(event.pointerId);
      }
    });
    handle.addEventListener('pointermove', (event) => {
      if (!drag || drag.handle !== handle || drag.cancelled) return;
      const snapped = pointerFrame(parent, event, model.spanFrames);
      if (!snapped.ok) return;
      handle.style.left = `${leftPercent(snapped.frame, model.spanFrames)}%`;
    });
    handle.addEventListener('pointerup', (event) => {
      if (!drag || drag.handle !== handle) return;
      const current = drag;
      drag = null;
      const decision = resolveTimelineDrag(current, model, current.cancelled
        ? null
        : pointerFrame(parent, event, model.spanFrames));
      if (!decision.write) {
        handle.style.left = current.originLeft;
        if (decision.reason === 'invalid') handlers.onReject('That time is outside the timeline.');
        return;
      }
      handlers.onEdit({ ...target, raw: decision.edit.raw, input: handle });
    });
    handle.addEventListener('pointercancel', () => {
      if (!drag || drag.handle !== handle) return;
      drag.cancelled = true;
      const current = drag;
      drag = null;
      handle.style.left = current.originLeft;
    });
    handle.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (!drag || drag.handle !== handle) return;
        drag.cancelled = true;
        const current = drag;
        drag = null;
        handle.style.left = current.originLeft;
        event.preventDefault();
        return;
      }
      const delta = event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? -1
          : 0;
      if (delta === 0) return;
      event.preventDefault();
      const edit = nudgeEdit(model, target, delta);
      if (!edit.ok || edit.raw === raw) {
        if (!edit.ok) handlers.onReject(edit.message);
        return;
      }
      handlers.onEdit({ ...target, raw: edit.raw, input: handle });
    });
    parent.append(handle);
    return handle;
  }

  /**
   * @param {number} start
   * @param {number} end
   * @param {number} holdStart
   */
  function addRange(parent, start, end, holdStart) {
    const range = document.createElement('div');
    range.className = 'timeline-range';
    const left = leftPercent(start, model.spanFrames);
    const right = leftPercent(Math.max(end, start), model.spanFrames);
    range.style.left = `${left}%`;
    range.style.width = `${Math.max(right - left, 0)}%`;
    if (end > holdStart && end > start) {
      const hold = document.createElement('span');
      hold.className = 'timeline-hold';
      const holdLeft = Math.max(holdStart, start);
      const span = Math.max(end - start, 0.0001);
      hold.style.left = `${((holdLeft - start) / span) * 100}%`;
      hold.style.width = `${(Math.max(end - holdLeft, 0) / span) * 100}%`;
      range.append(hold);
    }
    parent.append(range);
  }

  for (const scene of model.scenes) {
    const lane = document.createElement('div');
    lane.className = 'timeline-lane';
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'timeline-lane-label';
    select.id = `timeline-scene-${scene.id}`;
    select.textContent = scene.name;
    select.setAttribute('aria-label', `Show layers in ${scene.name}`);
    if (scene.selected) select.setAttribute('aria-current', 'true');
    select.addEventListener('click', () => handlers.onSelectScene(scene.id));
    const track = document.createElement('div');
    track.className = 'timeline-lane-track';
    sizeTrack(track);
    track.addEventListener('pointerdown', (event) => {
      const target = /** @type {any} */ (event.target);
      if (target?.getAttribute?.('data-timeline-kind')) return;
      const snapped = pointerFrame(track, event, model.spanFrames);
      if (!snapped.ok) {
        handlers.onReject(snapped.message);
        return;
      }
      handlers.onSeek(snapped.frame);
    });
    addRange(track, scene.cueFrames, scene.endFrame, scene.holdStart);
    addHandle(
      track,
      'scene-cue',
      scene.id,
      null,
      formatMoment(scene.cueFrames * TICKS_PER_FRAME),
      `Starts at for ${scene.name}, ${formatMoment(scene.cueFrames * TICKS_PER_FRAME)}`,
      scene.cueFrames,
    );
    addHandle(
      track,
      'scene-hold',
      scene.id,
      null,
      formatLength(scene.holdFrames * TICKS_PER_FRAME),
      `Pause at the end for ${scene.name}, ${formatLength(scene.holdFrames * TICKS_PER_FRAME)}`,
      scene.endFrame,
    );
    lane.append(select, track);
    scroll.append(lane);
  }

  if (model.selectedSceneId && !model.emptyScenes) {
    const heading = document.createElement('p');
    heading.className = 'type-label timeline-object-heading';
    const selected = model.scenes.find((scene) => scene.id === model.selectedSceneId);
    heading.textContent = `Layers in ${selected?.name ?? model.selectedSceneId}`;
    scroll.append(heading);
    if (model.emptyObjects) {
      const empty = document.createElement('p');
      empty.className = 'type-body timeline-empty';
      empty.textContent = 'This scene has no layers.';
      scroll.append(empty);
    }
  }

  for (const object of model.objects) {
    const lane = document.createElement('div');
    lane.className = 'timeline-lane';
    const label = document.createElement('p');
    label.className = 'type-label timeline-lane-label';
    label.textContent = object.name;
    const track = document.createElement('div');
    track.className = 'timeline-lane-track';
    sizeTrack(track);
    if (object.drawDurationTicks !== null) {
      addRange(track, object.startFrame, object.endFrame, object.endFrame);
    }
    addHandle(
      track,
      'object-cue',
      object.sceneId,
      object.layerId,
      formatMoment(object.cueFrames * TICKS_PER_FRAME),
      `Starts at for ${object.name}, ${formatMoment(object.cueFrames * TICKS_PER_FRAME)}`,
      object.startFrame,
    );
    if (object.drawDurationTicks !== null) {
      addHandle(
        track,
        'object-duration',
        object.sceneId,
        object.layerId,
        formatLength(object.drawDurationTicks),
        `Drawing time for ${object.name}, ${formatLength(object.drawDurationTicks)}`,
        object.endFrame,
      );
    }
    lane.append(label, track);
    scroll.append(lane);
  }

  root.append(scroll);
}
