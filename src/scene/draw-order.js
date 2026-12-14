// @ts-check
// Object draw order from layer names (decision 0032 / C038).
//
// An artist numbers a layer by starting its name with a number and a separator:
// `01-head`, `02-torso`, `10-laptop`. The number sets when that object draws and
// has nothing to do with stacking, which stays the PSD order. A layer whose name
// does not start that way is "unnumbered" and keeps today's behaviour.

export { DRAW_NUMBER_MAX } from './handoff-schema.js';

// Up to six digits (the handoff's DRAW_NUMBER_MAX is 999999), then a separator or the end of the name. `3D-glasses` and `2nd` are
// therefore names, not numbers.
const LEADING_NUMBER = /^(\d{1,6})(?:[\s._-]|$)/;

/**
 * The draw number a layer name carries, or null when it has none.
 * @param {string} name
 * @returns {number | null}
 */
export function parseDrawNumber(name) {
  const match = LEADING_NUMBER.exec(name);
  return match ? Number(match[1]) : null;
}

/**
 * The alphabetic draw number for a layer named by exactly one ASCII letter.
 * Names such as `A-head` are intentionally not included.
 * @param {string} name
 * @returns {number | null}
 */
export function parseLetterDrawNumber(name) {
  return /^[A-Za-z]$/.test(name) ? name.toUpperCase().charCodeAt(0) - 64 : null;
}

/**
 * Layers sharing a draw number, each group with the names involved.
 * @param {ReadonlyArray<{ name: string, drawNumber?: number | null }>} layers
 * @returns {Array<{ drawNumber: number, names: string[] }>}
 */
export function findDuplicateDrawNumbers(layers) {
  /** @type {Map<number, string[]>} */
  const byNumber = new Map();
  for (const layer of layers) {
    if (typeof layer.drawNumber !== 'number') continue;
    const names = byNumber.get(layer.drawNumber) ?? [];
    names.push(layer.name);
    byNumber.set(layer.drawNumber, names);
  }
  return [...byNumber]
    .filter(([, names]) => names.length > 1)
    .map(([drawNumber, names]) => ({ drawNumber, names }));
}

/**
 * Split layers into the numbered ones, ascending by number, and the unnumbered
 * ones in the order given. Pure; does not look at stacking.
 * @template {{ drawNumber?: number | null }} T
 * @param {ReadonlyArray<T>} layers
 * @returns {{ numbered: T[], unnumbered: T[] }}
 */
export function splitByDrawNumber(layers) {
  const numbered = layers.filter((l) => typeof l.drawNumber === 'number');
  const unnumbered = layers.filter((l) => typeof l.drawNumber !== 'number');
  numbered.sort((a, b) => /** @type {number} */ (a.drawNumber) - /** @type {number} */ (b.drawNumber));
  return { numbered, unnumbered };
}

/**
 * Plain-text name used in messages: a single-letter layer keeps its upper-case
 * letter (the form the preparation reports used before names were numbered).
 * @param {string} name
 */
export function displayLayerName(name) {
  return /^[A-Za-z]$/.test(name) ? name.toUpperCase() : name;
}
