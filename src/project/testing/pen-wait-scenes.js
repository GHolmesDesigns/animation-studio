// @ts-check
// Test support for card C059 (a word-anchored object waits for the pen).
//
// The prepared-scene fixture draws in a few hundred ticks, far short of the
// 1.01 s C055 recorded for scene 003's head. These helpers build scenes whose
// objects are one zig-zag polyline each, so a test can ask for an object that
// needs an exact number of ticks at the 5,700 px/s pace ceiling.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPcmWav, importPreparedScene, TICKS_PER_SECOND } from '../../scene/index.js';
import { PACE_CEILING_PX_PER_SECOND } from '../../scene/timeline.js';
import { encodePng } from '../../scene/testing/png-encode.js';
import { ProjectSession, remasterScene } from '../index.js';

/**
 * Length in pixels of a path that needs `ticks` at the pace ceiling and not one
 * tick less. The paced minimum is `ceil(lengthPx * 600 / 5700)`.
 * @param {number} ticks
 */
export function lengthForTicks(ticks) {
  // Aim for the middle of the tick so float rounding cannot move it a tick.
  return ((ticks - 0.5) * PACE_CEILING_PX_PER_SECOND) / TICKS_PER_SECOND;
}

/**
 * Zig-zag polyline of approximately `lengthPx` inside a 300-wide strip.
 * @param {number} lengthPx
 * @param {number} y0
 * @returns {Array<[number, number]>}
 */
export function pathOfLength(lengthPx, y0) {
  /** @type {Array<[number, number]>} */
  const points = [[10, y0]];
  let left = lengthPx;
  let x = 10;
  let y = y0;
  let dir = 1;
  const xMin = 10;
  const xMax = 310;
  while (left > 1e-6) {
    const room = dir > 0 ? xMax - x : x - xMin;
    const step = Math.min(left, Math.max(room, 0));
    if (step <= 0) {
      y += 2;
      points.push([x, y]);
      left -= 2;
      dir *= -1;
      continue;
    }
    x += dir * step;
    left -= step;
    points.push([x, y]);
    if (left > 1e-6) {
      y += 2;
      points.push([x, y]);
      left -= 2;
      dir *= -1;
    }
  }
  return points;
}

/**
 * One drawn object per entry: a single polyline on its own blank layer, each in
 * its own horizontal band so no two objects share canvas pixels.
 * @param {string} parent
 * @param {ReadonlyArray<{ id: string, name: string, ticks: number }>} objects
 *   `ticks` is the paced minimum the object needs at the pace ceiling.
 * @param {{ sceneId?: string, name?: string }} [options]
 * @returns {import('../../scene/import-prepared-scene.js').Scene}
 */
export function objectsScene(parent, objects, options = {}) {
  const dir = join(parent, 'src_objects');
  mkdirSync(join(dir, 'layers'), { recursive: true });
  const width = 320;
  const height = 80 * objects.length + 40;
  const blank = new Uint8Array(width * height * 4);
  writeFileSync(join(dir, 'reference.png'), encodePng(blank, width, height));
  /** @type {Array<Record<string, unknown>>} */
  const paths = [];
  objects.forEach((object, index) => {
    writeFileSync(join(dir, 'layers', `${object.id}.png`), encodePng(blank, width, height));
    paths.push({
      id: `pth_${object.id}`,
      layerId: object.id,
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: pathOfLength(lengthForTicks(object.ticks), 20 + index * 80),
    });
  });
  const handoff = {
    schemaVersion: 1,
    sceneId: 'fixture-pen-wait',
    name: 'Pen wait objects',
    canvas: { width, height },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: objects.map((object) => ({
      id: object.id,
      name: object.name,
      file: `layers/${object.id}.png`,
    })),
    paths,
    drawOrder: paths.map((path) => path.id),
  };
  writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify(handoff, null, 2)}\n`);
  const imported = importPreparedScene(dir);
  if (!imported.ok) throw new Error(JSON.stringify(imported.errors));
  return remasterScene(imported.scene, options.sceneId ?? 'scn_wait', options.name ?? 'Wait');
}

/**
 * Narration words placed on exact ticks. A word runs until the next one starts,
 * or for 0.4 s when it is the last.
 * @param {ReadonlyArray<{ text: string, startTicks: number }>} words
 */
export function wordList(words) {
  return words.map((word, index) => {
    const next = words[index + 1]?.startTicks ?? word.startTicks + 240;
    return {
      text: word.text,
      startSeconds: word.startTicks / TICKS_PER_SECOND,
      endSeconds: Math.min(next, word.startTicks + 240) / TICKS_PER_SECOND,
    };
  });
}

/**
 * A project session with a 20 s narration and the given words on exact ticks.
 * @param {string} dir
 * @param {ReadonlyArray<{ text: string, startTicks: number }>} words
 * @param {ReadonlyArray<{ scene: import('../../scene/import-prepared-scene.js').Scene, cueTicks?: number }>} entries
 */
export function sessionWithWords(dir, words, entries) {
  const session = new ProjectSession();
  const created = session.create('prj_pen_wait', 'Pen wait', entries);
  if (!created.ok) throw new Error(JSON.stringify(created.errors));
  mkdirSync(dir, { recursive: true });
  const wav = join(dir, 'voice.wav');
  writeFileSync(wav, buildPcmWav({ durationTicks: 20 * TICKS_PER_SECOND, sampleRate: 44100, channels: 1 }));
  const audio = session.importNarration(wav);
  if (!audio.ok || !session.project?.narration) throw new Error(JSON.stringify(audio.errors));
  const path = join(dir, 'words.json');
  writeFileSync(path, `${JSON.stringify({
    narrationSha256: session.project.narration.sha256,
    engine: 'fixture-aligner',
    model: 'hand-timed',
    words: wordList(words),
  })}\n`);
  const imported = session.importNarrationWords(path);
  if (!imported.ok) throw new Error(JSON.stringify(imported.errors));
  for (const [index, word] of words.entries()) {
    const stored = session.project.narration.words?.[index].startTicks;
    if (stored !== word.startTicks) {
      throw new Error(`word ${index} "${word.text}" landed on tick ${stored}, not ${word.startTicks}`);
    }
  }
  return session;
}
