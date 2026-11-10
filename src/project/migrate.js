// @ts-check
// Forward migrations for the pilot project document (decision record 0008).
//
// Every schema bump adds one function here and an archived fixture under
// fixtures/archived-projects/vN/. Reading always migrates to the current
// version before the session replaces an open project.

import { PROJECT_SCHEMA_VERSION } from './project-schema.js';

/**
 * @typedef {import('./project-schema.js').ProjectDocument} ProjectDocument
 * @typedef {import('./project-schema.js').ProjectError} ProjectError
 */

/**
 * Migrations keyed by the version they produce. To introduce schema N+1, add
 * an entry `N+1: (doc) => nextDoc` and archive a fixture at the previous version.
 * @type {Readonly<Record<number, (doc: ProjectDocument) => ProjectDocument>>}
 */
export const MIGRATIONS = Object.freeze({
  // Schema 1 is the first on-disk format. There is no older version to migrate
  // from yet; the archived v1 fixture locks the contract for the next bump.
});

/**
 * Bring a validated project document up to PROJECT_SCHEMA_VERSION.
 * @param {ProjectDocument} document
 * @returns {{ ok: true, document: ProjectDocument, migratedFrom: number } | { ok: false, errors: ProjectError[] }}
 */
export function migrateProjectDocument(document) {
  let current = document;
  const migratedFrom = current.schemaVersion;
  if (current.schemaVersion > PROJECT_SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [{
        code: 'schema.unsupported-version',
        path: '/schemaVersion',
        message: `Unsupported schemaVersion ${current.schemaVersion}; this studio opens version ${PROJECT_SCHEMA_VERSION}.`,
      }],
    };
  }
  while (current.schemaVersion < PROJECT_SCHEMA_VERSION) {
    const next = current.schemaVersion + 1;
    const step = MIGRATIONS[next];
    if (typeof step !== 'function') {
      return {
        ok: false,
        errors: [{
          code: 'schema.migration-missing',
          path: '/schemaVersion',
          message: `No forward migration from schemaVersion ${current.schemaVersion} to ${next}.`,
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
          message: `Migration to schemaVersion ${next} did not set schemaVersion correctly.`,
        }],
      };
    }
  }
  return { ok: true, document: current, migratedFrom };
}
