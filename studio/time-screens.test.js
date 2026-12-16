import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderProjectCards } from './workspace-home.js';
import { renderComposeFacts } from './compose-facts.js';
import { renderSceneTimingList, sceneTimingView, projectMetaRows } from './scene-timing.js';
import { renderObjectTiming } from './object-timing.js';
import { renderTimeline } from './timeline.js';
import { renderAnimateTimeToNarrationResult } from './animate-time-to-narration.js';
import { renderExportQueueResult } from './deliver-layout.js';

// Collect text and accessible names from the same renderers used by the page.
function screenDocument() {
  const nodes = [];
  function createElement(tag) {
    const node = {
      tag, children: [], attrs: {}, style: { setProperty() {} }, textContent: '', value: '',
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      setAttribute(key, value) { this.attrs[key] = value; },
      getAttribute(key) { return this.attrs[key] ?? null; },
      addEventListener() {},
    };
    nodes.push(node);
    return node;
  }
  return { createElement, createTextNode(text) { return { textContent: text }; }, nodes,
    getElementById(id) { return nodes.find((node) => node.id === id) ?? null; } };
}

test('Home, Compose, Animate and Deliver render time without frame or tick counts', () => {
  const project = sceneTimingView({ folderId: 'cut', name: 'Cut', sceneCount: 1,
    durationFrames: 1724, durationTicks: 34480, narration: { status: 'present', durationTicks: 34480, words: [] },
    freeze: { snapshots: ['private-snapshot'] }, scenes: [{ id: 'scn_1', name: 'Opening', order: 0,
      cueTicks: 42, holdTicks: 20, durationTicks: 34480, layers: [{ id: 'lyr_24', name: 'Blue line' }],
      objectCues: [{ layerId: 'lyr_24', name: 'Blue line', cueTicks: 42, drawDurationTicks: 42 }] }] });
  const doc = screenDocument();
  const root = () => doc.createElement('div');
  const noop = () => {};
  renderProjectCards(doc, root(), [project]);
  renderComposeFacts(doc, root(), project, 'scn_1', 'lyr_24');
  renderSceneTimingList(doc, root(), project, { onSave: noop, onJump: noop });
  renderObjectTiming(doc, root(), project, 'scn_1', { onSave: noop, onSelectScene: noop });
  renderTimeline(doc, root(), project, 'scn_1', 1723, { onSeek: noop, onSelectScene: noop, onEdit: noop, onReject: noop });
  renderAnimateTimeToNarrationResult(doc, root(), { project, proposal: { scenes: [
    { id: 'scn_1', cue: { ticks: 42, step: 'lead' }, openingWord: null, objects: [{ layer: 'Blue line', word: null }] },
  ] } });
  renderExportQueueResult(doc, root(), { ok: true, artifact: { path: 'cut.mp4', durationSec: 57.4667, frameCount: 1724, fileSize: 10 } });
  const meta = Object.entries(projectMetaRows(project)).flat().join(' ');
  const rendered = doc.nodes.map((node) => [node.textContent, node.value, ...Object.entries(node.attrs)
    .filter(([key]) => ['aria-label', 'aria-valuetext'].includes(key)).map(([, value]) => value)].join(' ')).join('\n');
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8')
    .replace(/<[^>]*>/g, ' ');
  const visible = `${html}\n${meta}\n${rendered}`.replace(/\b(?:frame size|scene frame|preview frame)\b/gi, '');
  assert.doesNotMatch(visible, /\b(?:frames?|ticks?|freeze)\b/i);
  assert.doesNotMatch(visible, /private-snapshot/);
  assert.match(meta, /Length 0:57/);
  assert.match(rendered, /0:00\.07/);
  assert.match(rendered, /Blue line, starts .*length/);
  assert.match(rendered, /Pause at the end/);
});
