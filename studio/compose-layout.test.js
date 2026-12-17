// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { composeSceneFinishedFrame } from './compose-preview.js';

const root = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(root, 'studio.css'), 'utf8').replaceAll('\r\n', '\n');
const html = readFileSync(join(root, 'index.html'), 'utf8');

test('Compose assigns dock, canvas, inspector and bottom strip to a window-sized grid', () => {
  const layout = css.slice(css.indexOf('/* Compose uses the full window'));
  assert.match(layout, /grid-template-areas: "dock preview facts" "scenes scenes scenes"/);
  assert.match(layout, /grid-template-rows: minmax\(0, 1fr\) auto/);
  assert.match(layout, /height: 100dvh/);
  assert.match(layout, /\.compose-strip-track[\s\S]*?overflow-x: auto/);
  for (const id of ['compose-dock', 'compose-preview', 'compose-facts', 'compose-scene-list', 'compose-scene-add']) {
    assert.ok(html.includes('id="' + id + '"'), id);
  }
  assert.ok(html.indexOf('id="compose-scene-list"') < html.indexOf('id="compose-scene-add"'));
});

test('scene inspection uses the final available frame and never requests an empty scene', () => {
  const project = { scenes: [
    { id: 'a', cueTicks: 1200, durationTicks: 3600 },
    { id: 'empty', cueTicks: 0, durationTicks: 0 },
    { id: 'short', cueTicks: 1, durationTicks: 2 },
  ] };
  assert.equal(composeSceneFinishedFrame(project, 'a'), 239);
  assert.equal(composeSceneFinishedFrame(project, 'empty'), null);
  assert.equal(composeSceneFinishedFrame(project, 'short'), null);
  assert.equal(composeSceneFinishedFrame(project, 'unknown'), null);
});
