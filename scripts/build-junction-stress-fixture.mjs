#!/usr/bin/env node
// Regenerates fixtures/junction-stress/source.png: original synthetic art that
// packs a genuine T-junction, a dense stub cluster, and a diagonal crossing so
// review-region cleanup can be regression-tested without production artwork.
// Usage: node scripts/build-junction-stress-fixture.mjs [output-folder]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildJunctionStressLineArt } from '../src/scene/testing/line-art-fixture.js';
import { encodePng } from '../src/scene/testing/png-encode.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(here, '..', 'fixtures', 'junction-stress'));
const { width, height, pixels } = buildJunctionStressLineArt();
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'source.png'), encodePng(pixels, width, height));
console.log(`Wrote junction-stress fixture to ${out}`);
