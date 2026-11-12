#!/usr/bin/env node
// Propose editable paths for one flattened line-art PNG and report where review is needed.
// Read-only on the input; writes only to a new output folder, and nothing when the
// input is unsupported. Usage: node scripts/propose-paths.mjs <line-art.png> --out <new-folder> [--name "..."]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ProposalSession } from '../src/scene/index.js';

const { values, positionals } = parseArgs({ options: { out: { type: 'string' }, name: { type: 'string' } }, allowPositionals: true });
if (positionals.length !== 1 || !values.out) {
  console.error('Usage: node scripts/propose-paths.mjs <line-art.png> --out <new-folder> [--name "..."]');
  process.exit(2);
}

const session = new ProposalSession();
const result = session.propose({ sourcePath: positionals[0], outDir: values.out, name: values.name });
if (!result.ok) {
  console.error(`No paths were proposed for "${positionals[0]}"; nothing was written:`);
  for (const e of result.errors) console.error(`  [${e.code}] ${e.message}`);
  process.exit(1);
}

const view = session.view();
if (view.state === 'open' && view.proposal) {
  const { proposal } = view;
  console.log(`${proposal.name}  ${proposal.source.width}×${proposal.source.height}`);
  console.log(`Wrote ${proposal.directory}  (source.png beside handoff.json and proposal.json)`);
  const stored = JSON.parse(readFileSync(join(proposal.directory, 'proposal.json'), 'utf8'));
  console.log(`State: ${proposal.status.toUpperCase()}. This is a proposal, not an approved stroke plan.`);
  console.log(`Pen travel between strokes: ${stored.stats.penTravel} px`);
  console.log(`Paths (${proposal.paths.length}), draw order:`);
  for (const p of proposal.paths) console.log(`  ${p.id}  ${p.review === 'required' ? 'REVIEW REQUIRED' : 'ok'}`);
  console.log(`Review regions (${proposal.regions.length}):`);
  for (const r of proposal.regions) console.log(`  ${r.id}  ${r.reason}  at (${r.point[0]}, ${r.point[1]})  paths ${r.pathIds.join(', ')}\n      ${r.message}`);
  console.log('Open it with: node scripts/inspect-scene.mjs <folder>');
}
