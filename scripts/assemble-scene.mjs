#!/usr/bin/env node
// Combine a prepared-scene handoff with approved per-layer plans into one scene.
// Inputs are read only. Usage:
//   node scripts/assemble-scene.mjs --handoff <prepared-scene-folder> \
//     --plan <layer-id>=<approved-plan-folder> ... --out <new-folder> [--order <layer-id>,<layer-id>,...]
//
// Objects draw in the order of their layers' draw numbers (a leading number in
// the PSD layer name, such as 01-head). Without numbers they draw in the order
// the --plan options are given. --order names the order explicitly and wins over both.
import { parseArgs } from 'node:util';
import { assembleScene } from '../src/scene/assemble-scene.js';

const { values } = parseArgs({
  options: {
    handoff: { type: 'string' },
    plan: { type: 'string', multiple: true },
    out: { type: 'string' },
    order: { type: 'string' },
  },
});

if (!values.handoff || !values.out || !values.plan || values.plan.length === 0) {
  console.error(
    'Usage: node scripts/assemble-scene.mjs --handoff <prepared-scene-folder> '
    + '--plan <layer-id>=<approved-plan-folder> ... --out <new-folder> [--order <layer-id>,<layer-id>,...]',
  );
  process.exit(2);
}

/** @type {Array<{ layerId: string, planDir: string }>} */
const plans = [];
for (const raw of values.plan) {
  const eq = raw.indexOf('=');
  if (eq <= 0 || eq === raw.length - 1) {
    console.error(`Invalid --plan "${raw}". Expected <layer-id>=<approved-plan-folder>.`);
    process.exit(2);
  }
  plans.push({ layerId: raw.slice(0, eq), planDir: raw.slice(eq + 1) });
}

const order = values.order === undefined ? undefined : values.order.split(',').map((id) => id.trim()).filter((id) => id !== '');
const result = assembleScene({ handoffDir: values.handoff, plans, outDir: values.out, order });
if (!result.ok) {
  console.error('Scene was not assembled; nothing was written:');
  for (const e of result.errors) console.error(`  [${e.code}] ${e.path || '/'} ${e.message}`);
  process.exit(1);
}

console.log(`Assembled scene in ${result.outDir}`);
for (const [layerId, count] of Object.entries(result.pathCountByLayer)) {
  console.log(`  ${layerId}: ${count} path${count === 1 ? '' : 's'}`);
}
const source = {
  explicit: 'the explicit --order',
  'layer-names': 'the draw numbers in the layer names',
  'plan-arguments': 'the order of the --plan options (no layer has a draw number)',
}[result.orderSource];
console.log(`  Objects draw in the order of ${source}: ${result.drawOrderLayers.join(' → ')}`);
if (result.unnumberedPlannedLayers.length > 0) {
  console.log('  Planned layers without a draw number (drawn after the numbered ones, in --plan order):');
  for (const l of result.unnumberedPlannedLayers) console.log(`    ${l.id}  ${l.name}`);
}
if (result.unplannedLayers.length > 0) {
  console.log('  Layers without a plan (static artwork):');
  for (const l of result.unplannedLayers) console.log(`    ${l.id}  ${l.name}`);
}
for (const warning of result.colorRoleWarnings) {
  console.log(`  note: ${warning}`);
}
