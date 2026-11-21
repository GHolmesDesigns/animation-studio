# 0056. C081 Week 1 re-run result is Pass

Status: accepted

Date: 2026-11-21

PRD sections affected: 15, 16

Cites decisions [0054](0054-c077-week1-rerun-result.md) and [0055](0055-c080-clear-006-007-rows.md). It does not change [0049](0049-c070-week1-full-production-result.md) or 0054. C070's and C077's results and times stay as recorded.

## Context

C081 ([#171](https://github.com/GHolmesDesigns/animation-studio/issues/171)) produces the whole Week 1 video again after Wave 7 and scores it the way C077 was scored. The rules in force are C077's: median hand height on a whole-video report is 43–66% (decision 0053), every word-anchored object's start is graded (decision 0052), and the drawing cap is 80% (decision 0051).

The plan starts from C077 plan v2 and applies only the reveal changes decision 0055 chose: wipe every layer in scene 006 (006 D), and wipe `30-title-words` left to right in scene 007 (007 B). No `cueTicks`, no `cueWord`, and no timing from the approved cut.

The numbers, hashes and file paths are in the scorecard section "Wave 7 Week 1 re-run (C081)". The run is outside the repository, in `pilot-eval-c081/week1-rerun/`. Code is `main` `b519b51`.

| Run | Plan | Outcome |
| --- | --- | --- |
| 1 | v3 (`6055c408…`): C077 plan v2 plus 006 D and 007 B | **Completed.** Exported, then scored twice with `--whole-video --reference` |

## Decision

1. **The C081 result is Pass.** Run 1 completed. Every scene passes every graded row under the rules in force.
   - **006:** median hand height is `na` because the pen draws nothing (no `fail` on that gate). All four word-anchored starts Pass within 15 frames (drifts +1 / +4 / +9 / +14), including `20-whiteboard`, which failed late by 39 frames in C077.
   - **007:** median hand height 59.2%, inside 43–66%. The three objects stay not tied to a word.
2. **C077's two failing rows now pass.** Scenes 001–005 match C077 run 2 at the printed precision on every graded row. Only 006 and 007 move, and both move to Pass.
3. **The rest of the Pass condition passes.**
   - **Sync (decisions 0045 and 0052).** 28 word-anchored starts are graded; all 28 Pass. Ten drawings that waited for the pen are listed and not graded. The longest wait is 5.10 s (003 `06-screen-windows`). Scene 007's three objects read "not tied to a word".
   - **Final-frame SSIM** is 0.9962–0.9997 in every scene.
   - **All six whole-video checks pass.** The video has 2,156 frames, the narration's length.
   - **No approved-cut timing went into the run.** All 7 cue entries are phrase cues (007's `"phrase": null`), none set by hand. The plan sets no object word. The approved cut was read only by `--reference`.
4. **The report repeats.** The two `--whole-video --reference` runs are byte-identical in `motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json`. Only `run-stats.json` differs.
5. **Time.** Nothing is carried over from C070 or C077. Hands-on time is 2 minutes, all motion cleanup (applying the two C080 reveal changes to the plan), in `run1/time-log.json`. Render wait on run 1 is 9.87 minutes. The two reference reports took 6.06 and 5.93 minutes and are not in the run log.
6. **Nothing was tuned in C081.** No code, threshold, rule or art changed. Decisions 0049, 0054 and 0055 are not changed.

## Consequences

- C070's Fail and C077's Fail stand. This run does not replace them.
- The Wave 7 plan-only reveals clear the last two graded Fail rows from C077 under the same gates.
- A visual review is not part of this Pass. Nobody has watched the cut for this card's gates.

## Not verified

- How the cut looks. Nobody has watched it. The Pass and every row are the report's.
- Export repeatability. The video was exported once. The report was run twice on that export.

## Addendum — Owner review of the C081 cut (C082)

Date: 2026-11-21

Card C082 ([#174](https://github.com/GHolmesDesigns/animation-studio/issues/174)) records that the owner (Garnie Holmes) watched `pilot-eval-c081/week1-rerun/run1/week1_full.mp4` (SHA-256 `7B73F362C110A9E7640FDB28BBC4F6DB52A3524A22B1EB6CA0996BB75CE17717`) on 2026-11-21. The verdict, word for word, was **Looks good.** Scene 006 has no pen strokes (every layer wiped, decision 0055); the owner accepts how that looks.

This review is not a gate. It does not change this decision's result, consequences, rows, or time. The Pass and every graded row remain the report's. Export repeatability stays not verified.
