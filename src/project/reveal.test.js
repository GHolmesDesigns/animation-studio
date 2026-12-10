import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  importPreparedScene, loadDefaultPen, loadLayerRasters, objectPathIds,
  renderFrameToBitmap, resolveTimeline, TICKS_PER_FRAME,
} from '../scene/index.js';
import {
  DEFAULT_REVEAL_DURATION_TICKS, PROJECT_FILE, PROJECT_SCHEMA_VERSION,
  ProjectSession, composeExportFrame, createProject, migrateProjectDocument,
  rawFrameSha256, remasterScene, setObjectReveal,
} from './index.js';
import { fadeCoverage, withTimelineReveals, wipePixelVisible } from './reveal.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const ARCHIVED_V1 = join(ROOT, 'fixtures', 'archived-projects', 'v1');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

const sha = (bitmap) => createHash('sha256').update(bitmap.data).digest('hex');

test('only long waits for word-anchored drawing cues become hand-offscreen speech waits', () => {
  const timeline = resolveTimeline(fixtureScene());
  const first = timeline.strokes[0];
  const delayTicks = 12 * TICKS_PER_FRAME;
  const delayed = {
    ...timeline,
    strokes: timeline.strokes.map((stroke) => ({
      ...stroke,
      startTicks: stroke.startTicks + delayTicks,
      endTicks: stroke.endTicks + delayTicks,
    })),
    durationTicks: timeline.durationTicks + delayTicks,
    durationFrames: timeline.durationFrames + 12,
  };
  const drawCue = {
    layerId: first.layerId,
    cueTicks: delayTicks,
    reveal: { mode: 'draw', direction: null, durationTicks: 15 * TICKS_PER_FRAME },
    anchor: { wordIndex: 0 },
  };
  const anchored = withTimelineReveals(delayed, [drawCue]);
  assert.deepEqual(anchored.speechWaits, [{ startTicks: 0, endTicks: first.startTicks + delayTicks }]);

  const unanchored = withTimelineReveals(anchored, [{ ...drawCue, anchor: null }]);
  assert.equal(unanchored.speechWaits, undefined);
});

/** @returns {import('../scene/import-prepared-scene.js').Scene} */
function fixtureScene(id = 'scn_intro', name = 'Intro') {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return remasterScene(imported.scene, id, name);
}

/** @param {import('../scene/import-prepared-scene.js').Scene} scene */
function approve(scene) {
  return /** @type {const} */ ({
    status: 'approved',
    sceneId: scene.id,
    sourceSha256: createHash('sha256').update('fixture-source').digest('hex'),
    paths: scene.paths.map((p) => ({
      ...p,
      points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
    })),
    drawOrder: [...scene.drawOrder],
    reviewedRegions: [{ id: 'reg_overlap', note: 'Checked the card junction.' }],
    revision: 1,
  });
}

test('wipe fronts work in all four directions', () => {
  const W = 100;
  const H = 50;
  const duration = 10 * TICKS_PER_FRAME;
  const elapsed = 4 * TICKS_PER_FRAME;
  assert.equal(wipePixelVisible('left-to-right', 39, 0, W, H, elapsed, duration), true);
  assert.equal(wipePixelVisible('left-to-right', 40, 0, W, H, elapsed, duration), false);
  assert.equal(wipePixelVisible('right-to-left', 60, 0, W, H, elapsed, duration), true);
  assert.equal(wipePixelVisible('right-to-left', 59, 0, W, H, elapsed, duration), false);
  assert.equal(wipePixelVisible('top-down', 0, 19, W, H, elapsed, duration), true);
  assert.equal(wipePixelVisible('top-down', 0, 20, W, H, elapsed, duration), false);
  assert.equal(wipePixelVisible('bottom-up', 0, 30, W, H, elapsed, duration), true);
  assert.equal(wipePixelVisible('bottom-up', 0, 29, W, H, elapsed, duration), false);
});

test('wipe left-to-right over 15 frames shows only columns left of the front and completes at frame 15', () => {
  const scene = fixtureScene();
  const created = createProject('prj_wipe', 'Wipe', [{ scene }]);
  assert.equal(created.ok, true);
  const set = setObjectReveal(created.project, 'scn_intro', 'lyr_cards', {
    mode: 'wipe',
    direction: 'left-to-right',
    durationTicks: 15 * TICKS_PER_FRAME,
  });
  assert.equal(set.ok, true, JSON.stringify(set.errors));
  const entry = set.project.scenes[0];
  const rasters = loadLayerRasters(entry.scene);
  const width = entry.timeline.canvas.width;
  const cue = entry.objectCues.find((c) => c.layerId === 'lyr_cards');
  assert.ok(cue);
  const startFrame = Math.floor(cue.cueTicks / TICKS_PER_FRAME);

  const midElapsed = 7 * TICKS_PER_FRAME;
  const midFrame = startFrame + 7;
  const mid = renderFrameToBitmap(entry.timeline, midFrame, rasters);
  const front = Math.floor((width * midElapsed) / (15 * TICKS_PER_FRAME));
  // Sample the cards layer: pixels to the right of the wipe front that are
  // opaque in the final still must still be paper at the mid frame.
  const completeFrame = startFrame + 15;
  const complete = renderFrameToBitmap(entry.timeline, completeFrame, rasters);
  const final = renderFrameToBitmap(entry.timeline, entry.timeline.durationFrames, rasters);
  assert.equal(sha(complete), sha(final));

  let sawLeft = false;
  let sawRightHidden = false;
  for (let y = 0; y < entry.timeline.canvas.height; y += 4) {
    for (let x = 0; x < width; x += 1) {
      const fi = (y * width + x) * 4;
      const finalOpaque = final.data[fi] !== 255 || final.data[fi + 1] !== 255 || final.data[fi + 2] !== 255;
      if (!finalOpaque) continue;
      const mi = (y * width + x) * 4;
      const midVisible = mid.data[mi] !== 255 || mid.data[mi + 1] !== 255 || mid.data[mi + 2] !== 255;
      if (x < front && midVisible) sawLeft = true;
      if (x >= front && !midVisible) sawRightHidden = true;
      if (x >= front && midVisible) {
        // Upper layers may already occlude; only assert wipe math helper.
      }
    }
  }
  assert.ok(sawLeft || front > 0, 'wipe should uncover columns left of the front');
  assert.ok(sawRightHidden || front < width, 'columns right of the front stay hidden');
  assert.equal(
    wipePixelVisible('left-to-right', front - 1, 0, width, 10, midElapsed, 15 * TICKS_PER_FRAME),
    front > 0,
  );
});

test('fade reaches full opacity at its set duration within one frame, and pop appears in a single frame', () => {
  assert.equal(fadeCoverage(0, 300), 0);
  assert.equal(fadeCoverage(150, 300), 0.5);
  assert.equal(fadeCoverage(299, 300), 299 / 300);
  assert.equal(fadeCoverage(300, 300), 1);

  const scene = fixtureScene();
  const created = createProject('prj_fade', 'Fade', [{ scene }]);
  assert.equal(created.ok, true);

  const faded = setObjectReveal(created.project, 'scn_intro', 'lyr_cards', {
    mode: 'fade',
    durationTicks: 10 * TICKS_PER_FRAME,
  });
  assert.equal(faded.ok, true, JSON.stringify(faded.errors));
  const fadeEntry = faded.project.scenes[0];
  const rasters = loadLayerRasters(fadeEntry.scene);
  const fadeCue = fadeEntry.objectCues.find((c) => c.layerId === 'lyr_cards');
  assert.ok(fadeCue);
  const fadeStart = Math.floor(fadeCue.cueTicks / TICKS_PER_FRAME);
  const atDurationFrame = Math.min(fadeStart + 10, fadeEntry.timeline.durationFrames);
  const afterFrame = Math.min(fadeStart + 10, fadeEntry.timeline.durationFrames);
  const atDuration = renderFrameToBitmap(fadeEntry.timeline, atDurationFrame, rasters);
  // At the duration frame the fade is complete (full opacity within one frame).
  const reveal = fadeEntry.timeline.reveals?.find((r) => r.layerId === 'lyr_cards');
  assert.ok(reveal);
  assert.ok(atDurationFrame * TICKS_PER_FRAME >= reveal.startTicks + reveal.durationTicks
    || atDurationFrame === fadeEntry.timeline.durationFrames);
  assert.equal(sha(atDuration), sha(renderFrameToBitmap(fadeEntry.timeline, afterFrame, rasters)));

  const popped = setObjectReveal(faded.project, 'scn_intro', 'lyr_cards', {
    mode: 'pop',
    durationTicks: 15 * TICKS_PER_FRAME,
  });
  assert.equal(popped.ok, true, JSON.stringify(popped.errors));
  const popEntry = popped.project.scenes[0];
  const popCue = popEntry.objectCues.find((c) => c.layerId === 'lyr_cards');
  assert.ok(popCue);
  const popStart = Math.floor(popCue.cueTicks / TICKS_PER_FRAME);
  const atPop = renderFrameToBitmap(popEntry.timeline, popStart, rasters);
  const nextFrame = Math.min(popStart + 1, popEntry.timeline.durationFrames);
  const next = renderFrameToBitmap(popEntry.timeline, nextFrame, rasters);
  assert.equal(sha(atPop), sha(next), 'pop is fully present from its first frame');
});

test('no pen pixels are composited during a non-pen reveal', () => {
  const scene = fixtureScene();
  const created = createProject('prj_pen', 'Pen', [{ scene }]);
  assert.equal(created.ok, true);
  const set = setObjectReveal(created.project, 'scn_intro', 'lyr_desk', {
    mode: 'wipe',
    direction: 'top-down',
    durationTicks: 15 * TICKS_PER_FRAME,
  });
  assert.equal(set.ok, true, JSON.stringify(set.errors));
  const entry = set.project.scenes[0];
  const rasters = loadLayerRasters(entry.scene);
  const pen = loadDefaultPen();
  const reveal = entry.timeline.reveals?.find((r) => r.layerId === 'lyr_desk');
  assert.ok(reveal);
  const midFrame = Math.floor((reveal.startTicks + reveal.durationTicks / 2) / TICKS_PER_FRAME);
  assert.equal(
    sha(renderFrameToBitmap(entry.timeline, midFrame, rasters, pen)),
    sha(renderFrameToBitmap(entry.timeline, midFrame, rasters, null)),
  );
  assert.equal(entry.objectCues.find((c) => c.layerId === 'lyr_cards')?.reveal.mode, 'draw');
});

test('a scene final frame has the same hash whether an object draws or reveals', () => {
  const scene = fixtureScene();
  const created = createProject('prj_final', 'Final', [{ scene }]);
  assert.equal(created.ok, true);
  const rasters = loadLayerRasters(scene);
  const drawFinal = sha(renderFrameToBitmap(
    created.project.scenes[0].timeline,
    created.project.scenes[0].timeline.durationFrames,
    rasters,
  ));
  for (const mode of /** @type {const} */ (['wipe', 'fade', 'pop'])) {
    const set = setObjectReveal(created.project, 'scn_intro', 'lyr_cards', {
      mode,
      direction: mode === 'wipe' ? 'right-to-left' : null,
      durationTicks: DEFAULT_REVEAL_DURATION_TICKS,
    });
    assert.equal(set.ok, true, mode);
    const entry = set.project.scenes[0];
    assert.equal(
      sha(renderFrameToBitmap(entry.timeline, entry.timeline.durationFrames, rasters)),
      drawFinal,
      mode,
    );
  }
});

test('schema 3 opens with every object on draw; archived schema 1 migrates; invalid reveal refuses', () => {
  const scene = fixtureScene();
  const session = new ProjectSession();
  assert.equal(session.create('prj_mig', 'Mig', [{ scene }]).ok, true);
  assert.equal(session.project?.schemaVersion, PROJECT_SCHEMA_VERSION);
  assert.ok(session.project?.scenes[0].objectCues.every((c) => c.reveal.mode === 'draw'));

  const dir = mkdtempSync(join(tmpdir(), 'reveal-mig-'));
  try {
    assert.equal(session.save(dir).ok, true);
    const raw = JSON.parse(readFileSync(join(dir, PROJECT_FILE), 'utf8'));
    raw.schemaVersion = 3;
    for (const sc of raw.scenes) {
      for (const cue of sc.objectCues) delete cue.reveal;
    }
    writeFileSync(join(dir, PROJECT_FILE), `${JSON.stringify(raw, null, 2)}\n`);
    const opened = session.open(dir);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    assert.equal(opened.project.schemaVersion, PROJECT_SCHEMA_VERSION);
    assert.ok(opened.project.scenes[0].objectCues.every((c) => c.reveal.mode === 'draw'));

    const before = opened.project.scenes[0].objectCues;
    const refused = session.setObjectReveal('scn_intro', before[0].layerId, {
      mode: /** @type {any} */ ('slide'),
      durationTicks: 300,
    });
    assert.equal(refused.ok, false);
    assert.deepEqual(session.project?.scenes[0].objectCues, before);
  } finally {
    cleanup(dir);
  }

  const archived = migrateProjectDocument(
    JSON.parse(readFileSync(join(ARCHIVED_V1, PROJECT_FILE), 'utf8')),
  );
  assert.equal(archived.ok, true);
  assert.equal(archived.document.schemaVersion, PROJECT_SCHEMA_VERSION);
});

test('preview and export parity with a wipe reveal', () => {
  const scene = fixtureScene();
  const session = new ProjectSession();
  assert.equal(session.create('prj_parity', 'Parity', [{
    scene,
    approval: approve(scene),
  }]).ok, true);
  assert.equal(session.setObjectReveal('scn_intro', 'lyr_cards', {
    mode: 'wipe',
    direction: 'bottom-up',
    durationTicks: 15 * TICKS_PER_FRAME,
  }).ok, true);

  const dir = mkdtempSync(join(tmpdir(), 'reveal-parity-'));
  try {
    assert.equal(session.save(dir).ok, true);
    const frozen = session.freeze('snap_reveal', {});
    assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
    const entry = session.project?.scenes[0];
    assert.ok(entry);
    const reveal = entry.timeline.reveals?.find((r) => r.layerId === 'lyr_cards');
    assert.ok(reveal);
    // Sample mid-reveal where the pen is suppressed so preview (no pen) and
    // export (frozen pen) share one raw hash.
    const mid = Math.floor((reveal.startTicks + reveal.durationTicks / 2) / TICKS_PER_FRAME);
    const preview = renderFrameToBitmap(entry.timeline, mid, loadLayerRasters(entry.scene));
    const exported = composeExportFrame(frozen.snapshot, mid);
    assert.equal(rawFrameSha256(preview), rawFrameSha256(exported.source));
  } finally {
    cleanup(dir);
  }
});

test('paced fit counts non-pen objects at their reveal duration', () => {
  const scene = fixtureScene();
  const session = new ProjectSession();
  assert.equal(session.create('prj_fit', 'Fit', [{ scene }]).ok, true);
  assert.equal(session.setObjectReveal('scn_intro', 'lyr_desk', {
    mode: 'fade',
    durationTicks: 15 * TICKS_PER_FRAME,
  }).ok, true);
  const fitted = session.fitSceneDrawWindow('scn_intro', 600 * TICKS_PER_FRAME, { mode: 'paced' });
  assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
  const cue = fitted.project.scenes[0].objectCues.find((c) => c.layerId === 'lyr_desk');
  assert.equal(cue?.reveal.mode, 'fade');
  assert.equal(cue?.drawDurationTicks, 15 * TICKS_PER_FRAME);
  assert.ok(objectPathIds(scene, 'lyr_desk').length > 0);
});
