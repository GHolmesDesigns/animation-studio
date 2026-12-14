// @ts-check
// Test-only: save the motion-report fixture scene as a project whose narration
// has three timed words, with the objects tied to the words a test names.
//
// The fixture cut's video starts are fixed: Character at frame 10, Prop at
// frame 55. The words, in frames (fixtures/motion-report*/expected-flags.json):
// 0 "Character" at 10, 1 "early" at 39, 2 "Prop" at 40.
//
// The project's timeline decides whether the pen was busy at a word; the cut's
// video does not change. Both objects draw on their natural, very short times
// (40 ticks each). By default Character is cued at tick 0 and Prop right after
// it, so the pen is free at every word (ticks 200, 780 and 800). `characterCueTicks`
// moves Character, and Prop with it, so Character is drawing at a word:
// 180 puts Character's strokes over tick 200 (word 0) and 770 puts them over
// ticks 780 and 800 (words 1 and 2).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPcmWav, importPreparedScene } from '../../scene/index.js';
import { ProjectSession, createProject, remasterScene, saveProject } from '../../project/index.js';
import { resolveTimeline, TICKS_PER_FRAME, TICKS_PER_SECOND } from '../../scene/timeline.js';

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
 *   characterCueTicks?: number,
 *   propGapTicks?: number,
 *   sceneCueTicks?: number,
 *   sceneId?: string,
 *   size?: { width: number, height: number },
 * }} options `anchors` are word indexes. `words: false` saves a project with no
 *   narration at all (nothing can be anchored). `characterCueTicks` is where
 *   Character starts in the scene (Prop follows it); the default is 0.
 *   `propGapTicks` is the pen's lift between Character and Prop; the default 0
 *   makes the fixture's 300 px jump with no lift, which fails the jump row, and
 *   40 (two frames) clears it. `sceneCueTicks` puts the scene at that tick on the narration clock; the
 *   default is 0. `sceneId` is the id in the scene-starts file. The default
 *   `scene` is the excerpt-table fixture. Any other id is saved as `scn_<id>`,
 *   which the report pairs with that starts-file id and which is not in the
 *   excerpt table.
 * @returns {string} The project folder.
 */
export function saveFixtureProject(options) {
  const {
    inputDir, workDir, anchors = { character: null, prop: null }, words = true,
    characterCueTicks = 0, propGapTicks = 0, sceneCueTicks = 0, sceneId = 'scene',
    size,
  } = options;
  const projectSceneId = sceneId === 'scene' ? 'scene' : `scn_${sceneId}`;
  mkdirSync(workDir, { recursive: true });
  const imported = importPreparedScene(join(inputDir, 'scene'));
  if (!imported.ok) throw new Error(JSON.stringify(imported.errors));
  const scene = remasterScene(imported.scene, projectSceneId, 'Scene');
  const projectDir = join(workDir, 'project');

  if (!words) {
    const created = createProject('prj_no_words', 'No words', [{ scene }], size ? { size } : {});
    if (!created.ok) throw new Error(JSON.stringify(created.errors));
    const saved = saveProject(projectDir, created.project);
    if (!saved.ok) throw new Error(JSON.stringify(saved.errors));
    return projectDir;
  }

  const natural = resolveTimeline(scene);
  const naturalCharacterEnd = natural.strokes.find((s) => s.pathId === 'pth_a')?.endTicks ?? 20;
  const objectCues = [
    { layerId: 'lyr_character', cueTicks: characterCueTicks, drawDurationTicks: null },
    { layerId: 'lyr_prop', cueTicks: characterCueTicks + naturalCharacterEnd + propGapTicks, drawDurationTicks: null },
  ];
  const session = new ProjectSession();
  const created = session.create('prj_motion_words', 'Motion words', [{
    scene,
    objectCues,
    ...(sceneCueTicks === 0 ? {} : { cueTicks: sceneCueTicks }),
  }], size ? { size } : {});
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
    const tied = session.setObjectAnchor(projectSceneId, layerId, wordIndex);
    if (!tied.ok) throw new Error(JSON.stringify(tied.errors));
  }
  const saved = session.save(projectDir);
  if (!saved.ok) throw new Error(JSON.stringify(saved.errors));
  return projectDir;
}
