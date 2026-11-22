# 0059. C085 Week 1 fewest-wipes run is Fail

Status: proposed

Date: 2026-11-22

PRD sections affected: 15, 16

Cites decisions [0056](0056-c081-week1-clear-rerun-result.md), [0057](0057-dense-scene-lift-options.md) and [0058](0058-propose-fewest-density-wipes.md). It does not change [0049](0049-c070-week1-full-production-result.md), [0054](0054-c077-week1-rerun-result.md) or 0056. C070's, C077's and C081's results and times stay as recorded.

## Context

C085 ([#177](https://github.com/GHolmesDesigns/animation-studio/issues/177)) produces the whole Week 1 video again under decision 0058 and scores it the way C081 was scored. The rules in force are C081's: median hand height on a whole-video report is 43–66% (decision 0053), every word-anchored object's start is graded (decision 0052), and the drawing cap is 80% (decision 0051). Decision 0058 proposes the fewest default left-to-right wipes when a scene is `duration.too-dense`.

Plan v4 starts from C081 plan v3. It keeps the opening phrases, `"phrase": null` for 007, and the character flags. It keeps one reveal, 007's `30-title-words` wipe (decision 0055's 007 B). It drops the other 23 wipes, including every layer in scene 006, so the rule proposes the density wipes. No `cueTicks`, no `cueWord`, and no timing from the approved cut.

The numbers, hashes and file paths are in the scorecard section "Wave 8 Week 1 fewest-wipes run (C085)". The run is outside the repository, in `pilot-eval-c085/week1-fewest-wipes/`. Code is `main` `8e8d4b1`.

| Run | Plan | Outcome |
| --- | --- | --- |
| 1 | v4 (`e8fb8eb9…`): C081 plan v3 with 23 wipes removed and 007's title wipe kept | **Completed.** Exported, then scored twice with `--whole-video --reference`. Two graded rows fail |
| 2 | the same plan | **Completed.** `project.json` and `week1_full.mp4` are the same bytes as run 1 |

No plan reveal was changed after the failing rows. The card allows the owner to change one, for example to restore decision 0055's 006 D. This card does not.

## Decision

1. **The C085 result is Fail.** Run 1 completed. There was no refusal. Two scenes fail a graded row under the rules in force:
   - **003:** median hand height 36.7%, below 43%. `05-arms-hands` holds the hand at 22.2% for 83 frames. The rule wiped `06-screen-windows` and `20-shelf-plant-mug` and left the arms, the laptop and the chair on the pen.
   - **006:** median hand height 70.0%, above 66%. The rule wiped `01-character-desk`, `20-whiteboard` and `30-window`, and left `31-calendar-plant-shelf-chair` drawn. That layer holds the hand at 70.8% for 119 frames.
2. **Scenes 002 and 007 match C081 run 1** at the printed precision on every graded row. Scene 002's two density wipes are the same two C081 wiped. Scene 007 has no density wipe; the plan's title wipe is the only reveal. Scenes 001, 004 and 005 pass every graded row, on different wipes than C081. Scene 004's drawing share is 81.6%, which would fail the 80% gate, and the row is report-only (decision 0045). Holds under 2.0 s in 001, 002, 004 and 005 are report-only for the same reason.
3. **The rest of the Pass condition passes.**
   - **Sync (decisions 0045 and 0052).** 24 word-anchored starts are graded; all 24 Pass. Fourteen drawings that waited for the pen are listed and not graded. The longest wait is 6.40 s (003 `10-chair-desk`). Scene 007's three objects read "not tied to a word". 003 `30-whiteboard` is too small to measure.
   - **Final-frame SSIM** is 0.9962–0.9997 in every scene.
   - **All six whole-video checks pass.** The video has 2,156 frames, the narration's length.
   - **No approved-cut timing went into the run.** All 7 cue entries are phrase cues (007's `"phrase": null`), none set by hand. The plan sets no object word. The only plan reveal is 007's `30-title-words` wipe. The approved cut was read only by `--reference`.
4. **The report repeats, and the export repeats.** The two `--whole-video --reference` runs are byte-identical in `motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json`. Only `run-stats.json` differs. Run 2's `project.json`, `week1_full.mp4`, `proposal.json`, `words.json`, `scenes.json` and built-in motion report are the same bytes as run 1. The run logs differ in their wall-clock fields.
5. **The pen draws 23 of 42 layers.** The rule proposed 18 wipes. C081's saved project draws 18 of 42 (24 wipes). Decision 0057 describes that earlier run as 16 of 40; the count in this record is the object cues in each saved `project.json`.
6. **Time.** Nothing is carried over from C081. Hands-on time is 2 minutes, all motion cleanup (dropping the 23 wipes from plan v3), in `run1/time-log.json`. Render wait on run 1 is 100.35 minutes, of which the seven fits are 90.89 minutes. Scene 005's search took 73.38 minutes. The two reference reports took 6.14 and 6.09 minutes and are not in the run log.
7. **Nothing was tuned in C085.** No code, threshold, rule or art changed. Decisions 0049, 0054 and 0056 are not changed. Decisions 0057 and 0058 are not changed.

## Consequences

- C081's Pass stands. This run does not replace it.
- Letting decision 0058 choose the wipes, with only 007's title wipe pinned, does not clear Week 1. The rule's 18 wipes are not C081's 24, and scenes 003 and 006 fail hand height.
- A later plan can pin a reveal the rule must not propose away. Restoring decision 0055's 006 D is an example the card names. That change is not made here.

## Not verified

- How the cut looks. Nobody has watched it. The Fail and every row are the report's.
