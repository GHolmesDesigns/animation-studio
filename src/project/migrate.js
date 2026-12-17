// @ts-check
// Forward migrations for the pilot project document (decision record 0008).
//
// Every schema bump adds one function here and an archived fixture under
// fixtures/archived-projects/vN/. Reading always migrates to the current
// version before the session replaces an open project.

import { DEFAULT_FRAME_SIZE } from '../scene/frame-sizes.js';
import { PROJECT_SCHEMA_VERSION } from './project-schema.js';
import { defaultObjectReveal } from './reveal.js';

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
  /**
   * Schema 2 adds project narration and per-scene cue/hold fields (decision 0009).
   * objectCues stay empty here; load fills them from authored stroke starts once
   * the scene handoff is open, so the archived v1 fixture stays byte-stable.
   * @param {ProjectDocument} doc
   */
  2: (doc) => ({
    ...doc,
    schemaVersion: 2,
    narration: null,
    scenes: doc.scenes.map((scene) => ({
      ...scene,
      cueTicks: 0,
      holdTicks: 0,
      objectCues: [],
    })),
  }),
  /**
   * Schema 3 stores an object draw duration in ticks (decision 0024).
   * null keeps the fixed pen speed. Stroke ticks already on the document stay put.
   * @param {ProjectDocument} doc
   */
  3: (doc) => ({
    ...doc,
    schemaVersion: 3,
    scenes: doc.scenes.map((scene) => ({
      ...scene,
      objectCues: scene.objectCues.map((cue) => ({
        layerId: cue.layerId,
        cueTicks: cue.cueTicks,
        drawDurationTicks: null,
      })),
    })),
  }),
  /**
   * Schema 4 stores a per-object reveal mode (decision 0031). Draw keeps the
   * pen; wipe/fade/pop skip it. Every migrated object starts on draw.
   * @param {ProjectDocument} doc
   */
  4: (doc) => ({
    ...doc,
    schemaVersion: 4,
    scenes: doc.scenes.map((scene) => ({
      ...scene,
      objectCues: scene.objectCues.map((cue) => ({
        layerId: cue.layerId,
        cueTicks: cue.cueTicks,
        drawDurationTicks: cue.drawDurationTicks ?? null,
        reveal: defaultObjectReveal(),
      })),
    })),
  }),
  /**
   * Schema 5 stores word timings on the narration clip (decision 0038).
   * Older clips have no words. Replacing the narration later clears them.
   * @param {ProjectDocument} doc
   */
  5: (doc) => ({
    ...doc,
    schemaVersion: 5,
    narration: doc.narration === null ? null : {
      file: doc.narration.file,
      sha256: doc.narration.sha256,
      sampleRate: doc.narration.sampleRate,
      channels: doc.narration.channels,
      bitsPerSample: doc.narration.bitsPerSample,
      durationTicks: doc.narration.durationTicks,
      durationSamples: doc.narration.durationSamples,
      words: null,
      wordsSource: null,
    },
  }),
  /**
   * Schema 6 stores a word anchor on each object cue (decision 0024, C053).
   * null means the paced fit still packs from the scene start. Stroke ticks
   * already on the document stay put.
   * @param {ProjectDocument} doc
   */
  6: (doc) => ({
    ...doc,
    schemaVersion: 6,
    scenes: doc.scenes.map((scene) => ({
      ...scene,
      objectCues: scene.objectCues.map((cue) => ({
        layerId: cue.layerId,
        cueTicks: cue.cueTicks,
        drawDurationTicks: cue.drawDurationTicks ?? null,
        reveal: cue.reveal ?? defaultObjectReveal(),
        anchor: null,
      })),
    })),
  }),
  /**
   * Schema 7 stores each scene's narration opening phrase so a later
   * time-to-narration run can re-time without retyping (decision 0077 / C129).
   * null means no phrase is saved yet (or the scene has no words of its own).
   * @param {ProjectDocument} doc
   */
  7: (doc) => ({
    ...doc,
    schemaVersion: 7,
    scenes: doc.scenes.map((scene) => ({
      ...scene,
      phrase: null,
    })),
  }),
  /**
   * Schema 8 records which word ties were picked by hand, so Time to narration
   * can keep them (decision 0089 / C154). A tie carries the mark only when it
   * was picked; the mark is omitted otherwise, so every tie in a migrated project
   * counts as set by the rule and the project times as it did before.
   * @param {ProjectDocument} doc
   */
  8: (doc) => ({
    ...doc,
    schemaVersion: 8,
  }),
  /**
   * Schema 9 stores the project's frame size (decision 0100 / C168). Every
   * older project was made for 1920×1080, so that is what it opens as. Its
   * scenes are not touched, so its frames are the same as before.
   * @param {ProjectDocument} doc
   */
  9: (doc) => ({
    ...doc,
    schemaVersion: 9,
    size: { ...DEFAULT_FRAME_SIZE },
  }),
  /** Schema 10 adds one optional music track under narration (decision 0103). */
  10: (doc) => ({
    ...doc,
    schemaVersion: 10,
    music: null,
  }),
  /** Older projects used the scene wipe at every incoming boundary.
   * @param {ProjectDocument} doc */
  11: (doc) => ({
    ...doc,
    schemaVersion: 11,
    scenes: doc.scenes.map((scene) => ({ ...scene, transitionIn: /** @type {const} */ ('wipe') })),
  }),
  /** Earlier projects cannot establish whether a picked drawing was moved.
   * @param {ProjectDocument} doc */
  12: (doc) => ({
    ...doc,
    schemaVersion: 12,
    scenes: doc.scenes.map((scene) => ({
      ...scene,
      objectCues: scene.objectCues.map((cue) => {
        const { anchorMoved: _moved, anchorMatchedTicks: _matched, ...prior } = cue;
        return prior;
      }),
    })),
  }),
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
