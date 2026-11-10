// @ts-check
// Recovers where a trimmed layer export sits on the canvas by matching its
// opaque pixels against the approved still. The result is only returned when
// the match is near-exact and unique; otherwise the caller must refuse rather
// than guess a position.

/** @typedef {import('./png-decode.js').Bitmap} Bitmap */

const TOLERANCE = 2;
const SAMPLE_TARGET = 600;
export const MIN_MATCH = 0.97;

/**
 * Fraction of the layer's opaque pixels (stepping every `step`th) whose color equals the still at (x, y).
 * @param {Bitmap} layer @param {Bitmap} still @param {number} x @param {number} y @param {number} step
 */
function score(layer, still, x, y, step) {
  let seen = 0;
  let hit = 0;
  const total = layer.width * layer.height;
  for (let i = 0; i < total; i += step) {
    const a = layer.data[i * 4 + 3];
    if (a !== 255) continue;
    const lx = i % layer.width;
    const ly = (i - lx) / layer.width;
    const s = ((y + ly) * still.width + (x + lx)) * still.channels;
    const l = i * 4;
    seen += 1;
    if (
      Math.abs(layer.data[l] - still.data[s]) <= TOLERANCE &&
      Math.abs(layer.data[l + 1] - still.data[s + 1]) <= TOLERANCE &&
      Math.abs(layer.data[l + 2] - still.data[s + 2]) <= TOLERANCE
    ) hit += 1;
  }
  return seen === 0 ? 0 : hit / seen;
}

/**
 * @param {Bitmap} layer RGBA export of one layer, trimmed to its content
 * @param {Bitmap} still approved composite of the scene
 * @returns {{ ok: true, x: number, y: number, match: number } | { ok: false, reason: string }}
 */
export function locateLayer(layer, still) {
  if (layer.channels !== 4) return { ok: false, reason: 'the layer export has no alpha channel' };
  if (layer.width > still.width || layer.height > still.height) return { ok: false, reason: 'the layer is larger than the approved still' };

  let opaque = 0;
  for (let i = 3; i < layer.data.length; i += 4) if (layer.data[i] === 255) opaque += 1;
  if (opaque < 50) return { ok: false, reason: 'the layer has too few opaque pixels to locate' };

  // Phase 1: coarse search over every placement using a sparse sample.
  const step = Math.max(1, Math.floor((layer.width * layer.height) / SAMPLE_TARGET));
  let best = { x: 0, y: 0, s: -1 };
  for (let y = 0; y <= still.height - layer.height; y += 1) {
    for (let x = 0; x <= still.width - layer.width; x += 1) {
      const s = score(layer, still, x, y, step);
      if (s > best.s) best = { x, y, s };
    }
  }
  if (best.s < 0.5) return { ok: false, reason: 'no placement on the approved still matches this layer' };

  // Phase 2: exhaustive check of every opaque pixel around the best candidate.
  /** @type {{ x: number, y: number, s: number }[]} */
  const near = [];
  for (let y = Math.max(0, best.y - 3); y <= Math.min(still.height - layer.height, best.y + 3); y += 1) {
    for (let x = Math.max(0, best.x - 3); x <= Math.min(still.width - layer.width, best.x + 3); x += 1) {
      near.push({ x, y, s: score(layer, still, x, y, 1) });
    }
  }
  near.sort((a, b) => b.s - a.s);
  const [first, second] = near;
  if (first.s < MIN_MATCH) {
    return { ok: false, reason: `the best placement only matches ${(first.s * 100).toFixed(1)}% of the layer's opaque pixels (need ${MIN_MATCH * 100}%)` };
  }
  if (second && second.s >= first.s) {
    return { ok: false, reason: 'the layer matches more than one nearby placement equally well' };
  }
  return { ok: true, x: first.x, y: first.y, match: first.s };
}
