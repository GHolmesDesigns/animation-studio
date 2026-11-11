import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../src/studio/config.js';

const icoPath = join(REPO_ROOT, 'studio', 'logo-icon.ico');
const svgPath = join(REPO_ROOT, 'studio', 'logo-icon.svg');

test('checked-in icon SVG and ICO sit beside each other under studio/', () => {
  assert.ok(existsSync(svgPath));
  assert.ok(existsSync(icoPath));
  const svg = readFileSync(svgPath, 'utf8');
  assert.match(svg, /Animation Studio app icon/);
  assert.match(svg, /#6C3BFF/);
});

test('logo-icon.ico holds only 32, 48 and 256 px images (brand minimum 32 px)', () => {
  const buf = readFileSync(icoPath);
  assert.equal(buf.readUInt16LE(0), 0);
  assert.equal(buf.readUInt16LE(2), 1);
  const count = buf.readUInt16LE(4);
  assert.equal(count, 3);
  const sizes = [];
  for (let i = 0; i < count; i += 1) {
    const entry = 6 + i * 16;
    const w = buf.readUInt8(entry);
    const h = buf.readUInt8(entry + 1);
    sizes.push(w === 0 ? 256 : w);
    assert.equal(h === 0 ? 256 : h, sizes[sizes.length - 1]);
    assert.ok(sizes[sizes.length - 1] >= 32);
  }
  assert.deepEqual(sizes.sort((a, b) => a - b), [32, 48, 256]);
});
