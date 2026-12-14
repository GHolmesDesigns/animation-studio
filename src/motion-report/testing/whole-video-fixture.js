// @ts-check
// Test-only: small multi-scene cuts for the whole-video and reference tests
// (C069). Each segment opens on a blank page, draws its boxes over 30 frames and
// holds them; the page then clears to the next segment. A scene's still is its
// finished picture. Boxes sit on a 4-pixel grid so that, scaled to the report's
// 1920×1080 SSIM size, they fall on whole SSIM blocks.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { encodePng } from '../../scene/testing/png-encode.js';
import { resolveBinary } from '../../project/export-ffmpeg.js';
import { buildPcmWav, importPreparedScene } from '../../scene/index.js';
import { ProjectSession, remasterScene } from '../../project/index.js';
import { TICKS_PER_FRAME } from '../../scene/timeline.js';

export const W = 320;
export const H = 180;
export const BLANK_FRAMES = 6;
export const DRAW_FRAMES = 30;
export const HOLD_FRAMES = 24;
export const WIPE_FRAMES = 15;
export const SEGMENT_FRAMES = BLANK_FRAMES + DRAW_FRAMES + HOLD_FRAMES;

/** @typedef {{ x0: number, x1: number, y0: number, y1: number }} Box */

/** Three boxes of one size: left, centre, right. */
export const BOXES = /** @type {const} */ ({
  a: { x0: 20, x1: 100, y0: 60, y1: 120 },
  b: { x0: 120, x1: 200, y0: 60, y1: 120 },
  c: { x0: 220, x1: 300, y0: 60, y1: 120 },
});

/**
 * One frame: white, with each box filled up to `progress` of its width.
 * @param {ReadonlyArray<Box>} boxes
 * @param {number} progress 0..1
 */
export function pictureRgb(boxes, progress) {
  const rgb = Buffer.alloc(W * H * 3, 255);
  for (const box of boxes) {
    const right = box.x0 + Math.round((box.x1 - box.x0) * progress);
    for (let y = box.y0; y < box.y1; y += 1) {
      for (let x = box.x0; x < right; x += 1) {
        const i = (y * W + x) * 3;
        rgb[i] = 20;
        rgb[i + 1] = 20;
        rgb[i + 2] = 20;
      }
    }
  }
  return rgb;
}

/** @param {Buffer} rgb */
function rgbPng(rgb) {
  const rgba = new Uint8Array(W * H * 4);
  for (let i = 0, p = 0, q = 0; i < W * H; i += 1, p += 3, q += 4) {
    rgba[q] = rgb[p];
    rgba[q + 1] = rgb[p + 1];
    rgba[q + 2] = rgb[p + 2];
    rgba[q + 3] = 255;
  }
  return encodePng(rgba, W, H);
}

/**
 * Encode RGB frames as a 30 fps cut.
 * @param {string} mp4
 * @param {ReadonlyArray<Buffer>} frames
 * @returns {number} the frame count
 */
export function encodeFrames(mp4, frames) {
  const ffmpeg = resolveBinary('ffmpeg');
  if (!ffmpeg) throw new Error('ffmpeg is required for the whole-video fixture.');
  const child = spawnSync(ffmpeg, [
    '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', '30', '-i', 'pipe:0',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4,
  ], { input: Buffer.concat(frames), maxBuffer: 64 * 1024 * 1024 });
  if (child.status !== 0) throw new Error(child.stderr?.toString() || 'ffmpeg failed');
  return frames.length;
}

/** A flat frame. 255 is a white page; a lower value is a solid picture. */
export function solidRgb(value = 255) {
  return Buffer.alloc(W * H * 3, value);
}

/**
 * Left-to-right wipe. `progress` 0 is `from`; 1 is `to`.
 * @param {Buffer} from
 * @param {Buffer} to
 * @param {number} progress
 */
export function wipeRgb(from, to, progress) {
  const cut = Math.round(Math.min(1, Math.max(0, progress)) * W);
  const out = Buffer.from(from);
  for (let y = 0; y < H; y += 1) {
    const row = y * W * 3;
    for (let x = 0; x < cut; x += 1) {
      const i = row + x * 3;
      out[i] = to[i];
      out[i + 1] = to[i + 1];
      out[i + 2] = to[i + 2];
    }
  }
  return out;
}

/** Copies of one picture, for a hold or for the frames after a hard cut. */
export function holdFrames(rgb, frames) {
  return Array.from({ length: frames }, () => Buffer.from(rgb));
}

/**
 * A drawing of `boxes` from empty to finished, one frame per step.
 * @param {ReadonlyArray<Box>} boxes
 * @param {number} [frames]
 */
export function drawFrames(boxes, frames = DRAW_FRAMES) {
  /** @type {Buffer[]} */
  const out = [];
  for (let f = 1; f <= frames; f += 1) out.push(pictureRgb(boxes, f / frames));
  return out;
}

/**
 * A left-to-right wipe from one finished picture to the next. The first frame
 * is the first frame of the wipe (progress 1/frames), not another hold of `from`.
 * @param {Buffer} from
 * @param {Buffer} to
 * @param {number} [frames]
 */
export function wipeFrames(from, to, frames = WIPE_FRAMES) {
  /** @type {Buffer[]} */
  const out = [];
  for (let f = 1; f <= frames; f += 1) out.push(wipeRgb(from, to, f / frames));
  return out;
}

/**
 * Encode a cut whose segments draw the given boxes, one segment after another.
 * @param {string} mp4
 * @param {ReadonlyArray<ReadonlyArray<Box>>} segments
 * @returns {number} the frame count
 */
export function encodeCut(mp4, segments) {
  /** @type {Buffer[]} */
  const frames = [];
  for (const boxes of segments) {
    for (let f = 0; f < BLANK_FRAMES; f += 1) frames.push(pictureRgb([], 0));
    frames.push(...drawFrames(boxes));
    frames.push(...holdFrames(pictureRgb(boxes, 1), HOLD_FRAMES));
  }
  return encodeFrames(mp4, frames);
}

/**
 * A cut of one segment per scene, its scene starts and a still per scene.
 * @param {{ dir: string, scenes: ReadonlyArray<{ id: string, boxes: ReadonlyArray<Box>, stillBoxes?: ReadonlyArray<Box> }>, stills?: ReadonlyArray<string> }} args
 *   `stills` names the scenes that get a still (all of them by default). A
 *   scene's `stillBoxes` makes its still differ from what the cut draws.
 */
export function buildSceneCut({ dir, scenes, stills = scenes.map((s) => s.id) }) {
  mkdirSync(join(dir, 'stills'), { recursive: true });
  const videoPath = join(dir, 'cut.mp4');
  const frames = encodeCut(videoPath, scenes.map((s) => s.boxes));
  for (const scene of scenes) {
    if (stills.includes(scene.id)) writeFileSync(join(dir, 'stills', `${scene.id}.png`), rgbPng(pictureRgb(scene.stillBoxes ?? scene.boxes, 1)));
  }
  const scenesPath = join(dir, 'scenes.json');
  writeFileSync(scenesPath, `${JSON.stringify({
    scenes: scenes.map((s, i) => ({ id: s.id, startFrame: i * SEGMENT_FRAMES, characterLayerIds: [] })),
  }, null, 2)}\n`);
  return { videoPath, scenesPath, stillsDir: join(dir, 'stills'), frames };
}

/**
 * Write a scene-starts file for the given ids, one segment apart.
 * @param {string} path
 * @param {ReadonlyArray<string>} ids
 */
export function writeSceneStarts(path, ids) {
  writeFileSync(path, `${JSON.stringify({
    scenes: ids.map((id, i) => ({ id, startFrame: i * SEGMENT_FRAMES, characterLayerIds: [] })),
  }, null, 2)}\n`);
  return path;
}

/**
 * A project with one scene per id (the motion-report fixture scene, renamed
 * "scn_<id>"),
 * each cued one segment after the last, and a silent narration of
 * `narrationFrames` frames.
 * @param {{ dir: string, fixtureScene: string, sceneIds: ReadonlyArray<string>, narrationFrames: number, size?: { width: number, height: number } }} args
 * @returns {string} the project folder
 */
export function saveWholeVideoProject({ dir, fixtureScene, sceneIds, narrationFrames, size }) {
  mkdirSync(dir, { recursive: true });
  const imported = importPreparedScene(fixtureScene);
  if (!imported.ok) throw new Error(JSON.stringify(imported.errors));
  const session = new ProjectSession();
  // Project scene ids start with a letter; the report pairs "scn_001" with "001".
  const created = session.create(
    'prj_whole_video',
    'Whole video',
    sceneIds.map((id) => ({ scene: remasterScene(imported.scene, `scn_${id}`, `Scene ${id}`) })),
    size ? { size } : {},
  );
  if (!created.ok) throw new Error(JSON.stringify(created.errors));
  const wav = join(dir, 'voice.wav');
  writeFileSync(wav, buildPcmWav({ durationTicks: narrationFrames * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }));
  const audio = session.importNarration(wav);
  if (!audio.ok) throw new Error(JSON.stringify(audio.errors));
  sceneIds.forEach((id, i) => {
    if (i === 0) return;
    const cued = session.setSceneCue(`scn_${id}`, i * SEGMENT_FRAMES * TICKS_PER_FRAME);
    if (!cued.ok) throw new Error(JSON.stringify(cued.errors));
  });
  const projectDir = join(dir, 'project');
  const saved = session.save(projectDir);
  if (!saved.ok) throw new Error(JSON.stringify(saved.errors));
  return projectDir;
}
