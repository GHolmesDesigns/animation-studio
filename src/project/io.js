// @ts-check
// Save and load a pilot project folder (decision record 0008).
//
// A project folder holds project.json (the editable document), scenes/<id>/
// (source assets and the current stroke-plan handoff), and optionally renders/
// for frozen snapshots. Load never reads renders/; save never writes into it.

import { createHash } from 'node:crypto';
import {
  cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { DEFAULT_FRAME_SIZE, frameSizeChoices, isFrameSize } from '../scene/frame-sizes.js';
import { importPreparedScene } from '../scene/import-prepared-scene.js';
import { MANIFEST_FILE, SUPPORTED_SCHEMA_VERSION } from '../scene/handoff-schema.js';
import { normalizeLayerTransform, serializeLayerTransform } from '../scene/layer-transform.js';
import { resolveTimeline } from '../scene/timeline.js';
import { applyCues, deriveObjectCues } from './cues.js';
import { migrateProjectDocument } from './migrate.js';
import {
  NARRATION_DIR, PROJECT_FILE, PROJECT_KIND, PROJECT_LIMITS, PROJECT_SCHEMA_VERSION,
  MUSIC_DIR,
  RENDERS_DIR, SCENES_DIR, validateProjectDocument,
} from './project-schema.js';
import { withTimelineComposeHidden } from './layers.js';
import { cloneObjectCue, withTimelineReveals } from './reveal.js';
import { authorTiming, timelineFromAuthored } from './timing.js';

/**
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {import('../scene/timeline.js').Timeline} Timeline
 * @typedef {import('./project-schema.js').ProjectDocument} ProjectDocument
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 * @typedef {import('./project-schema.js').SceneApproval} SceneApproval
 * @typedef {import('./project-schema.js').AuthoredTiming} AuthoredTiming
 * @typedef {import('./project-schema.js').NarrationRef} NarrationRef
 * @typedef {import('./project-schema.js').ObjectCue} ObjectCue
 * @typedef {{
 *   scene: Scene,
 *   timing: AuthoredTiming,
 *   timeline: Timeline,
 *   approval: SceneApproval,
 *   cueTicks: number,
 *   holdTicks: number,
 *   objectCues: ReadonlyArray<ObjectCue>,
 *   phrase: string | null,
 *   transitionIn: 'wipe' | 'cut',
 * }} ProjectScene
 * @typedef {{
 *   schemaVersion: number,
 *   id: string,
 *   name: string,
 *   fps: number,
 *   ticksPerSecond: number,
 *   size: import('../scene/frame-sizes.js').FrameSize,
 *   directory: string | null,
 *   narration: NarrationRef | null,
 *   narrationBytes: Buffer | null,
 *   music: import('./project-schema.js').MusicRef | null,
 *   musicBytes: Buffer | null,
 *   scenes: ReadonlyArray<ProjectScene>,
 * }} Project
 * @typedef {{ ok: true, project: Project } | { ok: false, errors: ProjectError[] }} LoadResult
 */

/** @param {ProjectError[]} errors @returns {{ ok: false, errors: ProjectError[] }} */
const failed = (errors) => ({ ok: false, errors });

/**
 * Give a scene a new stable id and name for a multi-scene project. Paths,
 * layering and source files are unchanged.
 * @param {Scene} scene
 * @param {string} id
 * @param {string} name
 * @returns {Scene}
 */
export function remasterScene(scene, id, name) {
  return withSceneIdentity(scene, id, name);
}

/**
 * @param {string} id
 * @param {string} name
 * @param {ReadonlyArray<{
 *   scene: Scene,
 *   approval?: SceneApproval,
 *   timing?: AuthoredTiming,
 *   cueTicks?: number,
 *   holdTicks?: number,
 *   objectCues?: ReadonlyArray<ObjectCue>,
 *   phrase?: string | null,
 * }>} entries
 * @param {{ size?: import('../scene/frame-sizes.js').FrameSize }} [options]
 *   size is the project's frame size; 16:9 when omitted (decision 0100).
 * @returns {{ ok: true, project: Project } | { ok: false, errors: ProjectError[] }}
 */
export function createProject(id, name, entries, options = {}) {
  const size = options.size ?? DEFAULT_FRAME_SIZE;
  if (!isFrameSize(size)) {
    return failed([{ code: 'field.invalid', path: '/size', message: `size must be {width, height} for one of ${frameSizeChoices()}.` }]);
  }
  if (entries.length === 0) {
    return failed([{ code: 'field.missing', path: '/scenes', message: 'At least one scene is required.' }]);
  }
  /** @type {ProjectScene[]} */
  const scenes = [];
  /** @type {Set<string>} */
  const ids = new Set();
  for (const entry of entries) {
    if (ids.has(entry.scene.id)) {
      return failed([{ code: 'scene.duplicate-id', path: '/scenes', message: `Scene id "${entry.scene.id}" is used more than once.` }]);
    }
    ids.add(entry.scene.id);
    const holdTicks = entry.holdTicks ?? 0;
    const seedTiming = entry.timing ?? authorTiming(resolveTimeline(entry.scene));
    const objectCues = entry.objectCues ?? deriveObjectCues(entry.scene, seedTiming);
    const applied = applyCues(entry.scene, objectCues, holdTicks);
    if (!applied.ok) return failed(applied.errors);
    const approval = entry.approval ?? /** @type {SceneApproval} */ ({ status: 'unapproved' });
    if (approval.status === 'approved') {
      const check = checkApprovalMatchesScene(approval, entry.scene);
      if (check.length > 0) return failed(check);
    }
    scenes.push({
      scene: entry.scene,
      timing: applied.timing,
      timeline: applied.timeline,
      approval,
      cueTicks: entry.cueTicks ?? 0,
      holdTicks,
      objectCues,
      phrase: entry.phrase ?? null,
      transitionIn: entry.transitionIn ?? 'wipe',
    });
  }
  return {
    ok: true,
    project: deepFreeze({
      schemaVersion: PROJECT_SCHEMA_VERSION,
      id,
      name,
      fps: 30,
      ticksPerSecond: 600,
      size: { width: size.width, height: size.height },
      directory: null,
      narration: null,
      narrationBytes: null,
      music: null,
      musicBytes: null,
      scenes,
    }),
  };
}

/**
 * Write an editable project folder. Never touches an existing renders/ tree.
 * @param {string} directory
 * @param {Project} project
 * @returns {{ ok: true, project: Project } | { ok: false, errors: ProjectError[] }}
 */
export function saveProject(directory, project) {
  let root;
  try {
    mkdirSync(directory, { recursive: true });
    root = realpathSync(directory);
  } catch {
    return failed([{ code: 'project.unwritable', path: '', message: `The project folder "${directory}" could not be created.` }]);
  }

  /** @type {import('./project-schema.js').ProjectSceneRef[]} */
  const sceneRefs = [];
  try {
    for (let i = 0; i < project.scenes.length; i += 1) {
      const entry = project.scenes[i];
      const sceneDirRel = `${SCENES_DIR}/${entry.scene.id}`;
      const sceneDir = join(root, SCENES_DIR, entry.scene.id);
      mkdirSync(sceneDir, { recursive: true });
      copySceneAssets(entry.scene, sceneDir);
      const manifest = sceneToManifest(entry.scene);
      // Compact JSON, same encoding as assemble (decision 0027).
      const manifestText = `${JSON.stringify(manifest)}\n`;
      writeFileSync(join(sceneDir, MANIFEST_FILE), manifestText, 'utf8');
      const manifestSha256 = createHash('sha256').update(manifestText).digest('hex');

      // Confirm the written handoff opens and matches the stroke plan.
      const imported = importPreparedScene(sceneDir);
      if (!imported.ok) {
        return failed(imported.errors.map((e) => ({ ...e, path: e.path ? `/scenes/${i}${e.path}` : `/scenes/${i}` })));
      }
      if (imported.scene.drawOrder.join('\0') !== entry.scene.drawOrder.join('\0')) {
        return failed([{ code: 'scene.write-mismatch', path: `/scenes/${i}`, message: `Scene "${entry.scene.id}" did not round-trip its draw order.` }]);
      }

      sceneRefs.push({
        id: entry.scene.id,
        name: entry.scene.name,
        order: i,
        source: { directory: sceneDirRel, manifest: MANIFEST_FILE, manifestSha256 },
        timing: {
          strokes: entry.timing.strokes.map((s) => ({ ...s })),
          durationTicks: entry.timing.durationTicks,
        },
        approval: cloneApproval(entry.approval),
        cueTicks: entry.cueTicks,
        holdTicks: entry.holdTicks,
        objectCues: entry.objectCues.map((c) => cloneObjectCue(c)),
        phrase: entry.phrase,
        transitionIn: entry.transitionIn,
      });
    }

    /** @type {NarrationRef | null} */
    let narration = project.narration;
    if (narration !== null) {
      mkdirSync(join(root, NARRATION_DIR), { recursive: true });
      const dest = join(root, ...narration.file.split('/'));
      const bytes = project.narrationBytes ?? (
        existsSync(dest) ? readFileSync(dest) : null
      );
      if (bytes === null && project.directory !== null) {
        const fromPrev = join(project.directory, ...narration.file.split('/'));
        if (existsSync(fromPrev)) {
          cpSync(fromPrev, dest);
        }
      } else if (bytes !== null) {
        writeFileSync(dest, bytes);
      }
      if (!existsSync(dest)) {
        return failed([{
          code: 'narration.missing',
          path: '/narration/file',
          message: `Narration file "${narration.file}" could not be written.`,
        }]);
      }
      const written = readFileSync(dest);
      const digest = createHash('sha256').update(written).digest('hex');
      if (digest !== narration.sha256) {
        return failed([{
          code: 'narration.changed',
          path: '/narration/sha256',
          message: 'Narration bytes do not match the saved digest.',
        }]);
      }
      narration = { ...narration };
    }

    let music = project.music;
    if (music !== null) {
      mkdirSync(join(root, MUSIC_DIR), { recursive: true });
      const dest = join(root, ...music.file.split('/'));
      const bytes = project.musicBytes ?? (existsSync(dest) ? readFileSync(dest) : null);
      if (bytes === null && project.directory !== null) {
        const fromPrev = join(project.directory, ...music.file.split('/'));
        if (existsSync(fromPrev)) cpSync(fromPrev, dest);
      } else if (bytes !== null) {
        writeFileSync(dest, bytes);
      }
      if (!existsSync(dest)) return failed([{ code: 'music.missing', path: '/music/file', message: `Music file "${music.file}" could not be written.` }]);
      const written = readFileSync(dest);
      if (createHash('sha256').update(written).digest('hex') !== music.sha256) {
        return failed([{ code: 'music.changed', path: '/music/sha256', message: 'Music bytes do not match the saved digest.' }]);
      }
      music = { ...music };
    }

    /** @type {ProjectDocument} */
    const document = {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      kind: PROJECT_KIND,
      id: project.id,
      name: project.name,
      fps: 30,
      ticksPerSecond: 600,
      size: { width: project.size.width, height: project.size.height },
      narration,
      music,
      scenes: sceneRefs,
    };
    const schemaErrors = validateProjectDocument(document);
    if (schemaErrors.length > 0) return failed(schemaErrors);

    // Compact JSON, same encoding as assembled handoffs (decision 0028).
    // Pretty-indent of the approved path copy pushes a filled Week 1 project
    // over the 4 MiB ceiling. Load still accepts a pretty-printed document.
    writeFileSync(join(root, PROJECT_FILE), `${JSON.stringify(document)}\n`, 'utf8');
    if (music === null) rmSync(join(root, MUSIC_DIR), { recursive: true, force: true });
    else {
      const directory = join(root, MUSIC_DIR);
      for (const name of readdirSync(directory)) {
        if (name !== music.file.slice(`${MUSIC_DIR}/`.length)) rmSync(join(directory, name), { recursive: true, force: true });
      }
    }
  } catch (e) {
    return failed([{ code: 'project.unwritable', path: '', message: `Could not write the project: ${/** @type {Error} */ (e).message}` }]);
  }

  return loadProject(root);
}

/**
 * Open a project folder. Validates the document and every scene before returning.
 * @param {string} directory
 * @returns {LoadResult}
 */
export function loadProject(directory) {
  let root;
  try {
    root = realpathSync(directory);
  } catch {
    return failed([{ code: 'project.unreadable', path: '', message: `The project folder "${directory}" could not be opened.` }]);
  }

  // Frozen render snapshots are not an editable project.
  const projectPath = join(root, PROJECT_FILE);
  if (!existsSync(projectPath)) {
    if (existsSync(join(root, RENDERS_DIR))) {
      return failed([{
        code: 'project.not-editable',
        path: `/${PROJECT_FILE}`,
        message: `This folder has "${RENDERS_DIR}/" but no ${PROJECT_FILE}. Frozen render snapshots are not an editable project.`,
      }]);
    }
    return failed([{
      code: 'project.missing',
      path: `/${PROJECT_FILE}`,
      message: `The folder has no ${PROJECT_FILE}; it is not an Animation Studio project.`,
    }]);
  }

  let raw;
  try {
    raw = readFileSync(projectPath);
  } catch {
    return failed([{ code: 'project.unreadable', path: `/${PROJECT_FILE}`, message: `${PROJECT_FILE} could not be read.` }]);
  }
  // The ceiling is the compact document (decision 0028). A previously saved
  // pretty-printed file can sit over 4 MiB while its compact form does not.
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(raw.toString('utf8'));
  } catch (e) {
    if (raw.byteLength > PROJECT_LIMITS.documentBytes) {
      return failed([{ code: 'limit.exceeded', path: `/${PROJECT_FILE}`, message: `${PROJECT_FILE} is larger than ${PROJECT_LIMITS.documentBytes} bytes.` }]);
    }
    return failed([{ code: 'project.invalid-json', path: `/${PROJECT_FILE}`, message: `${PROJECT_FILE} is not valid JSON: ${/** @type {Error} */ (e).message}` }]);
  }
  if (raw.byteLength > PROJECT_LIMITS.documentBytes) {
    const compactBytes = Buffer.byteLength(`${JSON.stringify(parsed)}\n`);
    if (compactBytes > PROJECT_LIMITS.documentBytes) {
      return failed([{ code: 'limit.exceeded', path: `/${PROJECT_FILE}`, message: `${PROJECT_FILE} is larger than ${PROJECT_LIMITS.documentBytes} bytes.` }]);
    }
  }

  const schemaErrors = validateProjectDocument(parsed);
  if (schemaErrors.length > 0) return failed(schemaErrors);

  const migrated = migrateProjectDocument(/** @type {ProjectDocument} */ (parsed));
  if (!migrated.ok) return failed(migrated.errors);
  const document = migrated.document;

  /** @type {ProjectScene[]} */
  const scenes = [];
  for (let i = 0; i < document.scenes.length; i += 1) {
    const ref = document.scenes[i];
    const sceneDir = join(root, ...ref.source.directory.split('/'));
    if (!existsSync(sceneDir)) {
      return failed([{
        code: 'source.missing',
        path: `/scenes/${i}/source/directory`,
        message: `Required scene folder "${ref.source.directory}" is missing.`,
      }]);
    }

    const imported = importPreparedScene(sceneDir);
    if (!imported.ok) {
      return failed(imported.errors.map((e) => ({
        code: e.code,
        path: e.path ? `/scenes/${i}${e.path}` : `/scenes/${i}`,
        message: e.message,
      })));
    }

    let manifestBytes;
    try {
      manifestBytes = readFileSync(join(sceneDir, MANIFEST_FILE));
    } catch {
      return failed([{
        code: 'source.missing',
        path: `/scenes/${i}/source/manifest`,
        message: `Required file "${ref.source.directory}/${MANIFEST_FILE}" is missing.`,
      }]);
    }
    const digest = createHash('sha256').update(manifestBytes).digest('hex');
    if (digest !== ref.source.manifestSha256) {
      return failed([{
        code: 'source.changed',
        path: `/scenes/${i}/source/manifestSha256`,
        message: `Scene "${ref.id}" handoff no longer matches the saved project (hash mismatch).`,
      }]);
    }

    // Keep the project scene id as the stable identity even when the handoff's
    // sceneId was copied from a shared fixture.
    const scene = withSceneIdentity(imported.scene, ref.id, ref.name);
    const timed = timelineFromAuthored(scene, ref.timing);
    if (!timed.ok) {
      return failed(timed.errors.map((e) => ({ ...e, path: e.path.startsWith('/timing') ? `/scenes/${i}${e.path}` : e.path })));
    }
    if (ref.approval.status === 'approved') {
      const check = checkApprovalMatchesScene(ref.approval, scene);
      if (check.length > 0) {
        return failed(check.map((e) => ({ ...e, path: e.path.startsWith('/approval') ? `/scenes/${i}${e.path}` : e.path })));
      }
    }
    const objectCues = ref.objectCues.length > 0
      ? ref.objectCues.map((c) => cloneObjectCue(c))
      : deriveObjectCues(scene, ref.timing);
    scenes.push({
      scene,
      timing: {
        strokes: ref.timing.strokes.map((s) => ({ ...s })),
        durationTicks: ref.timing.durationTicks,
      },
      timeline: withTimelineComposeHidden(withTimelineReveals(timed.timeline, objectCues), scene),
      approval: cloneApproval(ref.approval),
      cueTicks: ref.cueTicks,
      holdTicks: ref.holdTicks,
      objectCues,
      phrase: ref.phrase ?? null,
      transitionIn: ref.transitionIn ?? 'wipe',
    });
  }

  /** @type {NarrationRef | null} */
  let narration = document.narration;
  /** @type {Buffer | null} */
  let narrationBytes = null;
  if (narration !== null) {
    const wavPath = join(root, ...narration.file.split('/'));
    if (!existsSync(wavPath)) {
      return failed([{
        code: 'narration.missing',
        path: '/narration/file',
        message: `Required narration file "${narration.file}" is missing.`,
      }]);
    }
    try {
      narrationBytes = readFileSync(wavPath);
    } catch {
      return failed([{
        code: 'narration.unreadable',
        path: '/narration/file',
        message: `Narration file "${narration.file}" could not be read.`,
      }]);
    }
    if (narrationBytes.byteLength > PROJECT_LIMITS.narrationBytes) {
      return failed([{
        code: 'limit.exceeded',
        path: '/narration',
        message: `Narration is larger than ${PROJECT_LIMITS.narrationBytes} bytes.`,
      }]);
    }
    const digest = createHash('sha256').update(narrationBytes).digest('hex');
    if (digest !== narration.sha256) {
      return failed([{
        code: 'narration.changed',
        path: '/narration/sha256',
        message: 'Narration file no longer matches the saved project (hash mismatch).',
      }]);
    }
  }

  /** @type {import('./project-schema.js').MusicRef | null} */
  const music = document.music;
  /** @type {Buffer | null} */
  let musicBytes = null;
  if (music !== null) {
    const musicPath = join(root, ...music.file.split('/'));
    if (!existsSync(musicPath)) return failed([{ code: 'music.missing', path: '/music/file', message: `Required music file "${music.file}" is missing.` }]);
    musicBytes = readFileSync(musicPath);
    if (musicBytes.byteLength > PROJECT_LIMITS.musicBytes) return failed([{ code: 'limit.exceeded', path: '/music', message: `Music is larger than ${PROJECT_LIMITS.musicBytes} bytes.` }]);
    if (createHash('sha256').update(musicBytes).digest('hex') !== music.sha256) return failed([{ code: 'music.changed', path: '/music/sha256', message: 'Music file no longer matches the saved project (hash mismatch).' }]);
  }

  return {
    ok: true,
    project: deepFreeze({
      schemaVersion: document.schemaVersion,
      id: document.id,
      name: document.name,
      fps: document.fps,
      ticksPerSecond: document.ticksPerSecond,
      size: { width: document.size.width, height: document.size.height },
      directory: root,
      narration,
      narrationBytes,
      music,
      musicBytes,
      scenes,
    }),
  };
}

/**
 * Replace one scene's stroke plan and re-apply its authored cues and hold.
 * @param {Project} project
 * @param {string} sceneId
 * @param {Scene} scene
 * @param {SceneApproval} [approval]
 * @returns {{ ok: true, project: Project } | { ok: false, errors: ProjectError[] }}
 */
export function reviseProjectScene(project, sceneId, scene, approval) {
  const index = project.scenes.findIndex((s) => s.scene.id === sceneId);
  if (index < 0) {
    return failed([{ code: 'scene.unknown', path: '/scenes', message: `This project has no scene "${sceneId}".` }]);
  }
  if (scene.id !== sceneId) {
    return failed([{ code: 'scene.identity', path: '/scenes', message: `Revised scene id must stay "${sceneId}".` }]);
  }
  const previous = project.scenes[index];
  // Keep cues that still name a layer in the revised scene; fill any new layers
  // from the engine's natural starts so a draw-order edit does not wipe timing.
  const natural = deriveObjectCues(scene, authorTiming(resolveTimeline(scene)));
  const kept = new Map(previous.objectCues
    .filter((c) => scene.layers.some((l) => l.id === c.layerId))
    .map((c) => [c.layerId, c]));
  const objectCues = natural.map((c) => {
    const prior = kept.get(c.layerId);
    if (!prior) return cloneObjectCue(c);
    return {
      layerId: c.layerId,
      cueTicks: prior.cueTicks,
      drawDurationTicks: prior.drawDurationTicks ?? null,
      reveal: prior.reveal ? { ...prior.reveal } : cloneObjectCue(c).reveal,
      anchor: prior.anchor ? { wordIndex: prior.anchor.wordIndex } : null,
      ...(prior.anchor && prior.anchorPicked === true ? { anchorPicked: /** @type {const} */ (true) } : {}),
      ...(prior.anchor && prior.anchorPicked === true && prior.anchorMoved === true ? { anchorMoved: /** @type {const} */ (true) } : {}),
      ...(prior.anchor && prior.anchorPicked === true && prior.anchorMatchedTicks !== undefined ? { anchorMatchedTicks: prior.anchorMatchedTicks } : {}),
    };
  });
  const applied = applyCues(scene, objectCues, previous.holdTicks);
  if (!applied.ok) return failed(applied.errors);
  const nextApproval = approval ?? previous.approval;
  if (nextApproval.status === 'approved') {
    const check = checkApprovalMatchesScene(nextApproval, scene);
    if (check.length > 0) return failed(check);
  }
  const scenes = project.scenes.map((entry, i) => (i === index
    ? {
      scene,
      timing: applied.timing,
      timeline: applied.timeline,
      approval: cloneApproval(nextApproval),
      cueTicks: previous.cueTicks,
      holdTicks: previous.holdTicks,
      objectCues,
      phrase: previous.phrase,
      transitionIn: previous.transitionIn,
    }
    : entry));
  return {
    ok: true,
    project: deepFreeze({
      ...project,
      scenes,
    }),
  };
}

/**
 * @param {Scene} scene
 * @returns {Record<string, unknown>}
 */
function sceneToManifest(scene) {
  return {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    sceneId: scene.id,
    name: scene.name,
    canvas: { width: scene.canvas.width, height: scene.canvas.height },
    colorRoles: { ...scene.colorRoles },
    reference: { file: scene.reference.file },
    layers: scene.layers.map((l) => ({
      id: l.id,
      name: l.name,
      kind: 'raster',
      file: l.file,
      bounds: { ...l.bounds },
      offsetX: l.offsetX ?? 0,
      offsetY: l.offsetY ?? 0,
      ...(l.hidden === true ? { hidden: true } : {}),
      ...(l.locked === true ? { locked: true } : {}),
      ...(typeof l.drawNumber === 'number' ? { drawNumber: l.drawNumber } : {}),
      ...(l.transform ? {
        transform: serializeLayerTransform(normalizeLayerTransform(l.transform)),
      } : {}),
    })),
    paths: scene.paths.map((p) => ({
      id: p.id,
      layerId: p.layerId,
      type: p.type,
      pass: p.pass,
      colorRole: p.colorRole,
      points: p.points.map((pt) => [pt[0], pt[1]]),
    })),
    drawOrder: [...scene.drawOrder],
  };
}

/**
 * Copy every file the scene references into the destination scene folder.
 * @param {Scene} scene
 * @param {string} destDir
 */
function copySceneAssets(scene, destDir) {
  const sourceRoot = scene.source.directory;
  const files = new Set([scene.reference.file, ...scene.layers.map((l) => l.file)]);
  for (const file of files) {
    const from = join(sourceRoot, ...file.split('/'));
    const to = join(destDir, ...file.split('/'));
    mkdirSync(dirname(to), { recursive: true });
    // Same path when re-saving into the scene's own folder.
    if (normalizePath(from) === normalizePath(to)) continue;
    cpSync(from, to);
  }
}

/** @param {string} p */
function normalizePath(p) {
  try { return realpathSync(p); } catch { return p.split(sep).join('/'); }
}

/**
 * @param {Scene} scene
 * @param {string} id
 * @param {string} name
 * @returns {Scene}
 */
function withSceneIdentity(scene, id, name) {
  if (scene.id === id && scene.name === name) return scene;
  return deepFreeze({ ...scene, id, name });
}

/**
 * @param {SceneApproval} approval
 * @param {Scene} scene
 * @returns {ProjectError[]}
 */
function checkApprovalMatchesScene(approval, scene) {
  if (approval.status !== 'approved') return [];
  /** @type {ProjectError[]} */
  const errors = [];
  if (approval.sceneId !== scene.id) {
    errors.push({ code: 'approval.invalid', path: '/approval/sceneId', message: 'Approved plan sceneId does not match the scene.' });
  }
  if (approval.drawOrder.join('\0') !== scene.drawOrder.join('\0')) {
    errors.push({ code: 'approval.mismatch', path: '/approval/drawOrder', message: 'Approved plan draw order does not match the scene stroke plan.' });
  }
  if (approval.paths.length !== scene.paths.length) {
    errors.push({ code: 'approval.mismatch', path: '/approval/paths', message: 'Approved plan path count does not match the scene.' });
  } else {
    const byId = new Map(scene.paths.map((p) => [p.id, p]));
    for (const path of approval.paths) {
      const current = byId.get(path.id);
      if (!current || current.points.length !== path.points.length
        || current.points.some((pt, i) => pt[0] !== path.points[i][0] || pt[1] !== path.points[i][1])) {
        errors.push({ code: 'approval.mismatch', path: '/approval/paths', message: `Approved path "${path.id}" does not match the scene stroke plan.` });
        break;
      }
    }
  }
  return errors;
}

/** @param {SceneApproval} approval @returns {SceneApproval} */
function cloneApproval(approval) {
  if (approval.status === 'unapproved') return { status: 'unapproved' };
  return {
    status: 'approved',
    sceneId: approval.sceneId,
    sourceSha256: approval.sourceSha256,
    paths: approval.paths.map((p) => ({
      ...p,
      points: p.points.map((pt) => /** @type {const} */ ([pt[0], pt[1]])),
    })),
    drawOrder: [...approval.drawOrder],
    reviewedRegions: approval.reviewedRegions.map((r) => ({ ...r })),
    revision: approval.revision,
  };
}

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepFreeze(value) {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)
    || ArrayBuffer.isView(value)) {
    return value;
  }
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}
