import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderSceneSequenceNotice, postScenePlacement } from './scene-sequence.js';

test('placement is offered only for a reported issue and requires a button press', () => {
  const doc = { createElement(tag) { return { tag, addEventListener(type, fn) { this[type] = fn; } }; } };
  const host = {
    hidden: false, children: [],
    replaceChildren() { this.children = []; },
    append(...children) { this.children.push(...children); },
  };
  let edits = 0;
  renderSceneSequenceNotice(doc, host, null, () => { edits += 1; });
  assert.equal(host.hidden, true);
  assert.equal(host.children.length, 0);
  renderSceneSequenceNotice(doc, host, { message: 'Scenes overlap in the video.' }, () => { edits += 1; });
  assert.equal(host.hidden, false);
  assert.equal(host.children[0].textContent, 'Scenes overlap in the video.');
  assert.equal(host.children[1].type, 'button');
  assert.equal(edits, 0);
  host.children[1].click();
  assert.equal(edits, 1);
});

test('placement posts an explicit edit and reports refusals', async () => {
  let request;
  const result = await postScenePlacement(async (url, init) => {
    request = { url, init };
    return { ok: true, json: async () => ({ ok: true, project: { scenes: [] }, notice: 'Scene warning' }) };
  }, 'test');
  assert.equal(request.url, '/api/projects/test/scenes/scene-place');
  assert.equal(request.init.method, 'POST');
  assert.equal(request.init.body, '{}');
  assert.equal(result.notice, 'Scene warning');
  const refused = await postScenePlacement(async () => ({
    ok: false, json: async () => ({ errors: [{ message: 'Could not save' }] }),
  }), 'test');
  assert.equal(refused.message, 'Could not save');
  assert.equal((await postScenePlacement(async () => { throw Error('offline'); }, 'test')).ok, false);
});
