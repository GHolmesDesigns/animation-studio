// @ts-check

import { OBJECT_START_GATE_FRAMES } from './targets.js';

/**
 * Stable JSON: sorted object keys, finite numbers rounded to fixed decimals.
 * Same inputs → byte-identical output.
 * @param {unknown} value
 * @param {number} [floatDigits]
 */
export function stableStringify(value, floatDigits = 6) {
  return `${stringify(value, floatDigits)}\n`;
}

/**
 * @param {unknown} value
 * @param {number} floatDigits
 * @returns {string}
 */
function stringify(value, floatDigits) {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'null';
    if (Number.isInteger(value)) return String(value);
    const rounded = Number(value.toFixed(floatDigits));
    return Number.isInteger(rounded) ? String(rounded) : String(rounded);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => stringify(v, floatDigits)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(/** @type {Record<string, unknown>} */ (value)).sort();
    const parts = keys.map((k) => {
      const v = /** @type {Record<string, unknown>} */ (value)[k];
      if (v === undefined) return null;
      return `${JSON.stringify(k)}:${stringify(v, floatDigits)}`;
    }).filter((p) => p !== null);
    return `{${parts.join(',')}}`;
  }
  return 'null';
}

/**
 * One-page Markdown summary.
 * @param {{
 *   videoPath: string,
 *   blankRuns?: Array<{ startFrame: number, endFrame: number }> | null,
 *   scenes: Array<{
 *     id: string,
 *     gates: Array<{ label: string, result: string, value: unknown, unit: string, note?: string }>,
 *     drawingShare: number,
 *     holdSeconds: number,
 *     longestStallSeconds: number,
 *     handOnScreenShare: number,
 *     speedSource: string,
 *     handByObject?: Array<{
 *       name: string,
 *       handFrames: number,
 *       medianHandHeightShare: number | null,
 *     }>,
 *     objectStarts?: Array<{
 *       name: string,
 *       selectedWord: { index: number, text: string } | null,
 *       wordStartFrame: number | null,
 *       videoStartFrame: number | null,
 *       timelineStartFrame: number | null,
 *       wordDriftFrames: number | null,
 *       approvedStartFrame: number | null,
 *       approvedDriftFrames: number | null,
 *       result: string,
 *       note?: string,
 *       gated: boolean,
 *       tooSmall?: boolean,
 *     }> | null,
 *     anchoredGrading?: {
 *       decision: string,
 *       penWaitTest: { ran: true } | { ran: false, reason: string },
 *     },
 *     penWaits?: Array<{
 *       name: string,
 *       selectedWord: { index: number, text: string },
 *       wordStartFrame: number,
 *       videoStartFrame: number,
 *       waitFrames: number,
 *       waitSeconds: number,
 *       heldBy: { name: string } | null,
 *       drawingAtWord: { name: string } | null,
 *     }>,
 *   }>,
 * }} report
 *
 * A scene with `anchoredGrading` is one with a word-anchored object (decision
 * 0045): its four pacing rows read Report only, and the pen waits are listed.
 * A scene without it prints exactly as it did before C061.
 */
export function formatMarkdown(report) {
  const lines = [];
  lines.push('# Motion report');
  lines.push('');
  lines.push(`Video: \`${report.videoPath}\``);
  lines.push('');
  if (report.blankRuns && report.blankRuns.length > 0) {
    lines.push(`Blank runs: ${report.blankRuns.map((b) => `${b.startFrame}–${b.endFrame}`).join(', ')}`);
    lines.push('');
  }
  lines.push('| Scene | Drawing share | Hold (s) | Stall (s) | Hand on screen | Speed source | Result |');
  lines.push('| --- | ---: | ---: | ---: | ---: | --- | --- |');
  for (const scene of report.scenes) {
    const objectFail = (scene.objectStarts ?? []).some(
      (row) => row.result === 'fail' && row.gated !== false,
    );
    const overall = scene.gates.some((g) => g.result === 'fail') || objectFail ? 'Fail' : 'Pass';
    lines.push([
      scene.id,
      pct(scene.drawingShare),
      scene.holdSeconds.toFixed(2),
      scene.longestStallSeconds.toFixed(2),
      pct(scene.handOnScreenShare),
      scene.speedSource,
      overall,
    ].join(' | ').replace(/^/, '| ').concat(' |'));
  }
  lines.push('');
  for (const scene of report.scenes) {
    lines.push(`## Scene ${scene.id}`);
    lines.push('');
    lines.push('| Gate | Value | Result | Card |');
    lines.push('| --- | --- | --- | --- |');
    for (const g of scene.gates) {
      const value = formatValue(g.value, g.unit);
      const note = g.note ? ` (${g.note})` : '';
      lines.push(`| ${g.label} | ${value}${note} | ${cap(g.result)} | ${/** @type {{ card?: string }} */ (g).card ?? ''} |`);
    }
    if (scene.anchoredGrading) {
      lines.push('');
      lines.push(
        `Report only (decision ${scene.anchoredGrading.decision}): this scene has objects tied to narration words, so when the words are spoken sets its drawing share, hold, longest stall and hand on screen. `
        + 'Those four rows show their value and what the Wave 3 gate would have read, and cannot fail the scene. '
        + 'Speed, jumps, median hand height, character first, final-frame match and the object starts still grade.',
      );
    }
    const hands = scene.handByObject ?? [];
    if (hands.length > 0) {
      lines.push('');
      lines.push('| Object | Hand frames | Median hand height |');
      lines.push('| --- | ---: | ---: |');
      for (const object of hands) {
        const height = object.medianHandHeightShare === null
          ? '—'
          : pct(object.medianHandHeightShare);
        lines.push(`| ${object.name} | ${object.handFrames} | ${height} |`);
      }
    }
    const starts = scene.objectStarts ?? [];
    if (starts.length > 0) {
      lines.push('');
      lines.push(
        `Object starts: Pass when the video start is within ${OBJECT_START_GATE_FRAMES} frames of the selected word's start (decision 0041). `
        + 'The approved-start columns are reference only and never set the result. Drift is video minus target, so + is late.'
        + (scene.anchoredGrading
          ? ' A drawn object that waited for the pen is not graded and is listed under Pen waits.'
          : ''),
      );
      lines.push('');
      lines.push('| Object | Selected word | Target: word start | Video start | Word drift | Result | Approved start (reference) | Approved drift (reference) | Timeline |');
      lines.push('| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |');
      for (const row of starts) {
        const note = row.note ? ` (${cell(row.note)})` : '';
        const word = row.selectedWord
          ? `${cell(row.selectedWord.text)} (word ${row.selectedWord.index})`
          : '—';
        lines.push([
          cell(row.name),
          word,
          row.wordStartFrame ?? '—',
          row.videoStartFrame ?? '—',
          signed(row.wordDriftFrames),
          `${cap(row.result)}${note}`,
          row.approvedStartFrame ?? '—',
          signed(row.approvedDriftFrames),
          row.timelineStartFrame ?? '—',
        ].join(' | ').replace(/^/, '| ').concat(' |'));
      }
    }
    if (scene.anchoredGrading) lines.push(...penWaitLines(scene.anchoredGrading, scene.penWaits ?? []));
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

/**
 * The "Pen waits" block of an anchored scene: every drawn object that started
 * after its word because the pen was drawing something else, or why the test
 * could not say.
 * @param {{ decision: string, penWaitTest: { ran: true } | { ran: false, reason: string } }} grading
 * @param {ReadonlyArray<{
 *   name: string,
 *   selectedWord: { index: number, text: string },
 *   wordStartFrame: number,
 *   videoStartFrame: number,
 *   waitFrames: number,
 *   waitSeconds: number,
 *   heldBy: { name: string } | null,
 *   drawingAtWord: { name: string } | null,
 * }>} waits
 * @returns {string[]}
 */
function penWaitLines(grading, waits) {
  const lines = [''];
  const test = grading.penWaitTest;
  if (!test.ran) {
    lines.push(
      `Pen waits (decision ${grading.decision}): not decided. The pen-busy test did not run for this scene: ${cell(test.reason)}. `
      + 'No object was exempted from the word gate.',
    );
    return lines;
  }
  if (waits.length === 0) {
    lines.push(`Pen waits (decision ${grading.decision}): none. No drawn object started late because the pen was busy.`);
    return lines;
  }
  lines.push(
    `Pen waits (decision ${grading.decision}): drawn objects whose word arrived while the pen was drawing another object. `
    + 'Each is listed here and is not graded, however long the wait. The wait is the video start minus the word start. '
    + '"Held by" is the object the pen drew just before it; "Drawing at the word" is the object the pen was on when the word was spoken.',
  );
  lines.push('');
  lines.push('| Object | Selected word | Word start | Video start | Wait | Held by | Drawing at the word |');
  lines.push('| --- | --- | ---: | ---: | --- | --- | --- |');
  for (const wait of waits) {
    lines.push([
      cell(wait.name),
      `${cell(wait.selectedWord.text)} (word ${wait.selectedWord.index})`,
      wait.wordStartFrame,
      wait.videoStartFrame,
      `${signed(wait.waitFrames)} frames (${wait.waitSeconds.toFixed(2)} s)`,
      wait.heldBy ? cell(wait.heldBy.name) : '—',
      wait.drawingAtWord ? cell(wait.drawingAtWord.name) : '—',
    ].join(' | ').replace(/^/, '| ').concat(' |'));
  }
  return lines;
}

/**
 * A signed frame drift for a table cell: +23, -8, 0, or a dash when unknown.
 * @param {number | null | undefined} frames
 */
function signed(frames) {
  if (frames === null || frames === undefined) return '—';
  return frames > 0 ? `+${frames}` : String(frames);
}

/**
 * Keep a name, word or note inside one Markdown table cell.
 * @param {string} text
 */
function cell(text) {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

/** @param {string} s */
function cap(s) {
  if (s === 'pass') return 'Pass';
  if (s === 'fail') return 'Fail';
  if (s === 'na') return 'N/A';
  if (s === 'report-only') return 'Report only';
  return s;
}

/** @param {number} share */
function pct(share) {
  return `${(share * 100).toFixed(1)}%`;
}

/**
 * @param {unknown} value
 * @param {string} unit
 */
function formatValue(value, unit) {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value !== 'number') return String(value);
  if (unit === 'share') return pct(value);
  if (unit === 'seconds') return value.toFixed(2);
  if (unit === 'px/s') return value.toFixed(0);
  if (unit === 'ssim') return value.toFixed(4);
  if (unit === 'count') return String(value);
  return String(value);
}
