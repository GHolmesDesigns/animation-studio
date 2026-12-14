// @ts-check
// Original synthetic hand for tests. Not a photograph and not production art.
// A narrow arm on a transparent canvas, a single red tip dot, and a soft shadow.
// Built long enough that, at the 1/2 render scale, the arm reaches the bottom of
// a 1920×1080 frame from the top-left corner and the median height stays in range.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodePng } from './png-encode.js';

export const SYNTHETIC_HAND_ID = 'synthetic-hand';

/** Marker-tip color painted on the arm so a test can find the tip in a frame. */
export const SYNTHETIC_NIB = Object.freeze({ r: 255, g: 0, b: 128 });

const TIP_X = 20;
const TIP_Y = 16;
const ARM_BELOW = 2200;
const WIDTH = 48;

/**
 * @typedef {{ below?: number, right?: number }} SyntheticReach
 *   master pixels of arm below the tip, and, when set, to the right of it
 */

/**
 * @param {SyntheticReach} [reach] the default arm reaches far enough for 16:9
 * @returns {{
 *   id: string,
 *   width: number,
 *   height: number,
 *   tip: { x: number, y: number },
 *   arm: Uint8Array,
 *   tipLayer: Uint8Array,
 *   shadow: Uint8Array,
 * }}
 */
export function buildSyntheticHand(reach = {}) {
  const below = reach.below ?? ARM_BELOW;
  const width = reach.right === undefined ? WIDTH : Math.max(WIDTH, TIP_X + reach.right + 12);
  const height = TIP_Y + below + 16;
  const arm = new Uint8Array(width * height * 4);
  const tipLayer = new Uint8Array(width * height * 4);
  const shadow = new Uint8Array(width * height * 4);
  const paint = (pixels, x, y, r, g, b, a) => {
    pixels.set([r, g, b, a], (y * width + x) * 4);
  };
  for (let y = TIP_Y; y <= TIP_Y + below; y += 1) {
    for (let x = 16; x <= 24; x += 1) paint(arm, x, y, 190, 150, 120, 255);
  }
  if (reach.right !== undefined) {
    // A forearm running off to the right, below the hand.
    for (let y = TIP_Y + 40; y <= TIP_Y + 48; y += 1) {
      for (let x = 24; x <= TIP_X + reach.right; x += 1) paint(arm, x, y, 190, 150, 120, 255);
    }
  }
  for (let y = TIP_Y; y <= TIP_Y + 70; y += 1) {
    for (let x = 10; x <= 36; x += 1) paint(arm, x, y, 190, 150, 120, 255);
  }
  for (let y = TIP_Y - 2; y <= TIP_Y + 2; y += 1) {
    for (let x = TIP_X - 2; x <= TIP_X + 2; x += 1) {
      paint(arm, x, y, SYNTHETIC_NIB.r, SYNTHETIC_NIB.g, SYNTHETIC_NIB.b, 255);
      paint(tipLayer, x, y, 230, 0, 0, 255);
    }
  }
  for (let y = TIP_Y; y <= TIP_Y + below; y += 1) {
    for (let x = 22; x <= 30; x += 1) paint(shadow, x, y, 40, 40, 40, 70);
  }
  return {
    id: SYNTHETIC_HAND_ID,
    width,
    height,
    tip: { x: TIP_X, y: TIP_Y },
    arm,
    tipLayer,
    shadow,
  };
}

/**
 * Write the PNG trio. Returns the arm path, which loadPenAsset accepts.
 * @param {string} directory
 * @param {SyntheticReach} [reach]
 */
export function writeSyntheticHand(directory, reach) {
  const hand = buildSyntheticHand(reach);
  const armPath = join(directory, `${hand.id}-arm.png`);
  writeFileSync(armPath, encodePng(hand.arm, hand.width, hand.height));
  writeFileSync(join(directory, `${hand.id}-tip.png`), encodePng(hand.tipLayer, hand.width, hand.height));
  writeFileSync(join(directory, `${hand.id}-shadow.png`), encodePng(hand.shadow, hand.width, hand.height));
  return { ...hand, armPath };
}
