# Motion targets (Wave 3)

Issue: [C034 - Score a cut's motion automatically against the approved baseline](https://github.com/GHolmesDesigns/animation-studio/issues/74)

Decision record: [`0030-automated-motion-gates.md`](../decisions/0030-automated-motion-gates.md)

These gates are the pass/fail authority for Wave 3 motion rows. The owner approves this table once; later cards (C035–C040) treat a Fail here as the acceptance evidence they must clear. An AI note on the contact sheet or flagged strip never sets a result.

## Baseline excerpt

Approved Week 1 cut, source range `00:00:23:21`–`00:00:56:17` (pilot frames 0–986 at 30 fps). Scene starts match the baseline manifest:

| Scene | Pilot start frame |
| --- | ---: |
| 003 | 0 |
| 004 | 396 |
| 005 | 690 |

Baseline video and approved stills stay outside the repository (OneDrive Week 1 root in `baseline-manifest.md`). CI exercises only `fixtures/motion-report/`.

## Drawing window

Coverage is the ink in a frame divided by the fullest frame that has no hand. The drawing window runs from the first frame at or above 1% coverage through the first frame at or above 95% (decision 0030 addendum, C049). Drawing share, hold, stall, hand on screen, hand height, and hand speed all use that window. A frame under 1% is encoder noise or a blank page and does not start the window. On this excerpt the window already starts at frame 0 in scenes 003, 004, and 005, so the move from 5% to 1% does not change the rows below.

## Measured baseline and gates

Values measured by `scripts/motion-report.mjs` on the baseline excerpt on 2026-11-14, with scene starts 0 / 396 / 690 (scenes 003 / 004 / 005). The run matches the 2026-11-12 C034 report on every video gate. Speed is the **hand centroid** at 1080p when a hand blob is present; otherwise the report scores **pen tip** from `penPlacement` when a project is supplied. After C039 lands, re-check centroid speed on a cut that includes a hand before treating the speed gate as final.

The card's draft table used an earlier sitting (drawing 32/61/48%, stall 0.3 s, hand ≥ 75%). This table records what the shared script measures; the owner approves these gates in the C034 pull request. The previous speed cell (~3.7k / 3.7k / 3.2k and ~10.5k / 10.5k / 14k) was a loose summary of that same report. The cell below records the report: p50 3,625 / 3,054 / 3,066 and p90 8,650 / 8,447 / 13,248 px/s. Scene 005 p90 remains 13,248 px/s, above the 12,600 cap. That is the C034 value. The 1% window does not move it, and this card does not retune the cap. A scratch probe on 2026-11-14 reported scene 005 hand height 58.6% and drawing share 63.9%. This run measures 45.0% and 53.0%, matching the C034 report, so the probe is not the measurement of record.

| Gate | Baseline measured (003 / 004 / 005) | Gate | Card |
| --- | --- | --- | --- |
| Drawing share | 62.1% / 74.8% / 53.0% | 30–80% of the scene | C036 |
| Hold on the finished picture | 4.97 / 2.43 / 4.60 s | ≥ 2.0 s | C036 |
| Longest stall while drawing | 1.30 / 0.17 / 0.97 s | ≤ 1.5 s | C035 |
| Pen or hand speed, p50 / p90 | p50 3,625 / 3,054 / 3,066; p90 8,650 / 8,447 / 13,248 px/s (hand centroid) | p50 ≤ 5,700; p90 ≤ 12,600 px/s | C036 |
| Jumps > 150 px with a lift < 2 frames | not applicable on the hand reference | 0 | C036 |
| Hand on screen while drawing | 59.5% / 73.3% / 65.2% | ≥ 55% | C039 |
| Median hand height | 61.1% / 48.1% / 45.0% | 45–65% of frame height | C039 |
| Character's first part starts first | yes in 004 and 005 (when character layers are named) | first in every scene with a character | C038 |
| Final frame vs approved still (SSIM) | baseline stills are a motion reference, not a pixel match to the hand cut | ≥ 0.95 (grayscale 1920×1080) on studio exports | all |

## Scenes timed to the narration (decision 0045)

In a scene with at least one object cue tied to a narration word, **four rows are report-only**: drawing share, hold on the finished picture, longest stall while drawing, and hand on screen while drawing. When the words are spoken sets how long the finished picture holds, how long a quiet stretch lasts, how much of the scene is drawing and how often the hand is up, so these rows no longer decide the scene's result.

Each of the four keeps its label, value, unit and card and its gate in the table above. The report marks its result `report-only` (Markdown: `Report only`) and says in the note what the Wave 3 gate would have read, for example `0.13 (Wave 3 gate: at least 2.0 s, would read Fail)`. A report-only row cannot make the scene Fail.

The summary table at the top of the Markdown says so too (C062), so a reader who scans only the summary sees what the Pass leaves ungraded:

- The Result cell keeps its Pass or Fail and adds the count of report-only rows, how many of them would fail the Wave 3 gate, and the scene's pen waits with the longest, for example `Pass, 4 report only (4 would fail), 3 pen waits (longest 2.87 s)`. A part with nothing to count is left out, and pen waits are counted only when the pen-busy test ran.
- Each of the four summary values whose Wave 3 reading is Fail prints ` (would fail)` after the number, for example `0.13 (would fail)`. The reading is the same one that writes the row's note.
- One legend line under the table explains the marks. It appears only when at least one scene is tied to narration words.

The JSON is unchanged by this marking, and a scene with no word-anchored object prints its summary row exactly as before.

Every other row still grades in such a scene: speed p50 and p90, jumps over 150 px with a lift under 2 frames, median hand height, character first, final-frame SSIM, and the object starts (see [`sync-targets.md`](sync-targets.md); a drawn object that waited for the pen is listed there and not graded).

A scene with no word-anchored object grades all ten rows as the table above says. So does a run without `--project`, or with a project that has no narration words, because no anchors are known. The thresholds in the table are unchanged by decision 0045; it changes which rows can fail a narration-timed scene, nothing else. A Pass here is not a visual result: it does not say the pacing is good, only that the owner chose not to grade it.

## Command

```text
node scripts/motion-report.mjs <export.mp4> --scenes <starts.json> --out <folder> [--project <folder>] [--stills <folder>]
```

Build the CI fixture with `node scripts/build-motion-report-fixture.mjs`.
