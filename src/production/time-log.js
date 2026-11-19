// @ts-check
// A production's time log (C068, decision 0002): the owner's hands-on minutes,
// entered by category, kept apart from the produce command's unattended wait.
//
// time-log.json in the production's output folder holds the hands-on entries,
// appended one at a time and never rewritten: a correction is a new entry with
// a note. Render wait is not entered: it is read from the folder's run-log.json
// (C065), and it is never added to the hands-on total.

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * @typedef {'artwork-preparation' | 'cue-timing' | 'motion-cleanup' | 'revision'} HandsOnCategory
 * @typedef {{ category: HandsOnCategory, minutes: number, note: string, enteredAt: string }} TimeEntry
 * @typedef {{ kind: 'animation-studio.time-log', schemaVersion: 1, entries: TimeEntry[] }} TimeLog
 * @typedef {{ code: string, message: string }} TimeLogError
 * @typedef {{ step: string, scene: string | null, ms: number, detail?: unknown }} RunStep
 */

export const TIME_LOG_FILE = 'time-log.json';
export const TIME_SUMMARY_FILE = 'time-summary.md';
export const RUN_LOG_FILE = 'run-log.json';

/** The hands-on categories of decision 0002, with their labels. Render wait is not one of them. */
export const HANDS_ON_CATEGORIES = /** @type {const} */ ({
  'artwork-preparation': 'Artwork preparation',
  'cue-timing': 'Cue timing',
  'motion-cleanup': 'Motion cleanup',
  revision: 'Revision',
});

/**
 * The produce command's steps that are render wait: transcription (the words
 * step when it transcribed the narration), the fits, freeze, export and the
 * report. Every other step is the command's own quick setup work, unattended
 * too, and is reported apart from both totals.
 * @param {RunStep} step
 */
export function isRenderWait(step) {
  if (step.step === 'words') {
    return /** @type {{ source?: unknown } | undefined} */ (step.detail)?.source === 'transcribed';
  }
  return ['fit', 'freeze', 'export', 'report'].includes(step.step);
}

/** @param {string} dir */
const paths = (dir) => ({ timeLog: join(dir, TIME_LOG_FILE), runLog: join(dir, RUN_LOG_FILE), summary: join(dir, TIME_SUMMARY_FILE) });

/**
 * Read and check the folder's run log.
 * @param {string} dir
 * @returns {{ ok: true, runLog: { planId: string, planSha256: string, result: string, steps: RunStep[] } } | { ok: false, errors: TimeLogError[] }}
 */
export function readRunLog(dir) {
  const file = paths(dir).runLog;
  if (!existsSync(file)) {
    return { ok: false, errors: [{ code: 'run-log.missing', message: `"${dir}" has no ${RUN_LOG_FILE}. A time log belongs in a production's output folder, beside its run log.` }] };
  }
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return { ok: false, errors: [{ code: 'run-log.invalid', message: `${RUN_LOG_FILE} in "${dir}" is not valid JSON.` }] };
  }
  const steps = doc?.steps;
  const valid = doc?.kind === 'animation-studio.produce-run'
    && Array.isArray(steps)
    && steps.every((/** @type {any} */ s) => typeof s?.step === 'string' && Number.isInteger(s?.ms) && s.ms >= 0);
  if (!valid) {
    return { ok: false, errors: [{ code: 'run-log.invalid', message: `${RUN_LOG_FILE} in "${dir}" is not a produce run log (kind "animation-studio.produce-run", with a step and whole ms for every step).` }] };
  }
  return { ok: true, runLog: { planId: String(doc.planId ?? ''), planSha256: String(doc.planSha256 ?? ''), result: String(doc.result ?? ''), steps } };
}

/**
 * Read the folder's time log, or an empty one when there is none yet.
 * @param {string} dir
 * @returns {{ ok: true, log: TimeLog } | { ok: false, errors: TimeLogError[] }}
 */
export function readTimeLog(dir) {
  const file = paths(dir).timeLog;
  if (!existsSync(file)) return { ok: true, log: { kind: 'animation-studio.time-log', schemaVersion: 1, entries: [] } };
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return { ok: false, errors: [{ code: 'time-log.invalid', message: `${TIME_LOG_FILE} in "${dir}" is not valid JSON; it was left as it is.` }] };
  }
  const valid = doc?.kind === 'animation-studio.time-log' && doc?.schemaVersion === 1 && Array.isArray(doc?.entries)
    && doc.entries.every((/** @type {any} */ e) => Object.hasOwn(HANDS_ON_CATEGORIES, e?.category)
      && typeof e?.minutes === 'number' && Number.isFinite(e.minutes) && e.minutes > 0
      && typeof e?.note === 'string' && typeof e?.enteredAt === 'string');
  if (!valid) {
    return { ok: false, errors: [{ code: 'time-log.invalid', message: `${TIME_LOG_FILE} in "${dir}" is not a time log this command wrote; it was left as it is.` }] };
  }
  return { ok: true, log: doc };
}

/**
 * Parse a minutes argument: a positive number, written as digits with an
 * optional decimal part.
 * @param {unknown} raw
 * @returns {number | null}
 */
export function parseMinutes(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
  if (typeof raw !== 'string' || !/^\d+(\.\d+)?$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Append one hands-on entry. A refusal leaves time-log.json exactly as it was.
 * @param {{ dir: string, category: string, minutes: unknown, note?: string, now?: () => Date }} args
 * @returns {{ ok: true, entry: TimeEntry, entries: number, path: string } | { ok: false, errors: TimeLogError[] }}
 */
export function appendTimeEntry(args) {
  const run = readRunLog(args.dir);
  if (!run.ok) return run;
  if (args.category === 'render-wait') {
    return { ok: false, errors: [{ code: 'time.category-render-wait', message: `Render wait is read from ${RUN_LOG_FILE}, not entered. Log only hands-on minutes: ${Object.keys(HANDS_ON_CATEGORIES).join(', ')}.` }] };
  }
  if (!Object.hasOwn(HANDS_ON_CATEGORIES, args.category)) {
    return { ok: false, errors: [{ code: 'time.category-unknown', message: `"${args.category}" is not a time-log category. Use one of: ${Object.keys(HANDS_ON_CATEGORIES).join(', ')}.` }] };
  }
  const minutes = parseMinutes(args.minutes);
  if (minutes === null) {
    return { ok: false, errors: [{ code: 'time.minutes-invalid', message: `Minutes must be a number above 0, for example 12 or 7.5; got "${String(args.minutes)}".` }] };
  }
  const existing = readTimeLog(args.dir);
  if (!existing.ok) return existing;
  /** @type {TimeEntry} */
  const entry = {
    category: /** @type {HandsOnCategory} */ (args.category),
    minutes,
    note: args.note ?? '',
    enteredAt: (args.now ?? (() => new Date()))().toISOString(),
  };
  const log = { ...existing.log, entries: [...existing.log.entries, entry] };
  const { timeLog } = paths(args.dir);
  // Write beside, then rename, so a failed write never leaves half a log.
  const temp = `${timeLog}.tmp`;
  writeFileSync(temp, `${JSON.stringify(log, null, 2)}\n`);
  renameSync(temp, timeLog);
  return { ok: true, entry, entries: log.entries.length, path: timeLog };
}

/** Minutes for display, at most two decimals. @param {number} n */
const fmtMinutes = (n) => String(Number(n.toFixed(2)));
/** Milliseconds as minutes, two decimals. @param {number} ms */
const msMinutes = (ms) => (ms / 60000).toFixed(2);

/**
 * The summary's numbers, from time-log.json and run-log.json only.
 * @param {TimeLog} log
 * @param {{ steps: RunStep[] }} runLog
 */
export function summarizeTime(log, runLog) {
  const handsOn = Object.keys(HANDS_ON_CATEGORIES).map((category) => {
    const entries = log.entries.filter((e) => e.category === category);
    return { category, minutes: entries.reduce((sum, e) => sum + e.minutes, 0), entries: entries.length };
  });
  /** @param {RunStep[]} steps */
  const byStep = (steps) => {
    /** @type {Map<string, { step: string, ms: number, runs: number }>} */
    const map = new Map();
    for (const s of steps) {
      const label = s.step === 'words' ? 'words (transcription)' : s.step;
      const row = map.get(label) ?? { step: label, ms: 0, runs: 0 };
      row.ms += s.ms;
      row.runs += 1;
      map.set(label, row);
    }
    return [...map.values()];
  };
  const wait = runLog.steps.filter(isRenderWait);
  const other = runLog.steps.filter((s) => !isRenderWait(s));
  return {
    handsOn,
    handsOnMinutes: handsOn.reduce((sum, c) => sum + c.minutes, 0),
    entries: log.entries.length,
    renderWait: byStep(wait),
    renderWaitMs: wait.reduce((sum, s) => sum + s.ms, 0),
    otherSteps: byStep(other.map((s) => (s.step === 'words' ? { ...s, step: 'words-import' } : s))),
    otherStepsMs: other.reduce((sum, s) => sum + s.ms, 0),
  };
}

/**
 * Write time-summary.md and return its text. It depends only on the two
 * files, so the same files give the same bytes.
 * @param {string} dir
 * @returns {{ ok: true, text: string, path: string, summary: ReturnType<typeof summarizeTime> } | { ok: false, errors: TimeLogError[] }}
 */
export function writeTimeSummary(dir) {
  const run = readRunLog(dir);
  if (!run.ok) return run;
  const read = readTimeLog(dir);
  if (!read.ok) return read;
  const s = summarizeTime(read.log, run.runLog);
  const lines = [
    `# Production time: ${run.runLog.planId}`,
    '',
    `From \`${TIME_LOG_FILE}\` (${s.entries} ${s.entries === 1 ? 'entry' : 'entries'}) and \`${RUN_LOG_FILE}\` (run ${run.runLog.result}, plan ${run.runLog.planSha256.slice(0, 12)}). `
      + 'Hands-on minutes are entered by the owner. Render wait is the produce command\'s own wall-clock and is never added to them (decision 0002).',
    '',
    '## Hands-on',
    '',
    '| Category | Minutes | Entries |',
    '| --- | ---: | ---: |',
    ...s.handsOn.map((c) => `| ${HANDS_ON_CATEGORIES[/** @type {HandsOnCategory} */ (c.category)]} | ${fmtMinutes(c.minutes)} | ${c.entries} |`),
    `| **Total hands-on** | **${fmtMinutes(s.handsOnMinutes)}** | **${s.entries}** |`,
    '',
    '## Render wait',
    '',
    'Transcription, the fits, freeze, export and the report, from the run log.',
    '',
    '| Step | Runs | Minutes | ms |',
    '| --- | ---: | ---: | ---: |',
    ...s.renderWait.map((r) => `| ${r.step} | ${r.runs} | ${msMinutes(r.ms)} | ${r.ms} |`),
    `| **Total render wait** | | **${msMinutes(s.renderWaitMs)}** | **${s.renderWaitMs}** |`,
    '',
    '## Other command steps',
    '',
    'The produce command\'s quick setup steps. They are unattended too, and are in neither total.',
    '',
    '| Step | Runs | Minutes | ms |',
    '| --- | ---: | ---: | ---: |',
    ...s.otherSteps.map((r) => `| ${r.step} | ${r.runs} | ${msMinutes(r.ms)} | ${r.ms} |`),
    `| **Total** | | **${msMinutes(s.otherStepsMs)}** | **${s.otherStepsMs}** |`,
    '',
  ];
  const text = `${lines.join('\n')}`;
  const { summary } = paths(dir);
  writeFileSync(summary, text);
  return { ok: true, text, path: summary, summary: s };
}
