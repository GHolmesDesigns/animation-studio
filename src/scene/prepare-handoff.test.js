import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importPreparedScene, SUPPORTED_SCHEMA_VERSION, validateManifest } from './index.js';
import { decodePng } from './png-decode.js';
import { locateLayer } from './locate-layer.js';
import { prepareHandoff } from './prepare-handoff.js';
import { PsdError, readPsdLayerTree } from './psd-layers.js';
import { encodePng } from './testing/png-encode.js';
import { buildPsd } from './testing/psd-build.js';

const W = 40;
const H = 30;
const rect = (left, top, right, bottom) => ({ left, top, right, bottom });

/** RGBA bitmap filled by `fn(x, y) -> [r, g, b, a]`. */
function bitmap(w, h, fn) {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) px.set(fn(x, y), (y * w + x) * 4);
  return px;
}
const patterned = (x, y) => [(x * 20 + 7) % 256, (y * 25 + 3) % 256, (x * y * 7 + 50) % 256, 255];

/**
 * Scene 001 (top group): B at the bottom, placed exactly where the PSD says;
 * A on top, exported trimmed so its PSD rect no longer matches the file.
 * Scene 002 (lower group): one layer.
 */
function makeSource() {
  const dir = mkdtempSync(join(tmpdir(), 'cells-'));
  const B = { x: 5, y: 4, w: 10, h: 8 };
  const A = { x: 20, y: 15, w: 12, h: 10 };
  const layerB = bitmap(B.w, B.h, () => [200, 30, 30, 255]);
  const layerA = bitmap(A.w, A.h, patterned);

  const still = new Uint8Array(W * H * 3).fill(255);
  const paint = (px, w, h, ox, oy) => {
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      if (px[(y * w + x) * 4 + 3] === 255) still.set(px.subarray((y * w + x) * 4, (y * w + x) * 4 + 3), ((oy + y) * W + ox + x) * 3);
    }
  };
  paint(layerB, B.w, B.h, B.x, B.y);
  paint(layerA, A.w, A.h, A.x, A.y);

  writeFileSync(join(dir, 'art-001.png'), encodePng(still, W, H, { channels: 3 }));
  writeFileSync(join(dir, 'art-001a.png'), encodePng(layerA, A.w, A.h));
  writeFileSync(join(dir, 'art-001b.png'), encodePng(layerB, B.w, B.h));
  writeFileSync(join(dir, 'art-002.png'), encodePng(new Uint8Array(W * H * 3).fill(255), W, H, { channels: 3 }));
  writeFileSync(join(dir, 'art-002a.png'), encodePng(layerB, B.w, B.h));

  const psd = buildPsd({
    width: W, height: H,
    nodes: [
      { name: 'Background', rect: rect(0, 0, W, H) },
      { name: 'Group 2', rect: rect(0, 0, W, H), children: [{ name: 'A', rect: rect(B.x, B.y, B.x + B.w, B.y + B.h) }] },
      { name: 'Group 1', rect: rect(0, 0, W, H), children: [
        { name: 'B', rect: rect(B.x, B.y, B.x + B.w, B.y + B.h) },
        { name: 'A', rect: rect(0, -1, W + 1, H + 1) }, // untrimmed rect; export is trimmed
      ] },
    ],
  });
  const psdPath = join(dir, 'art.psd');
  writeFileSync(psdPath, psd);
  return { dir, psdPath, A, B };
}

function snapshot(dir) {
  return Object.fromEntries(readdirSync(dir).sort().map((f) => [f, createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')]));
}
const outFolder = () => join(mkdtempSync(join(tmpdir(), 'out-')), 'handoff');
const codes = (r) => r.errors.map((e) => e.code);

test('PSD reader returns groups, children and rectangles bottom-to-top, and rejects damaged files', () => {
  const psd = buildPsd({ width: 8, height: 6, nodes: [
    { name: 'Background', rect: rect(0, 0, 8, 6) },
    { name: 'Group 1', rect: rect(0, 0, 8, 6), children: [{ name: 'Ünïcode', rect: rect(1, 2, 3, 4) }, { name: 'Top', rect: rect(0, 0, 2, 2) }] },
  ] });
  const tree = readPsdLayerTree(psd);
  assert.deepEqual([tree.width, tree.height], [8, 6]);
  assert.deepEqual(tree.nodes.map((n) => [n.kind, n.name]), [['layer', 'Background'], ['group', 'Group 1']]);
  assert.deepEqual(tree.nodes[1].children.map((c) => c.name), ['Ünïcode', 'Top']);
  assert.deepEqual(tree.nodes[1].children[0].rect, rect(1, 2, 3, 4));

  assert.throws(() => readPsdLayerTree(Buffer.from('not a psd at all, just text')), PsdError);
  assert.throws(() => readPsdLayerTree(psd.subarray(0, psd.length - 20)), PsdError);
  const psb = Buffer.from(psd); psb.writeUInt16BE(2, 4);
  assert.throws(() => readPsdLayerTree(psb), /PSB/);
});

test('PNG decoder reproduces pixels for every PNG filter type, and refuses unsupported formats', () => {
  const px = bitmap(7, 5, (x, y) => [(x * 37 + y * 11) % 256, (x * y * 13) % 256, (x + y * 90) % 256, (x * 50 + 5) % 256]);
  const decoded = decodePng(encodePng(px, 7, 5, { filters: [0, 1, 2, 3, 4] }));
  assert.equal(decoded.channels, 4);
  assert.deepEqual([...decoded.data], [...px]);
  assert.throws(() => decodePng(Buffer.from('nope')), /not a PNG/);
  const palette = encodePng(px, 7, 5); palette[25] = 3; // colour type 3
  assert.throws(() => decodePng(palette), /8-bit RGB/);
});

test('locateLayer finds a trimmed layer exactly, and refuses when the still does not contain it', () => {
  const layerPx = bitmap(12, 10, patterned);
  const stillPx = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i += 1) stillPx.set([255, 255, 255, 255], i * 4);
  for (let y = 0; y < 10; y += 1) for (let x = 0; x < 12; x += 1) stillPx.set(patterned(x, y), ((9 + y) * W + 3 + x) * 4);
  const layer = { width: 12, height: 10, channels: 4, data: layerPx };
  const still = { width: W, height: H, channels: 4, data: stillPx };
  assert.deepEqual(locateLayer(layer, still), { ok: true, x: 3, y: 9, match: 1 });

  const unrelated = { ...still, data: new Uint8Array(W * H * 4).fill(255) };
  const miss = locateLayer(layer, unrelated);
  assert.equal(miss.ok, false);
});

test('prepares a scene: stacking comes from the PSD, rect-sized layers keep the PSD position, trimmed layers are located on the still', () => {
  const src = makeSource();
  const out = outFolder();
  try {
    const before = snapshot(src.dir);
    const result = prepareHandoff({ psdPath: src.psdPath, cellsDir: src.dir, scene: 1, outDir: out });
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.deepEqual(result.layers.map((l) => [l.id, l.placedBy]), [['lyr_001b', 'psd-rect'], ['lyr_001a', 'pixel-match']]);
    assert.deepEqual(result.layers[0].bounds, { x: src.B.x, y: src.B.y, width: src.B.w, height: src.B.h });
    assert.deepEqual(result.layers[1].bounds, { x: src.A.x, y: src.A.y, width: src.A.w, height: src.A.h });

    // The output opens in the studio with the same stacking and positions, and no invented paths.
    const opened = importPreparedScene(out);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    assert.deepEqual(opened.scene.layers.map((l) => [l.id, l.stackIndex, l.bounds.x, l.bounds.y]), [['lyr_001b', 0, 5, 4], ['lyr_001a', 1, 20, 15]]);
    assert.deepEqual([opened.scene.paths.length, opened.scene.drawOrder.length], [0, 0]);
    assert.deepEqual(readFileSync(join(out, 'reference.png')), readFileSync(join(src.dir, 'art-001.png')));

    // Sources are untouched.
    assert.deepEqual(snapshot(src.dir), before);
  } finally { rmSync(src.dir, { recursive: true, force: true }); rmSync(join(out, '..'), { recursive: true, force: true }); }
});

test('scene numbers count scene groups from the top of the PSD stack', () => {
  const src = makeSource();
  const out = outFolder();
  try {
    const result = prepareHandoff({ psdPath: src.psdPath, cellsDir: src.dir, scene: '002', outDir: out });
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.deepEqual(result.layers.map((l) => l.id), ['lyr_002a']);
    const missing = prepareHandoff({ psdPath: src.psdPath, cellsDir: src.dir, scene: '003', outDir: outFolder() });
    assert.deepEqual(codes(missing), ['scene.not-found']);
  } finally { rmSync(src.dir, { recursive: true, force: true }); rmSync(join(out, '..'), { recursive: true, force: true }); }
});

test('a PSD/export mismatch is reported and nothing is written', () => {
  const src = makeSource();
  const out = outFolder();
  try {
    rmSync(join(src.dir, 'art-001b.png'));
    const result = prepareHandoff({ psdPath: src.psdPath, cellsDir: src.dir, scene: 1, outDir: out });
    assert.deepEqual(codes(result), ['components.mismatch']);
    assert.match(result.errors[0].message, /no export for layer B/);
    assert.equal(existsSync(out), false);

    writeFileSync(join(src.dir, 'art-001b.png'), encodePng(bitmap(10, 8, () => [1, 2, 3, 255]), 10, 8));
    writeFileSync(join(src.dir, 'art-001c.png'), encodePng(bitmap(10, 8, () => [1, 2, 3, 255]), 10, 8));
    const extra = prepareHandoff({ psdPath: src.psdPath, cellsDir: src.dir, scene: 1, outDir: out });
    assert.match(extra.errors[0].message, /no PSD layer for export 001c/);
    assert.equal(existsSync(out), false);
  } finally { rmSync(src.dir, { recursive: true, force: true }); rmSync(join(out, '..'), { recursive: true, force: true }); }
});

test('a trimmed layer whose position cannot be confirmed is refused rather than guessed', () => {
  const src = makeSource();
  const out = outFolder();
  try {
    // An export that does not appear in the approved still.
    writeFileSync(join(src.dir, 'art-001a.png'), encodePng(bitmap(12, 10, (x, y) => [(x * 9) % 256, (y * 31) % 256, 77, 255]), 12, 10));
    const result = prepareHandoff({ psdPath: src.psdPath, cellsDir: src.dir, scene: 1, outDir: out });
    assert.deepEqual(codes(result), ['layer.unplaceable']);
    assert.match(result.errors[0].message, /Layer A/);
    assert.equal(existsSync(out), false);
  } finally { rmSync(src.dir, { recursive: true, force: true }); rmSync(join(out, '..'), { recursive: true, force: true }); }
});

test('refuses unsafe output folders and unreadable PSDs', () => {
  const src = makeSource();
  const out = outFolder();
  try {
    assert.deepEqual(codes(prepareHandoff({ psdPath: src.psdPath, cellsDir: src.dir, scene: 1, outDir: join(src.dir, 'inside') })), ['output.inside-source']);
    assert.deepEqual(codes(prepareHandoff({ psdPath: src.psdPath, cellsDir: src.dir, scene: 1, outDir: src.dir })), ['output.inside-source']);
    writeFileSync(join(out, '..', 'taken.txt'), 'x');
    assert.deepEqual(codes(prepareHandoff({ psdPath: src.psdPath, cellsDir: src.dir, scene: 1, outDir: join(out, '..') })), ['output.exists']);
    writeFileSync(join(src.dir, 'broken.psd'), '8BPS junk');
    assert.deepEqual(codes(prepareHandoff({ psdPath: join(src.dir, 'broken.psd'), cellsDir: src.dir, scene: 1, outDir: out })), ['psd.unreadable']);
    assert.deepEqual(codes(prepareHandoff({ psdPath: src.psdPath, cellsDir: src.dir, scene: 'abc', outDir: out })), ['scene.invalid']);
    assert.equal(existsSync(out), false);
  } finally { rmSync(src.dir, { recursive: true, force: true }); rmSync(join(out, '..'), { recursive: true, force: true }); }
});

test('handoff layer bounds are validated against the canvas and the image size', () => {
  const base = JSON.parse(readFileSync(new URL('../../fixtures/prepared-scene/handoff.json', import.meta.url), 'utf8'));
  base.schemaVersion = SUPPORTED_SCHEMA_VERSION;
  const withBounds = (bounds) => ({ ...base, layers: base.layers.map((l, i) => (i === 0 ? { ...l, bounds } : l)) });
  assert.deepEqual(validateManifest(withBounds({ x: 0, y: 0, width: 320, height: 180 })), []);
  assert.deepEqual(validateManifest(withBounds({ x: 300, y: 0, width: 50, height: 10 })).map((e) => e.code), ['layer.out-of-bounds']);
  assert.deepEqual(validateManifest(withBounds({ x: 0, y: 0, width: 0, height: 10 })).map((e) => e.code), ['field.invalid']);
  assert.deepEqual(validateManifest(withBounds({ x: 1.5, y: 0, width: 5, height: 5 })).map((e) => e.code), ['field.invalid']);
  assert.deepEqual(validateManifest(withBounds('whole canvas')).map((e) => e.code), ['field.invalid']);
});

test('an imported layer image must match its bounds, not the canvas', () => {
  const src = makeSource();
  const out = outFolder();
  try {
    assert.equal(prepareHandoff({ psdPath: src.psdPath, cellsDir: src.dir, scene: 1, outDir: out }).ok, true);
    const file = join(out, 'handoff.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    manifest.layers[0].bounds.width -= 1; // lyr_001b is 10 wide on disk
    writeFileSync(file, JSON.stringify(manifest));
    const result = importPreparedScene(out);
    assert.equal(result.ok, false);
    assert.deepEqual(codes(result), ['layer.size-mismatch']);
    assert.match(result.errors[0].message, /its bounds is 9×8/);
  } finally { rmSync(src.dir, { recursive: true, force: true }); rmSync(join(out, '..'), { recursive: true, force: true }); }
});
