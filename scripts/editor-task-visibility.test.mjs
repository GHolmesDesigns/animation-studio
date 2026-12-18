import test from 'node:test';
import assert from 'node:assert/strict';
import { measureVisibility, rawCountPairs } from './editor-task-visibility.mjs';

const style = { display: 'block', visibility: 'visible', opacity: '1', overflowX: 'visible', overflowY: 'visible' };
const viewport = { width: 1440, height: 900 };
function node(left, top, width, height, parentElement = null, extra = {}) {
  return { id: 'item', parentElement, clientLeft: 0, clientTop: 0, clientWidth: width,
    clientHeight: height, scrollLeft: 0, scrollTop: 0,
    getBoundingClientRect: () => ({ left, top, right: left + width, bottom: top + height, width, height }),
    ...extra };
}
const panel = node(100, 100, 300, 200, null, { id: 'controls', scrollTop: 400 });
const styles = (el) => el === panel ? { ...style, overflowY: 'auto' } : style;

test('Animate count detection catches frame and tick pairs while allowing clock times', () => {
  assert.deepEqual(rawCountPairs('Preparing preview pictures: 40 of 1724.'), ['40 of 1724']);
  assert.deepEqual(rawCountPairs('240 of 34480 ticks'), ['240 of 34480']);
  assert.deepEqual(rawCountPairs('Preview ready to 0:12 of 0:57.'), []);
  assert.deepEqual(rawCountPairs('0:12.00 of 0:57'), []);
  assert.deepEqual(rawCountPairs('word 5 “scene” (2 of 3 words)'), []);
});

test('a control fully inside a scrolled panel is reachable without scrolling', () => {
  const result = measureVisibility(node(110, 120, 80, 20, panel), viewport, styles);
  assert.equal(result.visible, true);
  assert.equal(result.clips[0].contentY, 420);
});

test('a partly clipped control fails even when its center is in the panel', () => {
  const result = measureVisibility(node(110, 285, 80, 25, panel), viewport, styles);
  assert.equal(result.inWindow, true);
  assert.equal(result.visible, false);
  assert.equal(result.clips[0].inside, false);
});

test('a control outside a scrolled panel fails and identifies its content position', () => {
  const result = measureVisibility(node(110, 330, 80, 20, panel), viewport, styles);
  assert.equal(result.visible, false);
  assert.equal(result.clips[0].panel, 'controls');
  assert.equal(result.clips[0].contentY, 630);
});

test('window and nested horizontal clips also constrain visibility', () => {
  const inner = node(120, 110, 100, 100, panel, { id: 'inner', scrollLeft: 50 });
  const nestedStyles = (el) => el === inner ? { ...style, overflowX: 'hidden' } : styles(el);
  const result = measureVisibility(node(205, 120, 30, 20, inner), viewport, nestedStyles);
  assert.equal(result.visible, false);
  assert.equal(result.clips[0].inside, false);
  assert.equal(result.clips[0].contentX, 135);
  assert.equal(measureVisibility(node(1430, 10, 20, 20), viewport, () => style).inWindow, false);
});
