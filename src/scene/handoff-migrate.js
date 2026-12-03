// @ts-check
// Forward migrations for the prepared-scene handoff (decision 0076).

import { SUPPORTED_SCHEMA_VERSION } from './handoff-schema.js';

/**
 * @typedef {import('./handoff-schema.js').HandoffError} HandoffError
 */

/**
 * @param {unknown} manifest
 * @returns {{ ok: true, manifest: Record<string, unknown> } | { ok: false, errors: HandoffError[] }}
 */
export function migrateHandoffManifest(manifest) {
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    return {
      ok: false,
      errors: [{ code: 'manifest.invalid', path: '', message: 'The handoff must be a JSON object.' }],
    };
  }
  /** @type {Record<string, unknown>} */
  let current = /** @type {Record<string, unknown>} */ (manifest);
  const from = typeof current.schemaVersion === 'number' ? current.schemaVersion : 0;
  if (from > SUPPORTED_SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [{
        code: 'schema.unsupported-version',
        path: '/schemaVersion',
        message: `Unsupported schemaVersion ${JSON.stringify(current.schemaVersion)}; this studio opens version ${SUPPORTED_SCHEMA_VERSION}.`,
      }],
    };
  }
  while (/** @type {number} */ (current.schemaVersion) < SUPPORTED_SCHEMA_VERSION) {
    const next = /** @type {number} */ (current.schemaVersion) + 1;
    if (next === 2) {
      current = { ...current, schemaVersion: 2 };
    } else if (next === 3) {
      current = { ...current, schemaVersion: 3 };
    } else if (next === 4) {
      const layers = Array.isArray(current.layers)
        ? current.layers.map((layer) => {
          if (typeof layer !== 'object' || layer === null || Array.isArray(layer)) return layer;
          return { ...layer, offsetX: 0, offsetY: 0 };
        })
        : current.layers;
      current = { ...current, schemaVersion: 4, layers };
    } else if (next === 5) {
      // Optional layer.transform (opacity / flip). Absence means identity.
      current = { ...current, schemaVersion: 5 };
    } else if (next === 6) {
      // Optional scale / rotation / matrix on layer.transform. Absence means identity.
      current = { ...current, schemaVersion: 6 };
    } else {
      return {
        ok: false,
        errors: [{
          code: 'schema.migration-missing',
          path: '/schemaVersion',
          message: `No forward migration from schemaVersion ${current.schemaVersion} to ${next}.`,
        }],
      };
    }
    if (current.schemaVersion !== next) {
      return {
        ok: false,
        errors: [{
          code: 'schema.migration-failed',
          path: '/schemaVersion',
          message: `Migration to schemaVersion ${next} did not set schemaVersion correctly.`,
        }],
      };
    }
  }
  return { ok: true, manifest: current, migratedFrom: from };
}