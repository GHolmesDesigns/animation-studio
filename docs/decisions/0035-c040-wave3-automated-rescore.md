# 0035. Wave 3 rescore of scenes 003–005

Status: accepted

Date: 2026-11-13

PRD sections affected: 16.3, AN-01, AN-04, AN-05

Does not supersede decision 0029. The C029 matched-revision Pass, and the C010, C018, and C021 Fail rows, stay on the scorecard.

## Context

Wave 3 (C034–C039, C041–C044) replaced owner frame-by-frame review with the gates in `docs/pilot/motion-targets.md`. Card C040 rebuilt scenes 003–005 from the owner's split Week 1 PSD and the production hand, exported a first cut and the C001 revised cut, and scored both with `scripts/motion-report.mjs`. Thresholds were not changed. An agent looked at the contact sheet and the flagged-frame strip; those notes are advisory and do not set a result.

Artwork, projects, MP4s, and reports stay outside the repository, under `Documents/Animation Studio/pilot-eval-c040/`.

## Decision

1. **The automated report is the Wave 3 record.** Each motion row on the scorecard is Pass or Fail from that report, with the measured value. No owner frame-by-frame watch is evidence for a motion row.
2. **The Wave 3 motion result is Fail.** Final-frame SSIM passes on every scene in both cuts. Drawing share, hold, stall, hand-centroid speed, and hand presence pass. Three gates fail, and they stay Fail:
   - Jumps over 150 px with a lift under 2 frames: 168 / 138 / 225 in scenes 003 / 004 / 005, the same counts on both cuts. Almost every jump has a lift of 0 frames, and wiped layers are included.
   - Median hand height in scene 003 is 24.4% of the frame (gate 45–65%) on both cuts. Scenes 004 and 005 pass at 55.0% and 53.6%.
   - Scene 003's character does not start first. `02-head` starts at scene frame 17; the background wipes, including `01-screen-windows`, start at scene frame 15. Scenes 004 and 005 pass: `01-head` starts at scene frame 0, before the wipes.
3. **Those three Fails are the next cards.** This record does not tune a threshold and does not change the engine. Each Fail is cleared by its own later card, or it stays Fail.
4. **The C001 revision is machine-checked, separate from the motion gates.** On the revised cut, scene 003 stays at frame 0, scene 004 stays at frame 396, and scene 005 starts at frame 735. Draw order places `13-desk-cards` before `11-laptop`. Both of those layers wipe, so the report starts them on the same scene frame (158) on both cuts. Scene 003's report is identical across the two cuts.
5. **Revision time stays session-measured** (decision 0029 §5). Active revision on this run is 0.035 minutes (2,087 ms). Revised-cut encode wait is 2.310 minutes and is not part of active time. Against the owner's 5-minute current-workflow sitting, the improvement is 99.3%. That figure does not change the motion result in §2.
6. **Speed was re-checked on a cut that includes the production hand**, as decision 0030 §5 asked. The report scored hand-centroid speed. p50 is 1,553 / 1,102 / 1,190 px/s and p90 is under 4,800 px/s, all inside the existing gates. The gates stay as written.

## Consequences

- The scorecard records the MP4 and report hashes, the motion rows, and the revision timing. C029 history stays visible.
- Full production timing on a new project stays deferred (decision 0002).
- Follow-up work is three outcomes, not a threshold edit: remove the lift-less jumps, bring scene 003's hand height into the 45–65% band, and start scene 003's character at or before every other object.
