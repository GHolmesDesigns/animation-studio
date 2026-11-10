#!/usr/bin/env node
// Fragment-based release tooling. See AGENTS.md, section "Versioning".
//
//   next      [--patch|--minor]            print the next version, computed from the base branch
//   check     [--draft|--ready]            verify release state for the current branch
//   finalize  <issue> [--patch|--minor]    run QA, rebase, assign the version, commit
//   check-docs-only                        verify a no-version-bump change touches only docs

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  bumpVersion, compareVersions, hasBreakingChanges, insertEntry, isDocsOnlyPath,
  releasedVersions, renderEntry, setPackageVersion, topVersion, validateFragment,
} from './lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.RELEASE_BASE || 'origin/main';
const REMOTE = BASE.includes('/') ? BASE.split('/')[0] : 'origin';
const BRANCH = BASE.includes('/') ? BASE.split('/').slice(1).join('/') : BASE;

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const fail = (msg) => { console.error(`error: ${msg}`); process.exit(1); };

function baseExists() {
  try { git('rev-parse', '--verify', '--quiet', BASE); return true; } catch { return false; }
}
function baseFile(path) {
  try { return execFileSync('git', ['show', `${BASE}:${path}`], { cwd: ROOT, encoding: 'utf8' }); } catch { return null; }
}
function baseVersion() {
  const text = baseFile('package.json');
  return text ? JSON.parse(text).version : null;
}
function fragments() {
  const dir = join(ROOT, 'changes');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^\d+\.md$/.test(f));
}
function bumpKind(args) {
  if (args.includes('--major')) fail('Major bumps are an owner decision and are not available here (see AGENTS.md).');
  if (args.includes('--minor') && args.includes('--patch')) fail('Choose one of --patch or --minor.');
  return args.includes('--minor') ? 'minor' : 'patch';
}

function cmdNext(args) {
  if (!baseExists()) fail(`${BASE} not found. Run: git fetch ${REMOTE} ${BRANCH}`);
  console.log(bumpVersion(baseVersion(), bumpKind(args)));
}

function cmdCheck(args) {
  if (!baseExists()) {
    console.log(`${BASE} not found; skipping release check (first commit or fresh clone).`);
    return;
  }
  const pkg = JSON.parse(read('package.json')).version;
  const base = baseVersion();
  const frags = fragments();
  const mode = args.includes('--draft') ? 'draft' : args.includes('--ready') ? 'ready' : frags.length ? 'draft' : 'ready';
  const problems = [];

  if (mode === 'draft') {
    if (frags.length === 0) problems.push('Draft pull request needs a fragment at changes/<issue>.md.');
    if (frags.length > 1) problems.push(`One card per branch: found ${frags.length} fragments (${frags.join(', ')}).`);
    for (const f of frags) for (const p of validateFragment(read(`changes/${f}`))) problems.push(`changes/${f}: ${p}`);
    if (pkg !== base) problems.push(`Draft must not change the version (package.json is ${pkg}, ${BASE} is ${base}).`);
    if (read('CHANGELOG.md') !== baseFile('CHANGELOG.md')) problems.push('Draft must not edit CHANGELOG.md.');
  } else {
    if (frags.length > 0) problems.push(`Ready pull request must not contain fragments: ${frags.join(', ')}. Run finalize:card.`);
    if (compareVersions(pkg, base) <= 0) {
      problems.push(`Version ${pkg} is not greater than ${BASE} (${base}). Another card may have landed first: run finalize:card again.`);
    }
    const log = read('CHANGELOG.md');
    if (topVersion(log) !== pkg) problems.push(`CHANGELOG.md top entry (${topVersion(log)}) does not match package.json (${pkg}).`);
    const baseLog = baseFile('CHANGELOG.md');
    if (baseLog && releasedVersions(baseLog).includes(pkg)) problems.push(`Version ${pkg} is already released on ${BASE}.`);
  }

  if (problems.length) {
    console.error(`Release check failed (${mode} mode):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`Release check passed (${mode} mode).`);
}

function cmdFinalize(args) {
  const issue = args.find((a) => /^\d+$/.test(a));
  if (!issue) fail('Usage: finalize <issue> [--patch|--minor]');
  const kind = bumpKind(args);
  const fragPath = `changes/${issue}.md`;
  if (!existsSync(join(ROOT, fragPath))) fail(`${fragPath} not found. Draft pull requests carry exactly one fragment.`);
  if (git('status', '--porcelain')) fail('Working tree is not clean. Commit or stash first.');

  const problems = validateFragment(read(fragPath));
  if (problems.length) fail(`${fragPath}:\n  - ${problems.join('\n  - ')}`);
  if (hasBreakingChanges(read(fragPath))) {
    console.warn('note: fragment declares breaking changes. Confirm the schema migration ships in this card.');
  }

  // 1. QA first: a version is only ever assigned to work that has passed.
  console.log('Running QA gate (npm run qa)...');
  const qa = spawnSync('npm', ['run', '--silent', 'qa'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (qa.status !== 0) fail('QA failed. No version assigned. Fix the failures and run finalize again.');

  // 2. Latest base, then rebase, so the number is computed from what is actually released.
  console.log(`Fetching ${BASE} and rebasing...`);
  try { git('fetch', REMOTE, BRANCH); } catch (e) { fail(`Could not fetch ${REMOTE} ${BRANCH}: ${e.message}`); }
  try { git('rebase', BASE); } catch {
    try { git('rebase', '--abort'); } catch { /* nothing to abort */ }
    fail(`Rebase onto ${BASE} hit conflicts. Resolve them on the branch, re-run QA, then finalize again.`);
  }

  // 3. Assign.
  const base = baseVersion();
  const version = bumpVersion(base, kind);
  const date = process.env.RELEASE_DATE || new Date().toISOString().slice(0, 10);
  const fragment = read(fragPath);

  writeFileSync(join(ROOT, 'package.json'), setPackageVersion(read('package.json'), version));
  writeFileSync(join(ROOT, 'CHANGELOG.md'), insertEntry(read('CHANGELOG.md'), renderEntry(version, date, fragment)));
  rmSync(join(ROOT, fragPath));

  const check = spawnSync('node', [join(ROOT, 'scripts/release.mjs'), 'check', '--ready'], { cwd: ROOT, stdio: 'inherit' });
  if (check.status !== 0) fail('Post-assignment release check failed; nothing was committed.');

  git('add', 'package.json', 'CHANGELOG.md', fragPath);
  git('commit', '-m', `chore: release ${version} (#${issue})`);
  console.log(`\nFinalized card #${issue} as ${version} (${kind} bump from ${base}).`);
  console.log('Next: push, mark the pull request ready, merge. If another card lands first, run finalize again.');
}

function cmdDocsOnly() {
  if (!baseExists()) fail(`${BASE} not found.`);
  const changed = git('diff', '--name-only', `${BASE}...HEAD`).split('\n').filter(Boolean);
  const bad = changed.filter((p) => !isDocsOnlyPath(p));
  if (bad.length) fail(`no-version-bump pull requests may touch only docs/ and root *.md files. Offending paths:\n  - ${bad.join('\n  - ')}`);
  if (fragments().length) fail('no-version-bump pull requests must not carry a fragment.');
  console.log('Docs-only scope verified.');
}

const [cmd, ...args] = process.argv.slice(2);
const commands = { next: cmdNext, check: cmdCheck, finalize: cmdFinalize, 'check-docs-only': cmdDocsOnly };
if (!commands[cmd]) fail(`Unknown command "${cmd ?? ''}". Use: ${Object.keys(commands).join(', ')}`);
commands[cmd](args);
