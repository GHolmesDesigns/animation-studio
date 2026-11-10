import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildPcmWav, frameState, mixPlan, objectPathIds, resolveTimeline, TICKS_PER_FRAME,
} from '../scene/index.js';
import {
  ProjectPreview, ProjectSession, absoluteFrameFromTicks, absoluteObjectFrame,
  createProject, importNarration, loadProject, narrationOverrun, remasterScene,
  saveProject, setObjectCue, setSceneCue, setSceneHold, videoDurationTicks,
} from './index.js';
import { importPreparedScene } from '../scene/import-prepared-scene.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const ARCHIVED_V1 = join(ROOT, 'fixtures', 'archived-projects', 'v1');
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

/** @returns {import('./io.js').Project} */
function singleSceneProject() {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  const scene = remasterScene(imported.scene, 'scn_intro', 'Intro');
  const created = createProject('prj_cues', 'Cue pilot', [{ scene }]);
  assert.equal(created.ok, true, JSON.stringify(created.errors));
  return created.project;
}

/** Write a temp WAV and return its path. */
function writeWav(dir, durationTicks, name = 'vo.wav') {
  const path = join(dir, name);
  writeFileSync(path, buildPcmWav({ durationTicks, sampleRate: 44100, channels: 1 }));
  return path;
}

test('moving an object cue changes absolute frames by exactly one frame and leaves other objects put', () => {
  const project = singleSceneProject();
  const scene = project.scenes[0].scene;
  const before = new Map(
    project.scenes[0].timing.strokes.map((s) => [s.pathId, { start: s.startTicks, end: s.endTicks }]),
  );
  const cardsPaths = new Set(objectPathIds(scene, 'lyr_cards'));
  const deskStart = before.get(objectPathIds(scene, 'lyr_desk')[0])?.start;
  const laptopStart = before.get(objectPathIds(scene, 'lyr_laptop')[0])?.start;
  assert.ok(deskStart !== undefined && laptopStart !== undefined);

  const cardsCue = project.scenes[0].objectCues.find((c) => c.layerId === 'lyr_cards');
  assert.ok(cardsCue);
  const moved = setObjectCue(project, 'scn_intro', 'lyr_cards', cardsCue.cueTicks + TICKS_PER_FRAME);
  assert.equal(moved.ok, true, JSON.stringify(moved.errors));

  const afterCards = moved.project.scenes[0].objectCues.find((c) => c.layerId === 'lyr_cards');
  assert.ok(afterCards);
  assert.equal(afterCards.cueTicks, cardsCue.cueTicks + TICKS_PER_FRAME);
  assert.equal(
    absoluteObjectFrame(moved.project.scenes[0].cueTicks, afterCards.cueTicks),
    absoluteObjectFrame(project.scenes[0].cueTicks, cardsCue.cueTicks) + 1,
  );

  for (const stroke of moved.project.scenes[0].timing.strokes) {
    const prev = before.get(stroke.pathId);
    assert.ok(prev);
    if (cardsPaths.has(stroke.pathId)) {
      assert.equal(stroke.startTicks, prev.start + TICKS_PER_FRAME);
      assert.equal(stroke.endTicks, prev.end + TICKS_PER_FRAME);
    } else {
      assert.equal(stroke.startTicks, prev.start);
      assert.equal(stroke.endTicks, prev.end);
    }
  }
  assert.equal(
    moved.project.scenes[0].timing.strokes.find((s) => s.pathId === objectPathIds(scene, 'lyr_desk')[0])?.startTicks,
    deskStart,
  );
  assert.equal(
    moved.project.scenes[0].timing.strokes.find((s) => s.pathId === objectPathIds(scene, 'lyr_laptop')[0])?.startTicks,
    laptopStart,
  );
});

test('a one-frame hold and scene cue survive save, close and reopen with the narration reference', () => {
  const dir = mkdtempSync(join(tmpdir(), 'narr-'));
  try {
    const session = new ProjectSession();
    assert.equal(session.create('prj_cues', 'Cue pilot', [{
      scene: singleSceneProject().scenes[0].scene,
    }]).ok, true);

    const wavPath = writeWav(dir, 400 * TICKS_PER_FRAME);
    const sourceBytes = readFileSync(wavPath);
    const sourceSha = createHash('sha256').update(sourceBytes).digest('hex');

    const imported = session.importNarration(wavPath);
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    assert.ok(session.project?.narration);
    assert.equal(session.project.narration.sha256, sourceSha);

    assert.equal(session.setSceneCue('scn_intro', 396 * TICKS_PER_FRAME).ok, true);
    assert.equal(session.setSceneHold('scn_intro', TICKS_PER_FRAME).ok, true);
    assert.ok(session.project);
    const cards = session.project.scenes[0].objectCues.find((c) => c.layerId === 'lyr_cards');
    assert.ok(cards);
    assert.equal(session.setObjectCue('scn_intro', 'lyr_cards', cards.cueTicks + TICKS_PER_FRAME).ok, true);
    assert.ok(session.project);

    const before = {
      cueTicks: session.project.scenes[0].cueTicks,
      holdTicks: session.project.scenes[0].holdTicks,
      objectCues: session.project.scenes[0].objectCues.map((c) => ({ ...c })),
      timing: session.project.scenes[0].timing,
      narration: { ...session.project.narration },
      durationTicks: session.project.scenes[0].timing.durationTicks,
    };
    assert.equal(before.holdTicks, TICKS_PER_FRAME);
    assert.equal(
      before.durationTicks,
      Math.max(...before.timing.strokes.map((s) => s.endTicks)) + TICKS_PER_FRAME,
    );

    const saved = session.save(dir);
    assert.equal(saved.ok, true, JSON.stringify(saved.errors));
    session.close();
    const reopened = session.open(dir);
    assert.equal(reopened.ok, true, JSON.stringify(reopened.errors));
    assert.ok(session.project);
    assert.equal(session.project.scenes[0].cueTicks, before.cueTicks);
    assert.equal(session.project.scenes[0].holdTicks, before.holdTicks);
    assert.deepEqual(session.project.scenes[0].objectCues, before.objectCues);
    assert.deepEqual(session.project.scenes[0].timing, before.timing);
    assert.equal(session.project.narration?.file, before.narration.file);
    assert.equal(session.project.narration?.sha256, sourceSha);
    assert.deepEqual(readFileSync(join(dir, ...before.narration.file.split('/'))), sourceBytes);
    assert.equal(absoluteFrameFromTicks(session.project.scenes[0].cueTicks), 396);
  } finally {
    cleanup(dir);
  }
});

test('moving a cue leaves the source WAV bytes unchanged and reports a narration overrun', () => {
  const dir = mkdtempSync(join(tmpdir(), 'narr-over-'));
  try {
    let project = singleSceneProject();
    // Short video, long narration.
    const wavPath = writeWav(dir, (videoDurationTicks(project) / TICKS_PER_FRAME + 30) * TICKS_PER_FRAME);
    const beforeBytes = readFileSync(wavPath);
    const imported = importNarration(project, wavPath);
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    project = imported.project;
    assert.ok(imported.overrun);
    assert.equal(imported.overrun.code, 'narration.overrun');
    assert.ok(imported.overrun.narrationTicks > imported.overrun.videoTicks);

    const cards = project.scenes[0].objectCues.find((c) => c.layerId === 'lyr_cards');
    assert.ok(cards);
    const moved = setObjectCue(project, 'scn_intro', 'lyr_cards', cards.cueTicks + 40);
    assert.equal(moved.ok, true);
    assert.deepEqual(moved.project.narrationBytes, beforeBytes);
    assert.equal(moved.project.narration?.sha256, createHash('sha256').update(beforeBytes).digest('hex'));

    const saved = saveProject(dir, moved.project);
    assert.equal(saved.ok, true, JSON.stringify(saved.errors));
    assert.deepEqual(
      readFileSync(join(dir, .../** @type {string} */ (moved.project.narration?.file).split('/'))),
      beforeBytes,
    );
    assert.ok(narrationOverrun(saved.project));
  } finally {
    cleanup(dir);
  }
});

test('unsupported narration is refused and does not replace the open project', () => {
  const dir = mkdtempSync(join(tmpdir(), 'narr-bad-'));
  try {
    const session = new ProjectSession();
    assert.equal(session.create('prj_cues', 'Cue pilot', [{
      scene: remasterScene(importPreparedScene(FIXTURE).scene, 'scn_intro', 'Intro'),
    }]).ok, true);
    const open = session.project;
    assert.ok(open);

    const badPath = join(dir, 'voice.mp3');
    writeFileSync(badPath, Buffer.from('ID3not-a-wav'));
    const refused = session.importNarration(badPath);
    assert.equal(refused.ok, false);
    assert.ok(refused.errors.some((e) => e.code === 'narration.unsupported'));
    assert.equal(session.project, open);
    assert.equal(session.project.narration, null);
  } finally {
    cleanup(dir);
  }
});

test('seek to an authored cue matches stepping there and reports the synced audio sample', () => {
  const dir = mkdtempSync(join(tmpdir(), 'narr-seek-'));
  try {
    let project = singleSceneProject();
    const cued = setSceneCue(project, 'scn_intro', 10 * TICKS_PER_FRAME);
    assert.equal(cued.ok, true, JSON.stringify(cued.errors));
    project = cued.project;
    const wavPath = writeWav(dir, 500 * TICKS_PER_FRAME);
    const withAudio = importNarration(project, wavPath);
    assert.equal(withAudio.ok, true, JSON.stringify(withAudio.errors));
    project = withAudio.project;

    const cards = project.scenes[0].objectCues.find((c) => c.layerId === 'lyr_cards');
    assert.ok(cards);
    const targetFrame = cards.cueTicks / TICKS_PER_FRAME;

    const stepped = new ProjectPreview(project, 'scn_intro');
    stepped.seek(0);
    for (let i = 0; i < targetFrame; i += 1) stepped.step(1);
    const steppedView = stepped.view();

    const sought = new ProjectPreview(project, 'scn_intro');
    sought.seekObjectCue('lyr_cards');
    const soughtView = sought.view();

    assert.equal(soughtView.state, 'open');
    assert.equal(soughtView.frame, steppedView.frame);
    assert.equal(soughtView.ticks, steppedView.ticks);
    assert.equal(soughtView.projectTicks, steppedView.projectTicks);
    assert.equal(soughtView.audioSample, steppedView.audioSample);
    assert.deepEqual(soughtView.drawing, steppedView.drawing);
    assert.deepEqual(
      soughtView.drawing,
      frameState(project.scenes[0].timeline, targetFrame),
    );
    assert.equal(soughtView.sceneCueFrame, 10);
    assert.equal(
      soughtView.audioSample,
      Math.floor(((10 * TICKS_PER_FRAME) + cards.cueTicks) * 44100 / 600),
    );

    // mixPlan exposes the single voice clip without rewriting samples.
    const plan = mixPlan(project);
    assert.equal(plan.clips.length, 1);
    assert.equal(plan.clips[0].track, 'voice');
    assert.equal(plan.clips[0].durationTicks, project.narration?.durationTicks);
    assert.equal(plan.clips[0].gain, 1);
  } finally {
    cleanup(dir);
  }
});

test('pilot cue table converts to absolute frames, and archived v1 reopens with zero cues', () => {
  assert.equal(absoluteFrameFromTicks(0), 0);
  assert.equal(absoluteFrameFromTicks(396 * TICKS_PER_FRAME), 396);
  assert.equal(absoluteFrameFromTicks(690 * TICKS_PER_FRAME), 690);
  assert.equal(absoluteFrameFromTicks(735 * TICKS_PER_FRAME), 735);
  assert.equal(absoluteFrameFromTicks(986 * TICKS_PER_FRAME), 986);

  const archived = loadProject(ARCHIVED_V1);
  assert.equal(archived.ok, true, JSON.stringify(archived.errors));
  for (const entry of archived.project.scenes) {
    assert.equal(entry.cueTicks, 0);
    assert.equal(entry.holdTicks, 0);
    assert.deepEqual(
      entry.timing.strokes.map((s) => [s.pathId, s.startTicks, s.endTicks]),
      resolveTimeline(entry.scene).strokes.map((s) => [s.pathId, s.startTicks, s.endTicks]),
    );
  }
  assert.equal(archived.project.narration, null);
});

test('setSceneHold of one frame extends duration without moving stroke starts', () => {
  const project = singleSceneProject();
  const before = project.scenes[0].timing;
  const held = setSceneHold(project, 'scn_intro', TICKS_PER_FRAME);
  assert.equal(held.ok, true, JSON.stringify(held.errors));
  assert.equal(held.project.scenes[0].holdTicks, TICKS_PER_FRAME);
  assert.equal(held.project.scenes[0].timing.durationTicks, before.durationTicks + TICKS_PER_FRAME);
  assert.deepEqual(
    held.project.scenes[0].timing.strokes.map((s) => [s.pathId, s.startTicks, s.endTicks]),
    before.strokes.map((s) => [s.pathId, s.startTicks, s.endTicks]),
  );
});
