// @ts-check
// Forward migrations for frozen render snapshots (decisions 0010, 0021, 0034).
//
// Snapshot schema is separate from the editable project. v1 freezes had no pen
// pin; v2 adds `pen` and `inputIdentities.penSha256`. v3 adds pen scale and an
// optional shadow pin. Existing pens migrate with scale 1 and no shadow.

import { createHash } from 'node:crypto';
import { SNAPSHOT_SCHEMA_VERSION } from './snapshot-schema.js';

/**
 * @typedef {import('./snapshot-schema.js').SnapshotDocument} SnapshotDocument
 * @typedef {import('./snapshot-schema.js').SnapshotError} SnapshotError
 */

/**
 * @type {Readonly<Record<number, (doc: Record<string, unknown>) => Record<string, unknown>>>}
 */
export const SNAPSHOT_MIGRATIONS = Object.freeze({
  /**
   * Schema 2 pins the drawing pen (or null when the cut had none).
   * @param {Record<string, unknown>} doc
   */
  2: (doc) => {
    const identities = isObject(doc.inputIdentities)
      ? { ...doc.inputIdentities, penSha256: null }
      : doc.inputIdentities;
    return {
      ...doc,
      schemaVersion: 2,
      pen: null,
      inputIdentities: identities,
    };
  },
  /**
   * Schema 3 pins render scale and an optional shadow. Older pens draw at scale 1.
   * @param {Record<string, unknown>} doc
   */
  3: (doc) => {
    const pen = isObject(doc.pen)
      ? { ...doc.pen, scale: 1, shadowFile: null, shadowSha256: null }
      : doc.pen;
    return { ...doc, schemaVersion: 3, pen };
  },
  /** Schema 4 pins an optional soundtrack and its input identity (decision 0103). */
  4: (doc) => ({
    ...doc,
    schemaVersion: 4,
    music: null,
    inputIdentities: isObject(doc.inputIdentities)
      ? { ...doc.inputIdentities, musicSha256: null }
      : doc.inputIdentities,
  }),
  /** Older frozen scenes always used the incoming wipe. */
  5: (doc) => ({
    ...doc,
    schemaVersion: 5,
    scenes: Array.isArray(doc.scenes) ? doc.scenes.map((scene) => isObject(scene) ? { ...scene, transitionIn: 'wipe' } : scene) : doc.scenes,
    inputIdentities: isObject(doc.inputIdentities) && Array.isArray(doc.inputIdentities.scenes)
      ? { ...doc.inputIdentities, scenes: doc.inputIdentities.scenes.map((scene) => isObject(scene) ? { ...scene, transitionIn: 'wipe' } : scene) }
      : doc.inputIdentities,
  }),
  /** Earlier snapshots have no known movement history for picked words. */
  6: (doc) => {
    if (!Array.isArray(doc.scenes)) return { ...doc, schemaVersion: 6 };
    const changed = new Map();
    const scenes = doc.scenes.map((scene) => {
      if (!isObject(scene) || !Array.isArray(scene.objectCues)) return scene;
      let dirty = false;
      const objectCues = scene.objectCues.map((cue) => {
        if (!isObject(cue)) return cue;
        if (Object.hasOwn(cue, 'anchorMoved') || Object.hasOwn(cue, 'anchorMatchedTicks')) dirty = true;
        const { anchorMoved, anchorMatchedTicks, ...prior } = cue;
        return prior;
      });
      if (!dirty) return scene;
      changed.set(scene.id, { before: scene.objectCues, after: objectCues });
      return { ...scene, objectCues };
    });
    const identities = isObject(doc.inputIdentities) && Array.isArray(doc.inputIdentities.scenes)
      ? { ...doc.inputIdentities, scenes: doc.inputIdentities.scenes.map((identity) => {
        if (!isObject(identity)) return identity;
        const change = changed.get(identity.id);
        if (!change || identity.objectCuesSha256 !== sha256(JSON.stringify(change.before))) return identity;
        return { ...identity, objectCuesSha256: sha256(JSON.stringify(change.after)) };
      }) } : doc.inputIdentities;
    return { ...doc, schemaVersion: 6, scenes, inputIdentities: identities };
  },
});

/** @param {string} value */
function sha256(value) { return createHash('sha256').update(value).digest('hex'); }

/**
 * Bring a parsed snapshot document up to SNAPSHOT_SCHEMA_VERSION.
 * @param {unknown} document
 * @returns {{ ok: true, document: SnapshotDocument, migratedFrom: number } | { ok: false, errors: SnapshotError[] }}
 */
export function migrateSnapshotDocument(document) {
  if (typeof document !== 'object' || document === null || Array.isArray(document)) {
    return {
      ok: false,
      errors: [{ code: 'snapshot.invalid', path: '', message: 'The snapshot must be a JSON object.' }],
    };
  }
  /** @type {Record<string, unknown>} */
  let current = { ...document };
  if (!Number.isInteger(current.schemaVersion)) {
    return {
      ok: false,
      errors: [{ code: 'schema.invalid', path: '/schemaVersion', message: 'schemaVersion must be an integer.' }],
    };
  }
  const migratedFrom = /** @type {number} */ (current.schemaVersion);
  if (migratedFrom > SNAPSHOT_SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [{
        code: 'schema.unsupported-version',
        path: '/schemaVersion',
        message: `Unsupported snapshot schemaVersion ${migratedFrom}; this studio opens version ${SNAPSHOT_SCHEMA_VERSION}.`,
      }],
    };
  }
  while (/** @type {number} */ (current.schemaVersion) < SNAPSHOT_SCHEMA_VERSION) {
    const next = /** @type {number} */ (current.schemaVersion) + 1;
    const step = SNAPSHOT_MIGRATIONS[next];
    if (typeof step !== 'function') {
      return {
        ok: false,
        errors: [{
          code: 'schema.migration-missing',
          path: '/schemaVersion',
          message: `No forward migration from snapshot schemaVersion ${current.schemaVersion} to ${next}.`,
        }],
      };
    }
    current = step(current);
    if (current.schemaVersion !== next) {
      return {
        ok: false,
        errors: [{
          code: 'schema.migration-failed',
          path: '/schemaVersion',
          message: `Migration to snapshot schemaVersion ${next} did not set schemaVersion correctly.`,
        }],
      };
    }
  }
  return {
    ok: true,
    document: /** @type {SnapshotDocument} */ (/** @type {unknown} */ (current)),
    migratedFrom,
  };
}

/** @param {unknown} v @returns {v is Record<string, unknown>} */
function isObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
