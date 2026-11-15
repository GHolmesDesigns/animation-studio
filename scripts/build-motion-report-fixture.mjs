#!/usr/bin/env node
// Builds fixtures/motion-report/: a short synthetic cut with a 1 s mid-draw stall,
// an approved still, scene starts, and a prepared scene whose timeline has a
// 300 px tip jump with a lift shorter than 2 frames.
//
// Two distinct objects appear in the video: Character from frame 10, Prop from
// frame 55. The fixture scene's approved starts (sync-targets.js) are Character
// 10 and Prop 35, so Prop starts 20 frames after its approved start. That is
// reference data only (decision 0041, C057): the gate compares each start with
// the narration word the object is tied to. The word-anchor tests in
// src/motion-report/motion-report.test.js build that project, with words at
// frames 10 ("Character"), 39 ("early") and 40 ("Prop"). Tied to "Prop" the
// object is 15 frames from its word and passes; tied to "early" it is 16 frames
// away and fails. Both runs show the same 20-frame approved-start drift.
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
const CHAR_START = 10;
// Prop appears after the stall so the 1.0 s stall row stays intact, and 20
// frames after its approved start (frame 35 -> video 55). The words the tests
// tie it to are 15 and 16 frames before it: frames 40 and 39.
const PROP_APPROVED_START = 35;
const PROP_START = PROP_APPROVED_START + 20;
const PROP_WORD_FRAME = 40;
const PROP_EARLY_WORD_FRAME = 39;

mkdirSync(join(out, 'stills'), { recursive: true });
mkdirSync(join(out, 'scene', 'layers'), { recursive: true });

const CHAR = { x0: 40, x1: 100, y0: 40, y1: 140 };
const PROP = { x0: 180, x1: 260, y0: 40, y1: 140 };

/**
 * Progressive ink bar (stall fixture) plus the two object rectangles.
 * @param {number} frame
 */
function frameRgb(frame) {
  const rgb = Buffer.alloc(W * H * 3, 255);
  let progress;
  if (frame < STALL_START) {
    progress = frame / STALL_START;
  } else if (frame < STALL_END) {
    progress = 1;
  } else if (frame < DRAW_END) {
    progress = 1 + (frame - STALL_END) / (DRAW_END - STALL_END);
  } else {
    progress = 2;
  }
  const width = Math.min(240, Math.round((progress / 2) * 240));
  for (let y = 40; y < 140; y += 1) {
    for (let x = 40; x < 40 + width; x += 1) {
      // Keep the stall bar in a band that does not own Character/Prop pixels.
      if (x >= CHAR.x0 && x < CHAR.x1) continue;
      if (x >= PROP.x0 && x < PROP.x1) continue;
      const i = (y * W + x) * 3;
      rgb[i] = 20;
      rgb[i + 1] = 20;
      rgb[i + 2] = 20;
    }
  }
  if (frame >= CHAR_START) fillRect(rgb, CHAR, 20);
  if (frame >= PROP_START) fillRect(rgb, PROP, 20);
  return rgb;
}

/**
 * @param {Buffer} rgb
 * @param {{ x0: number, x1: number, y0: number, y1: number }} box
 * @param {number} value
 */
function fillRect(rgb, box, value) {
  for (let y = box.y0; y < box.y1; y += 1) {
    for (let x = box.x0; x < box.x1; x += 1) {
      const i = (y * W + x) * 3;
      rgb[i] = value;
      rgb[i + 1] = value;
      rgb[i + 2] = value;
    }
  }
}

/**
 * Opaque layer PNG covering only its bounds, dark ink inside.
 * @param {{ x0: number, x1: number, y0: number, y1: number }} box
 */
function layerPng(box) {
  const lw = box.x1 - box.x0;
  const lh = box.y1 - box.y0;
  const rgba = new Uint8Array(lw * lh * 4);
  for (let i = 0; i < lw * lh; i += 1) {
    const q = i * 4;
    rgba[q] = 20;
    rgba[q + 1] = 20;
    rgba[q + 2] = 20;
    rgba[q + 3] = 255;
  }
  return { png: encodePng(rgba, lw, lh), width: lw, height: lh };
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

// Scene reference matches the finished frame (both objects).
writeFileSync(join(out, 'scene', 'reference.png'), encodePng(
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

const charLayer = layerPng(CHAR);
const propLayer = layerPng(PROP);
writeFileSync(join(out, 'scene', 'layers', 'character.png'), charLayer.png);
writeFileSync(join(out, 'scene', 'layers', 'prop.png'), propLayer.png);

writeFileSync(join(out, 'scenes.json'), `${JSON.stringify({
  scenes: [{ id: 'scene', startFrame: 0, characterLayerIds: ['lyr_character'] }],
}, null, 2)}\n`);

const handoff = {
  schemaVersion: 1,
  sceneId: 'scene',
  name: 'Motion-report fixture',
  canvas: { width: W, height: H },
  colorRoles: { 'ink.primary': '#141414' },
  reference: { file: 'reference.png' },
  layers: [
    {
      id: 'lyr_character',
      name: 'Character',
      file: 'layers/character.png',
      bounds: {
        x: CHAR.x0, y: CHAR.y0, width: CHAR.x1 - CHAR.x0, height: CHAR.y1 - CHAR.y0,
      },
    },
    {
      id: 'lyr_prop',
      name: 'Prop',
      file: 'layers/prop.png',
      bounds: {
        x: PROP.x0, y: PROP.y0, width: PROP.x1 - PROP.x0, height: PROP.y1 - PROP.y0,
      },
    },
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
      points: [[319, 90], [319, 100]],
    },
  ],
  drawOrder: ['pth_a', 'pth_b'],
};
writeFileSync(join(out, 'scene', 'handoff.json'), `${JSON.stringify(handoff, null, 2)}\n`);

writeFileSync(join(out, 'expected-flags.json'), `${JSON.stringify({
  stallDurationFrames: STALL_END - STALL_START,
  jumpPx: 300,
  characterVideoStart: CHAR_START,
  propVideoStart: PROP_START,
  propApprovedStart: PROP_APPROVED_START,
  propApprovedDriftFrames: PROP_START - PROP_APPROVED_START,
  characterWordFrame: CHAR_START,
  propWordFrame: PROP_WORD_FRAME,
  propWordDriftFrames: PROP_START - PROP_WORD_FRAME,
  propEarlyWordFrame: PROP_EARLY_WORD_FRAME,
  propEarlyWordDriftFrames: PROP_START - PROP_EARLY_WORD_FRAME,
}, null, 2)}\n`);

console.log(`Wrote motion-report fixture to ${out}`);
console.log(`  cut: ${mp4} (${FRAME_COUNT} frames @ ${W}x${H})`);
console.log(`  stall frames ${STALL_START}–${STALL_END - 1} (1.0 s)`);
console.log(`  Character from frame ${CHAR_START}, Prop from frame ${PROP_START} (${PROP_START - PROP_APPROVED_START} after its approved start ${PROP_APPROVED_START}; ${PROP_START - PROP_WORD_FRAME} after the word at ${PROP_WORD_FRAME})`);
console.log('  scene handoff includes a 300 px tip jump between character and prop');
