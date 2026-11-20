// C072 (decision 0050): a sheet with no dark ink is read again with its
// strongly coloured strokes as the ink. A sheet with dark ink is read exactly
// as before, its coloured marks included. Every bitmap is made in the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LINE_ART, analyzeLineArt, proposePaths } from './index.js';
import { checkAnalysis } from './propose-paths.js';
import { encodePng } from './testing/png-encode.js';

const YELLOW = [255, 224, 0]; // luminance 207: paper to the dark-ink reading
const W = 120;
const H = 64;

/**
 * A sheet with rings (outlines of circles, about 3 px wide) in one colour.
 * @param {{ background?: number[] | null, colour?: number[], rings?: Array<[number, number, number]>, channels?: 3 | 4 }} [o]
 */
function rings({ background = null, colour = YELLOW, rings: list = [[30, 32, 20], [88, 32, 20]], channels = 4 } = {}) {
  const px = new Uint8Array(W * H * channels);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const at = (y * W + x) * channels;
      const on = list.some(([cx, cy, r]) => Math.abs(Math.hypot(x - cx, y - cy) - r) <= 1.5);
      const rgb = on ? colour : background;
      if (rgb === null) continue;
      px.set(channels === 4 ? [...rgb, 255] : rgb, at);
    }
  }
  return { width: W, height: H, channels, data: px };
}

/** @param {{ width: number, height: number, channels: 3 | 4, data: Uint8Array }} b @param {number[]} rgb @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 */
function paint(b, rgb, x0, x1, y0, y1) {
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) b.data.set(b.channels === 4 ? [...rgb, 255] : rgb, (y * b.width + x) * b.channels);
  }
  return b;
}

/** @param {{ width: number, height: number, channels: 3 | 4, data: Uint8Array }} b @param {number[]} rgb */
function sheet(b, rgb) {
  return paint(b, rgb, 0, b.width - 1, 0, b.height - 1);
}

const blank = () => ({ width: W, height: H, channels: /** @type {const} */ (4), data: new Uint8Array(W * H * 4) });

/** @param {import('node:test').TestContext} t */
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'colour-line-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** @param {any} r @param {string} code */
function refusedWith(r, code) {
  assert.equal(r.ok, false, 'expected a refusal');
  assert.equal(r.code, code, r.message);
}

test('a layer drawn only in coloured lines is traced, one closed path per ring', () => {
  const r = analyzeLineArt(rings());
  assert.equal(r.ok, true, r.ok ? '' : r.message);
  if (!r.ok) return;
  assert.equal(r.inkReading, 'colour');
  assert.equal(r.paths.length, 2);
  assert.ok(r.paths.every((p) => p.closed), 'each ring is one closed path');
  assert.equal(r.regions.length, 0);
  assert.equal(r.ink, '#FFE000', 'the ink colour role is the strokes\' own colour');
  // Each path stays on its own ring.
  for (const [cx, cy] of [[30, 32], [88, 32]]) {
    const p = r.paths.find((q) => q.points.every(([x, y]) => Math.abs(Math.hypot(x - cx, y - cy) - 20) <= 3));
    assert.ok(p, `a path follows the ring centred at ${cx},${cy}`);
  }
});

test('the proposal file says the layer was read by colour', (t) => {
  const dir = temp(t);
  const source = join(dir, 'circles.png');
  const b = rings();
  writeFileSync(source, encodePng(b.data, b.width, b.height));
  const out = proposePaths({ sourcePath: source, outDir: join(dir, 'out') });
  assert.equal(out.ok, true, out.ok ? '' : out.errors.map((e) => e.message).join('; '));
  if (!out.ok) return;
  const proposal = JSON.parse(readFileSync(join(out.outDir, 'proposal.json'), 'utf8'));
  assert.equal(proposal.inkReading, 'colour');
  assert.equal(proposal.paths.length, 2);
  const handoff = JSON.parse(readFileSync(join(out.outDir, 'handoff.json'), 'utf8'));
  assert.equal(handoff.colorRoles['ink.primary'], '#FFE000');
});

test('coloured lines on an opaque white sheet are traced (RGB and RGBA)', async (t) => {
  for (const channels of /** @type {const} */ ([3, 4])) {
    await t.test(`${channels} channels`, () => {
      const r = analyzeLineArt(rings({ background: [255, 255, 255], channels }));
      assert.equal(r.ok, true, r.ok ? '' : r.message);
      if (!r.ok) return;
      assert.equal(r.inkReading, 'colour');
      assert.equal(r.paths.length, 2);
      assert.equal(r.regions.length, 0);
    });
  }
});

test('the chroma minimum is inclusive: 64 is ink, 63 is not', () => {
  assert.equal(LINE_ART.colourInkChromaMin, 64);
  const at64 = analyzeLineArt(rings({ colour: [230, 230, 166] }));
  assert.equal(at64.ok, true, at64.ok ? '' : at64.message);
  refusedWith(analyzeLineArt(rings({ colour: [230, 230, 167] })), 'input.no-line-art');
});

test('a layer with dark ink ignores its coloured marks, exactly as before', () => {
  // A dark stroke alone, then the same sheet with yellow rings added.
  const darkOnly = paint(blank(), [20, 20, 20], 10, 110, 4, 6);
  const mixed = paint(rings(), [20, 20, 20], 10, 110, 4, 6);
  const a = analyzeLineArt(darkOnly);
  const b = analyzeLineArt(mixed);
  assert.equal(a.ok, true, a.ok ? '' : a.message);
  assert.equal(b.ok, true, b.ok ? '' : b.message);
  if (!a.ok || !b.ok) return;
  assert.equal(b.inkReading, undefined, 'a sheet with dark ink is never read by colour');
  assert.equal('inkReading' in b, false);
  assert.deepEqual(b, a, 'the yellow rings change nothing in the analysis');
});

test('a blank, white, pale grey or pale tinted sheet is still refused as having no line art', async (t) => {
  const cases = [
    ['transparent', blank()],
    ['opaque white', sheet(blank(), [255, 255, 255])],
    ['pale grey', sheet(blank(), [220, 220, 220])],
    ['pale cream, chroma 50', sheet(blank(), [250, 240, 200])],
  ];
  for (const [name, b] of cases) {
    await t.test(String(name), () => {
      const r = analyzeLineArt(/** @type {any} */ (b));
      refusedWith(r, 'input.no-line-art');
      if (!r.ok) assert.match(r.message, /no dark or strongly coloured strokes/);
    });
  }
});

test('a coloured solid fill, and a coloured sheet with heavy shading, are not line art', async (t) => {
  await t.test('yellow solid', () => {
    refusedWith(analyzeLineArt(paint(blank(), YELLOW, 10, 70, 4, 59)), 'input.not-line-art');
  });
  await t.test('yellow rings over mid-grey shading', () => {
    refusedWith(analyzeLineArt(paint(rings(), [160, 160, 160], 0, W - 1, 40, H - 1)), 'input.not-line-art');
  });
});

test('the worker answer is checked: only "colour" is a valid ink reading', () => {
  const r = analyzeLineArt(rings());
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const plain = JSON.parse(JSON.stringify(r));
  assert.equal(checkAnalysis(plain, W, H), null);
  assert.equal(checkAnalysis({ ...plain, inkReading: 'dark' }, W, H), 'bad ink reading');
  const { inkReading, ...withoutReading } = plain;
  assert.equal(inkReading, 'colour');
  assert.equal(checkAnalysis(withoutReading, W, H), null);
});
