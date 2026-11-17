#!/usr/bin/env node
// Score an exported cut's motion against the Wave 3 gates (C034).
// Reads only: the MP4, scene starts, optional project, optional stills.
//
// With --project it also scores each object's start (C050, C057). An object
// passes when it starts within 15 frames of its selected narration word, read
// from the object's anchor on the project (decision 0041). Drift from the
// approved cut's start is printed beside it and never decides the result.
//
// Usage:
//   node scripts/motion-report.mjs <export.mp4> --scenes <starts.json> --out <folder>
//     [--project <project-or-scene-folder>] [--stills <folder>]
import { parseArgs } from 'node:util';
import { runMotionReport } from '../src/motion-report/index.js';

const USAGE = `Usage: node scripts/motion-report.mjs <export.mp4> --scenes <starts.json> --out <folder> [--project <folder>] [--stills <folder>]`;

const { values, positionals } = parseArgs({
  options: {
    scenes: { type: 'string' },
    out: { type: 'string' },
    project: { type: 'string' },
    stills: { type: 'string' },
  },
  allowPositionals: true,
});

if (positionals.length !== 1 || !values.scenes || !values.out) {
  console.error(USAGE);
  process.exit(2);
}

const result = await runMotionReport({
  videoPath: positionals[0],
  scenesPath: values.scenes,
  outDir: values.out,
  projectPath: values.project,
  stillsDir: values.stills,
});

if (!result.ok) {
  for (const err of result.errors) {
    console.error(`${err.code}: ${err.message}`);
  }
  process.exit(1);
}

console.log(`Wrote motion report to ${result.reportPath}`);
