// @ts-check
// Schema for a frozen render snapshot (decision record 0010).
//
// A snapshot is external input on load: nothing here trusts its shape.
// Validation is pure and collects every problem it can find.

import { frameSizeChoices, isFrameSize } from '../scene/frame-sizes.js';
import { narrationWordErrors } from './narration-words.js';
import { normalizeObjectReveal } from './reveal.js';
import { validateAnchorProvenance } from './project-schema.js';

export const SNAPSHOT_SCHEMA_VERSION = 6;
export const SNAPSHOT_FILE = 'snapshot.json';
export const SNAPSHOT_KIND = 'animation-studio-render-snapshot';
export const SNAPSHOT_FONTS_DIR = 'fonts';
export const SNAPSHOT_SCENES_DIR = 'scenes';
export const SNAPSHOT_NARRATION_DIR = 'narration';
export const SNAPSHOT_MUSIC_DIR = 'music';
export const SNAPSHOT_PEN_DIR = 'pen';

export const SNAPSHOT_LIMITS = Object.freeze({
  documentBytes: 4 * 1024 * 1024,
  scenes: 50,
  nameLength: 200,
  errors: 50,
  fonts: 64,
});

/**
 * Default export settings for the pilot MP4. A freeze replaces the width and
 * height with the project's frame size (decision 0101).
 */
export const DEFAULT_EXPORT_SETTINGS = Object.freeze({
  width: 1920,
  height: 1080,
  fps: 30,
  format: /** @type {const} */ ('mp4'),
  videoCodec: /** @type {const} */ ('h264'),
  audioCodec: /** @type {const} */ ('aac'),
  ticksPerSecond: 600,
});

const ID = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const TICKS_PER_FRAME = 20;

/**
 * @typedef {{ code: string, path: string, message: string }} SnapshotError
 * @typedef {{
 *   width: number, height: number, fps: number,
 *   format: 'mp4', videoCodec: 'h264', audioCodec: 'aac',
 *   ticksPerSecond: number,
 * }} ExportSettings
 * @typedef {{ id: string, file: string, sha256: string, family: string }} FontPin
 * @typedef {{
 *   id: string,
 *   file: string,
 *   sha256: string,
 *   tipAnchor: { x: number, y: number },
 *   rest: { x: number, y: number },
 *   liftOffset: { x: number, y: number },
 *   scale: number,
 *   shadowFile: string | null,
 *   shadowSha256: string | null,
 * }} PenPin
 * @typedef {{
 *   name: string,
 *   version: string,
 *   modules: { resolveTimeline: string, renderFrame: string, mixPlan: string },
 * }} EngineIdentity
 * @typedef {{
 *   scenes: ReadonlyArray<{
 *     id: string,
 *     manifestSha256: string,
 *     approvalRevision: number,
 *     drawOrderSha256: string,
 *     timingSha256: string,
 *     cueTicks: number,
 *     holdTicks: number,
 *     transitionIn: 'wipe' | 'cut',
 *     objectCuesSha256: string,
 *   }>,
 *   narrationSha256: string | null,
 *   musicSha256: string | null,
 *   fontsSha256: string,
 *   penSha256: string | null,
 *   engine: EngineIdentity,
 *   export: ExportSettings,
 * }} InputIdentities
 * @typedef {import('./project-schema.js').AuthoredTiming} AuthoredTiming
 * @typedef {import('./project-schema.js').NarrationRef} NarrationRef
 * @typedef {import('./project-schema.js').ObjectCue} ObjectCue
 * @typedef {import('./project-schema.js').SceneApproval} SceneApproval
 * @typedef {{
 *   id: string, name: string, order: number,
 *   source: { directory: string, manifest: string, manifestSha256: string },
 *   timing: AuthoredTiming,
 *   approval: Extract<SceneApproval, { status: 'approved' }>,
 *   cueTicks: number,
 *   holdTicks: number,
 *   transitionIn: 'wipe' | 'cut',
 *   objectCues: ReadonlyArray<ObjectCue>,
 * }} SnapshotSceneRef
 * @typedef {{
 *   schemaVersion: number,
 *   kind: typeof SNAPSHOT_KIND,
 *   id: string,
 *   projectId: string,
 *   projectName: string,
 *   projectSchemaVersion: number,
 *   engine: EngineIdentity,
 *   fonts: ReadonlyArray<FontPin>,
 *   pen: PenPin | null,
 *   export: ExportSettings,
 *   narration: NarrationRef | null,
 *   music: import('./project-schema.js').MusicRef | null,
 *   scenes: ReadonlyArray<SnapshotSceneRef>,
 *   inputIdentities: InputIdentities,
 * }} SnapshotDocument
 */

/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * True when a snapshot-relative path cannot escape the snapshot folder.
 * @param {string} file
 */
export function isSafeSnapshotPath(file) {
  if (file.length === 0 || file.length > 260) return false;
  if (file.includes('\\') || file.includes('\0') || file.startsWith('/') || /^[A-Za-z]:/.test(file)) return false;
  return file.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

/**
 * Validate a parsed snapshot document. Pure: no I/O.
 * @param {unknown} document
 * @returns {SnapshotError[]}
 */
export function validateSnapshotDocument(document) {
  /** @type {SnapshotError[]} */
  const errors = [];
  /** @param {string} code @param {string} path @param {string} message */
  const fail = (code, path, message) => {
    if (errors.length < SNAPSHOT_LIMITS.errors) errors.push({ code, path, message });
  };

  if (!isObject(document)) {
    fail('snapshot.invalid', '', 'The snapshot must be a JSON object.');
    return errors;
  }

  if (document.kind !== SNAPSHOT_KIND) {
    fail('snapshot.unsupported-kind', '/kind',
      `Unsupported snapshot kind ${JSON.stringify(document.kind)}; expected "${SNAPSHOT_KIND}".`);
    return errors;
  }

  if (!Number.isInteger(document.schemaVersion)) {
    fail('schema.invalid', '/schemaVersion', 'schemaVersion must be an integer.');
    return errors;
  }
  if (document.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    fail('schema.unsupported-version', '/schemaVersion',
      `Unsupported snapshot schemaVersion ${JSON.stringify(document.schemaVersion)}; this studio opens version ${SNAPSHOT_SCHEMA_VERSION} (migrate with migrateSnapshotDocument).`);
    return errors;
  }

  if (typeof document.id !== 'string' || !ID.test(document.id)) {
    fail('field.invalid', '/id', 'id must be a stable identifier.');
  }
  if (typeof document.projectId !== 'string' || !ID.test(document.projectId)) {
    fail('field.invalid', '/projectId', 'projectId must be a stable identifier.');
  }
  if (typeof document.projectName !== 'string' || document.projectName.trim() === ''
    || document.projectName.length > SNAPSHOT_LIMITS.nameLength) {
    fail('field.invalid', '/projectName', 'projectName is required.');
  }
  if (!Number.isInteger(document.projectSchemaVersion) || /** @type {number} */ (document.projectSchemaVersion) < 1) {
    fail('field.invalid', '/projectSchemaVersion', 'projectSchemaVersion must be a positive integer.');
  }

  validateEngine(document.engine, fail);
  validateExport(document.export, fail);
  validateFonts(document.fonts, fail);
  validatePen(document.pen, fail);
  validateNarration(document.narration, fail);
  validateMusic(document.music, fail);

  if (!Array.isArray(document.scenes) || document.scenes.length === 0) {
    fail('field.missing', '/scenes', 'At least one scene is required.');
    return errors;
  }
  if (document.scenes.length > SNAPSHOT_LIMITS.scenes) {
    fail('limit.exceeded', '/scenes', `At most ${SNAPSHOT_LIMITS.scenes} scenes are supported.`);
  }

  /** @type {Set<string>} */
  const sceneIds = new Set();
  document.scenes.slice(0, SNAPSHOT_LIMITS.scenes).forEach((scene, i) => {
    const at = `/scenes/${i}`;
    if (!isObject(scene)) return fail('field.invalid', at, 'A scene entry must be an object.');
    if (typeof scene.id !== 'string' || !ID.test(scene.id)) {
      fail('field.invalid', `${at}/id`, 'Scene id must be a stable identifier.');
    } else if (sceneIds.has(scene.id)) {
      fail('scene.duplicate-id', `${at}/id`, `Scene id "${scene.id}" is used more than once.`);
    } else sceneIds.add(scene.id);

    if (typeof scene.name !== 'string' || scene.name.trim() === '') {
      fail('field.invalid', `${at}/name`, 'Scene name is required.');
    }
    if (scene.order !== i) {
      fail('scene.order', `${at}/order`, `Scene order must match array position (expected ${i}).`);
    }

    if (!isObject(scene.source)) {
      fail('field.missing', `${at}/source`, 'source {directory, manifest, manifestSha256} is required.');
    } else {
      if (typeof scene.source.directory !== 'string' || !isSafeSnapshotPath(scene.source.directory)
        || !String(scene.source.directory).startsWith(`${SNAPSHOT_SCENES_DIR}/`)) {
        fail('source.invalid', `${at}/source/directory`,
          `source.directory must be a relative path under "${SNAPSHOT_SCENES_DIR}/".`);
      }
      if (scene.source.manifest !== 'handoff.json') {
        fail('source.invalid', `${at}/source/manifest`, 'source.manifest must be "handoff.json".');
      }
      if (typeof scene.source.manifestSha256 !== 'string' || !SHA256.test(scene.source.manifestSha256)) {
        fail('source.invalid', `${at}/source/manifestSha256`, 'source.manifestSha256 must be a lowercase SHA-256 hex digest.');
      }
    }

    validateTiming(scene.timing, `${at}/timing`, fail);
    validateApprovedPlan(scene.approval, `${at}/approval`, typeof scene.id === 'string' ? scene.id : String(i), fail);
    validateCues(scene, at, fail);
  });

  if (!isObject(document.inputIdentities)) {
    fail('field.missing', '/inputIdentities', 'inputIdentities is required.');
  } else {
    validateInputIdentities(document.inputIdentities, fail);
  }

  return errors;
}

/** @param {unknown} music @param {(code: string, path: string, message: string) => void} fail */
function validateMusic(music, fail) {
  if (music === null) return;
  if (!isObject(music)) return fail('field.invalid', '/music', 'music must be null or an object.');
  if (typeof music.file !== 'string' || !isSafeSnapshotPath(music.file)
    || !music.file.startsWith(`${SNAPSHOT_MUSIC_DIR}/`) || !music.file.toLowerCase().endsWith('.wav')) {
    fail('music.invalid', '/music/file', `music.file must be a relative .wav path under "${SNAPSHOT_MUSIC_DIR}/".`);
  }
  if (typeof music.sha256 !== 'string' || !SHA256.test(music.sha256)) fail('music.invalid', '/music/sha256', 'music.sha256 must be a lowercase SHA-256 digest.');
  if (!Number.isInteger(music.gainDb) || /** @type {number} */ (music.gainDb) < -40 || /** @type {number} */ (music.gainDb) > 0) {
    fail('music.invalid', '/music/gainDb', 'Music gain must be from -40 to 0 dB.');
  }
  for (const key of ['durationTicks', 'durationSamples', 'sampleRate', 'channels', 'bitsPerSample']) {
    if (!Number.isInteger(music[key]) || /** @type {number} */ (music[key]) <= 0) fail('music.invalid', `/music/${key}`, `${key} must be a positive integer.`);
  }
}

/**
 * @param {unknown} engine
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateEngine(engine, fail) {
  if (!isObject(engine)) {
    fail('field.missing', '/engine', 'engine {name, version, modules} is required.');
    return;
  }
  if (typeof engine.name !== 'string' || engine.name.trim() === '') {
    fail('engine.invalid', '/engine/name', 'engine.name is required.');
  }
  if (typeof engine.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(engine.version)) {
    fail('engine.invalid', '/engine/version', 'engine.version must be a semver string.');
  }
  if (!isObject(engine.modules)) {
    fail('engine.invalid', '/engine/modules', 'engine.modules must pin resolveTimeline, renderFrame and mixPlan digests.');
    return;
  }
  for (const key of /** @type {const} */ (['resolveTimeline', 'renderFrame', 'mixPlan'])) {
    if (typeof engine.modules[key] !== 'string' || !SHA256.test(/** @type {string} */ (engine.modules[key]))) {
      fail('engine.invalid', `/engine/modules/${key}`, `${key} must be a lowercase SHA-256 hex digest.`);
    }
  }
}

/**
 * @param {unknown} settings
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateExport(settings, fail) {
  if (!isObject(settings)) {
    fail('field.missing', '/export', 'export settings are required.');
    return;
  }
  if (!isFrameSize({ width: settings.width, height: settings.height })) {
    fail('export.invalid', '/export', `Export size must be one of ${frameSizeChoices()}.`);
  }
  if (settings.fps !== 30) {
    fail('export.invalid', '/export/fps', 'fps must be 30.');
  }
  if (settings.format !== 'mp4' || settings.videoCodec !== 'h264' || settings.audioCodec !== 'aac') {
    fail('export.invalid', '/export', 'Pilot export must be mp4 / h264 / aac.');
  }
  if (settings.ticksPerSecond !== 600) {
    fail('export.invalid', '/export/ticksPerSecond', 'ticksPerSecond must be 600.');
  }
}

/**
 * @param {unknown} fonts
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateFonts(fonts, fail) {
  if (!Array.isArray(fonts)) {
    fail('field.missing', '/fonts', 'fonts must be an array (empty when the cut uses none).');
    return;
  }
  if (fonts.length > SNAPSHOT_LIMITS.fonts) {
    fail('limit.exceeded', '/fonts', `At most ${SNAPSHOT_LIMITS.fonts} fonts are supported.`);
  }
  /** @type {Set<string>} */
  const ids = new Set();
  fonts.slice(0, SNAPSHOT_LIMITS.fonts).forEach((font, i) => {
    const at = `/fonts/${i}`;
    if (!isObject(font)) return fail('font.invalid', at, 'Each font pin must be an object.');
    if (typeof font.id !== 'string' || !ID.test(font.id)) {
      fail('font.invalid', `${at}/id`, 'font id must be a stable identifier.');
    } else if (ids.has(font.id)) {
      fail('font.duplicate', `${at}/id`, `Font id "${font.id}" is used more than once.`);
    } else ids.add(font.id);
    if (typeof font.file !== 'string' || !isSafeSnapshotPath(font.file)
      || !String(font.file).startsWith(`${SNAPSHOT_FONTS_DIR}/`)) {
      fail('font.invalid', `${at}/file`, `font.file must be a relative path under "${SNAPSHOT_FONTS_DIR}/".`);
    }
    if (typeof font.sha256 !== 'string' || !SHA256.test(font.sha256)) {
      fail('font.invalid', `${at}/sha256`, 'font.sha256 must be a lowercase SHA-256 hex digest.');
    }
    if (typeof font.family !== 'string' || font.family.trim() === '') {
      fail('font.invalid', `${at}/family`, 'font.family is required.');
    }
  });
}

/**
 * @param {unknown} narration
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateNarration(narration, fail) {
  if (narration === null) return;
  if (!isObject(narration)) {
    fail('field.invalid', '/narration', 'narration must be null or an object.');
    return;
  }
  if (typeof narration.file !== 'string' || !isSafeSnapshotPath(narration.file)
    || !String(narration.file).startsWith(`${SNAPSHOT_NARRATION_DIR}/`)
    || !String(narration.file).toLowerCase().endsWith('.wav')) {
    fail('narration.invalid', '/narration/file',
      `narration.file must be a relative .wav path under "${SNAPSHOT_NARRATION_DIR}/".`);
  }
  if (typeof narration.sha256 !== 'string' || !SHA256.test(narration.sha256)) {
    fail('narration.invalid', '/narration/sha256', 'narration.sha256 must be a lowercase SHA-256 hex digest.');
  }
  if (!Number.isInteger(narration.sampleRate) || /** @type {number} */ (narration.sampleRate) <= 0) {
    fail('narration.invalid', '/narration/sampleRate', 'sampleRate must be a positive integer.');
  }
  if (narration.channels !== 1 && narration.channels !== 2) {
    fail('narration.invalid', '/narration/channels', 'channels must be 1 or 2.');
  }
  if (narration.bitsPerSample !== 16) {
    fail('narration.invalid', '/narration/bitsPerSample', 'bitsPerSample must be 16.');
  }
  if (!Number.isInteger(narration.durationTicks) || /** @type {number} */ (narration.durationTicks) < TICKS_PER_FRAME
    || /** @type {number} */ (narration.durationTicks) % TICKS_PER_FRAME !== 0) {
    fail('narration.invalid', '/narration/durationTicks', 'durationTicks must be a positive multiple of one frame.');
  }
  if (!Number.isInteger(narration.durationSamples) || /** @type {number} */ (narration.durationSamples) <= 0) {
    fail('narration.invalid', '/narration/durationSamples', 'durationSamples must be a positive integer.');
  }
  // Snapshot schema 3 predates word timings. Older cuts omit the fields.
  // A new freeze copies them so the cut records the words (decision 0038).
  if (!Object.prototype.hasOwnProperty.call(narration, 'words')
    && !Object.prototype.hasOwnProperty.call(narration, 'wordsSource')) {
    return;
  }
  const durationTicks = Number.isInteger(narration.durationTicks) ? /** @type {number} */ (narration.durationTicks) : 0;
  const sha256 = typeof narration.sha256 === 'string' ? narration.sha256 : '';
  for (const error of narrationWordErrors(narration.words, narration.wordsSource, durationTicks, sha256)) {
    fail(error.code, error.path, error.message);
  }
}

/**
 * @param {Record<string, unknown>} scene
 * @param {string} at
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateCues(scene, at, fail) {
  if (!Number.isInteger(scene.cueTicks) || /** @type {number} */ (scene.cueTicks) < 0
    || /** @type {number} */ (scene.cueTicks) % TICKS_PER_FRAME !== 0) {
    fail('cue.invalid', `${at}/cueTicks`, 'cueTicks must be a non-negative multiple of one frame.');
  }
  if (!Number.isInteger(scene.holdTicks) || /** @type {number} */ (scene.holdTicks) < 0
    || /** @type {number} */ (scene.holdTicks) % TICKS_PER_FRAME !== 0) {
    fail('cue.invalid', `${at}/holdTicks`, 'holdTicks must be a non-negative multiple of one frame.');
  }
  if (scene.transitionIn !== 'wipe' && scene.transitionIn !== 'cut') {
    fail('transition.invalid', `${at}/transitionIn`, 'transitionIn must be wipe or cut.');
  }
  if (!Array.isArray(scene.objectCues)) {
    fail('field.missing', `${at}/objectCues`, 'objectCues is required.');
    return;
  }
  /** @type {Set<string>} */
  const seen = new Set();
  scene.objectCues.forEach((cue, i) => {
    const cueAt = `${at}/objectCues/${i}`;
    if (!isObject(cue)) return fail('cue.invalid', cueAt, 'Each object cue must be an object.');
    if (typeof cue.layerId !== 'string' || !ID.test(cue.layerId)) {
      fail('cue.invalid', `${cueAt}/layerId`, 'layerId must be a stable identifier.');
    } else if (seen.has(cue.layerId)) {
      fail('cue.duplicate', `${cueAt}/layerId`, `Object "${cue.layerId}" has more than one cue.`);
    } else seen.add(cue.layerId);
    if (!Number.isInteger(cue.cueTicks) || /** @type {number} */ (cue.cueTicks) < 0) {
      fail('cue.invalid', `${cueAt}/cueTicks`, 'Object cueTicks must be a non-negative integer number of ticks.');
    }
    if (Object.prototype.hasOwnProperty.call(cue, 'drawDurationTicks') && cue.drawDurationTicks !== null
      && (!Number.isInteger(cue.drawDurationTicks)
        || /** @type {number} */ (cue.drawDurationTicks) <= 0)) {
      fail('duration.invalid', `${cueAt}/drawDurationTicks`, 'drawDurationTicks must be null or a positive integer number of ticks.');
    }
    if (Object.prototype.hasOwnProperty.call(cue, 'reveal')) {
      const checked = normalizeObjectReveal(cue.reveal);
      if (!checked.ok) {
        fail('reveal.invalid', `${cueAt}/reveal`, checked.message);
      }
    }
    if (Object.prototype.hasOwnProperty.call(cue, 'anchor') && cue.anchor !== null) {
      if (!isObject(cue.anchor) || Object.keys(cue.anchor).some((key) => key !== 'wordIndex')
        || !Number.isInteger(cue.anchor.wordIndex) || /** @type {number} */ (cue.anchor.wordIndex) < 0) {
        fail('anchor.invalid', `${cueAt}/anchor`, 'anchor must be null or { wordIndex } with a non-negative integer.');
      }
    }
    if (Object.prototype.hasOwnProperty.call(cue, 'anchorPicked')
      && (cue.anchorPicked !== true || !isObject(cue.anchor))) {
      fail('anchor.invalid', `${cueAt}/anchorPicked`, 'anchorPicked is true on a tied object and omitted otherwise.');
    }
    validateAnchorProvenance(cue, cueAt, fail);
    if (Object.prototype.hasOwnProperty.call(cue, 'visibleFromTicks')) {
      if (!Number.isInteger(cue.visibleFromTicks) || /** @type {number} */ (cue.visibleFromTicks) <= 0
        || /** @type {number} */ (cue.visibleFromTicks) % TICKS_PER_FRAME !== 0) {
        fail('cue.invalid', `${cueAt}/visibleFromTicks`, 'visibleFromTicks must be a positive multiple of one frame, and is omitted when the layer shows from the scene start.');
      }
    }
  });
}

/**
 * @param {unknown} timing
 * @param {string} at
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateTiming(timing, at, fail) {
  if (!isObject(timing)) return fail('field.missing', at, 'timing {strokes, durationTicks} is required.');
  if (!Number.isInteger(timing.durationTicks) || /** @type {number} */ (timing.durationTicks) < 0) {
    fail('timing.invalid', `${at}/durationTicks`, 'durationTicks must be a non-negative integer.');
  }
  if (!Array.isArray(timing.strokes)) {
    return fail('field.missing', `${at}/strokes`, 'timing.strokes is required.');
  }
  /** @type {Set<string>} */
  const seen = new Set();
  timing.strokes.forEach((stroke, i) => {
    const strokeAt = `${at}/strokes/${i}`;
    if (!isObject(stroke)) return fail('timing.invalid', strokeAt, 'Each timing stroke must be an object.');
    if (typeof stroke.pathId !== 'string' || !ID.test(stroke.pathId)) {
      fail('timing.invalid', `${strokeAt}/pathId`, 'pathId must be a stable identifier.');
    } else if (seen.has(stroke.pathId)) {
      fail('timing.duplicate', `${strokeAt}/pathId`, `Path "${stroke.pathId}" appears more than once in timing.`);
    } else seen.add(stroke.pathId);
    if (!Number.isInteger(stroke.startTicks) || /** @type {number} */ (stroke.startTicks) < 0) {
      fail('timing.invalid', `${strokeAt}/startTicks`, 'startTicks must be a non-negative integer.');
    }
    if (!Number.isInteger(stroke.endTicks) || /** @type {number} */ (stroke.endTicks) < /** @type {number} */ (stroke.startTicks)) {
      fail('timing.invalid', `${strokeAt}/endTicks`, 'endTicks must be an integer greater than or equal to startTicks (equal marks a zero-duration near-white fill).');
    }
    if (typeof stroke.lengthPx !== 'number' || !Number.isFinite(stroke.lengthPx) || stroke.lengthPx < 0) {
      fail('timing.invalid', `${strokeAt}/lengthPx`, 'lengthPx must be a finite non-negative number.');
    }
  });
}

/**
 * A final snapshot requires a fully approved plan per scene.
 * @param {unknown} approval
 * @param {string} at
 * @param {string} sceneId
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateApprovedPlan(approval, at, sceneId, fail) {
  if (!isObject(approval)) return fail('field.missing', at, 'approval is required.');
  if (approval.status === 'unapproved') {
    fail('snapshot.unapproved', at, `Scene "${sceneId}" is awaiting approval and cannot be frozen.`);
    return;
  }
  if (approval.status !== 'approved') {
    return fail('approval.invalid', `${at}/status`, 'approval.status must be "approved".');
  }
  if (approval.sceneId !== sceneId) {
    fail('approval.invalid', `${at}/sceneId`, `Approved plan sceneId must match the scene entry ("${sceneId}").`);
  }
  if (typeof approval.sourceSha256 !== 'string' || !SHA256.test(approval.sourceSha256)) {
    fail('approval.invalid', `${at}/sourceSha256`, 'sourceSha256 must be a lowercase SHA-256 hex digest.');
  }
  if (!Number.isInteger(approval.revision) || /** @type {number} */ (approval.revision) < 0) {
    fail('approval.invalid', `${at}/revision`, 'revision must be a non-negative integer.');
  }
  if (!Array.isArray(approval.drawOrder) || !Array.isArray(approval.paths) || !Array.isArray(approval.reviewedRegions)) {
    fail('approval.invalid', at, 'An approved plan needs paths, drawOrder and reviewedRegions.');
  }
}

/**
 * @param {Record<string, unknown>} identities
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateInputIdentities(identities, fail) {
  if (!Array.isArray(identities.scenes)) {
    fail('field.missing', '/inputIdentities/scenes', 'inputIdentities.scenes is required.');
    return;
  }
  identities.scenes.forEach((scene, i) => {
    const at = `/inputIdentities/scenes/${i}`;
    if (!isObject(scene)) return fail('field.invalid', at, 'Each input identity must be an object.');
    if (typeof scene.id !== 'string' || !ID.test(scene.id)) {
      fail('field.invalid', `${at}/id`, 'Scene id must be a stable identifier.');
    }
    for (const key of ['manifestSha256', 'drawOrderSha256', 'timingSha256', 'objectCuesSha256']) {
      if (typeof scene[key] !== 'string' || !SHA256.test(/** @type {string} */ (scene[key]))) {
        fail('field.invalid', `${at}/${key}`, `${key} must be a lowercase SHA-256 hex digest.`);
      }
    }
    if (!Number.isInteger(scene.approvalRevision) || /** @type {number} */ (scene.approvalRevision) < 0) {
      fail('field.invalid', `${at}/approvalRevision`, 'approvalRevision must be a non-negative integer.');
    }
    if (!Number.isInteger(scene.cueTicks) || !Number.isInteger(scene.holdTicks)) {
      fail('field.invalid', at, 'cueTicks and holdTicks must be integers.');
    }
    if (scene.transitionIn !== 'wipe' && scene.transitionIn !== 'cut') {
      fail('transition.invalid', `${at}/transitionIn`, 'transitionIn must be wipe or cut.');
    }
  });
  if (identities.narrationSha256 !== null
    && (typeof identities.narrationSha256 !== 'string' || !SHA256.test(identities.narrationSha256))) {
    fail('field.invalid', '/inputIdentities/narrationSha256', 'narrationSha256 must be null or a SHA-256 digest.');
  }
  if (identities.musicSha256 !== null
    && (typeof identities.musicSha256 !== 'string' || !SHA256.test(identities.musicSha256))) {
    fail('field.invalid', '/inputIdentities/musicSha256', 'musicSha256 must be null or a SHA-256 digest.');
  }
  if (typeof identities.fontsSha256 !== 'string' || !SHA256.test(identities.fontsSha256)) {
    fail('field.invalid', '/inputIdentities/fontsSha256', 'fontsSha256 must be a lowercase SHA-256 hex digest.');
  }
  if (identities.penSha256 !== null
    && (typeof identities.penSha256 !== 'string' || !SHA256.test(identities.penSha256))) {
    fail('field.invalid', '/inputIdentities/penSha256', 'penSha256 must be null or a SHA-256 digest.');
  }
  validateEngine(identities.engine, (code, path, message) => {
    fail(code, path.replace('/engine', '/inputIdentities/engine'), message);
  });
  validateExport(identities.export, (code, path, message) => {
    fail(code, path.replace('/export', '/inputIdentities/export'), message);
  });
}

/**
 * @param {unknown} pen
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validatePen(pen, fail) {
  if (pen === null) return;
  if (!isObject(pen)) {
    fail('pen.invalid', '/pen', 'pen must be null or an object.');
    return;
  }
  if (typeof pen.id !== 'string' || !ID.test(pen.id)) {
    fail('pen.invalid', '/pen/id', 'pen id must be a stable identifier.');
  }
  if (typeof pen.file !== 'string' || !isSafeSnapshotPath(pen.file)
    || !String(pen.file).startsWith(`${SNAPSHOT_PEN_DIR}/`)) {
    fail('pen.invalid', '/pen/file', `pen.file must be a relative path under "${SNAPSHOT_PEN_DIR}/".`);
  }
  if (typeof pen.sha256 !== 'string' || !SHA256.test(pen.sha256)) {
    fail('pen.invalid', '/pen/sha256', 'pen.sha256 must be a lowercase SHA-256 hex digest.');
  }
  for (const key of /** @type {const} */ (['tipAnchor', 'rest', 'liftOffset'])) {
    if (!isObject(pen[key])
      || typeof /** @type {Record<string, unknown>} */ (pen[key]).x !== 'number'
      || typeof /** @type {Record<string, unknown>} */ (pen[key]).y !== 'number'
      || !Number.isFinite(/** @type {number} */ (/** @type {Record<string, unknown>} */ (pen[key]).x))
      || !Number.isFinite(/** @type {number} */ (/** @type {Record<string, unknown>} */ (pen[key]).y))) {
      fail('pen.invalid', `/pen/${key}`, `${key} must be {x, y} finite numbers.`);
    }
  }
  if (typeof pen.scale !== 'number' || !Number.isFinite(pen.scale) || pen.scale <= 0 || pen.scale > 4) {
    fail('pen.invalid', '/pen/scale', 'pen.scale must be a finite number greater than 0 and at most 4.');
  }
  if (!Object.hasOwn(pen, 'shadowFile') || !Object.hasOwn(pen, 'shadowSha256')) {
    fail('pen.invalid', '/pen/shadowFile', 'pen.shadowFile and pen.shadowSha256 are required, or null when the pen has no shadow.');
    return;
  }
  if (pen.shadowFile == null && pen.shadowSha256 == null) return;
  if (typeof pen.shadowFile !== 'string' || !isSafeSnapshotPath(pen.shadowFile)
    || !pen.shadowFile.startsWith(`${SNAPSHOT_PEN_DIR}/`)) {
    fail('pen.invalid', '/pen/shadowFile', `pen.shadowFile must be a relative path under "${SNAPSHOT_PEN_DIR}/", or null.`);
  }
  if (typeof pen.shadowSha256 !== 'string' || !SHA256.test(pen.shadowSha256)) {
    fail('pen.invalid', '/pen/shadowSha256', 'pen.shadowSha256 must be a lowercase SHA-256 hex digest, or null.');
  }
}
