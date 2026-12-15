// Chrome-only playback check using an isolated 57-second 1080p project.
// Set CHROME_PATH when Chrome is installed outside the standard Windows location.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSession } from '../src/project/session.js';
import { writeBlankSceneHandoff } from '../src/scene/blank-scene.js';
import { buildPcmWav } from '../src/scene/wav.js';
import { createStudioServer } from '../src/studio/http.js';

const root = mkdtempSync(join(tmpdir(), 'studio-playback-check-'));
const studio = createStudioServer({ projectsDir: join(root, 'projects'), proposalsDir: join(root, 'proposals'), port: 0 });
let chrome;
let socket;
try {
  const scene = writeBlankSceneHandoff(join(root, 'scene'), 'scn_check', 'Playback check');
  if (!scene.ok) throw new Error(JSON.stringify(scene.errors));
  const session = new ProjectSession();
  function requireOk(result) {
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
  }
  requireOk(session.create('prj_check', 'Playback check', [{ scene: scene.scene }]));
  requireOk(session.setSceneHold('scn_check', 57 * 600));
  const wav = join(root, 'voice.wav');
  writeFileSync(wav, buildPcmWav({ durationTicks: 57 * 600 }));
  requireOk(session.importNarration(wav));
  mkdirSync(join(root, 'projects', 'check'), { recursive: true });
  requireOk(session.save(join(root, 'projects', 'check')));
  const { host, port } = await studio.listen();
  const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  chrome = spawn(chromePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${join(root, 'chrome')}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Chrome did not start.')), 15000);
    chrome.once('error', reject);
    chrome.stderr.on('data', (chunk) => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
  });
  const origin = new URL(endpoint);
  const target = await (await fetch(`http://${origin.host}/json/new?about:blank`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const request = pending.get(message.id);
    if (request) {
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, { resolve, reject });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.playbackCheck = { seeks: [], plays: 0, writes: [], previews: [], active: 0, peak: 0 };
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = async (input, options) => {
      const url = String(input);
      const method = options?.method ?? 'GET';
      if (method !== 'GET') window.playbackCheck.writes.push({ url, method });
      if (!url.includes('/preview?')) return fetchOriginal(input, options);
      const check = window.playbackCheck;
      check.previews.push(url);
      check.active++;
      check.peak = Math.max(check.peak, check.active);
      try {
        const response = await fetchOriginal(input, options);
        const blob = await response.blob();
        return new Response(blob, { status: response.status, headers: response.headers });
      } finally { check.active--; }
    };
    const time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...time, set(value) {
      window.playbackCheck.seeks.push({ from: time.get.call(this), to: value });
      return time.set.call(this, value);
    }});
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function(...args) { window.playbackCheck.plays++; return play.apply(this, args); };
  ` });
  await send('Page.navigate', { url: `http://${host}:${port}/projects/check?mode=animate` });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await evaluate(`Number(document.getElementById('scrub')?.max) >= 1700`)) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const result = await evaluate(`(async () => {
    const scrub = document.getElementById('scrub');
    if (!scrub || Number(scrub.max) < 1700) throw new Error('Project did not load');
    const start = performance.now();
    document.getElementById('btn-play').click();
    await new Promise(resolve => setTimeout(resolve, 10000));
    const elapsed = (performance.now() - start) / 1000;
    const frame = Number(scrub.value);
    const seeks = [...window.playbackCheck.seeks];
    const plays = window.playbackCheck.plays;
    document.getElementById('btn-play').click();
    return { elapsed, playheadSeconds: frame / 30, backwardMoves: seeks.filter(s => s.to < s.from - 0.001).length,
      seeks: seeks.length, playCalls: plays };
  })()`);
  console.log(JSON.stringify(result, null, 2));
  if (Math.abs(result.playheadSeconds - result.elapsed) > 0.15 || result.backwardMoves !== 0) {
    throw new Error('Playback did not meet the ten-second timing and audio criteria.');
  }
  const step = await evaluate(`(async () => {
    const scrub = document.getElementById('scrub');
    const before = Number(scrub.value);
    document.getElementById('btn-step-forward').click();
    const after = Number(scrub.value);
    for (let i = 0; i < 200; i++) {
      const check = window.playbackCheck;
      if (!check.active && check.previews.at(-1)?.includes('frame=' + after + '&')) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const input = document.createElement('input');
    input.type = 'text';
    document.body.append(input);
    input.focus();
    return { before, after };
  })()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', text: ' ' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space' });
  const controls = await evaluate(`({
    text: document.activeElement.value,
    playing: document.getElementById('btn-play').textContent === 'Pause',
    writes: window.playbackCheck.writes,
    peakRequests: window.playbackCheck.peak,
    lastPreview: window.playbackCheck.previews.at(-1)
  })`);
  console.log(JSON.stringify({ step, controls }, null, 2));
  if (step.after !== step.before + 1 || controls.text !== ' ' || controls.playing
    || controls.writes.length || controls.peakRequests > 1
    || !controls.lastPreview?.includes(`frame=${step.after}&`)) {
    throw new Error('Playback controls did not meet the step, keyboard, or read-only criteria.');
  }
} finally {
  socket?.close();
  if (chrome && chrome.exitCode === null) {
    chrome.kill();
    await new Promise((resolve) => chrome.once('exit', resolve));
  }
  if (studio.server.listening) await studio.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
