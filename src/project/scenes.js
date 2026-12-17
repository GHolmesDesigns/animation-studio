// @ts-check
// Compose scene list writes: add, duplicate, delete, reorder (decision 0076).

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeBlankSceneHandoff } from '../scene/blank-scene.js';
import { applyCues, videoDurationTicks } from './cues.js';
import { EMPTY_SCENE_TICKS } from './scene-sequence.js';
import { remasterScene } from './io.js';
import { SCENES_DIR } from './project-schema.js';
import { cloneObjectCue } from './reveal.js';

/**
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {import('./io.js').Project} Project
 * @typedef {import('./io.js').ProjectScene} ProjectScene
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 */

/** @param {ProjectError[]} errors @returns {{ ok: false, errors: ProjectError[] }} */
const failed = (errors) => ({ ok: false, errors });

/**
 * @param {import('../scene/handoff-schema.js').HandoffError[]} errors
 * @returns {ProjectError[]}
 */
function handoffErrors(errors) {
  return errors.map((e) => ({ code: e.code, path: e.path, message: e.message }));
}

/**
 * @param {Project} project
 * @returns {string}
 */
export function allocateSceneId(project) {
  const used = new Set(project.scenes.map((entry) => entry.scene.id));
  let n = 1;
  while (used.has(`scn_${String(n).padStart(3, '0')}`)) n += 1;
  return `scn_${String(n).padStart(3, '0')}`;
}

/**
 * @param {Scene} scene
 * @param {string} id
 * @param {string} name
 * @returns {Scene}
 */
function cloneSceneIdentity(scene, id, name) {
  return {
    ...scene,
    id,
    name,
    canvas: { width: scene.canvas.width, height: scene.canvas.height },
    colorRoles: { ...scene.colorRoles },
    reference: { ...scene.reference },
    source: { ...scene.source },
    layers: scene.layers.map((layer) => ({ ...layer, bounds: { ...layer.bounds } })),
    paths: scene.paths.map((path) => ({
      ...path,
      points: path.points.map((pt) => /** @type {const} */ ([pt[0], pt[1]])),
    })),
    drawOrder: [...scene.drawOrder],
  };
}

/**
 * @param {Project} project
 * @param {string} sceneId
 * @returns {{ ok: true, entry: ProjectScene, index: number } | { ok: false, errors: ProjectError[] }}
 */
function sceneEntry(project, sceneId) {
  const index = project.scenes.findIndex((s) => s.scene.id === sceneId);
  if (index < 0) {
    return failed([{ code: 'scene.unknown', path: '/scenes', message: `This project has no scene "${sceneId}".` }]);
  }
  return { ok: true, entry: project.scenes[index], index };
}

/**
 * @param {Project} project
 * @param {{ name?: string }} [options]
 */
export function addBlankScene(project, options = {}) {
  const sceneId = allocateSceneId(project);
  const name = typeof options.name === 'string' && options.name.trim() !== ''
    ? options.name.trim()
    : `Scene ${project.scenes.length + 1}`;
  /** @type {string | null} */
  let tempDir = null;
  const handoffDir = project.directory !== null
    ? join(project.directory, SCENES_DIR, sceneId)
    : (tempDir = mkdtempSync(join(tmpdir(), 'blank-scene-')));
  const built = writeBlankSceneHandoff(handoffDir, sceneId, name, project.size);
  if (!built.ok) {
    if (tempDir !== null) rmSync(tempDir, { recursive: true, force: true });
    return failed(handoffErrors(built.errors));
  }
  const scene = remasterScene(built.scene, sceneId, name);
  const applied = applyCues(scene, [], EMPTY_SCENE_TICKS);
  if (!applied.ok) {
    if (tempDir !== null) rmSync(tempDir, { recursive: true, force: true });
    return failed(applied.errors);
  }
  /** @type {ProjectScene} */
  const entry = {
    scene,
    timing: applied.timing,
    timeline: applied.timeline,
    approval: /** @type {const} */ ({ status: 'unapproved' }),
    cueTicks: videoDurationTicks(project),
    holdTicks: EMPTY_SCENE_TICKS,
    objectCues: [],
    phrase: null,
    transitionIn: 'wipe',
  };
  return {
    ok: true,
    project: freezeProject({
      ...project,
      scenes: [...project.scenes, entry],
    }),
  };
}

/**
 * @param {Project} project
 * @param {string} sceneId
 * @param {{ name?: string, newSceneId?: string }} [options]
 */
export function duplicateScene(project, sceneId, options = {}) {
  const found = sceneEntry(project, sceneId);
  if (!found.ok) return found;
  const { entry, index } = found;
  const newId = options.newSceneId ?? allocateSceneId(project);
  if (project.scenes.some((s) => s.scene.id === newId)) {
    return failed([{ code: 'scene.duplicate-id', path: '/scenes', message: `Scene id "${newId}" is already in this project.` }]);
  }
  const newName = typeof options.name === 'string' && options.name.trim() !== ''
    ? options.name.trim()
    : `${entry.scene.name} copy`;
  const scene = cloneSceneIdentity(entry.scene, newId, newName);
  const objectCues = entry.objectCues.map((cue) => cloneObjectCue(cue));
  /** @type {ProjectScene} */
  const copy = {
    scene,
    timing: { ...entry.timing, strokes: entry.timing.strokes.map((stroke) => ({ ...stroke })) },
    timeline: { ...entry.timeline, sceneId: newId },
    approval: /** @type {const} */ ({ status: 'unapproved' }),
    cueTicks: entry.cueTicks + entry.timing.durationTicks,
    holdTicks: entry.holdTicks,
    objectCues,
    phrase: null,
    transitionIn: 'wipe',
  };
  const scenes = project.scenes.map((s, i) => i > index
    ? { ...s, cueTicks: s.cueTicks + entry.timing.durationTicks } : s);
  scenes.splice(index + 1, 0, copy);
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/**
 * @param {Project} project
 * @param {string} sceneId
 */
export function deleteScene(project, sceneId) {
  if (project.scenes.length <= 1) {
    return failed([{
      code: 'scene.last',
      path: '/scenes',
      message: 'The last scene cannot be deleted.',
    }]);
  }
  const found = sceneEntry(project, sceneId);
  if (!found.ok) return found;
  const scenes = project.scenes.filter((_, i) => i !== found.index);
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/**
 * @param {Project} project
 * @param {ReadonlyArray<string>} sceneIds
 */
export function reorderScenes(project, sceneIds) {
  if (!Array.isArray(sceneIds) || sceneIds.length === 0) {
    return failed([{ code: 'body.invalid', path: '/sceneIds', message: 'sceneIds must be a non-empty array of scene ids.' }]);
  }
  if (sceneIds.length !== project.scenes.length) {
    return failed([{
      code: 'scene.reorder-incomplete',
      path: '/sceneIds',
      message: 'sceneIds must list every scene in the project exactly once.',
    }]);
  }
  const byId = new Map(project.scenes.map((entry) => [entry.scene.id, entry]));
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {ProjectScene[]} */
  const scenes = [];
  for (let i = 0; i < sceneIds.length; i += 1) {
    const id = sceneIds[i];
    if (typeof id !== 'string' || !byId.has(id)) {
      return failed([{ code: 'scene.unknown', path: `/sceneIds/${i}`, message: `This project has no scene "${String(id)}".` }]);
    }
    if (seen.has(id)) {
      return failed([{ code: 'scene.duplicate-id', path: `/sceneIds/${i}`, message: `Scene id "${id}" is listed more than once.` }]);
    }
    seen.add(id);
    scenes.push(/** @type {ProjectScene} */ (byId.get(id)));
  }
  return { ok: true, project: freezeProject({ ...project, scenes }) };
}

/**
 * @param {Project} project
 * @returns {Project}
 */
function freezeProject(project) {
  return Object.freeze({
    ...project,
    scenes: Object.freeze(project.scenes.map((entry) => Object.freeze({
      ...entry,
      scene: entry.scene,
      timing: entry.timing,
      timeline: entry.timeline,
      objectCues: Object.freeze(entry.objectCues.map((c) => Object.freeze({ ...c }))),
    }))),
  });
}
