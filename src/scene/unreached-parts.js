// @ts-check
// When art the reveal brush never reaches appears (decision 0096, amending
// 0063 §2). The brush travels along contour paths, so a mark with no path of its
// own, or a line that runs past its path, is never under it. Each such part is
// given to one stroke near it, the one drawn latest so that nothing shows ahead
// of the pen, and each of its pixels appears as that stroke passes. An unreached
// area thicker than the layer's line is a solid, not part of a line, and still
// finishes with the layer.
//
// Pure: no I/O, no clock, no randomness. Only +, -, *, / and sqrt.

import { TICKS_PER_FRAME } from './timeline.js';

/**
 * @typedef {{ pixels: Int32Array, ticks: Float64Array }} UnreachedParts
 * Row-major pixel indexes in the box, ordered by the tick each one appears.
 * @typedef {{
 *   points: ReadonlyArray<readonly [number, number]>,
 *   startTicks: number,
 *   endTicks: number,
 * }} PenStroke
 */

const NONE = Object.freeze({ pixels: new Int32Array(0), ticks: new Float64Array(0) });
/** Diagonal step of the two-pass distance transform. */
const DIAGONAL = Math.sqrt(2);
/** How far past the brush radius a stroke can be and still have painted a pixel beside a part. */
const EDGE_PX = 2;

/**
 * Art pixels the full brush leaves blank, plus the partly covered pixels beside
 * them, so no seam stays between a part and the brushed line.
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} art 1 where the layer has art
 * @param {Float64Array} coverage the full brush along every contour path
 */
function blankMask(width, height, art, coverage) {
  const blank = new Uint8Array(width * height);
  let any = false;
  for (let i = 0; i < blank.length; i += 1) {
    if (art[i] === 1 && coverage[i] === 0) {
      blank[i] = 1;
      any = true;
    }
  }
  if (!any) return null;
  const mask = blank.slice();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (blank[i] === 1 || art[i] !== 1 || coverage[i] >= 1) continue;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1) && mask[i] === 0; ny += 1) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx += 1) {
          if (blank[ny * width + nx] === 1) {
            mask[i] = 1;
            break;
          }
        }
      }
    }
  }
  return mask;
}

/**
 * Distance from each masked pixel to the nearest pixel outside the mask.
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} mask
 */
function depthInside(width, height, mask) {
  const depth = new Float64Array(width * height);
  for (let i = 0; i < depth.length; i += 1) depth[i] = mask[i] === 1 ? Infinity : 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : depth[y * width + x]);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (depth[i] === 0) continue;
      depth[i] = Math.min(depth[i], at(x - 1, y) + 1, at(x, y - 1) + 1,
        at(x - 1, y - 1) + DIAGONAL, at(x + 1, y - 1) + DIAGONAL);
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const i = y * width + x;
      if (depth[i] === 0) continue;
      depth[i] = Math.min(depth[i], at(x + 1, y) + 1, at(x, y + 1) + 1,
        at(x + 1, y + 1) + DIAGONAL, at(x - 1, y + 1) + DIAGONAL);
    }
  }
  return depth;
}

/**
 * Every connected area of the mask that is no thicker than the line.
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} mask
 * @param {number} lineWeight
 * @returns {number[][]}
 */
function lineParts(width, height, mask, lineWeight) {
  const depth = depthInside(width, height, mask);
  const seen = new Uint8Array(width * height);
  /** @type {number[][]} */
  const parts = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] !== 1 || seen[start] === 1) continue;
    seen[start] = 1;
    const area = [start];
    let deepest = 0;
    for (let next = 0; next < area.length; next += 1) {
      const i = area[next];
      if (depth[i] > deepest) deepest = depth[i];
      const x = i % width;
      const y = (i - x) / width;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny += 1) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx += 1) {
          const j = ny * width + nx;
          if (mask[j] !== 1 || seen[j] === 1) continue;
          seen[j] = 1;
          area.push(j);
        }
      }
    }
    // A line w pixels wide is (w + 1) / 2 deep at its middle.
    if (2 * deepest - 1 <= lineWeight) parts.push(area);
  }
  return parts;
}

/**
 * True when a part borders art outside it, which only the brush has painted.
 * @param {number} width
 * @param {number} height
 * @param {number[]} area
 * @param {Uint8Array} art
 * @param {Uint8Array} mask
 */
function bordersBrushedArt(width, height, area, art, mask) {
  return area.some((i) => {
    const x = i % width;
    const y = (i - x) / width;
    for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny += 1) {
      for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx += 1) {
        const j = ny * width + nx;
        if (art[j] === 1 && mask[j] !== 1) return true;
      }
    }
    return false;
  });
}

/** Squared distance from a point to a box, zero inside it. */
function boxGap(box, minX, minY, maxX, maxY) {
  const dx = box.minX > maxX ? box.minX - maxX : minX > box.maxX ? minX - box.maxX : 0;
  const dy = box.minY > maxY ? box.minY - maxY : minY > box.maxY ? minY - box.maxY : 0;
  return dx * dx + dy * dy;
}

/**
 * One pen stroke as segments, each with the ticks at its two ends.
 * @param {PenStroke} stroke
 */
function penStroke({ points, startTicks, endTicks }) {
  const lengths = [0];
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = points[i][1] - points[i - 1][1];
    lengths.push(lengths[i - 1] + Math.sqrt(dx * dx + dy * dy));
  }
  const total = lengths[lengths.length - 1];
  const tickAt = (i) => (total === 0
    ? startTicks
    : startTicks + ((endTicks - startTicks) * lengths[i]) / total);
  const segments = [];
  for (let i = points.length === 1 ? 0 : 1; i < points.length; i += 1) {
    const a = points[Math.max(0, i - 1)];
    const b = points[i];
    segments.push({
      ax: a[0],
      ay: a[1],
      dx: b[0] - a[0],
      dy: b[1] - a[1],
      t0: tickAt(Math.max(0, i - 1)),
      t1: tickAt(i),
      minX: Math.min(a[0], b[0]),
      minY: Math.min(a[1], b[1]),
      maxX: Math.max(a[0], b[0]),
      maxY: Math.max(a[1], b[1]),
    });
  }
  return {
    startTicks,
    segments,
    minX: Math.min(...points.map((p) => p[0])),
    minY: Math.min(...points.map((p) => p[1])),
    maxX: Math.max(...points.map((p) => p[0])),
    maxY: Math.max(...points.map((p) => p[1])),
  };
}

/**
 * Where a stroke passes nearest a point: the squared distance, and the tick.
 * The earlier tick wins a tie.
 * @param {ReturnType<typeof penStroke>} stroke
 * @param {number} x
 * @param {number} y
 */
function closest(stroke, x, y) {
  let distance = Infinity;
  let tick = Infinity;
  for (const s of stroke.segments) {
    if (boxGap(s, x, y, x, y) > distance) continue;
    const lengthSquared = s.dx * s.dx + s.dy * s.dy;
    let t = lengthSquared === 0 ? 0 : ((x - s.ax) * s.dx + (y - s.ay) * s.dy) / lengthSquared;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const ex = x - (s.ax + t * s.dx);
    const ey = y - (s.ay + t * s.dy);
    const squared = ex * ex + ey * ey;
    const at = s.t0 + (s.t1 - s.t0) * t;
    if (squared < distance || (squared === distance && at < tick)) {
      distance = squared;
      tick = at;
    }
  }
  return { distance, tick };
}

/**
 * The stroke a part belongs to. A part the brush ran up to belongs to a stroke
 * that reaches it; a mark the brush missed altogether belongs to a stroke about
 * as near as the nearest one. Of those, the latest drawn, so the part never
 * shows before the pen has got to that side of the picture.
 * @param {ReturnType<typeof penStroke>[]} strokes
 * @param {Array<readonly [number, number]>} centres the part's pixel centres
 * @param {boolean} touching the brush painted art beside the part
 * @param {number} radius half the line weight
 */
function ownerStroke(strokes, centres, touching, radius) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of centres) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  let nearest = Infinity;
  const gaps = strokes.map((stroke) => {
    // A stroke whose box is already too far cannot be a candidate.
    const far = Math.sqrt(boxGap(stroke, minX, minY, maxX, maxY));
    if (far > Math.max(nearest + radius, radius + EDGE_PX)) return Infinity;
    let gap = Infinity;
    for (const [x, y] of centres) gap = Math.min(gap, closest(stroke, x, y).distance);
    const distance = Math.sqrt(gap);
    nearest = Math.min(nearest, distance);
    return distance;
  });
  const limit = touching && nearest <= radius + EDGE_PX ? radius + EDGE_PX : nearest + radius;
  let owner = null;
  for (let i = 0; i < strokes.length; i += 1) {
    if (gaps[i] <= limit && (owner === null || strokes[i].startTicks > owner.startTicks)) {
      owner = strokes[i];
    }
  }
  return owner;
}

/**
 * Work out, for one layer, which pixels the brush never reaches and when each
 * appears. All coordinates are in the box the brush paints: canvas pixels, or
 * layer pixels for a scaled or rotated layer.
 * @param {{
 *   width: number,
 *   height: number,
 *   originX: number,
 *   originY: number,
 *   art: Uint8Array,
 *   coverage: Float64Array,
 *   strokes: ReadonlyArray<PenStroke>,
 *   lineWeight: number,
 * }} box `strokes` are the layer's contour strokes that take pen time
 * @returns {UnreachedParts}
 */
export function unreachedParts({
  width, height, originX, originY, art, coverage, strokes, lineWeight,
}) {
  if (strokes.length === 0) return NONE;
  const mask = blankMask(width, height, art, coverage);
  if (mask === null) return NONE;
  const parts = lineParts(width, height, mask, lineWeight);
  if (parts.length === 0) return NONE;

  const pen = strokes.map(penStroke);
  // Every part is visible on the last frame before the pen leaves the layer,
  // including one that lies past the end of its final stroke.
  const latest = Math.max(...strokes.map((s) => s.endTicks)) - TICKS_PER_FRAME;
  /** @type {{ i: number, tick: number }[]} */
  const timed = [];
  for (const area of parts) {
    const centres = area.map((i) => {
      const x = i % width;
      return /** @type {[number, number]} */ ([originX + x + 0.5, originY + (i - x) / width + 0.5]);
    });
    const touching = bordersBrushedArt(width, height, area, art, mask);
    const owner = ownerStroke(pen, centres, touching, lineWeight / 2);
    if (owner === null) continue;
    for (let n = 0; n < area.length; n += 1) {
      const [x, y] = centres[n];
      const { tick } = closest(owner, x, y);
      timed.push({ i: area[n], tick: Math.max(0, Math.min(tick, latest)) });
    }
  }
  timed.sort((a, b) => a.tick - b.tick || a.i - b.i);
  return {
    pixels: Int32Array.from(timed, (p) => p.i),
    ticks: Float64Array.from(timed, (p) => p.tick),
  };
}
