# 0071. Measure each scene's drawing after its incoming wipe

Status: proposed

Date: 2026-11-30

PRD sections affected: AN-04; motion report

Cites decisions [0041](0041-c056-wave4-sync-conflict-policy.md), [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md), [0064](0064-wipe-between-scenes-and-hold.md) and [0070](0070-c099-brightwell-word-cue-result.md). It does not edit any of them. Decision 0070's Pass was graded by the earlier report, which did not measure drawing in scenes entered by a wipe when the previous picture had more ink.

## Context

Under decision 0064 the export wipes the first 15 frames of every scene after the first from the previous finished picture. The motion report's coverage curve took its fullest hand-free frame from the whole scene, including those wipe frames. When the outgoing picture had more ink than the new scene's own, coverage was 100% at frame 0, drawing started and ended there, and drawing share, hand on screen and median hand height read 0 or nothing (C097; still present in C099's Pass).

## Decision

1. **Incoming wipe frames are not the scene's drawing.** For a scene entered by a scene wipe, those frames set neither the fullest hand-free frame nor the start or end of drawing. Which scenes have a wipe follows what the export did: every scene after the first in a multi-scene cut (decision 0064). The first scene, and a video with only one scene, are measured as before.
2. **Gates and thresholds are unchanged.** Decision 0045's report-only pacing rows, decision 0041's start gate, speeds, jumps, final-frame SSIM and whole-video checks stay as they are. Nothing is tuned to clear a new Fail.
3. **C099's cut under the fixed report is Fail.** Re-graded twice on the unchanged `pilot-eval-c099/run1` export (`--whole-video --reference`). Scenes 002, 004, 006 and 008 now report a drawing share, hand on screen and median hand height. Scene 008's median hand height is 69.4%, outside the 43–66% band, so the graded result is Fail. Object starts, pen waits, jumps, final-frame SSIM, whole-video checks and the approved cut's reference measures are unchanged. Numbers and hashes are in the scorecard section "Wave 8 measure after wipe (C100)".

## Consequences

- Later Brightwell grades use this report. Decision 0070's Pass stands as graded then; it is not rewritten.
- A scene whose own drawing sits outside the hand-height band fails when the report can measure it. Scene 008 is the first such Fail under the fixed report.

## Not verified

- How C099's cut looks in motion, and whether Bulb & Board would accept it.
- Re-grading C087, C093 or C096.
