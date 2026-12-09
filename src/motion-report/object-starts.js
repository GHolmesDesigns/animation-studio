// @ts-check
// Per-object reveal starts from video frames and gap scoring vs targets.

import { buildHandMask, handGeometry } from './skin.js';
import { pixelRevealed } from './object-pixels.js';
import {
  FPS,
  OBJECT_HAND_MARGIN_PX,
  OBJECT_MIN_MEASURED_PIXELS,
  OBJECT_START_GATE_FRAMES,
  OBJECT_START_SHARE,
} from './targets.js';

/**
 * @typedef {{
 *   layerId: string,
 *   name: string,
 *   pixels: number[],
 *   measuredPixelCount: number,
 * }} ObjectPixelSet
 *
 * @typedef {{
 *   layerId: string,
 *   name: string,
 *   measuredPixelCount: number,
 *   tooSmall: boolean,
 *   startFrame: number | null,
 *   halfFrame: number | null,
 *   doneFrame: number | null,
 *   finalShare: number,
 * }} ObjectVideoStart
 *
 * @typedef {'pass' | 'fail' | 'na'} ObjectStartResult
 *
 * `reason: 'pen-wait'` (result `na`) marks a drawn object that waited for the
 * pen at its word. It is graded neither pass nor fail and is listed in the
 * scene's `penWaits` (decision 0045).
 *
 * One row per measured object. Two comparisons sit side by side and are never
 * mixed (decision 0041, option 1B):
 *  - Gated: `videoStartFrame` against `wordStartFrame` (the selected word's
 *    start, the target frame). `wordDriftFrames` is the signed difference.
 *  - Reference only: `videoStartFrame` against `approvedStartFrame`.
 *    `approvedDriftFrames` is shown for every row and never sets `result`.
 * Drifts are video minus target, so a positive value is a late start.
 *
 * @typedef {{
 *   layerId: string,
 *   name: string,
 *   selectedWord: { index: number, text: string } | null,
 *   wordStartFrame: number | null,
 *   videoStartFrame: number | null,
 *   timelineStartFrame: number | null,
 *   wordDriftFrames: number | null,
 *   approvedStartFrame: number | null,
 *   approvedDriftFrames: number | null,
 *   result: ObjectStartResult,
 *   reason: string,
 *   note?: string,
 *   tooSmall?: boolean,
 *   gated: boolean,
 * }} ObjectStartRow
 */

/**
 * Accumulate per-object reveal shares for one analysis frame.
 * @param {Uint8Array | Buffer} frameRgb
 * @param {Uint8Array | Buffer} refRgb
 * @param {number} width
 * @param {number} height
 * @param {ReadonlyArray<ObjectPixelSet>} sets
 * @param {Uint8Array} handMask
 * @returns {number[]} reveal share 0–1 per set (NaN when no measurable pixels)
 */
export function frameObjectShares(frameRgb, refRgb, width, height, sets, handMask) {
  return sets.map((set) => {
    let seen = 0;
    let hit = 0;
    for (const gi of set.pixels) {
      if (handMask[gi]) continue;
      seen += 1;
      const p = gi * 3;
      if (pixelRevealed(frameRgb, p, refRgb, p)) hit += 1;
    }
    return seen > 0 ? hit / seen : Number.NaN;
  });
}

/**
 * Replace each sample with the min of itself and the next four frames so brief
 * compression spikes cannot lock the 5% start.
 * @param {ReadonlyArray<number>} curve
 * @param {number} [span]
 * @returns {number[]}
 */
export function sustainRevealCurve(curve, span = 5) {
  const out = curve.map((v) => (Number.isFinite(v) ? v : 0));
  for (let i = 0; i < out.length; i += 1) {
    let min = out[i];
    for (let k = 1; k < span; k += 1) {
      const v = i + k < out.length ? out[i + k] : min;
      if (v < min) min = v;
    }
    out[i] = min;
  }
  return out;
}

/**
 * 5%/50%/90% frames from a reveal curve. Half and done use a forward cumulative
 * max. Start walks back from half on the sustained curve so an early spike that
 * never reaches half cannot set the onset.
 *
 * @param {ReadonlyArray<number>} raw
 * @param {number} peak
 * @returns {{ start: number | null, half: number | null, done: number | null }}
 */
export function onsetFramesFromCurve(raw, peak) {
  if (peak <= 0) return { start: null, half: null, done: null };
  const sustained = sustainRevealCurve(raw);
  let run = 0;
  let half = null;
  let done = null;
  for (let i = 0; i < raw.length; i += 1) {
    const v = Number.isFinite(raw[i]) ? raw[i] : 0;
    run = Math.max(run, v);
    const rel = run / peak;
    if (half === null && rel >= 0.5) half = i;
    if (done === null && rel >= 0.9) done = i;
  }
  if (half === null) return { start: null, half: null, done };
  const thr = OBJECT_START_SHARE * peak;
  let start = half;
  while (start > 0 && sustained[start - 1] >= thr) start -= 1;
  // If the sustained walk never rose above the threshold, fall back to forward
  // cumulative max on the sustained curve.
  if (sustained[start] < thr) {
    let sRun = 0;
    start = null;
    for (let i = 0; i < sustained.length; i += 1) {
      sRun = Math.max(sRun, sustained[i]);
      if (sRun >= thr) {
        start = i;
        break;
      }
    }
  }
  return { start, half, done };
}

/**
 * Turn per-frame reveal shares into 5% / 50% / 90% absolute start frames.
 * Shares are scene-local in `curves`; `measureStartFrame` converts to absolute.
 *
 * @param {ReadonlyArray<ObjectPixelSet>} sets
 * @param {ReadonlyArray<ReadonlyArray<number>>} curves
 * @param {number} measureStartFrame
 * @param {{ minPixels?: number }} [opts]
 * @returns {ObjectVideoStart[]}
 */
export function summarizeObjectCurves(sets, curves, measureStartFrame, opts = {}) {
  const minPixels = opts.minPixels ?? OBJECT_MIN_MEASURED_PIXELS;
  return sets.map((set, li) => {
    const raw = curves[li] ?? [];
    let peak = 0;
    for (const v of raw) {
      if (Number.isFinite(v) && v > peak) peak = v;
    }
    if (set.measuredPixelCount < minPixels) {
      return {
        layerId: set.layerId,
        name: set.name,
        measuredPixelCount: set.measuredPixelCount,
        tooSmall: true,
        startFrame: null,
        halfFrame: null,
        doneFrame: null,
        finalShare: peak,
      };
    }
    const { start, half, done } = onsetFramesFromCurve(raw, peak);
    const abs = (f) => (f === null ? null : f + measureStartFrame);
    return {
      layerId: set.layerId,
      name: set.name,
      measuredPixelCount: set.measuredPixelCount,
      tooSmall: false,
      startFrame: abs(start),
      halfFrame: abs(half),
      doneFrame: abs(done),
      finalShare: peak,
    };
  });
}

/**
 * Build a hand mask for object-start analysis.
 *
 * Hand-coloured pixels are hidden only in a frame that contains a hand-sized
 * area, using the size test the hand measures use (`handGeometry`,
 * HAND_MIN_AREA_SHARE). A frame with no hand returns an empty mask: pale
 * yellow edge pixels of a small drawing are skin-coloured, and their margin
 * would otherwise hide the whole drawing (decision 0087). A frame with a hand
 * is masked exactly as before.
 * @param {Uint8Array | Buffer} rgb
 * @param {number} width
 * @param {number} height
 */
export function objectHandMask(rgb, width, height) {
  const core = buildHandMask(rgb, width, height, 0);
  if (handGeometry(core, width, height) === null) return new Uint8Array(width * height);
  return buildHandMask(rgb, width, height, OBJECT_HAND_MARGIN_PX);
}

/**
 * Score each measured object (decision 0041, option 1B).
 *
 * A gated object passes when its actual start is within `gateFrames` of the
 * start of its selected word. Drift from the approved visual start is carried
 * on every row as a separate measure and never decides the result.
 *
 * A gated object with no selected word, or with more than one, fails with a
 * diagnostic. The approved start is not used in its place.
 *
 * A drawn object that waited for the pen (`penBusy` says the pen was drawing
 * another object at its word) is not graded against the gate: `result: 'na'`,
 * `reason: 'pen-wait'`, drift still shown (decision 0045). Wipes, fades and
 * pops take no pen turn and are absent from `penBusy`, so they grade as before.
 *
 * `wholeVideo` (decision 0052) does not read `targets`. Every object with a
 * word anchor is gated against that word. An object with no word reads
 * "not tied to a word" and is not graded. Approved starts stay unset. Omit
 * `wholeVideo` and `targets` decides who is gated, as before.
 *
 * @param {ReadonlyArray<ObjectVideoStart>} videoStarts
 * @param {ReadonlyArray<{
 *   layerId?: string,
 *   name: string,
 *   approvedStartFrame: number | null,
 *   gated: boolean,
 *   ungatedReason?: string,
 * }>} targets
 * @param {ReadonlyArray<{ layerId: string, name: string, startFrame: number }> | null} timelineObjects
 * @param {{
 *   sceneNarrationStart: number,
 *   gateFrames?: number,
 *   wordAnchors?: ReadonlyArray<import('./word-anchors.js').WordAnchor> | null,
 *   wordAnchorsUnavailable?: string,
 *   penBusy?: ReadonlyMap<string, import('./pen-waits.js').PenBusyAtWord> | null,
 *   wholeVideo?: boolean,
 * }} opts `wordAnchors` are matched to objects by layer id. When it is null or
 *   omitted, every gated object is missing its word; `wordAnchorsUnavailable`
 *   says why (for example, no project was supplied). `penBusy`, by layer id, is
 *   the pen-busy test's answer for each drawn anchored object. Null or omitted
 *   means the test did not run and no object is exempted.
 * @returns {ObjectStartRow[]}
 */
export function scoreObjectStarts(videoStarts, targets, timelineObjects, opts) {
  const gateFrames = opts.gateFrames ?? OBJECT_START_GATE_FRAMES;
  const wholeVideo = opts.wholeVideo === true;
  const timelineByName = new Map(
    (timelineObjects ?? []).map((o) => [o.name, o]),
  );
  const timelineById = new Map(
    (timelineObjects ?? []).map((o) => [o.layerId, o]),
  );
  const targetByName = new Map(targets.map((t) => [t.name, t]));

  /** @type {ObjectStartRow[]} */
  const rows = [];
  for (const video of videoStarts) {
    // A whole video does not consult the excerpt table (decision 0052).
    const target = wholeVideo ? undefined : targetByName.get(video.name);
    const timeline = timelineById.get(video.layerId) ?? timelineByName.get(video.name);
    const timelineAbs = timeline
      ? opts.sceneNarrationStart + timeline.startFrame
      : null;
    const approved = target?.approvedStartFrame ?? null;
    const videoStart = video.tooSmall ? null : video.startFrame;
    const approvedDrift = videoStart !== null && approved !== null
      ? videoStart - approved
      : null;

    /** @type {ObjectStartRow} */
    const row = {
      layerId: video.layerId,
      name: video.name,
      selectedWord: null,
      wordStartFrame: null,
      videoStartFrame: videoStart,
      timelineStartFrame: timelineAbs,
      wordDriftFrames: null,
      approvedStartFrame: approved,
      approvedDriftFrames: approvedDrift,
      result: 'na',
      reason: 'not-gated',
      tooSmall: video.tooSmall === true,
      gated: false,
    };

    if (video.tooSmall) {
      rows.push({
        ...row,
        reason: 'too-small',
        note: target?.ungatedReason ?? 'too small to measure',
      });
      continue;
    }

    if (!wholeVideo && target?.gated !== true) {
      rows.push({
        ...row,
        reason: target ? 'not-gated' : 'no-sync-target',
        note: target?.ungatedReason ?? (target ? 'not gated' : 'no sync target'),
      });
      continue;
    }

    if (wholeVideo && !hasWordTie(video, opts.wordAnchors)) {
      rows.push({
        ...row,
        result: 'na',
        reason: 'not-tied',
        note: 'not tied to a word',
      });
      continue;
    }

    row.gated = true;
    const found = findWordAnchor(video, opts.wordAnchors, opts.wordAnchorsUnavailable);
    if (!found.ok) {
      rows.push({
        ...row, result: 'fail', reason: found.reason, note: found.message,
      });
      continue;
    }

    const { anchor } = found;
    const wordStart = /** @type {number} */ (anchor.startFrame);
    row.selectedWord = { index: anchor.wordIndex, text: /** @type {string} */ (anchor.text) };
    row.wordStartFrame = wordStart;

    if (videoStart === null) {
      rows.push({
        ...row, result: 'fail', reason: 'video-start.missing', note: 'no video start',
      });
      continue;
    }

    const drift = videoStart - wordStart;
    row.wordDriftFrames = drift;

    // Decision 0045: a drawn object whose word arrived while the pen was
    // drawing another object waited for the pen. It is listed, not graded, so
    // the 15-frame comparison is skipped however long the wait. Only this
    // comparison is waived; a missing word or start failed above.
    const busy = opts.penBusy?.get(video.layerId);
    if (busy && busy.busy && busy.wordIndex === anchor.wordIndex) {
      const seconds = (Math.abs(drift) / FPS).toFixed(1);
      const heldBy = busy.heldBy ? `held by ${busy.heldBy.name}` : 'held by the object before it';
      const same = busy.drawingAtWord?.layerId === busy.heldBy?.layerId;
      const at = busy.drawingAtWord && !same ? `, ${busy.drawingAtWord.name} drawing at the word` : '';
      rows.push({
        ...row,
        result: 'na',
        reason: 'pen-wait',
        note: `waited for the pen, ${heldBy}${at}; started ${signedFrames(drift)} frames (${seconds} s) from the start of "${anchor.text}" (frame ${wordStart}); not graded (decision 0045)`,
      });
      continue;
    }

    if (Math.abs(drift) <= gateFrames) {
      rows.push({ ...row, result: 'pass', reason: 'within-gate' });
      continue;
    }
    const seconds = (Math.abs(drift) / FPS).toFixed(1);
    const lag = drift > 0
      ? `late by ${drift} frames (${seconds} s)`
      : `early by ${-drift} frames (${seconds} s)`;
    rows.push({
      ...row,
      result: 'fail',
      reason: drift > 0 ? 'late' : 'early',
      note: `${lag} against the start of "${anchor.text}" (frame ${wordStart})`,
    });
  }

  // Stable order: by video start, then name.
  rows.sort((a, b) => {
    const af = a.videoStartFrame ?? a.timelineStartFrame ?? 1e9;
    const bf = b.videoStartFrame ?? b.timelineStartFrame ?? 1e9;
    if (af !== bf) return af - bf;
    return a.name.localeCompare(b.name) || a.layerId.localeCompare(b.layerId);
  });
  return rows;
}

/**
 * Whether the object has a word anchor at all. A whole video gates those
 * objects and reads every other object as not tied to a word (decision 0052).
 * A tie that does not resolve to one word still fails later; this only
 * separates "no word" from "a word the report cannot use".
 *
 * @param {ObjectVideoStart} video
 * @param {ReadonlyArray<import('./word-anchors.js').WordAnchor> | null | undefined} anchors
 */
function hasWordTie(video, anchors) {
  if (!anchors) return false;
  return anchors.some((anchor) => anchor.layerId === video.layerId);
}

/** @param {number} frames A frame count with its sign: +35, -8, 0. */
function signedFrames(frames) {
  return frames > 0 ? `+${frames}` : String(frames);
}

/**
 * The one selected word for a gated object, or the reason there is none.
 * Missing and ambiguous are both failures; neither falls back to the
 * approved start.
 *
 * @param {ObjectVideoStart} video
 * @param {ReadonlyArray<import('./word-anchors.js').WordAnchor> | null | undefined} anchors
 * @param {string | undefined} unavailable
 * @returns {{ ok: true, anchor: import('./word-anchors.js').WordAnchor }
 *   | { ok: false, reason: string, message: string }}
 */
function findWordAnchor(video, anchors, unavailable) {
  const noSubstitute = 'The approved start is not used in its place.';
  if (!anchors) {
    return {
      ok: false,
      reason: 'word-anchor.missing',
      message: `no selected word for "${video.name}": ${unavailable ?? 'no word anchors were supplied'}. ${noSubstitute}`,
    };
  }
  const mine = anchors.filter((a) => a.layerId === video.layerId);
  const byWord = new Map(mine.map((a) => [a.wordIndex, a]));
  if (byWord.size === 0) {
    return {
      ok: false,
      reason: 'word-anchor.missing',
      message: `no selected word for "${video.name}": the object has no word anchor. ${noSubstitute}`,
    };
  }
  if (byWord.size > 1) {
    const named = [...byWord.values()]
      .sort((a, b) => a.wordIndex - b.wordIndex)
      .map((a) => `word ${a.wordIndex}${a.text === null ? '' : ` "${a.text}"`}`)
      .join(', ');
    return {
      ok: false,
      reason: 'word-anchor.ambiguous',
      message: `ambiguous selected word for "${video.name}": it is anchored to ${named}. ${noSubstitute}`,
    };
  }
  const [anchor] = byWord.values();
  if (anchor.text === null || !Number.isInteger(anchor.startFrame)) {
    return {
      ok: false,
      reason: 'word-anchor.missing',
      message: `no selected word for "${video.name}": its anchor points at word ${anchor.wordIndex}, which has no start frame. ${noSubstitute}`,
    };
  }
  return { ok: true, anchor };
}

/**
 * Latest absolute start among measured (not too-small) objects.
 * @param {ReadonlyArray<ObjectStartRow>} rows
 * @returns {number | null}
 */
export function latestObjectStartFrame(rows) {
  let latest = null;
  for (const row of rows) {
    if (row.tooSmall) continue;
    const f = row.videoStartFrame;
    if (f === null || f === undefined) continue;
    if (latest === null || f > latest) latest = f;
  }
  return latest;
}
