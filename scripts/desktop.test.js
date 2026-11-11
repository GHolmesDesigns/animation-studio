import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installWindows, removeWindows } from './desktop.js';
import { REPO_ROOT } from '../src/studio/config.js';

const SHORTCUT = 'Animation Studio.lnk';
const winOnly = process.platform !== 'win32' ? 'Windows-only desktop shortcuts' : false;

/** Scratch Desktop and Start menu folders for install/remove tests. */
function tempDirs() {
  const root = mkdtempSync(join(tmpdir(), 'as-desktop-'));
  const desktopDir = join(root, 'Desktop');
  const programsDir = join(root, 'Programs');
  mkdirSync(desktopDir);
  mkdirSync(programsDir);
  return { root, desktopDir, programsDir };
}

test('install writes one Animation Studio shortcut on the Desktop and in the Start menu', { skip: winOnly }, () => {
  const { root, desktopDir, programsDir } = tempDirs();
  try {
    const installed = installWindows({ desktopDir, programsDir, root: REPO_ROOT });
    assert.equal(installed.length, 2);
    assert.ok(existsSync(join(desktopDir, SHORTCUT)));
    assert.ok(existsSync(join(programsDir, SHORTCUT)));
    assert.deepEqual(readdirSync(desktopDir), [SHORTCUT]);
    assert.deepEqual(readdirSync(programsDir), [SHORTCUT]);

    const iconPath = join(REPO_ROOT, 'studio', 'logo-icon.ico');
    const ps = `
$ErrorActionPreference = 'Stop'
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut(${JSON.stringify(join(desktopDir, SHORTCUT))})
Write-Output $sc.Arguments
Write-Output $sc.WorkingDirectory
Write-Output $sc.IconLocation
Write-Output $sc.WindowStyle
`;
    const out = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr);
    const [args, cwd, iconLocation, windowStyle] = out.stdout.trim().split(/\r?\n/);
    assert.equal(args, 'scripts/open.js');
    assert.equal(cwd.toLowerCase(), REPO_ROOT.toLowerCase());
    assert.ok(iconLocation.toLowerCase().startsWith(iconPath.toLowerCase()));
    assert.equal(windowStyle, '7');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('install twice leaves one shortcut of each and does not fail', { skip: winOnly }, () => {
  const { root, desktopDir, programsDir } = tempDirs();
  try {
    installWindows({ desktopDir, programsDir, root: REPO_ROOT });
    installWindows({ desktopDir, programsDir, root: REPO_ROOT });
    assert.deepEqual(readdirSync(desktopDir), [SHORTCUT]);
    assert.deepEqual(readdirSync(programsDir), [SHORTCUT]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('remove deletes both shortcuts and nothing else', { skip: winOnly }, () => {
  const { root, desktopDir, programsDir } = tempDirs();
  try {
    writeFileSync(join(desktopDir, 'keep.txt'), 'x');
    writeFileSync(join(programsDir, 'other.lnk'), 'x');
    installWindows({ desktopDir, programsDir, root: REPO_ROOT });
    const removed = removeWindows({ desktopDir, programsDir });
    assert.equal(removed.length, 2);
    assert.ok(!existsSync(join(desktopDir, SHORTCUT)));
    assert.ok(!existsSync(join(programsDir, SHORTCUT)));
    assert.deepEqual(readdirSync(desktopDir), ['keep.txt']);
    assert.deepEqual(readdirSync(programsDir), ['other.lnk']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('remove with nothing installed does not fail', { skip: winOnly }, () => {
  const { root, desktopDir, programsDir } = tempDirs();
  try {
    const removed = removeWindows({ desktopDir, programsDir });
    assert.deepEqual(removed, []);
    assert.deepEqual(readdirSync(desktopDir), []);
    assert.deepEqual(readdirSync(programsDir), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
