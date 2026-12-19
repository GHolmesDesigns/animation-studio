import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Animate exposes separate, quiet current time and total length labels', () => {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const preview = html.split('id="animate-preview"')[1].split('id="timeline-divider"')[0];
  assert.match(preview, /Current time:/);
  assert.match(preview, /Video length:/);
  assert.match(preview, /id="video-length-value"/);
  assert.doesNotMatch(preview, /id="frame-readout"[^>]*aria-live="polite"/);
});

import { renderPreviewTime } from './preview-time.js';

test('preview length follows saved duration without rewriting it on every frame', () => {
  let text = '', writes = 0;
  const length = { get textContent() { return text; }, set textContent(value) { text = value; writes++; } };
  const current = { textContent: '' };
  renderPreviewTime(current, length, 0, undefined);
  assert.equal(current.textContent, '0:00.00');
  assert.equal(length.textContent, 'Unavailable');
  renderPreviewTime(current, length, 15, 28800);
  assert.equal(current.textContent, '0:00.50');
  assert.equal(length.textContent, '0:48.00');
  const afterLoad = writes;
  renderPreviewTime(current, length, 30, 28800);
  assert.equal(writes, afterLoad, 'Playback must not rewrite the total length');
  renderPreviewTime(current, length, 30, 29400);
  assert.equal(length.textContent, '0:49.00', 'A saved duration change refreshes the readout');
  renderPreviewTime(current, length, 0, 28800);
  assert.equal(length.textContent, '0:48.00', 'Reopening the original saved duration refreshes the readout');
  renderPreviewTime(current, length, null, null);
  assert.equal(current.textContent, 'Unavailable');
  assert.equal(length.textContent, 'Unavailable', 'A project switch clears the previous duration');
  for (const invalid of [NaN, Infinity, -1, 0.5]) {
    renderPreviewTime(current, length, 0, invalid);
    assert.equal(length.textContent, 'Unavailable');
  }
  renderPreviewTime(current, length, 0, 0);
  assert.equal(length.textContent, '0:00.00', 'A known zero duration remains distinguishable');
});
