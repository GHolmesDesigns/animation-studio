// @ts-check
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIMITS, SUPPORTED_SCHEMA_VERSION, validateManifest } from './handoff-schema.js';
import { importPreparedScene } from './import-prepared-scene.js';
import { sandboxFlags } from './sandbox.js';

/**
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 * @typedef {import('./line-art.js').LineArtAnalysis} LineArtAnalysis
 */

export const PROPOSAL_FILE = 'proposal.json';
export const PROPOSAL_VERSION = 1;
export const SOURCE_FILE = 'source.png';
export const METHOD = Object.freeze({ name: 'zhang-suen-centerline', version: 2 });

export const PROPOSAL_LIMITS = Object.freeze({
  /** Largest source file read. */
  sourceBytes: 25 * 1024 * 1024,
  /** Largest image, in pixels, that is decoded (decompressed size is bounded by this). */
  pixels: 16_000_000,
  /** Wall-clock limit for the sandboxed worker. */
  timeoutMs: 60_000,
  /** Largest worker output read back. */
  outputBytes: 32 * 1024 * 1024,
});

const ID = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
const HEX = /^#[0-9A-F]{6}$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const here = fileURLToPath(new URL('.', import.meta.url));
const WORKER = join(here, 'line-art-worker.js');
/** Everything the worker imports, and nothing else, is readable inside the sandbox. */
const WORKER_READS = [WORKER, join(here, 'line-art.js'), join(here, 'png-decode.js'), join(here, 'handoff-schema.js'), join(here, '..', '..', 'package.json')];

/** @param {string} code @param {string} message @param {string} [path] @returns {{ ok: false, errors: HandoffError[] }} */
const refused = (code, message, path = '') => ({ ok: false, errors: [{ code, path, message }] });

/**
 * Read one line-art image and write an editable path proposal beside it.
 *
 * The source is only read. The output folder must be new or empty; it receives
 * `source.png` (the unchanged source still, for comparison), `handoff.json` (the
 * proposed paths in the prepared-scene format the studio already opens) and
 * `proposal.json` (the review state). Nothing is written when the input is
 * unsupported or processing fails, and the result is re-opened with the importer
 * before it is kept. A proposal is never approved here.
 *
 * @param {{ sourcePath: string, outDir: string, name?: string, limits?: Partial<typeof PROPOSAL_LIMITS> }} options
 * @returns {{ ok: true, outDir: string, proposal: ReturnType<typeof buildProposal> } | { ok: false, errors: HandoffError[] }}
 */
export function proposePaths({ sourcePath, outDir, name, limits }) {
  const max = { ...PROPOSAL_LIMITS, ...limits };
  const out = resolve(outDir);
  if (existsSync(out) && readdirSync(out).length > 0) {
    return refused('output.exists', `The output folder "${outDir}" already has files; choose a new or empty folder.`);
  }

  // 1. Cheap checks on the raw file before anything is decoded.
  let stat;
  try { stat = lstatSync(sourcePath); } catch {
    return refused('input.unreadable', `The input "${sourcePath}" could not be opened.`);
  }
  if (!stat.isFile()) return refused('input.unreadable', `The input "${sourcePath}" is not a regular file.`);
  if (stat.size > max.sourceBytes) {
    return refused('input.too-large', `The input is ${stat.size} bytes; at most ${max.sourceBytes} bytes are accepted.`);
  }
  let bytes;
  try { bytes = readFileSync(sourcePath); } catch {
    return refused('input.unreadable', `The input "${sourcePath}" could not be read.`);
  }
  const header = checkPngHeader(bytes, max.pixels);
  if (!header.ok) return { ok: false, errors: [header.error] };

  // 2. Decode and analyse in the sandbox.
  const analysis = analyseInSandbox(bytes, max);
  if (!analysis.ok) return { ok: false, errors: [analysis.error] };
  const bad = checkAnalysis(analysis.value, header.width, header.height);
  if (bad !== null) return refused('processing.invalid-output', `The image processor returned an unusable result (${bad}); nothing was written.`);

  // 3. Build the editable scene and its review state.
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const sceneName = (name ?? basename(sourcePath).replace(/\.[^.]*$/, '')).trim().slice(0, 200) || 'Line art proposal';
  const manifest = {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    sceneId: `proposal-${sha256.slice(0, 12)}`,
    name: sceneName,
    canvas: { width: header.width, height: header.height },
    colorRoles: { 'ink.primary': analysis.value.ink },
    reference: { file: SOURCE_FILE },
    layers: [{ id: 'lyr_source', name: 'Flattened line art', file: SOURCE_FILE }],
    paths: analysis.value.paths.map((p) => ({ id: p.id, layerId: 'lyr_source', type: 'polyline', pass: 'ink', colorRole: 'ink.primary', points: p.points })),
    drawOrder: analysis.value.paths.map((p) => p.id),
  };
  const problems = validateManifest(manifest);
  if (problems.length > 0) return { ok: false, errors: problems };
  const proposal = buildProposal(analysis.value, { sha256, bytes: bytes.length, width: header.width, height: header.height });

  // 4. Write the new folder, then prove the importer opens it.
  const createdOut = !existsSync(out);
  try {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, SOURCE_FILE), bytes);
    writeFileSync(join(out, 'handoff.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    writeFileSync(join(out, PROPOSAL_FILE), `${JSON.stringify(proposal, null, 2)}\n`);
    const check = importPreparedScene(out);
    if (!check.ok) {
      cleanUp(out, createdOut);
      return { ok: false, errors: check.errors };
    }
  } catch (e) {
    cleanUp(out, createdOut);
    return refused('output.write-failed', `The proposal could not be written: ${/** @type {Error} */ (e).message}`);
  }
  return { ok: true, outDir: out, proposal };
}

/** @param {string} out @param {boolean} created */
function cleanUp(out, created) {
  if (created) rmSync(out, { recursive: true, force: true });
  else for (const f of readdirSync(out)) rmSync(join(out, f), { recursive: true, force: true });
}

/**
 * The review state saved beside the proposed paths. `approved` is always false
 * here: approval is a separate, explicit step (proposal-session.js).
 * @param {LineArtAnalysis} a
 * @param {{ sha256: string, bytes: number, width: number, height: number }} source
 */
function buildProposal(a, source) {
  return {
    proposalVersion: PROPOSAL_VERSION,
    status: a.regions.length > 0 ? /** @type {const} */ ('review-required') : /** @type {const} */ ('ready-for-review'),
    approved: false,
    source: { file: SOURCE_FILE, sha256: source.sha256, bytes: source.bytes, width: source.width, height: source.height },
    method: { ...METHOD },
    // Only a sheet read by colour says so (decision 0050); a dark-ink proposal is unchanged.
    ...(a.inkReading === 'colour' ? { inkReading: a.inkReading } : {}),
    stats: a.stats,
    paths: a.paths.map((p) => ({ id: p.id, closed: p.closed, review: p.regionIds.length > 0 ? /** @type {const} */ ('required') : /** @type {const} */ ('none'), regionIds: p.regionIds })),
    regions: a.regions,
  };
}

/**
 * Check the PNG header against what the analysis supports, before any pixel is decoded.
 * @param {Buffer} bytes @param {number} maxPixels
 * @returns {{ ok: true, width: number, height: number } | { ok: false, error: HandoffError }}
 */
function checkPngHeader(bytes, maxPixels) {
  /** @param {string} code @param {string} message */
  const no = (code, message) => ({ ok: /** @type {const} */ (false), error: { code, path: '', message } });
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return no('input.unsupported-type', 'Only PNG line art is supported. This file is not a PNG (JPEG, WebP, SVG, PSD and other formats are not accepted).');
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
    return no('input.unsupported-format', 'Only non-interlaced 8-bit RGB or RGBA PNGs are supported. Re-export the line art in that format.');
  }
  return { ok: true, width, height };
}

/**
 * @param {Buffer} bytes @param {typeof PROPOSAL_LIMITS} max
 * @returns {{ ok: true, value: LineArtAnalysis } | { ok: false, error: HandoffError }}
 */
function analyseInSandbox(bytes, max) {
  const run = spawnSync(process.execPath, [...sandboxFlags(WORKER_READS), WORKER], {
    input: bytes,
    timeout: max.timeoutMs,
    maxBuffer: max.outputBytes,
    windowsHide: true,
    // No inherited environment: the worker needs none of it, and none of it should reach untrusted-input code.
    env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
  });
  /** @param {string} code @param {string} message */
  const no = (code, message) => ({ ok: /** @type {const} */ (false), error: { code, path: '', message } });
  if (run.error) {
    const timedOut = /** @type {NodeJS.ErrnoException} */ (run.error).code === 'ETIMEDOUT';
    return no(timedOut ? 'processing.timeout' : 'processing.failed',
      timedOut ? `Processing took longer than ${max.timeoutMs / 1000} seconds and was stopped.` : `The image processor could not run: ${run.error.message}`);
  }
  if (run.status !== 0) return no('processing.failed', 'The image processor stopped unexpectedly (it may have run out of memory); nothing was written.');
  /** @type {any} */
  let result;
  try { result = JSON.parse(run.stdout.toString('utf8')); } catch {
    return no('processing.invalid-output', 'The image processor returned output that is not valid JSON; nothing was written.');
  }
  if (result?.ok === false && typeof result.code === 'string' && /^[a-z]+\.[a-z-]+$/.test(result.code) && typeof result.message === 'string') {
    return no(result.code, result.message.slice(0, 500));
  }
  return { ok: true, value: result };
}

/**
 * The worker's answer is untrusted input too. Returns a problem description, or null when it is well formed.
 * @param {any} a @param {number} width @param {number} height
 * @returns {string | null}
 */
export function checkAnalysis(a, width, height) {
  const isNum = (/** @type {unknown} */ n) => typeof n === 'number' && Number.isFinite(n);
  if (typeof a !== 'object' || a === null || a.ok !== true) return 'not an analysis';
  if (a.width !== width || a.height !== height) return 'wrong image size';
  if (typeof a.ink !== 'string' || !HEX.test(a.ink)) return 'bad ink color';
  if (a.inkReading !== undefined && a.inkReading !== 'colour') return 'bad ink reading';
  if (!Array.isArray(a.paths) || a.paths.length === 0 || a.paths.length > LIMITS.paths) return 'bad path count';
  if (!Array.isArray(a.regions) || a.regions.length > LIMITS.paths) return 'bad region count';
  if (typeof a.stats !== 'object' || a.stats === null || !['inkPixels', 'skeletonPixels', 'strokeWidthPx', 'spursPruned', 'bridgesHealed', 'specksDropped', 'penTravel'].every((k) => isNum(a.stats[k]))) return 'bad statistics';
  /** @type {Set<string>} */
  const pathIds = new Set();
  /** @type {Set<string>} */
  const regionIds = new Set();
  for (const r of a.regions) {
    if (typeof r !== 'object' || r === null || typeof r.id !== 'string' || !ID.test(r.id) || regionIds.has(r.id)) return 'bad region id';
    regionIds.add(r.id);
  }
  for (const p of a.paths) {
    if (typeof p !== 'object' || p === null || typeof p.id !== 'string' || !ID.test(p.id) || pathIds.has(p.id)) return 'bad path id';
    pathIds.add(p.id);
    if (typeof p.closed !== 'boolean' || !Array.isArray(p.regionIds)) return 'bad path';
    if (!p.regionIds.every((/** @type {unknown} */ id) => typeof id === 'string' && regionIds.has(id))) return 'path names an unknown region';
    if (p.regionIds.length > a.regions.length) return 'bad path';
    if (!Array.isArray(p.points) || p.points.length < 2 || p.points.length > LIMITS.pointsPerPath) return 'bad point count';
    for (const pt of p.points) {
      if (!Array.isArray(pt) || pt.length !== 2 || !isNum(pt[0]) || !isNum(pt[1]) || pt[0] < 0 || pt[0] > width || pt[1] < 0 || pt[1] > height) return 'point outside the image';
    }
  }
  for (const r of a.regions) {
    if (r.kind !== 'junction' || (r.reason !== 't-junction' && r.reason !== 'crossing')) return 'bad region kind';
    if (!Array.isArray(r.point) || r.point.length !== 2 || !r.point.every(isNum) || !isNum(r.radius) || !Number.isInteger(r.branches) || r.branches < 3) return 'bad region geometry';
    if (typeof r.message !== 'string' || r.message.length > 500) return 'bad region message';
    if (!Array.isArray(r.pathIds) || r.pathIds.length === 0 || !r.pathIds.every((/** @type {unknown} */ id) => typeof id === 'string' && pathIds.has(id))) return 'region names an unknown path';
  }
  return null;
}
