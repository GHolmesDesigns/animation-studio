// @ts-check
// Test-only: save the motion-report fixture scene as a project whose narration
// has three timed words, with the objects tied to the words a test names.
//
// The fixture cut's video starts are fixed: Character at frame 10, Prop at
// frame 55. The words, in frames (fixtures/motion-report*/expected-flags.json):
// 0 "Character" at 10, 1 "early" at 39, 2 "Prop" at 40.
//
// By default the cues are the fixture's own: Character at tick 0 and Prop right
// after it, both on their natural, very short drawing times, so the pen is free
// at every word. `busy: true` makes Character draw from tick 160 to tick 1160
// (frames 8 to 58), so the pen is drawing Character at all three words and Prop
// follows it.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPcmWav, importPreparedScene } from '../../scene/index.js';
import { ProjectSession, createProject, remasterScene, saveProject } from '../../project/index.js';
import { resolveTimeline, TICKS_PER_FRAME, TICKS_PER_SECOND } from '../../scene/timeline.js';

/** Ticks Character draws for when `busy` is set. */
export const BUSY_CHARACTER_START_TICKS = 160;
export const BUSY_CHARACTER_DRAW_TICKS = 1000;

/**
 * @param {string} inputDir A copy of the fixture: `scene/`, `expected-flags.json`.
 */
export function readFixtureFlags(inputDir) {
  return JSON.parse(readFileSync(join(inputDir, 'expected-flags.json'), 'utf8'));
}

/**
 * Save the fixture scene as a project.
 *
 * @param {{
 *   inputDir: string,
 *   workDir: string,
 *   anchors?: { character: number | null, prop: number | null },
 *   words?: boolean,
 *   busy?: boolean,
 *   sceneCueTicks?: number,
 * }} options `anchors` are word indexes. `words: false` saves a project with no
 *   narration at all (nothing can be anchored). `sceneCueTicks` puts the scene
 *   at that tick on the narration clock; the default is 0.
 * @returns {string} The project folder.
 */
export function saveFixtureProject(options) {
  const {
    inputDir, workDir, anchors = { character: null, prop: null }, words = true,
    busy = false, sceneCueTicks = 0,
  } = options;
  mkdirSync(workDir, { recursive: true });
  const imported = importPreparedScene(join(inputDir, 'scene'));
  if (!imported.ok) throw new Error(JSON.stringify(imported.errors));
  const scene = remasterScene(imported.scene, 'scene', 'Scene');
  const projectDir = join(workDir, 'project');

  if (!words) {
    const created = createProject('prj_no_words', 'No words', [{ scene }]);
    if (!created.ok) throw new Error(JSON.stringify(created.errors));
    const saved = saveProject(projectDir, created.project);
    if (!saved.ok) throw new Error(JSON.stringify(saved.errors));
    return projectDir;
  }

  const natural = resolveTimeline(scene);
  const naturalCharacterEnd = natural.strokes.find((s) => s.pathId === 'pth_a')?.endTicks ?? 20;
  const objectCues = busy
    ? [
      {
        layerId: 'lyr_character',
        cueTicks: BUSY_CHARACTER_START_TICKS,
        drawDurationTicks: BUSY_CHARACTER_DRAW_TICKS,
      },
      {
        layerId: 'lyr_prop',
        cueTicks: BUSY_CHARACTER_START_TICKS + BUSY_CHARACTER_DRAW_TICKS,
        drawDurationTicks: null,
      },
    ]
    : [
      { layerId: 'lyr_character', cueTicks: 0, drawDurationTicks: null },
      { layerId: 'lyr_prop', cueTicks: naturalCharacterEnd, drawDurationTicks: null },
    ];
  const session = new ProjectSession();
  const created = session.create('prj_motion_words', 'Motion words', [{
    scene,
    objectCues,
    ...(sceneCueTicks === 0 ? {} : { cueTicks: sceneCueTicks }),
  }]);
  if (!created.ok) throw new Error(JSON.stringify(created.errors));

  const wav = join(workDir, 'voice.wav');
  writeFileSync(wav, buildPcmWav({ durationTicks: 5 * TICKS_PER_SECOND, sampleRate: 44100, channels: 1 }));
  const audio = session.importNarration(wav);
  if (!audio.ok) throw new Error(JSON.stringify(audio.errors));

  const flags = readFixtureFlags(inputDir);
  const secondsOfFrame = (frame) => (frame * TICKS_PER_FRAME) / TICKS_PER_SECOND;
  const timings = join(workDir, 'words.json');
  writeFileSync(timings, `${JSON.stringify({
    narrationSha256: session.project?.narration?.sha256,
    engine: 'fixture-aligner',
    model: 'hand-timed',
    words: [
      {
        text: 'Character',
        startSeconds: secondsOfFrame(flags.characterWordFrame),
        endSeconds: secondsOfFrame(flags.characterWordFrame + 10),
      },
      {
        text: 'early',
        startSeconds: secondsOfFrame(flags.propEarlyWordFrame),
        endSeconds: secondsOfFrame(flags.propEarlyWordFrame + 0.5),
      },
      {
        text: 'Prop',
        startSeconds: secondsOfFrame(flags.propWordFrame),
        endSeconds: secondsOfFrame(flags.propWordFrame + 10),
      },
    ],
  })}\n`);
  const imported2 = session.importNarrationWords(timings);
  if (!imported2.ok) throw new Error(JSON.stringify(imported2.errors));

  for (const [layerId, wordIndex] of [
    ['lyr_character', anchors.character],
    ['lyr_prop', anchors.prop],
  ]) {
    if (wordIndex === null) continue;
    const tied = session.setObjectAnchor('scene', layerId, wordIndex);
    if (!tied.ok) throw new Error(JSON.stringify(tied.errors));
  }
  const saved = session.save(projectDir);
  if (!saved.ok) throw new Error(JSON.stringify(saved.errors));
  return projectDir;
}
