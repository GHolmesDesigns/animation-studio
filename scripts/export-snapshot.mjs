#!/usr/bin/env node
// Export a narrated MP4 from a frozen renders/<id>/ snapshot folder.
import { resolve } from 'node:path';
import { exportSnapshotDirectory } from '../src/project/export-mp4.js';

const args = process.argv.slice(2);
if (args.length < 1 || args.includes('--help')) {
  console.log('Usage: node scripts/export-snapshot.mjs <snapshot-folder> [--out file.mp4]');
  process.exit(args.includes('--help') ? 0 : 1);
}

const snapshotDir = resolve(args[0]);
const outIdx = args.indexOf('--out');
const out = outIdx >= 0 ? resolve(args[outIdx + 1]) : resolve(snapshotDir, 'export.mp4');

const result = await exportSnapshotDirectory(snapshotDir, out);
if (!result.ok) {
  console.error('Export failed:');
  for (const error of result.errors) {
    console.error(`- [${error.code}] ${error.path || '/'} ${error.message}`);
  }
  process.exit(1);
}

console.log(JSON.stringify({
  path: result.artifact.path,
  width: result.artifact.width,
  height: result.artifact.height,
  fps: result.artifact.fps,
  frameCount: result.artifact.frameCount,
  videoCodec: result.artifact.videoCodec,
  audioCodec: result.artifact.audioCodec,
  durationSec: result.artifact.durationSec,
  sha256: result.artifact.sha256,
}, null, 2));
