#!/usr/bin/env node
// Import a word-timings file onto the open project's narration.
// Prints the word count, the first and last words, and any refusal.
// A refusal leaves the project folder unchanged.
//
// Usage:
//   node scripts/import-narration-words.mjs <project-folder> <words.json>
import { ProjectSession } from '../src/project/session.js';

const USAGE = 'Usage: node scripts/import-narration-words.mjs <project-folder> <words.json>';

const [folder, wordsPath] = process.argv.slice(2);
if (!folder || !wordsPath || process.argv.length !== 4) {
  console.error(USAGE);
  process.exit(2);
}

const session = new ProjectSession();
const opened = session.open(folder);
if (!opened.ok) fail('Could not open the project:', opened.errors);

const imported = session.importNarrationWords(wordsPath);
if (!imported.ok) {
  console.error('Refused:');
  for (const error of imported.errors) console.error(`  [${error.code}] ${error.message}`);
  process.exit(1);
}

const first = imported.first;
const last = imported.last;
console.log(`Imported ${imported.wordCount} words.`);
console.log(first ? `First: "${first.text}" ${first.startTicks}-${first.endTicks} ticks` : 'First: none');
console.log(last ? `Last: "${last.text}" ${last.startTicks}-${last.endTicks} ticks` : 'Last: none');
for (const cleared of imported.clearedAnchors) {
  console.log(`Cleared anchor on ${cleared.sceneId} ${cleared.layerId} (word ${cleared.wordIndex}).`);
}

const saved = session.save(folder);
if (!saved.ok) fail('Could not save the project:', saved.errors);
console.log(`Saved ${folder}`);

/**
 * @param {string} heading
 * @param {ReadonlyArray<{ code: string, message: string }>} errors
 */
function fail(heading, errors) {
  console.error(heading);
  for (const error of errors) console.error(`  [${error.code}] ${error.message}`);
  process.exit(1);
}
