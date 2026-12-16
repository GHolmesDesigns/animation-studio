import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { buildPcmWav, importPreparedScene } from '../src/scene/index.js';
import { ProjectSession, remasterScene } from '../src/project/index.js';
import { createStudioServer } from '../src/studio/http.js';

const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
assert.ok(existsSync(chrome), 'Set CHROME_PATH to a Chrome executable.');
const root = resolve('.');
const temp = mkdtempSync(join(tmpdir(), 'c186-audio-'));
const projects = join(temp, 'projects');
let studio, browser, socket;
async function until(check, description) {
  for (let i = 0; i < 240; i += 1) {
    try { const value = await check(); if (value) return value; } catch {}
    await delay(125);
  }
  throw Error('Timed out waiting for ' + description);
}
function fingerprint(dir) {
  const hash = createHash('sha256');
  function visit(path) {
    for (const item of readdirSync(path, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))) {
      const full = join(path, item.name);
      hash.update(full.slice(dir.length));
      if (item.isDirectory()) visit(full); else hash.update(readFileSync(full));
    }
  }
  visit(dir);
  return hash.digest('hex');
}
function stop(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
  } else child.kill('SIGTERM');
}
function tone(seconds, frequency) {
  const wav = buildPcmWav({ durationTicks: seconds * 600, sampleRate: 44100, channels: 1 });
  const samples = (wav.length - 44) / 2;
  for (let i = 0; i < samples; i += 1) {
    const t = i / 44100;
    if (t % 2 < 0.8) wav.writeInt16LE(Math.round(12000 * Math.sin(t * frequency * Math.PI * 2)), 44 + i * 2);
  }
  return wav;
}
try {
  mkdirSync(projects);
  const fixture = importPreparedScene(join(root, 'fixtures', 'prepared-scene'));
  assert.equal(fixture.ok, true);
  const voice = join(temp, 'voice.wav'), music = join(temp, 'music.wav'), replacement = join(temp, 'replacement.wav');
  writeFileSync(voice, tone(60, 440));
  writeFileSync(music, tone(5, 220));
  writeFileSync(replacement, tone(2, 660));
  for (const name of ['full', 'empty', 'no-words']) {
    const session = new ProjectSession();
    const scenes = [0, 1].map((i) => ({
      scene: remasterScene(fixture.scene, 'scn_' + i, 'Scene ' + i), cueTicks: i * 3600,
    }));
    assert.equal(session.create(name, 'Synthetic ' + name, scenes).ok, true);
    for (let i = 0; i < 2; i += 1) {
      assert.equal(session.fitSceneDrawWindow('scn_' + i, 3600).ok, true);
      assert.equal(session.setScenePhrase('scn_' + i, i ? 'Next scene' : 'First scene').ok, true);
    }
    if (name !== 'empty') assert.equal(session.importNarration(voice).ok, true);
    if (name === 'full') {
      assert.equal(session.importMusic(music).ok, true);
      const words = join(temp, 'words.json');
      writeFileSync(words, JSON.stringify({
        narrationSha256: session.project.narration.sha256, engine: 'fixture', model: 'hand-timed',
        words: [
          { text: 'First', startSeconds: 0, endSeconds: 0.12 },
          { text: 'scene', startSeconds: 0.15, endSeconds: 0.28 },
          { text: 'illustration', startSeconds: 0.7, endSeconds: 0.9 },
          { text: 'Next', startSeconds: 6, endSeconds: 6.2 },
          { text: 'scene', startSeconds: 6.4, endSeconds: 6.6 },
        ],
      }));
      assert.equal(session.importNarrationWords(words).ok, true);
      assert.equal(session.setObjectAnchor('scn_0', 'lyr_desk', 2).ok, true);
    }
    assert.equal(session.save(join(projects, name)).ok, true);
  }
  const before = fingerprint(projects);
  studio = createStudioServer({ host: '127.0.0.1', port: 0, projectsDir: projects, speech: {
    env: {}, runFilter: () => { throw Error('No speech provider may run in this check.'); },
  } });
  const { port } = await studio.listen({ port: 0 });
  const base = 'http://127.0.0.1:' + port;
  const profile = join(temp, 'chrome');
  browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const portFile = join(profile, 'DevToolsActivePort');
  await until(() => existsSync(portFile), 'Chrome');
  const debug = readFileSync(portFile, 'utf8').split(/\r?\n/)[0];
  const target = await (await fetch('http://127.0.0.1:' + debug + '/json/new?about:blank', { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
  let id = 0;
  const pending = new Map(), writes = [];
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.method === 'Network.requestWillBeSent') {
      const request = msg.params.request;
      if (!['GET', 'HEAD'].includes(request.method) && /\/api\/projects\/[^/]+\/(timing|scenes|layers|narration|music|history)/.test(request.url)) writes.push(request.url);
    }
    if (!msg.id || !pending.has(msg.id)) return;
    const item = pending.get(msg.id); pending.delete(msg.id);
    if (msg.error) item.reject(Error(msg.error.message)); else item.resolve(msg.result);
  };
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const next = ++id; pending.set(next, { resolve, reject });
      socket.send(JSON.stringify({ id: next, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
    return result.result.value;
  }
  await cdp('Page.enable'); await cdp('Network.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.audioElements = []; window.audioStarts = [];
    const NativeAudio = window.Audio;
    window.Audio = function(...args) {
      const audio = new NativeAudio(...args); window.audioElements.push(audio);
      const play = audio.play.bind(audio);
      audio.play = () => { window.audioStarts.push(audio.currentTime); return play(); };
      return audio;
    };
    new MutationObserver(() => {
      if (window.audioRowMs === undefined && document.querySelector('.timeline-audio-row .timeline-waveform'))
        window.audioRowMs = performance.now();
    }).observe(document, { childList: true, subtree: true });
  ` });
  async function navigate(name) {
    await cdp('Page.navigate', { url: base + '/projects/' + name + '?mode=animate' });
    await until(() => evaluate("document.querySelectorAll('.timeline-audio-row').length === 2"), 'audio rows');
  }
  await navigate('full');
  await until(() => evaluate("document.querySelectorAll('.timeline-waveform').length === 2"), 'both waveforms');
  const rowMs = await evaluate('window.audioRowMs');
  assert.ok(Number.isFinite(rowMs) && rowMs > 0);
  assert.equal(await evaluate("!!document.querySelector('.timeline-video-end')"), true);
  assert.match(await evaluate("document.querySelectorAll('.timeline-audio-note')[0].textContent"), /music.wav.*Repeats.*Fades/);
  assert.equal(await evaluate("document.querySelectorAll('.timeline-repeat-edge').length"), 1);
  assert.equal(await evaluate("document.querySelectorAll('.timeline-waveform linearGradient').length"), 1);
  const overlap = "Array.from(document.querySelectorAll('.timeline-voice-word')).map(b=>{const r=b.getBoundingClientRect();return [r.left,r.right]})";
  function noOverlap(rects) { for (let i = 1; i < rects.length; i += 1) assert.ok(rects[i][0] >= rects[i-1][1]); }
  noOverlap(await evaluate(overlap));
  await evaluate("document.querySelector('#timeline-scene-zoom').click()");
  noOverlap(await evaluate(overlap));
  await evaluate("document.querySelector('#timeline-layer-lyr_desk').click()");
  await until(() => evaluate("!!document.querySelector('.timeline-voice-linked')"), 'linked word highlight');
  const wordWidthsFit = "Array.from(document.querySelectorAll('.timeline-voice-word')).every(b=>b.scrollWidth <= b.clientWidth)";
  assert.equal(await evaluate(wordWidthsFit), true, 'Selected words must remain fully readable at scene zoom');
  await evaluate("document.querySelector('#timeline-whole').click()");
  assert.equal(await evaluate(wordWidthsFit), true, 'Words must remain fully readable at whole-video zoom');
  noOverlap(await evaluate(overlap));
  await evaluate("document.querySelector('#timeline-scene-zoom').click()");
  assert.equal(await evaluate(wordWidthsFit), true, 'The linked word must remain readable after changing zoom');
  await evaluate("Array.from(document.querySelectorAll('.timeline-voice-word')).find(b=>b.textContent==='illustration').click()");
  assert.equal(await evaluate("Number(document.querySelector('#scrub').value)"), 21);
  await evaluate("document.querySelector('#btn-play').click()");
  for (let sample = 0; sample < 4; sample += 1) {
    await delay(500);
    const clocks = await evaluate("({audio:window.audioElements[0].currentTime,starts:window.audioStarts,frame:Number(document.querySelector('#scrub').value)/30})");
    assert.ok(clocks.starts.length > 0 && Math.abs(clocks.starts[0] - 0.7) <= 0.1,
      'Playback must begin at the linked word: ' + JSON.stringify(clocks));
    assert.ok(Math.abs(clocks.audio - clocks.frame) <= 0.1,
      'Spoken audio and picture must agree within 0.1 s: ' + JSON.stringify(clocks));
  }
  await evaluate("document.querySelector('#btn-play').click()");
  await navigate('empty');
  assert.equal(await evaluate("document.querySelectorAll('.timeline-audio-add').length"), 2);
  await navigate('no-words');
  await until(() => evaluate("!!document.querySelector('.timeline-waveform')"), 'voice without words');
  assert.equal(await evaluate("!!document.querySelector('.timeline-words-load') && !!document.querySelector('.timeline-audio-add')"), true);
  assert.deepEqual(writes, []);
  assert.equal(fingerprint(projects), before, 'Opening, zooming, selecting and playing must not write');
  await evaluate("document.querySelector('#btn-play').click()");
  await until(() => evaluate('window.audioElements[0].duration > 59 && !window.audioElements[0].paused'), 'original narration playback');
  await evaluate("document.querySelector('#btn-play').click()");
  const doc = await cdp('DOM.getDocument');
  const file = await cdp('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#animate-narration-wav-input' });
  await cdp('DOM.setFileInputFiles', { nodeId: file.nodeId, files: [replacement] });
  await until(() => evaluate("document.querySelector('#animate-narration-status')?.textContent.includes('saved') || !!document.querySelector('.timeline-words-load') && document.querySelector('.timeline-audio-note')?.textContent.includes('No narration')"), 'replacement redraw');
  await until(() => evaluate("!!document.querySelector('.timeline-waveform')"), 'replacement waveform');
  assert.ok(writes.some((url) => url.endsWith('/narration')), 'Replacement should save without navigation');
  await evaluate("document.querySelector('#btn-play').click()");
  await until(() => evaluate('window.audioElements[0].duration === 2 && !window.audioElements[0].paused'), 'replacement narration playback');
  await evaluate("document.querySelector('#btn-play').click()");
  await navigate('full');
  await until(() => evaluate("!!document.querySelector('.timeline-waveform')"), 'full project waveform');
  await evaluate("document.querySelector('#btn-play').click()");
  await until(() => evaluate('window.audioElements[1].duration === 5 && !window.audioElements[1].paused'), 'original music playback');
  await evaluate("document.querySelector('#btn-play').click()");
  const musicDoc = await cdp('DOM.getDocument');
  const musicFile = await cdp('DOM.querySelector', { nodeId: musicDoc.root.nodeId, selector: '#animate-music-input' });
  await cdp('DOM.setFileInputFiles', { nodeId: musicFile.nodeId, files: [replacement] });
  await until(() => evaluate("document.querySelector('#animate-music-controls')?.textContent.includes('replacement.wav')"), 'replacement music save');
  await evaluate("document.querySelector('#btn-play').click()");
  await until(() => evaluate('window.audioElements[1].duration === 2 && !window.audioElements[1].paused'), 'replacement music playback');
  await evaluate("document.querySelector('#btn-play').click()");

  console.log('60-second WAV first waveform appeared ' + rowMs.toFixed(1) + ' ms after navigation began.');
  console.log('Word placement, zoom, linked word, playback clock, empty rows, repeats, fade, unchanged viewing and replacement passed.');
} finally {
  socket?.close();
  stop(browser);
  await delay(1000);
  if (studio) await studio.close();
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
}
