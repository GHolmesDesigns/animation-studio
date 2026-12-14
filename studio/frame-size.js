// @ts-check
// The project's frame size on the page (decision 0100). The page cannot import
// from src/, so the list repeats src/scene/frame-sizes.js and a test holds the
// two to each other.

/** @type {ReadonlyArray<Readonly<{ label: string, width: number, height: number }>>} */
export const FRAME_SIZE_OPTIONS = Object.freeze([
  Object.freeze({ label: 'Presentation (16:9)', width: 1920, height: 1080 }),
  Object.freeze({ label: 'Instagram Story (9:16)', width: 1080, height: 1920 }),
  Object.freeze({ label: 'Instagram Post (4:5)', width: 1080, height: 1350 }),
  Object.freeze({ label: 'Instagram Feed (5:4)', width: 1350, height: 1080 }),
  Object.freeze({ label: 'Square (1:1)', width: 1080, height: 1080 }),
]);

/**
 * The value of one choice in the New project dialog, for example "1080x1920".
 * @param {{ width: number, height: number }} size
 */
export function frameSizeValue(size) {
  return `${size.width}x${size.height}`;
}

/**
 * The size behind a dialog value. Null for anything that is not one of the five.
 * @param {unknown} value
 * @returns {{ width: number, height: number } | null}
 */
export function parseFrameSizeValue(value) {
  const found = FRAME_SIZE_OPTIONS.find((size) => frameSizeValue(size) === value);
  return found ? { width: found.width, height: found.height } : null;
}

/**
 * The size line shown while a project is open.
 * @param {{ width?: unknown, height?: unknown } | null | undefined} size
 */
export function frameSizeText(size) {
  const found = FRAME_SIZE_OPTIONS.find((item) => item.width === size?.width && item.height === size?.height);
  return found ? `${found.label}, ${found.width}×${found.height}` : 'Unknown';
}

/**
 * Give the preview styles the frame's shape, so a tall frame is narrowed until
 * all of it fits the window.
 * @param {{ style?: { setProperty: (name: string, value: string) => void } } | null | undefined} element
 * @param {{ width?: unknown, height?: unknown } | null | undefined} size
 */
export function applyFrameAspect(element, size) {
  const width = Number(size?.width);
  const height = Number(size?.height);
  if (!(width > 0) || !(height > 0)) return;
  element?.style?.setProperty('--frame-aspect', String(width / height));
}
