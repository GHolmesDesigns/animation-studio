// @ts-check
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ProjectSession, composeExportFrame, loadRenderSnapshot, openProjectPreview, rawFrameSha256, remasterScene,
} from '../project/index.js';
import { buildPcmWav } from './index.js';
import { importPreparedScene } from './import-prepared-scene.js';
import { loadHandAsset } from './hand-asset.js';
import { compositePen, loadPenAsset, penPlacement, penStrokes } from './pen.js';
import { ScenePlayer } from './player.js';
import { createTarget, renderFrameToBitmap } from './render-frame.js';
import { writeHandPsd } from './testing/hand-psd.js';
import { SYNTHETIC_NIB, buildSyntheticHand, writeSyntheticHand } from './testing/hand-fixture.js';
import { encodePng } from './testing/png-encode.js';
import {
  PEN_LIFT_FRAMES, PEN_LIFT_TICKS, TICKS_PER_FRAME, drawnLength, frameToTicks,
  resolveTimeline, strokePortion,
} from './timeline.js';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');

/** @param {{ width: number, height: number, data: Uint8Array }} bitmap */
const sha = (bitmap) => createHash('sha256').update(bitmap.data).digest('hex');

/** @param {number} ax @param {number} ay @param {number} bx @param {number} by */
const dist = (ax, ay, bx, by) => Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);

/** @param {import('./testing/hand-fixture.js').buildSyntheticHand extends Function ? ReturnType<typeof buildSyntheticHand> : never} hand */
function writeTrio(dir, hand) {
  const armPath = join(dir, `${hand.id}-arm.png`);
  writeFileSync(armPath, encodePng(hand.arm, hand.width, hand.height));
  writeFileSync(join(dir, `${hand.id}-tip.png`), encodePng(hand.tipLayer, hand.width, hand.height));
  writeFileSync(join(dir, `${hand.id}-shadow.png`), encodePng(hand.shadow, hand.width, hand.height));
  return armPath;
}

test('synthetic hand passes intake, and the tip stays within 2 px on every drawing frame', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hand-ok-'));
  try {
    const armPath = writeSyntheticHand(dir).armPath;
    const loaded = loadPenAsset(armPath);
    assert.equal(loaded.ok, true, JSON.stringify(loaded.ok ? '' : loaded.errors));
    if (!loaded.ok) return;
    const pen = loaded.pen;
    assert.equal(pen.scale, 0.5);
    assert.ok(pen.shadow);
    assert.ok(pen.rest.x > 1920 && pen.rest.y > 1080);
    assert.equal(pen.liftOffset.y, -12);

    const imported = importPreparedScene(FIXTURE);
    assert.equal(imported.ok, true);
    if (!imported.ok) return;
    const timeline = resolveTimeline(imported.scene);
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
      assert.ok(dist(place.x, place.y, tip[0], tip[1]) <= 2);
      const rendered = renderFrameToBitmap(timeline, frame, null, pen);
      const nib = nibCentroid(rendered);
      assert.ok(nib, `frame ${frame} did not draw the marker tip`);
      if (!nib) continue;
      assert.ok(
        dist(nib.x, nib.y, tip[0], tip[1]) <= 2,
        `frame ${frame}: measured tip ${nib.x},${nib.y} vs ${tip[0]},${tip[1]}`,
      );
      checked += 1;
    }
    assert.ok(checked > 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the hand enters from the bottom right, lifts between strokes, and leaves before the hold', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hand-move-'));
  try {
    const loaded = loadPenAsset(writeSyntheticHand(dir).armPath);
    assert.equal(loaded.ok, true);
    if (!loaded.ok) return;
    const pen = loaded.pen;
    const imported = importPreparedScene(FIXTURE);
    assert.equal(imported.ok, true);
    if (!imported.ok) return;
    const timeline = resolveTimeline(imported.scene);
    const shifted = {
      ...timeline,
      strokes: timeline.strokes.map((s) => ({
        ...s,
        startTicks: s.startTicks + PEN_LIFT_TICKS,
        endTicks: s.endTicks + PEN_LIFT_TICKS,
      })),
      durationTicks: timeline.durationTicks + PEN_LIFT_TICKS,
      durationFrames: timeline.durationFrames + PEN_LIFT_FRAMES,
    };
    const entry = penPlacement(shifted, 0, pen);
    assert.equal(entry.visible, true);
    if (!entry.visible) return;
    assert.equal(entry.lifted, true);
    assert.equal(entry.x, pen.rest.x + pen.liftOffset.x);
    assert.equal(entry.y, pen.rest.y + pen.liftOffset.y);

    const a = shifted.strokes[0];
    const b = shifted.strokes[1];
    const liftFrame = Math.ceil(a.endTicks / TICKS_PER_FRAME);
    const between = penPlacement(shifted, liftFrame, pen);
    assert.equal(between.visible, true);
    if (!between.visible) return;
    assert.equal(between.lifted, true);
    const endA = strokePortion(a, a.lengthPx).at(-1);
    const startB = strokePortion(b, 0).at(-1);
    assert.ok(endA && startB);
    const t = (frameToTicks(liftFrame) - a.endTicks) / (b.startTicks - a.endTicks);
    assert.ok(Math.abs(between.x - (endA[0] + (startB[0] - endA[0]) * t + pen.liftOffset.x)) < 1e-9);
    assert.ok(Math.abs(between.y - (endA[1] + (startB[1] - endA[1]) * t + pen.liftOffset.y)) < 1e-9);

    const held = {
      ...timeline,
      durationTicks: timeline.durationTicks + (PEN_LIFT_FRAMES + 3) * TICKS_PER_FRAME,
      durationFrames: timeline.durationFrames + PEN_LIFT_FRAMES + 3,
    };
    const bare = sha(renderFrameToBitmap(held, held.durationFrames, null, null));
    for (let frame = held.durationFrames - 3; frame <= held.durationFrames; frame += 1) {
      const place = penPlacement(held, frame, pen);
      assert.equal(place.visible, false, `hold frame ${frame} still shows the hand`);
      assert.equal(sha(renderFrameToBitmap(held, frame, null, pen)), bare);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a hand is hidden during a non-pen reveal, and preview matches export', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hand-par-'));
  try {
    const loaded = loadPenAsset(writeSyntheticHand(dir).armPath);
    assert.equal(loaded.ok, true);
    if (!loaded.ok) return;
    const imported = importPreparedScene(FIXTURE);
    assert.equal(imported.ok, true);
    if (!imported.ok) return;
    const timeline = resolveTimeline(imported.scene);
    const hidden = {
      ...timeline,
      reveals: [{
        layerId: timeline.strokes[0].layerId,
        mode: /** @type {const} */ ('fade'),
        direction: null,
        startTicks: 0,
        durationTicks: timeline.durationTicks,
      }],
    };
    let frame = 1;
    for (let f = 0; f < timeline.durationFrames; f += 1) {
      const ticks = frameToTicks(f);
      if (timeline.strokes.some((s) => ticks >= s.startTicks && ticks < s.endTicks)) {
        frame = f;
        break;
      }
    }
    assert.equal(
      sha(renderFrameToBitmap(hidden, frame, null, loaded.pen)),
      sha(renderFrameToBitmap(hidden, frame, null, null)),
    );

    const player = new ScenePlayer({
      scene: imported.scene,
      penFor: () => loaded.pen,
    });
    player.seek(frame);
    const preview = player.render();
    const exported = renderFrameToBitmap(timeline, frame, null, loaded.pen);
    assert.ok(preview);
    assert.ok(Buffer.from(preview.data).equals(Buffer.from(exported.data)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the shadow composites under the hand', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hand-sh-'));
  try {
    const loaded = loadPenAsset(writeSyntheticHand(dir).armPath);
    assert.equal(loaded.ok, true);
    if (!loaded.ok || !loaded.pen.shadow) return;
    const withShadow = createTarget(80, 160);
    const placement = /** @type {const} */ ({ visible: true, x: 20, y: 20, lifted: false });
    compositePen(withShadow, loaded.pen, placement);
    const bare = { ...loaded.pen, shadow: null };
    const noShadow = createTarget(80, 160);
    compositePen(noShadow, bare, placement);
    assert.notEqual(sha(withShadow), sha(noShadow));
    // A shadow pixel beside the arm (source x=28, y=200) is not covered by the arm.
    const tx = Math.round(20 + (28 - loaded.pen.tipAnchor.x) * loaded.pen.scale);
    const ty = Math.round(20 + (200 - loaded.pen.tipAnchor.y) * loaded.pen.scale);
    const i = (ty * withShadow.width + tx) * 4;
    assert.notEqual(withShadow.data[i + 3], 0);
    assert.ok(withShadow.data[i] < 100, 'shadow pixel should be dark');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('intake refuses a missing tip, two tips, an opaque background, a white fringe, and a short arm', () => {
  /** @type {{ name: string, code: string, phrase: string, edit: (hand: ReturnType<typeof buildSyntheticHand>) => void }[]} */
  const cases = [
    {
      name: 'no tip dot',
      code: 'pen.tip-missing',
      phrase: 'no tip dot',
      edit: (hand) => { hand.tipLayer.fill(0); },
    },
    {
      name: 'two tip dots',
      code: 'pen.tip-ambiguous',
      phrase: 'two tip dots',
      edit: (hand) => {
        for (let y = 100; y <= 104; y += 1) {
          for (let x = 4; x <= 8; x += 1) {
            const i = (y * hand.width + x) * 4;
            hand.tipLayer[i] = 230;
            hand.tipLayer[i + 3] = 255;
          }
        }
      },
    },
    {
      name: 'opaque background',
      code: 'pen.background-opaque',
      phrase: 'opaque background',
      edit: (hand) => {
        for (let i = 0; i < hand.arm.length; i += 4) {
          if (hand.arm[i + 3] === 0) {
            hand.arm[i] = 255;
            hand.arm[i + 1] = 255;
            hand.arm[i + 2] = 255;
          }
          hand.arm[i + 3] = 255;
        }
      },
    },
    {
      name: 'white fringe',
      code: 'pen.fringe',
      phrase: 'white fringe',
      edit: (hand) => {
        const i = (400 * hand.width + 15) * 4;
        hand.arm[i] = 255;
        hand.arm[i + 1] = 255;
        hand.arm[i + 2] = 255;
        hand.arm[i + 3] = 255;
      },
    },
    {
      name: 'short arm',
      code: 'pen.arm-short',
      phrase: 'does not reach the frame edge',
      edit: (hand) => {
        for (let y = 500; y < hand.height; y += 1) {
          for (let x = 0; x < hand.width; x += 1) hand.arm[(y * hand.width + x) * 4 + 3] = 0;
        }
      },
    },
  ];

  for (const item of cases) {
    const dir = mkdtempSync(join(tmpdir(), 'hand-no-'));
    try {
      const hand = buildSyntheticHand();
      item.edit(hand);
      const loaded = loadPenAsset(writeTrio(dir, hand));
      assert.equal(loaded.ok, false, item.name);
      if (loaded.ok) continue;
      assert.ok(
        loaded.errors.some((e) => e.code === item.code),
        `${item.name}: ${loaded.errors.map((e) => e.code).join(',')}`,
      );
      assert.ok(
        loaded.errors.some((e) => e.message.toLowerCase().includes(item.phrase)),
        `${item.name}: ${loaded.errors.map((e) => e.message).join(' | ')}`,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('a refused hand leaves the open project unchanged', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const scene = remasterScene(imported.scene, 'scn_hand', 'Hand scene');
  const dir = mkdtempSync(join(tmpdir(), 'hand-proj-'));
  try {
    const hand = buildSyntheticHand();
    hand.tipLayer.fill(0);
    const armPath = writeTrio(dir, hand);
    const session = new ProjectSession();
    assert.equal(session.create('prj_hand', 'Hand', [{
      scene,
      approval: approve(scene),
    }]).ok, true);
    assert.equal(session.save(dir).ok, true);
    const before = readFileSync(join(dir, 'project.json'));
    const open = session.project;
    const preview = openProjectPreview(/** @type {NonNullable<typeof open>} */ (open), 'scn_hand', { penPath: armPath });
    assert.equal(preview.ok, false);
    if (preview.ok) return;
    assert.equal(preview.errors[0].code, 'pen.tip-missing');
    const frozen = session.freeze('cut_bad', { penManifest: armPath });
    assert.equal(frozen.ok, false);
    if (frozen.ok) return;
    assert.ok(frozen.errors.some((e) => e.code === 'pen.tip-missing'));
    assert.equal(session.project, open);
    assert.ok(before.equals(readFileSync(join(dir, 'project.json'))));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a frozen hand stays byte-identical after the source file changes', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  const scene = remasterScene(imported.scene, 'scn_hand', 'Hand scene');
  const dir = mkdtempSync(join(tmpdir(), 'hand-frz-'));
  try {
    const artDir = join(dir, 'art');
    mkdirSync(artDir);
    const armPath = writeSyntheticHand(artDir).armPath;
    const session = new ProjectSession();
    assert.equal(session.create('prj_hand', 'Hand', [{ scene, approval: approve(scene) }]).ok, true);
    const wavPath = join(dir, 'vo.wav');
    writeFileSync(wavPath, buildPcmWav({ durationTicks: 120 * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }));
    assert.equal(session.importNarration(wavPath).ok, true);
    assert.equal(session.save(dir).ok, true);
    const frozen = session.freeze('cut_hand', { penManifest: armPath });
    assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
    if (!frozen.ok) return;
    assert.equal(frozen.snapshot.document.schemaVersion, 4);
    assert.equal(frozen.snapshot.document.pen?.scale, 0.5);
    assert.ok(frozen.snapshot.document.pen?.shadowSha256);
    const timeline = frozen.snapshot.scenes[0].timeline;
    let frame = 0;
    for (let f = 0; f < timeline.durationFrames; f += 1) {
      const ticks = frameToTicks(f);
      if (timeline.strokes.some((s) => ticks >= s.startTicks && ticks < s.endTicks)) {
        frame = f;
        break;
      }
    }
    const samples = [frame, timeline.durationFrames];
    const before = samples.map((f) => rawFrameSha256(composeExportFrame(frozen.snapshot, f).output));
    const finalBare = rawFrameSha256(composeExportFrame({
      ...frozen.snapshot,
      document: { ...frozen.snapshot.document, pen: null },
    }, timeline.durationFrames).output);
    assert.equal(before[1], finalBare);

    const source = readFileSync(armPath);
    source[Math.min(40, source.length - 1)] ^= 0xff;
    writeFileSync(armPath, source);
    const again = loadRenderSnapshot(join(dir, 'renders', 'cut_hand'));
    assert.equal(again.ok, true, JSON.stringify(again.errors));
    if (!again.ok) return;
    const after = samples.map((f) => rawFrameSha256(composeExportFrame(again.snapshot, f).output));
    assert.deepEqual(after, before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a PSD with hand, tip, and shadow layers passes the same intake', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hand-psd-'));
  try {
    const hand = buildSyntheticHand();
    const psdPath = join(dir, 'synthetic-hand.psd');
    writeFileSync(psdPath, writeHandPsd({
      width: hand.width,
      height: hand.height,
      layers: [
        { name: 'shadow', data: hand.shadow },
        { name: 'hand', data: hand.arm },
        { name: 'tip', data: hand.tipLayer },
      ],
    }));
    const loaded = loadHandAsset(psdPath);
    assert.equal(loaded.ok, true, JSON.stringify(loaded.ok ? '' : loaded.errors));
    if (!loaded.ok) return;
    assert.equal(loaded.pen.tipAnchor.x, hand.tip.x);
    assert.equal(loaded.pen.tipAnchor.y, hand.tip.y);
    assert.ok(loaded.pen.shadow);
    assert.equal(loaded.report.reachesEdge, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * @param {{ width: number, height: number, data: Uint8Array }} bitmap
 * @returns {{ x: number, y: number } | null}
 */
function nibCentroid(bitmap) {
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let y = 0; y < bitmap.height; y += 1) {
    for (let x = 0; x < bitmap.width; x += 1) {
      const i = (y * bitmap.width + x) * 4;
      if (bitmap.data[i] !== SYNTHETIC_NIB.r || bitmap.data[i + 1] !== SYNTHETIC_NIB.g || bitmap.data[i + 2] !== SYNTHETIC_NIB.b) continue;
      n += 1;
      sx += x;
      sy += y;
    }
  }
  if (n === 0) return null;
  return { x: sx / n, y: sy / n };
}

/** @param {import('./import-prepared-scene.js').Scene} scene */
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
    reviewedRegions: [{ id: 'reg_overlap', note: 'Checked.' }],
    revision: 1,
  });
}
