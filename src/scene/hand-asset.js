// @ts-check
// One drawing hand: tip dot, intake, and the sprite renderFrame composites.
//
// Decision 0034. The repository default stays the placeholder pen (decision
// 0021). A hand is a PSD with hand, tip, and optional shadow layers, or three
// PNGs on one shared canvas (`*-arm.png`, `*-tip.png`, `*-shadow.png`). The
// angle is fixed. Scale is 1/2 because the master is delivered at 2× the
// 1080p size, and it is 1/2 at every frame size. The tip layer is not drawn; it
// only locates the marker tip. The rest point and the reach rule follow the
// frame the hand is drawn in (decision 0101).

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DEFAULT_FRAME_SIZE } from './frame-sizes.js';
import { decodePng } from './png-decode.js';
import { PsdError, readPsdLayerCanvases } from './psd-rgba.js';
import { encodePng } from './testing/png-encode.js';

/**
 * The 1080p frame the height rule is measured against, whatever size the project
 * is: the hand keeps the same size in pixels at every frame size.
 */
export const HAND_FRAME_WIDTH = DEFAULT_FRAME_SIZE.width;
export const HAND_FRAME_HEIGHT = DEFAULT_FRAME_SIZE.height;

/**
 * Masters are delivered at 2× the 1080p size (marker tip to wrist about 500 px
 * on screen, master at twice that). Render scale brings them back to 1080p.
 */
export const HAND_RENDER_SCALE = 0.5;

/** Median on-screen hand height, as a share of the 1080p frame. */
export const HAND_HEIGHT_SHARE_MIN = 0.45;
export const HAND_HEIGHT_SHARE_MAX = 0.65;

/** How far past the bottom-right corner the tip rests, in frame pixels. */
const HAND_REST_MARGIN_PX = 64;

/**
 * Tip rest just outside the bottom-right of a frame, so the hand enters from off screen.
 * @param {import('./frame-sizes.js').FrameSize} [frame]
 * @returns {Readonly<{ x: number, y: number }>}
 */
export function handRest(frame = DEFAULT_FRAME_SIZE) {
  return Object.freeze({
    x: frame.width + HAND_REST_MARGIN_PX,
    y: frame.height + HAND_REST_MARGIN_PX,
  });
}

/** The 16:9 rest point. */
export const HAND_REST = handRest();

/**
 * Decision 0034's reach rule for one frame: with the tip at the top-left corner,
 * the arm reaches the bottom or right edge. That position covers every other one.
 * @param {{ belowTipPx: number, rightOfTipPx: number, scale: number }} hand
 *   master pixels of opaque art below and to the right of the tip, and the render scale
 * @param {import('./frame-sizes.js').FrameSize} frame
 */
export function handReach(hand, frame) {
  const neededBelowPx = (frame.height - 1) / hand.scale;
  const neededRightPx = (frame.width - 1) / hand.scale;
  return {
    neededBelowPx,
    neededRightPx,
    reachesEdge: hand.belowTipPx >= neededBelowPx || hand.rightOfTipPx >= neededRightPx,
  };
}

/**
 * The refusal for an arm too short for this frame, with the distance needed, or
 * null when it reaches far enough.
 * @param {{ belowTipPx: number, rightOfTipPx: number, scale: number }} hand
 * @param {import('./frame-sizes.js').FrameSize} frame
 * @returns {PenError | null}
 */
export function handReachError(hand, frame) {
  const reach = handReach(hand, frame);
  if (reach.reachesEdge) return null;
  return {
    code: 'pen.arm-short',
    path: '/pen/reach',
    message: `The arm does not reach the frame edge from the top-left corner of a ${frame.width}×${frame.height} frame. It extends ${Math.floor(hand.belowTipPx)} px below the tip and ${Math.floor(hand.rightOfTipPx)} px to the right; ${Math.ceil(reach.neededBelowPx)} px down or ${Math.ceil(reach.neededRightPx)} px across is required at this master.`,
  };
}

/** Same lift as the placeholder pen, in canvas pixels. */
export const HAND_LIFT_OFFSET = Object.freeze({ x: 0, y: -12 });

/** Opaque enough to count as the hand, the arm, or a fringe pixel. */
export const HAND_OPAQUE_ALPHA = 128;

/** Near-white channel floor for a fringe pixel. */
export const HAND_FRINGE_CHANNEL = 245;

/**
 * Pixels this close to the tip are the marker nib, not a cutout fringe.
 * The owner's nib sits within 12 px of the dot; 48 px leaves that nib out.
 */
export const HAND_MARKER_ZONE_PX = 48;

const ID = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;

/**
 * @typedef {{ code: string, path: string, message: string }} PenError
 * @typedef {{ width: number, height: number, data: Uint8Array }} Rgba
 * @typedef {{
 *   tipX: number, tipY: number, tipPixels: number,
 *   fringePixels: number,
 *   transparentShare: number,
 *   belowTipPx: number, rightOfTipPx: number,
 *   neededBelowPx: number, neededRightPx: number,
 *   reachesEdge: boolean,
 *   medianHeightShare: number,
 *   scale: number,
 *   shadowMaxAlpha: number | null,
 * }} HandReport
 */

/**
 * @param {unknown} value
 * @returns {value is Rgba}
 */
function isRgba(value) {
  if (typeof value !== 'object' || value === null) return false;
  const v = /** @type {Rgba} */ (value);
  return Number.isInteger(v.width) && Number.isInteger(v.height) && v.width > 0 && v.height > 0
    && v.data instanceof Uint8Array && v.data.length === v.width * v.height * 4;
}

/**
 * @typedef {{
 *   frame?: import('./frame-sizes.js').FrameSize,
 *   checkReach?: boolean,
 * }} HandFrameOptions
 *   frame is the frame the hand will be drawn in, 16:9 when omitted: the reach
 *   rule is measured against it and the rest point sits outside it. checkReach
 *   false leaves the reach rule to the caller (see handReachError); every other
 *   intake rule still applies.
 */

/**
 * Run the intake rules on rasters that already share one canvas.
 * @param {{
 *   arm: Rgba,
 *   tip: Rgba,
 *   shadow?: Rgba | null,
 *   scale?: number,
 * } & HandFrameOptions} input
 * @returns {{ ok: true, report: HandReport, tipAnchor: { x: number, y: number } } | { ok: false, errors: PenError[] }}
 */
export function assessHandAsset(input) {
  /** @type {PenError[]} */
  const errors = [];
  const scale = input.scale ?? HAND_RENDER_SCALE;
  const frame = input.frame ?? DEFAULT_FRAME_SIZE;
  if (!isRgba(input.arm) || !isRgba(input.tip) || (input.shadow != null && !isRgba(input.shadow))) {
    return failed([{
      code: 'pen.unsupported',
      path: '/pen',
      message: 'A hand asset needs RGBA rasters for the arm and the tip.',
    }]);
  }
  if (!(scale > 0) || scale > 4) {
    return failed([{
      code: 'pen.unsupported',
      path: '/pen/scale',
      message: 'Hand render scale must be a finite number greater than 0 and at most 4.',
    }]);
  }
  const { arm, tip } = input;
  const shadow = input.shadow ?? null;
  if (tip.width !== arm.width || tip.height !== arm.height
    || (shadow && (shadow.width !== arm.width || shadow.height !== arm.height))) {
    errors.push({
      code: 'pen.canvas-mismatch',
      path: '/pen',
      message: 'The hand, tip, and shadow must be one shared canvas.',
    });
    return failed(errors);
  }

  const tipDot = findTipDot(tip);
  if (tipDot.errors.length > 0) errors.push(...tipDot.errors);

  const background = transparentBackground(arm);
  if (!background.ok) errors.push(background.error);
  const fringePixels = tipDot.anchor
    ? countFringe(arm, tipDot.anchor.x, tipDot.anchor.y)
    : countFringe(arm, -1e9, -1e9);
  if (fringePixels > 0) {
    errors.push({
      code: 'pen.fringe',
      path: '/pen/fringe',
      message: `White fringe: ${fringePixels} near-white pixel${fringePixels === 1 ? '' : 's'} sit on the alpha edge.`,
    });
  }

  /** @type {HandReport} */
  let report = {
    tipX: tipDot.anchor?.x ?? 0,
    tipY: tipDot.anchor?.y ?? 0,
    tipPixels: tipDot.pixels,
    fringePixels,
    transparentShare: background.transparentShare,
    belowTipPx: 0,
    rightOfTipPx: 0,
    neededBelowPx: (frame.height - 1) / scale,
    neededRightPx: (frame.width - 1) / scale,
    reachesEdge: false,
    medianHeightShare: 0,
    scale,
    shadowMaxAlpha: shadow ? maxAlpha(shadow) : null,
  };

  if (tipDot.anchor) {
    const extent = opaqueExtent(arm, tipDot.anchor.x, tipDot.anchor.y);
    const measured = { belowTipPx: extent.below, rightOfTipPx: extent.right, scale };
    const medianHeightShare = medianHeightShareOf(extent.above, extent.below, scale);
    report = {
      ...report,
      ...handReach(measured, frame),
      belowTipPx: extent.below,
      rightOfTipPx: extent.right,
      medianHeightShare,
    };
    const short = input.checkReach === false ? null : handReachError(measured, frame);
    if (short) errors.push(short);
    if (medianHeightShare < HAND_HEIGHT_SHARE_MIN || medianHeightShare > HAND_HEIGHT_SHARE_MAX) {
      const pct = Math.round(medianHeightShare * 1000) / 10;
      errors.push({
        code: 'pen.height',
        path: '/pen/height',
        message: `Median hand height would be ${pct}% of the frame, outside ${HAND_HEIGHT_SHARE_MIN * 100}–${HAND_HEIGHT_SHARE_MAX * 100}%.`,
      });
    }
  }

  if (errors.length > 0 || !tipDot.anchor) return failed(errors);
  return { ok: true, report, tipAnchor: tipDot.anchor };
}

/**
 * Load a hand from a PSD or from the PNG trio named by any one of the three files.
 * @param {string} assetPath
 * @param {HandFrameOptions} [options]
 * @returns {{ ok: true, pen: import('./pen.js').PenSprite, report: HandReport } | { ok: false, errors: PenError[] }}
 */
export function loadHandAsset(assetPath, options = {}) {
  const lower = assetPath.toLowerCase();
  try {
    if (lower.endsWith('.psd')) return loadHandPsd(assetPath, options);
    if (lower.endsWith('.png')) return loadHandPngs(assetPath, options);
  } catch (e) {
    const message = e instanceof PsdError
      ? e.message
      : `The hand image could not be read (${/** @type {Error} */ (e).message}).`;
    return failed([{ code: 'pen.unsupported', path: '/pen', message }]);
  }
  return failed([{
    code: 'pen.unsupported',
    path: '/pen',
    message: 'A hand asset must be a PSD or a PNG named *-arm.png, *-tip.png, or *-shadow.png.',
  }]);
}

/**
 * @param {string} assetPath
 * @param {HandFrameOptions} options
 * @returns {{ ok: true, pen: import('./pen.js').PenSprite, report: HandReport } | { ok: false, errors: PenError[] }}
 */
function loadHandPngs(assetPath, options) {
  const files = trioFromPath(assetPath);
  if (!files) {
    return failed([{
      code: 'pen.unsupported',
      path: '/pen',
      message: 'A hand PNG must be named <id>-arm.png, <id>-tip.png, or <id>-shadow.png.',
    }]);
  }
  if (!ID.test(files.id)) {
    return failed([{
      code: 'pen.unsupported',
      path: '/pen',
      message: `Hand id "${files.id}" is not a stable identifier.`,
    }]);
  }
  if (!existsSync(files.arm) || !existsSync(files.tip)) {
    return failed([{
      code: 'pen.missing',
      path: '/pen',
      message: `Hand "${files.id}" needs ${files.id}-arm.png and ${files.id}-tip.png beside each other.`,
    }]);
  }
  const armBytes = readFileSync(files.arm);
  const tipBytes = readFileSync(files.tip);
  const shadowBytes = existsSync(files.shadow) ? readFileSync(files.shadow) : null;
  const arm = decodeRgba(armBytes, `${files.id}-arm.png`);
  const tip = decodeRgba(tipBytes, `${files.id}-tip.png`);
  const shadow = shadowBytes ? decodeRgba(shadowBytes, `${files.id}-shadow.png`) : null;
  if (!arm.ok) return failed([arm.error]);
  if (!tip.ok) return failed([tip.error]);
  if (shadow && !shadow.ok) return failed([shadow.error]);
  const assessed = assessHandAsset({
    arm: arm.rgba,
    tip: tip.rgba,
    shadow: shadow && shadow.ok ? shadow.rgba : null,
    frame: options.frame,
    checkReach: options.checkReach,
  });
  if (!assessed.ok) return assessed;
  return {
    ok: true,
    report: assessed.report,
    pen: spriteFromRasters({
      id: files.id,
      armFile: basename(files.arm),
      armBytes,
      arm: arm.rgba,
      tipAnchor: assessed.tipAnchor,
      shadowFile: shadowBytes ? basename(files.shadow) : null,
      shadowBytes,
      shadow: shadow && shadow.ok ? shadow.rgba : null,
      frame: options.frame,
    }),
  };
}

/**
 * @param {string} assetPath
 * @param {HandFrameOptions} options
 * @returns {{ ok: true, pen: import('./pen.js').PenSprite, report: HandReport } | { ok: false, errors: PenError[] }}
 */
function loadHandPsd(assetPath, options) {
  if (!existsSync(assetPath)) {
    return failed([{
      code: 'pen.missing',
      path: '/pen',
      message: `Hand PSD "${assetPath}" is missing.`,
    }]);
  }
  const id = basename(assetPath).replace(/\.psd$/i, '');
  if (!ID.test(id)) {
    return failed([{
      code: 'pen.unsupported',
      path: '/pen',
      message: `Hand id "${id}" is not a stable identifier.`,
    }]);
  }
  const decoded = readPsdLayerCanvases(readFileSync(assetPath));
  /** @type {Rgba | null} */
  let arm = null;
  /** @type {Rgba | null} */
  let tip = null;
  /** @type {Rgba | null} */
  let shadow = null;
  for (const layer of decoded.layers) {
    const role = layerRole(layer.name);
    if (!role) continue;
    const rgba = { width: decoded.width, height: decoded.height, data: layer.data };
    if (role === 'arm') {
      if (arm) return failed([duplicate(layer.name)]);
      arm = rgba;
    } else if (role === 'tip') {
      if (tip) return failed([duplicate(layer.name)]);
      tip = rgba;
    } else if (shadow) {
      return failed([duplicate(layer.name)]);
    } else {
      shadow = rgba;
    }
  }
  if (!arm || !tip) {
    return failed([{
      code: 'pen.missing',
      path: '/pen',
      message: 'A hand PSD needs a hand (or arm) layer and a tip layer. Shadow is optional.',
    }]);
  }
  const assessed = assessHandAsset({
    arm, tip, shadow, frame: options.frame, checkReach: options.checkReach,
  });
  if (!assessed.ok) return assessed;
  const armBytes = encodePng(arm.data, arm.width, arm.height);
  const shadowBytes = shadow ? encodePng(shadow.data, shadow.width, shadow.height) : null;
  return {
    ok: true,
    report: assessed.report,
    pen: spriteFromRasters({
      id,
      armFile: `${id}-arm.png`,
      armBytes,
      arm,
      tipAnchor: assessed.tipAnchor,
      shadowFile: shadowBytes ? `${id}-shadow.png` : null,
      shadowBytes,
      shadow,
      frame: options.frame,
    }),
  };
}

/**
 * @param {{
 *   id: string,
 *   armFile: string,
 *   armBytes: Buffer,
 *   arm: Rgba,
 *   tipAnchor: { x: number, y: number },
 *   shadowFile: string | null,
 *   shadowBytes: Buffer | null,
 *   shadow: Rgba | null,
 *   frame?: import('./frame-sizes.js').FrameSize,
 * }} parts
 * @returns {import('./pen.js').PenSprite}
 */
function spriteFromRasters(parts) {
  /** @type {import('./pen.js').PenSprite['shadow']} */
  const shadow = parts.shadow && parts.shadowBytes && parts.shadowFile
    ? Object.freeze({
      file: parts.shadowFile,
      sha256: createHash('sha256').update(parts.shadowBytes).digest('hex'),
      width: parts.shadow.width,
      height: parts.shadow.height,
      data: parts.shadow.data,
      pngBytes: parts.shadowBytes,
    })
    : null;
  return Object.freeze({
    id: parts.id,
    file: parts.armFile,
    sha256: createHash('sha256').update(parts.armBytes).digest('hex'),
    width: parts.arm.width,
    height: parts.arm.height,
    data: parts.arm.data,
    pngBytes: parts.armBytes,
    tipAnchor: Object.freeze({ ...parts.tipAnchor }),
    rest: handRest(parts.frame),
    liftOffset: Object.freeze({ ...HAND_LIFT_OFFSET }),
    scale: HAND_RENDER_SCALE,
    shadow,
  });
}

/**
 * @param {string} name
 * @returns {'arm' | 'tip' | 'shadow' | null}
 */
export function layerRole(name) {
  const n = name.trim().toLowerCase();
  if (n === 'hand' || n === 'arm' || n.endsWith('-arm') || n.endsWith('-hand')) return 'arm';
  if (n === 'shadow' || n.endsWith('-shadow')) return 'shadow';
  if (n === 'tip' || n.endsWith('-tip') || n.includes('-tip')) return 'tip';
  return null;
}

/**
 * @param {string} assetPath
 * @returns {{ id: string, arm: string, tip: string, shadow: string } | null}
 */
function trioFromPath(assetPath) {
  const name = basename(assetPath);
  const match = /^(.*)-(arm|tip|shadow)\.png$/i.exec(name);
  if (!match) return null;
  const id = match[1];
  const dir = dirname(assetPath);
  return {
    id,
    arm: join(dir, `${id}-arm.png`),
    tip: join(dir, `${id}-tip.png`),
    shadow: join(dir, `${id}-shadow.png`),
  };
}

/**
 * @param {Buffer} bytes
 * @param {string} label
 * @returns {{ ok: true, rgba: Rgba } | { ok: false, error: PenError }}
 */
function decodeRgba(bytes, label) {
  try {
    const bitmap = decodePng(bytes);
    return { ok: true, rgba: { width: bitmap.width, height: bitmap.height, data: toRgba(bitmap) } };
  } catch (e) {
    return {
      ok: false,
      error: {
        code: 'pen.unsupported',
        path: '/pen/file',
        message: `${label} is not a supported PNG (${/** @type {Error} */ (e).message}).`,
      },
    };
  }
}

/**
 * One red connected component, and nothing else opaque on the tip layer.
 * @param {Rgba} tip
 * @returns {{ anchor: { x: number, y: number } | null, pixels: number, errors: PenError[] }}
 */
function findTipDot(tip) {
  const { width, height, data } = tip;
  const n = width * height;
  const red = new Uint8Array(n);
  let redCount = 0;
  let other = 0;
  for (let i = 0, p = 0; i < n; i += 1, p += 4) {
    if (data[p + 3] < HAND_OPAQUE_ALPHA) continue;
    if (isRed(data[p], data[p + 1], data[p + 2])) {
      red[i] = 1;
      redCount += 1;
    } else {
      other += 1;
    }
  }
  /** @type {PenError[]} */
  const errors = [];
  if (other > 0) {
    errors.push({
      code: 'pen.tip-not-a-dot',
      path: '/pen/tip',
      message: 'The tip layer must contain only one red dot.',
    });
  }
  if (redCount === 0) {
    errors.push({
      code: 'pen.tip-missing',
      path: '/pen/tip',
      message: 'No tip dot: the tip layer has no red dot.',
    });
    return { anchor: null, pixels: 0, errors };
  }
  const seen = new Uint8Array(n);
  /** @type {{ n: number, sx: number, sy: number }[]} */
  const components = [];
  for (let start = 0; start < n; start += 1) {
    if (!red[start] || seen[start]) continue;
    /** @type {number[]} */
    const stack = [start];
    seen[start] = 1;
    let count = 0;
    let sx = 0;
    let sy = 0;
    while (stack.length > 0) {
      const i = /** @type {number} */ (stack.pop());
      const x = i % width;
      const y = (i - x) / width;
      count += 1;
      sx += x;
      sy += y;
      if (x > 0 && red[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x + 1 < width && red[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && red[i - width] && !seen[i - width]) { seen[i - width] = 1; stack.push(i - width); }
      if (y + 1 < height && red[i + width] && !seen[i + width]) { seen[i + width] = 1; stack.push(i + width); }
    }
    components.push({ n: count, sx, sy });
  }
  if (components.length !== 1) {
    errors.push({
      code: 'pen.tip-ambiguous',
      path: '/pen/tip',
      message: `Two tip dots: the tip layer has ${components.length} red dots, and it needs exactly one.`,
    });
    return { anchor: null, pixels: redCount, errors };
  }
  const only = components[0];
  return {
    anchor: { x: only.sx / only.n, y: only.sy / only.n },
    pixels: redCount,
    errors,
  };
}

/**
 * @param {number} r @param {number} g @param {number} b
 */
function isRed(r, g, b) {
  return r >= 200 && g <= 80 && b <= 80;
}

/**
 * @param {Rgba} arm
 * @returns {{ ok: true, transparentShare: number } | { ok: false, transparentShare: number, error: PenError }}
 */
function transparentBackground(arm) {
  const { width, height, data } = arm;
  const n = width * height;
  let clear = 0;
  for (let i = 0; i < n; i += 1) {
    if (data[i * 4 + 3] === 0) clear += 1;
  }
  const corners = [0, width - 1, (height - 1) * width, (height - 1) * width + (width - 1)];
  const cornerOpaque = corners.some((i) => data[i * 4 + 3] >= HAND_OPAQUE_ALPHA);
  const transparentShare = clear / n;
  if (cornerOpaque || transparentShare < 0.5) {
    return {
      ok: false,
      transparentShare,
      error: {
        code: 'pen.background-opaque',
        path: '/pen/background',
        message: 'Opaque background: the hand needs a transparent background.',
      },
    };
  }
  return { ok: true, transparentShare };
}

/**
 * Opaque near-white pixels that touch a fully transparent neighbor, outside the marker zone.
 * @param {Rgba} arm
 * @param {number} tipX
 * @param {number} tipY
 */
function countFringe(arm, tipX, tipY) {
  const { width, height, data } = arm;
  const zone = HAND_MARKER_ZONE_PX * HAND_MARKER_ZONE_PX;
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = (y * width + x) * 4;
      const a = data[p + 3];
      if (a < HAND_OPAQUE_ALPHA) continue;
      if (data[p] < HAND_FRINGE_CHANNEL || data[p + 1] < HAND_FRINGE_CHANNEL || data[p + 2] < HAND_FRINGE_CHANNEL) continue;
      const dx = x - tipX;
      const dy = y - tipY;
      if (dx * dx + dy * dy <= zone) continue;
      let touchesClear = false;
      for (let yy = -1; yy <= 1 && !touchesClear; yy += 1) {
        for (let xx = -1; xx <= 1; xx += 1) {
          if (xx === 0 && yy === 0) continue;
          const nx = x + xx;
          const ny = y + yy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          if (data[(ny * width + nx) * 4 + 3] === 0) touchesClear = true;
        }
      }
      if (touchesClear) count += 1;
    }
  }
  return count;
}

/**
 * @param {Rgba} arm
 * @param {number} tipX
 * @param {number} tipY
 */
function opaqueExtent(arm, tipX, tipY) {
  const { width, height, data } = arm;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] < HAND_OPAQUE_ALPHA) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return { above: 0, below: 0, right: 0 };
  return {
    above: tipY - minY,
    below: maxY - tipY,
    right: maxX - tipX,
  };
}

/**
 * Median visible vertical span with the tip on each row of the 1080p frame.
 * The arm is clipped by the frame, so the height depends on where the tip sits.
 * @param {number} abovePx master pixels of opaque art above the tip
 * @param {number} belowPx master pixels of opaque art below the tip
 * @param {number} scale
 */
function medianHeightShareOf(abovePx, belowPx, scale) {
  const dyMin = -abovePx * scale;
  const dyMax = belowPx * scale;
  /** @type {number[]} */
  const heights = new Array(HAND_FRAME_HEIGHT);
  for (let cy = 0; cy < HAND_FRAME_HEIGHT; cy += 1) {
    const top = Math.max(0, cy + dyMin);
    const bot = Math.min(HAND_FRAME_HEIGHT - 1, cy + dyMax);
    heights[cy] = bot >= top ? bot - top + 1 : 0;
  }
  heights.sort((a, b) => a - b);
  const mid = HAND_FRAME_HEIGHT / 2;
  const median = (heights[mid - 1] + heights[mid]) / 2;
  return median / HAND_FRAME_HEIGHT;
}

/** @param {Rgba} image */
function maxAlpha(image) {
  let max = 0;
  for (let i = 3; i < image.data.length; i += 4) {
    if (image.data[i] > max) max = image.data[i];
  }
  return max;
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

/** @param {string} name */
function duplicate(name) {
  return {
    code: 'pen.unsupported',
    path: '/pen',
    message: `More than one layer matches "${name}". A hand PSD needs one hand, one tip, and at most one shadow.`,
  };
}

/** @param {PenError[]} errors */
function failed(errors) {
  return /** @type {{ ok: false, errors: PenError[] }} */ ({ ok: false, errors });
}
