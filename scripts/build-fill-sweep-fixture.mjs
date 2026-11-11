#!/usr/bin/env node
// Regenerates fixtures/fill-sweep/: original synthetic layer with an outline,
// a solid dark blob, and a yellow accent, plus an ink-only handoff for C023.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FILL_FIXTURE_INK,
  FILL_FIXTURE_INK_PATH,
  buildFillSweepFixture,
} from '../src/scene/testing/fill-sweep-fixture.js';
import { encodePng } from '../src/scene/testing/png-encode.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(here, '..', 'fixtures', 'fill-sweep'));
const { width, height, pixels } = buildFillSweepFixture();
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'layer.png'), encodePng(pixels, width, height));
writeFileSync(join(out, 'handoff.json'), `${JSON.stringify({
  schemaVersion: 1,
  sceneId: 'fixture-fill-sweep',
  name: 'Fill-sweep synthetic layer',
  canvas: { width, height },
  colorRoles: { 'ink.primary': FILL_FIXTURE_INK },
  reference: { file: 'layer.png' },
  layers: [{ id: 'lyr_art', name: 'Art', file: 'layer.png' }],
  paths: [{
    id: 'pth_outline',
    layerId: 'lyr_art',
    type: 'polyline',
    pass: 'ink',
    colorRole: 'ink.primary',
    points: FILL_FIXTURE_INK_PATH,
  }],
  drawOrder: ['pth_outline'],
}, null, 2)}\n`);
console.log(`Wrote fill-sweep fixture to ${out}`);
