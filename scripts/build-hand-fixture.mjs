#!/usr/bin/env node
// Writes the original synthetic hand PNG trio used by tests.
// Usage: node scripts/build-hand-fixture.mjs [output-directory]
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeSyntheticHand } from '../src/scene/testing/hand-fixture.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(here, '..', 'fixtures', 'hand'));
mkdirSync(out, { recursive: true });
const hand = writeSyntheticHand(out);
console.log(`Wrote ${hand.id} (${hand.width}×${hand.height}, tip ${hand.tip.x},${hand.tip.y}) to ${out}`);
