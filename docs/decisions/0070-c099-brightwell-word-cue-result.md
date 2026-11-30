# 0070. C099 Brightwell re-run under the word cue is Pass

Status: proposed

Date: 2026-11-30

PRD sections affected: 15, 16

Cites decisions [0002](0002-measure-revision-before-full-production.md), [0041](0041-c056-wave4-sync-conflict-policy.md), [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md), [0064](0064-wipe-between-scenes-and-hold.md), [0067](0067-dense-scene-finish-trace-longest-faster.md) and [0069](0069-c097-start-rule-cue-before-word-wipe-layers-at-word.md). It does not change any of them. Earlier Brightwell results, rows and time stay as recorded.

## Context

C096 failed 23 object-start rows (decision 0068). The owner chose to cue each later scene 21 frames before its opening word and to hold scene-wipe layers until that word (decision 0069), and C098 built it. C099 ([#208](https://github.com/GHolmesDesigns/animation-studio/issues/208)) is the first graded run of that build: plan v3, unchanged, at repository commit `bbd5730`, graded with C087's gates, with the approved cut beside it as reference only. The run is outside the repository, in `pilot-eval-c099/`. The numbers, hashes and paths are in the scorecard section "Wave 8 Brightwell re-run (C099)".

## Decision

1. **The C099 result is Pass.** All 8 scenes fit and export at 1,173 frames, the narration's length. The whole-video checks pass and no graded row fails: speed, jumps, final-frame SSIM (lowest 0.9917), median hand height where it is measured (46.7%, 45.6%, 62.1% and 62.2%), and 12 object starts within 15 frames of their word. 18 pen waits are listed and not graded (decision 0045).
2. **Decision 0069's prediction held** for the cues, the fits and the counts of passes, pen waits and failures. 0069 calls them 28 object rows; there are 30. 0069 is not edited.
3. **What the Pass does not cover.** Median hand height is not measured in 002, 004, 006 and 008, where the report still reads 0% drawing share and 0% hand on screen (C097 traced this to the report). It is not fixed here. Pen waits of up to 116 frames (3.9 s) are not graded.
4. **The approved cut is reference only.** It sets no Pass or Fail.
5. **Time (decision 0002).** This card's hands-on time is 4 revision minutes in `run1/time-log.json`, the session's own, not the owner's. Render wait is 3.56 minutes. With the earlier 35, 9, 19 and 14, the total is 81.
6. **Nothing was tuned in C099.** No code, threshold, rule, plan or Brightwell art changed.

## Consequences

- Brightwell has a cut of the narration's length that passes the gates, at `pilot-eval-c099/run1/brightwell_full.mp4`. The owner watches it and decides what is delivered.
- Two defects stay open for their own cards if the owner wants them: the report's 0% rows, and produce's report step looking for stills under the wrong names.
- Decisions 0059, 0061, 0062, 0066 and 0068 are still proposed.

## Not verified

- How the cut looks in motion, including the earlier wipe and the held logos. Nobody has watched it for this record.
- Whether Bulb & Board would accept it.
