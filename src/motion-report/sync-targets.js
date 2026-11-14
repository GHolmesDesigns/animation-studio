// @ts-check
// Approved object-start frames for the Week 1 excerpt (C050).
// Human-readable copy: docs/pilot/sync-targets.md. The owner approves the
// table once in the pull request. Values here are what the report scores.

import { OBJECT_START_GATE_FRAMES } from './targets.js';

/**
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
 * @param {string} sceneId
 * @returns {readonly SyncTarget[]}
 */
export function syncTargetsForScene(sceneId) {
  return SYNC_TARGETS_BY_SCENE[sceneId] ?? [];
}
