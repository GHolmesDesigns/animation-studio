// @ts-check
// Per-project undo history for studio writes (decision 0078).
//
// Each save that changes the project records one entry. The entry keeps the previous
// project.json, the previous handoff of each scene the write changed, and
// any scene or narration file the write added, replaced, or removed. Bytes
// are stored by SHA-256 under history/blobs so a deleted scene can be
// restored after a later add reuses its scene id.
//
// renders/ (freeze snapshots and exports) and uploads/ are not part of an
// entry, so they are neither recorded nor undone. Age is measured in integer
// ticks from a clock the caller injects. This module does not read the wall
// clock.

import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, rmdirSync,
  statSync, writeFileSync,
} from 'node:fs';
import { join, sep } from 'node:path';
import { TICKS_PER_SECOND } from '../scene/timeline.js';
import { studioError } from './paths.js';

/** @typedef {import('./paths.js').StudioError} StudioError */

export const HISTORY_DIR = 'history';
export const HISTORY_STEP_CAP = 100;
/** Steps older than 24 hours are pruned when the project opens. */
export const HISTORY_KEEP_TICKS = 24 * 60 * 60 * TICKS_PER_SECOND;

const BLOB_DIR = 'blobs';
const LOG_FILE = 'log.json';
const LOG_SCHEMA = 1;
const TRACKED_DIRS = ['scenes', 'narration', 'music'];

/**
 * @typedef {{ sha256: string, bytes: Buffer }} TrackedFile
 * @typedef {{ files: Map<string, TrackedFile>, stateSha256: string }} StudioTreeSnapshot
 * @typedef {{ path: string, sha256: string }} HistoryFileRef
 * @typedef {{ files: HistoryFileRef[], remove: string[] }} HistoryPatch
 * @typedef {{
 *   label: string,
 *   atTicks: number,
 *   fromSha256: string,
 *   stateSha256: string,
 *   restore: HistoryPatch,
 *   forward: HistoryPatch,
 * }} HistoryEntry
 * @typedef {{ schemaVersion: number, undo: HistoryEntry[], redo: HistoryEntry[] }} HistoryLog
 */

/**
 * @param {unknown} value
 * @returns {number}
 */
export function studioNowTicks(value) {
  const ticks = typeof value === 'function' ? /** @type {() => unknown} */ (value)() : value;
  if (typeof ticks !== 'number' || !Number.isInteger(ticks) || ticks < 0) return 0;
  return ticks;
}

/**
 * @param {string} path
 * @returns {boolean}
 */
function isTrackedPath(path) {
  if (path === 'project.json') return true;
  if (!path.startsWith('scenes/') && !path.startsWith('narration/') && !path.startsWith('music/')) return false;
  if (path.includes('..') || path.includes('\\') || path.includes('\0') || path.endsWith('/')) return false;
  return true;
}

/**
 * @param {string} value
 * @returns {boolean}
 */
function isSha256(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

/**
 * @param {Map<string, TrackedFile>} files
 * @returns {string}
 */
function hashTree(files) {
  const hash = createHash('sha256');
  for (const path of [...files.keys()].sort()) {
    hash.update(path);
    hash.update('\0');
    hash.update(/** @type {TrackedFile} */ (files.get(path)).sha256);
    hash.update('\0');
  }
  return hash.digest('hex');
}

/**
 * Hash of the editable project files (project.json, scenes, narration, music).
 * history/, renders/, and uploads/ are excluded.
 * @param {string} directory
 * @returns {string}
 */
export function hashStudioProjectState(directory) {
  return hashTree(readTrackedFiles(directory).files);
}

/**
 * @param {string} directory
 * @param {string} relativePath
 * @returns {string | null}
 */
function absoluteTracked(directory, relativePath) {
  if (!isTrackedPath(relativePath)) return null;
  const absolute = join(directory, ...relativePath.split('/'));
  const prefix = directory.endsWith(sep) ? directory : `${directory}${sep}`;
  if (absolute !== directory && !absolute.startsWith(prefix)) return null;
  return absolute;
}

/**
 * @param {string} directory
 * @returns {StudioTreeSnapshot}
 */
function readTrackedFiles(directory) {
  /** @type {Map<string, TrackedFile>} */
  const files = new Map();
  const add = (/** @type {string} */ relativePath) => {
    const absolute = absoluteTracked(directory, relativePath);
    if (absolute === null || !existsSync(absolute)) return;
    let st;
    try {
      st = statSync(absolute);
    } catch {
      return;
    }
    if (!st.isFile()) return;
    const bytes = readFileSync(absolute);
    files.set(relativePath, {
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes,
    });
  };

  add('project.json');
  const walk = (/** @type {string} */ relativeDir) => {
    const absolute = join(directory, ...relativeDir.split('/'));
    if (!existsSync(absolute)) return;
    let entries;
    try {
      entries = readdirSync(absolute, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const relativePath = `${relativeDir}/${entry.name}`;
      if (entry.isDirectory()) walk(relativePath);
      else if (entry.isFile()) add(relativePath);
    }
  };
  for (const root of TRACKED_DIRS) walk(root);
  return { files, stateSha256: hashTree(files) };
}

/**
 * In-memory copy of the editable project tree. Call this before a write mutates
 * the folder. Nothing is stored under history/ until the save succeeds.
 * @param {string} directory
 * @returns {StudioTreeSnapshot}
 */
export function snapshotStudioTree(directory) {
  return readTrackedFiles(directory);
}

/**
 * @param {unknown} value
 * @returns {value is HistoryPatch}
 */
function isPatch(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const patch = /** @type {{ files?: unknown, remove?: unknown }} */ (value);
  if (!Array.isArray(patch.files) || !Array.isArray(patch.remove)) return false;
  for (const file of patch.files) {
    if (file === null || typeof file !== 'object') return false;
    const ref = /** @type {{ path?: unknown, sha256?: unknown }} */ (file);
    if (typeof ref.path !== 'string' || !isTrackedPath(ref.path) || !isSha256(String(ref.sha256))) return false;
  }
  for (const path of patch.remove) {
    if (typeof path !== 'string' || !isTrackedPath(path)) return false;
  }
  return true;
}

/**
 * @param {unknown} value
 * @returns {value is HistoryEntry}
 */
function isEntry(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const entry = /** @type {Partial<HistoryEntry>} */ (value);
  return typeof entry.label === 'string'
    && entry.label.trim() !== ''
    && Number.isInteger(entry.atTicks)
    && /** @type {number} */ (entry.atTicks) >= 0
    && isSha256(String(entry.fromSha256))
    && isSha256(String(entry.stateSha256))
    && isPatch(entry.restore)
    && isPatch(entry.forward);
}

/**
 * @param {unknown} value
 * @returns {HistoryLog | null}
 */
function parseLog(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const log = /** @type {{ schemaVersion?: unknown, undo?: unknown, redo?: unknown }} */ (value);
  if (log.schemaVersion !== LOG_SCHEMA || !Array.isArray(log.undo) || !Array.isArray(log.redo)) return null;
  if (!log.undo.every(isEntry) || !log.redo.every(isEntry)) return null;
  return {
    schemaVersion: LOG_SCHEMA,
    undo: /** @type {HistoryEntry[]} */ (log.undo),
    redo: /** @type {HistoryEntry[]} */ (log.redo),
  };
}

/**
 * @param {string} directory
 * @returns {{ ok: true, log: HistoryLog, existed: boolean } | { ok: false, errors: StudioError[] }}
 */
function loadLog(directory) {
  const path = join(directory, HISTORY_DIR, LOG_FILE);
  if (!existsSync(path)) {
    return {
      ok: true,
      existed: false,
      log: { schemaVersion: LOG_SCHEMA, undo: [], redo: [] },
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return {
      ok: false,
      errors: [studioError(
        'history.unreadable',
        '/history',
        'The edit history could not be read. The project folder was not changed.',
      )],
    };
  }
  const log = parseLog(parsed);
  if (log === null) {
    return {
      ok: false,
      errors: [studioError(
        'history.unreadable',
        '/history',
        'The edit history could not be read. The project folder was not changed.',
      )],
    };
  }
  return { ok: true, existed: true, log };
}

/**
 * @param {string} directory
 * @param {HistoryLog} log
 */
function writeLog(directory, log) {
  const dir = join(directory, HISTORY_DIR);
  mkdirSync(dir, { recursive: true });
  const text = `${JSON.stringify(log)}\n`;
  const finalPath = join(dir, LOG_FILE);
  const temporary = join(dir, 'log.json.tmp');
  writeFileSync(temporary, text, 'utf8');
  rmSync(finalPath, { force: true });
  renameSync(temporary, finalPath);
}

/**
 * @param {string} directory
 * @param {HistoryLog} log
 */
function collectBlobs(directory, log) {
  /** @type {Set<string>} */
  const used = new Set();
  for (const entry of [...log.undo, ...log.redo]) {
    for (const file of [...entry.restore.files, ...entry.forward.files]) used.add(file.sha256);
  }
  const blobDir = join(directory, HISTORY_DIR, BLOB_DIR);
  if (!existsSync(blobDir)) return;
  for (const name of readdirSync(blobDir)) {
    if (!used.has(name)) rmSync(join(blobDir, name), { force: true });
  }
}

/**
 * @param {string} directory
 * @param {string} sha256
 * @param {Buffer} bytes
 */
function storeBlob(directory, sha256, bytes) {
  const blobDir = join(directory, HISTORY_DIR, BLOB_DIR);
  mkdirSync(blobDir, { recursive: true });
  const dest = join(blobDir, sha256);
  if (existsSync(dest)) return;
  writeFileSync(dest, bytes);
}

/**
 * @param {HistoryLog} log
 * @param {number} nowTicks
 * @returns {boolean}
 */
function pruneLog(log, nowTicks) {
  const beforeUndo = log.undo.length;
  const beforeRedo = log.redo.length;
  // Older saves could record identical states. Removing these preserves the
  // state chain and lets the next undo or redo reach a meaningful edit.
  log.undo = log.undo.filter((entry) => entry.fromSha256 !== entry.stateSha256);
  log.redo = log.redo.filter((entry) => entry.fromSha256 !== entry.stateSha256);
  while (log.undo.length > 0 && nowTicks - log.undo[0].atTicks >= HISTORY_KEEP_TICKS) {
    log.undo.shift();
  }
  while (log.redo.length > 0 && nowTicks - log.redo[log.redo.length - 1].atTicks >= HISTORY_KEEP_TICKS) {
    log.redo.pop();
  }
  return log.undo.length !== beforeUndo || log.redo.length !== beforeRedo;
}

/**
 * Drop steps older than 24 hours and empty steps from older saves.
 * @param {string} directory
 * @param {number} nowTicks
 * @returns {{ ok: true } | { ok: false, errors: StudioError[] }}
 */
export function pruneStudioHistory(directory, nowTicks) {
  const ticks = studioNowTicks(nowTicks);
  const loaded = loadLog(directory);
  if (!loaded.ok) return loaded;
  if (!loaded.existed) return { ok: true };
  if (!pruneLog(loaded.log, ticks)) return { ok: true };
  writeLog(directory, loaded.log);
  collectBlobs(directory, loaded.log);
  return { ok: true };
}

/**
 * @param {string} label
 * @returns {string}
 */
function cleanLabel(label) {
  const text = String(label ?? '').replace(/\s+/g, ' ').trim();
  if (text === '') return 'Edit project';
  return text.slice(0, 200);
}

/**
 * @param {StudioTreeSnapshot} before
 * @param {StudioTreeSnapshot} after
 * @returns {{ restore: HistoryPatch, forward: HistoryPatch }}
 */
function diffTrees(before, after) {
  /** @type {HistoryPatch} */
  const restore = { files: [], remove: [] };
  /** @type {HistoryPatch} */
  const forward = { files: [], remove: [] };
  const paths = new Set([...before.files.keys(), ...after.files.keys()]);
  for (const path of [...paths].sort()) {
    const previous = before.files.get(path);
    const next = after.files.get(path);
    if (previous && next && previous.sha256 === next.sha256) continue;
    if (previous) restore.files.push({ path, sha256: previous.sha256 });
    else restore.remove.push(path);
    if (next) forward.files.push({ path, sha256: next.sha256 });
    else forward.remove.push(path);
  }
  return { restore, forward };
}

/**
 * Record one successful change. `before` is the snapshot taken before the
 * write changed the folder. A new change clears redo and keeps at most 100 steps.
 * @param {string} directory
 * @param {StudioTreeSnapshot} before
 * @param {{ label?: string, nowTicks?: number }} [options]
 */
export function commitStudioHistory(directory, before, options = {}) {
  const nowTicks = studioNowTicks(options.nowTicks);
  const after = readTrackedFiles(directory);
  if (before.stateSha256 === after.stateSha256) return { ok: /** @type {const} */ (true) };
  const { restore, forward } = diffTrees(before, after);
  for (const file of restore.files) {
    const previous = before.files.get(file.path);
    if (!previous || previous.sha256 !== file.sha256) {
      throw new Error(`History is missing the previous bytes for ${file.path}.`);
    }
    storeBlob(directory, previous.sha256, previous.bytes);
  }
  for (const file of forward.files) {
    const next = after.files.get(file.path);
    if (!next || next.sha256 !== file.sha256) {
      throw new Error(`History is missing the saved bytes for ${file.path}.`);
    }
    storeBlob(directory, next.sha256, next.bytes);
  }

  const loaded = loadLog(directory);
  if (!loaded.ok) return loaded;
  const log = loaded.log;
  pruneLog(log, nowTicks);
  log.redo = [];
  log.undo.push({
    label: cleanLabel(options.label ?? ''),
    atTicks: nowTicks,
    fromSha256: before.stateSha256,
    stateSha256: after.stateSha256,
    restore,
    forward,
  });
  while (log.undo.length > HISTORY_STEP_CAP) log.undo.shift();
  writeLog(directory, log);
  collectBlobs(directory, log);
  return { ok: /** @type {const} */ (true) };
}

/**
 * @param {string} directory
 * @param {HistoryPatch} patch
 * @returns {StudioError | null}
 */
function patchReady(directory, patch) {
  for (const file of patch.files) {
    if (!isTrackedPath(file.path) || !isSha256(file.sha256)) {
      return studioError(
        'history.unreadable',
        '/history',
        'The edit history could not be read. The project folder was not changed.',
      );
    }
    const blob = join(directory, HISTORY_DIR, BLOB_DIR, file.sha256);
    if (!existsSync(blob)) {
      return studioError(
        'history.unreadable',
        '/history',
        'The edit history is missing a saved file. The project folder was not changed.',
      );
    }
    const bytes = readFileSync(blob);
    if (createHash('sha256').update(bytes).digest('hex') !== file.sha256) {
      return studioError(
        'history.unreadable',
        '/history',
        'The edit history is missing a saved file. The project folder was not changed.',
      );
    }
  }
  return null;
}

/**
 * @param {string} directory
 */
function removeEmptyTrackedDirs(directory) {
  const prune = (/** @type {string} */ absolute) => {
    if (!existsSync(absolute)) return;
    let entries;
    try {
      entries = readdirSync(absolute, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) prune(join(absolute, entry.name));
    }
    let remaining;
    try {
      remaining = readdirSync(absolute);
    } catch {
      return;
    }
    if (remaining.length === 0) rmdirSync(absolute);
  };
  for (const root of TRACKED_DIRS) prune(join(directory, root));
}

/**
 * @param {string} directory
 * @param {HistoryPatch} patch
 */
function applyPatch(directory, patch) {
  for (const relativePath of patch.remove) {
    const absolute = absoluteTracked(directory, relativePath);
    if (absolute !== null) rmSync(absolute, { force: true });
  }
  for (const file of patch.files) {
    const absolute = absoluteTracked(directory, file.path);
    if (absolute === null) continue;
    mkdirSync(join(absolute, '..'), { recursive: true });
    writeFileSync(absolute, readFileSync(join(directory, HISTORY_DIR, BLOB_DIR, file.sha256)));
  }
  removeEmptyTrackedDirs(directory);
}

/**
 * @param {HistoryLog} log
 */
function historyView(log) {
  const undo = log.undo.length > 0 ? log.undo[log.undo.length - 1] : null;
  const redo = log.redo.length > 0 ? log.redo[0] : null;
  return {
    undoLabel: undo === null ? null : undo.label,
    redoLabel: redo === null ? null : redo.label,
    undoCount: log.undo.length,
    redoCount: log.redo.length,
  };
}

/**
 * @param {string} directory
 * @param {number} nowTicks
 * @returns {{ ok: true, log: HistoryLog } | { ok: false, errors: StudioError[] }}
 */
function openedLog(directory, nowTicks) {
  const loaded = loadLog(directory);
  if (!loaded.ok) return loaded;
  const changed = pruneLog(loaded.log, studioNowTicks(nowTicks));
  if (changed) {
    writeLog(directory, loaded.log);
    collectBlobs(directory, loaded.log);
  }
  return { ok: true, log: loaded.log };
}

/**
 * Labels of the next undo and redo, and how many steps are kept.
 * Expired steps are hidden on read and removed on the next history action or edit.
 * @param {string} directory
 * @param {number} nowTicks
 */
export function readStudioHistory(directory, nowTicks) {
  const loaded = loadLog(directory);
  if (!loaded.ok) return loaded;
  pruneLog(loaded.log, studioNowTicks(nowTicks));
  return { ok: /** @type {const} */ (true), ...historyView(loaded.log) };
}

/**
 * @param {string} code
 * @param {string} message
 * @returns {{ ok: false, errors: StudioError[] }}
 */
function historyError(code, message) {
  return { ok: false, errors: [studioError(code, '/history', message)] };
}

/**
 * @param {string} directory
 * @param {number} nowTicks
 * @param {'undo' | 'redo'} direction
 */
function stepHistory(directory, nowTicks, direction) {
  const opened = openedLog(directory, nowTicks);
  if (!opened.ok) return opened;
  const log = opened.log;
  const entry = direction === 'undo' ? log.undo[log.undo.length - 1] : log.redo[0];
  if (!entry) {
    const message = direction === 'undo'
      ? 'There is no edit to undo.'
      : 'There is no edit to redo.';
    return historyError('history.empty', message);
  }
  const current = hashStudioProjectState(directory);
  const expected = direction === 'undo' ? entry.stateSha256 : entry.fromSha256;
  if (current !== expected) {
    return historyError(
      'history.stale',
      'The project folder no longer matches the last recorded edit. It was left unchanged.',
    );
  }
  const patch = direction === 'undo' ? entry.restore : entry.forward;
  const unreadable = patchReady(directory, patch);
  if (unreadable !== null) return { ok: /** @type {const} */ (false), errors: [unreadable] };

  applyPatch(directory, patch);
  if (direction === 'undo') {
    log.undo.pop();
    log.redo.unshift(entry);
  } else {
    log.redo.shift();
    log.undo.push(entry);
  }
  writeLog(directory, log);
  return {
    ok: /** @type {const} */ (true),
    label: entry.label,
    ...historyView(log),
  };
}

/**
 * Restore the project folder to the state before the latest recorded write.
 * Refuses with history.empty or history.stale and does not modify the folder.
 * @param {string} directory
 * @param {number} nowTicks
 */
export function undoStudioEdit(directory, nowTicks) {
  return stepHistory(directory, nowTicks, 'undo');
}

/**
 * Reapply the last undone write. A newer write clears these steps.
 * @param {string} directory
 * @param {number} nowTicks
 */
export function redoStudioEdit(directory, nowTicks) {
  return stepHistory(directory, nowTicks, 'redo');
}
