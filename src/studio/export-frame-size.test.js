// Export at the project's frame size, and the hand in it (decision 0101).
// Hands here are synthetic; no production art.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import {
  ProjectSession, composeExportFrame, probeMedia, rawFrameSha256, remasterScene, resolveBinary,
} from '../project/index.js';
import { FRAME_SIZES } from '../scene/frame-sizes.js';
import { assessHandAsset, handReachError, handRest } from '../scene/hand-asset.js';
import { importPreparedScene } from '../scene/import-prepared-scene.js';
import { penPlacement } from '../scene/pen.js';
import { buildSyntheticHand, writeSyntheticHand } from '../scene/testing/hand-fixture.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { frameToTicks, TICKS_PER_FRAME } from '../scene/timeline.js';
import { buildPcmWav } from '../scene/wav.js';
import { exportStudioProject } from './export.js';
import { createHandStore } from './hand.js';
import { createStudioServer } from './http.js';
import { renderStudioPreviewFrame } from './preview.js';
import { clearStudioProjectCache, openStudioProject } from './projects.js';

const FFPROBE = resolveBinary('ffprobe');

/** The production hand's reach on its 2400×2400 master, in master pixels. */
const PRODUCTION_REACH = Object.freeze({ right: 1728, below: 2209 });
/** An arm long enough for the tallest frame, which needs 3,838 px. */
const LONG_REACH = Object.freeze({ below: 3900 });

/** Cue, in frames, that leaves a whole entry before the first stroke. */
const CUE_FRAMES = 10;

/** @param {string} dir */
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @param {{ width: number, height: number }} size */
const label = ({ width, height }) => `${width}×${height}`;

/** @param {string} dir */
function fingerprint(dir) {
  const hash = createHash('sha256');
  const walk = (/** @type {string} */ current) => {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      hash.update(`${relative(dir, path).replaceAll('\\', '/')}\n`);
      if (statSync(path).isDirectory()) walk(path);
      else hash.update(readFileSync(path));
    }
  };
  walk(dir);
  return hash.digest('hex');
}

/**
 * Save a project of one scene drawn at the project's size: two short ink lines.
 * @param {string} dir project folder to create
 * @param {{ width: number, height: number }} size
 * @param {{ inkLength?: number, cueFrames?: number, narrationFrames?: number }} [options]
 */
function saveProject(dir, size, { inkLength = 30, cueFrames = CUE_FRAMES, narrationFrames = 0 } = {}) {
  const source = mkdtempSync(join(tmpdir(), 'size-src-'));
  try {
    const { width, height } = size;
    mkdirSync(join(source, 'layers'));
    const ink = new Uint8Array(width * height * 4);
    const x0 = Math.round(width * 0.2);
    const x1 = x0 + inkLength;
    const rows = [Math.round(height * 0.4), Math.round(height * 0.4) + 60];
    for (const row of rows) {
      for (let y = row - 3; y <= row + 3; y += 1) {
        for (let x = x0; x <= x1; x += 1) ink.set([31, 41, 51, 255], (y * width + x) * 4);
      }
    }
    writeFileSync(join(source, 'reference.png'), encodePng(ink, width, height));
    writeFileSync(join(source, 'layers', 'mark.png'), encodePng(ink, width, height));
    writeFileSync(join(source, 'handoff.json'), JSON.stringify({
      schemaVersion: 1,
      sceneId: 'scn_a',
      name: 'Two marks',
      canvas: { width, height },
      colorRoles: { 'ink.primary': '#1F2933' },
      reference: { file: 'reference.png' },
      layers: [{ id: 'lyr_mark', name: 'Mark', file: 'layers/mark.png' }],
      paths: rows.map((row, i) => ({
        id: `pth_${i}`,
        layerId: 'lyr_mark',
        type: 'polyline',
        pass: 'ink',
        colorRole: 'ink.primary',
        points: [[x0, row], [x1, row]],
      })),
      drawOrder: ['pth_0', 'pth_1'],
    }));
    const imported = importPreparedScene(source);
    assert.equal(imported.ok, true, JSON.stringify(imported.ok ? '' : imported.errors));
    if (!imported.ok) throw new Error('import');
    const scene = remasterScene(imported.scene, 'scn_a', 'Two marks');
    const session = new ProjectSession();
    const created = session.create('prj_a', 'A', [{
      scene,
      approval: {
        status: 'approved',
        sceneId: scene.id,
        sourceSha256: 'a'.repeat(64),
        paths: scene.paths.map((p) => ({ ...p, points: p.points.map((pt) => [pt[0], pt[1]]) })),
        drawOrder: [...scene.drawOrder],
        reviewedRegions: [],
        revision: 1,
      },
    }], { size: { width, height } });
    assert.equal(created.ok, true, JSON.stringify(created.ok ? '' : created.errors));
    if (narrationFrames > 0) {
      const wav = join(source, 'vo.wav');
      writeFileSync(wav, buildPcmWav({
        durationTicks: narrationFrames * TICKS_PER_FRAME, sampleRate: 44100, channels: 1,
      }));
      assert.equal(session.importNarration(wav).ok, true);
    }
    assert.equal(session.setObjectCue('scn_a', 'lyr_mark', cueFrames * TICKS_PER_FRAME).ok, true);
    assert.equal(session.setSceneHold('scn_a', 10 * TICKS_PER_FRAME).ok, true);
    mkdirSync(dir, { recursive: true });
    assert.equal(session.save(dir).ok, true);
    return session;
  } finally {
    cleanup(source);
  }
}

/**
 * @param {string} root
 * @param {string} name
 * @param {import('../scene/testing/hand-fixture.js').SyntheticReach} [reach]
 */
function handFolder(root, name, reach) {
  const handDir = join(root, name);
  mkdirSync(handDir);
  writeSyntheticHand(handDir, reach);
  return handDir;
}

/** Leftmost and rightmost columns in which two frames differ, or null when none do. */
function differingColumns(a, b) {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < a.data.length; i += 4) {
    if (a.data[i] === b.data[i] && a.data[i + 1] === b.data[i + 1] && a.data[i + 2] === b.data[i + 2]) continue;
    const x = (i / 4) % a.width;
    if (x < min) min = x;
    if (x > max) max = x;
  }
  return max < 0 ? null : { min, max };
}

test('a 16:9 export has the frames it had before export followed the project size', () => {
  // Captured from the same project and synthetic hand on the commit before this change.
  const before = '335b70aa48da70a5d9f2c99674296fde4e71000746b878d80b0c3937482a4460';
  const root = mkdtempSync(join(tmpdir(), 'size-golden-'));
  try {
    const session = saveProject(join(root, 'project'), FRAME_SIZES[0], { inkLength: 90, cueFrames: 30 });
    const hand = handFolder(root, 'hand');
    const frozen = session.freeze('cut', { penManifest: join(hand, 'synthetic-hand-arm.png') });
    assert.equal(frozen.ok, true, JSON.stringify(frozen.ok ? '' : frozen.errors));
    if (!frozen.ok) return;
    const hashes = [];
    for (let f = 0; f <= frozen.snapshot.scenes[0].timeline.durationFrames; f += 1) {
      hashes.push(rawFrameSha256(composeExportFrame(frozen.snapshot, f).output));
    }
    assert.equal(hashes.length, 83);
    assert.equal(createHash('sha256').update(hashes.join('\n')).digest('hex'), before);
  } finally {
    cleanup(root);
  }
});

test('the hand rests just outside the bottom right of each frame size', () => {
  assert.deepEqual({ ...handRest() }, { x: 1984, y: 1144 }, '16:9 stays where it was');
  for (const size of FRAME_SIZES) {
    assert.deepEqual({ ...handRest(size) }, { x: size.width + 64, y: size.height + 64 }, label(size));
  }
});

test('at each size the arm must reach the bottom or the right edge, checked on both sides of the limit', () => {
  const needed = {
    '1920×1080': { below: 2158, right: 3838 },
    '1080×1920': { below: 3838, right: 2158 },
    '1080×1350': { below: 2698, right: 2158 },
    '1350×1080': { below: 2158, right: 2698 },
    '1080×1080': { below: 2158, right: 2158 },
  };
  assert.deepEqual(FRAME_SIZES.map(label).sort(), Object.keys(needed).sort());
  for (const size of FRAME_SIZES) {
    const { below, right } = needed[label(size)];
    const reach = (belowTipPx, rightOfTipPx) => handReachError({ belowTipPx, rightOfTipPx, scale: 0.5 }, size);
    assert.equal(reach(below, 0), null, `${label(size)} reaches the bottom`);
    assert.equal(reach(0, right), null, `${label(size)} reaches the right`);
    const short = reach(below - 1, right - 1);
    assert.equal(short?.code, 'pen.arm-short', label(size));
    assert.match(short.message, new RegExp(`${label(size)} frame`));
    assert.match(short.message, new RegExp(`${below} px down or ${right} px across`));

    // The same limit measured from painted rasters, not numbers.
    for (const [arm, ok] of [
      [{ below }, true],
      [{ below: below - 1 }, false],
      [{ below: 1200, right }, true],
      [{ below: 1200, right: right - 1 }, false],
    ]) {
      const hand = buildSyntheticHand(arm);
      const raster = (data) => ({ width: hand.width, height: hand.height, data });
      const assessed = assessHandAsset({ arm: raster(hand.arm), tip: raster(hand.tipLayer), frame: size });
      assert.equal(assessed.ok, ok, `${label(size)} ${JSON.stringify(arm)}`);
      if (!assessed.ok) assert.deepEqual(assessed.errors.map((e) => e.code), ['pen.arm-short']);
    }
  }
});

test('each size exports at its own width and height, 30 fps, H.264 and AAC', async () => {
  const root = mkdtempSync(join(tmpdir(), 'size-export-'));
  clearStudioProjectCache();
  try {
    const projectsDir = join(root, 'projects');
    const store = createHandStore({ handDir: handFolder(root, 'hand', LONG_REACH) });
    for (const size of FRAME_SIZES) {
      const id = `p${size.width}x${size.height}`;
      saveProject(join(projectsDir, id), size, { narrationFrames: 40 });
      const result = await exportStudioProject(projectsDir, id, { snapshotId: 'cut', hand: store });
      assert.equal(result.ok, true, `${label(size)} ${JSON.stringify(result.ok ? '' : result.errors)}`);
      if (!result.ok) continue;
      const probed = await probeMedia(/** @type {string} */ (FFPROBE), result.artifact.path);
      assert.equal(probed.ok, true, JSON.stringify(probed.ok ? '' : probed.errors));
      if (!probed.ok) continue;
      const { width, height, fps, videoCodec, audioCodec } = probed.probe;
      assert.deepEqual(
        { width, height, fps, videoCodec, audioCodec },
        { width: size.width, height: size.height, fps: 30, videoCodec: 'h264', audioCodec: 'aac' },
        label(size),
      );
      const snapshot = JSON.parse(readFileSync(join(projectsDir, id, 'renders', 'cut', 'snapshot.json'), 'utf8'));
      assert.deepEqual(snapshot.pen.rest, { x: size.width + 64, y: size.height + 64 });
      assert.equal(snapshot.pen.scale, 0.5);
    }
  } finally {
    clearStudioProjectCache();
    cleanup(root);
  }
});

test('at each size the hand is out of the frame until it enters and once it has left, at one pixel size', () => {
  const root = mkdtempSync(join(tmpdir(), 'size-pixels-'));
  try {
    const hand = join(handFolder(root, 'hand', LONG_REACH), 'synthetic-hand-arm.png');
    const widths = [];
    for (const size of FRAME_SIZES) {
      const session = saveProject(join(root, `${size.width}x${size.height}`), size);
      const frozen = session.freeze('cut', { penManifest: hand });
      assert.equal(frozen.ok, true, JSON.stringify(frozen.ok ? '' : frozen.errors));
      if (!frozen.ok) continue;
      const { timeline } = frozen.snapshot.scenes[0];
      const { pen } = frozen.snapshot.document;
      const bare = { ...frozen.snapshot, document: { ...frozen.snapshot.document, pen: null } };
      const placed = [];
      for (let f = 0; f <= timeline.durationFrames; f += 1) {
        if (penPlacement(timeline, f, pen).visible) placed.push(f);
      }
      // The first placed frame has the hand at its rest point; it moves in after it.
      const rest = placed[0];
      const gone = placed[placed.length - 1] + 1;
      assert.ok(rest > 0 && gone < timeline.durationFrames, 'there are frames before entry and after exit');
      assert.ok(frameToTicks(rest) < timeline.strokes[0].startTicks);
      for (let f = 0; f <= timeline.durationFrames; f += 1) {
        const shown = composeExportFrame(frozen.snapshot, f).output;
        assert.equal(shown.width, size.width);
        assert.equal(shown.height, size.height);
        if (f <= rest || f >= gone) {
          assert.equal(
            rawFrameSha256(shown),
            rawFrameSha256(composeExportFrame(bare, f).output),
            `${label(size)} frame ${f} has a hand pixel`,
          );
        }
      }
      const drawing = Math.ceil(timeline.strokes[0].startTicks / TICKS_PER_FRAME) + 2;
      const columns = differingColumns(
        composeExportFrame(frozen.snapshot, drawing).output,
        composeExportFrame(bare, drawing).output,
      );
      assert.ok(columns, `${label(size)} frame ${drawing} draws the hand`);
      if (columns) widths.push(columns.max - columns.min);
    }
    assert.equal(widths.length, FRAME_SIZES.length);
    assert.deepEqual(widths, widths.map(() => widths[0]), 'the hand is the same size in pixels');
  } finally {
    cleanup(root);
  }
});

test('a hand as long as the production hand exports 16:9, 5:4 and 1:1, and is refused for 4:5 and 9:16', async () => {
  const root = mkdtempSync(join(tmpdir(), 'size-short-'));
  clearStudioProjectCache();
  try {
    const projectsDir = join(root, 'projects');
    const short = createHandStore({ handDir: handFolder(root, 'short', PRODUCTION_REACH) });
    const long = createHandStore({ handDir: handFolder(root, 'long', LONG_REACH) });
    const refusedNeeds = {
      '1080×1350': '2698 px down or 2158 px across',
      '1080×1920': '3838 px down or 2158 px across',
    };
    for (const size of FRAME_SIZES) {
      const id = `p${size.width}x${size.height}`;
      const dir = join(projectsDir, id);
      saveProject(dir, size);
      const needed = refusedNeeds[label(size)];
      if (needed === undefined) {
        assert.equal(short.describe(size).status, 'set', label(size));
        const exported = await exportStudioProject(projectsDir, id, { snapshotId: 'cut', hand: short });
        assert.equal(exported.ok, true, `${label(size)} ${JSON.stringify(exported.ok ? '' : exported.errors)}`);
        continue;
      }

      // An earlier render, made with art that reaches, must survive the refusal.
      const earlier = await exportStudioProject(projectsDir, id, { snapshotId: 'earlier', hand: long });
      assert.equal(earlier.ok, true, JSON.stringify(earlier.ok ? '' : earlier.errors));
      const before = fingerprint(dir);

      const shown = short.describe(size);
      assert.equal(shown.status, 'refused', label(size));
      assert.match(shown.message, /synthetic-hand.*refused.*does not reach/);
      assert.ok(shown.message.includes(needed), shown.message);
      assert.ok(shown.message.includes('2209 px below the tip and 1728 px to the right'), shown.message);

      const refused = await exportStudioProject(projectsDir, id, { snapshotId: 'cut', hand: short });
      assert.equal(refused.ok, false, label(size));
      if (refused.ok) continue;
      assert.equal(refused.errors[0].code, 'pen.arm-short');
      assert.ok(refused.errors[0].message.includes(needed), refused.errors[0].message);
      assert.equal(existsSync(join(dir, 'renders', 'cut')), false);
      assert.equal(fingerprint(dir), before, `${label(size)} changed`);

      // A direct freeze refuses it too, and writes nothing.
      const session = new ProjectSession();
      assert.equal(session.open(dir).ok, true);
      const frozen = session.freeze('direct', { penManifest: join(root, 'short', 'synthetic-hand-arm.png') });
      assert.equal(frozen.ok, false);
      assert.equal(fingerprint(dir), before);

      // The studio preview still draws the owner's hand, not the placeholder: the
      // same pixels as the same art drawing where 16:9 accepts it.
      const opened = openStudioProject(projectsDir, id);
      assert.equal(opened.ok, true);
      if (!opened.ok) continue;
      const frame = CUE_FRAMES + 2;
      const withHand = renderStudioPreviewFrame(opened.project, frame, { hand: short });
      const accepted = renderStudioPreviewFrame(opened.project, frame, {
        hand: { resolve: () => short.resolve(FRAME_SIZES[0]) },
      });
      const placeholder = renderStudioPreviewFrame(opened.project, frame);
      assert.equal(withHand.ok && accepted.ok && placeholder.ok, true);
      if (!withHand.ok || !accepted.ok || !placeholder.ok) continue;
      assert.equal(withHand.sha256, accepted.sha256);
      assert.notEqual(withHand.sha256, placeholder.sha256);

      const studio = createStudioServer({
        host: '127.0.0.1', port: 0, projectsDir, handDir: join(root, 'short'),
      });
      const { port } = await studio.listen({ port: 0 });
      try {
        const url = `http://127.0.0.1:${port}/api/projects/${id}`;
        const loaded = await (await fetch(url)).json();
        assert.equal(loaded.project.hand.status, 'refused');
        assert.ok(loaded.project.hand.message.includes(needed), loaded.project.hand.message);
        const posted = await fetch(`${url}/export`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
        });
        assert.equal(posted.status, 400);
        assert.ok((await posted.json()).errors[0].message.includes(needed));
      } finally {
        await studio.close();
      }
      assert.equal(fingerprint(dir), before);
    }
  } finally {
    clearStudioProjectCache();
    cleanup(root);
  }
});
