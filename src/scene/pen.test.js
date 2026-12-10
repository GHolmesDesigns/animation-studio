// @ts-check
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { importPreparedScene } from './import-prepared-scene.js';
import { loadLayerRasters } from './layer-rasters.js';
import {
  DEFAULT_PEN_MANIFEST, loadDefaultPen, loadPenAsset, penPlacement, penStrokes,
} from './pen.js';
import { decodePng } from './png-decode.js';
import { renderFrameToBitmap } from './render-frame.js';
import { encodePng } from './testing/png-encode.js';
import { PLACEHOLDER_PEN, buildPlaceholderPenPixels } from './testing/pen-placeholder.js';
import {
  PEN_LIFT_FRAMES, drawnLength, frameToTicks, resolveTimeline, strokePortion, ticksToFrame,
} from './timeline.js';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const CAPTURES = join(ROOT, 'fixtures', 'prepared-scene-captures');

const sha = (bitmap) => createHash('sha256').update(bitmap.data).digest('hex');

/** @param {number} ax @param {number} ay @param {number} bx @param {number} by */
const dist = (ax, ay, bx, by) => Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);

test('with no pen supplied, stroke-only capture hashes stay unchanged', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const timeline = resolveTimeline(imported.scene);
  const samples = JSON.parse(readFileSync(join(CAPTURES, 'frame-samples.json'), 'utf8'));
  for (const s of samples.samples) {
    const rendered = renderFrameToBitmap(timeline, s.frame);
    const captured = decodePng(readFileSync(join(CAPTURES, s.file)));
    assert.ok(Buffer.from(rendered.data).equals(Buffer.from(captured.data)), `${s.name} capture drifted`);
    assert.equal(sha(rendered), sha(renderFrameToBitmap(timeline, s.frame, null, null)));
  }
});

test('tip anchor stays within 2 px of the drawn end on every drawing frame', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const timeline = resolveTimeline(imported.scene);
  const pen = loadDefaultPen();
  let checked = 0;
  for (let frame = 0; frame <= timeline.durationFrames; frame += 1) {
    const ticks = frameToTicks(frame);
    // Fill sweeps are not a pen route (decision 0063).
    const active = penStrokes(timeline).find((s) => ticks >= s.startTicks && ticks < s.endTicks);
    if (!active) continue;
    const place = penPlacement(timeline, frame, pen);
    assert.equal(place.visible, true);
    if (!place.visible) continue;
    assert.equal(place.lifted, false);
    const portion = strokePortion(active, drawnLength(active, ticks));
    const tip = portion[portion.length - 1];
    assert.ok(
      dist(place.x, place.y, tip[0], tip[1]) <= 2,
      `frame ${frame}: tip ${place.x},${place.y} vs ${tip[0]},${tip[1]}`,
    );
    checked += 1;
  }
  assert.ok(checked > 0);
});

test('between strokes the pen travels from one end to the next start and reveals nothing new', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const timeline = resolveTimeline(imported.scene);
  const pen = loadDefaultPen();
  assert.ok(timeline.strokes.length >= 2);
  const a = timeline.strokes[0];
  const b = timeline.strokes[1];
  const liftStart = ticksToFrame(a.endTicks);
  const liftEnd = ticksToFrame(b.startTicks);
  assert.equal(liftEnd - liftStart, PEN_LIFT_FRAMES);

  const endA = strokePortion(a, a.lengthPx).at(-1);
  const startB = strokePortion(b, 0).at(-1);
  assert.ok(endA && startB);

  const inkBefore = inkFingerprint(renderFrameToBitmap(timeline, liftStart));
  for (let frame = liftStart; frame < liftEnd; frame += 1) {
    const place = penPlacement(timeline, frame, pen);
    assert.equal(place.visible, true);
    if (!place.visible) continue;
    assert.equal(place.lifted, true);
    const t = (frameToTicks(frame) - a.endTicks) / (b.startTicks - a.endTicks);
    const expectedX = endA[0] + (startB[0] - endA[0]) * t + pen.liftOffset.x;
    const expectedY = endA[1] + (startB[1] - endA[1]) * t + pen.liftOffset.y;
    assert.ok(dist(place.x, place.y, expectedX, expectedY) < 1e-9);

    const withoutPen = renderFrameToBitmap(timeline, frame, null, null);
    assert.equal(inkFingerprint(withoutPen), inkBefore, `lift frame ${frame} revealed new stroke ink`);
    assert.equal(drawnLength(b, frameToTicks(frame)), -1);
  }
});

test('long initial wait keeps the hand offscreen until the first stroke', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const base = resolveTimeline(imported.scene);
  const pen = loadDefaultPen();
  const startFrame = 663;
  const waitFrames = startFrame - ticksToFrame(base.strokes[0].startTicks);
  const delayed = {
    ...base,
    strokes: base.strokes.map((stroke) => ({
      ...stroke,
      startTicks: stroke.startTicks + waitFrames * base.ticksPerFrame,
      endTicks: stroke.endTicks + waitFrames * base.ticksPerFrame,
    })),
    durationTicks: base.durationTicks + waitFrames * base.ticksPerFrame,
    durationFrames: base.durationFrames + waitFrames,
    speechWaits: [{ startTicks: 0, endTicks: base.strokes[0].startTicks + waitFrames * base.ticksPerFrame }],
  };

  assert.equal(penPlacement(delayed, 0, pen).visible, false);
  for (let frame = 659; frame <= 662; frame += 1) {
    assert.equal(penPlacement(delayed, frame, pen).visible, false, `frame ${frame} should stay offscreen`);
  }
  assert.equal(penPlacement(delayed, startFrame - 1, pen).visible, false);
  assert.equal(penPlacement(delayed, startFrame, pen).visible, true);
});

test('long inter-stroke wait hides the hand until the next stroke and preserves nearby lifts', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const base = resolveTimeline(imported.scene);
  const pen = loadDefaultPen();
  const first = base.strokes[0];
  const second = base.strokes[1];
  const waitFrames = 12;
  const delayedSecondStart = second.startTicks + waitFrames * base.ticksPerFrame;
  const delayed = {
    ...base,
    strokes: base.strokes.map((stroke, i) => (i === 0 ? stroke : {
      ...stroke,
      startTicks: stroke.startTicks + waitFrames * base.ticksPerFrame,
      endTicks: stroke.endTicks + waitFrames * base.ticksPerFrame,
    })),
    durationTicks: base.durationTicks + waitFrames * base.ticksPerFrame,
    durationFrames: base.durationFrames + waitFrames,
    speechWaits: [{ startTicks: first.endTicks, endTicks: delayedSecondStart }],
  };
  const endFrame = ticksToFrame(first.endTicks);
  const nextFrame = ticksToFrame(delayedSecondStart);

  assert.equal(penPlacement(delayed, endFrame, pen).visible, false);
  assert.equal(penPlacement(delayed, nextFrame - 2, pen).visible, false);
  assert.equal(penPlacement(delayed, nextFrame - 1, pen).visible, false);
  assert.equal(penPlacement(delayed, nextFrame, pen).visible, true);

  const ordinaryLift = penPlacement(base, ticksToFrame(second.startTicks) - 1, pen);
  assert.equal(ordinaryLift.visible, true);
  assert.equal(ordinaryLift.lifted, true);
});

test('pen composites above an opaque upper layer without baking into later frames', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const timeline = resolveTimeline(imported.scene);
  const rasters = loadLayerRasters(imported.scene);
  const pen = loadDefaultPen();

  let mid = -1;
  for (let frame = 0; frame < timeline.durationFrames; frame += 1) {
    const ticks = frameToTicks(frame);
    if (timeline.strokes.some((s) => ticks >= s.startTicks && ticks < s.endTicks)) {
      mid = frame;
      break;
    }
  }
  assert.ok(mid >= 0);

  const withPen = renderFrameToBitmap(timeline, mid, rasters, pen);
  const without = renderFrameToBitmap(timeline, mid, rasters, null);
  assert.notEqual(sha(withPen), sha(without));

  const finalWithNull = renderFrameToBitmap(timeline, timeline.durationFrames, rasters, null);
  const finalAfterPenPath = renderFrameToBitmap(timeline, timeline.durationFrames, rasters, pen);
  assert.equal(sha(finalAfterPenPath), sha(finalWithNull));
});

test('final frame and end-hold frames contain no pen', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const base = resolveTimeline(imported.scene);
  const pen = loadDefaultPen();

  const finalNo = renderFrameToBitmap(base, base.durationFrames, null, null);
  const finalYes = renderFrameToBitmap(base, base.durationFrames, null, pen);
  assert.equal(sha(finalYes), sha(finalNo));

  const holdFrames = PEN_LIFT_FRAMES + 3;
  const held = {
    ...base,
    durationTicks: base.durationTicks + holdFrames * base.ticksPerFrame,
    durationFrames: base.durationFrames + holdFrames,
  };
  Object.freeze(held);
  for (let frame = held.durationFrames - 3; frame <= held.durationFrames; frame += 1) {
    const place = penPlacement(held, frame, pen);
    assert.equal(place.visible, false, `hold frame ${frame} still shows a pen`);
    assert.equal(
      sha(renderFrameToBitmap(held, frame, null, pen)),
      sha(renderFrameToBitmap(held, frame, null, null)),
    );
  }
});

test('pen.anchor-outside refuses a bad asset', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pen-bad-'));
  try {
    const pixels = buildPlaceholderPenPixels();
    writeFileSync(join(dir, PLACEHOLDER_PEN.file), encodePng(pixels, PLACEHOLDER_PEN.width, PLACEHOLDER_PEN.height));
    writeFileSync(join(dir, 'bad.json'), `${JSON.stringify({
      id: 'bad-pen',
      file: PLACEHOLDER_PEN.file,
      tipAnchor: { x: 99, y: 99 },
      rest: { x: -10, y: -10 },
      liftOffset: { x: 0, y: -12 },
    }, null, 2)}\n`);
    const loaded = loadPenAsset(join(dir, 'bad.json'));
    assert.equal(loaded.ok, false);
    if (loaded.ok) return;
    assert.equal(loaded.errors[0].code, 'pen.anchor-outside');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('default placeholder pen loads from the repository asset', () => {
  const pen = loadPenAsset(DEFAULT_PEN_MANIFEST);
  assert.equal(pen.ok, true);
  if (!pen.ok) return;
  assert.equal(pen.pen.id, PLACEHOLDER_PEN.id);
  assert.equal(pen.pen.width, PLACEHOLDER_PEN.width);
  assert.equal(pen.pen.height, PLACEHOLDER_PEN.height);
  assert.equal(pen.pen.scale, 1);
  assert.equal(pen.pen.shadow, null);
});

test('placeholder pen frames match the pre-hand composite', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const timeline = resolveTimeline(imported.scene);
  const pen = loadDefaultPen();
  let frame = -1;
  for (let f = 0; f < timeline.durationFrames; f += 1) {
    const ticks = frameToTicks(f);
    if (timeline.strokes.some((s) => ticks >= s.startTicks && ticks < s.endTicks)) {
      frame = f;
      break;
    }
  }
  assert.ok(frame >= 0);
  const rendered = renderFrameToBitmap(timeline, frame, null, pen);
  const legacy = renderFrameToBitmap(timeline, frame, null, null);
  legacyBlit(legacy, pen, penPlacement(timeline, frame, pen));
  assert.ok(Buffer.from(rendered.data).equals(Buffer.from(legacy.data)));
});

/**
 * The scale-1 blit from before hand assets: tip anchor subtracted, then rounded.
 * @param {{ width: number, height: number, data: Uint8Array }} target
 * @param {import('./pen.js').PenSprite} pen
 * @param {import('./pen.js').PenPlacement} placement
 */
function legacyBlit(target, pen, placement) {
  if (!placement.visible) return;
  const ox = Math.round(placement.x - pen.tipAnchor.x);
  const oy = Math.round(placement.y - pen.tipAnchor.y);
  const { data: src, width: bw, height: bh } = pen;
  const { data: dst, width: tw, height: th } = target;
  for (let y = 0; y < bh; y += 1) {
    const ty = oy + y;
    if (ty < 0 || ty >= th) continue;
    for (let x = 0; x < bw; x += 1) {
      const tx = ox + x;
      if (tx < 0 || tx >= tw) continue;
      const si = (y * bw + x) * 4;
      const a = src[si + 3];
      if (a === 0) continue;
      const di = (ty * tw + tx) * 4;
      if (a === 255) {
        dst[di] = src[si];
        dst[di + 1] = src[si + 1];
        dst[di + 2] = src[si + 2];
        dst[di + 3] = 255;
        continue;
      }
      const alpha = a / 255;
      const inv = 1 - alpha;
      dst[di] = Math.round(src[si] * alpha + dst[di] * inv);
      dst[di + 1] = Math.round(src[si + 1] * alpha + dst[di + 1] * inv);
      dst[di + 2] = Math.round(src[si + 2] * alpha + dst[di + 2] * inv);
      dst[di + 3] = 255;
    }
  }
}

/**
 * Stable fingerprint of non-background pixels (stroke ink), ignoring the pen overlay.
 * @param {{ width: number, height: number, data: Uint8Array }} bitmap
 */
function inkFingerprint(bitmap) {
  const parts = [];
  for (let i = 0; i < bitmap.data.length; i += 4) {
    if (bitmap.data[i] === 255 && bitmap.data[i + 1] === 255 && bitmap.data[i + 2] === 255) continue;
    parts.push(`${i}:${bitmap.data[i]},${bitmap.data[i + 1]},${bitmap.data[i + 2]}`);
  }
  return createHash('sha256').update(parts.join('|')).digest('hex');
}
