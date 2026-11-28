import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTarget, renderFrame } from '../scene/render-frame.js';
import { importPreparedScene, TICKS_PER_FRAME } from '../scene/index.js';
import { createProject, loadProject, remasterScene, saveProject, setObjectReveal, setObjectVisibleFrom } from './index.js';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'prepared-scene');

test('a held layer is off screen before its tick and on screen from it, and it is not a reveal', () => {
  const timeline = {
    sceneId: 'scn_hold',
    canvas: { width: 1, height: 1 },
    fps: 30,
    ticksPerSecond: 600,
    ticksPerFrame: 20,
    durationTicks: 40 * TICKS_PER_FRAME,
    durationFrames: 40,
    strokes: [],
    paintOrder: [],
    appears: [{ layerId: 'lyr_logo', ticks: 21 * TICKS_PER_FRAME }],
  };
  const rasters = new Map([['lyr_logo', {
    id: 'lyr_logo',
    stackIndex: 0,
    bounds: { x: 0, y: 0, width: 1, height: 1 },
    width: 1,
    height: 1,
    data: Uint8Array.of(10, 20, 30, 255),
    revealBrushDiameterPx: 6,
  }]]);
  const before = renderFrame(createTarget(1, 1), timeline, 20, rasters);
  assert.deepEqual([...before.data], [255, 255, 255, 255], 'absent on the frame before the word');
  const at = renderFrame(createTarget(1, 1), timeline, 21, rasters);
  assert.deepEqual([...at.data], [10, 20, 30, 255], 'present from the word, all at once');
  assert.equal(timeline.reveals, undefined);
});

test('holding a draw layer records visibleFromTicks and leaves the reveal on draw', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.ok ? null : imported.errors));
  if (!imported.ok) return;
  const scene = remasterScene(imported.scene, 'scn_intro', 'Intro');
  const created = createProject('prj_hold', 'Hold', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.ok ? null : created.errors));
  if (!created.ok) return;
  const held = setObjectVisibleFrom(created.project, 'scn_intro', 'lyr_cards', 21 * TICKS_PER_FRAME);
  assert.equal(held.ok, true, JSON.stringify(held.ok ? null : held.errors));
  if (!held.ok) return;
  const cue = held.project.scenes[0].objectCues.find((item) => item.layerId === 'lyr_cards');
  assert.equal(cue?.visibleFromTicks, 21 * TICKS_PER_FRAME);
  assert.equal(cue?.reveal.mode, 'draw');
  assert.equal(held.project.scenes[0].timeline.reveals?.some((reveal) => reveal.layerId === 'lyr_cards'), false);
  assert.deepEqual(
    held.project.scenes[0].timeline.appears,
    [{ layerId: 'lyr_cards', ticks: 21 * TICKS_PER_FRAME }],
  );

  const wiped = setObjectReveal(created.project, 'scn_intro', 'lyr_cards', { mode: 'wipe', direction: 'left-to-right' });
  assert.equal(wiped.ok, true, JSON.stringify(wiped.ok ? null : wiped.errors));
  if (!wiped.ok) return;
  const refused = setObjectVisibleFrom(wiped.project, 'scn_intro', 'lyr_cards', 21 * TICKS_PER_FRAME);
  assert.equal(refused.ok, false);
  if (refused.ok) return;
  assert.equal(refused.errors[0].code, 'reveal.not-draw');
  assert.equal(wiped.project.scenes[0].objectCues.find((item) => item.layerId === 'lyr_cards')?.reveal.mode, 'wipe');

  const dir = mkdtempSync(join(tmpdir(), 'visible-from-'));
  try {
    const saved = saveProject(dir, held.project);
    assert.equal(saved.ok, true, JSON.stringify(saved.ok ? null : saved.errors));
    const opened = loadProject(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.ok ? null : opened.errors));
    if (!opened.ok) return;
    const again = opened.project.scenes[0].objectCues.find((item) => item.layerId === 'lyr_cards');
    assert.equal(again?.visibleFromTicks, 21 * TICKS_PER_FRAME);
    assert.equal(again?.reveal.mode, 'draw');
    assert.deepEqual(opened.project.scenes[0].timeline.appears, [{ layerId: 'lyr_cards', ticks: 21 * TICKS_PER_FRAME }]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
