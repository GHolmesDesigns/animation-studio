// @ts-check
// Approved object-start frames for the Week 1 excerpt (C050).
// Human-readable copy: docs/pilot/sync-targets.md. The owner approves the
// table once in the pull request.
//
// Decision 0041 (option 1B, C057): the gate compares an object's actual start
// with the start of its selected narration word. The approved starts below are
// reference data. The report shows each object's drift from them beside the
// gate and never scores against them. The selected word is read from the
// project's object anchor, not from this file.

import { OBJECT_START_GATE_FRAMES } from './targets.js';

/**
 * `approvedStartFrame` is the approved cut's start, kept for the reference
 * column. `gated` says whether the object is scored against its word start.
 *
 * @typedef {{
 *   name: string,
 *   approvedStartFrame: number | null,
 *   gated: boolean,
 *   ungatedReason?: string,
 * }} SyncTarget
 */

/** @type {Readonly<Record<string, readonly SyncTarget[]>>} */
export const SYNC_TARGETS_BY_SCENE = Object.freeze({
  '003': Object.freeze([
    Object.freeze({
      name: '06-screen-windows',
      approvedStartFrame: 42,
      gated: false,
      ungatedReason: 'Approved cut draws this before the head; Wave 3 character-first keeps precedence (decision 0032).',
    }),
    Object.freeze({ name: '02-head', approvedStartFrame: 104, gated: true }),
    Object.freeze({ name: '04-torso', approvedStartFrame: 115, gated: true }),
    Object.freeze({ name: '10-chair-desk', approvedStartFrame: 117, gated: true }),
    Object.freeze({ name: '07-laptop', approvedStartFrame: 122, gated: true }),
    Object.freeze({ name: '05-arms-hands', approvedStartFrame: 160, gated: true }),
    Object.freeze({ name: '20-shelf-plant-mug', approvedStartFrame: 200, gated: true }),
    Object.freeze({
      name: '30-whiteboard',
      approvedStartFrame: null,
      gated: false,
      ungatedReason: 'Too small to measure after the edge band (under the minimum measured-pixel count).',
    }),
  ]),
  '004': Object.freeze([
    Object.freeze({ name: '01-head', approvedStartFrame: 395, gated: true }),
    Object.freeze({ name: '02-arm-mug', approvedStartFrame: 408, gated: true }),
    Object.freeze({ name: '03-torso', approvedStartFrame: 410, gated: true }),
    Object.freeze({ name: '04-legs', approvedStartFrame: 432, gated: true }),
    Object.freeze({ name: '10-chair-desk-laptop', approvedStartFrame: 457, gated: true }),
    Object.freeze({ name: '31-window-plant-stack', approvedStartFrame: 524, gated: true }),
    Object.freeze({ name: '30-calendar-plant-files', approvedStartFrame: 589, gated: true }),
    Object.freeze({ name: '20-whiteboard', approvedStartFrame: 673, gated: true }),
  ]),
  '005': Object.freeze([
    Object.freeze({ name: '01-head', approvedStartFrame: 720, gated: true }),
    Object.freeze({ name: '02-arms-mug', approvedStartFrame: 720, gated: true }),
    Object.freeze({ name: '10-chair', approvedStartFrame: 722, gated: true }),
    Object.freeze({ name: '03-torso', approvedStartFrame: 723, gated: true }),
    Object.freeze({ name: '11-laptop', approvedStartFrame: 726, gated: true }),
    Object.freeze({ name: '12-desk', approvedStartFrame: 730, gated: true }),
    Object.freeze({ name: '13-desk-cards', approvedStartFrame: 732, gated: true }),
    Object.freeze({ name: '20-window-stacks', approvedStartFrame: 766, gated: true }),
    Object.freeze({ name: '30-calendar-plant-files', approvedStartFrame: 808, gated: true }),
    Object.freeze({ name: '40-whiteboard', approvedStartFrame: 854, gated: true }),
  ]),
  // Synthetic fixture scene for the two-object late-start acceptance case.
  scene: Object.freeze([
    Object.freeze({ name: 'Character', approvedStartFrame: 10, gated: true }),
    Object.freeze({ name: 'Prop', approvedStartFrame: 35, gated: true }),
  ]),
});

export const SYNC_GATE_FRAMES = OBJECT_START_GATE_FRAMES;

/**
 * How object starts are scored, written into every report that scores them so
 * the two comparisons cannot be read as one. `gateFrames` is the tolerance on
 * `gate.compares`; `reference.compares` has no tolerance and never decides a
 * result.
 */
export const SYNC_POLICY = Object.freeze({
  decision: '0041',
  gate: Object.freeze({
    compares: 'video start vs selected word start',
    gateFrames: SYNC_GATE_FRAMES,
    driftField: 'wordDriftFrames',
  }),
  reference: Object.freeze({
    compares: 'video start vs approved visual start',
    gated: false,
    driftField: 'approvedDriftFrames',
  }),
});

/**
 * How a `--whole-video` run scores object starts (decision 0052). The gate is
 * decision 0041's 15-frame comparison with the selected word. The excerpt
 * table is not used, so there is no approved-start reference comparison.
 */
export const WHOLE_VIDEO_SYNC_POLICY = Object.freeze({
  decision: '0041',
  gate: SYNC_POLICY.gate,
  excerptTable: 'not used',
});

/**
 * @param {string} sceneId
 * @returns {readonly SyncTarget[]}
 */
export function syncTargetsForScene(sceneId) {
  return SYNC_TARGETS_BY_SCENE[sceneId] ?? [];
}
