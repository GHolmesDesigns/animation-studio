#!/usr/bin/env node
// Preview a prepared scene handoff without a window: print its timing, and
// optionally write one frame as a PNG. Read-only on the handoff folder.
// Usage: node scripts/preview-scene.mjs <handoff-folder> [--frame N] [--out frame.png]
//   --frame N    frame to show, 0 to the last frame (default: the last frame)
//   --out FILE   write that frame to a new PNG file (an existing file is not overwritten)
import { existsSync, writeFileSync } from 'node:fs';
import {
  ScenePlayer, SceneSession, layerNotDrawnShare, loadLayerRasters, renderFrameToBitmap,
} from '../src/scene/index.js';
import { encodePng } from '../src/scene/testing/png-encode.js';

const args = process.argv.slice(2);
const directory = args[0] && !args[0].startsWith('--') ? args[0] : undefined;
/** @param {string} flag */
const option = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
if (!directory) {
  console.error('Usage: node scripts/preview-scene.mjs <handoff-folder> [--frame N] [--out frame.png]');
  process.exit(2);
}

const session = new SceneSession();
const opened = session.open(directory);
if (!opened.ok) {
  console.error(`Could not open "${directory}":`);
  for (const e of opened.errors) console.error(`  [${e.code}] ${e.path || '/'} ${e.message}`);
  process.exit(1);
}

const player = new ScenePlayer(session);
const { timeline } = player;
if (timeline === null || session.scene === null) process.exit(1);
const wanted = option('--frame');
try {
  player.seek(wanted === undefined ? timeline.durationFrames : Number(wanted));
  if (wanted !== undefined && player.frame !== Number(wanted)) throw new RangeError(`Frame ${wanted} is outside this scene (0 to ${timeline.durationFrames}).`);
} catch (e) {
  console.error(/** @type {Error} */ (e).message);
  process.exit(2);
}

console.log(`${session.scene?.name}  ${timeline.canvas.width}×${timeline.canvas.height}  ${timeline.fps} fps  ${timeline.durationFrames} frames (${timeline.durationTicks} ticks at ${timeline.ticksPerSecond} per second)`);
console.log('Strokes (draw order, frames):');
for (const s of timeline.strokes) console.log(`  ${s.pathId}  ${s.pass}  frames ${s.startTicks / timeline.ticksPerFrame}-${s.endTicks / timeline.ticksPerFrame}  ${s.lengthPx.toFixed(1)} px`);

const view = player.view();
if (view.state === 'open') {
  const { drawing } = view;
  console.log(`Frame ${view.frame}: pen ${drawing.pen.state}${drawing.pen.pathId ? ` on ${drawing.pen.pathId}` : ''}`);
  for (const s of drawing.strokes) console.log(`  ${s.pathId}  ${s.state}  ${s.drawnPx.toFixed(1)} / ${s.lengthPx.toFixed(1)} px`);
}

/** @type {ReadonlyMap<string, import('../src/scene/layer-rasters.js').LayerRaster> | null} */
let rasters = null;
try {
  rasters = loadLayerRasters(session.scene);
} catch (e) {
  console.error(`Layer rasters could not be loaded: ${/** @type {Error} */ (e).message}`);
  process.exit(1);
}

console.log('Not-drawn share (non-transparent pixels the full brush sweep never reaches):');
for (const layer of session.scene.layers) {
  const raster = rasters.get(layer.id);
  if (!raster) continue;
  const share = layerNotDrawnShare(timeline, raster);
  console.log(`  ${layer.id}  ${(share * 100).toFixed(2)}%  (brush ${raster.revealBrushDiameterPx} px)`);
}

const out = option('--out');
if (out) {
  if (existsSync(out)) {
    console.error(`Not writing "${out}": it already exists.`);
    process.exit(1);
  }
  const bitmap = renderFrameToBitmap(timeline, player.frame, rasters);
  writeFileSync(out, encodePng(bitmap.data, bitmap.width, bitmap.height), { flag: 'wx' });
  console.log(`Wrote frame ${player.frame} to ${out}`);
}
