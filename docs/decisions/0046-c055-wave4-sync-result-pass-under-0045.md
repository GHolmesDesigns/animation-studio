# 0046. C055 Wave 4 sync result is Pass under decision 0045, and Fail as run

Status: accepted (owner sign-off 2026-11-18)

Date: 2026-11-17

PRD sections affected: TL-04, AN-06

Cites decisions [0029](0029-c029-wave2-matched-comparison-pass.md), [0037](0037-wave3-motion-result-pass.md), [0040](0040-c055-wave4-sync-result-fail.md), [0041](0041-c056-wave4-sync-conflict-policy.md), [0042](0042-wave4-pen-busy-wait-rule.md), [0043](0043-anchored-fit-spare-time-between-runs.md), [0044](0044-c055-wave4-sync-rerun-fail.md) and [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md). This result is separate from the C029 matched-revision Pass (0029) and the Wave 3 motion Pass (0037); neither is changed.

This record states the Wave 4 sync result for C055 twice, because the same cuts score differently under two sets of rules. **Under decision 0045 it is Pass. Under the rules in force when the re-run was scored (0041, 0042 and the Wave 3 gates) it is Fail**, and decision 0044 stays the record of that as-run result. The numbers and hashes are in the "Re-score under decision 0045" subsection of `docs/pilot/comparison-scorecard.md`.

## Context

Decision 0044 recorded the C055 re-run (2026-11-17, on `main` at `3a048a0`) as Fail: 7 of 24 gated first-cut start rows late, 5 of 14 on the revised cut's scenes 003 and 004, and ten Wave 3 pacing rows failing. Every late row was a wait for the single pen. The owner then answered three questions in chat and accepted decision 0045: a drawing that waits for the pen is reported, not a miss, and four pacing rows are report-only in scenes timed to the narration. C061 ([#130](https://github.com/GHolmesDesigns/animation-studio/issues/130), PR #132) built that into the motion report and is on `main` at `b511915`. Decision 0045 said the C055 record, written after C061, must state both results and say that the cuts did not change.

The re-score used the existing exports. It re-hashed the two MP4s and the two saved `project.json` files before anything ran, and all four equal the hashes in the re-run's `run-summary.json` and on the scorecard. It then ran the merged `scripts/motion-report.mjs` on each export with the same arguments as the re-run's runner, twice per cut. No cut was re-exported and no scene was re-fitted, and `pilot-eval-c055-rerun/`, `pilot-eval-c055/` and `pilot-eval-c040/` were only read.

## Decision

1. **The Wave 4 sync result for C055 is Pass under decision 0045, and Fail under the rules in force when the re-run was scored.** The card's Pass condition (every gated first-cut row passes, and every non-005 revised-cut row passes) is met under 0045 and was not met as run.
2. **The Pass is a change of grading rule, not of the cuts.** The two exports, the fitted projects, the anchors and the narration words are the ones decision 0044 scored. Every measured value in the new reports (video starts, drifts, speeds, hand heights, shares, holds, stalls and SSIM) is identical to the as-run reports. A field-by-field comparison found 51 differing fields per cut, and all 51 are grading fields: `result`, `reason`, `note`, and the new `penWaits` and `anchoredGrading`. `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json` are byte-identical to the as-run files on both cuts.
3. **Start rows.** First cut: 24 gated rows, 17 graded and passing, 7 pen waits listed and not graded. Revised cut, scenes 003 and 004: 14 gated rows, 9 graded and passing, 5 waits. Revised cut, scene 005 (reported, not scored, because the revision moves that scene): 10 rows, 8 graded and passing, 2 waits. The seven waits are the seven objects that were `late` as run, with the same "held by" object as the fit's wait list: scene 003 `04-torso` +35 and `05-arms-hands` +53, scene 004 `02-arm-mug` +20, `03-torso` +55 and `04-legs` +86, scene 005 `02-arms-mug` +20 and `03-torso` +40 frames from their word. The longest is 2.9 s. None is a miss under 0045. No graded row fails, and scene 003 `02-head` passes at exactly +15 frames with no margin.
4. **Scene results.** Every scene reads Pass on both cuts (six entries; all six read Fail as run). The rows that still grade (speed p50 and p90, jumps over 150 px with a lift under 2 frames, median hand height, character first and final-frame SSIM of 0.9975 to 0.9983) all read Pass. Jumps are 0 in every scene.
5. **The four pacing rows are report-only, and ten of them would still read Fail at the Wave 3 gate.** Drawing share, hold on the finished picture, longest stall and hand on screen keep the values of the as-run report: scene 003 hold 0.33 s on both cuts, and scene 004 drawing share 92.5% (first cut) and 80.8% (revised), hold 0.13 s and 1.57 s, longest stall 3.00 s on both and hand on screen 49.8% and 49.5%. The report prints each with a "would read" note. The owner chose not to grade them (0045, answer 3); that is not evidence that the pacing is good.
6. **Nothing was tuned.** No code, threshold, anchor, word pick, fit rule, reveal mode or sync-target value changed in this record or the pull request that carries it.
7. **Report repeatability.** The two passes of the re-score are byte-identical on all five files per cut (`motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png`, `flagged-frames.json`). The hashes are on the scorecard.
8. **Decision 0044 stays the as-run record.** It is not edited except for a one-line pointer to this record at its top, and it is not superseded. Decision 0045 and the other earlier records are not edited. Decision 0040 stays the first run's stop record.

## Consequences

- C055's Wave 4 sync result is Pass under decision 0045 and Fail as run. Both stay on the record, with the scorecard subsection as the place where the numbers sit side by side. The owner signed off on this record and its two one-page reports (`pilot-eval-c055-rescore/reports/first-cut/motion-report.md` and `reports/revised-cut/motion-report.md`) on 2026-11-18. What follows is the owner's choice. It does not close Wave 4 by itself.
- The sync check can no longer fail for a pen wait, and pacing can no longer fail a narration-timed scene (0045, consequences). A reader of the Pass should read the wait list and the report-only rows beside it.
- The C029 Pass (0029) and the Wave 3 Pass (0037) remain valid for the runs they scored. They are not evidence that C055 passed, and this Pass is not evidence for or against them.
- A follow-up is suggested and not started: the report's summary table prints only "Pass" for a scene such as scene 004 (hold 0.13 s), and the report-only marking appears only in the scene's own section, so a reader scanning the summary could miss it. It would be a small change to the report's Markdown and needs its own card.

## Not verified

- **Nobody has watched either cut.** This record makes no visual claim. The Pass is a result of the grading rule applied to measured numbers, and the measured numbers are the ones that read Fail as run.
- **Local evidence only.** The hashes, reports and comparisons were produced on one machine. Remote CI on the pull request is separate, and nothing here is owner-run evidence yet.
- **The pen-wait test and the unchanged-report check were exercised on these exports only.** They ran on the two C055 exports here, and on C061's own fixtures and tests and the C048 exports C061 compared. A different set of anchors could reach a case not seen here.
- **Export repeatability is untested.** Each report was run twice on one export per cut; the exports were not repeated.
- **The causes named in decision 0044 were not re-checked.** Nothing in the fit was probed or changed.
