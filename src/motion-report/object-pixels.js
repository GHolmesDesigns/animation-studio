// @ts-check
// Owned measured pixels for each object layer: visible ink in the reference
// still that belongs to one layer only, away from every other layer's edge.

import { dilateChebyshev } from './skin.js';
import {
  OBJECT_COLOR_MATCH_MAX,
  OBJECT_EDGE_BAND_PX,
  OBJECT_MIN_DARKNESS,
  OBJECT_PAPER_LUMA_MIN,
} from './targets.js';

/**
 * @typedef {{
 *   layerId: string,
 *   name: string,
 *   rgba: Uint8Array,
 *   width: number,
 *   height: number,
 *   bounds: { x: number, y: number, width: number, height: number },
 * }} LayerBitmap
 *
 * @typedef {{
 *   layerId: string,
 *   name: string,
 *   pixels: number[],
 *   measuredPixelCount: number,
 * }} ObjectPixelSet
 */

/**
 * Luma 0–255 from sRGB.
 * @param {number} r
 * @param {number} g
 * @param {number} b
 */
export function lumaRgb(r, g, b) {
  return (77 * r + 150 * g + 29 * b) >> 8;
}

/**
 * Manhattan colour distance between two RGB triples.
 * @param {Uint8Array | Buffer} a
 * @param {number} ai
 * @param {Uint8Array | Buffer} b
 * @param {number} bi
 */
export function colorDist(a, ai, b, bi) {
  return Math.abs(a[ai] - b[bi])
    + Math.abs(a[ai + 1] - b[bi + 1])
    + Math.abs(a[ai + 2] - b[bi + 2]);
}

/**
 * Build uniquely owned measured-pixel sets at analysis resolution.
 * Shared ink and a Chebyshev band around every other layer's candidates are
 * excluded so a neighbour's antialiased edge cannot fire an early start.
 *
 * @param {ReadonlyArray<LayerBitmap>} layers
 * @param {{ width: number, height: number, rgb: Uint8Array | Buffer }} reference
 *   Reference still already scaled to analysis size (RGB24).
 * @param {{
 *   canvasWidth: number,
 *   canvasHeight: number,
 *   edgeBandPx?: number,
 * }} opts
 * @returns {ObjectPixelSet[]}
 */
export function buildObjectPixelSets(layers, reference, opts) {
  const { width: W, height: H, rgb: ref } = reference;
  const edgeBand = opts.edgeBandPx ?? OBJECT_EDGE_BAND_PX;
  const sx = W / opts.canvasWidth;
  const sy = H / opts.canvasHeight;

  /** @type {Int16Array} owners: -1 empty, -2 shared, else layer index */
  const owners = new Int16Array(W * H).fill(-1);
  /** @type {Uint8Array[]} candidate masks per layer */
  const candidates = layers.map(() => new Uint8Array(W * H));

  for (let li = 0; li < layers.length; li += 1) {
    const layer = layers[li];
    const ox = Math.round(layer.bounds.x * sx);
    const oy = Math.round(layer.bounds.y * sy);
    const lw = Math.max(1, Math.round(layer.bounds.width * sx));
    const lh = Math.max(1, Math.round(layer.bounds.height * sy));
    for (let y = 0; y < lh; y += 1) {
      for (let x = 0; x < lw; x += 1) {
        const gx = ox + x;
        const gy = oy + y;
        if (gx < 0 || gy < 0 || gx >= W || gy >= H) continue;
        // Sample the layer PNG with nearest-neighbour into analysis space.
        const lx = Math.min(
          layer.width - 1,
          Math.floor((x * layer.width) / lw),
        );
        const ly = Math.min(
          layer.height - 1,
          Math.floor((y * layer.height) / lh),
        );
        const li4 = (ly * layer.width + lx) * 4;
        if (layer.rgba[li4 + 3] < 200) continue;
        const gi = gy * W + gx;
        const r4 = gi * 3;
        const r = ref[r4];
        const g = ref[r4 + 1];
        const b = ref[r4 + 2];
        if (lumaRgb(r, g, b) >= OBJECT_PAPER_LUMA_MIN) continue;
        if (colorDist(layer.rgba, li4, ref, r4) > OBJECT_COLOR_MATCH_MAX) continue;
        if ((765 - r - g - b) < OBJECT_MIN_DARKNESS) continue;
        candidates[li][gi] = 1;
        if (owners[gi] === -1) owners[gi] = li;
        else if (owners[gi] !== li) owners[gi] = -2;
      }
    }
  }

  /** @type {ObjectPixelSet[]} */
  const sets = [];
  for (let li = 0; li < layers.length; li += 1) {
    const other = new Uint8Array(W * H);
    for (let oj = 0; oj < layers.length; oj += 1) {
      if (oj === li) continue;
      const src = candidates[oj];
      for (let i = 0; i < src.length; i += 1) {
        if (src[i]) other[i] = 1;
      }
    }
    const banned = edgeBand > 0
      ? dilateChebyshev(other, W, H, edgeBand)
      : other;
    /** @type {number[]} */
    const pixels = [];
    for (let gi = 0; gi < W * H; gi += 1) {
      if (owners[gi] !== li) continue;
      if (banned[gi]) continue;
      pixels.push(gi);
    }
    sets.push({
      layerId: layers[li].layerId,
      name: layers[li].name,
      pixels,
      measuredPixelCount: pixels.length,
    });
  }
  return sets;
}

/**
 * True when a frame pixel is closer to the still colour than to paper.
 * @param {Uint8Array | Buffer} frameRgb
 * @param {number} fi RGB index
 * @param {Uint8Array | Buffer} refRgb
 * @param {number} ri RGB index
 * @param {number} [maxDist]
 */
export function pixelRevealed(frameRgb, fi, refRgb, ri, maxDist = 75) {
  const d = colorDist(frameRgb, fi, refRgb, ri);
  const dp = (255 - frameRgb[fi]) + (255 - frameRgb[fi + 1]) + (255 - frameRgb[fi + 2]);
  return d <= maxDist && d < dp;
}
