// @ts-check
// Schema for the pilot project document (decision record 0008).
//
// The project document is external input on open: nothing here trusts its shape.
// Validation collects every problem it can find so an animator can fix the
// project in one pass, and it never touches the file system.

export const PROJECT_SCHEMA_VERSION = 1;
export const PROJECT_FILE = 'project.json';
export const PROJECT_KIND = 'animation-studio-project';
export const SCENES_DIR = 'scenes';
export const RENDERS_DIR = 'renders';

export const PROJECT_LIMITS = Object.freeze({
  documentBytes: 4 * 1024 * 1024,
  scenes: 50,
  nameLength: 200,
  errors: 50,
});

const ID = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;

/**
 * @typedef {{ code: string, path: string, message: string }} ProjectError
 * @typedef {{
 *   pathId: string, startTicks: number, endTicks: number, lengthPx: number,
 * }} AuthoredStrokeTiming
 * @typedef {{
 *   strokes: ReadonlyArray<AuthoredStrokeTiming>, durationTicks: number,
 * }} AuthoredTiming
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
 * }} ProjectSceneRef
 * @typedef {{
 *   schemaVersion: number,
 *   kind: typeof PROJECT_KIND,
 *   id: string,
 *   name: string,
 *   fps: number,
 *   ticksPerSecond: number,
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
  });

  return errors;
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
    if (!Number.isInteger(stroke.endTicks) || /** @type {number} */ (stroke.endTicks) <= /** @type {number} */ (stroke.startTicks)) {
      fail('timing.invalid', `${strokeAt}/endTicks`, 'endTicks must be an integer greater than startTicks.');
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
