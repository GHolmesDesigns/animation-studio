#!/usr/bin/env node
// Regenerates fixtures/prepared-scene-captures/: the agreed frame samples of the
// prepared fixture, as PNGs, plus frame-samples.json naming each one. The tests
// compare fresh renders against these files byte for byte, so only regenerate
// them after the owner has agreed a change to how frames look, and review the
// PNGs in the diff.
// Usage: node scripts/build-frame-captures.mjs [output-folder]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SceneSession, renderFrameToBitmap, resolveTimeline } from '../src/scene/index.js';
import { encodePng } from '../src/scene/testing/png-encode.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(here, '..', 'fixtures', 'prepared-scene-captures'));

// Frames agreed for the pilot fixture (30 fps; one frame is 20 ticks). The tests
// also check that each named frame really is what its name says.
const SAMPLES = [
  { name: 'start', frame: 0, note: 'Before the first mark: a blank page.' },
  { name: 'during-stroke', frame: 100, note: 'Partway through the laptop screen outline.' },
  { name: 'pen-lift', frame: 66, note: 'The desk edge is finished and the pen is lifted before the laptop screen.' },
  { name: 'stacking', frame: 330, note: 'The card fill is being drawn last but paints beneath the card outlines.' },
  { name: 'scene-end', frame: 348, note: 'Every stroke complete.' },
];

const session = new SceneSession();
const opened = session.open(join(here, '..', 'fixtures', 'prepared-scene'));
if (!opened.ok) throw new Error(JSON.stringify(opened.errors));
const timeline = resolveTimeline(opened.scene);

mkdirSync(out, { recursive: true });
const samples = SAMPLES.map((s) => {
  const file = `frame-${String(s.frame).padStart(4, '0')}-${s.name}.png`;
  const bitmap = renderFrameToBitmap(timeline, s.frame);
  writeFileSync(join(out, file), encodePng(bitmap.data, bitmap.width, bitmap.height));
  return { ...s, file };
});
writeFileSync(join(out, 'frame-samples.json'), `${JSON.stringify({
  scene: 'fixtures/prepared-scene',
  fps: timeline.fps,
  ticksPerSecond: timeline.ticksPerSecond,
  durationFrames: timeline.durationFrames,
  samples,
}, null, 2)}\n`);
console.log(`Wrote ${samples.length} frame captures to ${out}`);
