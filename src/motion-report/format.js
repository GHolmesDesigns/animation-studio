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
 *   }>,
 * }} report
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
        + 'The approved-start columns are reference only and never set the result. Drift is video minus target, so + is late.',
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
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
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
