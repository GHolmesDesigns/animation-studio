// Local endpoint benchmark for the C191 57-second 1080p preview acceptance criteria.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSession, remasterScene } from '../src/project/index.js';
import { writeBlankSceneHandoff } from '../src/scene/blank-scene.js';
import { importPreparedScene } from '../src/scene/import-prepared-scene.js';
import { buildPcmWav } from '../src/scene/wav.js';
import { encodePng } from '../src/scene/testing/png-encode.js';
import { createStudioServer } from '../src/studio/http.js';

const root = mkdtempSync(join(tmpdir(), 'studio-preview-preparation-check-'));
const projectsDir = join(root, 'projects');
const projectDir = join(projectsDir, 'check');
const sceneDir = join(root, 'scene');
const studio = createStudioServer({ projectsDir, proposalsDir: join(root, 'proposals'), port: 0 });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function requireOk(response, label) {
  if (!response.ok) throw new Error(`${label}: HTTP ${response.status} ${await response.text()}`);
  return response;
}

try {
  const blank = writeBlankSceneHandoff(sceneDir, 'scn_check', 'Preview preparation benchmark');
  if (!blank.ok) throw new Error(JSON.stringify(blank.errors));
  const manifestPath = join(sceneDir, 'handoff.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const { width, height } = manifest.canvas;
  const layerPixels = new Uint8Array(width * height * 4);
  mkdirSync(join(sceneDir, 'layers'), { recursive: true });
  writeFileSync(join(sceneDir, 'layers', 'motion.png'), encodePng(layerPixels, width, height));
  const points = [];
  for (let y = 70; y < height - 70; y += 10) {
    points.push([y % 20 === 10 ? width - 70 : 70, y]);
    points.push([y % 20 === 10 ? 70 : width - 70, y + 10]);
  }
  manifest.layers = [{ id: 'lyr_motion', name: 'Motion', file: 'layers/motion.png' }];
  manifest.paths = [{
    id: 'pth_motion', layerId: 'lyr_motion', type: 'polyline', pass: 'ink',
    colorRole: 'ink.primary', points,
  }];
  manifest.drawOrder = ['pth_motion'];
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const imported = importPreparedScene(sceneDir);
  if (!imported.ok) throw new Error(JSON.stringify(imported.errors));

  const session = new ProjectSession();
  const scene = remasterScene(imported.scene, 'scn_check', 'Motion benchmark');
  let result = session.create('prj_check', 'Preview preparation benchmark', [{ scene }]);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  result = session.setObjectDrawDuration('scn_check', 'lyr_motion', 57 * 600);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  const wavPath = join(root, 'voice.wav');
  writeFileSync(wavPath, buildPcmWav({ durationTicks: 57 * 600 }));
  result = session.importNarration(wavPath);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  mkdirSync(projectDir, { recursive: true });
  result = session.save(projectDir);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));

  const { host, port } = await studio.listen();
  const origin = `http://${host}:${port}`;
  const edit = async (cueTicks) => requireOk(await fetch(`${origin}/api/projects/check/timing/object-cue`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sceneId: 'scn_check', layerId: 'lyr_motion', cueTicks }),
  }), 'Saving the benchmark edit');
  const measureEdit = async (cueTicks) => {
    const start = performance.now();
    await edit(cueTicks);
    return performance.now() - start;
  };

  const saveWithoutPreparationMs = await measureEdit(20);
  const prepStarted = performance.now();
  await requireOk(await fetch(`${origin}/api/projects/check`), 'Opening the benchmark project');
  let status;
  let hadBackgroundWork = false;
  const saveDuringPreparation = async () => {
    for (let attempt = 0; attempt < 3000; attempt++) {
      status = await (await fetch(`${origin}/api/projects/check/preview-status`)).json();
      if (status.ready > 0 && status.ready < status.total) { hadBackgroundWork = true; break; }
      await sleep(10);
    }
    if (!hadBackgroundWork) throw new Error('Preparation completed before a save could be measured.');
    const elapsedMs = await measureEdit(0);
    return { elapsedMs, readyAtSave: status.ready, total: status.total };
  };
  const saveDuring = await saveDuringPreparation();
  const saveAddedMs = saveDuring.elapsedMs - saveWithoutPreparationMs;
  if (process.env.C191_SAVE_ONLY === '1') {
    console.log(JSON.stringify({
      frameSize: `${width}x${height}`,
      projectSeconds: 57,
      saveWithoutPreparationMs,
      saveDuringPreparationMs: saveDuring.elapsedMs,
      saveAddedMs,
      hadBackgroundWork: true,
      readyAtSave: saveDuring.readyAtSave,
    }, null, 2));
    if (saveAddedMs > 200) throw new Error(`Saving during preparation added ${saveAddedMs.toFixed(1)} ms (limit 200 ms).`);
  } else {

  // The edit changes the scene signature; opening again starts preparation for that saved revision.
  const preparationStartedAfterEdit = performance.now();
  await requireOk(await fetch(`${origin}/api/projects/check`), 'Reopening the revised project');
  const preparationDeadline = Date.now() + 15 * 60 * 1000;
  while (Date.now() < preparationDeadline) {
    status = await (await fetch(`${origin}/api/projects/check/preview-status`)).json();
    if (status.ready >= status.total) break;
    await sleep(25);
  }
  if (!status || status.ready < status.total) {
    throw new Error(`The complete preview did not finish preparing within fifteen minutes: ${JSON.stringify(status)}.`);
  }
  const preparationSeconds = (performance.now() - preparationStartedAfterEdit) / 1000;

  const hashes = new Set();
  const samples = [];
  const playbackStarted = performance.now();
  for (let frame = 0; frame < 300; frame++) {
    const response = await requireOk(await fetch(
      `${origin}/api/projects/check/preview?frame=${frame}&format=png&priority=playback`,
    ), `Loading prepared frame ${frame}`);
    const picture = Buffer.from(await response.arrayBuffer());
    hashes.add(createHash('sha256').update(picture).digest('hex'));
    samples.push({ frame, bytes: picture.byteLength });
    const until = playbackStarted + ((frame + 1) * 1000) / 30;
    await sleep(Math.max(0, until - performance.now()));
  }
  const playbackSeconds = (performance.now() - playbackStarted) / 1000;
  const picturesPerSecond = hashes.size / playbackSeconds;
  const summary = {
    frameSize: `${width}x${height}`,
    projectSeconds: 57,
    totalFrames: status.total,
    preparationSeconds,
    saveWithoutPreparationMs,
    saveDuringPreparationMs: saveDuring.elapsedMs,
    saveAddedMs,
    hadBackgroundWork: true,
    benchmarkPlaybackSeconds: playbackSeconds,
    distinctPreparedPictures: hashes.size,
    distinctPicturesPerSecond: picturesPerSecond,
    firstFrameBytes: samples[0]?.bytes,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (hashes.size < 150) throw new Error('The prepared preview showed fewer than 15 distinct pictures per second.');
  if (saveAddedMs > 200) throw new Error(`Saving during preparation added ${saveAddedMs.toFixed(1)} ms (limit 200 ms).`);
  }
} finally {
  if (studio.server.listening) await studio.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
