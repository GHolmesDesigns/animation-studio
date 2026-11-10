#!/usr/bin/env node
// Correct how a scene draws on screen without a window: apply a list of stroke-order
// edits to a scene or path proposal, report what changed, and write before-and-after
// frames to compare. The scene folder is only read; nothing is saved back to it.
// Usage: node scripts/edit-strokes.mjs <scene-or-proposal-folder> --edits <edits.json> [--frame N] [--out-dir <new-folder>]
//
// edits.json:
//   { "object": "lyr_cards",                       // the object (layer) whose strokes are edited
//     "ops": [
//       { "op": "move", "path": "pth_x", "to": 0 },            // draw this path first among the object's paths
//       { "op": "reorder", "order": ["pth_b", "pth_a"] },      // every path of the object, in the new order
//       { "op": "reverse", "path": "pth_x" },                  // start from the opposite endpoint
//       { "op": "replace", "path": "pth_x", "points": [[0, 0], [10, 10]] },
//       { "op": "select", "object": "lyr_other" },
//       { "op": "resolve", "region": "rev_001", "note": "..." },   // proposals only
//       { "op": "keep", "path": "pth_x" },                         // proposals only: keep the path a refused replacement left
//       { "op": "approve" }                                        // proposals only
//     ] }
// The first refused edit stops the run (exit 1); the scene stays as it was after the last accepted edit.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ProposalSession, SceneSession, StrokeEditor, PROPOSAL_FILE, renderFrameToBitmap, resolveTimeline } from '../src/scene/index.js';
import { encodePng } from '../src/scene/testing/png-encode.js';

const USAGE = 'Usage: node scripts/edit-strokes.mjs <scene-or-proposal-folder> --edits <edits.json> [--frame N] [--out-dir <new-folder>]';
const { values, positionals } = parseArgs({ options: { edits: { type: 'string' }, frame: { type: 'string' }, 'out-dir': { type: 'string' } }, allowPositionals: true });
if (positionals.length !== 1 || !values.edits) {
  console.error(USAGE);
  process.exit(2);
}
const [folder] = positionals;

let script;
try {
  if (statSync(values.edits).size > 1024 * 1024) throw new Error('larger than 1 MiB');
  script = JSON.parse(readFileSync(values.edits, 'utf8'));
  if (typeof script !== 'object' || script === null || !Array.isArray(script.ops)) throw new Error('expected { "object": "...", "ops": [ ... ] }');
} catch (e) {
  console.error(`Could not read the edits file "${values.edits}": ${e.message}`);
  process.exit(2);
}

const proposal = existsSync(join(folder, PROPOSAL_FILE));
/** @type {ProposalSession | StrokeEditor} */
let work;
if (proposal) {
  work = new ProposalSession();
  const opened = work.open(folder);
  if (!opened.ok) fail(`Could not open "${folder}":`, opened.errors, 1);
} else {
  const session = new SceneSession();
  const opened = session.open(folder);
  if (!opened.ok) fail(`Could not open "${folder}":`, opened.errors, 1);
  work = new StrokeEditor(session.scene);
}
const { original } = work;
const before = resolveTimeline(original);

/** @param {string} heading @param {{ code: string, path?: string, message: string }[]} errors @param {number} code */
function fail(heading, errors, code) {
  console.error(heading);
  for (const e of errors) console.error(`  [${e.code}] ${e.message}`);
  process.exit(code);
}

/** Run one operation. @returns {{ ok: boolean, errors?: any[] }} */
function run(op) {
  switch (op?.op) {
    case 'select': return proposal ? work.selectObject(op.object) : work.select(op.object);
    case 'move': return work.movePath(op.path, op.to);
    case 'reorder': return work.reorder(op.order);
    case 'reverse': return work.reversePath(op.path);
    case 'replace': return work.replacePath(op.path, { points: op.points, pass: op.pass, colorRole: op.colorRole, type: op.type });
    case 'resolve': return proposal ? work.resolveRegion(op.region, op.note) : { ok: false, errors: [{ code: 'edit.not-a-proposal', message: 'Review regions exist only in a path proposal folder.' }] };
    case 'keep': return proposal ? work.keepExistingPath(op.path) : { ok: false, errors: [{ code: 'edit.not-a-proposal', message: 'Only a path proposal can hold a refused replacement.' }] };
    case 'approve': return proposal ? work.approve() : { ok: false, errors: [{ code: 'edit.not-a-proposal', message: 'Only a path proposal is approved; this folder is a prepared scene.' }] };
    default: return { ok: false, errors: [{ code: 'edit.unknown-operation', message: `Unknown operation ${JSON.stringify(op?.op)}. Use select, move, reorder, reverse, replace, resolve, keep or approve.` }] };
  }
}

console.log(`${original.name}  ${proposal ? 'path proposal' : 'prepared scene'}`);
if (script.object !== undefined) {
  const selected = run({ op: 'select', object: script.object });
  if (!selected.ok) fail(`Cannot select "${script.object}":`, selected.errors ?? [], 1);
}
let step = 0;
for (const op of script.ops) {
  step += 1;
  const result = run(op);
  if (!result.ok) {
    console.log(`Step ${step} (${op?.op}) was refused; the scene stays as it was after step ${step - 1}.`);
    report();
    fail(`Refused:`, result.errors ?? [], 1);
  }
  console.log(`Step ${step} (${op.op}): ok${result.changed === false ? ' (no change)' : ''}`);
}
report();

function report() {
  const scene = work.scene;
  const after = resolveTimeline(scene);
  console.log(`Draw order before: ${original.drawOrder.join(', ')}`);
  console.log(`Draw order after:  ${scene.drawOrder.join(', ')}`);
  console.log(`Length: ${before.durationFrames} frames before, ${after.durationFrames} frames after (${after.fps} fps)`);
  console.log('Layers (position and stacking) are unchanged by stroke-order edits: ' + (JSON.stringify(original.layers) === JSON.stringify(scene.layers) ? 'confirmed' : 'CHANGED'));
  if (proposal) {
    const view = work.view().proposal;
    console.log(`Unresolved review flags: ${view.unresolved}`);
    for (const r of view.regions.filter((x) => !x.resolved)) console.log(`  ${r.id} at (${r.point[0]}, ${r.point[1]}): ${r.message}`);
    for (const p of view.paths.filter((x) => x.replacementRefused)) console.log(`  ${p.id}: replacement refused: ${p.replacementRefused}`);
    console.log(`Approval: ${work.approvedPlan ? 'APPROVED' : view.approval.allowed ? 'ready to approve' : `blocked (${view.approval.blockers.length})`}`);
  }
  const out = values['out-dir'];
  if (out) {
    const frame = values.frame === undefined ? Math.floor(Math.min(before.durationFrames, after.durationFrames) / 2) : Number(values.frame);
    if (!Number.isInteger(frame) || frame < 0 || frame > Math.min(before.durationFrames, after.durationFrames)) {
      console.error(`Frame ${values.frame} is not available in both versions (0 to ${Math.min(before.durationFrames, after.durationFrames)}).`);
      process.exit(2);
    }
    if (existsSync(out) && readdirSync(out).length > 0) {
      console.error(`Not writing frames: "${out}" already has files.`);
      process.exit(1);
    }
    mkdirSync(out, { recursive: true });
    for (const [name, timeline] of [['before', before], ['after', after]]) {
      const bitmap = renderFrameToBitmap(timeline, frame);
      writeFileSync(join(out, `${name}-frame-${frame}.png`), encodePng(bitmap.data, bitmap.width, bitmap.height), { flag: 'wx' });
    }
    console.log(`Wrote before-frame-${frame}.png and after-frame-${frame}.png to ${out}`);
  }
  console.log('Nothing was saved to the scene folder; corrections are held in this run (decision 0007).');
}
