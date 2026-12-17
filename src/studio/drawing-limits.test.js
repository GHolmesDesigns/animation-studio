// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { denseScene } from '../project/testing/dense-scenes.js';
import { ProjectSession } from '../project/session.js';
import { createStudioServer } from './http.js';
import { clearStudioProjectCache } from './projects.js';
import { saveObjectTiming } from '../../studio/object-timing.js';
import { formatLength } from '../../studio/time.js';
import { sceneTimingView } from '../../studio/scene-timing.js';

test('shown drawing limits match saved boundaries and refusals leave history untouched', async () => {
  const root = mkdtempSync(join(tmpdir(), 'drawing-limits-'));
  const projects = join(root, 'projects');
  const directory = join(projects, 'cut');
  let studio;
  try {
    const scene = denseScene(root, [{ id: 'lyr_line', name: 'Line', lengths: Array(25).fill(100) }], 'scn_a');
    const session = new ProjectSession();
    assert.equal(session.create('prj_limits', 'Limits', [{ scene, holdTicks: 600 }]).ok, true);
    assert.equal(session.save(directory).ok, true);
    studio = createStudioServer({ host: '127.0.0.1', port: 0, projectsDir: projects,
      handPath: null, handDir: join(root, 'no-hand') });
    const { port } = await studio.listen({ port: 0 });
    const base = 'http://127.0.0.1:' + port + '/api/projects/cut';
    /** @param {string} path @param {unknown} body */
    async function post(path, body) {
      const response = await fetch(base + path, { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return { status: response.status, body: await response.json() };
    }
    const read = () => readFileSync(join(directory, 'project.json'));
    const summary = await (await fetch(base)).json();
    const limits = summary.project.scenes[0].objectCues[0];
    assert.ok(limits.minimumDrawDurationTicks >= 40);
    assert.ok(limits.minimumDrawDurationTicks <= summary.project.scenes[0].durationTicks);
    const body = { sceneId: 'scn_a', layerId: 'lyr_line' };
    const initial = read();
    const short = await post('/timing/timeline-drag', { ...body, kind: 'layer-duration', ticks: limits.minimumDrawDurationTicks - 20 });
    assert.equal(short.status, 400);
    assert.equal(short.body.errors[0].suggestedTicks, limits.minimumDrawDurationTicks);
    assert.match(short.body.errors[0].message, /at least/);
    assert.deepEqual(read(), initial);
    const history = async () => (await (await fetch(base + '/history')).json()).undoCount;
    assert.equal(await history(), 0);
    const saved = await post('/timing/timeline-drag', { ...body, kind: 'layer-duration', ticks: limits.minimumDrawDurationTicks });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(JSON.parse(read()).scenes[0].objectCues[0].drawDurationTicks, limits.minimumDrawDurationTicks);
    assert.equal(await history(), 1);
    const beforeStart = read();
    const latest = saved.body.project.scenes[0].objectCues[0].latestStartTicks;
    const start = await post('/timing/timeline-drag', { ...body, kind: 'layer-start', ticks: latest });
    assert.equal(start.status, 200, JSON.stringify(start.body));
    assert.equal(JSON.parse(read()).scenes[0].objectCues[0].cueTicks, latest);
    assert.equal(await history(), 2);
    const atLimit = read();
    const late = await post('/timing/timeline-drag', { ...body, kind: 'layer-start', ticks: latest + 20 });
    assert.equal(late.status, 400);
    assert.equal(late.body.errors[0].suggestedTicks, latest);
    assert.match(late.body.errors[0].message, /latest start/);
    assert.deepEqual(read(), atLimit);
    assert.equal(await history(), 2);
    assert.equal((await post('/history/undo', {})).status, 200);
    assert.deepEqual(read(), beforeStart);
    assert.equal(await history(), 1);
  } finally {
    if (studio) await studio.close();
    clearStudioProjectCache();
    rmSync(root, { recursive: true, force: true });
  }
});

test('fade and wipe limits save and undo through the panel, and refused values leave no history', async () => {
  const root = mkdtempSync(join(tmpdir(), 'reveal-limits-'));
  const projects = join(root, 'projects');
  let studio;
  try {
    const scene = denseScene(root, [{ id: 'lyr_line', name: 'Line', lengths: Array(25).fill(100) }], 'scn_a');
    for (const mode of /** @type {const} */ (['fade', 'wipe', 'pop'])) {
      const session = new ProjectSession();
      assert.equal(session.create('prj_' + mode, 'Limits', [{ scene, holdTicks: 600 }]).ok, true);
      const reveal = mode === 'wipe' ? { mode, direction: /** @type {const} */ ('left-to-right'), durationTicks: 60 }
        : { mode, durationTicks: 60 };
      assert.equal(session.setObjectReveal('scn_a', 'lyr_line', reveal).ok, true);
      assert.equal(session.save(join(projects, mode)).ok, true);
    }
    studio = createStudioServer({ host: '127.0.0.1', port: 0, projectsDir: projects,
      handPath: null, handDir: join(root, 'no-hand') });
    const { port } = await studio.listen({ port: 0 });
    const base = 'http://127.0.0.1:' + port;
    for (const mode of ['fade', 'wipe', 'pop']) {
      const directory = join(projects, mode);
      const read = () => readFileSync(join(directory, 'project.json'));
      const initial = read();
      const route = '/api/projects/' + mode;
      const view = sceneTimingView((await (await fetch(base + route)).json()).project);
      const cue = view.scenes[0].objectCues[0];
      const history = async () => (await (await fetch(base + route + '/history')).json()).undoCount;
      if (mode === 'pop') {
        assert.equal(cue.minimumDrawDurationTicks, null);
        assert.equal(await history(), 0);
        continue;
      }
      const fetcher = (path, init) => fetch(base + path, init);
      const tooLong = await saveObjectTiming(fetcher, mode, 'duration', 'scn_a', 'lyr_line',
        formatLength(cue.maximumDrawDurationTicks + 20), view, { bounded: true });
      assert.equal(tooLong.ok, false);
      assert.equal(tooLong.suggestedTicks, cue.maximumDrawDurationTicks);
      assert.match(tooLong.message, /Reveal time for Line must be at most/);
      assert.deepEqual(read(), initial);
      assert.equal(await history(), 0);
      const saved = await saveObjectTiming(fetcher, mode, 'duration', 'scn_a', 'lyr_line',
        formatLength(cue.minimumDrawDurationTicks), view, { bounded: true });
      assert.equal(saved.ok, true, saved.message);
      assert.equal(JSON.parse(read()).scenes[0].objectCues[0].reveal.durationTicks, cue.minimumDrawDurationTicks);
      assert.equal(await history(), 1);
      const undo = await fetch(base + route + '/history/undo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      assert.equal(undo.status, 200);
      assert.deepEqual(read(), initial);
      assert.equal(await history(), 0);
    }
  } finally {
    if (studio) await studio.close();
    clearStudioProjectCache();
    rmSync(root, { recursive: true, force: true });
  }
});
