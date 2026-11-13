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
const HEIGHT = TIP_Y + ARM_BELOW + 16;

/**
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
export function buildSyntheticHand() {
  const arm = new Uint8Array(WIDTH * HEIGHT * 4);
  const tipLayer = new Uint8Array(WIDTH * HEIGHT * 4);
  const shadow = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let y = TIP_Y; y <= TIP_Y + ARM_BELOW; y += 1) {
    for (let x = 16; x <= 24; x += 1) paint(arm, x, y, 190, 150, 120, 255);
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
  for (let y = TIP_Y; y <= TIP_Y + ARM_BELOW; y += 1) {
    for (let x = 22; x <= 30; x += 1) paint(shadow, x, y, 40, 40, 40, 70);
  }
  return {
    id: SYNTHETIC_HAND_ID,
    width: WIDTH,
    height: HEIGHT,
    tip: { x: TIP_X, y: TIP_Y },
    arm,
    tipLayer,
    shadow,
  };
}

/**
 * Write the PNG trio. Returns the arm path, which loadPenAsset accepts.
 * @param {string} directory
 */
export function writeSyntheticHand(directory) {
  const hand = buildSyntheticHand();
  const armPath = join(directory, `${hand.id}-arm.png`);
  writeFileSync(armPath, encodePng(hand.arm, hand.width, hand.height));
  writeFileSync(join(directory, `${hand.id}-tip.png`), encodePng(hand.tipLayer, hand.width, hand.height));
  writeFileSync(join(directory, `${hand.id}-shadow.png`), encodePng(hand.shadow, hand.width, hand.height));
  return { ...hand, armPath };
}

/**
 * @param {Uint8Array} pixels
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @param {number} a
 */
function paint(pixels, x, y, r, g, b, a) {
  const i = (y * WIDTH + x) * 4;
  pixels[i] = r;
  pixels[i + 1] = g;
  pixels[i + 2] = b;
  pixels[i + 3] = a;
}
