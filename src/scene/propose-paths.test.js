import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ProposalSession, analyzeLineArt, importPreparedScene, proposePaths } from './index.js';
import { checkAnalysis } from './propose-paths.js';
import { sandboxFlags } from './sandbox.js';
import { buildFlattenedLineArt, buildJunctionStressLineArt, SHAPES } from './testing/line-art-fixture.js';
import { encodePng } from './testing/png-encode.js';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const FIXTURE = join(repo, 'fixtures', 'flattened-line-art', 'source.png');
const STRESS = join(repo, 'fixtures', 'junction-stress', 'source.png');
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
/** Legacy cleanup tuning from before C019 — used to prove the stress fixture still trips the old load. */
const LEGACY_TUNING = Object.freeze({
  spurWidthMult: 2,
  spurRounds: 4,
  bridgeHealWidthMult: 0,
  bridgeHealRounds: 0,
  regionMergeWidthMult: 0,
  inkMorphMinPixels: Number.MAX_SAFE_INTEGER,
});

/** A fresh temp folder, removed when the test ends. */
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'propose-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const sheet = (opts) => {
  const { width, height, pixels } = buildFlattenedLineArt(opts);
  return encodePng(pixels, width, height);
};
const read = (dir, file) => JSON.parse(readFileSync(join(dir, file), 'utf8'));
const bbox = (points) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
const near = (a, b, tol = 2) => Math.abs(a - b) <= tol;

/** Hand-built PNG so a test can claim any header and any compressed payload. */
function craftPng({ width, height, depth = 8, color = 6, interlace = 0, raw }) {
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) { c ^= b; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = depth; ihdr[9] = color; ihdr[12] = interlace;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

test('the committed fixture is exactly what the generator draws (so the evidence cannot drift)', () => {
  assert.ok(readFileSync(FIXTURE).equals(sheet({ overlap: true })));
});

// ---- Acceptance 1: editable paths in the pilot scene format, source kept for comparison ----

test('processing the flattened fixture yields editable paths in the scene format and keeps the source beside them', (t) => {
  const out = join(temp(t), 'proposal');
  const before = readFileSync(FIXTURE);
  const result = proposePaths({ sourcePath: FIXTURE, outDir: out });
  assert.equal(result.ok, true, JSON.stringify(result.errors));

  // The same importer that opens prepared artwork opens the proposal: one editable scene model.
  const opened = importPreparedScene(out);
  assert.equal(opened.ok, true);
  const scene = opened.scene;
  assert.equal(scene.canvas.width, 320);
  assert.ok(scene.paths.length >= 5);
  assert.ok(scene.paths.every((p) => p.type === 'polyline' && p.pass === 'ink' && p.colorRole === 'ink.primary' && p.color === '#1F2933'));
  assert.deepEqual(scene.drawOrder, scene.paths.map((p) => p.id), 'draw order covers every path');

  // The source still is kept, byte for byte, beside the proposal and as the scene's reference.
  assert.ok(readFileSync(join(out, 'source.png')).equals(before));
  assert.equal(scene.reference.file, 'source.png');
  assert.equal(scene.layers[0].file, 'source.png');
  // Read-only on the input.
  assert.ok(readFileSync(FIXTURE).equals(before));

  // The proposed geometry matches what was drawn (pixel centres sit 0.5 px from the drawn coordinates).
  const closedBoxes = scene.paths.map((p) => bbox(p.points));
  const hasBox = (s) => closedBoxes.some((b) => near(b.x0, s.x0 + 0.5) && near(b.y0, s.y0 + 0.5) && near(b.x1, s.x1 + 0.5) && near(b.y1, s.y1 + 0.5));
  assert.ok(hasBox(SHAPES.screen), 'laptop screen outline is recovered');
  assert.ok(hasBox(SHAPES.base), 'laptop base outline is recovered');
  const desk = closedBoxes.find((b) => near(b.y0, SHAPES.desk.y + 0.5) && near(b.y1, SHAPES.desk.y + 0.5));
  assert.ok(desk && desk.x0 <= 3 && desk.x1 >= 316, 'desk edge runs across the sheet');
  // A rectangle outline is a handful of points, not hundreds of pixels: it is editable.
  const screen = scene.paths.find((p) => near(bbox(p.points).x0, SHAPES.screen.x0 + 0.5) && near(bbox(p.points).y0, SHAPES.screen.y0 + 0.5));
  assert.ok(screen.points.length <= 8);
});

// ---- Acceptance 2: a known ambiguous overlap is visible as requiring review ----

test('the overlapping cards are flagged as requiring review at the two places an outline passes behind the other', (t) => {
  const out = join(temp(t), 'proposal');
  assert.equal(proposePaths({ sourcePath: FIXTURE, outDir: out }).ok, true);
  const proposal = read(out, 'proposal.json');

  assert.equal(proposal.status, 'review-required');
  assert.equal(proposal.approved, false);
  assert.equal(proposal.regions.length, 2);
  const spots = proposal.regions.map((r) => r.point).sort((a, b) => a[1] - b[1]);
  // Card B's visible outline stops at card A's edge at (260, 112) and (225, 138).
  assert.ok(near(spots[0][0], 260.5) && near(spots[0][1], 112.5), `first junction at ${spots[0]}`);
  assert.ok(near(spots[1][0], 225.5) && near(spots[1][1], 138.5), `second junction at ${spots[1]}`);
  assert.ok(proposal.regions.every((r) => r.reason === 't-junction' && r.branches === 3 && r.message.length > 0));

  // The strokes that meet there carry the review state; the shapes that do not overlap anything do not.
  const scene = importPreparedScene(out).scene;
  const reviewed = new Set(proposal.paths.filter((p) => p.review === 'required').map((p) => p.id));
  assert.equal(reviewed.size, 3, 'card A (two strokes) and card B (one stroke)');
  for (const p of scene.paths) {
    const b = bbox(p.points);
    const isCard = b.x0 >= 199 && b.x1 <= 290 && b.y0 >= 99 && b.y1 <= 150;
    assert.equal(reviewed.has(p.id), isCard, `path ${p.id} review state`);
  }
});

test('the same shapes with no overlap need no review, so review is not raised everywhere', (t) => {
  const dir = temp(t);
  const source = join(dir, 'clear.png');
  writeFileSync(source, sheet({ overlap: false }));
  const out = join(dir, 'proposal');
  assert.equal(proposePaths({ sourcePath: source, outDir: out }).ok, true);
  const proposal = read(out, 'proposal.json');
  assert.equal(proposal.regions.length, 0);
  assert.equal(proposal.status, 'ready-for-review');
  assert.ok(proposal.paths.every((p) => p.review === 'none'));
  assert.equal(proposal.approved, false, 'even a clean proposal is not approved until someone approves it');
});

test('a crossing of four strokes is reported as a crossing, and a speck is dropped rather than traced', () => {
  const w = 60; const h = 60;
  const px = new Uint8Array(w * h * 4);
  const ink = (x, y) => px.set([20, 20, 20, 255], (y * w + x) * 4);
  for (let i = 5; i < 55; i += 1) for (let t = -1; t <= 1; t += 1) { ink(i, 30 + t); ink(30 + t, i); }
  for (let y = 5; y < 8; y += 1) for (let x = 5; x < 8; x += 1) ink(x, y); // 3x3 speck
  const result = analyzeLineArt({ width: w, height: h, channels: 4, data: px });
  assert.equal(result.ok, true);
  assert.equal(result.regions.length, 1);
  assert.equal(result.regions[0].reason, 'crossing');
  assert.equal(result.regions[0].branches, 4);
  assert.equal(result.paths.length, 4);
  assert.ok(result.stats.specksDropped >= 1);
});

test('a 1-pixel diagonal crossing is one four-way region, not a pair of T-junctions', () => {
  const w = 80; const h = 80;
  const px = new Uint8Array(w * h * 4);
  const ink = (x, y) => { if (x >= 0 && y >= 0 && x < w && y < h) px.set([20, 20, 20, 255], (y * w + x) * 4); };
  for (let i = 10; i < 70; i += 1) { ink(i, i); ink(i, 80 - i); }
  const result = analyzeLineArt({ width: w, height: h, channels: 4, data: px });
  assert.equal(result.ok, true);
  assert.equal(result.regions.length, 1);
  assert.equal(result.regions[0].reason, 'crossing');
  assert.equal(result.regions[0].branches, 4);
});

test('the junction-stress fixture collapses clustered stub noise while keeping the genuine T', () => {
  const built = buildJunctionStressLineArt();
  assert.ok(readFileSync(STRESS).equals(encodePng(built.pixels, built.width, built.height)));
  const bmp = { width: built.width, height: built.height, channels: 4, data: built.pixels };
  const cleaned = analyzeLineArt(bmp);
  const legacy = analyzeLineArt(bmp, LEGACY_TUNING);
  assert.equal(cleaned.ok, true);
  assert.equal(legacy.ok, true);
  assert.ok(legacy.regions.length >= 10, `legacy load should stay high, got ${legacy.regions.length}`);
  assert.ok(cleaned.regions.length <= 3, `cleaned load should be small, got ${cleaned.regions.length}`);
  assert.ok(cleaned.regions.length < legacy.regions.length);
  // The genuine T at (55, 40) remains a review region.
  assert.ok(cleaned.regions.some((r) => near(r.point[0], 55.5) && near(r.point[1], 40.5) && r.reason === 't-junction'));
});

test('nearby review junctions within a few stroke widths become one region', () => {
  const w = 100; const h = 60;
  const px = new Uint8Array(w * h * 4);
  const ink = (x, y) => {
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const xx = x + dx; const yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h) px.set([20, 20, 20, 255], (yy * w + xx) * 4);
    }
  };
  for (let x = 10; x < 90; x += 1) ink(x, 30);
  for (let y = 10; y <= 30; y += 1) { ink(40, y); ink(48, y); }
  const bmp = { width: w, height: h, channels: 4, data: px };
  // Heal off so the two T-junctions survive; merge alone should fold them into one site.
  const merged = analyzeLineArt(bmp, { bridgeHealWidthMult: 0, bridgeHealRounds: 0, regionMergeWidthMult: 4 });
  const separate = analyzeLineArt(bmp, { bridgeHealWidthMult: 0, bridgeHealRounds: 0, regionMergeWidthMult: 0 });
  assert.equal(separate.regions.length, 2);
  assert.equal(merged.regions.length, 1);
});

test('proposals are deterministic: the same image gives byte-identical output', (t) => {
  const dir = temp(t);
  assert.equal(proposePaths({ sourcePath: FIXTURE, outDir: join(dir, 'a') }).ok, true);
  assert.equal(proposePaths({ sourcePath: FIXTURE, outDir: join(dir, 'b') }).ok, true);
  for (const f of ['handoff.json', 'proposal.json', 'source.png']) {
    assert.ok(readFileSync(join(dir, 'a', f)).equals(readFileSync(join(dir, 'b', f))), f);
  }
});

// ---- Acceptance 3: unsupported input or an unresolved proposal cannot silently become approved ----

/** Write `bytes` as an input and expect a refusal with `code` that leaves no output folder behind. */
function expectRefused(t, bytes, code, limits) {
  const dir = temp(t);
  const source = join(dir, 'input.bin');
  writeFileSync(source, bytes);
  const out = join(dir, 'proposal');
  const result = proposePaths({ sourcePath: source, outDir: out, limits });
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, code, result.errors[0].message);
  assert.ok(result.errors[0].message.length > 0);
  assert.equal(existsSync(out), false, 'nothing is written for refused input');
}

test('unsupported input is refused with a clear reason and nothing is written', async (t) => {
  await t.test('not a PNG (JPEG signature)', (t2) => expectRefused(t2, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]), 'input.unsupported-type'));
  await t.test('not an image at all', (t2) => expectRefused(t2, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'input.unsupported-type'));
  await t.test('16-bit PNG', (t2) => expectRefused(t2, craftPng({ width: 4, height: 4, depth: 16, raw: Buffer.alloc(8) }), 'input.unsupported-format'));
  await t.test('interlaced PNG', (t2) => expectRefused(t2, craftPng({ width: 4, height: 4, interlace: 1, raw: Buffer.alloc(8) }), 'input.unsupported-format'));
  await t.test('a photograph-like image (continuous tones)', (t2) => {
    const w = 64; const h = 64; const px = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const v = (x * 4 + y * 3) % 256; px.set([v, (v * 3) % 256, 255 - v, 255], (y * w + x) * 4); }
    expectRefused(t2, encodePng(px, w, h), 'input.not-line-art');
  });
  await t.test('a solid filled shape', (t2) => {
    const w = 40; const h = 40; const px = new Uint8Array(w * h * 4).fill(0);
    for (let y = 5; y < 35; y += 1) for (let x = 5; x < 35; x += 1) px.set([0, 0, 0, 255], (y * w + x) * 4);
    expectRefused(t2, encodePng(px, w, h), 'input.not-line-art');
  });
  await t.test('a blank sheet', (t2) => expectRefused(t2, encodePng(new Uint8Array(40 * 40 * 4), 40, 40), 'input.no-line-art'));
  await t.test('a file larger than the size limit', (t2) => expectRefused(t2, sheet({ overlap: true }), 'input.too-large', { sourceBytes: 100 }));
});

test('limits are enforced before decoding: oversized dimensions and decompression bombs are refused', async (t) => {
  await t.test('declared size beyond the limit is refused from the header alone', (t2) => {
    // 20000×20000 would need 1.6 GB decoded; the compressed data is a few bytes.
    expectRefused(t2, craftPng({ width: 20000, height: 20000, raw: Buffer.alloc(16) }), 'input.too-large');
  });
  await t.test('pixel budget', (t2) => expectRefused(t2, craftPng({ width: 3000, height: 3000, raw: Buffer.alloc(16) }), 'input.too-large', { pixels: 1_000_000 }));
  await t.test('a small image whose data inflates far beyond its size is stopped in the sandbox', (t2) => {
    const started = Date.now();
    // Declares 100×100 (40 KB) but carries 64 MB of zeros (a ~64 KB file).
    expectRefused(t2, craftPng({ width: 100, height: 100, raw: Buffer.alloc(64 * 1024 * 1024) }), 'input.corrupt');
    assert.ok(Date.now() - started < 30_000);
  });
  await t.test('truncated pixel data', (t2) => expectRefused(t2, craftPng({ width: 100, height: 100, raw: Buffer.alloc(100) }), 'input.corrupt'));
});

test('refuses an output folder that already has files, and a missing input', (t) => {
  const dir = temp(t);
  writeFileSync(join(dir, 'keep.txt'), 'x');
  const a = proposePaths({ sourcePath: FIXTURE, outDir: dir });
  assert.equal(a.errors[0].code, 'output.exists');
  assert.equal(readFileSync(join(dir, 'keep.txt'), 'utf8'), 'x');
  const b = proposePaths({ sourcePath: join(dir, 'nope.png'), outDir: join(dir, 'out') });
  assert.equal(b.errors[0].code, 'input.unreadable');
});

test('a proposal cannot become an approved stroke plan while anything needs review', (t) => {
  const out = join(temp(t), 'proposal');
  const session = new ProposalSession();

  // Nothing open: nothing to approve.
  const none = session.approve();
  assert.equal(none.ok, false);
  assert.equal(none.errors[0].code, 'approve.no-proposal');

  assert.deepEqual(session.propose({ sourcePath: FIXTURE, outDir: out }), { ok: true });
  let view = session.view();
  assert.equal(view.proposal.status, 'review-required');
  assert.equal(view.proposal.unresolved, 2);
  assert.equal(view.approved, null);

  // Unresolved: refused, every open region is named, and nothing is approved.
  const refused = session.approve();
  assert.equal(refused.ok, false);
  assert.deepEqual(refused.errors.map((e) => e.code), ['approve.unresolved-review', 'approve.unresolved-review']);
  assert.equal(session.approvedPlan, null);
  assert.equal(session.view().approved, null);

  // Resolving one region is not enough; an unknown region is not accepted.
  assert.equal(session.resolveRegion('rev_001', 'card A is in front').ok, true);
  assert.equal(session.resolveRegion('rev_999').ok, false);
  assert.equal(session.approve().ok, false);
  assert.equal(session.view().proposal.unresolved, 1);

  // Once every region is resolved the animator can approve; the proposal itself is unchanged.
  assert.equal(session.resolveRegion('rev_002').ok, true);
  assert.equal(session.view().proposal.status, 'ready-for-review');
  const approved = session.approve();
  assert.equal(approved.ok, true);
  assert.equal(approved.plan.paths.length, 6);
  assert.deepEqual(approved.plan.reviewedRegions.map((r) => r.id), ['rev_001', 'rev_002']);
  assert.equal(approved.plan.reviewedRegions[0].note, 'card A is in front');
  assert.equal(read(out, 'proposal.json').approved, false, 'approving never rewrites the stored proposal');
  assert.ok(Object.isFrozen(approved.plan) && Object.isFrozen(approved.plan.paths[0]));
  assert.deepEqual(session.view().approved, { sceneId: session.view().proposal.sceneId, paths: 6 });
});

test('failed or unsupported input never replaces the proposal or the approved plan the animator has', (t) => {
  const dir = temp(t);
  const session = new ProposalSession();
  assert.deepEqual(session.propose({ sourcePath: FIXTURE, outDir: join(dir, 'good') }), { ok: true });
  session.resolveRegion('rev_001');
  session.resolveRegion('rev_002');
  const plan = session.approve().plan;
  const proposalBefore = JSON.stringify(session.view().proposal);

  const bad = join(dir, 'photo.png');
  const w = 64; const h = 64; const px = new Uint8Array(w * h * 4);
  for (let i = 0; i < px.length; i += 4) px.set([(i * 7) % 256, (i * 13) % 256, (i * 29) % 256, 255], i);
  writeFileSync(bad, encodePng(px, w, h));
  const result = session.propose({ sourcePath: bad, outDir: join(dir, 'bad') });
  assert.equal(result.ok, false);
  assert.equal(existsSync(join(dir, 'bad')), false);

  const view = session.view();
  assert.equal(view.notice.kind, 'error');
  assert.equal(view.notice.errors[0].code, 'input.not-line-art');
  assert.equal(JSON.stringify(view.proposal), proposalBefore, 'the open proposal and its review progress are unchanged');
  assert.equal(session.approvedPlan, plan, 'the approved plan is unchanged');

  // Same for a folder that is not a proposal.
  const notProposal = session.open(join(repo, 'fixtures', 'prepared-scene'));
  assert.equal(notProposal.ok, false);
  assert.equal(notProposal.errors[0].code, 'proposal.missing');
  assert.equal(session.approvedPlan, plan);
});

test('a proposal folder cannot be edited into an approved or mismatched one', (t) => {
  const dir = temp(t);
  const make = (name) => {
    const out = join(dir, name);
    assert.equal(proposePaths({ sourcePath: FIXTURE, outDir: out }).ok, true);
    return out;
  };
  /** @param {string} out @param {(p: any) => void} edit */
  const rewrite = (out, edit) => {
    const p = read(out, 'proposal.json');
    edit(p);
    writeFileSync(join(out, 'proposal.json'), JSON.stringify(p));
  };
  const open = (out) => new ProposalSession().open(out);

  const approved = make('claims-approved');
  rewrite(approved, (p) => { p.approved = true; });
  assert.equal(open(approved).errors[0].code, 'proposal.invalid');

  const swapped = make('swapped-source');
  const other = sheet({ overlap: false });
  writeFileSync(join(swapped, 'source.png'), other);
  assert.equal(open(swapped).errors[0].code, 'proposal.source-changed');

  const ghost = make('unknown-path');
  rewrite(ghost, (p) => { p.paths.pop(); });
  assert.equal(open(ghost).errors[0].code, 'proposal.paths-mismatch');

  const inconsistent = make('inconsistent');
  rewrite(inconsistent, (p) => { p.paths[1].review = 'none'; });
  assert.ok(open(inconsistent).errors.some((e) => e.code === 'proposal.invalid'));
});

// ---- Safety of processing untrusted media ----

test('the worker output is untrusted: malformed analyses are rejected before anything is written', () => {
  const good = analyzeLineArt({ width: 20, height: 20, channels: 4, data: (() => { const d = new Uint8Array(20 * 20 * 4); for (let x = 2; x < 18; x += 1) for (let y = 9; y < 12; y += 1) d.set([0, 0, 0, 255], (y * 20 + x) * 4); return d; })() });
  assert.equal(good.ok, true);
  assert.equal(checkAnalysis(good, 20, 20), null);
  const clone = () => JSON.parse(JSON.stringify(good));
  assert.match(checkAnalysis(good, 21, 20), /size/);
  const outside = clone(); outside.paths[0].points[0] = [999, 1];
  assert.match(checkAnalysis(outside, 20, 20), /outside/);
  const nan = clone(); nan.paths[0].points[0] = [null, 1];
  assert.match(checkAnalysis(nan, 20, 20), /outside/);
  const huge = clone(); huge.paths[0].points = Array.from({ length: 6000 }, () => [1, 1]);
  assert.match(checkAnalysis(huge, 20, 20), /point count/);
  const unknown = clone(); unknown.paths[0].regionIds = ['rev_404'];
  assert.match(checkAnalysis(unknown, 20, 20), /unknown region/);
  const color = clone(); color.ink = 'red';
  assert.match(checkAnalysis(color, 20, 20), /color/);
  assert.match(checkAnalysis({ ok: true, paths: 'x' }, 20, 20), /./);
});

test('the sandbox the worker runs in cannot write files, start processes, or read other files', (t) => {
  const dir = temp(t);
  const secret = join(dir, 'secret.txt');
  writeFileSync(secret, 'private');
  const probe = `
    const fs = require('node:fs');
    const cp = require('node:child_process');
    const code = (fn) => { try { fn(); return 'allowed'; } catch (e) { return e.code; } };
    console.log(JSON.stringify({
      write: code(() => fs.writeFileSync(${JSON.stringify(join(dir, 'new.txt'))}, 'x')),
      read: code(() => fs.readFileSync(${JSON.stringify(secret)})),
      spawn: code(() => cp.execFileSync(process.execPath, ['-v'])),
    }));`;
  const run = spawnSync(process.execPath, [...sandboxFlags([join(repo, 'package.json')]), '-e', probe], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout), { write: 'ERR_ACCESS_DENIED', read: 'ERR_ACCESS_DENIED', spawn: 'ERR_ACCESS_DENIED' });
  assert.equal(existsSync(join(dir, 'new.txt')), false);
});

// ---- Command line ----

test('the command line proposes paths, lists review regions, and refuses unsupported input with a non-zero exit', (t) => {
  const dir = temp(t);
  const cli = join(repo, 'scripts', 'propose-paths.mjs');
  const ok = spawnSync(process.execPath, [cli, FIXTURE, '--out', join(dir, 'p')], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /State: REVIEW-REQUIRED\. This is a proposal, not an approved stroke plan\./);
  assert.match(ok.stdout, /Pen travel between strokes: \d+(\.\d+)? px/);
  assert.match(ok.stdout, /REVIEW REQUIRED/);
  assert.match(ok.stdout, /rev_001\s+t-junction/);

  const text = join(dir, 'notes.txt');
  writeFileSync(text, 'not an image');
  const refused = spawnSync(process.execPath, [cli, text, '--out', join(dir, 'q')], { encoding: 'utf8' });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /input\.unsupported-type/);
  assert.equal(existsSync(join(dir, 'q')), false);

  assert.equal(sha(readFileSync(FIXTURE)), sha(sheet({ overlap: true })));
});
