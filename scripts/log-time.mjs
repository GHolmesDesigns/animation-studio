#!/usr/bin/env node
// Log a production's hands-on minutes and summarise them beside its render
// wait (C068, decision 0002).
//
// The output folder is a produce run's (C065): it must hold run-log.json.
// Each call appends one hands-on entry to time-log.json there: the category,
// the minutes, a note and when it was entered. Entries are never rewritten; to
// correct one, add another with a note. The categories are artwork-preparation,
// cue-timing, motion-cleanup and revision.
//
// Render wait is not entered: --summary reads it from run-log.json
// (transcription, the fits, freeze, export and the report) and never adds it to
// the hands-on total. --summary prints time-summary.md and writes it to the
// folder; the same two files always give the same summary.
//
// Usage:
//   node scripts/log-time.mjs <output-folder> --category <name> --minutes <n> [--note <text>]
//   node scripts/log-time.mjs <output-folder> --summary
import { parseArgs } from 'node:util';
import { appendTimeEntry, HANDS_ON_CATEGORIES, writeTimeSummary } from '../src/production/time-log.js';

const USAGE = [
  'Usage:',
  '  node scripts/log-time.mjs <output-folder> --category <name> --minutes <n> [--note <text>]',
  '  node scripts/log-time.mjs <output-folder> --summary',
  `Categories: ${Object.keys(HANDS_ON_CATEGORIES).join(', ')}`,
].join('\n');

let parsed;
try {
  parsed = parseArgs({
    options: {
      category: { type: 'string' },
      minutes: { type: 'string' },
      note: { type: 'string' },
      summary: { type: 'boolean' },
    },
    allowPositionals: true,
  });
} catch {
  console.error(USAGE);
  process.exit(2);
}
const { values, positionals } = parsed;
const entryOptions = values.category !== undefined || values.minutes !== undefined || values.note !== undefined;
if (positionals.length !== 1 || (values.summary === true) === entryOptions || (!values.summary && (values.category === undefined || values.minutes === undefined))) {
  console.error(USAGE);
  process.exit(2);
}
const dir = positionals[0];

const result = values.summary
  ? writeTimeSummary(dir)
  : appendTimeEntry({ dir, category: /** @type {string} */ (values.category), minutes: values.minutes, note: values.note });
if (!result.ok) {
  for (const error of result.errors) console.error(`[${error.code}] ${error.message}`);
  process.exit(1);
}
if ('text' in result) {
  process.stdout.write(result.text);
  console.log(`Wrote ${result.path}`);
} else {
  console.log(`Logged ${result.entry.minutes} min of ${result.entry.category} (entry ${result.entries}) in ${result.path}`);
}
