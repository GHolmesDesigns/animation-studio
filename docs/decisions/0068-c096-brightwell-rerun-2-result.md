# 0068. C096 Brightwell re-run under the dense finish is Fail

Status: proposed

Date: 2026-11-24

PRD sections affected: 15, 16

Cites decisions [0002](0002-measure-revision-before-full-production.md), [0063](0063-consistent-contour-weight.md), [0064](0064-wipe-between-scenes-and-hold.md), [0066](0066-c093-brightwell-rerun-result.md) and [0067](0067-dense-scene-finish-trace-longest-faster.md). It does not change any of them. C087's, C088's and C093's results, rows and time stay as recorded.

## Context

C093 stopped on scene 001 (decision 0066). C094 measured the options and the owner chose O+S (decision 0067). C095 built it. C096 ([#202](https://github.com/GHolmesDesigns/animation-studio/issues/202)) produces Brightwell again from plan v3, unchanged, at repository commit `4017a57`, grades it with C087's gates, and puts the approved cut beside it as reference only. The run is outside the repository, in `pilot-eval-c096/`. The numbers, hashes and paths are in the scorecard section "Wave 8 Brightwell re-run 2 (C096)".

## Decision

1. **The C096 result is Fail.** All 8 scenes fit and export at 1,173 frames, the narration's length. The whole-video checks pass. Every speed, jump and final-frame row passes, and median hand height passes in the four scenes where the report found the hand. Scenes 002–008 fail object starts: 23 objects start 21–134 frames after their word against a 15-frame tolerance (decision 0041). Scene 001 passes.
2. **The dense finish worked as built.** Seven scenes were finished under decision 0067 and scene 007 fit and was not touched. The pen traces 58.9–91.8% of contour length in the seven; the rest appear when their layer finishes. No in-scene wipe was added, and no cue was set by hand.
3. **The failing start rows are not caused by the dense finish.** After each incoming wipe the pen waits 21 frames (decision 0064), and the plan sets each scene's cue at its opening word, so the first drawn object starts 20–29 frames late and the objects after it start later on the same word. Scene 007, which no option touches, fails the same way. This is the finding C094 recorded, now on a real run. Decision 0064 or 0041 would have to change for Brightwell to Pass. This record does not choose.
4. **Not investigated.** The report reads 0% drawing share and no hand height in 002, 004, 006 and 008 though the hand is drawing. It repeats C094. A card can look at it.
5. **The approved cut is reference only.** It sets no Pass or Fail. The report matched all 8 scenes.
6. **Time (decision 0002).** This card's hands-on time is 14 revision minutes in `run1/time-log.json`, the session's own, not the owner's. Render wait is 4.09 minutes. C087's 35, C088's 9 and C093's 19 stay as recorded, 77 in all.
7. **Nothing was tuned in C096.** No code, threshold, rule, plan or Brightwell art changed. C093's `run1/` files and C087's `run3/` files still hash to their recorded values.

## Consequences

- Brightwell has a cut of the narration's length for the owner to watch. Frames beside the approved cut are in `pilot-eval-c096/stills/`.
- The owner decides what is delivered. A revised cut that passes needs a decision on the pen lead or the start tolerance first.
- Decisions 0059, 0061, 0062 and 0066 are still proposed.

## Not verified

- How the cut looks beyond the stills, and whether Bulb & Board would accept it. Nobody has watched it for this record.
- The 0% drawing share rows, and MP4 repeatability (the export ran once).
