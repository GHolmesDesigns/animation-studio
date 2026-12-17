// @ts-check
// Schema for the pilot project document (decision records 0008, 0024, 0031, 0038).
// Schema 6 adds an optional word anchor on each object cue.
// Schema 7 stores each scene's narration opening phrase (decision 0077 / C129).
// Schema 8 records which word ties were picked by hand (decision 0089 / C154).
// Schema 9 stores the project's frame size (decision 0100 / C168).
// Schema 12 records the matched start and explicit movement of picked words (decision 0116).
//
// The project document is external input on open: nothing here trusts its shape.
// Validation collects every problem it can find so an animator can fix the
// project in one pass, and it never touches the file system.

import { frameSizeChoices, isFrameSize } from '../scene/frame-sizes.js';
import { narrationWordErrors } from './narration-words.js';
import { normalizeObjectReveal } from './reveal.js';

export const PROJECT_SCHEMA_VERSION = 12;
export const PROJECT_FILE = 'project.json';
export const PROJECT_KIND = 'animation-studio-project';
export const SCENES_DIR = 'scenes';
export const RENDERS_DIR = 'renders';
export const NARRATION_DIR = 'narration';
export const MUSIC_DIR = 'music';
export const MUSIC_GAIN_MIN_DB = -40;
export const MUSIC_GAIN_MAX_DB = 0;
export const DEFAULT_MUSIC_GAIN_DB = -18;

export const PROJECT_LIMITS = Object.freeze({
  documentBytes: 4 * 1024 * 1024,
  scenes: 50,
  nameLength: 200,
  errors: 50,
  narrationBytes: 64 * 1024 * 1024,
  musicBytes: 64 * 1024 * 1024,
});

const ID = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
const TICKS_PER_FRAME = 20;

/**
 * @typedef {{ code: string, path: string, message: string }} ProjectError
 * @typedef {{
 *   pathId: string, startTicks: number, endTicks: number, lengthPx: number,
 * }} AuthoredStrokeTiming
 * @typedef {{
 *   strokes: ReadonlyArray<AuthoredStrokeTiming>, durationTicks: number,
 * }} AuthoredTiming
 * @typedef {import('./reveal.js').ObjectReveal} ObjectReveal
 * @typedef {null | { wordIndex: number }} ObjectAnchor
 * @typedef {{
 *   layerId: string,
 *   cueTicks: number,
 *   drawDurationTicks: number | null,
 *   reveal: ObjectReveal,
 *   anchor: ObjectAnchor,
 *   anchorPicked?: true,
 *   anchorMoved?: true,
 *   anchorMatchedTicks?: number,
 *   visibleFromTicks?: number,
 * }} ObjectCue
 * @typedef {{
 *   file: string,
 *   sha256: string,
 *   sampleRate: number,
 *   channels: number,
 *   bitsPerSample: number,
 *   durationTicks: number,
 *   durationSamples: number,
 *   words: ReadonlyArray<NarrationWord> | null,
 *   wordsSource: NarrationWordsSource | null,
 * }} NarrationRef
 * @typedef {{ file: string, sha256: string, durationTicks: number, durationSamples: number,
 *   sampleRate: number, channels: number, bitsPerSample: number, gainDb: number }} MusicRef
 * @typedef {{ text: string, startTicks: number, endTicks: number }} NarrationWord
 * @typedef {{ engine: string, model: string, narrationSha256: string }} NarrationWordsSource
 * @typedef {{
 *   status: 'approved',
 *   sceneId: string,
 *   sourceSha256: string,
 *   paths: ReadonlyArray<import('../scene/import-prepared-scene.js').ScenePath>,
 *   drawOrder: ReadonlyArray<string>,
 *   reviewedRegions: ReadonlyArray<{ id: string, note: string }>,
 *   revision: number,
 * } | { status: 'unapproved' }} SceneApproval
 * @typedef {{
 *   id: string, name: string, order: number,
 *   source: { directory: string, manifest: string, manifestSha256: string },
 *   timing: AuthoredTiming,
 *   approval: SceneApproval,
 *   cueTicks: number,
 *   holdTicks: number,
 *   objectCues: ReadonlyArray<ObjectCue>,
 *   phrase: string | null,
 *   transitionIn: 'wipe' | 'cut',
 * }} ProjectSceneRef
 * @typedef {{
 *   schemaVersion: number,
 *   kind: typeof PROJECT_KIND,
 *   id: string,
 *   name: string,
 *   fps: number,
 *   ticksPerSecond: number,
 *   size: import('../scene/frame-sizes.js').FrameSize,
 *   narration: NarrationRef | null,
 *   music: MusicRef | null,
 *   scenes: ReadonlyArray<ProjectSceneRef>,
 * }} ProjectDocument
 */

/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * True when a project-relative directory reference could not escape the project folder.
 * @param {string} file
 */
export function isSafeRelativeDirectory(file) {
  if (file.length === 0 || file.length > 260) return false;
  if (file.includes('\\') || file.includes('\0') || file.startsWith('/') || /^[A-Za-z]:/.test(file)) return false;
  return file.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

/**
 * Validate the structure of a parsed project document. Pure: no I/O.
 * Does not open scene folders; the loader checks those after this passes.
 * @param {unknown} document
 * @returns {ProjectError[]}
 */
export function validateProjectDocument(document) {
  /** @type {ProjectError[]} */
  const errors = [];
  /** @param {string} code @param {string} path @param {string} message */
  const fail = (code, path, message) => {
    if (errors.length < PROJECT_LIMITS.errors) errors.push({ code, path, message });
  };

  if (!isObject(document)) {
    fail('project.invalid', '', 'The project must be a JSON object.');
    return errors;
  }

  if (document.kind !== PROJECT_KIND) {
    fail('project.unsupported-kind', '/kind',
      `Unsupported project kind ${JSON.stringify(document.kind)}; expected "${PROJECT_KIND}".`);
    return errors;
  }

  if (!Number.isInteger(document.schemaVersion)) {
    fail('schema.invalid', '/schemaVersion', 'schemaVersion must be an integer.');
    return errors;
  }
  if (document.schemaVersion > PROJECT_SCHEMA_VERSION) {
    fail('schema.unsupported-version', '/schemaVersion',
      `Unsupported schemaVersion ${JSON.stringify(document.schemaVersion)}; this studio opens version ${PROJECT_SCHEMA_VERSION}.`);
    return errors;
  }
  if (document.schemaVersion < 1) {
    fail('schema.unsupported-version', '/schemaVersion',
      `Unsupported schemaVersion ${JSON.stringify(document.schemaVersion)}; this studio opens version ${PROJECT_SCHEMA_VERSION}.`);
    return errors;
  }

  if (typeof document.id !== 'string' || !ID.test(document.id)) {
    fail('field.invalid', '/id', 'id must be an identifier of letters, digits, ".", "_" or "-", starting with a letter.');
  }
  if (typeof document.name !== 'string' || document.name.trim() === '' || document.name.length > PROJECT_LIMITS.nameLength) {
    fail('field.invalid', '/name', `name must be a non-empty string of at most ${PROJECT_LIMITS.nameLength} characters.`);
  }
  if (document.fps !== 30) {
    fail('field.invalid', '/fps', 'fps must be 30 for the pilot project format.');
  }
  if (document.ticksPerSecond !== 600) {
    fail('field.invalid', '/ticksPerSecond', 'ticksPerSecond must be 600.');
  }

  // Schema 2 fields are required only on the current document shape. Older
  // versions are accepted here and filled by migrateProjectDocument.
  if (document.schemaVersion >= 2) {
    validateNarration(document.narration, document.schemaVersion, fail);
  }
  if (document.schemaVersion >= 10) {
    if (!Object.prototype.hasOwnProperty.call(document, 'music')) {
      fail('field.missing', '/music', 'music is required (null when no music track is attached).');
    } else validateMusic(document.music, fail);
  }
  if (document.schemaVersion >= 9 && !isFrameSize(document.size)) {
    fail('field.invalid', '/size', `size must be {width, height} for one of ${frameSizeChoices()}.`);
  }

  if (!Array.isArray(document.scenes) || document.scenes.length === 0) {
    fail('field.missing', '/scenes', 'At least one scene is required.');
    return errors;
  }
  if (document.scenes.length > PROJECT_LIMITS.scenes) {
    fail('limit.exceeded', '/scenes', `At most ${PROJECT_LIMITS.scenes} scenes are supported.`);
  }

  /** @type {Set<string>} */
  const sceneIds = new Set();
  document.scenes.slice(0, PROJECT_LIMITS.scenes).forEach((scene, i) => {
    const at = `/scenes/${i}`;
    if (!isObject(scene)) return fail('field.invalid', at, 'A scene entry must be an object.');
    if (typeof scene.id !== 'string' || !ID.test(scene.id)) {
      fail('field.invalid', `${at}/id`, 'Scene id must be a stable identifier.');
    } else if (sceneIds.has(scene.id)) {
      fail('scene.duplicate-id', `${at}/id`, `Scene id "${scene.id}" is used more than once.`);
    } else sceneIds.add(scene.id);

    if (typeof scene.name !== 'string' || scene.name.trim() === '' || scene.name.length > PROJECT_LIMITS.nameLength) {
      fail('field.invalid', `${at}/name`, 'Scene name is required.');
    }
    if (scene.order !== i) {
      fail('scene.order', `${at}/order`, `Scene order must match array position (expected ${i}).`);
    }

    if (!isObject(scene.source)) {
      fail('field.missing', `${at}/source`, 'source {directory, manifest, manifestSha256} is required.');
    } else {
      if (typeof scene.source.directory !== 'string' || !isSafeRelativeDirectory(scene.source.directory)) {
        fail('source.invalid', `${at}/source/directory`, 'source.directory must be a relative path inside the project folder.');
      } else if (!String(scene.source.directory).startsWith(`${SCENES_DIR}/`)) {
        fail('source.invalid', `${at}/source/directory`, `Scene assets must live under "${SCENES_DIR}/", separate from frozen renders.`);
      }
      if (scene.source.manifest !== 'handoff.json') {
        fail('source.invalid', `${at}/source/manifest`, 'source.manifest must be "handoff.json".');
      }
      if (typeof scene.source.manifestSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(scene.source.manifestSha256)) {
        fail('source.invalid', `${at}/source/manifestSha256`, 'source.manifestSha256 must be a lowercase SHA-256 hex digest.');
      }
    }

    validateTiming(scene.timing, `${at}/timing`, fail);
    validateApproval(scene.approval, `${at}/approval`, typeof scene.id === 'string' ? scene.id : String(i), fail);
    if (document.schemaVersion >= 2) {
      const narrationWords = document.schemaVersion >= 6 && isObject(document.narration)
        ? document.narration.words
        : null;
      validateSceneCues(scene, at, document.schemaVersion, narrationWords, fail);
    }
  });

  return errors;
}

/**
 * @param {unknown} narration
 * @param {number} schemaVersion
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateNarration(narration, schemaVersion, fail) {
  if (narration === null) return;
  if (!isObject(narration)) {
    fail('field.invalid', '/narration', 'narration must be null or an object.');
    return;
  }
  if (typeof narration.file !== 'string' || !isSafeRelativeDirectory(narration.file)
    || !String(narration.file).startsWith(`${NARRATION_DIR}/`)
    || !String(narration.file).toLowerCase().endsWith('.wav')) {
    fail('narration.invalid', '/narration/file', `narration.file must be a relative .wav path under "${NARRATION_DIR}/".`);
  }
  if (typeof narration.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(narration.sha256)) {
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
  if (schemaVersion >= 5) {
    if (!Object.prototype.hasOwnProperty.call(narration, 'words')
      || !Object.prototype.hasOwnProperty.call(narration, 'wordsSource')) {
      fail('field.missing', '/narration/words', 'narration.words and narration.wordsSource are required (null when the clip has no timings).');
      return;
    }
    const durationTicks = Number.isInteger(narration.durationTicks) ? /** @type {number} */ (narration.durationTicks) : 0;
    const sha256 = typeof narration.sha256 === 'string' ? narration.sha256 : '';
    for (const error of narrationWordErrors(narration.words, narration.wordsSource, durationTicks, sha256)) {
      fail(error.code, error.path, error.message);
    }
  }
}

/** @param {unknown} music @param {(code: string, path: string, message: string) => void} fail */
function validateMusic(music, fail) {
  if (music === null) return;
  if (!isObject(music)) {
    fail('field.invalid', '/music', 'music must be null or an object.');
    return;
  }
  if (typeof music.file !== 'string' || !isSafeRelativeDirectory(music.file)
    || !String(music.file).startsWith(`${MUSIC_DIR}/`) || !String(music.file).toLowerCase().endsWith('.wav')) {
    fail('music.invalid', '/music/file', `music.file must be a relative .wav path under "${MUSIC_DIR}/".`);
  }
  if (typeof music.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(music.sha256)) {
    fail('music.invalid', '/music/sha256', 'music.sha256 must be a lowercase SHA-256 digest.');
  }
  if (!Number.isInteger(music.sampleRate) || /** @type {number} */ (music.sampleRate) <= 0
    || (music.channels !== 1 && music.channels !== 2) || music.bitsPerSample !== 16) {
    fail('music.invalid', '/music/format', 'Music must be 16-bit PCM WAV with one or two channels and a valid sample rate.');
  }
  if (!Number.isInteger(music.durationTicks) || /** @type {number} */ (music.durationTicks) < TICKS_PER_FRAME
    || /** @type {number} */ (music.durationTicks) % TICKS_PER_FRAME !== 0
    || !Number.isInteger(music.durationSamples) || /** @type {number} */ (music.durationSamples) <= 0) {
    fail('music.invalid', '/music/durationTicks', 'Music duration must be positive and frame aligned.');
  }
  if (!Number.isFinite(music.gainDb) || /** @type {number} */ (music.gainDb) < MUSIC_GAIN_MIN_DB
    || /** @type {number} */ (music.gainDb) > MUSIC_GAIN_MAX_DB) {
    fail('music.invalid', '/music/gainDb', `Music gain must be from ${MUSIC_GAIN_MIN_DB} to ${MUSIC_GAIN_MAX_DB} dB.`);
  }
}

/**
 * @param {Record<string, unknown>} scene
 * @param {string} at
 * @param {number} schemaVersion
 * @param {unknown} narrationWords
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateSceneCues(scene, at, schemaVersion, narrationWords, fail) {
  if (schemaVersion >= 11 && scene.transitionIn !== 'wipe' && scene.transitionIn !== 'cut') {
    fail('transition.invalid', `${at}/transitionIn`, 'transitionIn must be wipe or cut.');
  }
  if (!Number.isInteger(scene.cueTicks) || /** @type {number} */ (scene.cueTicks) < 0
    || /** @type {number} */ (scene.cueTicks) % TICKS_PER_FRAME !== 0) {
    fail('cue.invalid', `${at}/cueTicks`, 'cueTicks must be a non-negative multiple of one frame.');
  }
  if (!Number.isInteger(scene.holdTicks) || /** @type {number} */ (scene.holdTicks) < 0
    || /** @type {number} */ (scene.holdTicks) % TICKS_PER_FRAME !== 0) {
    fail('cue.invalid', `${at}/holdTicks`, 'holdTicks must be a non-negative multiple of one frame.');
  }
  if (schemaVersion >= 7) {
    if (!Object.prototype.hasOwnProperty.call(scene, 'phrase')) {
      fail('field.missing', `${at}/phrase`, 'phrase is required (null when the scene has no saved opening words).');
    } else if (scene.phrase !== null && (typeof scene.phrase !== 'string' || scene.phrase.trim() === '')) {
      fail('phrase.invalid', `${at}/phrase`, 'phrase must be null or a non-empty string.');
    } else if (typeof scene.phrase === 'string' && scene.phrase.length > PROJECT_LIMITS.nameLength) {
      fail('phrase.invalid', `${at}/phrase`, `phrase must be at most ${PROJECT_LIMITS.nameLength} characters.`);
    }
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
    if (schemaVersion >= 3) {
      if (!Number.isInteger(cue.cueTicks) || /** @type {number} */ (cue.cueTicks) < 0) {
        fail('cue.invalid', `${cueAt}/cueTicks`, 'Object cueTicks must be a non-negative integer number of ticks.');
      }
    } else if (!Number.isInteger(cue.cueTicks) || /** @type {number} */ (cue.cueTicks) < 0
      || /** @type {number} */ (cue.cueTicks) % TICKS_PER_FRAME !== 0) {
      fail('cue.invalid', `${cueAt}/cueTicks`, 'Object cueTicks must be a non-negative multiple of one frame.');
    }
    if (schemaVersion >= 3) {
      if (!Object.prototype.hasOwnProperty.call(cue, 'drawDurationTicks')) {
        fail('field.missing', `${cueAt}/drawDurationTicks`, 'drawDurationTicks is required (null keeps the fixed pen speed).');
      } else if (cue.drawDurationTicks !== null && (
        !Number.isInteger(cue.drawDurationTicks)
        || /** @type {number} */ (cue.drawDurationTicks) <= 0
      )) {
        fail('duration.invalid', `${cueAt}/drawDurationTicks`, 'drawDurationTicks must be null or a positive integer number of ticks.');
      }
    }
    if (schemaVersion >= 4) {
      if (!Object.prototype.hasOwnProperty.call(cue, 'reveal')) {
        fail('field.missing', `${cueAt}/reveal`, 'reveal {mode, direction, durationTicks} is required.');
      } else {
        const checked = normalizeObjectReveal(cue.reveal);
        if (!checked.ok) {
          fail('reveal.invalid', `${cueAt}/reveal`, checked.message);
        }
      }
    }
    if (schemaVersion >= 6) {
      validateObjectAnchor(cue, cueAt, narrationWords, fail);
      if (schemaVersion >= 12) validateAnchorProvenance(cue, cueAt, fail);
    }
    if (Object.prototype.hasOwnProperty.call(cue, 'visibleFromTicks')) {
      if (!Number.isInteger(cue.visibleFromTicks) || /** @type {number} */ (cue.visibleFromTicks) <= 0
        || /** @type {number} */ (cue.visibleFromTicks) % TICKS_PER_FRAME !== 0) {
        fail('cue.invalid', `${cueAt}/visibleFromTicks`, 'visibleFromTicks must be a positive multiple of one frame, and is omitted when the layer shows from the scene start.');
      }
    }
  });
}

/** Validate the optional history of a picked word in projects and frozen snapshots.
 * @param {Record<string, unknown>} cue @param {string} at
 * @param {(code: string, path: string, message: string) => void} fail */
export function validateAnchorProvenance(cue, at, fail) {
  if (Object.prototype.hasOwnProperty.call(cue, 'anchorMoved')
    && (cue.anchorMoved !== true || cue.anchorPicked !== true || !isObject(cue.anchor))) {
    fail('anchor.invalid', `${at}/anchorMoved`, 'anchorMoved is true only for a picked word.');
  }
  if (Object.prototype.hasOwnProperty.call(cue, 'anchorMatchedTicks')
    && (cue.anchorPicked !== true || !isObject(cue.anchor) || !Number.isSafeInteger(cue.anchorMatchedTicks)
      || /** @type {number} */ (cue.anchorMatchedTicks) < 0)) {
    fail('anchor.invalid', `${at}/anchorMatchedTicks`, 'The matched start must be a non-negative integer tick on a picked word.');
  }
}

/**
 * Schema 6 stores a word anchor on each object cue (decision 0024, C053).
 * @param {Record<string, unknown>} cue
 * @param {string} cueAt
 * @param {unknown} narrationWords
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateObjectAnchor(cue, cueAt, narrationWords, fail) {
  if (!Object.prototype.hasOwnProperty.call(cue, 'anchor')) {
    fail('field.missing', `${cueAt}/anchor`, 'anchor is required (null, or { wordIndex }).');
    return;
  }
  if (Object.prototype.hasOwnProperty.call(cue, 'anchorPicked')
    && (cue.anchorPicked !== true || cue.anchor === null)) {
    fail('anchor.invalid', `${cueAt}/anchorPicked`, 'anchorPicked is true on a tied object and omitted otherwise.');
  }
  if (cue.anchor === null) return;
  if (!isObject(cue.anchor) || Object.keys(cue.anchor).some((key) => key !== 'wordIndex')) {
    fail('anchor.invalid', `${cueAt}/anchor`, 'anchor must be null or { wordIndex }.');
    return;
  }
  if (!Number.isInteger(cue.anchor.wordIndex) || /** @type {number} */ (cue.anchor.wordIndex) < 0) {
    fail('anchor.invalid', `${cueAt}/anchor/wordIndex`, 'wordIndex must be a non-negative integer.');
    return;
  }
  const wordIndex = /** @type {number} */ (cue.anchor.wordIndex);
  if (!Array.isArray(narrationWords)) {
    fail('anchor.no-words', `${cueAt}/anchor`, 'An anchor needs narration words on this project.');
    return;
  }
  if (wordIndex >= narrationWords.length) {
    fail('anchor.unknown-word', `${cueAt}/anchor/wordIndex`, `wordIndex ${wordIndex} is outside this narration's words.`);
  }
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
 * @param {unknown} approval
 * @param {string} at
 * @param {string} sceneId
 * @param {(code: string, path: string, message: string) => void} fail
 */
function validateApproval(approval, at, sceneId, fail) {
  if (!isObject(approval)) return fail('field.missing', at, 'approval is required.');
  if (approval.status === 'unapproved') {
    const extras = Object.keys(approval).filter((k) => k !== 'status');
    if (extras.length > 0) fail('approval.invalid', at, 'An unapproved scene must not carry an approval plan.');
    return;
  }
  if (approval.status !== 'approved') {
    return fail('approval.invalid', `${at}/status`, 'approval.status must be "approved" or "unapproved".');
  }
  if (approval.sceneId !== sceneId) {
    fail('approval.invalid', `${at}/sceneId`, `Approved plan sceneId must match the scene entry ("${sceneId}").`);
  }
  if (typeof approval.sourceSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(approval.sourceSha256)) {
    fail('approval.invalid', `${at}/sourceSha256`, 'sourceSha256 must be a lowercase SHA-256 hex digest.');
  }
  if (!Number.isInteger(approval.revision) || /** @type {number} */ (approval.revision) < 0) {
    fail('approval.invalid', `${at}/revision`, 'revision must be a non-negative integer.');
  }
  if (!Array.isArray(approval.drawOrder) || !Array.isArray(approval.paths) || !Array.isArray(approval.reviewedRegions)) {
    fail('approval.invalid', at, 'An approved plan needs paths, drawOrder and reviewedRegions.');
  }
}
