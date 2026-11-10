#!/usr/bin/env node
// Regenerates fixtures/flattened-line-art/source.png: an original, synthetic flattened
// line-art sheet (a desk edge, a laptop outline and two overlapping loose cards on a
// transparent background). It contains no studio or client artwork.
// Usage: node scripts/build-flattened-line-art-fixture.mjs [output-folder]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFlattenedLineArt } from '../src/scene/testing/line-art-fixture.js';
import { encodePng } from '../src/scene/testing/png-encode.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(here, '..', 'fixtures', 'flattened-line-art'));
const { width, height, pixels } = buildFlattenedLineArt({ overlap: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'source.png'), encodePng(pixels, width, height));
console.log(`Wrote flattened line-art fixture to ${out}`);
