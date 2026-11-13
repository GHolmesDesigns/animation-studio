import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FILL_SWEEP_NOT_DRAWN_THRESHOLD,
  LINE_ART,
  analyzeLineArt,
  importPreparedScene,
  layerNotDrawnShare,
  loadLayerRasters,
  proposeFillSweeps,
  proposePaths,
  resolveTimeline,
} from './index.js';
import { encodePng } from './testing/png-encode.js';
import { SOLID_LINE_ART_SOLID, buildSolidLineArt } from './testing/solid-line-art-fixture.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const FIXTURE = join(ROOT, 'fixtures', 'solid-line-art', 'source.png');
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

/** @param {import('node:test').TestContext} t */
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'solid-line-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * @param {import('node:test').TestContext} t
 * @param {Buffer} bytes
 */
function propose(t, bytes) {
  const dir = temp(t);
  const source = join(dir, 'input.png');
  writeFileSync(source, bytes);
  return proposePaths({ sourcePath: source, outDir: join(dir, 'out') });
}

test('the synthetic sheet is line art plus a solid-black area above 35% of the sheet', () => {
  const { width, height, pixels } = buildSolidLineArt();
  const solid = SOLID_LINE_ART_SOLID;
  const solidPixels = (solid.x1 - solid.x0 + 1) * (solid.y1 - solid.y0 + 1);
  assert.ok(
    solidPixels / (width * height) > LINE_ART.maxInkFraction,
    `solid covers ${solidPixels / (width * height)} of the sheet`,
  );
  assert.equal(sha(encodePng(pixels, width, height)), sha(readFileSync(FIXTURE)));
  const analysed = analyzeLineArt({ width, height, channels: 4, data: pixels });
  assert.equal(analysed.ok, true, analysed.ok ? '' : analysed.message);
});

test('line art with a solid-black area proposes paths, and fill sweeps leave at most 1% undrawn', (t) => {
  const proposed = propose(t, readFileSync(FIXTURE));
  assert.equal(proposed.ok, true, proposed.ok ? '' : proposed.errors.map((e) => e.message).join('; '));
  if (!proposed.ok) return;
  const swept = proposeFillSweeps({ sceneDir: proposed.outDir, outDir: join(proposed.outDir, '..', 'swept') });
  assert.equal(swept.ok, true, swept.ok ? '' : swept.errors.map((e) => e.message).join('; '));
  if (!swept.ok) return;
  assert.equal(swept.unchanged, false, 'the solid area should need a fill sweep');
  const imported = importPreparedScene(swept.outDir);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;
  assert.ok(imported.scene.paths.some((p) => p.pass === 'fill'));
  const share = layerNotDrawnShare(
    resolveTimeline(imported.scene),
    loadLayerRasters(imported.scene).get('lyr_source'),
  );
  assert.ok(
    share <= FILL_SWEEP_NOT_DRAWN_THRESHOLD,
    `not-drawn share ${share} exceeds ${FILL_SWEEP_NOT_DRAWN_THRESHOLD}`,
  );
});

test('a solid fill, a shaded sheet, a blank sheet, and a sheet over the solid ceiling stay refused', async (t) => {
  /**
   * @param {string} name
   * @param {Buffer} bytes
   * @param {string} code
   */
  const refused = (name, bytes, code) => t.test(name, (t2) => {
    const result = propose(t2, bytes);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.errors[0].code, code, result.errors[0].message);
  });

  await refused('solid filled shape', (() => {
    const w = 40;
    const h = 40;
    const px = new Uint8Array(w * h * 4);
    for (let y = 5; y < 35; y += 1) {
      for (let x = 5; x < 35; x += 1) px.set([0, 0, 0, 255], (y * w + x) * 4);
    }
    return encodePng(px, w, h);
  })(), 'input.not-line-art');

  await refused('shaded sheet with thin strokes', (() => {
    const w = 48;
    const h = 48;
    const px = new Uint8Array(w * h * 4);
    for (let y = 4; y <= 6; y += 1) {
      for (let x = 4; x <= 40; x += 1) px.set([0, 0, 0, 255], (y * w + x) * 4);
    }
    for (let y = 16; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) px.set([160, 160, 160, 255], (y * w + x) * 4);
    }
    return encodePng(px, w, h);
  })(), 'input.not-line-art');

  await refused('blank sheet', encodePng(new Uint8Array(32 * 32 * 4), 32, 32), 'input.no-line-art');

  // Ink is over 75% and thin strokes sit apart from the solid, so only the ceiling refuses it.
  await refused('sheet past the solid-ink ceiling', (() => {
    const w = 80;
    const h = 40;
    const px = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < 70; x += 1) px.set([0, 0, 0, 255], (y * w + x) * 4);
    }
    for (let x = 74; x <= 76; x += 1) {
      for (let y = 2; y <= 36; y += 1) px.set([0, 0, 0, 255], (y * w + x) * 4);
    }
    return encodePng(px, w, h);
  })(), 'input.not-line-art');
});

test('proposing the solid-area sheet twice writes byte-identical files', (t) => {
  const dir = temp(t);
  const source = join(dir, 'sheet.png');
  writeFileSync(source, readFileSync(FIXTURE));
  assert.equal(proposePaths({ sourcePath: source, outDir: join(dir, 'a') }).ok, true);
  assert.equal(proposePaths({ sourcePath: source, outDir: join(dir, 'b') }).ok, true);
  for (const file of ['handoff.json', 'proposal.json', 'source.png']) {
    assert.ok(
      readFileSync(join(dir, 'a', file)).equals(readFileSync(join(dir, 'b', file))),
      file,
    );
  }
});

test('the sandboxed line-art worker gains no new readable file', () => {
  const propose = readFileSync(join(ROOT, 'src', 'scene', 'propose-paths.js'), 'utf8');
  const reads = propose.split('\n').find((line) => line.includes('const WORKER_READS'));
  assert.equal(
    reads,
    "const WORKER_READS = [WORKER, join(here, 'line-art.js'), join(here, 'png-decode.js'), join(here, 'handoff-schema.js'), join(here, '..', '..', 'package.json')];",
  );
  const art = readFileSync(join(ROOT, 'src', 'scene', 'line-art.js'), 'utf8');
  assert.deepEqual(art.match(/^import\s.+$/gm), ["import { LIMITS } from './handoff-schema.js';"]);
});
