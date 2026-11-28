#!/usr/bin/env node
// Turn a production plan into an exported, scored cut with one command (C065).
// Steps: artwork intake, scene handoffs, path proposals and assembly, project
// with narration and word timings, scene cues, object reveals and word anchors,
// the paced fit for each scene, a 15-frame left-to-right wipe between scenes
// with the pen off (decision 0064), freeze, narrated 1080p MP4 export, scene starts
// and the motion report. It stops at the first refusal, names the step and the
// scene, and keeps everything written so far. run-log.json in the output folder
// records every step's wall-clock and every input's SHA-256.
//
// A scene given only its opening `phrase` gets its cue, and every object
// without a `word` gets its word, by decision 0047 as amended by decision 0069.
// A scene after the first is cued 21 frames before its opening word. The
// proposal is written to proposal.json and printed as a table before anything
// is set; a cueWord, cueTicks or word in the plan is used as written. A scene
// cue given as cueTicks is set by hand, not from the narration, and is marked
// so in the output and the run log. A last scene with "phrase": null has no
// words of its own and starts where the narration's last spoken word ends
// (decision 0048). A cue that would not fall after the previous scene's cue
// stops the proposal, and nothing is exported.
//
// Word timings come from the plan's `words` file when it names one, otherwise
// the narration is transcribed on this machine (WHISPER_MODEL, decision 0039).
//
// A layer the plan sets to wipe, fade or pop is not path-traced (C089 /
// decision 0060). It stays in the handoff and the assembled scene; the reveal
// paints the layer PNG with no pen strokes. A layer the pen cannot draw, and
// that the plan left on the pen, is not given an in-scene wipe, fade or pop
// (decision 0064). In a scene the 21-frame rule cues, that layer stays off
// until the opening word and then appears at once. The first scene, and a
// scene whose cue the plan set, keeps it visible from the first frame.
//
// Usage:
//   node scripts/produce.mjs <plan.json> [--out <new-or-empty-folder>]
import { parseArgs } from 'node:util';
import { formatProposal, produce } from '../src/production/index.js';

const USAGE = 'Usage: node scripts/produce.mjs <plan.json> [--out <new-or-empty-folder>]';

let parsed;
try {
  parsed = parseArgs({ options: { out: { type: 'string' } }, allowPositionals: true });
} catch {
  console.error(USAGE);
  process.exit(2);
}
const { values, positionals } = parsed;
if (positionals.length !== 1) {
  console.error(USAGE);
  process.exit(2);
}

const result = await produce({
  planPath: positionals[0],
  outDir: values.out,
  env: process.env,
  onStep: (entry) => {
    const where = entry.scene ? ` ${entry.scene}` : '';
    console.log(`${entry.ok ? 'ok  ' : 'STOP'} ${entry.step}${where} (${entry.ms} ms)`);
    const detail = /** @type {{ skippedPathTracing?: Array<{ layer: string, reveal: string }>, sceneWipeLayers?: Array<{ layer: string, code: string }> } | undefined} */ (entry.detail);
    if (detail?.skippedPathTracing?.length) {
      console.log(`     skipped path tracing (decision 0060): ${detail.skippedPathTracing.map((s) => `${s.layer} (${s.reveal})`).join(', ')}`);
    }
    if (detail?.sceneWipeLayers?.length) {
      console.log(`     scene wipe (decision 0064): ${detail.sceneWipeLayers.map((s) => `${s.layer} (${s.code})`).join(', ')}`);
    }
  },
  onProposal: (proposal) => {
    for (const line of formatProposal(proposal)) console.log(line);
  },
});

for (const scene of result.handSetCues) {
  console.log(`note: scene ${scene} cue is set by hand (cueTicks), not from the narration`);
}
if (!result.ok) {
  const where = result.stoppedAt ? ` at ${result.stoppedAt.step}${result.stoppedAt.scene ? ` (scene ${result.stoppedAt.scene})` : ''}` : '';
  console.error(`Stopped${where}:`);
  for (const error of result.errors ?? []) console.error(`  [${error.code}] ${error.message}`);
  if (result.runLogPath) console.error(`Run log: ${result.runLogPath}`);
  process.exit(1);
}
console.log(`Proposal: ${result.proposalPath}`);
console.log(`Project: ${result.projectDir}`);
console.log(`Video: ${result.videoPath}`);
console.log(`Report: ${result.reportDir}`);
console.log(`Run log: ${result.runLogPath}`);
