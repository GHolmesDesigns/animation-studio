// @ts-check
// Propose fill-sweep paths for solid/colored areas ink brushes miss (C023).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FILL_SWEEP_BRUSH_DIAMETER_PX,
  FILL_SWEEP_COLOR,
  FILL_SWEEP_COLOR_ROLE,
  FILL_SWEEP_METHOD,
  FILL_SWEEP_MIN_AREA_PX,
  FILL_SWEEP_SPACING_PX,
} from './fill-sweep.js';
import { LIMITS, SUPPORTED_SCHEMA_VERSION, validateManifest } from './handoff-schema.js';
import { importPreparedScene } from './import-prepared-scene.js';
import { DEFAULT_REVEAL_BRUSH_DIAMETER_PX } from './render-frame.js';
import { PROPOSAL_FILE, PROPOSAL_LIMITS, PROPOSAL_VERSION } from './propose-paths.js';
import { sandboxFlags } from './sandbox.js';

/**
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {import('./fill-sweep.js').FillSweepAnalysis} FillSweepAnalysis
 */

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ID = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;

const here = fileURLToPath(new URL('.', import.meta.url));
const WORKER = join(here, 'fill-sweep-worker.js');
const WORKER_READS = [
  WORKER,
  join(here, 'fill-sweep.js'),
  join(here, 'png-decode.js'),
  join(here, '..', '..', 'package.json'),
];

/** @param {string} code @param {string} message @param {string} [path] @returns {{ ok: false, errors: HandoffError[] }} */
const refused = (code, message, path = '') => ({ ok: false, errors: [{ code, path, message }] });

/**
 * Read a prepared scene (layer PNG + ink paths) and write a new proposal that
 * adds one `fill` scribble per uncovered solid/colored area. The source scene
 * is only read. Unsupported or oversized input is refused with the same codes
 * as path proposal and writes nothing. Sweep paths are never approved here.
 *
 * @param {{
 *   sceneDir: string,
 *   outDir: string,
 *   layerId?: string,
 *   name?: string,
 *   limits?: Partial<typeof PROPOSAL_LIMITS>,
 *   inkBrushDiameterPx?: number,
 *   minAreaPx?: number,
 *   fillBrushDiameterPx?: number,
 *   spacingPx?: number,
 * }} options
 * @returns {{
 *   ok: true,
 *   outDir: string,
 *   unchanged: boolean,
 *   proposal: ReturnType<typeof buildProposal>,
 *   stats: FillSweepAnalysis['stats'] | null,
 * } | { ok: false, errors: HandoffError[] }}
 */
export function proposeFillSweeps(options) {
  const max = { ...PROPOSAL_LIMITS, ...options.limits };
  const out = resolve(options.outDir);
  if (existsSync(out) && readdirSync(out).length > 0) {
    return refused('output.exists', `The output folder "${options.outDir}" already has files; choose a new or empty folder.`);
  }

  const imported = importPreparedScene(options.sceneDir);
  if (!imported.ok) return { ok: false, errors: imported.errors };
  const scene = imported.scene;

  const layer = options.layerId
    ? scene.layers.find((l) => l.id === options.layerId)
    : scene.layers[0];
  if (!layer) {
    return refused('field.invalid', options.layerId
      ? `Layer "${options.layerId}" is not in the scene.`
      : 'The scene has no layers.');
  }

  const layerPath = join(scene.source.directory, ...layer.file.split('/'));
  let stat;
  try { stat = lstatSync(layerPath); } catch {
    return refused('input.unreadable', `The layer file "${layer.file}" could not be opened.`);
  }
  if (!stat.isFile()) return refused('input.unreadable', `The layer file "${layer.file}" is not a regular file.`);
  if (stat.size > max.sourceBytes) {
    return refused('input.too-large', `The layer is ${stat.size} bytes; at most ${max.sourceBytes} bytes are accepted.`);
  }
  let bytes;
  try { bytes = readFileSync(layerPath); } catch {
    return refused('input.unreadable', `The layer file "${layer.file}" could not be read.`);
  }
  const header = checkPngHeader(bytes, max.pixels);
  if (!header.ok) return { ok: false, errors: [header.error] };

  const inkPaths = scene.paths
    .filter((p) => p.layerId === layer.id && p.pass === 'ink')
    .map((p) => ({ id: p.id, points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])) }));

  const inkBrush = options.inkBrushDiameterPx
    ?? layer.revealBrushDiameterPx
    ?? DEFAULT_REVEAL_BRUSH_DIAMETER_PX;

  const analysis = analyseInSandbox({
    pngBytes: bytes,
    inkPaths,
    inkBrushDiameterPx: inkBrush,
    minAreaPx: options.minAreaPx ?? FILL_SWEEP_MIN_AREA_PX,
    fillBrushDiameterPx: options.fillBrushDiameterPx ?? FILL_SWEEP_BRUSH_DIAMETER_PX,
    spacingPx: options.spacingPx ?? FILL_SWEEP_SPACING_PX,
  }, max);
  if (!analysis.ok) return { ok: false, errors: [analysis.error] };
  const bad = checkFillAnalysis(analysis.value, header.width, header.height);
  if (bad !== null) {
    return refused('processing.invalid-output', `The fill-sweep processor returned an unusable result (${bad}); nothing was written.`);
  }

  const sweeps = analysis.value.sweeps;
  const unchanged = sweeps.length === 0;
  if (unchanged) {
    // Nothing uncovered: leave the caller's proposal alone — do not write a new folder.
    const existingProposal = readExistingProposal(scene.source.directory);
    return {
      ok: true,
      outDir: scene.source.directory,
      unchanged: true,
      proposal: existingProposal ?? emptyPassthroughProposal(scene, bytes),
      stats: analysis.value.stats,
    };
  }

  let referenceBytes = bytes;
  try {
    referenceBytes = readFileSync(join(scene.source.directory, ...scene.reference.file.split('/')));
  } catch {
    referenceBytes = bytes;
  }
  const sha256 = createHash('sha256').update(referenceBytes).digest('hex');
  const sceneName = (options.name ?? `${scene.name} fill sweeps`).trim().slice(0, 200);
  const layerFileName = basename(layer.file) || 'layer.png';

  /** @type {Record<string, string>} */
  const colorRoles = { ...scene.colorRoles };
  if (!colorRoles[FILL_SWEEP_COLOR_ROLE]) colorRoles[FILL_SWEEP_COLOR_ROLE] = FILL_SWEEP_COLOR;

  const inkKept = scene.paths.filter((p) => p.layerId === layer.id && p.pass === 'ink');
  const otherPaths = scene.paths.filter((p) => p.layerId !== layer.id);
  const fillPaths = sweeps.map((s) => ({
    id: s.id,
    layerId: layer.id,
    type: /** @type {const} */ ('polyline'),
    pass: /** @type {const} */ ('fill'),
    colorRole: FILL_SWEEP_COLOR_ROLE,
    points: s.points,
  }));

  // Default draw order: this layer's ink, then its fill sweeps, then other layers'
  // paths in their previous relative order.
  const otherOrder = scene.drawOrder.filter((id) => otherPaths.some((p) => p.id === id));
  const drawOrder = [
    ...inkKept.map((p) => p.id),
    ...fillPaths.map((p) => p.id),
    ...otherOrder,
  ];

  const manifest = {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    sceneId: `fill-${sha256.slice(0, 12)}`,
    name: sceneName,
    canvas: { width: scene.canvas.width, height: scene.canvas.height },
    colorRoles,
    reference: { file: layerFileName },
    layers: [{
      id: layer.id,
      name: layer.name,
      file: layerFileName,
      ...(layer.revealBrushDiameterPx !== undefined
        ? { revealBrushDiameterPx: layer.revealBrushDiameterPx }
        : {}),
    }],
    paths: [
      ...inkKept.map((p) => ({
        id: p.id,
        layerId: p.layerId,
        type: 'polyline',
        pass: 'ink',
        colorRole: p.colorRole,
        points: p.points,
      })),
      ...fillPaths,
    ],
    drawOrder,
  };

  // When the source scene had only this one layer, keep every non-fill path as-is
  // (ink may use original color roles). Multi-layer sources are reduced to the
  // analysed layer so the proposal stays a single editable sheet.
  if (scene.layers.length === 1) {
    manifest.sceneId = scene.id;
    manifest.layers = scene.layers.map((l) => ({
      id: l.id,
      name: l.name,
      file: basename(l.file),
      ...(l.revealBrushDiameterPx !== undefined ? { revealBrushDiameterPx: l.revealBrushDiameterPx } : {}),
    }));
    manifest.reference = { file: basename(scene.reference.file) };
    // Restore paths from other passes on the same layer (none expected) + ink + fills.
    const nonFill = scene.paths.filter((p) => p.pass !== 'fill');
    manifest.paths = [
      ...nonFill.map((p) => ({
        id: p.id,
        layerId: p.layerId,
        type: 'polyline',
        pass: p.pass,
        colorRole: p.colorRole,
        points: p.points,
      })),
      ...fillPaths,
    ];
    const nonFillOrder = scene.drawOrder.filter((id) => nonFill.some((p) => p.id === id));
    manifest.drawOrder = [...nonFillOrder, ...fillPaths.map((p) => p.id)];
    for (const role of Object.keys(scene.colorRoles)) colorRoles[role] = scene.colorRoles[role];
    manifest.colorRoles = colorRoles;
  }

  const problems = validateManifest(manifest);
  if (problems.length > 0) return { ok: false, errors: problems };

  const referenceFile = /** @type {{ file: string }} */ (manifest.reference).file;
  const proposal = buildProposal(analysis.value, {
    sha256,
    bytes: referenceBytes.length,
    width: header.width,
    height: header.height,
    sourceFile: referenceFile,
    inkPathIds: /** @type {Array<{ id: string, pass: string }> } */ (manifest.paths)
      .filter((p) => p.pass === 'ink')
      .map((p) => p.id),
    allPathIds: /** @type {Array<{ id: string }> } */ (manifest.paths).map((p) => p.id),
    priorRegions: readPriorRegions(scene.source.directory),
  });

  const createdOut = !existsSync(out);
  try {
    mkdirSync(out, { recursive: true });
    // Copy every layer/reference file the single-layer manifest still names.
    if (scene.layers.length === 1) {
      for (const l of scene.layers) {
        const destName = basename(l.file);
        writeFileSync(join(out, destName), readFileSync(join(scene.source.directory, ...l.file.split('/'))));
      }
      const refName = basename(scene.reference.file);
      if (!existsSync(join(out, refName))) {
        writeFileSync(join(out, refName), readFileSync(join(scene.source.directory, ...scene.reference.file.split('/'))));
      }
    } else {
      writeFileSync(join(out, layerFileName), bytes);
    }
    writeFileSync(join(out, 'handoff.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    writeFileSync(join(out, PROPOSAL_FILE), `${JSON.stringify(proposal, null, 2)}\n`);
    const check = importPreparedScene(out);
    if (!check.ok) {
      cleanUp(out, createdOut);
      return { ok: false, errors: check.errors };
    }
  } catch (e) {
    cleanUp(out, createdOut);
    return refused('output.write-failed', `The fill-sweep proposal could not be written: ${/** @type {Error} */ (e).message}`);
  }

  return {
    ok: true,
    outDir: out,
    unchanged: false,
    proposal,
    stats: analysis.value.stats,
  };
}

/** @param {string} out @param {boolean} created */
function cleanUp(out, created) {
  if (created) rmSync(out, { recursive: true, force: true });
  else for (const f of readdirSync(out)) rmSync(join(out, f), { recursive: true, force: true });
}

/**
 * @param {FillSweepAnalysis} a
 * @param {{
 *   sha256: string,
 *   bytes: number,
 *   width: number,
 *   height: number,
 *   sourceFile: string,
 *   inkPathIds: string[],
 *   allPathIds: string[],
 *   priorRegions: any[],
 * }} meta
 */
function buildProposal(a, meta) {
  const regions = meta.priorRegions.filter((r) => Array.isArray(r?.pathIds)
    && r.pathIds.every((/** @type {string} */ id) => meta.inkPathIds.includes(id)));
  /** @type {Map<string, string[]>} */
  const regionIdsByPath = new Map();
  for (const r of regions) {
    for (const id of r.pathIds ?? []) {
      const list = regionIdsByPath.get(id) ?? [];
      list.push(r.id);
      regionIdsByPath.set(id, list);
    }
  }
  const fillIds = new Set(a.sweeps.map((s) => s.id));
  const pathEntries = meta.allPathIds.map((id) => {
    if (fillIds.has(id)) {
      return {
        id,
        closed: false,
        review: /** @type {const} */ ('none'),
        regionIds: /** @type {string[]} */ ([]),
      };
    }
    const regionIds = regionIdsByPath.get(id) ?? [];
    return {
      id,
      closed: false,
      review: regionIds.length > 0 ? /** @type {const} */ ('required') : /** @type {const} */ ('none'),
      regionIds,
    };
  });
  return {
    proposalVersion: PROPOSAL_VERSION,
    status: regions.length > 0 ? /** @type {const} */ ('review-required') : /** @type {const} */ ('ready-for-review'),
    approved: false,
    source: {
      file: meta.sourceFile,
      sha256: meta.sha256,
      bytes: meta.bytes,
      width: meta.width,
      height: meta.height,
    },
    method: { ...FILL_SWEEP_METHOD },
    stats: a.stats,
    paths: pathEntries,
    regions,
  };
}

/** @param {import('./import-prepared-scene.js').Scene} scene @param {Buffer} bytes */
function emptyPassthroughProposal(scene, bytes) {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return {
    proposalVersion: PROPOSAL_VERSION,
    status: /** @type {const} */ ('ready-for-review'),
    approved: false,
    source: {
      file: basename(scene.layers[0]?.file ?? 'layer.png'),
      sha256,
      bytes: bytes.length,
      width: scene.canvas.width,
      height: scene.canvas.height,
    },
    method: { ...FILL_SWEEP_METHOD },
    stats: { opaquePixels: 0, inkCoveredPixels: 0, uncoveredPixels: 0, areasKept: 0, areasDropped: 0 },
    paths: scene.paths.map((p) => ({ id: p.id, closed: false, review: /** @type {const} */ ('none'), regionIds: [] })),
    regions: [],
  };
}

/** @param {string} directory */
function readExistingProposal(directory) {
  try {
    const raw = readFileSync(join(directory, PROPOSAL_FILE), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** @param {string} directory */
function readPriorRegions(directory) {
  const existing = readExistingProposal(directory);
  return Array.isArray(existing?.regions) ? existing.regions : [];
}

/**
 * @param {Buffer} bytes @param {number} maxPixels
 * @returns {{ ok: true, width: number, height: number } | { ok: false, error: HandoffError }}
 */
function checkPngHeader(bytes, maxPixels) {
  /** @param {string} code @param {string} message */
  const no = (code, message) => ({ ok: /** @type {const} */ (false), error: { code, path: '', message } });
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return no('input.unsupported-type', 'Only PNG layer art is supported for fill sweeps. This file is not a PNG.');
  }
  if (bytes.length < 33 || bytes.readUInt32BE(8) !== 13 || bytes.toString('latin1', 12, 16) !== 'IHDR') {
    return no('input.corrupt', 'The PNG is damaged: its header is missing.');
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width === 0 || height === 0) return no('input.corrupt', 'The PNG is damaged: it has a zero dimension.');
  if (width > LIMITS.canvasMax || height > LIMITS.canvasMax || width * height > maxPixels) {
    return no('input.too-large', `The image is ${width}×${height}; at most ${LIMITS.canvasMax} pixels on a side and ${maxPixels} pixels in total are accepted.`);
  }
  const depth = bytes[24];
  const color = bytes[25];
  const interlace = bytes[28];
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) {
    return no('input.unsupported-format', 'Only non-interlaced 8-bit RGB or RGBA PNGs are supported.');
  }
  return { ok: true, width, height };
}

/**
 * @param {{
 *   pngBytes: Buffer,
 *   inkPaths: Array<{ id?: string, points: Array<[number, number]> }>,
 *   inkBrushDiameterPx: number,
 *   minAreaPx: number,
 *   fillBrushDiameterPx: number,
 *   spacingPx: number,
 * }} payload
 * @param {typeof PROPOSAL_LIMITS} max
 */
function analyseInSandbox(payload, max) {
  const body = Buffer.from(JSON.stringify({
    pngBase64: payload.pngBytes.toString('base64'),
    inkPaths: payload.inkPaths,
    inkBrushDiameterPx: payload.inkBrushDiameterPx,
    minAreaPx: payload.minAreaPx,
    fillBrushDiameterPx: payload.fillBrushDiameterPx,
    spacingPx: payload.spacingPx,
  }), 'utf8');
  const run = spawnSync(process.execPath, [...sandboxFlags(WORKER_READS), WORKER], {
    input: body,
    timeout: max.timeoutMs,
    maxBuffer: max.outputBytes,
    windowsHide: true,
    env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
  });
  /** @param {string} code @param {string} message */
  const no = (code, message) => ({ ok: /** @type {const} */ (false), error: { code, path: '', message } });
  if (run.error) {
    const timedOut = /** @type {NodeJS.ErrnoException} */ (run.error).code === 'ETIMEDOUT';
    return no(timedOut ? 'processing.timeout' : 'processing.failed',
      timedOut
        ? `Processing took longer than ${max.timeoutMs / 1000} seconds and was stopped.`
        : `The fill-sweep processor could not run: ${run.error.message}`);
  }
  if (run.status !== 0) {
    return no('processing.failed', 'The fill-sweep processor stopped unexpectedly (it may have run out of memory); nothing was written.');
  }
  /** @type {any} */
  let result;
  try { result = JSON.parse(run.stdout.toString('utf8')); } catch {
    return no('processing.invalid-output', 'The fill-sweep processor returned output that is not valid JSON; nothing was written.');
  }
  if (result?.ok === false && typeof result.code === 'string' && typeof result.message === 'string') {
    return no(result.code, String(result.message).slice(0, 500));
  }
  return { ok: true, value: /** @type {FillSweepAnalysis} */ (result) };
}

/**
 * @param {any} a @param {number} width @param {number} height
 * @returns {string | null}
 */
export function checkFillAnalysis(a, width, height) {
  const isNum = (/** @type {unknown} */ n) => typeof n === 'number' && Number.isFinite(n);
  if (typeof a !== 'object' || a === null || a.ok !== true) return 'not an analysis';
  if (a.width !== width || a.height !== height) return 'wrong image size';
  if (!Array.isArray(a.sweeps) || a.sweeps.length > LIMITS.paths) return 'bad sweep count';
  if (typeof a.stats !== 'object' || a.stats === null) return 'bad statistics';
  for (const k of ['opaquePixels', 'inkCoveredPixels', 'uncoveredPixels', 'areasKept', 'areasDropped']) {
    if (!isNum(a.stats[k])) return 'bad statistics';
  }
  /** @type {Set<string>} */
  const ids = new Set();
  for (const s of a.sweeps) {
    if (typeof s !== 'object' || s === null || typeof s.id !== 'string' || !ID.test(s.id) || ids.has(s.id)) return 'bad sweep id';
    ids.add(s.id);
    if (!isNum(s.areaPx) || s.areaPx < 1) return 'bad sweep area';
    if (!Array.isArray(s.points) || s.points.length < 2 || s.points.length > LIMITS.pointsPerPath) return 'bad point count';
    for (const pt of s.points) {
      if (!Array.isArray(pt) || pt.length !== 2 || !isNum(pt[0]) || !isNum(pt[1])) return 'bad point';
      if (pt[0] < 0 || pt[0] > width || pt[1] < 0 || pt[1] > height) return 'point outside the image';
    }
  }
  return null;
}
