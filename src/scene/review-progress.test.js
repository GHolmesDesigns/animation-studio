import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APPROVED_PLAN_FILE,
  ProposalSession,
  REVIEW_PROGRESS_FILE,
} from './proposal-session.js';
import { encodePng } from './testing/png-encode.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LINE_ART = join(ROOT, 'fixtures', 'flattened-line-art', 'source.png');

/** @param {import('node:test').TestContext} t */
function proposal(t) {
  const dir = mkdtempSync(join(tmpdir(), 'review-progress-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const out = join(dir, 'proposal');
  const session = new ProposalSession();
  assert.equal(session.propose({ sourcePath: LINE_ART, outDir: out }).ok, true);
  return { session, out };
}

test('resolve with a note persists and survives reopen', (t) => {
  const { session, out } = proposal(t);
  assert.equal(session.resolveRegion('rev_001', 'front card').ok, true);
  assert.equal(existsSync(join(out, REVIEW_PROGRESS_FILE)), true);
  const progress = JSON.parse(readFileSync(join(out, REVIEW_PROGRESS_FILE), 'utf8'));
  assert.deepEqual(progress.resolvedRegions, [{ id: 'rev_001', note: 'front card' }]);

  const again = new ProposalSession();
  assert.equal(again.open(out).ok, true);
  const region = again.view().proposal.regions.find((r) => r.id === 'rev_001');
  assert.equal(region.resolved, true);
  assert.equal(region.note, 'front card');
  assert.equal(again.view().proposal.unresolved, 1);
});

test('reversing a flagged path changes direction on disk and reopens touched regions', (t) => {
  const { session, out } = proposal(t);
  session.selectObject('lyr_source');
  assert.equal(session.resolveRegion('rev_001', 'checked').ok, true);
  assert.equal(session.resolveRegion('rev_002', 'checked').ok, true);
  assert.equal(session.view().proposal.unresolved, 0);

  const before = session.scene.paths.find((p) => p.id === 'pth_002').points.map((pt) => [pt[0], pt[1]]);
  const reversed = session.reversePath('pth_002');
  assert.equal(reversed.ok, true);
  assert.deepEqual(reversed.reopenedRegions.sort(), ['rev_001', 'rev_002']);
  assert.equal(session.view().proposal.unresolved, 2);

  const after = session.scene.paths.find((p) => p.id === 'pth_002').points.map((pt) => [pt[0], pt[1]]);
  assert.deepEqual(after, [...before].reverse());

  const again = new ProposalSession();
  assert.equal(again.open(out).ok, true);
  assert.deepEqual(
    again.scene.paths.find((p) => p.id === 'pth_002').points.map((pt) => [pt[0], pt[1]]),
    after,
  );
  assert.equal(again.view().proposal.unresolved, 2);
});

test('approve writes approved-plan.json and leaves proposal.approved false', (t) => {
  const { session, out } = proposal(t);
  const proposalBytes = readFileSync(join(out, 'proposal.json'));
  session.resolveRegion('rev_001', 'a');
  session.resolveRegion('rev_002', 'b');
  const approved = session.approve();
  assert.equal(approved.ok, true);
  assert.equal(existsSync(join(out, APPROVED_PLAN_FILE)), true);
  const plan = JSON.parse(readFileSync(join(out, APPROVED_PLAN_FILE), 'utf8'));
  assert.equal(plan.sourceSha256, JSON.parse(proposalBytes).source.sha256);
  assert.deepEqual(plan.reviewedRegions.map((r) => r.id).sort(), ['rev_001', 'rev_002']);
  assert.equal(JSON.parse(proposalBytes).approved, false);
  assert.ok(readFileSync(join(out, 'proposal.json')).equals(proposalBytes));

  const again = new ProposalSession();
  assert.equal(again.open(out).ok, true);
  assert.equal(again.approvedPlan?.sceneId, approved.plan.sceneId);
});

test('a changed source image refuses open and leaves the previous proposal open', (t) => {
  const { session, out } = proposal(t);
  assert.equal(session.resolveRegion('rev_001', 'keep me').ok, true);
  const other = mkdtempSync(join(tmpdir(), 'review-other-'));
  t.after(() => rmSync(other, { recursive: true, force: true }));
  const otherOut = join(other, 'proposal');
  assert.equal(new ProposalSession().propose({ sourcePath: LINE_ART, outDir: otherOut }).ok, true);
  // Same dimensions, different pixels, so the hash no longer matches.
  writeFileSync(join(otherOut, 'source.png'), encodePng(new Uint8Array(320 * 180 * 4), 320, 180));

  const refused = session.open(otherOut);
  assert.equal(refused.ok, false);
  assert.ok(refused.errors.some((e) => e.code === 'proposal.source-changed'));
  assert.equal(session.view().proposal.directory, out);
  assert.equal(session.view().proposal.regions.find((r) => r.id === 'rev_001').note, 'keep me');
});
