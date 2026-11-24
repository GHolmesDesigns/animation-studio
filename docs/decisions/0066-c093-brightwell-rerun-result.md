# 0066. C093 Brightwell re-run result is Fail

Status: proposed

Date: 2026-11-23

PRD sections affected: 15, 16

Cites decisions [0002](0002-measure-revision-before-full-production.md), [0061](0061-c087-brightwell-production-result.md), [0062](0062-c088-brightwell-revision-not-run.md), [0063](0063-consistent-contour-weight.md), [0064](0064-wipe-between-scenes-and-hold.md) and [0065](0065-reference-breaks-without-a-blank-page.md). 0065 is C092's record. It does not change 0002, 0061, 0062, 0063, 0064 or 0065. C087's result, rows and time stay as recorded. C088's 9 revision minutes stay as recorded.

## Context

C093 ([#195](https://github.com/GHolmesDesigns/animation-studio/issues/195)) produces Brightwell again under decisions 0063 and 0064, grades it with C087's gates, and puts the approved cut beside the result as reference only. Code changes are out of scope. A stop is kept, named, and not patched with an in-scene wipe.

Plan v3 gives each scene its opening phrase and no reveal. The four plan wipes from C087's plan v2 are not carried over. A layer the pen cannot draw is listed as `sceneWipeLayers` and comes in with the scene wipe (decision 0064). The run stopped at `fit` on scene 001, before export. There is no C093 cut. The report was then run on C087's run 3 export with `--reference`, twice, and those rows are marked as reference for C087's cut.

The numbers, hashes and file paths are in the scorecard section "Wave 8 Brightwell re-run (C093)". The run is outside the repository, in `pilot-eval-c093/`. Produce used repository HEAD `caa0191`.

## Decision

1. **The C093 result is Fail.** Run 1 stopped at `fit`, scene 001, code `duration.too-dense`. The pen needs 8.61 s (5,166 ticks) and the pace ceiling leaves 4.99 s (2,992 ticks, 80% of the narration window). The three layers are `02-roof-drain` (7,964.8 px, 3.42 s), `03-house` (5,682.5 px, 1.73 s) and `04-sidwalk-flowers` (8,182.5 px, 3.45 s). `01-rain` is a scene-wipe layer (`input.no-line-art`) and is not in that sum. No layer was wiped inside the scene. The fit stopped on the pace ceiling, so the 15-frame hold was not reached. Scene 003 was not reached. Nothing was exported, so no scene row, start row, pen wait or final-frame SSIM was graded for this run.
2. **The plan did not set a cue or a reveal by hand.** All 8 cues are phrases with `setByHand: false`. The plan has no `cueTicks`, no `cueWord`, no object `word` and no in-scene reveal. Path proposal left 26 of 30 layers on the pen and named four scene-wipe layers: `01-rain`, `41-logo`, `51-logo` and `71-logo`.
3. **The approved cut is reference only.** It does not set a Pass or Fail. The report on C087's run 3 export matches all 8 scenes. No segment and no scene is unmatched. Each reference start is given in the approved cut's frames and, through the offset measured at that scene, in narration time. Scene 001's reference start is frame 0, the opening blank run. The logo splash stays inside that segment (decision 0065), so its narration time is 2.01 s before the narration's start.
4. **Time (decision 0002).** This card's hands-on time is 19 revision minutes in `run1/time-log.json`, from 21:36 to 21:55. Render wait is the refused fit, read from `run1/run-log.json`. The two `--reference` reports are outside the run log. C087's 35 minutes and C088's 9 minutes are not rewritten. The scorecard adds them to this card's revision minutes. The owner's re-save of the PSD and the scene 008 re-export were not logged as artwork-preparation minutes, and they are not estimated. The approved cut's hands-on time was not logged, and it is not estimated. The owner did not give the cut's maker or tool.
5. **Nothing was tuned in C093.** No code, threshold, rule or Brightwell art changed in this card. Decisions 0002, 0061, 0062, 0063, 0064 and 0065 are not changed. Decision 0061 and the C087 scorecard section are not edited. C087's `run3/time-log.json`, `run3/run-log.json` and `run3/report-whole-1/motion-report.json` still hash to the values in that section.

## Consequences

- Decision 0002's Brightwell revision, after C088's stop, is this Fail: scene 001 cannot be drawn inside its narration window once in-scene wipes are refused.
- There is no revised cut to send. The owner decides what is delivered.
- The approved cut's scene starts and hand heights are on record beside C087's cut. They are not a grade.

## Not verified

- How a C093 cut would look. None was exported. The reference rows are the report's. It is also not verified whether Bulb & Board would accept a later cut.
