#!/usr/bin/env node
// Open a prepared scene handoff folder and print what the studio would show.
// Read-only. Usage: node scripts/inspect-scene.mjs <handoff-folder>
import { SceneSession } from '../src/scene/index.js';

const directory = process.argv[2];
if (!directory) {
  console.error('Usage: node scripts/inspect-scene.mjs <handoff-folder>');
  process.exit(2);
}

const session = new SceneSession();
const result = session.open(directory);
if (!result.ok) {
  console.error(`Could not open "${directory}":`);
  for (const e of result.errors) console.error(`  [${e.code}] ${e.path || '/'} ${e.message}`);
  process.exit(1);
}

const view = session.view();
if (view.state === 'open') {
  const { scene } = view;
  console.log(`${scene.name} (${scene.id}) ${scene.canvas.width}×${scene.canvas.height}`);
  console.log(`Reference: ${scene.reference.file}`);
  console.log('Layers (bottom to top):');
  for (const l of scene.layers) console.log(`  ${l.stackIndex}  ${l.id}  ${l.name}  ${l.file}  ${l.bounds.width}×${l.bounds.height} at (${l.bounds.x}, ${l.bounds.y})`);
  console.log('Paths (draw order):');
  for (const p of scene.paths) console.log(`  ${p.drawIndex}  ${p.id}  layer=${p.layerId}  ${p.pass}  ${p.colorRole} ${p.color}  ${p.points} pts`);
}
