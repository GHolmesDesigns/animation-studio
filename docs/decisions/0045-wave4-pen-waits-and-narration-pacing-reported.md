# 0045. Pen waits and narration-timed pacing are reported, not graded

Status: accepted

Date: 2026-11-17

PRD sections affected: TL-04, AN-06

The owner answered three plain-English questions in chat on 2026-11-17, after the C055 re-run on `main` (commit `3a048a0`) was recorded as Fail. This record writes the answers down as the grading rules for Wave 4 and says what they change. **Nothing is built yet:** the change to the motion report is card C061 ([#130](https://github.com/GHolmesDesigns/animation-studio/issues/130)).

It builds on [0029](0029-c029-wave2-matched-comparison-pass.md) and [0037](0037-wave3-motion-result-pass.md) (the C029 and Wave 3 Passes, whose gates it leaves alone), [0031](0031-object-reveal-without-pen.md) (one pen; wipes, fades and pops take no pen turn), [0035](0035-c040-wave3-automated-rescore.md) (the automated report is the record), [0041](0041-c056-wave4-sync-conflict-policy.md) (the word start is the gate target, with the 15-frame tolerance), [0042](0042-wave4-pen-busy-wait-rule.md) (a later object waits for the pen) and [0043](0043-anchored-fit-spare-time-between-runs.md). It reverses answer 1 of 0042 (see "Reverses answer 1 of decision 0042"). It does not change the C055 result recorded in proposed decision 0044 ([PR #117](https://github.com/GHolmesDesigns/animation-studio/pull/117), not on `main`) or proposed decision 0040 (same pull request, the first run's stop record).

## Context

The C055 re-run fitted every scene, exported both cuts (986 frames each) and scored them with `scripts/motion-report.mjs` and unchanged thresholds. Proposed decision 0044 records the result as Fail. The figures below were checked against the one-page reports in `pilot-eval-c055-rerun/reports/` (outside the repository, read only) on 2026-11-17.

- **Seven first-cut start rows are late, and every one is a wait for the single pen.** Video start against the word, in frames: scene 003 `04-torso` +35 and `05-arms-hands` +53; scene 004 `02-arm-mug` +20, `03-torso` +55 and `04-legs` +86; scene 005 `02-arms-mug` +20 and `03-torso` +40. The fit's own wait list gives the cue waits (31.3, 47.3, 15.15, 49.45, 84.7, 8.35 and 38.1 frames) and the object each waited behind. No object that started on its word failed. 17 of the 24 gated first-cut rows pass. The revised cut's scenes 003 and 004 show the same five late rows of their 14.
- **Ten Wave 3 pacing rows fail across both cuts.** Scene 003: hold on the finished picture 0.33 s (gate at least 2.0 s). Scene 004: drawing share 92.5% first cut and 80.8% revised (gate 30–80%), hold 0.13 s and 1.57 s, longest stall while drawing 3.00 s (gate at most 1.5 s) and hand on screen 49.8% and 49.5% (gate at least 55%). Scene 005 passes every row on both cuts.
- **What passes:** final-frame SSIM 0.9975 to 0.9983 (gate 0.95), jumps over 150 px with a lift under 2 frames 0, speed p50 and p90, median hand height and character-first, in every scene.
- **A read-only probe (recorded in proposed decision 0044, commit `ae5c85d`)** showed that no fit change alone clears the hold and stall rows with the anchors and reveal modes as chosen. Reserving the 2 s hold makes the fit refuse scene 003, and scene 004's last word (`worked.`, frame 676) is 14 frames before the first cut's scene end at 690.

The causes sit in the rules, not in a fit defect. One pen draws one thing at a time, so objects tied to one word, or to words that arrive while the pen is busy, start one after another. And in a cut whose objects are timed to the spoken words, how long the finished picture holds and how quiet a stretch is are set by when the words are spoken.

Decision 0042 kept a late start as a miss because scoring waited objects separately, or reporting a wait without counting it, "would each change what the gate measures" and needed the owner's explicit words. The owner has now given them.

## Owner answers (2026-11-17)

The owner answered in plain English, and each answer was a yes to the change.

1. **Late starts.** The question: seven drawings start 0.7 to 2.9 s after their word because one pen draws one thing at a time; today each late one counts as a miss. Answer: "Grade only the first drawing on each word. The first drawing on a word must start within 0.5 s of it. The ones after it start the moment the pen is free, and the report still lists each wait, but it is not a miss." This changes what the sync check measures. The owner said so and said yes.
2. **Pen waits.** The question: scene 003 `05-arms-hands` starts 1.8 s after its word `work`, and scene 004 `04-legs` starts 2.9 s after `built`. Each is the first drawing on its own word, but the pen was busy with the drawings from the word before. Should such a wait also not be a miss? Answer: "Yes, any wait for the pen is reported, not a miss. Only a drawing that starts late while the pen was free counts as a miss. Every wait is still listed with its word, length and which drawing held the pen." The owner was told this makes the sync check more lenient: it can no longer fail for pen waits, only for a late start with a free pen.
3. **Pacing rows.** The question: scenes 003 and 004 end with a short hold (0.13 to 1.57 s, gate 2 s), have a 3 s quiet stretch (gate 1.5 s) and show the hand about half the time (gate 55%); these come from when the words are spoken. Answer: "Report them but don't grade them. Hold, quiet stretch, drawing share and hand on screen still appear in the report for these scenes but cannot fail the result. Speed, jumps, final-frame match and the sync check still grade."

## Decision

The rule, as the motion report will grade it once C061 is built:

1. **A drawn object is graded against the 15-frame word gate only when the pen was free at its word.** Answers 1 and 2 together: an object that waited for the pen is not graded; an object for which the pen was free at its word is graded as before, and a start more than 15 frames after the word is a miss (`late`). The first drawing on a word, with the pen free, is graded. The drawings after it on that word, and a drawing whose word arrives while the pen is busy with an earlier word's objects, are waits.
2. **Every wait is listed and none is a miss, however long.** For each wait the report prints the word (number and text), the word's start frame, the actual start, the wait in frames and seconds, and the object that held the pen. Nothing is rounded away. The approved-start columns stay reference only.
3. **Objects that take no pen turn are graded as today.** A wipe, fade or pop starts on its word (decision 0031, C054), so it is not waiting for the pen. More than 15 frames late still fails.
4. **Only the 15-frame comparison is waived.** A drawn object with no word anchor, with more than one word, or with no measurable video start still fails as it does today.
5. **In a scene with at least one word-anchored object, four pacing rows are report-only:** drawing share, hold on the finished picture, longest stall while drawing, and hand on screen while drawing. Each prints its value, marked report-only, and cannot fail the scene. Speed p50 and p90, jumps over 150 px with a lift under 2 frames, median hand height, character-first and final-frame SSIM keep grading, and so does the sync check under rules 1 to 4.
6. **A scene with no anchors scores exactly as before.** The C048 cuts and every Wave 3 report keep their results, and C061 must show its report JSON is byte-identical to today's.
7. **How the report tells that the pen was busy at a word is for C061 to settle.** The card proposes reading the project's timeline (the strokes the pen draws, in project ticks, against the word's tick) with no video needed. If the report cannot decide for a scene, it exempts nothing: that scene is graded as today.

| Row in a scene with a word-anchored object | Before | Under this decision |
| --- | --- | --- |
| Start of a drawn object, pen free at its word | Graded, 15 frames | Graded, 15 frames |
| Start of a drawn object that waited for the pen | Graded, 15 frames | Listed, not graded |
| Start of a wipe, fade or pop | Graded, 15 frames | Graded, 15 frames |
| Drawing share, hold, longest stall, hand on screen | Graded | Value shown, report-only |
| Speed p50 and p90, jumps, median hand height, character-first, final-frame SSIM | Graded | Graded |

## What does not change

- The 15-frame (0.5 s) tolerance and every threshold: drawing share 30–80%, hold at least 2.0 s, longest stall at most 1.5 s, speed p50 at most 5,700 and p90 at most 12,600 px/s, jumps 0, hand on screen at least 55%, median hand height 45–65%, final-frame SSIM at least 0.95. The rows that become report-only keep their thresholds in the report.
- The paced fit, its pace ceiling, lift floors, 30–65% band and 2 s hold; the anchors; the reveal modes; the numbered draw order; the sync-target table and its approved starts. The fit still decides who waits and for how long (0042, items 1 to 6), and there is still no cap on a wait (0042, answer 4).
- The C029 matched-revision Pass (0029) and the Wave 3 motion Pass (0037). They stay valid for the runs they scored. This record is not evidence for or against either.
- The project file and its schema. C061 adds report fields only, and only in scenes that have anchors.

## Reverses answer 1 of decision 0042

Decision 0042, owner answer 1, said that a late start still counts against the 15-frame word gate: "a waited object that starts more than 15 frames after its word reads Fail", and it kept "reporting the wait but not counting it" out because that would change what the gate measures. **This record reverses that answer.** A late start now counts as a miss only when the pen was free at the word. The reason is the owner's answers above, given after the C055 re-run showed that every late row was a pen wait, which the single-pen rule makes unavoidable when objects share a word or follow each other.

Answers 2, 3 and 4 of 0042 stand, and its decision items 1 to 6 are unchanged. The wait is still reported with its word, how late and which object held the pen; this record changes where it counts. The third bullet of 0042's Consequences ("a wait longer than 15 frames reads Fail") no longer holds. 0042 gets a short pointer to this record.

## What applying it changes

Scoring the same exports under these rules gives a different result from the rules in force when they were scored, and the record says so plainly:

- **C055 is expected to read Pass under these rules, and it remains Fail under the rules in force when it was run** (0041 and 0042, and the Wave 3 gates). The C055 record, when it is written after C061, must state both results and say that the cuts did not change: the same exports, the same fits, the same anchors and the same measured numbers. Only the grading rule changed.
- **Expected re-score** (a prediction from the existing reports, see "Not verified"):
  - First cut: 24 gated start rows, 17 graded and all passing (scene 003 `02-head` at +15 sits exactly on the gate), and the 7 pen waits listed with their lengths. Revised cut scenes 003 and 004: 14 gated rows, 9 graded and passing, 5 waits listed. Scene 005 on the revised cut is reported, not scored: 8 graded and passing, 2 waits listed.
  - Pacing: the ten failing rows keep their values and read report-only. Every other Wave 3 row already passes.
  - Every scene would read Pass on both cuts, and the Wave 4 sync result would read Pass under these rules.
- **That Pass is not a visual result.** Nobody has watched either cut. The hold of 0.13 s on scene 004's first cut, the 3 s stretch with nothing drawn and the hand on screen about half the time are what the cut does. The owner chose not to grade them; that is not evidence that the pacing is good.

## Consequences

- **C061 ([#130](https://github.com/GHolmesDesigns/animation-studio/issues/130)) builds this.** It changes the motion report's scoring and the docs that describe it, nothing in the fit and no threshold. It starts after this record merges and comes before the C055 re-score. Until C061 lands, `docs/pilot/sync-targets.md`, `docs/pilot/motion-targets.md` and the scoring rules in `docs/pilot/comparison-scorecard.md` describe the report as built, under 0041 and 0042; C061 updates them in its own pull request.
- **PR #117 and proposed decision 0044 are not changed by this record.** They keep the Fail under the rules then in force. After C061 lands, the C055 re-score records both results. Which record carries the new Pass (an update to the proposed record or a new one) is not decided here.
- **The sync check can no longer fail for a pen wait.** A change that made the pen wait much longer would show only in the wait list, not as a Fail. The owner accepted that when told it makes the check more lenient. A late start with a free pen still fails.
- **Pacing can no longer fail a narration-timed scene.** A scene with a very short hold or a long quiet stretch reads Pass if every graded row passes, and the report still prints the numbers. Pacing rows in scenes with no anchors still grade.

## Not verified

- **The expected Pass is a prediction from the existing reports, not a run.** No report was run under these rules, because the change is not built. The counts above come from the one-page reports and `score.md` of the re-run, and from a scratch probe (below).
- **The pen-busy test is only proposed.** A read-only scratch script outside the repository read both C055 project folders and applied the card's test to each anchored drawn object. It named exactly the seven first-cut late rows as waits (and the same seven on the revised cut), with wait lengths and held-by objects equal to the fit's, and found the three objects that start on their word free. It was not run inside the report and read no video, so the test's edge cases are untested: a word landing as the previous object finishes, and a pen already travelling to the object.
- **Nobody has watched either cut.** This record makes no visual claim about the C055 exports.
- **Export repeatability and the result under any later change are untested.** The re-run ran each report twice on one export per cut. The exports were not repeated.
- **PR #117's figures were read from its evidence files, not recomputed.** Hashes and the full per-object tables are on that pull request.
