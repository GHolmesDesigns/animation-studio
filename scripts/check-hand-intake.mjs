#!/usr/bin/env node
// Intake check for one drawing hand. Read-only; writes nothing.
// Usage: node scripts/check-hand-intake.mjs --asset <hand.psd | *-arm.png>
import { parseArgs } from 'node:util';
import { loadHandAsset } from '../src/scene/hand-asset.js';

const { values } = parseArgs({
  options: { asset: { type: 'string' } },
});
if (!values.asset) {
  console.error('Usage: node scripts/check-hand-intake.mjs --asset <hand.psd | *-arm.png>');
  process.exit(2);
}

const loaded = loadHandAsset(values.asset);
if (!loaded.ok) {
  console.error('Hand not accepted; nothing was written:');
  for (const e of loaded.errors) console.error(`  [${e.code}] ${e.message}`);
  process.exit(1);
}

const r = loaded.report;
const pct = (n) => `${(n * 100).toFixed(1)}%`;
console.log(`Hand accepted: ${loaded.pen.id}`);
console.log(`  canvas ${loaded.pen.width}×${loaded.pen.height}  scale ${r.scale}`);
console.log(`  tip (${r.tipX}, ${r.tipY})  ${r.tipPixels} red px`);
console.log(`  transparent ${pct(r.transparentShare)}  fringe px ${r.fringePixels}`);
console.log(`  reach below ${r.belowTipPx} px (need ${Math.ceil(r.neededBelowPx)})  right ${r.rightOfTipPx} px`);
console.log(`  median height ${pct(r.medianHeightShare)} of 1080p`);
console.log(`  shadow max alpha ${r.shadowMaxAlpha === null ? 'none' : r.shadowMaxAlpha}`);
