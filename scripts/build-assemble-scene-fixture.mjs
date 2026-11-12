#!/usr/bin/env node
// Regenerates fixtures/assemble-scene/ — an original synthetic two-layer prepared
// scene with trimmed bounds and matching approved plans. No studio artwork.
// Usage: node scripts/build-assemble-scene-fixture.mjs [output-folder]
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePng } from '../src/scene/testing/png-encode.js';

const W = 120;
const H = 80;
const INK = '#1F2933';
const inkRgb = [0x1f, 0x29, 0x33];

/** @param {number} w @param {number} h */
const blank = (w, h) => new Uint8Array(w * h * 4);

/**
 * @param {Uint8Array} px
 * @param {number} w
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 */
function hline(px, w, x0, y0, x1, y1) {
  const xStart = Math.min(x0, x1);
  const xEnd = Math.max(x0, x1);
  for (let x = xStart; x <= xEnd; x += 1) {
    const i = (y0 * w + x) * 4;
    px.set([...inkRgb, 255], i);
  }
  void y1;
}

/**
 * @param {Uint8Array} px
 * @param {number} w
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 */
function rectOutline(px, w, x0, y0, x1, y1) {
  for (let x = x0; x <= x1; x += 1) {
    px.set([...inkRgb, 255], (y0 * w + x) * 4);
    px.set([...inkRgb, 255], (y1 * w + x) * 4);
  }
  for (let y = y0; y <= y1; y += 1) {
    px.set([...inkRgb, 255], (y * w + x0) * 4);
    px.set([...inkRgb, 255], (y * w + x1) * 4);
  }
}

const lowerBounds = { x: 10, y: 20, width: 50, height: 20 };
const upperBounds = { x: 55, y: 15, width: 50, height: 40 };

const lowerLocal = blank(lowerBounds.width, lowerBounds.height);
hline(lowerLocal, lowerBounds.width, 5, 10, 45, 10);

const upperLocal = blank(upperBounds.width, upperBounds.height);
rectOutline(upperLocal, upperBounds.width, 8, 6, 40, 32);

const reference = blank(W, H);
/**
 * @param {Uint8Array} src
 * @param {{ x: number, y: number, width: number, height: number }} b
 */
function blit(src, b) {
  for (let y = 0; y < b.height; y += 1) {
    for (let x = 0; x < b.width; x += 1) {
      const si = (y * b.width + x) * 4;
      if (src[si + 3] === 0) continue;
      const di = ((b.y + y) * W + (b.x + x)) * 4;
      reference.set(src.subarray(si, si + 4), di);
    }
  }
}
blit(lowerLocal, lowerBounds);
blit(upperLocal, upperBounds);

const lowerPng = encodePng(lowerLocal, lowerBounds.width, lowerBounds.height);
const upperPng = encodePng(upperLocal, upperBounds.width, upperBounds.height);
const lowerSha = createHash('sha256').update(lowerPng).digest('hex');
const upperSha = createHash('sha256').update(upperPng).digest('hex');

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? join(here, '..', 'fixtures', 'assemble-scene'));
const handoffDir = join(out, 'handoff');
const lowerPlanDir = join(out, 'plans', 'lyr_lower');
const upperPlanDir = join(out, 'plans', 'lyr_upper');

mkdirSync(join(handoffDir, 'layers'), { recursive: true });
mkdirSync(lowerPlanDir, { recursive: true });
mkdirSync(upperPlanDir, { recursive: true });

writeFileSync(join(handoffDir, 'reference.png'), encodePng(reference, W, H));
writeFileSync(join(handoffDir, 'layers', 'lower.png'), lowerPng);
writeFileSync(join(handoffDir, 'layers', 'upper.png'), upperPng);
writeFileSync(join(handoffDir, 'handoff.json'), `${JSON.stringify({
  schemaVersion: 1,
  sceneId: 'fixture-assemble-two-layer',
  name: 'Two trimmed layers for assemble (original fixture)',
  canvas: { width: W, height: H },
  colorRoles: {},
  reference: { file: 'reference.png' },
  layers: [
    { id: 'lyr_lower', name: 'Lower bar', file: 'layers/lower.png', bounds: lowerBounds },
    { id: 'lyr_upper', name: 'Upper card', file: 'layers/upper.png', bounds: upperBounds },
  ],
  paths: [],
  drawOrder: [],
}, null, 2)}\n`);

/**
 * @param {string} dir
 * @param {Buffer} png
 * @param {string} sha
 * @param {string} sceneId
 * @param {number} width
 * @param {number} height
 * @param {Array<{ id: string, points: number[][] }>} paths
 */
function writePlan(dir, png, sha, sceneId, width, height, paths) {
  writeFileSync(join(dir, 'source.png'), png);
  writeFileSync(join(dir, 'handoff.json'), `${JSON.stringify({
    schemaVersion: 1,
    sceneId,
    name: sceneId,
    canvas: { width, height },
    colorRoles: { 'ink.primary': INK },
    reference: { file: 'source.png' },
    layers: [{ id: 'lyr_source', name: 'Source', file: 'source.png' }],
    paths: paths.map((p) => ({
      id: p.id,
      layerId: 'lyr_source',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: p.points,
    })),
    drawOrder: paths.map((p) => p.id),
  }, null, 2)}\n`);
  writeFileSync(join(dir, 'approved-plan.json'), `${JSON.stringify({
    planVersion: 1,
    sceneId,
    sourceSha256: sha,
    paths: paths.map((p) => ({
      id: p.id,
      layerId: 'lyr_source',
      type: 'polyline',
      pass: 'ink',
      colorRole: 'ink.primary',
      points: p.points,
    })),
    drawOrder: paths.map((p) => p.id),
    reviewedRegions: [],
    revision: 0,
  }, null, 2)}\n`);
}

writePlan(lowerPlanDir, lowerPng, lowerSha, 'proposal-lower', lowerBounds.width, lowerBounds.height, [
  { id: 'pth_001', points: [[5, 10], [45, 10]] },
]);
writePlan(upperPlanDir, upperPng, upperSha, 'proposal-upper', upperBounds.width, upperBounds.height, [
  { id: 'pth_001', points: [[8, 6], [40, 6], [40, 32], [8, 32], [8, 6]] },
  { id: 'pth_002', points: [[12, 10], [36, 10]] },
]);

console.log(`Wrote assemble-scene fixture to ${out}`);
