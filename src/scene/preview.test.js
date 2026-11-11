import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FPS, PEN_LIFT_FRAMES, PREVIEW_EMPTY_MESSAGE, SceneSession, ScenePlayer, TICKS_PER_FRAME, TICKS_PER_SECOND,
  createTarget, frameState, importPreparedScene, loadLayerRasters, renderFrame, renderFrameToBitmap,
  resolveTimeline,
} from './index.js';
import { decodePng } from './png-decode.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const CAPTURES = join(ROOT, 'fixtures', 'prepared-scene-captures');
const SAMPLES = JSON.parse(readFileSync(join(CAPTURES, 'frame-samples.json'), 'utf8'));

const openFixture = () => {
  const session = new SceneSession();
  assert.equal(session.open(FIXTURE).ok, true);
  return session;
};
const sha = (bitmap) => createHash('sha256').update(bitmap.data).digest('hex');
const sample = (name) => SAMPLES.samples.find((s) => s.name === name);
/** Pixels that differ from the blank page. */
const inkedPixels = (bitmap) => {
  let n = 0;
  for (let i = 0; i < bitmap.data.length; i += 4) if (bitmap.data[i] !== 255 || bitmap.data[i + 1] !== 255 || bitmap.data[i + 2] !== 255) n += 1;
  return n;
};

test('time is whole ticks at 600 per second, and the pilot timebase is 30 fps', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const timeline = resolveTimeline(scene);
  assert.equal(TICKS_PER_SECOND, 600);
  assert.equal(FPS, 30);
  assert.equal(TICKS_PER_FRAME, 20);
  assert.equal(timeline.fps, 30);
  assert.equal(timeline.ticksPerSecond, 600);
  assert.ok(Number.isInteger(timeline.durationTicks) && timeline.durationTicks === timeline.durationFrames * 20);
  for (const s of timeline.strokes) {
    assert.ok(Number.isInteger(s.startTicks) && Number.isInteger(s.endTicks), `${s.pathId} times are integer ticks`);
    assert.equal(s.startTicks % TICKS_PER_FRAME, 0, `${s.pathId} starts on a frame`);
    assert.equal(s.endTicks % TICKS_PER_FRAME, 0, `${s.pathId} ends on a frame`);
    assert.ok(s.endTicks > s.startTicks);
  }
});

test('strokes run one at a time in the authored draw order with the pen lifted between them', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const { strokes } = resolveTimeline(scene);
  assert.deepEqual(strokes.map((s) => s.pathId), scene.drawOrder);
  assert.equal(strokes[0].startTicks, 0);
  for (let i = 1; i < strokes.length; i += 1) {
    assert.equal(strokes[i].startTicks - strokes[i - 1].endTicks, PEN_LIFT_FRAMES * TICKS_PER_FRAME);
  }
});

test('marks appear one at a time in draw order when stepping through the whole scene', () => {
  const session = openFixture();
  const player = new ScenePlayer(session);
  const order = session.scene.drawOrder;
  let previous = frameState(player.timeline, 0);
  // The first stroke begins at tick 0, so it is already under way at frame 0 with nothing drawn yet.
  const seenStart = previous.strokes.filter((s) => s.state !== 'pending').map((s) => s.pathId);
  assert.deepEqual(seenStart, [order[0]]);
  assert.equal(inkedPixels(player.render()), 0, 'a blank page at the first frame');
  let previousInk = 0;
  for (let frame = 1; frame <= player.timeline.durationFrames; frame += 1) {
    player.step();
    assert.equal(player.frame, frame);
    const state = frameState(player.timeline, frame);
    // At most one stroke is being drawn at any frame.
    assert.ok(state.strokes.filter((s) => s.state === 'drawing').length <= 1, `one pen at frame ${frame}`);
    // A stroke only ever moves pending -> drawing -> done, never backwards, and never out of order.
    state.strokes.forEach((s, i) => {
      const before = previous.strokes[i];
      if (before.state === 'drawing') assert.notEqual(s.state, 'pending');
      if (before.state === 'done') assert.equal(s.state, 'done');
      assert.ok(s.drawnPx >= before.drawnPx, `${s.pathId} never un-draws`);
      if (before.state === 'pending' && s.state !== 'pending') seenStart.push(s.pathId);
      if (s.state !== 'pending') {
        for (let j = 0; j < i; j += 1) assert.equal(state.strokes[j].state === 'pending', false, `${s.pathId} started before ${state.strokes[j].pathId}`);
      }
    });
    // Pixels only get added while stepping forward: the page gains ink, and a mark never vanishes.
    const ink = inkedPixels(player.render());
    assert.ok(ink >= previousInk, `ink at frame ${frame} (${ink}) did not drop below frame ${frame - 1} (${previousInk})`);
    previousInk = ink;
    previous = state;
  }
  assert.deepEqual(seenStart, order, 'strokes first appeared in the authored order');
  assert.equal(player.view().drawing.pen.state, 'done');
});

test('seeking straight to a frame shows exactly what stepping to it from the start shows', () => {
  const stepper = new ScenePlayer(openFixture());
  const seeker = new ScenePlayer(openFixture());
  const last = stepper.timeline.durationFrames;
  const targets = new Set([0, 1, 33, 64, 65, 66, 69, 70, 71, 100, 153, 154, 155, 330, last - 1, last, ...SAMPLES.samples.map((s) => s.frame)]);
  for (let frame = 0; frame <= last; frame += 1) {
    if (frame > 0) stepper.step();
    if (!targets.has(frame)) continue;
    seeker.seek(frame);
    assert.equal(seeker.frame, frame);
    assert.equal(sha(seeker.render()), sha(stepper.render()), `pixels at frame ${frame}`);
    assert.deepEqual(seeker.view().drawing, stepper.view().drawing, `drawing state at frame ${frame}`);
  }
  // Going backwards by stepping or by seeking agrees too, and the order of visits does not matter.
  const back = new ScenePlayer(openFixture());
  back.seek(last);
  back.step(-(last - 100));
  assert.equal(sha(back.render()), sha(renderFrameToBitmap(stepper.timeline, 100)));
});

test('frame samples named in the agreed list are what their names say', () => {
  const timeline = new ScenePlayer(openFixture()).timeline;
  const at = (name) => frameState(timeline, sample(name).frame);

  assert.deepEqual(SAMPLES.samples.map((s) => s.name), ['start', 'during-stroke', 'pen-lift', 'stacking', 'scene-end']);

  const start = at('start');
  assert.equal(start.frame, 0);
  assert.ok(start.strokes.every((s) => s.drawnPx === 0 && s.state !== 'done'), 'nothing drawn yet');
  assert.equal(inkedPixels(renderFrameToBitmap(timeline, 0)), 0);

  const during = at('during-stroke');
  assert.equal(during.pen.state, 'down');
  const active = during.strokes.find((s) => s.state === 'drawing');
  assert.ok(active.drawnPx > 0 && active.drawnPx < active.lengthPx, 'mid-stroke');

  const lift = at('pen-lift');
  assert.equal(lift.pen.state, 'lifted');
  assert.equal(lift.strokes.filter((s) => s.state === 'drawing').length, 0);
  assert.ok(lift.strokes.some((s) => s.state === 'done') && lift.strokes.some((s) => s.state === 'pending'), 'between two strokes');

  const stacking = at('stacking');
  assert.equal(stacking.strokes.find((s) => s.pathId === 'pth_card_a_fill').state, 'drawing');

  const end = at('scene-end');
  assert.equal(end.frame, timeline.durationFrames);
  assert.ok(end.strokes.every((s) => s.state === 'done' && s.drawnPx === s.lengthPx));
  assert.equal(end.pen.state, 'done');
});

test('fixed-environment captures match the agreed samples byte for byte, forward and by direct seek', () => {
  const stepper = new ScenePlayer(openFixture());
  const seeker = new ScenePlayer(openFixture());
  const byFrame = new Map(SAMPLES.samples.map((s) => [s.frame, s]));
  assert.equal(SAMPLES.fps, 30);
  assert.equal(SAMPLES.durationFrames, stepper.timeline.durationFrames);
  for (let frame = 0; frame <= stepper.timeline.durationFrames; frame += 1) {
    if (frame > 0) stepper.step();
    const s = byFrame.get(frame);
    if (!s) continue;
    const captured = decodePng(readFileSync(join(CAPTURES, s.file)));
    assert.equal(captured.channels, 4);
    const forward = stepper.render();
    seeker.seek(frame);
    const direct = seeker.render();
    assert.equal(captured.width, forward.width);
    assert.equal(captured.height, forward.height);
    assert.ok(Buffer.from(forward.data).equals(Buffer.from(captured.data)), `forward ${s.name} (frame ${frame}) differs from its capture`);
    assert.ok(Buffer.from(direct.data).equals(Buffer.from(captured.data)), `direct seek ${s.name} (frame ${frame}) differs from its capture`);
  }
});

test('layers keep their stacking order and passes their paint order whatever the draw order', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const timeline = resolveTimeline(scene);
  const painted = timeline.paintOrder.map((i) => timeline.strokes[i]);
  // Lower layers first.
  assert.deepEqual(painted.map((s) => s.stackIndex), [...painted.map((s) => s.stackIndex)].sort((a, b) => a - b));
  // Inside the cards layer the fill is drawn last in time but painted first, under the outlines.
  const cards = painted.filter((s) => s.layerId === 'lyr_cards').map((s) => s.pathId);
  assert.deepEqual(cards, ['pth_card_a_fill', 'pth_card_a_outline', 'pth_card_b_outline']);
  assert.equal(scene.drawOrder.at(-1), 'pth_card_a_fill');
  // And the pixels agree: ink stays on top of the fill where they overlap.
  const end = renderFrameToBitmap(timeline, timeline.durationFrames);
  const at = (x, y) => [...end.data.subarray((y * end.width + x) * 4, (y * end.width + x) * 4 + 3)];
  assert.deepEqual(at(230, 112), [0x1f, 0x29, 0x33], 'the card outline is over the fill');
  assert.notDeepEqual(at(230, 115), [255, 255, 255], 'the fill is drawn inside the card');
  assert.notDeepEqual(at(230, 115), [0x1f, 0x29, 0x33], 'and it is the card color, not ink');
});

test('reversing the draw order changes when marks appear, not which layer or pass sits above which', () => {
  const dir = mkdtempSync(join(tmpdir(), 'preview-'));
  try {
    cpSync(FIXTURE, dir, { recursive: true });
    const manifestPath = join(dir, 'handoff.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    manifest.drawOrder.reverse();
    writeFileSync(manifestPath, JSON.stringify(manifest));
    const reordered = resolveTimeline(importPreparedScene(dir).scene);
    const original = resolveTimeline(importPreparedScene(FIXTURE).scene);
    assert.deepEqual(reordered.strokes.map((s) => s.pathId), [...original.strokes.map((s) => s.pathId)].reverse());
    // Layers and passes still stack the same way; only strokes sharing a layer and pass
    // swap places, because the one drawn later paints on top of the one drawn earlier.
    const groups = (t) => t.paintOrder.map((i) => `${t.strokes[i].layerId}/${t.strokes[i].pass}`);
    assert.deepEqual(groups(reordered), groups(original));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the end frame is the finished drawing and the same engine call renders it for any caller', () => {
  const { scene } = importPreparedScene(FIXTURE);
  const timeline = resolveTimeline(scene);
  const viaTarget = renderFrame(createTarget(320, 180), timeline, timeline.durationFrames);
  assert.equal(sha(viaTarget), sha(renderFrameToBitmap(timeline, timeline.durationFrames)));
  // Rendering into a dirty target gives the same pixels as a clean one.
  const dirty = createTarget(320, 180);
  dirty.data.fill(7);
  assert.equal(sha(renderFrame(dirty, timeline, 100)), sha(renderFrameToBitmap(timeline, 100)));
  assert.throws(() => renderFrame(createTarget(10, 10), timeline, 0), RangeError);
  assert.throws(() => renderFrameToBitmap(timeline, timeline.durationFrames + 1), RangeError);
  assert.throws(() => renderFrameToBitmap(timeline, 1.5), TypeError);
});

test('play, pause, step and seek never change the scene, its paths, or its timing', () => {
  const session = openFixture();
  const sceneBefore = JSON.stringify(session.scene);
  const player = new ScenePlayer(session);
  const timelineBefore = JSON.stringify(player.timeline);
  const timeline = player.timeline;

  assert.equal(player.play(), true);
  player.advance(2000);
  player.pause();
  player.step(3);
  player.step(-1);
  player.seek(200);
  player.play();
  player.advance(100000);
  player.seek(0);

  assert.equal(JSON.stringify(session.scene), sceneBefore);
  assert.equal(JSON.stringify(player.timeline), timelineBefore);
  assert.equal(player.timeline, timeline, 'the same resolved timing is used throughout');
  assert.equal(Object.isFrozen(session.scene), true);
  assert.equal(Object.isFrozen(player.timeline.strokes[0]), true);
  // And playback honours the timing it was given: a second later is 30 frames later.
  player.seek(0);
  player.play();
  player.advance(TICKS_PER_SECOND);
  assert.equal(player.frame, 30);
});

test('playing advances with the clock, pauses on request, and stops on the last frame', () => {
  const player = new ScenePlayer(openFixture());
  const last = player.timeline.durationFrames;

  player.advance(400); // not playing: the clock does nothing
  assert.equal(player.frame, 0);

  assert.equal(player.play(), true);
  assert.equal(player.playing, true);
  player.advance(95); // 4 frames and a bit
  assert.equal(player.frame, 4);
  player.pause();
  player.advance(5000);
  assert.equal(player.frame, 4, 'paused playback holds still');
  assert.equal(player.playing, false);

  player.play();
  player.advance(player.timeline.durationTicks * 2);
  assert.equal(player.frame, last);
  assert.equal(player.playing, false, 'reaching the end stops playback');
  assert.equal(player.view().ticks, player.timeline.durationTicks);

  // Playing again from the end starts over.
  assert.equal(player.play(), true);
  assert.equal(player.frame, 0);
});

test('stepping and seeking are held within the scene and refuse non-whole frames', () => {
  const player = new ScenePlayer(openFixture());
  const last = player.timeline.durationFrames;
  player.step(-5);
  assert.equal(player.frame, 0);
  player.seek(last + 50);
  assert.equal(player.frame, last);
  player.seek(-3);
  assert.equal(player.frame, 0);
  player.step(last * 3);
  assert.equal(player.frame, last);
  assert.throws(() => player.seek(10.5), TypeError);
  assert.throws(() => player.seek(Number.NaN), TypeError);
  assert.throws(() => player.step(0.5), TypeError);
  assert.throws(() => player.advance(-1), RangeError);
  assert.throws(() => player.advance(1.5), RangeError);
  assert.equal(player.frame, last, 'a refused control leaves the playhead alone');
  player.step(-1);
  assert.equal(player.frame, last - 1);
});

test('with no scene open the preview shows a clear empty state and every control is harmless', () => {
  const session = new SceneSession();
  const player = new ScenePlayer(session);
  assert.deepEqual(player.view(), { state: 'empty', message: PREVIEW_EMPTY_MESSAGE });
  assert.match(PREVIEW_EMPTY_MESSAGE, /No scene is open/);
  assert.equal(player.render(), null);
  assert.equal(player.timeline, null);
  assert.equal(player.play(), false);
  assert.equal(player.playing, false);
  player.pause();
  player.step(5);
  player.seek(10);
  player.advance(100);
  assert.equal(player.frame, 0);
  assert.equal(player.view().state, 'empty');

  // A failed first open is still the empty state.
  assert.equal(session.open(join(FIXTURE, 'layers')).ok, false);
  assert.equal(player.view().state, 'empty');
});

test('a failed open leaves the open scene and the playhead where they were; a good open resets the playhead', () => {
  const session = openFixture();
  const player = new ScenePlayer(session);
  player.seek(120);
  const before = sha(player.render());

  assert.equal(session.open(join(FIXTURE, 'does-not-exist')).ok, false);
  assert.equal(player.frame, 120);
  assert.equal(sha(player.render()), before);

  const dir = mkdtempSync(join(tmpdir(), 'preview-'));
  try {
    cpSync(FIXTURE, dir, { recursive: true });
    assert.equal(session.open(dir).ok, true);
    assert.equal(player.frame, 0, 'a newly opened scene starts at its first frame');
    assert.equal(player.playing, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a scene with no paths opens, shows a blank page, and has nothing to play', () => {
  const dir = mkdtempSync(join(tmpdir(), 'preview-'));
  try {
    cpSync(FIXTURE, dir, { recursive: true });
    const manifestPath = join(dir, 'handoff.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    manifest.paths = [];
    manifest.drawOrder = [];
    writeFileSync(manifestPath, JSON.stringify(manifest));
    const session = new SceneSession();
    assert.equal(session.open(dir).ok, true);
    const player = new ScenePlayer(session);
    const view = player.view();
    assert.equal(view.state, 'open');
    assert.equal(view.durationFrames, 0);
    assert.equal(view.hasStrokes, false);
    assert.equal(player.play(), false);
    assert.equal(inkedPixels(player.render()), 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the preview command prints timing and not-drawn share, and writes a brush-reveal frame without touching the handoff', () => {
  const dir = mkdtempSync(join(tmpdir(), 'preview-'));
  try {
    const out = join(dir, 'frame.png');
    const run = (args) => spawnSync(process.execPath, [join(ROOT, 'scripts', 'preview-scene.mjs'), FIXTURE, ...args], { encoding: 'utf8' });
    const frame = sample('during-stroke').frame;
    const before = createHash('sha256').update(readFileSync(join(FIXTURE, 'handoff.json'))).digest('hex');
    const done = run(['--frame', String(frame), '--out', out]);
    assert.equal(done.status, 0, done.stderr);
    assert.match(done.stdout, /348 frames/);
    assert.match(done.stdout, /pen down on pth_laptop_screen/);
    assert.match(done.stdout, /Not-drawn share/);
    assert.match(done.stdout, /lyr_desk\s+92\.50%/);
    assert.ok(existsSync(out));
    const { scene } = importPreparedScene(FIXTURE);
    const expected = renderFrameToBitmap(resolveTimeline(scene), frame, loadLayerRasters(scene));
    const written = decodePng(readFileSync(out));
    assert.equal(written.channels, 4);
    assert.ok(Buffer.from(written.data).equals(Buffer.from(expected.data)));
    assert.equal(
      createHash('sha256').update(readFileSync(join(FIXTURE, 'handoff.json'))).digest('hex'),
      before,
    );

    const again = run(['--frame', '0', '--out', out]);
    assert.equal(again.status, 1, 'an existing file is not overwritten');
    const outside = run(['--frame', '9999']);
    assert.equal(outside.status, 2);
    assert.match(outside.stderr, /outside this scene/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
