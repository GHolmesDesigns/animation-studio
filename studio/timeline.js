// @ts-check
// Timeline controls for viewing and editing project time.
import { objectRowsForScene } from './object-timing.js';
import { layerWordState } from './layer-word.js';
import { formatClock, formatLength, formatMoment, TICKS_PER_FRAME, TICKS_PER_SECOND } from './time.js';
import { scrubMaxFrame } from './scene-timing.js';
import { bindTimelineDrag, END_PAUSE_MIN_WIDTH } from './timeline-drag.js';
import { renderAudioTrack } from './timeline-audio.js';

export const TIMELINE_LABEL_WIDTH = 112;
export const TIMELINE_MAX_PX_PER_SECOND = 160;
const END_PAUSE_GUTTER = END_PAUSE_MIN_WIDTH + 12;
const MARK_SPACE = 76;
const ZOOM_FACTOR = 2;

/** @typedef {{ id: string, name: string, start: number, end: number, length: number, duration: number, overlap: boolean, selected: boolean }} SceneBlock */
/** @typedef {{ id: string, name: string, start: number, end: number, length: number, warning: string | null, wordTicks?: number }} LayerBar */
/** @typedef {{ duration: number, scenes: SceneBlock[], layers: LayerBar[], selectedSceneId: string | null }} TimelineModel */
/** @typedef {{ onSeek: (frame: number) => void, onSelectScene: (id: string) => void, onSelectEndPause?: (id: string) => void, onSelectLayer?: (id: string) => void, onRestoreWord?: (sceneId: string, layerId: string, ticks: number) => Promise<{ ok: boolean, message?: string }>, selectedLayerId?: string | null, audio?: import('./timeline-audio.js').AudioRows, onDrag?: (target: import('../src/project/timeline-drag.js').DragTarget, ticks: number) => void }} TimelineHandlers */
/** @typedef {{ mode: 'whole' | 'scene' | 'custom', scale: number, width: number, selectedLayer: string | null, model: TimelineModel, handlers: TimelineHandlers, view: import('./scene-timing.js').SceneTimingView, doc: Document, frame: number, boundary?: boolean, active: boolean, observer?: ResizeObserver, scroll?: HTMLElement, content?: HTMLElement }} TimelineState */
/** @type {WeakMap<HTMLElement, TimelineState>} */
const states = new WeakMap();

/** @param {number} value */
function seconds(value) { return Math.max(0, Number.isFinite(value) ? value : 0) / 30; }

/** @param {import('./scene-timing.js').SceneTimingView} view @param {string | null} selectedSceneId
 * @returns {TimelineModel} */
export function buildTimelineModel(view, selectedSceneId) {
  const duration = Math.max(0, Number.isFinite(view.durationFrames) ? view.durationFrames : 0);
  const selected = view.scenes.find((scene) => scene.id === selectedSceneId) ?? view.scenes[0] ?? null;
  const scenes = view.scenes.map((scene, index) => {
    const start = Math.max(0, scene.cueFrames);
    const actualEnd = start + Math.max(0, (scene.durationTicks ?? 0) / TICKS_PER_FRAME);
    const next = view.scenes[index + 1];
    const end = Math.max(start, next ? next.cueFrames : scene.durationTicks === null ? duration
      : Math.min(duration, start + Math.max(0, scene.durationTicks - scene.holdTicks) / TICKS_PER_FRAME));
    // C181 treats consecutive equal cues as overlapping, including empty scenes.
    const sameCue = view.scenes[index - 1]?.cueTicks === scene.cueTicks
      || view.scenes[index + 1]?.cueTicks === scene.cueTicks;
    const overlap = sameCue || view.scenes.some((other) => other.id !== scene.id
      && start < other.cueFrames + Math.max(0, (other.durationTicks ?? 0) / TICKS_PER_FRAME)
      && other.cueFrames < actualEnd);
    return { id: scene.id, name: scene.name, start, end, length: end - start, duration: actualEnd - start,
      overlap, selected: scene.id === selected?.id };
  });
  const order = Array.isArray(selected?.drawingOrder) ? selected.drawingOrder : [];
  const rank = new Map(order.map((id, index) => [id, index]));
  const cueLayers = selected ? objectRowsForScene(selected).map((layer) => {
    const cue = selected.objectCues.find((entry) => entry.layerId === layer.layerId);
    const pathlessDraw = cue?.reveal === 'draw' && selected.layers.find((entry) => entry.id === layer.layerId)?.hasPaths === false;
    const startTicks = typeof cue?.visibleFromTicks === 'number' ? cue.visibleFromTicks : pathlessDraw ? 0 : layer.cueTicks;
    const endTicks = typeof cue?.drawEndTicks === 'number' ? cue.drawEndTicks
      : startTicks + (layer.drawDurationTicks ?? 0);
    const start = selected.cueFrames + startTicks / TICKS_PER_FRAME;
    const length = Math.max(0, (endTicks - startTicks) / TICKS_PER_FRAME);
    const { word, moved, wordTicks } = layerWordState(view, selected, cue);
    const warning = moved && word
      ? layer.name + ' no longer starts on “' + word.text + '”.' : null;
    return { id: layer.layerId, name: layer.name, start, end: start + length, length, warning,
      ...(moved && wordTicks !== null ? { wordTicks } : {}) };
  }) : [];
  // Pathless raster layers have no cue until edited. They appear at scene start.
  const cueIds = new Set(cueLayers.map((layer) => layer.id));
  const staticLayers = selected ? selected.layers.filter((layer) => !cueIds.has(layer.id))
    .sort((a, b) => a.stackIndex - b.stackIndex)
    .map((layer) => ({ id: layer.id, name: layer.name, start: selected.cueFrames, end: selected.cueFrames, length: 0, warning: null })) : [];
  const layers = [...cueLayers, ...staticLayers].sort((a, b) =>
    (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
  return { duration, scenes, layers, selectedSceneId: selected?.id ?? null };
}

/** @param {number} durationFrames @param {number} viewportWidth */
export function fitScale(durationFrames, viewportWidth) {
  return Math.max(1, viewportWidth) / Math.max(seconds(durationFrames), 1 / 30);
}

/** @param {number} scale @param {number} fit */
export function clampScale(scale, fit, limit = TIMELINE_MAX_PX_PER_SECOND) {
  return Math.max(fit, Math.min(Math.max(limit, fit), scale));
}

/** @param {number} frame @param {number} scale */
export function frameToPosition(frame, scale) { return seconds(frame) * scale; }

/** @param {number} x @param {number} scale @param {number} duration */
export function positionToFrame(x, scale, duration) {
  if (!Number.isFinite(x) || !Number.isFinite(scale) || scale <= 0) return 0;
  return Math.max(0, Math.min(scrubMaxFrame(duration), Math.round(x / scale * 30)));
}

/** @param {number} raw */
function niceStep(raw) {
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
  return steps.find((step) => step >= raw) ?? Math.ceil(raw / 3600) * 3600;
}

/** @param {number} durationFrames @param {number} scale */
export function rulerMarks(durationFrames, scale) {
  if (!Number.isFinite(scale) || scale <= 0 || durationFrames <= 0) return [];
  const duration = seconds(durationFrames);
  const width = duration * scale;
  const step = niceStep(Math.max(MARK_SPACE / scale, duration / 2000));
  const marks = [];
  for (let second = 0; second <= duration; second += step) {
    const label = formatClock(second * TICKS_PER_SECOND);
    const x = second * scale;
    // Leave room for the label at the right edge.
    if (second > 0 && x + label.length * 8 + 8 > width) break;
    marks.push({ second, x, label });
  }
  return marks;
}

/** @param {number} start @param {number} length @param {number} scale @param {number} width */
export function barGeometry(start, length, scale, width) {
  const x = Math.min(Math.max(0, width - 6), frameToPosition(start, scale));
  return { x, width: Math.min(Math.max(6, frameToPosition(length, scale)), Math.max(6, width - x)) };
}

/** @param {string} name @param {number} start @param {number} length */
function itemLabel(name, start, length) {
  return name + ', starts ' + formatMoment(start * TICKS_PER_FRAME)
    + ', length ' + formatLength(length * TICKS_PER_FRAME);
}

/** @param {HTMLElement} root */
function availableWidth(root) {
  return Math.max(1, (root.clientWidth || 832) - TIMELINE_LABEL_WIDTH - END_PAUSE_GUTTER - 2);
}

/** @param {HTMLElement} root @param {TimelineState} state */
function fitFor(root, state) { return fitScale(state.model.duration, availableWidth(root)); }

/** @param {HTMLElement} root @param {TimelineState} state */
function scaleFor(root, state) {
  const fit = fitFor(root, state);
  if (state.mode === 'whole') return fit;
  if (state.mode === 'scene') {
    const selected = state.model.scenes.find((scene) => scene.selected);
    return Math.max(fit, fitScale(Math.max(1, selected?.duration ?? 1), availableWidth(root)));
  }
  return clampScale(state.scale, fit, maxScaleFor(root, state));
}

/** @param {HTMLElement} root @param {TimelineState} state */
function maxScaleFor(root, state) {
  const scene = state.model.scenes.find((row) => row.selected);
  return Math.max(TIMELINE_MAX_PX_PER_SECOND, fitFor(root, state) * 16,
    scene ? fitScale(Math.max(1, scene.duration), availableWidth(root)) * 2 : 0);
}

/** @param {HTMLElement} root @param {TimelineState} state @param {'whole' | 'scene' | 'custom'} mode
 * @param {number} [scale] @param {number} [anchor] */
function changeZoom(root, state, mode, scale = state.scale, anchor = availableWidth(root) / 2) {
  const oldScale = state.scale;
  const oldLeft = state.scroll?.scrollLeft ?? 0;
  state.mode = mode;
  state.scale = scale;
  state.scale = scaleFor(root, state);
  paint(root, state);
  if (!state.scroll) return;
  if (mode === 'whole') state.scroll.scrollLeft = 0;
  else if (mode === 'scene') {
    const selected = state.model.scenes.find((scene) => scene.selected);
    state.scroll.scrollLeft = frameToPosition(selected?.start ?? 0, state.scale);
  } else {
    state.scroll.scrollLeft = Math.max(0, (oldLeft + anchor) * state.scale / oldScale - anchor);
  }
}

/** @param {HTMLElement} root */
export function resetTimeline(root) {
  const state = states.get(root);
  if (state) {
    state.active = false;
    state.mode = 'whole';
    state.selectedLayer = null;
    state.frame = 0;
    state.scroll = undefined;
    state.content = undefined;
  }
  root.replaceChildren();
}

/** @param {HTMLElement} root @param {number} frame */
export function revealTimelineFrame(root, frame) {
  const state = states.get(root);
  if (!state?.scroll) return;
  const width = availableWidth(root);
  const x = frameToPosition(frame, state.scale);
  if (x < state.scroll.scrollLeft) state.scroll.scrollLeft = x;
  else if (x > state.scroll.scrollLeft + width - 2) state.scroll.scrollLeft = Math.max(0, x - width + 2);
}

/** @param {Document} doc @param {number} frame @param {boolean} [playing] @param {boolean} [boundary] */
export function setTimelinePlayhead(doc, frame, playing = false, boundary = false) {
  const root = doc.getElementById('timeline');
  if (!root) return;
  const state = states.get(root);
  if (!state) return;
  state.boundary = boundary;
  const max = boundary ? state.model.duration : scrubMaxFrame(state.model.duration);
  const at = Math.max(0, Math.min(max, Math.round(frame) || 0));
  state.frame = at;
  state.content?.style.setProperty?.('--timeline-playhead', frameToPosition(at, state.scale) + 'px');
  const ruler = doc.getElementById('timeline-playhead');
  if (ruler) {
    ruler.setAttribute('aria-valuemax', String(seconds(max)));
    ruler.setAttribute('aria-valuenow', String(seconds(at)));
    ruler.setAttribute('aria-valuetext', formatMoment(at * TICKS_PER_FRAME));
  }
  if (playing) revealTimelineFrame(root, at);
}

/** @param {Document} doc @param {HTMLElement} root @param {import('./scene-timing.js').SceneTimingView} view
 * @param {string | null} selectedSceneId @param {number} frame @param {TimelineHandlers} handlers */
export function renderTimeline(doc, root, view, selectedSceneId, frame, handlers) {
  const model = buildTimelineModel(view, selectedSceneId);
  let state = states.get(root);
  if (!state) {
    state = { mode: 'whole', scale: 1, width: availableWidth(root), selectedLayer: null, model, handlers, view, doc, frame, active: true };
    states.set(root, state);
    const current = state;
    const Observer = doc.defaultView?.ResizeObserver;
    if (Observer) {
      current.observer = new Observer(() => {
        if (!current.active) return;
        const width = availableWidth(root);
        if (width === current.width) return;
        current.width = width;
        current.scale = scaleFor(root, current);
        paint(root, current);
      });
      current.observer.observe(root);
    }
    doc.addEventListener?.('keydown', (event) => {
      const target = /** @type {HTMLElement | null} */ (event.target);
      if (!current.active || (event.key !== '!' && event.code !== 'Digit1') || !event.shiftKey || !root.getClientRects?.().length
        || target?.matches?.('textarea, [contenteditable="true"], input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="button"])')) return;
      event.preventDefault();
      changeZoom(root, current, 'whole');
    });
  }
  if (state.model.selectedSceneId !== model.selectedSceneId) state.selectedLayer = null;
  if ('selectedLayerId' in handlers) state.selectedLayer = handlers.selectedLayerId ?? null;
  state.active = true;
  state.model = model;
  state.handlers = handlers;
  state.view = view;
  state.frame = frame;
  state.width = availableWidth(root);
  state.scale = scaleFor(root, state);
  paint(root, state);
  setTimelinePlayhead(doc, frame, false, state.boundary);
}

/** @param {HTMLElement} root @param {TimelineState} state */
function paint(root, state) {
  const doc = state.doc;
  const oldScroll = state.scroll?.scrollLeft ?? 0;
  const focusedId = doc.activeElement?.id;
  root.replaceChildren();
  const toolbar = doc.createElement('div');
  toolbar.className = 'timeline-toolbar';
  toolbar.setAttribute('aria-label', 'Timeline zoom');
  const fit = fitFor(root, state);
  const max = maxScaleFor(root, state);
  /** @param {string} id @param {string} label @param {() => void} click @param {boolean} disabled */
  function zoomButton(id, label, click, disabled) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.id = id;
    button.className = 'control';
    button.textContent = label;
    button.disabled = disabled;
    button.addEventListener('click', click);
    toolbar.append(button);
  }
  zoomButton('timeline-zoom-in', 'Zoom in', () => changeZoom(root, state, 'custom', clampScale(state.scale * ZOOM_FACTOR, fit, max)), state.scale >= max);
  zoomButton('timeline-zoom-out', 'Zoom out', () => changeZoom(root, state, 'custom', clampScale(state.scale / ZOOM_FACTOR, fit, max)), state.scale <= fit);
  zoomButton('timeline-whole', 'Whole video', () => changeZoom(root, state, 'whole'), false);
  zoomButton('timeline-scene-zoom', 'This scene', () => changeZoom(root, state, 'scene'), !state.model.selectedSceneId);
  root.append(toolbar);
  const scroll = doc.createElement('div');
  scroll.className = 'timeline-scroll';
  const content = doc.createElement('div');
  content.className = 'timeline-content';
  const width = Math.max(1, frameToPosition(state.model.duration, state.scale));
  const trackWidth = width + (state.model.scenes.length ? END_PAUSE_GUTTER : 0);
  content.style.width = (trackWidth + TIMELINE_LABEL_WIDTH) + 'px';
  content.style.setProperty?.('--timeline-label-width', TIMELINE_LABEL_WIDTH + 'px');
  content.style.setProperty?.('--timeline-playhead', frameToPosition(state.frame, state.scale) + 'px');
  state.scroll = scroll;
  state.content = content;

  /** @param {HTMLElement} track */
  function scrub(track) {
    let pointer = -1;
    /** @param {PointerEvent} event */
    const seek = (event) => {
      const rect = track.getBoundingClientRect();
      state.handlers.onSeek(positionToFrame(event.clientX - rect.left, state.scale, state.model.duration));
    };
    track.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || (/** @type {Element} */ (event.target)).closest('button, input, select, summary, label, details')) return;
      pointer = event.pointerId;
      track.setPointerCapture?.(pointer);
      seek(event);
    });
    track.addEventListener('pointermove', (event) => { if (event.pointerId === pointer) seek(event); });
    track.addEventListener('pointerup', (event) => {
      if (event.pointerId !== pointer) return;
      seek(event);
      pointer = -1;
    });
    track.addEventListener('pointercancel', () => { pointer = -1; });
  }
  /** @param {string} label @param {string} className */
  function row(label, className) {
    const lane = doc.createElement('div');
    lane.className = 'timeline-row ' + className;
    const name = doc.createElement('div');
    name.className = 'timeline-row-label';
    name.textContent = label;
    const track = doc.createElement('div');
    track.className = 'timeline-track';
    track.style.width = trackWidth + 'px';
    lane.append(name, track);
    content.append(lane);
    scrub(track);
    return { lane, track };
  }
  const ruler = row('Time', 'timeline-ruler');
  ruler.track.id = 'timeline-playhead';
  ruler.track.tabIndex = 0;
  ruler.track.setAttribute('role', 'slider');
  ruler.track.setAttribute('aria-label', 'Timeline playhead');
  ruler.track.setAttribute('aria-valuemin', '0');
  ruler.track.setAttribute('aria-valuemax', String(seconds(scrubMaxFrame(state.model.duration))));
  ruler.track.addEventListener('keydown', (event) => {
    const value = Number(ruler.track.getAttribute('aria-valuenow')) * 30;
    const next = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? value + 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? value - 1
        : event.key === 'Home' ? 0 : event.key === 'End' ? scrubMaxFrame(state.model.duration) : null;
    if (next === null) return;
    event.preventDefault();
    state.handlers.onSeek(Math.max(0, Math.min(scrubMaxFrame(state.model.duration), Math.round(next))));
  });
  for (const mark of rulerMarks(state.model.duration, state.scale)) {
    const el = doc.createElement('span');
    el.className = 'timeline-mark';
    el.style.left = mark.x + 'px';
    el.textContent = mark.label;
    el.setAttribute('aria-hidden', 'true');
    ruler.track.append(el);
  }
  const scenes = row('Scenes', 'timeline-scenes');
  /** @param {HTMLElement} track @param {string} id @param {string} name @param {number} start
   * @param {number} length @param {boolean} selected @param {string} kind @param {() => void} click */
  function item(track, id, name, start, length, selected, kind, click, labelLength = length) {
    const bar = doc.createElement('button');
    const geometry = barGeometry(start, length, state.scale, width);
    bar.type = 'button';
    bar.id = id;
    bar.className = 'timeline-item ' + kind + (length === 0 ? ' timeline-instant' : '');
    bar.style.left = geometry.x + 'px';
    bar.style.width = geometry.width + 'px';
    bar.setAttribute('aria-label', itemLabel(name, start, labelLength));
    bar.setAttribute('aria-pressed', String(selected));
    bar.title = itemLabel(name, start, labelLength);
    if (kind === 'timeline-scene-block') bar.textContent = name + ' · ' + formatLength(labelLength * TICKS_PER_FRAME);
    bar.addEventListener('click', click);
    track.append(bar);
    return bar;
  }
  // Coincident blocks retain their time positions. Stack only intersecting
  // hit areas within the Scenes track so every block remains pointer-selectable.
  const lanes = [];
  let lastSceneRight = 0;
  let lastSceneLane = 0;
  for (const scene of state.model.scenes) {
    const geometry = barGeometry(scene.start, scene.length, state.scale, width);
    geometry.width = Math.min(width, Math.max(12, geometry.width));
    geometry.x = Math.min(geometry.x, Math.max(0, width - geometry.width));
    let lane = lanes.findIndex((ranges) => ranges.every((range) =>
      geometry.x >= range.end - 0.01 || geometry.x + geometry.width <= range.start + 0.01));
    if (lane < 0) { lane = lanes.length; lanes.push([]); }
    lanes[lane].push({ start: geometry.x, end: geometry.x + geometry.width });
    if (scene === state.model.scenes.at(-1)) {
      lastSceneRight = geometry.x + geometry.width;
      lastSceneLane = lane;
    }
    const bar = item(scenes.track, 'timeline-scene-' + scene.id, scene.name, scene.start, scene.length,
      scene.selected, 'timeline-scene-block', () => state.handlers.onSelectScene(scene.id), scene.duration);
    bar.style.left = geometry.x + 'px';
    bar.style.width = geometry.width + 'px';
    bar.style.top = (4 + lane * 29) + 'px';
    bar.style.bottom = 'auto';
    bar.style.height = '25px';
    if (scene.overlap) {
      bar.className += ' timeline-overlap';
      bar.setAttribute('aria-label', itemLabel(scene.name, scene.start, scene.duration) + ', overlaps another scene');
    }
  }
  const last = state.view.scenes.at(-1);
  if (last) {
    const target = state.view.timelineDrag?.find((row) => row.kind === 'scene-end' && row.sceneId === last.id);
    const pauseStart = target?.offset ?? last.cueTicks + Math.max(0, (last.durationTicks ?? 0) - last.holdTicks);
    const pause = doc.createElement('button');
    pause.type = 'button';
    pause.id = 'timeline-end-pause-' + last.id;
    pause.className = 'timeline-item timeline-end-pause';
    pause.textContent = 'End pause ' + formatLength(last.holdTicks);
    pause.setAttribute('aria-label', pause.textContent + ', select to edit');
    pause.title = pause.textContent + '. Select to edit Pause at the end.';
    pause.style.left = Math.max(lastSceneRight, pauseStart / TICKS_PER_SECOND * state.scale) + 'px';
    pause.style.width = (END_PAUSE_MIN_WIDTH + last.holdTicks / TICKS_PER_SECOND * state.scale) + 'px';
    pause.style.top = (4 + lastSceneLane * 29) + 'px';
    pause.style.bottom = 'auto';
    pause.style.height = '25px';
    pause.addEventListener('click', () => (state.handlers.onSelectEndPause ?? state.handlers.onSelectScene)(last.id));
    scenes.track.append(pause);
  }
  if (lanes.length > 1) scenes.track.style.minHeight = (lanes.length * 29 + 4) + 'px';
  const heading = doc.createElement('p');
  heading.className = 'timeline-object-heading';
  const selected = state.model.scenes.find((scene) => scene.selected);
  heading.textContent = selected ? 'Layers in ' + selected.name : 'Scenes and layers';
  content.append(heading);
  function empty(message) {
    const text = doc.createElement('p');
    text.className = 'timeline-empty';
    text.textContent = message;
    content.append(text);
  }
  if (!state.model.scenes.length) empty('Add a scene in Compose to start the timeline.');
  else if (!state.model.layers.length) empty('Add artwork or text to this scene in Compose to see its layers.');
  for (const layer of state.model.layers) {
    const lane = row(layer.name, 'timeline-layer');
    const bar = item(lane.track, 'timeline-layer-' + layer.id, layer.name, layer.start, layer.length,
      state.selectedLayer === layer.id, 'timeline-layer-bar', () => {
        state.selectedLayer = layer.id;
        if (state.handlers.onSelectLayer) { state.handlers.onSelectLayer(layer.id); return; }
        paint(root, state);
        doc.getElementById('timeline-layer-' + layer.id)?.focus();
      });
    if (layer.warning) {
      bar.className += ' timeline-word-mismatch';
      bar.setAttribute('aria-label', itemLabel(layer.name, layer.start, layer.length) + '. ' + layer.warning);
      bar.title = layer.warning;
      const warning = doc.createElement('p');
      warning.className = 'timeline-word-warning';
      warning.textContent = layer.warning;
      content.append(warning);
      if (state.handlers.onRestoreWord && selected && typeof layer.wordTicks === 'number') {
        const restore = doc.createElement('button');
        restore.type = 'button';
        restore.className = 'control timeline-word-restore';
        restore.textContent = 'Put back on word';
        restore.setAttribute('aria-label', 'Put ' + layer.name + ' back on its word');
        const error = doc.createElement('p');
        error.className = 'timeline-word-warning';
        error.setAttribute('role', 'alert');
        const restoreWord = state.handlers.onRestoreWord;
        const ticks = layer.wordTicks;
        restore.addEventListener('click', async () => {
          restore.disabled = true;
          try {
            const result = await restoreWord(selected.id, layer.id, ticks);
            if (!result.ok) error.textContent = result.message ?? 'The layer could not be moved.';
          } catch {
            error.textContent = 'The layer could not be moved.';
          } finally {
            restore.disabled = false;
          }
        });
        content.append(restore, error);
      }
    }
  }
  if (state.handlers.audio) {
    const scene = state.view.scenes.find((row) => row.id === state.model.selectedSceneId);
    const cue = scene?.objectCues.find((row) => row.layerId === state.selectedLayer);
    const selectedWord = Number.isInteger(cue?.anchor?.wordIndex) ? cue.anchor.wordIndex : null;
    for (const kind of /** @type {const} */ (['voice', 'music'])) {
      const lane = row(kind === 'voice' ? 'Voice' : 'Music', 'timeline-audio-row');
      renderAudioTrack(doc, lane.track, kind, {
        audio: state.handlers.audio, view: state.view, scale: state.scale, width, mode: state.mode,
        selectedWord, onSeek: state.handlers.onSeek,
      });
    }
  }
  const line = doc.createElement('div');
  line.className = 'timeline-playhead-line';
  line.setAttribute('aria-hidden', 'true');
  content.append(line);
  scroll.append(content);
  root.append(scroll);
  scroll.scrollLeft = oldScroll;
  scroll.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const rect = scroll.getBoundingClientRect();
    const anchor = Math.max(0, event.clientX - rect.left - TIMELINE_LABEL_WIDTH);
    const next = clampScale(state.scale * Math.exp(-event.deltaY * 0.002), fitFor(root, state), maxScaleFor(root, state));
    changeZoom(root, state, 'custom', next, anchor);
  }, { passive: false });
  if (state.handlers.onDrag) bindTimelineDrag(root, {
    targets: state.view.timelineDrag ?? [], scenes: state.view.scenes,
    words: state.view.narration?.words ?? [], frame: state.frame, selectedSceneId: state.model.selectedSceneId,
  }, state.scale, state.handlers.onDrag);
  setTimelinePlayhead(doc, state.frame, false, state.boundary);
  if (focusedId && focusedId.startsWith('timeline-')) doc.getElementById(focusedId)?.focus?.({ preventScroll: true });
}
