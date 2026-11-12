#!/usr/bin/env node
// Regenerates fixtures/numbered-layers/ — an original, synthetic layered PSD whose
// layers are numbered for draw order (decision 0032): `02-torso`, `01-head` and
// `10-desk`, stacked with the desk on top. It contains no studio or client artwork.
//
//   numbered-layers.psd          one scene group; layer records only (no pixels)
//   cells/numbered-001.png       the approved still: the layers stacked over white
//   cells/001/<name>.png         one trimmed PNG per layer, white fill kept behind its lines
//   plans/<layer id>/            an approved one-path plan per layer, for assembly tests
//
// Usage: node scripts/build-numbered-layers-fixture.mjs [output-folder]
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePng } from '../src/scene/testing/png-encode.js';
import { buildPsd } from '../src/scene/testing/psd-build.js';
import { compositeOverWhite } from '../src/scene/ssim.js';

const W = 96;
const H = 64;
const INK = [0x1f, 0x29, 0x33, 255];
const PAPER = [255, 255, 255, 255];

/** A white-filled rectangle with an ink outline, as a trimmed RGBA layer. */
function outlined(w, h) {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      px.set(edge ? INK : PAPER, (y * w + x) * 4);
    }
  }
  return px;
}

// Bottom of the stack first. Draw order is by the number in the name, not by this order.
const LAYERS = [
  { name: '02-torso', bounds: { x: 36, y: 26, width: 24, height: 26 }, path: [[1, 1], [22, 1], [22, 24], [1, 24], [1, 1]] },
  { name: '01-head', bounds: { x: 40, y: 8, width: 16, height: 16 }, path: [[1, 1], [14, 1], [14, 14], [1, 14], [1, 1]] },
  { name: '10-desk', bounds: { x: 8, y: 40, width: 80, height: 14 }, path: [[0, 1], [79, 1]] },
].map((l) => ({ ...l, bitmap: { width: l.bounds.width, height: l.bounds.height, channels: 4, data: outlined(l.bounds.width, l.bounds.height) } }));

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(here, '..', 'fixtures', 'numbered-layers'));
const cells = join(out, 'cells');
mkdirSync(join(cells, '001'), { recursive: true });

const rect = (b) => ({ left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height });
writeFileSync(join(out, 'numbered-layers.psd'), buildPsd({
  width: W,
  height: H,
  nodes: [
    { name: 'Background', rect: { left: 0, top: 0, right: W, bottom: H } },
    { name: 'Scene 001', rect: { left: 0, top: 0, right: W, bottom: H }, children: LAYERS.map((l) => ({ name: l.name, rect: rect(l.bounds) })) },
  ],
}));

writeFileSync(join(cells, 'numbered-001.png'), encodePng(compositeOverWhite({ width: W, height: H }, LAYERS), W, H, { channels: 3 }));
for (const l of LAYERS) {
  const png = encodePng(l.bitmap.data, l.bounds.width, l.bounds.height);
  writeFileSync(join(cells, '001', `${l.name}.png`), png);

  const id = `lyr_001_${l.name}`;
  const planDir = join(out, 'plans', id);
  mkdirSync(planDir, { recursive: true });
  const paths = [{ id: 'pth_001', layerId: 'lyr_source', type: 'polyline', pass: 'ink', colorRole: 'ink.primary', points: l.path }];
  writeFileSync(join(planDir, 'handoff.json'), `${JSON.stringify({
    schemaVersion: 1,
    sceneId: `proposal-${l.name}`,
    name: `proposal-${l.name}`,
    canvas: { width: l.bounds.width, height: l.bounds.height },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'source.png' },
    layers: [{ id: 'lyr_source', name: 'Source', file: 'source.png' }],
    paths,
    drawOrder: ['pth_001'],
  }, null, 2)}\n`);
  writeFileSync(join(planDir, 'approved-plan.json'), `${JSON.stringify({
    planVersion: 1,
    sceneId: `proposal-${l.name}`,
    sourceSha256: createHash('sha256').update(png).digest('hex'),
    paths,
    drawOrder: ['pth_001'],
    reviewedRegions: [],
    revision: 0,
  }, null, 2)}\n`);
}
console.log(`Wrote numbered-layers fixture to ${out}`);
