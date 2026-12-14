// @ts-check

import { wave3Reading } from './gates.js';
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
 *     gates: Array<{ id?: string, label: string, result: string, value: unknown, unit: string, note?: string }>,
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
 *     startFrame?: number,
 *     video?: Record<string, unknown>,
 *   }>,
 *   wholeVideo?: { result: string, checks: ReadonlyArray<{ label: string, result: string, message: string }> } | null,
 *   reference?: object | null,
 * }} report
 *
 * A scene with `anchoredGrading` is one with a word-anchored object (decision
 * 0045): its four pacing rows read Report only, and the pen waits are listed.
 * Its summary row also says so (C062): the Result cell counts the report-only
 * rows, how many would fail the Wave 3 gate and the pen waits, and each summary
 * value that would fail is marked. A scene without it prints exactly as it did
 * before C061, and a report with no such scene gets no summary legend.
 */
export function formatMarkdown(report) {
  const lines = [];
  lines.push('# Motion report');
  lines.push('');
  lines.push(`Video: \`${report.videoPath}\``);
  lines.push('');
  if (report.gradeStatus) {
    lines.push(report.gradeStatus);
    lines.push('');
  }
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
    const overall = scene.gradeStatus === 'not-graded'
      ? 'Not graded'
      : scene.gates.some((g) => g.result === 'fail') || objectFail ? 'Fail' : 'Pass';
    const marks = scene.anchoredGrading ? summaryMarks(scene) : null;
    /** @param {string} id @param {string} text */
    const mark = (id, text) => (marks && marks.wouldFail.includes(id) ? `${text} (would fail)` : text);
    lines.push([
      scene.id,
      mark('drawingShare', pct(scene.drawingShare)),
      mark('holdSeconds', scene.holdSeconds.toFixed(2)),
      mark('longestStallSeconds', scene.longestStallSeconds.toFixed(2)),
      mark('handOnScreenShare', pct(scene.handOnScreenShare)),
      scene.speedSource,
      marks ? `${overall}${marks.suffix}` : overall,
    ].join(' | ').replace(/^/, '| ').concat(' |'));
  }
  const anchored = report.scenes.find((scene) => scene.anchoredGrading);
  if (anchored?.anchoredGrading) {
    lines.push('');
    lines.push(
      `Report only (decision ${anchored.anchoredGrading.decision}): in a scene tied to narration words, the drawing share, hold, stall and hand-on-screen columns are shown but cannot fail the scene. `
      + '*would fail* marks a value outside its Wave 3 gate. '
      + '*pen waits* counts the drawings that waited for the single pen; they are not graded. '
      + "Each scene's section has the full rows and the Pen waits table.",
    );
  }
  lines.push('');
  if (report.wholeVideo) lines.push(...wholeVideoLines(report.wholeVideo));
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
      // A whole-video run leaves the excerpt's approved-start columns out
      // (decision 0052). Every other run keeps them, byte for byte.
      const whole = Boolean(report.wholeVideo);
      lines.push('');
      lines.push(whole ? wholeVideoStartIntro(scene) : excerptStartIntro(scene));
      lines.push('');
      const cells = (row) => {
        const note = row.note ? ` (${cell(row.note)})` : '';
        const word = row.selectedWord
          ? `${cell(row.selectedWord.text)} (word ${row.selectedWord.index})`
          : '—';
        const values = [
          cell(row.name),
          word,
          row.wordStartFrame ?? '—',
          row.videoStartFrame ?? '—',
          signed(row.wordDriftFrames),
          `${cap(row.result)}${note}`,
        ];
        if (!whole) {
          values.push(row.approvedStartFrame ?? '—', signed(row.approvedDriftFrames));
        }
        values.push(row.timelineStartFrame ?? '—');
        return `| ${values.join(' | ')} |`;
      };
      if (whole) {
        lines.push('| Object | Selected word | Target: word start | Video start | Word drift | Result | Timeline |');
        lines.push('| --- | --- | ---: | ---: | ---: | --- | ---: |');
      } else {
        lines.push('| Object | Selected word | Target: word start | Video start | Word drift | Result | Approved start (reference) | Approved drift (reference) | Timeline |');
        lines.push('| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |');
      }
      for (const row of starts) lines.push(cells(row));
    }
    if (scene.anchoredGrading) lines.push(...penWaitLines(scene.anchoredGrading, scene.penWaits ?? []));
    lines.push('');
  }
  if (report.reference) lines.push(...referenceLines(report.reference, report.scenes));
  return `${lines.join('\n')}\n`;
}

/**
 * The "Whole video" block (C069): the checks a --whole-video run adds beside
 * the scene results.
 * @param {{ result: string, checks: ReadonlyArray<{ label: string, result: string, message: string }> }} wholeVideo
 * @returns {string[]}
 */
function wholeVideoLines(wholeVideo) {
  const lines = [
    '## Whole video',
    '',
    `Result: ${cap(wholeVideo.result)}. These checks sit beside the scene results and change none of them.`,
    '',
    '| Check | Result | Detail |',
    '| --- | --- | --- |',
  ];
  for (const check of wholeVideo.checks) {
    lines.push(`| ${cell(check.label)} | ${cap(check.result)} | ${cell(check.message)} |`);
  }
  lines.push('');
  return lines;
}

/** @param {number | null | undefined} v @param {(n: number) => string} f */
const orDash = (v, f) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : f(v));

/** @param {{ drawingShare?: number | null, holdSeconds?: number | null, longestStallSeconds?: number | null, handOnScreenShare?: number | null, medianHandHeightShare?: number | null, handCentroidSpeedP50?: number | null, handCentroidSpeedP90?: number | null }} m */
function measureCells(m) {
  return [
    orDash(m.drawingShare, pct),
    orDash(m.holdSeconds, (v) => v.toFixed(2)),
    orDash(m.longestStallSeconds, (v) => v.toFixed(2)),
    orDash(m.handOnScreenShare, pct),
    orDash(m.medianHandHeightShare, pct),
    orDash(m.handCentroidSpeedP50, (v) => v.toFixed(0)),
    orDash(m.handCentroidSpeedP90, (v) => v.toFixed(0)),
  ];
}

/** @type {Record<string, string>} */
const SEGMENT_REASON = {
  'no-clear-match': 'no clear match',
  'no-steady-picture': 'no steady picture before its page clear',
  'too-few-stills': 'fewer than two stills to compare',
  'still-matched-more-than-once': 'matched twice: not used',
};

/**
 * The "Approved-cut reference" block (C069). Read only: none of it sets a result.
 * @param {any} reference
 * @param {ReadonlyArray<{ id: string, video?: any }>} scenes
 * @returns {string[]}
 */
function referenceLines(reference, scenes) {
  const lines = [
    '## Approved-cut reference',
    '',
    `Reference: \`${reference.path}\`, ${reference.frameCount} frames. It is read only and sets no result: it is never a target (decision 0041).`,
    '',
  ];
  if (reference.blankRuns.length > 0) {
    lines.push(`Blank runs: ${reference.blankRuns.map((/** @type {{ startFrame: number, endFrame: number }} */ b) => `${b.startFrame}–${b.endFrame}`).join(', ')}`);
    lines.push('');
  }
  lines.push(
    `Each segment runs from one scene break to the next: a blank run's start, or the first frame where the earlier finished picture starts to go. `
    + `That is a match-grid column lightening by ${reference.rule.departureColumnLuma} luma, or a fade of ${reference.rule.fadeLuma} luma across ${(reference.rule.globalDarkenShare * 100).toFixed(0)}% of the grid. `
    + `A hold that only adds ink is not a break. The segment begins as \`video-start\`, \`blank-run\` or \`picture-change\`. `
    + `Its finished picture is the last frame before the break that held steady for ${reference.rule.steadyFrames} frames `
    + `(dark count within ${(reference.rule.steadyTolerance * 100).toFixed(1)}%). `
    + `The video and still first have their paper mapped to white, then the still is checked at scales ${reference.rule.matchScaleMin}–${reference.rule.matchScaleMax} and offsets up to ${(reference.rule.matchOffsetMax * 100).toFixed(0)}% of the frame. `
    + `A match needs at least ${(reference.rule.matchMinOverlap * 100).toFixed(0)}% ink overlap, and its overlap must beat the runner-up by ${reference.rule.matchOverlapMargin}. Gain is listed for context. Ink is counted ${reference.rule.paperInkMarginLuma} luma below the reference paper. `
    + `For a picture-change segment, its baseline skips the incoming wipe. The incoming picture still has to meet the ${reference.rule.steadyFrames}-frame steady check. `
    + `The gain is the SSIM on a ${reference.rule.matchWidth}×${reference.rule.matchHeight} grid of averaged cells, minus what a blank page scores against the still. `
    + 'A segment with no clear match, or one of two segments that match the same still, is listed and not used.',
  );
  lines.push('');
  lines.push('| Segment | Frames | Finished picture | Best still (gain) | Runner-up (gain) | Matched | Began |');
  lines.push('| --- | --- | ---: | --- | --- | --- | --- |');
  for (const seg of reference.segments) {
    const [best, second] = seg.candidates;
    const g = (/** @type {{ scene: string, gain: number } | undefined} */ c) => (c ? `${cell(c.scene)} (${c.gain.toFixed(3)})` : '—');
    let matched;
    if (seg.reason === 'matched') matched = cell(seg.match);
    else if (seg.reason === 'still-matched-more-than-once') matched = `${cell(seg.match)}, ${SEGMENT_REASON[seg.reason]}`;
    else matched = `—, ${SEGMENT_REASON[seg.reason] ?? seg.reason}${seg.margin === null ? '' : ` (margin ${seg.margin.toFixed(3)})`}`;
    lines.push(`| ${seg.index} | ${seg.startFrame}–${seg.endFrame - 1} | ${seg.finalFrame ?? '—'} | ${g(best)} | ${g(second)} | ${matched} | ${seg.began} |`);
  }
  const listed = [];
  if (reference.unmatchedSegments.length > 0) listed.push(`segments with no match: ${reference.unmatchedSegments.join(', ')}`);
  for (const twice of reference.stillsMatchedMoreThanOnce) listed.push(`still ${cell(twice.scene)} matched by segments ${twice.segments.join(' and ')}`);
  if (reference.unmatchedScenes.length > 0) listed.push(`scenes with no reference segment: ${reference.unmatchedScenes.map(cell).join(', ')}`);
  if (listed.length > 0) {
    lines.push('');
    lines.push(`Listed, not guessed: ${listed.join('; ')}.`);
  }
  lines.push('');
  lines.push('| Scene | Reference start | Production start | Difference (frames) | Note |');
  lines.push('| --- | ---: | ---: | ---: | --- |');
  for (const row of reference.scenes) {
    lines.push(`| ${cell(row.id)} | ${row.referenceStartFrame ?? '—'} | ${row.productionStartFrame} | ${signed(row.differenceFrames)} | ${row.note ? cell(row.note) : ''} |`);
  }
  lines.push('');
  lines.push('Baseline measures: the same Wave 3 measures on the reference segment, beside the production scene. They are not gates.');
  lines.push('');
  lines.push('| Scene | Source | Drawing share | Hold (s) | Stall (s) | Hand on screen | Hand height | Speed p50 | Speed p90 |');
  lines.push('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const row of reference.scenes) {
    const scene = scenes.find((s) => s.id === row.id);
    lines.push(`| ${cell(row.id)} | production | ${measureCells(scene?.video ?? {}).join(' | ')} |`);
    if (row.referenceMeasures) {
      lines.push(`| ${cell(row.id)} | reference (segment ${row.segment}) | ${measureCells(row.referenceMeasures).join(' | ')} |`);
    }
  }
  lines.push('');
  return lines;
}

/**
 * What the summary row of an anchored scene adds (C062): the ids of the
 * report-only rows whose Wave 3 reading is Fail, and the text after the Result's
 * Pass or Fail, for example `, 4 report only (4 would fail), 3 pen waits
 * (longest 2.87 s)`. Each part is left out when there is nothing to count, and
 * the pen waits are counted only when the pen-busy test ran.
 * @param {{
 *   gates: ReadonlyArray<{ id?: string, result: string, value: unknown }>,
 *   anchoredGrading?: { penWaitTest: { ran: boolean } },
 *   penWaits?: ReadonlyArray<{ waitSeconds: number }>,
 * }} scene
 * @returns {{ wouldFail: string[], suffix: string }}
 */
function summaryMarks(scene) {
  const reportOnly = scene.gates.filter((g) => g.result === 'report-only');
  const wouldFail = reportOnly
    .filter((g) => wave3Reading(g) === 'fail')
    .map((g) => g.id ?? '');
  const parts = [];
  if (reportOnly.length > 0) {
    parts.push(`${reportOnly.length} report only${wouldFail.length > 0 ? ` (${wouldFail.length} would fail)` : ''}`);
  }
  const waits = scene.anchoredGrading?.penWaitTest.ran ? scene.penWaits ?? [] : [];
  if (waits.length > 0) {
    const longest = Math.max(...waits.map((w) => w.waitSeconds));
    parts.push(`${waits.length} pen wait${waits.length === 1 ? '' : 's'} (longest ${longest.toFixed(2)} s)`);
  }
  return { wouldFail, suffix: parts.map((part) => `, ${part}`).join('') };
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
 * Object-start introduction for a run that uses the excerpt table.
 * Kept as one string so a report without `--whole-video` stays byte-identical.
 * @param {{ anchoredGrading?: unknown }} scene
 */
function excerptStartIntro(scene) {
  return `Object starts: Pass when the video start is within ${OBJECT_START_GATE_FRAMES} frames of the selected word's start (decision 0041). `
    + 'The approved-start columns are reference only and never set the result. Drift is video minus target, so + is late.'
    + (scene.anchoredGrading
      ? ' A drawn object that waited for the pen is not graded and is listed under Pen waits.'
      : '');
}

/**
 * Object-start introduction for a `--whole-video` run (decision 0052).
 * The excerpt's approved-start columns are not part of this report.
 * @param {{ anchoredGrading?: unknown }} scene
 */
function wholeVideoStartIntro(scene) {
  return `Object starts: Pass when the video start is within ${OBJECT_START_GATE_FRAMES} frames of the selected word's start (decision 0041). `
    + 'A whole video grades every object tied to a narration word. An object with no word reads "not tied to a word". The excerpt\'s approved-start table is not used. Drift is video minus the word start, so + is late.'
    + (scene.anchoredGrading
      ? ' A drawn object that waited for the pen is not graded and is listed under Pen waits.'
      : '');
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
