# 0030. Automated motion gates are Wave 3 pass/fail authority

Status: accepted

Date: 2026-11-12

PRD sections affected: 16.3, AN-01, AN-04

## Context

Waves 1 and 2 scored motion by owner watch-throughs (decisions 0018, 0019, 0022, 0023). C029 passed that review, but measurement of its first cut showed drawing shares of 86–91%, multi-second mid-draw stalls, and no hand on screen. Wave 3 needs a shared, repeatable gate so C035–C040 can clear motion rows without another frame-by-frame sitting.

## Decision

1. **`scripts/motion-report.mjs` is the motion score.** One command on an exported cut writes JSON, a one-page Markdown summary, a 1-fps contact sheet, and a flagged-frame strip. Video metrics come from decoded frames; timeline metrics come from `resolveTimeline` and `penPlacement` when a project is supplied.
2. **Gates in `docs/pilot/motion-targets.md` are pass/fail authority** for Wave 3 motion rows. The owner approves that table once (baseline measured values plus the proposed thresholds). The owner reads the one-page report; frame-by-frame review is not required to set Pass or Fail.
3. **AI review of the contact sheet or flagged strip may add notes but never sets a result.**
4. **Baseline media stays outside the repository.** CI runs the report only on the generated synthetic fixture.
5. **Speed caveat.** Baseline speed is hand-centroid; the engine metric is pen tip. The report states which source it scored. After C039, re-check centroid speed on a cut with a hand before locking the speed gate.

## Consequences

- C035–C039 treat Fail rows from this report as the acceptance evidence they must clear.
- Owner-run reports on the C029 first cut and the Week 1 baseline excerpt are recorded on the pull request, separate from local and CI results.
- No change to engine timing, fills, pen, hand, or draw order in this card.
