import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProjectSession, remasterScene } from '../project/index.js';
import { buildPcmWav, importPreparedScene, penStrokes, TICKS_PER_FRAME, TICKS_PER_SECOND } from '../scene/index.js';
import { CUE_LEAD_FRAMES } from './propose.js';
import { penDelayTicks } from './produce.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'fixtures', 'prepared-scene');
const LEAD = CUE_LEAD_FRAMES * TICKS_PER_FRAME;

test('a rule-cued scene starts its pen on the opening word and does not delay it again', () => {
  const imported = importPreparedScene(FIXTURE);
  assert.equal(imported.ok, true, JSON.stringify(imported.ok ? null : imported.errors));
  if (!imported.ok) return;
  const scene = remasterScene(imported.scene, 'scn_002', 'Two');
  const session = new ProjectSession();
  assert.equal(session.create('prj_lead', 'Lead', [{ scene }]).ok, true);
  const dir = mkdtempSync(join(tmpdir(), 'cue-lead-'));
  try {
    const wav = join(dir, 'voice.wav');
    writeFileSync(wav, buildPcmWav({ durationTicks: 20 * TICKS_PER_SECOND, sampleRate: 44100, channels: 1 }));
    assert.equal(session.importNarration(wav).ok, true);
    const narration = session.project?.narration;
    assert.ok(narration);
    const words = [{ text: 'draw', startSeconds: 2, endSeconds: 2.4 }];
    writeFileSync(join(dir, 'words.json'), `${JSON.stringify({
      narrationSha256: narration.sha256,
      engine: 'fixture-aligner',
      model: 'hand-timed',
      words,
    })}\n`);
    assert.equal(session.importNarrationWords(join(dir, 'words.json')).ok, true);
    const wordTicks = 2 * TICKS_PER_SECOND;
    const cueTicks = wordTicks - LEAD;
    assert.equal(session.setSceneCue('scn_002', cueTicks).ok, true);
    for (const layerId of ['lyr_desk', 'lyr_laptop', 'lyr_cards']) {
      const anchored = session.setObjectAnchor('scn_002', layerId, 0);
      assert.equal(anchored.ok, true, JSON.stringify(anchored.ok ? null : anchored.errors));
    }
    // The same order produce uses for a scene whose step is "lead".
    assert.equal(session.setSceneCue('scn_002', cueTicks + LEAD).ok, true);
    const windowTicks = 300 * TICKS_PER_FRAME;
    const fitted = session.fitSceneDrawWindow('scn_002', windowTicks, {
      mode: 'paced',
      finishDense: { leadTicks: LEAD, tailTicks: 0 },
    });
    assert.equal(fitted.ok, true, JSON.stringify(fitted.ok ? null : fitted.errors));
    const entry = session.project?.scenes[0];
    assert.ok(entry);
    const pen = penStrokes(entry.timeline);
    assert.ok(pen.length > 0);
    const first = Math.min(...pen.map((stroke) => stroke.startTicks));
    const delay = penDelayTicks(LEAD, first);
    assert.equal(delay, LEAD, 'the fit at the word starts the pen at tick 0, so one delay lands it on the word');
    if (delay > 0) {
      const delayed = session.delayScenePlayback('scn_002', delay, windowTicks);
      assert.equal(delayed.ok, true, JSON.stringify(delayed.ok ? null : delayed.errors));
    }
    assert.equal(session.setSceneCue('scn_002', cueTicks).ok, true);
    const placed = session.project?.scenes[0];
    assert.ok(placed);
    const starts = penStrokes(placed.timeline).map((stroke) => stroke.startTicks);
    assert.equal(Math.min(...starts), LEAD);
    assert.equal(placed.cueTicks, cueTicks);
    assert.ok(starts.every((start) => start !== LEAD + LEAD), 'no second delay');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
