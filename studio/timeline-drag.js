// @ts-check
// Pointer and keyboard editing for timeline items. Project writes happen on release.
import { formatLength, formatMoment, TICKS_PER_FRAME, TICKS_PER_SECOND } from './time.js';

// Keep a zero-length pause selectable and its label readable at whole-video zoom.
export const END_PAUSE_MIN_WIDTH = 132;

/** @typedef {import('../src/project/timeline-drag.js').DragTarget} DragTarget */
/** @typedef {{ targets: DragTarget[], scenes: Array<{ id: string, cueTicks: number, durationTicks: number | null }>, words: Array<{ startTicks: number }>, frame: number, selectedSceneId: string | null }} DragContext */

/** Snap a dragged edge in project time. Alt bypasses the three magnetic targets.
 * @param {DragTarget} target @param {number} raw @param {number} scale
 * @param {DragContext} context @param {boolean} alt */
export function dragValue(target, raw, scale, context, alt) {
  let value = Math.round(raw / TICKS_PER_FRAME) * TICKS_PER_FRAME;
  if (!alt && scale > 0) {
    const offset = target.kind === 'layer-duration' ? target.offset : 0;
    const position = raw + offset;
    const points = [context.frame * TICKS_PER_FRAME, ...context.scenes.flatMap((s) => [s.cueTicks, s.cueTicks + (s.durationTicks ?? 0)]),
      ...context.words.map((w) => w.startTicks)];
    let distance = 8;
    for (const point of points) {
      const px = Math.abs(point - position) / TICKS_PER_SECOND * scale;
      if (px < distance) {
        distance = px;
        value = Math.round((point - offset) / TICKS_PER_FRAME) * TICKS_PER_FRAME;
      }
    }
  }
  return Math.max(target.min, Math.min(target.max ?? Number.MAX_SAFE_INTEGER - TICKS_PER_FRAME, value));
}

/** @param {DragTarget} target @param {number} value @param {number} raw */
export function dragLabel(target, value, raw) {
  const length = target.kind === 'layer-duration' || target.kind === 'scene-end';
  const shown = length ? formatLength(Math.max(0, value - (target.kind === 'scene-end' ? target.offset : 0))) : formatMoment(value);
  if (raw < target.min && target.kind === 'layer-duration') return shown + ' · ' + target.minName + ' needs at least ' + formatLength(target.min);
  if (raw < target.min) return shown + ' · ' + target.minName + ' is still drawing until ' + formatMoment(target.min);
  if (target.max !== null && raw > target.max) return shown + ' · ' + target.maxName + ' needs time to finish';
  return shown;
}

/** @param {HTMLElement} root @param {DragContext} context @param {number} scale
 * @param {(target: DragTarget, ticks: number) => void} commit */
export function bindTimelineDrag(root, context, scale, commit) {
  const doc = root.ownerDocument;
  if (!doc || !root.querySelector || !context.targets.length) return;
  /** @param {DragTarget} target @param {HTMLElement} handle @param {HTMLElement | null} bar */
  function bind(target, handle, bar) {
    let active = false;
    let pointer = -1;
    let origin = 0;
    let value = target.value;
    let moved = false;
    /** @type {HTMLElement | null} */
    let label = null;
    const originalHandle = handle.style.cssText;
    const originalBar = bar?.style.cssText ?? '';
    const sceneIndex = context.scenes.findIndex((s) => s.id === target.sceneId);
    const sceneBar = target.kind === 'scene-boundary'
      ? doc.getElementById('timeline-scene-' + target.sceneId) : null;
    const previousBar = target.kind === 'scene-boundary' && sceneIndex > 0
      ? doc.getElementById('timeline-scene-' + context.scenes[sceneIndex - 1].id) : null;
    const originalScene = sceneBar?.style.cssText ?? '';
    const originalPrevious = previousBar?.style.cssText ?? '';
    const sceneLeft = Number.parseFloat(sceneBar?.style.left ?? '0') || 0;
    const sceneWidth = Number.parseFloat(sceneBar?.style.width ?? '0') || 0;
    const previousWidth = Number.parseFloat(previousBar?.style.width ?? '0') || 0;
    const barWidth = Number.parseFloat(bar?.style.width ?? '0') || 0;
    const barText = bar?.textContent ?? '';
    /** @param {number} x @param {number} y @param {string} text */
    function show(x, y, text) {
      if (!label) {
        label = doc.createElement('div');
        label.className = 'timeline-drag-label';
        label.setAttribute('role', 'status');
        doc.body.append(label);
      }
      label.textContent = text;
      label.style.left = Math.max(8, Math.min(x + 12, (doc.defaultView?.innerWidth ?? 1200) - 220)) + 'px';
      label.style.top = Math.max(8, y - 35) + 'px';
    }
    function restore() {
      handle.style.cssText = originalHandle;
      if (bar) {
        bar.style.cssText = originalBar;
        if (target.kind === 'scene-end') bar.textContent = barText;
      }
      if (sceneBar) sceneBar.style.cssText = originalScene;
      if (previousBar) previousBar.style.cssText = originalPrevious;
      label?.remove();
      label = null;
    }
    /** @param {PointerEvent} event */
    function move(event) {
      const dx = event.clientX - origin;
      if (Math.abs(dx) >= 2) moved = true;
      const raw = target.value + dx * TICKS_PER_SECOND / scale;
      value = dx === 0 ? target.value : dragValue(target, raw, scale, context, event.altKey);
      const delta = (value - target.value) / TICKS_PER_SECOND * scale;
      handle.style.transform = 'translateX(' + delta + 'px)';
      if (bar && target.kind === 'layer-start') bar.style.transform = 'translateX(' + delta + 'px)';
      if (bar && target.kind === 'layer-duration') bar.style.width =
        Math.max(6, (target.value + delta * TICKS_PER_SECOND / scale) / TICKS_PER_SECOND * scale) + 'px';
      if (bar && target.kind === 'scene-end') {
        const width = Math.max(END_PAUSE_MIN_WIDTH, barWidth + delta);
        bar.style.width = width + 'px';
        handle.style.transform = 'translateX(' + (width - barWidth) + 'px)';
        bar.textContent = 'End pause ' + formatLength(Math.max(0, value - target.offset));
      }
      if (sceneBar && target.kind === 'scene-boundary') {
        sceneBar.style.left = (sceneLeft + delta) + 'px';
        sceneBar.style.width = Math.max(12, sceneWidth - delta) + 'px';
        if (previousBar) previousBar.style.width = Math.max(12, previousWidth + delta) + 'px';
      }
      show(event.clientX, event.clientY, dragLabel(target, value, raw));
    }
    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || active) return;
      active = true; moved = false; pointer = event.pointerId; origin = event.clientX; value = target.value;
      handle.focus({ preventScroll: true });
      handle.setPointerCapture?.(pointer);
      if (target.kind !== 'layer-start') event.preventDefault();
    });
    handle.addEventListener('pointermove', (event) => {
      if (!active || event.pointerId !== pointer) return;
      event.preventDefault(); move(event);
    });
    handle.addEventListener('pointerup', (event) => {
      if (!active || event.pointerId !== pointer) return;
      // The browser may coalesce the final move into the release event.
      if (moved || Math.abs(event.clientX - origin) >= 2) move(event);
      active = false; restore();
      if (moved && value !== target.value) commit(target, value);
    });
    const cancel = () => { if (active) { active = false; moved = true; restore(); } };
    handle.addEventListener('pointercancel', cancel);
    handle.addEventListener('lostpointercapture', cancel);
    handle.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && active) { event.preventDefault(); cancel(); return; }
      if (active || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
      event.preventDefault();
      const step = event.shiftKey ? TICKS_PER_SECOND : TICKS_PER_FRAME;
      const next = Math.max(target.min, Math.min(target.max ?? Number.MAX_SAFE_INTEGER - TICKS_PER_FRAME,
        target.value + (event.key === 'ArrowLeft' ? -step : step)));
      if (next !== target.value) commit(target, next);
    });
    handle.addEventListener('click', (event) => {
      if (moved) { event.preventDefault(); event.stopImmediatePropagation(); moved = false; }
    }, true);
  }
  for (const target of context.targets) {
    if (target.layerId && target.sceneId !== context.selectedSceneId) continue;
    if (target.kind === 'layer-start') {
      const bar = doc.getElementById('timeline-layer-' + target.layerId);
      if (bar) {
        bar.title += '. Drag or use Left and Right to change the start.';
        bind(target, bar, bar);
      }
      continue;
    }
    const bar = target.kind === 'layer-duration' ? doc.getElementById('timeline-layer-' + target.layerId)
      : target.kind === 'scene-end' ? doc.getElementById('timeline-end-pause-' + target.sceneId) : null;
    const scene = doc.getElementById('timeline-scene-' + target.sceneId);
    const track = (bar ?? scene)?.parentElement;
    if (!track) continue;
    const handle = doc.createElement('button');
    handle.type = 'button';
    handle.className = 'timeline-drag-handle ' + (target.kind === 'layer-duration' ? 'timeline-layer-edge'
      : target.kind === 'scene-end' ? 'timeline-end-pause-edge' : 'timeline-scene-edge');
    handle.id = 'timeline-drag-' + target.kind + '-' + (target.layerId ?? target.sceneId);
    const at = target.value + (target.kind === 'layer-duration' ? target.offset : 0);
    const width = track.getBoundingClientRect().width;
    const x = at / TICKS_PER_SECOND * scale;
    handle.style.left = target.kind === 'scene-end' && bar
      ? (Number.parseFloat(bar.style.left) + Number.parseFloat(bar.style.width) - 10) + 'px'
      : Math.max(0, Math.min(width - 10, x - 5)) + 'px';
    const name = bar?.getAttribute('aria-label') ?? scene?.getAttribute('aria-label') ?? target.sceneId;
    const action = target.kind === 'scene-boundary' ? 'Scene boundary for '
      : target.kind === 'scene-end' ? 'Resize end pause for ' : 'Drawing time for ';
    handle.setAttribute('aria-label', target.kind === 'scene-end'
      ? 'Resize end pause, ' + dragLabel(target, target.value, target.value)
      : action + name + ', ' + dragLabel(target, target.value, target.value));
    handle.title = 'Drag or use Left and Right to change timing';
    track.append(handle);
    bind(target, handle, bar);
  }
}
