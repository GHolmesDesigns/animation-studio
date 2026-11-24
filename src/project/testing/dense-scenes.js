// @ts-check
// Test support for card C095 (a dense scene finishes by tracing its longest contours, decision 0067).
//
// Each layer is a few zig-zag contours of exact lengths, so a test can ask for a scene whose pen
// needs a known number of ticks at the pace ceiling.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { importPreparedScene } from '../../scene/index.js';
import { encodePng } from '../../scene/testing/png-encode.js';
import { remasterScene } from '../index.js';
import { pathOfLength } from './pen-wait-scenes.js';

/**
 * @param {string} parent
 * @param {ReadonlyArray<{ id: string, name: string, lengths: ReadonlyArray<number> }>} layers
 *   `lengths` are contour lengths in pixels, drawn in order.
 * @param {string} [sceneId]
 */
export function denseScene(parent, layers, sceneId = 'scn_dense') {
  const dir = join(parent, 'src_dense');
  mkdirSync(join(dir, 'layers'), { recursive: true });
  const rows = layers.reduce((sum, layer) => sum + layer.lengths.length, 0);
  const width = 320;
  const height = 12 * rows + 200;
  const blank = new Uint8Array(width * height * 4);
  writeFileSync(join(dir, 'reference.png'), encodePng(blank, width, height));
  /** @type {Array<Record<string, unknown>>} */
  const paths = [];
  let row = 0;
  for (const layer of layers) {
    writeFileSync(join(dir, 'layers', `${layer.id}.png`), encodePng(blank, width, height));
    layer.lengths.forEach((length, i) => {
      paths.push({
        id: `pth_${layer.id}_${i}`,
        layerId: layer.id,
        type: 'polyline',
        pass: 'ink',
        colorRole: 'ink.primary',
        points: pathOfLength(length, 20 + row * 12),
      });
      row += 1;
    });
  }
  const handoff = {
    schemaVersion: 1,
    sceneId: 'fixture-dense',
    name: 'Dense scene',
    canvas: { width, height },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: layers.map((layer) => ({ id: layer.id, name: layer.name, file: `layers/${layer.id}.png` })),
    paths,
    drawOrder: paths.map((path) => path.id),
  };
  writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify(handoff, null, 2)}\n`);
  const imported = importPreparedScene(dir);
  if (!imported.ok) throw new Error(JSON.stringify(imported.errors));
  return remasterScene(imported.scene, sceneId, 'Dense');
}
