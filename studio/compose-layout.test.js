// The Compose columns give the scene frame room to be arranged on.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(ROOT, 'studio.css'), 'utf8').replaceAll('\r\n', '\n');
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');

/** @param {string} selector the first rule that starts a line with it */
function rule(selector) {
  const start = css.indexOf(`\n${selector} {`);
  assert.ok(start >= 0, `no rule for ${selector}`);
  return css.slice(start, css.indexOf('\n}', start));
}

test('the frame takes what two side columns leave, in a wider page', () => {
  const layout = rule('.compose-layout');
  assert.match(layout, /grid-template-columns: minmax\(16rem, 18rem\) minmax\(0, 1fr\) minmax\(11rem, 14rem\);/);
  assert.match(layout, /"scenes preview facts"\n\s+"dock preview facts";/);
  assert.match(
    rule('.page:has(#view-project:not([hidden]) #mode-panel-compose:not([hidden]))'),
    /max-width: 80rem;/,
  );
});

test('the parts are marked up in the order they are read', () => {
  const at = [
    'class="compose-scenes-pane"',
    'id="compose-dock"',
    'id="compose-preview"',
    'id="compose-facts"',
  ].map((marker) => html.indexOf(marker));
  assert.ok(at.every((index) => index > 0));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test('a narrow window stacks the parts in one column in the same order', () => {
  const narrow = css.slice(css.indexOf('@media (max-width: 52rem) {\n  .compose-layout'));
  assert.match(
    narrow.slice(0, narrow.indexOf('\n}')),
    /grid-template-areas:\s+"scenes"\s+"dock"\s+"preview"\s+"facts";/,
  );
});
