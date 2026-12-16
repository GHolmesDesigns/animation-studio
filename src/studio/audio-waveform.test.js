import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPcmWav, importPreparedScene } from '../scene/index.js';
import { ProjectSession, remasterScene } from '../project/index.js';
import { createStudioServer } from './http.js';
import { clearStudioProjectCache } from './projects.js';
import { createWaveformCache, pcmWaveform, WAVEFORM_BINS } from './audio-waveform.js';

function shapedWav() {
  const wav = buildPcmWav({ durationTicks: 3000, sampleRate: 8000, channels: 2 });
  const frames = (wav.length - 44) / 4;
  for (let i = 0; i < frames / 2; i += 1) wav.writeInt16LE(-24000, 44 + i * 4 + 2);
  return wav;
}

test('PCM peaks preserve silent and loud sections from either channel', () => {
  const wav = shapedWav();
  const shape = pcmWaveform(wav);
  assert.equal(shape.ok, true);
  assert.equal(shape.durationTicks, 3000);
  assert.equal(shape.peaks.length, WAVEFORM_BINS);
  assert.ok(shape.peaks.slice(0, WAVEFORM_BINS / 2).every((n) => n === 24000));
  assert.ok(shape.peaks.slice(WAVEFORM_BINS / 2).every((n) => n === 0));
  assert.equal(pcmWaveform(Buffer.from('bad')).ok, false);
  const cache = createWaveformCache();
  assert.equal(cache.get('fixture', wav), cache.get('fixture', wav));
});

test('reading saved waveforms leaves the project untouched and removing linked narration is refused', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-waveform-'));
  const projects = join(root, 'projects'), projectDir = join(projects, 'cut');
  let studio;
  try {
    const fixture = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'prepared-scene');
    const imported = importPreparedScene(fixture);
    assert.equal(imported.ok, true, JSON.stringify(imported.errors));
    const scene = remasterScene(imported.scene, 'scn_intro', 'Intro');
    const session = new ProjectSession();
    assert.equal(session.create('cut', 'Synthetic cut', [{ scene }]).ok, true);
    const wav = join(root, 'sound.wav');
    writeFileSync(wav, shapedWav());
    assert.equal(session.importNarration(wav).ok, true);
    assert.equal(session.importMusic(wav).ok, true);
    const words = join(root, 'words.json');
    writeFileSync(words, JSON.stringify({
      narrationSha256: session.project.narration.sha256, engine: 'fixture', model: 'hand-timed',
      words: [{ text: 'sound', startSeconds: 0, endSeconds: 0.5 }],
    }));
    assert.equal(session.importNarrationWords(words).ok, true);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_laptop', 0).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    const original = readFileSync(join(projectDir, 'project.json'));
    studio = createStudioServer({ host: '127.0.0.1', port: 0, projectsDir: projects });
    const { port } = await studio.listen({ port: 0 });
    const base = 'http://127.0.0.1:' + port + '/api/projects/cut';
    for (const route of ['/narration/audio', '/music/audio']) {
      const full = await fetch(base + route);
      assert.equal(full.status, 200);
      assert.equal(full.headers.get('accept-ranges'), 'bytes');
      const bytes = Buffer.from(await full.arrayBuffer());
      assert.deepEqual(bytes, shapedWav());
      for (const [range, start, end] of [['bytes=0-43', 0, 43], ['bytes=-16', bytes.length - 16, bytes.length - 1], ['bytes=44-', 44, bytes.length - 1]]) {
        const partial = await fetch(base + route, { headers: { Range: range } });
        assert.equal(partial.status, 206, route + ' ' + range);
        assert.equal(partial.headers.get('content-range'), 'bytes ' + start + '-' + end + '/' + bytes.length);
        assert.equal(Number(partial.headers.get('content-length')), end - start + 1);
        assert.deepEqual(Buffer.from(await partial.arrayBuffer()), bytes.subarray(start, end + 1));
      }
      for (const range of ['bytes=abc', 'bytes=1-0', 'bytes=' + bytes.length + '-', 'bytes=0-1,3-4', 'bytes=-0']) {
        const invalid = await fetch(base + route, { headers: { Range: range } });
        assert.equal(invalid.status, 416, route + ' ' + range);
        assert.equal(invalid.headers.get('content-range'), 'bytes */' + bytes.length);
        await invalid.arrayBuffer();
      }
    }
    assert.equal((await fetch(base.replace('/cut', '/missing') + '/narration/audio', { headers: { Range: 'bytes=0-43' } })).status, 404);
    for (const track of ['voice', 'music']) {
      const response = await fetch(base + '/audio-waveform/' + track);
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.sha256, session.project.narration.sha256);
      assert.equal(result.peaks[0], 24000);
      assert.equal(result.peaks.at(-1), 0);
    }
    const refused = await fetch(base + '/narration', { method: 'DELETE' });
    assert.equal(refused.status, 400);
    assert.equal((await refused.json()).errors[0].code, 'narration.anchored');
    assert.deepEqual(readFileSync(join(projectDir, 'project.json')), original);
    assert.equal(session.setObjectAnchor('scn_intro', 'lyr_laptop', null).ok, true);
    assert.equal(session.save(projectDir).ok, true);
    clearStudioProjectCache();
    const removed = await fetch(base + '/narration', { method: 'DELETE' });
    assert.equal(removed.status, 200);
    const saved = await removed.json();
    assert.equal(saved.project.narration.status, 'missing');
    assert.equal(saved.project.music.status, 'present');
    assert.equal((await fetch(base + '/audio-waveform/voice')).status, 404);
    assert.equal(session.open(projectDir).ok, true);
    assert.equal(session.project.narration, null);
    assert.ok(session.project.music);
  } finally {
    if (studio) await studio.close();
    clearStudioProjectCache();
    rmSync(root, { recursive: true, force: true });
  }
});
