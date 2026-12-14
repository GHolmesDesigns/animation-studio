import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyFrameAspect, frameSizeText, parseFrameSizeValue } from './frame-size.js';

const ROOT = dirname(fileURLToPath(import.meta.url));

test('the preview is given the frame shape, and nothing without a size', () => {
  const set = [];
  const element = { style: { setProperty: (name, value) => set.push([name, value]) } };
  applyFrameAspect(element, { width: 1080, height: 1920 });
  applyFrameAspect(element, undefined);
  applyFrameAspect(element, { width: 1080, height: 0 });
  applyFrameAspect(null, { width: 1080, height: 1920 });
  assert.deepEqual(set, [['--frame-aspect', '0.5625']]);
});

test('both previews bound their width by the window height and the frame shape', () => {
  const css = readFileSync(join(ROOT, 'studio.css'), 'utf8');
  const rule = css.slice(css.indexOf('.compose-preview .preview-stage,\n.animate-preview .preview-stage {'));
  assert.match(rule.slice(0, rule.indexOf('}')), /100vh - 16rem\) \* var\(--frame-aspect/);
  const js = readFileSync(join(ROOT, 'studio.js'), 'utf8');
  assert.match(js, /applyFrameAspect\(projectView, view\.size\)/);
});

test('only the five sizes have a dialog value or a name', () => {
  assert.deepEqual(parseFrameSizeValue('1080x1350'), { width: 1080, height: 1350 });
  assert.equal(parseFrameSizeValue('1280x720'), null);
  assert.equal(frameSizeText({ width: 1080, height: 1080 }), 'Square (1:1), 1080×1080');
  assert.equal(frameSizeText(undefined), 'Unknown');
});
