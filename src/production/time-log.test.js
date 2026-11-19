import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendTimeEntry, isRenderWait, parseMinutes, summarizeTime, writeTimeSummary } from './time-log.js';

// C068: a production's time log keeps the owner's hands-on minutes apart from
// the produce command's render wait (decision 0002). The run log here has the
// steps and shape of a real produce run (C065) over three scenes.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = join(ROOT, 'scripts', 'log-time.mjs');

/** @param {'transcribed' | 'plan'} source */
function runLog(source) {
  const step = (name, scene, ms, detail) => ({ step: name, scene, startedAt: '2026-11-19T10:00:00.000Z', endedAt: '2026-11-19T10:00:01.000Z', ms, ok: true, ...(detail ? { detail } : {}) });
  return {
    kind: 'animation-studio.produce-run',
    schemaVersion: 1,
    planId: 'week1_full',
    planSha256: 'ab'.repeat(32),
    repoCommit: null,
    inputs: [],
    folders: {},
    cues: [],
    steps: [
      step('intake', null, 1125),
      ...['003', '004', '005'].flatMap((s) => [step('handoff', s, 300), step('paths', s, 2100), step('assemble', s, 78)]),
      step('project', null, 235),
      step('words', null, source === 'transcribed' ? 45000 : 1, { source }),
      step('propose', null, 2),
      step('cues', null, 0),
      step('objects', null, 991),
      step('save', null, 251),
      step('fit', '003', 5000), step('fit', '004', 3000), step('fit', '005', 2394),
      step('freeze', null, 600),
      step('export', null, 161298),
      step('scene-starts', null, 0),
      step('report', null, 151766),
    ],
    result: 'ok',
  };
}

/** A production output folder with a run log, removed after the test. */
function folder(t, source = /** @type {'transcribed' | 'plan'} */ ('transcribed')) {
  const dir = mkdtempSync(join(tmpdir(), 'time-log-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'run-log.json'), `${JSON.stringify(runLog(source), null, 2)}\n`);
  return dir;
}
const at = (/** @type {string} */ iso) => () => new Date(iso);
const read = (/** @type {string} */ dir) => JSON.parse(readFileSync(join(dir, 'time-log.json'), 'utf8'));

test('an entry with a known category and positive minutes is appended, and earlier entries stay as they were', (t) => {
  const dir = folder(t);
  const first = appendTimeEntry({ dir, category: 'artwork-preparation', minutes: '45', note: 'Scenes 001 and 002 layers', now: at('2026-11-19T09:00:00.000Z') });
  assert.equal(first.ok, true, JSON.stringify(first.ok ? null : first.errors));
  assert.deepEqual(read(dir), {
    kind: 'animation-studio.time-log',
    schemaVersion: 1,
    entries: [{ category: 'artwork-preparation', minutes: 45, note: 'Scenes 001 and 002 layers', enteredAt: '2026-11-19T09:00:00.000Z' }],
  });
  const before = read(dir).entries;
  const second = appendTimeEntry({ dir, category: 'cue-timing', minutes: '7.5', now: at('2026-11-19T10:00:00.000Z') });
  assert.equal(second.ok && second.entries, 2);
  const third = appendTimeEntry({ dir, category: 'artwork-preparation', minutes: '5', note: 'Correction: scene 002 took 5 more', now: at('2026-11-19T11:00:00.000Z') });
  assert.equal(third.ok && third.entries, 3);
  const after = read(dir).entries;
  assert.deepEqual(after.slice(0, 1), before, 'the first entry is unchanged and still first');
  assert.deepEqual(after.map((/** @type {{ category: string, minutes: number, note: string }} */ e) => [e.category, e.minutes, e.note]), [
    ['artwork-preparation', 45, 'Scenes 001 and 002 layers'],
    ['cue-timing', 7.5, ''],
    ['artwork-preparation', 5, 'Correction: scene 002 took 5 more'],
  ]);
  assert.equal(existsSync(join(dir, 'time-log.json.tmp')), false);
});

test('an unknown category, render wait, zero, negative or non-numeric minutes and a folder with no run log are refused, and the file is unchanged', (t) => {
  const dir = folder(t);
  appendTimeEntry({ dir, category: 'revision', minutes: '12', now: at('2026-11-19T09:00:00.000Z') });
  const bytes = readFileSync(join(dir, 'time-log.json'));
  /** @type {Array<[string, unknown, string]>} */
  const cases = [
    ['coffee', '5', 'time.category-unknown'],
    ['render-wait', '5', 'time.category-render-wait'],
    ['revision', '0', 'time.minutes-invalid'],
    ['revision', '-5', 'time.minutes-invalid'],
    ['revision', 'abc', 'time.minutes-invalid'],
    ['revision', '12m', 'time.minutes-invalid'],
    ['revision', '', 'time.minutes-invalid'],
    ['revision', 'Infinity', 'time.minutes-invalid'],
  ];
  for (const [category, minutes, code] of cases) {
    const r = appendTimeEntry({ dir, category, minutes });
    assert.deepEqual(r.ok ? [] : r.errors.map((e) => e.code), [code], `${category} ${String(minutes)}`);
    assert.equal(readFileSync(join(dir, 'time-log.json')).equals(bytes), true, `${category} ${String(minutes)} leaves the file unchanged`);
  }
  const unknown = appendTimeEntry({ dir, category: 'coffee', minutes: '5' });
  assert.match(unknown.ok ? '' : unknown.errors[0].message, /Use one of: artwork-preparation, cue-timing, motion-cleanup, revision\./);

  const bare = mkdtempSync(join(tmpdir(), 'time-log-bare-'));
  t.after(() => rmSync(bare, { recursive: true, force: true }));
  const none = appendTimeEntry({ dir: bare, category: 'revision', minutes: '5' });
  assert.deepEqual(none.ok ? [] : none.errors.map((e) => e.code), ['run-log.missing']);
  assert.equal(existsSync(join(bare, 'time-log.json')), false);

  // A time log this command did not write is left alone.
  writeFileSync(join(dir, 'time-log.json'), '{"entries": "edited by hand"}\n');
  const edited = appendTimeEntry({ dir, category: 'revision', minutes: '5' });
  assert.deepEqual(edited.ok ? [] : edited.errors.map((e) => e.code), ['time-log.invalid']);
  assert.equal(readFileSync(join(dir, 'time-log.json'), 'utf8'), '{"entries": "edited by hand"}\n');
  assert.deepEqual([parseMinutes('3'), parseMinutes('0.25'), parseMinutes(' 2 '), parseMinutes('1e3'), parseMinutes('0.0')], [3, 0.25, 2, null, null]);
});

test('the summary totals hands-on minutes per category from the log, and render wait from the run log, never adding wait to hands-on time', (t) => {
  const dir = folder(t);
  for (const [category, minutes] of [['artwork-preparation', '45'], ['motion-cleanup', '0.1'], ['motion-cleanup', '0.2'], ['revision', '12'], ['artwork-preparation', '5']]) {
    assert.equal(appendTimeEntry({ dir, category, minutes, now: at('2026-11-19T09:00:00.000Z') }).ok, true);
  }
  const r = writeTimeSummary(dir);
  assert.equal(r.ok, true, JSON.stringify(r.ok ? null : r.errors));
  if (!r.ok) return;
  const entries = read(dir).entries;
  const sum = (/** @type {string} */ c) => entries.filter((/** @type {{ category: string }} */ e) => e.category === c).reduce((/** @type {number} */ a, /** @type {{ minutes: number }} */ e) => a + e.minutes, 0);
  assert.deepEqual(r.summary.handsOn.map((c) => [c.category, c.minutes, c.entries]), [
    ['artwork-preparation', sum('artwork-preparation'), 2],
    ['cue-timing', 0, 0],
    ['motion-cleanup', sum('motion-cleanup'), 2],
    ['revision', sum('revision'), 1],
  ]);
  assert.equal(r.summary.handsOnMinutes, r.summary.handsOn.reduce((a, c) => a + c.minutes, 0));
  assert.ok(Math.abs(r.summary.handsOnMinutes - 62.3) < 1e-9);

  // Render wait: transcription, the three fits, freeze, export and report.
  const log = runLog('transcribed');
  const waitMs = log.steps.filter((s) => ['words', 'fit', 'freeze', 'export', 'report'].includes(s.step)).reduce((a, s) => a + s.ms, 0);
  assert.equal(waitMs, 45000 + 5000 + 3000 + 2394 + 600 + 161298 + 151766);
  assert.equal(r.summary.renderWaitMs, waitMs);
  assert.equal(r.summary.otherStepsMs + r.summary.renderWaitMs, log.steps.reduce((a, s) => a + s.ms, 0));
  assert.deepEqual(r.summary.renderWait.map((w) => [w.step, w.runs, w.ms]), [
    ['words (transcription)', 1, 45000], ['fit', 3, 10394], ['freeze', 1, 600], ['export', 1, 161298], ['report', 1, 151766],
  ]);

  const md = readFileSync(join(dir, 'time-summary.md'), 'utf8');
  assert.equal(md, r.text);
  assert.match(md, /^# Production time: week1_full\n/);
  assert.match(md, /\| Artwork preparation \| 50 \| 2 \|/);
  assert.match(md, /\| Motion cleanup \| 0\.3 \| 2 \|/);
  assert.match(md, /\| \*\*Total hands-on\*\* \| \*\*62\.3\*\* \| \*\*5\*\* \|/);
  assert.match(md, new RegExp(`\\| \\*\\*Total render wait\\*\\* \\| \\| \\*\\*${(waitMs / 60000).toFixed(2)}\\*\\* \\| \\*\\*${waitMs}\\*\\* \\|`));
  assert.match(md, /\| fit \| 3 \| 0\.17 \| 10394 \|/);
});

test('words imported from the plan are not render wait; only a transcription is', (t) => {
  const dir = folder(t, 'plan');
  const r = writeTimeSummary(dir);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.summary.renderWait.some((w) => w.step.startsWith('words')), false);
  assert.ok(r.summary.otherSteps.some((w) => w.step === 'words-import' && w.ms === 1));
  assert.equal(r.summary.handsOnMinutes, 0);
  assert.equal(r.summary.entries, 0);
  assert.equal(isRenderWait({ step: 'words', scene: null, ms: 9, detail: { source: 'transcribed' } }), true);
  assert.equal(isRenderWait({ step: 'paths', scene: '003', ms: 9 }), false);
  const empty = summarizeTime({ kind: 'animation-studio.time-log', schemaVersion: 1, entries: [] }, { steps: [] });
  assert.deepEqual([empty.handsOnMinutes, empty.renderWaitMs, empty.otherStepsMs], [0, 0, 0]);
});

test('the summary twice gives byte-identical time-summary.md and leaves the time log alone; the command line appends, summarises and refuses', (t) => {
  const dir = folder(t);
  const cli = (/** @type {string[]} */ args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  const added = cli([dir, '--category', 'cue-timing', '--minutes', '20', '--note', 'Phrases for scenes 001-007']);
  assert.equal(added.status, 0, added.stderr);
  assert.match(added.stdout, /Logged 20 min of cue-timing \(entry 1\)/);
  const logBytes = readFileSync(join(dir, 'time-log.json'));

  const one = cli([dir, '--summary']);
  assert.equal(one.status, 0, one.stderr);
  const first = readFileSync(join(dir, 'time-summary.md'));
  const two = cli([dir, '--summary']);
  assert.equal(two.status, 0);
  assert.equal(readFileSync(join(dir, 'time-summary.md')).equals(first), true, 'byte-identical');
  assert.equal(readFileSync(join(dir, 'time-log.json')).equals(logBytes), true, 'the summary never writes the log');
  assert.ok(one.stdout.startsWith(first.toString()));

  const refused = cli([dir, '--category', 'revision', '--minutes=-3']);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /\[time\.minutes-invalid\]/);
  assert.equal(cli([dir, '--category', 'revision', '--minutes', '-3']).status, 2, '"-3" after --minutes reads as an option: usage');
  assert.equal(cli([dir]).status, 2, 'neither an entry nor --summary');
  assert.equal(cli([dir, '--summary', '--minutes', '3']).status, 2, 'not both');
  assert.equal(cli([dir, '--category', 'revision']).status, 2, 'an entry needs minutes');
  mkdirSync(join(dir, 'empty'));
  const noRun = cli([join(dir, 'empty'), '--summary']);
  assert.equal(noRun.status, 1);
  assert.match(noRun.stderr, /\[run-log\.missing\]/);
});
