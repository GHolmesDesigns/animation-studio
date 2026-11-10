#!/usr/bin/env node
// Build fixtures/archived-projects/v1 from the prepared-scene fixture.
// Run after changing the project schema so the archived contract stays loadable.
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { importPreparedScene } from '../src/scene/index.js';
import { createProject, remasterScene, saveProject } from '../src/project/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const OUT = join(ROOT, 'fixtures', 'archived-projects', 'v1');

const base = importPreparedScene(FIXTURE);
if (!base.ok) {
  console.error(base.errors);
  process.exit(1);
}

const scenes = [
  remasterScene(base.scene, 'scn_intro', 'Intro'),
  remasterScene(base.scene, 'scn_middle', 'Middle'),
  remasterScene(base.scene, 'scn_end', 'End'),
];

const approve = (scene) => ({
  status: /** @type {const} */ ('approved'),
  sceneId: scene.id,
  sourceSha256: createHash('sha256').update('archived-v1-source').digest('hex'),
  paths: scene.paths.map((p) => ({
    ...p,
    points: p.points.map((pt) => /** @type {[number, number]} */ ([pt[0], pt[1]])),
  })),
  drawOrder: [...scene.drawOrder],
  reviewedRegions: [{ id: 'reg_overlap', note: 'Archived approval.' }],
  revision: 1,
});

const created = createProject(
  'prj_archived_v1',
  'Archived pilot project schema v1',
  scenes.map((scene) => ({ scene, approval: approve(scene) })),
);
if (!created.ok) {
  console.error(created.errors);
  process.exit(1);
}

rmSync(OUT, { recursive: true, force: true });
const saved = saveProject(OUT, created.project);
if (!saved.ok) {
  console.error(saved.errors);
  process.exit(1);
}
console.log(`Wrote ${OUT}`);
console.log(`scenes: ${saved.project.scenes.map((s) => s.scene.id).join(', ')}`);
