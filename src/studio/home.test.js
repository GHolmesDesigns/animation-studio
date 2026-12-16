// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSession, preflightFreeze } from '../project/index.js';
import { objectsScene, sessionWithWords } from '../project/testing/pen-wait-scenes.js';
import { homeProjectState, homeProjectExports } from './home.js';
import { createStudioServer } from './http.js';

test('home distinguishes missing narration, unmatched phrases and a matched saved project', () => {
  const root = mkdtempSync(join(tmpdir(), 'home-state-'));
  try {
    const scene = objectsScene(root, [{ id: 'lyr_mark', name: 'Mark', ticks: 300 }]);
    const blank = new ProjectSession();
    assert.equal(blank.create('blank', 'Blank', [{ scene }]).ok, true);
    assert.equal(homeProjectState(blank.project), 'Needs narration');
    const session = sessionWithWords(join(root, 'audio'), [
      { text: 'one', startTicks: 0 }, { text: 'two', startTicks: 600 }, { text: 'three', startTicks: 1200 },
    ], [{ scene }]);
    assert.equal(homeProjectState(session.project), 'Needs matching');
    assert.equal(session.setScenePhrase(scene.id, 'one two three').ok, true);
    assert.equal(homeProjectState(session.project), 'Needs matching');
    assert.equal(session.setObjectAnchor(scene.id, 'lyr_mark', 0, { picked: true }).ok, true);
    const dir = join(root, 'projects', 'cut');
    assert.equal(session.save(dir).ok, true);
    const pending = new ProjectSession();
    assert.equal(pending.open(dir).ok, true);
    assert.equal(preflightFreeze(pending.project).some((error) => error.code === 'snapshot.unapproved'), true);
    assert.equal(homeProjectState(pending.project), 'Needs approval');
    const approval = { status: /** @type {const} */ ('approved'), sceneId: scene.id, sourceSha256: 'a'.repeat(64),
      paths: scene.paths, drawOrder: [...scene.drawOrder], reviewedRegions: [], revision: 1 };
    assert.equal(session.revise(scene.id, scene, approval).ok, true);
    assert.equal(homeProjectState(session.project), 'Ready to export');
    const partlyMatched = structuredClone(session.project);
    partlyMatched.scenes[0].objectCues[0].anchor = null;
    assert.equal(homeProjectState(partlyMatched), 'Needs matching');
    const untimed = structuredClone(session.project);
    untimed.scenes[0].phrase = null;
    untimed.scenes[0].scene.paths = [];
    untimed.scenes[0].objectCues = [];
    assert.equal(homeProjectState(untimed), 'Needs matching');
    assert.equal(session.save(dir).ok, true);
    assert.deepEqual(preflightFreeze(session.project), []);
    assert.equal(session.freeze('approved_cut').ok, true);
    const reopened = new ProjectSession();
    assert.equal(reopened.open(dir).ok, true);
    assert.equal(homeProjectState(reopened.project), 'Ready to export');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('home lists completed exports and serves pictures without changing projects or blocking other cards', async () => {
  const root = mkdtempSync(join(tmpdir(), 'home-list-'));
  const projects = join(root, 'projects');
  const dir = join(projects, 'cut');
  let studio;
  try {
    const scene = objectsScene(root, [{ id: 'lyr_mark', name: 'Mark', ticks: 300 }]);
    const session = new ProjectSession();
    const approval = { status: /** @type {const} */ ('approved'), sceneId: scene.id, sourceSha256: 'a'.repeat(64),
      paths: scene.paths, drawOrder: [...scene.drawOrder], reviewedRegions: [], revision: 1 };
    assert.equal(session.create('prj_cut', 'Cut', [{ scene, approval }]).ok, true);
    assert.equal(session.save(dir).ok, true);
    const frozen = session.freeze('finished');
    assert.equal(frozen.ok, true, JSON.stringify(frozen.ok ? '' : frozen.errors));
    writeFileSync(join(dir, 'renders', 'finished', 'export.mp4'), Buffer.from('synthetic video bytes'));
    mkdirSync(join(dir, 'renders', 'incomplete'));
    writeFileSync(join(dir, 'renders', 'incomplete', 'export.mp4'), Buffer.from('incomplete'));
    mkdirSync(join(projects, 'broken'));
    const videoRows = homeProjectExports(dir, 'cut', 'prj_cut');
    assert.equal(videoRows.length, 1);
    assert.equal(videoRows[0].sizeBytes, 21);
    assert.equal(videoRows[0].name, 'Cut');
    const before = readFileSync(join(dir, 'project.json'));
    const date = new Date('2026-01-01T00:00:00Z');
    utimesSync(join(dir, 'project.json'), date, date);
    studio = createStudioServer({ projectsDir: projects, proposalsDir: join(root, 'proposals'), port: 0 });
    const { port } = await studio.listen({ port: 0 });
    const base = 'http://127.0.0.1:' + port;
    const list = await (await fetch(base + '/api/projects')).json();
    assert.equal(list.projects.length, 2);
    assert.equal(list.projects[0].folderId, 'cut');
    assert.equal(list.projects[0].durationTicks > 0, true);
    assert.equal(list.projects[1].error.code, 'project.missing');
    const picture = await fetch(base + '/api/projects/cut/thumbnail');
    assert.equal(picture.status, 200);
    assert.equal(picture.headers.get('content-type'), 'image/png');
    assert.equal(Buffer.from(await picture.arrayBuffer()).subarray(1, 4).toString(), 'PNG');
    assert.equal((await fetch(base + '/api/projects/broken/thumbnail')).status, 404);
    const exports = await (await fetch(base + '/api/recent-exports')).json();
    assert.equal(exports.exports.length, 1);
    assert.equal(exports.exports[0].folderId, 'cut');
    assert.deepEqual(readFileSync(join(dir, 'project.json')), before);
  } finally {
    if (studio) await studio.close();
    rmSync(root, { recursive: true, force: true });
  }
});
