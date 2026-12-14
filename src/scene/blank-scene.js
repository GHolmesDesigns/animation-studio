// @ts-check
// Factory for a compose blank scene at the project's frame size (decisions 0076, 0100).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_FRAME_SIZE } from './frame-sizes.js';
import { importPreparedScene } from './import-prepared-scene.js';
import { MANIFEST_FILE, SUPPORTED_SCHEMA_VERSION } from './handoff-schema.js';
import { encodePng } from './testing/png-encode.js';

/** @typedef {import('./handoff-schema.js').HandoffError} HandoffError */
/** @typedef {import('./import-prepared-scene.js').ImportResult} ImportResult */

/** The size a blank scene has when no project size is given. */
export const BLANK_SCENE_WIDTH = DEFAULT_FRAME_SIZE.width;
export const BLANK_SCENE_HEIGHT = DEFAULT_FRAME_SIZE.height;

/**
 * Write a schema-current blank handoff (reference still, no layers or paths) into `directory`.
 * @param {string} directory
 * @param {string} sceneId
 * @param {string} name
 * @param {import('./frame-sizes.js').FrameSize} [size] the project's frame size
 * @returns {ImportResult}
 */
export function writeBlankSceneHandoff(directory, sceneId, name, size = DEFAULT_FRAME_SIZE) {
  const { width, height } = size;
  mkdirSync(directory, { recursive: true });
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = 255;
    pixels[i + 1] = 255;
    pixels[i + 2] = 255;
    pixels[i + 3] = 255;
  }
  writeFileSync(join(directory, 'reference.png'), encodePng(pixels, width, height));
  /** @type {Record<string, unknown>} */
  const manifest = {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    sceneId,
    name,
    canvas: { width, height },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: [],
    paths: [],
    drawOrder: [],
  };
  writeFileSync(join(directory, MANIFEST_FILE), `${JSON.stringify(manifest)}\n`, 'utf8');
  return importPreparedScene(directory);
}