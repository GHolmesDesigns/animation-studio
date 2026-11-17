// @ts-check
// Timing snapshots for fits where no drawn object has to wait for the pen
// (card C059).
//
// `fixtures/anchored-fit/free-pen-timing.json` holds what these cases produced
// on `origin/main` before the wait-for-the-pen rule existed. Each case is a
// scene with no anchors, or with anchors whose words all arrive with the pen
// free. The branch must reproduce that output tick for tick: the rule only
// changes a fit that used to refuse with `anchor.too-short`.
//
// Only public APIs are used, so the same file runs on `origin/main` and on the
// branch. It records no `waits`, because `origin/main` has none.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPreparedScene, TICKS_PER_FRAME } from '../../scene/index.js';
import { createProject, fitSceneDrawWindow, remasterScene } from '../index.js';
import { objectsScene, sessionWithWords } from './pen-wait-scenes.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PREPARED = join(ROOT, 'fixtures', 'prepared-scene');
export const WINDOW_TICKS = 300 * TICKS_PER_FRAME;
const WIPE = /** @type {const} */ ({
  mode: 'wipe',
  direction: 'left-to-right',
  durationTicks: 15 * TICKS_PER_FRAME,
});

/**
 * What a fit left in the project, as plain data. Report fields that exist on
 * `origin/main` are included so a changed report shows up as a changed fixture.
 * @param {import('../io.js').Project} project
 * @param {Record<string, any>} result
 */
function snapshot(project, result) {
  const entry = project.scenes[0];
  return {
    mode: result.mode ?? null,
    windowTicks: result.windowTicks ?? null,
    drawingTicks: result.drawingTicks ?? null,
    pauses: result.pauses ?? null,
    coStarts: result.coStarts ?? null,
    durationFits: result.durationFits ?? null,
    objectCues: entry.objectCues.map((cue) => ({
      layerId: cue.layerId,
      cueTicks: cue.cueTicks,
      drawDurationTicks: cue.drawDurationTicks,
      reveal: { ...cue.reveal },
      anchor: cue.anchor,
    })),
    timing: {
      durationTicks: entry.timing.durationTicks,
      strokes: entry.timing.strokes.map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]),
    },
    reveals: (entry.timeline.reveals ?? []).map((reveal) => ({ ...reveal })),
  };
}

/**
 * @param {{ ok: boolean, errors?: unknown }} outcome
 * @param {string} label
 */
function must(outcome, label) {
  if (!outcome.ok) throw new Error(`${label}: ${JSON.stringify(outcome.errors)}`);
  return /** @type {any} */ (outcome);
}

/**
 * A scene with a character-sized head, a torso, arms and a background, the
 * shape C055's scene 003 has.
 * @param {string} dir
 */
function characterScene(dir) {
  return objectsScene(dir, [
    { id: 'lyr_head', name: '02-head', ticks: 606 },
    { id: 'lyr_torso', name: '04-torso', ticks: 120 },
    { id: 'lyr_arms', name: '05-arms-hands', ticks: 300 },
    { id: 'lyr_bg', name: '30-whiteboard', ticks: 200 },
  ]);
}

/**
 * Every free-pen case: the fit result and what it left in the project.
 * @returns {Record<string, { result: Record<string, any>, snapshot: ReturnType<typeof snapshot> }>}
 */
export function freePenCases() {
  /** @type {Record<string, { result: Record<string, any>, snapshot: ReturnType<typeof snapshot> }>} */
  const cases = {};
  const dir = mkdtempSync(join(tmpdir(), 'free-pen-'));
  try {
    // No anchors at all, on a scene whose objects need real pen time.
    const plain = must(createProject('prj_plain', 'Plain', [{ scene: characterScene(join(dir, 'a')) }]), 'create');
    const plainFit = must(fitSceneDrawWindow(plain.project, 'scn_wait', WINDOW_TICKS), 'plain paced');
    cases.noAnchorsPaced = { result: plainFit, snapshot: snapshot(plainFit.project, plainFit) };

    // Words 3 s apart: the head and torso finish long before the arms' word.
    const far = sessionWithWords(join(dir, 'b'), [
      { text: 'The', startTicks: 1200 },
      { text: 'work', startTicks: 4200 },
    ], [{ scene: characterScene(join(dir, 'b')) }]);
    must(far.setObjectAnchor('scn_wait', 'lyr_head', 0), 'far head');
    must(far.setObjectAnchor('scn_wait', 'lyr_arms', 1), 'far arms');
    const farFit = must(far.fitSceneDrawWindow('scn_wait', WINDOW_TICKS), 'far fit');
    cases.anchorsFarApart = { result: farFit, snapshot: snapshot(/** @type {any} */ (far.project), farFit) };

    // The head and torso have spare time before the arms' word, so they slow to
    // end exactly on that word. The pen is free at the word with no lift left over.
    const slowed = sessionWithWords(join(dir, 'c'), [
      { text: 'The', startTicks: 0 },
      { text: 'work', startTicks: 900 },
    ], [{ scene: characterScene(join(dir, 'c')) }]);
    must(slowed.setObjectAnchor('scn_wait', 'lyr_head', 0), 'slowed head');
    must(slowed.setObjectAnchor('scn_wait', 'lyr_arms', 1), 'slowed arms');
    const slowedFit = must(slowed.fitSceneDrawWindow('scn_wait', WINDOW_TICKS), 'slowed fit');
    cases.runSlowedToNextWord = { result: slowedFit, snapshot: snapshot(/** @type {any} */ (slowed.project), slowedFit) };

    // Two objects on one word (C058), then a word far enough away.
    const same = sessionWithWords(join(dir, 'd'), [
      { text: 'The', startTicks: 1200 },
      { text: 'work', startTicks: 5000 },
    ], [{ scene: characterScene(join(dir, 'd')) }]);
    must(same.setObjectAnchor('scn_wait', 'lyr_head', 0), 'same head');
    must(same.setObjectAnchor('scn_wait', 'lyr_torso', 0), 'same torso');
    must(same.setObjectAnchor('scn_wait', 'lyr_arms', 1), 'same arms');
    const sameFit = must(same.fitSceneDrawWindow('scn_wait', WINDOW_TICKS), 'same fit');
    cases.sameWordThenFreeAnchor = { result: sameFit, snapshot: snapshot(/** @type {any} */ (same.project), sameFit) };

    // An anchored wipe runs while the pen draws the head.
    const reveal = sessionWithWords(join(dir, 'e'), [
      { text: 'The', startTicks: 1200 },
      { text: 'and', startTicks: 1500 },
      { text: 'work', startTicks: 4200 },
    ], [{ scene: characterScene(join(dir, 'e')) }]);
    must(reveal.setObjectReveal('scn_wait', 'lyr_bg', WIPE), 'reveal wipe');
    must(reveal.setObjectAnchor('scn_wait', 'lyr_head', 0), 'reveal head');
    must(reveal.setObjectAnchor('scn_wait', 'lyr_bg', 1), 'reveal bg');
    must(reveal.setObjectAnchor('scn_wait', 'lyr_arms', 2), 'reveal arms');
    const revealFit = must(reveal.fitSceneDrawWindow('scn_wait', WINDOW_TICKS), 'reveal fit');
    cases.anchoredWipeWhileDrawing = { result: revealFit, snapshot: snapshot(/** @type {any} */ (reveal.project), revealFit) };

    // The prepared-scene fixture with two anchors whose words are far apart.
    const imported = importPreparedScene(PREPARED);
    if (!imported.ok) throw new Error(JSON.stringify(imported.errors));
    const prepared = sessionWithWords(join(dir, 'f'), [
      { text: 'the', startTicks: 1200 },
      { text: 'later', startTicks: 4200 },
    ], [{ scene: remasterScene(imported.scene, 'scn_intro', 'Intro') }]);
    must(prepared.setObjectAnchor('scn_intro', 'lyr_desk', 0), 'prepared desk');
    must(prepared.setObjectAnchor('scn_intro', 'lyr_cards', 1), 'prepared cards');
    const preparedFit = must(prepared.fitSceneDrawWindow('scn_intro', WINDOW_TICKS), 'prepared fit');
    cases.preparedSceneTwoAnchors = { result: preparedFit, snapshot: snapshot(/** @type {any} */ (prepared.project), preparedFit) };

    // Words on the project and no object tied to any of them.
    const idle = sessionWithWords(join(dir, 'g'), [
      { text: 'The', startTicks: 1200 },
      { text: 'work', startTicks: 4200 },
    ], [{ scene: characterScene(join(dir, 'g')) }]);
    const idleFit = must(idle.fitSceneDrawWindow('scn_wait', WINDOW_TICKS), 'idle fit');
    cases.wordsWithNoAnchors = { result: idleFit, snapshot: snapshot(/** @type {any} */ (idle.project), idleFit) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return cases;
}

/**
 * The part of every case that is compared with the fixture.
 * @returns {Record<string, ReturnType<typeof snapshot>>}
 */
export function freePenSnapshots() {
  return Object.fromEntries(
    Object.entries(freePenCases()).map(([name, found]) => [name, found.snapshot]),
  );
}

export const FREE_PEN_FIXTURE = join(ROOT, 'fixtures', 'anchored-fit', 'free-pen-timing.json');
