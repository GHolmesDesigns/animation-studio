import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bumpVersion, compareVersions, hasBreakingChanges, insertEntry, isDocsOnlyPath,
  releasedVersions, renderEntry, setPackageVersion, topVersion, validateFragment,
} from './lib.mjs';

const GOOD = '### Added\n\n- Users can draw a stroke.\n\n### Breaking changes\n\nNone.\n';

test('bumpVersion: patch and minor reset the lower digits', () => {
  assert.equal(bumpVersion('0.1.9', 'patch'), '0.1.10');
  assert.equal(bumpVersion('0.1.9', 'minor'), '0.2.0');
  assert.throws(() => bumpVersion('0.1.0', 'major'));
});

test('compareVersions orders numerically, not lexically', () => {
  assert.equal(compareVersions('0.1.10', '0.1.9'), 1);
  assert.equal(compareVersions('0.2.0', '0.10.0'), -1);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
});

test('validateFragment accepts a well-formed fragment', () => {
  assert.deepEqual(validateFragment(GOOD), []);
});

test('validateFragment rejects a fragment that claims a version', () => {
  const problems = validateFragment(GOOD.replace('draw a stroke', 'draw a stroke (v0.3.0)'));
  assert.ok(problems.some((p) => /version-like number/.test(p)));
});

test('validateFragment rejects missing or empty Breaking changes', () => {
  assert.ok(validateFragment('### Added\n\n- x\n').some((p) => /Missing "### Breaking changes"/.test(p)));
  assert.ok(validateFragment('### Added\n\n- x\n\n### Breaking changes\n\n').some((p) => /empty/.test(p)));
});

test('validateFragment rejects a change heading with no bullets and unknown headings', () => {
  assert.ok(validateFragment('### Added\n\ntext only\n\n### Breaking changes\n\nNone.\n').some((p) => /no bullets/.test(p)));
  assert.ok(validateFragment(`${GOOD}\n### Misc\n\n- x\n`).some((p) => /Unknown heading/.test(p)));
});

test('hasBreakingChanges distinguishes None from a real statement', () => {
  assert.equal(hasBreakingChanges(GOOD), false);
  assert.equal(hasBreakingChanges('### Added\n\n- x\n\n### Breaking changes\n\nProject schema v2 requires migration.\n'), true);
});

test('insertEntry puts the newest entry first and keeps older ones intact', () => {
  const log = '# Changelog\n\nIntro.\n\n## [0.1.0] - 2026-11-10\n\n### Added\n\n- a\n';
  const out = insertEntry(log, renderEntry('0.1.1', '2026-11-11', GOOD));
  assert.deepEqual(releasedVersions(out), ['0.1.1', '0.1.0']);
  assert.equal(topVersion(out), '0.1.1');
  assert.ok(out.startsWith('# Changelog\n\nIntro.'));
});

test('setPackageVersion rewrites only the version field', () => {
  const out = setPackageVersion('{\n  "name": "x",\n  "version": "0.1.0"\n}\n', '0.2.0');
  assert.equal(JSON.parse(out).version, '0.2.0');
  assert.equal(JSON.parse(out).name, 'x');
});

test('isDocsOnlyPath covers docs/ and root markdown only', () => {
  assert.equal(isDocsOnlyPath('docs/product/prd.md'), true);
  assert.equal(isDocsOnlyPath('README.md'), true);
  assert.equal(isDocsOnlyPath('src/README.md'), false);
  assert.equal(isDocsOnlyPath('package.json'), false);
});
