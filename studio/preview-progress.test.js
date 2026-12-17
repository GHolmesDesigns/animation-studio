import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPreviewPreparation } from './time.js';

test('preview preparation reports video time and clears when finished', () => {
  assert.equal(formatPreviewPreparation(360, 1724), 'Preview ready to 0:12 of 0:57.');
  assert.equal(formatPreviewPreparation(0, 1800), 'Preview ready to 0:00 of 1:00.');
  assert.equal(formatPreviewPreparation(1800, 1800), '');
  assert.equal(formatPreviewPreparation(0, 0), '');
  assert.equal(formatPreviewPreparation(1801, 1800), '');
  assert.equal(formatPreviewPreparation(-1, 1800), null);
  assert.equal(formatPreviewPreparation(NaN, 1800), null);
  assert.equal(formatPreviewPreparation(1, Infinity), null);
});
