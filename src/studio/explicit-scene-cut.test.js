// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { objectsScene, sessionWithWords } from '../project/testing/pen-wait-scenes.js';
import { ProjectSession } from '../project/session.js';
import { penStrokes } from '../scene/pen.js';
import { timeStudioToNarration } from './time-to-narration.js';
import { undoStudioEdit } from './history.js';
import { composeExportFrame, rawFrameSha256 } from '../project/export-compose.js';
import { loadRenderSnapshot } from '../project/snapshot.js';
import { encodeStudioPreviewFrame, renderStudioPreviewFrame } from './preview.js';
import { PreviewPreparationCache } from './preview-preparation.js';
import { validateProjectDocument } from '../project/project-schema.js';
import { encodePng } from '../scene/testing/png-encode.js';
import { applyTimeToNarration } from '../production/time-to-narration.js';
import { proposeTimings } from '../production/propose.js';

/** @param {string} root @param {number} previousEnd @param {number} nextStart @param {boolean} [hiddenFirst] */
function makeFixture(root, previousEnd, nextStart, hiddenFirst = false) {
  const first = objectsScene(join(root, 'first'), [{ id: 'lyr_a', name: 'A', ticks: 40 }]);
  const second = objectsScene(join(root, 'second'), [
    ...(hiddenFirst ? [{ id: 'lyr_hidden', name: 'Hidden', ticks: 300 }] : []),
    { id: 'lyr_b', name: 'B', ticks: 40 },
  ], { sceneId: 'scn_next', name: 'Next' });
  const words = [
    { text: 'First', startTicks: 0, endTicks: 100 },
    { text: 'scene', startTicks: 100, endTicks: 200 },
    { text: 'ends', startTicks: 200, endTicks: previousEnd },
    { text: 'Next', startTicks: nextStart, endTicks: nextStart + 100 },
    { text: 'scene', startTicks: nextStart + 100, endTicks: nextStart + 200 },
    { text: 'starts', startTicks: nextStart + 200, endTicks: nextStart + 300 },
  ];
  const session = sessionWithWords(root, words, [{ scene: first }, { scene: second }]);
  if (hiddenFirst) assert.equal(session.setLayerHidden('scn_next', 'lyr_hidden', true).ok, true);
  assert.ok(session.project?.narration);
  const path = join(root, 'words.json');
  writeFileSync(path, JSON.stringify({ narrationSha256: session.project.narration.sha256, engine: 'fixture', model: 'synthetic',
    words: words.map((word) => ({ text: word.text, startSeconds: word.startTicks / 600, endSeconds: word.endTicks / 600 })) }));
  assert.equal(session.importNarrationWords(path).ok, true);
  const directory = join(root, 'cut');
  assert.equal(session.save(directory).ok, true);
  return { directory, words };
}

/** @param {string} root */
function fingerprint(root) {
  const hash = createHash('sha256');
  /** @param {string} dir */
  function visit(dir) {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) visit(path);
      else { hash.update(relative(root, path)); hash.update(readFileSync(path)); }
    }
  }
  visit(root);
  return hash.digest('hex');
}

const scenes = [{ sceneId: 'scn_wait', phrase: 'First scene ends' }, { sceneId: 'scn_next', phrase: 'Next scene starts' }];

test('a short gap offers a measured cut without saving, and an explicit acceptance saves it once', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-explicit-cut-'));
  try {
    const { directory, words } = makeFixture(root, 805, 810);
    const before = fingerprint(directory);
    const offered = /** @type {any} */ (await timeStudioToNarration(root, 'cut', { scenes }));
    assert.equal(offered.ok, false);
    assert.deepEqual(offered.cutProposal?.map((item) => item.sceneId), ['scn_next'], JSON.stringify(offered));
    assert.equal(offered.cutProposal[0].cueTicks, 820);
    assert.equal(fingerprint(directory), before);
    assert.match(offered.cutProposalId, /^[0-9a-f]{64}$/);
    const stale = await timeStudioToNarration(root, 'cut', { scenes, cutSceneIds: ['scn_next'], cutProposalId: '0'.repeat(64) });
    assert.equal(stale.ok, false);
    assert.equal(fingerprint(directory), before);
    const accepted = await timeStudioToNarration(root, 'cut', { scenes, cutSceneIds: ['scn_next'], cutProposalId: offered.cutProposalId });
    assert.equal(accepted.ok, true, JSON.stringify(accepted.ok ? null : accepted.errors));
    const reopened = new ProjectSession();
    assert.equal(reopened.open(directory).ok, true);
    const next = reopened.project?.scenes[1];
    assert.ok(next);
    assert.equal(/** @type {any} */ (next).transitionIn, 'cut');
    assert.equal(next.cueTicks, 820);
    const first = next.cueTicks + Math.min(...penStrokes(next.timeline).map((stroke) => stroke.startTicks));
    assert.ok(first >= words[2].endTicks);
    assert.ok(Math.abs(first - words[3].startTicks) <= 60);
    assert.equal(undoStudioEdit(directory, 0).ok, true);
    const restored = new ProjectSession();
    assert.equal(restored.open(directory).ok, true);
    assert.equal(/** @type {any} */ (restored.project?.scenes[1]).transitionIn, 'wipe');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a cut starts the visible opening drawing on its word even when hidden layers precede it', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-cut-hidden-'));
  try {
    const { directory, words } = makeFixture(root, 805, 810, true);
    const offer = await timeStudioToNarration(root, 'cut', { scenes });
    assert.equal(offer.ok, false);
    if (offer.ok) return;
    assert.ok(offer.cutProposalId);
    const result = await timeStudioToNarration(root, 'cut', { scenes, cutSceneIds: ['scn_next'], cutProposalId: offer.cutProposalId });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
    const reopened = new ProjectSession();
    assert.equal(reopened.open(directory).ok, true);
    const entry = reopened.project?.scenes[1];
    assert.ok(entry);
    assert.equal(entry.scene.layers.find((l) => l.id === 'lyr_hidden')?.hidden, true);
    const first = entry.cueTicks + Math.min(...penStrokes(entry.timeline).map((stroke) => stroke.startTicks));
    assert.ok(Math.abs(first - words[3].startTicks) <= 60, `Visible draw is ${first - words[3].startTicks} ticks late`);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a long gap retains its wipe and rejects an unneeded cut without writing', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-unneeded-cut-'));
  try {
    const { directory } = makeFixture(root, 300, 1000);
    const before = fingerprint(directory);
    const refused = await timeStudioToNarration(root, 'cut', { scenes, cutSceneIds: ['scn_next'], cutProposalId: '0'.repeat(64) });
    assert.equal(refused.ok, false);
    assert.equal(fingerprint(directory), before);
    const matched = await timeStudioToNarration(root, 'cut', { scenes });
    assert.equal(matched.ok, true, JSON.stringify(matched.ok ? null : matched.errors));
    const saved = JSON.parse(readFileSync(join(directory, 'project.json'), 'utf8'));
    assert.equal(saved.scenes[1].transitionIn, 'wipe');
    assert.equal(saved.scenes[1].cueTicks, 580);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a cut cannot move a scene beyond the word tolerance', () => {
  const words = [
    { text: 'First', startTicks: 0, endTicks: 100 }, { text: 'scene', startTicks: 100, endTicks: 200 },
    { text: 'ends', startTicks: 200, endTicks: 891 }, { text: 'Next', startTicks: 810, endTicks: 910 },
    { text: 'scene', startTicks: 910, endTicks: 1010 }, { text: 'starts', startTicks: 1010, endTicks: 1110 },
  ];
  const result = proposeTimings({ plan: /** @type {any} */ ({ id: 'test', scenes: scenes.map((s) => ({ id: s.sceneId, phrase: s.phrase })) }),
    words, scenes: scenes.map((s) => ({ id: s.sceneId, layers: [] })), cutSceneIds: new Set(['scn_next']) });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.errors[0].code, 'cue.no-word-gap');
});

test('cut anchors accept exactly 60 ticks of lateness and refuse 61 without saving', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-cut-tolerance-'));
  try {
    for (const [lateness, accepted] of [[60, true], [61, false]]) {
      const dir = join(root, String(lateness));
      const { directory } = makeFixture(dir, 300, 1060 - lateness);
      const before = fingerprint(directory);
      const session = new ProjectSession();
      assert.equal(session.open(directory).ok, true);
      assert.equal(session.setSceneTransition('scn_next', 'cut').ok, true);
      assert.equal(session.setSceneCue('scn_next', 1060).ok, true);
      const anchor = session.setObjectAnchor('scn_next', 'lyr_b', 3);
      assert.equal(anchor.ok, accepted);
      if (!anchor.ok) assert.equal(anchor.errors[0].code, 'anchor.before-cue');
      assert.equal(fingerprint(directory), before);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a changed project invalidates the reviewed cut proposal without a write', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-cut-stale-'));
  try {
    const { directory } = makeFixture(root, 805, 810);
    const offer = await timeStudioToNarration(root, 'cut', { scenes });
    assert.equal(offer.ok, false);
    if (offer.ok) return;
    assert.ok(offer.cutProposalId);
    const edit = new ProjectSession();
    assert.equal(edit.open(directory).ok, true);
    assert.equal(edit.setSceneHold('scn_wait', 20).ok, true);
    assert.equal(edit.save(directory).ok, true);
    const before = fingerprint(directory);
    const stale = await timeStudioToNarration(root, 'cut', { scenes, cutSceneIds: ['scn_next'], cutProposalId: offer.cutProposalId });
    assert.equal(stale.ok, false);
    if (!stale.ok) {
      assert.equal(stale.errors[0].code, 'transition.not-available');
      assert.notEqual(stale.cutProposalId, offer.cutProposalId);
    }
    assert.equal(fingerprint(directory), before);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a successful wipe match with a hidden layer retains the existing timing', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-wipe-baseline-'));
  try {
    const a = objectsScene(join(root, 'a'), [{ id: 'lyr_a', name: 'A', ticks: 80 }]);
    const b = objectsScene(join(root, 'b'), [{ id: 'lyr_hidden', name: 'Hidden', ticks: 300 },
      { id: 'lyr_b', name: 'B', ticks: 80 }], { sceneId: 'scn_next', name: 'Next' });
    const words = ['First', 'scene', 'ends', 'Next', 'scene', 'starts'].map((text, i) => ({
      text, startTicks: [0, 100, 200, 1000, 1100, 1200][i],
    }));
    const session = sessionWithWords(root, words, [{ scene: a }, { scene: b }]);
    assert.equal(session.setLayerHidden('scn_next', 'lyr_hidden', true).ok, true);
    const result = await applyTimeToNarration(session, {
      plan: /** @type {any} */ ({ id: 'test', scenes: scenes.map((s) => ({ id: s.sceneId, phrase: s.phrase })) }),
      projectSceneId: (id) => id,
    });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
    const timing = session.project?.scenes.map((entry) => ({ cue: entry.cueTicks, hold: entry.holdTicks,
      timing: entry.timing, cues: entry.objectCues }));
    assert.deepEqual(timing?.map((entry) => entry.cue), [0, 580]);
    // The baseline digest was measured on the preceding main revision.
    assert.equal(createHash('sha256').update(JSON.stringify(timing)).digest('hex'),
      '4f0cc46a0b170609ee95a5d63e9def05579a64e9aa55b77677e227c146052dbd');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('an archived project opens with wipes and leaves its files unchanged', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-cut-migrate-'));
  try {
    const { directory } = makeFixture(root, 300, 1000);
    const path = join(directory, 'project.json');
    const archived = JSON.parse(readFileSync(path, 'utf8'));
    archived.schemaVersion = 10;
    for (const entry of archived.scenes) delete entry.transitionIn;
    writeFileSync(path, JSON.stringify(archived));
    const before = fingerprint(directory);
    const session = new ProjectSession();
    assert.equal(session.open(directory).ok, true);
    assert.deepEqual(session.project?.scenes.map((entry) => entry.transitionIn), ['wipe', 'wipe']);
    assert.equal(fingerprint(directory), before);
    const invalid = structuredClone(archived);
    invalid.schemaVersion = 11;
    invalid.scenes[0].transitionIn = 'fade';
    invalid.scenes[1].transitionIn = 'wipe';
    assert.ok(validateProjectDocument(invalid).some((error) => error.code === 'transition.invalid'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

/** @param {import('../scene/import-prepared-scene.js').Scene} scene */
function approve(scene) {
  return { status: /** @type {const} */ ('approved'), sceneId: scene.id,
    sourceSha256: createHash('sha256').update('synthetic').digest('hex'),
    paths: scene.paths.map((path) => ({ ...path, points: path.points.map((point) => /** @type {[number, number]} */ ([...point])) })),
    drawOrder: [...scene.drawOrder], reviewedRegions: [], revision: 1 };
}

test('saved cuts and wipes use the same pixels in project preview and frozen export', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-cut-render-'));
  try {
    const a = objectsScene(join(root, 'a'), [{ id: 'lyr_a', name: 'A', ticks: 200 }], { sceneId: 'scn_a', name: 'A' });
    const b = objectsScene(join(root, 'b'), [{ id: 'lyr_b', name: 'B', ticks: 300 }], { sceneId: 'scn_b', name: 'B' });
    for (const [scene, color] of /** @type {const} */ ([[a, [180, 20, 20, 255]], [b, [20, 20, 180, 255]]])) {
      const { width, height } = scene.canvas;
      const pixels = new Uint8Array(width * height * 4);
      for (let i = 0; i < pixels.length; i += 4) pixels.set(color, i);
      writeFileSync(join(scene.source.directory, scene.layers[0].file), encodePng(pixels, width, height));
    }
    const session = new ProjectSession();
    assert.equal(session.create('prj_render', 'Render', [{ scene: a, approval: approve(a) }, { scene: b, approval: approve(b) }]).ok, true);
    assert.equal(session.setSceneCue('scn_b', 1000).ok, true);
    const directory = join(root, 'project');
    const hashes = [];
    for (const transition of /** @type {const} */ (['wipe', 'cut'])) {
      assert.equal(session.setSceneTransition('scn_b', transition).ok, true);
      assert.equal(session.save(directory).ok, true);
      const frozen = session.freeze('render_' + transition, { penManifest: null });
      assert.equal(frozen.ok, true, JSON.stringify(frozen.ok ? null : frozen.errors));
      if (!frozen.ok || !session.project) return;
      const reopened = loadRenderSnapshot(join(directory, 'renders', 'render_' + transition));
      assert.equal(reopened.ok, true);
      if (!reopened.ok) return;
      assert.equal(reopened.snapshot.scenes[1].transitionIn, transition);
      const frame = 52;
      const preview = renderStudioPreviewFrame(session.project, frame, { omitPen: true });
      assert.equal(preview.ok, true);
      if (!preview.ok) return;
      const exported = composeExportFrame(reopened.snapshot, frame);
      const hash = rawFrameSha256(exported.source);
      assert.equal(preview.sha256, hash);
      if (transition === 'wipe') {
        assert.deepEqual(Array.from(preview.data.slice(0, 4)), [20, 20, 180, 255], 'the left edge shows the incoming scene');
        const right = (preview.width - 1) * 4;
        assert.deepEqual(Array.from(preview.data.slice(right, right + 4)), [180, 20, 20, 255], 'the right edge retains the outgoing scene');
      } else {
        const incoming = renderStudioPreviewFrame(session.project, frame, { omitPen: true, sceneId: 'scn_b' });
        assert.equal(incoming.ok, true);
        assert.equal(preview.sha256, incoming.sha256, 'a cut immediately shows the incoming scene');
      }
      hashes.push(hash);
      if (transition === 'wipe') {
        const old = structuredClone(reopened.snapshot.document);
        /** @type {any} */ (old).schemaVersion = 4;
        for (const scene of old.scenes) delete /** @type {any} */ (scene).transitionIn;
        for (const scene of old.inputIdentities.scenes) delete /** @type {any} */ (scene).transitionIn;
        const snapshotPath = join(directory, 'renders', 'render_wipe', 'snapshot.json');
        writeFileSync(snapshotPath, JSON.stringify(old));
        const archived = loadRenderSnapshot(join(directory, 'renders', 'render_wipe'));
        assert.equal(archived.ok, true, JSON.stringify(archived.ok ? null : archived.errors));
        if (archived.ok) {
          assert.equal(archived.snapshot.scenes[1].transitionIn, 'wipe');
          assert.equal(rawFrameSha256(composeExportFrame(archived.snapshot, frame).source), hash);
        }
      }
    }
    assert.notEqual(hashes[0], hashes[1], 'A cut must skip the wipe at the same frame');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('cached wipe pictures depend on the outgoing scene only during the transition', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-wipe-cache-'));
  const cache = new PreviewPreparationCache();
  try {
    const a = objectsScene(join(root, 'a'), [{ id: 'lyr_a', name: 'A', ticks: 200 }], { sceneId: 'scn_a', name: 'A' });
    const b = objectsScene(join(root, 'b'), [{ id: 'lyr_b', name: 'B', ticks: 300 }], { sceneId: 'scn_b', name: 'B' });
    for (const [scene, color] of /** @type {const} */ ([[a, [180, 20, 20, 255]], [b, [20, 20, 180, 255]]])) {
      const { width, height } = scene.canvas;
      const pixels = new Uint8Array(width * height * 4);
      for (let i = 0; i < pixels.length; i += 4) pixels.set(color, i);
      writeFileSync(join(scene.source.directory, scene.layers[0].file), encodePng(pixels, width, height));
    }
    const session = new ProjectSession();
    assert.equal(session.create('prj_cache', 'Cache', [{ scene: a, approval: approve(a) }, { scene: b, approval: approve(b) }]).ok, true);
    assert.equal(session.setSceneCue('scn_b', 1000).ok, true);
    const before = session.project;
    assert.ok(before);
    for (const frame of [52, 65]) {
      const encoded = encodeStudioPreviewFrame(before, frame, 'png');
      assert.equal(encoded.ok, true);
      if (!encoded.ok) return;
      cache.store('cache', before, frame, encoded.body);
    }
    assert.equal(session.setLayerHidden('scn_a', 'lyr_a', true).ok, true);
    const after = session.project;
    assert.ok(after);
    const direct = encodeStudioPreviewFrame(after, 52, 'png');
    assert.equal(direct.ok, true);
    if (!direct.ok) return;
    assert.notDeepEqual(direct.body, cache.read('cache', before, 52), 'the outgoing picture changed');
    assert.equal(cache.status('cache', after).ready, 1, 'only the non-wipe frame remains ready');
    assert.equal(cache.read('cache', after, 52), null, 'the stale wipe must be rendered again');
    assert.ok(cache.read('cache', after, 65), 'the incoming picture after the wipe is still reusable');
    cache.store('cache', after, 52, direct.body);
    assert.deepEqual(cache.read('cache', after, 52), direct.body);
    assert.equal(session.setSceneTransition('scn_b', 'cut').ok, true);
    const cut = session.project;
    assert.ok(cut);
    const cutFrame = encodeStudioPreviewFrame(cut, 52, 'png');
    assert.equal(cutFrame.ok, true);
    if (!cutFrame.ok) return;
    cache.store('cache', cut, 52, cutFrame.body);
    assert.equal(session.setLayerHidden('scn_a', 'lyr_a', false).ok, true);
    assert.ok(session.project);
    assert.deepEqual(cache.read('cache', session.project, 52), cutFrame.body, 'a cut does not depend on the outgoing picture');
  } finally { cache.close(); rmSync(root, { recursive: true, force: true }); }
});
