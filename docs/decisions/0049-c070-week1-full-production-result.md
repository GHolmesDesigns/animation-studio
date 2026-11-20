# 0049. C070 Week 1 full production result is Fail

Status: proposed

Date: 2026-11-20

PRD sections affected: 15, 16

Cites decisions [0002](0002-measure-revision-before-full-production.md), [0029](0029-c029-wave2-matched-comparison-pass.md), [0037](0037-wave3-motion-result-pass.md), [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md), [0046](0046-c055-wave4-sync-result-pass-under-0045.md), [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md), [0048](0048-start-a-closing-scene-with-no-words-by-rule.md) and [0050](0050-trace-a-layer-drawn-only-in-coloured-lines.md). It does not change 0029, 0037 or 0046, which stay the results of their own runs.

## Context

C070 ([#143](https://github.com/GHolmesDesigns/animation-studio/issues/143)) is the first full-production measurement that decision 0002 asked for. It produces the whole Week 1 video from the layered PSD and the full narration with the pilot workflow, scores it against the approved full cut, and times it by activity. Its inputs are those in [`week1-full-manifest.md`](../pilot/week1-full-manifest.md) (C063).

**The card's Pass condition.** Every scene's graded rows pass under the rules in force:
- the Wave 3 graded rows;
- the sync gate under decision 0045;
- final-frame SSIM of 0.95 or more;
- C069's whole-video checks.

The run must also use no approved-cut timing. A step that refuses stops the run. The owner may then change a `word` or `reveal` in the plan and run again, and every run is kept.

The produce command ran three times on 2026-11-20. The numbers, hashes and file paths are in the scorecard section "Wave 5 full Week 1 production (C070)".

| Run | Code | Plan | Outcome |
| --- | --- | --- | --- |
| 1 | `main` `6ee292a` | v1 (`5a9e83f4…`): opening phrases, `"phrase": null` for 007, the Wave 3 wipes on 003–005 | Stopped at `paths`, scene 007: layer `20-circles` is yellow line art with no dark pixel (`input.no-line-art`) |
| 2 | `main` `a20351c`, after C072 ([#154](https://github.com/GHolmesDesigns/animation-studio/issues/154), decision 0050) traced coloured lines | v1, unchanged | Stopped at `fit`, scene 001: 25.17 s of drawing at the pace ceiling, against 8.71 s available (`duration.too-dense`). A read-only probe found 002, 003 and 006 too dense as well |
| 3 | `main` `a20351c` | v2 (`2af11ae0…`): v1 plus 10 wipes the owner chose (option B) | **Completed.** Exported, then scored twice against the approved cut with `--whole-video --reference` |

**The fix for run 1** was C072, a new card (the card allows no code change in C070). The owner chose to trace coloured lines over skipping path tracing for layers the pen does not draw.

**The fix for run 2** was a plan change, which the card allows. A read-only probe on run 2's saved project tried each scene's fit in memory. The owner then chose option B, which wipes left to right:
- 001 `10-desk-laptop`, `11-papers-phone` and `20-calendar-shelf`;
- 002 `10-desk-front`, `20-whiteboard` and `30-calendar-plant-shelf`;
- 003 `30-whiteboard`;
- 006 `01-character-desk`, `30-window` and `31-calendar-plant-shelf-chair`.

## Decision

1. **The C070 result is Fail.** Run 3 completed, and three of its seven scenes fail a graded Wave 3 row:
   - **003:** median hand height 42.9%, below the 45–65% gate.
   - **006:** 3 jumps over 150 px with a lift under 2 frames (gate: 0), and median hand height 75.6%, above the gate.
   - **007:** median hand height 32.2%, below the gate. 007 is a closing scene with no words of its own (decision 0048), so all its Wave 3 rows grade.
2. **Everything else in the Pass condition passes.**
   - **Scenes 001, 002, 004 and 005** pass every graded row.
   - **Sync gate (decision 0045).** Sync targets exist for scenes 003–005. All 17 graded object starts there are within 15 frames of their word, and 7 drawings that waited for the single pen are listed and not graded. The longest wait is 3.53 s (004 `04-legs`). Scenes 001, 002 and 006 have no sync targets, so no object start is graded in them.
   - **Final-frame SSIM** is 0.9962–0.9997 in every scene.
   - **All six whole-video checks pass.** The video has 2,156 frames, the narration's length; it starts at 0; every scene is in the starts and the project; and every scene has its still.
   - **Pacing.** The report-only pacing rows (decision 0045) would all read Pass at the Wave 3 gates.
3. **No approved-cut timing went into the run.**
   - **Cues.** All seven are `"form": "phrase"` and none is set by hand: 0 / 402 / 738 / 1095 / 1415 / 1686 / 1899.
   - **Words.** The plan sets no object word, so every word anchor came from the narration by decision 0047.
   - **The approved cut** was read only by the report, as `--reference`.
   - **Set in the plan.** 24 reveals were set there, all wipes: 14 from the Wave 3 plans (003–005) and 10 chosen by the owner after run 2. Neither the plan nor the run took a value from the approved cut.
4. **The report repeats.** Two `--whole-video --reference` runs on the export give byte-identical `motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json`. Only `run-stats.json`, the wall-clock, differs. Without its `wholeVideo` and `reference` blocks, the JSON is identical to the produce command's own report.
5. **Time (decision 0002).** Time has no pass threshold here, because no earlier Week 1 production time was recorded.
   - **Render wait.** The produce command measured 16.85 minutes: export 10.67, report 5.74, the fits 0.33, transcription 0.08, freeze 0.03.
   - **The two reference reports** took 9.38 and 9.41 minutes outside the produce command. They are not in the run log, so they are not in that total.
   - **Hands-on time** is in `run3/time-log.json`: **20 minutes**. Artwork preparation is 15, carried over from C063. Motion cleanup is 5, the owner's estimate for choosing option B. Cue timing and revision are 0, since no cue or word was set by hand.
6. **Nothing was tuned in C070.** No code, threshold, rule or art changed in this card. The one code change, tracing coloured lines, is C072's, with its own decision record (0050). Decisions 0002, 0029, 0037 and 0046 are not changed.

## Consequences

- **0002's measurement is now on record:** the first full production, its result and its time, with the stops along the way. The result is Fail, so this run is not evidence that the pilot workflow can produce Week 1 to the Wave 3 gates without further work.
- **The three failing rows have causes the report names, and none is fixed here.**
  - **003.** Its whiteboard, drawn by the pen in Waves 3 and 4, is now wiped to make the scene fit, so the pen spends most of its time low on `05-arms-hands`.
  - **006.** Only its whiteboard is drawn, high in the frame, in a 7.1 s window.
  - **007.** Its title words hold the hand low.

  The approved cut itself would read outside the hand-height gate in two scenes, 002 (65.1%) and 005 (43.6%). That is reference only, not a gate.
- **Ways forward**, each the owner's choice:
  - another plan change and run, with its minutes logged;
  - a card for the density (scenes 001, 002 and 006 hold 3–4 times more line art than their windows allow at the pace ceiling);
  - a card for the hand-height gate on whole videos.
- **Scenes 001, 002 and 006 have no sync targets.** `sync-targets.md` defines them for the excerpt's 003–005 only. Their object starts are listed and not graded. Their approved-start column comes from the excerpt's targets, which are on a different timeline, so it says nothing about Week 1.

## Not verified

- **How the video looks.** Nobody has watched it. The Fail and every row are the report's.
- **Export repeatability.** The video was exported once. The report was run twice, on that one export.
- **The density probe** ran the fit in memory on run 2's saved project. It was not a full export.
