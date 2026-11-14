# 0037. The Wave 3 motion result is Pass

Status: accepted

Date: 2026-11-14

PRD sections affected: 16.3, AN-01, AN-04

Cites decision 0035. It does not supersede decision 0029. The C029 matched-revision Pass, and the C010, C018, and C021 Fail rows, stay on the scorecard.

## Context

Decision 0035 set the Wave 3 motion result to Fail. C046 cleared the lift-less jumps. C047 cleared character-first. C048 left scene 003's median hand height at 41.3%, still under 45%, because the drawing window started at 5% coverage and skipped the head. Card C049 moves that start to 1% coverage (decision 0030 addendum) and re-scores the existing C048 MP4s. Nothing was re-exported, and no gate threshold changed.

## Decision

1. **The Wave 3 motion result is Pass.** Every motion row passes on both the first cut and the revised cut. Scene 003's median hand height is 52.2% of the frame on both cuts, inside 45–65%. Scenes 004 and 005 pass at 58.1% and 56.8%.
2. **Thresholds are unchanged.** The window start moved from 5% to 1%. The 45–65% band, the 95% end, the stall rise rate, and every other gate stay as written in `docs/pilot/motion-targets.md`.
3. **The approved excerpt is the same measurement as C034.** The re-run matches that report on every video gate. Scene 005's hand-centroid p90 remains 13,248 px/s, above the 12,600 cap. That figure was already the C034 measurement. This record does not retune it.

## Consequences

- The scorecard's overall Wave 3 motion result is Pass. Decision 0035 §2's Fail is the history this result replaces.
- Closing the Wave 3 milestone is separate housekeeping.
