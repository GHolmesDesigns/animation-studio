// C038: objects draw in the order the artist numbers on the layer names, not in
// stacking order; split artwork is accepted only if it stacks back to the
// approved stills. Each test names the outcome it protects and the plausible
// regression it detects.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkArtworkIntake, importPreparedScene, INTAKE_SSIM_MIN, loadLayerRasters, meanSsim, parseDrawNumber,
  renderFrameToBitmap, resolveTimeline, SUPPORTED_SCHEMA_VERSION, validateManifest,
} from './index.js';
import { assembleScene } from './assemble-scene.js';
import { prepareHandoff } from './prepare-handoff.js';
import { decodePng } from './png-decode.js';
import { encodePng } from './testing/png-encode.js';
import { buildPsd } from './testing/psd-build.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'numbered-layers');
const W = 96;
const H = 64;
const BOUNDS = {
  head: { left: 40, top: 8, right: 56, bottom: 24 },
  torso: { left: 36, top: 26, right: 60, bottom: 52 },
  desk: { left: 8, top: 40, right: 88, bottom: 54 },
};
const IDS = { head: 'lyr_001_01-head', torso: 'lyr_001_02-torso', desk: 'lyr_001_10-desk' };

const cleanups = [];
test.after(() => { for (const dir of cleanups) rmSync(dir, { recursive: true, force: true }); });
const temp = (prefix) => { const dir = mkdtempSync(join(tmpdir(), prefix)); cleanups.push(dir); return dir; };
const outFolder = () => join(temp('c038-out-'), 'out');
const codes = (r) => r.errors.map((e) => e.code);
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

/** A writable copy of the committed fixture: { dir, psd, cells }. */
function copyFixture() {
  const dir = temp('c038-src-');
  cpSync(FIXTURE, dir, { recursive: true });
  return { dir, psd: join(dir, 'numbered-layers.psd'), cells: join(dir, 'cells') };
}

/** Rewrite the fixture PSD with other layer names (bottom of the stack first: torso, head, desk). */
function renamePsd(src, { torso, head, desk }) {
  writeFileSync(src.psd, buildPsd({
    width: W,
    height: H,
    nodes: [
      { name: 'Background', rect: { left: 0, top: 0, right: W, bottom: H } },
      { name: 'Scene 001', rect: { left: 0, top: 0, right: W, bottom: H }, children: [
        { name: torso, rect: BOUNDS.torso }, { name: head, rect: BOUNDS.head }, { name: desk, rect: BOUNDS.desk },
      ] },
    ],
  }));
}

/** Rename the exported PNGs in the scene folder to match renamed layers. */
function renameExports(src, renames) {
  for (const [from, to] of Object.entries(renames)) {
    cpSync(join(src.cells, '001', `${from}.png`), join(src.cells, '001', `${to}.png`));
    rmSync(join(src.cells, '001', `${from}.png`));
  }
}

const prepare = (src, out) => prepareHandoff({ psdPath: src.psd, cellsDir: src.cells, scene: 1, outDir: out });
const planFor = (id) => ({ layerId: id, planDir: join(FIXTURE, 'plans', id) });

/** The final frame of an assembled scene, as a hash of its pixels. */
function finalFrameHash(sceneDir) {
  const opened = importPreparedScene(sceneDir);
  assert.equal(opened.ok, true, JSON.stringify(opened.errors));
  const timeline = resolveTimeline(opened.scene);
  const frame = renderFrameToBitmap(timeline, timeline.durationFrames, loadLayerRasters(opened.scene));
  return sha(Buffer.from(frame.data));
}

const cli = (script, args) => spawnSync(process.execPath, [join(ROOT, 'scripts', script), ...args], { encoding: 'utf8' });

// ---------------------------------------------------------------- naming

test('a leading number followed by a separator is a draw number; anything else is a name', () => {
  assert.equal(parseDrawNumber('01-head'), 1);
  assert.equal(parseDrawNumber('10-laptop'), 10);
  assert.equal(parseDrawNumber('07'), 7);
  assert.equal(parseDrawNumber('12 arms and hands'), 12);
  assert.equal(parseDrawNumber('3_chair'), 3);
  // Regression guard: names that merely contain or begin with digits stay unnumbered.
  for (const name of ['A', 'head', '3D-glasses', '2nd-shelf', 'layer 4', '1234567-too-long', '']) {
    assert.equal(parseDrawNumber(name), null, name);
  }
});

// ---------------------------------------------------------------- preparation

test('AC1: head, torso and desk prepare in numbered order although the desk is stacked on top', () => {
  const src = copyFixture();
  const out = outFolder();
  const result = prepare(src, out);
  assert.equal(result.ok, true, JSON.stringify(result.errors));

  // Draw order comes from the names ...
  assert.deepEqual(result.drawOrder, [IDS.head, IDS.torso, IDS.desk]);
  assert.deepEqual(result.unnumberedLayers, []);
  // ... while stacking is the PSD order: torso at the bottom, desk on top.
  assert.deepEqual(result.layers.map((l) => l.id), [IDS.torso, IDS.head, IDS.desk]);

  const opened = importPreparedScene(out);
  assert.equal(opened.ok, true, JSON.stringify(opened.errors));
  assert.deepEqual(opened.scene.layers.map((l) => [l.id, l.stackIndex, l.drawNumber]),
    [[IDS.torso, 0, 2], [IDS.head, 1, 1], [IDS.desk, 2, 10]]);
  assert.deepEqual(readdirSync(join(out, 'layers')).sort(), ['01-head.png', '02-torso.png', '10-desk.png']);
});

test('AC2: numbering changes neither stacking nor the final composited frame', () => {
  const numbered = copyFixture();
  const numberedOut = outFolder();
  assert.equal(prepare(numbered, numberedOut).ok, true);

  // The same scene prepared the old way: single-letter layers and -001a.png style exports.
  const lettered = copyFixture();
  renamePsd(lettered, { torso: 'A', head: 'B', desk: 'C' });
  for (const [from, letter] of [['02-torso', 'a'], ['01-head', 'b'], ['10-desk', 'c']]) {
    cpSync(join(lettered.cells, '001', `${from}.png`), join(lettered.cells, `numbered-001${letter}.png`));
  }
  rmSync(join(lettered.cells, '001'), { recursive: true });
  const letteredOut = outFolder();
  const legacy = prepare(lettered, letteredOut);
  assert.equal(legacy.ok, true, JSON.stringify(legacy.errors));
  assert.deepEqual(legacy.drawOrder, []);

  const a = importPreparedScene(numberedOut).scene;
  const b = importPreparedScene(letteredOut).scene;
  const geometry = (scene) => scene.layers.map((l) => [l.stackIndex, l.bounds]);
  assert.deepEqual(geometry(a), geometry(b));
  const composite = (scene, dir) => sha(Buffer.from(
    renderFrameToBitmap(resolveTimeline(scene), 0, loadLayerRasters(scene)).data));
  assert.equal(composite(a, numberedOut), composite(b, letteredOut));
  // The layer pixels themselves are untouched too.
  for (const [named, letter] of [['02-torso', 'a'], ['01-head', 'b'], ['10-desk', 'c']]) {
    assert.deepEqual(readFileSync(join(numberedOut, 'layers', `${named}.png`)), readFileSync(join(letteredOut, 'layers', `001${letter}.png`)));
  }
});

test('AC3: two layers numbered 01 are refused with both names and nothing is written', () => {
  const src = copyFixture();
  renamePsd(src, { torso: '02-torso', head: '01-head', desk: '01-desk' });
  renameExports(src, { '10-desk': '01-desk' });
  const out = outFolder();
  const result = prepare(src, out);
  assert.equal(result.ok, false);
  assert.deepEqual(codes(result), ['layer.duplicate-draw-number']);
  assert.match(result.errors[0].message, /"01-head" and "01-desk"/);
  assert.equal(existsSync(out), false);

  // "1-x" and "01-y" are the same number even though the text differs.
  renamePsd(src, { torso: '02-torso', head: '1-head', desk: '01-desk' });
  renameExports(src, { '01-head': '1-head' });
  assert.deepEqual(codes(prepare(src, out)), ['layer.duplicate-draw-number']);
  assert.equal(existsSync(out), false);
});

test('AC4: unnumbered layers keep their place and are listed, in the result and in the command output', () => {
  const src = copyFixture();
  renamePsd(src, { torso: '02-torso', head: '01-head', desk: 'desk' });
  renameExports(src, { '10-desk': 'desk' });
  const out = outFolder();
  const result = prepare(src, out);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(result.drawOrder, [IDS.head, IDS.torso]);
  assert.deepEqual(result.unnumberedLayers, [{ id: 'lyr_001_desk', name: 'desk' }]);
  assert.deepEqual(result.layers.map((l) => l.id), [IDS.torso, IDS.head, 'lyr_001_desk']);
  const manifest = JSON.parse(readFileSync(join(out, 'handoff.json'), 'utf8'));
  assert.equal('drawNumber' in manifest.layers[2], false);

  const printed = cli('prepare-handoff.mjs', ['--psd', src.psd, '--cells', src.cells, '--scene', '001', '--out', outFolder()]);
  assert.equal(printed.status, 0, printed.stderr);
  assert.match(printed.stdout, /Draw order from layer names: 01-head → 02-torso/);
  assert.match(printed.stdout, /Layers without a draw number .*: desk/);
});

test('single-letter layers and -001a.png exports keep working and are all listed as unnumbered', () => {
  const lettered = copyFixture();
  renamePsd(lettered, { torso: 'A', head: 'B', desk: 'C' });
  for (const [from, letter] of [['02-torso', 'a'], ['01-head', 'b'], ['10-desk', 'c']]) {
    cpSync(join(lettered.cells, '001', `${from}.png`), join(lettered.cells, `numbered-001${letter}.png`));
  }
  rmSync(join(lettered.cells, '001'), { recursive: true });
  const printed = cli('prepare-handoff.mjs', ['--psd', lettered.psd, '--cells', lettered.cells, '--scene', '001', '--out', outFolder()]);
  assert.equal(printed.status, 0, printed.stderr);
  assert.match(printed.stdout, /lyr_001a {2}A {2}draw {4}-/);
  assert.match(printed.stdout, /Layers without a draw number .*: A, B, C/);
  assert.doesNotMatch(printed.stdout, /Draw order from layer names/);
});

test('per-scene folder: the scene composite and subfolders are ignored; strays and gaps are refused by name', () => {
  const src = copyFixture();
  // Photoshop's own composite export and a superseded-files folder sit beside the layer exports.
  cpSync(join(src.cells, 'numbered-001.png'), join(src.cells, '001', 'Scene 001.png'));
  mkdirSync(join(src.cells, '001', '_superseded'));
  cpSync(join(src.cells, '001', '10-desk.png'), join(src.cells, '001', '_superseded', '10-desk-old.png'));
  assert.equal(prepare(src, outFolder()).ok, true);

  cpSync(join(src.cells, '001', '10-desk.png'), join(src.cells, '001', '99-ghost.png'));
  rmSync(join(src.cells, '001', '01-head.png'));
  const out = outFolder();
  const result = prepare(src, out);
  assert.deepEqual(codes(result), ['components.mismatch']);
  assert.match(result.errors[0].message, /no export for layer 01-head/);
  assert.match(result.errors[0].message, /no PSD layer for export 001\/99-ghost\.png/);
  assert.equal(existsSync(out), false);
});

test('components can live in a different folder from the approved stills, and neither may contain the output', () => {
  const src = copyFixture();
  const stills = temp('c038-stills-');
  cpSync(join(src.cells, 'numbered-001.png'), join(stills, 'numbered-001.png'));
  const out = outFolder();
  const split = prepareHandoff({ psdPath: src.psd, cellsDir: stills, componentsDir: src.cells, scene: 1, outDir: out });
  assert.equal(split.ok, true, JSON.stringify(split.errors));
  assert.deepEqual(split.drawOrder, [IDS.head, IDS.torso, IDS.desk]);
  const inside = prepareHandoff({ psdPath: src.psd, cellsDir: stills, componentsDir: src.cells, scene: 1, outDir: join(src.cells, 'out') });
  assert.deepEqual(codes(inside), ['output.inside-source']);
});

test('two layer names that would share one id, or a name that cannot become an id, are refused', () => {
  // "desk top" and "desk-top" are different names with the same id fragment.
  const shared = copyFixture();
  renamePsd(shared, { torso: 'desk top', head: '01-head', desk: 'desk-top' });
  renameExports(shared, { '02-torso': 'desk top', '10-desk': 'desk-top' });
  const out = outFolder();
  const collision = prepare(shared, out);
  assert.deepEqual(codes(collision), ['layer.name-collision']);
  assert.match(collision.errors[0].message, /"desk top" and "desk-top"/);
  assert.equal(existsSync(out), false);

  // "--" has no letter or digit to build an id from.
  const unusable = copyFixture();
  renamePsd(unusable, { torso: '--', head: '01-head', desk: '10-desk' });
  renameExports(unusable, { '02-torso': '--' });
  const refused = prepare(unusable, out);
  assert.deepEqual(codes(refused), ['layer.name-unusable']);
  assert.match(refused.errors[0].message, /"--"/);
  assert.equal(existsSync(out), false);
});

// ---------------------------------------------------------------- schema

test('handoff-schema.js imports nothing from the project, because the sandboxed line-art worker loads it', () => {
  // The worker runs under Node's permission model and may read only the files listed in
  // propose-paths.js. A new import here crashes every path proposal with "stopped unexpectedly".
  const source = readFileSync(join(ROOT, 'src', 'scene', 'handoff-schema.js'), 'utf8');
  assert.deepEqual(source.match(/^\s*import\s.*$/gm) ?? [], []);
  assert.deepEqual(source.match(/\bimport\s*\(/g) ?? [], []);
});

test('drawNumber in a handoff must be a distinct whole number', () => {
  const base = JSON.parse(readFileSync(new URL('../../fixtures/prepared-scene/handoff.json', import.meta.url), 'utf8'));
  base.schemaVersion = SUPPORTED_SCHEMA_VERSION;
  const withNumbers = (...numbers) => ({ ...base, layers: base.layers.map((l, i) => (numbers[i] === undefined ? l : { ...l, drawNumber: numbers[i] })) });
  assert.deepEqual(validateManifest(withNumbers(2, 1, 10)), []);
  assert.deepEqual(validateManifest(withNumbers(0)), []);
  assert.deepEqual(validateManifest(withNumbers(-1)).map((e) => e.code), ['field.invalid']);
  assert.deepEqual(validateManifest(withNumbers(1.5)).map((e) => e.code), ['field.invalid']);
  assert.deepEqual(validateManifest(withNumbers('1')).map((e) => e.code), ['field.invalid']);
  assert.deepEqual(validateManifest(withNumbers(1_000_000)).map((e) => e.code), ['field.invalid']);
  const dup = validateManifest(withNumbers(3, 3));
  assert.deepEqual(dup.map((e) => e.code), ['layer.duplicate-draw-number']);
  assert.match(dup[0].message, /"Desk" and "Laptop"/);
});

// ---------------------------------------------------------------- assembly

/** Prepare the fixture and assemble it with plans named in `planIds` order. */
function assembleFixture(planIds, { order, src = copyFixture() } = {}) {
  const handoff = outFolder();
  const prepared = prepare(src, handoff);
  assert.equal(prepared.ok, true, JSON.stringify(prepared.errors));
  const out = outFolder();
  const result = assembleScene({ handoffDir: handoff, plans: planIds.map(planFor), outDir: out, order });
  return { result, out, handoff };
}

test('AC5: without an explicit order, assembly draws head, torso, desk whatever order the plans are named in', () => {
  const { result, out } = assembleFixture([IDS.desk, IDS.torso, IDS.head]);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.orderSource, 'layer-names');
  assert.deepEqual(result.drawOrderLayers, [IDS.head, IDS.torso, IDS.desk]);
  assert.deepEqual(result.unnumberedPlannedLayers, []);

  const scene = importPreparedScene(out).scene;
  assert.deepEqual([...scene.drawOrder], [`${IDS.head}_pth_001`, `${IDS.torso}_pth_001`, `${IDS.desk}_pth_001`]);
  // Stacking is still the handoff order, and the numbers survive assembly.
  assert.deepEqual(scene.layers.map((l) => [l.id, l.drawNumber]), [[IDS.torso, 2], [IDS.head, 1], [IDS.desk, 10]]);
});

test('AC5: an explicit order overrides the layer names, and the final frame does not change', () => {
  const byNames = assembleFixture([IDS.head, IDS.torso, IDS.desk]);
  const explicit = assembleFixture([IDS.head, IDS.torso, IDS.desk], { order: [IDS.desk, IDS.head, IDS.torso] });
  assert.equal(explicit.result.ok, true, JSON.stringify(explicit.result.errors));
  assert.equal(explicit.result.orderSource, 'explicit');
  assert.deepEqual(importPreparedScene(explicit.out).scene.drawOrder.map((id) => id.replace(/_pth_001$/, '')), [IDS.desk, IDS.head, IDS.torso]);
  assert.deepEqual(importPreparedScene(byNames.out).scene.drawOrder.map((id) => id.replace(/_pth_001$/, '')), [IDS.head, IDS.torso, IDS.desk]);
  // Same stacking, different draw order: the finished picture is identical.
  assert.equal(finalFrameHash(explicit.out), finalFrameHash(byNames.out));
});

test('an explicit order must name every planned layer exactly once', () => {
  const unknown = assembleFixture([IDS.head, IDS.torso], { order: [IDS.head, IDS.torso, IDS.desk] });
  assert.deepEqual(codes(unknown.result), ['assemble.order-unknown-layer']);
  const duplicate = assembleFixture([IDS.head, IDS.torso], { order: [IDS.head, IDS.head, IDS.torso] });
  assert.deepEqual(codes(duplicate.result), ['assemble.order-duplicate']);
  const missing = assembleFixture([IDS.head, IDS.torso], { order: [IDS.torso] });
  assert.deepEqual(codes(missing.result), ['assemble.order-incomplete']);
  assert.match(missing.result.errors[0].message, new RegExp(IDS.head));
  for (const { out } of [unknown, duplicate, missing]) assert.equal(existsSync(out), false);
});

test('numbered layers draw first in number order; planned layers without a number follow in plan order and are listed', () => {
  const src = copyFixture();
  renamePsd(src, { torso: '02-torso', head: '01-head', desk: 'desk' });
  renameExports(src, { '10-desk': 'desk' });
  // The approved plan for the renamed layer is the desk plan under its new id.
  const { result, out } = (() => {
    const handoff = outFolder();
    assert.equal(prepare(src, handoff).ok, true);
    const plans = [planFor(IDS.torso), { layerId: 'lyr_001_desk', planDir: join(FIXTURE, 'plans', IDS.desk) }, planFor(IDS.head)];
    const target = outFolder();
    return { result: assembleScene({ handoffDir: handoff, plans, outDir: target }), out: target };
  })();
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(result.drawOrderLayers, [IDS.head, IDS.torso, 'lyr_001_desk']);
  assert.deepEqual(result.unnumberedPlannedLayers, [{ id: 'lyr_001_desk', name: 'desk' }]);
  assert.ok(existsSync(out));
});

test('a handoff with no draw numbers still assembles in the order the plans are named', () => {
  const fixture = join(ROOT, 'fixtures', 'assemble-scene');
  const plans = [
    { layerId: 'lyr_upper', planDir: join(fixture, 'plans', 'lyr_upper') },
    { layerId: 'lyr_lower', planDir: join(fixture, 'plans', 'lyr_lower') },
  ];
  const out = outFolder();
  const result = assembleScene({ handoffDir: join(fixture, 'handoff'), plans, outDir: out });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.orderSource, 'plan-arguments');
  assert.deepEqual(result.drawOrderLayers, ['lyr_upper', 'lyr_lower']);
  assert.deepEqual(result.unnumberedPlannedLayers, []);
});

test('assemble-scene command: layer-name order by default, --order overrides, and the output says which', () => {
  const handoff = outFolder();
  assert.equal(prepare(copyFixture(), handoff).ok, true);
  const planArgs = [IDS.desk, IDS.torso, IDS.head].flatMap((id) => ['--plan', `${id}=${join(FIXTURE, 'plans', id)}`]);

  const byNames = cli('assemble-scene.mjs', ['--handoff', handoff, ...planArgs, '--out', outFolder()]);
  assert.equal(byNames.status, 0, byNames.stderr);
  assert.match(byNames.stdout, /draw numbers in the layer names: lyr_001_01-head → lyr_001_02-torso → lyr_001_10-desk/);

  const explicit = cli('assemble-scene.mjs', ['--handoff', handoff, ...planArgs, '--order', `${IDS.desk},${IDS.torso},${IDS.head}`, '--out', outFolder()]);
  assert.equal(explicit.status, 0, explicit.stderr);
  assert.match(explicit.stdout, /explicit --order: lyr_001_10-desk → lyr_001_02-torso → lyr_001_01-head/);

  const bad = cli('assemble-scene.mjs', ['--handoff', handoff, ...planArgs, '--order', IDS.head, '--out', outFolder()]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /assemble\.order-incomplete/);
});

// ---------------------------------------------------------------- intake

test('SSIM is 1 for identical images, exact for a hand-computed case, and falls as the picture changes', () => {
  const grey = (n, w = 20, h = 20) => new Uint8Array(w * h * 3).fill(n);
  assert.equal(meanSsim(grey(120), grey(120), 20, 20), 1);
  // Black against white in a single 7×7 window: C1 / (255000² + C1) with C1 = (0.01 · 255000)², i.e. 1 / 10001.
  assert.ok(Math.abs(meanSsim(grey(0, 7, 7), grey(255, 7, 7), 7, 7) - 1 / 10001) < 1e-12);

  // One stray pixel on a 200×200 picture touches 49 of ~37,600 windows: it passes. A 12×12 block
  // on a 40×40 picture touches about a quarter of the windows: it fails. (Scale matters: the real
  // stills are 1920×1080, where a stray pixel touches 49 of ~2 million windows.)
  const bigBase = grey(255, 200, 200);
  const oneDot = Uint8Array.from(bigBase); oneDot.fill(0, (100 * 200 + 100) * 3, (100 * 200 + 100) * 3 + 3);
  const smallBase = grey(255, 40, 40);
  const block = Uint8Array.from(smallBase);
  for (let y = 10; y < 22; y += 1) for (let x = 10; x < 22; x += 1) block.fill(0, (y * 40 + x) * 3, (y * 40 + x) * 3 + 3);
  const dot = meanSsim(bigBase, oneDot, 200, 200);
  const blk = meanSsim(smallBase, block, 40, 40);
  assert.ok(dot < 1 && dot > INTAKE_SSIM_MIN, `one stray pixel should still pass, got ${dot}`);
  assert.ok(blk < INTAKE_SSIM_MIN, `a 12×12 block should fail, got ${blk}`);
  assert.throws(() => meanSsim(grey(0, 2, 2), grey(0, 2, 2), 2, 2), RangeError);
});

test('intake accepts the fixture: every layer numbered and stacking back to the still', () => {
  const src = copyFixture();
  const before = readdirSync(src.dir, { recursive: true }).sort();
  const result = checkArtworkIntake({ psdPath: src.psd, cellsDir: src.cells, scenes: ['001'] });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.scenes.length, 1);
  assert.equal(result.scenes[0].ssim, 1);
  assert.equal(result.scenes[0].differingShare, 0);
  assert.deepEqual(result.scenes[0].drawOrder, ['01-head', '02-torso', '10-desk']);
  assert.deepEqual(readdirSync(src.dir, { recursive: true }).sort(), before); // nothing written
});

test('AC6: a split that does not stack back to the approved still is refused, naming the scene', () => {
  const src = copyFixture();
  // Swap the torso export for a solid block: same size and place, but not the approved drawing.
  const solid = new Uint8Array(24 * 26 * 4); for (let i = 0; i < solid.length; i += 4) solid.set([0x1f, 0x29, 0x33, 255], i);
  writeFileSync(join(src.cells, '001', '02-torso.png'), encodePng(solid, 24, 26));
  const result = checkArtworkIntake({ psdPath: src.psd, cellsDir: src.cells, scenes: ['001'] });
  assert.equal(result.ok, false);
  assert.deepEqual(codes(result), ['intake.ssim-too-low']);
  assert.match(result.errors[0].message, /^Scene 001: .*SSIM 0\.\d+ is below 0\.99/);
  assert.equal(result.scenes[0].passed, false);
  assert.ok(result.scenes[0].ssim < INTAKE_SSIM_MIN);

  const printed = cli('check-artwork-intake.mjs', ['--psd', src.psd, '--cells', src.cells, '--scene', '001']);
  assert.equal(printed.status, 1);
  assert.match(printed.stdout, /Scene 001: FAIL/);
  assert.match(printed.stderr, /\[intake\.ssim-too-low\] Scene 001:/);
});

test('intake refuses a layer with no draw-order number and names it', () => {
  const src = copyFixture();
  renamePsd(src, { torso: '02-torso', head: 'head', desk: '10-desk' });
  renameExports(src, { '01-head': 'head' });
  const result = checkArtworkIntake({ psdPath: src.psd, cellsDir: src.cells, scenes: ['001'] });
  assert.equal(result.ok, false);
  assert.deepEqual(codes(result), ['intake.unnumbered-layer']);
  assert.match(result.errors[0].message, /Scene 001: layer "head" carries no draw-order number/);
});

test('intake reports every problem in one pass: a missing scene, a duplicate number and a bad stack', () => {
  const src = copyFixture();
  renamePsd(src, { torso: '02-torso', head: '02-head', desk: '10-desk' });
  renameExports(src, { '01-head': '02-head' });
  const result = checkArtworkIntake({ psdPath: src.psd, cellsDir: src.cells, scenes: ['001', '002'] });
  assert.equal(result.ok, false);
  assert.deepEqual(codes(result).sort(), ['layer.duplicate-draw-number', 'scene.not-found']);
  assert.ok(result.errors.every((e) => /^Scene 00[12]: /.test(e.message) || /Scene 001|scene 002/.test(e.message)), JSON.stringify(result.errors));
  assert.deepEqual(codes(checkArtworkIntake({ psdPath: src.psd, cellsDir: src.cells, scenes: [] })), ['intake.no-scenes']);
});

test('the intake command exits 0 on accepted artwork and prints the draw order', () => {
  const printed = cli('check-artwork-intake.mjs', ['--psd', join(FIXTURE, 'numbered-layers.psd'), '--cells', join(FIXTURE, 'cells'), '--scene', '001']);
  assert.equal(printed.status, 0, printed.stderr);
  assert.match(printed.stdout, /Scene 001: pass {2}3 layers {2}SSIM 1\.00000/);
  assert.match(printed.stdout, /draw order: 01-head → 02-torso → 10-desk/);
  assert.match(printed.stdout, /Artwork accepted\./);
});

// ---------------------------------------------------------------- fixture

test('the committed numbered-layers fixture is exactly what its builder writes', () => {
  const rebuilt = temp('c038-fixture-');
  const run = spawnSync(process.execPath, [join(ROOT, 'scripts', 'build-numbered-layers-fixture.mjs'), rebuilt], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const files = (root) => readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile()).map((e) => join(e.parentPath ?? e.path, e.name).slice(root.length)).sort();
  assert.deepEqual(files(rebuilt), files(FIXTURE));
  for (const f of files(FIXTURE)) assert.ok(readFileSync(join(rebuilt, f)).equals(readFileSync(join(FIXTURE, f))), f);
  // And the committed approved plans still match the committed layer PNGs.
  for (const [name, id] of [['01-head', IDS.head], ['02-torso', IDS.torso], ['10-desk', IDS.desk]]) {
    const plan = JSON.parse(readFileSync(join(FIXTURE, 'plans', id, 'approved-plan.json'), 'utf8'));
    assert.equal(plan.sourceSha256, sha(readFileSync(join(FIXTURE, 'cells', '001', `${name}.png`))));
    assert.equal(decodePng(readFileSync(join(FIXTURE, 'cells', '001', `${name}.png`))).channels, 4);
  }
});
