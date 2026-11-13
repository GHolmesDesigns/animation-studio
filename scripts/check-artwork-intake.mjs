#!/usr/bin/env node
// Intake check for owner-supplied split artwork. Read-only; writes nothing.
// Usage: node scripts/check-artwork-intake.mjs --psd <file.psd> --cells <folder> --scene 003 [--scene 004 ...] [--components <folder>]
//
// Accepts the artwork only if, for every named scene, each layer is found and
// placed, carries a draw-order number in its name (01-head), and the layers stack
// back to the approved still at a grayscale SSIM of at least 0.99.
import { parseArgs } from 'node:util';
import { checkArtworkIntake, INTAKE_SSIM_MIN } from '../src/scene/artwork-intake.js';

const { values } = parseArgs({
  options: {
    psd: { type: 'string' },
    cells: { type: 'string' },
    components: { type: 'string' },
    scene: { type: 'string', multiple: true },
  },
});
if (!values.psd || !values.cells || !values.scene || values.scene.length === 0) {
  console.error('Usage: node scripts/check-artwork-intake.mjs --psd <file.psd> --cells <folder> --scene 003 [--scene 004 ...] [--components <folder>]');
  process.exit(2);
}

const result = checkArtworkIntake({
  psdPath: values.psd,
  cellsDir: values.cells,
  componentsDir: values.components,
  scenes: values.scene,
});

for (const s of result.scenes) {
  console.log(`Scene ${s.scene}: ${s.passed ? 'pass' : 'FAIL'}  ${s.layerCount} layers  SSIM ${s.ssim.toFixed(5)}  ${(s.differingShare * 100).toFixed(3)}% of pixels differ by more than 24`);
  if (s.drawOrder.length > 0) console.log(`  draw order: ${s.drawOrder.join(' → ')}`);
}
if (!result.ok) {
  console.error(`Artwork not accepted (SSIM must be at least ${INTAKE_SSIM_MIN} and every layer numbered); nothing was written:`);
  for (const e of result.errors) console.error(`  [${e.code}] ${e.message}`);
  process.exit(1);
}
console.log('Artwork accepted.');
