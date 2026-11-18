#!/usr/bin/env node
// Score an exported cut's motion against the Wave 3 gates (C034).
// Reads only: the MP4, scene starts, optional project, optional stills.
//
// With --project it also scores each object's start (C050, C057). An object
// passes when it starts within 15 frames of its selected narration word, read
// from the object's anchor on the project (decision 0041). Drift from the
// approved cut's start is printed beside it and never decides the result.
//
// In a scene with at least one word-anchored object (decision 0045, C061) a drawn
// object that waited for the single pen is not graded against that gate: the report
// lists it under "Pen waits" and the row reads N/A (pen-wait). Only a late start
// while the pen was free fails. The drawing share, hold, longest stall and hand on
// screen rows show their value as report-only in that scene and cannot fail it;
// every other row still grades. The Markdown summary row of such a scene adds what
// its result leaves ungraded (C062): how many rows are report-only, how many would
// fail the Wave 3 gate, and the pen waits with the longest; each pacing value that
// would fail reads "(would fail)". A scene with no anchors, or a run without
// --project or without narration words, is graded and printed exactly as before.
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
