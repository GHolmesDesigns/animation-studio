#!/usr/bin/env node
// Prepare a scene handoff from a layered PSD and its exported components.
// Read-only on the sources; writes only to a new output folder.
// Usage: node scripts/prepare-handoff.mjs --psd <file.psd> --cells <folder> --scene 003 --out <new-folder> [--name "..."]
import { parseArgs } from 'node:util';
import { prepareHandoff } from '../src/scene/prepare-handoff.js';

const { values } = parseArgs({
  options: {
    psd: { type: 'string' },
    cells: { type: 'string' },
    scene: { type: 'string' },
    out: { type: 'string' },
    name: { type: 'string' },
  },
});
if (!values.psd || !values.cells || !values.scene || !values.out) {
  console.error('Usage: node scripts/prepare-handoff.mjs --psd <file.psd> --cells <folder> --scene 003 --out <new-folder> [--name "..."]');
  process.exit(2);
}

const result = prepareHandoff({ psdPath: values.psd, cellsDir: values.cells, scene: values.scene, outDir: values.out, name: values.name });
if (!result.ok) {
  console.error(`Scene ${values.scene} was not prepared; nothing was written:`);
  for (const e of result.errors) console.error(`  [${e.code}] ${e.path || '/'} ${e.message}`);
  process.exit(1);
}
console.log(`Prepared scene ${values.scene} in ${result.outDir}`);
for (const l of result.layers) {
  const b = l.bounds;
  console.log(`  ${l.id}  ${l.name}  ${b.width}×${b.height} at (${b.x}, ${b.y})  placed by ${l.placedBy}`);
}
console.log('Paths and draw order are empty until a stroke proposal supplies them.');
