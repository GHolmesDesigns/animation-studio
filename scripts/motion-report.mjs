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
// Object starts are measured from each scene's page clear: the blank run nearest
// its start, when it is within 45 frames (1.5 s, C069). A scene with no page clear
// of its own is measured from its own start, not from another scene's blank page.
//
// --whole-video (C069, C075) checks a video of any number of scenes as a whole,
// beside the scene results. The seven checks (it starts at frame 0, it runs as
// long as the project's narration to within one frame, every project scene is
// in the starts and every scene in the starts is in the project, every scene
// has a matching-size still, every final frame is at SSIM 0.95 or more, and
// every final frame has its still's ink, with at most 100 pixels missing or
// extra at native size and ink within 4 px counted as the same, C167 and
// decision 0102) change none of the scene rows. Only 16:9 and 5:4 receive an
// overall grade; other sizes are reported as not graded. It also grades every
// object tied to a narration word, in
// every scene, against that word's start (decision 0041, 15 frames). A drawing
// that waited for the pen is listed and not graded (decision 0045). An object
// with no word reads "not tied to a word". The excerpt's approved-start table
// is not used, so those columns are left off. It needs --project and --stills.
// A scene with no still is named instead of refusing the run. A run without
// --whole-video scores object starts from the excerpt table, as before.
//
// --reference <approved.mp4> (C069, C092) puts an approved cut beside the video.
// It is read only and never sets a result. The report finds the reference's
// scene breaks from its blank-page runs and from a wipe, cut or fade that
// replaces one finished picture with another. A hold that only adds ink is not
// a break. It matches each segment's finished picture to the scene stills,
// prints each scene's reference start, production start and difference, and
// runs the same motion measures on each segment as a baseline. A segment that
// matches no still, or two that match one still, are listed, not guessed. It
// needs --stills.
//
// Every run prints its wall-clock and peak memory; a --whole-video or
// --reference run also writes them to run-stats.json beside the report.
//
// Usage:
//   node scripts/motion-report.mjs <export.mp4> --scenes <starts.json> --out <folder>
//     [--project <project-or-scene-folder>] [--stills <folder>]
//     [--whole-video] [--reference <approved.mp4>]
import { parseArgs } from 'node:util';
import { runMotionReport } from '../src/motion-report/index.js';

const USAGE = `Usage: node scripts/motion-report.mjs <export.mp4> --scenes <starts.json> --out <folder> [--project <folder>] [--stills <folder>] [--whole-video] [--reference <approved.mp4>]`;

const { values, positionals } = parseArgs({
  options: {
    scenes: { type: 'string' },
    out: { type: 'string' },
    project: { type: 'string' },
    stills: { type: 'string' },
    'whole-video': { type: 'boolean' },
    reference: { type: 'string' },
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
  wholeVideo: values['whole-video'] === true,
  referencePath: values.reference,
});

if (!result.ok) {
  for (const err of result.errors) {
    console.error(`${err.code}: ${err.message}`);
  }
  process.exit(1);
}

console.log(`Wrote motion report to ${result.reportPath}`);
const report = /** @type {any} */ (result.json);
if (report.wholeVideo) {
  const result = report.wholeVideo.result === 'pass'
    ? 'Pass'
    : report.wholeVideo.result === 'not-graded' ? 'Not graded' : 'Fail';
  console.log(`Whole video: ${result}`);
  for (const check of report.wholeVideo.checks) if (check.result !== 'pass') console.log(`  ${check.message}`);
}
if (report.reference) {
  const r = report.reference;
  console.log(`Reference: ${r.blankRuns.length} blank runs, ${r.segments.length} segments, ${r.segments.filter((s) => s.reason === 'matched').length} matched to a still`);
  if (r.unmatchedSegments.length > 0) console.log(`  segments with no match: ${r.unmatchedSegments.join(', ')}`);
  for (const t of r.stillsMatchedMoreThanOnce) console.log(`  still ${t.scene} matched by segments ${t.segments.join(' and ')}`);
}
const s = result.stats;
console.log(`Wall-clock ${(s.wallClockMs / 1000).toFixed(1)} s for ${s.frames} frames${s.referenceFrames === null ? '' : ` and a ${s.referenceFrames}-frame reference`} (${s.msPerFrame} ms per frame); peak memory ${(s.peakRssBytes / 1024 / 1024).toFixed(0)} MiB`);
