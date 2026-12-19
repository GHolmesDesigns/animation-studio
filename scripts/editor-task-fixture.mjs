// All artwork, audio and timings are generated in the caller's temporary folder.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { denseScene } from '../src/project/testing/dense-scenes.js';
import { ProjectSession, remasterScene } from '../src/project/index.js';
import { buildPcmWav, readWavHeader } from '../src/scene/wav.js';

export const SCENE_NAMES = ['Amber', 'Violet', 'Silver', 'Copper', 'Green', 'Golden', 'Purple', 'Scarlet'];
export const SCENE_TICKS = 6 * 600;
export const SCENE_IDS = SCENE_NAMES.map((_, i) => 'scn_' + String(i + 1).padStart(3, '0'));

function requireOk(result) {
  if (!result.ok) throw Error(JSON.stringify(result.errors));
  return result;
}

// Use installed Windows speech voices when available. No network or provider is used.
function localSpeech(root, texts) {
  if (process.platform !== 'win32') return null;
  const directory = join(root, 'speech');
  mkdirSync(directory);
  writeFileSync(join(directory, 'texts.json'), JSON.stringify(texts));
  const command = [
    'Add-Type -AssemblyName System.Speech',
    '$dir = $env:EDITOR_TASK_SPEECH_DIR',
    '$texts = Get-Content -Raw -LiteralPath (Join-Path $dir "texts.json") | ConvertFrom-Json',
    '$voice = [System.Speech.Synthesis.SpeechSynthesizer]::new()',
    'try { for ($i = 0; $i -lt $texts.Count; $i++) {',
    '$voice.SetOutputToWaveFile((Join-Path $dir ("word-" + $i + ".wav")))',
    '$voice.Speak([string]$texts[$i]); $voice.SetOutputToNull()',
    '} } finally { $voice.Dispose() }',
  ].join('; ');
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from(command, 'utf16le').toString('base64')], { windowsHide: true, timeout: 60000,
      stdio: 'ignore', env: { ...process.env, EDITOR_TASK_SPEECH_DIR: directory } });
    return texts.map((_, i) => {
      const buffer = readFileSync(join(directory, 'word-' + i + '.wav'));
      const header = readWavHeader(buffer);
      if (!header.ok) throw Error(header.reason);
      return { buffer, ...header.info };
    });
  } catch { return null; }
}

export function createEditorTaskFixture(root, options = {}) {
  const names = SCENE_NAMES.slice(0, options.sceneCount ?? SCENE_NAMES.length);
  const ids = SCENE_IDS.slice(0, names.length);
  mkdirSync(root, { recursive: true });
  const art = denseScene(root, [
    { id: 'lyr_first', name: 'First drawing', lengths: [90] },
    { id: 'lyr_second', name: 'Second drawing', lengths: [110] },
    { id: 'lyr_third', name: 'Third drawing', lengths: [130] },
  ]);
  const session = new ProjectSession();
  requireOk(session.create('editor-check', 'Synthetic timing walkthrough', names.map((name, i) => ({
    scene: remasterScene(art, SCENE_IDS[i], name), cueTicks: i * SCENE_TICKS,
  }))));
  for (const id of ids) requireOk(session.fitSceneDrawWindow(id, SCENE_TICKS));

  const texts = [...names, 'marks', 'the', 'scene'];
  const speech = localSpeech(root, texts);
  const rate = 12000;
  const wav = buildPcmWav({ durationTicks: names.length * SCENE_TICKS, sampleRate: rate });
  const words = [];
  names.forEach((name, scene) => {
    [name, 'marks', 'the', 'scene'].forEach((text, position) => {
      const startSeconds = scene * 6 + position * 1.25;
      const source = speech?.[texts.indexOf(text)];
      const samples = source ? source.dataBytes / (source.channels * 2) : Math.round(rate * 0.65);
      const count = source ? Math.min(Math.round(rate * 1.1), Math.round(samples * rate / source.sampleRate)) : samples;
      const start = Math.round(startSeconds * rate);
      for (let i = 0; i < count; i++) {
        let value;
        if (source) {
          const offset = Math.min(samples - 1, Math.floor(i * samples / count));
          value = source.buffer.readInt16LE(source.dataOffset + offset * source.channels * 2);
        } else {
          const t = i / rate, envelope = Math.min(1, t * 30, (count - i) / rate * 30);
          value = Math.round(1400 * envelope * Math.sin(2 * Math.PI * (180 + texts.indexOf(text) * 13) * t));
        }
        wav.writeInt16LE(value, 44 + (start + i) * 2);
      }
      const endSeconds = options.shortGap && scene === 0 && position === 3 ? 5.99 : startSeconds + count / rate;
      words.push({ text, startSeconds, endSeconds });
    });
  });
  const wavPath = join(root, 'narration.wav');
  writeFileSync(wavPath, wav);
  requireOk(session.importNarration(wavPath));
  const wordsPath = join(root, 'words.json');
  writeFileSync(wordsPath, JSON.stringify({ narrationSha256: session.project.narration.sha256,
    engine: 'synthetic', model: speech ? 'local-speech' : 'timed-tone-fixture', words }));
  requireOk(session.importNarrationWords(wordsPath));
  if (options.shortGap) for (let i = 0; i < ids.length; i++) requireOk(session.setScenePhrase(ids[i], names[i] + ' marks the'));
  const project = join(root, 'project');
  requireOk(session.save(project));
  return { project, audioKind: speech ? 'local synthetic speech' : 'timed tone fallback' };
}
