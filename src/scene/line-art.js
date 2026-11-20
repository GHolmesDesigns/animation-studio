// @ts-check
// Centerline proposal for flattened ink line art (decision record 0006).
//
// Input class: an 8-bit RGB or RGBA bitmap of dark ink strokes on a transparent
// or light background. A sheet that is mostly solid black still counts when thin
// strokes sit apart from that solid (decision 0033). A sheet with no dark ink
// at all is read again with its strongly coloured strokes as the ink, so a
// layer drawn only in coloured lines is traced too (decision 0050). A sheet
// with dark ink is never read by colour. The analysis cleans
// anti-aliased fringe on large sheets,
// thins the ink to one-pixel centerlines, prunes spurs, heals short
// junction–junction bridges, follows strokes into polylines, and marks places
// where three or more strokes meet as "review required", merging junctions that
// sit within a few stroke widths so skeleton noise is one region rather than
// dozens. In flat art a remaining region is where one outline passes behind
// another or two shapes share a contour; the pixels alone do not say which
// strokes continue. It never guesses and never auto-resolves a region.
//
// Draw order is a separate pass (decision 0006, C026). Path ids and review
// regions stay in the order the strokes were found. The pass then groups paths
// that touch, orders those groups in horizontal bands, and aims each stroke at
// the end nearer the pen. Closed contours run clockwise. Only order and
// direction change.
//
// Pure and deterministic: no I/O, no clock, no randomness. The bitmap is
// untrusted, so the caller bounds its size before it gets here and this module
// bounds the work it does on it.

import { LIMITS } from './handoff-schema.js';

export const LINE_ART = Object.freeze({
  /** Pixels with alpha below this are background. */
  alphaMin: 128,
  /** Luminance (0-255) at or below which an opaque pixel is ink. */
  inkLuminanceMax: 128,
  /** Luminance at or above which an opaque pixel is paper. Between the two is "tone". */
  paperLuminanceMin: 200,
  /**
   * Chroma (largest minus smallest of R, G and B) at or above which an opaque
   * pixel is ink when a sheet has no dark ink and is read by colour (decision 0050).
   */
  colourInkChromaMin: 64,
  /** Ink above this share is not thin line art. Solid areas can still pass (decision 0033). */
  maxInkFraction: 0.35,
  /** Ink above this share is a filled sheet even when thin strokes are present. */
  maxSolidInkFraction: 0.75,
  /** Square opening radius. Ink that does not contain this square is not a solid. */
  solidOpenRadius: 3,
  /** Thin-stroke pixels that must sit apart from a solid before a heavy sheet is line art. */
  minSeparateStrokePixels: 64,
  /** More mid-tone than this is shaded or photographic. */
  maxToneFraction: 0.1,
  minInkPixels: 12,
  maxPixels: 16_000_000,
  simplifyTolerancePx: 0.5,
  minSpurPx: 4,
  /** Spur length ceiling is at least this many stroke widths (anti-aliased nubs). */
  spurWidthMult: 3,
  spurRounds: 6,
  /** Morphological open/close radius (px) on the binary ink mask before thinning. */
  inkOpenRadius: 1,
  inkCloseRadius: 1,
  /** Apply ink morph only on sheets at least this many pixels (keeps small fixtures sharp). */
  inkMorphMinPixels: 500_000,
  /** Junction–junction bridges shorter than this many stroke widths are healed. */
  bridgeHealWidthMult: 4.5,
  bridgeHealRounds: 12,
  /** Review regions whose centres lie within this many stroke widths are one region. */
  regionMergeWidthMult: 4,
  /** Polylines at most this far apart, in pixels, touch and share a draw group. */
  pathTouchPx: 1,
});

/**
 * @typedef {import('./png-decode.js').Bitmap} Bitmap
 * @typedef {{ id: string, points: Array<[number, number]>, closed: boolean, regionIds: string[] }} ProposedPath
 * @typedef {{ id: string, kind: 'junction', reason: 't-junction' | 'crossing', point: [number, number], radius: number, branches: number, pathIds: string[], message: string }} ReviewRegion
 * @typedef {{
 *   ok: true, width: number, height: number, ink: string,
 *   inkReading?: 'colour',
 *   paths: ProposedPath[], regions: ReviewRegion[],
 *   stats: { inkPixels: number, skeletonPixels: number, strokeWidthPx: number, spursPruned: number, bridgesHealed: number, specksDropped: number, penTravel: number },
 *   tracePenTravel: number,
 * }} LineArtAnalysis
 * @typedef {{ ok: false, code: string, message: string }} LineArtRefusal
 */

/** @param {string} code @param {string} message @returns {LineArtRefusal} */
const refuse = (code, message) => ({ ok: false, code, message });

/** @param {number} W @returns {number[]} offsets of the 8 neighbours, clockwise from north */
const offsets = (W) => [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];

/**
 * Number of set neighbours (B) and of 0→1 transitions around the ring (A).
 * @param {Uint8Array} g @param {number} i @param {number[]} off
 * @returns {{ A: number, B: number }}
 */
function ringInfo(g, i, off) {
  let B = 0;
  let A = 0;
  let prev = g[i + off[7]];
  for (let k = 0; k < 8; k += 1) {
    const v = g[i + off[k]];
    B += v;
    if (prev === 0 && v === 1) A += 1;
    prev = v;
  }
  return { A, B };
}

/**
 * Zhang-Suen thinning, in place. The grid has a one-pixel empty border.
 * @param {Uint8Array} g @param {number} W @param {number} H
 */
function thin(g, W, H) {
  /** @type {number[]} */
  const clear = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (let step = 0; step < 2; step += 1) {
      clear.length = 0;
      for (let y = 1; y < H - 1; y += 1) {
        for (let x = 1; x < W - 1; x += 1) {
          const i = y * W + x;
          if (g[i] === 0) continue;
          const p2 = g[i - W]; const p3 = g[i - W + 1]; const p4 = g[i + 1]; const p5 = g[i + W + 1];
          const p6 = g[i + W]; const p7 = g[i + W - 1]; const p8 = g[i - 1]; const p9 = g[i - W - 1];
          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (B < 2 || B > 6) continue;
          const A = (p2 === 0 && p3 === 1 ? 1 : 0) + (p3 === 0 && p4 === 1 ? 1 : 0) + (p4 === 0 && p5 === 1 ? 1 : 0) +
            (p5 === 0 && p6 === 1 ? 1 : 0) + (p6 === 0 && p7 === 1 ? 1 : 0) + (p7 === 0 && p8 === 1 ? 1 : 0) +
            (p8 === 0 && p9 === 1 ? 1 : 0) + (p9 === 0 && p2 === 1 ? 1 : 0);
          if (A !== 1) continue;
          if (step === 0) {
            if (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) continue;
          } else if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
          clear.push(i);
        }
      }
      if (clear.length > 0) {
        changed = true;
        for (const i of clear) g[i] = 0;
      }
    }
  }
}

/**
 * Remove pixels whose neighbours already form one connected run (staircase
 * corners). Afterwards a pixel with one neighbour is an end, one with two
 * separate runs is a plain stretch of stroke, and one with three or more is a
 * junction, so the graph below can be read straight off the pixels.
 * @param {Uint8Array} g @param {number[]} pixels @param {number[]} off
 */
function removeRedundant(g, pixels, off) {
  let changed = true;
  while (changed) {
    changed = false;
    for (const i of pixels) {
      if (g[i] === 0) continue;
      const { A, B } = ringInfo(g, i, off);
      if (A === 1 && B >= 2) {
        g[i] = 0;
        changed = true;
      }
    }
  }
}

/**
 * Binary open then close on the ink mask (interior of the padded grid). Softens
 * anti-aliased fringe nubs that would otherwise become skeleton spurs and false
 * junctions, without changing the supported input class.
 * @param {Uint8Array} g @param {number} W @param {number} H
 * @param {number} openR @param {number} closeR
 */
function morphOpenClose(g, W, H, openR, closeR) {
  if (openR <= 0 && closeR <= 0) return;
  const ink = new Uint8Array((W - 2) * (H - 2));
  const w = W - 2;
  const h = H - 2;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) ink[y * w + x] = g[(y + 1) * W + x + 1];
  }
  /**
   * @param {Uint8Array} src @param {number} r @param {'dilate' | 'erode'} mode
   * @returns {Uint8Array}
   */
  const morph = (src, r, mode) => {
    if (r <= 0) return src;
    const dst = new Uint8Array(src.length);
    const r2 = r * r;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let hit = mode === 'erode' ? 1 : 0;
        for (let dy = -r; dy <= r; dy += 1) {
          for (let dx = -r; dx <= r; dx += 1) {
            if (dx * dx + dy * dy > r2) continue;
            const xx = x + dx;
            const yy = y + dy;
            const outside = xx < 0 || yy < 0 || xx >= w || yy >= h;
            const on = outside ? 0 : src[yy * w + xx];
            if (mode === 'dilate') {
              if (on) {
                hit = 1;
                dy = r + 1;
                break;
              }
            } else if (!on) {
              hit = 0;
              dy = r + 1;
              break;
            }
          }
        }
        dst[y * w + x] = hit;
      }
    }
    return dst;
  };
  let cur = ink;
  if (openR > 0) cur = morph(morph(cur, openR, 'erode'), openR, 'dilate');
  if (closeR > 0) cur = morph(morph(cur, closeR, 'dilate'), closeR, 'erode');
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) g[(y + 1) * W + x + 1] = cur[y * w + x];
  }
}

const CHAIN = 1;
const END = 2;
const JUNCTION = 3;

/**
 * @typedef {{ type: 'junction', id: number } | { type: 'end' }} EdgeEnd
 * @typedef {{ a: EdgeEnd | null, b: EdgeEnd | null, chain: number[], closed: boolean }} Edge
 * @typedef {{ x: number, y: number, members: number[] }} Centroid
 */

/**
 * Turn the skeleton into strokes between junctions and free ends.
 * @param {Uint8Array} g @param {number} W @param {number[]} off @param {number[]} pixels
 */
function buildGraph(g, W, off, pixels) {
  const kind = new Uint8Array(g.length);
  /** @type {number[]} */
  const junctionPixels = [];
  let isolated = 0;
  for (const i of pixels) {
    if (g[i] === 0) continue;
    const { A, B } = ringInfo(g, i, off);
    if (B === 0) { isolated += 1; continue; }
    if (B === 1) kind[i] = END;
    else if (A >= 3) { kind[i] = JUNCTION; junctionPixels.push(i); } else kind[i] = CHAIN;
  }

  const cluster = new Int32Array(g.length).fill(-1);
  /** @type {Centroid[]} */
  const clusters = [];
  for (const s of junctionPixels) {
    if (cluster[s] !== -1) continue;
    const id = clusters.length;
    cluster[s] = id;
    const stack = [s];
    /** @type {number[]} */
    const members = [];
    let sx = 0; let sy = 0; let n = 0;
    while (stack.length > 0) {
      const p = /** @type {number} */ (stack.pop());
      members.push(p);
      sx += (p % W) - 1 + 0.5; sy += Math.floor(p / W) - 1 + 0.5; n += 1;
      for (const o of off) {
        const q = p + o;
        if (kind[q] === JUNCTION && cluster[q] === -1) { cluster[q] = id; stack.push(q); }
      }
    }
    clusters.push({ x: sx / n, y: sy / n, members });
  }

  const visited = new Uint8Array(g.length);
  /** @type {Edge[]} */
  const edges = [];

  /**
   * Follow a stroke from `first` until it reaches a junction or a free end.
   * @param {number} first @param {number} fromCluster
   * @param {boolean} startsAtEnd `first` is itself the free end the stroke starts from
   * @returns {{ chain: number[], end: EdgeEnd | null }}
   */
  const walk = (first, fromCluster, startsAtEnd) => {
    /** @type {number[]} */
    const chain = [];
    let cur = first;
    for (;;) {
      if (kind[cur] === JUNCTION) {
        // A stroke may only return to the junction it left after a real run of pixels.
        if (cluster[cur] !== fromCluster || chain.length >= 3) return { chain, end: { type: 'junction', id: cluster[cur] } };
      } else {
        visited[cur] = 1;
        chain.push(cur);
        if (kind[cur] === END && !(startsAtEnd && chain.length === 1)) return { chain, end: { type: 'end' } };
      }
      /** @type {number} */
      let next = -1;
      let rank = 9;
      for (let k = 0; k < 8; k += 1) {
        const q = cur + off[k];
        if (g[q] === 0 || visited[q] === 1) continue;
        if (kind[q] === JUNCTION && cluster[q] === fromCluster && chain.length < 3) continue;
        // Prefer reaching a node, then straight (4-connected) steps, then diagonal ones.
        const r = kind[q] === JUNCTION || kind[q] === END ? 0 : k % 2 === 0 ? 1 : 2;
        if (r < rank) { rank = r; next = q; }
      }
      if (next === -1) return { chain, end: null };
      cur = next;
    }
  };

  // Strokes that leave a junction.
  clusters.forEach((info, id) => {
    for (const c of info.members) {
      for (const o of off) {
        const n = c + o;
        if (g[n] === 0 || kind[n] === JUNCTION || visited[n] === 1) continue;
        const { chain, end } = walk(n, id, false);
        if (end !== null) edges.push({ a: { type: 'junction', id }, b: end, chain, closed: false });
      }
    }
  });

  // Strokes between two free ends.
  for (const i of pixels) {
    if (g[i] === 0 || kind[i] !== END || visited[i] === 1) continue;
    visited[i] = 1;
    const { chain, end } = walk(i, -1, true);
    if (end !== null) edges.push({ a: { type: 'end' }, b: end, chain, closed: false });
  }

  // What is left is either redundant pixels beside a stroke already followed or a closed loop.
  for (const i of pixels) {
    if (g[i] === 0 || visited[i] === 1 || kind[i] !== CHAIN) continue;
    const component = [i];
    const seen = new Set([i]);
    let beside = false;
    for (let k = 0; k < component.length; k += 1) {
      for (const o of off) {
        const q = component[k] + o;
        if (g[q] === 0) continue;
        if (visited[q] === 1 || kind[q] !== CHAIN) beside = true;
        else if (!seen.has(q)) { seen.add(q); component.push(q); }
      }
    }
    if (beside) { for (const p of component) visited[p] = 1; continue; }
    const { chain } = walk(i, -1, false);
    for (const p of component) visited[p] = 1;
    edges.push({ a: null, b: null, chain, closed: true });
  }

  return { edges, clusters, isolated };
}

/**
 * @param {Edge} edge @param {Centroid[]} clusters @param {number} W
 * @returns {Array<[number, number]>}
 */
function edgePoints(edge, clusters, W) {
  /** @type {Array<[number, number]>} */
  const pts = [];
  if (edge.a?.type === 'junction') pts.push([clusters[edge.a.id].x, clusters[edge.a.id].y]);
  for (const p of edge.chain) pts.push([(p % W) - 1 + 0.5, Math.floor(p / W) - 1 + 0.5]);
  if (edge.b?.type === 'junction') pts.push([clusters[edge.b.id].x, clusters[edge.b.id].y]);
  if (edge.closed && pts.length > 0) pts.push([pts[0][0], pts[0][1]]);
  return pts;
}

/**
 * Douglas-Peucker on an open polyline.
 * @param {Array<[number, number]>} pts @param {number} tol
 * @returns {Array<[number, number]>}
 */
function simplifyOpen(pts, tol) {
  if (pts.length <= 2) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = 1; keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [lo, hi] = /** @type {number[]} */ (stack.pop());
    const [ax, ay] = pts[lo]; const [bx, by] = pts[hi];
    const dx = bx - ax; const dy = by - ay;
    const len = Math.sqrt(dx * dx + dy * dy);
    let far = -1; let farDist = tol;
    for (let k = lo + 1; k < hi; k += 1) {
      const [px, py] = pts[k];
      const d = len === 0 ? Math.sqrt((px - ax) ** 2 + (py - ay) ** 2) : Math.abs(dy * (px - ax) - dx * (py - ay)) / len;
      if (d > farDist) { farDist = d; far = k; }
    }
    if (far !== -1) { keep[far] = 1; stack.push([lo, far], [far, hi]); }
  }
  return pts.filter((_, k) => keep[k] === 1);
}

/**
 * @param {Array<[number, number]>} pts a closed ring (first point repeated last)
 * @param {number} tol
 */
function simplifyClosed(pts, tol) {
  if (pts.length <= 3) return pts.slice();
  let far = 1; let farDist = -1;
  for (let k = 1; k < pts.length - 1; k += 1) {
    const d = (pts[k][0] - pts[0][0]) ** 2 + (pts[k][1] - pts[0][1]) ** 2;
    if (d > farDist) { farDist = d; far = k; }
  }
  const first = simplifyOpen(pts.slice(0, far + 1), tol);
  const second = simplifyOpen(pts.slice(far), tol);
  return [...first, ...second.slice(1)];
}

/** @param {number} n */
const round2 = (n) => Math.round(n * 100) / 100;
/** @param {number} n */
const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
/** @param {number} n */
const pad3 = (n) => String(n).padStart(3, '0');

/**
 * True when every pixel of the square window is ink. The border cannot be,
 * because the window would leave the sheet.
 * @param {Uint8Array} src @param {number} w @param {number} h @param {number} radius
 * @returns {Uint8Array}
 */
function chebyshevErode(src, w, h, radius) {
  const dst = new Uint8Array(src.length);
  for (let y = radius; y < h - radius; y += 1) {
    for (let x = radius; x < w - radius; x += 1) {
      const i = y * w + x;
      if (src[i] === 0) continue;
      let filled = true;
      for (let dy = -radius; dy <= radius && filled; dy += 1) {
        const row = (y + dy) * w + x;
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (src[row + dx] === 0) {
            filled = false;
            break;
          }
        }
      }
      if (filled) dst[i] = 1;
    }
  }
  return dst;
}

/**
 * @param {Uint8Array} src @param {number} w @param {number} h @param {number} radius
 * @returns {Uint8Array}
 */
function chebyshevDilate(src, w, h, radius) {
  const dst = new Uint8Array(src.length);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (src[y * w + x] === 0) continue;
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(h - 1, y + radius);
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      for (let yy = y0; yy <= y1; yy += 1) {
        const row = yy * w;
        for (let xx = x0; xx <= x1; xx += 1) dst[row + xx] = 1;
      }
    }
  }
  return dst;
}

/**
 * Ink pixels that a square opening cannot restore and that do not touch the
 * restored solid. A filled shape leaves none: its edge is part of the solid.
 * A stroke that stays at least one pixel clear of the solid is counted.
 * @param {Uint8Array} grid @param {number} W
 * @param {number} width @param {number} height @param {number} radius
 */
function separateStrokePixels(grid, W, width, height, radius) {
  const n = width * height;
  const ink = new Uint8Array(n);
  for (let y = 0; y < height; y += 1) {
    const src = (y + 1) * W + 1;
    const dst = y * width;
    for (let x = 0; x < width; x += 1) ink[dst + x] = grid[src + x];
  }
  const opened = chebyshevDilate(chebyshevErode(ink, width, height, radius), width, height, radius);
  const seen = new Uint8Array(n);
  const stack = new Int32Array(n);
  let top = 0;
  for (let i = 0; i < n; i += 1) {
    if (opened[i] === 1) {
      seen[i] = 1;
      stack[top] = i;
      top += 1;
    }
  }
  while (top > 0) {
    top -= 1;
    const i = stack[top];
    const x = i % width;
    const y = (i / width) | 0;
    for (let dy = -1; dy <= 1; dy += 1) {
      const yy = y + dy;
      if (yy < 0 || yy >= height) continue;
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const xx = x + dx;
        if (xx < 0 || xx >= width) continue;
        const q = yy * width + xx;
        if (seen[q] === 1 || ink[q] === 0) continue;
        seen[q] = 1;
        stack[top] = q;
        top += 1;
      }
    }
  }
  let separate = 0;
  for (let i = 0; i < n; i += 1) {
    if (ink[i] === 1 && opened[i] === 0 && seen[i] === 0) separate += 1;
  }
  return separate;
}

/**
 * Thin line art stays under the ink ceiling. Above it, the sheet is line art
 * with solid areas only when the ink is still under the solid ceiling and thin
 * strokes sit apart from the solid. Shaded sheets are refused by the caller.
 * @param {Uint8Array} grid @param {number} W
 * @param {number} width @param {number} height
 * @param {number} ink @param {number} total
 */
function inkClassIsSupported(grid, W, width, height, ink, total) {
  const fraction = ink / total;
  if (fraction <= LINE_ART.maxInkFraction) return true;
  if (fraction > LINE_ART.maxSolidInkFraction) return false;
  return separateStrokePixels(grid, W, width, height, LINE_ART.solidOpenRadius) >= LINE_ART.minSeparateStrokePixels;
}

/**
 * Propose editable centerline paths for a flattened line-art bitmap.
 * @param {Bitmap} bitmap
 * @param {{
 *   spurWidthMult?: number, spurRounds?: number,
 *   bridgeHealWidthMult?: number, bridgeHealRounds?: number,
 *   regionMergeWidthMult?: number, pathTouchPx?: number,
 *   inkOpenRadius?: number, inkCloseRadius?: number, inkMorphMinPixels?: number,
 * }} [tuning] Test-only overrides for the cleanup constants in `LINE_ART`.
 * @returns {LineArtAnalysis | LineArtRefusal}
 */
export function analyzeLineArt(bitmap, tuning = {}) {
  const cfg = {
    spurWidthMult: tuning.spurWidthMult ?? LINE_ART.spurWidthMult,
    spurRounds: tuning.spurRounds ?? LINE_ART.spurRounds,
    bridgeHealWidthMult: tuning.bridgeHealWidthMult ?? LINE_ART.bridgeHealWidthMult,
    bridgeHealRounds: tuning.bridgeHealRounds ?? LINE_ART.bridgeHealRounds,
    regionMergeWidthMult: tuning.regionMergeWidthMult ?? LINE_ART.regionMergeWidthMult,
    pathTouchPx: tuning.pathTouchPx ?? LINE_ART.pathTouchPx,
    inkOpenRadius: tuning.inkOpenRadius ?? LINE_ART.inkOpenRadius,
    inkCloseRadius: tuning.inkCloseRadius ?? LINE_ART.inkCloseRadius,
    inkMorphMinPixels: tuning.inkMorphMinPixels ?? LINE_ART.inkMorphMinPixels,
  };
  const { width, height } = bitmap;
  if (width * height > LINE_ART.maxPixels) {
    return refuse('input.too-large', `The image has ${width * height} pixels; at most ${LINE_ART.maxPixels} are supported.`);
  }
  const W = width + 2;
  const H = height + 2;
  // Dark ink first. A sheet with no dark ink is read again by colour (decision 0050).
  let reading = readInk(bitmap, W, H, false);
  const byColour = reading.ink < LINE_ART.minInkPixels;
  if (byColour) reading = readInk(bitmap, W, H, true);
  const { grid, tone, sr, sg, sb, solid } = reading;
  let { ink } = reading;
  const total = width * height;
  if (ink < LINE_ART.minInkPixels) return refuse('input.no-line-art', 'No ink lines were found: the image has no dark or strongly coloured strokes on a transparent or light background.');
  if (tone / total > LINE_ART.maxToneFraction || !inkClassIsSupported(grid, W, width, height, ink, total)) {
    return refuse('input.not-line-art', 'The image is not ink line art: it is shaded or photographic, or it is a solid fill without thin strokes. Dark strokes on a transparent or light background are supported, including large solid-black areas when thin strokes sit apart from the solid, and strongly coloured strokes on a sheet with no dark ink.');
  }

  // Clean anti-aliased fringe on large sheets after the input-class check so
  // classification stays stable. Small synthetic fixtures stay unmorphosed so
  // thin authored strokes are not eroded.
  if (total >= cfg.inkMorphMinPixels) {
    morphOpenClose(grid, W, H, cfg.inkOpenRadius, cfg.inkCloseRadius);
    ink = 0;
    for (let i = 0; i < grid.length; i += 1) if (grid[i] === 1) ink += 1;
    if (ink < LINE_ART.minInkPixels) return refuse('input.no-line-art', 'No ink strokes long enough to trace were found.');
  }

  thin(grid, W, H);
  const off = offsets(W);
  /** @type {number[]} */
  let pixels = [];
  for (let i = 0; i < grid.length; i += 1) if (grid[i] === 1) pixels.push(i);
  removeRedundant(grid, pixels, off);
  pixels = pixels.filter((i) => grid[i] === 1);
  const skeletonPixels = pixels.length;
  const strokeWidthPx = ink / Math.max(1, skeletonPixels);
  const spurMax = Math.max(LINE_ART.minSpurPx, Math.ceil(cfg.spurWidthMult * strokeWidthPx));
  const healMax = Math.max(LINE_ART.minSpurPx, Math.ceil(cfg.bridgeHealWidthMult * strokeWidthPx));

  /** Rebuild the pixel list and graph after clearing skeleton pixels. */
  const refresh = () => {
    pixels = pixels.filter((i) => grid[i] === 1);
    removeRedundant(grid, pixels, off);
    pixels = pixels.filter((i) => grid[i] === 1);
    return buildGraph(grid, W, off, pixels);
  };

  // Prune short side branches (thinning artefacts), then rebuild: a pruned spur can
  // turn a junction into plain stroke.
  let graph = buildGraph(grid, W, off, pixels);
  let spursPruned = 0;
  for (let round = 0; round < cfg.spurRounds; round += 1) {
    const spurs = graph.edges.filter((e) => !e.closed && e.chain.length < spurMax &&
      ((e.a?.type === 'junction') !== (e.b?.type === 'junction')) && (e.a?.type === 'end' || e.b?.type === 'end'));
    if (spurs.length === 0) break;
    for (const s of spurs) for (const p of s.chain) grid[p] = 0;
    spursPruned += spurs.length;
    graph = refresh();
  }

  // Heal short junction–junction bridges (split diagonal crossings and clustered
  // skeleton noise). Clearing the bridge lets the next spur pass demote leftovers.
  let bridgesHealed = 0;
  for (let round = 0; round < cfg.bridgeHealRounds; round += 1) {
    graph = buildGraph(grid, W, off, pixels);
    const bridges = graph.edges.filter((e) => e.a?.type === 'junction' && e.b?.type === 'junction' && e.chain.length < healMax);
    if (bridges.length === 0) break;
    for (const b of bridges) for (const p of b.chain) grid[p] = 0;
    bridgesHealed += bridges.length;
    graph = refresh();
  }
  for (let round = 0; round < 3; round += 1) {
    const spurs = graph.edges.filter((e) => !e.closed && e.chain.length < spurMax &&
      ((e.a?.type === 'junction') !== (e.b?.type === 'junction')) && (e.a?.type === 'end' || e.b?.type === 'end'));
    if (spurs.length === 0) break;
    for (const s of spurs) for (const p of s.chain) grid[p] = 0;
    spursPruned += spurs.length;
    graph = refresh();
  }

  let specksDropped = graph.isolated;
  /** @type {Array<{ points: Array<[number, number]>, closed: boolean, clusterIds: number[] }>} */
  const raw = [];
  for (const edge of graph.edges) {
    const free = edge.a?.type !== 'junction' && edge.b?.type !== 'junction';
    if (!edge.closed && free && edge.chain.length < spurMax) { specksDropped += 1; continue; }
    const pts = edgePoints(edge, graph.clusters, W);
    const simplified = edge.closed ? simplifyClosed(pts, LINE_ART.simplifyTolerancePx) : simplifyOpen(pts, LINE_ART.simplifyTolerancePx);
    if (simplified.length < 2) { specksDropped += 1; continue; }
    /** @type {number[]} */
    const clusterIds = [];
    for (const end of [edge.a, edge.b]) if (end?.type === 'junction') clusterIds.push(end.id);
    raw.push({ points: simplified.map(([x, y]) => [round2(x), round2(y)]), closed: edge.closed, clusterIds });
  }
  if (raw.length === 0) return refuse('input.no-line-art', 'No ink strokes long enough to trace were found.');
  if (raw.length > LIMITS.paths) return refuse('input.too-complex', `The image yields more than ${LIMITS.paths} strokes; it is too detailed to propose.`);

  // Identity order: top to bottom, then left to right. Ids and review regions are
  // assigned from this order so the draw-order pass can reverse a path without
  // renaming it or moving the regions that flag it.
  const key = (/** @type {{ points: Array<[number, number]> }} */ p) => [Math.min(...p.points.map((q) => q[1])), Math.min(...p.points.map((q) => q[0]))];
  raw.sort((p, q) => {
    const [py, px] = key(p); const [qy, qx] = key(q);
    return py - qy || px - qx || p.points.length - q.points.length || p.points[0][0] - q.points[0][0] || p.points[0][1] - q.points[0][1];
  });

  const pathIdOf = (/** @type {number} */ i) => `pth_${pad3(i + 1)}`;
  /** @type {Map<number, number[]>} cluster id -> indices of the strokes that end in it */
  const touching = new Map();
  raw.forEach((p, i) => { for (const c of new Set(p.clusterIds)) touching.set(c, [...(touching.get(c) ?? []), i]); });
  /** @type {Map<number, number>} */
  const degree = new Map();
  for (const p of raw) for (const c of p.clusterIds) degree.set(c, (degree.get(c) ?? 0) + 1);

  const reviewClusters = [...degree.entries()].filter(([, d]) => d >= 3).map(([c]) => c)
    .sort((a, b) => graph.clusters[a].y - graph.clusters[b].y || graph.clusters[a].x - graph.clusters[b].x);

  // Merge review junctions that sit closer than a few stroke widths (split crossings
  // and dense skeleton-noise clusters become one region; separated real T-junctions stay).
  const mergeRadius = Math.max(0, Math.ceil(cfg.regionMergeWidthMult * strokeWidthPx));
  const parent = reviewClusters.map((_, i) => i);
  /** @param {number} i */
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  if (mergeRadius > 0) {
    for (let i = 0; i < reviewClusters.length; i += 1) {
      for (let j = i + 1; j < reviewClusters.length; j += 1) {
        const a = graph.clusters[reviewClusters[i]];
        const b = graph.clusters[reviewClusters[j]];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (dx * dx + dy * dy <= mergeRadius * mergeRadius) {
          const ra = find(i);
          const rb = find(j);
          if (ra !== rb) parent[rb] = ra;
        }
      }
    }
  }
  /** @type {number[][]} */
  const groups = [];
  const groupIndex = new Map();
  reviewClusters.forEach((c, i) => {
    const root = find(i);
    if (!groupIndex.has(root)) {
      groupIndex.set(root, groups.length);
      groups.push([]);
    }
    groups[/** @type {number} */ (groupIndex.get(root))].push(c);
  });
  groups.sort((ga, gb) => {
    const ay = ga.reduce((s, c) => s + graph.clusters[c].y, 0) / ga.length;
    const ax = ga.reduce((s, c) => s + graph.clusters[c].x, 0) / ga.length;
    const by = gb.reduce((s, c) => s + graph.clusters[c].y, 0) / gb.length;
    const bx = gb.reduce((s, c) => s + graph.clusters[c].x, 0) / gb.length;
    return ay - by || ax - bx;
  });

  const radius = radiusFor(strokeWidthPx);
  /** @type {ReviewRegion[]} */
  const regions = groups.map((group, i) => {
    const groupSet = new Set(group);
    let branches = group.reduce((s, c) => s + /** @type {number} */ (degree.get(c)), 0);
    for (const p of raw) {
      const hits = p.clusterIds.filter((c) => groupSet.has(c));
      if (hits.length >= 2) branches -= 2;
    }
    if (branches < 3) branches = 3;
    const t = branches === 3;
    const cx = group.reduce((s, c) => s + graph.clusters[c].x, 0) / group.length;
    const cy = group.reduce((s, c) => s + graph.clusters[c].y, 0) / group.length;
    const pathIdx = [...new Set(group.flatMap((c) => touching.get(c) ?? []))];
    return {
      id: `rev_${pad3(i + 1)}`,
      kind: 'junction',
      reason: t ? /** @type {const} */ ('t-junction') : /** @type {const} */ ('crossing'),
      point: [round2(cx), round2(cy)],
      radius,
      branches,
      pathIds: pathIdx.map(pathIdOf),
      message: t
        ? 'Three strokes meet here. One outline may pass behind another, or two shapes share a contour; confirm which strokes continue.'
        : `${branches} strokes meet here. Strokes may cross or overlap; confirm which strokes continue.`,
    };
  });
  const regionOfCluster = new Map();
  groups.forEach((group, i) => {
    for (const c of group) regionOfCluster.set(c, regions[i].id);
  });

  /** @type {Array<ProposedPath & { clusterIds: number[] }>} */
  const traced = raw.map((p, i) => ({
    id: pathIdOf(i),
    points: p.points,
    closed: p.closed,
    regionIds: [...new Set(p.clusterIds.map((c) => regionOfCluster.get(c)).filter((r) => r !== undefined))].map(String),
    clusterIds: p.clusterIds,
  }));
  const ordered = orderProposedPaths(traced, { touchPx: cfg.pathTouchPx });

  return {
    ok: true,
    width,
    height,
    ink: `#${hex2(sr / Math.max(1, solid))}${hex2(sg / Math.max(1, solid))}${hex2(sb / Math.max(1, solid))}`,
    ...(byColour ? { inkReading: /** @type {const} */ ('colour') } : {}),
    paths: ordered.paths.map((p) => ({ id: p.id, points: p.points, closed: p.closed, regionIds: p.regionIds })),
    regions,
    tracePenTravel: ordered.tracePenTravel,
    stats: {
      inkPixels: ink,
      skeletonPixels,
      strokeWidthPx: Math.round(strokeWidthPx * 10) / 10,
      spursPruned,
      bridgesHealed,
      specksDropped,
      penTravel: ordered.penTravel,
    },
  };
}

/**
 * One reading of the sheet into a padded binary ink grid. An opaque pixel is ink
 * when it is dark; when `byColour` is set, also when it is strongly coloured
 * (decision 0050). Opaque pixels that are not ink count as tone between the ink
 * and paper luminances. The colour sums cover fully opaque ink only.
 * @param {Bitmap} bitmap @param {number} W @param {number} H @param {boolean} byColour
 */
function readInk(bitmap, W, H, byColour) {
  const { width, height, channels, data } = bitmap;
  const grid = new Uint8Array(W * H);
  let ink = 0; let tone = 0; let sr = 0; let sg = 0; let sb = 0; let solid = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * channels;
      if (channels === 4 && data[at + 3] < LINE_ART.alphaMin) continue;
      const r = data[at]; const g = data[at + 1]; const b = data[at + 2];
      const lum = Math.floor((r * 299 + g * 587 + b * 114) / 1000);
      const coloured = byColour && Math.max(r, g, b) - Math.min(r, g, b) >= LINE_ART.colourInkChromaMin;
      if (lum <= LINE_ART.inkLuminanceMax || coloured) {
        grid[(y + 1) * W + x + 1] = 1;
        ink += 1;
        if (channels === 3 || data[at + 3] >= 250) { sr += r; sg += g; sb += b; solid += 1; }
      } else if (lum < LINE_ART.paperLuminanceMin) tone += 1;
    }
  }
  return { grid, ink, tone, sr, sg, sb, solid };
}

/** @param {number} strokeWidthPx */
function radiusFor(strokeWidthPx) {
  return Math.max(6, Math.ceil(2 * strokeWidthPx));
}

/**
 * A path the draw-order pass can group and turn around. `clusterIds` are the
 * skeleton junctions it ends in; paths that share one, or whose polylines come
 * within `LINE_ART.pathTouchPx`, belong to one shape.
 * @typedef {{ id: string, points: Array<[number, number]>, closed: boolean, clusterIds?: ReadonlyArray<number>, regionIds?: string[] }} OrderablePath
 */

/**
 * Order paths the way a person draws them, and measure the pen travel that order
 * produces. The same input always returns the same points, order and travel.
 *
 * Groups: paths that share a junction, or whose polylines come within
 * `LINE_ART.pathTouchPx`, form one group. Touch is transitive, so a chain of
 * strokes is one shape. A group is drawn completely before the next group starts.
 *
 * Bands: a group's box is the axis-aligned bounds of its points. Groups are
 * sorted by the top of that box, then the left, then the smallest path id. The
 * first group opens a band and is its anchor. A later group joins the open band
 * when its top is strictly above the anchor's bottom; otherwise it opens the
 * next band. The anchor stays the first group of the band, so a later neighbour
 * does not drag the following row into the band. Bands run top to bottom.
 * Inside a band, groups run left to right (left edge, then top, then path id).
 *
 * Inside a group the first path is the one with the top-left-most end (smallest
 * y, then smallest x, then path id). Each next path is the one whose nearer end
 * is closest to where the pen stopped. A tie uses that end's y, then its x, then
 * the path id. An open path is reversed when the nearer end is not its current
 * start. A closed contour's ends are its vertices; it starts at the chosen
 * vertex and runs clockwise on the page (positive shoelace area, y downward).
 *
 * Pen travel is the sum of the straight distances from each stroke's end to the
 * next stroke's start, rounded to a hundredth of a pixel. `tracePenTravel` is
 * that sum for the input order and the input directions, before this pass.
 *
 * @param {ReadonlyArray<OrderablePath>} paths
 * @param {{ touchPx?: number }} [options] `touchPx` overrides how close polylines must be to share a group.
 * @returns {{ paths: OrderablePath[], penTravel: number, tracePenTravel: number }}
 */
export function orderProposedPaths(paths, options = {}) {
  const tracePenTravel = penTravelOf(paths);
  /** @type {OrderablePath[]} */
  const ordered = [];
  for (const group of bandGroups(connectGroups(paths, options.touchPx ?? LINE_ART.pathTouchPx))) ordered.push(...orientGroup(group));
  return { paths: ordered, penTravel: penTravelOf(ordered), tracePenTravel };
}

/**
 * Straight-line pen travel between strokes, in pixels, to a hundredth.
 * One path, or none, reports zero.
 * @param {ReadonlyArray<{ points: ReadonlyArray<[number, number]> }>} paths
 */
export function penTravelOf(paths) {
  let sum = 0;
  for (let i = 1; i < paths.length; i += 1) {
    const prev = paths[i - 1].points;
    const next = paths[i].points;
    const a = prev[prev.length - 1];
    const b = next[0];
    sum += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return Math.round(sum * 100) / 100;
}

/**
 * Connected shapes. Shared junctions first, then polylines that come within a pixel.
 * @param {ReadonlyArray<OrderablePath>} paths
 * @param {number} touchPx
 * @returns {OrderablePath[][]}
 */
function connectGroups(paths, touchPx) {
  const n = paths.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  /** @param {number} i */
  const find = (i) => {
    let root = i;
    while (parent[root] !== root) root = parent[root];
    while (parent[i] !== root) {
      const next = parent[i];
      parent[i] = root;
      i = next;
    }
    return root;
  };
  /** @param {number} i @param {number} j */
  const union = (i, j) => {
    const a = find(i);
    const b = find(j);
    if (a !== b) parent[b] = a;
  };

  /** @type {Map<number, number>} first path index seen at a junction */
  const byCluster = new Map();
  for (let i = 0; i < n; i += 1) {
    for (const cluster of new Set(paths[i].clusterIds ?? [])) {
      const known = byCluster.get(cluster);
      if (known === undefined) byCluster.set(cluster, i);
      else union(known, i);
    }
  }

  const eps = touchPx;
  const eps2 = eps * eps;
  const boxes = paths.map((p) => boundsOf(p.points));
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (find(i) === find(j) || boxesFar(boxes[i], boxes[j], eps)) continue;
      if (polylinesTouch(paths[i].points, paths[j].points, eps2)) union(i, j);
    }
  }

  /** @type {Map<number, OrderablePath[]>} */
  const buckets = new Map();
  for (let i = 0; i < n; i += 1) {
    const root = find(i);
    const list = buckets.get(root);
    if (list) list.push(paths[i]);
    else buckets.set(root, [paths[i]]);
  }
  return [...buckets.values()];
}

/**
 * Reading order of groups: top to bottom in bands, left to right inside a band.
 * A group joins the open band when its top is above the anchor's bottom. The
 * anchor is the first group in the band and does not move, so one tall box
 * added later cannot swallow the next row.
 * @param {OrderablePath[][]} groups
 * @returns {OrderablePath[][]}
 */
function bandGroups(groups) {
  const items = groups.map((group) => ({
    paths: group,
    box: boundsOf(group.flatMap((p) => p.points)),
    minId: group.reduce((min, p) => (p.id < min ? p.id : min), group[0].id),
  }));
  items.sort((a, b) => a.box.y0 - b.box.y0 || a.box.x0 - b.box.x0 || cmpStr(a.minId, b.minId));

  /** @type {Array<{ anchor: (typeof items)[number], items: typeof items }>} */
  const bands = [];
  for (const item of items) {
    const band = bands[bands.length - 1];
    if (!band || !(item.box.y0 < band.anchor.box.y1)) bands.push({ anchor: item, items: [item] });
    else band.items.push(item);
  }

  /** @type {OrderablePath[][]} */
  const ordered = [];
  for (const band of bands) {
    band.items.sort((a, b) => a.box.x0 - b.box.x0 || a.box.y0 - b.box.y0 || cmpStr(a.minId, b.minId));
    for (const item of band.items) ordered.push(item.paths);
  }
  return ordered;
}

/**
 * Nearest-end order inside one shape, reversing open paths and winding closed ones clockwise.
 * @param {OrderablePath[]} paths
 * @returns {OrderablePath[]}
 */
function orientGroup(paths) {
  const remaining = paths.slice();
  /** @type {OrderablePath[]} */
  const ordered = [];
  /** @type {[number, number] | null} */
  let pen = null;
  while (remaining.length > 0) {
    const chosen = bestEnd(remaining, pen);
    const oriented = orientPath(chosen.path, chosen.end.index);
    ordered.push(oriented);
    const last = oriented.points[oriented.points.length - 1];
    pen = [last[0], last[1]];
    remaining.splice(remaining.indexOf(chosen.path), 1);
  }
  return ordered;
}

/**
 * @typedef {{ pt: [number, number], index: number, id: string }} PathEnd
 */

/**
 * The end to start from. With no pen, that is the top-left-most end. With a pen,
 * it is the nearer end of the path closest to the pen.
 * @param {ReadonlyArray<OrderablePath>} paths
 * @param {[number, number] | null} pen
 * @returns {{ path: OrderablePath, end: PathEnd }}
 */
function bestEnd(paths, pen) {
  /** @type {PathEnd | null} */
  let best = null;
  /** @type {OrderablePath | null} */
  let bestPath = null;
  for (const path of paths) {
    for (const end of candidateEnds(path)) {
      if (!best || compareEnds(end, best, pen) < 0) {
        best = end;
        bestPath = path;
      }
    }
  }
  return { path: /** @type {OrderablePath} */ (bestPath), end: /** @type {PathEnd} */ (best) };
}

/**
 * @param {OrderablePath} path
 * @returns {PathEnd[]}
 */
function candidateEnds(path) {
  if (path.closed) {
    return openRing(path.points).map((pt, index) => ({ pt, index, id: path.id }));
  }
  const last = path.points.length - 1;
  return [
    { pt: path.points[0], index: 0, id: path.id },
    { pt: path.points[last], index: last, id: path.id },
  ];
}

/**
 * Smaller means `a` is the better end. Distance first when the pen has a position,
 * then the end's y, then its x, then the path id.
 * @param {PathEnd} a @param {PathEnd} b @param {[number, number] | null} pen
 */
function compareEnds(a, b, pen) {
  if (pen) {
    const byDistance = dist2(a.pt, pen) - dist2(b.pt, pen);
    if (byDistance !== 0) return byDistance;
  }
  return a.pt[1] - b.pt[1] || a.pt[0] - b.pt[0] || cmpStr(a.id, b.id) || a.index - b.index;
}

/**
 * Turn a path so it starts at `index`. Closed contours are then wound clockwise.
 * @param {OrderablePath} path @param {number} index
 * @returns {OrderablePath}
 */
function orientPath(path, index) {
  if (!path.closed) {
    const points = path.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]]));
    if (index !== 0) points.reverse();
    return { ...path, points };
  }
  const ring = openRing(path.points).map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]]));
  const n = ring.length;
  const start = ((index % n) + n) % n;
  /** @type {Array<[number, number]>} */
  const rotated = [];
  for (let k = 0; k < n; k += 1) rotated.push(ring[(start + k) % n]);
  if (signedArea(rotated) < 0) {
    const first = rotated[0];
    const rest = rotated.slice(1).reverse();
    rotated.splice(0, rotated.length, first, ...rest);
  }
  return { ...path, points: [...rotated, [rotated[0][0], rotated[0][1]]] };
}

/** Drop the repeated closing point, when there is one. @param {ReadonlyArray<[number, number]>} points */
function openRing(points) {
  const last = points.length - 1;
  if (last > 0 && points[0][0] === points[last][0] && points[0][1] === points[last][1]) return points.slice(0, last);
  return points;
}

/** Positive when the ring runs clockwise on the page (y grows downward). @param {ReadonlyArray<[number, number]>} ring */
function signedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const j = (i + 1) % ring.length;
    sum += ring[i][0] * ring[j][1] - ring[j][0] * ring[i][1];
  }
  return sum;
}

/** @param {ReadonlyArray<[number, number]>} points */
function boundsOf(points) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

/** @param {{ x0: number, y0: number, x1: number, y1: number }} a @param {{ x0: number, y0: number, x1: number, y1: number }} b @param {number} eps */
function boxesFar(a, b, eps) {
  return a.x1 + eps < b.x0 || b.x1 + eps < a.x0 || a.y1 + eps < b.y0 || b.y1 + eps < a.y0;
}

/** @param {ReadonlyArray<[number, number]>} a @param {ReadonlyArray<[number, number]>} b @param {number} eps2 */
function polylinesTouch(a, b, eps2) {
  for (let i = 1; i < a.length; i += 1) {
    for (let j = 1; j < b.length; j += 1) {
      if (segmentsTouch(a[i - 1], a[i], b[j - 1], b[j], eps2)) return true;
    }
  }
  return false;
}

/**
 * True when the segments cross or come within `eps2` (distance squared).
 * In the plane the minimum is either a crossing or a distance from an endpoint
 * to the other segment.
 * @param {[number, number]} a @param {[number, number]} b @param {[number, number]} c @param {[number, number]} d @param {number} eps2
 */
function segmentsTouch(a, b, c, d, eps2) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const cdx = d[0] - c[0];
  const cdy = d[1] - c[1];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const denom = abx * cdy - aby * cdx;
  if (denom !== 0) {
    const t = (acx * cdy - acy * cdx) / denom;
    const u = (acx * aby - acy * abx) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
  }
  return pointSegmentDistance2(a, c, d) <= eps2
    || pointSegmentDistance2(b, c, d) <= eps2
    || pointSegmentDistance2(c, a, b) <= eps2
    || pointSegmentDistance2(d, a, b) <= eps2;
}

/** @param {[number, number]} p @param {[number, number]} a @param {[number, number]} b */
function pointSegmentDistance2(p, a, b) {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const len2 = vx * vx + vy * vy;
  if (len2 === 0) return dist2(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len2));
  const dx = p[0] - (a[0] + t * vx);
  const dy = p[1] - (a[1] + t * vy);
  return dx * dx + dy * dy;
}

/** @param {[number, number]} a @param {[number, number]} b */
function dist2(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

/** @param {string} a @param {string} b */
function cmpStr(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
