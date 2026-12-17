// @ts-check
// Freeze and reload a read-only render snapshot (decision record 0010).
//
// The snapshot is a self-contained bundle under renders/<id>/ beside the
// editable project. Freezing never rewrites project.json or scenes/; loading a
// snapshot never reads the editable project. Missing assets and unapproved
// plans refuse the freeze with named reasons.

import { createHash } from 'node:crypto';
import {
  cpSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPreparedScene } from '../scene/import-prepared-scene.js';
import { MANIFEST_FILE, SUPPORTED_SCHEMA_VERSION } from '../scene/handoff-schema.js';
import { normalizeLayerTransform, serializeLayerTransform } from '../scene/layer-transform.js';
import { DEFAULT_PEN_MANIFEST, loadPenAsset } from '../scene/pen.js';
import { RENDERS_DIR } from './project-schema.js';
import { withTimelineComposeHidden } from './layers.js';
import { cloneObjectCue, withTimelineReveals } from './reveal.js';
import { migrateSnapshotDocument } from './snapshot-migrate.js';
import { timelineFromAuthored } from './timing.js';
import {
  DEFAULT_EXPORT_SETTINGS, SNAPSHOT_FILE, SNAPSHOT_FONTS_DIR, SNAPSHOT_KIND,
  SNAPSHOT_LIMITS, SNAPSHOT_NARRATION_DIR, SNAPSHOT_PEN_DIR, SNAPSHOT_SCENES_DIR,
  SNAPSHOT_SCHEMA_VERSION, validateSnapshotDocument,
} from './snapshot-schema.js';

/**
 * @typedef {import('./io.js').Project} Project
 * @typedef {import('./io.js').ProjectScene} ProjectScene
 * @typedef {import('./project-schema.js').SceneApproval} SceneApproval
 * @typedef {import('./snapshot-schema.js').SnapshotDocument} SnapshotDocument
 * @typedef {import('./snapshot-schema.js').SnapshotError} SnapshotError
 * @typedef {import('./snapshot-schema.js').ExportSettings} ExportSettings
 * @typedef {import('./snapshot-schema.js').EngineIdentity} EngineIdentity
 * @typedef {import('./snapshot-schema.js').FontPin} FontPin
 * @typedef {import('./snapshot-schema.js').PenPin} PenPin
 * @typedef {import('./snapshot-schema.js').InputIdentities} InputIdentities
 * @typedef {import('../scene/import-prepared-scene.js').Scene} Scene
 * @typedef {{
 *   document: SnapshotDocument,
 *   directory: string,
 *   scenes: ReadonlyArray<ProjectScene>,
 *   narrationBytes: Buffer | null,
 *   musicBytes: Buffer | null,
 * }} RenderSnapshot
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENGINE_MODULE_PATHS = Object.freeze({
  resolveTimeline: join(ROOT, 'src', 'scene', 'timeline.js'),
  renderFrame: join(ROOT, 'src', 'scene', 'render-frame.js'),
  mixPlan: join(ROOT, 'src', 'scene', 'mix-plan.js'),
});

/** @param {SnapshotError[]} errors @returns {{ ok: false, errors: SnapshotError[] }} */
const failed = (errors) => ({ ok: false, errors });

/**
 * Pin the engine build used for preview and later export.
 * @returns {EngineIdentity}
 */
export function engineIdentity() {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  return Object.freeze({
    name: typeof pkg.name === 'string' ? pkg.name : 'animation-studio',
    version: typeof pkg.version === 'string' ? pkg.version : '0.0.0',
    modules: Object.freeze({
      resolveTimeline: fileSha256(ENGINE_MODULE_PATHS.resolveTimeline),
      renderFrame: fileSha256(ENGINE_MODULE_PATHS.renderFrame),
      mixPlan: fileSha256(ENGINE_MODULE_PATHS.mixPlan),
    }),
  });
}

/**
 * Report every blocker that would prevent freezing a final snapshot.
 * Does not write disk and does not change the project.
 * @param {Project} project
 * @param {ReadonlyArray<FontPin>} [fonts]
 * @returns {SnapshotError[]}
 */
export function preflightFreeze(project, fonts = []) {
  /** @type {SnapshotError[]} */
  const errors = [];
  /** @param {string} code @param {string} path @param {string} message */
  const fail = (code, path, message) => {
    if (errors.length < SNAPSHOT_LIMITS.errors) errors.push({ code, path, message });
  };

  if (project.directory === null) {
    fail('snapshot.unsaved', '',
      'Save the project to a folder before freezing a render snapshot.');
  }

  if (project.scenes.length === 0) {
    fail('field.missing', '/scenes', 'At least one scene is required.');
  }

  project.scenes.forEach((entry, i) => {
    const at = `/scenes/${i}`;
    if (entry.approval.status !== 'approved') {
      fail('snapshot.unapproved', `${at}/approval`,
        `Scene "${entry.scene.id}" is awaiting approval and cannot be frozen.`);
    } else {
      for (const err of checkApprovalMatchesScene(entry.approval, entry.scene)) {
        fail(err.code, `${at}${err.path}`, err.message);
      }
    }
    for (const err of checkSceneAssetsPresent(entry.scene, at)) {
      fail(err.code, err.path, err.message);
    }
  });

  if (project.narration !== null) {
    if (project.narrationBytes === null && project.directory === null) {
      fail('narration.missing', '/narration', 'Narration bytes are not available to freeze.');
    } else if (project.narrationBytes === null && project.directory !== null) {
      const wavPath = join(project.directory, ...project.narration.file.split('/'));
      if (!existsSync(wavPath)) {
        fail('narration.missing', '/narration/file',
          `Required narration file "${project.narration.file}" is missing.`);
      }
    } else if (project.narrationBytes !== null) {
      const digest = createHash('sha256').update(project.narrationBytes).digest('hex');
      if (digest !== project.narration.sha256) {
        fail('narration.changed', '/narration/sha256',
          'Narration bytes do not match the saved digest.');
      }
    }
  }
  if (project.music !== null) {
    const musicPath = project.directory === null ? null : join(project.directory, ...project.music.file.split('/'));
    if (project.musicBytes === null && (musicPath === null || !existsSync(musicPath))) {
      fail('music.missing', '/music/file', `Required music file "${project.music.file}" is missing.`);
    } else {
      const bytes = project.musicBytes ?? readFileSync(/** @type {string} */ (musicPath));
      if (bytes.byteLength > 64 * 1024 * 1024 || createHash('sha256').update(bytes).digest('hex') !== project.music.sha256) {
        fail('music.changed', '/music/sha256', 'Music bytes exceed the file limit or do not match the saved digest.');
      }
    }
  }

  fonts.forEach((font, i) => {
    if (!font.file || !font.sha256) {
      fail('font.missing', `/fonts/${i}`, `Font "${font.id ?? i}" is missing a file or digest.`);
    }
  });

  const pen = loadPenAsset(DEFAULT_PEN_MANIFEST);
  if (!pen.ok) {
    for (const err of pen.errors) fail(err.code, err.path, err.message);
  }

  return errors;
}

/**
 * Freeze the open project's inputs into a self-contained read-only bundle.
 * Leaves the editable project files untouched.
 * @param {Project} project
 * @param {string} snapshotId
 * @param {{ fonts?: ReadonlyArray<FontPin>, export?: Partial<ExportSettings>, penManifest?: string | null }} [options]
 * @returns {{ ok: true, snapshot: RenderSnapshot } | { ok: false, errors: SnapshotError[] }}
 */
export function freezeRenderSnapshot(project, snapshotId, options = {}) {
  if (!/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(snapshotId)) {
    return failed([{
      code: 'field.invalid',
      path: '/id',
      message: 'snapshot id must be a stable identifier.',
    }]);
  }

  const fonts = options.fonts ?? [];
  const blockers = preflightFreeze(project, fonts);
  if (blockers.length > 0) return failed(blockers);
  if (project.directory === null) {
    return failed([{
      code: 'snapshot.unsaved',
      path: '',
      message: 'Save the project to a folder before freezing a render snapshot.',
    }]);
  }

  // An export is the size of its project (decisions 0100, 0101).
  const { width, height } = project.size;
  const exportSettings = Object.freeze({
    ...DEFAULT_EXPORT_SETTINGS,
    width,
    height,
    ...(options.export ?? {}),
  });
  if (exportSettings.width !== width || exportSettings.height !== height
    || exportSettings.fps !== 30 || exportSettings.format !== 'mp4'
    || exportSettings.videoCodec !== 'h264' || exportSettings.audioCodec !== 'aac'
    || exportSettings.ticksPerSecond !== 600) {
    return failed([{
      code: 'export.invalid',
      path: '/export',
      message: `Export settings must be ${width}×${height} (the project's size), 30 fps, mp4/h264/aac.`,
    }]);
  }

  // The pen is checked for this size before anything is written, so a hand whose
  // arm is too short leaves the project and its earlier renders as they were.
  const penManifest = options.penManifest === undefined
    ? DEFAULT_PEN_MANIFEST
    : options.penManifest;
  const loadedPen = penManifest === null ? null : loadPenAsset(penManifest, { frame: project.size });
  if (loadedPen !== null && !loadedPen.ok) return failed(loadedPen.errors);

  let projectRoot;
  try {
    projectRoot = realpathSync(project.directory);
  } catch {
    return failed([{
      code: 'project.unreadable',
      path: '',
      message: `The project folder "${project.directory}" could not be opened.`,
    }]);
  }

  const snapshotDir = join(projectRoot, RENDERS_DIR, snapshotId);
  if (existsSync(snapshotDir)) {
    return failed([{
      code: 'snapshot.exists',
      path: `/${RENDERS_DIR}/${snapshotId}`,
      message: `A snapshot named "${snapshotId}" already exists. Choose a new id; frozen cuts are immutable.`,
    }]);
  }

  const engine = engineIdentity();
  /** @type {string | null} */
  let staging = null;
  try {
    mkdirSync(join(projectRoot, RENDERS_DIR), { recursive: true });
    staging = `${snapshotDir}.tmp-${process.pid}-${Date.now()}`;
    mkdirSync(staging, { recursive: true });
    mkdirSync(join(staging, SNAPSHOT_SCENES_DIR), { recursive: true });
    mkdirSync(join(staging, SNAPSHOT_FONTS_DIR), { recursive: true });

    /** @type {import('./snapshot-schema.js').SnapshotSceneRef[]} */
    const sceneRefs = [];
    for (let i = 0; i < project.scenes.length; i += 1) {
      const entry = project.scenes[i];
      const sceneDirRel = `${SNAPSHOT_SCENES_DIR}/${entry.scene.id}`;
      const sceneDir = join(staging, SNAPSHOT_SCENES_DIR, entry.scene.id);
      mkdirSync(sceneDir, { recursive: true });
      copySceneAssets(entry.scene, sceneDir);
      const manifest = sceneToManifest(entry.scene);
      // Compact JSON — same as saveProject (decision 0027 / C033).
      const manifestText = `${JSON.stringify(manifest)}\n`;
      writeFileSync(join(sceneDir, MANIFEST_FILE), manifestText, 'utf8');
      const manifestSha256 = createHash('sha256').update(manifestText).digest('hex');

      const imported = importPreparedScene(sceneDir);
      if (!imported.ok) {
        rmSync(staging, { recursive: true, force: true });
        return failed(imported.errors.map((e) => ({
          code: e.code,
          path: e.path ? `/scenes/${i}${e.path}` : `/scenes/${i}`,
          message: e.message,
        })));
      }
      if (entry.approval.status !== 'approved') {
        rmSync(staging, { recursive: true, force: true });
        return failed([{
          code: 'snapshot.unapproved',
          path: `/scenes/${i}/approval`,
          message: `Scene "${entry.scene.id}" is awaiting approval and cannot be frozen.`,
        }]);
      }
      const match = checkApprovalMatchesScene(entry.approval, withSceneIdentity(imported.scene, entry.scene.id, entry.scene.name));
      if (match.length > 0) {
        rmSync(staging, { recursive: true, force: true });
        return failed(match.map((e) => ({ ...e, path: `/scenes/${i}${e.path}` })));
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
        approval: cloneApproved(entry.approval),
        cueTicks: entry.cueTicks,
        holdTicks: entry.holdTicks,
        transitionIn: entry.transitionIn,
        objectCues: entry.objectCues.map((c) => cloneObjectCue(c)),
      });
    }

    /** @type {import('./project-schema.js').NarrationRef | null} */
    let narration = null;
    if (project.narration !== null) {
      mkdirSync(join(staging, SNAPSHOT_NARRATION_DIR), { recursive: true });
      const fileName = project.narration.file.split('/').pop() ?? 'voice.wav';
      const rel = `${SNAPSHOT_NARRATION_DIR}/${fileName}`;
      const dest = join(staging, ...rel.split('/'));
      const bytes = project.narrationBytes ?? readFileSync(join(projectRoot, ...project.narration.file.split('/')));
      writeFileSync(dest, bytes);
      const digest = createHash('sha256').update(bytes).digest('hex');
      if (digest !== project.narration.sha256) {
        rmSync(staging, { recursive: true, force: true });
        return failed([{
          code: 'narration.changed',
          path: '/narration/sha256',
          message: 'Narration bytes do not match the saved digest.',
        }]);
      }
      narration = {
        file: rel,
        sha256: digest,
        sampleRate: project.narration.sampleRate,
        channels: project.narration.channels,
        bitsPerSample: project.narration.bitsPerSample,
        durationTicks: project.narration.durationTicks,
        durationSamples: project.narration.durationSamples,
        words: project.narration.words === null ? null : project.narration.words.map((word) => ({
          text: word.text,
          startTicks: word.startTicks,
          endTicks: word.endTicks,
        })),
        wordsSource: project.narration.wordsSource === null ? null : {
          engine: project.narration.wordsSource.engine,
          model: project.narration.wordsSource.model,
          narrationSha256: project.narration.wordsSource.narrationSha256,
        },
      };
    }

    /** @type {FontPin[]} */
    const frozenFonts = [];
    for (const font of fonts) {
      const pinnedRel = font.file.startsWith(`${SNAPSHOT_FONTS_DIR}/`)
        ? font.file
        : `${SNAPSHOT_FONTS_DIR}/${font.file.split('/').pop()}`;
      const dest = join(staging, ...pinnedRel.split('/'));
      mkdirSync(dirname(dest), { recursive: true });
      const sourcePath = existsSync(font.file)
        ? font.file
        : join(projectRoot, font.file);
      if (!existsSync(sourcePath)) {
        rmSync(staging, { recursive: true, force: true });
        return failed([{
          code: 'font.missing',
          path: `/fonts/${font.id}`,
          message: `Font file for "${font.id}" could not be found.`,
        }]);
      }
      cpSync(sourcePath, dest);
      const digest = createHash('sha256').update(readFileSync(dest)).digest('hex');
      if (digest !== font.sha256) {
        rmSync(staging, { recursive: true, force: true });
        return failed([{
          code: 'font.changed',
          path: `/fonts/${font.id}`,
          message: `Font "${font.id}" does not match its pinned digest.`,
        }]);
      }
      frozenFonts.push({
        id: font.id,
        file: pinnedRel,
        sha256: digest,
        family: font.family,
      });
    }

    /** @type {PenPin | null} */
    let frozenPen = null;
    if (loadedPen !== null) {
      mkdirSync(join(staging, SNAPSHOT_PEN_DIR), { recursive: true });
      const penFileName = loadedPen.pen.file.split('/').pop() ?? 'pen.png';
      const pinnedRel = `${SNAPSHOT_PEN_DIR}/${penFileName}`;
      const dest = join(staging, ...pinnedRel.split('/'));
      writeFileSync(dest, loadedPen.pen.pngBytes);
      const digest = createHash('sha256').update(readFileSync(dest)).digest('hex');
      if (digest !== loadedPen.pen.sha256) {
        rmSync(staging, { recursive: true, force: true });
        return failed([{
          code: 'pen.changed',
          path: '/pen/sha256',
          message: `Pen "${loadedPen.pen.id}" does not match its digest after copy.`,
        }]);
      }
      /** @type {string | null} */
      let shadowFile = null;
      /** @type {string | null} */
      let shadowSha256 = null;
      if (loadedPen.pen.shadow) {
        const shadowName = loadedPen.pen.shadow.file.split('/').pop() ?? 'shadow.png';
        shadowFile = `${SNAPSHOT_PEN_DIR}/${shadowName}`;
        const shadowDest = join(staging, ...shadowFile.split('/'));
        writeFileSync(shadowDest, loadedPen.pen.shadow.pngBytes);
        shadowSha256 = createHash('sha256').update(readFileSync(shadowDest)).digest('hex');
        if (shadowSha256 !== loadedPen.pen.shadow.sha256) {
          rmSync(staging, { recursive: true, force: true });
          return failed([{
            code: 'pen.changed',
            path: '/pen/shadowSha256',
            message: `Pen "${loadedPen.pen.id}" shadow does not match its digest after copy.`,
          }]);
        }
      }
      frozenPen = {
        id: loadedPen.pen.id,
        file: pinnedRel,
        sha256: digest,
        tipAnchor: { ...loadedPen.pen.tipAnchor },
        rest: { ...loadedPen.pen.rest },
        liftOffset: { ...loadedPen.pen.liftOffset },
        scale: loadedPen.pen.scale,
        shadowFile,
        shadowSha256,
      };
    }

    /** @type {import('./project-schema.js').MusicRef | null} */
    let music = null;
    if (project.music !== null) {
      const name = project.music.file.split('/').pop() ?? 'track.wav';
      const rel = `music/${name}`;
      const dest = join(staging, ...rel.split('/'));
      mkdirSync(dirname(dest), { recursive: true });
      const bytes = project.musicBytes ?? readFileSync(join(projectRoot, ...project.music.file.split('/')));
      writeFileSync(dest, bytes);
      const digest = createHash('sha256').update(readFileSync(dest)).digest('hex');
      if (digest !== project.music.sha256) {
        rmSync(staging, { recursive: true, force: true });
        return failed([{ code: 'music.changed', path: '/music/sha256', message: 'Music bytes do not match their digest after copy.' }]);
      }
      music = { ...project.music, file: rel, sha256: digest };
    }
    const inputIdentities = buildInputIdentities(
      sceneRefs, narration, frozenFonts, engine, exportSettings, frozenPen, music,
    );

    /** @type {SnapshotDocument} */
    const document = {
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      kind: SNAPSHOT_KIND,
      id: snapshotId,
      projectId: project.id,
      projectName: project.name,
      projectSchemaVersion: project.schemaVersion,
      engine,
      fonts: frozenFonts,
      pen: frozenPen,
      export: exportSettings,
      narration,
      music,
      scenes: sceneRefs,
      inputIdentities,
    };

    const schemaErrors = validateSnapshotDocument(document);
    if (schemaErrors.length > 0) {
      rmSync(staging, { recursive: true, force: true });
      return failed(schemaErrors);
    }

    // Compact JSON, same encoding as project.json (decision 0028).
    writeFileSync(join(staging, SNAPSHOT_FILE), `${JSON.stringify(document)}\n`, 'utf8');
    try {
      renameSync(staging, snapshotDir);
    } catch {
      cpSync(staging, snapshotDir, { recursive: true });
      rmSync(staging, { recursive: true, force: true });
    }
    staging = null;
  } catch (e) {
    if (staging !== null) rmSync(staging, { recursive: true, force: true });
    return failed([{
      code: 'snapshot.unwritable',
      path: '',
      message: `Could not write the snapshot: ${/** @type {Error} */ (e).message}`,
    }]);
  }

  return loadRenderSnapshot(join(projectRoot, RENDERS_DIR, snapshotId));
}

/**
 * Open a frozen snapshot folder. Resolves bundled inputs without reading the
 * editable project document.
 * @param {string} directory path to renders/<id>/
 * @returns {{ ok: true, snapshot: RenderSnapshot } | { ok: false, errors: SnapshotError[] }}
 */
export function loadRenderSnapshot(directory) {
  let root;
  try {
    root = realpathSync(directory);
  } catch {
    return failed([{
      code: 'snapshot.unreadable',
      path: '',
      message: `The snapshot folder "${directory}" could not be opened.`,
    }]);
  }

  const snapshotPath = join(root, SNAPSHOT_FILE);
  if (!existsSync(snapshotPath)) {
    return failed([{
      code: 'snapshot.missing',
      path: `/${SNAPSHOT_FILE}`,
      message: `The folder has no ${SNAPSHOT_FILE}; it is not a render snapshot.`,
    }]);
  }

  let raw;
  try {
    raw = readFileSync(snapshotPath);
  } catch {
    return failed([{
      code: 'snapshot.unreadable',
      path: `/${SNAPSHOT_FILE}`,
      message: `${SNAPSHOT_FILE} could not be read.`,
    }]);
  }
  // The ceiling is the compact document (decision 0028). A previously saved
  // pretty-printed file can sit over 4 MiB while its compact form does not.
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(raw.toString('utf8'));
  } catch (e) {
    if (raw.byteLength > SNAPSHOT_LIMITS.documentBytes) {
      return failed([{
        code: 'limit.exceeded',
        path: `/${SNAPSHOT_FILE}`,
        message: `${SNAPSHOT_FILE} is larger than ${SNAPSHOT_LIMITS.documentBytes} bytes.`,
      }]);
    }
    return failed([{
      code: 'snapshot.invalid-json',
      path: `/${SNAPSHOT_FILE}`,
      message: `${SNAPSHOT_FILE} is not valid JSON: ${/** @type {Error} */ (e).message}`,
    }]);
  }
  if (raw.byteLength > SNAPSHOT_LIMITS.documentBytes) {
    const compactBytes = Buffer.byteLength(`${JSON.stringify(parsed)}\n`);
    if (compactBytes > SNAPSHOT_LIMITS.documentBytes) {
      return failed([{
        code: 'limit.exceeded',
        path: `/${SNAPSHOT_FILE}`,
        message: `${SNAPSHOT_FILE} is larger than ${SNAPSHOT_LIMITS.documentBytes} bytes.`,
      }]);
    }
  }

  const migrated = migrateSnapshotDocument(parsed);
  if (!migrated.ok) return failed(migrated.errors);
  const schemaErrors = validateSnapshotDocument(migrated.document);
  if (schemaErrors.length > 0) return failed(schemaErrors);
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
        message: `Required scene folder "${ref.source.directory}" is missing from the snapshot.`,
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
        message: `Scene "${ref.id}" handoff no longer matches the frozen snapshot (hash mismatch).`,
      }]);
    }
    const scene = withSceneIdentity(imported.scene, ref.id, ref.name);
    const match = checkApprovalMatchesScene(ref.approval, scene);
    if (match.length > 0) {
      return failed(match.map((e) => ({ ...e, path: `/scenes/${i}${e.path}` })));
    }
    const timed = timelineFromAuthored(scene, ref.timing);
    if (!timed.ok) {
      return failed(timed.errors.map((e) => ({
        ...e,
        path: e.path.startsWith('/timing') ? `/scenes/${i}${e.path}` : e.path,
      })));
    }
    const objectCues = ref.objectCues.map((c) => cloneObjectCue(c));
    scenes.push({
      scene,
      timing: {
        strokes: ref.timing.strokes.map((s) => ({ ...s })),
        durationTicks: ref.timing.durationTicks,
      },
      timeline: withTimelineComposeHidden(withTimelineReveals(timed.timeline, objectCues), scene),
      approval: cloneApproved(ref.approval),
      cueTicks: ref.cueTicks,
      holdTicks: ref.holdTicks,
      transitionIn: ref.transitionIn,
      objectCues,
    });
  }

  /** @type {Buffer | null} */
  let narrationBytes = null;
  if (document.narration !== null) {
    const wavPath = join(root, ...document.narration.file.split('/'));
    if (!existsSync(wavPath)) {
      return failed([{
        code: 'narration.missing',
        path: '/narration/file',
        message: `Required narration file "${document.narration.file}" is missing from the snapshot.`,
      }]);
    }
    narrationBytes = readFileSync(wavPath);
    const digest = createHash('sha256').update(narrationBytes).digest('hex');
    if (digest !== document.narration.sha256) {
      return failed([{
        code: 'narration.changed',
        path: '/narration/sha256',
        message: 'Narration file no longer matches the frozen snapshot (hash mismatch).',
      }]);
    }
  }

  let musicBytes = null;
  if (document.music !== null) {
    const musicPath = join(root, ...document.music.file.split('/'));
    if (!existsSync(musicPath)) return failed([{ code: 'music.missing', path: '/music/file', message: `Required music file "${document.music.file}" is missing from the snapshot.` }]);
    musicBytes = readFileSync(musicPath);
    if (createHash('sha256').update(musicBytes).digest('hex') !== document.music.sha256) {
      return failed([{ code: 'music.changed', path: '/music/sha256', message: 'Music file no longer matches the frozen snapshot (hash mismatch).' }]);
    }
  }

  for (let i = 0; i < document.fonts.length; i += 1) {
    const font = document.fonts[i];
    const fontPath = join(root, ...font.file.split('/'));
    if (!existsSync(fontPath)) {
      return failed([{
        code: 'font.missing',
        path: `/fonts/${i}`,
        message: `Required font "${font.id}" is missing from the snapshot.`,
      }]);
    }
    const digest = createHash('sha256').update(readFileSync(fontPath)).digest('hex');
    if (digest !== font.sha256) {
      return failed([{
        code: 'font.changed',
        path: `/fonts/${i}`,
        message: `Font "${font.id}" no longer matches the frozen digest.`,
      }]);
    }
  }

  if (document.pen !== null) {
    const penPath = join(root, ...document.pen.file.split('/'));
    if (!existsSync(penPath)) {
      return failed([{
        code: 'pen.missing',
        path: '/pen/file',
        message: `Required pen "${document.pen.id}" is missing from the snapshot.`,
      }]);
    }
    const digest = createHash('sha256').update(readFileSync(penPath)).digest('hex');
    if (digest !== document.pen.sha256) {
      return failed([{
        code: 'pen.changed',
        path: '/pen/sha256',
        message: `Pen "${document.pen.id}" no longer matches the frozen digest.`,
      }]);
    }
    if (document.pen.shadowFile !== null) {
      const shadowPath = join(root, ...document.pen.shadowFile.split('/'));
      if (!existsSync(shadowPath)) {
        return failed([{
          code: 'pen.missing',
          path: '/pen/shadowFile',
          message: `Required pen shadow for "${document.pen.id}" is missing from the snapshot.`,
        }]);
      }
      const shadowDigest = createHash('sha256').update(readFileSync(shadowPath)).digest('hex');
      if (shadowDigest !== document.pen.shadowSha256) {
        return failed([{
          code: 'pen.changed',
          path: '/pen/shadowSha256',
          message: `Pen "${document.pen.id}" shadow no longer matches the frozen digest.`,
        }]);
      }
    }
  }

  return {
    ok: true,
    snapshot: deepFreeze({
      document,
      directory: root,
      scenes,
      narrationBytes,
      musicBytes,
    }),
  };
}

/**
 * Stable digests that identify the frozen cut's inputs for before/after checks.
 * @param {ReadonlyArray<import('./snapshot-schema.js').SnapshotSceneRef>} scenes
 * @param {import('./project-schema.js').NarrationRef | null} narration
 * @param {ReadonlyArray<FontPin>} fonts
 * @param {EngineIdentity} engine
 * @param {ExportSettings} exportSettings
 * @param {PenPin | null} [pen]
 * @param {import('./project-schema.js').MusicRef | null} [music]
 * @returns {InputIdentities}
 */
export function buildInputIdentities(scenes, narration, fonts, engine, exportSettings, pen = null, music = null) {
  return Object.freeze({
    scenes: Object.freeze(scenes.map((scene) => Object.freeze({
      id: scene.id,
      manifestSha256: scene.source.manifestSha256,
      approvalRevision: scene.approval.revision,
      drawOrderSha256: sha256Text(scene.approval.drawOrder.join('\0')),
      timingSha256: sha256Text(JSON.stringify(scene.timing)),
      cueTicks: scene.cueTicks,
      holdTicks: scene.holdTicks,
      transitionIn: scene.transitionIn,
      objectCuesSha256: sha256Text(JSON.stringify(scene.objectCues)),
    }))),
    narrationSha256: narration === null ? null : narration.sha256,
    musicSha256: music === null ? null : music.sha256,
    fontsSha256: sha256Text(JSON.stringify(fonts)),
    penSha256: pen === null ? null : pen.sha256,
    engine,
    export: exportSettings,
  });
}

/** @param {string} path */
function fileSha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

/** @param {string} text */
function sha256Text(text) {
  return createHash('sha256').update(text).digest('hex');
}

/**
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
    if (normalizePath(from) === normalizePath(to)) continue;
    if (!existsSync(from)) {
      throw new Error(`Missing scene asset "${file}" for scene "${scene.id}".`);
    }
    cpSync(from, to);
  }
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
 * @param {Scene} scene
 * @param {string} at
 * @returns {SnapshotError[]}
 */
function checkSceneAssetsPresent(scene, at) {
  /** @type {SnapshotError[]} */
  const errors = [];
  const sourceRoot = scene.source.directory;
  const files = [
    { file: scene.reference.file, path: `${at}/reference` },
    ...scene.layers.map((l, i) => ({ file: l.file, path: `${at}/layers/${i}` })),
  ];
  for (const item of files) {
    const full = join(sourceRoot, ...item.file.split('/'));
    if (!existsSync(full)) {
      errors.push({
        code: 'source.missing',
        path: item.path,
        message: `Required asset "${item.file}" for scene "${scene.id}" is missing.`,
      });
    }
  }
  return errors;
}

/**
 * @param {Extract<SceneApproval, { status: 'approved' }>} approval
 * @param {Scene} scene
 * @returns {SnapshotError[]}
 */
function checkApprovalMatchesScene(approval, scene) {
  /** @type {SnapshotError[]} */
  const errors = [];
  if (approval.sceneId !== scene.id) {
    errors.push({
      code: 'approval.invalid',
      path: '/approval/sceneId',
      message: 'Approved plan sceneId does not match the scene.',
    });
  }
  if (approval.drawOrder.join('\0') !== scene.drawOrder.join('\0')) {
    errors.push({
      code: 'approval.mismatch',
      path: '/approval/drawOrder',
      message: 'Approved plan draw order does not match the scene stroke plan.',
    });
  }
  if (approval.paths.length !== scene.paths.length) {
    errors.push({
      code: 'approval.mismatch',
      path: '/approval/paths',
      message: 'Approved plan path count does not match the scene.',
    });
  } else {
    const byId = new Map(scene.paths.map((p) => [p.id, p]));
    for (const path of approval.paths) {
      const current = byId.get(path.id);
      if (!current || current.points.length !== path.points.length
        || current.points.some((pt, i) => pt[0] !== path.points[i][0] || pt[1] !== path.points[i][1])) {
        errors.push({
          code: 'approval.mismatch',
          path: '/approval/paths',
          message: `Approved path "${path.id}" does not match the scene stroke plan.`,
        });
        break;
      }
    }
  }
  return errors;
}

/**
 * @param {Extract<SceneApproval, { status: 'approved' }>} approval
 */
function cloneApproved(approval) {
  return {
    status: /** @type {const} */ ('approved'),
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
 * @param {Scene} scene
 * @param {string} id
 * @param {string} name
 * @returns {Scene}
 */
function withSceneIdentity(scene, id, name) {
  if (scene.id === id && scene.name === name) return scene;
  return deepFreeze({ ...scene, id, name });
}

/** @param {string} p */
function normalizePath(p) {
  try { return realpathSync(p); } catch { return p.replace(/\\/g, '/'); }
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
