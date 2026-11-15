# 0040. C055 Wave 4 sync result is Fail

Status: proposed

Date: 2026-11-15

PRD sections affected: TL-04, AN-06

Cites decisions 0029 and 0037. This result is separate from the C029 matched-revision Pass and the Wave 3 motion Pass.

## Context

C055 used the C052 local Whisper transcript and the C051 word-timing import on copies of the C048 first and revised projects. The nearest-word table is recorded in `docs/pilot/comparison-scorecard.md`.

The required timing could not be represented within the existing scene windows while preserving numbered draw order. In scene 003, the nearest word for the head and torso is the same frame, and the paced fit refuses the overlap because the head needs 1.01 seconds before the torso anchor. In scene 004, C053 refuses the whiteboard anchor because its wipe ends 0.04 seconds past the scene window. The result was a stop before project save, export, and report generation.

## Decision

1. The Wave 4 sync result for C055 is **Fail**. No C055 re-exported cut or motion/object-start report is claimed.
2. Keep the nearest-word mapping, the 0.5-second gate, the reveal modes, and the numbered draw order unchanged. The owner chooses a follow-up card for the conflicting scene timing.
3. The C029 matched-revision Pass (decision 0029) and the Wave 3 motion Pass (decision 0037) remain valid results for their own runs. They are not evidence that C055 passed.

## Consequences

- The C055 report-hash repeatability and final-frame SSIM acceptance checks remain unverified because no re-exports were produced.
- This proposed result does not close Wave 4. Re-run C055 after the owner approves a timing resolution for the two anchor conflicts.
