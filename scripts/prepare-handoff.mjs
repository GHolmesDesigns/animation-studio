#!/usr/bin/env node
// Prepare a scene handoff from a layered PSD and its exported components.
// Read-only on the sources; writes only to a new output folder.
// Usage: node scripts/prepare-handoff.mjs --psd <file.psd> --cells <folder> --scene 003 --out <new-folder> [--components <folder>] [--name "..."]
//
// --cells       the folder holding the approved still (<prefix>-003.png) and any single-letter exports
// --components  the folder holding the per-scene folders (003/01-head.png); defaults to --cells
// A leading number in a layer name ("01-head") sets that object's draw order.
import { parseArgs } from 'node:util';
import { prepareHandoff } from '../src/scene/prepare-handoff.js';

const { values } = parseArgs({
  options: {
    psd: { type: 'string' },
    cells: { type: 'string' },
    components: { type: 'string' },
    scene: { type: 'string' },
    out: { type: 'string' },
    name: { type: 'string' },
  },
});
if (!values.psd || !values.cells || !values.scene || !values.out) {
  console.error('Usage: node scripts/prepare-handoff.mjs --psd <file.psd> --cells <folder> --scene 003 --out <new-folder> [--components <folder>] [--name "..."]');
  process.exit(2);
}

const result = prepareHandoff({
  psdPath: values.psd,
  cellsDir: values.cells,
  componentsDir: values.components,
  scene: values.scene,
  outDir: values.out,
  name: values.name,
});
if (!result.ok) {
  console.error(`Scene ${values.scene} was not prepared; nothing was written:`);
  for (const e of result.errors) console.error(`  [${e.code}] ${e.path || '/'} ${e.message}`);
  process.exit(1);
}
console.log(`Prepared scene ${values.scene} in ${result.outDir}`);
for (const l of result.layers) {
  const b = l.bounds;
  const number = l.drawNumber === null ? '   -' : String(l.drawNumber).padStart(4);
  console.log(`  ${l.id}  ${l.name}  draw ${number}  ${b.width}×${b.height} at (${b.x}, ${b.y})  placed by ${l.placedBy}`);
}
const byId = new Map(result.layers.map((l) => [l.id, l]));
if (result.drawOrder.length > 0) {
  console.log(`Draw order from layer names: ${result.drawOrder.map((id) => byId.get(id)?.name).join(' → ')}`);
}
if (result.unnumberedLayers.length > 0) {
  console.log(`Layers without a draw number (they keep today's order; start the name with a number to order them): ${result.unnumberedLayers.map((l) => l.name).join(', ')}`);
}
console.log('Paths and draw order are empty until a stroke proposal supplies them.');
