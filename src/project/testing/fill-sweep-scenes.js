// @ts-check
// Test support for card C060 (an anchored fit must not count the pen's trips
// between runs as spare time, decision 0043).
//
// C059's small scenes put the spare ticks on ink strokes. The symptom C055's
// scenes 003 and 004 show needs spare ticks that land on fill sweeps, so this
// scene has two objects that each form their own run when they are tied to two
// words, and the second object carries many short fill sweeps. With
// `sweeps: 'distant'` each sweep is a separate path far from the next one, so a
// sweep that takes one tick is a pen jump with no lift. The default `near`
// layout keeps the sweeps within one hop of each other, which C060's snapshots
// pin (C074).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { importPreparedScene } from '../../scene/index.js';
import { encodePng } from '../../scene/testing/png-encode.js';
import { remasterScene } from '../index.js';
import { lengthForTicks, pathOfLength } from './pen-wait-scenes.js';

/** Ticks the first object needs at the pace ceiling (one contour). */
export const FIRST_OBJECT_TICKS = 1000;
/** Ticks the second object's ink needs at the pace ceiling (one contour). */
export const SECOND_OBJECT_TICKS = 600;
/** Sweep lengths in px, repeated for every fill of the second object. */
const FILL_LENGTHS = [40, 50, 60, 45];
/** Number of fill sweeps on the second object. */
export const FILL_COUNT = 24;
/** Width in px of the strip each sweep stays in. */
const STRIP_PX = 300;
/** Vertical distance between two sweeps in px: wider than the fill brush. */
const FILL_SPACING_PX = 8;

/**
 * Where the pen lands on the second object after the first one, as the
 * distance the pen travels between the two runs. A hop over 150 px takes the
 * 2-frame lift floor (40 ticks); a shorter one takes 1 frame (20 ticks).
 * @typedef {'far' | 'short'} HopKind
 */
const HOP_PX = { far: 186, short: 60 };

/**
 * How the fill sweeps sit. `near` (the default, and what C060's snapshots were
 * taken with) is one back-and-forth pass: each sweep starts where the one before
 * it ended, so no move into, between or out of the sweeps is over 150 px. In
 * `distant` each sweep starts about 200 px from the last one, so every move
 * between sweeps is over 150 px and needs a lift when the sweep takes pen time
 * (C074).
 * @typedef {'near' | 'distant'} SweepKind
 */

/**
 * Two drawn objects: `lyr_first` is one ink contour, `lyr_second` is one ink
 * contour and `FILL_COUNT` fill sweeps. Tied to two different words they are
 * two runs; the lift between them is the whole difference between the two
 * counts decision 0043 describes.
 * @param {string} parent
 * @param {{ hop?: HopKind, sweeps?: SweepKind }} [options]
 * @returns {import('../../scene/import-prepared-scene.js').Scene}
 */
export function fillSweepScene(parent, options = {}) {
  const hop = options.hop ?? 'far';
  const sweeps = options.sweeps ?? 'near';
  const dir = join(parent, 'src_fill_sweeps');
  mkdirSync(join(dir, 'layers'), { recursive: true });

  const first = pathOfLength(lengthForTicks(FIRST_OBJECT_TICKS), 20);
  const firstEnd = /** @type {[number, number]} */ (first.at(-1));
  // The second object's ink starts straight below where the first one ends, so
  // the hop between the runs is exactly `HOP_PX[hop]` px.
  const secondTop = firstEnd[1] + HOP_PX[hop];
  const shiftX = firstEnd[0] - 10;
  const secondInk = pathOfLength(lengthForTicks(SECOND_OBJECT_TICKS), secondTop)
    .map(([x, y]) => /** @type {[number, number]} */ ([x + shiftX, y]));
  const secondEnd = /** @type {[number, number]} */ (secondInk.at(-1));
  const left = sweeps === 'near' ? secondEnd[0] : firstEnd[0];
  const fillTop = sweeps === 'near' ? secondEnd[1] + FILL_SPACING_PX : secondTop + 60;
  /** @type {Array<Array<[number, number]>>} */
  const fills = [];
  let cursor = left;
  for (let k = 0; k < FILL_COUNT; k += 1) {
    const length = FILL_LENGTHS[k % FILL_LENGTHS.length];
    const y = fillTop + k * FILL_SPACING_PX;
    if (sweeps === 'distant') {
      // Even sweeps hug the left edge and odd ones the right, so each sweep
      // starts far from where the one before it ended.
      fills.push(k % 2 === 0
        ? [[left, y], [left + length, y]]
        : [[left + STRIP_PX, y], [left + STRIP_PX - length, y]]);
    } else {
      const end = k % 2 === 0 ? cursor + length : cursor - length;
      fills.push([[cursor, y], [end, y]]);
      cursor = end;
    }
  }
  const width = Math.ceil(Math.max(left + STRIP_PX, 310)) + 30;
  const height = Math.ceil(fillTop + FILL_COUNT * FILL_SPACING_PX) + 30;
  const blank = new Uint8Array(width * height * 4);
  writeFileSync(join(dir, 'reference.png'), encodePng(blank, width, height));
  for (const id of ['lyr_first', 'lyr_second']) {
    writeFileSync(join(dir, 'layers', `${id}.png`), encodePng(blank, width, height));
  }

  /** @type {Array<Record<string, unknown>>} */
  const paths = [
    {
      id: 'pth_first_ink',
      layerId: 'lyr_first',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: first,
    },
    {
      id: 'pth_second_ink',
      layerId: 'lyr_second',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: secondInk,
    },
    ...fills.map((points, k) => ({
      id: `pth_second_fill_${String(k).padStart(2, '0')}`,
      layerId: 'lyr_second',
      type: 'polyline',
      pass: 'fill',
      colorRole: 'fill.card',
      points,
    })),
  ];
  const handoff = {
    schemaVersion: 1,
    sceneId: 'fixture-fill-sweeps',
    name: 'Fill sweeps in the second run',
    canvas: { width, height },
    colorRoles: { 'ink.primary': '#1F2933', 'fill.card': '#D9A441' },
    reference: { file: 'reference.png' },
    layers: [
      { id: 'lyr_first', name: '01-first', file: 'layers/lyr_first.png' },
      { id: 'lyr_second', name: '02-second', file: 'layers/lyr_second.png' },
    ],
    paths,
    drawOrder: paths.map((path) => path.id),
  };
  writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify(handoff, null, 2)}\n`);
  const imported = importPreparedScene(dir);
  if (!imported.ok) throw new Error(JSON.stringify(imported.errors));
  return remasterScene(imported.scene, 'scn_wait', 'Fill sweeps');
}
