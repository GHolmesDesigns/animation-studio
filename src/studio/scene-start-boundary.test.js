// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { objectsScene, sessionWithWords } from '../project/testing/pen-wait-scenes.js';
import { ProjectSession } from '../project/session.js';
import { penStrokes } from '../scene/pen.js';
import { applyTimeToNarration } from '../production/time-to-narration.js';
import { createStudioServer } from './http.js';
import { applyStudioProjectEdit, clearStudioProjectCache } from './projects.js';
import { HISTORY_KEEP_TICKS } from './history.js';
import { timeStudioToNarration } from './time-to-narration.js';
import { sceneWordOverlaps } from '../../studio/timeline-audio.js';

/** Hash every file, including history, so opening or refusing cannot hide a write.
 * @param {string} root */
function fingerprint(root) {
  const hash = createHash('sha256');
  /** @param {string} dir */
  function visit(dir) {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) visit(path);
      else {
        hash.update(relative(root, path));
        hash.update('\\0');
        hash.update(readFileSync(path));
        hash.update('\\0');
      }
    }
  }
  visit(root);
  return hash.digest('hex');
}

/** @param {string} root @param {number} previousEnd @param {number} nextStart @param {boolean} [laterAnchor] @param {boolean} [pathless] @param {boolean} [hidden] @param {boolean} [wipe] */
function fixture(root, previousEnd, nextStart, laterAnchor = false, pathless = false, hidden = false, wipe = false) {
  const first = objectsScene(join(root, 'first'), [{ id: 'lyr_a', name: 'A', ticks: 40 }]);
  const second = objectsScene(join(root, 'second'), [{ id: 'lyr_b', name: 'B', ticks: 40 }], { sceneId: 'scn_next', name: 'Next' });
  const words = [
    { text: 'First', startTicks: 0, endTicks: 100 },
    { text: 'scene', startTicks: 100, endTicks: 200 },
    { text: 'ends', startTicks: 200, endTicks: previousEnd },
    { text: 'Next', startTicks: nextStart, endTicks: nextStart + 100 },
    { text: 'scene', startTicks: nextStart + 100, endTicks: nextStart + 200 },
    { text: 'starts', startTicks: nextStart + 200, endTicks: nextStart + 300 },
  ];
  const next = pathless ? { ...second, paths: [], drawOrder: [] } : second;
  const session = sessionWithWords(root, words, [{ scene: first }, { scene: next }]);
  assert.ok(session.project?.narration);
  const path = join(root, 'timed-words.json');
  writeFileSync(path, JSON.stringify({
    narrationSha256: session.project.narration.sha256, engine: 'fixture', model: 'synthetic',
    words: words.map((word) => ({ text: word.text, startSeconds: word.startTicks / 600, endSeconds: word.endTicks / 600 })),
  }));
  assert.equal(session.importNarrationWords(path).ok, true);
  assert.equal(session.setSceneCue('scn_next', laterAnchor ? 600 : 1000).ok, true);
  if (pathless) {
    assert.equal(session.setSceneHold('scn_next', 1000).ok, true);
    assert.equal(session.setObjectVisibleFrom('scn_next', 'lyr_b', 40).ok, true);
  }
  if (laterAnchor) assert.equal(session.setObjectAnchor('scn_next', 'lyr_b', 5, { picked: true }).ok, true);
  if (hidden) assert.equal(session.setLayerHidden('scn_next', 'lyr_b', true).ok, true);
  if (wipe) assert.equal(session.setObjectReveal('scn_next', 'lyr_b', { mode: 'wipe', direction: 'left-to-right' }).ok, true);
  const directory = join(root, 'cut');
  assert.equal(session.save(directory).ok, true);
  return { words, directory };
}

const scenes = [
  { sceneId: 'scn_wait', phrase: 'First scene ends' },
  { sceneId: 'scn_next', phrase: 'Next scene starts' },
];

test('matching a short gap keeps each previous word before the saved scene start', async () => {
  const root = mkdtempSync(join(tmpdir(), 'scene-start-match-'));
  try {
    const { words, directory } = fixture(root, 600, 810, true);
    const check = new ProjectSession();
    assert.equal(check.open(directory).ok, true);
    assert.equal(check.project?.scenes[1].objectCues.find((cue) => cue.layerId === 'lyr_b')?.anchorPicked, true);
    assert.equal(check.project?.scenes[1].objectCues.find((cue) => cue.layerId === 'lyr_b')?.anchor?.wordIndex, 5);
    const result = await timeStudioToNarration(root, 'cut', { scenes });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
    if (!result.ok) return;
    const saved = JSON.parse(readFileSync(join(directory, 'project.json'), 'utf8'));
    assert.equal(saved.scenes[1].cueTicks, 600);
    const reopened = new ProjectSession();
    assert.equal(reopened.open(directory).ok, true);
    const second = reopened.project?.scenes[1];
    assert.ok(second);
    const firstStroke = second.cueTicks + Math.min(...penStrokes(second.timeline).map((stroke) => stroke.startTicks));
    const errorTicks = firstStroke - words[5].startTicks;
    assert.ok(Math.abs(errorTicks) <= 60, 'First stroke differs from its word by ' + errorTicks + ' ticks');
    assert.equal(errorTicks, 20);
    assert.deepEqual(saved.narration.words.map((word) => word.endTicks), words.map((word) => word.endTicks));
    for (let i = 1; i < result.proposal.scenes.length; i += 1) {
      const opening = result.proposal.scenes[i].openingWord;
      assert.ok(opening);
      assert.ok(words.slice(0, opening.index).every((word) => word.endTicks <= saved.scenes[i].cueTicks));
    }
  } finally {
    clearStudioProjectCache();
    rmSync(root, { recursive: true, force: true });
  }
});

test('a short gap refuses an opening-word drawing that cannot clear the wipe and lift', async () => {
  const root = mkdtempSync(join(tmpdir(), 'scene-start-wipe-'));
  try {
    const { directory } = fixture(root, 600, 810);
    const before = fingerprint(directory);
    const result = await timeStudioToNarration(root, 'cut', { scenes });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.errors[0].code, 'cue.drawing-no-gap');
    assert.match(result.errors[0].message, /Next.*gap.*0\.350 s.*0\.10 s/);
    assert.equal(fingerprint(directory), before);
    const session = new ProjectSession();
    assert.equal(session.open(directory).ok, true);
    const beforeSession = JSON.stringify(session.project);
    const timed = await applyTimeToNarration(session, {
      plan: /** @type {any} */ ({ id: 'test', scenes: scenes.map((scene) => ({ id: scene.sceneId, phrase: scene.phrase })) }),
      projectSceneId: (id) => id, projectDir: directory,
    });
    assert.equal(timed.ok, false);
    assert.equal(JSON.stringify(session.project), beforeSession);
    assert.equal(fingerprint(directory), before);
  } finally {
    clearStudioProjectCache();
    rmSync(root, { recursive: true, force: true });
  }
});

test('a gap without an available frame refuses and leaves the saved project and history untouched', async () => {
  const root = mkdtempSync(join(tmpdir(), 'scene-start-refuse-'));
  try {
    const { directory } = fixture(root, 605, 610);
    const before = fingerprint(directory);
    const result = await timeStudioToNarration(root, 'cut', { scenes });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.errors[0].message, /Next.*gap.*0\.008 s/);
    assert.equal(fingerprint(directory), before);
  } finally {
    clearStudioProjectCache();
    rmSync(root, { recursive: true, force: true });
  }
});

test('opening an existing overlapping scene marks Voice and leaves even old history untouched', async () => {
  const root = mkdtempSync(join(tmpdir(), 'scene-start-open-'));
  let studio;
  try {
    const { directory } = fixture(root, 600, 810);
    const edit = applyStudioProjectEdit(root, 'cut', (session) => session.setSceneCue('scn_next', 400),
      { label: 'Move scene', nowTicks: 0 });
    assert.equal(edit.ok, true);
    const before = fingerprint(directory);
    studio = createStudioServer({ host: '127.0.0.1', port: 0, projectsDir: root, nowTicks: () => HISTORY_KEEP_TICKS + 1 });
    const { port } = await studio.listen({ port: 0 });
    const response = await fetch('http://127.0.0.1:' + port + '/api/projects/cut');
    assert.equal(response.status, 200);
    const { project } = await response.json();
    const history = await fetch('http://127.0.0.1:' + port + '/api/projects/cut/history');
    assert.equal(history.status, 200);
    assert.equal((await history.json()).undoCount, 0);
    assert.deepEqual(sceneWordOverlaps(project.narration.words, project.scenes), [
      { sceneId: 'scn_next', sceneName: 'Next', ticks: 400, word: 'ends' },
    ]);
    assert.equal(fingerprint(directory), before);
  } finally {
    if (studio) await studio.close();
    clearStudioProjectCache();
    rmSync(root, { recursive: true, force: true });
  }
});

test('matching a zero-lead scene clears an old hold on a pathless layer', async () => {
  const root = mkdtempSync(join(tmpdir(), 'scene-start-hold-'));
  try {
    const { directory } = fixture(root, 600, 600, false, true);
    const before = new ProjectSession();
    assert.equal(before.open(directory).ok, true);
    assert.equal(before.project?.scenes[1].objectCues.find((cue) => cue.layerId === 'lyr_b')?.visibleFromTicks, 40);
    const result = await timeStudioToNarration(root, 'cut', { scenes });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
    const after = new ProjectSession();
    assert.equal(after.open(directory).ok, true);
    assert.equal(after.project?.scenes[1].cueTicks, 600);
    assert.equal(after.project?.scenes[1].objectCues.find((cue) => cue.layerId === 'lyr_b')?.visibleFromTicks ?? null, null);
  } finally {
    clearStudioProjectCache();
    rmSync(root, { recursive: true, force: true });
  }
});

test('a hidden pen path does not prevent matching a short gap', async () => {
  const root = mkdtempSync(join(tmpdir(), 'scene-start-hidden-'));
  try {
    const { directory } = fixture(root, 600, 810, false, false, true);
    const before = new ProjectSession();
    assert.equal(before.open(directory).ok, true);
    assert.ok(before.project?.scenes[1].scene.layers.find((layer) => layer.id === 'lyr_b')?.hidden);
    assert.equal(penStrokes(/** @type {NonNullable<typeof before.project>} */ (before.project).scenes[1].timeline).length, 0);
    const result = await timeStudioToNarration(root, 'cut', { scenes });
    assert.equal(result.ok, true, JSON.stringify(result.ok ? null : result.errors));
    const after = new ProjectSession();
    assert.equal(after.open(directory).ok, true);
    assert.equal(after.project?.scenes[1].cueTicks, 600);
    assert.ok(after.project?.scenes[1].scene.layers.find((layer) => layer.id === 'lyr_b')?.hidden);
  } finally {
    clearStudioProjectCache();
    rmSync(root, { recursive: true, force: true });
  }
});

test('switching a wipe back to draw cannot bypass the short-gap pen check', async () => {
  const root = mkdtempSync(join(tmpdir(), 'scene-start-wipe-draw-'));
  try {
    const { directory } = fixture(root, 600, 810, false, false, false, true);
    const session = new ProjectSession();
    assert.equal(session.open(directory).ok, true);
    assert.ok(session.project);
    assert.equal(penStrokes(session.project.scenes[1].timeline).length, 0);
    const before = JSON.stringify(session.project);
    const files = fingerprint(directory);
    const result = await applyTimeToNarration(session, {
      plan: /** @type {any} */ ({ id: 'test', scenes: [
        { id: 'scn_wait', phrase: 'First scene ends' },
        { id: 'scn_next', phrase: 'Next scene starts', objects: { B: { reveal: { mode: 'draw' } } } },
      ] }),
      projectSceneId: (id) => id, projectDir: directory,
    });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.errors[0].code, 'cue.drawing-no-gap');
    assert.equal(JSON.stringify(session.project), before);
    assert.equal(fingerprint(directory), files);
  } finally {
    clearStudioProjectCache();
    rmSync(root, { recursive: true, force: true });
  }
});
