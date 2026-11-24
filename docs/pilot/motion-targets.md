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

## Whole-video runs (C069)

Issue: [C069 - Score a whole video against the approved full cut](https://github.com/GHolmesDesigns/animation-studio/issues/142)

The report already scores every scene listed in its scene-starts file. Two options are added, and a run without them writes the same report as before. `--reference` changes no scene result. `--whole-video` adds the six checks below, which sit beside the scene results, grades every word-anchored object's start (C075, decision 0052), and grades median hand height from 43% to 66% (C079, decision 0053). See "Object starts on a whole video" and "Hand height on a whole video".

### `--whole-video`

It checks the video as a whole, beside the scene results. The six checks below change none of the scene rows. Two scene rows are the exception: object starts follow "Object starts on a whole video", and median hand height follows "Hand height on a whole video". It needs `--project` and `--stills`. The JSON gains a `wholeVideo` block, and the Markdown gains a "Whole video" table under the summary.

| Check | Passes when |
| --- | --- |
| `starts-at-zero` | The first scene starts at frame 0 |
| `duration` | The video's frame count is within 1 frame of the project narration's length |
| `scenes-in-starts` | Every project scene is in the scene starts (a project id such as `scn_003` pairs with `003`) |
| `scenes-in-project` | Every scene in the starts is in the project |
| `stills` | Every scene has its still. A missing still is named here instead of refusing the run, and that scene's final-frame row reads N/A |
| `final-frames` | Every scene with a still ends at SSIM 0.95 or more, the existing gate |

A failing check names the scenes, and the run's result is Fail if any check fails.

### Object starts on a whole video (C075)

Issue: [C075 - Grade every word-anchored object's start in a whole video](https://github.com/GHolmesDesigns/animation-studio/issues/158)

Decision: [0052](../decisions/0052-whole-video-grades-every-word-anchored-start.md)

With `--whole-video`, the report grades the start of every object that has a word anchor, in every scene. The comparison is decision 0041's: the video start against that word's start, within 15 frames. A drawing that waited for the pen is listed and not graded (decision 0045). An object too small to measure stays N/A. An object with no word reads "not tied to a word" and is not graded. The excerpt table in [`sync-targets.md`](sync-targets.md) is not used, and the approved-start columns are left off, because a scene's reference start comes from `--reference`.

Without `--whole-video` the report is unchanged, including those columns and which objects are gated.

### Hand height on a whole video (C079)

Issue: [C079 - Grade a whole video's hand height from 43% to 66%](https://github.com/GHolmesDesigns/animation-studio/issues/166)

Decision: [0053](../decisions/0053-whole-video-hand-height-band.md)

With `--whole-video`, median hand height passes from 43% to 66% of the frame, inclusive. That is the approved full cut's own range, 43.6% to 65.1%, taken out to the next whole percent. 43.0% and 66.0% pass. 42.9% and 66.1% fail.

Without `--whole-video` the row stays 45–65%, the band in the table above. The hand-file intake check stays 45–65% as well (decision 0034). It checks the hand file, not where the hand sits in a scene.

### `--reference <approved.mp4>`

It puts an approved cut beside the video. **It is read only and never sets a result**: the reference is never a target, as with the approved-start columns (decision 0041), and nothing from it goes into the project. It needs `--stills`, and the reference must run at the video's frame rate. The JSON gains a `reference` block, and the Markdown gains an "Approved-cut reference" section at the end. Every other field, file and line is byte-identical to the run without `--reference`.

- **Segments.** The reference's blank-page runs are found by the same detector as the video's. Each segment runs from one scene break to the next, and the first runs from frame 0 when the reference does not open on a blank page. A break is a blank run's start (C069). It is also the first frame where a finished picture starts to go and a different picture replaces it (C092, [decision 0065](../decisions/0065-reference-breaks-without-a-blank-page.md)): a left-to-right wipe, a hard cut, or a fade onto a darker card. A hold partway through a drawing does not split the scene, because inside a scene ink is only added. Each segment records how it began: `video-start`, `blank-run` or `picture-change`. A picture that matches no still is its own segment and is listed when it holds steady for 10 frames. A picture that never holds steady is not its own segment. A reference with a blank page between every scene, and no other change of picture, keeps the segments, matches, starts, differences and baselines C069 produced.
- **Finished picture.** This is the last frame before the segment's break whose blank-detector dark count has stayed within 0.5% for 10 frames. On a blank-page break it cannot be the frame just before the blank run, because the approved cut erases each picture over 31–34 frames and that frame is already nearly empty. The approved cut's held pictures vary by 0.36% at most, and its erases take out more than that in their first frames.
- **Match.** The finished picture is compared with each scene's still on the blank detector's 240×135 grid, each cell the average of the pixels it covers. Each still's **gain** is that SSIM minus the SSIM a blank page scores against the still. The segment matches the still with the highest gain when it beats the runner-up by **0.05** or more.
- **Listed, not guessed.** A segment with no clear match, one with no steady picture, and two segments that match one still are listed. None of them gives a scene a reference start.
- **Starts and baseline.** For each scene the reference prints its start (the segment's start), the production's start and the difference in frames (production minus reference). It also runs the same measures as the scene rows on each segment as a baseline column: drawing share, hold, stall, hand on screen, hand height and speed p50 and p90. That is how C034 measured the approved excerpt. The baseline is not a gate.

**Why this match.** On the approved Week 1 cut, the full-size SSIM of the final-frame gate cannot tell the pictures apart. A hand-drawn frame never lines up with a digital still pixel for pixel, so each drawn scene's finished picture scores only 0.60–0.77 against its own still. A blank page already scores 0.56–0.91 against these mostly white stills. Scene 006's picture scores higher against 007, a near-empty whiteboard, than against its own still (0.608 to 0.599). Raw SSIM on the averaged grid picks each picture's still, but it also matches a blank page to 007. With the blank page's score taken off, every finished picture picks its own still by 0.355 or more, and a blank page matches nothing (margin 0.002 at most). The probe is `pilot-eval-c069/metrics.mjs`, kept outside the repository.

**On the approved Week 1 cut** (2,156 frames, the reference run against itself, local, 2026-11-19):

| Segment | Frames | Finished picture | Matched | Margin |
| --- | --- | ---: | --- | ---: |
| 0 | 0–132 | 99 | 000, the title card. Listed: segment 6 matches it too | 0.993 |
| 1 | 133–402 | 370 | 001 | 0.355 |
| 2 | 403–737 | 703 | 002 | 0.556 |
| 3 | 738–1091 | 1060 | 003 | 0.361 |
| 4 | 1092–1412 | 1378 | 004 | 0.464 |
| 5 | 1413–1681 | 1648 | 005 | 0.673 |
| 6 | 1682–2155 | 2117 | 000. This segment draws scene 006 and then fades to an end card like the title card, with no blank page between them, so its finished picture is the end card. Listed: segment 0 matches it too | 0.989 |

- **Blank runs.** The report finds 133–140, 403–415, 738–750, 1092–1105, 1413–1430 and 1682–1696. The planning diagnosis put these page clears at 4.27, 13.37, 24.57, 36.33, 47.07 and 56.03 s (frames 128, 401, 737, 1090, 1412 and 1681), 1–5 frames earlier. Those times mark where the erase leaves under about 600 dark pixels, and the report's detector needs fewer than 15 for 5 frames. The detector is unchanged, because every report's blank runs and windows depend on it.
- **Scenes 006 and 007.** Scene 006 gets no reference start, because no blank page separates it from the end card. Still 007 appears nowhere in the approved cut. Under C092 that segment may split where 006 fades into the end card. The scorecard sections that recorded the unsplit result are not rewritten.
- **The excerpt** (986 frames, against itself). Scenes 003, 004 and 005 match segments 1–3 (margins 0.428, 0.464 and 0.765), with reference starts 27, 381 and 702 against the manifest's 0, 396 and 690. The excerpt opens mid-erase and ends on a blank page, so its first and last segments have no steady picture and are listed.

### A scene with no blank page of its own

Object starts are measured from each scene's page clear: the blank run nearest its start (see [`sync-targets.md`](sync-targets.md)). Since C069 **a blank run counts only when it starts within 45 frames (1.5 s) of the scene's start**. Otherwise the scene's window starts at its own start, and the window before it ends there.
- On the 31 reports on disk before C069, every pairing is 0–27 frames. The approved excerpt's are 27, 15 and 12.
- The approved cut's erases take 31–34 frames to reach a blank page, so a cue placed where an erase begins still finds its page clear.
- The pairings this removes were 417 and 753 frames away. They are the C066 cue D probes, whose scenes 004 and 005 had taken frame 0's blank page, so every object scored as early.

### Scale

Local runs on 2026-11-19, one at a time, with `scripts/motion-report.mjs --stills`:

| Run | Frames | Wall-clock | Per frame | Peak memory |
| --- | ---: | ---: | ---: | ---: |
| Approved excerpt | 986 | 63.9 s | 64.8 ms | 418 MiB |
| Approved excerpt, `--reference` against itself | 986 | 109.1 s | 110.7 ms | 697 MiB |
| Approved Week 1 cut | 2,156 | 120.7 s | 56.0 ms | 706 MiB |
| Approved Week 1 cut, `--reference` against itself | 2,156 | 248.3 s | 115.2 ms | 747 MiB |

The full cut with its reference takes 1.78× the excerpt's time per frame, inside the card's 3× bound. Most of the extra time is the reference's own decode. The report itself is the same per frame at either length. Every run prints its wall-clock and peak memory, and a `--whole-video` or `--reference` run also writes them to `run-stats.json` beside the report, outside the report files, which stay byte-identical across runs.

## Command

```text
node scripts/motion-report.mjs <export.mp4> --scenes <starts.json> --out <folder> [--project <folder>] [--stills <folder>] [--whole-video] [--reference <approved.mp4>]
```

Build the CI fixture with `node scripts/build-motion-report-fixture.mjs`. The whole-video and reference tests build their three-scene cuts at test time (`src/motion-report/testing/whole-video-fixture.js`).
