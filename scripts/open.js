#!/usr/bin/env node
// @ts-check
// Opens the studio in the default browser. Starts scripts/serve.js when nothing answers.
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { DEFAULT_PORT, REPO_ROOT } from '../src/studio/config.js';

const WAIT_MS = 10_000;
const POLL_MS = 200;
const APP_NAME = 'Animation Studio';

/** What is answering on the port: the studio, something else, or nothing. */
export async function probe(port) {
  let res;
  try {
    res = await fetch(`http://127.0.0.1:${port}/api/status`, { signal: AbortSignal.timeout(1000) });
  } catch {
    return 'none';
  }
  try {
    const body = await res.json();
    return body?.app === 'animation-studio' ? 'studio' : 'other';
  } catch {
    return 'other';
  }
}

/** Starts scripts/serve.js detached, with no window and its output discarded. */
export function spawnServer() {
  const child = spawn(process.execPath, ['scripts/serve.js'], {
    cwd: REPO_ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
  return child;
}

/** Opens the URL in the default browser (`start` on Windows, `open` on macOS). */
export function openBrowser(url) {
  const child = process.platform === 'win32'
    ? spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true })
    : spawn('open', [url], { detached: true, stdio: 'ignore' });
  child.unref();
}

/**
 * Shows a message on the console, and as a Windows message box when there is no terminal,
 * so someone who started this from an icon still sees it.
 */
export function alertUser(message) {
  console.error(message);
  if (process.stdout.isTTY) return;
  if (process.platform === 'win32') {
    const escaped = message.replace(/'/g, "''");
    spawn('powershell', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
      `Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('${escaped}', '${APP_NAME}')`,
    ], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Ensures the studio server is up, then opens the page. Inject probe / spawn / open / notify for tests.
 * @returns {'opened'|'refused'|'timeout'}
 */
export async function run({
  port = Number(process.env.PORT) || DEFAULT_PORT,
  probePort = probe,
  startServer = spawnServer,
  openPage = openBrowser,
  notify = alertUser,
  waitMs = WAIT_MS,
  pollMs = POLL_MS,
} = {}) {
  const url = `http://localhost:${port}/`;
  let state = await probePort(port);

  if (state === 'other') {
    notify(`Port ${port} is in use by another program. Set PORT to change it.`);
    return 'refused';
  }

  if (state === 'none') {
    startServer();
    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline) {
      await sleep(pollMs);
      state = await probePort(port);
      if (state === 'studio') break;
      if (state === 'other') {
        notify(`Port ${port} is in use by another program. Set PORT to change it.`);
        return 'refused';
      }
    }
    if (state !== 'studio') {
      notify('The studio server did not start. Run npm run serve to see the error.');
      return 'timeout';
    }
  }

  openPage(url);
  return 'opened';
}

const isCli = process.argv[1] !== undefined
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  const result = await run();
  if (result !== 'opened') process.exitCode = 1;
}
