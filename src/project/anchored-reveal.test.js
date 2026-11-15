// @ts-check
// C054: a wipe, fade, or pop tied to a narration word runs while the pen keeps drawing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildPcmWav, importPreparedScene, loadDefaultPen, loadLayerRasters, penPlacement,
  renderFrameToBitmap, TICKS_PER_FRAME, TICKS_PER_SECOND,
} from '../scene/index.js';
import {
  ProjectSession, createProject, fitSceneDrawWindow, penSuppressedAt,
  rawFrameSha256, remasterScene, setObjectReveal,
} from './index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @returns {import('../scene/import-prepared-scene.js').Scene} */
function scene() {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return remasterScene(imported.scene, 'scn_intro', 'Intro');
}

/**
 * @param {string} sha256
 * @param {ReadonlyArray<{ text: string, startSeconds: number, endSeconds: number }>} words
 */
function timingsFile(sha256, words) {
  return {
    narrationSha256: sha256,
    engine: 'fixture-aligner',
    model: 'hand-timed',
    words,
  };
}

/**
 * @param {string} dir
 * @param {ReadonlyArray<{ text: string, startSeconds: number, endSeconds: number }>} words
 */
function sessionWithWords(dir, words) {
  const session = new ProjectSession();
  assert.equal(session.create('prj_reveal', 'Reveals', [{ scene: scene() }]).ok, true);
  const wav = join(dir, 'voice.wav');
  writeFileSync(wav, buildPcmWav({ durationTicks: 20 * TICKS_PER_SECOND, sampleRate: 44100, channels: 1 }));
  const audio = session.importNarration(wav);
  assert.equal(audio.ok, true, JSON.stringify(audio.errors));
  assert.ok(session.project?.narration);
  const path = join(dir, 'words.json');
  writeFileSync(path, `${JSON.stringify(timingsFile(session.project.narration.sha256, words))}\n`);
  const imported = session.importNarrationWords(path);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return session;
}

/**
 * @param {import('./io.js').Project} project
 */
function picture(project) {
  return project.scenes.map((entry) => ({
    cueTicks: entry.cueTicks,
    holdTicks: entry.holdTicks,
    durationTicks: entry.timing.durationTicks,
    objectCues: entry.objectCues.map((cue) => ({
      layerId: cue.layerId,
      cueTicks: cue.cueTicks,
      drawDurationTicks: cue.drawDurationTicks,
      reveal: cue.reveal.mode,
      anchor: cue.anchor,
    })),
    strokes: entry.timing.strokes.map((stroke) => [stroke.pathId, stroke.startTicks, stroke.endTicks]),
  }));
}

/**
 * @param {string} pathId
 * @param {string} layerId
 * @param {Array<[number, number]>} points
 * @param {number} startTicks
 * @param {number} endTicks
 * @param {number} stackIndex
 * @returns {import('../scene/timeline.js').Stroke}
 */
function stroke(pathId, layerId, points, startTicks, endTicks, stackIndex) {
  /** @type {number[]} */
  const cumulativePx = [0];
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dy = points[i][1] - points[i - 1][1];
    cumulativePx.push(cumulativePx[i - 1] + Math.sqrt(dx * dx + dy * dy));
  }
  return {
    pathId,
    layerId,
    pass: 'ink',
    color: '#1A1B1C',
    drawIndex: 0,
    stackIndex,
    startTicks,
    endTicks,
    lengthPx: cumulativePx[cumulativePx.length - 1],
    points,
    cumulativePx,
  };
}

/**
 * @param {ReadonlyArray<import('../scene/timeline.js').Stroke>} strokes
 * @param {number} durationFrames
 * @param {ReadonlyArray<import('./reveal.js').TimelineReveal>} [reveals]
 * @returns {import('../scene/timeline.js').Timeline}
 */
function timelineOf(strokes, durationFrames, reveals) {
  return {
    sceneId: 'scn_overlap',
    canvas: { width: 200, height: 140 },
    fps: 30,
    ticksPerSecond: 600,
    ticksPerFrame: TICKS_PER_FRAME,
    durationTicks: durationFrames * TICKS_PER_FRAME,
    durationFrames,
    strokes,
    paintOrder: strokes.map((_, index) => index),
    ...(reveals ? { reveals } : {}),
  };
}

/** Opaque blue bar the wipe, fade, and pop can uncover without covering the pen. */
function backgroundRaster() {
  const width = 100;
  const height = 24;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 0;
    data[i + 1] = 80;
    data[i + 2] = 200;
    data[i + 3] = 255;
  }
  return new Map([[
    'lyr_bg',
    {
      id: 'lyr_bg',
      stackIndex: 0,
      bounds: { x: 0, y: 0, width, height },
      width,
      height,
      data,
      revealBrushDiameterPx: 6,
    },
  ]]);
}

/**
 * @param {import('../scene/render-frame.js').Target} bitmap
 * @param {number} x
 * @param {number} y
 */
function pixel(bitmap, x, y) {
  const index = (y * bitmap.width + x) * 4;
  return [bitmap.data[index], bitmap.data[index + 1], bitmap.data[index + 2], bitmap.data[index + 3]];
}

test('an overlapping wipe, fade, and pop keep the pen on the same path', () => {
  const pen = loadDefaultPen();
  const rasters = backgroundRaster();
  const drawEnd = 60 * TICKS_PER_FRAME;
  const drawn = stroke('pth_char', 'lyr_char', [[30, 110], [170, 110]], 0, drawEnd, 1);
  const bare = timelineOf([drawn], 70);
  /** @type {Array<'wipe' | 'fade' | 'pop'>} */
  const modes = ['wipe', 'fade', 'pop'];
  for (const mode of modes) {
    /** @type {import('./reveal.js').TimelineReveal} */
    const reveal = {
      layerId: 'lyr_bg',
      mode,
      direction: mode === 'wipe' ? 'left-to-right' : null,
      startTicks: 20 * TICKS_PER_FRAME,
      durationTicks: 15 * TICKS_PER_FRAME,
      anchored: true,
    };
    const timeline = timelineOf([drawn], 70, [reveal]);
    for (let frame = 0; frame <= timeline.durationFrames; frame += 1) {
      const withReveal = penPlacement(timeline, frame, pen);
      const without = penPlacement(bare, frame, pen);
      assert.deepEqual(withReveal, without, `${mode} frame ${frame} pen moved`);
    }
    for (let frame = 20; frame <= 35; frame += 1) {
      const ticks = frame * TICKS_PER_FRAME;
      assert.equal(penSuppressedAt(timeline, ticks), false, `${mode} hides the pen at frame ${frame}`);
      assert.equal(penPlacement(timeline, frame, pen).visible, true, `${mode} pen missing at frame ${frame}`);
      const withPen = renderFrameToBitmap(timeline, frame, rasters, pen);
      const noPen = renderFrameToBitmap(timeline, frame, rasters, null);
      assert.notEqual(rawFrameSha256(withPen), rawFrameSha256(noPen), `${mode} frame ${frame} did not draw the pen`);
    }

    const early = renderFrameToBitmap(timeline, 19, rasters, null);
    assert.deepEqual(pixel(early, 10, 10), [255, 255, 255, 255], `${mode} shows before its word`);

    if (mode === 'wipe') {
      const mid = renderFrameToBitmap(timeline, 27, rasters, null);
      const front = Math.floor((timeline.canvas.width * (7 * TICKS_PER_FRAME)) / (15 * TICKS_PER_FRAME));
      assert.ok(front > 10 && front < 100, `front ${front}`);
      assert.deepEqual(pixel(mid, 10, 10), [0, 80, 200, 255], 'wipe left of the front');
      assert.deepEqual(pixel(mid, front + 2, 10), [255, 255, 255, 255], 'wipe right of the front');
      const done = renderFrameToBitmap(timeline, 35, rasters, null);
      assert.deepEqual(pixel(done, 80, 10), [0, 80, 200, 255], 'wipe complete at frame 35');
    } else if (mode === 'fade') {
      const mid = renderFrameToBitmap(timeline, 27, rasters, null);
      const coverage = (7 * TICKS_PER_FRAME) / (15 * TICKS_PER_FRAME);
      const sample = pixel(mid, 10, 10);
      assert.notDeepEqual(sample, [255, 255, 255, 255], 'fade still paper');
      assert.notDeepEqual(sample, [0, 80, 200, 255], 'fade already solid');
      const expected = Math.round(0 * coverage + 255 * (1 - coverage));
      assert.equal(sample[0], expected, 'fade red channel');
    } else {
      const popped = renderFrameToBitmap(timeline, 20, rasters, null);
      assert.deepEqual(pixel(popped, 10, 10), [0, 80, 200, 255], 'pop appears on its word');
    }
  }
});

test('an anchored wipe during a pen lift keeps that lift', () => {
  const pen = loadDefaultPen();
  const rasters = backgroundRaster();
  const first = stroke('pth_a', 'lyr_char', [[30, 110], [80, 110]], 0, 10 * TICKS_PER_FRAME, 1);
  const second = stroke(
    'pth_b',
    'lyr_char',
    [[120, 110], [170, 110]],
    12 * TICKS_PER_FRAME,
    22 * TICKS_PER_FRAME,
    1,
  );
  const bare = timelineOf([first, second], 30);
  /** @type {import('./reveal.js').TimelineReveal} */
  const wipe = {
    layerId: 'lyr_bg',
    mode: 'wipe',
    direction: 'left-to-right',
    startTicks: 10 * TICKS_PER_FRAME,
    durationTicks: 15 * TICKS_PER_FRAME,
    anchored: true,
  };
  const timeline = timelineOf([first, second], 30, [wipe]);
  for (const frame of [10, 11]) {
    assert.equal(penSuppressedAt(timeline, frame * TICKS_PER_FRAME), false, `frame ${frame}`);
    assert.deepEqual(penPlacement(timeline, frame, pen), penPlacement(bare, frame, pen));
    const withPen = renderFrameToBitmap(timeline, frame, rasters, pen);
    const noPen = renderFrameToBitmap(timeline, frame, rasters, null);
    assert.notEqual(rawFrameSha256(withPen), rawFrameSha256(noPen), `frame ${frame} hid the pen`);
  }
});

test('an unanchored wipe still hides the pen while a sequenced gap is open', () => {
  const pen = loadDefaultPen();
  const rasters = backgroundRaster();
  const first = stroke('pth_a', 'lyr_char', [[30, 110], [80, 110]], 0, 10 * TICKS_PER_FRAME, 1);
  const second = stroke(
    'pth_b',
    'lyr_char',
    [[120, 110], [170, 110]],
    27 * TICKS_PER_FRAME,
    40 * TICKS_PER_FRAME,
    1,
  );
  /** @type {import('./reveal.js').TimelineReveal} */
  const wipe = {
    layerId: 'lyr_bg',
    mode: 'wipe',
    direction: 'left-to-right',
    startTicks: 10 * TICKS_PER_FRAME,
    durationTicks: 15 * TICKS_PER_FRAME,
  };
  const timeline = timelineOf([first, second], 50, [wipe]);
  const mid = 15;
  assert.equal(penPlacement(timeline, mid, pen).visible, true);
  assert.equal(penSuppressedAt(timeline, mid * TICKS_PER_FRAME), true);
  const withPen = renderFrameToBitmap(timeline, mid, rasters, pen);
  const noPen = renderFrameToBitmap(timeline, mid, rasters, null);
  assert.equal(rawFrameSha256(withPen), rawFrameSha256(noPen));
});

test('two anchored wipes start on their own words while the pen is still drawing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchored-wipes-'));
  try {
    const session = sessionWithWords(dir, [
      { text: 'desk', startSeconds: 0, endSeconds: 0.4 },
      { text: 'laptop', startSeconds: 1, endSeconds: 1.4 },
      { text: 'cards', startSeconds: 2, endSeconds: 2.4 },
    ]);
    for (const layerId of ['lyr_laptop', 'lyr_cards']) {
      const set = session.setObjectReveal('scn_intro', layerId, {
        mode: 'wipe',
        direction: 'left-to-right',
        durationTicks: 15 * TICKS_PER_FRAME,
      });
      assert.equal(set.ok, true, JSON.stringify(set.errors));
    }
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_laptop', 1).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_cards', 2).ok, true);
    const fitted = session.fitSceneDrawWindow('scn_intro', 300 * TICKS_PER_FRAME);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const entry = /** @type {import('./io.js').Project} */ (session.project).scenes[0];
    const reveals = entry.timeline.reveals ?? [];
    assert.equal(reveals.length, 2);
    const laptop = reveals.find((reveal) => reveal.layerId === 'lyr_laptop');
    const cards = reveals.find((reveal) => reveal.layerId === 'lyr_cards');
    assert.ok(laptop && cards);
    assert.notEqual(laptop.startTicks, cards.startTicks);
    const words = /** @type {NonNullable<import('./io.js').Project['narration']>['words']} */ (
      session.project?.narration?.words
    );
    assert.ok(words);
    for (const reveal of [laptop, cards]) {
      const cue = entry.objectCues.find((item) => item.layerId === reveal.layerId);
      const word = words[/** @type {number} */ (cue?.anchor?.wordIndex)];
      const absolute = entry.cueTicks + reveal.startTicks;
      assert.ok(Math.abs(absolute - word.startTicks) <= 60, `${reveal.layerId} ${absolute} vs ${word.startTicks}`);
      assert.equal(reveal.durationTicks, 15 * TICKS_PER_FRAME);
      assert.equal(reveal.anchored, true);
    }
    const desk = entry.timing.strokes.find((stroke) => stroke.pathId === 'pth_desk_edge');
    assert.ok(desk);
    assert.ok(desk.startTicks < laptop.startTicks && desk.endTicks > laptop.startTicks, 'pen still drawing at the laptop wipe');
    assert.ok(desk.endTicks > cards.startTicks, 'pen still drawing at the cards wipe');
    assert.equal(fitted.drawingTicks, desk.endTicks - desk.startTicks);
  } finally {
    cleanup(dir);
  }
});

test('the final frame matches with and without anchors, and no anchors keep the same ticks', () => {
  const words = [
    { text: 'desk', startSeconds: 0, endSeconds: 0.4 },
    { text: 'laptop', startSeconds: 1, endSeconds: 1.4 },
    { text: 'cards', startSeconds: 2, endSeconds: 2.4 },
  ];
  const dir = mkdtempSync(join(tmpdir(), 'anchored-final-'));
  try {
    const plain = sessionWithWords(dir, words);
    for (const layerId of ['lyr_laptop', 'lyr_cards']) {
      assert.equal(plain.setObjectReveal('scn_intro', layerId, {
        mode: 'wipe',
        direction: 'left-to-right',
        durationTicks: 15 * TICKS_PER_FRAME,
      }).ok, true);
    }
    const unanchored = plain.fitSceneDrawWindow('scn_intro', 300 * TICKS_PER_FRAME);
    assert.equal(unanchored.ok, true, JSON.stringify(unanchored.errors));
    const plainEntry = /** @type {import('./io.js').Project} */ (plain.project).scenes[0];
    const plainFinal = rawFrameSha256(renderFrameToBitmap(
      plainEntry.timeline,
      plainEntry.timeline.durationFrames,
      loadLayerRasters(plainEntry.scene),
      loadDefaultPen(),
    ));
    const plainTicks = picture(/** @type {import('./io.js').Project} */ (plain.project));

    const anchoredDir = join(dir, 'anchored');
    mkdirSync(anchoredDir);
    const anchored = sessionWithWords(anchoredDir, words);
    for (const layerId of ['lyr_laptop', 'lyr_cards']) {
      assert.equal(anchored.setObjectReveal('scn_intro', layerId, {
        mode: 'wipe',
        direction: 'left-to-right',
        durationTicks: 15 * TICKS_PER_FRAME,
      }).ok, true);
    }
    assert.equal(anchored.setObjectAnchor('scn_intro', 'lyr_laptop', 1).ok, true);
    assert.equal(anchored.setObjectAnchor('scn_intro', 'lyr_cards', 2).ok, true);
    const fitted = anchored.fitSceneDrawWindow('scn_intro', 300 * TICKS_PER_FRAME);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const anchoredEntry = /** @type {import('./io.js').Project} */ (anchored.project).scenes[0];
    const anchoredFinal = rawFrameSha256(renderFrameToBitmap(
      anchoredEntry.timeline,
      anchoredEntry.timeline.durationFrames,
      loadLayerRasters(anchoredEntry.scene),
      loadDefaultPen(),
    ));
    assert.equal(anchoredFinal, plainFinal);

    assert.equal(anchored.setObjectAnchor('scn_intro', 'lyr_laptop', null).ok, true);
    assert.equal(anchored.setObjectAnchor('scn_intro', 'lyr_cards', null).ok, true);
    const cleared = anchored.fitSceneDrawWindow('scn_intro', 300 * TICKS_PER_FRAME);
    assert.equal(cleared.ok, true, JSON.stringify(cleared.errors));
    const clearedPicture = picture(/** @type {import('./io.js').Project} */ (anchored.project));
    assert.deepEqual(
      clearedPicture[0].strokes,
      plainTicks[0].strokes,
    );
    assert.deepEqual(
      clearedPicture[0].objectCues.map((cue) => [cue.layerId, cue.cueTicks, cue.drawDurationTicks, cue.reveal]),
      plainTicks[0].objectCues.map((cue) => [cue.layerId, cue.cueTicks, cue.drawDurationTicks, cue.reveal]),
    );
  } finally {
    cleanup(dir);
  }
});

test('an anchored reveal that would run past the window is shortened to end on it, and an anchor before the cue is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchored-past-'));
  try {
    const session = sessionWithWords(dir, [
      { text: 'open', startSeconds: 0, endSeconds: 0.4 },
      { text: 'late', startSeconds: 9.6, endSeconds: 9.9 },
    ]);
    const wiped = session.setObjectReveal('scn_intro', 'lyr_cards', {
      mode: 'wipe',
      direction: 'left-to-right',
      durationTicks: 15 * TICKS_PER_FRAME,
    });
    assert.equal(wiped.ok, true, JSON.stringify(wiped.errors));
    const tied = session.setObjectAnchor('scn_intro', 'lyr_cards', 1);
    assert.equal(tied.ok, true, JSON.stringify(tied.errors));
    // Decision 0041 option 3A: 9.6 s + 15 frames overruns the 10 s window by
    // 0.1 s, so the wipe plays for the 12 frames that fit instead of failing.
    const fitted = session.fitSceneDrawWindow('scn_intro', 300 * TICKS_PER_FRAME);
    assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
    const wipe = session.project?.scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_cards');
    assert.equal(wipe?.cueTicks, 5760);
    assert.equal(wipe?.reveal.durationTicks, 12 * TICKS_PER_FRAME);
    assert.equal(wipe?.cueTicks + wipe?.reveal.durationTicks, 300 * TICKS_PER_FRAME);

    const laptop = session.setObjectReveal('scn_intro', 'lyr_laptop', {
      mode: 'fade',
      direction: null,
      durationTicks: 15 * TICKS_PER_FRAME,
    });
    assert.equal(laptop.ok, true, JSON.stringify(laptop.errors));
    assert.equal(session.setSceneCue('scn_intro', 2 * TICKS_PER_SECOND).ok, true);
    const cued = picture(/** @type {import('./io.js').Project} */ (session.project));
    const early = session.setObjectAnchor('scn_intro', 'lyr_laptop', 0);
    assert.equal(early.ok, false);
    assert.equal(early.errors[0].code, 'anchor.before-cue');
    assert.deepEqual(picture(/** @type {import('./io.js').Project} */ (session.project)), cued);
  } finally {
    cleanup(dir);
  }
});

test('setObjectReveal and fitSceneDrawWindow stay exported for a direct anchored call', () => {
  const created = createProject('prj_direct', 'Direct', [{ scene: scene() }]);
  assert.equal(created.ok, true);
  const wiped = setObjectReveal(created.project, 'scn_intro', 'lyr_cards', {
    mode: 'fade',
    direction: null,
    durationTicks: 15 * TICKS_PER_FRAME,
  });
  assert.equal(wiped.ok, true);
  const fitted = fitSceneDrawWindow(wiped.project, 'scn_intro', 300 * TICKS_PER_FRAME);
  assert.equal(fitted.ok, true, JSON.stringify(fitted.errors));
  assert.equal(fitted.project.scenes[0].timeline.reveals?.length, 1);
});
