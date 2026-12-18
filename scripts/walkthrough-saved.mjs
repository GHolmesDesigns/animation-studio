// Read-only report of retained timing edits and undos (C214).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROJECT_LIMITS, validateProjectDocument } from '../src/project/project-schema.js';
import { formatMoment, formatLength, TICKS_PER_SECOND } from '../studio/time.js';

const SHA = /^[a-f0-9]{64}$/;

function readDocument(file, expectedHash) {
  if (statSync(file).size > PROJECT_LIMITS.documentBytes) throw Error('Project document is too large.');
  const bytes = readFileSync(file);
  if (expectedHash && createHash('sha256').update(bytes).digest('hex') !== expectedHash) {
    throw Error('A history blob failed its hash check.');
  }
  const doc = JSON.parse(bytes.toString('utf8'));
  const errors = validateProjectDocument(doc);
  if (errors.length) throw Error('Invalid project document: ' + errors[0].message);
  return doc;
}

function readLog(directory) {
  const file = join(directory, 'history', 'log.json');
  if (!existsSync(file)) return { undo: [], redo: [] };
  if (statSync(file).size > 4 * 1024 * 1024) throw Error('History log is too large.');
  const log = JSON.parse(readFileSync(file, 'utf8'));
  if (log?.schemaVersion !== 1 || !Array.isArray(log.undo) || !Array.isArray(log.redo)
    || log.undo.length + log.redo.length > 100) throw Error('Invalid history log.');
  for (const entry of [...log.undo, ...log.redo]) {
    if (!entry || typeof entry.label !== 'string' || !Number.isSafeInteger(entry.atTicks) || entry.atTicks < 0) {
      throw Error('Invalid history entry.');
    }
    for (const patch of [entry.restore, entry.forward]) {
      if (!patch || !Array.isArray(patch.files) || !Array.isArray(patch.remove)
        || patch.files.some((f) => !f || typeof f.path !== 'string' || typeof f.sha256 !== 'string' || !SHA.test(f.sha256))
        || patch.remove.some((path) => typeof path !== 'string')) throw Error('Invalid history patch.');
    }
  }
  return log;
}

function version(directory, patch, fallback) {
  if (patch.remove.includes('project.json')) throw Error('History removes the project document.');
  const ref = patch.files.find((file) => file.path === 'project.json');
  if (!ref) return fallback;
  return readDocument(join(directory, 'history', 'blobs', ref.sha256), ref.sha256);
}

function timingChanges(before, after) {
  const changes = [];
  const oldScenes = new Map(before.scenes.map((scene) => [scene.id, scene]));
  for (const scene of after.scenes) {
    const old = oldScenes.get(scene.id);
    if (!old) continue;
    const name = scene.id;
    if (old.phrase !== scene.phrase) {
      changes.push(name + ' opening words: ' + (old.phrase || '(none)') + ' → ' + (scene.phrase || '(none)'));
    }
    if (old.cueTicks !== scene.cueTicks) {
      changes.push(name + ' start: ' + formatMoment(old.cueTicks) + ' → ' + formatMoment(scene.cueTicks));
    }
    if (old.holdTicks !== scene.holdTicks) {
      changes.push(name + ' end pause: ' + formatLength(old.holdTicks) + ' → ' + formatLength(scene.holdTicks));
    }
    const oldCues = new Map(old.objectCues.map((cue) => [cue.layerId, cue]));
    for (const cue of scene.objectCues) {
      const previous = oldCues.get(cue.layerId);
      if (previous && previous.cueTicks !== cue.cueTicks) {
        changes.push(name + ' / ' + cue.layerId + ' start: ' + formatMoment(previous.cueTicks) + ' → ' + formatMoment(cue.cueTicks));
      }
    }
  }
  return changes;
}

function stamp(ticks) {
  const date = new Date(ticks / TICKS_PER_SECOND * 1000);
  if (!Number.isFinite(date.getTime())) throw Error('Invalid history timestamp.');
  return date.toISOString();
}

// The redo stack retains original save times, but no Undo event times.
// New saves clear that stack, so only retained history can be reported.
export function walkthroughSaved(directory, since = null) {
  if (since !== null && (!Number.isSafeInteger(since) || since % 1000 !== 0)) {
    throw Error('--since requires an ISO timestamp with a time zone and whole-second precision.');
  }
  const current = readDocument(join(directory, 'project.json'));
  const log = readLog(directory);
  const saves = [];
  let cursor = current;
  for (const entry of [...log.undo].reverse()) {
    const previous = version(directory, entry.restore, cursor);
    saves.push({ entry, changes: timingChanges(previous, cursor) });
    cursor = previous;
  }
  saves.reverse();

  const undos = [];
  cursor = current;
  for (const entry of log.redo) {
    const original = version(directory, entry.forward, cursor);
    saves.push({ entry, changes: timingChanges(cursor, original) });
    undos.push({ label: entry.label, originalSaveTime: stamp(entry.atTicks), changes: timingChanges(original, cursor) });
    cursor = original;
  }
  return {
    saves: saves.filter(({ entry }) => since === null || entry.atTicks / TICKS_PER_SECOND * 1000 >= since)
      .sort((a, b) => a.entry.atTicks - b.entry.atTicks)
      .map(({ entry, changes }) => ({ label: entry.label, time: stamp(entry.atTicks), changes })),
    undos,
  };
}

function main(args) {
  let directory, since = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--since') {
      const value = args[++i];
      if (since !== null || !value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(value)
        || !Number.isFinite(Date.parse(value))) {
        throw Error('--since requires an ISO timestamp with a time zone and whole-second precision, e.g. 2023-11-14T22:13:20Z.');
      }
      since = Date.parse(value);
    } else if (!directory && !args[i].startsWith('--')) directory = args[i];
    else throw Error('Usage: walkthrough:saved -- <project folder> [--since <ISO timestamp>]');
  }
  if (!directory) throw Error('Usage: walkthrough:saved -- <project folder> [--since <ISO timestamp>]');
  const result = walkthroughSaved(resolve(directory), since);
  if (!result.saves.length) console.log('Nothing was saved in the requested period among retained history.');
  for (const step of result.saves) {
    console.log('Saved ' + step.time + ' — ' + step.label);
    for (const change of step.changes) console.log('  ' + change);
    if (!step.changes.length) console.log('  No scene starts, layer starts or end pauses changed.');
  }
  if (result.undos.length) {
    console.log('Retained Undo steps follow. Undo time is unavailable, so these may precede --since.');
    for (const step of result.undos) {
      console.log('Undone — ' + step.label + ' (original save ' + step.originalSaveTime + ')');
      for (const change of step.changes) console.log('  ' + change);
      if (!step.changes.length) console.log('  No scene starts, layer starts or end pauses changed.');
    }
  }
  console.log('History retains up to 100 steps; later edits can clear undone steps.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
