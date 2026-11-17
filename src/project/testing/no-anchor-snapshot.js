// @ts-check
// Timing snapshots for scenes that carry no word anchors (card C058).
//
// `fixtures/anchored-fit/no-anchor-timing.json` holds the output of these cases
// as produced by the code before same-word co-starts and scene-window fitting
// existed. A scene with no anchors must keep producing exactly that output.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene, TICKS_PER_FRAME, TICKS_PER_SECOND } from '../../scene/index.js';
import {
  ProjectSession, createProject, fitSceneDrawWindow, remasterScene, setObjectReveal,
} from '../index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const WINDOW_TICKS = 300 * TICKS_PER_FRAME;

/** @returns {import('../../scene/import-prepared-scene.js').Scene} */
function scene() {
  const imported = importPreparedScene(FIXTURE);
  if (!imported.ok) throw new Error(JSON.stringify(imported.errors));
  return remasterScene(imported.scene, 'scn_intro', 'Intro');
}

/**
 * What a fit left in the project, as plain data.
 * @param {import('../io.js').Project} project
 * @param {{ drawingTicks?: number, windowTicks?: number, mode?: string }} result
 */
function snapshot(project, result) {
  const entry = project.scenes[0];
  return {
    mode: result.mode ?? null,
    windowTicks: result.windowTicks ?? null,
    drawingTicks: result.drawingTicks ?? null,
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
 * @template T
 * @param {{ ok: boolean, errors?: unknown }} outcome
 * @param {string} label
 * @returns {T}
 */
function must(outcome, label) {
  if (!outcome.ok) throw new Error(`${label}: ${JSON.stringify(outcome.errors)}`);
  return /** @type {T} */ (/** @type {unknown} */ (outcome));
}

/**
 * Every no-anchor case, keyed by name. Each is a fit of the prepared-scene
 * fixture into a 300-frame window.
 */
export function noAnchorSnapshots() {
  /** @type {Record<string, ReturnType<typeof snapshot>>} */
  const cases = {};

  const plain = must(createProject('prj_plain', 'Plain', [{ scene: scene() }]), 'create');
  const paced = must(fitSceneDrawWindow(plain.project, 'scn_intro', WINDOW_TICKS), 'paced');
  cases.paced = snapshot(paced.project, paced);

  const compressed = must(
    fitSceneDrawWindow(plain.project, 'scn_intro', WINDOW_TICKS, { mode: 'compressed' }),
    'compressed',
  );
  cases.compressed = snapshot(compressed.project, compressed);

  const wiped = must(setObjectReveal(plain.project, 'scn_intro', 'lyr_laptop', {
    mode: 'wipe',
    direction: 'left-to-right',
    durationTicks: 15 * TICKS_PER_FRAME,
  }), 'wipe');
  const faded = must(setObjectReveal(wiped.project, 'scn_intro', 'lyr_cards', {
    mode: 'fade',
    direction: null,
    durationTicks: 10 * TICKS_PER_FRAME,
  }), 'fade');
  const revealed = must(fitSceneDrawWindow(faded.project, 'scn_intro', WINDOW_TICKS), 'revealed');
  cases.pacedWipeAndFade = snapshot(revealed.project, revealed);

  // Narration words on the project, but no object tied to any of them.
  const dir = mkdtempSync(join(tmpdir(), 'no-anchor-'));
  try {
    const session = new ProjectSession();
    must(session.create('prj_words', 'Words', [{ scene: scene() }]), 'create words');
    const wav = join(dir, 'voice.wav');
    writeFileSync(wav, buildPcmWav({ durationTicks: 20 * TICKS_PER_SECOND, sampleRate: 44100, channels: 1 }));
    must(session.importNarration(wav), 'narration');
    const path = join(dir, 'words.json');
    writeFileSync(path, `${JSON.stringify({
      narrationSha256: session.project?.narration?.sha256,
      engine: 'fixture-aligner',
      model: 'hand-timed',
      words: [
        { text: 'open', startSeconds: 0, endSeconds: 0.4 },
        { text: 'late', startSeconds: 9.6, endSeconds: 9.9 },
      ],
    })}\n`);
    must(session.importNarrationWords(path), 'words');
    const fitted = must(session.fitSceneDrawWindow('scn_intro', WINDOW_TICKS), 'words fit');
    cases.pacedWithWordsNoAnchors = snapshot(
      /** @type {import('../io.js').Project} */ (session.project),
      fitted,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return cases;
}

export const NO_ANCHOR_FIXTURE = join(ROOT, 'fixtures', 'anchored-fit', 'no-anchor-timing.json');
