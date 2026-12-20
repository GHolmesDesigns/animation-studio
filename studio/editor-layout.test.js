import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bindEditorLayout, createProjectFetch, isProjectWrite, saveStateText, timelineShare, TIMELINE_SHARE_KEY } from './editor-layout.js';

test('the project bar and Animate panes follow keyboard reading order', () => {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const top = html.slice(html.indexOf('class="project-topbar"'), html.indexOf('id="mode-panel-compose"'));
  for (const id of ['project-name', 'project-save-state', 'project-meta', 'mode-compose', 'mode-animate', 'mode-deliver', 'history-undo', 'history-redo']) {
    assert.ok(top.includes('id="' + id + '"'), id + ' belongs in the shared bar');
  }
  const animate = html.slice(html.indexOf('id="mode-panel-animate"'), html.indexOf('id="mode-panel-deliver"'));
  const order = ['class="animate-controls"', 'id="selected-item-panel"', 'id="audio-row-resources"', 'id="animate-preview"', 'id="btn-play"', 'id="timeline-divider"', 'id="timeline"'];
  let last = -1;
  for (const marker of order) {
    const at = animate.indexOf(marker);
    assert.ok(at > last, marker + ' follows the preceding pane');
    last = at;
  }
  const css = readFileSync(new URL('./studio.css', import.meta.url), 'utf8');
  assert.match(css, /height: 100dvh/);
  assert.match(css, /"controls preview" "divider divider" "timeline timeline"/);
  assert.match(css, /@media \(max-width: 1023px\)/);
  assert.match(css, /#mode-panel-deliver:not\(\[hidden\]\)/);
});

test('project saves announce progress and retain a refusal until a successful edit', async () => {
  const states = [];
  const requests = [];
  const responses = [
    new Response(JSON.stringify({ errors: [{ message: 'The layer is still drawing.' }] }), { status: 409 }),
    new Response('{}', { status: 200 }),
    new Response('{}', { status: 200 }),
  ];
  const request = createProjectFetch(async (path) => { requests.push(path); return responses.shift(); },
    (state, reason) => states.push(saveStateText(state, reason)));
  assert.equal(isProjectWrite('/api/projects/demo/preview/close', { method: 'POST' }), false);
  assert.equal(isProjectWrite('/api/projects/demo/timing/scene-cue', { method: 'POST' }), true);
  await request('/api/projects/demo/timing/scene-cue', { method: 'POST' });
  assert.deepEqual(states, ['Saving', 'Not saved: The layer is still drawing.']);
  await request('/api/projects/demo/preview-status');
  assert.equal(states.length, 2);
  await request('/api/projects/demo/music', { method: 'DELETE' });
  assert.deepEqual(states.slice(-2), ['Saving', 'Saved']);
  assert.equal(requests.length, 3);
});

test('a disconnected save reports its reason and preserves rejection for callers', async () => {
  const states = [];
  const request = createProjectFetch(async () => { throw new Error('Offline'); },
    (state, reason) => states.push(saveStateText(state, reason)));
  await assert.rejects(request('/api/projects/demo/scenes/scene-add', { method: 'POST' }), /Offline/);
  assert.deepEqual(states, ['Saving', 'Not saved: Offline']);
});

test('the divider is adjustable with a keyboard and remembers its browser preference', () => {
  const listeners = {};
  const attrs = {};
  const styles = {};
  const storage = new Map([[TIMELINE_SHARE_KEY, '40']]);
  const panel = { dataset: {}, style: { setProperty: (key, value) => { styles[key] = value; } }, getBoundingClientRect: () => ({ height: 800, bottom: 800 }) };
  const divider = { addEventListener: (key, fn) => { listeners[key] = fn; }, setAttribute: (key, value) => { attrs[key] = value; }, setPointerCapture: () => {} };
  const toggle = { addEventListener: (key, fn) => { listeners['toggle-' + key] = fn; }, setAttribute: (key, value) => { attrs['toggle-' + key] = value; } };
  bindEditorLayout({ getElementById: (id) => ({ 'mode-panel-animate': panel, 'timeline-divider': divider, 'animate-controls-toggle': toggle })[id] },
    { localStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) } });
  assert.equal(styles['--timeline-share'], '40%');
  listeners.keydown({ key: 'ArrowUp', preventDefault() {} });
  assert.equal(storage.get(TIMELINE_SHARE_KEY), '42');
  listeners.pointerdown({ button: 0, pointerId: 3, preventDefault() {} });
  listeners.pointermove({ pointerId: 3, clientY: 400 });
  listeners.pointerup();
  assert.equal(storage.get(TIMELINE_SHARE_KEY), '50');
  listeners['toggle-click']();
  assert.equal(panel.dataset.controlsCollapsed, 'true');
  assert.equal(attrs['toggle-aria-expanded'], 'false');
  assert.equal(timelineShare(900), 70);
  assert.equal(timelineShare(-4), 20);
  assert.equal(timelineShare(null), 36);
});

test('a streamed refusal remains not saved while progress is delivered', async () => {
  const states = [];
  let controller;
  const stream = new ReadableStream({ start(value) { controller = value; } });
  const request = createProjectFetch(async () => new Response(stream, {
    headers: { 'content-type': 'application/x-ndjson' },
  }), (state, reason) => states.push(saveStateText(state, reason)));
  const response = await request('/api/projects/demo/time-to-narration', { method: 'POST' });
  const writer = new TextEncoder();
  controller.enqueue(writer.encode('{"type":"progress"}\n'));
  const reader = response.body.getReader();
  const first = await reader.read();
  assert.match(new TextDecoder().decode(first.value), /progress/);
  assert.deepEqual(states, ['Saving']);
  controller.enqueue(writer.encode('{"type":"error","ok":false,"errors":[{"message":"No matching word."}]}\n'));
  controller.close();
  while (!(await reader.read()).done) { /* consume the progress stream */ }
  for (let i = 0; i < 20 && states.length < 2; i++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(states, ['Saving', 'Not saved: No matching word.']);
});

test('responsive controls keep keyboard focus when their breakpoint hides them', () => {
  const events = {}, hostEvents = {}, nodes = {};
  const body = {};
  const doc = {
    body, activeElement: body,
    getElementById(id) { return nodes[id] ?? null; },
    addEventListener(name, fn) { events[name] = fn; },
  };
  function element(id) {
    const node = {
      id, visible: true, scrolled: false, dataset: {}, style: { setProperty() {} },
      setAttribute() {}, addEventListener() {},
      getClientRects() { return this.visible ? [{}] : []; },
      matches() { return true; },
      focus() { doc.activeElement = this; events.focusin({ target: this }); },
      scrollIntoView() { this.scrolled = true; },
    };
    nodes[id] = node;
    return node;
  }
  const panel = element('mode-panel-animate');
  const divider = element('timeline-divider');
  const toggle = element('animate-controls-toggle');
  const timeline = element('timeline-heading');
  const selected = element('selected-item-heading');
  panel.contains = (node) => Object.values(nodes).includes(node);
  const host = {
    localStorage: { getItem() { return null; }, setItem() {} },
    addEventListener(name, fn) { hostEvents[name] = fn; },
    requestAnimationFrame(fn) { fn(); },
  };
  bindEditorLayout(doc, host);
  divider.focus();
  divider.visible = false;
  doc.activeElement = body;
  hostEvents.resize();
  assert.equal(doc.activeElement, timeline);
  assert.equal(timeline.scrolled, true);
  toggle.focus();
  toggle.visible = false;
  doc.activeElement = body;
  hostEvents.resize();
  assert.equal(doc.activeElement, selected);
  assert.equal(selected.scrolled, true);
});
test('a focused timing field moves to the visible toggle when collapsed controls reflow', () => {
  const events = {}, hostEvents = {}, nodes = {};
  const body = {};
  const doc = {
    body, activeElement: body,
    getElementById(id) { return nodes[id] ?? null; },
    addEventListener(name, fn) { events[name] = fn; },
  };
  function element(id) {
    const node = {
      id, visible: true, dataset: {}, style: { setProperty() {} },
      setAttribute() {}, addEventListener() {},
      getClientRects() { return this.visible ? [{}] : []; },
      matches() { return true; },
      focus() { doc.activeElement = this; events.focusin({ target: this }); },
      scrollIntoView() { this.scrolled = true; },
    };
    nodes[id] = node;
    return node;
  }
  const panel = element('mode-panel-animate');
  element('timeline-divider');
  const toggle = element('animate-controls-toggle');
  const content = element('animate-controls-content');
  const field = element('scene-start');
  element('timeline-heading');
  element('selected-item-heading');
  content.contains = (node) => node === field;
  panel.contains = (node) => Object.values(nodes).includes(node);
  bindEditorLayout(doc, {
    localStorage: { getItem() { return null; }, setItem() {} },
    addEventListener(name, fn) { hostEvents[name] = fn; },
    requestAnimationFrame(fn) { fn(); },
  });
  // Desktop shows the fields even when the narrow layout was collapsed.
  panel.dataset.controlsCollapsed = 'true';
  field.focus();
  hostEvents.resize();
  assert.equal(doc.activeElement, field, 'Visible fields retain focus');
  content.visible = false;
  field.visible = false;
  doc.activeElement = body;
  hostEvents.resize();
  assert.equal(doc.activeElement, toggle, 'Hidden fields return focus to the expansion control');
  assert.equal(toggle.scrolled, true);
});
