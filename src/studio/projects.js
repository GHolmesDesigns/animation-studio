// @ts-check
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { writeBlankSceneHandoff } from '../scene/blank-scene.js';
import { DEFAULT_FRAME_SIZE, frameSizeChoices, isFrameSize } from '../scene/frame-sizes.js';
import { timelineDragTargets } from '../project/timeline-drag.js';
import { EMPTY_SCENE_TICKS, sceneSequenceIssue } from '../project/scene-sequence.js';
import {
  hasAffineTransform,
  normalizeLayerTransform,
  transformedLayerBounds,
} from '../scene/layer-transform.js';
import {
  PROJECT_FILE, ProjectSession, RENDERS_DIR, SNAPSHOT_FILE, summarizeProject, videoDurationTicks,
} from '../project/index.js';
import { ticksToFrame } from '../scene/timeline.js';
import { commitStudioHistory, pruneStudioHistory, snapshotStudioTree } from './history.js';
import { resolveProjectPath, studioError } from './paths.js';
import { mixPlan } from '../scene/mix-plan.js';
import { homeProjectMetadata } from './home.js';

/**
 * @typedef {import('./paths.js').StudioError} StudioError
 * @typedef {import('../project/io.js').Project} Project
 */

/**
 * List freeze snapshot ids beside a project directory.
 * @param {string} projectDirectory
 * @returns {{ snapshots: string[] } | null}
 */
export function readFreezeState(projectDirectory) {
  const renders = join(projectDirectory, RENDERS_DIR);
  if (!existsSync(renders)) return null;
  let entries;
  try {
    entries = readdirSync(renders, { withFileTypes: true });
  } catch {
    return null;
  }
  const snapshots = entries
    .filter((entry) => entry.isDirectory() && existsSync(join(renders, entry.name, SNAPSHOT_FILE)))
    .map((entry) => entry.name)
    .sort();
  return snapshots.length > 0 ? { snapshots } : null;
}

/**
 * Word picker rows. An empty list means this project has no narration words.
 * @param {Project} project
 */
function narrationWords(project) {
  const words = project.narration?.words;
  if (!Array.isArray(words)) return [];
  return words.map((word, index) => ({
    index,
    text: word.text,
    startTicks: word.startTicks,
    endTicks: word.endTicks,
  }));
}

/**
 * Studio-facing summary built on summarizeProject.
 * @param {Project} project
 * @param {string} folderId
 */
export function studioProjectSummary(project, folderId) {
  const summary = summarizeProject(project);
  const durationTicks = videoDurationTicks(project);
  const dragTargets = timelineDragTargets(project);
  return {
    folderId,
    id: summary.id,
    name: summary.name,
    sceneCount: summary.scenes.length,
    size: summary.size,
    durationTicks,
    durationFrames: ticksToFrame(durationTicks),
    narration: summary.narration === null
      ? { status: /** @type {const} */ ('missing'), words: /** @type {const} */ ([]) }
      : {
        status: /** @type {const} */ ('present'),
        file: summary.narration.file,
        sha256: project.narration?.sha256,
        durationTicks: summary.narration.durationTicks,
        sampleRate: summary.narration.sampleRate,
        words: narrationWords(project),
      },
    music: summary.music === null
      ? { status: /** @type {const} */ ('missing') }
      : { status: /** @type {const} */ ('present'), ...summary.music },
    mixPlan: mixPlan({ narration: project.narration, music: project.music }),
    narrationOverrun: summary.narrationOverrun,
    sceneSequenceIssue: sceneSequenceIssue(project),
    timelineDrag: dragTargets,
    freeze: project.directory === null ? null : readFreezeState(project.directory),
    scenes: summary.scenes.map((scene) => {
      const entry = project.scenes.find((item) => item.scene.id === scene.id);
      const sceneLayers = [...(entry?.scene.layers ?? [])]
        .sort((a, b) => a.stackIndex - b.stackIndex);
      const layerNames = new Map(sceneLayers.map((layer) => [layer.id, layer.name]));
      const sceneCanvas = entry?.scene.canvas ?? { width: 0, height: 0 };
      const pathLayers = new Map((entry?.scene.paths ?? []).map((path) => [path.id, path.layerId]));
      const layersWithPaths = new Set(pathLayers.values());
      const drawEnds = new Map();
      for (const stroke of entry?.timing.strokes ?? []) {
        const layer = pathLayers.get(stroke.pathId);
        if (layer !== undefined) drawEnds.set(layer, Math.max(drawEnds.get(layer) ?? 0, stroke.endTicks));
      }
      return {
        id: scene.id,
        name: scene.name,
        order: scene.order,
        approval: scene.approval,
        durationTicks: scene.durationTicks,
        cueTicks: scene.cueTicks,
        holdTicks: scene.holdTicks,
        phrase: scene.phrase,
        transitionIn: scene.transitionIn,
        drawingOrder: (() => {
          const paths = new Map((entry?.scene.paths ?? []).map((path) => [path.id, path.layerId]));
          return [...new Set((entry?.scene.drawOrder ?? []).map((id) => paths.get(id)).filter((id) => id !== undefined))];
        })(),
        canvas: {
          width: sceneCanvas.width,
          height: sceneCanvas.height,
        },
        layers: sceneLayers.map((layer) => ({
          id: layer.id,
          name: layer.name,
          stackIndex: layer.stackIndex,
          hidden: layer.hidden === true,
          locked: layer.locked === true,
          hasPaths: (entry?.scene.paths ?? []).some((path) => path.layerId === layer.id),
          offsetX: layer.offsetX ?? 0,
          offsetY: layer.offsetY ?? 0,
          drawNumber: typeof layer.drawNumber === 'number' ? layer.drawNumber : null,
          transform: (() => {
            const t = normalizeLayerTransform(layer.transform);
            /** @type {Record<string, unknown>} */
            const out = {
              opacity: t.opacity,
              flipX: t.flipX === true,
              flipY: t.flipY === true,
            };
            if (hasAffineTransform(t)) {
              out.scaleX = t.scaleX;
              out.scaleY = t.scaleY;
              out.rotationDeg = t.rotationDeg;
              out.matrix = { a: t.matrix.a, b: t.matrix.b, c: t.matrix.c, d: t.matrix.d };
            }
            return out;
          })(),
          // Untransformed size for Arrange W/H → scale (hit-testing still uses bounds).
          contentBounds: {
            width: layer.bounds.width,
            height: layer.bounds.height,
          },
          bounds: transformedLayerBounds(
            layer.bounds,
            normalizeLayerTransform(layer.transform),
          ),
        })),
        objectCues: scene.objectCues.map((cue) => ({
          layerId: cue.layerId,
          name: layerNames.get(cue.layerId) || cue.layerId,
          cueTicks: cue.cueTicks,
          drawDurationTicks: cue.drawDurationTicks ?? null,
          ...(() => {
            const start = dragTargets.find((target) => target.kind === 'layer-start'
              && target.sceneId === scene.id && target.layerId === cue.layerId);
            const duration = dragTargets.find((target) => target.kind === 'layer-duration'
              && target.sceneId === scene.id && target.layerId === cue.layerId);
            return {
              earliestStartTicks: start?.min ?? null,
              latestStartTicks: start?.max ?? null,
              minimumDrawDurationTicks: duration?.min ?? null,
              maximumDrawDurationTicks: duration?.max ?? null,
            };
          })(),
          visibleFromTicks: cue.visibleFromTicks ?? null,
          drawEndTicks: cue.reveal?.mode === 'pop' ? cue.cueTicks : cue.reveal && cue.reveal.mode !== 'draw'
            ? cue.cueTicks + cue.reveal.durationTicks
            : (drawEnds.get(cue.layerId) ?? cue.visibleFromTicks ?? (layersWithPaths.has(cue.layerId) ? cue.cueTicks : 0)),
          reveal: cue.reveal?.mode ?? 'draw',
          anchor: cue.anchor == null ? null : { wordIndex: cue.anchor.wordIndex },
          ...(cue.anchor != null && cue.anchorPicked === true ? { anchorPicked: true } : {}),
          ...(cue.anchorMoved === true ? { anchorMoved: true } : {}),
          ...(cue.anchorMatchedTicks !== undefined ? { anchorMatchedTicks: cue.anchorMatchedTicks } : {}),
        })),
      };
    }),
  };
}

/**
 * @typedef {{
 *   folderId: string,
 *   name: string | null,
 *   sceneCount: number,
 *   narration: { status: 'present' | 'missing' },
 *   error: null,
 * } | {
 *   folderId: string,
 *   name: null,
 *   error: StudioError,
 * }} StudioProjectListRow
 */

/**
 * @param {string} projectsDir
 * @param {{ nowTicks?: number }} [options]
 * @returns {{
 *   ok: true,
 *   projectsDir: string,
 *   exists: boolean,
 *   projects: StudioProjectListRow[]
 * } | { ok: false, errors: StudioError[] }}
 */
export function listStudioProjects(projectsDir, options = {}) {
  if (!existsSync(projectsDir)) {
    return {
      ok: true,
      projectsDir,
      exists: false,
      projects: [],
      message: `The projects folder "${projectsDir}" does not exist yet. Create it and save a pilot project there.`,
    };
  }
  let entries;
  try {
    const st = statSync(projectsDir);
    if (!st.isDirectory()) {
      return {
        ok: false,
        errors: [studioError(
          'projects.invalid',
          '/projects',
          `STUDIO_PROJECTS_DIR "${projectsDir}" is not a folder.`,
        )],
      };
    }
    entries = readdirSync(projectsDir, { withFileTypes: true });
  } catch {
    return {
      ok: false,
      errors: [studioError(
        'projects.unreadable',
        '/projects',
        `The projects folder "${projectsDir}" could not be read.`,
      )],
    };
  }

  /** @type {StudioProjectListRow[]} */
  const projects = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const opened = openStudioProject(projectsDir, entry.name, options);
    if (opened.ok) {
      projects.push({
        folderId: entry.name,
        name: opened.summary.name,
        sceneCount: opened.summary.sceneCount,
        ...homeProjectMetadata(join(projectsDir, entry.name), opened.project),
        narration: { status: opened.summary.narration.status },
        error: null,
      });
    } else {
      const first = opened.errors[0] ?? studioError('project.invalid', '/project', 'Project failed validation.');
      // Traversal-safe listing only includes direct children; still report load errors.
      projects.push({ folderId: entry.name, name: null, error: first });
    }
  }
  projects.sort((a, b) => ('modifiedAt' in b ? b.modifiedAt ?? '' : '').localeCompare('modifiedAt' in a ? a.modifiedAt ?? '' : '') || a.folderId.localeCompare(b.folderId));
  return {
    ok: true,
    projectsDir,
    exists: true,
    projects,
    message: projects.length === 0
      ? `No saved projects in "${projectsDir}". Save a pilot project folder there to open it in the studio.`
      : null,
  };
}

/** @type {Map<string, { mtimeMs: number, opened: ReturnType<typeof openStudioProjectUncached> }>} */
const PROJECT_CACHE = new Map();

/**
 * @param {string} projectsDir
 * @param {string} projectId
 */
function projectCacheKey(projectsDir, projectId) {
  return `${projectsDir}\0${projectId}`;
}

/**
 * @param {ReadonlyArray<{ code: string, path: string, message: string, suggestedTicks?: number }>} errors
 * @returns {StudioError[]}
 */
function asStudioErrors(errors) {
  return errors.map((error) => ({
    code: error.code,
    path: error.path,
    message: error.message,
    ...(Number.isSafeInteger(error.suggestedTicks) ? { suggestedTicks: error.suggestedTicks } : {}),
  }));
}

/**
 * Open a project through ProjectSession so load, migration and validation stay shared.
 * @param {string} projectsDir
 * @param {string} projectId
 */
function openStudioProjectUncached(projectsDir, projectId) {
  const resolved = resolveProjectPath(projectsDir, projectId);
  if (!resolved.ok) return resolved;

  const session = new ProjectSession();
  const result = session.open(resolved.directory);
  if (!result.ok) {
    return {
      ok: /** @type {const} */ (false),
      errors: result.errors.map((error) => ({
        code: error.code,
        path: error.path,
        message: error.message,
      })),
    };
  }
  const project = session.project;
  if (project === null) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
  return {
    ok: /** @type {const} */ (true),
    session,
    project,
    summary: studioProjectSummary(project, resolved.id),
  };
}

/**
 * Open a project, reusing an in-process cache while `project.json` is unchanged
 * so scrubbing does not re-parse the handoff on every frame (decision 0015).
 * Steps older than 24 hours are pruned when `nowTicks` is passed.
 * @param {string} projectsDir
 * @param {string} projectId
 * @param {{ nowTicks?: number }} [options]
 */
export function openStudioProject(projectsDir, projectId, options = {}) {
  const resolved = resolveProjectPath(projectsDir, projectId);
  if (!resolved.ok) return resolved;
  if (Number.isInteger(options.nowTicks) && /** @type {number} */ (options.nowTicks) >= 0) {
    pruneStudioHistory(resolved.directory, /** @type {number} */ (options.nowTicks));
  }

  let mtimeMs = 0;
  try {
    mtimeMs = statSync(join(resolved.directory, PROJECT_FILE)).mtimeMs;
  } catch {
    return openStudioProjectUncached(projectsDir, projectId);
  }

  const cacheKey = projectCacheKey(projectsDir, resolved.id);
  const hit = PROJECT_CACHE.get(cacheKey);
  if (hit && hit.mtimeMs === mtimeMs && hit.opened.ok) return hit.opened;

  const opened = openStudioProjectUncached(projectsDir, projectId);
  if (opened.ok) PROJECT_CACHE.set(cacheKey, { mtimeMs, opened });
  else PROJECT_CACHE.delete(cacheKey);
  return opened;
}

/** Drop cached studio projects (tests). */
export function clearStudioProjectCache() {
  PROJECT_CACHE.clear();
}

/**
 * Open the project, run one ProjectSession timing edit, and save.
 * A refusal or failed save does not write. The preview cache is dropped after
 * a successful save so the next open reads the updated project.
 * @param {string} projectsDir
 * @param {string} projectId
 * @param {(session: ProjectSession) => { ok: true } | { ok: false, errors: ReadonlyArray<{ code: string, path: string, message: string }> }} edit
 * @param {{ label?: string, nowTicks?: number }} [options]
 * @returns {{ ok: true, summary: ReturnType<typeof studioProjectSummary> } | { ok: false, errors: StudioError[] }}
 */
export function applyStudioProjectEdit(projectsDir, projectId, edit, options = {}) {
  const resolved = resolveProjectPath(projectsDir, projectId);
  if (!resolved.ok) return resolved;

  const session = new ProjectSession();
  const opened = session.open(resolved.directory);
  if (!opened.ok) return { ok: false, errors: asStudioErrors(opened.errors) };

  // Snapshot before the edit. Scene adds write into the folder before save,
  // and a refusal must not leave a history entry or history files behind.
  const before = snapshotStudioTree(resolved.directory);
  const edited = edit(session);
  if (!edited.ok) return { ok: false, errors: asStudioErrors(edited.errors) };

  const saved = saveStudioSession(session, resolved.directory, before, options);
  if (!saved.ok) return { ok: false, errors: asStudioErrors(saved.errors) };

  PROJECT_CACHE.delete(projectCacheKey(projectsDir, resolved.id));
  const project = session.project;
  if (project === null) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/project', 'Project not found.')],
    };
  }
  return { ok: true, summary: studioProjectSummary(project, resolved.id) };
}

export const applyStudioTiming = applyStudioProjectEdit;

/**
 * Save a studio session and, only when that save succeeds, record one history
 * entry. `before` must be a snapshot taken before this write changed the folder.
 * A refused or failed save records nothing.
 * @param {ProjectSession} session
 * @param {string} directory
 * @param {import('./history.js').StudioTreeSnapshot} before
 * @param {{ label?: string, nowTicks?: number }} [options]
 */
export function saveStudioSession(session, directory, before, options = {}) {
  const saved = session.save(directory);
  if (!saved.ok) return saved;
  const recorded = commitStudioHistory(directory, before, options);
  if (!recorded.ok) return { ok: /** @type {const} */ (false), errors: recorded.errors };
  return saved;
}

/**
 * Create a blank project folder with one empty scene under the projects root.
 * @param {string} projectsDir
 * @param {string} folderId
 * @param {string} projectId
 * @param {string} name
 * @param {import('../scene/frame-sizes.js').FrameSize} [size] one of the five frame sizes (decision 0100)
 */
export function createStudioProject(projectsDir, folderId, projectId, name, size = DEFAULT_FRAME_SIZE) {
  if (!isFrameSize(size)) {
    return {
      ok: false,
      errors: [studioError('body.invalid', '/size', `size must be {width, height} for one of ${frameSizeChoices()}.`)],
    };
  }
  if (typeof folderId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(folderId)) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/folderId', 'Project not found.')],
    };
  }
  const folderCheck = resolveProjectPath(projectsDir, folderId);
  if (folderCheck.ok) {
    return {
      ok: false,
      errors: [studioError('project.exists', '/folderId', `A project folder "${folderId}" already exists.`)],
    };
  }
  if (!folderCheck.errors.some((e) => e.code === 'project.not-found')) {
    return folderCheck;
  }

  let rootReal;
  try {
    mkdirSync(projectsDir, { recursive: true });
    rootReal = realpathSync(projectsDir);
  } catch {
    return {
      ok: false,
      errors: [studioError(
        'projects.unreadable',
        '/projects',
        `The projects folder "${projectsDir}" could not be opened.`,
      )],
    };
  }

  const candidate = resolve(rootReal, folderId);
  const prefix = rootReal.endsWith(sep) ? rootReal : `${rootReal}${sep}`;
  if (candidate !== rootReal && !candidate.startsWith(prefix)) {
    return {
      ok: false,
      errors: [studioError('project.not-found', '/folderId', 'Project not found.')],
    };
  }
  if (existsSync(candidate)) {
    return {
      ok: false,
      errors: [studioError('project.exists', '/folderId', `A project folder "${folderId}" already exists.`)],
    };
  }

  const staging = mkdtempSync(join(tmpdir(), 'blank-project-'));
  try {
    const built = writeBlankSceneHandoff(staging, 'scn_001', 'Scene 1', size);
    if (!built.ok) {
      return { ok: false, errors: asStudioErrors(built.errors) };
    }
    const session = new ProjectSession();
    const created = session.create(projectId, name, [{ scene: built.scene, holdTicks: EMPTY_SCENE_TICKS }], { size });
    if (!created.ok) {
      return { ok: false, errors: asStudioErrors(created.errors) };
    }
    const saved = session.save(candidate);
    if (!saved.ok) {
      return { ok: false, errors: asStudioErrors(saved.errors) };
    }
    const project = session.project;
    if (project === null) {
      return {
        ok: false,
        errors: [studioError('project.not-found', '/project', 'Project not found.')],
      };
    }
    return { ok: true, summary: studioProjectSummary(project, folderId) };
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
