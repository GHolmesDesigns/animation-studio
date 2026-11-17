#!/usr/bin/env node
// Set one object's draw duration, or fit a scene into a window, and print each
// object's duration before and after. A refused change leaves the project unsaved.
//
// Usage:
//   node scripts/fit-draw-duration.mjs <project-folder> --scene <id> --window-frames <n> [--fit paced|compressed] [--dry-run]
//   node scripts/fit-draw-duration.mjs <project-folder> --scene <id> --object <layerId> --duration-frames <n> [--dry-run]
//
// The window is the scene-relative time the objects share. Omit --window-frames
// only when the project has a following scene cue: the gap before that cue,
// minus this scene's end hold, is the window. Scene fits default to paced
// (readable pace, then hold); pass --fit compressed for the whole-window pack.
//
// When a drawn object's word arrives while the pen is still drawing earlier
// objects, it starts when the pen is free (decision 0042). Each object that
// starts after its word is printed on a "Late start:" line with the word, the
// start, the wait in ticks, seconds and frames, and the object that held the pen.
// A wait longer than the 15-frame word gate is marked OVER.
import { parseArgs } from 'node:util';
import { objectPathIds } from '../src/scene/stroke-edit.js';
import { TICKS_PER_FRAME, TICKS_PER_SECOND } from '../src/scene/timeline.js';
import { ProjectSession } from '../src/project/session.js';
import { liftAndJumpMetrics } from '../src/motion-report/timeline-metrics.js';
import { OBJECT_START_GATE_FRAMES } from '../src/motion-report/targets.js';
import { timelineFromAuthored } from '../src/project/timing.js';

const USAGE = 'Usage: node scripts/fit-draw-duration.mjs <project-folder> --scene <id> [--window-frames <n> [--fit paced|compressed] | --object <layerId> --duration-frames <n>] [--dry-run]';

const { values, positionals } = parseArgs({
  options: {
    scene: { type: 'string' },
    'window-frames': { type: 'string' },
    object: { type: 'string' },
    'duration-frames': { type: 'string' },
    fit: { type: 'string' },
    'dry-run': { type: 'boolean' },
  },
  allowPositionals: true,
});

if (positionals.length !== 1 || !values.scene) {
  console.error(USAGE);
  process.exit(2);
}

const hasWindow = values['window-frames'] !== undefined;
const hasObject = values.object !== undefined || values['duration-frames'] !== undefined;
if (hasWindow && hasObject) {
  console.error(USAGE);
  process.exit(2);
}
if (hasObject && (values.object === undefined || values['duration-frames'] === undefined)) {
  console.error(USAGE);
  process.exit(2);
}

const fitMode = values.fit ?? 'paced';
if (fitMode !== 'paced' && fitMode !== 'compressed') {
  console.error('--fit must be paced or compressed.');
  process.exit(2);
}
if (hasObject && values.fit !== undefined) {
  console.error('--fit applies only to a scene window fit.');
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

const windowFrames = framesOf(values['window-frames'], '--window-frames');
const durationFrames = framesOf(values['duration-frames'], '--duration-frames');
const [folder] = positionals;

const session = new ProjectSession();
const opened = session.open(folder);
if (!opened.ok) fail('Could not open the project:', opened.errors);

const sceneId = /** @type {string} */ (values.scene);
if (!session.project?.scenes.some((entry) => entry.scene.id === sceneId)) {
  console.error(`This project has no scene "${sceneId}".`);
  process.exit(1);
}

console.log(report(session.project, sceneId, 'before'));
const result = hasObject
  ? session.setObjectDrawDuration(
    sceneId,
    /** @type {string} */ (values.object),
    /** @type {number} */ (durationFrames) * TICKS_PER_FRAME,
  )
  : session.fitSceneDrawWindow(
    sceneId,
    hasWindow ? /** @type {number} */ (windowFrames) * TICKS_PER_FRAME : undefined,
    { mode: /** @type {'paced' | 'compressed'} */ (fitMode) },
  );

if (!result.ok) {
  console.log('after: unchanged');
  fail('Refused:', result.errors);
}

console.log(report(session.project, sceneId, 'after'));
if (!hasObject && result.pauses && result.pauses.length > 0) {
  for (const pause of result.pauses) {
    console.log(`Pause before ${pause.layerId}: ${pause.pauseSeconds.toFixed(2)} s (${pause.pauseTicks} ticks)`);
  }
}
if (!hasObject && result.coStarts) {
  for (const group of result.coStarts) {
    const members = group.objects
      .map((object) => `${object.layerId} (${object.mode}) starts at ${object.startTicks} ticks, ${object.delayTicks} after the word`)
      .join('; ');
    console.log(`Same-word start: word ${group.wordIndex} "${group.word}" at ${group.startTicks} ticks: ${members}`);
  }
}
if (!hasObject && result.waits) {
  for (const wait of result.waits) {
    const over = wait.waitFrames > OBJECT_START_GATE_FRAMES
      ? ` -- OVER the ${OBJECT_START_GATE_FRAMES}-frame word gate`
      : '';
    console.log(`Late start: ${wait.layerId} on word ${wait.wordIndex} "${wait.word}" (${wait.wordStartTicks} ticks): starts at ${wait.startTicks} ticks, ${wait.waitTicks} ticks = ${wait.waitSeconds.toFixed(2)} s = ${wait.waitFrames.toFixed(1)} frames late, pen held by ${wait.heldBy}${over}`);
  }
}
if (!hasObject && result.durationFits) {
  for (const fit of result.durationFits) {
    console.log(`Shortened ${fit.layerId} (${fit.mode}) from ${fit.fromDurationTicks} to ${fit.toDurationTicks} ticks: word ${fit.wordIndex} at ${fit.startTicks} ticks ran ${fit.overrunTicks} ticks past the ${fit.windowTicks}-tick window`);
  }
}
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
  const byPath = new Map(entry.scene.paths.map((path) => [path.id, path]));
  const cues = entry.objectCues.slice().sort((a, b) => a.cueTicks - b.cueTicks || a.layerId.localeCompare(b.layerId));

  const built = timelineFromAuthored(entry.scene, entry.timing);
  let drawingTicks = 0;
  let holdTicks = entry.holdTicks;
  let peakPenSpeed = 0;
  let liftCount = 0;
  if (built.ok) {
    const strokes = built.timeline.strokes;
    if (strokes.length > 0) {
      const first = Math.min(...strokes.map((s) => s.startTicks));
      const last = Math.max(...strokes.map((s) => s.endTicks));
      drawingTicks = last - first;
      const drawnPad = Math.ceil(last / TICKS_PER_FRAME) * TICKS_PER_FRAME;
      holdTicks = Math.max(0, built.timeline.durationTicks - drawnPad);
    } else {
      holdTicks = built.timeline.durationTicks;
    }
    const jumps = liftAndJumpMetrics(built.timeline);
    liftCount = jumps.lifts.filter((lift) => lift.liftFrames > 0).length;
    for (const stroke of strokes) {
      const span = stroke.endTicks - stroke.startTicks;
      if (span <= 0) continue;
      const speed = stroke.lengthPx / (span / TICKS_PER_SECOND);
      if (speed > peakPenSpeed) peakPenSpeed = speed;
    }
  }
  lines.push(
    `  scene  drawing ${drawingTicks / TICKS_PER_FRAME} frames (${drawingTicks} ticks)  hold ${holdTicks / TICKS_PER_FRAME} frames  peak ${peakPenSpeed.toFixed(2)} px/s  lifts ${liftCount}`,
  );

  for (const cue of cues) {
    const ids = new Set(objectPathIds(entry.scene, cue.layerId));
    const strokes = entry.timing.strokes.filter((stroke) => ids.has(stroke.pathId));
    if (strokes.length === 0) continue;
    const lengthPx = strokes.reduce((sum, stroke) => sum + stroke.lengthPx, 0);
    const start = Math.min(...strokes.map((stroke) => stroke.startTicks));
    const end = Math.max(...strokes.map((stroke) => stroke.endTicks));
    const span = end - start;
    let inkTicks = 0;
    let fillTicks = 0;
    let zeroTimeCount = 0;
    let zeroTimeLength = 0;
    for (const stroke of strokes) {
      const ticks = stroke.endTicks - stroke.startTicks;
      const pass = byPath.get(stroke.pathId)?.pass ?? 'ink';
      if (pass === 'fill') fillTicks += ticks;
      else inkTicks += ticks;
      if (ticks === 0) {
        zeroTimeCount += 1;
        zeroTimeLength += stroke.lengthPx;
      }
    }
    const speed = span === 0 ? 0 : lengthPx / (span / TICKS_PER_SECOND);
    const stored = cue.drawDurationTicks === null || cue.drawDurationTicks === undefined
      ? 'unset'
      : `${cue.drawDurationTicks / TICKS_PER_FRAME} frames (${cue.drawDurationTicks} ticks)`;
    const revealMode = cue.reveal?.mode ?? 'draw';
    const showed = revealMode === 'wipe' ? 'wiped'
      : revealMode === 'fade' ? 'faded'
        : revealMode === 'pop' ? 'popped'
          : 'drew';
    lines.push(
      `  ${cue.layerId}  ${showed}  stored ${stored}  span ${span / TICKS_PER_FRAME} frames (${span} ticks)  ink ${inkTicks / TICKS_PER_FRAME} frames  fill ${fillTicks / TICKS_PER_FRAME} frames  ${speed.toFixed(2)} px/s  ${lengthPx.toFixed(1)} px  zero-time ${zeroTimeCount} paths (${zeroTimeLength.toFixed(1)} px)`,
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
