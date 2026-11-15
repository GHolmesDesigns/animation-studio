#!/usr/bin/env node
// Turn a project's narration WAV into a word-timings file on this machine.
// Uses whisper.cpp through FFmpeg. No cloud call. A refusal writes nothing.
//
// Usage:
//   node scripts/transcribe-narration.mjs <project-folder> --out <words.json>
import { transcribeProjectFolder } from '../src/providers/stt.js';

const USAGE = 'Usage: node scripts/transcribe-narration.mjs <project-folder> --out <words.json>';

const [folder, flag, outPath] = process.argv.slice(2);
if (process.argv.length !== 5 || !folder || flag !== '--out' || !outPath) {
  console.error(USAGE);
  process.exit(2);
}

const result = transcribeProjectFolder({
  projectDir: folder,
  outPath,
  env: process.env,
});
if (!result.ok) {
  console.error('Refused:');
  for (const error of result.errors) console.error(`  [${error.code}] ${error.message}`);
  process.exit(1);
}

console.log(`Transcribed ${result.wordCount} words.`);
console.log(`Cost: ${result.cost.provider} ${result.cost.model} ${result.cost.units} audio-seconds at unit cost ${result.cost.unitCost}.`);
console.log(`Wrote ${outPath}`);
