 // @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// A separate process makes a leaked worker observable even after all promises settle.
const lifecycle = `
(async () => {
const { importPreparedScene } = await import('./src/scene/index.js');
const { ProjectSession } = await import('./src/project/index.js');
const { createPreviewWorkerRenderer } = await import('./src/studio/preview-worker-renderer.js');
const imported = importPreparedScene('fixtures/prepared-scene');
if (!imported.ok) throw new Error('Synthetic scene could not be imported');
const session = new ProjectSession();
const created = session.create('prj_test', 'Synthetic preview', [{ scene: imported.scene }]);
if (!created.ok || !session.project) throw new Error('Synthetic project could not be created');
const renderer = createPreviewWorkerRenderer({ resolve: () => ({ ok: true, hand: null }) });
const cancelled = renderer.render(session.project, 0);
renderer.cancel();
const replacement = renderer.render(session.project, 0);
const [first, second] = await Promise.all([cancelled, replacement]);
renderer.close();
process.stdout.write(JSON.stringify({
  cancelled: first.ok === false,
  replacement: second.ok === true,
  png: second.ok === true && second.body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  errors: second.ok ? [] : second.errors,
}));
})().catch((error) => { console.error(error); process.exitCode = 1; });
`;

test('a retiring preview cannot cancel its replacement or keep the process alive after close', () => {
  const child = spawnSync(process.execPath, ['-e', lifecycle], {
    cwd: root, encoding: 'utf8', timeout: 15000,
  });
  assert.equal(child.error, undefined, `Preview process did not exit: ${child.error}; ${child.stdout}`);
  assert.equal(child.status, 0, child.stderr);
  const result = JSON.parse(child.stdout);
  assert.equal(result.cancelled, true, 'cancelled request settles');
  assert.equal(result.replacement, true, `replacement finishes: ${JSON.stringify(result.errors)}`);
  assert.equal(result.png, true, 'replacement produces a PNG');
});
