#!/usr/bin/env node
// Regenerates assets/pen/placeholder-marker.{png,json} — original default pen.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PLACEHOLDER_PEN,
  buildPlaceholderPenPixels,
} from '../src/scene/testing/pen-placeholder.js';
import { encodePng } from '../src/scene/testing/png-encode.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(here, '..', 'assets', 'pen'));
mkdirSync(out, { recursive: true });
const pixels = buildPlaceholderPenPixels();
writeFileSync(
  join(out, PLACEHOLDER_PEN.file),
  encodePng(pixels, PLACEHOLDER_PEN.width, PLACEHOLDER_PEN.height),
);
writeFileSync(join(out, `${PLACEHOLDER_PEN.id}.json`), `${JSON.stringify({
  id: PLACEHOLDER_PEN.id,
  file: PLACEHOLDER_PEN.file,
  tipAnchor: PLACEHOLDER_PEN.tipAnchor,
  rest: PLACEHOLDER_PEN.rest,
  liftOffset: PLACEHOLDER_PEN.liftOffset,
}, null, 2)}\n`);
console.log(`Wrote placeholder pen to ${out}`);
