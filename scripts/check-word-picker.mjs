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
const temp = mkdtempSync(join(tmpdir(), 'c187-words-'));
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
try {
  mkdirSync(projects);
  const fixture = importPreparedScene(join(resolve('.'), 'fixtures', 'prepared-scene'));
  assert.equal(fixture.ok, true);
  const wav = join(temp, 'voice.wav');
  writeFileSync(wav, buildPcmWav({ durationTicks: 48 * 600, sampleRate: 44100, channels: 1 }));
  const lines = [
    ['Start,','amber','orchard','glows','today'], ['Start,','violet','harbor','shines','bright'],
    ['Start,','silver','forest','waits','quietly'], ['Start,','copper','meadow','sings','softly'],
    ['Start,','green','summit','rises','slowly'], ['Start,','golden','river','turns','north'],
    ['Start,','purple','garden','opens','wide'], ['Start,','scarlet','valley','fades','gently']
  ];
  for (const name of ['clicked', 'typed', 'closing']) {
    const session = new ProjectSession();
    const scenes = lines.map((_, i) => ({ scene: remasterScene(fixture.scene, 'scn_' + i, 'Scene ' + (i + 1)), cueTicks: i * 3600 }));
    assert.equal(session.create('identical', 'Synthetic lesson', scenes).ok, true);
    for (let i = 0; i < 8; i += 1) assert.equal(session.fitSceneDrawWindow('scn_' + i, 3600).ok, true);
    assert.equal(session.importNarration(wav).ok, true);
    const words = join(temp, 'words.json');
    writeFileSync(words, JSON.stringify({ narrationSha256: session.project.narration.sha256, engine: 'fixture', model: 'hand-timed',
      words: [...lines.flatMap((line, scene) => line.map((text, word) => ({ text, startSeconds: scene * 6 + 0.5 + word * 0.5, endSeconds: scene * 6 + 0.8 + word * 0.5 }))),
        { text: '[MUSIC]', startSeconds: 45.4, endSeconds: 45.7 }] }));
    assert.equal(session.importNarrationWords(words).ok, true);
    if (name === 'closing') {
      for (let i = 0; i < 7; i += 1) assert.equal(session.setScenePhrase('scn_' + i, lines[i].slice(0, 3).join(' ')).ok, true);
      assert.equal(session.setSceneCue('scn_7', 47 * 600).ok, true);
    }
    assert.equal(session.save(join(projects, name)).ok, true);
  }
  studio = createStudioServer({ host: '127.0.0.1', port: 0, projectsDir: projects, proposalsDir: join(temp, 'proposals'),
    speech: { env: {}, runFilter: () => { throw Error('No provider calls in this check.'); } } });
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
  const projectFile = (name) => join(projects, name, 'project.json');
  const disk = (name) => readFileSync(projectFile(name));
  const key = async (key, code, n) => {
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: n, ...(key === 'Enter' ? { text: '\r', unmodifiedText: '\r' } : key === ' ' ? { text: ' ', unmodifiedText: ' ' } : {}) });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: n });
  };
  const sceneName = () => evaluate("document.querySelector('.selected-scene-title')?.textContent");
  const pick = async (index, keyboard = false) => {
    const selector = '[data-word-index="' + index + '"]';
    if (keyboard) {
      await evaluate('document.querySelector(' + JSON.stringify(selector) + ').focus()');
      await key(' ', 'Space', 32);
      assert.equal(await evaluate("document.activeElement.getAttribute('aria-pressed')"), 'true', 'Space selects the focused word');
      assert.equal(await evaluate("document.querySelector('#btn-play').textContent"), 'Play', 'Space on a word must not start playback');
      await key('ArrowRight', 'ArrowRight', 39);
      await key('ArrowLeft', 'ArrowLeft', 37);
      assert.equal(await evaluate("document.activeElement.dataset.wordIndex"), String(index));
    } else await evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()');
    await until(() => evaluate("!!document.querySelector('.word-picker-action') && !document.querySelector('.word-picker-action').disabled"), 'word choice validation');
    if (keyboard) {
      await key('Tab', 'Tab', 9);
      assert.equal(await evaluate("document.activeElement.classList.contains('word-picker-action')"), true);
      await key(' ', 'Space', 32);
      assert.equal(await evaluate("document.querySelector('#btn-play').textContent"), 'Play', 'Space on the action must not start playback');
    } else await evaluate("document.querySelector('.word-picker-action').click()");
  };
  const before = disk('clicked');
  const originalTree = fingerprint(join(projects, 'clicked'));
  await navigate('clicked');
  await until(() => evaluate("!!document.querySelector('[data-word-index=\"0\"]')"), 'transcript');
  assert.deepEqual(disk('clicked'), before, 'Opening the picker must not save');
  assert.equal(fingerprint(join(projects, 'clicked')), originalTree, 'Opening must not change any project files');
  for (let i = 0; i < 8; i += 1) {
    await until(async () => (await sceneName()) === 'Scene ' + (i + 1), 'selected scene ' + (i + 1));
    if (i === 1) {
      const unchanged = disk('clicked');
      await until(() => evaluate("document.querySelector('[data-word-index=\"0\"]')?.getAttribute('aria-disabled') === 'true'"), 'unavailable word marked');
      await evaluate("document.querySelector('[data-word-index=\"5\"]').focus({preventScroll:true})");
      await key('Home', 'Home', 36);
      assert.equal(await evaluate("document.activeElement.dataset.wordIndex"), '0', 'Keyboard users can inspect unavailable words');
      assert.match(await evaluate("document.activeElement.getAttribute('aria-label')"), /unavailable.*previous scene/);
      await key(' ', 'Space', 32);
      assert.equal(await evaluate("document.querySelector('.word-picker-action').disabled"), true);
      await evaluate("document.querySelector('[data-word-index=\"0\"]').click()");
      await until(() => evaluate("document.querySelector('.word-picker-note')?.textContent.includes('previous scene')"), 'out-of-order explanation');
      assert.equal(await evaluate("document.querySelector('.word-picker-action').disabled"), true);
      await evaluate("document.querySelector('[data-word-index=\"39\"]').click()");
      await until(() => evaluate("document.querySelector('.word-picker-note')?.textContent.includes('Too few')"), 'short-tail explanation');
      assert.equal(await evaluate("document.querySelector('.word-picker-action').disabled"), true);
      assert.deepEqual(disk('clicked'), unchanged, 'Invalid choices must not write');
    }
    assert.equal(await evaluate("document.querySelector('[data-word-index=\"" + (i * 5) + "\"]').textContent"),
      'Start,', 'The transcript shows the word with its punctuation before saving');
    await pick(i * 5, i === 0);
    await until(() => { try { return JSON.parse(disk('clicked')).scenes[i].phrase !== null; } catch { return false; } }, 'saved opening ' + i);
  }
  await evaluate("document.querySelector('#animate-time-to-narration').click()");
  await until(() => evaluate("document.querySelector('.animate-time-to-narration-summary')?.textContent.includes('8 scenes matched')"), 'eight matched scenes');
  const clicked = JSON.parse(disk('clicked'));
  assert.equal(clicked.scenes.length, 8);
  const phrases = clicked.scenes.map((scene) => scene.phrase);
  assert.ok(phrases.every((phrase) => typeof phrase === 'string' && phrase.startsWith('Start, ')));
  await navigate('typed');
  for (let i = 0; i < 8; i += 1) {
    await evaluate("document.querySelector('#timeline-scene-scn_" + i + "').click()");
    await until(async () => (await sceneName()) === 'Scene ' + (i + 1), 'typed scene selection');
    await evaluate("document.querySelector('.typed-opening-words').open = true; document.querySelector('#selected-phrase-scn_" + i + "-').focus()");
    await cdp('Input.insertText', { text: phrases[i] });
    await key('Enter', 'Enter', 13);
    await until(() => { try { return JSON.parse(disk('typed')).scenes[i].phrase === phrases[i]; } catch { return false; } }, 'typed opening ' + i);
  }
  await evaluate("document.querySelector('#animate-time-to-narration').click()");
  await until(() => evaluate("document.querySelector('.animate-time-to-narration-summary')?.textContent.includes('8 scenes matched')"), 'typed match');
  assert.deepEqual(disk('typed'), disk('clicked'), 'Clicking and typing the same phrases must save identical project files');
  await navigate('clicked');
  await until(() => evaluate("document.querySelectorAll('.opening-word-row').length === 8"), 'reloaded opening list');
  await evaluate("history.pushState({}, '', '/projects/missing?mode=animate'); window.dispatchEvent(new PopStateEvent('popstate'))");
  await until(() => evaluate("!document.querySelector('#project-error').hidden"), 'missing project');
  await evaluate("history.pushState({}, '', '/projects/clicked?mode=animate'); window.dispatchEvent(new PopStateEvent('popstate'))");
  await until(() => evaluate("!!document.querySelector('#animate-time-to-narration:not(:disabled)')"), 'reopened match control');
  for (let i = 0; i < 8; i += 1) {
    const displayed = await evaluate("document.querySelector('.opening-word-row[data-scene-id=\"scn_" + i + "\"] .opening-word-value').textContent");
    assert.equal(displayed, phrases[i].split(/\s+/)[0], 'Reload must show the saved opening word');
  }
  await evaluate("document.querySelector('#timeline-scene-scn_0').click()");
  await evaluate("document.querySelector('#selected-layer-lyr_cards').click()");
  await evaluate("document.querySelector('[data-word-index=\"1\"]').click()");
  await until(() => evaluate("document.querySelector('.word-picker-action')?.textContent === 'Start this layer here' && !document.querySelector('.word-picker-action').disabled"), 'layer word action');
  await evaluate("document.querySelector('.word-picker-action').click()");
  const layerCue = () => JSON.parse(disk('clicked')).scenes[0].objectCues.find((cue) => cue.layerId === 'lyr_cards');
  await until(() => { try { return layerCue()?.anchor?.wordIndex === 1 && layerCue()?.anchorPicked === true; } catch { return false; } }, 'picked layer saved');
  await evaluate("document.querySelector('#animate-time-to-narration').click()");
  await until(() => evaluate("document.querySelector('.animate-time-to-narration-summary')?.textContent.includes('8 scenes matched')"), 'rematch with a layer pick');
  assert.equal(layerCue().anchor.wordIndex, 1, 'Rematching must preserve the picked word');
  assert.equal(layerCue().anchorPicked, true);
  await evaluate("document.querySelector('#timeline-scene-scn_7').click()");
  await evaluate("document.querySelector('#selected-layer-lyr_cards').click(); document.querySelector('#timeline-scene-zoom').click()");
  await until(() => evaluate("!!document.querySelector('.timeline-voice-word')"), 'scene word labels');
  const beforeMarker = disk('clicked');
  assert.equal(await evaluate("[...document.querySelectorAll('.timeline-voice-word')].some(b => b.textContent === '[MUSIC]')"), false, 'Markers must not be clickable timeline words');
  assert.equal(await evaluate("[...document.querySelectorAll('[data-word-index]')].some(b => b.textContent === '[MUSIC]')"), false, 'Markers must not be in the transcript');
  assert.deepEqual(disk('clicked'), beforeMarker, 'Viewing markers must not save');
  await evaluate("document.querySelector('#timeline-scene-scn_7').click()");
  await until(() => evaluate("!document.querySelector('.word-picker-closing').hidden"), 'closing scene option');
  await evaluate("document.querySelector('.word-picker-closing').click()");
  await until(() => { try { return JSON.parse(disk('clicked')).scenes[7].phrase === null; } catch { return false; } }, 'wordless closing saved');
  await until(() => evaluate("document.querySelector('.opening-word-row[data-scene-id=\"scn_7\"] .opening-word-value')?.textContent === 'No words (closing scene)'"), 'explicit closing shown');
  assert.equal(await evaluate("!document.querySelector('#animate-time-to-narration').disabled"), true, 'Explicit closing permits matching');
  await navigate('closing');
  await until(() => evaluate("document.querySelector('.opening-word-row[data-scene-id=\"scn_7\"] .opening-word-value')?.textContent === 'No words (closing scene)'"), 'timed closing on open');
  await navigate('closing');
  await until(() => evaluate("document.querySelector('.opening-word-row[data-scene-id=\"scn_7\"] .opening-word-value')?.textContent === 'No words (closing scene)'"), 'timed closing after reload');
  await navigate('typed');
  await evaluate("document.querySelector('#timeline-scene-scn_2').click()");
  await until(async () => (await sceneName()) === 'Scene 3', 'refusal scene');
  const phraseInput = "document.querySelector('#selected-phrase-scn_2-')";
  await evaluate("document.querySelector('.typed-opening-words').open = true;" + phraseInput + '.focus();' + phraseInput + '.select()');
  await cdp('Input.insertText', { text: 'words that do not exist' }); await key('Enter', 'Enter', 13);
  await until(() => { try { return JSON.parse(disk('typed')).scenes[2].phrase === 'words that do not exist'; } catch { return false; } }, 'refusal phrase saved');
  const beforeRefusal = disk('typed');
  const beforeRefusalTree = fingerprint(join(projects, 'typed'));
  await evaluate("document.querySelector('#timeline-scene-scn_0').click()");
  await evaluate("document.querySelector('#animate-time-to-narration').click()");
  await until(() => evaluate("!!document.querySelector('.animate-time-to-narration-refusal')"), 'refusal');
  assert.deepEqual(disk('typed'), beforeRefusal, 'A refused match must leave the project unchanged');
  assert.equal(fingerprint(join(projects, 'typed')), beforeRefusalTree, 'A refused match must preserve all project files');
  assert.match(await evaluate("document.querySelector('.narration-match-line #animate-time-to-narration-status').textContent"), /Scene 3/,
    'The scene refusal must appear beside Match to narration');
  assert.equal(await sceneName(), 'Scene 3');
  assert.match(await evaluate("document.querySelector('.animate-time-to-narration-refusal').textContent"), /Scene 3/);
  console.log('Eight scene click-through, keyboard selection, typed equality and unchanged refusal passed.');
} finally {
  socket?.close(); stop(browser); await delay(1000);
  if (studio) await studio.close();
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
}
