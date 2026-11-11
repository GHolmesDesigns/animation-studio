// @ts-check
// Centerline proposal for flattened ink line art (decision record 0006).
//
// Input class: an 8-bit RGB or RGBA bitmap of dark ink strokes on a transparent
// or light background. The analysis cleans anti-aliased fringe on large sheets,
// thins the ink to one-pixel centerlines, prunes spurs, heals short
// junction–junction bridges, follows strokes into polylines, and marks places
// where three or more strokes meet as "review required", merging junctions that
// sit within a few stroke widths so skeleton noise is one region rather than
// dozens. In flat art a remaining region is where one outline passes behind
// another or two shapes share a contour; the pixels alone do not say which
// strokes continue. It never guesses and never auto-resolves a region.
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
  /** More ink than this is a filled drawing, not line art. */
  maxInkFraction: 0.35,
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
});

/**
 * @typedef {import('./png-decode.js').Bitmap} Bitmap
 * @typedef {{ id: string, points: Array<[number, number]>, closed: boolean, regionIds: string[] }} ProposedPath
 * @typedef {{ id: string, kind: 'junction', reason: 't-junction' | 'crossing', point: [number, number], radius: number, branches: number, pathIds: string[], message: string }} ReviewRegion
 * @typedef {{
 *   ok: true, width: number, height: number, ink: string,
 *   paths: ProposedPath[], regions: ReviewRegion[],
 *   stats: { inkPixels: number, skeletonPixels: number, strokeWidthPx: number, spursPruned: number, bridgesHealed: number, specksDropped: number },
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
 * Propose editable centerline paths for a flattened line-art bitmap.
 * @param {Bitmap} bitmap
 * @param {{
 *   spurWidthMult?: number, spurRounds?: number,
 *   bridgeHealWidthMult?: number, bridgeHealRounds?: number,
 *   regionMergeWidthMult?: number,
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
    inkOpenRadius: tuning.inkOpenRadius ?? LINE_ART.inkOpenRadius,
    inkCloseRadius: tuning.inkCloseRadius ?? LINE_ART.inkCloseRadius,
    inkMorphMinPixels: tuning.inkMorphMinPixels ?? LINE_ART.inkMorphMinPixels,
  };
  const { width, height, channels, data } = bitmap;
  if (width * height > LINE_ART.maxPixels) {
    return refuse('input.too-large', `The image has ${width * height} pixels; at most ${LINE_ART.maxPixels} are supported.`);
  }
  const W = width + 2;
  const H = height + 2;
  const grid = new Uint8Array(W * H);
  let ink = 0; let tone = 0; let sr = 0; let sg = 0; let sb = 0; let solid = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * channels;
      if (channels === 4 && data[at + 3] < LINE_ART.alphaMin) continue;
      const r = data[at]; const g = data[at + 1]; const b = data[at + 2];
      const lum = Math.floor((r * 299 + g * 587 + b * 114) / 1000);
      if (lum <= LINE_ART.inkLuminanceMax) {
        grid[(y + 1) * W + x + 1] = 1;
        ink += 1;
        if (channels === 3 || data[at + 3] >= 250) { sr += r; sg += g; sb += b; solid += 1; }
      } else if (lum < LINE_ART.paperLuminanceMin) tone += 1;
    }
  }
  const total = width * height;
  if (ink < LINE_ART.minInkPixels) return refuse('input.no-line-art', 'No ink lines were found: the image has no dark strokes on a transparent or light background.');
  if (ink / total > LINE_ART.maxInkFraction || tone / total > LINE_ART.maxToneFraction) {
    return refuse('input.not-line-art', 'The image is not ink line art: it has large filled, shaded, or photographic areas. Only dark strokes on a transparent or light background are supported.');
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

  // Reading order: top to bottom, then left to right. A proposal, not an approved order.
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

  /** @type {ProposedPath[]} */
  const paths = raw.map((p, i) => ({
    id: pathIdOf(i),
    points: p.points,
    closed: p.closed,
    regionIds: [...new Set(p.clusterIds.map((c) => regionOfCluster.get(c)).filter((r) => r !== undefined))].map(String),
  }));

  return {
    ok: true,
    width,
    height,
    ink: `#${hex2(sr / Math.max(1, solid))}${hex2(sg / Math.max(1, solid))}${hex2(sb / Math.max(1, solid))}`,
    paths,
    regions,
    stats: {
      inkPixels: ink,
      skeletonPixels,
      strokeWidthPx: Math.round(strokeWidthPx * 10) / 10,
      spursPruned,
      bridgesHealed,
      specksDropped,
    },
  };
}

/** @param {number} strokeWidthPx */
function radiusFor(strokeWidthPx) {
  return Math.max(6, Math.ceil(2 * strokeWidthPx));
}
