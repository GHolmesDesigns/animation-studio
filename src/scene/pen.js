// @ts-check
// Drawing pen sprite: tip placement, lift travel, and asset load (decisions 0021, 0034).
//
// One pen per render. When omitted from renderFrame, pixels match the pre-pen
// engine. Tip, lift, and rest motion use only +, -, *, / so frames stay
// deterministic. The angle stays fixed: no rotation, damping, or trigonometry.
// A project may select a hand asset by path; the repository default stays the
// placeholder marker. The AN-03 hand set, per-object overrides, and uploads
// stay deferred.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHandAsset } from './hand-asset.js';
import { decodePng } from './png-decode.js';
import {
  PEN_LIFT_TICKS, assertFrame, drawnLength, frameToTicks, strokePortion,
} from './timeline.js';

/** Fixed canvas-pixel lift above the paper while the pen travels between strokes. */
export const PEN_LIFT_OFFSET_Y = -12;

/** Default repository pen (placeholder marker). Production asset is separate. */
export const DEFAULT_PEN_ID = 'placeholder-marker';
export const DEFAULT_PEN_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'assets',
  'pen',
);
export const DEFAULT_PEN_MANIFEST = join(DEFAULT_PEN_DIR, `${DEFAULT_PEN_ID}.json`);

/**
 * @typedef {{ code: string, path: string, message: string }} PenError
 * @typedef {{
 *   id: string,
 *   file: string,
 *   sha256: string,
 *   width: number,
 *   height: number,
 *   data: Uint8Array,
 *   pngBytes: Buffer,
 *   tipAnchor: { x: number, y: number },
 *   rest: { x: number, y: number },
 *   liftOffset: { x: number, y: number },
 *   scale: number,
 *   shadow: {
 *     file: string,
 *     sha256: string,
 *     width: number,
 *     height: number,
 *     data: Uint8Array,
 *     pngBytes: Buffer,
 *   } | null,
 * }} PenSprite
 * @typedef {{
 *   visible: false,
 * } | {
 *   visible: true,
 *   x: number,
 *   y: number,
 *   lifted: boolean,
 *   pathId?: string,
 * }} PenPlacement
 */

/**
 * Strokes the pen actually draws, in timeline order: contour strokes (ink and
 * shading) with a positive duration on an object that is not revealed by a
 * wipe, fade or pop. Fill-pass polylines stay in the timeline for timing, but
 * they are not a pen route (decision 0063). Zero-time strokes (a wiped layer's
 * strokes, stamped at the wipe's end; redundant paths) are never visited, so
 * they never set the pen's position (C046, decision 0021 addendum). The motion
 * report scores jumps on this same list, so the scored path is the rendered path.
 * @param {import('./timeline.js').Timeline} timeline
 * @returns {ReadonlyArray<import('./timeline.js').Stroke>}
 */
export function penStrokes(timeline) {
  const reveals = timeline.reveals ?? [];
  const nonPen = new Set(reveals.map((r) => r.layerId));
  const hidden = new Set(timeline.composeHidden ?? []);
  return timeline.strokes.filter((s) => (
    s.pass !== 'fill' && s.endTicks > s.startTicks && !nonPen.has(s.layerId) && !hidden.has(s.layerId)
  ));
}

/**
 * Tip position for compositing at `frame`, or hidden.
 * @param {import('./timeline.js').Timeline} timeline
 * @param {number} frame
 * @param {Pick<PenSprite, 'rest' | 'liftOffset'>} pen
 * @returns {PenPlacement}
 */
export function penPlacement(timeline, frame, pen) {
  assertFrame(timeline, frame);
  const strokes = penStrokes(timeline);
  if (strokes.length === 0) return { visible: false };
  // Final frame always matches the approved still with no pen.
  if (frame >= timeline.durationFrames) return { visible: false };

  const ticks = frameToTicks(frame);
  const first = strokes[0];
  const last = strokes[strokes.length - 1];
  const lift = pen.liftOffset;

  const active = strokes.findIndex((s) => ticks >= s.startTicks && ticks < s.endTicks);
  if (active >= 0) {
    const s = strokes[active];
    const portion = strokePortion(s, drawnLength(s, ticks));
    const tip = portion[portion.length - 1];
    return { visible: true, x: tip[0], y: tip[1], lifted: false, pathId: s.pathId };
  }

  if (ticks < first.startTicks) {
    const gap = first.startTicks;
    if (speechWaitAt(timeline, ticks)) return { visible: false };
    const windowStart = Math.max(0, first.startTicks - PEN_LIFT_TICKS);
    if (ticks < windowStart || gap === 0) return { visible: false };
    const start = strokePoint(first, 0);
    const t = (ticks - windowStart) / (first.startTicks - windowStart);
    return {
      visible: true,
      x: pen.rest.x + (start[0] - pen.rest.x) * t + lift.x,
      y: pen.rest.y + (start[1] - pen.rest.y) * t + lift.y,
      lifted: true,
    };
  }

  for (let i = 0; i < strokes.length - 1; i += 1) {
    const a = strokes[i];
    const b = strokes[i + 1];
    if (ticks < a.endTicks || ticks >= b.startTicks) continue;
    const from = strokePoint(a, a.lengthPx);
    const to = strokePoint(b, 0);
    const span = b.startTicks - a.endTicks;
    if (speechWaitAt(timeline, ticks)) return { visible: false };
    const t = span === 0 ? 1 : (ticks - a.endTicks) / span;
    return {
      visible: true,
      x: from[0] + (to[0] - from[0]) * t + lift.x,
      y: from[1] + (to[1] - from[1]) * t + lift.y,
      lifted: true,
    };
  }

  // After the last stroke (final frame and any end hold) the pen is off-screen
  // so the still matches the approved art. Exit travel to rest is instantaneous
  // here; C025 owns timing windows if a visible exit path is added later.
  if (ticks >= last.endTicks) return { visible: false };

  return { visible: false };
}

/**
 * Whether this frame falls in a long wait for a word-anchored drawing.
 * @param {import('./timeline.js').Timeline} timeline
 * @param {number} ticks
 */
function speechWaitAt(timeline, ticks) {
  return (timeline.speechWaits ?? []).some((wait) => (
    ticks >= wait.startTicks && ticks < wait.endTicks
  ));
}

/**
 * Load and validate a pen sprite from a manifest beside its PNG.
 * Refuses missing files, unsupported PNGs, and tip anchors outside the sprite.
 * @param {string} manifestPath
 * @param {import('./hand-asset.js').HandFrameOptions} [options] the frame a hand
 *   asset is drawn in; a manifest pen such as the placeholder keeps its own rest
 *   point, which is outside every frame
 * @returns {{ ok: true, pen: PenSprite, report?: import('./hand-asset.js').HandReport } | { ok: false, errors: PenError[] }}
 */
export function loadPenAsset(manifestPath, options = {}) {
  const lower = manifestPath.toLowerCase();
  if (lower.endsWith('.psd') || lower.endsWith('.png')) return loadHandAsset(manifestPath, options);
  if (!existsSync(manifestPath)) {
    return failed([{
      code: 'pen.missing',
      path: '/pen',
      message: `Pen manifest "${manifestPath}" is missing.`,
    }]);
  }

  let raw;
  try {
    raw = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch {
    return failed([{
      code: 'pen.unsupported',
      path: '/pen',
      message: 'Pen manifest is not valid JSON.',
    }]);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return failed([{
      code: 'pen.unsupported',
      path: '/pen',
      message: 'Pen manifest must be a JSON object.',
    }]);
  }

  const id = typeof raw.id === 'string' ? raw.id : '';
  const file = typeof raw.file === 'string' ? raw.file : '';
  if (!id || !file) {
    return failed([{
      code: 'pen.unsupported',
      path: '/pen',
      message: 'Pen manifest needs id and file.',
    }]);
  }

  const tip = readPoint(raw.tipAnchor);
  const rest = readPoint(raw.rest);
  if (!tip || !rest) {
    return failed([{
      code: 'pen.unsupported',
      path: '/pen',
      message: 'Pen manifest needs tipAnchor and rest as {x, y} numbers.',
    }]);
  }

  const liftOffset = readPoint(raw.liftOffset) ?? { x: 0, y: PEN_LIFT_OFFSET_Y };
  const pngPath = join(dirname(manifestPath), ...file.split('/'));
  if (!existsSync(pngPath)) {
    return failed([{
      code: 'pen.missing',
      path: '/pen/file',
      message: `Pen image "${file}" is missing.`,
    }]);
  }

  const bytes = readFileSync(pngPath);
  /** @type {import('./png-decode.js').Bitmap} */
  let bitmap;
  try {
    bitmap = decodePng(bytes);
  } catch (e) {
    return failed([{
      code: 'pen.unsupported',
      path: '/pen/file',
      message: `Pen image is not a supported PNG (${/** @type {Error} */ (e).message}).`,
    }]);
  }

  if (tip.x < 0 || tip.y < 0 || tip.x >= bitmap.width || tip.y >= bitmap.height) {
    return failed([{
      code: 'pen.anchor-outside',
      path: '/pen/tipAnchor',
      message: `Pen tip anchor (${tip.x}, ${tip.y}) lies outside the ${bitmap.width}×${bitmap.height} sprite.`,
    }]);
  }

  const scale = readScale(raw.scale);
  if (scale === null) {
    return failed([{
      code: 'pen.unsupported',
      path: '/pen/scale',
      message: 'Pen scale must be a finite number greater than 0 and at most 4.',
    }]);
  }

  return {
    ok: true,
    pen: Object.freeze({
      id,
      file,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      width: bitmap.width,
      height: bitmap.height,
      data: toRgba(bitmap),
      pngBytes: bytes,
      tipAnchor: Object.freeze({ ...tip }),
      rest: Object.freeze({ ...rest }),
      liftOffset: Object.freeze({ ...liftOffset }),
      scale,
      shadow: null,
    }),
  };
}

/**
 * Load the repository default pen. Throws only on programmer error; callers that
 * must leave an open project unchanged should use loadPenAsset and check `ok`.
 * @returns {PenSprite}
 */
export function loadDefaultPen() {
  const loaded = loadPenAsset(DEFAULT_PEN_MANIFEST);
  if (!loaded.ok) {
    throw new Error(loaded.errors.map((e) => e.message).join('; '));
  }
  return loaded.pen;
}

/**
 * Alpha-composite the pen sprite onto `target` so the tip anchor sits on the tip.
 * @param {{ width: number, height: number, data: Uint8Array }} target
 * @param {PenSprite} pen
 * @param {PenPlacement} placement
 */
export function compositePen(target, pen, placement) {
  if (!placement.visible) return;
  const scale = pen.scale ?? 1;
  if (pen.shadow) {
    blitSprite(target, pen.shadow, placement, pen.tipAnchor, scale);
  }
  blitSprite(target, pen, placement, pen.tipAnchor, scale);
}

/**
 * @param {{ width: number, height: number, data: Uint8Array }} target
 * @param {{ width: number, height: number, data: Uint8Array }} sprite
 * @param {{ x: number, y: number }} placement
 * @param {{ x: number, y: number }} tip
 * @param {number} scale
 */
function blitSprite(target, sprite, placement, tip, scale) {
  const { data: src, width: bw, height: bh } = sprite;
  const { data: dst, width: tw, height: th } = target;
  // Scale 1 keeps the original rounding, so placeholder frames stay byte-identical.
  if (scale === 1) {
    const ox = Math.round(placement.x - tip.x);
    const oy = Math.round(placement.y - tip.y);
    for (let y = 0; y < bh; y += 1) {
      const ty = oy + y;
      if (ty < 0 || ty >= th) continue;
      for (let x = 0; x < bw; x += 1) {
        const tx = ox + x;
        if (tx < 0 || tx >= tw) continue;
        blendPixel(dst, src, (y * bw + x) * 4, (ty * tw + tx) * 4);
      }
    }
    return;
  }
  for (let y = 0; y < bh; y += 1) {
    const ty = Math.round(placement.y + (y - tip.y) * scale);
    if (ty < 0 || ty >= th) continue;
    for (let x = 0; x < bw; x += 1) {
      const tx = Math.round(placement.x + (x - tip.x) * scale);
      if (tx < 0 || tx >= tw) continue;
      blendPixel(dst, src, (y * bw + x) * 4, (ty * tw + tx) * 4);
    }
  }
}

/**
 * @param {Uint8Array} dst
 * @param {Uint8Array} src
 * @param {number} si
 * @param {number} di
 */
function blendPixel(dst, src, si, di) {
  const a = src[si + 3];
  if (a === 0) return;
  if (a === 255) {
    dst[di] = src[si];
    dst[di + 1] = src[si + 1];
    dst[di + 2] = src[si + 2];
    dst[di + 3] = 255;
    return;
  }
  const alpha = a / 255;
  const inv = 1 - alpha;
  dst[di] = Math.round(src[si] * alpha + dst[di] * inv);
  dst[di + 1] = Math.round(src[si + 1] * alpha + dst[di + 1] * inv);
  dst[di + 2] = Math.round(src[si + 2] * alpha + dst[di + 2] * inv);
  dst[di + 3] = 255;
}

/**
 * @param {import('./timeline.js').Stroke} stroke
 * @param {number} length
 * @returns {[number, number]}
 */
function strokePoint(stroke, length) {
  const portion = strokePortion(stroke, length);
  const tip = portion[portion.length - 1];
  return [tip[0], tip[1]];
}

/** Missing scale is 1, which is the placeholder pen. @param {unknown} value */
function readScale(value) {
  if (value === undefined) return 1;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 4) return null;
  return value;
}

/** @param {unknown} value @returns {{ x: number, y: number } | null} */
function readPoint(value) {
  if (typeof value !== 'object' || value === null) return null;
  const x = /** @type {{ x?: unknown }} */ (value).x;
  const y = /** @type {{ y?: unknown }} */ (value).y;
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return { x, y };
}

/** @param {import('./png-decode.js').Bitmap} bitmap */
function toRgba(bitmap) {
  if (bitmap.channels === 4) return bitmap.data;
  const out = new Uint8Array(bitmap.width * bitmap.height * 4);
  for (let i = 0, p = 0; i < bitmap.data.length; i += 3, p += 4) {
    out[p] = bitmap.data[i];
    out[p + 1] = bitmap.data[i + 1];
    out[p + 2] = bitmap.data[i + 2];
    out[p + 3] = 255;
  }
  return out;
}

/** @param {PenError[]} errors */
function failed(errors) {
  return /** @type {{ ok: false, errors: PenError[] }} */ ({ ok: false, errors });
}
