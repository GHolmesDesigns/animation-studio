// @ts-check
// The frame sizes a project can have (decision 0100). A project has one of
// these, chosen when it is created. studio/frame-size.js repeats the list for
// the page, and a test holds the two to each other.

/** @typedef {{ width: number, height: number }} FrameSize */

/** @type {ReadonlyArray<Readonly<FrameSize & { label: string }>>} */
export const FRAME_SIZES = Object.freeze([
  Object.freeze({ label: 'Presentation (16:9)', width: 1920, height: 1080 }),
  Object.freeze({ label: 'Instagram Story (9:16)', width: 1080, height: 1920 }),
  Object.freeze({ label: 'Instagram Post (4:5)', width: 1080, height: 1350 }),
  Object.freeze({ label: 'Instagram Feed (5:4)', width: 1350, height: 1080 }),
  Object.freeze({ label: 'Square (1:1)', width: 1080, height: 1080 }),
]);

/** 16:9. New projects start here, and older projects migrate to it. */
export const DEFAULT_FRAME_SIZE = Object.freeze({ width: 1920, height: 1080 });

/**
 * True for an object holding one of the five width and height pairs and nothing else.
 * @param {unknown} value
 * @returns {value is FrameSize}
 */
export function isFrameSize(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  if (Object.keys(value).some((key) => key !== 'width' && key !== 'height')) return false;
  const { width, height } = /** @type {Record<string, unknown>} */ (value);
  return FRAME_SIZES.some((size) => size.width === width && size.height === height);
}

/** "1920×1080, 1080×1920, …" for refusal messages. */
export function frameSizeChoices() {
  return FRAME_SIZES.map((size) => `${size.width}×${size.height}`).join(', ');
}
