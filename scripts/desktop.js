#!/usr/bin/env node
// @ts-check
// Installs or removes the "Animation Studio" Windows desktop and Start menu shortcuts.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from '../src/studio/config.js';

const SHORTCUT = 'Animation Studio.lnk';
const OPEN_ARG = 'scripts/open.js';
const ICON_REL = join('studio', 'logo-icon.ico');

/** Single-quoted PowerShell string literal. */
const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;

/**
 * @param {string} command
 * @returns {string}
 */
function runPowerShell(command) {
  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
    { encoding: 'utf8' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const msg = (result.stderr || result.stdout || '').trim() || `PowerShell exited ${result.status}`;
    throw new Error(msg);
  }
  return (result.stdout || '').trim();
}

/**
 * Resolve Desktop and Start menu (Programs) folders. Overridable for tests.
 * @param {{
 *   desktopDir?: string,
 *   programsDir?: string,
 * }} [dirs]
 */
export function resolveShortcutDirs(dirs = {}) {
  if (dirs.desktopDir && dirs.programsDir) {
    return { desktopDir: dirs.desktopDir, programsDir: dirs.programsDir };
  }
  const out = runPowerShell(`
$ErrorActionPreference = 'Stop'
Write-Output ([Environment]::GetFolderPath('Desktop'))
Write-Output ([Environment]::GetFolderPath('Programs'))
`);
  const [desktopDir, programsDir] = out.split(/\r?\n/).filter(Boolean);
  if (!desktopDir || !programsDir) {
    throw new Error('Could not resolve Desktop and Start menu folders.');
  }
  return {
    desktopDir: dirs.desktopDir ?? desktopDir,
    programsDir: dirs.programsDir ?? programsDir,
  };
}

/**
 * @param {{
 *   root?: string,
 *   desktopDir?: string,
 *   programsDir?: string,
 *   nodePath?: string,
 * }} [opts]
 */
export function installWindows(opts = {}) {
  const root = opts.root ?? REPO_ROOT;
  const node = opts.nodePath ?? process.execPath;
  const icon = resolve(root, ICON_REL);
  if (!existsSync(icon)) {
    throw new Error(`Icon not found: ${icon}`);
  }
  const { desktopDir, programsDir } = resolveShortcutDirs(opts);
  // WindowStyle 7 = Minimized. Target is the node.exe found now; argument is relative to WorkingDirectory.
  const out = runPowerShell(`
$ErrorActionPreference = 'Stop'
$ws = New-Object -ComObject WScript.Shell
$dirs = @(${psQuote(desktopDir)}, ${psQuote(programsDir)})
foreach ($dir in $dirs) {
  if (-not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
  }
  $path = Join-Path $dir ${psQuote(SHORTCUT)}
  $sc = $ws.CreateShortcut($path)
  $sc.TargetPath = ${psQuote(node)}
  $sc.Arguments = ${psQuote(OPEN_ARG)}
  $sc.WorkingDirectory = ${psQuote(root)}
  $sc.WindowStyle = 7
  $sc.IconLocation = ${psQuote(icon)}
  $sc.Save()
  Write-Output $path
}
`);
  const installed = out.split(/\r?\n/).filter(Boolean);
  for (const line of installed) {
    console.log(`Installed ${line}`);
  }
  return installed;
}

/**
 * @param {{
 *   desktopDir?: string,
 *   programsDir?: string,
 * }} [opts]
 */
export function removeWindows(opts = {}) {
  const { desktopDir, programsDir } = resolveShortcutDirs(opts);
  const out = runPowerShell(`
$ErrorActionPreference = 'Stop'
$dirs = @(${psQuote(desktopDir)}, ${psQuote(programsDir)})
foreach ($dir in $dirs) {
  $path = Join-Path $dir ${psQuote(SHORTCUT)}
  if (Test-Path -LiteralPath $path) {
    Remove-Item -LiteralPath $path -Force
    Write-Output $path
  }
}
`);
  const removed = out.split(/\r?\n/).filter(Boolean);
  if (removed.length === 0) {
    console.log('No Animation Studio shortcuts found.');
    return removed;
  }
  for (const line of removed) {
    console.log(`Removed ${line}`);
  }
  return removed;
}

/**
 * @param {string} [action]
 * @param {{
 *   desktopDir?: string,
 *   programsDir?: string,
 *   root?: string,
 *   nodePath?: string,
 * }} [opts]
 * @returns {number}
 */
export function run(action = process.argv[2], opts = {}) {
  if (process.platform !== 'win32') {
    console.error('Desktop launchers are only supported on Windows.');
    return 1;
  }
  if (action === 'install') {
    installWindows(opts);
    return 0;
  }
  if (action === 'remove') {
    removeWindows(opts);
    return 0;
  }
  console.error('Usage: node scripts/desktop.js install|remove');
  return 1;
}

const isCli = process.argv[1] !== undefined
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  try {
    process.exitCode = run();
  } catch (err) {
    const error = /** @type {Error} */ (err);
    console.error(error.message || err);
    process.exitCode = 1;
  }
}
