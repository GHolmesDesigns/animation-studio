import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSession, remasterScene } from '../project/index.js';
import { objectsScene } from '../project/testing/pen-wait-scenes.js';
import { renderStudioPreviewFrame } from './preview.js';
import { createStudioServer } from './http.js';

test('a selected overlapping scene previews its own frame while the video keeps its normal order', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scene-preview-'));
  try {
    const first = objectsScene(dir, [{ id: 'lyr_a', name: 'Line', ticks: 300 }], { sceneId: 'scn_a', name: 'First' });
    const second = remasterScene({ ...first, paths: first.paths.map((path) => ({
      ...path, points: path.points.map(([x, y]) => [x, y + 20]),
    })) }, 'scn_b', 'Second');
    const session = new ProjectSession();
    assert.equal(session.create('overlap', 'Overlap', [
      { scene: first, cueTicks: 0 }, { scene: second, cueTicks: 0 },
    ]).ok, true);
    const hand = { resolve: () => ({ ok: true, hand: null }) };
    const video = renderStudioPreviewFrame(session.project, 3, { hand });
    const selected = renderStudioPreviewFrame(session.project, 3, { hand, sceneId: 'scn_a' });
    assert.equal(video.ok, true);
    assert.equal(video.sceneId, 'scn_b');
    assert.equal(selected.ok, true);
    assert.equal(selected.sceneId, 'scn_a');
    assert.equal(selected.localFrame, 3);
    assert.notEqual(selected.sha256, video.sha256);
    assert.equal(renderStudioPreviewFrame(session.project, 3, { hand, sceneId: 'missing' }).ok, false);
    assert.equal(renderStudioPreviewFrame(session.project, -1, { hand, sceneId: 'scn_a' }).ok, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test('scene inspection cannot replace or pollute the normal project preview cache', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'scene-preview-http-'));
  let studio;
  try {
    const first = objectsScene(dir, [{ id: 'lyr_a', name: 'Line', ticks: 300 }], { sceneId: 'scn_a', name: 'First' });
    const second = remasterScene({ ...first, paths: first.paths.map((path) => ({
      ...path, points: path.points.map(([x, y]) => [x, y + 20]),
    })) }, 'scn_b', 'Second');
    const session = new ProjectSession();
    assert.equal(session.create('overlap', 'Overlap', [
      { scene: first, cueTicks: 0 }, { scene: second, cueTicks: 0 },
    ]).ok, true);
    assert.equal(session.save(join(dir, 'overlap')).ok, true);
    studio = createStudioServer({ port: 0, projectsDir: dir, handDir: join(dir, 'no-hand') });
    const { port } = await studio.listen({ port: 0 });
    const url = 'http://127.0.0.1:' + port + '/api/projects/overlap/preview?frame=3&format=png';
    const video = await fetch(url);
    assert.equal(video.headers.get('X-Scene-Id'), 'scn_b');
    const videoBytes = Buffer.from(await video.arrayBuffer());
    const selected = await fetch(url + '&scene=scn_a');
    assert.equal(selected.status, 200);
    assert.equal(selected.headers.get('X-Scene-Id'), 'scn_a');
    assert.notDeepEqual(Buffer.from(await selected.arrayBuffer()), videoBytes);
    assert.equal((await fetch(url + '&scene=missing')).status, 400);
    const again = await fetch(url);
    assert.deepEqual(Buffer.from(await again.arrayBuffer()), videoBytes);
  } finally {
    if (studio) await studio.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
