// @ts-check
// Factory for a 1920×1080 compose blank scene (decision 0076).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { importPreparedScene } from './import-prepared-scene.js';
import { MANIFEST_FILE, SUPPORTED_SCHEMA_VERSION } from './handoff-schema.js';
import { encodePng } from './testing/png-encode.js';

/** @typedef {import('./handoff-schema.js').HandoffError} HandoffError */
/** @typedef {import('./import-prepared-scene.js').ImportResult} ImportResult */

export const BLANK_SCENE_WIDTH = 1920;
export const BLANK_SCENE_HEIGHT = 1080;

/**
 * Write a schema-current blank handoff (reference still, no layers or paths) into `directory`.
 * @param {string} directory
 * @param {string} sceneId
 * @param {string} name
 * @returns {ImportResult}
 */
export function writeBlankSceneHandoff(directory, sceneId, name) {
  mkdirSync(directory, { recursive: true });
  const pixels = new Uint8Array(BLANK_SCENE_WIDTH * BLANK_SCENE_HEIGHT * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = 255;
    pixels[i + 1] = 255;
    pixels[i + 2] = 255;
    pixels[i + 3] = 255;
  }
  writeFileSync(join(directory, 'reference.png'), encodePng(pixels, BLANK_SCENE_WIDTH, BLANK_SCENE_HEIGHT));
  /** @type {Record<string, unknown>} */
  const manifest = {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    sceneId,
    name,
    canvas: { width: BLANK_SCENE_WIDTH, height: BLANK_SCENE_HEIGHT },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: [],
    paths: [],
    drawOrder: [],
  };
  writeFileSync(join(directory, MANIFEST_FILE), `${JSON.stringify(manifest)}\n`, 'utf8');
  return importPreparedScene(directory);
}