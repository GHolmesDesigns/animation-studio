// @ts-check
// Workspace summaries are read-only. Thumbnails are requested separately.
import { lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_FILE, RENDERS_DIR, SNAPSHOT_FILE, migrateSnapshotDocument } from '../project/index.js';
import { validateSnapshotDocument } from '../project/snapshot-schema.js';
import { proposeTimings } from '../production/propose.js';

/** @param {import('../project/io.js').Project} project */
export function homeProjectState(project) {
  if (project.narration === null) return 'Needs narration';
  const words = project.narration.words;
  if (!words?.length || !project.scenes.length) return 'Needs matching';
  const scenes = project.scenes.map((entry) => ({
    id: entry.scene.id, phrase: entry.phrase,
  }));
  if (!scenes.some((scene) => scene.phrase) || scenes.some((scene, i) => !scene.phrase && i !== scenes.length - 1)) return 'Needs matching';
  const proposed = proposeTimings({
    plan: { schemaVersion: 1, id: project.id, name: project.name, psd: 'studio', cells: 'studio', narration: 'studio', scenes },
    words, scenes: project.scenes.map((entry) => ({ id: entry.scene.id, layers: [] })),
    narrationTicks: project.narration.durationTicks,
  });
  if (!proposed.ok) return 'Needs matching';
  const matched = proposed.proposal.scenes.every((scene, i) => scene.cue.ticks === project.scenes[i].cueTicks);
  const anchored = project.scenes.every((entry) => {
    if (!entry.phrase) return true;
    const drawnLayers = new Set(entry.scene.paths.map((path) => path.layerId));
    return entry.objectCues.filter((cue) => drawnLayers.has(cue.layerId)).every((cue) => cue.anchor !== null);
  });
  if (!matched || !anchored) return 'Needs matching';
  // The loaded project has already checked approved plans against their scenes.
  // Export preflight refuses any scene whose approval is still pending.
  if (project.scenes.some((entry) => entry.approval.status !== 'approved')) return 'Needs approval';
  return 'Ready to export';
}

/** @param {string} directory @param {import('../project/io.js').Project} project */
export function homeProjectMetadata(directory, project) {
  let modifiedAt = null;
  try { modifiedAt = statSync(join(directory, PROJECT_FILE)).mtime.toISOString(); } catch { /* unreadable timestamp */ }
  return { durationTicks: Math.max(0, ...project.scenes.map((s) => s.cueTicks + s.timing.durationTicks)),
    modifiedAt, state: homeProjectState(project) };
}

/**
 * Read completed export metadata without opening or changing project files.
 * @param {string} directory
 * @param {string} folderId
 * @param {string} projectId
 */
export function homeProjectExports(directory, folderId, projectId) {
  const root = join(directory, RENDERS_DIR);
  const exports = [];
  try {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(entry.name)) continue;
      try {
        const folder = join(root, entry.name);
        const video = lstatSync(join(folder, 'export.mp4'));
        const snapshot = lstatSync(join(folder, SNAPSHOT_FILE));
        if (!video.isFile() || !video.size || !snapshot.isFile() || snapshot.size > 4 * 1024 * 1024) continue;
        const migrated = migrateSnapshotDocument(JSON.parse(readFileSync(join(folder, SNAPSHOT_FILE), 'utf8')));
        if (!migrated.ok) continue;
        const doc = migrated.document;
        if (validateSnapshotDocument(doc).length || doc.projectId !== projectId) continue;
        const durationTicks = Math.max(0, ...doc.scenes.map((scene) => scene.cueTicks + scene.timing.durationTicks));
        exports.push({ folderId, name: doc.projectName, sizeBytes: video.size, durationTicks, exportedAt: video.mtime.toISOString() });
      } catch { /* incomplete or invalid export */ }
    }
  } catch { /* no readable renders folder */ }
  return exports;
}
