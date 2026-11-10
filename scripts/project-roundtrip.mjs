#!/usr/bin/env node
// Save, close, reopen, revise and save a multi-scene pilot project.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPreparedScene, reorderObjectPaths } from '../src/scene/index.js';
import { ProjectSession, remasterScene } from '../src/project/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const out = outIdx >= 0 ? args[outIdx + 1] : null;
const keep = out !== null;

const base = importPreparedScene(FIXTURE);
if (!base.ok) {
  console.error(JSON.stringify(base.errors, null, 2));
  process.exit(1);
}

const session = new ProjectSession();
const created = session.create('prj_roundtrip', 'Round-trip pilot', [
  { scene: remasterScene(base.scene, 'scn_intro', 'Intro') },
  { scene: remasterScene(base.scene, 'scn_middle', 'Middle') },
  { scene: remasterScene(base.scene, 'scn_end', 'End') },
]);
if (!created.ok) {
  console.error(JSON.stringify(created.errors, null, 2));
  process.exit(1);
}

const dir = keep ? out : mkdtempSync(join(tmpdir(), 'project-roundtrip-'));
try {
  let result = session.save(dir);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  console.log(`saved ${dir}`);
  console.log(`scenes: ${session.view().project.scenes.map((s) => s.id).join(' → ')}`);

  session.close();
  result = session.open(dir);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  console.log('reopened');

  const middle = session.project.scenes[1].scene;
  const cards = middle.drawOrder.filter((id) => middle.paths.find((p) => p.id === id)?.layerId === 'lyr_cards');
  const edited = reorderObjectPaths(middle, 'lyr_cards', [cards[1], cards[0], ...cards.slice(2)]);
  if (!edited.ok) throw new Error(JSON.stringify(edited.errors));
  result = session.revise(middle.id, edited.scene);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  result = session.save(dir);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  console.log('revised and saved');
  console.log(JSON.stringify(session.view().project, null, 2));
} catch (e) {
  console.error(/** @type {Error} */ (e).message);
  process.exit(1);
} finally {
  if (!keep) rmSync(dir, { recursive: true, force: true });
}
