import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveSceneTiming, sceneTimingView } from './scene-timing.js';
import { saveObjectTiming } from './object-timing.js';
import { createSelectedItemPanel, layerCueToSceneTime, panelFieldValue, panelLayers, shouldSelectDraggedScene } from './selected-item-panel.js';

function fixture() {
  return sceneTimingView({
    durationTicks: 12000, durationFrames: 600,
    narration: { words: [{ index: 0, text: 'First', startTicks: 0 }, { index: 1, text: 'second', startTicks: 600 }] },
    scenes: [
      { id: 'scn_1', name: 'First scene', order: 0, cueTicks: 1200, durationTicks: 3600, holdTicks: 0,
        phrase: 'First opening', drawingOrder: ['lyr_b', 'lyr_a'],
        layers: [{ id: 'lyr_a', name: 'A', stackIndex: 0 }, { id: 'lyr_b', name: 'B', stackIndex: 1 }],
        objectCues: [{ layerId: 'lyr_a', cueTicks: 600, drawDurationTicks: null, normalDrawDurationTicks: 1200 },
          { layerId: 'lyr_b', cueTicks: 0, drawDurationTicks: 600, anchor: { wordIndex: 1 } }] },
      { id: 'scn_2', name: 'Last scene', order: 1, cueTicks: 6000, durationTicks: 3000, holdTicks: 600,
        phrase: null, drawingOrder: [], layers: [], objectCues: [] },
    ],
  });
}

function documentFixture() {
  function createElement(tag) {
    const attrs = {};
    const listeners = {};
    const node = {
      tag, id: '', value: '', placeholder: '', textContent: '', children: [], attrs,
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      setAttribute(key, value) { attrs[key] = String(value); },
      getAttribute(key) { return attrs[key] ?? null; },
      getClientRects() { return this.visible === false ? [] : [{}]; },
      removeAttribute(key) { delete attrs[key]; },
      addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
      querySelectorAll(selector) {
        const tags = selector.split(',').map((part) => part.trim());
        return this.children.flatMap(function walk(child) {
          return [...(tags.includes(child.tag) ? [child] : []), ...child.children.flatMap(walk)];
        });
      },
      querySelector(selector) {
        const cls = selector.startsWith('.') ? selector.slice(1) : '';
        return this.children.flatMap(function walk(child) {
          return [child, ...child.children.flatMap(walk)];
        }).find((child) => child.className?.split(' ').includes(cls)) ?? null;
      },
      fire(type, event = {}) { for (const fn of listeners[type] ?? []) fn({ preventDefault() {}, ...event }); },
    };
    if (tag === 'select') Object.defineProperty(node, 'options', { get: () => node.children });
    return node;
  }
  const root = createElement('div');
  const doc = {
    createElement,
    getElementById(id) {
      function find(node) { return node.id === id ? node : node.children.map(find).find(Boolean) ?? null; }
      return find(root);
    },
  };
  return { doc, root };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('a moved picked word is shown as None, was the picked word', () => {
  const { panel, view, field } = mount();
  const cue = view.scenes[0].objectCues[0];
  view.narration.words[1].startTicks = view.scenes[0].cueTicks;
  cue.anchor = { wordIndex: 1 };
  cue.anchorPicked = true;
  cue.anchorMoved = true;
  panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_a' });
  assert.equal(field('layer-anchor:scn_1:lyr_a').value, 'was:1');
  cue.cueTicks = 0;
  delete cue.anchorMoved;
  panel.refresh(view);
  assert.equal(field('layer-anchor:scn_1:lyr_a').value, '1', 'the live field follows the restored start');
  panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_a' });
  assert.equal(field('layer-anchor:scn_1:lyr_a').value, '1');
});
function mount(onSave = async (edit) => ({ ok: true, value: edit.raw })) {
  const { doc, root } = documentFixture();
  const selections = [];
  const saves = [];
  const panel = createSelectedItemPanel(doc, root, {
    onSelectScene: (id) => selections.push(id), onSelectLayer: (id) => selections.push(id),
    onSave: (edit) => { saves.push(edit); return onSave(edit); },
  });
  const view = fixture();
  panel.render(view, { sceneId: 'scn_1', layerId: null });
  const field = (key) => root.querySelectorAll('input, select').find((node) => node.getAttribute('data-panel-key') === key);
  return { doc, root, panel, view, field, saves, selections };
}

test('the selected scene shows drawing order and absolute layer starts, with keyboard controls in both directions', () => {
  const { doc, root, panel, view, field, saves, selections } = mount();
  assert.deepEqual(panelLayers(view.scenes[0]).map((layer) => layer.id), ['lyr_b', 'lyr_a']);
  assert.equal(field('scene-cue:scn_1:').value, '0:02.00');
  assert.equal(field('scene-hold:scn_1:').value, '0 s');
  doc.getElementById('selected-layer-lyr_a').fire('click');
  assert.deepEqual(selections, ['lyr_a']);
  panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_a' });
  const timing = root.querySelector('.selected-layer-timing');
  assert.equal(timing.open, true);
  assert.equal(timing.children[0].textContent, 'Advanced timing for A');
  assert.equal(field('layer-cue:scn_1:lyr_a').value, '0:03.00');
  assert.equal(doc.getElementById('selected-layer-lyr_a').getAttribute('aria-pressed'), 'true');
  doc.getElementById('selected-scene-scn_1').fire('click');
  assert.deepEqual(selections, ['lyr_a', 'scn_1']);
  for (const input of [field('layer-cue:scn_1:lyr_a'), field('layer-duration:scn_1:lyr_a'), field('layer-anchor:scn_1:lyr_a')]) {
    input.fire('keydown', { key: 'Tab' });
    input.fire('blur');
    assert.ok(input.getAttribute('aria-describedby'));
    const label = doc.getElementById(input.id + '-error');
    assert.equal(label.getAttribute('role'), 'alert');
  }
  assert.equal(saves.length, 0);
  panel.render(view, { sceneId: 'scn_2', layerId: null });
  assert.equal(field('scene-hold:scn_2:').value, '1 s');
});

test('Enter and leaving save once, Escape restores, and refusals keep the value and announced reason', async () => {
  const { doc, panel, view, field, saves } = mount(async (edit) =>
    edit.raw === 'bad' ? { ok: false, message: 'Enter a valid time.' } : { ok: true, value: edit.raw });
  panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_a' });
  const cue = field('layer-cue:scn_1:lyr_a');
  cue.value = '0:04.00'; cue.fire('input'); cue.fire('keydown', { key: 'Enter' }); cue.fire('blur');
  await settle();
  assert.equal(saves.length, 1);
  const duration = field('layer-duration:scn_1:lyr_a');
  duration.value = 'bad'; duration.fire('input'); duration.fire('blur');
  await settle();
  assert.equal(duration.value, 'bad');
  assert.equal(duration.getAttribute('aria-invalid'), 'true');
  assert.equal(doc.getElementById(duration.id + '-error').textContent, 'Enter a valid time.');
  panel.render(view, { sceneId: 'scn_2', layerId: null });
  panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_a' });
  const restored = field('layer-duration:scn_1:lyr_a');
  assert.equal(restored.value, 'bad');
  restored.fire('keydown', { key: 'Escape' });
  assert.equal(restored.value, '');
  assert.equal(restored.getAttribute('aria-invalid'), null);
  assert.equal(saves.length, 2);
});

test('opening words survive scene changes and every draft is supplied to matching', async () => {
  const { panel, view, field, saves } = mount();
  const first = field('phrase:scn_1:');
  first.value = 'First changed'; first.fire('input'); first.fire('blur');
  panel.render(view, { sceneId: 'scn_2', layerId: null });
  const last = field('phrase:scn_2:');
  last.value = 'Second changed'; last.fire('input'); last.fire('blur');
  panel.render(view, { sceneId: 'scn_1', layerId: null });
  assert.equal(field('phrase:scn_1:').value, 'First changed');
  assert.deepEqual(panel.phrases(view), [
    { sceneId: 'scn_1', phrase: 'First changed' }, { sceneId: 'scn_2', phrase: 'Second changed' },
  ]);
  await settle();
  assert.equal(saves.length, 2);
  panel.render(view, { sceneId: 'scn_2', layerId: null });
  const closing = field('phrase:scn_2:');
  closing.value = ''; closing.fire('input');
  assert.equal(panel.phrases(view)[1].phrase, null);
});

test('project-clock starts become scene-local ticks for the existing save route', async () => {
  const view = fixture();
  const converted = layerCueToSceneTime('0:04.00', 1200, 600);
  assert.deepEqual(converted, { ok: true, raw: '0:02.00' });
  assert.equal(layerCueToSceneTime('0:01.00', 1200, 600).ok, false);
  assert.equal(panelFieldValue(view, { field: 'layer-cue', sceneId: 'scn_1', layerId: 'lyr_a', raw: '' }), '0:03.00');
  let body;
  const result = await saveObjectTiming(async (_path, init) => {
    body = JSON.parse(init.body);
    return Response.json({ ok: true, project: view });
  }, 'prj_fixture', 'cue', 'scn_1', 'lyr_a', converted.raw, view);
  assert.equal(result.ok, true);
  assert.deepEqual(body, { sceneId: 'scn_1', layerId: 'lyr_a', cueTicks: 1200 });
});

test('selecting a layer pauses playback and seeks its completed picture without writing', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('./studio.js', import.meta.url), 'utf8');
  const start = source.indexOf('function chooseAnimateLayer(');
  const end = source.indexOf('function renderTimelinePanel(', start);
  assert.ok(start >= 0 && end > start);
  const selection = source.slice(start, end);
  assert.match(selection, /stopPlayback\(\)/);
  assert.match(selection, /layerFinishedFrame\(scene, layerId\)/);
  assert.match(selection, /showFrame\(frame,/);
  assert.doesNotMatch(selection, /projectFetch|method:\s*['"]POST['"]/);
});

test('moving a scene refreshes cached absolute layer starts and keeps refused edits recoverable', async () => {
  const { panel, view, field } = mount(async () => ({ ok: false, message: 'Invalid time.' }));
  panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_b' });
  assert.equal(field('layer-cue:scn_1:lyr_b').value, '0:02.00');
  panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_a' });
  const rejected = field('layer-cue:scn_1:lyr_a');
  rejected.value = 'bad'; rejected.fire('input'); rejected.fire('blur');
  await settle();
  const moved = structuredClone(view);
  moved.scenes[0].cueTicks = 1800;
  moved.scenes[0].cueFrames = 90;
  panel.refresh(moved);
  panel.render(moved, { sceneId: 'scn_1', layerId: 'lyr_b' });
  assert.equal(field('layer-cue:scn_1:lyr_b').value, '0:03.00');
  panel.render(moved, { sceneId: 'scn_1', layerId: 'lyr_a' });
  const restored = field('layer-cue:scn_1:lyr_a');
  assert.equal(restored.value, 'bad');
  assert.equal(restored.getAttribute('aria-invalid'), 'true');
  restored.fire('keydown', { key: 'Escape' });
  assert.equal(restored.value, '0:04.00');
});

test('every scene pause saves on Enter or leaving, and a refusal preserves the saved value', async () => {
  let stored = fixture();
  const writes = [];
  let panel;
  const ui = mount(async (edit) => {
    const result = await saveSceneTiming(async (path, init) => {
      const body = JSON.parse(init.body);
      writes.push({ path, body });
      stored = structuredClone(stored);
      stored.scenes.find((scene) => scene.id === body.sceneId).holdTicks = body.holdTicks;
      return Response.json({ ok: true, project: stored });
    }, 'prj_fixture', 'hold', edit.sceneId, edit.raw, stored);
    if (!result.ok) return { ok: false, message: result.message };
    panel.refresh(result.view);
    return { ok: true, value: panelFieldValue(result.view, edit) };
  });
  panel = ui.panel;
  const hold = ui.field('scene-hold:scn_1:');
  hold.value = '2 s'; hold.fire('input'); hold.fire('keydown', { key: 'Enter' }); hold.fire('blur');
  await settle();
  assert.deepEqual(writes, [{ path: '/api/projects/prj_fixture/timing/scene-hold', body: { sceneId: 'scn_1', holdTicks: 1200 } }]);
  hold.value = 'bad'; hold.fire('input'); hold.fire('blur');
  await settle();
  assert.equal(hold.value, 'bad');
  assert.equal(hold.getAttribute('aria-invalid'), 'true');
  assert.equal(stored.scenes[0].holdTicks, 1200);
  hold.fire('keydown', { key: 'Escape' });
  assert.equal(hold.value, '2 s');
  hold.value = '3 s'; hold.fire('input'); hold.fire('blur');
  await settle();
  assert.equal(writes.length, 2);
  panel.reset();
  panel.render(stored, { sceneId: 'scn_1', layerId: null });
  assert.equal(ui.field('scene-hold:scn_1:').value, '3 s');
});

test('a pathless drawing layer shows and saves its visibility start', async () => {
  const { panel, view, field } = mount();
  view.scenes[0].layers[0].hasPaths = false;
  Object.assign(view.scenes[0].objectCues[0], { cueTicks: 1200, visibleFromTicks: 600, reveal: 'draw' });
  panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_a' });
  assert.equal(field('layer-cue:scn_1:lyr_a').value, '0:03.00');
  assert.equal(field('layer-duration:scn_1:lyr_a').readOnly, true);
  assert.equal(field('layer-duration:scn_1:lyr_a').placeholder, '');
  let body;
  const result = await saveObjectTiming(async (path, init) => {
    assert.equal(path, '/api/projects/prj_fixture/timing/object-visible-from');
    body = JSON.parse(init.body);
    return Response.json({ ok: true, project: view });
  }, 'prj_fixture', 'visible', 'scn_1', 'lyr_a', '0:02.00', view);
  assert.equal(result.ok, true);
  assert.deepEqual(body, { sceneId: 'scn_1', layerId: 'lyr_a', visibleFromTicks: 1200 });
});

test('a completed drag cannot replace a later scene or field selection', () => {
  assert.equal(shouldSelectDraggedScene(4, 4), true);
  assert.equal(shouldSelectDraggedScene(4, 5), false);
});

test('a refused drawing time offers its nearest value and saves only when clicked', async () => {
  const { doc, panel, view, field, saves } = mount(async (edit) => edit.raw === '0.03 s'
    ? { ok: false, message: 'Drawing time must be at least 0.07 s.', suggestedValue: '0.07 s' }
    : { ok: true, value: edit.raw });
  panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_a' });
  const input = field('layer-duration:scn_1:lyr_a');
  input.value = '0.03 s'; input.fire('input'); input.fire('blur');
  await settle();
  const button = doc.getElementById(input.id + '-suggestion');
  assert.equal(button.hidden, false);
  assert.equal(button.textContent, 'Use 0.07 s');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(saves.length, 1);
  button.fire('click');
  await settle();
  assert.equal(saves.length, 2);
  assert.equal(saves[1].raw, '0.07 s');
  assert.equal(input.value, '0.07 s');
  assert.equal(button.hidden, true);
});

test('fade and wipe use the bounded duration and show their saved length; pop has no duration field', async () => {
  for (const reveal of ['fade', 'wipe']) {
    const { panel, view, field } = mount();
    const cue = view.scenes[0].objectCues[0];
    Object.assign(cue, { reveal, drawEndTicks: 720, minimumDrawDurationTicks: 20 });
    panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_a' });
    assert.equal(field('layer-duration:scn_1:lyr_a').value, '0.2 s');
    let request;
    const result = await saveObjectTiming(async (path, init) => {
      request = { path, body: JSON.parse(init.body) };
      return Response.json({ ok: false, errors: [{ code: 'timeline.limit', message: 'At most 1 s.', suggestedTicks: 600 }] }, { status: 400 });
    }, 'cut', 'duration', 'scn_1', 'lyr_a', '2 s', view, { bounded: true });
    assert.equal(request.path, '/api/projects/cut/timing/timeline-drag');
    assert.deepEqual(request.body, { kind: 'layer-duration', sceneId: 'scn_1', layerId: 'lyr_a', ticks: 1200 });
    assert.equal(result.suggestedTicks, 600);
  }
  const { panel, view, field } = mount();
  view.scenes[0].objectCues[0].reveal = 'pop';
  panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_a' });
  assert.equal(field('layer-duration:scn_1:lyr_a'), undefined);
});

test('timing drafts announce unsaved changes beside each field and Escape restores the saved value', () => {
  const { doc, panel, view, field, saves } = mount();
  for (const [selection, keys] of [
    [{ sceneId: 'scn_1', layerId: null }, ['scene-cue:scn_1:', 'scene-hold:scn_1:']],
    [{ sceneId: 'scn_1', layerId: 'lyr_a' }, ['layer-cue:scn_1:lyr_a', 'layer-duration:scn_1:lyr_a']],
  ]) {
    panel.render(view, selection);
    for (const key of keys) {
      const input = field(key), original = input.value;
      const status = doc.getElementById(input.id + '-pending');
      assert.ok(status, 'A timing field has an adjacent status: ' + key);
      assert.equal(status.getAttribute('role'), 'status');
      assert.ok(input.getAttribute('aria-describedby').includes(status.id));
      assert.equal(status.textContent, '');
      input.value = '4.02 s'; input.fire('input');
      assert.match(status.textContent, /unsaved.*Enter.*leave.*save/i);
      assert.equal(saves.length, 0, 'Typing does not save');
      input.fire('keydown', { key: 'Escape' });
      assert.equal(input.value, original);
      assert.equal(status.textContent, '');
      input.fire('blur');
      assert.equal(saves.length, 0, 'Escape followed by blur does not save');
    }
  }
});

test('a held timing save announces progress, deduplicates blur and shows the snapped result', async () => {
  let finish;
  const { doc, panel, view, field, saves } = mount(() => new Promise((resolve) => { finish = resolve; }));
  const input = field('scene-cue:scn_1:');
  const status = doc.getElementById(input.id + '-pending');
  assert.ok(status);
  input.value = '2.04'; input.fire('input');
  input.fire('keydown', { key: 'Enter' }); input.fire('blur');
  assert.equal(saves.length, 1);
  assert.match(status.textContent, /saving/i);
  finish({ ok: true, value: '0:02.03' }); await settle();
  assert.equal(input.value, '0:02.03');
  assert.equal(status.textContent, '');
  input.fire('blur'); assert.equal(saves.length, 1);
});

test('refused and uncertain timing saves clear pending and explain how to recover', async () => {
  const { doc, field, saves } = mount(async (edit) => {
    if (edit.raw === 'bad') return { ok: false, message: 'Enter a valid time.' };
    throw Error('Connection lost');
  });
  const input = field('scene-hold:scn_1:');
  const status = doc.getElementById(input.id + '-pending');
  assert.ok(status);
  input.value = 'bad'; input.fire('input'); input.fire('blur'); await settle();
  assert.equal(status.textContent, '');
  assert.match(doc.getElementById(input.id + '-error').textContent, /valid time/);
  input.value = '2 s'; input.fire('input'); input.fire('keydown', { key: 'Enter' }); await settle();
  assert.equal(status.textContent, '');
  assert.match(doc.getElementById(input.id + '-error').textContent, /reload.*check.*saved/i);
  assert.equal(saves.length, 2);
});

test('lost, malformed and server-error timing responses are uncertain, while explicit refusals are confirmed', async () => {
  const view = fixture();
  const operations = [
    (fetch) => saveSceneTiming(fetch, 'check', 'cue', 'scn_1', '3 s', view),
    (fetch) => saveObjectTiming(fetch, 'check', 'cue', 'scn_1', 'lyr_a', '2 s', view),
  ];
  for (const save of operations) {
    for (const fetch of [
      async () => { throw Error('Connection lost'); },
      async () => new Response('not JSON'),
      async () => Response.json({}),
      async () => Response.json({ ok: false }, { status: 500 }),
    ]) {
      const result = await save(fetch);
      assert.equal(result.ok, false);
      assert.equal(result.uncertain, true, 'A response may have been lost after saving');
    }
    const refused = await save(async () => Response.json({ ok: false, errors: [{ message: 'Too late.' }] }, { status: 409 }));
    assert.equal(refused.ok, false);
    assert.notEqual(refused.uncertain, true, 'An explicit refusal is reported as a refusal');
  }
});

test('opening readiness follows draft, held save, refusal and Escape across scenes', async () => {
  let release;
  const { panel, view, field } = mount(() => new Promise((resolve) => { release = resolve; }));
  const input = field('phrase:scn_1:');
  assert.equal(panel.openingDraft(), null);
  input.value = 'Changed opening';
  input.fire('input');
  assert.deepEqual(panel.openingDraft(), { sceneId: 'scn_1', saving: false });
  input.fire('keydown', { key: 'Enter' });
  assert.deepEqual(panel.openingDraft(), { sceneId: 'scn_1', saving: true });
  panel.render(view, { sceneId: 'scn_2', layerId: null });
  release({ ok: false, message: 'Opening refused.' });
  await settle();
  assert.deepEqual(panel.openingDraft(), { sceneId: 'scn_1', saving: false });
  panel.render(view, { sceneId: 'scn_1', layerId: null });
  field('phrase:scn_1:').fire('keydown', { key: 'Escape' });
  assert.equal(panel.openingDraft(), null);
});
test('a lost opening response cannot be discarded, resubmitted or cleared by a stale refresh', async () => {
  const { mkdtempSync, readFileSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const root = mkdtempSync(join(tmpdir(), 'c221-lost-opening-'));
  const file = join(root, 'opening.json');
  try {
    writeFileSync(file, JSON.stringify({ phrase: 'First opening' }));
    const { panel, view, field, saves } = mount(async (edit) => {
      writeFileSync(file, JSON.stringify({ phrase: edit.raw }));
      throw Error('Response lost after save');
    });
    const input = field('phrase:scn_1:');
    input.value = 'First changed opening';
    input.fire('input');
    input.fire('keydown', { key: 'Enter' });
    await settle();
    const saved = readFileSync(file);
    assert.equal(JSON.parse(saved).phrase, 'First changed opening');
    assert.deepEqual(panel.openingDraft(), { sceneId: 'scn_1', saving: false, uncertain: true });
    input.fire('keydown', { key: 'Escape' });
    assert.equal(input.value, 'First changed opening', 'Escape cannot restore a stale saved value');
    assert.equal(input.getAttribute('aria-invalid'), 'true');
    input.value = 'Another opening';
    input.fire('input');
    input.fire('keydown', { key: 'Enter' });
    input.fire('blur');
    assert.equal((await panel.pick({ field: 'phrase', sceneId: 'scn_1', raw: 'Picked opening' })).ok, false);
    panel.refresh(view);
    panel.reset();
    panel.render(view, { sceneId: 'scn_1', layerId: null });
    assert.deepEqual(panel.openingDraft(), { sceneId: 'scn_1', saving: false, uncertain: true });
    assert.equal(saves.length, 1, 'Unconfirmed writes cannot be repeated');
    assert.deepEqual(readFileSync(file), saved);
    view.scenes[0].phrase = JSON.parse(saved).phrase;
    panel.reset({ authoritative: true });
    panel.render(view, { sceneId: 'scn_1', layerId: null });
    assert.equal(panel.openingDraft(), null);
    assert.equal(field('phrase:scn_1:').value, 'First changed opening');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test('hiding a timing field for reflow preserves its draft without saving', async () => {
  const { panel, view, field, saves, doc } = mount();
  const input = field('scene-hold:scn_1:');
  input.value = '0.50'; input.fire('input');
  input.visible = false; input.fire('blur');
  await settle();
  assert.equal(saves.length, 0, 'A layout-induced blur must not submit');
  assert.equal(input.value, '0.50');
  assert.match(doc.getElementById(input.id + '-pending').textContent, /unsaved/i);
  panel.render(view, { sceneId: 'scn_1', layerId: null });
  const restored = field('scene-hold:scn_1:');
  assert.equal(restored.value, '0.50');
  restored.fire('keydown', { key: 'Enter' }); restored.fire('blur');
  await settle();
  assert.equal(saves.length, 1, 'An intentional save still submits once');
});

test('moving to a layout disclosure keeps timing unsaved until an intentional save', async () => {
  const { panel, view, field, saves } = mount();
  const input = field('scene-hold:scn_1:');
  input.value = '0.50'; input.fire('input');
  input.fire('blur', { relatedTarget: { matches: () => true } });
  await settle();
  assert.equal(saves.length, 0);
  panel.render(view, { sceneId: 'scn_1', layerId: null });
  const restored = field('scene-hold:scn_1:');
  assert.equal(restored.value, '0.50');
  restored.fire('blur', { relatedTarget: { matches: () => false } });
  await settle();
  assert.equal(saves.length, 1, 'Leaving for another field still saves');
});

test('closed timing disclosures identify an unsaved layer draft', async () => {
  const { doc, panel, view, field, saves } = mount();
  panel.render(view, { sceneId: 'scn_1', layerId: 'lyr_a' });
  const input = field('layer-cue:scn_1:lyr_a');
  input.value = '0:04.00'; input.fire('input');
  const marker = doc.getElementById('selected-layer-timing-draft');
  assert.ok(marker, 'The disclosure summary contains a draft indicator');
  assert.equal(marker.hidden, false);
  assert.match(marker.textContent, /unsaved timing/i);
  input.fire('keydown', { key: 'Escape' });
  assert.equal(marker.hidden, true);
  assert.equal(saves.length, 0);
});
