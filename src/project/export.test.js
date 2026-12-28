import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene, TICKS_PER_FRAME } from '../scene/index.js';
import { encodePng } from '../scene/testing/png-encode.js';
import {
  DECODED_FRAME_MAX_CHANNEL_DELTA, DECODED_FRAME_MAX_MEAN_ABS_ERROR,
  ProjectPreview, ProjectSession, RENDERS_DIR, composeExportFrame, cueProjectFrame,
  decodeMp4FrameRgb, exportFrameCount, exportNarratedMp4, loadRenderSnapshot,
  measureDecodedTolerance, probeMedia, rawFrameSha256, remasterScene, resolveBinary,
} from './index.js';
import { runBinary, runBinaryWithFrames } from './export-ffmpeg.js';

/** At 1920×1080 RGBA, one Node Buffer (2 GiB) holds 258 frames; the old exporter failed from 259. */
const OLD_BUFFER_LIMIT_FRAMES = 258;

/** @param {number} ms */
function sleepSync(ms) {
  const lock = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(lock, 0, 0, ms);
}

/** @param {number} pid */
function pidIsRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

const FFMPEG = resolveBinary('ffmpeg');
const FFPROBE = resolveBinary('ffprobe');

/** @returns {{ sceneA: import('../scene/import-prepared-scene.js').Scene, sceneB: import('../scene/import-prepared-scene.js').Scene }} */
function twoScenes() {
  const base = importPreparedScene(FIXTURE);
  assert.equal(base.ok, true, JSON.stringify(base.errors));
  return {
    sceneA: remasterScene(base.scene, 'scn_intro', 'Intro'),
    sceneB: remasterScene(base.scene, 'scn_middle', 'Middle'),
  };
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

/**
 * Tiny one-stroke scene so encode tests stay fast (a few frames, still 1080p out).
 * @param {string} parent
 * @param {string} sceneId
 */
function writeShortScene(parent, sceneId) {
  const dir = join(parent, sceneId);
  mkdirSync(join(dir, 'layers'), { recursive: true });
  const w = 320;
  const h = 180;
  const ink = new Uint8Array(w * h * 4);
  writeFileSync(join(dir, 'reference.png'), encodePng(ink, w, h));
  writeFileSync(join(dir, 'layers', 'mark.png'), encodePng(ink, w, h));
  const handoff = {
    schemaVersion: 1,
    sceneId,
    name: 'Short mark',
    canvas: { width: w, height: h },
    colorRoles: { 'ink.primary': '#1F2933' },
    reference: { file: 'reference.png' },
    layers: [{ id: 'lyr_mark', name: 'Mark', file: 'layers/mark.png' }],
    paths: [{
      id: 'pth_mark',
      layerId: 'lyr_mark',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      // ~50 px → about 10 frames at 150 px/s.
      points: [[40, 90], [90, 90]],
    }],
    drawOrder: ['pth_mark'],
  };
  writeFileSync(join(dir, 'handoff.json'), JSON.stringify(handoff, null, 2));
  const imported = importPreparedScene(dir);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return imported.scene;
}

/** Short narrated two-scene project frozen for encode tests. */
function frozenShortCut(narrationFrames = 40) {
  const root = mkdtempSync(join(tmpdir(), 'export-short-'));
  const sceneA = remasterScene(writeShortScene(root, 'src_a'), 'scn_a', 'A');
  const sceneB = remasterScene(writeShortScene(root, 'src_b'), 'scn_b', 'B');
  const projectDir = join(root, 'project');
  mkdirSync(projectDir);

  const wavPath = join(root, 'vo.wav');
  // Cover both scenes with a little overrun so the hold-after-video path is exercised.
  writeFileSync(wavPath, buildPcmWav({ durationTicks: narrationFrames * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }));

  const session = new ProjectSession();
  assert.equal(session.create('prj_export', 'Export fixture', [
    { scene: sceneA, approval: approve(sceneA) },
    { scene: sceneB, approval: approve(sceneB) },
  ]).ok, true);
  assert.equal(session.importNarration(wavPath).ok, true);
  assert.equal(session.setSceneCue('scn_a', 0).ok, true);
  assert.equal(session.setSceneHold('scn_a', TICKS_PER_FRAME).ok, true);
  assert.equal(session.setSceneCue('scn_b', 15 * TICKS_PER_FRAME).ok, true);
  assert.equal(session.setObjectCue('scn_b', 'lyr_mark', 0).ok, true);
  assert.equal(session.save(projectDir).ok, true);
  const frozen = session.freeze('cut_export');
  assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
  return { root, session, projectDir, snapshot: frozen.snapshot, snapshotDir: join(projectDir, RENDERS_DIR, 'cut_export') };
}

/** Longer fixture-based freeze for cue parity (raw frames only). */
function frozenFixtureCut() {
  const { sceneA, sceneB } = twoScenes();
  const dir = mkdtempSync(join(tmpdir(), 'export-fix-'));
  const wavPath = join(dir, 'vo.wav');
  writeFileSync(wavPath, buildPcmWav({ durationTicks: 600 * TICKS_PER_FRAME, sampleRate: 44100, channels: 1 }));
  const session = new ProjectSession();
  assert.equal(session.create('prj_cut', 'Cue cut', [
    { scene: sceneA, approval: approve(sceneA) },
    { scene: sceneB, approval: approve(sceneB) },
  ]).ok, true);
  assert.equal(session.importNarration(wavPath).ok, true);
  assert.equal(session.setSceneCue('scn_intro', 0).ok, true);
  assert.equal(session.setSceneHold('scn_intro', 2 * TICKS_PER_FRAME).ok, true);
  assert.equal(session.setSceneCue('scn_middle', 200 * TICKS_PER_FRAME).ok, true);
  assert.equal(session.setObjectCue('scn_middle', 'lyr_cards', TICKS_PER_FRAME).ok, true);
  assert.equal(session.save(dir).ok, true);
  const frozen = session.freeze('cut_cues');
  assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
  return { dir, session, snapshot: frozen.snapshot, snapshotDir: join(dir, RENDERS_DIR, 'cut_cues') };
}

/** @param {number} durationTicks @param {number} frequency @param {number} amplitude */
function toneWav(durationTicks, frequency, amplitude = 0.2) {
  const wav = buildPcmWav({ durationTicks, sampleRate: 44100, channels: 2 });
  const frames = (wav.length - 44) / 4;
  for (let frame = 0; frame < frames; frame += 1) {
    const value = Math.round(amplitude * 32767 * Math.sin((2 * Math.PI * frequency * frame) / 44100));
    wav.writeInt16LE(value, 44 + frame * 4);
    wav.writeInt16LE(value, 46 + frame * 4);
  }
  return wav;
}

/** @param {Buffer} pcm @param {number} startSec @param {number} endSec */
function pcmRms(pcm, startSec, endSec) {
  const first = Math.floor(startSec * 44100);
  const last = Math.min(Math.floor(endSec * 44100), pcm.length / 4);
  let sum = 0;
  let count = 0;
  for (let frame = first; frame < last; frame += 1) {
    for (let channel = 0; channel < 2; channel += 1) {
      const sample = pcm.readInt16LE((frame * 2 + channel) * 2) / 32768;
      sum += sample * sample;
      count += 1;
    }
  }
  return Math.sqrt(sum / count);
}

test('ffmpeg and ffprobe are available for export tests', () => {
  assert.ok(FFMPEG, 'ffmpeg must be on PATH (or FFMPEG_PATH) for C009 export tests');
  assert.ok(FFPROBE, 'ffprobe must be on PATH (or FFPROBE_PATH) for C009 export tests');
});

test('raw export frames match preview at agreed cues within one frame and hash stably', () => {
  const { dir, snapshot } = frozenFixtureCut();
  try {
    const project = {
      scenes: snapshot.scenes,
      narration: snapshot.document.narration,
    };
    const introPreview = new ProjectPreview(/** @type {any} */ (project), 'scn_intro');
    const middlePreview = new ProjectPreview(/** @type {any} */ (project), 'scn_middle');

    const samples = [
      { name: 'beginning', projectFrame: 0, preview: introPreview, local: 0 },
      {
        // The first 15 frames of a later scene are the scene wipe, so they are
        // not the next scene's own preview frame.
        name: 'scene transition',
        projectFrame: cueProjectFrame(snapshot.scenes[1].cueTicks),
        preview: middlePreview,
        local: null,
      },
      {
        name: 'after scene wipe',
        projectFrame: cueProjectFrame(snapshot.scenes[1].cueTicks) + 15,
        preview: middlePreview,
        local: 15,
      },
      {
        name: 'object cue',
        projectFrame: cueProjectFrame(snapshot.scenes[1].cueTicks + snapshot.scenes[1].objectCues[0].cueTicks),
        preview: middlePreview,
        local: snapshot.scenes[1].objectCues[0].cueTicks / TICKS_PER_FRAME >= 15
          ? cueProjectFrame(snapshot.scenes[1].objectCues[0].cueTicks)
          : null,
      },
      {
        name: 'ending hold',
        projectFrame: exportFrameCount(snapshot) - 1,
        preview: middlePreview,
        local: null,
      },
    ];

    /** @type {Map<string, string>} */
    const hashes = new Map();
    for (const sample of samples) {
      const composed = composeExportFrame(snapshot, sample.projectFrame);
      assert.equal(composed.output.width, 1920);
      assert.equal(composed.output.height, 1080);
      const hash = rawFrameSha256(composed.output);
      hashes.set(sample.name, hash);

      if (sample.local !== null) {
        sample.preview.seek(sample.local);
        const preview = sample.preview.render();
        assert.ok(preview);
        // Exact match on the scene-sized source; export is a deterministic 6× scale.
        assert.equal(
          createHash('sha256').update(composed.source.data).digest('hex'),
          createHash('sha256').update(preview.data).digest('hex'),
          `${sample.name}: export source must equal preview`,
        );
      }
    }

    // Re-compose: fixed-environment hashes are stable.
    for (const sample of samples) {
      const again = rawFrameSha256(composeExportFrame(snapshot, sample.projectFrame).output);
      assert.equal(again, hashes.get(sample.name), `${sample.name} hash must be stable`);
    }
  } finally {
    cleanup(dir);
  }
});

test('exported MP4 plays with video and voiceover at 1920×1080 30 fps', async () => {
  const { root, snapshot, snapshotDir } = frozenShortCut();
  try {
    const out = join(snapshotDir, 'export.mp4');
    const result = await exportNarratedMp4(snapshot, out);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.equal(existsSync(out), true);
    assert.equal(result.artifact.width, 1920);
    assert.equal(result.artifact.height, 1080);
    assert.equal(result.artifact.fps, 30);
    assert.equal(result.artifact.videoCodec, 'h264');
    assert.equal(result.artifact.audioCodec, 'aac');
    assert.equal(result.artifact.frameCount, exportFrameCount(snapshot));
    assert.ok(result.artifact.sha256.length === 64);
  } finally {
    cleanup(root);
  }
});

test('music loops through a longer video, matches its set level, and fades below -20 dB at the end', async () => {
  const { root, session, projectDir } = frozenShortCut();
  try {
    session.setSceneHold('scn_b', 6 * 600);
    const musicPath = join(root, 'five-second-tone.wav');
    writeFileSync(musicPath, toneWav(5 * 600, 440));
    assert.equal(session.importMusic(musicPath).ok, true);
    assert.equal(session.setMusicGain(-18).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    const frozen = session.freeze('cut_music');
    assert.equal(frozen.ok, true, JSON.stringify(frozen.errors));
    if (!frozen.ok) return;
    assert.equal(frozen.snapshot.document.music?.gainDb, -18);
    const out = join(projectDir, RENDERS_DIR, 'cut_music', 'export.mp4');
    const exported = await exportNarratedMp4(frozen.snapshot, out);
    assert.equal(exported.ok, true, JSON.stringify(exported.errors));
    if (!exported.ok) return;
    const decoded = await runBinary(/** @type {string} */ (FFMPEG), [
      '-v', 'error', '-i', out, '-map', '0:a:0', '-f', 's16le', '-acodec', 'pcm_s16le', '-ar', '44100', '-ac', '2', 'pipe:1',
    ]);
    assert.equal(decoded.ok, true, JSON.stringify(decoded.errors));
    if (!decoded.ok) return;
    const originalRms = pcmRms(toneWav(600, 440), 0, 1);
    const steadyRms = pcmRms(decoded.stdout, 1, 2);
    const measuredGainDb = 20 * Math.log10(steadyRms / originalRms);
    assert.ok(Math.abs(measuredGainDb - (-18)) <= 1, `expected -18 dB, measured ${measuredGainDb.toFixed(2)} dB`);
    assert.ok(pcmRms(decoded.stdout, 4.95, 5.05) > steadyRms * 0.5, 'the five-second loop must have no audible gap');
    const beforeFadeRms = pcmRms(decoded.stdout, 4.6, 4.7);
    const last100msRms = pcmRms(decoded.stdout, exported.artifact.durationSec - 0.1, exported.artifact.durationSec);
    assert.ok(last100msRms <= beforeFadeRms * 0.1, 'the final 100 ms must be at least 20 dB below the pre-fade level');
    assert.ok(Math.abs(exported.artifact.durationSec - exportFrameCount(frozen.snapshot) / 30) <= 1 / 30,
      'the music mix follows the video end within one frame');
  } finally { cleanup(root); }
});

test('decoded cue samples meet the documented visual tolerance', async () => {
  const { root, snapshot, snapshotDir } = frozenShortCut();
  try {
    const out = join(snapshotDir, 'export.mp4');
    const encoded = await exportNarratedMp4(snapshot, out);
    assert.equal(encoded.ok, true, JSON.stringify(encoded.errors));

    const frames = [
      0,
      cueProjectFrame(snapshot.scenes[1].cueTicks),
      exportFrameCount(snapshot) - 1,
    ];
    for (const frame of frames) {
      const raw = composeExportFrame(snapshot, frame).output;
      const decoded = await decodeMp4FrameRgb(out, frame, {
        width: 1920,
        height: 1080,
        ffmpegPath: FFMPEG ?? undefined,
      });
      assert.equal(decoded.ok, true, JSON.stringify(decoded.errors));
      const cmp = measureDecodedTolerance(decoded.rgb, raw);
      assert.equal(
        cmp.ok,
        true,
        `frame ${frame}: mean=${cmp.meanAbsError} max=${cmp.maxChannelDelta} (limits ${DECODED_FRAME_MAX_MEAN_ABS_ERROR}/${DECODED_FRAME_MAX_CHANNEL_DELTA})`,
      );
    }
  } finally {
    cleanup(root);
  }
});

test('re-exporting the original snapshot after a revision reproduces the original cut', async () => {
  const { root, session, snapshotDir, projectDir } = frozenShortCut();
  try {
    const firstOut = join(snapshotDir, 'export-a.mp4');
    const first = await session.exportSnapshot('cut_export', firstOut);
    assert.equal(first.ok, true, JSON.stringify(first.errors));
    const firstSha = first.artifact.sha256;
    const firstRaw = [
      rawFrameSha256(composeExportFrame(
        /** @type {any} */ (loadRenderSnapshot(snapshotDir).snapshot),
        0,
      ).output),
      rawFrameSha256(composeExportFrame(
        /** @type {any} */ (loadRenderSnapshot(snapshotDir).snapshot),
        cueProjectFrame(loadRenderSnapshot(snapshotDir).snapshot.scenes[1].cueTicks),
      ).output),
    ];

    // Revise the working project after freeze.
    const open = loadRenderSnapshot(snapshotDir);
    assert.equal(open.ok, true);
    const middle = session.project?.scenes[1].scene;
    assert.ok(middle);
    // Nudge hold on the editable project; freeze must stay put.
    assert.equal(session.setSceneHold('scn_a', 5 * TICKS_PER_FRAME).ok, true);
    assert.equal(session.save(projectDir).ok, true);

    const secondOut = join(snapshotDir, 'export-b.mp4');
    const second = await session.exportSnapshot('cut_export', secondOut);
    assert.equal(second.ok, true, JSON.stringify(second.errors));

    // Raw frames from the frozen cut are unchanged; MP4 bytes match within
    // encoder determinism — compare raw hashes and decoded tolerance instead of
    // requiring bit-identical containers.
    const again = loadRenderSnapshot(snapshotDir);
    assert.equal(again.ok, true);
    assert.equal(rawFrameSha256(composeExportFrame(again.snapshot, 0).output), firstRaw[0]);
    assert.equal(
      rawFrameSha256(composeExportFrame(
        again.snapshot,
        cueProjectFrame(again.snapshot.scenes[1].cueTicks),
      ).output),
      firstRaw[1],
    );

    for (const frame of [0, cueProjectFrame(again.snapshot.scenes[1].cueTicks)]) {
      const raw = composeExportFrame(again.snapshot, frame).output;
      const a = await decodeMp4FrameRgb(firstOut, frame, { width: 1920, height: 1080 });
      const b = await decodeMp4FrameRgb(secondOut, frame, { width: 1920, height: 1080 });
      assert.equal(a.ok && b.ok, true);
      const cmpA = measureDecodedTolerance(a.rgb, raw);
      const cmpB = measureDecodedTolerance(b.rgb, raw);
      assert.equal(cmpA.ok, true, `first export frame ${frame}`);
      assert.equal(cmpB.ok, true, `second export frame ${frame}`);
    }
    assert.ok(firstSha);
    assert.ok(second.artifact.sha256);
  } finally {
    cleanup(root);
  }
});

test('a failed export leaves no partial file presented as a finished video', async () => {
  const { root, snapshot, snapshotDir } = frozenShortCut();
  try {
    const out = join(snapshotDir, 'export.mp4');
    writeFileSync(out, 'pre-existing-not-a-video');
    const before = readFileSync(out);

    const result = await exportNarratedMp4(snapshot, out, {
      runEncoder: async () => ({
        ok: false,
        errors: [{
          code: 'encoder.failed',
          path: '/export',
          message: 'Simulated encoder failure.',
        }],
      }),
    });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.code === 'encoder.failed'));
    // Destination must not be replaced by a partial encode.
    assert.equal(existsSync(out), true);
    assert.deepEqual(readFileSync(out), before);
    assert.equal(existsSync(join(snapshotDir, 'export.partial.mp4')), false);
  } finally {
    cleanup(root);
  }
});

test('a cut past the old one-buffer limit exports with the right frame count and length', async () => {
  const narrationFrames = OLD_BUFFER_LIMIT_FRAMES + 1;
  const { root, snapshot, snapshotDir } = frozenShortCut(narrationFrames);
  try {
    assert.equal(exportFrameCount(snapshot), narrationFrames);
    const out = join(snapshotDir, 'export-long.mp4');
    const result = await exportNarratedMp4(snapshot, out);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.equal(result.artifact.frameCount, narrationFrames);
    assert.equal(result.artifact.width, 1920);
    assert.equal(result.artifact.height, 1080);
    assert.equal(result.artifact.videoCodec, 'h264');
    assert.equal(result.artifact.audioCodec, 'aac');

    const probed = await probeMedia(/** @type {string} */ (FFPROBE), out);
    assert.equal(probed.ok, true, JSON.stringify(probed.errors));
    assert.equal(probed.probe.nbFrames, narrationFrames);
    assert.ok(Math.abs(probed.probe.durationSec - narrationFrames / 30) <= 2 / 30);

    // The held last frame of a long cut still matches the raw frame within tolerance.
    const last = narrationFrames - 1;
    const decoded = await decodeMp4FrameRgb(out, last, { width: 1920, height: 1080 });
    assert.equal(decoded.ok, true, JSON.stringify(decoded.errors));
    assert.equal(measureDecodedTolerance(decoded.rgb, composeExportFrame(snapshot, last).output).ok, true);
  } finally {
    cleanup(root);
  }
});

test('an encoder that fails part-way through leaves no finished file and no staging folder', async () => {
  const { root, snapshot, snapshotDir } = frozenShortCut(60);
  // Decoy folder from another process: the check must be scoped to this export's staging root.
  const decoyStaging = mkdtempSync(join(tmpdir(), 'as-export-'));
  /** @type {string | null} */
  let stagingRoot = null;
  try {
    const out = join(snapshotDir, 'export.mp4');
    let pulled = 0;
    const result = await exportNarratedMp4(snapshot, out, {
      runEncoder: async ({ frames, stagingPath }) => {
        stagingRoot = dirname(stagingPath);
        for (const _frame of frames) {
          pulled += 1;
          if (pulled === 5) break;
        }
        return {
          ok: false,
          errors: [{ code: 'encoder.failed', path: '/export', message: 'Simulated failure after 5 frames.' }],
        };
      },
    });
    assert.equal(result.ok, false);
    assert.equal(pulled, 5, 'frames are pulled on demand, not composed up front');
    assert.equal(existsSync(out), false);
    assert.ok(stagingRoot);
    assert.equal(existsSync(stagingRoot), false, 'the staging folder this export created must be gone');
    assert.equal(existsSync(decoyStaging), true, 'unrelated as-export-* folders must not affect the check');
  } finally {
    cleanup(decoyStaging);
    cleanup(root);
  }
});

test('frames are delivered in full to the encoder process, one at a time', async () => {
  const frameBytes = 1 << 20;
  const frameTotal = 40;
  let pulled = 0;
  function* frames() {
    for (let i = 0; i < frameTotal; i += 1) {
      pulled += 1;
      yield new Uint8Array(frameBytes);
    }
  }
  const script = `let n=0;process.stdin.on('data',c=>{n+=c.length});process.stdin.on('end',()=>process.exit(n===${frameBytes * frameTotal}?0:4));`;
  const result = await runBinaryWithFrames(process.execPath, ['-e', script], frames(), { timeoutMs: 30_000 });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(pulled, frameTotal);
});

test('an encoder that exits 0 before every frame is written fails with encoder.failed', async () => {
  // Large frames so the pipe cannot absorb the whole cut before the child exits.
  const frameBytes = 1 << 20;
  const frameTotal = 40;
  let pulled = 0;
  function* frames() {
    for (let i = 0; i < frameTotal; i += 1) {
      pulled += 1;
      yield new Uint8Array(frameBytes);
    }
  }
  // Exit 0 after the first stdin chunk — same shape as a mid-stream death, but success code.
  const script = "process.stdin.once('data',()=>process.exit(0));process.stdin.resume();";
  const result = await runBinaryWithFrames(process.execPath, ['-e', script], frames(), { timeoutMs: 30_000 });
  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some((e) => e.code === 'encoder.failed' && /exited with code 0 after only \d+ frames? were delivered/.test(e.message)),
    JSON.stringify(result.errors),
  );
  assert.ok(pulled < frameTotal, `composed ${pulled} of ${frameTotal} frames after the encoder had already exited`);
});

test('an early-exit-0 export leaves no finished file and no staging folder', async () => {
  const { root, snapshot, snapshotDir } = frozenShortCut(60);
  /** @type {string | null} */
  let stagingRoot = null;
  const pidFile = join(root, 'early-exit.pid');
  try {
    const out = join(snapshotDir, 'export.mp4');
    const result = await exportNarratedMp4(snapshot, out, {
      ffmpegPath: process.execPath,
      ffprobePath: process.execPath,
      runEncoder: async ({ frames, stagingPath }) => {
        stagingRoot = dirname(stagingPath);
        const script = [
          "const fs=require('fs');",
          'fs.writeFileSync(process.argv[1], String(process.pid));',
          'let n=0;',
          'process.stdin.on("data",c=>{n+=c.length; if(n>0) process.exit(0);});',
          'process.stdin.resume();',
        ].join('');
        return runBinaryWithFrames(
          process.execPath,
          ['-e', script, pidFile],
          frames,
          { timeoutMs: 30_000 },
        );
      },
    });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.code === 'encoder.failed'), JSON.stringify(result.errors));
    assert.equal(existsSync(out), false);
    assert.ok(stagingRoot);
    assert.equal(existsSync(stagingRoot), false, 'the staging folder this export created must be gone');
  } finally {
    cleanup(root);
  }
});

test('an encoder process that dies mid-stream is reported and frames stop being composed', async () => {
  const frameTotal = 500;
  let pulled = 0;
  function* frames() {
    for (let i = 0; i < frameTotal; i += 1) {
      pulled += 1;
      yield new Uint8Array(1 << 20);
    }
  }
  const script = "process.stdin.once('data',()=>process.exit(3));process.stdin.resume();";
  const result = await runBinaryWithFrames(process.execPath, ['-e', script], frames(), { timeoutMs: 30_000 });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.code === 'encoder.failed' && e.message.includes('code 3')), JSON.stringify(result.errors));
  assert.ok(pulled < frameTotal, `composed ${pulled} of ${frameTotal} frames after the encoder had already exited`);
});

test('a frame that cannot be composed stops the encoder and reports the reason', async () => {
  function* frames() {
    yield new Uint8Array(1 << 20);
    throw new Error('Composed frame 1 is broken.');
  }
  const script = 'process.stdin.resume();';
  const result = await runBinaryWithFrames(process.execPath, ['-e', script], frames(), { timeoutMs: 30_000 });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.code === 'export.failed' && e.message.includes('Composed frame 1')), JSON.stringify(result.errors));
});

test('an encoder that stops reading fails with encoder.timeout and has exited before resolve', async () => {
  const root = mkdtempSync(join(tmpdir(), 'export-stall-'));
  const pidFile = join(root, 'child.pid');
  try {
    function* frames() {
      for (;;) yield new Uint8Array(1 << 16);
    }
    // Pause stdin so the pipe backs up, and keep the event loop alive on Windows.
    const script = [
      "require('fs').writeFileSync(process.argv[1], String(process.pid));",
      'process.stdin.pause();',
      'setInterval(()=>{}, 1000);',
    ].join('');
    const result = await runBinaryWithFrames(
      process.execPath,
      ['-e', script, pidFile],
      frames(),
      { timeoutMs: 5_000 },
    );
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.code === 'encoder.timeout'), JSON.stringify(result.errors));
    assert.equal(existsSync(pidFile), true);
    const pid = Number(readFileSync(pidFile, 'utf8'));
    assert.ok(Number.isInteger(pid) && pid > 0);
    assert.equal(pidIsRunning(pid), false, `encoder pid ${pid} must have exited before resolve`);
  } finally {
    cleanup(root);
  }
});

test('slow frame composition still succeeds when the encoder keeps accepting frames', async () => {
  const frameTotal = 5;
  const perFrameMs = 80;
  const timeoutMs = 100;
  assert.ok(frameTotal * perFrameMs > timeoutMs, 'total compose time must exceed the stall limit');
  let pulled = 0;
  function* frames() {
    for (let i = 0; i < frameTotal; i += 1) {
      sleepSync(perFrameMs);
      pulled += 1;
      yield new Uint8Array(1024);
    }
  }
  const script = `let n=0;process.stdin.on('data',c=>{n+=c.length});process.stdin.on('end',()=>process.exit(n===${1024 * frameTotal}?0:4));`;
  const result = await runBinaryWithFrames(process.execPath, ['-e', script], frames(), { timeoutMs });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(pulled, frameTotal);
});

test('a compose error kills the encoder before resolve and leaves the original error code', async () => {
  const root = mkdtempSync(join(tmpdir(), 'export-compose-err-'));
  const pidFile = join(root, 'child.pid');
  try {
    function* frames() {
      const start = Date.now();
      while (!existsSync(pidFile) && Date.now() - start < 5_000) sleepSync(10);
      yield new Uint8Array(1024);
      throw new Error('Composed frame 1 is broken.');
    }
    const script = [
      "require('fs').writeFileSync(process.argv[1], String(process.pid));",
      'process.stdin.resume();',
      'setInterval(()=>{}, 1000);',
    ].join('');
    const result = await runBinaryWithFrames(
      process.execPath,
      ['-e', script, pidFile],
      frames(),
      { timeoutMs: 30_000 },
    );
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.code === 'export.failed' && e.message.includes('Composed frame 1')), JSON.stringify(result.errors));
    assert.equal(existsSync(pidFile), true);
    const pid = Number(readFileSync(pidFile, 'utf8'));
    assert.equal(pidIsRunning(pid), false, `encoder pid ${pid} must have exited before resolve`);
  } finally {
    cleanup(root);
  }
});

test('encode progress callbacks advance percent across composed frames', async () => {
  const { root, snapshot, snapshotDir } = frozenShortCut(24);
  try {
    const out = join(snapshotDir, 'export.mp4');
    /** @type {Array<{ phase: string, percent: number, frame?: number }>} */
    const events = [];
    const result = await exportNarratedMp4(snapshot, out, {
      onProgress: (progress) => {
        events.push({
          phase: progress.phase,
          percent: progress.percent,
          frame: progress.frame,
        });
      },
      runEncoder: async ({ frames }) => {
        for (const _frame of frames) {
          // Drain every composed frame so progress runs to 100%.
        }
        return {
          ok: false,
          errors: [{
            code: 'encoder.failed',
            path: '/export',
            message: 'Stop after progress (no publish).',
          }],
        };
      },
    });
    assert.equal(result.ok, false);
    assert.equal(existsSync(out), false);
    const encodeEvents = events.filter((event) => event.phase === 'encode');
    assert.ok(encodeEvents.length >= 3, JSON.stringify(encodeEvents));
    assert.ok(encodeEvents.some((event) => event.percent > 0 && event.percent < 100));
    assert.equal(encodeEvents[encodeEvents.length - 1]?.percent, 100);
    for (let i = 1; i < encodeEvents.length; i += 1) {
      assert.ok(
        encodeEvents[i].percent >= encodeEvents[i - 1].percent,
        `percent went backwards: ${encodeEvents[i - 1].percent} → ${encodeEvents[i].percent}`,
      );
    }
  } finally {
    cleanup(root);
  }
});

test('aborting mid-encode returns export.cancelled and leaves no finished file', async () => {
  const { root, snapshot, snapshotDir } = frozenShortCut(40);
  try {
    const out = join(snapshotDir, 'export.mp4');
    const ac = new AbortController();
    let pulled = 0;
    const result = await exportNarratedMp4(snapshot, out, {
      signal: ac.signal,
      runEncoder: async ({ frames }) => {
        for (const _frame of frames) {
          pulled += 1;
          if (pulled === 3) ac.abort();
        }
        return { ok: true };
      },
    });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.code === 'export.cancelled'), JSON.stringify(result.errors));
    assert.equal(existsSync(out), false);
    assert.ok(pulled >= 3 && pulled < 40, `pulled ${pulled} frames before cancel`);
  } finally {
    cleanup(root);
  }
});

test('aborting a frame-fed encoder returns export.cancelled and kills the child', async () => {
  const root = mkdtempSync(join(tmpdir(), 'export-abort-child-'));
  const pidFile = join(root, 'child.pid');
  try {
    function* frames() {
      for (;;) yield new Uint8Array(1 << 16);
    }
    const script = [
      "require('fs').writeFileSync(process.argv[1], String(process.pid));",
      'process.stdin.resume();',
      'setInterval(()=>{}, 1000);',
    ].join('');
    const ac = new AbortController();
    const pending = runBinaryWithFrames(
      process.execPath,
      ['-e', script, pidFile],
      frames(),
      { timeoutMs: 30_000, signal: ac.signal },
    );
    // Wait until the child has written its pid, then abort.
    const started = Date.now();
    while (!existsSync(pidFile) && Date.now() - started < 5_000) {
      sleepSync(20);
    }
    assert.equal(existsSync(pidFile), true, 'child should have started before abort');
    ac.abort();
    const result = await pending;
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.code === 'export.cancelled'), JSON.stringify(result.errors));
    const pid = Number(readFileSync(pidFile, 'utf8'));
    assert.equal(pidIsRunning(pid), false, `encoder pid ${pid} must have exited before resolve`);
  } finally {
    cleanup(root);
  }
});

test('runBinary timeout kills the child before resolving encoder.timeout', async () => {
  const root = mkdtempSync(join(tmpdir(), 'export-runbinary-timeout-'));
  const pidFile = join(root, 'child.pid');
  try {
    const script = "require('fs').writeFileSync(process.argv[1], String(process.pid)); setInterval(()=>{}, 1000);";
    const result = await runBinary(process.execPath, ['-e', script, pidFile], { timeoutMs: 5_000 });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.code === 'encoder.timeout'), JSON.stringify(result.errors));
    const pid = Number(readFileSync(pidFile, 'utf8'));
    assert.equal(pidIsRunning(pid), false, `runBinary child pid ${pid} must have exited before resolve`);
  } finally {
    cleanup(root);
  }
});

test('a timed-out export returns encoder.timeout and leaves no staging folder', async () => {
  const { root, snapshot, snapshotDir } = frozenShortCut(30);
  /** @type {string | null} */
  let stagingRoot = null;
  const pidFile = join(root, 'encoder.pid');
  try {
    const out = join(snapshotDir, 'export.mp4');
    const result = await exportNarratedMp4(snapshot, out, {
      // Bypass PATH lookup; the runEncoder hook owns the child process.
      ffmpegPath: process.execPath,
      ffprobePath: process.execPath,
      runEncoder: async ({ frames, stagingPath }) => {
        stagingRoot = dirname(stagingPath);
        const script = [
          "const fs=require('fs');",
          'fs.writeFileSync(process.argv[1], String(process.pid));',
          // Hold the staging file open so a kill-after-resolve race would surface on Windows.
          "const fd=fs.openSync(process.argv[2], 'w');",
          'process.stdin.pause();',
          'setInterval(()=>{}, 1000);',
          'process.on("exit",()=>{try{fs.closeSync(fd);}catch{}});',
        ].join('');
        return runBinaryWithFrames(
          process.execPath,
          ['-e', script, pidFile, stagingPath],
          frames,
          { timeoutMs: 5_000 },
        );
      },
    });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.code === 'encoder.timeout'), JSON.stringify(result.errors));
    assert.equal(existsSync(out), false);
    assert.ok(stagingRoot);
    assert.equal(existsSync(stagingRoot), false, 'the staging folder this export created must be gone');
    const pid = Number(readFileSync(pidFile, 'utf8'));
    assert.equal(pidIsRunning(pid), false);
  } finally {
    cleanup(root);
  }
});
