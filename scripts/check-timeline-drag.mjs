// Synthetic Chrome verification for timeline timing edits. Requires Chrome and Node's WebSocket.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ProjectSession, loadProject, remasterScene } from '../src/project/index.js';
import { objectsScene } from '../src/project/testing/pen-wait-scenes.js';
import { timelineDragTargets } from '../src/project/timeline-drag.js';
import { hashStudioProjectState } from '../src/studio/history.js';
import { writeSyntheticHand } from '../src/scene/testing/hand-fixture.js';
import { dragLabel } from '../studio/timeline-drag.js';
import { formatMoment } from '../studio/time.js';

const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
assert.ok(existsSync(chrome), 'Set CHROME_PATH to Chrome.');
const temp = mkdtempSync(join(tmpdir(), 'c184-timeline-'));
const projects = join(temp, 'projects');
const folder = join(projects, 'cut');
let server, browser, socket;
async function until(check, description) {
  for (let i = 0; i < 200; i += 1) {
    try { const result = await check(); if (result) return result; } catch { /* Wait for readiness. */ }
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
function stop(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
  } else child.kill('SIGTERM');
}
try {
  const art = objectsScene(temp, [{ id: 'lyr_a', name: 'Outline', ticks: 100 }, { id: 'lyr_b', name: 'Details', ticks: 100 }]);
  const session = new ProjectSession();
  assert.equal(session.create('cut', 'Synthetic timing', Array.from({ length: 3 }, (_, i) => ({
    scene: remasterScene(art, 'scn_00' + (i + 1), 'Scene ' + (i + 1)), cueTicks: i * 12000,
  }))).ok, true);
  for (const entry of session.project.scenes) {
    assert.equal(session.setSceneHold(entry.scene.id, 12000 - entry.timing.durationTicks).ok, true);
  }
  assert.equal(session.save(folder).ok, true);
  assert.equal(session.save(join(projects, 'fresh')).ok, true);
  const handDir = join(temp, 'hand');
  mkdirSync(handDir);
  const hand = writeSyntheticHand(handDir);
  const initial = hashStudioProjectState(folder);
  const port = await freePort();
  server = spawn(process.platform === 'win32' ? 'npm.cmd run serve' : 'npm run serve', {
    cwd: resolve('.'), shell: true, windowsHide: true, stdio: 'ignore',
    env: { ...process.env, PORT: String(port), STUDIO_PROJECTS_DIR: projects,
      STUDIO_PROPOSALS_DIR: join(temp, 'proposals'), STUDIO_HAND: hand.armPath },
  });
  const base = 'http://127.0.0.1:' + port;
  await until(async () => (await fetch(base)).ok, 'Studio');
  const profile = join(temp, 'chrome');
  browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const activePort = join(profile, 'DevToolsActivePort');
  await until(() => existsSync(activePort), 'Chrome debugging port');
  const debugPort = readFileSync(activePort, 'utf8').split(/\r?\n/)[0];
  const page = await (await fetch('http://127.0.0.1:' + debugPort + '/json/new?about:blank', { method: 'PUT' })).json();
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
  let id = 0;
  const pending = new Map();
  let delayDragResponses = false;
  let pausedResponses = 0;
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.method === 'Fetch.requestPaused') {
      pausedResponses += 1;
      const requestId = msg.params.requestId;
      setTimeout(() => { void cdp('Fetch.continueResponse', { requestId }); }, delayDragResponses ? 900 : 0);
      return;
    }
    if (!msg.id) return;
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.error) p.reject(Error(msg.error.message)); else p.resolve(msg.result);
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
  async function mouse(type, x, y, extra = {}) {
    return cdp('Input.dispatchMouseEvent', { type, x, y, ...extra });
  }
  async function key(key, code, modifiers = 0) {
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers });
  }
  await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: base + '/projects/cut?mode=animate' });
  await until(() => evaluate("!!document.querySelector('#timeline-drag-scene-boundary-scn_002')"), 'timeline');
  assert.equal(hashStudioProjectState(folder), initial, 'Opening must not write the project');
  async function point(selector) {
    return evaluate("(() => {const el=document.querySelector(" + JSON.stringify(selector)
      + ");if(!el)return null;el.scrollIntoView({block:'center',inline:'center'});const r=el.getBoundingClientRect();"
      + "const x=r.left+r.width/2,y=r.top+r.height/2;const hit=document.elementFromPoint(x,y);"
      + "return {x,y,hit:hit===el||el.contains(hit),width:r.width,track:el.parentElement.getBoundingClientRect().width};})()");
  }
  function getTarget(kind, sceneId, layerId) {
    const opened = loadProject(folder);
    assert.equal(opened.ok, true, JSON.stringify(opened.errors));
    const target = timelineDragTargets(opened.project).find((t) => t.kind === kind && t.sceneId === sceneId && t.layerId === layerId);
    assert.ok(target, kind);
    return { target, duration: Math.max(...opened.project.scenes.map((s) => s.cueTicks + s.timing.durationTicks)) };
  }
  async function drag(kind, sceneId, layerId, selector) {
    const { target, duration } = getTarget(kind, sceneId, layerId);
    const p = await point(selector);
    assert.ok(p?.hit, 'Pointer must reach ' + selector + ' ' + JSON.stringify(p));
    const dx = Math.max(8, Math.round(p.track / (duration / 600) * 0.75));
    const before = hashStudioProjectState(folder);
    await mouse('mouseMoved', p.x, p.y);
    await mouse('mousePressed', p.x, p.y, { button: 'left', clickCount: 1, modifiers: 1 });
    await mouse('mouseMoved', p.x + dx, p.y, { button: 'left', buttons: 1, modifiers: 1 });
    const label = await until(() => evaluate("document.querySelector('.timeline-drag-label')?.textContent"), 'drag label');
    await mouse('mouseReleased', p.x + dx, p.y, { button: 'left', clickCount: 1, modifiers: 1 });
    await until(() => hashStudioProjectState(folder) !== before, 'saved ' + kind);
    await until(() => evaluate("document.querySelector('#timeline-status')?.textContent === 'Timing saved.'"), 'save acknowledgement');
    const saved = getTarget(kind, sceneId, layerId).target;
    assert.notEqual(saved.value, target.value, kind);
    assert.equal(label, dragLabel(target, saved.value, saved.value), kind + ' label must match the saved value');
    console.log(kind + ' ' + label + ' (' + saved.value + ' ticks)');
  }
  await drag('scene-boundary', 'scn_002', undefined, '#timeline-drag-scene-boundary-scn_002');
  await drag('scene-end', 'scn_003', undefined, '#timeline-drag-scene-end-scn_003');
  await evaluate("document.querySelector('#timeline-scene-scn_002').click()");
  await until(() => evaluate("!!document.querySelector('#timeline-layer-lyr_a')"), 'selected scene layers');
  await drag('layer-start', 'scn_002', 'lyr_a', '#timeline-layer-lyr_a');
  await drag('layer-duration', 'scn_002', 'lyr_a', '#timeline-drag-layer-duration-lyr_a');
  const p = await point('#timeline-layer-lyr_a');
  const beforeCancel = hashStudioProjectState(folder);
  await mouse('mousePressed', p.x, p.y, { button: 'left', clickCount: 1 });
  await mouse('mouseMoved', p.x + 10, p.y, { button: 'left', buttons: 1 });
  await key('Escape', 'Escape');
  await mouse('mouseReleased', p.x + 10, p.y, { button: 'left', clickCount: 1 });
  await delay(300);
  assert.equal(hashStudioProjectState(folder), beforeCancel, 'Escape must not write');
  await mouse('mousePressed', p.x, p.y, { button: 'left', clickCount: 1 });
  await mouse('mouseMoved', p.x + 10, p.y, { button: 'left', buttons: 1 });
  await mouse('mouseMoved', p.x, p.y, { button: 'left', buttons: 1 });
  await mouse('mouseReleased', p.x, p.y, { button: 'left', clickCount: 1 });
  await delay(300);
  assert.equal(hashStudioProjectState(folder), beforeCancel, 'Returning to start must not write');
  for (const [kind, sceneId, layerId, selector] of [
    ['scene-boundary', 'scn_002', undefined, '#timeline-drag-scene-boundary-scn_002'],
    ['scene-end', 'scn_003', undefined, '#timeline-drag-scene-end-scn_003'],
    ['layer-start', 'scn_002', 'lyr_a', '#timeline-layer-lyr_a'],
    ['layer-duration', 'scn_002', 'lyr_a', '#timeline-drag-layer-duration-lyr_a'],
  ]) {
    if (kind === 'layer-start') {
      await evaluate("document.querySelector('#timeline-scene-scn_002').click()");
      await until(() => evaluate("document.querySelector('#timeline-scene-scn_002').getAttribute('aria-pressed') === 'true'"), 'selected scene');
    }
    const before = hashStudioProjectState(folder);
    const value = getTarget(kind, sceneId, layerId).target.value;
    await evaluate('document.querySelector(' + JSON.stringify(selector) + ').focus()');
    await key('ArrowRight', 'ArrowRight');
    await until(() => hashStudioProjectState(folder) !== before && getTarget(kind, sceneId, layerId).target.value === value + 20, 'keyboard save ' + kind);
    assert.equal(getTarget(kind, sceneId, layerId).target.value, value + 20, kind + ' keyboard frame');
    await delay(250);
  }
  const boundary = getTarget('scene-boundary', 'scn_002').target.value;
  const historyUrl = base + '/api/projects/cut/history';
  const historyBefore = await (await fetch(historyUrl)).json();
  delayDragResponses = true;
  await cdp('Fetch.enable', { patterns: [{ urlPattern: '*/timing/timeline-drag', requestStage: 'Response' }] });
  await evaluate("document.querySelector('#timeline-drag-scene-boundary-scn_002').focus()");
  await key('ArrowRight', 'ArrowRight');
  await until(() => pausedResponses === 1, 'delayed drag response');
  await key('ArrowRight', 'ArrowRight');
  await key('z', 'KeyZ', 2);
  await until(async () => {
    const history = await (await fetch(historyUrl)).json();
    return history.redoCount === 1 && history.undoCount === historyBefore.undoCount + 1
      && getTarget('scene-boundary', 'scn_002').target.value === boundary + 20;
  }, 'queued edits followed by Undo');
  await delay(1100);
  const aria = await evaluate("document.querySelector('#timeline-drag-scene-boundary-scn_002').getAttribute('aria-label')");
  assert.ok(aria.includes(formatMoment(boundary + 20)), 'Undo must not be overwritten by a delayed response: ' + aria);
  assert.equal(getTarget('scene-boundary', 'scn_002').target.value, boundary + 20);
  await cdp('Fetch.disable');
  delayDragResponses = false;
  console.log('Rapid keys and Undo remain ordered with delayed drag responses.');
  const savedLayerStart = getTarget('layer-start', 'scn_002', 'lyr_a').target.value;
  await cdp('Page.navigate', { url: base + '/projects/cut?mode=animate' });
  await until(() => evaluate("!!document.querySelector('#timeline-drag-scene-boundary-scn_002')"), 'reloaded timeline');
  assert.equal(getTarget('layer-start', 'scn_002', 'lyr_a').target.value, savedLayerStart);
  await cdp('Page.navigate', { url: base + '/projects/fresh?mode=animate' });
  await until(() => evaluate("!!document.querySelector('#timeline-drag-scene-boundary-scn_002')"), 'fresh timeline');
  const priorPaused = pausedResponses;
  delayDragResponses = true;
  await cdp('Fetch.enable', { patterns: [{ urlPattern: '*/timing/timeline-drag', requestStage: 'Response' }] });
  await evaluate("document.querySelector('#timeline-drag-scene-boundary-scn_002').focus()");
  await key('ArrowRight', 'ArrowRight');
  await until(() => pausedResponses > priorPaused, 'first delayed edit');
  await key('z', 'KeyZ', 2);
  await until(async () => {
    const history = await (await fetch(base + '/api/projects/fresh/history')).json();
    const opened = loadProject(join(projects, 'fresh'));
    return history.undoCount === 0 && history.redoCount === 1 && opened.ok && opened.project.scenes[1].cueTicks === 12000;
  }, 'Undo of the first pending edit');
  await delay(1000);
  const firstUndo = await evaluate("document.querySelector('#timeline-drag-scene-boundary-scn_002').getAttribute('aria-label')");
  assert.ok(firstUndo.includes(formatMoment(12000)), 'First Undo must show the restored time');
  await cdp('Fetch.disable');
  console.log('Escape, return-to-start, keyboard, first Undo and reload verified on synthetic projects.');
} finally {
  socket?.close();
  stop(browser);
  stop(server);
  rmSync(temp, { recursive: true, force: true });
}
