// @ts-check
// Original synthetic sheet for line art with a large solid-black area (C042).
// Thin outlines sit clear of one solid rectangle that covers more than 35% of
// the sheet. No studio or client artwork.

export const SOLID_LINE_ART_SIZE = Object.freeze({ width: 200, height: 160 });

/** Inclusive pixel bounds. The solid is 110×110, which is 37.8% of the sheet. */
export const SOLID_LINE_ART_SOLID = Object.freeze({ x0: 80, y0: 25, x1: 189, y1: 134 });

const INK = [20, 20, 20, 255];
const SOLID = [0, 0, 0, 255];

/**
 * @param {Uint8Array} pixels
 * @param {number} width
 * @param {number} x
 * @param {number} y
 * @param {number[]} rgba
 */
function put(pixels, width, x, y, rgba) {
  const i = (y * width + x) * 4;
  pixels[i] = rgba[0];
  pixels[i + 1] = rgba[1];
  pixels[i + 2] = rgba[2];
  pixels[i + 3] = rgba[3];
}

/**
 * A 3 px frame. The caller keeps it clear of the solid.
 * @param {Uint8Array} pixels
 * @param {number} width
 * @param {{ x0: number, y0: number, x1: number, y1: number }} box
 */
function frame(pixels, width, box) {
  for (let t = 0; t < 3; t += 1) {
    for (let x = box.x0; x <= box.x1; x += 1) {
      put(pixels, width, x, box.y0 + t, INK);
      put(pixels, width, x, box.y1 - t, INK);
    }
    for (let y = box.y0; y <= box.y1; y += 1) {
      put(pixels, width, box.x0 + t, y, INK);
      put(pixels, width, box.x1 - t, y, INK);
    }
  }
}

/**
 * @returns {{ width: number, height: number, pixels: Uint8Array }}
 */
export function buildSolidLineArt() {
  const { width, height } = SOLID_LINE_ART_SIZE;
  const pixels = new Uint8Array(width * height * 4);
  // Outlines on the left, each at least two pixels clear of the solid and of each other.
  frame(pixels, width, { x0: 6, y0: 8, x1: 68, y1: 70 });
  for (let y = 80; y <= 82; y += 1) {
    for (let x = 10; x <= 60; x += 1) put(pixels, width, x, y, INK);
  }
  for (let x = 72; x <= 74; x += 1) {
    for (let y = 20; y <= 70; y += 1) put(pixels, width, x, y, INK);
  }
  const solid = SOLID_LINE_ART_SOLID;
  for (let y = solid.y0; y <= solid.y1; y += 1) {
    for (let x = solid.x0; x <= solid.x1; x += 1) put(pixels, width, x, y, SOLID);
  }
  return { width, height, pixels };
}
