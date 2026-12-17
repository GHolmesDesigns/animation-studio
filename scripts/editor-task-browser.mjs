// A disposable Chrome session controlled over the DevTools protocol.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { measureVisibility, observeAnimateCounts, rawCountPairs } from './editor-task-visibility.mjs';

export async function until(check, description, timeout = 15000) {
  const deadline = Date.now() + timeout;
  do {
    const result = await check();
    if (result) return result;
    await delay(75);
  } while (Date.now() < deadline);
  throw Error('Timed out waiting for ' + description);
}

export function stopBrowser(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
  } else child.kill('SIGTERM');
}

export async function openTaskBrowser(root, base) {
  const chrome = process.env.CHROME_PATH || [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ].find(existsSync);
  if (!chrome || !existsSync(chrome)) throw Error('Chrome is required. Set CHROME_PATH to its executable.');
  const profile = join(root, 'chrome-profile');
  const child = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
    '--disable-extensions', '--disable-sync', '--disable-default-apps', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let launchError;
  child.on('error', (error) => { launchError = error; });
  let socket;
  try {
    const activePort = join(profile, 'DevToolsActivePort');
    await until(() => {
      if (launchError) throw launchError;
      if (child.exitCode !== null) throw Error('Chrome exited during startup: ' + child.exitCode);
      return existsSync(activePort);
    }, 'Chrome debugging port');
    const port = readFileSync(activePort, 'utf8').split(/\r?\n/)[0];
    const target = await (await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' })).json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let id = 0;
    const pending = new Map(), blocked = [];
    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const next = ++id;
        pending.set(next, { resolve, reject });
        socket.send(JSON.stringify({ id: next, method, params }));
      });
    }
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.method === 'Fetch.requestPaused') {
        const { requestId, request } = message.params;
        let local = false;
        try { local = new URL(request.url).origin === base; } catch {}
        if (!local) blocked.push(request.url);
        void send(local ? 'Fetch.continueRequest' : 'Fetch.failRequest',
          local ? { requestId } : { requestId, errorReason: 'BlockedByClient' }).catch((error) => {
          // A navigation or a newer selection can cancel an intercepted request.
          if (!String(error.message).includes('Invalid InterceptionId')) throw error;
        });
      }
      if (!message.id || !pending.has(message.id)) return;
      const request = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) request.reject(Error(message.error.message)); else request.resolve(message.result);
    };
    async function evaluate(expression) {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    }
    await send('Page.enable');
    await send('Fetch.enable', { patterns: [{ urlPattern: 'http://*' }, { urlPattern: 'https://*' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source:
      'window.measureTaskVisibility = (selector) => { const el = document.querySelector(selector); return el ? (' +
      measureVisibility.toString() + ')(el, {width: innerWidth, height: innerHeight}, getComputedStyle) : null; };' +
      'const rawCountPairs = ' + rawCountPairs.toString() + '; (' + observeAnimateCounts.toString() + ')();'
    });
    const version = await send('Browser.getVersion');
    return { send, evaluate, blocked, browser: version.product,
      navigate: (url) => send('Page.navigate', { url }),
      close() { socket.close(); stopBrowser(child); } };
  } catch (error) {
    socket?.close(); stopBrowser(child); throw error;
  }
}
