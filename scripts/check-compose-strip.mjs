// Synthetic Chrome verification for the Compose workspace.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { FRAME_SIZES } from '../src/scene/frame-sizes.js';
import { importPreparedScene } from '../src/scene/import-prepared-scene.js';
import { SUPPORTED_SCHEMA_VERSION } from '../src/scene/handoff-schema.js';
import { encodePng } from '../src/scene/testing/png-encode.js';
import { writeSyntheticHand } from '../src/scene/testing/hand-fixture.js';
import { ProjectSession, remasterScene } from '../src/project/index.js';

const root = resolve('.');
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
assert.ok(existsSync(chrome), 'Set CHROME_PATH to Chrome.');
const temp = mkdtempSync(join(tmpdir(), 'compose-strip-'));
const projects = join(temp, 'projects');
const shots = join(root, 'docs', 'design', 'reviews');
const names = ['Opening', 'Outline', 'Example', 'Details', 'Summary', 'Closing', 'Notes', 'End card'];
let server, browser, socket;
async function until(check, what) {
  for (let i = 0; i < 600; i++) {
    try { const value = await check(); if (value) return value; } catch {}
    await delay(100);
  }
  throw Error('Timed out: ' + what);
}
async function freePort() {
  const listener = createServer();
  await new Promise((ok, fail) => listener.once('error', fail).listen(0, '127.0.0.1', ok));
  const port = listener.address().port;
  await new Promise((ok) => listener.close(ok));
  return port;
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
function syntheticScene(size, directory) {
  mkdirSync(join(directory, 'layers'), { recursive: true });
  const { width, height } = size;
  const white = new Uint8Array(width * height * 4).fill(255);
  writeFileSync(join(directory, 'reference.png'), encodePng(white, width, height));
  const layers = [];
  const paths = [];
  const specs = [
    { id: 'lyr_frame', name: 'Title frame', x: .18, y: .18, w: .64, h: .64, color: [235, 230, 255], shape: 0 },
    { id: 'lyr_symbol', name: 'Play symbol', x: .36, y: .31, w: .28, h: .38, color: [108, 59, 255], shape: 1 },
    { id: 'lyr_accent', name: 'Accent', x: .72, y: .70, w: .09, h: .12, color: [20, 24, 32], shape: 2 },
  ];
  for (const spec of specs) {
    const x = Math.floor(width * spec.x), y = Math.floor(height * spec.y);
    const w = Math.floor(width * spec.w), h = Math.floor(height * spec.h);
    const pixels = new Uint8Array(w * h * 4);
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const inside = spec.shape === 0 || (spec.shape === 1 && Math.abs(py / h - .5) <= (1 - px / w) * .5)
        || (spec.shape === 2 && Math.hypot(px / w - .5, py / h - .5) <= .5);
      if (inside) pixels.set([...spec.color, 255], (py * w + px) * 4);
    }
    const file = 'layers/' + spec.id + '.png';
    writeFileSync(join(directory, file), encodePng(pixels, w, h));
    layers.push({ id: spec.id, name: spec.name, file, bounds: { x, y, width: w, height: h } });
    paths.push({ id: 'pth_' + spec.id, layerId: spec.id, type: 'polyline', pass: 'ink',
      colorRole: 'ink.primary', points: [[x + 1, y + 1], [x + 80, y + 1]] });
  }
  writeFileSync(join(directory, 'handoff.json'), JSON.stringify({
    schemaVersion: SUPPORTED_SCHEMA_VERSION, sceneId: 'scn_template', name: 'Synthetic art', canvas: size,
    colorRoles: { 'ink.primary': '#141820' }, reference: { file: 'reference.png' }, layers, paths,
    drawOrder: paths.map((path) => path.id),
  }));
  const imported = importPreparedScene(directory);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  return imported.scene;
}
try {
  mkdirSync(projects);
  mkdirSync(shots, { recursive: true });
  for (const [index, frameSize] of FRAME_SIZES.entries()) {
    if (process.argv.includes('--reorder-only') && index > 0) break;
    const size = { width: frameSize.width, height: frameSize.height };
    const scene = syntheticScene(size, join(temp, 'art-' + index));
    const count = index % 2 ? 8 : 6;
    const session = new ProjectSession();
    const entries = names.slice(0, count).map((name, i) => ({
      scene: remasterScene(scene, 'scn_' + String(i + 1).padStart(3, '0'), name),
      cueTicks: i * 4200, holdTicks: 3600,
    }));
    assert.equal(session.create('compose' + index, 'Synthetic lesson', entries, { size }).ok, true);
    const duration = session.project.scenes[0].timing.durationTicks;
    entries.forEach((entry, i) => { entry.cueTicks = i * duration; });
    assert.equal(session.create('compose' + index, 'Synthetic lesson', entries, { size }).ok, true);
    for (let i = 1; i < count; i++) {
      const delta = Math.round(size.width * (i % 2 ? -.09 : .09));
      assert.equal(session.setLayerTranslate(entries[i].scene.id, 'lyr_symbol', delta, 0).ok, true);
    }
    assert.equal(session.save(join(projects, 'compose' + index)).ok, true);
  }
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
  await until(async () => (await fetch(base)).ok, 'Studio server');
  const profile = join(temp, 'chrome');
  browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const activePort = join(profile, 'DevToolsActivePort');
  await until(() => existsSync(activePort), 'Chrome debugging port');
  const debug = readFileSync(activePort, 'utf8').split(/\r?\n/)[0];
  const target = await (await fetch('http://127.0.0.1:' + debug + '/json/new?about:blank', { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
  let id = 0;
  const pending = new Map();
  const writes = [];
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.method === 'Network.requestWillBeSent' && !['GET', 'HEAD'].includes(msg.params.request.method)) {
      writes.push(msg.params.request.url);
    }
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
  async function screenshot(name) {
    const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    writeFileSync(join(shots, name), Buffer.from(shot.data, 'base64'));
  }
  await cdp('Page.enable');
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    (() => {
      const fetchOriginal = window.fetch.bind(window);
      window.fetch = async (...args) => {
        const url = new URL(String(args[0]), location.href);
        const hold = window.holdHistoryPreview && url.pathname.endsWith('/preview') && !url.searchParams.has('scene');
        if (hold) window.holdHistoryPreview = false;
        const response = await fetchOriginal(...args);
        if (hold) {
          window.historyPreviewHeld = true;
          await new Promise(resolve => { window.releaseHistoryPreview = resolve; });
        }
        return response;
      };
    })();
  ` });
  await cdp('Network.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  if (!process.argv.includes('--reorder-only')) {
  await cdp('Page.navigate', { url: pathToFileURL(join(root, 'docs', 'design', 'ui', 'compose.html')).href });
  await until(() => evaluate("document.readyState === 'complete' && !!document.querySelector('.editor')"), 'reference');
  await screenshot('compose-reference-1440x900.png');
  for (const [index, size] of FRAME_SIZES.entries()) {
    const count = index % 2 ? 8 : 6;
    await cdp('Page.navigate', { url: base + '/projects/compose' + index + '?mode=compose' });
    await until(() => evaluate("document.querySelectorAll('.compose-scene-thumbnail').length === " + count), 'scene strip');
    await until(() => evaluate("Array.from(document.querySelectorAll('.compose-scene-thumbnail,.compose-layer-thumbnail')).every(i => i.complete && i.naturalWidth > 0) && document.querySelector('#compose-preview-frame').naturalWidth > 0"), 'pictures');
    const measure = await evaluate("(() => { const box = s => {const r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height]};return {dock:box('#compose-dock'),canvas:box('#compose-preview-frame'),inspector:box('#compose-facts'),strip:box('.compose-scenes-pane'),page:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],viewport:[innerWidth,innerHeight]}})()");
    assert.deepEqual(measure.page, measure.viewport, 'Page must not scroll');
    for (const part of ['dock','canvas','inspector','strip']) {
      const [x,y,w,h] = measure[part];
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1441 && y + h <= 901, part + ' must be visible');
    }
    // Previous Compose used a 640 px stage with 12 px padding and 644 px maximum image height.
    const ratio = size.width / size.height;
    const oldStage = Math.min(640, 644 * ratio + 26);
    const oldWidth = oldStage - 26;
    const oldHeight = oldWidth / ratio;
    assert.ok(measure.canvas[2] + 1 >= oldWidth && measure.canvas[3] + 1 >= oldHeight,
      'Canvas smaller than previous layout: ' + JSON.stringify({ measure, oldWidth, oldHeight }));
    assert.deepEqual(writes, [], 'Opening and viewing must not write');
    assert.equal(fingerprint(projects), before);
    await screenshot('compose-' + size.width + 'x' + size.height + '-1440x900.png');
    console.log(size.width + 'x' + size.height + ': ' + count + ' scenes, canvas ' +
      measure.canvas.slice(2).map(Math.round).join('x') + ' versus ' +
      [oldWidth, oldHeight].map(Math.round).join('x') + ', page ' + measure.page.join('x'));
  }
  console.log('Five reference comparisons captured. Opening and selecting wrote no project data.');
  }

  await cdp('Page.navigate', { url: base + '/projects/compose0?mode=compose' });
  await until(() => evaluate("document.querySelectorAll('.compose-scene-button').length === 6 && document.querySelector('#compose-preview-frame').naturalWidth > 0"), 'reorder project');
  const documentPath = join(projects, 'compose0', 'project.json');
  const original = readFileSync(documentPath);
  const order = () => JSON.parse(readFileSync(documentPath, 'utf8')).scenes.map((scene) => scene.id).join(',');
  const initial = 'scn_001,scn_002,scn_003,scn_004,scn_005,scn_006';
  const moved = 'scn_002,scn_001,scn_003,scn_004,scn_005,scn_006';
  assert.equal(order(), initial);
  await evaluate("document.querySelector('.compose-scene-menu summary').focus()");
  async function key(key, code, value) {
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code, text: '\r', unmodifiedText: '\r', windowsVirtualKeyCode: value });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: value });
  }
  await key('Enter', 'Enter', 13);
  await evaluate("Array.from(document.querySelectorAll('.compose-scene-menu button')).find(b => b.textContent === 'Move later').focus()");
  await key('Enter', 'Enter', 13);
  await until(() => order() === moved, 'keyboard menu reorder saved');
  await until(() => evaluate("!document.querySelector('#compose-sequence-notice').hidden"), 'scene sequence notice after reorder');
  await until(() => evaluate("!document.querySelector('#history-undo').disabled"), 'undo available');
  await evaluate("document.querySelector('#history-undo').click()");
  await until(() => order() === initial, 'one undo after menu reorder');
  await until(() => evaluate("document.querySelector('.compose-scene-item')?.dataset.sceneId === 'scn_001' && !document.querySelector('#history-redo').disabled && !document.querySelector('#history-redo').textContent.includes('…')"), 'restored UI after undo');
  await delay(250);
  const [source, dragTarget] = await evaluate("Array.from(document.querySelectorAll('.compose-scene-item')).slice(0,2).map(e => {const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})");
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...source });
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...source, button: 'left', clickCount: 1 });
  for (let i = 1; i <= 8; i++) {
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: source.x + (dragTarget.x - source.x) * i / 8,
      y: source.y + (dragTarget.y - source.y) * i / 8, button: 'left', buttons: 1 });
  }
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...dragTarget, button: 'left', clickCount: 1 });
  await until(() => order() === moved, 'pointer drag reorder saved');
  await until(() => evaluate("!document.querySelector('#history-undo').disabled"), 'undo after drag');
  await evaluate("window.holdHistoryPreview = true; document.querySelector('#history-undo').click()");
  await until(() => order() === initial, 'one undo after drag');
  assert.deepEqual(readFileSync(documentPath), original, 'Undo restores the saved document');
  await until(() => evaluate("window.historyPreviewHeld === true"), 'undo preview held');
  await evaluate(`document.querySelector('button[aria-label="Select layer Play symbol"]').click(); document.querySelector('button[aria-label="Hide Play symbol"]').click()`);
  const manifest = join(projects, 'compose0', 'scenes', 'scn_001', 'handoff.json');
  await until(() => JSON.parse(readFileSync(manifest, 'utf8')).layers.find(layer => layer.id === 'lyr_symbol')?.hidden === true, 'hide saved during undo preview');
  await evaluate("window.releaseHistoryPreview()");
  await until(() => evaluate("document.querySelector('#history-undo').textContent === 'Undo Hide layer Play symbol' && !document.querySelector('#history-undo').disabled"), 'undo reflects the saved hide');
  const history = await (await fetch(base + '/api/projects/compose0/history')).json();
  assert.equal(history.undoLabel, 'Hide layer Play symbol');
  assert.equal(history.redoLabel, null);
  async function clickPointer(selector) {
    const point = await evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      const rect = node.getBoundingClientRect(), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { x, y, hit: node.contains(hit), covering: hit?.tagName + '#' + hit?.id };
    })()`);
    assert.equal(point.hit, true, selector + ' is covered by ' + point.covering);
    const { x, y } = point;
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  const beforeDelete = readFileSync(documentPath);
  await clickPointer('.compose-scene-menu summary');
  const sceneMenuHits = await evaluate(`Array.from(document.querySelectorAll('.compose-scene-menu button:not(:disabled)')).map(button => {
    const r = button.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { name: button.textContent, hit: button.contains(hit) };
  })`);
  assert.ok(sceneMenuHits.every(item => item.hit), 'Every enabled scene action must be clickable: ' + JSON.stringify(sceneMenuHits));
  await clickPointer('.compose-scene-menu .compose-menu-action:nth-child(5)');
  await until(() => evaluate("document.querySelector('#compose-scene-delete-dialog')?.open === true"), 'delete dialog');
  await clickPointer('#compose-scene-delete-cancel');
  assert.deepEqual(readFileSync(documentPath), beforeDelete, 'Cancel leaves the project unchanged');
  if (!await evaluate("document.querySelector('.compose-scene-menu').open")) await clickPointer('.compose-scene-menu summary');
  await clickPointer('.compose-scene-menu .compose-menu-action:nth-child(5)');
  await clickPointer('#compose-scene-delete-confirm');
  await until(() => !order().includes('scn_001'), 'delete saved');
  await until(() => evaluate("!document.querySelector('#history-undo').disabled"), 'undo delete available');
  await evaluate("document.querySelector('#history-undo').click()");
  await until(() => order() === initial, 'undo delete');
  assert.deepEqual(readFileSync(documentPath), beforeDelete, 'Undo restores the deleted scene');
  console.log('Keyboard menu, Chrome drag, history refresh, and pointer deletion with cancel and Undo passed.');

} finally {
  socket?.close();
  stop(browser);
  stop(server);
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
}
