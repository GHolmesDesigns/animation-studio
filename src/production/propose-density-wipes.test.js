// @ts-check
// C084 / decision 0058: fewest density wipes, tie order, refusals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProject } from '../project/index.js';
import { TICKS_PER_SECOND } from '../scene/timeline.js';
import { objectsScene, sessionWithWords } from '../project/testing/pen-wait-scenes.js';
import {
  applyDensityWipes,
  combinations,
  densityWipeCandidates,
  drawNumberOf,
  DENSITY_WIPE_CANDIDATE_LIMIT,
  proposeDensityWipes,
} from './propose-density-wipes.js';

const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/**
 * @param {string} dir
 * @param {ReadonlyArray<{ id: string, name: string, ticks: number }>} objects
 */
function projectOf(dir, objects) {
  const scene = objectsScene(dir, objects, { sceneId: 'scn_001', name: 'Dense' });
  const created = createProject('prj_dense', 'Dense', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.ok ? null : created.errors));
  return created.project;
}

test('combinations lists every k-subset in stable order', () => {
  assert.deepEqual(combinations(['a', 'b', 'c'], 2), [
    ['a', 'b'], ['a', 'c'], ['b', 'c'],
  ]);
  assert.deepEqual(combinations(['a', 'b'], 0), [[]]);
  assert.deepEqual(combinations(['a'], 2), []);
});

test('drawNumberOf reads the numeric layer prefix', () => {
  assert.equal(drawNumberOf('10-desk-front'), 10);
  assert.equal(drawNumberOf('01-character'), 1);
  assert.equal(drawNumberOf('no-number'), Number.POSITIVE_INFINITY);
});

test('candidates omit any layer with a plan reveal, including mode draw', () => {
  const dir = mkdtempSync(join(tmpdir(), 'density-cand-'));
  try {
    const project = projectOf(dir, [
      { id: 'lyr_a', name: '10-desk', ticks: 100 },
      { id: 'lyr_b', name: '20-shelf', ticks: 100 },
      { id: 'lyr_c', name: '01-character', ticks: 100 },
    ]);
    const scene = project.scenes[0].scene;
    assert.deepEqual(
      densityWipeCandidates(scene, {
        '20-shelf': { reveal: { mode: 'wipe', direction: 'left-to-right' } },
        '01-character': { reveal: { mode: 'draw' } },
      }),
      ['10-desk'],
    );
    assert.deepEqual(densityWipeCandidates(scene, {}), ['10-desk', '20-shelf', '01-character']);
  } finally {
    cleanup(dir);
  }
});

test('the fewest wipe set is proposed; ties keep character layers drawn and prefer lower draw numbers', () => {
  // Three 1.2 s objects in a 4 s window: 80% is 3.2 s, so all three refuse.
  // One wipe still trips the wipe+2 s hold gate. Two wipes leave 1.2 s of pen,
  // which fits. Among two-wipe sets, keep the character drawn.
  const dir = mkdtempSync(join(tmpdir(), 'density-search-'));
  try {
    const ticks = Math.round(1.2 * TICKS_PER_SECOND);
    const project = projectOf(dir, [
      { id: 'lyr_char', name: '01-character', ticks },
      { id: 'lyr_desk', name: '10-desk', ticks },
      { id: 'lyr_shelf', name: '20-shelf', ticks },
    ]);
    const windowTicks = 4 * TICKS_PER_SECOND;
    const result = proposeDensityWipes({
      project,
      sceneId: 'scn_001',
      planScene: {
        id: '001',
        objects: { '01-character': { character: true } },
      },
      windowTicks,
    });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
    assert.ok(result.ok && result.proposal);
    assert.deepEqual(result.proposal.layers, ['10-desk', '20-shelf']);
    assert.equal(result.proposal.wipes.every((w) => w.setBy === 'rule'), true);
    assert.equal(result.proposal.wipes.every((w) => w.reveal.mode === 'wipe'), true);
    assert.ok(result.proposal.needSecondsBefore > result.proposal.availableSecondsBefore);
    assert.ok(result.proposal.needSecondsAfter <= result.proposal.availableSecondsAfter);
  } finally {
    cleanup(dir);
  }
});

test('a character layer is wiped only when no equal-size set without it fits', () => {
  // Two 2.2 s objects in a 5 s window: 80% is 4 s, so both refuse. Wiping
  // either one leaves 2.2 s under the wipe+2 s hold (max pen 2.5 s). Prefer
  // wiping the non-character.
  const dir = mkdtempSync(join(tmpdir(), 'density-char-'));
  try {
    const ticks = Math.round(2.2 * TICKS_PER_SECOND);
    const project = projectOf(dir, [
      { id: 'lyr_char', name: '01-character', ticks },
      { id: 'lyr_desk', name: '10-desk', ticks },
    ]);
    const windowTicks = 5 * TICKS_PER_SECOND;
    const result = proposeDensityWipes({
      project,
      sceneId: 'scn_001',
      planScene: {
        id: '001',
        objects: { '01-character': { character: true } },
      },
      windowTicks,
    });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
    assert.ok(result.ok && result.proposal);
    assert.deepEqual(result.proposal.layers, ['10-desk']);
  } finally {
    cleanup(dir);
  }
});

test('a plan reveal mode draw is never proposed; wiping other candidates can still rescue the scene', () => {
  const dir = mkdtempSync(join(tmpdir(), 'density-draw-'));
  try {
    const ticks = Math.round(1.2 * TICKS_PER_SECOND);
    const project = projectOf(dir, [
      { id: 'lyr_keep', name: '01-keep', ticks },
      { id: 'lyr_desk', name: '10-desk', ticks },
      { id: 'lyr_shelf', name: '20-shelf', ticks },
    ]);
    const windowTicks = 4 * TICKS_PER_SECOND;
    const result = proposeDensityWipes({
      project,
      sceneId: 'scn_001',
      planScene: {
        id: '001',
        objects: { '01-keep': { reveal: { mode: 'draw' } } },
      },
      windowTicks,
    });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
    assert.ok(result.ok && result.proposal);
    assert.equal(result.proposal.layers.includes('01-keep'), false);
    assert.deepEqual(result.proposal.layers, ['10-desk', '20-shelf']);
  } finally {
    cleanup(dir);
  }
});

test('more than 12 candidates is refused with the count; wiping every candidate and still dense names the scene', () => {
  const dir = mkdtempSync(join(tmpdir(), 'density-refuse-'));
  try {
    const many = Array.from({ length: DENSITY_WIPE_CANDIDATE_LIMIT + 1 }, (_, i) => ({
      id: `lyr_${i}`,
      name: `${String(i + 1).padStart(2, '0')}-layer`,
      ticks: 40,
    }));
    const crowded = projectOf(dir, many);
    const tooMany = proposeDensityWipes({
      project: crowded,
      sceneId: 'scn_001',
      planScene: { id: '001', objects: {} },
      windowTicks: 2 * TICKS_PER_SECOND,
    });
    assert.equal(tooMany.ok, false);
    assert.equal(tooMany.ok === false && tooMany.errors[0].code, 'density.too-many-candidates');
    assert.match(tooMany.ok === false ? tooMany.errors[0].message : '', /13 density-wipe candidates/);
    assert.match(tooMany.ok === false ? tooMany.errors[0].message : '', /Nothing was exported/);

    // A pinned draw layer alone exceeds the 80% share; wiping every candidate
    // cannot remove it, so the scene stays refused.
    const pinned = Math.round(3 * TICKS_PER_SECOND);
    const stuck = projectOf(join(dir, 'stuck'), [
      { id: 'lyr_pin', name: '01-pinned', ticks: pinned },
      { id: 'lyr_a', name: '10-a', ticks: 80 },
      { id: 'lyr_b', name: '20-b', ticks: 80 },
    ]);
    const still = proposeDensityWipes({
      project: stuck,
      sceneId: 'scn_001',
      planScene: {
        id: '006',
        objects: { '01-pinned': { reveal: { mode: 'draw' } } },
      },
      windowTicks: 3 * TICKS_PER_SECOND,
    });
    assert.equal(still.ok, false, JSON.stringify(still.ok ? still.proposal : still.errors));
    assert.equal(still.ok === false && still.errors[0].code, 'density.still-too-dense');
    assert.match(still.ok === false ? still.errors[0].message : '', /Scene 006: wiping every candidate does not fit/);
  } finally {
    cleanup(dir);
  }
});

test('a scene that already fits proposes no wipes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'density-fit-'));
  try {
    const project = projectOf(dir, [
      { id: 'lyr_a', name: '10-a', ticks: 60 },
    ]);
    const result = proposeDensityWipes({
      project,
      sceneId: 'scn_001',
      planScene: { id: '001', objects: {} },
      windowTicks: 5 * TICKS_PER_SECOND,
    });
    assert.equal(result.ok, true);
    assert.equal(result.ok && result.proposal, null);
  } finally {
    cleanup(dir);
  }
});

test('the same dense scene proposed twice gives the same wipe set', () => {
  const dir = mkdtempSync(join(tmpdir(), 'density-idem-'));
  try {
    const ticks = Math.round(1.2 * TICKS_PER_SECOND);
    const objects = [
      { id: 'lyr_char', name: '01-character', ticks },
      { id: 'lyr_desk', name: '10-desk', ticks },
      { id: 'lyr_shelf', name: '20-shelf', ticks },
    ];
    const a = proposeDensityWipes({
      project: projectOf(join(dir, 'a'), objects),
      sceneId: 'scn_001',
      planScene: { id: '001', objects: { '01-character': { character: true } } },
      windowTicks: 4 * TICKS_PER_SECOND,
    });
    const b = proposeDensityWipes({
      project: projectOf(join(dir, 'b'), objects),
      sceneId: 'scn_001',
      planScene: { id: '001', objects: { '01-character': { character: true } } },
      windowTicks: 4 * TICKS_PER_SECOND,
    });
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    assert.deepEqual(a.ok && a.proposal, b.ok && b.proposal);
  } finally {
    cleanup(dir);
  }
});

test('produce fit recovery: propose, apply, record proposal.json, then fit succeeds', () => {
  // Mirrors the produce.js fit step on a dense objectsScene (the numbered-layers
  // fixture is too short to trip share density in a recoverable window).
  const dir = mkdtempSync(join(tmpdir(), 'density-produce-'));
  try {
    const ticks = Math.round(1.2 * TICKS_PER_SECOND);
    const windowTicks = 4 * TICKS_PER_SECOND;
    const objects = [
      { id: 'lyr_char', name: '01-character', ticks },
      { id: 'lyr_desk', name: '10-desk', ticks },
      { id: 'lyr_shelf', name: '20-shelf', ticks },
    ];
    const session = sessionWithWords(dir, [{ text: 'Hello', startTicks: 0 }], [{
      scene: objectsScene(dir, objects, { sceneId: 'scn_001', name: 'Dense' }),
    }]);
    const planScene = { id: '001', objects: { '01-character': { character: true } } };
    const first = session.fitSceneDrawWindow('scn_001', windowTicks, { mode: 'paced' });
    assert.equal(first.ok, false);
    assert.equal(first.errors[0].code, 'duration.too-dense');

    const proposed = proposeDensityWipes({
      project: /** @type {import('../project/io.js').Project} */ (session.project),
      sceneId: 'scn_001',
      planScene,
      windowTicks,
    });
    assert.equal(proposed.ok, true, JSON.stringify(proposed.ok ? null : proposed.errors));
    assert.ok(proposed.ok && proposed.proposal);
    const density = proposed.proposal;
    assert.deepEqual(density.layers, ['10-desk', '20-shelf']);

    const applied = applyDensityWipes(session, 'scn_001', density);
    assert.equal(applied.ok, true, JSON.stringify(applied.ok ? null : applied.errors));

    /** @type {import('./propose.js').Proposal} */
    const proposal = {
      kind: 'animation-studio.produce-proposal',
      schemaVersion: 2,
      decision: '0047',
      cueRule: '0069',
      planId: 'dense_cut',
      wordsSha256: null,
      scenes: [{
        id: '001',
        cue: { ticks: 0, frame: 0, set: 'rule', step: 'first-scene', setByHand: false },
        phrase: null,
        openingWord: null,
        objects: [],
        densityWipes: density,
      }],
    };
    const proposalPath = join(dir, 'proposal.json');
    writeFileSync(proposalPath, `${JSON.stringify(proposal, null, 2)}\n`);
    const again = join(dir, 'proposal-again.json');
    writeFileSync(again, `${JSON.stringify(proposal, null, 2)}\n`);
    assert.equal(readFileSync(proposalPath, 'utf8'), readFileSync(again, 'utf8'));

    const fitted = session.fitSceneDrawWindow('scn_001', windowTicks, { mode: 'paced' });
    assert.equal(fitted.ok, true, JSON.stringify(fitted.ok ? null : fitted.errors));
    const cues = session.project?.scenes[0].objectCues ?? [];
    assert.equal(cues.find((c) => c.layerId === 'lyr_char')?.reveal.mode, 'draw');
    assert.equal(cues.find((c) => c.layerId === 'lyr_desk')?.reveal.mode, 'wipe');
    assert.equal(cues.find((c) => c.layerId === 'lyr_shelf')?.reveal.mode, 'wipe');
  } finally {
    cleanup(dir);
  }
});
