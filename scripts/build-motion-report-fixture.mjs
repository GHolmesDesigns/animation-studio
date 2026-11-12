#!/usr/bin/env node
// Builds fixtures/motion-report/: a short synthetic cut with a 1 s mid-draw stall,
// an approved still, scene starts, and a prepared scene whose timeline has a
// 300 px tip jump with a lift shorter than 2 frames.
//
// Usage: node scripts/build-motion-report-fixture.mjs [output-folder]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { encodePng } from '../src/scene/testing/png-encode.js';
import { resolveBinary } from '../src/project/export-ffmpeg.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(here, '..', 'fixtures', 'motion-report'));

const W = 320;
const H = 180;
const FPS = 30;
const FRAME_COUNT = 90; // 3.0 s
const STALL_START = 25;
const STALL_END = 55; // 30 frames = 1.0 s
const DRAW_END = 70;

mkdirSync(join(out, 'stills'), { recursive: true });
mkdirSync(join(out, 'scene', 'layers'), { recursive: true });

/**
 * Progressive ink bar + optional stall. Coverage rises with bar width except
 * during the stall window where width is held.
 * @param {number} frame
 */
function frameRgb(frame) {
  const rgb = Buffer.alloc(W * H * 3, 255);
  let progress;
  if (frame < STALL_START) {
    progress = frame / STALL_START;
  } else if (frame < STALL_END) {
    progress = 1; // held during stall (maps to mid coverage)
  } else if (frame < DRAW_END) {
    progress = 1 + (frame - STALL_END) / (DRAW_END - STALL_END);
  } else {
    progress = 2;
  }
  // Map progress 0..2 onto bar width 0..240 so 5%/95% land clearly.
  const width = Math.min(240, Math.round((progress / 2) * 240));
  for (let y = 40; y < 140; y += 1) {
    for (let x = 40; x < 40 + width; x += 1) {
      const i = (y * W + x) * 3;
      rgb[i] = 20;
      rgb[i + 1] = 20;
      rgb[i + 2] = 20;
    }
  }
  return rgb;
}

const ffmpeg = resolveBinary('ffmpeg');
if (!ffmpeg) {
  console.error('ffmpeg is required to build the motion-report fixture.');
  process.exit(1);
}

const mp4 = join(out, 'cut.mp4');
const child = spawnSync(ffmpeg, [
  '-y',
  '-f', 'rawvideo',
  '-pix_fmt', 'rgb24',
  '-s', `${W}x${H}`,
  '-r', String(FPS),
  '-i', 'pipe:0',
  '-c:v', 'libx264',
  '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart',
  mp4,
], {
  input: Buffer.concat(Array.from({ length: FRAME_COUNT }, (_, f) => frameRgb(f))),
  maxBuffer: 64 * 1024 * 1024,
});
if (child.status !== 0) {
  console.error(child.stderr?.toString() || 'ffmpeg failed');
  process.exit(1);
}

const stillRgb = frameRgb(FRAME_COUNT - 1);
writeFileSync(join(out, 'stills', 'scene.png'), encodePng(
  (() => {
    const rgba = new Uint8Array(W * H * 4);
    for (let i = 0, p = 0, q = 0; i < W * H; i += 1, p += 3, q += 4) {
      rgba[q] = stillRgb[p];
      rgba[q + 1] = stillRgb[p + 1];
      rgba[q + 2] = stillRgb[p + 2];
      rgba[q + 3] = 255;
    }
    return rgba;
  })(),
  W,
  H,
));

writeFileSync(join(out, 'scenes.json'), `${JSON.stringify({
  scenes: [{ id: 'scene', startFrame: 0, characterLayerIds: ['lyr_character'] }],
}, null, 2)}\n`);

// Prepared scene: two ink strokes 300 px apart with a 0-frame lift (authored timing).
const layerPng = encodePng(new Uint8Array(W * H * 4).fill(255), W, H);
writeFileSync(join(out, 'scene', 'layers', 'art.png'), layerPng);
writeFileSync(join(out, 'scene', 'reference.png'), layerPng);

const handoff = {
  schemaVersion: 1,
  sceneId: 'scene',
  name: 'Motion-report fixture',
  canvas: { width: W, height: H },
  colorRoles: { 'ink.primary': '#141414' },
  reference: { file: 'reference.png' },
  layers: [
    { id: 'lyr_character', name: 'Character', file: 'layers/art.png' },
    { id: 'lyr_prop', name: 'Prop', file: 'layers/art.png' },
  ],
  paths: [
    {
      id: 'pth_a',
      layerId: 'lyr_character',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: [[10, 90], [19, 90]],
    },
    {
      id: 'pth_b',
      layerId: 'lyr_prop',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      // Exactly 300 px to the right of the end of pth_a (19 → 319).
      points: [[319, 90], [319, 100]],
    },
  ],
  drawOrder: ['pth_a', 'pth_b'],
};
writeFileSync(join(out, 'scene', 'handoff.json'), `${JSON.stringify(handoff, null, 2)}\n`);

writeFileSync(join(out, 'expected-flags.json'), `${JSON.stringify({
  stallDurationFrames: STALL_END - STALL_START,
  jumpPx: 300,
}, null, 2)}\n`);

console.log(`Wrote motion-report fixture to ${out}`);
console.log(`  cut: ${mp4} (${FRAME_COUNT} frames @ ${W}x${H})`);
console.log(`  stall frames ${STALL_START}–${STALL_END - 1} (1.0 s)`);
console.log('  scene handoff includes a 300 px tip jump between character and prop');
