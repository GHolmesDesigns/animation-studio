#!/usr/bin/env node
// Set an object's reveal mode (draw, wipe, fade, or pop) and print each
// object's mode and timing before and after. A refused change leaves the
// project unsaved.
//
// Usage:
//   node scripts/set-object-reveal.mjs <project-folder> --scene <id> --object <layerId>
//     --mode <draw|wipe|fade|pop> [--direction <left-to-right|right-to-left|top-down|bottom-up>]
//     [--duration-frames <n>] [--dry-run]
import { parseArgs } from 'node:util';
import { TICKS_PER_FRAME } from '../src/scene/timeline.js';
import { ProjectSession } from '../src/project/session.js';
import { defaultObjectReveal } from '../src/project/reveal.js';

const USAGE = 'Usage: node scripts/set-object-reveal.mjs <project-folder> --scene <id> --object <layerId> --mode <draw|wipe|fade|pop> [--direction <dir>] [--duration-frames <n>] [--dry-run]';

const { values, positionals } = parseArgs({
  options: {
    scene: { type: 'string' },
    object: { type: 'string' },
    mode: { type: 'string' },
    direction: { type: 'string' },
    'duration-frames': { type: 'string' },
    'dry-run': { type: 'boolean' },
  },
  allowPositionals: true,
});

if (positionals.length !== 1 || !values.scene || !values.object || !values.mode) {
  console.error(USAGE);
  process.exit(2);
}

const mode = values.mode;
if (mode !== 'draw' && mode !== 'wipe' && mode !== 'fade' && mode !== 'pop') {
  console.error('--mode must be draw, wipe, fade, or pop.');
  process.exit(2);
}

/** @param {string | undefined} text @param {string} flag */
function framesOf(text, flag) {
  if (text === undefined) return undefined;
  if (!/^[0-9]+$/.test(text)) {
    console.error(`${flag} must be a whole number of frames.`);
    process.exit(2);
  }
  return Number(text);
}

const durationFrames = framesOf(values['duration-frames'], '--duration-frames');
const [folder] = positionals;
const session = new ProjectSession();
const opened = session.open(folder);
if (!opened.ok) fail('Could not open the project:', opened.errors);

const sceneId = /** @type {string} */ (values.scene);
const layerId = /** @type {string} */ (values.object);
if (!session.project?.scenes.some((entry) => entry.scene.id === sceneId)) {
  console.error(`This project has no scene "${sceneId}".`);
  process.exit(1);
}

console.log(report(session.project, sceneId, 'before'));
/** @type {{ mode: 'draw'|'wipe'|'fade'|'pop', direction?: import('../src/project/reveal.js').WipeDirection | null, durationTicks?: number }} */
const reveal = { mode };
if (values.direction !== undefined) {
  reveal.direction = /** @type {import('../src/project/reveal.js').WipeDirection} */ (values.direction);
}
if (durationFrames !== undefined) {
  reveal.durationTicks = durationFrames * TICKS_PER_FRAME;
}
const result = session.setObjectReveal(sceneId, layerId, reveal);
if (!result.ok) {
  console.log('after: unchanged');
  fail('Refused:', result.errors);
}

console.log(report(session.project, sceneId, 'after'));
if (values['dry-run']) {
  console.log('Dry run: the project folder was not saved.');
} else {
  const saved = session.save(folder);
  if (!saved.ok) fail('Could not save the project:', saved.errors);
  console.log(`Saved ${folder}`);
}

/**
 * @param {import('../src/project/io.js').Project} project
 * @param {string} sceneId
 * @param {string} label
 */
function report(project, sceneId, label) {
  const entry = project.scenes.find((scene) => scene.scene.id === sceneId);
  if (!entry) return `${label}: scene "${sceneId}" is not in this project.`;
  const lines = [`${entry.scene.name} (${sceneId}) ${label}`];
  const cues = entry.objectCues.slice().sort((a, b) => a.cueTicks - b.cueTicks || a.layerId.localeCompare(b.layerId));
  for (const cue of cues) {
    const reveal = cue.reveal ?? defaultObjectReveal();
    const dir = reveal.direction ? ` ${reveal.direction}` : '';
    const frames = reveal.durationTicks / TICKS_PER_FRAME;
    const stored = cue.drawDurationTicks === null || cue.drawDurationTicks === undefined
      ? 'unset'
      : `${cue.drawDurationTicks / TICKS_PER_FRAME} frames`;
    lines.push(
      `  ${cue.layerId}  mode ${reveal.mode}${dir}  reveal ${frames} frames (${reveal.durationTicks} ticks)  drawDuration ${stored}  cue ${cue.cueTicks / TICKS_PER_FRAME} frames`,
    );
  }
  return lines.join('\n');
}

/**
 * @param {string} heading
 * @param {ReadonlyArray<{ code: string, message: string }>} errors
 */
function fail(heading, errors) {
  console.error(heading);
  for (const error of errors) console.error(`  [${error.code}] ${error.message}`);
  process.exit(1);
}
