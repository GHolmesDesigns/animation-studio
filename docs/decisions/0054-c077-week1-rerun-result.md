# 0054. C077 Week 1 re-run result is Fail

Status: proposed

Date: 2026-11-20

PRD sections affected: 15, 16

Cites decisions [0049](0049-c070-week1-full-production-result.md), [0050](0050-trace-a-layer-drawn-only-in-coloured-lines.md), [0051](0051-dense-scene-fit-drawing-share.md), [0052](0052-whole-video-grades-every-word-anchored-start.md) and [0053](0053-whole-video-hand-height-band.md). It also cites the C074 addendum in [0043](0043-anchored-fit-spare-time-between-runs.md), which lifts the pen between distant fill sweeps. It does not change 0049. C070's result and time stay as recorded.

## Context

C077 ([#160](https://github.com/GHolmesDesigns/animation-studio/issues/160)) produces the whole Week 1 video again after Wave 6 and scores it the way C070 was scored. The rules in force are C070's, with two replacements: median hand height on a whole-video report is 43–66% (decision 0053, built by C079), and every word-anchored object's start is graded (decision 0052, built by C075). The drawing cap is 80% (decision 0051, built by C078).

The numbers, hashes and file paths are in the scorecard section "Wave 6 Week 1 re-run (C077)". The runs are outside the repository, in `pilot-eval-c077/week1-rerun/`. Code is `main` `7876d7e`.

| Run | Plan | Outcome |
| --- | --- | --- |
| 1 | v1 (`5a9e83f4…`): C070's plan v1, opening phrases, `"phrase": null` for 007, the 14 Wave 3 wipes | Stopped at `fit`, scene 001. 80% of the window is 10.72 s. The scene needs more than that (`duration.too-dense`) |
| 2 | v2 (`af7b3842…`): v1 plus the eight wipes the fit still needs | **Completed.** Exported, then scored twice with `--whole-video --reference` |

A read-only probe on run 1's saved project tried every subset of C070 option B's ten wipes. The fewest that fit are the eight decision 0051 named: 001's three, 002's `10-desk-front` and `20-whiteboard` (not `30-calendar-plant-shelf`), and 006's three. Scene 003 fits with its whiteboard still drawn. Scenes 004, 005 and 007 fit with no added wipe. Those eight are the only change from plan v1.

## Decision

1. **The C077 result is Fail.** Run 2 completed. Two scenes fail a graded row under the rules in force:
   - **006:** median hand height 76.4%, above 66%. `20-whiteboard` also starts 39 frames after the word "A" (frame 1701 to 1740). The tolerance is 15 frames, and the row is not a pen wait.
   - **007:** median hand height 32.2%, below 43%. 007 has no words of its own, so the row grades.
2. **Two of C070 run 3's failing rows now pass.**
   - **003** median hand height is 51.5%. Its whiteboard is drawn, not wiped.
   - **006** has 0 jumps over 150 px with a lift under 2 frames. C070 run 3 had 3.
3. **The rest of the Pass condition passes.**
   - **Scenes 001, 002, 004 and 005** pass every graded row. Scene 002's hold is 1.87 s, which would fail the 2.0 s gate, and the row is report-only (decision 0045).
   - **Sync (decisions 0045 and 0052).** 28 word-anchored starts are graded. 27 are within 15 frames. The one miss is 006 `20-whiteboard`. Ten drawings that waited for the pen are listed and not graded. The longest wait is 5.10 s (003 `06-screen-windows`). Scene 007's three objects read "not tied to a word".
   - **Final-frame SSIM** is 0.9962–0.9997 in every scene.
   - **All six whole-video checks pass.** The video has 2,156 frames, the narration's length.
   - **No approved-cut timing went into the run.** All 14 cue entries across the two runs are phrase cues, none set by hand. The plan sets no object word. The approved cut was read only by `--reference`.
4. **The report repeats.** The two `--whole-video --reference` runs are byte-identical in `motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json`. Only `run-stats.json` differs.
5. **Time.** Nothing is carried over from C070. Hands-on time is 5 minutes, all motion cleanup, in `run2/time-log.json`. Render wait on run 2 is 9.82 minutes. The two reference reports took 5.95 and 5.96 minutes and are not in the run log.
6. **Nothing was tuned in C077.** No code, threshold, rule or art changed. Decisions 0049, 0051, 0052 and 0053 are not changed.

## Consequences

- C070's Fail stands. This run does not replace it.
- The density cap and the fill-sweep lifts removed two of the four failing rows from run 3. They did not bring 006 or 007 inside 43–66%, and 006's whiteboard, now the only object still drawn by the pen in that scene, misses its word.
- A later card can take those two rows. This card does not.

## Not verified

- How the cut looks. Nobody has watched it. The Fail and every row are the report's.
- Export repeatability. The video was exported once. The report was run twice on that export.
