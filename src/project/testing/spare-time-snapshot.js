// @ts-check
// Timing snapshots for the fits decision 0043 must leave alone (card C060).
//
// `fixtures/anchored-fit/spare-time-timing.json` holds what these cases produced
// on `origin/main` before the spare-time change, with `src/project/cues.js`
// unchanged. Each case has fill sweeps in the second run and, when it has
// anchors, a wait before that run. The pen minimum is below the 30% band in the
// anchored cases, so the fit has real spare time, and the unanchored cases never
// reach the anchored fit. The branch must reproduce the output tick for tick.
//
// Only public APIs are used, so the same file runs on `origin/main` and on the
// branch.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProject, fitSceneDrawWindow } from '../index.js';
import { fillSweepScene } from './fill-sweep-scenes.js';
import { sessionWithWords } from './pen-wait-scenes.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SPARE_TIME_FIXTURE = join(ROOT, 'fixtures', 'anchored-fit', 'spare-time-timing.json');

/** The two words the anchored cases tie their objects to. */
export const SPARE_TIME_WORDS = [
  { text: 'first', startTicks: 1000 },
  { text: 'second', startTicks: 1300 },
];

/**
 * What a fit left in the project, as plain data, with every report field the
 * fit returns, so a changed report shows up as a changed fixture.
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
    waits: result.waits ?? null,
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
 * Fit the fill-sweep scene with both objects tied to a word.
 * @param {string} dir
 * @param {number} windowTicks
 * @param {import('./fill-sweep-scenes.js').HopKind} hop
 */
function anchoredFit(dir, windowTicks, hop) {
  const session = sessionWithWords(dir, SPARE_TIME_WORDS, [{ scene: fillSweepScene(dir, { hop }) }]);
  must(session.setObjectAnchor('scn_wait', 'lyr_first', 0), 'anchor first');
  must(session.setObjectAnchor('scn_wait', 'lyr_second', 1), 'anchor second');
  const fitted = must(session.fitSceneDrawWindow('scn_wait', windowTicks), 'anchored fit');
  return { result: fitted, snapshot: snapshot(/** @type {any} */ (session.project), fitted) };
}

/**
 * Fit the same scene with no anchors, the fit every scene without a word tie uses.
 * @param {string} dir
 * @param {number} windowTicks
 */
function plainFit(dir, windowTicks) {
  const created = must(createProject('prj_spare', 'Spare', [{ scene: fillSweepScene(dir) }]), 'create');
  const fitted = must(fitSceneDrawWindow(created.project, 'scn_wait', windowTicks), 'plain fit');
  return { result: fitted, snapshot: snapshot(fitted.project, fitted) };
}

/**
 * Every case: the fit result and what it left in the project.
 * @returns {Record<string, { result: Record<string, any>, snapshot: ReturnType<typeof snapshot> }>}
 */
export function spareTimeCases() {
  const dir = mkdtempSync(join(tmpdir(), 'spare-time-'));
  try {
    return {
      // 30% of 6,000 ticks is 1,800, above the 1,640 the pen needs: 160 ticks of
      // real spare time, and the old line adds the 40-tick lift between the runs.
      bandAboveFarHop: anchoredFit(join(dir, 'a'), 6000, 'far'),
      // The same with a 20-tick lift between the runs.
      bandAboveShortHop: anchoredFit(join(dir, 'b'), 6000, 'short'),
      // No anchors: the unanchored fit, with spare time and without.
      noAnchorsBandAbove: plainFit(join(dir, 'c'), 6000),
      noAnchorsPenMinimumAbove: plainFit(join(dir, 'd'), 4000),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The part of every case that is compared with the fixture.
 * @returns {Record<string, ReturnType<typeof snapshot>>}
 */
export function spareTimeSnapshots() {
  return Object.fromEntries(
    Object.entries(spareTimeCases()).map(([name, found]) => [name, found.snapshot]),
  );
}
