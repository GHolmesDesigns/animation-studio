#!/usr/bin/env node
// Tie a drawn object to a narration word, or list the words on the project.
// A refusal leaves the project unsaved.
//
// Usage:
//   node scripts/anchor-object.mjs <project> --list-words
//   node scripts/anchor-object.mjs <project> <scene> <layer> --word <index | text#occurrence> [--dry-run]
import { parseArgs } from 'node:util';
import { ticksToFrame } from '../src/scene/timeline.js';
import { ProjectSession } from '../src/project/session.js';

const USAGE = 'Usage: node scripts/anchor-object.mjs <project> --list-words\n'
  + '       node scripts/anchor-object.mjs <project> <scene> <layer> --word <index | text#occurrence> [--dry-run]';

const { values, positionals } = parseArgs({
  options: {
    'list-words': { type: 'boolean' },
    word: { type: 'string' },
    'dry-run': { type: 'boolean' },
  },
  allowPositionals: true,
});

if (values['list-words']) {
  if (positionals.length !== 1 || values.word !== undefined) {
    console.error(USAGE);
    process.exit(2);
  }
  const session = new ProjectSession();
  const opened = session.open(positionals[0]);
  if (!opened.ok) fail('Could not open the project:', opened.errors);
  const words = session.project?.narration?.words ?? null;
  if (!words || words.length === 0) {
    console.error('This project has no narration words.');
    process.exit(1);
  }
  words.forEach((word, index) => {
    console.log(`${index}\t${word.text}\tframe ${ticksToFrame(word.startTicks)}`);
  });
  process.exit(0);
}

if (positionals.length !== 3 || values.word === undefined) {
  console.error(USAGE);
  process.exit(2);
}

const [folder, sceneId, layerId] = positionals;
const session = new ProjectSession();
const opened = session.open(folder);
if (!opened.ok) fail('Could not open the project:', opened.errors);
const words = session.project?.narration?.words ?? null;
if (!words || words.length === 0) {
  console.error('This project has no narration words. The timing was left unchanged.');
  process.exit(1);
}

const resolved = resolveWord(words, values.word);
if (!resolved.ok) {
  console.error(resolved.message);
  process.exit(1);
}

const result = session.setObjectAnchor(sceneId, layerId, resolved.index);
if (!result.ok) {
  console.log('unchanged');
  fail('Refused:', result.errors);
}

const word = words[resolved.index];
console.log(`Anchored ${layerId} in ${sceneId} to word ${resolved.index} ("${word.text}"), frame ${ticksToFrame(word.startTicks)}.`);
if (values['dry-run']) {
  console.log('Dry run: the project folder was not saved.');
} else {
  const saved = session.save(folder);
  if (!saved.ok) fail('Could not save the project:', saved.errors);
  console.log(`Saved ${folder}`);
}

/**
 * @param {ReadonlyArray<{ text: string }>} words
 * @param {string} spec
 * @returns {{ ok: true, index: number } | { ok: false, message: string }}
 */
function resolveWord(words, spec) {
  if (/^\d+$/.test(spec)) {
    const index = Number(spec);
    if (index >= words.length) {
      return { ok: false, message: `Word index ${index} is outside this narration's ${words.length} words.` };
    }
    return { ok: true, index };
  }
  const hash = spec.lastIndexOf('#');
  if (hash <= 0) {
    return { ok: false, message: '--word must be an index or text#occurrence (for example cards#2).' };
  }
  const text = spec.slice(0, hash);
  const occurrenceText = spec.slice(hash + 1);
  if (!/^[1-9]\d*$/.test(occurrenceText)) {
    return { ok: false, message: 'The occurrence after # must be a positive whole number, counting from 1.' };
  }
  const occurrence = Number(occurrenceText);
  let seen = 0;
  for (let index = 0; index < words.length; index += 1) {
    if (words[index].text !== text) continue;
    seen += 1;
    if (seen === occurrence) return { ok: true, index };
  }
  return { ok: false, message: `No occurrence ${occurrence} of "${text}".` };
}

/**
 * @param {string} heading
 * @param {ReadonlyArray<{ code: string, message: string }>} errors
 */
function fail(heading, errors) {
  console.error(heading);
  for (const error of errors) console.error(`  [${error.code}] ${error.message}`);
  process.exit(1);
}
