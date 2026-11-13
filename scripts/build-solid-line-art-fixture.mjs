#!/usr/bin/env node
// Regenerates fixtures/solid-line-art/source.png: an original synthetic sheet of
// thin outlines plus one solid-black rectangle covering more than 35% of the
// sheet (decision 0033). It contains no studio or client artwork.
// Usage: node scripts/build-solid-line-art-fixture.mjs [output-folder]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSolidLineArt } from '../src/scene/testing/solid-line-art-fixture.js';
import { encodePng } from '../src/scene/testing/png-encode.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(here, '..', 'fixtures', 'solid-line-art'));
const { width, height, pixels } = buildSolidLineArt();
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'source.png'), encodePng(pixels, width, height));
console.log(`Wrote solid line-art fixture to ${out}`);
