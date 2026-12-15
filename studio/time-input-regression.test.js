import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveSceneTiming, sceneTimingView } from './scene-timing.js';
import { saveObjectTiming } from './object-timing.js';

test('a typed start in seconds saves the same time in each accepted form', async () => {
  for (const raw of ['5.5', '5.5 s', '0:05.5']) {
    let sent;
    const fetch = async (_path, init) => {
      sent = JSON.parse(init.body);
      return new Response(JSON.stringify({ ok: true, project: { scenes: [] } }), {
        headers: { 'content-type': 'application/json' },
      });
    };
    const result = await saveSceneTiming(fetch, 'p', 'cue', 'scene', raw, sceneTimingView({ scenes: [] }));
    assert.equal(result.ok, true, raw);
    assert.equal(sent.cueTicks, 3300, raw);
  }
});

test('saving an untouched off-frame layer start leaves the stored value alone', async () => {
  const view = sceneTimingView({ scenes: [{ id: 'scene', objectCues: [{ layerId: 'layer', cueTicks: 42 }] }] });
  let sent;
  const fetch = async (_path, init) => {
    sent = JSON.parse(init.body);
    return new Response(JSON.stringify({ ok: true, project: view }), {
      headers: { 'content-type': 'application/json' },
    });
  };
  const result = await saveObjectTiming(fetch, 'p', 'cue', 'scene', 'layer', '0:00.07', view);
  assert.equal(result.ok, true);
  assert.equal(sent, undefined);
  assert.equal(result.view.scenes[0].objectCues[0].cueTicks, 42);
});
