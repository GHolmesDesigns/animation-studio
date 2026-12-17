// Measure the two timing endpoints on an original, deterministic six-scene
// project. All generated artwork and project data live in a temporary folder.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { ProjectSession } from '../src/project/index.js';
import { defaultObjectReveal } from '../src/project/reveal.js';
import { writeBlankSceneHandoff } from '../src/scene/blank-scene.js';
import { importPreparedScene } from '../src/scene/import-prepared-scene.js';
import { SUPPORTED_SCHEMA_VERSION } from '../src/scene/handoff-schema.js';
import { encodePng } from '../src/scene/testing/png-encode.js';
import { createStudioServer } from '../src/studio/http.js';
import { commitStudioHistory, snapshotStudioTree } from '../src/studio/history.js';
import { studioProjectSummary } from '../src/studio/projects.js';

// Each profile runs in a fresh process so its cold analysis cannot warm the
// server used for the endpoint measurements.
if (process.argv[2] === '--profile-child') {
  const [, , , action, directory] = process.argv;
  const session = new ProjectSession();
  const open = timed(() => session.open(directory));
  requireOk(open.result);
  const before = timed(() => snapshotStudioTree(directory));
  const edit = timed(() => action === 'scene-phrase'
    ? session.setScenePhrase('scn_2', 'Synthetic profile phrase')
    : session.setObjectCue('scn_2', 'lyr_1', 20));
  requireOk(edit.result);
  const save = timed(() => session.save(directory));
  requireOk(save.result);
  const history = timed(() => commitStudioHistory(directory, before.result, { label: 'Timing', nowTicks: 0 }));
  requireOk(history.result);
  const summary = timed(() => studioProjectSummary(session.project, 'profile'));
  console.log(JSON.stringify({ action, stageMs: {
    open: open.ms, snapshot: before.ms, edit: edit.ms, save: save.ms,
    history: history.ms, summaryCold: summary.ms,
  } }));
  process.exit(0);
}

const root = mkdtempSync(join(tmpdir(), 'studio-timing-save-'));
const project = join(root, 'projects', 'benchmark');
const runsArg = process.argv.find((arg) => arg.startsWith('--runs='));
const runs = runsArg ? Number(runsArg.slice('--runs='.length)) : 20;
if (!Number.isSafeInteger(runs) || runs < 1 || runs > 100) throw new Error('Use 1 to 100 runs.');
const reportOnly = process.argv.includes('--report-only');
const coldAction = process.argv.find((arg) => arg.startsWith('--cold='))?.slice('--cold='.length);
if (coldAction && !['scene-phrase', 'object-cue'].includes(coldAction)) throw new Error('Unknown cold action.');

function requireOk(result) {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result;
}

function timed(run) {
  const start = performance.now();
  const result = run();
  return { result, ms: Math.round(performance.now() - start) };
}

function bytesIn(directory) {
  let bytes = 0;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    bytes += entry.isDirectory() ? bytesIn(path) : statSync(path).size;
  }
  return bytes;
}

// A seeded raster gives the analysis real, reproducible pixels to inspect.
function layerPng(seed, width, height) {
  const pixels = new Uint8Array(width * height * 4);
  let state = seed;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const value = next();
      if (x > width / 2 || y > height * 0.7 || (value & 3) === 0) continue;
      pixels[i] = value >>> 24;
      pixels[i + 1] = value >>> 16;
      pixels[i + 2] = value >>> 8;
      pixels[i + 3] = 255;
    }
  }
  return encodePng(pixels, width, height);
}

function buildProject() {
  const template = join(root, 'template');
  requireOk(writeBlankSceneHandoff(template, 'scn_template', 'Template'));
  const counts = [12, 59, 111, 342, 101, 128];
  const layers = [3, 3, 4, 4, 3, 3];
  const entries = [];
  for (let s = 0; s < counts.length; s++) {
    const sceneId = 'scn_' + (s + 1);
    const directory = join(root, 'source', sceneId);
    mkdirSync(join(directory, 'layers'), { recursive: true });
    cpSync(join(template, 'reference.png'), join(directory, 'reference.png'));
    const sceneLayers = [];
    const paths = [];
    for (let l = 0; l < layers[s]; l++) {
      const id = 'lyr_' + (l + 1);
      const bounds = { x: 100 + l * 350, y: 100 + s * 100, width: 240, height: 160 };
      const file = 'layers/' + id + '.png';
      writeFileSync(join(directory, ...file.split('/')), layerPng(1 + s * 10 + l, bounds.width, bounds.height));
      sceneLayers.push({ id, name: 'Layer ' + (l + 1), file, bounds });
    }
    for (let p = 0; p < counts[s]; p++) {
      const layer = sceneLayers[p % sceneLayers.length];
      const { x, y } = layer.bounds;
      const points = [];
      const cx = x + 120 + ((p * 7) % 35) - 17;
      const cy = y + 80 + ((p * 11) % 25) - 12;
      for (let n = 0; n < 20; n++) {
        const angle = (n / 19) * Math.PI * 2;
        points.push([
          Math.round((cx + (35 + p % 50) * Math.cos(angle)) * 100) / 100,
          Math.round((cy + (20 + p % 35) * Math.sin(angle)) * 100) / 100,
        ]);
      }
      paths.push({ id: 'pth_' + (p + 1), layerId: layer.id, type: 'polyline',
        pass: p % 3 === 0 ? 'ink' : 'fill', colorRole: 'ink.primary', points });
    }
    const manifest = { schemaVersion: SUPPORTED_SCHEMA_VERSION, sceneId, name: 'Scene ' + (s + 1),
      canvas: { width: 1920, height: 1080 }, colorRoles: { 'ink.primary': '#1F2933' },
      reference: { file: 'reference.png' }, layers: sceneLayers, paths, drawOrder: paths.map((p) => p.id) };
    writeFileSync(join(directory, 'handoff.json'), JSON.stringify(manifest) + '\n');
    const { scene } = requireOk(importPreparedScene(directory));
    const approval = { status: 'approved', sceneId, sourceSha256: createHash('sha256').update('synthetic').digest('hex'),
      paths: scene.paths, drawOrder: scene.drawOrder, reviewedRegions: [], revision: 1 };
    // The edited scene has authored drawing durations, as a timed project does.
    const objectCues = s === 1 ? scene.layers.map((layer) => ({
      layerId: layer.id, cueTicks: 0, drawDurationTicks: 6000,
      reveal: defaultObjectReveal(), anchor: null,
    })) : undefined;
    entries.push({ scene, approval, cueTicks: s * 60000, objectCues });
  }
  const session = new ProjectSession();
  requireOk(session.create('prj_benchmark', 'Synthetic timing benchmark', entries));
  requireOk(session.save(project));
}

let server;
try {
  buildProject();
  console.log(JSON.stringify({ scenes: 6, tracedLayers: 20, projectBytes: bytesIn(project) }));
  server = createStudioServer({ projectsDir: join(root, 'projects'), proposalsDir: join(root, 'proposals'), port: 0 });
  const { host, port } = await server.listen({ port: 0 });
  const projectUrl = 'http://' + host + ':' + port + '/api/projects/benchmark';
  const sceneId = 'scn_2', layerId = 'lyr_1';
  const saveAction = async (action, i) => {
    const body = action === 'scene-phrase'
      ? { sceneId, phrase: 'Synthetic phrase ' + (i % 2) }
      : { sceneId, layerId, cueTicks: 20 * (1 + i % 2) };
    const start = performance.now();
    const response = await fetch(projectUrl + '/timing/' + action, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    requireOk(await response.json());
    return performance.now() - start;
  };
  let failed = false;
  if (coldAction) {
    const ms = await saveAction(coldAction, 0);
    console.log(JSON.stringify({ action: coldAction, mode: 'cold direct POST', ms: Math.round(ms) }));
  } else {
    // The editor opens the project before a user can make a timing change.
    // This GET also starts normal preview preparation, which a POST pauses.
    const start = performance.now();
    requireOk(await (await fetch(projectUrl)).json());
    console.log(JSON.stringify({ mode: 'editor GET', ms: Math.round(performance.now() - start) }));
    for (const action of ['scene-phrase', 'object-cue']) {
      const times = [];
      for (let i = 0; i < runs; i++) times.push(await saveAction(action, i));
      const sorted = [...times].sort((a, b) => a - b);
      const median = (sorted[Math.floor((runs - 1) / 2)] + sorted[Math.floor(runs / 2)]) / 2;
      console.log(JSON.stringify({
        action, mode: 'after editor GET', saves: runs, medianMs: Math.round(median), timesMs: times.map(Math.round),
      }));
      if (median >= 1000) failed = true;
    }
  }
  await server.close();
  server = undefined;

  // Separate processes keep each stage profile cold and independent of the
  // endpoint series, including the expensive summary calculation.
  if (!coldAction) {
    for (const action of ['scene-phrase', 'object-cue']) {
      const directory = join(root, 'profile-' + action);
      cpSync(project, directory, { recursive: true });
      const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--profile-child', action, directory], {
        stdio: 'inherit',
      });
      if (child.status !== 0) throw new Error('Stage profiling failed.');
    }
  }
  if (failed && !reportOnly) process.exitCode = 1;
} finally {
  if (server) await server.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
