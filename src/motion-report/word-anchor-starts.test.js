import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SYNC_POLICY, SYNC_TARGETS_BY_SCENE, formatMarkdown, scoreObjectStarts, wordAnchorsFromCues,
} from './index.js';
import { OBJECT_START_GATE_FRAMES } from './targets.js';

// Decision 0041, option 1B (C057): the 15-frame gate compares an object's
// actual start with its selected word's start. Drift from the approved visual
// start is reported on the same row and never decides the result.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GATE = OBJECT_START_GATE_FRAMES;

/**
 * @param {string} layerId
 * @param {string} name
 * @param {number | null} startFrame
 */
function video(layerId, name, startFrame) {
  return {
    layerId,
    name,
    measuredPixelCount: 500,
    tooSmall: false,
    startFrame,
    halfFrame: startFrame === null ? null : startFrame + 4,
    doneFrame: startFrame === null ? null : startFrame + 8,
    finalShare: 1,
  };
}

/** @param {string} layerId @param {number} wordIndex @param {string} text @param {number} startFrame */
const anchor = (layerId, wordIndex, text, startFrame) => ({
  layerId, wordIndex, text, startFrame,
});

/**
 * Score one gated object.
 * @param {number | null} videoStart
 * @param {number | null} approved
 * @param {ReadonlyArray<ReturnType<typeof anchor>> | null} anchors
 * @param {{ gated?: boolean, unavailable?: string }} [extra]
 */
function scoreOne(videoStart, approved, anchors, extra = {}) {
  const [row] = scoreObjectStarts(
    [video('lyr', '02-head', videoStart)],
    [{ name: '02-head', approvedStartFrame: approved, gated: extra.gated ?? true }],
    null,
    { sceneNarrationStart: 0, wordAnchors: anchors, wordAnchorsUnavailable: extra.unavailable },
  );
  return row;
}

test('the gate is 15 frames and stays the one the C050 table set', () => {
  assert.equal(GATE, 15);
  assert.equal(SYNC_POLICY.gate.gateFrames, 15);
});

test('an object starting exactly 15 frames after its word passes; 16 frames after fails', () => {
  const word = [anchor('lyr', 12, 'The', 143)];
  const onEdge = scoreOne(143 + GATE, 104, word);
  assert.equal(onEdge.result, 'pass');
  assert.equal(onEdge.reason, 'within-gate');
  assert.equal(onEdge.wordDriftFrames, 15);

  const past = scoreOne(143 + GATE + 1, 104, word);
  assert.equal(past.result, 'fail');
  assert.equal(past.reason, 'late');
  assert.equal(past.wordDriftFrames, 16);
  assert.match(past.note ?? '', /late by 16 frames \(0\.5 s\) against the start of "The" \(frame 143\)/);
});

test('an object starting exactly 15 frames before its word passes; 16 frames before fails', () => {
  const word = [anchor('lyr', 12, 'The', 143)];
  const onEdge = scoreOne(143 - GATE, 150, word);
  assert.equal(onEdge.result, 'pass');
  assert.equal(onEdge.wordDriftFrames, -15);

  const before = scoreOne(143 - GATE - 1, 150, word);
  assert.equal(before.result, 'fail');
  assert.equal(before.reason, 'early');
  assert.equal(before.wordDriftFrames, -16);
  assert.match(before.note ?? '', /early by 16 frames/);
});

test('an object on its word passes even when the approved start is 34 frames away, and the approved drift is shown', () => {
  // Scene 005 `01-head`: approved 720, nearest word "The" at 754 (decision 0041).
  const row = scoreOne(754, 720, [anchor('lyr', 41, 'The', 754)]);
  assert.equal(row.result, 'pass');
  assert.equal(row.wordDriftFrames, 0);
  assert.equal(row.approvedStartFrame, 720);
  assert.equal(row.approvedDriftFrames, 34);
  assert.deepEqual(row.selectedWord, { index: 41, text: 'The' });
  assert.equal(row.wordStartFrame, 754);
});

test('being near the approved start does not rescue an object that is far from its word', () => {
  const row = scoreOne(725, 720, [anchor('lyr', 41, 'The', 754)]);
  assert.equal(row.result, 'fail');
  assert.equal(row.wordDriftFrames, -29);
  assert.equal(row.approvedDriftFrames, 5);
  assert.equal(row.reason, 'early');
});

test('a failing object still shows its approved drift', () => {
  const row = scoreOne(180, 104, [anchor('lyr', 12, 'The', 143)]);
  assert.equal(row.result, 'fail');
  assert.equal(row.wordDriftFrames, 37);
  assert.equal(row.approvedDriftFrames, 76);
});

test('a gated object with no word anchor fails and never falls back to its approved start', () => {
  // The video starts on the approved frame, so a silent fallback would pass it.
  for (const anchors of [[], [anchor('someone-else', 3, 'work', 161)]]) {
    const row = scoreOne(104, 104, anchors);
    assert.equal(row.result, 'fail');
    assert.equal(row.reason, 'word-anchor.missing');
    assert.equal(row.selectedWord, null);
    assert.equal(row.wordStartFrame, null);
    assert.equal(row.wordDriftFrames, null);
    assert.equal(row.approvedStartFrame, 104);
    assert.equal(row.approvedDriftFrames, 0);
    assert.match(row.note ?? '', /no selected word for "02-head".*no word anchor.*approved start is not used/);
  }
});

test('with no anchors supplied at all, a gated object fails and the note says why', () => {
  const row = scoreOne(104, 104, null, { unavailable: 'the project has no narration words, so no object can be anchored' });
  assert.equal(row.result, 'fail');
  assert.equal(row.reason, 'word-anchor.missing');
  assert.match(row.note ?? '', /the project has no narration words/);
  assert.equal(row.wordDriftFrames, null);
});

test('an anchor that points at no word counts as missing, not as frame 0', () => {
  const row = scoreOne(5, 5, [{ layerId: 'lyr', wordIndex: 99, text: null, startFrame: null }]);
  assert.equal(row.result, 'fail');
  assert.equal(row.reason, 'word-anchor.missing');
  assert.match(row.note ?? '', /word 99, which has no start frame/);
  assert.equal(row.wordDriftFrames, null);
});

test('an object anchored to two different words is ambiguous and fails naming both', () => {
  const row = scoreOne(143, 143, [
    anchor('lyr', 12, 'The', 143),
    anchor('lyr', 14, 'work', 161),
  ]);
  assert.equal(row.result, 'fail');
  assert.equal(row.reason, 'word-anchor.ambiguous');
  assert.equal(row.wordDriftFrames, null);
  assert.match(row.note ?? '', /ambiguous selected word for "02-head".*word 12 "The", word 14 "work"/);

  // The same word listed twice is one word, not an ambiguity.
  const same = scoreOne(143, 143, [anchor('lyr', 12, 'The', 143), anchor('lyr', 12, 'The', 143)]);
  assert.equal(same.result, 'pass');
});

test('a gated object with a word but no measured video start fails with the word still named', () => {
  const row = scoreOne(null, 104, [anchor('lyr', 12, 'The', 143)]);
  assert.equal(row.result, 'fail');
  assert.equal(row.reason, 'video-start.missing');
  assert.deepEqual(row.selectedWord, { index: 12, text: 'The' });
  assert.equal(row.wordDriftFrames, null);
  assert.equal(row.approvedDriftFrames, null);
});

test('an ungated object is never scored, but its approved drift is still shown', () => {
  // Scene 003 `06-screen-windows` is ungated: far from its approved start, no result.
  const row = scoreOne(300, 42, [anchor('lyr', 12, 'The', 143)], { gated: false });
  assert.equal(row.result, 'na');
  assert.equal(row.reason, 'not-gated');
  assert.equal(row.gated, false);
  assert.equal(row.approvedDriftFrames, 258);
  assert.equal(row.wordDriftFrames, null);
});

test('an object with no sync target is not gated and reports no approved drift', () => {
  const [row] = scoreObjectStarts(
    [video('lyr', 'Unlisted', 50)],
    [],
    null,
    { sceneNarrationStart: 0, wordAnchors: [] },
  );
  assert.equal(row.result, 'na');
  assert.equal(row.reason, 'no-sync-target');
  assert.equal(row.approvedStartFrame, null);
  assert.equal(row.approvedDriftFrames, null);
});

test('word anchors are read from the cue anchors through the word starts on the narration clock', () => {
  const words = [
    { text: 'So', startTicks: 8360 },
    { text: 'The', startTicks: 2860 },
    { text: 'work', startTicks: 3220 },
  ];
  const anchors = wordAnchorsFromCues([
    { layerId: 'lyr_a', anchor: { wordIndex: 1 } },
    { layerId: 'lyr_b', anchor: null },
    { layerId: 'lyr_c', anchor: { wordIndex: 2 } },
    { layerId: 'lyr_d', anchor: { wordIndex: 9 } },
  ], words);
  assert.deepEqual(anchors, [
    { layerId: 'lyr_a', wordIndex: 1, text: 'The', startFrame: 143 },
    { layerId: 'lyr_c', wordIndex: 2, text: 'work', startFrame: 161 },
    { layerId: 'lyr_d', wordIndex: 9, text: null, startFrame: null },
  ]);
  assert.deepEqual(wordAnchorsFromCues([{ layerId: 'lyr_a', anchor: { wordIndex: 0 } }], null), [
    { layerId: 'lyr_a', wordIndex: 0, text: null, startFrame: null },
  ]);
});

test('the Markdown keeps the word comparison and the approved comparison in separate, signed columns', () => {
  const rows = scoreObjectStarts(
    [video('a', '01-head', 754), video('b', '10-chair', 725), video('c', '02-arms-mug', 720)],
    [
      { name: '01-head', approvedStartFrame: 720, gated: true },
      { name: '10-chair', approvedStartFrame: 722, gated: true },
      { name: '02-arms-mug', approvedStartFrame: 720, gated: true },
    ],
    null,
    {
      sceneNarrationStart: 0,
      wordAnchors: [
        anchor('a', 41, 'The', 754),
        anchor('b', 41, 'The', 754),
      ],
    },
  );
  const markdown = formatMarkdown({
    videoPath: 'cut.mp4',
    scenes: [{
      id: '005',
      gates: [],
      drawingShare: 0.5,
      holdSeconds: 2,
      longestStallSeconds: 0,
      handOnScreenShare: 0.6,
      speedSource: 'penTip',
      objectStarts: rows,
    }],
  });
  const lines = markdown.split('\n');
  const headerIndex = lines.findIndex((line) => line.startsWith('| Object | Selected word'));
  assert.ok(headerIndex > 0, markdown);
  assert.match(lines[headerIndex - 2], /within 15 frames of the selected word's start.*reference only/);
  const header = lines[headerIndex].split(' | ');
  const at = (name) => header.findIndex((cell) => cell.includes(name));
  const cells = (name) => lines.slice(headerIndex + 2).find((line) => line.startsWith(`| ${name} |`)).split(' | ');

  const head = cells('01-head');
  assert.equal(head[at('Selected word')], 'The (word 41)');
  assert.equal(head[at('Target: word start')], '754');
  assert.equal(head[at('Video start')], '754');
  assert.equal(head[at('Word drift')], '0');
  assert.equal(head[at('Approved start (reference)')], '720');
  assert.equal(head[at('Approved drift (reference)')], '+34');
  assert.match(head[at('Result')], /^Pass/);

  const chair = cells('10-chair');
  assert.equal(chair[at('Word drift')], '-29');
  assert.equal(chair[at('Approved drift (reference)')], '+3');
  assert.match(chair[at('Result')], /^Fail \(early by 29 frames/);

  const arms = cells('02-arms-mug');
  assert.equal(arms[at('Selected word')], '—');
  assert.equal(arms[at('Word drift')], '—');
  assert.equal(arms[at('Approved drift (reference)')], '0');
  assert.match(arms[at('Result')], /^Fail \(no selected word for "02-arms-mug"/);

  assert.match(lines.find((line) => line.startsWith('| 005 |')) ?? '', /\| Fail \|$/);
});

test('approved starts in sync-targets.js match the owner-approved table in docs/pilot/sync-targets.md', () => {
  // Decision 0041 changes the comparison target, not the approved data.
  const doc = readFileSync(join(ROOT, 'docs', 'pilot', 'sync-targets.md'), 'utf8');
  /** @type {Record<string, Array<{ name: string, approved: number | null, gated: boolean }>>} */
  const fromDoc = {};
  let scene = null;
  for (const line of doc.split(/\r?\n/)) {
    const heading = /^### Scene (\d+)\s*$/.exec(line);
    if (heading) {
      scene = heading[1];
      fromDoc[scene] = [];
      continue;
    }
    const row = /^\| `([^`]+)` \| (\d+|—) \| (Yes|No)\b/.exec(line);
    if (row && scene) {
      fromDoc[scene].push({
        name: row[1],
        approved: row[2] === '—' ? null : Number(row[2]),
        gated: row[3] === 'Yes',
      });
    }
  }
  for (const sceneId of ['003', '004', '005']) {
    const fromCode = SYNC_TARGETS_BY_SCENE[sceneId].map((t) => ({
      name: t.name, approved: t.approvedStartFrame, gated: t.gated,
    }));
    assert.deepEqual(fromCode, fromDoc[sceneId], `scene ${sceneId}`);
  }
  const names = SYNC_TARGETS_BY_SCENE['003'].map((t) => t.name);
  assert.equal(new Set(names).size, names.length);
});
