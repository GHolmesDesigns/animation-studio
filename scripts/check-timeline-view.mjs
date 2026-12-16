// Synthetic Chrome verification for the Animate timeline. Requires Chrome and Node's WebSocket.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { importPreparedScene } from '../src/scene/import-prepared-scene.js';
import { writeBlankSceneHandoff } from '../src/scene/blank-scene.js';
import { ProjectSession, remasterScene } from '../src/project/index.js';
import { writeSyntheticHand } from '../src/scene/testing/hand-fixture.js';

const root = resolve('.');
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
assert.ok(existsSync(chrome), 'Set CHROME_PATH to the Chrome executable.');
const temp = mkdtempSync(join(tmpdir(), 'c183-timeline-'));
const projects = join(temp, 'projects');
const screenshots = join(root, 'docs', 'design', 'reviews');
const names = ['Opening', 'Desk view', 'Laptop detail', 'Card layout', 'Review', 'Closing', 'Notes', 'End card'];
let server;
let browser;
let socket;
async function until(check, description) {
  for (let i = 0; i < 200; i += 1) {
    try { const value = await check(); if (value) return value; } catch { /* wait for startup */ }
    await delay(150);
  }
  throw Error('Timed out waiting for ' + description);
}
async function freePort() {
  const listener = createServer();
  await new Promise((ok, fail) => listener.once('error', fail).listen(0, '127.0.0.1', ok));
  const address = listener.address();
  await new Promise((ok) => listener.close(ok));
  return address.port;
}
function fingerprint(dir) {
  const hash = createHash('sha256');
  function visit(path) {
    for (const item of readdirSync(path, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))) {
      const full = join(path, item.name);
      hash.update(full.slice(dir.length));
      if (item.isDirectory()) visit(full);
      else hash.update(readFileSync(full));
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
  const fixture = importPreparedScene(join(root, 'fixtures', 'prepared-scene'));
  assert.equal(fixture.ok, true);
  for (const count of [6, 8]) {
    const session = new ProjectSession();
    const seconds = count === 6 ? 9.5 : 9;
    const ticks = seconds * 600;
    const entries = names.slice(0, count).map((name, i) => ({
      scene: remasterScene(fixture.scene, 'scn_' + String(i + 1).padStart(3, '0'), name),
      cueTicks: i * ticks,
    }));
    assert.equal(session.create('synthetic' + count, 'Synthetic ' + count + ' scenes', entries).ok, true);
    for (const entry of session.project.scenes) {
      const result = session.fitSceneDrawWindow(entry.scene.id, ticks);
      assert.equal(result.ok, true, JSON.stringify(result.errors));
    }
    assert.equal(session.save(join(projects, 'synthetic' + count)).ok, true);
  }
  const overlap = new ProjectSession();
  assert.equal(overlap.create('overlap', 'Synthetic overlap', [
    { scene: remasterScene(fixture.scene, 'scn_001', 'First covered scene'), cueTicks: 0 },
    { scene: remasterScene(fixture.scene, 'scn_002', 'Second covering scene'), cueTicks: 0 },
  ]).ok, true);
  assert.equal(overlap.save(join(projects, 'overlap')).ok, true);
  const blank = writeBlankSceneHandoff(join(temp, 'blank'), 'scn_001', 'Empty first scene', fixture.scene.canvas);
  assert.equal(blank.ok, true);
  const empty = new ProjectSession();
  assert.equal(empty.create('emptyoverlap', 'Synthetic empty overlap', [
    { scene: blank.scene, cueTicks: 0 },
    { scene: remasterScene(fixture.scene, 'scn_002', 'Covering scene'), cueTicks: 0 },
  ]).ok, true);
  assert.equal(empty.setSceneHold('scn_001', 0).ok, true);
  assert.equal(empty.save(join(projects, 'emptyoverlap')).ok, true);
  const handDir = join(temp, 'hand');
  mkdirSync(handDir);
  const hand = writeSyntheticHand(handDir);
  const before = fingerprint(projects);
  const port = await freePort();
  server = spawn(process.platform === 'win32' ? 'npm.cmd run serve' : 'npm run serve', {
    cwd: root, shell: true, windowsHide: true, stdio: 'ignore',
    env: { ...process.env, PORT: String(port), STUDIO_PROJECTS_DIR: projects,
      STUDIO_PROPOSALS_DIR: join(temp, 'proposals'), STUDIO_HAND: hand.armPath },
  });
  const base = 'http://127.0.0.1:' + port;
  await until(async () => (await fetch(base)).ok, 'synthetic Studio server');
  const profile = join(temp, 'chrome');
  browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const activePort = join(profile, 'DevToolsActivePort');
  await until(() => existsSync(activePort), 'Chrome debugging port');
  const debugPort = readFileSync(activePort, 'utf8').split(/\r?\n/)[0];
  const target = await (await fetch('http://127.0.0.1:' + debugPort + '/json/new?about:blank', { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
  let id = 0;
  const pending = new Map();
  const writes = [];
  const previewRequests = [];
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.method === 'Network.requestWillBeSent' && msg.params.request.url.includes('/preview?')) {
      previewRequests.push(msg.params.request.url);
    }
    if (msg.method === 'Network.requestWillBeSent' && !['GET', 'HEAD'].includes(msg.params.request.method)
      && !msg.params.request.url.endsWith('/preview/close')) writes.push(msg.params.request.url);
    if (!msg.id) return;
    const item = pending.get(msg.id);
    if (!item) return;
    pending.delete(msg.id);
    if (msg.error) item.reject(Error(msg.error.message)); else item.resolve(msg.result);
  };
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const next = ++id;
      pending.set(next, { resolve, reject });
      socket.send(JSON.stringify({ id: next, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
    return result.result.value;
  }
  await cdp('Page.enable');
  await cdp('Network.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  mkdirSync(screenshots, { recursive: true });
  for (const count of [6, 8]) {
    await cdp('Page.navigate', { url: base + '/projects/synthetic' + count + '?mode=animate' });
    await until(() => evaluate("document.querySelectorAll('.timeline-scene-block').length === " + count), 'scene blocks');
    await until(() => evaluate("document.querySelector('#preview-frame')?.naturalWidth > 0"), 'preview');
    const fit = await evaluate("(() => {const s=document.querySelector('.timeline-scroll'); return [s.scrollWidth,s.clientWidth]})()");
    assert.ok(fit[0] <= fit[1] + 1, 'Whole video must fit: ' + fit);
    const oldPicture = await evaluate("document.querySelector('#preview-frame').src");
    await evaluate("document.querySelector('#timeline-scene-scn_004').click()");
    const start = (count === 6 ? 9.5 : 9) * 3;
    await until(() => evaluate("Number(document.querySelector('#scrub').value) === " + start * 30), 'scene 4 first frame');
    await until(() => evaluate("document.querySelector('#preview-frame').src !== " + JSON.stringify(oldPicture) + " && document.querySelector('#preview-frame').naturalWidth > 0"), 'scene 4 picture');
    assert.equal(await evaluate("document.querySelector('#timeline-scene-scn_004').getAttribute('aria-pressed')"), 'true');
    assert.equal(await evaluate("document.querySelectorAll('.timeline-layer-bar').length"), 3);
    const prior = await evaluate("document.querySelector('#scrub').value");
    await evaluate("document.querySelector('.timeline-layer-bar').click()");
    assert.equal(await evaluate("document.querySelector('#scrub').value"), prior, 'Layer selection must preserve time');
    await evaluate("document.querySelector('#timeline-playhead').focus()");
    for (let i = 1; i <= count + 3; i += 1) {
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      const focused = await evaluate('document.activeElement.id');
      assert.ok(i <= count ? focused.startsWith('timeline-scene-scn_') : focused.startsWith('timeline-layer-'), 'Keyboard target ' + i + ': ' + focused);
    }
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    assert.equal(await evaluate("document.querySelector('#scrub').value"), prior);
    const wheel = await evaluate("(() => {const r=document.querySelector('#timeline-playhead').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
    const anchorBefore = await evaluate("(() => {const r=document.querySelector('#timeline-playhead').getBoundingClientRect();return (" + wheel.x + "-r.left)/r.width})()");
    await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wheel.x, y: wheel.y, deltaX: 0, deltaY: -120, modifiers: 2 });
    await until(() => evaluate("document.querySelector('.timeline-scroll').scrollWidth > document.querySelector('.timeline-scroll').clientWidth"), 'pointer zoom');
    const anchorAfter = await evaluate("(() => {const r=document.querySelector('#timeline-playhead').getBoundingClientRect();return (" + wheel.x + "-r.left)/r.width})()");
    assert.ok(Math.abs(anchorBefore - anchorAfter) < 0.005, 'Wheel zoom must retain the pointer time');
    await evaluate("document.querySelector('#timeline-whole').click(); document.querySelector('#timeline-scene-zoom').click()");
    assert.ok(await evaluate("document.querySelector('.timeline-scroll').scrollWidth > document.querySelector('.timeline-scroll').clientWidth"));
    await evaluate("document.querySelector('#timeline-whole').click(); document.querySelector('#timeline-zoom-in').click()");
    assert.ok(await evaluate("document.querySelector('.timeline-scroll').scrollWidth > document.querySelector('.timeline-scroll').clientWidth"));
    await evaluate("document.querySelector('#scrub').focus()");
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: '!', code: 'Digit1', modifiers: 8 });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: '!', code: 'Digit1', modifiers: 8 });
    assert.ok(await evaluate("document.querySelector('.timeline-scroll').scrollWidth <= document.querySelector('.timeline-scroll').clientWidth + 1"));
    await evaluate("document.querySelector('#btn-step-forward').click()");
    assert.equal(Number(await evaluate("document.querySelector('#scrub').value")), Number(prior) + 1);
    const rect = await evaluate("(() => {const r=document.querySelector('#timeline-playhead').getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}})()");
    const x = rect.x + rect.w * (start + 2) / (count === 6 ? 57 : 72);
    const y = rect.y + rect.h / 2;
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 8, y, button: 'left', buttons: 1 });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + 8, y, button: 'left', clickCount: 1 });
    const agreement = await evaluate("Math.round(Number(document.querySelector('#timeline-playhead').getAttribute('aria-valuenow'))*30) === Number(document.querySelector('#scrub').value)");
    assert.equal(agreement, true);
    await evaluate("document.querySelector('#btn-play').click()");
    await delay(700);
    await evaluate("document.querySelector('#btn-play').click()");
    assert.equal(await evaluate("Math.round(Number(document.querySelector('#timeline-playhead').getAttribute('aria-valuenow'))*30) === Number(document.querySelector('#scrub').value)"), true);
    const lastPicture = await evaluate("document.querySelector('#preview-frame').src");
    const screenshotFrame = Math.round((start + (count === 6 ? 8.8 : 8.4)) * 30);
    await evaluate("(() => {const s=document.querySelector('#scrub');s.value='" + screenshotFrame + "';s.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await until(() => evaluate("document.querySelector('#preview-frame').src !== " + JSON.stringify(lastPicture) + " && document.querySelector('#preview-frame')?.naturalWidth > 0"), 'selected preview');
    await delay(500);
    await evaluate("(() => {const d=document.querySelector('#timeline-divider'); d.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true})); for(let i=0;i<14;i++) d.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}));})()");
    assert.equal(await evaluate("document.querySelector('#scene-timing-item-scn_004').getAttribute('aria-current')"), 'true');
    const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    writeFileSync(join(screenshots, 'timeline-' + count + '-scenes-1440x900.png'), Buffer.from(shot.data, 'base64'));
    console.log(count + ' scenes: fit ' + fit.join('/') + ', selection, zoom, shortcut, scrub, step and play passed');
  }
  await cdp('Page.navigate', { url: base + '/projects/overlap?mode=animate' });
  await until(() => evaluate("document.querySelectorAll('.timeline-scene-block').length === 2"), 'overlapping scenes');
  await evaluate("document.querySelector('#timeline-scene-scn_001').scrollIntoView({block:'center'})");
  const targets = await evaluate("Array.from(document.querySelectorAll('.timeline-scene-block')).map(b=>{const r=b.getBoundingClientRect();return {id:b.id,x:r.left+r.width/2,y:r.top+r.height/2,hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.id}})");
  for (const target of targets) assert.equal(target.hit, target.id, 'Every overlapping scene must have a pointer target');
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: targets[0].x, y: targets[0].y, button: 'left', clickCount: 1 });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: targets[0].x, y: targets[0].y, button: 'left', clickCount: 1 });
  await until(() => evaluate("!document.querySelector('#preview-scene-status').hidden && document.querySelector('#preview-scene-status').textContent.includes('First covered scene')"), 'labeled scene inspection');
  await until(() => previewRequests.some((url) => url.includes('scene=scn_001')), 'scoped scene picture');
  const beforeStep = previewRequests.length;
  await evaluate("document.querySelector('#btn-step-forward').click()");
  await until(() => evaluate("document.querySelector('#preview-scene-status').hidden"), 'step returns to video');
  await until(() => previewRequests.slice(beforeStep).some((url) => !url.includes('scene=')), 'normal video picture');
  await evaluate("document.querySelector('#timeline-scene-scn_001').click()");
  await until(() => evaluate("!document.querySelector('#preview-scene-status').hidden"), 'second inspection');
  const beforePlay = previewRequests.length;
  await evaluate("document.querySelector('#btn-play').click()");
  await until(() => evaluate("document.querySelector('#preview-scene-status').hidden"), 'play returns to video');
  await until(() => previewRequests.slice(beforePlay).some((url) => !url.includes('scene=')), 'first normal playback picture');
  const firstVideo = previewRequests.slice(beforePlay).find((url) => !url.includes('scene='));
  assert.ok(!firstVideo.includes('priority=playback'), 'Returning from inspection must render a video picture even when uncached');
  await evaluate("document.querySelector('#btn-play').click()");
  console.log('Same-start scenes: pointer access, labeled inspection, step and play passed.');
  await cdp('Page.navigate', { url: base + '/projects/emptyoverlap?mode=animate' });
  await until(() => evaluate("document.querySelectorAll('.timeline-scene-block').length === 2"), 'empty overlapping scene');
  assert.equal(await evaluate("document.querySelectorAll('.timeline-scene-block.timeline-overlap').length"), 2);
  assert.equal(await evaluate("(() => {const n=document.querySelector('#timeline-sequence-notice');return !n.hidden && n.textContent.includes('Place scenes one after another')})()"), true);
  const beforeEmpty = previewRequests.length;
  await evaluate("document.querySelector('#timeline-scene-scn_001').click()");
  assert.equal(await evaluate("document.querySelector('#preview-frame').hidden"), true);
  assert.match(await evaluate("document.querySelector('#preview-scene-status').textContent"), /Empty first scene.*Add artwork/);
  await delay(300);
  assert.equal(previewRequests.slice(beforeEmpty).some((url) => url.includes('scene=scn_001')), false);
  await evaluate("document.querySelector('#timeline-scene-scn_002').click()");
  await until(() => evaluate("!document.querySelector('#preview-frame').hidden && document.querySelector('#preview-frame').naturalWidth > 0"), 'video after empty scene');
  console.log('Zero-duration scene: guidance, no invalid request and return to video passed.');
  assert.deepEqual(writes, [], 'Viewing must not submit project changes');
  assert.equal(fingerprint(projects), before, 'Synthetic project files must remain unchanged');
  console.log('Synthetic project fingerprints unchanged.');
} finally {
  socket?.close();
  stop(browser);
  stop(server);
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
}
